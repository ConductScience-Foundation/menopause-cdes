"""Count menopause instruments in PubMed and ClinicalTrials.gov, and draw spot-check samples.

Standard library only. Every API answer is kept in evidence/instruments/cache/*.jsonl with its exact query and
retrieval date; `build` writes the CSV and JSON outputs from the cache alone, so it re-runs to the same files.

  py -3.12 scripts/evidence/instruments.py pubmed      # PubMed totals, counts per year, PMID lists
  py -3.12 scripts/evidence/instruments.py ctgov       # trials naming each instrument in an outcome measure
  py -3.12 scripts/evidence/instruments.py trials      # menopause symptom trials and their outcome measures
  py -3.12 scripts/evidence/instruments.py sample      # 20 random hits per instrument and source, with text
  py -3.12 scripts/evidence/instruments.py build       # outputs from the cache and the hand verdicts

NCBI: tool=menopause-cdes, no email; NCBI_API_KEY from the environment if set. Add --refresh to ignore the cache.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import datetime as dt
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "evidence" / "instruments"
CACHE = OUT / "cache"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
CTGOV = "https://clinicaltrials.gov/api/v2/studies"
UA = "menopause-cdes/0.1 (open data elements; https://github.com/ConductScience-Foundation/menopause-cdes)"
YEARS = range(1975, 2027)
SAMPLE_N = 20
SEED = 20261130
# Menopause symptom trials: conditions searched on ClinicalTrials.gov (query.cond), interventional studies only.
SYMPTOM_COND = ('"hot flashes" OR "hot flushes" OR "vasomotor symptoms" OR "menopausal symptoms" OR '
                '"climacteric symptoms" OR "genitourinary syndrome of menopause" OR "vulvovaginal atrophy" OR '
                'perimenopause OR menopause')
SYMPTOM_TERM = "AREA[StudyType]INTERVENTIONAL"
# Of those, a symptom trial lists at least one condition matching this (the search alone also returns bone,
# metabolic and drug-level studies in midlife women).
SYMPTOM_CONDITION = re.compile(
    r"hot fl|vasomotor|menopaus\w* symptom|climacteric|menopaus(e|al) syndrome|menopause related condition"
    r"|genitourinary syndrome|vulvovaginal atrophy|vaginal atrophy|atrophic vagin|vaginal dryness|night sweat"
    r"|perimenopausal (disorder|symptom|syndrome|depression)|postmenopausal symptom", re.I)
OUTCOME_FIELDS = ("primaryOutcomes", "secondaryOutcomes", "otherOutcomes")
# Spot-check verdicts: use = the paper or trial administers, scores, translates, validates or pools the instrument;
# mention = names it only in passing; other = the match is a different thing; unclear = the text does not say.
VERDICTS_ORDER = ("use", "mention", "other", "unclear")
VERDICTS = set(VERDICTS_ORDER)


def instruments() -> list[dict]:
    return json.loads((OUT / "instruments.json").read_text(encoding="utf-8"))


def today() -> str:
    return dt.date.today().isoformat()


def read_cache(name: str) -> dict:
    path = CACHE / name
    if not path.exists():
        return {}
    out = {}
    raw = gzip.decompress(path.read_bytes()) if name.endswith(".gz") else path.read_bytes()
    for line in raw.decode("utf-8").splitlines():
        if line.strip():
            rec = json.loads(line)
            out[rec["key"]] = rec
    return out


def append_cache(name: str, rec: dict) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    line = (json.dumps(rec, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8")
    with (CACHE / name).open("ab") as f:  # a .gz cache grows one gzip member per answer; gzip reads them as one
        f.write(gzip.compress(line, mtime=0) if name.endswith(".gz") else line)


def http(url: str, data: bytes | None = None, tries: int = 4) -> bytes:
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            if attempt == tries - 1:
                raise
            print(f"  retry after {e}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("unreachable")


def ncbi_params(**kw) -> dict:
    p = {"tool": "menopause-cdes", **kw}
    if os.environ.get("NCBI_API_KEY"):
        p["api_key"] = os.environ["NCBI_API_KEY"]
    return p


def ncbi_pause() -> None:
    time.sleep(0.12 if os.environ.get("NCBI_API_KEY") else 0.4)


def esearch(term: str, **kw) -> dict:
    url = EUTILS + "esearch.fcgi?" + urllib.parse.urlencode(ncbi_params(db="pubmed", term=term, retmode="json", **kw))
    res = json.loads(http(url))["esearchresult"]
    ncbi_pause()
    if "ERROR" in res or res.get("errorlist", {}).get("phrasesnotfound"):
        raise SystemExit(f"PubMed query problem for {term!r}: {res.get('ERROR') or res.get('errorlist')}")
    return res


# ---------------------------------------------------------------- PubMed

def cmd_pubmed(args) -> None:
    cache = {} if args.refresh else read_cache("pubmed.jsonl")
    for ins in instruments():
        q = ins["pubmed"]
        jobs = [("total", q, None)] + [(f"year:{y}", f"({q}) AND {y}[dp]", y) for y in YEARS] + [("pmids", q, None)]
        for kind, term, year in jobs:
            key = f"{kind}::{term}"
            if key in cache:
                continue
            if kind == "pmids":
                res = esearch(term, retmax="9999", sort="pub_date")
                count = int(res["count"])
                if count > 9999:
                    raise SystemExit(f"{ins['id']}: {count} PMIDs, more than one esearch page; add paging")
                rec = {"count": count, "pmids": sorted(res["idlist"], key=int)}
            else:
                res = esearch(term, rettype="count")
                rec = {"count": int(res["count"])}
            append_cache("pubmed.jsonl", {"key": key, "instrument": ins["id"], "kind": kind, "year": year,
                                          "query": term, "fetched": today(), **rec})
        print(f"{ins['id']}: done", flush=True)


# ---------------------------------------------------------------- ClinicalTrials.gov

def ctgov_all(params: dict) -> tuple[int, list[dict]]:
    """Every study for a query, paged politely. Returns (totalCount, studies)."""
    studies, token, total = [], None, None
    while True:
        p = {**params, "pageSize": "1000", "countTotal": "true", "format": "json"}
        if token:
            p["pageToken"] = token
        data = json.loads(http(CTGOV + "?" + urllib.parse.urlencode(p)))
        if total is None:
            total = data.get("totalCount", 0)
        studies += data.get("studies", [])
        token = data.get("nextPageToken")
        time.sleep(1.0)
        if not token:
            return total, studies


def slim(study: dict) -> dict:
    ps = study["protocolSection"]
    outcomes = []
    for field in OUTCOME_FIELDS:
        for o in ps.get("outcomesModule", {}).get(field, []):
            outcomes.append({"kind": field.replace("Outcomes", ""), "measure": o.get("measure", ""),
                             "description": o.get("description", "")})
    start = ps.get("statusModule", {}).get("startDateStruct", {}).get("date", "")
    return {
        "nct": ps["identificationModule"]["nctId"],
        "title": ps["identificationModule"].get("briefTitle", ""),
        "start": start,
        "type": ps.get("designModule", {}).get("studyType", ""),
        "conditions": ps.get("conditionsModule", {}).get("conditions", []),
        "outcomes": outcomes,
    }


FIELDS = "NCTId,BriefTitle,StartDate,StudyType,ConditionsModule,OutcomesModule"


def cmd_ctgov(args) -> None:
    cache = {} if args.refresh else read_cache("ctgov.jsonl.gz")
    for ins in instruments():
        key = f"outc::{ins['ctgov']}"
        if key in cache:
            continue
        total, studies = ctgov_all({"query.outc": ins["ctgov"], "fields": FIELDS})
        append_cache("ctgov.jsonl.gz", {"key": key, "instrument": ins["id"], "query": {"query.outc": ins["ctgov"]},
                                     "fetched": today(), "total": total,
                                     "studies": [slim(s) for s in studies]})
        print(f"{ins['id']}: {total} trials", flush=True)


def cmd_trials(args) -> None:
    cache = {} if args.refresh else read_cache("ctgov.jsonl.gz")
    key = f"cond::{SYMPTOM_COND}::{SYMPTOM_TERM}"
    if key in cache:
        print("menopause symptom trials already cached")
        return
    total, studies = ctgov_all({"query.cond": SYMPTOM_COND, "query.term": SYMPTOM_TERM, "fields": FIELDS})
    append_cache("ctgov.jsonl.gz", {"key": key, "instrument": None,
                                 "query": {"query.cond": SYMPTOM_COND, "query.term": SYMPTOM_TERM},
                                 "fetched": today(), "total": total, "studies": [slim(s) for s in studies]})
    print(f"menopause symptom trials: {total}")


# ---------------------------------------------------------------- samples for the spot-check

def snippet(text: str, rx: re.Pattern, width: int = 110) -> str:
    m = rx.search(text)
    if not m:
        return ""
    a, b = max(0, m.start() - width), min(len(text), m.end() + width)
    return ("..." if a else "") + re.sub(r"\s+", " ", text[a:b]).strip() + ("..." if b < len(text) else "")


def efetch_text(pmids: list[str]) -> dict[str, dict]:
    url = EUTILS + "efetch.fcgi"
    body = urllib.parse.urlencode(ncbi_params(db="pubmed", id=",".join(pmids), retmode="xml")).encode()
    root = ET.fromstring(http(url, data=body))
    ncbi_pause()
    out = {}
    for art in root.iter("PubmedArticle"):
        pmid = art.findtext(".//PMID")
        title = "".join(art.find(".//ArticleTitle").itertext()) if art.find(".//ArticleTitle") is not None else ""
        abstract = " ".join("".join(t.itertext()) for t in art.iter("AbstractText"))
        kw = "; ".join("".join(k.itertext()) for k in art.iter("Keyword"))
        year = art.findtext(".//PubDate/Year") or (art.findtext(".//PubDate/MedlineDate") or "")[:4]
        out[pmid] = {"title": title, "abstract": abstract, "keywords": kw, "year": year}
    return out


def cmd_sample(args) -> None:
    pub = read_cache("pubmed.jsonl")
    ctg = read_cache("ctgov.jsonl.gz")
    rows = []
    for ins in instruments():
        rx = re.compile(ins["regex"], re.I)
        rng = random.Random(f"{SEED}:{ins['id']}")
        pmids = pub[f"pmids::{ins['pubmed']}"]["pmids"]
        pick = sorted(rng.sample(pmids, min(SAMPLE_N, len(pmids))), key=int)
        texts = efetch_text(pick)
        for pmid in pick:
            t = texts.get(pmid, {})
            full = f"{t.get('title', '')} {t.get('abstract', '')} {t.get('keywords', '')}"
            rows.append({"instrument": ins["id"], "source": "pubmed", "id": pmid, "year": t.get("year", ""),
                         "title": t.get("title", ""), "snippet": snippet(full, rx) or "(no match in title, abstract or keywords)"})
        studies = ctg[f"outc::{ins['ctgov']}"]["studies"]
        ids = sorted(s["nct"] for s in studies)
        by_id = {s["nct"]: s for s in studies}
        for nct in sorted(rng.sample(ids, min(SAMPLE_N, len(ids)))):
            s = by_id[nct]
            hits = [f"[{o['kind']}] {o['measure']} :: {o['description']}" for o in s["outcomes"]
                    if rx.search(o["measure"] + " " + o["description"])]
            rows.append({"instrument": ins["id"], "source": "ctgov", "id": nct, "year": s["start"][:4],
                         "title": s["title"], "snippet": snippet(" || ".join(hits), rx, 160) if hits else
                         "(no outcome measure matches the pattern)"})
    path = Path(args.sheet)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["instrument", "source", "id", "year", "title", "snippet"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} sample rows -> {path}")


# ---------------------------------------------------------------- outputs

def instruments_in(study: dict, compiled: dict) -> list[str]:
    text = " ".join(o["measure"] + " " + o["description"] for o in study["outcomes"])
    return [iid for iid, rx in compiled.items() if rx.search(text)]


def write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def cmd_build(args) -> None:
    ins_list = instruments()
    pub = read_cache("pubmed.jsonl")
    ctg = read_cache("ctgov.jsonl.gz")
    verdicts = list(csv.DictReader((OUT / "spotcheck.csv").open(encoding="utf-8")))
    fetched = sorted({r["fetched"] for r in pub.values()} | {r["fetched"] for r in ctg.values()})

    year_rows, summary = [], []
    for ins in ins_list:
        q = ins["pubmed"]
        total = pub[f"total::{q}"]["count"]
        by_year = {y: pub[f"year:{y}::({q}) AND {y}[dp]"]["count"] for y in YEARS}
        for y, n in by_year.items():
            year_rows.append({"instrument": ins["id"], "year": y, "papers": n})
        trials = ctg[f"outc::{ins['ctgov']}"]
        prec = {}
        for src in ("pubmed", "ctgov"):
            vs = [v["verdict"] for v in verdicts if v["instrument"] == ins["id"] and v["source"] == src]
            assert set(vs) <= VERDICTS, set(vs) - VERDICTS
            prec[src] = {k: vs.count(k) for k in VERDICTS_ORDER}
            prec[src]["read"] = len(vs)
            prec[src]["use_share"] = round(vs.count("use") / len(vs), 2) if vs else None
        summary.append({
            "id": ins["id"], "name": ins["name"], "short": ins["short"], "named_in_rfi": ins["named_in_rfi"],
            "pubmed_query": q, "pubmed_total": total,
            "pubmed_2021_2025": sum(by_year[y] for y in range(2021, 2026)),
            "ctgov_query": ins["ctgov"], "trials": trials["total"],
            "spotcheck": prec,
        })
    write_csv(OUT / "pubmed_by_year.csv", year_rows, ["instrument", "year", "papers"])

    # Menopause symptom trials by how many of the instruments their outcome measures name.
    compiled = {i["id"]: re.compile(i["regex"], re.I) for i in ins_list}
    sym = ctg[f"cond::{SYMPTOM_COND}::{SYMPTOM_TERM}"]
    trial_rows = []
    for s in sorted(sym["studies"], key=lambda s: s["nct"]):
        found = instruments_in(s, compiled)
        trial_rows.append({"nct": s["nct"], "start_year": s["start"][:4],
                           "symptom_condition": int(any(SYMPTOM_CONDITION.search(c) for c in s["conditions"])),
                           "outcome_measures": len(s["outcomes"]), "instruments": len(found), "which": ";".join(found)})
    write_csv(OUT / "symptom_trials.csv", trial_rows,
              ["nct", "start_year", "symptom_condition", "outcome_measures", "instruments", "which"])
    searched_with_outcomes = sum(1 for r in trial_rows if r["outcome_measures"])
    with_outcomes = [r for r in trial_rows if r["outcome_measures"] and r["symptom_condition"]]
    dist = {}
    for r in with_outcomes:
        k = str(min(r["instruments"], 3)) if r["instruments"] < 3 else "3+"
        dist[k] = dist.get(k, 0) + 1
    combos = {}
    for r in with_outcomes:
        if r["which"]:
            combos[r["which"]] = combos.get(r["which"], 0) + 1
    per_instrument = {i["id"]: sum(1 for r in with_outcomes if i["id"] in r["which"].split(";")) for i in ins_list}

    spot = {s: {k: sum(x["spotcheck"][s][k] for x in summary) for k in ("read",) + VERDICTS_ORDER}
            for s in ("pubmed", "ctgov")}
    out = {
        "dataset": "instrument-counts",
        "version": args.version,
        "retrieved": fetched,
        "sources": {
            "pubmed": "https://pubmed.ncbi.nlm.nih.gov/ through NCBI E-utilities esearch, title/abstract field [tiab], publication date [dp]",
            "clinicaltrials_gov": "https://clinicaltrials.gov/data-api/api (API v2), query.outc and query.cond",
        },
        "instruments": summary,
        "spotcheck_totals": spot,
        "symptom_trials": {
            "query": {"query.cond": SYMPTOM_COND, "query.term": SYMPTOM_TERM},
            "symptom_condition_pattern": SYMPTOM_CONDITION.pattern,
            "total": sym["total"],
            "searched_with_outcome_measures": searched_with_outcomes,
            "symptom_trials_with_outcome_measures": len(with_outcomes),
            "named_at_least_one": sum(1 for r in with_outcomes if r["instruments"]),
            "top_combinations": [{"instruments": k, "trials": v} for k, v in
                                 sorted(combos.items(), key=lambda kv: (-kv[1], kv[0]))[:8]],
            "by_instrument_count": dict(sorted(dist.items())),
            "per_instrument": per_instrument,
            "distinct_combinations": len(combos),
        },
    }
    (OUT / "summary.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8",
                                      newline="\n")
    print(json.dumps({k: out[k] for k in ("retrieved", "symptom_trials", "spotcheck_totals")}, indent=1))
    for s in summary:
        print(f"{s['short']:<16} papers {s['pubmed_total']:>5}  trials {s['trials']:>4}  "
              f"pubmed use {s['spotcheck']['pubmed']['use']}/{s['spotcheck']['pubmed']['read']}  "
              f"ctgov use {s['spotcheck']['ctgov']['use']}/{s['spotcheck']['ctgov']['read']}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("pubmed", "ctgov", "trials"):
        p = sub.add_parser(name)
        p.add_argument("--refresh", action="store_true")
    p = sub.add_parser("sample")
    p.add_argument("--sheet", required=True, help="where to write the reading sheet; keep it outside the repository")
    p = sub.add_parser("build")
    p.add_argument("--version", default="0.1.0")
    args = ap.parse_args()
    {"pubmed": cmd_pubmed, "ctgov": cmd_ctgov, "trials": cmd_trials, "sample": cmd_sample,
     "build": cmd_build}[args.cmd](args)


if __name__ == "__main__":
    main()

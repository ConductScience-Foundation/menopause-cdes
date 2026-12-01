"""Find dbGaP study variables about menopause and count how differently studies record two core facts.

Input: dbGaP's public variable metadata (each study's public data dictionaries: variable accession, name, description,
units, type and coded values), as two Parquet tables, variables and studies. The snapshot used for release 0.1.0 was
taken on 2026-09-21 and holds 465,836 variables of 3,198 studies. No subject-level data are read.

Writes:
  evidence/crosswalk/dbgap_menopause_variables.csv   every matched variable, its concept and answer set
  evidence/crosswalk/dbgap_summary.json              counts for age at menopause and menopausal status

  py -3.12 scripts/evidence/dbgap_menopause.py --variables variables.parquet --studies studies.parquet
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import duckdb  # the one non-standard dependency; reads Parquet

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "evidence" / "crosswalk"
SNAPSHOT = "2026-09-21"
PAGE = "https://www.ncbi.nlm.nih.gov/projects/gap/cgi-bin/variable.cgi?study_id={study}&phv={phv}"

# Candidate rows: any menopause, period-stopping or last-period wording, hysterectomy, ovary removal or hormone therapy.
CANDIDATE = (r"menopaus|period(s)? (have |had )?(stopped|ceased|ended)|stopped (menstruat|having (menstrual )?period)"
             r"|cessation of men|last (menstrual )?period|final menstrual|\blmp\b|\bfmp\b|hysterect|oophorect"
             r"|ovar(y|ies).{0,25}remov|remov.{0,30}ovar|hormone replacement|hormone therapy|\bhrt\b")

AGE = re.compile(r"\bage\b|how old|old were you", re.I)
STOP = re.compile(r"menopaus|period(s)? (have |had )?(stopped|ceased|ended)|periods? stop|stopped menstruat"
                  r"|stopped having|cessation of men|last (menstrual )?period|final menstrual|\blmp\b|\bfmp\b", re.I)
NOT_AGE_AT_MENO = re.compile(r"first|start|menarche|hysterect|ovar|oophor|tubal|pregnan|birth|gestational|weeks"
                             r"|years since|time since|months since|since (menopause|last)|hormone|estrogen|premarin"
                             r"|\bhrt\b|contracept|\bpill|\bdays\b|exam at which|date of|month of|year of", re.I)
STATUS = re.compile(r"menopaus\w* status|status.{0,25}menopaus|(gone|been|went) through (the )?menopause"
                    r"|reached menopause|currently going through menopause|\bpost-?menopaus|\bpre-?menopaus"
                    r"|\bperi-?menopaus|^menopaus(e|al)\b|menopausal(,| \(|$)|: menopause$|^menopause$"
                    r"|periods? (have )?stopped( \(?for)? (one|1) y|have your periods stopped|stopped permanently"
                    r"|periods stopped 1 yr|best way to describe your (menstrual|period)", re.I)
NOT_STATUS = re.compile(r"\bage\b|how old|cause|reason|why|natural or|hormone|estrogen|\bhrt\b|premarin|therap"
                        r"|emotion|symptom|hot fl|flash|sweat|mood|depress|since last|previously reported|months"
                        r"|years|exam at|osteopor|breast|cancer|fracture|bone", re.I)
CAUSE = re.compile(r"cause|reason|natural or (the result of )?surg|type of menopause|menopause type", re.I)

# Hand review, 2026-11-30: every row the rules tagged as age at menopause or menopausal status was read, and so were
# the untagged menopause rows. These variables (by phv) were moved; each line says why.
OVERRIDES: dict[str, str] = {
    # age at menopause the rules missed (the question also mentions hormones or pregnancies)
    "phv00010221": "age_at_menopause",  # Framingham G078, age periods stopped (or age hormones started)
    "phv00020906": "age_at_menopause",  # Framingham G3A051, age periods stopped
    "phv00072071": "age_at_menopause",  # Framingham H043, age periods stopped
    "phv00209204": "age_at_menopause",  # ARIC RHXA08, age when menopause began
    # flags, not ages
    "phv00076391": "other_menopause",  # Framingham STOP_AGELTY, flag on STOP_AGE
    "phv00225910": "other_menopause",  # case-group flag
    "phv00225919": "other_menopause",  # case-group flag
    "phv00389039": "other_menopause",  # SWAN flag on age at final menstrual period
    # menopausal status the rules missed
    "phv00117133": "menopausal_status",  # CARDIA, undergone menopause
    "phv00118732": "menopausal_status",  # CARDIA, undergone menopause
    "phv00120557": "menopausal_status",  # CARDIA, gone through menopause, past 12 months
    "phv00052043": "menopausal_status",  # bipolar GWAS, menopause (yes/no)
    "phv00022886": "menopausal_status",  # NHS/HPFS, menopausal status and hormone use
    "phv00569062": "menopausal_status",  # COPDGene, postmenopausal since last visit
    "phv00533012": "menopausal_status",  # periods stopped permanently
    "phv00496802": "menopausal_status",  # periods stopped permanently
    "phv00505077": "menopausal_status",  # periods stopped for one year or more
    "phv00559374": "menopausal_status",  # menopausal status 2 years before breast cancer diagnosis
    # not status: the section title "MENOPAUSE:" on other questions, eligibility items and case flags
    "phv00001448": "hysterectomy", "phv00001632": "hysterectomy", "phv00001835": "hysterectomy",
    "phv00002054": "hysterectomy", "phv00002236": "hysterectomy", "phv00007723": "hysterectomy",
    "phv00007724": "ovary_removal", "phv00008426": "ovary_removal",
    "phv00007726": "other_menopause", "phv00008427": "other_menopause",  # live births
    "phv00007728": "other_menopause", "phv00008429": "other_menopause",  # oral contraceptives
    "phv00258291": "other_menopause",  # phenotype case flag
    "phv00380824": "other_menopause",  # trial eligibility
    "phv00348997": "other_menopause", "phv00349024": "other_menopause",  # trial eligibility
    "phv00379289": "other_menopause", "phv00379295": "other_menopause",  # eligibility checkbox
    "phv00289110": "cause_of_menopause",  # reason for absent periods: menopause (checkbox)
    "phv00007729": "hormone_therapy",  # Framingham B79, hormone brand and dosage code
}


def norm(label: str) -> str:
    return re.sub(r"[^a-z0-9<>+]+", " ", (label or "").lower()).strip()


MISSING = re.compile(r"^(missing|unknown|\.|blank|not applicable.*|na|n a|refused|don t know|do not know|dk)$")


def answer_set(values) -> tuple[str, ...]:
    """Coded answers, missing-value codes left out, as normalized 'code=label' strings."""
    out = []
    for v in values or []:
        code, lab = (v["code"] or "").strip(), norm(v["label"])
        if not lab or MISSING.match(lab) or code in (".", ""):
            continue
        out.append(f"{code}={lab}")
    return tuple(sorted(out))


def tag(name: str, desc: str) -> str:
    text = f"{name} {desc}"
    if AGE.search(text) and STOP.search(text) and not NOT_AGE_AT_MENO.search(text):
        return "age_at_menopause"
    if STATUS.search(desc or name) and not NOT_STATUS.search(desc or name):
        return "menopausal_status"
    if re.search(r"menopaus|period", text, re.I) and CAUSE.search(text) and not AGE.search(text):
        return "cause_of_menopause"
    if re.search(r"hysterect", text, re.I):
        return "hysterectomy"
    if re.search(r"oophorect|ovar", text, re.I):
        return "ovary_removal"
    if re.search(r"hormone replacement|hormone therapy|\bhrt\b", text, re.I):
        return "hormone_therapy"
    if re.search(r"last (menstrual )?period|\blmp\b", text, re.I):
        return "last_period"
    return "other_menopause"


def definition(desc: str) -> str:
    d = re.sub(r"^.*?menopause and surgery:", "", desc.lower())  # a Framingham section title, not a definition
    if "natural" in d and "surg" not in d:
        return "natural only"
    if "surg" in d and "natural" not in d:
        return "surgical only"
    if re.search(r"approximated|\bcomput|deriv|calculat|estimat|imput|interpolat", d):
        return "derived"
    if re.search(r"last (menstrual )?period|\blmp\b|final menstrual", d):
        return "last menstrual period"
    if re.search(r"period|menses|menstruat", d):
        return "periods stopped"
    return "menopause (unstated)"


AGE_BAND = re.compile(r"\d+\s*(-|to|\s)\s*\d+|less than|under|younger|older|or more|over|<|>|\+")


def age_form(dtype: str, values, desc: str) -> str:
    labels = [norm(v["label"]) for v in values or []]
    if sum(1 for lab in labels if AGE_BAND.search(lab)) >= 2:
        return "age bands"
    if re.search(r"- year$|\byear of\b", desc.lower()):
        return "calendar year"
    if (dtype or "").lower() in ("integer", "decimal", "float", "numeric", "double") or "integer" in (dtype or ""):
        return "number"
    return "text or other"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--variables", required=True)
    ap.add_argument("--studies", required=True)
    ap.add_argument("--review", help="also write every tagged row here for reading")
    args = ap.parse_args()
    con = duckdb.connect()
    totals = con.execute(
        "select count(distinct variable_accession), count(distinct study_accession) from read_parquet(?)",
        [args.variables]).fetchone()
    rows = con.execute(f"""
        with v as (
          select *, row_number() over (partition by variable_accession order by dataset_accession) rn
          from read_parquet(?)
          where regexp_matches(lower(coalesce(name,'') || ' ' || coalesce(description,'')), '{CANDIDATE}'))
        select v.variable_accession, v.phv, v.study_accession, s.name, coalesce(s.parent_study_accession, ''),
               v.dataset_accession, v.name, coalesce(v.description, ''), coalesce(v.units, ''),
               coalesce(v.data_type, ''), v.values
        from v left join read_parquet(?) s using (study_accession)
        where rn = 1 order by v.study_accession, v.variable_accession""", [args.variables, args.studies]).fetchall()

    out = []
    for acc, phv, study, sname, parent, dataset, name, desc, units, dtype, values in rows:
        concept = OVERRIDES.get(phv) or tag(name or "", desc)
        ans = answer_set(values)
        rec = {"variable": acc, "study": study, "study_name": sname or "", "parent_study": parent,
               "dataset": dataset, "name": name or "", "description": desc, "units": units, "type": dtype,
               "concept": concept, "answers": "; ".join(ans),
               "url": PAGE.format(study=study, phv=phv.replace("phv", "").lstrip("0") or "0")}
        if concept == "age_at_menopause":
            rec["definition"] = definition(desc)
            rec["form"] = age_form(dtype, values, desc)
        elif concept == "menopausal_status":
            rec["definition"] = ""
            rec["form"] = f"{len(ans)} categories"
        else:
            rec["definition"] = rec["form"] = ""
        out.append(rec)

    fields = ["concept", "study", "study_name", "parent_study", "variable", "dataset", "name", "description",
              "units", "type", "form", "definition", "answers", "url"]
    with (OUT / "dbgap_menopause_variables.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(sorted(out, key=lambda r: (r["concept"], r["study"], r["variable"])))

    summary = {"dataset": "dbgap-menopause-variables", "version": "0.1.0", "snapshot": SNAPSHOT,
               "snapshot_size": {"variables": totals[0], "studies": totals[1]},
               "candidate_variables": len(out), "by_concept": dict(Counter(r["concept"] for r in out).most_common())}
    for concept in ("age_at_menopause", "menopausal_status"):
        sel = [r for r in out if r["concept"] == concept]
        studies = sorted({r["study"] for r in sel})
        families = sorted({r["parent_study"] or r["study"] for r in sel})
        coded = [r for r in sel if r["answers"]]
        by_study_sets = defaultdict(set)
        for r in sel:
            by_study_sets[r["study"]].add(r["answers"])
        summary[concept] = {
            "variables": len(sel),
            "studies": len(studies),
            "study_families": len(families),
            "studies_with_more_than_one_variable": sum(1 for s in studies if sum(r["study"] == s for r in sel) > 1),
            "distinct_names": len({r["name"].lower() for r in sel}),
            "distinct_descriptions": len({norm(r["description"]) for r in sel}),
            "distinct_answer_sets": len({r["answers"] for r in coded}),
            "distinct_answer_label_sets": len({tuple(sorted(a.split("=", 1)[1] for a in r["answers"].split("; ")))
                                               for r in coded}),
            "variables_with_coded_answers": len(coded),
            "units": dict(Counter(r["units"].lower() or "(none given)" for r in sel).most_common()),
            "types": dict(Counter(r["type"] or "(none given)" for r in sel).most_common()),
            "forms": dict(Counter(r["form"] for r in sel).most_common()),
            "definitions": dict(Counter(r["definition"] for r in sel).most_common()) if concept == "age_at_menopause" else None,
            "top_answer_sets": [{"answers": a, "variables": n} for a, n in
                                Counter(r["answers"] for r in coded).most_common(8)],
            "most_answer_sets_in_one_study": [
                {"study": s, "study_name": next(r["study_name"] for r in sel if r["study"] == s),
                 "variables": sum(r["study"] == s for r in sel), "answer_sets": len(by_study_sets[s])}
                for s in sorted(by_study_sets, key=lambda s: (-len(by_study_sets[s]), s))[:3]],
        }
    both = [r for r in out if r["concept"] in ("age_at_menopause", "menopausal_status")]
    summary["either"] = {"studies": len({r["study"] for r in both}),
                         "study_families": len({r["parent_study"] or r["study"] for r in both}),
                         "variables": len(both)}
    (OUT / "dbgap_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n",
                                            encoding="utf-8", newline="\n")
    print(json.dumps({k: v for k, v in summary.items() if k not in ("age_at_menopause", "menopausal_status")}, indent=1))
    for c in ("age_at_menopause", "menopausal_status"):
        s = summary[c]
        print(c, {k: s[k] for k in ("variables", "studies", "study_families", "distinct_names", "distinct_answer_sets",
                                    "distinct_answer_label_sets", "variables_with_coded_answers", "forms", "definitions")})
    if args.review:
        with open(args.review, "w", encoding="utf-8") as f:
            for r in sorted(out, key=lambda r: (r["concept"], r["study"], r["variable"])):
                f.write(f"{r['concept'][:12]:<12} {r['variable']:<18} {r['study_name'][:24]:<24} {r['name'][:16]:<16} "
                        f"{r['description'][:90]:<90} | {r['units']} | {r['type']} | {r['form']} | {r['definition']} | "
                        f"{r['answers'][:140]}\n")


if __name__ == "__main__":
    main()

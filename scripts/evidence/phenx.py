"""Fetch two PhenX Toolkit protocols and save their menstrual and menopause items.

PhenX marks both protocols "freely available; permission not required for use", so their item wording is kept.

    py -3.12 -I -X utf8 scripts/evidence/phenx.py          # uses the cached pages
    py -3.12 -I -X utf8 scripts/evidence/phenx.py --refresh
"""
import argparse
import datetime
import hashlib
import html
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(__file__).resolve().parent / "cache" / "phenx"
OUT = ROOT / "evidence" / "crosswalk" / "phenx_protocols.json"
UA = "menopause-cdes/0.1 (open data elements; https://github.com/ConductScience-Foundation/menopause-cdes)"
PROTOCOLS = {  # protocol id -> the item numbers about periods and menopause
    "70501": [2, 3],
    "101101": [1, 5, 6, 7],
}


def page_text(raw: str) -> str:
    raw = re.sub(r"(?s)<script.*?</script>|<style.*?</style>", "", raw)
    text = html.unescape(re.sub(r"<[^>]+>", "\n", raw))
    text = re.sub(r"[ \t ]+", " ", text)
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())


def items(block: str) -> list[dict]:
    """Numbered questions with their answers. An answer is the line after a "[ ]" box, maybe after a bare code."""
    out, cur, code, boxed = [], None, None, False
    for line in block.splitlines():
        m = re.match(r"^(\d+)\.\s*(.*)$", line)
        if m:
            cur, code, boxed = {"number": int(m.group(1)), "text": m.group(2).strip(), "answers": []}, None, False
            out.append(cur)
        elif cur is None:
            continue
        elif line == "[ ]":
            boxed = True
        elif line.startswith("[ ] "):
            cur["answers"].append({"code": code, "label": line[4:].strip()})
            code, boxed = None, False
        elif re.fullmatch(r"-?\d+", line):
            code = line
        elif boxed:
            cur["answers"].append({"code": code, "label": line})
            code, boxed = None, False
        elif not cur["answers"]:
            cur["text"] += " " + line  # question text wrapped over lines, e.g. "During ages | 18-22 | what was..."
        else:
            cur = None  # a section heading or table: the item has ended
    return out


def mappings(text: str, pid: str, keep: list[int]) -> dict:
    """PhenX's own count of dbGaP variables mapped to each protocol variable of the kept items."""
    ids = dict(re.findall(r"^(PX\w+?)\n(PX\d+)$", text, re.M))
    out = {}
    for m in re.finditer(r"Mapping for (PX\w+)\n(.*?)\nClose", text, re.S):
        vid = ids.get(m.group(1), "")
        if not vid.startswith("PX" + pid.zfill(6)) or int(vid[8:10]) not in keep:
            continue
        rows = re.findall(r"^(.+)\n(phv\d+)$", m.group(2), re.M)
        out[m.group(1)] = {"item": int(vid[8:10]), "dbgap_variables": len({v for _, v in rows}),
                           "dbgap_studies": len({st for st, _ in rows})}
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--refresh", action="store_true")
    args = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    protocols = []
    for pid, keep in PROTOCOLS.items():
        url = f"https://www.phenxtoolkit.org/protocols/view/{pid}"
        path, meta = CACHE / f"{pid}.htm", CACHE / f"{pid}.json"
        if args.refresh or not path.exists():
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            path.write_bytes(urllib.request.urlopen(req, timeout=60).read())
            meta.write_text(json.dumps({"retrieved": datetime.date.today().isoformat()}), encoding="utf-8")
        raw = path.read_bytes()
        text = page_text(raw.decode("utf-8"))
        name = re.search(r"^Protocol - (.+)$", text, re.M).group(1)
        doi = re.search(r"https://doi\.org/10\.\d+/phenx_toolkit/\d+", text).group(0)
        avail = re.search(r"^Availability\n(.+)$", text, re.M).group(1)
        refs = text.index("\nGeneral References")  # the Source block is the last "Source" heading before it
        source = text[text.rindex("\nSource\n", 0, refs) + len("\nSource\n"):refs].replace("\n", " ")
        block = re.search(r"\nDownload PDF\nProtocol\n(.*?)\nPersonnel", text, re.S).group(1)
        found = {i["number"]: i for i in items(block)}
        assert set(keep) <= set(found), (pid, sorted(found))
        protocols.append({
            "protocol": pid, "name": name, "url": url, "doi": doi, "availability": avail, "source": source,
            "retrieved": json.loads(meta.read_text(encoding="utf-8"))["retrieved"],
            "sha256": hashlib.sha256(raw).hexdigest(),
            "items": [found[n] for n in keep],
            "dbgap_mappings": mappings(text, pid, keep),
        })
    assert all("freely available" in p["availability"] for p in protocols)
    OUT.write_text(json.dumps({"dataset": "phenx-protocols", "version": "0.1.0", "protocols": protocols},
                              indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    for p in protocols:
        print(p["protocol"], p["name"], "|", p["availability"])
        for i in p["items"]:
            print("  ", i["number"], i["text"], "->", "; ".join(a["label"] for a in i["answers"]))
        print("   mappings:", p["dbgap_mappings"])


if __name__ == "__main__":
    main()

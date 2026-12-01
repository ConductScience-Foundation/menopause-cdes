"""Parse every NHANES reproductive health questionnaire (RHQ) codebook, 1999-2000 to 2021-2023.

Downloads each public codebook page from CDC (kept in scripts/evidence/cache/nhanes/, not committed), parses every
variable (name, SAS label, English text, target, answer codes and labels; counts are left out) and writes
evidence/crosswalk/nhanes_rhq_variables.json with each page's URL, retrieval date and SHA-256.

  py -3.12 scripts/evidence/nhanes_rhq.py [--refresh]
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import json
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(__file__).resolve().parent / "cache" / "nhanes"
OUT = ROOT / "evidence" / "crosswalk" / "nhanes_rhq_variables.json"
BASE = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/"
CYCLES = [  # (cycle label, codebook path)
    ("1999-2000", "1999/DataFiles/RHQ.htm"),
    ("2001-2002", "2001/DataFiles/RHQ_B.htm"),
    ("2003-2004", "2003/DataFiles/RHQ_C.htm"),
    ("2005-2006", "2005/DataFiles/RHQ_D.htm"),
    ("2007-2008", "2007/DataFiles/RHQ_E.htm"),
    ("2009-2010", "2009/DataFiles/RHQ_F.htm"),
    ("2011-2012", "2011/DataFiles/RHQ_G.htm"),
    ("2013-2014", "2013/DataFiles/RHQ_H.htm"),
    ("2015-2016", "2015/DataFiles/RHQ_I.htm"),
    ("2017-2018", "2017/DataFiles/RHQ_J.htm"),
    ("2017-March 2020 (pre-pandemic)", "2017/DataFiles/P_RHQ.htm"),
    ("August 2021-August 2023", "2021/DataFiles/RHQ_L.htm"),
]


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def fetch(path: str, refresh: bool) -> tuple[str, str]:
    local = CACHE / path.replace("/", "_")
    if refresh or not local.exists():
        req = urllib.request.Request(BASE + path, headers={"User-Agent": "menopause-cdes/0.1"})
        with urllib.request.urlopen(req, timeout=60) as r:
            local.parent.mkdir(parents=True, exist_ok=True)
            local.write_bytes(r.read())
        (local.with_suffix(".date")).write_text(dt.date.today().isoformat())
        time.sleep(1)
    return local.read_bytes().decode("utf-8", errors="replace"), local.with_suffix(".date").read_text().strip()


def parse(page: str) -> list[dict]:
    out = []
    blocks = re.split(r'<h3 class="vartitle"', page)[1:]
    for b in blocks:
        dl = re.search(r"<dl>(.*?)</dl>", b, re.S)
        fields: dict[str, list[str]] = {}
        if dl:
            for dt_, dd in re.findall(r"<dt>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", dl.group(1), re.S):
                fields.setdefault(clean(dt_).rstrip(":").strip(), []).append(clean(dd))
        values = []
        tbody = re.search(r"<tbody>(.*?)</tbody>", b, re.S)
        if tbody:
            for row in re.findall(r"<tr>(.*?)</tr>", tbody.group(1), re.S):
                cells = [clean(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
                if len(cells) >= 2:
                    values.append({"code": cells[0], "label": cells[1]})
        out.append({
            "name": (fields.get("Variable Name") or [""])[0],
            "label": (fields.get("SAS Label") or [""])[0],
            "text": " ".join(fields.get("English Text", [])),
            "instructions": " ".join(fields.get("English Instructions", [])),
            "target": fields.get("Target", []),
            "values": values,
        })
    return out


def notes(page: str) -> list[str]:
    """The codebook's own documentation paragraphs (component description, editing and analytic notes)."""
    head = page.split('<h3 class="vartitle"')[0]
    return [clean(p) for p in re.findall(r"<p>(.*?)</p>", head, re.S) if len(clean(p)) > 40]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    args = ap.parse_args()
    cycles = []
    for label, path in CYCLES:
        page, fetched = fetch(path, args.refresh)
        raw = (CACHE / path.replace("/", "_")).read_bytes()
        variables = parse(page)
        assert variables, f"no variables parsed from {path}"
        cycles.append({"cycle": label, "file": Path(path).stem, "url": BASE + path, "retrieved": fetched,
                       "sha256": hashlib.sha256(raw).hexdigest(), "notes": notes(page), "variables": variables})
        print(f"{label:<32} {Path(path).stem:<6} {len(variables):>3} variables")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"dataset": "nhanes-rhq-codebooks", "version": "0.1.0", "cycles": cycles}, indent=1, ensure_ascii=False)
                   + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()

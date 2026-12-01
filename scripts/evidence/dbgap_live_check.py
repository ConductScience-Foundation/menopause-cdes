"""Check 20 random reviewed dbGaP rows against their live dbGaP variable pages (name and description).

    py -3.12 -I -X utf8 scripts/evidence/dbgap_live_check.py
"""
import csv
import datetime
import html
import random
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CW = ROOT / "evidence" / "crosswalk"
UA = "menopause-cdes/0.1 (open data elements; https://github.com/ConductScience-Foundation/menopause-cdes)"


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip().lower()


def main() -> None:
    with (CW / "dbgap_menopause_variables.csv").open(encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["concept"] in ("age_at_menopause", "menopausal_status")]
    sample = random.Random(20261130).sample(sorted(rows, key=lambda r: r["variable"]), 20)
    out, today = [], datetime.date.today().isoformat()
    for r in sample:
        page = norm(urllib.request.urlopen(urllib.request.Request(r["url"], headers={"User-Agent": UA}),
                                           timeout=60).read().decode("utf-8", "replace"))
        out.append({"concept": r["concept"], "study": r["study"], "variable": r["variable"], "name": r["name"],
                    "name_on_page": int(f"variable name : {r['name'].lower()}" in page),
                    "description_on_page": int(norm(r["description"]) in page), "url": r["url"],
                    "retrieved": today})
        time.sleep(0.5)
    with (CW / "dbgap_live_check.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    print(sum(o["name_on_page"] for o in out), "names and", sum(o["description_on_page"] for o in out),
          "descriptions of", len(out), "found on the live pages")
    for o in out:
        if not (o["name_on_page"] and o["description_on_page"]):
            print("  check:", o["variable"], o["name"], o["url"])


if __name__ == "__main__":
    main()

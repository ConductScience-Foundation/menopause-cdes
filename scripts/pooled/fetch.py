"""Download the public NHANES demographics and reproductive health files (SAS XPT) for every cycle from 1999-2000 to
August 2021-August 2023, cache them under tmp/nhanes/ and record URL, retrieval date, size and SHA-256 in
evidence/pooled/sources.json.

    py -3.12 scripts/pooled/fetch.py            # downloads only files not yet cached
    py -3.12 scripts/pooled/fetch.py --refresh  # downloads everything again
"""
import datetime
import hashlib
import json
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
CACHE = ROOT / "tmp" / "nhanes"
OUT = ROOT / "evidence" / "pooled" / "sources.json"
BASE = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/%s/DataFiles/%s.xpt"

# cycle label, folder year, demographics file, reproductive health file
CYCLES = [
    ("1999-2000", "1999", "DEMO", "RHQ"),
    ("2001-2002", "2001", "DEMO_B", "RHQ_B"),
    ("2003-2004", "2003", "DEMO_C", "RHQ_C"),
    ("2005-2006", "2005", "DEMO_D", "RHQ_D"),
    ("2007-2008", "2007", "DEMO_E", "RHQ_E"),
    ("2009-2010", "2009", "DEMO_F", "RHQ_F"),
    ("2011-2012", "2011", "DEMO_G", "RHQ_G"),
    ("2013-2014", "2013", "DEMO_H", "RHQ_H"),
    ("2015-2016", "2015", "DEMO_I", "RHQ_I"),
    ("2017-2018", "2017", "DEMO_J", "RHQ_J"),
    ("2017-March 2020 (pre-pandemic)", "2017", "P_DEMO", "P_RHQ"),
    ("August 2021-August 2023", "2021", "DEMO_L", "RHQ_L"),
]


def main():
    refresh = "--refresh" in sys.argv
    CACHE.mkdir(parents=True, exist_ok=True)
    old = {f["file"]: f for f in json.loads(OUT.read_text(encoding="utf-8"))["files"]} if OUT.exists() else {}
    files = []
    for cycle, year, *names in CYCLES:
        for name in names:
            url = BASE % (year, name)
            path = CACHE / (name + ".xpt")
            retrieved = old.get(name, {}).get("retrieved")
            if refresh or not path.exists():
                req = urllib.request.Request(url, headers={"User-Agent": "menopause-cdes-data-fetch"})
                with urllib.request.urlopen(req, timeout=120) as r:
                    body = r.read()
                if not body.startswith(b"HEADER RECORD*******LIBRARY HEADER RECORD"):
                    sys.exit("%s is not a SAS transport file" % url)
                path.write_bytes(body)
                retrieved = datetime.date.today().isoformat()
            body = path.read_bytes()
            files.append({"cycle": cycle, "file": name, "url": url, "retrieved": retrieved,
                          "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()})
            print("%-32s %-7s %9d %s" % (cycle, name, len(body), files[-1]["sha256"][:16]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "National Center for Health Statistics, National Health and Nutrition Examination Survey, public-use "
                  "data files (demographics and reproductive health questionnaire)",
        "home": "https://wwwn.cdc.gov/nchs/nhanes/",
        "files": files,
    }, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()

"""Fetch the public data dictionaries used by the "Check your study" page and its accuracy test.

  py -3.12 scripts/check_study/fetch.py

Writes:
  site/check/examples/nhanes-2017-2018-rhq_j.csv     demo: NHANES 2017-2018 reproductive health (from evidence/)
  site/check/examples/mesa-exam1-main.data_dict.xml  demo and tuning: MESA Exam 1 (dbGaP phs000209)
  site/check/examples/whi-form31-reproductive-history.data_dict.xml   demo: WHI Form 31 (dbGaP phs000200)
  site/check/examples/swan-phenotypes-baseline.data_dict.xml          demo: SWAN baseline (dbGaP phs001470)
  scripts/check_study/data/aric-hhxb.data_dict.xml   tuning: ARIC medical history, visit 2 (dbGaP phs000280)
  scripts/check_study/data/aric-rhxa.data_dict.xml   tuning: ARIC reproductive history, visit 1 (dbGaP phs000280)
  scripts/check_study/data/aric-geneva-subject-phenotypes.data_dict.xml   tuning: ARIC derived variables (phs000280)
  scripts/check_study/data/jhs-analysis1.data_dict.xml                     tuning: Jackson Heart Study visit 1 (phs000286)
  scripts/check_study/data/nhanes_mcq_j.json         tuning: NHANES 2017-2018 medical conditions (MCQ_J)
  scripts/check_study/data/fresh/*.data_dict.xml     fresh held-out set (run 3), labelled in FRESH in build.mjs
  scripts/check_study/data/sources.json              URL, retrieval date and SHA-256 of every file above

Public metadata only (variable names, descriptions and answer codes); no subject-level data. Standard library only.
"""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import io
import json
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "evidence"))
import nhanes_rhq  # noqa: E402  (reuse the codebook parser)

DATA = HERE / "data"
EXAMPLES = ROOT / "site" / "check" / "examples"
FTP = "https://ftp.ncbi.nlm.nih.gov/dbgap/studies/"
XML = {
    EXAMPLES / "mesa-exam1-main.data_dict.xml":
        FTP + "phs000209/phs000209.v13.p3/pheno_variable_summaries/phs000209.v13.pht001116.v10.MESA_Exam1Main.data_dict.xml",
    EXAMPLES / "whi-form31-reproductive-history.data_dict.xml":
        FTP + "phs000200/phs000200.v12.p3/pheno_variable_summaries/phs000200.v12.pht001000.v7.f31_rel1.data_dict.xml",
    EXAMPLES / "swan-phenotypes-baseline.data_dict.xml":
        FTP + "phs001470/phs001470.v1.p1/pheno_variable_summaries/phs001470.v1.pht008167.v1.CIDR_SWAN_Phenotypes_Baseline.data_dict.xml",
    DATA / "aric-hhxb.data_dict.xml":
        FTP + "phs000280/phs000280.v9.p3/pheno_variable_summaries/phs000280.v9.pht004103.v4.HHXB.data_dict.xml",
    DATA / "aric-rhxa.data_dict.xml":
        FTP + "phs000280/phs000280.v9.p3/pheno_variable_summaries/phs000280.v9.pht004151.v4.RHXA.data_dict.xml",
    DATA / "aric-geneva-subject-phenotypes.data_dict.xml":
        FTP + "phs000280/phs000280.v9.p3/pheno_variable_summaries/phs000280.v9.pht000114.v5.GENEVA_ARIC_Subject_Phenotypes.data_dict.xml",
    DATA / "jhs-analysis1.data_dict.xml":
        FTP + "phs000286/phs000286.v7.p2/pheno_variable_summaries/phs000286.v7.pht008729.v2.analysis1.data_dict.xml",
    # Fresh held-out set for run 3.
    DATA / "fresh" / "hmp-crohns-diet.data_dict.xml":
        FTP + "phs000252/phs000252.v2.p1/pheno_variable_summaries/phs000252.v2.pht001271.v1.HMP_Gut_Crohns_Diet_COMBO_Subject_Phenotypes.data_dict.xml",
    DATA / "fresh" / "gecco-pmh-ccfr-subject.data_dict.xml":
        FTP + "phs001078/phs001078.v1.p1/pheno_variable_summaries/phs001078.v1.pht005744.v1.GECCO_PMH_CCFR_Subject_Phenotypes.data_dict.xml",
    DATA / "fresh" / "gecco-pmh-ccfr-sample.data_dict.xml":
        FTP + "phs001078/phs001078.v1.p1/pheno_variable_summaries/phs001078.v1.pht005745.v1.GECCO_PMH_CCFR_Sample_Attributes.data_dict.xml",
    DATA / "fresh" / "apollo-4c.data_dict.xml":
        FTP + "phs003636/phs003636.v1.p1/pheno_variable_summaries/phs003636.v1.pht015306.v1.APOLLO_4C_Subject_Phenotypes.data_dict.xml",
    DATA / "fresh" / "ovarian-profiling.data_dict.xml":
        FTP + "phs004702/phs004702.v1.p1/pheno_variable_summaries/phs004702.v1.pht018042.v1.OC_Fallopian_Tubes_Subject_Phenotypes.data_dict.xml",
    DATA / "fresh" / "e2112-d1.data_dict.xml":
        FTP + "phs004252/phs004252.v1.p1/pheno_variable_summaries/phs004252.v1.pht017594.v1.NCT02115282_D1.data_dict.xml",
}
MCQ = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/MCQ_J.htm"
DEMO_CYCLE = "2017-2018"


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "menopause-cdes/0.3"})
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read()
    time.sleep(1)
    return body


def answers(values: list[dict]) -> str:
    """NHANES codebook rows as "code=label; ...", leaving out value ranges and the "." missing row."""
    return "; ".join(f"{v['code']}={v['label']}" for v in values
                     if v["code"] != "." and v["label"] != "Range of Values")


def main() -> None:
    (DATA / "fresh").mkdir(parents=True, exist_ok=True)
    EXAMPLES.mkdir(parents=True, exist_ok=True)
    today = dt.date.today().isoformat()
    sources = []

    for path, url in XML.items():
        raw = get(url)
        assert b"<data_table" in raw, f"not a dbGaP data dictionary: {url}"
        path.write_bytes(raw.replace(b"\r\n", b"\n"))
        sources.append({"file": path.relative_to(ROOT).as_posix(), "url": url, "retrieved": today,
                        "sha256": hashlib.sha256(raw).hexdigest()})

    raw = get(MCQ)
    variables = nhanes_rhq.parse(raw.decode("utf-8", errors="replace"))
    assert variables, "no variables parsed from MCQ_J"
    out = DATA / "nhanes_mcq_j.json"
    out.write_text(json.dumps({"cycle": DEMO_CYCLE, "file": "MCQ_J", "url": MCQ, "retrieved": today,
                               "sha256": hashlib.sha256(raw).hexdigest(), "variables": variables},
                              indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    sources.append({"file": out.relative_to(ROOT).as_posix(), "url": MCQ, "retrieved": today,
                    "sha256": hashlib.sha256(raw).hexdigest()})

    rhq = json.loads((ROOT / "evidence" / "crosswalk" / "nhanes_rhq_variables.json").read_text(encoding="utf-8"))
    cycle = next(c for c in rhq["cycles"] if c["cycle"] == DEMO_CYCLE)
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["variable", "label", "question", "answers"])
    for v in cycle["variables"]:
        w.writerow([v["name"], v["label"], v["text"], answers(v["values"])])
    demo = EXAMPLES / "nhanes-2017-2018-rhq_j.csv"
    demo.write_text(buf.getvalue(), encoding="utf-8", newline="\n")
    sources.append({"file": demo.relative_to(ROOT).as_posix(), "url": cycle["url"], "retrieved": cycle["retrieved"],
                    "sha256": cycle["sha256"], "note": "Written from evidence/crosswalk/nhanes_rhq_variables.json"})

    (DATA / "sources.json").write_text(json.dumps(sources, indent=1) + "\n", encoding="utf-8", newline="\n")
    for s in sources:
        print(s["file"], s["url"])


if __name__ == "__main__":
    main()

"""Map every NHANES cycle from 1999-2000 to August 2021-August 2023 onto the core menopause elements.

    py -3.12 scripts/pooled/fetch.py       # first: download the files into tmp/nhanes/
    py -3.12 scripts/pooled/harmonize.py

Reads the cached demographics and reproductive health files (their SHA-256 must match evidence/pooled/sources.json),
keeps women aged 40 and over who took part in the reproductive health interview, and writes
evidence/pooled/core_from_nhanes.csv (one row per woman per cycle) and evidence/pooled/coverage.json (what each
cycle supports for each element). Element variables follow evidence/crosswalk/nhanes_crosswalk.csv. Stage, type and
age at menopause come from site/js/stage.js, run by scripts/pooled/stage_rows.mjs.
"""
import csv
import hashlib
import json
import pathlib
import subprocess
import sys
import warnings

import pandas as pd

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from fetch import CACHE, CYCLES, ROOT  # noqa: E402

OUT = ROOT / "evidence" / "pooled"
LABELS = [c[0] for c in CYCLES]
EARLY, MID = LABELS[:2], LABELS[2:7]  # 1999-2002; 2003-2012
TOPCODED = LABELS[8:]  # 2015-2016 on: ages 19 and 60 mean "19 or under" and "60 or older"

# Elements in the file, in order. c01 and c03 are calendar months, which NHANES does not release: `age` carries the
# age in whole years and c22 the age at the last period, and the calculator uses them.
ELEMENTS = ["mcde-c02", "mcde-c22", "mcde-c04", "mcde-c05", "mcde-c06", "mcde-c07", "mcde-c07a", "mcde-c08", "mcde-c08a",
            "mcde-c09", "mcde-c10", "mcde-c11", "mcde-c20", "mcde-c21"]
COMPUTED = ["mcde-k01", "mcde-k01a", "mcde-k02", "mcde-k03", "mcde-k04", "mcde-k07"]


def span(first, last):
    return LABELS[LABELS.index(first):LABELS.index(last) + 1]


# What each cycle supports for each element: same, recoded or missing, with the reason. This is the grid on the page.
def coverage():
    c = {}

    def put(el, cycles, status, note, variables=""):
        for cy in cycles:
            c.setdefault(el, {})[cy] = {"status": status, "note": note, "variables": variables}

    put("mcde-c01", LABELS, "recoded", "Age in whole years only (top-coded at 85, from 2007-2008 at 80); no month "
        "or year of birth. The calculator takes the middle of the year of age.", "RIDAGEYR")
    put("mcde-c02", EARLY, "recoded", "Asks about regular periods; a period in the past year is read from when the "
        "last period was.", "RHQ030, RHQ050")
    put("mcde-c02", LABELS[2:], "same", "At least one period in the past 12 months.", "RHQ031")
    put("mcde-c03", LABELS, "missing", "No month or year of the last period. Women without a period in the past "
        "year give their age at it instead (c22).")
    put("mcde-c03", EARLY + MID[:2], "missing", "No month or year of the last period: days since it for periods in "
        "the past 2 months only. Women without a period in the past year give their age at it instead (c22).",
        "RHD080")
    put("mcde-c22", LABELS[:8], "same", "Same question, asked of women without a period in the past year.", "RHQ060")
    put("mcde-c22", TOPCODED, "recoded", "Same question; top-coded: 19 or under, 60 or older.", "RHQ060")
    for el in ("mcde-c04", "mcde-c05", "mcde-c11"):
        put(el, LABELS, "missing", "Never asked.")
    put("mcde-c06", EARLY, "recoded", "One reason only, and no hysterectomy answer; \"periods usually irregular\" "
        "and \"medical conditions or treatments\" become Other.", "RHQ040")
    put("mcde-c06", MID, "recoded", "One reason only; menopause and hysterectomy share one answer, split here by "
        "the hysterectomy question. \"Medical conditions or treatments\" becomes Other.", "RHD042")
    put("mcde-c06", LABELS[7:], "recoded", "One reason only, from pregnancy, breastfeeding, hysterectomy, menopause "
        "or other.", "RHD043")
    put("mcde-c07", LABELS, "same", "Same question; whether a partial hysterectomy counts changes between cycles.",
        "RHD280")
    put("mcde-c07a", span("1999-2000", "2013-2014"), "same", "Age in years.", "RHQ290, RHQ291")
    put("mcde-c07a", span("2015-2016", "2017-2018"), "recoded", "Top-coded: 19 or under, 60 or older.", "RHQ291")
    put("mcde-c07a", LABELS[10:], "missing", "Not in the public file.")
    put("mcde-c08", span("1999-2000", "2005-2006"), "same", "None, one or both, from two questions.",
        "RHQ300, RHQ310")
    put("mcde-c08", LABELS[4:], "recoded", "Asks only about both ovaries; one ovary removed is recorded as none.",
        "RHQ305")
    put("mcde-c08a", span("1999-2000", "2005-2006"), "same", "Age when both, or the second, were removed.",
        "RHQ320, RHQ330, RHQ340")
    put("mcde-c08a", span("2007-2008", "2013-2014"), "same", "Age when both, or the last, were removed.", "RHQ332")
    put("mcde-c08a", TOPCODED, "recoded", "Top-coded: 19 or under, 60 or older.", "RHQ332")
    put("mcde-c09", span("1999-2000", "2011-2012"), "recoded", "Current use asked for estrogen, progestin and "
        "combined pills and patches; not for creams, vaginal forms or injections. Ever use with no current pill or "
        "patch is past use, which may hide a current cream or vaginal form.",
        "RHQ540, RHQ558, RHQ566, RHQ574, RHQ584, RHQ600")
    put("mcde-c09", span("2013-2014", "2017-March 2020 (pre-pandemic)"), "missing", "Only ever use is asked.",
        "RHQ540")
    put("mcde-c09", LABELS[11:], "missing", "No hormone therapy questions.")
    put("mcde-c10", span("1999-2000", "2011-2012"), "recoded", "Pill or patch, from the current-use questions.",
        "RHQ558, RHQ566, RHQ574, RHQ584, RHQ600")
    put("mcde-c10", LABELS[7:], "missing", "Not asked about current use.")
    put("mcde-c20", span("1999-2000", "2005-2006"), "recoded", "Youngest age at first use of estrogen, progestin "
        "or combined pills or patches; first use of creams, vaginal forms or injections is not asked.",
        "RHQ556, RHQ564, RHQ572, RHQ582, RHQ598")
    put("mcde-c20", LABELS[4:], "missing", "Age at first use is not asked.")
    put("mcde-c21", span("1999-2000", "2011-2012"), "recoded", "Birth control pills or injectables now; the patch, "
        "ring, implant and hormonal IUD are not asked.", "RHQ420, RHD440 or RHD442, RHQ510, RHQ520")
    put("mcde-c21", LABELS[7:], "missing", "Current birth control is not asked.")
    put("mcde-k01", span("1999-2000", "2011-2012"), "recoded", "Postmenopause stages from whole years since the "
        "last period. Women still having periods cannot be split into reproductive, early or late transition: "
        "c04 and c05 are never asked. From 2007-2008, age at first hormone therapy (c20) is not asked, so the final "
        "period of a woman who ever used it cannot be confirmed.")
    put("mcde-k01", LABELS[7:], "recoded", "As before, and current hormone therapy and birth control are not asked, "
        "so women using them are staged as if their bleeding were natural.")
    put("mcde-k02", LABELS, "recoded", "From the reason periods stopped, hysterectomy and ovary questions and their "
        "ages.")
    put("mcde-k03", LABELS, "recoded", "Age at the last period, or at removal of both ovaries, in whole years.")
    put("mcde-k04", LABELS, "recoded", "Age now minus age at menopause, in whole years.")
    put("mcde-k07", LABELS, "recoded", "Given whenever bleeding cannot show menopausal status: age 56 or older. "
        "Smoking is not read here, so the Nurses' Health Study's 54 for current smokers is not used.")
    return c


def yn(s):
    """NHANES 1 yes, 2 no, 9 don't know -> element 1, 0, 99. Refused and blank -> missing."""
    return s.map({1: 1, 2: 0, 9: 99})


def age(s):
    return s.where(s < 777)


def load(name):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # pandas notes a future change to XPT text decoding; no text columns are read
        return pd.read_sas(CACHE / (name + ".xpt"), format="xport", encoding=None)


def harmonize(label, demo, rhq):
    """One cycle: NHANES columns in, element values (numbers, or ';'-joined lists) and flags out."""
    d = demo[(demo.RIAGENDR == 2) & (demo.RIDAGEYR >= 40)].merge(rhq, on="SEQN")
    g = lambda col: d[col] if col in d else pd.Series(float("nan"), index=d.index)  # noqa: E731
    v = pd.DataFrame(index=d.index)
    flag = {}

    if "RHQ031" in d:
        v["mcde-c02"] = yn(d.RHQ031)
    else:  # regular periods; otherwise a last period under 12 months ago counts as a period in the past year
        last = d.RHQ050.map(lambda x: 1 if x in (1, 2, 3, 4, 5) else 0 if x == 6 else 99 if x == 99 else None)
        v["mcde-c02"] = d.RHQ030.map({1: 1, 9: 99}).fillna(last.where(d.RHQ030 == 2))

    hyst = yn(d.RHD280)
    if "RHQ040" in d:
        v["mcde-c06"] = d.RHQ040.map({1: "9", 2: "9", 3: "9", 4: "10", 5: "1", 6: "10", 99: "99"})
    elif "RHD042" in d:
        v["mcde-c06"] = d.RHD042.map({1: "9", 2: "9", 7: "1", 8: "10", 9: "10", 99: "99"})
        v.loc[(d.RHD042 == 7) & (hyst == 1), "mcde-c06"] = "2"
    else:
        v["mcde-c06"] = d.RHD043.map({1: "9", 2: "9", 3: "2", 7: "1", 9: "10", 99: "99"})

    v["mcde-c22"] = age(d.RHQ060)
    v["mcde-c07"] = hyst
    v["mcde-c07a"] = age(g("RHQ290").fillna(g("RHQ291"))).where(hyst == 1)

    if "RHQ300" in d:
        v["mcde-c08"] = d.RHQ300.map({2: 0, 9: 99}).fillna(d.RHQ310.map({1: 2, 2: 1, 9: 99}).where(d.RHQ300 == 1))
        both = age(d.RHQ330.where(d.RHQ320 == 1).fillna(d.RHQ340.where(d.RHQ320 == 2)))
    else:
        v["mcde-c08"] = d.RHQ305.map({1: 2, 2: 0, 9: 99})
        both = age(d.RHQ332)
    v["mcde-c08a"] = both.where(v["mcde-c08"] == 2)

    if "RHQ558" in d:
        now = lambda *cols: pd.concat([d[c] == 1 for c in cols], axis=1).any(axis=1)  # noqa: E731
        e, ep, p = now("RHQ558", "RHQ584"), now("RHQ574", "RHQ600"), now("RHQ566")
        pill, patch = now("RHQ558", "RHQ566", "RHQ574"), now("RHQ584", "RHQ600")
        asked = ["RHQ554", "RHQ558", "RHQ562", "RHQ566", "RHQ570", "RHQ574", "RHQ580", "RHQ584", "RHQ596", "RHQ600"]
        unsure = pd.concat([d[c] == 9 for c in asked], axis=1).any(axis=1)
        c09 = d.RHQ540.map({1: 5, 2: 0, 9: 99})  # ever used, none now: past use
        c09[(d.RHQ540 == 1) & unsure] = 99
        c09[p] = 3
        c09[e] = 1
        c09[ep | (e & p)] = 2
        v["mcde-c09"] = c09
        v["mcde-c10"] = (pill.map({True: "1", False: ""}) + ";" + patch.map({True: "2", False: ""})).str.strip(";")
        v["mcde-c10"] = v["mcde-c10"].where(v["mcde-c10"] != "")
    if "RHQ556" in d:  # youngest age at first use of any pill or patch
        v["mcde-c20"] = pd.concat([age(d[c]) for c in ("RHQ556", "RHQ564", "RHQ572", "RHQ582", "RHQ598")],
                                  axis=1).min(axis=1).where(v["mcde-c09"].isin([1, 2, 3, 4, 5]))
    pill = g("RHD440").fillna(g("RHD442"))
    if pill.notna().any():  # pills now (asked if ever taken) or injectables now (asked if ever used)
        p = pill.map({1: 1, 2: 0, 9: 99}).fillna(d.RHQ420.map({2: 0}))
        j = d.RHQ520.map({1: 1, 2: 0, 9: 99}).fillna(d.RHQ510.map({2: 0}))
        v["mcde-c21"] = ((p == 1) | (j == 1)).map({True: 1, False: float("nan")}).fillna(
            ((p == 0) & (j == 0)).map({True: 0, False: float("nan")})).fillna(
            ((p == 99) | (j == 99)).map({True: 99, False: float("nan")}))

    for el in ELEMENTS:
        if el not in v:
            v[el] = float("nan")
    cov = COVERAGE
    for el in ELEMENTS:
        status = cov[el][label]["status"]
        flag[el] = v[el].notna().map({True: status, False: "missing"})
    # Per-value exceptions: only a top code is a recode; ovaries "both" and "don't know" carry over unchanged.
    for el in ("mcde-c07a", "mcde-c08a", "mcde-c22"):
        if label in TOPCODED:
            flag[el] = flag[el].mask(v[el].notna() & ~v[el].isin([19, 60]), "same")
    if label not in span("1999-2000", "2005-2006"):
        flag["mcde-c08"] = flag["mcde-c08"].mask(v["mcde-c08"].isin([2, 99]), "same")

    out = pd.DataFrame({
        "SEQN": d.SEQN.astype(int),
        "cycle": label,
        "age": d.RIDAGEYR.astype(int),
        "weight_mec": d["WTMECPRP" if "WTMECPRP" in d else "WTMEC2YR"].round(4),
        "weight_mec_4yr": g("WTMEC4YR").round(4),
        "SDMVSTRA": d.SDMVSTRA.astype(int),
        "SDMVPSU": d.SDMVPSU.astype(int),
    })
    for el in ELEMENTS:
        out[el] = v[el]
        out[el + "_q"] = flag[el]
    return out


def computed(rows):
    """Run site/js/stage.js on every row through scripts/pooled/stage_rows.mjs."""
    keep = ["age"] + ELEMENTS
    payload = rows[keep].astype(object).where(rows[keep].notna(), None).to_dict("records")
    r = subprocess.run(["node", str(ROOT / "scripts" / "pooled" / "stage_rows.mjs")], input=json.dumps(payload),
                       capture_output=True, text=True, check=True, encoding="utf-8")
    return pd.DataFrame(json.loads(r.stdout), index=rows.index)


def num(x):
    if pd.isna(x):
        return ""
    if isinstance(x, float) and x.is_integer():
        return str(int(x))
    return str(x)


COVERAGE = coverage()


def main():
    sources = json.loads((OUT / "sources.json").read_text(encoding="utf-8"))["files"]
    for f in sources:
        if hashlib.sha256((CACHE / (f["file"] + ".xpt")).read_bytes()).hexdigest() != f["sha256"]:
            sys.exit("%s differs from sources.json; run scripts/pooled/fetch.py" % f["file"])
    parts = [harmonize(label, load(demo), load(rhq)) for label, _, demo, rhq in CYCLES]
    rows = pd.concat(parts, ignore_index=True)
    k = computed(rows)
    for el in COMPUTED:
        rows[el] = k[el]
        rows[el + "_q"] = k[el].notna().map({True: "recoded", False: "missing"})

    cols = list(rows.columns)
    with (OUT / "core_from_nhanes.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(cols)
        for rec in rows.itertuples(index=False):
            cells = [num(x) for x in rec]
            assert not any("," in c for c in cells), cells  # keeps the file splittable on commas
            w.writerow(cells)
    (OUT / "coverage.json").write_text(json.dumps({
        "cycles": LABELS,
        "elements": ["mcde-c01", "mcde-c02", "mcde-c03"] + ELEMENTS[1:] + ["mcde-k01", "mcde-k02", "mcde-k03",
                                                                          "mcde-k04", "mcde-k07"],
        "coverage": COVERAGE,
    }, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(rows.groupby("cycle", sort=False).size().to_string())
    print("%d rows, %d women-cycles" % (len(rows), rows[["SEQN", "cycle"]].drop_duplicates().shape[0]))


if __name__ == "__main__":
    main()

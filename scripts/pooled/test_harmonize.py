"""Hand-made NHANES rows through the harmonizer, and the design-based share on a design small enough to check by hand.

    py -3.12 scripts/pooled/test_harmonize.py
"""
import pathlib
import sys

import pandas as pd

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from harmonize import harmonize  # noqa: E402
from page import prop  # noqa: E402

N = float("nan")


def frames(people, **rhq):
    demo = pd.DataFrame(people, columns=["SEQN", "RIAGENDR", "RIDAGEYR"]).assign(
        WTMEC2YR=1000.0, WTMEC4YR=500.0, SDMVSTRA=1, SDMVPSU=1)
    return demo, pd.DataFrame({"SEQN": [p[0] for p in people], **rhq})


def by_seqn(out):
    return out.set_index("SEQN")


def test_1999_2000():
    people = [(1, 2, 58), (2, 2, 45), (3, 2, 62), (4, 2, 50), (5, 2, 30), (6, 1, 60)]
    hormones = {c: [N] * 6 for c in ["RHQ554", "RHQ562", "RHQ566", "RHQ570", "RHQ574", "RHQ580", "RHQ584", "RHQ596"]}
    hormones["RHQ558"] = [1, N, N, 1, N, N]
    hormones["RHQ554"] = [1, N, 9, 1, N, N]
    hormones["RHQ600"] = [N, N, N, 1, N, N]
    demo, rhq = frames(
        people, RHQ030=[2, 2, 1, 1, 1, N], RHQ040=[5, 4, N, N, N, N], RHQ050=[6, 3, N, N, N, N],
        RHQ060=[50, N, N, N, N, N], RHD280=[2, 2, 1, 2, 2, N], RHQ290=[N, N, 40, N, N, N],
        RHQ300=[2, 1, 2, 2, 2, N], RHQ310=[N, 1, N, N, N, N], RHQ320=[N, 2, N, N, N, N],
        RHQ330=[N, 40, N, N, N, N], RHQ340=[N, 44, N, N, N, N], RHQ540=[1, 2, 1, 1, 2, N], **hormones)
    o = by_seqn(harmonize("1999-2000", demo, rhq))
    assert list(o.index) == [1, 2, 3, 4], "women 40 and over only"
    assert (o.loc[1, "mcde-c02"], o.loc[1, "mcde-c06"], o.loc[1, "mcde-c22"], o.loc[1, "mcde-c22_q"]) == (0, "1", 50, "same")
    assert (o.loc[2, "mcde-c02"], o.loc[2, "mcde-c06"]) == (1, "10"), "irregular periods, last 3-5 months ago"
    assert (o.loc[2, "mcde-c08"], o.loc[2, "mcde-c08a"], o.loc[2, "mcde-c08_q"]) == (2, 44, "same")
    assert (o.loc[3, "mcde-c07"], o.loc[3, "mcde-c07a"], o.loc[3, "mcde-c09"]) == (1, 40, 99)
    assert (o.loc[1, "mcde-c09"], o.loc[1, "mcde-c10"], o.loc[1, "mcde-c09_q"]) == (1, "1", "recoded")
    assert (o.loc[4, "mcde-c09"], o.loc[4, "mcde-c10"]) == (2, "1;2"), "estrogen pill and combined patch"
    assert (o.loc[2, "mcde-c09"], o.loc[2, "mcde-c10_q"]) == (0, "missing")
    assert o.loc[1, "weight_mec_4yr"] == 500.0 and o["mcde-c04_q"].eq("missing").all()


def test_age_first_hormones_and_birth_control():
    people = [(1, 2, 58), (2, 2, 45), (3, 2, 62), (4, 2, 50)]
    hormones = {c: [N] * 4 for c in ["RHQ554", "RHQ558", "RHQ562", "RHQ566", "RHQ570", "RHQ574", "RHQ580", "RHQ584",
                                     "RHQ596", "RHQ600"]}
    hormones["RHQ558"] = [N, N, 2, N]
    ages = {"RHQ556": [N, N, 51, N], "RHQ564": [N, N, N, N], "RHQ572": [N, N, 49, N], "RHQ582": [N, N, N, N],
            "RHQ598": [N, N, N, N]}
    demo, rhq = frames(
        people, RHQ031=[2, 1, 2, 1], RHD042=[7, N, 7, N], RHQ060=[50, N, 48, N], RHD280=[2, 2, 2, 2],
        RHQ291=[N] * 4, RHQ300=[2, 2, 2, 2], RHQ310=[N] * 4, RHQ320=[N] * 4, RHQ330=[N] * 4, RHQ340=[N] * 4,
        RHQ540=[2, 2, 1, 2], RHQ420=[2, 1, 1, 1], RHD442=[N, 1, 2, 2], RHQ510=[2, 2, 1, 2], RHQ520=[N, N, 9, N],
        **hormones, **ages)
    o = by_seqn(harmonize("2003-2004", demo, rhq))
    assert (o.loc[3, "mcde-c09"], o.loc[3, "mcde-c20"]) == (5, 49), "past use; youngest first-use age"
    assert pd.isna(o.loc[1, "mcde-c20"]), "never used"
    assert list(o["mcde-c21"]) == [0, 1, 99, 0], "never took pills; pills now; injectables unsure; pills not now"


def test_2009_2010_and_2017_2018():
    demo, rhq = frames([(1, 2, 70), (2, 2, 52)], RHQ031=[2, 2], RHD042=[7, 7], RHQ060=[48, 49], RHD280=[1, 2],
                       RHQ291=[45, N], RHQ305=[2, 1], RHQ332=[N, 48])
    o = by_seqn(harmonize("2009-2010", demo, rhq))
    assert (o.loc[1, "mcde-c06"], o.loc[2, "mcde-c06"]) == ("2", "1"), "menopause/hysterectomy split by RHD280"
    assert (o.loc[1, "mcde-c08"], o.loc[1, "mcde-c08_q"]) == (0, "recoded"), "none or one ovary"
    assert (o.loc[2, "mcde-c08"], o.loc[2, "mcde-c08_q"], o.loc[2, "mcde-c08a"]) == (2, "same", 48)

    demo, rhq = frames([(1, 2, 66)], RHQ031=[2], RHD043=[3], RHQ060=[N], RHD280=[1], RHQ291=[60], RHQ305=[1],
                       RHQ332=[45])
    o = by_seqn(harmonize("2017-2018", demo, rhq))
    assert (o.loc[1, "mcde-c06"], o.loc[1, "mcde-c07a"], o.loc[1, "mcde-c07a_q"]) == ("2", 60, "recoded")
    assert (o.loc[1, "mcde-c08a_q"], o.loc[1, "mcde-c09_q"]) == ("same", "missing")

    demo, rhq = frames([(1, 2, 70), (2, 2, 66)], RHQ031=[2, 2], RHD043=[7, 7], RHQ060=[60, 52], RHD280=[2, 2],
                       RHQ291=[N, N], RHQ305=[2, 2], RHQ332=[N, N])
    o = by_seqn(harmonize("2017-2018", demo, rhq))
    assert list(o["mcde-c22_q"]) == ["recoded", "same"], "only the top code 60 is a recode"


def test_prop():
    # Two strata of two PSUs, one woman each, equal weights: p = 0.75, var = 2 * 0.125^2 * 2 = 0.0625, df = 2.
    c = pd.DataFrame({"SDMVSTRA": [1, 1, 2, 2], "SDMVPSU": [1, 2, 1, 2]})
    r = prop(c, pd.Series([1.0, 0, 1, 1]), pd.Series([1.0] * 4), pd.Series([1.0] * 4))
    assert (r["pct"], r["se"], r["df"], r["lo"], r["hi"], r["n"], r["cases"]) == (75.0, 25.0, 2, 0.0, 100.0, 4, 3)


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)

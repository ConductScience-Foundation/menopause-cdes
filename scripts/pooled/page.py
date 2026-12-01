"""Survey-weighted figures from evidence/pooled/core_from_nhanes.csv, and the page site/pooled/index.html.

    py -3.12 scripts/pooled/page.py

Writes evidence/pooled/results.json (every number on the page) and site/pooled/index.html. Standard errors are
Taylor linearized with NHANES strata (SDMVSTRA) and primary sampling units (SDMVPSU); 95% intervals use t with
(PSUs minus strata) degrees of freedom, as SAS PROC SURVEYFREQ does.
"""
import html
import json
import pathlib

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[2]
EV = ROOT / "evidence" / "pooled"
REPO = "https://github.com/ConductScience-Foundation/menopause-cdes/blob/main/"
T975 = {1: 12.7062, 2: 4.3027, 3: 3.1824, 4: 2.7764, 5: 2.5706, 6: 2.4469, 7: 2.3646, 8: 2.306, 9: 2.2622,
        10: 2.2281, 11: 2.201, 12: 2.1788, 13: 2.1604, 14: 2.1448, 15: 2.1314, 16: 2.1199, 17: 2.1098,
        18: 2.1009, 19: 2.093, 20: 2.086, 21: 2.0796, 22: 2.0739, 23: 2.0687, 24: 2.0639}  # t(0.975, df)
HT_CYCLES = 7  # 1999-2000 to 2011-2012 ask about current use
SHORT = {"2017-March 2020 (pre-pandemic)": "2017-20", "August 2021-August 2023": "2021-23"}

# Sprague BL, Trentham-Dietz A, Cronin KA. Obstet Gynecol 2012;120(3):595-603, PubMed 22914469, PMC3607288.
# Table 2, current use of oral postmenopausal hormones, any formulation: percent, 95% CI, 1999-2000 to 2009-2010.
SPRAGUE = {
    (40, 49): [(12.3, 8.0, 16.6), (12.1, 7.6, 16.6), (5.8, 3.8, 7.8), (5.3, 1.0, 9.6), (3.4, 1.3, 5.5), (2.5, 0.6, 4.3)],
    (50, 59): [(38.3, 30.1, 46.5), (32.5, 25.9, 39.1), (18.6, 11.5, 25.6), (10.0, 6.5, 13.5), (4.9, 1.1, 8.7),
               (6.7, 2.5, 10.9)],
    (60, 69): [(29.0, 22.4, 35.5), (37.2, 31.9, 42.5), (19.4, 14.6, 24.3), (6.8, 2.3, 11.3), (9.7, 4.5, 14.9),
               (7.1, 2.3, 11.8)],
    (70, 79): [(20.9, 11.7, 30.2), (19.8, 13.9, 25.7), (9.0, 5.3, 12.8), (3.4, 0.0, 6.9), (7.8, 3.8, 11.9),
               (5.0, 1.9, 8.1)],
    (80, 200): [(6.6, 2.9, 10.4), (11.8, 6.0, 17.5), (7.9, 4.4, 11.4), (1.7, 1.1, 2.3), (3.9, 1.1, 6.8),
                (2.1, 0.0, 4.4)],
}

AGE_BANDS = [(40, 44), (45, 49), (50, 54), (55, 59), (60, 64), (65, 74), (75, 200)]
STAGE_GROUPS = [  # label, k01 codes (11 only with a period in the past year), color
    ("Periods in the past year", [11], "#257de0"),
    ("Postmenopause, under 5 years", [4, 5], "#f47230"),
    ("Postmenopause, 5 years or more", [6, 7], "#00b894"),
    ("Postmenopause, time unknown", [8], "#f2a600"),
    ("Both ovaries removed", [9], "#ee7fac"),
    ("Cannot be read from bleeding", [10], "#008a17"),
]


def prop(c, y, dom, w):
    """Weighted share of y in domain dom, design-based 95% interval. c holds one cycle's rows (all strata and PSUs)."""
    wd = w * dom
    tot = wd.sum()
    p = float((wd * y).sum() / tot)
    z = (wd * (y - p) / tot).groupby([c.SDMVSTRA, c.SDMVPSU]).sum()
    var = 0.0
    for _, g in z.groupby(level=0):
        n = len(g)
        var += n / (n - 1) * float(((g - g.mean()) ** 2).sum())
    df = int(z.size - z.index.get_level_values(0).nunique())
    half = T975[df] * var ** 0.5
    return {"pct": round(100 * p, 1), "lo": round(100 * max(p - half, 0), 1), "hi": round(100 * min(p + half, 1), 1),
            "se": round(100 * var ** 0.5, 2), "df": df, "n": int(dom.sum()), "cases": int((dom * y).sum())}


def compute():
    d = pd.read_csv(EV / "core_from_nhanes.csv", dtype={"mcde-c06": str, "mcde-c10": str, "mcde-k01a": str})
    cov = json.loads((EV / "coverage.json").read_text(encoding="utf-8"))
    cycles = cov["cycles"]
    known = d["mcde-c09"].isin([0, 1, 2, 3, 4, 5])
    using = d["mcde-c09"].isin([1, 2, 3, 4]).astype(float)
    oral = d["mcde-c10"].fillna("").str.split(";").map(lambda x: "1" in x).astype(float)

    ht = []
    for i, cy in enumerate(cycles):
        c = d[d.cycle == cy]
        if i < HT_CYCLES:
            dom = (c.age.between(50, 64) & known[c.index]).astype(float)
            ht.append({"cycle": cy, **prop(c, using[c.index], dom, c.weight_mec)})
        else:
            ht.append({"cycle": cy, "note": cov["coverage"]["mcde-c09"][cy]["note"]})

    val = []
    for (lo, hi), theirs in SPRAGUE.items():
        for cy, t in zip(cycles[:6], theirs):
            c = d[d.cycle == cy]
            dom = (c.age.between(lo, hi) & known[c.index]).astype(float)
            r = prop(c, oral[c.index], dom, c.weight_mec)
            val.append({"ages": "%d to %d" % (lo, hi) if hi < 200 else "%d and over" % lo, "cycle": cy, **r,
                        "paper": t[0], "paper_lo": t[1], "paper_hi": t[2], "inside": bool(t[1] <= r["pct"] <= t[2])})

    # Stage by age: each cycle that asks current hormone use, and the seven combined with NCHS's combined weights.
    early = d.cycle.isin(cycles[:2])
    pooled_w = np.where(early, d.weight_mec_4yr * 2 / HT_CYCLES, d.weight_mec / HT_CYCLES)
    answered = d["mcde-c02"].isin([0, 1])
    # "Not enough answers" without a period in the past year means no reason was given: not staged from bleeding.
    k01 = d["mcde-k01"].mask((d["mcde-k01"] == 11) & (d["mcde-c02"] == 0), 10)
    views = [("1999-2000 to 2011-2012 combined", d.cycle.isin(cycles[:HT_CYCLES]), pooled_w)]
    views += [(cy, d.cycle == cy, d.weight_mec) for cy in cycles[:HT_CYCLES]]
    stage = []
    for name, sel, w in views:
        rows = []
        for lo, hi in AGE_BANDS:
            m = sel & answered & d.age.between(lo, hi)
            ww = pd.Series(w, index=d.index)[m]
            k = k01[m]
            shares = [round(100 * ww[k.isin(codes)].sum() / ww.sum(), 1) for _, codes, _ in STAGE_GROUPS]
            rows.append({"ages": "%d to %d" % (lo, hi) if hi < 200 else "%d and over" % lo, "n": int(m.sum()),
                         "shares": shares})
        stage.append({"view": name, "rows": rows})
    assert all(abs(sum(r["shares"]) - 100) < 0.5 for v in stage for r in v["rows"]), "stage groups must cover k01"

    # Why women 55 to 59 in 1999-2000 to 2011-2012 cannot be staged from bleeding, weighted.
    m = views[0][1] & answered & d.age.between(55, 59) & (k01 == 10)
    w = pd.Series(pooled_w, index=d.index)[m]
    why = d.loc[m, "mcde-k01a"].fillna("").str.split(";")
    cannot = {"hysterectomy_or_hormones": round(100 * w[why.map(lambda x: "1" in x or "4" in x)].sum() / w.sum(), 1),
              "before_40": round(100 * w[why.map(lambda x: "10" in x)].sum() / w.sum(), 1)}
    # From 2007-2008 age at first hormone therapy (c20) is not asked, so a past or current user is not staged. Those
    # barred by nothing else are the most c20 could add back, in points of all women 55 to 59; the 1999-2006 share of
    # such users whose therapy began after the final period gives the likely part.
    all5559 = pd.Series(pooled_w, index=d.index)[views[0][1] & answered & d.age.between(55, 59)].sum()
    gap = why.map(lambda x: x == ["4"]) & d.loc[m, "cycle"].isin(cycles[4:HT_CYCLES])
    e = views[0][1] & answered & d.age.between(55, 59) & d.cycle.isin(cycles[:4]) & d["mcde-c09"].isin([1, 2, 3, 4, 5])
    e_why = d.loc[e, "mcde-k01a"].fillna("").str.split(";")
    e_staged = d.loc[e, "mcde-k01"].between(4, 8)
    e_w = pd.Series(pooled_w, index=d.index)[e]
    rate = e_w[e_staged].sum() / e_w[e_staged | e_why.map(lambda x: x == ["4"])].sum()
    cannot["no_c20_at_most"] = round(100 * w[gap].sum() / all5559, 1)
    cannot["no_c20_likely"] = round(100 * rate * w[gap].sum() / all5559, 1)

    # Order of events, counted over distinct women (2017-2018 is inside the 2017-March 2020 file).
    u = d[d.cycle != "2017-2018"]
    hyst65 = u[(u.age >= 65) & (u["mcde-c07"] == 1) & (u["mcde-c08"] != 2)]
    order = {
        "ovaries_removed_after_final_period": int(((u["mcde-c08"] == 2) & (u["mcde-k02"] == 1) &
                                                   u["mcde-k01"].between(4, 8)).sum()),
        "hysterectomy_65_plus": int(len(hyst65)),
        "hysterectomy_65_plus_staged": int(hyst65["mcde-k01"].between(4, 8).sum()),
        "hysterectomy_65_plus_not_staged": int((hyst65["mcde-k01"] == 10).sum()),
        "hysterectomy_65_plus_convention": int((hyst65["mcde-k07"] == 1).sum()),
    }

    grid = {cy: {s: sum(cov["coverage"][el][cy]["status"] == s for el in cov["elements"])
                 for s in ("same", "recoded", "missing")} for cy in cycles}
    return {
        # The 2017-March 2020 file holds the 2017-2018 sample under new numbers, so distinct women leave 2017-2018 out.
        "rows": int(len(d)), "women": int((d.cycle != "2017-2018").sum()), "cycles": cycles, "by_cycle": d.groupby("cycle", sort=False).size().to_dict(),
        "grid": grid, "ht": ht, "validation": val, "stage": stage, "cannot_55_59": cannot, "order": order,
        "stage_groups": [g[0] for g in STAGE_GROUPS], "coverage": cov,
    }


E = html.escape


def short(cy):
    return SHORT.get(cy, cy[:5] + cy[7:9])


def page(r):
    cov, cycles = r["coverage"], r["cycles"]
    labels = {p.stem: json.loads(p.read_text(encoding="utf-8"))["label"] for p in (ROOT / "elements").glob("*.json")}
    ht = [h for h in r["ht"] if "pct" in h]
    val = r["validation"]
    v5059 = [v for v in val if v["ages"] == "50 to 59"]
    gap = max(abs(v["pct"] - v["paper"]) for v in val)
    inside = sum(v["inside"] for v in val)

    # Figure 1: the grid.
    word = {"same": "Same", "recoded": "Recoded", "missing": "None"}
    head = "".join('<th scope="col">%s</th>' % E(short(cy)) for cy in cycles)
    body = []
    for el in cov["elements"]:
        cells = []
        for cy in cycles:
            x = cov["coverage"][el][cy]
            tip = "%s, %s: %s%s" % (el[5:], cy, x["note"], " (%s)" % x["variables"] if x["variables"] else "")
            cells.append('<td class="pl-%s" title="%s">%s</td>' % (x["status"], E(tip), word[x["status"]]))
        body.append('<tr><th scope="row"><span class="pl-id">%s</span> %s</th>%s</tr>'
                    % (E(el[5:]), E(labels[el].replace(" (STRAW+10)", "")), "".join(cells)))
    notes = []
    for el in cov["elements"]:
        runs = []
        for cy in cycles:
            x = cov["coverage"][el][cy]
            if runs and runs[-1][2] == (x["status"], x["note"]):
                runs[-1][1] = cy
            else:
                runs.append([cy, cy, (x["status"], x["note"])])
        parts = ["%s: %s" % (a if a == b else "%s to %s" % (a, b), n) for a, b, (s, n) in runs]
        notes.append("<li><strong>%s %s.</strong> %s</li>" % (E(el[5:]), E(labels[el]), E(" ".join(parts))))
    g_new, g_old = r["grid"][cycles[-1]], r["grid"][cycles[0]]

    # Figure 2: hormone therapy, women 50 to 64.
    top = 50
    ticks = "".join('<span class="pl-tick" style="left:%d%%"><span>%d%%</span></span>' % (100 * t / top, t)
                    for t in range(0, top + 1, 10))
    hrows = []
    for h in r["ht"]:
        if "pct" in h:
            tip = "%s: %.1f%% (95%% CI %.1f to %.1f), %d of %d women" % (h["cycle"], h["pct"], h["lo"], h["hi"],
                                                                          h["cases"], h["n"])
            hrows.append(
                '<div class="pl-hrow" title="%s"><span class="pl-hlabel">%s</span>'
                '<span class="pl-track">%s<span class="pl-ci" style="left:%.2f%%;width:%.2f%%"></span>'
                '<span class="pl-dot" style="left:%.2f%%"></span></span>'
                '<span class="pl-hval">%.1f%% <span class="pl-muted">(%.1f to %.1f)</span></span></div>'
                % (E(tip), E(h["cycle"]), ticks.replace("<span>", '<span class="pl-tl">'), 100 * h["lo"] / top,
                   100 * (h["hi"] - h["lo"]) / top, 100 * h["pct"] / top, h["pct"], h["lo"], h["hi"]))
        else:
            hrows.append('<div class="pl-hrow pl-none"><span class="pl-hlabel">%s</span>'
                         '<span class="pl-track pl-empty">%s</span></div>' % (E(h["cycle"]), E(h["note"])))
    axis = '<div class="pl-hrow pl-axisrow" aria-hidden="true"><span class="pl-hlabel"></span>' \
           '<span class="pl-track pl-axis">%s</span></div>' % ticks

    # Figure 3: stage by age.
    legend = "".join('<li><span class="pl-sw" style="background:%s"></span>%s</li>' % (c, E(n))
                     for n, _, c in STAGE_GROUPS)
    opts, blocks = [], []
    for i, v in enumerate(r["stage"]):
        key = "s%d" % i
        opts.append('<option value="%s">%s</option>' % (key, E(v["view"])))
        bars, trs = [], []
        for row in v["rows"]:
            segs = "".join('<span style="flex-grow:%s;background:%s" title="%s, %s: %.1f%%"></span>'
                           % (s, STAGE_GROUPS[j][2], E(row["ages"]), E(STAGE_GROUPS[j][0]), s)
                           for j, s in enumerate(row["shares"]) if s > 0)
            bars.append('<div class="pl-srow"><span class="pl-slabel">%s</span><span class="pl-sbar" role="img" '
                        'aria-label="Ages %s: %s">%s</span><span class="pl-sn">%s</span></div>'
                        % (E(row["ages"]), E(row["ages"]), E("; ".join("%s %.1f%%" % (STAGE_GROUPS[j][0], s)
                                                                      for j, s in enumerate(row["shares"]))),
                           segs, "{:,}".format(row["n"])))
            trs.append("<tr><th scope=\"row\">%s</th>%s<td class=\"pl-n\">%s</td></tr>"
                       % (E(row["ages"]), "".join('<td class="pl-n">%.1f</td>' % s for s in row["shares"]),
                          "{:,}".format(row["n"])))
        th = "".join('<th scope="col" class="pl-n">%s, %%</th>' % E(n) for n in r["stage_groups"])
        blocks.append(
            '<div class="pl-block" data-view="%s"%s>%s<details><summary>Table: %s</summary><div class="pl-tablewrap">'
            '<table class="pl-table"><thead><tr><th scope="col">Ages</th>%s<th scope="col" class="pl-n">Women</th>'
            '</tr></thead><tbody>%s</tbody></table></div></details></div>'
            % (key, "" if i == 0 else " hidden", "".join(bars), E(v["view"]), th, "".join(trs)))
    pooled = r["stage"][0]["rows"]
    s5559 = pooled[3]["shares"]

    first, last = ht[0], ht[-1]
    vfirst = v5059[0]
    validation = (
        'Check against a published estimate. Sprague and colleagues counted current use of hormone pills only, not '
        'patches, among women who answered, in five age groups (40 to 49, 50 to 59, 60 to 69, 70 to 79, 80 and '
        'over) and six cycles, 1999-2000 to 2009-2010. Counted the same way, our estimates fall inside their 95%% '
        'intervals in %d of %d age groups and cycles and differ from theirs by at most %.1f percentage points. '
        'Women 50 to 59 in 1999-2000: %.1f%% (95%% CI %.1f to %.1f) here, %.1f%% (%.1f to %.1f) in the paper '
        '(Sprague BL, Obstet Gynecol, 2012, <a href="https://pubmed.ncbi.nlm.nih.gov/22914469/">PubMed '
        '22914469</a>). The figure above, pills or patches at ages 50 to 64, was not part of that check.'
        % (inside, len(val), gap, vfirst["pct"], vfirst["lo"], vfirst["hi"], vfirst["paper"], vfirst["paper_lo"],
           vfirst["paper_hi"]))
    vrows = "".join(
        "<tr><td>%s</td><td>%s</td><td class=\"pl-n\">%.1f (%.1f to %.1f)</td><td class=\"pl-n\">%.1f (%.1f to %.1f)"
        "</td></tr>" % (E(v["ages"]), E(v["cycle"]), v["pct"], v["lo"], v["hi"], v["paper"], v["paper_lo"],
                         v["paper_hi"]) for v in val)

    return TEMPLATE.format(
        women="{:,}".format(r["women"]), ncycles=len(cycles),
        first_pct="%.0f" % first["pct"], last_pct="%.0f" % last["pct"], last_cycle=E(last["cycle"]),
        gap="%.1f" % gap, inside=inside, nval=len(val),
        new_missing=g_new["missing"], old_missing=g_old["missing"], nel=len(cov["elements"]),
        head=head, body="".join(body), notes="".join(notes),
        hrows="".join(hrows), axis=axis, validation=validation, vrows=vrows,
        legend=legend, options="".join(opts), blocks="".join(blocks),
        bleed5559="%.0f" % s5559[0], cannot5559="%.0f" % s5559[5],
        why5559="%.0f" % r["cannot_55_59"]["hysterectomy_or_hormones"], early5559="%.0f" % r["cannot_55_59"]["before_40"],
        c20_most="%.1f" % r["cannot_55_59"]["no_c20_at_most"], c20_likely="%.1f" % r["cannot_55_59"]["no_c20_likely"],
        repo=REPO,
        **{k: "{:,}".format(v) for k, v in r["order"].items()},
    )


TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pooled NHANES | Open Menopause Data Elements</title>
<meta name="description" content="Twelve public NHANES files, 1999-2000 to August 2021-August 2023, mapped onto the core menopause elements: what each cycle supports, hormone therapy use in women 50 to 64, and menopause stage by age.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="../styles.css">
<style>
/* Pooled NHANES page. Scoped to body.pooled; the shared ../styles.css sets the site's base. Light theme only. */
.pooled {{ --pl-same: #1757ac; --pl-recoded: #84b9f3; --pl-grid: #e7e7e7; --pl-axis: #c2c2c2; }}
.pooled a {{ color: var(--link); }}
.pl-main {{ max-width: 80rem; margin: 0 auto; padding: 0 16px; }}
.pl-label {{ margin: 24px 0 8px; font-weight: 500; color: var(--muted); }}
.pooled h1 {{ margin: 0 0 16px; font-size: clamp(30px, 5vw, 44px); line-height: 1.15; font-weight: 700; letter-spacing: -0.025em; max-width: 24ch; }}
.pooled h2 {{ margin: 56px 0 12px; font-size: clamp(22px, 3vw, 28px); line-height: 1.25; font-weight: 600; }}
.pooled p, .pooled li {{ max-width: 72ch; }}
.pl-lede {{ margin: 0; font-size: clamp(17px, 2vw, 20px); max-width: 60ch; }}
.pl-muted {{ color: var(--muted); }}
.pl-small {{ font-size: 14px; }}
.pl-stats {{ display: grid; gap: 16px; grid-template-columns: 1fr; margin-top: 32px; }}
.pl-stat {{ padding: 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--tint); }}
.pl-stat p {{ margin: 0; }}
.pl-num {{ font-size: 36px; line-height: 1.1; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 8px !important; }}
.pl-tablewrap {{ overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--line); border-radius: 8px; margin: 16px 0; }}
.pl-table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
.pl-table th, .pl-table td {{ text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid var(--line); }}
.pl-table thead th {{ font-weight: 600; color: var(--muted); background: var(--tint); }}
.pl-table tbody tr:last-child > * {{ border-bottom: 0; }}
.pl-table tbody th {{ font-weight: 500; }}
.pl-n {{ text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }}
.pl-grid {{ font-size: 13px; }}
.pl-grid th:first-child {{ position: sticky; left: 0; z-index: 1; background: var(--surface); min-width: 10rem; max-width: 14rem; box-shadow: 1px 0 0 var(--line); }}
.pl-grid thead th:first-child {{ background: var(--tint); }}
.pl-grid thead th {{ white-space: nowrap; text-align: center; }}
.pl-grid td {{ text-align: center; min-width: 4.5rem; border-left: 2px solid var(--surface); font-weight: 500; }}
.pl-grid td.pl-same {{ background: var(--pl-same); color: #ffffff; }}
.pl-grid td.pl-recoded {{ background: var(--pl-recoded); color: var(--ink); }}
.pl-grid td.pl-missing {{ background: var(--surface); color: var(--muted); }}
.pl-id {{ font-weight: 600; color: var(--muted); }}
.pl-key {{ display: flex; flex-wrap: wrap; gap: 8px 20px; list-style: none; padding: 0; margin: 12px 0; font-size: 14px; }}
.pl-key li {{ display: flex; align-items: center; gap: 8px; }}
.pl-sw {{ display: inline-block; width: 14px; height: 14px; border-radius: 4px; flex: none; }}
.pl-sw.pl-missing {{ border: 1px solid var(--line); }}
.pl-notes {{ padding-left: 20px; font-size: 14px; }}
.pl-notes li {{ margin: 6px 0; max-width: 90ch; }}
.pooled details {{ margin: 8px 0; }}
.pooled summary {{ display: flex; align-items: center; min-height: 44px; cursor: pointer; color: var(--link); font-weight: 500; }}
/* Dot and interval rows. Phone: label and value on one line, the track below. */
.pl-hrows {{ margin: 16px 0 8px; max-width: 880px; }}
.pl-hrow {{ display: grid; grid-template-columns: 1fr auto; grid-template-areas: "label value" "track track"; gap: 2px 12px; align-items: center; padding: 6px 0; }}
.pl-hlabel {{ grid-area: label; font-size: 15px; }}
.pl-hval {{ grid-area: value; font-size: 15px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }}
.pl-hval .pl-muted {{ font-weight: 400; }}
.pl-track {{ grid-area: track; position: relative; height: 20px; }}
.pl-tick {{ position: absolute; top: 0; bottom: 0; width: 1px; background: var(--pl-grid); }}
.pl-tick:first-child {{ background: var(--pl-axis); }}
.pl-tl {{ display: none; }}
.pl-ci {{ position: absolute; top: 9px; height: 2px; background: var(--pl-same); border-radius: 1px; }}
.pl-dot {{ position: absolute; top: 4px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: var(--pl-same); box-shadow: 0 0 0 2px var(--surface); }}
.pl-none .pl-hlabel {{ color: var(--muted); }}
.pl-empty {{ height: auto; font-size: 14px; color: var(--muted); }}
.pl-axisrow {{ padding-top: 0; }}
.pl-axis {{ height: 22px; }}
.pl-axis .pl-tick {{ background: none; }}
.pl-axis .pl-tick span {{ position: absolute; top: 2px; transform: translateX(-50%); font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }}
.pl-axis .pl-tick:last-child span {{ transform: translateX(-100%); }}
.pl-axis .pl-tick:first-child span {{ transform: none; }}
/* Stacked stage bars. */
.pl-control {{ display: flex; flex-direction: column; gap: 4px; margin: 16px 0 8px; max-width: 28rem; }}
.pl-control label {{ font-weight: 600; }}
.pl-control select {{ min-height: 44px; padding: 8px 12px; border: 1px solid #8a919c; border-radius: 8px; background: var(--surface); color: var(--ink); font: 16px var(--font); }}
.pl-srow {{ display: grid; grid-template-columns: 6.5rem 1fr 3.5rem; gap: 8px; align-items: center; padding: 4px 0; max-width: 880px; }}
.pl-slabel {{ font-size: 15px; }}
.pl-sn {{ font-size: 13px; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }}
.pl-sbar {{ display: flex; gap: 2px; height: 24px; min-width: 0; }}
.pl-sbar span {{ flex-basis: 0; min-width: 0; height: 100%; }}
.pl-sbar span:first-child {{ border-radius: 4px 0 0 4px; }}
.pl-sbar span:last-child {{ border-radius: 0 4px 4px 0; }}
.pl-sbar span:only-child {{ border-radius: 4px; }}
.pl-list {{ padding-left: 20px; }}
.pl-list li {{ margin: 6px 0; }}
.pl-foot {{ max-width: 80rem; margin: 0 auto; padding: 32px 16px 48px; color: var(--muted); font-size: 14px; }}
@media (min-width: 700px) {{
  .pl-stats {{ grid-template-columns: repeat(3, 1fr); }}
  .pl-hrow {{ grid-template-columns: 15rem 1fr 11rem; grid-template-areas: "label track value"; }}
  .pl-hval {{ text-align: left; }}
  .pl-srow {{ grid-template-columns: 7.5rem 1fr 4rem; }}
}}
</style>
</head>
<body class="pooled">
<!-- Generated by scripts/pooled/page.py from evidence/pooled/. Edit the script, not this file. -->
<header class="site-header">
  <div class="site-header-inner">
    <a class="site-brand" href="../index.html">Open Menopause Data Elements</a>
    <nav class="site-nav" aria-label="Site">
      <a href="../index.html">Home</a>
      <a href="../coverage.html">NIH topics</a>
      <a href="../browse.html">Browse</a>
      <a href="../calculator.html">Calculator</a>
      <a href="../check/">Check a study</a>
      <a href="../evidence/">Evidence</a>
      <a href="../pooled/" aria-current="page">Pooled NHANES</a>
      <a href="../reach/">Reach</a>
      <a href="../downloads.html">Downloads</a>
      <a href="../about.html">About</a>
    </nav>
  </div>
</header>
<main class="pl-main">
<section>
  <p class="pl-label">Pooled NHANES</p>
  <h1>Twenty years of NHANES, read through the core set</h1>
  <p class="pl-lede">We mapped {women} women aged 40 and over, in {ncycles} public NHANES files from 1999-2000 to
    August 2021-August 2023, onto the core menopause elements. The same facts change form between cycles, and some
    stop being asked.</p>
  <div class="pl-stats">
    <div class="pl-stat"><p class="pl-num">0 of {ncycles}</p><p>cycles ask the two bleeding questions (c04, c05)
      that separate the reproductive years from the early and late menopausal transition.</p></div>
    <div class="pl-stat"><p class="pl-num">{first_pct}% to {last_pct}%</p><p>of women 50 to 64 used hormone pills
      or patches in 1999-2000 and in {last_cycle}. NHANES then stopped asking about current use.</p></div>
    <div class="pl-stat"><p class="pl-num">{inside} of {nval}</p><p>published estimates of current hormone pill
      use (Sprague 2012: pills only, ages 40 to 80 and over, 1999-2000 to 2009-2010) are matched within their 95%
      intervals, at most {gap} points apart.</p></div>
  </div>
</section>

<section aria-labelledby="grid-h">
  <h2 id="grid-h">What each cycle supports</h2>
  <p>Each core element in each NHANES file: asked the same way, recoverable with a recode, or not there.
    {old_missing} of {nel} elements are missing in 1999-2000 and {new_missing} in August 2021-August 2023.
    Hover a cell, or open the notes, for the reason.</p>
  <ul class="pl-key">
    <li><span class="pl-sw" style="background:var(--pl-same)"></span>Same: same fact and answers</li>
    <li><span class="pl-sw" style="background:var(--pl-recoded)"></span>Recoded: a related question, with a stated loss</li>
    <li><span class="pl-sw pl-missing"></span>None: not asked or not released</li>
  </ul>
  <div class="pl-tablewrap"><table class="pl-table pl-grid">
    <thead><tr><th scope="col">Element</th>{head}</tr></thead>
    <tbody>{body}</tbody>
  </table></div>
  <p class="pl-small pl-muted">2017-20 is the 2017-March 2020 pre-pandemic file, which includes the 2017-2018
    sample; never combine the two. From August 2021 women answered on a computer by themselves instead of face to
    face. The symptom, mood and general health elements (c12 to c19d) are outside the reproductive health
    questionnaire and are not mapped here.</p>
  <details><summary>Notes by element</summary><ul class="pl-notes">{notes}</ul></details>
</section>

<section aria-labelledby="ht-h">
  <h2 id="ht-h">Hormone therapy use fell, then stopped being measured</h2>
  <p>Women 50 to 64 now using menopausal hormone pills or patches (element c09), survey-weighted, with 95%
    confidence intervals. Creams, vaginal forms and injections were never asked about as current use.</p>
  <div class="pl-hrows">{axis}{hrows}</div>
  <p>{validation}</p>
  <details><summary>Table: our estimates next to the paper's, all age groups</summary><div class="pl-tablewrap">
    <table class="pl-table"><thead><tr><th scope="col">Ages</th><th scope="col">Cycle</th>
      <th scope="col" class="pl-n">Here, % (95% CI)</th><th scope="col" class="pl-n">Sprague 2012, % (95% CI)</th>
    </tr></thead><tbody>{vrows}</tbody></table></div></details>
  <p class="pl-small pl-muted">Denominator: women who answered the hormone questions with yes or no. NHANES MEC
    examination weights; standard errors by Taylor linearization with strata and primary sampling units; t
    intervals with the cycle's design degrees of freedom.</p>
</section>

<section aria-labelledby="st-h">
  <h2 id="st-h">Menopause stage by age</h2>
  <p>Stage from the site's <a href="../calculator.html">stage calculator</a>, run on every woman. In 1999-2000 to
    2011-2012 combined, {bleed5559}% of women 55 to 59 still had periods and {cannot5559}% could not be staged from
    bleeding: {why5559}% of them after a hysterectomy or with hormone therapy that may hide the final period, and
    {early5559}% because periods stopped before age 40, which STRAW+10 does not stage. From 2007-2008 NHANES does not ask
    age at first hormone therapy (c20), so no woman who ever used it is staged; that accounts for at most {c20_most}
    points of the {cannot5559}%, and about {c20_likely} by the 1999-2006 share of users who began after the final
    period.</p>
  <p>The calculator reads the order of events. Across all cycles, {ovaries_removed_after_final_period} women whose
    ovaries were removed 12 months or more after a natural final period are staged from that period. Of
    {hysterectomy_65_plus} women 65 and over with a hysterectomy and their ovaries kept,
    {hysterectomy_65_plus_staged} are staged from a final period that came first; the other
    {hysterectomy_65_plus_not_staged} cannot be staged from bleeding, and {hysterectomy_65_plus_convention} of them
    are postmenopausal by the Nurses' Health Study age convention (element k07: 56 or older), which is kept apart
    from the STRAW+10 stage.</p>
  <div class="pl-control"><label for="stage-view">Cycles</label><select id="stage-view">{options}</select></div>
  <ul class="pl-key">{legend}</ul>
  {blocks}
  <p class="pl-small pl-muted">Women who answered whether they had a period in the past year. Postmenopause years
    come from age now minus age at the last period, both in whole years. The combined view uses NCHS's combined
    weights: the 1999-2002 four-year weight times 2/7, and each later cycle's two-year weight times 1/7.</p>
</section>

<section aria-labelledby="no-h">
  <h2 id="no-h">What cannot be computed, and why</h2>
  <ul class="pl-list">
    <li>Reproductive, early transition or late transition, in any cycle: NHANES never asks about a change in cycle
      length (c04) or a gap of 60 days or more (c05). Women still having periods share one group.</li>
    <li>Current hormone therapy (c09) and its route (c10) from 2013-2014: only ever use is asked, and August
      2021-August 2023 has no hormone therapy questions. NHANES's prescription medicine files cover later cycles
      but measure prescriptions, not this question (Yang L, JAMA Health Forum, 2024,
      <a href="https://pubmed.ncbi.nlm.nih.gov/39331372/">PubMed 39331372</a>).</li>
    <li>Stage from 2013-2014: without current hormone therapy, women whose bleeding comes from hormones cannot be
      set aside, so the stage figure stops at 2011-2012. The file still carries the calculator's result.</li>
    <li>Month and year of birth (c01) and of the last period (c03): not released; age at the last period (c22) is.
      Ages are in whole years, so the years since the last period, and the +1b and +1c stages, can be off by up to a
      year.</li>
    <li>Non-hormonal treatment (c11): never asked. One ovary removed (c08): not recorded from 2007-2008. Age at
      hysterectomy (c07a): not in the 2017-March 2020 or August 2021-August 2023 public files.</li>
  </ul>
</section>

<section aria-labelledby="src-h">
  <h2 id="src-h">Data and method</h2>
  <ul class="pl-list">
    <li>Harmonized file, one row per woman per cycle, with a quality flag per value:
      <a href="{repo}evidence/pooled/core_from_nhanes.csv">core_from_nhanes.csv</a></li>
    <li>Sources, method, weights and every number on this page:
      <a href="{repo}evidence/pooled">evidence/pooled</a></li>
    <li>Element to NHANES variable map: <a href="{repo}evidence/crosswalk">evidence/crosswalk</a></li>
  </ul>
  <p class="pl-small pl-muted">Data: National Center for Health Statistics, National Health and Nutrition
    Examination Survey, public-use demographics and reproductive health files, 1999-2000 to August 2021-August
    2023 (<a href="https://wwwn.cdc.gov/nchs/nhanes/">NHANES website</a>). Weights follow the
    <a href="https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx">NHANES weighting tutorial</a>.
    NCHS is not responsible for these analyses.</p>
</section>
</main>
<footer class="pl-foot"><p>Maintained by ConductScience. Data and text: CC BY 4.0.</p></footer>
<script>
(function () {{
  var sel = document.getElementById("stage-view");
  sel.addEventListener("change", function () {{
    document.querySelectorAll(".pl-block").forEach(function (b) {{ b.hidden = b.getAttribute("data-view") !== sel.value; }});
  }});
}})();
</script>
</body>
</html>
"""


def main():
    r = compute()
    out = {k: v for k, v in r.items() if k != "coverage"}
    (EV / "results.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8", newline="\n")
    dest = ROOT / "site" / "pooled" / "index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(page(r), encoding="utf-8", newline="\n")
    for h in r["ht"]:
        print(h)
    print("validation: %d of %d inside; max gap %.1f" % (sum(v["inside"] for v in r["validation"]),
                                                          len(r["validation"]),
                                                          max(abs(v["pct"] - v["paper"]) for v in r["validation"])))


if __name__ == "__main__":
    main()

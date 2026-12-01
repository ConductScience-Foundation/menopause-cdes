"""Write site/evidence/index.html from the evidence datasets. Every number on the page comes from these files.

    py -3.12 -I -X utf8 scripts/evidence/page.py
"""
import csv
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EV = ROOT / "evidence"
OUT = ROOT / "site" / "evidence" / "index.html"
REPO = "https://github.com/ConductScience-Foundation/menopause-cdes/blob/main/"
YEARS = range(1990, 2026)  # whole years only; 2026 is partial and stays in the CSV
DEF_LABELS = {"menopause (unstated)": "Not stated", "periods stopped": "Periods stopped",
              "natural only": "Natural menopause only", "surgical only": "Surgical menopause only",
              "last menstrual period": "Last menstrual period"}
CYCLE_SHORT = {"2017-March 2020 (pre-pandemic)": "2017-Mar 2020", "August 2021-August 2023": "Aug 2021-Aug 2023"}


def load(path):
    p = EV / path
    if p.suffix == ".csv":
        with p.open(encoding="utf-8") as f:
            return list(csv.DictReader(f))
    return json.loads(p.read_text(encoding="utf-8"))


def n(x) -> str:
    return f"{x:,}"


def spark(name: str, by_year: dict) -> str:
    """One small column chart: papers per year, its own scale, the peak labeled."""
    w, x0, x1, top, base = 320, 4, 316, 24, 92
    slot = (x1 - x0) / len(YEARS)
    peak_year = max(YEARS, key=lambda y: (by_year[y], y))
    peak = by_year[peak_year] or 1
    parts = [f'<line class="e-base" x1="{x0}" x2="{x1}" y1="{base}" y2="{base}"/>']
    for i, y in enumerate(YEARS):
        v, x = by_year[y], x0 + i * slot + 1
        bw = slot - 2
        h = (base - top) * v / peak
        if v:
            r = min(2, bw / 2, h)
            yt = base - h
            parts.append(f'<path class="e-bar" d="M{x:.2f},{base} V{yt + r:.2f} Q{x:.2f},{yt:.2f} {x + r:.2f},{yt:.2f} '
                         f'H{x + bw - r:.2f} Q{x + bw:.2f},{yt:.2f} {x + bw:.2f},{yt + r:.2f} V{base} Z"/>')
        parts.append(f'<rect class="e-hit" x="{x - 1:.2f}" y="{top - 8}" width="{slot:.2f}" height="{base - top + 8}" '
                     f'data-tip="{y}: {n(v)} paper{"s" if v != 1 else ""}"/>')
    i = list(YEARS).index(peak_year)
    px = x0 + i * slot + slot / 2
    anchor = "end" if px > w * 0.75 else "start" if px < w * 0.25 else "middle"
    parts.append(f'<text class="e-peak" x="{px:.1f}" y="{top - 8}" text-anchor="{anchor}">'
                 f'{n(by_year[peak_year])} in {peak_year}</text>')
    parts.append(f'<text class="e-axis" x="{x0}" y="110">{YEARS[0]}</text>'
                 f'<text class="e-axis" x="{x1}" y="110" text-anchor="end">{YEARS[-1]}</text>')
    label = f"{name}: PubMed papers per year, {YEARS[0]} to {YEARS[-1]}; most in {peak_year}, {n(by_year[peak_year])}."
    return (f'<svg viewBox="0 0 {w} 116" role="img" aria-label="{escape(label)}">' + "".join(parts) + "</svg>")


def hbars(rows: list[tuple[str, int]], total: int, unit: str) -> str:
    """Horizontal bars in HTML so labels stay readable at any width; every bar carries its value."""
    top = max(v for _, v in rows) or 1
    out = ['<div class="e-hbars">']
    for label, v in rows:
        out.append(f'<div class="e-hrow"><span class="e-hlabel">{escape(label)}</span>'
                   f'<span class="e-htrack"><span class="e-hbar" style="--w:{v / top:.3f}"></span>'
                   f'<span class="e-hval">{n(v)} <span class="e-muted">({100 * v / total:.0f}%)</span></span></span></div>')
    out.append(f'</div><p class="e-small e-muted">Out of {n(total)} {unit}.</p>')
    return "".join(out)


def main() -> None:
    s = load("instruments/summary.json")
    by_year = {}
    for r in load("instruments/pubmed_by_year.csv"):
        by_year.setdefault(r["instrument"], {})[int(r["year"])] = int(r["papers"])
    cw = load("crosswalk/crosswalk_by_element.json")["elements"]
    px = {p["protocol"]: p for p in load("crosswalk/phenx_protocols.json")["protocols"]}
    db = load("crosswalk/dbgap_summary.json")
    live = load("crosswalk/dbgap_live_check.csv")
    nh = load("crosswalk/nhanes_rhq_variables.json")
    st = s["symptom_trials"]
    ins = sorted(s["instruments"], key=lambda i: -i["pubmed_total"])
    retrieved = sorted(set(s["retrieved"]) | {c["retrieved"] for c in nh["cycles"]} |
                       {p["retrieved"] for p in px.values()})
    assert retrieved == ["2026-11-30"], retrieved  # the page states one retrieval date

    # Headline figures.
    sym_n = st["symptom_trials_with_outcome_measures"]
    none_n = st["by_instrument_count"]["0"]
    nh_cycles = [c for c in next(iter(cw.values()))["nhanes"]["cycles"]]
    changed_files = {c["file"] for e in cw.values() for c in e["nhanes"]["cycles"] if c["changes"]}
    steps = len(nh["cycles"]) - 1
    ms = db["menopausal_status"]
    age = db["age_at_menopause"]

    # Instruments.
    panels = "".join(
        f'<figure class="e-panel"><figcaption><strong>{escape(i["short"])}</strong> '
        f'<span class="e-muted">{n(i["pubmed_total"])} papers</span></figcaption>{spark(i["short"], by_year[i["id"]])}</figure>'
        for i in ins)
    sc = s["spotcheck_totals"]
    utian = next(i for i in ins if i["id"] == "utian")
    utian_read = utian["spotcheck"]["ctgov"]["read"]
    assert utian_read == utian["trials"] < 20  # the note says all Utian trials were read
    use, read = sc["pubmed"]["use"] + sc["ctgov"]["use"], sc["pubmed"]["read"] + sc["ctgov"]["read"]
    trows = "".join(
        f'<tr><th scope="row">{escape(i["name"])}</th><td>{"Yes" if i["named_in_rfi"] else "No"}</td>'
        f'<td class="e-n">{n(i["pubmed_total"])}</td><td class="e-n">{n(i["pubmed_2021_2025"])}</td>'
        f'<td class="e-n">{n(i["trials"])}</td>'
        f'<td class="e-n">{i["spotcheck"]["pubmed"]["use"]} of {i["spotcheck"]["pubmed"]["read"]}</td>'
        f'<td class="e-n">{i["spotcheck"]["ctgov"]["use"]} of {i["spotcheck"]["ctgov"]["read"]}</td></tr>'
        for i in ins)
    short = {i["id"]: i["short"] for i in ins}
    combos = "".join(f'<li>{escape(" + ".join(short[k] for k in c["instruments"].split(";")))}: '
                     f'{n(c["trials"])} trials</li>' for c in st["top_combinations"][:5])
    dist = [("None of the 11", st["by_instrument_count"]["0"]), ("One", st["by_instrument_count"]["1"]),
            ("Two", st["by_instrument_count"]["2"]), ("Three or more", st["by_instrument_count"]["3+"])]

    # NHANES crosswalk table.
    shown = [k for k, e in cw.items() if e["nhanes"]["variables"]]
    head = "".join(f'<th scope="col">{escape(CYCLE_SHORT.get(c["cycle"], c["cycle"]))}</th>' for c in nh_cycles)
    notes, body = [], []
    for k in shown:
        e = cw[k]
        cells = []
        for c in e["nhanes"]["cycles"]:
            mark = ""
            if c["changes"]:
                notes.append((c["cycle"], e["label"], c["note"], c["changes"]))
                mark = f'<span class="e-mark" aria-label="change {len(notes)}">{len(notes)}</span>'
            names = ", ".join(c["variables"]) or '<span class="e-muted">Not asked</span>'
            cls = ' class="e-chg"' if c["changes"] else ""
            cells.append(f"<td{cls}>{mark}{names}</td>")
        body.append(f'<tr><th scope="row"><span class="e-id">{k.removeprefix("mcde-")}</span> '
                    f'{escape(e["label"])}</th>{"".join(cells)}</tr>')
    notes_html = "".join(
        f'<li id="chg-{i}"><strong>{escape(CYCLE_SHORT.get(cy, cy))}, {escape(lab)}.</strong> {escape(note)} '
        f'<span class="e-muted">({escape("; ".join(ch))})</span></li>'
        for i, (cy, lab, note, ch) in enumerate(notes, 1))
    never = [f'{escape(e["label"])} ({k.removeprefix("mcde-")})' for k, e in cw.items()
             if not e["nhanes"]["variables"] and k.startswith("mcde-c")]

    # PhenX comparison, from the newest NHANES file and the two protocols.
    last = nh["cycles"][-1]
    nv = {v["name"]: v for v in last["variables"]}

    def nh_cell(name, extra=""):
        v = nv[name]
        ans = "; ".join(a["label"] for a in v["values"] if a["label"] not in ("Missing", "Refused", "Don't know")
                        and a["label"] != "Range of Values")
        rng = next((a["code"] for a in v["values"] if a["label"] == "Range of Values"), "")
        ans = ", ".join(x for x in (f"age {rng}" if rng else "", ans) if x)
        return f'<p class="e-q">{escape(v["text"])}</p><p class="e-a">{escape(ans)}{escape(extra)}</p><p class="e-src">{name}</p>'

    def px_cell(pid, num):
        it = next(i for i in px[pid]["items"] if i["number"] == num)
        return (f'<p class="e-q">{escape(it["text"])}</p><p class="e-a">'
                f'{escape("; ".join(a["label"] for a in it["answers"]))}</p><p class="e-src">PhenX {pid}, item {num}</p>')

    none = '<p class="e-muted">Not asked</p>'
    rhq070 = next(v for v in nh["cycles"][-2]["variables"] if v["name"] == "RHQ070")
    bands = "; ".join(a["label"].rstrip("?,").removesuffix(", or") for a in rhq070["values"]
                      if a["label"] not in ("Missing", "Refused", "Don't know"))
    pmap = {**px["70501"]["dbgap_mappings"], **px["101101"]["dbgap_mappings"]}
    stop_map = pmap["PX101101_Menstrual_Period_Stop_Age"]
    last_map = pmap["PX070501_Menstrual_Period_Last_Age"]
    phenx_rows = (
        f'<tr><th scope="row">Bleeding in the past year</th><td>{nh_cell("RHQ031")}</td>'
        f'<td>{px_cell("70501", 2)}</td><td>{px_cell("101101", 6)}</td></tr>'
        f'<tr><th scope="row">Age at menopause</th><td>{nh_cell("RHQ060")}'
        f'<p class="e-a e-muted">Until 2020, those unsure picked a band (RHQ070): {escape(bands)}.</p></td>'
        f'<td><p class="e-q">Age at last menstrual period</p><p class="e-a">Follow-up to item 2</p>'
        f'<p class="e-src">PhenX 70501, item 2</p></td><td>{px_cell("101101", 7)}</td></tr>'
        f'<tr><th scope="row">Why periods stopped</th><td>{nh_cell("RHD043")}</td>'
        f'<td>{px_cell("70501", 3)}</td><td>{none}</td></tr>')

    def_rows = [(DEF_LABELS[k], v) for k, v in sorted(age["definitions"].items(), key=lambda kv: -kv[1])]
    coded_status = [int(k.split()[0]) for k, v in ms["forms"].items() if not k.startswith("0 ")]
    top_sets = "".join(f'<li><code>{escape(a["answers"])}</code>: {a["variables"]} variables</li>'
                       for a in ms["top_answer_sets"][:3])
    fr_age = next(x for x in age["most_answer_sets_in_one_study"] if x["study_name"] == "Framingham Cohort")
    fr_ms = next(x for x in ms["most_answer_sets_in_one_study"] if x["study_name"] == "Framingham Cohort")
    live_ok = sum(int(r["name_on_page"]) and int(r["description_on_page"]) for r in live)
    stamp = "30 November 2026"

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Menopause measurement evidence | Open Menopause Data Elements</title>
<meta name="description" content="How often menopause questionnaires appear in PubMed and ClinicalTrials.gov, and how NHANES, PhenX and dbGaP studies record the same menopause facts in different ways.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="../styles.css">
<link rel="stylesheet" href="evidence.css">
</head>
<body class="evidence">
<!-- Generated by scripts/evidence/page.py from the files in evidence/. Edit the script, not this file. -->
<header class="site-header">
  <div class="site-header-inner">
    <a class="site-brand" href="../index.html">Open Menopause Data Elements</a>
    <nav class="site-nav" aria-label="Site">
      <a href="../index.html">Home</a>
      <a href="../coverage.html">NIH topics</a>
      <a href="../browse.html">Browse</a>
      <a href="../calculator.html">Calculator</a>
      <a href="../check/">Check a study</a>
      <a href="../evidence/" aria-current="page">Evidence</a>
      <a href="../pooled/">Pooled NHANES</a>
      <a href="../reach/">Reach</a>
      <a href="../downloads.html">Downloads</a>
      <a href="../about.html">About</a>
    </nav>
  </div>
</header>
<main class="e-main">
<section>
  <p class="e-label">Evidence</p>
  <h1>Menopause is measured in many different ways</h1>
  <p class="e-lede">Which menopause questionnaires papers and trials use, and how public studies record the same facts,
    from PubMed, ClinicalTrials.gov, NHANES, PhenX and dbGaP.</p>
  <div class="e-stats">
    <div class="e-stat"><p class="e-num">{n(none_n)} of {n(sym_n)}</p><p>menopause symptom trials name none of the
      11 questionnaires below in their outcomes. The other {n(st["named_at_least_one"])} use
      {st["distinct_combinations"]} different combinations.</p></div>
    <div class="e-stat"><p class="e-num">{len(changed_files)} of {steps}</p><p>NHANES cycles after 1999-2000 changed
      at least one question behind the core menopause elements.</p></div>
    <div class="e-stat"><p class="e-num">{ms["distinct_answer_sets"]}</p><p>different answer sets for menopausal status
      across {ms["variables"]} dbGaP variables in {ms["studies"]} studies.</p></div>
  </div>
</section>

<section aria-labelledby="ins-h">
  <h2 id="ins-h">Questionnaires in papers and trials</h2>
  <p>PubMed papers naming each questionnaire in the title or abstract, per year, {YEARS[0]} to {YEARS[-1]}. Each chart
    has its own scale.</p>
  <div class="e-panels">{panels}</div>
  <div class="e-tip" id="tip" hidden></div>
  <h3>Totals and how many hits truly use the questionnaire</h3>
  <div class="e-tablewrap"><table class="e-table">
    <thead><tr><th scope="col">Questionnaire</th><th scope="col">Named in the RFI</th>
      <th scope="col" class="e-n">Papers, all years</th><th scope="col" class="e-n">Papers, 2021 to 2025</th>
      <th scope="col" class="e-n">Trials naming it</th><th scope="col" class="e-n">True use, papers</th>
      <th scope="col" class="e-n">True use, trials</th></tr></thead>
    <tbody>{trows}</tbody></table></div>
  <p class="e-small e-muted">Trials: ClinicalTrials.gov studies naming the questionnaire in an outcome measure. True use:
    we read 20 random hits per questionnaire and source (all {utian_read} Utian trials) and counted those that give, score, translate, test or pool it; {use} of {read} did. FSFI and FSDS
    counts include sexual health studies outside menopause. Searched {stamp}.</p>
</section>

<section aria-labelledby="tr-h">
  <h2 id="tr-h">How many of these questionnaires each symptom trial uses</h2>
  <p>Interventional trials on ClinicalTrials.gov with a menopause symptom condition, such as hot flashes or vaginal
    atrophy, and at least one outcome measure. We matched the 11 questionnaire names in the outcome text.</p>
  {hbars(dist, sym_n, "symptom trials")}
  <h3>Most common combinations</h3>
  <ul class="e-list">{combos}</ul>
</section>

<section aria-labelledby="nh-h">
  <h2 id="nh-h">NHANES changed the core questions {len(changed_files)} times</h2>
  <p>Reproductive health questionnaire variables behind each core element, in all {len(nh["cycles"])} public files from
    1999-2000 to August 2021-August 2023. Shaded cells changed from the cycle before; the numbers lead to the notes.</p>
  <div class="e-tablewrap e-cwwrap"><table class="e-table e-cw">
    <thead><tr><th scope="col">Element</th>{head}</tr></thead>
    <tbody>{"".join(body)}</tbody></table></div>
  <ol class="e-notes">{notes_html}</ol>
  <p class="e-small e-muted">Never asked in NHANES: {"; ".join(never)}. Target ages are those of the public file.
    {escape(cw["mcde-k02"]["label"])}: {escape(cw["mcde-k02"]["nhanes"]["note"])}. Changes in observed value ranges
    are not counted.</p>
</section>

<section aria-labelledby="px-h">
  <h2 id="px-h">PhenX asks the same facts another way</h2>
  <p>The newest NHANES file next to two PhenX Toolkit protocols. PhenX links {last_map["dbgap_variables"]} dbGaP
    variables in {last_map["dbgap_studies"]} studies to its age at last period question, and
    {stop_map["dbgap_variables"]} in {stop_map["dbgap_studies"]} studies to its age periods stopped question.</p>
  <div class="e-tablewrap"><table class="e-table e-px">
    <thead><tr><th scope="col">Fact</th><th scope="col">NHANES August 2021-August 2023</th>
      <th scope="col">PhenX {escape(px["70501"]["name"])} (70501)</th>
      <th scope="col">PhenX {escape(px["101101"]["name"])} (101101)</th></tr></thead>
    <tbody>{phenx_rows}</tbody></table></div>
</section>

<section aria-labelledby="db-h">
  <h2 id="db-h">dbGaP studies record age at menopause and status in many ways</h2>
  <p>Public variable descriptions of {n(db["snapshot_size"]["variables"])} variables in
    {n(db["snapshot_size"]["studies"])} dbGaP studies (snapshot of 21 September 2026). We read every variable on age at
    menopause or menopausal status.</p>
  <div class="e-cols">
    <div class="e-card">
      <h3>Age at menopause</h3>
      <p><strong>{age["variables"]}</strong> variables in <strong>{age["studies"]}</strong> studies, under
        {age["distinct_names"]} different names. {age["variables_with_coded_answers"]} carry special codes, in
        {age["distinct_answer_sets"]} different sets.</p>
      <p class="e-small">What the variable says menopause is:</p>
      {hbars(def_rows, age["variables"], "variables")}
    </div>
    <div class="e-card">
      <h3>Menopausal status</h3>
      <p><strong>{ms["variables"]}</strong> variables in <strong>{ms["studies"]}</strong> studies.
        {ms["variables_with_coded_answers"]} have coded answers, in {ms["distinct_answer_sets"]} different sets of
        {min(coded_status)} to {max(coded_status)} categories.</p>
      <p class="e-small">Most common answer sets:</p>
      <ul class="e-list e-small">{top_sets}</ul>
    </div>
  </div>
  <p>Within the Framingham Cohort alone, {fr_age["variables"]} age at menopause variables use {fr_age["answer_sets"]}
    answer sets and {fr_ms["variables"]} status variables use {fr_ms["answer_sets"]}.</p>
  <p class="e-small e-muted">Check: {live_ok} of {len(live)} random rows matched the name and description on their
    live dbGaP page ({stamp}).</p>
</section>

<section aria-labelledby="src-h">
  <h2 id="src-h">Data and sources</h2>
  <ul class="e-list">
    <li>Questionnaire counts, queries and spot-check verdicts:
      <a href="{REPO}evidence/instruments">evidence/instruments</a></li>
    <li>NHANES, PhenX and dbGaP crosswalk: <a href="{REPO}evidence/crosswalk">evidence/crosswalk</a></li>
    <li>Scripts that rebuild every file and this page: <a href="{REPO}scripts/evidence">scripts/evidence</a></li>
  </ul>
  <p class="e-small e-muted">Sources: PubMed through NCBI E-utilities; ClinicalTrials.gov API version 2; NHANES
    reproductive health questionnaire codebooks (CDC); PhenX Toolkit protocols
    <a href="{px["70501"]["doi"]}">70501</a> and <a href="{px["101101"]["doi"]}">101101</a>; dbGaP variable
    descriptions (NCBI). Retrieved {stamp}. Evidence release 0.1.0.</p>
</section>
</main>
<footer class="e-foot"><p>Maintained by ConductScience. Data and text: CC BY 4.0.</p></footer>
<script>
(function () {{
  var tip = document.getElementById("tip");
  function hide() {{ tip.hidden = true; }}
  document.addEventListener("pointermove", function (ev) {{
    var t = ev.target.closest ? ev.target.closest("[data-tip]") : null;
    if (!t) {{ hide(); return; }}
    tip.textContent = t.getAttribute("data-tip");
    tip.hidden = false;
    var x = Math.min(ev.clientX + 12, window.innerWidth - tip.offsetWidth - 8);
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = (ev.clientY - tip.offsetHeight - 10) + "px";
  }});
  document.addEventListener("pointerleave", hide);
  window.addEventListener("scroll", hide, {{ passive: true }});
}})();
</script>
</body>
</html>
"""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print("wrote", OUT.relative_to(ROOT), len(html), "bytes;", len(notes), "change notes")


if __name__ == "__main__":
    main()

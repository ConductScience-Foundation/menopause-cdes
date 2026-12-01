"""Map the core elements onto NHANES, PhenX and dbGaP, and flag every NHANES change between cycles.

Reads evidence/crosswalk/nhanes_rhq_variables.json, phenx_protocols.json and dbgap_summary.json (written by
nhanes_rhq.py, phenx.py and dbgap_menopause.py) and writes:
  evidence/crosswalk/nhanes_crosswalk.csv     one row per element, cycle and variable, with change flags
  evidence/crosswalk/crosswalk_by_element.json the same, grouped by element id, for each element's crosswalk field

    py -3.12 -I -X utf8 scripts/evidence/crosswalk.py
"""
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CW = ROOT / "evidence" / "crosswalk"
VERSION = "0.1.0"

# Element ids and short labels follow the project's core element list.
ELEMENTS = {
    "mcde-c02": {"label": "Any menstrual bleeding in the past 12 months", "nhanes": ["RHQ030", "RHQ031"],
                 "phenx": [("70501", 2), ("101101", 6)]},
    "mcde-c03": {"label": "Month and year of last menstrual period", "nhanes": ["RHQ050", "RHQ051", "RHD080"],
                 "dbgap": "last_period"},
    "mcde-c04": {"label": "Cycle length changed by 7 days or more, past 12 months", "nhanes": [],
                 "phenx": [("101101", 5)], "phenx_note": "related, not the same: typical cycle length last year"},
    "mcde-c05": {"label": "60 days or more without a period, past 12 months", "nhanes": [],
                 "phenx": [("101101", 1)], "phenx_note": "related, not the same: 3 or more months, since age 18"},
    "mcde-c06": {"label": "Why periods stopped or changed", "nhanes": ["RHQ040", "RHD042", "RHD043"],
                 "phenx": [("70501", 3)], "dbgap": "cause_of_menopause"},
    "mcde-c07": {"label": "Uterus removed, and age", "nhanes": ["RHD280", "RHQ290", "RHQ291"],
                 "dbgap": "hysterectomy"},
    "mcde-c08": {"label": "Ovaries removed (none, one, both), and age",
                 "nhanes": ["RHQ300", "RHQ310", "RHQ320", "RHQ330", "RHQ340", "RHQ305", "RHQ332"],
                 "dbgap": "ovary_removal"},
    "mcde-c09": {"label": "Current menopausal hormone therapy",
                 "nhanes": ["RHQ540", "RHQ554", "RHQ558", "RHQ562", "RHQ566", "RHQ570", "RHQ574", "RHQ580",
                            "RHQ584", "RHQ596", "RHQ600"], "dbgap": "hormone_therapy"},
    "mcde-c10": {"label": "Route of hormone therapy",
                 "nhanes": ["RHQ541A", "RHQ541B", "RHQ541C", "RHQ542A", "RHQ542B", "RHQ542C", "RHQ542D"]},
    "mcde-c11": {"label": "Current non-hormonal treatment for menopause symptoms", "nhanes": []},
    "mcde-k01": {"label": "Menopause stage (computed)", "nhanes": [], "dbgap": "menopausal_status"},
    "mcde-k02": {"label": "Menopause type (computed)", "nhanes": [],
                 "nhanes_note": "not asked; it has to be derived from the reason periods stopped, hysterectomy and ovary questions"},
    "mcde-k03": {"label": "Age at menopause (computed)", "nhanes": ["RHQ060", "RHQ070", "RHQ330", "RHQ340", "RHQ332"],
                 "phenx": [("70501", 2), ("101101", 7)], "dbgap": "age_at_menopause"},
}

# Plain reading of the flagged changes: every flagged cycle has a note, and every note a flag (checked below).
NOTES = {
    ("mcde-c02", "RHQ_C"): "Asks about at least one period instead of regular periods, and excludes bleeding from "
                           "hormone therapy.",
    ("mcde-c03", "RHQ_C"): "Last period answers stop at 9 to 11 months ago; the probe asks months only.",
    ("mcde-c03", "RHQ_E"): "Date of last period and days since it are no longer released.",
    ("mcde-c06", "RHQ_C"): "Reason now asked about any period; menopause and hysterectomy share one answer (7).",
    ("mcde-c06", "RHQ_E"): "Public file now covers ages 20 and over (was 12 and over).",
    ("mcde-c06", "RHQ_H"): "Hysterectomy gets its own answer (3), apart from menopause (7); medical conditions or "
                           "treatments removed.",
    ("mcde-c07", "RHQ_C"): "Drops \"including a partial hysterectomy\".",
    ("mcde-c07", "RHQ_E"): "\"Including a partial hysterectomy\" returns; public file covers ages 12 and over.",
    ("mcde-c07", "RHQ_F"): "Public file back to ages 20 and over.",
    ("mcde-c07", "RHQ_H"): "Drops \"including a partial hysterectomy\" again.",
    ("mcde-c07", "RHQ_I"): "Age at hysterectomy top-coded: 19 or under, 60 or older.",
    ("mcde-c07", "P_RHQ"): "Age at hysterectomy not in the public file.",
    ("mcde-c08", "RHQ_E"): "Only \"both ovaries removed?\" is asked; removal of one ovary is no longer recorded.",
    ("mcde-c08", "RHQ_F"): "Public file back to ages 20 and over (was 12 and over).",
    ("mcde-c08", "RHQ_I"): "Age at ovary removal top-coded: 19 or under, 60 or older.",
    ("mcde-c09", "RHQ_H"): "Questions on current use dropped; only ever-use remains.",
    ("mcde-c09", "P_RHQ"): "Patch questions not in the combined file.",
    ("mcde-c09", "RHQ_L"): "No hormone therapy questions.",
    ("mcde-c10", "RHQ_H"): "An \"other\" form is added.",
    ("mcde-c10", "RHQ_L"): "Hormone forms no longer asked.",
    ("mcde-k03", "RHQ_E"): "Age at ovary removal becomes one question: age when both, or the last, were removed.",
    ("mcde-k03", "RHQ_I"): "Ages at last period and at ovary removal top-coded: 19 or under, 60 or older.",
    ("mcde-k03", "RHQ_L"): "Age-band follow-up (RHQ070) dropped.",
}


def norm(s: str) -> str:
    s = re.sub(r"[‘’“”]", "'", s.lower())
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"\s+or$", "", s)  # "50 to 54, or" and "50 to 54" are the same answer


def answers(v: dict) -> list[str]:
    """Answer codes and labels; observed value ranges and the Missing row are left out."""
    return [f"{a['code']}={a['label']}" for a in v["values"] if a["label"] not in ("Range of Values", "Missing")]


def signature(v: dict) -> dict:
    return {"text": norm(v["text"]), "answers": [norm(a) for a in answers(v)], "target": v["target"]}


def changes(prev: dict, cur: dict) -> list[str]:
    out = [f"{n} added" for n in cur if n not in prev] + [f"{n} dropped" for n in prev if n not in cur]
    for n in cur:
        if n in prev:
            for part, word in (("text", "wording"), ("answers", "answers"), ("target", "target ages")):
                if prev[n][part] != cur[n][part]:
                    out.append(f"{n} {word}")
    return out


def main() -> None:
    nh = json.loads((CW / "nhanes_rhq_variables.json").read_text(encoding="utf-8"))
    px = json.loads((CW / "phenx_protocols.json").read_text(encoding="utf-8"))
    db = json.loads((CW / "dbgap_summary.json").read_text(encoding="utf-8"))
    with (CW / "dbgap_menopause_variables.csv").open(encoding="utf-8") as f:
        db_rows = list(csv.DictReader(f))
    px_items = {(p["protocol"], i["number"]): (p, i) for p in px["protocols"] for i in p["items"]}

    rows, by_element, flagged = [], {}, set()
    for eid, el in ELEMENTS.items():
        cycles, prev = [], None
        for c in nh["cycles"]:
            vs = {v["name"]: v for v in c["variables"] if v["name"] in el["nhanes"]}
            sig = {n: signature(v) for n, v in vs.items()}
            flags = changes(prev, sig) if prev is not None else []
            prev = sig
            if flags:
                flagged.add((eid, c["file"]))
            note = NOTES.get((eid, c["file"]), "")
            cycles.append({"cycle": c["cycle"], "file": c["file"], "url": c["url"],
                           "variables": sorted(vs), "changes": flags, "note": note})
            if el["nhanes"]:
                for n in sorted(vs) or [""]:
                    v = vs.get(n)
                    rows.append({"element": eid, "cycle": c["cycle"], "file": c["file"], "variable": n,
                                 "label": v["label"] if v else "", "text": v["text"] if v else "",
                                 "answers": "; ".join(answers(v)) if v else "",
                                 "target": "; ".join(v["target"]) if v else "",
                                 "changes": "; ".join(f for f in flags if f.startswith(n + " ")) if n else
                                 "; ".join(flags), "note": note})
        entry = {"label": el["label"], "nhanes": {"variables": el["nhanes"], "note": el.get("nhanes_note", ""),
                                                  "cycles": cycles if el["nhanes"] else []}}
        entry["phenx"] = [{"protocol": p["protocol"], "name": p["name"], "url": p["url"], "item": i["number"],
                           "text": i["text"], "answers": [a["label"] for a in i["answers"]],
                           "availability": p["availability"]}
                          for p, i in (px_items[k] for k in el.get("phenx", []))]
        if el.get("phenx_note"):
            entry["phenx_note"] = el["phenx_note"]
        if el.get("dbgap"):
            concept = el["dbgap"]
            these = [r for r in db_rows if r["concept"] == concept]
            entry["dbgap"] = {"concept": concept, "variables": len(these),
                              "studies": len({r["study"] for r in these}),
                              "reviewed": concept in ("age_at_menopause", "menopausal_status"),
                              "summary": db.get(concept)}
            assert len(these) == db["by_concept"][concept]
        by_element[eid] = entry

    assert set(NOTES) == flagged, f"notes without a flag: {set(NOTES) - flagged}; flags without a note: {flagged - set(NOTES)}"
    fields = ["element", "cycle", "file", "variable", "label", "text", "answers", "target", "changes", "note"]
    with (CW / "nhanes_crosswalk.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    out = {"dataset": "crosswalk-by-element", "version": VERSION,
           "sources": {"nhanes": "evidence/crosswalk/nhanes_rhq_variables.json",
                       "phenx": "evidence/crosswalk/phenx_protocols.json",
                       "dbgap": "evidence/crosswalk/dbgap_summary.json"},
           "elements": by_element}
    (CW / "crosswalk_by_element.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n",
                                                  encoding="utf-8", newline="\n")
    print(len(rows), "rows;", sum(len(c["changes"]) > 0 for e in by_element.values()
                                  for c in e["nhanes"]["cycles"]), "element-cycles with a change")
    for eid, e in by_element.items():
        for c in e["nhanes"]["cycles"]:
            if c["changes"]:
                print(eid, c["file"], "|", "; ".join(c["changes"]), "|", c["note"])


if __name__ == "__main__":
    main()

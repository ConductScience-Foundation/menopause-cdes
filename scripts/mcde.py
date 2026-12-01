"""Shared helpers: load the element files in collection order."""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
ELEMENTS = ROOT / "elements"
ID_RE = re.compile(r"^mcde-([cksx])([0-9]{2,3})([a-z]?)$")

TIERS = ["core", "supplemental", "exploratory"]
TOPICS = {
    "priority-domains": "1. Priority domains and concepts",
    "data-tiering": "2. Data tiering",
    "standards": "3. Alignment with existing standards",
    "populations": "4. Population considerations",
    "implementation": "5. Implementation and burden",
    "engagement": "6. Engagement of key interested parties",
}
DOMAINS = {
    "menstrual-history": "Menstrual history",
    "menopausal-status": "Menopausal status",
    "symptoms": "Symptoms",
    "biomarkers": "Biomarkers",
    "outcomes": "Physical, mental and well-being outcomes",
    "physiological-changes": "Physiological changes",
    "patient-reported-outcomes": "Patient-reported outcomes",
    "treatments": "Treatments",
    "reproductive-history": "Reproductive health history",
    "breast-cancer-risk": "Breast cancer risk assessment",
    "contextual-factors": "Contextual factors",
}
COLLECT = {"once": "Once", "each-visit": "Each visit", "yearly": "Yearly", "daily": "Daily"}
MODULES = {
    "core": "Core",
    "reproductive-history": "Reproductive history",
    "menstrual-detail": "Menstrual detail",
    "symptom-detail": "Symptoms in detail",
    "symptom-instruments": "Symptom and quality of life instruments",
    "sexual-health-instruments": "Sexual health instruments",
    "mental-health": "Mental health",
    "body-heart-bone": "Body, heart and bone",
    "hormone-tests": "Hormone tests",
    "breast-cancer-risk": "Breast cancer risk",
    "treatment-detail": "Treatment detail",
    "lifestyle": "Lifestyle",
    "care-access": "Access to care",
    "background": "Background",
    "health-center": "Health center (UDS)",
    "nhis-menopause": "NHIS menopause items",
    "daily-check-in": "Daily check-in",
    "devices": "Devices and apps",
    "cognition": "Cognition tasks",
    "emerging-biomarkers": "Emerging biomarkers",
}


def sort_key(element_id):
    m = ID_RE.match(element_id)
    if not m:
        raise ValueError("bad id " + element_id)
    return (m.group(1), int(m.group(2)), m.group(3))


def load():
    """Every element, in collection order (c, k, s, x; then number; then follow-up letter)."""
    items = []
    for path in ELEMENTS.glob("*.json"):
        with path.open(encoding="utf-8") as f:
            d = json.load(f)
        d["_file"] = path.name
        items.append(d)
    if PENDING.exists():
        pending = json.loads(PENDING.read_text(encoding="utf-8"))["elements"]
        by_id = {d["id"]: d for d in items}
        for element_id, changes in pending.items():
            if "version" not in by_id[element_id]:  # not yet written into the file
                patch(by_id[element_id], changes)
    return sorted(items, key=lambda d: sort_key(d["id"]))


# shortcut: change sets for element files another workstream is editing, applied at load time; once that work merges,
# write them into the files and delete this file.
PENDING = ROOT / "scripts" / "pending" / "lane-h-elements.json"


def patch(d, changes):
    """Apply one change set: fields to set, plus codes_add, codes_remove (by code), answers (by value), computed
    (merged) and loinc_status (by LOINC code)."""
    for k, v in changes.items():
        if k == "answers":
            for a in d.get("answers", []):
                _set(a, v.get(str(a["value"]), {}))
        elif k == "computed":
            d["computed"].update(v)
        elif k == "loinc_status":
            for c in d["codes"] + [c for a in d.get("answers", []) for c in a.get("codes", [])]:
                if c["system"] == "LOINC" and c["code"] in v:
                    c["status"] = v[c["code"]]
        else:
            _set(d, {k: v})


def _set(d, changes):
    for k, v in changes.items():
        if k == "codes_add":
            have = {c["code"] for c in d.get("codes", [])}
            d.setdefault("codes", []).extend(c for c in v if c["code"] not in have)
        elif k == "codes_remove":
            d["codes"] = [c for c in d.get("codes", []) if c["code"] not in v]
            if not d["codes"] and "value" in d:  # an answer left with no codes drops the key
                del d["codes"]
        else:
            d[k] = v


def version():
    return (ROOT / "VERSION").read_text(encoding="utf-8").strip()


def clean(d):
    return {k: v for k, v in d.items() if not k.startswith("_")}


def var(element_id):
    """REDCap variable and FHIR linkId: mcde-c02 becomes mcde_c02."""
    return element_id.replace("-", "_")


def conditions(show_if):
    """(behavior, [conditions]) for a show_if, or (None, [])."""
    if not show_if:
        return None, []
    if "any" in show_if:
        return "any", show_if["any"]
    if "all" in show_if:
        return "all", show_if["all"]
    return None, [show_if]


def modules(elements):
    """Modules in first-seen order with their tier."""
    seen = {}
    for e in elements:
        seen.setdefault(e["module"], e["tier"])
    return seen

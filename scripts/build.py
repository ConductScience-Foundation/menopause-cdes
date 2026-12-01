"""Build every export from elements/ and VERSION.

    py -3.12 scripts/build.py            write into the repository
    py -3.12 scripts/build.py --out DIR  write the same tree under DIR (scripts/check.py compares the two)

Writes:
    exports/redcap/menopause-cdes-redcap.csv      REDCap data dictionary, one instrument per module
    exports/fhir/menopause-cdes-<tier>.json       FHIR R4 Questionnaire, one per tier
    exports/menopause-cdes-catalog.csv            one row per element
    exports/menopause-cdes.json                   every element in one JSON bundle
    exports/valuesets/menopause-cdes-valuesets.*  each answer list as a FHIR R4 ValueSet (one Bundle) and as CSV
    exports/valuesets/menopause-cdes-codesystems.json  the answers' stored values as FHIR R4 CodeSystems (one Bundle)
    exports/survey-module/...                     the short survey module, as a REDCap data dictionary and CSV
    site/data/menopause-cdes.json                 the bundle the site reads
    site/data/coverage.json                       coverage/notice-concepts.json, for the coverage page
    site/downloads/...                            copies of the exports for the site's download page
    site/fhir/<Type>/<id>                         each FHIR resource at its canonical URL (GitHub Pages serves site/)
"""
import csv
import io
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import mcde  # noqa: E402
import translations  # noqa: E402

BASE = "https://conductscience-foundation.github.io/menopause-cdes/"
FHIR_BASE = BASE + "fhir/"
LOCAL_CS = FHIR_BASE + "CodeSystem/"
# FHIR system URIs as listed on terminology.hl7.org (external code systems, read 2026-12-01). UMLS CUIs stay out of the
# FHIR files: the only HL7 URI for them, http://terminology.hl7.org/CodeSystem/umls, is retired with no replacement.
SYSTEMS = {"LOINC": "http://loinc.org", "SNOMED CT": "http://snomed.info/sct",
           "RxNorm": "http://www.nlm.nih.gov/research/umls/rxnorm", "ICD-10-CM": "http://hl7.org/fhir/sid/icd-10-cm",
           "CDC Race and Ethnicity": "urn:oid:2.16.840.1.113883.6.238"}
CALC = "http://hl7.org/fhir/uv/sdc/StructureDefinition/sdc-questionnaire-calculatedExpression"
# R4 has no place on a Questionnaire item for its data element's version or definition, so this draft defines two
# simple extensions and publishes them at their URLs.
ITEM_EXTENSIONS = {
    "element-version": ("ElementVersion", "string", "Data element version",
                        "The version of the data element this item asks, MAJOR.MINOR.PATCH, under the element version rule."),
    "element-definition": ("ElementDefinition", "markdown", "Data element definition",
                           "What the data element this item asks records, in plain words, separate from the question text."),
}
VERSION_RULE = ("Each element has its own MAJOR.MINOR.PATCH version. MAJOR: what is recorded changes (question meaning, "
                "time frame, answer values or their meaning, unit, type or computing method), so data under two versions "
                "need a rule to pool. MINOR: earlier data stay valid (an answer added without changing others, a code "
                "added, removed or corrected, a branching change). PATCH: wording, help, definitions or links that do "
                "not change meaning. Any element change also changes the set's version.")
CROSSWALK = "evidence/crosswalk/crosswalk_by_element.json"
REDCAP_HEADER = [
    "Variable / Field Name", "Form Name", "Section Header", "Field Type", "Field Label",
    "Choices, Calculations, OR Slider Labels", "Field Note", "Text Validation Type OR Show Slider Number",
    "Text Validation Min", "Text Validation Max", "Identifier?", "Branching Logic (Show field only if...)",
    "Required Field?", "Custom Alignment", "Question Number (surveys only)", "Matrix Group Name", "Matrix Ranking?",
    "Field Annotation",
]
NOTICE = ("Element text and structure: CC BY 4.0, ConductScience. Wording from US government surveys is public domain; "
          "PHQ-2 and GAD-2 items are free to use as stated by their holder. This material contains content from LOINC "
          "(http://loinc.org); see LICENSES/THIRD-PARTY.md for the LOINC, SNOMED CT and UMLS notices. Draft for review: "
          "not for clinical use.")


def num(x):
    return str(int(x)) if float(x).is_integer() else repr(float(x))


def kind(e):
    return e["result"] if e["type"] == "computed" else e["type"]


# ---------------- Reading level ----------------
def syllables(word):
    """Vowel groups, less a silent final e, ed or es. shortcut: a heuristic, wrong on some words (diabetes);
    use a pronouncing dictionary if grades must be exact."""
    w = word.lower()
    if w.isdigit():
        return len(w)
    n = len(re.findall(r"[aeiouy]+", w))
    if n > 1 and ((w.endswith("e") and not w.endswith(("le", "ee", "ye")))
                  or (w.endswith("ed") and not w.endswith(("ted", "ded")))
                  or (w.endswith("es") and not re.search(r"(s|x|z|ch|sh|g|c)es$", w))):
        n -= 1
    return max(1, n)


def reading_grade(text):
    """Flesch-Kincaid grade level, rounded to one decimal and never below 0."""
    words = re.findall(r"[A-Za-z0-9]+(?:'[A-Za-z]+)?", text)
    if not words:
        return None
    sentences = max(1, len([x for x in re.split(r"[.!?]+(?:\s|$)", text) if x.strip()]))
    grade = 0.39 * len(words) / sentences + 11.8 * sum(map(syllables, words)) / len(words) - 15.59
    return max(0.0, round(grade, 1))


def question_text(e):
    """What the respondent reads: the shared instruction, if any, then the question."""
    return " ".join(x for x in (e.get("group", {}).get("stem"), e.get("question")) if x)


def element_grade(e):
    """Grade of what the respondent reads: the harder of the stem (instruction, question, help) and the answer list,
    each answer label read as its own sentence, so a plain question cannot hide hard answers."""
    def sentences(parts):
        parts = [p.strip() for p in parts if p and p.strip()]
        return " ".join(p if p[-1] in ".?!:" else p + "." for p in parts)
    stem = reading_grade(sentences([question_text(e), e.get("help")]))
    answers = reading_grade(sentences([a["label"] for a in e["answers"]])) if e.get("answers") else None
    grades = [g for g in (stem, answers) if g is not None]
    return max(grades) if grades else None


# ---------------- Branching ----------------
def redcap_logic(show_if, by_id):
    behavior, conds = mcde.conditions(show_if)
    parts = []
    for c in conds:
        v, t = mcde.var(c["q"]), kind(by_id[c["q"]])
        if t == "date-month":
            v += "_year"  # REDCap holds month and year in two fields
        if c["op"] == "answered":
            parts.append("[%s] <> ''" % v)
        elif c["op"] == "unanswered":
            parts.append("[%s] = ''" % v)
        elif t == "multiple":
            parts.append("[%s(%d)] = '1'" % (v, c["value"]))
        elif t == "single":
            parts.append("[%s] = '%d'" % (v, c["value"]))
        else:
            parts.append("[%s] %s %d" % (v, c["op"], c["value"]))
    return (" or " if behavior == "any" else " and ").join(parts)


def text_logic(show_if):
    behavior, conds = mcde.conditions(show_if)
    word = {"answered": " is answered", "unanswered": " is not answered"}
    parts = [c["q"] + (word.get(c["op"]) or " %s %d" % (c["op"], c["value"])) for c in conds]
    return (" or " if behavior == "any" else " and ").join(parts)


# ---------------- REDCap ----------------
def redcap_rows(elements):
    by_id = {e["id"]: e for e in elements}
    rows = [{"Variable / Field Name": "record_id", "Form Name": "core", "Field Type": "text", "Field Label": "Record ID"}]
    order = {m: i for i, m in enumerate(mcde.modules(elements))}
    # REDCap needs each instrument's fields together; new ids are added at the end of their letter, so sort by module.
    for e in sorted(elements, key=lambda x: order[x["module"]]):
        if e["type"] == "reference":
            continue
        k = kind(e)
        r = {"Variable / Field Name": mcde.var(e["id"]), "Form Name": e["module"].replace("-", "_"), "Field Label": e["question"]}
        notes, tags = [], []
        about = "%s version %s. %s" % (e["id"], e["version"], e["definition"])
        if e.get("help"):
            notes.append(e["help"])
        if e.get("unit") and e["unit"]["label"] not in ("years",):
            notes.append("Unit: " + e["unit"]["label"] + ".")
        if e.get("group"):
            r["Matrix Group Name"] = e["group"]["id"]
            first = [x for x in elements if x.get("group", {}).get("id") == e["group"]["id"]][0]
            if first is e:
                r["Section Header"] = e["group"]["stem"]
        if k in ("single", "multiple"):
            r["Field Type"] = {"single": "radio", "multiple": "checkbox"}[k]
            if e["type"] == "computed" and k == "single":
                r["Field Type"] = "dropdown"
            r["Choices, Calculations, OR Slider Labels"] = " | ".join("%d, %s" % (a["value"], a["label"]) for a in e["answers"])
            excl = [str(a["value"]) for a in e["answers"] if a.get("exclusive")]
            if excl:
                tags.append("@NONEOFTHEABOVE=" + excl[0] if len(excl) == 1 else "@NONEOFTHEABOVE='%s'" % ",".join(excl))
        elif e["type"] == "computed" and e["computed"].get("redcap_calc"):
            r["Field Type"] = "calc"
            r["Choices, Calculations, OR Slider Labels"] = e["computed"]["redcap_calc"]
        elif k in ("integer", "decimal"):
            r["Field Type"] = "text"
            r["Text Validation Type OR Show Slider Number"] = "integer" if k == "integer" else "number"
            if "min" in e:
                r["Text Validation Min"] = num(e["min"])
            if "max" in e:
                r["Text Validation Max"] = num(e["max"])
        elif k == "date-month":
            # Two fields, month and year, so no day-level date is ever collected (REDCap has no month-year type).
            months = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
                      "October", "November", "December"]
            r["Field Type"] = "dropdown"
            r["Variable / Field Name"] += "_month"
            r["Field Label"] = e["question"]
            r["Choices, Calculations, OR Slider Labels"] = " | ".join("%d, %s" % (i + 1, m) for i, m in enumerate(months))
            if e.get("show_if"):
                r["Branching Logic (Show field only if...)"] = redcap_logic(e["show_if"], by_id)
            r["Field Note"] = " ".join(notes)
            r["Field Annotation"] = " ".join(tags + [about])
            rows.append(r)
            r = dict(r, **{"Variable / Field Name": mcde.var(e["id"]) + "_year", "Field Label": "Year",
                           "Field Type": "text", "Choices, Calculations, OR Slider Labels": "",
                           "Text Validation Type OR Show Slider Number": "integer",
                           "Text Validation Min": "1900", "Field Note": ""})
            notes = []
        elif k == "file":
            r["Field Type"] = "file"
        else:
            r["Field Type"] = "text"
        if e["type"] == "computed":
            notes.append("Computed from " + ", ".join(e["computed"]["from"]) + ". " + e["computed"]["method"])
            if r["Field Type"] != "calc":
                tags += ["@READONLY", "@HIDDEN-SURVEY"]
        if e.get("show_if"):
            r["Branching Logic (Show field only if...)"] = redcap_logic(e["show_if"], by_id)
        r["Field Note"] = " ".join(notes)
        r["Field Annotation"] = " ".join(tags + [about])
        rows.append(r)
    return rows


def write_csv(rows, header):
    buf = io.StringIO(newline="")
    w = csv.DictWriter(buf, fieldnames=header, lineterminator="\n", extrasaction="raise")
    w.writeheader()
    for r in rows:
        w.writerow({h: r.get(h, "") for h in header})
    return buf.getvalue()


# ---------------- FHIR R4 ----------------
def codings(codes):
    return [{"system": SYSTEMS[c["system"]], "code": c["code"], "display": c["display"]} for c in codes if c["system"] in SYSTEMS]


def resolve(url):
    """The file under site/ that a canonical URL resolves to on GitHub Pages."""
    return "site/" + url[len(BASE):]


def answer_coding(e, value):
    a = [x for x in e["answers"] if x["value"] == value][0]
    return {"system": LOCAL_CS + e["id"], "code": str(value), "display": a["label"]}


def fhir_item(e, by_id):
    k = kind(e)
    t = {"single": "choice", "multiple": "choice", "integer": "integer", "decimal": "decimal", "date-month": "group",
         "text": "string", "file": "attachment"}[k]
    item = {"linkId": mcde.var(e["id"]), "extension": [
        {"url": FHIR_BASE + "StructureDefinition/element-version", "valueString": e["version"]},
        {"url": FHIR_BASE + "StructureDefinition/element-definition", "valueMarkdown": e["definition"]}]}
    if codings(e["codes"]):
        item["code"] = codings(e["codes"])
    item["text"] = e["question"]
    item["type"] = t
    if k == "date-month":
        # Month and year as two whole numbers, as in REDCap, so no day-level date is ever collected.
        item["item"] = [
            {"linkId": item["linkId"] + "_month", "text": "Month (1 to 12)", "type": "integer", "extension": [
                {"url": "http://hl7.org/fhir/StructureDefinition/minValue", "valueInteger": 1},
                {"url": "http://hl7.org/fhir/StructureDefinition/maxValue", "valueInteger": 12}]},
            {"linkId": item["linkId"] + "_year", "text": "Year", "type": "integer", "extension": [
                {"url": "http://hl7.org/fhir/StructureDefinition/minValue", "valueInteger": 1900}]}]
    ext = item.pop("extension")
    if e.get("unit"):
        ext.append({"url": "http://hl7.org/fhir/StructureDefinition/questionnaire-unit",
                    # no display: UCUM allows only the code or its own print name ("a" for years), not a plain label
                    "valueCoding": {"system": "http://unitsofmeasure.org", "code": e["unit"]["ucum"]}})
    for key, url in (("min", "minValue"), ("max", "maxValue")):
        if key in e and t in ("integer", "decimal"):
            val = {"valueInteger": int(e[key])} if t == "integer" else {"valueDecimal": e[key]}
            ext.append(dict({"url": "http://hl7.org/fhir/StructureDefinition/" + url}, **val))
    if e.get("computed", {}).get("fhirpath"):
        ext.append({"url": CALC, "valueExpression": {"language": "text/fhirpath", "expression": e["computed"]["fhirpath"]}})
    item["extension"] = ext
    behavior, conds = mcde.conditions(e.get("show_if"))
    if conds:
        ew = []
        for c in conds:
            target = by_id[c["q"]]
            w = {"question": mcde.var(c["q"]) + ("_year" if target["type"] == "date-month" else "")}
            if c["op"] in ("answered", "unanswered"):
                w.update(operator="exists", answerBoolean=c["op"] == "answered")
            elif kind(target) in ("single", "multiple"):
                w.update(operator="=", answerCoding=answer_coding(target, c["value"]))
            elif kind(target) == "integer":
                w.update(operator=c["op"], answerInteger=c["value"])
            else:
                w.update(operator=c["op"], answerDecimal=c["value"])
            ew.append(w)
        item["enableWhen"] = ew
        if len(ew) > 1:
            item["enableBehavior"] = behavior
    if k == "multiple":
        item["repeats"] = True
    if e["type"] == "computed":
        item["readOnly"] = True
    if k in ("single", "multiple"):
        opts = []
        for a in e["answers"]:
            o = {"valueCoding": answer_coding(e, a["value"])}
            if a.get("exclusive"):
                o["extension"] = [{"url": "http://hl7.org/fhir/StructureDefinition/questionnaire-optionExclusive", "valueBoolean": True}]
            opts.append(o)
        item["answerOption"] = opts
    if e.get("help"):
        item.setdefault("item", []).append({"linkId": mcde.var(e["id"]) + "_help", "text": e["help"], "type": "display"})
    return item


def item_extension(name, version):
    """StructureDefinition for one of this draft's Questionnaire item extensions."""
    title, kind_, short, definition = ITEM_EXTENSIONS[name]
    url = FHIR_BASE + "StructureDefinition/" + name
    return {
        "resourceType": "StructureDefinition",
        "id": name,
        "url": url,
        "version": version,
        "name": title,
        "title": short,
        "status": "draft",
        "experimental": True,
        "publisher": "ConductScience",
        "description": definition + " Defined by this draft; not registered with HL7.",
        "fhirVersion": "4.0.1",
        "kind": "complex-type",
        "abstract": False,
        "context": [{"type": "element", "expression": "Questionnaire.item"}],
        "type": "Extension",
        "baseDefinition": "http://hl7.org/fhir/StructureDefinition/Extension",
        "derivation": "constraint",
        "differential": {"element": [
            {"id": "Extension", "path": "Extension", "short": short, "definition": definition, "min": 0, "max": "1"},
            {"id": "Extension.extension", "path": "Extension.extension", "max": "0"},
            {"id": "Extension.url", "path": "Extension.url", "fixedUri": url},
            {"id": "Extension.value[x]", "path": "Extension.value[x]", "min": 1, "type": [{"code": kind_}]},
        ]},
    }


def fhir_questionnaire(elements, tier, version):
    by_id = {e["id"]: e for e in elements}
    groups, current = [], {}
    for e in elements:
        if e["tier"] != tier or e["type"] == "reference":
            continue
        if e["module"] not in current:
            g = {"linkId": e["module"], "text": mcde.MODULES[e["module"]], "type": "group", "item": []}
            current[e["module"]] = g
            groups.append(g)
        g = current[e["module"]]
        it = fhir_item(e, by_id)
        if e.get("group"):
            sub = [x for x in g["item"] if x["linkId"] == e["group"]["id"]]
            if not sub:
                sub = [{"linkId": e["group"]["id"], "text": e["group"]["stem"], "type": "group", "item": []}]
                g["item"].append(sub[0])
            sub[0]["item"].append(it)
        else:
            g["item"].append(it)
    name = "MenopauseCdes" + tier.capitalize()
    return {
        "resourceType": "Questionnaire",
        "id": "menopause-cdes-" + tier,
        "url": FHIR_BASE + "Questionnaire/menopause-cdes-" + tier,
        "version": version,
        "name": name,
        "title": "Open menopause data elements: " + tier,
        "status": "draft",
        "experimental": True,
        "subjectType": ["Patient"],
        "publisher": "ConductScience",
        "description": "Draft %s tier of an open set of menopause common data elements, made in response to NIH RFI NOT-OD-26-111. "
                       "Licensed instruments are named in the catalog and not reproduced here." % tier,
        "copyright": NOTICE,
        "item": groups,
    }


# ---------------- Catalog and bundle ----------------
CATALOG_HEADER = ["id", "version", "tier", "module", "domain", "label", "definition", "question", "type", "answers", "unit",
                  "min", "max", "show_if", "collect", "codes", "codes_note", "cde_repository", "wording", "source", "source_item", "source_url", "license_status",
                  "instrument", "rfi_topics", "pubmed_ids", "rodent_twins", "crosswalk", "reading_grade",
                  "survey_module"]


def catalog_rows(elements):
    rows = []
    for e in elements:
        twins = e.get("rodent", [])
        rows.append({
            "id": e["id"], "version": e["version"], "tier": e["tier"], "module": e["module"], "domain": e["domain"],
            "label": e["label"], "definition": e["definition"],
            "question": e.get("question", ""), "type": e["type"] + ("/" + e["result"] if e.get("result") else ""),
            "answers": " | ".join("%d=%s" % (a["value"], a["label"]) for a in e.get("answers", [])),
            "unit": e.get("unit", {}).get("ucum", ""), "min": num(e["min"]) if "min" in e else "",
            "max": num(e["max"]) if "max" in e else "", "show_if": text_logic(e.get("show_if")),
            "collect": e["collect"],
            "codes": "; ".join("%s %s %s%s" % (c["system"], c["code"], c["display"],
                                               " [LOINC status %s]" % c["status"]["value"] if "status" in c else "")
                               for c in e["codes"]),
            "codes_note": e.get("codes_note", ""),
            "cde_repository": "; ".join("%s %s (%s, %s)" % (x["tiny_id"], x["name"], x["steward"], x["match"])
                                        for x in e.get("cde_repository", [])),
            "wording": e["source"]["wording"], "source": e["source"]["name"], "source_item": e["source"].get("item", ""),
            "source_url": e["source"].get("url", ""), "license_status": e["source"]["license"]["status"],
            "instrument": e.get("instrument", {}).get("full_name", ""),
            "rfi_topics": "; ".join(e["rfi_topics"]),
            "pubmed_ids": "; ".join(dict.fromkeys(r["pmid"] for r in e.get("references", []) + [r for t in twins for r in t["references"]])),
            "rodent_twins": "; ".join(t["measure"] for t in twins),
            "crosswalk": "; ".join(crosswalk_text(x) for x in e.get("crosswalk") or []),
            "reading_grade": "" if e.get("reading_grade") is None else str(e["reading_grade"]),
            "survey_module": "yes" if e.get("survey_module") else "",
        })
    return rows


def crosswalk_text(x):
    if x["source"] in ("NHANES", "NHIS"):
        return x["source"] + " " + " ".join(x["variables"])
    if x["source"] == "PhenX":
        return "PhenX %s item %s" % (x["protocol"], x["item"])
    return "dbGaP %s: %s variables in %s studies" % (x["concept"], x["variables"], x["studies"])


def _text(s):
    """Repair UTF-8 text that was decoded as Windows-1252 once (for example 'Donâ€™t')."""
    if isinstance(s, str) and "â" in s:
        try:
            return s.encode("cp1252").decode("utf-8")
        except UnicodeError:
            return s
    if isinstance(s, list):
        return [_text(v) for v in s]
    return s


def add_crosswalk(elements):
    """Add the evidence workstream's crosswalk rows to each element's own, when that file is present."""
    path = mcde.ROOT / CROSSWALK
    if not path.exists():
        return
    found = json.loads(path.read_text(encoding="utf-8"))["elements"]
    for e in elements:
        c = found.get(e["id"])
        if not c:
            continue
        rows = list(e.get("crosswalk") or [])  # rows kept in the element file itself, such as NHIS
        n = c.get("nhanes") or {}
        if n.get("variables"):
            rows.append({"source": "NHANES", "variables": n["variables"], "note": n.get("note", ""),
                         "cycles": [{k: _text(v) for k, v in cy.items()} for cy in n.get("cycles", []) if cy.get("variables")]})
        for ph in c.get("phenx", []):
            row = {"source": "PhenX"}
            row.update({k: _text(v) for k, v in ph.items()})
            if c.get("phenx_note"):
                row["note"] = c["phenx_note"]
            rows.append(row)
        if c.get("dbgap"):
            rows.append(dict({"source": "dbGaP"}, **c["dbgap"]))
        e["crosswalk"] = rows or None


def bundle(elements, version):
    counts = {}
    for e in elements:
        counts[e["module"]] = counts.get(e["module"], 0) + 1
    return {
        "name": "Open menopause data elements",
        "version": version,
        "license": "Data and text CC BY 4.0; code Apache-2.0; LOINC, SNOMED CT and UMLS under their own terms (LICENSES/THIRD-PARTY.md)",
        "rfi": "https://grants.nih.gov/grants/guide/notice-files/NOT-OD-26-111.html",
        "element_version_rule": VERSION_RULE,
        "tiers": mcde.TIERS,
        "modules": [{"id": m, "title": mcde.MODULES[m], "tier": t, "elements": counts[m]} for m, t in mcde.modules(elements).items()],
        "domains": mcde.DOMAINS,
        "topics": mcde.TOPICS,
        "collect": mcde.COLLECT,
        "elements": [mcde.clean(e) for e in elements],
    }


# ---------------- Value sets ----------------
VALUESET_HEADER = ["valueset", "element", "element_version", "element_label", "value", "label", "definition", "code_system",
                   "code_system_uri", "code", "display"]


def answered(elements):
    return [e for e in elements if e.get("answers")]


def codesystem(e):
    """The element's stored answer values. A standard code for the same answer is a property, so each answer is
    listed once."""
    concepts = []
    for a in e["answers"]:
        c = {"code": str(a["value"]), "display": a["label"]}
        if a.get("definition"):
            c["definition"] = a["definition"]
        if codings(a.get("codes", [])):
            c["property"] = [{"code": "standard-code", "valueCoding": x} for x in codings(a["codes"])]
        concepts.append(c)
    cs = {
        "resourceType": "CodeSystem",
        "id": e["id"],
        "url": LOCAL_CS + e["id"],
        "version": e["version"],
        "name": "Mcde" + e["id"][5:].capitalize() + "Answers",
        "title": e["label"] + ": stored answer values",
        "status": "draft",
        "experimental": True,
        "publisher": "ConductScience",
        "description": "Stored answer values for draft element %s (%s), version %s. Local to this draft: not registered "
                       "with HL7 and given no OID." % (e["id"], e["label"], e["version"]),
        "copyright": NOTICE,
        "caseSensitive": True,
        "valueSet": FHIR_BASE + "ValueSet/" + e["id"],
        "content": "complete",
        "count": len(concepts),
    }
    if any("property" in c for c in concepts):
        cs["property"] = [{"code": "standard-code", "description": "The same answer in LOINC, SNOMED CT, RxNorm, ICD-10-CM "
                           "or CDC Race and Ethnicity, looked up in that code system's source.", "type": "Coding"}]
    cs["concept"] = concepts
    return cs


def valueset(e):
    return {
        "resourceType": "ValueSet",
        "id": e["id"],
        "url": FHIR_BASE + "ValueSet/" + e["id"],
        "version": e["version"],
        "name": "Mcde" + e["id"][5:].capitalize(),
        "title": e["label"] + ": answers",
        "status": "draft",
        "experimental": True,
        "publisher": "ConductScience",
        "description": "Allowed answers for draft element %s, version %s: every value in its local code system. The "
                       "code system lists a standard code for an answer where one exists." % (e["id"], e["version"]),
        "copyright": NOTICE,
        "compose": {"include": [{"system": LOCAL_CS + e["id"], "version": e["version"],
                                 "concept": [{"code": str(a["value"]), "display": a["label"]} for a in e["answers"]]}]},
    }


def valueset_rows(elements):
    rows = []
    for e in answered(elements):
        for a in e["answers"]:
            base = {"valueset": FHIR_BASE + "ValueSet/" + e["id"], "element": e["id"], "element_version": e["version"],
                    "element_label": e["label"], "value": a["value"], "label": a["label"], "definition": a.get("definition", "")}
            rows.append(dict(base, code_system="local", code_system_uri=LOCAL_CS + e["id"], code=a["value"], display=a["label"]))
            for c in a.get("codes", []):
                rows.append(dict(base, code_system=c["system"], code_system_uri=SYSTEMS.get(c["system"], ""), code=c["code"],
                                 display=c["display"]))
    return rows


# ---------------- Survey module ----------------
def survey_module(elements):
    """The flagged elements, with branching cut to conditions on questions inside the module."""
    keep = [dict(e) for e in elements if e.get("survey_module")]
    ids = {e["id"] for e in keep}
    for e in keep:
        behavior, conds = mcde.conditions(e.get("show_if"))
        conds = [c for c in conds if c["q"] in ids]
        e.pop("show_if", None)
        if len(conds) == 1:
            e["show_if"] = conds[0]
        elif conds:
            e["show_if"] = {behavior: conds}
    return keep


def outputs():
    elements = mcde.load()
    add_crosswalk(elements)
    for e in elements:
        if e["type"] not in ("computed", "reference") and e["source"]["wording"] != "none":
            e["reading_grade"] = element_grade(e)
    version = mcde.version()
    files = {}
    files["exports/redcap/menopause-cdes-redcap.csv"] = write_csv(redcap_rows(elements), REDCAP_HEADER)
    published = [item_extension(name, version) for name in ITEM_EXTENSIONS]  # each also written at its canonical URL
    for sd in published:
        files["exports/fhir/extensions/StructureDefinition-%s.json" % sd["id"]] = json.dumps(sd, indent=2, ensure_ascii=False) + "\n"
    for tier in mcde.TIERS:
        q = fhir_questionnaire(elements, tier, version)
        published.append(q)
        files["exports/fhir/menopause-cdes-%s.json" % tier] = json.dumps(q, indent=2, ensure_ascii=False) + "\n"
    files["exports/menopause-cdes-catalog.csv"] = write_csv(catalog_rows(elements), CATALOG_HEADER)
    for name, make in (("valuesets", valueset), ("codesystems", codesystem)):
        resources = [make(e) for e in answered(elements)]
        published += resources
        b = {"resourceType": "Bundle", "id": "menopause-cdes-" + name, "type": "collection",
             "entry": [{"fullUrl": r["url"], "resource": r} for r in resources]}
        files["exports/valuesets/menopause-cdes-%s.json" % name] = json.dumps(b, indent=1, ensure_ascii=False) + "\n"
    files["exports/valuesets/menopause-cdes-valuesets.csv"] = write_csv(valueset_rows(elements), VALUESET_HEADER)
    survey = survey_module(elements)
    files["exports/survey-module/menopause-cdes-survey-module-redcap.csv"] = write_csv(redcap_rows(survey), REDCAP_HEADER)
    files["exports/survey-module/menopause-cdes-survey-module.csv"] = write_csv(catalog_rows(survey), CATALOG_HEADER)
    b = bundle(elements, version)
    files["exports/menopause-cdes.json"] = json.dumps(b, indent=1, ensure_ascii=False) + "\n"
    files["site/data/menopause-cdes.json"] = json.dumps(b, ensure_ascii=False, separators=(",", ":")) + "\n"
    coverage = json.loads((mcde.ROOT / "coverage" / "notice-concepts.json").read_text(encoding="utf-8"))
    files["site/data/coverage.json"] = json.dumps(coverage, ensure_ascii=False, separators=(",", ":")) + "\n"
    translations.apply(files, elements, sys.modules[__name__])
    for path in list(files):
        if path.startswith("exports/"):
            files["site/downloads/" + path[len("exports/"):]] = files[path]
    for r in published:
        files[resolve(r["url"])] = json.dumps(r, indent=1, ensure_ascii=False) + "\n"
    return files


def main():
    out = mcde.ROOT
    if "--out" in sys.argv:
        out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1])
    files = outputs()
    for rel, text in files.items():
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(text.encode("utf-8"))
    print("wrote %d files" % len(files))


if __name__ == "__main__":
    main()

"""Structural check of the FHIR R4 Questionnaire exports.

This is not the HL7 validator (that needs Java). It checks the R4 Questionnaire rules that can be read from
the specification without terminology services: required fields, value sets for status, item type and
enableWhen operator, unique linkIds, and invariants que-0, que-1, que-3, que-4, que-5, que-6, que-7, que-9
and que-12 (https://hl7.org/fhir/R4/questionnaire.html#invs). It also checks that each enableWhen points
at an existing item and, for choices, at one of that item's answer codes.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STATUS = {"draft", "active", "retired", "unknown"}
TYPES = {"group", "display", "boolean", "decimal", "integer", "date", "dateTime", "time", "string", "text", "url",
         "choice", "open-choice", "attachment", "reference", "quantity"}
OPERATORS = {"exists", "=", "!=", ">", "<", ">=", "<="}
ANSWER_KEYS = {"answerBoolean", "answerDecimal", "answerInteger", "answerDate", "answerDateTime", "answerTime",
               "answerString", "answerCoding", "answerQuantity", "answerReference"}
ITEM_KEYS = {"id", "extension", "modifierExtension", "linkId", "definition", "code", "prefix", "text", "type",
             "enableWhen", "enableBehavior", "required", "repeats", "readOnly", "maxLength", "answerValueSet",
             "answerOption", "initial", "item", "_text"}


def walk(items, out):
    for it in items:
        out.append(it)
        walk(it.get("item", []), out)
    return out


def check(q, name):
    errs = []
    if q.get("resourceType") != "Questionnaire":
        errs.append("resourceType is not Questionnaire")
    if q.get("status") not in STATUS:
        errs.append("status %r is not an R4 publication status" % q.get("status"))
    if "name" in q and not re.fullmatch(r"[A-Z]([A-Za-z0-9_]){0,254}", q["name"]):
        errs.append("que-0: name is not machine-friendly")
    items = walk(q.get("item", []), [])
    by_link = {}
    for it in items:
        lid = it.get("linkId")
        where = "item %s" % lid
        extra = set(it) - ITEM_KEYS
        if extra:
            errs.append("%s: unknown keys %s" % (where, sorted(extra)))
        if not lid or not isinstance(lid, str):
            errs.append("item without linkId")
            continue
        if lid in by_link:
            errs.append("%s: linkId repeats" % where)
        by_link[lid] = it
        t = it.get("type")
        if t not in TYPES:
            errs.append("%s: type %r is not an R4 item type" % (where, t))
        if t == "group" and not it.get("item"):
            errs.append("que-1: %s: group without items" % where)
        if t == "display":
            if it.get("item"):
                errs.append("que-1: %s: display item has items" % where)
            if it.get("code"):
                errs.append("que-3: %s: display item has a code" % where)
            if "required" in it or "repeats" in it:
                errs.append("que-6: %s: display item has required or repeats" % where)
            if "readOnly" in it:
                errs.append("que-9: %s: display item has readOnly" % where)
        if "answerOption" in it and "answerValueSet" in it:
            errs.append("que-4: %s: answerOption and answerValueSet" % where)
        if ("answerOption" in it or "answerValueSet" in it) and t not in ("choice", "open-choice"):
            errs.append("que-5: %s: answer options on a %s item" % (where, t))
        for o in it.get("answerOption", []):
            if len([k for k in o if k.startswith("value")]) != 1:
                errs.append("%s: answerOption needs exactly one value[x]" % where)
        for c in it.get("code", []):
            if not c.get("system") or not c.get("code"):
                errs.append("%s: code without system or code" % where)
    for it in items:
        ew = it.get("enableWhen", [])
        if len(ew) > 1 and it.get("enableBehavior") not in ("all", "any"):
            errs.append("que-12: item %s: several enableWhen without enableBehavior" % it["linkId"])
        for w in ew:
            target = by_link.get(w.get("question"))
            if not target:
                errs.append("item %s: enableWhen question %r does not exist" % (it["linkId"], w.get("question")))
                continue
            if w.get("operator") not in OPERATORS:
                errs.append("item %s: operator %r" % (it["linkId"], w.get("operator")))
            answers = [k for k in w if k in ANSWER_KEYS]
            if len(answers) != 1:
                errs.append("item %s: enableWhen needs exactly one answer[x]" % it["linkId"])
                continue
            if w["operator"] == "exists" and answers[0] != "answerBoolean":
                errs.append("que-7: item %s: exists needs answerBoolean" % it["linkId"])
            if answers[0] == "answerCoding":
                codes = {(o["valueCoding"]["system"], o["valueCoding"]["code"]) for o in target.get("answerOption", []) if "valueCoding" in o}
                if (w["answerCoding"]["system"], w["answerCoding"]["code"]) not in codes:
                    errs.append("item %s: enableWhen answer is not an option of %s" % (it["linkId"], target["linkId"]))
    return ["%s: %s" % (name, e) for e in errs]


def main():
    errs = []
    files = sorted((ROOT / "exports" / "fhir").glob("*.json"))
    if not files:
        errs.append("no FHIR exports found")
    for f in files:
        errs += check(json.loads(f.read_text(encoding="utf-8")), f.name)
    for e in errs:
        print(e)
    print("FHIR R4 structural check (not the HL7 validator): %d files, %d problems" % (len(files), len(errs)))
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()

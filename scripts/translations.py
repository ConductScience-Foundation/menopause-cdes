"""Translations: translations/<lang>.json, keyed by element id, carried into the exports and the site.

Each entry keeps the English it was translated from next to the translation, so a change to the English shows up
in check() until the translation is redone. status is "official" when every string is the source's own published
translation, or DRAFT.

apply() adds to the files scripts/build.py writes, for each language:
    exports/fhir/menopause-cdes-<tier>.json            FHIR translation extension on item text and answer display
    exports/redcap/menopause-cdes-redcap-<lang>.csv    a REDCap data dictionary in that language (its modules only)
    exports/translations/menopause-cdes-<lang>.json    the translation file itself
    site/data/translations-<lang>.json                 what the element page reads
"""
import copy
import json
import re

import mcde

DIR = mcde.ROOT / "translations"
EXT = "http://hl7.org/fhir/StructureDefinition/translation"
DRAFT = "draft, not yet cognitively tested"
FIELDS = ("stem", "question", "help")


def load():
    """{lang: translation file} for every translations/*.json."""
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(DIR.glob("*.json"))}


def english(e):
    """The strings a translation must cover, as {field: text} plus answers {value: label}."""
    out = {"stem": e.get("group", {}).get("stem"), "question": e.get("question"), "help": e.get("help")}
    out = {k: v for k, v in out.items() if v}
    if e.get("answers"):
        out["answers"] = {str(a["value"]): a["label"] for a in e["answers"]}
    return out


def must_translate(e, t):
    """Elements a language file has to cover: every core question (not computed values or named instruments), and
    every element in a module it lists."""
    return (e["tier"] == "core" and e["type"] not in ("computed", "reference")) or e["module"] in t.get("modules", [])


def check(elements):
    """Each entry names a real element, covers all of its text, and was made from its current English."""
    errors = []
    by_id = {e["id"]: e for e in elements}
    for lang, t in load().items():
        where = "translations/%s.json" % lang
        for eid in sorted(e["id"] for e in elements if must_translate(e, t) and e["id"] not in t["elements"]):
            errors.append("%s: %s has no translation" % (where, eid))
        for eid, tr in t["elements"].items():
            e = by_id.get(eid)
            if not e:
                errors.append("%s: %s is not an element" % (where, eid))
                continue
            if tr.get("status") not in ("official", DRAFT):
                errors.append("%s: %s status must be 'official' or %r" % (where, eid, DRAFT))
            if tr.get("status") == "official" and not tr.get("source", {}).get("url"):
                errors.append("%s: %s is official but names no source url" % (where, eid))
            en = english(e)
            for f in FIELDS:
                if (f in en) != (f in tr):
                    errors.append("%s: %s %s is %s" % (where, eid, f, "missing" if f in en else "not in the element"))
                elif f in en and (tr[f].get("en") != en[f] or not tr[f].get(lang)):
                    errors.append("%s: %s %s English has changed or %s text is empty; translate it again"
                                  % (where, eid, f, lang))
            got = tr.get("answers", {})
            for v, label in en.get("answers", {}).items():
                if v not in got or got[v].get("en") != label or not got[v].get(lang):
                    errors.append("%s: %s answer %s English has changed or is not translated" % (where, eid, v))
            for v in set(got) - set(en.get("answers", {})):
                errors.append("%s: %s answer %s is not an answer of the element" % (where, eid, v))
    return errors


def current(e, tr, lang):
    """The parts of entry tr that translate e's English as it is now: {field: text, "answers": {value: text}}.
    A part that is missing, empty or made from older English is left out, so the build never uses or trips on it;
    check() reports it."""
    en = english(e)
    out = {f: tr[f][lang] for f in FIELDS if f in en and tr.get(f, {}).get("en") == en[f] and tr[f].get(lang)}
    got = tr.get("answers", {})
    out["answers"] = {v: got[v][lang] for v, label in en.get("answers", {}).items()
                      if got.get(v, {}).get("en") == label and got[v].get(lang)}
    return out


def complete(e, cur):
    """True when cur covers every string of e."""
    en = english(e)
    return all(f in cur for f in FIELDS if f in en) and len(cur["answers"]) == len(en.get("answers", {}))


def translated(e, cur):
    """A copy of element e with the translated parts in cur."""
    e = copy.deepcopy(e)
    if "stem" in cur:
        e["group"]["stem"] = cur["stem"]
    for f in ("question", "help"):
        if f in cur:
            e[f] = cur[f]
    for a in e.get("answers", []):
        a["label"] = cur["answers"].get(str(a["value"]), a["label"])
    return e


def put(obj, key, lang, text):
    """Add a translation extension to obj[key] (such as item["_text"]), keeping any other language's."""
    obj.setdefault(key, {"extension": []})["extension"].append(
        {"url": EXT, "extension": [{"url": "lang", "valueCode": lang}, {"url": "content", "valueString": text}]})


def add_to_item(item, by_link, by_group, lang, cur):
    """Put the translation extension on one FHIR item, its answers and its help, then its children.
    cur is {element id: current(...)}."""
    lid = item["linkId"]
    if lid in by_group:  # a shared instruction, such as the PHQ-2 stem
        text = cur.get(by_group[lid], {}).get("stem")
    elif lid.endswith("_help") and lid[:-5] in by_link:
        text = cur.get(by_link[lid[:-5]]["id"], {}).get("help")
    else:
        c = cur.get(by_link[lid]["id"], {}) if lid in by_link else {}
        text = c.get("question")
        for o in item.get("answerOption", []):
            if o["valueCoding"]["code"] in c.get("answers", {}):
                put(o["valueCoding"], "_display", lang, c["answers"][o["valueCoding"]["code"]])
    if text:
        put(item, "_text", lang, text)
    for child in item.get("item", []):
        add_to_item(child, by_link, by_group, lang, cur)


def has_text(items):
    return any("_text" in i or has_text(i.get("item", [])) for i in items)


def apply(files, elements, build):
    """Add every language to the files build.py is about to write. build is the build module (for the REDCap writer)."""
    by_id = {e["id"]: e for e in elements}
    by_link = {mcde.var(e["id"]): e for e in elements}
    by_group = {}
    for e in elements:
        if e.get("group"):
            by_group.setdefault(e["group"]["id"], e["id"])
    for lang, t in load().items():
        cur = {eid: current(by_id[eid], tr, lang) for eid, tr in t["elements"].items() if eid in by_id}
        for tier in mcde.TIERS:
            path = "exports/fhir/menopause-cdes-%s.json" % tier
            q = json.loads(files[path])
            for item in q["item"]:
                add_to_item(item, by_link, by_group, lang, cur)
            if has_text(q["item"]):
                q["description"] += (" Item text and answers carry a %s translation (FHIR translation extension) where "
                                     "one exists; see translations/%s.json for which wording is official and which is "
                                     "a %s." % (t["name"], lang, DRAFT))
            files[path] = json.dumps(q, indent=2, ensure_ascii=False) + "\n"
        keep = [translated(e, cur[e["id"]]) if e["id"] in cur else e
                for e in elements if e["module"] in {"core"} | set(t.get("modules", []))]
        rows = build.redcap_rows(keep)
        months = " | ".join("%d, %s" % (i + 1, m) for i, m in enumerate(t["months"]))
        units = t.get("units", {})
        unit = lambda m: "%s %s." % (t.get("unit", "Unit:"), units.get(m.group(1), m.group(1)))  # noqa: E731
        for r in rows:
            name = r["Variable / Field Name"]
            if name.endswith("_month"):
                r["Choices, Calculations, OR Slider Labels"] = months
            elif name.endswith("_year"):
                r["Field Label"] = t["year"]
            if "Field Note" in r:  # record_id has none
                r["Field Note"] = re.sub(r"Unit: ([^.]+)\.", unit, r["Field Note"])
        files["exports/redcap/menopause-cdes-redcap-%s.csv" % lang] = build.write_csv(rows, build.REDCAP_HEADER)
        text = (DIR / (lang + ".json")).read_text(encoding="utf-8")
        files["exports/translations/menopause-cdes-%s.json" % lang] = text
        # The element page shows only translations that cover the element's current text in full.
        shown = {eid: tr for eid, tr in t["elements"].items() if eid in cur and complete(by_id[eid], cur[eid])}
        site = json.dumps(dict(t, elements=shown), ensure_ascii=False, separators=(",", ":"))
        files["site/data/translations-%s.json" % lang] = site + "\n"

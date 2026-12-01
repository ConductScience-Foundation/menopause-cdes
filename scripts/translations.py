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
    """Elements a language file has to cover: every core question, and every element in a module it lists."""
    return (e["tier"] == "core" and e["id"].startswith("mcde-c")) or e["module"] in t.get("modules", [])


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


def translated(e, tr, lang):
    """A copy of element e with its text in lang."""
    e = copy.deepcopy(e)
    if "stem" in tr:
        e["group"]["stem"] = tr["stem"][lang]
    for f in ("question", "help"):
        if f in tr:
            e[f] = tr[f][lang]
    for a in e.get("answers", []):
        a["label"] = tr["answers"][str(a["value"])][lang]
    return e


def put(obj, key, lang, text):
    """Add a translation extension to obj[key] (such as item["_text"]), keeping any other language's."""
    obj.setdefault(key, {"extension": []})["extension"].append(
        {"url": EXT, "extension": [{"url": "lang", "valueCode": lang}, {"url": "content", "valueString": text}]})


def add_to_item(item, by_link, by_group, lang, t):
    """Put the translation extension on one FHIR item, its answers and its help, then its children."""
    lid = item["linkId"]
    e = by_link.get(lid) or by_link.get(lid[:-5] if lid.endswith("_help") else None)
    tr = t["elements"].get(e["id"]) if e else None
    if lid in by_group:  # a shared instruction, such as the PHQ-2 stem
        tr = t["elements"].get(by_group[lid])
        if tr and "stem" in tr:
            put(item, "_text", lang, tr["stem"][lang])
    elif tr and lid.endswith("_help"):
        put(item, "_text", lang, tr["help"][lang])
    elif tr and "question" in tr:
        put(item, "_text", lang, tr["question"][lang])
        for o in item.get("answerOption", []):
            c = o["valueCoding"]
            put(c, "_display", lang, tr["answers"][c["code"]][lang])
    for child in item.get("item", []):
        add_to_item(child, by_link, by_group, lang, t)


def has_text(items):
    return any("_text" in i or has_text(i.get("item", [])) for i in items)


def apply(files, elements, build):
    """Add every language to the files build.py is about to write. build is the build module (for the REDCap writer)."""
    by_link = {mcde.var(e["id"]): e for e in elements}
    by_group = {}
    for e in elements:
        if e.get("group"):
            by_group.setdefault(e["group"]["id"], e["id"])
    for lang, t in load().items():
        for tier in mcde.TIERS:
            path = "exports/fhir/menopause-cdes-%s.json" % tier
            q = json.loads(files[path])
            for item in q["item"]:
                add_to_item(item, by_link, by_group, lang, t)
            if has_text(q["item"]):
                q["description"] += (" Item text and answers carry a %s translation (FHIR translation extension) where "
                                     "one exists; see translations/%s.json for which wording is official and which is "
                                     "a %s." % (t["name"], lang, DRAFT))
            files[path] = json.dumps(q, indent=2, ensure_ascii=False) + "\n"
        keep = [translated(e, t["elements"][e["id"]], lang) if e["id"] in t["elements"] else e
                for e in elements if e["module"] in {"core"} | set(t.get("modules", []))]
        rows = build.redcap_rows(keep)
        months = " | ".join("%d, %s" % (i + 1, m) for i, m in enumerate(t["months"]))
        for r in rows:
            name = r["Variable / Field Name"]
            if name.endswith("_month"):
                r["Choices, Calculations, OR Slider Labels"] = months
            elif name.endswith("_year"):
                r["Field Label"] = t["year"]
            if "Field Note" in r:  # record_id has none
                r["Field Note"] = r["Field Note"].replace("Unit: per day.", t["per_day"])
        files["exports/redcap/menopause-cdes-redcap-%s.csv" % lang] = build.write_csv(rows, build.REDCAP_HEADER)
        text = (DIR / (lang + ".json")).read_text(encoding="utf-8")
        files["exports/translations/menopause-cdes-%s.json" % lang] = text
        files["site/data/translations-%s.json" % lang] = json.dumps(t, ensure_ascii=False, separators=(",", ":")) + "\n"

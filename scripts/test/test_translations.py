"""scripts/translations.py: changed English is caught, FHIR items get the translation extension, and a part with no
current translation is skipped rather than breaking the build. Run: py -3.12 scripts/test/test_translations.py"""
import copy
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import mcde  # noqa: E402
import translations  # noqa: E402

elements = mcde.load()
changed = copy.deepcopy(elements)
next(e for e in changed if e["id"] == "mcde-c05")["question"] += " Changed."
assert any("mcde-c05 question English has changed" in m for m in translations.check(changed))

t = translations.load()["es"]
c02 = next(e for e in elements if e["id"] == "mcde-c02")
tr = t["elements"]["mcde-c02"]
content = lambda x: x["extension"][0]["extension"][1]["valueString"]  # noqa: E731


def item():
    return {"linkId": "mcde_c02", "text": c02["question"],
            "answerOption": [{"valueCoding": {"code": "1", "display": "Yes"}}],
            "item": [{"linkId": "mcde_c02_help", "text": c02["help"], "type": "display"}]}


it = item()
translations.add_to_item(it, {"mcde_c02": c02}, {}, "es", {"mcde-c02": translations.current(c02, tr, "es")})
assert content(it["_text"]) == tr["question"]["es"]
assert content(it["answerOption"][0]["valueCoding"]["_display"]) == "Sí"
assert content(it["item"][0]["_text"]) == tr["help"]["es"]

# New help text with no translation yet, and changed English for an answer: those parts are skipped, the rest kept.
newer = dict(copy.deepcopy(c02), help="A new help line.")
newer["answers"][0]["label"] = "Yes, at least one"
cur = translations.current(newer, tr, "es")
assert "help" not in cur and "1" not in cur["answers"] and cur["question"] == tr["question"]["es"]
assert not translations.complete(newer, cur)
it = item()
translations.add_to_item(it, {"mcde_c02": newer}, {}, "es", {"mcde-c02": cur})
assert "_text" in it and "_text" not in it["item"][0] and "_display" not in it["answerOption"][0]["valueCoding"]
assert translations.translated(newer, cur)["help"] == "A new help line."
print("translations: ok")

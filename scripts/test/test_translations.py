"""scripts/translations.py: changed English is caught, and FHIR items get the translation extension.
Run: py -3.12 scripts/test/test_translations.py"""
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
item = {"linkId": "mcde_c02", "text": c02["question"], "answerOption": [{"valueCoding": {"code": "1", "display": "Yes"}}],
        "item": [{"linkId": "mcde_c02_help", "text": c02["help"], "type": "display"}]}
translations.add_to_item(item, {"mcde_c02": c02}, {}, "es", t)
content = lambda x: x["extension"][0]["extension"][1]["valueString"]  # noqa: E731
assert content(item["_text"]) == t["elements"]["mcde-c02"]["question"]["es"]
assert content(item["answerOption"][0]["valueCoding"]["_display"]) == "Sí"
assert content(item["item"][0]["_text"]) == t["elements"]["mcde-c02"]["help"]["es"]
print("translations: ok")

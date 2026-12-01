"""Flesch-Kincaid grade in scripts/build.py. Run: py -3.12 scripts/test/test_reading_level.py"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import build  # noqa: E402

for word, n in [("menopause", 3), ("hormone", 2), ("therapy", 3), ("removed", 2), ("times", 1), ("changes", 2),
                ("little", 2), ("12", 2)]:
    assert build.syllables(word) == n, (word, build.syllables(word), n)

# 5 words, 1 sentence, 14 syllables: 0.39 * 5 + 11.8 * 14 / 5 - 15.59 = 19.4
assert build.reading_grade("Menopausal hormone therapy is medication.") == 19.4
# Short plain text scores below 0 and is reported as 0.
assert build.reading_grade("Do you sleep well at night? Rate it.") == 0.0
assert build.reading_grade("") is None
assert build.question_text({"group": {"stem": "Over the last 2 weeks:"}, "question": "Feeling down?"}) == \
    "Over the last 2 weeks: Feeling down?"
print("reading level: ok")

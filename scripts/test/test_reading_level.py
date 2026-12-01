"""Flesch-Kincaid grade in scripts/build.py, and the reading level of every core question.

    py -3.12 scripts/test/test_reading_level.py

Each core question (computed and reference elements have no wording to read) is scored twice: the stem (shared
instruction, question and help) and the answer list (each answer label read as its own sentence). Its grade is the
harder of the two, so a plain question cannot hide hard answers. The test prints the highest and median grade and
fails if any core question scores above CEILING.
"""
import pathlib
import statistics
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import build  # noqa: E402
import mcde  # noqa: E402

CEILING = 10.5  # the highest today: BRFSS frequency words (s130), which the syllable heuristic overcounts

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


def grade(e):
    """(grade, stem grade, answer grade or None) for one element; the grade is the one build.py publishes."""
    stem = build.reading_grade(" ".join(p if p[-1] in ".?!:" else p + "." for p in
                                        [q.strip() for q in (build.question_text(e), e.get("help")) if q and q.strip()]))
    answers = build.reading_grade(" ".join(a["label"].strip() + ("" if a["label"].strip()[-1] in ".?!:" else ".")
                                           for a in e["answers"])) if e.get("answers") else None
    return build.element_grade(e), stem, answers


# Answers count: a plain stem with hard answers scores as hard.
assert grade({"question": "Do you use any?", "answers": [{"label": "Neurokinin receptor antagonists"}]})[0] > 10

core = [e for e in mcde.load() if e["tier"] == "core" and e["type"] not in ("computed", "reference")]
grades = {e["id"]: grade(e) for e in core}
over = {i: g for i, g in grades.items() if g[0] > CEILING}
assert not over, "core questions above grade %.1f (grade, stem, answers): %s" % (CEILING, over)
worst = max(grades, key=lambda i: grades[i][0])
print("reading level: ok; %d core questions, highest grade %.1f (%s), median %.1f" % (
    len(core), grades[worst][0], worst, statistics.median(g[0] for g in grades.values())))

// node --test scripts/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stage, computedValues, STAGES, REASONS, TYPES, CONVENTION } from "../../site/js/stage.js";

const AS_OF = "2026-11";
const base = { "mcde-c01": "1972-03", "mcde-c07": 0, "mcde-c08": 0, "mcde-c09": 0 };
const run = (extra) => stage({ ...base, ...extra }, AS_OF);
const bleeding = (c04, c05) => run({ "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": c04, "mcde-c05": c05 });
const stopped = (lmp, why = [1]) => run({ "mcde-c02": 0, "mcde-c03": lmp, "mcde-c06": why });
const codes = (r) => r.reasons.map((x) => x.code);
const read = (id) => JSON.parse(readFileSync(new URL(`../../elements/${id}.json`, import.meta.url), "utf8"));

test("reproductive: regular bleeding, no 7-day change, no 60-day gap", () => {
  const r = bleeding(0, 0);
  assert.equal(r.stage.code, 1);
  assert.equal(r.type.code, 5);
});

test("early transition (-2): 7-day change, no 60-day gap", () => {
  assert.equal(bleeding(1, 0).stage.code, 2);
});

test("late transition (-1): 60 days or more without a period", () => {
  assert.equal(bleeding(0, 1).stage.code, 3);
  assert.equal(bleeding(1, 1).stage.code, 3);
  assert.equal(bleeding(99, 1).stage.code, 3);
});

test("+1b: 12 to 23 months since the final period", () => {
  const r = stopped("2025-11");
  assert.equal(r.stage.code, 4);
  assert.equal(r.type.code, 1);
  assert.equal(r.yearsSinceMenopause, 1);
  assert.equal(r.ageAtMenopause, 53);
  assert.equal(stopped("2024-12").stage.code, 4);
});

test("+1b allows one month of calendar slack", () => {
  assert.equal(stopped("2025-12").stage.code, 4);
});

test("+1c: 2 to 5 years since the final period", () => {
  assert.equal(stopped("2024-11").stage.code, 5);
  assert.equal(stopped("2021-12").stage.code, 5);
});

test("+1c or +2: 5 to 8 years since the final period", () => {
  assert.equal(stopped("2021-11").stage.code, 6);
  assert.equal(stopped("2018-12").stage.code, 6);
});

test("+2: 8 or more years since the final period", () => {
  const r = stopped("2018-11");
  assert.equal(r.stage.code, 7);
  assert.equal(r.yearsSinceMenopause, 8);
});

test("postmenopause with no last period date: asks the age at the last period", () => {
  const r = run({ "mcde-c02": 0, "mcde-c06": [1] });
  assert.equal(r.stage.code, 8);
  assert.deepEqual(r.missing, ["mcde-c22"]);
});

test("both ovaries removed: surgical postmenopause with age and years", () => {
  const r = run({ "mcde-c02": 0, "mcde-c03": "2020-05", "mcde-c08": 2, "mcde-c08a": 48 });
  assert.equal(r.stage.code, 9);
  assert.equal(r.type.code, 2);
  assert.equal(r.ageAtMenopause, 48);
  assert.equal(r.yearsSinceMenopause, 6);
  assert.deepEqual(r.missing, []);
});

test("both ovaries removed, named only in c06", () => {
  const r = run({ "mcde-c02": 0, "mcde-c06": [3] });
  assert.equal(r.stage.code, 9);
  assert.deepEqual(r.missing, ["mcde-c08a", "mcde-c22"]);
});

test("one ovary removed does not change staging", () => {
  assert.equal(run({ "mcde-c08": 1, "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0 }).stage.code, 1);
});

const cannot = [
  ["uterus removed, ovaries kept (c07)", { "mcde-c07": 1, "mcde-c02": 0, "mcde-c03": "2015-01" }, 1],
  ["uterus removed, named in c06", { "mcde-c02": 0, "mcde-c03": "2015-01", "mcde-c06": [2] }, 1],
  ["endometrial ablation", { "mcde-c02": 0, "mcde-c03": "2022-01", "mcde-c06": [4] }, 2],
  ["hormonal birth control or hormonal IUD", { "mcde-c02": 0, "mcde-c03": "2023-01", "mcde-c06": [7] }, 3],
  ["menopausal hormone therapy now (c09)", { "mcde-c09": 2, "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0 }, 4],
  ["menopausal hormone therapy, named in c06", { "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 1, "mcde-c05": 0, "mcde-c06": [8] }, 4],
  ["medicines that stop periods", { "mcde-c02": 1, "mcde-c03": "2026-08", "mcde-c04": 0, "mcde-c05": 1, "mcde-c06": [6] }, 5],
  ["chemotherapy or radiation", { "mcde-c02": 1, "mcde-c03": "2026-06", "mcde-c04": 1, "mcde-c05": 1, "mcde-c06": [5] }, 6],
  ["pregnancy or breastfeeding", { "mcde-c02": 0, "mcde-c03": "2025-09", "mcde-c06": [9] }, 7],
  ["answers disagree: no period in 12 months, last period 3 months ago", { "mcde-c02": 0, "mcde-c03": "2026-08", "mcde-c06": [1] }, 8],
  ["answers disagree: period in 12 months, last period 2 years ago", { "mcde-c02": 1, "mcde-c03": "2024-10", "mcde-c04": 0, "mcde-c05": 0 }, 8],
];
for (const [name, answers, reason] of cannot) {
  test("cannot be determined from bleeding: " + name, () => {
    const r = run(answers);
    assert.equal(r.stage.code, 10);
    assert.deepEqual(codes(r), [reason]);
    assert.equal(r.stage.label, "Cannot be determined from bleeding");
  });
}

test("several reasons are all returned, in order", () => {
  const r = run({ "mcde-c07": 1, "mcde-c09": 1, "mcde-c02": 0, "mcde-c03": "2016-01", "mcde-c06": [2, 7] });
  assert.deepEqual(codes(r), [1, 3, 4]);
  assert.equal(r.type.code, 4);
});

test("periods stopped after chemotherapy, under 2 years: may be temporary, no age at menopause", () => {
  const r = run({ "mcde-c02": 0, "mcde-c03": "2025-03", "mcde-c06": [5] });
  assert.equal(r.stage.code, 10);
  assert.equal(r.type.code, 3);
  assert.equal(r.ageAtMenopause, null);
  assert.equal(r.yearsSinceMenopause, null);
});

test("c06 is ignored when it was not asked (regular bleeding)", () => {
  const r = run({ "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0, "mcde-c06": [7] });
  assert.equal(r.stage.code, 1);
});

test("not enough answers", () => {
  assert.equal(run({}).stage.code, 11);
  assert.deepEqual(run({}).missing, ["mcde-c02"]);
  assert.equal(run({ "mcde-c02": 99 }).stage.code, 11);
  const r = bleeding(99, 0);
  assert.equal(r.stage.code, 11);
  assert.deepEqual(r.missing, ["mcde-c04"]);
  assert.deepEqual(bleeding(undefined, undefined).missing, ["mcde-c05", "mcde-c04"]);
});

test("notes for menopause before 40 and at 40 to 44", () => {
  assert.deepEqual(run({ "mcde-c01": "1990-01", "mcde-c02": 0, "mcde-c08": 2, "mcde-c08a": 34 }).notes, ["Menopause before age 40."]);
  assert.deepEqual(run({ "mcde-c01": "1982-01", "mcde-c02": 0, "mcde-c03": "2024-06", "mcde-c06": [1] }).notes, ["Menopause at age 40 to 44."]);
  assert.deepEqual(stopped("2024-06").notes, []);
});

test("asOf is required", () => {
  assert.throws(() => stage({}, "2026"), /asOf/);
});

test("codes and labels match elements k01, k01a, k02 and k07", () => {
  const map = (id) => Object.fromEntries(read(id).answers.map((x) => [x.value, x.label]));
  const same = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [+k, v]));
  assert.deepEqual(map("mcde-k01"), same(STAGES));
  assert.deepEqual(map("mcde-k01a"), same(REASONS));
  assert.deepEqual(map("mcde-k02"), same(TYPES));
  assert.deepEqual(map("mcde-k07"), same(CONVENTION));
});

test("computedValues gives each computed element's value", () => {
  const r = stopped("2018-11");
  assert.deepEqual(computedValues(r), { "mcde-k01": 7, "mcde-k01a": [], "mcde-k02": 1, "mcde-k03": 46, "mcde-k04": 8,
    "mcde-k07": null });
});

// Hard cases from the blind review by a cohort epidemiologist: order of events, therapy and suppression.
// Each test names the expected stage, type, age at menopause and reason.
const older = { ...base, "mcde-c01": "1950-01" }; // 76 in 2026-11
const runOld = (extra) => stage({ ...older, ...extra }, AS_OF);
const result = (r) => [r.stage.code, r.type.code, r.ageAtMenopause, codes(r)];

test("finding 1: natural final period at 51, both ovaries removed at 65: natural, +2, age 51", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2001-06", "mcde-c06": [1, 3], "mcde-c08": 2, "mcde-c08a": 65 });
  assert.deepEqual(result(r), [7, 1, 51, []]);
  assert.equal(r.yearsSinceMenopause, 25);
  assert.deepEqual(r.notes, ["Both ovaries removed at age 65, after the final period."]);
});

test("finding 1: ovaries removed less than 12 months after the last period: surgical at the surgery age", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2001-06", "mcde-c06": [1], "mcde-c08": 2, "mcde-c08a": 51 });
  assert.deepEqual(result(r), [9, 2, 51, []]);
  // Whole-year ages: surgery at 52 could be 7 months after a period at 51 years 5 months, so it is still surgical.
  assert.equal(runOld({ "mcde-c02": 0, "mcde-c03": "2001-06", "mcde-c06": [1], "mcde-c08": 2, "mcde-c08a": 52 }).type.code, 2);
  assert.equal(runOld({ "mcde-c02": 0, "mcde-c03": "2001-06", "mcde-c06": [1], "mcde-c08": 2, "mcde-c08a": 53 }).type.code, 1);
});

test("finding 1: ovaries removed at 50, 5 years after a hysterectomy ended periods: surgical at 50", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "1995-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 45,
    "mcde-c08": 2, "mcde-c08a": 50 });
  assert.deepEqual(result(r), [9, 2, 50, []]);
});

test("finding 2: hysterectomy at 62 after a natural final period at 50: natural, +2, age 50", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1, 2], "mcde-c07": 1, "mcde-c07a": 62 });
  assert.deepEqual(result(r), [7, 1, 50, []]);
  assert.deepEqual(r.notes, ["Uterus removed at age 62, after the final period."]);
  // A single-reason survey answer of "hysterectomy" is overruled by the dates.
  assert.deepEqual(result(runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 62 })),
    [7, 1, 50, []]);
});

test("finding 2: hysterectomy ended periods, ovaries kept: no STRAW+10 stage, postmenopausal by the age convention", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "1995-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 45 });
  assert.deepEqual(result(r), [10, 4, null, [1]]);
  assert.equal(r.convention.code, 1);
  const young = run({ "mcde-c02": 0, "mcde-c03": "2015-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 43 });
  assert.deepEqual(result(young), [10, 4, null, [1]]);
  assert.equal(young.convention.code, 0); // 54, not smoking
  const smoker = run({ "mcde-c02": 0, "mcde-c03": "2015-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 43, "mcde-s66": 1 });
  assert.equal(smoker.convention.code, 1); // 54, smoking now
  assert.equal(stopped("2018-11").convention, null, "a STRAW+10 stage needs no convention");
});

test("finding 3: final period at 50, hormone therapy started at 55: natural, +2, age 50", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1], "mcde-c09": 2, "mcde-c20": 55 });
  assert.deepEqual(result(r), [7, 1, 50, []]);
  assert.deepEqual(r.notes, ["Hormone therapy started at age 55, after the final period."]);
  // Past use started after the final period: the same.
  assert.deepEqual(result(runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1], "mcde-c09": 5, "mcde-c20": 55 })),
    [7, 1, 50, []]);
});

test("finding 3: hormone therapy started before the periods stopped hides the final period", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1], "mcde-c09": 5, "mcde-c20": 49 });
  assert.deepEqual(result(r), [10, 4, null, [4]]);
  const unknown = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1], "mcde-c09": 5 });
  assert.deepEqual(result(unknown), [10, 4, null, [4]]);
  assert.deepEqual(unknown.missing, ["mcde-c20"]);
  // Past use while still bleeding: the bleeding is read, since no hormones are taken now.
  assert.equal(run({ "mcde-c09": 5, "mcde-c20": 45, "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 1, "mcde-c05": 0 }).stage.code, 2);
});

test("finding 4: 51 and on the pill with regular withdrawal bleeds: not reproductive, cannot be determined", () => {
  const r = run({ "mcde-c01": "1975-03", "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0, "mcde-c21": 1 });
  assert.deepEqual(result(r), [10, 4, null, [3]]);
  // A hormonal IUD with no bleeding for a year is not a final period either.
  assert.deepEqual(result(run({ "mcde-c02": 0, "mcde-c03": "2025-06", "mcde-c06": [1], "mcde-c21": 1 })), [10, 4, null, [3]]);
});

test("finding 5: a GnRH agonist at 32 is suppression, not menopause at 31", () => {
  const r = run({ "mcde-c01": "1994-01", "mcde-c02": 0, "mcde-c03": "2025-09", "mcde-c06": [6] });
  assert.deepEqual(result(r), [10, 4, null, [5]]);
  assert.ok(!r.notes.includes("Menopause before age 40."));
});

test("finding 5: periods stopped after chemotherapy at 37, 17 months ago: may be temporary, no age at menopause", () => {
  const r = run({ "mcde-c01": "1988-01", "mcde-c02": 0, "mcde-c03": "2025-06", "mcde-c06": [5], "mcde-s66": 3 });
  assert.deepEqual(result(r), [10, 3, null, [6]]);
  assert.deepEqual(r.notes, ["Periods stopped after treatment. This can be temporary, so it is not yet counted as menopause."]);
});

test("finding 9: branching never skips the final-period questions, whatever the ovary answer", () => {
  const show = (id) => read(id).show_if;
  assert.equal(show("mcde-c02"), undefined);
  assert.equal(show("mcde-c03"), undefined);
  for (const id of ["mcde-c04", "mcde-c05", "mcde-s16", "mcde-s17"]) assert.deepEqual(show(id), { q: "mcde-c02", op: "=", value: 1 });
  assert.deepEqual(show("mcde-c07a"), { q: "mcde-c07", op: "=", value: 1 });
  assert.deepEqual(show("mcde-c08a"), { q: "mcde-c08", op: "=", value: 2 });
  assert.deepEqual(show("mcde-c20").any.map((c) => c.value), [1, 2, 3, 4, 5]);
  assert.equal(show("mcde-c21"), undefined);
});

// Hard cases from the second blind review by a cohort epidemiologist. Each names stage, type, age and reasons.
test("round 2, finding 1: no last-period month, last period at 51, both ovaries removed at 65: natural, +2, age 51", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c22": 51, "mcde-c06": [1, 3], "mcde-c08": 2, "mcde-c08a": 65 });
  assert.deepEqual(result(r), [7, 1, 51, []]);
  assert.equal(r.yearsSinceMenopause, 25);
  assert.deepEqual(r.notes, ["Both ovaries removed at age 65, after the final period."]);
  // Whole-year ages: removal at 52 could be within 12 months of a period late in the 51st year, so it is surgical.
  assert.deepEqual(result(runOld({ "mcde-c02": 0, "mcde-c22": 51, "mcde-c06": [1, 3], "mcde-c08": 2, "mcde-c08a": 52 })),
    [9, 2, 52, []]);
  assert.deepEqual(result(runOld({ "mcde-c02": 0, "mcde-c22": 51, "mcde-c06": [1, 3], "mcde-c08": 2, "mcde-c08a": 53 })),
    [7, 1, 51, []]);
  // With neither c03 nor c22 the order cannot be checked: surgical, and the age at the last period is asked for.
  const blank = runOld({ "mcde-c02": 0, "mcde-c06": [1, 3], "mcde-c08": 2, "mcde-c08a": 65 });
  assert.deepEqual(result(blank), [9, 2, 65, []]);
  assert.deepEqual(blank.missing, ["mcde-c22"]);
  // c22 is ignored when the month is given.
  assert.deepEqual(result(runOld({ "mcde-c02": 0, "mcde-c03": "2001-06", "mcde-c22": 30, "mcde-c06": [1] })), [7, 1, 51, []]);
});

test("round 2, finding 1: hysterectomy at 40, both ovaries removed at 62: postmenopause after removal, type and age not known", () => {
  const hyst = { "mcde-c02": 0, "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 40, "mcde-c08": 2, "mcde-c08a": 62 };
  const r = runOld({ ...hyst, "mcde-c22": 40 });
  assert.deepEqual(result(r), [9, 4, null, []]);
  assert.equal(r.yearsSinceMenopause, null);
  // No period follows a hysterectomy, so its age stands in for a blank c22.
  assert.deepEqual(result(runOld(hyst)), [9, 4, null, []]);
  // Removal at 50, before the convention age: the ovaries may still have worked, so surgical at 50.
  assert.deepEqual(result(runOld({ ...hyst, "mcde-c08a": 50 })), [9, 2, 50, []]);
  // 54 is the convention age for a current smoker.
  assert.equal(runOld({ ...hyst, "mcde-c08a": 55, "mcde-s66": 1 }).type.code, 4);
  assert.equal(runOld({ ...hyst, "mcde-c08a": 55, "mcde-s66": 3 }).type.code, 2);
});

test("round 2, finding 2: 28 with a 60-day gap and cause Other: not staged, periods changed before 40", () => {
  const r = run({ "mcde-c01": "1998-05", "mcde-c02": 1, "mcde-c03": "2026-09", "mcde-c04": 0, "mcde-c05": 1, "mcde-c06": [10] });
  assert.deepEqual(result(r), [10, 4, null, [10]]);
  assert.equal(r.convention.code, 0);
  assert.deepEqual(result(run({ "mcde-c01": "1998-05", "mcde-c02": 1, "mcde-c03": "2026-09", "mcde-c04": 1, "mcde-c05": 0,
    "mcde-c06": [99] })), [10, 4, null, [10]]);
  // Regular cycles before 40 are still reproductive.
  assert.equal(run({ "mcde-c01": "1998-05", "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0 }).stage.code, 1);
  // At 40 the transition is staged.
  assert.equal(run({ "mcde-c01": "1986-05", "mcde-c02": 1, "mcde-c03": "2026-09", "mcde-c04": 0, "mcde-c05": 1 }).stage.code, 3);
});

test("round 2, finding 2: 36 with 2 years without periods: possible primary ovarian insufficiency, not staged", () => {
  // Natural menopause given as the cause: no STRAW+10 stage, but the type and age stay, so premature menopause shows.
  const r = run({ "mcde-c01": "1990-05", "mcde-c02": 0, "mcde-c03": "2024-11", "mcde-c06": [1] });
  assert.deepEqual(result(r), [10, 1, 34, [10]]);
  assert.equal(r.yearsSinceMenopause, 2);
  assert.ok(r.notes.includes("Periods stopped before age 40: possible primary ovarian insufficiency, which STRAW+10 does not stage."));
  assert.ok(r.notes.includes("Menopause before age 40."));
  // The same from the age at the last period.
  assert.deepEqual(result(run({ "mcde-c01": "1990-05", "mcde-c02": 0, "mcde-c22": 34, "mcde-c06": [1] })), [10, 1, 34, [10]]);
  // No cause named: it may be another amenorrhea, so no type or age.
  assert.deepEqual(result(run({ "mcde-c01": "1990-05", "mcde-c02": 0, "mcde-c03": "2024-11", "mcde-c06": [99],
    "mcde-c07": 0, "mcde-c08": 0, "mcde-c09": 0 })), [10, 4, null, [10]]);
  // Natural at 38, both ovaries removed at 50: the ovaries came out after the periods ended, so not surgical.
  assert.deepEqual(result(run({ "mcde-c01": "1960-05", "mcde-c02": 0, "mcde-c22": 38, "mcde-c06": [1], "mcde-c08": 2,
    "mcde-c08a": 50 })), [10, 1, 38, [10]]);
  // Removal of both ovaries before 40 is still surgical menopause.
  assert.deepEqual(result(run({ "mcde-c01": "1990-05", "mcde-c02": 0, "mcde-c08": 2, "mcde-c08a": 34 })), [9, 2, 34, []]);
});

test("round 2, finding 3: 54, 3 years without periods, cause Other or Don't know, no surgery or hormones: +1c, type not known", () => {
  for (const why of [[10], [99]]) {
    const r = run({ "mcde-c02": 0, "mcde-c03": "2023-11", "mcde-c06": why });
    assert.deepEqual(result(r), [5, 4, 51, []]);
    assert.equal(r.yearsSinceMenopause, 3);
    assert.equal(r.convention, null);
    assert.deepEqual(r.notes, ["No cause was named for the end of periods, so the type is not known."]);
  }
  // Hormone questions not answered: something that hides bleeding may be missed, so not staged; the convention applies.
  const unasked = stage({ "mcde-c01": "1972-03", "mcde-c02": 0, "mcde-c03": "2023-11", "mcde-c06": [10] }, AS_OF);
  assert.deepEqual(result(unasked), [10, 4, null, [9]]);
  assert.equal(unasked.convention.code, 0);
  // No cause given at all stays "not enough answers", with the convention.
  const blank = run({ "mcde-c02": 0, "mcde-c03": "2023-11" });
  assert.deepEqual(result(blank), [11, 4, null, []]);
  assert.deepEqual(blank.missing, ["mcde-c06"]);
  assert.equal(blank.convention.code, 0);
  // Natural with another reason also ticked is still natural.
  assert.equal(run({ "mcde-c02": 0, "mcde-c03": "2018-11", "mcde-c06": [1, 10] }).type.code, 1);
});

test("round 2, finding 4: estrogen in the vagina only does not hide bleeding", () => {
  const r = run({ "mcde-c09": 1, "mcde-c10": [4], "mcde-c20": 47, "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 1, "mcde-c05": 0 });
  assert.deepEqual(result(r), [2, 5, null, []]);
  assert.deepEqual(r.notes, ["Hormone therapy in the vagina only is read as low-dose, which does not change bleeding."]);
  const stoppedVaginal = run({ "mcde-c09": 1, "mcde-c10": [4], "mcde-c20": 50, "mcde-c02": 0, "mcde-c03": "2023-11", "mcde-c06": [1] });
  assert.deepEqual(result(stoppedVaginal), [5, 1, 51, []]);
  // Any other route, alone or with the vagina, still hides bleeding.
  assert.deepEqual(result(run({ "mcde-c09": 1, "mcde-c10": [2, 4], "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 1,
    "mcde-c05": 0 })), [10, 4, null, [4]]);
});

test("round 2, finding 4: past hormone therapy begun before the final period: not staged, age convention applies", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [1], "mcde-c09": 5, "mcde-c20": 49 });
  assert.deepEqual(result(r), [10, 4, null, [4]]);
  assert.equal(r.convention.code, 1);
  const young = run({ "mcde-c02": 0, "mcde-c03": "2024-06", "mcde-c06": [1], "mcde-c09": 5, "mcde-c20": 50 });
  assert.deepEqual(result(young), [10, 4, null, [4]]);
  assert.equal(young.convention.code, 0);
  // Bleeding on hormone therapy now: not staged, convention applies too.
  const bleedingOnHt = run({ "mcde-c09": 2, "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": 0, "mcde-c05": 0 });
  assert.deepEqual(result(bleedingOnHt), [10, 4, null, [4]]);
  assert.equal(bleedingOnHt.convention.code, 0);
});

test("round 2, finding 5: chemotherapy at 38, no periods at 48: menopause after treatment by convention, age 38", () => {
  const r = run({ "mcde-c01": "1978-05", "mcde-c02": 0, "mcde-c03": "2016-05", "mcde-c06": [5] });
  assert.deepEqual(result(r), [10, 6, 38, [6]]);
  assert.equal(r.yearsSinceMenopause, 10);
  assert.ok(r.notes.includes("Menopause before age 40."));
  // 23 months: not yet. 24 months: counted.
  assert.equal(run({ "mcde-c01": "1978-05", "mcde-c02": 0, "mcde-c03": "2024-12", "mcde-c06": [5] }).type.code, 3);
  assert.equal(run({ "mcde-c01": "1978-05", "mcde-c02": 0, "mcde-c03": "2024-11", "mcde-c06": [5] }).type.code, 6);
  // From the age at the last period.
  assert.deepEqual(result(run({ "mcde-c01": "1978-05", "mcde-c02": 0, "mcde-c22": 38, "mcde-c06": [5] })), [10, 6, 38, [6]]);
  // With medicines that stop periods also named, they may still be taken: not counted.
  assert.equal(run({ "mcde-c01": "1978-05", "mcde-c02": 0, "mcde-c03": "2016-05", "mcde-c06": [5, 6] }).type.code, 3);
});

test("round 2, finding 6: years since the final period agree with the stage at month resolution", () => {
  const at = (lmp) => { const r = stopped(lmp); return [r.stage.code, r.yearsSinceMenopause]; };
  assert.deepEqual(at("2025-12"), [4, 1]); // 11 calendar months: 12 by day
  assert.deepEqual(at("2025-11"), [4, 1]); // 12
  assert.deepEqual(at("2024-12"), [4, 1]); // 23
  assert.deepEqual(at("2024-11"), [5, 2]); // 24
  assert.deepEqual(at("2021-12"), [5, 4]); // 59
  assert.deepEqual(at("2021-11"), [6, 5]); // 60
  assert.deepEqual(at("2018-12"), [6, 7]); // 95
  assert.deepEqual(at("2018-11"), [7, 8]); // 96
  assert.deepEqual(result(stopped("2026-01")), [10, 4, null, [8]]); // 10: answers disagree
});

test("round 2, finding 7: the FSH value (s71) does not change the stage", () => {
  const hyst = { "mcde-c07": 1, "mcde-c07a": 45, "mcde-c02": 0, "mcde-c03": "2017-01", "mcde-c06": [2] };
  assert.deepEqual(run({ ...hyst, "mcde-s71": 80 }), run(hyst));
});

test("round 2, finding 8: the age convention says when smoking was not recorded", () => {
  const hyst = { "mcde-c07": 1, "mcde-c07a": 43, "mcde-c02": 0, "mcde-c03": "2015-06", "mcde-c06": [2] };
  const note = "Smoking was not recorded, so the age convention used 56.";
  assert.ok(run(hyst).notes.includes(note));
  assert.ok(!run({ ...hyst, "mcde-s66": 3 }).notes.includes(note));
  assert.ok(!run({ ...hyst, "mcde-s65": 0 }).notes.includes(note));
  assert.ok(run({ ...hyst, "mcde-s66": 99 }).notes.includes(note));
  assert.equal(run({ ...hyst, "mcde-s66": 2 }).convention.code, 1);
});

test("c22 is shown only with no period in 12 months and no month for the last one", () => {
  assert.deepEqual(read("mcde-c22").show_if, { all: [{ q: "mcde-c02", op: "=", value: 0 }, { q: "mcde-c03", op: "unanswered" }] });
});

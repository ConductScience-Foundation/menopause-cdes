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

test("postmenopause with no last period date", () => {
  const r = run({ "mcde-c02": 0, "mcde-c06": [1] });
  assert.equal(r.stage.code, 8);
  assert.deepEqual(r.missing, ["mcde-c03"]);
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
  assert.deepEqual(r.missing, ["mcde-c08a"]);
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

test("periods stopped after chemotherapy: treatment type, no age at menopause", () => {
  const r = run({ "mcde-c02": 0, "mcde-c03": "2020-03", "mcde-c06": [5] });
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
  assert.deepEqual(run({ "mcde-c01": "1990-01", "mcde-c02": 0, "mcde-c03": "2024-06", "mcde-c06": [1] }).notes, ["Menopause before age 40."]);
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

test("finding 1: ovaries removed after a hysterectomy ended periods: surgical", () => {
  const r = runOld({ "mcde-c02": 0, "mcde-c03": "1995-06", "mcde-c06": [2], "mcde-c07": 1, "mcde-c07a": 45,
    "mcde-c08": 2, "mcde-c08a": 60 });
  assert.deepEqual(result(r), [9, 2, 60, []]);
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

test("finding 5: periods stopped after chemotherapy at 38: may be temporary, no age at menopause", () => {
  const r = run({ "mcde-c01": "1988-01", "mcde-c02": 0, "mcde-c03": "2025-06", "mcde-c06": [5] });
  assert.deepEqual(result(r), [10, 3, null, [6]]);
  assert.deepEqual(r.notes, ["Periods stopped after treatment. This can be temporary, so it is not counted as menopause."]);
});

test("finding 6: 'Other' or 'Don't know' as the reason is not natural", () => {
  const other = run({ "mcde-c02": 0, "mcde-c03": "2018-11", "mcde-c06": [10] });
  assert.deepEqual(result(other), [10, 4, null, [9]]);
  assert.equal(other.convention.code, 0);
  const unsure = runOld({ "mcde-c02": 0, "mcde-c03": "2000-06", "mcde-c06": [99] });
  assert.deepEqual(result(unsure), [10, 4, null, [9]]);
  assert.equal(unsure.convention.code, 1);
  const unanswered = run({ "mcde-c02": 0, "mcde-c03": "2018-11" });
  assert.deepEqual(result(unanswered), [11, 4, null, []]);
  assert.deepEqual(unanswered.missing, ["mcde-c06"]);
  // Natural with another reason also ticked is still natural.
  assert.equal(run({ "mcde-c02": 0, "mcde-c03": "2018-11", "mcde-c06": [1, 10] }).type.code, 1);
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

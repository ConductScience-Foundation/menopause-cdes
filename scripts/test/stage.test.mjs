// node --test scripts/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stage, STAGES, REASONS, TYPES } from "../../site/js/stage.js";

const AS_OF = "2026-11";
const base = { "mcde-c01": "1972-03", "mcde-c07": 0, "mcde-c08": 0, "mcde-c09": 0 };
const run = (extra) => stage({ ...base, ...extra }, AS_OF);
const bleeding = (c04, c05) => run({ "mcde-c02": 1, "mcde-c03": "2026-10", "mcde-c04": c04, "mcde-c05": c05 });
const stopped = (lmp, why = [1]) => run({ "mcde-c02": 0, "mcde-c03": lmp, "mcde-c06": why });
const codes = (r) => r.reasons.map((x) => x.code);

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

test("periods stopped after chemotherapy: medical type with age at final period", () => {
  const r = run({ "mcde-c02": 0, "mcde-c03": "2020-03", "mcde-c06": [5] });
  assert.equal(r.stage.code, 10);
  assert.equal(r.type.code, 3);
  assert.equal(r.ageAtMenopause, 48);
  assert.equal(r.yearsSinceMenopause, 6);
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

test("codes and labels match elements k01, k01a and k02", () => {
  const read = (id) => JSON.parse(readFileSync(new URL(`../../elements/${id}.json`, import.meta.url), "utf8"));
  const map = (id) => Object.fromEntries(read(id).answers.map((x) => [x.value, x.label]));
  assert.deepEqual(map("mcde-k01"), Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [+k, v])));
  assert.deepEqual(map("mcde-k01a"), Object.fromEntries(Object.entries(REASONS).map(([k, v]) => [+k, v])));
  assert.deepEqual(map("mcde-k02"), Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [+k, v])));
});

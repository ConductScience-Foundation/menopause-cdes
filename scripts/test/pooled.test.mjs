// Pooled NHANES file: the calculator bridge on hand-made rows, and the committed harmonized file against the
// element answers, its coverage table and the calculator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computed } from "../pooled/stage_rows.mjs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const row = (extra) => ({ age: 55, "mcde-c22": null, "mcde-c02": null, "mcde-c06": null, "mcde-c07": 0,
  "mcde-c08": 0, "mcde-c08a": null, "mcde-c09": 0, ...extra });

test("natural postmenopause from whole-year ages", () => {
  const k = computed(row({ "mcde-c02": 0, "mcde-c06": "1", "mcde-c22": 51 }));
  assert.equal(k["mcde-k01"], 5); // 4 years: +1c
  assert.equal(k["mcde-k02"], 1);
  assert.equal(k["mcde-k03"], 51);
  assert.equal(k["mcde-k04"], 4);
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c06": "1", "mcde-c22": 54 }))["mcde-k01"], 4); // 1 year: +1b
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c06": "1", "mcde-c22": 45 }))["mcde-k01"], 7); // 10 years: +2
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c06": "1" }))["mcde-k01"], 8); // no age at last period
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c22": 45 }))["mcde-k01"], 11); // no reason given
  // Other, with hysterectomy, ovary and hormone questions answered: staged from bleeding, type undetermined.
  const other = computed(row({ "mcde-c02": 0, "mcde-c06": "10", "mcde-c22": 45 }));
  assert.deepEqual([other["mcde-k01"], other["mcde-k02"], other["mcde-k03"], other["mcde-k07"]], [7, 4, 45, null]);
  // Other, hormone therapy not asked (2013-2014 on): not staged, and the age convention is given.
  const unasked = computed(row({ "mcde-c02": 0, "mcde-c06": "10", "mcde-c09": null, "mcde-c22": 45 }));
  assert.deepEqual([unasked["mcde-k01"], unasked["mcde-k01a"], unasked["mcde-k07"]], [10, "9", 0]);
});

test("order of events: ages at surgery and first hormone therapy reach the calculator", () => {
  const late = computed(row({ age: 70, "mcde-c02": 0, "mcde-c06": "2", "mcde-c07": 1, "mcde-c07a": 62, "mcde-c22": 50 }));
  assert.deepEqual([late["mcde-k01"], late["mcde-k02"], late["mcde-k03"], late["mcde-k07"]], [7, 1, 50, null]);
  const early = computed(row({ age: 70, "mcde-c02": 0, "mcde-c06": "2", "mcde-c07": 1, "mcde-c07a": 45, "mcde-c22": 45 }));
  assert.deepEqual([early["mcde-k01"], early["mcde-k01a"], early["mcde-k07"]], [10, "1", 1]);
  const hrt = computed(row({ age: 70, "mcde-c02": 0, "mcde-c06": "1", "mcde-c09": 5, "mcde-c20": 55, "mcde-c22": 50 }));
  assert.equal(hrt["mcde-k01"], 7);
  assert.equal(computed(row({ age: 45, "mcde-c02": 1, "mcde-c21": 1 }))["mcde-k01a"], "3");
});

test("no period in the past year but last period at the current age: answers disagree", () => {
  const k = computed(row({ "mcde-c02": 0, "mcde-c22": 55 }));
  assert.equal(k["mcde-k01"], 10);
  assert.equal(k["mcde-k01a"], "8");
});

test("surgical, hysterectomy and hormone therapy", () => {
  const s = computed(row({ "mcde-c02": 0, "mcde-c08": 2, "mcde-c08a": 47 }));
  assert.deepEqual([s["mcde-k01"], s["mcde-k02"], s["mcde-k03"], s["mcde-k04"]], [9, 2, 47, 8]);
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c07": 1, "mcde-c22": 44 }))["mcde-k01a"], "1");
  assert.equal(computed(row({ "mcde-c02": 0, "mcde-c06": "1", "mcde-c09": 2, "mcde-c22": 50 }))["mcde-k01a"], "4");
});

test("still bleeding: transition stage needs c04 and c05", () => {
  const k = computed(row({ age: 47, "mcde-c02": 1 }));
  assert.equal(k["mcde-k01"], 11);
  assert.equal(k["mcde-k03"], null);
});

test("harmonized file matches the element answers, coverage and calculator", () => {
  const [head, ...lines] = read("evidence/pooled/core_from_nhanes.csv").trimEnd().split("\n");
  const cols = head.split(",");
  const rows = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
  const elements = Object.fromEntries(JSON.parse(read("site/data/menopause-cdes.json")).elements.map((e) => [e.id, e]));
  const cov = JSON.parse(read("evidence/pooled/coverage.json"));
  const flags = cols.filter((c) => c.endsWith("_q"));
  assert.ok(rows.length > 20000);
  assert.deepEqual([...new Set(rows.map((r) => r.cycle))], cov.cycles);
  assert.equal(new Set(rows.map((r) => r.cycle + "|" + r.SEQN)).size, rows.length, "one row per woman per cycle");
  const bad = [];
  for (const r of rows) {
    if (!(+r.age >= 40) || !(+r.weight_mec > 0)) bad.push(`${r.cycle} ${r.SEQN}: age or weight`);
    for (const f of flags) {
      const id = f.slice(0, -2);
      const v = r[id];
      const q = r[f];
      if (!["same", "recoded", "missing"].includes(q) || (v === "") !== (q === "missing")) bad.push(`${r.SEQN} ${id}: ${v} ${q}`);
      const c = cov.coverage[id]?.[r.cycle];
      if (c?.status === "missing" && v !== "") bad.push(`${r.cycle} ${r.SEQN} ${id}: value where the cycle has none`);
      const answers = elements[id].answers?.map((a) => a.value);
      if (v !== "" && answers && !v.split(";").every((x) => answers.includes(+x))) bad.push(`${r.SEQN} ${id}: ${v} not an answer`);
    }
    const k = computed({ ...r, age: +r.age });
    for (const [id, want] of Object.entries(k)) {
      if (String(want ?? "") !== r[id]) bad.push(`${r.cycle} ${r.SEQN} ${id}: file ${r[id]}, calculator ${want}`);
    }
    if (bad.length > 20) break;
  }
  assert.deepEqual(bad, []);
});

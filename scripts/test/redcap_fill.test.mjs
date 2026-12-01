// scripts/redcap_fill.mjs: computed fields from a REDCap raw-data export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fill } from "../redcap_fill.mjs";
import { parseCSV } from "../../site/check/match.js";

const EXPORT = `record_id,redcap_event_name,mcde_c01_month,mcde_c01_year,mcde_c02,mcde_c03_month,mcde_c03_year,mcde_c06___1,mcde_c06___2,mcde_c07,mcde_c07a,mcde_c08,mcde_c08a,mcde_c22,visit_date
1,baseline_arm_1,6,1960,0,3,2010,1,0,,,,,,2026-11-15
2,baseline_arm_1,6,1960,0,,,0,0,,,2,45,,2026-11-15
3,baseline_arm_1,1,1950,0,1,2005,0,1,1,45,1,,,2026-11-15
4,baseline_arm_1,6,1960,0,,,1,0,0,,0,,50,2026-11-15
`;

test("fills stage, reasons, type, ages and convention for REDCap import", () => {
  const [head, ...rows] = parseCSV(fill(EXPORT, { asOf: "2026-11" }));
  assert.deepEqual(head, ["record_id", "redcap_event_name", "mcde_k01", ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((c) => `mcde_k01a___${c}`),
    "mcde_k02", "mcde_k03", "mcde_k04", "mcde_k07"]);
  const r = Object.fromEntries(rows.map((x) => [x[0], Object.fromEntries(head.map((h, i) => [h, x[i]]))]));
  // Natural final period March 2010 at 49: postmenopause +2, 16 years on.
  assert.deepEqual([r[1].mcde_k01, r[1].mcde_k02, r[1].mcde_k03, r[1].mcde_k04, r[1].mcde_k07], ["7", "1", "49", "16", ""]);
  // Both ovaries removed at 45: surgical.
  assert.deepEqual([r[2].mcde_k01, r[2].mcde_k02, r[2].mcde_k03, r[2].mcde_k04], ["9", "2", "45", "21"]);
  // Hysterectomy at 45, ovaries kept: not staged from bleeding, reason 1, postmenopausal by the age convention.
  assert.deepEqual([r[3].mcde_k01, r[3].mcde_k01a___1, r[3].mcde_k01a___4, r[3].mcde_k02, r[3].mcde_k07], ["10", "1", "0", "4", "1"]);
  // Month of the last period not known, age at it 50 (mcde-c22): natural, +2, 16 years on.
  assert.deepEqual([r[4].mcde_k01, r[4].mcde_k02, r[4].mcde_k03, r[4].mcde_k04], ["7", "1", "50", "16"]);
});

test("the month can come from a date field in each row", () => {
  assert.equal(fill(EXPORT, { dateField: "visit_date" }), fill(EXPORT, { asOf: "2026-11" }));
  assert.throws(() => fill(EXPORT, { dateField: "no_such_field" }), /no no_such_field column/);
  assert.throws(() => fill(EXPORT, {}), /no month/);
});

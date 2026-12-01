// Runs the site's stage calculator (site/js/stage.js) on harmonized NHANES rows.
//
//   node scripts/pooled/stage_rows.mjs < rows.json > computed.json
//
// Input: a JSON array of rows with age, age_at_last_period and element values (numbers, or ';'-joined lists for
// multiple choice). Output: the same number of objects with mcde-k01 to mcde-k04.
//
// NHANES releases age in whole years and age at the last period in whole years, not calendar months. The calculator
// takes months, so each woman is placed on a fixed reference month with her birth and last period at the middle of
// the year of age. Only differences between months matter to the calculator, so the reference month changes nothing.
import { pathToFileURL } from "node:url";
import { stage } from "../../site/js/stage.js";

const AS_OF = "2000-06";
const month = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const index = (ym) => +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1);
const list = (v) => (v === null || v === undefined || v === "" ? undefined : String(v).split(";").map(Number));

export function answers(row) {
  const birth = index(AS_OF) - (row.age * 12 + 6);
  const a = { "mcde-c01": month(birth) };
  for (const id of ["mcde-c02", "mcde-c07", "mcde-c08", "mcde-c08a", "mcde-c09"]) {
    if (row[id] !== null && row[id] !== undefined && row[id] !== "") a[id] = Number(row[id]);
  }
  if (list(row["mcde-c06"])) a["mcde-c06"] = list(row["mcde-c06"]);
  const last = row.age_at_last_period;
  if (last !== null && last !== undefined && last !== "") a["mcde-c03"] = month(birth + Number(last) * 12 + 6);
  return a;
}

export function computed(row) {
  const r = stage(answers(row), AS_OF);
  return {
    "mcde-k01": r.stage.code,
    "mcde-k01a": r.reasons.length ? r.reasons.map((x) => x.code).join(";") : null,
    "mcde-k02": r.type.code,
    "mcde-k03": r.ageAtMenopause,
    "mcde-k04": r.yearsSinceMenopause,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  process.stdout.write(JSON.stringify(JSON.parse(input).map(computed)));
}

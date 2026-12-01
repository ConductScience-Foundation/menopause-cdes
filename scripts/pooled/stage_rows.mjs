// Runs the site's stage calculator (site/js/stage.js) on harmonized NHANES rows.
//
//   node scripts/pooled/stage_rows.mjs < rows.json > computed.json
//
// Input: a JSON array of rows with age, age_at_last_period and element values (numbers, or ';'-joined lists for
// multiple choice). Output: the same number of objects with mcde-k01 to mcde-k04 and mcde-k07.
//
// NHANES releases age in whole years and age at the last period in whole years, not calendar months. The calculator
// takes months, so each woman is placed on a fixed reference month with her birth and last period at the middle of
// the year of age. Only differences between months matter to the calculator, so the reference month changes nothing.
import { pathToFileURL } from "node:url";
import { stage, computedValues } from "../../site/js/stage.js";

const AS_OF = "2000-06";
const month = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const index = (ym) => +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1);
const list = (v) => (v === null || v === undefined || v === "" ? undefined : String(v).split(";").map(Number));

export function answers(row) {
  const birth = index(AS_OF) - (row.age * 12 + 6);
  const a = { "mcde-c01": month(birth) };
  for (const id of ["mcde-c02", "mcde-c07", "mcde-c07a", "mcde-c08", "mcde-c08a", "mcde-c09", "mcde-c20", "mcde-c21"]) {
    if (row[id] !== null && row[id] !== undefined && row[id] !== "") a[id] = Number(row[id]);
  }
  if (list(row["mcde-c06"])) a["mcde-c06"] = list(row["mcde-c06"]);
  const last = row.age_at_last_period;
  if (last !== null && last !== undefined && last !== "") a["mcde-c03"] = month(birth + Number(last) * 12 + 6);
  return a;
}

export function computed(row) {
  const k = computedValues(stage(answers(row), AS_OF));
  return { ...k, "mcde-k01a": k["mcde-k01a"].length ? k["mcde-k01a"].join(";") : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  process.stdout.write(JSON.stringify(JSON.parse(input).map(computed)));
}

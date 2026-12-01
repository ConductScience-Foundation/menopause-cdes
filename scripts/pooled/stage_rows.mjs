// Runs the site's stage calculator (site/js/stage.js) on harmonized NHANES rows.
//
//   node scripts/pooled/stage_rows.mjs < rows.json > computed.json
//
// Input: a JSON array of rows with age and element values (numbers, or ';'-joined lists for multiple choice).
// Output: the same number of objects with mcde-k01 to mcde-k04 and mcde-k07.
//
// NHANES releases age in whole years, not a birth month, so each woman is placed on a fixed reference month with her
// birth at the middle of the year of age; her age then reads back unchanged. The age at the last period goes in as
// mcde-c22, as the calculator asks it when the month is not known.
import { pathToFileURL } from "node:url";
import { stage, computedValues } from "../../site/js/stage.js";

const AS_OF = "2000-06";
const month = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const index = (ym) => +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1);
const list = (v) => (v === null || v === undefined || v === "" ? undefined : String(v).split(";").map(Number));

export function answers(row) {
  const birth = index(AS_OF) - (row.age * 12 + 6);
  const a = { "mcde-c01": month(birth) };
  for (const id of ["mcde-c02", "mcde-c07", "mcde-c07a", "mcde-c08", "mcde-c08a", "mcde-c09", "mcde-c20", "mcde-c21", "mcde-c22"]) {
    if (row[id] !== null && row[id] !== undefined && row[id] !== "") a[id] = Number(row[id]);
  }
  for (const id of ["mcde-c06", "mcde-c10"]) if (list(row[id])) a[id] = list(row[id]);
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

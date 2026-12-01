// Fill the computed menopause fields of a REDCap data export: stage (mcde_k01), reasons (mcde_k01a), type (mcde_k02),
// age at menopause (mcde_k03), years since menopause (mcde_k04) and the age convention (mcde_k07). It runs the site's
// stage calculator, site/js/stage.js, the same code as the calculator page and the pooled NHANES file.
//
//   node scripts/redcap_fill.mjs export.csv --as-of 2026-11 > computed.csv
//   node scripts/redcap_fill.mjs export.csv --date-field visit_date > computed.csv
//
// Input: a REDCap export as "CSV / Microsoft Excel (raw data)" of a project built from
// exports/redcap/menopause-cdes-redcap.csv. --as-of is the month (YYYY-MM) every row's answers describe; --date-field
// names a date field (YYYY-MM-DD) that gives it per row. Output: record_id (and the event and repeat columns when the
// export has them) with the computed fields, ready for REDCap's Data Import Tool.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseCSV, toCSV } from "../site/check/match.js";
import { stage, computedValues, REASONS } from "../site/js/stage.js";

const ELEMENTS = JSON.parse(readFileSync(new URL("../site/data/menopause-cdes.json", import.meta.url), "utf8")).elements;
const KEYS = ["record_id", "redcap_event_name", "redcap_repeat_instrument", "redcap_repeat_instance"];
const v = (id) => id.replace("-", "_");

// One exported row (column -> raw value) to the calculator's answers (element id -> value).
export function answers(row) {
  const a = {};
  for (const e of ELEMENTS) {
    const name = v(e.id);
    if (e.type === "date-month") {
      const y = row[name + "_year"], m = row[name + "_month"];
      if (/^\d{4}$/.test(y ?? "") && /^\d{1,2}$/.test(m ?? "")) a[e.id] = `${y}-${m.padStart(2, "0")}`;
    } else if (e.type === "multiple") {
      const picked = e.answers.filter((x) => row[`${name}___${x.value}`] === "1").map((x) => x.value);
      if (picked.length) a[e.id] = picked;
    } else if (["single", "integer", "decimal"].includes(e.type) && (row[name] ?? "").trim() !== "") {
      a[e.id] = Number(row[name]);
    }
  }
  return a;
}

export function fill(text, { asOf, dateField } = {}) {
  const [head, ...rows] = parseCSV(text);
  if (!head.includes("record_id")) throw new Error("no record_id column: export raw data with field names");
  if (dateField && !head.includes(dateField)) throw new Error(`no ${dateField} column in the export`);
  const keys = KEYS.filter((k) => head.includes(k));
  const reasonCols = Object.keys(REASONS).map((c) => `mcde_k01a___${c}`);
  const out = [[...keys, "mcde_k01", ...reasonCols, "mcde_k02", "mcde_k03", "mcde_k04", "mcde_k07"]];
  for (const cells of rows) {
    const row = Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ""]));
    const month = dateField ? row[dateField].slice(0, 7) : asOf;
    if (!/^\d{4}-\d{2}$/.test(month || "")) throw new Error(`record ${row.record_id}: no month the answers describe`);
    const k = computedValues(stage(answers(row), month));
    out.push([...keys.map((x) => row[x]), k["mcde-k01"], ...Object.keys(REASONS).map((c) => (k["mcde-k01a"].includes(+c) ? 1 : 0)),
      k["mcde-k02"], k["mcde-k03"] ?? "", k["mcde-k04"] ?? "", k["mcde-k07"] ?? ""]);
  }
  return toCSV(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, ...rest] = process.argv.slice(2);
  const opt = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  if (!file || (!opt("--as-of") && !opt("--date-field"))) {
    console.error("usage: node scripts/redcap_fill.mjs export.csv (--as-of YYYY-MM | --date-field FIELD) > computed.csv");
    process.exit(2);
  }
  process.stdout.write(fill(readFileSync(file, "utf8"), { asOf: opt("--as-of"), dateField: opt("--date-field") }));
}

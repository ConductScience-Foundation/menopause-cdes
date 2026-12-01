// Run 4 of the Check a study accuracy test: whole public dbGaP data dictionaries of four cohorts, scored against the
// hand-labelled answer key in scripts/check_study/data/fresh-cohorts-key.json (fixed before any matcher ran on them).
//
//   node scripts/check_study/fresh_cohorts.mjs --as before   score the matcher as it was before run 4's tuning
//   node scripts/check_study/fresh_cohorts.mjs --as after    score the tuned matcher, once
//
// Each run writes its section of scripts/check_study/data/fresh-cohorts-result.json and keeps the other, and writes the
// files and key to site/check/test-sets.json ("run 4"). Prints totals only. Files are downloaded into
// scripts/check_study/cache/ (not committed) and checked against the key's SHA-256. Public metadata only.
//
// Scoring is per cohort, as a researcher would load each file of it: every match shown by default (score at or above
// the threshold; weak matches are counted apart) is a suggestion. A suggestion is right if the key labels the variable
// right for that element, related if labelled related, and wrong otherwise. An element counts as found in a cohort if
// the key has a right variable for it there and at least one of them is suggested for it. The six supplemental
// elements moving into the core are scored as core. Variables of the cohort in the shipped knowledge (from the
// crosswalk's reviewed concepts) are taken out of the knowledge while that cohort is scored.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { MATCHER_VERSION, readDictionary, buildIndex, checkStudy } from "../../site/check/match.js";
import { shippedExemplars } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = path.join(ROOT, "scripts/check_study/cache");
const KEY = "scripts/check_study/data/fresh-cohorts-key.json";
const OUT = "scripts/check_study/data/fresh-cohorts-result.json";
const SETS = "site/check/test-sets.json";
export const PROMOTED = ["mcde-s16", "mcde-s17", "mcde-s48", "mcde-s49", "mcde-s50", "mcde-s130"];
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const round = (x) => Math.round(x * 10000) / 10000;

async function file(study, f) {
  const p = path.join(CACHE, study, f.file);
  if (!fs.existsSync(p)) {
    const r = await fetch(f.url, { headers: { "User-Agent": "menopause-cdes" } });
    if (!r.ok) throw new Error(`${r.status} for ${f.url}`);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.from(await r.arrayBuffer()));
  }
  const raw = fs.readFileSync(p);
  if (crypto.createHash("sha256").update(raw).digest("hex") !== f.sha256) throw new Error("SHA-256 differs from the key: " + p);
  return raw.toString("utf8");
}

export async function score() {
  const key = JSON.parse(read(KEY));
  const elements = JSON.parse(read("site/data/menopause-cdes.json")).elements
    .map((e) => (PROMOTED.includes(e.id) ? { ...e, tier: "core" } : e));
  const params = JSON.parse(read("site/check/knowledge.json")).params;
  const exemplars = shippedExemplars();
  const cohorts = [];
  for (const c of key.cohorts) {
    const fam = c.study.split(".")[0];
    const own = exemplars.filter((x) => x[3]?.every((g) => g === fam));
    const index = buildIndex({ params, exemplars: exemplars.filter((x) => !own.includes(x)) }, elements);
    const label = new Map(c.labels.map(([ds, name, el, verdict]) => [ds + "|" + name + "|" + el, verdict]));
    const verdictOf = (ds, name, el) => label.get(ds + "|" + name + "|" + el) || label.get("*|" + name + "|" + el) || "wrong";
    const shown = [], weak = [], rightVars = new Map();
    let variables = 0;
    for (const f of c.files) {
      const text = await file(c.study, f);
      const ds = /<data_table id="(pht\d+)/.exec(text)[1];
      const vars = readDictionary(text).variables;
      variables += vars.length;
      for (const v of vars) for (const e of elements) if (verdictOf(ds, v.name, e.id) === "right")
        (rightVars.get(e.id) || rightVars.set(e.id, []).get(e.id)).push(ds + "|" + v.name);
      const res = checkStudy(index, vars);
      const row = (m) => ({ dataset: ds, variable: m.variable.name, label: m.variable.label, element: m.element.id,
        confidence: m.confidence, verdict: verdictOf(ds, m.variable.name, m.element.id) });
      shown.push(...res.matches.map(row));
      weak.push(...res.weak.map(row));
    }
    const tally = (list) => ({ suggestions: list.length, right: list.filter((m) => m.verdict === "right").length,
      related: list.filter((m) => m.verdict === "related").length, wrong: list.filter((m) => m.verdict === "wrong").length });
    const t = tally(shown);
    const withKey = [...rightVars.keys()].sort();
    const found = withKey.filter((el) => shown.some((m) => m.element === el && m.verdict === "right"));
    cohorts.push({ id: c.id, name: c.name, study: c.study, files: c.files.length, variables, knowledge_left_out: own.length,
      elements_in_key: withKey.length, elements_found: found.length, missed: withKey.filter((el) => !found.includes(el)),
      ...t, precision: round(t.right / (t.suggestions || 1)), wrong_rate: round(t.wrong / (t.suggestions || 1)),
      weak: tally(weak), suggested: shown, weak_suggested: weak });
  }
  const sum = (k) => cohorts.reduce((n, c) => n + c[k], 0);
  const total = { files: sum("files"), variables: sum("variables"), elements_in_key: sum("elements_in_key"),
    elements_found: sum("elements_found"), suggestions: sum("suggestions"), right: sum("right"), related: sum("related"),
    wrong: sum("wrong") };
  Object.assign(total, { recall: round(total.elements_found / (total.elements_in_key || 1)),
    precision: round(total.right / (total.suggestions || 1)), wrong_rate: round(total.wrong / (total.suggestions || 1)) });
  return { key, result: { matcher: MATCHER_VERSION, total, cohorts } };
}

// The run 4 entry of test-sets.json: every file and every right label, by cohort.
function testSet(key) {
  return {
    history_runs: [4],
    rule: key.rule,
    fixed: key.about,
    overlap: key.overlap,
    reproduce: "node scripts/check_study/fresh_cohorts.mjs",
    cohorts: key.cohorts.map((c) => ({ study: c.study, name: c.name, selection: c.selection,
      dictionaries: c.files.map(({ file, url, variables }) => ({ file, url, variables })),
      answer_key: c.labels.map(([dataset, variable, element, verdict, note]) => ({ dataset, variable, element, verdict, note })) })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const as = process.argv[process.argv.indexOf("--as") + 1];
  if (!["before", "after"].includes(as)) { console.error("usage: fresh_cohorts.mjs --as before|after"); process.exit(2); }
  const { key, result } = await score();
  const prev = fs.existsSync(path.join(ROOT, OUT)) ? JSON.parse(read(OUT)) : {};
  const out = { about: "Run 4: Check a study on whole dbGaP dictionaries of four fresh cohorts, before and after its tuning. " +
    "Written by scripts/check_study/fresh_cohorts.mjs; key in " + KEY + ".", before: prev.before ?? null, after: prev.after ?? null };
  out[as] = { date: new Date().toISOString().slice(0, 10), ...result };
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify(out, null, 1) + "\n");
  const sets = JSON.parse(read(SETS));
  sets["run 4"] = testSet(key);
  fs.writeFileSync(path.join(ROOT, SETS), JSON.stringify(sets, null, 1) + "\n");
  const t = result.total;
  console.log(`${as} (matcher ${result.matcher}): ${t.files} files, ${t.variables} variables; found ${t.elements_found} of ` +
    `${t.elements_in_key} elements in the key; ${t.suggestions} suggestions: ${t.right} right, ${t.related} related, ` +
    `${t.wrong} wrong; precision ${t.precision}`);
  for (const c of result.cohorts) console.log(`  ${c.id}: found ${c.elements_found} of ${c.elements_in_key}; ${c.suggestions} ` +
    `suggestions, ${c.right} right, ${c.related} related, ${c.wrong} wrong; weak ${c.weak.suggestions}; knowledge left out ${c.knowledge_left_out}`);
}

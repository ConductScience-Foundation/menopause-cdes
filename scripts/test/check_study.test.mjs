// node --test scripts/test/   (Check your study: parsers, answers, downloads, no network, committed accuracy)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as M from "../../site/check/match.js";
import { build, items, stringify, FRESH } from "../check_study/build.mjs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const elements = JSON.parse(read("site/data/menopause-cdes.json")).elements;
const knowledge = JSON.parse(read("site/check/knowledge.json"));
const index = M.buildIndex(knowledge, elements);
const byId = new Map(elements.map((e) => [e.id, e]));
const REDCAP = read("exports/redcap/menopause-cdes-redcap.csv");

test("committed knowledge.json and accuracy.json match a fresh build", () => {
  const fresh = build();
  assert.equal(read("site/check/knowledge.json"), stringify(fresh.knowledge), "run node scripts/check_study/build.mjs");
  assert.equal(read("site/check/accuracy.json"), stringify(fresh.accuracy), "run node scripts/check_study/build.mjs");
});

test("the fresh held-out set: at least 3 new studies, none used for tuning or in the crosswalk", () => {
  const all = items();
  const tune = new Set(all.filter((x) => x.half === "tune").map((x) => x.group));
  const fresh = new Set(all.filter((x) => x.half === "fresh").map((x) => x.group));
  assert.ok(fresh.size >= 3);
  assert.deepEqual([...fresh].filter((g) => tune.has(g)), []);
  const crosswalk = read("evidence/crosswalk/dbgap_menopause_variables.csv");
  for (const s of fresh) assert.ok(!crosswalk.includes(s + "."), s + " is in the crosswalk");
  // Every hand label names a variable that exists in its file.
  for (const f of FRESH) for (const name of Object.keys(f.key))
    assert.ok(all.some((x) => x.half === "fresh" && x.group === f.study && x.v.name === name && x.key), name);
});

test("accuracy.json holds the numbers the page states", () => {
  const a = JSON.parse(read("site/check/accuracy.json"));
  for (const k of ["known_matches", "suggestions", "wrong", "recall", "precision"]) assert.equal(typeof a.heldout[k], "number");
  assert.deepEqual(a.fresh_set.studies, [...new Set(FRESH.map((f) => f.study))]);
  assert.equal(a.heldout.known_matches, FRESH.reduce((n, f) => n + Object.keys(f.key).length, 0));
  assert.deepEqual(a.history.map((r) => r.run), [1, 2, 3, 4]);
  const r4 = a.history[3];
  assert.equal(r4.after.right + r4.after.related + r4.after.wrong, r4.after.suggestions);
  assert.equal(a.history[2].recall, a.heldout.recall);
  assert.equal(a.met, a.heldout.recall >= 0.9 && a.heldout.precision >= 0.9);
  assert.equal(a.heldout.wrong, a.heldout.suggestions - Math.round(a.heldout.precision * a.heldout.suggestions));
});

test("reads REDCap, dbGaP XML, dbGaP tab-separated and plain CSV dictionaries", () => {
  const rc = M.readDictionary(REDCAP);
  assert.equal(rc.format, "REDCap data dictionary");
  assert.deepEqual(rc.variables.find((v) => v.name === "mcde_c02").answers.map((a) => a.code), ["1", "0", "99"]);

  const mesa = M.readDictionary(read("site/check/examples/mesa-exam1-main.data_dict.xml"));
  assert.equal(mesa.format, "dbGaP data dictionary (XML)");
  assert.equal(mesa.variables.length, 1160);
  assert.ok(mesa.variables.find((v) => v.name === "race1c").answers.some((a) => a.code === "2" && a.label === "CHINESE AMERICAN"));

  const nh = M.readDictionary(read("site/check/examples/nhanes-2017-2018-rhq_j.csv"));
  assert.equal(nh.variables.length, 47);
  assert.deepEqual(nh.variables.find((v) => v.name === "RHD280").answers.map((a) => a.label), ["Yes", "No", "Refused", "Don't know"]);

  const dd = M.readDictionary("VARNAME\tVARDESC\tTYPE\tUNITS\tVALUES\t\nMENO\tReached menopause\tencoded value\t\t0=No\t1=Yes\nAGEMENO\tAge at menopause\tinteger\tyears\t\t\n");
  assert.equal(dd.format, "dbGaP data dictionary (tab or comma separated)");
  assert.deepEqual(dd.variables[0].answers, [{ code: "0", label: "No" }, { code: "1", label: "Yes" }]);

  const plain = M.readDictionary('study,variable,name,description,answers\nX,phv1,HYST,"Ever had a hysterectomy, uterus removed",0=no; 1=yes\n');
  assert.equal(plain.variables[0].name, "HYST");
  assert.equal(plain.variables[0].label, "Ever had a hysterectomy, uterus removed");
  assert.deepEqual(M.parseAnswers("1, Natural: menopause | 2, Surgery").map((a) => a.label), ["Natural: menopause", "Surgery"]);
});

test("the project's own REDCap dictionary finds every core question with the same answers", () => {
  const r = M.checkStudy(index, M.readDictionary(REDCAP).variables);
  assert.deepEqual(r.coverage, { found: 32, total: 32 });
  for (const e of elements.filter((x) => x.tier === "core" && x.type !== "computed")) assert.equal(r.status.get(e.id), "same", e.id);
});

test("demo files: NHANES 2017-2018 finds 9 of 32, MESA Exam 1 finds 6 of 32", () => {
  const nh = M.checkStudy(index, M.readDictionary(read("site/check/examples/nhanes-2017-2018-rhq_j.csv")).variables);
  assert.equal(nh.coverage.found, 9);
  assert.equal(nh.byElement.get("mcde-c22")[0].variable.name, "RHQ060");
  assert.equal(nh.byElement.get("mcde-c02")[0].variable.name, "RHQ031");
  const mesa = M.checkStudy(index, M.readDictionary(read("site/check/examples/mesa-exam1-main.data_dict.xml")).variables);
  assert.equal(mesa.coverage.found, 6);
  // Breast cancer is not a menopause stage, age at exam is not age at menopause, ever taking hormone therapy is not its
  // route and the year of the last period is not an age: none is shown by default.
  const shown = new Set(mesa.matches.map((m) => m.variable.name + " " + m.element.id));
  assert.ok(!shown.has("brstcn1 mcde-k01") && !shown.has("age1c mcde-k03") && !shown.has("hrmrep1 mcde-c10") && !shown.has("mnspyr1 mcde-k03"));
  assert.ok(mesa.weak.every((m) => m.confidence <= index.params.threshold && m.confidence >= index.params.weakFloor - 0.005));
});

test("answers: NHANES yes/no recodes to the element's values", () => {
  const v = { name: "RHQ031", label: "Had regular periods in past 12 months", question: "", type: "", units: "",
    answers: M.parseAnswers("1=Yes; 2=No; 7=Refused; 9=Don't know") };
  const r = M.compareAnswers(byId.get("mcde-c02"), v);
  assert.equal(r.result, "different");
  assert.equal(M.recodeText(r.recode), "1->1; 2->0; 7->blank; 9->99");
  const both = M.compareAnswers(byId.get("mcde-c08"), { ...v, name: "RHQ305", label: "Had both ovaries removed?" });
  assert.equal(both.recode[0].to, "2");
  const age = M.compareAnswers(byId.get("mcde-c07a"), { ...v, answers: M.parseAnswers("19=19 years or under; 60=60 years or older; 777=Refused") });
  assert.equal(age.result, "same");
  const bands = M.compareAnswers(byId.get("mcde-k03"), { ...v, answers: M.parseAnswers("1=Younger than 30; 2=30 to 34") });
  assert.equal(bands.result, "different");
  assert.equal(M.compareAnswers(byId.get("mcde-c02"), { ...v, answers: M.parseAnswers("1, Yes | 0, No | 99, Don't know") }).result, "same");
});

test("missing core questions keep the export's wording and drop branching on absent fields", () => {
  const { csv, cleared } = M.missingRedcapCSV(REDCAP, new Set(["mcde-c04", "mcde-c01"]));
  const rows = M.parseCSV(csv);
  assert.deepEqual(rows.map((r) => r[0]), ["Variable / Field Name", "record_id", "mcde_c01_month", "mcde_c01_year", "mcde_c04"]);
  const original = M.parseCSV(REDCAP).find((r) => r[0] === "mcde_c04");
  assert.deepEqual(rows[4].slice(0, 11), original.slice(0, 11));
  assert.equal(rows[4][11], "");
  assert.deepEqual(cleared, ["mcde_c04"]);
});

test("no network: the module fetches only this site's files, and matching runs without fetch", () => {
  const dir = new URL("../../site/check/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    assert.doesNotMatch(src, /XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\(|https?:\/\//, f);
    for (const m of src.matchAll(/new URL\(\s*([^,)]+)/g)) assert.match(m[1].trim(), /^(["'](?!\/\/)[^"':]*["']|b\.dataset\.example)$/, f + ": " + m[1]);
    for (const m of src.matchAll(/\bfetch\(([^)]*)\)/g)) assert.equal(m[1].trim(), "url", f + ": fetch(" + m[1] + ")");
  }
  for (const b of read("site/check/index.html").matchAll(/data-example="([^"]+)"/g)) assert.match(b[1], /^examples\/[\w.-]+$/);
  const html = read("site/check/index.html");
  assert.match(html, /Content-Security-Policy" content="default-src 'self';[^"]*connect-src 'self'/);
  assert.doesNotMatch(html, /<script[^>]+src="(https?:)?\/\//);
  const saved = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("network used"); };
  try { assert.ok(M.checkStudy(index, M.readDictionary(REDCAP).variables).matches.length > 0); } finally { globalThis.fetch = saved; }
});

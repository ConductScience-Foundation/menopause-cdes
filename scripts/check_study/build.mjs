// Builds site/check/knowledge.json (what the "Check your study" page matches against) and site/check/accuracy.json
// (how well it matches on public data dictionaries it was not tuned on).
//
//   node scripts/check_study/build.mjs           write both files
//   node scripts/check_study/build.mjs --tune    print tuning-half results and errors only (for development)
//
// Answer key: the crosswalk's checked mappings. NHANES: every variable the crosswalk maps to an element, per cycle.
// dbGaP: variables of the concepts the crosswalk marks as reviewed by hand, mapped to elements through
// crosswalk_by_element.json. Negatives: the other variables of the NHANES reproductive health codebooks, and the
// non-menopause variables of four more public dictionaries (scripts/check_study/fetch.py). Variables that may hold a
// core element the key does not cover are left out of scoring rather than counted as negatives (SCREEN below).
// Split: NHANES by cycle (alternate cycles from 1999-2000), dbGaP by study (even parent accession number tunes, odd
// is held out). Thresholds are tuned on the tuning half only, scoring each tuning group against the others.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MATCHER_VERSION, parseCSV, parseAnswers, readDictionary, features, fileWeights, buildIndex, scoreVariable, decide }
  from "../../site/check/match.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const json = (p) => JSON.parse(read(p));
const csvObjects = (p) => { const [h, ...rows] = parseCSV(read(p)); return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ""]))); };

// The crosswalk records age at hysterectomy and age at ovary removal under the yes or no element.
const COLLAPSE = { "mcde-c07a": "mcde-c07", "mcde-c08a": "mcde-c08" };
const AGE_OF = { "mcde-c07": "mcde-c07a", "mcde-c08": "mcde-c08a" };
const family = (id) => COLLAPSE[id] || id;
// PhenX items the crosswalk gives as the same question (101101 items 1 and 5 are related, not the same).
const PHENX = [["70501", 2, "mcde-c02"], ["101101", 6, "mcde-c02"], ["70501", 3, "mcde-c06"], ["101101", 7, "mcde-k03"]];
// Possible core content the checked key does not cover (birth date, symptoms, sleep, mood, general health, other
// treatments): never scored as a negative.
const OUT_OF_KEY = /hot fla|night sweat|flash|sweat|dryness|intercourse|sexual|dyspareunia|urinat|urge|bladder|incontinen|general health|health in general|overall health|your health|interest or pleasure|depress|hopeless|nervous|anxious|anxiety|on edge|worry|worrying|birth date|date of birth|month of birth|year of birth|\bdob\b|\bborn\b|sleep|insomnia|gabapentin|clonidine|paroxetine|venlafaxine|fezolinetant|elinzanetant|oxybutynin|cohosh|\bsoy/i;
// Menopause content in dictionaries the crosswalk never read: left out unless the key has it.
const MENOPAUSE = /menopaus|menstru|menses|period|\blmp\b|hormone|estrogen|oestrogen|progest|premarin|provera|\bhrt\b|hysterect|uterus|uterine|womb|ovar|oophor|change of life/i;
const SCREEN = { rhq: OUT_OF_KEY, other: new RegExp(OUT_OF_KEY.source + "|" + MENOPAUSE.source, "i") };
const nhanesAnswers = (values) => values.filter((x) => x.code !== "." && x.label !== "Range of Values").map((x) => ({ code: x.code, label: x.label }));
const nhanesVariable = (v) => ({ name: v.name, label: v.label, question: v.text, type: "", units: "", answers: nhanesAnswers(v.values) });
const dbgapFamily = (row) => (row.parent_study || row.study).split(".")[0];
const halfOf = (fam) => (parseInt(fam.slice(3), 10) % 2 ? "test" : "tune");
const textOf = (v) => [v.label, v.question].filter(Boolean).join(" ");

export function items() {
  const crosswalk = json("evidence/crosswalk/crosswalk_by_element.json").elements;
  const out = [];
  // NHANES reproductive health codebooks, all 12 cycles.
  const key = new Map();
  for (const r of csvObjects("evidence/crosswalk/nhanes_crosswalk.csv")) {
    if (!r.variable) continue;
    const k = r.cycle + "|" + r.variable;
    (key.get(k) || key.set(k, new Set()).get(k)).add(r.element);
  }
  json("evidence/crosswalk/nhanes_rhq_variables.json").cycles.forEach((c, i) => {
    for (const v of c.variables) {
      if (!v.label && !v.text) continue;
      const k = key.get(c.cycle + "|" + v.name);
      out.push({ source: "NHANES", dataset: c.file, group: c.cycle, half: i % 2 ? "test" : "tune", v: nhanesVariable(v),
        key: k ? [...k] : null, excluded: !k && SCREEN.rhq.test(v.label + " " + v.text) });
    }
  });
  // dbGaP variables of the hand-reviewed concepts.
  const reviewed = new Map(Object.entries(crosswalk).filter(([, e]) => e.dbgap?.reviewed).map(([id, e]) => [e.dbgap.concept, id]));
  const dbgap = csvObjects("evidence/crosswalk/dbgap_menopause_variables.csv");
  const tagged = new Map(dbgap.map((r) => [r.dataset.split(".")[0] + "|" + r.name, r.concept]));
  for (const r of dbgap) {
    if (!reviewed.has(r.concept)) continue;
    const fam = dbgapFamily(r);
    out.push({ source: "dbGaP", dataset: r.dataset.split(".")[0], group: fam, half: halfOf(fam), key: [reviewed.get(r.concept)],
      v: { name: r.name, label: r.description, question: "", type: r.type, units: r.units, answers: parseAnswers(r.answers) } });
  }
  // Full public dictionaries for negatives.
  const extra = [
    ["scripts/check_study/data/aric-hhxb.data_dict.xml", "phs000280"],
    ["scripts/check_study/data/aric-rhxa.data_dict.xml", "phs000280"],
    ["scripts/check_study/data/aric-geneva-subject-phenotypes.data_dict.xml", "phs000280"],
    ["scripts/check_study/data/jhs-analysis1.data_dict.xml", "phs000286"],
    ["site/check/examples/mesa-exam1-main.data_dict.xml", "phs000209"],
  ];
  for (const [file, fam] of extra) {
    const text = read(file);
    const pht = /<data_table id="(pht\d+)/.exec(text)[1];
    for (const v of readDictionary(text).variables) {
      const concept = tagged.get(pht + "|" + v.name);
      if (reviewed.has(concept)) continue; // already scored above
      out.push({ source: "dbGaP", dataset: pht, group: fam, half: halfOf(fam), v, key: null,
        excluded: Boolean(concept) || SCREEN.other.test(textOf(v)) });
    }
  }
  const mcq = json("scripts/check_study/data/nhanes_mcq_j.json");
  for (const v of mcq.variables) {
    if (!v.label && !v.text) continue;
    out.push({ source: "NHANES", dataset: mcq.file, group: mcq.cycle, half: "test", v: nhanesVariable(v), key: null,
      excluded: SCREEN.other.test(v.label + " " + v.text) });
  }
  return out;
}

// Each scored variable becomes an exemplar: its element (the age element for an age), or "" for a known non-match.
function exemplarsOf(list) {
  const seen = new Map();
  for (const it of list) {
    if (it.excluded) continue;
    const text = textOf(it.v);
    const number = !it.v.answers.some((a) => !/refus|know|missing/i.test(a.label));
    const els = it.key ? it.key.map((e) => (number && AGE_OF[e] ? AGE_OF[e] : e)) : [""];
    for (const el of els) {
      const k = el + "|" + it.v.name + "|" + text;
      if (seen.has(k)) seen.get(k)[3].add(it.group);
      else seen.set(k, [el, it.v.name, text, new Set([it.group])]);
    }
  }
  return [...seen.values()].map(([el, name, text, groups]) => [el, name, text, [...groups].sort()]);
}

function phenxExemplars() {
  const protocols = json("evidence/crosswalk/phenx_protocols.json");
  const list = protocols.protocols;
  const out = [];
  for (const [protocol, item, el] of PHENX) {
    const p = list.find((x) => String(x.protocol) === protocol);
    const it = p.items.find((x) => x.number === item);
    out.push([el, "", it.text, ["phenx"]]);
  }
  return out;
}

const round = (x) => Math.round(x * 10000) / 10000;

function score(results) {
  const pos = results.filter((r) => r.it.key);
  const found = pos.filter((r) => r.pick && r.it.key.map(family).includes(family(r.pick.element))).length;
  const suggested = results.filter((r) => r.pick).length;
  const right = results.filter((r) => r.pick && r.it.key && r.it.key.map(family).includes(family(r.pick.element))).length;
  return { known_matches: pos.length, non_matches: results.length - pos.length, found, suggestions: suggested,
    wrong: suggested - right, recall: round(found / (pos.length || 1)), precision: round(right / (suggested || 1)) };
}

export function build({ log = false } = {}) {
  const elements = json("site/data/menopause-cdes.json").elements;
  const all = items();
  const scored = all.filter((it) => !it.excluded);
  const tune = scored.filter((it) => it.half === "tune");
  const test = scored.filter((it) => it.half === "test");
  const phenx = phenxExemplars();

  // Score every variable once per name bonus; thresholds are then a cheap search.
  const run = (list, knowledge, loo) => {
    const index = buildIndex(knowledge, elements);
    const byDataset = new Map();
    for (const it of list) (byDataset.get(it.dataset) || byDataset.set(it.dataset, []).get(it.dataset)).push(it);
    const out = [];
    for (const group of byDataset.values()) {
      // File weights come from the whole dictionary the variable sits in, as on the page.
      const whole = all.filter((x) => x.dataset === group[0].dataset && x.group === group[0].group);
      const weights = whole.length >= 30 ? fileWeights(whole.map((x) => features(textOf(x.v), x.v.name))) : null;
      for (const it of group) out.push({ it, s: scoreVariable(index, it.v, features(textOf(it.v), it.v.name), weights,
        { exclude: loo ? it.group : undefined, nameBonus: knowledge.params.nameBonus }) });
    }
    return { index, out };
  };

  const tuneKnowledge = (params) => ({ params, exemplars: [...exemplarsOf(tune), ...phenx] });
  let bestParams = null, bestF = -1, bestTune = null;
  for (const nameBonus of [0.1, 0.2, 0.3]) for (const unknown of [0.5, 1]) {
    const { index, out } = run(tune, tuneKnowledge({ nameBonus, unknown, threshold: 0, margin: 0 }), true);
    for (let t = 4; t <= 80; t += 2) for (let m = -10; m <= 20; m += 2) {
      const params = { nameBonus, unknown, threshold: t / 100, margin: m / 100 };
      const res = out.map((r) => ({ it: r.it, pick: decide(index, r.s, params) }));
      const sc = score(res);
      const f = (2 * sc.recall * sc.precision) / (sc.recall + sc.precision || 1);
      // Ties go to the higher threshold: the same tuning result with fewer weak suggestions.
      if (f > bestF + 1e-9 || (f > bestF - 1e-9 && params.threshold > bestParams.threshold)) { bestF = f; bestParams = params; bestTune = { sc, res }; }
    }
  }
  if (log) {
    console.log("tuning", JSON.stringify(bestParams), JSON.stringify(bestTune.sc));
    for (const r of bestTune.res) {
      const ok = r.it.key && r.pick && r.it.key.map(family).includes(family(r.pick.element));
      if ((r.it.key && !ok) || (r.pick && !ok)) console.log(r.it.key ? "MISS " : "FALSE", r.it.group, r.it.v.name, "|", textOf(r.it.v).slice(0, 90),
        "| key", r.it.key?.join(","), "| got", r.pick?.element, r.pick?.score?.toFixed(2));
    }
    return null;
  }

  // Held-out half: knowledge from the whole tuning half, thresholds fixed above.
  const { index, out } = run(test, tuneKnowledge(bestParams), false);
  const res = out.map((r) => ({ it: r.it, pick: decide(index, r.s, bestParams) }));
  const heldout = score(res);
  heldout.by_source = Object.fromEntries(["NHANES", "dbGaP"].map((s) => [s, score(res.filter((r) => r.it.source === s))]));
  const count = (half) => ({ scored: scored.filter((x) => x.half === half).length, left_out: all.filter((x) => x.half === half && x.excluded).length });
  const accuracy = {
    matcher: MATCHER_VERSION,
    target: { recall: 0.9, precision: 0.9 },
    met: heldout.recall >= 0.9 && heldout.precision >= 0.9,
    params: bestParams,
    tuning: { ...bestTune.sc, f1: round(bestF) },
    heldout,
    variables: { tuning: count("tune"), heldout: count("test") },
    // Kept so the record shows every look at the held-out half.
    earlier_runs: [{ run: 1, date: "2026-11-30", recall: 0.8927, precision: 0.8097, known_matches: 205, suggestions: 226,
      note: "Tuned with two dbGaP dictionaries (ARIC HHXB and RHXA). Its dbGaP suggestions were often wrong, so two more " +
        "tuning-half dictionaries (ARIC derived variables, Jackson Heart Study visit 1) were added and thresholds re-tuned; " +
        "held-out errors were not read." }],
    split: "NHANES by cycle, alternate cycles from 1999-2000 tune and the others are held out; dbGaP by study, even parent " +
      "accession numbers tune and odd ones are held out. Held-out dictionaries: NHANES reproductive health 2001-2002, " +
      "2005-2006, 2009-2010, 2013-2014, 2017-2018 and 2021-2023, NHANES medical conditions 2017-2018, and MESA Exam 1.",
    key: "Known matches are the crosswalk's checked mappings: NHANES variables per element and cycle, and dbGaP variables " +
      "of the two hand-reviewed concepts (menopausal status, age at menopause). Rule-tagged dbGaP concepts and " +
      "variables that may hold a core question the key does not cover are left out of scoring.",
  };
  // Shipped knowledge: every scored variable except the MESA demo file, which the page should meet unseen.
  const knowledge = { matcher: MATCHER_VERSION, params: bestParams,
    exemplars: [...exemplarsOf(scored.filter((it) => it.dataset !== "pht001116")), ...phenx].map(([el, name, text]) => [el, name, text]) };
  return { knowledge, accuracy };
}

export const stringify = (x) => JSON.stringify(x, null, 1) + "\n";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--tune")) build({ log: true });
  else {
    const { knowledge, accuracy } = build();
    fs.writeFileSync(path.join(ROOT, "site/check/knowledge.json"), stringify(knowledge));
    fs.writeFileSync(path.join(ROOT, "site/check/accuracy.json"), stringify(accuracy));
    console.log(JSON.stringify(accuracy.heldout), JSON.stringify(accuracy.params));
  }
}

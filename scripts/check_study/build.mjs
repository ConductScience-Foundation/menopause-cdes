// Builds site/check/knowledge.json (what the "Check your study" page matches against) and site/check/accuracy.json
// (how well it matches on public data dictionaries it was not tuned on).
//
//   node scripts/check_study/build.mjs           write both files
//   node scripts/check_study/build.mjs --tune    print tuning results and errors only (for development; never
//                                                reads the fresh held-out set)
//
// Tuning key: the crosswalk's checked mappings. NHANES: every variable the crosswalk maps to an element, per cycle.
// dbGaP: variables of the concepts the crosswalk marks as reviewed by hand, mapped to elements through
// crosswalk_by_element.json. Negatives: the other variables of the NHANES reproductive health codebooks, and the
// non-menopause variables of five more public dictionaries (scripts/check_study/fetch.py). Variables that may hold a
// core element the key does not cover are left out of scoring rather than counted as negatives (SCREEN below).
// Settings are tuned on this key only, scoring each NHANES cycle and dbGaP study against all the others.
// Runs 1 and 2 held out half of this key; from run 3 all of it tunes and FRESH below is the held-out set.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MATCHER_VERSION, parseCSV, parseAnswers, readDictionary, features, fileWeights, buildIndex, scoreVariable, decide }
  from "../../site/check/match.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const json = (p) => JSON.parse(read(p));
const csvObjects = (p) => { const [h, ...rows] = parseCSV(read(p)); return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ""]))); };

// The crosswalk records age at hysterectomy and age at ovary removal under the yes or no element, and age at the last
// period (NHANES RHQ060, now element c22) under age at menopause.
const COLLAPSE = { "mcde-c07a": "mcde-c07", "mcde-c08a": "mcde-c08", "mcde-c22": "mcde-k03" };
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
const textOf = (v) => [v.label, v.question].filter(Boolean).join(" ");

// Fresh held-out set for run 3, fixed on 2026-11-30 before any matching change. The rule: every public dbGaP phenotype
// dictionary under 3 MB on the dbGaP download site (all 3418 study folders read) that mentions menopause anywhere, from
// a study no earlier step used: not in the crosswalk, not fetched before, and not the same trial or cohort as a
// crosswalk study under another accession (that left out WECARE phs004204, CALGB 40601 phs004251 and CALGB 40603
// phs003801 and phs004883). Known matches were labelled by hand with the key's rule for its two reviewed concepts:
// menopausal status -> mcde-k01, age at menopause -> mcde-k03. Other menopause content is left out, as in the tuning
// dictionaries, and every other variable is a known non-match.
export const FRESH = [
  { file: "scripts/check_study/data/fresh/hmp-crohns-diet.data_dict.xml", study: "phs000252", key: {} },
  { file: "scripts/check_study/data/fresh/gecco-pmh-ccfr-subject.data_dict.xml", study: "phs001078", key: {} },
  { file: "scripts/check_study/data/fresh/gecco-pmh-ccfr-sample.data_dict.xml", study: "phs001078", key: {} },
  { file: "scripts/check_study/data/fresh/apollo-4c.data_dict.xml", study: "phs003636",
    key: { DX_MENOPAUSAL_STATUS: "mcde-k01", MENOPAUSE_AGE: "mcde-k03" } },
  { file: "scripts/check_study/data/fresh/e2112-d1.data_dict.xml", study: "phs004252", key: { menopause_stat: "mcde-k01" } },
  { file: "scripts/check_study/data/fresh/ovarian-profiling.data_dict.xml", study: "phs004702", key: { MENOPAUSE_STATE: "mcde-k01" } },
];

export function items() {
  const crosswalk = json("evidence/crosswalk/crosswalk_by_element.json").elements;
  const out = [];
  // NHANES reproductive health codebooks, all 12 cycles.
  const key = new Map();
  for (const r of csvObjects("evidence/crosswalk/nhanes_crosswalk.csv")) {
    if (!r.variable) continue;
    const k = r.cycle + "|" + r.variable;
    // RHQ060 is element c22 word for word; the crosswalk files it under age at menopause, which it stands for.
    (key.get(k) || key.set(k, new Set()).get(k)).add(r.variable === "RHQ060" && r.element === "mcde-k03" ? "mcde-c22" : r.element);
  }
  json("evidence/crosswalk/nhanes_rhq_variables.json").cycles.forEach((c) => {
    for (const v of c.variables) {
      if (!v.label && !v.text) continue;
      const k = key.get(c.cycle + "|" + v.name);
      out.push({ source: "NHANES", dataset: c.file, group: c.cycle, half: "tune", v: nhanesVariable(v),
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
    out.push({ source: "dbGaP", dataset: r.dataset.split(".")[0], group: fam, half: "tune", key: [reviewed.get(r.concept)],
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
      out.push({ source: "dbGaP", dataset: pht, group: fam, half: "tune", v, key: null,
        excluded: Boolean(concept) || SCREEN.other.test(textOf(v)) });
    }
  }
  for (const { file, study, key } of FRESH) {
    const text = read(file);
    const pht = /<data_table id="(pht\d+)/.exec(text)[1];
    for (const v of readDictionary(text).variables) {
      const el = key[v.name];
      out.push({ source: "dbGaP", dataset: pht, group: study, half: "fresh", v, key: el ? [el] : null,
        excluded: !el && SCREEN.other.test(textOf(v)) });
    }
  }
  const mcq = json("scripts/check_study/data/nhanes_mcq_j.json");
  for (const v of mcq.variables) {
    if (!v.label && !v.text) continue;
    out.push({ source: "NHANES", dataset: mcq.file, group: mcq.cycle, half: "tune", v: nhanesVariable(v), key: null,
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

// NHANES RHQ060 is element c22 word for word: its question alone, like the PhenX items. "Age at final menstrual
// period", an age at menopause, has the same words, so without it a field worded as c22 reads as age at menopause.
function nhanesSameExemplars() {
  const cycles = json("evidence/crosswalk/nhanes_rhq_variables.json").cycles.filter((c) => c.variables.some((v) => v.name === "RHQ060"));
  const v = cycles[0].variables.find((x) => x.name === "RHQ060");
  return [["mcde-c22", "", v.text, cycles.map((c) => c.cycle).sort()]];
}

// Shipped knowledge, with each exemplar's groups: every tuning variable except the MESA demo file, which the page
// should meet unseen.
export function shippedExemplars(all = items()) {
  const tune = all.filter((it) => !it.excluded && it.half === "tune" && it.dataset !== "pht001116");
  return [...exemplarsOf(tune), ...phenxExemplars(), ...nhanesSameExemplars()];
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

// Weak matches: from this score up to the tuned threshold, shown only on request and never counted in the headline.
const WEAK_FLOOR = 0.25;
const TOLERANCE = 0.01;
// How much a variable about a detail the element does not name (how long, what type, a data flag) scores less. Fixed,
// not tuned: the key's negatives hold few such variables. Chosen on the WHI, MESA, CARDIA and SWAN hand checks (0.3 lost
// tuning recall; 0.7 let through more wrong suggestions).
const DETAIL = 0.5;
// Every look at a held-out set, oldest first. Run 3 is filled in from the fresh set below, run 4 from run4().
const HISTORY = [
  { run: 1, date: "2026-11-30", heldout: "odd half of the key (6 NHANES cycles, MESA Exam 1, odd dbGaP studies)",
    recall: 0.8927, precision: 0.8097, known_matches: 205, suggestions: 226,
    note: "Tuned with two dbGaP dictionaries (ARIC HHXB and RHXA). Its dbGaP suggestions were often wrong, so two more " +
      "tuning-half dictionaries (ARIC derived variables, Jackson Heart Study visit 1) were added and settings re-tuned; " +
      "held-out errors were not read." },
  { run: 2, date: "2026-11-30", heldout: "odd half of the key, as run 1", recall: 0.8878, precision: 0.963,
    known_matches: 205, suggestions: 189,
    note: "Every suggestion counted, including weak ones. Its dbGaP misses (status and age at menopause in a study's own " +
      "words) led to run 3, which tunes on the whole key and is scored on a fresh set." },
];

// Run 4: whole dictionaries of four fresh cohorts, scored before and after matcher 0.3.0 (fresh_cohorts.mjs).
function run4() {
  const r = json("scripts/check_study/data/fresh-cohorts-result.json");
  const side = (x) => ({ matcher: x.matcher, found: x.total.elements_found, in_key: x.total.elements_in_key,
    suggestions: x.total.suggestions, right: x.total.right, related: x.total.related, wrong: x.total.wrong,
    precision: x.total.precision });
  const t = r.after.total;
  return { run: 4, date: r.after.date, heldout: `whole data dictionaries of ${r.after.cohorts.length} fresh cohorts (` +
      r.after.cohorts.map((c) => `${/\(([^)]+)\)$/.exec(c.name)[1]} ${c.study.split(".")[0]}`).join(", ") + `): ${t.files} files, ` +
      `${t.variables} variables`,
    cohorts: r.after.cohorts.length, variables: t.variables,
    recall: t.recall, precision: t.precision, known_matches: t.elements_in_key, suggestions: t.suggestions,
    counted: "Every match shown by default. A suggestion is right, related (on the topic, but no recode makes it the " +
      "element) or wrong by a hand key fixed before any matcher ran on these files; precision counts only right ones. " +
      "known_matches and recall count, per cohort, the core elements the key has a right variable for.",
    before: side(r.before), after: side(r.after),
    note: "The 0.2.0 baseline was scored first. Matcher 0.3.0 was then tuned on the WHI, MESA, CARDIA and SWAN " +
      "dictionaries and the key of runs 1 to 3 only, and scored once on these files. Run 2's held-out half, scored " +
      "leaving each study out, went from 186 to 188 of 205 known matches found, with 3 wrong both times." };
}

export function build({ log = false } = {}) {
  const elements = json("site/data/menopause-cdes.json").elements;
  const all = items();
  const scored = all.filter((it) => !it.excluded);
  const tune = scored.filter((it) => it.half === "tune");
  const phenx = phenxExemplars();

  // Score every variable once per index setting; thresholds are then a cheap search.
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
  // Best tuning F1 at each threshold, over the other settings.
  const atThreshold = new Map();
  for (const nameBonus of [0.1, 0.2, 0.3]) for (const unknown of [0.5, 1]) for (const boost of [1, 2, 3, 4, 6]) for (const offTopic of [0.5, 1]) {
    const { index, out } = run(tune, tuneKnowledge({ nameBonus, unknown, boost, offTopic, detail: DETAIL, threshold: 0, margin: 0 }), true);
    for (let t = 16; t <= 80; t += 2) for (let m = -10; m <= 20; m += 2) {
      const params = { nameBonus, unknown, boost, offTopic, detail: DETAIL, threshold: t / 100, margin: m / 100 };
      const res = out.map((r) => ({ it: r.it, pick: decide(index, r.s, params) }));
      const sc = score(res);
      const f = (2 * sc.recall * sc.precision) / (sc.recall + sc.precision || 1);
      if (!(atThreshold.get(t)?.f >= f)) atThreshold.set(t, { f, params, sc, res });
    }
  }
  // Tuning F1 is nearly flat over a wide range of thresholds, so take the highest one within 0.01 of the best: the
  // same tuning result with fewer, stronger suggestions shown by default. Lower scores, down to WEAK_FLOOR, are weak.
  const topF = Math.max(...[...atThreshold.values()].map((x) => x.f));
  const chosen = [...atThreshold.entries()].filter(([, x]) => x.f >= topF - TOLERANCE).sort((a, b) => b[0] - a[0])[0][1];
  const bestF = chosen.f, bestTune = chosen;
  const bestParams = { ...chosen.params, weakFloor: WEAK_FLOOR };
  if (log) {
    console.log("tuning", JSON.stringify(bestParams), JSON.stringify(bestTune.sc));
    for (const r of bestTune.res) {
      const ok = r.it.key && r.pick && r.it.key.map(family).includes(family(r.pick.element));
      if ((r.it.key && !ok) || (r.pick && !ok)) console.log(r.it.key ? "MISS " : "FALSE", r.it.group, r.it.v.name, "|", textOf(r.it.v).slice(0, 90),
        "| key", r.it.key?.join(","), "| got", r.pick?.element, r.pick?.score?.toFixed(2));
    }
    return null;
  }

  const shipped = shippedExemplars(all);
  // Fresh held-out set, scored once with exactly what the page ships.
  const fresh = scored.filter((it) => it.half === "fresh");
  const { index, out } = run(fresh, { params: bestParams, exemplars: shipped }, false);
  const shown = out.map((r) => ({ it: r.it, pick: decide(index, r.s, bestParams) }));
  const withWeak = out.map((r) => ({ it: r.it, pick: decide(index, r.s, { ...bestParams, threshold: WEAK_FLOOR }) }));
  const heldout = { ...score(shown), counted: "matches shown by default (score at or above the threshold)",
    with_weak_matches: score(withWeak) };
  const count = (half) => ({ scored: scored.filter((x) => x.half === half).length, left_out: all.filter((x) => x.half === half && x.excluded).length });
  const accuracy = {
    matcher: MATCHER_VERSION,
    target: { recall: 0.9, precision: 0.9 },
    met: heldout.recall >= 0.9 && heldout.precision >= 0.9,
    params: bestParams,
    tuning: { ...bestTune.sc, f1: round(bestF),
      by_source: Object.fromEntries(["NHANES", "dbGaP"].map((s) => [s, score(bestTune.res.filter((r) => r.it.source === s))])) },
    heldout,
    fresh_set: { fixed: "2026-11-30, before any matching change", files: FRESH.length,
      studies: [...new Set(FRESH.map((f) => f.study))], datasets: [...new Set(fresh.map((x) => x.dataset))] },
    variables: { tuning: count("tune"), heldout: count("fresh") },
    history: [...HISTORY, { run: 3, date: "2026-11-30", heldout: `fresh set: ${FRESH.length} dbGaP dictionaries from ` +
      `${new Set(FRESH.map((f) => f.study)).size} new studies`, recall: heldout.recall, precision: heldout.precision,
      known_matches: heldout.known_matches, suggestions: heldout.suggestions,
      note: "Tuned on the whole key of runs 1 and 2. Counts only matches shown by default; weak matches are in " +
        "heldout.with_weak_matches. Rescored with each later matcher." }, run4()],
    split: "Tuning: all of the key used by runs 1 and 2 (12 NHANES reproductive health cycles, NHANES medical conditions " +
      "2017-2018, the crosswalk's dbGaP studies, ARIC, Jackson Heart Study and MESA Exam 1), each cycle or study scored " +
      "against the others. Held out: the fresh set, never used for tuning.",
    key: "Known matches are the crosswalk's checked mappings: NHANES variables per element and cycle, and dbGaP variables " +
      "of the two hand-reviewed concepts (menopausal status, age at menopause); the fresh set is labelled by hand with " +
      "the same two concepts. Rule-tagged dbGaP concepts and variables that may hold a core question the key does not " +
      "cover are left out of scoring.",
  };
  const knowledge = { matcher: MATCHER_VERSION, params: bestParams, exemplars: shipped.map(([el, name, text]) => [el, name, text]) };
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

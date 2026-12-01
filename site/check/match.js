// Check your study: read a data dictionary, match its variables to the menopause data elements and compare answers.
// Pure functions with no DOM and no network, shared by the page (check.js) and the accuracy test (scripts/test/).
export const MATCHER_VERSION = "0.2.0";

/* ---------- Reading files ---------- */

export function parseCSV(text) {
  text = String(text).replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const delim = first.split("\t").length > first.split(",").length ? "\t" : ",";
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const csvCell = (s) => (/[",\r\n]/.test(String(s ?? "")) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s ?? ""));
export const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

// "1, Yes | 0, No" (REDCap), "1=Yes; 2=No" (NHANES, dbGaP) and one "code=label" per line.
export function parseAnswers(s) {
  s = String(s ?? "").trim();
  if (!s) return [];
  const parts = s.includes("|") ? s.split("|") : s.includes(";") ? s.split(";") : s.includes("\n") ? s.split("\n")
    : /^[^=,]+=/.test(s) ? s.split(/,(?=\s*[^=,]+=)/) : [s];
  const out = [];
  for (const p of parts) {
    const m = /^\s*([^=,:]+?)\s*[=,:]\s*(.*?)\s*$/.exec(p);
    if (m) out.push({ code: m[1].trim(), label: m[2] || m[1].trim() });
  }
  return out;
}

const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const xmlText = (s) => String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#"
    ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10))
    : ENTITIES[e] ?? m).trim();

// dbGaP public data dictionary (pheno_variable_summaries/*.data_dict.xml).
function parseDbgapXml(text) {
  const out = [];
  for (const m of text.matchAll(/<variable\b[^>]*>([\s\S]*?)<\/variable>/g)) {
    const tag = (t) => xmlText((new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(m[1]) || [])[1]);
    const answers = [...m[1].matchAll(/<value\b([^>]*)>([\s\S]*?)<\/value>/g)]
      .map((v) => ({ code: xmlText((/code="([^"]*)"/.exec(v[1]) || [])[1] || ""), label: xmlText(v[2]) }));
    out.push({ name: tag("name"), label: tag("description"), question: "", type: tag("type"), units: tag("unit"), answers });
  }
  return out;
}

const stripHtml = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function redcapVariable(r) {
  const [name, , , type, label, choices, , validation] = r.map((x) => (x ?? "").trim());
  if (!name || type === "descriptive") return null;
  let answers = type === "calc" || type === "slider" ? [] : parseAnswers(choices);
  if (type === "yesno") answers = [{ code: "1", label: "Yes" }, { code: "0", label: "No" }];
  if (type === "truefalse") answers = [{ code: "1", label: "True" }, { code: "0", label: "False" }];
  const t = /^date/.test(validation) ? "date" : /integer|number/.test(validation) || type === "calc" ? "number" : type;
  return { name, label: stripHtml(label), question: "", type: t, units: "", answers };
}

export function readDictionary(text) {
  text = String(text ?? "").replace(/^﻿/, "");
  if (/<data_table\b/.test(text.slice(0, 4000))) return { format: "dbGaP data dictionary (XML)", variables: parseDbgapXml(text) };
  const rows = parseCSV(text);
  if (rows.length < 2) return { format: "unknown", variables: [] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const body = rows.slice(1);
  if (/^(variable \/ field name|field_name)$/.test(head[0])) {
    return { format: "REDCap data dictionary", variables: body.map(redcapVariable).filter(Boolean) };
  }
  const col = (...res) => { for (const re of res) { const i = head.findIndex((h) => re.test(h)); if (i >= 0) return i; } return -1; };
  const at = (r, i) => (i >= 0 ? (r[i] ?? "").trim() : "");
  if (head.includes("varname") && head.includes("vardesc")) {
    const [n, d, t, u, vals] = ["varname", "vardesc", "type", "units", "values"].map((h) => head.indexOf(h));
    const variables = body.map((r) => ({ name: at(r, n), label: at(r, d), question: "", type: at(r, t), units: at(r, u),
      answers: vals < 0 ? [] : r.slice(vals).flatMap((c) => parseAnswers(c)) })).filter((v) => v.name);
    return { format: "dbGaP data dictionary (tab or comma separated)", variables };
  }
  const n = col(/^(variable[ _]?name|var[ _]?name|varname|field[ _]?name|variable[ _]?id)$/, /^name$/, /^(variable|var|field|column|item)$/);
  const l = col(/^(label|variable[ _]?label|var[ _]?label|description|desc|vardesc|field[ _]?label|short[ _]?label)$/);
  const q = col(/^(question|question[ _]?text|item[ _]?text|text|wording|english[ _]?text)$/);
  const a = col(/^(answers?|choices.*|codes?|values?|value[ _]?labels?|categories|responses?|response[ _]?options|levels|coding|allowed[ _]?values)$/);
  const t = col(/^(type|data[ _]?type|field[ _]?type|var[ _]?type)$/);
  const u = col(/^units?$/);
  const variables = body.map((r) => ({ name: at(r, n < 0 ? 0 : n), label: at(r, l) || at(r, q), question: l >= 0 ? at(r, q) : "",
    type: at(r, t), units: at(r, u), answers: parseAnswers(at(r, a)) })).filter((v) => v.name);
  return { format: "CSV", variables };
}

/* ---------- Words ---------- */

const STOP = new Set(("a an and any are as at be been being by can could did do does doing during each either for from " +
  "had has have having her hers his how i if in into is it its me my of on or our over please she so sp such than that the " +
  "their them then there these they this those to was we were what when where whether which while who whom will with would " +
  "you your yours yourself about not just also include including visit exam baseline participant subject patient reported " +
  "form questionnaire interview approximate approximately").split(" "));
const PHRASES = [
  [/\{([^}/]*)\/[^}]*\}/g, "$1"], // NHANES fills such as {you/SP}
  [/\s*\[[^\]]*\]\s*$/, " "], // dbGaP form note at the end, such as [Health/Medical History, HHXB. Visit 2]
  [/\bchange of life\b/g, "menopause"],
  [/\bhot flush/g, "hot flash"],
  [/\btaken out\b/g, "removed"],
  [/\bwomb\b/g, "uterus"],
  [/\bh\.?r\.?t\b/g, "hormone replacement therapy"],
  [/\be\.?r\.?t\b/g, "estrogen replacement therapy"],
  [/\blmp\b/g, "last menstrual period"],
  [/\b(oophorectom|ovariectom)\w*/g, "ovary removed"],
  [/\bbso\b/g, "both ovary removed"],
  [/\bhysterectom\w*/g, "hysterectomy uterus removed"],
  [/\b(post|pre|peri)-?menopaus\w*/g, "$1 menopause"],
];
const CANON = {
  menses: "period", menstrual: "period", menstruation: "period", menstruating: "period", menstruate: "period", mens: "period",
  menopausal: "menopause", menop: "menopause", meno: "menopause", final: "last",
  ovaries: "ovary", removal: "removed", remove: "removed", removing: "removed",
  oestrogen: "estrogen", estradiol: "estrogen", premarin: "estrogen", estrace: "estrogen",
  progesterone: "progestin", progestogen: "progestin", provera: "progestin", medroxyprogesterone: "progestin",
  hormonal: "hormone", flashes: "flash", flush: "flash", flushing: "flash", sweats: "sweat", sweating: "sweat",
  yrs: "year", yr: "year", mo: "month", mos: "month", old: "age", aged: "age",
  stopped: "stop", stopping: "stop", ceased: "stop", cessation: "stop",
  currently: "now", current: "now", presently: "now",
  taking: "use", take: "use", taken: "use", took: "use", used: "use", using: "use", user: "use", usage: "use",
  tablet: "pill", tablets: "pill", surgeries: "surgery", operation: "surgery", surgical: "surgery", surgically: "surgery",
  naturally: "natural", reached: "reach", only: "alone",
};
const NAME_PARTS = [["meno", "menopause"], ["hyst", "hysterectomy uterus removed"], ["ovar", "ovary"], ["ooph", "ovary removed"],
  ["hrt", "hormone replacement therapy"], ["horm", "hormone"], ["hrm", "hormone"], ["lmp", "last period"], ["estr", "estrogen"],
  ["prog", "progestin"], ["flash", "hot flash"], ["menst", "period"]];

function words(text) {
  let s = String(text ?? "").toLowerCase();
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  const out = [];
  for (let w of s.split(/[^a-z0-9]+/)) {
    if (!w || STOP.has(w) || /^\d{4,}$/.test(w) || (/\d/.test(w) && /[a-z]/.test(w))) continue; // codes such as Q8, RHXA08
    w = CANON[w] ?? w;
    if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
    else if (w.length > 4 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = CANON[w.slice(0, -1)] ?? w.slice(0, -1);
    out.push(...w.split(" "));
  }
  return out;
}

// Variable names such as MENO_AGE or hystage1 add the words they abbreviate.
function nameWords(name) {
  const parts = String(name ?? "").split(/[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])|(?<=[A-Za-z])(?=\d)|(?<=\d)(?=[A-Za-z])/);
  const out = [];
  for (const p of parts.map((x) => x.toLowerCase()).filter((x) => x && !/^\d+$/.test(x))) {
    for (const [pre, add] of NAME_PARTS) if (p.startsWith(pre)) out.push(...add.split(" "));
    if (p.length > 3 && p.endsWith("age")) out.push("age");
    if (p.length > 3 && /(yr|year)$/.test(p)) out.push("year");
  }
  return out;
}

// Features: words and adjacent word pairs, as a set.
export function features(text, name = "") {
  const w = words(text);
  const f = new Set(w);
  for (let i = 1; i < w.length; i++) f.add([w[i - 1], w[i]].sort().join("_"));
  for (const x of nameWords(name)) f.add(x);
  return f;
}

const variableText = (v) => [v.label, v.question].filter(Boolean).join(" ");

// Words about the topic itself. They count params.boost times more than context words (a form, a visit, a disease),
// and a variable with none of them scores params.offTopic times less against an element whose label has one. Elements
// whose label says "age" likewise need an age word (or a year, for a number).
const DOMAIN = new Set(["menopause", "period", "bleeding", "straw", "hysterectomy", "uterus", "ovary", "hormone", "estrogen", "progestin"]);
const isDomain = (t) => t.split("_").some((w) => DOMAIN.has(w));
const AGE = new Set(["age", "old"]);

/* ---------- Answers ---------- */

const MISSING = /\b(refus\w*|don'?t know|dont know|do not know|unknown|missing|not applicable|not asked|not sure|prefer not|skip\w*|blank|no answer|not ascertained|range of values)\b|^\s*(dk|na|n\/a|\.|man|male|men)\s*$/i;
const isMissing = (label) => MISSING.test(label);
function canonLabel(s) {
  const t = String(s ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (/^(y|yes|true|checked|box was checked)$/.test(t)) return "yes";
  if (/^(n|no|false)$/.test(t)) return "no";
  if (/^(dk|don t know|dont know|do not know|unknown|not sure)$/.test(t)) return "dk";
  if (/^(refused|refuse|prefer not to answer|prefer not to say)$/.test(t)) return "refused";
  return t;
}

export function kindOfVariable(v) {
  const real = v.answers.filter((a) => !isMissing(a.label));
  const labels = new Set(real.map((a) => canonLabel(a.label)));
  if (/^date/i.test(v.type || "")) return "date";
  if (labels.size === 2 && labels.has("yes") && labels.has("no")) return "yesno";
  if (real.length >= 2) return "coded";
  if (/int|num|dec|float|double|real|year/i.test(v.type || "") || v.answers.length) return "number";
  return "unknown";
}

function kindOfElement(e) {
  if (e.type === "integer" || e.type === "decimal") return "number";
  if (e.type === "date-month") return "date";
  if (!e.answers?.length) return e.type === "computed" ? "number" : "unknown";
  const labels = new Set(e.answers.filter((a) => !isMissing(a.label)).map((a) => canonLabel(a.label)));
  return labels.size === 2 && labels.has("yes") && labels.has("no") ? "yesno" : "coded";
}

// How much a clear difference in form lowers a text match (an age is not a yes or no question).
function kindFactor(el, src) {
  if (el === "number" && src === "yesno") return 0.6;
  if (el === "date" && src === "yesno") return 0.7;
  if ((el === "yesno" || el === "coded") && src === "number") return 0.7;
  return 1;
}

// Answer words for recoding; "patch" and "patches" match, as do "pill" and "pills".
const answerWords = (s) => words(s).filter((w) => w !== "yes");
const near = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
const within = (ws, pool) => ws.length > 0 && ws.every((w) => pool.some((p) => near(w, p)));
const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const unique = (list) => (list.length === 1 ? list[0] : null);
const jaccard = (a, b) => { const A = new Set(a), B = new Set(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n / (A.size + B.size - n || 1); };
// Among answers holding every source word, the one closest in words, if one is closest.
function closest(label, answers) {
  const ws = answerWords(label);
  const fit = answers.filter((x) => within(ws, answerWords(x.label))).map((x) => [x, jaccard(ws, answerWords(x.label))]).sort((p, q) => q[1] - p[1]);
  return fit.length && (fit.length === 1 || fit[1][1] < fit[0][1]) ? fit[0][0] : null;
}
// Top- or bottom-coded values of a number, such as 60 = "60 years or older".
const capped = (a) => /^\d+$/.test(a.code) && new RegExp(`\\b${a.code}\\b`).test(a.label) && /older|younger|over|under|more|less|above|below/i.test(a.label);

// Proposed recode: same label; for "Yes", the one "Yes, ..." answer the variable's label names; the one answer whose
// words hold all of the source label's words; else blank for missing codes and "?" (set by hand).
export function compareAnswers(element, v) {
  const ek = kindOfElement(element), vk = kindOfVariable(v);
  const answers = element.answers || [];
  const real = v.answers.filter((a) => a.code !== "." && a.label !== "Range of Values");
  const months = real.length === 12 && real.every((a) => MONTHS.test(a.label));
  const recode = [];
  for (const a of real) {
    const c = canonLabel(a.label);
    let to = answers.find((x) => canonLabel(x.label) === c);
    if (!to && c === "yes") {
      const named = answerWords(v.label);
      to = unique(answers.filter((x) => /^yes\b/i.test(x.label) && !/not sure/i.test(x.label) && within(answerWords(x.label), named)));
    }
    if (!to && c !== "yes" && !isMissing(a.label)) to = closest(a.label, answers);
    if (to) recode.push({ from: a.code, fromLabel: a.label, to: String(to.value), toLabel: to.label });
    else if (isMissing(a.label)) recode.push({ from: a.code, fromLabel: a.label, to: "", toLabel: "leave blank" });
    else if ((ek === "number" && capped(a)) || months) recode.push({ from: a.code, fromLabel: a.label, to: a.code, toLabel: "keep" });
    else recode.push({ from: a.code, fromLabel: a.label, to: "?", toLabel: "set by hand" });
  }
  let same;
  if (ek === "number") same = vk === "number" || vk === "unknown" || real.filter((a) => !isMissing(a.label)).every(capped);
  else if (ek === "date") same = vk === "date" || months; // a year alone, or an age, is a different form
  else if (ek === "unknown") same = true;
  else same = real.length === answers.length && real.every((a) => answers.some((x) =>
    String(x.value) === String(a.code).trim() && canonLabel(x.label) === canonLabel(a.label)));
  return { result: same ? "same" : "different", recode };
}

export const recodeText = (recode) => recode.map((r) => `${r.from}->${r.to || "blank"}`).join("; ");

/* ---------- Matching ---------- */

// exemplars: [elementId or "" for a known non-match, variable name or "", text, groups (optional)].
export function buildIndex(knowledge, elements, { all = false } = {}) {
  const targets = elements.filter((e) => all || e.tier === "core");
  const list = [
    ...targets.map((e) => [e.id, "", [e.label, e.question].filter(Boolean).join(" ")]),
    ...knowledge.exemplars.filter(([el]) => !el || targets.some((e) => e.id === el)),
  ];
  const ex = list.map(([el, name, text, groups]) => ({ el, name: String(name).toUpperCase(), f: features(text), groups }));
  const df = new Map();
  for (const x of ex) for (const t of x.f) df.set(t, (df.get(t) || 0) + 1);
  const boost = knowledge.params.boost ?? 1;
  const idf = new Map([...df].map(([t, n]) => [t, (Math.log((ex.length + 1) / (n + 1)) + 1) * (isDomain(t) ? boost : 1)]));
  const idfMax = Math.log(ex.length + 1) + 1;
  const inv = new Map(), byName = new Map();
  ex.forEach((x, i) => {
    let ss = 0;
    for (const t of x.f) { const w = idf.get(t); ss += w * w; (inv.get(t) || inv.set(t, []).get(t)).push([i, w]); }
    x.norm = Math.sqrt(ss) || 1;
    if (x.name) (byName.get(x.name) || byName.set(x.name, []).get(x.name)).push(i);
  });
  const byId = new Map(targets.map((e) => [e.id, e]));
  const kinds = new Map(targets.map((e) => [e.id, kindOfElement(e)]));
  const own = targets.map((e) => [e.id, features(e.label)]);
  const topical = new Set(own.filter(([, f]) => [...f].some((t) => DOMAIN.has(t))).map(([id]) => id));
  const ages = new Set(own.filter(([, f]) => [...f].some((t) => AGE.has(t))).map(([id]) => id));
  return { ex, idf, idfMax, inv, byName, byId, kinds, topical, ages, params: knowledge.params };
}

// Words found in more than a quarter of a file's variables (form names, visit labels) count for less.
export function fileWeights(featureSets) {
  if (featureSets.length < 30) return null;
  const df = new Map();
  for (const f of featureSets) for (const t of f) df.set(t, (df.get(t) || 0) + 1);
  const w = new Map();
  for (const [t, n] of df) if (n / featureSets.length > 0.25) w.set(t, 0.25 / (n / featureSets.length));
  return w;
}

// Every candidate element with its score, best first, and the best known non-match.
export function scoreVariable(index, v, f, weights, { exclude, nameBonus = index.params.nameBonus } = {}) {
  let ss = 0;
  const qw = new Map();
  for (const t of f) { const w = (index.idf.get(t) ?? index.idfMax * index.params.unknown) * (weights?.get(t) ?? 1); qw.set(t, w); ss += w * w; }
  const norm = Math.sqrt(ss) || 1;
  const acc = new Map();
  for (const [t, w] of qw) for (const [i, we] of index.inv.get(t) || []) acc.set(i, (acc.get(i) || 0) + w * we);
  const named = new Set(index.byName.get(String(v.name).toUpperCase()) || []);
  for (const i of named) if (!acc.has(i)) acc.set(i, 0);
  const vk = kindOfVariable(v);
  const offTopic = index.params.offTopic ?? 1;
  const noDomain = ![...f].some((t) => DOMAIN.has(t));
  const noAge = ![...f].some((t) => AGE.has(t)) && !(vk !== "yesno" && vk !== "coded" && f.has("year"));
  const best = new Map();
  let neg = 0;
  for (const [i, dot] of acc) {
    const x = index.ex[i];
    if (exclude && x.groups && x.groups.every((g) => g === exclude)) continue;
    let s = Math.min(1, dot / (norm * x.norm) + (named.has(i) ? nameBonus : 0));
    if (!x.el) { neg = Math.max(neg, s); continue; }
    s *= kindFactor(index.kinds.get(x.el), vk);
    if ((noDomain && index.topical.has(x.el)) || (noAge && index.ages.has(x.el))) s *= offTopic;
    const b = best.get(x.el);
    if (!b || s > b.score) best.set(x.el, { element: x.el, score: s, byName: named.has(i) });
  }
  return { ranked: [...best.values()].sort((a, b) => b.score - a.score), neg };
}

// The suggestion: the best element over the threshold that also beats the best known non-match for core elements.
export function decide(index, scored, { threshold = index.params.threshold, margin = index.params.margin } = {}) {
  for (const c of scored.ranked) {
    if (c.score < threshold) break;
    if (index.byId.get(c.element).tier !== "core" || c.score >= scored.neg + margin) return c;
  }
  return null;
}

// Matches at or above the threshold count; weak ones (from params.weakFloor) are listed apart and never counted.
export function checkStudy(index, variables) {
  const fs = variables.map((v) => features(variableText(v), v.name));
  const weights = fileWeights(fs);
  const matches = [], weak = [];
  variables.forEach((v, i) => {
    const c = decide(index, scoreVariable(index, v, fs[i], weights), { threshold: index.params.weakFloor ?? index.params.threshold });
    if (!c) return;
    const e = index.byId.get(c.element);
    const m = { variable: v, element: e, confidence: Math.round(c.score * 100) / 100, weak: c.score < index.params.threshold,
      matchType: c.byName ? "known name" : "label", ...compareAnswers(e, v) };
    (m.weak ? weak : matches).push(m);
  });
  const byElement = new Map([...index.byId.keys()].map((id) => [id, []]));
  for (const m of matches) byElement.get(m.element.id).push(m);
  for (const list of byElement.values()) list.sort((a, b) => b.confidence - a.confidence);
  const status = new Map([...byElement].map(([id, list]) => [id, !list.length ? "missing" : list.some((m) => m.result === "same") ? "same" : "different"]));
  const questions = [...index.byId.values()].filter((e) => e.tier === "core" && e.type !== "computed");
  weak.sort((a, b) => b.confidence - a.confidence);
  return { matches, weak, byElement, status, coverage: { found: questions.filter((e) => status.get(e.id) !== "missing").length, total: questions.length } };
}

/* ---------- Downloads ---------- */

export function mappingCSV(result, withWeak = false) {
  return toCSV([["source_variable", "source_label", "element_id", "element_label", "match_type", "confidence", "answers", "recode"],
    ...[...result.matches, ...(withWeak ? result.weak : [])].map((m) => [m.variable.name, variableText(m.variable), m.element.id,
      m.element.label, m.weak ? "weak, check it" : m.matchType,
      m.confidence.toFixed(2), m.result === "same" ? "same" : "different", recodeText(m.recode)])]);
}

// Rows of the project's REDCap data dictionary for the core questions a study does not collect, wording unchanged.
// Branching that points at a field left out of the file is cleared, so REDCap accepts the import.
export function missingRedcapCSV(redcapText, missingIds) {
  const rows = parseCSV(redcapText);
  const idOf = (field) => (/^mcde_([a-z]\d+[a-z]?)/.exec(field) || [])[1];
  const keep = rows.filter((r, i) => i === 0 || r[0] === "record_id" || missingIds.has("mcde-" + idOf(r[0])));
  const fields = new Set(keep.slice(1).map((r) => r[0]));
  const cleared = [];
  for (const r of keep.slice(1)) {
    const refs = [...(r[11] || "").matchAll(/\[([a-z0-9_]+)\]/g)].map((m) => m[1]);
    if (refs.some((f) => !fields.has(f))) { cleared.push(r[0]); r[11] = ""; }
  }
  return { csv: toCSV(keep), cleared };
}

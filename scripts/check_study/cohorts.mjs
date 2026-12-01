// Runs Check a study on every public dbGaP data dictionary of large US cohorts of midlife women and writes
// site/check/cohorts.json: per cohort, the core questions it collects with the same or different answers, and the ones
// it does not. Same matcher, knowledge, threshold and core set as the page (site/check/), unchanged. Each dictionary
// file is checked on its own, as a researcher would load it; a core question counts as found if any file has it.
//
//   node scripts/check_study/cohorts.mjs
//
// Missing files are downloaded into scripts/check_study/cache/ (not committed). Public metadata only: variable names,
// descriptions and answer codes, no subject-level data. Rerun after the core set or the matcher changes.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { MATCHER_VERSION, readDictionary, buildIndex, checkStudy, parseCSV } from "../../site/check/match.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = path.join(ROOT, "scripts/check_study/cache");
const OUT = path.join(ROOT, "site/check/cohorts.json");
const FTP = "https://ftp.ncbi.nlm.nih.gov/dbgap/studies/";
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// Found on dbGaP by name on 2026-12-01 (E-utilities, db=gap). No MsFLASH study was found there.
const COHORTS = [
  { id: "swan", name: "Study of Women's Health Across the Nation (SWAN) Repository", study: "phs001470.v1.p1",
    note: "dbGaP holds SWAN's genotyped subset only; SWAN's full public data are at ICPSR, not checked here." },
  { id: "whi", name: "Women's Health Initiative (WHI)", study: "phs000200.v12.p3" },
  { id: "mesa", name: "Multi-Ethnic Study of Atherosclerosis (MESA), women and men", study: "phs000209.v13.p3" },
  { id: "cardia", name: "Coronary Artery Risk Development in Young Adults (CARDIA), women and men", study: "phs000285.v3.p2" },
];

// Matches checked by hand on 2026-12-01 against each variable's dbGaP description and answer codes: the top match of
// every element found, and every match of an element whose top match was not right. [cohort, dataset, variable,
// element, verdict, note]. right: records the element's fact (answers may need a recode); related: same topic, but a
// measure no recode turns into the element; wrong: a different fact.
const SPOT_CHECK = [
  ["swan", "pht008167", "horm0", "mcde-c10", "wrong", "hormone use yes or no: current hormone therapy (c09), not route"],
  ["swan", "pht008168", "hrmuser", "mcde-c10", "wrong", "any hormone use since last visit, birth control included"],
  ["swan", "pht008167", "hotflas0", "mcde-c13", "related", "days with hot flashes in 2 weeks, not bother"],
  ["swan", "pht008167", "niteswe0", "mcde-c13", "related", "days with night sweats in 2 weeks, not bother"],
  ["swan", "pht008168", "HOTFLAS", "mcde-c13", "related", "days with hot flashes in 2 weeks, not bother"],
  ["swan", "pht008168", "NITESWE", "mcde-c13", "related", "days with night sweats in 2 weeks, not bother"],
  ["swan", "pht008167", "VAGINDR0", "mcde-c15", "related", "days with vaginal dryness in 2 weeks, not bother"],
  ["swan", "pht008168", "VAGINDR", "mcde-c15", "related", "days with vaginal dryness in 2 weeks, not bother"],
  ["swan", "pht008167", "status0", "mcde-k01", "right", "SWAN menopausal status"],
  ["swan", "pht008168", "mstatus", "mcde-k01", "right", "SWAN menopausal status, 8 categories"],
  ["swan", "pht008167", "age_fmp", "mcde-k03", "right", "age at final menstrual period"],
  ["swan", "pht008167", "age_fmp_flag", "mcde-k03", "wrong", "how the final period was dated, not an age"],
  ["whi", "pht001007", "BIRTHMC", "mcde-c01", "wrong", "cognitive test item: birth month answered correctly"],
  ["whi", "pht001007", "BIRTHYC", "mcde-c01", "wrong", "cognitive test item: birth year answered correctly"],
  ["whi", "pht001000", "MENSWOD", "mcde-c03", "wrong", "time between first and last period, not the date of the last"],
  ["whi", "pht001000", "MENSWO1Y", "mcde-c05", "related", "ever a year without a period, not 60 days in the past 12 months"],
  ["whi", "pht001000", "MENSREG", "mcde-c06", "wrong", "were periods regular"],
  ["whi", "pht001000", "MENSREGA", "mcde-c06", "wrong", "age at first regular period"],
  ["whi", "pht000998", "HYST", "mcde-c07", "right", "hysterectomy ever"],
  ["whi", "pht003397", "HYSTEREC", "mcde-c07", "right", "hysterectomy"],
  ["whi", "pht000998", "AGEHYST", "mcde-c07", "related", "hysterectomy age group: the age element (c07a), not yes or no"],
  ["whi", "pht000998", "HYSTAGE", "mcde-c07a", "right", "age at hysterectomy in 5-year bands"],
  ["whi", "pht001000", "OOPH", "mcde-c08", "right", "none, one, both, unknown number or part of an ovary"],
  ["whi", "pht001000", "BOOPH", "mcde-c08", "right", "both ovaries removed, yes or no"],
  ["whi", "pht003402", "OVARY", "mcde-c08", "wrong", "ovarian cancer outcome"],
  ["whi", "pht001000", "OOPHA", "mcde-c08a", "right", "age when ovaries removed, 5-year bands"],
  ["whi", "pht002748", "EPPA_X", "mcde-c09", "right", "used estrogen plus progesterone patch; a use window, not current use"],
  ["whi", "pht000990", "PPL_3", "mcde-c09", "right", "used progesterone; a use window, not current use"],
  ["whi", "pht000998", "HORMNW", "mcde-c10", "wrong", "female hormones now: current hormone therapy (c09), not route"],
  ["whi", "pht001011", "TEST", "mcde-c10", "wrong", "testosterone use: a c09 answer, not route"],
  ["whi", "pht000991", "HRPST1YR_4", "mcde-c10", "wrong", "hormone use in the past year, not route; the other 15 c10 matches are the same"],
  ["whi", "pht001000", "MENPSYMP", "mcde-c13", "related", "hot flashes or night sweats, yes or no, not bother"],
  ["whi", "pht001005", "GENHEL", "mcde-c18", "right", "self-rated general health, same five answers"],
  ["whi", "pht001005", "ANXIOUS", "mcde-c19c", "right", "nervous, anxious or on edge; three answer levels"],
  ["whi", "pht002246", "esp_menopause_status_baseline", "mcde-k01", "right", "pre, peri or post"],
  ["whi", "pht001011", "TESTSTAT", "mcde-k01", "wrong", "testosterone use status"],
  ["whi", "pht006212", "DEAD", "mcde-k01", "wrong", "died during an adherence period"],
  ["whi", "pht001000", "MENO", "mcde-k03", "right", "age at menopause"],
  ["whi", "pht006212", "ADHVY", "mcde-k03", "wrong", "visit year of an adherence period"],
  ["whi", "pht002125", "F60SF60", "mcde-k05", "wrong", "dietary fatty acid"],
  ["mesa", "pht001118", "menper2", "mcde-c02", "right", "menstrual period in the past 12 months"],
  ["mesa", "pht001111", "prdsnum1", "mcde-c02", "right", "number of periods in the past 12 months; 0 recodes to No"],
  ["mesa", "pht001121", "prdsnumf", "mcde-c03", "wrong", "number of periods in the past 12 months, not the last period's date"],
  ["mesa", "pht001111", "mnspmo1", "mcde-c03", "right", "month of last period; the year is mnspyr1"],
  ["mesa", "pht001111", "hystrct1", "mcde-c07", "right", "hysterectomy"],
  ["mesa", "pht001111", "hystage1", "mcde-c07a", "right", "age at hysterectomy"],
  ["mesa", "pht001111", "ovaremn1", "mcde-c08", "right", "number of ovaries removed"],
  ["mesa", "pht001111", "ovarem1", "mcde-c08", "right", "surgery to remove ovaries"],
  ["mesa", "pht001111", "ovaage1", "mcde-c08a", "right", "age when ovaries removed"],
  ["mesa", "pht001111", "hrmrep1", "mcde-c10", "wrong", "ever used hormone therapy, not route"],
  ["mesa", "pht001121", "hrmrepcf", "mcde-c10", "wrong", "currently using hormone therapy: the c09 fact, which the matcher lists as missing"],
  ["mesa", "pht001118", "genhel2", "mcde-c18", "right", "self-rated general health, same five answers"],
  ["mesa", "pht001111", "mnpause1", "mcde-k01", "right", "gone through menopause, yes or no"],
  ["mesa", "pht001120", "menochk4", "mcde-k01", "wrong", "skip flag: menopause reported before"],
  ["mesa", "pht001111", "menoage1", "mcde-k03", "right", "age went through menopause"],
  ["mesa", "pht001111", "mnspyr1", "mcde-k03", "wrong", "year of last period: the year half of c03, not an age"],
  ["cardia", "pht001698", "birth_yr", "mcde-c01", "right", "birth year; no month"],
  ["cardia", "pht001840", "F68NDAVG", "mcde-c02", "wrong", "average days between periods; NDMIN and NDMAX are the same"],
  ["cardia", "pht001840", "F68YRGPD", "mcde-c02", "wrong", "birth control used to regulate periods"],
  ["cardia", "pht001704", "D47Q13D", "mcde-c03", "right", "date of last menstrual period"],
  ["cardia", "pht001795", "E53LMPDT", "mcde-c03", "right", "date of last menstrual period"],
  ["cardia", "pht001570", "A09LMPXD", "mcde-c03", "wrong", "whether the date given is exact"],
  ["cardia", "pht001840", "F68MSDMP", "mcde-c05", "related", "3 months or more without a period since age 18"],
  ["cardia", "pht001840", "F68MNREG", "mcde-c06", "wrong", "regular periods in the past 12 months"],
  ["cardia", "pht001569", "A08HYSTR", "mcde-c07", "right", "hysterectomy"],
  ["cardia", "pht001811", "F08HYSTX", "mcde-c07", "wrong", "reason for hysterectomy, free text"],
  ["cardia", "pht001570", "A09NOVRM", "mcde-c08", "right", "no, yes, one or both"],
  ["cardia", "pht001656", "C08NOVRM", "mcde-c08", "right", "number of ovaries removed"],
  ["cardia", "pht001656", "C08HMNOW", "mcde-c10", "wrong", "taking hormones now: the c09 fact, which the matcher lists as missing"],
  ["cardia", "pht001569", "A08HORMN", "mcde-c10", "wrong", "ever taken hormones, not route"],
  ["cardia", "pht001716", "D09MENOP", "mcde-k01", "right", "undergone menopause, yes or no"],
  ["cardia", "pht001840", "F68STOP", "mcde-k01", "wrong", "reason periods stopped: the c06 fact, which the matcher does not find"],
  ["cardia", "pht001840", "F68STPAG", "mcde-k03", "right", "age periods stopped"],
  ["cardia", "pht001569", "A08MENS1", "mcde-k03", "wrong", "age at first period"],
  ["cardia", "pht001840", "F68MPDAT", "mcde-k03", "wrong", "month and year of last period: the c03 fact"],
];

async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": "menopause-cdes" } });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

async function dictionaries(study) {
  const dir = path.join(CACHE, study);
  const base = FTP + study.split(".")[0] + "/" + study + "/pheno_variable_summaries/";
  let names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".data_dict.xml")) : [];
  if (!names.length) {
    const listing = (await get(base)).toString();
    names = [...new Set([...listing.matchAll(/href="([^"/]+\.data_dict\.xml)"/g)].map((m) => m[1]))];
    fs.mkdirSync(dir, { recursive: true });
    for (const n of names) {
      const raw = await get(base + n);
      if (!raw.includes("<data_table")) throw new Error("not a dbGaP data dictionary: " + base + n);
      fs.writeFileSync(path.join(dir, n), raw);
    }
  }
  return names.sort().map((n) => {
    const raw = fs.readFileSync(path.join(dir, n));
    return { name: n, url: base + n, sha256: crypto.createHash("sha256").update(raw).digest("hex"), text: raw.toString("utf8") };
  });
}

// Crosswalk variables of this study that the shipped knowledge learned from (menopausal status, age at menopause).
function inKnowledge(study) {
  const [head, ...rows] = parseCSV(read("evidence/crosswalk/dbgap_menopause_variables.csv"));
  const col = (k) => head.indexOf(k);
  const fam = study.split(".")[0];
  return rows.filter((r) => ["menopausal_status", "age_at_menopause"].includes(r[col("concept")]) &&
    (r[col("parent_study")] || r[col("study")]).split(".")[0] === fam).length;
}

const d = JSON.parse(read("site/data/menopause-cdes.json"));
const knowledge = JSON.parse(read("site/check/knowledge.json"));
const index = buildIndex(knowledge, d.elements);
const core = d.elements.filter((e) => e.tier === "core");
const questions = core.filter((e) => e.type !== "computed").map((e) => e.id);
const computed = core.filter((e) => e.type === "computed").map((e) => e.id);
const cohorts = [];

for (const c of COHORTS) {
  const files = await dictionaries(c.study);
  const byElement = new Map(core.map((e) => [e.id, []]));
  let variables = 0;
  for (const f of files) {
    const vars = readDictionary(f.text).variables;
    variables += vars.length;
    const dataset = (/<data_table id="(pht\d+)/.exec(f.text) || [])[1];
    for (const m of checkStudy(index, vars).matches) byElement.get(m.element.id).push({ dataset, variable: m.variable.name,
      label: m.variable.label, confidence: m.confidence, match: m.matchType, answers: m.result });
  }
  const status = (id) => !byElement.get(id).length ? "missing" : byElement.get(id).some((m) => m.answers === "same") ? "same" : "different";
  const n = (s) => questions.filter((id) => status(id) === s).length;
  const found = questions.length - n("missing");
  console.assert(found === n("same") + n("different"));
  const shown = new Set([...byElement.values()].flat().map((m) => m.dataset + "|" + m.variable));
  const checks = SPOT_CHECK.filter((s) => s[0] === c.id).map(([, dataset, variable, element, verdict, note]) => ({ dataset, variable,
    element, verdict, note, still_matched: byElement.get(element)?.some((m) => m.dataset === dataset && m.variable === variable) ?? false }));
  const current = checks.filter((s) => s.still_matched);
  const tally = (v) => current.filter((s) => s.verdict === v).length;
  // Found questions with at least one match checked right. Elements whose matches were not all checked may be missed.
  const confirmed = questions.filter((id) => current.some((s) => s.element === id && s.verdict === "right"));
  cohorts.push({ id: c.id, name: c.name, study: c.study, ...(c.note ? { note: c.note } : {}),
    url: "https://www.ncbi.nlm.nih.gov/projects/gap/cgi-bin/study.cgi?study_id=" + c.study,
    files: files.length, variables, variables_matched: shown.size,
    core: { total: questions.length, found, same: n("same"), different: n("different"),
      missing: questions.filter((id) => status(id) === "missing"), confirmed_by_hand: confirmed },
    computed_recorded: computed.filter((id) => byElement.get(id).length),
    knowledge_overlap: `${inKnowledge(c.study)} variables of this study (menopausal status, age at menopause) are in the key the matcher was tuned on`,
    spot_check: { checked: current.length, right: tally("right"), related: tally("related"), wrong: tally("wrong"),
      error_rate: current.length ? Math.round((tally("wrong") / current.length) * 1000) / 1000 : null,
      not_right_rate: current.length ? Math.round(((current.length - tally("right")) / current.length) * 1000) / 1000 : null,
      items: checks },
    elements: Object.fromEntries([...byElement].filter(([, l]) => l.length).map(([id, l]) => [id,
      { status: questions.includes(id) ? status(id) : "computed, recorded directly", matches: l.sort((a, b) => b.confidence - a.confidence) }])),
    sources: files.map((f) => ({ file: f.name, url: f.url, sha256: f.sha256 })) });
  console.log(`${c.id} ${c.study}: ${files.length} files, ${variables} variables; core ${found} of ${questions.length} ` +
    `(${n("same")} same, ${n("different")} different), ${confirmed.length} confirmed by hand; spot check ${current.length}: ` +
    `${tally("right")} right, ${tally("related")} related, ${tally("wrong")} wrong` +
    (checks.length > current.length ? `; ${checks.length - current.length} checked matches no longer shown` : ""));
}

fs.writeFileSync(OUT, JSON.stringify({
  about: "Check a study run on every public dbGaP data dictionary of each cohort. Each file is checked on its own with " +
    "the page's matcher and settings; a core question is found if any file has a match shown by default (weak matches " +
    "are not counted), and has the same answers if any matching variable does. Written by scripts/check_study/cohorts.mjs.",
  matcher: MATCHER_VERSION, data_version: d.version, threshold: knowledge.params.threshold,
  not_on_dbgap: ["MsFLASH (Menopause Strategies: Finding Lasting Answers for Symptoms and Health): no dbGaP study found"],
  cohorts,
}, null, 1) + "\n");

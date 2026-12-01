// Check your study page. The file a researcher picks is read here and never sent anywhere; the only requests are
// for this site's own static files below.
import { readDictionary, buildIndex, checkStudy, mappingCSV, missingRedcapCSV } from "./match.js";

const FILES = {
  elements: new URL("../data/menopause-cdes.json", import.meta.url),
  knowledge: new URL("knowledge.json", import.meta.url),
  accuracy: new URL("accuracy.json", import.meta.url),
  redcap: new URL("../downloads/redcap/menopause-cdes-redcap.csv", import.meta.url),
};
const get = (url, as = "json") => fetch(url).then((r) => {
  if (!r.ok) throw new Error("Could not load " + url.pathname.split("/").pop() + " (" + r.status + ")");
  return as === "json" ? r.json() : r.text();
});
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pct = (x) => Math.round(x * 100) + "%";
const STATUS = { same: ["Same answer codes", "st-same"], different: ["Different answer codes", "st-different"], missing: ["Not collected", "st-missing"] };

const ready = Promise.all([get(FILES.elements), get(FILES.knowledge), get(FILES.accuracy), get(FILES.redcap, "text")]);
const indexes = {};
let urls = [];
let last = null;

ready.then(([d, , acc]) => {
  document.querySelectorAll("[data-version]").forEach((el) => (el.textContent = d.version));
  const h = acc.heldout, r2 = acc.history.find((r) => r.run === 2), r4 = acc.history.find((r) => r.run === 4);
  // Lead with the current matcher's test (run 4); runs 2 and 3 scored earlier versions.
  $("accuracy").textContent = `This version was tested on the whole public data dictionaries of ${r4.cohorts} cohorts it was ` +
    `not tuned on (${r4.variables.toLocaleString("en-US")} variables): ${r4.after.right} of its ${r4.after.suggestions} ` +
    `suggestions were right, ${r4.after.related} were on the topic but not the same question, and ${r4.after.wrong} were ` +
    `wrong. It found ${r4.after.found} of the ${r4.after.in_key} core elements those cohorts record, counted cohort by cohort. ` +
    `Earlier versions found ${Math.round(r2.recall * r2.known_matches)} of ${r2.known_matches} known matches in single ` +
    `questionnaire files, and ${h.found} of ${h.known_matches} in a small fresh set. Details: accuracy.json.`;
}).catch((err) => show(`<div class="note"><p>${esc(err.message)}. Reload the page to try again.</p></div>`));

function show(html) { $("out").innerHTML = html; }

get(new URL("cohorts.json", import.meta.url)).then((c) => {
  $("cohort-rows").innerHTML = c.cohorts.map((x) => `<tr><td>${esc(x.name)}</td><td><a href="${esc(x.url)}">${esc(x.study)}</a></td>
    <td class="n">${x.variables.toLocaleString("en-US")}</td><td class="n">${x.core.found} of ${x.core.total}</td>
    <td class="n">${x.spot_check ? `${x.spot_check.right} of ${x.spot_check.checked}` : ""}</td></tr>`).join("");
  $("cohort-notes").textContent = [...c.cohorts.filter((x) => x.note).map((x) => x.note), ...c.not_on_dbgap].join(" ") +
    " Full results: cohorts.json.";
}).catch((err) => { $("cohort-rows").innerHTML = `<tr><td colspan="5">${esc(err.message)}</td></tr>`; });

async function run(text, name) {
  last = { text, name };
  show(`<p class="muted">Reading ${esc(name)}.</p>`);
  const [d, knowledge, , redcap] = await ready;
  const all = $("all").checked;
  indexes[all] ??= buildIndex(knowledge, d.elements, { all });
  const { format, variables } = readDictionary(text);
  if (!variables.length) {
    show(`<div class="note"><p>No variables could be read from ${esc(name)}. The page reads a REDCap data dictionary,
      a dbGaP data dictionary, or a CSV with a column of variable names and a column of labels.</p></div>`);
    return;
  }
  render(checkStudy(indexes[all], variables), { name, format, n: variables.length, redcap, all, weak: $("weak").checked });
}

function matchLine(m) {
  const weak = m.weak ? ", weak: check it" : "";
  const recode = m.recode.length ? `<details><summary>Answers of ${esc(m.variable.name)}</summary>
    <div class="table-wrap"><table><thead><tr><th>Code</th><th>Your answer</th><th>Element value</th><th>Element answer</th></tr></thead>
    <tbody>${m.recode.map((r) => `<tr><td class="n">${esc(r.from)}</td><td>${esc(r.fromLabel)}</td><td class="n">${esc(r.to || "")}</td><td>${esc(r.toLabel)}</td></tr>`).join("")}</tbody></table></div></details>` : "";
  return `<li><p class="var"><span class="mono">${esc(m.variable.name)}</span> ${esc(m.variable.label)}
    <span class="muted small">(${m.matchType}, ${m.confidence.toFixed(2)}${weak}; ${m.result === "same" ? "same answer codes" : m.recode.length ? "different answer codes" : "different form, recode by hand"})</span></p>${recode}</li>`;
}

function elementItem(e, status, list) {
  const [text, cls] = STATUS[status];
  return `<li><div class="head"><a href="../element.html?id=${esc(e.id)}">${esc(e.label)}</a>
    <span class="muted small">${esc(e.id)}</span><span class="tag ${cls}">${text}</span></div>
    ${list.length ? `<ul class="vars">${list.map(matchLine).join("")}</ul>` : ""}</li>`;
}

function render(res, { name, format, n, redcap, all, weak }) {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  const index = indexes[all];
  const core = [...index.byId.values()].filter((e) => e.tier === "core");
  const questions = core.filter((e) => e.type !== "computed");
  const computed = core.filter((e) => e.type === "computed");
  const other = [...index.byId.values()].filter((e) => e.tier !== "core" && res.status.get(e.id) !== "missing");
  const count = (s) => questions.filter((e) => res.status.get(e.id) === s).length;
  const missing = new Set(questions.filter((e) => res.status.get(e.id) === "missing").map((e) => e.id));
  const base = name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-");
  const link = (text, file, label) => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    urls.push(url);
    return `<a class="btn${urls.length > 1 ? " secondary" : ""}" href="${url}" download="${esc(file)}">${label}</a>`;
  };
  const miss = missing.size ? missingRedcapCSV(redcap, missing) : null;
  const item = (e) => elementItem(e, res.status.get(e.id), res.byElement.get(e.id));
  show(`
    <h2 tabindex="-1">Result for ${esc(name)}</h2>
    <p class="muted">${esc(format)}: ${n} variables read, ${res.matches.length} matched to an element.</p>
    <div class="summary card tinted">
      <p class="num">${res.coverage.found} of ${res.coverage.total}</p>
      <p>core questions found: ${count("same")} with the same answer codes, ${count("different")} with different answer codes.
        ${res.coverage.total - res.coverage.found} not collected.</p>
    </div>
    <div class="btn-row">
      ${link(mappingCSV(res, weak), base + "-cde-mapping.csv", "Download the mapping (CSV)")}
      ${miss ? link(miss.csv, base + "-missing-core-redcap.csv", "Download the missing core questions (REDCap)") : ""}
    </div>
    ${miss?.cleared.length ? `<p class="small muted">In the REDCap file, branching on a question your study already asks was
      removed from ${miss.cleared.map((f) => `<span class="mono">${esc(f)}</span>`).join(", ")}; set it to your own variable.</p>` : ""}
    <p class="small muted">Suggestions are a starting point. Check each one, and every recode marked "?", against your codebook.
      ${res.weak.length && !weak ? `${res.weak.length} weak ${res.weak.length > 1 ? "matches are" : "match is"} hidden; tick "Show weak matches" to see them.` : ""}</p>
    <h3>Core questions</h3>
    <ul class="results check-list">${questions.map(item).join("")}</ul>
    <h3>Computed core elements</h3>
    <p class="small muted">The site works these out from the questions. A match here means your study records the result directly.</p>
    <ul class="results check-list">${computed.map(item).join("")}</ul>
    ${all ? `<h3>Supplemental and exploratory elements found</h3>
      ${other.length ? `<ul class="results check-list">${other.map(item).join("")}</ul>` : `<p class="muted">None found.</p>`}` : ""}
    ${weak ? `<h3>Weak matches</h3>
      <p class="small muted">These scored under ${index.params.threshold.toFixed(2)}, so each needs a check against your codebook.
        They do not count toward the score or the REDCap file, and the mapping file marks them "weak".</p>
      ${res.weak.length ? `<ul class="results check-list">${res.weak.map((m) => `<li><div class="head"><a href="../element.html?id=${esc(m.element.id)}">${esc(m.element.label)}</a>
        <span class="muted small">${esc(m.element.id)}</span></div><ul class="vars">${matchLine(m)}</ul></li>`).join("")}</ul>` : `<p class="muted">None found.</p>`}` : ""}`);
  $("out").querySelector("h2").focus({ preventScroll: false });
}

async function load(file) {
  try { await run(await file.text(), file.name); } catch (err) { show(`<div class="note"><p>${esc(err.message)}</p></div>`); }
}

for (const id of ["all", "weak"]) $(id).addEventListener("change", () => last && run(last.text, last.name));
$("file").addEventListener("change", (e) => e.target.files[0] && load(e.target.files[0]));
for (const b of document.querySelectorAll("[data-example]")) {
  b.addEventListener("click", async () => {
    try {
      const url = new URL(b.dataset.example, import.meta.url);
      await run(await get(url, "text"), url.pathname.split("/").pop());
    } catch (err) { show(`<div class="note"><p>${esc(err.message)}</p></div>`); }
  });
}
const drop = $("drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
});

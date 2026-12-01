import { data, esc, tierTag, fail } from "./site.js";
import { spanish } from "./translation.js";

const root = document.getElementById("element");
const WORDING = { verbatim: "Used word for word", adapted: "Adapted", ours: "Written for this project", none: "No wording (named instrument)" };
const LICENSE = {
  "public-domain": "Public domain", "free-use-stated": "Free use stated by the holder", "cc-by-4.0": "CC BY 4.0",
  "free-non-commercial": "Free for non-commercial use", "license-required": "License required", "terms-not-found": "Terms not found",
};
const TYPE = { single: "One answer", multiple: "Any number of answers", integer: "Whole number", decimal: "Number",
  "date-month": "Month and year", text: "Text", file: "File", computed: "Computed", reference: "Licensed questionnaire, named only" };
const link = (id, byId) => `<a href="element.html?id=${esc(id)}">${esc(id)}</a>${byId[id] ? " (" + esc(byId[id].label) + ")" : ""}`;
const pubmed = (r) => `${esc(r.cite)}, <a href="https://pubmed.ncbi.nlm.nih.gov/${esc(r.pmid)}/">PubMed ${esc(r.pmid)}</a>`;
const checked = (v) => (v ? `${esc(v.source)}, ${esc(v.date)}` : "");
const MATCH = { same: "Same question and answers", close: "Close: same concept, different wording, answers or time frame", related: "Related concept" };

function condition(c, byId) {
  const t = byId[c.q];
  if (c.op === "answered") return `${link(c.q, byId)} is answered`;
  const a = t?.answers?.find((x) => x.value === c.value);
  return `${link(c.q, byId)} ${esc(c.op)} ${a ? "“" + esc(a.label) + "”" : esc(c.value)}`;
}

function showIf(s, byId) {
  if (!s) return "Always";
  if (s.any) return "When any of these: " + s.any.map((c) => condition(c, byId)).join("; ");
  if (s.all) return "When all of these: " + s.all.map((c) => condition(c, byId)).join("; ");
  return "When " + condition(s, byId);
}

function codesTable(codes) {
  return `<div class="table-wrap"><table><thead><tr><th scope="col">System</th><th scope="col">Code</th>
    <th scope="col">Name</th><th scope="col">LOINC status</th><th scope="col">Checked in</th></tr></thead><tbody>${codes.map((c) => `<tr><td>${esc(c.system)}</td>
    <td class="n">${esc(c.code)}</td><td>${esc(c.display)}</td><td>${c.status ? esc(c.status.value) : ""}</td><td>${checked(c.verified_in)}</td></tr>`).join("")}</tbody></table></div>`;
}

function crosswalk(rows) {
  return rows.map((r) => {
    if (r.source === "NHANES" || r.source === "NHIS") {
      const cycles = (r.cycles || []).map((c) => `<li><a href="${esc(c.url)}">${esc(c.cycle)}</a>: ${esc(c.variables.join(", "))}${c.note ? ". " + esc(c.note) : ""}</li>`).join("");
      return `<h3>${esc(r.source)}</h3><p>Variables ${esc(r.variables.join(", "))}.${r.note ? " " + esc(r.note) : ""}</p>${cycles ? `<details><summary>By survey cycle</summary><ul>${cycles}</ul></details>` : ""}`;
    }
    if (r.source === "PhenX") {
      return `<h3>PhenX protocol ${esc(r.protocol)}, ${esc(r.name)}</h3><p>Item ${esc(r.item)}: “${esc(r.text)}”${r.note ? ` <span class="muted">(${esc(r.note)})</span>` : ""}</p>
        <p class="small"><a href="${esc(r.url)}">Protocol page</a></p>`;
    }
    return `<h3>dbGaP</h3><p>${esc(r.variables)} variables in ${esc(r.studies)} studies record ${esc(String(r.concept).replace(/_/g, " "))}.</p>`;
  }).join("");
}

function render(d, e) {
  const byId = Object.fromEntries(d.elements.map((x) => [x.id, x]));
  const i = d.elements.indexOf(e);
  const mod = d.modules.find((m) => m.id === e.module);
  const s = e.source;
  let body = `<p class="label"><a href="browse.html?module=${esc(e.module)}">${esc(mod?.title)}</a></p>
    <h1>${esc(e.label)}</h1>
    <p>${tierTag(e.tier)} <span class="muted">${esc(e.id)} · version ${esc(e.version)} (<a href="downloads.html#versions">how versions change</a>) · ${esc(d.domains[e.domain])}</span></p>
    <p>${esc(e.definition)}</p>`;

  if (e.type === "reference") {
    const ins = e.instrument;
    body += `<div class="note"><p>Licensed or terms not found: this questionnaire is named and cited here. Its items are not reproduced.</p></div>
      <dl class="kv"><dt>Instrument</dt><dd>${esc(ins.full_name)} (${esc(ins.name)})</dd>
      <dt>Purpose</dt><dd>${esc(ins.purpose)}</dd>
      ${ins.items ? `<dt>Items</dt><dd>${esc(ins.items)}</dd>` : ""}
      ${ins.recall ? `<dt>Recall period</dt><dd>${esc(ins.recall)}</dd>` : ""}
      ${ins.holder ? `<dt>Holder</dt><dd>${esc(ins.holder)}</dd>` : ""}</dl>`;
  } else {
    body += `<h2>Question</h2>`;
    if (e.group) body += `<p class="muted">${esc(e.group.stem)}</p>`;
    body += `<p class="lede">${esc(e.question)}</p>${e.help ? `<p class="muted">${esc(e.help)}</p>` : ""}`;
    if (e.answers) {
      body += `<h3>Answers</h3><ul class="answers">${e.answers.map((a) => `<li><span class="v">${esc(a.value)}</span> ${esc(a.label)}${a.exclusive ? ' <span class="muted small">(only answer)</span>' : ""}${(a.codes || []).map((c) => ` <span class="muted small">${esc(c.system)} ${esc(c.code)}</span>`).join("")}${a.definition ? `<br><span class="muted small">${esc(a.definition)}</span>` : ""}</li>`).join("")}</ul>`;
    }
    body += `<div id="spanish"></div>`;
  }

  body += `<h2>How to collect</h2><dl class="kv">
    <dt>Answer type</dt><dd>${esc(TYPE[e.type])}${e.result ? " (" + esc(TYPE[e.result]) + ")" : ""}</dd>
    ${e.unit ? `<dt>Unit</dt><dd>${esc(e.unit.label)} <span class="muted">(UCUM ${esc(e.unit.ucum)})</span></dd>` : ""}
    ${"min" in e || "max" in e ? `<dt>Allowed range</dt><dd>${esc(e.min ?? "")} to ${esc(e.max ?? "")}</dd>` : ""}
    <dt>How often</dt><dd>${esc(d.collect[e.collect])}</dd>
    ${e.reading_grade != null ? `<dt>Reading level</dt><dd>Grade ${esc(e.reading_grade.toFixed(1))} <span class="muted">(Flesch-Kincaid, on the question as asked; a guide only)</span></dd>` : ""}
    ${e.survey_module ? `<dt>Survey module</dt><dd>In the short module for national surveys (<a href="downloads.html">downloads</a>)</dd>` : ""}
    ${e.type === "reference" ? "" : `<dt>Ask</dt><dd>${showIf(e.show_if, byId)}</dd>`}
    ${e.computed ? `<dt>Computed from</dt><dd>${e.computed.from.map((x) => link(x, byId)).join(", ")}</dd><dt>Method</dt><dd>${esc(e.computed.method)}${e.computed.redcap_calc ? ` <code>${esc(e.computed.redcap_calc)}</code>` : ""}</dd>` : ""}
    ${e.id.startsWith("mcde-k0") && e.id <= "mcde-k04" ? `<dt>Try it</dt><dd><a href="calculator.html">Stage calculator</a></dd>` : ""}
  </dl>`;

  body += `<h2>Codes</h2>${e.codes.length ? codesTable(e.codes) : ""}${e.codes_note ? `<p class="muted">${esc(e.codes_note)}</p>` : ""}`;

  if (e.cde_repository?.length) {
    body += `<h2>NIH CDE Repository</h2><p class="small muted">Elements in the NIH Common Data Elements Repository that record the same or a similar thing, matched by hand.</p>
      <ul>${e.cde_repository.map((x) => `<li><a href="https://cde.nlm.nih.gov/deView?tinyId=${esc(x.tiny_id)}">${esc(x.name)}</a> <span class="muted">(${esc(x.steward)}, ${esc(x.tiny_id)})</span>: ${esc(MATCH[x.match])}</li>`).join("")}</ul>`;
  }

  body += `<h2>Source and license</h2><dl class="kv">
    <dt>Wording</dt><dd>${esc(WORDING[s.wording])}</dd>
    <dt>Source</dt><dd>${s.url ? `<a href="${esc(s.url)}">${esc(s.name)}</a>` : esc(s.name)}${s.item ? ", item " + esc(s.item) : ""}${s.read_on ? ` <span class="muted">(read ${esc(s.read_on)})</span>` : ""}</dd>
    ${s.note ? `<dt>Note</dt><dd>${esc(s.note)}</dd>` : ""}
    <dt>License</dt><dd>${esc(LICENSE[s.license.status])}${s.license.terms_url ? `, <a href="${esc(s.license.terms_url)}">terms</a>` : ""}${s.license.read_on ? ` <span class="muted">(read ${esc(s.license.read_on)})</span>` : ""}</dd>
    ${s.license.quote ? `<dt>Terms say</dt><dd>“${esc(s.license.quote)}”</dd>` : ""}
  </dl>`;

  body += `<h2>NIH RFI topics</h2><ul>${e.rfi_topics.map((t) => `<li>${esc(d.topics[t])}</li>`).join("")}</ul>`;

  if (e.rodent?.length) {
    body += `<h2>Rodent twin</h2>` + e.rodent.map((r) => `<div class="card" style="margin:16px 0">
      <h3>${esc(r.measure)} <span class="tag tag-plain">${r.status === "live" ? "Tool available" : "Future"}</span></h3>
      <dl class="kv"><dt>Model</dt><dd>${esc(r.model)}</dd><dt>How collected</dt><dd>${esc(r.how)}</dd>
      ${r.tool ? `<dt>Tool</dt><dd>${esc(r.tool)}</dd>` : ""}
      <dt>References</dt><dd>${r.references.map(pubmed).join("<br>")}</dd></dl></div>`).join("");
  }
  if (e.crosswalk?.length) body += `<h2>How public studies record it</h2>${crosswalk(e.crosswalk)}<p class="small"><a href="evidence/">More on the evidence page</a></p>`;
  if (e.references?.length) body += `<h2>References</h2><ul>${e.references.map((r) => `<li>${pubmed(r)}</li>`).join("")}</ul>`;

  const prev = d.elements[i - 1], next = d.elements[i + 1];
  body += `<nav class="btn-row" aria-label="Other elements">
    ${prev ? `<a class="btn secondary" href="element.html?id=${esc(prev.id)}">Previous: ${esc(prev.id)}</a>` : ""}
    <a class="btn secondary" href="browse.html">All elements</a>
    ${next ? `<a class="btn secondary" href="element.html?id=${esc(next.id)}">Next: ${esc(next.id)}</a>` : ""}</nav>`;
  root.innerHTML = body;
  document.title = `${e.label} (${e.id}) | Open Menopause Data Elements`;
}

data()
  .then((d) => {
    const id = new URLSearchParams(location.search).get("id");
    const e = d.elements.find((x) => x.id === id);
    if (!e) {
      root.innerHTML = `<h1>Element not found</h1><p>No element has the id “${esc(id || "")}”. <a href="browse.html">Browse all elements</a>.</p>`;
      return;
    }
    render(d, e);
    spanish(document.getElementById("spanish"), e).catch((err) => console.error(err));
  })
  .catch((err) => fail(root, err));

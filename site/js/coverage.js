import { data, esc, tierTag, fail } from "./site.js";

const root = document.getElementById("coverage");
const REPO = "https://github.com/ConductScience-Foundation/menopause-cdes/blob/main/";
const kindOf = (c) => ("elements" in c ? "elements" : "response" in c ? "response" : "left");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function counts(list) {
  const n = { elements: 0, response: 0, left: 0 };
  list.forEach((c) => n[kindOf(c)]++);
  return n;
}

function answer(c, byId) {
  const note = c.note ? `<p class="why">${esc(c.note)}</p>` : "";
  if (c.elements) {
    return `<ul class="by">${c.elements.map((id) => {
      const e = byId[id];
      return `<li><a href="element.html?id=${esc(id)}">${esc(e.label)}</a> <span class="muted small">${esc(id)}</span>${tierTag(e.tier)}</li>`;
    }).join("")}</ul>${note}`;
  }
  if (c.response) return `<p class="why"><span class="kind kind-response">Written response:</span> ${esc(c.response)}. Not a data element.</p>${note}`;
  return `<p class="why"><span class="kind kind-left">Left out:</span> ${esc(c.left_out)}</p>${note}`;
}

Promise.all([data(), fetch("data/coverage.json").then((r) => {
  if (!r.ok) throw new Error("Could not load data/coverage.json (" + r.status + ")");
  return r.json();
})])
  .then(([d, cov]) => {
    const byId = Object.fromEntries(d.elements.map((e) => [e.id, e]));
    const all = counts(cov.concepts);
    const used = new Set(cov.concepts.flatMap((c) => c.elements || []));
    let html = `<div class="grid grid-3">
      <div class="card tinted"><p class="num">${all.elements}</p><p>of ${cov.concepts.length} concepts map to data elements,
        ${used.size} elements in all.</p></div>
      <div class="card tinted"><p class="num">${all.response}</p><p>are not data elements, such as groups to engage. The written
        response answers them.</p></div>
      <div class="card tinted"><p class="num">${all.left}</p><p>are left out, each with the reason.</p></div></div>
      <p class="small muted">Concepts are the notice's own words, split at the commas in each list
      (<a href="${esc(cov.url)}">${esc(cov.notice)}</a>, read ${esc(cov.read_on)}). The map is
      <a href="${REPO}coverage/notice-concepts.json">coverage/notice-concepts.json</a>; a check fails if a concept is not word
      for word or names an element that does not exist.</p>
      <nav class="btn-row" aria-label="Topics">${Object.entries(cov.topics).map(([n, t]) =>
        `<a class="btn secondary" href="#topic-${n}">${esc(n)}. ${esc(t)}</a>`).join("")}</nav>`;

    for (const [n, title] of Object.entries(cov.topics)) {
      const inTopic = cov.concepts.filter((c) => String(c.topic) === n);
      const k = counts(inTopic);
      html += `<h2 id="topic-${n}">${esc(n)}. ${esc(title)}</h2>
        <p class="muted">${plural(inTopic.length, "concept", "concepts")}: ${k.elements} to elements, ${k.response} in the written
        response, ${k.left} left out.</p>`;
      const lists = [...new Set(inTopic.map((c) => c.list))];
      for (const list of lists) {
        html += `<h3>${esc(list)}</h3><ul class="cov">${inTopic.filter((c) => c.list === list).map((c) =>
          `<li><span class="concept">${esc(c.concept)}</span><div>${answer(c, byId)}</div></li>`).join("")}</ul>`;
      }
    }
    root.innerHTML = html;
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  })
  .catch((err) => fail(root, err));

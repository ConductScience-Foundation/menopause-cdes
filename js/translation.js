// The Spanish text of an element, from data/translations-es.json (built from translations/es.json).
import { esc } from "./site.js";

const DRAFT = "draft, not yet cognitively tested";

export function spanish(el, e) {
  return fetch("data/translations-es.json")
    .then((r) => {
      if (!r.ok) throw new Error("Could not load data/translations-es.json (" + r.status + ")");
      return r.json();
    })
    .then((t) => {
      const tr = t.elements[e.id];
      if (!el || !tr) return;
      const s = tr.source;
      const status = tr.status === DRAFT
        ? `<p class="small"><span class="tag tag-plain">Draft</span> Not yet cognitively tested.${s ? ` Uses wording from <a href="${esc(s.url)}">${esc(s.name)}</a> in part.` : ""}${tr.note ? " " + esc(tr.note) : ""}</p>`
        : `<p class="small"><span class="tag tag-plain">Official</span> Published Spanish wording: <a href="${esc(s.url)}">${esc(s.name)}</a>${s.item ? ", item " + esc(s.item) : ""}${s.read_on ? ` <span class="muted">(read ${esc(s.read_on)})</span>` : ""}.${tr.note ? " " + esc(tr.note) : ""}</p>`;
      const answers = e.answers
        ? `<ul class="answers">${e.answers.map((a) => `<li><span class="v">${esc(a.value)}</span> ${esc(tr.answers[a.value].es)}</li>`).join("")}</ul>`
        : "";
      el.innerHTML = `<h2>In Spanish</h2>${status}<div lang="es">${tr.stem ? `<p class="muted">${esc(tr.stem.es)}</p>` : ""}
        ${tr.question ? `<p class="lede">${esc(tr.question.es)}</p>` : ""}${tr.help ? `<p class="muted">${esc(tr.help.es)}</p>` : ""}${answers}</div>`;
    });
}

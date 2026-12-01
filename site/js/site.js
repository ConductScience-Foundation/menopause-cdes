// Shared helpers: load the JSON bundle once, fill the version, escape text.
let cache;
export function data() {
  cache ??= fetch("data/menopause-cdes.json").then((r) => {
    if (!r.ok) throw new Error("Could not load data/menopause-cdes.json (" + r.status + ")");
    return r.json();
  });
  return cache;
}

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const tierTag = (t) => `<span class="tag tag-${esc(t)}">${esc(t[0].toUpperCase() + t.slice(1))}</span>`;

export function fail(el, err) {
  console.error(err); // so the headless page check sees a page that could not render its data
  el.innerHTML = `<div class="note"><p>${esc(err.message)}. The files are also on the <a href="downloads.html">downloads page</a>.</p></div>`;
}

data()
  .then((d) => document.querySelectorAll("[data-version]").forEach((el) => (el.textContent = d.version)))
  .catch(() => {});

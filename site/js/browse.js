import { data, esc, tierTag, fail } from "./site.js";

const $ = (id) => document.getElementById(id);
const form = $("filters");

function option(select, value, label) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  select.append(o);
}

function haystack(e) {
  const parts = [e.id, e.label, e.question, e.help, e.domain, e.module, e.source?.name, e.source?.item,
    e.instrument?.name, e.instrument?.full_name, ...(e.answers || []).map((a) => a.label),
    ...(e.codes || []).map((c) => c.code + " " + c.display)];
  return parts.filter(Boolean).join(" ").toLowerCase();
}

data()
  .then((d) => {
    const tiers = d.tiers;
    tiers.forEach((t) => option($("tier"), t, t[0].toUpperCase() + t.slice(1)));
    Object.entries(d.domains).forEach(([k, v]) => option($("domain"), k, v));
    d.modules.forEach((m) => option($("module"), m.id, m.title));
    const text = new Map(d.elements.map((e) => [e.id, haystack(e)]));
    const modules = Object.fromEntries(d.modules.map((m) => [m.id, m.title]));

    const params = new URLSearchParams(location.search);
    for (const k of ["q", "tier", "domain", "module"]) if (params.get(k)) form.elements[k].value = params.get(k);

    function render() {
      const f = Object.fromEntries(new FormData(form));
      const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = d.elements.filter((e) =>
        (!f.tier || e.tier === f.tier) && (!f.domain || e.domain === f.domain) && (!f.module || e.module === f.module) &&
        words.every((w) => text.get(e.id).includes(w)));
      $("count").textContent = `${shown.length} of ${d.elements.length} elements`;
      $("results").innerHTML = shown.map((e) => `<li>
        <div class="head"><a href="element.html?id=${esc(e.id)}">${esc(e.label)}</a>
          <span class="muted small">${esc(e.id)}</span> ${tierTag(e.tier)}
          <span class="muted small">${esc(modules[e.module])}${e.type === "reference" ? " · licensed questionnaire, named only" : ""}</span></div>
        <p class="q">${esc(e.question || e.instrument?.purpose || "")}</p></li>`).join("");
      const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
      history.replaceState(null, "", q.toString() ? "?" + q : location.pathname);
    }
    form.addEventListener("input", render);
    render();
  })
  .catch((err) => fail($("results"), err));

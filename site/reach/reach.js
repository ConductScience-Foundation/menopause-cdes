// Reach map: reads data/counties.json and data/map.json, then each state's data/state/XX.json on demand.
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => (n == null ? "No data" : Number(n).toLocaleString("en-US"));
  const pct = (n) => (n == null ? "No data" : `${n.toFixed(1)}%`);
  const RAMP = ["#84b9f3", "#519ced", "#257de0", "#1b64be", "#0e3d7e"]; // blue steps 250-700, validated as an ordinal ramp
  const NODATA = "#e4e6ea";
  const COLOR_BY = {
    women: { label: "Women aged 45 to 64", field: "women_45_64", fmt: num, bins: "q" },
    share: { label: "Share of women who are 45 to 64", field: "women_45_64_share_of_women_pct", fmt: pct, bins: "q" },
    projects: { label: "NIH projects that mention menopause", field: "nih_menopause_projects", fmt: num, bins: [1, 2, 5, 10] },
    sites: { label: "Health center sites", field: "health_center_sites", fmt: num, bins: [1, 2, 5, 10] },
    rural: { label: "Metro or nonmetro", field: "rucc_2023", fmt: (v) => (v >= 4 ? "Nonmetro" : "Metro"), bins: [4] },
    poverty: { label: "Women aged 45 to 64 below poverty", field: "poverty_women_45_64_pct", fmt: pct, bins: "q" },
    depression: { label: "Depression among adults", field: "depression_adj_pct", fmt: pct, bins: "q" },
    sleep: { label: "Short sleep duration among adults", field: "short_sleep_adj_pct", fmt: pct, bins: "q" },
    bp: { label: "High blood pressure among adults", field: "high_blood_pressure_adj_pct", fmt: pct, bins: "q" },
    insurance: { label: "Current lack of health insurance among adults aged 18-64 years", field: "no_health_insurance_adj_pct", fmt: pct, bins: "q" },
  };

  const [data, map] = await Promise.all(["data/counties.json", "data/map.json"].map((u) => fetch(u).then((r) => r.json())));
  const rows = data.rows.map((r) => Object.fromEntries(data.fields.map((f, i) => [f, r[i]])));
  const byFips = Object.fromEntries(rows.map((r) => [r.fips, r]));
  const stateFiles = {};
  const F = data.findings;
  $("#r-version").textContent = data.version;

  // Findings, all from the data file
  const nc = F.no_project_counties, nm = F.nonmetro, hc = F.health_centers_where_no_project, pr = F.projects;
  $("#f1-num").textContent = pct(nc.share_of_women_45_64_pct);
  $("#f1-text").textContent = `of women aged 45 to 64 (${(nc.women_45_64 / 1e6).toFixed(1)} million) live in the ${num(nc.counties)} counties with no NIH project that mentions menopause. The ${num(pr.placed_in_table)} projects are in ${num(rows.length - nc.counties)} counties.`;
  $("#f2-num").textContent = pct(nm.share_of_projects_pct);
  $("#f2-text").textContent = `of projects (${num(nm.projects)}) are in nonmetro counties, where ${pct(nm.share_of_women_45_64_pct)} of women aged 45 to 64 live. ${num(nm.counties_with_a_project)} of ${num(nm.counties)} nonmetro counties have a project.`;
  $("#f3-num").textContent = num(hc.sites);
  $("#f3-text").textContent = `health center sites, ${pct(hc.share_of_placed_sites_pct)} of the ${num(hc.placed_sites)} placed in a county, are in counties with no project.`;
  $("#d-sites").textContent = `Of ${num(hc.sites_in_file)} sites in the file, ${num(hc.sites_without_county)} have no county and ${num(hc.sites_outside_table)} are in US territories and freely associated states outside this table.`;
  $("#d-proj").textContent = `${num(pr.core_projects_found)} core projects matched; ${num(pr.outside_us)} are at organizations outside the US and ${num(pr.us_not_placed)} are NIH intramural projects with no address in RePORTER, so ${num(pr.placed_in_table)} are counted.`;
  $("#top-table tbody").innerHTML = nc.top_by_women_45_64.map((r) =>
    `<tr><td><button class="r-linkbtn" data-f="${r.fips}">${esc(r.county)}, ${esc(byFips[r.fips].state_abbr)}</button></td>
     <td class="r-n">${num(r.women_45_64)}</td><td class="r-n">${num(r.health_center_sites)}</td></tr>`).join("");

  // Map
  const svg = $("#map-svg");
  svg.setAttribute("viewBox", `0 0 ${map.width} ${map.height}`);
  svg.innerHTML = `<g class="c">${Object.entries(map.counties).map(([f, d]) => `<path d="${d}" data-f="${f}"/>`).join("")}</g>` +
    `<g class="s">${Object.entries(map.states).map(([s, d]) => `<path d="${d}" data-s="${s}"/>`).join("")}</g>` +
    `<g class="d"></g><path class="sel" d=""/>`;
  const paths = Object.fromEntries([...svg.querySelectorAll(".c path")].map((p) => [p.dataset.f, p]));
  let view = [0, 0, map.width, map.height];

  function thresholds(cfg) {
    if (cfg.bins !== "q") return cfg.bins;
    const v = rows.map((r) => r[cfg.field]).filter((x) => x != null).sort((a, b) => a - b);
    const t = [0.2, 0.4, 0.6, 0.8].map((q) => v[Math.floor(q * (v.length - 1))]);
    return cfg.fmt === pct ? t.map((x) => Math.round(x * 10) / 10) : t.map((x) => Number(x.toPrecision(2)));
  }
  function binLabels(cfg, t) {
    if (cfg.field === "rucc_2023") return ["Metro (codes 1 to 3)", "Nonmetro (codes 4 to 9)"];
    if (cfg.bins !== "q") return ["0", "1", "2 to 4", "5 to 9", "10 or more"];
    const f = (x) => (cfg.fmt === pct ? `${x.toFixed(1)}%` : num(x));
    return [`Under ${f(t[0])}`, ...t.slice(0, -1).map((x, i) => `${f(x)} to under ${f(t[i + 1])}`), `${f(t[t.length - 1])} or more`];
  }
  function paint() {
    const cfg = COLOR_BY[$("#color-sel").value];
    const t = thresholds(cfg);
    const ramp = t.length === 1 ? [RAMP[1], RAMP[3]] : RAMP;
    for (const r of rows) {
      const v = r[cfg.field];
      const p = paths[r.fips];
      if (p) p.style.fill = v == null ? NODATA : ramp[t.filter((x) => v >= x).length];
    }
    const labels = binLabels(cfg, t);
    const hasNull = rows.some((r) => r[cfg.field] == null);
    $("#map-cap").innerHTML = `<span class="r-ltitle">${esc(cfg.label)}${cfg.bins === "q" ? ", county fifths" : ""}</span>` +
      labels.map((l, i) => `<span class="r-key"><span class="r-sw" style="background:${ramp[i]}"></span>${esc(l)}</span>`).join("") +
      (hasNull ? `<span class="r-key"><span class="r-sw" style="background:${NODATA}"></span>No data</span>` : "") +
      ($("#dots-chk").checked ? `<span class="r-key"><span class="r-sw r-dotsw"></span>County with an NIH menopause project</span>` : "");
    svg.setAttribute("aria-label", `Map of US counties colored by ${cfg.label.toLowerCase()}`);
    dots();
  }
  function dots() {
    const g = svg.querySelector(".d");
    if (!$("#dots-chk").checked) { g.innerHTML = ""; return; }
    const r = (4 * view[2]) / Math.max(svg.clientWidth, 1); // about 8 px across at any zoom
    g.innerHTML = rows.filter((x) => x.nih_menopause_projects > 0 && map.dots[x.fips])
      .map((x) => `<circle cx="${map.dots[x.fips][0]}" cy="${map.dots[x.fips][1]}" r="${r.toFixed(1)}"/>`).join("");
  }
  function zoom(st) {
    svg.querySelectorAll(".s path").forEach((p) => p.classList.toggle("on", p.dataset.s === st));
    if (!st) view = [0, 0, map.width, map.height];
    else {
      const b = svg.querySelector(`.s path[data-s="${st}"]`).getBBox();
      const pad = Math.max(b.width, b.height) * 0.06;
      view = [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad];
    }
    svg.setAttribute("viewBox", view.map((x) => x.toFixed(0)).join(" "));
    dots();
  }

  // Controls
  const states = Object.entries(data.states).sort((a, b) => a[1][1].localeCompare(b[1][1]));
  $("#state-sel").insertAdjacentHTML("beforeend", states.map(([s, [, name]]) => `<option value="${s}">${esc(name)}</option>`).join(""));
  $("#color-sel").innerHTML = Object.entries(COLOR_BY).map(([k, c]) => `<option value="${k}">${esc(c.label)}</option>`).join("");
  function countyOptions(st) {
    const list = (s) => rows.filter((r) => r.fips.startsWith(s)).sort((a, b) => a.county.localeCompare(b.county))
      .map((r) => `<option value="${r.fips}">${esc(r.county)}${st ? "" : `, ${esc(r.state_abbr)}`}</option>`).join("");
    $("#county-sel").innerHTML = `<option value="">Choose a county</option>` +
      (st ? list(st) : states.map(([s, [, name]]) => `<optgroup label="${esc(name)}">${list(s)}</optgroup>`).join(""));
  }
  countyOptions("");
  $("#state-sel").addEventListener("change", (e) => { zoom(e.target.value); countyOptions(e.target.value); });
  $("#color-sel").addEventListener("change", paint);
  $("#dots-chk").addEventListener("change", paint);
  $("#county-sel").addEventListener("change", (e) => e.target.value && select(e.target.value));
  addEventListener("resize", dots);

  // Tooltip and clicks
  const tip = $("#tip");
  svg.addEventListener("pointermove", (e) => {
    const f = e.target.dataset && e.target.dataset.f;
    if (!f || e.pointerType === "touch") { tip.hidden = true; return; }
    const r = byFips[f], cfg = COLOR_BY[$("#color-sel").value];
    tip.innerHTML = `<strong>${esc(r.county)}, ${esc(r.state_abbr)}</strong><br>${esc(cfg.label)}: ${esc(cfg.fmt(r[cfg.field]))}`;
    const box = svg.parentElement.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    tip.hidden = false;
    tip.style.left = `${Math.min(x + 12, box.width - tip.offsetWidth)}px`;
    tip.style.top = `${Math.max(y - tip.offsetHeight - 12, 0)}px`;
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("click", (e) => e.target.dataset.f && select(e.target.dataset.f));
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".r-linkbtn[data-f]");
    if (!b) return;
    const st = b.dataset.f.slice(0, 2);
    $("#state-sel").value = st; zoom(st); countyOptions(st);
    select(b.dataset.f);
    $("#map").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  // County card
  async function select(f) {
    const r = byFips[f];
    if (!r) return;
    svg.querySelector(".sel").setAttribute("d", map.counties[f] || "");
    $("#county-sel").value = f;
    if (location.hash !== `#${f}`) history.replaceState(null, "", `#${f}`);
    const card = $("#card");
    card.innerHTML = `<h3>${esc(r.county)}, ${esc(data.states[f.slice(0, 2)][1])}</h3>
      <p class="r-muted">Rural-Urban Continuum Code ${r.rucc_2023}: ${esc(data.rucc[r.rucc_2023])}</p>
      <dl>
        <dt>Women aged 45 to 64</dt><dd>${num(r.women_45_64)} ± ${num(r.women_45_64_moe)}</dd>
        <dt>Share of women who are 45 to 64</dt><dd>${pct(r.women_45_64_share_of_women_pct)}</dd>
        <dt>Women 45 to 64 below poverty</dt><dd>${pct(r.poverty_women_45_64_pct)}</dd>
        <dt>All people below poverty</dt><dd>${pct(r.poverty_all_pct)}</dd>
        <dt>Depression among adults</dt><dd>${pct(r.depression_adj_pct)}</dd>
        <dt>Short sleep duration among adults</dt><dd>${pct(r.short_sleep_adj_pct)}</dd>
        <dt>High blood pressure among adults</dt><dd>${pct(r.high_blood_pressure_adj_pct)}</dd>
        <dt>Current lack of health insurance, adults 18-64</dt><dd>${pct(r.no_health_insurance_adj_pct)}</dd>
      </dl>
      <p class="r-sub">Adult health measures: CDC PLACES 2025, age-adjusted.</p>
      <h4>NIH projects that mention menopause, FY2022-2026: ${num(r.nih_menopause_projects)}</h4><div id="c-proj"></div>
      <h4>Health center sites: ${num(r.health_center_sites)}</h4><div id="c-sites"></div>`;
    if (card.getBoundingClientRect().top > innerHeight) card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const st = f.slice(0, 2);
    try {
      stateFiles[st] ||= await fetch(`data/state/${st}.json`).then((x) => x.json());
    } catch {
      $("#c-sites").innerHTML = `<p class="r-muted">Could not load this state's list. Reload the page to try again.</p>`;
      return;
    }
    if ($("#county-sel").value !== f) return; // another county was chosen meanwhile
    const s = stateFiles[st];
    const proj = s.projects[f] || [];
    $("#c-proj").innerHTML = proj.length ? `<ul>${proj.map(([id, core, title, org, fy0, fy1, inTitle]) =>
      `<li><a href="https://reporter.nih.gov/project-details/${id}">${esc(title)}</a>
        <span class="r-sub">${esc(org)}, ${core}, FY${fy0 === fy1 ? fy0 : `${fy0}-${fy1}`}${inTitle ? '<span class="r-tag">menopause in title</span>' : ""}</span></li>`).join("")}</ul>`
      : `<p class="r-muted">None at an organization in this county.</p>`;
    const sites = s.sites[f] || [];
    const li = ([name, city, type, hcn]) => `<li>${esc(name)}<span class="r-sub">${esc(city)}${type !== "Permanent" ? `, ${esc(type.toLowerCase())}` : ""}. ${esc(s.health_centers[hcn] || "")}</span></li>`;
    const SHOW = 10;
    $("#c-sites").innerHTML = sites.length ? `<ul>${sites.slice(0, SHOW).map(li).join("")}</ul>` +
      (sites.length > SHOW ? `<button class="r-more" type="button">Show all ${num(sites.length)} sites</button>` : "")
      : `<p class="r-muted">None listed by HRSA in this county.</p>`;
    const more = $("#c-sites .r-more");
    if (more) more.addEventListener("click", () => { $("#c-sites ul").innerHTML = sites.map(li).join(""); more.remove(); });
  }

  paint();
  const h = location.hash.slice(1);
  if (byFips[h]) { $("#state-sel").value = h.slice(0, 2); zoom(h.slice(0, 2)); countyOptions(h.slice(0, 2)); select(h); }
})();

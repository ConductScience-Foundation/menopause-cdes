import { data, esc, fail } from "./site.js";
import { stage } from "./stage.js";

// Display order: c22 (age at the last period) follows c03, which it stands in for; smoking sets the age convention.
const IDS = ["mcde-c01", "mcde-c02", "mcde-c03", "mcde-c22", "mcde-c04", "mcde-c05", "mcde-c06", "mcde-c07", "mcde-c07a",
  "mcde-c08", "mcde-c08a", "mcde-c09", "mcde-c10", "mcde-c20", "mcde-c21", "mcde-s65", "mcde-s66"];
const form = document.getElementById("calc");
const out = document.getElementById("result");
const now = new Date();
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`; // local month, not UTC

function field(e) {
  const help = e.help ? `<span class="hint" id="${e.id}-hint">${esc(e.help)}</span>` : "";
  const described = e.help ? ` aria-describedby="${e.id}-hint"` : "";
  if (e.type === "single" || e.type === "multiple") {
    const kind = e.type === "single" ? "radio" : "checkbox";
    const opts = e.answers.map((a) => `<label class="choice"><input type="${kind}" name="${e.id}" value="${a.value}"${a.exclusive ? " data-exclusive" : ""}> ${esc(a.label)}</label>`).join("");
    return `<fieldset class="field" data-id="${e.id}"${described}><legend>${esc(e.question)}</legend>${help}${opts}</fieldset>`;
  }
  const input = e.type === "date-month"
    ? `<input id="${e.id}" name="${e.id}" type="month" placeholder="YYYY-MM" pattern="[0-9]{4}-[0-9]{2}"${described}>`
    : `<input id="${e.id}" name="${e.id}" type="number" inputmode="numeric" min="${e.min ?? ""}" max="${e.max ?? ""}"${described}>`;
  return `<div class="field" data-id="${e.id}"><label for="${e.id}">${esc(e.question)}</label>${help}${input}</div>`;
}

function read(e) {
  if (e.type === "multiple") return [...form.querySelectorAll(`input[name="${e.id}"]:checked`)].map((x) => +x.value);
  if (e.type === "single") {
    const x = form.querySelector(`input[name="${e.id}"]:checked`);
    return x ? +x.value : undefined;
  }
  const v = form.elements[e.id].value.trim();
  if (!v) return undefined;
  return e.type === "integer" ? (Number.isInteger(+v) ? +v : undefined) : v;
}

function test(c, answers) {
  const v = answers[c.q];
  const given = v !== undefined && !(Array.isArray(v) && !v.length);
  if (c.op === "answered" || c.op === "unanswered") return given === (c.op === "answered");
  if (Array.isArray(v)) return c.op === "=" && v.includes(c.value);
  if (v === undefined) return false;
  return { "=": v === c.value, ">=": v >= c.value, "<=": v <= c.value, ">": v > c.value, "<": v < c.value }[c.op];
}

function visible(e, answers) {
  const s = e.show_if;
  if (!s) return true;
  if (s.any) return s.any.some((c) => test(c, answers));
  if (s.all) return s.all.every((c) => test(c, answers));
  return test(s, answers);
}

data()
  .then((d) => {
    const els = IDS.map((id) => d.elements.find((e) => e.id === id));
    const byId = Object.fromEntries(d.elements.map((e) => [e.id, e]));
    form.innerHTML = `<div class="field"><label for="asof">Month these answers describe</label>
      <span class="hint" id="asof-hint">Usually this month.</span>
      <input id="asof" name="asof" type="month" value="${thisMonth}" aria-describedby="asof-hint"></div>` +
      els.map(field).join("") +
      `<div class="btn-row"><button class="btn secondary" type="reset">Clear answers</button></div>`;

    function update() {
      const answers = {};
      for (const e of els) {
        const shown = visible(e, answers);
        form.querySelector(`[data-id="${e.id}"]`).hidden = !shown;
        if (shown) {
          const v = read(e);
          if (v !== undefined) answers[e.id] = v;
        }
      }
      if (Object.keys(answers).length === 0) {
        out.innerHTML = `<p class="muted">Answer the questions to see a stage.</p>`;
        return;
      }
      let r;
      try {
        r = stage(answers, form.elements.asof.value || thisMonth);
      } catch (err) {
        out.innerHTML = `<p>Enter the month as YYYY-MM.</p>`;
        return;
      }
      const facts = [];
      if (r.type) facts.push(`<dt>Menopause type</dt><dd>${esc(r.type.label)}</dd>`);
      if (r.ageAtMenopause !== null) facts.push(`<dt>Age at menopause</dt><dd>${r.ageAtMenopause}</dd>`);
      if (r.yearsSinceMenopause !== null) facts.push(`<dt>Years since menopause</dt><dd>${r.yearsSinceMenopause}</dd>`);
      if (r.convention) facts.push(`<dt>Postmenopausal by age convention (not STRAW+10)</dt><dd>${esc(r.convention.label)}</dd>`);
      out.innerHTML = `<p class="stage">${esc(r.stage.label)}</p>
        ${r.reasons.length ? `<div class="note"><p>Bleeding cannot be used for staging because of: ${r.reasons.map((x) => esc(x.label.toLowerCase())).join("; ")}.</p></div>` : ""}
        ${facts.length ? `<dl class="kv">${facts.join("")}</dl>` : ""}
        ${r.notes.map((n) => `<p>${esc(n)}</p>`).join("")}
        ${r.missing.length ? `<p class="muted">Still needed: ${r.missing.map((id) => esc(byId[id]?.label || id)).join("; ")}.</p>` : ""}`;
    }

    form.addEventListener("change", (ev) => {
      // An exclusive answer ("Don't know") clears the others, and the others clear it.
      const t = ev.target;
      if (t.type === "checkbox" && t.checked) {
        for (const o of form.querySelectorAll(`input[name="${t.name}"]`)) {
          if (o !== t && (t.hasAttribute("data-exclusive") || o.hasAttribute("data-exclusive"))) o.checked = false;
        }
      }
      update();
    });
    form.addEventListener("input", update);
    form.addEventListener("reset", () => setTimeout(update));
    update();
  })
  .catch((err) => fail(form, err));

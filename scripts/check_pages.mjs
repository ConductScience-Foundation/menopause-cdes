// Headless page check: serves site/ under /menopause-cdes/ (as on GitHub Pages) and loads every page at 375, 768
// and 1440 px in Chrome headless shell over the DevTools protocol. No dependencies beyond Node 22+.
//
//   node scripts/check_pages.mjs [--shots DIR]
//
// Browser: CHROME_HEADLESS_SHELL, or ~/bin/chrome-headless-shell/chrome-headless-shell(.exe). Use the headless
// shell, not a full Chrome or Edge install.
// Checks: no sideways scroll; links, buttons, inputs and summaries at least 44 by 44 px (links inside running text
// are exempt); every form control has a label; images have alt text; same-site links resolve; scripts load only
// from this site and styles only from this site or Google Fonts; no script errors or failed same-site requests;
// and the browse search, element pages and stage calculator work.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "site");
const BASE = "/menopause-cdes/";
const WIDTHS = [375, 768, 1440];
const OPTIONAL = ["evidence/", "reach/", "pooled/"]; // built by other workstreams; checked when present
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".csv": "text/csv", ".svg": "image/svg+xml", ".png": "image/png", ".md": "text/plain" };

function resolve(urlPath) {
  if (!urlPath.startsWith(BASE)) return null;
  let p = path.join(SITE, decodeURIComponent(urlPath.slice(BASE.length)));
  if (!p.startsWith(SITE)) return null;
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  return fs.existsSync(p) ? p : null;
}

const server = http.createServer((req, res) => {
  const file = resolve(new URL(req.url, "http://x").pathname);
  if (!file) return res.writeHead(404).end("not found");
  const body = fs.readFileSync(file);
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const exe = process.env.CHROME_HEADLESS_SHELL ||
  path.join(os.homedir(), "bin", "chrome-headless-shell", "chrome-headless-shell" + (process.platform === "win32" ? ".exe" : ""));
if (!/headless[-_]shell/i.test(path.basename(exe)) || !fs.existsSync(exe)) {
  console.error("Chrome headless shell not found at " + exe + ". Set CHROME_HEADLESS_SHELL.");
  process.exit(2);
}
const profile = path.join(os.tmpdir(), "mcde-headless-profile");
const chrome = spawn(exe, ["--remote-debugging-port=0", "--user-data-dir=" + profile, "--no-first-run",
  "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolveUrl, reject) => {
  let buf = "";
  const t = setTimeout(() => reject(new Error("headless shell did not start")), 20000);
  chrome.stderr.on("data", (d) => {
    buf += d;
    const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
    if (m) { clearTimeout(t); resolveUrl(m[1]); }
  });
  chrome.on("exit", (c) => reject(new Error("headless shell exited " + c)));
});

// Minimal DevTools protocol client.
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 0;
const pending = new Map();
const listeners = new Set();
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: ok, reject: no } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? no(new Error(msg.error.message)) : ok(msg.result);
  } else listeners.forEach((f) => f(msg));
};
const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
  const id = ++nextId;
  pending.set(id, { resolve: ok, reject: no });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const s = (method, params) => send(method, params, sessionId);
await s("Page.enable");
await s("Runtime.enable");
await s("Network.enable");
let events = [];
listeners.add((m) => { if (m.sessionId === sessionId) events.push(m); });

const evaluate = async (expr) => {
  const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(expr, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await evaluate(expr).catch(() => false)) return true;
    await sleep(100);
  }
  return false;
}

const AUDIT = `(() => {
  const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, small: [], unlabeled: [], noalt: [], links: [], scripts: [], styles: [] };
  const textParents = new Set(["P", "LI", "DD", "TD", "TH", "SPAN", "FIGCAPTION", "SMALL", "STRONG", "EM", "DT", "CAPTION"]);
  const name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).join(".") : "") + " " + JSON.stringify((el.textContent || el.value || "").trim().slice(0, 40));
  for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary")) {
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || el.closest("[hidden]") || el.getClientRects().length === 0) continue;
    if (el.classList.contains("skip")) continue;
    const box = (el.type === "radio" || el.type === "checkbox") ? (el.closest("label") || el) : el;
    const r = box.getBoundingClientRect();
    const inText = el.tagName === "A" && st.display === "inline" && textParents.has(el.parentElement.tagName);
    if (!inText && (r.height < 43.5 || r.width < 43.5)) out.small.push(name(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    if (["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) {
      const labelled = el.closest("label") || (el.id && document.querySelector('label[for="' + el.id + '"]')) || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
      if (!labelled) out.unlabeled.push(name(el));
    }
  }
  for (const img of document.querySelectorAll("img")) if (!img.hasAttribute("alt")) out.noalt.push(img.src);
  for (const svg of document.querySelectorAll("svg")) if (!svg.closest("[aria-hidden=true]") && !svg.getAttribute("aria-label") && !svg.querySelector("title") && !svg.getAttribute("role")) out.noalt.push("svg without a name");
  out.links = [...document.querySelectorAll("a[href]")].map((a) => a.href);
  out.scripts = [...document.querySelectorAll("script[src]")].map((x) => x.src);
  out.styles = [...document.querySelectorAll("link[rel=stylesheet]")].map((x) => x.href);
  return out;
})()`;

const pages = ["index.html", "coverage.html", "browse.html", "browse.html?tier=core", "element.html?id=mcde-c02", "element.html?id=mcde-k01",
  "element.html?id=mcde-s37", "element.html?id=mcde-s50", "element.html?id=mcde-x13", "element.html?id=nope",
  "calculator.html", "downloads.html", "about.html", "check/"];
const skipped = [];
for (const o of OPTIONAL) (fs.existsSync(path.join(SITE, o, "index.html")) ? pages.push(o) : skipped.push(o));

const problems = [];
const linkSet = new Set();
const fail = (where, what) => problems.push(`${where}: ${what}`);
const READY = `document.readyState === "complete" && !document.body.innerText.includes("Loading the") &&
  [...document.querySelectorAll("[data-version]")].every((x) => x.textContent !== "0.0.0")`;

for (const width of WIDTHS) {
  await s("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  for (const p of pages) {
    const where = `${p} @${width}`;
    events = [];
    await s("Page.navigate", { url: origin + BASE + p });
    if (!(await waitFor(READY))) fail(where, "page did not finish loading its data");
    await sleep(150);
    for (const m of events) {
      if (m.method === "Runtime.exceptionThrown") fail(where, "script error: " + m.params.exceptionDetails.exception?.description?.split("\n")[0]);
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") fail(where, "console error: " + m.params.args.map((a) => a.value ?? a.description).join(" "));
      if (m.method === "Network.responseReceived" && m.params.response.url.startsWith(origin) && m.params.response.status >= 400)
        fail(where, `HTTP ${m.params.response.status} for ${m.params.response.url.slice(origin.length)}`);
      if (m.method === "Network.loadingFailed" && !m.params.canceled) fail(where, "request failed: " + m.params.errorText);
    }
    const a = await evaluate(AUDIT);
    if (a.overflow > 0) fail(where, `sideways scroll of ${a.overflow} px`);
    a.small.forEach((x) => fail(where, "target under 44 px: " + x));
    a.unlabeled.forEach((x) => fail(where, "control without a label: " + x));
    a.noalt.forEach((x) => fail(where, "image without alt text: " + x));
    a.scripts.filter((u) => !u.startsWith(origin)).forEach((u) => fail(where, "script from another site: " + u));
    a.styles.filter((u) => !u.startsWith(origin) && !u.startsWith("https://fonts.googleapis.com/")).forEach((u) => fail(where, "stylesheet from another site: " + u));
    a.links.filter((u) => u.startsWith(origin)).forEach((u) => linkSet.add(u.split("#")[0]));
    if (p.startsWith("element.html?id=mcde")) {
      const h1 = await evaluate(`document.querySelector("h1")?.textContent || ""`);
      if (!h1 || h1 === "Element not found") fail(where, "element did not render");
    }
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      const img = await s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      fs.writeFileSync(path.join(shots, `${p.replace(/[^a-z0-9]+/gi, "_")}-${width}.png`), Buffer.from(img.data, "base64"));
    }
  }
}

// Behaviour checks at phone width.
await s("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 1, mobile: true });
await s("Page.navigate", { url: origin + BASE + "browse.html" });
await waitFor(READY);
const before = await evaluate(`document.querySelectorAll("#results li").length`);
await evaluate(`(() => { const q = document.getElementById("q"); q.value = "estradiol"; q.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const after = await evaluate(`document.querySelectorAll("#results li").length`);
if (!(before > 100 && after > 0 && after < before)) fail("browse.html", `search did not filter (${before} then ${after})`);

await s("Page.navigate", { url: origin + BASE + "calculator.html" });
await waitFor(`!!document.querySelector('input[name="mcde-c02"]')`);
const setAnswers = (pairs) => evaluate(`(() => {
  const f = document.getElementById("calc");
  f.elements.asof.value = "2026-11";
  for (const [name, value] of ${JSON.stringify(pairs)}) {
    const radio = f.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (radio) radio.checked = true; else f.elements[name].value = value;
    f.dispatchEvent(new Event("change"));
  }
  return document.querySelector("#result .stage")?.textContent || "";
})()`);
const cases = [
  [[["mcde-c01", "1972-03"], ["mcde-c02", "0"], ["mcde-c03", "2020-05"], ["mcde-c06", "1"], ["mcde-c07", "0"], ["mcde-c08", "0"], ["mcde-c09", "0"]], "+1c or +2"],
  [[["mcde-c07", "1"]], "Cannot be determined from bleeding"],
  [[["mcde-c07", "0"], ["mcde-c02", "1"], ["mcde-c03", "2026-10"], ["mcde-c04", "1"], ["mcde-c05", "0"]], "Early menopausal transition"],
];
for (const [pairs, want] of cases) {
  const got = await setAnswers(pairs);
  if (!got.includes(want)) fail("calculator.html", `expected "${want}", got "${got}"`);
}

// Same-site links resolve.
for (const u of linkSet) {
  const rel = new URL(u).pathname.slice(BASE.length);
  if (OPTIONAL.some((o) => rel.startsWith(o)) && skipped.some((o) => rel.startsWith(o))) continue;
  const r = await fetch(u, { method: "HEAD" });
  if (r.status !== 200) fail("links", `${r.status} for ${new URL(u).pathname}`);
}

ws.close();
chrome.kill();
server.close();
for (const p of problems) console.log(p);
if (skipped.length) console.log(`Not in this branch, links to them skipped: ${skipped.join(", ")}`);
console.log(`${pages.length} pages at ${WIDTHS.join(", ")} px, ${linkSet.size} same-site links: ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);

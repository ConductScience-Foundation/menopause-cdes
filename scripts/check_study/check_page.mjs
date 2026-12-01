// Headless check of the "Check your study" page with results on screen, at 375, 768 and 1440 px:
// every example button and a picked file (the project's own REDCap dictionary, which must cover 24 of 24) render a
// result (MESA once more with "Show weak matches" ticked), every control is at least 44 px and labelled, nothing scrolls
// sideways, weak matches appear only when asked for, the downloads are local blob links,
// and no request leaves this site after the page has loaded. No dependencies beyond Node 22+.
//
//   node scripts/check_study/check_page.mjs [--shots DIR]
//
// Browser: CHROME_HEADLESS_SHELL, or ~/bin/chrome-headless-shell/chrome-headless-shell(.exe), as for check_pages.mjs.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SITE = path.join(ROOT, "site");
const BASE = "/menopause-cdes/";
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".csv": "text/csv", ".xml": "application/xml" };

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let p = rel.startsWith(BASE) ? path.join(SITE, rel.slice(BASE.length)) : "";
  if (p && fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!p || !p.startsWith(SITE) || !fs.existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }).end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const exe = process.env.CHROME_HEADLESS_SHELL ||
  path.join(os.homedir(), "bin", "chrome-headless-shell", "chrome-headless-shell" + (process.platform === "win32" ? ".exe" : ""));
if (!/headless[-_]shell/i.test(path.basename(exe)) || !fs.existsSync(exe)) { console.error("Chrome headless shell not found at " + exe); process.exit(2); }
const chrome = spawn(exe, ["--remote-debugging-port=0", "--user-data-dir=" + path.join(os.tmpdir(), "mcde-check-profile"),
  "--no-first-run", "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((ok, no) => {
  let buf = "";
  chrome.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) ok(m[1]); });
  chrome.on("exit", (c) => no(new Error("headless shell exited " + c)));
});
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pending = new Map();
let events = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { const [ok, no] = pending.get(msg.id); pending.delete(msg.id); msg.error ? no(new Error(msg.error.message)) : ok(msg.result); }
  else events.push(msg);
};
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { pending.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const s = (m, p) => send(m, p, sessionId);
for (const d of ["Page", "Runtime", "Network", "DOM"]) await s(d + ".enable");
const evaluate = async (expr) => {
  const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expr).catch(() => false)) return true; await sleep(100); } return false; };

const AUDIT = `(() => {
  const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, small: [], unlabeled: [], blobs: 0, downloads: 0 };
  const textParents = new Set(["P", "LI", "DD", "TD", "TH", "SPAN", "FIGCAPTION", "SMALL", "STRONG", "EM", "DT", "CAPTION"]);
  for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary")) {
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || el.closest("[hidden]") || el.getClientRects().length === 0 || el.classList.contains("skip")) continue;
    const box = el.type === "checkbox" ? (el.closest("label") || el) : el;
    const r = box.getBoundingClientRect();
    const inText = el.tagName === "A" && st.display === "inline" && textParents.has(el.parentElement.tagName);
    if (!inText && (r.height < 43.5 || r.width < 43.5)) out.small.push(el.tagName + " " + (el.textContent || "").trim().slice(0, 40) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    if (["INPUT", "SELECT"].includes(el.tagName) && !(el.closest("label") || document.querySelector('label[for="' + el.id + '"]'))) out.unlabeled.push(el.id);
  }
  for (const a of document.querySelectorAll("a[download]")) { out.downloads++; if (a.href.startsWith("blob:")) out.blobs++; }
  out.coverage = document.querySelector("#out .num")?.textContent || "";
  out.weak = [...document.querySelectorAll("#out h3")].some((h) => h.textContent === "Weak matches");
  return out;
})()`;

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);
const redcap = path.join(ROOT, "exports", "redcap", "menopause-cdes-redcap.csv");
const runs = [
  ["NHANES example", `document.querySelectorAll("[data-example]")[0].click()`],
  ["MESA example", `document.querySelectorAll("[data-example]")[1].click()`],
  ["WHI example", `document.querySelectorAll("[data-example]")[2].click()`],
  ["SWAN example", `document.querySelectorAll("[data-example]")[3].click()`],
  ["picked REDCap file", null],
  ["MESA with weak matches", `document.getElementById("weak").checked = true; document.querySelectorAll("[data-example]")[1].click()`],
];
for (const width of [375, 768, 1440]) {
  await s("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await s("Page.navigate", { url: origin + BASE + "check/" });
  if (!(await waitFor(`document.readyState === "complete" && document.querySelector("[data-version]").textContent !== "0.0.0" && document.getElementById("accuracy").textContent !== ""`)))
    fail(`@${width}`, "page did not load its data");
  await sleep(300);
  for (const [name, click] of runs) {
    const where = `${name} @${width}`;
    events = [];
    await evaluate(`document.getElementById("out").innerHTML = ""`);
    if (click) await evaluate(click);
    else {
      const { root } = await s("DOM.getDocument");
      const { nodeId } = await s("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
      await s("DOM.setFileInputFiles", { nodeId, files: [redcap] });
    }
    if (!(await waitFor(`!!document.querySelector("#out .num")`))) { fail(where, "no result"); continue; }
    await sleep(200);
    for (const m of events) {
      if (m.method === "Network.requestWillBeSent" && !m.params.request.url.startsWith(origin) && !m.params.request.url.startsWith("blob:") && !m.params.request.url.startsWith("data:"))
        fail(where, "request to another site: " + m.params.request.url);
      if (m.method === "Runtime.exceptionThrown") fail(where, "script error: " + m.params.exceptionDetails.exception?.description?.split("\n")[0]);
      if (m.method === "Network.responseReceived" && m.params.response.status >= 400) fail(where, `HTTP ${m.params.response.status} for ${m.params.response.url}`);
    }
    const a = await evaluate(AUDIT);
    if (a.overflow > 0) fail(where, `sideways scroll of ${a.overflow} px`);
    a.small.forEach((x) => fail(where, "target under 44 px: " + x));
    a.unlabeled.forEach((x) => fail(where, "control without a label: " + x));
    if (!a.downloads || a.blobs !== a.downloads) fail(where, `downloads ${a.blobs} of ${a.downloads} are local blob links`);
    if (a.weak !== name.includes("weak")) fail(where, a.weak ? "weak matches shown without asking" : "weak matches not shown");
    if (!click && a.coverage !== "24 of 24") fail(where, `the project's own REDCap dictionary covers ${a.coverage}, not 24 of 24`);
    console.log(`${where}: ${a.coverage}`);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      const img = await s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      fs.writeFileSync(path.join(shots, `${name.replace(/\W+/g, "_")}-${width}.png`), Buffer.from(img.data, "base64"));
    }
  }
}
ws.close();
chrome.kill();
server.close();
problems.forEach((p) => console.log(p));
console.log(`check page with results: ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);

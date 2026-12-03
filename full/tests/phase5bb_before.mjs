import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5bb");
const names = ["nation", "states", "cities", "lenses", "sources"];
const production = {};
for (const name of names) {
  const text = await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8");
  production[name] = { text, json: JSON.parse(text), sha256: createHash("sha256").update(text).digest("hex") };
}
const results = [], historyResults = [], consoleErrors = [], failedRequests = [];
let browser, browserVersion = null, failure = null;
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function snapshot(page) {
  return page.evaluate(() => ({
    hash: location.hash, history: history.length,
    open: window.__app.pedia.isOpen, page: window.__app.pedia.page,
    state: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    focus: document.activeElement?.id || document.activeElement?.dataset?.slug || document.activeElement?.tagName,
  }));
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "before-desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  for (const name of names) {
    const response = await page.request.get(`${base}/data/${name}.json`);
    check(`before local HTTP serves byte-identical ${name}.json`, response.ok() && await response.text() === production[name].text, production[name].sha256);
  }
  await ready(page, `${base}/#page=yields`);
  const before = await page.evaluate(() => {
    const body = document.getElementById("pedia-body");
    return {
      hash: location.hash, page: window.__app.pedia.page, text: body.innerText,
      yieldRows: body.querySelectorAll("tbody tr").length,
      catalogEntries: body.querySelectorAll("[data-yield-stat]").length,
      rankingRows: body.querySelectorAll("[data-yield-rank]").length,
      sourceLinks: body.querySelectorAll("[data-yield-source]").length,
      mapLinks: body.querySelectorAll("[data-yield-link]").length,
      tables: body.querySelectorAll("table").length,
    };
  });
  const expectedLabels = production.nation.json.yields.map((row) => row.label);
  check("before Yields is only the five static yield definitions", before.page === "yields" && before.tables === 1
    && before.yieldRows === 5 && before.catalogEntries === 0 && before.rankingRows === 0
    && expectedLabels.every((label) => before.text.includes(label)), { ...before, text: undefined });
  check("before lacks population, unemployment and real totals", !before.text.includes("1,410,532,167")
    && !before.text.includes("133,760,580") && !before.text.includes("失业率（待接入）")
    && !before.text.includes("162,980,000") && !before.text.includes("212,750,000"), before.text);
  check("before lacks coverage, source and native map operations", before.sourceLinks === 0 && before.mapLinks === 0
    && !before.text.includes("有效省级计数") && !before.text.includes("全国就业控制值")
    && !before.text.includes("省级排行榜"), { sourceLinks: before.sourceLinks, mapLinks: before.mapLinks, text: before.text });

  await ready(page, `${base}/#page=events`);
  const events = await page.evaluate(() => ({
    rows: document.querySelectorAll("[data-event-id]").length,
    count: document.querySelector("[data-event-catalog]")?.dataset.eventCount,
    loaded: window.__app.data.disasters?.events.length,
  }));
  check("before 5AY event catalogue still exposes all 851 production records", events.rows === 25 && events.count === "851" && events.loaded === 851, events);
  await ready(page, `${base}/#page=resources`);
  const resources = await page.evaluate(() => ({
    resources: document.querySelectorAll("[data-resource-row]").length,
    airports: document.querySelectorAll("[data-infrastructure-airport]").length,
    ports: document.querySelectorAll("[data-infrastructure-port]").length,
    layers: [...document.querySelectorAll("[data-infrastructure-link]")].map((link) => link.dataset.infrastructureLink).sort(),
  }));
  check("before 5AP resources and 5AW infrastructure remain intact", resources.resources === 7 && resources.airports === 25
    && resources.ports === 23 && resources.layers.join(",") === "hubs,rail,roads", resources);

  for (const definition of PEDIA_PAGES) {
    await ready(page, `${base}/#state=710000&page=${definition.slug}`);
    const direct = await snapshot(page);
    check(`before canonical ${definition.slug} deep link restores page, Taiwan and focus`, direct.open && direct.page === definition.slug
      && direct.state === "710000" && direct.focusInside, direct);
    const history = direct.history; await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading")); await settle(page);
    const reloaded = await snapshot(page);
    check(`before ${definition.slug} Reload preserves URL and focus without a history write`, reloaded.hash === direct.hash
      && reloaded.page === definition.slug && reloaded.focusInside && reloaded.history === history, reloaded);
  }

  await ready(page, base);
  const initial = await snapshot(page); await page.locator("#btn-pedia").click(); await settle(page);
  const checkpoints = [initial, await snapshot(page)];
  for (const definition of PEDIA_PAGES.slice(1)) {
    await page.locator(`#pedia-nav [data-slug="${definition.slug}"]`).click(); await settle(page);
    checkpoints.push(await snapshot(page));
  }
  await page.keyboard.press("Escape"); await settle(page); checkpoints.push(await snapshot(page));
  check("before nine pages and close retain focus and one history step each", checkpoints.at(-1).focus === "btn-pedia"
    && checkpoints.every((row, index) => index === 0 || row.history === initial.history + index), checkpoints);
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    await page.goBack(); await page.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(page);
    const current = await snapshot(page);
    const pass = current.hash === checkpoints[i].hash && current.page === checkpoints[i].page && current.open === checkpoints[i].open;
    historyResults.push({ direction: "Back", expected: checkpoints[i].hash, actual: current.hash, pass });
    check(`before Back restores ${checkpoints[i].page || "closed map"}`, pass, current);
  }
  for (let i = 1; i < checkpoints.length; i++) {
    await page.goForward(); await page.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(page);
    const current = await snapshot(page);
    const pass = current.hash === checkpoints[i].hash && current.page === checkpoints[i].page && current.open === checkpoints[i].open;
    historyResults.push({ direction: "Forward", expected: checkpoints[i].hash, actual: current.hash, pass });
    check(`before Forward restores ${checkpoints[i].page || "closed map"}`, pass, current);
  }
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await mobile.newPage(); watch(touch, "before-mobile");
  await ready(touch, `${base}/#page=yields`);
  const mobileBaseline = await touch.evaluate(() => ({
    width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    closeVisible: (() => { const r = document.querySelector("#pedia [data-close]").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })(),
    links: document.querySelectorAll("#pedia-body a").length,
  }));
  check("before 390x844 static Yields has focus and no horizontal overflow but no operations", mobileBaseline.width === 390
    && mobileBaseline.height === 844 && mobileBaseline.scrollWidth <= 390 && mobileBaseline.focusInside
    && mobileBaseline.closeVisible && mobileBaseline.links === 0, mobileBaseline);
  await touch.locator("#pedia [data-close]").tap(); await settle(touch);
  check("before mobile close restores the Almanac entry focus", await touch.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia")));
  await mobile.close();
  check("before scenarios have no console/page errors", consoleErrors.length === 0, consoleErrors);
  check("before scenarios have no failed required requests", failedRequests.length === 0, failedRequests);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = {
    phase: "Phase 5BB", mode: "before", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2",
    browser: browserVersion, base, processId: process.pid,
    productionSha256: Object.fromEntries(Object.entries(production).map(([name, value]) => [name, value.sha256])),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure,
    results, historyResults, consoleErrors, failedRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5bb-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BB before report: ${report.passed}/${report.assertions} assertions`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ap");
const results = [], deepLinks = [], consoleErrors = [], failedRequests = [];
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
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function energyState(page) {
  return page.evaluate(() => ({
    hash: location.hash,
    advisor: window.__app.advisors?.current,
    filter: window.__app.state.resourceFilter ? {
      types: [...(window.__app.state.resourceFilter.types || [])].sort(),
      minValue: window.__app.state.resourceFilter.minValue ?? null,
    } : null,
    showResources: window.__app.state.showResources,
    selectedChips: [...document.querySelectorAll('.adv-chip[aria-checked="true"]')].map((chip) => chip.dataset.key),
    slider: document.querySelector('.adv-slider input[type="range"]')?.value || null,
    explanationTypes: document.querySelectorAll(".adv-explain").length,
    advisorText: document.querySelector(".adv-body")?.innerText || "",
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "before-static-resources");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await ready(page, `${base}/#page=resources`);
  const before = await page.evaluate(() => {
    const body = document.getElementById("pedia-body"), app = window.__app;
    return {
      hash: location.hash,
      page: app.pedia.page,
      rows: [...body.querySelectorAll("table tr")].map((row) => row.innerText),
      resourceCatalogRows: body.querySelectorAll("[data-resource-row]").length,
      resourceActions: body.querySelectorAll("[data-resource-link]").length,
      links: [...body.querySelectorAll("a[href]")].map((link) => link.getAttribute("href")),
      text: body.innerText,
      productionTypes: app.data.resources.types.map((type) => type.id),
      productionItems: app.data.resources.items.length,
      showResources: app.state.showResources,
      resourceFilter: app.state.resourceFilter,
    };
  });
  check("before page=resources is exactly seven static definition rows", before.page === "resources"
    && before.rows.length === 7 && before.productionTypes.length === 7 && before.rows.every((row, index) => row.includes(appTypeName(index))), before);
  function appTypeName(index) {
    return ["燃煤电厂", "燃气电厂", "水电站", "核电厂", "风电场", "太阳能电站", "矿床/地点记录"][index];
  }
  check("before static rows expose no record counts, mapped sums, source links or per-type actions", before.resourceCatalogRows === 0
    && before.resourceActions === 0 && before.links.length === 0 && !before.text.includes("1,905") && !before.text.includes("894,670"), before);
  check("before Energy entry exists and the initial resource-layer state is recorded", await page.locator("#btn-advisors").count() === 1
    && typeof before.showResources === "boolean", { showResources: before.showResources });
  await page.locator("#pedia [data-close]").click(); await settle(page);
  await page.locator("#btn-advisors").click();
  await page.locator('.adv-tabs [data-adv="energy"]').click();
  await page.waitForFunction(() => document.querySelectorAll(".adv-explain").length === 7);
  await settle(page);
  const energy = await energyState(page);
  check("before real Energy Advisor lists all seven types and enables the map resource state", energy.advisor === "energy"
    && energy.explanationTypes === 7 && energy.showResources === true && energy.selectedChips.length === 7, { ...energy, map: `${energy.map.length} bytes` });
  for (const [type, filter] of [["coal_plant", "coal_plant@500"], ["gas_plant", "gas_plant@500"], ["mineral_deposit", "mineral_deposit"]]) {
    await ready(page, `${base}/#advisor=energy&filter=${encodeURIComponent(filter)}`);
    await page.waitForFunction(() => document.querySelectorAll(".adv-explain").length === 7);
    await settle(page);
    const state = await energyState(page);
    const pass = state.advisor === "energy" && state.selectedChips.join(",") === type
      && state.filter?.types?.join(",") === type && state.showResources
      && state.slider === (type === "mineral_deposit" ? "0" : "500")
      && (type !== "mineral_deposit" ? state.filter.minValue === 500 : state.filter.minValue === null)
      && state.advisorText.includes(type === "mineral_deposit" ? "MRDS" : "WRI");
    check(`before existing Energy hash/filter supports ${filter}`, pass, { ...state, map: `${state.map.length} bytes` });
    deepLinks.push({ type, filter, ...state, mapDataLength: state.map.length, map: undefined, pass });
  }
  check("before scenarios have no console/page errors", consoleErrors.length === 0, consoleErrors);
  check("before scenarios have no failed local production requests", failedRequests.length === 0, failedRequests);
  await context.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AP", mode: "before", baseline: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13",
    browser: browserVersion, base, processId: process.pid,
    assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure,
    results, deepLinks, consoleErrors, failedRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ap-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AP before report: ${report.passed}/${report.assertions} assertions`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

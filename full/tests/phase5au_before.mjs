import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5au");
const DATA_FILES = ["states", "cities", "admin_areas", "resources", "infrastructure", "disasters"];
const production = Object.fromEntries(await Promise.all(DATA_FILES.map(async (name) => [name, await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8")])));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], observations = {}, consoleErrors = [], failedRequests = [];
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)?.slice(0, 5000)}`);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null, failure = null;

function watch(page) {
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
}
async function ready(page) {
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 60000 });
  await page.waitForSelector("[data-explorer]", { timeout: 60000 });
  await page.waitForFunction(() => !window.__app.cam.moving);
}
async function observe(page, name) {
  const state = await page.evaluate(() => ({
    level: document.querySelector("[data-explorer-level]").value,
    query: document.querySelector("[data-explorer-query]").value,
    columns: [...document.querySelectorAll("[data-explorer-header]")].map((node) => node.dataset.explorerHeader),
    filterField: document.querySelector("[data-explorer-filter-field]").value,
    filterOp: document.querySelector("[data-explorer-op]").value,
    filterValue: document.querySelector("[data-explorer-filter-value]").value,
    activeFilter: document.querySelector("[data-explorer-active-filter]").textContent,
    sort: document.querySelector("[data-explorer-sort]").value,
    direction: document.querySelector("[data-explorer-direction]").value,
    count: document.querySelector("[data-explorer-count]").textContent,
    page: document.querySelector("[data-explorer-page-label]").textContent,
    rowIds: [...document.querySelectorAll("[data-explorer-row]")].map((node) => node.dataset.explorerRow),
    exportButtons: document.querySelectorAll("[data-explorer-export]").length,
    csvButtons: [...document.querySelectorAll("button")].filter((node) => /CSV|下载.*结果/.test(node.textContent)).length,
    hash: location.hash,
    storage: localStorage.getItem("chinaciv.explorer.v1"),
  }));
  observations[name] = state;
  return state;
}
async function setColumn(page, key, on) {
  const details = page.locator("[data-explorer-columns]");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
  const input = page.locator(`[data-explorer-column="${key}"]`);
  if (on) await input.check(); else await input.uncheck();
}
async function closeColumns(page) {
  const details = page.locator("[data-explorer-columns]");
  if (await details.evaluate((node) => node.open)) await details.locator("summary").click();
}

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("before uses unmodified Chromium 149", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", acceptDownloads: true });
  const page = await context.newPage(); watch(page);
  let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await page.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await page.waitForTimeout(100);
  }
  check("before local production server is ready", serverReady, base);
  for (const name of DATA_FILES) {
    const response = await page.request.get(`${base}/data/${name}.json`);
    check(`before serves byte-identical ${name}.json`, response.ok() && await response.text() === production[name], sha(production[name]));
  }
  await page.goto(`${base}/#advisor=explorer`, { waitUntil: "networkidle" }); await ready(page);
  const initial = await observe(page, "initialStates");
  check("before default state has no CSV download entry", initial.level === "states" && initial.exportButtons === 0 && initial.csvButtons === 0
    && initial.page.includes("1 / 1") && initial.rowIds.length === 34, initial);

  await page.locator("[data-explorer-level]").selectOption("cities");
  await setColumn(page, "id", true); await setColumn(page, "scalerank", true);
  await setColumn(page, "official_students", false); await closeColumns(page);
  await page.locator("[data-explorer-filter-field]").selectOption("population");
  await page.locator("[data-explorer-op]").selectOption(">=");
  await page.locator("[data-explorer-filter-value]").fill("1000000");
  await page.locator("[data-explorer-apply-filter]").click();
  await page.locator("[data-explorer-sort]").selectOption("official_gdp");
  await page.locator("[data-explorer-direction]").selectOption("desc");
  const cities = await observe(page, "configuredCities");
  check("before records real city filter, selected columns, sort and single-page bounded table", cities.level === "cities"
    && cities.filterField === "population" && cities.filterOp === ">=" && cities.filterValue === "1000000"
    && cities.sort === "official_gdp" && cities.direction === "desc" && cities.columns.includes("id") && cities.columns.includes("scalerank")
    && !cities.columns.includes("official_students") && cities.exportButtons === 0 && cities.csvButtons === 0, cities);

  await page.locator("[data-explorer-level]").selectOption("counties");
  await page.locator("[data-explorer-next]").focus(); await page.locator("[data-explorer-next]").press("Enter");
  const counties = await observe(page, "countyPageTwo");
  check("before records real county page two without a download entry", counties.level === "counties" && counties.page.includes("2 / 29")
    && counties.rowIds.length === 100 && counties.exportButtons === 0 && counties.csvButtons === 0, counties);

  await page.locator("[data-explorer-query]").fill("110101");
  const countyNull = await observe(page, "countyNullSample");
  check("before preserves real county identity and null production statistics", countyNull.rowIds.length === 1 && countyNull.rowIds[0] === "110101"
    && await page.locator('[data-explorer-row="110101"] [data-field="population"]').getAttribute("data-value") === ""
    && await page.locator('[data-explorer-row="110101"] [data-field="gdp"]').getAttribute("data-value") === "", countyNull);
  observations.productionSamples = {
    shanghai: JSON.parse(production.cities).find((row) => row.id === "ne-1159151605"),
    hongKong: JSON.parse(production.states).find((row) => row.adcode === "810000"),
    dongcheng: JSON.parse(production.admin_areas).areas.find((row) => row.adcode === "110101"),
  };
  check("before production samples retain Chinese names, stable IDs, null and zero", observations.productionSamples.shanghai.scalerank === 0
    && observations.productionSamples.hongKong.gdp === null && observations.productionSamples.dongcheng.name === "东城区"
    && observations.productionSamples.dongcheng.adcode === "110101");
  check("before advisor hash contract has no Explorer URL expansion", await page.evaluate(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    return params.get("advisor") === "explorer" && ![...params.keys()].some((key) => key.startsWith("explorer"));
  }), await page.evaluate(() => location.hash));
  check("before has no console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
  await context.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AU", mode: "before", baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e",
    browser: browser?.version() || null, productionSha256: Object.fromEntries(DATA_FILES.map((name) => [name, sha(production[name])])),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results, consoleErrors, failedRequests, observations, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5au-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AU before Chromium: ${report.passed}/${report.assertions} assertions; no JPEG`);
  await browser?.close(); server.kill("SIGTERM");
}

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ba");
const results = [], consoleErrors = [], failedRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null, failure = null, csv = null;

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("unmodified Phase5AX application runs in real Chromium 149", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
  for (let i = 0; i < 100; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await page.goto(`${base}/#advisor=explorer`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !window.__app.cam.moving, null, { timeout: 60000 });
  const chartState = () => page.locator("[data-explorer-chart]").evaluate((node) => ({
    x: node.dataset.x, y: node.dataset.y, scale: node.dataset.scale, total: Number(node.dataset.total), points: Number(node.dataset.points),
    summary: node.querySelector("[data-explorer-chart-summary]").textContent,
    exclusions: node.querySelector("[data-explorer-chart-exclusions]").textContent,
  }));
  const pixels = () => page.locator("[data-explorer-chart-canvas]").evaluate((node) => node.toDataURL("image/png"));
  check("before exposes X/Y/linear-log but explicitly has no size or colour controls",
    await page.locator("[data-explorer-chart-x], [data-explorer-chart-y], [data-explorer-chart-scale]").count() === 3
    && await page.locator("[data-explorer-chart-size], [data-explorer-chart-colour], [data-explorer-chart-color]").count() === 0
    && (await page.locator("[data-explorer-chart]").textContent()).includes("未实现点大小或颜色编码"), await chartState());
  let chart = await chartState();
  check("before default provinces retain all 34 results, 31 real points and 3 null exclusions",
    chart.total === 34 && chart.points === 31 && chart.x === "population" && chart.y === "gdp" && chart.scale === "linear" && chart.exclusions.includes("null 3"), chart);
  const linear = await pixels();
  await page.locator("[data-explorer-chart-x]").selectOption("year_end_population");
  const changedX = await pixels();
  await page.locator("[data-explorer-chart-y]").selectOption("nbs_gdp");
  const changedY = await pixels();
  await page.locator("[data-explorer-chart-scale]").selectOption("log");
  const changedScale = await pixels();
  check("before X/Y/scale controls each change real Canvas pixels", new Set([linear, changedX, changedY, changedScale]).size === 4,
    { linear: sha(linear), x: sha(changedX), y: sha(changedY), scale: sha(changedScale) });
  await page.locator("[data-explorer-level]").selectOption("cities");
  await page.locator("[data-explorer-chart-x]").selectOption("scalerank");
  await page.locator("[data-explorer-chart-y]").selectOption("population");
  await page.locator("[data-explorer-chart-scale]").selectOption("log");
  chart = await chartState();
  check("before city linear/log semantics retain 80 results and exclude exactly two real zero ranks in log",
    chart.total === 80 && chart.points === 78 && chart.exclusions.includes("X 0=2、负数=0"), chart);
  const columns = page.locator("[data-explorer-columns]");
  await columns.locator("summary").click();
  await page.locator('[data-explorer-column="scalerank"]').check();
  await columns.locator("summary").click();
  await page.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  await page.locator("[data-explorer-chart-y]").selectOption("official_gdp");
  await page.locator("[data-explorer-chart-scale]").selectOption("linear");
  const canvas = page.locator("[data-explorer-chart-canvas]");
  await canvas.focus(); await canvas.press("Home");
  const current = await page.locator("[data-explorer-chart-current]").textContent();
  const beforeMap = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
  await canvas.press("Enter");
  await page.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605");
  const afterMap = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
  check("before keyboard point activation reuses Shanghai city selection and raw values",
    (await canvas.getAttribute("data-current-id")) === "ne-1159151605" && current.includes("=0 等级") && current.includes("=5392700 百万 CNY") && beforeMap !== afterMap,
    { current, beforeMap: sha(beforeMap), afterMap: sha(afterMap) });
  const pending = page.waitForEvent("download"); await page.locator("[data-explorer-export]").click();
  const download = await pending; csv = await readFile(await download.path());
  const storage = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")));
  check("before Shanghai CSV and storage/hash contracts are captured without chart settings",
    await download.failure() === null && csv.length === 471 && sha(csv) === "cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b"
    && JSON.stringify(Object.keys(storage.state)) === JSON.stringify(["level", "query", "columns", "filter", "sort", "page"])
    && ![...new URLSearchParams((await page.evaluate(() => location.hash)).slice(1)).keys()].some((key) => key.startsWith("explorer")),
    { bytes: csv.length, sha256: sha(csv), storageKeys: Object.keys(storage.state), hash: await page.evaluate(() => location.hash) });
  check("before has no console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
  await writeFile(path.join(OUT, "phase5ba-before-shanghai.csv"), csv);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5BA", mode: "before", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2",
    historicalEvidence: { phase5axBeforeAssertions: 8, phase5axAfterAssertions: 40, meaning: "historical Phase5AX report counts; not claimed as Phase5BA counts" },
    browser: browser?.version() || null, assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length, pass: !failure && results.length === 8 && results.every((row) => row.pass),
    failure, results, consoleErrors, failedRequests, jpeg: [], csv: csv ? { file: "phase5ba-before-shanghai.csv", bytes: csv.length, sha256: sha(csv) } : null,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ba-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BA unmodified before: ${report.passed}/${report.assertions}`);
  await browser?.close(); server.kill("SIGTERM");
}

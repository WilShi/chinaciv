import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ax");
const results = [], consoleErrors = [], failedRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(name);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null, failure = null;

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("before uses real unmodified Chromium 149", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await page.request.get(base)).ok()) { ready = true; break; } } catch {}
    await page.waitForTimeout(100);
  }
  check("before local production server is ready", ready, base);
  await page.goto(`${base}/#advisor=explorer`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForSelector("[data-explorer]");
  const beforeDefault = await page.evaluate(() => ({
    tableCount: document.querySelectorAll("[data-explorer-table]").length,
    rowCount: document.querySelectorAll("[data-explorer-row]").length,
    exportCount: document.querySelectorAll("[data-explorer-export]").length,
    chartCount: document.querySelectorAll("[data-explorer-chart], [data-explorer] canvas, [data-explorer] svg").length,
    storage: JSON.parse(localStorage.getItem("chinaciv.explorer.v1")),
    hash: location.hash,
  }));
  check("before Explorer has only its real bounded table and CSV entry, with no chart", beforeDefault.tableCount === 1
    && beforeDefault.rowCount === 34 && beforeDefault.exportCount === 1 && beforeDefault.chartCount === 0, {
    tableCount: beforeDefault.tableCount, rowCount: beforeDefault.rowCount, exportCount: beforeDefault.exportCount, chartCount: beforeDefault.chartCount,
  });
  check("before keeps exact Phase5AR localStorage v1 shape and advisor hash", beforeDefault.storage.version === 1
    && JSON.stringify(Object.keys(beforeDefault.storage.state)) === JSON.stringify(["level", "query", "columns", "filter", "sort", "page"])
    && beforeDefault.storage.state.level === "states" && beforeDefault.storage.state.page === 1
    && new URLSearchParams(beforeDefault.hash.slice(1)).get("advisor") === "explorer"
    && ![...new URLSearchParams(beforeDefault.hash.slice(1)).keys()].some((key) => key.startsWith("explorer")), {
    version: beforeDefault.storage.version, stateKeys: Object.keys(beforeDefault.storage.state), hash: beforeDefault.hash,
  });

  await page.locator("[data-explorer-level]").selectOption("cities");
  const columns = page.locator("[data-explorer-columns]");
  await columns.locator("summary").click();
  await page.locator('[data-explorer-column="scalerank"]').check();
  await columns.locator("summary").click();
  await page.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  const row = page.locator('[data-explorer-row="ne-1159151605"]');
  check("before real Shanghai row retains Chinese identity, zero and exact official GDP", await row.count() === 1
    && await row.locator('[data-field="name"]').textContent() === "上海"
    && await row.locator('[data-field="scalerank"]').getAttribute("data-value") === "0"
    && await row.locator('[data-field="official_gdp"]').getAttribute("data-value") === "5392700");
  const pending = page.waitForEvent("download");
  await page.locator("[data-explorer-export]").click();
  const download = await pending, bytes = await readFile(await download.path());
  check("before Phase5AU real CSV download succeeds", await download.failure() === null
    && download.suggestedFilename() === "chinaciv-explorer-cities.csv" && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
  { filename: download.suggestedFilename(), bytes: bytes.length, sha256: sha(bytes) });
  await writeFile(path.join(OUT, "phase5ax-before-shanghai.csv"), bytes);
  const beforeSelectionHash = await page.evaluate(() => location.hash);
  await page.locator('[data-explorer-select="ne-1159151605"]').click();
  await page.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605");
  check("before table activation uses existing real city selection", await page.evaluate(() => window.__app.state.selectedCity?.name === "上海")
    && await page.evaluate(() => location.hash) === beforeSelectionHash);
  check("before has no console/page errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0,
    { consoleErrors, failedRequests });
  await context.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AX", mode: "before", baseline: "8640cfb4beebff0c616a15df24bca8e3504954a5",
    browser: browser?.version() || null, assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length, pass: !failure && results.length > 0 && results.every((row) => row.pass),
    failure, results, consoleErrors, failedRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ax-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AX before: ${report.passed}/${report.assertions} assertions; no JPEG`);
  await browser?.close(); server.kill("SIGTERM");
}

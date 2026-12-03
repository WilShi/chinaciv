import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5au");
const DOWNLOADS = path.join(OUT, "downloads");
const DATA_FILES = ["states", "cities", "admin_areas", "resources", "infrastructure", "disasters"];
const productionText = Object.fromEntries(await Promise.all(DATA_FILES.map(async (name) => [name, await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8")])));
const cities = JSON.parse(productionText.cities), areas = JSON.parse(productionText.admin_areas).areas;
const beforePath = path.join(OUT, "phase5au-before-report.json");
let beforeText;
try {
  beforeText = await readFile(beforePath, "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  // Clean integrated/CI checkouts cannot rerun the removed UI. Reuse the authentic pinned-Chromium
  // baseline observation, while the assertion below still rechecks every relevant production hash.
  beforeText = await readFile(path.join(ROOT, "tests/fixtures/phase5au-before-report.json"), "utf8");
  await mkdir(OUT, { recursive: true });
  await writeFile(beforePath, beforeText);
}
const before = JSON.parse(beforeText);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], downloads = [], consoleErrors = [], failedRequests = [], externalRequests = [];
let browser = null, failure = null, downloadEvents = 0, fieldComparisons = 0;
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

function parseCsv(bytes) {
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  if (!text.startsWith("\uFEFF")) throw new Error("CSV has no UTF-8 BOM");
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 1; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(value); value = ""; }
    else if (char === "\r" && text[i + 1] === "\n") { row.push(value); rows.push(row); row = []; value = ""; i++; }
    else value += char;
  }
  if (quoted || value || row.length) throw new Error("CSV did not end with a complete CRLF record");
  return rows;
}
function normalize(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, " ").trim();
}
function searchText(row, city = false) {
  return normalize([row.name, row.name_en, row.full, row.adcode, row.id, row.province_name, row.parent_name, row.state,
    ...(row.aliases || []), city ? `${row.iata || ""} ${row.icao || ""}` : ""].filter(Boolean).join(" "));
}
function rawNumber(value) { return Number.isFinite(value) ? String(value) : ""; }
function rawText(value) { return value == null ? "" : String(value); }
function stableSort(rows, value, direction, text = false) {
  const sign = direction === "desc" ? -1 : 1;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const av = value(a.row), bv = value(b.row);
    const an = av == null || (typeof av === "number" && !Number.isFinite(av));
    const bn = bv == null || (typeof bv === "number" && !Number.isFinite(bv));
    if (an || bn) return an === bn ? a.index - b.index : an ? 1 : -1;
    const compared = text ? String(av).localeCompare(String(bv), "zh-CN", { numeric: true, sensitivity: "base" })
      : av === bv ? 0 : av < bv ? -1 : 1;
    return compared * sign || a.index - b.index;
  }).map(({ row }) => row);
}
function expectedCityRows(query = "a") {
  const normalized = normalize(query);
  const filtered = cities.filter((city) => (!normalized || searchText(city, true).includes(normalized))
    && Number.isFinite(city.population) && city.population >= 10000000);
  return stableSort(filtered, (city) => city.official_city?.gdp_million_cny ?? null, "desc").map((city) => [
    city.id, rawText(city.name), city.id, rawNumber(city.population), rawNumber(city.scalerank),
    rawNumber(city.official_city?.gdp_million_cny),
  ]);
}
const cityHeader = ["稳定行 ID（row.id）", "中文名称（name）", "Natural Earth 稳定 ID（id）",
  "Natural Earth 人口估计 · 人（population）", "Natural Earth 显示等级 · 等级（scalerank）", "行政区 GDP 2024 · 百万 CNY（official_gdp）"];
function expectedCountyRows() {
  const filtered = areas.filter((area) => area.level === "county" && searchText(area).includes(normalize("市"))
    && Number.isFinite(area.cell) && area.cell >= 0);
  return stableSort(filtered, (area) => area.adcode, "desc", true).map((area) => [
    area.adcode, rawText(area.name), rawText(area.adcode), rawText(area.province_name), rawNumber(area.cell),
    rawNumber(area.population), rawNumber(area.gdp),
  ]);
}
const countyHeader = ["稳定行 ID（row.id）", "行政区名称（name）", "行政区划代码（adcode）", "省级名称（province_name）",
  "代表网格编号 · 网格索引（cell）", "人口 · 人（population）", "GDP · 百万 CNY（gdp）"];
function expectedMobileCityRows() {
  const normalized = normalize(" ＳＨＡＮＧＨＡＩ， ");
  return cities.filter((city) => searchText(city, true).includes(normalized)).map((city) => [
    city.id, rawText(city.name), rawText(city.name_en), rawText(city.province_id), rawNumber(city.population), rawNumber(city.scalerank),
    rawNumber(city.official_city?.gdp_million_cny), rawNumber(city.official_city?.higher_education_students), rawNumber(city.official_city?.doctors),
  ]);
}
const mobileCityHeader = ["稳定行 ID（row.id）", "中文名称（name）", "英文名称（name_en）", "省级 adcode（province_id）",
  "Natural Earth 人口估计 · 人（population）", "Natural Earth 显示等级 · 等级（scalerank）", "行政区 GDP 2024 · 百万 CNY（official_gdp）",
  "行政区本专科在校生 2024 · 人（official_students）", "行政区医师 2024 · 人（official_doctors）"];

async function ready(page) {
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 60000 });
  await page.waitForSelector("[data-explorer]", { timeout: 60000 });
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function openExplorer(page) {
  await page.goto(`${base}/#advisor=explorer`, { waitUntil: "networkidle" }); await ready(page);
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
async function applyFilter(page, field, op, value) {
  await page.locator("[data-explorer-filter-field]").selectOption(field);
  await page.locator("[data-explorer-op]").selectOption(op);
  await page.locator("[data-explorer-filter-value]").fill(value);
  await page.locator("[data-explorer-apply-filter]").click();
}
async function headers(page) {
  return page.locator("[data-explorer-header]").evaluateAll((nodes) => nodes.map((node) => node.dataset.explorerHeader));
}
async function visibleIds(page) {
  return page.locator("[data-explorer-row]").evaluateAll((nodes) => nodes.map((node) => node.dataset.explorerRow));
}
async function captureDownload(page, action, artifact, expectedFilename) {
  const pending = page.waitForEvent("download");
  await action();
  const download = await pending;
  const downloadPath = await download.path();
  const bytes = await readFile(downloadPath);
  check(`${artifact} is a successful real Chromium download`, await download.failure() === null && download.suggestedFilename() === expectedFilename
    && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, { filename: download.suggestedFilename(), bytes: bytes.length });
  await writeFile(path.join(DOWNLOADS, artifact), bytes);
  return { download, bytes, rows: parseCsv(bytes) };
}
function compareDownload(name, captured, expectedHeader, expectedRows, expectedFilename) {
  const actual = captured.rows;
  const pass = captured.download.suggestedFilename() === expectedFilename && JSON.stringify(actual[0]) === JSON.stringify(expectedHeader)
    && actual.length === expectedRows.length + 1 && expectedRows.every((expected, index) => JSON.stringify(actual[index + 1]) === JSON.stringify(expected));
  fieldComparisons += expectedRows.length * expectedHeader.length;
  check(`${name} matches independently recomputed production rows field by field`, pass, {
    sha256: sha(captured.bytes), rows: actual.length - 1, columns: actual[0], expectedRows: expectedRows.length,
    first: actual[1]?.[0] || null, last: actual.at(-1)?.[0] || null,
  });
  const evidence = {
    file: `downloads/${name}.csv`, filename: captured.download.suggestedFilename(), sha256: sha(captured.bytes), bytes: captured.bytes.length,
    rows: actual.length - 1, columnCount: actual[0].length, columns: actual[0], firstId: actual[1]?.[0] || null, lastId: actual.at(-1)?.[0] || null,
    bom: "EF BB BF", lineEnding: "CRLF", fieldComparisons: expectedRows.length * expectedHeader.length,
  };
  downloads.push(evidence);
  return evidence;
}
async function mapState(page) {
  return page.evaluate(() => ({
    hash: location.hash, storage: localStorage.getItem("chinaciv.explorer.v1"), page: document.querySelector("[data-explorer-page-label]").textContent,
    selectedAdmin: window.__app.adminAreas.selected?.adcode || null, canvasAdmin: document.getElementById("map").dataset.adminSelection || null,
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
function watch(page) {
  page.on("download", () => { downloadEvents++; });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
  page.on("request", (request) => { if (!request.url().startsWith(base) && !request.url().startsWith("blob:") && !request.url().startsWith("data:")) externalRequests.push(request.url()); });
}
async function instrumentUrls(page) {
  await page.addInitScript(() => {
    window.__phase5auUrls = { created: [], revoked: [], types: [] };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob); window.__phase5auUrls.created.push(url); window.__phase5auUrls.types.push(blob.type); return url;
    };
    URL.revokeObjectURL = (url) => { window.__phase5auUrls.revoked.push(url); return revoke(url); };
  });
}

try {
  await mkdir(DOWNLOADS, { recursive: true });
  check("before audit passed and production bytes remain identical", before.pass === true
    && before.baseline === "a7b9cf9b776585c4eb354c49574a82b92acb4a2e"
    && DATA_FILES.every((name) => before.productionSha256[name] === sha(productionText[name])),
    Object.fromEntries(DATA_FILES.map((name) => [name, sha(productionText[name])])));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("Phase 5AU uses real unmodified Chromium 149", browser.version().startsWith("149."), browser.version());
  const probe = await browser.newPage();
  let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await probe.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close(); check("local production server is ready", serverReady, base);

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  const page = await desktop.newPage(); watch(page); await instrumentUrls(page); await openExplorer(page);
  check("after adds exactly one keyboard-reachable enabled CSV button and current range", await page.locator("[data-explorer-export]").count() === 1
    && await page.locator("[data-explorer-export]").isEnabled() && (await page.locator("[data-explorer-export-summary]").textContent()).includes("34")
    && (await page.locator("[data-explorer-export-summary]").textContent()).includes("null 为空"), await page.locator("[data-explorer-export-summary]").textContent());

  await page.locator("[data-explorer-level]").selectOption("cities");
  for (const key of ["id", "scalerank"]) await setColumn(page, key, true);
  for (const key of ["name_en", "province_id", "official_students", "official_doctors"]) await setColumn(page, key, false);
  await closeColumns(page);
  await applyFilter(page, "population", ">=", "10000000");
  await page.locator("[data-explorer-query]").fill("a");
  await page.locator("[data-explorer-sort]").selectOption("official_gdp");
  await page.locator("[data-explorer-direction]").selectOption("desc");
  const expectedCities = expectedCityRows();
  check("city UI has the asserted filter/search/sort/columns before download", expectedCities.length > 1
    && JSON.stringify(await headers(page)) === JSON.stringify(["name", "id", "population", "scalerank", "official_gdp"])
    && JSON.stringify(await visibleIds(page)) === JSON.stringify(expectedCities.map((row) => row[0]))
    && (await page.locator("[data-explorer-export-summary]").textContent()).includes(`全部 ${expectedCities.length} 条`), { expected: expectedCities.length, headers: await headers(page) });
  const cityCapture = await captureDownload(page, () => page.locator("[data-explorer-export]").focus().then(() => page.locator("[data-explorer-export]").press("Enter")),
    "desktop-cities.csv", "chinaciv-explorer-cities.csv");
  compareDownload("desktop-cities", cityCapture, cityHeader, expectedCities, "chinaciv-explorer-cities.csv");
  const shanghai = cityCapture.rows.find((row) => row[0] === "ne-1159151605");
  check("city download retains Chinese identity, real zero and finite numeric text", shanghai?.[1] === "上海" && shanghai?.[3] === "14987000"
    && shanghai?.[4] === "0" && shanghai?.[5] === "5392700", shanghai);

  await page.locator("[data-explorer-level]").selectOption("counties");
  await setColumn(page, "full", false); await setColumn(page, "parent_name", false); await closeColumns(page);
  await applyFilter(page, "cell", ">=", "0"); await page.locator("[data-explorer-query]").fill("市");
  await page.locator("[data-explorer-sort]").selectOption("adcode"); await page.locator("[data-explorer-direction]").selectOption("desc");
  const expectedCounties = expectedCountyRows();
  await page.locator("[data-explorer-next]").focus(); await page.locator("[data-explorer-next]").press("Enter");
  check("county page two is bounded while export summary promises every filtered row", expectedCounties.length > 200
    && (await page.locator("[data-explorer-page-label]").textContent()).includes("2 /") && (await visibleIds(page)).length === 100
    && JSON.stringify(await visibleIds(page)) === JSON.stringify(expectedCounties.slice(100, 200).map((row) => row[0]))
    && JSON.stringify(await headers(page)) === JSON.stringify(["name", "adcode", "province_name", "cell", "population", "gdp"])
    && (await page.locator("[data-explorer-export-summary]").textContent()).includes(`全部 ${expectedCounties.length.toLocaleString("zh-CN")} 条`),
  { expected: expectedCounties.length, page: await page.locator("[data-explorer-page-label]").textContent() });
  const firstVisible = (await visibleIds(page))[0];
  await page.locator(`[data-explorer-select="${firstVisible}"]`).click();
  await page.waitForFunction((id) => window.__app.adminAreas.selected?.adcode === id, firstVisible);
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.waitForTimeout(100);
  const beforeCountyDownload = await mapState(page);
  const countyCapture = await captureDownload(page, () => page.locator("[data-explorer-export]").click(), "county-page-two-all-results.csv", "chinaciv-explorer-counties.csv");
  const countyEvidence = compareDownload("county-page-two-all-results", countyCapture, countyHeader, expectedCounties, "chinaciv-explorer-counties.csv");
  const afterCountyDownload = await mapState(page);
  check("page-two download contains all pages in UI order, not only its 100 visible rows", countyEvidence.rows === expectedCounties.length
    && countyEvidence.firstId === expectedCounties[0][0] && countyEvidence.firstId !== firstVisible
    && countyEvidence.lastId === expectedCounties.at(-1)[0], countyEvidence);
  check("county CSV preserves Chinese values and real null statistics", expectedCounties.some((row) => row[5] === "" && row[6] === "")
    && countyCapture.rows.slice(1).every((row) => /[^\x00-\x7F]/.test(row[1]) && row[5] === "" && row[6] === ""));
  check("download does not change storage, advisor hash, page or selected map geometry", JSON.stringify(beforeCountyDownload) === JSON.stringify(afterCountyDownload), {
    before: { ...beforeCountyDownload, map: sha(beforeCountyDownload.map) }, after: { ...afterCountyDownload, map: sha(afterCountyDownload.map) },
  });

  const eventsBeforeRepeat = downloadEvents;
  const repeatCapture = await captureDownload(page, () => page.locator("[data-explorer-export]").click(), "county-repeat.csv", "chinaciv-explorer-counties.csv");
  check("repeated activation creates one identical download without duplicate listeners", downloadEvents === eventsBeforeRepeat + 1
    && repeatCapture.bytes.equals(countyCapture.bytes), { events: downloadEvents, sha256: sha(repeatCapture.bytes) });
  await page.waitForFunction(() => window.__phase5auUrls.revoked.length === window.__phase5auUrls.created.length && window.__phase5auUrls.created.length >= 3);
  const urlState = await page.evaluate(() => window.__phase5auUrls);
  check("every real Blob object URL has the CSV MIME type and is revoked", urlState.created.length === 3 && urlState.revoked.length === 3
    && new Set(urlState.created).size === 3 && urlState.created.every((url) => urlState.revoked.includes(url))
    && urlState.types.every((type) => type === "text/csv;charset=utf-8"), urlState);

  await page.locator("[data-explorer-query]").fill("绝不存在的Explorer记录XYZ");
  check("empty results honestly disable export and explain zero rows", await page.locator("[data-explorer-export]").isDisabled()
    && (await page.locator("[data-explorer-export-summary]").textContent()).includes("当前结果 0 条")
    && (await page.locator("[data-explorer-count]").textContent()).startsWith("0 /"));
  await page.locator("[data-explorer-query]").fill("110101");
  check("changing filters and search synchronizes the export model to one current county", await page.locator("[data-explorer-export]").isEnabled()
    && (await page.locator("[data-explorer-export-summary]").textContent()).includes("全部 1 条") && (await visibleIds(page))[0] === "110101");
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const mobilePage = await mobile.newPage(); watch(mobilePage); await instrumentUrls(mobilePage); await openExplorer(mobilePage);
  await mobilePage.locator("[data-explorer-level]").selectOption("cities");
  await setColumn(mobilePage, "scalerank", true); await closeColumns(mobilePage);
  await mobilePage.locator("[data-explorer-query]").tap(); await mobilePage.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  check("390x844 touch export is reachable without document overflow", await mobilePage.locator("[data-explorer-export]").isEnabled()
    && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    && (await visibleIds(mobilePage))[0] === "ne-1159151605", await mobilePage.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })));
  const mobileCapture = await captureDownload(mobilePage, () => mobilePage.locator("[data-explorer-export]").tap(), "mobile-390-cities.csv", "chinaciv-explorer-cities.csv");
  compareDownload("mobile-390-cities", mobileCapture, mobileCityHeader, expectedMobileCityRows(), "chinaciv-explorer-cities.csv");
  await mobilePage.waitForFunction(() => window.__phase5auUrls.revoked.length === 1);
  check("390x844 touch download retains Shanghai zero and leaves layout contained", mobileCapture.rows[1][5] === "0"
    && mobileCapture.rows[1][1] === "上海" && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobile.close();

  check("real downloads caused no external service requests", externalRequests.length === 0, externalRequests);
  check("all production HTTP requests succeeded", failedRequests.length === 0, failedRequests);
  check("desktop and touch export scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("exactly four intentional download events occurred", downloadEvents === 4, downloadEvents);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AU", mode: "after", browser: browser?.version() || null, baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e",
    productionSha256: Object.fromEntries(DATA_FILES.map((name) => [name, sha(productionText[name])])),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results, downloads, downloadEvents, fieldComparisons,
    consoleErrors, failedRequests, externalRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5au-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AU Chromium: ${report.passed}/${report.assertions} assertions; ${downloads.length} compared downloads; no JPEG`);
  await browser?.close(); server.kill("SIGTERM");
}

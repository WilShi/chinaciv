import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ax");
const MEDIA = path.join(OUT, "media");
const jpegNames = ["phase5ax-desktop-log-cities.jpg", "phase5ax-mobile-390-shanghai.jpg"];
async function authenticBaseline(file) {
  const output = path.join(OUT, file);
  try {
    return await readFile(output);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    // A clean integrated/CI output cannot rerun the removed UI. Preserve and reuse the authentic
    // pinned-Chromium baseline; the first after assertion verifies its exact bytes and baseline ID.
    const bytes = await readFile(path.join(ROOT, "tests/fixtures", file));
    await mkdir(OUT, { recursive: true });
    await writeFile(output, bytes);
    return bytes;
  }
}
const beforeText = await authenticBaseline("phase5ax-before-report.json");
const beforeCsv = await authenticBaseline("phase5ax-before-shanghai.csv");
const before = JSON.parse(beforeText.toString("utf8"));
const results = [], captures = new Map(), finalFrames = [];
const consoleErrors = [], failedRequests = [], externalRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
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
let browser = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
  page.on("request", (request) => {
    if (!request.url().startsWith(base) && !request.url().startsWith("blob:") && !request.url().startsWith("data:")) externalRequests.push({ label, url: request.url() });
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function openExplorer(page) {
  await page.goto(`${base}/#advisor=explorer`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 60000 });
  await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 });
  await settle(page);
}
async function applyFilter(page, field, op, value) {
  await page.locator("[data-explorer-filter-field]").selectOption(field);
  await page.locator("[data-explorer-op]").selectOption(op);
  await page.locator("[data-explorer-filter-value]").fill(value);
  await page.locator("[data-explorer-apply-filter]").click();
}
async function clearFilter(page) { await page.locator("[data-explorer-clear-filter]").click(); }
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
async function chartState(page) {
  return page.locator("[data-explorer-chart]").evaluate((node) => ({
    status: node.dataset.status, total: Number(node.dataset.total), points: Number(node.dataset.points),
    x: node.dataset.x, y: node.dataset.y, scale: node.dataset.scale,
    summary: node.querySelector("[data-explorer-chart-summary]").textContent,
    exclusions: node.querySelector("[data-explorer-chart-exclusions]").textContent,
    state: node.querySelector("[data-explorer-chart-state]").textContent,
    canvasHidden: node.querySelector("canvas").hidden,
    canvasNodes: node.querySelectorAll("canvas").length,
    descendantNodes: node.querySelectorAll("*").length,
  }));
}
async function chartPixels(page) {
  return sha(await page.locator("[data-explorer-chart-canvas]").evaluate((canvas) => canvas.toDataURL("image/png")));
}
async function mapPixels(page) { return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png"))); }
async function visibleIds(page) { return page.locator("[data-explorer-row]").evaluateAll((nodes) => nodes.map((node) => node.dataset.explorerRow)); }
async function resultCount(page) {
  const text = await page.locator("[data-explorer-count]").textContent();
  return Number(text.split("/")[0].replaceAll(",", "").trim());
}
async function configureChart(page, x, y, scale = "linear") {
  await page.locator("[data-explorer-chart-x]").selectOption(x);
  await page.locator("[data-explorer-chart-y]").selectOption(y);
  await page.locator("[data-explorer-chart-scale]").selectOption(scale);
}
async function hoverSinglePoint(page) {
  const canvas = page.locator("[data-explorer-chart-canvas]");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await canvas.hover({ position: { x: box.width * 387 / 720, y: box.height * 157 / 360 } });
}
async function frameState(page, scenario) {
  return page.evaluate((captureScenario) => {
    const app = window.__app, chart = document.querySelector("[data-explorer-chart]"), canvas = document.querySelector("[data-explorer-chart-canvas]");
    const selectedState = app.data.states[app.state.selectedState], rect = canvas.getBoundingClientRect();
    return {
      scenario: captureScenario, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      hash: location.hash, level: document.querySelector("[data-explorer-level]").value,
      query: document.querySelector("[data-explorer-query]").value, page: document.querySelector("[data-explorer-page-label]").textContent,
      chart: {
        x: chart.dataset.x, y: chart.dataset.y, scale: chart.dataset.scale, status: chart.dataset.status,
        total: Number(chart.dataset.total), points: Number(chart.dataset.points), currentId: canvas.dataset.currentId,
        summary: document.querySelector("[data-explorer-chart-summary]").textContent,
        exclusions: document.querySelector("[data-explorer-chart-exclusions]").textContent,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && rect.width > 100 && rect.height > 80,
        png: canvas.toDataURL("image/png"),
      },
      selectedCity: app.state.selectedCity?.id || null, selectedState: selectedState?.adcode || null,
      selectedAdmin: app.adminAreas.selected?.adcode || null, canvasAdmin: document.getElementById("map").dataset.adminSelection || null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, scenario);
}
async function captureFinal(page, name, scenario) {
  await page.evaluate(() => document.activeElement?.blur()); await page.mouse.move(0, 0);
  await page.locator("[data-explorer-chart-canvas]").scrollIntoViewIfNeeded();
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, scenario));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted chart/UI/map frame`, stable >= 4);
  const beforeFrame = await frameState(page, scenario);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const afterFrame = await frameState(page, scenario);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const strip = ({ map, chart, ...state }) => ({ ...state, chart: { ...chart, png: undefined } });
  const frameHash = sha(afterFrame.map), chartHash = sha(afterFrame.chart.png), uiHash = sha(JSON.stringify(strip(afterFrame)));
  check(`${name} is a double-captured quality-90 final-state/final-frame JPEG`, first.equals(second) && first.length > 5000
    && first[0] === 0xff && first[1] === 0xd8 && JSON.stringify(strip(beforeFrame)) === JSON.stringify(strip(afterFrame))
    && sha(beforeFrame.map) === frameHash && sha(beforeFrame.chart.png) === chartHash,
  { firstHash: sha(first), secondHash: sha(second), bytes: first.length, frameHash, chartHash, uiHash });
  captures.set(name, first);
  finalFrames.push({ file: name, scenario, quality: 90, width: afterFrame.width, height: afterFrame.height,
    frameHash, chartHash, uiHash, jpegSha256: sha(first), bytes: first.length, state: afterFrame });
}

try {
  await mkdir(MEDIA, { recursive: true });
  await Promise.all(jpegNames.map((name) => unlink(path.join(MEDIA, name)).catch(() => {})));
  check("authentic unmodified before audit and real CSV baseline are available", before.pass === true && before.mode === "before"
    && before.baseline === "8640cfb4beebff0c616a15df24bca8e3504954a5" && before.assertions === 8 && before.jpeg.length === 0
    && sha(beforeText) === "6ae3f3f39a213cf4b29f9c3721eaf810120252a1360b5d39a31e9e1d76c5e173"
    && sha(beforeCsv) === "cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b"
    && beforeCsv[0] === 0xef && beforeCsv[1] === 0xbb && beforeCsv[2] === 0xbf, { beforeAssertions: before.assertions, beforeSha256: sha(beforeText), csvSha256: sha(beforeCsv) });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("Phase5AX uses real unmodified Chromium 149", browser.version().startsWith("149."), browser.version());
  const probe = await browser.newPage(); let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await probe.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close(); check("local production server is ready", serverReady, base);

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  const page = await desktop.newPage(); watch(page, "desktop"); await openExplorer(page);
  let chart = await chartState(page);
  check("after adds one bounded canvas fed by all 34 current province results with 31 real points and 3 null exclusions", chart.canvasNodes === 1
    && chart.total === 34 && chart.points === 31 && chart.x === "population" && chart.y === "gdp" && chart.scale === "linear"
    && chart.summary.includes("排除 3") && chart.exclusions.includes("横轴暂缺或无效 3 条") && chart.exclusions.includes("线性刻度保留真实 0 和负数"), chart);
  check("X/Y selectors contain only actual numeric schema fields", await page.locator("[data-explorer-chart-x] option").evaluateAll((nodes) => nodes.map((node) => node.value))
    .then((keys) => keys.length === 18 && !keys.includes("name") && keys.includes("population") && keys.includes("age60"))
    && await page.locator("[data-explorer-chart-y] option").count() === 18);

  const initialPixels = await chartPixels(page);
  await page.locator("[data-explorer-chart-x]").selectOption("year_end_population");
  const xPixels = await chartPixels(page);
  await page.locator("[data-explorer-chart-y]").selectOption("nbs_gdp");
  const yPixels = await chartPixels(page);
  await page.locator("[data-explorer-chart-scale]").selectOption("log");
  const logPixels = await chartPixels(page);
  chart = await chartState(page);
  check("X, Y and linear/log controls each change actual Canvas pixels and geometry inputs", new Set([initialPixels, xPixels, yPixels, logPixels]).size === 4
    && chart.x === "year_end_population" && chart.y === "nbs_gdp" && chart.scale === "log" && chart.points === 31,
  { initialPixels, xPixels, yPixels, logPixels, chart });
  check("chart field metadata preserves real source, year, unit and scope", (await page.locator("[data-explorer-chart-field-info]").textContent()).includes("NBS《中国统计年鉴2025》")
    && (await page.locator("[data-explorer-chart-field-info]").textContent()).includes("百万 CNY")
    && (await page.locator("[data-explorer-chart-field-info]").textContent()).includes("不向其他城市或县级复制"));

  const canvas = page.locator("[data-explorer-chart-canvas]");
  await canvas.focus(); const firstCurrent = await canvas.getAttribute("data-current-id");
  await canvas.press("ArrowRight"); const secondCurrent = await canvas.getAttribute("data-current-id");
  check("single Tab-stop canvas supports keyboard point navigation with stable IDs and raw unit-bearing descriptions", firstCurrent && secondCurrent && firstCurrent !== secondCurrent
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("人")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("百万 CNY")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("大小：关闭")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("颜色：关闭"),
  { firstCurrent, secondCurrent, text: await page.locator("[data-explorer-chart-current]").textContent() });

  await applyFilter(page, "population", ">=", "50000000");
  chart = await chartState(page);
  check("numeric filtering immediately synchronizes chart totals to current real results", chart.total === await resultCount(page) && chart.total > 1 && chart.points <= chart.total, chart);
  await page.locator("[data-explorer-query]").fill("广东");
  chart = await chartState(page);
  check("search produces an explicit single-point state", chart.total === 1 && chart.points === 1 && chart.status === "single" && chart.state.includes("仅 1 个"), chart);
  await hoverSinglePoint(page);
  check("hover shows Chinese name and original X/Y values with units", (await page.locator("[data-explorer-chart-current]").textContent()).includes("广东省 · 横轴")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("year_end_population") === false
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("人")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("百万 CNY"), await page.locator("[data-explorer-chart-current]").textContent());
  const beforeMapSelection = await mapPixels(page);
  await canvas.focus(); await canvas.press("Enter");
  await page.waitForFunction(() => window.__app.data.states[window.__app.state.selectedState]?.adcode === "440000"); await settle(page);
  check("point activation reuses real province map selection and changes map pixels", await mapPixels(page) !== beforeMapSelection
    && await page.evaluate(() => window.__app.state.selectedCity === null)
    && !await page.evaluate(() => [...new URLSearchParams(location.hash.slice(1)).keys()].some((key) => key.startsWith("explorer"))));

  await page.locator("[data-explorer-query]").fill("绝不存在的Phase5AX记录");
  chart = await chartState(page);
  check("empty search has an explicit empty chart and leaves old table/export empty-state contracts intact", chart.status === "empty" && chart.total === 0 && chart.canvasHidden
    && await page.locator("[data-explorer-export]").isDisabled() && await page.locator("[data-explorer-table] tbody tr").count() === 1, chart);
  await page.locator("[data-explorer-query]").fill(""); await clearFilter(page);
  await configureChart(page, "population", "gdp");
  chart = await chartState(page);
  check("clearing search/filter restores all province chart exclusions without changing real nulls", chart.total === 34 && chart.points === 31 && chart.exclusions.includes("横轴暂缺或无效 3 条"), chart);

  await page.locator("[data-explorer-level]").selectOption("counties");
  await configureChart(page, "source_polygon_count", "source_vertex_count");
  chart = await chartState(page); const countyPixels = await chartPixels(page), countySummary = chart.summary;
  check("all 2819 county points render in one bounded Canvas while the table remains capped at 100", chart.total === 2819 && chart.points === 2819
    && chart.canvasNodes === 1 && chart.descendantNodes < 45 && (await visibleIds(page)).length === 100, chart);
  const storageBeforePage = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")));
  await page.locator("[data-explorer-next]").click();
  check("page two changes only the table page, not full-result chart pixels/counts or v1 state shape", (await visibleIds(page)).length === 100
    && (await page.locator("[data-explorer-page-label]").textContent()).includes("2 / 29")
    && await chartPixels(page) === countyPixels && (await chartState(page)).summary === countySummary
    && JSON.stringify(Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")).state))) === JSON.stringify(Object.keys(storageBeforePage.state))
    && !("chart" in (await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")).state))));
  await page.locator("[data-explorer-sort]").selectOption("source_vertex_count");
  await page.locator("[data-explorer-direction]").selectOption("desc");
  await canvas.focus();
  check("sorting synchronizes point navigation order to the same stable first row as the table", (await canvas.getAttribute("data-current-id")) === (await visibleIds(page))[0],
    { chartId: await canvas.getAttribute("data-current-id"), tableId: (await visibleIds(page))[0] });
  await applyFilter(page, "source_vertex_count", ">=", "1000");
  check("county typed filter updates full-result chart and bounded table together", (await chartState(page)).total === await resultCount(page)
    && (await chartState(page)).points === await resultCount(page) && (await visibleIds(page)).length <= 100);
  await clearFilter(page); await page.locator("[data-explorer-query]").fill("110101");
  check("county search isolates the exact stable ID in both chart and table", (await chartState(page)).total === 1
    && JSON.stringify(await visibleIds(page)) === JSON.stringify(["110101"]));
  await page.locator("[data-explorer-level]").selectOption("deposits");
  chart = await chartState(page);
  check("level without numeric fields safely disables chart controls without affecting 1053 real records", chart.status === "unavailable" && chart.total === 1053
    && chart.points === 0 && chart.canvasHidden && await page.locator("[data-explorer-chart-x]").isDisabled()
    && await page.locator("[data-explorer-chart-scale]").isDisabled(), chart);

  await page.locator("[data-explorer-level]").selectOption("cities");
  await configureChart(page, "scalerank", "population");
  const cityLinearPixels = await chartPixels(page);
  await page.locator("[data-explorer-chart-scale]").selectOption("log");
  chart = await chartState(page); const cityLogPixels = await chartPixels(page);
  check("real city zero values stay in linear but log honestly excludes exactly two zeros", chart.total === 80 && chart.points === 78
    && chart.exclusions.includes("横轴 0 共 2 条、负数 0 条") && cityLinearPixels !== cityLogPixels, { chart, cityLinearPixels, cityLogPixels });

  await configureChart(page, "scalerank", "official_gdp"); await setColumn(page, "scalerank", true); await closeColumns(page);
  await page.locator("[data-explorer-chart-size]").focus();
  await page.locator("[data-explorer-chart-size]").selectOption("official_students");
  await page.locator("[data-explorer-chart-colour]").focus();
  await page.locator("[data-explorer-chart-colour]").selectOption("official_gdp");
  await page.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  chart = await chartState(page);
  check("Shanghai single-point chart preserves exact zero, official GDP and stable Natural Earth ID", chart.status === "single" && chart.total === 1 && chart.points === 1
    && await page.locator('[data-explorer-row="ne-1159151605"] [data-field="scalerank"]').getAttribute("data-value") === "0"
    && await page.locator('[data-explorer-row="ne-1159151605"] [data-field="official_gdp"]').getAttribute("data-value") === "5392700", chart);
  await hoverSinglePoint(page);
  check("Shanghai hover exposes exact original 0 and 5392700 with field units", (await page.locator("[data-explorer-chart-current]").textContent()).includes("上海 · 横轴")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("：0 等级")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("：5392700 百万 CNY")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("大小 行政区本专科在校生 2024：587313 人")
    && (await page.locator("[data-explorer-chart-current]").textContent()).includes("颜色 行政区 GDP 2024：5392700 百万 CNY"), await page.locator("[data-explorer-chart-current]").textContent());
  const pending = page.waitForEvent("download"); await page.locator("[data-explorer-export]").click();
  const download = await pending, afterCsv = await readFile(await download.path());
  check("Phase5AU Shanghai CSV is byte-identical to the authentic before download", await download.failure() === null
    && download.suggestedFilename() === "chinaciv-explorer-cities.csv" && afterCsv.equals(beforeCsv), { before: sha(beforeCsv), after: sha(afterCsv), bytes: afterCsv.length });
  const storage = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")));
  check("chart settings never enter or alter the Phase5AR localStorage v1 schema", storage.version === 1
    && JSON.stringify(Object.keys(storage.state)) === JSON.stringify(["level", "query", "columns", "filter", "sort", "page"])
    && storage.state.level === "cities" && storage.state.query === " ＳＨＡＮＧＨＡＩ， ");

  await page.evaluate(async () => {
    const { createExplorerChart } = await import("./js/ext/advisors/explorerChart.js");
    const host = document.createElement("div"); host.id = "phase5ax-xss-fixture"; document.body.appendChild(host);
    const fields = [
      { key: "name", label: "名称", type: "text", unit: "", source: "test", year: "test", scope: "test" },
      { key: "x", label: "X <img src=x>", type: "number", unit: "单位", source: "test", year: "test", scope: "test" },
      { key: "y", label: "Y", type: "number", unit: "单位", source: "test", year: "test", scope: "test" },
    ];
    const values = [
      ['stable-\"><script>alert(1)</script>', '<img data-phase5ax-xss src=x onerror="window.__phase5axXss=true">', 2, 4],
      ["zero", "真实零", 0, 0], ["negative", "负数", -2, 4],
    ];
    const level = { id: "xss", fields, rows: values.map(([id, name, x, y], sourceIndex) => ({ id, name, sourceIndex, search: name.toLowerCase(), v: { name, x, y } })) };
    const chart = createExplorerChart(host, { onActivate: (id) => { window.__phase5axActivated = id; } });
    chart.render(level, { query: "", filter: null, sort: { field: "x", direction: "asc" }, page: 1 });
  });
  check("browser XSS fixture remains inert in options, Canvas and text descriptions", await page.locator("[data-phase5ax-xss]").count() === 0
    && !await page.evaluate(() => window.__phase5axXss) && await page.locator("#phase5ax-xss-fixture img").count() === 0);
  const fixtureCanvas = page.locator("#phase5ax-xss-fixture canvas"); await fixtureCanvas.focus(); await fixtureCanvas.press("End"); await fixtureCanvas.press("Enter");
  check("keyboard activation audits the exact XSS-shaped stable ID as data", await page.evaluate(() => window.__phase5axActivated) === 'stable-\"><script>alert(1)</script>');
  await page.locator("#phase5ax-xss-fixture [data-explorer-chart-scale]").selectOption("log");
  check("browser log fixture separately displays zero and negative exclusion counts", (await page.locator("#phase5ax-xss-fixture [data-explorer-chart-exclusions]").textContent()).includes("横轴 0 共 1 条、负数 1 条")
    && (await page.locator("#phase5ax-xss-fixture [data-explorer-chart-exclusions]").textContent()).includes("纵轴 0 共 1 条、负数 0 条"));
  await page.locator("#phase5ax-xss-fixture").evaluate((node) => node.remove());

  await page.locator("[data-explorer-query]").fill(""); await configureChart(page, "scalerank", "population", "log");
  await captureFinal(page, jpegNames[0], "desktopLogCities");
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const mobilePage = await mobile.newPage(); watch(mobilePage, "mobile"); await openExplorer(mobilePage);
  check("390x844 initial chart and controls have no document horizontal overflow", await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    await mobilePage.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })));
  await mobilePage.locator("[data-explorer-level]").selectOption("cities"); await setColumn(mobilePage, "scalerank", true); await closeColumns(mobilePage);
  await mobilePage.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， "); await configureChart(mobilePage, "scalerank", "official_gdp");
  chart = await chartState(mobilePage);
  check("390x844 touch UI keeps the exact Shanghai single-point model and old table row", chart.status === "single" && chart.points === 1
    && JSON.stringify(await visibleIds(mobilePage)) === JSON.stringify(["ne-1159151605"])
    && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), chart);
  const mobileBeforeMap = await mapPixels(mobilePage), mobileCanvas = mobilePage.locator("[data-explorer-chart-canvas]");
  await mobileCanvas.scrollIntoViewIfNeeded(); const mobileBox = await mobileCanvas.boundingBox();
  await mobileCanvas.tap({ position: { x: mobileBox.width * 387 / 720, y: mobileBox.height * 157 / 360 } });
  await mobilePage.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605"); await settle(mobilePage);
  check("390x844 point tap reuses existing real city map selection and changes map pixels", await mapPixels(mobilePage) !== mobileBeforeMap
    && await mobilePage.evaluate(() => window.__app.state.selectedCity?.name === "上海")
    && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobileCanvas.focus(); await mobileCanvas.press("ArrowRight");
  check("mobile chart retains keyboard-reachable current-point explanation", (await mobileCanvas.getAttribute("data-current-id")) === "ne-1159151605"
    && (await mobilePage.locator("[data-explorer-chart-current]").textContent()).includes("：0 等级")
    && (await mobilePage.locator("[data-explorer-chart-current]").textContent()).includes("：5392700 百万 CNY"));
  await captureFinal(mobilePage, jpegNames[1], "mobileShanghai");
  await mobile.close();

  check("desktop and mobile have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all production HTTP requests succeeded", failedRequests.length === 0, failedRequests);
  check("chart interactions caused no external service requests", externalRequests.length === 0, externalRequests);
  check("exactly two distinct quality-90 final frames are gated for output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && new Set(finalFrames.map((frame) => frame.chartHash)).size === 2
    && finalFrames.every((frame) => frame.quality === 90), finalFrames.map((frame) => ({ file: frame.file, chartHash: frame.chartHash, uiHash: frame.uiHash })));
  for (const name of jpegNames) await writeFile(path.join(MEDIA, name), captures.get(name));
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AX", mode: "after", baseline: "8640cfb4beebff0c616a15df24bca8e3504954a5", browser: browser?.version() || null,
    processId: process.pid, base, mediaDirectory: MEDIA, beforeSha256: sha(JSON.stringify(before)), beforeCsvSha256: sha(beforeCsv),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, externalRequests, finalFrames,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? [...captures].map(([file, body]) => ({ file, bytes: body.length, sha256: sha(body), quality: 90 })) : [],
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ax-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AX Chromium: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM");
}

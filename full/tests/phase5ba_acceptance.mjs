import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ba");
const MEDIA = path.join(OUT, "media");
const jpegNames = ["phase5ba-desktop-encoding-cities.jpg", "phase5ba-mobile-390-shanghai.jpg"];
const DATA_FILES = ["states", "cities", "admin_areas", "resources", "infrastructure", "disasters"];
async function authenticBaseline(file) {
  const output = path.join(OUT, file);
  try {
    return await readFile(output);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const bytes = await readFile(path.join(ROOT, "tests/fixtures", file));
    await mkdir(OUT, { recursive: true });
    await writeFile(output, bytes);
    return bytes;
  }
}
const productionText = Object.fromEntries(await Promise.all(DATA_FILES.map(async (name) => [name, await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8")])));
const beforeText = await authenticBaseline("phase5ba-before-report.json");
const beforeCsv = await authenticBaseline("phase5ba-before-shanghai.csv");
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
  await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 }); await settle(page);
}
async function select(scope, selector, value) {
  const control = scope.locator(selector); await control.focus(); await control.selectOption(value);
}
async function configureChart(scope, x, y, scale = "linear", size = "", colour = "") {
  await select(scope, "[data-explorer-chart-x]", x); await select(scope, "[data-explorer-chart-y]", y);
  await select(scope, "[data-explorer-chart-scale]", scale); await select(scope, "[data-explorer-chart-size]", size);
  await select(scope, "[data-explorer-chart-colour]", colour);
}
async function setColumn(page, key, on) {
  const details = page.locator("[data-explorer-columns]");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
  const input = page.locator(`[data-explorer-column="${key}"]`); if (on) await input.check(); else await input.uncheck();
}
async function closeColumns(page) {
  const details = page.locator("[data-explorer-columns]"); if (await details.evaluate((node) => node.open)) await details.locator("summary").click();
}
async function chartState(scope) {
  return scope.locator("[data-explorer-chart]").evaluate((node) => ({
    status: node.dataset.status, total: Number(node.dataset.total), points: Number(node.dataset.points),
    x: node.dataset.x, y: node.dataset.y, scale: node.dataset.scale, size: node.dataset.size, colour: node.dataset.colour,
    sizeMissing: Number(node.dataset.sizeMissing), colourMissing: Number(node.dataset.colourMissing),
    summary: node.querySelector("[data-explorer-chart-summary]").textContent,
    exclusions: node.querySelector("[data-explorer-chart-exclusions]").textContent,
    encodingExclusions: node.querySelector("[data-explorer-chart-encoding-exclusions]").textContent,
    state: node.querySelector("[data-explorer-chart-state]").textContent,
    legends: [...node.querySelectorAll("[data-explorer-chart-legend]")].map((legend) => ({ kind: legend.dataset.explorerChartLegend, text: legend.textContent })),
    canvasHidden: node.querySelector("canvas").hidden, canvasNodes: node.querySelectorAll("canvas").length,
    descendantNodes: node.querySelectorAll("*").length,
  }));
}
async function chartPixels(scope) { return sha(await scope.locator("[data-explorer-chart-canvas]").evaluate((canvas) => canvas.toDataURL("image/png"))); }
async function mapPixels(page) { return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png"))); }
async function visibleIds(page) { return page.locator("[data-explorer-row]").evaluateAll((nodes) => nodes.map((node) => node.dataset.explorerRow)); }
async function hoverSinglePoint(scope) {
  const canvas = scope.locator("[data-explorer-chart-canvas]"); await canvas.scrollIntoViewIfNeeded(); const box = await canvas.boundingBox();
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
        x: chart.dataset.x, y: chart.dataset.y, scale: chart.dataset.scale, size: chart.dataset.size, colour: chart.dataset.colour,
        status: chart.dataset.status, total: Number(chart.dataset.total), points: Number(chart.dataset.points),
        sizeMissing: Number(chart.dataset.sizeMissing), colourMissing: Number(chart.dataset.colourMissing), currentId: canvas.dataset.currentId,
        summary: document.querySelector("[data-explorer-chart-summary]").textContent,
        exclusions: document.querySelector("[data-explorer-chart-exclusions]").textContent,
        encodingExclusions: document.querySelector("[data-explorer-chart-encoding-exclusions]").textContent,
        legends: [...document.querySelectorAll("[data-explorer-chart-legend]")].map((node) => node.textContent),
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
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" }); await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, scenario)); stable = current === previous ? stable + 1 : 0; previous = current;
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
  await mkdir(MEDIA, { recursive: true }); await Promise.all(jpegNames.map((name) => unlink(path.join(MEDIA, name)).catch(() => {})));
  check("authentic unmodified before and historical 8/40 Phase5AX evidence remain explicit", before.pass === true && before.mode === "before"
    && before.baseline === "481635a655cf29d088dac30de25d9cb3f470b6a2" && before.assertions === 8 && before.passed === 8 && before.failed === 0 && before.jpeg.length === 0
    && sha(beforeText) === "7167141bb307c97cf2da209366954e57ab67cdfd9c1358d197774724667d63d3"
    && sha(beforeCsv) === "cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b"
    && beforeCsv.length === 471 && beforeCsv[0] === 0xef && beforeCsv[1] === 0xbb && beforeCsv[2] === 0xbf
    && before.historicalEvidence.phase5axBeforeAssertions === 8 && before.historicalEvidence.phase5axAfterAssertions === 40
    && before.results.some((row) => row.pass && row.name.includes("no size or colour controls")) && beforeCsv.equals(await readFile(path.join(OUT, "phase5ba-before-shanghai.csv"))),
  { beforeAssertions: before.assertions, beforeSha256: sha(beforeText), csvSha256: sha(beforeCsv), csvBytes: beforeCsv.length, bom: [...beforeCsv.subarray(0, 3)] });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("Phase5BA uses real unmodified Chromium 149", browser.version().startsWith("149."), browser.version());
  const probe = await browser.newPage(); let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await probe.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close(); check("local production server is ready", serverReady, base);

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  const page = await desktop.newPage(); watch(page, "desktop"); await openExplorer(page);
  let chart = await chartState(page);
  check("default retains 5AX 34/31 model with size/colour disabled and one bounded Canvas", chart.total === 34 && chart.points === 31
    && chart.x === "population" && chart.y === "gdp" && chart.scale === "linear" && chart.size === "" && chart.colour === "" && chart.canvasNodes === 1, chart);
  const initialPixels = await chartPixels(page);
  check("both new controls offer none plus only actual number fields on keyboard focus", await page.locator("[data-explorer-chart-size] option").count() === 1
    && await select(page, "[data-explorer-chart-size]", "population") === undefined
    && await page.locator("[data-explorer-chart-size] option").count() === 19
    && !await page.locator("[data-explorer-chart-size] option").evaluateAll((nodes) => nodes.some((node) => node.value === "name")), await chartState(page));
  const sizePixels = await chartPixels(page);
  chart = await chartState(page);
  check("real population size changes Canvas pixels without changing 31 X/Y points", initialPixels !== sizePixels && chart.points === 31 && chart.size === "population"
    && chart.sizeMissing === 0 && chart.legends.some((legend) => legend.kind === "size" && legend.text.includes("人") && legend.text.includes("按原始数值显示")), chart);
  await select(page, "[data-explorer-chart-colour]", "gdp"); const colourPixels = await chartPixels(page); chart = await chartState(page);
  check("real GDP colour changes pixels again and exposes a continuous five-stop legend", sizePixels !== colourPixels && chart.colour === "gdp"
    && await page.locator('[data-explorer-chart-legend="colour"] .adv-scatter-colour-legend').evaluate((node) => node.style.background.includes("linear-gradient") && (node.style.background.match(/rgb\(|#[0-9a-f]{6}/g) || []).length === 5)
    && chart.legends.some((legend) => legend.kind === "colour" && legend.text.includes("百万 CNY")), chart);
  await select(page, "[data-explorer-chart-scale]", "log"); chart = await chartState(page);
  check("coordinate log does not transform size/colour or silently drop encoding-missing points", chart.scale === "log" && chart.points === 31
    && chart.encodingExclusions.includes("大小 普查人口 2020：可显示 31 条")
    && chart.encodingExclusions.includes("颜色 Wikipedia GDP 2024(r)：可显示 31 条") && chart.legends.every((legend) => legend.text.includes("按原始数值显示")), chart);
  await configureChart(page, "population", "gdp", "linear", "", ""); const restoredNone = await chartPixels(page);
  check("both encodings can be switched off independently of X/Y and scale", (await chartState(page)).size === "" && (await chartState(page)).colour === ""
    && (await chartState(page)).points === 31 && restoredNone === initialPixels, { initialPixels, restoredNone });

  await page.locator("[data-explorer-level]").selectOption("cities");
  await configureChart(page, "scalerank", "population", "linear", "official_gdp", "official_doctors");
  chart = await chartState(page);
  check("production city encoding-missing values keep all 80 drawable X/Y points with independent counts", chart.total === 80 && chart.points === 80
    && chart.size === "official_gdp" && chart.colour === "official_doctors" && chart.sizeMissing > 0 && chart.colourMissing > 0
    && chart.sizeMissing !== chart.colourMissing && chart.encodingExclusions.includes("仍保留可绘制的城市点"), chart);
  const cityEncodedPixels = await chartPixels(page);
  await select(page, "[data-explorer-chart-size]", "");
  check("turning off size preserves colour and all city points while changing actual pixels", (await chartState(page)).size === ""
    && (await chartState(page)).colour === "official_doctors" && (await chartState(page)).points === 80 && await chartPixels(page) !== cityEncodedPixels);
  await select(page, "[data-explorer-chart-size]", "official_gdp");
  const canvas = page.locator("[data-explorer-chart-canvas]"); await canvas.focus(); await canvas.press("Home");
  const homeId = await canvas.getAttribute("data-current-id"), homeText = await page.locator("[data-explorer-chart-current]").textContent();
  await canvas.press("End"); const endId = await canvas.getAttribute("data-current-id"), endText = await page.locator("[data-explorer-chart-current]").textContent();
  await canvas.press("ArrowLeft"); const previousId = await canvas.getAttribute("data-current-id");
  check("keyboard Home/End/arrows audit stable IDs and raw size/colour values with units and missing states", homeId && endId && homeId !== endId && previousId && previousId !== endId
    && homeText.includes("大小") && homeText.includes("颜色") && (homeText.includes("百万 CNY") || /暂缺|缺失/.test(homeText))
    && (endText.includes("人") || /暂缺|缺失/.test(endText)), { homeId, endId, previousId, homeText, endText });

  await setColumn(page, "scalerank", true); await closeColumns(page); await page.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  await configureChart(page, "scalerank", "official_gdp", "linear", "scalerank", "official_gdp"); chart = await chartState(page);
  check("Shanghai single point preserves exact 0/5392700 in both encodings and explicit constant legends", chart.status === "single" && chart.points === 1
    && chart.sizeMissing === 0 && chart.colourMissing === 0 && chart.legends.length === 2 && chart.legends.every((legend) => legend.text.includes("所有有效数值相同")), chart);
  await hoverSinglePoint(page);
  const shanghaiText = await page.locator("[data-explorer-chart-current]").textContent();
  check("Shanghai hover exposes original zero and GDP with encoding units", shanghaiText.includes("上海 · 横轴")
    && shanghaiText.includes("大小 Natural Earth 显示等级：0 等级") && shanghaiText.includes("颜色 行政区 GDP 2024：5392700 百万 CNY"), shanghaiText);
  const beforeMapSelection = await mapPixels(page); await canvas.focus(); await canvas.press("Enter");
  await page.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605"); await settle(page);
  check("encoded point activation still reuses real Shanghai map selection", await mapPixels(page) !== beforeMapSelection
    && await page.evaluate(() => window.__app.state.selectedCity?.name === "上海"));
  const pending = page.waitForEvent("download"); await page.locator("[data-explorer-export]").click();
  const download = await pending, afterCsv = await readFile(await download.path());
  check("Phase5AU Shanghai CSV stays byte-identical to authentic before", await download.failure() === null && afterCsv.equals(beforeCsv),
    { before: sha(beforeCsv), after: sha(afterCsv), bytes: afterCsv.length });
  const storage = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")));
  check("new chart settings never enter storage v1 or advisor hash", JSON.stringify(Object.keys(storage.state)) === JSON.stringify(["level", "query", "columns", "filter", "sort", "page"])
    && !("chart" in storage.state) && !await page.evaluate(() => [...new URLSearchParams(location.hash.slice(1)).keys()].some((key) => key.startsWith("explorer"))));

  await page.locator("[data-explorer-level]").selectOption("counties");
  await configureChart(page, "source_polygon_count", "source_vertex_count", "linear", "source_ring_count", "source_vertex_count");
  chart = await chartState(page); const countyPixels = await chartPixels(page), countySummary = chart.summary;
  check("all 2819 counties have bounded size/colour geometry in one Canvas and only 100 table rows", chart.total === 2819 && chart.points === 2819
    && chart.sizeMissing === 0 && chart.colourMissing === 0 && chart.canvasNodes === 1 && chart.descendantNodes < 90 && (await visibleIds(page)).length === 100, chart);
  await page.locator("[data-explorer-next]").click();
  check("pagination changes only table and never encoded full-result pixels/counts", (await visibleIds(page)).length === 100
    && (await page.locator("[data-explorer-page-label]").textContent()).includes("2 / 29") && await chartPixels(page) === countyPixels
    && (await chartState(page)).summary === countySummary);
  await page.locator("[data-explorer-sort]").selectOption("source_vertex_count"); await page.locator("[data-explorer-direction]").selectOption("desc");
  await canvas.focus();
  check("sorting updates encoded point navigation to the same stable order as the table", (await canvas.getAttribute("data-current-id")) === (await visibleIds(page))[0],
    { chartId: await canvas.getAttribute("data-current-id"), tableId: (await visibleIds(page))[0] });
  await page.locator("[data-explorer-filter-field]").selectOption("source_vertex_count"); await page.locator("[data-explorer-op]").selectOption(">=");
  await page.locator("[data-explorer-filter-value]").fill("1000"); await page.locator("[data-explorer-apply-filter]").click();
  check("typed filtering synchronizes full-result encodings and bounded table", (await chartState(page)).total === (await chartState(page)).points
    && (await chartState(page)).total === Number((await page.locator("[data-explorer-count]").textContent()).split("/")[0].replaceAll(",", "").trim()));
  await page.locator("[data-explorer-clear-filter]").click(); await page.locator("[data-explorer-query]").fill("110101");
  check("county search isolates exact stable ID without inventing null statistical encodings", (await chartState(page)).total === 1
    && JSON.stringify(await visibleIds(page)) === JSON.stringify(["110101"]));
  await page.locator("[data-explorer-level]").selectOption("deposits"); chart = await chartState(page);
  check("no-number level safely disables both encodings and keeps 1053 table records", chart.status === "unavailable" && chart.total === 1053 && chart.points === 0
    && chart.canvasHidden && await page.locator("[data-explorer-chart-size]").isDisabled() && await page.locator("[data-explorer-chart-colour]").isDisabled(), chart);

  await page.evaluate(async () => {
    const { createExplorerChart } = await import("./js/ext/advisors/explorerChart.js");
    const host = document.createElement("div"); host.id = "phase5ba-xss-fixture"; document.body.appendChild(host);
    const fields = [
      { key: "name", label: "名称", type: "text", unit: "", source: "test", year: "test", scope: "test" },
      ...["x", "y", "s", "c"].map((key) => ({ key, label: key === "s" ? "大小 <img src=x>" : key, type: "number", unit: "单位", source: "test", year: "test", scope: "test" })),
    ];
    const values = [
      ['stable-\"><script>alert(1)</script>', '<img data-phase5ba-xss src=x onerror="window.__phase5baXss=true">', 1, 2, -10, -5],
      ["zero", "真实零", 2, 3, 0, 0], ["null", "空值", 3, 4, null, null],
      ["nan", "NaN", 4, 5, NaN, NaN], ["infinity", "Infinity", 5, 6, Infinity, Infinity],
    ];
    const level = { id: "xss", fields, rows: values.map(([id, name, x, y, s, c], sourceIndex) => ({ id, name, sourceIndex, search: name.toLowerCase(), v: { name, x, y, s, c } })) };
    const chart = createExplorerChart(host, { onActivate: (id) => { window.__phase5baActivated = id; } });
    chart.render(level, { query: "", filter: null, sort: { field: "x", direction: "asc" }, page: 1 });
    window.__phase5baFixture = { chart, fields, state: { query: "", filter: null, sort: { field: "x", direction: "asc" }, page: 1 } };
  });
  const fixture = page.locator("#phase5ba-xss-fixture"); await configureChart(fixture, "x", "y", "linear", "s", "c");
  chart = await chartState(fixture);
  check("browser fixture keeps all five points while independently counting every missing or non-finite encoding", chart.points === 5 && chart.summary.includes("排除 0")
    && chart.sizeMissing === 3 && chart.colourMissing === 3 && chart.encodingExclusions.includes("可显示 2 条")
    && (chart.encodingExclusions.match(/暂缺或无效 3 条/g) || []).length === 2, chart);
  check("browser XSS fixture remains inert in encoding options, legends and descriptions", await page.locator("[data-phase5ba-xss]").count() === 0
    && !await page.evaluate(() => window.__phase5baXss) && await fixture.locator("img").count() === 0);
  const fixtureCanvas = fixture.locator("canvas"); await fixtureCanvas.focus(); await fixtureCanvas.press("Home"); await fixtureCanvas.press("Enter");
  check("keyboard activation audits exact XSS-shaped stable ID and negative raw encoding values", await page.evaluate(() => window.__phase5baActivated) === 'stable-\"><script>alert(1)</script>'
    && (await fixture.locator("[data-explorer-chart-current]").textContent()).includes("：-10 单位"));
  await fixtureCanvas.press("End");
  check("current-point description explicitly labels non-finite values missing rather than zero", (await fixture.locator("[data-explorer-chart-current]").textContent()).includes("暂无数据 单位（该字段暂缺，仍保留可绘制点）"));
  const missingPixels = await chartPixels(fixture); await configureChart(fixture, "x", "y", "linear", "", "");
  check("missing visual state has real Canvas pixels distinct from unencoded points", missingPixels !== await chartPixels(fixture));

  await page.evaluate(() => {
    const { chart, fields, state } = window.__phase5baFixture;
    const rows = [{ id: "a", name: "甲", x: 1, y: 2, s: null, c: null }, { id: "b", name: "乙", x: 2, y: 3, s: null, c: null }]
      .map((row, sourceIndex) => ({ ...row, sourceIndex, search: row.name, v: row }));
    chart.render({ id: "all-null", fields, rows }, state);
  });
  await configureChart(fixture, "x", "y", "linear", "s", "c");
  chart = await chartState(fixture);
  check("browser all-null encoding state preserves X/Y points and avoids a fabricated domain", chart.points === 2 && chart.sizeMissing === 2 && chart.colourMissing === 2
    && chart.legends.every((legend) => legend.text.includes("均暂缺有效数值")), chart);
  await page.evaluate(() => {
    const { chart, fields, state } = window.__phase5baFixture;
    const rows = [{ id: "a", name: "甲", x: 1, y: 2, s: 7, c: 7 }, { id: "b", name: "乙", x: 2, y: 3, s: 7, c: 7 }]
      .map((row, sourceIndex) => ({ ...row, sourceIndex, search: row.name, v: row }));
    chart.render({ id: "constant", fields, rows }, state);
  });
  chart = await chartState(fixture);
  check("browser constant encodings expose midpoint state and remain drawable", chart.points === 2 && chart.legends.every((legend) => legend.text.includes("一致的中点大小或颜色")), chart);
  await page.evaluate(() => {
    const { chart, fields, state } = window.__phase5baFixture;
    const row = { id: "single", name: "单点", x: 0, y: -2, s: 0, c: -7, sourceIndex: 0, search: "单点" }; row.v = { ...row };
    chart.render({ id: "single", fields, rows: [row] }, state);
  });
  check("browser single zero/negative encoding remains explicit and finite", (await chartState(fixture)).status === "single" && (await chartState(fixture)).points === 1
    && (await chartPixels(fixture)).length === 64);
  await page.evaluate(() => {
    const { chart, fields, state } = window.__phase5baFixture; chart.render({ id: "empty", fields, rows: [] }, state);
  });
  check("browser empty result hides Canvas and retains explicit empty state", (await chartState(fixture)).status === "empty" && (await chartState(fixture)).canvasHidden);
  const invalidModel = await page.evaluate(async () => {
    const { buildExplorerChartModel } = await import("./js/ext/advisors/explorerChart.js");
    const { fields, state } = window.__phase5baFixture;
    const row = { id: "one", name: "一", sourceIndex: 0, search: "一", v: { name: "一", x: 1, y: 2, s: 3, c: 4 } };
    const model = buildExplorerChartModel({ id: "invalid", fields, rows: [row] }, state, { x: "x", y: "y", size: "name", colour: "bad" });
    return { size: model.sizeField, colour: model.colourField, radius: model.points[0].radius, color: model.points[0].color };
  });
  check("browser pure model safely falls back illegal encoding fields to none", invalidModel.size === null && invalidModel.colour === null && invalidModel.radius === 2.4);
  await fixture.evaluate((node) => node.remove());

  await page.locator("[data-explorer-level]").selectOption("cities"); await page.locator("[data-explorer-query]").fill("");
  await configureChart(page, "scalerank", "population", "log", "official_students", "official_gdp");
  await captureFinal(page, jpegNames[0], "desktopEncodingCities"); await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const mobilePage = await mobile.newPage(); watch(mobilePage, "mobile"); await openExplorer(mobilePage);
  check("390x844 initial encoded controls have no document horizontal overflow", await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    await mobilePage.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })));
  await mobilePage.locator("[data-explorer-level]").selectOption("cities"); await setColumn(mobilePage, "scalerank", true); await closeColumns(mobilePage);
  await mobilePage.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  await configureChart(mobilePage, "scalerank", "official_gdp", "linear", "scalerank", "official_gdp"); chart = await chartState(mobilePage);
  check("390x844 touch UI preserves Shanghai exact encodings, two legends and old table row", chart.status === "single" && chart.points === 1 && chart.legends.length === 2
    && JSON.stringify(await visibleIds(mobilePage)) === JSON.stringify(["ne-1159151605"]) && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), chart);
  const mobileBeforeMap = await mapPixels(mobilePage), mobileCanvas = mobilePage.locator("[data-explorer-chart-canvas]");
  await mobileCanvas.scrollIntoViewIfNeeded(); const mobileBox = await mobileCanvas.boundingBox();
  await mobileCanvas.tap({ position: { x: mobileBox.width * 387 / 720, y: mobileBox.height * 157 / 360 } });
  await mobilePage.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605"); await settle(mobilePage);
  check("390x844 encoded point tap reuses existing real city selection and map pixels", await mapPixels(mobilePage) !== mobileBeforeMap
    && await mobilePage.evaluate(() => window.__app.state.selectedCity?.name === "上海") && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobileCanvas.focus(); await mobileCanvas.press("ArrowRight");
  check("mobile keyboard explanation retains exact size/colour raw values", (await mobileCanvas.getAttribute("data-current-id")) === "ne-1159151605"
    && (await mobilePage.locator("[data-explorer-chart-current]").textContent()).includes("：0 等级")
    && (await mobilePage.locator("[data-explorer-chart-current]").textContent()).includes("：5392700 百万 CNY"));
  await captureFinal(mobilePage, jpegNames[1], "mobileShanghaiEncoding"); await mobile.close();

  check("desktop and mobile have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all production HTTP requests succeeded", failedRequests.length === 0, failedRequests);
  check("chart interactions caused no external service requests", externalRequests.length === 0, externalRequests);
  const finalProductionText = Object.fromEntries(await Promise.all(DATA_FILES.map(async (name) => [name, await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8")])));
  check("production data bytes remain unchanged throughout browser acceptance", DATA_FILES.every((name) => productionText[name] === finalProductionText[name]));
  check("exactly two distinct quality-90 final frames are gated for output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && new Set(finalFrames.map((frame) => frame.chartHash)).size === 2
    && finalFrames.every((frame) => frame.quality === 90), finalFrames.map((frame) => ({ file: frame.file, chartHash: frame.chartHash, uiHash: frame.uiHash })));
  for (const name of jpegNames) await writeFile(path.join(MEDIA, name), captures.get(name)); jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5BA", mode: "after", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2", browser: browser?.version() || null,
    processId: process.pid, base, mediaDirectory: MEDIA, beforeSha256: sha(beforeText), beforeCsvSha256: sha(beforeCsv),
    productionSha256: Object.fromEntries(DATA_FILES.map((name) => [name, sha(productionText[name])])),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, externalRequests, finalFrames,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? [...captures].map(([file, body]) => ({ file, bytes: body.length, sha256: sha(body), quality: 90 })) : [],
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true }); await writeFile(path.join(OUT, "phase5ba-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BA Chromium: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM");
}

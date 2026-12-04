import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5ao"));
const NANJING = "ne-1159151385", EMPTY = "ne-1159151215";
const jpegNames = ["phase5ao-desktop-nanjing-resources.jpg", "phase5ao-mobile-390-resource-map.jpg"];
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const resourcesText = await readFile(path.join(ROOT, "web/data/resources.json"), "utf8");
const cities = JSON.parse(citiesText), resources = JSON.parse(resourcesText);
const production = new Map(resources.items.map((item, index) => [item.id, { item, index }]));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], pixelEvidence = {};
let browser = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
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
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText, url: request.url() }));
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
async function openCity(page, id, section = "resources") {
  await page.evaluate(({ id, section }) => window.__app.cityView.open(window.__app.cityById.get(id), { section }), { id, section });
  await page.waitForFunction((id) => window.__app.cityView.city?.id === id, id);
  await settle(page);
  const active = await page.evaluate(() => document.querySelector(".cv-tabs .on")?.dataset.tab);
  if (active !== section) throw new Error(`openCity section mismatch: ${JSON.stringify({ id, requested: section, active, state: brief(await snapshot(page)) })}`);
}
async function snapshot(page, scenario = "desktop") {
  return page.evaluate((scenario) => {
    const app = window.__app, dock = document.querySelector(".cv-dock"), section = dock?.querySelector('[data-sec="resources"]');
    const active = dock?.querySelector(".cv-tabs .on");
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      city: app.cityView.city?.id || null, cell: app.cityView.city?.cell ?? null, mode: app.mode,
      active: active?.dataset.tab || null, hash: location.hash,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale },
      resourceState: dock?.querySelector("[data-resources]")?.dataset.optionalState || null,
      resourceCount: Number(dock?.querySelector("[data-resource-count]")?.dataset.resourceCount || 0),
      rows: [...(dock?.querySelectorAll("[data-site]") || [])].map((row) => ({
        id: row.dataset.resourceId, index: Number(row.dataset.resourceIndex), cell: Number(row.dataset.resourceCell),
        type: row.dataset.resourceType, value: row.dataset.resourceValue === "" ? null : Number(row.dataset.resourceValue),
        current: row.getAttribute("aria-current"), text: row.innerText,
        rect: { left: row.getBoundingClientRect().left, right: row.getBoundingClientRect().right, top: row.getBoundingClientRect().top, bottom: row.getBoundingClientRect().bottom },
      })),
      text: section?.innerText || "", scrollWidth: document.documentElement.scrollWidth,
      modelIndices: app.cityView.model?.sites.map((site) => site.index) || [],
      highlightIndices: app.state.highlight?.resources ? [...app.state.highlight.resources].sort((a, b) => a - b) : [],
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, scenario);
}
const brief = (state) => ({ ...state, map: undefined, mapSha256: sha(state.map) });
async function mapResourceTarget(page) {
  return page.evaluate(() => {
    const app = window.__app, sites = app.cityView.model?.sites || [];
    const ids = new Set(sites.map((site) => site.item.id));
    for (const site of sites) {
      const [cx, cy] = app.cam.toScreen(app.w.grid.cx(site.item.cell), app.w.grid.cy(site.item.cell));
      for (let dy = -100; dy <= 100; dy += 4) for (let dx = -100; dx <= 100; dx += 4) {
        const x = Math.round(cx + dx), y = Math.round(cy + dy), hit = app.hitResource(x, y);
        if (ids.has(hit?.id) && document.elementFromPoint(x, y)?.id === "map") return { x, y, id: hit.id };
      }
    }
    return { id: null, showResources: app.state.showResources, sites: sites.map((site) => {
      const [x, y] = app.cam.toScreen(site.item.x, site.item.y);
      return { id: site.item.id, x, y, hit: app.hitResource(Math.round(x), Math.round(y))?.id || null,
        element: document.elementFromPoint(Math.round(x), Math.round(y))?.outerHTML?.slice(0, 180) || null };
    }) };
  });
}
async function captureFinal(page, name, scenario) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await snapshot(page, scenario));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted resource/map frame`, stable >= 4);
  const before = await snapshot(page, scenario);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await snapshot(page, scenario);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI) && sha(beforeMap) === frameHash
    && after.city === NANJING && after.active === "resources" && after.resourceCount === 6
    && afterMap.length > 10000 && first.length > 10000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a double-captured quality-90 asserted Nanjing Resources frame`, consistent,
    { bytes: first.length, firstHash: sha(first), secondHash: sha(second), frameHash, uiHash, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, scenario, quality: 90, bytes: first.length, jpegSha256: sha(first), width: after.width, height: after.height,
    physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr), frameHash, uiHash,
    mapDataLength: afterMap.length, state: afterUI });
}

try {
  await mkdir(OUT, { recursive: true });
  await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("installed real Chromium 149 is used", browser.version().startsWith("149."), browser.version());
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const desktop = await desktopContext.newPage(); watch(desktop, "desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await desktop.request.get(base)).ok()) break; } catch {}
    await desktop.waitForTimeout(100);
  }
  const servedResources = await desktop.request.get(`${base}/data/resources.json`), servedCities = await desktop.request.get(`${base}/data/cities.json`);
  check("local HTTP serves byte-identical unmodified production resources and cities", servedResources.ok() && servedCities.ok()
    && await servedResources.text() === resourcesText && await servedCities.text() === citiesText,
    { resourcesSha256: sha(resourcesText), citiesSha256: sha(citiesText) });
  await ready(desktop, `${base}/#city=${NANJING}&view=city&section=resources&at=4094,2633,2`);
  await desktop.waitForFunction(() => window.__app.cityView.city?.id === "ne-1159151385" && document.querySelector(".cv-tabs .on")?.dataset.tab === "resources");
  await desktop.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`[data-${name}]`)?.dataset.optionalState; return state && state !== "loading";
  }));
  await settle(desktop);
  let state = await snapshot(desktop);
  const expectedIds = ["wri-WRI1070758", "wri-WRI1061040", "wri-WRI1061055", "mrds-10182901", "mrds-10207321", "mrds-10231046"];
  check("Nanjing Resources deep link now lists six exact-cell production rows in category/value/null-stable order", state.city === NANJING && state.cell === 8635
    && state.active === "resources" && state.resourceState === "ready" && state.resourceCount === 6
    && JSON.stringify(state.rows.map((row) => row.id)) === JSON.stringify(expectedIds)
    && JSON.stringify(state.modelIndices) === JSON.stringify([1194, 1589, 1613, 387, 598, 659])
    && state.rows.every((row) => row.cell === 8635 && production.get(row.id)?.index === row.index && production.get(row.id)?.item.cell === row.cell), brief(state));
  check("values, units, source/id/type/province/cell/detail and MRDS null semantics reconcile to production", state.rows.every((row) => {
    const item = production.get(row.id).item;
    const text = row.text.replace(/\s+/g, " "), detail = item.detail.replace(/\bnull\b/gi, "暂无数据")
      .replace(/(容量数据年|投运年|业主|位置来源)\s*暂无数据/g, "$1暂缺").replace(/为\s*暂无数据/g, "暂缺").replace(/\s+/g, " ");
    const type = resources.types.find((entry) => entry.id === item.type), source = item.source === "wri_power" ? "WRI" : "USGS MRDS";
    return row.value === item.value && row.type === item.type && text.includes(type.name) && text.includes(source)
      && text.includes(item.province_id) && text.includes(`地图网格 #${item.cell}`) && text.includes(detail);
  }) && state.rows.slice(0, 3).every((row) => row.text.includes("MW"))
    && state.rows.slice(3).every((row) => row.value === null && row.text.includes("暂无数据"))
    && state.text.includes("MRDS 展示矿床与地点记录") && state.text.includes("不提供可合计的矿山产量"), state.rows);
  const subtotals = await desktop.locator("[data-resource-subtotal]").evaluateAll((rows) => rows.map((row) => ({ type: row.dataset.resourceSubtotal, value: Number(row.dataset.value), unit: row.dataset.unit, text: row.innerText })));
  check("WRI subtotals are separate same-type MW mapped subsets, never a city capacity total", JSON.stringify(subtotals.map((row) => [row.type, row.value, row.unit]))
    === JSON.stringify([["coal_plant", 2060, "MW"], ["gas_plant", 1480, "MW"]]) && state.text.includes("WRI 资源小计")
    && state.text.includes("小计仅用于浏览当前资源记录") && state.text.includes("同一网格相交不代表城市行政归属或运营状态"), subtotals);
  check("the existing highlight uses the six original production resource indices", JSON.stringify(state.highlightIndices) === JSON.stringify([387, 598, 659, 1194, 1589, 1613]), state.highlightIndices);

  const firstRow = desktop.locator('[data-resource-id="wri-WRI1070758"]');
  const beforeFocus = await snapshot(desktop);
  await firstRow.focus(); await desktop.waitForTimeout(150);
  const focused = await snapshot(desktop), focusStyle = await firstRow.evaluate((row) => ({
    active: document.activeElement === row, visible: row.matches(":focus-visible"), outline: parseFloat(getComputedStyle(row).outlineWidth), border: getComputedStyle(row).borderColor,
  }));
  check("keyboard focus visibly selects the first resource and changes real map pixels without moving the camera", focusStyle.active
    && (focusStyle.visible || focusStyle.outline > 0) && sha(focused.map) !== sha(beforeFocus.map)
    && JSON.stringify(focused.camera) === JSON.stringify(beforeFocus.camera), { focusStyle, beforeMap: sha(beforeFocus.map), focusedMap: sha(focused.map) });
  pixelEvidence.keyboardFocus = { before: sha(beforeFocus.map), after: sha(focused.map) };
  await desktop.keyboard.press("Enter"); await settle(desktop);
  const flown = await snapshot(desktop);
  check("Enter flies to the real WRI resource and changes both camera and map pixels", flown.camera.scale > focused.camera.scale
    && (Math.abs(flown.camera.x - focused.camera.x) > 0.01 || Math.abs(flown.camera.y - focused.camera.y) > 0.01)
    && sha(flown.map) !== sha(focused.map) && flown.active === "resources", { before: brief(focused), after: brief(flown) });
  pixelEvidence.keyboardEnter = { before: sha(focused.map), after: sha(flown.map) };
  await captureFinal(desktop, jpegNames[0], "desktopResources");

  const target = await mapResourceTarget(desktop);
  check("a real visible map hit resolves to a Nanjing production resource", Boolean(target && production.has(target.id)), target);
  await desktop.mouse.click(target.x, target.y);
  await desktop.waitForFunction((id) => document.querySelector(`[data-resource-id="${id}"]`)?.getAttribute("aria-current") === "true", target.id);
  await settle(desktop);
  const reverse = await snapshot(desktop);
  const selected = reverse.rows.find((row) => row.id === target.id);
  check("real map click opens/scrolls Resources to the exact resource row through the existing City View path", reverse.mode === "city" && reverse.city === NANJING
    && reverse.active === "resources" && reverse.hash.includes("section=resources") && selected.current === "true"
    && await desktop.evaluate((id) => document.activeElement?.dataset.resourceId === id, target.id)
    && await desktop.locator(`[data-resource-id="${target.id}"]`).evaluate((row) => {
      const rect = row.getBoundingClientRect(), dock = document.querySelector(".cv-dock").getBoundingClientRect();
      return rect.top >= dock.top && rect.bottom <= dock.bottom;
    }), { target, selected, hash: reverse.hash });

  await desktop.locator('.cv-tabs [data-tab="economy"]').click(); await settle(desktop);
  const economyHash = await desktop.evaluate(() => location.hash);
  await desktop.goBack(); await desktop.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "resources"); await settle(desktop);
  check("Back restores Resources after an existing-section navigation", (await snapshot(desktop)).active === "resources"
    && (await desktop.evaluate(() => location.hash)).includes("section=resources"), await desktop.evaluate(() => location.hash));
  await desktop.goForward(); await desktop.waitForFunction((hash) => location.hash === hash, economyHash); await settle(desktop);
  check("Forward restores Economy without losing city mode or production identity", (await snapshot(desktop)).city === NANJING
    && (await snapshot(desktop)).active === "economy" && await desktop.locator('[data-official-city="320100"]').count() === 1, economyHash);
  await desktop.locator('.cv-tabs [data-tab="landcover"]').click(); await settle(desktop);
  check("old Land cover section remains live with the unchanged Nanjing cell and samples", await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-cell") === "8635"
    && Number(await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-valid-samples")) > 0);

  await openCity(desktop, EMPTY);
  state = await snapshot(desktop);
  check("desktop Shenzhen is a ready exact-cell empty intersection, not a claim of no local resources", state.city === EMPTY && state.cell === 12164
    && state.active === "resources" && state.hash.includes("section=resources") && state.resourceState === "ready" && state.resourceCount === 0 && state.rows.length === 0
    && state.text.includes("这些网格暂无相交的资源记录") && !state.text.includes("WRI 资源小计"), brief(state));
  const unavailable = await desktop.evaluate((id) => {
    const app = window.__app; window.__phase5aoResources = app.data.resources; app.data.resources = null;
    app.cityView.open(app.cityById.get(id), { section: "resources" }); return true;
  }, NANJING);
  check("in-memory unavailable fixture starts distinctly from the empty production intersection", unavailable);
  await desktop.waitForFunction(() => document.querySelector("[data-resources]")?.dataset.optionalState === "unavailable");
  state = await snapshot(desktop);
  check("unavailable resource data is not rendered as an empty intersection or zero", state.resourceState === "unavailable" && state.rows.length === 0
    && state.text.includes("资源数据暂不可用") && !state.text.includes("这些网格暂无相交的资源记录"), brief(state));
  await desktop.evaluate(() => {
    const app = window.__app; app.data.resources = window.__phase5aoResources; delete window.__phase5aoResources;
  });
  await openCity(desktop, EMPTY);
  await openCity(desktop, NANJING);
  await desktop.waitForFunction(() => document.querySelectorAll("[data-site]").length === 6);
  await desktop.evaluate(() => window.__app.cityView.close()); await settle(desktop);
  check("City View teardown removes dock/legend/mode/section state and the transient resource highlight", await desktop.evaluate(() => window.__app.mode !== "city"
    && !document.querySelector(".cv-dock") && !document.querySelector(".cv-maplegend") && !location.hash.includes("view=city")
    && !location.hash.includes("section=") && window.__app.state.highlight == null), await desktop.evaluate(() => location.hash));
  await desktopContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, `${base}/#city=${NANJING}&view=city&section=resources`);
  await mobile.waitForFunction(() => window.__app.cityView.city?.id === "ne-1159151385" && document.querySelector(".cv-tabs .on")?.dataset.tab === "resources");
  await settle(mobile);
  state = await snapshot(mobile, "mobileResources");
  check("390x844 touch Nanjing Resources has six reachable rows, exact order and no horizontal overflow", state.width === 390 && state.height === 844
    && state.city === NANJING && state.active === "resources" && state.rows.length === 6 && state.scrollWidth <= 390
    && JSON.stringify(state.rows.map((row) => row.id)) === JSON.stringify(expectedIds)
    && state.rows.every((row) => row.rect.left >= 0 && row.rect.right <= 390 && row.rect.bottom - row.rect.top >= 44), brief(state));
  const mobileBefore = state;
  await mobile.locator('[data-resource-id="wri-WRI1070758"]').tap(); await settle(mobile);
  const mobileFlown = await snapshot(mobile, "mobileResources");
  check("real touch activation flies to the mapped resource and changes real mobile map pixels", sha(mobileFlown.map) !== sha(mobileBefore.map)
    && (mobileFlown.camera.scale > mobileBefore.camera.scale || Math.abs(mobileFlown.camera.x - mobileBefore.camera.x) > 0.01
      || Math.abs(mobileFlown.camera.y - mobileBefore.camera.y) > 0.01) && mobileFlown.active === "resources" && mobileFlown.scrollWidth <= 390,
    { before: brief(mobileBefore), after: brief(mobileFlown) });
  pixelEvidence.mobileTouch = { before: sha(mobileBefore.map), after: sha(mobileFlown.map) };
  await captureFinal(mobile, jpegNames[1], "mobileResources");
  await openCity(mobile, EMPTY);
  state = await snapshot(mobile, "mobileEmpty");
  check("390x844 touch Shenzhen empty intersection remains distinct, reachable and overflow-free", state.city === EMPTY && state.active === "resources"
    && state.hash.includes("section=resources") && state.resourceState === "ready" && state.rows.length === 0 && state.text.includes("这些网格暂无相交的资源记录") && state.scrollWidth <= 390, brief(state));
  await mobileContext.close();

  check("all desktop/mobile normal and labelled in-memory scenarios have zero console errors", consoleErrors.length === 0, consoleErrors);
  check("all required local production requests succeed without HTTP fault injection", failedRequests.length === 0, failedRequests);
  check("exactly two distinct asserted final frames are gated for quality-90 JPEG output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && new Set(finalFrames.map((frame) => frame.frameHash)).size === 2
    && finalFrames.every((frame) => frame.quality === 90 && frame.mapDataLength > 10000), finalFrames.map((frame) => ({ file: frame.file, frameHash: frame.frameHash, uiHash: frame.uiHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AO", mode: "after", baseline: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13", processId: process.pid,
    browser: browser?.version() || null, base, productionSha256: { cities: sha(citiesText), resources: sha(resourcesText) },
    stableIds: { nanjing: NANJING, empty: EMPTY }, assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length, pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, pixelEvidence, finalFrames, jpeg, productionJsonOverridden: false,
    unavailableFixture: "in-memory app.data.resources=null only; no route, file or production response changed",
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ao-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AO Chromium: ${report.passed}/${report.assertions} assertions; ${jpeg.length} JPEG written; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

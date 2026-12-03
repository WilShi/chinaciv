import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";
import { buildEventCatalog, earthquakeLayerHref, queryEventCatalog } from "../web/js/ui/pediaEventCatalog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ay");
const jpegNames = ["phase5ay-desktop-event.jpg", "phase5ay-mobile-390-event.jpg"];
const productionText = await readFile(path.join(ROOT, "web/data/disasters.json"), "utf8");
const production = JSON.parse(productionText);
const sources = JSON.parse(await readFile(path.join(ROOT, "web/data/sources.json"), "utf8"));
const model = buildEventCatalog(production, sources);
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], expectedFailures = [], expectedConsoleErrors = [], historyResults = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser, browserVersion = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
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
function watch(page, label, expected = false) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const entry = { label, text: message.text() };
    if (expected && /Failed to load resource: the server responded with a status of (404|500)/.test(entry.text)) expectedConsoleErrors.push(entry);
    else consoleErrors.push(entry);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    (expected ? expectedFailures : failedRequests).push({ label, status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => (expected ? expectedFailures : failedRequests).push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(60);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (new URL(url).hash.includes("page=events")) await page.waitForSelector('[data-event-catalog][data-status="ready"]');
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (await page.locator('[data-event-catalog][data-status="loading"]').count()) await page.waitForSelector('[data-event-catalog][data-status="ready"]');
  await settle(page);
}
async function openPage(context, label, url) {
  const page = await context.newPage(); watch(page, label); await ready(page, url); return page;
}
async function snapshot(page) {
  return page.evaluate(() => ({
    hash: location.hash, history: history.length,
    pediaOpen: window.__app.pedia.isOpen, pediaPage: window.__app.pedia.page,
    advisor: window.__app.advisors?.current || null,
    stateId: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips,
    lens: window.__app.state.lens?.id || null, band: window.__app.state.band,
    camera: { x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale },
    layers: window.__app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
    focusInsidePedia: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    focusTag: document.activeElement?.id || document.activeElement?.dataset?.eventSearch || document.activeElement?.tagName,
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
const brief = (state) => ({ ...state, map: sha(state.map) });
async function search(page, query) {
  await page.locator("[data-event-search]").fill(query);
  await page.waitForFunction((value) => document.querySelector("[data-event-search]")?.value === value
    && document.querySelector("[data-event-result-status]")?.textContent.length > 0, query);
}
async function reset(page) {
  await page.locator("[data-event-reset]").click();
  await page.waitForSelector('[data-event-catalog][data-status="ready"]');
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleCopy = [...body.querySelectorAll("h2,h3,h4,p,th,td,label,button")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText);
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash,
      open: app.pedia.isOpen, page: app.pedia.page, bodyScrollTop: body.scrollTop,
      visibleEvents: [...body.querySelectorAll("[data-event-id]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => row.dataset.eventId),
      visibleText: visibleCopy.join("\n"), requiredTextPresent: requiredText.every((text) => visibleCopy.join("\n").includes(text)),
      documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function prepareCapture(page, scenario) {
  const id = scenario === "desktopEvent" ? "us70006t1x" : scenario === "mobileEvent" ? "us7000m9g4" : null;
  if (!id) throw new Error(`unknown capture ${scenario}`);
  await search(page, id);
  await page.locator(`[data-event-id="${id}"]`).evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest" }));
}
async function captureFinal(page, name, scenario, requiredText) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, scenario, requiredText));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page, scenario, requiredText);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, scenario, requiredText);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  const consistent = first.equals(second) && firstHash === secondHash && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && after.requiredTextPresent && afterMap.length > 10000 && first.length > 10000
    && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a double-captured quality-90 final-state/final-frame JPEG`, consistent,
    { bytes: first.length, firstHash, secondHash, frameHash, uiHash, requiredText, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, scenario, requiredText, quality: 90, bytes: first.length, jpegSha256: firstHash,
    width: after.width, height: after.height, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    frameHash, uiHash, mapDataLength: afterMap.length, state: afterUI });
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium is used", browserVersion.startsWith("149."), browserVersion);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "desktop-catalog");
  const disasterRequests = []; page.on("request", (request) => { if (request.url().endsWith("/data/disasters.json")) disasterRequests.push(request.url()); });
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/disasters.json`);
  check("real local HTTP serves byte-identical protected production disasters.json", served.ok() && await served.text() === productionText, productionSha256);
  await ready(page, `${base}/#page=events`);
  const catalog = await page.locator("[data-event-catalog]").evaluate((element) => ({
    status: element.dataset.status, events: Number(element.dataset.eventCount), sources: Number(element.dataset.sourceCount),
    rows: element.querySelectorAll("[data-event-id]").length,
    loaderStatus: window.__app.dataStatus.disasters,
    productionReference: window.__app.data.disasters.events[0].id,
    text: element.innerText,
  }));
  check("desktop live catalog reconciles 851 production records while rendering a bounded page", catalog.status === "ready"
    && catalog.events === production.events.length && catalog.events === 851 && catalog.sources === 1 && catalog.rows === 25
    && catalog.loaderStatus === "ready" && catalog.productionReference === production.events[0].id
    && catalog.text.includes("M≥4.5") && catalog.text.includes("2020-01-01 至 2025-01-01（排他结束）")
    && catalog.text.includes("17–55°N / 72–136°E") && catalog.text.includes("现有中国省级几何")
    && catalog.text.includes("事件发布的 scale") && catalog.text.includes("deaths / declarations / losses / fema_equivalent 均为 null"), { ...catalog, text: undefined });
  const first = await page.locator('[data-event-id="us70006t1x"]').evaluate((row) => ({ text: row.innerText,
    year: row.dataset.eventYear, magnitude: row.dataset.eventMagnitude, depth: row.dataset.eventDepth }));
  check("desktop first row exposes exact real USGS fields without locale conversion", first.year === String(production.events[0].year)
    && first.magnitude === String(production.events[0].magnitude) && first.depth === String(production.events[0].depth_km)
    && first.text.includes(production.events[0].time) && first.text.includes(production.events[0].updated)
    && first.text.includes(production.events[0].place) && first.text.includes("magnitude_type=mb")
    && first.text.includes("510000") && first.text.includes("reviewed") && first.text.includes("usgs_earthquakes"), first);
  check("map and Almanac share exactly one cached disasters request", disasterRequests.length === 1, disasterRequests);

  for (const query of ["us70006t1x", "Zigong", "510000"]) {
    await search(page, query);
    const expected = queryEventCatalog(model, { query });
    const result = await page.locator("#event-catalog-table").evaluate((table) => ({ matched: Number(table.dataset.eventMatched),
      rows: table.querySelectorAll("[data-event-id]").length, first: table.querySelector("[data-event-id]")?.dataset.eventId }));
    check(`real UI search reconciles ${query}`, result.matched === expected.matched && result.rows === expected.rows.length
      && result.first === expected.rows[0]?.id, { ...result, expected: { matched: expected.matched, first: expected.rows[0]?.id } });
  }
  await search(page, "us70006t1x");
  check("search rerender preserves keyboard focus and caret", await page.locator("[data-event-search]").evaluate((input) => document.activeElement === input && input.selectionStart === input.value.length));
  await reset(page);
  await page.locator("[data-event-year-filter]").selectOption("2024");
  check("year filter uses real 2024 count", await page.locator("#event-catalog-table").getAttribute("data-event-matched") === String(model.byYear[2024]));
  await page.locator("[data-event-min-magnitude]").fill("6");
  check("combined year and minimum magnitude filter matches independent production query", await page.locator("#event-catalog-table").getAttribute("data-event-matched") === String(queryEventCatalog(model, { year: 2024, minMagnitude: 6 }).matched));
  await reset(page);
  await page.locator("[data-event-min-depth]").fill("10");
  await page.locator("[data-event-max-depth]").fill("40");
  check("depth range filter matches real depth_km values", await page.locator("#event-catalog-table").getAttribute("data-event-matched") === String(queryEventCatalog(model, { minDepth: 10, maxDepth: 40 }).matched));
  await reset(page);
  await page.locator("[data-event-sort]").selectOption("magnitude");
  await page.locator('[data-event-direction="asc"]').click();
  const maximum = queryEventCatalog(model, { sort: "magnitude", direction: "desc" }).rows[0];
  check("magnitude descending sort exposes the real maximum and descending aria-sort", await page.locator("[data-event-id]").first().getAttribute("data-event-id") === maximum.id
    && maximum.id === "us7000m9g4" && await page.locator('th[data-sort-field="magnitude"]').getAttribute("aria-sort") === "descending", { id: maximum.id, magnitude: maximum.magnitude });
  const lastPage = Math.ceil(production.events.length / 25);
  await page.locator(`.event-pagination [data-event-page="${lastPage}"][aria-label]`).click();
  check("bounded last page follows numeric descending order", await page.locator("#event-catalog-table").evaluate((table) => Number(table.dataset.eventPage) === Number(table.dataset.eventPageCount)
    && [...table.querySelectorAll("[data-event-id]")].every((row) => Number(row.dataset.eventMagnitude) >= 4.5)));
  await page.locator('.event-pagination [data-event-page="1"][aria-label]').click();
  check("pagination and sort controls retain keyboard focus after rerender", await page.evaluate(() => document.activeElement?.matches('[data-event-page="1"][aria-label]')));
  await page.locator("[data-event-search]").focus();
  check("catalog controls have visible keyboard focus styling", await page.locator("[data-event-search]").evaluate((input) => {
    const style = getComputedStyle(input); return document.activeElement === input && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));
  await search(page, `<img src=x onerror="window.__phase5ayXss=1">`);
  check("illegal/XSS search stays text, produces no records and clearly is not a national zero", await page.evaluate(() => document.querySelectorAll("[data-event-id]").length === 0
    && !window.__phase5ayXss && !document.querySelector('#pedia-body img[src="x"]') && document.querySelector("[data-event-search]").value.includes("<img")
    && document.querySelector(".event-empty").innerText.includes("这不等于全国无地震")));
  await reset(page);
  await page.evaluate(() => {
    window.__phase5aySourceClicks = [];
    document.getElementById("pedia-body").addEventListener("click", (event) => {
      const link = event.target.closest("[data-event-source]"); if (!link) return;
      event.preventDefault(); window.__phase5aySourceClicks.push({ href: link.getAttribute("href"), target: link.target, rel: link.rel });
    }, true);
  });
  await page.locator('[data-event-source="usgs_earthquakes"]').click();
  check("real USGS source link is clickable with exact URL and safe external target", await page.evaluate((expected) => window.__phase5aySourceClicks.some((row) => row.href === expected.homepage && row.target === "_blank" && row.rel.split(/\s+/).includes("noopener")), sources.find((source) => source.id === "usgs_earthquakes")));
  check("all catalog operations reuse the one cached request", disasterRequests.length === 1, disasterRequests);
  await prepareCapture(page, "desktopEvent");
  await captureFinal(page, jpegNames[0], "desktopEvent", ["us70006t1x", "41 km SE of Zigong, China", "2020-01-01T03:01:58.092Z", "magnitude_type=mb"]);
  await page.close();

  for (const definition of PEDIA_PAGES) {
    const deep = await openPage(desktop, `after-deep-${definition.slug}`, `${base}/#state=710000&page=${definition.slug}`);
    const direct = await snapshot(deep);
    check(`after canonical ${definition.slug} deep link restores Taiwan and focus`, direct.pediaOpen && direct.pediaPage === definition.slug
      && direct.stateId === "710000" && direct.focusInsidePedia && new URLSearchParams(direct.hash.slice(1)).get("page") === definition.slug, brief(direct));
    const history = direct.history; await reload(deep); const current = await snapshot(deep);
    check(`after ${definition.slug} Reload retains page/focus without new history`, current.hash === direct.hash && current.pediaPage === definition.slug
      && current.pediaOpen && current.focusInsidePedia && current.history === history, brief(current));
    await deep.close();
  }

  const historyPage = await openPage(desktop, "after-nine-page-history", base);
  const initial = await snapshot(historyPage); await historyPage.locator("#btn-pedia").click(); await settle(historyPage);
  const checkpoints = [initial, await snapshot(historyPage)];
  for (const definition of PEDIA_PAGES.slice(1)) {
    await historyPage.locator(`#pedia-nav [data-slug="${definition.slug}"]`).click(); await settle(historyPage);
    checkpoints.push(await snapshot(historyPage));
  }
  await historyPage.keyboard.press("Escape"); await settle(historyPage); checkpoints.push(await snapshot(historyPage));
  check("after open, all nine pages and close preserve one history step and invoking focus", checkpoints[1].focusInsidePedia
    && checkpoints.at(-1).focusTag === "btn-pedia" && checkpoints.every((row, index) => index === 0 || row.history === initial.history + index), checkpoints.map(brief));
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    await historyPage.goBack(); await historyPage.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(historyPage);
    const current = await snapshot(historyPage), pass = current.hash === checkpoints[i].hash && current.pediaPage === checkpoints[i].pediaPage && current.pediaOpen === checkpoints[i].pediaOpen;
    historyResults.push({ direction: "Back", page: checkpoints[i].pediaPage, pass });
    check(`after Back restores ${checkpoints[i].pediaPage || "closed map"}`, pass, brief(current));
  }
  for (let i = 1; i < checkpoints.length; i++) {
    await historyPage.goForward(); await historyPage.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(historyPage);
    const current = await snapshot(historyPage), pass = current.hash === checkpoints[i].hash && current.pediaPage === checkpoints[i].pediaPage && current.pediaOpen === checkpoints[i].pediaOpen;
    historyResults.push({ direction: "Forward", page: checkpoints[i].pediaPage, pass });
    check(`after Forward restores ${checkpoints[i].pediaPage || "closed map"}`, pass, brief(current));
  }
  await historyPage.close();

  const layerInput = "#lens=gdp&state=710000&at=4094,2633,1.5&advisor=energy&layers=none&filter=coal_plant%40500&page=events&extension=keep";
  const layerPage = await openPage(desktop, "earthquakes-layer-link", `${base}/${layerInput}`);
  const original = await snapshot(layerPage), originalMap = sha(original.map);
  const layerLink = layerPage.locator('[data-event-link="earthquakes"]'); await layerLink.scrollIntoViewIfNeeded();
  await layerLink.focus(); await layerPage.keyboard.press("Enter");
  await layerPage.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.ui.mapToggles().find((row) => row.id === "earthquakes")?.on);
  await settle(layerPage);
  const target = await snapshot(layerPage), targetMap = sha(target.map);
  const beforeParams = new URLSearchParams(original.hash.slice(1)), afterParams = new URLSearchParams(target.hash.slice(1));
  const preserved = ["lens", "state", "at", "advisor", "filter", "extension"].every((key) => beforeParams.get(key) === afterParams.get(key));
  check("keyboard earthquakes link closes Almanac and preserves camera/selection/lens/advisor/extension hash", afterParams.toString() === new URLSearchParams(earthquakeLayerHref(original.hash).slice(1)).toString()
    && target.history === original.history + 1 && target.pediaPage === null && target.layers.find((row) => row.id === "earthquakes")?.on
    && target.layers.filter((row) => row.on).map((row) => row.id).join(",") === "earthquakes" && preserved && !afterParams.has("page")
    && !afterParams.has("event") && !afterParams.has("event_id") && target.stateId === "710000" && target.lens === "gdp" && target.advisor === "energy"
    && target.focusTag !== "BODY" && targetMap !== originalMap, { original: brief(original), target: brief(target) });
  await reload(layerPage);
  const layerReloaded = await snapshot(layerPage);
  check("earthquakes Reload restores exact layer hash and real map pixels", layerReloaded.hash === target.hash && layerReloaded.history === target.history
    && layerReloaded.layers.find((row) => row.id === "earthquakes")?.on && sha(layerReloaded.map) === targetMap, { target: brief(target), reloaded: brief(layerReloaded) });
  await layerPage.goBack(); await layerPage.waitForFunction((hash) => location.hash === hash, original.hash);
  await layerPage.waitForSelector('[data-event-catalog][data-status="ready"]'); await settle(layerPage);
  const layerBack = await snapshot(layerPage);
  check("earthquakes Back restores Almanac, focus and original map pixels", layerBack.hash === original.hash && layerBack.pediaOpen && layerBack.pediaPage === "events"
    && layerBack.focusInsidePedia && !layerBack.layers.find((row) => row.id === "earthquakes")?.on && sha(layerBack.map) === originalMap, brief(layerBack));
  await layerPage.goForward(); await layerPage.waitForFunction((hash) => location.hash === hash, target.hash); await settle(layerPage);
  const layerForward = await snapshot(layerPage);
  check("earthquakes Forward restores target layer and map pixels without duplicate history", layerForward.hash === target.hash && !layerForward.pediaOpen
    && layerForward.layers.find((row) => row.id === "earthquakes")?.on && sha(layerForward.map) === targetMap, brief(layerForward));
  await layerPage.close();

  const resourcesPage = await openPage(desktop, "resources-nonregression", `${base}/#page=resources`);
  check("5AP resources and 5AW infrastructure remain present beside the new module", await resourcesPage.evaluate(() => document.querySelectorAll("[data-resource-row]").length === 7
    && document.querySelectorAll("[data-resource-link]").length === 7 && document.querySelectorAll("[data-infrastructure-airport]").length === 25
    && document.querySelectorAll("[data-infrastructure-port]").length === 23
    && [...document.querySelectorAll("[data-infrastructure-link]")].map((link) => link.dataset.infrastructureLink).sort().join(",") === "hubs,rail,roads"));
  await resourcesPage.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch", `${base}/#page=events`);
  const mobileInitial = await touch.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    rows: document.querySelectorAll("[data-event-id]").length,
    bodyClientHeight: document.getElementById("pedia-body").clientHeight, bodyScrollHeight: document.getElementById("pedia-body").scrollHeight,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement) }));
  check("390x844 touch catalog has bounded records, focus and no document horizontal overflow", mobileInitial.width === 390 && mobileInitial.height === 844
    && mobileInitial.scrollWidth <= 390 && mobileInitial.rows === 25 && mobileInitial.focusInside && mobileInitial.bodyScrollHeight > mobileInitial.bodyClientHeight, mobileInitial);
  await touch.locator('.event-pagination [data-event-page="2"][aria-label]').tap();
  check("real touch pagination reaches event page two without overflow", await touch.locator("#event-catalog-table").getAttribute("data-event-page") === "2"
    && await touch.evaluate(() => document.documentElement.scrollWidth <= 390));
  await search(touch, "us7000m9g4");
  const mobileRow = await touch.locator('[data-event-id="us7000m9g4"]').evaluate((row) => {
    const controls = [...document.querySelectorAll(".event-controls input, .event-controls select, .event-controls button, .event-pagination button:not([disabled]), .event-layer-link")];
    return { text: row.innerText, noOverflow: document.documentElement.scrollWidth <= innerWidth && row.scrollWidth <= row.clientWidth + 1,
      touchControls: controls.every((control) => control.getBoundingClientRect().height >= 44) };
  });
  check("mobile maximum-magnitude row is readable and all controls are touch-sized", mobileRow.noOverflow && mobileRow.touchControls
    && mobileRow.text.includes("15 km S of Hualien City, Taiwan") && mobileRow.text.includes("7.4") && mobileRow.text.includes("magnitude_type=mww"), mobileRow);
  await prepareCapture(touch, "mobileEvent");
  await captureFinal(touch, jpegNames[1], "mobileEvent", ["us7000m9g4", "15 km S of Hualien City, Taiwan", "7.4", "magnitude_type=mww"]);
  await touch.close();

  const delayed = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
  const loading = await delayed.newPage(); watch(loading, "loading-stale-ready");
  let releaseDisasters, delayedRequests = 0;
  const gate = new Promise((resolve) => { releaseDisasters = resolve; });
  await loading.route("**/data/disasters.json", async (route) => {
    delayedRequests++; await gate;
    await route.fulfill({ status: 200, contentType: "application/json", body: productionText });
  });
  await loading.goto(`${base}/#page=events`, { waitUntil: "domcontentloaded" });
  await loading.waitForSelector('[data-event-catalog][data-status="loading"]');
  check("delayed shared response exposes a real loading state", await loading.evaluate(() => window.__app.dataStatus.disasters === "loading"));
  await loading.locator('#pedia-nav [data-slug="sources"]').click();
  releaseDisasters();
  await loading.waitForFunction(() => window.__app.dataStatus.disasters === "ready" && window.__app.data.disasters?.events.length === 851);
  check("page switch prevents the stale response from replacing the Sources page", await loading.evaluate(() => window.__app.pedia.page === "sources"
    && !document.querySelector("[data-event-catalog]") && document.querySelector("#pedia-body").innerText.includes("数据来源与缓存校验")));
  await loading.locator('#pedia-nav [data-slug="events"]').click();
  await loading.waitForSelector('[data-event-catalog][data-status="ready"]');
  check("returning to Events renders the cached ready response without another request", delayedRequests === 1
    && await loading.locator("[data-event-id]").count() === 25, delayedRequests);
  await delayed.close();

  for (const [status, expected] of [[404, "unavailable"], [500, "failed"]]) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
    const failurePage = await context.newPage(); watch(failurePage, `expected-${status}`, true);
    let requests = 0;
    await failurePage.route("**/data/disasters.json", (route) => { requests++; return route.fulfill({ status, body: status === 404 ? "missing" : "failure" }); });
    await failurePage.goto(`${base}/#page=events`, { waitUntil: "networkidle" });
    await failurePage.waitForSelector(`[data-event-catalog][data-status="${expected}"]`);
    check(`${status} maps to explicit ${expected} UI without fabricated records`, await failurePage.evaluate((state) => window.__app.dataStatus.disasters === state
      && document.querySelectorAll("[data-event-id]").length === 0, expected));
    await failurePage.locator('#pedia-nav [data-slug="sources"]').click(); await failurePage.locator('#pedia-nav [data-slug="events"]').click();
    await failurePage.waitForSelector(`[data-event-catalog][data-status="${expected}"]`);
    check(`${expected} terminal state is retained on page switches without retry`, requests === 1, requests);
    await context.close();
  }

  check("all desktop/mobile loader and history scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all unmodified production scenarios have zero failed requests", failedRequests.length === 0, failedRequests);
  check("only the intentional 404/500 probes have expected failing responses", expectedFailures.length === 2
    && expectedFailures.map((row) => row.status).sort().join(",") === "404,500", expectedFailures);
  check("only Chromium's two intentional HTTP resource messages are excluded from application errors", expectedConsoleErrors.length === 2
    && expectedConsoleErrors.every((row) => /status of (404|500)/.test(row.text)), expectedConsoleErrors);
  check("exactly two distinct asserted Phase5AY final frames are gated for JPEG output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AY", mode: "after", baseline: "8640cfb4beebff0c616a15df24bca8e3504954a5",
    beforeReport: path.join(OUT, "phase5ay-before-report.json"), processId: process.pid, browser: browserVersion, base, productionSha256,
    productionCounts: { events: model.count, byYear: model.byYear, sources: model.sources.length },
    productionSamples: ["us70006t1x", "us7000m9g4", "us6000pgc2"].map((id) => model.events.find((row) => row.id === id)),
    assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, expectedFailures, expectedConsoleErrors, historyResults, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ay-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AY report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

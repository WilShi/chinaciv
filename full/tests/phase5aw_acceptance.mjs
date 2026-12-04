import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";
import { buildInfrastructureCatalog, infrastructureLayerHref } from "../web/js/ui/pediaInfrastructureCatalog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aw");
const jpegNames = ["phase5aw-desktop-airports.jpg", "phase5aw-mobile-390-airport.jpg"];
const productionText = await readFile(path.join(ROOT, "web/data/infrastructure.json"), "utf8");
const production = JSON.parse(productionText);
const sources = JSON.parse(await readFile(path.join(ROOT, "web/data/sources.json"), "utf8"));
const model = buildInfrastructureCatalog(production, sources);
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], expectedFailures = [], expectedConsoleErrors = [], historyResults = [], layerEvidence = [];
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
  if (new URL(url).hash.includes("page=resources")) await page.waitForSelector('[data-infrastructure-catalog][data-status="ready"]');
  if (new URL(url).hash.includes("advisor=energy")) await page.waitForFunction(() => window.__app.advisors?.current === "energy" && document.querySelectorAll(".adv-explain").length === 7);
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (await page.locator('[data-infrastructure-catalog][data-status="loading"]').count()) await page.waitForSelector('[data-infrastructure-catalog][data-status="ready"]');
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
    focusTag: document.activeElement?.id || document.activeElement?.tagName,
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
const brief = (state) => ({ ...state, map: sha(state.map) });
async function search(page, query) {
  await page.locator("[data-airport-search]").fill(query);
  await page.waitForFunction((value) => document.querySelector("[data-airport-search]")?.value === value
    && document.querySelector("[data-airport-result-status]")?.textContent.length > 0, query);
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
      visibleAirports: [...body.querySelectorAll("[data-infrastructure-airport]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => row.dataset.infrastructureAirport),
      visibleText: visibleCopy.join("\n"), requiredTextPresent: requiredText.every((text) => visibleCopy.join("\n").includes(text)),
      documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function prepareCapture(page, scenario) {
  if (scenario === "desktopAirports") {
    await page.locator(".infrastructure-airport-controls").evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest" }));
  } else if (scenario === "mobileAirport") {
    await search(page, "PVG");
    await page.locator('[data-infrastructure-airport="ourairports-27223"]').evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest" }));
  } else throw new Error(`unknown capture ${scenario}`);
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
async function verifyLayer(context, layer, keyboard) {
  const input = "#lens=gdp&state=710000&at=4094,2633,1.5&advisor=energy&layers=none&filter=coal_plant%40500&page=resources";
  const page = await openPage(context, `layer-${layer}`, `${base}/${input}`);
  const original = await snapshot(page), originalMap = sha(original.map);
  const link = page.locator(`[data-infrastructure-link="${layer}"]`); await link.scrollIntoViewIfNeeded();
  const href = await link.getAttribute("href");
  if (keyboard) { await link.focus(); await page.keyboard.press("Enter"); } else await link.click();
  await page.waitForFunction((id) => !window.__app.pedia.isOpen && window.__app.ui.mapToggles().find((row) => row.id === id)?.on, layer);
  await settle(page);
  const target = await snapshot(page), targetMap = sha(target.map);
  const beforeParams = new URLSearchParams(original.hash.slice(1)), afterParams = new URLSearchParams(target.hash.slice(1));
  const preserved = ["lens", "state", "at", "advisor", "filter"].every((key) => beforeParams.get(key) === afterParams.get(key));
  check(`${layer} native ${keyboard ? "keyboard" : "mouse"} link closes Almanac and preserves hash/entity/advisor state`, afterParams.toString() === new URLSearchParams(infrastructureLayerHref(layer, original.hash).slice(1)).toString()
    && target.history === original.history + 1 && target.pediaPage === null && target.layers.find((row) => row.id === layer)?.on
    && target.layers.filter((row) => row.on).map((row) => row.id).join(",") === layer && preserved && !afterParams.has("page")
    && target.stateId === "710000" && target.lens === "gdp" && target.advisor === "energy" && target.focusTag !== "BODY" && targetMap !== originalMap,
  { original: brief(original), target: brief(target), href });
  await reload(page);
  const reloaded = await snapshot(page);
  check(`${layer} Reload restores exact layer hash and map pixels`, reloaded.hash === target.hash && reloaded.history === target.history
    && reloaded.layers.find((row) => row.id === layer)?.on && sha(reloaded.map) === targetMap, { target: brief(target), reloaded: brief(reloaded) });
  await page.goBack(); await page.waitForFunction((hash) => location.hash === hash, original.hash);
  await page.waitForSelector('[data-infrastructure-catalog][data-status="ready"]'); await settle(page);
  const back = await snapshot(page), backPass = back.hash === original.hash && back.pediaOpen && back.pediaPage === "resources"
    && back.focusInsidePedia && back.layers.every((row) => !row.on) && sha(back.map) === originalMap;
  historyResults.push({ layer, direction: "Back", expected: original.hash, actual: back.hash, pass: backPass });
  check(`${layer} Back restores Almanac, focus, all-off layers and original map pixels`, backPass, brief(back));
  await page.goForward(); await page.waitForFunction((hash) => location.hash === hash, target.hash); await settle(page);
  const forward = await snapshot(page), forwardPass = forward.hash === target.hash && !forward.pediaOpen
    && forward.layers.find((row) => row.id === layer)?.on && sha(forward.map) === targetMap;
  historyResults.push({ layer, direction: "Forward", expected: target.hash, actual: forward.hash, pass: forwardPass });
  check(`${layer} Forward restores target layer and map pixels without duplicate history`, forwardPass, brief(forward));
  layerEvidence.push({ layer, originalMap, targetMap, href });
  await page.close();
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium is used", browserVersion.startsWith("149."), browserVersion);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "desktop-catalog");
  const infrastructureRequests = []; page.on("request", (request) => { if (request.url().endsWith("/data/infrastructure.json")) infrastructureRequests.push(request.url()); });
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/infrastructure.json`);
  check("real local HTTP serves byte-identical protected production infrastructure.json", served.ok() && await served.text() === productionText, productionSha256);
  await ready(page, `${base}/#page=resources`);
  const catalog = await page.locator("[data-infrastructure-catalog]").evaluate((element) => ({
    status: element.dataset.status, roads: Number(element.dataset.roadCount), rail: Number(element.dataset.railCount),
    airports: Number(element.dataset.airportCount), caacJoined: Number(element.dataset.caacJoined),
    caacSourceRows: Number(element.dataset.caacSourceRows), ports: Number(element.dataset.portCount),
    airportRows: element.querySelectorAll("[data-infrastructure-airport]").length,
    portRows: element.querySelectorAll("[data-infrastructure-port]").length,
    resourceRows: document.querySelectorAll("[data-resource-row]").length,
    loaderStatus: window.__app.dataStatus.infrastructure,
    productionReference: window.__app.data.infrastructure.airports[0].id,
  }));
  check("desktop live catalog reconciles all production counts while rendering a bounded airport page", catalog.status === "ready"
    && catalog.roads === model.counts.roads && catalog.rail === model.counts.rail && catalog.airports === model.counts.airports
    && catalog.caacJoined === model.counts.caacJoined && catalog.caacSourceRows === model.counts.caacSourceRows
    && catalog.ports === model.counts.ports && catalog.airportRows === 25 && catalog.portRows === 23
    && catalog.resourceRows === 7 && catalog.loaderStatus === "ready" && catalog.productionReference === production.airports[0].id, catalog);
  const pudong = await page.locator('[data-infrastructure-airport="ourairports-27223"]').evaluate((row) => ({ text: row.innerText,
    passengers: row.dataset.passengers, cargo: row.dataset.cargoTonnes, movements: row.dataset.movements, source: row.dataset.statisticsSource }));
  check("desktop Pudong row exposes exact real CAAC 2024 metrics, units, join and original changes", pudong.passengers === String(production.airports[0].passengers)
    && pudong.cargo === String(production.airports[0].cargo_tonnes) && pudong.movements === String(production.airports[0].movements)
    && pudong.source === "caac_2024" && pudong.text.includes("上海/浦东") && pudong.text.includes("PVG") && pudong.text.includes("ZSPD")
    && pudong.text.includes("76,787,039") && pudong.text.includes("3,778,331.004") && pudong.text.includes("528,074")
    && pudong.text.includes("人次") === false && pudong.text.includes("变化=41%"), pudong);
  check("the shared cached loader made exactly one infrastructure request despite map and Almanac consumers", infrastructureRequests.length === 1, infrastructureRequests);

  for (const query of ["上海/浦东", "Shanghai Pudong International", "pvg", "zspd", "ourairports-27223"]) {
    await search(page, query);
    const result = await page.locator("#infrastructure-airport-table").evaluate((table) => ({ matched: Number(table.dataset.airportMatched), rows: table.querySelectorAll("[data-infrastructure-airport]").length,
      first: table.querySelector("[data-infrastructure-airport]")?.dataset.infrastructureAirport }));
    check(`real UI search finds Pudong by ${query}`, result.matched === 1 && result.rows === 1 && result.first === "ourairports-27223", result);
  }
  await search(page, "HLD");
  const unjoined = await page.locator('[data-infrastructure-airport="ourairports-27190"]').evaluate((row) => ({ text: row.innerText,
    passengers: row.dataset.passengers, cargo: row.dataset.cargoTonnes, movements: row.dataset.movements, source: row.dataset.statisticsSource }));
  check("real unjoined Hailar airport shows null rather than zero for every CAAC statistic", unjoined.passengers === "null" && unjoined.cargo === "null"
    && unjoined.movements === "null" && unjoined.source === "null" && unjoined.text.includes("缺失不计算") && !unjoined.text.includes("data-passengers=\"0\""), unjoined);
  await search(page, `<img src=x onerror="window.__phase5awXss=1">`);
  check("illegal/XSS search stays text, produces no record and injects no element", await page.evaluate(() => document.querySelectorAll("[data-infrastructure-airport]").length === 0
    && !window.__phase5awXss && !document.querySelector('#pedia-body img[src="x"]') && document.querySelector("[data-airport-search]").value.includes("<img")));
  await search(page, "");
  await page.locator("[data-airport-sort]").selectOption("cargo_tonnes");
  await page.locator('[data-airport-direction="desc"]').click();
  const ascending = await page.locator("[data-infrastructure-airport]").first().getAttribute("data-infrastructure-airport");
  const lowest = production.airports.filter((row) => row.cargo_tonnes !== null).reduce((a, b) => a.cargo_tonnes <= b.cargo_tonnes ? a : b);
  check("select and direction control apply real cargo ascending sort with null-last semantics", ascending === lowest.id
    && await page.locator('th[data-sort-field="cargo_tonnes"]').getAttribute("aria-sort") === "ascending", { ascending, expected: lowest.id });
  await page.locator('[data-airport-direction="asc"]').click();
  check("direction toggle restores cargo descending and exposes descending aria-sort", await page.locator("[data-infrastructure-airport]").first().getAttribute("data-infrastructure-airport") === "ourairports-27223"
    && await page.locator('th[data-sort-field="cargo_tonnes"]').getAttribute("aria-sort") === "descending");
  const lastPage = Math.ceil(production.airports.length / 25);
  await page.locator(`.infrastructure-pagination [data-airport-page="${lastPage}"]`).click();
  check("last bounded page contains only null cargo values after all known values", await page.locator("#infrastructure-airport-table").evaluate((table) => Number(table.dataset.airportPage) === Number(table.dataset.airportPageCount)
    && [...table.querySelectorAll("[data-infrastructure-airport]")].every((row) => row.dataset.cargoTonnes === "null")));
  await page.locator('[data-airport-sort]').selectOption("passengers");
  if (await page.locator('[data-airport-direction="asc"]').count()) await page.locator('[data-airport-direction="asc"]').click();
  await page.locator('.infrastructure-pagination [data-airport-page="1"][aria-label]').click();
  check("pagination and sort controls retain keyboard focus after rerender", await page.evaluate(() => document.activeElement?.matches('[data-airport-page="1"][aria-label]')));
  await page.locator("[data-airport-search]").focus();
  check("search, sort and pagination controls have visible keyboard focus styling", await page.locator("[data-airport-search]").evaluate((input) => {
    const style = getComputedStyle(input); return document.activeElement === input && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));

  const ports = await page.locator("[data-infrastructure-port]").evaluateAll((rows) => rows.map((row) => ({ id: row.dataset.infrastructurePort,
    tons10k: Number(row.getAttribute("data-tons-10k")), tons: Number(row.dataset.tons), location: row.dataset.locationStatus, text: row.innerText })));
  check("all 23 real ports expose exact names, source table/year, both units and null unreviewed locations", ports.length === production.ports.length
    && ports.every((row, index) => row.id === production.ports[index].id && row.tons10k === production.ports[index].tons_10k
      && row.tons === production.ports[index].tons && row.location === production.ports[index].location_status
      && row.text.includes(production.ports[index].name) && row.text.includes(production.ports[index].source_table)
      && row.text.includes(String(production.ports[index].year)) && row.text.includes("coordinates / cell / x / y = 暂无数据")), ports.slice(0, 3));
  check("port UI separates listed sum from national control and offers no port map operation", await page.locator(".infrastructure-ports").evaluate((section) => section.innerText.includes("全国发布控制行（独立，不是逐行之和）")
    && section.innerText.includes("23 行列出值之和（另行计算）") && !section.querySelector("[data-infrastructure-link]") && !document.querySelector('[data-infrastructure-link="ports"]')));
  await page.evaluate(() => {
    window.__phase5awSourceClicks = [];
    document.getElementById("pedia-body").addEventListener("click", (event) => {
      const link = event.target.closest("[data-infrastructure-source]"); if (!link) return;
      event.preventDefault(); window.__phase5awSourceClicks.push({ href: link.getAttribute("href"), target: link.target, rel: link.rel });
    }, true);
  });
  await page.locator('[data-infrastructure-source="caac_2024"]').click();
  check("real CAAC source link is clickable with exact production URL and safe external target", await page.evaluate((expected) => window.__phase5awSourceClicks.some((row) => row.href === expected.homepage && row.target === "_blank" && row.rel.split(/\s+/).includes("noopener")), sources.find((source) => source.id === "caac_2024")));
  check("search, sorting, pagination and source operations reuse the one cached request", infrastructureRequests.length === 1, infrastructureRequests);
  await prepareCapture(page, "desktopAirports");
  await captureFinal(page, jpegNames[0], "desktopAirports", ["上海/浦东", "76,787,039", "3,778,331.004", "528,074"]);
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

  await verifyLayer(desktop, "roads", true);
  await verifyLayer(desktop, "rail", false);
  await verifyLayer(desktop, "hubs", true);
  check("roads, rail and hubs produce three distinct real target map frames", new Set(layerEvidence.map((row) => row.targetMap)).size === 3, layerEvidence);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch", `${base}/#page=resources`);
  const mobileInitial = await touch.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    rows: document.querySelectorAll("[data-infrastructure-airport]").length, ports: document.querySelectorAll("[data-infrastructure-port]").length,
    bodyClientHeight: document.getElementById("pedia-body").clientHeight, bodyScrollHeight: document.getElementById("pedia-body").scrollHeight,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement) }));
  check("390x844 touch catalog has bounded airports, all ports, focus and no document horizontal overflow", mobileInitial.width === 390 && mobileInitial.height === 844
    && mobileInitial.scrollWidth <= 390 && mobileInitial.rows === 25 && mobileInitial.ports === 23 && mobileInitial.focusInside
    && mobileInitial.bodyScrollHeight > mobileInitial.bodyClientHeight, mobileInitial);
  await touch.locator('.infrastructure-pagination [data-airport-page="2"][aria-label]').tap();
  check("real touch pagination reaches airport page two without overflow", await touch.locator("#infrastructure-airport-table").getAttribute("data-airport-page") === "2"
    && await touch.evaluate(() => document.documentElement.scrollWidth <= 390));
  await search(touch, "PVG");
  const mobileRow = await touch.locator('[data-infrastructure-airport="ourairports-27223"]').evaluate((row) => {
    const controls = [...document.querySelectorAll(".infrastructure-airport-controls input, .infrastructure-airport-controls select, .infrastructure-direction, .infrastructure-pagination button:not([disabled])")];
    return { text: row.innerText, rowWidth: row.getBoundingClientRect().width, bodyWidth: document.getElementById("pedia-body").clientWidth,
      noOverflow: document.documentElement.scrollWidth <= innerWidth && row.scrollWidth <= row.clientWidth + 1,
      touchControls: controls.every((control) => control.getBoundingClientRect().height >= 44) };
  });
  check("mobile Pudong CAAC row is readable and all airport controls are touch-sized", mobileRow.noOverflow && mobileRow.touchControls
    && mobileRow.text.includes("上海/浦东") && mobileRow.text.includes("76,787,039") && mobileRow.text.includes("3,778,331.004"), mobileRow);
  await prepareCapture(touch, "mobileAirport");
  await captureFinal(touch, jpegNames[1], "mobileAirport", ["上海/浦东", "76,787,039", "3,778,331.004"]);
  await touch.close();

  const delayed = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
  const loading = await delayed.newPage(); watch(loading, "loading-stale-ready");
  let releaseInfrastructure, delayedRequests = 0;
  const gate = new Promise((resolve) => { releaseInfrastructure = resolve; });
  await loading.route("**/data/infrastructure.json", async (route) => {
    delayedRequests++; await gate;
    await route.fulfill({ status: 200, contentType: "application/json", body: productionText });
  });
  await loading.goto(`${base}/#page=resources`, { waitUntil: "domcontentloaded" });
  await loading.waitForSelector('[data-infrastructure-catalog][data-status="loading"]');
  check("delayed shared response exposes a real loading state", await loading.evaluate(() => window.__app.dataStatus.infrastructure === "loading"));
  await loading.locator('#pedia-nav [data-slug="sources"]').click();
  releaseInfrastructure();
  await loading.waitForFunction(() => window.__app.dataStatus.infrastructure === "ready" && window.__app.data.infrastructure?.airports.length === 585);
  check("page switch prevents the stale response from replacing the Sources page", await loading.evaluate(() => window.__app.pedia.page === "sources"
    && !document.querySelector("[data-infrastructure-catalog]") && document.querySelector("#pedia-body").innerText.includes("数据来源与资料校验")));
  await loading.locator('#pedia-nav [data-slug="resources"]').click();
  await loading.waitForSelector('[data-infrastructure-catalog][data-status="ready"]');
  check("returning to Resources renders the cached ready response without another request", delayedRequests === 1
    && await loading.locator("[data-infrastructure-airport]").count() === 25, delayedRequests);
  await delayed.close();

  for (const [status, expected] of [[404, "unavailable"], [500, "failed"]]) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
    const failurePage = await context.newPage(); watch(failurePage, `expected-${status}`, true);
    let requests = 0;
    await failurePage.route("**/data/infrastructure.json", (route) => { requests++; return route.fulfill({ status, body: status === 404 ? "missing" : "failure" }); });
    await failurePage.goto(`${base}/#page=resources`, { waitUntil: "networkidle" });
    await failurePage.waitForSelector(`[data-infrastructure-catalog][data-status="${expected}"]`);
    check(`${status} maps to explicit ${expected} UI without fabricated records`, await failurePage.evaluate((state) => window.__app.dataStatus.infrastructure === state
      && document.querySelectorAll("[data-infrastructure-airport], [data-infrastructure-port]").length === 0, expected));
    await failurePage.locator('#pedia-nav [data-slug="sources"]').click(); await failurePage.locator('#pedia-nav [data-slug="resources"]').click();
    await failurePage.waitForSelector(`[data-infrastructure-catalog][data-status="${expected}"]`);
    check(`${expected} terminal state is retained on page switches without retry`, requests === 1, requests);
    await context.close();
  }

  check("all desktop/mobile loader and history scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all unmodified production scenarios have zero failed requests", failedRequests.length === 0, failedRequests);
  check("only the intentional 404/500 probes have expected failing responses", expectedFailures.length === 2
    && expectedFailures.map((row) => row.status).sort().join(",") === "404,500", expectedFailures);
  check("only Chromium's two intentional HTTP resource messages are excluded from application errors", expectedConsoleErrors.length === 2
    && expectedConsoleErrors.every((row) => /status of (404|500)/.test(row.text)), expectedConsoleErrors);
  check("exactly two distinct asserted Phase5AW final frames are gated for JPEG output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AW", mode: "after", baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e",
    beforeReport: path.join(OUT, "phase5aw-before-report.json"), processId: process.pid, browser: browserVersion, base, productionSha256,
    productionCounts: model.counts, assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, expectedFailures, expectedConsoleErrors, historyResults, layerEvidence, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5aw-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AW report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

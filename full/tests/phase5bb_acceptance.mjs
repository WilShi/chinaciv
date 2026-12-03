import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";
import { buildYieldCatalog } from "../web/js/ui/pediaYieldCatalog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5bb");
const jpegNames = ["phase5bb-desktop-gdp.jpg", "phase5bb-mobile-390-yields.jpg"];
const names = ["nation", "states", "cities", "lenses", "sources"];
const production = {}, productionText = {};
for (const name of names) {
  const text = await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8");
  productionText[name] = text; production[name] = JSON.parse(text);
}
const data = { nation: production.nation, states: production.states, cities: production.cities, lenses: production.lenses.lenses, sources: production.sources };
const model = buildYieldCatalog(data);
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], historyResults = [];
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
  await page.waitForTimeout(60);
}
async function ready(page, url = `${base}/#page=yields`) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (new URL(url).hash.includes("page=yields")) await page.waitForSelector("[data-yield-catalog]");
  if (new URL(url).hash.includes("page=events")) await page.waitForSelector('[data-event-catalog][data-status="ready"]');
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (await page.locator("[data-yield-catalog]").count() === 0 && await page.evaluate(() => window.__app.pedia.page === "yields")) await page.waitForSelector("[data-yield-catalog]");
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
    mode: window.__app.mode, advisor: window.__app.advisors?.current || null,
    stateId: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips,
    lens: window.__app.state.lens?.id || null, band: window.__app.state.band,
    camera: { x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale },
    layers: window.__app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
    focusInsidePedia: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    focus: document.activeElement?.id || document.activeElement?.dataset?.slug || document.activeElement?.dataset?.yieldLink || document.activeElement?.tagName,
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
const brief = (state) => ({ ...state, map: sha(state.map) });
async function catalogSnapshot(page) {
  return page.locator("[data-yield-catalog]").evaluate((catalog) => ({
    count: Number(catalog.dataset.statCount),
    entries: [...catalog.querySelectorAll("[data-yield-stat]")].map((card) => ({
      key: card.dataset.yieldStat, value: card.dataset.value, coverage: Number(card.dataset.stateCoverage),
      nulls: Number(card.dataset.nullCount), zeros: Number(card.dataset.zeroCount),
      total: card.querySelector(".yield-stat-head data")?.textContent,
      text: card.innerText,
      ranks: [...card.querySelectorAll("[data-yield-rank]")].map((row) => ({ key: row.dataset.yieldRank, ref: Number(row.dataset.stateRef), adcode: row.dataset.adcode, value: Number(row.dataset.value), text: row.innerText })),
      cities: [...card.querySelectorAll("[data-yield-city-ref]")].map((row) => ({ ref: row.dataset.yieldCityRef, value: Number(row.dataset.value), text: row.innerText })),
      lenses: [...card.querySelectorAll("[data-lens-link]")].map((link) => link.dataset.lensLink),
      advisors: [...card.querySelectorAll("[data-yield-advisor-link]")].map((link) => link.dataset.yieldAdvisorLink),
      sources: [...card.querySelectorAll("[data-yield-source]")].map((link) => ({ id: link.dataset.yieldSource, href: link.href, target: link.target, rel: link.rel })),
    })),
    text: catalog.innerText,
  }));
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleCopy = [...body.querySelectorAll("h2,h3,h4,p,dt,dd,li,a,data")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText || element.textContent);
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash,
      open: window.__app.pedia.isOpen, page: window.__app.pedia.page, bodyScrollTop: body.scrollTop,
      visibleText: visibleCopy.join("\n"), requiredTextPresent: requiredText.every((text) => visibleCopy.join("\n").includes(text)),
      documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function prepareCapture(page, scenario) {
  if (scenario === "desktopGdp") await page.locator('[data-yield-stat="gold"]').evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest" }));
  else if (scenario === "mobileYields") await page.evaluate(() => { document.getElementById("pedia-body").scrollTop = 0; });
  else throw new Error(`unknown capture ${scenario}`);
}
async function captureFinal(page, name, scenario, requiredText) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden); await settle(page);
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
  check(`${name} is a double-captured quality-90 final-state/final-frame JPEG`, first.equals(second) && firstHash === secondHash
    && JSON.stringify(beforeUI) === JSON.stringify(afterUI) && sha(beforeMap) === frameHash && after.requiredTextPresent
    && afterMap.length > 10000 && first.length > 10000 && first[0] === 0xff && first[1] === 0xd8,
  { bytes: first.length, firstHash, secondHash, frameHash, uiHash, requiredText, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, scenario, requiredText, quality: 90, bytes: first.length, jpegSha256: firstHash,
    width: after.width, height: after.height, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    frameHash, uiHash, mapDataLength: afterMap.length, state: afterUI });
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] }); browserVersion = browser.version();
  check("installed real Chromium is used", browserVersion.startsWith("149."), browserVersion);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "desktop-catalog");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  for (const name of names) {
    const response = await page.request.get(`${base}/data/${name}.json`);
    check(`served ${name}.json is byte-identical protected production data`, response.ok() && await response.text() === productionText[name], sha(productionText[name]));
  }
  await ready(page);
  const catalog = await catalogSnapshot(page);
  check("desktop catalog has population, five yields and unemployment in statDefs order", catalog.count === 7
    && catalog.entries.map((row) => row.key).join(",") === model.map((row) => row.key).join(","), catalog.entries.map((row) => row.key));
  for (const expected of model) {
    const actual = catalog.entries.find((row) => row.key === expected.key);
    check(`${expected.key} exposes the exact live total, coverage, null/zero counts and native actions`, actual
      && actual.value === String(expected.total) && actual.total === expected.totalText
      && actual.coverage === expected.coverage.covered && actual.nulls === expected.coverage.null && actual.zeros === expected.coverage.zero
      && actual.ranks.map((row) => [row.ref, row.adcode, row.value]).join("|") === expected.rankings.map((row) => [row.ref, row.adcode, row.value]).join("|")
      && actual.cities.map((row) => [row.ref, row.value]).join("|") === expected.cityRows.map((row) => [row.ref, row.value]).join("|")
      && actual.lenses.join(",") === (expected.report.lens ? [expected.report.lens.id] : []).join(",")
      && actual.advisors.join(",") === (expected.advisor ? [expected.advisor.id] : []).join(","), { actual: { ...actual, text: undefined }, expected: { total: expected.total, coverage: expected.coverage, rankings: expected.rankings } });
  }
  check("population and GDP exact national samples reconcile 31 mainland records and exclude three null regions", catalog.entries[0].text.includes("1.4B 人")
    && catalog.entries[0].text.includes("1,410,326,167 人") && catalog.entries[0].text.includes("与全国总量精确一致")
    && catalog.entries[3].text.includes("¥133.76 万亿") && catalog.entries[3].text.includes("133,760,580 百万 CNY")
    && catalog.entries[3].text.includes("134,031,280 百万 CNY") && catalog.entries[3].text.includes("不含港澳台")
    && catalog.entries[3].text.includes("不计算 2024 GDP ÷ 2020 人口"), { population: catalog.entries[0].text, gold: catalog.entries[3].text });
  check("employment cards preserve all three NBS industries, control and shares without mixed units", ["food", "production"].every((key) => {
    const text = catalog.entries.find((row) => row.key === key).text;
    return text.includes("全国三次产业就业 · 2024") && text.includes("162,980,000 人") && text.includes("212,750,000 人")
      && text.includes("358,660,000 人") && text.includes("734,390,000 人") && text.includes("22.19%") && text.includes("28.97%") && text.includes("48.84%")
      && text.includes("C04-03") && !text.includes("人年 =") && !text.includes("百万 CNY =");
  }), catalog.entries.filter((row) => ["food", "production"].includes(row.key)).map((row) => row.text));
  check("null science, culture and unemployment have no empty leaderboard, growth, LQ or city values", ["science", "culture", "unemployment"].every((key) => {
    const row = catalog.entries.find((item) => item.key === key);
    return row.value === "null" && row.total === "null / 待接入" && row.ranks.length === 0 && row.cities.length === 0
      && row.text.includes("待接入") && !/Highest|Lowest|Median|About 1 in|Fastest growing|Specialisation/.test(row.text);
  }) && !/Fastest growing|Most workers|Specialisation|per 1,000|About 1 in/.test(catalog.text), catalog.entries.filter((row) => ["science", "culture", "unemployment"].includes(row.key)));
  check("Natural Earth population is a separate 80-point scope, never an official metro or per-capita denominator", catalog.entries[0].cities.length === 5
    && catalog.entries[0].cities[0].ref === "ne-1159151605" && catalog.entries[0].cities[0].text.includes("14,987,000 人")
    && catalog.entries[0].text.includes("80 个 Natural Earth 城市点") && catalog.entries[0].text.includes("不是官方城市或都市区人口")
    && catalog.entries[0].text.includes("不作为人均 GDP 分母") && !catalog.entries[0].text.includes("人口增长 ="), catalog.entries[0].cities);
  check("all visible source links match production URLs and safe external target semantics", catalog.entries.every((entry) => entry.sources.every((link) => {
    const source = production.sources.find((row) => row.id === link.id);
    return source && link.href === source.homepage && link.target === "_blank" && link.rel.split(/\s+/).includes("noopener");
  })), catalog.entries.map((row) => ({ key: row.key, sources: row.sources })));
  await page.evaluate(() => {
    window.__phase5bbSourceClicks = [];
    document.getElementById("pedia-body").addEventListener("click", (event) => {
      const link = event.target.closest("[data-yield-source]"); if (!link) return;
      event.preventDefault(); window.__phase5bbSourceClicks.push({ id: link.dataset.yieldSource, href: link.href });
    }, true);
  });
  await page.locator('[data-yield-source="nbs_yearbook_2025"]').first().click();
  check("real source operation is clickable without an external request", await page.evaluate(() => window.__phase5bbSourceClicks.length === 1
    && window.__phase5bbSourceClicks[0].id === "nbs_yearbook_2025"));
  await page.keyboard.press("Tab");
  await page.locator('[data-yield-state-link="440000"]').first().focus();
  check("native catalogue link has visible keyboard focus", await page.locator('[data-yield-state-link="440000"]').first().evaluate((link) => {
    const style = getComputedStyle(link); return document.activeElement === link && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));
  const historyBeforeSources = await snapshot(page);
  await page.locator(".yield-catalog-sources [data-pedia-sources]").click(); await settle(page);
  const sourcesState = await page.evaluate(() => ({ page: window.__app.pedia.page, open: window.__app.pedia.isOpen,
    text: document.querySelector("#pedia-body").innerText.slice(0, 100), focus: document.activeElement?.outerHTML?.slice(0, 200),
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement), history: history.length, hash: location.hash }));
  check("Sources operation retains one history step and focus", sourcesState.page === "sources" && sourcesState.open
    && sourcesState.text.includes("数据来源与缓存校验") && sourcesState.focusInside && sourcesState.history === historyBeforeSources.history + 1, sourcesState);
  await page.goBack(); await page.waitForFunction((hash) => location.hash === hash, historyBeforeSources.hash); await settle(page);
  check("Back from Sources restores the real Yields catalogue", await page.evaluate(() => window.__app.pedia.page === "yields"
    && !!document.querySelector('[data-yield-stat="gold"]')));
  await prepareCapture(page, "desktopGdp");
  await captureFinal(page, jpegNames[0], "desktopGdp", ["GDP · 2024(r)", "¥133.76 万亿", "2024(r)", "百万 CNY"]);
  await page.close();

  for (const definition of PEDIA_PAGES) {
    const deep = await openPage(desktop, `deep-${definition.slug}`, `${base}/#state=710000&page=${definition.slug}`);
    const direct = await snapshot(deep);
    check(`canonical ${definition.slug} deep link restores Taiwan and focus`, direct.pediaOpen && direct.pediaPage === definition.slug
      && direct.stateId === "710000" && direct.focusInsidePedia, brief(direct));
    const history = direct.history; await reload(deep); const current = await snapshot(deep);
    check(`${definition.slug} Reload retains exact URL/focus without a new history entry`, current.hash === direct.hash
      && current.pediaPage === definition.slug && current.pediaOpen && current.focusInsidePedia && current.history === history, brief(current));
    await deep.close();
  }

  const historyPage = await openPage(desktop, "nine-page-history", base);
  const initial = await snapshot(historyPage); await historyPage.locator("#btn-pedia").click(); await settle(historyPage);
  const checkpoints = [initial, await snapshot(historyPage)];
  for (const definition of PEDIA_PAGES.slice(1)) {
    await historyPage.locator(`#pedia-nav [data-slug="${definition.slug}"]`).click(); await settle(historyPage);
    checkpoints.push(await snapshot(historyPage));
  }
  await historyPage.keyboard.press("Escape"); await settle(historyPage); checkpoints.push(await snapshot(historyPage));
  check("open, nine pages and close retain invoking focus and exactly one history step each", checkpoints.at(-1).focus === "btn-pedia"
    && checkpoints.every((row, index) => index === 0 || row.history === initial.history + index), checkpoints.map(brief));
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    await historyPage.goBack(); await historyPage.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(historyPage);
    const current = await snapshot(historyPage), pass = current.hash === checkpoints[i].hash && current.pediaPage === checkpoints[i].pediaPage && current.pediaOpen === checkpoints[i].pediaOpen;
    historyResults.push({ direction: "Back", page: checkpoints[i].pediaPage, pass });
    check(`Back restores ${checkpoints[i].pediaPage || "closed map"}`, pass, brief(current));
  }
  for (let i = 1; i < checkpoints.length; i++) {
    await historyPage.goForward(); await historyPage.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(historyPage);
    const current = await snapshot(historyPage), pass = current.hash === checkpoints[i].hash && current.pediaPage === checkpoints[i].pediaPage && current.pediaOpen === checkpoints[i].pediaOpen;
    historyResults.push({ direction: "Forward", page: checkpoints[i].pediaPage, pass });
    check(`Forward restores ${checkpoints[i].pediaPage || "closed map"}`, pass, brief(current));
  }
  await historyPage.close();

  const complexHash = "#lens=population&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&band=0.2,0.8&filter=wind%401000&extension=keep&page=yields";
  const statePage = await openPage(desktop, "state-link-history", `${base}/${complexHash}`);
  const stateOriginal = await snapshot(statePage), stateMap = sha(stateOriginal.map);
  const stateLink = statePage.locator('[data-yield-state-link="440000"]').first(); await stateLink.focus(); await statePage.keyboard.press("Enter"); await settle(statePage);
  const stateTarget = await snapshot(statePage), stateParams = new URLSearchParams(stateTarget.hash.slice(1));
  const stateOriginalParams = new URLSearchParams(stateOriginal.hash.slice(1));
  check("keyboard province ranking opens real Guangdong 440000 through existing state route", stateTarget.stateId === "440000"
    && !stateTarget.pediaOpen && stateTarget.history === stateOriginal.history + 1 && stateTarget.lens === "population"
    && ["advisor", "layers", "filter", "extension"].every((key) => stateParams.get(key) === stateOriginalParams.get(key))
    && !stateParams.has("page") && !stateParams.has("city") && stateParams.get("at") !== stateOriginalParams.get("at"), brief(stateTarget));
  const guangdongPanel = await statePage.evaluate(() => ({ text: document.getElementById("city-panel").innerText,
    population: window.__app.data.states[18].population, gdp: window.__app.data.states[18].gdp }));
  check("real Guangdong panel exposes exact production population and GDP", guangdongPanel.text.includes("126,012,510")
    && guangdongPanel.population === 126012510 && guangdongPanel.gdp === 14148890, { ...guangdongPanel, text: undefined });
  await reload(statePage); const stateReloaded = await snapshot(statePage);
  check("province target Reload restores selection and hash without another history entry", stateReloaded.hash === stateTarget.hash
    && stateReloaded.stateId === "440000" && stateReloaded.history === stateTarget.history, brief(stateReloaded));
  await statePage.goBack(); await statePage.waitForFunction((hash) => location.hash === hash, stateOriginal.hash); await settle(statePage);
  const stateBack = await snapshot(statePage);
  check("province Back restores Taiwan, camera, Almanac focus and original map pixels", stateBack.pediaOpen && stateBack.pediaPage === "yields"
    && stateBack.stateId === "710000" && stateBack.focusInsidePedia && JSON.stringify(stateBack.camera) === JSON.stringify(stateOriginal.camera)
    && sha(stateBack.map) === stateMap, brief(stateBack));
  await statePage.goForward(); await statePage.waitForFunction((hash) => location.hash === hash, stateTarget.hash); await settle(statePage);
  check("province Forward restores Guangdong without duplicate history", await snapshot(statePage).then((current) => current.hash === stateTarget.hash
    && current.stateId === "440000" && current.history === stateTarget.history));
  await statePage.close();

  const lensPage = await openPage(desktop, "lens-link-history", `${base}/${complexHash}`);
  const lensOriginal = await snapshot(lensPage), lensMap = sha(lensOriginal.map);
  await lensPage.locator('[data-lens-link="gdp"]').focus(); await lensPage.keyboard.press("Enter"); await settle(lensPage);
  const lensTarget = await snapshot(lensPage), lensParams = new URLSearchParams(lensTarget.hash.slice(1));
  const lensOriginalParams = new URLSearchParams(lensOriginal.hash.slice(1));
  check("GDP lens uses native lens route, resets band and preserves compatible selection/camera/layers/extension", lensTarget.lens === "gdp"
    && !lensTarget.pediaOpen && lensTarget.history === lensOriginal.history + 1 && lensTarget.stateId === "710000"
    && JSON.stringify(lensTarget.camera) === JSON.stringify(lensOriginal.camera)
    && ["advisor", "layers", "filter", "extension"].every((key) => lensParams.get(key) === lensOriginalParams.get(key))
    && !lensParams.has("band") && !lensParams.has("page") && sha(lensTarget.map) !== lensMap, { original: brief(lensOriginal), target: brief(lensTarget) });
  await reload(lensPage); const lensReloaded = await snapshot(lensPage);
  check("GDP lens Reload restores real map pixels and exact hash", lensReloaded.hash === lensTarget.hash && lensReloaded.lens === "gdp"
    && lensReloaded.history === lensTarget.history && sha(lensReloaded.map) === sha(lensTarget.map));
  await lensPage.goBack(); await lensPage.waitForFunction((hash) => location.hash === hash, lensOriginal.hash); await settle(lensPage);
  const lensBack = await snapshot(lensPage);
  check("lens Back restores Almanac, population band, focus and original map", lensBack.pediaOpen && lensBack.pediaPage === "yields"
    && lensBack.focusInsidePedia && lensBack.lens === "population" && JSON.stringify(lensBack.band) === JSON.stringify(lensOriginal.band)
    && sha(lensBack.map) === lensMap, brief(lensBack));
  await lensPage.goForward(); await lensPage.waitForFunction((hash) => location.hash === hash, lensTarget.hash); await settle(lensPage);
  check("lens Forward restores real GDP map without duplicate history", await snapshot(lensPage).then((current) => current.lens === "gdp"
    && current.history === lensTarget.history && sha(current.map) === sha(lensTarget.map)));
  await lensPage.close();

  for (const [key, id, heading] of [["population", "people", "人口 · 普查"], ["gold", "economy", "经济 · NBS"], ["food", "people", "人口 · 普查"],
    ["production", "people", "人口 · 普查"], ["science", "knowledge", "教育与科研"], ["culture", "culture", "公共文化设施"]]) {
    const advisorPage = await openPage(desktop, `advisor-${key}`, `${base}/#state=710000&at=4094,2633,1.5&layers=roads&extension=keep&page=yields`);
    const before = await snapshot(advisorPage); await advisorPage.locator(`[data-yield-stat="${key}"] [data-yield-advisor-link="${id}"]`).click();
    await advisorPage.waitForFunction((expected) => window.__app.mode === "advisor" && location.hash.includes(`advisor=${expected}`)
      && document.querySelector(".adv-main")?.innerText.includes(expected === "culture" ? "公共文化设施" : expected === "knowledge" ? "教育与科研" : expected === "economy" ? "经济 · NBS" : "人口 · 普查"), id);
    await settle(advisorPage); const target = await snapshot(advisorPage), params = new URLSearchParams(target.hash.slice(1));
    const beforeParams = new URLSearchParams(before.hash.slice(1));
    check(`${key} related Advisor opens its existing ${id} target and preserves compatible state`, target.mode === "advisor" && target.advisor === id
      && !target.pediaOpen && target.history === before.history + 1 && target.stateId === "710000"
      && ["at", "layers", "extension"].every((key) => params.get(key) === beforeParams.get(key)) && !params.has("page"), brief(target));
    await advisorPage.close();
  }

  const eventsPage = await openPage(desktop, "events-nonregression", `${base}/#page=events`);
  check("5AY catalogue still reconciles all 851 real records", await eventsPage.evaluate(() => document.querySelector("[data-event-catalog]")?.dataset.eventCount === "851"
    && document.querySelectorAll("[data-event-id]").length === 25 && window.__app.data.disasters.events.length === 851));
  await eventsPage.close();
  const resourcesPage = await openPage(desktop, "resources-nonregression", `${base}/#page=resources`);
  check("5AP resources and 5AW facilities remain intact", await resourcesPage.evaluate(() => document.querySelectorAll("[data-resource-row]").length === 7
    && document.querySelectorAll("[data-infrastructure-airport]").length === 25 && document.querySelectorAll("[data-infrastructure-port]").length === 23
    && [...document.querySelectorAll("[data-infrastructure-link]")].map((link) => link.dataset.infrastructureLink).sort().join(",") === "hubs,rail,roads"));
  await resourcesPage.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch", `${base}/#page=yields`);
  const mobileCatalog = await catalogSnapshot(touch);
  check("390x844 touch catalogue contains all seven complete entries without page horizontal overflow", mobileCatalog.count === 7
    && await touch.evaluate(() => innerWidth === 390 && innerHeight === 844 && document.documentElement.scrollWidth <= 390
      && document.querySelector("#pedia .modal-card").contains(document.activeElement)
      && [...document.querySelectorAll("[data-yield-stat]")].every((card) => card.scrollWidth <= card.clientWidth + 1)), mobileCatalog.entries.map((row) => row.key));
  const touchTargets = await touch.evaluate(() => [...document.querySelectorAll(".yield-actions a, .yield-ranking a")].map((link) => ({ text: link.textContent, height: link.getBoundingClientRect().height })));
  check("all mobile native actions are at least 44px touch targets", touchTargets.length > 0 && touchTargets.every((link) => link.height >= 44), touchTargets);
  const mobileStateOriginal = await snapshot(touch);
  await touch.locator('[data-yield-state-link="440000"]').first().tap(); await settle(touch);
  check("touch province action opens the same real Guangdong panel without overflow", await touch.evaluate(() => window.__app.state.selectedState === 18
    && window.__app.data.states[18].adcode === "440000" && !window.__app.pedia.isOpen && document.documentElement.scrollWidth <= 390));
  await touch.goBack(); await touch.waitForFunction((hash) => location.hash === hash, mobileStateOriginal.hash); await settle(touch);
  check("touch Back restores the Yields catalogue and focus", await touch.evaluate(() => window.__app.pedia.isOpen && window.__app.pedia.page === "yields"
    && document.querySelector("#pedia .modal-card").contains(document.activeElement)));
  await touch.locator('[data-lens-link="population"]').tap(); await settle(touch);
  check("touch population lens applies the real map lens", await touch.evaluate(() => window.__app.state.lens?.id === "population" && !window.__app.pedia.isOpen));
  await ready(touch); await prepareCapture(touch, "mobileYields");
  await captureFinal(touch, jpegNames[1], "mobileYields", ["核心指标与缺失值", "人口 · 2020 普查", "1.4B 人", "有效大陆省级单元"]);
  await touch.close();

  const decoder = await browser.newPage(); watch(decoder, "internal-decode");
  for (const [name, body] of captures) {
    const decoded = await decoder.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++; min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n; return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min };
    }, body.toString("base64"));
    const frame = finalFrames.find((row) => row.file === name);
    check(`${name} decodes as a nonblank nonuniform final JPEG`, decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && sha(body) === frame.jpegSha256, { decoded, jpegSha256: frame.jpegSha256 });
  }
  await decoder.close();
  check("all real desktop/mobile/link scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all real desktop/mobile/link scenarios have zero failed required requests", failedRequests.length === 0, failedRequests);
  check("exactly two distinct asserted final frames are gated for JPEG output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5BB", mode: "after", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2",
    beforeReport: path.join(OUT, "phase5bb-before-report.json"), processId: process.pid, browser: browserVersion, base,
    productionSha256: Object.fromEntries(names.map((name) => [name, sha(productionText[name])])),
    productionSamples: model.map((row) => ({ key: row.key, total: row.total, unit: row.unit, year: row.year, coverage: row.coverage,
      independentTotal: row.independentTotal, reconciles: row.reconciles, leaders: row.rankings.slice(0, 2), cityLeaders: row.cityRows.slice(0, 1) })),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, historyResults, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5bb-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BB report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

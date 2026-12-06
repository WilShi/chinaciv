import { chromium } from "playwright";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES, sourceFileModel } from "../web/js/ui/pediaCore.js";
import { lensDescription, publicLensNote } from "../web/js/ui/lenses.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aj");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5aj-desktop-sources.jpg", "phase5aj-desktop-lenses.jpg",
  "phase5aj-mobile-resources.jpg", "phase5aj-cityview-yields-history.jpg",
];
const headings = {
  about: "关于 ChinaCiv / 中华方略图", yields: "核心指标与缺失值", states: "省级区域", terrain: "地形与网格",
  lenses: "数据透镜", resources: "资源与交通设施", events: "USGS 记录地震事件", modules: "高级模块状态", sources: "数据来源与缓存校验",
};
const pageText = {
  about: "这是数据可视化，不是完整回合制游戏", yields: "暂无数据不等于 0", states: "台湾省资料暂缺",
  terrain: "尖顶六边形", lenses: "GDP 与人口透镜", resources: "不代表矿山产量", events: "灾害声明信息暂缺",
  modules: "2819/2842", sources: "SHA-256",
};
const results = [], captures = new Map(), finalFrames = [], pages = new Set();
const consoleErrors = [], failedRequests = [], entryResults = [], historyResults = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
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
let browser, browserVersion = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

await mkdir(OUT, { recursive: true });
function watch(page, label) {
  pages.add(page);
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.waitForTimeout(30);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function waitHash(page, hash) {
  await page.waitForFunction((expected) => location.hash === expected, hash, { timeout: 15000 });
}
async function state(page) {
  return page.evaluate(() => ({
    url: location.href, hash: location.hash, history: history.length,
    open: window.__app.pedia.isOpen, page: window.__app.pedia.page,
    heading: document.querySelector("#pedia-body h2")?.innerText || null,
    active: document.querySelector("#pedia-nav button.active")?.dataset.slug || null,
    ariaCurrent: [...document.querySelectorAll('#pedia-nav [aria-current="page"]')].map((button) => button.dataset.slug),
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    focus: document.activeElement?.id || document.activeElement?.dataset?.slug || document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName,
    lens: window.__app.state.lens?.id || null, band: window.__app.state.band,
    city: window.__app.state.selectedCity?.id || null, cityAdcode: window.__app.state.selectedCity?.official_city?.adcode || null,
    selectedState: window.__app.state.selectedState,
    stateId: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips,
    mode: window.__app.mode, advisor: window.__app.advisors?.current || null,
    section: document.querySelector('.cv-tabs [data-tab][aria-selected="true"]')?.dataset.tab || document.querySelector(".cv-tabs .on")?.dataset.tab || null,
    layers: window.__app.ui.mapToggles().map((toggle) => ({ id: toggle.id, on: toggle.on })),
    filter: window.__app.state.resourceFilter ? { types: [...(window.__app.state.resourceFilter.types || [])].sort(), min: window.__app.state.resourceFilter.minValue || 0 } : null,
  }));
}
async function search(page, query) {
  await page.locator("#search-input").fill(query);
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await page.locator("#search-input").press("Enter");
  await page.waitForFunction(() => !document.getElementById("city-panel").hidden);
  await settle(page);
}
async function openPage(context, label, url = base) {
  const page = await context.newPage(); watch(page, label); await ready(page, url); return page;
}
function hashStatePreserved(before, after) {
  const a = new URLSearchParams(before.hash.slice(1)), b = new URLSearchParams(after.hash.slice(1));
  return ["lens", "city", "state", "at", "advisor", "layers", "view", "section", "band", "filter"].every((key) => a.get(key) === b.get(key));
}
async function frameState(page, kind, requiredText) {
  return page.evaluate(({ captureKind, required }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), card = document.querySelector("#pedia .modal-card");
    const cardRect = card.getBoundingClientRect();
    const visibleText = [...body.querySelectorAll("h2, h4, p, td")].filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.bottom > Math.max(0, cardRect.top) && rect.top < Math.min(innerHeight, cardRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    }).map((element) => element.innerText).join("\n");
    const active = document.activeElement, close = document.querySelector("#pedia [data-close]").getBoundingClientRect();
    return {
      kind: captureKind, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.href, hash: location.hash, history: history.length,
      page: app.pedia.page, open: app.pedia.isOpen,
      activeNav: document.querySelector("#pedia-nav button.active")?.dataset.slug || null,
      focus: { inside: card.contains(active), id: active?.id || null, slug: active?.dataset?.slug || null, label: active?.getAttribute("aria-label") || null },
      city: app.state.selectedCity?.id || null, cityAdcode: app.state.selectedCity?.official_city?.adcode || null,
      mode: app.mode, section: document.querySelector('.cv-tabs [data-tab][aria-selected="true"]')?.dataset.tab || document.querySelector(".cv-tabs .on")?.dataset.tab || null,
      lens: app.state.lens?.id || null, band: app.state.band,
      scrollWidth: document.documentElement.scrollWidth, bodyScrollTop: body.scrollTop,
      navScrollLeft: document.getElementById("pedia-nav").scrollLeft,
      close: { top: close.top, right: close.right, bottom: close.bottom, left: close.left },
      visibleText, requiredTextPresent: required.every((text) => visibleText.includes(text)),
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { captureKind: kind, required: requiredText });
}
async function captureFinal(page, name, kind, requiredText) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, kind, requiredText));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page, kind, requiredText);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, kind, requiredText);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  const consistent = first.equals(second) && firstHash === secondHash && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && after.requiredTextPresent && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a stable asserted final-state/final-frame quality-90 JPEG`, consistent,
    { frameHash, uiHash, firstHash, secondHash, bytes: first.length, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    frameHash, uiHash, jpegSha256: firstHash, requiredText, state: afterUI });
}
async function touchSwipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1], id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from[0] + (to[0] - from[0]) * i / 6, y: from[1] + (to[1] - from[1]) * i / 6, id: 1 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(250);
}
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const deep = await openPage(desktop, "canonical-deep-links");
  check("protected production identities survive initial load", await deep.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((feature) => feature.id === "100000_JD") && app.w.grid.size === 14640;
  }));
  for (const pageDefinition of PEDIA_PAGES) {
    await ready(deep, `${base}/#state=710000&page=${pageDefinition.slug}`);
    let current = await state(deep);
    const directPass = current.open && current.page === pageDefinition.slug && current.active === pageDefinition.slug
      && current.heading === headings[pageDefinition.slug] && current.stateId === "710000" && current.focusInside
      && current.ariaCurrent.length === 1 && new URLSearchParams(current.hash.slice(1)).get("page") === pageDefinition.slug
      && (await deep.locator("#pedia-body").innerText()).includes(pageText[pageDefinition.slug]);
    check(`canonical ${pageDefinition.slug} direct load restores Taiwan and its named page`, directPass, current);
    const historyBeforeReload = current.history;
    await reload(deep); current = await state(deep);
    check(`canonical ${pageDefinition.slug} Reload restores the same URL, page and focus without a new entry`, current.open
      && current.page === pageDefinition.slug && current.heading === headings[pageDefinition.slug] && current.stateId === "710000"
      && current.focusInside && current.history === historyBeforeReload, current);
  }
  for (const pageDefinition of PEDIA_PAGES.filter((page) => page.aliases.length)) {
    for (const alias of pageDefinition.aliases) {
      await ready(deep, `${base}/#state=710000&page=${encodeURIComponent(alias)}`);
      const beforeFlush = await state(deep);
      await deep.evaluate(() => window.__app.hash.flush());
      const current = await state(deep);
      check(`existing English alias ${alias} canonicalizes without pushing history`, current.page === pageDefinition.slug
        && current.heading === headings[pageDefinition.slug] && new URLSearchParams(current.hash.slice(1)).get("page") === pageDefinition.slug
        && current.stateId === "710000" && current.history === beforeFlush.history, current);
    }
  }
  for (const invalid of ["unknown", "", "%20sources%20", "sources%2Cyields"]) {
    await ready(deep, `${base}/#state=710000&page=${invalid}`);
    const current = await state(deep);
    check(`invalid page=${invalid} closes safely and preserves Taiwan`, !current.open && current.page === null
      && !new URLSearchParams(current.hash.slice(1)).has("page") && current.stateId === "710000", current);
  }
  await ready(deep, `${base}/#state=710000&page=sources&page=yields`);
  let invalidState = await state(deep);
  check("duplicate page values never silently open either candidate or damage Taiwan", !invalidState.open
    && !new URLSearchParams(invalidState.hash.slice(1)).has("page") && invalidState.stateId === "710000", invalidState);
  await deep.close();

  const historyPage = await openPage(desktop, "history-and-production-invariance");
  await historyPage.evaluate(() => {
    const app = window.__app;
    window.__phase5ajProduction = { world: app.data.world, nation: app.data.nation, sources: app.data.sources, lenses: app.data.lenses, resources: app.data.resources };
  });
  const productionBefore = await historyPage.evaluate(() => ({
    camera: { x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale },
    cache: window.__app.cacheSignature(), map: document.getElementById("map").toDataURL("image/png"),
  }));
  const initialHistory = await historyPage.evaluate(() => history.length);
  const checkpoints = [];
  const checkpoint = async (action) => { await settle(historyPage); checkpoints.push({ action, ...(await state(historyPage)) }); };
  await checkpoint("closed");
  await historyPage.locator("#btn-pedia").click(); await checkpoint("open-about");
  for (const pageDefinition of PEDIA_PAGES.slice(1)) {
    await historyPage.locator(`#pedia-nav [data-slug="${pageDefinition.slug}"]`).click(); await checkpoint(`show-${pageDefinition.slug}`);
  }
  await historyPage.keyboard.press("Escape"); await checkpoint("close");
  check("real open, eight page switches and close each push exactly one URL entry", checkpoints[0].history === initialHistory
    && checkpoints.every((checkpoint, index) => index === 0 || checkpoint.history === initialHistory + index)
    && checkpoints[1].hash === "#page=about" && checkpoints.at(-1).hash === "" && !checkpoints.at(-1).open
    && checkpoints.at(-1).focus === "btn-pedia", checkpoints.map((checkpoint) => ({ action: checkpoint.action, hash: checkpoint.hash, history: checkpoint.history })));
  const productionAfter = await historyPage.evaluate(() => ({
    refs: Object.entries(window.__phase5ajProduction).every(([key, value]) => window.__app.data[key] === value),
    camera: { x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale },
    cache: window.__app.cacheSignature(), map: document.getElementById("map").toDataURL("image/png"),
  }));
  check("Almanac navigation replaces only its content and preserves production objects, camera, cache and canvas pixels", productionAfter.refs
    && JSON.stringify(productionBefore.camera) === JSON.stringify(productionAfter.camera) && productionBefore.cache === productionAfter.cache
    && sha(productionBefore.map) === sha(productionAfter.map), { before: { ...productionBefore, map: sha(productionBefore.map) }, after: { ...productionAfter, map: sha(productionAfter.map) } });
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    const expected = checkpoints[i];
    await historyPage.goBack(); await waitHash(historyPage, expected.hash); await settle(historyPage);
    const current = await state(historyPage);
    const pass = current.hash === expected.hash && current.page === expected.page && current.open === expected.open && current.history === checkpoints.at(-1).history;
    historyResults.push({ direction: "Back", action: expected.action, expected: expected.hash, actual: current.hash, pass });
    check(`Back exactly one step restores ${expected.action}`, pass, current);
  }
  for (let i = 1; i < checkpoints.length; i++) {
    const expected = checkpoints[i];
    await historyPage.goForward(); await waitHash(historyPage, expected.hash); await settle(historyPage);
    const current = await state(historyPage);
    const pass = current.hash === expected.hash && current.page === expected.page && current.open === expected.open && current.history === checkpoints.at(-1).history;
    historyResults.push({ direction: "Forward", action: expected.action, expected: expected.hash, actual: current.hash, pass });
    check(`Forward exactly one step restores ${expected.action}`, pass, current);
  }
  const coalescedBefore = await historyPage.evaluate(() => history.length);
  await historyPage.evaluate(() => {
    document.getElementById("btn-pedia").click();
    document.querySelector('#pedia-nav [data-slug="yields"]').click();
    document.querySelector("#pedia [data-close]").click();
  });
  await settle(historyPage);
  check("continuous open/show/close coalesces without duplicate history or a stale page key", await historyPage.evaluate((length) => history.length === length
    && !window.__app.pedia.isOpen && !location.hash.includes("page="), coalescedBefore));
  await historyPage.locator("#btn-pedia").click(); await settle(historyPage);
  await historyPage.evaluate(() => {
    window.__phase5ajMutations = 0;
    window.__phase5ajObserver = new MutationObserver((records) => { window.__phase5ajMutations += records.length; });
    window.__phase5ajObserver.observe(document.getElementById("pedia-body"), { childList: true, subtree: true });
    window.dispatchEvent(new PopStateEvent("popstate")); window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await historyPage.waitForTimeout(100);
  check("paired popstate/hashchange with an already-applied URL do not reapply or re-render", await historyPage.evaluate(() => window.__phase5ajMutations === 0));
  await historyPage.evaluate(() => window.__phase5ajObserver.disconnect());
  await historyPage.keyboard.press("Escape"); await settle(historyPage);

  async function verifyEntry(name, setup, selector, slug, capture = false) {
    const page = await openPage(desktop, `entry-${name}`);
    if (setup) await setup(page);
    const before = await state(page);
    await page.locator(selector).click();
    await page.waitForFunction((expected) => window.__app.pedia.isOpen && window.__app.pedia.page === expected, slug);
    await settle(page);
    const opened = await state(page), text = await page.locator("#pedia-body").innerText();
    const preserved = hashStatePreserved(before, opened) && before.city === opened.city && before.selectedState === opened.selectedState
      && before.mode === opened.mode && before.advisor === opened.advisor
      && (!new URLSearchParams(before.hash.slice(1)).has("section") || before.section === opened.section);
    check(`${name} real entry opens ${slug} with one history entry and preserves entity/mode state`, opened.heading === headings[slug]
      && opened.history === before.history + 1 && new URLSearchParams(opened.hash.slice(1)).get("page") === slug && preserved,
    { before, opened });
    check(`${name} retains real source/method/caveat text`, text.includes(pageText[slug])
      && (text.includes("null") || text.includes("不是") || text.includes("未")), text.slice(0, 500));
    let captured = false;
    if (capture) {
      const required = ["核心指标与缺失值", "暂无数据不等于 0"];
      await captureFinal(page, jpegNames[3], "cityview-yields-history-focus", required);
      captured = true;
      check("City View Yields final capture retains Nanjing, City View, history and visible Almanac focus", opened.city === NANJING
        && opened.mode === "city" && opened.history === before.history + 1 && opened.focusInside);
    }
    await page.keyboard.press("Escape"); await settle(page);
    const closed = await state(page), focusRestored = await page.locator(selector).evaluate((element) => document.activeElement === element);
    check(`${name} close restores its surviving invoking control and removes only page`, !closed.open && closed.history === opened.history + 1
      && !new URLSearchParams(closed.hash.slice(1)).has("page") && hashStatePreserved(opened, closed) && focusRestored, { opened, closed, focusRestored });
    entryResults.push({ name, selector, slug, before, opened, closed, focusRestored, captured, pass: true });
    await page.close();
  }
  await verifyEntry("top-bar Almanac", null, "#btn-pedia", "about");
  await verifyEntry("phase-notice Sources", null, "#notice-sources", "sources");
  await verifyEntry("province quick-panel Yields", (page) => search(page, "广东"), "#city-panel [data-pedia]", "yields");
  await verifyEntry("city quick-panel Yields", (page) => search(page, "南京"), "#city-panel [data-pedia]", "yields");
  await verifyEntry("admin quick-panel Sources", (page) => search(page, "320100"), "#city-panel [data-sources]", "sources");
  await verifyEntry("City View footer Yields", async (page) => {
    await search(page, "南京"); await page.locator(".cv-open").click(); await page.waitForFunction(() => window.__app.mode === "city"); await settle(page);
  }, ".cv-dock [data-pedia]", "yields", true);
  await verifyEntry("Advisor Sources", async (page) => {
    await page.locator("#btn-maplayers").click();
    for (const id of ["roads", "rail"]) {
      const row = page.locator(`#map-layers-pop [data-toggle="${id}"]`);
      if (await row.getAttribute("aria-checked") !== "true") await row.click();
    }
    await page.locator("#btn-maplayers").click();
    await page.locator("#btn-advisors").click(); await page.locator('.adv-tabs [data-adv="energy"]').click();
    await page.waitForSelector('[data-pedia="Sources"]'); await settle(page);
  }, '[data-pedia="Sources"]', "sources");

  const sourcesPage = await openPage(desktop, "generated-sources-and-links");
  await sourcesPage.locator("#notice-sources").click(); await settle(sourcesPage);
  const metadata = await sourcesPage.evaluate(() => {
    const app = window.__app, body = document.getElementById("pedia-body");
    const titles = [...body.querySelectorAll("h4")].map((element) => element.textContent);
    const tables = [...body.querySelectorAll("table[data-source-file]")].map((table) => ({ file: table.dataset.sourceFile, text: table.innerText }));
    const links = [...body.querySelectorAll("a[href]")].map((anchor) => ({ href: anchor.href, raw: anchor.getAttribute("href"), target: anchor.target, rel: anchor.rel }));
    return { sources: app.data.sources, titles, tables, links, yields: app.data.nation.yields, lenses: app.data.lenses.lenses, resources: app.data.resources.types };
  });
  const missingSources = metadata.sources.filter((source, index) => metadata.titles[index] !== source.title
    || !metadata.links.some((link) => link.raw === source.homepage));
  const expectedFiles = metadata.sources.flatMap((source) => source.files || []);
  const missingFiles = expectedFiles.filter((file) => {
    const model = sourceFileModel(file);
    return !metadata.tables.some((table) => table.text.includes(model.file) && table.text.includes(model.url)
      && table.text.includes(model.bytes) && table.text.includes(model.sha256) && table.text.includes(`取得时间：${model.retrieved}`)
      && table.text.includes(`内容类型：${model.contentType}`) && table.text.includes(`缓存审计：${model.provenance}`)
      && (!model.finalUrl || model.finalUrl === model.url || table.text.includes(model.finalUrl))
      && (!model.reusedFromCache || table.text.includes(`reused_from_cache=${model.reusedFromCache}`)));
  });
  check("Sources generates all 22 titles and every real file/URL/bytes/SHA-256/retrieved-null row", metadata.titles.length === 22
    && missingSources.length === 0 && missingFiles.length === 0 && metadata.tables.length === expectedFiles.length
    && expectedFiles.some((file) => file.retrieved == null), { sources: metadata.titles.length, files: metadata.tables.length, missingSources, missingFiles: missingFiles.slice(0, 5) });
  const expectedHrefs = new Set([...metadata.sources.map((source) => source.homepage), ...expectedFiles.flatMap((file) => [file.url, file.final_url]).filter(Boolean)]);
  check("every source hyperlink is nonempty, matches production JSON and opens safely without external navigation", metadata.links.length > 22
    && metadata.links.every((link) => link.raw && link.raw !== "#" && expectedHrefs.has(link.raw) && link.target === "_blank" && link.rel.split(/\s+/).includes("noopener")),
  { links: metadata.links.length, expected: expectedHrefs.size });
  await sourcesPage.evaluate(() => {
    window.__phase5ajLinkClicks = [];
    document.getElementById("pedia-body").addEventListener("click", (event) => {
      const anchor = event.target.closest("a[href]"); if (!anchor) return;
      event.preventDefault(); window.__phase5ajLinkClicks.push(anchor.getAttribute("href"));
    }, true);
  });
  const clickTargets = [metadata.sources[0].homepage, expectedFiles[0].url, expectedFiles.find((file) => file.final_url && file.final_url !== file.url)?.final_url].filter(Boolean);
  for (const href of clickTargets) await sourcesPage.locator(`#pedia-body a[href="${href}"]`).first().click();
  check("representative product/request/final source links are actually clicked and locally intercepted with exact JSON URLs", await sourcesPage.evaluate((expected) => expected.every((href) => window.__phase5ajLinkClicks.includes(href)), clickTargets), clickTargets);
  const firstFile = sourceFileModel(expectedFiles[0]);
  await sourcesPage.locator(`table[data-source-file="${firstFile.file}"]`).first().evaluate((table) => table.scrollIntoView({ block: "center", inline: "nearest" }));
  await captureFinal(sourcesPage, jpegNames[0], "desktop-sources", [metadata.sources[0].title, firstFile.file, firstFile.sha256]);

  await sourcesPage.locator('#pedia-nav [data-slug="lenses"]').click(); await settle(sourcesPage);
  const lensText = await sourcesPage.locator("#pedia-body").innerText();
  check("Lenses dynamically renders all 20 real names, descriptions and notes", await sourcesPage.locator("#pedia-body h4").count() === 20
    && metadata.lenses.every((lens) => lensText.includes(lens.name) && lensText.includes(lensDescription(lens)) && lensText.includes(publicLensNote(lens))));
  await captureFinal(sourcesPage, jpegNames[1], "desktop-lenses", ["数据透镜", metadata.lenses[0].name, lensDescription(metadata.lenses[0])]);
  await sourcesPage.locator('#pedia-nav [data-slug="yields"]').click();
  const yieldText = await sourcesPage.locator("#pedia-body").innerText();
  const yieldExpected = await sourcesPage.evaluate(async () => {
    const mod = await import("/js/ui/pediaYieldCatalog.js");
    const app = window.__app;
    const entries = mod.buildYieldCatalog({ nation: app.data.nation, states: app.data.states, cities: app.data.cities || [...app.w.cityByCell.values()], lenses: app.data.lenses, sources: app.data.sources });
    return entries.map((entry) => ({ key: entry.key, name: entry.def.name, description: entry.def.description }));
  });
  check("Yields renders every real national yield definition", await sourcesPage.locator("#pedia-body [data-yield-stat]").count() === yieldExpected.length
    && yieldExpected.every((entry) => yieldText.includes(entry.name) && yieldText.includes(entry.description)));
  await sourcesPage.locator('#pedia-nav [data-slug="resources"]').click();
  const resourceText = await sourcesPage.locator("#pedia-body").innerText();
  const resourceExpected = await sourcesPage.evaluate(async () => {
    const mod = await import("/js/ui/pediaResourceCatalog.js");
    const app = window.__app;
    const model = mod.buildResourceCatalog(app.data.resources, app.data.sources);
    return model.rows.map((row) => ({ name: row.name, description: mod.resourceDescription(row) }));
  });
  check("Resources renders every real resource definition and operational caveat", await sourcesPage.locator("#pedia-body [data-resource-row]").count() === resourceExpected.length
    && resourceExpected.every((row) => resourceText.includes(row.name) && resourceText.includes(row.description))
    && resourceText.includes("不代表矿山产量"));
  if (process.env.CHINACIV_PHASE5AJ_OUTER_ZIP) {
    const outerZip = path.resolve(process.env.CHINACIV_PHASE5AJ_OUTER_ZIP);
    const probe = spawnSync(process.env.PYTHON || "python3", ["-c", [
      "import hashlib,sys,zipfile",
      "with zipfile.ZipFile(sys.argv[1]) as z:",
      " body=z.read('chinaciv/chinaciv-source.zip')",
      " assert z.testzip() is None",
      " print(hashlib.sha256(body).hexdigest(), len(body))",
    ].join("\n"), outerZip], { encoding: "utf8" });
    check("Phase 5AJ verifies the source archive inside an explicitly supplied current outer package", probe.status === 0 && /^[0-9a-f]{64} [1-9]\d*$/m.test(probe.stdout.trim()),
      { outerZip, status: probe.status, stdout: probe.stdout.trim(), stderr: probe.stderr.trim() });
  } else {
    check("Phase 5AJ development-server run keeps source download in explicit pre-package scope", true,
      "PRE_PACKAGE: set CHINACIV_PHASE5AJ_OUTER_ZIP to a newly built outer ZIP; Phase 5AK performs the real Help download");
  }
  await sourcesPage.keyboard.press("Escape"); await settle(sourcesPage);

  const keyboard = await openPage(desktop, "keyboard-layering-and-fallback");
  await keyboard.locator("#btn-pedia").click();
  await keyboard.evaluate(() => document.getElementById("btn-share").focus());
  await keyboard.keyboard.press("Tab");
  check("Tab recaptures focus moved outside the visible-topmost Almanac", await keyboard.evaluate(() => document.activeElement === document.querySelector("#pedia [data-close]")));
  await keyboard.evaluate(() => document.getElementById("btn-share").focus());
  await keyboard.keyboard.press("Shift+Tab");
  check("Shift-Tab from outside enters at the actual last Almanac control", await keyboard.evaluate(() => {
    const controls = [...document.querySelectorAll('#pedia button:not([disabled]), #pedia a[href]')].filter((element) => element.getClientRects().length);
    return document.activeElement === controls.at(-1) && document.querySelector("#pedia .modal-card").contains(document.activeElement);
  }));
  await keyboard.keyboard.press("Tab");
  check("last-to-first Tab wrap remains intact", await keyboard.evaluate(() => document.activeElement === document.querySelector("#pedia [data-close]")));
  await keyboard.keyboard.press("Shift+Tab");
  check("first-to-last Shift-Tab wrap reaches the new actual last About NOTICE link", await keyboard.evaluate(() => document.activeElement?.matches('#pedia-body a[href="NOTICE"]')));
  await keyboard.keyboard.press("?");
  check("Help remains visible-topmost over Almanac", await keyboard.evaluate(() => window.__app.help.isOpen && window.__app.pedia.isOpen));
  await keyboard.keyboard.press("Tab");
  check("Almanac trap does not steal Help focus", await keyboard.evaluate(() => document.querySelector(".help-card").contains(document.activeElement)));
  await keyboard.keyboard.press("Escape");
  check("first Escape closes only Help and restores the invoking About NOTICE link", await keyboard.evaluate(() => !window.__app.help.isOpen && window.__app.pedia.isOpen
    && document.activeElement?.matches('#pedia-body a[href="NOTICE"]')));
  await keyboard.keyboard.press("Escape");
  check("second Escape closes Almanac and restores its invoking button", await keyboard.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia")));
  await ready(keyboard, `${base}/#page=sources`); await keyboard.locator("#pedia [data-close]").click(); await settle(keyboard);
  check("deep-link close without an invoking control falls back to the visible Almanac button", await keyboard.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia")));
  await keyboard.close();

  const nanjing = await openPage(desktop, "nanjing-cityview-yields-deep-link", `${base}/#city=${NANJING}&view=city&section=economy&page=yields`);
  let selected = await state(nanjing);
  check("Nanjing City View Yields deep link restores all entity/mode/section state", selected.city === NANJING && selected.cityAdcode === "320100"
    && selected.mode === "city" && selected.section === "economy" && selected.page === "yields" && selected.open, selected);
  await nanjing.keyboard.press("Escape"); await settle(nanjing);
  selected = await state(nanjing);
  check("closing that deep link removes only page and keeps Nanjing City View economy", !selected.open && selected.city === NANJING
    && selected.mode === "city" && selected.section === "economy" && !new URLSearchParams(selected.hash.slice(1)).has("page"), selected);
  await nanjing.close();
  const ningbo = await openPage(desktop, "ningbo-sources-deep-link", `${base}/#city=${NINGBO}&page=sources`);
  selected = await state(ningbo);
  check("Ningbo Sources deep link retains the distinct Natural Earth ID and reviewed adcode", selected.city === NINGBO
    && selected.cityAdcode === "330200" && selected.page === "sources" && selected.city !== NANJING, selected);
  await ningbo.close();

  const preserved = await openPage(desktop, "all-url-keys-preserved");
  await preserved.locator('#lens-quick [data-id="gdp"]').click();
  await preserved.locator("#btn-lenses").click(); await preserved.locator('#lens-picker [data-id="relief"]').click();
  await preserved.locator('.lg-cat[data-k="2"]').click();
  await preserved.locator("#btn-maplayers").click();
  for (const id of ["roads", "rail"]) {
    const row = preserved.locator(`#map-layers-pop [data-toggle="${id}"]`);
    if (await row.getAttribute("aria-checked") !== "true") await row.click();
  }
  await preserved.locator("#btn-maplayers").click(); await search(preserved, "南京");
  await preserved.locator(".cv-open").click(); await preserved.waitForFunction(() => window.__app.mode === "city");
  await preserved.locator('.cv-tabs [data-tab="economy"]').click(); await settle(preserved);
  const allKeysBefore = await state(preserved);
  await preserved.locator(".cv-dock [data-pedia]").click(); await settle(preserved);
  const allKeysAfter = await state(preserved);
  check("real City View Yields preserves lens/band/layers/city/view/section/at URL and production state", allKeysAfter.page === "yields"
    && hashStatePreserved(allKeysBefore, allKeysAfter) && allKeysBefore.lens === "relief" && allKeysBefore.band?.[0] === 0.5
    && allKeysBefore.city === NANJING && allKeysBefore.mode === "city" && allKeysBefore.section === "economy"
    && ["roads", "rail"].every((id) => allKeysBefore.layers.find((layer) => layer.id === id)?.on)
    && JSON.stringify(allKeysBefore.layers) === JSON.stringify(allKeysAfter.layers), { before: allKeysBefore, after: allKeysAfter });
  await preserved.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobilePage = await openPage(mobile, "mobile-resources", `${base}/#page=resources`);
  const mobileInitial = await mobilePage.evaluate(() => {
    const nav = document.getElementById("pedia-nav"), active = nav.querySelector("button.active"), activeRect = active.getBoundingClientRect(), navRect = nav.getBoundingClientRect();
    const close = document.querySelector("#pedia [data-close]").getBoundingClientRect(), body = document.getElementById("pedia-body");
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      activeVisible: activeRect.left >= navRect.left && activeRect.right <= navRect.right,
      closeVisible: close.left >= 0 && close.right <= innerWidth && close.top >= 0 && close.bottom <= innerHeight,
      nav: { left: navRect.left, right: navRect.right, top: navRect.top, bottom: navRect.bottom, scrollWidth: nav.scrollWidth, clientWidth: nav.clientWidth },
      body: { clientHeight: body.clientHeight, scrollHeight: body.scrollHeight, top: body.getBoundingClientRect().top, bottom: body.getBoundingClientRect().bottom } };
  });
  check("390×844 Resources deep link reveals active nav and keeps close reachable without document overflow", mobileInitial.width === 390
    && mobileInitial.height === 844 && mobileInitial.scrollWidth <= 390 && mobileInitial.activeVisible && mobileInitial.closeVisible
    && mobileInitial.nav.scrollWidth > mobileInitial.nav.clientWidth && mobileInitial.body.scrollHeight > mobileInitial.body.clientHeight, mobileInitial);
  await touchSwipe(mobilePage, [200, Math.min(740, mobileInitial.body.bottom - 40)], [200, Math.max(300, mobileInitial.body.top + 80)]);
  const bodyAfterTouch = await mobilePage.locator("#pedia-body").evaluate((body) => body.scrollTop);
  check("real mobile vertical touch scrolls Almanac body independently", bodyAfterTouch > 0, bodyAfterTouch);
  const navBox = await mobilePage.locator("#pedia-nav").boundingBox();
  await touchSwipe(mobilePage, [310, navBox.y + navBox.height / 2], [75, navBox.y + navBox.height / 2]);
  const independentScroll = await mobilePage.evaluate(() => ({ nav: document.getElementById("pedia-nav").scrollLeft,
    body: document.getElementById("pedia-body").scrollTop, close: document.querySelector("#pedia [data-close]").getBoundingClientRect().toJSON(),
    scrollWidth: document.documentElement.scrollWidth }));
  check("real mobile horizontal nav swipe does not reset body scroll or move close offscreen", independentScroll.nav > 0
    && independentScroll.body === bodyAfterTouch && independentScroll.close.top >= 0 && independentScroll.close.right <= 390
    && independentScroll.scrollWidth <= 390, independentScroll);
  await mobilePage.locator('#pedia-nav [data-slug="events"]').tap();
  check("mobile nav opens physical events and retains its visible caveat", (await mobilePage.locator("#pedia-body").innerText()).includes("灾害声明信息暂缺")
    && await mobilePage.evaluate(() => window.__app.pedia.page === "events" && document.documentElement.scrollWidth <= 390));
  await mobilePage.locator('#pedia-nav [data-slug="resources"]').tap(); await settle(mobilePage);
  await mobilePage.locator("#pedia-body").evaluate((body) => { body.scrollTop = 0; });
  await mobilePage.locator('#pedia-nav [data-slug="resources"]').evaluate((button) => button.scrollIntoView({ block: "nearest", inline: "nearest" }));
  await captureFinal(mobilePage, jpegNames[2], "mobile-resources", ["资源与交通设施", "500 MW", "不代表矿山产量"]);
  await mobilePage.locator("#pedia [data-close]").tap(); await settle(mobilePage);
  check("mobile close remains tappable after nav/body/history interactions", await mobilePage.evaluate(() => !window.__app.pedia.isOpen
    && !location.hash.includes("page=") && document.documentElement.scrollWidth <= 390));
  await mobilePage.close();

  check("all seven real entry-point reports passed", entryResults.length === 7 && entryResults.every((entry) => entry.pass), entryResults.map((entry) => entry.name));
  check("all twenty Back/Forward reports passed exactly once", historyResults.length === 20 && historyResults.every((entry) => entry.pass), historyResults);
  check("all desktop and mobile scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all required local production requests succeed", failedRequests.length === 0, failedRequests);
  check("exactly four distinct asserted UI final frames are gated for JPEG output", captures.size === 4
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 4 && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent),
  finalFrames.map((frame) => ({ file: frame.file, kind: frame.kind, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body, { flag: "wx" });
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AJ", baseline: "b1a85a2e430afd084814317397ea8fceaa5cfe3a", browser: browserVersion,
    mediaDirectory: OUT, assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, entryResults, historyResults, finalFrames, jpeg,
    sourceArchive: results.find((row) => row.name.includes("source archive"))?.evidence || "missing; no download success claimed",
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await writeFile(path.join(OUT, "phase5aj-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  await writeFile(path.join(OUT, "phase5aj-history-report.json"), JSON.stringify({ pass: historyResults.length === 20 && historyResults.every((row) => row.pass), results: historyResults }, null, 2) + "\n");
  await writeFile(path.join(OUT, "phase5aj-entry-point-report.json"), JSON.stringify({ pass: entryResults.length === 7 && entryResults.every((row) => row.pass), results: entryResults }, null, 2) + "\n");
  console.log(`Phase 5AJ report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatLensTick, formatLensValue, lensDescription, lensSourceDetails, publicLensNote } from "../web/js/ui/lenses.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5an");
const jpegNames = [
  "phase5an-desktop-grouped-catalogue.jpg", "phase5an-desktop-category-methodology.jpg",
  "phase5an-mobile-390-catalogue.jpg", "phase5an-desktop-applied-gdp-map.jpg",
];
const productionText = await readFile(path.join(ROOT, "web/data/lenses.json"), "utf8");
const production = JSON.parse(productionText);
const sources = JSON.parse(await readFile(path.join(ROOT, "web/data/sources.json"), "utf8"));
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], historyResults = [];
const pixelEvidence = {}, tooltipEvidence = {};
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
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function openPage(context, label, url) {
  const page = await context.newPage(); watch(page, label); await ready(page, url); return page;
}
async function scrollLens(page, id) {
  await page.locator(`[data-lens-row="${id}"]`).evaluate((row) => row.scrollIntoView({ block: "center", inline: "nearest" }));
  await page.waitForTimeout(100);
}
async function snapshot(page) {
  return page.evaluate(() => {
    const app = window.__app, params = new URLSearchParams(location.hash.slice(1));
    return {
      url: location.href, hash: location.hash, history: history.length,
      open: app.pedia.isOpen, page: app.pedia.page, lens: app.state.lens?.id || null, band: app.state.band,
      city: app.state.selectedCity?.id || null, cityAdcode: app.state.selectedCity?.official_city?.adcode || null,
      selectedState: app.state.selectedState,
      stateId: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale }, mode: app.mode, advisor: app.advisors?.current || null,
      layers: app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
      focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
      focusLens: document.activeElement?.dataset?.lensLink || null,
      legend: { hidden: document.getElementById("legend").hidden, text: document.getElementById("legend").innerText,
        title: document.querySelector("#legend .title")?.textContent || "",
        unit: document.querySelector("#legend .lg-unit")?.textContent || "",
        source: document.querySelector("#legend .src")?.textContent || "",
        note: document.querySelector("#legend .lg-note")?.textContent || "",
        ticks: [...document.querySelectorAll("#legend .ticks span")].map((tick) => tick.textContent),
        categories: [...document.querySelectorAll("#legend .lg-cat")].map((category) => ({ text: category.textContent, pressed: category.getAttribute("aria-pressed") })) },
      map: document.getElementById("map").toDataURL("image/png"),
      minimap: document.getElementById("minimap").toDataURL("image/png"),
      hrefLens: params.get("lens"), hrefBand: params.get("band"),
    };
  });
}
const brief = (state) => ({ ...state, map: sha(state.map), minimap: sha(state.minimap) });
async function pickLens(page, id) {
  if (await page.locator("#lens-picker").isHidden()) await page.locator("#btn-lenses").click();
  await page.locator(`.lp-tile[data-id="${id}"]`).click();
  await settle(page);
}
async function tooltipFor(page, kind) {
  const candidates = await page.evaluate((kind) => {
    const app = window.__app, lens = app.state.lens, out = [];
    for (let i = 0; i < lens.values.length; i++) {
      const value = lens.values[i], owned = app.w.raw.owner[i] >= 0;
      if ((kind === "zero" ? value !== 0 || !owned : value !== null) || app.w.cityByCell.has(i)) continue;
      const [x, y] = app.cam.toScreen(app.w.grid.cx(i), app.w.grid.cy(i));
      if (x < 35 || x > innerWidth - 35 || y < 75 || y > innerHeight - 160 || app.cellAt(x, y) !== i) continue;
      out.push({ cell: i, x, y, value });
    }
    return out.slice(0, 40);
  }, kind);
  for (const candidate of candidates) {
    await page.mouse.move(candidate.x, candidate.y); await page.waitForTimeout(50);
    const actual = await page.evaluate(() => ({ cell: window.__app.state.hoverCell, hidden: document.getElementById("tooltip").hidden, text: document.getElementById("tooltip").innerText }));
    if (actual.cell === candidate.cell && !actual.hidden) return { ...candidate, ...actual };
  }
  return null;
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleCopy = app.pedia.isOpen ? [...body.querySelectorAll("h2,h3,h4,p,dt,dd,li,[data-lens-link]")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText) : [];
    const visibleRows = app.pedia.isOpen ? [...body.querySelectorAll("[data-lens-row]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => row.dataset.lensRow) : [];
    const visibleText = app.pedia.isOpen ? visibleCopy.join("\n") : document.getElementById("legend").innerText;
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash, history: history.length,
      open: app.pedia.isOpen, page: app.pedia.page, lens: app.state.lens?.id || null, band: app.state.band,
      bodyScrollTop: body.scrollTop, visibleRows, visibleText, requiredTextPresent: requiredText.every((text) => visibleText.includes(text)),
      legendText: document.getElementById("legend").innerText, documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"), minimap: document.getElementById("minimap").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function captureFinal(page, name, scenario, requiredText) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, scenario, requiredText));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final UI and map frame`, stable >= 4);
  const before = await frameState(page, scenario, requiredText);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, scenario, requiredText);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, minimap: beforeMinimap, ...beforeUI } = before, { map: afterMap, minimap: afterMinimap, ...afterUI } = after;
  const frameHash = sha(afterMap), minimapFrameHash = sha(afterMinimap), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  const consistent = first.equals(second) && firstHash === secondHash && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && sha(beforeMinimap) === minimapFrameHash && after.requiredTextPresent
    && afterMap.length > 10000 && first.length > 10000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a double-captured quality-90 final-state/final-frame JPEG`, consistent,
    { bytes: first.length, firstHash, secondHash, frameHash, minimapFrameHash, uiHash, requiredText, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, scenario, requiredText, quality: 90, bytes: first.length, jpegSha256: firstHash,
    width: after.width, height: after.height, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    frameHash, minimapFrameHash, uiHash, mapDataLength: afterMap.length, state: afterUI });
}
async function touchSwipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1], id: 1 }] });
  for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from[0] + (to[0] - from[0]) * i / 6, y: from[1] + (to[1] - from[1]) * i / 6, id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach(); await page.waitForTimeout(250);
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const catalogue = await desktop.newPage(); watch(catalogue, "desktop-catalogue");
  for (let i = 0; i < 60; i++) {
    try { if ((await catalogue.request.get(base)).ok()) break; } catch {}
    await catalogue.waitForTimeout(100);
  }
  const served = await catalogue.request.get(`${base}/data/lenses.json`);
  check("real local HTTP serves byte-identical unmodified production lenses.json", served.ok() && await served.text() === productionText, { status: served.status(), productionSha256 });
  await ready(catalogue, `${base}/#page=lenses`);
  check("protected identities and geometry remain intact", await catalogue.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((feature) => feature.id === "100000_JD");
  }));
  const entries = await catalogue.locator("[data-lens-row]").evaluateAll((rows) => rows.map((row) => ({
    id: row.dataset.lensRow, group: row.closest("[data-lens-group]").dataset.lensGroup,
    name: row.querySelector("h4")?.innerText, text: row.innerText,
    href: row.querySelector("[data-lens-link]")?.getAttribute("href"),
    source: row.dataset.lensSource,
    nullCount: Number(row.dataset.nullCount), zeroCount: Number(row.dataset.zeroCount),
    domain: JSON.parse(row.querySelector("[data-lens-domain]").dataset.lensDomain),
    categories: [...row.querySelectorAll("[data-category-id]")].map((category) => category.dataset.categoryId),
  })));
  const groups = await catalogue.locator("[data-lens-group]").evaluateAll((sections) => sections.map((section) => ({ id: section.dataset.lensGroup, heading: section.querySelector("h3")?.innerText, count: section.querySelectorAll("[data-lens-row]").length })));
  const expectedIds = production.groups.flatMap((group) => production.lenses.filter((lens) => lens.group === group.id).map((lens) => lens.id));
  check("desktop catalogue lists 20 unique production lenses exactly once in deterministic production group order", entries.length === 20
    && new Set(entries.map((row) => row.id)).size === 20 && JSON.stringify(entries.map((row) => row.id)) === JSON.stringify(expectedIds), entries);
  check("all 10 accessible group headings and counts come from production groups", groups.length === 10
    && groups.every((group, index) => group.id === production.groups[index].id && group.heading.includes(production.groups[index].name)
      && group.count === production.lenses.filter((lens) => lens.group === group.id).length), groups);
  check("every entry preserves public descriptions plus real unit, source, scale, domain, vintage and core link", entries.every((row) => {
    const lens = production.lenses.find((entry) => entry.id === row.id);
    const source = lensSourceDetails(lens, sources, production.vintage);
    const direction = { good: "数值越高越有利", bad: "较高数值更需关注", neutral: "只比较差异，不作优劣排名" }[lens.higher_is];
    return row.name.includes(lens.name) && row.group === lens.group && row.text.includes(lensDescription(lens)) && row.text.includes(publicLensNote(lens))
      && row.text.includes(lens.unit) && row.source === lens.source && row.text.includes(source.name)
      && row.text.includes(source.vintage.replaceAll("本阶段字段参考期", "指标参考期"))
      && row.text.includes(lens.scale === "log" ? "对数刻度" : "线性刻度") && row.text.includes(direction)
      && JSON.stringify(row.domain) === JSON.stringify(lens.domain) && row.text.includes("着色范围用于阅读地图")
      && row.href.includes(`lens=${lens.id}`) && !row.href.includes("page=") && !row.href.includes("band=")
      && row.nullCount === lens.values.filter((value) => value === null).length && row.zeroCount === lens.values.filter((value) => value === 0).length;
  }));
  const reliefEntry = entries.find((row) => row.id === "relief");
  check("relief alone exposes four real ordered category identities and numeric lenses do not borrow them", reliefEntry.categories.join(",") === "flat,hills,mountains,alpine"
    && entries.filter((row) => row.categories.length).length === 1 && reliefEntry.text.includes("分类"));
  check("zero and null counts remain distinct for elevation, land cover and earthquakes", ["elevation", "landcover_tree_share", "earthquakes"].every((id) => {
    const row = entries.find((entry) => entry.id === id); return row.zeroCount > 0 && row.nullCount > 0 && row.text.includes("真实 0 保留为 0") && row.text.includes("暂无数据不填为 0");
  }));
  await catalogue.locator('[data-lens-link="gdp"]').focus();
  check("catalogue lens actions have visible keyboard focus", await catalogue.locator('[data-lens-link="gdp"]').evaluate((link) => {
    const style = getComputedStyle(link); return document.activeElement === link && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));
  await catalogue.evaluate(() => document.getElementById("btn-help").focus());
  await catalogue.keyboard.press("Tab");
  check("external focus Tab recovery returns to the Almanac focus trap", await catalogue.evaluate(() => document.querySelector("#pedia .modal-card").contains(document.activeElement)));
  const beforeSource = await snapshot(catalogue);
  await catalogue.locator("[data-pedia-sources]").click(); await settle(catalogue);
  check("source/methodology entry opens the existing Sources page with one history entry", await catalogue.evaluate(() => window.__app.pedia.page === "sources")
    && await catalogue.evaluate((count) => history.length === count + 1, beforeSource.history));
  await catalogue.goBack(); await catalogue.waitForFunction((hash) => location.hash === hash, beforeSource.hash); await settle(catalogue);
  await captureFinal(catalogue, jpegNames[0], "desktopCatalogue", ["20 个地图透镜", "经济", "省级 GDP · 2024 修订", "应用到地图", "百万 CNY"]);
  await scrollLens(catalogue, "relief");
  await captureFinal(catalogue, jpegNames[1], "desktopCategory", ["地形起伏 · ETOPO1", "分类", "平缓", "丘陵", "山地", "高山", "着色范围用于阅读地图"]);
  await catalogue.close();

  const deep = await desktop.newPage(); watch(deep, "direct-reload-lenses");
  const deepPixels = {};
  for (const [id, band] of [["gdp", "0.2,0.8"], ["population", null], ["relief", "0.5,0.8333333333333333"], ["earthquakes", null]]) {
    const lens = production.lenses.find((entry) => entry.id === id);
    const hash = `#lens=${id}${band ? `&band=${band}` : ""}&page=lenses`;
    await ready(deep, `${base}/${hash}`);
    const direct = await snapshot(deep), mapHash = sha(direct.map);
    deepPixels[id] = mapHash;
    check(`${id} direct load restores exact lens/band, catalogue focus and visible legend semantics`, direct.open && direct.page === "lenses" && direct.lens === id
      && direct.hrefLens === id && direct.hrefBand === band && direct.focusInside && !direct.legend.hidden && direct.legend.title === lens.name
      && direct.legend.note.includes("暂无数据") && direct.map.length > 10000, brief(direct));
    if (lens.format === "category") {
      check("relief deep link shows four categories and the requested real mountain band", direct.legend.ticks.length === 0 && direct.legend.categories.length === 4
        && direct.legend.categories.map((category) => category.text).join("/") === "平缓/丘陵/山地/高山"
        && direct.legend.categories[2].pressed === "true" && direct.band?.[0] === 0.5, direct.legend);
    } else {
      const expected = [0, 0.25, 0.5, 0.75, 1].map((t, k) => formatLensTick(lens, t, k));
      check(`${id} legend ticks, units, source vintage and null copy reconcile to production`, JSON.stringify(direct.legend.ticks) === JSON.stringify(expected)
        && direct.legend.source.includes(lens.unit) && direct.legend.text.includes("暂无数据") && direct.map.length > 10000, { actual: direct.legend.ticks, expected, source: direct.legend.source });
    }
    await reload(deep);
    const reloaded = await snapshot(deep);
    check(`${id} Reload preserves exact URL, lens/band, legend and stable rendered map`, reloaded.hash === direct.hash && reloaded.history === direct.history
      && reloaded.lens === id && JSON.stringify(reloaded.band) === JSON.stringify(direct.band) && JSON.stringify(reloaded.legend) === JSON.stringify(direct.legend)
      && reloaded.map.length > 10000, { direct: brief(direct), reloaded: brief(reloaded) });
  }
  check("GDP, population, relief and real-zero earthquake deep links produce four different real map frames", new Set(Object.values(deepPixels)).size === 4, deepPixels);
  pixelEvidence.deepLinks = deepPixels;
  await ready(deep, `${base}/#lens=earthquakes&page=lenses`);
  await deep.locator("#pedia [data-close]").click(); await settle(deep);
  const zeroTip = await tooltipFor(deep, "zero"), nullTip = await tooltipFor(deep, "null"), earthquakes = production.lenses.find((lens) => lens.id === "earthquakes");
  tooltipEvidence.zero = zeroTip; tooltipEvidence.null = nullTip;
  check("real earthquake tooltip distinguishes an owned zero-event cell from null water", Boolean(zeroTip && nullTip)
    && zeroTip.text.includes(`${earthquakes.name}: ${formatLensValue(earthquakes, 0)}`)
    && nullTip.text.includes(`${earthquakes.name}: ${formatLensValue(earthquakes, null)}`), tooltipEvidence);
  await deep.close();

  const applied = await openPage(desktop, "mouse-history-map", `${base}/#lens=population&state=710000&at=4094,2633,1.5&page=lenses`);
  const original = await snapshot(applied), originalMap = sha(original.map);
  await scrollLens(applied, "gdp"); await applied.locator('[data-lens-link="gdp"]').click();
  await applied.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.state.lens?.id === "gdp"); await settle(applied);
  const target = await snapshot(applied), targetMap = sha(target.map);
  check("mouse Almanac activation closes the modal and applies real GDP legend/map through core history", target.history === original.history + 1
    && target.lens === "gdp" && target.band === null && !target.legend.hidden && target.legend.title.includes("省级 GDP") && targetMap !== originalMap
    && target.stateId === "710000" && target.hrefLens === "gdp" && !new URLSearchParams(target.hash.slice(1)).has("page"), { original: brief(original), target: brief(target) });
  pixelEvidence.mouse = { before: originalMap, applied: targetMap };
  await captureFinal(applied, jpegNames[3], "appliedMap", ["省级 GDP · 2024 修订", "百万 CNY", "2024 年修订值"]);
  await applied.goBack(); await applied.waitForFunction((hash) => location.hash === hash, original.hash); await settle(applied);
  const back = await snapshot(applied), backPass = back.hash === original.hash && back.history === target.history && back.open && back.page === "lenses"
    && back.lens === "population" && back.stateId === "710000" && back.focusInside && sha(back.map) === originalMap;
  historyResults.push({ direction: "Back", expected: original.hash, actual: back.hash, pass: backPass });
  check("Back exactly restores original Almanac, population lens, Taiwan selection, camera, focus and map pixels", backPass
    && Math.abs(back.camera.x - original.camera.x) < 0.01 && Math.abs(back.camera.y - original.camera.y) < 0.01 && Math.abs(back.camera.scale - original.camera.scale) < 0.0001, brief(back));
  await applied.goForward(); await applied.waitForFunction((hash) => location.hash === hash, target.hash); await settle(applied);
  const forward = await snapshot(applied), forwardPass = forward.hash === target.hash && forward.history === target.history && !forward.open && forward.lens === "gdp" && sha(forward.map) === targetMap;
  historyResults.push({ direction: "Forward", expected: target.hash, actual: forward.hash, pass: forwardPass });
  check("Forward restores target GDP without a duplicate history entry or different map", forwardPass, brief(forward));
  await applied.close();

  const keyboard = await openPage(desktop, "keyboard-band-reset", `${base}/#lens=gdp&band=0.2,0.8&page=lenses`);
  const keyboardBefore = await snapshot(keyboard);
  await scrollLens(keyboard, "population"); await keyboard.locator('[data-lens-link="population"]').focus(); await keyboard.keyboard.press("Enter");
  await keyboard.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.state.lens?.id === "population"); await settle(keyboard);
  const keyboardTarget = await snapshot(keyboard);
  check("keyboard Enter applies population, resets incompatible GDP band and creates one history entry", keyboardTarget.history === keyboardBefore.history + 1
    && keyboardTarget.lens === "population" && keyboardTarget.band === null && keyboardTarget.hrefBand === null && keyboardTarget.legend.title.includes("2020 普查")
    && sha(keyboardTarget.map) !== sha(keyboardBefore.map), brief(keyboardTarget));
  await keyboard.close();

  const complexHash = "#lens=gdp&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&band=0.2,0.8&page=lenses";
  const almanacParity = await openPage(desktop, "almanac-picker-parity", `${base}/${complexHash}`);
  const complexOriginal = await snapshot(almanacParity);
  await scrollLens(almanacParity, "relief"); await almanacParity.locator('[data-lens-link="relief"]').click();
  await almanacParity.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.state.lens?.id === "relief"); await settle(almanacParity);
  const viaAlmanac = await snapshot(almanacParity);
  const pickerParity = await openPage(desktop, "existing-picker-parity", `${base}/${complexHash.replace("&page=lenses", "")}`);
  await pickLens(pickerParity, "relief");
  const viaPicker = await snapshot(pickerParity);
  const semantic = (state) => ({ hash: state.hash, lens: state.lens, band: state.band, legend: state.legend, map: sha(state.map), minimap: sha(state.minimap), city: state.city, stateId: state.stateId, mode: state.mode, advisor: state.advisor, layers: state.layers });
  check("Almanac and existing picker paths have identical final relief/band/legend/map/core/extension semantics", JSON.stringify(semantic(viaAlmanac)) === JSON.stringify(semantic(viaPicker)),
    { almanac: semantic(viaAlmanac), picker: semantic(viaPicker) });
  const complexParams = new URLSearchParams(viaAlmanac.hash.slice(1));
  check("complex activation preserves state/camera/layers/advisor/extensions while removing only page and incompatible band", viaAlmanac.stateId === "710000"
    && ["state", "at", "advisor", "layers"].every((key) => complexParams.get(key) === new URLSearchParams(complexOriginal.hash.slice(1)).get(key))
    && !complexParams.has("page") && !complexParams.has("band") && viaAlmanac.band === null, { original: brief(complexOriginal), final: brief(viaAlmanac) });
  await almanacParity.goBack(); await almanacParity.waitForFunction((hash) => location.hash === hash, complexOriginal.hash); await settle(almanacParity);
  const complexBack = await snapshot(almanacParity);
  check("complex Back restores original lens/band/Taiwan selection/camera and Almanac", complexBack.open && complexBack.page === "lenses" && complexBack.lens === "gdp"
    && JSON.stringify(complexBack.band) === JSON.stringify(complexOriginal.band) && complexBack.stateId === complexOriginal.stateId
    && complexBack.hrefBand === complexOriginal.hrefBand && complexBack.focusInside, brief(complexBack));
  await almanacParity.close(); await pickerParity.close();

  const cityPage = await openPage(desktop, "city-hash-preservation", `${base}/#lens=gdp&city=ne-1159151385&at=4094,2633,1.5&band=0.2,0.8&page=lenses`);
  const cityOriginal = await snapshot(cityPage);
  await scrollLens(cityPage, "population"); await cityPage.locator('[data-lens-link="population"]').click();
  await cityPage.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.state.lens?.id === "population"); await settle(cityPage);
  const cityTarget = await snapshot(cityPage), cityParams = new URLSearchParams(cityTarget.hash.slice(1));
  check("city activation preserves Nanjing selection/camera and its audited 320100 join while resetting band", cityTarget.city === "ne-1159151385"
    && cityTarget.cityAdcode === "320100" && cityParams.get("at") === new URLSearchParams(cityOriginal.hash.slice(1)).get("at")
    && cityTarget.lens === "population" && cityTarget.band === null && !cityParams.has("page") && !cityParams.has("band"), brief(cityTarget));
  await cityPage.goBack(); await cityPage.waitForFunction((hash) => location.hash === hash, cityOriginal.hash); await settle(cityPage);
  const cityBack = await snapshot(cityPage);
  check("city Back restores GDP/band/Nanjing and original Almanac history state", cityBack.open && cityBack.page === "lenses" && cityBack.lens === "gdp"
    && cityBack.city === "ne-1159151385" && cityBack.cityAdcode === "320100" && JSON.stringify(cityBack.band) === JSON.stringify(cityOriginal.band)
    && cityBack.hash === cityOriginal.hash && cityBack.focusInside, brief(cityBack));
  await cityPage.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch", `${base}/#page=lenses`);
  const mobileInitial = await touch.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    rows: document.querySelectorAll("[data-lens-row]").length, bodyClientHeight: document.getElementById("pedia-body").clientHeight,
    bodyScrollHeight: document.getElementById("pedia-body").scrollHeight }));
  check("390x844 touch catalogue has all 20 rows, vertical scrolling and no unintended horizontal overflow", mobileInitial.width === 390 && mobileInitial.height === 844
    && mobileInitial.rows === 20 && mobileInitial.scrollWidth <= 390 && mobileInitial.bodyScrollHeight > mobileInitial.bodyClientHeight, mobileInitial);
  await captureFinal(touch, jpegNames[2], "mobileCatalogue", ["20 个地图透镜", "经济", "省级 GDP · 2024 修订", "应用到地图"]);
  const bodyBox = await touch.locator("#pedia-body").boundingBox();
  await touchSwipe(touch, [200, Math.min(740, bodyBox.y + bodyBox.height - 40)], [200, Math.max(260, bodyBox.y + 100)]);
  check("real touch swipe scrolls the mobile catalogue", await touch.locator("#pedia-body").evaluate((body) => body.scrollTop > 0));
  const reachability = [];
  for (const lens of production.lenses) {
    await scrollLens(touch, lens.id);
    reachability.push(await touch.locator(`[data-lens-link="${lens.id}"]`).evaluate((link) => {
      const rect = link.getBoundingClientRect(), body = document.getElementById("pedia-body").getBoundingClientRect();
      return { id: link.dataset.lensLink, visible: rect.top >= body.top - 1 && rect.bottom <= Math.min(innerHeight, body.bottom) + 1,
        minTouchHeight: rect.height >= 44, noOverflow: link.scrollWidth <= link.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth };
    }));
  }
  check("all 20 mobile lens operations are reachable, touch-sized and free of horizontal overflow", reachability.every((row) => row.visible && row.minTouchHeight && row.noOverflow), reachability);
  await touch.locator('[data-lens-link="earthquakes"]').tap();
  await touch.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.state.lens?.id === "earthquakes"); await settle(touch);
  check("mobile tap applies the real earthquake lens and legend without overflow", await touch.evaluate(() => window.__app.state.lens?.id === "earthquakes"
    && !document.getElementById("legend").hidden && document.documentElement.scrollWidth <= 390));
  await touch.close();

  check("Back and Forward each passed exactly once with no duplicate history entry", historyResults.length === 2 && historyResults.every((row) => row.pass), historyResults);
  check("all desktop/mobile scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all required local production requests succeed", failedRequests.length === 0, failedRequests);
  check("exactly four distinct asserted UI final frames are gated for JPEG output", captures.size === 4
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 4 && new Set(finalFrames.map((frame) => frame.scenario)).size === 4
    && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent && frame.frameHash.length === 64 && frame.mapDataLength > 10000),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AN", mode: "after", baseline: "b9e35c6dae484e682b8ca353d4d5da6a4151fe44",
    beforeReport: path.join(OUT, "phase5an-before-report.json"), processId: process.pid, browser: browserVersion, base, productionSha256,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, historyResults, pixelEvidence, tooltipEvidence, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5an-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AN report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

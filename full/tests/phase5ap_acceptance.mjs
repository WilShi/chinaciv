import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";
import { buildResourceCatalog, resourceCatalogHref } from "../web/js/ui/pediaResourceCatalog.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ap");
const jpegNames = ["phase5ap-desktop-resources.jpg", "phase5ap-mobile-390-resources.jpg"];
const productionText = await readFile(path.join(ROOT, "web/data/resources.json"), "utf8");
const production = JSON.parse(productionText);
const sources = JSON.parse(await readFile(path.join(ROOT, "web/data/sources.json"), "utf8"));
const model = buildResourceCatalog(production, sources);
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [], historyResults = [], pixelEvidence = {};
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
  if (new URL(url).hash.includes("advisor=energy")) await page.waitForFunction(() => document.querySelectorAll(".adv-explain").length === 7);
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  if (await locationHashIncludes(page, "advisor=energy")) await page.waitForFunction(() => document.querySelectorAll(".adv-explain").length === 7);
  await settle(page);
}
async function locationHashIncludes(page, text) {
  return (await page.evaluate(() => location.hash)).includes(text);
}
async function openPage(context, label, url) {
  const page = await context.newPage(); watch(page, label); await ready(page, url); return page;
}
async function waitEnergy(page) {
  await page.waitForFunction(() => window.__app.advisors?.current === "energy" && document.querySelectorAll(".adv-explain").length === 7);
  await settle(page);
}
async function snapshot(page) {
  return page.evaluate(() => {
    const app = window.__app, overview = app.w.resources?.overview;
    return {
      hash: location.hash, history: history.length,
      pediaOpen: app.pedia.isOpen, pediaPage: app.pedia.page,
      advisor: app.advisors?.current || null,
      stateId: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips,
      lens: app.state.lens?.id || null, band: app.state.band,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale }, rpx: app.cam.scale * app.w.grid.R,
      layers: app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
      filter: app.state.resourceFilter ? { types: [...(app.state.resourceFilter.types || [])].sort(), minValue: app.state.resourceFilter.minValue ?? null } : null,
      showResources: app.state.showResources,
      selectedChips: [...document.querySelectorAll('.adv-chip[aria-checked="true"]')].map((chip) => chip.dataset.key),
      slider: document.querySelector('.adv-slider input[type="range"]')?.value || null,
      advisorText: document.querySelector(".adv-body")?.innerText || "",
      focusInsidePedia: document.querySelector("#pedia .modal-card").contains(document.activeElement),
      focusTag: document.activeElement?.tagName,
      overviewSize: overview?.size ?? null,
      overviewTypes: overview ? [...new Set([...overview.values()].map((item) => item.type))].sort() : [],
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
const brief = (state) => ({ ...state, advisorText: undefined, map: sha(state.map) });
function filterPass(state, type, min) {
  return state.advisor === "energy" && state.showResources && state.selectedChips.join(",") === type
    && state.filter?.types?.join(",") === type && state.filter.minValue === min
    && state.slider === String(min ?? 0) && state.advisorText.includes(type === "mineral_deposit" ? "MRDS" : "WRI");
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleCopy = [...body.querySelectorAll("h2,h3,h4,p,dt,dd,summary,[data-resource-link]")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText);
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash,
      open: app.pedia.isOpen, page: app.pedia.page, bodyScrollTop: body.scrollTop,
      visibleRows: [...body.querySelectorAll("[data-resource-row]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => row.dataset.resourceRow),
      visibleText: visibleCopy.join("\n"), requiredTextPresent: requiredText.every((text) => visibleCopy.join("\n").includes(text)),
      documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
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
async function verifyActivation(context, type, inputHash, keyboard, label) {
  const page = await openPage(context, label, `${base}/${inputHash}`);
  await waitEnergy(page);
  const original = await snapshot(page), originalMap = sha(original.map);
  const link = page.locator(`[data-resource-link="${type}"]`);
  await link.scrollIntoViewIfNeeded();
  if (keyboard) { await link.focus(); await page.keyboard.press("Enter"); }
  else await link.click();
  await page.waitForFunction((id) => !window.__app.pedia.isOpen
    && document.querySelector(`.adv-chip[data-key="${id}"]`)?.getAttribute("aria-checked") === "true", type);
  await settle(page);
  const target = await snapshot(page), targetMap = sha(target.map), min = type === "mineral_deposit" ? null : 500;
  const beforeParams = new URLSearchParams(original.hash.slice(1)), afterParams = new URLSearchParams(target.hash.slice(1));
  const preserved = ["lens", "state", "at", "layers", "band"].every((key) => beforeParams.get(key) === afterParams.get(key));
  check(`${label} ${keyboard ? "keyboard Enter" : "mouse click"} closes Almanac and applies real Advisor/filter/map state`, filterPass(target, type, min)
    && target.history === original.history + 1 && !afterParams.has("page") && afterParams.get("advisor") === "energy"
    && afterParams.get("filter") === (min === null ? type : `${type}@${min}`) && preserved && !target.focusInsidePedia && target.focusTag !== "BODY"
    && targetMap !== originalMap, { original: brief(original), target: brief(target) });
  await page.goBack(); await page.waitForFunction((hash) => location.hash === hash, original.hash); await settle(page);
  const back = await snapshot(page), backPass = back.hash === original.hash && back.history === target.history && back.pediaOpen && back.pediaPage === "resources"
    && back.focusInsidePedia && sha(back.map) === originalMap && filterPass(back, original.selectedChips[0], original.filter?.minValue ?? null);
  historyResults.push({ label, direction: "Back", expected: original.hash, actual: back.hash, pass: backPass });
  check(`${label} Back exactly restores original Almanac, focus, filter and map pixels`, backPass, brief(back));
  await page.goForward(); await page.waitForFunction((hash) => location.hash === hash, target.hash); await settle(page);
  const forward = await snapshot(page), forwardPass = forward.hash === target.hash && forward.history === target.history && !forward.pediaOpen
    && filterPass(forward, type, min) && sha(forward.map) === targetMap;
  historyResults.push({ label, direction: "Forward", expected: target.hash, actual: forward.hash, pass: forwardPass });
  check(`${label} Forward restores target without duplicate history or different map`, forwardPass, brief(forward));
  await page.close();
  return { originalMap, targetMap };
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
  const served = await catalogue.request.get(`${base}/data/resources.json`);
  check("real local HTTP serves byte-identical unmodified production resources.json", served.ok() && await served.text() === productionText, { status: served.status(), productionSha256 });
  await ready(catalogue, `${base}/#page=resources`);
  const entries = await catalogue.locator("[data-resource-row]").evaluateAll((rows) => rows.map((row) => ({
    id: row.dataset.resourceRow, category: row.dataset.category,
    itemCount: Number(row.dataset.itemCount), knownCount: Number(row.dataset.knownCount),
    nullCount: Number(row.dataset.nullCount), zeroCount: Number(row.dataset.zeroCount),
    mappedSum: row.dataset.mappedSum, text: row.innerText,
    href: row.querySelector("[data-resource-link]")?.getAttribute("href"),
    sourceHref: row.querySelector("[data-resource-source]")?.getAttribute("href"),
    sourceTarget: row.querySelector("[data-resource-source]")?.target,
    sourceRel: row.querySelector("[data-resource-source]")?.rel,
  })));
  check("desktop lists seven unique production types exactly once in production order", entries.length === 7
    && new Set(entries.map((row) => row.id)).size === 7 && JSON.stringify(entries.map((row) => row.id)) === JSON.stringify(model.rows.map((row) => row.id)), entries);
  check("every desktop row reconciles live counts, null/zero, unit-aware sum, source and operation to the pure model", entries.every((entry) => {
    const row = model.rows.find((item) => item.id === entry.id);
    return entry.category === row.category && entry.itemCount === row.itemCount && entry.knownCount === row.knownCount
      && entry.nullCount === row.nullCount && entry.zeroCount === row.zeroCount && entry.mappedSum === String(row.mappedSum)
      && entry.text.includes(row.name) && entry.text.includes(row.unit ?? "不适用")
      && (row.unit ? entry.text.includes(`WRI v1.3.0 中国${row.name}记录`) && entry.text.includes("容量与发电量分别阅读") && entry.text.includes("运行状态未经中国官方核验")
        : entry.text.includes("USGS MRDS 中国矿床与地点记录") && entry.text.includes("不代表运营矿山或产量"))
      && entry.text.includes(row.sourceDetails.title) && entry.sourceHref === row.sourceDetails.homepage
      && entry.sourceTarget === "_blank" && entry.sourceRel.split(/\s+/).includes("noopener")
      && entry.href === resourceCatalogHref(row, "#page=resources");
  }), entries);
  check("MRDS is explicitly a null-valued deposit/location catalog, never an operating-mine or production total", entries.find((row) => row.id === "mineral_deposit").text.includes("不代表运营矿山或产量")
    && entries.find((row) => row.id === "mineral_deposit").text.includes("暂无可加总的数值单位")
    && entries.find((row) => row.id === "mineral_deposit").mappedSum === "null"
    && entries.find((row) => row.id === "mineral_deposit").nullCount === entries.find((row) => row.id === "mineral_deposit").itemCount);
  await catalogue.locator('[data-resource-link="coal_plant"]').focus();
  check("resource actions have visible keyboard focus", await catalogue.locator('[data-resource-link="coal_plant"]').evaluate((link) => {
    const style = getComputedStyle(link); return document.activeElement === link && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));
  await catalogue.evaluate(() => {
    window.__phase5apSourceClicks = [];
    document.getElementById("pedia-body").addEventListener("click", (event) => {
      const link = event.target.closest("[data-resource-source]"); if (!link) return;
      event.preventDefault(); window.__phase5apSourceClicks.push(link.getAttribute("href"));
    }, true);
  });
  await catalogue.locator('[data-resource-source="wri_power"]').first().click();
  check("a real WRI source link is keyboard/mouse clickable with its exact production URL", await catalogue.evaluate((url) => window.__phase5apSourceClicks.includes(url), model.rows[0].sourceDetails.homepage));
  await catalogue.locator("#pedia-body").evaluate((body) => { body.scrollTop = 0; });
  await captureFinal(catalogue, jpegNames[0], "desktopCatalogue", ["资源与交通设施", "燃煤电厂", "670", "894,670 MW", "能源顾问"]);
  await catalogue.keyboard.press("Escape"); await settle(catalogue);
  check("closing direct Almanac restores the top-bar invoking fallback and removes only page", await catalogue.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia") && !location.hash.includes("page=")));
  await catalogue.close();

  const canonical = await desktop.newPage(); watch(canonical, "canonical-regressions");
  for (const pageDefinition of PEDIA_PAGES) {
    await ready(canonical, `${base}/#state=710000&page=${pageDefinition.slug}`);
    const current = await canonical.evaluate(() => ({ open: window.__app.pedia.isOpen, page: window.__app.pedia.page,
      stateId: window.__app.data.world.states[window.__app.state.selectedState]?.fips,
      focus: document.querySelector("#pedia .modal-card").contains(document.activeElement),
      states: document.querySelectorAll("[data-state-row]").length, lenses: document.querySelectorAll("[data-lens-row]").length,
      resources: document.querySelectorAll("[data-resource-row]").length }));
    check(`5AJ canonical ${pageDefinition.slug} plus 5AM/5AN catalogs remain intact`, current.open && current.page === pageDefinition.slug
      && current.stateId === "710000" && current.focus
      && (pageDefinition.slug !== "states" || current.states === 34) && (pageDefinition.slug !== "lenses" || current.lenses === 20)
      && (pageDefinition.slug !== "resources" || current.resources === 7), current);
  }
  await canonical.close();

  const direct = await desktop.newPage(); watch(direct, "direct-reload-energy-filters");
  for (const type of ["coal_plant", "gas_plant", "mineral_deposit"]) {
    const min = type === "mineral_deposit" ? null : 500, filter = min === null ? type : `${type}@${min}`;
    const camera = type === "mineral_deposit" ? "3200,2400,1.33" : "1436,2129,-0.02";
    await ready(direct, `${base}/#at=${camera}&advisor=energy&filter=${encodeURIComponent(filter)}`); await waitEnergy(direct);
    const loaded = await snapshot(direct), mapHash = sha(loaded.map);
    check(`${type} direct load restores real Advisor text/chip/MW filter and resource renderer`, filterPass(loaded, type, min)
      && loaded.map.length > 10000 && (loaded.rpx >= 11 || !loaded.overviewSize || loaded.overviewTypes.every((id) => id === type)), brief(loaded));
    const history = loaded.history;
    await reload(direct); await waitEnergy(direct);
    const reloaded = await snapshot(direct);
    check(`${type} Reload preserves exact hash/history/filter within URL camera quantization`, reloaded.hash === loaded.hash && reloaded.history === history
      && filterPass(reloaded, type, min) && Math.abs(reloaded.camera.x - loaded.camera.x) < 1 && Math.abs(reloaded.camera.y - loaded.camera.y) < 1
      && Math.abs(reloaded.camera.scale - loaded.camera.scale) < 0.001 && reloaded.map.length > 10000, { direct: brief(loaded), reloaded: brief(reloaded) });
    const reloadedMap = sha(reloaded.map);
    await reload(direct); await waitEnergy(direct);
    const settledReload = await snapshot(direct);
    check(`${type} a second Reload reproduces identical quantized-camera resource pixels`, settledReload.hash === reloaded.hash
      && filterPass(settledReload, type, min) && sha(settledReload.map) === reloadedMap, { reloaded: brief(reloaded), settledReload: brief(settledReload) });
    pixelEvidence[type] = { direct: mapHash, reloaded: reloadedMap, settledReload: sha(settledReload.map), overviewSize: loaded.overviewSize, overviewTypes: loaded.overviewTypes };
    if (type === "mineral_deposit") {
      await ready(direct, `${base}/#at=${camera}&advisor=energy&filter=none`); await waitEnergy(direct);
      const empty = await snapshot(direct);
      check("zoomed mineral_deposit pixels differ from filter=none at the identical camera", empty.filter?.types?.length === 0
        && empty.camera.x === settledReload.camera.x && empty.camera.y === settledReload.camera.y && empty.camera.scale === settledReload.camera.scale
        && sha(empty.map) !== sha(settledReload.map), { mineral: brief(settledReload), empty: brief(empty) });
      pixelEvidence[type].emptyAtSameCamera = sha(empty.map);
    }
  }
  check("coal, gas and mineral filters produce three distinct real map frames", new Set(Object.values(pixelEvidence).map((row) => row.direct)).size === 3, pixelEvidence);
  await ready(direct, `${base}/#advisor=energy&filter=not-a-type%40500`); await waitEnergy(direct);
  const invalid = await snapshot(direct);
  check("illegal filter falls back to all seven real types at zero MW and canonicalizes away the invalid value", invalid.selectedChips.length === 7
    && invalid.filter === null && invalid.slider === "0" && !new URLSearchParams(invalid.hash.slice(1)).has("filter"), brief(invalid));
  await direct.close();

  const complex = "#lens=gdp&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&band=0.2,0.8&filter=wind%401000&page=resources";
  await verifyActivation(desktop, "coal_plant", complex, false, "coal-mouse-complex");
  await verifyActivation(desktop, "gas_plant", "#at=1436,2129,-0.02&advisor=energy&filter=coal_plant%40500&page=resources", true, "gas-keyboard");
  await verifyActivation(desktop, "mineral_deposit", "#at=1436,2129,-0.02&advisor=energy&filter=gas_plant%40500&page=resources", true, "mineral-keyboard");

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch", `${base}/#page=resources`);
  const mobileInitial = await touch.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    rows: document.querySelectorAll("[data-resource-row]").length, bodyClientHeight: document.getElementById("pedia-body").clientHeight,
    bodyScrollHeight: document.getElementById("pedia-body").scrollHeight }));
  check("390x844 touch catalog has all seven rows, vertical scrolling and no document overflow", mobileInitial.width === 390 && mobileInitial.height === 844
    && mobileInitial.rows === 7 && mobileInitial.scrollWidth <= 390 && mobileInitial.bodyScrollHeight > mobileInitial.bodyClientHeight, mobileInitial);
  await captureFinal(touch, jpegNames[1], "mobileCatalogue", ["资源与交通设施", "燃煤电厂", "670"]);
  const reachability = [];
  for (const row of model.rows) {
    const locator = touch.locator(`[data-resource-link="${row.id}"]`); await locator.scrollIntoViewIfNeeded();
    reachability.push(await locator.evaluate((link) => {
      const rect = link.getBoundingClientRect(), body = document.getElementById("pedia-body").getBoundingClientRect(), item = link.closest("[data-resource-row]");
      const icon = item.querySelector(".resource-catalog-icon").getBoundingClientRect(), title = item.querySelector("h4").getBoundingClientRect();
      const meta = item.querySelector(".resource-catalog-meta").getBoundingClientRect();
      return { id: link.dataset.resourceLink, visible: rect.top >= body.top - 1 && rect.bottom <= Math.min(innerHeight, body.bottom) + 1,
        minTouchHeight: rect.height >= 44, noOverflow: link.scrollWidth <= link.clientWidth + 1 && item.scrollWidth <= item.clientWidth + 1
          && document.documentElement.scrollWidth <= innerWidth,
        noTextOverlap: icon.right <= title.left + 1 && rect.top >= meta.bottom - 1 };
    }));
  }
  check("all seven mobile actions are reachable, touch-sized, unclipped and free of text overlap", reachability.every((row) => row.visible && row.minTouchHeight && row.noOverflow && row.noTextOverlap), reachability);
  await touch.locator('[data-resource-link="coal_plant"]').tap();
  await touch.waitForFunction(() => !window.__app.pedia.isOpen && document.querySelector('.adv-chip[data-key="coal_plant"]')?.getAttribute("aria-checked") === "true");
  await settle(touch);
  check("real mobile tap applies coal Advisor/filter without horizontal overflow", filterPass(await snapshot(touch), "coal_plant", 500)
    && await touch.evaluate(() => document.documentElement.scrollWidth <= 390));
  await touch.close();

  check("all mouse/keyboard Back and Forward checks passed exactly once each", historyResults.length === 6 && historyResults.every((row) => row.pass), historyResults);
  check("all desktop/mobile scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all required local production requests succeed", failedRequests.length === 0, failedRequests);
  check("exactly two distinct asserted UI final frames are gated for JPEG output", captures.size === 2
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2 && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AP", mode: "after", baseline: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13",
    beforeReport: path.join(OUT, "phase5ap-before-report.json"), processId: process.pid, browser: browserVersion, base, productionSha256,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, historyResults, pixelEvidence, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5ap-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AP report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM"); if (failure) process.exitCode = 1;
}

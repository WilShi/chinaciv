import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5af");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5af-desktop-lens-selection.jpg", "phase5af-desktop-advisor-layers.jpg",
  "phase5af-desktop-cityview-section.jpg", "phase5af-mobile-history.jpg",
];
const results = [], captures = new Map(), finalFrames = [], pages = new Set();
const consoleErrors = [], failedRequests = [], pixelEvidence = {};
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
let browser, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

await mkdir(OUT, { recursive: true });
await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
function watch(page, label) {
  pages.add(page);
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function instrument(context) {
  await context.addInitScript(() => {
    window.__phase5afCopies = [];
    window.__phase5afRejections = [];
    addEventListener("unhandledrejection", (event) => window.__phase5afRejections.push(String(event.reason)));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      async writeText(text) { window.__phase5afCopies.push(String(text)); },
    } });
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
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
async function mapFrame(page) {
  return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png")));
}
async function stableMap(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 3; i++) {
    current = await mapFrame(page);
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 3) await page.waitForTimeout(80);
  }
  check("live canvas reaches a stable nonempty frame", stable >= 3 && current?.length === 64, current);
  return current;
}
async function shareLink(page) {
  if (!(await page.locator("#share-pop").isVisible())) await page.locator("#btn-share").click();
  await page.locator('[data-act="copy"]').click();
  await page.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已复制"));
  const copied = await page.evaluate(() => ({ text: window.__phase5afCopies.at(-1), href: location.href }));
  check("Share copies the complete current URL after flushing pending state", copied.text === copied.href && new URL(copied.text).origin === base, copied);
  await page.locator("#btn-share").click();
  return copied.text;
}
async function searchCity(page, query, id, touch = false) {
  const input = page.locator("#search-input");
  if (touch) await input.tap(); else await input.click();
  await input.fill(query);
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await input.press("Enter");
  await page.waitForFunction((cityId) => window.__app.state.selectedCity?.id === cityId && !!document.querySelector(".cv-open"), id);
  await settle(page);
}
async function setLayers(page, desired, touch = false) {
  const wanted = new Set(desired);
  const button = page.locator("#btn-maplayers");
  if (!(await page.locator("#map-layers-pop").isVisible())) {
    if (touch) await button.tap(); else await button.click();
  }
  const rows = page.locator("#map-layers-pop [data-toggle]");
  for (let i = 0; i < await rows.count(); i++) {
    const row = rows.nth(i), on = await row.getAttribute("aria-checked") === "true";
    if (on !== wanted.has(await row.getAttribute("data-toggle"))) {
      if (touch) await row.tap(); else await row.click();
    }
  }
  if (touch) await button.tap(); else await button.click();
  await settle(page);
}
async function openShared(context, label, url) {
  const page = await context.newPage(); watch(page, label); await ready(page, url); return page;
}
async function semantic(page) {
  return page.evaluate(() => {
    const app = window.__app;
    return {
      hash: location.hash, lens: app.state.lens?.id || null, band: app.state.band,
      city: app.state.selectedCity?.id || null, cityAdcode: app.state.selectedCity?.official_city?.adcode || null, state: app.state.selectedState,
      dimmed: app.w.dim ? [...app.w.dim].reduce((sum, value) => sum + value, 0) : 0,
      mode: app.mode, advisor: app.advisors.current, section: document.querySelector(".cv-tabs .on")?.dataset.tab || null,
      layers: app.ui.mapToggles().map((toggle) => ({ id: toggle.id, on: toggle.on })),
      filter: app.state.resourceFilter ? { types: [...(app.state.resourceFilter.types || [])].sort(), min: app.state.resourceFilter.minValue || 0 } : null,
      checked: [...document.querySelectorAll('.adv-chip[aria-checked="true"]')].map((button) => button.dataset.key),
      minimum: document.querySelector('input[aria-label="Minimum power-site capacity in MW"]')?.value || null,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, fitScale: app.cam.fitScale },
    };
  });
}
const sameCamera = (a, b, tolerance = 0.025) => ["x", "y", "scale"].every((key) => Math.abs(a[key] - b[key]) <= tolerance * Math.max(1, Math.abs(b[key])));
function cameraMatchesHash(state) {
  const at = new URLSearchParams(state.hash.replace(/^#/, "")).get("at");
  if (!at) return true;
  const [x, y, z] = at.split(",").map(Number);
  return Math.abs(state.camera.x - x) <= 1.01 && Math.abs(state.camera.y - y) <= 1.01
    && Math.abs(state.camera.scale / state.camera.fitScale - 2 ** z) < 0.025 * 2 ** z;
}
async function frameState(page, kind) {
  return page.evaluate((captureKind) => {
    const app = window.__app, dock = document.querySelector(".app-dock-right:not([hidden]), .app-dock-left:not([hidden])");
    const rect = dock?.getBoundingClientRect();
    const landcover = document.querySelector("[data-city-landcover]");
    return {
      kind: captureKind, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      hash: location.hash, lens: app.state.lens?.id || null, band: app.state.band,
      city: app.state.selectedCity?.id || null, mode: app.mode, advisor: app.advisors.current,
      section: document.querySelector(".cv-tabs .on")?.dataset.tab || null,
      layers: app.ui.mapToggles().map((toggle) => ({ id: toggle.id, on: toggle.on })),
      filter: app.state.resourceFilter ? { types: [...(app.state.resourceFilter.types || [])].sort(), min: app.state.resourceFilter.minValue || 0 } : null,
      checked: [...document.querySelectorAll('.adv-chip[aria-checked="true"]')].map((button) => button.dataset.key),
      minimum: document.querySelector('input[aria-label="Minimum power-site capacity in MW"]')?.value || null,
      landcover: landcover ? { id: landcover.dataset.cityLandcover, cell: landcover.dataset.cell, valid: landcover.dataset.validSamples } : null,
      dock: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, kind);
}
async function captureFinal(page, name, kind) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, kind));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page, kind);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, kind);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}
async function waitHash(page, hash) {
  try {
    await page.waitForFunction((expected) => location.hash === expected, hash, { timeout: 15000 });
  } catch (error) {
    const actual = await page.evaluate(() => ({ hash: location.hash, length: history.length, appHash: window.__app?.url ? "ready" : "missing" }));
    throw new Error(`hash navigation timeout: expected ${hash}, actual ${JSON.stringify(actual)}`, { cause: error });
  }
}
async function touchOpenCity(page, section) {
  await page.locator(".cv-open").tap();
  await page.waitForFunction(() => window.__app.mode === "city");
  await settle(page);
  if (section) {
    await page.locator(`.cv-tabs [data-tab="${section}"]`).tap();
    await page.waitForFunction((id) => document.querySelector(".cv-tabs .on")?.dataset.tab === id, section);
    await page.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 15000 });
    await settle(page);
  }
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await instrument(desktop);
  const page = await desktop.newPage(); watch(page, "desktop-source"); await ready(page);
  check("protected production identities and South China Sea inventory remain intact", await page.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((row) => row.id === "100000_JD") && app.w.grid.size === 14640;
  }));
  const terrainMap = await stableMap(page);
  const terrainLink = await shareLink(page);
  const terrainPage = await openShared(desktop, "desktop-terrain", terrainLink);
  let state = await semantic(terrainPage);
  check("UI-generated Terrain link reopens the neutral map without lens or selection", state.lens === null && state.city === null && state.state === null
    && state.hash === "" && (await stableMap(terrainPage)).length === 64, state);
  await terrainPage.close();
  await page.locator('#lens-quick [data-id="gdp"]').click(); await settle(page);
  const gdpMap = await stableMap(page);
  pixelEvidence.lens = { terrain: terrainMap, gdp: gdpMap };
  check("real Terrain to GDP UI action changes canvas pixels and pushes lens state", terrainMap !== gdpMap
    && (await semantic(page)).lens === "gdp", pixelEvidence.lens);
  await page.locator("#search-input").fill("江苏");
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await page.locator("#search-input").press("Enter");
  await page.waitForFunction(() => window.__app.state.selectedState != null && window.__app.data.world.states[window.__app.state.selectedState]?.fips === "320000");
  await settle(page);
  const provinceLink = await shareLink(page);
  const provincePage = await openShared(desktop, "desktop-province", provinceLink);
  state = await semantic(provincePage);
  check("new-page province link restores Jiangsu adcode 320000 without a city substitution", provinceLink.includes("state=320000") && state.state != null
    && await provincePage.evaluate(() => window.__app.data.world.states[window.__app.state.selectedState]?.fips === "320000")
    && state.city === null && state.lens === "gdp" && cameraMatchesHash(state) && (await stableMap(provincePage)).length === 64, state);
  await provincePage.close();
  await searchCity(page, "南京", NANJING);
  const lensSelectionLink = await shareLink(page);
  check("UI-generated GDP/Nanjing link uses the stable Natural Earth ID", lensSelectionLink.includes("lens=gdp") && lensSelectionLink.includes(`city=${NANJING}`), lensSelectionLink);
  const lensPage = await openShared(desktop, "desktop-lens-selection", lensSelectionLink);
  state = await semantic(lensPage);
  const sharedLensMap = await stableMap(lensPage);
  check("new-page GDP/Nanjing deep link restores lens, selection, official adcode, camera and canvas", state.lens === "gdp" && state.city === NANJING
    && state.cityAdcode === "320100" && sharedLensMap.length === 64 && sharedLensMap !== terrainMap && cameraMatchesHash(state), { state, terrainMap, sharedMap: sharedLensMap });
  check("deep-linked selection did not become Ningbo and URL camera matches the real camera", state.city !== NINGBO && cameraMatchesHash(state), state);
  await captureFinal(lensPage, jpegNames[0], "desktop-lens-selection");

  await page.locator("#btn-lenses").click();
  await page.locator('#lens-picker [data-id="relief"]').click();
  await page.locator('.lg-cat[data-k="2"]').click(); await settle(page);
  const bandBefore = await semantic(page), bandMap = await stableMap(page);
  const bandLink = await shareLink(page);
  check("real Relief category action serializes its exact open/category band", bandLink.includes("lens=relief") && decodeURIComponent(bandLink).includes("band=0.5,0.8333333333333333"), bandLink);
  const bandPage = await openShared(desktop, "desktop-band", bandLink);
  state = await semantic(bandPage);
  const sharedBandMap = await stableMap(bandPage);
  check("new-page band deep link restores category UI, dim data and nonblank map pixels", state.lens === "relief" && state.band?.[0] === 0.5
    && Math.abs(state.band?.[1] - 5 / 6) < 1e-12 && state.dimmed > 0 && await bandPage.locator('.lg-cat[data-k="2"]').getAttribute("aria-pressed") === "true"
    && sharedBandMap.length === 64 && sharedBandMap !== terrainMap, state);
  pixelEvidence.band = { filtered: bandMap, unfiltered: gdpMap };
  await bandPage.close();

  await setLayers(page, ["roads", "rail"]);
  const layersLink = await shareLink(page), combinationMap = await stableMap(page);
  const layersPage = await openShared(desktop, "desktop-layers", layersLink);
  state = await semantic(layersPage);
  check("new-page map-layer combination restores exactly roads+rail", state.layers.filter((layer) => layer.on).map((layer) => layer.id).join(",") === "roads,rail"
    && decodeURIComponent(layersLink).includes("layers=roads,rail") && cameraMatchesHash(state), state);
  await setLayers(page, []);
  const noneLink = await shareLink(page), noneMap = await stableMap(page);
  const nonePage = await openShared(desktop, "desktop-layers-none", noneLink);
  state = await semantic(nonePage);
  check("layers=none reopens every existing toggle off with nonblank distinct canvas pixels", noneLink.includes("layers=none")
    && state.layers.every((layer) => !layer.on) && await stableMap(nonePage) !== combinationMap && noneMap.length === 64, state);
  pixelEvidence.layers = { combination: combinationMap, none: noneMap };
  await layersPage.close(); await nonePage.close();

  await setLayers(page, ["roads", "rail"]);
  await page.locator("#btn-advisors").click();
  await page.locator('.adv-tabs [data-adv="energy"]').click();
  await page.waitForSelector('.adv-chip[data-key="wind"]');
  await page.locator('[data-g="none"]').click();
  await page.locator('.adv-chip[data-key="wind"]').click();
  await page.locator('input[aria-label="Minimum power-site capacity in MW"]').fill("1000");
  await page.locator('input[aria-label="Minimum power-site capacity in MW"]').dispatchEvent("input");
  await settle(page);
  const advisorLink = await shareLink(page), advisorCamera = (await semantic(page)).camera;
  const advisorPage = await openShared(desktop, "desktop-advisor", advisorLink);
  await advisorPage.waitForSelector('.adv-chip[data-key="wind"]');
  await advisorPage.waitForFunction(() => window.__app.state.resourceFilter?.minValue === 1000);
  await settle(advisorPage);
  state = await semantic(advisorPage);
  check("Advisor deep link restores Energy, wind-only >=1000 MW controls and filter data state", state.mode === "advisor" && state.advisor === "energy"
    && state.checked.join(",") === "wind" && state.minimum === "1000" && state.filter?.types.join(",") === "wind" && state.filter.min === 1000, state);
  check("Advisor explicit camera precedence survives dock layout without national reframing", sameCamera(state.camera, advisorCamera) && cameraMatchesHash(state), { before: advisorCamera, after: state.camera });
  check("Advisor link retains roads+rail and has real nonblank map pixels", state.layers.filter((layer) => layer.on).map((layer) => layer.id).join(",") === "roads,rail"
    && (await stableMap(advisorPage)).length === 64, state.layers);
  await captureFinal(advisorPage, jpegNames[1], "desktop-advisor-layers");

  const advisorIds = ["energy", "economy", "people", "prosperity", "knowledge", "land", "military", "commerce", "culture", "explorer"];
  const catalogPage = await desktop.newPage(); watch(catalogPage, "desktop-advisor-catalog"); await ready(catalogPage);
  await catalogPage.locator("#btn-advisors").click();
  for (const id of advisorIds) {
    await catalogPage.locator(`.adv-tabs [data-adv="${id}"]`).click();
    await catalogPage.waitForFunction((advisor) => window.__app.advisors.current === advisor
      && document.querySelector(`.adv-tabs [data-adv="${advisor}"]`)?.getAttribute("aria-selected") === "true"
      && !document.querySelector(".adv-loading"), id, { timeout: 20000 });
    await settle(catalogPage);
    const link = await shareLink(catalogPage);
    const reopened = await openShared(desktop, `desktop-advisor-${id}`, link);
    await reopened.waitForFunction((advisor) => window.__app.advisors.current === advisor
      && document.querySelector(`.adv-tabs [data-adv="${advisor}"]`)?.getAttribute("aria-selected") === "true"
      && !document.querySelector(".adv-loading"), id, { timeout: 20000 });
    await settle(reopened);
    state = await semantic(reopened);
    check(`visible Advisor ${id} reopens its own UI, URL, data scope and camera`, state.mode === "advisor" && state.advisor === id
      && new URLSearchParams(state.hash.replace(/^#/, "")).get("advisor") === id && cameraMatchesHash(state)
      && (await stableMap(reopened)).length === 64, state);
    await reopened.close();
  }
  await catalogPage.close();

  await page.locator(".adv-close").click(); await settle(page);
  if (!(await page.locator(".cv-open").count())) await searchCity(page, "南京", NANJING);
  await page.locator(".cv-open").click();
  await page.waitForFunction(() => window.__app.mode === "city");
  await page.locator('.cv-tabs [data-tab="landcover"]').click();
  await page.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 15000 });
  await settle(page);
  const cityLink = await shareLink(page);
  const cityPage = await openShared(desktop, "desktop-cityview", cityLink);
  await cityPage.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 15000 });
  await settle(cityPage);
  state = await semantic(cityPage);
  const cityMap = await stableMap(cityPage);
  check("City View explicit-section link restores Nanjing, Landcover, lifecycle data and camera", state.mode === "city" && state.city === NANJING
    && state.section === "landcover" && cityLink.includes("view=city") && cityLink.includes("section=landcover") && cameraMatchesHash(state)
    && await cityPage.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-cell") === "8635" && cityMap.length === 64, state);
  await captureFinal(cityPage, jpegNames[2], "desktop-cityview-section");

  const historyPage = await desktop.newPage(); watch(historyPage, "desktop-history"); await ready(historyPage);
  const checkpoints = [];
  const checkpoint = async (name) => {
    await settle(historyPage);
    if ((await semantic(historyPage)).advisor === "energy") await historyPage.waitForSelector('.adv-chip[data-key="wind"]');
    const current = await semantic(historyPage);
    checkpoints.push({ name, ...current });
  };
  await checkpoint("terrain-home");
  await historyPage.locator('#lens-quick [data-id="gdp"]').click(); await checkpoint("gdp");
  await searchCity(historyPage, "南京", NANJING); await checkpoint("quick-city");
  await historyPage.locator(".cv-open").click(); await historyPage.waitForFunction(() => window.__app.mode === "city"); await checkpoint("city-view");
  await historyPage.locator('.cv-tabs [data-tab="economy"]').click(); await historyPage.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "economy"); await checkpoint("city-economy");
  await historyPage.locator(".cv-close").click(); await historyPage.waitForFunction(() => window.__app.mode !== "city"); await checkpoint("quick-again");
  await historyPage.locator("#btn-advisors").click(); await historyPage.waitForFunction(() => window.__app.mode === "advisor"); await checkpoint("council");
  await historyPage.locator('.adv-tabs [data-adv="energy"]').click(); await historyPage.waitForSelector('.adv-chip[data-key="wind"]'); await checkpoint("energy");
  await setLayers(historyPage, []); await checkpoint("energy-layers-none");
  const historyLength = await historyPage.evaluate(() => history.length);
  const mapBox = await historyPage.locator("#map").boundingBox();
  await historyPage.mouse.move(mapBox.x + mapBox.width * 0.65, mapBox.y + mapBox.height * 0.45);
  await historyPage.mouse.down(); await historyPage.mouse.move(mapBox.x + mapBox.width * 0.72, mapBox.y + mapBox.height * 0.5, { steps: 6 }); await historyPage.mouse.up();
  await historyPage.mouse.wheel(0, -240); await settle(historyPage);
  check("camera drag/wheel replaces the current entry without history flooding", await historyPage.evaluate(() => history.length) === historyLength
    && cameraMatchesHash(await semantic(historyPage)), { historyLength, after: await historyPage.evaluate(() => history.length) });
  checkpoints[checkpoints.length - 1] = { name: checkpoints.at(-1).name, ...(await semantic(historyPage)) };
  const withoutCamera = ({ camera, name, ...rest }) => rest;
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    const expected = checkpoints[i];
    await historyPage.goBack();
    for (let layerSteps = 0; expected.name === "energy" && layerSteps < 7; layerSteps++) {
      await settle(historyPage);
      if ((await semantic(historyPage)).hash === expected.hash) break;
      const intermediate = await semantic(historyPage);
      if (intermediate.advisor !== "energy") throw new Error(`unexpected non-layer history entry: ${JSON.stringify(intermediate)}`);
      await historyPage.goBack();
    }
    await waitHash(historyPage, expected.hash);
    await settle(historyPage);
    if (expected.advisor === "energy") await historyPage.waitForSelector('.adv-chip[data-key="wind"]');
    if (expected.section) await historyPage.waitForFunction((section) => document.querySelector(".cv-tabs .on")?.dataset.tab === section, expected.section);
    state = await semantic(historyPage);
    check(`Back restores ${expected.name} URL and UI exactly once`, JSON.stringify(withoutCamera(state)) === JSON.stringify(withoutCamera(expected)) && cameraMatchesHash(state), { expected, actual: state });
  }
  for (let i = 1; i < checkpoints.length; i++) {
    const expected = checkpoints[i];
    await historyPage.goForward();
    for (let layerSteps = 0; expected.name === "energy-layers-none" && layerSteps < 7; layerSteps++) {
      await settle(historyPage);
      if ((await semantic(historyPage)).hash === expected.hash) break;
      const intermediate = await semantic(historyPage);
      if (intermediate.advisor !== "energy") throw new Error(`unexpected non-layer forward entry: ${JSON.stringify(intermediate)}`);
      await historyPage.goForward();
    }
    await waitHash(historyPage, expected.hash);
    await settle(historyPage);
    if (expected.advisor === "energy") await historyPage.waitForSelector('.adv-chip[data-key="wind"]');
    if (expected.section) await historyPage.waitForFunction((section) => document.querySelector(".cv-tabs .on")?.dataset.tab === section, expected.section);
    state = await semantic(historyPage);
    check(`Forward restores ${expected.name} URL and UI exactly once`, JSON.stringify(withoutCamera(state)) === JSON.stringify(withoutCamera(expected)) && cameraMatchesHash(state), { expected, actual: state });
  }
  await historyPage.close();

  const racePage = await desktop.newPage(); watch(racePage, "desktop-async-race"); await ready(racePage);
  let releaseEnergy, requestSeen;
  const energyGate = new Promise((resolve) => { releaseEnergy = resolve; });
  const energyRequest = new Promise((resolve) => { requestSeen = resolve; });
  await racePage.route("**/js/ext/advisors/views/energy.js", async (route) => { requestSeen(); await energyGate; await route.continue(); });
  await racePage.locator("#btn-advisors").click();
  await racePage.locator('.adv-tabs [data-adv="energy"]').click();
  await energyRequest;
  await racePage.locator('.adv-tabs [data-adv="economy"]').click();
  releaseEnergy();
  await racePage.waitForFunction(() => window.__app.advisors.current === "economy" && document.querySelector('.adv-tabs [data-adv="economy"]')?.getAttribute("aria-selected") === "true");
  await racePage.waitForSelector("[data-socio-metric]"); await settle(racePage);
  state = await semantic(racePage);
  check("delayed stale Advisor response cannot overwrite newer navigation or resurrect its filter", state.advisor === "economy" && state.mode === "advisor"
    && state.filter === null && !state.hash.includes("advisor=energy") && !state.hash.includes("filter=") && await racePage.locator(".adv-chip").count() === 0, state);
  await racePage.close();

  const flightPage = await desktop.newPage(); watch(flightPage, "desktop-flight"); await ready(flightPage);
  await flightPage.locator("#search-input").fill("宁波");
  await flightPage.waitForFunction(() => window.__app.search.adminState !== "loading");
  await flightPage.evaluate((id) => {
    window.__app.on("select", (selection) => {
      if (selection?.kind !== "city" || selection.city.id !== id || !window.__app.cam.flight) return;
      const flight = window.__app.cam.flight;
      const target = { x: flight.x1, y: flight.y1, scale: flight.s1 };
      window.__app.hash.flush();
      sessionStorage.setItem("__phase5afFlight", JSON.stringify({ target, flying: !!window.__app.cam.flight, hash: location.hash }));
      queueMicrotask(() => location.reload());
    });
  }, NINGBO);
  const flightNavigation = flightPage.waitForNavigation({ waitUntil: "networkidle" });
  await flightPage.locator("#search-input").press("Enter");
  await flightNavigation;
  await flightPage.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(flightPage);
  const flightEvidence = await flightPage.evaluate(() => JSON.parse(sessionStorage.getItem("__phase5afFlight")));
  const flightTarget = flightEvidence.target;
  check("flight destination is flushed and reloaded before the next animation frame", flightEvidence.flying
    && flightEvidence.hash.includes(`city=${NINGBO}`) && flightEvidence.hash.includes("at="), flightEvidence);
  state = await semantic(flightPage);
  check("reload during a real selection flight lands on the same Ningbo destination", state.city === NINGBO && sameCamera(state.camera, flightTarget) && cameraMatchesHash(state), { target: flightTarget, actual: state.camera });
  const afterFlight = state.camera;
  await reload(flightPage);
  state = await semantic(flightPage);
  check("reload after flight retains the same settled target and stable identity", state.city === NINGBO && sameCamera(state.camera, afterFlight), state);
  await flightPage.close();

  const relativePage = await openShared(desktop, "desktop-relative-camera", `${base}/#at=4094,2633,1.5`);
  state = await semantic(relativePage);
  check("desktop at zoom is relative to home fit and keeps its real world centre", Math.abs(state.camera.x - 4094) <= 1 && Math.abs(state.camera.y - 2633) <= 1
    && Math.abs(state.camera.scale / state.camera.fitScale - 2 ** 1.5) < 0.01, state.camera);
  await relativePage.close();
  const invalidPage = await openShared(desktop, "desktop-invalid", `${base}/#lens=unknown&city=unknown&state=999999&at=1,,2`);
  state = await semantic(invalidPage);
  check("unknown IDs and blank at components safely reopen terrain without a fake selection", state.lens === null && state.city === null && state.state === null && state.hash === "", state);
  await invalidPage.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await instrument(mobile);
  const mobilePage = await mobile.newPage(); watch(mobilePage, "mobile-history"); await ready(mobilePage);
  await mobilePage.locator('#lens-quick [data-id="gdp"]').tap(); await settle(mobilePage);
  await searchCity(mobilePage, "南京", NANJING, true);
  await touchOpenCity(mobilePage, "landcover");
  const mobileSection = await semantic(mobilePage);
  await mobilePage.goBack(); await mobilePage.waitForFunction(() => window.__app.mode === "city" && !location.hash.includes("section=")); await settle(mobilePage);
  state = await semantic(mobilePage);
  check("390px touch Back removes explicit section but remains in Nanjing City View", state.mode === "city" && state.city === NANJING && state.section === "citizens", state);
  await mobilePage.goBack(); await mobilePage.waitForFunction(() => window.__app.mode !== "city"); await settle(mobilePage);
  state = await semantic(mobilePage);
  check("mobile Back returns to the existing quick city panel", state.mode === null && state.city === NANJING && await mobilePage.locator(".cv-open").count() === 1, state);
  await mobilePage.goForward(); await mobilePage.waitForFunction(() => window.__app.mode === "city"); await settle(mobilePage);
  await mobilePage.goForward(); await mobilePage.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "landcover");
  await mobilePage.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 15000 }); await settle(mobilePage);
  state = await semantic(mobilePage);
  check("mobile Forward restores the explicit Landcover section, URL, data and camera", state.hash === mobileSection.hash && state.mode === "city" && state.city === NANJING
    && state.section === "landcover" && cameraMatchesHash(state) && state.city !== NINGBO, { expected: mobileSection, actual: state });
  check("390x844 final history state has no horizontal page overflow", await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await mobilePage.evaluate(() => document.documentElement.scrollWidth));
  await captureFinal(mobilePage, jpegNames[3], "mobile-history");

  const mobileNone = await openShared(mobile, "mobile-layers-none", `${base}/#layers=none`);
  state = await semantic(mobileNone);
  check("390px touch opens the all-off deep link with every switch off", state.layers.every((layer) => !layer.on) && state.hash.includes("layers=none"), state.layers);
  await mobileNone.locator("#btn-maplayers").tap();
  check("real mobile Map menu exposes all-off aria state", await mobileNone.locator('#map-layers-pop [aria-checked="true"]').count() === 0
    && await mobileNone.locator("#map-layers-pop [data-toggle]").count() === 7);
  await mobileNone.locator("#btn-maplayers").tap();
  const relativeMobile = await openShared(mobile, "mobile-relative-camera", `${base}/#at=4094,2633,1.5`);
  state = await semantic(relativeMobile);
  check("390px at zoom uses the same relative fit-scale semantics as desktop", Math.abs(state.camera.x - 4094) <= 1 && Math.abs(state.camera.y - 2633) <= 1
    && Math.abs(state.camera.scale / state.camera.fitScale - 2 ** 1.5) < 0.01, state.camera);

  const rejectionEvidence = [];
  for (const openPage of pages) {
    if (openPage.isClosed()) continue;
    const values = await openPage.evaluate(() => window.__phase5afRejections || []);
    if (values.length) rejectionEvidence.push({ url: openPage.url(), values });
  }
  check("all desktop and touch scenarios have zero unexpected console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all required production requests succeed", failedRequests.length === 0, failedRequests);
  check("no unhandled promise rejection survives async navigation", rejectionEvidence.length === 0, rejectionEvidence);
  check("exactly four distinct gated final frames are ready", captures.size === 4 && new Set(finalFrames.map((frame) => frame.uiHash)).size === 4
    && new Set(finalFrames.map((frame) => frame.frameHash)).size === 4, finalFrames.map((frame) => ({ file: frame.file, uiHash: frame.uiHash, frameHash: frame.frameHash })));

  for (const name of jpegNames) await writeFile(path.join(OUT, name), captures.get(name));
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const jpeg = [];
  if (jpegWrittenOnlyAfterAllAssertionsPassed) {
    for (const name of jpegNames) {
      const body = captures.get(name);
      jpeg.push({ file: name, bytes: body.length, sha256: sha(body), quality: 90 });
    }
  }
  const report = {
    phase: "Phase 5AF", browser: browser?.version() || null,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, pixelEvidence, finalFrames, jpeg,
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await writeFile(path.join(OUT, "phase5af-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  await browser?.close();
  server.kill();
  if (failure) process.exitCode = 1;
}

import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LABEL = process.env.CHINACIV_PHASE5AT_LABEL || "after";
const BEFORE = LABEL === "before";
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5at");
const REPORT = path.join(OUT, BEFORE ? "phase5at-before-browser-report.json" : "phase5at-browser-report.json");
const NANJING = "ne-1159151385";
const BASELINE = "d41b9ca0dc0546d40f37f02540b4b7840d554ce6";
const PRISTINE = BEFORE && process.env.CHINACIV_PHASE5AT_PRISTINE === "1";
const pristineSource = PRISTINE ? Object.fromEntries(["main.js", "render/art/sprites.js"].map((name) => [name,
  execFileSync("git", ["show", `${BASELINE}:full/web/js/${name}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 })])) : null;
const results = [], scenarios = [], consoleErrors = [], failedRequests = [];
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
let browser, failure = null, browserVersion = null, productionBefore = null;

function distribution(values) {
  if (!values.length) return { count: 0, min: 0, median: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  return { count: values.length, min: sorted[0], median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1) };
}
function numericAudit(value, path = "root", bad = []) {
  if (typeof value === "number" && !Number.isFinite(value)) bad.push(path);
  else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) numericAudit(child, `${path}.${key}`, bad);
  return bad;
}
function counterDelta(after, before) {
  const out = {};
  for (const [key, value] of Object.entries(after)) {
    if (typeof value === "number") out[key] = value - (before[key] || 0);
    else if (value && typeof value === "object") out[key] = counterDelta(value, before[key] || {});
  }
  return out;
}
async function productionHashes() {
  const dir = path.join(ROOT, "web", "data"), out = {};
  for (const name of (await readdir(dir)).filter((name) => name.endsWith(".json")).sort()) {
    out[`web/data/${name}`] = sha(await readFile(path.join(dir, name)));
  }
  return out;
}
async function instrument(context) {
  if (pristineSource) {
    for (const [name, body] of Object.entries(pristineSource)) {
      await context.route(`**/js/${name}`, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body }));
    }
  }
  await context.addInitScript(() => {
    const probe = window.__phase5atProbe = {
      raf: { requested: 0, fired: 0, cancelled: 0, pending: 0 },
      idle: { requested: 0, fired: 0, cancelled: 0, pending: 0 },
      intervals: { created: 0, fired: 0, cleared: 0, active: 0 },
      visibilityChanges: 0,
    };
    const raf = window.requestAnimationFrame.bind(window), cancelRaf = window.cancelAnimationFrame.bind(window);
    const rafPending = new Set();
    window.requestAnimationFrame = (callback) => {
      probe.raf.requested++;
      let id;
      id = raf((now) => {
        if (rafPending.delete(id)) probe.raf.pending--;
        probe.raf.fired++;
        callback(now);
      });
      rafPending.add(id); probe.raf.pending++;
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (rafPending.delete(id)) { probe.raf.pending--; probe.raf.cancelled++; }
      return cancelRaf(id);
    };
    const idle = window.requestIdleCallback?.bind(window), cancelIdle = window.cancelIdleCallback?.bind(window);
    if (idle) {
      const idlePending = new Set();
      window.requestIdleCallback = (callback, options) => {
        probe.idle.requested++;
        let id;
        id = idle((deadline) => {
          if (idlePending.delete(id)) probe.idle.pending--;
          probe.idle.fired++;
          callback(deadline);
        }, options);
        idlePending.add(id); probe.idle.pending++;
        return id;
      };
      window.cancelIdleCallback = (id) => {
        if (idlePending.delete(id)) { probe.idle.pending--; probe.idle.cancelled++; }
        return cancelIdle(id);
      };
    }
    const interval = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
    const active = new Set();
    window.setInterval = (callback, ms, ...args) => {
      probe.intervals.created++;
      const id = interval((...callbackArgs) => { probe.intervals.fired++; callback(...callbackArgs); }, ms, ...args);
      active.add(id); probe.intervals.active = active.size;
      return id;
    };
    window.clearInterval = (id) => {
      if (active.delete(id)) { probe.intervals.cleared++; probe.intervals.active = active.size; }
      return clear(id);
    };
    document.addEventListener("visibilitychange", () => probe.visibilityChanges++);
    window.__phase5atHidden = false;
    window.__phase5atSetHidden = (hidden) => {
      window.__phase5atHidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__phase5atHidden });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => window.__phase5atHidden ? "hidden" : "visible" });
  });
}
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page, ms = 140) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { polling: 50, timeout: 20000 });
  await page.waitForTimeout(ms);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { polling: 50, timeout: 20000 });
  await settle(page, 500);
}
async function mark(page) {
  return page.evaluate(() => structuredClone(window.__phase5atProbe));
}
async function pixels(page) {
  const data = await page.evaluate(() => ({
    map: document.getElementById("map").toDataURL("image/png"),
    minimap: document.getElementById("minimap").toDataURL("image/png"),
  }));
  return { mapSha256: sha(data.map), minimapSha256: sha(data.minimap) };
}
async function state(page) {
  const data = await page.evaluate(async () => {
    const app = window.__app;
    const { spriteStats } = await import("./js/render/art/sprites.js");
    return {
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, moving: app.cam.moving },
      lens: app.state.lens?.id || null, band: app.state.band?.map(String) || null, mode: app.mode,
      selectedCity: app.state.selectedCity?.id || null, selectedState: app.state.selectedState,
      dpr: devicePixelRatio, hidden: document.hidden, cacheSignature: app.cacheSignature(),
      legacyStats: app.stats(), debug: app.performanceSnapshot?.() || null, sprites: spriteStats(),
      probe: structuredClone(window.__phase5atProbe),
      intervalsActive: window.__phase5atProbe.intervals.active,
    };
  });
  check(`${data.debug ? "debug" : "baseline"} numeric diagnostics stay finite`, numericAudit(data).length === 0, numericAudit(data));
  return data;
}
async function measure(page, name, action) {
  await page.evaluate(() => { for (const list of Object.values(window.__app.perf)) list.length = 0; });
  const before = await mark(page);
  await action();
  await settle(page);
  const sample = await state(page);
  const perf = await page.evaluate(() => structuredClone(window.__app.perf));
  const timings = Object.fromEntries(Object.entries(perf).map(([key, values]) => [key, distribution(values)]));
  for (const [kind, dist] of Object.entries(timings)) check(`${name} ${kind} timing samples are finite`, numericAudit(dist).length === 0, dist);
  const result = { name, samples: Object.fromEntries(Object.entries(perf).map(([key, values]) => [key, values.length])), timings,
    counters: counterDelta(sample.probe, before), state: sample };
  scenarios.push(result);
  return result;
}
async function assertIdle(page, name, delay = 650) {
  const before = await mark(page);
  const beforePixels = await pixels(page);
  await page.waitForTimeout(delay);
  const after = await mark(page), afterPixels = await pixels(page);
  const delta = counterDelta(after, before);
  check(`${name} has no continuing RAF or pixel animation after settling`, delta.raf.requested === 0 && delta.raf.fired === 0
    && beforePixels.mapSha256 === afterPixels.mapSha256 && beforePixels.minimapSha256 === afterPixels.minimapSha256,
  { delta, beforePixels, afterPixels });
  scenarios.push({ name: `${name} idle`, durationMs: delay, counters: delta, beforePixels, afterPixels });
}
async function setHidden(page, hidden) {
  await page.evaluate((value) => window.__phase5atSetHidden(value), hidden);
  await page.waitForTimeout(80);
}
async function selectNanjing(page) {
  await page.locator("#search-input").fill("南京");
  await page.waitForFunction(() => window.__app.search.adminState !== "loading", null, { polling: 50 });
  await page.locator("#search-input").press("Enter");
  await page.waitForFunction((id) => window.__app.state.selectedCity?.id === id && !!document.querySelector(".cv-open"), NANJING, { polling: 50 });
  await settle(page);
}
async function selectLens(page, id) {
  await page.evaluate((lens) => window.__app.setLens(lens), id);
  await settle(page);
}
async function toggleLayer(page) {
  const id = await page.evaluate(() => window.__app.ui.mapToggles()[0]?.id);
  check("production map exposes a real toggle for cache diagnostics", Boolean(id), id);
  await page.locator("#btn-maplayers").click();
  await page.locator(`#map-layers-pop [data-toggle="${id}"]`).click();
  await page.locator("#btn-maplayers").click();
  await settle(page);
  return id;
}
async function mobilePan(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 170, y: 390, id: 1 }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 170 + i * 8, y: 390 + i * 3, id: 1 }] });
    await page.waitForTimeout(18);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function runLinker(page, reduced) {
  await page.evaluate(async (id) => {
    const { createLinker } = await import("./js/ext/advisors/core/link.js");
    const link = createLinker(window.__app);
    window.__phase5atLinker = link;
    link.hover({ cities: [id], label: "Nanjing" });
  }, NANJING);
  await page.waitForTimeout(100);
  const first = await pixels(page);
  if (reduced) {
    await assertIdle(page, "reduced-motion advisor beacon");
  } else {
    await page.waitForTimeout(4200);
    await assertIdle(page, "bounded advisor beacon");
  }
  await page.evaluate(() => { window.__phase5atLinker.clear(); delete window.__phase5atLinker; });
  await settle(page);
  return first;
}

try {
  await mkdir(OUT, { recursive: true });
  productionBefore = await productionHashes();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await instrument(desktop);
  const page = await desktop.newPage(); watch(page, "desktop"); await ready(page);
  check("real China production geometry is loaded", await page.evaluate(() => window.__app.w.grid.size === 14640
    && window.__app.data.world.geography.length > 0 && window.__app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"));
  const national = await measure(page, "national settled DPR1 reduced motion", async () => {});
  await assertIdle(page, "national map");
  const nationalPixels = await pixels(page);

  const nationalPan = await measure(page, "national short pan blit", async () => {
    await page.mouse.move(690, 420); await page.mouse.down();
    await page.mouse.move(820, 470, { steps: 12 }); await page.mouse.up();
  });
  const panPixels = await pixels(page);
  check("short national pan changes pixels without rebuilding the static cache", nationalPan.samples.static === 0
    && nationalPan.samples.frame > 0 && nationalPan.state.cacheSignature === national.state.cacheSignature
    && panPixels.mapSha256 !== nationalPixels.mapSha256 && panPixels.minimapSha256 !== nationalPixels.minimapSha256,
  { samples: nationalPan.samples, before: nationalPixels, after: panPixels });
  await assertIdle(page, "panned national map");

  const wheelBefore = await pixels(page);
  const rapidWheel = await measure(page, "rapid wheel zoom", async () => {
    await page.mouse.move(720, 450);
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, i % 3 === 2 ? 80 : -120); await page.waitForTimeout(28); }
  });
  check("rapid wheel performs real camera movement and settles", rapidWheel.samples.frame > 1 && rapidWheel.samples.static >= 1
    && !rapidWheel.state.camera.moving && (await pixels(page)).mapSha256 !== wheelBefore.mapSha256, rapidWheel.samples);
  await assertIdle(page, "rapid-wheel map");

  await selectNanjing(page);
  const denseBefore = await pixels(page);
  const dense = await measure(page, "Nanjing dense-city zoom", async () => {
    await page.evaluate((id) => {
      const app = window.__app, city = app.cityById.get(id);
      app.flyTo(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell), 2.2, 0);
    }, NANJING);
  });
  check("dense-city route draws real city tiles at the requested scale", dense.state.camera.scale === 2.2
    && dense.state.selectedCity === NANJING && dense.samples.static >= 1 && (await pixels(page)).mapSha256 !== denseBefore.mapSha256,
  { camera: dense.state.camera, samples: dense.samples });
  await assertIdle(page, "dense-city map");

  await selectLens(page, "gdp");
  const lensBefore = await pixels(page);
  const band = await measure(page, "GDP band switch", async () => { await page.evaluate(() => window.__app.setBand([0.4, 0.6])); });
  check("band invalidates static pixels and minimap", band.samples.static >= 1 && band.state.band?.join(",") === "0.4,0.6"
    && band.state.cacheSignature.includes("gdp|0.4,0.6") && (await pixels(page)).mapSha256 !== lensBefore.mapSha256
    && (await pixels(page)).minimapSha256 !== lensBefore.minimapSha256, band.state.cacheSignature);
  const layerId = await page.evaluate(() => window.__app.ui.mapToggles()[0]?.id);
  const layer = await measure(page, "registered layer toggle", () => toggleLayer(page));
  check("registered layer toggle changes its cache key and redraws", layer.samples.static >= 1
    && layer.state.cacheSignature.includes(`${layerId}:0:`) && layer.state.cacheSignature !== band.state.cacheSignature, layer.state.cacheSignature);

  const cdp = await desktop.newCDPSession(page);
  const dpr1Before = await pixels(page);
  const dpr2 = await measure(page, "DPR2 switch", async () => {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
    await page.waitForFunction(() => devicePixelRatio === 2, null, { polling: 50 });
    await page.evaluate(() => window.__app.requestDraw());
  });
  const dpr2Pass = dpr2.state.dpr === 2 && dpr2.state.cacheSignature.includes("|2|1440x900|")
    && dpr2.samples.static >= 1 && await page.locator("#map").evaluate((canvas) => canvas.width === 2880 && canvas.height === 1800);
  check(BEFORE ? "baseline DPR-only change is captured for diagnosis" : "DPR2 uses real backing pixels and a DPR-specific cache",
    BEFORE || dpr2Pass, { reproduced: BEFORE && !dpr2Pass, signature: dpr2.state.cacheSignature, samples: dpr2.samples });
  const dpr1 = await measure(page, "DPR1 restore", async () => {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.waitForFunction(() => devicePixelRatio === 1, null, { polling: 50 });
    await page.evaluate(() => window.__app.requestDraw());
  });
  const dpr1After = await pixels(page);
  check("DPR restoration preserves the final DPR1 map and minimap pixels", dpr1.state.dpr === 1
    && dpr1After.mapSha256 === dpr1Before.mapSha256 && dpr1After.minimapSha256 === dpr1Before.minimapSha256,
  { before: dpr1Before, after: dpr1After });

  const cityEnter = await measure(page, "City View enter reduced motion", async () => {
    await page.locator(".cv-open").click();
    await page.waitForFunction(() => window.__app.mode === "city", null, { polling: 50 });
  });
  check("reduced-motion City View has no persistent interval", cityEnter.state.mode === "city" && cityEnter.state.intervalsActive === 0,
  { mode: cityEnter.state.mode, intervals: cityEnter.state.intervalsActive });
  await assertIdle(page, "reduced-motion City View");
  const cityExit = await measure(page, "City View exit reduced motion", async () => {
    await page.locator(".cv-close").click();
    await page.waitForFunction(() => window.__app.mode === null, null, { polling: 50 });
  });
  check("City View exit restores map mode and clears its timer", cityExit.state.mode === null && cityExit.state.intervalsActive === 0);
  await assertIdle(page, "map after City View");

  if (!BEFORE) {
    const debug = await page.evaluate(() => {
      const first = window.__app.performanceSnapshot();
      first.cache.keyParts.view = "mutation-probe";
      first.cache.viewport.x0 = -1;
      return { first, second: window.__app.performanceSnapshot() };
    });
    check("public debug snapshot covers every output-affecting cache dimension", debug.second.cache.key === await page.evaluate(() => window.__app.cacheSignature())
      && ["lensBand", "showResources", "dpr", "view", "selectedCity", "resourceFilter", "layers"].every((key) => key in debug.second.cache.keyParts)
      && debug.second.cache.keyParts.view !== "mutation-probe" && debug.second.cache.viewport.x0 >= 0, debug.second.cache);
    check("public debug counters reconcile frames with cache hits and misses", debug.second.raf.fired === debug.second.cache.counters.hits + debug.second.cache.counters.misses
      && debug.second.raf.pending === 0 && debug.second.warm.jobsPending >= 0 && debug.second.sprites.budgetPixels === 24e6,
    { raf: debug.second.raf, cache: debug.second.cache.counters, warm: debug.second.warm, sprites: debug.second.sprites });
    const hitPixels = await pixels(page);
    const hit = await measure(page, "read-only requestDraw cache hit", async () => { await page.evaluate(() => window.__app.requestDraw()); });
    check("no-op redraw is a static-cache hit with identical pixels", hit.samples.static === 0
      && hit.state.debug.cache.counters.hits === debug.second.cache.counters.hits + 1
      && hit.state.debug.cache.counters.misses === debug.second.cache.counters.misses
      && JSON.stringify(await pixels(page)) === JSON.stringify(hitPixels), hit.state.debug.cache.counters);
    const invalidated = await measure(page, "explicit cache invalidation", async () => { await page.evaluate(() => window.__app.invalidate()); });
    check("explicit invalidation produces one keyed miss without changing pixels", invalidated.samples.static === 1
      && invalidated.state.debug.cache.counters.invalidations === debug.second.cache.counters.invalidations + 1
      && invalidated.state.debug.cache.counters.misses === debug.second.cache.counters.misses + 1
      && invalidated.state.debug.cache.counters.missReasons.key === debug.second.cache.counters.missReasons.key + 1
      && JSON.stringify(await pixels(page)) === JSON.stringify(hitPixels), invalidated.state.debug.cache.counters);
  }

  const hiddenStart = await state(page);
  await setHidden(page, true);
  const hidden = await page.evaluate(async () => {
    const app = window.__app;
    for (const list of Object.values(app.perf)) list.length = 0;
    const off = app.registerStaticLayer({ id: "phase5at-hidden-probe", z: 95, draw() {} });
    window.__phase5atHiddenLayerOff = off;
    return { hidden: document.hidden, visibility: document.visibilityState };
  });
  await page.waitForTimeout(650);
  const hiddenAfter = await state(page);
  check("Chromium hidden-document path performs no sprite warm-up painting", hidden.hidden && hidden.visibility === "hidden"
    && await page.evaluate(() => window.__app.perf.warm.length === 0)
    && hiddenAfter.sprites.misses === hiddenStart.sprites.misses && hiddenAfter.sprites.painted === hiddenStart.sprites.painted,
  { hidden, before: hiddenStart.sprites, after: hiddenAfter.sprites, debug: hiddenAfter.debug?.warm || null });
  await setHidden(page, false);
  await page.evaluate(() => { window.__phase5atHiddenLayerOff(); delete window.__phase5atHiddenLayerOff; });
  await settle(page);

  const normal = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "no-preference" });
  await instrument(normal);
  const motion = await normal.newPage(); watch(motion, "ordinary-motion"); await ready(motion);
  await measure(motion, "ordinary selected-state finite animation", async () => {
    await motion.evaluate(() => window.__app.selectState("320000", { fly: false }));
  });
  await motion.waitForTimeout(4300);
  await assertIdle(motion, "ordinary selected-state animation");
  await measure(motion, "ordinary City View finite animation", async () => {
    await motion.evaluate((id) => { window.__app.selectCity(id, { fly: false }); window.__app.setMode("city", { id }); }, NANJING);
    await motion.waitForFunction(() => window.__app.mode === "city", null, { polling: 50 });
  });
  await motion.waitForTimeout(3900);
  await assertIdle(motion, "ordinary City View animation");
  check("ordinary City View interval clears itself at its bounded endpoint", await motion.evaluate(() => window.__phase5atProbe.intervals.active === 0));
  await motion.evaluate(() => window.__app.setMode(null)); await settle(motion);
  await runLinker(motion, false);
  await normal.close();

  const reduced = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await instrument(reduced);
  const reducedPage = await reduced.newPage(); watch(reducedPage, "reduced-motion"); await ready(reducedPage);
  await reducedPage.evaluate(() => window.__app.selectState("320000", { fly: false })); await settle(reducedPage);
  await assertIdle(reducedPage, "reduced-motion selected state");
  await runLinker(reducedPage, true);
  await reduced.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await instrument(mobile);
  const phone = await mobile.newPage(); watch(phone, "mobile"); await ready(phone);
  const mobileBefore = await pixels(phone), mobileCamera = await phone.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y }));
  const mobileSample = await measure(phone, "mobile DPR2 real touch pan", () => mobilePan(phone));
  const mobileAfter = await pixels(phone);
  check("mobile touch pan changes real main/minimap pixels at DPR2", mobileSample.state.dpr === 2
    && (mobileSample.state.camera.x !== mobileCamera.x || mobileSample.state.camera.y !== mobileCamera.y)
    && mobileAfter.mapSha256 !== mobileBefore.mapSha256 && mobileAfter.minimapSha256 !== mobileBefore.minimapSha256
    && await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), { before: mobileBefore, after: mobileAfter, camera: mobileSample.state.camera });
  await assertIdle(phone, "mobile map");
  await mobile.close();

  const productionAfter = await productionHashes();
  check("production JSON remains byte-identical", JSON.stringify(productionAfter) === JSON.stringify(productionBefore));
  check("no browser console or page errors", consoleErrors.length === 0, consoleErrors);
  check("no failed HTTP requests", failedRequests.length === 0, failedRequests);
} catch (error) {
  failure = error;
  console.error(error);
} finally {
  const report = {
    phase: "5AT", label: LABEL, generatedAt: new Date().toISOString(),
    environment: { browser: browserVersion, engine: "Chromium", headless: true, node: process.version, platform: process.platform,
      source: PRISTINE ? `${BASELINE} main.js/sprites.js served through Playwright routes; all other files from the worktree` : "isolated worktree",
      desktop: { width: 1440, height: 900, dpr: [1, 2] }, mobile: { width: 390, height: 844, dpr: 2 },
      hiddenMethod: "Chromium document.hidden/visibilityState override plus real visibilitychange and requestIdleCallback; headless tabs remain visible" },
    method: { route: "national > short pointer pan > eight wheel events > Nanjing dense zoom > GDP band > registered layer > DPR2/1 > City View > hidden > ordinary/reduced motion > beacon > mobile touch",
      distributions: "min/median/max over each scenario's actual app.perf samples; each list is cleared only at scenario start",
      pixels: "SHA-256 of main map and minimap canvas PNG data; no JPEG media generated",
      testSourceSha256: sha(await readFile(fileURLToPath(import.meta.url))) },
    productionJsonSha256: productionBefore, scenarios, checks: results, consoleErrors, failedRequests,
    status: failure ? "failed" : "passed", failure: failure ? String(failure.stack || failure) : null,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(REPORT, JSON.stringify(report, null, 2) + "\n");
  if (browser) await browser.close();
  server.kill();
}
if (failure) process.exitCode = 1;

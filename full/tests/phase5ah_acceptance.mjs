import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ah");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5ah-dpr2-desktop-gdp-minimap.jpg", "phase5ah-dpr2-mobile-nanjing-landcover.jpg",
  "phase5ah-effective-720-energy.jpg", "phase5ah-dpr2-effective-512-share.jpg",
];
const shareName = "phase5ah-dpr2-nanjing-gdp-share.png";
const results = [], captures = new Map(), finalFrames = [], matrix = {}, downloads = [];
const errors = [], failedRequests = [], unhandledRejections = [], pixelEvidence = {}, fontEvidence = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser, browserVersion = null, failure = null, currentLabel = "setup";
let jpegWrittenOnlyAfterAllAssertionsPassed = false;

const check = (name, ok, evidence = null) => {
  results.push({ context: currentLabel, name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} [${currentLabel}] ${name}`);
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

await mkdir(path.join(OUT, "final"), { recursive: true });
await Promise.all([...jpegNames, shareName].map((name) => unlink(path.join(OUT, name)).catch(() => {})));

function watch(page, label) {
  page.on("pageerror", (error) => errors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") errors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function newScenario(label, options) {
  currentLabel = label;
  const context = await browser.newContext({ reducedMotion: "reduce", acceptDownloads: true, ...options });
  await context.addInitScript(() => {
    window.__phase5ahRejections = [];
    window.__phase5ahShareText = [];
    addEventListener("unhandledrejection", (event) => window.__phase5ahRejections.push(String(event.reason)));
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.width === 1600 && this.canvas.height === 900) window.__phase5ahShareText.push(String(text));
      return fillText.call(this, text, ...args);
    };
  });
  const page = await context.newPage(); watch(page, label);
  matrix[label] = {
    label, browser: browserVersion, options,
    actualBrowserZoom: false,
    layoutProxy: label.includes("720") ? "720×450 = 1440×900 at effective 200% CSS layout; not actual browser zoom"
      : label.includes("512") ? "512×384 = 1024×768 at effective 200% CSS layout; not actual browser zoom" : null,
    assertions: [], canvas: {}, layouts: {}, errors: [], failedRequests: [], unhandledRejections: [],
  };
  await ready(page);
  matrix[label].canvas.initial = await canvasAudit(page);
  return { context, page, label };
}
async function closeScenario({ context, page, label }) {
  const rejected = await page.evaluate(() => window.__phase5ahRejections || []);
  unhandledRejections.push(...rejected.map((text) => ({ label, text })));
  matrix[label].unhandledRejections = rejected;
  await context.close();
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(80);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function canvasAudit(page) {
  const data = await page.evaluate(() => {
    const audit = (selector) => {
      const el = document.querySelector(selector), r = el.getBoundingClientRect(), ctx = el.getContext("2d");
      const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
      const stride = Math.max(4, Math.floor(pixels.length / 16000 / 4) * 4);
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0, nonblank = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += stride) {
        const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2], alpha = pixels[i + 3];
        const value = (red + green + blue) / 3;
        colors.add(`${red},${green},${blue},${alpha}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value); if (alpha && value) nonblank++;
        fingerprint = Math.imul(fingerprint ^ red, 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ green, 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ blue, 16777619) >>> 0;
      }
      const mean = sum / n;
      return { css: { width: r.width, height: r.height }, backing: { width: el.width, height: el.height },
        ratioX: r.width ? el.width / r.width : null, ratioY: r.height ? el.height / r.height : null,
        nonblank, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min,
        fingerprint: fingerprint.toString(16).padStart(8, "0"), png: el.toDataURL("image/png") };
    };
    return { dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight },
      visualViewport: { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale },
      map: audit("#map"), minimap: audit("#minimap") };
  });
  for (const key of ["map", "minimap"]) {
    data[key].sha256 = sha(data[key].png); data[key].pngBytes = data[key].png.length; delete data[key].png;
  }
  return data;
}
async function stablePixels(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 3; i++) {
    current = await canvasAudit(page);
    const signature = `${current.map.sha256}|${current.minimap.sha256}`;
    stable = signature === previous ? stable + 1 : 0; previous = signature;
    if (stable < 3) await page.waitForTimeout(80);
  }
  return { stable: stable >= 3, ...current };
}
async function layoutEvidence(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".app-dock:not([hidden])"), quick = document.getElementById("city-panel");
    const host = dock || (!quick.hidden ? quick : null), r = host?.getBoundingClientRect(), a = window.__app.visibleArea();
    return { viewport: { width: innerWidth, height: innerHeight }, dpr: devicePixelRatio,
      scrollWidth: document.documentElement.scrollWidth, mode: window.__app.mode, isMobile: window.__app.isMobile(),
      visibleArea: { ...a, width: a.x1 - a.x0, height: a.y1 - a.y0 }, quickHidden: quick.hidden,
      host: r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
        clientHeight: host.clientHeight, scrollHeight: host.scrollHeight, overflowY: getComputedStyle(host).overflowY } : null };
  });
}
async function platformFonts(page, selector) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const fonts = nodeId ? (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts : [];
  const dimensions = nodeId ? await page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect(); return { width: r.width, height: r.height, text: el.textContent.trim(), fontFamily: getComputedStyle(el).fontFamily };
  }) : null;
  await cdp.detach();
  return { selector, dimensions, fonts: fonts.map(({ family, postScriptName, isCustomFont, glyphCount }) => ({ family, postScriptName, isCustomFont, glyphCount })) };
}
async function prepareCityPointer(page, id) {
  await page.evaluate((cityId) => {
    const app = window.__app, city = app.cityById.get(cityId), cam = app.cam;
    app.clearSelection(); cam.stop(); cam.scale = Math.max(cam.minScale, Math.min(cam.maxScale, 0.28));
    cam.centerOn(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell)); app.requestDraw();
  }, id);
  await settle(page);
  return page.evaluate((cityId) => {
    const app = window.__app, city = app.cityById.get(cityId);
    const [x, y] = app.cam.toScreen(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell));
    const cell = app.cellAt(x, y);
    return { x, y, cell, hit: app.hitCity(x, y)?.id || app.w.cityByCell.get(cell)?.id || null };
  }, id);
}
async function clickMinimap(page, fx, fy) {
  const box = await page.locator("#minimap").boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); await settle(page);
  return page.evaluate(({ fx, fy }) => ({ x: window.__app.cam.x, y: window.__app.cam.y,
    expectedX: window.__app.data.world.width * fx, expectedY: window.__app.data.world.height * fy }), { fx, fy });
}
async function dragMinimap(page, from, to) {
  const box = await page.locator("#minimap").boundingBox();
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]); await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 }); await page.mouse.up(); await settle(page);
}
async function searchNanjing(page, touch = false) {
  if (touch) await page.locator("#search-input").tap(); else await page.locator("#search-input").focus();
  await page.locator("#search-input").fill("南京");
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await page.locator("#search-input").press("Enter");
  await page.waitForFunction((id) => window.__app.state.selectedCity?.id === id && !!document.querySelector(".cv-open"), NANJING);
  await settle(page);
}
async function openEnergy(page) {
  await page.locator("#btn-advisors").click();
  await page.locator('.adv-tabs [data-adv="energy"]').click();
  await page.waitForSelector('input[aria-label="Minimum power-site capacity in MW"]', { timeout: 20000 });
  await settle(page);
}
async function reachLastSource(page, kind) {
  const selector = kind === "energy" ? ".adv-sources [data-pedia]" : "[data-city-landcover] .cv-note:last-child";
  const target = page.locator(selector).last();
  if (kind === "energy") await target.focus(); else await target.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  const evidence = await target.evaluate((el) => {
    const host = el.closest(".app-dock"), r = el.getBoundingClientRect(), d = host.getBoundingClientRect();
    return { text: el.textContent.trim(), focused: document.activeElement === el,
      host: { top: d.top, bottom: d.bottom, scrollTop: host.scrollTop, maxScroll: host.scrollHeight - host.clientHeight },
      target: { top: r.top, bottom: r.bottom }, reachable: r.top < d.bottom && r.bottom > d.top && r.top >= d.top - 1 };
  });
  check(`${kind} final caveat/source is reachable inside its own scroll container`, evidence.reachable && evidence.host.scrollTop > 0
    && (kind !== "energy" || evidence.focused), evidence);
  return evidence;
}
function frameState(page, kind) {
  return page.evaluate((captureKind) => {
    const app = window.__app, map = document.getElementById("map"), minimap = document.getElementById("minimap");
    const dock = document.querySelector(".app-dock:not([hidden])"), dr = dock?.getBoundingClientRect();
    const landcover = document.querySelector("[data-city-landcover]"), share = document.getElementById("share-pop");
    const area = app.visibleArea(), active = document.activeElement;
    return { kind: captureKind, dpr: devicePixelRatio, width: innerWidth, height: innerHeight,
      physicalWidth: Math.round(innerWidth * devicePixelRatio), physicalHeight: Math.round(innerHeight * devicePixelRatio),
      visualViewportScale: visualViewport.scale, scrollWidth: document.documentElement.scrollWidth,
      hash: location.hash, mode: app.mode, advisor: app.advisors.current, city: app.state.selectedCity?.id || null,
      lens: app.state.lens?.id || null, section: document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab || null,
      quickHidden: document.getElementById("city-panel").hidden,
      filter: app.state.resourceFilter ? { types: [...(app.state.resourceFilter.types || [])].sort(), min: app.state.resourceFilter.minValue || 0 } : null,
      highlight: app.state.highlight ? [...(app.state.highlight.cells || [])] : [],
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, moving: app.cam.moving },
      visibleArea: { ...area, width: area.x1 - area.x0, height: area.y1 - area.y0 },
      landcover: landcover ? { id: landcover.dataset.cityLandcover, cell: landcover.dataset.cell, valid: landcover.dataset.validSamples,
        text: landcover.innerText } : null,
      share: { open: !share.hidden, status: share.querySelector(".sp-status")?.textContent || "" },
      active: { id: active?.id || "", tag: active?.tagName, className: active?.className || "", value: active?.value || null },
      dock: dr ? { left: dr.left, right: dr.right, top: dr.top, bottom: dr.bottom, scrollTop: dock.scrollTop } : null,
      mapBacking: { width: map.width, height: map.height }, minimapBacking: { width: minimap.width, height: minimap.height },
      cacheSignature: app.cacheSignature(), map: map.toDataURL("image/png"), minimapPixels: minimap.toDataURL("image/png"),
    };
  }, kind);
}
async function captureFinal(page, name, kind) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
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
  const first = await page.screenshot({ type: "jpeg", quality: 90, scale: "device", animations: "disabled" });
  const after = await frameState(page, kind);
  const second = await page.screenshot({ type: "jpeg", quality: 90, scale: "device", animations: "disabled" });
  const strip = ({ map, minimapPixels, ...ui }) => ui;
  const frameHash = sha(after.map), minimapFrameHash = sha(after.minimapPixels), uiHash = sha(JSON.stringify(strip(after)));
  const consistent = first.equals(second) && JSON.stringify(strip(before)) === JSON.stringify(strip(after))
    && sha(before.map) === frameHash && sha(before.minimapPixels) === minimapFrameHash
    && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/map/minimap frame at JPEG quality 90`, consistent,
    { frameHash, minimapFrameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: strip(after) });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height,
    physicalWidth: after.physicalWidth, physicalHeight: after.physicalHeight, dpr: after.dpr,
    frameHash, minimapFrameHash, uiHash, jpegSha256: sha(first), state: strip(after) });
}
async function decodePNG(page, bytes) {
  return page.evaluate(async (base64) => {
    const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const fingerprint = (x0, y0, x1, y1) => {
      let hash = 2166136261, nonblank = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const i = (y * canvas.width + x) * 4;
        hash = Math.imul(hash ^ pixels[i], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[i + 1], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[i + 2], 16777619) >>> 0;
        if (pixels[i + 3] && (pixels[i] || pixels[i + 1] || pixels[i + 2])) nonblank++;
      }
      return { hash: hash.toString(16).padStart(8, "0"), nonblank };
    };
    const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
    for (let i = 0; i < pixels.length; i += 32) {
      const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
      min = Math.min(min, value); max = Math.max(max, value);
    }
    const mean = sum / n;
    return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
      variance: square / n - mean * mean, range: max - min,
      map: fingerprint(0, 0, 1600, 782), caption: fingerprint(0, 782, 1600, 900) };
  }, bytes.toString("base64"));
}
async function referenceShareFingerprint(page, withoutHighlight = false) {
  return page.evaluate(async (dropHighlight) => {
    const { composeImage } = await import("./js/app/share.js");
    const app = window.__app, highlight = app.state.highlight;
    if (dropHighlight) app.state.highlight = null;
    const canvas = composeImage(app.shareInfo()); app.state.highlight = highlight;
    const pixels = canvas.getContext("2d").getImageData(0, 0, 1600, 782).data;
    let hash = 2166136261;
    for (let y = 0; y < 782; y += 2) for (let x = 0; x < 1600; x += 2) {
      const i = (y * 1600 + x) * 4;
      hash = Math.imul(hash ^ pixels[i], 16777619) >>> 0;
      hash = Math.imul(hash ^ pixels[i + 1], 16777619) >>> 0;
      hash = Math.imul(hash ^ pixels[i + 2], 16777619) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  }, withoutHighlight);
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] }); browserVersion = browser.version();
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const dpr1 = await newScenario("desktop-dpr1", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const d1 = dpr1.matrix || matrix[dpr1.label].canvas.initial;
  check("DPR1 desktop uses real Chromium with one backing pixel per CSS pixel", browserVersion.startsWith("149.")
    && d1.dpr === 1 && d1.visualViewport.scale === 1 && d1.map.backing.width === 1440 && d1.map.backing.height === 900
    && d1.minimap.ratioX === 1 && d1.minimap.ratioY === 1, d1);
  check("DPR1 desktop map and minimap are nonempty and nonuniform", d1.map.nonblank > 1000 && d1.map.uniqueColors > 100
    && d1.map.variance > 100 && d1.minimap.nonblank > 1000 && d1.minimap.uniqueColors > 100, d1);
  await closeScenario(dpr1);

  const dpr2 = await newScenario("desktop-dpr2", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const desktop = dpr2.page;
  let audit = matrix[dpr2.label].canvas.initial;
  check("DPR2 desktop is a real deviceScaleFactor=2 context, not browser zoom", audit.dpr === 2
    && audit.viewport.width === 1440 && audit.viewport.height === 900 && audit.visualViewport.scale === 1
    && audit.map.backing.width === 2880 && audit.map.backing.height === 1800
    && audit.map.ratioX === 2 && audit.map.ratioY === 2 && audit.minimap.ratioX === 2 && audit.minimap.ratioY === 2, audit);
  check("DPR2 main-map and minimap backing stores have real nonuniform pixels", audit.map.nonblank > 1000
    && audit.map.uniqueColors > 100 && audit.map.variance > 100 && audit.minimap.nonblank > 1000
    && audit.minimap.uniqueColors > 100 && audit.map.pngBytes > 100000 && audit.minimap.pngBytes > 10000, audit);
  check("protected Taiwan/Nanjing/Ningbo/South China Sea identities and 14,640-cell semantics remain intact", await desktop.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((row) => row.id === "100000_JD") && app.w.grid.size === 14640;
  }));

  let point = await prepareCityPointer(desktop, NANJING);
  check("DPR2 real hit testing resolves Nanjing at its CSS-pixel map position", point.hit === NANJING, point);
  await desktop.mouse.click(point.x, point.y);
  await desktop.waitForFunction((id) => window.__app.state.selectedCity?.id === id, NANJING);
  check("real DPR2 pointer click selects Nanjing ne-1159151385", await desktop.evaluate(() => window.__app.state.selectedCity?.official_city?.adcode === "320100"));
  await desktop.keyboard.press("Escape"); await settle(desktop);
  point = await prepareCityPointer(desktop, NINGBO);
  check("DPR2 real hit testing resolves Ningbo at its CSS-pixel map position", point.hit === NINGBO, point);
  await desktop.mouse.click(point.x, point.y);
  await desktop.waitForFunction((id) => window.__app.state.selectedCity?.id === id, NINGBO);
  check("real DPR2 pointer click selects Ningbo ne-1159149925", await desktop.evaluate(() => window.__app.state.selectedCity?.official_city?.adcode === "330200"));
  await desktop.keyboard.press("Escape"); await desktop.evaluate(() => window.__app.home()); await settle(desktop);

  const dragBefore = await desktop.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, hash: window.__app.cacheSignature() }));
  await desktop.mouse.move(740, 400); await desktop.mouse.down(); await desktop.mouse.move(830, 455, { steps: 7 }); await desktop.mouse.up(); await settle(desktop);
  const dragAfter = await desktop.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, hash: window.__app.cacheSignature(),
    city: window.__app.state.selectedCity, state: window.__app.state.selectedState }));
  check("real DPR2 map drag pans without selecting a city or province", (dragAfter.x !== dragBefore.x || dragAfter.y !== dragBefore.y)
    && dragAfter.city == null && dragAfter.state == null, { dragBefore, dragAfter });
  await desktop.mouse.move(760, 390);
  const wheelBefore = await desktop.evaluate(() => window.__app.cam.scale);
  await desktop.mouse.wheel(0, -180); await settle(desktop);
  check("real DPR2 wheel zoom changes camera scale", await desktop.evaluate((before) => window.__app.cam.scale > before, wheelBefore));
  await desktop.locator("#map").focus();
  const plusBefore = await desktop.evaluate(() => window.__app.cam.scale);
  await desktop.keyboard.press("+"); await settle(desktop);
  const minusBefore = await desktop.evaluate(() => window.__app.cam.scale);
  await desktop.keyboard.press("-"); await settle(desktop);
  check("real DPR2 + and - controls zoom in opposite directions", minusBefore > plusBefore
    && await desktop.evaluate((before) => window.__app.cam.scale < before, minusBefore));

  const beforeResize = (await stablePixels(desktop)).map.sha256;
  await desktop.setViewportSize({ width: 1200, height: 800 }); await settle(desktop);
  const resized = await stablePixels(desktop);
  matrix[dpr2.label].canvas.resized = resized;
  check("DPR2 resize rebuilds backing stores and cache without a stale frame", resized.stable
    && resized.map.backing.width === 2400 && resized.map.backing.height === 1600 && resized.map.ratioX === 2 && resized.map.ratioY === 2
    && resized.map.sha256 !== beforeResize && await desktop.evaluate(() => window.__app.cacheSignature().includes("|2|1200x800|")), resized);
  await desktop.setViewportSize({ width: 1440, height: 900 }); await settle(desktop);
  check("DPR2 restore resize returns exact 2880×1800 backing and stable pixels", await desktop.evaluate(() => {
    const map = document.getElementById("map"); return map.width === 2880 && map.height === 1800 && window.__app.cacheSignature().includes("|2|1440x900|");
  }));

  await desktop.evaluate(() => window.__app.home()); await settle(desktop);
  point = await clickMinimap(desktop, 0.55, 0.45);
  check("DPR2 minimap click maps actual rendered CSS rectangle to world coordinates", Math.abs(point.x - point.expectedX) < 0.001
    && Math.abs(point.y - point.expectedY) < 0.001, point);
  await dragMinimap(desktop, [0.25, 0.3], [1.7, 1.6]);
  check("DPR2 minimap drag clamps to the real bottom-right world boundary", await desktop.evaluate(() => window.__app.cam.x === window.__app.data.world.width
    && window.__app.cam.y === window.__app.data.world.height));
  await dragMinimap(desktop, [0.5, 0.5], [-0.8, -0.7]);
  check("DPR2 minimap drag clamps to the real top-left world boundary", await desktop.evaluate(() => window.__app.cam.x === 0 && window.__app.cam.y === 0));
  await desktop.evaluate(() => window.__app.home()); await settle(desktop);
  const terrainPixels = await stablePixels(desktop);
  await desktop.locator('#lens-quick [data-id="gdp"]').click(); await settle(desktop);
  const gdpPixels = await stablePixels(desktop);
  check("terrain→GDP changes actual DPR2 main-map and minimap pixels", gdpPixels.stable
    && terrainPixels.map.sha256 !== gdpPixels.map.sha256 && terrainPixels.minimap.sha256 !== gdpPixels.minimap.sha256,
  { terrain: { map: terrainPixels.map.sha256, minimap: terrainPixels.minimap.sha256 }, gdp: { map: gdpPixels.map.sha256, minimap: gdpPixels.minimap.sha256 } });
  pixelEvidence.desktopLens = { terrain: terrainPixels.map.sha256, gdp: gdpPixels.map.sha256,
    terrainMinimap: terrainPixels.minimap.sha256, gdpMinimap: gdpPixels.minimap.sha256 };
  await clickMinimap(desktop, 0.62, 0.58); await desktop.locator("#map").focus(); await desktop.keyboard.press("+"); await settle(desktop);
  await captureFinal(desktop, jpegNames[0], "dpr2-desktop-gdp-minimap");

  await searchNanjing(desktop);
  matrix[dpr2.label].layouts.quick = await layoutEvidence(desktop);
  check("Chinese 南京 search opens the real quick panel with Natural Earth scope caveat", (await desktop.locator("#city-panel").innerText()).includes("南京")
    && (await desktop.locator("#city-panel").innerText()).includes("pop_max") && (await desktop.locator("#city-panel").innerText()).includes("不是当前官方城市人口"));
  const quickFonts = await platformFonts(desktop, ".cp-name"); fontEvidence.quick = quickFonts;
  check("Chinese quick-panel glyphs use the real system WenQuanYi fallback at a visible size", quickFonts.dimensions.width > 30
    && quickFonts.dimensions.height > 20 && quickFonts.fonts.some((font) => font.postScriptName === "WenQuanYiZenHei" && !font.isCustomFont && font.glyphCount >= 2), quickFonts);
  await desktop.locator(".cv-open").click();
  await desktop.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 20000 });
  await desktop.locator('.cv-tabs [data-tab="landcover"]').click(); await settle(desktop);
  const landText = await desktop.locator("[data-city-landcover]").innerText();
  check("desktop Nanjing City View/Landcover preserves cell 8635, valid 35721 and visible 35,721", await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-cell") === "8635"
    && await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-valid-samples") === "35721" && landText.includes("35,721"));
  check("Landcover text/table equivalents preserve 11 classes, units and caveats", await desktop.locator("[data-city-cover-class]").count() === 11
    && landText.includes("类别0=no-data") && landText.includes("250 m") && landText.includes("不是行政市/都市区土地面积") && landText.includes("pasture=null"));
  await reachLastSource(desktop, "city");
  const cityFonts = await platformFonts(desktop, "[data-city-landcover] .cv-lead"); fontEvidence.landcover = cityFonts;
  check("Chinese City View/Landcover has visible text and genuine system fallback", cityFonts.dimensions.width > 100
    && cityFonts.dimensions.height > 10 && cityFonts.fonts.some((font) => font.postScriptName === "WenQuanYiZenHei" && !font.isCustomFont), cityFonts);
  await desktop.locator(".cv-close").click(); await settle(desktop);
  await closeScenario(dpr2);

  const mobileScenario = await newScenario("mobile-390x844-dpr2", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mobile = mobileScenario.page;
  audit = matrix[mobileScenario.label].canvas.initial;
  check("390×844 DPR2 touch context has exact 780×1688 main backing and DPR2 minimap", audit.dpr === 2
    && audit.map.backing.width === 780 && audit.map.backing.height === 1688 && audit.map.ratioX === 2 && audit.map.ratioY === 2
    && audit.minimap.backing.width === 460 && audit.minimap.backing.height === 392, audit);
  await searchNanjing(mobile, true);
  let layout = await layoutEvidence(mobile); matrix[mobileScenario.label].layouts.quick = layout;
  check("390×844 DPR2 Chinese quick sheet has no horizontal overflow and a usable map", layout.scrollWidth <= 390
    && !layout.quickHidden && layout.visibleArea.height > 300 && layout.isMobile, layout);
  check("touch quick close and Open City View targets meet bounded coarse sizes", await mobile.locator(".cp-close").evaluate((el) => {
    const r = el.getBoundingClientRect(); return r.width >= 40 && r.height >= 40;
  }) && await mobile.locator(".cv-open").evaluate((el) => el.getBoundingClientRect().height >= 44));
  await mobile.locator(".cp-close").tap(); await settle(mobile);
  check("real touch close dismisses the quick panel", await mobile.locator("#city-panel").isHidden());
  await mobile.locator("#btn-minimap").tap(); await settle(mobile);
  check("real touch minimap toggle shows a DPR2 rendered rectangle without overflow", await mobile.evaluate(() => {
    const el = document.getElementById("minimap"), r = el.getBoundingClientRect();
    return getComputedStyle(document.getElementById("minimap-wrap")).display !== "none" && el.width === Math.round(r.width * 2)
      && el.height === Math.round(r.height * 2) && document.documentElement.scrollWidth <= innerWidth;
  }));
  const mobileCdp = await mobile.context().newCDPSession(mobile), mm = await mobile.locator("#minimap").boundingBox();
  const mmPoint = (fx, fy) => ({ x: mm.x + mm.width * fx, y: mm.y + mm.height * fy, id: 1 });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [mmPoint(0.25, 0.3)] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [mmPoint(0.65, 0.6)] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await settle(mobile);
  check("real DPR2 touch drag on minimap commits its release world coordinate", await mobile.evaluate(() => Math.abs(window.__app.cam.x / window.__app.data.world.width - 0.65) < 0.001
    && Math.abs(window.__app.cam.y / window.__app.data.world.height - 0.6) < 0.001));
  await mobile.locator("#btn-minimap").tap();
  point = await prepareCityPointer(mobile, NANJING);
  await mobile.touchscreen.tap(point.x, point.y);
  await mobile.waitForFunction((id) => window.__app.state.selectedCity?.id === id, NANJING);
  check("real DPR2 touch tap on the main map selects Nanjing", await mobile.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151385"));
  if (await mobile.evaluate(() => window.__app.mode !== "city")) await mobile.locator(".cv-open").tap();
  await mobile.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 20000 });
  await mobile.locator('.cv-tabs [data-tab="landcover"]').tap(); await settle(mobile);
  layout = await layoutEvidence(mobile); matrix[mobileScenario.label].layouts.city = layout;
  check("390×844 touch City View/Landcover is bounded with real table content", layout.scrollWidth <= 390
    && layout.host?.height > 400 && layout.host.bottom <= 844 && await mobile.locator("[data-city-cover-class]").count() === 11, layout);
  check("mobile City View close and tab are genuine coarse-pointer targets", await mobile.locator(".cv-close").evaluate((el) => {
    const r = el.getBoundingClientRect(); return r.width >= 40 && r.height >= 40;
  }) && await mobile.locator('.cv-tabs [data-tab="landcover"]').evaluate((el) => el.getBoundingClientRect().height >= 40));
  await reachLastSource(mobile, "city");
  await mobile.locator(`[data-city-landcover="${NANJING}"]`).scrollIntoViewIfNeeded(); await settle(mobile);
  await captureFinal(mobile, jpegNames[1], "dpr2-mobile-nanjing-landcover");
  await mobile.locator(".cv-close").tap(); await settle(mobile);
  if (await mobile.locator(".cp-close").isVisible()) await mobile.locator(".cp-close").tap();
  await openEnergy(mobile);
  await mobile.locator('.adv-bar[data-key="wind"]').tap();
  const mobileRange = mobile.locator('input[aria-label="Minimum power-site capacity in MW"]');
  await mobileRange.scrollIntoViewIfNeeded(); const rangeBox = await mobileRange.boundingBox();
  await mobile.touchscreen.tap(rangeBox.x + rangeBox.width / 3, rangeBox.y + rangeBox.height / 2); await settle(mobile);
  check("real mobile touch on Energy slider updates its native value and map filter", +await mobileRange.inputValue() > 0
    && await mobile.evaluate(() => window.__app.state.resourceFilter?.minValue === +document.querySelector('input[aria-label="Minimum power-site capacity in MW"]').value
      && window.__app.state.resourceFilter.types.size === 1 && window.__app.state.resourceFilter.types.has("wind")));
  await mobile.locator(".adv-close").tap(); await settle(mobile);
  await mobileCdp.detach(); await closeScenario(mobileScenario);

  const compact720 = await newScenario("compact-720x450-dpr1", { viewport: { width: 720, height: 450 }, deviceScaleFactor: 1 });
  const energy = compact720.page;
  const preEnergy = (await stablePixels(energy)).map.sha256;
  await openEnergy(energy);
  layout = await layoutEvidence(energy); matrix[compact720.label].layouts.energy = layout;
  check("720×450 effective-layout Energy preserves side dock and usable map", layout.scrollWidth <= 720 && !layout.isMobile
    && layout.host?.width === 340 && layout.visibleArea.width >= 360 && layout.visibleArea.height === 410, layout);
  await energy.locator('.adv-bar[data-key="wind"]').click();
  const range = energy.locator('input[aria-label="Minimum power-site capacity in MW"]');
  await range.focus(); await range.press("Home"); for (let i = 0; i < 10; i++) await range.press("ArrowRight");
  await settle(energy);
  const energyEvidence = await energy.evaluate(() => {
    const app = window.__app, filter = app.state.resourceFilter;
    const expected = app.data.resources.items.filter((item) => item.type === "wind" && Number.isFinite(item.value) && item.value >= 1000);
    return { range: document.querySelector('input[aria-label="Minimum power-site capacity in MW"]').value,
      label: document.querySelector(".adv-slider b").textContent, note: document.querySelector(".adv-min-note").textContent,
      countText: document.querySelector(".adv-tsearch .cnt")?.textContent || "", expectedCount: expected.length,
      expectedSites: expected.map((item) => ({ name: item.name, value: item.value })),
      types: [...(filter?.types || [])], min: filter?.minValue, hash: location.hash,
      caveat: document.querySelector(".adv-sources")?.textContent || "" };
  });
  check("720 Energy wind-only ≥1000 MW synchronizes slider, filter, URL and non-MW caveat", energyEvidence.range === "1000"
    && energyEvidence.label.includes("1,000 MW") && energyEvidence.types.join() === "wind" && energyEvidence.min === 1000
    && energyEvidence.hash.includes("filter=wind%401000") && energyEvidence.note.includes("not measured in MW"), energyEvidence);
  check("Energy visible table count and real MW values match the filtered production records", energyEvidence.countText.includes(String(energyEvidence.expectedCount))
    && energyEvidence.expectedCount > 0 && energyEvidence.expectedSites.every((site) => site.value >= 1000)
    && energyEvidence.caveat.includes("容量 MW 与历史 GWh 不混用") && energyEvidence.caveat.includes("不是省级或全国总装机"), energyEvidence);
  const energyPixels = await stablePixels(energy);
  check("wind-only ≥1000 MW changes actual compact main-canvas pixels", energyPixels.map.sha256 !== preEnergy,
    { before: preEnergy, after: energyPixels.map.sha256 });
  pixelEvidence.energy = { before: preEnergy, after: energyPixels.map.sha256 };
  await reachLastSource(energy, "energy");
  await range.focus(); await settle(energy);
  await captureFinal(energy, jpegNames[2], "effective-720-energy");
  await closeScenario(compact720);

  const compact512 = await newScenario("compact-512x384-dpr1", { viewport: { width: 512, height: 384 }, deviceScaleFactor: 1 });
  const compact = compact512.page;
  await searchNanjing(compact);
  layout = await layoutEvidence(compact); matrix[compact512.label].layouts.quick = layout;
  check("512×384 effective-layout quick panel preserves a usable adjacent map", layout.scrollWidth <= 512 && !layout.isMobile
    && layout.visibleArea.width >= 240 && layout.visibleArea.height === 344 && layout.host?.top === 52 && layout.host.bottom === 372, layout);
  await compact.locator(".cv-open").click(); await compact.waitForSelector(`[data-city-landcover="${NANJING}"]`);
  await compact.locator('.cv-tabs [data-tab="landcover"]').click(); await settle(compact);
  layout = await layoutEvidence(compact); matrix[compact512.label].layouts.city = layout;
  check("512×384 City View uses a 240px side dock and 272×344 usable map", layout.visibleArea.width === 272
    && layout.visibleArea.height === 344 && layout.host?.width === 240 && layout.host.left === 272 && layout.host.top === 40 && layout.host.bottom === 384, layout);
  await reachLastSource(compact, "city");
  await compact.locator(".cv-close").click(); await settle(compact); await openEnergy(compact);
  layout = await layoutEvidence(compact); matrix[compact512.label].layouts.energy = layout;
  check("512×384 Energy uses a 240px side dock and preserves the same usable map", layout.visibleArea.width === 272
    && layout.visibleArea.height === 344 && layout.host?.width === 240 && layout.host.left === 0 && layout.host.top === 40 && layout.host.bottom === 384, layout);
  await reachLastSource(compact, "energy");
  await closeScenario(compact512);

  const shareScenario = await newScenario("compact-512x384-dpr2-share", { viewport: { width: 512, height: 384 }, deviceScaleFactor: 2 });
  const share = shareScenario.page;
  audit = matrix[shareScenario.label].canvas.initial;
  check("512×384 DPR2 effective-layout proxy has exact 1024×768 backing, not browser zoom", audit.dpr === 2
    && audit.visualViewport.scale === 1 && audit.map.backing.width === 1024 && audit.map.backing.height === 768, audit);
  await share.evaluate((id) => {
    const app = window.__app; app.selectCity(id, { fly: false }); app.setLens("gdp"); app.setHighlight({ cells: new Set([8635]) });
  }, NANJING); await settle(share);
  const liveBefore = await share.evaluate(() => ({ cache: window.__app.cacheSignature(), map: document.getElementById("map").toDataURL("image/png"),
    city: window.__app.state.selectedCity?.id, lens: window.__app.state.lens?.id, highlight: [...window.__app.state.highlight.cells] }));
  check("DPR2 Share starts from Nanjing + GDP + cell 8635 and a real DPR2 live cache", liveBefore.cache.includes("|2|512x384|")
    && liveBefore.city === NANJING && liveBefore.lens === "gdp" && liveBefore.highlight.join() === "8635", { ...liveBefore, map: sha(liveBefore.map) });
  await share.locator("#btn-share").click();
  const downloadEvent = share.waitForEvent("download");
  await share.evaluate(() => { window.__phase5ahShareText = []; });
  await share.locator('[data-act="image"]').click();
  const download = await downloadEvent, target = path.join(OUT, shareName); await download.saveAs(target);
  await share.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已保存"));
  const bytes = await readFile(target), decoded = await decodePNG(share, bytes);
  check("DPR2 Share creates a real 1600×900 PNG download with correct IHDR and backing", bytes.length > 10000 && await download.failure() === null
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.subarray(12, 16).toString() === "IHDR"
    && bytes.readUInt32BE(16) === 1600 && bytes.readUInt32BE(20) === 900 && decoded.width === 1600 && decoded.height === 900,
  { bytes: bytes.length, decoded });
  check("DPR2 Share PNG map and caption/credit pixels are nonblank and nonuniform", decoded.uniqueColors > 100
    && decoded.variance > 100 && decoded.range > 100 && decoded.map.nonblank > 1000 && decoded.caption.nonblank > 1000, decoded);
  const shareText = await share.evaluate(() => [...window.__phase5ahShareText]);
  check("DPR2 Share caption records selected GDP/Nanjing and real credit/local-site text", ["省级 GDP", "南京", "DataV", "Natural Earth", "ChinaCiv · 本地技术演示", "CHINACIV"]
    .every((text) => shareText.some((line) => line.includes(text))), shareText);
  const reference = await referenceShareFingerprint(share), withoutHighlight = await referenceShareFingerprint(share, true);
  check("DPR2 Share map exactly matches a fresh composition, not a DPR1 cached frame", reference === decoded.map.hash
    && withoutHighlight !== reference, { reference, downloaded: decoded.map.hash, withoutHighlight });
  const liveAfter = await share.evaluate(() => ({ cache: window.__app.cacheSignature(), map: document.getElementById("map").toDataURL("image/png") }));
  check("offscreen DPR2 Share preserves the live DPR2 cache, camera state and final main frame", liveAfter.cache === liveBefore.cache && liveAfter.map === liveBefore.map,
    { beforeCache: liveBefore.cache, afterCache: liveAfter.cache, beforeMap: sha(liveBefore.map), afterMap: sha(liveAfter.map) });
  downloads.push({ file: shareName, bytes: bytes.length, sha256: sha(bytes), suggestedFilename: download.suggestedFilename(), decoded,
    captionText: shareText, reference, withoutHighlight, dpr: 2, liveCache: liveAfter.cache });
  pixelEvidence.share = { downloaded: decoded.map.hash, reference, withoutHighlight };
  await captureFinal(share, jpegNames[3], "dpr2-effective-512-share");
  await closeScenario(shareScenario);

  currentLabel = "all-contexts";
  check("all Chromium contexts have zero console/page errors", errors.length === 0, errors);
  check("all Chromium contexts have zero failed required requests", failedRequests.length === 0, failedRequests);
  check("all Chromium contexts have zero unhandled promise rejections", unhandledRejections.length === 0, unhandledRejections);
  check("four final frames have distinct UI states, main-map pixels and physical dimensions evidence", new Set(finalFrames.map((frame) => frame.uiHash)).size === 4
    && new Set(finalFrames.map((frame) => frame.frameHash)).size === 4 && finalFrames.every((frame) => frame.physicalWidth === Math.round(frame.width * frame.dpr)
      && frame.physicalHeight === Math.round(frame.height * frame.dpr)), finalFrames.map((frame) => ({ file: frame.file, uiHash: frame.uiHash,
      frameHash: frame.frameHash, width: frame.width, height: frame.height, physicalWidth: frame.physicalWidth, physicalHeight: frame.physicalHeight, dpr: frame.dpr })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  for (const [label, report] of Object.entries(matrix)) {
    report.assertions = results.filter((row) => row.context === label);
    report.errors = errors.filter((row) => row.label === label);
    report.failedRequests = failedRequests.filter((row) => row.label === label);
    report.unhandledRejections = unhandledRejections.filter((row) => row.label === label);
    report.pass = !failure && report.assertions.length > 0 && report.assertions.every((row) => row.pass)
      && !report.errors.length && !report.failedRequests.length && !report.unhandledRejections.length;
    await writeFile(path.join(OUT, "final", `${label}.json`), JSON.stringify(report, null, 2) + "\n");
  }
  const report = {
    phase: "Phase 5AH", baseline: "bb2e04d2186288b65b798f8b14c8b4a11445685b", browser: browserVersion,
    actualBrowserZoom: false, effectiveLayoutProxies: { "720x450": "1440x900 at effective 200% CSS layout", "512x384": "1024x768 at effective 200% CSS layout" },
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results,
    stableIds: { taiwan: "710000", nanjing: NANJING, nanjingAdcode: "320100", ningbo: NINGBO, ningboAdcode: "330200", southChinaSea: "100000_JD" },
    baselineEvidence: { report: "baseline/baseline-browser-report.json", reproduced: ["512x384 bottom sheets leave only 132.8px usable map height"],
      alreadyCorrect: ["DPR1/DPR2 backing stores", "WenQuanYi Zen Hei system fallback", "720x450 side docks", "390x844 touch layout"] },
    matrix, pixelEvidence, fontEvidence, downloads, finalFrames, consoleErrors: errors, failedRequests, unhandledRejections,
    jpegWrittenOnlyAfterAllAssertionsPassed,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, sha256: sha(captures.get(file)), bytes: captures.get(file).length })) : [],
  };
  await writeFile(path.join(OUT, "phase5ah-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AH report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

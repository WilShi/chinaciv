// Full Phase 5T real-Chromium acceptance. JPEGs persist only after every assertion and decode check passes.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5t");
const worldSource = JSON.parse(readFileSync(path.join(ROOT, "web/data/world.json"), "utf8"));
const sourceRing = worldSource.geography.find((feature) => feature.id === "100000_JD").inset[0];
const results = [], captures = new Map(), errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => { const port = socket.address().port; socket.close(() => resolve(port)); });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser;

function installCanvasProbe() {
  const probe = window.__phase5t = { texts: [], strokes: [], fills: [], roundRects: [], arcs: [] };
  const paths = new WeakMap();
  const pathPrototype = globalThis.Path2D?.prototype;
  if (pathPrototype) {
    for (const [method, opcode] of [["moveTo", "M"], ["lineTo", "L"], ["closePath", "C"]]) {
      const original = pathPrototype[method];
      pathPrototype[method] = function (...args) {
        if (!paths.has(this)) paths.set(this, []);
        paths.get(this).push(opcode === "C" ? ["C"] : [opcode, ...args]);
        return original.apply(this, args);
      };
    }
  }
  const transform = (ctx) => { const m = ctx.getTransform(); return [m.a, m.b, m.c, m.d, m.e, m.f]; };
  for (const prototype of [globalThis.CanvasRenderingContext2D?.prototype, globalThis.OffscreenCanvasRenderingContext2D?.prototype]) {
    if (!prototype || prototype.__phase5tFull) continue;
    Object.defineProperty(prototype, "__phase5tFull", { value: true });
    const fillText = prototype.fillText;
    prototype.fillText = function (value, x, y, ...rest) {
      probe.texts.push({ text: String(value), x, y, font: this.font, fontPx: Number(this.font.match(/([\d.]+)px/)?.[1]), alpha: this.globalAlpha, fillStyle: String(this.fillStyle), transform: transform(this), canvasWidth: this.canvas.width, canvasHeight: this.canvas.height, map: this.canvas.id === "map" });
      return fillText.call(this, value, x, y, ...rest);
    };
    for (const [method, key] of [["stroke", "strokes"], ["fill", "fills"]]) {
      const original = prototype[method];
      prototype[method] = function (path, ...rest) {
        if (path && paths.has(path)) probe[key].push({ ops: paths.get(path).map((op) => [...op]), lineWidth: this.lineWidth, screenLineWidth: this.lineWidth * Math.hypot(...transform(this).slice(0, 2)), dash: this.getLineDash(), strokeStyle: String(this.strokeStyle), fillStyle: String(this.fillStyle), alpha: this.globalAlpha, transform: transform(this), map: this.canvas.id === "map" });
        return path === undefined ? original.call(this) : original.call(this, path, ...rest);
      };
    }
    const roundRect = prototype.roundRect;
    prototype.roundRect = function (x, y, width, height, ...rest) {
      probe.roundRects.push({ x, y, width, height, map: this.canvas.id === "map" });
      return roundRect.call(this, x, y, width, height, ...rest);
    };
    const arc = prototype.arc;
    prototype.arc = function (x, y, radius, ...rest) {
      if (this.canvas.id === "map") probe.arcs.push({ x, y, radius });
      return arc.call(this, x, y, radius, ...rest);
    };
  }
}

const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
};
async function ready(page) {
  for (let i = 0; i < 80; i++) {
    try { const response = await page.request.get(base); if (response.ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForTimeout(450);
}
const capture = async (page, name, clip = null) => captures.set(name, await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled", ...(clip ? { clip } : {}) }));
const boundaryStrokes = (page) => page.evaluate(() => window.__phase5t.strokes.filter((stroke) => stroke.ops.filter(([op]) => op !== "C").length === 290));
const stats = (stroke) => ({ moves: stroke.ops.filter(([op]) => op === "M").length, lines: stroke.ops.filter(([op]) => op === "L").length, closes: stroke.ops.filter(([op]) => op === "C").length });
const isTenOpen = (stroke) => { const s = stats(stroke); return s.moves === 10 && s.lines === 280 && s.closes === 0; };
const isSource = (stroke) => stroke.ops[0]?.[0] === "M" && Math.abs(stroke.ops[0][1] - sourceRing[0][0]) < 1e-6 && Math.abs(stroke.ops[0][2] - sourceRing[0][1]) < 1e-6;
const conservesSource = (stroke) => {
  const actual = stroke.ops.filter(([op]) => op !== "C").map(([, x, y]) => [x, y]);
  return actual.length === 290 && actual.every((point, i) => Math.abs(point[0] - sourceRing[i][0]) < 1e-6 && Math.abs(point[1] - sourceRing[i][1]) < 1e-6);
};
const styleAlpha = (style) => { const match = style.match(/rgba\([^)]*,\s*([\d.]+)\)$/); return match ? Number(match[1]) : 1; };
const saturation = (rgb) => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(1, Math.max(...rgb));
const baselineNames = ["河北省", "山西省", "内蒙古自治区", "辽宁省", "吉林省", "黑龙江省", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省", "河南省", "湖北省", "湖南省", "广东省", "广西壮族自治区", "海南省", "重庆市", "四川省", "贵州省", "云南省", "西藏自治区", "陕西省", "甘肃省", "青海省", "新疆维吾尔自治区"];

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await desktop.addInitScript(installCanvasProbe);
  const page = await desktop.newPage(); watch(page); await ready(page);

  const contract = await page.evaluate(() => {
    const app = window.__app, world = app.data.world, state = world.states.findIndex((entry) => entry.fips === "710000");
    const cells = world.owner.flatMap((owner, cell) => owner === state ? [cell] : []);
    return { states: world.states.length, features: world.geography.length, cells, covers: cells.map((cell) => world.cover[cell]), elevations: cells.map((cell) => world.elev[cell]), hint: world.states[state].label_hint, gdp: app.data.states[state].gdp, population: app.data.states[state].population, hainanRings: world.geography.find((feature) => feature.id === "460000").inset.length };
  });
  check("protected 34 provinces / 35 features / Taiwan 24 cells / Hainan 129 inset rings survive", contract.states === 34 && contract.features === 35 && contract.cells.length === 24 && contract.hainanRings === 129, { ...contract, cells: undefined, covers: undefined, elevations: undefined });
  check("Taiwan cover, GDP and population remain null rather than zero", contract.covers.every((value) => value === null) && contract.elevations.every((value) => value != null) && contract.gdp === null && contract.population === null, { covers: contract.covers, gdp: contract.gdp, population: contract.population });

  const texts = await page.evaluate(() => window.__phase5t.texts);
  const taiwanTexts = texts.filter((record) => record.text === "台湾省").map((record) => ({ ...record, effectiveAlpha: record.alpha * styleAlpha(record.fillStyle) }));
  const visibleTaiwan = taiwanTexts.filter((record) => record.fontPx >= 12 && record.effectiveAlpha >= 0.55 && record.transform[4] >= 0 && record.transform[5] >= 40 && record.transform[4] <= record.canvasWidth && record.transform[5] <= record.canvasHeight);
  check("default 1440×900 Canvas including detached caches actually contains visible 台湾省", visibleTaiwan.length > 0, taiwanTexts);
  const hintScreen = await page.evaluate((hint) => window.__app.cam.toScreen(...hint), contract.hint);
  check("Taiwan label uses source label_hint at a visible default-screen position", visibleTaiwan.some((record) => Math.hypot(record.transform[4] - 160 - hintScreen[0], record.transform[5] - 160 - hintScreen[1]) < 25) && hintScreen[0] > 0 && hintScreen[0] < 1440 && hintScreen[1] > 40 && hintScreen[1] < 900, { hintScreen, visibleTaiwan });
  const names = new Set(texts.map((record) => record.text));
  check("all 27 baseline province labels survive and Taiwan is additional", baselineNames.every((name) => names.has(name)) && names.has("台湾省"), { missing: baselineNames.filter((name) => !names.has(name)), taiwan: names.has("台湾省") });

  const pixels = await page.evaluate(() => {
    const app = window.__app, canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
    const state = app.data.world.states.findIndex((entry) => entry.fips === "710000");
    return app.data.world.owner.flatMap((owner, cell) => {
      if (owner !== state) return [];
      const [x, y] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return [];
      return [{ cell, pixel: [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3), model: app.w.terrainColors[cell] }];
    });
  });
  const pixelSaturation = pixels.reduce((sum, row) => sum + saturation(row.pixel), 0) / Math.max(1, pixels.length);
  const modelMatches = pixels.filter((row) => Math.hypot(...row.pixel.map((value, k) => value - row.model[k])) < 32).length;
  check("real Taiwan pixels are visibly non-grey and match the elevation-only model fallback", pixels.length >= 20 && pixelSaturation >= 0.36 && modelMatches >= 18, { samples: pixels.length, pixelSaturation, modelMatches, pixels });

  const boundary = await boundaryStrokes(page), worldPaths = boundary.filter(isSource), insetPaths = boundary.filter((stroke) => !isSource(stroke));
  check("Canvas boundary has exactly ten open segments in both main-world and inset paths", worldPaths.length > 0 && insetPaths.length > 0 && boundary.every(isTenOpen), boundary.map((stroke) => ({ ...stats(stroke), source: isSource(stroke), dash: stroke.dash, lineWidth: stroke.lineWidth })));
  check("main-world path conserves all 290 source points without cross-gap joins or closePath diagonal", worldPaths.some(conservesSource) && worldPaths.every(isTenOpen), worldPaths.map(stats));
  check("desktop inset boundary is solid with lineWidth ≥2 CSS px", insetPaths.length > 0 && insetPaths.every((stroke) => stroke.dash.length === 0 && stroke.lineWidth >= 2 && stroke.alpha >= 0.9), insetPaths.map((stroke) => ({ lineWidth: stroke.lineWidth, dash: stroke.dash, alpha: stroke.alpha })));
  const closedIslands = await page.evaluate(() => window.__phase5t.fills.filter((fill) => fill.ops.filter(([op]) => op !== "C").length === 722).map((fill) => ({
    moves: fill.ops.filter(([op]) => op === "M").length,
    lines: fill.ops.filter(([op]) => op === "L").length,
    closes: fill.ops.filter(([op]) => op === "C").length,
  })));
  check("all 129 non-boundary island/reef polygons still close and fill", closedIslands.some((path) => path.moves === 129 && path.closes === 129), closedIslands);

  check("inset title is unified as 南海诸岛", names.has("南海诸岛") && !names.has("南海插图"), [...names].filter((name) => name.includes("南海")));
  check("inset has 500 km scale and real Hainan/Taiwan/surrounding provincial coast references", names.has("500 km") && await page.evaluate(() => ["460000", "710000", "440000", "450000", "350000"].every((id) => window.__app.china.insetMeta?.references?.includes(`${id}:main`))), await page.evaluate(() => window.__app.china.insetMeta?.references || null));
  const desktopFrames = await page.evaluate(() => window.__phase5t.roundRects.filter((rect) => rect.map && rect.width >= 100 && rect.width <= 240 && rect.height >= 140 && rect.height <= 280));
  check("desktop inset implements the evaluated 220×260 layout inside the viewport", desktopFrames.some((rect) => rect.width === 220 && rect.height === 260 && rect.x >= 0 && rect.y >= 40 && rect.x + rect.width <= 1440 && rect.y + rect.height <= 900), desktopFrames);
  check("sub-pixel island/reef geometry gets a minimum visible marker without source edits", await page.evaluate(() => window.__app.china.insetMeta?.minIslandPx >= 1.25 && window.__phase5t.arcs.some((arc) => arc.radius * 2 >= window.__app.china.insetMeta.minIslandPx)), await page.evaluate(() => ({ minimum: window.__app.china.insetMeta?.minIslandPx || null, markers: window.__phase5t.arcs.length })));
  await capture(page, "phase5t-national-desktop.jpg");
  const layout = await page.evaluate(() => window.__app.china.insetMeta);
  if (layout && !layout.hidden) await capture(page, "phase5t-south-china-sea-inset.jpg", { x: layout.x0, y: layout.y0, width: layout.width, height: layout.height });
  else check("inset exposes its actual layout for a verified close-up capture", false);

  await page.locator("#search-input").fill("台湾省"); await page.locator("#search-input").press("Enter"); await page.waitForSelector('#city-panel[data-kind="state"]');
  const panel = await page.locator("#city-panel").innerText();
  check("Taiwan detail visibly says 台湾省资料暂缺", panel.includes("台湾省") && panel.includes("台湾省资料暂缺"), panel);
  check("Taiwan detail retains null GDP/population and never converts them to zero", await page.locator('[data-gdp=""], [data-population=""]').count() === 2 && await page.locator('[data-gdp="0"], [data-population="0"]').count() === 0 && panel.includes("– / 未覆盖") && panel.includes("暂无数据"), panel);
  await page.keyboard.press("Escape");

  await page.evaluate(() => window.__app.flyTo(3900, 4400, 0.55, 0)); await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(400);
  const mainView = await page.evaluate(() => {
    const app = window.__app, ring = app.data.world.geography.find((feature) => feature.id === "100000_JD").inset[0];
    const visible = ring.map(([x, y]) => app.cam.toScreen(x, y)).filter(([x, y]) => x >= 0 && x < innerWidth - 240 && y >= 40 && y < innerHeight);
    const islands = app.data.world.geography.find((feature) => feature.id === "460000").inset.flatMap((ring) => {
      const x = ring.reduce((sum, point) => sum + point[0], 0) / ring.length, y = ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
      return [app.cam.toScreen(x, y)];
    }).filter(([x, y]) => x >= 0 && x < innerWidth && y >= 40 && y < innerHeight);
    return { scale: app.cam.scale, visibleBoundaryPoints: visible.length, visibleIslands: islands.length, firstVisible: visible[0] || null };
  });
  const movedBoundary = await boundaryStrokes(page);
  check("main-map South China Sea reuses the same ten open segments after a real camera move", mainView.visibleBoundaryPoints > 10 && mainView.visibleIslands > 5 && movedBoundary.filter(isSource).some((stroke) => isTenOpen(stroke) && conservesSource(stroke)), mainView);
  let linePixel = { found: false, samples: 0 };
  if (mainView.firstVisible) linePixel = await page.evaluate(([x, y]) => {
    const ctx = document.getElementById("map").getContext("2d"); let found = false, samples = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const p = ctx.getImageData(Math.round(x + dx), Math.round(y + dy), 1, 1).data; samples++; if (p[3] && p[0] > 150 && p[1] > 115 && p[2] < 180 && p[0] > p[2] + 25) found = true; }
    return { found, samples };
  }, mainView.firstVisible);
  check("main-map South China Sea has real non-ocean line pixels inside the viewport", linePixel.found && mainView.visibleIslands > 5, { linePixel, mainView });
  await capture(page, "phase5t-main-south-china-sea.jpg");
  const oldScale = await page.evaluate(() => window.__app.cam.scale); await page.keyboard.press("+"); await page.waitForTimeout(450);
  check("keyboard zoom performs a real South China Sea view change", await page.evaluate((scale) => window.__app.cam.scale > scale, oldScale));
  const oldX = await page.evaluate(() => window.__app.cam.x); await page.mouse.move(700, 520); await page.mouse.down(); await page.mouse.move(610, 520, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400);
  check("mouse drag really pans and redraws the shared South China Sea geometry", Math.abs(await page.evaluate(() => window.__app.cam.x) - oldX) > 1 && (await boundaryStrokes(page)).filter(isSource).some(isTenOpen), { oldX, newX: await page.evaluate(() => window.__app.cam.x) });

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await mobileContext.addInitScript(installCanvasProbe);
  const mobile = await mobileContext.newPage(); watch(mobile); await ready(mobile);
  check("390×844 mobile has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const mobileBoundary = await boundaryStrokes(mobile), mobileInset = mobileBoundary.filter((stroke) => !isSource(stroke));
  check("mobile inset has exactly ten solid open segments with readable line width", mobileInset.length > 0 && mobileInset.every((stroke) => isTenOpen(stroke) && stroke.dash.length === 0 && stroke.lineWidth >= 1.5), mobileInset.map((stroke) => ({ ...stats(stroke), dash: stroke.dash, lineWidth: stroke.lineWidth })));
  const mobileTexts = await mobile.evaluate(() => window.__phase5t.texts);
  check("mobile inset retains 南海诸岛 and 500 km scale", mobileTexts.some((record) => record.text === "南海诸岛" && record.fontPx >= 10) && mobileTexts.some((record) => record.text === "500 km"), mobileTexts.filter((record) => record.text.includes("南海") || record.text.includes("km")));
  const mobileFrames = await mobile.evaluate(() => window.__phase5t.roundRects.filter((rect) => rect.map && rect.width >= 100 && rect.width <= 180 && rect.height >= 140 && rect.height <= 220));
  check("mobile inset fits right edge, clears top bar and leaves the main map usable", mobileFrames.some((rect) => rect.width >= 132 && rect.height >= 176 && rect.x >= 0 && rect.y >= 40 && rect.x + rect.width <= 390 && rect.y + rect.height <= 500), mobileFrames);
  await capture(mobile, "phase5t-mobile.jpg"); await mobileContext.close();
  check("desktop/mobile Chromium has zero console errors and failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  check("acceptance runner completed without operational exceptions", false, String(error?.stack || error));
}

let jpeg = [];
if (!results.some((result) => !result.pass)) {
  check("exactly four real JPEG captures are ready", captures.size === 4, [...captures.keys()]);
  const decoder = await browser.newPage();
  for (const [name, body] of captures) {
    const decoded = await decoder.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0); const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonblank = 0; const colors = new Set();
      for (let i = 0; i < data.length; i += 400) { if (data[i + 3] && (data[i] || data[i + 1] || data[i + 2])) nonblank++; colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`); }
      return { width: image.naturalWidth, height: image.naturalHeight, nonblank, uniqueColors: colors.size };
    }, body.toString("base64"));
    const ok = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && decoded.width >= 200 && decoded.height >= 200 && decoded.nonblank > 20 && decoded.uniqueColors > 20;
    check(`JPEG ${name} decodes and is nonblank with a verified hash`, ok, { bytes: body.length, ...decoded });
    if (!ok) break;
    jpeg.push({ file: name, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), decoded });
  }
  await decoder.close();
}
const failed = results.filter((result) => !result.pass);
await mkdir(OUT, { recursive: true });
if (!failed.length) for (const row of jpeg) {
  const body = captures.get(row.file); await writeFile(path.join(OUT, row.file), body);
  const diskHash = createHash("sha256").update(readFileSync(path.join(OUT, row.file))).digest("hex");
  if (diskHash !== row.sha256) throw new Error(`saved JPEG hash mismatch: ${row.file}`);
}
const report = { phase: "Phase 5T", browser: browser?.version() || null, viewport: { desktop: [1440, 900], mobile: [390, 844] }, assertions: results.length, passed: results.filter((result) => result.pass).length, failed: failed.length, consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failed.length, jpeg: failed.length ? [] : jpeg, results };
await writeFile(path.join(OUT, "phase5t-drawing-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`Phase 5T drawing Chromium: ${report.passed}/${report.assertions} assertions passed; ${report.jpeg.length} JPEG written`);
await browser?.close(); server.kill("SIGTERM");
if (failed.length) process.exitCode = 1;

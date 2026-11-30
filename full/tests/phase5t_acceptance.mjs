// Phase 5T real-Chromium drawing acceptance. All canvases, including detached render caches, are probed.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5t");
const results = [];
const captures = new Map();
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: !!ok, evidence });
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.on("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});

function installCanvasProbe() {
  const text = [], strokes = [];
  const pathOps = new WeakMap();
  let canvasSequence = 0;
  const canvasIds = new WeakMap();
  const canvasId = (canvas) => {
    if (!canvasIds.has(canvas)) canvasIds.set(canvas, `canvas-${++canvasSequence}`);
    return canvasIds.get(canvas);
  };
  window.__phase5t = { text, strokes, pathOps, canvasId };
  const fillAlpha = (style) => {
    if (typeof style !== "string") return 1;
    const match = style.match(/rgba\([^)]*?,\s*([\d.]+)\)$/);
    return match ? Number(match[1]) : 1;
  };
  const instrument = (prototype) => {
    if (!prototype || prototype.__phase5tInstrumented) return;
    Object.defineProperty(prototype, "__phase5tInstrumented", { value: true });
    const originalFillText = prototype.fillText;
    prototype.fillText = function (value, x, y, ...rest) {
      const transform = this.getTransform();
      text.push({
        text: String(value), x, y, font: this.font, fontPx: Number.parseFloat(this.font.match(/([\d.]+)px/)?.[1] || this.font),
        globalAlpha: this.globalAlpha, fillStyle: String(this.fillStyle), fillAlpha: fillAlpha(String(this.fillStyle)),
        canvasId: canvasId(this.canvas), connected: !!this.canvas.isConnected,
        canvasWidth: this.canvas.width, canvasHeight: this.canvas.height,
        transform: [transform.a, transform.b, transform.c, transform.d, transform.e, transform.f],
      });
      return originalFillText.call(this, value, x, y, ...rest);
    };
    const originalStroke = prototype.stroke;
    prototype.stroke = function (path, ...rest) {
      if (path && pathOps.has(path)) {
        const transform = this.getTransform();
        const ops = pathOps.get(path);
        strokes.push({
          canvasId: canvasId(this.canvas), connected: !!this.canvas.isConnected,
          lineWidth: this.lineWidth, screenLineWidth: this.lineWidth * Math.hypot(transform.a, transform.b),
          dash: this.getLineDash(), strokeStyle: String(this.strokeStyle), globalAlpha: this.globalAlpha,
          moveTo: ops.filter((op) => op[0] === "M").length,
          lineTo: ops.filter((op) => op[0] === "L").length,
          closePath: ops.filter((op) => op[0] === "C").length,
          points: ops.filter((op) => op[0] !== "C").map((op) => [op[1], op[2]]), ops,
        });
      }
      return arguments.length ? originalStroke.call(this, path, ...rest) : originalStroke.call(this);
    };
  };
  instrument(globalThis.CanvasRenderingContext2D?.prototype);
  instrument(globalThis.OffscreenCanvasRenderingContext2D?.prototype);
  const pathPrototype = globalThis.Path2D?.prototype;
  if (pathPrototype) {
    for (const [method, opcode] of [["moveTo", "M"], ["lineTo", "L"], ["closePath", "C"]]) {
      const original = pathPrototype[method];
      pathPrototype[method] = function (...args) {
        if (!pathOps.has(this)) pathOps.set(this, []);
        pathOps.get(this).push(opcode === "C" ? ["C"] : [opcode, ...args]);
        return original.apply(this, args);
      };
    }
  }
}

const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
const errors = [], failedRequests = [];
let browser, failure = null;
const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
};
// This focused probe is assertion-only. phase5t_drawing_acceptance.mjs owns the four decoded JPEG deliverables.
const jpeg = async () => {};
const ready = async (page) => {
  for (let i = 0; i < 60; i++) {
    try { const response = await page.request.get(base); if (response.ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForTimeout(400);
};
const visibleTaiwanText = (calls) => calls.filter((call) => call.text === "台湾省" && call.fontPx >= 12 && call.globalAlpha > 0 && call.fillAlpha >= 0.75 && call.x >= 0 && call.y >= 0 && call.x <= call.canvasWidth && call.y <= call.canvasHeight);

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  watch(page);
  await page.addInitScript(installCanvasProbe);
  await ready(page);

  const defaultLabels = await page.evaluate(() => ({
    calls: window.__phase5t.text,
    camera: { x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale, fitScale: window.__app.cam.fitScale },
    labels: window.__app.w.stateLabels.map((label) => ({ ...label, fips: window.__app.w.raw.states[label.state].fips })),
  }));
  const taiwanCalls = visibleTaiwanText(defaultLabels.calls);
  check("default nationwide view actually fillText draws visible 台湾省 on visible or detached canvases", taiwanCalls.length > 0, {
    taiwanCalls,
    taiwanLabel: defaultLabels.labels.find((label) => label.fips === "710000"),
    uniqueText: [...new Set(defaultLabels.calls.map((call) => call.text))],
    camera: defaultLabels.camera,
  });

  const stateNames = defaultLabels.calls.filter((call) => call.fontPx >= 8 && call.globalAlpha > 0).map((call) => call.text);
  const baselineNames = ["河北省", "山西省", "内蒙古自治区", "辽宁省", "吉林省", "黑龙江省", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省", "河南省", "湖北省", "湖南省", "广东省", "广西壮族自治区", "海南省", "重庆市", "四川省", "贵州省", "云南省", "西藏自治区", "陕西省", "甘肃省", "青海省", "新疆维吾尔自治区"];
  check("all 27 baseline province names survive and 台湾省 is added", baselineNames.every((name) => stateNames.includes(name)) && stateNames.includes("台湾省"), { missing: baselineNames.filter((name) => !stateNames.includes(name)), stateNames: [...new Set(stateNames)] });
  check("South China Sea inset uses the mandated 南海诸岛 title", stateNames.includes("南海诸岛") && !stateNames.includes("南海插图"), [...new Set(stateNames)]);

  const protectedData = await page.evaluate(() => {
    const app = window.__app, world = app.data.world;
    const index = world.states.findIndex((state) => state.fips === "710000");
    const cells = world.owner.flatMap((owner, cell) => owner === index ? [cell] : []);
    const statistics = app.data.states.find((state) => state.fips === "710000");
    return {
      states: world.states.length, features: world.geography.length, cells: cells.length,
      covers: cells.map((cell) => world.cover[cell]), elevations: cells.map((cell) => world.elev[cell]),
      hint: world.states[index].label_hint, gdp: statistics?.gdp, population: statistics?.population,
      hainanRings: world.geography.find((feature) => feature.id === "460000").inset.length,
      boundaryPoints: world.geography.find((feature) => feature.id === "100000_JD").inset[0].length,
      hongKong: world.geography.some((feature) => feature.id === "810000" && feature.kind === "province"),
      macau: world.geography.some((feature) => feature.id === "820000" && feature.kind === "province"),
    };
  });
  check("protected 34 provinces / 35 features / Taiwan 24 null-cover cells / 129 island rings remain intact", protectedData.states === 34 && protectedData.features === 35 && protectedData.cells === 24 && protectedData.covers.every((value) => value === null) && protectedData.elevations.every((value) => value !== null) && protectedData.hainanRings === 129 && protectedData.boundaryPoints === 290 && protectedData.hongKong && protectedData.macau, protectedData);
  check("Taiwan GDP and population stay null rather than becoming zero", protectedData.gdp === null && protectedData.population === null, protectedData);

  const taiwanLabel = defaultLabels.labels.find((label) => label.fips === "710000");
  const taiwanLabelScreen = await page.evaluate(() => {
    const app = window.__app, state = app.data.world.states.find((entry) => entry.fips === "710000");
    return app.cam.toScreen(...state.label_hint);
  });
  check("Taiwan label is the full province name at the reviewed source label_hint and on screen", taiwanLabel.required && taiwanLabel.text === "台湾省" && taiwanLabel.x === protectedData.hint[0] && taiwanLabel.y === protectedData.hint[1] && taiwanLabel.angle === 0 && taiwanLabelScreen.every((value) => Number.isFinite(value)) && taiwanLabelScreen[0] > 0 && taiwanLabelScreen[0] < 1440 && taiwanLabelScreen[1] > 52 && taiwanLabelScreen[1] < 900, { taiwanLabel, taiwanLabelScreen });

  const boundaryStrokes = await page.evaluate(() => window.__phase5t.strokes.filter((stroke) => stroke.moveTo === 10 && stroke.lineTo === 280 && stroke.points.length === 290));
  const segmentCounts = (stroke) => {
    const counts = [];
    for (const op of stroke.ops) {
      if (op[0] === "M") counts.push(1);
      else if (op[0] === "L" && counts.length) counts[counts.length - 1]++;
    }
    return counts;
  };
  const expectedCounts = [23, 23, 23, 26, 29, 23, 29, 35, 41, 38];
  const boundaryEvidence = boundaryStrokes.map((stroke) => ({ canvasId: stroke.canvasId, connected: stroke.connected, closePath: stroke.closePath, dash: stroke.dash, screenLineWidth: stroke.screenLineWidth, counts: segmentCounts(stroke) }));
  check("real main and inset Canvas strokes each contain exactly ten independent solid visible segments", boundaryStrokes.length >= 2 && boundaryStrokes.some((stroke) => stroke.connected) && boundaryStrokes.some((stroke) => !stroke.connected) && boundaryStrokes.every((stroke) => stroke.closePath === 0 && stroke.dash.length === 0 && stroke.screenLineWidth >= 1.99 && expectedCounts.every((count, index) => segmentCounts(stroke)[index] === count)), boundaryEvidence);

  const taiwanPixels = await page.evaluate(() => {
    const app = window.__app, world = app.data.world, index = world.states.findIndex((state) => state.fips === "710000");
    const canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
    return world.owner.flatMap((owner, cell) => {
      if (owner !== index) return [];
      const [x, y] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
      const pixel = Array.from(ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data);
      const model = app.w.terrainColors[cell];
      return [{ cell, x, y, pixel, model, delta: Math.max(...model.map((value, channel) => Math.abs(value - pixel[channel]))) }];
    });
  });
  const matchingPixels = taiwanPixels.filter((sample) => sample.delta <= 4);
  const actualGreen = taiwanPixels.filter((sample) => sample.pixel[1] > sample.pixel[0] + 2 && sample.pixel[1] > sample.pixel[2] + 12 && Math.max(...sample.pixel.slice(0, 3)) - Math.min(...sample.pixel.slice(0, 3)) >= 24);
  check("real default-view Taiwan pixels are green/non-grey and match the elevation-only model fallback", taiwanPixels.length === 24 && matchingPixels.length >= 16 && actualGreen.length >= 16 && taiwanPixels.every((sample) => sample.model[1] > sample.model[0] + 2), { samples: taiwanPixels.length, matching: matchingPixels.length, actualGreen: actualGreen.length, pixels: taiwanPixels });

  const inset = await page.evaluate(() => {
    const meta = window.__app.china.insetMeta;
    return { title: meta.title, compact: meta.compact, x0: meta.x0, y0: meta.y0, width: meta.width, height: meta.height, scale: meta.scale, sourceBounds: meta.sourceBounds, screenBounds: meta.screenBounds, counts: meta.boundarySegments.map((segment) => segment.length), minIslandPx: meta.minIslandPx, scaleBar: meta.scaleBar, references: meta.references, namedIslands: meta.namedIslands };
  });
  check("desktop 南海诸岛 inset has real Hainan/Taiwan references, scale, ten segments and minimum island strokes", inset.title === "南海诸岛" && !inset.compact && inset.width === 220 && inset.height === 260 && ["460000:main", "710000:main", "440000:main", "450000:main", "350000:main"].every((reference) => inset.references.includes(reference)) && inset.counts.join(",") === expectedCounts.join(",") && inset.scale > 0 && inset.scaleBar.kilometres === 500 && inset.scaleBar.pixels > 10 && inset.minIslandPx >= 1.5 && inset.screenBounds.every(Number.isFinite) && inset.namedIslands.includes("钓鱼岛") && inset.namedIslands.includes("赤尾屿"), inset);
  check("inset actually labels Diaoyu, Chiwei, Hainan, Taiwan and the scale", ["钓鱼岛", "赤尾屿", "海南岛", "台湾岛"].every((text) => stateNames.includes(text)) && stateNames.some((text) => text === "500 km" || text.startsWith("500 km ·")), [...new Set(stateNames)]);

  const gapPixels = await page.evaluate(async () => {
    const { openBoundaryPath, splitBoundaryRing, SOUTH_CHINA_SEA_GAP_KM } = await import("./js/app/china.js");
    const ring = window.__app.data.world.geography.find((feature) => feature.id === "100000_JD").inset[0];
    const segments = splitBoundaryRing(ring, SOUTH_CHINA_SEA_GAP_KM);
    const xs = ring.map((point) => point[0]), ys = ring.map((point) => point[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys), maxX = Math.max(...xs), maxY = Math.max(...ys);
    const scale = Math.min(160 / (maxX - minX), 240 / (maxY - minY));
    const project = ([x, y]) => [20 + (x - minX) * scale, 20 + (y - minY) * scale];
    const canvas = document.createElement("canvas"); canvas.width = 200; canvas.height = 280;
    const ctx = canvas.getContext("2d");
    const path = openBoundaryPath([ring], project);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.setLineDash([]); ctx.stroke(path);
    const alpha = (point) => { const [x, y] = project(point); return ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data[3]; };
    const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const gaps = segments.slice(1).map((segment, index) => ({ from: segments[index].at(-1), to: segment[0] }));
    gaps.push({ from: ring.at(-1), to: ring[0], historicClosePath: true });
    const gapResults = gaps.map((gap) => ({ ...gap, alpha: alpha(midpoint(gap.from, gap.to)) }));
    const visibleResults = segments.map((segment) => {
      let best = [segment[0], segment[1]], length = 0;
      for (let i = 1; i < segment.length; i++) {
        const d = Math.hypot(segment[i][0] - segment[i - 1][0], segment[i][1] - segment[i - 1][1]);
        if (d > length) { best = [segment[i - 1], segment[i]]; length = d; }
      }
      return { alpha: alpha(midpoint(...best)), sourceLengthKm: length };
    });
    return { gapResults, visibleResults };
  });
  check("real Canvas pixels leave all nine gaps and the historic 1625 km closePath diagonal unpainted", gapPixels.gapResults.length === 10 && gapPixels.gapResults.every((sample) => sample.alpha === 0), gapPixels.gapResults);
  check("real Canvas pixels paint every one of the ten intended solid segments", gapPixels.visibleResults.length === 10 && gapPixels.visibleResults.every((sample) => sample.alpha > 0), gapPixels.visibleResults);

  await jpeg(page, "phase5t-desktop-national.jpg");
  await jpeg(page, "phase5t-south-china-sea.jpg", { clip: { x: inset.x0, y: inset.y0, width: inset.width, height: inset.height } });

  const strokeCountBeforePan = await page.evaluate(() => {
    const count = window.__phase5t.strokes.length;
    window.__app.cam.centerOn(3900, 5200);
    window.__app.requestDraw();
    return count;
  });
  await page.waitForFunction(() => document.getElementById("map").dataset.inset === "main");
  await page.waitForTimeout(300);
  const mainSouth = await page.evaluate((before) => {
    const app = window.__app;
    const hainan = app.data.world.geography.find((feature) => feature.id === "460000");
    const points = hainan.inset.map((ring) => [ring.reduce((sum, point) => sum + point[0], 0) / ring.length, ring.reduce((sum, point) => sum + point[1], 0) / ring.length]);
    const visibleIslands = points.map((point) => app.cam.toScreen(...point)).filter(([x, y]) => x >= 0 && x <= app.cam.w && y >= 52 && y <= app.cam.h).length;
    return {
      x: app.cam.x, y: app.cam.y, worldH: app.cam.worldH, sourceBottom: app.china.mainBounds[3],
      inset: document.getElementById("map").dataset.inset, hidden: app.china.insetMeta.hidden, visibleIslands,
      strokes: window.__phase5t.strokes.slice(before).filter((stroke) => stroke.moveTo === 10 && stroke.lineTo === 280).map((stroke) => ({ closePath: stroke.closePath, dash: stroke.dash, width: stroke.screenLineWidth })),
    };
  }, strokeCountBeforePan);
  check("bounded main-map southward pan draws the same ten segments and real islands without inset occlusion", mainSouth.y === 5200 && mainSouth.worldH >= mainSouth.sourceBottom && mainSouth.inset === "main" && mainSouth.hidden && mainSouth.visibleIslands > 5 && mainSouth.strokes.length > 0 && mainSouth.strokes.every((stroke) => stroke.closePath === 0 && stroke.dash.length === 0 && stroke.width >= 1.99), mainSouth);
  const boundedY = await page.evaluate(() => { const app = window.__app; app.cam.centerOn(3900, 1e9); const y = app.cam.y; app.home(); return { y, worldH: app.cam.worldH }; });
  check("southward camera domain is bounded rather than infinite", boundedY.y === boundedY.worldH, boundedY);
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.waitForTimeout(250);

  await page.evaluate(() => window.__app.selectState("710000", { fly: false }));
  await page.waitForSelector('#city-panel[data-kind="state"] .cp-name');
  const taiwanPanel = await page.locator("#city-panel").evaluate((panel) => ({ title: panel.querySelector(".cp-name").textContent, text: panel.innerText, gdp: panel.querySelector("[data-gdp]")?.dataset.gdp, population: panel.querySelector("[data-population]")?.dataset.population }));
  check("Taiwan remains a selectable province with explicit missing-data note and null values", taiwanPanel.title === "台湾省" && taiwanPanel.text.includes("台湾省资料暂缺") && taiwanPanel.gdp === "" && taiwanPanel.population === "", taiwanPanel);
  await page.keyboard.press("Escape");

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const mobile = await mobileContext.newPage();
  watch(mobile);
  await mobile.addInitScript(installCanvasProbe);
  await ready(mobile);
  const mobileText = await mobile.evaluate(() => window.__phase5t.text);
  const mobileTaiwan = visibleTaiwanText(mobileText);
  check("390px default nationwide view also fillText-draws visible 台湾省 on all canvases", mobileTaiwan.length > 0, mobileTaiwan);
  check("390px view retains mandated inset and important island/scale text", ["南海诸岛", "钓鱼岛", "赤尾屿", "海南岛", "台湾岛"].every((text) => mobileText.some((call) => call.text === text)) && mobileText.some((call) => call.text.includes("500 km")), [...new Set(mobileText.map((call) => call.text))]);
  const mobileDrawing = await mobile.evaluate(() => {
    const app = window.__app, meta = app.china.insetMeta;
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      meta: { compact: meta.compact, x0: meta.x0, y0: meta.y0, width: meta.width, height: meta.height, counts: meta.boundarySegments.map((segment) => segment.length), scaleBar: meta.scaleBar, minIslandPx: meta.minIslandPx },
      strokes: window.__phase5t.strokes.filter((stroke) => stroke.moveTo === 10 && stroke.lineTo === 280).map((stroke) => ({ connected: stroke.connected, closePath: stroke.closePath, dash: stroke.dash, width: stroke.screenLineWidth })),
    };
  });
  check("390px inset is in bounds with ten solid, non-closed, visible-width segments", !mobileDrawing.overflow && mobileDrawing.meta.compact && mobileDrawing.meta.x0 >= 0 && mobileDrawing.meta.x0 + mobileDrawing.meta.width <= 390 && mobileDrawing.meta.counts.join(",") === expectedCounts.join(",") && mobileDrawing.meta.scaleBar.kilometres === 500 && mobileDrawing.meta.minIslandPx >= 1.3 && mobileDrawing.strokes.length >= 2 && mobileDrawing.strokes.every((stroke) => stroke.closePath === 0 && stroke.dash.length === 0 && stroke.width >= 1.99), mobileDrawing);
  await jpeg(mobile, "phase5t-mobile-national.jpg");
  await mobileContext.close();

  check("desktop and mobile have zero console errors and zero failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  await mkdir(OUT, { recursive: true });
  for (const [name, bytes] of captures) await writeFile(path.join(OUT, name), bytes);
} catch (error) {
  failure = error;
} finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "phase5t-focused-browser-red.json" : "phase5t-focused-browser.json"), JSON.stringify({ phase: "5T", status: failure ? "failed" : "pass", viewport: { desktop: [1440, 900], mobile: [390, 844] }, assertions: results.length, passed: results.filter((result) => result.pass).length, results, errors, failedRequests, jpeg: [], failure: failure ? String(failure) : null }, null, 2));
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
if (failure) throw failure;
console.log(`Phase 5T Chromium: ${results.filter((result) => result.pass).length}/${results.length} PASS; console errors=${errors.length}; failed resources=${failedRequests.length}`);

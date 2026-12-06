// Phase 6B real-Chromium network, portrait-framing, first-frame overflow cue and label acceptance.
// JPEG files are persisted only after every assertion, decode, hash and nonblank check passes.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase6b");
const results = [], captures = new Map(), errors = [], failedRequests = [], dataResponses = [];
let initialNetwork = [], finalLabelEvidence = null;
const pendingBodies = new Set();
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
  const probe = window.__phase6b = { labels: [], images: [], epoch: 0, mapBlits: 0, lastMapSource: null, captureRaster: false };
  const sourceTexts = new WeakMap();
  const targets = new Set(["新疆维吾尔自治区", "新疆", "黑龙江省", "黑龙江", "内蒙古自治区", "内蒙古", "台湾省"]);
  for (const prototype of [globalThis.CanvasRenderingContext2D?.prototype, globalThis.OffscreenCanvasRenderingContext2D?.prototype]) {
    if (!prototype || prototype.__phase6bProbe) continue;
    Object.defineProperty(prototype, "__phase6bProbe", { value: true });
    const fillText = prototype.fillText;
    prototype.fillText = function (value, x, y, ...rest) {
      const text = String(value), m = this.getTransform();
      let width = 0;
      try { width = this.measureText(text).width; } catch {}
      const record = {
        text, x, y, width, font: this.font, fontPx: Number(this.font.match(/([\d.]+)px/)?.[1] || 0),
        spacing: Number.parseFloat(this.letterSpacing) || 0, align: this.textAlign,
        transform: [m.a, m.b, m.c, m.d, m.e, m.f], canvasWidth: this.canvas.width, canvasHeight: this.canvas.height,
        map: this.canvas.id === "map", epoch: probe.epoch, canvas: this.canvas, rasterChanged: 0, rasterSamples: [],
      };
      let rasterBox = null, before = null;
      if (probe.captureRaster && targets.has(text) && width > 0) {
        const left = this.textAlign === "center" ? x - width / 2 : this.textAlign === "right" ? x - width : x;
        const pad = 5, fontPx = record.fontPx || 16;
        const points = [[left - pad, y - fontPx], [left + width + pad, y - fontPx], [left - pad, y + fontPx], [left + width + pad, y + fontPx]]
          .map(([px, py]) => [m.a * px + m.c * py + m.e, m.b * px + m.d * py + m.f]);
        const x0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p[0])) - 2)), y0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1])) - 2));
        const x1 = Math.min(this.canvas.width, Math.ceil(Math.max(...points.map((p) => p[0])) + 2)), y1 = Math.min(this.canvas.height, Math.ceil(Math.max(...points.map((p) => p[1])) + 2));
        if (x1 > x0 && y1 > y0) { rasterBox = { x0, y0, w: x1 - x0, h: y1 - y0 }; before = this.getImageData(x0, y0, x1 - x0, y1 - y0).data; }
      }
      const result = fillText.call(this, text, x, y, ...rest);
      if (rasterBox) {
        const { x0, y0, w, h } = rasterBox, after = this.getImageData(x0, y0, w, h).data;
        const stride = Math.max(1, Math.floor(w * h / 160));
        for (let i = 0; i < after.length; i += 4) {
          if (Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]) < 24) continue;
          record.rasterChanged++;
          if (record.rasterChanged % stride === 0 && record.rasterSamples.length < 90) {
            const at = i / 4;
            record.rasterSamples.push({ x: x0 + at % w, y: y0 + Math.floor(at / w), rgb: [after[i], after[i + 1], after[i + 2]] });
          }
        }
      }
      probe.labels.push(record);
      if (!sourceTexts.has(this.canvas)) sourceTexts.set(this.canvas, []);
      sourceTexts.get(this.canvas).push(text);
      return result;
    };
    const drawImage = prototype.drawImage;
    prototype.drawImage = function (source, ...args) {
      if (this.canvas.id === "map" && args.length >= 4) {
        const [x, y, width, height] = args.slice(-4), m = this.getTransform();
        if (source.width >= innerWidth && source.height >= innerHeight) {
          probe.mapBlits++; probe.lastMapSource = source; probe.lastMapBlitEpoch = probe.epoch;
        }
        probe.images.push({
          rect: [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f, width * Math.hypot(m.a, m.b), height * Math.hypot(m.c, m.d)],
          sourceWidth: source.width, sourceHeight: source.height, texts: (sourceTexts.get(source) || []).slice(-40), epoch: probe.epoch,
        });
      }
      return drawImage.call(this, source, ...args);
    };
  }
}

async function resetStableMapProbe(page) {
  await page.evaluate(() => {
    const p = window.__phase6b;
    p.epoch++; p.labels.length = 0; p.images.length = 0; p.mapBlits = 0; p.lastMapSource = null; p.captureRaster = true;
    window.__app.invalidate();
  });
  await page.waitForFunction(() => {
    const p = window.__phase6b;
    return p.mapBlits > 0 && p.lastMapBlitEpoch === p.epoch && !window.__app.cam.moving;
  });
  await page.waitForTimeout(120);
}

const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
};
const watchData = (page) => page.on("response", (response) => {
  if (new URL(response.url()).origin !== base || !new URL(response.url()).pathname.startsWith("/data/")) return;
  const promise = (async () => {
    let decodedBytes = 0;
    try { decodedBytes = (await response.body()).length; } catch {}
    const headers = await response.allHeaders();
    dataResponses.push({
      url: response.url(), path: new URL(response.url()).pathname, status: response.status(), headers,
      compressedBytes: Number(headers["content-length"] || 0), decodedBytes,
      encoding: headers["content-encoding"] || "identity",
    });
  })();
  pendingBodies.add(promise); promise.finally(() => pendingBodies.delete(promise));
});
async function syncResourceTimings(page) {
  const timings = await page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => new URL(entry.name).pathname.startsWith("/data/")).map((entry) => ({
    url: entry.name, encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize, transferSize: entry.transferSize,
  })));
  for (const row of dataResponses) {
    const timing = timings.find((entry) => entry.url === row.url && entry.decodedBodySize > 0);
    if (timing) {
      row.decodedBytes = timing.decodedBodySize;
      row.encodedTimingBytes = timing.encodedBodySize;
      row.resourceTransferBytes = timing.transferSize;
      row.sizeMethod = "PerformanceResourceTiming decodedBodySize/encodedBodySize, cross-checked with Content-Length";
    }
  }
  return timings;
}
async function ready(page) {
  for (let i = 0; i < 100; i++) {
    try { const response = await page.request.get(base); if (response.ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForTimeout(500);
}
const capture = async (page, name) => captures.set(name, await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
const intersects = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

async function mobileMetrics(page) {
  return page.evaluate(() => {
    const app = window.__app, canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
    const world = app.data.world, w = app.w, dpr = canvas.width / innerWidth;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const projected = [], matched = [];
    for (let cell = 0; cell < world.owner.length; cell++) {
      if (world.owner[cell] < 0) continue;
      const [x, y] = app.cam.toScreen(w.grid.cx(cell), w.grid.cy(cell));
      projected.push(y);
      if (x < 0 || x >= innerWidth || y < 40 || y >= innerHeight - 56) continue;
      const px = Math.round(x * dpr), py = Math.round(y * dpr), at = (py * canvas.width + px) * 4, expected = w.terrainColors[cell];
      const distance = Math.hypot(pixels[at] - expected[0], pixels[at + 1] - expected[1], pixels[at + 2] - expected[2]);
      if (distance < 55) matched.push({ cell, x, y });
    }
    const minMatched = Math.min(...matched.map((row) => row.y)), maxMatched = Math.max(...matched.map((row) => row.y));
    const minProjected = Math.min(...projected), maxProjected = Math.max(...projected);
    const pixelHeight = maxMatched - minMatched + 1;
    const projectedHeight = Math.min(innerHeight - 56, maxProjected) - Math.max(40, minProjected);
    return {
      method: "Canvas getImageData at real owned-cell centres, matched to the current terrain RGB (<55 Euclidean), intersected with the unobstructed y=40..H-56 region",
      viewport: [innerWidth, innerHeight], camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, fitScale: app.cam.fitScale },
      matchedCellCentres: matched.length, pixelBounds: [minMatched, maxMatched], effectiveMapPixelHeight: pixelHeight,
      effectiveMapPixelRatio: pixelHeight / innerHeight, projectedLandHeight: projectedHeight, projectedLandRatio: projectedHeight / innerHeight,
      visibleArea: app.visibleArea(), horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    };
  });
}

async function labelEvidence(page) {
  return page.evaluate(() => {
    const bounds = (record) => {
      const [a, b, c, d, e, f] = record.transform;
      // Canvas letterSpacing adds a trailing advance. Remove it from the visual glyph box; retain one pixel
      // for the stroke instead of using a symmetric estimate that falsely extends both sides.
      const anchor = record.x;
      const left = record.align === "center" ? anchor - record.width / 2 : record.align === "right" || record.align === "end" ? anchor - record.width : anchor;
      const right = left + Math.max(0, record.width - record.spacing), top = record.y - record.fontPx * 0.58, bottom = record.y + record.fontPx * 0.58;
      const ox = record.map ? 0 : record.canvasWidth > innerWidth ? (record.canvasWidth - innerWidth) / 2 : 0;
      const oy = record.map ? 0 : record.canvasHeight > innerHeight ? (record.canvasHeight - innerHeight) / 2 : 0;
      const points = [[left, top], [right, top], [left, bottom], [right, bottom]].map(([x, y]) => [a * x + c * y + e - ox, b * x + d * y + f - oy]);
      return [Math.min(...points.map((p) => p[0])) - 1, Math.min(...points.map((p) => p[1])) - 1, Math.max(...points.map((p) => p[0])) + 1, Math.max(...points.map((p) => p[1])) + 1];
    };
    const probe = window.__phase6b, map = document.getElementById("map"), mapCtx = map.getContext("2d");
    const mapPixels = mapCtx.getImageData(0, 0, map.width, map.height).data;
    const records = probe.labels.filter((record) => record.epoch === probe.epoch).map((record, index) => {
      const { canvas, rasterSamples, ...serial } = record;
      const onFinalCache = canvas === probe.lastMapSource;
      const onFinalComposite = record.map && (window.__app.china.mobileCriticalLabels || []).some((p) => p.text === record.text && p.finalComposite);
      const ox = (record.canvasWidth - innerWidth) / 2, oy = (record.canvasHeight - innerHeight) / 2;
      const jpegSamples = [];
      let visibleMatches = 0;
      for (const sample of rasterSamples) {
        const x = Math.round(sample.x - ox), y = Math.round(sample.y - oy);
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
        const at = (y * map.width + x) * 4;
        const distance = Math.hypot(mapPixels[at] - sample.rgb[0], mapPixels[at + 1] - sample.rgb[1], mapPixels[at + 2] - sample.rgb[2]);
        if (distance <= 24) visibleMatches++;
        jpegSamples.push({ x, y, rgb: sample.rgb });
      }
      return { ...serial, index, bounds: bounds(record), onFinalCache, onFinalComposite,
        raster: { changed: record.rasterChanged, visibleMatches, onscreenSamples: jpegSamples.length, visibleRatio: visibleMatches / Math.max(1, jpegSamples.length), jpegSamples } };
    });
    const pick = (names) => records.filter((record) => (record.onFinalCache || record.onFinalComposite) && names.includes(record.text)).sort((a, b) => b.index - a.index)[0] || null;
    const selected = {
      xinjiang: pick(["新疆维吾尔自治区", "新疆"]), heilongjiang: pick(["黑龙江省", "黑龙江"]),
      innerMongolia: pick(["内蒙古自治区", "内蒙古"]), taiwan: pick(["台湾省"]),
    };
    const citySprites = probe.images.filter((image) => image.epoch === probe.epoch && image.sourceWidth < 300 && image.sourceHeight < 100 && image.texts.length && image.rect[2] < 300 && image.rect[3] < 100);
    const inner = selected.innerMongolia?.bounds;
    const collisions = inner ? citySprites.filter((image) => inner[0] < image.rect[0] + image.rect[2] && image.rect[0] < inner[2] && inner[1] < image.rect[1] + image.rect[3] && image.rect[1] < inner[3]) : [];
    return { epoch: probe.epoch, mapBlits: probe.mapBlits, selected, citySpriteCount: citySprites.length, innerMongoliaCityCollisions: collisions,
      targetRecords: records.filter((record) => ["新疆维吾尔自治区", "新疆", "黑龙江省", "黑龙江", "内蒙古自治区", "内蒙古", "台湾省"].includes(record.text)).map((record) => ({ text: record.text, index: record.index, epoch: record.epoch, onFinalCache: record.onFinalCache, rasterChanged: record.rasterChanged, canvasWidth: record.canvasWidth, canvasHeight: record.canvasHeight })),
      provinceLabelCount: new Set(records.filter((record) => (record.onFinalCache || record.onFinalComposite) && /省|自治区|新疆$|黑龙江$|内蒙古$/.test(record.text)).map((record) => record.text)).size };
  });
}

async function fadePixelDifference(page) {
  const before = await page.locator("#topbar").screenshot({ type: "png" });
  // Keep layout identical: only the cue's paint is removed. display:none would create a false positive by shifting flex content.
  const style = await page.addStyleTag({ content: "#topbar::after, .topbar-fade-r { visibility: hidden !important; opacity: 0 !important; }" });
  const without = await page.locator("#topbar").screenshot({ type: "png" });
  await style.evaluate((node) => node.remove());
  return page.evaluate(async ([a64, b64]) => {
    const decode = async (base64) => {
      const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0); return ctx.getImageData(0, 0, canvas.width, canvas.height);
    };
    const a = await decode(a64), b = await decode(b64), startX = Math.max(0, a.width - 34);
    let changed = 0, channelDelta = 0;
    for (let y = 0; y < a.height; y++) for (let x = startX; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      const delta = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      if (delta > 6) changed++;
      channelDelta += delta;
    }
    return { width: a.width, height: a.height, testedRightEdgePx: 34, changedPixels: changed, channelDelta };
  }, [before.toString("base64"), without.toString("base64")]);
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage(); watch(page); watchData(page); await ready(page);
  await Promise.all([...pendingBodies]);
  await syncResourceTimings(page);
  initialNetwork = dataResponses.map((row) => ({ ...row }));
  const initialPaths = initialNetwork.map((row) => row.path);
  const initialCompressedBytes = initialNetwork.reduce((sum, row) => sum + row.compressedBytes, 0);
  const mainSource = await readFile(path.join(ROOT, "web/js/main.js"), "utf8");
  const eager = mainSource.match(/const EAGER_DATA\s*=\s*\[([^\]]*)\]/s)?.[1] || "";
  check("admin_areas and land_cover are removed from EAGER_DATA", !/["'](?:admin_areas|land_cover)["']/.test(eager), eager);
  check("default first screen does not request either large map file", !initialPaths.includes("/data/admin_areas.json") && !initialPaths.includes("/data/land_cover.json"), initialPaths);
  check("default /data/ compressed transfer is strictly below 8 MB", initialCompressedBytes > 0 && initialCompressedBytes < 8_000_000, { initialCompressedBytes, responses: dataResponses });
  check("default data files use real gzip with matching decoded bytes", initialNetwork.every((row) => row.encoding === "gzip" && row.compressedBytes < row.decodedBytes), initialNetwork.map((row) => ({ path: row.path, encoding: row.encoding, compressedBytes: row.compressedBytes, decodedBytes: row.decodedBytes })));
  check("large data remain absent, not blanked into null production semantics", await page.evaluate(() => window.__app.data.admin_areas == null && window.__app.data.land_cover == null && window.__app.data.world.states.length === 34), await page.evaluate(() => ({ admin: typeof window.__app.data.admin_areas, land: typeof window.__app.data.land_cover, states: window.__app.data.world.states.length })));
  await capture(page, "phase6b-desktop-default.jpg");

  await page.route("**/data/admin_areas.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 350)); await route.continue(); });
  await page.locator("#btn-advisors").click();
  await page.locator('.adv-tabs [data-adv="explorer"]').click();
  check("Explorer exposes a real loading state while admin geometry is on demand", await page.locator(".adv-loading").isVisible());
  await page.waitForFunction(() => window.__app.data.admin_areas?.areas?.length === 3152 && window.__app.adminAreas?.pathCount === 3152, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector(".adv-main")?.innerText.includes("Explorer"));
  check("Explorer on-demand admin geometry retains 333/2819/23 and Nanjing/Ningbo identities", await page.evaluate(() => {
    const app = window.__app, d = app.data.admin_areas;
    const nanjing = d.areas.find((row) => row.adcode === "320100"), ningbo = d.areas.find((row) => row.adcode === "330200");
    return d.coverage.prefecture.included === 333 && d.coverage.county.included === 2819 && d.coverage.missing_counties === 23 && nanjing?.source_vertex_count > 0 && ningbo?.source_vertex_count > 0 && app.data.cities.some((c) => c.id === "ne-1159151385" && c.official_city?.adcode === "320100") && app.data.cities.some((c) => c.id === "ne-1159149925" && c.official_city?.adcode === "330200");
  }));
  await page.route("**/data/land_cover.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 350)); await route.continue(); });
  await page.locator('.adv-tabs [data-adv="land"]').click();
  check("Land advisor retains its loading state", await page.locator(".adv-loading").isVisible());
  await page.waitForFunction(() => window.__app.data.land_cover?.status === "partial_phase_5w" && document.querySelector("[data-tree-lens]"), { timeout: 30000 });
  check("Land advisor renders real scoped data instead of an empty shell", await page.locator("[data-landcover-scope]").innerText() !== "" && await page.locator("[data-landcover-province]").count() === 21);
  await page.locator("[data-tree-lens]").click();
  check("on-demand tree lens retains protected Nanjing/Ningbo values", await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover;
    const nj = app.data.cities.find((c) => c.id === "ne-1159151385"), nb = app.data.cities.find((c) => c.id === "ne-1159149925");
    return app.state.lens?.id === "landcover_tree_share" && app.state.lens.values[nj.cell] === d.cells[String(nj.cell)].class_shares["10"] && app.state.lens.values[nb.cell] === d.cells[String(nb.cell)].class_shares["10"];
  }));
  await page.locator(".adv-close").click();
  await page.evaluate(() => window.__app.setMode("city", { id: "ne-1159151385" }));
  await page.waitForSelector(".cv-name"); await page.locator('[data-tab="landcover"]').click();
  await page.waitForSelector('[data-city-landcover="ne-1159151385"]');
  check("related Nanjing City View works after lazy loading without a duplicate land request", (await page.locator('[data-city-landcover="ne-1159151385"]').innerText()).includes("而非行政市") && dataResponses.filter((row) => row.path === "/data/land_cover.json").length === 1);
  await Promise.all([...pendingBodies]);
  await syncResourceTimings(page);
  const largeRows = dataResponses.filter((row) => ["/data/admin_areas.json", "/data/land_cover.json"].includes(row.path));
  check("each large file is fetched exactly once, only after its feature is opened", ["/data/admin_areas.json", "/data/land_cover.json"].every((path) => dataResponses.filter((row) => row.path === path).length === 1), largeRows);
  const expectedDecoded = {
    "/data/admin_areas.json": (await readFile(path.join(ROOT, "web/data/admin_areas.json"))).byteLength,
    "/data/land_cover.json": (await readFile(path.join(ROOT, "web/data/land_cover.json"))).byteLength,
  };
  check("Resource Timing reports exact compressed and uncompressed bytes for both large responses", largeRows.length === 2 && largeRows.every((row) => row.decodedBytes === expectedDecoded[row.path] && row.encodedTimingBytes === row.compressedBytes && row.compressedBytes < row.decodedBytes), largeRows);
  await desktop.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await mobileContext.addInitScript(installCanvasProbe);
  const mobile = await mobileContext.newPage(); watch(mobile); await ready(mobile);
  const metrics = await mobileMetrics(mobile);
  check("390×844 real terrain pixels occupy at least 70% of screen height", metrics.effectiveMapPixelRatio >= 0.70 && metrics.projectedLandRatio >= 0.70 && metrics.matchedCellCentres > 100, metrics);
  check("portrait cover has no horizontal document overflow and keeps controls usable", !metrics.horizontalOverflow && await mobile.evaluate(() => {
    const ids = ["topbar", "btn-lenses", "btn-minimap"];
    return ids.every((id) => { const el = document.getElementById(id), r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1; });
  }));
  check("mobile South China Sea main/inset layout and Taiwan null contract survive", await mobile.evaluate(() => {
    const app = window.__app, meta = app.china.insetMeta, world = app.data.world, state = world.states.findIndex((entry) => entry.fips === "710000");
    const cells = world.owner.flatMap((owner, cell) => owner === state ? [cell] : []);
    return meta?.compact && meta.x0 >= 0 && meta.y0 >= 40 && meta.x0 + meta.width <= innerWidth && meta.y0 + meta.height <= 500 && cells.length === 24 && cells.every((cell) => world.cover[cell] === null) && world.geography.find((feature) => feature.id === "100000_JD").inset[0].length === 290;
  }), await mobile.evaluate(() => window.__app.china.insetMeta));
  await resetStableMapProbe(mobile);
  const labels = await labelEvidence(mobile); finalLabelEvidence = labels;
  check("Xinjiang, Heilongjiang, Inner Mongolia and Taiwan label boxes are inside the real viewport", Object.values(labels.selected).every((record) => record && record.bounds[0] >= 0 && record.bounds[1] >= 40 && record.bounds[2] <= 390 && record.bounds[3] <= 788), labels.selected);
  check("target labels are rasterized in the exact final map cache and remain visible on Canvas", labels.mapBlits > 0 && Object.values(labels.selected).every((record) => record && (record.onFinalCache || record.onFinalComposite) && record.raster.changed >= 5 && record.raster.onscreenSamples >= 3 && record.raster.visibleRatio >= 0.60), { epoch: labels.epoch, mapBlits: labels.mapBlits, selected: labels.selected });
  check("Inner Mongolia does not overlap a real city-banner sprite", labels.innerMongoliaCityCollisions.length === 0, labels.innerMongoliaCityCollisions);
  check("mobile keeps the required full Taiwan province label and other province labels", labels.selected.taiwan?.text === "台湾省" && labels.provinceLabelCount >= 8, { taiwan: labels.selected.taiwan, provinceLabelCount: labels.provinceLabelCount });
  const finalComposite = await mobile.evaluate(() => {
    const app = window.__app, inset = app.china.insetMeta, placements = app.china.mobileCriticalLabels || [];
    const box = (p) => [p.x - p.width / 2, p.y - p.height / 2, p.x + p.width / 2, p.y + p.height / 2];
    const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const finalTextNames = [...new Set(window.__phase6b.labels.filter((record) => record.map && ["台湾省", "黑龙江"].includes(record.text)).map((record) => record.text))];
    const allClear = placements.length === 2 && placements.every((p) => {
      const b = box(p);
      return p.finalComposite && p.fontPx >= 15 && p.collision === 0 && b[0] >= 0 && b[1] >= 40 && b[2] <= innerWidth && b[3] <= 788 &&
        (!inset || inset.hidden || !overlaps(b, [inset.x0, inset.y0, inset.x0 + inset.width, inset.y0 + inset.height]));
    });
    return { placements, finalTextNames, allClear, inset };
  });
  // Detached-cache fillText alone is insufficient: these plates must be painted on the final visible canvas.
  check("critical mobile labels use final-composite collision-free plates", finalComposite.allClear && finalComposite.finalTextNames.includes("台湾省") && finalComposite.finalTextNames.includes("黑龙江"), finalComposite);
  const beforeFade = await mobile.evaluate(() => ({ scrollLeft: document.getElementById("topbar").scrollLeft, overflow: document.getElementById("topbar").scrollWidth > document.getElementById("topbar").clientWidth + 1, classes: document.getElementById("topbar").className }));
  const fade = await fadePixelDifference(mobile);
  const cue = await mobile.evaluate(() => {
    const el = document.querySelector(".topbar-fade-r"), bar = document.getElementById("topbar");
    if (!el) return null;
    const r = el.getBoundingClientRect(), style = getComputedStyle(el);
    return { left: r.left, right: r.right, width: r.width, height: r.height, opacity: style.opacity, visibility: style.visibility, position: style.position, scrollLeft: bar.scrollLeft };
  });
  check("first-frame right-edge fade is physically visible without any user scroll", beforeFade.scrollLeft === 0 && beforeFade.overflow && fade.changedPixels >= 50 && fade.channelDelta >= 3000 && cue?.position === "fixed" && Math.abs(cue.right - 390) <= 1 && cue.left >= 350 && cue.opacity === "1" && cue.visibility === "visible" && cue.scrollLeft === 0, { beforeFade, fade, cue });
  await capture(mobile, "phase6b-mobile-first-frame-labels.jpg");
  await mobile.evaluate(() => window.__app.flyTo(3411.74, 4973.4, 0.55, 0)); await mobile.waitForFunction(() => !window.__app.cam.moving); await mobile.waitForTimeout(400);
  const movedSouth = await mobile.evaluate((old) => {
    const app = window.__app, ring = app.data.world.geography.find((feature) => feature.id === "100000_JD").inset[0];
    const visibleBoundaryPoints = ring.map(([x, y]) => app.cam.toScreen(x, y)).filter(([x, y]) => x >= 0 && x <= innerWidth && y >= 40 && y <= innerHeight - 56).length;
    return { oldScale: old, scale: app.cam.scale, x: app.cam.x, y: app.cam.y, ringPoints: ring.length, visibleBoundaryPoints, inset: document.getElementById("map").dataset.inset };
  }, metrics.camera.scale);
  // A southward exploration intentionally replaces the inset with the real main-map geometry.
  check("necessary mobile pan/zoom performs a real camera change without mutating protected boundary data", movedSouth.scale > movedSouth.oldScale && movedSouth.ringPoints === 290 && movedSouth.visibleBoundaryPoints > 0 && ["main", "rendered"].includes(movedSouth.inset), movedSouth);
  await capture(mobile, "phase6b-mobile-south-china-sea.jpg");
  await mobileContext.close();

  // Expected 503s in an isolated context verify visible failure states without polluting the zero-error normal run.
  const failureContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await failureContext.route("**/data/admin_areas.json", (route) => route.fulfill({ status: 503, body: "expected test failure" }));
  await failureContext.route("**/data/land_cover.json", (route) => route.fulfill({ status: 503, body: "expected test failure" }));
  const failurePage = await failureContext.newPage(); await ready(failurePage);
  await failurePage.evaluate(() => window.__app.setMode("advisor", { id: "explorer" }));
  await failurePage.waitForFunction(() => document.querySelector(".adv-main")?.innerText.includes("This advisor could not load (data/admin_areas.json: HTTP 503)"));
  check("Explorer has an explicit admin_areas failure state", (await failurePage.locator(".adv-main").innerText()).includes("This advisor could not load (data/admin_areas.json: HTTP 503)"));
  await failureContext.close();
  const landFailureContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await landFailureContext.route("**/data/land_cover.json", (route) => route.fulfill({ status: 503, body: "expected test failure" }));
  const landFailurePage = await landFailureContext.newPage(); await ready(landFailurePage);
  await landFailurePage.evaluate(() => window.__app.setMode("advisor", { id: "land" }));
  await landFailurePage.waitForFunction(() => document.querySelector(".adv-main")?.innerText.includes("This advisor could not load (data/land_cover.json: HTTP 503)"));
  check("Land advisor has an explicit land_cover failure state", (await landFailurePage.locator(".adv-main").innerText()).includes("This advisor could not load (data/land_cover.json: HTTP 503)"));
  await landFailureContext.close();
  check("normal desktop/mobile Chromium has zero console errors and failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  check("Phase 6B acceptance runner completed without operational exceptions", false, String(error?.stack || error));
}

await Promise.all([...pendingBodies]);
let jpeg = [];
if (!results.some((result) => !result.pass)) {
  check("exactly three real quality-90 JPEG captures are ready", captures.size === 3, [...captures.keys()]);
  const decoder = await browser.newPage();
  for (const [name, body] of captures) {
    const labelSpec = name === "phase6b-mobile-first-frame-labels.jpg" && finalLabelEvidence ? Object.fromEntries(Object.entries(finalLabelEvidence.selected).map(([key, record]) => [key, record?.raster.jpegSamples.slice(0, 50) || []])) : null;
    const decoded = await decoder.evaluate(async ({ base64, labelSpec }) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0); const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height), data = pixels.data;
      let nonblank = 0; const colors = new Set();
      for (let i = 0; i < data.length; i += 400) { if (data[i + 3] && (data[i] || data[i + 1] || data[i + 2])) nonblank++; colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`); }
      const labelRaster = {};
      for (const [key, samples] of Object.entries(labelSpec || {})) {
        let matches = 0;
        for (const sample of samples) {
          if (sample.x < 0 || sample.y < 0 || sample.x >= canvas.width || sample.y >= canvas.height) continue;
          const at = (sample.y * canvas.width + sample.x) * 4;
          if (Math.hypot(data[at] - sample.rgb[0], data[at + 1] - sample.rgb[1], data[at + 2] - sample.rgb[2]) <= 60) matches++;
        }
        labelRaster[key] = { matches, samples: samples.length, ratio: matches / Math.max(1, samples.length) };
      }
      return { width: image.naturalWidth, height: image.naturalHeight, nonblank, uniqueColors: colors.size, labelRaster };
    }, { base64: body.toString("base64"), labelSpec });
    const ok = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && decoded.width >= 200 && decoded.height >= 200 && decoded.nonblank > 20 && decoded.uniqueColors > 20;
    check(`JPEG ${name} decodes and is nonblank with a verified hash`, ok, { bytes: body.length, ...decoded });
    if (labelSpec) check("final mobile JPEG retains the exact target-label raster samples", Object.values(decoded.labelRaster).every((row) => row.samples >= 3 && row.ratio >= 0.50), decoded.labelRaster);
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
const report = {
  phase: "Phase 6B", status: failed.length ? "failed" : "pass", browser: browser?.version() || null,
  viewports: { desktop: [1440, 900], mobile: [390, 844] },
  firstScreen: { compressedBytes: initialNetwork.reduce((sum, row) => sum + row.compressedBytes, 0), decodedBytes: initialNetwork.reduce((sum, row) => sum + row.decodedBytes, 0), requests: initialNetwork },
  largeDataOnDemand: dataResponses.filter((row) => ["/data/admin_areas.json", "/data/land_cover.json"].includes(row.path)),
  finalFrame: finalLabelEvidence, staleHistoricalTextAccepted: false,
  assertions: results.length, passed: results.filter((result) => result.pass).length, failed: failed.length,
  consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failed.length,
  jpeg: failed.length ? [] : jpeg, results,
};
await writeFile(path.join(OUT, failed.length ? "phase6b-browser-red.json" : "phase6b-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`Phase 6B Chromium: ${report.passed}/${report.assertions} assertions passed; ${report.jpeg.length} JPEG written`);
await browser?.close(); server.kill("SIGTERM");
if (failed.length) process.exitCode = 1;

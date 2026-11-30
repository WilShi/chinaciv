// Phase 6C real-Chromium seam/product/mobile acceptance. Baseline RED pixels are retained for an honest A/B.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase6c");
const RED = path.join(OUT, "red");
const WRITE_FINAL = process.env.CHINACIV_PHASE6C_FINAL === "1";
const results = [], captures = new Map(), errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: !!ok, evidence });
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser, failure = null, desktopMetrics = null, mobileMetrics = null;
const watch = (page) => {
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
};
async function ready(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function measureVisible(page) {
  return page.evaluate(() => {
    const app = window.__app, canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
    const dpr = canvas.width / innerWidth, W = app.w.raw.width, H = app.w.raw.height;
    const left = app.cam.toScreen(0, H / 2)[0], right = app.cam.toScreen(W, H / 2)[0];
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    function column(x) {
      const out = [0, 0, 0]; let n = 0;
      const px = Math.round(x * dpr);
      for (let y = Math.round(100 * dpr); y < Math.min(canvas.height, Math.round(760 * dpr)); y++) {
        const k = (y * canvas.width + px) * 4;
        if (pixels.data[k + 3] !== 255) continue;
        for (let c = 0; c < 3; c++) out[c] += pixels.data[k + c]; n++;
      }
      return out.map((v) => v / Math.max(1, n));
    }
    function seam(x) {
      const rounded = Math.round(x), profile = [];
      for (let px = rounded - 8; px <= rounded + 8; px++) profile.push({ x: px, rgb: column(px) });
      const at = (dx) => profile[dx + 8].rgb;
      const delta = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      const inside = at(-1), outside = at(1);
      return { requestedX: x, rounded, boundaryStep: delta(inside, outside), localNormalStep: (delta(at(-6), at(-5)) + delta(at(5), at(6))) / 2, leftRightMeanDelta: delta(at(-2), at(2)), profile };
    }
    const fixed = [281, 1320].map(seam);
    return { width: canvas.width, height: canvas.height, dpr, world: { W, H, left, right }, fixed, projected: [seam(left), seam(right)], notice: document.getElementById("phase-notice").innerText };
  });
}
async function measureMobileCanvas(page) {
  return page.evaluate(async () => {
    const { drawStatic } = await import("./js/render/map.js");
    const app = window.__app, w = app.w, canvas = document.createElement("canvas");
    canvas.width = 390; canvas.height = 844;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const W = w.raw.width, H = w.raw.height, margin = 700;
    const s = Math.min(canvas.width / (W + 2 * margin), canvas.height / (H + 2 * margin));
    const vp = { x0: (W - canvas.width / s) / 2, y0: (H - canvas.height / s) / 2, x1: (W + canvas.width / s) / 2, y1: (H + canvas.height / s) / 2, s, dpr: 1 };
    drawStatic(ctx, vp, w, { labels: false, layers: [], edgeFog: true });
    const pixels = ctx.getImageData(0, 0, 390, 844), left = (0 - vp.x0) * s, right = (W - vp.x0) * s;
    const worldTop = (0 - vp.y0) * s, worldBottom = (H - vp.y0) * s;
    const centralY0 = Math.max(0, Math.ceil(worldTop + 260 * s + 2));
    const centralY1 = Math.min(843, Math.floor(worldBottom - 260 * s - 2));
    function seam(x) {
      const rounded = Math.round(x), column = (px, y0 = 230, y1 = 615) => {
        const rgb = [0, 0, 0]; let n = 0;
        for (let y = y0; y < y1; y++) { const k = (y * 390 + px) * 4; for (let c = 0; c < 3; c++) rgb[c] += pixels.data[k + c]; n++; }
        return rgb.map((v) => v / n);
      };
      const a = column(rounded - 1, centralY0, centralY1), b = column(rounded + 1, centralY0, centralY1);
      const fullA = column(rounded - 1), fullB = column(rounded + 1);
      const sampleY = Math.round((centralY0 + centralY1) / 2);
      const rowProfile = [];
      for (let px = rounded - 3; px <= rounded + 3; px++) { const k = (sampleY * 390 + px) * 4; rowProfile.push({ x: px, rgba: [...pixels.data.slice(k, k + 4)] }); }
      const distance = (u, v) => u.reduce((n, value, c) => n + Math.abs(value - v[c]), 0);
      return { x, rounded, centralY0, centralY1, sampleY, rowProfile, rgbLeft: a, rgbRight: b, boundaryStep: distance(a, b), fullHeightStep: distance(fullA, fullB) };
    }
    return { width: 390, height: 844, scale: s, left, right, worldTop, worldBottom, seams: [seam(left), seam(right)] };
  });
}

try {
  await mkdir(RED, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage(); watch(page);
  for (let i = 0; i < 80; i++) { try { const r = await page.request.get(base); if (r.ok()) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  await ready(page);
  // Use a Phase 6C-specific real camera view so the baseline is not a byte-for-byte resend of the Phase 6B
  // default desktop delivery. Both old and new implementations execute this same deterministic move.
  await page.evaluate(() => { const app = window.__app; app.flyTo(app.cam.x + 160, app.cam.y - 80, app.cam.scale, 0); });
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  desktopMetrics = await measureVisible(page);
  captures.set("phase6c-desktop-seam-after.jpg", await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
  check("fixed review columns have no abnormal RGB jump", desktopMetrics.fixed.every((s) => s.boundaryStep <= 6), desktopMetrics.fixed.map(({ profile, ...s }) => s));
  check("desktop world/ocean boundaries have no visible hard RGB step", desktopMetrics.projected.every((s) => s.boundaryStep <= 3), desktopMetrics.projected.map(({ profile, ...s }) => s));
  check("phase notice exposes only the stable product identity", !/Phase\s+\d+/.test(desktopMetrics.notice) && desktopMetrics.notice.includes("ChinaCiv · 中华方略图"), desktopMetrics.notice);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile); await ready(mobile);
  mobileMetrics = await measureMobileCanvas(mobile);
  check("390x844 production Canvas has continuous world/ocean boundaries", mobileMetrics.seams.every((s) => s.boundaryStep <= 3), mobileMetrics);
  check("mobile notice uses the same stable product identity", await mobile.locator("#phase-notice").evaluate((el) => !/Phase\s+\d+/.test(el.innerText) && el.innerText.includes("ChinaCiv · 中华方略图")));
  check("mobile keeps the accepted portrait layout and no overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && !!document.getElementById("map") && window.__app.cam.h === 844));
  captures.set("phase6c-mobile-product.jpg", await mobile.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true }); await mkdir(RED, { recursive: true });
  const metrics = { desktop: desktopMetrics, mobile: mobileMetrics, results, failure };
  if (failure && desktopMetrics) {
    await writeFile(path.join(RED, "current-debug-metrics.json"), JSON.stringify(metrics, null, 2) + "\n");
    if (captures.has("phase6c-desktop-seam-after.jpg")) await writeFile(path.join(RED, "current-debug.jpg"), captures.get("phase6c-desktop-seam-after.jpg"));
    let baselineExists = false;
    try { await readFile(path.join(RED, "seam-before-metrics.json")); baselineExists = true; } catch {}
    if (!baselineExists) {
      await writeFile(path.join(RED, "seam-before-metrics.json"), JSON.stringify(metrics, null, 2) + "\n");
      if (captures.has("phase6c-desktop-seam-after.jpg")) await writeFile(path.join(RED, "phase6c-desktop-seam-before.jpg"), captures.get("phase6c-desktop-seam-after.jpg"));
    }
  }
  const saved = [];
  if (!failure && WRITE_FINAL) {
    const baselineMetrics = JSON.parse(await readFile(path.join(RED, "seam-before-metrics.json"), "utf8"));
    await copyFile(path.join(RED, "phase6c-desktop-seam-before.jpg"), path.join(OUT, "phase6c-desktop-seam-before.jpg"));
    const before = await readFile(path.join(OUT, "phase6c-desktop-seam-before.jpg")); saved.push({ file: "phase6c-desktop-seam-before.jpg", bytes: before.length });
    for (const [name, body] of captures) { await writeFile(path.join(OUT, name), body); saved.push({ file: name, bytes: body.length }); }
    await writeFile(path.join(OUT, "seam-after-metrics.json"), JSON.stringify({ ...metrics, before: baselineMetrics.desktop }, null, 2) + "\n");
  }
  const report = { phase: "Phase 6C", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results };
  await writeFile(path.join(failure ? RED : OUT, failure ? "phase6c-browser-red.json" : WRITE_FINAL ? "phase6c-browser-report.json" : "phase6c-browser-preview.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 6C Chromium: ${report.passed}/${report.assertions}; ${saved.length} final JPEG; ${failure ? "RED" : "PASS"}`);
  await browser?.close(); server.kill("SIGTERM");
}

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ad");
const NANJING = "ne-1159151385";
const jpegNames = [
  "phase5ad-desktop-advisor-share.jpg", "phase5ad-desktop-cityview-download.jpg",
  "phase5ad-mobile-clipboard-fallback.jpg", "phase5ad-mobile-final-map.jpg",
];
const downloadNames = {
  advisor: "phase5ad-advisor-nbs-resources.png",
  city: "phase5ad-cityview-nanjing-geography.png",
  mobile: "phase5ad-mobile-nanjing-tree-share.png",
};
const results = [], captures = new Map(), finalFrames = [], downloads = [];
const consoleErrors = [], unhandledRejections = [], failedRequests = [];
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
await Promise.all([...jpegNames, ...Object.values(downloadNames)].map((name) => unlink(path.join(OUT, name)).catch(() => {})));

async function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
  await page.exposeFunction(`__phase5adRejection_${label}`, (reason) => unhandledRejections.push({ label, reason: String(reason) }));
  await page.addInitScript((name) => window.addEventListener("unhandledrejection", (event) => window[`__phase5adRejection_${name}`](event.reason)), label);
  await page.addInitScript(() => {
    window.__clipboardMode = "success";
    window.__legacyCopyMode = true;
    window.__clipboardWrites = [];
    window.__legacyWrites = [];
    window.__shareText = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      async writeText(text) {
        window.__clipboardWrites.push(text);
        if (window.__clipboardMode !== "success") throw new Error("Phase 5AD clipboard denial");
      },
    } });
    document.execCommand = (command) => {
      if (command !== "copy") return false;
      window.__legacyWrites.push(document.querySelector("textarea")?.value || "");
      return window.__legacyCopyMode;
    };
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.width === 1600 && this.canvas.height === 900) window.__shareText.push(String(text));
      return fillText.call(this, text, ...args);
    };
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(120);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function waitCity(page) {
  await page.waitForFunction((id) => window.__app.mode === "city" && window.__app.cityView.city?.id === id, NANJING);
  await page.waitForSelector(`[data-city-landcover="${NANJING}"]`, { timeout: 15000 });
  await settle(page);
}
async function openShare(page) {
  if (!(await page.locator("#share-pop").isVisible())) await page.locator("#btn-share").click();
  await page.waitForFunction(() => !document.getElementById("share-pop").hidden);
}
async function mapFrame(page) {
  return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png")));
}
async function stableMap(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 35 && stable < 3; i++) {
    current = await mapFrame(page);
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 3) await page.waitForTimeout(80);
  }
  check("live map reaches a stable frame without perpetual animation", stable >= 3);
  return current;
}
async function liveState(page) {
  const state = await page.evaluate(() => {
    const app = window.__app;
    return {
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, moving: app.cam.moving, panX: app.cam.pan.x, panY: app.cam.pan.y },
      city: app.state.selectedCity?.id || null, state: app.state.selectedState, lens: app.state.lens?.id || null,
      resources: app.state.showResources, resourceFilter: app.state.resourceFilter || null,
      highlight: app.state.highlight ? { cells: [...app.state.highlight.cells || []], cities: [...app.state.highlight.cities || []] } : null,
      mode: app.mode, hash: location.hash, cacheSignature: app.cacheSignature(),
      layers: app.staticLayers().map((layer) => ({ id: layer.id, snapshot: layer.snapshot !== false })),
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
  state.map = sha(state.map);
  return state;
}
async function installSnapshotProbes(page) {
  await page.evaluate(() => {
    const app = window.__app;
    window.__snapshotProbe = { staticLive: 0, staticSnapshot: 0, excludedStaticSnapshot: 0, overlayLive: 0, overlaySnapshot: 0, excludedOverlaySnapshot: 0, highOverlaySnapshot: 0 };
    window.__snapshotProbeOffs = [
      app.registerStaticLayer({ id: "phase5ad-static-included", z: 1, visible: () => true, draw(ctx, vp, w, options) {
        if (options.snapshot) window.__snapshotProbe.staticSnapshot++; else window.__snapshotProbe.staticLive++;
      } }),
      app.registerStaticLayer({ id: "phase5ad-static-excluded", z: 1, snapshot: false, visible: () => true, draw(ctx, vp, w, options) {
        if (options.snapshot) window.__snapshotProbe.excludedStaticSnapshot++;
      } }),
      app.registerOverlay({ id: "phase5ad-overlay-included", z: 50, snapshot: true, space: "world", draw(ctx, cam) {
        if (cam === app.cam) window.__snapshotProbe.overlayLive++; else window.__snapshotProbe.overlaySnapshot++;
      } }),
      app.registerOverlay({ id: "phase5ad-overlay-excluded", z: 51, snapshot: false, space: "world", draw(ctx, cam) {
        if (cam !== app.cam) window.__snapshotProbe.excludedOverlaySnapshot++;
      } }),
      app.registerOverlay({ id: "phase5ad-overlay-high-ui", z: 120, snapshot: true, space: "screen", draw(ctx, cam) {
        if (cam !== app.cam) window.__snapshotProbe.highOverlaySnapshot++;
      } }),
    ];
  });
  await settle(page);
  await stableMap(page);
}
async function removeSnapshotProbes(page) {
  await page.evaluate(() => {
    for (const off of window.__snapshotProbeOffs || []) off();
    delete window.__snapshotProbeOffs;
  });
  await settle(page);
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
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
      colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++; min = Math.min(min, value); max = Math.max(max, value);
    }
    const mean = sum / n;
    return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
      variance: square / n - mean * mean, range: max - min,
      map: fingerprint(0, 0, 1600, 782), caption: fingerprint(0, 782, 1600, 900),
      lowerRight: fingerprint(1220, 500, 1580, 770) };
  }, bytes.toString("base64"));
}
async function referenceFingerprint(page, { withoutHighlight = false } = {}) {
  return page.evaluate(async (dropHighlight) => {
    const { composeImage } = await import("./js/app/share.js");
    const app = window.__app, highlight = app.state.highlight;
    if (dropHighlight) app.state.highlight = null;
    const canvas = composeImage(app.shareInfo());
    app.state.highlight = highlight;
    const context = canvas.getContext("2d"), pixels = context.getImageData(0, 0, 1600, 782).data;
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
async function downloadImage(page, key, expected) {
  await openShare(page);
  const before = await liveState(page);
  check(`${key} download starts from the asserted selection/lens/layer/highlight state`, Object.entries(expected.state).every(([name, value]) => JSON.stringify(before[name]) === JSON.stringify(value)), before);
  const probesBefore = await page.evaluate(() => ({ ...window.__snapshotProbe }));
  await page.evaluate(() => { window.__shareText = []; });
  const event = page.waitForEvent("download");
  await page.locator('[data-act="image"]').click();
  const download = await event;
  const file = downloadNames[key], target = path.join(OUT, file);
  await download.saveAs(target);
  await page.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已保存"));
  const bytes = await readFile(target), filename = download.suggestedFilename();
  check(`${key} real download has a safe readable ChinaCiv/lens/place filename`, filename === expected.filename, { filename, expected: expected.filename });
  check(`${key} real download is a PNG with 1600x900 IHDR and nonzero bytes`, bytes.length > 10000
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.subarray(12, 16).toString() === "IHDR"
    && bytes.readUInt32BE(16) === 1600 && bytes.readUInt32BE(20) === 900 && await download.failure() === null, { bytes: bytes.length });
  const decoded = await decodePNG(page, bytes);
  check(`${key} decoded PNG and caption are nonblank, colourful and nonuniform`, decoded.width === 1600 && decoded.height === 900
    && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && decoded.map.nonblank > 1000
    && decoded.caption.nonblank > 1000 && decoded.lowerRight.nonblank > 100, decoded);
  const text = await page.evaluate(() => [...window.__shareText]);
  check(`${key} caption records actual Chinese lens/place/credit/local-site text`, expected.text.every((value) => text.some((line) => line.includes(value)))
    && text.some((line) => line.includes("CHINACIV")) && text.some((line) => line.includes("真实数据"))
    && text.some((line) => line.includes("ChinaCiv · 本地技术演示")) && !text.some((line) => line.includes("Phase 3")), text);
  const reference = await referenceFingerprint(page);
  check(`${key} downloaded map pixels exactly match a fresh composition of the same live state`, reference === decoded.map.hash, { reference, downloaded: decoded.map.hash });
  if (before.highlight?.cells?.length) {
    const without = await referenceFingerprint(page, { withoutHighlight: true });
    check(`${key} actual map includes the current highlight rather than ignoring it`, without !== reference, { withHighlight: reference, withoutHighlight: without });
  }
  const after = await liveState(page);
  check(`${key} download preserves live camera/selection/lens/layers/highlight/cache/final frame`, JSON.stringify(after) === JSON.stringify(before), { before, after });
  const probesAfter = await page.evaluate(() => ({ ...window.__snapshotProbe }));
  check(`${key} snapshot includes opted-in static/low overlays and excludes UI/high layers`, probesAfter.staticSnapshot > probesBefore.staticSnapshot
    && probesAfter.overlaySnapshot > probesBefore.overlaySnapshot && probesAfter.excludedStaticSnapshot === 0
    && probesAfter.excludedOverlaySnapshot === 0 && probesAfter.highOverlaySnapshot === 0, { before: probesBefore, after: probesAfter });
  const row = { key, file, suggestedFilename: filename, bytes: bytes.length, sha256: sha(bytes), decoded, captionText: text,
    liveState: after, snapshotProbes: { before: probesBefore, after: probesAfter } };
  downloads.push(row);
  return row;
}
function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app, pop = document.getElementById("share-pop"), rect = pop.getBoundingClientRect();
    const url = pop.querySelector(".sp-url"), land = document.querySelector("[data-city-landcover]");
    return {
      width: innerWidth, height: innerHeight, mode: app.mode, city: app.cityView.city?.id || app.state.selectedCity?.id || null,
      lens: app.state.lens?.id || null, resources: app.state.showResources,
      highlight: app.state.highlight ? [...app.state.highlight.cells || []] : [], hash: location.hash,
      share: { open: !pop.hidden, expanded: document.getElementById("btn-share").getAttribute("aria-expanded"),
        status: pop.querySelector(".sp-status")?.textContent || "", urlVisible: !!url && !url.hidden, url: url?.value || "",
        rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } },
      advisor: document.querySelector(".adv-tabs [aria-selected=true]")?.dataset.adv || null,
      landcover: land ? { id: land.dataset.cityLandcover, cell: land.dataset.cell, valid: land.dataset.validSamples } : null,
      scrollWidth: document.documentElement.scrollWidth, map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
async function captureFinal(page, name) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const probe = await browser.newPage();
  for (let i = 0; i < 50; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  const desktop = await desktopContext.newPage(); await watch(desktop, "desktop"); await ready(desktop);
  await installSnapshotProbes(desktop);
  const social = await desktop.evaluate(() => ({ og: !!document.querySelector('meta[property="og:image"]'), twitter: !!document.querySelector('meta[name="twitter:card"]') }));
  const ogBytes = await readFile(path.join(ROOT, "web/og-image.png"));
  check("social-card scope is honestly absent and existing OG asset remains 1440x900", !social.og && !social.twitter
    && ogBytes.readUInt32BE(16) === 1440 && ogBytes.readUInt32BE(20) === 900, { ...social, width: ogBytes.readUInt32BE(16), height: ogBytes.readUInt32BE(20) });

  await desktop.locator("#btn-advisors").click();
  await desktop.locator('.adv-tabs [data-adv="economy"]').click();
  await desktop.locator('[data-socio-metric="nbs_gdp"]').click();
  await desktop.evaluate(() => {
    window.__app.setLens("nbs_gdp_2024");
    window.__app.setShowResources(true);
    window.__app.setHighlight({ cells: new Set([8635]) });
  });
  await settle(desktop);
  check("Advisor state uses the real NBS lens, resource layer and Nanjing highlight", await desktop.evaluate(() => window.__app.mode === "advisor"
    && window.__app.state.lens?.id === "nbs_gdp_2024" && window.__app.state.showResources && window.__app.state.highlight?.cells.has(8635)),
  await desktop.evaluate(() => ({ mode: window.__app.mode, lens: window.__app.state.lens?.id, resources: window.__app.state.showResources,
    highlight: window.__app.state.highlight ? [...window.__app.state.highlight.cells || []] : null,
    active: document.querySelector('.adv-tabs [aria-selected="true"]')?.dataset.adv })));
  await openShare(desktop);
  check("share button/dialog expose controls, name, expanded state and initial focus", await desktop.evaluate(() => {
    const button = document.getElementById("btn-share"), pop = document.getElementById("share-pop");
    return button.getAttribute("aria-controls") === "share-pop" && button.getAttribute("aria-expanded") === "true"
      && pop.getAttribute("role") === "dialog" && pop.getAttribute("aria-label") === "分享" && document.activeElement === pop.querySelector('[data-act="copy"]');
  }));
  await desktop.locator('[data-act="image"]').focus(); await desktop.keyboard.press("Tab");
  check("Tab wraps the last action to the first inside share", await desktop.evaluate(() => document.activeElement === document.querySelector('[data-act="copy"]')));
  await desktop.keyboard.press("Shift+Tab");
  check("Shift-Tab wraps the first action to the last inside share", await desktop.evaluate(() => document.activeElement === document.querySelector('[data-act="image"]')));
  await desktop.locator('[data-act="copy"]').click();
  await desktop.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已复制"));
  check("Clipboard API success flushes and copies the exact current NBS/Advisor deep link", await desktop.evaluate(() => location.hash.includes("lens=nbs_gdp_2024")
    && location.hash.includes("advisor=economy") && window.__clipboardWrites.at(-1) === location.href && document.querySelector(".sp-url").hidden), await desktop.evaluate(() => location.href));
  await desktop.evaluate(() => { window.__clipboardMode = "denied"; window.__legacyCopyMode = true; });
  await desktop.locator('[data-act="copy"]').click();
  await desktop.waitForFunction(() => window.__legacyWrites.length === 1);
  check("Clipboard API rejection falls back to execCommand with the same current URL", await desktop.evaluate(() => window.__legacyWrites.at(-1) === location.href
    && document.querySelector(".sp-status").textContent.includes("已复制") && document.querySelector(".sp-url").hidden));
  await desktop.evaluate(() => { window.__legacyCopyMode = false; });
  await desktop.locator('[data-act="copy"]').click();
  await desktop.waitForFunction(() => !document.querySelector(".sp-url").hidden);
  check("double clipboard failure selects the complete URL and never reports success", await desktop.evaluate(() => {
    const input = document.querySelector(".sp-url"), status = document.querySelector(".sp-status").textContent;
    return input.value === location.href && document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === input.value.length && !status.includes("已复制");
  }));
  await desktop.locator(".sp-url").focus(); await desktop.keyboard.press("Tab");
  check("visible fallback URL participates in the focus boundary", await desktop.evaluate(() => document.activeElement === document.querySelector('[data-act="copy"]')));
  await desktop.evaluate(() => { window.__clipboardMode = "success"; });
  await desktop.locator('[data-act="copy"]').click();
  await desktop.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已复制"));
  check("a later clipboard success hides the stale fallback URL", await desktop.locator(".sp-url").isHidden());
  await captureFinal(desktop, jpegNames[0]);
  await downloadImage(desktop, "advisor", {
    filename: "chinaciv-nbs-gdp-2024.png",
    state: { lens: "nbs_gdp_2024", resources: true, mode: "advisor", highlight: { cells: [8635], cities: [] } },
    text: ["NBS 年鉴 GDP · 2024", "DataV", "Natural Earth"],
  });

  await desktop.keyboard.press("Escape");
  check("Escape closes only share, restores focus and keeps Advisor state", await desktop.evaluate(() => document.getElementById("share-pop").hidden
    && document.activeElement === document.getElementById("btn-share") && window.__app.mode === "advisor"));
  await openShare(desktop);
  await desktop.locator("#search-input").fill("南京");
  await desktop.waitForFunction(() => window.__app.search.isOpen);
  await desktop.keyboard.press("Escape");
  check("layered Escape closes search results before share without closing Advisor", await desktop.evaluate(() => document.getElementById("search-results").hidden
    && document.getElementById("search-input").getAttribute("aria-expanded") === "false" && document.activeElement === document.getElementById("search-input")
    && window.__app.share.isOpen && window.__app.mode === "advisor"), await desktop.evaluate(() => ({ search: window.__app.search.isOpen,
    share: window.__app.share.isOpen, mode: window.__app.mode, focus: document.activeElement?.id, query: document.getElementById("search-input").value })));
  await desktop.keyboard.press("Escape");
  check("second Escape releases search focus without closing share or Advisor", await desktop.evaluate(() => !window.__app.search.isOpen
    && window.__app.share.isOpen && window.__app.mode === "advisor"));
  await desktop.keyboard.press("Escape");
  check("third Escape closes share only and retains Advisor", await desktop.evaluate(() => !window.__app.share.isOpen && window.__app.mode === "advisor"));
  await openShare(desktop); await desktop.locator(".brand").click();
  await desktop.waitForFunction(() => document.activeElement === document.getElementById("btn-share"));
  check("outside click closes share and restores a visible focus target", await desktop.evaluate(() => document.getElementById("share-pop").hidden
    && document.activeElement === document.getElementById("btn-share") && window.__app.mode === "advisor"),
  await desktop.evaluate(() => ({ active: document.activeElement?.outerHTML?.slice(0, 240), share: window.__app.share.isOpen, mode: window.__app.mode })));

  let downloadCount = 0; desktop.on("download", () => downloadCount++);
  await openShare(desktop);
  await desktop.evaluate(() => {
    window.__originalShareToWorld = window.__app.cam.toWorld;
    window.__app.cam.toWorld = () => { throw new Error("Phase 5AD forced render failure"); };
  });
  await desktop.locator('[data-act="image"]').click();
  await desktop.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("无法生成图片"));
  await desktop.evaluate(() => { window.__app.cam.toWorld = window.__originalShareToWorld; delete window.__originalShareToWorld; });
  check("render failure is visible and produces no download or success message", downloadCount === 0
    && !(await desktop.locator(".sp-status").innerText()).includes("已保存"), await desktop.locator(".sp-status").innerText());
  await desktop.evaluate(() => {
    window.__originalShareToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (this.width === 1600 && this.height === 900) callback(null); else return window.__originalShareToBlob.call(this, callback, ...args);
    };
  });
  await desktop.locator('[data-act="image"]').click();
  await desktop.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("无法生成图片"));
  await desktop.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__originalShareToBlob; delete window.__originalShareToBlob; });
  check("toBlob(null) is visible and produces no download or success message", downloadCount === 0
    && !(await desktop.locator(".sp-status").innerText()).includes("已保存"), await desktop.locator(".sp-status").innerText());
  await desktop.keyboard.press("Escape");
  await removeSnapshotProbes(desktop);

  const cityContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true });
  const city = await cityContext.newPage(); await watch(city, "city");
  await ready(city, `${base}/#city=${NANJING}&view=city&section=landcover`); await waitCity(city);
  await installSnapshotProbes(city);
  const cityPoint = await city.evaluate((id) => {
    const app = window.__app, item = app.cityById.get(id);
    const [x, y] = app.cam.toScreen(app.w.grid.cx(item.cell), app.w.grid.cy(item.cell)); return { x, y };
  }, NANJING);
  await city.mouse.move(cityPoint.x, cityPoint.y); await city.waitForTimeout(180);
  const hover = await city.evaluate(() => ({ visible: !document.getElementById("tooltip").hidden, text: document.getElementById("tooltip").textContent }));
  check("City View has a real hover tooltip before keyboard share activation", hover.visible && hover.text.includes("南京"), hover);
  await city.locator("#btn-share").focus(); await city.keyboard.press("Enter");
  check("City View share retains Nanjing landcover deep link while hover DOM stays outside canvas", await city.evaluate(() => location.hash.includes("section=landcover")
    && location.hash.includes("view=city") && window.__app.state.selectedCity?.id === "ne-1159151385"), await city.evaluate(() => location.hash));
  await downloadImage(city, "city", {
    filename: "chinaciv-geography-nanjing.png",
    state: { city: NANJING, lens: null, mode: "city" }, text: ["地理", "南京", "DataV"],
  });
  const cityCaption = downloads.at(-1).captionText;
  check("City View/Advisor dock and hover tooltip text are not baked into caption pixels", !cityCaption.some((line) => line.includes(hover.text) || line.includes("官方城市指标") || line.includes("土地覆盖")));
  await captureFinal(city, jpegNames[1]);
  await city.keyboard.press("Escape");
  check("City View remains open after share Escape with its section and selection intact", await city.evaluate(() => window.__app.mode === "city"
    && window.__app.cityView.city?.id === "ne-1159151385" && location.hash.includes("section=landcover")));
  await removeSnapshotProbes(city);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const mobile = await mobileContext.newPage(); await watch(mobile, "mobile");
  await ready(mobile, `${base}/#city=${NANJING}&view=city&section=landcover`); await waitCity(mobile);
  await installSnapshotProbes(mobile);
  await mobile.evaluate(() => { window.__app.setLens("landcover_tree_share"); window.__clipboardMode = "denied"; window.__legacyCopyMode = false; });
  await settle(mobile);
  await openShare(mobile); await mobile.locator('[data-act="copy"]').click();
  await mobile.waitForFunction(() => !document.querySelector(".sp-url").hidden);
  check("390x844 double fallback exposes the complete Nanjing City View section=landcover URL", await mobile.evaluate(() => {
    const input = document.querySelector(".sp-url"), r = document.getElementById("share-pop").getBoundingClientRect();
    return input.value === location.href && location.hash.includes("city=ne-1159151385") && location.hash.includes("view=city")
      && location.hash.includes("section=landcover") && location.hash.includes("lens=landcover_tree_share")
      && document.activeElement === input && input.selectionEnd === input.value.length && r.left >= 0 && r.right <= innerWidth
      && r.top >= 0 && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth;
  }), await frameState(mobile));
  await captureFinal(mobile, jpegNames[2]);
  await downloadImage(mobile, "mobile", {
    filename: "chinaciv-landcover-tree-share-nanjing.png",
    state: { city: NANJING, lens: "landcover_tree_share", mode: "city" }, text: ["树木覆盖", "南京", "Natural Earth"],
  });
  await mobile.keyboard.press("Escape");
  await mobile.waitForFunction(() => document.getElementById("share-pop").hidden);
  check("mobile final map retains City View, tree lens, geometry inset and no overflow", await mobile.evaluate(() => window.__app.mode === "city"
    && window.__app.state.lens?.id === "landcover_tree_share" && document.getElementById("map").dataset.inset === "rendered"
    && document.documentElement.scrollWidth <= innerWidth));
  await captureFinal(mobile, jpegNames[3]);
  await removeSnapshotProbes(mobile);

  check("all real PNGs have distinct decoded map pixels and hashes", new Set(downloads.map((row) => row.sha256)).size === 3
    && new Set(downloads.map((row) => row.decoded.map.hash)).size === 3, downloads.map((row) => ({ file: row.file, sha256: row.sha256, map: row.decoded.map.hash })));
  check("all contexts have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all contexts have zero unhandled promise rejections", unhandledRejections.length === 0, unhandledRejections);
  check("all required requests succeed without runtime network failures", failedRequests.length === 0, failedRequests);
  check("all four asserted final frames are ready for gated JPEG output", captures.size === 4 && finalFrames.length === 4);
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AD", baseline: "5f0d6348e4c628b6b3d146df7ae5ff34a2299785", browser: browserVersion,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results,
    stableIds: { nanjing: NANJING, adcode: "320100" }, consoleErrors, unhandledRejections, failedRequests,
    downloads, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, sha256: sha(captures.get(file)), bytes: captures.get(file).length })) : [],
  };
  await writeFile(path.join(OUT, "phase5ad-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AD report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close();
  server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

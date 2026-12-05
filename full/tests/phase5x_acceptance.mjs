// Phase 5X real-Chromium lens-band interaction, final-pixel and gated JPEG acceptance.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5x");
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [];
const pixelEvidence = {};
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
let browser, browserVersion = null, failure = null;

const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
};
async function ready(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function settle(page) {
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(80);
}
async function canvasState(page) {
  const data = await page.evaluate(() => ({
    map: document.getElementById("map").toDataURL("image/png"),
    minimap: document.getElementById("minimap").toDataURL("image/png"),
  }));
  return { map: data.map, minimap: data.minimap, mapSha256: sha(data.map), minimapSha256: sha(data.minimap) };
}
const publicPixelState = (state) => ({ mapSha256: state.mapSha256, minimapSha256: state.minimapSha256 });
async function bandState(page) {
  return page.evaluate(() => {
    const app = window.__app, lens = app.state.lens, band = app.state.band, scale = document.querySelector(".lg-scale");
    const position = (v) => {
      if (v == null || !Number.isFinite(v)) return null;
      if (lens.format === "category" && (!Number.isInteger(v) || v < 0 || v >= lens.categories.length)) return null;
      if (lens.scale === "log") return (Math.log(Math.max(v, 1e-9)) - Math.log(lens.domain[0])) / (Math.log(lens.domain[1]) - Math.log(lens.domain[0]));
      return (v - lens.domain[0]) / (lens.domain[1] - lens.domain[0]);
    };
    let expectedCount = 0, selectedDimCount = 0, outsideBelow = 0, outsideBelowDimmed = 0, outsideAbove = 0, outsideAboveDimmed = 0;
    for (let i = 0; i < lens.values.length; i++) {
      if (app.w.raw.owner[i] < 0) continue;
      const t = position(lens.values[i]);
      if (t != null && band && t >= band[0] && t <= band[1]) expectedCount++;
      if (band && !app.w.dim[i]) selectedDimCount++;
      if (t != null && t < 0) { outsideBelow++; if (app.w.dim?.[i]) outsideBelowDimmed++; }
      if (t != null && t > 1) { outsideAbove++; if (app.w.dim?.[i]) outsideAboveDimmed++; }
    }
    return {
      lens: lens.id, band, bandText: band?.map(String) || null, expectedCount, selectedDimCount,
      outsideBelow, outsideBelowDimmed, outsideAbove, outsideAboveDimmed,
      hint: document.querySelector(".lg-hint")?.textContent || "",
      ariaNow: scale?.getAttribute("aria-valuenow") ?? null,
      ariaText: scale?.getAttribute("aria-valuetext") ?? null,
      markHidden: document.querySelector(".band-mark")?.hidden ?? null,
      pressed: [...document.querySelectorAll(".lg-cat")].map((button) => button.getAttribute("aria-pressed")),
    };
  });
}
async function checkBand(page, name) {
  const state = await bandState(page), count = state.expectedCount.toLocaleString("zh-CN");
  check(name, Boolean(state.band) && state.expectedCount === state.selectedDimCount && state.hint.includes(count)
    && (!state.ariaText || (state.ariaText.includes(count) && state.ariaNow !== null))
    && (state.markHidden === false || (state.pressed.length > 0 && state.pressed.includes("true"))), state);
  return state;
}
async function checkCleared(page, name) {
  const state = await bandState(page);
  check(name, state.band === null && state.ariaNow === null && state.ariaText === null && state.markHidden !== false
    && state.pressed.every((value) => value !== "true") && !state.hint.includes("Showing only"), state);
}
async function scaleBox(page) {
  const box = await page.locator(".lg-scale").boundingBox();
  if (!box) throw new Error("numeric lens scale is not visible");
  return box;
}
async function hoverScale(page, t) {
  const box = await scaleBox(page);
  await page.mouse.move(box.x + box.width * t, box.y + Math.min(8, box.height / 2));
  await page.waitForTimeout(60);
}
async function dragScale(page, from, to) {
  const box = await scaleBox(page), y = box.y + Math.min(8, box.height / 2);
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 8 });
  await page.mouse.up();
  await settle(page);
}
async function selectLens(page, id) {
  await page.evaluate((lens) => window.__app.setLens(lens), id);
  await settle(page);
}
async function frameEvidence(page) {
  return page.evaluate(() => ({
    map: document.getElementById("map").toDataURL("image/png"),
    minimap: document.getElementById("minimap").toDataURL("image/png"),
    width: innerWidth, height: innerHeight,
    lens: window.__app.state.lens?.id || null,
    band: window.__app.state.band?.map(String) || null,
    legend: document.getElementById("legend")?.innerText || null,
    advisor: window.__app.mode || null,
  }));
}
async function captureFinal(page, name) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => !window.__app.cam.moving);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error(`${name}: map canvas did not reach a stable final frame`);
  const before = await frameEvidence(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameEvidence(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const frameHash = sha(after.map), minimapFrameHash = sha(after.minimap), firstHash = sha(first), secondHash = sha(second);
  const { map: beforeMap, minimap: beforeMinimap, ...beforeState } = before;
  const { map: afterMap, minimap: afterMinimap, ...afterState } = after;
  const consistent = first.equals(second) && sha(beforeMap) === frameHash && sha(beforeMinimap) === minimapFrameHash
    && JSON.stringify(beforeState) === JSON.stringify(afterState) && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the stable final frame at JPEG quality 90`, consistent, {
    frameHash, minimapFrameHash, beforeFrameHash: sha(beforeMap), stateMatches: JSON.stringify(beforeState) === JSON.stringify(afterState),
    state: afterState, firstHash, secondHash, bytes: first.length,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, minimapFrameHash, jpegSha256: firstHash, state: afterState });
}

async function edgeEvidence(page, beforeMap) {
  return page.evaluate(async (beforeData) => {
    const image = new Image(); image.src = beforeData; await image.decode();
    const before = document.createElement("canvas"); before.width = image.naturalWidth; before.height = image.naturalHeight;
    const beforeCtx = before.getContext("2d"); beforeCtx.drawImage(image, 0, 0);
    const oldPixels = beforeCtx.getImageData(0, 0, before.width, before.height).data;
    const app = window.__app, w = app.w, canvas = document.getElementById("map"), dpr = canvas.width / innerWidth;
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let best = null;
    for (let i = 0; i < w.grid.size; i++) {
      if (w.raw.owner[i] < 0 || w.dim[i]) continue;
      for (let d = 0; d < 6; d++) {
        const j = w.grid.neighbour(i, d);
        if (j < 0 || w.raw.owner[j] < 0 || !w.dim[j]) continue;
        const a = w.grid.corners[d], b = w.grid.corners[(d + 1) % 6];
        const p = app.cam.toScreen(w.grid.cx(i) + a[0], w.grid.cy(i) + a[1]);
        const q = app.cam.toScreen(w.grid.cx(i) + b[0], w.grid.cy(i) + b[1]);
        for (const t of [0.2, 0.4, 0.6, 0.8]) {
          const cx = p[0] + (q[0] - p[0]) * t, cy = p[1] + (q[1] - p[1]) * t;
          if (cx < 12 || cx > innerWidth - 12 || cy < 55 || cy > innerHeight - 75) continue;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const x = Math.round((cx + dx) * dpr), y = Math.round((cy + dy) * dpr);
            if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
            const at = (y * canvas.width + x) * 4;
            const rgb = [pixels[at], pixels[at + 1], pixels[at + 2]], old = [oldPixels[at], oldPixels[at + 1], oldPixels[at + 2]];
            const delta = Math.hypot(rgb[0] - old[0], rgb[1] - old[1], rgb[2] - old[2]);
            if (delta <= 20) continue;
            const score = rgb[0] - rgb[2] + (rgb[1] - rgb[2]) * 0.5 + delta * 0.2;
            if (!best || score > best.score) best = { score, cell: i, neighbour: j, direction: d, x, y, rgb, beforeRgb: old, delta,
              inBandValue: app.state.lens.values[i], outOfBandValue: app.state.lens.values[j], inBandDim: w.dim[i], outOfBandDim: w.dim[j] };
          }
        }
      }
    }
    return best;
  }, beforeMap);
}

async function tooltipFor(page, kind, categoryIndex = null) {
  const candidates = await page.evaluate(({ kind, categoryIndex }) => {
    const app = window.__app, lens = app.state.lens, out = [];
    for (let i = 0; i < lens.values.length; i++) {
      const value = lens.values[i], owned = app.w.raw.owner[i] >= 0;
      const match = kind === "null" ? value == null : owned && value === categoryIndex;
      if (!match || app.w.cityByCell.has(i)) continue;
      const [x, y] = app.cam.toScreen(app.w.grid.cx(i), app.w.grid.cy(i));
      if (x < 35 || x > innerWidth - 35 || y < 75 || y > innerHeight - 110) continue;
      if (app.cellAt(x, y) !== i) continue;
      out.push({ cell: i, x, y, value, owned });
    }
    return out.slice(0, 30);
  }, { kind, categoryIndex });
  for (const candidate of candidates) {
    await page.mouse.move(candidate.x, candidate.y);
    await page.waitForTimeout(60);
    const actual = await page.evaluate(() => ({ cell: window.__app.state.hoverCell, hidden: document.getElementById("tooltip").hidden,
      text: document.getElementById("tooltip").innerText }));
    if (actual.cell === candidate.cell && !actual.hidden) return { ...candidate, text: actual.text };
  }
  return null;
}

async function touchDrag(page, cdp, from, to, cancel = false) {
  const box = await scaleBox(page), y = box.y + Math.min(8, box.height / 2);
  const point = (t) => ({ x: box.x + box.width * t, y, id: 1, radiusX: 3, radiusY: 3, force: 1 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(from)] });
  for (let k = 1; k <= 8; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(from + (to - from) * k / 8)] });
  await cdp.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
  await settle(page);
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage(); watch(page);
  for (let i = 0; i < 80; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await ready(page);
  const registry = await page.evaluate(() => ({
    lenses: window.__app.data.lenses.lenses.length,
    categorical: window.__app.data.lenses.lenses.filter((lens) => lens.format === "category").map((lens) => lens.id),
    relief: window.__app.lensById.get("relief").categories.map((entry) => entry.name),
  }));
  check("production registry has twenty lenses and only real four-class relief is categorical", registry.lenses === 20
    && registry.categorical.join(",") === "relief" && registry.relief.join("/") === "平缓/丘陵/山地/高山", registry);

  await page.locator('#lens-quick [data-id="gdp"]').click(); await settle(page);
  check("GDP quick control opens a clean numeric legend", await page.evaluate(() => window.__app.state.lens?.id === "gdp"
    && window.__app.state.band === null && !document.querySelector(".lg-scale").hasAttribute("aria-valuenow")
    && !document.querySelector(".lg-scale").hasAttribute("aria-valuetext") && document.querySelectorAll(".lg-hist").length === 1));
  const histogram = await page.evaluate(() => {
    const canvas = document.querySelector(".lg-hist"), ctx = canvas.getContext("2d"), pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonempty = 0; for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) nonempty++;
    return { width: canvas.width, height: canvas.height, nonempty };
  });
  check("numeric legend paints a nonblank forty-bin production histogram", histogram.width > 200 && histogram.height > 20 && histogram.nonempty > 40, histogram);

  const numericBefore = await canvasState(page);
  await hoverScale(page, 0.5);
  const hover = await checkBand(page, "mouse hover creates a quantised band with matching count and ARIA range");
  check("mouse hover uses the expected 40-bin-compatible 0.15-wide brush", hover.band[0] === 0.425 && hover.band[1] === 0.575
    && hover.ariaNow === "50" && hover.hint.includes(" – "), hover);
  const numericSelected = await canvasState(page);
  check("main canvas changes for a numeric band", numericBefore.mapSha256 !== numericSelected.mapSha256, publicPixelState(numericSelected));
  check("minimap changes for the same numeric band", numericBefore.minimapSha256 !== numericSelected.minimapSha256, publicPixelState(numericSelected));
  const edge = await edgeEvidence(page, numericBefore.map);
  check("final main-canvas pixels contain a bright in-band/out-of-band adjacency edge", Boolean(edge)
    && edge.inBandDim === 0 && edge.outOfBandDim === 1 && edge.rgb[0] > 150 && edge.rgb[1] > 120
    && edge.rgb[0] > edge.rgb[2] + 30 && edge.delta > 20, edge);
  pixelEvidence.numeric = { before: publicPixelState(numericBefore), selected: publicPixelState(numericSelected), edge };

  const staticBeforeNoop = await page.evaluate(() => window.__app.perf.static.length);
  await page.evaluate(() => window.__app.setBand(window.__app.state.band));
  await hoverScale(page, 0.5); await settle(page);
  check("an identical quantised band does not redraw the static map", await page.evaluate((before) => window.__app.perf.static.length === before, staticBeforeNoop));

  await dragScale(page, 0.7, 0.3);
  const reverse = await checkBand(page, "reverse mouse drag preserves the actual selected cells and accessible count");
  check("reverse drag normalises to [0.3, 0.7]", reverse.band[0] === 0.3 && reverse.band[1] === 0.7, reverse.bandText);
  await page.mouse.move(20, 45); await settle(page);
  await hoverScale(page, 0.01);
  const low = await checkBand(page, "low open end announces its true upper value and count");
  check("low open end includes every finite below-domain GDP value", low.band[0] === -Infinity && low.band[1] === 0.0875
    && low.hint.includes("≤") && low.ariaText.includes("≤") && low.outsideBelowDimmed === 0, low);
  await hoverScale(page, 0.999);
  const high = await checkBand(page, "high open end announces its true lower value and count");
  check("high open end includes every finite above-domain GDP value", high.band[1] === Infinity
    && high.hint.includes("≥") && high.ariaText.includes("≥") && high.outsideAboveDimmed === 0, high);
  await page.mouse.move(20, 45); await settle(page);
  await checkCleared(page, "mouseleave clears the band and removes stale slider values");
  const numericCleared = await canvasState(page);
  check("main canvas exactly restores after numeric band clearing", numericBefore.mapSha256 === numericCleared.mapSha256, publicPixelState(numericCleared));
  check("minimap exactly restores after numeric band clearing", numericBefore.minimapSha256 === numericCleared.minimapSha256, publicPixelState(numericCleared));
  pixelEvidence.numeric.cleared = publicPixelState(numericCleared);

  await selectLens(page, null); await selectLens(page, "gdp");
  const keyboard = page.locator(".lg-scale"); await keyboard.focus(); await keyboard.press("ArrowRight");
  const right = await checkBand(page, "ArrowRight creates the documented keyboard band");
  check("ArrowRight steps the centre from 0.50 to 0.55", right.ariaNow === "55" && right.band[0] === 0.475 && right.band[1] === 0.625, right);
  await keyboard.press("ArrowUp"); const up = await bandState(page);
  check("ArrowUp moves the keyboard band upward by one step", up.ariaNow === "60" && up.band[0] > right.band[0] && up.band[1] > right.band[1], up);
  await keyboard.press("ArrowLeft"); await keyboard.press("ArrowDown"); const down = await bandState(page);
  check("ArrowLeft and ArrowDown move back by their respective steps", down.ariaNow === "50" && down.band[0] === 0.425 && down.band[1] === 0.575, down);
  await keyboard.press("Escape"); await checkCleared(page, "Escape clears keyboard band and ARIA without closing the lens");
  check("Escape leaves GDP active", await page.evaluate(() => window.__app.state.lens?.id === "gdp"));

  await hoverScale(page, 0.5); await keyboard.focus(); await page.locator("#btn-help").focus();
  await checkCleared(page, "element blur clears a focused numeric brush");
  await hoverScale(page, 0.5); await keyboard.focus();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await checkCleared(page, "window blur clears a focused numeric brush");
  await dragScale(page, 0.5, 0.65);
  await page.locator(".lg-scale").dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse" });
  await checkCleared(page, "pointercancel clears rather than committing a canceled drag");

  await hoverScale(page, 0.5); await checkBand(page, "desktop numeric final band remains synchronized before capture");
  await captureFinal(page, "phase5x-desktop-numeric.jpg");

  await page.locator("#btn-lenses").click();
  await page.locator('.lp-tile[data-id="relief"]').click(); await settle(page);
  check("lens picker opens real relief with four ordered Chinese swatches", await page.evaluate(() => window.__app.state.lens?.id === "relief")
    && await page.locator(".lg-cat").count() === 4
    && (await page.locator(".lg-cat").allTextContents()).join("/") === "平缓/丘陵/山地/高山");
  const categoryBefore = await canvasState(page);
  const categoryCounts = [];
  for (let k = 0; k < 4; k++) {
    const button = page.locator(`.lg-cat[data-k="${k}"]`);
    await button.click(); await settle(page);
    const selected = await checkBand(page, `relief category ${k} isolates its exact Chinese class and count`);
    const name = registry.relief[k], count = selected.expectedCount;
    categoryCounts.push(count);
    check(`relief category ${k} has correct name, pressed state, endpoints and map colours`, selected.hint.includes(name)
      && selected.pressed.join(",") === [0, 1, 2, 3].map((index) => index === k ? "true" : "false").join(",")
      && selected.bandText[0] === String(k === 0 ? -Infinity : k / 3 - 1 / 6)
      && selected.bandText[1] === String(k === 3 ? Infinity : k / 3 + 1 / 6)
      && await page.evaluate((index) => {
        const app = window.__app;
        return app.state.lens.values.every((value, cell) => app.w.raw.owner[cell] < 0 || app.w.dim[cell] || value === index);
      }, k), selected);
    await button.click(); await checkCleared(page, `relief category ${k} second click clears selection and pressed state`);
  }
  check("all four production relief counts are nonempty and match the known registry total", categoryCounts.join(",") === "1789,1709,720,1619"
    && categoryCounts.reduce((sum, count) => sum + count, 0) === 5837, categoryCounts);
  await page.locator('.lg-cat[data-k="2"]').click(); await settle(page);
  const categorySelected = await canvasState(page);
  check("main canvas changes for categorical isolation", categoryBefore.mapSha256 !== categorySelected.mapSha256);
  check("minimap changes for categorical isolation", categoryBefore.minimapSha256 !== categorySelected.minimapSha256);
  await checkBand(page, "desktop categorical final band remains synchronized before capture");
  await captureFinal(page, "phase5x-desktop-categorical.jpg");
  await page.locator('.lg-cat[data-k="2"]').click(); await settle(page);
  const categoryCleared = await canvasState(page);
  check("main canvas exactly restores after categorical clearing", categoryBefore.mapSha256 === categoryCleared.mapSha256);
  check("minimap exactly restores after categorical clearing", categoryBefore.minimapSha256 === categoryCleared.minimapSha256);
  pixelEvidence.categorical = { before: publicPixelState(categoryBefore), selected: publicPixelState(categorySelected), cleared: publicPixelState(categoryCleared) };

  await page.locator('.lg-cat[data-k="1"]').click(); await settle(page);
  const inTip = await tooltipFor(page, "category", 1), outTip = await tooltipFor(page, "category", 2), nullTip = await tooltipFor(page, "null");
  check("selected-category map tooltip reports the real selected Chinese class", Boolean(inTip) && inTip.text.includes("地形") && inTip.text.includes("丘陵"), inTip);
  check("out-of-band map tooltip still reports its real different class", Boolean(outTip) && outTip.text.includes("地形") && outTip.text.includes("山地")
    && outTip.text.includes("地形起伏 · ETOPO1: 山地") && !outTip.text.includes("地形起伏 · ETOPO1: 暂无数据"), outTip);
  check("null map tooltip remains explicit no-data rather than zero or a category", Boolean(nullTip) && nullTip.text.includes("地形") && nullTip.text.includes("暂无数据"), nullTip);
  await page.locator('.lg-cat[data-k="1"]').click();

  await page.locator("#btn-advisors").click(); await page.locator('.adv-tabs [data-adv="economy"]').click();
  await page.waitForFunction(() => window.__app.mode === "advisor" && document.querySelector(".adv-main")?.innerText.includes("GDP") && !document.querySelector(".adv-loading"));
  await settle(page);
  check("Economy Advisor dock opens beside the lens controls", await page.locator(".adv-dock").isVisible() && await page.locator("#legend").isVisible());
  await page.locator("#legend .lg-more").click(); await selectLens(page, "gdp");
  const advisorLayout = await page.evaluate(() => {
    const scale = document.querySelector(".lg-scale").getBoundingClientRect(), dock = document.querySelector(".adv-dock").getBoundingClientRect();
    return { scale: { x0: scale.left, x1: scale.right, y0: scale.top, y1: scale.bottom }, dock: { x0: dock.left, x1: dock.right, y0: dock.top, y1: dock.bottom }, width: innerWidth, height: innerHeight,
      overlap: scale.left < dock.right && dock.left < scale.right && scale.top < dock.bottom && dock.top < scale.bottom };
  });
  check("Advisor does not obscure the numeric histogram control", !advisorLayout.overlap && advisorLayout.scale.x0 >= 0
    && advisorLayout.scale.x1 <= advisorLayout.width && advisorLayout.scale.y0 >= 0 && advisorLayout.scale.y1 <= advisorLayout.height, advisorLayout);
  const advisorBefore = await canvasState(page);
  await dragScale(page, 0.25, 0.55); await checkBand(page, "Advisor-side numeric drag has matching cells, range and count");
  const advisorSelected = await canvasState(page);
  check("Advisor-side numeric band changes both map and minimap", advisorBefore.mapSha256 !== advisorSelected.mapSha256 && advisorBefore.minimapSha256 !== advisorSelected.minimapSha256);
  await page.locator(".lg-scale").press("Escape"); await settle(page); await checkCleared(page, "Advisor-side Escape clears numeric state");
  const advisorCleared = await canvasState(page);
  check("Advisor-side numeric clearing restores exact map and minimap frames", advisorBefore.mapSha256 === advisorCleared.mapSha256 && advisorBefore.minimapSha256 === advisorCleared.minimapSha256);
  await selectLens(page, "relief");
  for (const k of [0, 3, 1]) {
    await page.locator(`.lg-cat[data-k="${k}"]`).click(); await checkBand(page, `Advisor-side relief category ${k} remains isolated without duplicate effects`);
    await page.locator(`.lg-cat[data-k="${k}"]`).click(); await checkCleared(page, `Advisor-side relief category ${k} clears cleanly`);
  }
  await selectLens(page, "gdp"); await dragScale(page, 0.4, 0.6);
  await checkBand(page, "Advisor plus numeric band final state is synchronized");
  await captureFinal(page, "phase5x-advisor-band.jpg");
  pixelEvidence.advisor = { before: publicPixelState(advisorBefore), selected: publicPixelState(advisorSelected), cleared: publicPixelState(advisorCleared) };
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const touch = await mobile.newPage(); watch(touch); await ready(touch); await selectLens(touch, "gdp");
  check("390px touch layout keeps the histogram reachable without horizontal overflow", await touch.evaluate(() => {
    const rect = document.querySelector(".lg-scale").getBoundingClientRect();
    return document.documentElement.scrollWidth <= innerWidth + 1 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
  }));
  const cdp = await mobile.newCDPSession(touch), touchBefore = await canvasState(touch);
  await touchDrag(touch, cdp, 0.65, 0.35);
  const dragged = await checkBand(touch, "real touch drag persists after touchEnd with matching count and ARIA");
  check("real reverse touch drag normalises to [0.35, 0.65]", dragged.band[0] === 0.35 && dragged.band[1] === 0.65, dragged);
  const touchSelected = await canvasState(touch);
  check("touch band changes main map and minimap pixels", touchBefore.mapSha256 !== touchSelected.mapSha256 && touchBefore.minimapSha256 !== touchSelected.minimapSha256);
  await touchDrag(touch, cdp, 0.7, 0.4, true);
  await checkCleared(touch, "real touchCancel clears the canceled brush and ARIA");
  await touchDrag(touch, cdp, 0.6, 0.4);
  const tapBox = await scaleBox(touch); await touch.touchscreen.tap(tapBox.x + tapBox.width * 0.5, tapBox.y + Math.min(8, tapBox.height / 2));
  await settle(touch); await checkCleared(touch, "real touch tap clears a persisted drag band");
  const touchCleared = await canvasState(touch);
  check("touch clearing exactly restores main map and minimap pixels", touchBefore.mapSha256 === touchCleared.mapSha256 && touchBefore.minimapSha256 === touchCleared.minimapSha256);
  pixelEvidence.touch = { before: publicPixelState(touchBefore), selected: publicPixelState(touchSelected), cleared: publicPixelState(touchCleared) };
  await touchDrag(touch, cdp, 0.3, 0.55); await checkBand(touch, "390px final touch band persists for capture");
  await captureFinal(touch, "phase5x-mobile-touch.jpg");
  await mobile.close();

  const audit = await browser.newPage(); watch(audit);
  for (const [name, body] of captures) {
    const decoded = await audit.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min };
    }, body.toString("base64"));
    const frame = finalFrames.find((row) => row.file === name);
    check(`${name} decodes as a nonblank nonuniform final JPEG`, decoded.width === frame.width && decoded.height === frame.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && sha(body) === frame.jpegSha256, { decoded, jpegSha256: frame.jpegSha256 });
  }
  await audit.close();
  check("all Chromium contexts have zero console errors and zero failed required requests", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const saved = [];
  if (!failure) {
    for (const [name, body] of captures) {
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length, sha256: sha(body) });
    }
  }
  const report = {
    phase: "Phase 5X", browser: browserVersion, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors: errors, failedRequests,
    auditMatrix: [
      { area: "40-bin linear/log scaling, quantisation, reverse drag, open ends", status: "existing correct; unit and Chromium evidence added" },
      { area: "null/owner histogram exclusion, category order, dim mask, band edge, cache key, minimap rebuild", status: "existing correct; regression evidence added" },
      { area: "NaN/Infinity and invalid categorical values", status: "defect reproduced and fixed: no render crash or open-band inclusion" },
      { area: "Escape/pointercancel/window blur and ARIA cleanup", status: "defect reproduced and fixed" },
      { area: "numeric/category selected-count announcements", status: "defect reproduced and fixed" },
      { area: "Advisor weighted/unweighted histograms", status: "unchanged and outside this UI-only phase" },
    ],
    pixelEvidence, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, "phase5x-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5X Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${browserVersion}`);
  await browser?.close(); server.kill("SIGTERM");
}

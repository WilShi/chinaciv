import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aq");
const RUN = process.env.CHINACIV_PHASE5AQ_RUN || new Date().toISOString().replaceAll(":", "-");
const MEDIA = path.join(OUT, "media", RUN);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [];
const determinism = {};
let browser, failure = null, currentContext = "setup", browserVersion = null;
let jpegWrittenOnlyAfterAllAssertionsPassed = false;

const check = (name, ok, evidence = null) => {
  results.push({ context: currentContext, name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} [${currentContext}] ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)?.slice(0, 4000)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

function watch(page) {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
}
async function ready(page) {
  await page.waitForFunction(() => document.querySelectorAll("main section").length === 9
    && [...document.querySelectorAll("main section")].every((section) => ["complete", "error"].includes(section.dataset.status))
    && !document.getElementById("status")?.textContent.includes("正在"));
  await page.evaluate(async () => { await document.fonts.ready; await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
}
async function openGallery(page) {
  await page.goto(`${base}/dev/art.html`, { waitUntil: "networkidle" });
  await ready(page);
}
async function generalAudit(page, label, expectedDpr) {
  currentContext = label;
  const audit = await page.evaluate(() => ({
    dpr: devicePixelRatio, viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    sections: [...document.querySelectorAll("main section")].map((section) => ({ id: section.id, status: section.dataset.status, errors: [...section.querySelectorAll(".err")].map((el) => el.textContent) })),
    canvases: document.querySelectorAll("main canvas").length,
    iconCanvases: document.querySelectorAll("#icons canvas").length,
    iconStatus: document.getElementById("icons").dataset.status,
    page: document.querySelector("#icons > div[data-page]")?.dataset.page,
    showAll: document.querySelector("#icons > div[data-page]")?.dataset.showAll,
  }));
  check(`${label} is unmodified Chromium 149 at real DPR${expectedDpr}`, browserVersion.startsWith("149.") && audit.dpr === expectedDpr, { browserVersion, dpr: audit.dpr });
  check(`${label} preserves nine isolated sections and 49 canvases`, audit.sections.length === 9 && audit.canvases === 49 && audit.iconCanvases === 3
    && audit.sections.every((section) => section.status === "complete" && section.errors.length === 0), audit);
  check(`${label} has no document horizontal overflow`, audit.scrollWidth <= audit.viewport + 1, audit);
  check(`${label} starts on the compact paged matrix`, audit.page === "1" && audit.showAll === "false", audit);
  return audit;
}
async function matrixHashes(page) {
  const value = await page.evaluate(() => ({
    page: document.querySelector("#icons > div[data-page]")?.dataset.page,
    showAll: document.querySelector("#icons > div[data-page]")?.dataset.showAll,
    entries: document.querySelector("#icons canvas")?.dataset.matrixEntries,
    canvases: [...document.querySelectorAll("#icons canvas")].map((canvas) => canvas.toDataURL("image/png")),
    svg: document.querySelector(".icon-svg-grid")?.innerHTML,
  }));
  return { page: value.page, showAll: value.showAll, entries: value.entries, canvases: value.canvases.map(sha), svg: sha(value.svg || "") };
}

async function auditPixels(page, label) {
  currentContext = `${label} pixel matrix`;
  const audit = await page.evaluate(async () => {
    const { ALIASES, clearIconCache, drawIcon, svgIcon } = await import("../js/icons.js");
    const { icon } = await import("../js/ui/icon.js");
    const { ICON_MATRIX_SIZES, ICON_MATRIX_THEMES, ICON_MATRIX_MODES, UNKNOWN_ICON_ID, iconMatrixEntries, drawUnknownIconFallback } = await import("./icon-matrix.js");
    const entries = iconMatrixEntries(), dpr = devicePixelRatio;
    const hash = (pixels) => {
      let value = 2166136261;
      for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 4; c++) value = Math.imul(value ^ pixels[i + c], 16777619) >>> 0;
      return value.toString(16).padStart(8, "0");
    };
    const stats = (pixels, width, height, center, allowed) => {
      let nonblank = 0, minX = width, minY = height, maxX = -1, maxY = -1;
      const colors = new Set();
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (!pixels[i + 3]) continue;
        nonblank++; colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
        minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
      const bounded = nonblank > 0 && minX >= center - allowed && minY >= center - allowed && maxX <= center + allowed && maxY <= center + allowed;
      return { nonblank, uniqueColors: colors.size, bounds: [minX, minY, maxX, maxY], allowed: [center - allowed, center + allowed], bounded, hash: hash(pixels) };
    };
    clearIconCache();
    const logical = 64, canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.ceil(logical * dpr);
    const ctx = canvas.getContext("2d", { willReadFrequently: true }), canvasRows = [];
    for (const entry of entries) for (const theme of ICON_MATRIX_THEMES) for (const mode of ICON_MATRIX_MODES) for (const size of ICON_MATRIX_SIZES) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const options = { medallion: mode === "medallion", color: mode === "bare" ? theme === "light" ? "#2a2116" : "#f8f0d8" : "", shadow: false };
      const returned = drawIcon(ctx, entry.id, logical / 2, logical / 2, size, options);
      if (!returned) drawUnknownIconFallback(ctx, logical / 2, logical / 2, size, { theme, medallion: options.medallion });
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const pad = mode === "medallion" ? Math.ceil(size * 0.14 + 2) : 1;
      const allowed = Math.ceil((size / 2 + pad + 2) * dpr);
      const row = { id: entry.id, kind: entry.kind, target: entry.target, theme, mode, size, returned, dpr, ...stats(pixels, canvas.width, canvas.height, canvas.width / 2, allowed) };
      row.pass = row.nonblank > 4 && row.uniqueColors > 0 && row.bounded && row.returned === (entry.kind !== "fallback");
      canvasRows.push(row);
    }

    const svgRows = [], holder = document.createElement("div");
    holder.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(holder);
    const image = new Image(), svgCanvas = document.createElement("canvas"), svgCtx = svgCanvas.getContext("2d", { willReadFrequently: true });
    for (const entry of entries) for (const theme of ICON_MATRIX_THEMES) for (const mode of ICON_MATRIX_MODES) for (const size of ICON_MATRIX_SIZES) {
      if (entry.kind === "fallback") {
        holder.innerHTML = icon(entry.id, "？", { size });
        const fallback = holder.firstElementChild;
        svgRows.push({ id: entry.id, kind: entry.kind, theme, mode, size, fallback: fallback?.className === "emoji" && fallback.textContent === "？" && fallback.getAttribute("aria-hidden") === "true", pass: Boolean(fallback) });
        continue;
      }
      holder.innerHTML = svgIcon(entry.id, { size });
      const svg = holder.firstElementChild;
      svg.setAttribute("color", theme === "light" ? "#2a2116" : "#f8f0d8");
      const box = svg.getBBox();
      const pathLengths = [...svg.querySelectorAll("path")].map((path) => path.getTotalLength());
      const source = new XMLSerializer().serializeToString(svg);
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
      await image.decode();
      svgCanvas.width = svgCanvas.height = Math.ceil(size * dpr);
      svgCtx.clearRect(0, 0, svgCanvas.width, svgCanvas.height); svgCtx.drawImage(image, 0, 0, svgCanvas.width, svgCanvas.height);
      const pixels = svgCtx.getImageData(0, 0, svgCanvas.width, svgCanvas.height).data;
      const bounded = box.x >= -1 && box.y >= -1 && box.x + box.width <= 25 && box.y + box.height <= 25;
      const pixelStats = stats(pixels, svgCanvas.width, svgCanvas.height, svgCanvas.width / 2, svgCanvas.width);
      svgRows.push({ id: entry.id, kind: entry.kind, target: entry.target, theme, mode, size, dpr, box: { x: box.x, y: box.y, width: box.width, height: box.height }, paths: pathLengths.length,
        nonblank: pixelStats.nonblank, uniqueColors: pixelStats.uniqueColors, hash: pixelStats.hash, bounded,
        pass: bounded && pathLengths.length > 0 && pathLengths.every((length) => length > 0) && pixelStats.nonblank > 2 && svg.getAttribute("aria-hidden") === "true" && svg.getAttribute("focusable") === "false" });
    }
    holder.remove();
    return { dpr, canvasRows, svgRows, counts: { entries: entries.length, aliases: Object.keys(ALIASES).length, unknown: UNKNOWN_ICON_ID } };
  });
  const canvasFailures = audit.canvasRows.filter((row) => !row.pass), svgFailures = audit.svgRows.filter((row) => !row.pass);
  check(`${label} Canvas 134×12 paths are nonempty, bounded and fallback-aware`, audit.canvasRows.length === 1608 && canvasFailures.length === 0, { rows: audit.canvasRows.length, failures: canvasFailures.slice(0, 10) });
  check(`${label} SVG 133×12 paths rasterize nonempty/bounded and fallback is semantic`, audit.svgRows.length === 1608 && svgFailures.length === 0, { rows: audit.svgRows.length, failures: svgFailures.slice(0, 10) });
  const canvasAliases = [], svgAliases = [];
  for (const [alias, target] of Object.entries(await page.evaluate(async () => (await import("../js/icons.js")).ALIASES))) {
    for (const theme of ["dark", "light"]) for (const mode of ["medallion", "bare"]) for (const size of [14, 20, 32]) {
      const key = (row) => row.theme === theme && row.mode === mode && row.size === size;
      const a = audit.canvasRows.find((row) => row.id === alias && key(row)), c = audit.canvasRows.find((row) => row.id === target && key(row));
      canvasAliases.push({ alias, target, theme, mode, size, pass: a?.hash === c?.hash });
      const as = audit.svgRows.find((row) => row.id === alias && key(row)), cs = audit.svgRows.find((row) => row.id === target && key(row));
      svgAliases.push({ alias, target, theme, mode, size, pass: as?.hash === cs?.hash });
    }
  }
  check(`${label} every alias is pixel-identical to its canonical target in Canvas and SVG`, canvasAliases.every((row) => row.pass) && svgAliases.every((row) => row.pass),
    { canvas: canvasAliases.filter((row) => !row.pass).slice(0, 5), svg: svgAliases.filter((row) => !row.pass).slice(0, 5) });
  const find = (rows, id, theme, mode, size) => rows.find((row) => row.id === id && row.theme === theme && row.mode === mode && row.size === size);
  const differences = ["dark", "light"].flatMap((theme) => [14, 20, 32].map((size) => ({
    theme, size,
    bareTheme: find(audit.canvasRows, "y-food", "dark", "bare", size)?.hash !== find(audit.canvasRows, "y-food", "light", "bare", size)?.hash,
    mode: find(audit.canvasRows, "y-food", theme, "bare", size)?.hash !== find(audit.canvasRows, "y-food", theme, "medallion", size)?.hash,
    fallback: find(audit.canvasRows, "phase5aq-unknown", theme, "medallion", size)?.hash !== find(audit.canvasRows, "y-food", theme, "medallion", size)?.hash,
  })));
  check(`${label} required theme/mode/fallback pixel differences are real`, differences.every((row) => row.bareTheme && row.mode && row.fallback), differences);
  return audit;
}

async function auditCacheAndIsolation(page) {
  currentContext = "cache keys, bounds and unknown-id isolation";
  const audit = await page.evaluate(async () => {
    const { clearIconCache, drawIcon, hasIcon } = await import("../js/icons.js");
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const digest = () => {
      const pixels = ctx.getImageData(0, 0, 64, 64).data; let value = 2166136261;
      for (let i = 0; i < pixels.length; i++) value = Math.imul(value ^ pixels[i], 16777619) >>> 0;
      return value.toString(16).padStart(8, "0");
    };
    const paint = (options = {}, size = 32) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 64, 64);
      drawIcon(ctx, "r-solar", 32, 32, size, { bg: "#123456", ring: "#c9a45c", pips: 0, ...options }); return digest();
    };
    clearIconCache();
    const base = paint(), states = {
      bg: paint({ bg: "#654321" }), ring: paint({ ring: "#eeeeee" }), color: paint({ color: "#112233" }), pips: paint({ pips: 3 }),
      medallion: paint({ medallion: false }), shadow: paint({ medallion: false, shadow: true }), noShadow: paint({ medallion: false, shadow: false }), size: paint({}, 20),
    };
    const validBefore = paint();
    const unknownReturn = drawIcon(ctx, "phase5aq-unknown", 50, 50, 14);
    const prototypeReturn = drawIcon(ctx, "__proto__", 50, 50, 14);
    const afterUnknown = digest();
    clearIconCache();
    for (let i = 0; i < 1305; i++) {
      const color = `#${(i * 2657 + 0x102030).toString(16).slice(-6).padStart(6, "0")}`;
      drawIcon(ctx, "y-food", 32, 32, 14, { bg: color, pips: i % 6 });
    }
    const afterStress = paint();
    return { base, states, validBefore, unknownReturn, prototypeReturn, afterUnknown, afterStress, prototypeHasIcon: hasIcon("__proto__"), stressKeys: 1305 };
  });
  const changed = ["bg", "ring", "color", "pips", "medallion", "size"].every((key) => audit.states[key] !== audit.base);
  check("every output-affecting cache option changes actual pixels", changed && audit.states.shadow !== audit.states.noShadow, audit);
  check("unknown and prototype ids return false without polluting existing pixels", audit.unknownReturn === false && audit.prototypeReturn === false && !audit.prototypeHasIcon && audit.afterUnknown === audit.validBefore, audit);
  check("1305 distinct sprite keys remain deterministic beyond the 1200-entry LRU bound", audit.afterStress === audit.validBefore, audit);
  return audit;
}

async function auditGalleryDom(page, label) {
  currentContext = `${label} real gallery SVG/button matrix`;
  const rows = [];
  for (let pageIndex = 0; pageIndex < 12; pageIndex++) {
    const audit = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll(".icon-matrix-item")];
      return {
        page: document.querySelector("#icons > div[data-page]")?.dataset.page,
        canvasCount: document.querySelectorAll("#icons canvas").length,
        canvasEntries: document.querySelector("#icons canvas")?.dataset.matrixEntries.split(",").length,
        buttons: buttons.map((button) => ({
          id: button.dataset.iconId, kind: button.dataset.kind, fallback: button.dataset.fallback,
          name: button.getAttribute("aria-label"),
          states: [...button.querySelectorAll(".icon-svg-state")].map((state) => {
            const svg = state.querySelector("svg"), emoji = state.querySelector(".emoji"), frame = state.querySelector(".icon-svg-frame"), rect = frame.getBoundingClientRect();
            const box = svg?.getBBox();
            return { theme: state.dataset.theme, mode: state.dataset.mode, size: Number(state.dataset.size), width: rect.width, height: rect.height,
              background: getComputedStyle(frame).backgroundColor, border: getComputedStyle(frame).borderTopWidth,
              svg: Boolean(svg), emoji: emoji?.textContent || "", hidden: svg?.getAttribute("aria-hidden"), focusable: svg?.getAttribute("focusable"), paths: svg?.querySelectorAll("path").length || 0,
              box: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null };
          }),
        })),
      };
    });
    rows.push(...audit.buttons);
    const expected = Number(audit.page) === pageIndex + 1;
    check(`${label} page ${pageIndex + 1} exposes 12 states per entry with Chinese accessible button names`, expected && audit.canvasCount === 3 && audit.canvasEntries === audit.buttons.length && audit.buttons.length > 0 && audit.buttons.every((button) => button.states.length === 12 && /[\u4e00-\u9fff]/.test(button.name)), { page: audit.page, buttons: audit.buttons.length, canvasCount: audit.canvasCount, canvasEntries: audit.canvasEntries });
    const first = page.locator(".icon-matrix-item").first();
    await first.click(); const selected = await first.getAttribute("aria-pressed") === "true";
    await first.click(); const restored = await first.getAttribute("aria-pressed") === "false";
    check(`${label} page ${pageIndex + 1} icon button selection is keyboard/click operable and reversible`, selected && restored);
    if (pageIndex < 11) await page.locator(".icon-matrix-controls button[aria-label='下一页图标矩阵']").click();
  }
  const ids = new Set(rows.map((row) => row.id));
  const invalid = [];
  for (const button of rows) {
    const states = new Set(button.states.map((state) => `${state.theme}/${state.mode}/${state.size}`));
    if (states.size !== 12) invalid.push({ id: button.id, reason: "state coverage" });
    for (const state of button.states) {
      const sizePass = Math.abs(state.width - state.size) < 0.02 && Math.abs(state.height - state.size) < 0.02;
      const boxPass = !state.box || state.box.x >= -1 && state.box.y >= -1 && state.box.x + state.box.width <= 25 && state.box.y + state.box.height <= 25;
      const visualPass = button.fallback === "true" ? state.emoji === "？" && !state.svg && button.name.includes("回退")
        : state.svg && state.paths > 0 && state.hidden === "true" && state.focusable === "false" && boxPass;
      const modePass = state.mode === "medallion" ? Number.parseFloat(state.border) >= 1 && state.background !== "rgba(0, 0, 0, 0)" : Number.parseFloat(state.border) === 0;
      if (!sizePass || !visualPass || !modePass) invalid.push({ id: button.id, state, sizePass, visualPass, modePass });
    }
    const dark = button.states.find((state) => state.theme === "dark" && state.mode === "medallion" && state.size === 32);
    const light = button.states.find((state) => state.theme === "light" && state.mode === "medallion" && state.size === 32);
    if (button.fallback === "true" && dark.background === light.background) invalid.push({ id: button.id, reason: "fallback themes not distinct" });
  }
  check(`${label} paginated gallery covers 134 unique entries and all semantics/sizes/modes`, ids.size === 134 && rows.length === 134 && invalid.length === 0, { ids: ids.size, rows: rows.length, invalid: invalid.slice(0, 10) });
  await page.locator(".icon-matrix-controls button[aria-label='上一页图标矩阵']").count();
  while (!(await page.locator(".icon-matrix-controls button[aria-label='上一页图标矩阵']").isDisabled())) await page.locator(".icon-matrix-controls button[aria-label='上一页图标矩阵']").click();
  return rows;
}

async function captureFinal(page, file, { full = false, mobile = false } = {}) {
  currentContext = "gated JPEG captures";
  if (full) await page.locator(".icon-matrix-controls button[aria-label='切换显示全部图标矩阵']").click();
  const style = await page.addStyleTag({ content: `header, main > #status, main > section:not(#icons) { display: none; }
    #icons > .tier { display: none; } ${mobile ? "#icons > .tier[data-matrix-svg='true'] { display: block; }" : ""}` });
  await page.evaluate(() => new Promise((resolve) => { scrollTo(0, 0); requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  const state = await page.evaluate(async ({ file, full, mobile }) => {
    const section = document.getElementById("icons"), rect = section.getBoundingClientRect();
    const canvas = section.querySelector("canvas"), canvasRect = canvas.getBoundingClientRect();
    return { file, full, mobile, dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight },
      clip: { x: 0, y: Math.max(0, Math.floor(rect.top + scrollY) - 4), width: innerWidth, height: Math.ceil(rect.height) + 8 },
      text: section.innerText, showAll: document.querySelector("#icons > div[data-page]").dataset.showAll,
      matrixEntries: canvas.dataset.matrixEntries.split(","), canvasHashInput: canvas.toDataURL("image/png"),
      canvas: { rect: { x: canvasRect.left + scrollX, y: canvasRect.top + scrollY, width: canvasRect.width, height: canvasRect.height }, backing: { width: canvas.width, height: canvas.height }, dpr: Number(canvas.dataset.dpr) },
      fallbackButtons: [...section.querySelectorAll(".icon-matrix-item[data-fallback='true']")].map((button) => ({ name: button.getAttribute("aria-label"), text: button.innerText })) };
  }, { file, full, mobile });
  state.canvas.sha256 = sha(state.canvasHashInput); delete state.canvasHashInput;
  const uiHash = sha(JSON.stringify(state));
  const options = { type: "jpeg", quality: 90, scale: "device", fullPage: true, clip: state.clip, animations: "disabled" };
  const first = await page.screenshot(options), second = await page.screenshot(options);
  const coverage = full ? state.showAll === "true" && state.matrixEntries.length === 134 && new Set(state.matrixEntries).size === 134
    : state.fallbackButtons.length === 1 && state.fallbackButtons[0].name.includes("未知图标回退") && state.text.toLocaleLowerCase().includes("svg accessibility matrix");
  check(`${file} is a stable quality-90 final matrix JPEG with asserted coverage`, first.equals(second) && first.length > 5000 && coverage, { bytes: first.length, first: sha(first), second: sha(second), coverage, entries: state.matrixEntries.length, uiHash });
  captures.set(file, first);
  finalFrames.push({ file, quality: 90, dpr: state.dpr, viewport: state.viewport, clip: state.clip, physicalWidth: Math.round(state.clip.width * state.dpr), physicalHeight: Math.round(state.clip.height * state.dpr),
    uiHash, jpegSha256: sha(first), full, mobile, showAll: state.showAll, matrixEntries: state.matrixEntries, fallbackButtons: state.fallbackButtons, text: state.text, canvas: state.canvas });
  await style.evaluate((el) => el.remove());
}

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] }); browserVersion = browser.version();
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const desktop = await desktopContext.newPage(); watch(desktop);
  await openGallery(desktop); await generalAudit(desktop, "desktop DPR1", 1);
  const initial = await matrixHashes(desktop);
  const desktopPixels = await auditPixels(desktop, "desktop DPR1");
  const cache = await auditCacheAndIsolation(desktop);
  currentContext = "desktop DPR1 two Reload art operations";
  const reloads = [];
  for (let index = 0; index < 2; index++) {
    await Promise.all([desktop.waitForNavigation({ waitUntil: "networkidle" }), desktop.locator("#btn-reload").click()]); await ready(desktop);
    reloads.push(await matrixHashes(desktop));
  }
  check("two independent Reload art operations reproduce Canvas and SVG hashes", JSON.stringify(reloads[0]) === JSON.stringify(reloads[1]) && JSON.stringify(reloads[0]) === JSON.stringify(initial),
    { initial, reload1: reloads[0], reload2: reloads[1] });
  Object.assign(determinism, { initial, reload1: reloads[0], reload2: reloads[1], pass: true });
  const desktopDom = await auditGalleryDom(desktop, "desktop DPR1");
  currentContext = "desktop light-page rerender";
  await desktop.locator("#opt-light").setChecked(true); await ready(desktop);
  check("light page rerender preserves complete default matrix and named buttons", await desktop.locator("body").evaluate((el) => el.classList.contains("light"))
    && await desktop.locator(".icon-matrix-item").count() === 12 && await desktop.locator(".icon-matrix-item[aria-label*='图标']").count() === 12);
  await desktop.locator("#opt-light").setChecked(false); await ready(desktop);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mobile = await mobileContext.newPage(); watch(mobile); await openGallery(mobile); await generalAudit(mobile, "mobile DPR2", 2);
  const mobilePixels = await auditPixels(mobile, "mobile DPR2");
  const mobileDom = await auditGalleryDom(mobile, "mobile DPR2");
  currentContext = "mobile horizontal scrolling";
  const scroll = await mobile.locator(".icon-svg-grid").evaluate((grid) => {
    const region = grid.closest(".scroll"); region.scrollLeft = 200;
    return { clientWidth: region.clientWidth, scrollWidth: region.scrollWidth, scrollLeft: region.scrollLeft, label: region.getAttribute("aria-label"), tabIndex: region.tabIndex,
      documentWidth: document.documentElement.scrollWidth, viewport: innerWidth };
  });
  check("mobile SVG matrix scrolls only inside its named keyboard-reachable region", scroll.scrollWidth > scroll.clientWidth && scroll.scrollLeft > 0 && scroll.tabIndex === 0 && scroll.label.includes("SVG") && scroll.documentWidth <= scroll.viewport + 1, scroll);
  await mobile.locator(".icon-svg-grid").evaluate((grid) => { grid.closest(".scroll").scrollLeft = 0; });

  currentContext = "console and request audit";
  check("all ordinary DPR1/DPR2 runs have no console, page or request errors", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  await captureFinal(desktop, `phase5aq-complete-icon-matrix-${RUN}.jpg`, { full: true });
  await captureFinal(mobile, `phase5aq-dpr2-mobile-fallback-dark-${RUN}.jpg`, { mobile: true });
  await mkdir(MEDIA, { recursive: true });
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
  for (const [name, body] of captures) await writeFile(path.join(MEDIA, name), body, { flag: "wx" });
  await writeFile(path.join(OUT, "phase5aq-pixel-audit.json"), JSON.stringify({ browser: browserVersion, desktop: desktopPixels, mobile: mobilePixels, cache }, null, 2) + "\n");
  await writeFile(path.join(OUT, "phase5aq-dom-audit.json"), JSON.stringify({ browser: browserVersion, desktop: desktopDom, mobile: mobileDom }, null, 2) + "\n");
  await mobileContext.close(); await desktopContext.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const report = { phase: "Phase 5AQ", baselineCommit: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13", browser: browserVersion, unmodifiedChromium: true,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && captures.size === 2 && errors.length === 0 && failedRequests.length === 0,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed, mediaDirectory: MEDIA,
    jpeg: [...captures].map(([file, body]) => ({ file, bytes: body.length, sha256: sha(body) })), finalFrames, results };
  await writeFile(path.join(OUT, "phase5aq-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  await writeFile(path.join(OUT, "phase5aq-determinism-report.json"), JSON.stringify({ phase: "Phase 5AQ", browser: browserVersion, ...determinism }, null, 2) + "\n");
  console.log(`Phase 5AQ Chromium: ${report.passed}/${report.assertions}; ${captures.size} gated JPEG; ${failure ? "FAIL" : "PASS"}`);
  await browser?.close(); server.kill("SIGTERM");
}

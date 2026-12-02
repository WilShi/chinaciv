import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ae");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5ae-desktop-help.jpg", "phase5ae-desktop-lens-minimap.jpg",
  "phase5ae-mobile-minimap.jpg", "phase5ae-desktop-layered-close.jpg",
];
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
let browser, browserVersion = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

await mkdir(OUT, { recursive: true });
await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
function watch(page, label) {
  page.on("pageerror", (error) => errors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") errors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function camera(page) {
  return page.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale,
    panX: window.__app.cam.pan.x, panY: window.__app.cam.pan.y, moving: window.__app.cam.moving }));
}
async function canvasState(page) {
  const data = await page.evaluate(() => ({ map: document.getElementById("map").toDataURL("image/png"),
    minimap: document.getElementById("minimap").toDataURL("image/png") }));
  return { mapSha256: sha(data.map), minimapSha256: sha(data.minimap), mapBytes: data.map.length, minimapBytes: data.minimap.length };
}
async function clickMinimap(page, fx, fy) {
  const box = await page.locator("#minimap").boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await settle(page);
  return page.evaluate(({ fx, fy }) => ({ x: window.__app.cam.x, y: window.__app.cam.y,
    expectedX: window.__app.data.world.width * fx, expectedY: window.__app.data.world.height * fy }), { fx, fy });
}
async function dragMinimap(page, from, to) {
  const box = await page.locator("#minimap").boundingBox();
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]); await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 }); await page.mouse.up();
  await settle(page);
}
async function viewBoxEvidence(page) {
  return page.evaluate(() => {
    const app = window.__app, canvas = document.getElementById("minimap"), context = canvas.getContext("2d");
    if (!window.__phase5aeOriginalStroke) {
      window.__phase5aeOriginalStroke = context.strokeRect;
      context.strokeRect = function (...args) { window.__phase5aeStroke = args; return window.__phase5aeOriginalStroke.apply(this, args); };
    }
    app.minimap.sig = ""; app.minimap.draw();
    const args = window.__phase5aeStroke, view = app.cam.view(), k = app.minimap.k * app.minimap.dpr;
    const expected = [view.x0 * k, view.y0 * k, (view.x1 - view.x0) * k, (view.y1 - view.y0) * k];
    return { args, expected, dpr: app.minimap.dpr, width: canvas.width, height: canvas.height,
      expectedWidth: app.minimap.cssW * app.minimap.dpr, expectedHeight: app.minimap.cssH * app.minimap.dpr };
  });
}
async function touchTap(page, selector) {
  const box = await page.locator(selector).boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}
async function keySnapshot(page) {
  return page.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale,
    lens: window.__app.state.lens?.id || null, resources: window.__app.state.showResources, mode: window.__app.mode }));
}
function unchanged(before, after) {
  return JSON.stringify(before) === JSON.stringify(after);
}
async function frameState(page, kind) {
  return page.evaluate((captureKind) => {
    const app = window.__app, help = document.getElementById("help"), card = document.querySelector(".help-card");
    const mm = document.getElementById("minimap-wrap"), toggle = document.getElementById("btn-minimap");
    const state = {
      kind: captureKind, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      lens: app.state.lens?.id || null, resources: app.state.showResources, mode: app.mode,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale },
      help: { open: app.help.isOpen, text: card.innerText, focus: document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || "",
        card: card ? { clientHeight: card.clientHeight, scrollHeight: card.scrollHeight } : null },
      pedia: app.pedia.isOpen, search: app.search.isOpen, share: app.share.isOpen, report: app.reports.isOpen,
      lensPicker: app.lensDock.pickerOpen, mapMenu: !document.getElementById("map-layers-pop").hidden,
      minimap: { display: getComputedStyle(mm).display, pressed: toggle.getAttribute("aria-pressed"), label: toggle.getAttribute("aria-label") },
      hash: location.hash,
      map: document.getElementById("map").toDataURL("image/png"), minimapPixels: document.getElementById("minimap").toDataURL("image/png"),
    };
    return state;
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
  const { map: beforeMap, minimapPixels: beforeMinimap, ...beforeUI } = before;
  const { map: afterMap, minimapPixels: afterMinimap, ...afterUI } = after;
  const frameHash = sha(afterMap), minimapFrameHash = sha(afterMinimap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && sha(beforeMinimap) === minimapFrameHash
    && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/main-map/minimap frame at JPEG quality 90`, consistent,
    { frameHash, minimapFrameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height,
    frameHash, minimapFrameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const desktop = await desktopContext.newPage(); watch(desktop, "desktop"); await ready(desktop);
  const nationalCamera = await camera(desktop);
  check("protected Taiwan/Nanjing/Ningbo identities and production world remain intact", await desktop.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((row) => row.id === "100000_JD") && app.w.grid.size === 14640;
  }));
  const initialPixels = await canvasState(desktop);
  check("initial main-map and current-colour minimap buffers are real and nonempty", initialPixels.mapBytes > 100000 && initialPixels.minimapBytes > 10000, initialPixels);
  const initialViewBox = await viewBoxEvidence(desktop);
  check("DPR1 minimap backing store and viewport stroke exactly match camera view", initialViewBox.dpr === 1
    && initialViewBox.width === initialViewBox.expectedWidth && initialViewBox.height === initialViewBox.expectedHeight
    && JSON.stringify(initialViewBox.args) === JSON.stringify(initialViewBox.expected), initialViewBox);

  let point = await clickMinimap(desktop, 0.28, 0.35);
  check("home-view minimap click maps through the rounded rendered rectangle", Math.abs(point.x - point.expectedX) < 0.001
    && Math.abs(point.y - point.expectedY) < 0.001, point);
  await desktop.locator("#map").focus(); await desktop.keyboard.press("+"); await settle(desktop);
  point = await clickMinimap(desktop, 0.7, 0.42);
  check("zoomed minimap click maps to the same real-world fractions", Math.abs(point.x - point.expectedX) < 0.001
    && Math.abs(point.y - point.expectedY) < 0.001, point);
  await dragMinimap(desktop, [0.2, 0.3], [0.65, 0.6]);
  check("minimap drag commits its exact release position", await desktop.evaluate(() => Math.abs(window.__app.cam.x / window.__app.data.world.width - 0.65) < 0.001
    && Math.abs(window.__app.cam.y / window.__app.data.world.height - 0.6) < 0.001));
  await dragMinimap(desktop, [0.5, 0.5], [1.8, 1.7]);
  check("captured drag beyond bottom-right clamps to the real world maximum", await desktop.evaluate(() => window.__app.cam.x === window.__app.data.world.width
    && window.__app.cam.y === window.__app.data.world.height));
  await dragMinimap(desktop, [0.5, 0.5], [-0.8, -0.7]);
  check("captured drag beyond top-left clamps to zero", await desktop.evaluate(() => window.__app.cam.x === 0 && window.__app.cam.y === 0));

  const mm = await desktop.locator("#minimap").boundingBox();
  await desktop.mouse.move(mm.x + mm.width * 0.4, mm.y + mm.height * 0.4); await desktop.mouse.down();
  await desktop.evaluate(() => document.getElementById("minimap").dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true })));
  const beforeCancel = await camera(desktop);
  await desktop.mouse.move(mm.x + mm.width * 0.8, mm.y + mm.height * 0.75); await settle(desktop);
  const afterCancel = await camera(desktop);
  check("pointercancel releases capture and prevents any later ghost jump", beforeCancel.x === afterCancel.x && beforeCancel.y === afterCancel.y
    && await desktop.evaluate(() => !document.getElementById("minimap").hasPointerCapture(1)), { beforeCancel, afterCancel });
  await desktop.mouse.up();
  await desktop.mouse.move(mm.x + mm.width * 0.35, mm.y + mm.height * 0.4); await desktop.mouse.down();
  await desktop.evaluate(() => document.getElementById("minimap").releasePointerCapture(1));
  const beforeLost = await camera(desktop);
  await desktop.mouse.move(mm.x + mm.width * 0.75, mm.y + mm.height * 0.7); await settle(desktop);
  const afterLost = await camera(desktop);
  check("lostpointercapture also ends the gesture without a ghost jump", beforeLost.x === afterLost.x && beforeLost.y === afterLost.y, { beforeLost, afterLost });
  await desktop.mouse.up();

  await desktop.locator("#map").focus(); await desktop.keyboard.press("0"); await settle(desktop);
  const terrainPixels = await canvasState(desktop);
  await desktop.locator('#lens-quick [data-id="gdp"]').click(); await settle(desktop);
  const gdpPixels = await canvasState(desktop);
  check("terrain to GDP changes both final main-map and minimap pixels", terrainPixels.mapSha256 !== gdpPixels.mapSha256
    && terrainPixels.minimapSha256 !== gdpPixels.minimapSha256, { terrain: terrainPixels, gdp: gdpPixels });
  pixelEvidence.lens = { terrain: terrainPixels, gdp: gdpPixels };
  await desktop.keyboard.press("+"); await settle(desktop);
  const zoomedViewBox = await viewBoxEvidence(desktop);
  check("viewport rectangle remains exact after keyboard zoom and lens rebuild", JSON.stringify(zoomedViewBox.args) === JSON.stringify(zoomedViewBox.expected), zoomedViewBox);

  await desktop.locator("#btn-help").click();
  const helpRows = await desktop.locator(".help-row").evaluateAll((rows) => rows.map((row) => ({
    keys: [...row.querySelectorAll("kbd")].map((key) => key.textContent), text: row.innerText,
  })));
  check("Help lists 0/R/mobile toggle and preserves double-click/pinch/minimap instructions", helpRows.some((row) => row.keys.join() === "0" && row.text.includes("全国"))
    && helpRows.some((row) => row.keys.join() === "R" && row.text.includes("资源"))
    && helpRows.some((row) => row.keys.join() === "手机小地图按钮" && row.text.includes("显示或隐藏"))
    && helpRows.some((row) => row.keys.includes("双击")) && helpRows.some((row) => row.keys.includes("双指"))
    && helpRows.some((row) => row.keys.includes("小地图")), helpRows);
  check("Help opens on its close button with three real reachable links", await desktop.evaluate(() => document.activeElement === document.querySelector(".help-close")
    && document.querySelectorAll(".help-card a[href]").length === 3));
  await desktop.keyboard.press("Tab");
  check("Tab advances from close to the gallery link instead of trapping on close", await desktop.evaluate(() => document.activeElement?.getAttribute("href") === "dev/art.html"));
  await desktop.keyboard.press("Tab"); await desktop.keyboard.press("Tab");
  check("all Help links participate in normal sequential focus", await desktop.evaluate(() => document.activeElement?.getAttribute("href") === "chinaciv-source.zip"));
  await desktop.keyboard.press("Tab");
  check("Tab wraps the last real Help link to close", await desktop.evaluate(() => document.activeElement === document.querySelector(".help-close")));
  await desktop.keyboard.press("Shift+Tab");
  check("Shift-Tab wraps close to the last real Help link", await desktop.evaluate(() => document.activeElement?.getAttribute("href") === "chinaciv-source.zip"));
  await desktop.keyboard.press("Shift+Tab"); await desktop.keyboard.press("Shift+Tab"); await desktop.keyboard.press("Shift+Tab");
  check("reverse traversal reaches gallery and wraps back to close", await desktop.evaluate(() => document.activeElement === document.querySelector(".help-close")));
  await desktop.evaluate(() => {
    window.__phase5aeLinks = [];
    document.getElementById("help").addEventListener("click", (event) => {
      const link = event.target.closest("a[href]");
      if (!link) return;
      event.preventDefault(); window.__phase5aeLinks.push(link.getAttribute("href"));
    }, true);
  });
  await desktop.keyboard.press("Tab"); await desktop.keyboard.press("Enter");
  check("keyboard Enter activates a real Help link", await desktop.evaluate(() => window.__phase5aeLinks.join() === "dev/art.html"));
  await captureFinal(desktop, jpegNames[0], "help");
  await desktop.keyboard.press("Escape");
  check("Help Escape closes and restores the invoking Help button", await desktop.evaluate(() => !window.__app.help.isOpen
    && document.activeElement === document.getElementById("btn-help")));
  await desktop.locator("#btn-help").click(); await desktop.locator(".help-close").click();
  check("Help close button restores its invoking control", await desktop.evaluate(() => !window.__app.help.isOpen
    && document.activeElement === document.getElementById("btn-help")));
  await desktop.locator("#btn-help").click(); await desktop.mouse.click(5, 100);
  check("Help backdrop closes and restores focus", await desktop.evaluate(() => !window.__app.help.isOpen
    && document.activeElement === document.getElementById("btn-help")));

  await desktop.locator("#btn-share").click(); await desktop.keyboard.press("?");
  check("Help layers over share without closing the covered popover", await desktop.evaluate(() => window.__app.help.isOpen && window.__app.share.isOpen));
  await desktop.keyboard.press("Escape");
  check("first layered Escape closes only Help and restores share action focus", await desktop.evaluate(() => !window.__app.help.isOpen && window.__app.share.isOpen
    && document.activeElement === document.querySelector('#share-pop [data-act="copy"]')));
  await desktop.keyboard.press("Escape");
  check("second layered Escape closes share and restores its button", await desktop.evaluate(() => !window.__app.share.isOpen
    && document.activeElement === document.getElementById("btn-share")));
  await desktop.locator("#btn-pedia").click(); await desktop.keyboard.press("?");
  check("Help is topmost over Almanac", await desktop.evaluate(() => window.__app.help.isOpen && window.__app.pedia.isOpen));
  await desktop.keyboard.press("Escape");
  check("closing Help over Almanac restores the Almanac navigation focus", await desktop.evaluate(() => !window.__app.help.isOpen && window.__app.pedia.isOpen
    && document.activeElement?.matches("#pedia-nav button")));
  await captureFinal(desktop, jpegNames[3], "layered-close");
  await desktop.keyboard.press("Escape");
  check("next Escape closes Almanac and restores its invoking button", await desktop.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia")));

  await desktop.locator("#btn-share").click(); await desktop.evaluate(() => window.__app.pedia.open());
  await desktop.keyboard.press("Escape");
  check("Almanac over share closes first and returns focus to the visible share action", await desktop.evaluate(() => !window.__app.pedia.isOpen && window.__app.share.isOpen
    && document.activeElement === document.querySelector('#share-pop [data-act="copy"]')));
  await desktop.keyboard.press("Escape");
  await desktop.locator("#btn-lenses").click(); await desktop.evaluate(() => window.__app.pedia.open());
  await desktop.keyboard.press("Escape");
  check("Almanac over lens picker closes first without changing the picker", await desktop.evaluate(() => !window.__app.pedia.isOpen && window.__app.lensDock.pickerOpen
    && document.activeElement?.matches("#lens-picker .lp-tile")));
  await desktop.keyboard.press("Escape");
  check("following Escape closes lens picker and restores More", await desktop.evaluate(() => !window.__app.lensDock.pickerOpen
    && document.activeElement === document.getElementById("btn-lenses")));
  await desktop.locator("#btn-maplayers").click(); await desktop.evaluate(() => window.__app.pedia.open());
  await desktop.keyboard.press("Escape");
  check("Almanac over map menu closes first and returns focus to the menu row", await desktop.evaluate(() => !window.__app.pedia.isOpen
    && !document.getElementById("map-layers-pop").hidden && document.activeElement?.matches("#map-layers-pop [data-toggle]")));
  await desktop.keyboard.press("Escape");
  check("following Escape closes only the map menu and restores its button", await desktop.evaluate(() => document.getElementById("map-layers-pop").hidden
    && document.activeElement === document.getElementById("btn-maplayers")));
  const reportButton = desktop.locator("[data-report]").first();
  await reportButton.click();
  check("national report opens on its real invoking statistic", await desktop.evaluate(() => window.__app.reports.isOpen));
  await desktop.keyboard.press("Escape");
  check("report Escape closes and restores its invoking statistic", await desktop.evaluate(() => !window.__app.reports.isOpen
    && document.activeElement === document.querySelector("[data-report]")));

  await desktop.evaluate(() => { window.__app.setLens(null); window.__app.home(); }); await settle(desktop);
  await desktop.locator("#map").focus();
  check("main map is a real keyboard focus target", await desktop.evaluate(() => document.activeElement === document.getElementById("map")));
  const directions = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
  for (const [key, [dx, dy]] of Object.entries(directions)) {
    await desktop.locator("#map").focus();
    const before = await camera(desktop);
    await desktop.keyboard.down(key); await desktop.waitForTimeout(100); await desktop.keyboard.up(key); await settle(desktop);
    const after = await camera(desktop);
    check(`${key} executes its documented pan direction and keyup stops motion`, (dx === 0 || (after.x - before.x) * dx > 0)
      && (dy === 0 || (after.y - before.y) * dy > 0) && after.panX === 0 && after.panY === 0 && !after.moving, { before, after });
  }
  await desktop.locator("#map").focus(); await desktop.keyboard.down("ArrowRight"); await desktop.waitForTimeout(100);
  await desktop.evaluate(() => window.dispatchEvent(new Event("blur")));
  const blurBefore = await camera(desktop); await desktop.waitForTimeout(180); const blurAfter = await camera(desktop);
  check("window blur clears held-key panning without a fling", blurBefore.panX === 0 && blurBefore.panY === 0
    && blurBefore.x === blurAfter.x && blurBefore.y === blurAfter.y, { blurBefore, blurAfter });
  await desktop.keyboard.up("ArrowRight");

  await desktop.keyboard.press("0"); await settle(desktop);
  const zoomHome = await camera(desktop);
  await desktop.keyboard.press("+"); await settle(desktop); const zoomIn = await camera(desktop);
  await desktop.keyboard.press("-"); await settle(desktop); const zoomOut = await camera(desktop);
  check("+ and - execute real eased camera zoom", zoomIn.scale > zoomHome.scale && zoomOut.scale < zoomIn.scale
    && Math.abs(zoomOut.scale / zoomHome.scale - 1) < 0.01, { zoomHome, zoomIn, zoomOut });
  await desktop.mouse.move(760, 390); const wheelBefore = await camera(desktop);
  await desktop.mouse.wheel(0, -180); await settle(desktop);
  check("mouse wheel zooms the real map", (await camera(desktop)).scale > wheelBefore.scale);
  await desktop.keyboard.press("0"); await settle(desktop); await desktop.evaluate(() => window.__app.hash.flush());
  const homeEvidence = await desktop.evaluate(() => ({ scale: window.__app.cam.scale, fitScale: window.__app.cam.fitScale,
    x: window.__app.cam.x, y: window.__app.cam.y, hash: location.hash, focus: document.activeElement?.id || document.activeElement?.tagName }));
  check("0 restores the national camera and leaves a restorable URL", Math.abs(homeEvidence.scale - nationalCamera.scale) / nationalCamera.scale < 0.001
    && Math.abs(homeEvidence.x - nationalCamera.x) < 0.001 && Math.abs(homeEvidence.y - nationalCamera.y) < 0.001
    && (!homeEvidence.hash.includes("at=") || (new URLSearchParams(homeEvidence.hash.slice(1)).get("at") || "").split(",").length === 3), homeEvidence);

  await desktop.locator("#map").focus(); await desktop.keyboard.press("L");
  check("L advances from terrain to GDP", await desktop.evaluate(() => window.__app.state.lens?.id === "gdp"));
  await desktop.keyboard.press("L");
  check("second L advances to population", await desktop.evaluate(() => window.__app.state.lens?.id === "population"));
  await desktop.keyboard.press("Shift+L");
  check("Shift-L returns to GDP", await desktop.evaluate(() => window.__app.state.lens?.id === "gdp"));
  await desktop.keyboard.press("r");
  check("R hides the real resource layer and synchronizes ARIA", await desktop.evaluate(() => !window.__app.state.showResources
    && document.getElementById("btn-res").getAttribute("aria-pressed") === "false"));
  await desktop.keyboard.press("r");
  check("second R restores resources", await desktop.evaluate(() => window.__app.state.showResources
    && document.getElementById("btn-res").getAttribute("aria-pressed") === "true"));

  await desktop.locator("#search-input").fill("Nanjing"); await desktop.locator("#search-input").blur(); await desktop.waitForTimeout(200);
  await desktop.keyboard.press("/");
  check("/ focuses and selects the existing search text", await desktop.evaluate(() => document.activeElement === document.getElementById("search-input")
    && document.getElementById("search-input").selectionEnd === document.getElementById("search-input").value.length));
  await desktop.locator("#search-input").blur(); await desktop.waitForTimeout(200); await desktop.keyboard.press("Control+k");
  check("Ctrl-K focuses and selects search", await desktop.evaluate(() => document.activeElement === document.getElementById("search-input")
    && document.getElementById("search-input").selectionEnd === 7));
  await desktop.locator("#search-input").blur(); await desktop.waitForTimeout(200); await desktop.keyboard.press("Meta+k");
  check("Meta-K follows the same real search route", await desktop.evaluate(() => document.activeElement === document.getElementById("search-input")
    && document.getElementById("search-input").selectionEnd === 7));
  await desktop.locator("#search-input").fill(""); await desktop.locator("#search-input").blur(); await desktop.waitForTimeout(200);

  await desktop.locator("#map").focus(); await desktop.keyboard.press("0"); await settle(desktop);
  await desktop.evaluate(() => {
    window.__phase5aeDoubleEvents = [];
    for (const type of ["pointerdown", "pointerup", "click", "dblclick"]) {
      document.getElementById("map").addEventListener(type, (event) => window.__phase5aeDoubleEvents.push({
        type, at: performance.now(), detail: event.detail, x: event.clientX, y: event.clientY,
        scale: window.__app.cam.scale, moving: window.__app.cam.moving, panelHidden: document.getElementById("city-panel").hidden,
      }));
    }
  });
  const doubleBefore = await camera(desktop);
  await desktop.mouse.dblclick(760, 390, { delay: 35 }); await settle(desktop);
  const doubleAfter = await camera(desktop), doublePanelHidden = await desktop.locator("#city-panel").isHidden();
  const doubleEvents = await desktop.evaluate(() => window.__phase5aeDoubleEvents);

  await desktop.keyboard.press("0"); await settle(desktop);
  await desktop.evaluate(() => { window.__phase5aeDoubleEvents = []; });
  const slowDoubleBefore = await camera(desktop);
  await desktop.mouse.move(760, 390);
  await desktop.mouse.down({ clickCount: 1 }); await desktop.mouse.up({ clickCount: 1 });
  await desktop.waitForTimeout(120);
  await desktop.mouse.down({ clickCount: 2 });
  await desktop.waitForTimeout(320);
  await desktop.mouse.up({ clickCount: 2 }); await settle(desktop);
  const slowDoubleAfter = await camera(desktop), slowDoublePanelHidden = await desktop.locator("#city-panel").isHidden();
  const slowDoubleEvents = await desktop.evaluate(() => window.__phase5aeDoubleEvents);
  check("real mouse double-click zooms at the map position without opening a panel", doubleAfter.scale > doubleBefore.scale * 1.8 && doublePanelHidden
    && slowDoubleAfter.scale > slowDoubleBefore.scale * 1.8 && slowDoublePanelHidden
    && doubleEvents.some((event) => event.type === "dblclick") && slowDoubleEvents.some((event) => event.type === "dblclick"),
  { doubleBefore, doubleAfter, doublePanelHidden, doubleEvents, slowDoubleBefore, slowDoubleAfter, slowDoublePanelHidden, slowDoubleEvents });
  await desktop.keyboard.press("0"); await settle(desktop);
  const mapDragBefore = await camera(desktop);
  await desktop.mouse.move(760, 390); await desktop.mouse.down(); await desktop.mouse.move(830, 430, { steps: 5 }); await desktop.mouse.up(); await settle(desktop);
  const mapDragAfter = await camera(desktop);
  check("documented main-map drag pans the camera", mapDragAfter.x < mapDragBefore.x && mapDragAfter.y < mapDragBefore.y, { mapDragBefore, mapDragAfter });

  await desktop.locator("#map").focus(); await desktop.keyboard.press("0"); await settle(desktop);
  let controlBefore = await keySnapshot(desktop);
  await desktop.locator("#search-input").fill(""); await desktop.locator("#search-input").pressSequentially("lR0?+-/", { delay: 5 });
  await desktop.locator("#search-input").press("ArrowLeft"); await desktop.locator("#search-input").press("ArrowRight");
  check("text input owns letters, signs, slash, question mark and arrows", unchanged(controlBefore, await keySnapshot(desktop))
    && await desktop.locator("#search-input").inputValue() === "lR0?+-/", { before: controlBefore, after: await keySnapshot(desktop) });
  await desktop.locator("#search-input").fill(""); await desktop.locator("#search-input").blur(); await desktop.waitForTimeout(200);
  controlBefore = await keySnapshot(desktop);
  await desktop.locator("#btn-res").focus(); await desktop.keyboard.press("ArrowRight"); await desktop.keyboard.press("l");
  await desktop.keyboard.press("0"); await desktop.keyboard.press("+"); await desktop.waitForTimeout(180);
  check("focused buttons do not leak arrows or global map shortcuts", unchanged(controlBefore, await keySnapshot(desktop)),
    { before: controlBefore, after: await keySnapshot(desktop) });
  const resourceBeforeEnter = await desktop.evaluate(() => window.__app.state.showResources);
  await desktop.locator("#btn-res").press("Enter");
  check("button Enter retains exactly its native single activation", await desktop.evaluate((before) => window.__app.state.showResources === !before, resourceBeforeEnter));
  await desktop.locator("#btn-res").press("Enter");

  await desktop.evaluate(() => window.__app.setLens("gdp")); await settle(desktop);
  controlBefore = await keySnapshot(desktop);
  await desktop.locator(".lg-scale").focus(); await desktop.keyboard.press("ArrowRight");
  check("legend slider owns arrows and updates its band without camera motion", await desktop.evaluate(() => Array.isArray(window.__app.state.band))
    && (await camera(desktop)).x === controlBefore.x && (await camera(desktop)).y === controlBefore.y);
  await desktop.keyboard.press("r"); await desktop.keyboard.press("l"); await desktop.keyboard.press("0"); await desktop.keyboard.press("+"); await settle(desktop);
  check("legend slider also owns non-arrow map shortcuts", unchanged(controlBefore, await keySnapshot(desktop)),
    { before: controlBefore, after: await keySnapshot(desktop) });
  await desktop.locator(".lg-scale").press("Escape");
  check("slider Escape clears only its band and preserves GDP", await desktop.evaluate(() => window.__app.state.band === null && window.__app.state.lens?.id === "gdp"));

  controlBefore = await keySnapshot(desktop);
  await desktop.locator("#btn-lenses").click(); const pickerFocusBefore = await desktop.evaluate(() => document.activeElement?.dataset?.id);
  await desktop.keyboard.press("ArrowRight"); await desktop.keyboard.press("r"); await desktop.keyboard.press("l"); await desktop.keyboard.press("0"); await desktop.keyboard.press("+"); await settle(desktop);
  check("lens picker retains local navigation and isolates global shortcuts", await desktop.evaluate((before) => document.activeElement?.dataset?.id !== before, pickerFocusBefore)
    && unchanged(controlBefore, await keySnapshot(desktop)), { before: controlBefore, after: await keySnapshot(desktop) });
  await desktop.keyboard.press("Escape");

  controlBefore = await keySnapshot(desktop);
  await desktop.locator("#btn-share").click(); await desktop.keyboard.press("ArrowRight"); await desktop.keyboard.press("r");
  await desktop.keyboard.press("l"); await desktop.keyboard.press("0"); await desktop.keyboard.press("+"); await settle(desktop);
  check("share controls isolate all map keyboard routes", unchanged(controlBefore, await keySnapshot(desktop)),
    { before: controlBefore, after: await keySnapshot(desktop) });
  await desktop.keyboard.press("Escape");
  await reportButton.click(); controlBefore = await keySnapshot(desktop);
  await desktop.keyboard.press("ArrowRight"); await desktop.keyboard.press("r"); await desktop.keyboard.press("l");
  await desktop.keyboard.press("0"); await desktop.keyboard.press("+"); await settle(desktop);
  check("report controls isolate map keyboard routes", unchanged(controlBefore, await keySnapshot(desktop)),
    { before: controlBefore, after: await keySnapshot(desktop) });
  await desktop.keyboard.press("Escape");

  await desktop.locator("#btn-advisors").click(); await desktop.locator("#btn-share").click(); await desktop.locator("#search-input").fill("南京");
  await desktop.waitForFunction(() => window.__app.search.isOpen && !document.getElementById("search-results").hidden);
  const advisorHash = await desktop.evaluate(() => { window.__app.hash.flush(); return location.hash; });
  await desktop.keyboard.press("Escape");
  check("search→share→Advisor Escape first closes only search results", await desktop.evaluate(() => document.getElementById("search-results").hidden
    && document.getElementById("search-input").getAttribute("aria-expanded") === "false" && window.__app.share.isOpen
    && window.__app.mode === "advisor" && document.activeElement === document.getElementById("search-input")));
  await desktop.keyboard.press("Escape");
  check("second Escape releases search focus while preserving share and Advisor", await desktop.evaluate(() => window.__app.share.isOpen && window.__app.mode === "advisor"
    && document.activeElement !== document.getElementById("search-input")));
  await desktop.keyboard.press("Escape");
  check("third Escape closes share and preserves Advisor and its URL", await desktop.evaluate(() => !window.__app.share.isOpen && window.__app.mode === "advisor")
    && await desktop.evaluate(() => location.hash) === advisorHash);
  await desktop.keyboard.press("Escape"); await settle(desktop); await desktop.evaluate(() => window.__app.hash.flush());
  check("fourth Escape exits Advisor and removes only its URL state", await desktop.evaluate(() => window.__app.mode === null && !location.hash.includes("advisor=")));

  await desktop.evaluate((id) => { window.__app.selectCity(id, { fly: false }); window.__app.hash.flush(); }, NANJING);
  await desktop.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151385" && !document.getElementById("city-panel").hidden);
  check("city panel opens with the protected stable ID and deep link", await desktop.evaluate(() => location.hash.includes("city=ne-1159151385")));
  await desktop.keyboard.press("Escape"); await desktop.evaluate(() => window.__app.hash.flush());
  check("panel Escape clears selection/panel and its city URL without changing the lens", await desktop.evaluate(() => window.__app.state.selectedCity === null
    && document.getElementById("city-panel").hidden && !location.hash.includes("city=") && window.__app.state.lens?.id === "gdp"));
  await desktop.evaluate((id) => window.__app.setMode("city", { id }), NANJING);
  await desktop.waitForFunction(() => window.__app.mode === "city" && window.__app.cityView.city?.id === "ne-1159151385");
  await desktop.evaluate(() => window.__app.hash.flush());
  await desktop.keyboard.press("Escape"); await settle(desktop); await desktop.evaluate(() => window.__app.hash.flush());
  check("City View mode Escape precedes any remaining panel and removes view=city", await desktop.evaluate(() => window.__app.mode === null
    && !location.hash.includes("view=city") && !document.body.classList.contains("city-mode")));

  await desktop.evaluate(() => { window.__app.clearSelection(); window.__app.setLens("gdp"); window.__app.home(); }); await settle(desktop);
  await clickMinimap(desktop, 0.62, 0.58); await desktop.locator("#map").focus(); await desktop.keyboard.press("+"); await settle(desktop);
  await captureFinal(desktop, jpegNames[1], "lens-minimap");

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile"); await ready(mobile);
  const mobileInitial = await mobile.evaluate(() => ({ display: getComputedStyle(document.getElementById("minimap-wrap")).display,
    pressed: document.getElementById("btn-minimap").getAttribute("aria-pressed"), label: document.getElementById("btn-minimap").getAttribute("aria-label"),
    controls: document.getElementById("btn-minimap").getAttribute("aria-controls"), scrollWidth: document.documentElement.scrollWidth }));
  check("390×844 minimap starts hidden with Chinese show label and correct ARIA", mobileInitial.display === "none" && mobileInitial.pressed === "false"
    && mobileInitial.label === "显示小地图" && mobileInitial.controls === "minimap-wrap" && mobileInitial.scrollWidth === 390, mobileInitial);
  await touchTap(mobile, "#btn-minimap"); await settle(mobile);
  check("real touch toggle shows the mobile minimap with Chinese hide state and no overflow", await mobile.evaluate(() => getComputedStyle(document.getElementById("minimap-wrap")).display !== "none"
    && document.getElementById("btn-minimap").getAttribute("aria-pressed") === "true"
    && document.getElementById("btn-minimap").getAttribute("aria-label") === "隐藏小地图" && document.documentElement.scrollWidth <= innerWidth));
  const mobileCdp = await mobile.context().newCDPSession(mobile);
  const mobileBox = await mobile.locator("#minimap").boundingBox();
  const tp = (fx, fy, id) => ({ x: mobileBox.x + mobileBox.width * fx, y: mobileBox.y + mobileBox.height * fy, id });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(0.25, 0.3, 1)] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(0.65, 0.6, 1)] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await settle(mobile);
  check("real mobile touch drag commits the release world coordinate", await mobile.evaluate(() => Math.abs(window.__app.cam.x / window.__app.data.world.width - 0.65) < 0.001
    && Math.abs(window.__app.cam.y / window.__app.data.world.height - 0.6) < 0.001));
  await captureFinal(mobile, jpegNames[2], "mobile-minimap");

  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(0.25, 0.3, 1), tp(0.7, 0.65, 2)] });
  const beforeSecond = await camera(mobile);
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(0.25, 0.3, 1), tp(0.82, 0.72, 2)] }); await settle(mobile);
  const afterSecond = await camera(mobile);
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  check("second minimap finger neither jumps nor steals the active gesture", beforeSecond.x === afterSecond.x && beforeSecond.y === afterSecond.y, { beforeSecond, afterSecond });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(0.3, 0.35, 1)] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  const beforeTouchCancel = await camera(mobile);
  await mobile.evaluate(() => document.getElementById("minimap").dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 300, clientY: 500, bubbles: true })));
  await settle(mobile); const afterTouchCancel = await camera(mobile);
  check("real touchCancel leaves no later synthetic or pointer ghost jump", beforeTouchCancel.x === afterTouchCancel.x && beforeTouchCancel.y === afterTouchCancel.y,
    { beforeTouchCancel, afterTouchCancel });

  await mobile.locator("#btn-help").click();
  const mobileHelp = await mobile.evaluate(() => {
    const card = document.querySelector(".help-card"), rect = card.getBoundingClientRect();
    return { rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, clientHeight: card.clientHeight,
      scrollHeight: card.scrollHeight, scrollWidth: document.documentElement.scrollWidth, links: card.querySelectorAll("a[href]").length,
      focused: document.activeElement === card.querySelector(".help-close") };
  });
  check("390×844 Help is scrollable, bounded, focused and has no horizontal overflow", mobileHelp.rect.left >= 0 && mobileHelp.rect.right <= 390
    && mobileHelp.rect.top >= 0 && mobileHelp.rect.bottom <= 844 && mobileHelp.scrollHeight > mobileHelp.clientHeight
    && mobileHelp.scrollWidth <= 390 && mobileHelp.links === 3 && mobileHelp.focused, mobileHelp);
  await mobile.keyboard.press("Shift+Tab");
  check("mobile Help reverse focus reaches the real last link and scrolls it into view", await mobile.evaluate(() => {
    const active = document.activeElement, rect = active.getBoundingClientRect();
    return active?.getAttribute("href") === "chinaciv-source.zip" && rect.top >= 0 && rect.bottom <= innerHeight;
  }));
  await mobile.keyboard.press("Tab"); await mobile.keyboard.press("Escape");
  check("mobile Help close restores the invoking Help button without overflow", await mobile.evaluate(() => !window.__app.help.isOpen
    && document.activeElement === document.getElementById("btn-help") && document.documentElement.scrollWidth <= innerWidth));

  await touchTap(mobile, "#btn-minimap");
  check("second real touch toggle hides minimap and restores show ARIA", await mobile.evaluate(() => getComputedStyle(document.getElementById("minimap-wrap")).display === "none"
    && document.getElementById("btn-minimap").getAttribute("aria-pressed") === "false"
    && document.getElementById("btn-minimap").getAttribute("aria-label") === "显示小地图"));
  const pinchBefore = await camera(mobile);
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 160, y: 390, id: 1 }, { x: 230, y: 390, id: 2 }] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 105, y: 410, id: 1 }, { x: 285, y: 370, id: 2 }] });
  await mobileCdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await settle(mobile);
  const pinchAfter = await camera(mobile);
  check("real two-finger main-map pinch zooms and pans without horizontal overflow", pinchAfter.scale > pinchBefore.scale * 1.5
    && (pinchAfter.x !== pinchBefore.x || pinchAfter.y !== pinchBefore.y)
    && await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { pinchBefore, pinchAfter });
  await mobileCdp.detach();

  const dprContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const dprPage = await dprContext.newPage(); watch(dprPage, "focused-dpr2"); await ready(dprPage);
  const dprView = await viewBoxEvidence(dprPage);
  check("focused DPR2 minimap backing and viewport stroke remain exact", dprView.dpr === 2 && dprView.width === dprView.expectedWidth
    && dprView.height === dprView.expectedHeight && JSON.stringify(dprView.args) === JSON.stringify(dprView.expected), dprView);
  point = await clickMinimap(dprPage, 0.55, 0.45);
  check("focused DPR2 click still maps in CSS pixels to world coordinates", Math.abs(point.x - point.expectedX) < 0.001
    && Math.abs(point.y - point.expectedY) < 0.001, point);
  await dprContext.close();

  check("all Chromium contexts have zero console/page errors", errors.length === 0, errors);
  check("all required requests succeed without runtime network failures", failedRequests.length === 0, failedRequests);
  check("all four distinct asserted final frames are ready for gated JPEG output", captures.size === 4 && finalFrames.length === 4
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 4);
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AE", baseline: "08fa18f492cfeaff0a517fe34d0c166ef2cdbc0a", browser: browserVersion,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results,
    stableIds: { taiwan: "710000", nanjing: NANJING, nanjingAdcode: "320100", ningbo: NINGBO, ningboAdcode: "330200" },
    baselineEvidence: { report: "baseline/baseline-browser-report.json", passed: 4, assertions: 12,
      reproduced: ["rounded-height click mapping", "pointercancel ghost jump", "second-finger theft", "Help missing 0/R/mobile row", "Help links unreachable by Tab", "Almanac covered-share close order", "English open minimap label"],
      alreadyCorrect: ["nonempty main/minimap pixels", "minimap drag", "390px toggle visibility/no overflow"] },
    pixelEvidence, consoleErrors: errors, failedRequests, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, sha256: sha(captures.get(file)), bytes: captures.get(file).length })) : [],
  };
  await writeFile(path.join(OUT, "phase5ae-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AE report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

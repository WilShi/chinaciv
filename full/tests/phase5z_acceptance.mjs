import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5z");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = ["phase5z-desktop-nanjing.jpg", "phase5z-desktop-peer.jpg", "phase5z-portrait-sheet.jpg", "phase5z-landscape-dock.jpg"];
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [], pixelEvidence = {};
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

await mkdir(OUT, { recursive: true });
await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
};
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
const camera = (page) => page.evaluate(() => {
  const c = window.__app.cam;
  return { x: c.x, y: c.y, scale: c.scale };
});
const sameCamera = (a, b, tolerance = 0.02) => ["x", "y", "scale"].every((key) => Math.abs(a[key] - b[key]) <= tolerance * Math.max(1, Math.abs(b[key])));
async function appState(page) {
  return page.evaluate(() => {
    const app = window.__app, dock = document.querySelector(".app-dock-right"), panel = document.getElementById("city-panel");
    return {
      mode: app.mode, city: app.cityView.city?.id || null, selectedCity: app.state.selectedCity?.id || null,
      selectedState: app.state.selectedState, resources: app.state.showResources, lens: app.state.lens?.id || null,
      highlight: app.state.highlight ? [...app.state.highlight.cells || []] : null,
      bannerFocus: app.state.bannerFocus?.id || null, cityCount: app.state.cities.length,
      dock: dock && !dock.hidden ? { className: dock.className, transform: dock.style.transform, scrollTop: dock.scrollTop, label: dock.getAttribute("aria-label") } : null,
      quick: panel && !panel.hidden ? { kind: panel.dataset.kind, openButton: !!panel.querySelector(".cv-open") } : null,
      bodyCity: document.body.classList.contains("cv-on"), hash: location.hash,
      active: document.activeElement?.className || document.activeElement?.tagName,
    };
  });
}
async function mapFrame(page) {
  const data = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
  return sha(data);
}
async function stableMap(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 30 && stable < 3; i++) {
    current = await mapFrame(page);
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 3) await page.waitForTimeout(80);
  }
  if (stable < 3) throw new Error("map did not reach a stable final frame");
  return current;
}
async function mapClickCity(page, id = NANJING) {
  const point = await page.evaluate((cityId) => {
    const app = window.__app, city = app.cityById.get(cityId);
    const [x, y] = app.cam.toScreen(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell));
    return { x, y };
  }, id);
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction((cityId) => window.__app.mode === "city" && window.__app.cityView.city?.id === cityId, id);
  await settle(page);
}
async function searchCity(page, query, id) {
  const input = page.locator("#search-input");
  await input.fill(query);
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await input.press("Enter");
  await page.waitForFunction((cityId) => window.__app.state.selectedCity?.id === cityId && !!document.querySelector(".cv-open"), id);
  await settle(page);
}
async function openQuick(page, id) {
  await page.locator(".cv-open").click();
  await page.waitForFunction((cityId) => window.__app.mode === "city" && window.__app.cityView.city?.id === cityId, id);
  await settle(page);
}
async function closeCity(page) {
  await page.locator(".cv-close").click();
  await page.waitForFunction(() => window.__app.mode !== "city");
  await settle(page);
}
async function peerClick(page, index = 0) {
  const before = await page.evaluate(() => window.__app.cityView.city.id);
  const button = page.locator(".cv-dock [data-peer]").nth(index);
  const id = await button.getAttribute("data-peer");
  await button.click();
  await page.waitForFunction(({ before, id }) => window.__app.mode === "city" && window.__app.cityView.city?.id === id && id !== before, { before, id });
  await settle(page);
  return id;
}
async function hoverTip(page, id) {
  const point = await page.evaluate((cityId) => {
    const app = window.__app, city = app.cityById.get(cityId);
    const [x, y] = app.cam.toScreen(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell));
    return { x, y };
  }, id);
  await page.mouse.move(point.x, point.y); await page.waitForTimeout(150);
  return page.evaluate(() => ({ hidden: document.getElementById("tooltip").hidden, text: document.getElementById("tooltip").innerText }));
}
function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app, dock = document.querySelector(".cv-dock"), rect = dock?.getBoundingClientRect();
    const controlRect = (selector) => {
      const element = document.querySelector(selector), r = element?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    return {
      width: innerWidth, height: innerHeight, mode: app.mode, city: app.cityView.city?.id || null,
      selectedCity: app.state.selectedCity?.id || null, resources: app.state.showResources, lens: app.state.lens?.id || null,
      hash: location.hash, bodyCity: document.body.classList.contains("cv-on"),
      highlight: app.state.highlight ? [...app.state.highlight.cells || []] : null,
      name: dock?.querySelector(".cv-name")?.textContent || null, active: document.activeElement?.className || null,
      scrollWidth: document.documentElement.scrollWidth, scrollTop: dock?.scrollTop ?? null, transform: dock?.style.transform ?? null,
      dock: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
      close: controlRect(".cv-close"), activeTab: controlRect(".cv-tabs .on"), source: controlRect(".cv-foot a"),
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
async function captureFinal(page, name) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable final frame`, stable >= 4);
  const before = await frameState(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeState } = before, { map: afterMap, ...afterState } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterState));
  const consistent = first.equals(second) && JSON.stringify(beforeState) === JSON.stringify(afterState)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted final UI and map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterState,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterState });
}
async function touchDrag(page, { selector = ".cv-grip", dx = 0, dy = 79, cancel = false, point = null }) {
  const target = point || await page.locator(selector).evaluate((element) => {
    const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(10, r.height / 2) };
  });
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: target.x, y: target.y, id: 1 }] });
  for (const fraction of [0.25, 0.5, 1]) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: target.x + dx * fraction, y: target.y + dy * fraction, id: 1 }] });
    await page.waitForTimeout(35);
  }
  await session.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
  await session.detach(); await page.waitForTimeout(150);
}
async function layoutEvidence(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".cv-dock"), rect = dock.getBoundingClientRect();
    const within = (selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return !!r && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    };
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      dock: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
      close: within(".cv-close"), tab: within(".cv-tabs [data-tab=compare]"), grip: !!document.querySelector(".cv-grip"),
      transform: dock.style.transform, dragging: dock.classList.contains("cv-dragging") };
  });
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

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page); await ready(page);
  await page.evaluate(() => { window.__app.setShowResources(true); window.__app.setLens("population"); });
  await settle(page);
  const beforeDirect = await camera(page), beforeMap = await stableMap(page), initialCityCount = await page.evaluate(() => window.__app.state.cities.length);
  await mapClickCity(page);
  let state = await appState(page);
  check("a real map city hit opens Nanjing with its stable Natural Earth ID and official adcode", state.mode === "city" && state.city === NANJING
    && await page.locator("[data-official-city='320100']").count() === 1, state);
  check("City View focuses its title and installs exactly one dock, highlight and banner focus", state.dock?.className.includes("cv-dock")
    && state.highlight?.join(",") === "8635" && state.bannerFocus === NANJING && state.bodyCity
    && await page.locator(".cv-dock").count() === 1 && await page.evaluate(() => document.activeElement === document.querySelector(".cv-name")), state);
  check("direct entry preserves the existing lens, resources-on setting and hidden quick panel", state.lens === "population" && state.resources && !state.quick, state);
  check("desktop City View hides the minimap only through its scoped active-mode style", await page.evaluate(() => getComputedStyle(document.getElementById("minimap-wrap")).display === "none"));
  const enteredMap = await stableMap(page);
  check("the real canvas changes when the city footprint, dim and map layer appear", enteredMap !== beforeMap, { beforeMap, enteredMap });
  pixelEvidence.entry = { before: beforeMap, entered: enteredMap };
  await captureFinal(page, jpegNames[0]);

  await mapClickCity(page);
  await page.evaluate(() => { const app = window.__app; app.cityView.open(app.cityView.city); app.cityView.open(app.cityView.city); });
  await settle(page);
  check("same-city map hits and repeated open calls remain idempotent", await page.locator(".cv-dock").count() === 1
    && (await appState(page)).city === NANJING && (await appState(page)).dock?.transform === "");
  await page.evaluate(() => window.__app.flyTo(window.__app.w.grid.cx(8635), window.__app.w.grid.cy(8635), 1, 0)); await settle(page);
  const ownTip = await hoverTip(page, NANJING);
  check("the current-city tooltip no longer invites another open", !ownTip.hidden && !ownTip.text.includes("Click to open"), ownTip);
  const neighbour = await page.evaluate((current) => {
    const app = window.__app;
    for (const city of app.data.cities) {
      if (city.id === current || city.cell == null) continue;
      const [x, y] = app.cam.toScreen(app.w.grid.cx(city.cell), app.w.grid.cy(city.cell));
      if (x > 30 && x < innerWidth - app.ui.dockWidth("right") - 30 && y > 70 && y < innerHeight - 100 && app.cellAt(x, y) === city.cell) return { id: city.id, x, y };
    }
    return null;
  }, NANJING);
  check("a real neighbouring city is reachable beside the open footprint", !!neighbour, neighbour);
  const neighbourTip = await hoverTip(page, neighbour.id);
  check("a neighbour tooltip explains that clicking switches City View", !neighbourTip.hidden && neighbourTip.text.includes("点击切换 City View"), neighbourTip);
  await page.mouse.click(neighbour.x, neighbour.y);
  await page.waitForFunction((id) => window.__app.cityView.city?.id === id, neighbour.id); await settle(page);
  check("clicking a neighbouring city switches selection without leaving City View", (await appState(page)).city === neighbour.id && (await appState(page)).selectedCity === neighbour.id);
  const neighbourMap = await stableMap(page);
  const peer = await peerClick(page, 0), peerMap = await stableMap(page);
  check("peer switching changes both the visible city and the final map pixels", peer !== neighbour.id && peerMap !== neighbourMap
    && (await appState(page)).bannerFocus === peer, { peer, neighbourMap, peerMap });
  pixelEvidence.peer = { before: neighbourMap, peer: peerMap };
  await captureFinal(page, jpegNames[1]);
  const third = await peerClick(page, 1);
  check("A→B→C peer transitions retain one live dock and the latest model", third !== peer && await page.locator(".cv-dock:not([hidden])").count() === 1
    && (await appState(page)).city === third, { peer, third });
  await closeCity(page);
  state = await appState(page);
  check("direct-entry close clears selection and all City View DOM, highlight and banner state", state.mode === null && !state.selectedCity && !state.dock
    && !state.quick && !state.bodyCity && !state.highlight && !state.bannerFocus && state.cityCount === initialCityCount && !state.hash.includes("view=city"), state);
  check("direct-entry close restores the original camera and resources-on value", sameCamera(await camera(page), beforeDirect) && state.resources, { before: beforeDirect, after: await camera(page) });
  check("closing restores the minimap without changing the unrelated lens", await page.evaluate(() => getComputedStyle(document.getElementById("minimap-wrap")).display !== "none")
    && (await appState(page)).lens === "population");
  const restoredMap = await stableMap(page);
  check("the real final canvas returns byte-for-byte to the pre-entry map", restoredMap === beforeMap, { beforeMap, restoredMap });
  pixelEvidence.restore = { before: beforeMap, restored: restoredMap };
  await desktop.close();

  const historyContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const historyPage = await historyContext.newPage(); watch(historyPage); await ready(historyPage);
  await historyPage.evaluate(() => window.__app.setShowResources(false));
  await historyPage.locator('[data-report="population"]').click();
  await historyPage.locator("#yr-tab-metros").click();
  const reportCity = await historyPage.locator('#yield-report [data-kind="city"]').first().getAttribute("data-ref");
  await historyPage.locator('#yield-report [data-kind="city"]').first().click();
  await historyPage.locator(".cv-open").waitFor();
  check("a real population-report city row reaches its quick panel and Open control", (await appState(historyPage)).selectedCity === reportCity
    && (await appState(historyPage)).quick?.openButton === true && await historyPage.locator("#yield-report").isHidden());
  await openQuick(historyPage, reportCity);
  check("the report-originated quick panel opens City View through the same mode path", (await appState(historyPage)).city === reportCity
    && (await appState(historyPage)).mode === "city");
  await closeCity(historyPage);
  await searchCity(historyPage, "南京", NANJING);
  const quickCamera = await camera(historyPage);
  check("Chinese search opens the real Nanjing quick panel and Open control", (await appState(historyPage)).quick?.openButton === true);
  await openQuick(historyPage, NANJING);
  check("quick-panel entry forces resources on only when originally off", (await appState(historyPage)).resources === true);
  await historyPage.keyboard.press("Escape"); await settle(historyPage);
  state = await appState(historyPage);
  check("Escape restores quick-panel camera, resources-off, selection and Open-button focus", sameCamera(await camera(historyPage), quickCamera)
    && state.mode === null && state.quick?.openButton && state.selectedCity === NANJING && !state.resources && !state.hash.includes("view=city")
    && await historyPage.evaluate(() => document.activeElement === document.querySelector(".cv-open")), state);
  await searchCity(historyPage, "Ningbo", NINGBO);
  const ningboQuickCamera = await camera(historyPage);
  check("English search opens Ningbo with its stable ID and 330200 administrative link", (await appState(historyPage)).selectedCity === NINGBO
    && await historyPage.locator("#city-panel [data-official-city-gdp]").getAttribute("data-official-city-gdp") === "1814800");
  await openQuick(historyPage, NINGBO);
  const ningboCityCamera = await camera(historyPage);
  await historyPage.evaluate(() => history.back());
  await historyPage.waitForFunction(() => window.__app.mode === null && !document.getElementById("city-panel").hidden); await settle(historyPage);
  check("Back leaves City View to the quick panel and its URL camera without stale mode state", (await appState(historyPage)).selectedCity === NINGBO
    && sameCamera(await camera(historyPage), ningboQuickCamera) && !(await appState(historyPage)).hash.includes("view=city"), await appState(historyPage));
  await historyPage.evaluate(() => history.forward());
  await historyPage.waitForFunction((id) => window.__app.mode === "city" && window.__app.cityView.city?.id === id, NINGBO); await settle(historyPage);
  check("Forward re-enters Ningbo and its explicit URL camera wins over automatic fitting", sameCamera(await camera(historyPage), ningboCityCamera)
    && (await appState(historyPage)).hash.includes("view=city"), { expected: ningboCityCamera, actual: await camera(historyPage) });
  await closeCity(historyPage);
  check("close after Forward still restores the quick panel and initial entry camera", (await appState(historyPage)).quick?.openButton
    && sameCamera(await camera(historyPage), ningboQuickCamera));
  await openQuick(historyPage, NINGBO);
  await historyPage.evaluate(() => window.__app.setShowResources(false)); await closeCity(historyPage);
  check("a user resource-off change during a forced visit is never undone on exit", (await appState(historyPage)).resources === false);
  await openQuick(historyPage, NINGBO);
  const chainCamera = ningboQuickCamera;
  const chainA = await peerClick(historyPage, 0), chainB = await peerClick(historyPage, 1);
  await closeCity(historyPage);
  check("multiple Ningbo peer switches still restore the camera from before the first entry", chainA !== NINGBO && chainB !== chainA
    && sameCamera(await camera(historyPage), chainCamera) && (await appState(historyPage)).resources === false, { chainA, chainB, before: chainCamera, after: await camera(historyPage) });
  await openQuick(historyPage, (await appState(historyPage)).selectedCity);
  await historyPage.locator(".cv-tabs [data-tab=compare]").focus();
  const controlCamera = await camera(historyPage), controlLens = (await appState(historyPage)).lens;
  await historyPage.keyboard.press("ArrowRight"); await historyPage.keyboard.press("l");
  check("button Arrow/L keys stay inside the dock instead of moving the map or cycling lenses", sameCamera(await camera(historyPage), controlCamera)
    && (await appState(historyPage)).lens === controlLens && (await appState(historyPage)).mode === "city");
  await historyPage.keyboard.press("Escape"); await settle(historyPage);
  check("Escape after control focus closes once and restores reasonable quick-panel focus", (await appState(historyPage)).mode === null
    && await historyPage.evaluate(() => document.activeElement === document.querySelector(".cv-open")));
  await openQuick(historyPage, (await appState(historyPage)).selectedCity);
  const provinceEntry = await camera(historyPage);
  await historyPage.locator(".cv-head [data-state]").first().click(); await settle(historyPage);
  state = await appState(historyPage);
  check("province links leave City View, select the province and do not fly back to the entry camera", state.mode === null && state.selectedState >= 0
    && !state.selectedCity && !state.dock && !state.hash.includes("view=city") && !sameCamera(await camera(historyPage), provinceEntry), state);
  await historyContext.close();

  const outsideContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const outside = await outsideContext.newPage(); watch(outside); await ready(outside);
  const entryCamera = await camera(outside); await mapClickCity(outside);
  const outsidePoint = await outside.evaluate(() => {
    const app = window.__app, mask = app.cityView.model.mask;
    for (let cell = 0; cell < app.w.grid.size; cell++) {
      if (mask.has(cell) || app.w.cityByCell.has(cell)) continue;
      const [x, y] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
      if (x > 40 && x < innerWidth - app.ui.dockWidth("right") - 40 && y > 90 && y < innerHeight - 120 && app.cellAt(x, y) === cell) return { x, y, cell };
    }
    return null;
  });
  check("a real blank map cell outside the open anchor is available", !!outsidePoint, outsidePoint);
  await outside.mouse.click(outsidePoint.x, outsidePoint.y);
  await outside.waitForFunction(() => window.__app.mode === null); await settle(outside);
  state = await appState(outside);
  check("outside click closes without quick-panel or stale mode and does not restore the entry camera", state.mode === null && !state.selectedCity
    && !state.dock && !state.quick && !state.bodyCity && !state.hash.includes("view=city") && !sameCamera(await camera(outside), entryCamera), state);
  await outsideContext.close();

  const deepContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const deep = await deepContext.newPage(); watch(deep);
  await ready(deep, `${base}/#city=${NANJING}&at=4094,2633,2`);
  const explicitExpected = await camera(deep);
  await ready(deep, `${base}/#city=${NANJING}&view=city&at=4094,2633,2`);
  check("a direct deep link preserves its explicit URL camera exactly", sameCamera(await camera(deep), explicitExpected, 0.000001)
    && (await appState(deep)).city === NANJING, { expected: explicitExpected, actual: await camera(deep) });
  const deepHash = await deep.evaluate(() => location.hash);
  await reload(deep);
  check("reload round-trips the stable city/mode/hash and explicit camera", (await appState(deep)).city === NANJING
    && (await appState(deep)).hash === deepHash && sameCamera(await camera(deep), explicitExpected, 0.000001), await appState(deep));
  const invalidCases = [
    ["#city=not-a-city&view=city", null, null],
    ["#view=city", null, null],
    [`#city=${NANJING}`, null, NANJING],
    [`#city=${NANJING}&view=unknown`, null, NANJING],
  ];
  for (const [hash, mode, selected] of invalidCases) {
    await ready(deep, base + "/" + hash); await deep.waitForTimeout(500);
    state = await appState(deep);
    check(`illegal or incomplete URL ${hash} degrades without stale City View`, state.mode === mode && state.selectedCity === selected
      && (!selected || state.quick?.openButton === true) && !state.dock && !state.bodyCity && !state.hash.includes("view=city"), state);
  }
  await ready(deep, `${base}/#city=${NANJING}&view=city&at=bad`);
  check("an invalid at value safely falls back to normal city fitting", (await appState(deep)).city === NANJING
    && (await appState(deep)).hash.includes("view=city") && (await camera(deep)).scale > explicitExpected.scale);
  await deepContext.close();

  const delayedContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const delayed = await delayedContext.newPage(); watch(delayed);
  await delayed.route("**/css/cityview.css", async (route) => { await new Promise((resolve) => setTimeout(resolve, 750)); await route.continue(); });
  await ready(delayed, `${base}/#city=${NANJING}&view=city`);
  await delayed.waitForFunction((id) => window.__app.mode === "city" && window.__app.cityView.city?.id === id, NANJING);
  check("a stylesheet delay beyond the core hash debounce cannot erase the initial City View intent", (await appState(delayed)).hash.includes("view=city")
    && (await appState(delayed)).city === NANJING, await appState(delayed));
  await delayedContext.close();

  const dataRaceContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const dataRace = await dataRaceContext.newPage(); watch(dataRace);
  await dataRace.route("**/data/land_cover.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 1800)); await route.continue(); });
  await ready(dataRace);
  await dataRace.evaluate((id) => window.__app.selectCity(id, { fly: false }), NANJING);
  await dataRace.locator(".cv-open").waitFor(); await openQuick(dataRace, NANJING);
  await dataRace.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id)), NINGBO);
  await dataRace.waitForFunction((id) => window.__app.cityView.city?.id === id && document.querySelector(`[data-city-landcover="${id}"]`), NINGBO);
  check("a delayed land-cover response paints only the latest city after rapid switching", (await appState(dataRace)).city === NINGBO
    && await dataRace.locator(`[data-city-landcover="${NANJING}"]`).count() === 0
    && await dataRace.locator(`[data-city-landcover="${NINGBO}"]`).getAttribute("data-cell") === "9373", await appState(dataRace));
  await dataRaceContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await ready(mobile, `${base}/#city=${NANJING}&view=city`);
  await mobile.waitForFunction((id) => window.__app.mode === "city" && window.__app.cityView.city?.id === id, NANJING);
  let layout = await layoutEvidence(mobile);
  check("390×844 deep link opens a real bottom sheet with grip, reachable close/tab and no horizontal overflow", layout.width === 390 && layout.height === 844
    && layout.scrollWidth <= 390 && layout.grip && layout.close && layout.tab && layout.dock.left >= 0 && layout.dock.right <= 390
    && layout.dock.bottom <= 844 && layout.dock.height > 400, layout);
  check("the phone sheet opens with its title focused and no drag transform", await mobile.evaluate(() => document.activeElement === document.querySelector(".cv-name"))
    && layout.transform === "" && !layout.dragging, layout);
  await captureFinal(mobile, jpegNames[2]);
  await touchDrag(mobile, { dy: 79 });
  check("a real 79 px touch swipe rebounds without closing or residual transform", (await appState(mobile)).mode === "city"
    && (await layoutEvidence(mobile)).transform === "" && !(await layoutEvidence(mobile)).dragging);
  await touchDrag(mobile, { dy: 130, cancel: true });
  check("a real touch cancellation beyond 80 px never closes the sheet", (await appState(mobile)).mode === "city"
    && (await layoutEvidence(mobile)).transform === "" && !(await layoutEvidence(mobile)).dragging);
  await mobile.locator(".cv-grip").evaluate((grip) => {
    const r = grip.getBoundingClientRect();
    const event = (type, id, y) => new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: "touch", isPrimary: id === 11, clientX: r.left + 30, clientY: y });
    grip.dispatchEvent(event("pointerdown", 11, r.top + 5));
    grip.dispatchEvent(event("pointerdown", 12, r.top + 5));
    grip.dispatchEvent(event("pointermove", 12, r.top + 150));
    grip.dispatchEvent(event("pointerup", 12, r.top + 150));
    grip.dispatchEvent(event("pointermove", 11, r.top + 75));
    grip.dispatchEvent(event("pointercancel", 11, r.top + 75));
  });
  check("multiple pointers and wrong pointer IDs cannot replace or complete the active swipe", (await appState(mobile)).mode === "city"
    && (await layoutEvidence(mobile)).transform === "");
  await touchDrag(mobile, { selector: ".cv-tabs [data-tab=economy]", dy: 120 });
  check("touching a tab/control never invokes swipe-to-close", (await appState(mobile)).mode === "city"
    && (await layoutEvidence(mobile)).transform === "");
  const scrollBefore = await mobile.evaluate(() => {
    const dock = document.querySelector(".cv-dock"); dock.scrollTop = 300;
    const r = dock.getBoundingClientRect(); return { top: dock.scrollTop, point: { x: 40, y: r.top + 230 } };
  });
  await touchDrag(mobile, { point: scrollBefore.point, dy: -120 });
  const scrollAfter = await mobile.evaluate(() => document.querySelector(".cv-dock").scrollTop);
  check("real touch on scrolled content scrolls normally rather than dragging the sheet", (await appState(mobile)).mode === "city"
    && scrollAfter !== scrollBefore.top && (await layoutEvidence(mobile)).transform === "", { before: scrollBefore.top, after: scrollAfter });
  await mobile.evaluate(() => { document.querySelector(".cv-dock").scrollTop = 0; });
  await mobile.setViewportSize({ width: 844, height: 390 }); await settle(mobile);
  await mobile.locator(".cv-close").scrollIntoViewIfNeeded(); await mobile.waitForTimeout(100);
  layout = await layoutEvidence(mobile);
  check("844×390 switches to a proportionate right dock with no overflow and reachable close/tab", layout.width === 844 && layout.height === 390
    && layout.scrollWidth <= 844 && layout.dock.width === Math.max(340, Math.round(844 * 0.42)) && layout.dock.right <= 844 && layout.close && layout.tab && !layout.dragging && layout.transform === "", layout);
  await captureFinal(mobile, jpegNames[3]);
  await mobile.locator(".cv-foot a").scrollIntoViewIfNeeded();
  const sourceReachable = await mobile.locator(".cv-foot a").evaluate((element) => {
    const r = element.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  });
  check("the landscape source link is genuinely reachable by scrolling", sourceReachable);
  await mobile.setViewportSize({ width: 390, height: 844 }); await settle(mobile);
  layout = await layoutEvidence(mobile);
  check("portrait→landscape→portrait restores the sheet without stale width, drag class or transform", layout.width === 390 && layout.dock.height > 400
    && layout.dock.left === 0 && layout.dock.right === 390 && !layout.dragging && layout.transform === "" && layout.scrollWidth <= 390, layout);
  await mobile.evaluate(() => { document.querySelector(".cv-dock").scrollTop = 0; });
  await touchDrag(mobile, { dy: 121 });
  await mobile.waitForFunction(() => window.__app.mode !== "city"); await settle(mobile);
  check("a real 121 px touch swipe closes and removes the URL mode and dock", (await appState(mobile)).mode === null
    && !(await appState(mobile)).hash.includes("view=city") && !(await appState(mobile)).dock, await appState(mobile));
  check("mobile deep-link close returns to the originating quick panel", (await appState(mobile)).selectedCity === NANJING
    && (await appState(mobile)).quick?.openButton === true);
  await mobileContext.close();

  check("all Chromium contexts have zero console errors, unhandled rejections and failed requests", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const saved = [];
  if (!failure) {
    for (const [name, body] of captures) {
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length, sha256: sha(body) });
    }
  }
  const report = {
    phase: "Phase 5Z", browser: browserVersion, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors: errors, failedRequests,
    stableIds: { nanjing: NANJING, nanjingAdcode: "320100", ningbo: NINGBO, ningboAdcode: "330200" },
    auditMatrix: [
      { area: "map/search/quick-panel/deep-link/reload and peer/neighbour entry", status: "covered with real production JSON and stable Nanjing/Ningbo IDs" },
      { area: "Back/Forward, Escape, close, province and outside transitions", status: "covered; URL, selection, camera, resources, highlight and dock checked together" },
      { area: "explicit URL camera and delayed asynchronous CSS installation", status: "defects reproduced and fixed; direct/reload/Forward/delayed-race browser coverage" },
      { area: "touch threshold/cancel/scroll/control/multi-pointer and resize/orientation", status: "pointercancel defect reproduced and fixed; CDP touch and pure-helper boundaries covered" },
      { area: "real final canvas footprint/dim, peer switch and restoration", status: "pixel hashes paired with visible city, model, highlight and final-frame JPEG evidence" },
      { area: "other City View parity sections", status: "not claimed; no new city, footprint, source or statistical production data" },
    ],
    pixelEvidence, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, "phase5z-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5Z Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${browserVersion}`);
  await browser?.close(); server.kill("SIGTERM");
}

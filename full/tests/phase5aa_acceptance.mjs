import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aa");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925", UNJOINED = "ne-1159146997";
const SECTIONS = ["citizens", "districts", "landcover", "economy", "workforce", "resources", "compare"];
const LABELS = ["居民", "城区", "土地覆盖", "经济", "就业", "资源", "比较"];
const jpegNames = ["phase5aa-desktop-landcover.jpg", "phase5aa-desktop-async-compare.jpg", "phase5aa-portrait-section.jpg", "phase5aa-landscape-section.jpg"];
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], unexpectedFailedRequests = [];
const expectedFaultResponses = [], expectedFaultConsole = [], requestCounts = {}, cacheEvidence = {};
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
function watch(page, label, { fault = false } = {}) {
  requestCounts[label] = { citizens: 0, districts: 0, land_cover: 0 };
  page.on("request", (request) => {
    for (const name of Object.keys(requestCounts[label])) if (new URL(request.url()).pathname.endsWith(`/data/${name}.json`)) requestCounts[label][name]++;
  });
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (fault && /Failed to load resource|500|404/.test(message.text())) expectedFaultConsole.push({ label, text: message.text() });
    else consoleErrors.push({ label, text: message.text() });
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    if (fault && ((response.status() === 404 && response.url().endsWith("/data/districts.json"))
      || (response.status() === 500 && response.url().endsWith("/data/citizens.json")))) expectedFaultResponses.push(row);
    else unexpectedFailedRequests.push(row);
  });
  page.on("requestfailed", (request) => unexpectedFailedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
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
async function waitOptional(page) {
  await page.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`.cv-dock [data-${name}]`)?.dataset.optionalState;
    return state && state !== "loading";
  }));
  await settle(page);
}
async function sectionState(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".cv-dock"), nav = dock?.querySelector(".cv-tabs");
    const active = nav?.querySelector(".on");
    const section = active && dock.querySelector(`[data-sec="${active.dataset.tab}"]`);
    const heading = section?.querySelector("h3");
    const navRect = nav?.getBoundingClientRect(), headingRect = heading?.getBoundingClientRect(), tabRect = active?.getBoundingClientRect();
    return {
      city: window.__app.cityView.city?.id || null, mode: window.__app.mode, hash: location.hash,
      active: active?.dataset.tab || null, scrollTop: dock?.scrollTop ?? null, scrollHeight: dock?.scrollHeight ?? null,
      clientHeight: dock?.clientHeight ?? null, windowY: scrollY,
      nav: navRect ? { left: navRect.left, right: navRect.right, top: navRect.top, bottom: navRect.bottom, scrollLeft: nav.scrollLeft } : null,
      tab: tabRect ? { left: tabRect.left, right: tabRect.right, top: tabRect.top, bottom: tabRect.bottom } : null,
      heading: headingRect ? { top: headingRect.top, bottom: headingRect.bottom } : null,
      focus: document.activeElement?.dataset?.tab || document.activeElement?.className || null,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}
const aligned = (state) => state.heading && state.nav && state.heading.top >= state.nav.bottom - 1 && state.heading.top <= state.nav.bottom + 42;
async function openSection(page, id, section) {
  await page.evaluate(({ id, section }) => window.__app.cityView.open(window.__app.cityById.get(id), { section }), { id, section });
  await page.waitForFunction((section) => document.querySelector(".cv-tabs .on")?.dataset.tab === section, section);
  await settle(page);
}
async function closeCity(page) {
  await page.evaluate(() => window.__app.cityView.close());
  await page.waitForFunction(() => window.__app.mode !== "city");
  await settle(page);
}
function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app, dock = document.querySelector(".cv-dock"), dockRect = dock.getBoundingClientRect();
    const active = dock.querySelector(".cv-tabs .on");
    const rect = (element) => {
      const r = element?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    const visibleSections = [...dock.querySelectorAll("[data-sec]")].filter((section) => {
      const r = section.getBoundingClientRect();
      return r.bottom > Math.max(0, dockRect.top) && r.top < Math.min(innerHeight, dockRect.bottom);
    }).map((section) => section.dataset.sec);
    return {
      width: innerWidth, height: innerHeight, city: app.cityView.city?.id || null, mode: app.mode,
      name: dock.querySelector(".cv-name")?.textContent || null, hash: location.hash, activeTab: active?.dataset.tab || null,
      visibleSections, scrollTop: dock.scrollTop, scrollWidth: document.documentElement.scrollWidth,
      nav: rect(dock.querySelector(".cv-tabs")), activeTabRect: rect(active), close: rect(dock.querySelector(".cv-close")),
      dock: { left: dockRect.left, right: dockRect.right, top: dockRect.top, bottom: dockRect.bottom, width: dockRect.width, height: dockRect.height },
      optional: Object.fromEntries(["citizens", "districts", "landcover"].map((name) => [name, dock.querySelector(`[data-${name}]`)?.dataset.optionalState || null])),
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
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted city/section/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}
async function touchDrag(page, { selector = ".cv-grip", dy = 79 }) {
  const target = await page.locator(selector).evaluate((element) => {
    const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(10, r.height / 2) };
  });
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: target.x, y: target.y, id: 1 }] });
  for (const fraction of [0.25, 0.5, 1]) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: target.x, y: target.y + dy * fraction, id: 1 }] });
    await page.waitForTimeout(35);
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach(); await page.waitForTimeout(150);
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

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const desktop = await desktopContext.newPage(); watch(desktop, "desktop"); await ready(desktop);
  await desktop.evaluate((id) => window.__app.selectCity(id, { fly: false }), NANJING);
  await desktop.locator(".cv-open").click();
  await desktop.waitForFunction((id) => window.__app.cityView.city?.id === id, NANJING);
  await waitOptional(desktop);
  let state = await sectionState(desktop);
  check("Nanjing quick-panel open keeps its stable ID/adcode and seven Chinese sections", state.city === NANJING
    && await desktop.locator("[data-official-city='320100']").count() === 1
    && await desktop.locator(".cv-tabs [data-tab]").count() === 7, state);
  check("ordinary City View starts on Citizens without adding a section hash key", state.active === "citizens" && state.scrollTop === 0 && !state.hash.includes("section="), state);
  await desktop.locator('.cv-tabs [data-tab="citizens"]').click(); await settle(desktop);
  check("clicking the already-active Citizens tab still creates an explicit section deep link", (await sectionState(desktop)).active === "citizens"
    && (await sectionState(desktop)).hash.includes("section=citizens") && aligned(await sectionState(desktop)), await sectionState(desktop));
  const accessibility = await desktop.evaluate(() => ({
    nav: document.querySelector(".cv-tabs").getAttribute("aria-label"),
    tabs: [...document.querySelectorAll(".cv-tabs [data-tab]")].map((tab) => ({ id: tab.dataset.tab, label: tab.textContent, controls: tab.getAttribute("aria-controls"), current: tab.getAttribute("aria-current") })),
    sections: [...document.querySelectorAll(".cv-dock [data-sec]")].map((section) => ({ id: section.id, labelledby: section.getAttribute("aria-labelledby"), heading: section.querySelector("h3")?.id })),
  }));
  check("all seven tabs have exact accessible names, controls and section heading associations", accessibility.nav === "City View 章节"
    && accessibility.tabs.every((tab, i) => tab.id === SECTIONS[i] && tab.label === LABELS[i] && tab.controls === `cv-${SECTIONS[i]}` && tab.current === (i === 0 ? "location" : null))
    && accessibility.sections.every((section, i) => section.id === `cv-${SECTIONS[i]}` && section.labelledby === `cv-h-${SECTIONS[i]}` && section.heading === `cv-h-${SECTIONS[i]}`), accessibility);
  await openSection(desktop, NANJING, "economy");
  await openSection(desktop, NANJING, "economy");
  state = await sectionState(desktop);
  check("same-city repeated programmatic section actions are aligned and idempotent", aligned(state) && state.active === "economy"
    && state.hash.includes("section=economy") && state.windowY === 0 && await desktop.locator(".cv-dock").count() === 1, state);
  for (let i = 0; i < SECTIONS.length; i++) {
    const id = SECTIONS[i];
    await desktop.locator(`.cv-tabs [data-tab="${id}"]`).click();
    await desktop.waitForFunction((id) => document.querySelector(".cv-tabs .on")?.dataset.tab === id, id);
    await settle(desktop);
    state = await sectionState(desktop);
    check(`tab ${id} activates its real section without page scrolling or sticky-header occlusion`, state.active === id && state.windowY === 0
      && state.heading.top >= state.nav.bottom - 1 && (i >= 4 || aligned(state)) && state.hash.includes(`section=${id}`), state);
  }
  await desktop.evaluate(() => { document.querySelector(".cv-dock").scrollTop = 0; });
  await desktop.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens");
  await desktop.evaluate(() => document.querySelector(".cv-dock").scrollTo({ top: document.querySelector('[data-sec="districts"]').offsetTop + 20, behavior: "auto" })); await desktop.waitForTimeout(200);
  const downward = await sectionState(desktop);
  await desktop.evaluate(() => document.querySelector(".cv-dock").scrollTo({ top: 0, behavior: "auto" })); await desktop.waitForTimeout(200);
  const upward = await sectionState(desktop);
  check("real dock scrolling drives scroll spy downward and back upward", downward.active && downward.active !== "citizens" && downward.scrollTop > 0
    && upward.active === "citizens" && upward.scrollTop === 0, { downward, upward });
  await desktop.locator('.cv-tabs [data-tab="citizens"]').focus();
  const cameraBefore = await desktop.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale, lens: window.__app.state.lens?.id || null }));
  await desktop.keyboard.press("ArrowRight");
  check("ArrowRight moves nav focus and activation to Districts", (await sectionState(desktop)).active === "districts" && (await sectionState(desktop)).focus === "districts", await sectionState(desktop));
  await desktop.keyboard.press("End");
  check("End activates and reveals the final Compare tab", (await sectionState(desktop)).active === "compare" && (await sectionState(desktop)).focus === "compare", await sectionState(desktop));
  await desktop.keyboard.press("Home"); await desktop.keyboard.press("l");
  const cameraAfter = await desktop.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale, lens: window.__app.state.lens?.id || null }));
  check("Home returns to Citizens and nav L/arrow keys never trigger map or lens globals", (await sectionState(desktop)).active === "citizens" && JSON.stringify(cameraAfter) === JSON.stringify(cameraBefore), { before: cameraBefore, after: cameraAfter });
  await openSection(desktop, NANJING, "landcover");
  check("production land-cover deep action preserves Nanjing cell and non-null samples", await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-cell") === "8635"
    && Number(await desktop.locator(`[data-city-landcover="${NANJING}"]`).getAttribute("data-valid-samples")) > 0 && aligned(await sectionState(desktop)), await sectionState(desktop));
  await captureFinal(desktop, jpegNames[0]);

  await closeCity(desktop);
  await desktop.evaluate((id) => window.__app.selectCity(id, { fly: false }), NANJING);
  await desktop.locator(".cv-plink button").click();
  await desktop.waitForFunction(() => window.__app.cityView.city?.id === "ne-1159151385" && document.querySelector(".cv-tabs .on")?.dataset.tab === "districts");
  await settle(desktop);
  check("the Chinese quick-panel section action opens and deep-links Districts", aligned(await sectionState(desktop)) && (await sectionState(desktop)).hash.includes("section=districts"), await sectionState(desktop));
  await openSection(desktop, UNJOINED, "districts");
  check("a ready districts file with no joined city is empty, not failed or zero", await desktop.locator("[data-districts]").getAttribute("data-optional-state") === "ready"
    && await desktop.locator("[data-districts] [data-empty]").count() === 1 && await desktop.locator("[data-districts] [data-official-city]").count() === 0, await desktop.locator("[data-districts]").innerText());
  await openSection(desktop, NINGBO, "districts");
  check("Ningbo peer switch paints its stable ID/adcode and resets the requested section safely", (await sectionState(desktop)).city === NINGBO
    && await desktop.locator("[data-official-city='330200']").count() === 1 && await desktop.locator("[data-official-city='320100']").count() === 0, await sectionState(desktop));
  await openSection(desktop, NANJING, "compare");
  await closeCity(desktop);
  await desktop.locator(".cv-open").click(); await waitOptional(desktop);
  check("close and quick-panel reopen reset scrollTop and active section without duplicate optional requests", (await sectionState(desktop)).scrollTop === 0
    && (await sectionState(desktop)).active === "citizens" && Object.values(requestCounts.desktop).every((count) => count === 1), requestCounts.desktop);
  cacheEvidence.desktop = await desktop.evaluate(async () => {
    const app = window.__app;
    const promises = ["citizens", "districts", "land_cover"].map((name) => [name, app.loadData(name) === app.loadData(name)]);
    return { samePromise: Object.fromEntries(promises), status: { ...app.dataStatus }, ready: ["citizens", "districts", "land_cover"].every((name) => app.data[name]) };
  });
  check("the existing app.loadData Promise cache and ready statuses are reused", Object.values(cacheEvidence.desktop.samePromise).every(Boolean) && cacheEvidence.desktop.ready
    && ["citizens", "districts", "land_cover"].every((name) => cacheEvidence.desktop.status[name] === "ready"), cacheEvidence.desktop);
  await desktopContext.close();

  const historyContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const history = await historyContext.newPage(); watch(history, "history");
  const deepHash = `#city=${NANJING}&view=city&section=landcover&at=4094,2633,2`;
  await ready(history, `${base}/#city=${NANJING}&at=4094,2633,2`);
  const explicitExpected = await history.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }));
  await ready(history, `${base}/${deepHash}`); await waitOptional(history);
  const deepCamera = await history.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }));
  check("section load round-trips with the existing explicit URL camera", (await sectionState(history)).active === "landcover"
    && (await sectionState(history)).hash.includes("section=landcover") && JSON.stringify(deepCamera) === JSON.stringify(explicitExpected), { state: await sectionState(history), expected: explicitExpected, camera: deepCamera });
  const loadedHash = (await sectionState(history)).hash;
  await reload(history); await waitOptional(history);
  check("section reload preserves city, active tab, camera and exact hash", (await sectionState(history)).city === NANJING
    && (await sectionState(history)).active === "landcover" && (await sectionState(history)).hash === loadedHash
    && JSON.stringify(await history.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }))) === JSON.stringify(deepCamera), await sectionState(history));
  await openSection(history, NANJING, "economy");
  await openSection(history, NANJING, "workforce");
  await history.evaluate(() => history.back());
  await history.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "economy" && location.hash.includes("section=economy")); await settle(history);
  check("Back restores the prior section without changing city or mode", (await sectionState(history)).city === NANJING && (await sectionState(history)).active === "economy" && aligned(await sectionState(history)), await sectionState(history));
  await history.evaluate(() => history.forward());
  await history.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "workforce" && location.hash.includes("section=workforce")); await settle(history);
  check("Forward reapplies the later section and sticky alignment", (await sectionState(history)).active === "workforce"
    && (await sectionState(history)).heading.top >= (await sectionState(history)).nav.bottom - 1 && (await sectionState(history)).scrollTop > 0, await sectionState(history));
  await ready(history, `${base}/#city=${NANJING}&view=city&section=not-a-section`);
  check("an illegal section falls back to Citizens and is removed without losing City View", (await sectionState(history)).city === NANJING
    && (await sectionState(history)).active === "citizens" && (await sectionState(history)).scrollTop === 0 && !(await sectionState(history)).hash.includes("section="), await sectionState(history));
  await ready(history, `${base}/#city=${NANJING}&view=city`);
  check("a missing section preserves the Phase 5Z no-section hash and safe initial position", (await sectionState(history)).active === "citizens"
    && (await sectionState(history)).scrollTop === 0 && !(await sectionState(history)).hash.includes("section="), await sectionState(history));
  await historyContext.close();

  const delayedContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const delayed = await delayedContext.newPage(); watch(delayed, "delayed");
  for (const [name, delay] of [["citizens", 650], ["districts", 950], ["land_cover", 1250]]) {
    await delayed.route(`**/data/${name}.json`, async (route) => { await new Promise((resolve) => setTimeout(resolve, delay)); await route.continue(); });
  }
  await ready(delayed);
  await delayed.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "economy" }), NANJING);
  await delayed.waitForFunction(() => window.__app.cityView.city?.id === "ne-1159151385");
  const loadingStates = await delayed.evaluate(() => ["citizens", "districts", "landcover"].map((name) => document.querySelector(`[data-${name}]`)?.dataset.optionalState));
  check("all three optional hosts expose loading before delayed production responses arrive", loadingStates.every((state) => state === "loading"), loadingStates);
  await delayed.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "compare" }), NINGBO);
  await delayed.waitForFunction((id) => window.__app.cityView.city?.id === id, NINGBO);
  const earlyScroll = (await sectionState(delayed)).scrollTop;
  await waitOptional(delayed);
  state = await sectionState(delayed);
  check("delayed citizens/districts/land_cover paint only the latest Ningbo host", state.city === NINGBO
    && await delayed.locator("[data-official-city='330200']").count() === 1 && await delayed.locator("[data-official-city='320100']").count() === 0
    && await delayed.locator(`[data-city-landcover="${NINGBO}"]`).getAttribute("data-cell") === "9373"
    && await delayed.locator("[data-citizen-province='330000']").count() === 1 && await delayed.locator(`[data-city-landcover="${NANJING}"]`).count() === 0, state);
  check("ResizeObserver keeps the target bottom section aligned as all async heights increase", state.active === "compare" && state.scrollTop > earlyScroll
    && state.scrollTop + state.clientHeight >= state.scrollHeight - 4 && state.heading.top >= state.nav.bottom - 1, { earlyScroll, final: state });
  check("rapid peer switching still requests each optional production file exactly once", Object.values(requestCounts.delayed).every((count) => count === 1), requestCounts.delayed);
  await captureFinal(delayed, jpegNames[1]);
  await delayedContext.close();

  const cancelContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const cancel = await cancelContext.newPage(); watch(cancel, "cancel");
  for (const name of ["citizens", "districts", "land_cover"]) await cancel.route(`**/data/${name}.json`, async (route) => { await new Promise((resolve) => setTimeout(resolve, 3000)); await route.continue(); });
  await ready(cancel);
  await cancel.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "economy" }), NANJING);
  await cancel.waitForFunction(() => window.__app.cityView.city?.id === "ne-1159151385");
  await cancel.waitForFunction(() => !window.__app.cam.moving);
  await cancel.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const wheel = await cancel.locator(".cv-dock").evaluate((dock) => {
    const r = dock.getBoundingClientRect(), maxScroll = dock.scrollHeight - dock.clientHeight;
    return { x: r.left + 100, y: r.top + 250, from: dock.scrollTop, maxScroll, delta: maxScroll - dock.scrollTop };
  });
  if (wheel.delta <= 0) throw new Error(`wheel fixture must start above the actual dock bottom: ${JSON.stringify(wheel)}`);
  await cancel.mouse.move(wheel.x, wheel.y); await cancel.mouse.wheel(0, wheel.delta);
  await cancel.waitForFunction(() => {
    const dock = document.querySelector(".cv-dock"), maxScroll = dock.scrollHeight - dock.clientHeight;
    return document.querySelector(".cv-tabs .on")?.dataset.tab !== "economy" && Math.abs(dock.scrollTop - maxScroll) <= 1;
  });
  await cancel.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const intervened = await sectionState(cancel);
  await waitOptional(cancel);
  const afterAsync = await sectionState(cancel);
  check("wheel intervention cancels automatic async realignment instead of pulling back to Economy", intervened.active !== "economy"
    && Math.abs(intervened.scrollTop + intervened.clientHeight - intervened.scrollHeight) <= 1 && afterAsync.active === intervened.active
    && afterAsync.scrollTop + afterAsync.clientHeight >= afterAsync.scrollHeight - 4, { wheel, intervened, afterAsync });
  await cancelContext.close();

  const faultContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const fault = await faultContext.newPage(); watch(fault, "fault", { fault: true });
  await fault.route("**/data/districts.json", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" }));
  await fault.route("**/data/citizens.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await ready(fault);
  await fault.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "resources" }), NANJING);
  await waitOptional(fault);
  check("a 404 optional file is visibly unavailable, distinct from a rejected request", await fault.locator("[data-districts]").getAttribute("data-optional-state") === "unavailable"
    && (await fault.locator("[data-districts]").innerText()).includes("不可用") && await fault.evaluate(() => window.__app.dataStatus.districts === "unavailable"), await fault.locator("[data-districts]").innerText());
  check("the real production 500 request is visibly failed and never converted to zero or empty data", await fault.locator("[data-citizens]").getAttribute("data-optional-state") === "failed"
    && await fault.locator("[data-citizens] [data-optional-error]").count() === 1 && (await fault.locator("[data-citizens]").innerText()).includes("人口普查数据加载失败")
    && await fault.evaluate(() => window.__app.dataStatus.citizens === "failed" && window.__app.data.citizens === null), await fault.locator("[data-citizens]").innerText());
  cacheEvidence.fault = await fault.evaluate(async () => {
    const app = window.__app, failed = app.loadData("citizens"), missing = app.loadData("districts");
    let rejection = null;
    try { await failed; } catch (error) { rejection = String(error.message || error); }
    return {
      sameFailed: failed === app.loadData("citizens"), sameMissing: missing === app.loadData("districts"), rejection,
      missing: await missing, failedStatus: app.dataStatus.citizens, missingStatus: app.dataStatus.districts,
    };
  });
  check("real 500/404 calls share cached rejected/fulfilled Promises and do not refetch", cacheEvidence.fault.sameFailed && cacheEvidence.fault.sameMissing
    && cacheEvidence.fault.rejection.includes("HTTP 500") && cacheEvidence.fault.missing === null
    && cacheEvidence.fault.failedStatus === "failed" && cacheEvidence.fault.missingStatus === "unavailable"
    && Object.values(requestCounts.fault).every((count) => count === 1), { cache: cacheEvidence.fault, requests: requestCounts.fault });
  // Phase 5AO replaces the former empty Nanjing placeholder with its six production exact-cell associations.
  // The unrelated citizens/districts faults must not erase or fabricate resource membership.
  const resourceRows = await fault.locator('[data-sec="resources"] [data-resource-id]').evaluateAll((rows) => rows.map((row) => ({
    id: row.dataset.resourceId, cell: row.dataset.resourceCell, value: row.dataset.resourceValue,
  })));
  check("real exact-cell city-resource associations survive unrelated optional-data faults", resourceRows.length === 6
    && resourceRows.every((row) => row.cell === "8635")
    && resourceRows.some((row) => row.id === "wri-WRI1070758" && row.value === "2060")
    && resourceRows.some((row) => row.id === "mrds-10182901" && row.value === "")
    && await fault.locator('[data-sec="resources"] [data-empty]').count() === 0
    && (await fault.locator('[data-sec="resources"]').innerText()).includes("不代表城市行政归属"), resourceRows);
  check("fault injection produced exactly the expected 404 and 500 and no other failed request", expectedFaultResponses.length === 2
    && expectedFaultResponses.some((row) => row.status === 404) && expectedFaultResponses.some((row) => row.status === 500)
    && unexpectedFailedRequests.length === 0, { expectedFaultResponses, unexpectedFailedRequests });
  await faultContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, `${base}/#city=${NANJING}&view=city&section=landcover`); await waitOptional(mobile);
  state = await sectionState(mobile);
  check("390×844 touch deep link keeps Land cover, close and active tab reachable with no overflow", state.city === NANJING && state.active === "landcover"
    && state.scrollWidth <= 390 && state.heading.top >= state.nav.bottom - 1 && state.tab.left >= state.nav.left - 1 && state.tab.right <= state.nav.right + 1
    && await mobile.locator(".cv-close").isVisible(), state);
  const mobileLabels = await mobile.locator(".cv-tabs [data-tab]").evaluateAll((tabs) => tabs.map((tab) => {
    const range = document.createRange(); range.selectNodeContents(tab);
    const rect = range.getBoundingClientRect();
    return { id: tab.dataset.tab, text: tab.textContent, width: rect.width, height: rect.height };
  }));
  check("all seven Chinese mobile tab labels remain visibly rendered rather than blank icon-only buttons", mobileLabels.every((tab, index) => tab.text === LABELS[index]
    && tab.width >= 20 && tab.height >= 10), mobileLabels);
  await captureFinal(mobile, jpegNames[2]);
  await mobile.locator('.cv-tabs [data-tab="compare"]').click(); await mobile.waitForTimeout(100);
  state = await sectionState(mobile);
  check("the horizontally scrollable mobile nav keeps its active final tab visible", state.active === "compare"
    && state.tab.left >= state.nav.left - 1 && state.tab.right <= state.nav.right + 1 && state.scrollWidth <= 390, state);
  await touchDrag(mobile, { selector: '.cv-tabs [data-tab="compare"]', dy: 120 });
  check("touching a section tab never invokes sheet swipe-to-close", (await sectionState(mobile)).city === NANJING
    && await mobile.locator(".cv-dock").evaluate((dock) => dock.style.transform === "" && !dock.classList.contains("cv-dragging")), await sectionState(mobile));
  await openSection(mobile, NANJING, "landcover");
  await mobile.setViewportSize({ width: 844, height: 390 }); await settle(mobile); await mobile.waitForTimeout(200);
  state = await sectionState(mobile);
  check("844×390 rotation retains the target section/nav with a proportionate dock and no overflow", state.active === "landcover" && state.scrollWidth <= 844
    && state.heading.top >= state.nav.bottom - 1 && state.tab.left >= state.nav.left - 1 && state.tab.right <= state.nav.right + 1
    && await mobile.locator(".cv-dock").evaluate((dock) => Math.abs(dock.getBoundingClientRect().width - Math.max(340, Math.round(innerWidth * 0.42))) < 1), state);
  await captureFinal(mobile, jpegNames[3]);
  await mobile.setViewportSize({ width: 390, height: 844 }); await settle(mobile); await mobile.waitForTimeout(200);
  check("landscape-to-portrait rotation restores the bottom sheet and target without stale transform", (await sectionState(mobile)).active === "landcover"
    && (await sectionState(mobile)).scrollWidth <= 390 && await mobile.locator(".cv-dock").evaluate((dock) => dock.style.transform === "" && dock.getBoundingClientRect().left === 0 && dock.getBoundingClientRect().right === 390), await sectionState(mobile));
  await mobile.locator(".cv-foot a").scrollIntoViewIfNeeded();
  check("the portrait source link remains genuinely reachable after section navigation", await mobile.locator(".cv-foot a").evaluate((link) => {
    const r = link.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  }));
  await mobile.locator(".cv-close").click(); await mobile.waitForFunction(() => window.__app.mode !== "city"); await settle(mobile);
  check("mobile close removes section/mode state and preserves the originating quick panel", !(await mobile.evaluate(() => location.hash)).includes("section=")
    && !(await mobile.evaluate(() => location.hash)).includes("view=city") && await mobile.locator("#city-panel .cv-open").isVisible(), await mobile.evaluate(() => location.hash));
  await mobileContext.close();

  check("all normal and fixture contexts have zero unexpected console errors or unhandled rejections", consoleErrors.length === 0, consoleErrors);
  check("all normal contexts have zero failed required requests and only the two labelled fault responses occurred", unexpectedFailedRequests.length === 0 && expectedFaultResponses.length === 2,
    { unexpectedFailedRequests, expectedFaultResponses, expectedFaultConsole });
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
    phase: "Phase 5AA", browser: browserVersion, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors, unexpectedFailedRequests, expectedFaultResponses, expectedFaultConsole,
    stableIds: { nanjing: NANJING, nanjingAdcode: "320100", ningbo: NINGBO, ningboAdcode: "330200", unjoined: UNJOINED },
    sections: SECTIONS, requestCounts, cacheEvidence,
    auditMatrix: [
      { area: "seven Chinese tabs, accessible names/controls, sticky alignment, bidirectional spy and keyboard", status: "covered with real production UI; generic six-tab IDs retained by shared pure tests" },
      { area: "programmatic and quick-panel actions, section load/reload/Back/Forward/invalid/missing", status: "covered; explicit section only, ordinary Phase 5Z hashes unchanged" },
      { area: "optional Promise cache, loading/ready/unavailable/empty/failed and delayed stale-host protection", status: "covered; production app.loadData handles the labelled real 404/500 routes, with cached rejected/fulfilled Promises counted once" },
      { area: "ResizeObserver async alignment, wheel cancellation, repeated transitions and teardown", status: "pure lifecycle fixtures plus real delayed Chromium frames" },
      { area: "390×844/844×390 touch, rotation, active-tab visibility, source/close and Phase 5Z swipe regression", status: "covered here and by the required separate Phase 5Z rerun" },
      { area: "demographics, district catalogue, resource membership, compare metrics and other §6 data rows", status: "not claimed; no production JSON or statistical records changed" },
    ],
    finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, "phase5aa-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AA Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${browserVersion}`);
  await browser?.close(); server.kill("SIGTERM");
}

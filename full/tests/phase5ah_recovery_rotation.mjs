import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ah-recovery");
const NANJING = "ne-1159151385";
const results = [], evidence = {}, errors = [], failedRequests = [];
const check = (name, ok, detail = null) => {
  results.push({ name, pass: Boolean(ok), evidence: detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(detail)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser, failure = null;

function watch(page, label) {
  page.on("pageerror", (error) => errors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") errors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function frames(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, delayed = false) {
  await page.goto(`${base}/#city=${NANJING}&view=city&section=landcover`, { waitUntil: delayed ? "domcontentloaded" : "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForFunction((delayed) => ["citizens", "districts"].every((name) => document.querySelector(`[data-${name}]`)?.dataset.optionalState === "ready")
    && (!delayed || document.querySelector("[data-landcover]")?.dataset.optionalState === "loading"), delayed);
  if (!delayed) await page.waitForFunction(() => document.querySelector("[data-landcover]")?.dataset.optionalState === "ready");
  await frames(page);
}
async function state(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".cv-dock"), nav = dock.querySelector(".cv-tabs"), active = nav.querySelector(".on");
    const section = active && dock.querySelector(`[data-sec="${active.dataset.tab}"]`), heading = section?.querySelector("h3")?.getBoundingClientRect();
    const nr = nav.getBoundingClientRect(), tr = active.getBoundingClientRect(), dr = dock.getBoundingClientRect();
    return { viewport: [innerWidth, innerHeight], active: active?.dataset.tab, hash: location.hash,
      scrollTop: dock.scrollTop, scrollHeight: dock.scrollHeight, clientHeight: dock.clientHeight,
      nav: { left: nr.left, right: nr.right, top: nr.top, bottom: nr.bottom, width: nr.width, height: nr.height, scrollLeft: nav.scrollLeft },
      tab: { left: tr.left, right: tr.right }, heading: heading ? { top: heading.top, bottom: heading.bottom } : null,
      dock: { left: dr.left, right: dr.right, top: dr.top, bottom: dr.bottom, width: dr.width, transform: dock.style.transform },
      focus: document.activeElement?.dataset?.tab || document.activeElement?.className || null,
      scrollWidth: document.documentElement.scrollWidth, touchAction: getComputedStyle(nav).touchAction,
      landcoverState: dock.querySelector("[data-landcover]")?.dataset.optionalState || null };
  });
}
async function waitAligned(page, orientation) {
  await page.waitForFunction((orientation) => {
    const dock = document.querySelector(".cv-dock"), nav = dock.querySelector(".cv-tabs"), active = nav.querySelector(".on");
    if (active?.dataset.tab !== "landcover" || !location.hash.includes("section=landcover")) return false;
    const heading = dock.querySelector('[data-sec="landcover"] h3').getBoundingClientRect(), nr = nav.getBoundingClientRect(), tr = active.getBoundingClientRect();
    const width = orientation === "landscape" ? 844 : 390, expectedDock = orientation === "landscape" ? Math.max(340, Math.round(innerWidth * 0.42)) : 390;
    return innerWidth === width && document.activeElement?.dataset?.tab === "compare" && document.documentElement.scrollWidth <= width
      && heading.top >= nr.bottom - 1 && heading.top <= nr.bottom + 80 && tr.left >= nr.left - 1 && tr.right <= nr.right + 1
      && Math.abs(dock.getBoundingClientRect().width - expectedDock) < 1 && nr.height >= 40;
  }, orientation, { timeout: 15000 });
  await frames(page);
  return state(page);
}
async function openSection(page, section) {
  await page.evaluate((section) => window.__app.cityView.open(window.__app.cityById.get("ne-1159151385"), { section }), section);
  await page.waitForFunction((section) => document.querySelector(".cv-tabs .on")?.dataset.tab === section, section);
  await frames(page);
}
async function clickSection(page, section) {
  await page.locator(`.cv-tabs [data-tab="${section}"]`).click();
  await page.waitForFunction((section) => document.querySelector(".cv-tabs .on")?.dataset.tab === section, section);
  await frames(page);
}
async function verticalTabTouch(page) {
  const target = await page.locator('.cv-tabs [data-tab="compare"]').evaluate((element) => {
    const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(10, r.height / 2) };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...target, id: 1 }] });
  for (const fraction of [0.25, 0.5, 1]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: target.x, y: target.y + 120 * fraction, id: 1 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
async function mobileContext() {
  return browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
}

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const context = await mobileContext(), page = await context.newPage(); watch(page, "ready-rotation"); await ready(page);
  check("City View tab strip restricts touch gestures to horizontal navigation", (await state(page)).touchAction === "pan-x", await state(page));
  await clickSection(page, "compare");
  const beforeTouch = await state(page);
  await verticalTabTouch(page); await frames(page);
  const afterTouch = await state(page);
  check("vertical tab touch neither closes/swipes the sheet nor starts a native dock fling", afterTouch.active === "compare"
    && afterTouch.scrollTop === beforeTouch.scrollTop && afterTouch.dock.transform === "" && afterTouch.focus === "compare",
  { beforeTouch, afterTouch });
  await openSection(page, "landcover");
  const beforeRotation = await state(page);
  check("explicit Landcover navigation keeps Compare focus and its exact hash before rotation", beforeRotation.active === "landcover"
    && beforeRotation.hash.includes("section=landcover") && beforeRotation.focus === "compare", beforeRotation);
  await page.setViewportSize({ width: 844, height: 390 });
  evidence.readyLandscape = await waitAligned(page, "landscape");
  check("portrait→landscape preserves Landcover/hash/focus/scroll anchor/nav/dock with no overflow", evidence.readyLandscape.active === "landcover"
    && evidence.readyLandscape.scrollWidth <= 844 && evidence.readyLandscape.dock.width === 354, evidence.readyLandscape);
  await page.setViewportSize({ width: 390, height: 844 });
  evidence.readyReverse = await waitAligned(page, "portrait");
  check("reverse rotation restores Landcover and the bottom sheet without stale focus or transform", evidence.readyReverse.active === "landcover"
    && evidence.readyReverse.dock.left === 0 && evidence.readyReverse.dock.right === 390 && evidence.readyReverse.dock.transform === "", evidence.readyReverse);
  await page.evaluate(() => document.querySelector(".cv-dock").scrollTo({ top: 0, behavior: "auto" }));
  await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens");
  await frames(page);
  check("ordinary programmatic dock scrolling still drives scroll spy after rotation", (await state(page)).active === "citizens"
    && (await state(page)).hash.includes("section=citizens"), await state(page));
  await context.close();

  const delayedContext = await mobileContext(), delayed = await delayedContext.newPage(); watch(delayed, "late-async-rotation");
  let releaseLandcover;
  const gate = new Promise((resolve) => { releaseLandcover = resolve; });
  await delayed.route("**/data/land_cover.json", async (route) => { await gate; await route.continue(); });
  await ready(delayed, true);
  await clickSection(delayed, "compare"); await openSection(delayed, "landcover");
  await delayed.setViewportSize({ width: 844, height: 390 });
  await delayed.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "landcover"
    && document.querySelector("[data-landcover]")?.dataset.optionalState === "loading");
  const loading = await state(delayed);
  check("rotation reaches Landcover while its real optional response is still loading", loading.active === "landcover"
    && loading.landcoverState === "loading" && loading.hash.includes("section=landcover") && loading.focus === "compare", loading);
  releaseLandcover();
  await delayed.waitForFunction(() => document.querySelector("[data-landcover]")?.dataset.optionalState === "ready");
  evidence.lateLandscape = await waitAligned(delayed, "landscape");
  check("late async Landcover paint increases real content height and ResizeObserver restores the target", evidence.lateLandscape.scrollHeight > loading.scrollHeight
    && evidence.lateLandscape.landcoverState === "ready" && evidence.lateLandscape.hash.includes("section=landcover"), { loading, ready: evidence.lateLandscape });
  await delayed.setViewportSize({ width: 390, height: 844 });
  evidence.lateReverse = await waitAligned(delayed, "portrait");
  check("late async content also survives reverse rotation with Landcover/hash/focus intact", evidence.lateReverse.active === "landcover"
    && evidence.lateReverse.landcoverState === "ready" && evidence.lateReverse.focus === "compare", evidence.lateReverse);
  await delayedContext.close();

  check("focused rotation stress has zero console/page errors", errors.length === 0, errors);
  check("focused rotation stress has zero failed required requests", failedRequests.length === 0, failedRequests);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = { phase: "Phase 5AH recovery focused rotation", baseline: "c52d7012d785c5c5ab9fb5ba2200784cf4d4f072",
    browser: browser?.version(), assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length, pass: !failure && results.length > 0 && results.every((row) => row.pass),
    failure, results, evidence, consoleErrors: errors, failedRequests };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "focused-rotation-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Focused Phase 5AH recovery: ${report.passed}/${report.assertions} assertions`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

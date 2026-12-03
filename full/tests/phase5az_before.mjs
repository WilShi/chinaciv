import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5az");
const KEYS = ["population", "gold", "food", "production", "science", "culture", "unemployment"];
const production = {};
for (const name of ["nation", "states", "cities", "lenses"]) {
  const text = await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8");
  production[name] = { sha256: createHash("sha256").update(text).digest("hex"), bytes: Buffer.byteLength(text) };
}
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
const consoleErrors = [], failedRequests = [];
let browser, browserVersion = null, failure = null;
const watch = (page, label) => {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
};
async function ready(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
}
async function snapshot(page) {
  return page.evaluate(() => {
    const pop = document.getElementById("yield-report");
    const text = (selector) => pop.querySelector(selector)?.textContent.trim() || null;
    return {
      title: text("h2"), kind: text(".yr-kind"), total: text(".yr-total > b"), context: [...pop.querySelectorAll(".yr-ctx li")].map((x) => x.textContent),
      definition: text(".yr-def"), source: text(".yr-src"),
      breakdown: [...pop.querySelectorAll(".yr-bars")].map((bars) => ({ title: bars.closest("section")?.querySelector("h3")?.textContent || null,
        note: bars.closest("section")?.querySelector(".yr-note")?.textContent || null,
        groups: [...bars.querySelectorAll("h4")].map((x) => x.textContent), rows: [...bars.querySelectorAll(".yr-bar")].map((x) => x.innerText) })),
      boardTitle: [...pop.querySelectorAll(".yr-sec > h3")].map((x) => x.textContent).find((x) => x === "Leaderboards") || null,
      tabs: [...pop.querySelectorAll("[data-tab]")].map((x) => ({ id: x.dataset.tab, label: x.textContent, disabled: x.disabled, selected: x.getAttribute("aria-selected") })),
      modes: [...pop.querySelectorAll("[data-mode]")].map((x) => ({ id: x.dataset.mode, label: x.textContent, pressed: x.getAttribute("aria-pressed") })),
      hint: text(".yr-hint"), rows: [...pop.querySelectorAll(".yr-row")].map((x) => ({ kind: x.dataset.kind, ref: x.dataset.ref, text: x.innerText, title: x.title })),
      empty: [...pop.querySelectorAll(".yr-empty")].map((x) => x.textContent),
      buttons: [...pop.querySelectorAll("button")].map((x) => ({ text: x.innerText, class: x.className, lens: x.dataset.lens || null, advisor: x.dataset.advisor || null, industry: x.dataset.industry || null })),
      active: document.activeElement === pop ? "yield-report" : document.activeElement?.dataset?.report || document.activeElement?.className || document.activeElement?.tagName,
      rect: (() => { const r = pop.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })(),
      viewport: { width: innerWidth, height: innerHeight }, documentScrollWidth: document.documentElement.scrollWidth,
    };
  });
}
async function open(page, key) {
  if (await page.locator("#yield-report").isVisible()) await page.evaluate(() => window.__app.reports.close());
  await page.locator(`[data-report="${key}"]`).click();
  await page.waitForFunction((k) => window.__app.reports.isOpen && window.__app.reports.key === k, key);
}
async function allBoards(page, key) {
  const initial = await snapshot(page), boards = [{ tab: initial.tabs.find((x) => x.selected === "true")?.id, mode: initial.modes.find((x) => x.pressed === "true")?.id || "abs", hint: initial.hint, rows: initial.rows, empty: initial.empty }];
  for (const mode of initial.modes) {
    await page.locator(`[data-mode="${mode.id}"]`).click();
    for (const tab of initial.tabs) {
      if (tab.disabled) continue;
      await page.locator(`[data-tab="${tab.id}"]`).click();
      const current = await snapshot(page);
      if (!boards.some((x) => x.tab === tab.id && x.mode === mode.id)) boards.push({ tab: tab.id, mode: mode.id, hint: current.hint, rows: current.rows, empty: current.empty });
    }
  }
  return { key, ...initial, boards };
}
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "before-desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await ready(page);
  const topbar = await page.locator("#yields [data-report]").evaluateAll((buttons) => buttons.map((x) => ({ key: x.dataset.report, label: x.getAttribute("aria-label"), title: x.title, text: x.innerText })));
  const reports = [];
  for (const key of KEYS) {
    await open(page, key);
    reports.push(await allBoards(page, key));
  }
  await open(page, "population");
  await page.locator('[data-report="population"]').focus(); await page.keyboard.press("Tab");
  const tabFocus = await page.evaluate(() => ({ inside: document.getElementById("yield-report").contains(document.activeElement), class: document.activeElement?.className }));
  await page.keyboard.press("Shift+Tab");
  const shiftTabFocus = await page.evaluate(() => document.activeElement?.dataset?.report || null);
  await page.keyboard.press("Escape");
  const escapeFocus = await page.evaluate(() => ({ open: window.__app.reports.isOpen, focus: document.activeElement?.dataset?.report || null }));
  await open(page, "population");
  const firstState = page.locator('.yr-row[data-kind="state"]').first();
  const expectedState = await firstState.getAttribute("data-ref");
  await firstState.click(); await page.evaluate(() => window.__app.hash.flush());
  const stateSelection = await page.evaluate(() => ({ selectedIndex: window.__app.state.selectedState,
    selectedId: window.__app.state.selectedState == null ? null : window.__app.data.states[window.__app.state.selectedState]?.fips,
    hash: location.hash, panelFocus: document.activeElement?.id }));
  await open(page, "population"); await page.locator('[data-tab="metros"]').click();
  const firstCity = page.locator('.yr-row[data-kind="city"]').first();
  const expectedCity = await firstCity.getAttribute("data-ref");
  await firstCity.click(); await page.evaluate(() => window.__app.hash.flush());
  const citySelection = await page.evaluate(() => ({ selectedId: window.__app.state.selectedCity?.id || null, hash: location.hash, panelFocus: document.activeElement?.id }));
  await open(page, "population");
  const historyBefore = await page.evaluate(() => ({ hash: location.hash, length: history.length }));
  await page.locator(".yr-lens").click(); await page.evaluate(() => window.__app.hash.flush());
  const lensSelection = await page.evaluate(() => ({ lens: window.__app.state.lens?.id || null, hash: location.hash, length: history.length, focus: document.activeElement?.dataset?.report || document.activeElement?.id || document.activeElement?.tagName }));
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await mobile.newPage(); watch(touch, "before-mobile"); await ready(touch);
  const mobileReports = [];
  for (const key of KEYS) {
    await open(touch, key);
    mobileReports.push(await snapshot(touch));
  }
  await mobile.close();
  const report = {
    phase: "Phase 5AZ", mode: "before", baseline: "8640cfb4beebff0c616a15df24bca8e3504954a5", browser: browserVersion,
    production, topbar, reports, interactions: { tabFocus, shiftTabFocus, escapeFocus, expectedState, stateSelection, expectedCity, citySelection, historyBefore, lensSelection },
    mobileReports, consoleErrors, failedRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5az-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AZ before: ${reports.length} desktop reports, ${mobileReports.length} mobile reports, ${consoleErrors.length} console errors, ${failedRequests.length} failed requests`);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5az-before-failure.json"), JSON.stringify({ failure, consoleErrors, failedRequests }, null, 2) + "\n");
} finally {
  await browser?.close(); server.kill("SIGTERM");
}

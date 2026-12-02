import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ab");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925", SHENZHEN = "ne-1159151215";
const SUZHOU_ANHUI = "ne-1159149795", SUZHOU_JIANGSU = "ne-1159149145";
const jpegNames = ["phase5ab-desktop-suzhou.jpg", "phase5ab-desktop-shenzhen.jpg", "phase5ab-mobile-search.jpg", "phase5ab-mobile-nanjing-geometry.jpg"];
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], unhandledRejections = [], failedRequests = [];
const expectedFaultResponses = [], expectedFaultConsole = [], unexpectedFailedRequests = [], requestCounts = {};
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
async function watch(page, label, { fault = false } = {}) {
  requestCounts[label] = { admin_areas: 0 };
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/data/admin_areas.json")) requestCounts[label].admin_areas++;
  });
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (fault && /Failed to load resource|404/.test(message.text())) expectedFaultConsole.push({ label, text: message.text() });
    else consoleErrors.push({ label, text: message.text() });
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    if (fault && response.status() === 404 && response.url().endsWith("/data/admin_areas.json")) expectedFaultResponses.push(row);
    else unexpectedFailedRequests.push(row);
  });
  page.on("requestfailed", (request) => unexpectedFailedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
  await page.exposeFunction("__phase5abReportRejection", (reason) => unhandledRejections.push({ label, reason: String(reason) }));
  await page.addInitScript(() => window.addEventListener("unhandledrejection", (event) => window.__phase5abReportRejection(event.reason)));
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
async function fillSearch(page, value) {
  await page.locator("#search-input").fill(value);
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
}
async function entityState(page) {
  return page.evaluate(() => {
    const app = window.__app, panel = document.getElementById("city-panel"), input = document.getElementById("search-input");
    return {
      city: app.state.selectedCity?.id || null, cityAdcode: app.state.selectedCity?.official_city?.adcode || null,
      state: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips,
      admin: app.state.selectedAdminArea?.adcode || null, adminLevel: app.state.selectedAdminArea?.level || null,
      adminVertices: app.state.selectedAdminArea?.source_vertex_count || null,
      panel: panel.hidden ? null : { kind: panel.dataset.kind, adcode: panel.dataset.adcode || null, openCity: !!panel.querySelector(".cv-open") },
      mapAdmin: document.getElementById("map").dataset.adminSelection || null,
      mode: app.mode, focus: document.activeElement?.id || document.activeElement?.tagName,
      expanded: input.getAttribute("aria-expanded"), active: input.getAttribute("aria-activedescendant"), query: input.value,
    };
  });
}
async function comboboxState(page) {
  return page.evaluate(() => {
    const input = document.getElementById("search-input"), box = document.getElementById("search-results");
    const active = input.getAttribute("aria-activedescendant");
    return {
      expanded: input.getAttribute("aria-expanded"), controls: input.getAttribute("aria-controls"), role: input.getAttribute("role"),
      autocomplete: input.getAttribute("aria-autocomplete"), hidden: box.hidden, listRole: box.getAttribute("role"), active,
      selected: [...box.querySelectorAll('[role="option"][aria-selected="true"]')].map((option) => option.id),
      options: [...box.querySelectorAll('[role="option"]')].map((option) => ({ id: option.id, key: option.dataset.entityKey, text: option.innerText, selected: option.getAttribute("aria-selected") })),
      scrollWidth: document.documentElement.scrollWidth, width: innerWidth,
    };
  });
}
async function touchTap(page, locator) {
  const point = await locator.evaluate((element) => {
    const rect = element.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + Math.min(22, rect.height / 2) };
  });
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: point.x, y: point.y, id: 1 }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}
function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app, input = document.getElementById("search-input"), box = document.getElementById("search-results");
    const panel = document.getElementById("city-panel"), rect = box.getBoundingClientRect();
    return {
      width: innerWidth, height: innerHeight, query: input.value, expanded: input.getAttribute("aria-expanded"),
      active: input.getAttribute("aria-activedescendant"), controls: input.getAttribute("aria-controls"),
      options: [...box.querySelectorAll('[role="option"]')].map((option) => ({ key: option.dataset.entityKey, text: option.innerText, selected: option.getAttribute("aria-selected") })),
      box: { hidden: box.hidden, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      city: app.state.selectedCity?.id || null, cityAdcode: app.state.selectedCity?.official_city?.adcode || null,
      state: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips,
      admin: app.state.selectedAdminArea?.adcode || null, adminLevel: app.state.selectedAdminArea?.level || null,
      mapAdmin: document.getElementById("map").dataset.adminSelection || null,
      panel: panel.hidden ? null : { kind: panel.dataset.kind, adcode: panel.dataset.adcode || null, text: panel.innerText.slice(0, 800) },
      mode: app.mode, focus: document.activeElement?.id || document.activeElement?.tagName,
      scrollWidth: document.documentElement.scrollWidth, map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
async function captureFinal(page, name) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} #search-input{caret-color:transparent!important}" });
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
  check(`${name} is the asserted search/entity/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}
async function delayedScenario(page, name, action) {
  await reload(page);
  await page.evaluate(() => { window.__app.clearSelection(); window.__app.hash.flush(); });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/data/admin_areas.json", async (route) => { await gate; await route.continue(); });
  const input = page.locator("#search-input");
  await input.fill("南京市");
  await input.press("Enter");
  await action(input);
  release();
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await page.waitForTimeout(350);
  await page.unroute("**/data/admin_areas.json");
  const state = await entityState(page);
  check(`${name} never selects a stale or unconfirmed entity`, state.city == null && state.state == null && state.admin == null, state);
  return state;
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
  const desktop = await desktopContext.newPage(); await watch(desktop, "desktop"); await ready(desktop);
  const input = desktop.locator("#search-input");
  await input.fill("Shenzhen"); await input.blur();
  await desktop.keyboard.press("/");
  let focus = await desktop.evaluate(() => ({ active: document.activeElement?.id, selected: document.getElementById("search-input").selectionStart === 0 && document.getElementById("search-input").selectionEnd === document.getElementById("search-input").value.length }));
  check("/ focuses and selects the existing search query", focus.active === "search-input" && focus.selected, focus);
  await input.blur(); await desktop.keyboard.press("Control+k");
  focus = await desktop.evaluate(() => ({ active: document.activeElement?.id, selected: document.getElementById("search-input").selectionStart === 0 && document.getElementById("search-input").selectionEnd === document.getElementById("search-input").value.length }));
  check("Ctrl/Cmd-K focuses and selects the existing search query", focus.active === "search-input" && focus.selected, focus);

  const beforeShortcut = await desktop.evaluate(() => ({ lens: window.__app.state.lens?.id || null, x: window.__app.cam.x, y: window.__app.cam.y }));
  await input.press("End"); await input.press("l"); await input.press("ArrowLeft"); await input.press("ArrowRight"); await desktop.waitForTimeout(250);
  const afterShortcut = await desktop.evaluate(() => ({ lens: window.__app.state.lens?.id || null, x: window.__app.cam.x, y: window.__app.cam.y, value: document.getElementById("search-input").value }));
  check("typing L and arrow keys does not trigger global lens or map shortcuts", beforeShortcut.lens === afterShortcut.lens
    && beforeShortcut.x === afterShortcut.x && beforeShortcut.y === afterShortcut.y && afterShortcut.value === "Shenzhenl", { beforeShortcut, afterShortcut });

  await fillSearch(desktop, "Suzhou");
  let combo = await comboboxState(desktop);
  const suzhouCities = combo.options.filter((option) => option.key.startsWith("city:"));
  check("combobox exposes expanded list controls and one synchronized initial active option", combo.expanded === "true" && combo.controls === "search-results"
    && combo.role === "combobox" && combo.autocomplete === "list" && !combo.hidden && combo.listRole === "listbox" && combo.active === "sr-0" && combo.selected.join() === "sr-0", combo);
  check("Suzhou visibly disambiguates 宿州/安徽 and 苏州/江苏 with both stable IDs", suzhouCities.length === 2
    && suzhouCities[0].key === `city:${SUZHOU_ANHUI}` && suzhouCities[0].text.includes("宿州") && suzhouCities[0].text.includes("安徽省") && suzhouCities[0].text.includes(SUZHOU_ANHUI)
    && suzhouCities[1].key === `city:${SUZHOU_JIANGSU}` && suzhouCities[1].text.includes("苏州") && suzhouCities[1].text.includes("江苏省") && suzhouCities[1].text.includes(SUZHOU_JIANGSU), suzhouCities);
  await desktop.locator("#sr-1").hover();
  combo = await comboboxState(desktop);
  check("pointer movement synchronizes option selection and input aria-activedescendant", combo.active === "sr-1" && combo.selected.join() === "sr-1", combo);
  await captureFinal(desktop, jpegNames[0]);
  await input.press("Enter"); await settle(desktop);
  let selected = await entityState(desktop);
  check("active Suzhou result selects Jiangsu Suzhou, never Anhui Suzhou, into its quick panel", selected.city === SUZHOU_JIANGSU && selected.cityAdcode == null
    && selected.panel?.kind === "city" && selected.panel.openCity && selected.mode == null && selected.focus !== "search-input", selected);

  await fillSearch(desktop, "440000");
  combo = await comboboxState(desktop);
  check("exact province adcode resolves one unambiguous Guangdong result", combo.options.length === 1 && combo.options[0].key === "state:440000", combo);
  await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("exact 440000 Enter selects Guangdong with its province quick panel", selected.state === "440000" && selected.panel?.kind === "state", selected);
  await fillSearch(desktop, "广东省");
  await input.press("ArrowUp");
  combo = await comboboxState(desktop);
  check("ArrowUp wraps from the first to the eighth unique result", combo.active === "sr-7" && combo.selected.join() === "sr-7" && combo.options.length === 8
    && new Set(combo.options.map((option) => option.key)).size === 8, combo);
  await input.press("ArrowDown");
  combo = await comboboxState(desktop);
  check("ArrowDown wraps back to the exact Guangdong province result", combo.active === "sr-0" && combo.options[0].key === "state:440000", combo);
  await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("keyboard wrap plus Enter selects Guangdong 440000 with its province quick panel and map state", selected.state === "440000" && selected.city == null
    && selected.panel?.kind === "state" && selected.mode == null, selected);

  await fillSearch(desktop, "Shenzhen"); await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("English Shenzhen Enter selects the real Natural Earth ID and 440300 quick panel", selected.city === SHENZHEN && selected.cityAdcode === "440300"
    && selected.panel?.kind === "city" && selected.panel.openCity && selected.mode == null, selected);
  await fillSearch(desktop, "Shenzhen");
  await desktop.locator(`[data-entity-key="city:${SHENZHEN}"]`).click(); await settle(desktop);
  selected = await entityState(desktop);
  check("mouse selection opens the same Shenzhen entity without entering City View automatically", selected.city === SHENZHEN && selected.cityAdcode === "440300"
    && selected.panel?.kind === "city" && selected.mode == null && selected.focus !== "search-input", selected);
  await captureFinal(desktop, jpegNames[1]);

  await fillSearch(desktop, "no-such-entity-不存在");
  combo = await comboboxState(desktop); selected = await entityState(desktop);
  check("unknown text is an honest no-match and preserves the existing world selection", combo.options.length === 0 && combo.expanded === "true"
    && (await desktop.locator("#search-results").innerText()).includes("没有匹配") && selected.city === SHENZHEN && selected.panel?.kind === "city", { combo, selected });
  await input.press("Escape"); selected = await entityState(desktop);
  check("Escape clears/closes search while retaining selection and input focus", selected.city === SHENZHEN && selected.query === "" && selected.expanded === "false" && selected.focus === "search-input", selected);
  await input.press("Escape"); selected = await entityState(desktop);
  check("second Escape releases search focus without changing selection", selected.city === SHENZHEN && selected.focus !== "search-input" && selected.expanded === "false", selected);
  await fillSearch(desktop, "Shenzhen"); await desktop.locator(".brand").click(); await desktop.waitForTimeout(250);
  selected = await entityState(desktop);
  check("neutral outside click closes/blurs search without changing world selection", selected.city === SHENZHEN && selected.expanded === "false" && selected.focus !== "search-input", selected);

  await fillSearch(desktop, "南京市");
  combo = await comboboxState(desktop);
  check("Nanjing admin option has no fabricated zero population", combo.options[0].key === "admin:320100" && combo.options[0].text.includes("地级") && !combo.options[0].text.includes("0人"), combo.options[0]);
  await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("南京市 selects real 320100 prefecture geometry rather than merging the Natural Earth point", selected.admin === "320100" && selected.adminLevel === "prefecture"
    && selected.adminVertices === 425 && selected.city == null && selected.panel?.kind === "admin-area" && selected.mapAdmin === "320100" && selected.mode == null, selected);
  await fillSearch(desktop, "Nanjing"); await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("Nanjing English remains the protected NE point with separate reviewed adcode", selected.city === NANJING && selected.cityAdcode === "320100" && selected.admin == null && selected.panel?.kind === "city", selected);
  await fillSearch(desktop, "Ningbo"); await input.press("Enter"); await settle(desktop);
  selected = await entityState(desktop);
  check("Ningbo retains its protected NE ID and 330200 adcode", selected.city === NINGBO && selected.cityAdcode === "330200" && selected.panel?.kind === "city", selected);
  check("normal desktop searches request admin_areas exactly once through the shared Promise cache", requestCounts.desktop.admin_areas === 1, requestCounts.desktop);

  await delayedScenario(desktop, "pending Enter followed by neutral outside click", async () => { await desktop.locator(".brand").click(); });
  await delayedScenario(desktop, "pending Enter followed by clear", async (field) => { await field.fill(""); });
  const retyped = await delayedScenario(desktop, "pending Enter followed by retype", async (field) => { await field.fill("Shenzhen"); });
  check("retyped query stays available for explicit user action after old pending Enter is cancelled", retyped.query === "Shenzhen" && retyped.expanded === "true", retyped);
  await delayedScenario(desktop, "pending Enter followed by public close and retype", async (field) => {
    await desktop.evaluate(() => window.__app.search.close()); await field.fill("Shenzhen");
  });
  await delayedScenario(desktop, "pending Enter followed by Escape", async (field) => { await field.press("Escape"); });

  await reload(desktop);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await desktop.route("**/data/admin_areas.json", async (route) => { await gate; await route.continue(); });
  await input.fill("南京市"); await input.press("Enter");
  await desktop.waitForTimeout(200);
  check("delayed admin request does not prematurely choose the Natural Earth point", (await entityState(desktop)).city == null && (await entityState(desktop)).admin == null);
  release(); await desktop.waitForFunction(() => window.__app.state.selectedAdminArea?.adcode === "320100"); await settle(desktop);
  await desktop.unroute("**/data/admin_areas.json");
  selected = await entityState(desktop);
  check("uninterrupted delayed Enter chooses the exact admin geometry once ready", selected.admin === "320100" && selected.mapAdmin === "320100" && selected.city == null, selected);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); await watch(mobile, "mobile"); await ready(mobile);
  await fillSearch(mobile, "Suzhou");
  combo = await comboboxState(mobile);
  const mobileBox = await mobile.locator("#search-results").boundingBox();
  const mobileOption = await mobile.locator(`[data-entity-key="city:${SUZHOU_JIANGSU}"]`).boundingBox();
  check("390x844 touch results are reachable without horizontal page overflow", combo.width === 390 && combo.scrollWidth <= 390 && combo.options.length >= 2
    && mobileBox.x >= 0 && mobileBox.x + mobileBox.width <= 390 && mobileOption.y >= 0 && mobileOption.y + mobileOption.height <= 844, { combo, mobileBox, mobileOption });
  await captureFinal(mobile, jpegNames[2]);
  await touchTap(mobile, mobile.locator(`[data-entity-key="city:${SUZHOU_JIANGSU}"]`));
  await settle(mobile); selected = await entityState(mobile);
  check("real CDP touch selects the exact visible Suzhou/Jiangsu result and quick panel", selected.city === SUZHOU_JIANGSU && selected.cityAdcode == null
    && selected.panel?.kind === "city" && selected.mode == null && selected.focus !== "search-input", selected);
  await fillSearch(mobile, "Shenzhen");
  await touchTap(mobile, mobile.locator(`[data-entity-key="city:${SHENZHEN}"]`)); await settle(mobile);
  selected = await entityState(mobile);
  check("real touch also resolves Shenzhen stable ID/adcode and map selection", selected.city === SHENZHEN && selected.cityAdcode === "440300" && selected.panel?.kind === "city" && selected.mode == null, selected);
  await fillSearch(mobile, "南京市");
  await touchTap(mobile, mobile.locator('[data-entity-key="admin:320100"]')); await settle(mobile);
  selected = await entityState(mobile);
  check("mobile touch selects real Nanjing geometry with correct focus/panel/map state", selected.admin === "320100" && selected.adminLevel === "prefecture"
    && selected.panel?.kind === "admin-area" && selected.mapAdmin === "320100" && selected.focus !== "search-input" && selected.mode == null, selected);
  check("mobile geometry view retains no horizontal overflow and real map selection", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth
    && document.getElementById("map").dataset.adminSelection === "320100" && window.__app.adminAreas.selected?.source_vertex_count === 425));
  await captureFinal(mobile, jpegNames[3]);
  check("mobile searches also request admin_areas exactly once", requestCounts.mobile.admin_areas === 1, requestCounts.mobile);

  const faultContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const fault = await faultContext.newPage(); await watch(fault, "expected404", { fault: true });
  await fault.route("**/data/admin_areas.json", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" }));
  await ready(fault);
  await fillSearch(fault, "Guangdong");
  let faultText = await fault.locator("#search-results").innerText();
  check("expected admin_areas 404 leaves a visible honest scoped-unavailable message", faultText.includes("admin_areas.json 不可用；省份与城市搜索仍可用"), faultText);
  await fault.locator("#search-input").press("Enter"); await settle(fault);
  selected = await entityState(fault);
  check("province selection remains functional after expected admin_areas 404", selected.state === "440000" && selected.panel?.kind === "state", selected);
  await fillSearch(fault, "Shenzhen"); await fault.locator("#search-input").press("Enter"); await settle(fault);
  selected = await entityState(fault);
  check("city selection remains functional after expected admin_areas 404", selected.city === SHENZHEN && selected.cityAdcode === "440300" && selected.panel?.kind === "city", selected);
  check("expected 404 is requested once and counted separately from unexpected failures", requestCounts.expected404.admin_areas === 1
    && expectedFaultResponses.length === 1 && unexpectedFailedRequests.length === 0, { count: requestCounts.expected404, expectedFaultResponses, unexpectedFailedRequests });
  await faultContext.close();

  check("normal and delayed contexts have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all contexts have zero unhandled promise rejections", unhandledRejections.length === 0, unhandledRejections);
  check("all required requests succeed and only the dedicated admin 404 is expected", failedRequests.length === 0 && unexpectedFailedRequests.length === 0
    && expectedFaultResponses.every((row) => row.status === 404 && row.url.endsWith("/data/admin_areas.json")), { failedRequests, unexpectedFailedRequests, expectedFaultResponses });
  check("all four asserted final frames are ready for gated JPEG output", captures.size === 4 && finalFrames.length === 4);

  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AB", baseline: "06cc0924e43e258d147d9ba26d682d7d18faa798", browser: browserVersion,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results,
    stableIds: { nanjing: NANJING, ningbo: NINGBO, shenzhen: SHENZHEN, suzhouAnhui: SUZHOU_ANHUI, suzhouJiangsu: SUZHOU_JIANGSU },
    requestCounts, consoleErrors, unhandledRejections, failedRequests, unexpectedFailedRequests, expectedFaultResponses, expectedFaultConsole,
    finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, sha256: sha(captures.get(file)), bytes: captures.get(file).length })) : [],
  };
  await writeFile(path.join(OUT, "phase5ab-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AB report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close();
  server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

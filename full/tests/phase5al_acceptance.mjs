import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5al");
const BEFORE = process.argv.includes("--before");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5al-desktop-city-faults.jpg", "phase5al-desktop-land-advisor-malformed.jpg",
  "phase5al-touch-390-failure-null.jpg", "phase5al-required-world-404.jpg",
];
const results = [], observations = {}, consoleErrors = [], unexpectedFailedRequests = [];
const expectedFaultResponses = [], expectedFaultConsole = [], expectedRequestFailures = [];
const captures = new Map(), finalFrames = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port;
    socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser, browserVersion = null, failure = null;

await mkdir(OUT, { recursive: true });
if (!BEFORE) await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
function watch(page, label, expected = () => false) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const row = { label, text: message.text(), url: message.location()?.url || page.url() };
    if (expected({ kind: "console", ...row })) expectedFaultConsole.push(row);
    else consoleErrors.push(row);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    if (expected({ kind: "response", ...row })) expectedFaultResponses.push(row);
    else unexpectedFailedRequests.push(row);
  });
  page.on("requestfailed", (request) => {
    const row = { label, error: request.failure()?.errorText || "failed", url: request.url() };
    if (expected({ kind: "requestfailed", ...row })) expectedRequestFailures.push(row);
    else unexpectedFailedRequests.push(row);
  });
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function observeLoad(page, name) {
  return page.evaluate(async (name) => {
    const app = window.__app, events = [];
    const off = app.on("data", (event) => { if (event.name === name) events.push({ name: event.name, data: event.data, status: event.status }); });
    const first = app.loadData(name), second = app.loadData(name);
    const samePromise = first === second;
    let outcome, value = null, error = null;
    try { value = await first; outcome = "fulfilled"; } catch (err) { outcome = "rejected"; error = String(err?.message || err); }
    let repeatOutcome, repeatError = null;
    try { await app.loadData(name); repeatOutcome = "fulfilled"; } catch (err) { repeatOutcome = "rejected"; repeatError = String(err?.message || err); }
    const sameTerminalPromise = first === app.loadData(name);
    off();
    return { name, samePromise, sameTerminalPromise, outcome, repeatOutcome, value, error, repeatError, data: app.data[name], status: app.dataStatus[name], events };
  }, name);
}
function countDataRequests(page, names) {
  const counts = Object.fromEntries(names.map((name) => [name, 0]));
  page.on("request", (request) => {
    for (const name of names) if (new URL(request.url()).pathname.endsWith(`/data/${name}.json`)) counts[name]++;
  });
  return counts;
}
async function mapPixels(page) {
  return page.locator("#map").evaluate((canvas) => {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set();
    let nonblank = 0;
    for (let i = 0; i < pixels.length; i += 1600) {
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
      if (pixels[i + 3] && (pixels[i] || pixels[i + 1] || pixels[i + 2])) nonblank++;
    }
    return { uniqueColors: colors.size, nonblank };
  });
}
async function openCity(page, id, section = "citizens") {
  await page.evaluate(({ id, section }) => window.__app.cityView.open(window.__app.cityById.get(id), { section }), { id, section });
  await page.waitForFunction((id) => window.__app.cityView.city?.id === id, id);
}
async function waitCityOptional(page) {
  await page.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`.cv-dock [data-${name}]`)?.dataset.optionalState;
    return state && state !== "loading";
  }));
}
async function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app;
    const optional = Object.fromEntries(["citizens", "districts", "landcover"].map((name) => [name, {
      state: document.querySelector(`[data-${name}]`)?.dataset.optionalState || null,
      text: document.querySelector(`[data-${name}]`)?.textContent || null,
    }]));
    const loading = document.getElementById("loading");
    return {
      width: innerWidth, height: innerHeight, hash: location.hash, scrollWidth: document.documentElement.scrollWidth,
      mode: app?.mode || null, city: app?.cityView?.city?.id || null,
      cityName: document.querySelector(".cv-name")?.textContent || null,
      activeTab: document.querySelector(".cv-tabs .on")?.dataset.tab || null,
      advisorText: document.querySelector(".adv-body")?.textContent || null,
      optional, statuses: app ? { ...app.dataStatus } : null,
      loading: loading ? { text: loading.textContent, error: loading.classList.contains("error") } : null,
      map: document.getElementById("map")?.toDataURL("image/png") || null,
    };
  });
}
async function captureFinal(page, name, meta) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  if (await page.evaluate(() => !!window.__app)) await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable final UI and map frame`, stable >= 4);
  const before = await frameState(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && beforeMap === afterMap && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a double-captured quality-90 final JPEG`, consistent, {
    bytes: first.length, firstHash: sha(first), secondHash: sha(second), state: afterUI,
  });
  const frame = {
    file: name, quality: 90, width: after.width, height: after.height,
    frameHash: sha(afterMap || ""), uiHash: sha(JSON.stringify(afterUI)), jpegSha256: sha(first), bytes: first.length,
    url: page.url(), ...meta, state: afterUI,
  };
  captures.set(name, first);
  finalFrames.push(frame);
}
async function runBefore() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const requests = {};
  const expected = (row) => /\/data\/phase5al_(404|500|malformed|network)\.json$/.test(new URL(row.url).pathname)
    && (row.kind === "requestfailed" || row.status === 404 || row.status === 500 || row.kind === "console");
  watch(page, "before-api", expected);
  page.on("request", (request) => {
    const match = new URL(request.url()).pathname.match(/\/data\/([^/]+)\.json$/);
    if (match) requests[match[1]] = (requests[match[1]] || 0) + 1;
  });
  for (const [name, respond] of [
    ["phase5al_404", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" })],
    ["phase5al_500", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" })],
    ["phase5al_null", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" })],
    ["phase5al_malformed", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{not-json" })],
    ["phase5al_network", (route) => route.abort("failed")],
    ["phase5al_zero", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "0" })],
  ]) await page.route(`**/data/${name}.json`, respond);
  await ready(page);
  observations.api = {};
  for (const name of ["phase5al_404", "phase5al_500", "phase5al_null", "phase5al_malformed", "phase5al_network", "phase5al_zero"]) {
    observations.api[name] = await observeLoad(page, name);
    observations.api[name].requestCount = requests[name] || 0;
  }
  observations.invalidName = await page.evaluate(async () => {
    try { await window.__app.loadData("../world"); return { outcome: "fulfilled" }; }
    catch (error) { return { outcome: "rejected", error: String(error.message || error) }; }
  });
  check("before: one shared request/Promise and no request for an invalid name", Object.values(observations.api).every((row) => row.samePromise && row.sameTerminalPromise && row.requestCount === 1)
    && observations.invalidName.outcome === "rejected" && !requests["../world"], { api: observations.api, invalid: observations.invalidName });
  for (const name of ["phase5al_404", "phase5al_500", "phase5al_malformed", "phase5al_network", "phase5al_null"]) {
    const row = observations.api[name];
    check(`before: ${name} is swallowed to fulfilled null/unavailable`, row.outcome === "fulfilled" && row.repeatOutcome === "fulfilled"
      && row.value === null && row.data === null && row.status === "unavailable" && row.events.length === 1 && row.events[0].status === "unavailable", row);
  }
  check("before: valid zero is incorrectly classified unavailable by truthiness", observations.api.phase5al_zero.outcome === "fulfilled"
    && observations.api.phase5al_zero.value === 0 && observations.api.phase5al_zero.data === 0
    && observations.api.phase5al_zero.status === "unavailable", observations.api.phase5al_zero);
  await context.close();

  const cityContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const city = await cityContext.newPage();
  watch(city, "before-city-500", (row) => new URL(row.url).pathname.endsWith("/data/citizens.json") && (row.status === 500 || row.kind === "console"));
  await city.route("**/data/citizens.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await ready(city);
  await city.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "resources" }), NANJING);
  await city.waitForFunction(() => document.querySelector("[data-citizens]")?.dataset.optionalState !== "loading");
  observations.phase5aaOverrideGap = await city.evaluate(() => ({
    status: window.__app.dataStatus.citizens,
    data: window.__app.data.citizens,
    optionalState: document.querySelector("[data-citizens]")?.dataset.optionalState,
    text: document.querySelector("[data-citizens]")?.textContent,
    loadDataSource: String(window.__app.loadData),
  }));
  check("before: Phase 5AA test-only 500 override differs from real production API/UI", observations.phase5aaOverrideGap.status === "unavailable"
    && observations.phase5aaOverrideGap.data === null && observations.phase5aaOverrideGap.optionalState === "unavailable"
    && observations.phase5aaOverrideGap.text.includes("不可用") && !observations.phase5aaOverrideGap.text.includes("请求失败")
    && !observations.phase5aaOverrideGap.loadDataSource.includes("test-only"), observations.phase5aaOverrideGap);
  await cityContext.close();

  observations.requiredCore = {};
  for (const [name, body, status] of [["world", "null", 404], ["cities", "{bad-json", 200]]) {
    const coreContext = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const core = await coreContext.newPage();
    watch(core, `before-core-${name}`, (row) => (new URL(row.url).pathname.endsWith(`/data/${name}.json`) && (row.kind === "console" || row.status === status))
      || (row.kind === "console" && new URL(row.url).pathname.endsWith("/js/main.js")));
    await core.route(`**/data/${name}.json`, (route) => route.fulfill({ status, contentType: "application/json", body }));
    await core.goto(base, { waitUntil: "networkidle" });
    await core.waitForFunction(() => document.getElementById("loading")?.classList.contains("error"));
    const row = await core.locator("#loading").evaluate((el) => ({ text: el.textContent, visible: !!el.getBoundingClientRect().width, app: !!window.__app }));
    observations.requiredCore[name] = row;
    check(`before: required ${name} ${status === 404 ? "404" : "bad JSON"} is an actionable fatal Chinese error`, row.visible && !row.app
      && row.text.includes("无法加载中国地图数据") && row.text.includes("请运行 python -m pipeline all --offline")
      && (status === 404 ? row.text.includes("HTTP 404") : /JSON|Unexpected|expected/i.test(row.text)), row);
    await coreContext.close();
  }
}

async function runAfter() {
  const apiContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const api = await apiContext.newPage();
  const apiNames = ["phase5al_404", "phase5al_500", "phase5al_null", "phase5al_malformed", "phase5al_network", "phase5al_zero", "phase5al_false", "phase5al_empty_array", "phase5al_empty_object"];
  const apiRequests = countDataRequests(api, apiNames);
  let allApiRequests = 0;
  api.on("request", () => { allApiRequests++; });
  watch(api, "after-api", (row) => {
    const match = new URL(row.url).pathname.match(/\/data\/phase5al_(404|500|malformed|network)\.json$/);
    return !!match && (row.kind === "requestfailed" || row.status === 404 || row.status === 500 || row.kind === "console");
  });
  for (const [name, respond] of [
    ["phase5al_404", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" })],
    ["phase5al_500", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" })],
    ["phase5al_null", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" })],
    ["phase5al_malformed", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{not-json" })],
    ["phase5al_network", (route) => route.abort("failed")],
    ["phase5al_zero", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "0" })],
    ["phase5al_false", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "false" })],
    ["phase5al_empty_array", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" })],
    ["phase5al_empty_object", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" })],
  ]) await api.route(`**/data/${name}.json`, respond);
  await ready(api);
  observations.afterApi = {};
  for (const name of apiNames) {
    observations.afterApi[name] = await observeLoad(api, name);
    observations.afterApi[name].requestCount = apiRequests[name];
  }
  const beforeInvalid = allApiRequests;
  observations.afterInvalidName = await api.evaluate(async () => {
    try { await window.__app.loadData("../world"); return { outcome: "fulfilled" }; }
    catch (error) { return { outcome: "rejected", error: String(error.message || error) }; }
  });
  await api.waitForTimeout(50);
  observations.afterInvalidName.requests = allApiRequests - beforeInvalid;
  check("after: every optional name has one shared cached Promise/request and illegal names have zero requests", Object.values(observations.afterApi).every((row) => row.samePromise && row.sameTerminalPromise && row.requestCount === 1)
    && observations.afterInvalidName.outcome === "rejected" && observations.afterInvalidName.requests === 0, { api: observations.afterApi, invalid: observations.afterInvalidName });
  for (const name of ["phase5al_404", "phase5al_null"]) {
    const row = observations.afterApi[name];
    check(`after: ${name} fulfills null/unavailable once and never retries`, row.outcome === "fulfilled" && row.repeatOutcome === "fulfilled"
      && row.value === null && row.data === null && row.status === "unavailable" && row.events.length === 1 && row.events[0].status === "unavailable", row);
  }
  for (const name of ["phase5al_500", "phase5al_malformed", "phase5al_network"]) {
    const row = observations.afterApi[name];
    check(`after: ${name} rejects failed with one terminal data event and no retry`, row.outcome === "rejected" && row.repeatOutcome === "rejected"
      && row.error && row.repeatError && row.data === null && row.status === "failed" && row.events.length === 1 && row.events[0].status === "failed", row);
  }
  check("after: zero, false and empty containers are ready rather than unavailable", observations.afterApi.phase5al_zero.value === 0
    && observations.afterApi.phase5al_false.value === false && Array.isArray(observations.afterApi.phase5al_empty_array.value)
    && observations.afterApi.phase5al_empty_object.value && ["phase5al_zero", "phase5al_false", "phase5al_empty_array", "phase5al_empty_object"].every((name) => observations.afterApi[name].status === "ready"), observations.afterApi);
  const apiPixels = await mapPixels(api);
  check("after: optional API failures leave the real map pixels available", apiPixels.uniqueColors > 30 && apiPixels.nonblank > 100, apiPixels);
  const scaleBefore = await api.evaluate(() => window.__app.cam.scale);
  await api.keyboard.press("+");
  await api.waitForFunction((scale) => window.__app.cam.scale > scale, scaleBefore);
  await api.locator("#search-input").fill("南京");
  await api.waitForFunction(() => document.querySelectorAll("#search-results .sr-item").length > 0);
  check("after: camera and core city search still work beside optional failures", (await api.locator("#search-results").innerText()).includes("南京")
    && await api.evaluate(() => window.__app.cam.scale > 0), await api.locator("#search-results").innerText());
  await api.keyboard.press("Escape");
  await apiContext.close();

  const searchContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const searchPage = await searchContext.newPage();
  const searchRequests = countDataRequests(searchPage, ["infrastructure", "admin_areas"]);
  watch(searchPage, "after-eager-search", (row) => {
    const pathname = new URL(row.url).pathname;
    return (pathname.endsWith("/data/infrastructure.json") || pathname.endsWith("/data/admin_areas.json"))
      && (row.status === 500 || row.kind === "console");
  });
  await searchPage.route("**/data/infrastructure.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await searchPage.route("**/data/admin_areas.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await ready(searchPage);
  await searchPage.locator("#search-input").fill("南京");
  await searchPage.waitForFunction(() => window.__app.dataStatus.admin_areas === "failed");
  const searchText = await searchPage.locator("#search-results").innerText();
  const searchState = await searchPage.evaluate(() => ({
    infrastructure: window.__app.dataStatus.infrastructure, admin: window.__app.dataStatus.admin_areas,
    infrastructureData: window.__app.data.infrastructure, adminData: window.__app.data.admin_areas,
  }));
  const searchPixels = await mapPixels(searchPage);
  check("after: eager infrastructure and lazy admin-search 500s are failed, scoped and leave real pixels", searchState.infrastructure === "failed"
    && searchState.admin === "failed" && searchState.infrastructureData === null && searchState.adminData === null
    && searchPixels.uniqueColors > 30 && searchPixels.nonblank > 100, { searchState, searchPixels });
  check("after: search failure text is distinct from unavailable and province/city results remain usable", searchText.includes("南京")
    && searchText.includes("admin_areas.json 加载失败") && searchText.includes("省份与城市搜索仍可用") && !searchText.includes("admin_areas.json 不可用"), searchText);
  await searchPage.locator("#search-input").fill("苏州");
  await searchPage.locator("#search-input").fill("南京");
  await searchPage.waitForTimeout(100);
  check("after: eager and search consumers never retry failed shared requests", searchRequests.infrastructure === 1 && searchRequests.admin_areas === 1, searchRequests);
  observations.eagerSearch = { state: searchState, text: searchText, pixels: searchPixels, requests: { ...searchRequests } };
  await searchContext.close();

  const cityContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const city = await cityContext.newPage();
  const cityRequests = countDataRequests(city, ["citizens", "districts", "land_cover"]);
  watch(city, "after-city", (row) => {
    const pathname = new URL(row.url).pathname;
    return (pathname.endsWith("/data/citizens.json") && (row.status === 500 || row.kind === "console"))
      || (pathname.endsWith("/data/districts.json") && (row.status === 404 || row.kind === "console"));
  });
  await city.route("**/data/citizens.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await city.route("**/data/districts.json", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" }));
  await ready(city);
  await openCity(city, NANJING, "resources");
  await waitCityOptional(city);
  const cityState = await city.evaluate(() => ({
    citizens: { status: window.__app.dataStatus.citizens, data: window.__app.data.citizens, state: document.querySelector("[data-citizens]").dataset.optionalState, text: document.querySelector("[data-citizens]").textContent },
    districts: { status: window.__app.dataStatus.districts, data: window.__app.data.districts, state: document.querySelector("[data-districts]").dataset.optionalState, text: document.querySelector("[data-districts]").textContent },
    landcover: document.querySelector("[data-landcover]").dataset.optionalState,
    emptyResources: document.querySelectorAll('[data-sec="resources"] [data-empty]').length,
    resourcesScope: !!document.querySelector('[data-sec="resources"] [data-resource-scope]'),
    resourceSites: document.querySelectorAll('[data-sec="resources"] .cv-site').length,
  }));
  check("after: Nanjing City View simultaneously distinguishes real 500 failed and 404 unavailable", cityState.citizens.status === "failed"
    && cityState.citizens.data === null && cityState.citizens.state === "failed" && cityState.citizens.text.includes("人口普查数据加载失败")
    && !cityState.citizens.text.includes("不可用") && cityState.districts.status === "unavailable" && cityState.districts.data === null
    && cityState.districts.state === "unavailable" && cityState.districts.text.includes("不可用") && !cityState.districts.text.includes("加载失败")
    && cityState.landcover === "ready" && cityState.emptyResources === 0 && cityState.resourcesScope && cityState.resourceSites > 0, cityState);
  const cityPromiseEvidence = await city.evaluate(async () => {
    const app = window.__app, failed = app.loadData("citizens"), missing = app.loadData("districts");
    let rejection = null;
    try { await failed; } catch (error) { rejection = String(error.message || error); }
    return { sameFailed: failed === app.loadData("citizens"), sameMissing: missing === app.loadData("districts"), rejection, missing: await missing };
  });
  check("after: City View observes the same rejected/failed and fulfilled/unavailable cached Promises", cityPromiseEvidence.sameFailed
    && cityPromiseEvidence.sameMissing && cityPromiseEvidence.rejection.includes("HTTP 500") && cityPromiseEvidence.missing === null, cityPromiseEvidence);
  await openCity(city, NANJING, "citizens");
  await settle(city);
  const visibleFaults = await city.evaluate(() => ["citizens", "districts"].every((name) => {
    const r = document.querySelector(`[data-${name}]`).getBoundingClientRect();
    return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
  }));
  check("after: failed and unavailable text are both actually visible and navigable", visibleFaults
    && await city.locator('.cv-tabs [data-tab="citizens"]').isVisible() && await city.locator('.cv-tabs [data-tab="districts"]').isVisible());
  await captureFinal(city, jpegNames[0], {
    scenario: "cityFaults", faultRoutes: ["citizens:500", "districts:404"],
    visibleText: ["citizens.json 请求失败", "districts.json 不可用", "没有可靠的城市行政区成员关系"],
    expectedStatuses: { citizens: "failed", districts: "unavailable", land_cover: "ready" },
  });
  await openCity(city, NINGBO, "districts");
  await openCity(city, NANJING, "citizens");
  await waitCityOptional(city);
  check("after: peer switching and repeated City View entry never refetch terminal faults", Object.values(cityRequests).every((count) => count === 1), cityRequests);
  const cityPixels = await mapPixels(city);
  check("after: City View faults leave real map pixels and the normal land-cover file intact", cityPixels.uniqueColors > 30 && cityPixels.nonblank > 100, cityPixels);
  observations.city = { state: cityState, promises: cityPromiseEvidence, requests: { ...cityRequests }, pixels: cityPixels };
  await cityContext.close();

  const lateContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const late = await lateContext.newPage();
  const lateRequests = countDataRequests(late, ["citizens", "land_cover"]);
  watch(late, "after-late", (row) => {
    const pathname = new URL(row.url).pathname;
    return (pathname.endsWith("/data/citizens.json") && (row.status === 500 || row.kind === "console"))
      || (pathname.endsWith("/data/land_cover.json") && (row.kind === "requestfailed" || row.kind === "console"));
  });
  await late.route("**/data/citizens.json", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 450));
    await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
  });
  await late.route("**/data/land_cover.json", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1400));
    await route.abort("failed");
  });
  await ready(late);
  await openCity(late, NANJING, "resources");
  await late.waitForTimeout(60);
  await openCity(late, NINGBO, "compare");
  await late.waitForFunction(() => window.__app.dataStatus.citizens === "failed");
  const lateSwitch = await late.evaluate(() => ({
    city: window.__app.cityView.city?.id, name: document.querySelector(".cv-name")?.textContent,
    docks: document.querySelectorAll(".cv-dock").length,
    citizens: document.querySelector("[data-citizens]")?.dataset.optionalState,
  }));
  check("after: a late failure cannot resurrect Nanjing or duplicate/repaint a stale City View host", lateSwitch.city === NINGBO
    && lateSwitch.name === "宁波" && lateSwitch.docks === 1 && lateSwitch.citizens === "failed", lateSwitch);
  await late.evaluate(() => window.__app.cityView.close());
  await late.waitForFunction(() => window.__app.mode !== "city");
  await late.waitForFunction(() => window.__app.dataStatus.land_cover === "failed");
  const lateClosed = await late.evaluate(() => ({ mode: window.__app.mode, docks: document.querySelectorAll(".cv-dock").length, status: window.__app.dataStatus.land_cover }));
  check("after: a late network failure after leaving City View repaints no closed host", lateClosed.mode === null && lateClosed.docks === 0 && lateClosed.status === "failed", lateClosed);
  await late.evaluate(async () => { try { await window.__app.loadData("land_cover"); } catch {} });
  check("after: delayed failed files each made exactly one request with no automatic retry", lateRequests.citizens === 1 && lateRequests.land_cover === 1, lateRequests);
  observations.late = { switch: lateSwitch, closed: lateClosed, requests: { ...lateRequests } };
  await lateContext.close();

  const advisorContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const advisor = await advisorContext.newPage();
  const advisorRequests = countDataRequests(advisor, ["land_cover", "disasters"]);
  watch(advisor, "after-advisor", (row) => {
    const pathname = new URL(row.url).pathname;
    return (pathname.endsWith("/data/disasters.json") && (row.kind === "requestfailed" || row.kind === "console"))
      || (pathname.endsWith("/data/land_cover.json") && row.kind === "console")
      || (pathname.endsWith("/js/ext/advisors/index.js") && row.kind === "console" && row.text.includes("SyntaxError"));
  });
  await advisor.route("**/data/land_cover.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{bad-json" }));
  await advisor.route("**/data/disasters.json", (route) => route.abort("failed"));
  await ready(advisor);
  check("after: disaster layer network failure is scoped and observed without an unhandled rejection", await advisor.evaluate(() => window.__app.dataStatus.disasters === "failed"
    && window.__app.data.disasters === null && window.__app.mapArt.earthquakeEvents.length === 0));
  await advisor.locator("#btn-advisors").click();
  await advisor.locator('.adv-tabs [data-adv="land"]').click();
  await advisor.waitForFunction(() => document.querySelector(".adv-body")?.textContent.includes("This advisor could not load"));
  const advisorState = await advisor.evaluate(() => ({
    status: window.__app.dataStatus.land_cover, data: window.__app.data.land_cover,
    text: document.querySelector(".adv-body").textContent,
    mode: window.__app.mode,
  }));
  check("after: malformed land_cover yields a scoped Advisor failure rather than unavailable data", advisorState.status === "failed"
    && advisorState.data === null && advisorState.mode === "advisor" && advisorState.text.includes("could not load")
    && !advisorState.text.includes("land_cover.json 不可用"), advisorState);
  const advisorPixels = await mapPixels(advisor);
  check("after: Land Advisor and disaster failures leave the working map visible", advisorPixels.uniqueColors > 30 && advisorPixels.nonblank > 100, advisorPixels);
  await advisor.waitForFunction(() => window.__app.dataStatus.admin_areas === "ready");
  await settle(advisor);
  await captureFinal(advisor, jpegNames[1], {
    scenario: "advisorMalformed", faultRoutes: ["land_cover:malformed", "disasters:network-abort"],
    visibleText: ["This advisor could not load"], expectedStatuses: { land_cover: "failed", disasters: "failed" },
  });
  await advisor.locator('.adv-tabs [data-adv="economy"]').click();
  await advisor.waitForFunction(() => document.querySelector(".adv-body")?.textContent.includes("14,148,890"));
  check("after: another real Advisor remains usable after the Land failure", !(await advisor.locator(".adv-body").innerText()).includes("could not load")
    && (await advisor.locator(".adv-body").innerText()).includes("14,148,890"));
  await advisor.evaluate(async () => { try { await window.__app.loadData("land_cover"); } catch {} });
  check("after: Advisor and disaster-layer failures issue no extra requests", advisorRequests.land_cover === 1 && advisorRequests.disasters === 1, advisorRequests);
  observations.advisor = { state: advisorState, pixels: advisorPixels, requests: { ...advisorRequests } };
  await advisorContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage();
  const mobileRequests = countDataRequests(mobile, ["citizens", "districts", "land_cover"]);
  watch(mobile, "after-mobile", (row) => new URL(row.url).pathname.endsWith("/data/citizens.json") && (row.kind === "requestfailed" || row.kind === "console"));
  await mobile.route("**/data/citizens.json", (route) => route.abort("failed"));
  await mobile.route("**/data/districts.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await ready(mobile, `${base}/#city=${NANJING}&view=city&section=citizens`);
  await waitCityOptional(mobile);
  const mobileState = await mobile.evaluate(() => ({
    width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    city: window.__app.cityView.city?.id, active: document.querySelector(".cv-tabs .on")?.dataset.tab,
    citizens: document.querySelector("[data-citizens]").textContent, citizenState: document.querySelector("[data-citizens]").dataset.optionalState,
    districts: document.querySelector("[data-districts]").textContent, districtState: document.querySelector("[data-districts]").dataset.optionalState,
    closeVisible: !!document.querySelector(".cv-close")?.getBoundingClientRect().width,
  }));
  check("after: 390×844 touch shows distinct failed/unavailable states without overflow", mobileState.width === 390 && mobileState.height === 844
    && mobileState.scrollWidth <= 390 && mobileState.city === NANJING && mobileState.active === "citizens"
    && mobileState.citizenState === "failed" && mobileState.citizens.includes("人口普查数据加载失败")
    && mobileState.districtState === "unavailable" && mobileState.districts.includes("不可用") && mobileState.closeVisible, mobileState);
  await mobile.locator('.cv-tabs [data-tab="compare"]').tap();
  await mobile.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "compare");
  await mobile.locator('.cv-tabs [data-tab="citizens"]').tap();
  await mobile.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens");
  check("after: mobile tab navigation remains touch-operable beside terminal faults", await mobile.locator('.cv-tabs [data-tab="citizens"]').isVisible()
    && Object.values(mobileRequests).every((count) => count === 1), mobileRequests);
  await captureFinal(mobile, jpegNames[2], {
    scenario: "mobileFaults", faultRoutes: ["citizens:network-abort", "districts:200-null"],
    visibleText: ["citizens.json 请求失败", "districts.json 不可用"], expectedStatuses: { citizens: "failed", districts: "unavailable", land_cover: "ready" },
  });
  await mobile.locator(".cv-close").tap();
  await mobile.waitForFunction(() => window.__app.mode !== "city");
  check("after: mobile failure state still permits leaving City View", await mobile.evaluate(() => window.__app.mode === null));
  observations.mobile = { state: mobileState, requests: { ...mobileRequests } };
  await mobileContext.close();

  observations.afterRequiredCore = {};
  for (const [name, body, status] of [["world", "null", 404], ["cities", "{bad-json", 200]]) {
    const coreContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    const core = await coreContext.newPage();
    watch(core, `after-core-${name}`, (row) => (new URL(row.url).pathname.endsWith(`/data/${name}.json`) && (row.kind === "console" || row.status === status))
      || (row.kind === "console" && new URL(row.url).pathname.endsWith("/js/main.js")));
    await core.route(`**/data/${name}.json`, (route) => route.fulfill({ status, contentType: "application/json", body }));
    await core.goto(base, { waitUntil: "networkidle" });
    await core.waitForFunction(() => document.getElementById("loading")?.classList.contains("error"));
    const row = await core.locator("#loading").evaluate((el) => ({ text: el.textContent, visible: !!el.getBoundingClientRect().width, app: !!window.__app }));
    observations.afterRequiredCore[name] = row;
    check(`after: required ${name} ${status === 404 ? "404" : "bad JSON"} remains an actionable Chinese fatal error`, row.visible && !row.app
      && row.text.includes("无法加载中国地图数据") && row.text.includes("请运行 python -m pipeline all --offline")
      && (status === 404 ? row.text.includes("HTTP 404") : /JSON|Unexpected|expected/i.test(row.text)), row);
    if (name === "world") await captureFinal(core, jpegNames[3], {
      scenario: "coreWorld404", faultRoutes: ["world:404"],
      visibleText: ["无法加载中国地图数据", "HTTP 404", "请运行 python -m pipeline all --offline"], expectedStatuses: {},
    });
    await coreContext.close();
  }
  check("after: no unexpected console error, page error/unhandled rejection or required request failure", consoleErrors.length === 0 && unexpectedFailedRequests.length === 0,
    { consoleErrors, unexpectedFailedRequests, expectedFaultResponses, expectedFaultConsole, expectedRequestFailures });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const probe = await browser.newPage();
  for (let i = 0; i < 50; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  if (BEFORE) {
    await runBefore();
    check("before: no unexpected page errors, console errors or request failures", consoleErrors.length === 0 && unexpectedFailedRequests.length === 0,
      { consoleErrors, unexpectedFailedRequests, expectedFaultResponses, expectedFaultConsole, expectedRequestFailures });
  } else {
    await runAfter();
    check("after: exactly four distinct gated JPEG captures are ready", captures.size === 4 && new Set([...finalFrames].map((frame) => frame.jpegSha256)).size === 4, finalFrames.map((frame) => frame.file));
  }
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
  process.exitCode = 1;
} finally {
  const saved = [];
  if (!BEFORE && !failure) {
    for (const name of jpegNames) {
      const body = captures.get(name);
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length, sha256: sha(body) });
    }
  }
  const report = {
    phase: "Phase 5AL", mode: BEFORE ? "before-unmodified-app.loadData" : "after",
    baseline: BEFORE ? "93c6b2f253902b5d50ab0996e1a12cc1e06080e5" : null,
    browser: browserVersion, base, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    failure, observations, consoleErrors, unexpectedFailedRequests,
    expectedFaultResponses, expectedFaultConsole, expectedRequestFailures,
    appLoadDataOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed: !BEFORE && !failure,
    finalFrames, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, BEFORE ? "phase5al-before-report.json" : "phase5al-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AL ${BEFORE ? "before" : "after"}: ${report.passed}/${report.assertions} assertions passed; browser ${browserVersion}`);
  await browser?.close();
  server.kill("SIGTERM");
}

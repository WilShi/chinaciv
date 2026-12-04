import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5av"));
const IDS = { nanjing: "ne-1159151385", zhengzhou: "ne-1159151375", dongguan: "ne-1159151333", shijiazhuang: "ne-1159149907" };
const KEYS = ["gdp_million_cny", "doctors", "higher_education_students"];
const jpegNames = ["phase5av-desktop-nanjing-districts.jpg", "phase5av-mobile-zhengzhou-null.jpg"];
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const districtsText = await readFile(path.join(ROOT, "web/data/districts.json"), "utf8");
const cities = JSON.parse(citiesText), districts = JSON.parse(districtsText);
const byId = new Map(cities.map((city) => [city.id, city]));
const results = [], observations = {}, finalFrames = [], captures = new Map(), consoleErrors = [], failedRequests = [], expectedFaults = [], pixelEvidence = {};
const requestCounts = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
const districtUrl = (id, at = "4094,2633,2") => `${base}/#city=${id}&view=city&section=districts${at ? `&at=${at}` : ""}`;
const compareUrl = (id) => `${base}/#city=${id}&view=city&section=compare&compare=official&at=4094,2633,2`;

function watch(page, label, expectedStatus = null) {
  requestCounts[label] = 0;
  page.on("request", (request) => { if (new URL(request.url()).pathname.endsWith("/data/districts.json")) requestCounts[label]++; });
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (expectedStatus && /Failed to load resource|404|500/.test(message.text())) expectedFaults.push({ label, kind: "console", text: message.text() });
    else consoleErrors.push({ label, text: message.text() });
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    if (expectedStatus === response.status() && response.url().endsWith("/data/districts.json")) expectedFaults.push({ label, kind: "response", ...row });
    else failedRequests.push(row);
  });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText, url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForFunction(() => window.__app.cityView.city && document.querySelector('[data-districts][data-optional-state]:not([data-optional-state="loading"])'));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && window.__app.cityView.city
    && document.querySelector('[data-districts][data-optional-state]:not([data-optional-state="loading"])'));
  await settle(page);
}
async function observe(page) {
  return page.evaluate(() => {
    const app = window.__app, host = document.querySelector("[data-districts]"), section = document.querySelector('[data-sec="districts"]');
    const values = Object.fromEntries([...host.querySelectorAll("[data-district-indicator]")].map((cell) => [cell.dataset.districtIndicator,
      cell.dataset.value === "" ? null : Number(cell.dataset.value)]));
    const units = Object.fromEntries([...host.querySelectorAll("[data-district-indicator]")].map((cell) => [cell.dataset.districtIndicator, cell.nextElementSibling?.textContent || null]));
    const meta = Object.fromEntries([...host.querySelectorAll(".cv-district-meta > div")].map((row) => [row.querySelector("dt")?.textContent, row.querySelector("dd")?.textContent]));
    return {
      width: innerWidth, height: innerHeight, city: app.cityView.city?.id || null, mode: app.mode,
      active: document.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale }, showResources: app.state.showResources,
      optionalState: host.dataset.optionalState, status: window.__app.dataStatus.districts,
      adcode: host.querySelector("[data-official-city]")?.dataset.officialCity || null,
      empty: host.querySelectorAll("[data-empty]").length, invalid: host.querySelectorAll("[data-invalid-record]").length,
      values, units, meta, text: host.innerText, sectionText: section.innerText,
      nullCells: host.querySelectorAll('[data-district-indicator][data-null="true"]').length,
      table: { headers: host.querySelectorAll('[role="columnheader"], thead th[scope="col"]').length, rows: host.querySelectorAll('tbody th[scope="row"]').length, definitions: host.querySelectorAll("dl dt").length },
      legacy: { badges: host.querySelectorAll(".cv-type").length, cards: host.querySelectorAll(".cv-dc").length, lq: host.querySelectorAll(".cv-lq").length, top: host.querySelectorAll(".cv-top").length },
      plaques: { districts: app.cityView.model?.districts?.length ?? null, placed: app.cityView.model?.placed?.length ?? null, inCity: app.cityView.model?.inCity?.length ?? null },
      resources: document.querySelectorAll("[data-resource-id]").length,
      scrollWidth: document.documentElement.scrollWidth, hostScrollWidth: host.scrollWidth, hostClientWidth: host.clientWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
const brief = (state) => ({ ...state, map: undefined, mapSha256: sha(state.map) });
async function stableFrame(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 4; i++) {
    current = await observe(page); const comparable = JSON.stringify(brief(current));
    stable = comparable === previous ? stable + 1 : 0; previous = comparable;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error("Districts/map frame did not stabilize");
  return current;
}
function expectedValues(id) {
  const row = districts.cities[id];
  return Object.fromEntries(KEYS.map((key) => [key, row?.indicators?.[key] ?? null]));
}
function noLegacy(state) {
  return !/\bBLS\b|\bQCEW\b|×US|美国平均薪酬|diversified|Avg pay|Above norm/i.test(state.sectionText)
    && Object.values(state.legacy).every((count) => count === 0)
    && Object.values(state.plaques).every((count) => count === 0);
}
async function compareCurrent(page) {
  return page.evaluate(() => {
    const row = document.querySelector("[data-current-city]");
    return { id: row?.dataset.currentCity || null, values: Object.fromEntries([...row?.querySelectorAll("[data-compare-field]") || []].map((cell) => [cell.dataset.compareField,
      cell.dataset.value === "" ? null : Number(cell.dataset.value)])) };
  });
}
async function layoutEvidence(page) {
  return page.evaluate(() => {
    const host = document.querySelector("[data-districts]");
    const elements = [...host.querySelectorAll("th,td,dt,dd,code")];
    const cells = elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { tag: element.tagName, left: rect.left, right: rect.right, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth };
    });
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      contained: cells.every((cell) => cell.left >= -1 && cell.right <= innerWidth + 1 && cell.scrollWidth <= cell.clientWidth + 1), cells };
  });
}
async function captureFinal(page, name, scenario) {
  const before = await stableFrame(page);
  const body = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await observe(page);
  if (sha(before.map) !== sha(after.map) || JSON.stringify(brief(before)) !== JSON.stringify(brief(after))
    || body.length <= 10000 || body[0] !== 0xff || body[1] !== 0xd8 || body.at(-2) !== 0xff || body.at(-1) !== 0xd9) {
    throw new Error(`invalid final JPEG or changing frame: ${name}`);
  }
  const { map, ...state } = after;
  const frame = { file: name, scenario, quality: 90, bytes: body.length, jpegSha256: sha(body), width: after.width, height: after.height,
    frameHash: sha(map), uiHash: sha(JSON.stringify(state)), mapDataLength: map.length, state };
  captures.set(name, body); finalFrames.push(frame);
}

try {
  await mkdir(OUT, { recursive: true });
  await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("installed real Chromium is used", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "desktop-samples");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const servedCities = await page.request.get(`${base}/data/cities.json`), servedDistricts = await page.request.get(`${base}/data/districts.json`);
  check("production cities and districts are served byte-identically", servedCities.ok() && servedDistricts.ok()
    && await servedCities.text() === citiesText && await servedDistricts.text() === districtsText,
    { cities: sha(citiesText), districts: sha(districtsText) });

  for (const key of ["nanjing", "zhengzhou", "dongguan"]) {
    const id = IDS[key], row = districts.cities[id] || null;
    await ready(page, districtUrl(id)); const state = await stableFrame(page); observations[key] = { districts: brief(state) };
    check(`${key} Districts has exact production values/null, source, scope and accessible semantics`, state.city === id && state.active === "districts"
      && state.hash.includes("section=districts") && state.optionalState === "ready" && state.status === "ready"
      && (!row || JSON.stringify(state.values) === JSON.stringify(expectedValues(id))) && state.adcode === (row?.adcode || null)
      && (row ? state.table.headers === 3 && state.table.rows === 3 && state.table.definitions === 4
        && state.meta["行政区名称"] === row.name && state.meta["统计口径"] === "行政区（含市辖县）"
        && row.scope === "administrative_city_including_municipal_counties" && state.text.includes("该行政区暂无雇主所在地行业岗位表")
        && state.text.includes("因此不显示行业专业化分类或城区徽章")
        && state.units.gdp_million_cny === "百万 CNY" && state.units.doctors === "人" && state.units.higher_education_students === "名学生"
        && state.text.includes("行政区包括市辖县") && state.text.includes("不是 NE 点人口或都市区指标") && state.text.includes(districts.vintage)
        && state.text.includes("就业企业：暂无数据；重点行业：暂无记录；城区记录：暂无记录") && state.empty === 0
        : state.empty === 1 && state.table.rows === 0 && state.text.includes("暂无已审核的 NBS 25-2 行政区指标连接")), brief(state));
    check(`${key} Districts has no US industry copy, badge, specialization or map plaque`, noLegacy(state)
      && !state.sectionText.includes("就业岗位计数") && state.resources === (key === "nanjing" ? 6 : state.resources), brief(state));
    if (key === "zhengzhou") check("Zhengzhou doctors is visibly null/unavailable and never zero", state.values.doctors === null && state.nullCells === 1
      && state.text.includes("暂无数据") && state.values.gdp_million_cny === 1453200 && state.values.higher_education_students === 1432172, state.values);
    await ready(page, compareUrl(id)); const compare = await compareCurrent(page); observations[key].compare = compare;
    check(`${key} Districts and Compare use identical official values without NE/metro conflation`, compare.id === id
      && (row ? JSON.stringify(compare.values) === JSON.stringify(state.values)
        : Object.keys(state.values).length === 0 && KEYS.every((field) => compare.values[field] === null)), { districts: state.values, compare });
  }
  await context.close();

  const historyContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const history = await historyContext.newPage(); watch(history, "history");
  await ready(history, districtUrl(IDS.nanjing)); const entry = await stableFrame(history);
  await reload(history); let state = await stableFrame(history);
  check("Districts Reload preserves city, section, exact hash, URL camera and real map pixels", state.city === IDS.nanjing && state.active === "districts"
    && state.hash === entry.hash && JSON.stringify(state.camera) === JSON.stringify(entry.camera) && sha(state.map) === sha(entry.map), { before: brief(entry), after: brief(state) });
  pixelEvidence.reload = { before: sha(entry.map), after: sha(state.map) };
  await history.locator('.cv-tabs [data-tab="compare"]').click(); await settle(history); const compareState = await stableFrame(history);
  check("Districts to Compare changes only section state, not real map pixels", compareState.active === "compare" && sha(compareState.map) === sha(entry.map), brief(compareState));
  await history.goBack(); await history.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "districts"); await settle(history);
  state = await stableFrame(history);
  check("Back restores Districts, its deep hash and map", state.active === "districts" && state.hash === entry.hash && sha(state.map) === sha(entry.map), brief(state));
  await history.goForward(); await history.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "compare"); await settle(history);
  check("Forward restores Compare", (await observe(history)).active === "compare");
  await history.goBack(); await history.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "districts"); await settle(history);
  const cameraBeforeKeys = await history.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }));
  await history.locator('.cv-tabs [data-tab="citizens"]').focus(); await history.keyboard.press("ArrowRight"); await settle(history);
  check("keyboard ArrowRight activates Districts with visible focus and no camera/global shortcut side effect", (await observe(history)).active === "districts"
    && await history.evaluate(() => document.activeElement?.dataset.tab === "districts" && document.activeElement.matches(":focus-visible"))
    && JSON.stringify(await history.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }))) === JSON.stringify(cameraBeforeKeys));
  await historyContext.close();

  const delayedContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const delayed = await delayedContext.newPage(); watch(delayed, "delayed");
  await delayed.route("**/data/districts.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 700)); await route.continue(); });
  await delayed.goto(districtUrl(IDS.nanjing), { waitUntil: "domcontentloaded" });
  await delayed.waitForFunction((id) => window.__app?.cityView?.city?.id === id, IDS.nanjing);
  const loading = await delayed.locator("[data-districts]").evaluate((host) => ({ state: host.dataset.optionalState, text: host.innerText }));
  check("delayed production response retains the existing loading lifecycle", loading.state === "loading" && loading.text.includes("加载行政区指标"), loading);
  await delayed.waitForFunction(() => document.querySelector("[data-districts]")?.dataset.optionalState === "ready"); await settle(delayed);
  check("delayed response paints the current city once without stale plaques", (await observe(delayed)).values.gdp_million_cny === 1850100
    && requestCounts.delayed === 1 && noLegacy(await observe(delayed)), { requests: requestCounts.delayed, state: brief(await observe(delayed)) });
  await delayedContext.close();

  for (const status of [404, 500]) {
    const faultContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
    const fault = await faultContext.newPage(); watch(fault, `fault-${status}`, status);
    await fault.route("**/data/districts.json", (route) => route.fulfill({ status, contentType: "application/json", body: "null" }));
    await ready(fault, districtUrl(IDS.nanjing)); state = await observe(fault);
    check(`real districts ${status} keeps its distinct optional state and never becomes zero/empty`, state.optionalState === (status === 404 ? "unavailable" : "failed")
      && state.status === (status === 404 ? "unavailable" : "failed") && state.empty === 0
      && await fault.locator(status === 404 ? "[data-district-unavailable]" : "[data-optional-error]").count() === 1
      && Object.keys(state.values).length === 0 && Object.values(state.plaques).every((count) => count === 0)
      && requestCounts[`fault-${status}`] === 1, { state: brief(state), requests: requestCounts[`fault-${status}`] });
    await faultContext.close();
  }

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile-production");
  for (const key of ["zhengzhou", "shijiazhuang"]) {
    await ready(mobile, districtUrl(IDS[key], "")); const layout = await layoutEvidence(mobile); state = await stableFrame(mobile);
    (observations[key] ||= {}).mobile = brief(state);
    check(`${key} 390x844 production Districts wraps Chinese/English content without page or cell overflow`, layout.width === 390 && layout.height === 844
      && layout.contained && layout.scrollWidth <= 390 && state.hostScrollWidth <= state.hostClientWidth + 1 && state.active === "districts"
      && noLegacy(state), { layout, state: brief(state) });
  }
  await mobileContext.close();

  const longContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const longPage = await longContext.newPage(); watch(longPage, "mobile-long-fixture");
  const longData = JSON.parse(districtsText), longName = "南京超长行政区名称".repeat(8) + "Nanjing-extra-long-administrative-name-".repeat(5);
  longData.cities[IDS.nanjing].name = longName; longData.cities[IDS.nanjing].pending_reason = `${longData.cities[IDS.nanjing].pending_reason}${"长英文pending-reason-".repeat(12)}`;
  await longPage.route("**/data/districts.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(longData) }));
  await ready(longPage, districtUrl(IDS.nanjing, "")); const longLayout = await layoutEvidence(longPage); const longState = await observe(longPage);
  check("labelled long Chinese/English fixture remains contained at 390x844 without altering production files", longLayout.contained && longLayout.scrollWidth <= 390
    && longState.meta["行政区名称"] === longName && longState.text.includes("该行政区暂无雇主所在地行业岗位表")
    && longState.text.includes("长英文pending-reason-") && noLegacy(longState),
    { name: longName, layout: longLayout, productionSha256: sha(districtsText) });
  await longContext.close();

  const finalDesktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalDesktop = await finalDesktopContext.newPage(); watch(finalDesktop, "final-desktop");
  await ready(finalDesktop, districtUrl(IDS.nanjing)); const finalDesktopState = await stableFrame(finalDesktop);
  const finalMobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalMobile = await finalMobileContext.newPage(); watch(finalMobile, "final-mobile");
  await ready(finalMobile, districtUrl(IDS.zhengzhou, "")); const finalMobileState = await stableFrame(finalMobile);
  check("final desktop/mobile evidence frames are exact production Nanjing and Zhengzhou with distinct real maps/UI", finalDesktopState.city === IDS.nanjing
    && JSON.stringify(finalDesktopState.values) === JSON.stringify(expectedValues(IDS.nanjing)) && finalMobileState.city === IDS.zhengzhou
    && JSON.stringify(finalMobileState.values) === JSON.stringify(expectedValues(IDS.zhengzhou)) && finalMobileState.nullCells === 1
    && finalDesktopState.map.length > 10000 && finalMobileState.map.length > 10000 && sha(finalDesktopState.map) !== sha(finalMobileState.map)
    && finalDesktopState.scrollWidth <= 1440 && finalMobileState.scrollWidth <= 390 && noLegacy(finalDesktopState) && noLegacy(finalMobileState),
    { desktop: brief(finalDesktopState), mobile: brief(finalMobileState) });
  check("all normal and labelled fixture contexts have zero unexpected console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0,
    { consoleErrors, failedRequests, expectedFaults });
  check("only the labelled real 404 and 500 responses occurred, each requested once", expectedFaults.filter((row) => row.kind === "response").length === 2
    && expectedFaults.some((row) => row.status === 404) && expectedFaults.some((row) => row.status === 500)
    && requestCounts["fault-404"] === 1 && requestCounts["fault-500"] === 1, { expectedFaults, requestCounts });

  await captureFinal(finalDesktop, jpegNames[0], "desktopNanjingDistricts");
  await captureFinal(finalMobile, jpegNames[1], "mobileZhengzhouDoctorsNull");
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
  await finalDesktopContext.close(); await finalMobileContext.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AV", mode: "after", baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e", processId: process.pid,
    browser: browser?.version() || null, productionSha256: { cities: sha(citiesText), districts: sha(districtsText) }, stableIds: IDS,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, observations, pixelEvidence, finalFrames, jpeg, consoleErrors, failedRequests, expectedFaults, requestCounts,
    productionFilesOverridden: false, fixtures: "delayed response, labelled districts-only 404/500 and long-name response fixtures; production files and final evidence responses unchanged",
    screenshotsTakenBeforeAllAssertions: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5av-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AV Chromium: ${report.passed}/${report.assertions} assertions; ${jpeg.length} JPEG written; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

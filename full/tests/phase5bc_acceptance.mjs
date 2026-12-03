import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { censusPercent } from "../web/js/ext/cityView/citizenCensus.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5bc"));
const IDS = { nanjing: "ne-1159151385", ningbo: "ne-1159149925", shanghai: "ne-1159151605" };
const SECTIONS = ["citizens", "districts", "landcover", "economy", "workforce", "resources", "compare"];
const GROUPS = ["age", "education", "migration"];
const jpegNames = ["phase5bc-desktop-nanjing-citizens.jpg", "phase5bc-mobile-shanghai-null.jpg"];
const citizensText = await readFile(path.join(ROOT, "web/data/citizens.json"), "utf8");
const citizens = JSON.parse(citizensText);
const results = [], observations = {}, finalFrames = [], captures = new Map(), consoleErrors = [], failedRequests = [], expectedFaults = [];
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
const url = (id, section = "citizens", at = "4094,2633,2") => `${base}/#city=${id}&view=city&section=${section}${at ? `&at=${at}` : ""}`;
function watch(page, label, expectedStatus = null) {
  requestCounts[label] = 0;
  page.on("request", (request) => { if (new URL(request.url()).pathname.endsWith("/data/citizens.json")) requestCounts[label]++; });
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const row = { label, text: message.text() };
    if (expectedStatus && /Failed to load resource|404|500/.test(message.text())) expectedFaults.push({ kind: "console", ...row });
    else consoleErrors.push(row);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    if (expectedStatus === response.status() && response.url().endsWith("/data/citizens.json")) expectedFaults.push({ kind: "response", ...row });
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
async function ready(page, target) {
  await page.goto(target, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.waitForFunction(() => window.__app?.cityView?.city && document.querySelector('[data-citizens][data-optional-state]:not([data-optional-state="loading"])'));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.cityView?.city && document.querySelector('[data-citizens][data-optional-state]:not([data-optional-state="loading"])'));
  await settle(page);
}
async function observe(page) {
  return page.evaluate(() => {
    const app = window.__app, host = document.querySelector("[data-citizens]"), dock = document.querySelector(".cv-dock");
    const groups = [...host.querySelectorAll("[data-census-group]")].map((group) => ({
      key: group.dataset.censusGroup, status: group.dataset.tableStatus, open: group.open ?? null,
      total: group.querySelector("[data-census-total]") ? Number(group.querySelector("[data-census-total]").dataset.censusTotal) : null,
      nationalTotal: group.querySelector("[data-census-total]") ? Number(group.querySelector("[data-census-total]").dataset.nationalTotal) : null,
      readout: group.querySelector("[data-census-readout]")?.textContent || null,
      activeKey: group.querySelector("[data-census-readout]")?.dataset.activeKey || null,
      live: group.querySelector("[data-census-readout]")?.getAttribute("aria-live") || null,
      categories: [...group.querySelectorAll("[data-citizen-key]")].map((row) => ({
        key: row.dataset.citizenKey, count: Number(row.dataset.count), share: Number(row.dataset.share),
        nationalCount: Number(row.dataset.nationalCount), nationalShare: Number(row.dataset.nationalShare), null: row.dataset.null,
        label: row.querySelector("th button > span")?.textContent, text: row.textContent,
        pressed: row.querySelector("button")?.getAttribute("aria-pressed"),
        describedBy: row.querySelector("button")?.getAttribute("aria-describedby"),
      })),
    }));
    const focus = document.activeElement;
    return {
      width: innerWidth, height: innerHeight, city: app.cityView.city?.id || null, mode: app.mode,
      province: host.querySelector("[data-citizen-province]")?.dataset.citizenProvince || null,
      active: document.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      tabs: [...document.querySelectorAll(".cv-tabs [data-tab]")].map((tab) => tab.dataset.tab),
      optionalState: host.dataset.optionalState, dataStatus: app.dataStatus.citizens,
      text: host.textContent, groups, tables: host.querySelectorAll("table.cv-census-table").length,
      captions: host.querySelectorAll("table.cv-census-table caption").length,
      columnHeaders: host.querySelectorAll('table.cv-census-table th[scope="col"]').length,
      rowHeaders: host.querySelectorAll('table.cv-census-table th[scope="row"]').length,
      nulls: host.querySelectorAll("[data-official-null]").length, invalid: host.querySelectorAll("[data-invalid-record]").length,
      images: host.querySelectorAll("img,script").length,
      focus: { tag: focus?.tagName, key: focus?.dataset?.censusKey || null, tab: focus?.dataset?.tab || null, className: focus?.className || null, visible: focus?.matches?.(":focus-visible") || false },
      scrollWidth: document.documentElement.scrollWidth, hostWidth: host.clientWidth, hostScrollWidth: host.scrollWidth,
      dock: dock ? { scrollWidth: dock.scrollWidth, clientWidth: dock.clientWidth, scrollTop: dock.scrollTop } : null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
const brief = (state) => ({ ...state, map: undefined, mapSha256: sha(state.map) });
const group = (state, key) => state.groups.find((row) => row.key === key);
async function stableFrame(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 4; i++) {
    current = await observe(page); const comparable = JSON.stringify(brief(current));
    stable = comparable === previous ? stable + 1 : 0; previous = comparable;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error("Citizens/map frame did not stabilize");
  return current;
}
function productionPass(state, id, provinceId) {
  if (state.city !== id || state.province !== provinceId || state.optionalState !== "ready" || state.dataStatus !== "ready") return false;
  return GROUPS.every((key) => {
    const actual = group(state, key), source = citizens.provinces[provinceId][key], national = citizens.national[key];
    if (!source) return actual?.status === "null" && actual.categories.length === 0;
    return actual?.status === "ready" && actual.total === source.total && actual.nationalTotal === national.total
      && actual.categories.length === citizens.groups[key].length && actual.categories.every((item, index) => {
        const definition = citizens.groups[key][index];
        return item.key === definition.key && item.label === definition.label && item.count === source.counts[item.key]
          && item.share === source.counts[item.key] / source.total && item.nationalCount === national.counts[item.key]
          && item.nationalShare === national.counts[item.key] / national.total && item.null === "false"
          && item.text.includes(item.count.toLocaleString("zh-CN")) && item.text.includes(censusPercent(item.share))
          && item.text.includes(item.nationalCount.toLocaleString("zh-CN")) && item.text.includes(censusPercent(item.nationalShare));
      });
  });
}
async function captureFinal(page, name, scenario) {
  const before = await stableFrame(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await observe(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  if (!first.equals(second) || sha(before.map) !== sha(after.map) || JSON.stringify(brief(before)) !== JSON.stringify(brief(after))
    || first.length <= 10000 || first[0] !== 0xff || first[1] !== 0xd8 || first.at(-2) !== 0xff || first.at(-1) !== 0xd9) throw new Error(`invalid final JPEG: ${name}`);
  const { map, ...state } = after;
  const frame = { file: name, scenario, quality: 90, bytes: first.length, jpegSha256: sha(first), width: after.width, height: after.height,
    frameHash: sha(map), uiHash: sha(JSON.stringify(state)), mapDataLength: map.length, state };
  captures.set(name, first); finalFrames.push(frame);
}
async function tap(page, selector) {
  const point = await page.locator(selector).evaluate((element) => {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    const rect = element.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.touchscreen.tap(point.x, point.y); await settle(page);
}

try {
  await mkdir(OUT, { recursive: true });
  await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("installed real Chromium is used", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/citizens.json`);
  check("production citizens is served byte-identically", served.ok() && await served.text() === citizensText, sha(citizensText));
  await ready(page, url(IDS.nanjing)); let state = await stableFrame(page); observations.nanjing = { desktop: brief(state) };
  check("Nanjing renders all 14 exact provincial/national category pairs and totals from province_id", productionPass(state, IDS.nanjing, "320000")
    && state.groups.map((row) => row.categories.length).join(",") === "3,9,2" && state.tables === 3 && state.captions === 3
    && state.columnHeaders === 15 && state.rowHeaders === 14, brief(state));
  check("native disclosures keep Age open and long Education/Migration tables collapsed until requested", group(state, "age").open === true
    && group(state, "education").open === false && group(state, "migration").open === false
    && await page.locator(".cv-census-group > summary").count() === 3, state.groups.map((row) => ({ key: row.key, open: row.open })));
  check("Citizens keeps seven sections, deep link, table names, exact scope and null boundaries", state.tabs.join(",") === SECTIONS.join(",")
    && state.active === "citizens" && state.hash.includes("section=citizens") && state.text.includes("江苏省 · 2020 普查省级背景")
    && state.text.includes("这不是 南京 城市或都市区观测") && state.text.includes("province_id") && state.text.includes("cities={}、counties={}")
    && state.text.includes("年龄 · 全数表 1-5") && state.text.includes("受教育程度 · 3 岁及以上 · 全数表 1-6")
    && state.text.includes("大专及以上（含专科，不是学士学位比例）：15,816,765 人")
    && state.text.includes("户口登记地 · 全数表 7-1") && state.text.includes("不等于出生地或外国出生")
    && state.text.includes("行业/职业长表与通勤") && state.text.includes("不生成职业、通勤或城市排名"), state.text);
  check("every category is a native keyboard button with a live exact read-out association", state.groups.every((item) => item.live === "polite"
    && item.categories.every((category) => category.pressed === "false" && category.describedBy === `cv-census-readout-${item.key}`)), state.groups);

  await page.locator('.cv-tabs [data-tab="compare"]').focus(); await page.keyboard.press("Tab");
  check("the first Tab reaches the native Age disclosure summary", await page.evaluate(() => document.activeElement === document.querySelector('[data-census-group="age"] > summary')));
  await page.keyboard.press("Tab"); state = await observe(page);
  check("real Tab reaches the first age category and focus produces exact provincial/national text", state.focus.key === "age_0_14" && state.focus.visible
    && group(state, "age").activeKey === "age_0_14" && group(state, "age").readout.includes("0–14 岁：江苏省 12,891,948 人，占 15.2121%")
    && group(state, "age").readout.includes("全国同表 253,383,938 人，占 17.9733%"), { focus: state.focus, age: group(state, "age") });
  await page.keyboard.press("Enter");
  check("Enter pins the focused age category without changing city or section", group(await observe(page), "age").categories[0].pressed === "true"
    && (await observe(page)).city === IDS.nanjing && (await observe(page)).active === "citizens");
  await page.keyboard.press("Tab"); state = await observe(page);
  check("Tab advances to the next age category and replaces the focus read-out", state.focus.key === "age_15_59"
    && group(state, "age").activeKey === "age_15_59" && group(state, "age").readout.includes("53,350,723 人"), group(state, "age"));
  await page.keyboard.press("Space"); state = await observe(page);
  check("Space pins the new category and clears the previous pressed state", state.focus.key === "age_15_59"
    && group(state, "age").categories[0].pressed === "false" && group(state, "age").categories[1].pressed === "true", group(state, "age"));
  await page.locator(".cv-name").focus(); state = await observe(page);
  check("leaving category focus restores the pinned exact read-out", group(state, "age").activeKey === "age_15_59"
    && group(state, "age").readout.includes("53,350,723 人"), group(state, "age"));
  await page.locator('[data-census-group="education"] > summary').click();
  await page.locator('[data-census-key="education_college"]').click(); state = await observe(page);
  check("education click reviews the real college category including 专科 and exact national count", group(state, "education").open === true
    && group(state, "education").activeKey === "education_college"
    && group(state, "education").readout.includes("大学专科：江苏省 8,187,482 人") && group(state, "education").readout.includes("全国同表 112,303,002 人")
    && state.text.includes("含专科，不是学士学位比例"), group(state, "education"));
  await page.locator('[data-census-group="migration"] > summary').focus(); await page.keyboard.press("Enter");
  await page.locator('[data-census-key="outside_province"]').focus(); await page.keyboard.press("Enter"); state = await observe(page);
  check("migration summary/category Enter reviews 户口登记地 without converting it to birthplace", group(state, "migration").open === true
    && group(state, "migration").activeKey === "outside_province"
    && group(state, "migration").readout.includes("登记地在省外：江苏省 10,308,610 人") && group(state, "migration").readout.includes("全国同表 124,837,153 人")
    && state.text.includes("不等于出生地或外国出生"), group(state, "migration"));
  await reload(page); const reloaded = await stableFrame(page);
  check("Reload restores city, Citizens deep link, map and heading focus", reloaded.city === IDS.nanjing && reloaded.active === "citizens"
    && reloaded.hash === state.hash && sha(reloaded.map) === sha(state.map) && reloaded.focus.className === "cv-name", { before: brief(state), after: brief(reloaded) });
  await page.locator('.cv-tabs [data-tab="compare"]').click(); await settle(page);
  await page.goBack(); await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens"); await settle(page);
  check("Back restores Citizens and its exact production rows", productionPass(await observe(page), IDS.nanjing, "320000"));
  await page.goForward(); await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "compare"); await settle(page);
  check("Forward restores Compare without duplicating the citizens request", (await observe(page)).active === "compare" && requestCounts.desktop === 2, requestCounts.desktop);
  await context.close();

  const peerContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const peer = await peerContext.newPage(); watch(peer, "peer");
  await peer.route("**/data/citizens.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 800)); await route.continue(); });
  await peer.goto(url(IDS.nanjing), { waitUntil: "domcontentloaded" });
  await peer.waitForFunction((id) => window.__app?.cityView?.city?.id === id, IDS.nanjing);
  const loading = await peer.locator("[data-citizens]").evaluate((host) => ({ state: host.dataset.optionalState, text: host.innerText }));
  check("delayed citizens response preserves the existing loading lifecycle", loading.state === "loading" && loading.text.includes("加载省级普查背景"), loading);
  await peer.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "citizens" }), IDS.ningbo);
  await peer.waitForFunction(() => document.querySelector("[data-citizens]")?.dataset.optionalState === "ready"); await settle(peer);
  state = await stableFrame(peer); observations.ningbo = { staleDelay: brief(state) };
  check("Nanjing to Ningbo stale-response guard paints only Zhejiang and reuses one Promise/request", productionPass(state, IDS.ningbo, "330000")
    && state.text.includes("浙江省 · 2020 普查省级背景") && !state.text.includes("江苏省 · 2020 普查省级背景")
    && group(state, "age").categories[0].count === 8681781 && requestCounts.peer === 1
    && await peer.evaluate(() => window.__app.loadData("citizens") === window.__app.loadData("citizens")), { state: brief(state), requests: requestCounts.peer });
  await peerContext.close();

  const nullContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const nullPage = await nullContext.newPage(); watch(nullPage, "null");
  await ready(nullPage, url(IDS.shanghai)); state = await stableFrame(nullPage); observations.shanghai = { desktop: brief(state) };
  check("real Shanghai age null stays null while 11 education/migration categories remain exact", productionPass(state, IDS.shanghai, "310000")
    && state.nulls === 1 && state.tables === 2 && group(state, "age").categories.length === 0
    && group(state, "education").categories.length === 9 && group(state, "migration").categories.length === 2
    && state.text.includes("该省此表为 null / 不可用") && !group(state, "age").readout, { nulls: state.nulls, groups: state.groups });
  await nullContext.close();

  for (const status of [404, 500]) {
    const faultContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
    const fault = await faultContext.newPage(); watch(fault, `fault-${status}`, status);
    await fault.route("**/data/citizens.json", (route) => route.fulfill({ status, contentType: "application/json", body: "null" }));
    await ready(fault, url(IDS.nanjing)); state = await observe(fault);
    check(`real citizens ${status} keeps distinct optional lifecycle and never becomes zero`, state.optionalState === (status === 404 ? "unavailable" : "failed")
      && state.dataStatus === state.optionalState && state.tables === 0 && state.groups.length === 0 && requestCounts[`fault-${status}`] === 1
      && state.text.includes(status === 404 ? "不可用；不把缺失当成零" : "请求失败；不重试、不把失败当成零"), { state: brief(state), requests: requestCounts });
    await faultContext.close();
  }

  const invalidContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const invalidPage = await invalidContext.newPage(); watch(invalidPage, "invalid");
  const invalidData = structuredClone(citizens); invalidData.provinces["320000"].age.total++;
  await invalidPage.route("**/data/citizens.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(invalidData) }));
  await ready(invalidPage, url(IDS.nanjing)); state = await observe(invalidPage);
  check("labelled inconsistent response fails closed in the real DOM", state.invalid === 1 && state.tables === 0 && state.groups.length === 0
    && state.text.includes("计数、份额或合计不一致") && state.text.includes("三组均不显示"), state.text);
  await invalidContext.close();

  const fixtureContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const fixture = await fixtureContext.newPage(); watch(fixture, "fixture-zero-tiny-xss");
  const fixtureData = structuredClone(citizens), fixtureAge = fixtureData.provinces["320000"].age, fixtureMigration = fixtureData.provinces["320000"].migration;
  fixtureAge.counts.age_15_59 += fixtureAge.counts.age_0_14 - 1; fixtureAge.counts.age_0_14 = 1;
  fixtureAge.shares.age_15_59 = fixtureAge.counts.age_15_59 / fixtureAge.total; fixtureAge.shares.age_0_14 = 1 / fixtureAge.total;
  fixtureMigration.counts.outside_province = fixtureMigration.total; fixtureMigration.counts.within_province = 0;
  fixtureMigration.shares.outside_province = 1; fixtureMigration.shares.within_province = 0;
  const attack = `<img src=x onerror=alert(1)>`; fixtureData.provinces["320000"].name = attack; fixtureData.groups.age[0].label = attack;
  await fixture.route("**/data/citizens.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixtureData) }));
  await ready(fixture, url(IDS.nanjing, "citizens", "")); state = await observe(fixture); observations.fixture = brief(state);
  check("real mobile DOM distinguishes zero, tiny nonzero and escaped labels without production file changes", state.images === 0
    && group(state, "migration").categories[0].count === 0 && group(state, "migration").categories[0].null === "false"
    && group(state, "migration").categories[0].text.includes("0 人") && group(state, "migration").categories[0].text.includes("0.00%")
    && group(state, "age").categories[0].count === 1 && Number(group(state, "age").categories[0].text.match(/([0-9.]+)%/)?.[1]) > 0
    && state.text.includes("<img src=x onerror=alert(1)>") && state.scrollWidth <= 390, brief(state));
  await fixtureContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, url(IDS.nanjing, "citizens", ""));
  await tap(mobile, '[data-census-key="age_60_plus"]'); state = await stableFrame(mobile); observations.nanjing.mobile = brief(state);
  check("real 390x844 touch pins an age category with exact read-out and no horizontal overflow", state.width === 390 && state.height === 844
    && group(state, "age").activeKey === "age_60_plus" && group(state, "age").categories[2].pressed === "true"
    && group(state, "age").readout.includes("18,505,345 人") && state.scrollWidth <= 390 && state.hostScrollWidth <= state.hostWidth + 1
    && state.dock.scrollWidth <= state.dock.clientWidth + 1, brief(state));
  await tap(mobile, '[data-census-group="education"] > summary'); await tap(mobile, '[data-census-group="migration"] > summary');
  const targets = await mobile.locator(".cv-census-category").evaluateAll((buttons) => buttons.map((button) => {
    const rect = button.getBoundingClientRect(); return { key: button.dataset.censusKey, width: rect.width, height: rect.height };
  }));
  check("all mobile category targets are at least 44 CSS px high and contained", targets.length === 14
    && targets.every((target) => target.height >= 44 && target.width > 0 && target.width <= 390), targets);
  await mobileContext.close();

  const restoreContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const restore = await restoreContext.newPage(); watch(restore, "restore");
  await restore.goto(base, { waitUntil: "networkidle" });
  await restore.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await restore.evaluate((id) => window.__app.selectCity(id, { fly: false }), IDS.nanjing); await settle(restore);
  const beforeOpen = await restore.evaluate(() => document.getElementById("map").toDataURL("image/png"));
  await restore.locator(".cv-open").click();
  await restore.waitForFunction(() => document.querySelector('[data-citizens][data-optional-state="ready"]')); await settle(restore);
  const openMap = await restore.evaluate(() => document.getElementById("map").toDataURL("image/png"));
  await restore.locator(".cv-close").click();
  await restore.waitForFunction(() => window.__app.mode !== "city"); await settle(restore);
  const afterClose = await restore.evaluate(() => ({ map: document.getElementById("map").toDataURL("image/png"), focus: document.activeElement?.className }));
  check("quick-panel close restores the pre-entry map pixels and Open-button focus", sha(openMap) !== sha(beforeOpen)
    && afterClose.map === beforeOpen && afterClose.focus.includes("cv-open"), { before: sha(beforeOpen), open: sha(openMap), after: sha(afterClose.map), focus: afterClose.focus });
  await restoreContext.close();

  const finalDesktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalDesktop = await finalDesktopContext.newPage(); watch(finalDesktop, "final-desktop");
  await ready(finalDesktop, url(IDS.nanjing)); await finalDesktop.locator('[data-census-group="education"] > summary').click();
  await finalDesktop.locator('[data-census-key="education_college"]').click();
  const finalDesktopState = await stableFrame(finalDesktop);
  const finalMobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalMobile = await finalMobileContext.newPage(); watch(finalMobile, "final-mobile");
  await ready(finalMobile, url(IDS.shanghai, "citizens", "")); await tap(finalMobile, '[data-census-group="education"] > summary');
  await tap(finalMobile, '[data-census-key="education_doctorate"]');
  const finalMobileState = await stableFrame(finalMobile);
  check("final evidence frames are exact production Nanjing and Shanghai null with distinct real maps/UI", productionPass(finalDesktopState, IDS.nanjing, "320000")
    && productionPass(finalMobileState, IDS.shanghai, "310000") && finalMobileState.nulls === 1
    && group(finalDesktopState, "education").activeKey === "education_college" && group(finalMobileState, "education").activeKey === "education_doctorate"
    && finalDesktopState.map.length > 10000 && finalMobileState.map.length > 10000 && sha(finalDesktopState.map) !== sha(finalMobileState.map)
    && finalDesktopState.scrollWidth <= 1440 && finalMobileState.scrollWidth <= 390, { desktop: brief(finalDesktopState), mobile: brief(finalMobileState) });
  check("all normal, production-null and labelled fixture contexts have zero unexpected console/request failures", consoleErrors.length === 0 && failedRequests.length === 0,
    { consoleErrors, failedRequests, expectedFaults });
  check("only the labelled real 404 and 500 occurred and every document requested citizens once", expectedFaults.filter((row) => row.kind === "response").length === 2
    && expectedFaults.some((row) => row.status === 404) && expectedFaults.some((row) => row.status === 500)
    && Object.entries(requestCounts).every(([label, count]) => count === (label === "desktop" ? 2 : 1)), requestCounts);

  await captureFinal(finalDesktop, jpegNames[0], "desktopNanjingEducationReview");
  await captureFinal(finalMobile, jpegNames[1], "mobileShanghaiNullAndDoctorateReview");
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
  await finalDesktopContext.close(); await finalMobileContext.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5BC", mode: "after", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2", processId: process.pid,
    browser: browser?.version() || null, productionSha256: { citizens: sha(citizensText) }, stableIds: IDS,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, observations, finalFrames, jpeg, consoleErrors, failedRequests, expectedFaults, requestCounts,
    productionFilesOverridden: false,
    fixtures: "delayed production response, labelled citizens-only 404/500, invalid totals, and zero/tiny/XSS response fixture; final evidence uses unmodified production responses",
    screenshotsTakenBeforeAllAssertions: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5bc-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BC Chromium: ${report.passed}/${report.assertions} assertions; ${jpeg.length} JPEG written; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

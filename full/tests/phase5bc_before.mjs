import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5bc"));
const IDS = { nanjing: "ne-1159151385", shanghai: "ne-1159151605" };
const citizensText = await readFile(path.join(ROOT, "web/data/citizens.json"), "utf8");
const citizens = JSON.parse(citizensText);
const results = [], observations = {}, consoleErrors = [], failedRequests = [], expectedFaults = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser = null, failure = null;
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
const url = (id, section = "citizens") => `${base}/#city=${id}&view=city&section=${section}&at=4094,2633,2`;
function watch(page, label, fault = false) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const row = { label, text: message.text() };
    (fault ? expectedFaults : consoleErrors).push(row);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const row = { label, status: response.status(), url: response.url() };
    (fault && response.status() === 500 && response.url().endsWith("/data/citizens.json") ? expectedFaults : failedRequests).push(row);
  });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText, url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, target) {
  await page.goto(target, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.cityView?.city && document.querySelector('[data-citizens][data-optional-state]:not([data-optional-state="loading"])'));
  await settle(page);
}
async function observe(page) {
  return page.evaluate(() => {
    const host = document.querySelector("[data-citizens]"), dock = document.querySelector(".cv-dock");
    return {
      city: window.__app.cityView.city?.id || null, province: host.querySelector("[data-citizen-province]")?.dataset.citizenProvince || null,
      active: document.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      tabs: [...document.querySelectorAll(".cv-tabs [data-tab]")].map((tab) => tab.dataset.tab),
      state: host.dataset.optionalState, text: host.innerText,
      rows: [...host.querySelectorAll(".cv-share-row")].map((row) => ({
        key: row.dataset.citizenKey, tag: row.tagName, tabindex: row.getAttribute("tabindex"), role: row.getAttribute("role"),
        count: row.dataset.count === "" ? null : Number(row.dataset.count), text: row.innerText,
      })),
      nulls: host.querySelectorAll("[data-official-null]").length,
      focus: { tag: document.activeElement?.tagName, className: document.activeElement?.className, text: document.activeElement?.textContent },
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      hostWidth: host.clientWidth, hostScrollWidth: host.scrollWidth, dockScrollTop: dock.scrollTop,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
const brief = (state) => ({ ...state, map: undefined, mapSha256: sha(state.map) });

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("before uses installed real Chromium", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/citizens.json`);
  check("before serves byte-identical production citizens", served.ok() && await served.text() === citizensText, sha(citizensText));
  await ready(page, url(IDS.nanjing));
  let state = await observe(page); observations.nanjing = { desktop: brief(state) };
  const jiangsu = citizens.provinces["320000"], national = citizens.national;
  const expectedRows = ["age", "education", "migration"].flatMap((group) => citizens.groups[group].map(({ key, label }) => ({
    key, count: jiangsu[group].counts[key], share: jiangsu[group].shares[key], nationalShare: national[group].shares[key], label,
  })));
  check("before Nanjing records exact three-table counts/shares/national shares and table totals", state.city === IDS.nanjing
    && state.province === "320000" && state.state === "ready" && state.rows.length === 14 && state.nulls === 0
    && state.rows.every((row, index) => row.key === expectedRows[index].key && row.count === expectedRows[index].count
      && row.text.includes(expectedRows[index].label) && row.text.includes(`${(expectedRows[index].share * 100).toFixed(2)}%`)
      && row.text.includes(`全国 ${(expectedRows[index].nationalShare * 100).toFixed(2)}%`))
    && ["84,748,016 人", "82,756,266 人", "29,979,948 人"].every((total) => state.text.includes(total)), { rows: state.rows, expectedRows });
  check("before preserves province-only scope, table names and honest null boundaries", state.text.includes("江苏省 · 2020 普查省级背景")
    && state.text.includes("这不是 南京 城市或都市区观测") && state.text.includes("cities={}")
    && state.text.includes("年龄 · 全数表 1-5") && state.text.includes("受教育程度 · 3 岁及以上 · 全数表 1-6")
    && state.text.includes("大学专科") && state.text.includes("含专科，不是学士学位比例")
    && state.text.includes("户口登记地 · 全数表 7-1") && state.text.includes("不等于出生地或外国出生")
    && state.text.includes("行业/职业长表与通勤没有通过本次核验，保持 null"), state.text);
  check("before category rows are static and have no keyboard or touch category read-out", state.rows.every((row) => row.tag === "DIV" && row.tabindex === null && row.role === null)
    && !/Tab|方向键|Enter|空格|触控|焦点|审查/.test(state.text), state.rows.map((row) => ({ key: row.key, tag: row.tag, tabindex: row.tabindex, role: row.role })));
  check("before keeps seven sections and the Citizens deep link", state.tabs.join(",") === "citizens,districts,landcover,economy,workforce,resources,compare"
    && state.active === "citizens" && state.hash.includes("section=citizens"), state);
  const entryHash = state.hash, entryMap = sha(state.map);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector('[data-citizens][data-optional-state="ready"]'));
  await settle(page); state = await observe(page);
  check("before Reload restores city/section/hash/map and heading focus", state.city === IDS.nanjing && state.active === "citizens"
    && state.hash === entryHash && sha(state.map) === entryMap && state.focus.className === "cv-name", state.focus);
  await page.locator('.cv-tabs [data-tab="landcover"]').click(); await settle(page);
  await page.goBack(); await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens"); await settle(page);
  check("before Back restores Citizens", (await observe(page)).hash === entryHash);
  await page.goForward(); await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "landcover"); await settle(page);
  check("before Forward restores Landcover", (await observe(page)).active === "landcover");
  await context.close();

  const nullContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const nullPage = await nullContext.newPage(); watch(nullPage, "null");
  await ready(nullPage, url(IDS.shanghai)); state = await observe(nullPage); observations.shanghai = { desktop: brief(state) };
  check("before Shanghai preserves a genuine null age table alongside ready education/migration", state.province === "310000" && state.nulls === 1
    && state.rows.length === 11 && state.text.includes("该省此表未完整通过双次 OCR 与合计核验，保持 null")
    && state.rows.some((row) => row.key === "education_doctorate") && state.rows.some((row) => row.key === "outside_province"), { nulls: state.nulls, rows: state.rows });
  await nullContext.close();

  const delayedContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const delayed = await delayedContext.newPage(); watch(delayed, "delayed");
  await delayed.route("**/data/citizens.json", async (route) => { await new Promise((resolve) => setTimeout(resolve, 700)); await route.continue(); });
  await delayed.goto(url(IDS.nanjing), { waitUntil: "domcontentloaded" });
  await delayed.waitForFunction((id) => window.__app?.cityView?.city?.id === id, IDS.nanjing);
  const loading = await delayed.locator("[data-citizens]").evaluate((host) => ({ state: host.dataset.optionalState, text: host.innerText }));
  check("before delayed response has the real loading state", loading.state === "loading" && loading.text.includes("加载省级普查背景"), loading);
  await delayed.waitForFunction(() => document.querySelector("[data-citizens]")?.dataset.optionalState === "ready");
  await delayedContext.close();

  const faultContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const fault = await faultContext.newPage(); watch(fault, "fault", true);
  await fault.route("**/data/citizens.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "null" }));
  await ready(fault, url(IDS.nanjing)); state = await observe(fault); observations.failed = brief(state);
  check("before 500 remains a failed request, not empty or zero", state.state === "failed" && state.rows.length === 0
    && state.text.includes("请求失败") && state.text.includes("不把失败当成零"), state.text);
  await faultContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, url(IDS.nanjing)); state = await observe(mobile); observations.nanjing.mobile = brief(state);
  check("before 390x844 Citizens has no horizontal overflow and static rows remain reachable by scrolling", state.width === 390 && state.height === 844
    && state.scrollWidth <= 390 && state.hostScrollWidth <= state.hostWidth + 1 && state.rows.length === 14, brief(state));
  await mobileContext.close();
  check("before has no unexpected console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5BC", mode: "before", baseline: "481635a655cf29d088dac30de25d9cb3f470b6a2", processId: process.pid,
    browser: browser?.version() || null, productionSha256: { citizens: sha(citizensText) }, stableIds: IDS,
    screenshotsTaken: false, observationsBeforeAnyScreenshot: true,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results, observations, consoleErrors, failedRequests, expectedFaults,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5bc-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5BC before: ${report.passed}/${report.assertions} assertions; no screenshots; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

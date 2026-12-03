import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5av"));
const IDS = { nanjing: "ne-1159151385", zhengzhou: "ne-1159151375", dongguan: "ne-1159151333" };
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const districtsText = await readFile(path.join(ROOT, "web/data/districts.json"), "utf8");
const cities = JSON.parse(citiesText), districts = JSON.parse(districtsText);
const byId = new Map(cities.map((city) => [city.id, city]));
const results = [], observations = {}, consoleErrors = [], failedRequests = [];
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
const url = (id) => `${base}/#city=${id}&view=city&section=districts&at=4094,2633,2`;

function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText, url: request.url() }));
}
async function ready(page, target) {
  await page.goto(target, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.cityView?.city && document.querySelector('[data-districts][data-optional-state]:not([data-optional-state="loading"])'));
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function observe(page) {
  return page.evaluate(() => {
    const app = window.__app, host = document.querySelector("[data-districts]"), model = app.cityView.model;
    const rows = [...host.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => cell.textContent.trim()));
    return {
      width: innerWidth, height: innerHeight, city: app.cityView.city?.id || null,
      section: document.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      optionalState: host.dataset.optionalState, text: host.innerText, rows,
      officialAdcode: host.querySelector("[data-official-city]")?.dataset.officialCity || null,
      empty: host.querySelectorAll("[data-empty]").length,
      noJobDistricts: host.querySelectorAll("[data-no-job-districts]").length,
      scrollWidth: document.documentElement.scrollWidth, hostScrollWidth: host.scrollWidth, hostClientWidth: host.clientWidth,
      plaques: { districts: model?.districts?.length ?? null, placed: model?.placed?.length ?? null, inCity: model?.inCity?.length ?? null },
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
async function stableObservation(page) {
  const first = await observe(page); await page.waitForTimeout(150); const second = await observe(page);
  check("real map pixels and UI are stable before any screenshot", sha(first.map) === sha(second.map)
    && first.map.length > 10000 && JSON.stringify({ ...first, map: null }) === JSON.stringify({ ...second, map: null }),
    { mapSha256: sha(second.map), mapDataLength: second.map.length });
  return { ...second, map: undefined, mapSha256: sha(second.map), mapDataLength: second.map.length };
}

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("before uses the installed real Chromium", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const servedCities = await page.request.get(`${base}/data/cities.json`), servedDistricts = await page.request.get(`${base}/data/districts.json`);
  check("before serves byte-identical production cities and districts", servedCities.ok() && servedDistricts.ok()
    && await servedCities.text() === citiesText && await servedDistricts.text() === districtsText,
    { cities: sha(citiesText), districts: sha(districtsText) });
  for (const [key, id] of Object.entries(IDS)) {
    await ready(page, url(id)); const state = await stableObservation(page); observations[key] = { desktop: state };
    const row = districts.cities[id] || null, official = byId.get(id).official_city || null;
    check(`${key} before records its actual production join and Districts deep link`, state.city === id && state.section === "districts"
      && state.hash.includes("section=districts") && state.optionalState === "ready" && state.officialAdcode === (row?.adcode || null)
      && Boolean(row) === Boolean(official) && ["gdp_million_cny", "doctors", "higher_education_students"].every((key) =>
        (row?.indicators?.[key] ?? null) === (official?.[key] ?? null))
      && state.plaques.districts === 0 && state.plaques.placed === 0 && state.plaques.inCity === 0, { state, row, official });
  }
  check("before Nanjing exposes the three exact values but students use the wrong unit", observations.nanjing.desktop.text.includes("1,850,100 百万 CNY")
    && observations.nanjing.desktop.text.includes("45,824 人") && observations.nanjing.desktop.text.includes("834,347 人")
    && !observations.nanjing.desktop.text.includes("834,347 名学生"), observations.nanjing.desktop.rows);
  check("before Zhengzhou keeps doctors null rather than zero", observations.zhengzhou.desktop.text.includes("1,453,200 百万 CNY")
    && observations.zhengzhou.desktop.text.includes("1,432,172 人") && observations.zhengzhou.desktop.text.includes("null / 未核验")
    && !observations.zhengzhou.desktop.text.includes(">0<"), observations.zhengzhou.desktop.rows);
  check("before Dongguan is a missing city row, not an empty industry catalogue", observations.dongguan.desktop.empty === 1
    && observations.dongguan.desktop.officialAdcode === null && observations.dongguan.desktop.text.includes("没有审核连接"), observations.dongguan.desktop.text);
  await context.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, url(IDS.nanjing)); observations.nanjing.mobile = await stableObservation(mobile);
  check("before mobile records the real 390x844 layout and zero plaques", observations.nanjing.mobile.width === 390
    && observations.nanjing.mobile.height === 844 && observations.nanjing.mobile.section === "districts"
    && observations.nanjing.mobile.plaques.districts === 0 && observations.nanjing.mobile.scrollWidth <= 390, observations.nanjing.mobile);
  await mobileContext.close();
  check("before has no console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AV", mode: "before", baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e", processId: process.pid,
    browser: browser?.version() || null, productionSha256: { cities: sha(citiesText), districts: sha(districtsText) }, stableIds: IDS,
    screenshotsTaken: false, observationsBeforeAnyScreenshot: true, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure, results, observations, consoleErrors, failedRequests,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5av-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AV before: ${report.passed}/${report.assertions} assertions; no screenshots; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

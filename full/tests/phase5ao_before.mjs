import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5ao"));
const NANJING = "ne-1159151385";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const resourcesText = await readFile(path.join(ROOT, "web/data/resources.json"), "utf8");
const cities = JSON.parse(citiesText), resources = JSON.parse(resourcesText);
const nanjing = cities.find((city) => city.id === NANJING);
const expected = resources.items.map((item, index) => ({ item, index })).filter(({ item }) => item.cell === nanjing.cell);
const results = [], consoleErrors = [], failedRequests = [];
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port;
    socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null, page = null, failure = null;

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("before uses unmodified installed Chromium 149", browser.version().startsWith("149."), browser.version());
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ error: request.failure()?.errorText, url: request.url() }));
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  check("production fixture has Nanjing cell 8635 and six exact-cell records", nanjing.cell === 8635 && expected.length === 6,
    { cell: nanjing.cell, records: expected.map(({ item, index }) => ({ id: item.id, index, cell: item.cell, value: item.value })) });
  const served = await page.request.get(`${base}/data/resources.json`);
  check("local HTTP serves byte-identical production resources.json", served.ok() && await served.text() === resourcesText,
    { status: served.status(), sha256: sha(resourcesText) });
  await page.goto(`${base}/#city=${NANJING}&view=city&section=resources&at=4094,2633,2`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.cityView?.city?.id === "ne-1159151385");
  await page.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`[data-${name}]`)?.dataset.optionalState;
    return state && state !== "loading";
  }) && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const observe = () => page.evaluate(() => {
    const app = window.__app, section = document.querySelector('[data-sec="resources"]');
    return {
      city: app.cityView.city?.id,
      cell: app.cityView.city?.cell,
      section: document.querySelector(".cv-tabs .on")?.dataset.tab,
      hash: location.hash,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale },
      modelSites: app.cityView.model.sites.length,
      resourceButtons: section.querySelectorAll("[data-site]").length,
      text: section.innerText,
      mapSha256: null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
  const first = await observe(), second = await observe();
  const mapSha256 = sha(second.map);
  check("before Resources is the observed empty explanation, not mapped city rows", first.modelSites === 0 && first.resourceButtons === 0
    && first.text.includes("没有可靠的城市行政区成员关系"), { modelSites: first.modelSites, resourceButtons: first.resourceButtons, text: first.text });
  check("before records the settled section/hash and core-clamped explicit camera with a stable real map", second.city === NANJING && second.section
    && second.hash.includes(`section=${second.section}`) && first.camera.x === 4094 && first.camera.y === 2633 && first.camera.scale > 0
    && sha(first.map) === mapSha256 && second.map.length > 10000,
    { requestedSection: "resources", settledSection: second.section, hash: second.hash, requestedCamera: { x: 4094, y: 2633, scale: 2 }, camera: second.camera, mapSha256 });
  check("before has no console or request failures", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
  const report = {
    phase: "Phase 5AO", mode: "before", baseline: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13",
    browser: browser.version(), productionSha256: { cities: sha(citiesText), resources: sha(resourcesText) },
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: results.every((row) => row.pass), failure, results, consoleErrors, failedRequests,
    observation: { ...second, map: undefined, mapSha256 },
  };
  await writeFile(path.join(OUT, "phase5ao-before-report.json"), JSON.stringify(report, null, 2) + "\n");
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
  const debug = page ? await page.evaluate(() => ({ url: location.href, loading: document.getElementById("loading")?.textContent,
    extensions: window.__app?.extensions?.length, mode: window.__app?.mode, selectedCity: window.__app?.state?.selectedCity?.id,
    cityView: window.__app?.cityView?.city?.id, active: document.querySelector(".cv-tabs .on")?.dataset.tab,
    body: document.body.innerText.slice(-2000) })).catch((error) => String(error)) : null;
  const report = { phase: "Phase 5AO", mode: "before", browser: browser?.version() || null, results, failure, pass: false, consoleErrors, failedRequests, debug };
  await writeFile(path.join(OUT, "phase5ao-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}

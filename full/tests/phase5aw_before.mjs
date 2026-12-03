import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PEDIA_PAGES } from "../web/js/ui/pediaCore.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aw");
const productionText = await readFile(path.join(ROOT, "web/data/infrastructure.json"), "utf8");
const production = JSON.parse(productionText);
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], deepLinks = [], historyResults = [], consoleErrors = [], failedRequests = [];
let browser, browserVersion = null, failure = null;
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
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function snapshot(page) {
  return page.evaluate(() => ({
    hash: location.hash, history: history.length,
    open: window.__app.pedia.isOpen, page: window.__app.pedia.page,
    selectedState: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    focus: document.activeElement?.id || document.activeElement?.dataset?.slug || document.activeElement?.tagName,
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium is used", browserVersion.startsWith("149."), browserVersion);
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "before-desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/infrastructure.json`);
  check("before local HTTP serves byte-identical protected infrastructure.json", served.ok() && await served.text() === productionText, productionSha256);
  await ready(page, `${base}/#page=resources`);
  const before = await page.evaluate(() => {
    const body = document.getElementById("pedia-body"), app = window.__app;
    return {
      hash: location.hash, page: app.pedia.page, text: body.innerText,
      resourceRows: body.querySelectorAll("[data-resource-row]").length,
      resourceActions: body.querySelectorAll("[data-resource-link]").length,
      infrastructureRows: body.querySelectorAll("[data-infrastructure-airport], [data-infrastructure-port]").length,
      infrastructureActions: body.querySelectorAll("[data-infrastructure-link]").length,
      airports: app.data.infrastructure?.airports.length,
      ports: app.data.infrastructure?.ports.length,
      dataStatus: app.dataStatus.infrastructure,
      layers: app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
    };
  });
  check("before Resources has only seven resource definitions and three transport explanations", before.page === "resources"
    && before.resourceRows === 7 && before.resourceActions === 7 && before.infrastructureRows === 0 && before.infrastructureActions === 0
    && before.text.includes("Natural Earth v5.1.2 道路/铁路为概化线") && before.text.includes("OurAirports 提供机场点")
    && before.text.includes("NBS 16-25 提供 23 个沿海港口名称行"), { ...before, text: undefined });
  check("before exposes no production airport/port identity or traffic operation", !before.text.includes("ourairports-27223")
    && !before.text.includes("PVG") && !before.text.includes("nbs16-25-dalian") && !before.text.includes("上海/浦东"), {
    airportIdentity: production.airports[0].id, portIdentity: production.ports[0].id,
  });
  check("before production infrastructure is already available through the shared loader and existing layers", before.airports === production.airports.length
    && before.ports === production.ports.length && before.dataStatus === "ready"
    && ["roads", "rail", "hubs"].every((id) => before.layers.some((layer) => layer.id === id)), { ...before, text: undefined });

  for (const definition of PEDIA_PAGES) {
    await ready(page, `${base}/#state=710000&page=${definition.slug}`);
    const direct = await snapshot(page);
    const directPass = direct.open && direct.page === definition.slug && direct.selectedState === "710000" && direct.focusInside
      && new URLSearchParams(direct.hash.slice(1)).get("page") === definition.slug;
    check(`before canonical deep link ${definition.slug}`, directPass, { ...direct, map: `${direct.map.length} bytes` });
    const history = direct.history;
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
    await settle(page);
    const reloaded = await snapshot(page);
    const pass = directPass && reloaded.hash === direct.hash && reloaded.page === direct.page && reloaded.open && reloaded.focusInside && reloaded.history === history;
    deepLinks.push({ slug: definition.slug, direct: { ...direct, map: undefined }, reloaded: { ...reloaded, map: undefined }, pass });
    check(`before ${definition.slug} Reload preserves page and focus`, pass, { ...reloaded, map: `${reloaded.map.length} bytes` });
  }

  await ready(page, base);
  const initial = await snapshot(page);
  await page.locator("#btn-pedia").click(); await settle(page);
  const checkpoints = [initial, await snapshot(page)];
  for (const definition of PEDIA_PAGES.slice(1)) {
    await page.locator(`#pedia-nav [data-slug="${definition.slug}"]`).click(); await settle(page);
    checkpoints.push(await snapshot(page));
  }
  await page.keyboard.press("Escape"); await settle(page);
  checkpoints.push(await snapshot(page));
  check("before open, nine pages and close retain focus and one history step each", checkpoints[1].focusInside
    && checkpoints.at(-1).focus === "btn-pedia" && checkpoints.every((row, index) => index === 0 || row.history === initial.history + index), checkpoints.map((row) => ({ ...row, map: undefined })));
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    await page.goBack(); await page.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(page);
    const current = await snapshot(page);
    const pass = current.hash === checkpoints[i].hash && current.page === checkpoints[i].page && current.open === checkpoints[i].open;
    historyResults.push({ direction: "Back", expected: checkpoints[i].hash, actual: current.hash, pass });
    check(`before Back restores ${checkpoints[i].page || "closed map"}`, pass, { ...current, map: undefined });
  }
  for (let i = 1; i < checkpoints.length; i++) {
    await page.goForward(); await page.waitForFunction((hash) => location.hash === hash, checkpoints[i].hash); await settle(page);
    const current = await snapshot(page);
    const pass = current.hash === checkpoints[i].hash && current.page === checkpoints[i].page && current.open === checkpoints[i].open;
    historyResults.push({ direction: "Forward", expected: checkpoints[i].hash, actual: current.hash, pass });
    check(`before Forward restores ${checkpoints[i].page || "closed map"}`, pass, { ...current, map: undefined });
  }
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await mobile.newPage(); watch(touch, "before-mobile");
  await ready(touch, `${base}/#page=resources`);
  const mobileBaseline = await touch.evaluate(() => {
    const nav = document.getElementById("pedia-nav"), active = nav.querySelector("button.active").getBoundingClientRect(), navRect = nav.getBoundingClientRect();
    const close = document.querySelector("#pedia [data-close]").getBoundingClientRect(), body = document.getElementById("pedia-body");
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      activeVisible: active.left >= navRect.left && active.right <= navRect.right,
      closeVisible: close.left >= 0 && close.right <= innerWidth && close.top >= 0 && close.bottom <= innerHeight,
      navScrollable: nav.scrollWidth > nav.clientWidth, bodyScrollable: body.scrollHeight > body.clientHeight,
      focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement) };
  });
  check("before 390x844 Resources mobile/focus baseline has no document overflow", mobileBaseline.width === 390 && mobileBaseline.height === 844
    && mobileBaseline.scrollWidth <= 390 && mobileBaseline.activeVisible && mobileBaseline.closeVisible
    && mobileBaseline.navScrollable && mobileBaseline.bodyScrollable && mobileBaseline.focusInside, mobileBaseline);
  await touch.locator("#pedia [data-close]").tap(); await settle(touch);
  check("before mobile close restores the Almanac button", await touch.evaluate(() => !window.__app.pedia.isOpen
    && document.activeElement === document.getElementById("btn-pedia") && document.documentElement.scrollWidth <= 390));
  await mobile.close();

  check("before scenarios have no console/page errors", consoleErrors.length === 0, consoleErrors);
  check("before scenarios have no failed local production requests", failedRequests.length === 0, failedRequests);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AW", mode: "before", baseline: "a7b9cf9b776585c4eb354c49574a82b92acb4a2e",
    browser: browserVersion, base, processId: process.pid, productionSha256,
    productionCounts: { roads: production.roads.length, rail: production.rail.length, airports: production.airports.length,
      caacJoined: production.caac.joined, caacSourceRows: production.caac.source_rows, ports: production.ports.length },
    assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), failure,
    results, deepLinks, historyResults, consoleErrors, failedRequests, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5aw-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AW before report: ${report.passed}/${report.assertions} assertions`);
  await browser?.close(); server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

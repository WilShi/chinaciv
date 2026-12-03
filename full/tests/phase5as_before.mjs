import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5as"));
const IDS = { nanjing: "ne-1159151385", shenzhen: "ne-1159151215", dongguan: "ne-1159151333" };
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const cities = JSON.parse(citiesText), byId = new Map(cities.map((city) => [city.id, city]));
const results = [], observations = {}, consoleErrors = [], failedRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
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
let browser = null, failure = null;

function watch(page) {
  page.on("pageerror", (error) => consoleErrors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function observe(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".cv-dock"), section = dock?.querySelector('[data-sec="compare"]');
    const rows = [...(section?.querySelectorAll("[data-peer]") || [])].map((button) => ({
      id: button.dataset.peer, text: button.innerText,
      rect: { left: button.getBoundingClientRect().left, right: button.getBoundingClientRect().right },
    }));
    return {
      width: innerWidth, height: innerHeight, city: window.__app.cityView.city?.id || null,
      active: dock?.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      heading: section?.querySelector("h3")?.textContent || null, text: section?.innerText || "", rows,
      metricButtons: section?.querySelectorAll("[data-set]").length || 0,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page);
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const served = await page.request.get(`${base}/data/cities.json`);
  check("before serves byte-identical production cities.json", served.ok() && await served.text() === citiesText, sha(citiesText));
  for (const [key, id] of Object.entries(IDS)) {
    const city = byId.get(id);
    await ready(page, `${base}/#city=${id}&view=city&section=compare&at=4094,2633,2`);
    const state = await observe(page); observations[key] = state;
    check(`before ${city.name} records the original single NE peer list and exact values`, state.city === id && state.active === "compare"
      && state.hash.includes("section=compare") && !state.hash.includes("compare=") && state.metricButtons === 0
      && JSON.stringify(state.rows.map((row) => row.id)) === JSON.stringify(city.peers)
      && state.rows.every((row) => row.text.includes(byId.get(row.id).population.toLocaleString("zh-CN")))
      && state.text.includes("只比较同一 NE 点位的 pop_max"), state);
    observations[key].production = {
      population: city.population, population_min: city.population_min, populationRank: city.ranks?.population ?? null,
      official_city: city.official_city ?? null,
      peers: city.peers.map((peerId) => {
        const peer = byId.get(peerId);
        return { id: peerId, population: peer?.population ?? null, population_min: peer?.population_min ?? null,
          populationRank: peer?.ranks?.population ?? null, official_city: peer?.official_city ?? null };
      }),
    };
  }
  await ready(page, `${base}/#city=${IDS.nanjing}&view=city&section=compare`);
  const firstPeer = byId.get(IDS.nanjing).peers[0];
  await page.locator(`[data-peer="${firstPeer}"]`).click(); await settle(page);
  const peerState = await observe(page);
  await page.goBack(); await page.waitForFunction((id) => window.__app.cityView.city?.id === id, IDS.nanjing); await settle(page);
  const backState = await observe(page);
  check("before peer/Back behavior is recorded without altering it", peerState.city === firstPeer && !peerState.hash.includes("section=compare")
    && backState.city === IDS.nanjing && backState.active === "compare" && backState.hash.includes("section=compare"), { peerState, backState });
  observations.peer = peerState; observations.back = backState;
  await context.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await ready(mobile, `${base}/#city=${IDS.nanjing}&view=city&section=compare`);
  const mobileState = await observe(mobile); observations.mobile390 = mobileState;
  check("before 390x844 records the original mobile Compare layout", mobileState.width === 390 && mobileState.height === 844
    && mobileState.active === "compare" && mobileState.rows.length === 5 && mobileState.scrollWidth <= 390
    && mobileState.rows.every((row) => row.rect.left >= 0 && row.rect.right <= 390), mobileState);
  await mobileContext.close();
  check("before has no console errors or failed requests", consoleErrors.length === 0 && failedRequests.length === 0, { consoleErrors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const report = {
    phase: "Phase 5AS", mode: "before", baseline: "d41b9ca0dc0546d40f37f02540b4b7840d554ce6",
    browser: browser?.version() || null, productionSha256: { cities: sha(citiesText) }, stableIds: IDS,
    assertions: results.length, passed: results.filter((row) => row.pass).length,
    failed: results.filter((row) => !row.pass).length, pass: !failure && results.length > 0 && results.every((row) => row.pass),
    failure, results, consoleErrors, failedRequests, observations, jpeg: [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5as-before-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AS before Chromium: ${report.passed}/${report.assertions} assertions; no JPEG`);
  await browser?.close(); server.kill("SIGTERM");
}

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VISIBLE_TEXT_RULES } from "./promo_visible_text_rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(REPO, "out", "promo-v2-final"));
const rules = VISIBLE_TEXT_RULES;
const snapshots = [], errors = [], failedRequests = [];
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer(); server.on("error", reject);
  server.listen(0, "127.0.0.1", () => { const port = server.address().port; server.close(() => resolve(port)); });
});
const port = await freePort(), base = `http://127.0.0.1:${port}`;
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
let browser;
async function ready(page, target) {
  await page.goto(target, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 120000 });
  if (target.includes("page=events")) await page.waitForSelector('[data-event-catalog][data-status="ready"]', { timeout: 60000 });
  if (target.includes("page=resources")) await page.waitForSelector('[data-infrastructure-catalog][data-status="ready"]', { timeout: 60000 });
  if (target.includes("advisor=explorer")) await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 });
  if (target.includes("view=city")) await page.waitForSelector('[data-citizens][data-optional-state="ready"]', { timeout: 60000 });
  await page.waitForTimeout(150);
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 30000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function visibleResource(page) {
  return page.evaluate(() => {
    const app = window.__app;
    for (const item of app.data.resources.items) {
      const [cx, cy] = app.cam.toScreen(app.w.grid.cx(item.cell), app.w.grid.cy(item.cell));
      if (cx < 20 || cx > innerWidth - 20 || cy < 80 || cy > innerHeight - 100) continue;
      for (let dy = -40; dy <= 40; dy += 8) for (let dx = -40; dx <= 40; dx += 8) {
        const x = Math.round(cx + dx), y = Math.round(cy + dy), hit = app.hitResource(x, y);
        if (hit?.id === item.id && document.elementFromPoint(x, y)?.id === "map") return { id: item.id, state: item.state, x, y };
      }
    }
    return null;
  });
}
async function snapshot(page, name) {
  await page.waitForTimeout(80);
  const visibleText = await page.evaluate(() => document.body.innerText);
  const matches = [];
  for (const line of visibleText.split("\n")) for (const [label, pattern] of rules) {
    if (pattern.test(line)) matches.push({ rule: label, line: line.slice(0, 2000) });
  }
  snapshots.push({ name, visibleText, matches });
  console.log(`[${name}] ${matches.length ? `FAIL ${matches.length}` : "clean"}`);
  if (matches.length) console.log(matches.slice(0, 12));
}
try {
  await mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  for (let i = 0; i < 100; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await ready(page, base); await snapshot(page, "national");
  await page.locator('#lens-quick [data-id="gdp"]').click(); await page.waitForTimeout(200); await snapshot(page, "gdp-lens");
  await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="relief"]').click(); await page.waitForTimeout(200); await snapshot(page, "relief-lens");
  await ready(page, `${base}/#advisor=land`); await snapshot(page, "land-advisor");
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(200); await snapshot(page, "land-advisor-tree");
  await ready(page, `${base}/#advisor=energy`); await snapshot(page, "energy-advisor");
  await page.locator(".adv-close").click(); await settle(page);
  const resource = await visibleResource(page);
  if (!resource) errors.push("no clickable resource in public-copy browser audit");
  else {
    await page.mouse.move(resource.x, resource.y); await page.waitForTimeout(150);
    await page.mouse.click(resource.x, resource.y); await settle(page);
    await page.waitForSelector('#city-panel[data-kind="record"]:not([hidden])', { timeout: 30000 });
    const expectedState = await page.evaluate((abbr) => window.__app.data.states.find((row) => row.abbr === abbr)?.name || abbr, resource.state);
    const text = await page.locator("#city-panel").innerText();
    if (!(text.includes(`省份\t${expectedState}`) || text.includes(`省份\n${expectedState}`))) errors.push(`resource province copy is not natural: ${JSON.stringify({ state: resource.state, expectedState, text })}`);
    await snapshot(page, "resource-record");
  }
  await ready(page, `${base}/#city=ne-1159151385&view=city&section=resources&at=4094,2633,2`); await snapshot(page, "city-resources");
  await page.locator('.cv-tabs [data-tab="compare"]').click(); await page.locator('button[data-compare-set="official"]').click(); await page.waitForTimeout(150); await snapshot(page, "city-compare");
  await page.locator('.cv-tabs [data-tab="citizens"]').click(); await page.locator('[data-census-group="education"] > summary').click(); await snapshot(page, "city-citizens");
  await ready(page, `${base}/#advisor=explorer`);
  await page.locator("[data-explorer-level]").selectOption("cities");
  await page.locator("[data-explorer-chart-x]").selectOption("scalerank");
  await page.locator("[data-explorer-chart-y]").selectOption("population");
  await page.waitForTimeout(300); await snapshot(page, "explorer-chart");
  await ready(page, `${base}/#page=yields`); await snapshot(page, "almanac-yields");
  await ready(page, `${base}/#page=events`); await snapshot(page, "almanac-events");
  await ready(page, `${base}/#page=resources`); await snapshot(page, "almanac-resources");
  await ready(page, base); await page.locator("#btn-advisors").click(); await page.locator('.adv-tabs [data-adv="economy"]').click(); await page.waitForTimeout(200); await snapshot(page, "economy-advisor");
  await page.locator('[data-report="gold"]').click(); await page.waitForSelector("#yield-report:not([hidden])"); await snapshot(page, "gdp-report");
  const ok = snapshots.every((row) => !row.matches.length) && !errors.length && !failedRequests.length;
  await writeFile(path.join(OUT, "product-copy-browser-report.json"), JSON.stringify({ ok, rules: rules.map(([label]) => label), snapshots, errors, failedRequests }, null, 2) + "\n");
  if (!ok) throw new Error(`visible copy regression: ${snapshots.reduce((sum, row) => sum + row.matches.length, 0)} matches; browser errors=${errors.length}; failed requests=${failedRequests.length}`);
  console.log(`Visible product copy: PASS — ${snapshots.length} states, ${rules.length} rules`);
} catch (error) {
  if (!snapshots.length || snapshots.some((row) => row.matches.length) || errors.length || failedRequests.length) {
    await mkdir(OUT, { recursive: true });
    await writeFile(path.join(OUT, "product-copy-browser-report.json"), JSON.stringify({ ok: false, rules: rules.map(([label]) => label), snapshots, errors, failedRequests, error: String(error) }, null, 2) + "\n");
  }
  throw error;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}

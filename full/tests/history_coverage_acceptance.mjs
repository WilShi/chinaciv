// Gate G6 acceptance: coverage panel, event routes / person journeys on the map, and process timeline playback.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-coverage");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
const manifest = JSON.parse(await readFile(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
const eras = [];
for (const id of manifest.eras) eras.push(JSON.parse(await readFile(path.join(ROOT, "web/data/history/eras", id + ".json"), "utf8")));
const totalPeople = eras.reduce((n, e) => n + e.people.length, 0);
const totalTopics = eras.reduce((n, e) => n + (e.topics || []).length, 0);
let browser, failure = null;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  await page.locator('[data-tab="coverage"]').click();
  check("coverage tab renders a row per era", await page.locator(".history-cov-table tbody tr").count() === eras.length, await page.locator(".history-cov-table tbody tr").count());
  check("coverage totals report the real people and topic counts", (await page.locator(".history-cov-totals").innerText()).includes("人物 " + totalPeople) && (await page.locator(".history-cov-totals").innerText()).includes("专题 " + totalTopics), await page.locator(".history-cov-totals").innerText());
  check("coverage lists literature collections", (await page.locator(".history-coverage").innerText()).includes("文学底本库") && await page.locator(".history-coverage ul li").count() >= 4);
  check("coverage honestly flags schematic/disputed/uncovered", await page.locator(".history-cov-flag").count() >= 1, await page.locator(".history-cov-flag").count());
  await page.screenshot({ type: "png", path: path.join(OUT, "coverage-panel.png") });
  // Event route + timeline on an era with a detailed process.
  const eraWithProcess = eras.find((e) => e.events.some((ev) => ev.process?.length && ev.process.some((s) => s.locations?.length)));
  const evWithRoute = eraWithProcess.events.find((ev) => ev.process?.length && ev.process.some((s) => s.locations?.length));
  const idx = manifest.eras.indexOf(eraWithProcess.id);
  await page.locator('[data-tab="era"]').click();
  await page.locator("#history-timeline").evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, idx);
  await page.waitForFunction((name) => document.querySelector(".history-title")?.innerText.includes(name), eraWithProcess.name);
  await page.locator('[data-event="' + evWithRoute.id + '"]').click();
  check("event detail offers a route button and timeline playback", await page.locator('[data-route-event="' + evWithRoute.id + '"]').count() === 1 && await page.locator('[data-timeline-play="' + evWithRoute.id + '"]').count() === 1);
  await page.locator('[data-route-event="' + evWithRoute.id + '"]').click();
  check("showing a route offers a clear control", await page.locator("[data-route-clear]").count() >= 1);
  await page.screenshot({ type: "png", path: path.join(OUT, "event-route.png") });
  await page.locator("[data-route-clear]").first().click();
  check("clearing the route removes the clear control", await page.locator("[data-route-clear]").count() === 0);
  await page.locator('[data-timeline-next="' + evWithRoute.id + '"]').click();
  check("timeline next highlights a process step", await page.locator(".history-timeline-steps li.on").count() === 1, await page.locator(".history-timeline-steps li.on").count());
  await page.locator('[data-timeline-play="' + evWithRoute.id + '"]').click();
  check("timeline play toggles to pause", (await page.locator('[data-timeline-play="' + evWithRoute.id + '"]').innerText()).includes("暂停"));
  await page.locator('[data-timeline-play="' + evWithRoute.id + '"]').click();
  // Person journey.
  const eraWithPersonLoc = eras.find((e) => e.people.some((p) => p.locations?.length));
  const personWithLoc = eraWithPersonLoc.people.find((p) => p.locations?.length);
  const pidx = manifest.eras.indexOf(eraWithPersonLoc.id);
  await page.locator('[data-tab="people"]').click();
  await page.locator("#history-timeline").evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, pidx);
  await page.waitForFunction((name) => document.querySelector(".history-title")?.innerText.includes(name), eraWithPersonLoc.name);
  await page.locator('[data-person="' + personWithLoc.id + '"]').click();
  check("person detail offers a journey route button", await page.locator('[data-route-person="' + personWithLoc.id + '"]').count() === 1);
  await page.locator('[data-route-person="' + personWithLoc.id + '"]').click();
  check("person journey offers a clear control", await page.locator("[data-route-clear]").count() >= 1);
  await page.screenshot({ type: "png", path: path.join(OUT, "person-journey.png") });
  await page.locator('[data-tab="coverage"]').click();
  check("coverage offers transport network routes", await page.locator("[data-transport]").count() === 2, await page.locator("[data-transport]").count());
  await page.locator('[data-transport="grand-canal"]').click();
  check("selecting a transport route offers a clear control and a schematic note", await page.locator("[data-route-clear]").count() >= 1 && (await page.locator(".history-coverage").innerText()).includes("示意"), await page.locator(".history-coverage").innerText());
  await page.screenshot({ type: "png", path: path.join(OUT, "transport-network.png") });
  check("no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-coverage-red.json" : "history-coverage-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

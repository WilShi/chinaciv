// Per-era browser acceptance: every published era must be usable, sourced and visually complete.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-eras");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
let browser, failure = null;
try {
  const manifest = JSON.parse(await readFile(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  for (let index = 0; index < manifest.eras.length; index++) {
    const id = manifest.eras[index], era = JSON.parse(await readFile(path.join(ROOT, "web/data/history/eras/" + id + ".json"), "utf8"));
    await page.locator("#history-timeline").evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, index);
    await page.waitForFunction((name) => document.querySelector(".history-title")?.innerText.includes(name), era.name);
    check(id + ": era has the expected title and chronology", (await page.locator(".history-title").innerText()).includes(era.displayYears));
    await page.locator('[data-level="child"]').click();
    const child = await page.locator(".history-summary").innerText();
    await page.locator('[data-level="adult"]').click();
    const adult = await page.locator(".history-summary").innerText();
    check(id + ": child and adult explanations are substantively different", child !== adult && adult.length > 20);
    check(id + ": at least two events are available", (await page.locator("[data-event]").count()) >= 2);
    await page.locator('[data-tab="people"]').click();
    const peopleCount = await page.locator("[data-person]").count(), peopleTarget = manifest.requiredPeople?.[id] || 2;
    check(id + ": the required core people directory is available", peopleCount >= peopleTarget, { peopleCount, peopleTarget });
    await page.locator('[data-tab="works"]').click();
    check(id + ": at least one work, document or archaeological result is available", (await page.locator("[data-work]").count()) >= 1);
    if (era.map.src !== "schematic") {
      await page.waitForFunction(() => document.querySelector(".history-map img")?.naturalWidth > 0, null, { timeout: 15000 });
      check(id + ": licensed map image loads", await page.locator(".history-map img").evaluate((img) => img.complete && img.naturalWidth > 0));
    } else check(id + ": schematic is explicitly non-precise", (await page.locator(".history-schematic").innerText()).includes("不虚构疆域"));
    await page.locator('[data-tab="sources"]').click();
    const links = await page.locator(".history-sources a").evaluateAll((nodes) => nodes.map((a) => a.href));
    check(id + ": sources are available over HTTPS", links.length > 0 && links.every((url) => url.startsWith("https://")), { count: links.length });
    await page.locator('[data-tab="era"]').click();
  }
  check("all eras pass without console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  await writeFile(path.join(OUT, "all-eras.png"), await page.screenshot({ type: "png" }));
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-eras-red.json" : "history-eras-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

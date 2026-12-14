// Literature corpus acceptance: full collection browsing, simplified search, source and reading.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-literature");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
let browser, failure = null;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await page.addInitScript(() => {
    window.__spoken = [];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, writable: true, value: class { constructor(text) { this.text = text; window.__spoken.push(this); } } });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, writable: true, value: { speak(u) { setTimeout(() => u.onend?.(), 50); }, cancel() {}, pause() {}, resume() {} } });
  });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  await page.locator('[data-tab="library"]').click();
  check("the library exposes the Shijing collection", (await page.locator("#history-library-collection").inputValue()) === "shijing");
  check("all 305 Shijing entries are browsable", (await page.locator("[data-literature-work]").count()) === 305);
  await page.locator('[data-literature-work="shijing-001"]').click();
  check("the first Shijing entry shows the reviewed original", (await page.locator(".history-lines").innerText()).includes("關關雎鳩，在河之洲"));
  check("Shijing source links are HTTPS and revisioned", (await page.locator(".history-detail .history-sources a").first().getAttribute("href")).startsWith("https://") && (await page.locator(".history-detail .history-sources a").first().getAttribute("href")).includes("oldid="));
  await page.locator('[data-act="read"]').click();
  await page.waitForFunction(() => window.__spoken.length >= 2, null, { timeout: 4000 });
  check("Shijing reading uses the original text with line highlighting", (await page.evaluate(() => window.__spoken[0].text)).includes("關關雎鳩") && (await page.locator("#history-lines li.on").count()) >= 1);
  await page.locator("#history-search").fill("关雎");
  check("simplified search finds the traditional-title corpus entry", (await page.locator('[data-search-id="work:spring-autumn-warring:shijing:shijing-001"]').count()) === 1);
  await page.locator('[data-search-id="work:spring-autumn-warring:shijing:shijing-001"]').click();
  check("search opens the corpus work in the library", (await page.locator(".history-search-detail").innerText()).includes("關雎") && (await page.locator(".history-lines").innerText()).includes("關關雎鳩"));
  await page.locator('[data-tab="library"]').click();
  await page.locator("#history-library-collection").selectOption("tang300");
  check("the Tang anthology exposes the verified 320-work edition", (await page.locator("[data-literature-work]").count()) === 320);
  await page.locator('[data-literature-work="tang300-251"]').click();
  check("Tang Jing Ye Si shows the revisioned traditional text and variants", (await page.locator(".history-lines").innerText()).includes("牀前明月光") && (await page.locator(".history-detail:not(.history-search-detail)").innerText()).includes("variants"));
  check("Tang work exposes both independent source families", (await page.locator(".history-detail:not(.history-search-detail) .history-sources a").count()) === 2);
  await page.locator('[data-act="read"]').click();
  await page.waitForFunction(() => window.__spoken.at(-1)?.text.includes("牀前明月光"), null, { timeout: 4000 });
  check("Tang reading uses the selected edition text", (await page.evaluate(() => window.__spoken.at(-1).text)).includes("牀前明月光"));
  await page.locator("#history-search").fill("静夜思");
  check("simplified search finds the Tang anthology work", (await page.locator('[data-search-id="work:tang:tang300:tang300-251"]').count()) === 1, await page.evaluate(() => ({ query: document.querySelector("#history-search")?.value, results: [...document.querySelectorAll("[data-search-id]")].map((el) => el.dataset.searchId) })));
  await page.locator('[data-search-id="work:tang:tang300:tang300-251"]').click();
  check("search opens Tang work with author and source context", (await page.locator(".history-search-detail").innerText()).includes("靜夜思") && (await page.locator(".history-search-detail").innerText()).includes("李白"));
  await writeFile(path.join(OUT, "shijing-library-desktop.png"), await page.screenshot({ type: "png" }));
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  mobile.on("pageerror", (e) => errors.push(String(e)));
  mobile.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await mobile.locator("#btn-history").click();
  await mobile.locator("#history-search").fill("关雎");
  await mobile.locator('[data-search-id="work:spring-autumn-warring:shijing:shijing-001"]').click();
  check("mobile corpus search and detail work without horizontal overflow", (await mobile.locator(".history-search-detail").innerText()).includes("關雎") && (await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  check("mobile corpus detail is visible after opening", await mobile.locator(".history-search-detail").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }));
  await writeFile(path.join(OUT, "shijing-library-mobile.png"), await mobile.screenshot({ type: "png" }));
  await mobile.close();
  check("literature acceptance has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-literature-red.json" : "history-literature-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

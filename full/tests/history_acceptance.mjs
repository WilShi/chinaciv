// Civilization Scroll real-browser acceptance: sourced content, map, people and reading.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
// Expected counts come from the real Tang data so that adding sourced people does not break the filter check.
const tang = JSON.parse(await readFile(path.join(ROOT, "web/data/history/eras/tang.json"), "utf8"));
const tangLiterary = tang.people.filter((p) => p.categories.includes("文学")).length;
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
async function selectEra(page, id) {
  const index = await page.evaluate(async () => {
    const { loadHistoryData } = await import("/js/ext/history/data.js"), data = await loadHistoryData();
    return data.eras.findIndex((era) => era.id === "tang");
  });
  await page.locator("#history-timeline").evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, index);
  await page.waitForFunction(() => document.querySelector(".history-title")?.innerText.includes("唐 · 618—907"));
}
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
    Object.defineProperty(window, "speechSynthesis", { configurable: true, writable: true, value: { speak(u) { setTimeout(() => u.onend?.(), 30); }, cancel() {}, pause() {}, resume() {} } });
  });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  check("the history extension is installed", (await page.locator("#btn-history").count()) === 1);
  await page.locator("#btn-history").click();
  await selectEra(page, "tang");
  await page.waitForSelector(".history-title");
  check("the Tang era opens with the correct chronology", (await page.locator(".history-title").innerText()).includes("唐") && (await page.locator(".history-title").innerText()).includes("618—907"));
  await page.waitForFunction(() => document.querySelector(".history-map img")?.naturalWidth > 0, null, { timeout: 15000 });
  check("the licensed 742 map is actually loaded", await page.locator(".history-map img").evaluate((img) => img.complete && img.naturalWidth > 0));
  check("map attribution and time limitations are visible", (await page.locator(".history-map").innerText()).includes("约 750 年") && (await page.locator(".history-map").innerText()).includes("CC BY-SA 3.0"));
  const firstEvent = page.locator("[data-event]").first();
  await firstEvent.click();
  check("event detail distinguishes founding from completed unification", (await page.locator(".history-detail").innerText()).includes("不能把 618 年写成全国已经统一"), await page.locator(".history-detail").innerText());
  check("event sources are real HTTPS links", (await page.locator(".history-detail .history-sources a").first().getAttribute("href")).startsWith("https://"));
  await page.locator('[data-level="adult"]').click();
  check("adult reading has substantive different context", (await page.locator(".history-summary").innerText()).includes("结构变化"));
  await page.locator('[data-tab="people"]').click();
  await page.locator("#history-people-search").fill("李白");
  const libaiSearchCount = await page.locator("[data-person]").count();
  check("people search narrows the directory by name", libaiSearchCount >= 1 && await page.locator('[data-person="libai"]').count() === 1 && libaiSearchCount < tang.people.length, { libaiSearchCount, total: tang.people.length });
  await page.locator("#history-people-search").fill("");
  await page.locator("#history-people-category").selectOption({ label: "文学" });
  check("people category filter keeps the literary figures", (await page.locator("[data-person]").count()) === tangLiterary, await page.evaluate(() => ({ count: document.querySelectorAll("[data-person]").length, query: document.querySelector("#history-people-search")?.value, category: document.querySelector("#history-people-category")?.value, names: [...document.querySelectorAll("[data-person] b")].map((n) => n.textContent) })));
  await page.locator("#history-people-category").selectOption("all");
  await page.locator('[data-person="libai"]').click();
  check("Li Bai's disputed biography is not presented as settled", (await page.locator(".history-detail").innerText()).includes("出生地有碎叶、江油等不同说法"));
  await writeFile(path.join(OUT, "history-people.png"), await page.screenshot({ type: "png" }));
  await page.locator('[data-work="jingyesi"]').click();
  check("the poem text is the reviewed classroom version", (await page.locator("#history-lines").innerText()).includes("床前明月光") && (await page.locator("#history-lines").innerText()).includes("举头望明月"));
  check("poem background does not invent a fixed date or place", (await page.locator(".history-detail").innerText()).includes("作年、作地没有统一定论"));
  await page.locator('[data-act="read"]').click();
  await page.waitForFunction(() => document.querySelector("#history-lines li.on") !== null, null, { timeout: 4000 });
  check("line highlighting follows the spoken line", (await page.locator("#history-lines li.on").count()) >= 1);
  await page.waitForFunction(() => window.__spoken.length >= 2, null, { timeout: 4000 });
  check("reading uses speech synthesis with the original text", (await page.evaluate(() => window.__spoken.length)) >= 2 && (await page.evaluate(() => window.__spoken[0].text)).includes("床前明月光"), await page.evaluate(() => window.__spoken.map((u) => u.text)));
  await page.locator('[data-work="jiangjinjiu"]').click();
  await page.locator('[data-act="read"]').click();
  await page.waitForFunction(() => window.__spoken.some((u) => u.text.includes("枪进酒")), null, { timeout: 4000 });
  check("pronunciation hints affect only the spoken copy", (await page.evaluate(() => window.__spoken.at(-1).text)).includes("枪进酒") && (await page.locator("#history-lines").innerText()).includes("将进酒，杯莫停"));
  check("Dunhuang manuscript is not called Li Bai's autograph", (await page.locator(".history-detail").innerText()).includes("它是抄本，不是李白亲笔"));
  await page.locator('[data-tab="sources"]').click();
  check("the source panel lists licenses and reuse boundaries", (await page.locator(".history-body").innerText()).includes("影像非商业复用须署名") && (await page.locator(".history-body").innerText()).includes("不纳入原图"));
  const count = await page.locator(".history-sources a").count();
  check("the Tang package exposes many verifiable sources", count >= 25, { count });
  await writeFile(path.join(OUT, "history-desktop.png"), await page.screenshot({ type: "png" }));
  await page.locator("#btn-history").click();
  await page.waitForTimeout(250);
  check("leaving history hides its dock and restores the visualization mode", (await page.evaluate(() => window.__app.mode)) === null && (await page.locator(".app-dock-right").evaluate((el) => el.hidden)) === true);
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  mobile.on("pageerror", (e) => errors.push(String(e)));
  mobile.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await mobile.locator("#btn-history").click();
  await selectEra(mobile, "tang");
  await mobile.locator('[data-tab="works"]').click();
  await mobile.locator('[data-work="chunwang"]').click();
  check("mobile reading and source access work", (await mobile.locator("#history-lines").innerText()).includes("国破山河在") && (await mobile.locator('[data-act="read"]').isVisible()));
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check("mobile history layout has no horizontal overflow", overflow === false);
  await writeFile(path.join(OUT, "history-mobile.png"), await mobile.screenshot({ type: "png" }));
  await mobile.close();
  const fallback = await browser.newPage({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });
  await fallback.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: undefined });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: undefined });
  });
  await fallback.goto(base, { waitUntil: "networkidle" });
  await fallback.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await fallback.locator("#btn-history").click();
  await selectEra(fallback, "tang");
  await fallback.locator('[data-tab="works"]').click();
  await fallback.locator('[data-work="jingyesi"]').click();
  check("unsupported speech browsers disable reading and explain the fallback", await fallback.locator('[data-act="read"]').count() === 0
    && (await fallback.locator(".history-audio button[disabled]").innerText()).includes("无可用朗读语音")
    && (await fallback.locator(".history-reading").innerText()).includes("请换用支持中文语音的浏览器，或直接阅读原文"));
  await fallback.close();
  check("history acceptance has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-red.json" : "history-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

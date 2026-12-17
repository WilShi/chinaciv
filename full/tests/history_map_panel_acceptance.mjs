// Gate: era historical-map panel acceptance. The panel shows the era's sourced map as a large
// illustration (NOT georeferenced), updates on era switch, collapses, and opens a keyboard-safe lightbox.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-map-panel");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
const manifest = JSON.parse(await readFile(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
const goEra = async (page, id) => { const i = manifest.eras.indexOf(id); await page.locator("#history-timeline").evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }, i); await page.waitForTimeout(700); };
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
  check("era map panel is present on entering history mode", await page.locator(".history-map-panel").count() === 1);
  await goEra(page, "tang");
  check("map-era panel shows the sourced historical map large", await page.locator(".history-map-panel-img img").count() === 1 && await page.locator(".history-map-panel-img img").evaluate((im) => im.complete && im.naturalWidth > 0));
  check("panel carries caption, credit and a non-georeferenced notice", (await page.locator(".history-map-panel").innerText()).includes("仅作示意") && (await page.locator(".history-map-panel").innerText()).includes("非配准") && (await page.locator(".history-map-panel-credit a").count()) >= 1);
  await page.screenshot({ type: "png", path: path.join(OUT, "era-map-panel-tang.png") });
  await page.locator("[data-map-full]").first().click();
  check("lightbox opens as an aria-modal dialog with the map", await page.locator(".history-map-lightbox").count() === 1 && await page.locator(".history-map-lightbox").getAttribute("aria-modal") === "true" && await page.locator(".history-map-lightbox img").evaluate((im) => im.complete && im.naturalWidth > 0));
  await page.screenshot({ type: "png", path: path.join(OUT, "era-map-lightbox.png") });
  await page.keyboard.press("Escape");
  check("Escape closes the lightbox", await page.locator(".history-map-lightbox").count() === 0);
  await page.locator("[data-map-collapse]").click();
  check("panel collapses to its header", await page.locator(".history-map-panel.collapsed").count() === 1 && await page.locator(".history-map-panel-body").isHidden());
  await page.locator("[data-map-collapse]").click();
  check("panel expands again", await page.locator(".history-map-panel.collapsed").count() === 0);
  const before = await page.locator(".history-map-panel-img img").getAttribute("src");
  await goEra(page, "western-han");
  const after = await page.locator(".history-map-panel-img img").getAttribute("src");
  check("switching era swaps the panel to that era's map", before !== after && after.includes("western-han"));
  await goEra(page, "xia");
  check("schematic era shows an honest no-fabricated-map note", (await page.locator(".history-map-panel").innerText()).includes("不虚构疆域") && await page.locator(".history-map-panel-img").count() === 0);
  await page.locator("[data-map-collapse]").focus();
  await page.keyboard.press("Enter");
  check("collapse control is keyboard activatable", await page.locator(".history-map-panel.collapsed").count() === 1);
  check("no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-map-panel-red.json" : "history-map-panel-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

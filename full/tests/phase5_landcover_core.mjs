// Shared Chromium lifecycle for the Phase 5F–5S/5U/5V/5W land-cover acceptance stages.
// Stage modules retain their historical, phase-specific contract assertions.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCityAcceptance } from "./phase5_landcover_city.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});

export async function runLandcoverAcceptance(config, stageRun) {
  const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress");
  const results = [], captures = new Map(), errors = [], failedRequests = [];
  const check = (name, ok, evidence = null) => {
    results.push({ name, pass: !!ok, evidence });
    if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
  };
  const port = await freePort();
  const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  let browser, failure = null, extra = {};
  const watch = (page) => {
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
  };
  const jpeg = async (page, name) => {
    const body = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
    captures.set(name, body);
    return body;
  };
  async function search(page, q) {
    await page.locator("#search-input").fill(q);
    await page.locator("#search-input").press("Enter");
    await page.waitForTimeout(950);
  }
  async function closeCity(page) {
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  const cityAcceptance = createCityAcceptance(config, { check, search, closeCity, jpeg });
  try {
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(); watch(page);
    for (let i = 0; i < 60; i++) {
      try { const r = await page.request.get(base); if (r.ok()) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    await page.goto(base, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
    // Phase 6B made these requests lazy. Restore the historical eager-data test boundary without changing
    // production loading, then run every original stage assertion against the same shared promises.
    await page.evaluate(async () => { await Promise.all([window.__app.loadData("admin_areas"), window.__app.loadData("land_cover")]); });
    extra = await stageRun({ browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests }) || {};
    if (results.length !== config.expectedAssertions) {
      throw new Error(`${config.label} assertion inventory changed: expected ${config.expectedAssertions}, observed ${results.length}`);
    }
  } catch (error) {
    failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
  } finally {
    await mkdir(OUT, { recursive: true });
    const saved = [];
    if (!failure) {
      for (const [name, body] of captures) {
        await writeFile(path.join(OUT, name), body);
        saved.push({ file: name, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex") });
      }
    }
    const report = {
      phase: config.label, browser: browser?.version() || null,
      assertions: results.length, passed: results.filter((r) => r.pass).length,
      failed: results.filter((r) => !r.pass).length, failure,
      consoleErrors: errors, failedRequests, ...(["5s", "5u"].includes(config.phase) ? { contrast: extra.contrast || [] } : {}),
      expectedAssertions: config.expectedAssertions,
      assertionInventoryPreserved: results.length === config.expectedAssertions,
      ...(extra.finalFrames ? { finalFrames: extra.finalFrames } : {}),
      sharedRunner: "phase5_landcover_core.mjs",
      jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
    };
    await writeFile(path.join(OUT, `phase${config.phase}-browser-report.json`), JSON.stringify(report, null, 2) + "\n");
    console.log(`${config.label} Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${report.browser}`);
    await browser?.close(); server.kill("SIGTERM");
  }
}

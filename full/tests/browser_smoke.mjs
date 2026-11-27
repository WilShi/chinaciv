// Real Chromium/Playwright acceptance for Phase 1, including advanced modules and dev pages.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: !!ok, evidence });
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [], failedRequests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
  for (let i = 0; i < 60; i++) {
    try { const r = await page.request.get(base); if (r.ok()) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("main title and China brand", (await page.title()).includes("中华方略图"));
  check("all extension groups install", await page.evaluate(() => window.__app.extensions.length === 3), await page.evaluate(() => window.__app.extensions));
  check("34 provinces plus boundary", await page.evaluate(() => window.__app.data.world.states.length === 34 && window.__app.data.world.geography.length === 35));
  check("80 Natural Earth cities", await page.evaluate(() => window.__app.data.cities.length === 80));
  const physical = await page.evaluate(() => {
    const w = window.__app.data.world;
    return {
      ...w.physical,
      waterClasses: [...new Set(w.water)],
      reliefClasses: [...new Set(w.relief.filter((v) => v != null))],
      negativeDepths: w.elev.filter((v, i) => v != null && w.water[i] && v < 0).length,
      nullDepths: w.elev.filter((v, i) => v == null && w.water[i]).length,
      riverPointsValid: w.rivers.every((r) => r.pts.length >= 4 && r.pts.length % 2 === 0 && r.pts.every(Number.isFinite)),
      riverSources: w.rivers.every((r) => r.source === "natural_earth_hydro"),
      lakeNames: [...new Set(w.lake_names.filter(Boolean))],
    };
  });
  check("all land cells have real ETOPO elevation", physical.land_with_elevation === physical.land_cells && physical.land_cells > 5000, physical);
  check("water has negative ETOPO depths and honest null coverage", physical.negativeDepths === physical.water_with_depth && physical.nullDepths > 0, physical);
  check("water and relief classes are real and separated", [0, 1, 2, 3].every((v) => physical.waterClasses.includes(v)) && [0, 1, 2, 3].every((v) => physical.reliefClasses.includes(v)), physical);
  check("Natural Earth lake names and river geometry load", physical.lakeNames.includes("青海湖") && physical.river_parts > 0 && physical.riverPointsValid && physical.riverSources, physical);
  check("land cover remains explicitly uningested", physical.land_cover_status === "not_ingested_esa_worldcover");
  const pixels = await page.locator("#map").evaluate((cv) => {
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set(); let nonblank = 0;
    for (let i = 0; i < d.length; i += 1600) { colors.add(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`); if (d[i + 3] && (d[i] || d[i + 1] || d[i + 2])) nonblank++; }
    return { uniqueColors: colors.size, nonblank };
  });
  check("Canvas map is nonblank and colourful", pixels.uniqueColors > 30 && pixels.nonblank > 100, pixels);
  check("South China Sea inset drawn", await page.locator("#map").getAttribute("data-inset") === "rendered");
  await mkdir(path.join(ROOT, "docs", "screenshots"), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, "docs", "screenshots", "phase2-home.png") });

  const scale0 = await page.evaluate(() => window.__app.cam.scale);
  await page.keyboard.press("+"); await page.waitForTimeout(300);
  check("zoom control changes real camera", await page.evaluate((s) => window.__app.cam.scale > s, scale0));
  await page.keyboard.press("0"); await page.waitForTimeout(900);
  check("0 resets to the home view", await page.evaluate(() => Math.abs(window.__app.cam.scale - window.__app.cam.fitScale) / window.__app.cam.fitScale < 0.01));
  const x0 = await page.evaluate(() => window.__app.cam.x);
  await page.keyboard.down("ArrowRight"); await page.waitForTimeout(300); await page.keyboard.up("ArrowRight"); await page.waitForTimeout(150);
  check("keyboard pan changes real camera", await page.evaluate((x) => Math.abs(window.__app.cam.x - x) > 1, x0));
  await page.evaluate(() => window.__app.home()); await page.waitForTimeout(900);

  for (const id of ["gdp", "population", "city_population"]) {
    await page.locator(`#lens-quick [data-id="${id}"]`).click(); await page.waitForTimeout(250);
    check(`lens ${id} switches`, await page.evaluate((id) => window.__app.state.lens?.id === id, id));
    check(`lens ${id} legend is visible`, await page.locator("#legend").isVisible());
  }
  await page.locator('#lens-quick [data-id=""]').click();
  check("six full-grid lenses are available", await page.evaluate(() => window.__app.data.lenses.lenses.length === 6));
  for (const id of ["elevation", "water_depth", "relief"]) {
    await page.locator("#btn-lenses").click();
    await page.locator(`#lens-picker [data-id="${id}"]`).click(); await page.waitForTimeout(400);
    check(`physical lens ${id} switches through grouped picker`, await page.evaluate((id) => window.__app.state.lens?.id === id, id));
    check(`physical lens ${id} documents null coverage`, (await page.locator("#legend").innerText()).includes("null"));
  }
  await page.locator('#lens-quick [data-id=""]').click();

  async function hoverCell(cell) {
    await page.evaluate((cell) => {
      const app = window.__app, x = app.w.grid.cx(cell), y = app.w.grid.cy(cell);
      app.flyTo(x, y, Math.max(2.2, app.cam.fitScale * 10), 0);
    }, cell);
    await page.waitForFunction(() => !window.__app.cam.moving, null, { timeout: 10000 });
    await page.waitForTimeout(250);
    const point = await page.evaluate((cell) => window.__app.cam.toScreen(window.__app.w.grid.cx(cell), window.__app.w.grid.cy(cell)), cell);
    await page.mouse.move(point[0], point[1]); await page.waitForTimeout(200);
    return page.locator("#tooltip").innerText();
  }
  const highlandCell = await page.evaluate(() => {
    const w = window.__app.data.world;
    let best = -1; for (let i = 0; i < w.owner.length; i++) if (w.owner[i] >= 0 && (best < 0 || w.elev_max[i] > w.elev_max[best])) best = i;
    return best;
  });
  const highlandTip = await hoverCell(highlandCell);
  check("real highland tooltip shows ETOPO mean and relief", highlandTip.includes("ETOPO1") && highlandTip.includes("m") && !highlandTip.includes("不是 0 m"), highlandTip);
  const highlandPixels = await page.locator("#map").evaluate((cv) => {
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set(); for (let i = 0; i < d.length; i += 1600) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`);
    return { uniqueColors: colors.size };
  });
  check("highland painted frame is nonuniform", highlandPixels.uniqueColors > 30, highlandPixels);
  await page.screenshot({ path: path.join(ROOT, "docs", "screenshots", "phase2-highland.png") });
  const depthCell = await page.evaluate(() => window.__app.data.world.water.findIndex((w, i) => w === 1 && window.__app.data.world.elev[i] < -1000));
  await page.locator("#btn-lenses").click(); await page.locator('#lens-picker [data-id="water_depth"]').click(); await page.waitForTimeout(400);
  check("water-depth lens changes actual water pixel colours", await page.evaluate((cell) => {
    const app = window.__app, w = app.w;
    const terrain = w.terrainColors[cell];
    return w.rgb[cell].some((v, k) => Math.abs(v - terrain[k]) > 2);
  }, depthCell));
  const depthTip = await hoverCell(depthCell);
  check("real ocean tooltip shows source-derived depth", depthTip.includes("平均水深") && depthTip.includes("ETOPO1"), depthTip);
  await page.screenshot({ path: path.join(ROOT, "docs", "screenshots", "phase2-ocean.png") });
  const lakeCell = await page.evaluate(() => window.__app.data.world.lake_names.findIndex((n) => n === "青海湖"));
  const lakeTip = await hoverCell(lakeCell);
  check("Natural Earth lake is rendered and named in tooltip", lakeTip.includes("青海湖") && lakeTip.includes("ETOPO1"), lakeTip);
  await page.screenshot({ path: path.join(ROOT, "docs", "screenshots", "phase2-lake.png") });
  await page.keyboard.press("0"); await page.waitForTimeout(900);

  async function search(q) {
    await page.locator("#search-input").fill(q); await page.locator("#search-input").press("Enter"); await page.waitForTimeout(950);
  }
  await search("广东");
  check("Chinese province search and exact GDP", await page.locator('[data-gdp="14148890"]').count() === 1);
  check("Chinese province exact census population", await page.locator('[data-population="126012510"]').count() === 1);
  await page.keyboard.press("Escape");
  await search("香港");
  check("Hong Kong missing values shown as null", (await page.locator("#city-panel").innerText()).includes("null / 未覆盖"));
  check("Hong Kong null is not zero", await page.locator('[data-gdp="0"], [data-population="0"]').count() === 0);
  await page.keyboard.press("Escape");
  await search("Shenzhen");
  check("English city search opens reviewed Chinese label", (await page.locator("#city-panel").innerText()).includes("深圳"));
  check("Natural Earth city population exact", await page.locator('[data-city-population="7581000"]').count() === 1);
  await page.locator(".cv-open").click(); await page.waitForTimeout(700);
  check("City View opens with honest data boundary", (await page.locator(".cv-dock").innerText()).includes("待接入"));
  check("City View six retained tabs", await page.locator(".cv-dock [data-tab]").count() === 6);
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");

  await page.locator("#notice-sources").click();
  check("sources dialog opens", await page.locator("#pedia").isVisible());
  const sourceText = await page.locator("#pedia-body").innerText();
  check("all six source bibliographies and checksums visible", ["DataV", "Natural Earth", "GDP", "人口", "ETOPO1", "SHA-256"].every((s) => sourceText.includes(s)));
  check("ETOPO final URL, metres and exact hash are documented", sourceText.includes("d90330fedcd183c5786d4b746636022424bffc8f28cadc7063fffa2ba4a2c0e2") && sourceText.includes("coastwatch.pfeg.noaa.gov/erddap") && sourceText.includes("metres"));
  await page.locator("#pedia [data-close]").click();
  check("sources dialog closes", !(await page.locator("#pedia").isVisible()));
  await page.locator("#btn-share").click();
  check("share dialog preserved", await page.locator("#share-pop").isVisible());
  const sharePixels = await page.evaluate(async () => {
    const { composeImage } = await import("./js/app/share.js");
    const cv = composeImage(window.__app.shareInfo());
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    let nonblank = 0; for (let i = 0; i < d.length; i += 4000) if (d[i + 3]) nonblank++;
    return { width: cv.width, height: cv.height, nonblank };
  });
  check("share image renders a real China map", sharePixels.width === 1600 && sharePixels.height === 900 && sharePixels.nonblank > 1000, sharePixels);
  await page.keyboard.press("Escape");

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(400);
  const advisors = ["energy", "economy", "people", "prosperity", "knowledge", "land", "military", "commerce", "culture", "explorer"];
  for (const id of advisors) {
    await page.locator(`.adv-tabs [data-adv="${id}"]`).click(); await page.waitForTimeout(220);
    const text = await page.locator(".adv-main").innerText();
    check(`advisor ${id} renders without fabricated data`, text.length > 30 && !/Something went wrong|could not load/.test(text));
  }
  await page.locator('.adv-tabs [data-adv="economy"]').click(); await page.waitForTimeout(250);
  check("economy advisor has exact Guangdong GDP", (await page.locator(".adv-main").innerText()).includes("14,148,890 百万 CNY"));
  await page.locator(".adv-close").click();
  check("optional counties contract is explicitly empty", await page.evaluate(async () => (await window.__app.loadCounties()).status === "empty_phase_1"));
  check("extension API exposes static and overlay layers", await page.evaluate(() => window.__app.staticLayers().some((l) => l.id === "china-source-outlines") && !!window.__app.china.inset));
  check("desktop has no JavaScript errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });

  const mobile = await context.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3);
  check("390px mobile map renders without horizontal page overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check("mobile South China Sea inset renders", await mobile.locator("#map").getAttribute("data-inset") === "rendered");
  await mobile.screenshot({ path: path.join(ROOT, "docs", "screenshots", "phase2-mobile.png") });
  await mobile.close();

  const art = await context.newPage({ viewport: { width: 1280, height: 800 } });
  await art.goto(`${base}/dev/art.html`, { waitUntil: "networkidle" });
  await art.waitForFunction(() => document.getElementById("status").textContent.includes("Rendered"));
  check("art gallery renders original modules", await art.locator("canvas").count() >= 40, { canvases: await art.locator("canvas").count() });
  await art.close();

  const trailer = await context.newPage({ viewport: { width: 1280, height: 800 } });
  const trailerErrors = [];
  trailer.on("pageerror", (e) => trailerErrors.push(String(e)));
  trailer.on("console", (m) => { if (m.type() === "error") trailerErrors.push(m.text()); });
  await trailer.goto(`${base}/dev/trailer.html`, { waitUntil: "networkidle" });
  await trailer.waitForFunction(() => window.__trailer?.state.phase === "ready");
  check("trailer maker loads 900-frame China storyboard", await trailer.evaluate(() => window.__trailer.state.phase === "ready"));
  await trailer.evaluate(() => window.__trailer.preview(300));
  check("trailer real frame preview renders", (await trailer.locator("#time").textContent()).startsWith("10.00"));
  const audio = await trailer.evaluate(() => window.__trailer.audio({ save: false }));
  check("original synthesized soundtrack renders", Number.isFinite(audio.lufs) && Number.isFinite(audio.truePeakDb) && audio.masterOk, audio);
  check("trailer has no JavaScript errors", trailerErrors.length === 0, trailerErrors);
  await trailer.close();

  const report = {
    phase: "Phase 2", browser: browser.version(), assertions: results.length, passed: results.filter((r) => r.pass).length,
    failed: results.filter((r) => !r.pass).length, consoleErrors: errors, failedRequests, results,
  };
  await writeFile(path.join(ROOT, "docs", "browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Chromium/Playwright: ${report.passed}/${report.assertions} assertions passed; browser ${report.browser}`);
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}

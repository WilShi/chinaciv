// Focused Phase 5G Chromium acceptance. JPEG buffers are persisted only after every assertion passes.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress");
const results = [], captures = new Map();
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
let browser, failure = null;
const errors = [], failedRequests = [];
const watch = (page) => {
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
};
const jpeg = async (page, name) => {
  captures.set(name, await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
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
async function cityAcceptance(page, spec, captureName) {
  await search(page, spec.zh);
  check(`${spec.en} Chinese search selects exact protected Natural Earth/admin identity`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && window.__app.state.selectedCity?.official_city?.adcode === adcode, { id: spec.id, adcode: spec.adcode }));
  const frame = await page.evaluate((id) => {
    const app = window.__app, city = app.data.cities.find((row) => row.id === id), point = app.cam.toScreen(city.x, city.y), canvas = document.getElementById("map");
    return { x: point[0], y: point[1], width: canvas.width, height: canvas.height };
  }, spec.id);
  check(`${spec.en} search frames the real city point`, frame.x >= 0 && frame.y >= 0 && frame.x <= frame.width && frame.y <= frame.height, frame);
  await page.locator(".cv-open").click();
  await page.waitForSelector(`[data-official-city="${spec.adcode}"]`, { timeout: 10000 });
  await page.locator('[data-tab="landcover"]').click();
  await page.waitForSelector(`[data-city-landcover="${spec.id}"]`, { timeout: 10000 });
  const actual = await page.locator(`[data-city-landcover="${spec.id}"]`).evaluate((el) => ({ cell: Number(el.dataset.cell), valid: Number(el.dataset.validSamples), text: el.innerText }));
  const expected = await page.evaluate((cell) => window.__app.data.land_cover.cells[String(cell)], actual.cell);
  check(`${spec.en} City View land cover equals the current source aggregate`, actual.cell === spec.cell && actual.valid === expected.valid_samples && actual.text.includes("CC BY 4.0") && actual.text.includes("不是行政市") && actual.text.includes("上海/江苏/浙江/安徽/山东"), { actual, expected: { valid_samples: expected.valid_samples, class_shares: expected.class_shares } });
  if (spec.valid) check(`${spec.en} protected baseline samples/tree share did not regress`, actual.valid === spec.valid && await page.locator('[data-city-cover-class="10"]').getAttribute("data-share") === String(spec.tree), actual);
  check(`${spec.en} City View has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (captureName) await jpeg(page, captureName);
  await closeCity(page);
  await search(page, spec.en);
  if (spec.englishProvince) {
    const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, province: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips }));
    check(`${spec.en} English search preserves the existing same-name province path`, selected.city === null && selected.province === spec.adcode, selected);
  } else {
    const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, adcode: window.__app.state.selectedCity?.official_city?.adcode || null }));
    check(`${spec.en} English search retains the same city and adcode`, selected.city === spec.id && selected.adcode === spec.adcode, selected);
  }
  await page.keyboard.press("Escape");
}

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
  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: { cells: d.batches.phase5b_jiangsu_zhejiang.covered_cells, valid: d.batches.phase5b_jiangsu_zhejiang.valid_samples, matched: d.batches.phase5b_jiangsu_zhejiang.matched_samples, noData: d.batches.phase5b_jiangsu_zhejiang.no_data_samples },
      added: { cells: d.batches.phase5f_anhui_shanghai.covered_cells, valid: d.batches.phase5f_anhui_shanghai.valid_samples, matched: d.batches.phase5f_anhui_shanghai.matched_samples, noData: d.batches.phase5f_anhui_shanghai.no_data_samples, newTiles: d.batches.phase5f_anhui_shanghai.new_cache_tile_files },
      shandong: { cells: d.batches.phase5g_shandong.covered_cells, valid: d.batches.phase5g_shandong.valid_samples, matched: d.batches.phase5g_shandong.matched_samples, noData: d.batches.phase5g_shandong.no_data_samples, newTiles: d.batches.phase5g_shandong.new_cache_tile_files },
      phase5fCombined: d.phase_5f_batch.combined_cell_sha256,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5g_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
    };
  });
  check("Phase 5G exact twelve-tile five-province contract loads", contract.status === "partial_phase_5g" && contract.physical === "partial_phase_5g_shanghai_jiangsu_zhejiang_anhui_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,370000" && contract.coverage.tile_count === 12 && contract.coverage.tile_bytes === 1097688262 && contract.coverage.cache_bytes === 1098385954 && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells === 401 && contract.coverage.valid_samples === 11492924 && contract.coverage.matched_samples === 11492924 && contract.coverage.no_data_samples === 0 && contract.coverage.uncovered_cells === 14239 && contract.coverage.covered_cells_delta_from_phase_5f === 119 && contract.coverage.valid_samples_delta_from_phase_5f === 3651571, contract);
  check("Phase 5B/5F baselines and Shandong batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.added.cells === 134 && contract.added.valid === 3252912 && contract.added.matched === 3252912 && contract.added.noData === 0 && contract.phase5fCombined === "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" && contract.shandong.cells > 0 && contract.shandong.valid > 0 && contract.base.valid + contract.added.valid + contract.shandong.valid === contract.coverage.valid_samples && contract.base.matched + contract.added.matched + contract.shandong.matched === contract.coverage.matched_samples && contract.nullOutside, { base: contract.base, added: contract.added, shandong: contract.shandong, coverage: contract.coverage });
  check("three new Shandong source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N36E114_Map.tif", "504166402d3e171b3ee91b8a938246ab69e2755191ffa2867a28eb5e78953850"], ["ESA_WorldCover_10m_2021_v200_N36E117_Map.tif", "d399d6fa767195388143a0bd48f2fd69d830e39d081a6f2524f06d413334c466"], ["ESA_WorldCover_10m_2021_v200_N36E120_Map.tif", "e20e9438176922e5fc9d9342f4adf8908f0d4c3a02b27376836a552675db31e7"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, five provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/山东") && advisor.includes("Phase 5F") && await page.locator("[data-landcover-province]").count() === 5 && await page.locator("[data-city-landcover]").count() === 6, advisor.slice(0, 1800));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes all new tile hashes and three cache additions", await page.locator("[data-added-cover-tile]").count() === 3 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "3" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real five-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5g-landcover-desktop.jpg");
  await page.locator(".adv-close").click();

  const specs = [
    { zh: "济南", en: "Jinan", id: "ne-1159151379", adcode: "370100", cell: 7043, valid: 37715, tree: 0.23887048 },
    { zh: "青岛", en: "Qingdao", id: "ne-1159149917", adcode: "370200", cell: 7172, valid: 16667, tree: 0.19613608 },
    { zh: "上海", en: "Shanghai", id: "ne-1159151605", adcode: "310000", cell: 8885, valid: 34908, tree: 0.13323593, englishProvince: true },
    { zh: "合肥", en: "Hefei", id: "ne-1159149793", adcode: "340100", cell: 8753, valid: 35660, tree: 0.20504767 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5g-${spec.en.toLowerCase()}-cityview.jpg`);
  const portGuard = await page.evaluate(() => {
    const app = window.__app, p = app.data.infrastructure.ports.find((row) => row.id === "nbs16-25-ningbo_zhoushan");
    return { tons: p.tons, values: [p.coordinates, p.x, p.y, p.cell, p.province_id], glyphs: app.mapArt.model.ports.length };
  });
  check("Ningbo city point is not used as Ningbo-Zhoushan port location", portGuard.tons === 1377090000 && portGuard.values.every((v) => v === null) && portGuard.glyphs === 0, portGuard);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("390px mobile initial map has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  for (const spec of [specs[0], specs[5]]) await cityAcceptance(mobile, spec, `phase5g-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
  process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const saved = [];
  if (!failure) {
    for (const [name, body] of captures) {
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length });
    }
  }
  const report = { phase: "Phase 5G", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results };
  await writeFile(path.join(OUT, "phase5g-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5G Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${report.browser}`);
  await browser?.close();
  server.kill("SIGTERM");
}

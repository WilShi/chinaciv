// Focused Phase 5P real-Chromium acceptance. JPEGs persist only after every assertion passes.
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
const jpeg = async (page, name) => captures.set(name, await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
async function search(page, q) {
  await page.locator("#search-input").fill(q);
  await page.locator("#search-input").press("Enter");
  await page.waitForTimeout(850);
}
async function closeCity(page) {
  await page.keyboard.press("Escape"); await page.waitForTimeout(250);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
}
async function cityAcceptance(page, spec, captureName) {
  await search(page, spec.zh);
  check(`${spec.en} Chinese search selects exact Natural Earth/admin identity`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (window.__app.state.selectedCity?.official_city?.adcode || null) === adcode, { id: spec.id, adcode: spec.adcode }));
  const frame = await page.evaluate((id) => {
    const app = window.__app, city = app.data.cities.find((row) => row.id === id), point = app.cam.toScreen(city.x, city.y), canvas = document.getElementById("map");
    return { x: point[0], y: point[1], width: canvas.width, height: canvas.height };
  }, spec.id);
  check(`${spec.en} search frames the real city point`, frame.x >= 0 && frame.y >= 0 && frame.x <= frame.width && frame.y <= frame.height, frame);
  await page.locator(".cv-open").click();
  await page.waitForSelector(".cv-name", { timeout: 10000 });
  if (spec.adcode) await page.waitForSelector(`[data-official-city="${spec.adcode}"]`, { timeout: 10000 });
  else check(`${spec.en} keeps unreviewed administrative-city indicators absent`, await page.locator("[data-official-city]").count() === 0);
  await page.locator('[data-tab="landcover"]').click();
  await page.waitForSelector(`[data-city-landcover="${spec.id}"]`, { timeout: 10000 });
  const actual = await page.locator(`[data-city-landcover="${spec.id}"]`).evaluate((el) => ({ cell: Number(el.dataset.cell), valid: Number(el.dataset.validSamples), text: el.innerText }));
  const expected = await page.evaluate((cell) => window.__app.data.land_cover.cells[String(cell)], actual.cell);
  check(`${spec.en} City View land cover equals the current source aggregate`, actual.cell === spec.cell && actual.valid === expected.valid_samples && actual.valid > 0 && actual.text.includes("CC BY 4.0") && actual.text.includes("不是行政市") && actual.text.includes("上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆"), { actual, expected: { valid_samples: expected.valid_samples, class_shares: expected.class_shares } });
  if (spec.valid) check(`${spec.en} protected samples/tree share are exact`, actual.valid === spec.valid && await page.locator('[data-city-cover-class="10"]').getAttribute("data-share") === String(spec.tree), actual);
  check(`${spec.en} City View has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (captureName) await jpeg(page, captureName);
  await closeCity(page);
  await search(page, spec.en);
  check(`${spec.en} English search retains the same city and reviewed adcode state`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (window.__app.state.selectedCity?.official_city?.adcode || null) === adcode, { id: spec.id, adcode: spec.adcode }));
  await page.keyboard.press("Escape");
}
function parseColor(value) {
  const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? m.slice(1, 4).map(Number) : null;
}
function luminance(rgb) {
  const c = rgb.map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
async function lensContrast(page, label) {
  const styles = await page.locator("[data-tree-lens], [data-relief]").evaluateAll((buttons) => buttons.map((button) => {
    const s = getComputedStyle(button), r = button.getBoundingClientRect();
    return { text: button.textContent, classes: button.className, color: s.color, background: s.backgroundImage, fontSize: s.fontSize, width: r.width, height: r.height, visible: !!(r.width && r.height) };
  }));
  const ratios = styles.flatMap((s) => {
    const fg = parseColor(s.color), stops = [...s.background.matchAll(/rgba?\(\d+,\s*\d+,\s*\d+(?:\)[^,]*)?/g)].map((m) => parseColor(m[0])).filter(Boolean);
    return fg && stops.length >= 2 ? stops.slice(0, 2).map((bg) => contrast(fg, bg)) : [];
  });
  check(`${label} both land lens buttons retain high contrast`, styles.length === 2 && styles.every((s) => s.visible && s.classes.split(/\s+/).includes("adv-lensbtn") && s.background.includes("linear-gradient") && parseFloat(s.fontSize) >= 12 && s.width >= 44 && s.height >= 24) && ratios.length === 4 && Math.min(...ratios) >= 5.53, { styles, ratios });
  check(`${label} land advisor has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  return Math.min(...ratios);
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
    const ids = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan"];
    const historical = new Set(ids.flatMap((id) => Object.keys(d.batches[id].cells)));
    const chongqingCells = Object.keys(d.batches.phase5p_chongqing.cells);
    const overlap = chongqingCells.filter((cell) => historical.has(cell)).length;
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status, provinces: d.province_adcodes, coverage: d.coverage,
      batches: Object.fromEntries([...ids, "phase5p_chongqing"].map((id) => [id, { cells: d.batches[id].covered_cells, valid: d.batches[id].valid_samples, matched: d.batches[id].matched_samples, noData: d.batches[id].no_data_samples }])),
      phase5oBase: d.phase_5p_batch.base_cell_sha256, overlap, geometry: d.phase_5p_batch, hainanGeometry: d.phase_5o_batch,
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
      eagerAlmanacCoverage: app.data.world.land_cover.coverage.covered_cells === d.coverage.covered_cells,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5p_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
    };
  });
  const allBatches = Object.values(contract.batches);
  check("Phase 5P exact forty-four-tile fourteen-province contract loads", contract.status === "partial_phase_5p" && contract.physical === "partial_phase_5p_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing" && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000,450000,460000,500000" && contract.coverage.tile_count === 44 && contract.coverage.tile_bytes === 3280722679 && contract.coverage.cache_bytes === 3281436630 && contract.coverage.cache_bytes <= 4294967296 && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 1294 && contract.coverage.valid_samples > 39107935 && contract.coverage.matched_samples >= contract.coverage.valid_samples && contract.coverage.no_data_samples >= 9414 && contract.coverage.no_data_only_cells >= 10 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, contract);
  check("all eleven historical batches plus Chongqing add exactly and overlap only accumulates", contract.phase5oBase === "ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22" && contract.batches.phase5b_jiangsu_zhejiang.valid === 4588441 && contract.batches.phase5f_anhui_shanghai.valid === 3252912 && contract.batches.phase5g_shandong.valid === 3651571 && contract.batches.phase5h_jiangxi.valid === 3516230 && contract.batches.phase5i_fujian.valid === 2590293 && contract.batches.phase5j_henan.valid === 3718862 && contract.batches.phase5k_hubei.valid === 4047096 && contract.batches.phase5l_hunan.valid === 4465959 && contract.batches.phase5m_guangdong.valid === 3687944 && contract.batches.phase5n_guangxi.valid === 4848672 && contract.batches.phase5o_hainan.valid === 739955 && contract.batches.phase5p_chongqing.valid > 0 && allBatches.reduce((n, b) => n + b.valid, 0) === contract.coverage.valid_samples && allBatches.reduce((n, b) => n + b.matched, 0) === contract.coverage.matched_samples && contract.coverage.covered_cells_delta_from_phase_5o === contract.batches.phase5p_chongqing.cells - contract.overlap && contract.coverage.valid_samples_delta_from_phase_5o === contract.coverage.valid_samples - 39107935 && contract.nullOutside, { batches: contract.batches, overlap: contract.overlap });
  check("full Chongqing geometry has four published tiles and Hainan no-data remains explicit", contract.geometry.source_polygon_count === 5 && contract.geometry.source_ring_count === 5 && contract.geometry.source_vertex_count === 590 && contract.geometry.full_geometry_retained === true && contract.geometry.cropped_for_download_reduction === false && contract.geometry.theoretical_intersecting_tile_count === 4 && contract.geometry.unpublished_no_data_tiles.length === 0 && contract.geometry.unpublished_no_data_polygon_indices.length === 0 && contract.hainanGeometry.source_polygon_count === 133 && contract.hainanGeometry.unpublished_no_data_tiles.length === 3 && contract.hainanGeometry.unpublished_no_data_polygon_indices.length === 14, contract.geometry);
  const expectedHashes = [["ESA_WorldCover_10m_2021_v200_N27E105_Map.tif", "d2d2cb358b348eb540abda1b133de6b31192b6f845fc301c7e18821431a7091e"], ["ESA_WorldCover_10m_2021_v200_N30E105_Map.tif", "9c0aa8a2af23745510c2d9cedaf6028e8e591262bc988fd8094d2bcdfeb16290"]];
  check("two new Chongqing source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify(expectedHashes), contract.addedHashes);
  check("nationwide admin geometry, county nulls and eager Almanac coverage are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty && contract.eagerAlmanacCoverage, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(250);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(300);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, fourteen provinces and additive Chongqing batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆") && advisor.includes("Phase 5O 合并后的42个tile、1,294个网格/39,107,935个有效样本") && advisor.includes("新增2个官方tile") && await page.locator("[data-landcover-province]").count() === 14 && await page.locator("[data-city-landcover]").count() === 26, advisor.slice(0, 3200));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes two new tile hashes", await page.locator("[data-added-cover-tile]").count() === 2 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "2" && JSON.stringify(tileEvidence) === JSON.stringify(expectedHashes), tileEvidence);
  const hainanAdmin = await page.locator("[data-hainan-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.hainanAdminAnchor, cell: row.dataset.cell, valid: row.dataset.validSamples })));
  check("Land advisor separates Sanya admin anchor from Sansha no-cell semantics", hainanAdmin.length === 2 && Number(hainanAdmin.find((r) => r.adcode === "460200").cell) === 13862 && Number(hainanAdmin.find((r) => r.adcode === "460200").valid) > 0 && hainanAdmin.find((r) => r.adcode === "460300").cell === "" && hainanAdmin.find((r) => r.adcode === "460300").valid === "" && advisor.includes("三沙460300保持cell=null、land_cover=null"), hainanAdmin);
  const chongqingAdmin = await page.locator("[data-chongqing-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.chongqingAdminAnchor, cell: row.dataset.cell, valid: row.dataset.validSamples })));
  check("Land advisor uses only real Chongqing direct-county representative cells", chongqingAdmin.length === 2 && Number(chongqingAdmin.find((r) => r.adcode === "500103").cell) === 9829 && Number(chongqingAdmin.find((r) => r.adcode === "500101").cell) === 9344 && chongqingAdmin.every((r) => Number(r.valid) > 0) && advisor.includes("父级直接为重庆市500000") && advisor.includes("不虚构地级层级"), chongqingAdmin);
  const contrasts = []; contrasts.push(await lensContrast(page, "desktop"));
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(400);
  check("tree lens uses real fourteen-province shares and protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && [9829, 9344, 13254, 13862].every((cell) => window.__app.state.lens.values[cell] === window.__app.data.land_cover.cells[String(cell)].class_shares["10"]) && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5p-landcover-desktop.jpg");
  await page.locator("[data-relief]").click(); await page.waitForTimeout(300);
  check("second land button activates the real relief lens", await page.evaluate(() => window.__app.state.lens?.id === "relief"));
  await page.locator(".adv-close").click();

  async function explorerCounty(code, query, captureName = null) {
    await page.locator("#btn-advisors").click(); await page.waitForTimeout(220);
    await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(220);
    await page.locator("[data-level]").selectOption("counties");
    await page.locator("[data-query]").fill(query);
    check(`Explorer isolates real ${code} direct county`, await page.locator(".adv-main [data-id]").count() === 1 && await page.locator(`.adv-main [data-id="${code}"]`).count() === 1);
    await page.locator(`.adv-main [data-id="${code}"]`).click(); await page.waitForTimeout(450);
    check(`Explorer ${code} selects and frames real administrative geometry`, await page.evaluate((adcode) => window.__app.state.selectedAdminArea?.adcode === adcode && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "500000" && window.__app.state.selectedAdminArea?.province_id === "500000" && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === adcode, code));
    check(`${code} administrative detail has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (captureName) await jpeg(page, captureName);
    await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  }
  for (const [county, query, capture] of [["500103", "渝中", "phase5p-yuzhong-explorer.jpg"], ["500101", "万州", "phase5p-wanzhou-explorer.jpg"]]) {
    await explorerCounty(county, query, capture);
    await search(page, county);
    check(`${county} resolves county→direct municipality without an invented prefecture`, await page.evaluate((county) => window.__app.state.selectedAdminArea?.adcode === county && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "500000" && window.__app.state.selectedAdminArea?.province_id === "500000" && !window.__app.data.admin_areas.areas.some((row) => row.adcode === "500100") && document.getElementById("map").dataset.adminSelection === county, county));
  }
  await search(page, "460300");
  check("Sansha retains explicit no-representative-cell and null land-cover semantics", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "460300" && window.__app.state.selectedAdminArea?.cell === null && window.__app.state.selectedAdminArea?.representative_point_source === "datav_point_no_cell" && window.__app.state.selectedAdminArea?.source_vertex_count === 599 && window.__app.state.selectedAdminArea?.land_cover === null && document.getElementById("map").dataset.adminSelection === "460300"));
  await jpeg(page, "phase5p-sansha-explorer.jpg");
  const specs = [
    { zh: "重庆", en: "Chongqing", id: "ne-1159151327", adcode: "500000", cell: 9829, valid: 34788, tree: 0.67580775 },
    { zh: "万州", en: "Wanzhou", id: "ne-1159146887", adcode: null, cell: 9344, valid: 34868, tree: 0.85201331 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5p-${spec.en.toLowerCase()}-cityview.jpg`);
  const portGuard = await page.evaluate(() => {
    const app = window.__app, p = app.data.infrastructure.ports.find((row) => row.id === "nbs16-25-ningbo_zhoushan");
    return { tons: p.tons, values: [p.coordinates, p.x, p.y, p.cell, p.province_id], glyphs: app.mapArt.model.ports.length };
  });
  check("Ningbo city point is not used as Ningbo-Zhoushan port location", portGuard.tons === 1377090000 && portGuard.values.every((v) => v === null) && portGuard.glyphs === 0, portGuard);

  await search(page, "乌鲁木齐");
  await page.locator(".cv-open").click(); await page.waitForSelector(".cv-name");
  await page.locator('[data-tab="landcover"]').click(); await page.waitForSelector("[data-city-landcover-null]");
  check("uncovered Urumqi City View remains null rather than zero", (await page.locator("[data-city-landcover-null]").innerText()).includes("不是 0") && await page.evaluate(() => window.__app.data.land_cover.cells["4181"] === undefined && window.__app.data.world.cover[4181] === null));
  await closeCity(page);

  await page.locator("#btn-pedia").click(); await page.waitForTimeout(180);
  await page.locator('[data-page="高级模块"]').click();
  const almanac = await page.locator("#pedia-body").innerText();
  check("Almanac preserves Phase 5O history and reports current Chongqing evidence", almanac.includes("Phase 5O 海南批次") && almanac.includes("42个tile、1,294个有样本网格、39,107,935个有效样本") && almanac.includes("Phase 5P 重庆批次") && almanac.includes(`${contract.coverage.covered_cells}个有样本网格`) && almanac.includes("重庆") && almanac.includes("万州") && almanac.includes("500103") && almanac.includes("三沙"), almanac.slice(-8000));
  check("Almanac has no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator("#pedia [data-close]").click();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("390px mobile initial map has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.locator("#btn-advisors").click(); await mobile.waitForTimeout(250);
  await mobile.locator('.adv-tabs [data-adv="land"]').click(); await mobile.waitForTimeout(300);
  await mobile.locator("[data-tree-lens]").scrollIntoViewIfNeeded();
  contrasts.push(await lensContrast(mobile, "390px mobile"));
  await mobile.locator("[data-tree-lens]").click(); await mobile.waitForTimeout(300);
  check("390px mobile tree lens activates without overflow", await mobile.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && document.documentElement.scrollWidth <= innerWidth + 1));
  await jpeg(mobile, "phase5p-mobile-landcover.jpg");
  await mobile.locator(".adv-close").click();
  for (const spec of specs) await cityAcceptance(mobile, spec, `phase5p-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  var finalContrasts = contrasts;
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
  const report = { phase: "Phase 5P", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, contrast: finalContrasts || [], jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results };
  await writeFile(path.join(OUT, "phase5p-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5P Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${report.browser}`);
  await browser?.close();
  server.kill("SIGTERM");
}

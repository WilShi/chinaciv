// Focused Phase 5S real-Chromium acceptance. JPEGs persist only after every assertion passes.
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
  check(`${spec.en} City View land cover equals the current source aggregate`, actual.cell === spec.cell && actual.valid === expected.valid_samples && actual.valid > 0 && actual.text.includes("CC BY 4.0") && actual.text.includes("不是行政市") && actual.text.includes("上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南"), { actual, expected: { valid_samples: expected.valid_samples, class_shares: expected.class_shares } });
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
  // Phase 6B deliberately removed these two eager requests. Preserve the exact Phase 5S assertions by
  // awaiting the same shared on-demand loader before inspecting their historical data contract.
  await page.evaluate(async () => { await Promise.all([window.__app.loadData("admin_areas"), window.__app.loadData("land_cover")]); });
  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const ids = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou"];
    const historical = new Set(ids.flatMap((id) => Object.keys(d.batches[id].cells)));
    const yunnanCells = Object.keys(d.batches.phase5s_yunnan.cells);
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status, provinces: d.province_adcodes, coverage: d.coverage,
      batches: Object.fromEntries([...ids, "phase5s_yunnan"].map((id) => [id, { cells: d.batches[id].covered_cells, valid: d.batches[id].valid_samples, matched: d.batches[id].matched_samples, noData: d.batches[id].no_data_samples }])),
      phase5rBase: d.phase_5s_batch.base_cell_sha256, overlap: yunnanCells.filter((cell) => historical.has(cell)).length,
      geometry: d.phase_5s_batch, guizhouGeometry: d.phase_5r_batch, sichuanGeometry: d.phase_5q_batch, hainanGeometry: d.phase_5o_batch,
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
      eagerAlmanacCoverage: app.data.world.land_cover.coverage.covered_cells === d.coverage.covered_cells,
      tiers: d.cache_tiers, rebuild: d.rebuild,
      tiles: d.coverage.tiles.map((t) => ({ file: t.file, tier: t.cache_tier, sha: t.sha256, samples: t.samples })),
    };
  });
  const allBatches = Object.values(contract.batches);
  check("Phase 5S exact 58-tile seventeen-province layered contract loads", contract.status === "partial_phase_5s" && contract.physical.endsWith("_yunnan") && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000,450000,460000,500000,510000,520000,530000" && contract.coverage.tile_count === 58 && contract.coverage.tile_bytes === 4518836689 && contract.coverage.primary_cache_bytes === 4185470937 && contract.coverage.extension_cache_bytes === 334086821 && contract.coverage.cache_bytes === 4519557758 && contract.coverage.primary_cache_bytes <= 4294967296 && contract.coverage.extension_cache_bytes <= 1073741824 && contract.coverage.cache_bytes <= 5368709120 && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 1786 && contract.coverage.valid_samples > 55118392 && contract.coverage.matched_samples >= contract.coverage.valid_samples && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, { status: contract.status, coverage: contract.coverage });
  check("all fourteen historical batches plus Yunnan add exactly", contract.phase5rBase === "21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0" && contract.batches.phase5b_jiangsu_zhejiang.valid === 4588441 && contract.batches.phase5f_anhui_shanghai.valid === 3252912 && contract.batches.phase5g_shandong.valid === 3651571 && contract.batches.phase5h_jiangxi.valid === 3516230 && contract.batches.phase5i_fujian.valid === 2590293 && contract.batches.phase5j_henan.valid === 3718862 && contract.batches.phase5k_hubei.valid === 4047096 && contract.batches.phase5l_hunan.valid === 4465959 && contract.batches.phase5m_guangdong.valid === 3687944 && contract.batches.phase5n_guangxi.valid === 4848672 && contract.batches.phase5o_hainan.valid === 739955 && contract.batches.phase5p_chongqing.valid === 1776514 && contract.batches.phase5q_sichuan.valid === 10548088 && contract.batches.phase5r_guizhou.valid === 3685855 && contract.batches.phase5s_yunnan.valid > 0 && allBatches.reduce((n, b) => n + b.valid, 0) === contract.coverage.valid_samples && allBatches.reduce((n, b) => n + b.matched, 0) === contract.coverage.matched_samples && contract.coverage.covered_cells_delta_from_phase_5r === contract.batches.phase5s_yunnan.cells - contract.overlap && contract.coverage.valid_samples_delta_from_phase_5r === contract.coverage.valid_samples - 55118392 && contract.nullOutside, { batches: contract.batches, overlap: contract.overlap });
  check("full Yunnan geometry and all historical geometry audits survive", contract.geometry.source_polygon_count === 1 && contract.geometry.source_ring_count === 1 && contract.geometry.source_vertex_count === 1053 && contract.geometry.full_geometry_retained === true && contract.geometry.cropped_for_download_reduction === false && contract.geometry.theoretical_intersecting_tile_count === 12 && contract.geometry.added_tile_files.length === 4 && contract.geometry.added_tile_bytes === 334084786 && contract.geometry.added_cache_tier === "extension" && contract.geometry.unpublished_no_data_tiles.length === 0 && contract.guizhouGeometry.source_vertex_count === 664 && contract.sichuanGeometry.source_vertex_count === 1187 && contract.hainanGeometry.unpublished_no_data_tiles.length === 3, contract.geometry);
  const expectedNew = {
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif": "69d5fd5c2bd634cfa9acd1a5d983e719a4c223abc619f600d039ae0e34bec5e5",
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif": "95305f00d04af0fc3f4a5caa278a843b836505bdd3f6a192859c218856f8bef4",
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif": "93d716d61771eb16fb459e44caebaebd4e0af487b050d8484dc6ec60a0e9a43d",
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif": "b2cbb0b92d308852cd34208208933b53f2982463d9faf72eec8895e4eb3a0876",
  };
  check("four Yunnan COGs are extension-tier with exact real hashes", Object.entries(expectedNew).every(([file, sha]) => contract.tiles.some((t) => t.file === file && t.tier === "extension" && t.sha === sha)) && contract.tiles.filter((t) => t.tier === "extension").length === 4 && contract.tiles.filter((t) => t.tier === "primary").length === 54, contract.tiles.filter((t) => t.tier === "extension"));
  check("logical tier/rebuild metadata contains no machine absolute path", contract.tiers.map((t) => t.tier).join(",") === "primary,extension" && contract.rebuild.offline.includes("CHINACIV_WORLDCOVER_EXTENSION") && !JSON.stringify({ tiers: contract.tiers, rebuild: contract.rebuild }).includes("/home/"), { tiers: contract.tiers, rebuild: contract.rebuild });
  check("nationwide admin geometry, county nulls and eager Almanac coverage are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty && contract.eagerAlmanacCoverage, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);
  const catalog = await page.evaluate(async () => (await (await fetch("./data/sources.json")).json()).find((s) => s.id === "worldcover_2021"));
  check("source catalog records official URLs, tiers and four real new retrieval entries", catalog.files.length === 61 && catalog.license.includes("CC BY 4.0") && Object.keys(expectedNew).every((file) => catalog.files.some((f) => f.file === file && f.cache_tier === "extension" && f.sha256 === expectedNew[file] && f.retrieved && f.final_url === f.url)) && !JSON.stringify(catalog).includes("/home/"), catalog.files.filter((f) => f.cache_tier === "extension"));

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(250);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(300);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, seventeen provinces and additive Yunnan batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("山东/重庆/四川/贵州/云南") && advisor.includes("Phase 5R 合并后的54个tile、1,786个网格/55,118,392个有效样本") && advisor.includes("新增4个官方tile") && await page.locator("[data-landcover-province]").count() === 17 && await page.locator("[data-city-landcover]").count() === 34, advisor.slice(0, 4000));
  const addedRows = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => ({ file: row.dataset.addedCoverTile, tier: row.dataset.cacheTier, sha: row.dataset.sha256 })));
  check("Land advisor exposes four new extension-tier source tiles", addedRows.length === 4 && addedRows.every((row) => row.tier === "extension" && expectedNew[row.file] === row.sha) && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "4", addedRows);
  const yunnanAdmin = await page.locator("[data-yunnan-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.yunnanAdminAnchor, cell: row.dataset.cell, valid: row.dataset.validSamples })));
  check("Land advisor uses real Kunming and Dali admin cells", yunnanAdmin.length === 2 && Number(yunnanAdmin.find((r) => r.adcode === "530100").cell) === 11405 && Number(yunnanAdmin.find((r) => r.adcode === "532900").cell) === 11278 && yunnanAdmin.every((r) => Number(r.valid) > 0) && advisor.includes("ne-1159151371") && advisor.includes("审核join 530100"), yunnanAdmin);
  const guizhouAdmin = await page.locator("[data-guizhou-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.guizhouAdminAnchor, cell: row.dataset.cell, valid: row.dataset.validSamples })));
  check("Phase 5R Guizhou admin anchors remain intact", guizhouAdmin.length === 2 && Number(guizhouAdmin.find((r) => r.adcode === "520100").cell) === 10927 && Number(guizhouAdmin.find((r) => r.adcode === "520300").cell) === 10439 && guizhouAdmin.every((r) => Number(r.valid) > 0), guizhouAdmin);
  const hainanAdmin = await page.locator("[data-hainan-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.hainanAdminAnchor, cell: row.dataset.cell })));
  check("Sanya and Sansha no-cell semantics remain intact", hainanAdmin.length === 2 && Number(hainanAdmin.find((r) => r.adcode === "460200").cell) === 13862 && hainanAdmin.find((r) => r.adcode === "460300").cell === "" && advisor.includes("三沙460300保持cell=null、land_cover=null"), hainanAdmin);
  const contrasts = []; contrasts.push(await lensContrast(page, "desktop"));
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(400);
  check("tree lens uses real seventeen-province shares and protected values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && [11405, 11278, 10927, 10439, 9457].every((cell) => window.__app.state.lens.values[cell] === window.__app.data.land_cover.cells[String(cell)].class_shares["10"]) && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5s-yunnan-desktop.jpg");
  await page.locator("[data-relief]").click(); await page.waitForTimeout(300);
  check("second land button activates the real relief lens", await page.evaluate(() => window.__app.state.lens?.id === "relief"));
  await page.locator(".adv-close").click();

  async function explorerPrefecture(code, query, captureName) {
    await page.locator("#btn-advisors").click(); await page.waitForTimeout(220);
    await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(220);
    await page.locator("[data-level]").selectOption("prefectures");
    await page.locator("[data-query]").fill(query);
    check(`Explorer isolates real ${code} prefecture`, await page.locator(".adv-main [data-id]").count() === 1 && await page.locator(`.adv-main [data-id="${code}"]`).count() === 1);
    await page.locator(`.adv-main [data-id="${code}"]`).click(); await page.waitForTimeout(450);
    check(`Explorer ${code} selects and frames real Yunnan geometry`, await page.evaluate((adcode) => window.__app.state.selectedAdminArea?.adcode === adcode && window.__app.state.selectedAdminArea?.level === "prefecture" && window.__app.state.selectedAdminArea?.parent_adcode === "530000" && window.__app.state.selectedAdminArea?.province_id === "530000" && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === adcode, code));
    check(`${code} administrative detail has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (captureName) await jpeg(page, captureName);
    await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  }
  for (const [prefecture, county, query, capture] of [["530100", "530102", "昆明", "phase5s-yunnan-explorer.jpg"], ["532900", "532901", "大理", null]]) {
    await explorerPrefecture(prefecture, query, capture);
    await search(page, county);
    check(`${county} resolves county→prefecture→province`, await page.evaluate(({ county, prefecture }) => window.__app.state.selectedAdminArea?.adcode === county && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === prefecture && window.__app.state.selectedAdminArea?.province_id === "530000" && document.getElementById("map").dataset.adminSelection === county, { county, prefecture }));
  }
  await search(page, "460300");
  check("Sansha retains explicit no-cell and null land-cover semantics", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "460300" && window.__app.state.selectedAdminArea?.cell === null && window.__app.state.selectedAdminArea?.representative_point_source === "datav_point_no_cell" && window.__app.state.selectedAdminArea?.source_vertex_count === 599 && window.__app.state.selectedAdminArea?.land_cover === null && document.getElementById("map").dataset.adminSelection === "460300"));

  await search(page, "昆明"); await closeCity(page);
  const mapPoint = await page.evaluate(() => {
    const app = window.__app, city = app.data.cities.find((row) => row.id === "ne-1159151371");
    app.flyTo(city.x, city.y, Math.max(3, app.cam.fitScale * 12), 0);
    return { x: city.x, y: city.y };
  });
  await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(350);
  const screenPoint = await page.evaluate(({ x, y }) => window.__app.cam.toScreen(x, y), mapPoint);
  const cityHit = await page.evaluate(([x, y]) => {
    for (let dy = -180; dy <= 180; dy += 3) for (let dx = -180; dx <= 180; dx += 3) {
      const hit = window.__app.hitCity(x + dx, y + dy);
      if (hit?.id === "ne-1159151371") return { id: hit.id, x: x + dx, y: y + dy };
    }
    return null;
  }, screenPoint);
  check("Kunming Natural Earth map glyph is genuinely hit-testable", cityHit?.id === "ne-1159151371", { screenPoint, cityHit });
  if (cityHit) {
    await page.mouse.click(cityHit.x, cityHit.y); await page.waitForTimeout(350);
    check("clicking the Kunming map glyph selects the real city", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151371"));
  }
  await page.keyboard.press("Escape");

  const specs = [
    { zh: "昆明", en: "Kunming", id: "ne-1159151371", adcode: "530100", cell: 11405, valid: null, tree: null },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, spec.en === "Kunming" ? "phase5s-kunming-cityview.jpg" : null);
  const portGuard = await page.evaluate(() => {
    const app = window.__app, p = app.data.infrastructure.ports.find((row) => row.id === "nbs16-25-ningbo_zhoushan");
    return { tons: p.tons, values: [p.coordinates, p.x, p.y, p.cell, p.province_id], glyphs: app.mapArt.model.ports.length };
  });
  check("Ningbo city point is not used as Ningbo-Zhoushan port location", portGuard.tons === 1377090000 && portGuard.values.every((v) => v === null) && portGuard.glyphs === 0, portGuard);

  await search(page, "乌鲁木齐"); await page.locator(".cv-open").click(); await page.waitForSelector(".cv-name");
  await page.locator('[data-tab="landcover"]').click(); await page.waitForSelector("[data-city-landcover-null]");
  check("uncovered Urumqi City View remains null rather than zero", (await page.locator("[data-city-landcover-null]").innerText()).includes("不是 0") && await page.evaluate(() => window.__app.data.land_cover.cells["4181"] === undefined && window.__app.data.world.cover[4181] === null));
  await closeCity(page);

  await page.locator("#btn-pedia").click(); await page.waitForTimeout(180); await page.locator('[data-page="高级模块"]').click();
  const almanac = await page.locator("#pedia-body").innerText();
  check("Almanac preserves Phase 5R history and reports current layered Yunnan evidence", almanac.includes("Phase 5R 贵州批次") && almanac.includes("Phase 5S 云南批次") && almanac.includes(`${contract.coverage.covered_cells}个有样本网格`) && almanac.includes("昆明") && almanac.includes("530100") && almanac.includes("扩展层") && almanac.includes("三沙"), almanac.slice(-10000));
  check("Almanac has no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator("#pedia [data-close]").click();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("390px mobile initial map has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.locator("#btn-advisors").click(); await mobile.waitForTimeout(250); await mobile.locator('.adv-tabs [data-adv="land"]').click(); await mobile.waitForTimeout(300);
  await mobile.locator("[data-tree-lens]").scrollIntoViewIfNeeded(); contrasts.push(await lensContrast(mobile, "390px mobile"));
  await mobile.locator("[data-tree-lens]").click(); await mobile.waitForTimeout(300);
  check("390px mobile tree lens activates without overflow", await mobile.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.locator(".adv-close").click();
  for (const spec of specs) await cityAcceptance(mobile, spec, spec.en === "Kunming" ? "phase5s-mobile-kunming.jpg" : null);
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
  const report = { phase: "Phase 5S", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, contrast: finalContrasts || [], jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results };
  await writeFile(path.join(OUT, "phase5s-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5S Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${report.browser}`);
  await browser?.close();
  server.kill("SIGTERM");
}

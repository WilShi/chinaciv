// Focused Phase 5M real-Chromium acceptance. JPEGs persist only after every assertion passes.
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
  await page.waitForTimeout(950);
}
async function closeCity(page) {
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
}
async function cityAcceptance(page, spec, captureName) {
  await search(page, spec.zh);
  check(`${spec.en} Chinese search selects exact Natural Earth/admin identity`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (!adcode || window.__app.state.selectedCity?.official_city?.adcode === adcode), { id: spec.id, adcode: spec.adcode || null }));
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
  check(`${spec.en} City View land cover equals the current source aggregate`, actual.cell === spec.cell && actual.valid === expected.valid_samples && actual.valid > 0 && actual.text.includes("CC BY 4.0") && actual.text.includes("不是行政市") && actual.text.includes("上海/江苏/浙江/安徽/福建/广东/河南/湖北/湖南/江西/山东"), { actual, expected: { valid_samples: expected.valid_samples, class_shares: expected.class_shares } });
  if (spec.valid) check(`${spec.en} protected/extracted baseline samples/tree share are exact`, actual.valid === spec.valid && await page.locator('[data-city-cover-class="10"]').getAttribute("data-share") === String(spec.tree), actual);
  check(`${spec.en} City View has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (captureName) await jpeg(page, captureName);
  await closeCity(page);
  await search(page, spec.en);
  if (spec.englishProvince) {
    const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, province: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips }));
    check(`${spec.en} English search preserves the existing same-name province path`, selected.city === null && selected.province === spec.adcode, selected);
  } else {
    const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, adcode: window.__app.state.selectedCity?.official_city?.adcode || null }));
    check(`${spec.en} English search retains the same city and reviewed adcode state`, selected.city === spec.id && selected.adcode === (spec.adcode || null), selected);
  }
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
  check(`${label} both land lens buttons use the scoped high-contrast style`, styles.length === 2 && styles.every((s) => s.visible && s.classes.split(/\s+/).includes("adv-lensbtn") && s.background.includes("linear-gradient") && parseFloat(s.fontSize) >= 12 && s.width >= 44 && s.height >= 24) && ratios.length === 4 && Math.min(...ratios) >= 5.53, { styles, ratios });
  check(`${label} land advisor has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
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
    const batch = (id) => { const b = d.batches[id]; return b ? { cells: b.covered_cells, valid: b.valid_samples, matched: b.matched_samples, noData: b.no_data_samples, newTiles: b.new_cache_tile_files } : { cells: 0, valid: 0, matched: 0, noData: 0, newTiles: [] }; };
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: batch("phase5b_jiangsu_zhejiang"), phase5f: batch("phase5f_anhui_shanghai"),
      shandong: batch("phase5g_shandong"), jiangxi: batch("phase5h_jiangxi"), fujian: batch("phase5i_fujian"), henan: batch("phase5j_henan"), hubei: batch("phase5k_hubei"), hunan: batch("phase5l_hunan"), guangdong: batch("phase5m_guangdong"),
      phase5fCombined: d.phase_5f_batch.combined_cell_sha256, phase5gCombined: d.phase_5h_batch.base_cell_sha256, phase5hCombined: d.phase_5i_batch.base_cell_sha256, phase5iCombined: d.phase_5j_batch.base_cell_sha256, phase5jCombined: d.phase_5k_batch.base_cell_sha256, phase5kCombined: d.phase_5l_batch?.base_cell_sha256, phase5lCombined: d.phase_5m_batch?.base_cell_sha256,
      addedHashes: d.coverage.tiles.filter((t) => (d.phase_5m_batch?.added_tile_files || []).includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
      eagerAlmanacCoverage: app.data.world.land_cover.coverage.covered_cells === d.coverage.covered_cells,
      yichangCityCount: app.data.cities.filter((c) => c.name === "宜昌" || c.name_en === "Yichang" || c.official_city?.adcode === "420500").length,
    };
  });
  check("Phase 5M exact thirty-tile eleven-province contract loads", contract.status === "partial_phase_5m" && contract.physical === "partial_phase_5m_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_henan_hubei_hunan_jiangxi_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000" && contract.coverage.tile_count === 30 && contract.coverage.tile_bytes === 2607509136 && contract.coverage.cache_bytes === 2608215979 && contract.coverage.cache_bytes <= contract.coverage.cache_budget_bytes && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells === 1094 && contract.coverage.valid_samples === 33519308 && contract.coverage.matched_samples === 33522178 && contract.coverage.no_data_samples === 2870 && contract.coverage.no_data_only_cells === 2 && contract.coverage.uncovered_cells === 13546, contract);
  check("Phase 5B/5F/5G/5H/5I/5J/5K/5L baselines and Guangdong batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.phase5f.cells === 134 && contract.phase5f.valid === 3252912 && contract.phase5f.matched === 3252912 && contract.phase5f.noData === 0 && contract.phase5fCombined === "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" && contract.shandong.cells === 135 && contract.shandong.valid === 3651571 && contract.phase5gCombined === "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a" && contract.jiangxi.cells === 138 && contract.jiangxi.valid === 3516230 && contract.phase5hCombined === "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400" && contract.fujian.cells === 106 && contract.fujian.valid === 2590293 && contract.phase5iCombined === "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16" && contract.henan.cells === 137 && contract.henan.valid === 3718862 && contract.phase5jCombined === "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c" && contract.hubei.cells === 155 && contract.hubei.valid === 4047096 && contract.phase5kCombined === "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7" && contract.hunan.cells === 173 && contract.hunan.valid === 4465959 && contract.phase5lCombined === "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a" && contract.guangdong.cells > 0 && contract.guangdong.valid > 0 && [contract.base, contract.phase5f, contract.shandong, contract.jiangxi, contract.fujian, contract.henan, contract.hubei, contract.hunan, contract.guangdong].reduce((n, b) => n + b.valid, 0) === contract.coverage.valid_samples && [contract.base, contract.phase5f, contract.shandong, contract.jiangxi, contract.fujian, contract.henan, contract.hubei, contract.hunan, contract.guangdong].reduce((n, b) => n + b.matched, 0) === contract.coverage.matched_samples && contract.nullOutside, { base: contract.base, phase5f: contract.phase5f, shandong: contract.shandong, jiangxi: contract.jiangxi, fujian: contract.fujian, henan: contract.henan, hubei: contract.hubei, hunan: contract.hunan, guangdong: contract.guangdong, coverage: contract.coverage });
  check("four new Guangdong source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N18E108_Map.tif", "6fceb7876a47898297c9ddc7be7957bfc16382fe85489344addacac5b1b723fb"], ["ESA_WorldCover_10m_2021_v200_N18E114_Map.tif", "0b55b9ce8b92fcf34b0b304c27529461a8fb8b664f92c575376113964b607f08"], ["ESA_WorldCover_10m_2021_v200_N21E108_Map.tif", "bed57ab256b7943852154d10c7b2153fc96f5b8e6a203b6956e81a81e3a2bcfb"], ["ESA_WorldCover_10m_2021_v200_N21E111_Map.tif", "adeea611f361fc82058e964a0f936b8ccb51136defcfb43c4ef36037165e7fd4"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  check("Almanac startup uses eager current coverage and no Yichang city join is invented", contract.eagerAlmanacCoverage && contract.yichangCityCount === 0, { eager: contract.eagerAlmanacCoverage, yichangCityCount: contract.yichangCityCount });
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, eleven provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/福建/广东/河南/湖北/湖南/江西/山东") && advisor.includes("Phase 5L") && advisor.includes("26个tile、966个网格/29,831,364个样本") && await page.locator("[data-landcover-province]").count() === 11 && await page.locator("[data-city-landcover]").count() === 20, advisor.slice(0, 2800));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes four new tile hashes and cache additions", await page.locator("[data-added-cover-tile]").count() === 4 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "4" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await lensContrast(page, "desktop");
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real eleven-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values[10208] === window.__app.data.land_cover.cells["10208"].class_shares["10"] && window.__app.state.lens.values[12041] === window.__app.data.land_cover.cells["12041"].class_shares["10"] && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5m-landcover-desktop.jpg");
  await page.locator("[data-relief]").click(); await page.waitForTimeout(350);
  check("second land button activates the real relief lens", await page.evaluate(() => window.__app.state.lens?.id === "relief"));
  await page.locator(".adv-close").click();

  async function explorerPrefecture(code, query, province = "420000") {
    await page.locator("#btn-advisors").click(); await page.waitForTimeout(250);
    await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(250);
    await page.locator("[data-level]").selectOption("prefectures");
    await page.locator("[data-query]").fill(query);
    check(`Explorer isolates real ${code} prefecture`, await page.locator(".adv-main [data-id]").count() === 1 && await page.locator(`.adv-main [data-id="${code}"]`).count() === 1);
    await page.locator(`.adv-main [data-id="${code}"]`).click(); await page.waitForTimeout(500);
    check(`Explorer ${code} selects and frames the same real administrative geometry`, await page.evaluate(({ adcode, province }) => window.__app.state.selectedAdminArea?.adcode === adcode && window.__app.state.selectedAdminArea?.province_id === province && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === adcode, { adcode: code, province }));
    check(`${code} administrative detail has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  }
  await explorerPrefecture("420100", "武汉");
  await search(page, "420102");
  check("Wuhan county adcode retains exact parent and province path", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "420102" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "420100" && window.__app.state.selectedAdminArea?.province_id === "420000" && document.getElementById("map").dataset.adminSelection === "420102"));
  await explorerPrefecture("420500", "宜昌");
  await search(page, "420502");
  check("Yichang county adcode retains exact parent and province path without inventing a city point", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "420502" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "420500" && window.__app.state.selectedAdminArea?.province_id === "420000" && !window.__app.state.selectedCity && document.getElementById("map").dataset.adminSelection === "420502"));
  await explorerPrefecture("430100", "长沙", "430000");
  await search(page, "430102");
  check("Changsha county adcode retains exact parent and province path", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "430102" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "430100" && window.__app.state.selectedAdminArea?.province_id === "430000" && document.getElementById("map").dataset.adminSelection === "430102"));
  await explorerPrefecture("440100", "广州", "440000");
  await search(page, "440104");
  check("Guangzhou county 440104 resolves county→prefecture→province", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "440104" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "440100" && window.__app.state.selectedAdminArea?.province_id === "440000" && document.getElementById("map").dataset.adminSelection === "440104"));
  await explorerPrefecture("440300", "深圳", "440000");
  await search(page, "440305");
  check("Shenzhen county 440305 resolves county→prefecture→province", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "440305" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "440300" && window.__app.state.selectedAdminArea?.province_id === "440000" && document.getElementById("map").dataset.adminSelection === "440305"));
  await explorerPrefecture("440800", "湛江", "440000");
  await search(page, "440802");
  check("Zhanjiang real admin path exists without inventing a Natural Earth admin-city join", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "440802" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "440800" && window.__app.state.selectedAdminArea?.province_id === "440000" && document.getElementById("map").dataset.adminSelection === "440802" && window.__app.data.cities.find((c) => c.id === "ne-1159149797")?.official_city === null));

  const specs = [
    { zh: "武汉", en: "Wuhan", id: "ne-1159151367", adcode: "420100", cell: 9357, valid: 35139, tree: 0.20757563 },
    { zh: "仙桃", en: "Xiantao", id: "ne-1159146997", adcode: null, cell: 9477, valid: 35039, tree: 0.1331659 },
    { zh: "郑州", en: "Zhengzhou", id: "ne-1159151375", adcode: "410100", cell: 7891, valid: 36759, tree: 0.19733943 },
    { zh: "洛阳", en: "Luoyang", id: "ne-1159147063", adcode: null, cell: 7889, valid: 36789, tree: 0.14218924 },
    { zh: "福州", en: "Fuzhou", id: "ne-1159151329", adcode: "350100", cell: 10834, valid: 33660, tree: 0.64138444 },
    { zh: "厦门", en: "Xiamen", id: "ne-1159149129", adcode: "350200", cell: 11441, valid: 27885, tree: 0.35416891 },
    { zh: "南昌", en: "Nanchang", id: "ne-1159151383", adcode: "360100", cell: 9971, valid: 34503, tree: 0.19804075 },
    { zh: "赣州", en: "Ganzhou", id: "ne-1159147095", adcode: null, cell: 11068, valid: 33608, tree: 0.6283623 },
    { zh: "济南", en: "Jinan", id: "ne-1159151379", adcode: "370100", cell: 7043, valid: 37715, tree: 0.23887048 },
    { zh: "青岛", en: "Qingdao", id: "ne-1159149917", adcode: "370200", cell: 7172, valid: 16667, tree: 0.19613608 },
    { zh: "上海", en: "Shanghai", id: "ne-1159151605", adcode: "310000", cell: 8885, valid: 34908, tree: 0.13323593, englishProvince: true },
    { zh: "合肥", en: "Hefei", id: "ne-1159149793", adcode: "340100", cell: 8753, valid: 35660, tree: 0.20504767 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
    { zh: "长沙", en: "Changsha", id: "ne-1159151369", adcode: "430100", cell: 10208, valid: 34373, tree: 0.46693626 },
    { zh: "湘潭", en: "Xiangtan", id: "ne-1159140809", adcode: null, cell: 10331, valid: 34250, tree: 0.46788322 },
    { zh: "常德", en: "Changde", id: "ne-1159147011", adcode: null, cell: 9961, valid: 34620, tree: 0.51016753 },
    { zh: "广州", en: "Guangzhou", id: "ne-1159151331", adcode: "440100", cell: 12041, valid: 32922, tree: 0.42354657 },
    { zh: "深圳", en: "Shenzhen", id: "ne-1159151215", adcode: "440300", cell: 12164, valid: 32825, tree: 0.47405942 },
    { zh: "湛江", en: "Zhanjiang", id: "ne-1159149797", adcode: null, cell: 12766, valid: 32471, tree: 0.47325306 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5m-${spec.en.toLowerCase()}-cityview.jpg`);
  const portGuard = await page.evaluate(() => {
    const app = window.__app, p = app.data.infrastructure.ports.find((row) => row.id === "nbs16-25-ningbo_zhoushan");
    return { tons: p.tons, values: [p.coordinates, p.x, p.y, p.cell, p.province_id], glyphs: app.mapArt.model.ports.length };
  });
  check("Ningbo city point is not used as Ningbo-Zhoushan port location", portGuard.tons === 1377090000 && portGuard.values.every((v) => v === null) && portGuard.glyphs === 0, portGuard);

  await page.locator("#btn-pedia").click(); await page.waitForTimeout(200);
  await page.locator('[data-page="高级模块"]').click();
  const almanac = await page.locator("#pedia-body").innerText();
  check("Almanac preserves historical Phase 5L and reports current Guangdong city evidence", almanac.includes("Phase 5L 湖南批次") && almanac.includes("26个tile、966个有样本网格、29,831,364个有效样本") && almanac.includes("Phase 5M 广东批次") && almanac.includes(`${contract.coverage.covered_cells}个有样本网格`) && almanac.includes("广州") && almanac.includes("深圳") && almanac.includes("湛江") && almanac.includes("440100") && almanac.includes("440300"), almanac.slice(-6500));
  check("Almanac has no horizontal page overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator("#pedia [data-close]").click();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("390px mobile initial map has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.locator("#btn-advisors").click(); await mobile.waitForTimeout(300);
  await mobile.locator('.adv-tabs [data-adv="land"]').click(); await mobile.waitForTimeout(350);
  await mobile.locator("[data-tree-lens]").scrollIntoViewIfNeeded();
  await lensContrast(mobile, "390px mobile");
  await mobile.locator("[data-tree-lens]").click(); await mobile.waitForTimeout(350);
  check("390px mobile tree lens activates without overflow", await mobile.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && document.documentElement.scrollWidth <= innerWidth + 1));
  await jpeg(mobile, "phase5m-mobile-landcover.jpg");
  await mobile.locator(".adv-close").click();
  for (const spec of [specs[17], specs[18], specs[19], specs[14], specs[0], specs[12], specs[13]]) await cityAcceptance(mobile, spec, `phase5m-mobile-${spec.en.toLowerCase()}.jpg`);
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
  const report = { phase: "Phase 5M", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results };
  await writeFile(path.join(OUT, "phase5m-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5M Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${report.browser}`);
  await browser?.close();
  server.kill("SIGTERM");
}

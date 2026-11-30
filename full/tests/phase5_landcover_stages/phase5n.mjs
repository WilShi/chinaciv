// Phase 5N stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5n", label: "Phase 5N", cityStyle: "reviewed", provinceText: "上海/江苏/浙江/安徽/福建/广东/广西/河南/湖北/湖南/江西/山东", expectedAssertions: 96, stageModule: "phase5_landcover_stages/phase5n.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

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

  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const ids = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong"];
    const historical = new Set(ids.flatMap((id) => Object.keys(d.batches[id].cells)));
    const guangxiCells = Object.keys(d.batches.phase5n_guangxi.cells);
    const overlap = guangxiCells.filter((cell) => historical.has(cell)).length;
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status, provinces: d.province_adcodes, coverage: d.coverage,
      batches: Object.fromEntries([...ids, "phase5n_guangxi"].map((id) => [id, { cells: d.batches[id].covered_cells, valid: d.batches[id].valid_samples, matched: d.batches[id].matched_samples, noData: d.batches[id].no_data_samples }])),
      phase5mBase: d.phase_5n_batch.base_cell_sha256, overlap,
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
      eagerAlmanacCoverage: app.data.world.land_cover.coverage.covered_cells === d.coverage.covered_cells,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5n_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
    };
  });
  const allBatches = Object.values(contract.batches);
  check("Phase 5N exact thirty-three-tile twelve-province contract loads", contract.status === "partial_phase_5n" && contract.physical === "partial_phase_5n_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_henan_hubei_hunan_jiangxi_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000,450000" && contract.coverage.tile_count === 33 && contract.coverage.tile_bytes === 2989896090 && contract.coverage.cache_bytes === 2990604460 && contract.coverage.cache_bytes <= 4294967296 && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 1094 && contract.coverage.valid_samples > 33519308 && contract.coverage.matched_samples >= contract.coverage.valid_samples && contract.coverage.no_data_samples >= 2870 && contract.coverage.no_data_only_cells >= 2 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, contract);
  check("all nine historical batches plus Guangxi add exactly and overlap only accumulates", contract.phase5mBase === "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870" && contract.batches.phase5b_jiangsu_zhejiang.valid === 4588441 && contract.batches.phase5f_anhui_shanghai.valid === 3252912 && contract.batches.phase5g_shandong.valid === 3651571 && contract.batches.phase5h_jiangxi.valid === 3516230 && contract.batches.phase5i_fujian.valid === 2590293 && contract.batches.phase5j_henan.valid === 3718862 && contract.batches.phase5k_hubei.valid === 4047096 && contract.batches.phase5l_hunan.valid === 4465959 && contract.batches.phase5m_guangdong.valid === 3687944 && contract.batches.phase5n_guangxi.valid > 0 && allBatches.reduce((n, b) => n + b.valid, 0) === contract.coverage.valid_samples && allBatches.reduce((n, b) => n + b.matched, 0) === contract.coverage.matched_samples && contract.coverage.covered_cells_delta_from_phase_5m === contract.batches.phase5n_guangxi.cells - contract.overlap && contract.coverage.valid_samples_delta_from_phase_5m === contract.coverage.valid_samples - 33519308 && contract.nullOutside, { batches: contract.batches, overlap: contract.overlap });
  const expectedHashes = [["ESA_WorldCover_10m_2021_v200_N21E105_Map.tif", "321baa319d64788b726b3bb808da9d987ff5e0c927dbf9bba0a5d4be15b36f92"], ["ESA_WorldCover_10m_2021_v200_N24E102_Map.tif", "09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9"], ["ESA_WorldCover_10m_2021_v200_N24E105_Map.tif", "b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48"]];
  check("three new Guangxi source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify(expectedHashes), contract.addedHashes);
  check("nationwide admin geometry, county nulls and eager Almanac coverage are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty && contract.eagerAlmanacCoverage, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(250);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(300);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, twelve provinces and additive Guangxi batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/福建/广东/广西/河南/湖北/湖南/江西/山东") && advisor.includes("Phase 5M 合并后的30个tile、1,094个网格/33,519,308个样本") && advisor.includes("新增3个官方tile") && await page.locator("[data-landcover-province]").count() === 12 && await page.locator("[data-city-landcover]").count() === 23, advisor.slice(0, 3200));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes three new tile hashes", await page.locator("[data-added-cover-tile]").count() === 3 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "3" && JSON.stringify(tileEvidence) === JSON.stringify(expectedHashes), tileEvidence);
  const contrasts = []; contrasts.push(await lensContrast(page, "desktop"));
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(400);
  check("tree lens uses real twelve-province shares and protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && [12273, 11540, 11665].every((cell) => window.__app.state.lens.values[cell] === window.__app.data.land_cover.cells[String(cell)].class_shares["10"]) && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5n-landcover-desktop.jpg");
  await page.locator("[data-relief]").click(); await page.waitForTimeout(300);
  check("second land button activates the real relief lens", await page.evaluate(() => window.__app.state.lens?.id === "relief"));
  await page.locator(".adv-close").click();

  async function explorerPrefecture(code, query) {
    await page.locator("#btn-advisors").click(); await page.waitForTimeout(220);
    await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(220);
    await page.locator("[data-level]").selectOption("prefectures");
    await page.locator("[data-query]").fill(query);
    check(`Explorer isolates real ${code} prefecture`, await page.locator(".adv-main [data-id]").count() === 1 && await page.locator(`.adv-main [data-id="${code}"]`).count() === 1);
    await page.locator(`.adv-main [data-id="${code}"]`).click(); await page.waitForTimeout(450);
    check(`Explorer ${code} selects and frames the same real administrative geometry`, await page.evaluate((adcode) => window.__app.state.selectedAdminArea?.adcode === adcode && window.__app.state.selectedAdminArea?.province_id === "450000" && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === adcode, code));
    check(`${code} administrative detail has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  }
  for (const [prefecture, county, query] of [["450100", "450102", "南宁"], ["451200", "451202", "河池"], ["450200", "450202", "柳州"]]) {
    await explorerPrefecture(prefecture, query);
    await search(page, county);
    check(`${county} resolves county→prefecture→province`, await page.evaluate(({ county, prefecture }) => window.__app.state.selectedAdminArea?.adcode === county && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === prefecture && window.__app.state.selectedAdminArea?.province_id === "450000" && document.getElementById("map").dataset.adminSelection === county, { county, prefecture }));
  }

  const specs = [
    { zh: "南宁", en: "Nanning", id: "ne-1159151323", adcode: "450100", cell: 12273, valid: 32832, tree: 0.5693226 },
    { zh: "河池", en: "Hechi", id: "ne-1159139657", adcode: null, cell: 11540, valid: 33341, tree: 0.79496715 },
    { zh: "柳州", en: "Liuzhou", id: "ne-1159146879", adcode: null, cell: 11665, valid: 33239, tree: 0.57080538 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5n-${spec.en.toLowerCase()}-cityview.jpg`);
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
  check("Almanac preserves Phase 5M history and reports current Guangxi evidence", almanac.includes("Phase 5M 广东批次") && almanac.includes("30个tile、1,094个有样本网格、33,519,308个有效样本") && almanac.includes("Phase 5N 广西批次") && almanac.includes(`${contract.coverage.covered_cells}个有样本网格`) && almanac.includes("南宁") && almanac.includes("河池") && almanac.includes("柳州") && almanac.includes("450100"), almanac.slice(-7000));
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
  await jpeg(mobile, "phase5n-mobile-landcover.jpg");
  await mobile.locator(".adv-close").click();
  for (const spec of specs) await cityAcceptance(mobile, spec, `phase5n-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  var finalContrasts = contrasts;
}

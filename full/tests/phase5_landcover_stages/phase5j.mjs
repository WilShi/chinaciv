// Phase 5J stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5j", label: "Phase 5J", cityStyle: "unreviewed", provinceText: "上海/江苏/浙江/安徽/福建/河南/江西/山东", expectedAssertions: 101, stageModule: "phase5_landcover_stages/phase5j.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const batch = (id) => { const b = d.batches[id]; return { cells: b.covered_cells, valid: b.valid_samples, matched: b.matched_samples, noData: b.no_data_samples, newTiles: b.new_cache_tile_files }; };
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: batch("phase5b_jiangsu_zhejiang"), phase5f: batch("phase5f_anhui_shanghai"),
      shandong: batch("phase5g_shandong"), jiangxi: batch("phase5h_jiangxi"), fujian: batch("phase5i_fujian"), henan: batch("phase5j_henan"),
      phase5fCombined: d.phase_5f_batch.combined_cell_sha256, phase5gCombined: d.phase_5h_batch.base_cell_sha256, phase5hCombined: d.phase_5i_batch.base_cell_sha256, phase5iCombined: d.phase_5j_batch.base_cell_sha256,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5j_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
    };
  });
  check("Phase 5J exact twenty-three-tile eight-province contract loads", contract.status === "partial_phase_5j" && contract.physical === "partial_phase_5j_shanghai_jiangsu_zhejiang_anhui_fujian_henan_jiangxi_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000,410000" && contract.coverage.tile_count === 23 && contract.coverage.tile_bytes === 2081278082 && contract.coverage.cache_bytes === 2081981368 && contract.coverage.cache_bytes <= contract.coverage.cache_budget_bytes && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 602 && contract.coverage.valid_samples > 17599447 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, contract);
  check("Phase 5B/5F/5G/5H/5I baselines and Henan batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.phase5f.cells === 134 && contract.phase5f.valid === 3252912 && contract.phase5f.matched === 3252912 && contract.phase5f.noData === 0 && contract.phase5fCombined === "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" && contract.shandong.cells === 135 && contract.shandong.valid === 3651571 && contract.phase5gCombined === "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a" && contract.jiangxi.cells === 138 && contract.jiangxi.valid === 3516230 && contract.phase5hCombined === "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400" && contract.fujian.cells === 106 && contract.fujian.valid === 2590293 && contract.phase5iCombined === "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16" && contract.henan.cells > 0 && contract.henan.valid > 0 && contract.base.valid + contract.phase5f.valid + contract.shandong.valid + contract.jiangxi.valid + contract.fujian.valid + contract.henan.valid === contract.coverage.valid_samples && contract.base.matched + contract.phase5f.matched + contract.shandong.matched + contract.jiangxi.matched + contract.fujian.matched + contract.henan.matched === contract.coverage.matched_samples && contract.nullOutside, { base: contract.base, phase5f: contract.phase5f, shandong: contract.shandong, jiangxi: contract.jiangxi, fujian: contract.fujian, henan: contract.henan, coverage: contract.coverage });
  check("four new Henan source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N30E111_Map.tif", "00454dd4b7cc0705ff9d876b9d37b9001c2bf5a17834692c462450b358abe60e"], ["ESA_WorldCover_10m_2021_v200_N33E108_Map.tif", "74d61496fdc6d156c68769ac8f1a18a5c40080da88bfc9a22eba761c2bd8d24a"], ["ESA_WorldCover_10m_2021_v200_N33E111_Map.tif", "d70b317b612aaabc4eda86f1a4ef468f93fc7be8b6e9c738ab682f9856ff330c"], ["ESA_WorldCover_10m_2021_v200_N36E111_Map.tif", "305f0e3694289c1425cedf6ed19dbe7510358cb75fe40d0b9c9d106883e8443a"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, eight provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/福建/河南/江西/山东") && advisor.includes("Phase 5I") && await page.locator("[data-landcover-province]").count() === 8 && await page.locator("[data-city-landcover]").count() === 12, advisor.slice(0, 2200));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes all new tile hashes and four cache additions", await page.locator("[data-added-cover-tile]").count() === 4 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "4" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real eight-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5j-landcover-desktop.jpg");
  await page.locator(".adv-close").click();

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(250);
  await page.locator("[data-level]").selectOption("prefectures");
  await page.locator("[data-query]").fill("郑州");
  check("Explorer isolates the real Zhengzhou prefecture record", await page.locator(".adv-main [data-id]").count() === 1 && await page.locator('.adv-main [data-id="410100"]').count() === 1);
  await page.locator('.adv-main [data-id="410100"]').click(); await page.waitForTimeout(500);
  check("Explorer Zhengzhou row selects and frames the same real administrative geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "410100" && window.__app.state.selectedAdminArea?.province_id === "410000" && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === "410100"));
  check("Zhengzhou administrative detail has no horizontal page overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  await search(page, "410102");
  check("Zhengzhou county adcode retains exact parent and province path", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "410102" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "410100" && window.__app.state.selectedAdminArea?.province_id === "410000" && document.getElementById("map").dataset.adminSelection === "410102"));

  const specs = [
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
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5j-${spec.en.toLowerCase()}-cityview.jpg`);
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
  for (const spec of [specs[0], specs[11]]) await cityAcceptance(mobile, spec, `phase5j-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
}

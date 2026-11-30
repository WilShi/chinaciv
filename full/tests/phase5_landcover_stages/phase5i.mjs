// Phase 5I stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5i", label: "Phase 5I", cityStyle: "unreviewed", provinceText: "上海/江苏/浙江/安徽/福建/江西/山东", expectedAssertions: 88, stageModule: "phase5_landcover_stages/phase5i.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const batch = (id) => { const b = d.batches[id]; return { cells: b.covered_cells, valid: b.valid_samples, matched: b.matched_samples, noData: b.no_data_samples, newTiles: b.new_cache_tile_files }; };
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: batch("phase5b_jiangsu_zhejiang"), phase5f: batch("phase5f_anhui_shanghai"),
      shandong: batch("phase5g_shandong"), jiangxi: batch("phase5h_jiangxi"), fujian: batch("phase5i_fujian"),
      phase5fCombined: d.phase_5f_batch.combined_cell_sha256, phase5gCombined: d.phase_5h_batch.base_cell_sha256, phase5hCombined: d.phase_5i_batch.base_cell_sha256,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5i_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
    };
  });
  check("Phase 5I exact nineteen-tile seven-province contract loads", contract.status === "partial_phase_5i" && contract.physical === "partial_phase_5i_shanghai_jiangsu_zhejiang_anhui_fujian_jiangxi_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,350000,360000,370000" && contract.coverage.tile_count === 19 && contract.coverage.tile_bytes === 1598376654 && contract.coverage.cache_bytes === 1599077904 && contract.coverage.cache_bytes <= contract.coverage.cache_budget_bytes && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 524 && contract.coverage.valid_samples > 15009154 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, contract);
  check("Phase 5B/5F/5G/5H baselines and Fujian batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.phase5f.cells === 134 && contract.phase5f.valid === 3252912 && contract.phase5f.matched === 3252912 && contract.phase5f.noData === 0 && contract.phase5fCombined === "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" && contract.shandong.cells === 135 && contract.shandong.valid === 3651571 && contract.phase5gCombined === "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a" && contract.jiangxi.cells === 138 && contract.jiangxi.valid === 3516230 && contract.phase5hCombined === "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400" && contract.fujian.cells > 0 && contract.fujian.valid > 0 && contract.base.valid + contract.phase5f.valid + contract.shandong.valid + contract.jiangxi.valid + contract.fujian.valid === contract.coverage.valid_samples && contract.base.matched + contract.phase5f.matched + contract.shandong.matched + contract.jiangxi.matched + contract.fujian.matched === contract.coverage.matched_samples && contract.nullOutside, { base: contract.base, phase5f: contract.phase5f, shandong: contract.shandong, jiangxi: contract.jiangxi, fujian: contract.fujian, coverage: contract.coverage });
  check("four new Fujian source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N21E114_Map.tif", "7a67580730d8f8195635f584e7e182e61f4c1b279d71db81e3adb9667812aa3b"], ["ESA_WorldCover_10m_2021_v200_N21E117_Map.tif", "072533cfdf31cfddf3f4d033fe4b48df36448a5b36dd20f80abd80e2841244fb"], ["ESA_WorldCover_10m_2021_v200_N24E117_Map.tif", "99cbc3abd8b76a1bcb81e1e614323506807076dad6799b0727644cbf6a4024c1"], ["ESA_WorldCover_10m_2021_v200_N24E120_Map.tif", "730c11c72158595d6fcc9b0fe4a61ff2fb786e17f08a3412542ce7e4de17a3c9"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, seven provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/福建/江西/山东") && advisor.includes("Phase 5H") && await page.locator("[data-landcover-province]").count() === 7 && await page.locator("[data-city-landcover]").count() === 10, advisor.slice(0, 2200));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes all new tile hashes and four cache additions", await page.locator("[data-added-cover-tile]").count() === 4 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "4" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real seven-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5i-landcover-desktop.jpg");
  await page.locator(".adv-close").click();

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(250);
  await page.locator("[data-level]").selectOption("prefectures");
  await page.locator("[data-query]").fill("福州");
  check("Explorer isolates the real Fuzhou prefecture record", await page.locator(".adv-main [data-id]").count() === 1 && await page.locator('.adv-main [data-id="350100"]').count() === 1);
  await page.locator('.adv-main [data-id="350100"]').click(); await page.waitForTimeout(500);
  check("Explorer Fuzhou row selects and frames the same real administrative geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "350100" && window.__app.state.selectedAdminArea?.province_id === "350000" && window.__app.adminAreas.selected?.main?.length > 0 && document.getElementById("map").dataset.adminSelection === "350100"));
  check("Fuzhou administrative detail has no horizontal page overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator(".adv-close").click(); await page.keyboard.press("Escape");
  await search(page, "350102");
  check("Fuzhou county adcode retains exact parent and province path", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "350102" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "350100" && window.__app.state.selectedAdminArea?.province_id === "350000" && document.getElementById("map").dataset.adminSelection === "350102"));

  const specs = [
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
  for (const spec of specs) await cityAcceptance(page, spec, `phase5i-${spec.en.toLowerCase()}-cityview.jpg`);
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
  for (const spec of [specs[0], specs[9]]) await cityAcceptance(mobile, spec, `phase5i-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
}

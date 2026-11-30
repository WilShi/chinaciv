// Phase 5H stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5h", label: "Phase 5H", cityStyle: "unreviewed", provinceText: "上海/江苏/浙江/安徽/江西/山东", expectedAssertions: 72, stageModule: "phase5_landcover_stages/phase5h.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const batch = (id) => { const b = d.batches[id]; return { cells: b.covered_cells, valid: b.valid_samples, matched: b.matched_samples, noData: b.no_data_samples, newTiles: b.new_cache_tile_files }; };
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: batch("phase5b_jiangsu_zhejiang"), phase5f: batch("phase5f_anhui_shanghai"),
      shandong: batch("phase5g_shandong"), jiangxi: batch("phase5h_jiangxi"),
      phase5fCombined: d.phase_5f_batch.combined_cell_sha256, phase5gCombined: d.phase_5h_batch.base_cell_sha256,
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5h_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
    };
  });
  check("Phase 5H exact fifteen-tile six-province contract loads", contract.status === "partial_phase_5h" && contract.physical === "partial_phase_5h_shanghai_jiangsu_zhejiang_anhui_jiangxi_shandong" && contract.provinces.join(",") === "310000,320000,330000,340000,360000,370000" && contract.coverage.tile_count === 15 && contract.coverage.tile_bytes === 1450661380 && contract.coverage.cache_bytes === 1451360599 && contract.coverage.cache_bytes <= contract.coverage.cache_budget_bytes && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells > 401 && contract.coverage.valid_samples > 11492924 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, contract);
  check("Phase 5B/5F/5G baselines and Jiangxi batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.phase5f.cells === 134 && contract.phase5f.valid === 3252912 && contract.phase5f.matched === 3252912 && contract.phase5f.noData === 0 && contract.phase5fCombined === "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" && contract.shandong.cells === 135 && contract.shandong.valid === 3651571 && contract.phase5gCombined === "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a" && contract.jiangxi.cells > 0 && contract.jiangxi.valid > 0 && contract.base.valid + contract.phase5f.valid + contract.shandong.valid + contract.jiangxi.valid === contract.coverage.valid_samples && contract.base.matched + contract.phase5f.matched + contract.shandong.matched + contract.jiangxi.matched === contract.coverage.matched_samples && contract.nullOutside, { base: contract.base, phase5f: contract.phase5f, shandong: contract.shandong, jiangxi: contract.jiangxi, coverage: contract.coverage });
  check("three new Jiangxi source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N24E111_Map.tif", "b2b2a2fd28e25a2a4d14e249dfb30b11b9bfb7e15d3776a1ac21d5f367df8140"], ["ESA_WorldCover_10m_2021_v200_N24E114_Map.tif", "eb90b2776db601bbb063c21db16cc41c65a7c495532b043efaeabe2853203a92"], ["ESA_WorldCover_10m_2021_v200_N27E111_Map.tif", "d3880dbd10c409046e966f04664801b69b0de33a1366c65a6ccc5ef026a73bd5"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, six provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽/江西/山东") && advisor.includes("Phase 5G") && await page.locator("[data-landcover-province]").count() === 6 && await page.locator("[data-city-landcover]").count() === 8, advisor.slice(0, 2000));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes all new tile hashes and three cache additions", await page.locator("[data-added-cover-tile]").count() === 3 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "3" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real six-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5h-landcover-desktop.jpg");
  await page.locator(".adv-close").click();

  const specs = [
    { zh: "南昌", en: "Nanchang", id: "ne-1159151383", adcode: "360100", cell: 9971, valid: 34503, tree: 0.19804075 },
    { zh: "赣州", en: "Ganzhou", id: "ne-1159147095", adcode: null, cell: 11068, valid: 33608, tree: 0.6283623 },
    { zh: "济南", en: "Jinan", id: "ne-1159151379", adcode: "370100", cell: 7043, valid: 37715, tree: 0.23887048 },
    { zh: "青岛", en: "Qingdao", id: "ne-1159149917", adcode: "370200", cell: 7172, valid: 16667, tree: 0.19613608 },
    { zh: "上海", en: "Shanghai", id: "ne-1159151605", adcode: "310000", cell: 8885, valid: 34908, tree: 0.13323593, englishProvince: true },
    { zh: "合肥", en: "Hefei", id: "ne-1159149793", adcode: "340100", cell: 8753, valid: 35660, tree: 0.20504767 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5h-${spec.en.toLowerCase()}-cityview.jpg`);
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
  for (const spec of [specs[0], specs[7]]) await cityAcceptance(mobile, spec, `phase5h-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
}

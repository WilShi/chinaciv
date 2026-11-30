// Phase 5G stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5g", label: "Phase 5G", cityStyle: "early", provinceText: "上海/江苏/浙江/安徽/山东", expectedAssertions: 59, stageModule: "phase5_landcover_stages/phase5g.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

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
}

// Phase 5F stage-specific assertions; shared lifecycle lives in phase5_landcover_core.mjs.
export const config = Object.freeze({ phase: "5f", label: "Phase 5F", cityStyle: "early", provinceText: "上海/江苏/浙江/安徽", expectedAssertions: 44, stageModule: "phase5_landcover_stages/phase5f.mjs" });

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;

  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage,
      base: { cells: d.batches.phase5b_jiangsu_zhejiang.covered_cells, valid: d.batches.phase5b_jiangsu_zhejiang.valid_samples, matched: d.batches.phase5b_jiangsu_zhejiang.matched_samples, noData: d.batches.phase5b_jiangsu_zhejiang.no_data_samples },
      added: { cells: d.batches.phase5f_anhui_shanghai.covered_cells, valid: d.batches.phase5f_anhui_shanghai.valid_samples, matched: d.batches.phase5f_anhui_shanghai.matched_samples, noData: d.batches.phase5f_anhui_shanghai.no_data_samples, newTiles: d.batches.phase5f_anhui_shanghai.new_cache_tile_files },
      addedHashes: d.coverage.tiles.filter((t) => d.phase_5f_batch.added_tile_files.includes(t.file)).map((t) => [t.file, t.sha256]),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features],
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
    };
  });
  check("Phase 5F exact nine-tile four-province contract loads", contract.status === "partial_phase_5f" && contract.physical === "partial_phase_5f_shanghai_jiangsu_zhejiang_anhui" && contract.provinces.join(",") === "310000,320000,330000,340000" && contract.coverage.tile_count === 9 && contract.coverage.tile_bytes === 857258550 && contract.coverage.cache_bytes === 857954717 && contract.coverage.grid_cells === 14640 && contract.coverage.covered_cells === 282 && contract.coverage.valid_samples === 7841353 && contract.coverage.uncovered_cells === 14358 && contract.coverage.covered_cells_delta_from_phase_5b === 90 && contract.coverage.valid_samples_delta_from_phase_5b === 3252912, contract);
  check("Phase 5B baseline and Anhui/Shanghai batch are real and additive", contract.base.cells === 192 && contract.base.valid === 4588441 && contract.base.matched === 4588441 && contract.base.noData === 0 && contract.added.cells > 0 && contract.added.valid > 0 && contract.base.valid + contract.added.valid === contract.coverage.valid_samples && contract.base.matched + contract.added.matched === contract.coverage.matched_samples && contract.coverage.covered_cells > 192 && contract.nullOutside, { base: contract.base, added: contract.added, coverage: contract.coverage });
  check("two new source tile hashes are exposed exactly", JSON.stringify(contract.addedHashes) === JSON.stringify([["ESA_WorldCover_10m_2021_v200_N27E114_Map.tif", "69d46093251324a1b6e90b4f31411de94a9023cfde407f69776dd0daef0a95ee"], ["ESA_WorldCover_10m_2021_v200_N30E114_Map.tif", "75377b6fec2dde3ad3bcea6e1c3c67af2f6ca50443bee23f1ac8e268c699d6c3"]]), contract.addedHashes);
  check("nationwide admin geometry and empty world county semantics are preserved", contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, contract.admin);
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(350);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, four provinces and additive batch", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅上海/江苏/浙江/安徽") && advisor.includes("保留 Phase 5B") && await page.locator("[data-landcover-province]").count() === 4 && await page.locator("[data-city-landcover]").count() === 4, advisor.slice(0, 1800));
  const tileEvidence = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => [row.dataset.addedCoverTile, row.dataset.sha256]));
  check("Land advisor exposes both new tile hashes and two cache additions", await page.locator("[data-added-cover-tile]").count() === 2 && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "2" && JSON.stringify(tileEvidence) === JSON.stringify(contract.addedHashes), tileEvidence);
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(450);
  check("tree lens uses real four-province shares and exact protected city values", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values.filter((v) => v !== null).length === window.__app.data.land_cover.coverage.covered_cells));
  await jpeg(page, "phase5f-landcover-desktop.jpg");
  await page.locator(".adv-close").click();

  const specs = [
    { zh: "上海", en: "Shanghai", id: "ne-1159151605", adcode: "310000", cell: 8885, englishProvince: true },
    { zh: "合肥", en: "Hefei", id: "ne-1159149793", adcode: "340100", cell: 8753 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, `phase5f-${spec.en.toLowerCase()}-cityview.jpg`);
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
  for (const spec of [specs[0], specs[3]]) await cityAcceptance(mobile, spec, `phase5f-mobile-${spec.en.toLowerCase()}.jpg`);
  await mobileContext.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
}

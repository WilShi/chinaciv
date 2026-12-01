// Phase 5V Tianjin/Hebei source/UI assertions; shared lifecycle lives in phase5_landcover_core.mjs.
import { createHash } from "node:crypto";

export const config = Object.freeze({ phase: "5v", label: "Phase 5V", cityStyle: "reviewed", provinceText: "北京/天津/河北/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南", expectedAssertions: 71, stageModule: "phase5_landcover_stages/phase5v.mjs" });

const sha = (value) => createHash("sha256").update(value).digest("hex");
const NEW_TILES = {
  "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif": "55f74da5eb676d03dc53908b51bd93268d472324d83f77b84a6746ee88a09552",
  "ESA_WorldCover_10m_2021_v200_N42E114_Map.tif": "a1e624e3c1bb96377f830a0ff0680085a52fb69cdbd283aaf8a896f8f548763f",
  "ESA_WorldCover_10m_2021_v200_N42E117_Map.tif": "b2cfc7c487fd8165fa992751e7f0df733878a92767360b7364cffb1e20a136b0",
};
const HISTORICAL_IDS = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou", "phase5s_yunnan", "phase5u_beijing"];

export async function run(ctx) {
  const { browser, page, base, check, watch, jpeg, search, closeCity, cityAcceptance, errors, failedRequests } = ctx;
  const captures = new Map(), finalFrames = [];

  async function frameEvidence(p) {
    return p.evaluate(() => {
      const app = window.__app, canvas = document.getElementById("map"), city = app.state.selectedCity;
      return {
        canvas: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height,
        lens: app.state.lens?.id || null, city: city?.id || null,
        cityLandcover: document.querySelector("[data-city-landcover]")?.getAttribute("data-valid-samples") || null,
        legend: document.getElementById("legend")?.innerText || null,
        advisor: document.querySelector("[data-landcover-batch]")?.textContent || null,
      };
    });
  }
  async function captureFinal(p, name) {
    await p.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
    await p.waitForFunction(() => !window.__app.cam.moving);
    let previous = null, stable = 0;
    for (let i = 0; i < 40 && stable < 4; i++) {
      const current = await p.evaluate(() => document.getElementById("map").toDataURL("image/png"));
      stable = current === previous ? stable + 1 : 0; previous = current;
      if (stable < 4) await p.waitForTimeout(100);
    }
    if (stable < 4) throw new Error(`${name}: map canvas did not reach a stable final frame`);
    const before = await frameEvidence(p), first = await jpeg(p, name);
    const after = await frameEvidence(p), second = await p.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
    const { canvas: beforeCanvas, ...beforeState } = before, { canvas: afterCanvas, ...afterState } = after;
    const frameHash = sha(afterCanvas), firstHash = sha(first), secondHash = sha(second);
    const pixelDifference = await p.evaluate(async ([a, b]) => {
      const decode = async (base64) => { const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext("2d"); context.drawImage(image, 0, 0); return { data: context.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height }; };
      const x = await decode(a), y = await decode(b); let changed = 0, max = 0, square = 0, sum = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
      for (let i = 0; i < x.data.length; i++) { const delta = Math.abs(x.data[i] - y.data[i]); if (delta) { changed++; const pixel = i >> 2, px = pixel % x.width, py = Math.floor(pixel / x.width); minX = Math.min(minX, px); minY = Math.min(minY, py); maxX = Math.max(maxX, px); maxY = Math.max(maxY, py); } max = Math.max(max, delta); square += delta * delta; sum += delta; }
      return { changed, channels: x.data.length, max, rmse: Math.sqrt(square / x.data.length), mean: sum / x.data.length, bbox: changed ? [minX, minY, maxX + 1, maxY + 1] : null, bboxFraction: changed ? (maxX - minX + 1) * (maxY - minY + 1) / (x.width * x.height) : 0 };
    }, [first.toString("base64"), second.toString("base64")]);
    const consistentPixels = first.equals(second) || (pixelDifference.mean <= 0.25 && pixelDifference.bboxFraction <= 0.05);
    check(`${name} is the stable final frame at JPEG quality 90`, consistentPixels && sha(beforeCanvas) === frameHash && JSON.stringify(beforeState) === JSON.stringify(afterState) && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8, { frameHash, beforeFrameHash: sha(beforeCanvas), canvasMatches: sha(beforeCanvas) === frameHash, stateMatches: JSON.stringify(beforeState) === JSON.stringify(afterState), beforeState, state: afterState, firstHash, secondHash, bytes: first.length, pixelDifference });
    captures.set(name, first);
    finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, jpegSha256: firstHash, state: afterState, pixelDifference });
  }

  const initialCanvas = await page.evaluate(() => document.getElementById("map").toDataURL());
  const contract = await page.evaluate(() => {
    const app = window.__app, d = app.data.land_cover, a = app.data.admin_areas;
    const historicalIds = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou", "phase5s_yunnan", "phase5u_beijing"];
    const oldCells = new Set(historicalIds.flatMap((id) => Object.keys(d.batches[id].cells)));
    const tianjinCells = Object.keys(d.batches.phase5v_tianjin.cells), hebeiCells = Object.keys(d.batches.phase5v_hebei.cells);
    const cities = Object.fromEntries(["ne-1159151381", "ne-1159149907", "ne-1159147045", "ne-1159149909"].map((id) => { const c = app.data.cities.find((row) => row.id === id); return [id, { cell: c.cell, province: c.province_id, adcode: c.official_city?.adcode || null, aggregate: d.cells[String(c.cell)] || null }]; }));
    const areas = Object.fromEntries(["120101", "130102", "130100"].map((adcode) => { const area = a.areas.find((row) => row.adcode === adcode); return [adcode, { parent: area.parent_adcode, province: area.province_id, cell: area.cell }]; }));
    return {
      status: d.status, physical: app.data.world.physical.land_cover_status,
      provinces: d.province_adcodes, coverage: d.coverage, geometry: d.phase_5v_batch,
      batches: Object.fromEntries(Object.entries(d.batches).map(([id, b]) => [id, { cells: b.covered_cells, valid: b.valid_samples, matched: b.matched_samples, noData: b.no_data_samples }])),
      historicalIds, oldOverlap: [...new Set([...tianjinCells, ...hebeiCells])].filter((cell) => oldCells.has(cell)).length,
      newOverlap: tianjinCells.filter((cell) => hebeiCells.includes(cell)).length,
      nullOutside: app.data.world.cover.every((v, i) => v !== null || Object.values(app.data.world.pct).every((values) => values[i] === null)),
      admin: [a.coverage.prefecture.included, a.coverage.county.included, a.coverage.missing_counties, a.coverage.features], cities, areas,
      countiesEmpty: app.data.world.counties.length === 0 && app.data.world.county.every((v) => v === -1),
      taiwanNull: !d.province_adcodes.includes("710000") && app.data.world.states.every((state, owner) => state.fips !== "710000" || app.data.world.cover.every((v, i) => app.data.world.owner[i] !== owner || v === null)),
      southChinaSea: app.data.world.geography.some((g) => g.id === "100000_JD" && g.kind === "boundary" && g.main.length + g.inset.length > 0),
      tiles: d.coverage.tiles.map((t) => ({ file: t.file, tier: t.cache_tier, sha: t.sha256, samples: t.samples })),
    };
  });
  const allBatches = Object.values(contract.batches), tianjinCity = contract.cities["ne-1159151381"], shijiazhuangCity = contract.cities["ne-1159149907"];
  check("Phase 5V exact 63-tile twenty-province layered contract loads", contract.status === "partial_phase_5v" && contract.physical.startsWith("partial_phase_5v_beijing_tianjin_hebei_") && contract.provinces.join(",") === "110000,120000,130000,310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000,450000,460000,500000,510000,520000,530000" && contract.coverage.tile_count === 63 && contract.coverage.tile_bytes === 4931446224 && contract.coverage.primary_cache_bytes === 4185470937 && contract.coverage.extension_cache_bytes === 746698898 && contract.coverage.cache_bytes === 4932169835 && contract.coverage.primary_cache_bytes <= 4294967296 && contract.coverage.extension_cache_bytes <= 1073741824 && contract.coverage.uncovered_cells === 14640 - contract.coverage.covered_cells, { status: contract.status, coverage: contract.coverage });
  check("all sixteen historical batches plus Tianjin and Hebei add exactly", contract.geometry.base_cell_sha256 === "386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70" && Object.keys(contract.batches).length === 18 && contract.historicalIds.every((id) => Object.hasOwn(contract.batches, id)) && contract.batches.phase5u_beijing.valid === 400133 && contract.batches.phase5s_yunnan.valid === 7899001 && allBatches.reduce((n, b) => n + b.valid, 0) === contract.coverage.valid_samples && allBatches.reduce((n, b) => n + b.matched, 0) === contract.coverage.matched_samples && contract.coverage.valid_samples_delta_from_phase_5u === contract.batches.phase5v_tianjin.valid + contract.batches.phase5v_hebei.valid && contract.coverage.covered_cells_delta_from_phase_5u === contract.batches.phase5v_tianjin.cells + contract.batches.phase5v_hebei.cells - contract.newOverlap - contract.oldOverlap && contract.nullOutside, { batches: contract.batches, oldOverlap: contract.oldOverlap, newOverlap: contract.newOverlap });
  check("full Tianjin and Hebei geometry and all official intersections are frozen", contract.geometry.source_polygon_count === 6 && contract.geometry.source_ring_count === 6 && contract.geometry.source_vertex_count === 1391 && contract.geometry.source_geometries["120000"].polygon_count === 2 && contract.geometry.source_geometries["120000"].vertex_count === 254 && contract.geometry.source_geometries["120000"].theoretical_intersecting_tile_count === 4 && contract.geometry.source_geometries["130000"].polygon_count === 4 && contract.geometry.source_geometries["130000"].vertex_count === 1137 && contract.geometry.source_geometries["130000"].theoretical_intersecting_tile_count === 8 && contract.geometry.full_geometry_retained === true && contract.geometry.cropped_for_download_reduction === false && contract.geometry.added_tile_bytes === 190810744 && contract.geometry.added_cache_tier === "extension" && contract.geometry.unpublished_no_data_tiles.length === 0 && contract.geometry.added_tile_files.join(",") === Object.keys(NEW_TILES).join(","), contract.geometry);
  check("three new COGs are extension-tier with exact real hashes", Object.entries(NEW_TILES).every(([file, hash]) => contract.tiles.some((t) => t.file === file && t.tier === "extension" && t.sha === hash)) && contract.tiles.filter((t) => t.tier === "extension").length === 9 && contract.tiles.filter((t) => t.tier === "primary").length === 54 && contract.tiles.reduce((n, t) => n + t.samples, 0) === contract.coverage.matched_samples, contract.tiles.filter((t) => t.tier === "extension"));
  check("Taiwan, South China Sea, admin and county null protections survive", contract.taiwanNull && contract.southChinaSea && contract.admin.join("/") === "333/2819/23/3152" && contract.countiesEmpty, { admin: contract.admin, southChinaSea: contract.southChinaSea });
  const trade = await page.evaluate(async () => (await (await fetch("./data/trade.json")).json()));
  check("rail freight OD remains explicitly empty", trade.status === "empty_phase_1" && trade.routes.length === 0 && trade.zones.length === 0, trade);
  const catalog = await page.evaluate(async () => (await (await fetch("./data/sources.json")).json()).find((s) => s.id === "worldcover_2021"));
  check("source catalog records three official URLs, bytes, tiers, UTC and hashes", catalog.files.length === 66 && catalog.license.includes("CC BY 4.0") && Object.entries(NEW_TILES).every(([file, hash]) => catalog.files.some((f) => f.file === file && f.cache_tier === "extension" && f.sha256 === hash && f.url === f.final_url && f.url === `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/${file}` && f.retrieved)) && !JSON.stringify(catalog).includes("/home/"), catalog.files.filter((f) => Object.hasOwn(NEW_TILES, f.file)));

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(250);
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(300);
  const advisor = await page.locator(".adv-main").innerText();
  check("Land advisor reports actual totals, twenty provinces and additive Tianjin/Hebei batches", advisor.includes(`${contract.coverage.covered_cells} / 14640`) && advisor.includes(contract.coverage.valid_samples.toLocaleString("zh-CN")) && advisor.includes("仅北京/天津/河北/上海") && advisor.includes("Phase 5U 合并后的60个tile、2,045个网格/63,417,526个有效样本") && advisor.includes("N39E111/N42E114/N42E117") && await page.locator("[data-landcover-province]").count() === 20 && await page.locator("[data-city-landcover]").count() === 39, advisor.slice(0, 4000));
  const addedRows = await page.locator("[data-added-cover-tile]").evaluateAll((rows) => rows.map((row) => ({ file: row.dataset.addedCoverTile, tier: row.dataset.cacheTier, sha: row.dataset.sha256, samples: Number(row.children[2].textContent.replaceAll(",", "")) })));
  check("Land advisor exposes three new extension-tier source tiles", addedRows.length === 3 && addedRows.every((row) => row.tier === "extension" && NEW_TILES[row.file] === row.sha && row.samples > 0) && await page.locator('[data-landcover-batch]').getAttribute("data-added-tiles") === "3", addedRows);
  const cityRows = await page.locator('[data-city-landcover="ne-1159151381"], [data-city-landcover="ne-1159149907"], [data-city-landcover="ne-1159147045"], [data-city-landcover="ne-1159149909"]').evaluateAll((rows) => rows.map((row) => ({ id: row.dataset.cityLandcover, cell: Number(row.dataset.cell), valid: Number(row.dataset.validSamples) })));
  check("Land advisor Tianjin and Hebei city anchors use real raster samples", cityRows.length === 4 && cityRows.every((row) => row.valid > 0 && row.cell === contract.cities[row.id].cell && row.valid === contract.cities[row.id].aggregate?.valid_samples), cityRows);
  const adminRows = await page.locator("[data-phase5v-admin-anchor]").evaluateAll((rows) => rows.map((row) => ({ adcode: row.dataset.phase5vAdminAnchor, cell: Number(row.dataset.cell), valid: Number(row.dataset.validSamples) })));
  check("Land advisor uses real Heping and Changan representative cells", adminRows.length === 2 && adminRows.every((row) => row.cell === contract.areas[row.adcode].cell && row.valid === contract.cities[row.adcode === "120101" ? "ne-1159151381" : "ne-1159149907"].aggregate?.valid_samples), adminRows);
  check("desktop Land Advisor has no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(400);
  const lensAudit = await page.evaluate(({ tianjinCell, hebeiCell }) => ({ id: window.__app.state.lens?.id, tianjin: window.__app.state.lens?.values[tianjinCell], expectedTianjin: window.__app.data.land_cover.cells[String(tianjinCell)].class_shares["10"], hebei: window.__app.state.lens?.values[hebeiCell], expectedHebei: window.__app.data.land_cover.cells[String(hebeiCell)].class_shares["10"], nanjing: window.__app.state.lens?.values[8635], ningbo: window.__app.state.lens?.values[9373], nonnull: window.__app.state.lens?.values.filter((v) => v !== null).length, covered: window.__app.data.land_cover.coverage.covered_cells }), { tianjinCell: tianjinCity.cell, hebeiCell: shijiazhuangCity.cell });
  await page.locator("#legend .lg-more").click(); await page.waitForTimeout(150);
  const legendText = await page.locator("#legend").innerText();
  check("tree lens and legend use real Tianjin/Hebei and protected historical shares", lensAudit.id === "landcover_tree_share" && lensAudit.tianjin === lensAudit.expectedTianjin && lensAudit.hebei === lensAudit.expectedHebei && lensAudit.nanjing === 0.36692702 && lensAudit.ningbo === 0.56349865 && lensAudit.nonnull === lensAudit.covered && legendText.includes("Phase 5V") && legendText.includes("天津") && legendText.includes("河北"), { lensAudit, legendText });
  check("Tianjin/Hebei tree lens changes the actual map canvas", sha(initialCanvas) !== sha(await page.evaluate(() => document.getElementById("map").toDataURL())));
  await captureFinal(page, "phase5v-tianjin-hebei-desktop.jpg");
  await page.locator(".adv-close").click();

  async function tooltipAcceptance(spec) {
    await search(page, spec.zh); await closeCity(page);
    const hover = await page.evaluate((cell) => { const app = window.__app, x = app.w.grid.cx(cell), y = app.w.grid.cy(cell); app.flyTo(x, y, Math.max(5, app.cam.fitScale * 18), 0); return { x, y }; }, spec.cell);
    await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(300);
    const center = await page.evaluate(({ x, y }) => window.__app.cam.toScreen(x, y), hover);
    let tooltip = "";
    for (const [dx, dy] of [[28, 0], [-28, 0], [0, 28], [0, -28], [36, 18], [-36, -18]]) {
      await page.mouse.move(center[0] + dx, center[1] + dy); await page.waitForTimeout(180);
      if (await page.locator(`[data-land-cover-cell="${spec.cell}"]`).count()) { tooltip = await page.locator("#tooltip").innerText(); break; }
    }
    const expectedTree = await page.evaluate((cell) => (window.__app.data.land_cover.cells[String(cell)].class_shares["10"] * 100).toFixed(2), spec.cell);
    check(`${spec.en} real map tooltip shows source class and exact tree share`, tooltip.includes(spec.zh) && tooltip.includes("ESA 2021") && tooltip.includes(`树木 ${expectedTree}%`) && tooltip.includes("250 m源像素抽样"), { tooltip, expectedTree });
  }
  await tooltipAcceptance({ zh: "天津", en: "Tianjin", cell: tianjinCity.cell });
  await tooltipAcceptance({ zh: "石家庄", en: "Shijiazhuang", cell: shijiazhuangCity.cell });
  await search(page, "120101");
  check("Heping search preserves direct county to Tianjin parent and cell", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "120101" && window.__app.state.selectedAdminArea?.parent_adcode === "120000" && window.__app.state.selectedAdminArea?.province_id === "120000" && window.__app.adminAreas.selected?.main?.length > 0));
  await search(page, "130102");
  check("Changan search preserves county to Shijiazhuang prefecture path", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130102" && window.__app.state.selectedAdminArea?.parent_adcode === "130100" && window.__app.state.selectedAdminArea?.province_id === "130000" && window.__app.adminAreas.selected?.main?.length > 0));
  await search(page, "130100");
  check("Shijiazhuang prefecture selection retains Hebei province parent", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130100" && window.__app.state.selectedAdminArea?.parent_adcode === "130000" && window.__app.state.selectedAdminArea?.province_id === "130000" && window.__app.adminAreas.selected?.main?.length > 0));
  await search(page, "河北");
  check("Chinese Hebei search selects the real 130000 province", await page.evaluate(() => window.__app.state.selectedState != null && window.__app.data.world.states[window.__app.state.selectedState]?.fips === "130000" && window.__app.state.selectedCity === null));
  await search(page, "Hebei");
  check("English Hebei search selects the real 130000 province", await page.evaluate(() => window.__app.state.selectedState != null && window.__app.data.world.states[window.__app.state.selectedState]?.fips === "130000" && window.__app.state.selectedCity === null));

  const specs = [
    { zh: "天津", en: "Tianjin", id: "ne-1159151381", adcode: "120000", cell: tianjinCity.cell },
    { zh: "石家庄", en: "Shijiazhuang", id: "ne-1159149907", adcode: "130100", cell: shijiazhuangCity.cell },
    { zh: "北京", en: "Beijing", id: "ne-1159151595", adcode: "110000", cell: 5943 },
    { zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
    { zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  ];
  for (const spec of specs) await cityAcceptance(page, spec, null);
  await search(page, "天津"); await page.locator(".cv-open").click(); await page.waitForSelector(".cv-name");
  await page.locator('[data-tab="landcover"]').click(); await page.waitForSelector('[data-city-landcover="ne-1159151381"]');
  check("desktop Tianjin City View final table is nonempty and raster-backed", await page.locator("[data-city-cover-class]").count() === 11 && Number(await page.locator('[data-city-landcover="ne-1159151381"]').getAttribute("data-valid-samples")) > 0 && (await page.locator('[data-city-landcover="ne-1159151381"]').innerText()).includes("CC BY 4.0"));
  await captureFinal(page, "phase5v-tianjin-cityview.jpg"); await closeCity(page);

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage(); watch(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  check("390px mobile initial map has no horizontal overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.locator("#btn-advisors").click(); await mobile.waitForTimeout(250); await mobile.locator('.adv-tabs [data-adv="land"]').click(); await mobile.waitForTimeout(300);
  await mobile.locator("[data-tree-lens]").scrollIntoViewIfNeeded(); await mobile.locator("[data-tree-lens]").click(); await mobile.waitForTimeout(300);
  const mobileLens = await mobile.evaluate(({ tianjinCell, hebeiCell }) => ({ id: window.__app.state.lens?.id, tianjin: window.__app.state.lens?.values[tianjinCell], expectedTianjin: window.__app.data.land_cover.cells[String(tianjinCell)].class_shares["10"], hebei: window.__app.state.lens?.values[hebeiCell], expectedHebei: window.__app.data.land_cover.cells[String(hebeiCell)].class_shares["10"], scrollWidth: document.documentElement.scrollWidth, innerWidth }), { tianjinCell: tianjinCity.cell, hebeiCell: shijiazhuangCity.cell });
  mobileLens.description = await mobile.evaluate(() => window.__app.state.lens?.description || "");
  const mobileLegend = await mobile.locator("#legend").innerText();
  check("390px mobile Tianjin/Hebei tree lens and legend activate without overflow", mobileLens.id === "landcover_tree_share" && mobileLens.tianjin === mobileLens.expectedTianjin && mobileLens.hebei === mobileLens.expectedHebei && mobileLens.scrollWidth <= mobileLens.innerWidth + 1 && mobileLens.description.includes("Phase 5V") && mobileLens.description.includes("天津") && mobileLens.description.includes("河北") && mobileLegend.includes("树木覆盖") && mobileLegend.includes("ESA 2021"), { mobileLens, mobileLegend });
  await captureFinal(mobile, "phase5v-mobile-landcover.jpg"); await mobile.locator(".adv-close").click();
  await cityAcceptance(mobile, specs[0], null); await cityAcceptance(mobile, specs[1], null);
  await search(mobile, "天津"); await mobile.locator(".cv-open").click(); await mobile.waitForSelector(".cv-name");
  await mobile.locator('[data-tab="landcover"]').click(); await mobile.waitForSelector('[data-city-landcover="ne-1159151381"]');
  check("390px mobile Tianjin City View final table is nonempty without overflow", await mobile.locator("[data-city-cover-class]").count() === 11 && await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await captureFinal(mobile, "phase5v-mobile-tianjin.jpg");
  await mobileContext.close();

  const audit = await browser.newPage(); watch(audit);
  for (const [name, body] of captures) {
    const decoded = await audit.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0;
      for (let i = 0; i < pixels.length; i += 28) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++;
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean };
    }, body.toString("base64"));
    const frame = finalFrames.find((row) => row.file === name);
    check(`${name} decodes to its nonuniform final frame`, decoded.width === frame.width && decoded.height === frame.height && decoded.uniqueColors > 100 && decoded.variance > 100 && sha(body) === frame.jpegSha256, { name, bytes: body.length, decoded, jpegSha256: frame.jpegSha256 });
  }
  await audit.close();
  check("desktop/mobile Chromium has no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  return { finalFrames };
}

// Real Chromium/Playwright acceptance through Phase 5W, including nationwide geometry and all prior modules.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { landcoverContractChecks } from "./browser_smoke_landcover.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ac");
const SCREENSHOTS = path.join(OUT, "screenshots");
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: !!ok, evidence });
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app, city = app.state.selectedCity, admin = app.state.selectedAdminArea;
    const landcover = document.querySelector("[data-city-landcover]");
    return {
      width: innerWidth, height: innerHeight, lens: app.state.lens?.id || null, mode: app.mode,
      city: city?.id || null, cityAdcode: city?.official_city?.adcode || null,
      admin: admin?.adcode || null, adminLevel: admin?.level || null,
      mapAdmin: document.getElementById("map").dataset.adminSelection || null,
      activeTab: document.querySelector('.cv-tabs [data-tab][aria-selected="true"]')?.dataset.tab || null,
      landcover: landcover ? { id: landcover.dataset.cityLandcover, cell: landcover.dataset.cell, valid: landcover.dataset.validSamples } : null,
      landAdvisor: document.querySelector('.adv-tabs [data-adv="land"]')?.getAttribute("aria-selected") || null,
      query: document.getElementById("search-input")?.value || "",
      scrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
async function captureFinal(page, name) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} #search-input{caret-color:transparent!important}" });
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.waitForTimeout(300);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash, secondHash, bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: firstHash, state: afterUI });
}
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const watch = (target) => {
    target.on("pageerror", (e) => errors.push(String(e)));
    target.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    target.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
  };
  watch(page);
  for (let i = 0; i < 60; i++) {
    try { const r = await page.request.get(base); if (r.ok()) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await page.evaluate(async () => { await Promise.all([window.__app.loadData("admin_areas"), window.__app.loadData("land_cover")]); });
  check("main title and China brand", (await page.title()).includes("中华方略图"));
  check("all extension groups install", await page.evaluate(() => window.__app.extensions.length === 3), await page.evaluate(() => window.__app.extensions));
  check("34 provinces plus boundary", await page.evaluate(() => window.__app.data.world.states.length === 34 && window.__app.data.world.geography.length === 35));
  check("80 Natural Earth cities", await page.evaluate(() => window.__app.data.cities.length === 80));
  const physical = await page.evaluate(() => {
    const w = window.__app.data.world;
    return {
      ...w.physical,
      waterClasses: [...new Set(w.water)],
      reliefClasses: [...new Set(w.relief.filter((v) => v != null))],
      negativeDepths: w.elev.filter((v, i) => v != null && w.water[i] && v < 0).length,
      nullDepths: w.elev.filter((v, i) => v == null && w.water[i]).length,
      riverPointsValid: w.rivers.every((r) => r.pts.length >= 4 && r.pts.length % 2 === 0 && r.pts.every(Number.isFinite)),
      riverSources: w.rivers.every((r) => r.source === "natural_earth_hydro"),
      lakeNames: [...new Set(w.lake_names.filter(Boolean))],
    };
  });
  check("all land cells have real ETOPO elevation", physical.land_with_elevation === physical.land_cells && physical.land_cells > 5000, physical);
  check("water has negative ETOPO depths and honest null coverage", physical.negativeDepths === physical.water_with_depth && physical.nullDepths > 0, physical);
  check("water and relief classes are real and separated", [0, 1, 2, 3].every((v) => physical.waterClasses.includes(v)) && [0, 1, 2, 3].every((v) => physical.reliefClasses.includes(v)), physical);
  check("Natural Earth lake names and river geometry load", physical.lakeNames.includes("青海湖") && physical.river_parts > 0 && physical.riverPointsValid && physical.riverSources, physical);
  check("Phase 5W land cover status is real and explicitly scoped", physical.land_cover_status === "partial_phase_5w_beijing_tianjin_hebei_shanxi_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan");
  const landContract = await page.evaluate(() => {
    const d = window.__app.data.land_cover, w = window.__app.data.world;
    const anchorIds = ["ne-1159151385", "ne-1159149925", "ne-1159151365", "ne-1159146991"];
    return {
      doc: d,
      world: {
        physical: { land_cover_status: w.physical.land_cover_status }, cover: w.cover, pct: w.pct, owner: w.owner,
        states: w.states.map((state) => ({ fips: state.fips })),
        geography: w.geography.filter((row) => row.id === "100000_JD"),
      },
      cities: window.__app.data.cities.filter((city) => anchorIds.includes(city.id)),
      covered: d.coverage.covered_cells, valid: d.coverage.valid_samples,
      nanjing: d.cells["8635"], ningbo: d.cells["9373"], taiyuan: d.cells["6668"], datong: d.cells["5937"],
    };
  });
  for (const result of landcoverContractChecks(landContract.doc, landContract.world, landContract.cities)) {
    check(result.name, result.pass, result.evidence);
  }
  check("Nanjing and Ningbo have measured source-sample class shares", landContract.nanjing.valid_samples === 35721 && landContract.nanjing.class_shares["10"] === 0.36692702 && landContract.ningbo.valid_samples === 34859 && landContract.ningbo.class_shares["10"] === 0.56349865, { nanjing: landContract.nanjing, ningbo: landContract.ningbo });
  check("Taiyuan and Datong have measured Phase 5W source-sample class shares", landContract.taiyuan.valid_samples === 38394 && landContract.taiyuan.class_shares["10"] === 0.2993176 && landContract.datong.valid_samples === 39466 && landContract.datong.class_shares["10"] === 0.02576902, { taiyuan: landContract.taiyuan, datong: landContract.datong });
  const pixels = await page.locator("#map").evaluate((cv) => {
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set(); let nonblank = 0;
    for (let i = 0; i < d.length; i += 1600) { colors.add(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`); if (d[i + 3] && (d[i] || d[i + 1] || d[i + 2])) nonblank++; }
    return { uniqueColors: colors.size, nonblank };
  });
  check("Canvas map is nonblank and colourful", pixels.uniqueColors > 30 && pixels.nonblank > 100, pixels);
  check("South China Sea inset drawn", await page.locator("#map").getAttribute("data-inset") === "rendered");
  await mkdir(SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-home.png") });
  await page.waitForFunction(() => document.getElementById("map").dataset.adminBoundaries === "333" && document.getElementById("map").dataset.adminAreas === "3152");
  check("national LOD loads 3152 real paths but draws only 333 prefecture outlines", await page.evaluate(() => window.__app.adminAreas.pathCount === 3152 && document.getElementById("map").dataset.adminBoundaries === "333" && document.getElementById("map").dataset.adminCountyBoundaries === "0"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5d-nationwide-desktop.png") });

  const scale0 = await page.evaluate(() => window.__app.cam.scale);
  await page.keyboard.press("+"); await page.waitForTimeout(300);
  check("zoom control changes real camera", await page.evaluate((s) => window.__app.cam.scale > s, scale0));
  await page.keyboard.press("0"); await page.waitForTimeout(900);
  check("0 resets to the home view", await page.evaluate(() => Math.abs(window.__app.cam.scale - window.__app.cam.fitScale) / window.__app.cam.fitScale < 0.01));
  const x0 = await page.evaluate(() => window.__app.cam.x);
  await page.keyboard.down("ArrowRight"); await page.waitForTimeout(300); await page.keyboard.up("ArrowRight"); await page.waitForTimeout(150);
  check("keyboard pan changes real camera", await page.evaluate((x) => Math.abs(window.__app.cam.x - x) > 1, x0));
  await page.evaluate(() => window.__app.home()); await page.waitForTimeout(900);

  for (const id of ["gdp", "population", "city_population"]) {
    await page.locator(`#lens-quick [data-id="${id}"]`).click(); await page.waitForTimeout(250);
    check(`lens ${id} switches`, await page.evaluate((id) => window.__app.state.lens?.id === id, id));
    check(`lens ${id} legend is visible`, await page.locator("#legend").isVisible());
  }
  await page.locator('#lens-quick [data-id=""]').click();
  check("twenty full-grid lenses are available", await page.evaluate(() => window.__app.data.lenses.lenses.length === 20));
  for (const id of ["elevation", "water_depth", "relief"]) {
    await page.locator("#btn-lenses").click();
    await page.locator(`#lens-picker [data-id="${id}"]`).click(); await page.waitForTimeout(400);
    check(`physical lens ${id} switches through grouped picker`, await page.evaluate((id) => window.__app.state.lens?.id === id, id));
    check(`physical lens ${id} documents unavailable coverage`, (await page.locator("#legend").innerText()).includes("暂无数据"));
  }
  await page.locator('#lens-quick [data-id=""]').click();

  async function hoverCell(cell) {
    await page.evaluate((cell) => {
      const app = window.__app, x = app.w.grid.cx(cell), y = app.w.grid.cy(cell);
      app.flyTo(x, y, Math.max(2.2, app.cam.fitScale * 10), 0);
    }, cell);
    await page.waitForFunction(() => !window.__app.cam.moving, null, { timeout: 10000 });
    await page.waitForTimeout(250);
    const point = await page.evaluate((cell) => window.__app.cam.toScreen(window.__app.w.grid.cx(cell), window.__app.w.grid.cy(cell)), cell);
    await page.mouse.move(point[0], point[1]); await page.waitForTimeout(200);
    return page.locator("#tooltip").innerText();
  }
  const highlandCell = await page.evaluate(() => {
    const w = window.__app.data.world;
    let best = -1; for (let i = 0; i < w.owner.length; i++) if (w.owner[i] >= 0 && (best < 0 || w.elev_max[i] > w.elev_max[best])) best = i;
    return best;
  });
  const highlandTip = await hoverCell(highlandCell);
  check("real highland tooltip shows ETOPO mean and relief", highlandTip.includes("ETOPO1") && highlandTip.includes("m") && !highlandTip.includes("不是 0 m"), highlandTip);
  const highlandPixels = await page.locator("#map").evaluate((cv) => {
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set(); for (let i = 0; i < d.length; i += 1600) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`);
    return { uniqueColors: colors.size };
  });
  check("highland painted frame is nonuniform", highlandPixels.uniqueColors > 30, highlandPixels);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-highland.png") });
  const depthCell = await page.evaluate(() => window.__app.data.world.water.findIndex((w, i) => w === 1 && window.__app.data.world.elev[i] < -1000));
  await page.locator("#btn-lenses").click(); await page.locator('#lens-picker [data-id="water_depth"]').click(); await page.waitForTimeout(400);
  check("water-depth lens changes actual water pixel colours", await page.evaluate((cell) => {
    const app = window.__app, w = app.w;
    const terrain = w.terrainColors[cell];
    return w.rgb[cell].some((v, k) => Math.abs(v - terrain[k]) > 2);
  }, depthCell));
  const depthTip = await hoverCell(depthCell);
  check("real ocean tooltip shows source-derived depth", depthTip.includes("平均水深") && depthTip.includes("ETOPO1"), depthTip);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-ocean.png") });
  const lakeCell = await page.evaluate(() => window.__app.data.world.lake_names.findIndex((n) => n === "青海湖"));
  const lakeTip = await hoverCell(lakeCell);
  check("Natural Earth lake is rendered and named in tooltip", lakeTip.includes("青海湖") && lakeTip.includes("ETOPO1"), lakeTip);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-lake.png") });
  await page.keyboard.press("0"); await page.waitForTimeout(900);

  async function findNearbyHit(point, kind, id) {
    return page.evaluate(({ point, kind, id }) => {
      const app = window.__app;
      for (let dy = -80; dy <= 80; dy += 4) for (let dx = -80; dx <= 80; dx += 4) {
        const x = point[0] + dx, y = point[1] + dy;
        if (kind === "resource" && app.hitResource(x, y)?.name === id) return [x, y];
        if (kind === "airport" && (app.hitLayer(x, y)?.item?.iata === id || app.hitLayer(x, y)?.item?.data?.iata === id)) return [x, y];
        if (kind === "earthquake" && app.hitLayer(x, y)?.item?.id === id) return [x, y];
        if (kind === "wonder" && app.hitLayer(x, y)?.item?.data?.id === id) return [x, y];
      }
      return null;
    }, { point, kind, id });
  }

  async function search(q) {
    await page.locator("#search-input").fill(q); await page.locator("#search-input").press("Enter"); await page.waitForTimeout(950);
  }
  async function checkButtonContrast(target, selector, label, { compactText = false } = {}) {
    const locator = target.locator(selector);
    await locator.scrollIntoViewIfNeeded();
    await locator.evaluate((button) => button.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    const evidence = await locator.evaluate((button) => {
      const style = getComputedStyle(button), rect = button.getBoundingClientRect();
      const rgb = (value) => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      const luminance = (value) => {
        const channels = rgb(value).map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const textL = luminance(style.color), backgroundL = luminance(style.backgroundColor);
      const ratio = (Math.max(textL, backgroundL) + 0.05) / (Math.min(textL, backgroundL) + 0.05);
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        color: style.color, background: style.backgroundColor, appearance: style.appearance, ratio: Number(ratio.toFixed(3)),
        width: rect.width, height: rect.height, display: style.display, visibility: style.visibility, opacity: style.opacity,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, viewport: [innerWidth, innerHeight],
        inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        hit: hit === button || button.contains(hit),
      };
    });
    const widthPass = compactText ? evidence.width > 0 : evidence.width >= 100;
    check(`${label} is visibly rendered with WCAG AA text contrast`, evidence.ratio >= 4.5 && widthPass && evidence.height >= 30 && evidence.display === "block" && evidence.visibility === "visible" && evidence.opacity === "1" && evidence.inViewport && evidence.hit, { ...evidence, compactText, widthPass });
  }
  await search("广东");
  check("Chinese province search and exact GDP", await page.locator('[data-gdp="14148890"]').count() === 1);
  check("Chinese province exact census population", await page.locator('[data-population="126012510"]').count() === 1);
  await page.keyboard.press("Escape");
  await search("香港");
  check("Hong Kong missing values remain explicitly unavailable", (await page.locator("#city-panel").innerText()).includes("暂无数据"));
  check("Hong Kong null is not zero", await page.locator('[data-gdp="0"], [data-population="0"]').count() === 0);
  await page.keyboard.press("Escape");
  await search("Shenzhen");
  check("English city search opens reviewed Chinese label", (await page.locator("#city-panel").innerText()).includes("深圳"));
  check("Natural Earth city population exact", await page.locator('[data-city-population="7581000"]').count() === 1);
  await page.locator(".cv-open").click(); await page.waitForTimeout(700);
  await page.waitForSelector("[data-citizen-province]", { timeout: 10000 });
  check("City View renders reviewed province census context", await page.locator("[data-citizen-province]").getAttribute("data-citizen-province") === "440000");
  check("City View does not invent job districts", await page.locator("[data-no-job-districts]").count() > 0);
  check("City View retains six original sections plus Phase 5B land cover", await page.locator(".cv-dock [data-tab]").count() === 7 && ["citizens", "districts", "economy", "workforce", "resources", "compare", "landcover"].every(async (id) => await page.locator(`.cv-dock [data-tab="${id}"]`).count() === 1));
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");

  await page.locator("#notice-sources").click();
  check("sources dialog opens", await page.locator("#pedia").isVisible());
  const sourceText = await page.locator("#pedia-body").innerText();
  check("all twenty-two source bibliographies and checksums visible", ["DataV", "Natural Earth", "GDP", "人口", "ETOPO1", "WRI", "MRDS", "OurAirports", "CAAC", "国家统计局", "人口普查年鉴", "普通高等学校", "双一流", "财政部", "退役军人", "行政区划代码", "SHA-256"].every((s) => sourceText.includes(s)));
  check("source page has twenty-two documented source entries", await page.locator("#pedia-body h4").count() === 22);
  check("source page exposes exact national cache and county-response audit", sourceText.includes("逐字节复用 datav_cities") && sourceText.includes("reused_from_cache=datav_cities") && sourceText.includes("320000_full.json") && sourceText.includes("650000_full.json") && sourceText.includes("652800_full.json") && sourceText.includes("330200_full.json") && sourceText.includes("2819/2842") && sourceText.includes("23个"));
  check("ETOPO final URL, metres and exact hash are documented", sourceText.includes("d90330fedcd183c5786d4b746636022424bffc8f28cadc7063fffa2ba4a2c0e2") && sourceText.includes("coastwatch.pfeg.noaa.gov/erddap") && sourceText.includes("metres"));
  await page.locator("#pedia [data-close]").click();
  check("sources dialog closes", !(await page.locator("#pedia").isVisible()));
  await page.locator("#btn-pedia").click();
  await page.locator('#pedia-nav [data-page="资源与设施"]').click();
  check("Almanac documents WRI/MRDS/transport/airport semantics", (await page.locator("#pedia-body").innerText()).includes("500 MW") && (await page.locator("#pedia-body").innerText()).includes("不代表运营矿山或产量"));
  await page.locator('#pedia-nav [data-page="物理事件"]').click();
  check("Almanac distinguishes earthquakes from declarations", (await page.locator("#pedia-body").innerText()).includes("伤亡、损失与灾害声明信息暂缺"));
  await page.keyboard.press("Escape");
  await page.locator("#btn-share").click();
  check("share dialog preserved", await page.locator("#share-pop").isVisible());
  const sharePixels = await page.evaluate(async () => {
    const { composeImage } = await import("./js/app/share.js");
    const cv = composeImage(window.__app.shareInfo());
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    let nonblank = 0; for (let i = 0; i < d.length; i += 4000) if (d[i + 3]) nonblank++;
    return { width: cv.width, height: cv.height, nonblank };
  });
  check("share image renders a real China map", sharePixels.width === 1600 && sharePixels.height === 900 && sharePixels.nonblank > 1000, sharePixels);
  await page.keyboard.press("Escape");

  // Phase 3: real resources, transport, airports and physical events.
  const phase3 = await page.evaluate(() => ({
    resources: window.__app.data.resources.items.length,
    wri: window.__app.data.resources.items.filter((r) => r.source === "wri_power").length,
    mrds: window.__app.data.resources.items.filter((r) => r.source === "usgs_mrds").length,
    mrdsNull: window.__app.data.resources.items.filter((r) => r.source === "usgs_mrds").every((r) => r.value === null),
    roads: window.__app.data.infrastructure.roads.length,
    rail: window.__app.data.infrastructure.rail.length,
    airports: window.__app.data.infrastructure.airports.length,
    caac: window.__app.data.infrastructure.caac.joined,
    events: window.__app.data.disasters.events.length,
    ports: window.__app.data.infrastructure.ports.length,
    portStatus: window.__app.data.infrastructure.ports_status,
    portLocationsNull: window.__app.data.infrastructure.ports.every((p) => p.cell === null && p.x === null && p.y === null && p.coordinates === null && p.province_id === null),
    mappedPorts: window.__app.mapArt.model.ports.length,
  }));
  check("real WRI/MRDS resource inventory and MRDS nulls", phase3.resources === 1905 && phase3.wri === 852 && phase3.mrds === 1053 && phase3.mrdsNull, phase3);
  check("real transport, airport and event inventories", phase3.roads === 6657 && phase3.rail === 1642 && phase3.airports === 585 && phase3.caac === 65 && phase3.events === 851, phase3);
  check("23 throughput-only ports have null locations and zero map glyphs", phase3.ports === 23 && phase3.portStatus === "throughput_only_locations_unavailable" && phase3.portLocationsNull && phase3.mappedPorts === 0, phase3);
  const earthquakeCoverage = await page.evaluate(() => {
    const app = window.__app, w = app.data.world;
    const lens = app.data.lenses.lenses.find((l) => l.id === "earthquakes");
    const counts = new Map(Object.entries(app.data.disasters.summary.cell_counts).map(([cell, count]) => [Number(cell), count]));
    const exact = lens.values.every((value, cell) => value === (w.china_mask[cell] || counts.has(cell) ? counts.get(cell) || 0 : null));
    const offshore = [...counts.keys()].filter((cell) => w.water[cell]);
    return { exact, offshoreCells: offshore.length, offshoreCounts: offshore.every((cell) => lens.values[cell] === counts.get(cell)), nullWater: lens.values.some((value, cell) => w.water[cell] && value === null) };
  });
  check("earthquake lens reconciles land zeros, offshore events and null water", earthquakeCoverage.exact && earthquakeCoverage.offshoreCells > 0 && earthquakeCoverage.offshoreCounts && earthquakeCoverage.nullWater, earthquakeCoverage);
  check("resource toggle is enabled with populated data", await page.locator("#btn-res").isEnabled());
  const resource = await page.evaluate(() => {
    const rows = window.__app.data.resources.items.filter((r) => r.source === "wri_power" && r.cell != null);
    return { ...rows.sort((a, b) => b.value - a.value)[0] };
  });
  await page.evaluate((r) => window.__app.flyTo(r.x, r.y, 3, 0), resource);
  await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(500);
  const resourcePoint = await findNearbyHit(await page.evaluate((r) => window.__app.cam.toScreen(r.x, r.y), resource), "resource", resource.name);
  check("real resource glyph is hit-tested", !!resourcePoint, resourcePoint);
  await page.mouse.move(resourcePoint[0], resourcePoint[1]); await page.waitForTimeout(200);
  const resourceTip = await page.locator("#tooltip").innerText();
  check("resource tooltip identifies WRI semantics", resourceTip.includes("WRI") || resourceTip.includes("wri_power"), { text: resourceTip, hidden: await page.locator("#tooltip").isHidden() });
  await page.mouse.click(resourcePoint[0], resourcePoint[1]); await page.waitForTimeout(450);
  check("resource click opens exact record panel", (await page.locator("#city-panel").innerText()).includes(resource.name));
  await page.keyboard.press("Escape");
  await page.keyboard.press("r"); check("R hides resources", await page.evaluate(() => !window.__app.state.showResources));
  await page.keyboard.press("r"); check("R restores resources", await page.evaluate(() => window.__app.state.showResources));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-resource.png") });

  for (const id of ["roads", "rail", "hubs", "earthquakes"]) {
    const before = await page.evaluate((id) => !!window.__app.mapArt.on[id], id);
    await page.locator("#btn-maplayers").click();
    await page.locator(`[data-toggle="${id}"]`).click();
    check(`map switch ${id} changes layer state`, await page.evaluate(({ id, before }) => !!window.__app.mapArt.on[id] !== before, { id, before }));
    await page.locator(`[data-toggle="${id}"]`).click();
    check(`map switch ${id} restores prior state`, await page.evaluate(({ id, before }) => !!window.__app.mapArt.on[id] === before, { id, before }));
    await page.keyboard.press("Escape");
  }
  check("Natural Earth paths feed the actual road/rail renderer", await page.evaluate(() => window.__app.mapArt.model.net.counts.roads === 6657 && window.__app.mapArt.model.net.counts.rail === 1642));
  check("schematic wonders stay below precise airport glyphs", await page.evaluate(() => window.__app.staticLayers().find((l) => l.id === "wonders").z < window.__app.staticLayers().find((l) => l.id === "hubs").z));
  const airport = await page.evaluate(() => {
    const data = window.__app.data.infrastructure.airports.find((a) => a.iata === "PVG");
    const drawn = window.__app.mapArt.model.airports.find((a) => a.data.iata === "PVG");
    return { ...data, renderedX: drawn?.x, renderedY: drawn?.y };
  });
  check("PVG airport is present in the placement model", Number.isFinite(airport.renderedX) && Number.isFinite(airport.renderedY), airport);
  await page.evaluate((a) => window.__app.flyTo(a.renderedX, a.renderedY, 3.5, 0), airport);
  await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(500);
  const airportPoint = await findNearbyHit(await page.evaluate((a) => window.__app.cam.toScreen(a.renderedX, a.renderedY), airport), "airport", "PVG");
  const airportHit = await page.evaluate(([x, y]) => window.__app.hitLayer(x, y), airportPoint);
  check("airport glyph is hit-tested", airportHit?.item?.data?.iata === "PVG", airportHit);
  await page.mouse.click(airportPoint[0], airportPoint[1]); await page.waitForTimeout(450);
  const airportPanel = await page.locator("#city-panel").innerText();
  check("airport record has exact CAAC passengers/cargo/movements", airportPanel.includes("76,787,039") && airportPanel.includes("3,778,331.004") && airportPanel.includes("528,074"), airportPanel);
  check("airport record does not confuse enplanements", !airportPanel.includes("enplanements") && airportPanel.includes("非登机人数"));
  await page.keyboard.press("Escape");
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-airport.png") });
  await page.locator("#btn-maplayers").click(); await page.locator('[data-toggle="earthquakes"]').click(); await page.keyboard.press("Escape");

  const earthquake = await page.evaluate(() => ({ ...[...window.__app.data.disasters.events].sort((a, b) => b.magnitude - a.magnitude)[0] }));
  await page.evaluate((e) => window.__app.flyTo(e.x, e.y, 3, 0), earthquake);
  await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(500);
  const eventPoint = await findNearbyHit(await page.evaluate((e) => window.__app.cam.toScreen(e.x, e.y), earthquake), "earthquake", earthquake.id);
  const eventHit = await page.evaluate(([x, y]) => window.__app.hitLayer(x, y), eventPoint);
  check("earthquake glyph is hit-tested", eventHit?.item?.id === earthquake.id, eventHit);
  await page.mouse.click(eventPoint[0], eventPoint[1]); await page.waitForTimeout(450);
  const eventPanel = await page.locator("#city-panel").innerText();
  check("earthquake record has real magnitude/depth and physical caveat", eventPanel.includes(earthquake.id) && eventPanel.includes("物理事件") && eventPanel.includes("不是灾害声明"), eventPanel);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-earthquake.png") });

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(400);
  const advisors = ["energy", "economy", "people", "prosperity", "knowledge", "land", "military", "commerce", "culture", "explorer"];
  for (const id of advisors) {
    await page.locator(`.adv-tabs [data-adv="${id}"]`).click(); await page.waitForTimeout(220);
    const text = await page.locator(".adv-main").innerText();
    check(`advisor ${id} renders without fabricated data`, text.length > 30 && !/Something went wrong|could not load/.test(text));
  }
  await page.locator('.adv-tabs [data-adv="economy"]').click(); await page.waitForTimeout(250);
  check("economy advisor has exact Guangdong GDP", (await page.locator(".adv-main").innerText()).includes("14,148,890 百万 CNY"));
  await page.locator('.adv-tabs [data-adv="energy"]').click(); await page.waitForTimeout(500);
  const energyText = await page.locator(".adv-main").innerText();
  check("Energy advisor uses real WRI/MRDS source text", energyText.includes("WRI") && energyText.includes("MRDS") && !energyText.includes("EIA-860"));
  await page.locator('input[aria-label="Minimum power-site capacity in MW"]').evaluate((input) => { input.value = "1000"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  check("Energy minimum-MW filter updates actual map filter", await page.evaluate(() => window.__app.state.resourceFilter?.minValue === 1000 && ![...window.__app.state.resourceFilter.types].includes("mineral_deposit")));
  check("Energy site table and capacity chart remain populated", await page.locator('.adv-main [role="row"]').count() > 0 && await page.locator(".adv-main .adv-bar").count() > 0);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-energy.png") });
  await page.locator('.adv-tabs [data-adv="commerce"]').click(); await page.waitForTimeout(400);
  await page.locator('[data-metric="cargo_tonnes"]').click();
  await page.locator("[data-query]").fill("PVG");
  const commerceText = await page.locator(".adv-main").innerText();
  check("Commerce CAAC metric/search shows exact PVG cargo tonnes", commerceText.includes("3,778,331.004") && commerceText.includes("吨"), commerceText.slice(0, 500));
  check("Commerce retains honest port/freight gaps", commerceText.includes("港口位置信息暂缺") && commerceText.includes("货运路径数据暂不可用"));
  check("Commerce lists 23 NBS coastal ports and national control", await page.locator("[data-port-row]").count() === 23 && commerceText.includes("1,121,779 万吨") && commerceText.includes("不是 23 个列出港口求和"), commerceText.slice(0, 1000));
  await page.locator("[data-port-query]").fill("上海");
  const shanghaiPort = await page.locator('[data-port-row="nbs16-25-shanghai"]');
  check("Commerce port search shows exact Shanghai tonnes and unavailable location", await page.locator("[data-port-row]").count() === 1 && (await shanghaiPort.innerText()).includes("78,959 万吨") && (await shanghaiPort.innerText()).includes("789,590,000 吨") && (await shanghaiPort.innerText()).includes("位置信息暂缺"), await shanghaiPort.innerText());
  check("Commerce ports do not imply observed freight routes", (await page.locator("[data-ports]").innerText()).includes("不是贸易额") && (await page.locator(".adv-main").innerText()).includes("货运路径数据暂不可用"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4b-ports.png") });
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-commerce.png") });
  await page.locator('.adv-tabs [data-adv="culture"]').click(); await page.waitForTimeout(400);
  await page.locator("[data-year]").selectOption("2024");
  await page.locator("[data-min]").selectOption("6");
  check("Culture filters real 2024 M≥6 physical events", (await page.locator(".adv-main").innerText()).includes("当前") && await page.locator(".adv-main tbody tr").count() > 0);
  await page.locator("[data-lens]").click();
  check("Culture opens real earthquake-count lens", await page.evaluate(() => window.__app.state.lens?.id === "earthquakes"));
  check("earthquake lens paints actual offshore event cells", await page.evaluate(() => {
    const app = window.__app, w = app.w;
    const cell = Object.keys(app.data.disasters.summary.cell_counts).map(Number).find((cell) => app.data.world.water[cell]);
    return w.rgb[cell].some((value, channel) => Math.abs(value - w.terrainColors[cell][channel]) > 2);
  }));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase3-culture.png") });
  await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(300);
  await page.locator("[data-explorer-level]").selectOption("power");
  await page.locator("[data-explorer-sort]").selectOption("capacity_mw");
  check("Explorer power level has real capacity table/chart", await page.locator("[data-explorer-table] tbody tr").count() === 100
    && await page.locator("[data-explorer-chart-canvas]").count() === 1
    && (await page.locator("[data-explorer-count]").innerText()).includes("852 / 852")
    && (await page.locator("[data-explorer-table]").innerText()).includes("装机容量"));
  await page.locator("[data-explorer-level]").selectOption("earthquakes");
  await page.locator("[data-explorer-filter-field]").selectOption("magnitude");
  await page.locator("[data-explorer-op]").selectOption(">=");
  await page.locator("[data-explorer-filter-value]").fill("6");
  await page.locator("[data-explorer-apply-filter]").click();
  const expectedM6 = await page.evaluate(() => window.__app.data.disasters.events.filter((row) => Number.isFinite(row.magnitude) && row.magnitude >= 6).length);
  check("Explorer filters physical events without zero coercion", expectedM6 > 0
    && (await page.locator("[data-explorer-count]").innerText()).startsWith(`${expectedM6.toLocaleString("zh-CN")} /`)
    && await page.locator("[data-explorer-table] tbody tr[data-explorer-row]").count() > 0 && (await page.locator(".adv-main").innerText()).includes("USGS 地震"));
  await page.locator("[data-explorer-level]").selectOption("states");
  await page.locator("[data-explorer-query]").fill("广东");
  check("Explorer preserves exact province data", (await page.locator(".adv-main").innerText()).includes("126,012,510"));
  await page.locator('.adv-tabs [data-adv="land"]').click(); await page.waitForTimeout(300);
  check("Land advisor exposes exact tile/cell/class and additive evidence", (await page.locator("[data-landcover-scope]").innerText()).includes(`${landContract.covered} / 14640`) && (await page.locator("[data-landcover-scope]").innerText()).includes(landContract.valid.toLocaleString("zh-CN")) && await page.locator("[data-cover-class]").count() === 11 && await page.locator("[data-added-cover-tile]").count() === 1 && await page.locator("[data-landcover-province]").count() === 21 && (await page.locator(".adv-main").innerText()).includes("山西新增 1 份来源资料") && (await page.locator(".adv-main").innerText()).includes("另外 6 份相交资料"), await page.locator(".adv-main").innerText());
  check("Land advisor shows exact Nanjing/Ningbo cell samples", await page.locator('[data-city-landcover="ne-1159151385"]').getAttribute("data-valid-samples") === "35721" && await page.locator('[data-city-landcover="ne-1159149925"]').getAttribute("data-valid-samples") === "34859");
  check("Land advisor shows exact Taiyuan/Datong Phase 5W cell samples", await page.locator('[data-city-landcover="ne-1159151365"]').getAttribute("data-cell") === "6668" && await page.locator('[data-city-landcover="ne-1159151365"]').getAttribute("data-valid-samples") === "38394" && await page.locator('[data-city-landcover="ne-1159146991"]').getAttribute("data-cell") === "5937" && await page.locator('[data-city-landcover="ne-1159146991"]').getAttribute("data-valid-samples") === "39466");
  await page.locator("[data-tree-lens]").click(); await page.waitForTimeout(500);
  check("Land advisor activates real scoped tree-cover lens", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share" && window.__app.state.lens.values[8635] === 0.36692702 && window.__app.state.lens.values[9373] === 0.56349865 && window.__app.state.lens.values[6668] === 0.2993176 && window.__app.state.lens.values[5937] === 0.02576902 && window.__app.state.lens.values.filter((value) => value !== null).length === 2284));
  check("tree-cover lens colours covered cells and keeps uncovered null", await page.evaluate(() => window.__app.w.rgb[8635].some((v, i) => Math.abs(v - window.__app.w.terrainColors[8635][i]) > 2) && window.__app.state.lens.values[0] === null));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5m-landcover-desktop.png") });
  await captureFinal(page, "phase5ac-desktop-landcover.jpg");
  await page.locator("[data-relief]").click();
  check("Land advisor links to actual relief lens", await page.evaluate(() => window.__app.state.lens?.id === "relief"));
  await page.locator(".adv-close").click();
  // Phase 4A: official NBS/census modules and their actual interactions.
  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="economy"]').click(); await page.waitForTimeout(250);
  await page.locator('[data-socio-metric="nbs_gdp"]').click();
  await page.locator("[data-socio-query]").fill("广东");
  const nbsGdpText = await page.locator(".adv-main").innerText();
  check("NBS yearbook GDP is separate from Wikipedia GDP", nbsGdpText.includes("14,163,380") && !nbsGdpText.includes("14,148,890"), nbsGdpText.slice(0, 800));
  await page.locator('[data-socio-metric="wikipedia_gdp"]').click();
  await page.locator("[data-socio-query]").fill("广东");
  check("Wikipedia revised GDP remains available separately", (await page.locator(".adv-main").innerText()).includes("14,148,890"));
  await page.locator('.adv-tabs [data-adv="people"]').click(); await page.waitForTimeout(250);
  await page.locator('[data-socio-metric="tertiary_share"]').click();
  await page.locator("[data-socio-query]").fill("广东");
  check("People advisor recomputes tertiary employment share", (await page.locator(".adv-main").innerText()).includes("54.04%"));
  await page.locator('.adv-tabs [data-adv="prosperity"]').click(); await page.waitForTimeout(250);
  await page.locator('[data-socio-metric="income"]').click();
  await page.locator("[data-socio-query]").fill("北京");
  check("Prosperity advisor displays official disposable income", (await page.locator(".adv-main").innerText()).includes("85,415"));
  await page.locator('.adv-tabs [data-adv="knowledge"]').click(); await page.waitForTimeout(250);
  await page.locator('[data-socio-metric="students"]').click();
  await page.locator("[data-socio-query]").fill("广东");
  check("Knowledge advisor displays official higher-education students", (await page.locator(".adv-main").innerText()).includes("2,687,595"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4a-official-advisor.png") });
  await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(250);
  await page.locator("[data-explorer-level]").selectOption("states");
  await page.locator("[data-explorer-sort]").selectOption("nbs_gdp");
  await page.locator("[data-explorer-query]").fill("广东");
  check("Explorer exposes official NBS yearbook GDP", await page.locator('[data-explorer-header="nbs_gdp"]').count() === 1
    && (await page.locator(".adv-main").innerText()).includes("14,163,380"));
  await page.locator(".adv-close").click();

  await search("Guangzhou");
  await page.locator(".cv-open").click();
  await page.waitForSelector("[data-citizen-province]", { timeout: 10000 });
  await page.waitForSelector('[data-official-city="440100"] [data-district-indicator="gdp_million_cny"]', { timeout: 10000 });
  check("Guangzhou City View has Guangdong census context", await page.locator("[data-citizen-province]").getAttribute("data-citizen-province") === "440000");
  check("Guangzhou City View has official administrative indicators", await page.locator('[data-official-city="440100"]').count() === 1
    && await page.locator('[data-official-city="440100"] [data-district-indicator="gdp_million_cny"]').getAttribute("data-value") === "3103300"
    && (await page.locator('[data-official-city="440100"] .cv-official-table').innerText()).includes("1,514,739")
    && (await page.locator('[data-official-city="440100"] .cv-official-table').innerText()).includes("75,350"));
  check("Guangzhou City View keeps job districts unavailable", await page.locator("[data-no-job-districts]").count() > 0);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4a-cityview.png") });
  await page.keyboard.press("Escape");
  await page.locator("#btn-pedia").click();
  await page.locator('#pedia-nav [data-page="高级模块"]').click();
  check("Almanac documents Phase 5B sources and lenses", (await page.locator("#pedia-body").innerText()).includes("22 个来源") && (await page.locator("#pedia-body").innerText()).includes("20 个透镜"));
  check("Almanac documents Phase 5E county coverage, gaps and exclusions", (await page.locator("#pedia-body").innerText()).includes("333/333") && (await page.locator("#pedia-body").innerText()).includes("2819/2842") && (await page.locator("#pedia-body").innerText()).includes("1,111,258个源顶点") && (await page.locator("#pedia-body").innerText()).includes("23个新 adcode") && (await page.locator("#pedia-body").innerText()).includes("25个旧代码") && (await page.locator("#pedia-body").innerText()).includes("不宣称2842完整覆盖"));
  await page.keyboard.press("Escape");

  // Phase 4B: official Double First-Class designations and schematic, non-campus city-centre placement.
  const wonderContract = await page.evaluate(() => {
    const doc = window.__app.data.wonders;
    return {
      status: doc.status,
      count: doc.wonders.length,
      unmapped: doc.unmapped_institutions.map((row) => row.designation_name),
      allUniversities: doc.wonders.every((w) => w.kind === "university" && w.rule === "double_first_class_2022"),
      noRanks: doc.wonders.every((w) => w.rank === null && Number.isInteger(w.list_order)),
      noInventedMetrics: doc.wonders.every((w) => w.metrics.rd_usd === null && w.metrics.r1 === null && w.metrics.enrollment === null),
      caveats: doc.wonders.every((w) => w.metrics.point_accuracy.includes("非校园")),
      modelCount: window.__app.mapArt.model.wonders.length,
    };
  });
  check("143 mapped and four reviewed unmapped designations load", wonderContract.status === "partial_phase_4b" && wonderContract.count === 143 && JSON.stringify(wonderContract.unmapped) === JSON.stringify(["上海体育学院", "国防科技大学", "海军军医大学", "空军军医大学"]), wonderContract);
  check("university designations have no research/enrollment ranks", wonderContract.allUniversities && wonderContract.noRanks && wonderContract.noInventedMetrics, wonderContract);
  check("all wonder placements carry non-campus caveats and enter the map model", wonderContract.caveats && wonderContract.modelCount === 143, wonderContract);
  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="culture"]').click(); await page.waitForTimeout(350);
  check("Culture exposes all 143 searchable designation records", await page.locator("[data-wonders]").getAttribute("data-wonder-count") === "143" && await page.locator("[data-wonder-row]").count() === 143);
  const wonderAdvisorText = await page.locator("[data-wonders]").innerText();
  check("Culture states designation and schematic-point limitations", wonderAdvisorText.includes("不是排名") && wonderAdvisorText.includes("不是校园坐标") && wonderAdvisorText.includes("上海体育学院") && wonderAdvisorText.includes("R&D"), wonderAdvisorText.slice(0, 800));
  await page.locator("[data-wonder-query]").fill("北京大学");
  check("university query isolates the exact official institution", await page.locator("[data-wonder-row]").count() === 1 && (await page.locator("[data-wonder-table]").innerText()).includes("自主确定并自行公布"));
  await page.locator('[data-wonder-id="univ-4111010001"]').click(); await page.waitForTimeout(800);
  check("Culture university record links to its schematic map point", await page.evaluate(() => window.__app.state.highlight?.label === "北京大学"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4b-universities.png") });
  await page.locator(".adv-close").click();

  const university = await page.evaluate(() => {
    const drawn = window.__app.mapArt.model.wonders.find((w) => w.data.id === "univ-4111010001");
    return { id: drawn.data.id, x: drawn.x, y: drawn.y };
  });
  await page.evaluate((w) => window.__app.flyTo(w.x, w.y, 3.5, 0), university);
  await page.waitForFunction(() => !window.__app.cam.moving); await page.waitForTimeout(500);
  const wonderPoint = await findNearbyHit(await page.evaluate((w) => window.__app.cam.toScreen(w.x, w.y), university), "wonder", university.id);
  check("university wonder glyph is hit-tested", !!wonderPoint, wonderPoint);
  await page.mouse.move(wonderPoint[0], wonderPoint[1]); await page.waitForTimeout(200);
  const wonderTip = await page.locator("#tooltip").innerText();
  check("wonder tooltip rejects research ranking and campus precision", wonderTip.includes("双一流") && wonderTip.includes("不是 R&D") && wonderTip.includes("非校园") && !wonderTip.includes("research spending"), wonderTip);
  await page.mouse.click(wonderPoint[0], wonderPoint[1]); await page.waitForTimeout(450);
  const wonderPanel = await page.locator("#city-panel").innerText();
  check("wonder click opens exact official identity and caveats", wonderPanel.includes("北京大学") && wonderPanel.includes("4111010001") && wonderPanel.includes("不是排名") && wonderPanel.includes("非校园"), wonderPanel);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4b-wonder-map.png") });

  const defenceContract = await page.evaluate(() => {
    const doc = window.__app.data.military;
    return {
      status: doc.status,
      final: doc.national.defence_expenditure.final,
      unit: doc.national.defence_expenditure.unit,
      veterans: doc.national.veterans.people,
      approximate: doc.national.veterans.approximate,
      census: doc.national.active_duty_census_2020.total,
      ageRows: doc.national.active_duty_census_2020.age_rows.length,
      educationRows: doc.national.active_duty_census_2020.education_rows.length,
      emptyMaps: doc.installations.length === 0 && doc.ranges.length === 0 && Object.keys(doc.states).length === 0 && Object.keys(doc.cities).length === 0,
      nullGaps: Object.values(doc.unavailable).every((v) => v === null),
    };
  });
  check("national defence/census aggregates retain exact scope and empty maps", defenceContract.status === "partial_phase_4b" && defenceContract.final === 18106.23 && defenceContract.unit === "100 million CNY" && defenceContract.census === 2000000 && defenceContract.ageRows === 45 && defenceContract.educationRows === 8 && defenceContract.emptyMaps && defenceContract.nullGaps, defenceContract);
  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="military"]').click(); await page.waitForTimeout(350);
  const defenceText = await page.locator(".adv-main").innerText();
  check("Military advisor shows MOF national final expenditure", await page.locator("[data-defence-final]").getAttribute("data-defence-final") === "18106.23" && defenceText.includes("18,121.19") && defenceText.includes("18,106.23") && defenceText.includes("全国一般公共预算支出决算"), defenceText.slice(0, 900));
  check("Military advisor labels veteran stock as approximate", await page.locator("[data-veterans-approximate]").getAttribute("data-veterans-approximate") === "39000000" && defenceText.includes("约 39,000,000 人") && defenceText.includes("不是精确普查或登记总数"));
  check("Military advisor distinguishes 2020 census from current personnel", await page.locator("[data-active-duty-total]").getAttribute("data-active-duty-total") === "2000000" && defenceText.includes("2020-11-01 00:00") && defenceText.includes("不是当前人数"));
  check("Military advisor shows exact national education rows", (await page.locator('[data-education="doctorate"]').innerText()).includes("24,987") && (await page.locator('[data-education="doctorate"]').innerText()).includes("1.25%"));
  check("Military advisor keeps regional personnel and installations unavailable", defenceText.includes("不表示中国为零") && defenceText.includes("没有省级/城市现役或退役人员") && await page.locator("[data-military-empty]").count() === 1);
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase4b-defence.png") });
  await page.locator(".adv-close").click();

  // Required cities: stable Natural Earth IDs survive selection changes and both language paths open the city itself.
  for (const spec of [
    { key: "Nanjing", zh: "南京", en: "Nanjing", id: "ne-1159151385", adcode: "320100", province: "320000", gdp: "1850100", students: "834,347", doctors: "45,824", screenshot: "required-nanjing-cityview.png" },
    { key: "Ningbo", zh: "宁波", en: "Ningbo", id: "ne-1159149925", adcode: "330200", province: "330000", gdp: "1814800", students: "193,807", doctors: "39,719", screenshot: "required-ningbo-cityview.png" },
  ]) {
    await search(spec.zh);
    check(`${spec.key} Chinese search selects the exact city`, await page.evaluate((id) => window.__app.state.selectedCity?.id === id, spec.id));
    const cityFrame = await page.evaluate((id) => {
      const app = window.__app, city = app.data.cities.find((row) => row.id === id), point = app.cam.toScreen(city.x, city.y), canvas = document.getElementById("map");
      return { x: point[0], y: point[1], width: canvas.width, height: canvas.height, cell: city.cell };
    }, spec.id);
    check(`${spec.key} search frames the selected city on the real map`, cityFrame.x >= 0 && cityFrame.x <= cityFrame.width && cityFrame.y >= 0 && cityFrame.y <= cityFrame.height, cityFrame);
    await page.locator(".cv-open").click();
    await page.waitForSelector(`[data-official-city="${spec.adcode}"]`, { timeout: 10000 });
    check(`${spec.key} City View has exact official indicators`, await page.locator(`[data-official-city="${spec.adcode}"] [data-district-indicator="gdp_million_cny"]`).getAttribute("data-value") === spec.gdp
      && (await page.locator(`[data-official-city="${spec.adcode}"] .cv-official-table`).innerText()).includes(spec.students)
      && (await page.locator(`[data-official-city="${spec.adcode}"] .cv-official-table`).innerText()).includes(spec.doctors));
    check(`${spec.key} City View has the correct province census context`, await page.locator("[data-citizen-province]").getAttribute("data-citizen-province") === spec.province);
    await page.screenshot({ path: path.join(SCREENSHOTS, spec.screenshot) });
    await page.locator('[data-tab="landcover"]').click();
    await page.waitForSelector(`[data-city-landcover="${spec.id}"]`, { timeout: 10000 });
    const lc = await page.locator(`[data-city-landcover="${spec.id}"]`);
    check(`${spec.key} City View shows sourced land-cover cell and sample counts`, await lc.getAttribute("data-cell") === String(spec.key === "Nanjing" ? 8635 : 9373) && await lc.getAttribute("data-valid-samples") === (spec.key === "Nanjing" ? "35721" : "34859") && (await lc.innerText()).includes("CC BY 4.0") && (await lc.innerText()).includes("而非行政市土地面积"));
    check(`${spec.key} City View tree share equals source-pixel aggregate`, await page.locator('[data-city-cover-class="10"]').getAttribute("data-share") === (spec.key === "Nanjing" ? "0.36692702" : "0.56349865"));
    await page.screenshot({ path: path.join(SCREENSHOTS, `phase5m-${spec.key.toLowerCase()}-landcover.png`) });
    if (spec.key === "Nanjing") await captureFinal(page, "phase5ac-desktop-cityview.jpg");
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");
    await search(spec.en);
    check(`${spec.key} English search selects the same city and reviewed adcode`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && window.__app.state.selectedCity?.official_city?.adcode === adcode, { id: spec.id, adcode: spec.adcode }));
    await page.keyboard.press("Escape");
    if (spec.key === "Ningbo") {
      const port = await page.evaluate(() => window.__app.data.infrastructure.ports.find((row) => row.id === "nbs16-25-ningbo_zhoushan"));
      check("Ningbo-Zhoushan throughput stays separate with null port location", port.tons === 1377090000 && port.cell === null && port.x === null && port.y === null && port.coordinates === null && port.province_id === null, port);
    }
  }

  // Phase 5E: 333 prefectures + 2819 verified counties, 23 explicit gaps, real selection/map picking and Explorer.
  const adminContract = await page.evaluate(() => {
    const doc = window.__app.data.admin_areas;
    return {
      status: doc.status, features: doc.coverage.features, prefectures: doc.coverage.prefecture.included, counties: doc.coverage.county.included,
      inventory: doc.coverage.mca_inventory, vertices: doc.areas.reduce((sum, area) => sum + area.source_vertex_count, 0),
      nullStats: doc.areas.every((area) => area.population === null && area.gdp === null && area.land_cover === null),
      worldCountyUntouched: window.__app.data.world.counties.length === 0 && window.__app.data.world.county.every((v) => v === -1),
      paths: window.__app.adminAreas.pathCount,
      prefScopes: doc.coverage.prefecture_scopes, countyScopes: doc.coverage.county_scopes, preservedScopes: doc.coverage.preserved_county_scopes,
      provinceResponses: doc.coverage.province_responses, countyParentResponses: doc.coverage.county_parent_responses, availableParentResponses: doc.coverage.available_county_parent_responses,
      sourceRecords: doc.coverage.source_records, missing: doc.coverage.missing_counties, unexpected: doc.coverage.unexpected_source_records,
      direct: doc.coverage.province_administered_county_crosswalks, noCell: doc.coverage.without_representative_cell,
      targetFailures: doc.audit.target_failures, countyCrosswalkFailures: doc.audit.county_crosswalk_failures, geometryFailures: doc.audit.geometry_failures,
      forbiddenPrefectureConflicts: ["419001", "429004", "469001", "659001"].some((adcode) => doc.areas.some((area) => area.adcode === adcode && area.level === "prefecture")),
      directAdminRows: ["419001", "110101", "652801"].map((adcode) => { const area = doc.areas.find((row) => row.adcode === adcode); return { adcode, level: area.level, sourceLevel: area.source_level, full: area.full, source: area.source_file, mcaName: area.mca_name }; }),
      missingNewCodePresent: doc.areas.some((area) => area.adcode === "320613"), unexpectedOldCodePresent: doc.areas.some((area) => area.adcode === "320602"),
      sansha: (() => { const area = doc.areas.find((row) => row.adcode === "460300"); return { cell: area.cell, vertices: area.source_vertex_count, rings: area.main.length }; })(),
      urumqi: (() => { const area = doc.areas.find((row) => row.adcode === "650100"); return { full: area.full, cell: area.cell, vertices: area.source_vertex_count, source: area.source_file }; })(),
      requiredPaths: ["320100", "330200", "320102", "330203"].map((adcode) => {
        const area = doc.areas.find((row) => row.adcode === adcode);
        return { adcode, full: area.full, parent: area.parent_adcode, source: area.source_file };
      }),
    };
  });
  check("Phase 5E has exact 333/2819 coverage and 1,111,258 vertices with null statistics", adminContract.status === "partial_phase_5e" && adminContract.features === 3152 && adminContract.prefectures === 333 && adminContract.counties === 2819 && adminContract.inventory.total === 3209 && adminContract.inventory.county === 2842 && adminContract.vertices === 1111258 && adminContract.nullStats && adminContract.worldCountyUntouched && adminContract.paths === 3152, adminContract);
  check("360 source responses and all national scope inventories reconcile", adminContract.provinceResponses === 31 && adminContract.countyParentResponses === 333 && adminContract.availableParentResponses === 329 && adminContract.sourceRecords === 3177 && adminContract.missing === 23 && adminContract.unexpected === 25 && adminContract.direct === 30 && Object.keys(adminContract.prefScopes).length === 27 && Object.values(adminContract.prefScopes).reduce((a, b) => a + b, 0) === 333 && Object.values(adminContract.countyScopes).reduce((a, b) => a + b, 0) === 2819 && JSON.stringify(adminContract.preservedScopes) === JSON.stringify({ "130100": 22, "320100": 11, "330200": 10 }), { pref: adminContract.prefScopes, county: adminContract.countyScopes });
  check("all target/county crosswalk and geometry checks pass with explicit gaps/exclusions", adminContract.targetFailures.length === 0 && adminContract.countyCrosswalkFailures.length === 0 && adminContract.geometryFailures.length === 0 && !adminContract.forbiddenPrefectureConflicts && !adminContract.missingNewCodePresent && !adminContract.unexpectedOldCodePresent, { targetFailures: adminContract.targetFailures, countyCrosswalkFailures: adminContract.countyCrosswalkFailures, geometryFailures: adminContract.geometryFailures });
  check("direct-admin and regular county identities retain exact level and parent path", adminContract.directAdminRows[0].level === "county" && adminContract.directAdminRows[0].sourceLevel === "city" && adminContract.directAdminRows[0].full === "河南省济源市" && adminContract.directAdminRows[0].mcaName === "济源市*" && adminContract.directAdminRows[1].full === "北京市东城区" && adminContract.directAdminRows[2].full === "新疆维吾尔自治区巴音郭楞蒙古自治州库尔勒市" && adminContract.directAdminRows[2].source === "652800_full.json", adminContract.directAdminRows);
  check("Sansha keeps real geometry with an honest null representative cell", adminContract.noCell === 1 && adminContract.sansha.cell === null && adminContract.sansha.vertices === 599 && adminContract.sansha.rings > 0, adminContract.sansha);
  check("Urumqi nationwide geometry has exact path, source and representative cell", adminContract.urumqi.full === "新疆维吾尔自治区乌鲁木齐市" && adminContract.urumqi.cell === 4181 && adminContract.urumqi.vertices === 137 && adminContract.urumqi.source === "650000_full.json", adminContract.urumqi);
  check("Nanjing/Ningbo geometry records retain full parent paths and sources", adminContract.requiredPaths.map((row) => row.full).join("|") === "江苏省南京市|浙江省宁波市|江苏省南京市玄武区|浙江省宁波市海曙区" && adminContract.requiredPaths.map((row) => row.source).join("|") === "320000_full.json|330000_full.json|320100_full.json|330200_full.json", adminContract.requiredPaths);
  await search("正定县");
  check("county search selects exact adcode and source record", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130123" && document.getElementById("city-panel").dataset.adcode === "130123"));
  await page.waitForFunction(() => document.getElementById("map").dataset.adminSelection === "130123");
  check("county selection draws and frames real geometry", await page.evaluate(() => window.__app.adminAreas.selected?.geometry_bbox?.length === 4 && window.__app.adminAreas.pathCount === 3152));
  check("county record preserves vertices and unavailable statistics", (await page.locator("#city-panel").innerText()).includes("259") && (await page.locator("#city-panel").innerText()).includes("暂无数据"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5a-county-selection.png") });
  await page.keyboard.press("Escape");
  await search("130100");
  check("adcode search selects Shijiazhuang prefecture geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130100" && window.__app.state.selectedAdminArea?.level === "prefecture"));
  await page.keyboard.press("Escape");

  await search("650100");
  check("nationwide adcode search selects Urumqi real geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "650100" && window.__app.state.selectedAdminArea?.level === "prefecture" && document.getElementById("map").dataset.adminSelection === "650100"));
  check("Urumqi geometry detail exposes national source and Xinjiang parent path", (await page.locator("#city-panel").innerText()).includes("650000_full.json") && (await page.locator("#city-panel").innerText()).includes("新疆维吾尔自治区乌鲁木齐市") && (await page.locator("#city-panel").innerText()).includes("137"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5d-urumqi-desktop.png") });
  await page.keyboard.press("Escape");
  await search("Urumqi");
  check("English Urumqi search retains protected Natural Earth/admin identity", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151531" && window.__app.state.selectedCity?.official_city?.adcode === "650100"));
  await page.locator(".cv-open").click();
  await page.waitForSelector('[data-official-city="650100"]', { timeout: 10000 });
  check("Urumqi City View opens official 650100 record", await page.locator('[data-official-city="650100"]').count() === 1);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");
  await search("460300");
  check("Sansha search frames real geometry despite null representative cell", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "460300" && window.__app.state.selectedAdminArea?.cell === null && window.__app.state.selectedAdminArea?.source_vertex_count === 599 && document.getElementById("map").dataset.adminSelection === "460300"));
  check("Sansha detail reports no grid cell without geometry substitution", (await page.locator("#city-panel").innerText()).includes("无网格中心落入几何") && (await page.locator("#city-panel").innerText()).includes("599"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5d-sansha-no-cell.png") });
  await page.keyboard.press("Escape");

  await search("652801");
  check("new county adcode search selects Korla real geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "652801" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "652800" && document.getElementById("map").dataset.adminSelection === "652801"));
  check("Korla detail retains complete prefecture parent path and frozen source", (await page.locator("#city-panel").innerText()).includes("新疆维吾尔自治区巴音郭楞蒙古自治州库尔勒市") && (await page.locator("#city-panel").innerText()).includes("652800_full.json"));
  await page.waitForFunction(() => Number(document.getElementById("map").dataset.adminCountyBoundaries) > 0);
  check("zoomed county LOD draws real viewport county outlines", await page.evaluate(() => window.__app.adminAreas.pathCount === 3152 && Number(document.getElementById("map").dataset.adminCountyBoundaries) > 0));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5e-korla-desktop.png") });
  await page.keyboard.press("Escape");
  await search("110101");
  check("municipality county search retains Beijing parent and county level", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "110101" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.parent_adcode === "110000" && window.__app.state.selectedAdminArea?.full === "北京市东城区"));
  await page.keyboard.press("Escape");
  await search("419001");
  check("province-administered Jiyuan is searchable only as a county", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "419001" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.state.selectedAdminArea?.source_level === "city" && window.__app.state.selectedAdminArea?.full === "河南省济源市"));
  check("Jiyuan detail exposes source-to-MCA crosswalk and starred source name", (await page.locator("#city-panel").innerText()).includes("city → county") && (await page.locator("#city-panel").innerText()).includes("province_administered_mca_county") && (await page.locator("#city-panel").innerText()).includes("济源市*"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5e-direct-admin-desktop.png") });
  await page.keyboard.press("Escape");
  await search("320613");
  check("missing new MCA code has no fake geometry or old-code search substitute", (await page.locator("#search-results").innerText()).includes("没有匹配") && await page.evaluate(() => !window.__app.data.admin_areas.areas.some((area) => area.adcode === "320613") && window.__app.data.admin_areas.audit.missing_counties.some((area) => area.adcode === "320613") && !window.__app.data.admin_areas.areas.some((area) => area.adcode === "320602")));
  await page.keyboard.press("Escape");

  await search("南京市");
  check("Nanjing prefecture search selects real 320100 geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "320100" && window.__app.state.selectedAdminArea?.province_id === "320000" && document.getElementById("map").dataset.adminSelection === "320100"));
  check("Nanjing geometry detail exposes source, parent and City View link", (await page.locator("#city-panel").innerText()).includes("320000_full.json") && (await page.locator("#city-panel").innerText()).includes("江苏省南京市") && await page.locator('[data-admin-city-view="ne-1159151385"]').count() === 1);
  await checkButtonContrast(page, '#city-panel [data-sources]', "Nanjing source button");
  await checkButtonContrast(page, '#city-panel [data-admin-city-view="ne-1159151385"]', "Nanjing City View button");
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5c-nanjing-geometry.png") });
  await page.locator('[data-admin-city-view="ne-1159151385"]').click();
  await page.waitForSelector('[data-official-city="320100"]', { timeout: 10000 });
  check("Nanjing admin detail opens the protected city City View", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151385" && window.__app.state.selectedCity?.official_city?.adcode === "320100" && window.__app.mode === "city"));
  await page.keyboard.press("Escape"); await page.waitForTimeout(350);
  if (await page.locator("#city-panel").isVisible()) await page.keyboard.press("Escape");

  await search("330203");
  check("Ningbo county adcode search selects exact parent geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "330203" && window.__app.state.selectedAdminArea?.parent_adcode === "330200" && window.__app.state.selectedAdminArea?.province_id === "330000" && document.getElementById("map").dataset.adminSelection === "330203"));
  check("Ningbo county detail retains full path and frozen source", (await page.locator("#city-panel").innerText()).includes("浙江省宁波市海曙区") && (await page.locator("#city-panel").innerText()).includes("330200_full.json") && await page.locator('[data-admin-city-view="ne-1159149925"]').count() === 1);
  await checkButtonContrast(page, '#city-panel [data-sources]', "Ningbo source button");
  await checkButtonContrast(page, '#city-panel [data-admin-city-view="ne-1159149925"]', "Ningbo City View button");
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5c-ningbo-county.png") });
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    const app = window.__app, area = app.data.admin_areas.areas.find((row) => row.adcode === "320118");
    app.flyTo(area.x, area.y, 3, 0);
  });
  await page.waitForFunction(() => !window.__app.cam.moving);
  const mapPickPoint = await page.evaluate(() => {
    const app = window.__app, area = app.data.admin_areas.areas.find((row) => row.adcode === "320118");
    return app.cam.toScreen(area.x, area.y);
  });
  await page.mouse.click(mapPickPoint[0], mapPickPoint[1]); await page.waitForTimeout(1000);
  check("real canvas click picks the smallest containing county geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "320118" && document.getElementById("map").dataset.adminSelection === "320118"), { point: mapPickPoint, selected: await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode) });
  await page.keyboard.press("Escape");

  await page.locator("#btn-advisors").click(); await page.waitForTimeout(300);
  await page.locator('.adv-tabs [data-adv="explorer"]').click(); await page.waitForTimeout(250);
  await page.locator("[data-explorer-level]").selectOption("counties");
  check("Explorer exposes all 2819 verified counties with bounded DOM and unfabricated statistics", (await page.locator("[data-explorer-count]").innerText()) === "2,819 / 2,819 条"
    && await page.locator(".adv-main [data-id]").count() === 100
    && await page.locator('[data-explorer-table] [data-field="population"][data-value=""]').count() === 100
    && await page.locator('[data-explorer-table] [data-field="gdp"][data-value=""]').count() === 100
    && (await page.locator("[data-explorer-export-summary]").innerText()).includes("导出全部 2,819 条")
    && (await page.locator("[data-explorer-level]").innerText()).includes("全国县级几何 · 2819/2842 · 缺口23"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5e-explorer-counties.png") });
  await page.locator("[data-explorer-query]").fill("正定");
  check("Explorer county query retains exact source row", await page.locator('[data-id="130123"]').count() === 1 && (await page.locator("[data-explorer-table]").innerText()).includes("正定县"));
  await checkButtonContrast(page, '.adv-main table [data-id="130123"]', "Explorer Zhengding record before selection", { compactText: true });
  await page.locator('[data-id="130123"]').click(); await page.waitForTimeout(800);
  check("Explorer row click selects and frames the same real geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130123" && document.getElementById("map").dataset.adminSelection === "130123"));
  await checkButtonContrast(page, '.adv-main table [data-id="130123"]', "Explorer Zhengding record after selection", { compactText: true });
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5a-explorer-desktop.png") });
  await page.locator("[data-explorer-query]").fill("海曙");
  check("Explorer isolates Ningbo Haishu with its real parent path", await page.locator(".adv-main [data-id]").count() === 1 && (await page.locator("[data-explorer-table]").innerText()).includes("浙江省宁波市"));
  await checkButtonContrast(page, '.adv-main table [data-id="330203"]', "Explorer Haishu record before selection", { compactText: true });
  await page.locator('[data-id="330203"]').click(); await page.waitForTimeout(800);
  check("Explorer Ningbo row opens the same real geometry detail", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "330203" && document.getElementById("map").dataset.adminSelection === "330203"));
  await checkButtonContrast(page, '.adv-main table [data-id="330203"]', "Explorer Haishu record after selection", { compactText: true });
  check("Explorer administrative table and selection have no horizontal page overflow", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth })));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5c-explorer-desktop.png") });
  await page.locator("[data-explorer-query]").fill("巴音郭楞蒙古自治州");
  check("Explorer filters nine Korla-parent counties with full paths", await page.locator(".adv-main [data-id]").count() === 9 && await page.locator('[data-id="652801"]').count() === 1);
  await page.locator('[data-id="652801"]').click(); await page.waitForTimeout(800);
  check("Explorer Korla row selects the same new county geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "652801" && window.__app.state.selectedAdminArea?.parent_adcode === "652800" && document.getElementById("map").dataset.adminSelection === "652801"));
  await page.locator("[data-explorer-query]").fill("320613");
  check("Explorer keeps missing new code empty without old-code substitution", await page.locator(".adv-main [data-id]").count() === 0 && await page.locator('[data-id="320602"]').count() === 0);
  await page.locator("[data-explorer-query]").fill("");
  await page.locator("[data-explorer-level]").selectOption("prefectures");
  check("Explorer exposes all 333 national prefectures with bounded DOM and unfabricated statistics", (await page.locator("[data-explorer-count]").innerText()) === "333 / 333 条"
    && await page.locator(".adv-main [data-id]").count() === 100
    && await page.locator('[data-explorer-table] [data-field="population"][data-value=""]').count() === 100
    && await page.locator('[data-explorer-table] [data-field="gdp"][data-value=""]').count() === 100
    && (await page.locator("[data-explorer-export-summary]").innerText()).includes("导出全部 333 条")
    && (await page.locator("[data-explorer-level]").innerText()).includes("全国地级几何 · 333/333"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5d-explorer-nationwide.png") });
  await page.locator("[data-explorer-query]").fill("浙江省");
  check("Explorer province path filters exactly 11 Zhejiang prefectures", await page.locator(".adv-main [data-id]").count() === 11);
  await page.locator("[data-explorer-query]").fill("南京市");
  check("Explorer isolates Nanjing prefecture by exact name", await page.locator(".adv-main [data-id]").count() === 1 && await page.locator('[data-id="320100"]').count() === 1);
  await page.locator("[data-explorer-query]").fill("新疆维吾尔自治区");
  check("Explorer province path filters exactly 14 Xinjiang prefectures", await page.locator(".adv-main [data-id]").count() === 14 && await page.locator('[data-id="650100"]').count() === 1);
  await page.locator('[data-id="650100"]').click(); await page.waitForTimeout(800);
  check("Explorer Xinjiang row selects the same nationwide real geometry", await page.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "650100" && document.getElementById("map").dataset.adminSelection === "650100"));
  await page.screenshot({ path: path.join(SCREENSHOTS, "phase5d-explorer-xinjiang.png") });
  await page.locator(".adv-close").click();

  check("optional counties contract is explicitly empty", await page.evaluate(async () => (await window.__app.loadCounties()).status === "empty_phase_1"));
  check("extension API exposes static and overlay layers", await page.evaluate(() => window.__app.staticLayers().some((l) => l.id === "china-source-outlines") && !!window.__app.china.inset));
  check("desktop has no JavaScript errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });

  const mobile = await context.newPage({ viewport: { width: 390, height: 844 } });
  watch(mobile);
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length === 3);
  await mobile.evaluate(async () => { await Promise.all([window.__app.loadData("admin_areas"), window.__app.loadData("land_cover")]); });
  check("390px mobile map renders without horizontal page overflow", await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check("mobile South China Sea inset renders", await mobile.locator("#map").getAttribute("data-inset") === "rendered");
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase3-mobile.png") });
  await mobile.locator("#search-input").fill("正定县"); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(1100);
  check("mobile county search selects exact geometry record", await mobile.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "130123" && document.getElementById("city-panel").dataset.adcode === "130123"));
  await mobile.waitForFunction(() => document.getElementById("map").dataset.adminSelection === "130123");
  check("mobile real county outline is drawn after selection", await mobile.evaluate(() => window.__app.adminAreas.selected?.main?.length > 0 && window.__app.adminAreas.pathCount === 3152));
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5a-mobile-county.png") });
  await mobile.locator("#search-input").fill("南京市"); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(1100);
  check("mobile Nanjing prefecture search draws expanded real geometry", await mobile.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "320100" && window.__app.adminAreas.pathCount === 3152 && document.getElementById("map").dataset.adminSelection === "320100"));
  check("mobile Nanjing geometry detail and City View link have no overflow", await mobile.locator('[data-admin-city-view="ne-1159151385"]').count() === 1 && await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await checkButtonContrast(mobile, '#city-panel [data-sources]', "mobile Nanjing source button");
  await checkButtonContrast(mobile, '#city-panel [data-admin-city-view="ne-1159151385"]', "mobile Nanjing City View button");
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5c-mobile-nanjing.png") });
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5d-mobile-nanjing.png") });
  await captureFinal(mobile, "phase5ac-mobile-geometry.jpg");
  await mobile.keyboard.press("Escape");
  await mobile.locator("#search-input").fill("650100"); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(1100);
  check("mobile nationwide adcode search selects Urumqi geometry", await mobile.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "650100" && window.__app.adminAreas.pathCount === 3152 && document.getElementById("map").dataset.adminSelection === "650100"));
  check("mobile Urumqi geometry detail has no horizontal overflow", (await mobile.locator("#city-panel").innerText()).includes("新疆维吾尔自治区乌鲁木齐市") && await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5d-mobile-urumqi.png") });
  await mobile.keyboard.press("Escape");
  await mobile.locator("#search-input").fill("652801"); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(1100);
  check("mobile new county adcode search selects Korla geometry", await mobile.evaluate(() => window.__app.state.selectedAdminArea?.adcode === "652801" && window.__app.state.selectedAdminArea?.level === "county" && window.__app.adminAreas.pathCount === 3152 && document.getElementById("map").dataset.adminSelection === "652801"));
  check("mobile Korla full parent detail has no horizontal overflow", (await mobile.locator("#city-panel").innerText()).includes("新疆维吾尔自治区巴音郭楞蒙古自治州库尔勒市") && await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5e-mobile-korla.png") });
  await mobile.keyboard.press("Escape");
  for (const spec of [{ zh: "南京", en: "Nanjing", id: "ne-1159151385", cell: "8635", samples: "35721" }, { zh: "宁波", en: "Ningbo", id: "ne-1159149925", cell: "9373", samples: "34859" }]) {
    await mobile.locator("#search-input").fill(spec.zh); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(1100);
    check(`mobile ${spec.en} search opens the required city`, await mobile.evaluate((id) => window.__app.state.selectedCity?.id === id, spec.id));
    await mobile.locator(".cv-open").click(); await mobile.waitForSelector(`[data-city-landcover="${spec.id}"]`, { timeout: 10000 });
    await mobile.locator('[data-tab="landcover"]').click();
    check(`mobile ${spec.en} City View shows sourced land-cover details`, await mobile.locator(`[data-city-landcover="${spec.id}"]`).getAttribute("data-cell") === spec.cell && await mobile.locator(`[data-city-landcover="${spec.id}"]`).getAttribute("data-valid-samples") === spec.samples && (await mobile.locator(".cv-dock").innerText()).includes("CC BY 4.0"));
    check(`mobile ${spec.en} land-cover view has no page overflow`, await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (spec.en === "Ningbo") {
      await mobile.screenshot({ path: path.join(SCREENSHOTS, "phase5m-mobile-ningbo.png") });
      await captureFinal(mobile, "phase5ac-mobile-cityview.jpg");
    }
    await mobile.keyboard.press("Escape"); await mobile.waitForTimeout(300);
    if (await mobile.locator("#city-panel").isVisible()) await mobile.keyboard.press("Escape");
    await mobile.locator("#search-input").fill(spec.en); await mobile.locator("#search-input").press("Enter"); await mobile.waitForTimeout(900);
    check(`mobile ${spec.en} English search retains the same city`, await mobile.evaluate((id) => window.__app.state.selectedCity?.id === id, spec.id));
    await mobile.keyboard.press("Escape");
  }
  await mobile.close();

  const art = await context.newPage({ viewport: { width: 1280, height: 800 } });
  watch(art);
  await art.goto(`${base}/dev/art.html`, { waitUntil: "networkidle" });
  await art.waitForFunction(() => document.getElementById("status").textContent.includes("Rendered"));
  check("art gallery renders original modules", await art.locator("canvas").count() >= 40, { canvases: await art.locator("canvas").count() });
  await art.close();

  const trailer = await context.newPage({ viewport: { width: 1280, height: 800 } });
  watch(trailer);
  const trailerErrors = [];
  trailer.on("pageerror", (e) => trailerErrors.push(String(e)));
  trailer.on("console", (m) => { if (m.type() === "error") trailerErrors.push(m.text()); });
  await trailer.goto(`${base}/dev/trailer.html`, { waitUntil: "networkidle" });
  await trailer.waitForFunction(() => window.__trailer?.state.phase === "ready");
  check("trailer maker loads 900-frame China storyboard", await trailer.evaluate(() => window.__trailer.state.phase === "ready"));
  await trailer.evaluate(() => window.__trailer.preview(300));
  check("trailer real frame preview renders", (await trailer.locator("#time").textContent()).startsWith("10.00"));
  const audio = await trailer.evaluate(() => window.__trailer.audio({ save: false }));
  check("original synthesized soundtrack renders", Number.isFinite(audio.lufs) && Number.isFinite(audio.truePeakDb) && audio.masterOk, audio);
  check("trailer has no JavaScript errors", trailerErrors.length === 0, trailerErrors);
  await trailer.close();

  check("all desktop/mobile/art/trailer pages have no JavaScript errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
  check("all four asserted final frames are ready for gated JPEG output", captures.size === 4 && finalFrames.length === 4, { captures: [...captures.keys()], finalFrames: finalFrames.map((row) => row.file) });
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const report = {
    phase: "Phase 5AC", baseline: "fc58ea089a9a3aa715a3cfd03e4bf12e88c103cc", browser: browser?.version() || null,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, consoleErrors: errors, failedRequests, results, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed,
    jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? [...captures].map(([file, body]) => ({ file, sha256: sha(body), bytes: body.length })) : [],
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Chromium/Playwright: ${report.passed}/${report.assertions} assertions passed; browser ${report.browser}; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close();
  server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

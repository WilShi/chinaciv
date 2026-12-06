// Phase 5Y real-Chromium registry, recents, picker, formatting, vintage and final-pixel acceptance.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatLensTick, formatLensValue } from "../web/js/ui/lenses.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5y");
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [];
const pixelEvidence = {}, tooltipEvidence = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser, browserVersion = null, failure = null;

const watch = (page) => {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
};
async function settle(page) {
  await page.waitForFunction(() => !window.__app.cam.moving);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(80);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function selectLens(page, id) {
  await page.evaluate((lens) => window.__app.setLens(lens), id);
  await settle(page);
}
async function pickLens(page, id) {
  if (await page.locator("#lens-picker").isHidden()) await page.locator("#btn-lenses").click();
  await page.locator(`.lp-tile[data-id="${id}"]`).click();
  await settle(page);
}
async function quickLens(page, id) {
  await page.locator(`#lens-quick [data-id="${id}"]`).click();
  await settle(page);
}
const quickIds = (page) => page.locator("#lens-quick button").evaluateAll((buttons) => buttons.map((button) => button.dataset.id));
const storedRecents = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.recentLenses") || "null"));
async function canvasState(page) {
  const data = await page.evaluate(() => ({
    map: document.getElementById("map").toDataURL("image/png"),
    minimap: document.getElementById("minimap").toDataURL("image/png"),
  }));
  return { mapSha256: sha(data.map), minimapSha256: sha(data.minimap) };
}
async function activeState(page, id) {
  return page.evaluate((expected) => {
    const quick = document.querySelector(`#lens-quick [data-id="${expected}"]`);
    const tile = document.querySelector(`#lens-picker .lp-tile[data-id="${expected}"]`);
    const more = document.getElementById("btn-lenses");
    return {
      lens: window.__app.state.lens?.id || null,
      quickPressed: quick?.getAttribute("aria-pressed") ?? null,
      tilePressed: tile?.getAttribute("aria-pressed") ?? null,
      morePressed: more.getAttribute("aria-pressed"),
      moreExpanded: more.getAttribute("aria-expanded"),
      legendTitle: document.querySelector("#legend .title")?.textContent || null,
      canvasLabel: document.getElementById("map").getAttribute("aria-label"),
    };
  }, id);
}
async function legendEvidence(page) {
  return page.evaluate(() => ({
    title: document.querySelector("#legend .title")?.textContent || "",
    description: document.querySelector("#legend .desc")?.textContent || "",
    source: document.querySelector("#legend .src")?.textContent || "",
    ticks: [...document.querySelectorAll("#legend .ticks span")].map((tick) => tick.textContent),
    categories: [...document.querySelectorAll("#legend .lg-cat")].map((category) => category.textContent),
  }));
}
async function checkTicks(page, id) {
  const lens = await page.evaluate((lensId) => window.__app.lensById.get(lensId), id);
  const actual = (await legendEvidence(page)).ticks;
  const expected = [0, 0.25, 0.5, 0.75, 1].map((t, k) => formatLensTick(lens, t, k));
  check(`${id} legend ticks exactly match its production ${lens.scale}/${lens.format} domain`, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected, domain: lens.domain });
}
async function tooltipFor(page, kind, target = null) {
  const candidates = await page.evaluate(({ kind, target }) => {
    const app = window.__app, lens = app.state.lens, out = [];
    for (let i = 0; i < lens.values.length; i++) {
      const value = lens.values[i], owned = app.w.raw.owner[i] >= 0;
      const match = kind === "value" ? value != null
        : kind === "null" ? value == null
        : kind === "owned-null" ? owned && value == null
        : kind === "water-null" ? !owned && value == null
        : kind === "land-null" ? owned && value == null
        : kind === "water-value" ? !owned && value != null
        : kind === "category" ? owned && value === target : false;
      if (!match || app.w.cityByCell.has(i)) continue;
      const [x, y] = app.cam.toScreen(app.w.grid.cx(i), app.w.grid.cy(i));
      if (x < 35 || x > innerWidth - 35 || y < 75 || y > innerHeight - 160) continue;
      if (app.cellAt(x, y) !== i) continue;
      out.push({ cell: i, x, y, value, owned });
    }
    return out.slice(0, 40);
  }, { kind, target });
  for (const candidate of candidates) {
    await page.mouse.move(candidate.x, candidate.y);
    await page.waitForTimeout(50);
    const actual = await page.evaluate(() => ({
      cell: window.__app.state.hoverCell,
      hidden: document.getElementById("tooltip").hidden,
      text: document.getElementById("tooltip").innerText,
      lens: window.__app.state.lens?.id || null,
      name: window.__app.state.lens?.name || null,
    }));
    if (actual.cell === candidate.cell && !actual.hidden) return { ...candidate, ...actual };
  }
  return null;
}
function checkTooltip(name, tip, lens) {
  const expected = formatLensValue(lens, tip?.value);
  const rawLine = tip?.text.split("\n").find((line) => line.includes(`${lens.name}:`));
  const exactLine = rawLine?.slice(rawLine.indexOf(lens.name)).trim();
  check(name, Boolean(tip) && exactLine === `${lens.name}: ${expected}`, { tip, expected, exactLine });
  return { cell: tip.cell, value: tip.value, expected, text: tip.text };
}
async function frameEvidence(page, kind) {
  return page.evaluate((captureKind) => {
    const picker = document.getElementById("lens-picker");
    const state = {
      width: innerWidth, height: innerHeight,
      lens: window.__app.state.lens?.id || null,
      legend: document.getElementById("legend")?.innerText || null,
      tooltip: { hidden: document.getElementById("tooltip").hidden, text: document.getElementById("tooltip").innerText },
      picker: {
        open: !picker.hidden,
        groups: picker.querySelectorAll(".lp-group").length,
        ids: [...picker.querySelectorAll(".lp-tile")].map((tile) => tile.dataset.id),
        active: [...picker.querySelectorAll(".lp-tile")].filter((tile) => tile.getAttribute("aria-pressed") === "true").map((tile) => tile.dataset.id),
      },
      quick: [...document.querySelectorAll("#lens-quick button")].map((button) => ({ id: button.dataset.id, pressed: button.getAttribute("aria-pressed") })),
      more: { expanded: document.getElementById("btn-lenses").getAttribute("aria-expanded"), pressed: document.getElementById("btn-lenses").getAttribute("aria-pressed") },
    };
    if (captureKind === "map") {
      state.map = document.getElementById("map").toDataURL("image/png");
      state.minimap = document.getElementById("minimap").toDataURL("image/png");
    }
    return state;
  }, kind);
}
async function captureFinal(page, name, kind) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameEvidence(page, kind));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error(`${name}: final UI did not become stable`);
  const before = await frameEvidence(page, kind);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameEvidence(page, kind);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const frameHash = kind === "map" ? sha(after.map) : null;
  const minimapFrameHash = kind === "map" ? sha(after.minimap) : null;
  const uiHash = sha(JSON.stringify(after));
  const { map: beforeMap, minimap: beforeMinimap, ...beforeState } = before;
  const { map: afterMap, minimap: afterMinimap, ...afterState } = after;
  const consistent = first.equals(second) && JSON.stringify(beforeState) === JSON.stringify(afterState)
    && (kind !== "map" || (sha(beforeMap) === frameHash && sha(beforeMinimap) === minimapFrameHash))
    && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the stable final ${kind === "picker" ? "picker UI" : "map/tooltip"} frame at JPEG quality 90`, consistent, {
    kind, frameHash, minimapFrameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length,
    stateMatches: JSON.stringify(beforeState) === JSON.stringify(afterState), state: afterState,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height, frameHash, minimapFrameHash, uiHash, jpegSha256: sha(first), state: afterState });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage(); watch(page);
  for (let i = 0; i < 80; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  await ready(page);
  const registry = await page.evaluate(() => ({
    lenses: window.__app.data.lenses.lenses.map((lens) => lens.id),
    groups: window.__app.data.lenses.groups.map((group) => group.id),
    cells: window.__app.w.grid.size,
  }));
  check("production app loads exactly 20 lenses, 10 groups and the real world grid", registry.lenses.length === 20
    && new Set(registry.lenses).size === 20 && registry.groups.length === 10 && registry.cells === 14640, registry);
  check("initial quick row is Terrain plus three unique known recents", JSON.stringify(await quickIds(page)) === JSON.stringify(["", "gdp", "population", "city_population"]));
  check("terrain quick state and More ARIA start synchronized", await page.locator('#lens-quick [data-id=""]').getAttribute("aria-pressed") === "true"
    && await page.locator("#btn-lenses").getAttribute("aria-pressed") === "false"
    && await page.locator("#btn-lenses").getAttribute("aria-expanded") === "false");

  await page.locator("#btn-lenses").click();
  const picker = await page.evaluate(() => ({
    groups: [...document.querySelectorAll("#lens-picker .lp-group h4")].map((heading) => heading.textContent),
    ids: [...document.querySelectorAll("#lens-picker .lp-tile")].map((tile) => tile.dataset.id),
    active: [...document.querySelectorAll("#lens-picker .lp-tile[aria-pressed=true]")].map((tile) => tile.dataset.id),
    expanded: document.getElementById("btn-lenses").getAttribute("aria-expanded"),
    focused: document.activeElement?.dataset?.id,
  }));
  check("grouped picker contains Base map, all ten groups and 21 unique tiles", picker.groups.length === 11 && picker.ids.length === 21
    && new Set(picker.ids).size === 21 && registry.lenses.every((id) => picker.ids.includes(id)) && picker.ids[0] === "", picker);
  check("picker opens with terrain active/focused and expanded ARIA", picker.active.join(",") === "" && picker.focused === "" && picker.expanded === "true", picker);
  await page.keyboard.press("ArrowRight");
  check("ArrowRight moves picker focus from Terrain to GDP", await page.evaluate(() => document.activeElement?.dataset?.id === "gdp"));
  await page.keyboard.press("ArrowDown");
  check("ArrowDown moves exactly one tile to the next economy lens without global lens cycling", await page.evaluate(() => document.activeElement?.dataset?.id === "nbs_gdp_2024" && window.__app.state.lens === null),
    await page.evaluate(() => ({ focused: document.activeElement?.dataset?.id, tag: document.activeElement?.tagName, lens: window.__app.state.lens?.id || null })));
  await page.keyboard.press("ArrowLeft");
  check("ArrowLeft returns focus to GDP", await page.evaluate(() => document.activeElement?.dataset?.id === "gdp"));
  await page.keyboard.press("Escape");
  check("Escape closes picker and restores the invoking More button", await page.locator("#lens-picker").isHidden()
    && await page.evaluate(() => document.activeElement === document.getElementById("btn-lenses"))
    && await page.locator("#btn-lenses").getAttribute("aria-expanded") === "false");
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => { window.__app.lensDock.openPicker(); window.__app.lensDock.openPicker(); window.__app.lensDock.closePicker(); });
  }
  await page.locator("#btn-lenses").click();
  await page.locator('.lp-tile[data-id=""]').focus(); await page.keyboard.press("ArrowRight");
  check("repeated programmatic open/close does not accumulate keyboard handlers", await page.evaluate(() => document.activeElement?.dataset?.id === "gdp"));
  await page.mouse.click(20, 20);
  check("outside pointer closes picker and restores visible focus", await page.locator("#lens-picker").isHidden()
    && await page.evaluate(() => document.activeElement === document.getElementById("btn-lenses") && !document.getElementById("lens-picker").contains(document.activeElement)));
  await page.locator("#btn-lenses").click();
  await captureFinal(page, "phase5y-desktop-picker.jpg", "picker");

  await pickLens(page, "population");
  check("picker selection activates population in quick row and promotes an existing recent", (await activeState(page, "population")).lens === "population"
    && (await activeState(page, "population")).quickPressed === "true" && JSON.stringify(await quickIds(page)) === JSON.stringify(["", "population", "gdp", "city_population"])
    && JSON.stringify(await storedRecents(page)) === JSON.stringify(["population", "gdp", "city_population"]));
  await quickLens(page, "gdp");
  check("quick-row selection also applies most-recent ordering", JSON.stringify(await quickIds(page)) === JSON.stringify(["", "gdp", "population", "city_population"])
    && JSON.stringify(await storedRecents(page)) === JSON.stringify(["gdp", "population", "city_population"]));
  await pickLens(page, "disposable_income_2024");
  await pickLens(page, "relief");
  await pickLens(page, "health_technicians_2024");
  check("multiple picker groups leave a bounded unique MRU quick row", JSON.stringify(await quickIds(page)) === JSON.stringify(["", "health_technicians_2024", "relief", "disposable_income_2024"])
    && JSON.stringify(await storedRecents(page)) === JSON.stringify(["health_technicians_2024", "relief", "disposable_income_2024"]));
  await page.waitForFunction(() => location.hash.includes("health_technicians_2024"));
  await page.reload({ waitUntil: "networkidle" }); await page.waitForFunction(() => window.__app && !document.getElementById("loading")); await settle(page);
  const reloaded = { active: await activeState(page, "health_technicians_2024"), quick: await quickIds(page), stored: await storedRecents(page), hash: await page.evaluate(() => location.hash) };
  check("reload restores both URL lens and recents without duplicates", reloaded.active.lens === "health_technicians_2024"
    && JSON.stringify(reloaded.quick) === JSON.stringify(["", "health_technicians_2024", "relief", "disposable_income_2024"])
    && JSON.stringify(reloaded.stored) === JSON.stringify(["health_technicians_2024", "relief", "disposable_income_2024"]), reloaded);
  await pickLens(page, "health_technicians_2024");
  check("reselecting the first recent is idempotent", JSON.stringify(await storedRecents(page)) === JSON.stringify(["health_technicians_2024", "relief", "disposable_income_2024"]));

  await quickLens(page, "");
  await page.locator("#map").focus();
  await page.keyboard.press("Shift+L");
  check("Shift-L wraps backward from terrain to the twentieth lens", await page.evaluate(() => window.__app.state.lens?.id === "earthquakes")
    && (await quickIds(page))[1] === "earthquakes");
  await page.keyboard.press("L");
  check("L wraps forward from the twentieth lens to terrain", await page.evaluate(() => window.__app.state.lens === null));
  await page.keyboard.press("L");
  check("L advances terrain to GDP and records it", await page.evaluate(() => window.__app.state.lens?.id === "gdp") && (await quickIds(page))[1] === "gdp");
  await page.keyboard.press("L");
  check("L advances GDP to population", await page.evaluate(() => window.__app.state.lens?.id === "population"));
  await page.keyboard.press("Shift+L");
  check("Shift-L reverses population to GDP", await page.evaluate(() => window.__app.state.lens?.id === "gdp"));
  await page.locator("#search-input").focus(); await page.keyboard.type("lL"); await page.keyboard.press("ArrowLeft");
  check("typing L/Shift-L and arrows in search never changes the active lens", await page.evaluate(() => window.__app.state.lens?.id === "gdp")
    && await page.locator("#search-input").inputValue() === "lL");
  await page.locator("#search-input").evaluate((input) => { input.value = ""; input.blur(); });

  await ready(page, `${base}/#lens=rd_expenditure_2024`);
  check("URL lens restoration selects and remembers the real log lens", await page.evaluate(() => window.__app.state.lens?.id === "rd_expenditure_2024")
    && (await quickIds(page))[1] === "rd_expenditure_2024");
  const beforeUnknown = await quickIds(page);
  await ready(page, `${base}/#lens=not-a-real-lens`);
  check("unknown URL lens falls back to terrain without polluting recents", await page.evaluate(() => window.__app.state.lens === null)
    && JSON.stringify(await quickIds(page)) === JSON.stringify(beforeUnknown));

  await quickLens(page, "gdp");
  const gdpLegend = await legendEvidence(page);
  check("GDP legend visibly separates metric 2024(r) from its source line", /2024 修订/.test(gdpLegend.title)
    && /2024/.test(gdpLegend.description) && /修订/.test(gdpLegend.description) && /2024\(r\)/.test(gdpLegend.source), gdpLegend);
  await checkTicks(page, "gdp");
  await quickLens(page, "population");
  const populationLegend = await legendEvidence(page);
  check("population legend remains 2020 census and is not mislabeled as GDP 2024", /2020 普查/.test(populationLegend.title)
    && /2020 年人口普查/.test(populationLegend.source) && !/2024/.test(populationLegend.title), populationLegend);
  await pickLens(page, "nbs_gdp_2024");
  const nbsLegend = await legendEvidence(page);
  check("NBS legend shows metric reference 2024 and yearbook source 2025 independently", /2024/.test(nbsLegend.title)
    && /年鉴2025/.test(nbsLegend.source) && /参考期 2024/.test(nbsLegend.source) && /2024/.test(nbsLegend.description), nbsLegend);
  await pickLens(page, "city_population");
  const naturalEarthLegend = await legendEvidence(page);
  check("Natural Earth lens explicitly retains mixed source vintages", /多版本混合/.test(naturalEarthLegend.source)
    && /不是统一年份官方统计/.test(naturalEarthLegend.source), naturalEarthLegend);

  await quickLens(page, "");
  await settle(page);
  const terrain = await canvasState(page);
  await pickLens(page, "gdp");
  const gdpPixels = await canvasState(page);
  check("terrain → GDP changes final main-map and minimap pixels", terrain.mapSha256 !== gdpPixels.mapSha256 && terrain.minimapSha256 !== gdpPixels.minimapSha256, { terrain, gdpPixels });
  check("GDP legend and canvas accessible label agree with the active map lens", (await activeState(page, "gdp")).legendTitle === (await page.evaluate(() => window.__app.state.lens.name))
    && (await activeState(page, "gdp")).canvasLabel.includes("省级 GDP"));
  await pickLens(page, "employment_tertiary_share_2024");
  const pctPixels = await canvasState(page);
  check("GDP → linear percentage lens changes both final pixel buffers", gdpPixels.mapSha256 !== pctPixels.mapSha256 && gdpPixels.minimapSha256 !== pctPixels.minimapSha256);
  await checkTicks(page, "employment_tertiary_share_2024");
  const pctTip = await tooltipFor(page, "value");
  const pctLens = await page.evaluate(() => window.__app.state.lens);
  tooltipEvidence.percentage = checkTooltip("real percentage tooltip exactly reconciles to production cell value", pctTip, pctLens);
  const pctNull = await tooltipFor(page, "owned-null");
  tooltipEvidence.percentageNull = checkTooltip("real percentage no-data tooltip stays null, never 0%", pctNull, pctLens);
  await quickLens(page, "");
  const restoredTerrain = await canvasState(page);
  check("returning to terrain exactly restores main-map and minimap pixels and hides legend", terrain.mapSha256 === restoredTerrain.mapSha256
    && terrain.minimapSha256 === restoredTerrain.minimapSha256 && await page.locator("#legend").isHidden(), restoredTerrain);
  pixelEvidence.lensRestore = { terrain, gdp: gdpPixels, percentage: pctPixels, restored: restoredTerrain };

  await quickLens(page, "gdp");
  const gdpTip = await tooltipFor(page, "value");
  const gdpLens = await page.evaluate(() => window.__app.state.lens);
  tooltipEvidence.gdp = checkTooltip("real log GDP tooltip exactly reconciles to production cell value", gdpTip, gdpLens);
  const gdpNull = await tooltipFor(page, "water-null");
  tooltipEvidence.gdpNull = checkTooltip("land-scoped GDP water tooltip remains explicit null", gdpNull, gdpLens);
  await page.mouse.move(gdpTip.x, gdpTip.y); await page.waitForTimeout(60);
  await captureFinal(page, "phase5y-desktop-gdp-tooltip.jpg", "map");

  await pickLens(page, "health_technicians_2024");
  await checkTicks(page, "health_technicians_2024");
  const floatTip = await tooltipFor(page, "value");
  const floatLens = await page.evaluate(() => window.__app.state.lens);
  tooltipEvidence.float = checkTooltip("real float tooltip exactly reconciles value and unit", floatTip, floatLens);
  const floatNull = await tooltipFor(page, "owned-null");
  tooltipEvidence.floatNull = checkTooltip("real float no-data cell remains null", floatNull, floatLens);
  const floatLegend = await legendEvidence(page);
  check("float comparison capture retains NBS 2025 source and 2024 reference period", /2024/.test(floatLegend.title)
    && /年鉴2025/.test(floatLegend.source) && /参考期 2024/.test(floatLegend.source), floatLegend);
  await page.mouse.move(floatTip.x, floatTip.y); await page.waitForTimeout(60);
  await captureFinal(page, "phase5y-desktop-nbs-float.jpg", "map");

  await pickLens(page, "water_depth");
  await checkTicks(page, "water_depth");
  const depthTip = await tooltipFor(page, "water-value");
  const depthLens = await page.evaluate(() => window.__app.state.lens);
  tooltipEvidence.waterDepth = checkTooltip("water-scoped depth tooltip preserves its real negative value", depthTip, depthLens);
  const depthNull = await tooltipFor(page, "land-null");
  tooltipEvidence.waterDepthNull = checkTooltip("water-scoped depth land tooltip stays null rather than zero", depthNull, depthLens);

  await pickLens(page, "relief");
  const reliefLegend = await legendEvidence(page);
  check("real relief legend retains four ordered categories and no numeric ticks", reliefLegend.categories.join("/") === "平缓/丘陵/山地/高山" && reliefLegend.ticks.length === 0, reliefLegend);
  const reliefTip = await tooltipFor(page, "category", 1);
  const reliefLens = await page.evaluate(() => window.__app.state.lens);
  tooltipEvidence.relief = checkTooltip("real categorical tooltip reports the exact stored class", reliefTip, reliefLens);
  const reliefNull = await tooltipFor(page, "water-null");
  tooltipEvidence.reliefNull = checkTooltip("real categorical no-data cell is not rounded into a class", reliefNull, reliefLens);

  await pickLens(page, "gdp");
  const beforeBand = await canvasState(page);
  const scale = await page.locator(".lg-scale").boundingBox();
  await page.mouse.move(scale.x + scale.width * 0.5, scale.y + 5); await settle(page);
  const band = await page.evaluate(() => ({ band: window.__app.state.band, hint: document.querySelector(".lg-hint").textContent,
    selected: [...window.__app.w.dim].filter((value) => !value).length }));
  const bandPixels = await canvasState(page);
  check("Phase 5X numeric band still changes map/minimap and announces real selected cells", Array.isArray(band.band) && /hexes/.test(band.hint)
    && beforeBand.mapSha256 !== bandPixels.mapSha256 && beforeBand.minimapSha256 !== bandPixels.minimapSha256, band);
  await page.mouse.move(20, 45); await settle(page);
  const clearedBand = await canvasState(page);
  check("Phase 5X mouseleave still exactly clears numeric band pixels", await page.evaluate(() => window.__app.state.band === null)
    && beforeBand.mapSha256 === clearedBand.mapSha256 && beforeBand.minimapSha256 === clearedBand.minimapSha256);
  await pickLens(page, "relief"); await page.locator('.lg-cat[data-k="2"]').click(); await settle(page);
  check("Phase 5X categorical isolation still selects山地 with matching pressed state", await page.evaluate(() => Array.isArray(window.__app.state.band))
    && await page.locator('.lg-cat[data-k="2"]').getAttribute("aria-pressed") === "true"
    && (await page.locator(".lg-hint").textContent()).includes("山地"));
  await page.locator('.lg-cat[data-k="2"]').click();
  check("Phase 5X categorical second click clears band and pressed state", await page.evaluate(() => window.__app.state.band === null)
    && await page.locator('.lg-cat[data-k="2"]').getAttribute("aria-pressed") === "false");
  pixelEvidence.phase5x = { before: beforeBand, selected: bandPixels, cleared: clearedBand };

  await page.evaluate(() => localStorage.setItem("chinaciv.recentLenses", JSON.stringify(["gdp", "gdp", "unknown", "population", "city_population", "elevation"])));
  await ready(page, base);
  check("reload normalizes duplicate/unknown/over-limit stored IDs to three unique lenses", JSON.stringify(await quickIds(page)) === JSON.stringify(["", "gdp", "population", "city_population"]));
  await page.evaluate(() => localStorage.setItem("chinaciv.recentLenses", "{broken"));
  await ready(page, base);
  check("corrupt stored JSON recovers to deterministic defaults in the real app", JSON.stringify(await quickIds(page)) === JSON.stringify(["", "gdp", "population", "city_population"]));
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const touch = await mobile.newPage(); watch(touch); await ready(touch);
  await touch.locator("#btn-lenses").click();
  const mobilePicker = await touch.evaluate(() => {
    const rect = document.getElementById("lens-picker").getBoundingClientRect();
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, groups: document.querySelectorAll("#lens-picker .lp-group").length,
      closeVisible: document.querySelector("#lens-picker .lp-close").getBoundingClientRect().top >= rect.top };
  });
  check("390×844 grouped picker has no horizontal overflow and reachable close control", mobilePicker.scrollWidth <= 390
    && mobilePicker.rect.left >= 0 && mobilePicker.rect.right <= 390 && mobilePicker.rect.top >= 0 && mobilePicker.rect.bottom <= 844
    && mobilePicker.groups === 11 && mobilePicker.closeVisible, mobilePicker);
  await touch.locator('.lp-tile[data-id="employment_tertiary_share_2024"]').click(); await settle(touch);
  const mobileLegend = await touch.evaluate(() => {
    const rect = document.getElementById("legend").getBoundingClientRect();
    return { scrollWidth: document.documentElement.scrollWidth, lens: window.__app.state.lens?.id,
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, source: document.querySelector("#legend .src").textContent };
  });
  check("390×844 selected legend stays reachable with visible source and no overflow", mobileLegend.scrollWidth <= 390 && mobileLegend.lens === "employment_tertiary_share_2024"
    && mobileLegend.rect.left >= 0 && mobileLegend.rect.right <= 390 && mobileLegend.rect.top >= 0 && mobileLegend.rect.bottom <= 844 && /年鉴2025/.test(mobileLegend.source), mobileLegend);
  await touch.locator("#btn-lenses").click();
  check("mobile picker reopens with the selected percentage lens active", await touch.locator('.lp-tile[data-id="employment_tertiary_share_2024"]').getAttribute("aria-pressed") === "true");
  await captureFinal(touch, "phase5y-mobile-picker.jpg", "picker");
  await mobile.close();

  const denied = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await denied.addInitScript(() => {
    for (const method of ["getItem", "setItem"]) Object.defineProperty(Storage.prototype, method, { configurable: true, value() { throw new DOMException("denied", "SecurityError"); } });
  });
  const noStorage = await denied.newPage(); watch(noStorage); await ready(noStorage);
  check("unavailable localStorage falls back safely to default recents", JSON.stringify(await quickIds(noStorage)) === JSON.stringify(["", "gdp", "population", "city_population"]));
  await pickLens(noStorage, "elevation");
  check("lens selection still updates in memory when storage writes throw", await noStorage.evaluate(() => window.__app.state.lens?.id === "elevation")
    && JSON.stringify(await quickIds(noStorage)) === JSON.stringify(["", "elevation", "gdp", "population"]));
  await denied.close();

  const audit = await browser.newPage(); watch(audit);
  for (const [name, body] of captures) {
    const decoded = await audit.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min };
    }, body.toString("base64"));
    const frame = finalFrames.find((row) => row.file === name);
    check(`${name} decodes as a nonblank nonuniform final JPEG`, decoded.width === frame.width && decoded.height === frame.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && sha(body) === frame.jpegSha256, { decoded, jpegSha256: frame.jpegSha256 });
  }
  await audit.close();
  check("all Chromium contexts have zero console errors and zero failed required requests", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const saved = [];
  if (!failure) {
    for (const [name, body] of captures) {
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length, sha256: sha(body) });
    }
  }
  const report = {
    phase: "Phase 5Y", browser: browserVersion, assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors: errors, failedRequests,
    auditMatrix: [
      { area: "20-lens/10-group registry, value lengths, domains, ramps, categories and source references", status: "existing correct; production-JSON unit and Chromium evidence added; l-health uses its declared emoji fallback" },
      { area: "fractional/out-of-range category formatting and small nonzero usd/pct/float/minutes/years/million_cny", status: "defect reproduced and fixed; strict no-data and nonzero regression tests" },
      { area: "duplicate/unknown recents and MRU promotion across quick/picker/L/Shift-L/URL", status: "defect reproduced and fixed; normalized bounded recents and real reload/storage-denial coverage" },
      { area: "grouped picker, arrows, Escape/outside focus and repeated opening", status: "existing navigation retained; More aria-pressed, outside focus restoration and idempotent opening fixed" },
      { area: "source versus metric vintage", status: "existing correct; exact visible GDP/population/NBS/Natural Earth text checks" },
      { area: "real tooltip values, land/water nulls, map/minimap restoration and Phase 5X band basics", status: "existing correct after shared formatting/recents changes; final-pixel and exact-value Chromium evidence" },
      { area: "additional public measures and full browser/accessibility matrix", status: "not claimed; no production lens or data added" },
    ],
    baselineEvidence: ["baseline-format-observations.json", "baseline-browser-observations.json", "prefix-unit-corrected.log"],
    pixelEvidence, tooltipEvidence, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, "phase5y-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5Y Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${browserVersion}`);
  await browser?.close(); server.kill("SIGTERM");
}

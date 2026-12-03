import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, readdir, writeFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE_HEAD = "3cf113e66a8ec4422b512343e272d47b43592529";
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NANJING = "ne-1159151385";
const SHANGHAI = "ne-1159151605";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (value) => JSON.stringify(value);
function changedState(before, after, prefix = "", output = []) {
  if (output.length >= 30 || json(before) === json(after)) return output;
  if (before && after && typeof before === "object" && typeof after === "object" && !Array.isArray(before) && !Array.isArray(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) changedState(before[key], after[key], `${prefix}.${key}`, output);
  } else output.push({ path: prefix, before, after });
  return output;
}
const semanticSnapshot = (state) => ({ ...state, keyText: state.keyText.map(({ text, found }) => ({ text, found })) });
export const ensure = (condition, message, evidence = null) => {
  if (!condition) throw new Error(`${message}: ${JSON.stringify(evidence)}`);
};

const cityUrl = (id, section, extra = "") => `/#city=${id}&view=city&section=${section}${extra}`;
const visible = (locator) => locator.evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden";
});
async function scrollCenter(locator) {
  await locator.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
}
async function settle(page) {
  if (await page.evaluate(() => Boolean(window.__app))) {
    await page.waitForFunction(() => !window.__app.cam.moving, null, { timeout: 30000 });
    await page.evaluate(() => window.__app.hash.flush());
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.waitForTimeout(180);
}
async function readyApp(page) {
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 60000 });
  await settle(page);
}
async function readyGallery(page) {
  await page.waitForFunction(() => document.querySelectorAll("main section").length === 9
    && [...document.querySelectorAll("main section")].every((section) => section.dataset.status === "complete")
    && !document.getElementById("status")?.textContent.includes("正在"), null, { timeout: 60000 });
  await settle(page);
}
async function readyCity(page, id, section) {
  await page.waitForFunction(({ id, section }) => window.__app.mode === "city"
    && window.__app.cityView.city?.id === id
    && document.querySelector(".cv-tabs .on")?.dataset.tab === section, { id, section }, { timeout: 60000 });
  await page.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`[data-${name}]`)?.dataset.optionalState;
    return state && state !== "loading";
  }), null, { timeout: 60000 });
  await settle(page);
}
async function readyExplorer(page) {
  await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 });
  await settle(page);
}
async function selectOption(page, selector, value) {
  await page.locator(selector).focus();
  await page.locator(selector).selectOption(value);
  await settle(page);
}
async function explorerLevel(page, level) {
  await selectOption(page, "[data-explorer-level]", level);
  await page.waitForFunction((level) => document.querySelector("[data-explorer-level]")?.value === level, level);
}
async function censusState(page) {
  return page.locator("[data-citizens]").evaluate((host) => ({
    state: host.dataset.optionalState,
    province: host.querySelector("[data-citizen-province]")?.dataset.citizenProvince || null,
    text: host.innerText,
    groups: [...host.querySelectorAll("[data-census-group]")].map((group) => ({
      key: group.dataset.censusGroup,
      status: group.dataset.tableStatus,
      open: group.open ?? null,
      active: group.querySelector("[data-census-readout]")?.dataset.activeKey || null,
      readout: group.querySelector("[data-census-readout]")?.textContent || null,
      rows: group.querySelectorAll("[data-citizen-key]").length,
    })),
    nulls: host.querySelectorAll("[data-official-null]").length,
  }));
}
async function chartState(page) {
  return page.locator("[data-explorer-chart]").evaluate((node) => ({
    status: node.dataset.status,
    total: Number(node.dataset.total),
    points: Number(node.dataset.points),
    x: node.dataset.x,
    y: node.dataset.y,
    scale: node.dataset.scale,
    size: node.dataset.size,
    colour: node.dataset.colour,
    sizeMissing: Number(node.dataset.sizeMissing),
    colourMissing: Number(node.dataset.colourMissing),
    summary: node.querySelector("[data-explorer-chart-summary]")?.textContent || "",
    encodingExclusions: node.querySelector("[data-explorer-chart-encoding-exclusions]")?.textContent || "",
    legends: [...node.querySelectorAll("[data-explorer-chart-legend]")].map((row) => row.textContent),
  }));
}
async function readDownload(download) {
  const file = await download.path();
  const bytes = await readFile(file);
  return { bytes, filename: download.suggestedFilename(), sha256: sha(bytes) };
}

export const SCENARIOS = [
  {
    id: "national-search", file: "01-national-search.jpg", path: "/",
    description: "全国真实地图与中英文搜索建议，同时区分安徽宿州和江苏苏州。",
    requiredText: ["Suzhou", "宿州", "安徽省", "苏州", "江苏省"],
    async prepare(page) {
      await page.locator("#search-input").fill("Suzhou");
      await page.waitForFunction(() => window.__app.search.adminState !== "loading" && document.querySelectorAll("#search-results [role=option]").length >= 2);
    },
    async verify(page) {
      const options = await page.locator("#search-results [role=option]").evaluateAll((rows) => rows.map((row) => ({ key: row.dataset.entityKey, text: row.innerText })));
      const cities = options.filter((row) => row.key.startsWith("city:"));
      ensure(cities.length === 2 && cities[0].text.includes("宿州") && cities[0].text.includes("安徽省")
        && cities[1].text.includes("苏州") && cities[1].text.includes("江苏省"), "search must disambiguate real cities", options);
      return { options, searchAdminState: await page.evaluate(() => window.__app.search.adminState) };
    },
  },
  {
    id: "lens-band", file: "02-lens-band.jpg", path: "/#lens=gdp",
    description: "省级 GDP 透镜与键盘选择的 0.475–0.625 数值 band，主图和小地图同步重绘。",
    requiredText: ["GDP", "Showing only", "hexes", "百万 CNY"], canvasSelectors: [".lg-hist"],
    async prepare(page) {
      await page.locator(".lg-scale").focus();
      await page.locator(".lg-scale").press("ArrowRight");
      await settle(page);
    },
    async verify(page) {
      const state = await page.evaluate(() => ({
        lens: window.__app.state.lens?.id,
        band: window.__app.state.band,
        now: document.querySelector(".lg-scale").getAttribute("aria-valuenow"),
        hint: document.querySelector(".lg-hint").textContent,
      }));
      ensure(state.lens === "gdp" && json(state.band) === json([0.475, 0.625]) && state.now === "55"
        && state.hint.includes("Showing only"), "GDP band state mismatch", state);
      return state;
    },
  },
  {
    id: "worldcover-valid", file: "03-worldcover-valid.jpg",
    path: cityUrl(NANJING, "landcover", "&lens=landcover_tree_share&at=4094,2633,2"),
    description: "南京 City View 的 ESA WorldCover 2021 有效覆盖、11 类读数与真实树木覆盖透镜。",
    requiredText: ["南京", "土地覆盖", "35,721", "树木", "CC BY 4.0"],
    async prepare(page) {
      await readyCity(page, NANJING, "landcover");
      await scrollCenter(page.locator(`[data-city-landcover="${NANJING}"]`));
    },
    async verify(page) {
      const row = page.locator(`[data-city-landcover="${NANJING}"]`);
      const state = await row.evaluate((node) => ({ cell: Number(node.dataset.cell), valid: Number(node.dataset.validSamples), text: node.innerText }));
      state.lens = await page.evaluate(() => window.__app.state.lens?.id);
      state.classes = await page.locator("[data-city-cover-class]").count();
      ensure(state.cell === 8635 && state.valid === 35721 && state.classes === 11 && state.lens === "landcover_tree_share"
        && state.text.includes("CC BY 4.0"), "Nanjing WorldCover evidence mismatch", state);
      return state;
    },
  },
  {
    id: "worldcover-null", file: "04-worldcover-null.jpg", path: "/#state=710000",
    description: "台湾省真实 WorldCover 未覆盖网格的原生 tooltip，null 不变成零。",
    requiredText: ["台湾省", "树木覆盖", "null / 未覆盖", "ESA 2021"],
    async prepare(page) {
      await page.evaluate(async () => {
        await window.__app.loadData("land_cover");
        window.__app.selectState("710000", { fly: false });
        window.__app.setLens("landcover_tree_share");
      });
      await settle(page);
      await page.waitForFunction(() => window.__app.data.land_cover && window.__app.state.lens?.id === "landcover_tree_share");
      const cell = await page.evaluate(() => {
        const app = window.__app, owner = app.data.world.states.findIndex((state) => state.fips === "710000");
        const candidates = [];
        for (let i = 0; i < app.w.raw.owner.length; i++) {
          if (app.w.raw.owner[i] === owner && app.state.lens.values[i] == null && !app.w.cityByCell.has(i)) candidates.push(i);
        }
        const cell = candidates[Math.floor(candidates.length / 2)];
        app.flyTo(app.w.grid.cx(cell), app.w.grid.cy(cell), 4, 0);
        return cell;
      });
      await settle(page);
      const point = await page.evaluate((cell) => {
        const app = window.__app;
        const [x, y] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
        return { x, y };
      }, cell);
      let found = false;
      for (const [dx, dy] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20], [28, 14], [-28, -14]]) {
        await page.mouse.move(point.x + dx, point.y + dy);
        await page.waitForTimeout(140);
        const text = await page.locator("#tooltip").innerText().catch(() => "");
        if (await page.locator("#tooltip").isVisible() && text.includes("null / 未覆盖")) { found = true; break; }
      }
      ensure(found, "Taiwan null tooltip was not reachable", { cell, point });
      return { cell };
    },
    async verify(page, local) {
      const state = await page.evaluate(() => ({ hover: window.__app.state.hoverCell, text: document.getElementById("tooltip").innerText,
        visible: !document.getElementById("tooltip").hidden, value: window.__app.state.lens.values[window.__app.state.hoverCell] }));
      ensure(state.visible && state.hover === local.cell && state.value == null && state.text.includes("台湾省")
        && state.text.includes("null / 未覆盖") && state.text.includes("ESA 2021"), "Taiwan null state mismatch", state);
      return { ...local, ...state };
    },
  },
  {
    id: "resources-map", file: "05-resources-map.jpg", path: "/#at=1436,2129,-0.02&advisor=energy&filter=coal_plant%40500",
    description: "Energy Advisor 的燃煤电厂 ≥500 MW 过滤、真实记录表与全国资源地图联动。",
    requiredText: ["燃煤电厂", "≥ 500 MW", "WRI", "Circle area = capacity"],
    async prepare(page) {
      await page.waitForFunction(() => window.__app.advisors?.current === "energy" && document.querySelectorAll(".adv-explain").length === 7);
      await page.locator(".adv-chip[data-key=coal_plant]").scrollIntoViewIfNeeded();
      await settle(page);
    },
    async verify(page) {
      const state = await page.evaluate(() => ({
        advisor: window.__app.advisors.current,
        showResources: window.__app.state.showResources,
        filter: { types: [...window.__app.state.resourceFilter?.types || []], minValue: window.__app.state.resourceFilter?.minValue || 0 },
        chips: [...document.querySelectorAll('.adv-chip[aria-checked="true"]')].map((row) => row.dataset.key),
        slider: document.querySelector('.adv-range input[type="range"]')?.value || document.querySelector('input[type="range"]')?.value,
      }));
      ensure(state.advisor === "energy" && state.showResources && json(state.filter) === json({ types: ["coal_plant"], minValue: 500 })
        && json(state.chips) === json(["coal_plant"]), "Energy resource/map state mismatch", state);
      return state;
    },
  },
  {
    id: "city-resources", file: "06-city-resources.jpg", path: cityUrl(NANJING, "resources", "&at=4094,2633,2"),
    description: "南京 Resources 六条精确网格记录，键盘聚焦资源行并改变真实地图高亮。",
    requiredText: ["南京", "资源", "2,060", "MW", "MRDS"],
    async prepare(page) {
      await readyCity(page, NANJING, "resources");
      const row = page.locator('[data-resource-id="wri-WRI1070758"]');
      const beforeMap = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
      await row.focus();
      await page.waitForTimeout(180);
      const afterMap = await page.evaluate(() => document.getElementById("map").toDataURL("image/png"));
      ensure(sha(beforeMap) !== sha(afterMap), "resource focus did not change map pixels");
      return { beforeMapSha256: sha(beforeMap), afterMapSha256: sha(afterMap) };
    },
    async verify(page, local) {
      const state = await page.evaluate(() => ({
        city: window.__app.cityView.city?.id,
        section: document.querySelector(".cv-tabs .on")?.dataset.tab,
        count: Number(document.querySelector("[data-resource-count]")?.dataset.resourceCount),
        rows: [...document.querySelectorAll("[data-site]")].map((row) => ({ id: row.dataset.resourceId, cell: Number(row.dataset.resourceCell), value: row.dataset.resourceValue === "" ? null : Number(row.dataset.resourceValue) })),
        focused: document.activeElement?.dataset.resourceId || null,
      }));
      ensure(state.city === NANJING && state.section === "resources" && state.count === 6 && state.rows.length === 6
        && state.rows.every((row) => row.cell === 8635) && state.rows[0].value === 2060
        && state.focused === "wri-WRI1070758", "Nanjing resources mismatch", state);
      return { ...local, ...state };
    },
  },
  {
    id: "city-compare", file: "07-city-compare.jpg", path: cityUrl(NANJING, "compare", "&compare=official&at=4094,2633,2"),
    description: "南京与同类城市的官方 2024 GDP、医师和在校生 Compare 表，保留真实 null。",
    requiredText: ["南京", "比较", "2024", "百万 CNY", "NE PEER"],
    async prepare(page) { await readyCity(page, NANJING, "compare"); },
    async verify(page) {
      const state = await page.locator("[data-compare]").evaluate((host) => ({
        set: host.dataset.compareSet,
        headers: [...host.querySelectorAll('[role="columnheader"]')].map((row) => row.textContent.replace(/\s+/g, " ").trim()),
        rows: [...host.querySelectorAll('[role="row"]:not(.cv-cmp-h)')].map((row) => ({
          id: row.dataset.currentCity || row.querySelector("[data-peer]")?.dataset.peer,
          values: Object.fromEntries([...row.querySelectorAll("[data-compare-field]")].map((cell) => [cell.dataset.compareField, cell.dataset.value === "" ? null : Number(cell.dataset.value)])),
        })),
        text: host.closest("[data-sec]")?.innerText || host.innerText,
      }));
      ensure(state.set === "official" && state.rows.length === 6 && state.rows[0].id === NANJING
        && state.headers.some((row) => row.includes("2024") && row.includes("百万 CNY"))
        && state.text.includes("绝不与 NE pop_max/pop_min 组成人均值"), "Nanjing official Compare mismatch", state);
      return state;
    },
  },
  {
    id: "city-citizens-census", file: "08-city-citizens-census.jpg", path: cityUrl(NANJING, "citizens", "&at=4094,2633,2"),
    description: "南京对应江苏省 2020 普查年龄披露，原生类别按钮给出省级/全国精确 read-out。",
    requiredText: ["15–59 岁", "江苏省", "53,350,723 人", "全国同表", "省级总体"],
    async prepare(page) {
      await readyCity(page, NANJING, "citizens");
      const button = page.locator('[data-census-key="age_15_59"]');
      await scrollCenter(button);
      await button.click();
      await scrollCenter(page.locator('[data-census-group="age"] [data-census-readout]'));
    },
    async verify(page) {
      const state = await censusState(page);
      const age = state.groups.find((row) => row.key === "age");
      ensure(state.state === "ready" && state.province === "320000" && age?.open && age.active === "age_15_59"
        && age.readout.includes("53,350,723 人") && age.readout.includes("全国同表")
        && state.groups.map((row) => row.rows).join(",") === "3,9,2", "Nanjing census read-out mismatch", state);
      return state;
    },
  },
  {
    id: "city-citizens-null", file: "09-city-citizens-null.jpg", path: cityUrl(SHANGHAI, "citizens"),
    description: "上海真实年龄表 null 与其他已核验普查组并存，不用零或全国值填补。",
    requiredText: ["上海市 · 2020 普查省级背景", "该省此表为 null / 不可用", "不画成 0", "受教育程度"],
    async prepare(page) {
      await readyCity(page, SHANGHAI, "citizens");
      await scrollCenter(page.locator("[data-official-null]"));
    },
    async verify(page) {
      const state = await censusState(page);
      const age = state.groups.find((row) => row.key === "age");
      ensure(state.state === "ready" && state.province === "310000" && state.nulls === 1 && age?.status === "null"
        && age.rows === 0 && state.groups.find((row) => row.key === "education")?.rows === 9
        && state.groups.find((row) => row.key === "migration")?.rows === 2, "Shanghai census null mismatch", state);
      return state;
    },
  },
  {
    id: "explorer-filter-table", file: "10-explorer-filter-table.jpg", path: "/#advisor=explorer",
    description: "Explorer 省级全集的规范化搜索、人口阈值过滤与真实表格。",
    requiredText: ["省级区域", "10000000", "广东", "1 / 34", "普查人口 2020"],
    async prepare(page) {
      await readyExplorer(page);
      await explorerLevel(page, "states");
      await selectOption(page, "[data-explorer-filter-field]", "population");
      await selectOption(page, "[data-explorer-op]", ">=");
      await page.locator("[data-explorer-filter-value]").fill("10000000");
      await page.locator("[data-explorer-apply-filter]").click();
      await page.locator("[data-explorer-query]").fill("广东");
      await page.locator("[data-explorer-query]").press("Enter");
      await scrollCenter(page.locator("[data-explorer-table]"));
    },
    async verify(page) {
      const state = await page.evaluate(() => ({
        level: document.querySelector("[data-explorer-level]").value,
        query: document.querySelector("[data-explorer-query]").value,
        field: document.querySelector("[data-explorer-filter-field]").value,
        op: document.querySelector("[data-explorer-op]").value,
        value: document.querySelector("[data-explorer-filter-value]").value,
        count: document.querySelector("[data-explorer-count]").textContent,
        rows: [...document.querySelectorAll("[data-explorer-row]")].map((row) => row.dataset.explorerRow),
      }));
      ensure(state.level === "states" && state.query === "广东" && state.field === "population" && state.op === ">="
        && state.value === "10000000" && state.count.startsWith("1 / 34") && json(state.rows) === json(["440000"]),
      "Explorer filter/table mismatch", state);
      return state;
    },
  },
  {
    id: "explorer-scatter", file: "11-explorer-scatter.jpg", path: "/#advisor=explorer",
    description: "80 个真实城市点的 X/Y 散点，GDP 决定大小、医师决定颜色，编码缺失独立披露。",
    requiredText: ["Natural Earth 人口估计", "行政区 GDP 2024", "行政区医师 2024", "缺失不删除 X/Y 点"],
    canvasSelectors: ["[data-explorer-chart-canvas]"],
    async prepare(page) {
      await readyExplorer(page);
      await explorerLevel(page, "cities");
      await selectOption(page, "[data-explorer-chart-x]", "population");
      await selectOption(page, "[data-explorer-chart-y]", "population_min");
      await selectOption(page, "[data-explorer-chart-scale]", "linear");
      await selectOption(page, "[data-explorer-chart-size]", "official_gdp");
      await selectOption(page, "[data-explorer-chart-colour]", "official_doctors");
      await scrollCenter(page.locator("[data-explorer-chart-canvas]"));
      await page.evaluate(() => document.activeElement?.blur());
    },
    async verify(page) {
      const state = await chartState(page);
      ensure(state.status === "ready" && state.total === 80 && state.points === 80 && state.x === "population"
        && state.y === "population_min" && state.scale === "linear" && state.size === "official_gdp"
        && state.colour === "official_doctors" && state.sizeMissing > 0 && state.colourMissing > 0
        && state.encodingExclusions.includes("缺失不删除 X/Y 点") && state.legends.length === 2,
      "Explorer scatter encodings mismatch", state);
      return state;
    },
  },
  {
    id: "explorer-counties-csv", file: "12-explorer-counties-csv.jpg", path: "/#advisor=explorer",
    description: "2,819 个县级真实几何的有界分页与全结果 UTF-8 CSV 下载，而非仅导出当前页。",
    requiredText: ["2,819", "CSV", "全部 2,819 条", "null 为空"],
    canvasSelectors: ["[data-explorer-chart-canvas]"],
    async prepare(page) {
      await readyExplorer(page);
      await explorerLevel(page, "counties");
      await page.locator("[data-explorer-next]").click();
      await scrollCenter(page.locator("[data-explorer-export]"));
      const pending = page.waitForEvent("download");
      await page.locator("[data-explorer-export]").click();
      const download = await pending;
      const csv = await readDownload(download);
      const text = csv.bytes.toString("utf8");
      ensure(csv.filename === "chinaciv-explorer-counties.csv" && text.startsWith("\uFEFF")
        && text.split("\r\n").length === 2821 && text.includes("110101"), "county CSV is not the full production result",
      { filename: csv.filename, bytes: csv.bytes.length, lines: text.split("\r\n").length });
      await scrollCenter(page.locator("[data-explorer-export-summary]"));
      return { csv: { filename: csv.filename, bytes: csv.bytes.length, sha256: csv.sha256, records: 2819 } };
    },
    async verify(page, local) {
      const state = await page.evaluate(() => ({
        level: document.querySelector("[data-explorer-level]").value,
        count: document.querySelector("[data-explorer-count]").textContent,
        page: document.querySelector("[data-explorer-page-label]").textContent,
        rows: document.querySelectorAll("[data-explorer-row]").length,
        exportSummary: document.querySelector("[data-explorer-export-summary]").textContent,
      }));
      ensure(state.level === "counties" && state.count.startsWith("2,819 / 2,819") && state.page.includes("2 / 29")
        && state.rows === 100 && state.exportSummary.includes("全部 2,819 条") && state.exportSummary.includes("null 为空")
        && local.csv.records === 2819, "Explorer county/CSV mismatch", { ...local, ...state });
      return { ...local, ...state };
    },
  },
  {
    id: "almanac-yields", file: "13-almanac-yields.jpg", path: "/#page=yields",
    description: "Almanac 核心指标目录中的真实 GDP 2024(r) 合计、覆盖、null 边界和排行榜。",
    requiredText: ["GDP · 2024(r)", "¥133.76 万亿", "百万 CNY", "不计算 2024 GDP ÷ 2020 人口"],
    async prepare(page) {
      await page.waitForSelector("[data-yield-catalog]", { timeout: 60000 });
      await page.locator('[data-yield-stat="gold"]').evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" }));
      await settle(page);
    },
    async verify(page) {
      const state = await page.locator('[data-yield-stat="gold"]').evaluate((node) => ({
        value: node.dataset.value, coverage: Number(node.dataset.stateCoverage), nulls: Number(node.dataset.nullCount),
        zeros: Number(node.dataset.zeroCount), text: node.innerText,
        ranks: [...node.querySelectorAll("[data-yield-rank]")].map((row) => row.dataset.adcode),
      }));
      ensure(state.value === "133760580" && state.coverage === 31 && state.nulls === 3 && state.zeros === 0
        && state.text.includes("¥133.76 万亿") && state.text.includes("134,031,280 百万 CNY")
        && state.text.includes("不计算 2024 GDP ÷ 2020 人口"), "Almanac GDP catalog mismatch", state);
      return state;
    },
  },
  {
    id: "almanac-events", file: "14-almanac-events.jpg", path: "/#page=events",
    description: "Almanac 事件目录定位真实 USGS 自贡地震，展示时间、地点、震级和来源字段。",
    requiredText: ["us70006t1x", "41 km SE of Zigong, China", "2020-01-01T03:01:58.092Z", "magnitude_type=mb"],
    async prepare(page) {
      await page.waitForSelector('[data-event-catalog][data-status="ready"]', { timeout: 60000 });
      await page.locator("[data-event-search]").fill("us70006t1x");
      await page.waitForFunction(() => document.querySelectorAll("[data-event-id]").length === 1);
      await page.locator('[data-event-id="us70006t1x"]').evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" }));
      await settle(page);
    },
    async verify(page) {
      const state = await page.locator('[data-event-id="us70006t1x"]').evaluate((node) => ({ id: node.dataset.eventId, text: node.innerText }));
      ensure(state.text.includes("41 km SE of Zigong, China") && state.text.includes("2020-01-01T03:01:58.092Z")
        && state.text.includes("magnitude_type=mb"), "Almanac event mismatch", state);
      return state;
    },
  },
  {
    id: "almanac-facilities", file: "15-almanac-facilities.jpg", path: "/#page=resources",
    description: "Almanac 资源与设施目录中的上海浦东机场及 CAAC 2024 实际吞吐指标。",
    requiredText: ["上海/浦东", "76,787,039", "3,778,331.004", "528,074"],
    async prepare(page) {
      await page.waitForSelector('[data-infrastructure-catalog][data-status="ready"]', { timeout: 60000 });
      await page.locator(".infrastructure-airport-controls").evaluate((element) => element.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" }));
      await settle(page);
    },
    async verify(page) {
      const state = await page.locator('[data-infrastructure-airport="ourairports-27223"]').evaluate((node) => ({ id: node.dataset.infrastructureAirport, text: node.innerText }));
      ensure(state.text.includes("上海/浦东") && state.text.includes("76,787,039") && state.text.includes("3,778,331.004")
        && state.text.includes("528,074"), "Almanac airport record mismatch", state);
      return state;
    },
  },
  {
    id: "china-report-advisor", file: "16-china-report-advisor.jpg", path: "/",
    description: "全国 GDP 报告、真实排行榜与相关 Economy Advisor 入口；先实际打开 Advisor 再返回报告定帧。",
    requiredText: ["GDP · 2024(R)", "¥133.76 万亿", "百万 CNY", "排行榜", "来源："],
    async prepare(page) {
      await page.locator('[data-report="gold"]').click();
      await page.waitForFunction(() => window.__app.reports.isOpen && window.__app.reports.key === "gold");
      const report = await page.locator("#yield-report").innerText();
      await page.locator('[data-advisor="economy"]').click();
      await page.waitForFunction(() => window.__app.mode === "advisor" && window.__app.advisors.current === "economy"
        && document.querySelector(".adv-main")?.innerText.includes("经济 · NBS"));
      const advisorText = await page.locator(".adv-main").innerText();
      await page.evaluate(() => window.__app.setMode(null));
      await settle(page);
      await page.locator('[data-report="gold"]').click();
      await page.waitForFunction(() => window.__app.reports.isOpen && window.__app.reports.key === "gold");
      await page.locator("#yield-report").evaluate((node) => { node.scrollTop = 0; });
      return { advisorExcerpt: advisorText.slice(0, 800), reportBefore: report };
    },
    async verify(page, local) {
      const state = await page.locator("#yield-report").evaluate((node) => ({
        visible: !node.hidden,
        title: node.querySelector("h2")?.textContent,
        total: node.querySelector(".yr-total > b")?.textContent,
        advisors: [...node.querySelectorAll("[data-advisor]")].map((row) => row.dataset.advisor),
        lenses: [...node.querySelectorAll("[data-lens]")].map((row) => row.dataset.lens),
        text: node.innerText,
      }));
      ensure(state.visible && state.title === "GDP · 2024(r)" && state.total === "¥133.76 万亿"
        && json(state.advisors) === json(["economy"]) && json(state.lenses) === json(["gdp"])
        && local.advisorExcerpt.includes("经济 · NBS") && state.text.includes("134,031,280 百万 CNY"),
      "China report/Advisor mismatch", { local: { advisorExcerpt: local.advisorExcerpt }, state });
      return { advisorExcerpt: local.advisorExcerpt, ...state };
    },
  },
  {
    id: "share-download", file: "17-share-download.jpg", path: cityUrl(NANJING, "landcover", "&at=4094,2633,2"),
    description: "南京 City View 的真实分享对话框与 1600×900 PNG 下载完成状态。",
    requiredText: ["分享当前视图", "复制链接", "下载图片", "1600×900 PNG", "已保存"],
    async prepare(page) {
      await readyCity(page, NANJING, "landcover");
      await page.locator("#btn-share").click();
      const pending = page.waitForEvent("download");
      await page.locator('[data-act="image"]').click();
      const download = await pending;
      const image = await readDownload(download);
      ensure(image.bytes.length > 10000 && image.bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        && image.bytes.readUInt32BE(16) === 1600 && image.bytes.readUInt32BE(20) === 900
        && image.filename === "chinaciv-geography-nanjing.png", "share PNG download mismatch",
      { filename: image.filename, bytes: image.bytes.length });
      await page.waitForFunction(() => document.querySelector(".sp-status").textContent.includes("已保存"));
      return { download: { filename: image.filename, bytes: image.bytes.length, sha256: image.sha256, width: 1600, height: 900 } };
    },
    async verify(page, local) {
      const state = await page.locator("#share-pop").evaluate((node) => ({
        open: !node.hidden,
        expanded: document.getElementById("btn-share").getAttribute("aria-expanded"),
        status: node.querySelector(".sp-status").textContent,
        url: location.href,
      }));
      ensure(state.open && state.expanded === "true" && state.status.includes("已保存")
        && local.download.width === 1600 && local.download.height === 900, "share/download final state mismatch", { ...local, ...state });
      return { ...local, ...state };
    },
  },
  {
    id: "mobile-navigation", file: "18-mobile-navigation.jpg", path: "/", viewport: { width: 390, height: 844 }, mobile: true,
    description: "390×844 触控搜索并选择真实南京市 320100 地级几何，展示移动导航、详情与地图。",
    requiredText: ["南京市", "320100", "地级", "425"],
    async prepare(page) {
      await page.locator("#search-input").fill("南京市");
      await page.waitForFunction(() => window.__app.search.adminState !== "loading" && document.querySelector('[data-entity-key="admin:320100"]'));
      await page.locator('[data-entity-key="admin:320100"]').tap();
      await page.waitForFunction(() => window.__app.state.selectedAdminArea?.adcode === "320100");
      await settle(page);
    },
    async verify(page) {
      const state = await page.evaluate(() => ({
        width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
        admin: window.__app.state.selectedAdminArea?.adcode,
        level: window.__app.state.selectedAdminArea?.level,
        vertices: window.__app.state.selectedAdminArea?.source_vertex_count,
        panel: document.getElementById("city-panel").innerText,
        mapAdmin: document.getElementById("map").dataset.adminSelection,
      }));
      ensure(state.width === 390 && state.height === 844 && state.scrollWidth <= 390 && state.admin === "320100"
        && state.level === "prefecture" && state.vertices === 425 && state.mapAdmin === "320100"
        && state.panel.includes("南京市"), "mobile navigation/admin state mismatch", state);
      return state;
    },
  },
  {
    id: "art-gallery", file: "19-art-gallery.jpg", path: "/dev/art.html", gallery: true,
    description: "真实艺术画廊 Banners 区，使用未修改的中国生产城市记录并明确标识真实/null 语义。",
    requiredText: ["Banners", "真实中国生产记录", "ne-1159151595", "北京", "增长为 null（真实记录）"],
    captureSelector: "#banners", isolateCapture: true, uiSelectors: ["#banners"], canvasSelectors: ["#banners canvas"],
    async prepare(page) {
      await readyGallery(page);
      await page.evaluate(() => scrollTo(0, 0));
    },
    async verify(page) {
      const state = await page.locator("#banners").evaluate((node) => ({
        status: node.dataset.status, synthetic: node.dataset.synthetic, realCityIds: node.dataset.realCityIds,
        text: node.innerText, canvases: node.querySelectorAll("canvas").length,
      }));
      ensure(state.status === "complete" && state.synthetic === "false" && state.realCityIds.includes("ne-1159151595")
        && state.text.includes("真实中国生产记录") && state.text.includes("增长为 null（真实记录）") && state.canvases > 0,
      "art gallery banners mismatch", state);
      return state;
    },
  },
  {
    id: "performance-diagnostics", file: "20-performance-diagnostics.jpg", path: "/dev/art.html", gallery: true, dynamic: true,
    description: "真实画廊首屏性能诊断：实测绘制耗时、DPR、terrain sprite 数量/像素内存和绘画耗时。",
    requiredText: ["Rendered", "实际 DPR 1", "terrain sprites", "MB", "Reload art", "合成样例"],
    uiSelectors: ["header", "#status", "#terrain"], canvasSelectors: ["#terrain canvas"],
    async prepare(page) {
      await readyGallery(page);
      await page.evaluate(() => scrollTo(0, 0));
      await page.mouse.move(0, 0);
    },
    async verify(page) {
      const state = await page.evaluate(() => ({
        status: document.getElementById("status").textContent,
        dpr: devicePixelRatio,
        sections: document.querySelectorAll("main section").length,
        animations: document.getAnimations().length,
        errors: [...document.querySelectorAll(".err")].map((node) => node.textContent),
      }));
      ensure(state.dpr === 1 && state.sections === 9 && state.animations === 0 && state.errors.length === 0
        && /Rendered · 9 区绘制完成 · \d+ ms · 实际 DPR 1 · terrain sprites: \d+ \([\d.]+ MB, \d+ ms painting\)/.test(state.status),
      "real gallery performance diagnostics mismatch", state);
      return state;
    },
  },
];

async function freePort() {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const port = socket.address().port;
      socket.close(() => resolve(port));
    });
  });
}
export async function startLocalServer() {
  const port = await freePort();
  const output = [];
  const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], {
    cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => output.push(String(chunk)));
  server.stderr.on("data", (chunk) => output.push(String(chunk)));
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      const response = await fetch(base);
      if (response.ok) { ready = true; break; }
    } catch {}
    await sleep(100);
  }
  if (!ready) {
    server.kill("SIGTERM");
    throw new Error(`local HTTP server did not start: ${output.join("")}`);
  }
  return { server, base, output };
}
export async function stopLocalServer(server) {
  if (!server || server.exitCode != null || server.signalCode != null) return;
  server.kill("SIGTERM");
  await Promise.race([new Promise((resolve) => server.once("exit", resolve)), sleep(2000)]);
  if (server.exitCode == null && server.signalCode == null) server.kill("SIGKILL");
}
export function watchPage(page, label) {
  const result = { label, consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], requests: 0 };
  page.on("console", (message) => { if (message.type() === "error") result.consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => result.pageErrors.push(String(error)));
  page.on("response", (response) => {
    if (response.status() >= 400) result.failedRequests.push({ status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => result.failedRequests.push({ error: request.failure()?.errorText || "failed", url: request.url() }));
  page.on("request", (request) => {
    result.requests++;
    const url = request.url();
    if (!url.startsWith("http://127.0.0.1:") && !url.startsWith("blob:") && !url.startsWith("data:")) result.externalRequests.push(url);
  });
  return result;
}
export async function newScenarioPage(browser, scenario) {
  const viewport = scenario.viewport || { width: 1440, height: 900 };
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 1, reducedMotion: "reduce", acceptDownloads: true,
    isMobile: Boolean(scenario.mobile), hasTouch: Boolean(scenario.mobile),
  });
  const page = await context.newPage();
  const watch = watchPage(page, scenario.id);
  return { context, page, watch };
}
export async function prepareScenario(page, scenario, base) {
  const target = new URL(scenario.path, base).href;
  if (scenario.gallery) {
    await page.goto(target, { waitUntil: "networkidle", timeout: 60000 });
    await readyGallery(page);
  } else {
    await page.goto(target, { waitUntil: "networkidle", timeout: 60000 });
    await readyApp(page);
  }
  if (scenario.id.startsWith("city-") || scenario.id === "worldcover-valid" || scenario.id === "share-download") {
    const id = scenario.id.includes("null") ? SHANGHAI : NANJING;
    const section = scenario.id.includes("resources") ? "resources" : scenario.id.includes("compare") ? "compare"
      : scenario.id.includes("citizens") ? "citizens" : "landcover";
    await readyCity(page, id, section);
  }
  const local = await scenario.prepare?.(page) || {};
  const evidence = await scenario.verify?.(page, local) || {};
  await settle(page);
  return { local, evidence };
}
async function clipFor(page, scenario) {
  return page.evaluate((selector) => {
    if (!selector) {
      scrollTo(0, 0);
      return { x: 0, y: 0, width: innerWidth, height: innerHeight };
    }
    scrollTo(0, 0);
    const element = document.querySelector(selector);
    if (!element) throw new Error(`capture selector missing: ${selector}`);
    const rect = element.getBoundingClientRect();
    return {
      x: Math.max(0, Math.floor(rect.left + scrollX)), y: Math.max(0, Math.floor(rect.top + scrollY)),
      width: Math.ceil(rect.width), height: Math.ceil(rect.height),
    };
  }, scenario.captureSelector || null);
}
async function rawSnapshot(page, scenario, evidence) {
  const clip = await clipFor(page, scenario);
  const selectors = scenario.gallery ? (scenario.canvasSelectors || []) : ["#map", "#minimap", ...(scenario.canvasSelectors || [])];
  const raw = await page.evaluate(({ scenario, clip, selectors }) => {
    const app = window.__app;
    const roots = (scenario.uiSelectors || ["body"]).map((selector) => document.querySelector(selector)).filter(Boolean);
    const textOf = (element) => {
      if (element.matches("input,textarea")) return element.value;
      if (element.matches("select")) return [...element.selectedOptions].map((option) => option.textContent).join(" ");
      return element.innerText || element.textContent || "";
    };
    const visibleElement = (element, rect) => {
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) !== 0;
    };
    const keyText = scenario.requiredText.map((text) => {
      const candidates = [];
      for (const element of document.querySelectorAll("body *")) {
        if (element.matches("script,style,noscript") || !textOf(element).includes(text)) continue;
        const rect = element.getBoundingClientRect();
        if (!visibleElement(element, rect)) continue;
        const documentRect = { left: rect.left + scrollX, top: rect.top + scrollY, right: rect.right + scrollX, bottom: rect.bottom + scrollY };
        if (documentRect.right <= clip.x || documentRect.left >= clip.x + clip.width || documentRect.bottom <= clip.y || documentRect.top >= clip.y + clip.height) continue;
        candidates.push({ element, documentRect, area: documentRect.right * documentRect.bottom - documentRect.left * documentRect.top });
      }
      candidates.sort((a, b) => (a.element.children.length - b.element.children.length) || (a.area - b.area));
      const chosen = candidates[0];
      return { text, found: Boolean(chosen), bounds: chosen ? {
        x: Math.max(0, Math.floor(chosen.documentRect.left - clip.x)), y: Math.max(0, Math.floor(chosen.documentRect.top - clip.y)),
        width: Math.min(clip.width, Math.ceil(chosen.documentRect.right - clip.x)), height: Math.min(clip.height, Math.ceil(chosen.documentRect.bottom - clip.y)),
      } : null };
    });
    const canvases = selectors.flatMap((selector) => [...document.querySelectorAll(selector)].map((canvas, index) => ({
      name: selector === "#map" ? "map" : selector === "#minimap" ? "minimap" : `${selector}[${index}]`,
      png: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height,
      rect: (() => { const r = canvas.getBoundingClientRect(); return { x: r.left + scrollX - clip.x, y: r.top + scrollY - clip.y, width: r.width, height: r.height }; })(),
    })));
    const controls = [...document.querySelectorAll("input,select,button[aria-pressed],button[aria-selected],button[aria-checked]")].filter((element) => {
      const r = element.getBoundingClientRect(); return visibleElement(element, r);
    }).slice(0, 500).map((element) => ({
      id: element.id || null, data: { ...element.dataset }, type: element.type || element.tagName,
      value: element.matches("input,select") ? element.value : null,
      pressed: element.getAttribute("aria-pressed"), selected: element.getAttribute("aria-selected"), checked: element.getAttribute("aria-checked"),
    }));
    return {
      url: location.href, urlHash: location.hash,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, clip,
      camera: app ? { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, moving: app.cam.moving } : null,
      selection: app ? {
        city: app.state.selectedCity?.id || null,
        state: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips || null,
        admin: app.state.selectedAdminArea?.adcode || null,
      } : null,
      mode: app?.mode || null,
      lens: app?.state.lens?.id || null,
      band: app?.state.band?.map(String) || null,
      citySection: app?.cityView?.activeSection || null,
      pediaPage: app?.pedia?.page || null,
      report: app?.reports?.isOpen ? app.reports.key : null,
      advisor: app?.advisors?.current || null,
      visibleText: roots.map(textOf).join("\n"),
      controls, keyText, canvases,
    };
  }, { scenario: { uiSelectors: scenario.uiSelectors, requiredText: scenario.requiredText, captureSelector: scenario.captureSelector }, clip, selectors });
  const canvasHashes = {};
  for (const canvas of raw.canvases) {
    canvasHashes[canvas.name] = { sha256: sha(canvas.png), width: canvas.width, height: canvas.height, rect: canvas.rect };
    delete canvas.png;
  }
  delete raw.canvases;
  raw.sceneEvidence = evidence;
  raw.canvasHashes = canvasHashes;
  raw.uiHash = sha(json(semanticSnapshot(raw)));
  return raw;
}
export async function captureScenarioFrame(page, scenario, evidence) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input,textarea{caret-color:transparent!important}" });
  if (scenario.isolateCapture && scenario.captureSelector) {
    await page.addStyleTag({ content: `header{display:none!important} main>section:not(${scenario.captureSelector}){display:none!important}` });
  }
  if (await page.locator("#toast").count()) await page.waitForFunction(() => document.getElementById("toast").hidden, null, { timeout: 10000 }).catch(() => {});
  await settle(page);
  let previous = null;
  let stable = 0;
  let before = null;
  for (let i = 0; i < 45 && stable < 4; i++) {
    before = await rawSnapshot(page, scenario, evidence);
    const comparable = json(before);
    stable = comparable === previous ? stable + 1 : 0;
    previous = comparable;
    if (stable < 4) await page.waitForTimeout(100);
  }
  ensure(stable >= 4, `${scenario.id} did not reach a stable final state`);
  ensure(before.keyText.every((row) => row.found), `${scenario.id} required text is not visibly inside capture`, before.keyText);
  const options = { type: "jpeg", quality: 90, animations: "disabled", fullPage: Boolean(scenario.captureSelector) };
  if (scenario.captureSelector) options.clip = before.clip;
  const first = await page.screenshot(options);
  const after = await rawSnapshot(page, scenario, evidence);
  const second = await page.screenshot(options);
  ensure(first.equals(second), `${scenario.id} double JPEG capture differs`, { first: sha(first), second: sha(second) });
  ensure(json(semanticSnapshot(before)) === json(semanticSnapshot(after)), `${scenario.id} UI/canvas state changed between captures`, {
    byteIdentical: first.equals(second), firstSha256: sha(first), secondSha256: sha(second), changes: changedState(before, after),
  });
  ensure(first[0] === 0xff && first[1] === 0xd8 && first.at(-2) === 0xff && first.at(-1) === 0xd9 && first.length > 5000,
    `${scenario.id} invalid quality-90 JPEG bytes`, { bytes: first.length });
  return { body: first, state: after, secondSha256: sha(second) };
}
async function productionHashes() {
  const directory = path.join(ROOT, "web", "data"), result = {};
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".json")).sort()) {
    result[`web/data/${name}`] = sha(await readFile(path.join(directory, name)));
  }
  return result;
}
async function browserProcessId(browser) {
  const session = await browser.newBrowserCDPSession();
  try {
    const info = await session.send("SystemInfo.getProcessInfo");
    return info.processInfo.find((row) => row.type === "browser")?.id || null;
  } finally {
    await session.detach();
  }
}
async function assertFreshOutput(directory) {
  await mkdir(directory, { recursive: true });
  const entries = await readdir(directory);
  const conflicts = entries.filter((name) => name === "manifest.json" || name.endsWith(".jpg"));
  ensure(conflicts.length === 0, "capture output must not contain an old manifest or JPEG", conflicts);
}
async function runCapture() {
  const out = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "final-showcase", "screens"));
  const actualHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  ensure(actualHead === SOURCE_HEAD, "capture must start at the fixed product HEAD", { actualHead, expected: SOURCE_HEAD });
  await assertFreshOutput(out);
  const productionBefore = await productionHashes();
  const captures = new Map(), manifestRows = [], checks = [], serverEvidence = await startLocalServer();
  let browser = null, failure = null, chromiumProcessId = null;
  try {
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    chromiumProcessId = await browserProcessId(browser);
    ensure(browser.version().startsWith("149."), "installed Chromium 149 is required", browser.version());
    for (const scenario of SCENARIOS) {
      const { context, page, watch } = await newScenarioPage(browser, scenario);
      try {
        const { evidence } = await prepareScenario(page, scenario, serverEvidence.base);
        const frame = await captureScenarioFrame(page, scenario, evidence);
        const afterEvidence = await scenario.verify?.(page, frame.state.sceneEvidence) || frame.state.sceneEvidence;
        if (!scenario.dynamic) ensure(json(afterEvidence) === json(frame.state.sceneEvidence), `${scenario.id} evidence changed after capture`);
        ensure(watch.consoleErrors.length === 0 && watch.pageErrors.length === 0 && watch.failedRequests.length === 0 && watch.externalRequests.length === 0,
          `${scenario.id} has console/request failures`, watch);
        const state = frame.state;
        const row = {
          id: scenario.id, file: scenario.file, description: scenario.description, sourceHead: SOURCE_HEAD,
          url: state.url, urlHash: state.urlHash, urlSha256: sha(state.url),
          visibleKeyText: state.keyText,
          viewport: state.viewport, dimensions: { width: Math.round(state.clip.width * state.viewport.dpr), height: Math.round(state.clip.height * state.viewport.dpr) },
          clip: state.clip, captureLayout: scenario.isolateCapture ? "Requested section unchanged; sticky header and unrelated gallery sections hidden for bounded capture" : "Final viewport", bytes: frame.body.length, quality: 90, sha256: sha(frame.body),
          uiHash: state.uiHash, mapHash: state.canvasHashes.map?.sha256 || null, minimapHash: state.canvasHashes.minimap?.sha256 || null,
          canvasHashes: state.canvasHashes,
          camera: state.camera, selection: state.selection, mode: state.mode, lens: state.lens, band: state.band,
          citySection: state.citySection, pediaPage: state.pediaPage, report: state.report, advisor: state.advisor,
          sceneEvidence: state.sceneEvidence,
          console: { errors: watch.consoleErrors, pageErrors: watch.pageErrors },
          requests: { count: watch.requests, failed: watch.failedRequests, unexpectedExternal: watch.externalRequests },
          doubleCapture: { firstSha256: sha(frame.body), secondSha256: frame.secondSha256, byteIdentical: true },
        };
        captures.set(scenario.file, frame.body);
        manifestRows.push(row);
        checks.push({ id: scenario.id, pass: true, uiHash: row.uiHash, sha256: row.sha256 });
        console.log(`PASS ${scenario.id} ${row.bytes} bytes ${row.sha256}`);
      } finally {
        await context.close();
      }
    }
    ensure(captures.size === 20 && new Set(manifestRows.map((row) => row.uiHash)).size === 20
      && new Set(manifestRows.map((row) => row.sha256)).size === 20, "20 distinct final scenes are required");
    const productionAfter = await productionHashes();
    ensure(json(productionAfter) === json(productionBefore), "production JSON changed during capture");
    for (const row of manifestRows) await writeFile(path.join(out, row.file), captures.get(row.file), { flag: "wx" });
    const manifest = {
      schema: "chinaciv-final-showcase-v1", sourceHead: SOURCE_HEAD, generatedAt: new Date().toISOString(),
      browser: browser.version(), captureProcessId: process.pid, chromiumProcessId, quality: 90, count: 20,
      outputDirectory: out, productionJsonSha256: productionAfter,
      jpegWrittenOnlyAfterAllAssertionsPassed: true, scenes: manifestRows,
    };
    await writeFile(path.join(out, "manifest.json"), json(manifest) + "\n", { flag: "wx" });
    await writeFile(path.join(out, "capture-report.json"), json({
      pass: true, sourceHead: SOURCE_HEAD, processId: process.pid, browser: browser.version(), assertions: checks.length,
      passed: checks.length, failed: 0, checks, productionUnchanged: true, serverLog: serverEvidence.output,
      command: "CHINACIV_OUT=<isolated-output> node tests/final_showcase_capture.mjs",
    }) + "\n");
    console.log(`Final showcase capture: 20/20 PASS; ${manifestRows.reduce((sum, row) => sum + row.bytes, 0)} JPEG bytes`);
  } catch (error) {
    failure = String(error?.stack || error);
    console.error(failure);
    await writeFile(path.join(out, `capture-failure-${process.pid}.json`), json({ pass: false, sourceHead: SOURCE_HEAD,
      processId: process.pid, failure, checks, completedJpegsWritten: captures.size === 20 && !failure }) + "\n");
    process.exitCode = 1;
  } finally {
    await browser?.close();
    await stopLocalServer(serverEvidence.server);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await runCapture();

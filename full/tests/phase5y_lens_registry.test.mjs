import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  formatLensTick, formatLensValue, lensDescription, lensSourceDetails, lensValueAt,
  normaliseRecentLenses, parseRecentLenses, rememberRecentLens,
} from "../web/js/ui/lenses.js";
import { hasIcon } from "../web/js/icons.js";
import { lensScale, lensValuePosition } from "../web/js/world.js";
import { scanVisibleText } from "./promo_visible_text_rules.mjs";

const readJSON = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const lensFile = readJSON("lenses");
const sources = readJSON("sources");
const world = readJSON("world");
const sourceById = new Map(sources.map((source) => [source.id, source]));
const NO_DATA = "暂无数据";

test("production registry has exactly 20 referenced lenses in 10 unique groups", () => {
  assert.equal(lensFile.lenses.length, 20);
  assert.equal(lensFile.groups.length, 10);
  assert.equal(new Set(lensFile.lenses.map((lens) => lens.id)).size, 20);
  assert.equal(new Set(lensFile.groups.map((group) => group.id)).size, 10);
  assert.equal(new Set(sources.map((source) => source.id)).size, sources.length);
  const groups = new Set(lensFile.groups.map((group) => group.id));
  for (const lens of lensFile.lenses) {
    assert.ok(groups.has(lens.group), `${lens.id}: group`);
    assert.ok(sourceById.has(lens.source), `${lens.id}: source`);
    assert.ok(lens.name && lens.description && lens.unit, `${lens.id}: labels`);
    assert.ok(hasIcon(lens.icon) || (typeof lens.emoji === "string" && lens.emoji), `${lens.id}: icon or declared emoji fallback`);
    assert.ok(typeof lens.emoji === "string" && lens.emoji, `${lens.id}: emoji fallback`);
  }
});

test("all twenty public legend descriptions retain metric meaning without internal copy", () => {
  const byId = new Map(lensFile.lenses.map((lens) => [lens.id, lens]));
  assert.equal(new Set(lensFile.lenses.map((lens) => lensDescription(lens))).size, 20);
  for (const lens of lensFile.lenses) {
    const copy = lensDescription(lens);
    assert.ok(copy && copy !== lens.unit, `${lens.id}: meaningful public description`);
    assert.deepEqual(scanVisibleText(copy), [], `${lens.id}: ${copy}`);
  }
  assert.match(lensDescription(byId.get("gdp")), /2024.*百万 CNY.*颜色不表示增长率/);
  assert.match(lensDescription(byId.get("population")), /2020.*2024.*人均值/);
  assert.match(lensDescription(byId.get("city_population")), /Natural Earth.*不是全省人口/);
  assert.match(lensDescription(byId.get("nbs_gdp_2024")), /年鉴2025.*2024.*Wikipedia/);
  assert.match(lensDescription(byId.get("landcover_tree_share")), /ESA WorldCover 2021.*21 个省级地区/);
  assert.match(lensDescription(byId.get("earthquakes")), /USGS 2020–2024.*M≥4\.5/);
  assert.equal(lensDescription({ id: "future", description: "自定义来源说明", unit: "单位" }), "自定义来源说明");
});

test("all production value arrays, scales, domains, ramps, higher_is and categories are legal", () => {
  const cells = world.grid.cols * world.grid.rows;
  assert.equal(cells, world.owner.length);
  for (const lens of lensFile.lenses) {
    assert.equal(lens.values.length, cells, `${lens.id}: grid length`);
    assert.ok(lens.values.every((value) => value === null || Number.isFinite(value)), `${lens.id}: finite-or-null values`);
    assert.ok(["linear", "log"].includes(lens.scale), `${lens.id}: scale`);
    assert.ok(Array.isArray(lens.domain) && lens.domain.length === 2 && lens.domain.every(Number.isFinite) && lens.domain[0] < lens.domain[1], `${lens.id}: domain`);
    if (lens.scale === "log") assert.ok(lens.domain[0] > 0, `${lens.id}: positive log domain`);
    assert.ok(Array.isArray(lens.ramp) && lens.ramp.length >= 2 && lens.ramp.every((color) => /^#[0-9a-f]{6}$/i.test(color)), `${lens.id}: ramp`);
    assert.ok(["good", "bad", "neutral"].includes(lens.higher_is), `${lens.id}: higher_is`);
    assert.ok(["int", "usd", "pct", "float", "minutes", "years", "category", "million_cny"].includes(lens.format), `${lens.id}: format`);
    if (lens.format === "category") {
      assert.equal(lens.scale, "linear");
      assert.deepEqual(lens.domain, [0, lens.categories.length - 1]);
      assert.equal(lens.ramp.length, lens.categories.length);
      assert.equal(new Set(lens.categories.map((category) => category.name)).size, lens.categories.length);
      assert.ok(lens.values.every((value) => value === null || (Number.isInteger(value) && value >= 0 && value < lens.categories.length)));
    }
  }
});

test("land, water and coverage scopes preserve real null, zero and sign semantics", () => {
  for (const lens of lensFile.lenses) {
    if (lens.scope === "land") {
      assert.ok(lens.values.every((value, cell) => world.owner[cell] >= 0 || value === null), `${lens.id}: water null`);
    } else if (lens.scope === "water") {
      assert.ok(lens.values.every((value, cell) => world.owner[cell] < 0 || value === null), `${lens.id}: land null`);
      assert.ok(lens.values.every((value) => value === null || value <= 0), `${lens.id}: nonpositive depth`);
    } else assert.equal(lens.scope, "coverage", `${lens.id}: declared scope`);
  }
  const earthquakes = lensFile.lenses.find((lens) => lens.id === "earthquakes");
  assert.ok(earthquakes.values.some((value) => value === 0));
  assert.ok(earthquakes.values.some((value, cell) => value === null && world.owner[cell] < 0));
});

test("every supported format distinguishes null, NaN and infinities from zero", () => {
  const fixtures = [
    { format: "int", unit: "人" }, { format: "usd" }, { format: "pct" }, { format: "float", unit: "index" },
    { format: "minutes" }, { format: "years" }, { format: "million_cny" },
    { format: "category", categories: [{ name: "zero" }, { name: "one" }] },
  ];
  for (const lens of fixtures) {
    for (const value of [null, undefined, NaN, Infinity, -Infinity]) assert.equal(formatLensValue(lens, value), NO_DATA, `${lens.format}: ${value}`);
    assert.ok(!/未覆盖|no data/.test(formatLensValue(lens, 0)), `${lens.format}: real zero`);
  }
});

test("numeric format boundaries preserve units, signs and existing compact presentation", () => {
  assert.equal(formatLensValue({ format: "int", unit: "人" }, 12345), "12.3K 人");
  assert.equal(formatLensValue({ format: "int", unit: "people / km²" }, 0.34), "0.3 /km²");
  assert.equal(formatLensValue({ format: "usd" }, -12345), "$-12.3K");
  assert.equal(formatLensValue({ format: "pct" }, 0.1234), "12%");
  assert.equal(formatLensValue({ format: "float", unit: "人/千人" }, 8.07), "8.1 人/千人");
  assert.equal(formatLensValue({ format: "minutes" }, 12.5), "13 min");
  assert.equal(formatLensValue({ format: "years" }, 42.25), "42.3 yrs");
  assert.equal(formatLensValue({ format: "million_cny" }, 14148890), "14,148,890 百万 CNY");
  assert.equal(formatLensValue({ format: "category", categories: [{ name: "平缓" }] }, 0), "平缓");
});

test("small nonzero values never collapse to a signed or unsigned zero in any numeric format", () => {
  const fixtures = [
    [{ format: "int", unit: "人" }, 0.01], [{ format: "usd" }, 0.01], [{ format: "pct" }, 0.000001],
    [{ format: "float", unit: "index" }, 0.01], [{ format: "minutes" }, 0.4], [{ format: "years" }, 0.01],
    [{ format: "million_cny" }, 0.00001],
  ];
  for (const [lens, value] of fixtures) {
    for (const signed of [value, -value]) {
      const formatted = formatLensValue(lens, signed);
      const number = formatted.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i);
      assert.ok(number && Number(number[0]) !== 0, `${lens.format}: ${signed} → ${formatted}`);
      assert.ok(!/NaN|Infinity|未覆盖/.test(formatted));
    }
  }
  assert.equal(formatLensValue({ format: "pct" }, -0.2), "-20%");
  assert.equal(formatLensValue({ format: "float", unit: "index" }, -100), "-100 index");
});

test("categorical formatting rejects fractional, negative and out-of-range indices instead of rounding", () => {
  const lens = { format: "category", scale: "linear", domain: [0, 1], categories: [{ name: "zero" }, { name: "one" }] };
  assert.equal(formatLensValue(lens, 0), "zero");
  assert.equal(formatLensValue(lens, 1), "one");
  for (const value of [-1, -0.5, 0.5, 1.5, 2]) assert.equal(formatLensValue(lens, value), NO_DATA);
  assert.equal(lensValuePosition(lens, 0.5), null);
});

test("linear/log inverse transforms and five-tick open ends agree with map scaling", () => {
  for (const lens of lensFile.lenses) {
    const scale = lensScale(lens);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const value = lensValueAt(lens, t);
      assert.ok(Math.abs(scale(value) - t) < 1e-10, `${lens.id}: ${t}`);
    }
  }
  assert.equal(formatLensTick({ format: "float", scale: "linear", domain: [0, 100] }, 0, 0), "0");
  assert.equal(formatLensTick({ format: "float", scale: "log", domain: [1, 100] }, 0.5), "10");
  assert.equal(formatLensTick({ format: "pct", scale: "linear", domain: [0, 1] }, 0, 0), "0%");
  assert.equal(formatLensTick({ format: "pct", scale: "linear", domain: [0, 1] }, 1, 4), "≥ 100%");
  assert.match(formatLensTick(lensFile.lenses.find((lens) => lens.id === "gdp"), 1, 4), /^≥ /);
});

test("source vintage and metric reference period remain separate for GDP, population, NBS and Natural Earth", () => {
  const byId = new Map(lensFile.lenses.map((lens) => [lens.id, lens]));
  assert.match(byId.get("gdp").name, /2024/);
  assert.match(sourceById.get(byId.get("gdp").source).vintage, /2024\(r\)/);
  assert.match(byId.get("population").name, /2020/);
  assert.match(sourceById.get(byId.get("population").source).vintage, /2020/);
  assert.match(byId.get("population").description, /不与 2024 GDP 混合计算人均值/);
  for (const id of ["nbs_gdp_2024", "disposable_income_2024", "rd_expenditure_2024"]) {
    assert.match(`${byId.get(id).name} ${byId.get(id).description}`, /2024|参考期/);
    assert.match(sourceById.get(byId.get(id).source).vintage, /年鉴2025/);
    assert.match(sourceById.get(byId.get(id).source).vintage, /参考期 2024/);
  }
  assert.match(sourceById.get(byId.get("city_population").source).vintage, /多版本混合/);
  assert.deepEqual(lensSourceDetails(byId.get("nbs_gdp_2024"), sources), {
    name: "国家统计局《中国统计年鉴2025》核验表", vintage: "中国统计年鉴2025；本阶段字段参考期 2024 年",
  });
  assert.deepEqual(lensSourceDetails({ source: "missing" }, sources, "registry fallback"), { name: "missing", vintage: "registry fallback" });
});

test("stored recents survive malformed input as deterministic defaults without duplicates or unknown IDs", () => {
  const valid = lensFile.lenses.map((lens) => lens.id);
  const defaults = ["gdp", "population", "city_population"];
  for (const raw of ["{broken", "null", "{}", "42", undefined]) assert.deepEqual(parseRecentLenses(raw, valid), defaults);
  assert.deepEqual(parseRecentLenses("[]", valid), defaults);
  assert.deepEqual(parseRecentLenses(JSON.stringify(["gdp", "gdp", "unknown", "population", "city_population", "elevation"]), valid), defaults);
  assert.deepEqual(parseRecentLenses(JSON.stringify(["elevation", "relief", "gdp", "population"]), valid), ["elevation", "relief", "gdp"]);
  assert.deepEqual(parseRecentLenses(JSON.stringify([null, 42, "gdp", {}, "gdp", "relief"]), valid), ["gdp", "relief", "population"]);
});

test("recent normalisation and most-recent promotion are stable, bounded and non-mutating", () => {
  const valid = new Set(lensFile.lenses.map((lens) => lens.id));
  const original = ["gdp", "population", "city_population"];
  const snapshot = [...original];
  assert.deepEqual(rememberRecentLens(original, "population", valid), ["population", "gdp", "city_population"]);
  assert.deepEqual(rememberRecentLens(original, "population", valid), ["population", "gdp", "city_population"]);
  assert.deepEqual(rememberRecentLens(original, "elevation", valid), ["elevation", "gdp", "population"]);
  assert.deepEqual(rememberRecentLens(original, "unknown", valid), original);
  assert.deepEqual(rememberRecentLens(original, null, valid), original);
  assert.deepEqual(original, snapshot);
  const deduped = ["population", "gdp", "city_population"];
  assert.deepEqual(normaliseRecentLenses(["population", "population"], valid), deduped);
  assert.deepEqual(normaliseRecentLenses(["population", "population"], valid), deduped);
});

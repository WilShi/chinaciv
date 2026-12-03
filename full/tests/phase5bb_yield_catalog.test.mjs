import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildReport, statDefs } from "../web/js/ui/chinaReport.js";
import { buildYieldCatalog, renderYieldCatalog } from "../web/js/ui/pediaYieldCatalog.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = { nation: read("nation"), states: read("states"), cities: read("cities"), lenses: read("lenses").lenses, sources: read("sources") };
const clone = (value) => structuredClone(value);
const entry = (key, data = production) => buildYieldCatalog(data).find((row) => row.key === key);
const population = (state) => state?.mainland === true && state.population_year === 2020 && state.population_unit === "people"
  && Number.isFinite(state.population) && state.population >= 0 ? state.population : null;
const gdp = (state) => state?.mainland === true && state.gdp_year === 2024 && state.gdp_unit === "million CNY"
  && Number.isFinite(state.gdp) && state.gdp >= 0 ? state.gdp : null;
const employment = (state, key, field) => state?.mainland === true && state.employment_2024?.year === 2024
  && state.employment_2024.unit === "people" && state.yields?.[key] === state.employment_2024.counts[field]
  && Number.isFinite(state.employment_2024.counts[field]) && state.employment_2024.counts[field] >= 0 ? state.employment_2024.counts[field] : null;
const selectors = { population, gold: gdp, food: (state) => employment(state, "food", "employment_primary"), production: (state) => employment(state, "production", "employment_secondary") };
const independentRows = (states, key) => states.map((state, ref) => ({ state, ref, value: selectors[key](state) })).filter((row) => row.value !== null)
  .sort((a, b) => b.value - a.value || a.ref - b.ref);
const link = (html, selector) => (html.match(/<a\b[^>]*>/g) || []).find((anchor) => anchor.includes(selector))?.match(/href="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&") || null;

test("all statDefs branches become seven production-derived entries with exact units, years, totals and null states", () => {
  const defs = statDefs(production.nation), model = buildYieldCatalog(production);
  assert.deepEqual(model.map((row) => row.key), ["population", "food", "production", "gold", "science", "culture", "unemployment"]);
  assert.equal(model.length, defs.length);
  for (const row of model) {
    assert.deepEqual(row.report, buildReport(row.key, production));
    assert.deepEqual(row.def, defs.find((def) => def.key === row.key));
    assert.ok(row.def.description && row.def.source);
    assert.ok(row.unitLabel && row.year);
  }
  assert.deepEqual(model.map((row) => row.total), [1410326167, 162980000, 212750000, 133760580, null, null, null]);
  assert.deepEqual(model.map((row) => row.year), ["2020 人口普查", "2024 年末", "2024 年末", "2024(r)", "待接入", "待接入", "待接入"]);
  assert.deepEqual(model.map((row) => row.unit), ["people", "workers", "workers", "million_cny", "workers", "workers", "rate"]);
  assert.deepEqual(model.map((row) => row.coverage.covered), [31, 31, 31, 31, 0, 0, 0]);
  assert.deepEqual(model.map((row) => row.coverage.null), [3, 3, 3, 3, 34, 34, 34]);
  for (const key of ["science", "culture", "unemployment"]) {
    assert.equal(entry(key).totalText, "null / 待接入");
    assert.equal(entry(key).independentTotal, null);
    assert.deepEqual(entry(key).rankings, []);
    assert.deepEqual(entry(key).cityRows, []);
    assert.equal(entry(key).breakdown, null);
  }
  assert.equal(entry("unemployment").advisor, null);
});

test("independent production recomputation reconciles all totals, stable refs, exact leaders and city points", () => {
  for (const key of Object.keys(selectors)) {
    const rows = independentRows(production.states, key), actual = entry(key);
    assert.equal(actual.coverage.covered, rows.length);
    assert.equal(actual.independentTotal, rows.reduce((sum, row) => sum + row.value, 0));
    assert.equal(actual.total, actual.independentTotal);
    assert.equal(actual.reconciles, true);
    assert.deepEqual(actual.rankings, rows.slice(0, 5).map((row) => ({ ref: row.ref, adcode: row.state.adcode, name: row.state.name, value: row.value })));
  }
  assert.deepEqual(entry("population").rankings[0], { ref: 18, adcode: "440000", name: "广东省", value: 126012510 });
  assert.deepEqual(entry("gold").rankings.slice(0, 2).map((row) => [row.adcode, row.value]), [["440000", 14148890], ["320000", 13669690]]);
  assert.deepEqual(entry("food").rankings[0], { ref: 22, adcode: "510000", name: "四川省", value: 14730000 });
  assert.deepEqual(entry("production").rankings.slice(0, 2).map((row) => [row.adcode, row.value]), [["440000", 25880000], ["320000", 19450000]]);
  const expectedCities = production.cities.filter((city) => city.metro !== false && city.population_source === "Natural Earth pop_max" && Number.isFinite(city.population))
    .sort((a, b) => b.population - a.population).slice(0, 5);
  assert.deepEqual(entry("population").cityRows.map((row) => [row.ref, row.value]), expectedCities.map((city) => [city.id, city.population]));
  assert.equal(entry("population").cityRows[0].exact, "14,987,000 人");
});

test("NBS national controls and three-industry breakdown keep people, shares and million CNY separate", () => {
  const counts = production.nation.official.employment_2024.counts;
  for (const [key, field] of [["food", "employment_primary"], ["production", "employment_secondary"]]) {
    const actual = entry(key), rows = actual.breakdown.groups[0].rows;
    assert.equal(actual.total, counts[field]);
    assert.equal(actual.coverage.covered, 31);
    assert.equal(actual.independentTotal, counts[field]);
    assert.deepEqual(rows.map((row) => row.value), [162980000, 212750000, 358660000]);
    assert.equal(rows.find((row) => row.strong).value, counts[field]);
    assert.equal(rows.length, 3);
    assert.match(actual.report.context.join("\n"), new RegExp(counts.employment_total.toLocaleString("en-US")));
    assert.match(rows[0].sub, /22\.19%（同年全国就业）/);
  }
  assert.match(entry("gold").report.context.join("\n"), /134,031,280 百万 CNY/);
  assert.doesNotMatch(renderYieldCatalog(production), /2024 GDP\s*÷\s*2020 人口[^<]*=/);
  assert.doesNotMatch(renderYieldCatalog(production), /\bperson-years?\b|location.quotient|LQ\s*=/);
});

test("production renderer exposes exact values, source provenance, scopes and no unsupported null rankings", () => {
  const html = renderYieldCatalog(production, "#page=yields&state=710000");
  for (const key of ["population", "food", "production", "gold", "science", "culture", "unemployment"]) {
    assert.match(html, new RegExp(`data-yield-stat="${key}"`));
  }
  for (const sample of ["1.4B 人", "163M 人", "213M 人", "¥133.76 万亿", "126,012,510 人", "14,148,890 百万 CNY", "14,730,000 人", "25,880,000 人", "358,660,000 人", "14,987,000 人"]) {
    assert.ok(html.includes(sample), sample);
  }
  for (const id of ["wikipedia_population", "nbs_census_2020", "natural_earth_cities", "wikipedia_gdp", "nbs_yearbook_2025"]) {
    const source = production.sources.find((row) => row.id === id);
    assert.ok(html.includes(`data-yield-source="${id}"`) && html.includes(source.homepage) && html.includes(source.title), id);
  }
  assert.match(html, /31 个有 2020 普查值的大陆省级单元/);
  assert.match(html, /80 个 Natural Earth 城市点/);
  assert.match(html, /不计算 2024 GDP ÷ 2020 人口/);
  assert.match(html, /不生成增长排名/);
  assert.match(html, /pop_max 不是官方城市或都市区人口/);
  for (const key of ["science", "culture", "unemployment"]) {
    const section = html.match(new RegExp(`<article[^>]+data-yield-stat="${key}"[\\s\\S]*?</article>`))?.[0];
    assert.ok(section?.includes("null / 待接入"));
    assert.ok(!section?.includes(`data-yield-rank="${key}"`));
    assert.ok(!section?.includes("<ol>"));
  }
});

test("mutating production records and controls changes derived totals and exact output instead of passing by constants", () => {
  const data = clone(production), guangdong = data.states[18];
  guangdong.population += 101; data.nation.nation.population += 101;
  guangdong.gdp += 17; data.nation.nation.gdp += 17; data.nation.nation.yields.gold += 17;
  guangdong.employment_2024.counts.employment_primary += 1000; guangdong.yields.food += 1000;
  data.nation.official.employment_2024.counts.employment_primary += 1000; data.nation.nation.yields.food += 1000;
  guangdong.employment_2024.counts.employment_secondary += 2000; guangdong.yields.production += 2000;
  data.nation.official.employment_2024.counts.employment_secondary += 2000; data.nation.nation.yields.production += 2000;
  assert.equal(entry("population", data).total, 1410326268);
  assert.equal(entry("gold", data).independentTotal, 133760597);
  assert.equal(entry("food", data).independentTotal, 162981000);
  assert.equal(entry("production", data).independentTotal, 212752000);
  const html = renderYieldCatalog(data);
  assert.ok(html.includes("126,012,611 人") && html.includes("14,148,907 百万 CNY"));
  data.states.splice(0, 1);
  const missing = entry("population", data);
  assert.equal(missing.coverage.states, 33);
  assert.equal(missing.coverage.covered, 30);
  assert.equal(missing.independentTotal, 1410326268 - 21893095);
  assert.equal(missing.reconciles, false);
  assert.deepEqual(missing.rankings, []);
  assert.match(renderYieldCatalog(data), /与全国总量不一致；已停止排行榜/);
});

test("real zero is distinct from null and can rank while malformed and uncovered records stay out", () => {
  const data = clone(production);
  const zero = { adcode: "110000", name: "zero", mainland: true, population: 0, population_year: 2020, population_unit: "people",
    gdp: 0, gdp_year: 2024, gdp_unit: "million CNY", yields: { food: 0 }, employment_2024: { year: 2024, unit: "people", counts: { employment_primary: 0 } } };
  const five = clone(zero); five.adcode = "120000"; five.name = "five"; five.population = 5; five.gdp = 5; five.yields.food = 5; five.employment_2024.counts.employment_primary = 5;
  const missing = clone(zero); missing.adcode = "130000"; missing.name = "missing"; missing.population = null; missing.population_year = null; missing.gdp = null; missing.gdp_year = null; missing.yields.food = null; missing.employment_2024.counts.employment_primary = null;
  data.states = [zero, five, missing];
  data.nation.nation.population = 5; data.nation.nation.gdp = 5; data.nation.nation.yields.gold = 5; data.nation.nation.yields.food = 5;
  data.nation.official.employment_2024.counts.employment_primary = 5;
  for (const key of ["population", "gold", "food"]) {
    const actual = entry(key, data);
    assert.equal(actual.total, 5);
    assert.equal(actual.independentTotal, 5);
    assert.equal(actual.coverage.zero, 1);
    assert.equal(actual.coverage.null, 1);
    assert.deepEqual(actual.rankings.map((row) => [row.name, row.value]), [["five", 5], ["zero", 0]]);
  }
  data.nation.nation.unemployment = 0;
  const unemployment = entry("unemployment", data);
  assert.equal(unemployment.total, 0);
  assert.equal(unemployment.totalText, "0.0%");
  assert.deepEqual(unemployment.rankings, []);
});

test("invalid national units, years and employment controls fail closed without false zero or empty boards", () => {
  let data = clone(production); data.nation.yields.find((row) => row.key === "gold").unit = "usd";
  let actual = entry("gold", data);
  assert.equal(actual.total, null); assert.equal(actual.totalText, "null / 待接入"); assert.deepEqual(actual.rankings, []);
  assert.equal(actual.report.lens, null); assert.equal(actual.advisor, null); assert.match(actual.unitLabel, /非法单位/);
  data = clone(production); data.nation.nation.gdp_year = 2023;
  actual = entry("gold", data); assert.equal(actual.total, null); assert.deepEqual(actual.rankings, []); assert.match(actual.year, /非法/);
  data = clone(production); data.nation.nation.population_year = 2019;
  actual = entry("population", data); assert.equal(actual.total, null); assert.deepEqual(actual.rankings, []); assert.match(actual.year, /非法/);
  data = clone(production); data.nation.official.employment_2024.unit = "thousand people";
  actual = entry("food", data); assert.equal(actual.total, null); assert.deepEqual(actual.rankings, []); assert.equal(actual.breakdown, null); assert.match(actual.year, /2024/);
  data = clone(production); data.nation.official.employment_2024.year = 2023;
  actual = entry("production", data); assert.equal(actual.total, null); assert.deepEqual(actual.rankings, []); assert.match(actual.year, /非法/);
  data = clone(production); data.nation.nation.yields.food++;
  actual = entry("food", data); assert.equal(actual.total, null); assert.deepEqual(actual.rankings, []);
});

test("invalid state years, units, negative values, duplicates and inconsistent employment never enter a ranking", () => {
  for (const [key, mutate] of [
    ["population", (state) => { state.population_year = 2019; }],
    ["gold", (state) => { state.gdp_unit = "CNY"; }],
    ["food", (state) => { state.employment_2024.unit = "person-years"; }],
    ["production", (state) => { state.yields.production++; }],
  ]) {
    const data = clone(production); mutate(data.states[18]); const actual = entry(key, data);
    assert.equal(actual.reconciles, false); assert.deepEqual(actual.rankings, []); assert.equal(actual.coverage.invalid, 1);
    assert.ok(actual.coverage.covered < 31);
  }
  const data = clone(production); data.states[0].population = -1; data.states[1].adcode = data.states[0].adcode;
  data.states.push(null, 4, {}, { ...clone(data.states[2]), population: "100" });
  const actual = entry("population", data);
  assert.doesNotThrow(() => renderYieldCatalog(data));
  assert.deepEqual(actual.rankings, []);
  assert.ok(actual.coverage.invalid >= 1);
  assert.ok(!actual.rankings.some((row) => row.ref === 0 || row.ref === 1));
});

test("native state, lens, Advisor and Sources links preserve only compatible existing hash state", () => {
  const hash = "#lens=population&state=710000&city=ne-1159151385&at=4094,2633,1.5&advisor=energy&layers=roads,rail&view=city&section=economy&band=0.2,0.8&filter=wind%401000&extension=keep&page=yields";
  const html = renderYieldCatalog(production, hash);
  const stateHref = link(html, 'data-yield-state-link="440000"');
  const state = new URLSearchParams(stateHref.slice(1));
  assert.equal(state.get("state"), "440000"); assert.equal(state.has("page"), false);
  for (const key of ["city", "at", "view", "section"]) assert.equal(state.has(key), false, key);
  for (const key of ["lens", "advisor", "layers", "band", "filter", "extension"]) assert.equal(state.get(key), new URLSearchParams(hash.slice(1)).get(key), key);
  const lens = new URLSearchParams(link(html, 'data-lens-link="gdp"').slice(1));
  assert.equal(lens.get("lens"), "gdp"); assert.equal(lens.has("band"), false); assert.equal(lens.has("page"), false);
  assert.equal(lens.get("city"), "ne-1159151385"); assert.equal(lens.get("at"), "4094,2633,1.5"); assert.equal(lens.get("extension"), "keep");
  const advisor = new URLSearchParams(link(html, 'data-yield-advisor-link="economy"').slice(1));
  assert.equal(advisor.get("advisor"), "economy"); assert.equal(advisor.has("page"), false);
  for (const key of ["lens", "state", "city", "at", "layers", "view", "section", "band", "filter", "extension"]) assert.equal(advisor.get(key), new URLSearchParams(hash.slice(1)).get(key), key);
  const sources = new URLSearchParams(link(html, "data-pedia-sources").slice(1));
  assert.equal(sources.get("page"), "sources"); assert.equal(sources.get("state"), "710000"); assert.equal(sources.get("extension"), "keep");
  assert.doesNotMatch(html, /data-yield-city-ref[^>]*><a|href="#[^"">]*(?:report|event|event_id)=/);
});

test("XSS and unsafe source URLs remain inert across labels, records, sources and links", () => {
  const data = clone(production), payload = "<img src=x onerror=window.__phase5bbXss=1>\"'&";
  data.nation.yields[2].label = payload; data.nation.yields[2].description = payload;
  data.states[18].name = payload; data.cities[0].name = payload;
  data.sources.find((source) => source.id === "wikipedia_gdp").title = payload;
  data.sources.find((source) => source.id === "wikipedia_population").homepage = "javascript:window.__phase5bbXss=1";
  const html = renderYieldCatalog(data, "#page=yields&extension=<img src=x onerror=alert(1)>");
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=window.__phase5bbXss=1&gt;&quot;&#39;&amp;/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.equal(entry("population", data).sources.some((source) => source.id === "wikipedia_population"), false);
  assert.doesNotThrow(() => buildYieldCatalog({ nation: null, states: [null, 4, {}], cities: [null, 3, {}], lenses: [null], sources: [null] }));
});

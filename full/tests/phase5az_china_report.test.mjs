import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { esc, int } from "../web/js/format.js";
import { buildReport, count3, fmtStat, statDefs } from "../web/js/ui/chinaReport.js";
import { buildReport as publicBuildReport, statDefs as publicStatDefs } from "../web/js/ui/yieldReport.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = { nation: read("nation"), states: read("states"), cities: read("cities"), lenses: read("lenses").lenses };
const report = (key, data = production) => buildReport(key, data);
const mode = (r) => r.boards.modes[0];
const strings = (value) => typeof value === "string" ? [value]
  : Array.isArray(value) ? value.flatMap(strings)
    : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
const text = (value) => strings(value).join("\n");
const independentStates = (valueOf) => production.states.map((o, ref) => ({ o, ref })).filter((x) => Number.isFinite(valueOf(x.o)))
  .sort((a, b) => valueOf(b.o) - valueOf(a.o)).slice(0, 8).map((x) => ({ ref: x.ref, value: valueOf(x.o) }));
const population = (o) => o.mainland === true && o.population_year === 2020 && o.population_unit === "people" && Number.isFinite(o.population) ? o.population : null;
const gdp = (o) => o.mainland === true && o.gdp_year === 2024 && o.gdp_unit === "million CNY" && Number.isFinite(o.gdp) ? o.gdp : null;
const employment = (o, key, field) => o.mainland === true && o.employment_2024?.year === 2024 && o.employment_2024.unit === "people"
  && o.yields?.[key] === o.employment_2024.counts[field] && Number.isFinite(o.employment_2024.counts[field]) ? o.employment_2024.counts[field] : null;

test("statDefs expose every production China stat with its own unit, year, value and source", () => {
  const defs = statDefs(production.nation);
  assert.deepEqual(defs.map((d) => d.key), ["population", "food", "production", "gold", "science", "culture", "unemployment"]);
  assert.deepEqual(defs.map((d) => d.value), [1410326167, 162980000, 212750000, 133760580, null, null, null]);
  assert.equal(defs[0].name, "人口 · 2020 普查");
  assert.equal(defs[0].unit, "people");
  assert.match(defs[0].source, /2020 人口普查/);
  assert.match(defs[0].source, /Natural Earth pop_max/);
  assert.equal(defs[3].name, "GDP · 2024(r)");
  assert.equal(defs[3].unit, "million_cny");
  assert.match(defs[3].source, /2024\(r\)，百万 CNY/);
  for (const key of ["food", "production"]) {
    const def = defs.find((d) => d.key === key);
    assert.equal(def.unit, "workers");
    assert.match(def.source, /中国统计年鉴2025/);
    assert.match(def.source, /C04-03/);
    assert.match(def.source, /2024/);
  }
  assert.equal(defs[6].unit, "rate");
  assert.match(defs[6].source, /均为 null/);
  assert.deepEqual(publicStatDefs(production.nation), defs);
  assert.deepEqual(publicBuildReport("gold", production), report("gold"));
});

test("formatting distinguishes null, zero, million CNY and an invalid gold unit", () => {
  assert.equal(fmtStat({ key: "unemployment", unit: "rate" }, null), "null / 待接入");
  assert.equal(fmtStat({ key: "unemployment", unit: "rate" }, 0), "0.0%");
  assert.equal(fmtStat({ key: "food", unit: "workers" }, 0), "0 人");
  assert.equal(fmtStat({ key: "population", unit: "people" }, null), "– / 待接入");
  assert.equal(fmtStat({ key: "gold", unit: "million_cny" }, 133760580), "¥133.76 万亿");
  assert.equal(fmtStat({ key: "gold", unit: "million_cny" }, 0), "¥0 百万");
  assert.equal(fmtStat({ key: "gold", unit: "usd" }, 123), "null / 待接入");
  assert.equal(count3(0), "0");
  assert.equal(count3(null), "–");
});

test("population independently reconciles 31 mainland provinces and 80 Natural Earth points", () => {
  const r = report("population");
  assert.equal(r.total, 1410326167);
  assert.equal(r.totalText, "1.4B 人");
  assert.equal(production.states.filter((o) => Number.isFinite(population(o))).length, 31);
  assert.equal(production.cities.filter((o) => o.population_source === "Natural Earth pop_max" && Number.isFinite(o.population)).length, 80);
  assert.equal(r.breakdown, null);
  assert.equal(r.boards.modes.length, 1);
  assert.equal(mode(r).id, "abs");
  assert.deepEqual(mode(r).states.map(({ ref, value }) => ({ ref, value })), independentStates(population));
  const expectedCities = production.cities.map((o) => ({ o, ref: o.id })).filter((x) => Number.isFinite(x.o.population))
    .sort((a, b) => b.o.population - a.o.population).slice(0, 8).map((x) => ({ ref: x.ref, value: x.o.population }));
  assert.deepEqual(mode(r).metros.map(({ ref, value }) => ({ ref, value })), expectedCities);
  assert.equal(mode(r).states[0].name, "广东省");
  assert.equal(mode(r).states[0].ref, 18);
  assert.equal(mode(r).states[0].value, 126012510);
  assert.equal(mode(r).states[0].exact, "126,012,510 人");
  assert.equal(mode(r).metros[0].ref, "ne-1159151605");
  assert.equal(mode(r).metros[0].value, 14987000);
  for (const abbr of ["TW", "HK", "MO"]) assert.equal(mode(r).states.some((row) => row.sub === abbr), false);
  assert.match(text(r), /31 个/);
  assert.match(text(r), /80 个 Natural Earth 城市点/);
  assert.match(text(r), /不是官方城市或都市区人口/);
  assert.match(text(r), /不生成增长排名/);
  assert.doesNotMatch(text(r), /Fastest growing|Population change|Census population estimates/);
  assert.deepEqual(r.lens, { id: "population", name: "省级人口 · 2020 普查", unit: "人", vintage: "" });
});

test("GDP uses million_cny 2024(r), independent NBS and no cross-year per-capita path", () => {
  const r = report("gold");
  assert.equal(r.total, 133760580);
  assert.equal(r.totalText, "¥133.76 万亿");
  assert.equal(r.breakdown, null);
  assert.equal(r.boards.modes.length, 1);
  assert.deepEqual(mode(r).states.map(({ ref, value }) => ({ ref, value })), independentStates(gdp));
  assert.equal(production.states.filter((o) => Number.isFinite(gdp(o))).length, 31);
  assert.equal(mode(r).states[0].name, "广东省");
  assert.equal(mode(r).states[0].value, 14148890);
  assert.equal(mode(r).states[0].text, "¥14.15 万亿");
  assert.equal(mode(r).states[0].exact, "14,148,890 百万 CNY");
  assert.equal(mode(r).states[1].name, "江苏省");
  assert.equal(mode(r).states[1].value, 13669690);
  assert.deepEqual(mode(r).metros, []);
  assert.match(text(r), /2024\(r\)/);
  assert.match(text(r), /134,031,280 百万 CNY/);
  assert.match(text(r), /不替换或并入/);
  assert.match(text(r), /不计算 2024 GDP ÷ 2020 人口/);
  assert.doesNotMatch(text(r), /per person|per 1,000|current dollars|Most workers|Specialisation|GDP by industry|\$/);
  assert.equal(r.lens.id, "gdp");
});

test("food uses exact NBS national control, all three national industries and independent provincial ranks", () => {
  const r = report("food"), counts = production.nation.official.employment_2024.counts;
  assert.equal(r.total, 162980000);
  assert.equal(r.totalText, "163M 人");
  assert.equal(r.breakdown.title, "全国三次产业就业 · 2024");
  assert.deepEqual(r.breakdown.groups[0].rows.map((row) => [row.label, row.value]), [
    ["第一产业", 162980000], ["第二产业", 212750000], ["第三产业", 358660000],
  ]);
  assert.equal(r.breakdown.groups[0].rows[0].strong, true);
  assert.equal(r.breakdown.groups[0].rows[0].text, "162,980,000 人");
  assert.equal(r.breakdown.groups[0].rows[0].sub, "22.19%（同年全国就业）");
  assert.match(text(r), new RegExp(int(counts.employment_total)));
  assert.match(text(r), /同年全国控制值/);
  assert.deepEqual(mode(r).states.map(({ ref, value }) => ({ ref, value })), independentStates((o) => employment(o, "food", "employment_primary")));
  assert.equal(mode(r).states[0].name, "四川省");
  assert.equal(mode(r).states[0].value, 14730000);
  assert.deepEqual(mode(r).metros, []);
  assert.equal(r.boards.modes.some((m) => m.id === "rel"), false);
  assert.doesNotMatch(text(r), /per 1,000|U\.S\. share|Specialisation|United States/);
  assert.equal(r.lens, null);
});

test("production has its own count ranking and never mixes person-years, shares or GDP", () => {
  const r = report("production");
  assert.equal(r.total, 212750000);
  assert.equal(r.breakdown.groups[0].rows[1].strong, true);
  assert.equal(r.breakdown.groups[0].rows[2].value, 358660000);
  assert.match(text(r), /第二产业占全国就业 28\.97%/);
  assert.deepEqual(mode(r).states.map(({ ref, value }) => ({ ref, value })), independentStates((o) => employment(o, "production", "employment_secondary")));
  assert.equal(mode(r).states[0].name, "广东省");
  assert.equal(mode(r).states[0].value, 25880000);
  assert.equal(mode(r).states[1].name, "江苏省");
  assert.equal(mode(r).states[1].value, 19450000);
  assert.deepEqual(mode(r).metros, []);
  assert.doesNotMatch(text(r), /4944590|2254773|133760580|person.year|million_cny|人均/);
});

test("science, culture and unemployment remain honest null reports without empty shells or conclusions", () => {
  for (const key of ["science", "culture", "unemployment"]) {
    const r = report(key);
    assert.equal(r.total, null);
    assert.equal(r.totalText, "null / 待接入");
    assert.equal(r.breakdown, null);
    assert.deepEqual(r.boards.modes, []);
    assert.equal(r.lens, null);
    assert.match(text(r), /null/);
    assert.doesNotMatch(text(r), /Highest|Lowest|Median|About 1 in|Fastest|Specialisation|United States|U\.S\./);
  }
  assert.match(text(report("unemployment")), /不生成最高\/最低、中位数/);
});

test("real zero ranks while null, wrong year/unit/scope and inconsistent employment records do not", () => {
  const nation = {
    year: 2024, gdp_vintage: "2024(r)", nation: { population: null, population_year: 2020, gdp: 0, gdp_year: 2024, yields: { gold: 0, food: 0 } },
    official: { employment_2024: { year: 2024, unit: "people", source_table: "C04-03", counts: { employment_primary: 0, employment_secondary: null, employment_tertiary: null, employment_total: 5 }, shares: null } },
    yields: [{ key: "gold", label: "GDP", unit: "million_cny" }, { key: "food", label: "第一产业就业", unit: "workers" }],
  };
  const state = (name, value, extra = {}) => ({ name, mainland: true, population: value, population_year: 2020, population_unit: "people",
    gdp: value, gdp_year: 2024, gdp_unit: "million CNY", yields: { food: value },
    employment_2024: { year: 2024, unit: "people", counts: { employment_primary: value } }, ...extra });
  const states = [state("zero", 0), state("five", 5), state("null", null), state("foreign", 100, { mainland: false }),
    state("old", 100, { gdp_year: 2023, population_year: 2019, employment_2024: { year: 2023, unit: "people", counts: { employment_primary: 100 } } }),
    state("wrong unit", 100, { gdp_unit: "CNY", population_unit: "thousand people", employment_2024: { year: 2024, unit: "thousand people", counts: { employment_primary: 100 } } }),
    state("mismatch", 100, { yields: { food: 99 } })];
  const data = { nation, states, cities: [], lenses: [] };
  assert.deepEqual(mode(report("population", data)).states.map((r) => [r.name, r.value]), [["mismatch", 100], ["five", 5], ["zero", 0]]);
  assert.deepEqual(mode(report("gold", data)).states.map((r) => [r.name, r.value]), [["mismatch", 100], ["five", 5], ["zero", 0]]);
  assert.deepEqual(mode(report("food", data)).states.map((r) => [r.name, r.value]), [["five", 5], ["zero", 0]]);
  const foodRows = report("food", data).breakdown.groups[0].rows;
  assert.equal(foodRows.length, 1);
  assert.equal(foodRows[0].value, 0);
  assert.match(foodRows[0].sub, /0\.00%/);
});

test("invalid gold unit and unrelated/missing lenses fail closed", () => {
  const nation = structuredClone(production.nation);
  nation.yields.find((y) => y.key === "gold").unit = "usd";
  const r = report("gold", { ...production, nation });
  assert.equal(r.total, null);
  assert.equal(r.totalText, "null / 待接入");
  assert.deepEqual(r.boards.modes, []);
  assert.equal(r.actionsEnabled, false);
  assert.equal(r.lens, null);
  assert.match(text(r), /gold\.unit 必须为 million_cny/);
  assert.doesNotMatch(text(r), /\$|per person|Most workers/);
  const noLens = report("population", { ...production, lenses: [] });
  assert.equal(noLens.lens, null);
  const wrongLens = report("population", { ...production, lenses: [{ id: "population", name: "wrong", unit: "百万 CNY" }] });
  assert.equal(wrongLens.lens, null);
});

test("malformed records, unknown stats and XSS strings remain inert", () => {
  assert.equal(report("not-a-stat"), null);
  assert.doesNotThrow(() => report("population", { nation: null, states: [null, 4, {}], cities: [null, 3, {}], lenses: [null] }));
  const nation = structuredClone(production.nation);
  const payload = "<img src=x onerror=window.__xss=1>\"'&";
  nation.yields.find((y) => y.key === "gold").label = payload;
  nation.yields.find((y) => y.key === "gold").description = payload;
  const states = structuredClone(production.states);
  states[18].name = payload;
  const r = report("gold", { ...production, nation, states });
  assert.equal(r.def.label, payload);
  assert.equal(mode(r).states[0].name, payload);
  const escaped = [r.def.name, r.definition, mode(r).states[0].name].map(esc).join("\n");
  assert.doesNotMatch(escaped, /<img/);
  assert.match(escaped, /&lt;img src=x onerror=window.__xss=1&gt;&quot;&#39;&amp;/);
});

test("all production report strings exclude inherited US labels and unsupported calculations", () => {
  for (const def of statDefs(production.nation)) {
    const value = text(report(def.key));
    assert.doesNotMatch(value, /United States|U\.S\.|US dollars|States & DC|Fastest growing|Most workers|Specialisation|per person|per 1,000 residents|current dollars|About 1 in/);
  }
});

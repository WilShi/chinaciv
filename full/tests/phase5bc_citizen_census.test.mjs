import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CHINA_CENSUS_TABLES, censusPercent, chinaCensusModel, chinaCitizensHtml } from "../web/js/ext/cityView/citizenCensus.js";

const production = JSON.parse(await readFile(new URL("../web/data/citizens.json", import.meta.url), "utf8"));
const clone = () => structuredClone(production);
const city = { id: "ne-1159151385", name: "南京", province_id: "320000" };
const table = (model, key) => model.tables.find((row) => row.key === key);

test("Nanjing uses Jiangsu province_id and preserves every exact category, national pair and original order", () => {
  const model = chinaCensusModel(production, city.province_id);
  assert.equal(model.status, "ready"); assert.equal(model.name, "江苏省"); assert.equal(model.provinceId, "320000");
  assert.deepEqual(model.unavailable, { city: null, county: null, industry: null, occupation: null, commute: null });
  for (const definition of CHINA_CENSUS_TABLES) {
    const actual = table(model, definition.key), source = production.provinces["320000"][definition.key], national = production.national[definition.key];
    assert.equal(actual.total, source.total); assert.equal(actual.nationalTotal, national.total);
    assert.equal(actual.countTotal, source.total); assert.equal(actual.nationalCountTotal, national.total);
    assert.deepEqual(actual.categories, production.groups[definition.key].map(({ key, label }) => ({
      key, label, count: source.counts[key], share: source.counts[key] / source.total,
      nationalCount: national.counts[key], nationalShare: national.counts[key] / national.total,
    })));
    for (const item of actual.categories) {
      assert.equal(item.share, item.count / actual.total); assert.equal(item.nationalShare, item.nationalCount / actual.nationalTotal);
    }
  }
  assert.equal(table(model, "age").categories.length, 3);
  assert.equal(table(model, "education").categories.length, 9);
  assert.equal(table(model, "migration").categories.length, 2);
  assert.deepEqual(table(model, "education").supplement, {
    key: "college_plus", label: "大专及以上（含专科，不是学士学位比例）", count: 15816765,
    share: 15816765 / 82756266, nationalCount: 217224651, nationalShare: 217224651 / 1368140098,
  });
});

test("all 31 production provinces reconcile independently against the national records", () => {
  assert.equal(production.rows.length, 31); assert.equal(new Set(production.rows).size, 31);
  assert.deepEqual(Object.keys(production.provinces), production.rows);
  const nulls = { age: [], education: [], migration: [] };
  for (const id of production.rows) {
    const model = chinaCensusModel(production, id);
    assert.equal(model.status, "ready", id);
    for (const definition of CHINA_CENSUS_TABLES) {
      const current = table(model, definition.key);
      if (current.status === "null") { nulls[definition.key].push(id); continue; }
      assert.equal(current.status, "ready", `${id}/${definition.key}`);
      assert.equal(current.categories.reduce((sum, item) => sum + item.count, 0), current.total);
      assert.equal(current.categories.reduce((sum, item) => sum + item.nationalCount, 0), current.nationalTotal);
      for (const item of current.categories) {
        assert.ok(Math.abs(item.share - production.provinces[id][definition.key].shares[item.key]) <= 1e-10);
        assert.equal(item.nationalCount, production.national[definition.key].counts[item.key]);
      }
    }
  }
  assert.deepEqual(nulls, {
    age: ["310000", "370000", "530000", "540000", "620000", "630000", "640000"],
    education: ["540000"], migration: [],
  });
});

test("loading, unavailable, failed, missing province and invalid records remain distinct and fail closed", () => {
  assert.equal(chinaCensusModel(undefined, "320000").status, "loading");
  assert.equal(chinaCensusModel(null, "320000", true).status, "failed");
  for (const data of [null, {}, { provinces: [] }, { provinces: {}, national: {} }]) assert.equal(chinaCensusModel(data, "320000").status, "unavailable");
  for (const id of [null, "", "nanjing", "__proto__", "constructor", 320000, "999999"]) assert.equal(chinaCensusModel(production, id).status, "missing");
  const inherited = clone(); inherited.provinces = Object.create({ 320000: inherited.provinces["320000"] });
  assert.equal(chinaCensusModel(inherited, "320000").status, "missing");
  const invalid = clone(); invalid.provinces["320000"].education.total++;
  assert.equal(chinaCensusModel(invalid, "320000").status, "invalid");
  const html = chinaCitizensHtml(city, invalid);
  assert.match(html, /data-invalid-record/); assert.doesNotMatch(html, /data-census-key|data-citizen-key|15,816,765/);
  assert.match(chinaCitizensHtml(city, null, true), /data-optional-error/);
  assert.match(chinaCitizensHtml(city, null), /data-census-unavailable/);
  assert.match(chinaCitizensHtml({ ...city, province_id: "999999" }, production), /data-empty/);
});

test("real null tables never borrow national values while other verified tables remain available", () => {
  const shanghai = chinaCensusModel(production, "310000");
  assert.equal(shanghai.status, "ready"); assert.equal(table(shanghai, "age").status, "null");
  assert.deepEqual(table(shanghai, "age").categories, []);
  assert.equal(table(shanghai, "education").status, "ready"); assert.equal(table(shanghai, "migration").status, "ready");
  const html = chinaCitizensHtml({ name: "上海", province_id: "310000" }, production);
  assert.equal((html.match(/data-official-null/g) || []).length, 1);
  assert.equal((html.match(/data-census-key=/g) || []).length, 11);
  assert.match(html, /不画成 0，也不用全国值填补/);
  assert.doesNotMatch(html, /data-census-group="age"[\s\S]*?253,383,938/);
});

test("a real zero remains zero in model, text and null state, never unknown", () => {
  const data = clone(), row = data.provinces["320000"].age;
  row.counts.age_15_59 += row.counts.age_0_14; row.counts.age_0_14 = 0;
  row.shares.age_15_59 = row.counts.age_15_59 / row.total; row.shares.age_0_14 = 0;
  const model = chinaCensusModel(data, "320000"), zero = table(model, "age").categories[0];
  assert.equal(model.status, "ready"); assert.equal(zero.count, 0); assert.equal(zero.share, 0);
  const html = chinaCitizensHtml(city, data);
  assert.match(html, /data-citizen-key="age_0_14" data-count="0" data-share="0"[^>]*data-null="false"/);
  assert.match(html, /data-census-key="age_0_14"[\s\S]*?<\/th><td[^>]*>0 人<\/td><td[^>]*>0\.00%<\/td>/);
  const zeroRow = html.match(/<tr class="cv-census-row" data-citizen-key="age_0_14"[\s\S]*?<\/tr>/)?.[0];
  assert.ok(zeroRow); assert.doesNotMatch(zeroRow, /data-official-null|null \/ 不可用/);
});

test("a tiny nonzero category retains exact count and nonzero text in the exact table", () => {
  const data = clone(), row = data.provinces["320000"].age;
  row.counts.age_15_59 += row.counts.age_0_14 - 1; row.counts.age_0_14 = 1;
  row.shares.age_15_59 = row.counts.age_15_59 / row.total; row.shares.age_0_14 = 1 / row.total;
  const item = table(chinaCensusModel(data, "320000"), "age").categories[0], text = censusPercent(item.share);
  assert.equal(item.count, 1); assert.ok(item.share > 0); assert.notEqual(text, "0.00%"); assert.ok(Number(text.slice(0, -1)) > 0);
  const html = chinaCitizensHtml(city, data);
  assert.match(html, /data-census-key="age_0_14"[\s\S]*?>1 人</);
  assert.ok(html.includes(text));
  assert.equal(censusPercent(0), "0.00%"); assert.equal(censusPercent(null), "null / 不可用");
  assert.notEqual(censusPercent(1e-15), "0.00%");
});

test("inconsistent counts, shares, totals, national values, groups and supplements invalidate the whole view", () => {
  const mutations = [
    (data) => { data.provinces["320000"].age.counts.age_0_14++; },
    (data) => { data.provinces["320000"].age.total++; },
    (data) => { data.provinces["320000"].age.shares.age_0_14 = 0; },
    (data) => { delete data.provinces["320000"].education.counts.education_college; },
    (data) => { data.provinces["320000"].migration.counts.within_province = -1; },
    (data) => { data.national.migration.counts.outside_province = "124837153"; },
    (data) => { data.national.education.total = 0; },
    (data) => { data.provinces["320000"].education.college_plus++; },
    (data) => { data.national.age.age_65_plus_share = 0; },
    (data) => { data.groups.age[1].key = data.groups.age[0].key; },
    (data) => { data.groups.education = null; },
    (data) => { delete data.provinces["320000"].migration; },
    (data) => { data.provinces["320000"].geography = "city"; },
  ];
  for (const mutate of mutations) {
    const data = clone(); mutate(data);
    assert.equal(chinaCensusModel(data, "320000").status, "invalid", mutate.toString());
    assert.doesNotMatch(chinaCitizensHtml(city, data), /data-census-key=/);
  }
  const cityObservation = clone(); cityObservation.cities[city.id] = cityObservation.provinces["320000"];
  assert.equal(chinaCensusModel(cityObservation, "320000").status, "unavailable");
  assert.doesNotMatch(chinaCitizensHtml(city, cityObservation), /data-census-key=/);
});

test("exact table titles, scope, education universe and migration boundaries are explicit without US semantics", () => {
  assert.deepEqual(CHINA_CENSUS_TABLES, [
    { key: "age", title: "年龄 · 全数表 1-5", sourceTable: "A0105" },
    { key: "education", title: "受教育程度 · 3 岁及以上 · 全数表 1-6", sourceTable: "A0106", universe: "population_age_3_plus" },
    { key: "migration", title: "户口登记地 · 全数表 7-1", sourceTable: "A0701" },
  ]);
  const html = chinaCitizensHtml(city, production);
  for (const text of ["年龄 · 全数表 1-5", "受教育程度 · 3 岁及以上 · 全数表 1-6", "大学专科", "含专科，不是学士学位比例",
    "户口登记地 · 全数表 7-1", "不等于出生地或外国出生", "这不是 南京 城市或都市区观测", "province_id",
    "cities={}、counties={}", "行业/职业长表与通勤", "不生成职业、通勤或城市排名", "计数独立合计", "精确计数与份额见表"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /\bACS\b|\bUS\b|Workforce|Commute|Origins|foreign-born|birthplace|城市普查值/);
  assert.equal((html.match(/<th scope="row"><button type="button" class="cv-census-category"/g) || []).length, 14);
  assert.equal((html.match(/aria-live="polite"/g) || []).length, 3);
});

test("province, category, city and vintage text are escaped without executing injected markup", () => {
  const data = clone(), attack = `<img src=x onerror=alert(1)>`;
  data.provinces["320000"].name = attack; data.groups.age[0].label = attack; data.vintage = `<script>alert(1)</script>`;
  const html = chinaCitizensHtml({ ...city, name: attack }, data);
  assert.doesNotMatch(html, /<img src=x|<script>alert/);
  assert.ok((html.match(/&lt;img src=x onerror=alert\(1\)&gt;/g) || []).length >= 3);
  const model = chinaCensusModel(data, "320000");
  assert.equal(model.name, attack); assert.equal(table(model, "age").categories[0].label, attack);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CHINA_DISTRICT_INDICATORS, chinaDistrictModel } from "../web/js/ext/cityView/districtIndicators.js";
import { chinaDistrictsHtml } from "../web/js/ext/cityView/districts.js";

const production = JSON.parse(await readFile(new URL("../web/data/districts.json", import.meta.url), "utf8"));
const ids = { nanjing: "ne-1159151385", zhengzhou: "ne-1159151375", dongguan: "ne-1159151333" };
const city = (id) => ({ id, name: "fixture" });
const readyRow = (overrides = {}) => ({
  adcode: "320100", name: "南京", scope: "administrative_city_including_municipal_counties",
  pending_reason: "没有该行政区的雇主所在地行业岗位表；不计算 LQ、专业化城区或城市类型徽章。",
  emp: null, top: [], districts: [], indicators: { gdp_million_cny: 1850100, doctors: 45824, higher_education_students: 834347 }, ...overrides,
});
const readyData = (row = readyRow()) => ({ year: 2024, vintage: "NBS 2025 年鉴 25-2，2024 参考期", catalog: [], cities: { sample: row } });

test("production Nanjing has the exact reviewed 2024 row despite an empty district catalogue", () => {
  const model = chinaDistrictModel(production, ids.nanjing);
  assert.equal(model.status, "ready");
  assert.equal(model.name, "南京"); assert.equal(model.adcode, "320100"); assert.equal(model.year, 2024);
  assert.equal(model.scope, "administrative_city_including_municipal_counties");
  assert.equal(model.pendingReason, production.cities[ids.nanjing].pending_reason);
  assert.deepEqual(model.indicators, { gdp_million_cny: 1850100, doctors: 45824, higher_education_students: 834347 });
  assert.deepEqual(model.industry, { emp: null, top: [], districts: [] });
  assert.deepEqual(model.mapPlaques, []);
});

test("production Zhengzhou retains a real doctors null and Dongguan has no joined row", () => {
  const zhengzhou = chinaDistrictModel(production, ids.zhengzhou);
  assert.equal(zhengzhou.status, "ready");
  assert.deepEqual(zhengzhou.indicators, { gdp_million_cny: 1453200, doctors: null, higher_education_students: 1432172 });
  assert.equal(chinaDistrictModel(production, ids.dongguan).status, "missing");
  assert.match(chinaDistrictsHtml(city(ids.dongguan), production), /data-empty/);
  assert.doesNotMatch(chinaDistrictsHtml(city(ids.dongguan), production), /data-official-city/);
});

test("loading, optional unavailable, request failure, missing and invalid records stay distinct", () => {
  assert.equal(chinaDistrictModel(undefined, "sample").status, "loading");
  assert.equal(chinaDistrictModel(undefined, "sample", true).status, "failed");
  for (const data of [null, {}, { cities: null }, { cities: [] }, "invalid"]) {
    assert.equal(chinaDistrictModel(data, "sample").status, "unavailable");
  }
  assert.equal(chinaDistrictModel({ cities: {} }, "sample").status, "missing");
  assert.equal(chinaDistrictModel({ cities: Object.create({ sample: readyRow() }) }, "sample").status, "missing");
  for (const id of [null, "", "__proto__", "constructor", 42]) assert.equal(chinaDistrictModel({ cities: {} }, id).status, "missing");
  for (const row of [null, [], "invalid", 0]) assert.equal(chinaDistrictModel({ cities: { sample: row } }, "sample").status, "invalid");
  assert.match(chinaDistrictsHtml(city("sample"), undefined), /data-district-loading/);
  assert.match(chinaDistrictsHtml(city("sample"), null, true), /data-optional-error/);
  assert.match(chinaDistrictsHtml(city("sample"), null), /data-district-unavailable/);
  assert.match(chinaDistrictsHtml(city("sample"), { cities: { sample: "<img src=x>" } }), /data-invalid-record/);
});

test("field nulls, absent indicator objects and real zero never become fabricated counts", () => {
  const zero = chinaDistrictModel(readyData(readyRow({ emp: 0, indicators: { gdp_million_cny: 0, doctors: 0, higher_education_students: 0 } })), "sample");
  assert.deepEqual(zero.indicators, { gdp_million_cny: 0, doctors: 0, higher_education_students: 0 });
  assert.equal(zero.industry.emp, 0);
  const zeroHtml = chinaDistrictsHtml(city("sample"), readyData(readyRow({ emp: 0, indicators: { gdp_million_cny: 0, doctors: 0, higher_education_students: 0 } })));
  assert.equal((zeroHtml.match(/data-value="0" data-null="false">0</g) || []).length, 3);
  assert.match(zeroHtml, /就业企业：0；重点行业：暂无记录；城区记录：暂无记录/);
  const missing = chinaDistrictModel(readyData(readyRow({ indicators: null })), "sample");
  assert.deepEqual(missing.indicators, { gdp_million_cny: null, doctors: null, higher_education_students: null });
  const nullHtml = chinaDistrictsHtml(city("sample"), readyData(readyRow({ indicators: { gdp_million_cny: null, doctors: null, higher_education_students: null } })));
  assert.equal((nullHtml.match(/data-value="" data-null="true">暂无数据/g) || []).length, 3);
  assert.doesNotMatch(nullHtml, /data-value="0"/);
});

test("indicator definitions use exact labels, units and GDP/doctors/students order", () => {
  assert.deepEqual(CHINA_DISTRICT_INDICATORS, [
    { key: "gdp_million_cny", label: "地区生产总值", unit: "百万 CNY" },
    { key: "doctors", label: "执业（助理）医师", unit: "人" },
    { key: "higher_education_students", label: "普通、职业本专科在校生", unit: "名学生" },
  ]);
  const html = chinaDistrictsHtml(city("sample"), readyData());
  assert.match(html, /<dl class="cv-district-meta">/);
  assert.match(html, /<thead><tr><th scope="col">指标<\/th><th scope="col">精确值<\/th><th scope="col">单位<\/th>/);
  assert.equal((html.match(/<th scope="row">/g) || []).length, 3);
  assert.ok(html.indexOf("1,850,100") < html.indexOf("45,824") && html.indexOf("45,824") < html.indexOf("834,347"));
  assert.match(html, /834,347<\/td><td>名学生/);
  assert.match(html, /行政区（含市辖县）/);
  assert.match(html, /行政区包括市辖县；不是 NE 点人口或都市区指标/);
  assert.match(html, /NBS 2025 年鉴 25-2，2024 参考期/);
  assert.match(html, /该行政区暂无雇主所在地行业岗位表/);
  assert.match(html, /因此不显示行业专业化分类或城区徽章/);
});

test("China output has no US industry copy, job table, badge, specialization or plaque", () => {
  const row = readyRow({ badge: { label: "injected badge" }, districts: [{ id: "campus", name: "injected plaque" }], top: [{ naics: "x", emp: 999 }] });
  const model = chinaDistrictModel({ ...readyData(row), catalog: [{ id: "campus", name: "injected plaque" }] }, "sample");
  assert.equal(model.status, "ready"); assert.deepEqual(model.mapPlaques, []);
  const html = chinaDistrictsHtml(city("sample"), { ...readyData(row), catalog: [{ id: "campus", name: "injected plaque" }] });
  assert.doesNotMatch(html, /\bBLS\b|\bQCEW\b|×US|美国平均薪酬|diversified/i);
  assert.doesNotMatch(html, /cv-dc|cv-top|cv-lq|cv-type|injected badge|injected plaque|999/);
  assert.match(html, /data-no-job-districts data-map-plaques="0"/);
  assert.match(html, /暂无数据时，不显示行业专业化分类或城区徽章/);
  assert.match(html, /重点行业：1 条记录；城区记录：1 条记录/);
});

test("XSS and illegal field values are escaped or normalized to unavailable", () => {
  const attack = `<img src=x onerror=alert(1)>`;
  const data = readyData(readyRow({
    name: attack, adcode: attack, scope: attack, pending_reason: attack,
    indicators: { gdp_million_cny: attack, doctors: -1, higher_education_students: Infinity },
  }));
  data.vintage = `<script>alert(1)</script>`;
  const model = chinaDistrictModel(data, "sample");
  assert.deepEqual(model.indicators, { gdp_million_cny: null, doctors: null, higher_education_students: null });
  const html = chinaDistrictsHtml(city("sample"), data);
  assert.doesNotMatch(html, /<img src=x|<script>alert/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal((html.match(/data-null="true"/g) || []).length, 3);
});

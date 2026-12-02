import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStateCatalog, renderStateCatalog, stateCatalogHref } from "../web/js/ui/pediaCatalog.js";
import { int } from "../web/js/format.js";

const production = JSON.parse(readFileSync(new URL("../web/data/states.json", import.meta.url), "utf8"));
const clone = () => structuredClone(production);

function independentlySummarize(states) {
  const covered = states.filter((state) => state.mainland === true);
  return {
    count: covered.length,
    gdp: covered.reduce((sum, state) => sum + state.gdp, 0),
    nbs_yearbook_2024: covered.reduce((sum, state) => sum + state.nbs_yearbook_2024, 0),
    population: covered.reduce((sum, state) => sum + state.population, 0),
  };
}

test("34 real records retain exact order, identities, fields, units and vintages", () => {
  const model = buildStateCatalog(production);
  assert.equal(production.length, 34);
  assert.equal(new Set(production.map((state) => state.adcode)).size, 34);
  assert.deepEqual(model.rows.map((row) => row.adcode), production.map((state) => state.adcode));
  for (const [index, state] of production.entries()) {
    const row = model.rows[index];
    assert.deepEqual(row, {
      adcode: state.adcode, name: state.name, name_en: state.name_en, mainland: state.mainland,
      gdp: state.gdp, nbs_yearbook_2024: state.nbs_yearbook_2024, population: state.population,
    });
    assert.match(state.adcode, /^\d{6}$/);
    assert.ok(state.name && state.name_en);
    assert.equal(state.gdp_unit, "million CNY");
    assert.equal(state.nbs_yearbook_2024_unit, "million CNY");
    assert.equal(state.population_unit, "people");
    assert.equal(state.gdp_year, state.gdp === null ? null : 2024);
    assert.equal(state.population_year, state.population === null ? null : 2020);
  }
  assert.equal(production.find((state) => state.adcode === "710000")?.name, "台湾省");
  assert.equal(production.some((state) => state.adcode === "100000_JD"), false);
});

test("31 mainland totals are independently recomputed and never hardcoded", () => {
  const expected = independentlySummarize(production);
  assert.equal(expected.count, 31);
  assert.deepEqual(buildStateCatalog(production).summary, expected);
  const changed = clone();
  changed[0].gdp += 12345;
  changed[1].nbs_yearbook_2024 += 6789;
  changed[2].population += 101;
  const changedExpected = independentlySummarize(changed);
  assert.deepEqual(buildStateCatalog(changed).summary, changedExpected);
  assert.notDeepEqual(changedExpected, expected);
  const html = renderStateCatalog(changed);
  assert.ok(html.includes(`data-catalog-summary`));
  for (const field of ["gdp", "nbs_yearbook_2024", "population"]) {
    assert.ok(html.includes(`data-field="${field}" data-value="${changedExpected[field]}"`));
    assert.ok(html.includes(int(changedExpected[field])));
  }
});

test("Taiwan, Hong Kong and Macau preserve explicit null semantics in model and HTML", () => {
  const model = buildStateCatalog(production);
  const html = renderStateCatalog(production);
  for (const adcode of ["710000", "810000", "820000"]) {
    const state = production.find((row) => row.adcode === adcode);
    const row = model.rows.find((entry) => entry.adcode === adcode);
    for (const field of ["gdp", "nbs_yearbook_2024", "population"]) {
      assert.equal(state[field], null);
      assert.equal(row[field], null);
    }
    const markup = html.match(new RegExp(`<tr data-state-row="${adcode}">[\\s\\S]*?<\\/tr>`))?.[0];
    assert.ok(markup, adcode);
    assert.equal((markup.match(/data-null="true"/g) || []).length, 3);
    assert.equal((markup.match(/null \/ 未覆盖/g) || []).length, 3);
    assert.equal(markup.includes("data-value="), false);
    assert.equal(/data-value="0"/.test(markup), false);
  }
  assert.equal(production.find((state) => state.adcode === "710000")?.missing_note.includes("不是 0"), true);
});

test("zero is a real covered number, not null or a non-mainland substitute", () => {
  const changed = clone();
  changed[0].gdp = 0;
  const model = buildStateCatalog(changed);
  assert.equal(model.rows[0].gdp, 0);
  assert.equal(model.summary.gdp, independentlySummarize(changed).gdp);
  const row = renderStateCatalog(changed).match(/<tr data-state-row="110000">[\s\S]*?<\/tr>/)?.[0];
  assert.ok(row.includes('data-field="gdp" data-value="0"'));
  assert.ok(!row.includes('data-field="gdp" data-null="true"'));
  const invalid = clone();
  invalid.find((state) => state.adcode === "710000").gdp = 0;
  assert.throws(() => buildStateCatalog(invalid), /non-mainland record with a covered gdp/);
});

test("renderer lists every province once, both names and raw-unit values, excluding South China Sea geometry", () => {
  const html = renderStateCatalog(production, "#state=710000&page=states");
  assert.equal((html.match(/data-state-row=/g) || []).length, 34);
  assert.equal((html.match(/data-state-link=/g) || []).length, 34);
  assert.equal(html.includes("100000_JD"), false);
  for (const state of production) {
    assert.equal((html.match(new RegExp(`data-state-row="${state.adcode}"`, "g")) || []).length, 1);
    assert.ok(html.includes(state.name));
    assert.ok(html.includes(state.name_en));
    if (state.mainland) {
      for (const field of ["gdp", "nbs_yearbook_2024", "population"]) {
        assert.ok(html.includes(`data-field="${field}" data-value="${state[field]}"`));
        assert.ok(html.includes(int(state[field])));
      }
    }
  }
  assert.ok(html.includes("百万 CNY · 2024(r)"));
  assert.ok(html.includes("百万 CNY · 2024"));
  assert.ok(html.includes("人数 · 2020 普查"));
  assert.ok(html.includes("独立官方字段"));
  assert.ok(html.includes("不计算或暗示跨年份人均 GDP"));
});

test("real province hrefs reuse core state routing and preserve compatible core/extension keys", () => {
  const input = "#lens=gdp&city=ne-1159151385&state=710000&at=4509,3515,3.27&advisor=energy&layers=roads,rail&view=city&section=economy&band=0.2,0.8&filter=wind%401000&page=states";
  const href = stateCatalogHref("320000", input);
  const before = new URLSearchParams(input.slice(1)), after = new URLSearchParams(href.slice(1));
  assert.equal(after.get("state"), "320000");
  for (const key of ["lens", "advisor", "layers", "band", "filter"]) assert.equal(after.get(key), before.get(key), key);
  for (const key of ["city", "state", "at", "view", "section", "page"]) {
    if (["city", "at", "view", "section", "page"].includes(key)) assert.equal(after.has(key), false, key);
  }
  assert.equal(stateCatalogHref("710000"), "#state=710000");
  assert.equal(stateCatalogHref("440000", "#page=states&page=sources&state=710000&state=320000"), "#state=440000");
  for (const adcode of ["100000_JD", "320000\"><img", "../320000", null, 320000]) {
    assert.throws(() => stateCatalogHref(adcode), /Invalid province catalogue/);
  }
});

test("renderer escapes malicious names and attribute content", () => {
  const changed = clone();
  changed[0].name = `<img src=x onerror="alert('x')">`;
  changed[0].name_en = `Beijing\"><script>alert("x")</script>`;
  const html = renderStateCatalog(changed);
  assert.equal(html.includes(`<img src=x`), false);
  assert.equal(html.includes(`<script>alert`), false);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;"));
  assert.ok(html.includes("Beijing&quot;&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
});

test("tampered, missing, duplicate and wrong-contract inputs fail explicitly", () => {
  const cases = [];
  cases.push(null, [], clone().slice(1));
  for (const [label, mutate, pattern] of [
    ["duplicate", (rows) => { rows[1].adcode = rows[0].adcode; }, /duplicate adcode/],
    ["geometry identity", (rows) => { rows[0].adcode = "100000_JD"; }, /invalid adcode/],
    ["missing field", (rows) => { delete rows[0].population; }, /missing population/],
    ["string number", (rows) => { rows[0].gdp = String(rows[0].gdp); }, /invalid gdp/],
    ["NaN", (rows) => { rows[0].gdp = NaN; }, /invalid gdp/],
    ["negative", (rows) => { rows[0].population = -1; }, /invalid population/],
    ["mainland null", (rows) => { rows[0].population = null; }, /mainland record with null population/],
    ["wrong GDP unit", (rows) => { rows[0].gdp_unit = "CNY"; }, /invalid GDP unit/],
    ["wrong NBS unit", (rows) => { rows[0].nbs_yearbook_2024_unit = "亿元"; }, /invalid GDP unit/],
    ["wrong population unit", (rows) => { rows[0].population_unit = "million people"; }, /invalid population unit/],
    ["wrong GDP vintage", (rows) => { rows[0].gdp_year = 2023; }, /invalid GDP vintage/],
    ["fabricated null vintage", (rows) => { rows.find((row) => row.adcode === "710000").population_year = 2020; }, /invalid population vintage/],
    ["wrong scope", (rows) => { rows[0].mainland = false; }, /non-mainland record with a covered gdp/],
  ]) {
    const rows = clone();
    mutate(rows);
    cases.push([label, rows, pattern]);
  }
  for (const value of cases.slice(0, 3)) assert.throws(() => buildStateCatalog(value), /Invalid province catalogue/);
  for (const [label, rows, pattern] of cases.slice(3)) {
    assert.throws(() => buildStateCatalog(rows), pattern, label);
    assert.throws(() => buildStateCatalog(rows), /Invalid province catalogue/, label);
  }
});

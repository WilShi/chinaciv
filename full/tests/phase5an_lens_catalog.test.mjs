import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildLensCatalog, lensCatalogHref, renderLensCatalog } from "../web/js/ui/pediaLensCatalog.js";
import { formatLensValue, lensDescription, lensSourceDetails, publicLensNote } from "../web/js/ui/lenses.js";
import { esc } from "../web/js/format.js";

const production = JSON.parse(readFileSync(new URL("../web/data/lenses.json", import.meta.url), "utf8"));
const sources = JSON.parse(readFileSync(new URL("../web/data/sources.json", import.meta.url), "utf8"));
const clone = () => structuredClone(production);

test("20 unique production lenses and 10 real groups retain deterministic group and source order", () => {
  const model = buildLensCatalog(production, sources);
  assert.equal(production.lenses.length, 20);
  assert.equal(new Set(production.lenses.map((lens) => lens.id)).size, 20);
  assert.equal(production.groups.length, 10);
  assert.deepEqual(model.rows.map((row) => row.id), production.lenses.map((lens) => lens.id));
  assert.deepEqual(model.groups.map((group) => group.id), production.groups.map((group) => group.id));
  for (const group of model.groups) {
    const expected = production.lenses.filter((lens) => lens.group === group.id).map((lens) => lens.id);
    assert.deepEqual(group.lenses.map((lens) => lens.id), expected);
  }
});

test("every catalogue row reconciles id, name, unit, source, scale, domain, category and vintage to production", () => {
  const model = buildLensCatalog(production, sources);
  for (const lens of production.lenses) {
    const row = model.rows.find((entry) => entry.id === lens.id);
    const source = sources.find((entry) => entry.id === lens.source);
    assert.equal(row.name, lens.name);
    assert.equal(row.group, lens.group);
    assert.equal(row.unit, lens.unit);
    assert.equal(row.source, lens.source);
    assert.equal(row.scale, lens.scale);
    assert.deepEqual(row.domain, lens.domain);
    assert.equal(row.format, lens.format);
    assert.equal(row.higher_is, lens.higher_is);
    assert.equal(row.scope, lens.scope);
    assert.equal(row.vintage, source.vintage);
    assert.equal(row.valueCount, lens.values.length);
    if (lens.format === "category") assert.deepEqual(row.categories, lens.categories);
    else assert.equal(row.categories, null);
  }
  assert.deepEqual(model.rows.filter((row) => row.format === "category").map((row) => row.id), ["relief"]);
  assert.deepEqual(model.rows.find((row) => row.id === "relief").categories.map((entry) => entry.name), ["平缓", "丘陵", "山地", "高山"]);
});

test("null and real zero remain distinct and are recomputed rather than hardcoded", () => {
  const model = buildLensCatalog(production, sources);
  for (const id of ["elevation", "landcover_tree_share", "earthquakes", "relief"]) {
    const lens = production.lenses.find((entry) => entry.id === id);
    const row = model.rows.find((entry) => entry.id === id);
    assert.equal(row.zeroCount, lens.values.filter((value) => value === 0).length);
    assert.equal(row.nullCount, lens.values.filter((value) => value === null).length);
    assert.ok(row.zeroCount > 0 && row.nullCount > 0);
    assert.equal(formatLensValue(lens, null), "暂无数据");
    assert.notEqual(formatLensValue(lens, 0), formatLensValue(lens, null));
  }
  const changed = clone();
  const earthquakes = changed.lenses.find((lens) => lens.id === "earthquakes");
  const index = earthquakes.values.findIndex((value) => value === 0);
  earthquakes.values[index] = null;
  const before = model.rows.find((row) => row.id === "earthquakes");
  const after = buildLensCatalog(changed, sources).rows.find((row) => row.id === "earthquakes");
  assert.equal(after.zeroCount, before.zeroCount - 1);
  assert.equal(after.nullCount, before.nullCount + 1);
});

test("renderer lists every lens and group exactly once with real metadata and explicit domain semantics", () => {
  const html = renderLensCatalog(production, sources, "#lens=gdp&band=0.2,0.8&page=lenses");
  assert.equal((html.match(/data-lens-row=/g) || []).length, 20);
  assert.equal((html.match(/data-lens-link=/g) || []).length, 20);
  assert.equal((html.match(/data-lens-group=/g) || []).length, 10);
  for (const lens of production.lenses) {
    assert.equal((html.match(new RegExp(`data-lens-row="${lens.id}"`, "g")) || []).length, 1);
    assert.equal((html.match(new RegExp(`data-lens-link="${lens.id}"`, "g")) || []).length, 1);
    assert.ok(html.includes(esc(lens.name)));
    assert.ok(html.includes(esc(lensDescription(lens))));
    assert.ok(html.includes(esc(publicLensNote(lens))));
    assert.ok(html.includes(esc(lens.unit)));
    const source = lensSourceDetails(lens, sources, production.vintage);
    assert.ok(html.includes(esc(source.name)));
    assert.ok(html.includes(esc(source.vintage.replaceAll("本阶段字段参考期", "指标参考期"))));
    assert.ok(html.includes(`data-lens-source="${lens.source}"`));
    assert.ok(html.includes(`data-lens-domain="${JSON.stringify(lens.domain)}"`));
  }
  assert.equal((html.match(/data-category-id=/g) || []).length, 4);
  assert.ok(html.includes("着色范围用于阅读地图，不是统计汇总"));
  assert.ok(html.includes("暂无数据不填为 0"));
  assert.ok(html.includes("只比较差异，不作优劣排名"));
  assert.ok(!html.includes("null / 未覆盖"));
  assert.ok(html.includes(production.vintage));
});

test("catalogue output follows changed production metadata instead of a parallel hardcoded registry", () => {
  const changed = clone();
  changed.groups[0].name = "改动后的经济组";
  changed.lenses[0].name = "改动后的 GDP 名称";
  changed.lenses[0].unit = "改动后的单位";
  const html = renderLensCatalog(changed, sources);
  assert.ok(html.includes("改动后的经济组"));
  assert.ok(html.includes("改动后的 GDP 名称"));
  assert.ok(html.includes("改动后的单位"));
});

test("core lens hrefs preserve compatible state, city, camera, layers, advisor and extension keys but reset page and band", () => {
  const input = "#lens=relief&city=ne-1159151385&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&view=city&section=economy&band=0.5,Infinity&filter=wind%401000&page=lenses&page=sources";
  const href = lensCatalogHref("gdp", input);
  const before = new URLSearchParams(input.slice(1)), after = new URLSearchParams(href.slice(1));
  assert.equal(after.get("lens"), "gdp");
  assert.equal(after.has("page"), false);
  assert.equal(after.has("band"), false);
  for (const key of ["city", "state", "at", "advisor", "layers", "view", "section", "filter"]) assert.equal(after.get(key), before.get(key), key);
  assert.equal(lensCatalogHref("population"), "#lens=population");
  for (const lens of production.lenses) {
    const params = new URLSearchParams(lensCatalogHref(lens.id, input).slice(1));
    assert.equal(params.get("lens"), lens.id);
    assert.equal(params.has("band"), false);
    assert.equal(params.has("page"), false);
  }
  for (const id of ["gdp\"><img", "../gdp", "", null, 42]) assert.throws(() => lensCatalogHref(id), /Invalid lens catalogue/);
});

test("renderer escapes lens, source, category and URL text", () => {
  const changed = clone(), changedSources = structuredClone(sources);
  changed.lenses[0].name = `<img src=x onerror="alert('x')">`;
  changed.lenses[0].description = `GDP\"><script>alert("x")</script>`;
  changed.lenses[5].categories[0].name = `<svg onload=alert(1)>`;
  changedSources.find((source) => source.id === changed.lenses[0].source).title = `<b>source & title</b>`;
  const html = renderLensCatalog(changed, changedSources, "#page=lenses&filter=%22%3E%3Cscript%3Ealert(1)%3C/script%3E");
  assert.equal(html.includes(`<img src=x`), false);
  assert.equal(html.includes(`<script>alert`), false);
  assert.equal(html.includes(`<svg onload`), false);
  assert.equal(html.includes(`<b>source`), false);
  assert.ok(html.includes("&lt;img src=x"));
  assert.ok(html.includes("&lt;b&gt;source &amp; title&lt;/b&gt;"));
  const linked = new URL(lensCatalogHref("gdp", "#page=lenses&filter=%22%3E%3Cscript%3Ealert(1)%3C/script%3E"), "https://example.test");
  assert.equal(new URLSearchParams(linked.hash.slice(1)).get("filter"), `"><script>alert(1)</script>`);
  assert.ok(html.includes("filter=%22%3E%3Cscript%3Ealert%281%29%3C%2Fscript%3E"));
});

test("tampered, missing, duplicate and wrong-contract registry inputs fail explicitly", () => {
  for (const value of [null, {}, { groups: [], lenses: [] }, { ...clone(), groups: null }]) {
    assert.throws(() => buildLensCatalog(value, sources), /Invalid lens catalogue/);
  }
  const cases = [
    ["missing lens", (file) => { file.lenses.pop(); }, /exactly 10 production groups and 20 lenses/],
    ["missing group", (file) => { file.groups.pop(); }, /exactly 10 production groups and 20 lenses/],
    ["duplicate lens", (file) => { file.lenses[1].id = file.lenses[0].id; }, /duplicate lens id/],
    ["duplicate group", (file) => { file.groups[1].id = file.groups[0].id; }, /duplicate group id/],
    ["unknown group", (file) => { file.lenses[0].group = "unknown"; }, /unknown group/],
    ["unknown source", (file) => { file.lenses[0].source = "unknown"; }, /unknown source/],
    ["missing field", (file) => { delete file.lenses[0].unit; }, /missing unit/],
    ["bad scale", (file) => { file.lenses[0].scale = "sqrt"; }, /invalid scale/],
    ["bad domain", (file) => { file.lenses[0].domain = [0, 10]; }, /invalid domain/],
    ["null domain", (file) => { file.lenses[0].domain = null; }, /invalid domain/],
    ["bad values", (file) => { file.lenses[0].values[0] = "0"; }, /invalid values/],
    ["bad category", (file) => { file.lenses.find((lens) => lens.id === "relief").categories[0].id = "bad category"; }, /invalid category/],
    ["category value", (file) => { const lens = file.lenses.find((entry) => entry.id === "relief"); lens.values[lens.values.findIndex((value) => value === 0)] = 9; }, /out-of-range category value/],
    ["numeric categories", (file) => { file.lenses[0].categories = []; }, /numeric but declares categories/],
    ["bad ramp", (file) => { file.lenses[0].ramp[0] = "red\"><img"; }, /invalid ramp/],
    ["missing vintage", (file) => { file.vintage = ""; }, /registry vintage/],
  ];
  for (const [label, mutate, pattern] of cases) {
    const file = clone();
    mutate(file);
    assert.throws(() => buildLensCatalog(file, sources), pattern, label);
    assert.throws(() => buildLensCatalog(file, sources), /Invalid lens catalogue/, label);
  }
});

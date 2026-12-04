import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildResourceCatalog, renderResourceCatalog, resourceCatalogHref } from "../web/js/ui/pediaResourceCatalog.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = read("resources"), sources = read("sources");
const clone = () => structuredClone(production);
const rowFor = (model, id) => model.rows.find((row) => row.id === id);

function independentlySummarize(file, id) {
  const type = file.types.find((row) => row.id === id), items = file.items.filter((row) => row.type === id);
  const values = items.map((row) => row.value);
  return {
    itemCount: items.length,
    knownCount: values.filter(Number.isFinite).length,
    nullCount: values.filter((value) => value === null).length,
    zeroCount: values.filter((value) => value === 0).length,
    mappedSum: type.unit !== null && items.length > 0 && values.every(Number.isFinite)
      ? values.reduce((sum, value) => sum + value, 0) : null,
  };
}

test("seven production types retain exact order and required type/source fields", () => {
  const model = buildResourceCatalog(production, sources);
  assert.equal(production.types.length, 7);
  assert.equal(new Set(production.types.map((type) => type.id)).size, 7);
  assert.deepEqual(model.rows.map((row) => row.id), production.types.map((type) => type.id));
  assert.equal(model.itemCount, production.items.length);
  for (const [index, type] of production.types.entries()) {
    const row = model.rows[index], source = sources.find((entry) => entry.id === type.source);
    assert.deepEqual({
      id: row.id, name: row.name, category: row.category, description: row.description,
      source: row.source, min_value: row.min_value, unit: row.unit, icon: row.icon, emoji: row.emoji,
    }, {
      id: type.id, name: type.name, category: type.category, description: type.description,
      source: type.source, min_value: type.min_value, unit: type.unit, icon: type.icon, emoji: type.emoji,
    });
    assert.deepEqual(row.sourceDetails, {
      id: source.id, title: source.title, publisher: source.publisher, homepage: source.homepage,
      description: source.description, license: source.license, vintage: source.vintage,
    });
  }
  assert.deepEqual(model.groups.map((group) => [group.id, group.rows.map((row) => row.id)]),
    [...new Set(production.types.map((type) => type.category))].map((category) => [category,
      production.types.filter((type) => type.category === category).map((type) => type.id)]));
});

test("known, null, zero and same-unit mapped sums reconcile independently to every production item", () => {
  const model = buildResourceCatalog(production, sources);
  for (const type of production.types) {
    const expected = independentlySummarize(production, type.id), row = rowFor(model, type.id);
    assert.deepEqual({
      itemCount: row.itemCount, knownCount: row.knownCount, nullCount: row.nullCount,
      zeroCount: row.zeroCount, mappedSum: row.mappedSum,
    }, expected, type.id);
  }
  const deposits = rowFor(model, "mineral_deposit");
  assert.equal(deposits.itemCount, production.items.filter((item) => item.type === "mineral_deposit").length);
  assert.equal(deposits.knownCount, 0);
  assert.equal(deposits.nullCount, deposits.itemCount);
  assert.equal(deposits.mappedSum, null);
});

test("tampered item values and added records change counts, sums and rendered output instead of passing a hardcoded catalog", () => {
  const original = buildResourceCatalog(production, sources), changed = clone();
  const added = { ...changed.items.find((item) => item.type === "coal_plant"), id: "focused-added-record", value: 1234.5 };
  changed.items.push(added);
  const model = buildResourceCatalog(changed, sources), before = rowFor(original, "coal_plant"), after = rowFor(model, "coal_plant");
  assert.equal(after.itemCount, before.itemCount + 1);
  assert.equal(after.knownCount, before.knownCount + 1);
  assert.equal(after.nullCount, before.nullCount);
  assert.equal(after.mappedSum, before.mappedSum + added.value);
  assert.equal(model.itemCount, production.items.length + 1);
  const html = renderResourceCatalog(changed, sources);
  const row = html.match(/<tr class="resource-catalog-item" data-resource-row="coal_plant"[\s\S]*?<\/tr>/)?.[0];
  assert.ok(row.includes(`data-item-count="${after.itemCount}"`));
  assert.ok(row.includes(`data-known-count="${after.knownCount}"`));
  assert.ok(row.includes(`data-mapped-sum-value="${after.mappedSum}"`));
  assert.ok(!html.includes(`data-item-count="${before.itemCount}" data-known-count="${before.knownCount}"`));
});

test("null suppresses a partial sum while a real zero remains known and additive", () => {
  const withNull = clone();
  const originalValue = withNull.items.find((item) => item.type === "coal_plant").value;
  withNull.items.find((item) => item.type === "coal_plant").value = null;
  const nullRow = rowFor(buildResourceCatalog(withNull, sources), "coal_plant");
  assert.equal(nullRow.knownCount, independentlySummarize(production, "coal_plant").knownCount - 1);
  assert.equal(nullRow.nullCount, 1);
  assert.equal(nullRow.mappedSum, null);
  assert.ok(renderResourceCatalog(withNull, sources).includes("合计暂不可用；1 条记录暂无数据"));

  const withZero = clone();
  withZero.items.find((item) => item.type === "coal_plant").value = 0;
  const zeroRow = rowFor(buildResourceCatalog(withZero, sources), "coal_plant");
  assert.equal(zeroRow.zeroCount, 1);
  assert.equal(zeroRow.knownCount, zeroRow.itemCount);
  assert.equal(zeroRow.nullCount, 0);
  assert.equal(zeroRow.mappedSum, independentlySummarize(production, "coal_plant").mappedSum - originalValue);
  const markup = renderResourceCatalog(withZero, sources).match(/<tr class="resource-catalog-item" data-resource-row="coal_plant"[\s\S]*?<\/tr>/)?.[0];
  assert.ok(markup.includes('data-zero-count="1"'));
  assert.ok(markup.includes(`data-mapped-sum-value="${zeroRow.mappedSum}"`));
  assert.ok(!markup.includes("mapped-sum=null"));
});

test("units stay isolated by type and mismatched item units are rejected", () => {
  const changed = clone();
  changed.types.find((type) => type.id === "coal_plant").unit = "GWh";
  const model = buildResourceCatalog(changed, sources);
  assert.equal(rowFor(model, "coal_plant").unit, "GWh");
  assert.equal(rowFor(model, "coal_plant").mappedSum, independentlySummarize(production, "coal_plant").mappedSum);
  assert.equal(rowFor(model, "gas_plant").unit, "MW");
  assert.equal(rowFor(model, "mineral_deposit").mappedSum, null);
  assert.equal(Object.hasOwn(model, "mappedSum"), false);
  const mismatch = clone();
  mismatch.items.find((item) => item.type === "coal_plant").unit = "GWh";
  assert.throws(() => buildResourceCatalog(mismatch, sources), /unit does not match MW/);
});

test("renderer lists seven unique rows with real definitions, counts, caveats, sources and Energy actions", () => {
  const html = renderResourceCatalog(production, sources, "#state=710000&page=resources");
  const model = buildResourceCatalog(production, sources);
  assert.equal((html.match(/data-resource-row=/g) || []).length, 7);
  assert.equal((html.match(/<tr class="resource-catalog-item"/g) || []).length, 7);
  assert.equal((html.match(/data-resource-link=/g) || []).length, 7);
  assert.equal((html.match(/data-resource-source=/g) || []).length, 7);
  for (const row of model.rows) {
    const markup = html.match(new RegExp(`<tr class="resource-catalog-item" data-resource-row="${row.id}"[\\s\\S]*?<\\/tr>`))?.[0];
    assert.ok(markup, row.id);
    assert.ok(markup.includes(row.name));
    if (row.unit) {
      assert.ok(markup.includes(`WRI v1.3.0 中国${row.name}记录`));
      assert.ok(markup.includes(`达到 ${row.min_value} MW`));
      assert.ok(markup.includes("容量与发电量分别阅读"));
      assert.ok(markup.includes("燃料与位置可能为估计"));
      assert.ok(markup.includes("运行状态未经中国官方核验"));
    } else {
      assert.ok(markup.includes("USGS MRDS 中国矿床与地点记录"));
      assert.ok(markup.includes("不代表运营矿山或产量"));
    }
    assert.ok(markup.includes(`data-item-count="${row.itemCount}"`));
    assert.ok(markup.includes(`data-known-count="${row.knownCount}"`));
    assert.ok(markup.includes(`data-null-count="${row.nullCount}"`));
    assert.ok(markup.includes(`data-resource-source="${row.source}"`));
    assert.ok(markup.includes(`href="${row.sourceDetails.homepage}" target="_blank" rel="noopener"`));
    assert.ok(markup.includes(row.sourceDetails.title) && markup.includes(row.sourceDetails.description));
    assert.ok(markup.includes(`data-resource-link="${row.id}"`));
  }
  assert.ok(html.includes("合计只针对当前记录"));
  assert.ok(html.includes("不代表矿山产量"));
  assert.ok(html.includes("暂缺数值时不计算合计"));
  assert.ok(html.includes('data-mapped-sum="null"'));
});

test("resource hrefs reuse existing advisor/filter keys and preserve complex core/extension state", () => {
  const input = "#lens=gdp&city=ne-1159151385&state=710000&at=4094,2633,1.5&advisor=explorer&layers=roads,rail&view=city&section=economy&band=0.2,0.8&filter=wind%401000&page=resources";
  const before = new URLSearchParams(input.slice(1));
  for (const type of production.types) {
    const href = resourceCatalogHref(type, input), after = new URLSearchParams(href.slice(1));
    assert.equal(after.get("advisor"), "energy");
    assert.equal(after.get("filter"), type.unit === "MW" ? `${type.id}@${type.min_value}` : type.id);
    assert.equal(after.has("page"), false);
    for (const key of ["lens", "city", "state", "at", "layers", "view", "section", "band"]) assert.equal(after.get(key), before.get(key), key);
  }
  assert.equal(resourceCatalogHref(production.types[0]), "#advisor=energy&filter=coal_plant%40500");
  assert.equal(resourceCatalogHref(production.types.at(-1), "#page=resources&page=sources"), "#advisor=energy&filter=mineral_deposit");
  assert.equal(resourceCatalogHref({ id: "coal_plant", unit: "MW", min_value: 750 }), "#advisor=energy&filter=coal_plant");
  for (const invalid of [null, {}, { id: "../coal" }, { id: "coal_plant\"><img" }]) {
    assert.throws(() => resourceCatalogHref(invalid), /Invalid resource catalogue/);
  }
});

test("invalid registries, duplicate identities, unknown references and non-finite values fail closed", () => {
  assert.throws(() => buildResourceCatalog(null, sources), /expected types and items/);
  const short = clone(); short.types.pop();
  assert.throws(() => buildResourceCatalog(short, sources), /exactly seven/);
  const duplicate = clone(); duplicate.types[1].id = duplicate.types[0].id;
  assert.throws(() => buildResourceCatalog(duplicate, sources), /duplicate type id/);
  const unknownType = clone(); unknownType.items[0].type = "not_registered";
  assert.throws(() => buildResourceCatalog(unknownType, sources), /unknown type/);
  const unknownSource = clone(); unknownSource.types[0].source = "not_registered";
  assert.throws(() => buildResourceCatalog(unknownSource, sources), /unknown source/);
  const wrongSource = clone(); wrongSource.items[0].source = "wri_power";
  assert.throws(() => buildResourceCatalog(wrongSource, sources), /source does not match/);
  const infinite = clone(); infinite.items[0].value = Infinity;
  assert.throws(() => buildResourceCatalog(infinite, sources), /null or a finite number/);
  const duplicateItem = clone(); duplicateItem.items[1].id = duplicateItem.items[0].id;
  assert.throws(() => buildResourceCatalog(duplicateItem, sources), /duplicate item id/);
});

test("renderer escapes malicious type and source content", () => {
  const changed = clone(), changedSources = structuredClone(sources);
  changed.types[0].name = `<img src=x onerror="alert('x')">`;
  changedSources.find((source) => source.id === "wri_power").title = `WRI\"><script>alert("x")</script>`;
  const html = renderResourceCatalog(changed, changedSources);
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("<script>alert"), false);
  assert.ok(html.includes("&lt;img src=x"));
  assert.ok(html.includes("WRI&quot;&gt;&lt;script&gt;"));
});

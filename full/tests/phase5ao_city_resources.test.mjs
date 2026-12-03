import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cityFootprint, cityResources, mappedResourceSubtotals } from "../web/js/ext/cityView/cityResources.js";

const cities = JSON.parse(await readFile(new URL("../web/data/cities.json", import.meta.url), "utf8"));
const resources = JSON.parse(await readFile(new URL("../web/data/resources.json", import.meta.url), "utf8"));
const byId = (id) => cities.find((city) => city.id === id);

test("production exact-cell association covers 61 cities, including six in Nanjing and two in Shanghai", () => {
  const covered = cities.filter((city) => cityResources(city, resources).length > 0);
  assert.equal(covered.length, 61);
  const nanjing = cityResources(byId("ne-1159151385"), resources);
  assert.equal(nanjing.length, 6);
  assert.ok(nanjing.every((site) => site.cell === 8635 && site.item.cell === 8635));
  assert.deepEqual(nanjing.map((site) => site.index), [1194, 1589, 1613, 387, 598, 659]);
  assert.deepEqual(nanjing.map((site) => site.value), [2060, 780, 700, null, null, null]);
  const shanghai = cityResources(byId("ne-1159151605"), resources);
  assert.equal(shanghai.length, 2);
  assert.ok(shanghai.every((site) => site.cell === 8885));
  assert.deepEqual(shanghai.map((site) => site.index), [1247, 1598]);
});

test("every retained row preserves identity, source fields, unit, province, cell and original production index", () => {
  for (const city of cities) {
    for (const site of cityResources(city, resources)) {
      assert.equal(site.item, resources.items[site.index]);
      assert.equal(site.id, site.item.id);
      assert.equal(site.type, site.item.type);
      assert.equal(site.name, site.item.name);
      assert.equal(site.source, site.item.source);
      assert.equal(site.value, site.item.value);
      assert.equal(site.unit, site.resourceType.unit);
      assert.equal(site.detail, site.item.detail);
      assert.equal(site.province, site.item.province_id);
      assert.ok(cityFootprint(city).includes(site.cell));
    }
  }
});

test("a valid footprint always includes its own cell and never uses string, negative or fractional cells", () => {
  assert.deepEqual(cityFootprint({ cell: 8, footprint: [4, 8, 4] }), [4, 8]);
  assert.deepEqual(cityFootprint({ cell: 8, footprint: [] }), [8]);
  assert.deepEqual(cityFootprint({ cell: 8 }), [8]);
  assert.deepEqual(cityFootprint({ cell: 8, footprint: [-1, 1.5, "4", null] }), [8]);
  assert.deepEqual(cityFootprint({ cell: null, footprint: [-1, "4"] }), []);
});

test("only exact footprint membership is accepted; province, cbsa and neighbouring cells cannot fabricate membership", () => {
  const city = { id: "city", cell: 10, footprint: [11], province_id: "320000" };
  const fixture = {
    types: [{ id: "mineral_deposit", category: "mineral", unit: null }],
    items: [
      { id: "own", cell: 10, type: "mineral_deposit", province_id: "430000", cbsa: null, value: null },
      { id: "footprint", cell: 11, type: "mineral_deposit", province_id: "430000", cbsa: null, value: null },
      { id: "same-province", cell: 12, type: "mineral_deposit", province_id: "320000", cbsa: null, value: null },
      { id: "tagged-but-outside", cell: 13, type: "mineral_deposit", province_id: "320000", cbsa: "city", value: null },
      { id: "string-cell", cell: "10", type: "mineral_deposit", province_id: "320000", cbsa: null, value: null },
    ],
  };
  assert.deepEqual(cityResources(city, fixture).map((site) => site.id), ["own", "footprint"]);
  assert.deepEqual(cityResources({ id: "empty", cell: 99, footprint: [99] }, resources), []);
  assert.deepEqual(cityResources(byId("ne-1159151215"), resources), []);
  assert.deepEqual(cityResources(city, null), []);
});

test("category and descending value ordering puts null last with original-index stable ties, never treating null as zero", () => {
  const types = [
    { id: "coal", category: "energy", unit: "MW" }, { id: "gas", category: "energy", unit: "MW" },
    { id: "mineral", category: "mineral", unit: null }, { id: "crop", category: "agri", unit: "tons" },
  ];
  const item = (id, type, value, cell = 10) => ({ id, type, value, cell, source: type === "mineral" ? "usgs_mrds" : "wri_power" });
  const fixture = { types, items: [
    item("mineral-null", "mineral", null), item("gas-700-a", "gas", 700), item("coal-2060", "coal", 2060),
    item("gas-null", "gas", null), item("agri-9999", "crop", 9999), item("gas-700-b", "gas", 700, 11),
    item("mineral-zero", "mineral", 0),
  ] };
  const rows = cityResources({ cell: 10, footprint: [11] }, fixture);
  assert.deepEqual(rows.map((row) => row.id), ["coal-2060", "gas-700-a", "gas-700-b", "gas-null", "mineral-zero", "mineral-null", "agri-9999"]);
  assert.equal(rows.find((row) => row.id === "mineral-zero").value, 0);
  assert.equal(rows.find((row) => row.id === "mineral-null").value, null);
});

test("WRI mapped-subset totals are grouped by identical type and MW unit and exclude every null/MRDS value", () => {
  const rows = cityResources(byId("ne-1159151385"), resources);
  assert.deepEqual(mappedResourceSubtotals(rows), [
    { type: "coal_plant", name: "燃煤电厂", unit: "MW", value: 2060, count: 1 },
    { type: "gas_plant", name: "燃气电厂", unit: "MW", value: 1480, count: 2 },
  ]);
  const mixed = [
    { item: { type: "gas", source: "wri_power", value: 10 }, resourceType: { name: "Gas", unit: "MW" } },
    { item: { type: "gas", source: "wri_power", value: null }, resourceType: { name: "Gas", unit: "MW" } },
    { item: { type: "gas", source: "wri_power", value: 20 }, resourceType: { name: "Gas", unit: "GW" } },
    { item: { type: "mineral", source: "usgs_mrds", value: 50 }, resourceType: { name: "MRDS", unit: "MW" } },
  ];
  assert.deepEqual(mappedResourceSubtotals(mixed), [{ type: "gas", name: "Gas", unit: "MW", value: 10, count: 1 }]);
});

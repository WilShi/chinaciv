import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPLORER_PAGE_SIZE, EXPLORER_STORAGE_KEY, NUMERIC_OPERATORS, TEXT_OPERATORS, buildExplorerModel, defaultExplorerState,
  explorerSchema, formatExplorerValue, getExplorerField, paginateExplorerRows, persistExplorerState, restoreExplorerState,
  sanitizeExplorerState, selectExplorerRows, sortExplorerRows, validateExplorerFilter,
} from "../web/js/ext/advisors/explorerCore.js";

const load = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = () => buildExplorerModel({
  states: load("states"), cities: load("cities"), adminAreas: load("admin_areas"), resources: load("resources"),
  infrastructure: load("infrastructure"), disasters: load("disasters"),
});
const ids = (rows) => rows.map((row) => row.id);

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function fixtureLevel() {
  const fields = [
    { key: "name", label: "名称", type: "text" }, { key: "n", label: "数值", type: "number" },
    { key: "t", label: "文本", type: "text" },
  ];
  const source = [
    ["negative", -1, "Beta"], ["zero", 0, "Alpha"], ["two", 2, "Beta Alpha"],
    ["two-tie", 2, "alphabet"], ["null", null, null],
  ];
  return { fields, rows: source.map(([id, n, t], sourceIndex) => ({ id, name: id, sourceIndex, v: { name: id, n, t }, search: `${id} ${t || ""}`.toLowerCase() })) };
}

test("production model exposes exact levels and real fields without county statistical fabrication", () => {
  const model = production();
  assert.deepEqual(model.order, ["states", "cities", "prefectures", "counties", "power", "deposits", "airports", "earthquakes"]);
  assert.deepEqual(Object.fromEntries(model.order.map((id) => [id, model.levels[id].rows.length])), {
    states: 34, cities: 80, prefectures: 333, counties: 2819, power: 852, deposits: 1053, airports: 585, earthquakes: 851,
  });
  for (const level of Object.values(model.levels)) for (const definition of level.fields) {
    assert.ok(definition.label && definition.source && definition.year && definition.scope, `${level.id}.${definition.key}`);
    assert.ok(["text", "number"].includes(definition.type));
    assert.equal(typeof definition.unit, "string");
  }
  const counties = model.levels.counties.rows;
  assert.ok(counties.every((row) => row.v.population === null && row.v.gdp === null && row.v.land_km2 === null));
  assert.equal(model.levels.prefectures.rows.find((row) => row.id === "460300").v.cell, null);
  assert.equal(model.levels.states.rows.find((row) => row.id === "110000").v.population, load("states").find((row) => row.adcode === "110000").population);
  assert.equal(model.levels.cities.rows.find((row) => row.id === "ne-1159151605").v.official_gdp, 5392700);
});

test("real zero and null remain distinct in values, formatting and both sort directions", () => {
  const model = production();
  const shanghai = model.levels.cities.rows.find((row) => row.id === "ne-1159151605");
  assert.equal(shanghai.v.scalerank, 0);
  assert.equal(formatExplorerValue(0, getExplorerField(model.levels.cities, "scalerank")), "0");
  assert.equal(formatExplorerValue(null, getExplorerField(model.levels.cities, "official_gdp")), "null / 未覆盖");
  const level = fixtureLevel(), numeric = getExplorerField(level, "n");
  assert.deepEqual(ids(sortExplorerRows(level.rows, numeric, "asc")), ["negative", "zero", "two", "two-tie", "null"]);
  assert.deepEqual(ids(sortExplorerRows(level.rows, numeric, "desc")), ["two", "two-tie", "zero", "negative", "null"]);
  assert.deepEqual(ids(sortExplorerRows(level.rows, numeric, "desc")), ids(sortExplorerRows(level.rows, numeric, "desc")));
});

test("all numeric operators are strict, finite and exclude null rather than converting it to zero", () => {
  assert.deepEqual(NUMERIC_OPERATORS, [">", ">=", "<", "<=", "=", "!="]);
  const level = fixtureLevel();
  const run = (op, value) => ids(selectExplorerRows(level, { query: "", filter: { field: "n", op, value }, sort: { field: "name", direction: "asc" } })).sort();
  assert.deepEqual(run(">", 0), ["two", "two-tie"]);
  assert.deepEqual(run(">=", 2), ["two", "two-tie"]);
  assert.deepEqual(run("<", 0), ["negative"]);
  assert.deepEqual(run("<=", 0), ["negative", "zero"]);
  assert.deepEqual(run("=", 0), ["zero"]);
  assert.deepEqual(run("!=", 0), ["negative", "two", "two-tie"]);
  for (const value of ["", " ", "abc", "Infinity", "NaN", "0x10", "1,2"]) {
    assert.equal(validateExplorerFilter(level, { field: "n", op: ">", value }).ok, false, value);
  }
  assert.equal(validateExplorerFilter(level, { field: "n", op: "contains", value: "1" }).ok, false);
  assert.equal(validateExplorerFilter(level, { field: "missing", op: ">", value: "1" }).ok, false);
});

test("text =, != and contains use established normalization and never compare null as empty text", () => {
  assert.deepEqual(TEXT_OPERATORS, ["=", "!=", "contains"]);
  const level = fixtureLevel();
  const run = (op, value) => ids(selectExplorerRows(level, { query: "", filter: { field: "t", op, value }, sort: { field: "name", direction: "asc" } })).sort();
  assert.deepEqual(run("contains", " ＡＬＰＨＡ， "), ["two", "two-tie", "zero"]);
  assert.deepEqual(run("=", "ALPHA"), ["zero"]);
  assert.deepEqual(run("!=", "ALPHA"), ["negative", "two", "two-tie"]);
  assert.equal(validateExplorerFilter(level, { field: "t", op: "contains", value: "" }).ok, false);
  assert.equal(validateExplorerFilter(level, { field: "t", op: ">", value: "Alpha" }).ok, false);
});

test("Chinese, English, aliases, abbreviations and adcodes use NFKC punctuation-aware search", () => {
  const model = production();
  const search = (levelId, query) => {
    const level = model.levels[levelId];
    return ids(selectExplorerRows(level, { query, filter: null, sort: { field: "name", direction: "asc" } }));
  };
  assert.ok(search("cities", " ＳＨＥＮＺＨＥＮ， ").includes("ne-1159151215"));
  assert.deepEqual(search("states", "GD"), ["440000"]);
  assert.deepEqual(search("prefectures", "南京市"), ["320100"]);
  assert.deepEqual(search("counties", "110101"), ["110101"]);
});

test("pagination is bounded, deterministic and clamps restored pages to filtered results", () => {
  const model = production(), counties = model.levels.counties;
  assert.equal(EXPLORER_PAGE_SIZE, 100);
  const first = paginateExplorerRows(counties.rows, 1);
  assert.equal(first.pageRows.length, 100);
  assert.equal(first.totalPages, 29);
  const last = paginateExplorerRows(counties.rows, 999);
  assert.equal(last.page, 29);
  assert.equal(last.pageRows.length, 19);
  assert.deepEqual(ids(last.pageRows), ids(counties.rows.slice(2800)));
  const empty = paginateExplorerRows([], 4);
  assert.deepEqual(empty, { page: 1, totalPages: 1, pageRows: [], start: 0, end: 0 });
});

test("versioned storage restores legal level, columns, query, filter, sort and page", () => {
  const model = production(), storage = memoryStorage();
  const state = {
    level: "cities", query: "ＳＨＡＮＧＨＡＩ", columns: ["name", "scalerank", "official_gdp"],
    filter: { field: "population", op: ">=", value: 1000000 }, sort: { field: "official_gdp", direction: "desc" }, page: 2,
  };
  assert.equal(persistExplorerState(storage, model, state), true);
  const restored = restoreExplorerState(storage, model);
  assert.equal(restored.status, "restored");
  assert.deepEqual(restored.state, state);
  const payload = JSON.parse(storage.getItem(EXPLORER_STORAGE_KEY));
  assert.equal(payload.version, 1);
  assert.equal(payload.schema, explorerSchema(model));
});

test("corrupt, wrong-version and changed-schema storage is cleared instead of executed or partially trusted", () => {
  const model = production(), storage = memoryStorage();
  for (const raw of ["{broken", "null", JSON.stringify({ version: 999, state: defaultExplorerState(model) })]) {
    storage.setItem(EXPLORER_STORAGE_KEY, raw);
    const restored = restoreExplorerState(storage, model);
    assert.equal(restored.status, "cleared");
    assert.deepEqual(restored.state, defaultExplorerState(model));
    assert.equal(storage.getItem(EXPLORER_STORAGE_KEY), null);
  }
  persistExplorerState(storage, model, defaultExplorerState(model));
  const changed = buildExplorerModel({ states: load("states").slice(1) });
  assert.equal(restoreExplorerState(storage, changed).status, "cleared");
  assert.equal(storage.getItem(EXPLORER_STORAGE_KEY), null);
});

test("schema-valid but illegal settings repair to known fields and deterministic column order", () => {
  const model = production();
  const checked = sanitizeExplorerState(model, {
    level: "missing", query: 42, columns: ["gdp", "unknown", "gdp"], filter: { field: "population", op: ">", value: "bad" },
    sort: { field: "script", direction: "sideways" }, page: -4,
  });
  assert.equal(checked.repaired, true);
  assert.deepEqual(checked.state, { ...defaultExplorerState(model), columns: ["name", "gdp"] });
  const injected = sanitizeExplorerState(model, { ...defaultExplorerState(model), query: "<img src=x onerror=alert(1)>" });
  assert.equal(injected.state.query, "<img src=x onerror=alert(1)>");
  assert.equal(typeof injected.state.query, "string");
});

test("unavailable storage degrades to a usable in-memory default", () => {
  const model = production();
  const storage = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  assert.equal(restoreExplorerState(storage, model).status, "unavailable");
  assert.equal(persistExplorerState(storage, model, defaultExplorerState(model)), false);
});

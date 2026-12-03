import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPLORER_PAGE_SIZE, buildExplorerModel, defaultExplorerState, getExplorerField, paginateExplorerRows, selectExplorerRows,
} from "../web/js/ext/advisors/explorerCore.js";
import { EXPLORER_CHART_GEOMETRY, buildExplorerChartModel } from "../web/js/ext/advisors/explorerChart.js";

const load = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = () => buildExplorerModel({
  states: load("states"), cities: load("cities"), adminAreas: load("admin_areas"), resources: load("resources"),
  infrastructure: load("infrastructure"), disasters: load("disasters"),
});
const stateFor = (extra = {}) => ({ query: "", columns: ["name", "x", "y"], filter: null, sort: { field: "name", direction: "asc" }, page: 1, ...extra });
const ids = (points) => points.map((point) => point.id);
const field = (key, type = "number") => ({
  key, label: key === "name" ? "名称" : `字段 ${key}`, type, path: key, unit: type === "number" ? "单位" : "",
  source: `来源 ${key}`, year: "2024", scope: `范围 ${key}`, pct: false,
});

function fixtureLevel(source = null) {
  const rows = source || [
    { id: "negative", name: "负值", x: -2, y: 4 },
    { id: "zero", name: "真实零", x: 0, y: 0 },
    { id: "positive", name: "正值", x: 2, y: 4 },
    { id: "negative-y", name: "负 Y", x: 3, y: -5 },
    { id: "null", name: "空值", x: null, y: 4 },
    { id: "nan", name: "NaN", x: NaN, y: 4 },
    { id: "infinity", name: "Infinity", x: Infinity, y: 4 },
    { id: "negative-infinity", name: "-Infinity", x: -Infinity, y: 4 },
    { id: 'xss-\"><script>alert(1)</script>', name: '<img data-phase5ax-xss src=x onerror="window.__phase5axXss=true">', x: 8, y: 16 },
  ];
  return {
    id: "fixture", fields: [field("name", "text"), field("x"), field("y")],
    rows: rows.map((row, sourceIndex) => ({
      id: row.id, name: row.name, sourceIndex, search: `${row.id} ${row.name}`.toLowerCase(),
      v: { name: row.name, x: row.x, y: row.y },
    })),
  };
}

function assertFiniteGeometry(model) {
  for (const point of model.points) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
    assert.ok(Number.isFinite(point.cx) && Number.isFinite(point.cy), JSON.stringify(point));
    assert.ok(point.cx >= model.geometry.left && point.cx <= model.geometry.right);
    assert.ok(point.cy >= model.geometry.top && point.cy <= model.geometry.bottom);
  }
  for (const axis of [model.xAxis, model.yAxis]) if (axis) {
    assert.ok(axis.domain.every(Number.isFinite));
    assert.ok(axis.rawDomain.every(Number.isFinite));
    assert.equal(axis.ticks.length, 5);
    for (const tick of axis.ticks) {
      assert.ok(Number.isFinite(tick.value) && Number.isFinite(tick.transformedValue) && Number.isFinite(tick.position));
      assert.ok(Number.isFinite(tick.ratio) && tick.ratio >= 0 && tick.ratio <= 1);
    }
  }
}

test("production default model uses every selected row, real schema metadata, exact counts and stable IDs", () => {
  const model = production(), level = model.levels.states, state = defaultExplorerState(model, "states");
  const selected = selectExplorerRows(level, state), chart = buildExplorerChartModel(level, state);
  assert.equal(chart.total, 34); assert.equal(chart.points.length, 31); assert.equal(chart.excluded.rows, 3);
  assert.deepEqual(chart.excluded.x, { missing: 3, null: 3, nonFinite: 0, zero: 0, negative: 0 });
  assert.deepEqual(chart.excluded.y, chart.excluded.x);
  assert.deepEqual(ids(chart.points), selected.filter((row) => Number.isFinite(row.v.population) && Number.isFinite(row.v.gdp)).map((row) => row.id));
  assert.equal(chart.xField, getExplorerField(level, "population")); assert.equal(chart.yField, getExplorerField(level, "gdp"));
  assert.equal(chart.points[0].id, "340000"); assert.equal(chart.points[0].x, 61027171); assert.equal(chart.points[0].y, 5064670);
  assert.equal(chart.xAxis.source, "指定历史缓存表（普查口径）"); assert.equal(chart.xAxis.year, "2020");
  assert.match(chart.yAxis.scope, /不向其他城市或县级复制/); assertFiniteGeometry(chart);
});

test("production Shanghai sample retains Chinese identity, stable Natural Earth ID, exact zero and source units", () => {
  const model = production(), level = model.levels.cities;
  const state = { ...defaultExplorerState(model, "cities"), query: " ＳＨＡＮＧＨＡＩ， " };
  const chart = buildExplorerChartModel(level, state, { x: "scalerank", y: "official_gdp" });
  assert.equal(chart.total, 1); assert.equal(chart.status, "single");
  assert.deepEqual(chart.points.map(({ id, name, x, y }) => ({ id, name, x, y })), [
    { id: "ne-1159151605", name: "上海", x: 0, y: 5392700 },
  ]);
  assert.equal(chart.excluded.rows, 0); assert.equal(chart.excluded.x.zero, 1);
  assert.equal(chart.xAxis.unit, "等级"); assert.equal(chart.yAxis.unit, "百万 CNY");
  assert.equal(chart.yAxis.source, "NBS《中国统计年鉴2025》C25-02"); assert.equal(chart.yAxis.year, "2024");
  assertFiniteGeometry(chart);
});

test("production all-null county statistics and no-number MRDS level remain explicit without fabrication", () => {
  const model = production(), county = buildExplorerChartModel(model.levels.counties, defaultExplorerState(model, "counties"));
  assert.equal(county.total, 2819); assert.equal(county.points.length, 0); assert.equal(county.excluded.rows, 2819);
  assert.equal(county.status, "all-missing"); assert.equal(county.excluded.y.missing, 2819); assert.equal(county.xAxis, null);
  const deposits = buildExplorerChartModel(model.levels.deposits, defaultExplorerState(model, "deposits"));
  assert.equal(deposits.total, 1053); assert.equal(deposits.numericFields.length, 0); assert.equal(deposits.status, "unavailable");
  assert.equal(deposits.xField, null); assert.equal(deposits.yField, null); assert.equal(deposits.excluded.rows, 0);
  assert.deepEqual(deposits.excluded.x, { missing: 0, null: 0, nonFinite: 0, zero: 0, negative: 0 });
});

test("linear keeps real zero and negatives while null, NaN and both infinities are excluded and counted", () => {
  const level = fixtureLevel(), state = stateFor({ sort: { field: "x", direction: "asc" } });
  const selected = selectExplorerRows(level, state), chart = buildExplorerChartModel(level, state, { x: "x", y: "y" });
  assert.equal(chart.scale, "linear"); assert.equal(chart.total, 9); assert.equal(chart.points.length, 5); assert.equal(chart.excluded.rows, 4);
  assert.deepEqual(ids(chart.points), selected.filter((row) => Number.isFinite(row.v.x) && Number.isFinite(row.v.y)).map((row) => row.id));
  assert.ok(ids(chart.points).includes("negative") && ids(chart.points).includes("zero") && ids(chart.points).includes("negative-y"));
  assert.equal(chart.points.find((point) => point.id === "zero").x, 0);
  assert.equal(chart.points.find((point) => point.id === "negative-y").y, -5);
  assert.deepEqual(chart.excluded.x, { missing: 4, null: 1, nonFinite: 3, zero: 1, negative: 1 });
  assert.deepEqual(chart.excluded.y, { missing: 0, null: 0, nonFinite: 0, zero: 1, negative: 1 });
  assertFiniteGeometry(chart);
});

test("log includes only strictly positive pairs and separately counts real zero and negative exclusions without transforms", () => {
  const level = fixtureLevel(), state = stateFor({ sort: { field: "x", direction: "asc" } });
  const chart = buildExplorerChartModel(level, state, { x: "x", y: "y", scale: "log" });
  assert.equal(chart.scale, "log"); assert.equal(chart.points.length, 2); assert.equal(chart.excluded.rows, 7);
  assert.deepEqual(ids(chart.points), ["positive", 'xss-\"><script>alert(1)</script>']);
  assert.equal(chart.points[0].x, 2); assert.equal(chart.points[1].y, 16);
  assert.equal(chart.excluded.x.zero, 1); assert.equal(chart.excluded.x.negative, 1);
  assert.equal(chart.excluded.y.zero, 1); assert.equal(chart.excluded.y.negative, 1);
  assert.ok(!ids(chart.points).includes("zero") && !ids(chart.points).includes("negative") && !ids(chart.points).includes("negative-y"));
  assertFiniteGeometry(chart);
  const noPositive = buildExplorerChartModel(level, state, { x: "x", y: "y", scale: "log" });
  assert.ok(noPositive.points.every((point) => point.x > 0 && point.y > 0));
});

test("illegal or missing fields and scale safely fall back to actual numeric schema fields", () => {
  const chart = buildExplorerChartModel(fixtureLevel(), stateFor(), { x: "name", y: "missing", scale: "bogus" });
  assert.equal(chart.xField.key, "x"); assert.equal(chart.yField.key, "y"); assert.equal(chart.scale, "linear");
  const oneField = fixtureLevel(); oneField.fields = oneField.fields.filter((item) => item.key !== "y");
  const same = buildExplorerChartModel(oneField, stateFor(), { x: "bad", y: "bad" });
  assert.equal(same.xField.key, "x"); assert.equal(same.yField.key, "x"); assertFiniteGeometry(same);
});

test("empty, all-null, single-point and all-identical models have distinct explicit finite states", () => {
  const empty = buildExplorerChartModel(fixtureLevel([]), stateFor());
  assert.equal(empty.status, "empty"); assert.equal(empty.total, 0); assert.equal(empty.points.length, 0);
  const allNull = buildExplorerChartModel(fixtureLevel([{ id: "null", name: "空", x: null, y: null }]), stateFor());
  assert.equal(allNull.status, "all-missing"); assert.equal(allNull.excluded.rows, 1);
  const single = buildExplorerChartModel(fixtureLevel([{ id: "one", name: "一", x: 0, y: -2 }]), stateFor());
  assert.equal(single.status, "single"); assert.equal(single.points[0].x, 0); assert.equal(single.points[0].y, -2);
  assertFiniteGeometry(single);
  const constant = buildExplorerChartModel(fixtureLevel([
    { id: "a", name: "甲", x: 7, y: 7 }, { id: "b", name: "乙", x: 7, y: 7 },
  ]), stateFor());
  assert.equal(constant.status, "constant"); assert.equal(constant.xAxis.constant, true); assert.equal(constant.yAxis.constant, true);
  assert.ok(constant.points.every((point) => point.cx === constant.points[0].cx && point.cy === constant.points[0].cy));
  assertFiniteGeometry(constant);
  const extreme = buildExplorerChartModel(fixtureLevel([
    { id: "low", name: "低", x: -1e308, y: Number.MAX_VALUE }, { id: "high", name: "高", x: 1e308, y: Number.MAX_VALUE },
  ]), stateFor());
  assertFiniteGeometry(extreme);
});

test("all filtered and sorted results cross the 100-row table page without mutating page or row order", () => {
  const source = Array.from({ length: 305 }, (_, index) => ({
    id: `row-${String(index).padStart(3, "0")}`, name: `记录 ${index}`, x: index % 20, y: index + 1,
  }));
  const level = fixtureLevel(source);
  const state = stateFor({ query: "row", filter: { field: "x", op: ">=", value: 5 }, sort: { field: "x", direction: "desc" }, page: 2 });
  const selected = selectExplorerRows(level, state), page = paginateExplorerRows(selected, state.page);
  const chart = buildExplorerChartModel(level, state, { x: "x", y: "y" });
  assert.ok(selected.length > 200); assert.equal(page.pageRows.length, EXPLORER_PAGE_SIZE);
  assert.equal(chart.total, selected.length); assert.equal(chart.points.length, selected.length);
  assert.deepEqual(ids(chart.points), selected.map((row) => row.id)); assert.equal(state.page, 2);
  assert.deepEqual(chart.points.map((point) => point.sourceIndex), selected.map((row) => row.sourceIndex));
  assertFiniteGeometry(chart);
});

test("field and linear/log switches change real geometry while preserving original point values and stable IDs", () => {
  const level = fixtureLevel([
    { id: "a", name: "甲", x: 1, y: 10 }, { id: "b", name: "乙", x: 2, y: 100 }, { id: "c", name: "丙", x: 100, y: 1000 },
  ]);
  const state = stateFor({ sort: { field: "x", direction: "asc" } }), linear = buildExplorerChartModel(level, state, { x: "x", y: "y" });
  const logarithmic = buildExplorerChartModel(level, state, { x: "x", y: "y", scale: "log" });
  assert.notDeepEqual(linear.points.map((point) => [point.cx, point.cy]), logarithmic.points.map((point) => [point.cx, point.cy]));
  assert.deepEqual(logarithmic.points.map((point) => [point.id, point.x, point.y]), [["a", 1, 10], ["b", 2, 100], ["c", 100, 1000]]);
  const xAsY = buildExplorerChartModel(level, state, { x: "y", y: "x" });
  assert.notDeepEqual(linear.points.map((point) => point.cx), xAsY.points.map((point) => point.cx));
});

test("XSS-shaped names and stable IDs remain inert strings in the pure audit model", () => {
  const chart = buildExplorerChartModel(fixtureLevel(), stateFor(), { x: "x", y: "y" });
  const point = chart.points.find((item) => item.id.startsWith("xss-"));
  assert.equal(point.id, 'xss-\"><script>alert(1)</script>');
  assert.equal(point.name, '<img data-phase5ax-xss src=x onerror="window.__phase5axXss=true">');
  assert.equal(typeof point.name, "string"); assert.equal(chart.geometry, EXPLORER_CHART_GEOMETRY);
});

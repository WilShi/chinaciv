import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildExplorerModel, defaultExplorerState, selectExplorerRows } from "../web/js/ext/advisors/explorerCore.js";
import {
  EXPLORER_CHART_COLOUR_STOPS, EXPLORER_CHART_RADIUS, buildExplorerChartModel, interpolateExplorerColour,
} from "../web/js/ext/advisors/explorerChart.js";

const load = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = () => buildExplorerModel({
  states: load("states"), cities: load("cities"), adminAreas: load("admin_areas"), resources: load("resources"),
  infrastructure: load("infrastructure"), disasters: load("disasters"),
});
const field = (key, type = "number") => ({ key, label: `字段 ${key}`, type, unit: type === "number" ? "单位" : "", source: `来源 ${key}`, year: "2024", scope: `范围 ${key}` });
const stateFor = (extra = {}) => ({ query: "", columns: ["name", "x", "y", "s", "c"], filter: null, sort: { field: "name", direction: "asc" }, page: 1, ...extra });
function fixture(rows) {
  return {
    id: "fixture", fields: [field("name", "text"), ...["x", "y", "s", "c"].map((key) => field(key))],
    rows: rows.map((row, sourceIndex) => ({ id: row.id, name: row.name, sourceIndex, search: `${row.id} ${row.name}`.toLowerCase(), v: { ...row } })),
  };
}
function finiteEncoding(model) {
  for (const point of model.points) {
    assert.ok(Number.isFinite(point.radius) && point.radius >= EXPLORER_CHART_RADIUS.none && point.radius <= EXPLORER_CHART_RADIUS.max, JSON.stringify(point));
    assert.match(point.color, /^#[0-9a-f]{6}$/);
  }
  for (const encoding of Object.values(model.encoding)) {
    if (encoding.rawDomain) assert.ok(encoding.rawDomain.every(Number.isFinite));
    assert.ok(encoding.radii.every((value) => Number.isFinite(value) && value >= EXPLORER_CHART_RADIUS.none && value <= EXPLORER_CHART_RADIUS.max));
    assert.ok(encoding.colors.every((value) => /^#[0-9a-f]{6}$/.test(value)));
  }
}

test("production Shanghai keeps stable ID, exact zero/negative-safe raw encoding values, units and none fallback", () => {
  const explorer = production(), level = explorer.levels.cities;
  const state = { ...defaultExplorerState(explorer, "cities"), query: " ＳＨＡＮＧＨＡＩ， " };
  const chart = buildExplorerChartModel(level, state, { x: "scalerank", y: "official_gdp", size: "scalerank", colour: "official_gdp" });
  assert.equal(chart.total, 1); assert.equal(chart.points.length, 1); assert.equal(chart.excluded.rows, 0);
  assert.deepEqual(chart.points.map(({ id, x, y, size, colour }) => ({ id, x, y, size, colour })), [
    { id: "ne-1159151605", x: 0, y: 5392700, size: 0, colour: 5392700 },
  ]);
  assert.equal(chart.sizeField.unit, "等级"); assert.equal(chart.colourField.unit, "百万 CNY");
  assert.equal(chart.encoding.size.constant, true); assert.equal(chart.encoding.colour.constant, true);
  assert.equal(chart.points[0].radius, Math.sqrt((EXPLORER_CHART_RADIUS.min ** 2 + EXPLORER_CHART_RADIUS.max ** 2) / 2));
  assert.equal(chart.points[0].color, interpolateExplorerColour(0.5)); finiteEncoding(chart);
  const invalid = buildExplorerChartModel(level, state, { size: "name", colour: "not-a-field" });
  assert.equal(invalid.sizeField, null); assert.equal(invalid.colourField, null);
  assert.equal(invalid.points[0].sizeMissing, false); assert.equal(invalid.points[0].colourMissing, false);
});

test("production county full result has 2819 bounded encodings independent of table pagination", () => {
  const explorer = production(), level = explorer.levels.counties;
  const state = { ...defaultExplorerState(explorer, "counties"), sort: { field: "source_vertex_count", direction: "desc" }, page: 2 };
  const selected = selectExplorerRows(level, state);
  const chart = buildExplorerChartModel(level, state, { x: "source_polygon_count", y: "source_vertex_count", size: "source_ring_count", colour: "source_vertex_count" });
  assert.equal(chart.total, 2819); assert.equal(chart.points.length, 2819); assert.equal(state.page, 2);
  assert.deepEqual(chart.points.map((point) => point.id), selected.map((row) => row.id));
  assert.equal(chart.excluded.size.missing, 0); assert.equal(chart.excluded.colour.missing, 0);
  assert.equal(chart.points[0].size, selected[0].v.source_ring_count); assert.equal(chart.points[0].colour, selected[0].v.source_vertex_count);
  finiteEncoding(chart);
});

test("size uses bounded linear area including real zero and negatives with exact radius boundaries", () => {
  const chart = buildExplorerChartModel(fixture([
    { id: "min", name: "最小", x: 1, y: 1, s: -10, c: -5 },
    { id: "zero", name: "真实零", x: 2, y: 2, s: 0, c: 0 },
    { id: "max", name: "最大", x: 3, y: 3, s: 20, c: 5 },
  ]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  const min = chart.points.find((point) => point.id === "min"), zero = chart.points.find((point) => point.id === "zero"), max = chart.points.find((point) => point.id === "max");
  assert.equal(min.size, -10); assert.equal(zero.size, 0); assert.equal(max.size, 20);
  assert.equal(min.radius, EXPLORER_CHART_RADIUS.min); assert.equal(max.radius, EXPLORER_CHART_RADIUS.max);
  assert.ok(Math.abs(zero.radius ** 2 - (min.radius ** 2 + (max.radius ** 2 - min.radius ** 2) / 3)) < 1e-10);
  assert.deepEqual(chart.encoding.size.rawDomain, [-10, 20]); assert.equal(chart.encoding.size.scale, "linear");
  assert.equal(chart.excluded.size.negative, 1); assert.equal(chart.excluded.size.zero, 1); finiteEncoding(chart);
});

test("colour interpolation is continuous, clamped and exposes a finite five-stop band", () => {
  assert.equal(EXPLORER_CHART_COLOUR_STOPS.length, 5);
  assert.equal(interpolateExplorerColour(0), EXPLORER_CHART_COLOUR_STOPS[0]);
  assert.equal(interpolateExplorerColour(1), EXPLORER_CHART_COLOUR_STOPS.at(-1));
  assert.equal(interpolateExplorerColour(0.5), EXPLORER_CHART_COLOUR_STOPS[2]);
  assert.equal(interpolateExplorerColour(-100), EXPLORER_CHART_COLOUR_STOPS[0]);
  assert.equal(interpolateExplorerColour(100), EXPLORER_CHART_COLOUR_STOPS.at(-1));
  assert.equal(interpolateExplorerColour(NaN), EXPLORER_CHART_COLOUR_STOPS[2]);
  assert.equal(interpolateExplorerColour(0.125), "#5372b3");
  const chart = buildExplorerChartModel(fixture([
    { id: "negative", name: "负", x: -1, y: 1, s: 0, c: -10 }, { id: "zero", name: "零", x: 0, y: 2, s: 1, c: 0 }, { id: "positive", name: "正", x: 1, y: 3, s: 2, c: 10 },
  ]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.deepEqual(chart.points.map((point) => point.color), [EXPLORER_CHART_COLOUR_STOPS[0], EXPLORER_CHART_COLOUR_STOPS[2], EXPLORER_CHART_COLOUR_STOPS.at(-1)]);
  finiteEncoding(chart);
});

test("null, NaN and infinities never become zero and never remove drawable X/Y points", () => {
  const chart = buildExplorerChartModel(fixture([
    { id: "valid", name: "有效", x: 1, y: 2, s: 3, c: 4 },
    { id: "null", name: "空", x: 2, y: 3, s: null, c: null },
    { id: "nan", name: "NaN", x: 3, y: 4, s: NaN, c: NaN },
    { id: "infinity", name: "正无穷", x: 4, y: 5, s: Infinity, c: Infinity },
    { id: "negative-infinity", name: "负无穷", x: 5, y: 6, s: -Infinity, c: -Infinity },
  ]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(chart.total, 5); assert.equal(chart.points.length, 5); assert.equal(chart.excluded.rows, 0);
  assert.deepEqual(chart.excluded.size, { missing: 4, null: 1, nonFinite: 3, zero: 0, negative: 0 });
  assert.deepEqual(chart.excluded.colour, chart.excluded.size);
  for (const id of ["null", "nan", "infinity", "negative-infinity"]) {
    const point = chart.points.find((item) => item.id === id);
    assert.equal(point.sizeMissing, true); assert.equal(point.colourMissing, true);
    assert.equal(point.radius, EXPLORER_CHART_RADIUS.none); assert.equal(point.color, "#65717c");
  }
  finiteEncoding(chart);
});

test("X/Y exclusions remain independent from encoding counts and encoding never inherits log", () => {
  const level = fixture([
    { id: "positive", name: "正", x: 10, y: 100, s: -5, c: 0 },
    { id: "zero", name: "零", x: 0, y: 100, s: 100, c: 100 },
    { id: "negative", name: "负", x: -1, y: 100, s: 100, c: 100 },
    { id: "null", name: "空", x: null, y: 100, s: 100, c: 100 },
  ]);
  const chart = buildExplorerChartModel(level, stateFor(), { x: "x", y: "y", scale: "log", size: "s", colour: "c" });
  assert.equal(chart.points.length, 1); assert.equal(chart.excluded.rows, 3);
  assert.equal(chart.points[0].size, -5); assert.equal(chart.points[0].colour, 0);
  assert.equal(chart.encoding.size.scale, "linear"); assert.equal(chart.encoding.colour.scale, "linear");
  assert.equal(chart.excluded.size.missing, 0); assert.equal(chart.excluded.size.negative, 1); assert.equal(chart.excluded.colour.zero, 1);
  finiteEncoding(chart);
});

test("single, constant, all-null and extreme negative spans have finite explicit encoding states", () => {
  const single = buildExplorerChartModel(fixture([{ id: "one", name: "一", x: 0, y: -2, s: 0, c: -7 }]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(single.status, "single"); assert.equal(single.encoding.size.constant, true); assert.equal(single.points[0].colour, -7); finiteEncoding(single);
  const constant = buildExplorerChartModel(fixture([{ id: "a", name: "甲", x: 1, y: 1, s: 4, c: 4 }, { id: "b", name: "乙", x: 2, y: 2, s: 4, c: 4 }]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(constant.encoding.size.constant, true); assert.equal(constant.encoding.colour.constant, true);
  assert.ok(constant.points.every((point) => point.radius === constant.points[0].radius && point.color === constant.points[0].color)); finiteEncoding(constant);
  const allNull = buildExplorerChartModel(fixture([{ id: "a", name: "甲", x: 1, y: 1, s: null, c: NaN }, { id: "b", name: "乙", x: 2, y: 2, s: null, c: Infinity }]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(allNull.points.length, 2); assert.equal(allNull.encoding.size.empty, true); assert.equal(allNull.encoding.colour.empty, true);
  assert.equal(allNull.encoding.size.rawDomain, null); assert.deepEqual(allNull.encoding.size.ticks, []); finiteEncoding(allNull);
  const extreme = buildExplorerChartModel(fixture([{ id: "low", name: "低", x: -1e308, y: Number.MAX_VALUE, s: -1e308, c: -1e308 }, { id: "high", name: "高", x: 1e308, y: Number.MAX_VALUE, s: 1e308, c: 1e308 }]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  finiteEncoding(extreme); assert.ok(extreme.encoding.size.ticks.every((tick) => Number.isFinite(tick.value)));
});

test("none and empty results keep bounded finite defaults without fabricated encoding domains", () => {
  const empty = buildExplorerChartModel(fixture([]), stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(empty.status, "empty"); assert.equal(empty.encoding.size.empty, true); assert.equal(empty.excluded.size.missing, 0); finiteEncoding(empty);
  const none = buildExplorerChartModel(fixture([{ id: "one", name: "一", x: 0, y: 0, s: null, c: null }]), stateFor(), { x: "x", y: "y" });
  assert.equal(none.sizeField, null); assert.equal(none.colourField, null); assert.equal(none.encoding.size.rawDomain, null);
  assert.equal(none.points[0].radius, EXPLORER_CHART_RADIUS.none); assert.equal(none.points[0].color, "#ecbc60");
  assert.equal(none.points[0].sizeMissing, false); assert.equal(none.points[0].colourMissing, false); finiteEncoding(none);
});

test("XSS-shaped identity and field metadata remain inert raw strings in the audit model", () => {
  const level = fixture([{ id: 'stable-\"><script>alert(1)</script>', name: '<img src=x onerror="window.__phase5baXss=true">', x: 1, y: 2, s: 3, c: 4 }]);
  level.fields.find((item) => item.key === "s").label = '<img data-phase5ba-xss src=x>';
  const chart = buildExplorerChartModel(level, stateFor(), { x: "x", y: "y", size: "s", colour: "c" });
  assert.equal(chart.points[0].id, 'stable-\"><script>alert(1)</script>');
  assert.equal(chart.points[0].name, '<img src=x onerror="window.__phase5baXss=true">');
  assert.equal(chart.sizeField.label, '<img data-phase5ba-xss src=x>'); finiteEncoding(chart);
});

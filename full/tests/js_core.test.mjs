import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeGrid } from "../web/js/hex.js";
import { millionCny, yieldValue } from "../web/js/format.js";
import { prepareWorld, applyLens, stateIndex } from "../web/js/world.js";

const fixture = JSON.parse(readFileSync(new URL("fixtures/hex_cases.json", import.meta.url), "utf8"));

test("Python/JavaScript hex golden cases", () => {
  const grid = makeGrid(fixture.grid);
  for (const c of fixture.cell_at) assert.equal(grid.cellAt(c.x, c.y), c.cell);
  for (const c of fixture.center) assert.deepEqual([grid.cx(c.cell), grid.cy(c.cell)], [c.x, c.y]);
  for (const c of fixture.neighbours) assert.deepEqual(Array.from({ length: 6 }, (_, d) => grid.neighbour(c.cell, d)).filter((i) => i >= 0).sort((a, b) => a - b), [...c.neighbours].sort((a, b) => a - b));
});

test("million CNY formatting keeps units and missing values distinct", () => {
  assert.equal(millionCny(14148890), "¥14.15 万亿");
  assert.equal(millionCny(4967020), "¥4.97 万亿");
  assert.equal(millionCny(null), "– / 未覆盖");
  assert.equal(yieldValue({ unit: "million_cny" }, 14148890), "¥14.15 万亿");
  assert.equal(yieldValue({ unit: "workers" }, null), "–");
});

test("China null lens and adcode state resolution", () => {
  const world = {
    version: 2, grid: { radius: 25, cols: 2, rows: 1 }, width: 100, height: 50, margin: 0,
    owner: [0, -1], county: [-1, -1], elev: [0, 0], water: [0, 1], relief: [0, 0], cover: [0, 0],
    pct: {}, tables: null, states: [{ fips: "440000", abbr: "GD", name: "广东省" }], counties: [], rivers: [],
  };
  const w = prepareWorld(world, []);
  const lens = { domain: [1, 10], scale: "linear", ramp: ["#000000", "#ffffff"], values: [14148890, null] };
  applyLens(w, lens);
  assert.equal(w.colors.length, 2);
  assert.equal(stateIndex(w, "440000"), 0);
  assert.equal(stateIndex(w, "GD"), 0);
});

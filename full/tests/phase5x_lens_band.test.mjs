import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LENS_BINS,
  buildCategoryCounts,
  buildLensHistogram,
  categoryBand,
  countLensBand,
  lensKeyStep,
  lensValueAt,
  normaliseLensBand,
} from "../web/js/ui/lenses.js";
import { applyLens, lensBandCacheKey, lensScale, lensValuePosition, prepareWorld } from "../web/js/world.js";
import { drawBandEdge } from "../web/js/render/map.js";
import { makeGrid } from "../web/js/hex.js";

const owner = [0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -2, -1];
const numeric = {
  id: "numeric", domain: [0, 100], scale: "linear", ramp: ["#000000", "#ffffff"],
  values: [-50, 0, 12.5, 50, 100, 150, NaN, Infinity, -Infinity, 0, 100, null],
};
const category = {
  id: "category", format: "category", domain: [0, 3], scale: "linear", ramp: ["#100000", "#200000", "#300000", "#400000"],
  categories: [{ name: "平缓" }, { name: "丘陵" }, { name: "山地" }, { name: "高山" }],
  values: [0, 1, 2, 3, 0.5, -1, 4, NaN, Infinity, 1, 2, null],
};

function worldFixture() {
  return prepareWorld({
    version: 2, grid: { radius: 25, cols: owner.length, rows: 1 }, width: owner.length * 50, height: 50, margin: 0,
    owner: [...owner], county: new Array(owner.length).fill(-1), elev: new Array(owner.length).fill(0),
    water: new Array(owner.length).fill(0), relief: new Array(owner.length).fill(0), cover: new Array(owner.length).fill(0),
    pct: {}, tables: null, states: [{ fips: "110000", abbr: "BJ", name: "北京市" }], counties: [], rivers: [],
  }, []);
}

test("Phase 5X production registry retains 20 lenses and relief's four real ordered categories", () => {
  const file = JSON.parse(readFileSync(new URL("../web/data/lenses.json", import.meta.url), "utf8"));
  assert.equal(file.lenses.length, 20);
  const categorical = file.lenses.filter((lens) => lens.format === "category");
  assert.deepEqual(categorical.map((lens) => lens.id), ["relief"]);
  assert.deepEqual(categorical[0].categories.map((entry) => entry.name), ["平缓", "丘陵", "山地", "高山"]);
  assert.equal(categorical[0].ramp.length, 4);
  const counts = buildCategoryCounts(categorical[0], JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url), "utf8")).owner);
  assert.deepEqual(counts, [1789, 1709, 720, 1619]);
});

test("40-bin linear histogram excludes non-finite and non-China values while clamping finite domain outliers", () => {
  const histogram = buildLensHistogram(numeric, owner);
  assert.equal(histogram.counts.length, LENS_BINS);
  assert.equal(LENS_BINS, 40);
  assert.equal(histogram.n, 6);
  assert.equal(histogram.counts.reduce((sum, count) => sum + count, 0), 6);
  assert.equal(histogram.counts[0], 2);
  assert.equal(histogram.counts[5], 1);
  assert.equal(histogram.counts[20], 1);
  assert.equal(histogram.counts[39], 2);
  assert.equal(histogram.max, 2);
});

test("log histogram and inverse transforms agree at bins, ends and finite domain outliers", () => {
  const lens = { ...numeric, domain: [1, 100], scale: "log", values: [0.1, 1, 10, 100, 1000, NaN, Infinity, -Infinity, null, 1, 1, null] };
  const histogram = buildLensHistogram(lens, owner);
  assert.equal(histogram.n, 5);
  assert.equal(histogram.counts[0], 2);
  assert.equal(histogram.counts[20], 1);
  assert.equal(histogram.counts[39], 2);
  for (const scale of ["linear", "log"]) {
    const current = { ...numeric, scale, domain: scale === "log" ? [1, 100] : [0, 100] };
    const forward = lensScale(current);
    for (const t of [0, 0.025, 0.5, 0.975, 1]) assert.ok(Math.abs(forward(lensValueAt(current, t)) - t) < 1e-12);
  }
});

test("band normalisation quantises, reverses, enforces minimum width and opens both domain ends", () => {
  assert.deepEqual(normaliseLensBand(0.8, 0.2), [0.2, 0.8]);
  assert.deepEqual(normaliseLensBand(0.5, 0.5), [0.5, 0.5125]);
  assert.deepEqual(normaliseLensBand(1, 1), [0.9875, Infinity]);
  assert.deepEqual(normaliseLensBand(-0.08, 0.08), [-Infinity, 0.075]);
  assert.deepEqual(normaliseLensBand(0.92, 1.08), [0.925, Infinity]);
  assert.deepEqual(normaliseLensBand(-0.1, 1.1), [-Infinity, Infinity]);
});

test("all four keyboard arrows retain the production 0.05 step direction", () => {
  assert.equal(lensKeyStep("ArrowRight"), 0.05);
  assert.equal(lensKeyStep("ArrowUp"), 0.05);
  assert.equal(lensKeyStep("ArrowLeft"), -0.05);
  assert.equal(lensKeyStep("ArrowDown"), -0.05);
  assert.equal(lensKeyStep("Escape"), 0);
  assert.equal(lensKeyStep("Enter"), 0);
});

test("category counts and midpoint bands follow category/ramp order and reject invalid values", () => {
  assert.deepEqual(buildCategoryCounts(category, owner), [1, 1, 1, 1]);
  assert.deepEqual(categoryBand(category, 0), [-Infinity, 1 / 6]);
  assert.deepEqual(categoryBand(category, 1), [1 / 6, 1 / 2]);
  assert.deepEqual(categoryBand(category, 2), [1 / 2, 2 / 3 + 1 / 6]);
  assert.deepEqual(categoryBand(category, 3), [5 / 6, Infinity]);
  for (let k = 0; k < 4; k++) assert.equal(lensValuePosition(category, k), k / 3);
  for (const value of [null, NaN, Infinity, -Infinity, -1, 4, 0.5]) assert.equal(lensValuePosition(category, value), null);
  assert.equal(countLensBand(category, owner, categoryBand(category, 0)), 1);
  assert.equal(countLensBand(category, owner, categoryBand(category, 3)), 1);
});

test("numeric dim mask includes finite domain outliers only through open ends and never selects invalid values", () => {
  const w = worldFixture();
  applyLens(w, numeric, [-Infinity, 0.1]);
  assert.deepEqual([...w.dim], [0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  assert.equal(countLensBand(numeric, owner, [-Infinity, 0.1]), 2);
  applyLens(w, numeric, [0.9, Infinity]);
  assert.deepEqual([...w.dim], [1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0]);
  assert.equal(countLensBand(numeric, owner, [0.9, Infinity]), 2);
  applyLens(w, numeric, [0.1, 0.9]);
  assert.equal(w.dim[6], 1);
  assert.equal(w.dim[7], 1);
  assert.equal(w.dim[8], 1);
  assert.equal(countLensBand(numeric, owner, [0.1, 0.9]), 2);
});

test("categorical dim mask rejects fractional, out-of-range and non-finite values without throwing", () => {
  const w = worldFixture();
  assert.doesNotThrow(() => applyLens(w, category, categoryBand(category, 0)));
  assert.deepEqual([...w.dim], [0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  assert.equal(countLensBand(category, owner, categoryBand(category, 0)), 1);
  assert.doesNotThrow(() => applyLens(w, numeric, [0.2, 0.8]));
  assert.equal(w.dim[6], 1);
  assert.equal(w.dim[7], 1);
  assert.equal(w.dim[8], 1);
});

test("clearing a band restores exact lens colours and clearing the lens restores terrain colours", () => {
  const w = worldFixture();
  applyLens(w, numeric);
  const lensColors = [...w.colors];
  applyLens(w, numeric, [0.2, 0.8]);
  assert.notDeepEqual(w.colors, lensColors);
  applyLens(w, numeric, null);
  assert.deepEqual(w.colors, lensColors);
  assert.equal(w.dim, null);
  applyLens(w, null);
  assert.deepEqual(w.rgb, w.terrainColors);
  assert.equal(w.dim, null);
});

test("band cache identity includes quantised and open endpoints and is stable for an identical band", () => {
  assert.equal(lensBandCacheKey(numeric, null), "numeric|");
  assert.equal(lensBandCacheKey(null, null), "terrain|");
  assert.equal(lensBandCacheKey(numeric, [-Infinity, 0.5]), "numeric|-Infinity,0.5");
  assert.equal(lensBandCacheKey(numeric, [0.5, Infinity]), "numeric|0.5,Infinity");
  assert.notEqual(lensBandCacheKey(numeric, [0.2, 0.8]), lensBandCacheKey(numeric, [0.2, 0.8125]));
  assert.equal(lensBandCacheKey(numeric, [0.2, 0.8]), lensBandCacheKey(numeric, [0.2, 0.8]));
});

test("bright band edges occur only between an in-band owned cell and a dimmed owned neighbour", () => {
  const grid = makeGrid({ radius: 25, cols: 3, rows: 1 });
  const calls = [];
  const ctx = {
    beginPath() { calls.push(["begin"]); },
    moveTo(...args) { calls.push(["move", ...args]); },
    lineTo(...args) { calls.push(["line", ...args]); },
    stroke() { calls.push(["stroke", this.strokeStyle, this.lineWidth]); },
  };
  const w = { grid, dim: new Uint8Array([0, 1, 0]), raw: { owner: [0, 0, 0] } };
  drawBandEdge(ctx, w, 0, 0, 0, 2, 1);
  assert.equal(calls.filter((call) => call[0] === "move").length, 2);
  assert.equal(calls.filter((call) => call[0] === "line").length, 2);
  assert.equal(calls.filter((call) => call[0] === "stroke").length, 2);
  assert.equal(calls.at(-1)[1], "rgba(255,236,170,.85)");
  assert.equal(calls.at(-1)[2], 1.3);
});

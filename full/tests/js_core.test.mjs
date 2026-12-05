import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeGrid } from "../web/js/hex.js";
import { millionCny, yieldValue } from "../web/js/format.js";
import { prepareWorld, applyLens, stateIndex } from "../web/js/world.js";
import { resourcePredicate, resourceFilterSig } from "../web/js/render/map.js";
import { tips } from "../web/js/ext/layers/tips.js";
import { chinaStateLabel, recordText } from "../web/js/app/china.js";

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

test("resource filters exclude null MRDS values and have deterministic cache keys", () => {
  const coal = { type: "coal_plant", value: 500 };
  const small = { type: "coal_plant", value: 499 };
  const deposit = { type: "mineral_deposit", value: null };
  const minimum = resourcePredicate({ minValue: 500 });
  assert.equal(minimum(coal), true);
  assert.equal(minimum(small), false);
  assert.equal(minimum(deposit), false);
  const typed = resourcePredicate({ types: new Set(["mineral_deposit"]) });
  assert.equal(typed(deposit), true);
  assert.equal(typed(coal), false);
  assert.equal(resourcePredicate(null), null);
  assert.equal(resourcePredicate({}), null);
  assert.equal(resourceFilterSig({ types: new Set(["wind", "coal_plant"]), minValue: 500 }), "coal_plant,wind|500");
  assert.equal(resourceFilterSig({ types: new Set(["coal_plant", "wind"]), minValue: 500 }), "coal_plant,wind|500");
  assert.equal(resourceFilterSig(null), "");
});

test("public resource records use natural province names and missing-value copy", () => {
  assert.equal(chinaStateLabel([{ abbr: "HB", name: "湖北省" }], "HB"), "湖北省");
  assert.equal(chinaStateLabel([], "HB"), "HB");
  assert.equal(chinaStateLabel([], null), "暂无数据");
  assert.equal(recordText("业主 null；报告发电量为 null"), "业主暂缺；报告发电量暂缺");
});

test("Double First-Class tooltip is designation-based, not an R&D ranking or campus point", () => {
  const doc = JSON.parse(readFileSync(new URL("../web/data/wonders.json", import.meta.url), "utf8"));
  const university = doc.wonders.find((w) => w.id === "univ-4111010001");
  const html = tips.wonder(university, { data: { wonders: doc } });
  assert.match(html, /第二轮双一流建设高校/);
  assert.match(html, /不是 R&D、R1、在校生或商业排名/);
  assert.match(html, /非校园坐标/);
  assert.match(html, /自主确定/);
  assert.doesNotMatch(html, /research spending/);
  assert.equal(university.rank, null);
});

test("NBS coastal-port tooltip preserves metric tonnes and null-location semantics", () => {
  const doc = JSON.parse(readFileSync(new URL("../web/data/infrastructure.json", import.meta.url), "utf8"));
  const port = doc.ports.find((p) => p.id === "nbs16-25-shanghai");
  const html = tips.port(port, { data: { infrastructure: doc } });
  assert.match(html, /789,590,000/);
  assert.match(html, /78,959 万吨/);
  assert.match(html, /不是排名/);
  assert.match(html, /坐标未独立审核/);
  assert.doesNotMatch(html, /short tons|USACE|by tonnage/);
  assert.equal(port.cell, null);
  assert.equal(port.rank, null);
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
  applyLens(w, { domain: [0, 2], scale: "linear", ramp: ["#000000", "#ffffff"], scope: "coverage", values: [0, 2] });
  assert.notDeepEqual(w.rgb[1], w.terrainColors[1]);
});

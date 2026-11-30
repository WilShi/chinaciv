import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepareWorld, applyLens } from "../web/js/world.js";

const world = JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url), "utf8"));
const boundary = world.geography.find((feature) => feature.id === "100000_JD");
const ring = boundary.inset[0];
const chinaModule = import("../web/js/app/china.js");

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// RED on the Phase 6A baseline: splitBoundaryRing did not exist and the renderer made one closed 290-point ring.
test("South China Sea boundary is exactly ten open non-degenerate segments with point conservation", async () => {
  const { splitBoundaryRing, openBoundaryPath, SOUTH_CHINA_SEA_GAP_KM } = await chinaModule;
  assert.equal(typeof splitBoundaryRing, "function", "an explicit, testable open-boundary splitter is required");
  assert.equal(ring.length, 290);
  assert.ok(distance(ring[0], ring.at(-1)) > 1600, "the historic closePath diagonal must remain a gap");
  const segments = splitBoundaryRing(ring, SOUTH_CHINA_SEA_GAP_KM);
  assert.equal(SOUTH_CHINA_SEA_GAP_KM, 200, "use the validated 200 km gap, not the erroneous 120 km threshold");
  assert.equal(segments.length, 10);
  assert.deepEqual(segments.map((segment) => segment.length), [23, 23, 23, 26, 29, 23, 29, 35, 41, 38]);
  assert.ok(segments.every((segment) => segment.length >= 2), "single-point pseudo-segments are forbidden");
  assert.deepEqual(segments.flat(), ring, "splitting changes connectivity only, never source points or their order");
  for (const segment of segments) {
    for (let i = 1; i < segment.length; i++) assert.ok(distance(segment[i - 1], segment[i]) <= SOUTH_CHINA_SEA_GAP_KM);
  }
  for (let i = 1; i < segments.length; i++) {
    assert.ok(distance(segments[i - 1].at(-1), segments[i][0]) > SOUTH_CHINA_SEA_GAP_KM, "no cross-segment connection");
  }
  const NativePath = globalThis.Path2D;
  class RecordingPath {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(["M", x, y]); }
    lineTo(x, y) { this.ops.push(["L", x, y]); }
    closePath() { this.ops.push(["C"]); }
  }
  let path;
  try { globalThis.Path2D = RecordingPath; path = openBoundaryPath([ring]); }
  finally { globalThis.Path2D = NativePath; }
  assert.equal(path.ops.filter((op) => op[0] === "M").length, 10);
  assert.equal(path.ops.filter((op) => op[0] === "L").length, 280);
  assert.equal(path.ops.filter((op) => op[0] === "C").length, 0, "no closePath call, including no extra first/last closure");
  assert.deepEqual(path.ops.filter((op) => op[0] !== "C").map((op) => [op[1], op[2]]), ring, "all explicit source endpoints, including duplicate ring endpoints, survive unchanged");
});

test("only ASCII postal abbreviations receive small-label treatment", async () => {
  const { isAsciiAbbreviation } = await import("../web/js/render/map.js");
  assert.equal(typeof isAsciiAbbreviation, "function");
  assert.equal(isAsciiAbbreviation("TW"), true);
  assert.equal(isAsciiAbbreviation("HL"), true);
  assert.equal(isAsciiAbbreviation("台湾省"), false);
  assert.equal(isAsciiAbbreviation("澳门"), false);
  assert.equal(isAsciiAbbreviation("T1"), false);
  assert.equal(isAsciiAbbreviation("TWN1"), false);
});

test("Taiwan keeps all 24 cover=null cells while using a visibly non-grey elevation-only colour fallback", () => {
  const state = world.states.findIndex((entry) => entry.fips === "710000");
  const cells = world.owner.flatMap((owner, cell) => owner === state ? [cell] : []);
  assert.equal(cells.length, 24);
  assert.ok(cells.every((cell) => world.cover[cell] === null && world.elev[cell] !== null));
  const before = cells.map((cell) => world.cover[cell]);
  const prepared = prepareWorld(world, []);
  applyLens(prepared, null);
  for (const cell of cells) {
    const rgb = prepared.terrainColors[cell];
    const spread = Math.max(...rgb) - Math.min(...rgb);
    assert.ok(spread >= 24, `Taiwan cell ${cell} must not use the neutral missing-data grey: ${rgb}`);
    assert.ok(rgb[1] > rgb[2] + 12, `Taiwan cell ${cell} should retain a green/earth elevation tint: ${rgb}`);
    assert.ok(rgb[1] > rgb[0] + 2, `Taiwan cell ${cell} needs the explicit green-dominant missing-cover terrain fallback: ${rgb}`);
  }
  assert.deepEqual(cells.map((cell) => world.cover[cell]), before, "colour fallback must not write production arrays");
  assert.ok(cells.every((cell) => world.cover[cell] === null));
});

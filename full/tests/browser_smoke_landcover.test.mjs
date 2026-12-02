import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  PHASE5W_BATCHES, PHASE5W_CELL_HASHES, PHASE5W_CITY_ANCHORS,
  assertLandcoverContract, canonicalDigest, landcoverContractChecks,
} from "./browser_smoke_landcover.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (name) => JSON.parse(readFileSync(path.join(ROOT, "web", "data", `${name}.json`), "utf8"));
const doc = load("land_cover"), world = load("world"), cities = load("cities");
const copy = () => ({ doc: structuredClone(doc), world: structuredClone(world), cities: structuredClone(cities) });

test("production Phase 5W data passes every exact shared-smoke contract", () => {
  const checks = assertLandcoverContract(doc, world, cities);
  assert.equal(checks.length, 7);
  assert.equal(PHASE5W_BATCHES.length, 19);
  assert.equal(new Set(PHASE5W_BATCHES.map((row) => row.id)).size, 19);
  assert.equal(PHASE5W_CITY_ANCHORS.length, 4);
  assert.equal(canonicalDigest(doc.cells), PHASE5W_CELL_HASHES.current);
  assert.equal(canonicalDigest(doc.batches.phase5w_shanxi.cells), PHASE5W_CELL_HASHES.shanxi);
  assert.equal(doc.phase_5w_batch.base_cell_sha256, PHASE5W_CELL_HASHES.phase5vBaseline);
});

test("canonical SHA-256 uses recursively sorted keys without changing arrays or null/zero", () => {
  const value = { z: [3, null, 0], a: { 20: 0.0, 10: 0.36692702 } };
  const reordered = { a: { 10: 0.36692702, 20: 0 }, z: [3, null, 0] };
  assert.equal(canonicalDigest(value), canonicalDigest(reordered));
  assert.notEqual(canonicalDigest(value), canonicalDigest({ ...value, z: [3, 0, 0] }));
});

test("tampered status and exact counts fail with named contract evidence", () => {
  for (const [label, mutate, pattern] of [
    ["status", (value) => { value.doc.status = "partial_phase_5r"; }, /Phase 5W status/],
    ["coverage count", (value) => { value.doc.coverage.valid_samples += 1; }, /exact cell, sample/],
    ["historical batch count", (value) => { value.doc.batches.phase5o_hainan.valid_samples += 1; }, /all 19 Phase 5B–5W/],
    ["missing batch", (value) => { delete value.doc.batches.phase5v_tianjin; }, /all 19 Phase 5B–5W/],
  ]) {
    const value = copy(); mutate(value);
    assert.throws(() => assertLandcoverContract(value.doc, value.world, value.cities), pattern, label);
  }
});

test("tampered current, batch and Phase 5V baseline hashes fail explicitly", () => {
  for (const [label, mutate] of [
    ["current cells", (value) => { value.doc.cells["6668"].class_counts["10"] += 1; }],
    ["Shanxi cells", (value) => { value.doc.batches.phase5w_shanxi.cells["6668"].class_counts["10"] += 1; }],
    ["declared Phase 5V baseline", (value) => { value.doc.phase_5w_batch.base_cell_sha256 = "0".repeat(64); }],
  ]) {
    const value = copy(); mutate(value);
    assert.throws(() => assertLandcoverContract(value.doc, value.world, value.cities), /canonical hashes|all 19 Phase 5B–5W/, label);
  }
});

test("tampered Taiwan/null-outside and null-versus-zero semantics fail explicitly", () => {
  for (const [label, mutate] of [
    ["Taiwan cover", (value) => {
      const owner = value.world.states.findIndex((state) => state.fips === "710000");
      const cell = value.world.owner.findIndex((row) => row === owner);
      value.world.pct.forest[cell] = 0;
    }],
    ["outside coverage", (value) => {
      const cell = value.world.cover.findIndex((row) => row === null);
      value.world.pct.crop[cell] = 0;
    }],
    ["unavailable pasture null", (value) => { value.doc.cells["8635"].pct.pasture = 0; }],
    ["measured zero", (value) => { value.doc.cells["8635"].class_shares["70"] = null; }],
  ]) {
    const value = copy(); mutate(value);
    const failures = landcoverContractChecks(value.doc, value.world, value.cities).filter((row) => !row.pass);
    assert.ok(failures.some((row) => row.name.includes("null")), `${label}: ${JSON.stringify(failures)}`);
    assert.throws(() => assertLandcoverContract(value.doc, value.world, value.cities), /null/, label);
  }
});

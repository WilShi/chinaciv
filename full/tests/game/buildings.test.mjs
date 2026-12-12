import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BUILDINGS, NORMAL_BUILDINGS, WONDERS, BUILDING_ORDER,
  buildingDef, isBuilding, isWonder, hasBuilding, isCoastalCity,
  wonderCity, wonderBuilt, buildingStatus, canBuildBuilding, availableBuildings,
  buildingYield, veteranForCity, applyVeteran, veteranStrengthBonus, veteranStrength,
} from "../../web/js/game/buildings.js";
import { TECHS } from "../../web/js/game/world.js";

function fixture() {
  return {
    grid: { cols: 3, rows: 3, radius: 25 },
    terrain: new Array(9).fill("plains"),
    factions: [{ id: 0, techs: [] }, { id: 1, techs: [] }],
    cities: [
      { id: 10, faction: 0, cell: 4, buildings: [] },
      { id: 20, faction: 1, cell: 8, buildings: [] },
    ],
  };
}

test("registry has real costs, valid tech gates, outputs and two globally unique wonders", () => {
  assert.ok(Object.keys(NORMAL_BUILDINGS).length >= 5);
  assert.ok(Object.keys(WONDERS).length >= 2);
  assert.equal(BUILDING_ORDER.length, Object.keys(BUILDINGS).length);
  for (const id of BUILDING_ORDER) {
    const def = BUILDINGS[id];
    assert.equal(def.id, id);
    assert.ok(Number.isInteger(def.cost) && def.cost > 0, id);
    assert.ok(def.tech === null || Object.hasOwn(TECHS, def.tech), id);
    assert.equal(typeof def.coastal, "boolean", id);
    assert.ok(Object.values(def.yields).some((value) => value > 0) || def.veteran, id);
    assert.equal(buildingDef(id), def);
    assert.equal(isBuilding(id), true);
  }
  assert.ok(Object.values(NORMAL_BUILDINGS).some((def) => def.coastal));
  for (const def of Object.values(WONDERS)) {
    assert.equal(def.unique, true);
    assert.equal(isWonder(def.id), true);
  }
  assert.equal(buildingDef("not-a-building"), null);
  assert.equal(isBuilding("not-a-building"), false);
});

test("build gates enforce technology and one copy per city", () => {
  const state = fixture(), city = state.cities[0];
  assert.equal(canBuildBuilding(state, city, "market"), true, "market has no tech prerequisite");
  assert.deepEqual(buildingStatus(state, city, "granary"), { ok: false, reason: "tech-required" });
  state.factions[0].techs.push("agriculture");
  assert.equal(canBuildBuilding(state, 10, "granary"), true, "city ids resolve as well as objects");
  city.buildings.push("granary");
  assert.equal(hasBuilding(city, "granary"), true);
  assert.deepEqual(buildingStatus(state, city, "granary"), { ok: false, reason: "already-built" });
  assert.deepEqual(buildingStatus(state, 999, "market"), { ok: false, reason: "unknown-city" });
  assert.deepEqual(buildingStatus(state, city, "missing"), { ok: false, reason: "unknown-building" });
});

test("coastal restriction checks actual adjacent ocean without row wrapping", () => {
  const state = fixture(), city = state.cities[0];
  state.factions[0].techs.push("shipbuilding");
  assert.equal(isCoastalCity(state, city), false);
  assert.deepEqual(buildingStatus(state, city, "harbor"), { ok: false, reason: "coast-required" });
  state.terrain[1] = "ocean";
  assert.equal(isCoastalCity(state, city), true);
  assert.equal(canBuildBuilding(state, city, "harbor"), true);

  const edge = { ...state, cities: [{ id: 30, faction: 0, cell: 0, buildings: [] }] };
  edge.terrain = new Array(9).fill("plains");
  edge.terrain[2] = "ocean"; // Same row, but not adjacent to cell 0.
  assert.equal(isCoastalCity(edge, 30), false);
  edge.terrain[1] = "ocean";
  assert.equal(isCoastalCity(edge, 30), true);
});

test("a wonder can only be built once across every faction and city", () => {
  const state = fixture(), [first, second] = state.cities;
  state.factions[0].techs.push("bronze");
  state.factions[1].techs.push("bronze");
  assert.equal(canBuildBuilding(state, second, "great_wall"), true);
  first.buildings.push("great_wall");
  assert.equal(wonderBuilt(state, "great_wall"), true);
  assert.equal(wonderCity(state, "great_wall"), first);
  assert.deepEqual(buildingStatus(state, second, "great_wall"), { ok: false, reason: "wonder-built" });
  assert.deepEqual(buildingStatus(state, first, "great_wall"), { ok: false, reason: "already-built" });
  assert.equal(canBuildBuilding(state, second, "grand_canal"), false, "its separate tech gate still applies");
  state.factions[1].techs.push("bureaucracy");
  assert.equal(canBuildBuilding(state, second, "grand_canal"), true, "one wonder does not lock other wonders");
});

test("availableBuildings returns only currently legal definitions and can omit wonders", () => {
  const state = fixture(), city = state.cities[0];
  assert.deepEqual(availableBuildings(state, city).map((def) => def.id), ["market"]);
  city.buildings.push("market");
  assert.deepEqual(availableBuildings(state, city), []);
  state.factions[0].techs.push("bronze");
  assert.deepEqual(availableBuildings(state, city, { includeWonders: false }).map((def) => def.id), ["workshop", "barracks"]);
  assert.ok(availableBuildings(state, city).some((def) => def.id === "great_wall"));
});

test("buildingYield totals real food, production, gold and research exactly once", () => {
  const state = fixture(), city = state.cities[0];
  assert.deepEqual(buildingYield(state, city), { food: 0, prod: 0, gold: 0, research: 0 });
  city.buildings = ["granary", "market", "workshop", "library", "grand_canal", "granary", "unknown"];
  assert.deepEqual(buildingYield(state, 10), { food: 4, prod: 2, gold: 7, research: 2 });
  const before = JSON.stringify(state);
  buildingYield(state, city);
  assert.equal(JSON.stringify(state), before, "queries never mutate state");
});

test("barracks produces a real veteran strength bonus without mutating the unit", () => {
  const state = fixture(), city = state.cities[0];
  const recruit = { id: 1, type: "infantry", faction: 0, hp: 100 };
  assert.deepEqual(veteranForCity(state, city), { level: 0, strengthBonus: 0 });
  assert.equal(veteranStrength(10, recruit), 10);
  city.buildings.push("barracks", { id: "barracks" });
  assert.deepEqual(veteranForCity(state, city), { level: 1, strengthBonus: 2 });
  const veteran = applyVeteran(state, city, recruit);
  assert.deepEqual(veteran.veteran, { level: 1, strengthBonus: 2 });
  assert.equal(veteranStrengthBonus(veteran), 2);
  assert.equal(veteranStrength(10, veteran), 12);
  assert.equal(recruit.veteran, undefined);
  assert.deepEqual(applyVeteran(state, city, veteran), veteran, "attaching training twice cannot stack it twice");
  assert.equal(veteranStrengthBonus({ veteran: { strengthBonus: -99 } }), 0);
});

test("the module stays below world/query modules in the dependency graph", () => {
  const source = readFileSync(new URL("../../web/js/game/buildings.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /import[\s\S]*?from\s*["']\.\/(?:world|queries)\.js["']/);
});

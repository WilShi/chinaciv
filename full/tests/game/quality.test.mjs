import test from "node:test";
import assert from "node:assert/strict";
import { newGame } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";
import { reachable, peaceStatus, cityCanProduce, unitSpawnCell, gridOf, unitStrength, effectiveUnitStrength } from "../../web/js/game/queries.js";
import { makeWorld, cityAt } from "./_fixture.mjs";
import { factionColor } from "../../web/js/ext/game/mapLayer.js";

function twoFactions() {
  const owners = new Array(100).fill(0);
  for (let i = 50; i < 100; i++) owners[i] = 1;
  return newGame(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }], [], { playerState: 0, seed: 7 });
}

test("ships require a coastal production city but can be built beside an ocean", () => {
  const inland = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  inland.factions[0].techs = ["agriculture", "bronze", "shipbuilding"];
  assert.equal(cityCanProduce(inland, inland.cities[0], "ship"), false);
  assert.equal(apply(inland, { type: "setProduction", cityId: inland.cities[0].id, item: "ship" }).error, "ship requires a coastal city");
  const water = new Array(100).fill(0); water[45] = 1;
  const coastal = newGame(makeWorld({ water }), cityAt(44), [], { playerState: 0, seed: 7 });
  coastal.factions[0].techs = ["agriculture", "bronze", "shipbuilding"];
  assert.equal(cityCanProduce(coastal, coastal.cities[0], "ship"), true);
  assert.equal(apply(coastal, { type: "setProduction", cityId: coastal.cities[0].id, item: "ship" }).error, undefined);
});

test("cavalry is restricted to open wilderness but can still garrison a friendly city", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  g.terrain[45] = "mountain";
  const cavalry = { id: 90, type: "cavalry", cell: 44, faction: 0, hp: 100, moves: 4, moved: false };
  g.units = g.units.filter((u) => u.type !== "settler");
  g.units.push(cavalry);
  assert.equal(reachable(g, cavalry).has(45), false, "mountain is forbidden");
  assert.equal(reachable(g, { ...cavalry, type: "militia" }).has(45), true, "other units may cross with enough movement");
  g.units = g.units.filter((u) => u.id !== cavalry.id);
  const beside = { ...cavalry, id: 91, cell: 45 };
  g.terrain[45] = "plains";
  assert.equal(reachable(g, beside).has(44), true, "friendly city remains enterable");
});

test("war declaration records its start and combat records losses on both sides", () => {
  const g = twoFactions();
  let s = apply(g, { type: "diplomacy", target: 1, to: "war" }).state;
  assert.equal(s.warSince[0][1], 1);
  assert.equal(s.warSince[1][0], 1);
  assert.equal(s.warLosses[0][1], 0);
  const attacker = s.units.find((u) => u.faction === 0 && u.type === "militia");
  const enemyCell = attacker.cell + ((attacker.cell % s.grid.cols) < s.grid.cols - 1 ? 1 : -1);
  s.units.push({ id: 99, type: "militia", cell: enemyCell, faction: 1, hp: 100, moves: 2, moved: false });
  const r = apply(s, { type: "attack", unitId: attacker.id, to: enemyCell });
  assert.equal(r.error, undefined, r.error);
  const losses = (r.state.warLosses[0][1] || 0) + (r.state.warLosses[1][0] || 0);
  assert.ok(losses > 0, "actual combat must feed the peace ledger");
});

test("peace requires both ten turns of war and heavier enemy losses", () => {
  const g = twoFactions();
  assert.equal(apply(g, { type: "diplomacy", target: 1, to: "peace" }).error, "当前并未交战");
  let s = apply(g, { type: "diplomacy", target: 1, to: "war" }).state;
  assert.match(apply(s, { type: "diplomacy", target: 1, to: "peace" }).error, /拒绝议和/);
  s.turn = 11;
  assert.match(apply(s, { type: "diplomacy", target: 1, to: "peace" }).error, /拒绝议和/, "duration alone is insufficient");
  s.warLosses[1][0] = 120;
  assert.equal(peaceStatus(s, 0, 1).acceptable, true);
  s.turn = 2;
  assert.match(apply(s, { type: "diplomacy", target: 1, to: "peace" }).error, /拒绝议和/, "losses alone are insufficient");
  s.turn = 11;
  const done = apply(s, { type: "diplomacy", target: 1, to: "peace" });
  assert.equal(done.error, undefined, done.error);
  assert.equal(done.state.relations[0][1], "peace");
  assert.equal(done.state.relations[1][0], "peace");
});

test("faction food mirrors the cities' real reserves at start and after turn resolution", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  assert.equal(g.factions[0].food, g.cities.reduce((sum, c) => sum + c.foodStore, 0));
  const r = apply(g, { type: "endTurn" });
  const expected = r.state.cities.filter((c) => c.faction === 0).reduce((sum, c) => sum + c.foodStore, 0);
  assert.equal(r.state.factions[0].food, expected);
  assert.notEqual(r.state.factions[0].food, 20, "the static starting value must not survive settlement");
});

test("a player can pause production without spending stored production", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  const c = g.cities[0];
  const started = apply(g, { type: "setProduction", cityId: c.id, item: "militia" });
  assert.equal(started.state.cities[0].producing, "militia");
  const stopped = apply(started.state, { type: "setProduction", cityId: c.id, item: null });
  assert.equal(stopped.error, undefined);
  assert.equal(stopped.state.cities[0].producing, null);
  assert.equal(stopped.state.cities[0].prodStore, c.prodStore);
});

test("all 31 factions have stable, distinct map colours", () => {
  const colours = Array.from({ length: 31 }, (_, i) => factionColor(i));
  assert.equal(new Set(colours).size, 31);
  assert.deepEqual(colours, Array.from({ length: 31 }, (_, i) => factionColor(i)));
  assert.ok(colours.every((c) => /^#[0-9a-f]{6}$/.test(c)));
});
test("cavalry production never spills onto forbidden terrain when the city is occupied", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  g.units.push({ id: 99, type: "militia", cell: 44, faction: 0, hp: 100, moves: 2, moved: false });
  const grid = gridOf(g);
  for (let d = 0; d < 6; d++) {
    const j = grid.neighbour(44, d);
    if (j >= 0) g.terrain[j] = j === 43 ? "plains" : "mountain";
  }
  assert.equal(unitSpawnCell(g, g.cities[0], "cavalry"), 43);
});

test("combat strength scales with current HP", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  const u = g.units.find((x) => x.type === "militia");
  const full = effectiveUnitStrength(g, u);
  assert.equal(full, unitStrength(g, u));
  u.hp = 1;
  assert.ok(Math.abs(effectiveUnitStrength(g, u) - full / 100) < 1e-9);
});


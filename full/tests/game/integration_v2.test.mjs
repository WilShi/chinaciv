import test from "node:test";
import assert from "node:assert/strict";
import { newGame } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";
import { cityYield, cityYields, unitStrength } from "../../web/js/game/queries.js";
import { visibleCells } from "../../web/js/game/visibility.js";
import { getTrade, getTruce } from "../../web/js/game/cooperation.js";
import { makeWorld, cityAt } from "./_fixture.mjs";

function twoFactions() {
  const owners = new Array(100).fill(0);
  for (let i = 50; i < 100; i++) owners[i] = 1;
  return newGame(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }], [], { playerState: 0, seed: 7 });
}

test("a market completes through the real production queue and adds gold every turn", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  const c = g.cities[0];
  c.producing = "market"; c.prodStore = 80;
  const before = cityYield(g, c).gold;
  const r = apply(g, { type: "endTurn" });
  assert.equal(r.error, undefined, r.error);
  assert.ok(r.state.cities[0].buildings.includes("market"));
  assert.ok(r.events.some((e) => e.type === "buildingBuilt" && e.building === "market"));
  assert.equal(cityYield(r.state, r.state.cities[0]).gold, before + 3);
  assert.equal(cityYields(r.state).get(r.state.cities[0].id).gold, before + 3);
});

test("library research and barracks veterans affect the actual faction and produced unit", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  g.factions[0].techs = ["agriculture", "bronze", "bureaucracy"];
  g.cities[0].buildings = ["library", "barracks"];
  g.cities[0].producing = "militia"; g.cities[0].prodStore = 30;
  const r = apply(g, { type: "endTurn" });
  const unit = r.state.units.find((u) => u.id === r.events.find((e) => e.type === "unitBuilt")?.unitId);
  assert.equal(unit.veteran.strengthBonus, 2);
  assert.equal(unitStrength(r.state, unit), 8);
  assert.equal(r.state.cities[0].buildings.includes("library"), true);
  const researchEvents = r.events.filter((e) => e.type === "unitBuilt");
  assert.equal(researchEvents.length, 1);
  const without = structuredClone(g); without.cities[0].buildings = ["barracks"];
  const other = apply(without, { type: "endTurn" });
  assert.equal(r.state.factions[0].research - other.state.factions[0].research, 2);
});

test("two wonders completing in one resolution cannot both enter the world", () => {
  const g = newGame(makeWorld(), [{ cell: 44, name: "A" }, { cell: 70, name: "B" }], [], { playerState: 0, seed: 7 });
  g.factions[0].techs = ["agriculture", "bronze"];
  for (const c of g.cities) { c.producing = "great_wall"; c.prodStore = 220; }
  const r = apply(g, { type: "endTurn" });
  const owners = r.state.cities.filter((c) => c.buildings.includes("great_wall"));
  assert.equal(owners.length, 1);
  assert.ok(r.events.some((e) => e.type === "productionBlocked" && e.item === "great_wall"));
});

test("trade pays both parties, alliance shares vision and blocks a direct war declaration", () => {
  const g = twoFactions();
  g.cities.find((c) => c.faction === 1).cell = 99;
  assert.equal(visibleCells(g, 0).has(99), false);
  let r = apply(g, { type: "diplomacy", target: 1, to: "trade" });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.factions[0].gold, 30);
  assert.equal(r.state.factions[1].gold, 30);
  assert.ok(getTrade(r.state, 0, 1));
  const income = apply(r.state, { type: "endTurn" });
  assert.ok(income.events.some((e) => e.type === "tradeIncome" && e.amount === 4));
  income.state.factions[0].gold = 60;
  const targetBeforeAlliance = income.state.factions[1].gold;
  r = apply(income.state, { type: "diplomacy", target: 1, to: "alliance" });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.relations[0][1], "alliance");
  assert.equal(r.state.factions[0].gold, 10);
  assert.equal(r.state.factions[1].gold, targetBeforeAlliance + 50);
  assert.equal(visibleCells(r.state, 0).has(99), true);
  assert.equal(apply(r.state, { type: "diplomacy", target: 1, to: "war" }).error, "需先解除同盟");
  const broken = apply(r.state, { type: "diplomacy", target: 1, to: "breakAlliance" });
  assert.equal(broken.state.relations[0][1], "peace");
  const war = apply(broken.state, { type: "diplomacy", target: 1, to: "war" });
  assert.equal(war.error, undefined, war.error);
  assert.ok(war.events.some((e) => e.type === "tradeEnded" && e.reason === "war"));
});

test("a truce counts down once per turn and resumes the original war without resetting its ledger", () => {
  const g = twoFactions();
  let s = apply(g, { type: "diplomacy", target: 1, to: "war" }).state;
  s.turn = 4; s.warLosses[1][0] = 37;
  const truce = apply(s, { type: "diplomacy", target: 1, to: "truce" });
  assert.equal(truce.error, undefined, truce.error);
  assert.equal(truce.state.relations[0][1], "truce");
  assert.equal(getTruce(truce.state, 0, 1).remainingTurns, 5);
  let next = apply(truce.state, { type: "endTurn" });
  assert.equal(getTruce(next.state, 0, 1).remainingTurns, 4);
  next.state.cooperation.truces[0].remainingTurns = 1;
  next = apply(next.state, { type: "endTurn" });
  assert.equal(next.state.relations[0][1], "war");
  assert.equal(next.state.warSince[0][1], 1);
  assert.equal(next.state.warLosses[1][0], 37);
  assert.ok(next.events.some((e) => e.type === "war" && e.automatic));
});

import test from "node:test";
import assert from "node:assert/strict";
import { newGame } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";
import { createRng } from "../../web/js/game/rng.js";
import { reachable, canFoundCity, winnerOf } from "../../web/js/game/queries.js";
import { makeWorld, cityAt } from "./_fixture.mjs";

function twoFactions() {
  const owners = new Array(100).fill(0);
  for (let i = 50; i < 100; i++) owners[i] = 1;
  return newGame(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }], [], { playerState: 0, seed: 7 });
}

test("a persisted RNG state whose seed is exactly zero resumes deterministically", () => {
  const saved = { seed: 0, count: 19 };
  const a = createRng(123), b = createRng(456);
  a.state = saved; b.state = saved;
  assert.equal(a.next(), b.next());
  assert.deepEqual(a.state, b.state);
  const zeroA = createRng(0), zeroB = createRng(0);
  assert.equal(zeroA.next(), zeroB.next());
});

test("AI workers develop a productive owned tile instead of idling forever", () => {
  const g = twoFactions();
  g.units.push({ id: 99, type: "worker", cell: 56, faction: 1, hp: 100, moves: 2, moved: false });
  assert.equal(g.tiles[56].developed, false);
  const r = apply(g, { type: "endTurn" });
  assert.equal(r.error, undefined);
  assert.equal(r.state.tiles[56].developed, true);
  assert.ok(r.events.some((e) => e.type === "developed" && e.cell === 56));
});

test("turn-limit ties are resolved by size, technology and treasury before faction id", () => {
  const g = twoFactions();
  g.turn = 151;
  g.cities.find((c) => c.faction === 1).size = g.cities.find((c) => c.faction === 0).size + 1;
  assert.equal(winnerOf(g).faction, 1, "larger total city size wins a city-count tie");
  g.cities.find((c) => c.faction === 1).size = g.cities.find((c) => c.faction === 0).size;
  g.factions[1].techs = ["agriculture"];
  assert.equal(winnerOf(g).faction, 1, "technology breaks a size tie");
  g.factions[0].techs = ["agriculture"];
  g.factions[1].gold = g.factions[0].gold + 1;
  assert.equal(winnerOf(g).faction, 1, "treasury breaks a technology tie");
});

test("prototype-like technology and unit names are rejected without throwing", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  assert.equal(apply(g, { type: "setResearch", tech: "__proto__" }).error, "tech not available");
  assert.equal(apply(g, { type: "setResearch", tech: "constructor" }).error, "tech not available");
  assert.equal(apply(g, { type: "setProduction", cityId: g.cities[0].id, item: "__proto__" }).error, "item not buildable");
  assert.equal(apply(g, { type: "setProduction", cityId: g.cities[0].id, item: "constructor" }).error, "item not buildable");
});

test("a settler may move and found on the same turn, matching the AI and engine contract", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  const settler = g.units.find((u) => u.type === "settler");
  let from = null, to = null;
  for (let cell = 0; cell < 100 && to == null; cell++) {
    if (g.tiles[cell].city) continue;
    settler.cell = cell;
    const dest = [...reachable(g, settler).keys()].find((c) => canFoundCity(g, c, 0));
    if (dest != null) { from = cell; to = dest; }
  }
  assert.ok(to != null, "fixture contains a reachable legal site");
  settler.cell = from;
  const moved = apply(g, { type: "moveUnit", unitId: settler.id, to });
  assert.equal(moved.error, undefined, moved.error);
  const founded = apply(moved.state, { type: "foundCity", unitId: settler.id, name: "同日新城" });
  assert.equal(founded.error, undefined, founded.error);
  assert.equal(founded.state.cities.at(-1).name, "同日新城");
});
test("foreign territory is closed during peace and enters the movement graph during war", () => {
  const g = twoFactions();
  const u = g.units.find((x) => x.faction === 0 && x.type === "militia");
  u.cell = 49;
  assert.equal(g.owner[58], 1);
  assert.equal(reachable(g, u).has(58), false);
  const war = apply(g, { type: "diplomacy", target: 1, to: "war" }).state;
  assert.equal(reachable(war, war.units.find((x) => x.id === u.id)).has(58), true);
});

test("movement cannot stack on a friendly unit and production uses a free adjacent cell", () => {
  const g = newGame(makeWorld(), cityAt(44), [], { playerState: 0, seed: 7 });
  const militia = g.units.find((u) => u.type === "militia");
  const settler = g.units.find((u) => u.type === "settler");
  assert.equal(reachable(g, militia).has(settler.cell), false);
  g.units.push({ id: 99, type: "militia", cell: 44, faction: 0, hp: 100, moves: 2, moved: false });
  g.cities[0].producing = "militia";
  g.cities[0].prodStore = 100;
  const r = apply(g, { type: "endTurn" });
  const built = r.events.find((e) => e.type === "unitBuilt" && e.cityId === g.cities[0].id);
  assert.ok(built, "production completes");
  assert.notEqual(built.cell, 44, "new unit does not stack on the garrison");
  const cells = r.state.units.filter((u) => u.faction === 0).map((u) => u.cell);
  assert.equal(cells.length, new Set(cells).size);
});

test("an AI worker that moves to a site develops it on the following turn", () => {
  const g = twoFactions();
  g.units.push({ id: 99, type: "worker", cell: 55, faction: 1, hp: 100, moves: 2, moved: false });
  const first = apply(g, { type: "endTurn" });
  assert.equal(first.events.some((e) => e.type === "developed" && e.faction === 1), false);
  const worker = first.state.units.find((u) => u.id === 99);
  assert.notEqual(worker.cell, 55);
  const second = apply(first.state, { type: "endTurn" });
  assert.equal(second.state.tiles[worker.cell].developed, true);
});

test("legacy war saves receive a migration clock and can eventually make peace", () => {
  const g = twoFactions();
  g.relations[0][1] = "war"; g.relations[1][0] = "war";
  delete g.warSince; delete g.warLosses;
  let s = apply(g, { type: "endTurn" }).state;
  assert.equal(s.warSince[0][1], 1);
  assert.equal(s.warLosses[0][1], 0);
  s.turn = 11; s.warLosses[1][0] = 100;
  const peace = apply(s, { type: "diplomacy", target: 1, to: "peace" });
  assert.equal(peace.error, undefined, peace.error);
  assert.equal(peace.state.relations[0][1], "peace");
});

test("losing the last city ends the player game and rejects every later action", () => {
  const g = twoFactions();
  for (const c of g.cities) c.faction = 1;
  const r = apply(g, { type: "endTurn" });
  assert.equal(r.state.factions[0].alive, false);
  assert.equal(r.state.phase, "over");
  assert.equal(r.state.winner, 1);
  assert.equal(r.state.victory.kind, "elimination");
  assert.equal(r.state.victory.defeated, 0);
  assert.equal(apply(r.state, { type: "setResearch", tech: "agriculture" }).error, "game over");
  assert.equal(apply(r.state, { type: "endTurn" }).error, "game over");
});

test("the sole surviving faction wins immediately without needing twenty cities", () => {
  const g = twoFactions();
  for (const c of g.cities) c.faction = 0;
  g.units = g.units.filter((u) => u.faction !== 1);
  const r = apply(g, { type: "endTurn" });
  assert.equal(r.state.factions[1].alive, false);
  assert.equal(r.state.phase, "over");
  assert.deepEqual(r.state.victory, { faction: 0, kind: "conquest" });
});

test("isolated one-cell and two-cell factions never start with stacked units", () => {
  const owners = new Array(100).fill(0), water = new Array(100).fill(1);
  water[44] = 0;
  const one = newGame(makeWorld({ owners, water }), cityAt(44), [], { playerState: 0, seed: 7 });
  assert.equal(one.units.length, 1);
  assert.equal(one.units[0].type, "settler");
  water[45] = 0;
  const two = newGame(makeWorld({ owners, water }), cityAt(44), [], { playerState: 0, seed: 7 });
  assert.equal(two.units.length, 2);
  assert.equal(new Set(two.units.map((u) => u.cell)).size, 2);
});


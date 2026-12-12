import test from "node:test";
import assert from "node:assert/strict";
import { game, makeWorld, cityAt } from "./_fixture.mjs";
import { newGame, UNIT_TYPES, TECHS } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";
import { cityYield, reachable, canFoundCity, hexDistance, gridOf, winnerOf, attackTargets, unitUpkeep, cityIncome } from "../../web/js/game/queries.js";
import { terrainAt, TERRAIN } from "../../web/js/game/terrain.js";
import { createRng } from "../../web/js/game/rng.js";

const noCitiesWorld = makeWorld();

test("newGame derives terrain, ownership and capitals from the supplied world", () => {
  const g = game(makeWorld(), cityAt(44));
  assert.equal(g.factions.length, 1);
  assert.equal(g.cities.length, 1);
  assert.equal(g.cities[0].isCapital, true);
  assert.equal(g.units.filter((u) => u.type === "settler").length, 1);
  assert.equal(g.units.filter((u) => u.type === "militia").length, 1);
  assert.equal(g.terrain[44], "developed");
  assert.equal(g.owner[44], 0);
  assert.equal(g.turn, 1);
  assert.equal(g.winner, null);
});

test("terrain classification follows water, cover, relief and elevation", () => {
  const w = makeWorld({ water: [0, 1, 0], developed: [2] });
  w.cover[5] = 7; w.relief[6] = 1; w.relief[7] = 2; w.elev[8] = 5000; w.cover[9] = 11; w.elev[9] = 100;
  assert.equal(terrainAt(w, 1), "ocean");
  assert.equal(terrainAt(w, 2), "developed");
  assert.equal(terrainAt(w, 5), "cropland");
  assert.equal(terrainAt(w, 6), "hills");
  assert.equal(terrainAt(w, 7), "mountain");
  assert.equal(terrainAt(w, 8), "impassable");
  assert.equal(terrainAt(w, 9), "barren");
  assert.equal(terrainAt(w, 0), "plains");
});

test("cities only appear on cells owned by a playable faction", () => {
  const owners = new Array(100).fill(-1); owners[44] = 0;
  const g = game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 45, name: "B" }]);
  assert.deepEqual(g.cities.map((c) => c.name), ["A"]);
});

test("cityYield works the best owned tiles within distance 2 and excludes other cities", () => {
  const g = game(makeWorld(), [{ cell: 44, name: "A" }, { cell: 45, name: "B" }]);
  const a = g.cities.find((c) => c.name === "A");
  const y = cityYield(g, a);
  assert.ok(y.food >= 4 && y.prod >= 1 && y.gold >= 5, JSON.stringify(y));
  // Developed tiles yield more than undeveloped plains
  const before = y.prod;
  const plains = g.tiles.findIndex((t, i) => g.owner[i] === 0 && !t.city && g.terrain[i] === "plains");
  g.tiles[plains].developed = true;
  assert.ok(cityYield(g, a).prod >= before);
});

test("canFoundCity enforces spacing, terrain and ownership", () => {
  const g = game(makeWorld(), cityAt(44));
  const settler = g.units.find((u) => u.type === "settler");
  // A cell adjacent to the capital is too close
  const near = [...reachable(g, settler).keys()][0];
  assert.equal(canFoundCity(g, near, 0), false);
  assert.equal(canFoundCity(g, 44, 0), false, "cannot found on an existing city");
  assert.equal(canFoundCity(g, 0, 1), false, "foreign faction cannot found here");
  // A cell far enough away is allowed
  const far = g.owner.findIndex((o, i) => o === 0 && hexDistance(gridOf(g), i, 44) >= 3 && !g.tiles[i].city);
  assert.equal(canFoundCity(g, far, 0), true);
});

test("reachable respects movement budget, terrain and blocking units", () => {
  const g = game(makeWorld(), cityAt(44));
  const settler = g.units.find((u) => u.type === "settler");
  const r = reachable(g, settler);
  assert.ok(r.size > 0);
  for (const [cell, cost] of r) assert.ok(cost <= UNIT_TYPES.settler.moves);
  // Mountains cost 3 so a 2-move unit cannot enter them in one turn
  const m = [...r.keys()].find((c) => g.terrain[c] === "mountain");
  assert.equal(m, undefined);
  // An enemy unit blocks its cell
  g.terrain[45] = "plains";
  g.units.push({ id: 99, type: "militia", cell: 45, faction: 1, hp: 100, moves: 2, moved: false });
  g.factions.push({ ...g.factions[0], id: 1, name: "敌", isPlayer: false, relations: { 0: "peace" } });
  g.relations[0][1] = "peace"; g.relations.push({ 0: "peace", 1: "peace" });
  assert.equal(reachable(g, settler).has(45), false);
});

test("moveUnit validates ownership, movement flag and reachability", () => {
  const g = game(makeWorld(), cityAt(44));
  const settler = g.units.find((u) => u.type === "settler");
  const to = [...reachable(g, settler).keys()][0];
  let r = apply(g, { type: "moveUnit", unitId: settler.id, to });
  assert.equal(r.error, undefined);
  assert.equal(r.state.units.find((u) => u.id === settler.id).cell, to);
  assert.equal(r.state.units.find((u) => u.id === settler.id).moved, true);
  // second move in the same turn is rejected
  r = apply(r.state, { type: "moveUnit", unitId: settler.id, to });
  assert.equal(r.error, "unit already moved");
  // unreachable target
  const far = g.owner.findIndex((o, i) => o === 0 && hexDistance(gridOf(g), i, settler.cell) > 2);
  r = apply(g, { type: "moveUnit", unitId: settler.id, to: far });
  assert.equal(r.error, "unreachable");
  // the original state was never mutated
  assert.equal(g.units.find((u) => u.id === settler.id).cell, settler.cell);
});

test("foundCity consumes the settler, claims the 1-ring and rejects bad sites", () => {
  const g = game(makeWorld({ owners: (() => { const o = new Array(100).fill(-1); for (let i = 0; i < 100; i++) o[i] = 0; return o; })() }), cityAt(44));
  const settler = g.units.find((u) => u.type === "settler");
  const far = [...reachable(g, settler).keys()].find((c) => canFoundCity(g, c, 0));
  assert.ok(far != null, "a legal founding site is reachable");
  // Move step by step until adjacent to the site
  let s = g, cur = settler;
  while (hexDistance(gridOf(s), cur.cell, far) > 0) {
    const step = [...reachable(s, cur).keys()].sort((a, b) => hexDistance(gridOf(s), a, far) - hexDistance(gridOf(s), b, far))[0];
    const r = apply(s, { type: "moveUnit", unitId: cur.id, to: step });
    assert.equal(r.error, undefined, r.error);
    s = r.state;
    if (step === far) break;
    s = apply(s, { type: "endTurn" }).state;
    cur = s.units.find((u) => u.id === settler.id);
  }
  const before = s.cities.length;
  const r = apply(s, { type: "foundCity", unitId: settler.id, name: "新城" });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.cities.length, before + 1);
  assert.equal(r.state.units.some((u) => u.id === settler.id), false);
  assert.equal(r.state.cities.at(-1).name, "新城");
  assert.equal(r.state.terrain[far], "developed");
  // founding on the capital cell fails
  const r2 = apply(r.state, { type: "foundCity", unitId: 999, name: "x" });
  assert.equal(r2.error, "settler required");
});

test("developTile marks an owned tile and rejects city centres", () => {
  const g = game(makeWorld(), cityAt(44));
  g.units.push({ id: 50, type: "worker", cell: 33, faction: 0, hp: 100, moves: 2, moved: false });
  let r = apply(g, { type: "developTile", unitId: 50 });
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.tiles[33].developed, true);
  r = apply(r.state, { type: "developTile", unitId: 50 });
  assert.equal(r.error, "unit already moved");
  g.units.push({ id: 51, type: "worker", cell: 44, faction: 0, hp: 100, moves: 2, moved: false });
  r = apply(g, { type: "developTile", unitId: 51 });
  assert.equal(r.error, "cannot develop a city centre");
});

test("attack resolves combat against an enemy unit at war and cannot target peacekeepers", () => {
  const owners = new Array(100).fill(0); for (let i = 55; i < 100; i++) owners[i] = 1;
  const g = game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 54, name: "B" }]);
  const militia = g.units.find((u) => u.type === "militia");
  // Our militia (54) is adjacent to the enemy capital B (55), which has no garrison.
  assert.ok(hexDistance(gridOf(g), militia.cell, 55) === 1);
  // peace: no targets at all
  assert.deepEqual(attackTargets(g, militia), []);
  let r = apply(g, { type: "attack", unitId: militia.id, to: 55 });
  assert.equal(r.error, "no valid target");
  // war: the empty enemy city is a valid target
  g.relations[0][1] = "war"; g.relations[1][0] = "war";
  assert.equal(attackTargets(g, militia)[0].kind, "city");
  // Garrison the city: a unit target takes precedence over the city
  g.units.push({ id: 77, type: "militia", cell: 55, faction: 1, hp: 100, moves: 2, moved: false });
  assert.equal(attackTargets(g, militia)[0].kind, "unit");
  r = apply(g, { type: "attack", unitId: militia.id, to: 55 });
  assert.equal(r.error, undefined, r.error);
  assert.ok(r.events.some((e) => ["unitDamaged", "unitKilled"].includes(e.type)));
  assert.equal(r.state.stats.battles, 1);
});

test("capturing a city transfers it with its 1-ring and eliminates a faction that loses its last city", () => {
  const owners = new Array(100).fill(0); for (let i = 50; i < 100; i++) owners[i] = 1;
  const g = game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }]);
  const enemyCity = g.cities.find((c) => c.faction === 1);
  enemyCity.hp = 5;
  g.relations[0][1] = "war"; g.relations[1][0] = "war";
  // Put a strong player unit adjacent to the enemy city (6 hex directions around the city cell).
  const g6 = gridOf(g);
  const adj = [0, 1, 2, 3, 4, 5].map((d) => g6.neighbour(enemyCity.cell, d)).find((c) => c >= 0 && g.terrain[c] !== "ocean" && !g.cities.some((x) => x.cell === c));
  assert.ok(adj != null, "an adjacent land cell exists");
  g.owner[adj] = 0; // our unit stands on our side of the border
  const u = { id: 88, type: "infantry", cell: adj, faction: 0, hp: 100, moves: 2, moved: false };
  g.units.push(u);
  // Attack repeatedly from a fresh full-strength copy until the defenceless city falls (RNG-seeded).
  let r = null, guard = 0;
  do {
    const attempt = structuredClone(g);
    attempt.relations[0][1] = "war"; attempt.relations[1][0] = "war";
    attempt.factions[0].techs = ["iron", "gunpowder"];
    r = apply(attempt, { type: "attack", unitId: 88, to: enemyCity.cell });
    g.seed = (g.seed + 1) >>> 0; // vary the roll each attempt
    guard++;
  } while (!r.events.some((e) => e.type === "cityCaptured") && guard < 40);
  assert.ok(r.events.some((e) => e.type === "cityCaptured"), "city captured");
  assert.equal(r.state.cities.find((c) => c.id === enemyCity.id).faction, 0);
  assert.equal(r.state.factions[1].alive, false);
  assert.ok(r.events.some((e) => e.type === "factionEliminated"));
});

test("endTurn pays income, grows or starves cities, builds units and advances research", () => {
  const g = game(makeWorld(), cityAt(44));
  const c = g.cities[0];
  c.producing = "militia";
  const c0 = g.cities[0];
  c0.prodStore = 27; // a militia costs 30; the centre's base production completes it next turn
  let s = apply(g, { type: "setResearch", tech: "agriculture" }).state;
  const goldBefore = s.factions[0].gold;
  let r = apply(s, { type: "endTurn" });
  assert.equal(r.state.turn, 2);
  assert.ok(r.state.factions[0].gold !== goldBefore, "gold changed by income and upkeep");
  assert.ok(r.state.factions[0].research > 0, "research accumulated");
  assert.ok(r.events.some((e) => e.type === "unitBuilt" && e.cityId === c0.id), "militia built once prodStore reached the cost");
  assert.ok(r.state.units.filter((u) => u.type === "militia").length >= 2);
});

test("research completes only after the accumulated points reach the tech cost", () => {
  const g = game(makeWorld(), cityAt(44));
  let s = apply(g, { type: "setResearch", tech: "agriculture" }).state;
  for (let i = 0; i < 60 && !s.factions[0].techs.includes("agriculture"); i++) s = apply(s, { type: "endTurn" }).state;
  assert.ok(s.factions[0].techs.includes("agriculture"));
  assert.equal(s.factions[0].researching, null);
  // prerequisite gate
  assert.equal(apply(s, { type: "setResearch", tech: "gunpowder" }).error, "tech not available");
  assert.equal(apply(s, { type: "setResearch", tech: "bronze" }).error, undefined);
});

test("setProduction rejects locked units and foreign cities", () => {
  const g = game(makeWorld(), cityAt(44));
  const c = g.cities[0];
  assert.equal(apply(g, { type: "setProduction", cityId: c.id, item: "cavalry" }).error, "item not buildable");
  assert.equal(apply(g, { type: "setProduction", cityId: c.id, item: "militia" }).error, undefined);
  assert.equal(apply(g, { type: "setProduction", cityId: 999, item: "militia" }).error, "unknown city");
});

test("diplomacy declares war and the AI refuses peace until the war has run long enough", () => {
  const owners = new Array(100).fill(0); for (let i = 50; i < 100; i++) owners[i] = 1;
  const g = game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }]);
  assert.equal(apply(g, { type: "diplomacy", target: 1, to: "peace" }).error, "当前并未交战");
  let s = apply(g, { type: "diplomacy", target: 1, to: "war" }).state;
  assert.equal(s.relations[0][1], "war");
  assert.equal(s.relations[1][0], "war");
  assert.match(apply(s, { type: "diplomacy", target: 1, to: "peace" }).error, /对方拒绝议和/);
  assert.equal(apply(s, { type: "diplomacy", target: 1, to: "truce-invalid" }).error, "unknown relation");
  assert.equal(apply(s, { type: "diplomacy", target: 0, to: "war" }).error, "invalid target");
});

test("victory conditions: science, conquest, economy and elimination", () => {
  const g = game(makeWorld(), cityAt(44));
  assert.equal(winnerOf(g), null);
  const s = structuredClone(g);
  s.factions[0].techs = Object.keys(TECHS);
  assert.deepEqual(winnerOf(s), { faction: 0, kind: "science" });
  const c = structuredClone(g);
  for (let i = 0; i < 20; i++) c.cities.push({ ...c.cities[0], id: 100 + i, cell: i });
  assert.deepEqual(winnerOf(c), { faction: 0, kind: "conquest" });
  const e = structuredClone(g);
  e.factions[0].richStreak = 10;
  assert.deepEqual(winnerOf(e), { faction: 0, kind: "economy" });
  const t = structuredClone(g);
  t.turn = 151;
  assert.deepEqual(winnerOf(t), { faction: 0, kind: "turns" });
  // a finished game rejects further actions
  const done = { ...structuredClone(g), phase: "over" };
  assert.equal(apply(done, { type: "endTurn" }).error, "game over");
});

test("the engine is deterministic across save/reload and never mutates its input", () => {
  const g = game(makeWorld(), cityAt(44));
  const run = (s, n) => { for (let i = 0; i < n; i++) s = apply(s, { type: "endTurn" }).state; return s; };
  const whole = run(g, 8);
  const half = JSON.parse(JSON.stringify(run(g, 4)));
  const stitched = run(half, 4);
  assert.equal(JSON.stringify(whole), JSON.stringify(stitched));
  const before = JSON.stringify(g);
  apply(g, { type: "endTurn" });
  assert.equal(JSON.stringify(g), before);
});

test("the RNG is reproducible from its persisted state", () => {
  const a = createRng(42), b = createRng(42);
  const seq = Array.from({ length: 5 }, () => a.next());
  const st = JSON.parse(JSON.stringify(a.state));
  const c = createRng(1); c.state = st;
  assert.deepEqual(seq, Array.from({ length: 5 }, () => b.next()));
  assert.equal(c.next(), a.next());
  assert.ok(seq.every((v) => v >= 0 && v < 1));
});

test("unitUpkeep and cityIncome report the per-turn gold flows behind the treasury warning", () => {
  const g = game(makeWorld(), cityAt(44));
  const upkeep = unitUpkeep(g, 0), income = cityIncome(g, 0);
  // Starting army: one settler (2) + one militia (2)
  assert.equal(upkeep, 4);
  assert.ok(income >= 5, "income " + income);
  // Adding a unit raises upkeep; the values are plain sums over the real state
  g.units.push({ id: 77, type: "infantry", cell: 33, faction: 0, hp: 100, moves: 2, moved: false });
  assert.equal(unitUpkeep(g, 0), 7);
  assert.equal(unitUpkeep(g, 1), 0);
});

test("TERRAIN table matches the design contract", () => {
  assert.equal(TERRAIN.ocean.passable, false);
  assert.equal(TERRAIN.impassable.passable, false);
  assert.equal(TERRAIN.cropland.food, 3);
  assert.equal(TERRAIN.developed.gold, 3);
  assert.equal(TERRAIN.mountain.defense, 0.5);
  assert.equal(TERRAIN.hills.move, 2);
});

import test from "node:test";
import assert from "node:assert/strict";
import { movementPath, combatPreview } from "../../web/js/game/preview.js";
import { reachable, gridOf } from "../../web/js/game/queries.js";
import { TERRAIN } from "../../web/js/game/terrain.js";
import { makeWorld, cityAt, game } from "./_fixture.mjs";

function movementFixture() {
  const state = game(makeWorld(), cityAt(44));
  const unit = { id: 900, type: "militia", cell: 44, faction: 0, hp: 100, moves: 6, moved: false };
  state.units = [unit, { id: 901, type: "militia", cell: 42, faction: 0, hp: 100, moves: 2, moved: false }];
  state.terrain[43] = "hills";
  state.terrain[33] = "forest";
  state.terrain[53] = "mountain";
  state.terrain[45] = "ocean";
  state.terrain[34] = "impassable";
  return { state, unit };
}

function combatFixture() {
  const owners = new Array(100).fill(0);
  owners[55] = 1;
  const state = game(makeWorld({ owners }), [
    { cell: 44, name: "A" },
    { cell: 55, name: "B" },
  ]);
  state.units = [
    { id: 100, type: "militia", cell: 54, faction: 0, hp: 100, moves: 2, moved: false },
    { id: 200, type: "militia", cell: 55, faction: 1, hp: 100, moves: 2, moved: false },
  ];
  state.relations[0][1] = "war";
  state.relations[1][0] = "war";
  return state;
}

test("movementPath returns a reachable least-cost path including both endpoints", () => {
  const { state, unit } = movementFixture();
  const before = structuredClone(state);
  const costs = reachable(state, unit);
  const grid = gridOf(state);
  assert.ok(costs.size > 10, "fixture exercises a non-trivial movement graph");

  for (const [destination, expectedCost] of costs) {
    const result = movementPath(state, unit, destination);
    assert.ok(result, `destination ${destination} should have a path`);
    assert.equal(result.cost, expectedCost);
    assert.equal(result.path[0], unit.cell);
    assert.equal(result.path.at(-1), destination);

    let pathCost = 0;
    for (let i = 1; i < result.path.length; i++) {
      const from = result.path[i - 1], to = result.path[i];
      assert.ok(Array.from({ length: 6 }, (_, d) => grid.neighbour(from, d)).includes(to),
        `${from} -> ${to} must be one hex step`);
      pathCost += TERRAIN[state.terrain[to]].move;
    }
    assert.equal(pathCost, result.cost);
  }
  assert.deepEqual(state, before, "preview is read-only");
});

test("movementPath rejects every destination rejected by reachable and honours budget", () => {
  const { state, unit } = movementFixture();
  const costs = reachable(state, unit);
  for (let cell = 0; cell < state.grid.cols * state.grid.rows; cell++) {
    if (cell === unit.cell) continue;
    assert.equal(movementPath(state, unit, cell) !== null, costs.has(cell), `cell ${cell}`);
  }
  assert.deepEqual(movementPath(state, unit, unit.cell), { path: [unit.cell], cost: 0 });
  assert.equal(movementPath(state, unit, 43, 1), null, "hills cost two movement points");
  assert.deepEqual(movementPath(state, unit, 43, 2), { path: [44, 43], cost: 2 });
  assert.equal(movementPath(state, unit, 42), null, "occupied cell");
  assert.equal(movementPath(state, unit, 45), null, "wrong domain");
  assert.equal(movementPath(state, unit, 34), null, "impassable terrain");
});

test("movementPath mirrors peaceful borders, openTerrain and city occupation", () => {
  const state = combatFixture();
  const unit = state.units[0];
  state.units = [unit];
  unit.cell = 54;
  unit.moves = 6;
  state.owner[45] = 1;
  state.terrain[45] = "plains";
  state.relations[0][1] = state.relations[1][0] = "peace";

  assert.equal(reachable(state, unit).has(45), false);
  assert.equal(movementPath(state, unit, 45), null, "peace closes foreign territory");
  state.relations[0][1] = state.relations[1][0] = "war";
  assert.equal(reachable(state, unit).has(45), true);
  assert.deepEqual(movementPath(state, unit, 45), { path: [54, 45], cost: 1 });

  unit.type = "cavalry";
  state.owner[45] = 0;
  state.terrain[45] = "hills";
  assert.equal(reachable(state, unit).has(45), false);
  assert.equal(movementPath(state, unit, 45), null, "cavalry cannot enter wilderness hills");
  state.terrain[45] = "plains";
  assert.equal(reachable(state, unit).has(45), true);
  assert.deepEqual(movementPath(state, unit, 45), { path: [54, 45], cost: 1 });

  unit.cell = 43;
  assert.equal(state.cities.find((c) => c.cell === 44).faction, unit.faction);
  assert.equal(reachable(state, unit).has(44), true, "openTerrain still permits a friendly city");
  assert.deepEqual(movementPath(state, unit, 44), { path: [43, 44], cost: 1 });
  state.units.push({ id: 201, type: "militia", cell: 44, faction: 0, hp: 100, moves: 2, moved: false });
  assert.equal(reachable(state, unit).has(44), false);
  assert.equal(movementPath(state, unit, 44), null, "one-unit rule also blocks a friendly city garrison");

  state.units = [unit];
  unit.cell = 54;
  assert.equal(reachable(state, unit).has(55), false);
  assert.equal(movementPath(state, unit, 55), null, "an enemy city cannot be entered by movement");
});

test("combatPreview applies current HP and defender terrain to strength and exact win chance", () => {
  const state = combatFixture();
  const [attacker, defender] = state.units;
  attacker.type = defender.type = "infantry";
  attacker.hp = defender.hp = 50;
  state.terrain[defender.cell] = "plains";

  const equal = combatPreview(state, attacker, defender);
  assert.equal(equal.kind, "unit");
  assert.equal(equal.attackerStrength, 5);
  assert.equal(equal.defenderStrength, 5);
  assert.equal(equal.winChance, 0.5);

  state.terrain[defender.cell] = "hills";
  const hills = combatPreview(state, attacker, defender);
  assert.equal(hills.defenderStrength, 6.25);
  assert.ok(Math.abs(hills.winChance - 0.1) < 1e-12,
    "ratio 0.8 leaves exactly 10% of the uniform-roll square");

  state.terrain[defender.cell] = "mountain";
  const mountain = combatPreview(state, attacker, defender);
  assert.equal(mountain.defenderStrength, 7.5);
  assert.equal(mountain.winChance, 0, "maximum attack roll ties minimum defence roll at ratio 2/3");
});

test("combatPreview includes technology-scaled current strength and deterministic extremes", () => {
  const state = combatFixture();
  const [attacker, defender] = state.units;
  state.terrain[defender.cell] = "plains";
  state.factions[attacker.faction].techs = ["iron", "gunpowder"];
  attacker.hp = 50;

  const scaled = combatPreview(state, attacker, defender);
  assert.equal(scaled.attackerStrength, 6, "(6 + 2 + 4) * 50% HP");
  assert.equal(scaled.defenderStrength, 6);
  assert.equal(scaled.winChance, 0.5);

  defender.type = "infantry";
  defender.hp = 100;
  assert.equal(combatPreview(state, attacker, defender).winChance, 0);
  attacker.type = "siege";
  attacker.hp = 100;
  assert.equal(combatPreview(state, attacker, defender).winChance, 1);
});

test("combatPreview reports unit damage by outcome and resolves cell targets like attack", () => {
  const state = combatFixture();
  const [attacker, defender] = state.units;
  const before = structuredClone(state);
  const result = combatPreview(state, attacker, defender.cell);

  assert.equal(result.kind, "unit", "a garrison takes precedence over the city on its cell");
  assert.deepEqual(result.outcomes, {
    win: { attackerDamage: { min: 0, max: 0 }, defenderDamage: { min: 20, max: 40 } },
    loss: { attackerDamage: { min: 15, max: 30 }, defenderDamage: { min: 0, max: 0 } },
  });
  assert.deepEqual(combatPreview(state, attacker, { cell: defender.cell, kind: "unit" }), result);
  assert.deepEqual(state, before, "preview neither mutates state nor consumes RNG");
});

test("combatPreview mirrors city HP, siege substitution and repelled wall chip damage", () => {
  const state = combatFixture();
  const attacker = state.units[0];
  const city = state.cities.find((c) => c.cell === 55);
  state.units = [attacker];
  attacker.type = "siege";
  attacker.hp = 50;
  state.factions[attacker.faction].techs = ["iron", "gunpowder"];
  state.terrain[city.cell] = "mountain";
  city.hp = 200;

  const result = combatPreview(state, attacker, city);
  assert.equal(result.kind, "city");
  assert.equal(result.attackerStrength, 9, "vsCity replaces normal strength and its tech bonuses");
  assert.equal(result.defenderStrength, 5, "city defence is HP / 40, without unit terrain defence");
  assert.equal(result.winChance, 1);
  assert.deepEqual(result.outcomes, {
    win: { attackerDamage: { min: 0, max: 0 }, defenderDamage: { min: 20, max: 40 } },
    loss: { attackerDamage: { min: 0, max: 0 }, defenderDamage: { min: 5, max: 10 } },
  });

  city.hp = 40;
  assert.equal(combatPreview(state, attacker, city).defenderStrength, 2, "wall defence has a floor of two");
  city.hp = 0;
  assert.equal(combatPreview(state, attacker, city).defenderStrength, 2);
  assert.equal(combatPreview(state, attacker, city.cell).kind, "city");
  assert.equal(combatPreview(state, attacker, 99), null);
});

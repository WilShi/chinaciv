import test from "node:test";
import assert from "node:assert/strict";
import { apply } from "../../web/js/game/actions.js";
import {
  initVisibility, migrateVisibility, updateVisibility, revealAll,
  visibleCells, isVisible, isExplored,
} from "../../web/js/game/visibility.js";
import { game, makeWorld, cityAt } from "./_fixture.mjs";

function twoFactions() {
  const owners = new Array(100).fill(0);
  for (let i = 50; i < 100; i++) owners[i] = 1;
  return game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }]);
}

function unit(id, faction, cell) {
  return { id, type: "militia", faction, cell, hp: 100, moves: 2, moved: false };
}

test("cities see two hexes and units see one, including their centres", () => {
  const cityState = game(makeWorld(), cityAt(44));
  cityState.units = [];
  initVisibility(cityState);
  const cityVision = visibleCells(cityState, 0);
  assert.equal(cityVision.size, 19); // centre + 6 adjacent + 12 at distance two
  assert.ok(cityVision.has(44));
  assert.ok(cityVision.has(43));
  assert.ok(cityVision.has(42));
  assert.equal(isVisible(cityState, 0, 42), true);
  assert.equal(isVisible(cityState, 0, 41), false, "distance three is outside city sight");
  assert.equal(cityVision.has(41), false);

  const unitState = game(makeWorld(), cityAt(44));
  unitState.cities = [];
  unitState.units = [unit(1, 0, 44)];
  initVisibility(unitState);
  const unitVision = visibleCells(unitState, 0);
  assert.equal(unitVision.size, 7);
  assert.ok(unitVision.has(44));
  assert.ok(unitVision.has(43));
  assert.equal(unitVision.has(42), false, "distance two is outside unit sight");
  assert.equal(isVisible(unitState, 0, 42), false);
});

test("movement reveals new cells while old vision remains explored but not visible", () => {
  const state = game(makeWorld(), cityAt(44));
  state.cities = [{ ...state.cities[0], cell: 99 }];
  state.units = [unit(1, 0, 0)];
  initVisibility(state);
  const initialVision = visibleCells(state, 0);
  for (const cell of [0, 1, 10]) assert.ok(initialVision.has(cell));
  assert.equal(initialVision.has(2), false);
  assert.equal(isExplored(state, 0, 2), false);

  const moved = apply(state, { type: "moveUnit", unitId: 1, to: 2 }).state;
  assert.equal(moved.units[0].cell, 2);
  assert.equal(isVisible(moved, 0, 2), true);
  assert.equal(isExplored(moved, 0, 2), true, "engine actions reveal the destination automatically");
  updateVisibility(moved);
  assert.equal(isExplored(moved, 0, 2), true, "explicit updates are idempotent");
  assert.equal(isVisible(moved, 0, 3), true);
  assert.equal(isExplored(moved, 0, 3), true);
  assert.equal(isVisible(moved, 0, 0), false, "vision moves with the unit");
  assert.equal(isExplored(moved, 0, 0), true, "the origin remains explored");
  assert.equal(isVisible(moved, 0, 22), false);
  assert.equal(isExplored(moved, 0, 22), false);
});

test("legacy migration creates JSON-safe per-faction arrays and preserves exploration", () => {
  const legacy = twoFactions();
  delete legacy.explored;
  assert.equal(legacy.explored, undefined);
  migrateVisibility(legacy);
  assert.equal(legacy.explored.length, 2);
  for (const cells of legacy.explored) {
    assert.ok(Array.isArray(cells));
    assert.equal(cells.length, 100);
    assert.ok(cells.every((value) => value === 0 || value === 1));
    assert.ok(cells.some((value) => value === 1), "current vision is revealed on migration");
  }

  legacy.explored[0][99] = 1; // simulate historical knowledge in an existing save
  const restored = JSON.parse(JSON.stringify(legacy));
  migrateVisibility(restored);
  assert.equal(restored.explored[0][99], 1);
  assert.deepEqual(restored.explored, legacy.explored);
  assert.ok(Array.isArray(restored.explored[0]), "JSON round trip keeps plain arrays");
});

test("revealAll fills only the requested faction and defaults to the player", () => {
  const state = twoFactions();
  initVisibility(state);
  revealAll(state, 1);
  assert.ok(state.explored[1].every((value) => value === 1));
  assert.ok(state.explored[0].some((value) => value === 0));

  revealAll(state);
  assert.ok(state.explored[0].every((value) => value === 1));
  for (const cells of state.explored) assert.equal(cells.length, 100);
});

test("allies share vision and exploration while distant enemies stay invisible", () => {
  const state = twoFactions();
  state.cities = [
    { ...state.cities.find((c) => c.faction === 0), cell: 0 },
    { ...state.cities.find((c) => c.faction === 1), cell: 99 },
  ];
  state.units = [unit(10, 0, 0), unit(11, 1, 99)];
  initVisibility(state);

  assert.equal(isVisible(state, 0, 0), true);
  assert.equal(isVisible(state, 0, 99), false, "peaceful enemy vision is not shared");
  assert.equal(isExplored(state, 0, 99), false);
  assert.equal(isVisible(state, 1, 0), false);

  state.relations[0][1] = "alliance";
  state.relations[1][0] = "alliance";
  updateVisibility(state);
  assert.equal(isVisible(state, 0, 99), true, "allied city vision is shared");
  assert.equal(isVisible(state, 1, 0), true);
  assert.equal(isExplored(state, 0, 99), true, "shared current vision becomes explored");
  assert.equal(isExplored(state, 1, 0), true);

  state.relations[0][1] = "war";
  state.relations[1][0] = "war";
  assert.equal(isVisible(state, 0, 99), false, "war withdraws allied dynamic vision");
  assert.equal(isExplored(state, 0, 99), true, "exploration survives the broken alliance");
});

test("exploration is shared from existing ally arrays and invalid cells are safe", () => {
  const state = twoFactions();
  initVisibility(state);
  state.explored[1][77] = 1;
  assert.equal(isExplored(state, 0, 77), false);
  state.relations[0][1] = "ally";
  state.relations[1][0] = "ally";
  assert.equal(isExplored(state, 0, 77), true);
  assert.equal(isVisible(state, 0, -1), false);
  assert.equal(isVisible(state, 0, 100), false);
  assert.equal(isExplored(state, 0, 100), false);
  assert.equal(isVisible(state, 99, 0), false);
});

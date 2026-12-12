import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newGame } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";
import { cityYields } from "../../web/js/game/queries.js";

const read = (name) => JSON.parse(readFileSync(new URL("../../web/data/" + name, import.meta.url), "utf8"));

test("a full real-data campaign preserves invariants and save/reload determinism", (t) => {
  const initial = newGame(read("world.json"), read("cities.json"), read("states.json"), { playerState: 0, seed: 7 });
  let checkpoint = null;
  function invariant(s) {
    for (const f of s.factions) {
      const food = s.cities.filter((c) => c.faction === f.id).reduce((sum, c) => sum + c.foodStore, 0);
      assert.equal(f.food, food, "food mirror at turn " + s.turn);
      assert.ok(Number.isFinite(f.gold) && Number.isFinite(f.research));
    }
    const cells = s.units.map((u) => u.cell);
    assert.equal(cells.length, new Set(cells).size, "one unit per cell at turn " + s.turn);
    const worked = [...cityYields(s).values()].flatMap((y) => y.workedTiles);
    assert.equal(worked.length, new Set(worked).size, "unique worked tiles at turn " + s.turn);
  }
  function advance(s) {
    while (s.phase !== "over" && s.turn <= 151) {
      const r = apply(s, { type: "endTurn" });
      assert.equal(r.error, undefined, r.error);
      s = r.state;
      invariant(s);
      if (s.turn === 10) checkpoint = JSON.stringify(s);
    }
    return s;
  }
  const whole = advance(initial);
  assert.ok(checkpoint, "campaign reached the turn-10 checkpoint");
  const stitched = advance(JSON.parse(checkpoint));
  assert.equal(JSON.stringify(stitched), JSON.stringify(whole));
  assert.equal(whole.phase, "over");
  assert.ok(whole.turn <= 151);
  assert.ok(whole.stats.battles > 0 && whole.stats.citiesFounded > 0);
  t.diagnostic("turn " + whole.turn + ", " + whole.victory.kind + ", " + whole.cities.length + " cities, " + whole.units.length + " units, " + whole.stats.battles + " battles");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { newGame } from "../../web/js/game/world.js";
import { apply } from "../../web/js/game/actions.js";

const read = (name) => JSON.parse(readFileSync(new URL("../../web/data/" + name, import.meta.url), "utf8"));
const world = read("world.json"), cities = read("cities.json"), states = read("states.json");

for (const seed of [7, 42, 99]) test("campaign performance and save matrix, seed " + seed, (t) => {
  const started = performance.now();
  let checkpoint = null;
  function advance(s) {
    while (s.phase !== "over" && s.turn <= 151) {
      const r = apply(s, { type: "endTurn" });
      assert.equal(r.error, undefined, r.error);
      s = r.state;
      if (s.turn === 10) checkpoint = JSON.stringify(s);
    }
    return s;
  }
  const whole = advance(newGame(world, cities, states, { playerState: 0, seed }));
  const elapsed = performance.now() - started;
  assert.ok(checkpoint, "campaign reached checkpoint");
  const stitched = advance(JSON.parse(checkpoint));
  assert.equal(JSON.stringify(stitched), JSON.stringify(whole));
  assert.equal(whole.phase, "over");
  const bytes = JSON.stringify(whole).length;
  assert.ok(elapsed < 30000, "campaign took " + elapsed.toFixed(0) + "ms");
  assert.ok(bytes < 4500000, "save fits browser storage: " + bytes);
  t.diagnostic(seed + ": " + whole.turn + " turns in " + elapsed.toFixed(0) + "ms; " + bytes + " bytes; " + whole.victory.kind);
});

import test from "node:test";
import assert from "node:assert/strict";
import { createAmbience } from "../web/js/ext/history/ambience.js";
test("ambient music is opt-in and stops cleanly", () => {
  const values = new Map(), storage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
  const music = createAmbience({ storage });
  assert.equal(music.enabled, false);
  assert.equal(music.toggle(), false, "Node without AudioContext cannot start and reports disabled");
  music.stop();
});

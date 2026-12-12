import test from "node:test";
import assert from "node:assert/strict";
import { effectProgress, soundEnabled, createFeedback } from "../../web/js/ext/game/feedback.js";

test("effect progress is bounded and reduced motion suppresses effects", () => {
  assert.equal(effectProgress(100, 500, 50), 0);
  assert.equal(effectProgress(100, 500, 350), 0.5);
  assert.equal(effectProgress(100, 500, 900), 1);
  const f = createFeedback({ storage: null, media: { matches: true } });
  assert.equal(f.effect([{ type: "move", to: 4 }]), null);
});

test("sound is opt-in and persists without requiring AudioContext", () => {
  const values = new Map();
  const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  const f = createFeedback({ storage, media: { matches: false } });
  assert.equal(f.enabled, false);
  assert.equal(f.play("move"), false);
  assert.equal(f.toggle(), true);
  assert.equal(soundEnabled(storage), true);
  const effect = f.effect([{ type: "move", to: 4 }], 100);
  assert.equal(effect.cell, 4);
  assert.equal(effectProgress(effect.start, effect.duration, effect.start + effect.duration), 1);
});

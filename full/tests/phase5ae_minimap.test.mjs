import test from "node:test";
import assert from "node:assert/strict";
import { minimapWorldPoint } from "../web/js/ui/minimapCore.js";

const rect = { left: 10, top: 20, width: 230, height: 175 };

test("minimap coordinates use the actual rendered rectangle at every scale", () => {
  assert.deepEqual(minimapWorldPoint({ clientX: 10, clientY: 20 }, rect, 5220, 3970), [0, 0]);
  assert.deepEqual(minimapWorldPoint({ clientX: 125, clientY: 107.5 }, rect, 5220, 3970), [2610, 1985]);
  assert.deepEqual(minimapWorldPoint({ clientX: 240, clientY: 195 }, rect, 5220, 3970), [5220, 3970]);
  assert.deepEqual(minimapWorldPoint({ clientX: 240, clientY: 195 }, { ...rect, width: 460, height: 350 }, 5220, 3970), [2610, 1985]);
});

test("minimap pointer positions clamp to the real world rectangle", () => {
  assert.deepEqual(minimapWorldPoint({ clientX: -1000, clientY: -1000 }, rect, 5220, 3970), [0, 0]);
  assert.deepEqual(minimapWorldPoint({ clientX: 1000, clientY: 1000 }, rect, 5220, 3970), [5220, 3970]);
  assert.deepEqual(minimapWorldPoint({ clientX: 125, clientY: 1000 }, rect, 5220, 3970), [2610, 3970]);
});

test("minimap rejects hidden or nonfinite geometry instead of jumping to NaN", () => {
  assert.equal(minimapWorldPoint({ clientX: 20, clientY: 20 }, { ...rect, width: 0 }, 5220, 3970), null);
  assert.equal(minimapWorldPoint({ clientX: NaN, clientY: 20 }, rect, 5220, 3970), null);
  assert.equal(minimapWorldPoint({ clientX: 20, clientY: 20 }, rect, 0, 3970), null);
});

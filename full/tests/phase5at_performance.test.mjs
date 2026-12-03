import test from "node:test";
import assert from "node:assert/strict";
import { staticCacheKey, staticCacheSignature, timingDistribution } from "../web/js/render/performance.js";

const keyParts = {
  lensBand: "gdp|0.4,0.6", showResources: true, dpr: 1, view: "1440x900",
  selectedCity: "ne-1159151385", resourceFilter: "power:100", layers: "roads:1:v4",
};

test("static cache key changes for every output-affecting state and layer data signature", () => {
  const base = staticCacheKey(keyParts);
  for (const [key, value] of Object.entries({
    lensBand: "gdp|0.5,0.7", showResources: false, dpr: 2, view: "1200x800",
    selectedCity: "ne-1159149925", resourceFilter: "power:200", layers: "roads:1:v5",
  })) assert.notEqual(staticCacheKey({ ...keyParts, [key]: value }), base, key);
  assert.equal(staticCacheKey(keyParts), base);
});

test("static cache signature includes pan and zoom viewport without changing key semantics", () => {
  const key = staticCacheKey(keyParts);
  const vp = { x0: 10, y0: 20, x1: 110, y1: 120, s: 2 };
  assert.equal(staticCacheSignature(null, null), null);
  assert.equal(staticCacheSignature(key, vp), `${key}|10,20,110,120,2`);
  assert.notEqual(staticCacheSignature(key, { ...vp, x0: 11 }), staticCacheSignature(key, vp));
  assert.notEqual(staticCacheSignature(key, { ...vp, s: 3 }), staticCacheSignature(key, vp));
});

test("timing distributions expose finite empty and real sample summaries", () => {
  assert.deepEqual(timingDistribution([]), { count: 0, min: 0, median: 0, max: 0, last: 0 });
  assert.deepEqual(timingDistribution([3, 1, 2]), { count: 3, min: 1, median: 2, max: 3, last: 2 });
  assert.deepEqual(timingDistribution([1, Number.NaN, 3, Number.POSITIVE_INFINITY]),
    { count: 2, min: 1, median: 3, max: 3, last: 3 });
});

class FakeCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.context = { setTransform() {}, lineCap: "", lineJoin: "" };
  }
  getContext(kind) {
    assert.equal(kind, "2d");
    return this.context;
  }
}

globalThis.OffscreenCanvas = FakeCanvas;
const { getSprite, spriteStats, clearSprites } = await import("../web/js/render/art/sprites.js");
const box = { x0: 0, y0: 0, x1: 1, y1: 1 };
const paint = () => {};

test("sprite cache retains its real 24M-pixel LRU bound and records eviction counts", () => {
  clearSprites();
  const initial = spriteStats();
  assert.equal(initial.budgetPixels, 24e6);
  for (let i = 0; i < 25; i++) getSprite(`initial-${i}`, 1000, box, paint);
  let stats = spriteStats();
  assert.equal(stats.count, 19);
  assert.equal(stats.pixels, 19e6);
  assert.equal(stats.evictions, initial.evictions + 6);
  assert.ok(stats.pixels <= stats.budgetPixels);

  const hits = stats.hits;
  getSprite("initial-6", 1000, box, paint);
  assert.equal(spriteStats().hits, hits + 1);
  for (let i = 25; i < 31; i++) getSprite(`initial-${i}`, 1000, box, paint);
  stats = spriteStats();
  assert.equal(stats.count, 19);
  assert.equal(stats.evictions, initial.evictions + 12);
  getSprite("initial-6", 1000, box, paint);
  assert.equal(spriteStats().hits, hits + 2);
  getSprite("initial-7", 1000, box, paint);
  assert.equal(spriteStats().misses, initial.misses + 32);
});

test("sprite stats are finite detached snapshots and clear releases live pixel accounting", () => {
  const first = spriteStats();
  first.pixels = -1;
  const second = spriteStats();
  assert.notEqual(second.pixels, -1);
  for (const [key, value] of Object.entries(second)) assert.ok(Number.isFinite(value), key);
  clearSprites();
  const cleared = spriteStats();
  assert.equal(cleared.count, 0);
  assert.equal(cleared.pixels, 0);
  assert.equal(cleared.budgetPixels, 24e6);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { southChinaSeaLayout } from "../web/js/app/china.js";

const world = JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url), "utf8"));
const cities = JSON.parse(readFileSync(new URL("../web/data/cities.json", import.meta.url), "utf8"));
const cam = {
  x: 2608.9015289006215, y: 2278.20988903017, scale: 0.17035815384615383, w: 390, h: 844,
  toScreen(x, y) { return [(x - this.x) * this.scale + this.w / 2, (y - this.y) * this.scale + this.h / 2]; },
};
const inset = southChinaSeaLayout(cam, world.geography);
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const rect = (p) => [p.x - p.width / 2, p.y - p.height / 2, p.x + p.width / 2, p.y + p.height / 2];

// RED on 075fd88: the helper did not exist; key labels were only written into an occluded detached cache.
test("Phase 6B final-composite mobile labels remain visible and avoid the inset", async () => {
  const { mobileCriticalLabelLayout } = await import("../web/js/app/china.js");
  assert.equal(typeof mobileCriticalLabelLayout, "function");
  const placements = mobileCriticalLabelLayout(cam, world.states, cities, inset);
  assert.deepEqual(placements.map((p) => p.text).sort(), ["台湾省", "黑龙江"].sort());
  for (const p of placements) {
    const box = rect(p);
    assert.ok(box[0] >= 0 && box[1] >= 40 && box[2] <= 390 && box[3] <= 788, { p, box });
    assert.ok(p.fontPx >= 15, { p });
    assert.equal(p.finalComposite, true);
    assert.equal(p.collision, 0, "the final label plate must clear the inset, cities and earlier critical labels");
    assert.ok(!overlaps(box, [inset.x0, inset.y0, inset.x0 + inset.width, inset.y0 + inset.height]), { p, inset: [inset.x0, inset.y0, inset.x0 + inset.width, inset.y0 + inset.height] });
  }
  assert.ok(!overlaps(rect(placements[0]), rect(placements[1])));
});

test("Phase 6B right-edge fade has a visible non-interactive continuation chevron", () => {
  const css = readFileSync(new URL("../web/css/style.css", import.meta.url), "utf8");
  assert.match(css, /\.topbar-fade-r::after\s*\{/);
  assert.match(css, /content:\s*["']›["']/);
  assert.match(css, /text-shadow:/);
});

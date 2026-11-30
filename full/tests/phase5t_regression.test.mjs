import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as china from "../web/js/app/china.js";
import { prepareWorld } from "../web/js/world.js";
import { elevColor } from "../web/js/terrain.js";

const world = JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url), "utf8"));
const ring = world.geography.find((feature) => feature.id === "100000_JD").inset[0];
const saturation = (rgb) => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb);

// The old mean saturation is 0.3292373797 after relief/shading. A non-grey fallback must improve it measurably.
test("Phase 5T Taiwan colour fallback improves the measured old rendered saturation without inventing cover", () => {
  const w = prepareWorld(world, []);
  const state = w.raw.states.findIndex((entry) => entry.fips === "710000");
  const cells = w.raw.owner.flatMap((owner, cell) => owner === state ? [cell] : []);
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const oldRenderedSaturation = 0.32923737970176176;
  const renderedSaturation = average(cells.map((cell) => saturation(w.terrainColors[cell])));
  const elevationShift = average(cells.map((cell) => Math.hypot(...w.terrainColors[cell].map((value, k) => value - elevColor(w.raw.elev[cell])[k]))));
  assert.ok(renderedSaturation >= oldRenderedSaturation + 0.04, { oldRenderedSaturation, renderedSaturation });
  assert.ok(elevationShift >= 12, { elevationShift });
  assert.ok(cells.every((cell) => world.cover[cell] === null && w.cover[cell] === null));
});

test("Phase 5T computed labels retain the existing source label_hint for readability fallback", () => {
  const w = prepareWorld(world, []);
  const state = w.raw.states.findIndex((entry) => entry.fips === "710000");
  assert.equal(w.stateLabels[state].text, "台湾省");
  assert.deepEqual(w.stateLabels[state].hint, w.raw.states[state].label_hint);
});

test("Phase 5T inset layout is 220×260 on desktop and compact but readable on mobile", () => {
  assert.equal(typeof china.southChinaSeaLayout, "function");
  const desktop = china.southChinaSeaLayout({ w: 1440, h: 900 }, world.geography);
  const mobile = china.southChinaSeaLayout({ w: 390, h: 844 }, world.geography);
  assert.equal(desktop.width, 220);
  assert.equal(desktop.height, 260);
  assert.ok(desktop.x0 >= 0 && desktop.y0 >= 40 && desktop.x0 + desktop.width <= 1440 && desktop.y0 + desktop.height <= 900);
  assert.ok(mobile.width >= 132 && mobile.width <= 160 && mobile.height >= 176 && mobile.height <= 210);
  assert.ok(mobile.x0 >= 0 && mobile.y0 >= 40 && mobile.x0 + mobile.width <= 390 && mobile.y0 + mobile.height <= 500);
});

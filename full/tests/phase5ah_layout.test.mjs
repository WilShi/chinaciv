import test from "node:test";
import assert from "node:assert/strict";
import { compactDockWidth, isCompactLandscape } from "../web/js/app/layout.js";

test("compact landscape is limited to short effective desktop viewports", () => {
  assert.equal(isCompactLandscape(512, 384), true);
  assert.equal(isCompactLandscape(480, 500), true);
  assert.equal(isCompactLandscape(700, 500), true);
  assert.equal(isCompactLandscape(390, 844), false);
  assert.equal(isCompactLandscape(390, 390), false);
  assert.equal(isCompactLandscape(720, 450), false);
  assert.equal(isCompactLandscape(512, 501), false);
});

test("compact dock widths preserve a usable adjacent map", () => {
  assert.equal(compactDockWidth(512, 384, 340), 240);
  assert.equal(compactDockWidth(600, 400, 340), 276);
  assert.equal(compactDockWidth(700, 450, 340), 300);
  assert.ok(512 - compactDockWidth(512, 384, 340) >= 270);
});

test("ordinary phone and desktop dock widths retain their existing fallback", () => {
  assert.equal(compactDockWidth(390, 844, 340), 340);
  assert.equal(compactDockWidth(720, 450, 340), 340);
  assert.equal(compactDockWidth(1440, 900, 460), 460);
});

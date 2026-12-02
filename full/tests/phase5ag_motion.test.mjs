import test from "node:test";
import assert from "node:assert/strict";
import { Camera } from "../web/js/camera.js";

function camera() {
  const cam = new Camera(6000, 4000);
  cam.resize(1440, 900);
  cam.x = 1200;
  cam.y = 1000;
  cam.scale = 0.2;
  cam.minScale = 0.05;
  cam.maxScale = 6;
  return cam;
}

test("ordinary motion keeps its existing intermediate flight", () => {
  const cam = camera();
  cam.flyTo(4200, 2600, 0.8, 750);
  cam.step(1 / 60);
  assert.equal(cam.moving, true);
  assert.ok(cam.flight);
  assert.notEqual(cam.x, 4200);
  assert.notEqual(cam.scale, 0.8);
});

test("reduced motion retains the destination for URL readers and settles before the first draw step", () => {
  const cam = camera();
  cam.reducedMotion = true;
  cam.flyTo(4200, 2600, 0.8, 750);
  assert.deepEqual({ x: cam.flight.x1, y: cam.flight.y1, scale: cam.flight.s1 }, { x: 4200, y: 2600, scale: 0.8 });
  assert.equal(cam.step(1 / 60), false);
  assert.deepEqual({ x: cam.x, y: cam.y, scale: cam.scale, flight: cam.flight }, { x: 4200, y: 2600, scale: 0.8, flight: null });
});

test("switching to reduced motion finishes an in-flight camera on the next step", () => {
  const cam = camera();
  cam.flyTo(4200, 2600, 0.8, 750);
  cam.step(1 / 60);
  assert.ok(cam.flight);
  cam.reducedMotion = true;
  assert.equal(cam.step(1 / 60), false);
  assert.deepEqual({ x: cam.x, y: cam.y, scale: cam.scale, flight: cam.flight }, { x: 4200, y: 2600, scale: 0.8, flight: null });
});

test("reduced-motion anchored zoom matches immediate zoom without an easing target", () => {
  const cam = camera();
  cam.reducedMotion = true;
  cam.zoomBy(700, 400, 1.5);
  const target = cam.zoomTarget.scale;
  assert.ok(target > cam.scale);
  assert.equal(cam.step(1 / 60), false);
  assert.equal(cam.scale, target);
  assert.equal(cam.zoomTarget, null);
  const expected = camera();
  expected.zoomAt(700, 400, 1.5);
  assert.ok(Math.abs(cam.x - expected.x) < 1e-9);
  assert.ok(Math.abs(cam.y - expected.y) < 1e-9);
});

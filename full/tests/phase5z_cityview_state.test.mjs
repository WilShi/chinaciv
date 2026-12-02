import test from "node:test";
import assert from "node:assert/strict";
import {
  SHEET_SWIPE_CLOSE, beginSheetSwipe, cityEntryHash, cityEntryState, cityHashTarget, finishSheetSwipe,
  moveSheetSwipe, resourceRestore, validCameraParameter,
} from "../web/js/ext/cityView/state.js";

const camera = { x: 10, y: 20, scale: 2 };
const nanjing = { id: "ne-1159151385" };
const ningbo = { id: "ne-1159149925" };
const swipeStart = (overrides = {}) => beginSheetSwipe({
  pointerType: "touch", mobile: true, dock: true, head: true, scrollTop: 0,
  control: false, pointerId: 7, clientY: 100, active: false, ...overrides,
});

test("entry snapshots distinguish quick-panel and direct-map origins and clone the original camera", () => {
  const quick = cityEntryState({ camera, selectedCity: nanjing, city: nanjing, quickPanelOpen: true, resourcesAvailable: true, showResources: false });
  const direct = cityEntryState({ camera, selectedCity: null, city: nanjing, quickPanelOpen: false, resourcesAvailable: true, showResources: false });
  assert.equal(quick.fromPreview, true);
  assert.equal(direct.fromPreview, false);
  assert.deepEqual(quick.prevCam, camera);
  assert.notEqual(quick.prevCam, camera);
  camera.x = 999;
  assert.equal(quick.prevCam.x, 10);
});

test("peer switches retain the single entry snapshot rather than replacing its return camera", () => {
  const cv = { city: nanjing, ...cityEntryState({ camera, selectedCity: nanjing, city: nanjing, quickPanelOpen: true, resourcesAvailable: true, showResources: true }) };
  const original = { ...cv.prevCam };
  for (const city of [ningbo, nanjing, ningbo]) cv.city = city;
  assert.deepEqual(cv.prevCam, original);
});

test("resources are forced only when available and originally off", () => {
  assert.equal(cityEntryState({ camera, selectedCity: null, city: nanjing, quickPanelOpen: false, resourcesAvailable: true, showResources: false }).forceResources, true);
  assert.equal(cityEntryState({ camera, selectedCity: null, city: nanjing, quickPanelOpen: false, resourcesAvailable: true, showResources: true }).forceResources, false);
  assert.equal(cityEntryState({ camera, selectedCity: null, city: nanjing, quickPanelOpen: false, resourcesAvailable: false, showResources: false }).forceResources, false);
});

test("resource restoration is false only for a forced layer that remains on", () => {
  assert.equal(resourceRestore(true, true), false);
  assert.equal(resourceRestore(true, false), null);
  assert.equal(resourceRestore(false, true), null);
  assert.equal(resourceRestore(false, false), null);
});

test("URL camera validation matches three finite numeric components", () => {
  assert.equal(validCameraParameter("4094,2633,2"), true);
  assert.equal(validCameraParameter("0,0,-1.5"), true);
  for (const value of [null, "", "1,2", "1,2,3,4", "1,no,2", "1,Infinity,2"]) assert.equal(validCameraParameter(value), false);
});

test("city hash targets accept only city mode with a real selected city", () => {
  assert.equal(cityHashTarget("city", nanjing), nanjing);
  assert.equal(cityHashTarget("city", null), null);
  assert.equal(cityHashTarget(null, nanjing), null);
  assert.equal(cityHashTarget("unknown", nanjing), null);
});

test("deep-link intent survives deferred installation only for a valid city-view combination", () => {
  assert.deepEqual(cityEntryHash("#city=ne-1159151385&view=city"), { city: "ne-1159151385", explicitCamera: false });
  assert.deepEqual(cityEntryHash("#view=city&city=ne-1159149925&at=1,2,3"), { city: "ne-1159149925", explicitCamera: true });
  assert.equal(cityEntryHash("#view=city"), null);
  assert.equal(cityEntryHash("#city=ne-1159151385"), null);
  assert.equal(cityEntryHash("#city=ne-1159151385&view=unknown"), null);
});

test("swipe starts from grip/head or top-level content, never from controls or an active pointer", () => {
  assert.ok(swipeStart());
  assert.ok(swipeStart({ head: false, scrollTop: 0 }));
  assert.equal(swipeStart({ head: false, scrollTop: 1 }), null);
  assert.ok(swipeStart({ head: true, scrollTop: 100 }));
  assert.equal(swipeStart({ control: true }), null);
  assert.equal(swipeStart({ active: true }), null);
  assert.equal(swipeStart({ pointerType: "mouse" }), null);
  assert.equal(swipeStart({ mobile: false }), null);
  assert.equal(swipeStart({ dock: false }), null);
});

test("swipe movement clamps upward motion and starts visual dragging only after six pixels", () => {
  const start = swipeStart();
  assert.equal(moveSheetSwipe(start, { pointerId: 7, clientY: 50, scrollTop: 0 }).dy, 0);
  assert.equal(moveSheetSwipe(start, { pointerId: 7, clientY: 106, scrollTop: 0 }).dragging, false);
  assert.equal(moveSheetSwipe(start, { pointerId: 7, clientY: 107, scrollTop: 0 }).dragging, true);
  assert.equal(moveSheetSwipe(start, { pointerId: 8, clientY: 300, scrollTop: 0 }), null);
});

test("non-head content cannot take over a sheet after it was scrolled", () => {
  const start = swipeStart({ head: false });
  assert.equal(moveSheetSwipe(start, { pointerId: 7, clientY: 200, scrollTop: 20 }).dragging, false);
  assert.equal(moveSheetSwipe(start, { pointerId: 7, clientY: 200, scrollTop: 0 }).dragging, true);
});

test("only a downward release strictly beyond 80 pixels closes", () => {
  assert.equal(SHEET_SWIPE_CLOSE, 80);
  for (const [dy, close] of [[0, false], [79, false], [80, false], [81, true]]) {
    const moved = moveSheetSwipe(swipeStart(), { pointerId: 7, clientY: 100 + dy, scrollTop: 0 });
    assert.equal(finishSheetSwipe(moved.state, { pointerId: 7 }).close, close);
  }
});

test("pointer cancellation always rebounds without closing", () => {
  const moved = moveSheetSwipe(swipeStart(), { pointerId: 7, clientY: 250, scrollTop: 0 });
  assert.deepEqual(finishSheetSwipe(moved.state, { pointerId: 7, cancelled: true }), { dy: 150, close: false });
});

test("a second pointer cannot replace or finish the original gesture", () => {
  const first = swipeStart();
  assert.equal(swipeStart({ pointerId: 8, active: !!first }), null);
  assert.equal(moveSheetSwipe(first, { pointerId: 8, clientY: 300, scrollTop: 0 }), null);
  assert.equal(finishSheetSwipe(first, { pointerId: 8 }), null);
  const moved = moveSheetSwipe(first, { pointerId: 7, clientY: 220, scrollTop: 0 });
  assert.equal(finishSheetSwipe(moved.state, { pointerId: 7 }).close, true);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  CHINA_SECTION_IDS, GENERIC_SECTION_IDS, asyncHostIsCurrent, createAlignmentLifecycle,
  optionalDataState, scrollSpyIndex, sectionScrollTop, validCitySection, visibleTabScrollLeft,
} from "../web/js/ext/cityView/sections.js";
import { cityEntryHash } from "../web/js/ext/cityView/state.js";

const spy = (overrides = {}) => scrollSpyIndex({
  scrollTop: 0, clientHeight: 500, scrollHeight: 1600, navHeight: 42,
  sectionOffsets: [180, 500, 850, 1200], ...overrides,
});

test("China retains seven real sections and the generic renderer retains six", () => {
  assert.deepEqual(CHINA_SECTION_IDS, ["citizens", "districts", "landcover", "economy", "workforce", "resources", "compare"]);
  assert.deepEqual(GENERIC_SECTION_IDS, ["citizens", "districts", "economy", "workforce", "resources", "compare"]);
  assert.equal(validCitySection("landcover", CHINA_SECTION_IDS), "landcover");
  assert.equal(validCitySection("landcover", GENERIC_SECTION_IDS), null);
});

test("section validation accepts exact known IDs and rejects missing, inherited and malformed values", () => {
  for (const id of CHINA_SECTION_IDS) assert.equal(validCitySection(id), id);
  for (const value of [null, undefined, "", "ECONOMY", " economy", "land_cover", "constructor", "__proto__", "economy&view=city"]) {
    assert.equal(validCitySection(value), null);
  }
});

test("city entry hash round-trips valid sections and safely omits invalid or missing sections", () => {
  assert.deepEqual(cityEntryHash("#city=ne-1159151385&view=city&section=landcover"), {
    city: "ne-1159151385", explicitCamera: false, section: "landcover",
  });
  assert.deepEqual(cityEntryHash("#view=city&city=ne-1159149925&at=1,2,3&section=districts"), {
    city: "ne-1159149925", explicitCamera: true, section: "districts",
  });
  assert.deepEqual(cityEntryHash("#city=ne-1159151385&view=city&section=invalid"), {
    city: "ne-1159151385", explicitCamera: false,
  });
  assert.deepEqual(cityEntryHash("#city=ne-1159151385&view=city"), {
    city: "ne-1159151385", explicitCamera: false,
  });
});

test("scroll spy selects the first section at the top and the crossed section in the middle", () => {
  assert.equal(spy(), 0);
  assert.equal(spy({ scrollTop: 100 }), 0);
  assert.equal(spy({ scrollTop: 434 }), 1);
  assert.equal(spy({ scrollTop: 784 }), 2);
  assert.equal(spy({ scrollTop: 1134 }), 3);
});

test("scroll spy forces the final section only at the actual bottom tolerance", () => {
  assert.equal(spy({ scrollTop: 900 }), 2);
  assert.equal(spy({ scrollTop: 1096 }), 3);
  assert.equal(spy({ scrollTop: 1100 }), 3);
  assert.equal(spy({ sectionOffsets: [] }), -1);
});

test("sticky offset positions a heading below the nav and clamps at both scroll limits", () => {
  assert.equal(sectionScrollTop({ sectionOffset: 850, navHeight: 42, gap: 4, scrollHeight: 1600, clientHeight: 500 }), 804);
  assert.equal(sectionScrollTop({ sectionOffset: 20, navHeight: 42, gap: 4, scrollHeight: 1600, clientHeight: 500 }), 0);
  assert.equal(sectionScrollTop({ sectionOffset: 1500, navHeight: 42, gap: 4, scrollHeight: 1600, clientHeight: 500 }), 1100);
});

test("active-tab horizontal visibility is bounded and repeated transitions are idempotent", () => {
  const first = visibleTabScrollLeft({ tabLeft: 310, tabWidth: 60, navScrollLeft: 0, navClientWidth: 200, navScrollWidth: 420 });
  assert.equal(first, 220);
  assert.equal(visibleTabScrollLeft({ tabLeft: 310, tabWidth: 60, navScrollLeft: first, navClientWidth: 200, navScrollWidth: 420 }), first);
  assert.equal(visibleTabScrollLeft({ tabLeft: 20, tabWidth: 60, navScrollLeft: 100, navClientWidth: 200, navScrollWidth: 420 }), 0);
  assert.equal(visibleTabScrollLeft({ tabLeft: 110, tabWidth: 60, navScrollLeft: 100, navClientWidth: 200, navScrollWidth: 420 }), 100);
});

function alignmentFixture() {
  const listeners = new Map();
  const timers = new Map();
  let nextTimer = 0, observer = null, disconnected = 0, aligns = 0;
  const stop = createAlignmentLifecycle({
    align: () => { aligns++; },
    observe(callback) { observer = callback; return () => { disconnected++; observer = null; }; },
    addIntervention(type, listener) { listeners.set(type, listener); },
    removeIntervention(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
    schedule(listener) { const id = ++nextTimer; timers.set(id, listener); return id; },
    cancel(id) { timers.delete(id); },
  });
  return { listeners, timers, stop, fire: () => observer?.(), get aligns() { return aligns; }, get disconnected() { return disconnected; } };
}

test("wheel, touch, keyboard and pointer intervention each cancel realignment and teardown listeners", () => {
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    const fixture = alignmentFixture();
    fixture.fire();
    assert.equal(fixture.aligns, 1);
    fixture.listeners.get(type)();
    fixture.fire();
    assert.equal(fixture.aligns, 1);
    assert.equal(fixture.listeners.size, 0);
    assert.equal(fixture.timers.size, 0);
    assert.equal(fixture.disconnected, 1);
  }
});

test("timeout and explicit teardown are idempotent and a stale observer cannot repaint", () => {
  const timeout = alignmentFixture();
  const fireTimer = [...timeout.timers.values()][0];
  fireTimer(); timeout.stop();
  assert.equal(timeout.listeners.size, 0);
  assert.equal(timeout.disconnected, 1);
  timeout.fire();
  assert.equal(timeout.aligns, 0);

  const stale = alignmentFixture();
  const oldObserver = stale.fire;
  stale.stop();
  oldObserver();
  assert.equal(stale.aligns, 0);
});

test("repeated section transitions cancel only the previous alignment lifecycle", () => {
  const first = alignmentFixture(), second = alignmentFixture();
  first.stop();
  second.fire();
  assert.equal(first.aligns, 0);
  assert.equal(second.aligns, 1);
  assert.equal(first.listeners.size, 0);
  assert.equal(second.listeners.size, 4);
  second.stop();
});

test("stale generations and disconnected hosts are rejected before async paint", () => {
  const host = { isConnected: true };
  assert.equal(asyncHostIsCurrent(host, 3, 3), true);
  assert.equal(asyncHostIsCurrent(host, 2, 3), false);
  assert.equal(asyncHostIsCurrent({ isConnected: false }, 3, 3), false);
  assert.equal(asyncHostIsCurrent(null, 3, 3), false);
});

test("optional API states distinguish loading, ready, unavailable and rejected failure", () => {
  assert.equal(optionalDataState({ rows: [] }), "ready");
  assert.equal(optionalDataState(null), "unavailable");
  assert.equal(optionalDataState(undefined), "unavailable");
  assert.equal(optionalDataState(null, true), "failed");
  assert.equal(optionalDataState({ rows: [] }, true), "failed");
});

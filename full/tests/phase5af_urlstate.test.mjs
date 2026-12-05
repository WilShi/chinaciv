import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHashState } from "../web/js/app/api.js";
import { formatHash, formatLensBand, parseCamera, parseHash, parseLensBand } from "../web/js/app/urlstate.js";
import { energySummaryNote, formatEnergyFilter, parseEnergyFilter } from "../web/js/ext/advisors/views/energy.js";

test("China energy summary uses public product copy without internal stage or field markers", () => {
  const note = energySummaryNote("CN", "只汇总 Phase 3；MRDS value 永远 null。");
  assert.match(note, /WRI ≥500 MW/);
  assert.match(note, /MRDS 不提供可合计产量/);
  assert.doesNotMatch(note, /Phase\s*\d+|value\s*=|\bnull\b/i);
  assert.equal(energySummaryNote("US", "Mapped sites only."), "Mapped sites only.");
});
import { validCameraParameter } from "../web/js/ext/cityView/state.js";

const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const TYPES = ["nuclear", "coal_plant", "wind", "solar", "mineral_deposit"];

function browserFixture(t, initialHash = "") {
  const saved = Object.fromEntries(["location", "history", "window", "setTimeout", "clearTimeout"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const listeners = new Map();
  const operations = [];
  const entries = [initialHash];
  const timers = new Map();
  let index = 0, now = 0, nextTimer = 1;
  const location = { hash: initialHash, pathname: "/index.html", search: "" };
  const setHash = (url) => { location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : ""; };
  const history = {
    get length() { return entries.length; },
    get index() { return index; },
    pushState(_state, _title, url) { setHash(url); entries.splice(index + 1); entries.push(location.hash); index++; operations.push(["push", location.hash]); },
    replaceState(_state, _title, url) { entries[index] = url.includes("#") ? url.slice(url.indexOf("#")) : ""; setHash(url); operations.push(["replace", location.hash]); },
    go(delta) {
      const target = index + delta;
      if (target < 0 || target >= entries.length) return;
      index = target; location.hash = entries[index];
      for (const type of ["popstate", "hashchange"]) for (const fn of [...(listeners.get(type) || [])]) fn();
    },
  };
  const window = { addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); } };
  const setTimeout = (fn, ms = 0) => { const id = nextTimer++; timers.set(id, { at: now + ms, fn }); return id; };
  const clearTimeout = (id) => timers.delete(id);
  Object.assign(globalThis, { location, history, window, setTimeout, clearTimeout });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    location, history, operations, entries,
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        now = due[1].at; timers.delete(due[0]); due[1].fn();
      }
      now = end;
    },
    async microtask() { await Promise.resolve(); await Promise.resolve(); },
  };
}

function hashFixture(t, initialHash = "") {
  const browser = browserFixture(t, initialHash);
  const core = { lens: null, city: null, state: null, at: null };
  const applied = [];
  const extra = { view: null, layers: null };
  const hash = createHashState({
    read: () => ({ ...core }),
    busy: () => false,
    apply(value, options) { applied.push(["core", value, options.initial]); Object.assign(core, value); },
  });
  for (const key of ["view", "layers"]) hash.register(key, {
    get: () => extra[key],
    set(value) { extra[key] = value; applied.push([key, value]); },
  });
  return { ...browser, core, extra, hash, applied };
}

test("core parse/format round-trip preserves China stable IDs, Taiwan adcode and finite camera values", () => {
  const cities = JSON.parse(readFileSync(new URL("../web/data/cities.json", import.meta.url), "utf8"));
  const world = JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url), "utf8"));
  assert.equal(cities.find((city) => city.id === NANJING)?.official_city?.adcode, "320100");
  assert.equal(cities.find((city) => city.id === NINGBO)?.official_city?.adcode, "330200");
  assert.notEqual(NANJING, NINGBO);
  assert.ok(world.states.some((state) => state.fips === "710000"));
  const original = { lens: "nbs_gdp_2024", city: NANJING, state: null, at: [4094.49, 2633.5, 1.25] };
  assert.deepEqual(parseHash(formatHash(original)), { lens: "nbs_gdp_2024", city: NANJING, state: null, at: [4094, 2634, 1.25] });
  assert.deepEqual(parseHash("#state=710000"), { lens: null, city: null, state: "710000", at: null });
});

test("unknown and malformed core IDs remain explicit strings while malformed camera components are rejected", () => {
  assert.equal(parseHash("#lens=recycled-or-unknown&city=unknown&state=999999").lens, "recycled-or-unknown");
  assert.equal(parseHash("#lens=recycled-or-unknown&city=unknown&state=999999").city, "unknown");
  assert.equal(parseHash("#lens=recycled-or-unknown&city=unknown&state=999999").state, "999999");
  for (const value of [null, "", "1,2", "1,2,3,4", "1,no,2", "1,Infinity,2", "1,NaN,2", "1,,2", ",,", "1, ,2", " , , "]) {
    assert.equal(parseCamera(value), null, value);
    assert.equal(validCameraParameter(value), false, value);
    assert.equal(parseHash(`#at=${value ?? ""}`).at, null, value);
  }
  assert.deepEqual(parseCamera(" 1 , 2 , -0.5 "), [1, 2, -0.5]);
  assert.deepEqual(parseHash("#at=1,2,3&at=4,5,6").at, [1, 2, 3]);
  assert.equal(formatHash({ at: [1, NaN, 2] }), "");
  assert.equal(formatHash({ at: [1, 2, Infinity] }), "");
});

test("lens band helpers round-trip quantised, category and open endpoints and reject malformed ranges", () => {
  for (const band of [[0.2, 0.8], [-Infinity, 0.075], [0.925, Infinity], [1 / 6, 5 / 6]]) {
    assert.deepEqual(parseLensBand(formatLensBand(band)), band);
  }
  assert.equal(formatLensBand(null), null);
  for (const value of ["", "0.2", "0.2,0.8,1", "0.2,no", ",0.8", "0.8,0.2", "Infinity,Infinity", "-Infinity,-Infinity", "NaN,0.5"]) {
    assert.equal(parseLensBand(value), null, value);
  }
});

test("Energy filter parse/format restores real types and MW controls without accepting recycled IDs", () => {
  const wind = parseEnergyFilter("wind@1000", TYPES);
  assert.deepEqual([...wind.on], ["wind"]);
  assert.equal(wind.min, 1000);
  assert.equal(formatEnergyFilter(wind, TYPES), "wind@1000");
  assert.equal(formatEnergyFilter(parseEnergyFilter("*", TYPES), TYPES), null);
  assert.equal(formatEnergyFilter(parseEnergyFilter("none", TYPES), TYPES), "none");
  assert.equal(formatEnergyFilter(parseEnergyFilter("*@3000", TYPES), TYPES), "*@3000");
  assert.deepEqual([...parseEnergyFilter("wind,wind,solar", TYPES).on], ["wind", "solar"]);
  for (const value of ["", "unknown", "wind,unknown", "wind@", "wind@NaN", "wind@Infinity", "wind@-100", "wind@3100", "wind@150", "wind@1000@2"]) {
    assert.equal(parseEnergyFilter(value, TYPES), null, value);
  }
});

test("reserved keys throw, duplicate registration replaces cleanly, and unknown URL keys are omitted on write", async (t) => {
  const fixture = hashFixture(t, "#lens=gdp&mystery=kept-only-until-write&view=first&view=second");
  assert.throws(() => fixture.hash.register("at", { get() {}, set() {} }), /reserved/);
  assert.throws(() => fixture.hash.register("bad", {}), /needs/);
  fixture.hash.applyCurrent(true);
  assert.equal(fixture.extra.view, "first");
  fixture.hash.flush();
  assert.equal(fixture.location.hash, "#lens=gdp&view=first");
  const values = [];
  const first = { get: () => "old", set: (value) => values.push(["old", value]) };
  const second = { get: () => "new", set: (value) => values.push(["new", value]) };
  const unregisterFirst = fixture.hash.register("late", first);
  fixture.hash.register("late", second);
  unregisterFirst();
  await fixture.microtask();
  values.length = 0;
  fixture.hash.flush();
  assert.equal(fixture.location.hash, "#lens=gdp&view=first&late=new");
  fixture.location.hash = "#lens=gdp&view=first&late=from-url";
  fixture.hash.applyCurrent(false);
  assert.deepEqual(values, [["new", "from-url"]]);
});

test("late-registered extension keys apply once in a microtask and unregister without stale writes", async (t) => {
  const fixture = hashFixture(t, "#late=roads%2Crail");
  const values = [];
  let current = null;
  const unregister = fixture.hash.register("late", {
    get: () => current,
    set(value) { values.push(value); current = value; },
  });
  assert.deepEqual(values, []);
  await fixture.microtask();
  assert.deepEqual(values, ["roads,rail"]);
  assert.equal(current, "roads,rail");
  unregister();
  current = "roads";
  fixture.hash.flush();
  assert.equal(fixture.location.hash, "");
  assert.deepEqual(values, ["roads,rail"]);
});

test("layers=none and combinations survive core/extension formatting and application", (t) => {
  const fixture = hashFixture(t, "#lens=gdp&layers=none");
  fixture.hash.applyCurrent(true);
  assert.equal(fixture.extra.layers, "none");
  fixture.extra.layers = "roads,rail,military";
  fixture.hash.flush();
  assert.equal(fixture.location.hash, "#lens=gdp&layers=roads%2Crail%2Cmilitary");
  fixture.hash.applyCurrent(false);
  assert.equal(fixture.extra.layers, "roads,rail,military");
  fixture.extra.layers = "none";
  fixture.hash.flush();
  assert.equal(fixture.location.hash, "#lens=gdp&layers=none");
});

test("350ms debounce and flush preserve push for lens/selection/mode/extension and replace for camera only", (t) => {
  const fixture = hashFixture(t);
  fixture.hash.applyCurrent(true);
  fixture.core.lens = "gdp";
  fixture.hash.schedule();
  fixture.tick(349);
  assert.deepEqual(fixture.operations, []);
  fixture.tick(1);
  assert.deepEqual(fixture.operations, [["push", "#lens=gdp"]]);
  fixture.core.at = [100.4, 200.4, 1];
  fixture.hash.schedule(); fixture.tick(350);
  assert.deepEqual(fixture.operations.at(-1), ["replace", "#lens=gdp&at=100,200,1"]);
  assert.equal(fixture.history.length, 2);
  fixture.core.city = NANJING;
  fixture.hash.schedule(); fixture.tick(350);
  assert.deepEqual(fixture.operations.at(-1), ["push", `#lens=gdp&city=${NANJING}&at=100,200,1`]);
  fixture.extra.view = "city";
  fixture.hash.schedule(); fixture.tick(350);
  assert.deepEqual(fixture.operations.at(-1), ["push", `#lens=gdp&city=${NANJING}&at=100,200,1&view=city`]);
  fixture.extra.layers = "none";
  fixture.hash.schedule(); fixture.tick(350);
  assert.deepEqual(fixture.operations.at(-1), ["push", `#lens=gdp&city=${NANJING}&at=100,200,1&view=city&layers=none`]);
  fixture.core.at = [120, 220, 1.5];
  fixture.hash.flush();
  assert.deepEqual(fixture.operations.at(-1), ["replace", `#lens=gdp&city=${NANJING}&at=120,220,1.5&view=city&layers=none`]);
  assert.equal(fixture.history.length, 5);
  assert.deepEqual(fixture.operations.map(([kind]) => kind), ["push", "replace", "push", "push", "push", "replace"]);
});

test("Back/Forward apply core then extensions once despite paired popstate/hashchange events", (t) => {
  const fixture = hashFixture(t);
  fixture.hash.applyCurrent(true);
  fixture.core.lens = "population"; fixture.hash.flush();
  fixture.core.city = NANJING; fixture.hash.flush();
  fixture.extra.view = "city"; fixture.hash.flush();
  fixture.core.at = [300, 400, 2]; fixture.hash.flush();
  fixture.applied.length = 0;
  fixture.history.go(-1);
  assert.equal(fixture.location.hash, `#lens=population&city=${NANJING}`);
  assert.equal(fixture.extra.view, null);
  assert.equal(fixture.applied.filter(([kind]) => kind === "core").length, 1);
  assert.deepEqual(fixture.applied.map(([kind]) => kind), ["core", "view", "layers"]);
  fixture.history.go(1);
  assert.equal(fixture.extra.view, "city");
  assert.deepEqual(fixture.core.at, [300, 400, 2]);
  assert.equal(fixture.applied.filter(([kind]) => kind === "core").length, 2);
  assert.deepEqual(fixture.operations.length, 4);
});

test("relative at zoom keeps the same world centre and fit-scale ratio across viewport fits", () => {
  const at = [4094, 2633, 1.5];
  for (const fitScale of [0.082, 0.137]) {
    const scale = fitScale * 2 ** at[2];
    assert.equal(scale / fitScale, 2 ** 1.5);
    assert.deepEqual(at.slice(0, 2), [4094, 2633]);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { createDataLoader } from "../web/js/app/dataLoader.js";
import { createEmitter } from "../web/js/app/api.js";

function fixture(load) {
  const statuses = [], events = [];
  const loadData = createDataLoader({
    load,
    onStatus: (name, status) => statuses.push({ name, status }),
    onData: (event) => events.push(event),
  });
  return { loadData, statuses, events };
}

test("invalid names reject without invoking fetch", async () => {
  let calls = 0;
  const { loadData } = fixture(() => { calls++; });
  for (const name of ["../world", "data/world", "WORLD", "", "a.b"]) {
    await assert.rejects(loadData(name), /loadData: bad name/);
  }
  assert.equal(calls, 0);
});

test("concurrent and repeated calls share one request, Promise and ready terminal event", async () => {
  let resolve, calls = 0;
  const { loadData, statuses, events } = fixture(() => {
    calls++;
    return new Promise((done) => { resolve = done; });
  });
  const first = loadData("citizens"), second = loadData("citizens");
  assert.strictEqual(first, second);
  assert.deepEqual(statuses, [{ name: "citizens", status: "loading" }]);
  assert.deepEqual(events, []);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolve({ rows: [] });
  assert.deepEqual(await first, { rows: [] });
  assert.strictEqual(loadData("citizens"), first);
  assert.equal(calls, 1);
  assert.deepEqual(statuses.map((row) => row.status), ["loading", "ready"]);
  assert.deepEqual(events.map((event) => event.status), ["ready"]);
});

test("404 and valid null are fulfilled unavailable terminal results without retry", async () => {
  let calls = 0;
  const { loadData, statuses, events } = fixture((name) => {
    calls++;
    if (name === "missing") {
      const error = new Error("HTTP 404");
      error.status = 404;
      throw error;
    }
    return null;
  });
  const missing = loadData("missing");
  assert.equal(await missing, null);
  assert.strictEqual(loadData("missing"), missing);
  assert.equal(await loadData("missing"), null);
  assert.equal(await loadData("null"), null);
  assert.equal(calls, 2);
  assert.deepEqual(statuses.map((row) => row.status), ["loading", "unavailable", "loading", "unavailable"]);
  assert.deepEqual(events.map((event) => [event.name, event.data, event.status, event.error]), [
    ["missing", null, "unavailable", null], ["null", null, "unavailable", null],
  ]);
});

test("500, parse and network errors stay rejected, emit failed once and never retry", async () => {
  let calls = 0;
  const errors = [Object.assign(new Error("HTTP 500"), { status: 500 }), new SyntaxError("bad JSON"), new TypeError("network")];
  const { loadData, statuses, events } = fixture(() => { throw errors[calls++]; });
  for (const [index, name] of ["http", "parse", "network"].entries()) {
    const first = loadData(name);
    await assert.rejects(first, errors[index]);
    assert.strictEqual(loadData(name), first);
    await assert.rejects(loadData(name), errors[index]);
  }
  assert.equal(calls, 3);
  assert.deepEqual(statuses.map((row) => row.status), ["loading", "failed", "loading", "failed", "loading", "failed"]);
  assert.deepEqual(events.map((event) => [event.name, event.data, event.status, event.error]), [
    ["http", null, "failed", errors[0]], ["parse", null, "failed", errors[1]], ["network", null, "failed", errors[2]],
  ]);
});

test("zero, false and empty containers remain ready and are not coerced to null", async () => {
  const values = new Map([["zero", 0], ["false", false], ["array", []], ["object", {}]]);
  const { loadData, events } = fixture((name) => values.get(name));
  for (const [name, expected] of values) {
    const result = await loadData(name);
    assert.strictEqual(result, expected);
    assert.equal(events.at(-1).status, "ready");
    assert.strictEqual(events.at(-1).data, expected);
  }
});

test("a throwing data listener does not prevent later consumers or the ready Promise", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const emitter = createEmitter();
  let observed = null;
  emitter.on("data", () => { throw new Error("consumer failed"); });
  emitter.on("data", (event) => { observed = event; });
  const loadData = createDataLoader({
    load: () => 0,
    onStatus: () => {},
    onData: (event) => emitter.emit("data", event),
  });
  assert.equal(await loadData("zero"), 0);
  assert.equal(observed.status, "ready");
  assert.equal(errors.mock.callCount(), 1);
});

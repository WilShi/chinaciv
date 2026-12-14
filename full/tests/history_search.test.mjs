import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHistoryIndex, searchHistory } from "../web/js/ext/history/search.js";
const manifest = JSON.parse(readFileSync(new URL("../web/data/history/manifest.json", import.meta.url)));
const aliases = JSON.parse(readFileSync(new URL("../web/data/history/aliases.json", import.meta.url)));
const eras = manifest.eras.map((id) => JSON.parse(readFileSync(new URL("../web/data/history/eras/" + id + ".json", import.meta.url))));
const index = createHistoryIndex({ eras }, aliases);
test("the global index includes all eras, people, events, works and locations", () => {
  assert.ok(index.filter((e) => e.type === "era").length === 22);
  assert.equal(index.filter((e) => e.type === "person").length, 259);
  assert.ok(index.filter((e) => e.type === "event").length > 40);
  assert.ok(index.filter((e) => e.type === "work").length > 20);
  assert.ok(index.filter((e) => e.type === "place").length > 20);
});
test("search finds people, events, works and places across eras", () => {
  assert.equal(searchHistory(index, "李白")[0].title, "李白");
  assert.equal(searchHistory(index, "安史之乱")[0].type, "event");
  assert.equal(searchHistory(index, "静夜思")[0].type, "work");
  assert.ok(searchHistory(index, "长安").some((e) => e.type === "place"));
});
test("curated aliases support alternate and traditional forms", () => {
  assert.equal(searchHistory(index, "李太白")[0].title, "李白");
  assert.equal(searchHistory(index, "安祿山之亂")[0].title, "安史之乱与登记人口变化");
  assert.equal(searchHistory(index, "靜夜思")[0].title, "静夜思");
});
test("type and era filters are respected and unknown searches return no results", () => {
  assert.ok(searchHistory(index, "李白", { type: "person" }).every((e) => e.type === "person"));
  assert.ok(searchHistory(index, "李白", { era: "tang" }).every((e) => e.eraIds.includes("tang")));
  assert.ok(searchHistory(index, "科举").length > 0, "existing sourced content mentioning 科举 should be found");
  assert.deepEqual(searchHistory(index, "绝对不存在XYZ987"), []);
});
test("ranking and ordering are deterministic", () => {
  const a = searchHistory(index, "李白"), b = searchHistory(index, "李白");
  assert.deepEqual(a, b);
  assert.equal(a[0].title, "李白");
});

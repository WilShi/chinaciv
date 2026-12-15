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
  assert.equal(index.filter((e) => e.type === "person").length, eras.reduce((n, era) => n + era.people.length, 0));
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
test("anecdotes and topics are indexed with their fields and findable by title", () => {
  const fixtureEra = {
    id: "tang", name: "唐", displayYears: "618–907", summary: { child: "简明", adult: "探究" },
    sources: [{ id: "s1", title: "来源", url: "https://example.org/source", license: "公共领域" }],
    events: [{ id: "e1", title: "事件", summary: "说明", sources: ["s1"] }], people: [{ id: "p1", name: "人物", summary: "说明", sources: ["s1"] }], works: [],
    anecdotes: [{ id: "an1", title: "卧薪尝胆", aliases: ["尝胆"], summary: "说明", origin: "《史记·越王勾践世家》", people: ["p1"], events: ["e1"], sources: ["s1"] }],
    topics: [{ id: "t1", title: "科举教育", summary: "说明", eraIds: ["song", "tang"], eventIds: ["e1"], sources: ["s1"] }],
  };
  const local = createHistoryIndex({ eras: [fixtureEra] }, { 卧薪尝胆: ["薪尝胆"] });
  const hit = searchHistory(local, "卧薪尝胆")[0];
  assert.equal(hit.id, "anecdote:tang:an1"); assert.equal(hit.type, "anecdote"); assert.equal(hit.typeLabel, "典故");
  assert.deepEqual(hit.peopleIds, ["p1"]); assert.deepEqual(hit.eventIds, ["e1"]); assert.deepEqual(hit.sources, ["s1"]);
  assert.deepEqual(hit.aliases, ["an1", "卧薪尝胆", "尝胆", "薪尝胆"]); assert.equal(hit.origin, "《史记·越王勾践世家》");
  assert.equal(searchHistory(local, "尝胆")[0].id, hit.id, "row aliases are searchable");
  assert.equal(searchHistory(local, "薪尝胆")[0].id, hit.id, "curated aliases are searchable");
  assert.equal(searchHistory(local, "越王勾践世家")[0].id, hit.id, "origin text is searchable");
  assert.equal(searchHistory(local, "卧薪尝胆", { type: "person" }).length, 0);
  const topic = searchHistory(local, "科举", { type: "topic" })[0];
  assert.equal(topic.id, "topic:tang:t1"); assert.equal(topic.typeLabel, "专题");
  assert.deepEqual(topic.eraIds, ["tang", "song"], "defining era first, then spanned eras"); assert.deepEqual(topic.eventIds, ["e1"]);
  assert.ok(searchHistory(local, "科举", { era: "song" }).some((e) => e.type === "topic"), "cross-era topics match every spanned era filter");
  assert.deepEqual(searchHistory(local, "卧薪尝胆", { era: "song" }), []);
});

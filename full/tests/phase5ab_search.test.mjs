import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_SEARCH_RESULTS, activeDescendant, adminEntry, buildSearchEntries, deduplicateEntries, normalizeSearch,
  rankSearchEntries, scoreSearchEntry, searchPopulationText, selectionPayload, wrapSelection,
} from "../web/js/app/searchCore.js";

const cities = JSON.parse(readFileSync(new URL("../web/data/cities.json", import.meta.url), "utf8"));
const states = JSON.parse(readFileSync(new URL("../web/data/states.json", import.meta.url), "utf8"));
const admins = JSON.parse(readFileSync(new URL("../web/data/admin_areas.json", import.meta.url), "utf8")).areas;
const productionEntries = () => [...buildSearchEntries({ cities, states }), ...admins.map(adminEntry)];
const ids = (entries) => entries.map((entry) => entry.city?.id || entry.area?.adcode || entry.adcode || entry.key);

const fixtureCities = [
  { id: "city-alpha", name: "Alpha", name_en: "Alpha", aliases: ["审核别名"], full: "Province One", population: 100 },
  { id: "city-alphabet", name: "Alphabet", name_en: "Alphabet", full: "Province One", population: 200 },
  { id: "city-beta", name: "Beta Alpha", name_en: "Beta Alpha", full: "Province Two", population: 300 },
  { id: "city-gamma", name: "Gamma", name_en: "Gamma", aliases: ["xxalphayy"], full: "Province Three", population: 400 },
];

test("NFKC, case, whitespace and punctuation normalize without inventing aliases", () => {
  assert.equal(normalizeSearch("  ＳＨＥＮＺＨＥＮ，\n  广东 "), "shenzhen 广东");
  assert.equal(normalizeSearch("Guangdong—Province"), "guangdong province");
  assert.equal(normalizeSearch(null), "");
  assert.equal(ids(rankSearchEntries(productionEntries(), "  Ｓｈｅｎｚｈｅｎ， "))[0], "ne-1159151215");
  assert.equal(rankSearchEntries(productionEntries(), "shen zhen").length, 0);
});

test("exact, prefix, word-prefix and substring retain their established rank order", () => {
  const entries = buildSearchEntries({ cities: fixtureCities });
  assert.deepEqual(ids(rankSearchEntries(entries, "alpha")), ["city-alpha", "city-alphabet", "city-beta", "city-gamma"]);
  assert.equal(scoreSearchEntry(entries[0], "ALPHA"), 0);
  assert.equal(scoreSearchEntry(entries[1], "alpha"), 1);
  assert.equal(scoreSearchEntry(entries[2], "alpha"), 2);
  assert.equal(scoreSearchEntry(entries[3], "alpha"), 5);
});

test("result limit is eight and duplicate stable references are removed before ranking", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `ne-${i}`, name: `测试${i}`, name_en: `Test ${i}`, population: i }));
  const entries = buildSearchEntries({ cities: [...many, many[0], many[0]] });
  const results = rankSearchEntries(entries, "test");
  assert.equal(MAX_SEARCH_RESULTS, 8);
  assert.equal(results.length, 8);
  assert.equal(new Set(ids(results)).size, 8);
  assert.equal(entries.filter((entry) => entry.city === many[0]).length, 1);
  assert.equal(deduplicateEntries([...entries, entries[0]]).length, entries.length);
});

test("Chinese, reviewed English aliases, abbreviations and production adcodes resolve exact entities", () => {
  const entries = productionEntries();
  assert.equal(ids(rankSearchEntries(entries, "广东省"))[0], "440000");
  assert.equal(ids(rankSearchEntries(entries, "Guangdong"))[0], "440000");
  assert.equal(ids(rankSearchEntries(entries, "gd"))[0], "440000");
  assert.equal(ids(rankSearchEntries(entries, "440000"))[0], "440000");
  assert.equal(ids(rankSearchEntries(entries, "320100"))[0], "320100");
  assert.equal(rankSearchEntries(entries, "320100")[0].kind, "admin");
  assert.equal(ids(rankSearchEntries(entries, "南京市"))[0], "320100");
  assert.equal(ids(rankSearchEntries(entries, "Nanjing"))[0], "ne-1159151385");
  assert.equal(ids(rankSearchEntries(entries, "Ningbo"))[0], "ne-1159149925");
});

test("Suzhou keeps both reviewed Natural Earth records with province and population disambiguation", () => {
  const results = rankSearchEntries(productionEntries(), "suzhou").filter((entry) => entry.kind === "city" && entry.englishName === "suzhou");
  assert.deepEqual(ids(results), ["ne-1159149795", "ne-1159149145"]);
  assert.deepEqual(results.map((entry) => entry.label), ["宿州", "苏州"]);
  assert.match(results[0].sub, /安徽省/);
  assert.match(results[1].sub, /江苏省/);
  assert.doesNotMatch(results[0].sub + results[1].sub, /ne-\d+/);
  assert.notEqual(results[0].pop, results[1].pop);
  assert.notEqual(results[0].city, results[1].city);
});

test("population ranks real values above zero above null, with deterministic ties", () => {
  const rows = [
    { id: "null-first", name: "Same", name_en: "Same", population: null },
    { id: "zero", name: "Same", name_en: "Same", population: 0 },
    { id: "positive", name: "Same", name_en: "Same", population: 2 },
    { id: "null-second", name: "Same", name_en: "Same", population: null },
    { id: "positive-tie", name: "Same", name_en: "Same", population: 2 },
  ];
  const entries = buildSearchEntries({ cities: rows });
  assert.deepEqual(ids(rankSearchEntries(entries, "same")), ["positive", "positive-tie", "zero", "null-first", "null-second"]);
  assert.deepEqual(ids(rankSearchEntries(entries, "same")), ids(rankSearchEntries(entries, "same")));
  assert.equal(entries.find((entry) => entry.key === "city:null-first").pop, null);
  assert.equal(entries.find((entry) => entry.key === "city:zero").pop, 0);
});

test("null population is blank while a real zero is formatted as zero, never confused", () => {
  const format = (value) => value === 0 ? "0" : `${value}`;
  assert.equal(searchPopulationText(null, format), "");
  assert.equal(searchPopulationText(0, format), "0");
  assert.equal(searchPopulationText(1250000, format), "1250000");
  assert.ok(admins.every((area) => area.population == null));
  assert.ok(adminEntry(admins[0]).pop === null);
});

test("keyboard selection wraps in both directions and empty results have no active option", () => {
  assert.equal(wrapSelection(0, 1, 3), 1);
  assert.equal(wrapSelection(2, 1, 3), 0);
  assert.equal(wrapSelection(0, -1, 3), 2);
  assert.equal(wrapSelection(-1, -1, 0), -1);
  assert.equal(activeDescendant(2), "sr-2");
  assert.equal(activeDescendant(-1), null);
});

test("selection payload maps back to the exact city, admin geometry or province index", () => {
  const [suzhou, suzhouJiangsu] = rankSearchEntries(productionEntries(), "suzhou");
  assert.deepEqual(selectionPayload(suzhouJiangsu), { kind: "city", city: suzhouJiangsu.city });
  assert.equal(selectionPayload(suzhouJiangsu).city.id, "ne-1159149145");
  assert.notEqual(selectionPayload(suzhouJiangsu).city.id, selectionPayload(suzhou).city.id);
  const nanjing = rankSearchEntries(productionEntries(), "南京市")[0];
  assert.deepEqual(selectionPayload(nanjing), { kind: "admin", area: nanjing.area });
  assert.equal(selectionPayload(nanjing).area.adcode, "320100");
  const guangdong = rankSearchEntries(productionEntries(), "440000")[0];
  assert.deepEqual(selectionPayload(guangdong), { kind: "state", index: states.findIndex((state) => state.adcode === "440000") });
  assert.equal(selectionPayload(null), null);
});

test("production index preserves all 80 city IDs, 34 province adcodes and separate Nanjing/Ningbo admin records", () => {
  const entries = productionEntries();
  assert.equal(cities.length, 80);
  assert.ok(cities.every((city) => city.peers.length === 5));
  assert.equal(entries.filter((entry) => entry.kind === "city").length, 80);
  assert.equal(entries.filter((entry) => entry.kind === "state").length, 34);
  assert.equal(new Set(entries.map((entry) => entry.key)).size, entries.length);
  assert.equal(rankSearchEntries(entries, "710000")[0].kind, "state");
  assert.notEqual(rankSearchEntries(entries, "南京市")[0].key, rankSearchEntries(entries, "Nanjing")[0].key);
  assert.equal(cities.find((city) => city.id === "ne-1159151385").official_city.adcode, "320100");
  assert.equal(cities.find((city) => city.id === "ne-1159149925").official_city.adcode, "330200");
});

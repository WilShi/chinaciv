import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildCityCompare, normalizeCityCompareSet, validCityCompareSet } from "../web/js/ext/cityView/cityCompare.js";
import { cityEntryHash } from "../web/js/ext/cityView/state.js";

const cities = JSON.parse(await readFile(new URL("../web/data/cities.json", import.meta.url), "utf8"));
const byId = new Map(cities.map((city) => [city.id, city]));
const city = (id) => byId.get(id);
const NANJING = "ne-1159151385", DONGGUAN = "ne-1159151333";

test("Nanjing size and official sets retain the current city, exact peer order and three same-scope columns", () => {
  const nanjing = city(NANJING);
  const size = buildCityCompare({ city: nanjing, peers: nanjing.peers, cityById: byId });
  assert.deepEqual(size.rows.map((row) => row.id), [NANJING, ...nanjing.peers]);
  assert.deepEqual(size.columns.map((column) => column.key), ["population", "population_min", "population_rank"]);
  assert.deepEqual(size.rows[0].values, { population: 3679000, population_min: 3087010, population_rank: 13 });
  assert.deepEqual(size.rows[1].values, { population: 3662000, population_min: 1171633, population_rank: 14 });
  assert.deepEqual(size.rows[4].values, { population: 3830000, population_min: 2720379, population_rank: 12 });

  const official = buildCityCompare({ city: nanjing, peers: nanjing.peers, set: "official", cityById: byId });
  assert.deepEqual(official.columns.map((column) => [column.key, column.year, column.unit]), [
    ["gdp_million_cny", 2024, "百万 CNY"], ["doctors", 2024, "人"], ["higher_education_students", 2024, "名学生"],
  ]);
  assert.deepEqual(official.rows[0].values, { gdp_million_cny: 1850100, doctors: 45824, higher_education_students: 834347 });
  assert.deepEqual(official.rows[1].values, { gdp_million_cny: 577700, doctors: 28082, higher_education_students: 478012 });
  assert.deepEqual(official.rows[4].values, { gdp_million_cny: null, doctors: null, higher_education_students: null });
  assert.equal(Object.hasOwn(official.rows[0].values, "population"), false);
});

test("Dongguan and its unjoined peer keep official values null rather than zero while size stays real", () => {
  const dongguan = city(DONGGUAN);
  assert.equal(dongguan.official_city, null);
  const official = buildCityCompare({ city: dongguan, peers: dongguan.peers, set: "official", cityById: byId });
  assert.deepEqual(official.rows[0].values, { gdp_million_cny: null, doctors: null, higher_education_students: null });
  assert.deepEqual(official.rows[4].values, { gdp_million_cny: null, doctors: null, higher_education_students: null });
  assert.deepEqual(official.rows[1].values, { gdp_million_cny: 902700, doctors: 41187, higher_education_students: 460484 });
  const size = buildCityCompare({ city: dongguan, peers: dongguan.peers, cityById: byId });
  assert.deepEqual(size.rows[0].values, { population: 4528000, population_min: 4528000, population_rank: 9 });
});

test("self, duplicate, malformed and unresolved peer IDs are excluded without reordering valid peers", () => {
  const current = city(NANJING);
  const peers = [current.peers[1], NANJING, current.peers[0], current.peers[1], "", "missing", null, 42, current.peers[2]];
  const model = buildCityCompare({ city: current, peers, cityById: byId });
  assert.deepEqual(model.rows.map((row) => row.id), [NANJING, current.peers[1], current.peers[0], current.peers[2]]);
  assert.equal(new Set(model.rows.map((row) => row.id)).size, model.rows.length);
});

test("zero is a real value but null and non-finite population fixtures stay null", () => {
  const current = { id: "zero", name: "零人口", population: 0, population_min: 0, ranks: { population: 0 } };
  const peer = { id: "null", name: "无人口", population: null, population_min: undefined, ranks: { population: NaN } };
  const model = buildCityCompare({ city: current, peers: [peer] });
  assert.deepEqual(model.rows[0].values, { population: 0, population_min: 0, population_rank: 0 });
  assert.deepEqual(model.rows[1].values, { population: null, population_min: null, population_rank: null });
  assert.deepEqual(model.maxima, { population: 1, population_min: 1, population_rank: 1 });
});

test("official records never borrow NE population or fabricate per-capita and other unavailable indicators", () => {
  const current = { id: "official", name: "行政区", population: 100, official_city: { gdp_million_cny: 2000, doctors: null, higher_education_students: 30 } };
  const model = buildCityCompare({ city: current, peers: [], set: "official" });
  assert.deepEqual(model.rows[0].values, { gdp_million_cny: 2000, doctors: null, higher_education_students: 30 });
  assert.equal(Object.keys(model.rows[0].values).some((key) => /per_capita|growth|income|housing|employment/i.test(key)), false);
});

test("only exact size and official tokens are valid; illegal and missing values fall back to size", () => {
  assert.equal(validCityCompareSet("size"), "size");
  assert.equal(validCityCompareSet("official"), "official");
  for (const value of [null, undefined, "", "SIZE", "housing", "__proto__", "official&section=compare", 0]) {
    assert.equal(validCityCompareSet(value), null);
    assert.equal(normalizeCityCompareSet(value), "size");
  }
});

test("deferred City View entry preserves a valid compare set and drops an illegal one", () => {
  assert.deepEqual(cityEntryHash(`#city=${NANJING}&view=city&section=compare&compare=official`), {
    city: NANJING, explicitCamera: false, section: "compare", compare: "official",
  });
  assert.deepEqual(cityEntryHash(`#city=${NANJING}&view=city&section=compare&compare=housing`), {
    city: NANJING, explicitCamera: false, section: "compare",
  });
});

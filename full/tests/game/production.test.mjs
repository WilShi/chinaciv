import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newGame } from "../../web/js/game/world.js";
import { cityYields } from "../../web/js/game/queries.js";

const read = (name) => JSON.parse(readFileSync(new URL("../../web/data/" + name, import.meta.url), "utf8"));
const world = read("world.json"), cities = read("cities.json"), states = read("states.json");

test("real provincial capitals are not replaced by nearby larger Natural Earth cities", () => {
  const g = newGame(world, cities, states, { playerState: 0, seed: 7 });
  const expected = {
    "辽宁省": "沈阳", "吉林省": "长春", "黑龙江省": "哈尔滨", "福建省": "福州",
    "山东省": "济南", "湖北省": "武汉", "湖南省": "长沙", "广西壮族自治区": "南宁", "重庆市": "重庆",
  };
  for (const [province, capital] of Object.entries(expected)) {
    const f = g.factions.find((x) => x.name === province);
    const c = g.cities.find((x) => x.cell === f.capitalCell);
    assert.equal(c.name, capital, province);
    assert.equal(c.isCapital, true);
  }
});

test("no worked tile is counted by two cities in the real starting world", () => {
  const g = newGame(world, cities, states, { playerState: 0, seed: 7 });
  const yields = cityYields(g);
  const all = [...yields.values()].flatMap((y) => y.workedTiles);
  assert.ok(all.length > 0);
  assert.equal(all.length, new Set(all).size);
  assert.equal(yields.size, g.cities.length);
});

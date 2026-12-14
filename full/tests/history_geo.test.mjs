import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { project } from "../web/js/ext/history/geo.js";
const world = JSON.parse(readFileSync(new URL("../web/data/world.json", import.meta.url)));
const cities = JSON.parse(readFileSync(new URL("../web/data/cities.json", import.meta.url)));
test("historical point projection matches production Albers coordinates", () => {
  for (const city of cities.filter((c) => ["北京", "西安", "成都"].includes(c.name))) {
    const [x, y] = project(city.coordinates[0], city.coordinates[1], world.projection);
    assert.ok(Math.hypot(x - city.x, y - city.y) < 30, city.name + " projection delta " + Math.hypot(x - city.x, y - city.y));
  }
});

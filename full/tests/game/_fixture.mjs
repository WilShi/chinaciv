// Shared fixture: a tiny synthetic world so unit tests are fast and independent of production data.
import { newGame } from "../../web/js/game/world.js";
import { makeGrid } from "../../web/js/hex.js";

export const COLS = 10, ROWS = 10, RADIUS = 25;
/** Build a synthetic world: `layout(u, owner, water)` returns per-cell terrain hints. */
export function makeWorld({ cols = COLS, rows = ROWS, owners = null, water = null, developed = null } = {}) {
  const n = cols * rows;
  const owner = owners ? owners.slice() : new Array(n).fill(0);
  const w = water ? water.slice() : new Array(n).fill(0);
  const states = [];
  for (let i = 0; i <= Math.max(...owner); i++) states.push({ name: "势力" + i, name_en: "Faction " + i, abbr: "F" + i, mainland: true, label_hint: null });
  const cover = new Array(n).fill(0);
  (developed || []).forEach((i) => { cover[i] = 9; });
  return { grid: { cols, rows, radius: RADIUS }, water: w, cover, relief: new Array(n).fill(0), elev: new Array(n).fill(10), owner, states };
}
export const plainWorld = (opts) => makeWorld(opts);
export const noCities = [];
/** A city list that places one city per faction at the given cell. */
export function cityAt(cell, name = "城") { return [{ cell, name, name_en: name, population: 1000000 }]; }
export function game(world = plainWorld(), cities = cityAt(44), opts = {}) {
  return newGame(world, cities, [], { playerState: 0, seed: 7, ...opts });
}
export { makeGrid };

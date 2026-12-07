// Read-only queries over a game state. Pure, no mutation. See docs/GAME_DESIGN.md.
import { UNIT_TYPES, TECHS, MAX_TURNS } from "./world.js";
import { TERRAIN } from "./terrain.js";
import { makeGrid } from "../hex.js";

export const gridOf = (s) => makeGrid({ ...s.grid, radius: s.grid.radius ?? 25 });
export function cityAt(state, cell) { return state.cities.find((c) => c.cell === cell) || null; }
export function unitAt(state, cell, excludeId = null) { return state.units.find((u) => u.cell === cell && u.id !== excludeId) || null; }
export const unitType = (u) => UNIT_TYPES[u.type];
export function atWar(state, a, b) { return a !== b && state.relations[a]?.[b] === "war"; }
export function hasTech(state, f, tech) { return state.factions[f].techs.includes(tech); }
export function techAvailable(state, f, tech) {
  const t = TECHS[tech];
  return !!t && !hasTech(state, f, tech) && t.requires.every((r) => hasTech(state, f, r));
}
export function unitStrength(state, unit) {
  let v = unitType(unit).strength;
  if (hasTech(state, unit.faction, "iron")) v += 2;
  if (hasTech(state, unit.faction, "gunpowder")) v += 4;
  return v;
}
export function unitBuildable(state, f, type) {
  const t = UNIT_TYPES[type];
  return !!t && (!t.tech || hasTech(state, f, t.tech));
}
/** Hex distance in odd-r offset coordinates via cube conversion. */
export function hexDistance(g, a, b) {
  const toCube = (i) => {
    const col = i % g.cols, row = (i / g.cols) | 0;
    const x = col - ((row - (row & 1)) >> 1);
    return { x, z: row, y: -x - row };
  };
  const A = toCube(a), B = toCube(b);
  return Math.max(Math.abs(A.x - B.x), Math.abs(A.y - B.y), Math.abs(A.z - B.z));
}
/** Every cell within hex distance k of `cell`, excluding the centre. */
export function ringCells(state, cell, k) {
  const g = gridOf(state), seen = new Set([cell]), out = [];
  let frontier = [cell];
  for (let ring = 0; ring < k; ring++) {
    const next = [];
    for (const c of frontier) for (let d = 0; d < 6; d++) {
      const j = g.neighbour(c, d);
      if (j >= 0 && !seen.has(j)) { seen.add(j); out.push(j); next.push(j); }
    }
    frontier = next;
  }
  return out;
}
export function tileYield(state, cell, faction) {
  const y = TERRAIN[state.terrain[cell]];
  const dev = state.tiles[cell].developed ? 1 : 0;
  const crop = state.terrain[cell] === "cropland" && hasTech(state, faction, "agriculture") ? 1 : 0;
  return { food: y.food + dev + crop, prod: y.prod + dev, gold: y.gold };
}
/** Per-turn yield of a city: centre + the best `size` owned tiles within distance 2. */
export function cityYield(state, city) {
  const f = city.faction;
  const centre = tileYield(state, city.cell, f);
  let food = 2 + centre.food, prod = 1 + centre.prod, gold = 2 + centre.gold;
  const tiles = ringCells(state, city.cell, 2)
    .filter((c) => state.owner[c] === f && !cityAt(state, c))
    .map((c) => ({ c, ...tileYield(state, c, f) }))
    .sort((a, b) => (b.food + 1.2 * b.prod + 0.8 * b.gold) - (a.food + 1.2 * a.prod + 0.8 * a.gold));
  for (let k = 0; k < city.size && k < tiles.length; k++) { food += tiles[k].food; prod += tiles[k].prod; gold += tiles[k].gold; }
  if (hasTech(state, f, "bureaucracy")) gold += 2;
  return { food, prod, gold };
}
export function canFoundCity(state, cell, faction) {
  const t = state.terrain[cell];
  if (t === "ocean" || t === "impassable") return false;
  if (cityAt(state, cell)) return false;
  if (state.owner[cell] !== faction) return false;
  return !state.cities.some((c) => hexDistance(gridOf(state), cell, c.cell) < 3);
}
/** Movement cost to every reachable cell this turn (Dijkstra). Enemy units/cities block. */
export function reachable(state, unit, budget = unit.moves) {
  const g = gridOf(state), start = unit.cell;
  const dist = new Map([[start, 0]]), pq = [[0, start]];
  const water = unitType(unit).domain === "water";
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, cur] = pq.shift();
    if (d > (dist.get(cur) ?? Infinity)) continue;
    for (let dir = 0; dir < 6; dir++) {
      const j = g.neighbour(cur, dir);
      if (j < 0) continue;
      const t = state.terrain[j];
      if (t === "impassable") continue;
      if (water ? t !== "ocean" : t === "ocean") continue;
      const occ = unitAt(state, j, unit.id);
      if (occ && occ.faction !== unit.faction) continue;
      const city = cityAt(state, j);
      if (city && city.faction !== unit.faction) continue;
      if (city && occ) continue;
      const cost = TERRAIN[t].move;
      if (!Number.isFinite(cost)) continue;
      const nd = d + cost;
      if (nd > budget || nd >= (dist.get(j) ?? Infinity)) continue;
      dist.set(j, nd); pq.push([nd, j]);
    }
  }
  dist.delete(start);
  return dist;
}
export function attackTargets(state, unit) {
  const g = gridOf(state), out = [];
  if (unitType(unit).strength <= 0) return out;
  for (let d = 0; d < 6; d++) {
    const j = g.neighbour(unit.cell, d);
    if (j < 0) continue;
    const enemyUnit = unitAt(state, j);
    const enemyCity = cityAt(state, j);
    if (enemyUnit && enemyUnit.faction !== unit.faction && atWar(state, unit.faction, enemyUnit.faction)) out.push({ cell: j, kind: "unit" });
    else if (!enemyUnit && enemyCity && enemyCity.faction !== unit.faction && atWar(state, unit.faction, enemyCity.faction)) out.push({ cell: j, cityId: enemyCity.id, kind: "city" });
  }
  return out;
}
export function winnerOf(state) {
  if (state.winner != null) return state.victory;
  for (const f of state.factions) {
    if (!f.alive) continue;
    const n = state.cities.filter((c) => c.faction === f.id).length;
    if (n >= 20) return { faction: f.id, kind: "conquest" };
    if (f.techs.length === Object.keys(TECHS).length) return { faction: f.id, kind: "science" };
    if (f.richStreak >= 10) return { faction: f.id, kind: "economy" };
  }
  if (state.turn > MAX_TURNS) {
    const best = state.factions.filter((f) => f.alive).map((f) => ({ f, n: state.cities.filter((c) => c.faction === f.id).length })).sort((a, b) => b.n - a.n)[0];
    return best ? { faction: best.f.id, kind: "turns" } : null;
  }
  return null;
}
export function aliveFactions(state) { return state.factions.filter((f) => f.alive); }
export function citiesOf(state, f) { return state.cities.filter((c) => c.faction === f); }
export function unitsOf(state, f) { return state.units.filter((u) => u.faction === f); }
export function nextTechCost(state, f) { const f0 = state.factions[f]; return f0.researching ? TECHS[f0.researching].cost : null; }
/** Per-turn gold upkeep of a faction's units. */
export function unitUpkeep(state, f) {
  return unitsOf(state, f).reduce((sum, u) => sum + (unitType(u).upkeep || 0), 0);
}
/** Per-turn gold income of a faction's cities (before upkeep). */
export function cityIncome(state, f) {
  return citiesOf(state, f).reduce((sum, c) => sum + cityYield(state, c).gold, 0);
}

// Fog of war: persistent per-faction exploration plus dynamic, alliance-shared vision.
// The update helpers mutate and return state so they can be used by the engine's cloned-state actions.

const CITY_SIGHT = 2;
const UNIT_SIGHT = 1;

function cellCount(state) {
  return (state.grid?.cols ?? 0) * (state.grid?.rows ?? 0);
}

function validCell(state, cell) {
  return Number.isInteger(cell) && cell >= 0 && cell < cellCount(state);
}

function hasFaction(state, faction) {
  return state.factions?.some((f) => f.id === faction) ?? false;
}

function allied(state, a, b) {
  if (a === b) return true;
  const direct = state.relations?.[a]?.[b] ?? state.factions?.[a]?.relations?.[b];
  return direct === "alliance" || direct === "ally";
}

function ensureExplored(state) {
  const n = cellCount(state);
  const previous = Array.isArray(state.explored) ? state.explored : [];
  state.explored = (state.factions || []).map((faction) => {
    const old = previous[faction.id];
    const cells = new Array(n).fill(0);
    if (Array.isArray(old)) {
      for (let i = 0; i < Math.min(n, old.length); i++) cells[i] = old[i] ? 1 : 0;
    }
    return cells;
  });
  return state;
}

function toCube(state, cell) {
  const cols = state.grid.cols;
  const row = Math.floor(cell / cols), col = cell % cols;
  const x = col - ((row - (row & 1)) >> 1);
  return { x, z: row, y: -x - row };
}

function distance(state, a, b) {
  const A = toCube(state, a), B = toCube(state, b);
  return Math.max(Math.abs(A.x - B.x), Math.abs(A.y - B.y), Math.abs(A.z - B.z));
}

function addWithin(state, origin, radius, out) {
  if (!validCell(state, origin)) return;
  const cols = state.grid.cols, rows = state.grid.rows;
  const seen = new Set([origin]);
  let frontier = [origin];
  out.add(origin);
  for (let ring = 0; ring < radius; ring++) {
    const next = [];
    for (const cell of frontier) {
      const row = Math.floor(cell / cols), col = cell % cols;
      // odd-r pointy-top neighbours: E, SE, SW, W, NW, NE.
      const offsets = row & 1
        ? [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]]
        : [[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]];
      for (const [dc, dr] of offsets) {
        const c = col + dc, r = row + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const neighbour = r * cols + c;
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        out.add(neighbour);
        next.push(neighbour);
      }
    }
    frontier = next;
  }
}

/** Return the cells currently seen by faction, including direct allies' vision. */
export function visibleCells(state, faction = state.player) {
  const out = new Set();
  if (!hasFaction(state, faction)) return out;
  for (const city of state.cities || []) {
    if (allied(state, faction, city.faction)) addWithin(state, city.cell, CITY_SIGHT, out);
  }
  for (const unit of state.units || []) {
    if (allied(state, faction, unit.faction)) addWithin(state, unit.cell, UNIT_SIGHT, out);
  }
  return out;
}

/** Test current vision without retaining it as exploration. */
export function isVisible(state, faction, cell) {
  if (!hasFaction(state, faction) || !validCell(state, cell)) return false;
  for (const city of state.cities || []) {
    if (validCell(state, city.cell) && allied(state, faction, city.faction)
      && distance(state, cell, city.cell) <= CITY_SIGHT) return true;
  }
  for (const unit of state.units || []) {
    if (validCell(state, unit.cell) && allied(state, faction, unit.faction)
      && distance(state, cell, unit.cell) <= UNIT_SIGHT) return true;
  }
  return false;
}

/** Test persistent exploration; allies can read one another's exploration arrays. */
export function isExplored(state, faction, cell) {
  if (!hasFaction(state, faction) || !validCell(state, cell)) return false;
  for (const f of state.factions || []) {
    if (allied(state, faction, f.id) && state.explored?.[f.id]?.[cell]) return true;
  }
  return false;
}

/** Persist all cells currently visible to every faction. Existing exploration is never cleared. */
export function updateVisibility(state) {
  ensureExplored(state);
  for (const faction of state.factions || []) {
    for (const cell of visibleCells(state, faction.id)) state.explored[faction.id][cell] = 1;
  }
  return state;
}

/** Initialise exploration, or migrate a legacy/partial save while preserving known cells. */
export function migrateVisibility(state) {
  return updateVisibility(state);
}

/** New games and old saves use the same non-destructive initialisation path. */
export function initVisibility(state) {
  return migrateVisibility(state);
}

/** Reveal the whole map for one faction (the current player by default), or all with null. */
export function revealAll(state, faction = state.player) {
  ensureExplored(state);
  const factions = faction == null ? (state.factions || []).map((f) => f.id) : [faction];
  for (const id of factions) {
    if (!hasFaction(state, id)) continue;
    state.explored[id].fill(1);
  }
  return state;
}

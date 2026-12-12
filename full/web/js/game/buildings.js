// Building and wonder rules. Pure queries over plain game-state objects.
// Only the low-level hex helper is imported: this module must not depend on world.js or queries.js,
// because those modules consume building effects during production and income queries.
import { makeGrid } from "../hex.js";

const definition = (x) => Object.freeze({
  ...x,
  yields: Object.freeze({ ...(x.yields || {}) }),
  ...(x.veteran ? { veteran: Object.freeze({ ...x.veteran }) } : {}),
});

const DEFINITIONS = [
  definition({
    id: "granary", name: "粮仓", kind: "building", cost: 60, tech: "agriculture",
    coastal: false, unique: false, yields: { food: 2 },
    description: "每回合为所在城市提供 +2 食物。",
  }),
  definition({
    id: "market", name: "市场", kind: "building", cost: 80, tech: null,
    coastal: false, unique: false, yields: { gold: 3 },
    description: "每回合为所在城市提供 +3 金币。",
  }),
  definition({
    id: "workshop", name: "工坊", kind: "building", cost: 100, tech: "bronze",
    coastal: false, unique: false, yields: { prod: 2 },
    description: "每回合为所在城市提供 +2 产能。",
  }),
  definition({
    id: "library", name: "藏书阁", kind: "building", cost: 100, tech: "bureaucracy",
    coastal: false, unique: false, yields: { research: 2 },
    description: "每回合为所属势力提供 +2 科技点。",
  }),
  definition({
    id: "barracks", name: "军营", kind: "building", cost: 90, tech: "bronze",
    coastal: false, unique: false, yields: {}, veteran: { level: 1, strengthBonus: 2 },
    description: "本城新训练单位获得 1 级老兵与 +2 战斗力。",
  }),
  definition({
    id: "harbor", name: "港口", kind: "building", cost: 110, tech: "shipbuilding",
    coastal: true, unique: false, yields: { food: 1, gold: 3 },
    description: "仅邻海城市可建；每回合 +1 食物、+3 金币。",
  }),
  definition({
    id: "great_wall", name: "万里长城", kind: "wonder", cost: 220, tech: "bronze",
    coastal: false, unique: true, yields: { prod: 3 },
    description: "全图唯一；每回合为所在城市提供 +3 产能。",
  }),
  definition({
    id: "grand_canal", name: "大运河", kind: "wonder", cost: 240, tech: "bureaucracy",
    coastal: false, unique: true, yields: { food: 2, gold: 4 },
    description: "全图唯一；每回合 +2 食物、+4 金币。",
  }),
];

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** All definitions keyed by production item id. Wonders use kind="wonder" and unique=true. */
export const BUILDINGS = Object.freeze(Object.fromEntries(DEFINITIONS.map((x) => [x.id, x])));
export const NORMAL_BUILDINGS = Object.freeze(Object.fromEntries(DEFINITIONS.filter((x) => x.kind === "building").map((x) => [x.id, x])));
export const WONDERS = Object.freeze(Object.fromEntries(DEFINITIONS.filter((x) => x.kind === "wonder").map((x) => [x.id, x])));
export const BUILDING_ORDER = Object.freeze(DEFINITIONS.map((x) => x.id));

export function buildingDef(id) {
  return typeof id === "string" && own(BUILDINGS, id) ? BUILDINGS[id] : null;
}
export function isBuilding(id) { return buildingDef(id) !== null; }
export function isWonder(id) { return buildingDef(id)?.kind === "wonder"; }

function resolveCity(state, cityOrId) {
  if (cityOrId && typeof cityOrId === "object") return cityOrId;
  return Array.isArray(state?.cities) ? state.cities.find((city) => city.id === cityOrId) || null : null;
}

function knownBuildingIds(city) {
  if (!Array.isArray(city?.buildings)) return [];
  const ids = city.buildings.map((entry) => typeof entry === "string" ? entry : entry?.id);
  return [...new Set(ids.filter((id) => buildingDef(id) !== null))];
}

/** Supports both the canonical string ids and migrated {id} entries without counting duplicates twice. */
export function hasBuilding(city, id) {
  return Array.isArray(city?.buildings) && city.buildings.some((entry) => entry === id || entry?.id === id);
}

/** A city is coastal when at least one of its six real grid neighbours is ocean. */
export function isCoastalCity(state, cityOrId) {
  const city = resolveCity(state, cityOrId);
  const cols = state?.grid?.cols, rows = state?.grid?.rows;
  if (!city || !Number.isInteger(city.cell) || city.cell < 0 ||
      !Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0 ||
      city.cell >= cols * rows || !Array.isArray(state?.terrain)) return false;
  const grid = makeGrid({ cols, rows, radius: state.grid.radius ?? 25 });
  for (let direction = 0; direction < 6; direction++) {
    const cell = grid.neighbour(city.cell, direction);
    if (cell >= 0 && state.terrain[cell] === "ocean") return true;
  }
  return false;
}

/** Return the city holding a wonder anywhere on the map, regardless of faction. */
export function wonderCity(state, id) {
  if (!isWonder(id) || !Array.isArray(state?.cities)) return null;
  return state.cities.find((city) => hasBuilding(city, id)) || null;
}
export function wonderBuilt(state, id) { return wonderCity(state, id) !== null; }

/**
 * Detailed build gate. reason is null when ok, otherwise one of:
 * unknown-building, unknown-city, already-built, wonder-built, tech-required, coast-required.
 */
export function buildingStatus(state, cityOrId, id) {
  const def = buildingDef(id);
  if (!def) return { ok: false, reason: "unknown-building" };
  const city = resolveCity(state, cityOrId);
  if (!city) return { ok: false, reason: "unknown-city" };
  if (hasBuilding(city, id)) return { ok: false, reason: "already-built" };
  if (def.unique && Array.isArray(state?.cities) && state.cities.some((other) => hasBuilding(other, id))) {
    return { ok: false, reason: "wonder-built" };
  }
  const factions = Array.isArray(state?.factions) ? state.factions : [];
  const faction = factions.find((entry) => entry.id === city.faction) || factions[city.faction];
  const techs = Array.isArray(faction?.techs) ? faction.techs : [];
  if (def.tech && !techs.includes(def.tech)) return { ok: false, reason: "tech-required" };
  if (def.coastal && !isCoastalCity(state, city)) return { ok: false, reason: "coast-required" };
  return { ok: true, reason: null };
}

export function canBuildBuilding(state, cityOrId, id) {
  return buildingStatus(state, cityOrId, id).ok;
}

export function availableBuildings(state, cityOrId, { includeWonders = true } = {}) {
  return BUILDING_ORDER.map(buildingDef).filter((def) =>
    (includeWonders || def.kind !== "wonder") && canBuildBuilding(state, cityOrId, def.id));
}

/** Actual per-turn building output, ready to add to cityYield / faction research. */
export function buildingYield(state, cityOrId) {
  const city = resolveCity(state, cityOrId);
  const total = { food: 0, prod: 0, gold: 0, research: 0 };
  for (const id of knownBuildingIds(city)) {
    const yields = buildingDef(id).yields;
    for (const key of Object.keys(total)) if (Number.isFinite(yields[key])) total[key] += yields[key];
  }
  return total;
}

/** Aggregate training bonuses. Multiple different military buildings would stack deterministically. */
export function veteranForCity(state, cityOrId) {
  const city = resolveCity(state, cityOrId);
  const total = { level: 0, strengthBonus: 0 };
  for (const id of knownBuildingIds(city)) {
    const effect = buildingDef(id).veteran;
    if (!effect) continue;
    total.level += effect.level;
    total.strengthBonus += effect.strengthBonus;
  }
  return total;
}

function unitVeteran(unit) {
  const value = unit?.veteran;
  return {
    level: Number.isFinite(value?.level) ? Math.max(0, value.level) : 0,
    strengthBonus: Number.isFinite(value?.strengthBonus) ? Math.max(0, value.strengthBonus) : 0,
  };
}

/** Attach city training to a newly produced unit without mutating it; repeated application is idempotent. */
export function applyVeteran(state, cityOrId, unit) {
  if (!unit || typeof unit !== "object") return unit;
  const trained = veteranForCity(state, cityOrId);
  if (trained.level === 0 && trained.strengthBonus === 0) return { ...unit };
  const current = unitVeteran(unit);
  return {
    ...unit,
    veteran: {
      level: Math.max(current.level, trained.level),
      strengthBonus: Math.max(current.strengthBonus, trained.strengthBonus),
    },
  };
}

export function veteranStrengthBonus(unit) { return unitVeteran(unit).strengthBonus; }

/** Combat query adapter: pass the normal unit strength after tech modifiers. */
export function veteranStrength(baseStrength, unit) {
  return baseStrength + veteranStrengthBonus(unit);
}

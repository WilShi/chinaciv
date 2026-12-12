// Builds the initial game world from the app's production data (world.json, cities.json).
// Pure: returns a plain JSON-serialisable object; no DOM, no app references.
import { terrainAt, TERRAIN } from "./terrain.js";
import { hashSeed } from "./rng.js";
import { makeGrid } from "../hex.js";
import { initVisibility } from "./visibility.js";

export const GAME_VERSION = 1;
export const MAX_TURNS = 150;
export const CITY_MIN_SPACING = 3;

export const UNIT_TYPES = {
  settler: { id: "settler", name: "开拓者", cost: 60, upkeep: 2, strength: 0, hp: 100, moves: 2, tech: null, domain: "land", civilian: true },
  worker:  { id: "worker",  name: "工人",  cost: 40, upkeep: 2, strength: 0, hp: 100, moves: 2, tech: null, domain: "land", civilian: true },
  militia: { id: "militia",  name: "民兵",  cost: 30, upkeep: 2, strength: 6, hp: 100, moves: 2, tech: null, domain: "land" },
  infantry:{ id: "infantry",name: "步兵",  cost: 50, upkeep: 3, strength: 10, hp: 100, moves: 2, tech: "bronze", domain: "land" },
  cavalry: { id: "cavalry",  name: "骑兵",  cost: 80, upkeep: 4, strength: 14, hp: 100, moves: 4, tech: "horsemanship", domain: "land", openTerrain: ["plains", "grassland", "cropland"] },
  siege:   { id: "siege",    name: "攻城器", cost: 100, upkeep: 4, strength: 18, hp: 100, moves: 2, tech: "machinery", domain: "land", vsCity: 18 },
  ship:    { id: "ship",     name: "战船",  cost: 70, upkeep: 3, strength: 10, hp: 100, moves: 3, tech: "shipbuilding", domain: "water" },
};

export const TECHS = {
  agriculture:  { id: "agriculture",  name: "农业", cost: 30,  requires: [], effect: "croplandFood+1" },
  bronze:       { id: "bronze",       name: "青铜", cost: 60,  requires: ["agriculture"], effect: "unit:infantry" },
  horsemanship: { id: "horsemanship", name: "骑术", cost: 110, requires: ["bronze"], effect: "unit:cavalry" },
  shipbuilding: { id: "shipbuilding", name: "造船", cost: 100, requires: ["bronze"], effect: "unit:ship" },
  machinery:    { id: "machinery",    name: "机械", cost: 180, requires: ["horsemanship"], effect: "unit:siege" },
  bureaucracy:  { id: "bureaucracy",  name: "文官", cost: 140, requires: ["agriculture"], effect: "cityGold+2" },
  iron:         { id: "iron",         name: "冶铁", cost: 220, requires: ["bureaucracy"], effect: "unitStrength+2" },
  gunpowder:    { id: "gunpowder",    name: "火药", cost: 360, requires: ["iron", "machinery"], effect: "unitStrength+4" },
};
export const TECH_ORDER = ["agriculture", "bronze", "horsemanship", "shipbuilding", "machinery", "bureaucracy", "iron", "gunpowder"];

// Natural Earth is not a provincial-capital gazetteer. Prefer the real provincial capital when
// that city exists in the production city set; less populated places must not become capitals by proximity.
export const PROVINCIAL_CAPITALS = {
  "北京市": "北京", "天津市": "天津", "河北省": "石家庄", "山西省": "太原",
  "内蒙古自治区": "呼和浩特", "辽宁省": "沈阳", "吉林省": "长春", "黑龙江省": "哈尔滨",
  "上海市": "上海", "江苏省": "南京", "浙江省": "杭州", "安徽省": "合肥",
  "福建省": "福州", "江西省": "南昌", "山东省": "济南", "河南省": "郑州",
  "湖北省": "武汉", "湖南省": "长沙", "广东省": "广州", "广西壮族自治区": "南宁",
  "海南省": "海口", "重庆市": "重庆", "四川省": "成都", "贵州省": "贵阳",
  "云南省": "昆明", "西藏自治区": "拉萨", "陕西省": "西安", "甘肃省": "兰州",
  "青海省": "西宁", "宁夏回族自治区": "银川", "新疆维吾尔自治区": "乌鲁木齐",
};

function isSettlement(cell, cities) {
  return cities.some((c) => c.cell === cell);
}

/** Haversine km between two [lon, lat] pairs. */
export function km(a, b) {
  const R = 6371, dLat = (b[1] - a[1]) * Math.PI / 180, dLon = (b[0] - a[0]) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * newGame(world, cities, states, {playerState, seed, capitalOf})
 * world: {grid, water, cover, relief, elev, owner, states}; cities: production cities.json; states: states.json.
 */
export function newGame(world, cities, states, { playerState = 0, seed = 20261207, capitalOf = null } = {}) {
  const grid = makeGrid(world.grid), n = grid.size;
  const stateNames = world.states.map((s, i) => ({ idx: i, name: s.name, nameEn: s.name_en, abbr: s.abbr, mainland: s.mainland !== false }));
  const playable = stateNames.filter((s) => s.mainland).map((s) => s.idx);
  const terrain = new Array(n);
  for (let i = 0; i < n; i++) terrain[i] = terrainAt(world, i);

  // Faction per playable province; owner of each land cell.
  const factions = playable.map((idx, k) => ({
    id: k, stateIdx: idx, name: stateNames[idx].name, nameEn: stateNames[idx].nameEn, abbr: stateNames[idx].abbr,
    gold: 50, food: 0, research: 0, researching: null, techs: [], alive: true,
    relations: {}, isPlayer: idx === playerState, capitalCell: null, richStreak: 0,
  }));
  const factionByState = new Map(factions.map((f) => [f.stateIdx, f.id]));
  for (const f of factions) for (const g of factions) if (g.id !== f.id) f.relations[g.id] = "peace";

  const owner = new Int16Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (terrain[i] === "ocean" || terrain[i] === "impassable") continue;
    const s = world.owner[i];
    if (s >= 0 && factionByState.has(s)) owner[i] = factionByState.get(s);
  }

  // Cities: production cities whose cell lies in a faction's territory.
  const tiles = new Array(n);
  for (let i = 0; i < n; i++) tiles[i] = { terrain: terrain[i], owner: owner[i], city: null, developed: false };
  const cityCells = [];
  const gameCities = [];
  let nextId = 1;
  for (const c of cities) {
    const cell = c.cell;
    if (cell < 0 || cell >= n || owner[cell] < 0) continue;
    if (cityCells.includes(cell)) continue;
    const f = owner[cell];
    const pop = c.population ?? c.pop_max ?? null;
    const size = pop == null ? 1 : Math.max(1, Math.min(8, Math.round(Math.log10(pop) - 3)));
    const id = nextId++;
    const city = { id, name: c.name || c.full || c.name_en || ("城市" + id), nameEn: c.name_en || c.full || null, cell, faction: f, size,
      popReal: pop, popRealNote: "Natural Earth 估计人口，年份与都市定义不一", foodStore: 0, prodStore: 0, producing: null, buildings: [], hp: 200, isCapital: false };
    gameCities.push(city); cityCells.push(cell);
    tiles[cell].city = id;
    tiles[cell].terrain = "developed";
    terrain[cell] = "developed";
  }

  // Capital: explicit provincial capital first, then the state's label hint, largest city, or first land.
  for (const f of factions) {
    const mine = gameCities.filter((c) => c.faction === f.id);
    const hint = world.states[f.stateIdx]?.label_hint || null;
    const preferred = (typeof capitalOf === "function" ? capitalOf(f) : capitalOf?.[f.name]) || PROVINCIAL_CAPITALS[f.name];
    let capital = preferred ? mine.find((c) => c.name === preferred) || null : null;
    if (!capital && hint) {
      const hx = hint[0], hy = hint[1];
      capital = mine.slice().sort((a, b) => gridDist(grid, a.cell, hx, hy) - gridDist(grid, b.cell, hx, hy))[0] || null;
    }
    if (!capital) capital = mine.slice().sort((a, b) => b.size - a.size)[0] || null;
    if (capital) { capital.isCapital = true; f.capitalCell = capital.cell; }
    else {
      const cell = firstLand(owner, f.id);
      f.capitalCell = cell;
      if (cell >= 0) {
        const id = nextId++;
        const city = { id, name: f.name.replace(/[省市自治区壮族回族维吾尔特别行政]*/g, "") || f.name, nameEn: f.nameEn, cell, faction: f.id, size: 1,
          popReal: null, popRealNote: "无生产城市点；按省会标注位置建城", foodStore: 0, prodStore: 0, producing: null, buildings: [], hp: 200, isCapital: true };
        gameCities.push(city); cityCells.push(cell); tiles[cell].city = id; terrain[cell] = "developed"; tiles[cell].terrain = "developed";
      }
    }
  }
  // Starting units: each faction gets a settler + militia next to its capital.
  const units = [];
  let uid = 1;
  const pushUnit = (type, cell, faction) => units.push({ id: uid++, type, cell, faction, hp: UNIT_TYPES[type].hp, moves: UNIT_TYPES[type].moves, moved: false });
  for (const f of factions) {
    if (f.capitalCell == null || f.capitalCell < 0) continue;
    const capitalCity = gameCities.find((c) => c.cell === f.capitalCell && c.faction === f.id);
    if (capitalCity) {
      const spots = landNeighbours(grid, owner, f.capitalCell, terrain, f.id);
      const s1 = spots[0], s2 = spots[1];
      if (s1 >= 0) pushUnit("settler", s1, f.id);
      if (s2 >= 0) pushUnit("militia", s2, f.id);
    }
  }
  // Use the capital only when it is free. A one-cell faction starts with a settler only rather than
  // violating the one-unit-per-cell rule used by movement and production.
  for (const f of factions) {
    if (f.capitalCell == null || f.capitalCell < 0) continue;
    if (!units.some((u) => u.faction === f.id && u.type === "settler")) pushUnit("settler", f.capitalCell, f.id);
    if (!units.some((u) => u.faction === f.id && u.type === "militia") && !units.some((u) => u.cell === f.capitalCell)) pushUnit("militia", f.capitalCell, f.id);
  }

  const state = {
    version: GAME_VERSION, seed: seed >>> 0, turn: 1, phase: "player",
    player: factions.find((f) => f.isPlayer)?.id ?? 0, nextCityId: nextId, nextUnitId: uid,
    grid: { cols: grid.cols, rows: grid.rows }, terrain, tiles, owner: Array.from(owner),
    factions, cities: gameCities, units, relations: factions.map((f) => ({ ...f.relations })),
    warSince: {}, warLosses: {}, cooperation: { trades: [], truces: [] },
    log: ["游戏开始：第 1 回合"], winner: null, victory: null, rng: null, stats: { battles: 0, citiesFounded: 0 },
  };
  initVisibility(state);
  return state;
}

export function gridDist(grid, cell, x, y) {
  return Math.hypot(grid.cx(cell) - x, grid.cy(cell) - y);
}

export function firstLand(owner, faction) {
  for (let i = 0; i < owner.length; i++) if (owner[i] === faction) return i;
  return -1;
}

/** Land neighbours of cell owned by faction (or any land when faction is null). */
export function landNeighbours(grid, owner, cell, terrain, faction = null) {
  const out = [];
  for (let d = 0; d < 6; d++) {
    const j = grid.neighbour(cell, d);
    if (j < 0) continue;
    if (terrain[j] === "ocean" || terrain[j] === "impassable") continue;
    if (faction != null && owner[j] !== faction) continue;
    if (out.includes(j)) continue;
    out.push(j);
  }
  return out;
}

export const terrainOf = (state, i) => TERRAIN[state.terrain[i]];

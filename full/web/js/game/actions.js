// Player and AI actions: apply(state, action) → { state, events, error }.
// Pure. Never mutates input. Invalid actions return { error } rather than throwing, so the UI can
// show the reason; the state is returned unchanged in that case.
import { UNIT_TYPES, TECHS } from "./world.js";
import { TERRAIN } from "./terrain.js";
import { createRng } from "./rng.js";
import { migrateVisibility, updateVisibility, visibleCells } from "./visibility.js";
import { buildingDef, canBuildBuilding, availableBuildings, applyVeteran } from "./buildings.js";
import { startTrade, formAlliance, startTruce, getTruce, resolveCooperation } from "./cooperation.js";
import {
  gridOf, cityAt, unitAt, unitType, atWar, hasTech, techAvailable, effectiveUnitStrength, unitBuildable,
  hexDistance, ringCells, cityYields, canFoundCity, reachable, attackTargets, winnerOf, citiesOf, unitsOf,
  cityCanProduce, peaceStatus, unitSpawnCell, productionDef,
} from "./queries.js";

const clone = (s) => structuredClone(s);
const CITY_HP = 200;

function fail(s, error) { return { state: s, events: [], error }; }
function begin(state) {
  const s = clone(state);
  // Migrate v1 saves created before war accounting existed. An existing war starts its clock on
  // the first resolved turn rather than making peace permanently impossible.
  if (!s.warSince) s.warSince = {};
  if (!s.warLosses) s.warLosses = {};
  for (const a of Object.keys(s.relations || {})) for (const b of Object.keys(s.relations[a])) {
    if (s.relations[a][b] !== "war") continue;
    if (!s.warSince[a]) s.warSince[a] = {};
    if (!s.warSince[b]) s.warSince[b] = {};
    if (!s.warLosses[a]) s.warLosses[a] = {};
    if (!s.warLosses[b]) s.warLosses[b] = {};
    const since = s.warSince[a][b] ?? s.warSince[b][a] ?? s.turn;
    s.warSince[a][b] = since; s.warSince[b][a] = since;
    if (s.warLosses[a][b] == null) s.warLosses[a][b] = 0;
    if (s.warLosses[b][a] == null) s.warLosses[b][a] = 0;
  }
  migrateVisibility(s);
  const rng = createRng(s.seed);
  if (s.rng) rng.state = s.rng;
  return { s, rng, events: [] };
}
function finish(s, rng, events) {
  updateVisibility(s);
  s.rng = rng.state;
  const w = winnerOf(s);
  if (w) { s.winner = w.faction; s.victory = w; s.phase = "over"; events.push({ type: "victory", ...w }); }
  return { state: s, events };
}
function cancelTradeForWar(s, a, b, events) {
  const trades = s.cooperation?.trades;
  if (!Array.isArray(trades)) return;
  s.cooperation.trades = trades.filter((t) => {
    const match = (t.a === a && t.b === b) || (t.a === b && t.b === a);
    if (match) events.push({ type: "tradeEnded", a: t.a, b: t.b, reason: "war" });
    return !match;
  });
}
function warGate(s, a, b) {
  const relation = s.relations[a]?.[b];
  if (relation === "alliance") return "需先解除同盟";
  const truce = getTruce(s, a, b);
  if (relation === "truce" && truce) return "停战协议仍有 " + truce.remainingTurns + " 回合";
  return null;
}
function setWar(s, a, b, events) {
  cancelTradeForWar(s, a, b, events);
  s.relations[a][b] = "war"; s.relations[b][a] = "war";
  if (!s.warSince) s.warSince = {};
  if (!s.warLosses) s.warLosses = {};
  if (!s.warSince[a]) s.warSince[a] = {};
  if (!s.warSince[b]) s.warSince[b] = {};
  if (!s.warLosses[a]) s.warLosses[a] = {};
  if (!s.warLosses[b]) s.warLosses[b] = {};
  s.warSince[a][b] = s.turn; s.warSince[b][a] = s.turn;
  s.warLosses[a][b] = 0; s.warLosses[b][a] = 0;
  events.push({ type: "war", a, b });
}
function recordLoss(s, loser, victor, amount) {
  if (amount <= 0 || loser === victor) return;
  if (!s.warLosses) s.warLosses = {};
  if (!s.warLosses[loser]) s.warLosses[loser] = {};
  s.warLosses[loser][victor] = (s.warLosses[loser][victor] || 0) + amount;
}

// ---- combat --------------------------------------------------------------------------------------------------------
function resolveCombat(s, rng, events, attacker, defender, { city = null } = {}) {
  const g = gridOf(s);
  const defTerrain = TERRAIN[s.terrain[defender.cell]];
  const hpRatio = Math.max(0, attacker.hp) / unitType(attacker).hp;
  let atk = effectiveUnitStrength(s, attacker);
  if (city && unitType(attacker).vsCity) atk = unitType(attacker).vsCity * hpRatio;
  // An ungarrisoned city defends with its walls only; a garrisoned one (defender is a unit) uses the unit.
  const def = city ? Math.max(2, city.hp / 40) : effectiveUnitStrength(s, defender) * (1 + (defTerrain.defense || 0));
  const roll = () => 0.8 + 0.4 * rng.next();
  const aRoll = atk * roll(), dRoll = def * roll();
  s.stats.battles++;
  if (aRoll >= dRoll) {
    const dmg = Math.round(20 + 20 * rng.next());
    if (city) {
      recordLoss(s, city.faction, attacker.faction, Math.min(dmg, Math.max(0, city.hp)));
      city.hp -= dmg;
      events.push({ type: "cityDamaged", cell: city.cell, damage: dmg, hp: city.hp });
      if (city.hp <= 0) captureCity(s, events, city, attacker.faction);
    } else {
      recordLoss(s, defender.faction, attacker.faction, Math.min(dmg, Math.max(0, defender.hp)));
      defender.hp -= dmg;
      events.push({ type: "unitDamaged", unitId: defender.id, cell: defender.cell, damage: dmg, hp: defender.hp });
      if (defender.hp <= 0) { s.units = s.units.filter((u) => u.id !== defender.id); events.push({ type: "unitKilled", unitId: defender.id }); }
    }
  } else if (city) {
    // Repelled by the walls: the attacker is not hurt by a garrison (there is none) but chips the walls a little.
    const chip = Math.round(5 + 5 * rng.next());
    recordLoss(s, city.faction, attacker.faction, Math.min(chip, Math.max(0, city.hp)));
    city.hp -= chip;
    events.push({ type: "cityDamaged", cell: city.cell, damage: chip, hp: city.hp, repelled: true });
    if (city.hp <= 0) captureCity(s, events, city, attacker.faction);
  } else {
    const dmg = Math.round(15 + 15 * rng.next());
    recordLoss(s, attacker.faction, defender.faction, Math.min(dmg, Math.max(0, attacker.hp)));
    attacker.hp -= dmg;
    events.push({ type: "unitDamaged", unitId: attacker.id, cell: attacker.cell, damage: dmg, hp: attacker.hp, attacker: true });
    if (attacker.hp <= 0) { s.units = s.units.filter((u) => u.id !== attacker.id); events.push({ type: "unitKilled", unitId: attacker.id, attacker: true }); }
  }
  attacker.moved = true;
  attacker.moves = 0;
}
function captureCity(s, events, city, faction) {
  const prev = city.faction;
  recordLoss(s, prev, faction, 100);
  city.faction = faction; city.hp = CITY_HP; city.producing = null;
  // The city's 1-ring follows the city when the previous owner has no adjacent city holding it.
  for (const c of ringCells(s, city.cell, 1)) if (s.owner[c] === prev) s.owner[c] = faction;
  events.push({ type: "cityCaptured", cityId: city.id, cell: city.cell, from: prev, by: faction });
  eliminateIfDead(s, events, prev);
}
function eliminateIfDead(s, events, f) {
  const fac = s.factions[f];
  if (!fac.alive) return;
  if (citiesOf(s, f).length === 0) {
    fac.alive = false;
    s.units = s.units.filter((u) => u.faction !== f);
    events.push({ type: "factionEliminated", faction: f });
  }
}

// ---- player actions -----------------------------------------------------------------------------------------------
export function apply(state, action) {
  if (!action || typeof action.type !== "string") return fail(state, "unknown action");
  if (state.phase === "over") return fail(state, "game over");
  const { s, rng, events } = begin(state);
  const player = s.player;
  const unit = (id) => s.units.find((u) => u.id === id);
  const city = (id) => s.cities.find((c) => c.id === id);
  const owner = (id) => s.factions[id];

  switch (action.type) {
    case "moveUnit": {
      const u = unit(action.unitId);
      if (!u) return fail(state, "unknown unit");
      if (u.faction !== player) return fail(state, "not your unit");
      if (u.moved) return fail(state, "unit already moved");
      if (!reachable(s, u, u.moves).has(action.to)) return fail(state, "unreachable");
      u.cell = action.to; u.moved = true; u.moves = 0;
      events.push({ type: "move", unitId: u.id, to: u.cell });
      return finish(s, rng, events);
    }
    case "foundCity": {
      const u = unit(action.unitId);
      if (!u || u.type !== "settler") return fail(state, "settler required");
      if (u.faction !== player) return fail(state, "not your unit");
      if (!canFoundCity(s, u.cell, player)) return fail(state, "cannot found a city here");
      const id = s.nextCityId++;
      const name = action.name || ("新城 " + id);
      s.cities.push({ id, name, nameEn: null, cell: u.cell, faction: player, size: 1, popReal: null, popRealNote: "游戏新建城市",
        foodStore: 0, prodStore: 0, producing: "militia", buildings: [], hp: CITY_HP, isCapital: false, founded: true });
      s.tiles[u.cell].city = id; s.terrain[u.cell] = "developed"; s.tiles[u.cell].terrain = "developed";
      for (const c of ringCells(s, u.cell, 1)) if (s.owner[c] < 0 && s.terrain[c] !== "ocean" && s.terrain[c] !== "impassable") s.owner[c] = player;
      s.units = s.units.filter((x) => x.id !== u.id);
      s.stats.citiesFounded++;
      events.push({ type: "cityFounded", cityId: id, cell: u.cell, name });
      return finish(s, rng, events);
    }
    case "developTile": {
      const u = unit(action.unitId);
      if (!u || u.type !== "worker") return fail(state, "worker required");
      if (u.faction !== player) return fail(state, "not your unit");
      if (u.moved) return fail(state, "unit already moved");
      if (s.owner[u.cell] !== player) return fail(state, "not your territory");
      if (s.tiles[u.cell].city) return fail(state, "cannot develop a city centre");
      if (TERRAIN[s.terrain[u.cell]].prod === 0 && TERRAIN[s.terrain[u.cell]].food === 0) return fail(state, "nothing to develop");
      if (s.tiles[u.cell].developed) return fail(state, "already developed");
      s.tiles[u.cell].developed = true; u.moved = true; u.moves = 0;
      events.push({ type: "developed", cell: u.cell });
      return finish(s, rng, events);
    }
    case "attack": {
      const u = unit(action.unitId);
      if (!u) return fail(state, "unknown unit");
      if (u.faction !== player) return fail(state, "not your unit");
      if (u.moved) return fail(state, "unit already moved");
      const target = attackTargets(s, u).find((t) => t.cell === action.to);
      if (!target) return fail(state, "no valid target");
      const enemy = unitAt(s, action.to);
      const targetCity = enemy ? null : cityAt(s, action.to);
      resolveCombat(s, rng, events, u, enemy || targetCity, { city: targetCity });
      return finish(s, rng, events);
    }
    case "setProduction": {
      const c = city(action.cityId);
      if (!c) return fail(state, "unknown city");
      if (c.faction !== player) return fail(state, "not your city");
      if (action.item == null || action.item === "") {
        c.producing = null;
        events.push({ type: "production", cityId: c.id, item: null });
        return finish(s, rng, events);
      }
      if (!productionDef(action.item) || (!buildingDef(action.item) && !unitBuildable(s, player, action.item))) return fail(state, "item not buildable");
      if (!cityCanProduce(s, c, action.item)) return fail(state, buildingDef(action.item) ? "building requirements not met" : "ship requires a coastal city");
      c.producing = action.item;
      events.push({ type: "production", cityId: c.id, item: action.item });
      return finish(s, rng, events);
    }
    case "setResearch": {
      if (!techAvailable(s, player, action.tech)) return fail(state, "tech not available");
      owner(player).researching = action.tech;
      events.push({ type: "research", tech: action.tech });
      return finish(s, rng, events);
    }
    case "diplomacy": {
      const { target, to } = action;
      if (target === player || !owner(target) || !owner(target).alive) return fail(state, "invalid target");
      if (to === "war") {
        if (atWar(s, player, target)) return fail(state, "已经处于战争状态");
        const blocked = warGate(s, player, target);
        if (blocked) return fail(state, blocked);
        setWar(s, player, target, events);
      } else if (to === "peace") {
        const relation = s.relations[player]?.[target];
        if (!["war", "truce"].includes(relation)) return fail(state, "当前并未交战");
        const terms = peaceStatus(s, player, target);
        if (!terms.acceptable) return fail(state, "对方拒绝议和：需战争满 10 回合且对方损失更重");
        s.relations[player][target] = "peace"; s.relations[target][player] = "peace";
        if (Array.isArray(s.cooperation?.truces)) s.cooperation.truces = s.cooperation.truces.filter((t) => !((t.a === player && t.b === target) || (t.a === target && t.b === player)));
        events.push({ type: "peace", a: player, b: target });
      } else if (to === "trade") {
        const r = startTrade(s, player, target);
        if (r.error) return fail(state, r.error);
        return finish(r.state, rng, r.events);
      } else if (to === "alliance") {
        const r = formAlliance(s, player, target);
        if (r.error) return fail(state, r.error);
        return finish(r.state, rng, r.events);
      } else if (to === "breakAlliance") {
        if (s.relations[player]?.[target] !== "alliance") return fail(state, "双方并未结盟");
        s.relations[player][target] = "peace"; s.relations[target][player] = "peace";
        events.push({ type: "allianceEnded", a: player, b: target });
      } else if (to === "truce") {
        const r = startTruce(s, player, target);
        if (r.error) return fail(state, r.error);
        return finish(r.state, rng, r.events);
      } else return fail(state, "unknown relation");
      return finish(s, rng, events);
    }
    case "endTurn":
      return endTurn(s, rng, events);
    default:
      return fail(state, "unknown action " + action.type);
  }
}

// ---- turn resolution ---------------------------------------------------------------------------------------------
export function endTurn(s, rng, events) {
  const log = [];
  const push = (t) => { log.push(t); events.push({ type: "log", text: t }); };
  // Trade income, expiring agreements and truce deadlines resolve exactly once per turn.
  const cooperation = resolveCooperation(s, events);
  s = cooperation.state; events = cooperation.events;
  // AI factions act before the player's turn resolves, using the same primitives.
  for (const f of s.factions) if (f.alive && !f.isPlayer) runAi(s, rng, events, f);
  // 1. Income & growth & production for every city. Worked tiles are allocated once across all cities.
  const yields = cityYields(s);
  for (const c of s.cities) {
    const f = owner(s, c.faction);
    const y = yields.get(c.id);
    f.gold += y.gold;
    c.foodStore += y.food - c.size;
    if (c.foodStore >= 20 + 6 * c.size) { c.foodStore = 0; c.size++; events.push({ type: "cityGrew", cityId: c.id, size: c.size }); }
    else if (c.foodStore < 0) { c.foodStore = 0; if (c.size > 1) { c.size--; events.push({ type: "cityStarved", cityId: c.id, size: c.size }); } }
    // Production overflow remains in this city and is never spent when the spawn is blocked.
    c.prodStore += y.prod;
    if (c.producing) {
      const item = productionDef(c.producing);
      if (!item) { c.producing = null; events.push({ type: "productionBlocked", cityId: c.id, item: null }); }
      const cost = item?.cost ?? Infinity;
      if (c.prodStore >= cost) {
        if (buildingDef(c.producing)) {
          if (!canBuildBuilding(s, c, c.producing)) {
            events.push({ type: "productionBlocked", cityId: c.id, item: c.producing });
          } else {
            c.prodStore -= cost;
            c.buildings.push(c.producing);
            events.push({ type: "buildingBuilt", cityId: c.id, building: c.producing, cell: c.cell });
          }
        } else {
          const spawn = unitSpawnCell(s, c, c.producing);
          if (spawn == null) {
            events.push({ type: "productionBlocked", cityId: c.id, item: c.producing });
          } else {
            c.prodStore -= cost;
            const id = s.nextUnitId++;
            const unit = applyVeteran(s, c, { id, type: c.producing, cell: spawn, faction: c.faction, hp: UNIT_TYPES[c.producing].hp, moves: UNIT_TYPES[c.producing].moves, moved: false });
            s.units.push(unit);
            events.push({ type: "unitBuilt", unitId: id, unitType: c.producing, cityId: c.id, cell: spawn });
          }
        }
      }
    }
    // research points come from a share of production
    f.research += Math.max(1, Math.floor(y.prod * 0.25)) + (y.research || 0);
    if (f.researching && f.research >= TECHS[f.researching].cost) {
      f.research -= TECHS[f.researching].cost; f.techs.push(f.researching);
      events.push({ type: "techComplete", faction: f.id, tech: f.researching });
      f.researching = null;
    }
  }
  // The faction food figure mirrors the actual reserves in its cities, not a static starting value.
  for (const f of s.factions) f.food = citiesOf(s, f.id).reduce((sum, c) => sum + c.foodStore, 0);
  // 2. Upkeep: units cost gold; an empty treasury disbands one unit.
  for (const f of s.factions) {
    if (!f.alive) continue;
    const upkeep = unitsOf(s, f.id).reduce((a, u) => a + unitType(u).upkeep, 0);
    f.gold -= upkeep;
    if (f.gold < 0) {
      f.gold = 0;
      const mine = unitsOf(s, f.id);
      if (mine.length) { const victim = mine[Math.floor(rng.next() * mine.length)]; s.units = s.units.filter((u) => u.id !== victim.id); events.push({ type: "unitDisbanded", unitId: victim.id, faction: f.id }); }
    }
    f.richStreak = f.gold >= 3000 ? f.richStreak + 1 : 0;
  }
  // 3. Reset movement, advance turn, check victory / elimination.
  for (const u of s.units) { u.moves = unitType(u).moves; u.moved = false; }
  for (const c of s.cities) if (c.hp < CITY_HP) c.hp = Math.min(CITY_HP, c.hp + 10);
  for (const f of s.factions) if (f.alive && citiesOf(s, f.id).length === 0) eliminateIfDead(s, events, f.id);
  s.turn++;
  updateVisibility(s);
  s.rng = rng.state;
  const w = winnerOf(s);
  if (w) { s.winner = w.faction; s.victory = w; s.phase = "over"; events.push({ type: "victory", ...w }); }
  return { state: s, events };
}
const owner = (s, id) => s.factions[id];

// ---- AI ----------------------------------------------------------------------------------------------------------
export function runAi(s, rng, events, f) {
  const mine = unitsOf(s, f.id);
  const myCities = citiesOf(s, f.id);
  const visible = visibleCells(s, f.id);
  // Research: cheapest available tech.
  if (!f.researching) {
    const opts = Object.keys(TECHS).filter((t) => techAvailable(s, f.id, t)).sort((a, b) => TECHS[a].cost - TECHS[b].cost);
    if (opts.length) f.researching = opts[0];
  }
  // Production.
  for (const c of myCities) {
    if (!c.producing) {
      const threatened = unitsOf(s).some((u) => u.faction !== f.id && atWar(s, u.faction, f.id) && visible.has(u.cell) && hexDistance(gridOf(s), u.cell, c.cell) <= 3);
      const military = ["siege", "cavalry", "infantry", "militia"].filter((t) => unitBuildable(s, f.id, t));
      if (threatened) c.producing = military[0];
      else if (f.gold > 150 && military.length && unitsOf(s, f.id).length < 2 * myCities.length) c.producing = military[0];
      else if (c.size >= 3 && myCities.length < 4 && !mine.some((u) => u.type === "settler")) c.producing = "settler";
      else if (!mine.some((u) => u.type === "worker") && myCities.length >= 2) c.producing = "worker";
      else c.producing = availableBuildings(s, c).sort((a, b) => a.cost - b.cost)[0]?.id || null;
    }
  }
  // Units.
  for (const u of mine) {
    const targets = attackTargets(s, u);
    if (targets.length) { const enemy = unitAt(s, targets[0].cell); const tc = enemy ? null : cityAt(s, targets[0].cell); resolveCombat(s, rng, events, u, enemy || tc, { city: tc }); continue; }
    if (u.type === "worker") {
      const develop = (cell) => {
        if (s.owner[cell] !== f.id || s.tiles[cell].city || s.tiles[cell].developed) return false;
        const terrain = TERRAIN[s.terrain[cell]];
        if (terrain.food === 0 && terrain.prod === 0) return false;
        s.tiles[cell].developed = true; u.moved = true; u.moves = 0;
        events.push({ type: "developed", cell, faction: f.id });
        return true;
      };
      if (develop(u.cell)) continue;
      const spot = [...reachable(s, u).keys()].find((cell) => s.owner[cell] === f.id && !s.tiles[cell].city && !s.tiles[cell].developed && (TERRAIN[s.terrain[cell]].food > 0 || TERRAIN[s.terrain[cell]].prod > 0));
      if (spot != null) { u.cell = spot; u.moved = true; u.moves = 0; }
      continue;
    }
    if (u.type === "settler") {
      const here = canFoundCity(s, u.cell, f.id);
      if (here) { const id = s.nextCityId++; s.cities.push({ id, name: f.name + " 新城", nameEn: null, cell: u.cell, faction: f.id, size: 1, popReal: null, popRealNote: "AI 新建城市", foodStore: 0, prodStore: 0, producing: null, buildings: [], hp: CITY_HP, isCapital: false, founded: true });
        s.tiles[u.cell].city = id; s.terrain[u.cell] = "developed"; s.tiles[u.cell].terrain = "developed";
        for (const c of ringCells(s, u.cell, 1)) if (s.owner[c] < 0 && s.terrain[c] !== "ocean" && s.terrain[c] !== "impassable") s.owner[c] = f.id;
        s.units = s.units.filter((x) => x.id !== u.id); s.stats.citiesFounded++; events.push({ type: "cityFounded", cityId: id, cell: u.cell, name: f.name + " 新城" }); continue; }
      const reach = reachable(s, u);
      const spot = [...reach.keys()].find((c) => canFoundCity(s, c, f.id));
      if (spot != null) { u.cell = spot; u.moved = true; const id = s.nextCityId++; s.cities.push({ id, name: f.name + " 新城", nameEn: null, cell: spot, faction: f.id, size: 1, popReal: null, popRealNote: "AI 新建城市", foodStore: 0, prodStore: 0, producing: null, buildings: [], hp: CITY_HP, isCapital: false, founded: true });
        s.tiles[spot].city = id; s.terrain[spot] = "developed"; s.tiles[spot].terrain = "developed";
        for (const c of ringCells(s, spot, 1)) if (s.owner[c] < 0 && s.terrain[c] !== "ocean" && s.terrain[c] !== "impassable") s.owner[c] = f.id;
        s.units = s.units.filter((x) => x.id !== u.id); s.stats.citiesFounded++; events.push({ type: "cityFounded", cityId: id, cell: spot, name: f.name + " 新城" }); }
      continue;
    }
    // Military: advance toward the nearest enemy city if at war, else hold.
    if (unitType(u).strength > 0) {
      const enemies = s.factions.filter((g) => g.alive && atWar(s, f.id, g.id)).flatMap((g) => citiesOf(s, g.id)).filter((c) => visible.has(c.cell));
      if (enemies.length) {
        const goal = enemies.sort((a, b) => hexDistance(gridOf(s), u.cell, a.cell) - hexDistance(gridOf(s), u.cell, b.cell))[0];
        const reach = [...reachable(s, u).keys()].filter((c) => !unitAt(s, c));
        if (reach.length) { const best = reach.sort((a, b) => hexDistance(gridOf(s), a, goal.cell) - hexDistance(gridOf(s), b, goal.cell))[0]; if (hexDistance(gridOf(s), best, goal.cell) < hexDistance(gridOf(s), u.cell, goal.cell)) { u.cell = best; u.moved = true; } }
      }
    }
  }
  // War declarations: 5% against a visibly weaker neighbour from turn 15.
  if (s.turn >= 15 && rng.next() < 0.05) {
    const myN = myCities.length;
    const victim = s.factions.find((g) => g.alive && g.id !== f.id && !atWar(s, f.id, g.id) && !warGate(s, f.id, g.id) && citiesOf(s, g.id).length <= myN - 2 && bordersFaction(s, f.id, g.id));
    if (victim) setWar(s, f.id, victim.id, events);
  }
}
function bordersFaction(s, a, b) {
  const g = gridOf(s);
  for (const ca of citiesOf(s, a)) for (const c of ringCells(s, ca.cell, 2)) {
    for (let d = 0; d < 6; d++) { const j = g.neighbour(c, d); if (j >= 0 && s.owner[j] === b) return true; }
  }
  return false;
}
export { CITY_HP };

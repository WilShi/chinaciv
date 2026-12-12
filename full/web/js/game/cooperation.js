// Cooperative diplomacy: trade agreements, alliances and time-limited truces.
// This module has no engine imports, so the engine can integrate it without creating cycles.

export const TRADE_TURNS = 10;
export const TRADE_GOLD = 4;
export const TRADE_COST = 20;
export const ALLIANCE_COST = 50;
export const TRUCE_WAR_TURNS = 3;
export const TRUCE_TURNS = 5;

const clone = (state) => structuredClone(state);
const fail = (state, error) => ({ state, events: [], error });
const pairHas = (pair, a, b) => (pair.a === a && pair.b === b) || (pair.a === b && pair.b === a);
const relationOf = (state, a, b) => state.relations?.[a]?.[b] ?? null;
const agreements = (state, kind) => Array.isArray(state.cooperation?.[kind]) ? state.cooperation[kind] : [];

function normalize(state) {
  if (!state.cooperation || typeof state.cooperation !== "object" || Array.isArray(state.cooperation)) {
    state.cooperation = {};
  }
  if (!Array.isArray(state.cooperation.trades)) state.cooperation.trades = [];
  if (!Array.isArray(state.cooperation.truces)) state.cooperation.truces = [];
  return state;
}

function validPair(state, a, b) {
  return Number.isInteger(a) && Number.isInteger(b) && a !== b &&
    Boolean(state.factions?.[a]?.alive) && Boolean(state.factions?.[b]?.alive);
}

function baseError(state, a, b) {
  if (state.phase === "over") return "game over";
  if (!validPair(state, a, b)) return "invalid target";
  return null;
}

function setRelation(state, a, b, relation) {
  if (!state.relations) state.relations = [];
  if (!state.relations[a]) state.relations[a] = {};
  if (!state.relations[b]) state.relations[b] = {};
  state.relations[a][b] = relation;
  state.relations[b][a] = relation;
}

function removeTrade(state, a, b, events, reason) {
  const trade = getTrade(state, a, b);
  if (!trade) return;
  state.cooperation.trades = state.cooperation.trades.filter((item) => item !== trade);
  events.push({ type: "tradeEnded", a: trade.a, b: trade.b, reason });
}

/** Return the active trade agreement for an unordered faction pair, or null. */
export function getTrade(state, a, b) {
  return agreements(state, "trades").find((item) => pairHas(item, a, b)) || null;
}

/** Return the active truce for an unordered faction pair, or null. */
export function getTruce(state, a, b) {
  return agreements(state, "truces").find((item) => pairHas(item, a, b)) || null;
}

/** UI/action helper. canStart describes a new agreement; active describes an existing one. */
export function tradeStatus(state, a, b) {
  const trade = getTrade(state, a, b);
  let reason = baseError(state, a, b);
  if (!reason && trade) reason = "贸易协定仍在生效";
  if (!reason && !["peace", "alliance"].includes(relationOf(state, a, b))) {
    reason = "贸易需要和平或同盟关系";
  }
  if (!reason && (state.factions[a].gold < TRADE_COST || state.factions[b].gold < TRADE_COST)) {
    reason = "双方国库均需至少 20 金";
  }
  return {
    active: Boolean(trade),
    remainingTurns: trade?.remainingTurns ?? 0,
    canStart: !reason,
    reason,
  };
}

/** Alliances require peace, an active trade agreement, and the initiator's 50-gold payment. */
export function allianceStatus(state, a, b) {
  const relation = relationOf(state, a, b);
  const trade = getTrade(state, a, b);
  let reason = baseError(state, a, b);
  if (!reason && relation === "alliance") reason = "双方已经结盟";
  if (!reason && relation !== "peace") reason = "同盟需要和平关系";
  if (!reason && !trade) reason = "同盟需要生效中的贸易协定";
  if (!reason && state.factions[a].gold < ALLIANCE_COST) reason = "发起方国库需至少 50 金";
  return {
    active: relation === "alliance",
    tradeActive: Boolean(trade),
    canForm: !reason,
    reason,
  };
}

/** A truce can begin only after three completed turns of the current war. */
export function truceStatus(state, a, b) {
  const truce = getTruce(state, a, b);
  const since = state.warSince?.[a]?.[b] ?? state.warSince?.[b]?.[a] ?? state.turn;
  const warTurns = Math.max(0, state.turn - since);
  let reason = baseError(state, a, b);
  if (!reason && truce) reason = "停战仍在生效";
  if (!reason && relationOf(state, a, b) !== "war") reason = "双方必须处于战争状态";
  if (!reason && warTurns < TRUCE_WAR_TURNS) reason = "战争满 3 回合后才能停战";
  return {
    active: Boolean(truce),
    remainingTurns: truce?.remainingTurns ?? 0,
    warTurns,
    canStart: !reason,
    reason,
  };
}

export const canTrade = (state, a, b) => tradeStatus(state, a, b).canStart;
export const canFormAlliance = (state, a, b) => allianceStatus(state, a, b).canForm;
export const canStartTruce = (state, a, b) => truceStatus(state, a, b).canStart;

/** Both factions pay 20 gold immediately; income is handled by resolveCooperation. */
export function startTrade(state, a, b) {
  const status = tradeStatus(state, a, b);
  if (!status.canStart) return fail(state, status.reason);
  const s = normalize(clone(state));
  s.factions[a].gold -= TRADE_COST;
  s.factions[b].gold -= TRADE_COST;
  s.cooperation.trades.push({ a, b, startedTurn: s.turn, remainingTurns: TRADE_TURNS });
  return {
    state: s,
    events: [{ type: "tradeStarted", a, b, turns: TRADE_TURNS, cost: TRADE_COST, goldPerTurn: TRADE_GOLD }],
  };
}

/** The initiator pays 50 gold to the other faction and the relation becomes alliance. */
export function formAlliance(state, a, b) {
  const status = allianceStatus(state, a, b);
  if (!status.canForm) return fail(state, status.reason);
  const s = normalize(clone(state));
  s.factions[a].gold -= ALLIANCE_COST;
  s.factions[b].gold += ALLIANCE_COST;
  setRelation(s, a, b, "alliance");
  return { state: s, events: [{ type: "allianceFormed", a, b, cost: ALLIANCE_COST }] };
}

/** Begin a five-turn truce without changing the underlying war clocks or loss ledger. */
export function startTruce(state, a, b) {
  const status = truceStatus(state, a, b);
  if (!status.canStart) return fail(state, status.reason);
  const s = normalize(clone(state));
  const events = [];
  removeTrade(s, a, b, events, "war");
  setRelation(s, a, b, "truce");
  s.cooperation.truces.push({ a, b, startedTurn: s.turn, remainingTurns: TRUCE_TURNS });
  events.push({ type: "truceStarted", a, b, turns: TRUCE_TURNS });
  return { state: s, events };
}

/**
 * Resolve one end-turn cooperative-diplomacy step without advancing state.turn.
 * The input state and events array are not mutated. Call exactly once per endTurn and use both
 * returned values. On the tenth trade payment the agreement is removed. On the fifth truce step
 * war resumes automatically; warSince and warLosses are deliberately left untouched.
 */
export function resolveCooperation(state, events = []) {
  const s = normalize(clone(state));
  const out = [...events];
  const keptTrades = [];

  for (const trade of s.cooperation.trades) {
    const { a, b } = trade;
    if (!validPair(s, a, b) || !["peace", "alliance"].includes(relationOf(s, a, b))) {
      out.push({ type: "tradeEnded", a, b, reason: "relation" });
      continue;
    }
    s.factions[a].gold += TRADE_GOLD;
    s.factions[b].gold += TRADE_GOLD;
    trade.remainingTurns = Math.max(0, (trade.remainingTurns ?? TRADE_TURNS) - 1);
    out.push({ type: "tradeIncome", a, b, amount: TRADE_GOLD, remainingTurns: trade.remainingTurns });
    if (trade.remainingTurns === 0) out.push({ type: "tradeEnded", a, b, reason: "expired" });
    else keptTrades.push(trade);
  }
  s.cooperation.trades = keptTrades;

  const keptTruces = [];
  for (const truce of s.cooperation.truces) {
    const { a, b } = truce;
    if (!validPair(s, a, b) || relationOf(s, a, b) !== "truce") {
      out.push({ type: "truceEnded", a, b, reason: "relation" });
      continue;
    }
    truce.remainingTurns = Math.max(0, (truce.remainingTurns ?? TRUCE_TURNS) - 1);
    if (truce.remainingTurns > 0) {
      keptTruces.push(truce);
      continue;
    }
    setRelation(s, a, b, "war");
    out.push({ type: "truceEnded", a, b, reason: "expired", resumedWar: true });
    out.push({ type: "war", a, b, automatic: true });
  }
  s.cooperation.truces = keptTruces;
  return { state: s, events: out };
}

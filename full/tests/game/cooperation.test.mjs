import test from "node:test";
import assert from "node:assert/strict";
import { game, makeWorld } from "./_fixture.mjs";
import {
  TRADE_TURNS, TRADE_GOLD, TRADE_COST, ALLIANCE_COST, TRUCE_WAR_TURNS, TRUCE_TURNS,
  getTrade, getTruce, tradeStatus, allianceStatus, truceStatus,
  canTrade, canFormAlliance, canStartTruce,
  startTrade, formAlliance, startTruce, resolveCooperation,
} from "../../web/js/game/cooperation.js";

function twoFactions() {
  const owners = new Array(100).fill(0);
  for (let i = 50; i < 100; i++) owners[i] = 1;
  return game(makeWorld({ owners }), [{ cell: 44, name: "A" }, { cell: 55, name: "B" }]);
}

function atWar(g, since = g.turn) {
  g.relations[0][1] = "war";
  g.relations[1][0] = "war";
  g.warSince = { 0: { 1: since }, 1: { 0: since } };
  g.warLosses = { 0: { 1: 7 }, 1: { 0: 11 } };
  return g;
}

test("trade charges both sides 20 gold, validates targets, balance, relation and duplicates", () => {
  const g = twoFactions();
  g.factions[0].gold = 100;
  g.factions[1].gold = 100;
  const before = JSON.stringify(g);
  const r = startTrade(g, 0, 1);
  assert.equal(r.error, undefined);
  assert.equal(JSON.stringify(g), before, "the input state is immutable");
  assert.equal(r.state.factions[0].gold, 100 - TRADE_COST);
  assert.equal(r.state.factions[1].gold, 100 - TRADE_COST);
  assert.deepEqual(getTrade(r.state, 1, 0), { a: 0, b: 1, startedTurn: 1, remainingTurns: TRADE_TURNS });
  assert.equal(canTrade(r.state, 0, 1), false);
  assert.equal(startTrade(r.state, 0, 1).error, "贸易协定仍在生效");
  assert.equal(startTrade(g, 0, 0).error, "invalid target");
  assert.equal(startTrade(g, 0, 99).error, "invalid target");

  const poor = twoFactions();
  poor.factions[1].gold = TRADE_COST - 1;
  assert.equal(canTrade(poor, 0, 1), false);
  assert.equal(tradeStatus(poor, 0, 1).reason, "双方国库均需至少 20 金");
  const hostile = atWar(twoFactions());
  assert.equal(startTrade(hostile, 0, 1).error, "贸易需要和平或同盟关系");
});

test("trade pays each side 4 gold for exactly ten resolutions and then expires", () => {
  const g = twoFactions();
  g.factions[0].gold = 100;
  g.factions[1].gold = 100;
  let s = startTrade(g, 0, 1).state;
  let incomes = 0;
  for (let turn = 1; turn <= TRADE_TURNS; turn++) {
    const goldA = s.factions[0].gold, goldB = s.factions[1].gold;
    const before = JSON.stringify(s);
    const r = resolveCooperation(s, [{ type: "existing" }]);
    assert.equal(JSON.stringify(s), before, "resolution does not mutate its input");
    assert.equal(r.events[0].type, "existing", "existing events are preserved");
    assert.equal(r.state.factions[0].gold, goldA + TRADE_GOLD);
    assert.equal(r.state.factions[1].gold, goldB + TRADE_GOLD);
    incomes += r.events.filter((e) => e.type === "tradeIncome").length;
    if (turn < TRADE_TURNS) {
      assert.equal(getTrade(r.state, 0, 1).remainingTurns, TRADE_TURNS - turn);
      assert.equal(r.events.some((e) => e.type === "tradeEnded"), false);
    } else {
      assert.equal(getTrade(r.state, 0, 1), null);
      assert.ok(r.events.some((e) => e.type === "tradeEnded" && e.reason === "expired"));
    }
    s = r.state;
    s.turn++;
  }
  assert.equal(incomes, TRADE_TURNS);
  assert.equal(s.factions[0].gold, 100 - TRADE_COST + TRADE_TURNS * TRADE_GOLD);
  assert.equal(s.factions[1].gold, 100 - TRADE_COST + TRADE_TURNS * TRADE_GOLD);
  const after = resolveCooperation(s);
  assert.deepEqual(after.state, s);
  assert.deepEqual(after.events, []);
});

test("war cancels trade before income and legacy saves migrate during resolution", () => {
  const g = twoFactions();
  let s = startTrade(g, 0, 1).state;
  s.relations[0][1] = "war";
  s.relations[1][0] = "war";
  const gold = s.factions.map((f) => f.gold);
  const r = resolveCooperation(s);
  assert.deepEqual(r.state.factions.map((f) => f.gold), gold);
  assert.equal(getTrade(r.state, 0, 1), null);
  assert.ok(r.events.some((e) => e.type === "tradeEnded" && e.reason === "relation"));

  delete g.cooperation;
  const legacy = resolveCooperation(g);
  assert.deepEqual(legacy.state.cooperation, { trades: [], truces: [] });
  assert.equal(Object.hasOwn(g, "cooperation"), false);
});

test("alliance requires active trade and peace, and transfers 50 gold from initiator", () => {
  const g = twoFactions();
  g.factions[0].gold = 100;
  g.factions[1].gold = 100;
  assert.equal(canFormAlliance(g, 0, 1), false);
  assert.equal(formAlliance(g, 0, 1).error, "同盟需要生效中的贸易协定");

  let s = startTrade(g, 0, 1).state;
  assert.equal(allianceStatus(s, 0, 1).canForm, true);
  const before = JSON.stringify(s);
  const r = formAlliance(s, 0, 1);
  assert.equal(JSON.stringify(s), before);
  assert.equal(r.state.relations[0][1], "alliance");
  assert.equal(r.state.relations[1][0], "alliance");
  assert.equal(r.state.factions[0].gold, 100 - TRADE_COST - ALLIANCE_COST);
  assert.equal(r.state.factions[1].gold, 100 - TRADE_COST + ALLIANCE_COST);
  assert.ok(getTrade(r.state, 0, 1), "forming an alliance does not consume the trade agreement");
  assert.equal(formAlliance(r.state, 0, 1).error, "双方已经结盟");

  const poor = startTrade(g, 0, 1).state;
  poor.factions[0].gold = ALLIANCE_COST - 1;
  assert.equal(formAlliance(poor, 0, 1).error, "发起方国库需至少 50 金");
  for (const relation of ["war", "truce"]) {
    const blocked = startTrade(g, 0, 1).state;
    blocked.relations[0][1] = relation;
    blocked.relations[1][0] = relation;
    assert.equal(formAlliance(blocked, 0, 1).error, "同盟需要和平关系");
  }
});

test("truce requires three war turns and preserves input and war accounting on creation", () => {
  const g = atWar(twoFactions(), 1);
  assert.equal(truceStatus(g, 0, 1).warTurns, 0);
  assert.equal(canStartTruce(g, 0, 1), false);
  assert.equal(startTruce(g, 0, 1).error, "战争满 3 回合后才能停战");
  g.turn = 1 + TRUCE_WAR_TURNS;
  const before = JSON.stringify(g);
  const r = startTruce(g, 0, 1);
  assert.equal(r.error, undefined);
  assert.equal(JSON.stringify(g), before);
  assert.equal(r.state.relations[0][1], "truce");
  assert.equal(r.state.relations[1][0], "truce");
  assert.deepEqual(getTruce(r.state, 0, 1), { a: 0, b: 1, startedTurn: 4, remainingTurns: TRUCE_TURNS });
  assert.deepEqual(r.state.warSince, g.warSince);
  assert.deepEqual(r.state.warLosses, g.warLosses);
  assert.equal(startTruce(r.state, 0, 1).error, "停战仍在生效");
  assert.equal(startTruce(twoFactions(), 0, 1).error, "双方必须处于战争状态");
});

test("truce expires after five resolutions, automatically resumes war and keeps war ledgers", () => {
  const g = atWar(twoFactions(), 1);
  g.turn = 4;
  let s = startTruce(g, 0, 1).state;
  const originalSince = structuredClone(s.warSince);
  const originalLosses = structuredClone(s.warLosses);

  for (let step = 1; step <= TRUCE_TURNS; step++) {
    if (step === 3) s = JSON.parse(JSON.stringify(s));
    const r = resolveCooperation(s);
    assert.deepEqual(r.state.warSince, originalSince);
    assert.deepEqual(r.state.warLosses, originalLosses);
    if (step < TRUCE_TURNS) {
      assert.equal(r.state.relations[0][1], "truce");
      assert.equal(getTruce(r.state, 1, 0).remainingTurns, TRUCE_TURNS - step);
      assert.equal(r.events.some((e) => e.type === "war"), false);
    } else {
      assert.equal(r.state.relations[0][1], "war");
      assert.equal(r.state.relations[1][0], "war");
      assert.equal(getTruce(r.state, 0, 1), null);
      assert.ok(r.events.some((e) => e.type === "truceEnded" && e.reason === "expired" && e.resumedWar));
      assert.ok(r.events.some((e) => e.type === "war" && e.automatic));
    }
    s = r.state;
    s.turn++;
  }
  const settled = resolveCooperation(s);
  assert.deepEqual(settled.state, s);
  assert.deepEqual(settled.events, []);
});

test("dead factions and malformed targets fail safely without partial payments", () => {
  const g = twoFactions();
  g.factions[1].alive = false;
  for (const action of [startTrade, formAlliance, startTruce]) {
    const r = action(g, 0, 1);
    assert.equal(r.state, g);
    assert.equal(r.error, "invalid target");
    assert.deepEqual(r.events, []);
  }
});

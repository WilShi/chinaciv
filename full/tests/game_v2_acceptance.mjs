// Game v2 UI acceptance: real Chromium, pipeline serve, and actual dock/canvas interactions.
// Construction saves only prepare technology, production stock, and scenario geometry. Every building
// is completed by selecting it in the city production UI and clicking End Turn.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILDINGS, BUILDING_ORDER, isCoastalCity } from "../web/js/game/buildings.js";
import { cityIncome, unitUpkeep, gridOf, hexDistance } from "../web/js/game/queries.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out", "progress", "game-v2");
const STORAGE = "chinaciv.game.v1";
const VIEWPORT = { width: 1440, height: 900 };
const report = {
  phase: "Game v2 UI scenarios",
  generatedAt: new Date().toISOString(),
  pipeline: "python3 -m pipeline serve --port <ephemeral>",
  browser: null,
  viewport: VIEWPORT,
  buildingOrder: BUILDING_ORDER,
  totalPlannedScenarios: BUILDING_ORDER.length + 3,
  scenarios: [],
  issues: [],
  consoleErrors: [],
  failedRequests: [],
  fatal: null,
};
let browser = null;
let server = null;
let serverLog = "";
let base = null;
let baseState = null;
let buildTarget = null;
let runFinished = false;

const clone = (value) => structuredClone(value);
const readState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), STORAGE);
async function writeJson(name, value) {
  await writeFile(path.join(OUT, name), JSON.stringify(value, null, 2) + "\n");
}
function summary() {
  const failed = report.scenarios.filter((s) => !s.pass).length;
  return {
    ...report,
    status: runFinished ? (failed === 0 && !report.fatal && report.issues.length === 0 ? "pass" : "fail") : "running",
    passed: report.scenarios.length - failed,
    failed,
    completedScenarios: report.scenarios.length,
    serverLog: serverLog.slice(-4000),
  };
}
function check(scenario, name, condition, evidence = null) {
  const item = { name, pass: Boolean(condition), evidence };
  scenario.checks.push(item);
  console.log((item.pass ? "PASS " : "FAIL ") + scenario.id + ": " + name);
  if (!item.pass) throw new Error(name + (evidence == null ? "" : ": " + JSON.stringify(evidence).slice(0, 1000)));
}
function watchPage(page) {
  page.on("pageerror", (error) => report.consoleErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") report.consoleErrors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) report.failedRequests.push(response.status() + " " + response.url());
  });
  return page;
}
async function capture(scenario, page, name) {
  const bytes = await page.screenshot({ path: path.join(OUT, name), type: "png", animations: "disabled", fullPage: true });
  scenario.screenshot = name;
  scenario.screenshotBytes = bytes.length;
}
async function runScenario(id, kind, body) {
  const scenario = { id, kind, startedAt: new Date().toISOString(), pass: false, checks: [], page: null };
  try {
    scenario.evidence = await body(scenario);
    scenario.pass = scenario.checks.every((item) => item.pass);
  } catch (error) {
    scenario.error = String(error?.stack || error);
    report.issues.push({ scenario: id, message: String(error?.message || error) });
    console.error("SCENARIO ERROR " + id + ": " + scenario.error);
    if (scenario.page && !scenario.page.isClosed()) {
      try { await capture(scenario, scenario.page, id + "-failure.png"); } catch {}
    }
  } finally {
    scenario.finishedAt = new Date().toISOString();
    if (scenario.page && !scenario.page.isClosed()) await scenario.page.close();
    delete scenario.page;
    report.scenarios.push(scenario);
    await writeJson(id + ".json", scenario);
    await writeJson("game-v2-acceptance-report.json", summary());
  }
}
async function freePort() {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const port = socket.address().port;
      socket.close(() => resolve(port));
    });
  });
}
async function waitForServer(url) {
  let lastError = null;
  for (let i = 0; i < 150; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error("HTTP " + response.status());
    } catch (error) { lastError = error; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("pipeline serve did not become ready: " + lastError);
}
async function waitForApp(page) {
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function waitForGameDock(page) {
  await page.waitForSelector(".game-head .game-res", { state: "visible" });
}
async function importFixture(page, fixturePath) {
  await page.goto(base, { waitUntil: "networkidle" });
  await waitForApp(page);
  await page.locator("#btn-game").click();
  await page.waitForFunction(() => window.__app.mode === "game");
  await page.locator("[data-game-import-input]").setInputFiles(fixturePath);
  await waitForGameDock(page);
}
async function newFixturePage(scenario, fixture) {
  const fixtureName = scenario.id + "-fixture.json";
  const fixturePath = path.join(OUT, fixtureName);
  await writeJson(fixtureName, fixture);
  const page = watchPage(await browser.newPage({ viewport: VIEWPORT, reducedMotion: "reduce" }));
  scenario.page = page;
  scenario.fixture = fixtureName;
  await importFixture(page, fixturePath);
  return page;
}
async function focusCell(page, cell) {
  await page.evaluate((target) => {
    const app = window.__app;
    app.flyTo(app.w.grid.cx(target), app.w.grid.cy(target), 1.2, 0);
  }, cell);
  await page.waitForTimeout(180);
  return page.evaluate((target) => {
    const app = window.__app;
    const [x, y] = app.cam.toScreen(app.w.grid.cx(target), app.w.grid.cy(target));
    return { x, y };
  }, cell);
}
async function selectCity(page, city) {
  const point = await focusCell(page, city.cell);
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction((name) => document.querySelector(".game-city-head h3")?.textContent.includes(name), city.name);
  await page.waitForSelector("#game-prod", { state: "visible" });
  return point;
}
async function endTurn(page) {
  const before = await readState(page);
  await page.locator('[data-game-act="end"]').click();
  await page.waitForFunction(({ key, turn }) => JSON.parse(localStorage.getItem(key)).turn === turn + 1, { key: STORAGE, turn: before.turn });
  const after = await readState(page);
  return { before, after };
}
function pair(s, a, b) {
  return s.cooperation.trades.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)) || null;
}
function trucePair(s, a, b) {
  return s.cooperation.truces.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)) || null;
}
function farthestPartner(s) {
  const grid = gridOf(s);
  const origin = s.cities.find((c) => c.id === buildTarget.id)?.cell ?? s.factions[s.player].capitalCell;
  return s.factions.filter((f) => f.id !== s.player && f.alive && s.cities.some((c) => c.faction === f.id)).map((f) => {
    const city = s.cities.find((c) => c.faction === f.id && c.isCapital) || s.cities.find((c) => c.faction === f.id);
    return { id: f.id, name: f.name, distance: hexDistance(grid, origin, city.cell) };
  }).sort((a, b) => b.distance - a.distance || a.id - b.id)[0];
}
function quietFaction(s, faction) {
  s.units = s.units.filter((u) => u.faction !== faction);
  for (const city of s.cities.filter((c) => c.faction === faction)) {
    city.producing = "grand_canal";
    city.prodStore = 0;
  }
}
function expectedGold(s, faction, tradeGold) {
  return s.factions[faction].gold + cityIncome(s, faction) - unitUpkeep(s, faction) + tradeGold;
}
async function createBaseGame() {
  const page = watchPage(await browser.newPage({ viewport: VIEWPORT, reducedMotion: "reduce" }));
  await page.goto(base, { waitUntil: "networkidle" });
  await waitForApp(page);
  await page.locator("#btn-game").click();
  const shanghai = page.locator("[data-game-faction]").filter({ hasText: "上海市" }).first();
  if (await shanghai.count()) await shanghai.click();
  else await page.locator("[data-game-faction]").first().click();
  await waitForGameDock(page);
  let state = await readState(page);
  let target = state.cities.find((c) => c.faction === state.player && c.isCapital && isCoastalCity(state, c));
  if (!target) target = state.cities.find((c) => c.isCapital && isCoastalCity(state, c));
  if (!target) target = state.cities.find((c) => c.faction === state.player && isCoastalCity(state, c));
  if (!target) target = state.cities.find((c) => isCoastalCity(state, c));
  if (!target) throw new Error("No coastal city exists in the real game world");
  if (target.faction !== state.player) {
    const faction = state.factions[target.faction];
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator('[data-game-act="new"]').click();
    await page.waitForSelector('[data-game-faction="' + faction.stateIdx + '"]', { state: "visible" });
    await page.locator('[data-game-faction="' + faction.stateIdx + '"]').click();
    await waitForGameDock(page);
    state = await readState(page);
    target = state.cities.find((c) => c.id === target.id);
  }
  if (!target || target.faction !== state.player || !isCoastalCity(state, target)) {
    throw new Error("Could not start a UI game with a player-owned coastal city");
  }
  baseState = state;
  buildTarget = { id: target.id, name: target.name, cell: target.cell, faction: target.faction };
  await writeJson("base-game.json", baseState);
  await writeJson("setup.json", {
    faction: state.factions[state.player],
    coastalCity: buildTarget,
    source: "New game started through the faction-picker UI; no application code was changed.",
  });
  await page.close();
}

try {
  await mkdir(OUT, { recursive: true });
  const port = await freePort();
  base = "http://127.0.0.1:" + port;
  server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => { serverLog += String(chunk); });
  server.stderr.on("data", (chunk) => { serverLog += String(chunk); });
  await waitForServer(base);
  browser = await chromium.launch({ headless: true });
  report.browser = browser.version();
  await createBaseGame();

  for (const [index, id] of BUILDING_ORDER.entries()) {
    const def = BUILDINGS[id];
    const scenarioId = "building-" + String(index + 1).padStart(2, "0") + "-" + id;
    await runScenario(scenarioId, def.kind, async (scenario) => {
      const fixture = clone(baseState);
      fixture.factions[fixture.player].techs = ["agriculture", "bronze", "bureaucracy", "shipbuilding"];
      const city = fixture.cities.find((c) => c.id === buildTarget.id);
      city.prodStore = def.cost;
      city.producing = null;
      city.buildings = [];
      fixture.units = fixture.units.filter((u) => u.cell !== city.cell);
      const page = await newFixturePage(scenario, fixture);
      const imported = await readState(page);
      const importedCity = imported.cities.find((c) => c.id === city.id);
      check(scenario, "construction save preserves the real coastal city and required technology", importedCity.prodStore === def.cost && isCoastalCity(imported, importedCity), {
        city: importedCity.name, prodStore: importedCity.prodStore, cost: def.cost, techs: imported.factions[imported.player].techs,
      });
      await selectCity(page, importedCity);
      const option = page.locator('#game-prod option[value="' + id + '"]');
      check(scenario, "city production UI offers " + def.name, await option.count() === 1, {
        options: await page.locator("#game-prod option").allTextContents(),
      });
      await page.locator("#game-prod").selectOption(id);
      const selected = await readState(page);
      check(scenario, "production selection is applied before ending the turn", selected.cities.find((c) => c.id === city.id).producing === id && !selected.cities.find((c) => c.id === city.id).buildings.includes(id));
      const { before, after } = await endTurn(page);
      const afterCity = after.cities.find((c) => c.id === city.id);
      check(scenario, def.name + " is built by the End Turn production settlement", before.turn + 1 === after.turn && afterCity.buildings.filter((entry) => entry === id).length === 1, {
        beforeTurn: before.turn, afterTurn: after.turn, beforeProdStore: before.cities.find((c) => c.id === city.id).prodStore,
        afterProdStore: afterCity.prodStore, buildings: afterCity.buildings,
      });
      check(scenario, "the built item appears in the city panel and UI event log", (await page.locator(".game-buildings").innerText()).includes(def.name) && after.log.some((line) => line.includes("建成「" + def.name + "」")), {
        panel: await page.locator(".game-buildings").innerText(), log: after.log.filter((line) => line.includes(def.name)),
      });
      await capture(scenario, page, scenarioId + ".png");
      return {
        building: def,
        city: { id: afterCity.id, name: afterCity.name, cell: afterCity.cell },
        productionSelection: id,
        endTurn: { from: before.turn, to: after.turn },
        before: { prodStore: before.cities.find((c) => c.id === city.id).prodStore, producing: id, buildings: [] },
        after: { prodStore: afterCity.prodStore, producing: afterCity.producing, buildings: afterCity.buildings },
        uiLog: after.log.filter((line) => line.includes(def.name)),
      };
    });
  }

  await runScenario("trade-10-payments-expiry", "diplomacy-trade", async (scenario) => {
    const fixture = clone(baseState);
    const player = fixture.player;
    const partner = farthestPartner(fixture);
    fixture.units = fixture.units.filter((u) => u.faction !== player);
    quietFaction(fixture, partner.id);
    for (const city of fixture.cities.filter((c) => c.faction === player)) { city.producing = null; city.prodStore = 0; }
    fixture.factions[player].gold = 200;
    fixture.factions[partner.id].gold = 20;
    const page = await newFixturePage(scenario, fixture);
    await page.locator('[data-game-panel="diplo"]').click();
    const tradeButton = page.locator('[data-game-diplo="trade"][data-game-target="' + partner.id + '"]');
    check(scenario, "the trade action is enabled for a peaceful solvent partner", await tradeButton.isEnabled(), partner);
    const goldBeforeStart = await readState(page);
    await tradeButton.click();
    const started = await readState(page);
    check(scenario, "UI trade deducts 20 gold from both sides and starts at 10 turns", started.factions[player].gold === goldBeforeStart.factions[player].gold - 20 && started.factions[partner.id].gold === goldBeforeStart.factions[partner.id].gold - 20 && pair(started, player, partner.id)?.remainingTurns === 10, {
      playerBefore: goldBeforeStart.factions[player].gold, playerAfter: started.factions[player].gold,
      partnerBefore: goldBeforeStart.factions[partner.id].gold, partnerAfter: started.factions[partner.id].gold,
      trade: pair(started, player, partner.id),
    });
    const steps = [];
    for (let i = 1; i <= 10; i++) {
      const { before, after } = await endTurn(page);
      const expectedPlayer = expectedGold(before, player, 4);
      const expectedPartner = expectedGold(before, partner.id, 4);
      const trade = pair(after, player, partner.id);
      const remaining = i === 10 ? 0 : 10 - i;
      check(scenario, "trade payment " + i + " gives both factions exactly +4 gold", after.factions[player].gold === expectedPlayer && after.factions[partner.id].gold === expectedPartner, {
        player: { before: before.factions[player].gold, after: after.factions[player].gold, expected: expectedPlayer },
        partner: { before: before.factions[partner.id].gold, after: after.factions[partner.id].gold, expected: expectedPartner },
      });
      check(scenario, "trade countdown after payment " + i + " is " + remaining, i < 10 ? trade?.remainingTurns === remaining : trade === null, trade);
      steps.push({
        payment: i, turn: after.turn, remainingTurns: trade?.remainingTurns ?? 0, active: Boolean(trade),
        player: { before: before.factions[player].gold, after: after.factions[player].gold, expected: expectedPlayer, baseIncome: cityIncome(before, player), upkeep: unitUpkeep(before, player) },
        partner: { id: partner.id, before: before.factions[partner.id].gold, after: after.factions[partner.id].gold, expected: expectedPartner, baseIncome: cityIncome(before, partner.id), upkeep: unitUpkeep(before, partner.id) },
      });
    }
    const expired = await readState(page);
    check(scenario, "the agreement expires immediately after the tenth payment", pair(expired, player, partner.id) === null && expired.relations[player][partner.id] === "peace");
    const { before: beforeExtra, after: afterExtra } = await endTurn(page);
    check(scenario, "an eleventh turn pays no further trade income", afterExtra.factions[player].gold === expectedGold(beforeExtra, player, 0) && afterExtra.factions[partner.id].gold === expectedGold(beforeExtra, partner.id, 0) && pair(afterExtra, player, partner.id) === null, {
      playerExpected: expectedGold(beforeExtra, player, 0), playerActual: afterExtra.factions[player].gold,
      partnerExpected: expectedGold(beforeExtra, partner.id, 0), partnerActual: afterExtra.factions[partner.id].gold,
    });
    await capture(scenario, page, "trade-10-payments-expiry.png");
    await writeJson("trade-10-payments-expiry-final-state.json", afterExtra);
    return {
      partner,
      initialCostEach: 20,
      incomeEachPerPayment: 4,
      payments: steps,
      postExpiryTurn: {
        turn: afterExtra.turn,
        playerExpected: expectedGold(beforeExtra, player, 0), playerActual: afterExtra.factions[player].gold,
        partnerExpected: expectedGold(beforeExtra, partner.id, 0), partnerActual: afterExtra.factions[partner.id].gold,
      },
      expired: pair(afterExtra, player, partner.id) === null,
    };
  });

  await runScenario("truce-5-turns-auto-war", "diplomacy-truce", async (scenario) => {
    const fixture = clone(baseState);
    const player = fixture.player;
    const partner = farthestPartner(fixture);
    fixture.units = fixture.units.filter((u) => u.faction !== player);
    quietFaction(fixture, partner.id);
    const page = await newFixturePage(scenario, fixture);
    await page.locator('[data-game-panel="diplo"]').click();
    await page.locator('[data-game-diplo="war"][data-game-target="' + partner.id + '"]').click();
    let state = await readState(page);
    check(scenario, "war is declared through the diplomacy UI", state.relations[player][partner.id] === "war" && state.warSince[player][partner.id] === state.turn, {
      relation: state.relations[player][partner.id], warSince: state.warSince[player][partner.id], turn: state.turn,
    });
    const warTurns = [];
    for (let i = 0; i < 3; i++) {
      const { after } = await endTurn(page);
      state = after;
      warTurns.push(after.turn);
      check(scenario, "war turn " + (i + 1) + " elapses before the truce", after.relations[player][partner.id] === "war");
    }
    const truceButton = page.locator('[data-game-diplo="truce"][data-game-target="' + partner.id + '"]');
    check(scenario, "three war turns enable the truce action", await truceButton.isEnabled());
    await truceButton.click();
    state = await readState(page);
    const originalWarSince = state.warSince[player][partner.id];
    check(scenario, "the UI starts a five-turn truce", state.relations[player][partner.id] === "truce" && trucePair(state, player, partner.id)?.remainingTurns === 5, {
      relation: state.relations[player][partner.id], truce: trucePair(state, player, partner.id),
    });
    const steps = [];
    for (let i = 1; i <= 5; i++) {
      const { after } = await endTurn(page);
      state = after;
      const truce = trucePair(after, player, partner.id);
      const relation = after.relations[player][partner.id];
      check(scenario, "truce settlement " + i + (i < 5 ? " keeps peace" : " automatically resumes war"), i < 5 ? relation === "truce" && truce?.remainingTurns === 5 - i : relation === "war" && truce === null, {
        relation, truce, turn: after.turn,
      });
      steps.push({ settlement: i, turn: after.turn, remainingTurns: truce?.remainingTurns ?? 0, relation, active: Boolean(truce) });
    }
    check(scenario, "automatic resumption preserves the original war clock", state.warSince[player][partner.id] === originalWarSince, {
      before: originalWarSince, after: state.warSince[player][partner.id],
    });
    const rowText = await page.locator("li.game-diplo").filter({ hasText: partner.name }).innerText();
    check(scenario, "the diplomacy panel visibly returns to war and logs truce expiry", rowText.includes("战争") && state.log.some((line) => line.includes("停战结束")), { rowText, log: state.log.filter((line) => line.includes("停战")) });
    await capture(scenario, page, "truce-5-turns-auto-war.png");
    await writeJson("truce-5-turns-auto-war-final-state.json", state);
    return { partner, warTurns, truceStartedTurn: warTurns.at(-1), originalWarSince, steps, finalRelation: state.relations[player][partner.id], uiRow: rowText };
  });

  await runScenario("combat-real-attack-capture", "combat", async (scenario) => {
    const fixture = clone(baseState);
    const player = fixture.player;
    const grid = gridOf(fixture);
    const origin = fixture.cities.find((c) => c.id === buildTarget.id).cell;
    let target = null;
    let attackCell = -1;
    const candidates = fixture.cities.filter((c) => c.faction !== player).sort((a, b) => hexDistance(grid, origin, a.cell) - hexDistance(grid, origin, b.cell));
    for (const city of candidates) {
      for (let d = 0; d < 6; d++) {
        const cell = grid.neighbour(city.cell, d);
        if (cell < 0 || ["ocean", "impassable"].includes(fixture.terrain[cell]) || fixture.cities.some((c) => c.cell === cell)) continue;
        target = city;
        attackCell = cell;
        break;
      }
      if (target) break;
    }
    if (!target) throw new Error("No enemy city with an adjacent land attack cell was found");
    let attacker = fixture.units.find((u) => u.faction === player && u.type === "militia");
    if (!attacker) {
      attacker = { id: fixture.nextUnitId++, type: "militia", cell: attackCell, faction: player, hp: 100, moves: 2, moved: false };
      fixture.units.push(attacker);
    }
    fixture.units = fixture.units.filter((u) => u.id === attacker.id || (u.cell !== target.cell && u.cell !== attackCell));
    Object.assign(attacker, { cell: attackCell, type: "militia", hp: 100, moves: 2, moved: false });
    target.hp = 1;
    target.producing = null;
    const enemy = target.faction;
    fixture.relations[player][enemy] = "war";
    fixture.relations[enemy][player] = "war";
    fixture.warSince[player] ||= {};
    fixture.warSince[enemy] ||= {};
    fixture.warSince[player][enemy] = fixture.turn;
    fixture.warSince[enemy][player] = fixture.turn;
    fixture.explored[player][target.cell] = 1;
    fixture.explored[player][attackCell] = 1;
    const battlesBefore = fixture.stats.battles;
    const page = await newFixturePage(scenario, fixture);
    await page.locator('[data-game-panel="unit"]').click();
    await page.locator('[data-game-unit="' + attacker.id + '"]').click();
    const previewButton = page.locator('[data-game-preview="' + target.cell + '"]');
    check(scenario, "the selected militia has a real adjacent city attack target", await previewButton.count() === 1, {
      attacker, target: { id: target.id, name: target.name, cell: target.cell, hp: target.hp }, attackCell,
    });
    await previewButton.click();
    const preview = await page.locator(".game-preview").innerText();
    check(scenario, "the UI computes and displays combat odds before attack", preview.includes("战斗预览") && preview.includes("胜率"), preview);
    const point = await focusCell(page, target.cell);
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction(({ key, cityId, faction }) => {
      const state = JSON.parse(localStorage.getItem(key));
      return state.cities.find((c) => c.id === cityId)?.faction === faction;
    }, { key: STORAGE, cityId: target.id, faction: player });
    let after = await readState(page);
    const captured = after.cities.find((c) => c.id === target.id);
    check(scenario, "one canvas attack resolves combat and captures the enemy city", after.stats.battles === battlesBefore + 1 && captured.faction === player && captured.hp === 200, {
      battlesBefore, battlesAfter: after.stats.battles, before: { faction: enemy, hp: 1 }, after: { faction: captured.faction, hp: captured.hp },
    });
    const captureToast = await page.locator("#toast").innerText();
    check(scenario, "capture toast prioritizes cityCaptured over wall damage", captureToast === "占领城市成功！" && await page.locator("#toast").isVisible(), {
      text: captureToast, visible: await page.locator("#toast").isVisible(), expected: "占领城市成功！",
    });
    check(scenario, "the capture is announced in the UI event log", after.log.some((line) => line.includes("占领了 " + target.name)), after.log.filter((line) => line.includes("占领")));
    await page.mouse.click(point.x, point.y);
    await page.waitForFunction((name) => document.querySelector(".game-city-head h3")?.textContent.includes(name), target.name);
    const ownerLabel = await page.locator(".game-city-head .game-tag").innerText();
    check(scenario, "the captured city panel shows the player's ownership", ownerLabel === after.factions[player].name, ownerLabel);
    await capture(scenario, page, "combat-real-attack-capture.png");
    await writeJson("combat-real-attack-capture-final-state.json", after);
    return {
      interaction: "unit list selection -> attack-preview button -> real map-canvas click",
      preview,
      attacker: { id: attacker.id, type: attacker.type, cell: attackCell, hpAfter: after.units.find((u) => u.id === attacker.id)?.hp ?? 0 },
      city: { id: target.id, name: target.name, cell: target.cell, factionBefore: enemy, factionAfter: captured.faction, hpBefore: 1, hpAfter: captured.hp },
      battlesBefore,
      battlesAfter: after.stats.battles,
      captureToast,
      uiLog: after.log.filter((line) => line.includes("占领") || line.includes("受损")),
      ownerLabel,
    };
  });

  runFinished = true;
} catch (error) {
  report.fatal = String(error?.stack || error);
  report.issues.push({ scenario: "setup", message: String(error?.message || error) });
  console.error(report.fatal);
  runFinished = true;
  process.exitCode = 1;
} finally {
  if (report.consoleErrors.length) report.issues.push({ scenario: "runtime", message: "Console/page errors", evidence: report.consoleErrors });
  if (report.failedRequests.length) report.issues.push({ scenario: "runtime", message: "Failed HTTP resources", evidence: report.failedRequests });
  if (report.scenarios.some((s) => !s.pass)) process.exitCode = 1;
  if (report.consoleErrors.length || report.failedRequests.length) process.exitCode = 1;
  await mkdir(OUT, { recursive: true });
  await writeJson("issues.json", report.issues);
  await writeJson("game-v2-acceptance-report.json", summary());
  console.log("Game v2 UI: " + report.scenarios.filter((s) => s.pass).length + "/" + report.totalPlannedScenarios + " scenarios; " + summary().status.toUpperCase());
  await browser?.close();
  if (server && !server.killed) server.kill("SIGTERM");
}

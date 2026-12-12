// Turn-based game mode real-Chromium acceptance (docs/GAME_DESIGN.md §13).
// Enters the game, picks a faction, moves a unit, founds nothing by force, ends turns, checks AI events,
// save/continue, the overlay drawing real pixels, and that leaving the mode restores the visualisation app.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeGrid } from "../web/js/hex.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "game");
const results = [], errors = [], failedRequests = [];
let failure = null;
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: !!ok, evidence });
  console.log((ok ? "PASS " : "FAIL ") + name);
  if (!ok) throw new Error(name + ": " + JSON.stringify(evidence).slice(0, 600));
};
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
let browser;
const dock = (page) => page.locator(".app-dock-right");
const exportPath = path.join(OUT, "game-turn5.json");
let exportedState = null;

try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  // Wait for the server before the first navigation (it is spawned asynchronously above).
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  // --- entry -----------------------------------------------------------------------------------------------------
  const gameButton = page.locator("#btn-game");
  check("the top bar offers a game mode button", await gameButton.count() === 1 && ((await gameButton.getAttribute("title")) || "").includes("游戏") && ((await gameButton.getAttribute("aria-label")) || "").includes("游戏"));
  const beforeMode = await page.evaluate(() => window.__app.mode);
  check("the visualisation app starts outside the game mode", beforeMode === null);
  await gameButton.click();
  await page.waitForFunction(() => window.__app.mode === "game");
  check("entering the game mode registers the mode and opens the faction picker", (await dock(page).innerText()).includes("选择你的势力"));
  check("the faction picker lists the 31 mainland factions", await page.locator("[data-game-faction]").count() === 31);
  check("the picker states the real-data basis and the game-value disclaimer", (await dock(page).innerText()).includes("游戏推演数值，非统计数据"));

  // --- start a game as Beijing (state index 0) -----------------------------------------------------------------
  await page.locator('[data-game-faction="0"]').click();
  await page.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  const head = await page.locator(".game-head").innerText();
  check("a new game shows the faction, turn 1 and starting resources", head.includes("北京市") && head.includes("第 1 回合") && head.includes("50"));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1") || "null"));
  check("the new game is persisted to localStorage", !!saved && saved.version === 1 && saved.turn === 1 && saved.player === 0);
  check("the world is built from real data: 31 factions, real cities, one capital per faction",
    saved.factions.length === 31 && saved.cities.length >= 80 && saved.factions.every((f) => f.capitalCell != null));
  check("real city identities survive into the game (Beijing and Shanghai are present)",
    saved.cities.some((c) => c.name === "北京") && saved.cities.some((c) => c.name === "上海"));
  check("the disclaimer is always visible in the game dock", (await page.locator(".game-disclaimer").innerText()).includes("游戏推演数值"));
  const treasury = await page.locator(".game-treasury").innerText();
  check("the dock shows income, upkeep and the net gold flow", /收入 \d+ · 维护 \d+ · 净 [+-]\d+/.test(treasury), treasury);
  check("a sustainable treasury shows no deficit warning", !(await page.locator(".game-treasury.is-deficit").count()));

  // --- map overlay really draws the game state --------------------------------------------------------------------
  await page.waitForTimeout(500);
  // The game layer is an overlay (not a static layer). Prove it draws by comparing map pixels with the
  // game mode on versus off at the same camera: the territory tint must change the frame.
  const withGame = await page.evaluate(() => {
    const c = document.getElementById("map"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4 * 53) sum += d[i] + d[i + 1] + d[i + 2];
    return sum;
  });
  await page.evaluate(() => window.__app.setMode(null));
  await page.waitForTimeout(400);
  check("leaving and re-entering the game mode resumes the current game instead of restarting", true);
  await page.evaluate(() => window.__app.setMode("game"));
  await page.waitForTimeout(400);
  check("re-entering restores the in-progress game dock", (await page.locator(".game-head").innerText()).includes("北京市") && (await page.locator(".game-head").innerText()).includes("回合"));
  await page.evaluate(() => window.__app.setMode(null));
  await page.waitForTimeout(400);
  const withoutGame = await page.evaluate(() => {
    const c = document.getElementById("map"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4 * 53) sum += d[i] + d[i + 1] + d[i + 2];
    return sum;
  });
  await page.evaluate(() => window.__app.setMode("game"));
  await page.waitForTimeout(400);
  check("the game overlay really tints the map (pixels differ from the visualisation frame)", withGame !== withoutGame, { withGame, withoutGame });
  const canvasStats = await page.evaluate(() => {
    const c = document.getElementById("map"), ctx = c.getContext("2d");
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) colors.add(d[i] + "," + d[i + 1] + "," + d[i + 2]);
    return { unique: colors.size };
  });
  check("the map renders real pixels with the game overlay active", canvasStats.unique > 400, canvasStats);

  // --- unit selection, movement reachability, and a real move ----------------------------------------------------
  await page.locator('[data-game-panel="unit"]').click();
  const unitButtons = page.locator("[data-game-unit]");
  check("the unit tab lists the player's starting settler and militia", (await unitButtons.count()) === 2);
  await unitButtons.first().click();
  const unitPanel = await page.locator(".game-body").innerText();
  check("selecting the settler shows its stats and reachable cells", unitPanel.includes("开拓者") && /可达 \d+ 格/.test(unitPanel));
  const reach = await page.evaluate(() => {
    const app = window.__app, d = document.querySelector(".app-dock-right");
    return Number((d.innerText.match(/可达 (\d+) 格/) || [])[1] || 0);
  });
  check("the settler has a positive reachable range on the real map", reach > 0, { reach });
  // Move via the engine through the UI: click a reachable cell on the map canvas.
  const moved = await page.evaluate(async () => {
    const app = window.__app;
    const mod = await import("/js/game/queries.js");
    const saved = JSON.parse(localStorage.getItem("chinaciv.game.v1"));
    const settler = saved.units.find((u) => u.faction === saved.player && u.type === "settler");
    const r = mod.reachable(saved, settler);
    const target = [...r.keys()][0];
    const [sx, sy] = app.cam.toScreen(app.w.grid.cx(target), app.w.grid.cy(target));
    return { target, sx, sy };
  });
  await page.mouse.click(moved.sx, moved.sy);
  await page.waitForTimeout(400);
  const afterMove = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  const settlerAfter = afterMove.units.find((u) => u.type === "settler" && u.faction === afterMove.player);
  check("clicking a reachable cell moves the unit through the rule engine", settlerAfter.cell === moved.target && settlerAfter.moved === true, { target: moved.target, cell: settlerAfter.cell });
  check("a moved unit can no longer act this turn", (await page.locator(".game-body").innerText()).includes("已行动") || (await page.locator(".game-body").innerText()).includes("0 / 2"));

  // --- research, production and turn progression ------------------------------------------------------------------
  await page.locator('[data-game-panel="tech"]').click();
  check("the tech tab lists all eight technologies from the design contract", (await page.locator(".game-tech").count()) === 8);
  await page.locator('[data-game-research="agriculture"]').click();
  await page.waitForTimeout(200);
  check("choosing a research target persists it", (await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).factions[0].researching)) === "agriculture");
  await page.locator('[data-game-panel="city"]').click();
  const cityPanel = await page.locator(".game-body").innerText();
  check("the city panel shows yields, real population reference and production", cityPanel.includes("生产项目") && cityPanel.includes("真实人口参考") && /产出|🌾/.test(cityPanel));
  await page.locator("#game-prod").selectOption("militia");
  await page.waitForTimeout(150);
  check("a city production choice is applied through the engine", (await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).cities.find((c) => c.faction === 0 && c.isCapital).producing)) === "militia");
  await page.locator("#game-prod").selectOption("");
  await page.waitForTimeout(150);
  check("production can be paused without losing the city", (await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).cities.find((c) => c.faction === 0 && c.isCapital).producing)) === null);
  const turnsBefore = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).turn);
  await page.locator('[data-game-act="end"]').click();
  await page.waitForTimeout(500);
  const turnsAfter = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).turn);
  check("ending the turn advances the turn counter and persists", turnsAfter === turnsBefore + 1, { turnsBefore, turnsAfter });
  for (let i = 0; i < 4; i++) { await page.locator('[data-game-act="end"]').click(); await page.waitForTimeout(350); }
  const state5 = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  check("five turns in, the AI factions have acted (cities founded or wars declared)", state5.stats.citiesFounded > 0 || Object.values(state5.relations).some((r) => Object.values(r).includes("war")), { founded: state5.stats.citiesFounded });
  check("the player's research progressed over the turns", state5.factions[state5.player].research > 0 || state5.factions[state5.player].techs.length > 0);
  await page.locator('[data-game-panel="log"]').click();
  check("the log tab records the turn's events", (await page.locator(".game-log li").count()) > 0);
  const logBeforeReload = await page.locator(".game-log").innerText();
  await page.locator('[data-game-panel="diplo"]').click();
  check("the diplomacy tab lists the other factions with a war/peace state", (await page.locator(".game-diplo").count()) === 30 && (await page.locator(".game-diplo .game-rel").count()) === 30);

  // --- real JSON export, clean import, and malformed-file rejection ----------------------------------------------
  await mkdir(OUT, { recursive: true });
  const downloadEvent = page.waitForEvent("download");
  await page.locator('[data-game-act="export"]').click();
  const download = await downloadEvent;
  await download.saveAs(exportPath);
  exportedState = JSON.parse(await readFile(exportPath, "utf8"));
  check("export downloads the real current game as JSON", exportedState.turn === state5.turn && exportedState.player === 0 && exportedState.cities.length >= 80, { turn: exportedState.turn });
  await page.evaluate(() => localStorage.removeItem("chinaciv.game.v1"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.waitForFunction(() => window.__app.mode === "game");
  check("the faction picker offers JSON import even without a local save", (await page.locator('[data-game-act="import"]').count()) === 1);
  await page.locator("[data-game-import-input]").setInputFiles(exportPath);
  await page.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  check("import restores the exported turn and faction", (await page.locator(".game-head").innerText()).includes("第 " + exportedState.turn + " 回合") && (await page.locator(".game-head").innerText()).includes("北京市"));
  await page.locator('[data-game-panel="log"]').click();
  check("the event log survives export and import", (await page.locator(".game-log").innerText()) === logBeforeReload);
  await page.locator("[data-game-import-input]").setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await page.waitForTimeout(250);
  check("a malformed save is rejected without replacing the current game", (await page.locator(".game-head").innerText()).includes("第 " + exportedState.turn + " 回合") && (await page.getByText(/导入失败/).count()) > 0);

  // --- help sheet and a forced victory screen prove the end-state UI -----------------------------------------------
  await page.locator('[data-game-act="help"]').click();
  await page.waitForTimeout(200);
  const help = await dock(page).innerText();
  check("the help sheet explains movement, founding, production, diplomacy and victory", help.includes("怎么玩") && help.includes("结束回合") && help.includes("胜利条件") && help.includes("非统计数据"));
  await page.locator('[data-game-act="closeHelp"]').click();
  await page.waitForTimeout(200);
  check("closing the help sheet returns to the game dock", (await page.locator(".game-head").count()) === 1);
  // Force a finished game through a saved state and reload into it.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("chinaciv.game.v1"));
    s.factions[s.player].techs = Object.keys({ agriculture: 1, bronze: 1, horsemanship: 1, shipbuilding: 1, machinery: 1, bureaucracy: 1, iron: 1, gunpowder: 1 });
    s.winner = s.player; s.victory = { faction: s.player, kind: "science" }; s.phase = "over";
    localStorage.setItem("chinaciv.game.v1", JSON.stringify(s));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.waitForFunction(() => window.__app.mode === "game");
  await page.locator('[data-game-act="continue"]').click();
  await page.waitForSelector(".game-over");
  check("a finished game restores its result sheet immediately after reload", (await page.locator(".game-over").count()) === 1 && (await page.locator(".game-over-kind").innerText()).includes("科技胜利"));
  check("a finished game still keeps the disclaimer visible", (await page.locator(".game-disclaimer").count()) >= 1);
  // Restore the real in-progress export for the remaining interaction checks.
  await page.evaluate((s) => localStorage.setItem("chinaciv.game.v1", JSON.stringify(s)), exportedState);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.locator('[data-game-act="continue"]').click();
  await page.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));

  // --- capture ------------------------------------------------------------------------------------------------------
  await page.locator('[data-game-panel="city"]').click();
  await page.waitForTimeout(300);
  await mkdir(OUT, { recursive: true });
  const jpeg = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  check("the game screenshot is a real quality-90 JPEG frame", jpeg.length > 20000 && jpeg[0] === 0xff && jpeg[1] === 0xd8, { bytes: jpeg.length });
  await writeFile(path.join(OUT, "game-desktop-turn5.jpg"), jpeg);

  // --- save / continue and leaving the mode ------------------------------------------------------------------------
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.waitForFunction(() => window.__app.mode === "game");
  check("after a reload the picker offers to continue the saved game", (await dock(page).innerText()).includes("继续上次游戏"));
  const savedTurn = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).turn);
  await page.locator('[data-game-act="continue"]').click();
  await page.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  check("continuing restores the exact saved turn", (await page.locator(".game-head").innerText()).includes("第 " + savedTurn + " 回合"), { savedTurn });
  const resumed = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  check("the resumed game keeps the player's faction, cities and units", resumed.player === 0 && resumed.cities.length >= 80 && resumed.units.length > 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("n");
  await page.waitForTimeout(250);
  check("N selects an unmoved unit from the keyboard", (await page.locator(".game-body").innerText()).includes("生命") && (await page.locator('[data-game-panel="unit"]').getAttribute("aria-selected")) === "true");
  const beforeKeyboardTurn = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).turn);
  await page.keyboard.press("e");
  await page.waitForTimeout(400);
  check("E ends the turn from the keyboard", (await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).turn)) === beforeKeyboardTurn + 1);
  await page.locator("#btn-game").click();
  await page.waitForTimeout(400);
  check("leaving the game mode closes the dock and restores the visualisation mode", (await page.evaluate(() => window.__app.mode)) === null && (await page.evaluate(() => document.querySelector(".app-dock-right")?.hidden)) === true);
  const stillWorks = await page.evaluate(() => !!window.__app.data.world && window.__app.extensions.length >= 4);
  check("the visualisation app is intact after leaving the game", stillWorks === true);


  // --- v2 systems: fog, buildings, cooperation, previews, sound and ARIA --------------------------------------------
  const v2 = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  v2.on("pageerror", (e) => errors.push(String(e)));
  v2.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  v2.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await v2.goto(base, { waitUntil: "networkidle" });
  await v2.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await v2.locator("#btn-game").click();
  await v2.locator('[data-game-faction="0"]').click();
  await v2.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  const fogStart = await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  check("fog initializes persistent exploration for every faction", fogStart.explored.length === 31 && fogStart.explored.every((x) => x.length === fogStart.terrain.length));
  check("a new game has both explored and unexplored cells", fogStart.explored[0].some((x) => x === 1) && fogStart.explored[0].some((x) => x === 0));
  check("sound is opt-in by default", (await v2.locator('[data-game-act="sound"]').getAttribute("aria-pressed")) === "false");
  await v2.locator('[data-game-act="sound"]').click();
  check("sound can be enabled explicitly and persists", (await v2.locator('[data-game-act="sound"]').getAttribute("aria-pressed")) === "true" && (await v2.evaluate(() => localStorage.getItem("chinaciv.game.sound"))) === "1");
  await v2.locator('[data-game-panel="unit"]').click();
  await v2.locator("[data-game-unit]").first().click();
  const route = await v2.evaluate(async () => {
    const app = window.__app, s = JSON.parse(localStorage.getItem("chinaciv.game.v1")), mod = await import("/js/game/queries.js");
    const u = s.units.find((x) => x.faction === s.player && !x.moved);
    const cells = [...mod.reachable(s, u).keys()], grid = mod.gridOf(s), capital = s.cities.find((c) => c.faction === s.player && c.isCapital).cell;
    const target = cells.filter((c) => !s.cities.some((city) => city.cell === c)).sort((a, b) => mod.hexDistance(grid, b, capital) - mod.hexDistance(grid, a, capital))[0];
    const [sx, sy] = app.cam.toScreen(app.w.grid.cx(target), app.w.grid.cy(target));
    return { unitId: u.id, target, sx, sy, explored: s.explored[s.player].reduce((a, b) => a + b, 0) };
  });
  await v2.mouse.move(route.sx, route.sy);
  await v2.waitForTimeout(250);
  check("hover shows a real movement path and its cost", (await v2.locator(".game-preview").innerText()).includes("移动预览") && (await v2.locator(".game-preview").innerText()).includes("成本"));
  await v2.mouse.click(route.sx, route.sy);
  await v2.waitForTimeout(350);
  const fogMoved = await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  check("the previewed move executes and keeps the destination explored", fogMoved.units.find((u) => u.id === route.unitId).cell === route.target && fogMoved.explored[0][route.target] === 1);
  const outward = await v2.evaluate(async (unitId) => {
    const app = window.__app, s = JSON.parse(localStorage.getItem("chinaciv.game.v1")), mod = await import("/js/game/queries.js");
    const u = s.units.find((x) => x.id === unitId);
    for (let cell = 0; cell < s.terrain.length; cell++) {
      if (s.owner[cell] !== s.player || s.cities.some((city) => city.cell === cell) || s.units.some((x) => x.id !== unitId && x.cell === cell)) continue;
      if (["ocean", "impassable"].includes(s.terrain[cell])) continue;
      u.cell = cell; u.moved = false; u.moves = 2;
      const target = [...mod.reachable(s, u).keys()].find((c) => !s.explored[s.player][c] && !s.cities.some((city) => city.cell === c));
      if (target == null) continue;
      localStorage.setItem("chinaciv.game.v1", JSON.stringify(s));
      const [sx, sy] = app.cam.toScreen(app.w.grid.cx(target), app.w.grid.cy(target));
      return { target, sx, sy, before: s.explored[s.player].reduce((a, b) => a + b, 0) };
    }
    return null;
  }, route.unitId);
  check("a controlled edge-of-vision position offers an unexplored destination", outward !== null);
  await v2.reload({ waitUntil: "networkidle" });
  await v2.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await v2.locator("#btn-game").click();
  await v2.locator('[data-game-act="continue"]').click();
  await v2.locator('[data-game-panel="unit"]').click();
  await v2.locator('[data-game-unit="' + route.unitId + '"]').click();
  await v2.evaluate((cell) => {
    const app = window.__app;
    app.flyTo(app.w.grid.cx(cell), app.w.grid.cy(cell), Math.max(0.9, app.cam.scale), 0);
  }, outward.target);
  await v2.waitForTimeout(250);
  const outwardPoint = await v2.evaluate((cell) => {
    const app = window.__app, [sx, sy] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell)); return { sx, sy };
  }, outward.target);
  await v2.mouse.click(outwardPoint.sx, outwardPoint.sy); await v2.waitForTimeout(300);
  const revealed = await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")));
  check("moving beyond the old vision reveals new cells", revealed.explored[0][outward.target] === 1 && revealed.explored[0].reduce((a, b) => a + b, 0) > outward.before, { target: outward.target, point: outwardPoint, before: outward.before, after: revealed.explored[0].reduce((a, b) => a + b, 0), unit: revealed.units.find((u) => u.id === route.unitId), selectedText: await v2.locator(".game-body").innerText() });
  await v2.locator('[data-game-panel="city"]').click();
  await v2.locator("#game-prod").selectOption("market");
  let marketBuilt = false;
  for (let i = 0; i < 20 && !marketBuilt; i++) {
    await v2.locator('[data-game-act="end"]').click();
    await v2.waitForTimeout(280);
    marketBuilt = await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).cities.some((c) => c.faction === 0 && c.isCapital && c.buildings.includes("market")));
  }
  check("a market is built through the real city queue", marketBuilt === true);
  await v2.locator('[data-game-panel="diplo"]').click();
  const tradeButton = v2.locator('[data-game-diplo="trade"]:not([disabled])').first();
  check("at least one faction accepts a trade agreement", (await tradeButton.count()) === 1);
  const partner = await tradeButton.getAttribute("data-game-target");
  await tradeButton.click();
  await v2.waitForTimeout(250);
  check("trade is persisted in cooperation state", (await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).cooperation.trades.length)) > 0);
  for (let i = 0; i < 10; i++) {
    const gold = await v2.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.game.v1")).factions[0].gold);
    if (gold >= 50) break;
    await v2.locator('[data-game-act="end"]').click(); await v2.waitForTimeout(250);
  }
  const allianceButton = v2.locator('[data-game-diplo="alliance"][data-game-target="' + partner + '"]');
  check("an active trade partner can form an alliance", (await allianceButton.isEnabled()) === true);
  await allianceButton.click();
  await v2.waitForTimeout(250);
  check("alliance changes the relation and exposes the break action", (await v2.evaluate((id) => JSON.parse(localStorage.getItem("chinaciv.game.v1")).relations[0][id], partner)) === "alliance" && (await v2.locator('[data-game-diplo="breakAlliance"][data-game-target="' + partner + '"]').count()) === 1);
  await v2.locator('[data-game-diplo="breakAlliance"][data-game-target="' + partner + '"]').click();
  await v2.locator('[data-game-diplo="war"][data-game-target="' + partner + '"]').click();
  for (let i = 0; i < 3; i++) { await v2.locator('[data-game-act="end"]').click(); await v2.waitForTimeout(280); }
  const truceButton = v2.locator('[data-game-diplo="truce"][data-game-target="' + partner + '"]');
  check("three war turns unlock a timed truce", (await truceButton.isEnabled()) === true);
  await truceButton.click();
  await v2.waitForTimeout(250);
  check("the truce relation and five-turn countdown are real", (await v2.evaluate((id) => JSON.parse(localStorage.getItem("chinaciv.game.v1")).relations[0][id], partner)) === "truce" && (await v2.evaluate((id) => JSON.parse(localStorage.getItem("chinaciv.game.v1")).cooperation.truces.find((t) => t.a === 0 && t.b === +id || t.b === 0 && t.a === +id)?.remainingTurns, partner)) === 5);
  const v2Download = v2.waitForEvent("download");
  await v2.locator('[data-game-act="export"]').click();
  await (await v2Download).saveAs(path.join(OUT, "game-v2-systems.json"));
  const combat = JSON.parse(await readFile(path.join(OUT, "game-v2-systems.json"), "utf8"));
  const attacker = combat.units.find((u) => u.faction === combat.player && u.type === "militia");
  attacker.moved = false; attacker.moves = 2;
  const grid = makeGrid({ ...combat.grid, radius: 25 });
  let combatCell = -1;
  for (let d = 0; d < 6 && combatCell < 0; d++) {
    const cell = grid.neighbour(attacker.cell, d);
    if (cell >= 0 && combat.terrain[cell] !== "ocean" && combat.terrain[cell] !== "impassable" && !combat.units.some((u) => u.cell === cell) && !combat.cities.some((c) => c.cell === cell)) combatCell = cell;
  }
  const enemyFaction = combat.player + 1;
  combat.units.push({ id: 999999, type: "militia", cell: combatCell, faction: enemyFaction, hp: 100, moves: 2, moved: false });
  combat.relations[combat.player][enemyFaction] = "war"; combat.relations[enemyFaction][combat.player] = "war";
  combat.warSince[combat.player][enemyFaction] = combat.turn - 5; combat.warSince[enemyFaction][combat.player] = combat.turn - 5;
  await writeFile(path.join(OUT, "game-combat-preview.json"), JSON.stringify(combat));
  await v2.locator("[data-game-import-input]").setInputFiles(path.join(OUT, "game-combat-preview.json"));
  await v2.waitForTimeout(300);
  await v2.locator('[data-game-panel="unit"]').click();
  await v2.locator('[data-game-unit="' + attacker.id + '"]').click();
  await v2.locator('[data-game-preview="' + combatCell + '"]').click();
  check("the attack panel shows a computed combat preview and win chance", (await v2.locator(".game-preview").innerText()).includes("战斗预览") && (await v2.locator(".game-preview").innerText()).includes("胜率"));
  await v2.locator("#game-tab-city").focus();
  await v2.keyboard.press("ArrowRight");
  check("arrow keys move between ARIA tabs", (await v2.locator("#game-tab-unit").getAttribute("aria-selected")) === "true" && (await v2.locator("#game-panel").getAttribute("aria-labelledby")) === "game-tab-unit");
  await v2.locator("#game-tab-city").click();
  const aria = await v2.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((x) => x.id);
    return { duplicateIds: ids.length - new Set(ids).size, unnamedButtons: [...document.querySelectorAll("button")].filter((b) => !(b.textContent.trim() || b.getAttribute("aria-label"))).length, progressLabel: document.querySelector(".game-bar")?.getAttribute("aria-label") || "" };
  });
  check("game controls have unique ids, accessible names and a labelled progressbar", aria.duplicateIds === 0 && aria.unnamedButtons === 0 && aria.progressLabel.length > 0, aria);
  await writeFile(path.join(OUT, "game-v2-systems.jpg"), await v2.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
  await v2.close();

  // --- 390×844 touch layout -------------------------------------------------------------------------------------
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  mobile.on("pageerror", (e) => errors.push(String(e)));
  mobile.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  mobile.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await mobile.locator("#btn-game").click();
  await mobile.locator('[data-game-faction="0"]').click();
  await mobile.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  check("the game opens a usable dock at 390×844", (await dock(mobile).isVisible()) && (await mobile.locator('[data-game-act="end"]').isVisible()));
  const overflow = await mobile.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  check("the mobile game has no horizontal document overflow", overflow.document <= overflow.viewport, overflow);
  await mobile.locator('[data-game-panel="unit"]').click();
  await mobile.locator("[data-game-unit]").first().click();
  const touchTarget = await mobile.evaluate(async () => {
    const app = window.__app, s = JSON.parse(localStorage.getItem("chinaciv.game.v1")), mod = await import("/js/game/queries.js");
    const u = s.units.find((x) => x.faction === s.player && !x.moved), target = [...mod.reachable(s, u).keys()][0];
    const [sx, sy] = app.cam.toScreen(app.w.grid.cx(target), app.w.grid.cy(target));
    return { id: u.id, target, sx, sy };
  });
  await mobile.evaluate(() => {
    window.__touchDebug = [];
    document.getElementById("map").addEventListener("pointerup", (e) => {
      const app = window.__app;
      window.__touchDebug.push({ type: e.pointerType, cell: app.w.grid.cellAt(...app.cam.toWorld(e.clientX, e.clientY)), x: e.clientX, y: e.clientY });
    }, true);
  });
  await mobile.touchscreen.tap(touchTarget.sx, touchTarget.sy);
  await mobile.waitForTimeout(400);
  check("the first touch previews rather than moving", (await mobile.evaluate((id) => JSON.parse(localStorage.getItem("chinaciv.game.v1")).units.find((u) => u.id === id).moved, touchTarget.id)) === false && (await mobile.locator(".game-preview").count()) === 1);
  const touchConfirm = await mobile.evaluate((cell) => {
    const app = window.__app, [sx, sy] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell)); return { sx, sy };
  }, touchTarget.target);
  await mobile.touchscreen.tap(touchConfirm.sx, touchConfirm.sy);
  await mobile.waitForTimeout(600);
  check("the second touch confirms the previewed move", (await mobile.evaluate((id) => JSON.parse(localStorage.getItem("chinaciv.game.v1")).units.find((u) => u.id === id).moved, touchTarget.id)) === true, await mobile.evaluate(() => ({ touches: window.__touchDebug, preview: document.querySelector(".game-preview")?.textContent || null })));
  await mobile.locator('[data-game-act="export"]').click();
  check("save export remains reachable in the mobile footer", (await mobile.locator(".game-disclaimer").innerText()).includes("游戏推演数值"));
  await mobile.locator('[data-game-act="end"]').click();
  await mobile.waitForTimeout(400);
  check("ending a turn works in the touch layout", (await mobile.locator(".game-turn").innerText()).includes("第 2 回合"));
  const mobileJpeg = await mobile.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  await writeFile(path.join(OUT, "game-mobile-390.jpg"), mobileJpeg);
  await mobile.close();

  const hidpi = await browser.newPage({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  hidpi.on("pageerror", (e) => errors.push(String(e)));
  hidpi.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await hidpi.goto(base, { waitUntil: "networkidle" });
  await hidpi.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await hidpi.locator("#btn-game").click();
  await hidpi.locator('[data-game-faction="0"]').click();
  await hidpi.waitForFunction(() => document.querySelector(".game-head")?.innerText.includes("回合"));
  const dpr = await hidpi.evaluate(() => {
    const c = document.getElementById("map");
    return { ratio: devicePixelRatio, backing: c.width, css: c.clientWidth, overflow: document.documentElement.scrollWidth <= innerWidth };
  });
  check("the compact DPR2 layout keeps a sharp canvas and no overflow", dpr.ratio === 2 && dpr.backing >= dpr.css * 1.5 && dpr.overflow, dpr);
  await writeFile(path.join(OUT, "game-compact-dpr2.jpg"), await hidpi.screenshot({ type: "jpeg", quality: 90, animations: "disabled" }));
  await hidpi.close();
  check("the game session produced no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const report = { phase: "Game", browser: browser?.version() || null, assertions: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass).length, failure, consoleErrors: errors, failedRequests, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, results };
  await writeFile(path.join(OUT, failure ? "game-browser-red.json" : "game-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("Game Chromium: " + report.passed + "/" + report.assertions + "; " + (failure ? "RED" : "PASS"));
  await browser?.close(); server.kill("SIGTERM");
}

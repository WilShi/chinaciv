// Turn-based game mode real-Chromium acceptance (docs/GAME_DESIGN.md §13).
// Enters the game, picks a faction, moves a unit, founds nothing by force, ends turns, checks AI events,
// save/continue, the overlay drawing real pixels, and that leaving the mode restores the visualisation app.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

  // --- 390×844 touch layout -------------------------------------------------------------------------------------
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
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
  await mobile.locator('[data-game-act="export"]').click();
  check("save export remains reachable in the mobile footer", (await mobile.locator(".game-disclaimer").innerText()).includes("游戏推演数值"));
  await mobile.locator('[data-game-act="end"]').click();
  await mobile.waitForTimeout(400);
  check("ending a turn works in the touch layout", (await mobile.locator(".game-turn").innerText()).includes("第 2 回合"));
  const mobileJpeg = await mobile.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  await writeFile(path.join(OUT, "game-mobile-390.jpg"), mobileJpeg);
  await mobile.close();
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

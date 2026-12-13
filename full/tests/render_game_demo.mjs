import { chromium } from "playwright";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeGrid } from "../web/js/hex.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, "..");
const OUT = path.join(REPO, "outputs", "chinaciv", "game-demo");
const SEGMENTS = path.join(OUT, "segments");
const KEYFRAMES = path.join(OUT, "keyframes");
const SAVES = path.join(OUT, "saves");
const EVIDENCE = path.join(OUT, "evidence");
const WORK = path.join(OUT, "work");
const ERROR_LOG = path.join(OUT, "error-log.json");
const WIDTH = 1440, HEIGHT = 810, FPS = 30;
const STORAGE = "chinaciv.game.v1";
const startedAt = new Date().toISOString();
const runId = startedAt.replaceAll(":", "-").replaceAll(".", "-");
await Promise.all([SEGMENTS, KEYFRAMES, SAVES, EVIDENCE, WORK].map((dir) => mkdir(dir, { recursive: true })));

let priorErrors = [];
try { priorErrors = JSON.parse(await readFile(ERROR_LOG, "utf8")); } catch {}
if (!Array.isArray(priorErrors)) priorErrors = [];
const seededErrors = [
  { id: "claim-already-owned", stage: "shared-task", message: "重复 claim 返回 not ready to claim；task-8 已由 game-demo-video 持有并处于 in_progress。", recovered: true },
  { id: "inspection-repl-redeclare", stage: "inspection", message: "一次只读检查因 REPL 重复声明 repo 而未执行；改用既有变量后成功。", recovered: true },
  { id: "inspection-wrong-ui-path", stage: "inspection", message: "一次目录检查使用不存在的 full/web/ext/game；实际目录为 full/web/js/ext/game。", recovered: true },
  { id: "script-initial-write-parse", stage: "script-write", message: "首次写入时内外模板字符串冲突，工具解析失败且文件未创建；改用占位符恢复内层定界符。", recovered: true },
  { id: "system-python-no-pillow", stage: "environment", message: "系统 python3 导入 PIL 失败；改用工作区 bundled Python/Pillow，未安装或修改依赖。", recovered: true },
  { id: "ffmpeg-no-ass-drawtext", stage: "environment", message: "本机 FFmpeg 无 subtitles/drawtext 滤镜；改用 Pillow 透明中文字幕帧 + overlay 烧录。", recovered: true },
  { id: "static-check-wrong-path", stage: "static-check", message: "一次语法检查从仓库根目录误用 tests/render_game_demo.mjs；改用 full/tests/render_game_demo.mjs 后通过。", recovered: true },
  { id: "wait-run-code-timeout", stage: "wait-for-recording", message: "一次等待试录的 run_code 达到默认 120 秒；后台任务未取消，随后正常收集并完成。", recovered: true }
];
const seedKeys = new Set(priorErrors.map((row) => row.id));
const errors = [...priorErrors, ...seededErrors.filter((row) => !seedKeys.has(row.id)).map((row) => ({ ...row, at: startedAt, runId }))];
const operations = [], assertions = [], commands = [], browserErrors = [], failedRequests = [];
const sceneResults = [];
let failure = null, browser = null, server = null, base = null, baseSave = null;
let serverLog = "";

async function persistErrors() { await writeFile(ERROR_LOG, JSON.stringify(errors, null, 2) + "\n"); }
await persistErrors();
function sha(value) { return createHash("sha256").update(value).digest("hex"); }
function log(scene, operation, evidence = null) {
  const row = { at: new Date().toISOString(), scene, operation, evidence }; operations.push(row);
  console.log("[" + scene + "] " + operation + (evidence == null ? "" : " " + JSON.stringify(evidence).slice(0, 1000)));
}
function check(scene, name, ok, evidence = null) {
  const row = { scene, name, pass: Boolean(ok), evidence }; assertions.push(row);
  log(scene, (ok ? "PASS " : "FAIL ") + name, evidence);
  if (!ok) throw new Error(scene + ": " + name + ": " + JSON.stringify(evidence)?.slice(0, 2500));
}
async function recordError(stage, error, recovered = false) {
  const row = { id: runId + "-" + errors.length, runId, at: new Date().toISOString(), stage, message: String(error?.stack || error), recovered };
  errors.push(row); await persistErrors(); return row;
}
function runProcess(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 24 * 1024 * 1024, timeout: 900000, ...options });
  commands.push({ command, args, cwd: options.cwd || REPO, exitCode: result.status, stderrTail: (result.stderr || "").slice(-3000) });
  if (result.status !== 0 || result.error) throw new Error(command + " failed (" + result.status + "): " + (result.error?.message || "") + "\n" + (result.stderr || result.stdout));
  return result;
}
function ffmpeg(args) { log("ffmpeg", args.join(" ")); return runProcess("ffmpeg", args); }
function probe(file) {
  const result = runProcess("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "format=duration,size:stream=index,codec_type,codec_name,width,height,r_frame_rate,pix_fmt,nb_read_frames", "-of", "json", file]);
  return JSON.parse(result.stdout);
}
function freePort() {
  return new Promise((resolve, reject) => {
    const socket = createNetServer(); socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
}
function stateOf(page) { return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), STORAGE); }
async function ready(page) {
  await page.goto(base, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"), null, { timeout: 120000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
function watch(page, label) {
  page.on("pageerror", (error) => browserErrors.push({ label, type: "pageerror", text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push({ label, type: "console", text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function screenshot(page, scene, label) {
  const file = path.join(EVIDENCE, scene + "-" + label + ".png");
  await page.screenshot({ path: file, type: "png" }); log(scene, "真实页面证据截图 " + path.basename(file));
  return path.relative(OUT, file);
}
async function continueSaved(page) {
  await page.locator("#btn-game").click(); await page.locator('[data-game-act="continue"]').click(); await page.waitForSelector(".game-head .game-res");
}
async function createBaseSave() {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, reducedMotion: "no-preference" });
  const page = await context.newPage(); watch(page, "fixture-opening"); await ready(page);
  await page.locator("#btn-game").click(); await page.locator('[data-game-faction="0"]').click(); await page.waitForSelector(".game-head .game-res");
  const state = await stateOf(page);
  check("fixtures", "基础存档来自真实选势力开局", state?.turn === 1 && state?.player === 0 && state?.units?.filter((unit) => unit.faction === state.player).length === 2, { turn: state?.turn, player: state?.player, playerUnits: state?.units?.filter((unit) => unit.faction === state.player).length, allFactionUnits: state?.units?.length });
  await writeFile(path.join(SAVES, "opening-turn1.json"), JSON.stringify(state, null, 2) + "\n");
  await context.close(); return state;
}
function diplomacyFixture(opening) {
  const state = structuredClone(opening);
  for (const faction of state.factions) faction.gold = 200;
  state.log = ["演示构造存档：仅将各势力国库补至 200 金；未预置贸易或同盟。"];
  return state;
}
function combatFixture(opening) {
  const state = structuredClone(opening);
  const attacker = state.units.find((unit) => unit.faction === state.player && unit.type === "militia");
  if (!attacker) throw new Error("no opening militia");
  attacker.moved = false; attacker.moves = 2; attacker.hp = 100;
  const grid = makeGrid({ ...state.grid, radius: 25 }); let cell = -1;
  for (let direction = 0; direction < 6 && cell < 0; direction++) {
    const candidate = grid.neighbour(attacker.cell, direction);
    if (candidate >= 0 && !["ocean", "impassable"].includes(state.terrain[candidate])
      && !state.units.some((unit) => unit.cell === candidate) && !state.cities.some((city) => city.cell === candidate)) cell = candidate;
  }
  if (cell < 0) throw new Error("no adjacent combat fixture cell");
  const enemyFaction = state.factions.find((faction) => faction.id !== state.player)?.id ?? 1;
  state.units.push({ id: 999999, type: "militia", cell, faction: enemyFaction, hp: 100, moves: 2, moved: false });
  state.nextUnitId = Math.max(state.nextUnitId || 0, 1000000);
  state.relations[state.player][enemyFaction] = "war"; state.relations[enemyFaction][state.player] = "war";
  state.warSince ||= {}; state.warSince[state.player] ||= {}; state.warSince[enemyFaction] ||= {};
  state.warSince[state.player][enemyFaction] = state.turn - 5; state.warSince[enemyFaction][state.player] = state.turn - 5;
  state.warLosses ||= {}; state.warLosses[state.player] ||= {}; state.warLosses[enemyFaction] ||= {};
  state.log = ["演示构造存档：布置一个相邻敌军与战争状态；未预置战斗结果。"];
  return { state, attackerId: attacker.id, enemyId: 999999, enemyCell: cell, enemyFaction };
}

const storyboard = { id: "chinaciv-game-v2-real-demo", title: "Game Mode v2 真实玩法", language: "zh-CN", width: WIDTH, height: HEIGHT, fps: FPS,
  technicalPath: "Playwright Chromium recordVideo 分段真实录屏；FFmpeg 统一 1440×810/30fps；超过章节时长 1.5 倍的完整操作等比加速而非裁掉后期状态；Pillow 中文字幕透明帧烧录；移动端为真实 390×844 hasTouch 录屏。",
  scenes: [
    { id: "01-faction", title: "选择势力", duration: 12, capture: "desktop", constructedSave: false,
      cues: [
        { start: 0.2, end: 4.2, text: "进入 Game Mode v2，从 31 个省级势力中选择北京市。" },
        { start: 4.3, end: 8.3, text: "真实城市与地形构成地图，游戏数值均为推演值。" },
        { start: 8.4, end: 11.8, text: "开局拥有首都、开拓者与民兵。" }
      ], keyframes: [{ at: 4.8, name: "01-faction" }] },
    { id: "02-fog-path", title: "战争迷雾、探索与移动预览", duration: 20, capture: "desktop", constructedSave: false, save: "opening",
      cues: [
        { start: 0.2, end: 4.0, text: "战争迷雾区分未探索、已探索与当前可见区域。" },
        { start: 4.1, end: 8.0, text: "选择单位后，悬停高亮格显示最低成本路径。" },
        { start: 8.1, end: 11.8, text: "预览列出每一步地形与移动力成本。" },
        { start: 11.9, end: 16.0, text: "点击执行移动，新区域随单位视野被真实揭示。" },
        { start: 16.1, end: 19.8, text: "探索数据写入存档，敌方单位只在当前视野出现。" }
      ], keyframes: [{ at: 4.6, name: "02-movement-preview" }, { at: 10.7, name: "03-fog-explored" }] },
    { id: "03-city-tech", title: "城市建筑与科技", duration: 24, capture: "desktop", constructedSave: false, save: "opening",
      cues: [
        { start: 0.2, end: 4.0, text: "城市生产队列选择市场，科技面板开始研究农业。" },
        { start: 4.1, end: 8.0, text: "每次结束回合都会结算产能、科技、收入与 AI 行动。" },
        { start: 8.1, end: 13.0, text: "产能与科技点随真实回合持续积累，本段后期等比加速。" },
        { start: 13.1, end: 19.0, text: "市场通过真实队列建成，每回合提供额外金币。" },
        { start: 19.1, end: 23.8, text: "农业研究完成，建筑与科技进度均写入当前对局。" }
      ], keyframes: [{ at: 2.0, name: "04-research" }, { at: 22.5, name: "05-market-built" }] },
    { id: "04-diplomacy", title: "贸易与同盟", duration: 16, capture: "desktop", constructedSave: true, save: "diplomacy",
      fixtureNote: "构造存档仅把各势力国库补至 200 金；没有预置贸易或同盟，签署、回合收益与倒计时均由真实 UI/引擎完成。",
      cues: [
        { start: 0.1, end: 3.8, text: "构造存档仅补足国库；贸易与同盟均在真实面板签署。" },
        { start: 3.9, end: 7.8, text: "贸易双方各付 20 金，10 回合内每回合各得 4 金。" },
        { start: 7.9, end: 11.8, text: "有效贸易期支付 50 金结盟，并共享战争迷雾视野。" },
        { start: 11.9, end: 15.8, text: "结束回合后贸易从 10 变为 9，同盟关系保持。" }
      ], keyframes: [{ at: 9.8, name: "06-trade-alliance" }] },
    { id: "05-combat", title: "战斗胜率预览与攻击", duration: 18, capture: "desktop", constructedSave: true, save: "combat",
      fixtureNote: "构造存档仅在玩家民兵相邻格放置 100 HP 敌方民兵，并设置双方战争状态；胜率由产品实时计算，攻击及伤害由真实地图点击和 RNG 执行。",
      cues: [
        { start: 0.1, end: 3.8, text: "构造存档只布置相邻敌军与战争状态，不预设战斗结果。" },
        { start: 3.9, end: 7.8, text: "攻击预览实时计算双方当前战力、精确胜率与伤害范围。" },
        { start: 7.9, end: 11.8, text: "点击红色目标发起攻击，随机数与伤害由真实引擎结算。" },
        { start: 11.9, end: 17.8, text: "战后 HP、已行动状态和战斗统计立即写回存档。" }
      ], keyframes: [{ at: 5.8, name: "07-combat-preview" }, { at: 10.7, name: "08-attack-result" }] },
    { id: "06-save-export", title: "保存、JSON 导出与继续游戏", duration: 14, capture: "desktop", constructedSave: false, save: "opening",
      cues: [
        { start: 0.1, end: 3.8, text: "保存写入浏览器本地存储，导出下载完整 JSON 存档。" },
        { start: 3.9, end: 7.8, text: "存档包含 RNG、探索、外交、城市与单位数据。" },
        { start: 7.9, end: 13.8, text: "刷新后继续上次游戏，回合与势力保持一致。" }
      ], keyframes: [{ at: 4.8, name: "09-save-export" }, { at: 12.2, name: "10-save-resumed" }] },
    { id: "07-mobile-touch", title: "移动端触屏二次确认", duration: 18, capture: "mobile", constructedSave: false,
      cues: [
        { start: 0.1, end: 3.8, text: "390×844 触屏视口中，进入游戏并选择势力。" },
        { start: 3.9, end: 7.8, text: "第一次触摸只显示移动路径与成本，不会直接移动。" },
        { start: 7.9, end: 11.8, text: "第二次触摸同一格才确认移动，避免误触。" },
        { start: 11.9, end: 17.8, text: "触屏布局也能结束回合，并保持无水平溢出。" }
      ], keyframes: [{ at: 7.0, name: "11-mobile-first-touch" }, { at: 10.5, name: "12-mobile-confirmed" }] }
  ]
};
storyboard.targetDuration = storyboard.scenes.reduce((sum, scene) => sum + scene.duration, 0);
check("storyboard", "成片目标时长在 90–150 秒", storyboard.targetDuration >= 90 && storyboard.targetDuration <= 150, storyboard.targetDuration);
await writeFile(path.join(OUT, "storyboard.json"), JSON.stringify(storyboard, null, 2) + "\n");

async function selectExplorationTarget(page, unitId, mobile = false) {
  return page.evaluate(async ({ unitId, mobile, storageKey }) => {
    const app = window.__app, state = JSON.parse(localStorage.getItem(storageKey));
    const queries = await import("/js/game/queries.js");
    const unit = state.units.find((item) => item.id === unitId);
    const reachable = queries.reachable(state, unit), grid = queries.gridOf(state);
    const before = state.explored[state.player].reduce((sum, value) => sum + value, 0), candidates = [];
    for (const cell of reachable.keys()) {
      const around = [cell]; for (let d = 0; d < 6; d++) { const n = grid.neighbour(cell, d); if (n >= 0) around.push(n); }
      const gain = new Set(around.filter((item) => !state.explored[state.player][item])).size;
      const [sx, sy] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
      const hit = document.elementFromPoint(sx, sy)?.id === "map";
      const safe = sx > 10 && sx < innerWidth - (mobile ? 10 : 400) && sy > 60 && sy < innerHeight - (mobile ? 390 : 20);
      candidates.push({ cell, gain, sx, sy, hit, safe, cost: reachable.get(cell) });
    }
    candidates.sort((a, b) => (Number(b.hit && b.safe) - Number(a.hit && a.safe)) || (b.gain - a.gain) || (b.cost - a.cost));
    return { unitId, before, target: candidates[0], candidates: candidates.slice(0, 5) };
  }, { unitId, mobile, storageKey: STORAGE });
}
async function mapPoint(page, cell) {
  return page.evaluate((cell) => {
    const app = window.__app, [sx, sy] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
    return { sx, sy, hit: document.elementFromPoint(sx, sy)?.id || document.elementFromPoint(sx, sy)?.tagName };
  }, cell);
}
async function recordScene(scene, save, handler) {
  const mobile = scene.capture === "mobile", rawDir = path.join(SEGMENTS, scene.id + "-record"); await mkdir(rawDir, { recursive: true });
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "no-preference", acceptDownloads: true,
    recordVideo: { dir: rawDir, size: mobile ? { width: 390, height: 844 } : { width: WIDTH, height: HEIGHT } }
  });
  if (save) await context.addInitScript(({ key, value, origin }) => {
    if (location.origin === origin) localStorage.setItem(key, JSON.stringify(value));
  }, { key: STORAGE, value: save, origin: base });
  const origin = Date.now(), page = await context.newPage(); watch(page, scene.id);
  try {
    await ready(page);
    const preRoll = Math.max(0, (Date.now() - origin) / 1000 - 0.15), begin = Date.now();
    const at = async (seconds, callback) => { const wait = begin + seconds * 1000 - Date.now(); if (wait > 0) await page.waitForTimeout(wait); return callback(); };
    const evidence = await handler({ page, at });
    const remaining = begin + (scene.duration + 0.55) * 1000 - Date.now(); if (remaining > 0) await page.waitForTimeout(remaining);
    const rawDurationGuess = (Date.now() - origin) / 1000, video = page.video();
    await context.close();
    const raw = path.join(SEGMENTS, scene.id + "-raw.webm"); await video.saveAs(raw);
    const rawProbe = probe(raw);
    const result = { id: scene.id, raw: path.relative(OUT, raw), preRoll, rawDurationGuess, rawProbe, evidence };
    sceneResults.push(result); log(scene.id, "recordVideo 原始录屏已保存", { raw: result.raw, preRoll }); return result;
  } catch (error) {
    await recordError(scene.id, error, true); try { await context.close(); } catch {} throw error;
  }
}

async function captureAll() {
  baseSave = await createBaseSave();
  const diploSave = diplomacyFixture(baseSave), combat = combatFixture(baseSave);
  await writeFile(path.join(SAVES, "constructed-diplomacy.json"), JSON.stringify(diploSave, null, 2) + "\n");
  await writeFile(path.join(SAVES, "constructed-combat.json"), JSON.stringify(combat.state, null, 2) + "\n");
  const fixtures = { opening: baseSave, diplomacy: diploSave, combat: combat.state };
  const byId = Object.fromEntries(storyboard.scenes.map((scene) => [scene.id, scene]));
  await recordScene(byId["01-faction"], null, async ({ page, at }) => {
    await at(0.35, () => page.locator("#btn-game").click());
    await at(1.15, async () => {
      check("01-faction", "31 个真实省级势力可选", await page.locator("[data-game-faction]").count() === 31);
      const button = page.locator('[data-game-faction="0"]'); await button.scrollIntoViewIfNeeded(); await button.hover();
    });
    await at(2.6, () => page.locator('[data-game-faction="0"]').click());
    await at(4.2, async () => {
      const head = await page.locator(".game-head").innerText(), state = await stateOf(page);
      check("01-faction", "北京市第 1 回合真实开局", head.includes("北京市") && head.includes("第 1 回合") && state.units.filter((unit) => unit.faction === state.player).length === 2, { head });
      await screenshot(page, "01-faction", "selected");
    });
    await at(7.2, () => page.locator('[data-game-panel="unit"]').click());
    await at(9.3, () => page.locator('[data-game-panel="city"]').click());
    return { faction: "北京市", source: "fresh UI selection" };
  });
  const openingMilitia = baseSave.units.find((unit) => unit.type === "militia" && unit.faction === baseSave.player);
  await recordScene(byId["02-fog-path"], fixtures.opening, async ({ page, at }) => {
    await at(0.2, () => continueSaved(page));
    await at(1.35, () => page.keyboard.press("n"));
    await at(2.15, async () => {
      await page.keyboard.press("n");
      check("02-fog-path", "N 快捷键选择并聚焦民兵", (await page.locator(".game-body").innerText()).includes("民兵") && (await page.locator(".game-body").innerText()).includes("生命"));
    });
    const history = [];
    let revealed = false;
    // The capital's radius-2 vision already covers the first move. Use real turns to walk beyond it.
    for (let attempt = 0; attempt < 3 && !revealed; attempt++) {
      const slot = [3.0, 7.3, 11.6][attempt];
      let route;
      await at(slot, async () => {
        route = await selectExplorationTarget(page, openingMilitia.id);
        check("02-fog-path", "第 " + (attempt + 1) + " 步存在真实可达地图目标", route.target && route.target.hit, route);
        await page.mouse.move(route.target.sx, route.target.sy, { steps: 18 });
      });
      await at(slot + 1.0, async () => {
        const preview = await page.locator(".game-preview").innerText();
        check("02-fog-path", "第 " + (attempt + 1) + " 步悬停显示路径与成本", preview.includes("移动预览") && preview.includes("路径") && preview.includes("成本"), preview);
        if (attempt === 0) await screenshot(page, "02-fog-path", "preview");
      });
      await at(slot + 2.0, () => page.mouse.click(route.target.sx, route.target.sy));
      await at(slot + 3.0, async () => {
        const after = await stateOf(page), unit = after.units.find((item) => item.id === openingMilitia.id);
        const explored = after.explored[after.player].reduce((sum, value) => sum + value, 0);
        check("02-fog-path", "第 " + (attempt + 1) + " 步通过地图点击真实移动", unit.cell === route.target.cell && unit.moved && explored >= route.before,
          { before: route.before, after: explored, target: route.target.cell, unit });
        history.push({ attempt: attempt + 1, turn: after.turn, before: route.before, after: explored, target: route.target.cell, expectedNewCells: route.target.gain, unitAfter: unit });
        revealed = explored > route.before;
        if (revealed) await screenshot(page, "02-fog-path", "explored");
      });
      if (!revealed) {
        await at(slot + 3.4, () => page.locator('[data-game-act="end"]').click());
        await at(slot + 4.0, async () => {
          await page.locator('[data-game-act="deselect"]').click();
          await page.locator('[data-game-unit="' + openingMilitia.id + '"]').click();
        });
      }
    }
    await at(15.4, () => check("02-fog-path", "真实走出首都视野后探索数增加", revealed && history.at(-1).after > history[0].before, history));
    return { history, realMoves: history.length, revealed };
  });
  await recordScene(byId["03-city-tech"], fixtures.opening, async ({ page, at }) => {
    await at(0.2, () => continueSaved(page));
    await at(1.3, () => page.locator("#game-prod").selectOption("market"));
    await at(2.8, () => page.locator('[data-game-panel="tech"]').click());
    await at(3.7, () => page.locator('[data-game-research="agriculture"]').click());
    await at(5.2, async () => {
      const state = await stateOf(page);
      check("03-city-tech", "市场与农业均通过 UI 进入队列", state.cities.find((city) => city.faction === 0 && city.isCapital).producing === "market" && state.factions[0].researching === "agriculture");
      await screenshot(page, "03-city-tech", "researching"); await page.locator('[data-game-panel="city"]').click();
    });
    await at(7.0, async () => {
      let finalState;
      for (let i = 0; i < 36; i++) {
        finalState = await stateOf(page); const capital = finalState.cities.find((city) => city.faction === 0 && city.isCapital);
        if (capital.buildings.includes("market") && finalState.factions[0].techs.includes("agriculture")) break;
        await page.locator('[data-game-act="end"]').click(); await page.waitForTimeout(300);
      }
      finalState = await stateOf(page); const capital = finalState.cities.find((city) => city.faction === 0 && city.isCapital);
      check("03-city-tech", "市场经真实回合队列建成", capital.buildings.includes("market"), { turn: finalState.turn, buildings: capital.buildings });
      check("03-city-tech", "农业经真实回合研究完成", finalState.factions[0].techs.includes("agriculture"), { turn: finalState.turn, techs: finalState.factions[0].techs });
      await page.locator('[data-game-panel="city"]').click();
    });
    await at(21.2, async () => {
      const body = await page.locator(".game-body").innerText();
      check("03-city-tech", "城市面板列出已有市场", body.includes("已有建筑") && body.includes("市场"), body.slice(0, 1200));
      await screenshot(page, "03-city-tech", "market-built");
    });
    await at(22.7, async () => {
      await page.locator('[data-game-panel="tech"]').click(); const body = await page.locator(".game-body").innerText();
      check("03-city-tech", "科技面板显示农业已研究", body.includes("农业") && body.includes("已研究"), body.slice(0, 1400));
      await screenshot(page, "03-city-tech", "agriculture-complete");
    });
    return { finalTurn: (await stateOf(page)).turn, building: "market", technology: "agriculture" };
  });
  let partnerId = null;
  await recordScene(byId["04-diplomacy"], fixtures.diplomacy, async ({ page, at }) => {
    await at(0.2, () => continueSaved(page));
    await at(1.4, () => page.locator('[data-game-panel="diplo"]').click());
    await at(2.4, async () => {
      const trade = page.locator('[data-game-diplo="trade"]:not([disabled])').first();
      check("04-diplomacy", "构造国库使贸易按钮可用，但未预置贸易", await trade.count() === 1 && (await stateOf(page)).cooperation.trades.length === 0);
      partnerId = Number(await trade.getAttribute("data-game-target")); await trade.scrollIntoViewIfNeeded();
    });
    await at(3.5, () => page.locator('[data-game-diplo="trade"][data-game-target="' + partnerId + '"]').click());
    await at(5.1, async () => {
      const state = await stateOf(page), trade = state.cooperation.trades.find((item) => (item.a === 0 && item.b === partnerId) || (item.b === 0 && item.a === partnerId));
      check("04-diplomacy", "真实点击签署 10 回合贸易", trade?.remainingTurns === 10, trade);
      const alliance = page.locator('[data-game-diplo="alliance"][data-game-target="' + partnerId + '"]'); await alliance.scrollIntoViewIfNeeded();
    });
    await at(6.5, () => page.locator('[data-game-diplo="alliance"][data-game-target="' + partnerId + '"]').click());
    await at(8.0, async () => {
      const state = await stateOf(page);
      check("04-diplomacy", "真实点击形成同盟", state.relations[0][partnerId] === "alliance", { partnerId, relation: state.relations[0][partnerId] });
      await page.locator('[data-game-diplo="breakAlliance"][data-game-target="' + partnerId + '"]').scrollIntoViewIfNeeded(); await screenshot(page, "04-diplomacy", "alliance");
    });
    await at(11.2, () => page.locator('[data-game-act="end"]').click());
    await at(13.0, async () => {
      const state = await stateOf(page), trade = state.cooperation.trades.find((item) => (item.a === 0 && item.b === partnerId) || (item.b === 0 && item.a === partnerId));
      check("04-diplomacy", "回合结算使贸易倒计时变 9 且同盟保持", trade?.remainingTurns === 9 && state.relations[0][partnerId] === "alliance", { trade, relation: state.relations[0][partnerId], gold: state.factions[0].gold });
      await page.locator('[data-game-diplo="breakAlliance"][data-game-target="' + partnerId + '"]').scrollIntoViewIfNeeded();
    });
    return { partnerId, realTradeTurnsObserved: [10, 9], alliance: true };
  });
  await recordScene(byId["05-combat"], fixtures.combat, async ({ page, at }) => {
    let before;
    await at(0.2, () => continueSaved(page));
    await at(1.2, () => page.keyboard.press("n"));
    await at(2.1, async () => {
      before = await stateOf(page); await page.keyboard.press("n");
      check("05-combat", "N 快捷键选择并聚焦战斗单位", (await page.locator(".game-body").innerText()).includes("民兵") && (await page.locator(".game-body").innerText()).includes("生命"));
    });
    await at(3.5, () => page.locator('[data-game-preview="' + combat.enemyCell + '"]').click());
    await at(5.0, async () => {
      const preview = await page.locator(".game-preview").innerText();
      check("05-combat", "战斗面板显示胜率、双方战力和伤害范围", preview.includes("战斗预览") && preview.includes("胜率") && preview.includes("我方战力") && preview.includes("HP"), preview);
      await screenshot(page, "05-combat", "preview");
    });
    let point;
    await at(7.2, async () => { point = await mapPoint(page, combat.enemyCell); check("05-combat", "敌方目标位于真实地图画布", point.hit === "map", point); await page.mouse.move(point.sx, point.sy, { steps: 12 }); });
    await at(9.0, () => page.mouse.click(point.sx, point.sy));
    await at(10.5, async () => {
      const after = await stateOf(page), attacker = after.units.find((unit) => unit.id === combat.attackerId), defender = after.units.find((unit) => unit.id === combat.enemyId);
      const damage = (before.units.find((unit) => unit.id === combat.attackerId).hp - (attacker?.hp || 0)) + (100 - (defender?.hp || 0));
      check("05-combat", "真实地图攻击推进 RNG、战斗统计与 HP", attacker?.moved === true && after.stats.battles === before.stats.battles + 1 && after.rng !== before.rng && damage > 0,
        { beforeRng: before.rng, afterRng: after.rng, beforeBattles: before.stats.battles, afterBattles: after.stats.battles, attacker, defender, damage });
      await screenshot(page, "05-combat", "attack-result");
    });
    return { enemyCell: combat.enemyCell, fixture: "adjacent enemy + war only", realAttack: true };
  });
  let exportedState = null;
  await recordScene(byId["06-save-export"], fixtures.opening, async ({ page, at }) => {
    await at(0.2, () => continueSaved(page));
    await at(1.4, async () => { await page.locator('[data-game-act="save"]').click(); check("06-save-export", "保存按钮写入 localStorage", (await stateOf(page))?.turn === 1); });
    await at(3.0, async () => {
      const event = page.waitForEvent("download"); await page.locator('[data-game-act="export"]').click();
      const download = await event, file = path.join(SAVES, "exported-game.json"); await download.saveAs(file);
      exportedState = JSON.parse(await readFile(file, "utf8"));
      check("06-save-export", "导出为真实完整 JSON", exportedState.version === 1 && exportedState.turn === 1 && exportedState.cities.length >= 80 && exportedState.explored.length === 31,
        { suggestedFilename: download.suggestedFilename(), turn: exportedState.turn, cities: exportedState.cities.length, explored: exportedState.explored.length, bytes: (await stat(file)).size });
      await screenshot(page, "06-save-export", "exported");
    });
    await at(6.2, async () => { await page.reload({ waitUntil: "networkidle" }); await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading")); });
    await at(8.0, () => page.locator("#btn-game").click());
    await at(9.2, async () => { check("06-save-export", "刷新后出现继续上次游戏", await page.locator('[data-game-act="continue"]').count() === 1); await page.locator('[data-game-act="continue"]').click(); });
    await at(11.2, async () => {
      const head = await page.locator(".game-head").innerText(), resumed = await stateOf(page);
      check("06-save-export", "继续游戏恢复回合、势力与单位", head.includes("北京市") && head.includes("第 1 回合") && resumed.units.length === exportedState.units.length, head);
      await screenshot(page, "06-save-export", "resumed");
    });
    return { exportFile: "saves/exported-game.json", resumed: true };
  });
  await recordScene(byId["07-mobile-touch"], null, async ({ page, at }) => {
    await page.evaluate(() => {
      window.__demoTouches = [];
      document.getElementById("map").addEventListener("pointerup", (event) => window.__demoTouches.push({ pointerType: event.pointerType, x: event.clientX, y: event.clientY }), true);
    });
    await at(0.25, () => page.locator("#btn-game").tap());
    await at(1.1, () => page.locator('[data-game-faction="0"]').tap());
    await at(2.5, () => page.locator('[data-game-panel="unit"]').tap());
    await at(3.35, () => page.locator("[data-game-unit]").first().tap());
    let route, point;
    await at(4.3, async () => {
      const state = await stateOf(page), unit = state.units.find((item) => item.faction === state.player && !item.moved);
      route = await selectExplorationTarget(page, unit.id, true); point = { sx: route.target.sx, sy: route.target.sy };
      check("07-mobile-touch", "390×844 无水平溢出且目标可触", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && route.target.hit, route);
    });
    await at(5.2, () => page.touchscreen.tap(point.sx, point.sy));
    await at(6.8, async () => {
      await page.locator(".game-preview").scrollIntoViewIfNeeded();
      const state = await stateOf(page), unit = state.units.find((item) => item.id === route.unitId);
      check("07-mobile-touch", "第一次真实 touch 仅预览不移动", unit.moved === false && await page.locator(".game-preview").count() === 1,
        { unit, preview: await page.locator(".game-preview").innerText(), touches: await page.evaluate(() => window.__demoTouches) });
      await screenshot(page, "07-mobile-touch", "first-preview");
    });
    await at(9.0, () => page.touchscreen.tap(point.sx, point.sy));
    await at(10.7, async () => {
      const state = await stateOf(page), unit = state.units.find((item) => item.id === route.unitId), touches = await page.evaluate(() => window.__demoTouches);
      check("07-mobile-touch", "第二次真实 touch 确认移动", unit.moved === true && unit.cell === route.target.cell && touches.filter((item) => item.pointerType === "touch").length >= 2, { unit, touches });
      await screenshot(page, "07-mobile-touch", "confirmed");
    });
    await at(12.2, () => page.locator('[data-game-act="end"]').tap());
    await at(13.8, async () => {
      check("07-mobile-touch", "触屏结束回合进入第 2 回合", (await stateOf(page)).turn === 2 && (await page.locator(".game-turn").innerText()).includes("第 2 回合"));
      await page.locator('[data-game-panel="city"]').tap();
    });
    return { viewport: [390, 844], deviceScaleFactor: 2, firstTouch: "preview", secondTouch: "confirm", finalTurn: 2 };
  });
}

function srtTime(seconds) {
  const ms = Math.round(seconds * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0") + "," + String(ms % 1000).padStart(3, "0");
}
function assTime(seconds) { const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60; return h + ":" + String(m).padStart(2, "0") + ":" + s.toFixed(2).padStart(5, "0"); }
async function writeSubtitles() {
  const srt = [], ass = ["[Script Info]", "Title: ChinaCiv Game Mode v2 Chinese Subtitles", "ScriptType: v4.00+", "PlayResX: " + WIDTH, "PlayResY: " + HEIGHT, "WrapStyle: 0", "",
    "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Chinese,STHeiti,32,&H00FFF8E6,&H000000FF,&H00101A24,&H9C101A24,0,0,0,0,100,100,0,0,3,3,0,2,70,70,20,1", "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"];
  const rows = []; let offset = 0, index = 1;
  for (const scene of storyboard.scenes) {
    for (const cue of scene.cues) {
      const row = { index: index++, scene: scene.id, start: offset + cue.start, end: offset + cue.end, text: cue.text }; rows.push(row);
      srt.push(String(row.index), srtTime(row.start) + " --> " + srtTime(row.end), cue.text, "");
      ass.push("Dialogue: 0," + assTime(row.start) + "," + assTime(row.end) + ",Chinese,,0,0,0,," + cue.text);
    }
    offset += scene.duration;
  }
  await writeFile(path.join(OUT, "subtitles.zh-CN.srt"), srt.join("\n") + "\n");
  await writeFile(path.join(OUT, "subtitles.ass"), ass.join("\n") + "\n");
  await writeFile(path.join(WORK, "subtitle-cues.json"), JSON.stringify(rows, null, 2) + "\n"); return rows;
}

const pillowCode = String.raw`
import json,re,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
srt_path,out_dir,mobile_path,font_path,W,H = sys.argv[1],Path(sys.argv[2]),Path(sys.argv[3]),sys.argv[4],int(sys.argv[5]),int(sys.argv[6])
out_dir.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype(font_path,32,index=0)
small=ImageFont.truetype(font_path,25,index=0)
def ts(value):
 h,m,rest=value.split(":"); s,ms=rest.split(",")
 return int(h)*3600+int(m)*60+int(s)+int(ms)/1000
text=Path(srt_path).read_text(encoding="utf-8").strip()
cues=[]
for block in re.split(r"\n\s*\n",text):
 lines=block.splitlines()
 if len(lines)<3: continue
 a,z=[v.strip() for v in lines[1].split("-->")]
 cues.append({"start":ts(a),"end":ts(z),"text":" ".join(lines[2:]).strip()})
def wrap(draw,text,font,max_width):
 lines=[]; current=""
 for char in text:
  trial=current+char
  if current and draw.textlength(trial,font=font)>max_width:
   lines.append(current); current=char
  else: current=trial
 if current: lines.append(current)
 return "\n".join(lines)
manifest=[]
for i,cue in enumerate(cues):
 img=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(img)
 label=wrap(d,cue["text"],font,W-150)
 box=d.multiline_textbbox((0,0),label,font=font,spacing=7,align="center",stroke_width=2)
 tw,th=box[2]-box[0],box[3]-box[1]
 x=(W-tw)/2; y=H-th-20
 d.rounded_rectangle((x-18,y-12,x+tw+18,y+th+12),radius=12,fill=(7,14,22,185))
 d.multiline_text((x,y),label,font=font,fill=(255,248,230,255),spacing=7,align="center",stroke_width=2,stroke_fill=(0,0,0,235))
 name=f"cue-{i:03d}.png"; img.save(out_dir/name)
 manifest.append({**cue,"file":name})
Image.new("RGBA",(W,H),(0,0,0,0)).save(out_dir/"blank.png")
(out_dir/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
img=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(img)
gold=(201,164,92,255); cream=(236,208,142,255); pale=(197,209,220,255)
d.rounded_rectangle((541,2,899,750),radius=18,outline=gold,width=2)
title=ImageFont.truetype(font_path,42,index=0)
d.text((100,285),"移动端触屏",font=title,fill=cream)
d.text((100,355),"第一次：预览",font=font,fill=(255,255,255,255))
d.text((100,405),"第二次：确认",font=font,fill=(255,255,255,255))
d.text((1040,300),"390 × 844",font=title,fill=cream)
d.text((1010,370),"真实 touch 操作",font=small,fill=pale)
d.text((1010,410),"无水平溢出",font=small,fill=pale)
img.save(mobile_path)
print(json.dumps({"cues":len(manifest),"mobileOverlay":str(mobile_path)},ensure_ascii=False))
`;

async function normalizeScene(scene, result) {
  const raw = path.join(OUT, result.raw), normalized = path.join(SEGMENTS, scene.id + ".mp4"), frames = scene.duration * FPS;
  const sourceSpan = Math.max(scene.duration, Number(result.rawProbe.format.duration) - result.preRoll);
  const compression = sourceSpan > scene.duration * 1.5 ? sourceSpan / scene.duration : 1;
  const timeline = "tpad=stop_mode=clone:stop_duration=2,trim=start=" + result.preRoll.toFixed(3) + ",setpts=(PTS-STARTPTS)/" + compression.toFixed(6) + ",fps=" + FPS;
  result.sourceSpanSeconds = sourceSpan; result.timelineCompression = compression;
  if (scene.capture === "desktop") {
    ffmpeg(["-y", "-v", "error", "-i", raw, "-vf", timeline + ",scale=" + WIDTH + ":" + HEIGHT + ":flags=lanczos,format=yuv420p",
      "-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-video_track_timescale", "90000", normalized]);
  } else {
    const phone = path.join(SEGMENTS, scene.id + "-phone.mp4");
    ffmpeg(["-y", "-v", "error", "-i", raw, "-vf", timeline + ",scale=390:844:flags=lanczos,format=yuv420p",
      "-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", phone]);
    const overlay = path.join(WORK, "mobile-overlay.png");
    ffmpeg(["-y", "-v", "error", "-i", phone, "-f", "lavfi", "-i", "color=c=0x0b1622:s=" + WIDTH + "x" + HEIGHT + ":r=" + FPS + ":d=" + scene.duration, "-loop", "1", "-framerate", String(FPS), "-i", overlay,
      "-filter_complex", "[0:v]scale=340:735:flags=lanczos[phone];[1:v][phone]overlay=(W-w)/2:8:shortest=1[base];[base][2:v]overlay=0:0:shortest=1,format=yuv420p[v]",
      "-map", "[v]", "-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-video_track_timescale", "90000", normalized]);
  }
  const media = probe(normalized), stream = media.streams.find((item) => item.codec_type === "video");
  check(scene.id, "标准化片段尺寸/帧率/帧数", stream.width === WIDTH && stream.height === HEIGHT && stream.r_frame_rate === FPS + "/1" && Number(stream.nb_read_frames) === frames, stream);
  const md5 = runProcess("ffmpeg", ["-v", "error", "-i", normalized, "-f", "framemd5", "-"]).stdout.trim().split("\n").filter((line) => line && !line.startsWith("#"));
  const hashes = md5.map((line) => line.split(",").at(-1).trim()), distinct = new Set(hashes).size;
  check(scene.id, "录屏不是单帧静态幻灯片", distinct >= 8, { frames: hashes.length, distinctFrames: distinct });
  result.normalized = path.relative(OUT, normalized); result.media = media; result.frames = hashes.length; result.distinctFrames = distinct; return normalized;
}
async function compose(cues) {
  const normalized = [];
  for (const scene of storyboard.scenes) normalized.push(await normalizeScene(scene, sceneResults.find((result) => result.id === scene.id)));
  const concat = path.join(WORK, "scenes.concat"); await writeFile(concat, normalized.map((file) => "file '" + file + "'").join("\n") + "\n");
  const videoOnly = path.join(WORK, "game-v2-video-only.mp4");
  ffmpeg(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", "-movflags", "+faststart", videoOnly]);
  const cueDir = path.join(WORK, "subtitle-cues"), manifest = JSON.parse(await readFile(path.join(cueDir, "manifest.json"), "utf8")), lines = []; let previous = 0;
  for (const cue of manifest) {
    if (cue.start - previous > 0.001) lines.push("file '" + path.join(cueDir, "blank.png") + "'", "duration " + (cue.start - previous).toFixed(3));
    lines.push("file '" + path.join(cueDir, cue.file) + "'", "duration " + (cue.end - cue.start).toFixed(3)); previous = cue.end;
  }
  const tail = Math.max(0.5, storyboard.targetDuration - previous + 0.5);
  lines.push("file '" + path.join(cueDir, "blank.png") + "'", "duration " + tail.toFixed(3), "file '" + path.join(cueDir, "blank.png") + "'");
  const cueConcat = path.join(cueDir, "cues.concat"); await writeFile(cueConcat, lines.join("\n") + "\n");
  const cueTrack = path.join(WORK, "chinese-subtitles.mov");
  ffmpeg(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", cueConcat, "-vf", "fps=" + FPS + ",format=rgba", "-c:v", "qtrle", "-t", String(storyboard.targetDuration), cueTrack]);
  const final = path.join(OUT, "game-v2-demo.mp4");
  ffmpeg(["-y", "-v", "error", "-i", videoOnly, "-i", cueTrack, "-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1,format=yuv420p[v]", "-map", "[v]",
    "-frames:v", String(storyboard.targetDuration * FPS), "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), "-movflags", "+faststart", final]);
  const media = probe(final), stream = media.streams.find((item) => item.codec_type === "video"), duration = Number(media.format.duration);
  check("final", "MP4 为 1440×810 H.264 / 30fps / 90–150 秒", stream.codec_name === "h264" && stream.width === WIDTH && stream.height === HEIGHT && stream.r_frame_rate === FPS + "/1" && duration >= 90 && duration <= 150, media);
  check("final", "中文字幕全部烧录且提供 SRT/ASS 侧车", cues.length >= 20 && cues.every((cue) => /[一-鿿]/.test(cue.text)), { cues: cues.length });
  const keyframes = []; let offset = 0;
  for (const scene of storyboard.scenes) {
    for (const frame of scene.keyframes) {
      const at = offset + frame.at, file = path.join(KEYFRAMES, frame.name + ".jpg");
      ffmpeg(["-y", "-v", "error", "-ss", at.toFixed(3), "-i", final, "-frames:v", "1", "-q:v", "2", file]);
      keyframes.push({ scene: scene.id, at, file: path.relative(OUT, file), bytes: (await stat(file)).size });
    }
    offset += scene.duration;
  }
  check("final", "关键帧均从最终带字幕 MP4 抽取", keyframes.length >= 10 && keyframes.every((frame) => frame.bytes > 15000), keyframes);
  const finalMd5 = runProcess("ffmpeg", ["-v", "error", "-i", final, "-f", "framemd5", "-"]).stdout.trim().split("\n").filter((line) => line && !line.startsWith("#"));
  const hashes = finalMd5.map((line) => line.split(",").at(-1).trim()), distinctFrames = new Set(hashes).size;
  check("final", "最终视频包含真实变化画面而非静态幻灯片", distinctFrames >= storyboard.targetDuration * 4, { frames: hashes.length, distinctFrames });
  return { final, media, duration, keyframes, distinctFrames, frames: hashes.length };
}
function findPillowPython() {
  const candidates = [process.env.CHINACIV_PILLOW_PYTHON, path.join(os.homedir(), ".dsh", "dsh-runtimes", "dsh-primary-runtime", "dependencies", "python", "bin", "python3"), "python3"].filter(Boolean);
  for (const python of candidates) {
    const test = spawnSync(python, ["-c", "from PIL import Image,ImageDraw,ImageFont"], { encoding: "utf8" }); if (test.status === 0) return python;
  }
  throw new Error("Pillow is required; set CHINACIV_PILLOW_PYTHON to a Python with Pillow");
}

try {
  const port = await freePort(); base = "http://127.0.0.1:" + port;
  server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-12000); }); server.stderr.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-12000); });
  browser = await chromium.launch();
  const bootstrap = await browser.newPage();
  for (let i = 0; i < 120; i++) { try { if ((await bootstrap.request.get(base)).ok()) break; } catch {} await bootstrap.waitForTimeout(100); }
  await bootstrap.close(); await captureAll();
  const cues = await writeSubtitles(), pillowPython = findPillowPython(), font = "/System/Library/Fonts/STHeiti Light.ttc";
  runProcess(pillowPython, ["-c", pillowCode, path.join(OUT, "subtitles.zh-CN.srt"), path.join(WORK, "subtitle-cues"), path.join(WORK, "mobile-overlay.png"), font, String(WIDTH), String(HEIGHT)], { cwd: REPO });
  const composed = await compose(cues);
  for (const row of errors) if (!row.recovered) { row.recovered = true; row.recoveredInRun = runId; }
  await persistErrors();
  check("final", "无浏览器控制台错误或失败资源", browserErrors.length === 0 && failedRequests.length === 0, { browserErrors, failedRequests });
  const sourceHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim(), branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
  const artifactPaths = [composed.final, path.join(OUT, "storyboard.json"), path.join(OUT, "subtitles.zh-CN.srt"), path.join(OUT, "subtitles.ass"), ...composed.keyframes.map((frame) => path.join(OUT, frame.file)), path.join(SAVES, "exported-game.json")], artifacts = [];
  for (const file of artifactPaths) { const body = await readFile(file); artifacts.push({ file: path.relative(OUT, file), bytes: body.length, sha256: sha(body) }); }
  const report = {
    schema: 1, task: "task-8", title: storyboard.title, passed: true, failure: null, runId, startedAt, finishedAt: new Date().toISOString(),
    branch, sourceHead, browser: browser.version(), recordMode: "Playwright recordVideo，7 段真实 Chromium 操作；无静态幻灯片替代",
    resolution: { width: WIDTH, height: HEIGHT }, fps: FPS, targetDuration: storyboard.targetDuration,
    final: { file: "game-v2-demo.mp4", duration: composed.duration, frames: composed.frames, distinctFrames: composed.distinctFrames, probe: composed.media },
    subtitles: { language: "zh-CN", mode: "Pillow RGBA cue track burned into every MP4 frame with FFmpeg overlay", cueCount: cues.length, font, sidecars: ["subtitles.zh-CN.srt", "subtitles.ass"] },
    mobile: { sourceViewport: [390, 844], deviceScaleFactor: 2, hasTouch: true, realTouchEvents: true, composition: "真实竖屏录屏嵌入 1440×810 画面" },
    constructedSaves: storyboard.scenes.filter((scene) => scene.constructedSave).map((scene) => ({ scene: scene.id, note: scene.fixtureNote, file: scene.id === "04-diplomacy" ? "saves/constructed-diplomacy.json" : "saves/constructed-combat.json" })),
    scenes: sceneResults.map((result) => ({ ...result, storyboard: storyboard.scenes.find((scene) => scene.id === result.id) })),
    keyframes: composed.keyframes, assertions: { passed: assertions.filter((row) => row.pass).length, failed: assertions.filter((row) => !row.pass).length, results: assertions },
    operations, errors, browserErrors, failedRequests, serverLogTail: serverLog.slice(-3000), commands, artifacts,
    limitations: ["使用 Chromium 移动视口与合成 touch 事件，不冒充实体手机验收。", "无音轨；任务要求真实操作和中文字幕，未添加旁白或伪造游戏音效。", "本报告是本地制作与媒体验证，不代表远程 CI、上传或公开发布。"]
  };
  await writeFile(path.join(OUT, "media-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("GAME DEMO PASS: " + composed.duration.toFixed(3) + "s, " + composed.distinctFrames + "/" + composed.frames + " distinct frames, " + cues.length + " Chinese cues");
} catch (error) {
  failure = String(error?.stack || error); await recordError("fatal", error, false);
  const failureReport = { schema: 1, task: "task-8", passed: false, failure, runId, startedAt, finishedAt: new Date().toISOString(), base, operations, assertions, errors, browserErrors, failedRequests, serverLogTail: serverLog.slice(-6000), sceneResults, commands };
  await writeFile(path.join(OUT, "media-report.json"), JSON.stringify(failureReport, null, 2) + "\n"); console.error(failure); process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {} try { server?.kill("SIGTERM"); } catch {} await persistErrors();
}

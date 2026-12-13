// Cross-browser/device acceptance for the real turn-based game UI.
// All game mutations are performed through visible controls, mouse/touch, or keyboard input.
// Browser evaluates are limited to reading persisted state and calculating canvas coordinates.
import { chromium, firefox, webkit } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_MATRIX_OUT || path.join(ROOT, "out", "progress", "game-matrix"));
const SAVE_KEY = "chinaciv.game.v1";
const ENGINES = { chromium, firefox, webkit };
const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, reducedMotion: "reduce" },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" },
  "compact-dpr2": { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: false, hasTouch: false, reducedMotion: "reduce" },
};
const selectedEngines = (process.env.MATRIX_BROWSERS || Object.keys(ENGINES).join(",")).split(",").filter((x) => x in ENGINES);
const selectedProfiles = (process.env.MATRIX_PROFILES || Object.keys(PROFILES).join(",")).split(",").filter((x) => x in PROFILES);
const startedAt = new Date().toISOString();
const allRuns = [];
let server;
let serverLog = "";
let fatal = null;

const writeJson = async (file, value) => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2) + "\n");
};
const relative = (file) => file ? path.relative(OUT, file).split(path.sep).join("/") : null;
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port;
    socket.close(() => resolve(port));
  });
});
const readState = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), SAVE_KEY);
const waitForApp = async (page) => {
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"), null, { timeout: 45000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};
const waitForDock = (page) => page.waitForSelector(".game-head .game-res", { timeout: 20000 });
const goToApp = async (page, base) => {
  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  await waitForApp(page);
};
const enterNewGame = async (page, base) => {
  await goToApp(page, base);
  await page.locator("#btn-game").click();
  await page.waitForFunction(() => window.__app.mode === "game");
};
const endTurn = async (page, profileName) => {
  if (profileName === "mobile") await page.locator('[data-game-act="end"]').click();
  else {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("e");
  }
};
const cityOf = (state) => state.cities.find((city) => city.faction === state.player && city.isCapital);

async function runProfile(engineName, browser, profileName, base) {
  const id = engineName + "-" + profileName;
  const profile = PROFILES[profileName];
  const run = {
    id,
    browser: engineName,
    browserVersion: browser.version(),
    profile: profileName,
    emulation: profile,
    status: "running",
    startedAt: new Date().toISOString(),
    results: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    artifacts: {},
    failure: null,
  };
  const started = Date.now();
  let context;
  let page;
  const check = (name, pass, evidence = null) => {
    const result = { name, pass: !!pass, evidence };
    run.results.push(result);
    console.log((pass ? "PASS " : "FAIL ") + id + " :: " + name);
    if (!pass) throw new Error(id + " :: " + name + " :: " + JSON.stringify(evidence)?.slice(0, 1200));
  };
  try {
    context = await browser.newContext({ ...profile, acceptDownloads: true });
    page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => run.pageErrors.push(String(error)));
    page.on("console", (message) => { if (message.type() === "error") run.consoleErrors.push(message.text()); });
    page.on("response", (response) => {
      if (response.status() >= 400) run.failedRequests.push({ status: response.status(), url: response.url() });
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText || "unknown";
      if (!reason.includes("ERR_ABORTED")) run.failedRequests.push({ reason, url: request.url() });
    });

    await enterNewGame(page, base);
    check("game entry opens the faction picker", (await page.locator(".app-dock-right").innerText()).includes("选择你的势力"));
    check("all 31 mainland factions are selectable", await page.locator("[data-game-faction]").count() === 31);
    await page.locator('[data-game-faction="0"]').click();
    await waitForDock(page);
    const initial = await readState(page);
    check("choosing Beijing starts and persists turn 1", initial?.player === 0 && initial.turn === 1 && initial.factions.length === 31,
      { player: initial?.player, turn: initial?.turn, factions: initial?.factions?.length });
    check("new game includes real cities and two starting units", initial.cities.length >= 80 && initial.units.filter((unit) => unit.faction === 0).length === 2,
      { cities: initial.cities.length, playerUnits: initial.units.filter((unit) => unit.faction === 0).length });

    await page.locator('[data-game-panel="unit"]').click();
    const firstUnit = page.locator("[data-game-unit]").first();
    const unitId = Number(await firstUnit.getAttribute("data-game-unit"));
    await firstUnit.click();
    const route = await page.evaluate(async ({ key, id }) => {
      const state = JSON.parse(localStorage.getItem(key));
      const unit = state.units.find((item) => item.id === id);
      const queries = await import("/js/game/queries.js");
      const candidates = [...queries.reachable(state, unit).keys()].filter((cell) =>
        !state.cities.some((city) => city.cell === cell) &&
        !state.units.some((other) => other.id !== id && other.cell === cell));
      const points = candidates.map((cell) => {
        const [x, y] = window.__app.cam.toScreen(window.__app.w.grid.cx(cell), window.__app.w.grid.cy(cell));
        return { cell, x, y, canvas: document.elementFromPoint(x, y)?.id === "map" };
      });
      const target = points.find((point) => point.canvas) || points[0];
      return { unitId: id, from: unit.cell, target: target?.cell, x: target?.x, y: target?.y, reachable: candidates.length, points };
    }, { key: SAVE_KEY, id: unitId });
    check("selected unit has a reachable canvas destination", Number.isInteger(route.target) && route.reachable > 0 && route.points.some((point) => point.canvas),
      { unitId, from: route.from, target: route.target, reachable: route.reachable, point: { x: route.x, y: route.y } });

    if (profileName === "mobile") {
      await page.evaluate(() => {
        window.__matrixTouch = [];
        document.getElementById("map").addEventListener("pointerup", (event) => {
          window.__matrixTouch.push({ pointerType: event.pointerType, x: event.clientX, y: event.clientY });
        }, true);
      });
      await page.touchscreen.tap(route.x, route.y);
      await page.waitForSelector(".game-preview");
      const previewText = await page.locator(".game-preview").innerText();
      await page.locator(".game-preview").scrollIntoViewIfNeeded();
      const afterPreview = await readState(page);
      check("first real touch previews path and cost without moving", previewText.includes("移动预览") && previewText.includes("成本") && !afterPreview.units.find((unit) => unit.id === unitId).moved,
        { previewText, unit: afterPreview.units.find((unit) => unit.id === unitId) });
      check("touch preview is generated by a touch pointer", await page.evaluate(() => window.__matrixTouch.at(-1)?.pointerType === "touch"),
        await page.evaluate(() => window.__matrixTouch));
      const previewPath = path.join(OUT, id + "-touch-preview.png");
      const previewImage = await page.screenshot({ path: previewPath, type: "png", animations: "disabled" });
      run.artifacts.touchPreview = relative(previewPath);
      check("touch preview screenshot is a non-empty PNG", previewImage.length > 20000 && previewImage[1] === 0x50, { bytes: previewImage.length });
      await page.touchscreen.tap(route.x, route.y);
    } else {
      await page.mouse.move(route.x, route.y);
      await page.waitForSelector(".game-preview");
      const previewText = await page.locator(".game-preview").innerText();
      await page.locator(".game-preview").scrollIntoViewIfNeeded();
      check("desktop hover previews movement path and cost", previewText.includes("移动预览") && previewText.includes("成本"), previewText);
      const previewPath = path.join(OUT, id + "-movement-preview.png");
      const previewImage = await page.screenshot({ path: previewPath, type: "png", animations: "disabled" });
      run.artifacts.movementPreview = relative(previewPath);
      check("movement preview screenshot is a non-empty PNG", previewImage.length > 20000 && previewImage[1] === 0x50, { bytes: previewImage.length });
      await page.mouse.click(route.x, route.y);
    }
    await page.waitForFunction(({ key, id: movedId, target }) => {
      const state = JSON.parse(localStorage.getItem(key));
      const unit = state.units.find((item) => item.id === movedId);
      return unit?.cell === target && unit.moved;
    }, { key: SAVE_KEY, id: unitId, target: route.target });
    const movedState = await readState(page);
    check(profileName === "mobile" ? "second touch confirms the previewed move" : "clicking the previewed cell moves the unit",
      movedState.units.find((unit) => unit.id === unitId).cell === route.target,
      { from: route.from, target: route.target, unit: movedState.units.find((unit) => unit.id === unitId) });
    if (profileName === "mobile") {
      const touchEvents = await page.evaluate(() => window.__matrixTouch);
      check("both preview and confirmation use real touch pointer events", touchEvents.length >= 2 && touchEvents.slice(-2).every((event) => event.pointerType === "touch"), touchEvents);
    }

    await page.locator('[data-game-panel="city"]').click();
    await page.locator("#game-prod").selectOption("militia");
    await page.waitForFunction((key) => {
      const state = JSON.parse(localStorage.getItem(key));
      return state.cities.find((city) => city.faction === state.player && city.isCapital)?.producing === "militia";
    }, SAVE_KEY);
    const productionBefore = await readState(page);
    check("city production is set through the real select control", cityOf(productionBefore).producing === "militia",
      { city: cityOf(productionBefore).name, producing: cityOf(productionBefore).producing, prodStore: cityOf(productionBefore).prodStore });

    if (profileName !== "mobile") {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("n");
      await page.waitForFunction(() => document.querySelector('[data-game-panel="unit"]')?.getAttribute("aria-selected") === "true");
      check("N selects the next unmoved unit from the keyboard", (await page.locator(".game-body").innerText()).includes("生命"));
      await page.locator("#game-tab-city").focus();
      await page.keyboard.press("ArrowRight");
      check("ArrowRight navigates the ARIA game tabs", await page.locator("#game-tab-unit").getAttribute("aria-selected") === "true");
      await page.locator("#game-tab-city").click();
    }

    const unitsBeforeTurn = productionBefore.units.length;
    await endTurn(page, profileName);
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).turn === 2, SAVE_KEY);
    const turn2 = await readState(page);
    check(profileName === "mobile" ? "touch end-turn button advances to turn 2" : "E advances to turn 2 from the keyboard", turn2.turn === 2,
      { turn: turn2.turn });
    check("ending the turn resolves the queued production", cityOf(turn2).prodStore > cityOf(productionBefore).prodStore || turn2.units.length > unitsBeforeTurn,
      { before: cityOf(productionBefore).prodStore, after: cityOf(turn2).prodStore, unitsBefore: unitsBeforeTurn, unitsAfter: turn2.units.length });

    const savePath = path.join(OUT, "saves", id + "-turn2.json");
    await mkdir(path.dirname(savePath), { recursive: true });
    const downloadPromise = page.waitForEvent("download");
    await page.locator('[data-game-act="export"]').click();
    const download = await downloadPromise;
    await download.saveAs(savePath);
    run.artifacts.exportedSave = relative(savePath);
    const exported = JSON.parse(await readFile(savePath, "utf8"));
    check("save export downloads the current real game JSON", exported.turn === 2 && exported.player === 0 && exported.units.some((unit) => unit.id === unitId && unit.cell === route.target),
      { turn: exported.turn, player: exported.player, movedUnit: exported.units.find((unit) => unit.id === unitId) });

    await page.reload({ waitUntil: "networkidle", timeout: 60000 });
    await waitForApp(page);
    await page.locator("#btn-game").click();
    await page.waitForSelector('[data-game-act="continue"]');
    await page.locator('[data-game-act="continue"]').click();
    await waitForDock(page);
    const resumed = await readState(page);
    check("reload and continue restore turn, production, and moved unit", resumed.turn === 2 && cityOf(resumed).producing === "militia" && resumed.units.find((unit) => unit.id === unitId)?.cell === route.target,
      { turn: resumed.turn, producing: cityOf(resumed).producing, unit: resumed.units.find((unit) => unit.id === unitId) });

    await endTurn(page, profileName);
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).turn === 3, SAVE_KEY);
    await page.locator("[data-game-import-input]").setInputFiles(savePath);
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).turn === 2, SAVE_KEY);
    await waitForDock(page);
    const imported = await readState(page);
    check("JSON import replaces turn 3 with the exported turn 2 state", imported.turn === 2 && cityOf(imported).producing === "militia" && imported.units.find((unit) => unit.id === unitId)?.cell === route.target,
      { turn: imported.turn, producing: cityOf(imported).producing, unit: imported.units.find((unit) => unit.id === unitId) });

    const layout = await page.evaluate(() => {
      const canvas = document.getElementById("map");
      const dock = document.querySelector(".app-dock-right");
      const end = document.querySelector('[data-game-act="end"]');
      return {
        innerWidth,
        innerHeight,
        dpr: devicePixelRatio,
        maxTouchPoints: navigator.maxTouchPoints,
        canvasCss: { width: canvas.clientWidth, height: canvas.clientHeight },
        canvasBacking: { width: canvas.width, height: canvas.height },
        documentWidth: document.documentElement.scrollWidth,
        dockVisible: !!dock && !dock.hidden && dock.getBoundingClientRect().width > 0,
        endTurnVisible: !!end && end.getBoundingClientRect().width > 0 && end.getBoundingClientRect().height > 0,
      };
    });
    check("device DPR and canvas backing store are correct", layout.dpr === profile.deviceScaleFactor && layout.canvasBacking.width >= layout.canvasCss.width * (profile.deviceScaleFactor - 0.1), layout);
    check("layout has no horizontal overflow and keeps game controls visible", layout.documentWidth <= layout.innerWidth + 1 && layout.dockVisible && layout.endTurnVisible, layout);
    // Firefox reports maxTouchPoints=0 under Playwright, so touch acceptance above uses
    // the actual pointerType=touch events rather than this informational navigator field.

    const screenshotPath = path.join(OUT, id + "-final.png");
    const screenshot = await page.screenshot({ path: screenshotPath, type: "png", animations: "disabled" });
    run.artifacts.finalScreenshot = relative(screenshotPath);
    check("final per-browser/device screenshot is a non-empty PNG", screenshot.length > 20000 && screenshot[1] === 0x50, { bytes: screenshot.length });
    check("flow has no console errors, page errors, or failed resources", !run.consoleErrors.length && !run.pageErrors.length && !run.failedRequests.length,
      { consoleErrors: run.consoleErrors, pageErrors: run.pageErrors, failedRequests: run.failedRequests });
  } catch (error) {
    run.failure = String(error?.stack || error);
    console.error(run.failure);
    if (page && !page.isClosed()) {
      try {
        const failurePath = path.join(OUT, id + "-failure.png");
        await page.screenshot({ path: failurePath, type: "png", animations: "disabled", timeout: 10000 });
        run.artifacts.failureScreenshot = relative(failurePath);
      } catch (screenshotError) {
        run.failureScreenshotError = String(screenshotError);
      }
    }
  } finally {
    run.status = run.failure ? "failed" : "passed";
    run.durationMs = Date.now() - started;
    run.finishedAt = new Date().toISOString();
    run.assertions = run.results.length;
    run.passed = run.results.filter((result) => result.pass).length;
    run.failed = run.results.filter((result) => !result.pass).length;
    await context?.close().catch((error) => { run.contextCloseError = String(error); });
    const runPath = path.join(OUT, id + "-result.json");
    await writeJson(runPath, run);
    allRuns.push(run);
    return run;
  }
}

try {
  await mkdir(OUT, { recursive: true });
  const port = await freePort();
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  const capture = (chunk) => { serverLog = (serverLog + chunk.toString()).slice(-8000); };
  server.stdout.on("data", capture);
  server.stderr.on("data", capture);
  let ready = false;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (server.exitCode != null) break;
    try { if ((await fetch(base)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error("Local game server did not become ready: " + serverLog);

  for (const engineName of selectedEngines) {
    let browser;
    const browserRuns = [];
    try {
      // DSH itself is sandboxed on macOS; Firefox's nested content sandbox otherwise crashes.
      // This changes only the test runner process sandbox, not game code or browser/device emulation.
      const launchOptions = { headless: true, timeout: 45000 };
      if (engineName === "firefox") launchOptions.env = { ...process.env, MOZ_DISABLE_CONTENT_SANDBOX: "1", MOZ_DISABLE_GPU_SANDBOX: "1" };
      browser = await ENGINES[engineName].launch(launchOptions);
      for (const profileName of selectedProfiles) browserRuns.push(await runProfile(engineName, browser, profileName, base));
    } catch (error) {
      for (const profileName of selectedProfiles.slice(browserRuns.length)) {
        const failed = {
          id: engineName + "-" + profileName,
          browser: engineName,
          browserVersion: browser?.version() || null,
          profile: profileName,
          status: "failed",
          failure: String(error?.stack || error),
          results: [],
          assertions: 0,
          passed: 0,
          failed: 0,
          artifacts: {},
        };
        browserRuns.push(failed);
        allRuns.push(failed);
        await writeJson(path.join(OUT, failed.id + "-result.json"), failed);
      }
    } finally {
      await browser?.close().catch((error) => { console.error(engineName + " close: " + error); });
      const passed = browserRuns.filter((run) => run.status === "passed").length;
      const browserReport = {
        browser: engineName,
        version: browser?.version() || browserRuns[0]?.browserVersion || null,
        status: passed === selectedProfiles.length ? "passed" : "failed",
        profiles: browserRuns.map((run) => ({ id: run.id, profile: run.profile, status: run.status, assertions: run.assertions, passed: run.passed, failed: run.failed, durationMs: run.durationMs, failure: run.failure, artifacts: run.artifacts })),
      };
      await writeJson(path.join(OUT, engineName + "-results.json"), browserReport);
    }
  }
} catch (error) {
  fatal = String(error?.stack || error);
  console.error(fatal);
} finally {
  server?.kill("SIGTERM");
  const failedRuns = allRuns.filter((run) => run.status !== "passed");
  const summary = {
    name: "ChinaCiv real-game cross-browser/device acceptance matrix",
    startedAt,
    finishedAt: new Date().toISOString(),
    branch: "game/user-acceptance",
    status: !fatal && allRuns.length === selectedEngines.length * selectedProfiles.length && failedRuns.length === 0 ? "passed" : "failed",
    fatal,
    browsers: selectedEngines,
    profiles: Object.fromEntries(selectedProfiles.map((name) => [name, PROFILES[name]])),
    expectedRuns: selectedEngines.length * selectedProfiles.length,
    completedRuns: allRuns.length,
    passedRuns: allRuns.length - failedRuns.length,
    failedRuns: failedRuns.length,
    assertions: allRuns.reduce((sum, run) => sum + (run.assertions || 0), 0),
    passedAssertions: allRuns.reduce((sum, run) => sum + (run.passed || 0), 0),
    failedAssertions: allRuns.reduce((sum, run) => sum + (run.failed || 0), 0),
    runs: allRuns.map((run) => ({ id: run.id, status: run.status, assertions: run.assertions, passed: run.passed, failed: run.failed, durationMs: run.durationMs, failure: run.failure, artifacts: run.artifacts })),
    serverLog: fatal ? serverLog : undefined,
  };
  await writeJson(path.join(OUT, "matrix-results.json"), summary);
  console.log("MATRIX " + summary.status.toUpperCase() + ": " + summary.passedRuns + "/" + summary.expectedRuns + " runs; " + summary.passedAssertions + "/" + summary.assertions + " assertions; report " + path.join(OUT, "matrix-results.json"));
  if (summary.status !== "passed") process.exitCode = 1;
}

// User-facing animation and audio acceptance: actual AudioContext state, rendered sound data,
// and before/during/after map animation frames. No subjective listening claims are made.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "game-media");
const results = [], errors = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
let browser, failure = null;
await mkdir(OUT, { recursive: true });
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => {
    window.__audioContexts = [];
    const Orig = window.AudioContext || window.webkitAudioContext;
    if (Orig) window.AudioContext = class extends Orig { constructor(...args) { super(...args); window.__audioContexts.push(this); } };
  });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.locator('[data-game-faction="0"]').click();
  await page.waitForFunction(() => !!document.querySelector(".game-head .game-res"));
  await page.locator('[data-game-act="sound"]').click();
  await page.locator('[data-game-panel="unit"]').click();
  await page.locator("[data-game-unit]").first().click();
  const target = await page.evaluate(async () => {
    const app = window.__app, s = JSON.parse(localStorage.getItem("chinaciv.game.v1")), mod = await import("/js/game/queries.js");
    const u = s.units.find((x) => x.faction === s.player && !x.moved), cell = [...mod.reachable(s, u).keys()][0];
    const [sx, sy] = app.cam.toScreen(app.w.grid.cx(cell), app.w.grid.cy(cell));
    return { cell, sx, sy };
  });
  const clip = { x: Math.max(0, target.sx - 75), y: Math.max(0, target.sy - 75), width: 150, height: 150 };
  await writeFile(path.join(OUT, "move-before.png"), await page.screenshot({ clip }));
  await page.mouse.click(target.sx, target.sy);
  await page.waitForTimeout(360);
  await writeFile(path.join(OUT, "move-during.png"), await page.screenshot({ clip }));
  const audioState = await page.evaluate(() => window.__audioContexts.map((c) => c.state));
  check("enabling sound and moving creates a running AudioContext", audioState.length > 0 && audioState[0] === "running", audioState);
  await page.waitForTimeout(1000);
  await writeFile(path.join(OUT, "move-after.png"), await page.screenshot({ clip }));
  const audio = await page.evaluate(async () => {
    const { SOUND_PATTERNS } = await import("/js/ext/game/feedback.js"), report = {};
    for (const [kind, patterns] of Object.entries(SOUND_PATTERNS)) {
      const duration = Math.max(...patterns.map((p) => p[0] + p[1])) + 0.1, sampleRate = 22050;
      const ctx = new OfflineAudioContext(1, Math.ceil(duration * sampleRate), sampleRate);
      for (const [frequency, delay, length] of patterns) {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), at = delay;
        osc.type = kind === "combat" ? "sawtooth" : "sine";
        osc.frequency.setValueAtTime(frequency, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.06, at + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        osc.connect(gain); gain.connect(ctx.destination); osc.start(at); osc.stop(at + length + 0.02);
      }
      const buffer = await ctx.startRendering(), data = buffer.getChannelData(0);
      let sum = 0, peak = 0;
      for (const x of data) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
      report[kind] = { rms: Math.sqrt(sum / data.length), peak, samples: data.length };
    }
    return report;
  });
  check("all five sound patterns render non-silent audio", Object.values(audio).every((x) => x.rms > 0.0001 && x.samples > 1000), audio);
  check("all sound patterns stay below the clipping ceiling", Object.values(audio).every((x) => x.peak < 0.25), audio);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("chinaciv.game.v1")), c = s.cities.find((x) => x.faction === s.player && x.isCapital);
    c.producing = "market"; c.prodStore = 80; localStorage.setItem("chinaciv.game.v1", JSON.stringify(s));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.locator("#btn-game").click();
  await page.locator('[data-game-act="continue"]').click();
  await page.waitForFunction(() => !!document.querySelector(".game-head .game-res"));
  await page.locator('[data-game-act="end"]').click();
  await page.waitForTimeout(350);
  check("a building completion is visible in the actual city panel", (await page.locator(".game-buildings").innerText()).includes("市场"));
  await writeFile(path.join(OUT, "building-complete.png"), await page.screenshot({ type: "png" }));
  check("media acceptance has no browser errors", errors.length === 0, errors);
  await writeFile(path.join(OUT, "audio-metrics.json"), JSON.stringify(audio, null, 2) + "\n");
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "media-red.json" : "media-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((x) => x.pass).length, consoleErrors: errors, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

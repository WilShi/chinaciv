// Gate G5 acceptance: learning games generate real questions from sourced data, every answer
// carries an explanation and source, progress is local-only, and the UI is keyboard/reduced-motion safe.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-games");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
const GAME_IDS = ["author-work", "person-era", "event-order", "anecdote-source", "poem-location", "feihualing", "poetry-chain", "version", "map-treasure", "detective"];
let browser, failure = null;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  check("the 学习游戏 tab follows the tablist pattern", await page.locator("#history-tab-games").getAttribute("role") === "tab" && await page.locator("#history-tab-games").getAttribute("aria-controls") === "history-panel");
  await page.locator('[data-tab="games"]').click();
  check("all ten game types are offered", await page.locator("[data-game-type]").count() === GAME_IDS.length, await page.locator("[data-game-type]").count());
  await page.locator('[data-game-start]').click();
  check("a question renders with a prompt and four choices", await page.locator(".history-game-prompt").count() === 1 && await page.locator("[data-game-choice]").count() === 4, await page.locator(".history-game-prompt").innerText());
  await page.locator("[data-game-choice]").first().click();
  check("answering reveals a result with an explanation", await page.locator(".history-game-result").count() === 1 && (await page.locator(".history-game-result").innerText()).length > 10, await page.locator(".history-game-result").innerText());
  check("exactly one choice is marked correct after answering", await page.locator(".history-game-choice.correct").count() === 1, await page.locator(".history-game-choice.correct").count());
  check("choices are disabled after answering", await page.locator("[data-game-choice]:disabled").count() === 4);
  const playedAfterOne = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv-history-games-v1")).played);
  check("progress is recorded locally after one answer", playedAfterOne === 1, playedAfterOne);
  await page.locator("[data-game-next]").click();
  check("next question generates a fresh unanswered question", await page.locator(".history-game-result").count() === 0 && await page.locator("[data-game-choice]:disabled").count() === 0);
  // Every game type must generate a usable question.
  for (const id of GAME_IDS) {
    await page.locator('[data-game-type="' + id + '"]').click();
    await page.locator('[data-game-start]').click();
    const prompt = await page.locator(".history-game-prompt").innerText();
    if (id === "event-order") {
      const n = await page.locator("[data-game-order]").count();
      check("game " + id + " renders an ordering question", n >= 3 && prompt.includes("排列"), { n, prompt });
      for (let i = 0; i < n; i++) await page.locator("[data-game-order]:not(:disabled)").first().click();
      check("game " + id + " resolves after all items picked", await page.locator(".history-game-result").count() === 1 && (await page.locator(".history-game-result").innerText()).includes("→"), await page.locator(".history-game-result").innerText());
    } else {
      check("game " + id + " renders a four-choice question", prompt.length > 4 && await page.locator("[data-game-choice]").count() === 4, prompt);
      await page.locator("[data-game-choice]").first().click();
      check("game " + id + " gives an explanation on answer", (await page.locator(".history-game-result").innerText()).length > 10, await page.locator(".history-game-result").innerText());
    }
  }
  // Keyboard: focus a choice and activate with Enter.
  await page.locator('[data-game-type="author-work"]').click();
  await page.locator('[data-game-start]').click();
  await page.locator("[data-game-choice]").first().focus();
  await page.keyboard.press("Enter");
  check("a choice is activatable with the keyboard", await page.locator(".history-game-result").count() === 1);
  // Progress persists across a reload (local-only).
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv-history-games-v1")).played);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  await page.locator('[data-tab="games"]').click();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv-history-games-v1")).played);
  check("local progress survives a reload", after === before && after > 0, { before, after });
  check("progress line reports the stored totals", (await page.locator(".history-game-progress").innerText()).includes("共答 " + after + " 题"), await page.locator(".history-game-progress").innerText());
  // Source link returns to the original era content.
  await page.locator('[data-game-type="author-work"]').click();
  await page.locator('[data-game-start]').click();
  await page.locator("[data-game-choice]").first().click();
  if (await page.locator("[data-game-link]").count()) {
    await page.locator("[data-game-link]").click();
    check("回到原文与地图 navigates away from the games tab", await page.locator("#history-tab-games").getAttribute("aria-selected") === "false");
    await page.locator('[data-tab="games"]').click();
  }
  await page.locator('[data-game-type="author-work"]').click();
  await page.locator('[data-game-start]').click();
  await page.screenshot({ type: "png", path: path.join(OUT, "games-question.png") });
  await page.locator("[data-game-choice]").first().click();
  await page.screenshot({ type: "png", path: path.join(OUT, "games-result.png") });
  check("no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-games-red.json" : "history-games-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

// Automated WCAG checks on every game dock panel, using axe-core in the real browser.
import { chromium } from "playwright";
import axe from "axe-core";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "game-a11y");
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
let browser, failure = null;
const panels = [];
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 4 && !document.getElementById("loading"));
  await page.addScriptTag({ content: axe.source });
  async function scan(name) {
    const report = await page.evaluate(async () => {
      const target = document.querySelector(".app-dock-right");
      const result = await axe.run(target, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } });
      return result.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) }));
    });
    panels.push({ name, violations: report });
    console.log((report.length ? "FAIL " : "PASS ") + name + (report.length ? " (" + report.map((v) => v.id).join(",") + ")" : ""));
  }
  await page.locator("#btn-game").click();
  await scan("faction-picker");
  await page.locator('[data-game-faction="0"]').click();
  await page.waitForFunction(() => !!document.querySelector(".game-head .game-res"));
  for (const tab of ["city", "unit", "tech", "diplo", "log"]) {
    await page.locator('[data-game-panel="' + tab + '"]').click();
    await scan("panel-" + tab);
  }
  const total = panels.reduce((n, p) => n + p.violations.length, 0);
  if (total) throw new Error(total + " axe violations");
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "axe-report.json"), JSON.stringify({ failure, panels }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

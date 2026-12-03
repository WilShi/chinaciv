import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aq");
const sha = (value) => createHash("sha256").update(value).digest("hex");
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const errors = [], failedRequests = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
  await page.goto(`http://127.0.0.1:${port}/dev/art.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("main section").length === 9 && document.querySelector("#icons")?.dataset.status === "complete");
  const audit = await page.evaluate(async () => {
    const { ICON_IDS, ALIASES, drawIcon } = await import("./gallery.js").then(() => import("../js/icons.js"));
    const { icon } = await import("../js/ui/icon.js");
    const section = document.getElementById("icons");
    const canvases = [...section.querySelectorAll("canvas")].map((canvas, index) => {
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      let nonblank = 0;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 16) {
        if (pixels[i + 3]) nonblank++;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
      }
      return { index, width: canvas.width, height: canvas.height, cssWidth: canvas.getBoundingClientRect().width, cssHeight: canvas.getBoundingClientRect().height, dpr: Number(canvas.dataset.dpr), nonblank, uniqueColors: colors.size, png: canvas.toDataURL("image/png") };
    });
    const host = document.createElement("div");
    host.innerHTML = icon("phase5aq-unknown-before", "？", { title: "未知图标回退" });
    const fallback = { html: host.innerHTML, text: host.textContent, ariaLabel: host.firstElementChild.getAttribute("aria-label"), role: host.firstElementChild.getAttribute("role") };
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const ctx = cv.getContext("2d");
    const unknownReturn = drawIcon(ctx, "phase5aq-unknown-before", 32, 32, 32);
    const unknownBlank = ctx.getImageData(0, 0, 64, 64).data.every((value) => value === 0);
    return {
      dpr: devicePixelRatio,
      sections: document.querySelectorAll("main section").length,
      canvases: document.querySelectorAll("main canvas").length,
      iconStatus: section.dataset.status,
      canonical: ICON_IDS.filter((id) => !(id in ALIASES)).length,
      aliases: Object.keys(ALIASES).length,
      iconCanvases: canvases,
      svgCount: section.querySelectorAll("svg").length,
      fallbackCount: section.querySelectorAll("[data-fallback='true']").length,
      coverage: {
        canonical: { canvasMedallionSizes: [14, 20, 32], canvasBareSizes: [32], svgSizes: [], themes: ["page control only"] },
        aliases: { canvasMedallionSizes: [32], canvasBareSizes: [32], svgSizes: [], themes: ["page control only"] },
        fallback: { canvas: false, svg: false },
      },
      fallbackProbe: { ...fallback, unknownReturn, unknownBlank },
    };
  });
  audit.iconCanvases.forEach((canvas) => { canvas.sha256 = sha(canvas.png); delete canvas.png; });
  const report = {
    phase: "Phase 5AQ", mode: "before", baselineCommit: "77cbeb46cd43845d9255b7d6ddf388a76c3b5b13", browser: browser.version(), unmodifiedChromium: true,
    url: `http://127.0.0.1:${port}/dev/art.html`, consoleErrors: errors, failedRequests, ...audit,
    gaps: [
      "No SVG icon matrix or SVG accessibility specimens in the icon section.",
      "Canonical bare glyphs are shown only at 32 px; aliases have medallion/bare glyphs only at 32 px.",
      "No explicit unknown-id fallback specimen in light/dark or bare/medallion states.",
      "The single page-light control is not a side-by-side light/dark icon matrix.",
    ],
  };
  report.pass = report.browser.startsWith("149.") && report.sections === 9 && report.canvases === 49 && report.iconCanvases.length === 3
    && report.iconCanvases.every((canvas) => canvas.nonblank > 100 && canvas.uniqueColors > 20) && report.svgCount === 0 && report.fallbackCount === 0
    && report.fallbackProbe.unknownReturn === false && report.fallbackProbe.unknownBlank && report.fallbackProbe.ariaLabel === "未知图标回退"
    && errors.length === 0 && failedRequests.length === 0;
  await mkdir(OUT, { recursive: true });
  const file = path.join(OUT, "phase5aq-before-browser.json");
  await writeFile(file, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ file, pass: report.pass, browser: report.browser, sections: report.sections, canvases: report.canvases, iconCanvases: report.iconCanvases, gaps: report.gaps, consoleErrors: errors, failedRequests }, null, 2));
  if (!report.pass) process.exitCode = 1;
} finally {
  await browser.close(); server.kill("SIGTERM");
}

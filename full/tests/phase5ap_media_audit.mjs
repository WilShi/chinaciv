import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ap");
const reportPath = path.join(OUT, "phase5ap-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5ap-desktop-resources.jpg", "phase5ap-mobile-390-resources.jpg"];
const results = [], replayErrors = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser, auditBrowser = null, failure = null;
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
function watch(page, file) {
  page.on("pageerror", (error) => replayErrors.push({ file, kind: "pageerror", text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") replayErrors.push({ file, kind: "console", text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) replayErrors.push({ file, kind: "response", status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => replayErrors.push({ file, kind: "requestfailed", error: request.failure()?.errorText, url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleCopy = [...body.querySelectorAll("h2,h3,h4,p,dt,dd,summary,[data-resource-link]")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText);
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash,
      open: app.pedia.isOpen, page: app.pedia.page, bodyScrollTop: body.scrollTop,
      visibleRows: [...body.querySelectorAll("[data-resource-row]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => row.dataset.resourceRow),
      visibleText: visibleCopy.join("\n"), requiredTextPresent: requiredText.every((text) => visibleCopy.join("\n").includes(text)),
      documentScrollWidth: document.documentElement.scrollWidth,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function replay(page, frame) {
  await ready(page, `${base}/#page=resources`);
  if (frame.scenario === "desktopCatalogue") {
    await page.evaluate(() => document.getElementById("pedia-body").addEventListener("click", (event) => {
      if (event.target.closest("[data-resource-source]")) event.preventDefault();
    }, true));
    await page.locator('[data-resource-source="wri_power"]').first().click();
  } else if (frame.scenario !== "mobileCatalogue") throw new Error(`unknown Phase 5AP media scenario ${frame.scenario}`);
  await page.locator("#pedia-body").evaluate((body) => { body.scrollTop = 0; });
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, frame.scenario, frame.requiredText));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error(`${frame.file} did not reach a stable replay frame`);
}
function contentMatches(frame, state) {
  const common = state.requiredTextPresent && state.documentScrollWidth <= frame.width && state.url === frame.state.url
    && state.open && state.page === "resources" && state.bodyScrollTop === 0 && state.visibleRows.includes("coal_plant");
  if (frame.scenario === "desktopCatalogue") return common && ["资源与交通设施", "燃煤电厂", "670", "894,670 MW", "Energy Advisor"].every((text) => state.visibleText.includes(text));
  if (frame.scenario === "mobileCatalogue") return common && frame.width === 390 && frame.height === 844
    && ["资源与交通设施", "燃煤电厂", "670"].every((text) => state.visibleText.includes(text));
  return false;
}
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  auditBrowser = browser.version();
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  const decoder = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = sha(body), saved = report.jpeg?.find((row) => row.file === name), frame = report.finalFrames?.find((row) => row.file === name);
    if (!frame) throw new Error(`missing final-frame manifest for ${name}`);
    const decoded = await decoder.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 4) fingerprint = Math.imul(fingerprint ^ pixels[i], 16777619) >>> 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++; min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    const mobile = frame.scenario === "mobileCatalogue";
    const context = await browser.newContext({ viewport: { width: frame.width, height: frame.height }, deviceScaleFactor: 1,
      reducedMotion: "reduce", isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage(); watch(page, name); await replay(page, frame);
    const replayedState = await frameState(page, frame.scenario, frame.requiredText);
    const { map: replayedMap, ...replayedUI } = replayedState;
    const replayedFrameHash = sha(replayedMap), replayedUIHash = sha(JSON.stringify(replayedUI));
    const fresh = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is a double-captured quality-90 final-state/final-frame JPEG`
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const finalStatePass = replayedFrameHash === frame.frameHash && replayedUIHash === frame.uiHash;
    const contentPass = contentMatches(frame, replayedState), exactJPEG = fresh.equals(body);
    const pass = body.length > 10000 && body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9
      && saved?.sha256 === hash && frame.jpegSha256 === hash && frame.bytes === body.length && frame.quality === 90
      && captureProof && finalStatePass && contentPass && frame.mapDataLength > 10000 && replayedMap.length > 10000
      && decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.uniqueColors > 100 && decoded.variance > 10 && decoded.range > 100;
    results.push({ file: name, scenario: frame.scenario, bytes: body.length, sha256: hash, quality: frame.quality,
      finalFrameSha256: frame.frameHash, uiSha256: frame.uiHash, replayedFrameSha256: replayedFrameHash, replayedUISha256: replayedUIHash,
      replayedJpegSha256: sha(fresh), exactFinalFrame: finalStatePass, exactJPEG, finalStateMatchesJPEG: Boolean(captureProof),
      requiredText: frame.requiredText, visibleRows: replayedState.visibleRows, contentPass: Boolean(contentPass), decoded, pass });
    await context.close();
  }
  await decoder.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  await browser?.close(); server.kill("SIGTERM");
}
const browserPass = report.pass === true && report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(results.map((row) => row.decoded.fingerprint)).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const distinctScenarios = new Set(report.finalFrames?.map((frame) => frame.scenario)).size === expected.length;
const result = {
  phase: "Phase 5AP", report: reportPath, browser: report.browser, auditBrowser,
  independentChromiumProcess: true, captureProcessId: report.processId, auditProcessId: process.pid,
  browserAssertions: report.assertions, browserPass, productionSha256: report.productionSha256,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctScenarios,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length, failure, replayErrors,
  pass: !failure && browserPass && auditBrowser?.startsWith("149.") && report.processId !== process.pid
    && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.productionJsonOverridden === false
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && replayErrors.length === 0
    && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctScenarios
    && results.length === 2 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ap-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5al");
const reportPath = path.join(OUT, "phase5al-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = [
  "phase5al-desktop-city-faults.jpg", "phase5al-desktop-land-advisor-malformed.jpg",
  "phase5al-touch-390-failure-null.jpg", "phase5al-required-world-404.jpg",
];
const NANJING = "ne-1159151385";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], replayErrors = [];
let failure = null, browser, auditBrowser = null;
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port;
    socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function settle(page) {
  if (await page.evaluate(() => !!window.__app)) {
    await page.waitForFunction(() => !window.__app.cam.moving);
    await page.evaluate(() => window.__app.hash.flush());
  }
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 3 && !document.getElementById("loading"));
  await settle(page);
}
async function openCity(page, section) {
  await page.evaluate(({ id, section }) => window.__app.cityView.open(window.__app.cityById.get(id), { section }), { id: NANJING, section });
  await page.waitForFunction((id) => window.__app.cityView.city?.id === id, NANJING);
}
async function waitCityOptional(page) {
  await page.waitForFunction(() => ["citizens", "districts", "landcover"].every((name) => {
    const state = document.querySelector(`.cv-dock [data-${name}]`)?.dataset.optionalState;
    return state && state !== "loading";
  }));
}
async function frameState(page) {
  return page.evaluate(() => {
    const app = window.__app;
    const optional = Object.fromEntries(["citizens", "districts", "landcover"].map((name) => [name, {
      state: document.querySelector(`[data-${name}]`)?.dataset.optionalState || null,
      text: document.querySelector(`[data-${name}]`)?.textContent || null,
    }]));
    const loading = document.getElementById("loading");
    return {
      width: innerWidth, height: innerHeight, hash: location.hash, scrollWidth: document.documentElement.scrollWidth,
      mode: app?.mode || null, city: app?.cityView?.city?.id || null,
      cityName: document.querySelector(".cv-name")?.textContent || null,
      activeTab: document.querySelector(".cv-tabs .on")?.dataset.tab || null,
      advisorText: document.querySelector(".adv-body")?.textContent || null,
      optional, statuses: app ? { ...app.dataStatus } : null,
      loading: loading ? { text: loading.textContent, error: loading.classList.contains("error") } : null,
      map: document.getElementById("map")?.toDataURL("image/png") || null,
    };
  });
}
function watch(page, frame, counts) {
  page.on("request", (request) => {
    const match = new URL(request.url()).pathname.match(/\/data\/([^/]+)\.json$/);
    if (match) counts[match[1]] = (counts[match[1]] || 0) + 1;
  });
  page.on("pageerror", (error) => replayErrors.push({ file: frame.file, kind: "pageerror", text: String(error) }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const url = message.location()?.url || page.url(), pathname = new URL(url).pathname;
    const text = message.text();
    const expectedConsole = (frame.scenario === "cityFaults" && ["/data/citizens.json", "/data/districts.json"].includes(pathname))
      || (frame.scenario === "mobileFaults" && pathname === "/data/citizens.json")
      || (frame.scenario === "advisorMalformed" && (pathname === "/data/disasters.json" || (pathname === "/js/ext/advisors/index.js" && text.includes("SyntaxError"))))
      || (frame.scenario === "coreWorld404" && (pathname === "/data/world.json" || pathname === "/js/main.js"));
    if (!expectedConsole) replayErrors.push({ file: frame.file, kind: "console", text, url });
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const pathname = new URL(response.url()).pathname;
    const expectedResponse = (frame.scenario === "cityFaults" && ((pathname === "/data/citizens.json" && response.status() === 500) || (pathname === "/data/districts.json" && response.status() === 404)))
      || (frame.scenario === "coreWorld404" && pathname === "/data/world.json" && response.status() === 404);
    if (!expectedResponse) replayErrors.push({ file: frame.file, kind: "response", status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => {
    const pathname = new URL(request.url()).pathname;
    const expectedFailure = (frame.scenario === "mobileFaults" && pathname === "/data/citizens.json")
      || (frame.scenario === "advisorMalformed" && pathname === "/data/disasters.json");
    if (!expectedFailure) replayErrors.push({ file: frame.file, kind: "requestfailed", error: request.failure()?.errorText, url: request.url() });
  });
}
async function replay(page, frame) {
  if (frame.scenario === "cityFaults") {
    await page.route("**/data/citizens.json", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.route("**/data/districts.json", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" }));
    await ready(page);
    await openCity(page, "resources");
    await waitCityOptional(page);
    await openCity(page, "citizens");
    await settle(page);
  } else if (frame.scenario === "advisorMalformed") {
    await page.route("**/data/land_cover.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{bad-json" }));
    await page.route("**/data/disasters.json", (route) => route.abort("failed"));
    await ready(page);
    await page.locator("#btn-advisors").click();
    await page.locator('.adv-tabs [data-adv="land"]').click();
    await page.waitForFunction(() => document.querySelector(".adv-body")?.textContent.includes("This advisor could not load"));
    await page.waitForFunction(() => window.__app.dataStatus.admin_areas === "ready");
    await settle(page);
  } else if (frame.scenario === "mobileFaults") {
    await page.route("**/data/citizens.json", (route) => route.abort("failed"));
    await page.route("**/data/districts.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
    await ready(page, `${base}/#city=${NANJING}&view=city&section=citizens`);
    await waitCityOptional(page);
    await page.locator('.cv-tabs [data-tab="compare"]').tap();
    await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "compare");
    await page.locator('.cv-tabs [data-tab="citizens"]').tap();
    await page.waitForFunction(() => document.querySelector(".cv-tabs .on")?.dataset.tab === "citizens");
  } else if (frame.scenario === "coreWorld404") {
    await page.route("**/data/world.json", (route) => route.fulfill({ status: 404, contentType: "application/json", body: "null" }));
    await page.goto(base, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.getElementById("loading")?.classList.contains("error"));
  } else throw new Error(`unknown media scenario ${frame.scenario}`);
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  await settle(page);
  // The original capture (phase5al_acceptance captureFinal) waits for four consecutive identical frames
  // before taking its JPEG, so async touch layout (ResizeObserver realignment, scrollIntoView) has settled.
  // Replay the same contract here; otherwise a still-realigning frame is compared byte-for-byte.
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
}
function expectedRequests(frame) {
  if (frame.scenario === "cityFaults") return { citizens: 1, districts: 1, land_cover: 1 };
  if (frame.scenario === "advisorMalformed") return { land_cover: 1, disasters: 1, admin_areas: 1 };
  if (frame.scenario === "mobileFaults") return { citizens: 1, districts: 1, land_cover: 1 };
  return { world: 1 };
}
function contentMatches(frame, state, bodyText) {
  const statuses = state?.statuses || {};
  const statusPass = Object.entries(frame.expectedStatuses || {}).every(([name, status]) => statuses[name] === status);
  const textPass = frame.visibleText.every((text) => bodyText.includes(text));
  const common = statusPass && textPass && state?.scrollWidth <= frame.width;
  if (frame.scenario === "cityFaults") return common && state.mode === "city" && state.city === NANJING && state.cityName === "南京"
    && state.activeTab === "citizens" && state.optional.citizens.state === "failed" && state.optional.districts.state === "unavailable";
  if (frame.scenario === "mobileFaults") return common && state.mode === "city" && state.city === NANJING && state.activeTab === "citizens"
    && state.optional.citizens.state === "failed" && state.optional.districts.state === "unavailable";
  if (frame.scenario === "advisorMalformed") return common && state.mode === "advisor" && state.advisorText.includes("This advisor could not load");
  return common && !state.mode && state.loading?.error && state.loading.text.includes("HTTP 404");
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  auditBrowser = browser.version();
  const probe = await browser.newPage();
  for (let i = 0; i < 50; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  const decoder = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = sha(body);
    const saved = report.jpeg?.find((row) => row.file === name);
    const frame = report.finalFrames?.find((row) => row.file === name);
    if (!frame) throw new Error(`missing final-frame manifest for ${name}`);
    const decoded = await decoder.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/jpeg;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      let sum = 0, square = 0, n = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 4) fingerprint = Math.imul(fingerprint ^ pixels[i], 16777619) >>> 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`);
        sum += value;
        square += value * value;
        n++;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    const context = await browser.newContext({
      viewport: { width: frame.width, height: frame.height }, deviceScaleFactor: 1, reducedMotion: "reduce",
      isMobile: frame.scenario === "mobileFaults", hasTouch: frame.scenario === "mobileFaults",
    });
    const page = await context.newPage(), counts = {};
    watch(page, frame, counts);
    await replay(page, frame);
    const replayedState = await frameState(page);
    const { map: replayedMap, ...replayedUI } = replayedState;
    const replayedFrameHash = sha(replayedMap || ""), replayedUIHash = sha(JSON.stringify(replayedUI));
    const fresh = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
    const bodyText = await page.locator("body").innerText();
    const requestsPass = Object.entries(expectedRequests(frame)).every(([name, count]) => counts[name] === count);
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is a double-captured quality-90 final JPEG`
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const finalStatePass = replayedFrameHash === frame.frameHash && replayedUIHash === frame.uiHash;
    const contentPass = contentMatches(frame, replayedState, bodyText);
    const exactJPEG = fresh.equals(body);
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9
      && saved?.sha256 === hash && frame.jpegSha256 === hash && frame.bytes === body.length && frame.quality === 90
      && captureProof && finalStatePass && contentPass && requestsPass && exactJPEG
      && decoded.width === frame.width && decoded.height === frame.height
      && decoded.uniqueColors > 100 && decoded.variance > 10 && decoded.range > 100;
    results.push({
      file: name, bytes: body.length, sha256: hash, quality: frame.quality,
      finalFrameSha256: frame.frameHash, uiSha256: frame.uiHash,
      replayedFrameSha256: replayedFrameHash, replayedUISha256: replayedUIHash,
      replayedJpegSha256: sha(fresh), exactFinalFrame: finalStatePass, exactJPEG,
      finalStateMatchesJPEG: Boolean(captureProof), expectedContent: {
        scenario: frame.scenario, visibleText: frame.visibleText, faultRoutes: frame.faultRoutes, statuses: frame.expectedStatuses,
      }, contentPass: Boolean(contentPass), requestsPass, requests: counts, decoded, pass,
    });
    await context.close();
  }
  await decoder.close();
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}

const browserPass = report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(results.map((row) => row.decoded.fingerprint)).size === expected.length;
const distinctMapFrames = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const result = {
  phase: "Phase 5AL", report: reportPath, browser: report.browser, auditBrowser,
  independentChromiumProcess: true, auditProcessId: process.pid,
  browserAssertions: report.assertions, browserPass, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels,
  distinctMapFrames, distinctUIStates, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  failure, replayErrors,
  pass: !failure && browserPass && auditBrowser?.startsWith("149.") && report.consoleErrors.length === 0
    && report.unexpectedFailedRequests.length === 0 && report.appLoadDataOverridden === false
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && replayErrors.length === 0
    && distinctJPEG && distinctDecodedPixels && distinctMapFrames && distinctUIStates
    && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5al-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

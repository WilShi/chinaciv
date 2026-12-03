import { chromium } from "playwright";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import {
  SOURCE_HEAD, ROOT, SCENARIOS, ensure, startLocalServer, stopLocalServer,
  newScenarioPage, prepareScenario, captureScenarioFrame,
} from "./final_showcase_capture.mjs";

const [directoryArgument, resultArgument] = process.argv.slice(2);
if (!directoryArgument || !resultArgument) throw new Error("usage: node tests/final_showcase_images_audit.mjs <JPEG+manifest directory> <audit-output.json>");
const directory = path.resolve(directoryArgument);
const resultPath = path.resolve(resultArgument);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const json = (value) => JSON.stringify(value);
const files = await readdir(directory);
const manifest = JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8"));
const results = [];
const check = (name, condition, evidence = null) => {
  results.push({ name, pass: Boolean(condition), evidence });
  if (!condition) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const productionHashes = async () => {
  const output = {};
  for (const name of (await readdir(path.join(ROOT, "web", "data"))).filter((name) => name.endsWith(".json")).sort()) {
    output[`web/data/${name}`] = sha(await readFile(path.join(ROOT, "web", "data", name)));
  }
  return output;
};
const normalizeEvidenceOrigin = (value, origin) => {
  if (typeof value === "string") return value.replace(/^http:\/\/127\.0\.0\.1:\d+/, origin);
  if (Array.isArray(value)) return value.map((entry) => normalizeEvidenceOrigin(entry, origin));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, normalizeEvidenceOrigin(entry, origin)]));
  return value;
};
const normalizedUiHash = (state, url) => {
  const origin = new URL(url).origin;
  const normalized = { ...state, url, sceneEvidence: normalizeEvidenceOrigin(state.sceneEvidence, origin),
    keyText: state.keyText.map(({ text, found }) => ({ text, found })) };
  delete normalized.uiHash;
  return sha(json(normalized));
};
const gridDistance = (a, b) => {
  if (a.length !== b.length || !a.length) return Infinity;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
};
async function decode(page, bytes, keyText = []) {
  return page.evaluate(async ({ base64, keyText }) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const digest = await crypto.subtle.digest("SHA-256", pixels.data);
    const pixelSha256 = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
    const colors = new Set();
    let sum = 0, square = 0, n = 0, min = 255, max = 0, nonblank = 0;
    for (let i = 0; i < pixels.data.length; i += 16) {
      const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2], a = pixels.data[i + 3];
      const value = (r + g + b) / 3;
      colors.add(`${r},${g},${b},${a}`);
      if (a && value > 2) nonblank++;
      sum += value; square += value * value; n++;
      min = Math.min(min, value); max = Math.max(max, value);
    }
    const mean = sum / n;
    const grid = [];
    const columns = 40, rows = 25;
    for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < columns; gx++) {
      const x0 = Math.floor(gx * canvas.width / columns), x1 = Math.max(x0 + 1, Math.floor((gx + 1) * canvas.width / columns));
      const y0 = Math.floor(gy * canvas.height / rows), y1 = Math.max(y0 + 1, Math.floor((gy + 1) * canvas.height / rows));
      let r = 0, g = 0, b = 0, count = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const i = (y * canvas.width + x) * 4;
        r += pixels.data[i]; g += pixels.data[i + 1]; b += pixels.data[i + 2]; count++;
      }
      grid.push(Math.round(r / count), Math.round(g / count), Math.round(b / count));
    }
    const keyTextInk = keyText.map((entry) => {
      const bounds = entry.bounds;
      if (!bounds) return { text: entry.text, pass: false, reason: "missing bounds" };
      const x0 = Math.max(0, Math.min(canvas.width - 1, bounds.x)), y0 = Math.max(0, Math.min(canvas.height - 1, bounds.y));
      const x1 = Math.max(x0 + 1, Math.min(canvas.width, bounds.x + bounds.width));
      const y1 = Math.max(y0 + 1, Math.min(canvas.height, bounds.y + bounds.height));
      const localColors = new Set();
      let localMin = 255, localMax = 0, samples = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const i = (y * canvas.width + x) * 4;
        const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2], value = (r + g + b) / 3;
        localColors.add(`${r},${g},${b}`); localMin = Math.min(localMin, value); localMax = Math.max(localMax, value); samples++;
      }
      return { text: entry.text, bounds, samples, uniqueColors: localColors.size, range: localMax - localMin,
        pass: samples > 0 && localColors.size >= 2 && localMax - localMin > 5 };
    });
    return {
      width: canvas.width, height: canvas.height, pixelSha256, uniqueColors: colors.size,
      variance: square / n - mean * mean, range: max - min, nonblank, samples: n, grid, keyTextInk,
    };
  }, { base64: bytes.toString("base64"), keyText });
}

let browser = null, failure = null, serverEvidence = null, auditChromiumProcessId = null;
const imageRows = [], reproductionRows = [];
try {
  check("manifest has the fixed source HEAD and exact final count", manifest.schema === "chinaciv-final-showcase-v1"
    && manifest.sourceHead === SOURCE_HEAD && manifest.count === 20 && manifest.quality === 90
    && manifest.jpegWrittenOnlyAfterAllAssertionsPassed === true && manifest.scenes?.length === 20,
  { schema: manifest.schema, sourceHead: manifest.sourceHead, count: manifest.count, scenes: manifest.scenes?.length });
  check("manifest contains 20 unique ids/files and every row is quality 90 at the source HEAD",
    new Set(manifest.scenes.map((row) => row.id)).size === 20 && new Set(manifest.scenes.map((row) => row.file)).size === 20
    && manifest.scenes.every((row) => row.sourceHead === SOURCE_HEAD && row.quality === 90));
  check("capture manifest has 20 unique UI fingerprints and 20 unique JPEG hashes",
    new Set(manifest.scenes.map((row) => row.uiHash)).size === 20 && new Set(manifest.scenes.map((row) => row.sha256)).size === 20);
  const jpegFiles = files.filter((name) => name.toLowerCase().endsWith(".jpg")).sort();
  check("directory contains exactly the 20 declared final JPEG files", jpegFiles.length === 20
    && json(jpegFiles) === json(manifest.scenes.map((row) => row.file).sort()), jpegFiles);
  const production = await productionHashes();
  check("all production JSON still matches the capture manifest", json(production) === json(manifest.productionJsonSha256));
  const productDiff = spawnSync("git", ["diff", "--quiet", SOURCE_HEAD, "--", "web", "pipeline"], { cwd: ROOT });
  check("application and production data tree is unchanged from the fixed product HEAD", productDiff.status === 0,
    { status: productDiff.status, stderr: String(productDiff.stderr) });
  check("each capture recorded zero console, page, request and unexpected external errors", manifest.scenes.every((row) =>
    row.console?.errors?.length === 0 && row.console?.pageErrors?.length === 0
    && row.requests?.failed?.length === 0 && row.requests?.unexpectedExternal?.length === 0
    && row.doubleCapture?.byteIdentical && row.doubleCapture.firstSha256 === row.doubleCapture.secondSha256));

  serverEvidence = await startLocalServer();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const browserSession = await browser.newBrowserCDPSession();
  const processInfo = await browserSession.send("SystemInfo.getProcessInfo");
  auditChromiumProcessId = processInfo.processInfo.find((row) => row.type === "browser")?.id || null;
  await browserSession.detach();
  check("independent audit uses a new installed Chromium 149 process", browser.version().startsWith("149.")
    && Number.isInteger(auditChromiumProcessId) && auditChromiumProcessId !== manifest.chromiumProcessId,
  { browser: browser.version(), captureChromiumProcessId: manifest.chromiumProcessId, auditChromiumProcessId });
  const decodePage = await browser.newPage();
  await decodePage.goto(`${serverEvidence.base}/css/style.css`);
  for (const row of manifest.scenes) {
    const bytes = await readFile(path.join(directory, row.file));
    const actualSha = sha(bytes);
    check(`${row.id} disk bytes, SOI/EOI signature and SHA-256 match manifest`, actualSha === row.sha256
      && bytes.length === row.bytes && bytes[0] === 0xff && bytes[1] === 0xd8
      && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9, { bytes: bytes.length, actualSha, expected: row.sha256 });
    const decoded = await decode(decodePage, bytes, row.visibleKeyText);
    check(`${row.id} independent Chromium decode has exact dimensions and nonblank/nonuniform pixels`,
      decoded.width === row.dimensions.width && decoded.height === row.dimensions.height
      && decoded.uniqueColors > 100 && decoded.variance > 20 && decoded.range > 60
      && decoded.nonblank > decoded.samples * 0.1, { ...decoded, grid: undefined, keyTextInk: undefined });
    check(`${row.id} every declared visible key-text region contains decoded image ink`,
      row.visibleKeyText.length > 0 && row.visibleKeyText.every((entry) => entry.found)
      && decoded.keyTextInk.every((entry) => entry.pass), decoded.keyTextInk);
    check(`${row.id} final JPEG size remains bounded for Git display`, bytes.length <= 2_000_000, bytes.length);
    imageRows.push({ id: row.id, file: row.file, bytes: bytes.length, sha256: actualSha, ...decoded });
  }
  check("20 decoded JPEGs have distinct full-pixel hashes", new Set(imageRows.map((row) => row.pixelSha256)).size === 20);
  const pairs = [];
  for (let i = 0; i < imageRows.length; i++) for (let j = i + 1; j < imageRows.length; j++) {
    pairs.push({ a: imageRows[i].id, b: imageRows[j].id, meanAbsoluteGridDelta: gridDistance(imageRows[i].grid, imageRows[j].grid) });
  }
  pairs.sort((a, b) => a.meanAbsoluteGridDelta - b.meanAbsoluteGridDelta);
  check("all 190 scene pairs have real decoded-pixel separation", pairs.every((pair) => pair.meanAbsoluteGridDelta > 0.5), pairs.slice(0, 10));
  await decodePage.close();

  for (const scenario of SCENARIOS) {
    const row = manifest.scenes.find((entry) => entry.id === scenario.id);
    check(`${scenario.id} has a declared independent reproduction target`, Boolean(row));
    const { context, page, watch } = await newScenarioPage(browser, scenario);
    try {
      const { evidence } = await prepareScenario(page, scenario, serverEvidence.base);
      const frame = await captureScenarioFrame(page, scenario, evidence);
      const finalEvidence = await scenario.verify?.(page, frame.state.sceneEvidence) || frame.state.sceneEvidence;
      check(`${scenario.id} independently reproduced visible key text and stable double capture`,
        frame.state.keyText.every((entry) => entry.found),
        { dynamic: scenario.dynamic, requiredText: frame.state.keyText.map((entry) => ({ text: entry.text, found: entry.found })) });
      if (scenario.dynamic) {
        const reproducedPage = await context.newPage();
        await reproducedPage.goto(`${serverEvidence.base}/css/style.css`);
        const reproduced = await decode(reproducedPage, frame.body, row.visibleKeyText);
        const original = imageRows.find((entry) => entry.id === scenario.id);
        const delta = gridDistance(original.grid, reproduced.grid);
        check(`${scenario.id} dynamic diagnostic values remain live and only numerically tolerant pixel comparison is used`,
          delta < 4 && /Rendered · 9 区绘制完成 · \d+ ms · 实际 DPR 1 · terrain sprites: \d+ \([\d.]+ MB, \d+ ms painting\)/.test(finalEvidence.status)
          && reproduced.keyTextInk.every((entry) => entry.pass), { delta, originalStatus: row.sceneEvidence.status, reproducedStatus: finalEvidence.status });
        reproductionRows.push({ id: scenario.id, exactBytes: false, dynamicReason: "real render milliseconds and sprite painting time vary across Chromium processes",
          meanAbsoluteGridDelta: delta, originalStatus: row.sceneEvidence.status, reproducedStatus: finalEvidence.status,
          sceneFingerprint: sha(json({ id: scenario.id, requiredText: scenario.requiredText, statusPattern: "Rendered/DPR/sprites/MB", canvasSizes: frame.state.canvasHashes })) });
      } else {
        const delivered = await readFile(path.join(directory, row.file));
        const exactBytes = frame.body.equals(delivered);
        let delta = 0, reproduced = null;
        if (!exactBytes) {
          const reproducedPage = await context.newPage();
          await reproducedPage.goto(`${serverEvidence.base}/css/style.css`);
          reproduced = await decode(reproducedPage, frame.body, row.visibleKeyText);
          delta = gridDistance(imageRows.find((entry) => entry.id === scenario.id).grid, reproduced.grid);
        }
        check(`${scenario.id} re-rendered JPEG is byte-identical or within a strict subpixel-grid tolerance`,
          exactBytes || (delta < 0.75 && reproduced.keyTextInk.every((entry) => entry.pass)),
          { delivered: row.sha256, reproduced: sha(frame.body), exactBytes, meanAbsoluteGridDelta: delta });
        check(`${scenario.id} normalized UI hash, scene evidence and all canvas hashes reproduce exactly`,
          normalizedUiHash(frame.state, row.url) === row.uiHash
          && json(normalizeEvidenceOrigin(finalEvidence, new URL(row.url).origin)) === json(row.sceneEvidence)
          && json(frame.state.canvasHashes) === json(row.canvasHashes), {
            uiHash: normalizedUiHash(frame.state, row.url), expectedUiHash: row.uiHash,
            canvasHashes: frame.state.canvasHashes, expectedCanvasHashes: row.canvasHashes,
          });
        check(`${scenario.id} final path/hash/camera/selection/section state matches manifest`,
          new URL(frame.state.url).pathname === new URL(row.url).pathname && frame.state.urlHash === row.urlHash
          && json(frame.state.camera) === json(row.camera) && json(frame.state.selection) === json(row.selection)
          && frame.state.citySection === row.citySection && frame.state.pediaPage === row.pediaPage
          && frame.state.report === row.report && frame.state.advisor === row.advisor);
        reproductionRows.push({ id: scenario.id, exactBytes, reproducedSha256: sha(frame.body), meanAbsoluteGridDelta: delta,
          reproductionMethod: exactBytes ? "byte-identical JPEG" : "exact normalized UI/scene/canvas state plus 40x25 RGB-grid delta < 0.75 and decoded key-text ink",
          reproducedUiHash: normalizedUiHash(frame.state, row.url), sceneFingerprint: sha(json({ id: scenario.id, evidence: finalEvidence, canvasHashes: frame.state.canvasHashes })) });
      }
      check(`${scenario.id} independent reproduction has zero console/page/request/external errors`,
        watch.consoleErrors.length === 0 && watch.pageErrors.length === 0 && watch.failedRequests.length === 0 && watch.externalRequests.length === 0, watch);
    } catch (error) {
      const debug = await page.evaluate(() => ({
        url: location.href, hash: location.hash, mode: window.__app?.mode || null,
        advisor: window.__app?.advisors?.current || null,
        dataStatus: window.__app ? { ...window.__app.dataStatus } : null,
        explorer: Boolean(document.querySelector("[data-explorer]")),
        chart: Boolean(document.querySelector("[data-explorer-chart]")),
        text: document.body.innerText.slice(-3000),
      })).catch((debugError) => ({ debugError: String(debugError) }));
      throw new Error(`${String(error?.stack || error)}\nscene debug: ${json({ debug, watch })}`);
    } finally {
      await context.close();
    }
  }
  check("20 independently reproduced scene fingerprints are distinct", new Set(reproductionRows.map((row) => row.sceneFingerprint)).size === 20);
  check("all 20 reproduced scenes use exact bytes or a recorded strict tolerance, with only one live-performance dynamic scene",
    reproductionRows.length === 20
    && reproductionRows.every((row) => row.exactBytes || Number.isFinite(row.meanAbsoluteGridDelta))
    && reproductionRows.filter((row) => row.dynamicReason).length === 1
    && reproductionRows.filter((row) => !row.exactBytes && !row.dynamicReason).every((row) => row.meanAbsoluteGridDelta < 0.75),
  { exactBytes: reproductionRows.filter((row) => row.exactBytes).length,
    subpixelTolerance: reproductionRows.filter((row) => !row.exactBytes && !row.dynamicReason).map((row) => ({ id: row.id, delta: row.meanAbsoluteGridDelta })) });
  const productionAfter = await productionHashes();
  check("independent audit leaves every production JSON byte-identical", json(productionAfter) === json(production));
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await stopLocalServer(serverEvidence?.server);
  const report = {
    schema: "chinaciv-final-showcase-independent-audit-v1", pass: !failure, sourceHead: SOURCE_HEAD,
    auditProcessId: process.pid, captureProcessId: manifest.captureProcessId,
    auditChromiumProcessId, captureChromiumProcessId: manifest.chromiumProcessId,
    independentChromiumProcess: Number.isInteger(auditChromiumProcessId) && auditChromiumProcessId !== manifest.chromiumProcessId,
    directory, resultPath, generatedAt: new Date().toISOString(),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    failure, results, images: imageRows.map((row) => ({ ...row, grid: undefined })), reproductions: reproductionRows,
    totalJpegBytes: imageRows.reduce((sum, row) => sum + row.bytes, 0),
    methods: {
      file: "fresh disk reads; SHA-256, JPEG SOI/EOI, bytes and size gates",
      decode: "second Chromium process Image.decode + Canvas RGBA readback; full-pixel SHA, colours, variance, range, nonblank and key-text-region ink",
      distinctness: "20 full-pixel hashes, 20 manifest UI hashes, 20 independent scene fingerprints and all 190 pairwise 40x25 RGB-grid distances",
      state: "fresh local HTTP and independent native/debug-entry reproduction of every scene; exact JPEG bytes are required where deterministic, otherwise exact normalized UI/scene/Canvas hashes plus a strict subpixel-grid tolerance and key-text ink are required; live performance diagnostics use a separately documented tolerance",
      boundaries: "No OCR or public-map compliance claim. Visible text is authenticated by independent live DOM assertions, exact normalized UI/scene state, decoded key-text-region ink and byte-exact or strictly tolerant image reproduction.",
    },
  };
  await mkdir(path.dirname(resultPath), { recursive: true });
  await writeFile(resultPath, json(report) + "\n");
  console.log(`Final showcase independent audit: ${report.passed}/${report.assertions}; ${imageRows.length} JPEG; ${failure ? "FAIL" : "PASS"}`);
}

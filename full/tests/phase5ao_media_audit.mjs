import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5ao"));
const reportPath = path.join(OUT, "phase5ao-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5ao-desktop-nanjing-resources.jpg", "phase5ao-mobile-390-resource-map.jpg"];
const dimensions = { [expected[0]]: [1440, 900], [expected[1]]: [390, 844] };
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [];
let browser = null, failure = null;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const decoder = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name)), hash = sha(body);
    const saved = report.jpeg?.find((row) => row.file === name), frame = report.finalFrames?.find((row) => row.file === name);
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is a double-captured quality-90 asserted Nanjing Resources frame`
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash && row.evidence?.frameHash === frame?.frameHash && row.evidence?.uiHash === frame?.uiHash);
    const size = dimensions[name];
    const contentPass = frame?.state?.city === report.stableIds?.nanjing && frame.state.active === "resources" && frame.state.resourceCount === 6
      && frame.state.rows.length === 6 && frame.state.rows.every((row) => row.cell === 8635) && frame.state.scrollWidth <= frame.state.width;
    const pass = body.length > 10000 && body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9
      && saved?.sha256 === hash && saved.bytes === body.length && saved.quality === 90 && frame?.jpegSha256 === hash && frame.bytes === body.length
      && captureProof && contentPass && decoded.width === size[0] && decoded.height === size[1]
      && decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && frame.mapDataLength > 10000;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof), contentPass: Boolean(contentPass), decoded, pass });
  }
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  await browser?.close();
}
const browserPass = report.pass === true && report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const result = {
  phase: "Phase 5AO", report: reportPath, browser: report.browser, auditBrowser: browser?.version() || null,
  independentChromiumProcess: true, captureProcessId: report.processId, auditProcessId: process.pid,
  browserAssertions: report.assertions, browserPass, productionSha256: report.productionSha256,
  distinctFinalJPEG: new Set(results.map((row) => row.sha256)).size === expected.length,
  distinctDecodedPixels: new Set(results.map((row) => row.decoded.fingerprint)).size === expected.length,
  distinctMapFrames: new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length,
  distinctUIStates: new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length, failure,
  pass: !failure && browserPass && browser?.version().startsWith("149.") && report.processId !== process.pid
    && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.productionJsonOverridden === false
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && results.length === 2 && results.every((row) => row.pass)
    && new Set(results.map((row) => row.sha256)).size === 2 && new Set(results.map((row) => row.decoded.fingerprint)).size === 2
    && new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === 2 && new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === 2,
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ao-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

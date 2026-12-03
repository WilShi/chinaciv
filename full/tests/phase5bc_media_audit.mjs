import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5bc"));
const reportPath = path.join(OUT, "phase5bc-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5bc-desktop-nanjing-citizens.jpg", "phase5bc-mobile-shanghai-null.jpg"];
const dimensions = { [expected[0]]: [1440, 900], [expected[1]]: [390, 844] };
const results = [], decodedFingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser = null, failure = null, auditBrowser = null;
const category = (state, group, key) => state.groups?.find((row) => row.key === group)?.categories.find((row) => row.key === key);

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  auditBrowser = browser.version();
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
    decodedFingerprints.push(decoded.fingerprint);
    const state = frame?.state, desktop = name === expected[0];
    const selected = desktop ? category(state, "education", "education_college") : category(state, "education", "education_doctorate");
    const contentPass = state?.mode === "city" && state.active === "citizens" && state.optionalState === "ready"
      && state.city === (desktop ? report.stableIds?.nanjing : report.stableIds?.shanghai)
      && state.province === (desktop ? "320000" : "310000") && state.scrollWidth <= state.width
      && state.groups?.map((row) => row.key).join(",") === "age,education,migration"
      && selected?.pressed === "true" && state.groups.find((row) => row.key === "education")?.activeKey === selected?.key
      && (desktop ? selected?.count === 8187482 && selected?.nationalCount === 112303002 && state.nulls === 0 && state.tables === 3
        : selected?.count === 134088 && selected?.nationalCount === 1277349 && state.nulls === 1 && state.tables === 2
          && state.groups.find((row) => row.key === "age")?.status === "null"
          && state.groups.find((row) => row.key === "age")?.categories.length === 0);
    const size = dimensions[name];
    const pass = body.length > 10000 && body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9
      && saved?.sha256 === hash && saved.bytes === body.length && saved.quality === 90
      && frame?.jpegSha256 === hash && frame.bytes === body.length && frame.quality === 90 && contentPass
      && decoded.width === size[0] && decoded.height === size[1] && decoded.width === frame.width && decoded.height === frame.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && frame.mapDataLength > 10000;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      contentPass: Boolean(contentPass), decoded, pass: Boolean(pass) });
  }
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  await browser?.close();
}
const browserPass = report.pass === true && report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const jpegFiles = (await readdir(OUT)).filter((name) => /^phase5bc.*\.jpe?g$/i.test(name));
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctMapFrames = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const result = {
  phase: "Phase 5BC", report: reportPath, browser: report.browser, auditBrowser,
  independentChromiumProcess: true, captureProcessId: report.processId, auditProcessId: process.pid,
  browserAssertions: report.assertions, browserPass, productionSha256: report.productionSha256,
  jpegFiles, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctMapFrames, distinctUIStates,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length, failure,
  pass: !failure && browserPass && auditBrowser?.startsWith("149.") && report.processId !== process.pid
    && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.productionFilesOverridden === false
    && report.screenshotsTakenBeforeAllAssertions === false && report.jpegWrittenOnlyAfterAllAssertionsPassed === true
    && jpegFiles.length === 2 && jpegFiles.every((name) => expected.includes(name))
    && results.length === 2 && results.every((row) => row.pass) && distinctJPEG && distinctDecodedPixels && distinctMapFrames && distinctUIStates,
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5bc-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

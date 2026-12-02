import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aj");
const report = JSON.parse(await readFile(path.join(OUT, "phase5aj-browser-report.json"), "utf8"));
const history = JSON.parse(await readFile(path.join(OUT, "phase5aj-history-report.json"), "utf8"));
const entries = JSON.parse(await readFile(path.join(OUT, "phase5aj-entry-point-report.json"), "utf8"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], decodedFingerprints = [];
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();
try {
  const page = await browser.newPage();
  for (const frame of report.finalFrames || []) {
    const body = await readFile(path.join(report.mediaDirectory, frame.file));
    const hash = sha(body), saved = report.jpeg?.find((row) => row.file === frame.file);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, count = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; count++;
        min = Math.min(min, value); max = Math.max(max, value);
        for (let channel = 0; channel < 3; channel++) fingerprint = Math.imul(fingerprint ^ pixels[i + channel], 16777619) >>> 0;
      }
      const mean = sum / count;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / count - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    decodedFingerprints.push(decoded.fingerprint);
    const captureProof = report.results?.some((row) => row.pass && row.name === `${frame.file} is a stable asserted final-state/final-frame quality-90 JPEG`
      && row.evidence?.uiHash === frame.uiHash && row.evidence?.frameHash === frame.frameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const requiredTextPass = frame.requiredText.length > 0 && frame.requiredText.every((text) => frame.state.visibleText.includes(text)) && frame.state.requiredTextPresent;
    const dimensionsPass = decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.width === Math.round(frame.state.width * frame.state.dpr) && decoded.height === Math.round(frame.state.height * frame.state.dpr);
    const pixelPass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    const state = frame.state;
    const urlPage = new URLSearchParams(state.hash.slice(1)).get("page");
    const statePass = state.open && state.page === urlPage && state.activeNav === state.page && state.focus.inside
      && state.scrollWidth <= state.width && state.close.top >= 0 && state.close.right <= state.width
      && ((frame.kind === "desktop-sources" && state.page === "sources" && state.width === 1440)
        || (frame.kind === "desktop-lenses" && state.page === "lenses" && state.width === 1440)
        || (frame.kind === "mobile-resources" && state.page === "resources" && state.width === 390 && state.height === 844)
        || (frame.kind === "cityview-yields-history-focus" && state.page === "yields" && state.city === "ne-1159151385"
          && state.cityAdcode === "320100" && state.mode === "city" && state.history > 1));
    const pass = saved?.sha256 === hash && saved.bytes === body.length && saved.quality === 90 && frame.jpegSha256 === hash && frame.quality === 90
      && captureProof && requiredTextPass && dimensionsPass && pixelPass && statePass;
    results.push({ file: frame.file, kind: frame.kind, bytes: body.length, sha256: hash, quality: frame.quality,
      finalStateMatchesJPEG: Boolean(captureProof), requiredTextPass, dimensionsPass, pixelPass, statePass, decoded, pass });
  }
} finally {
  await browser.close();
}
const expectedKinds = ["desktop-sources", "desktop-lenses", "mobile-resources", "cityview-yields-history-focus"];
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === 4;
const distinctDecodedPixels = new Set(decodedFingerprints).size === 4;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === 4;
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 115 && report.passed === 115;
const result = {
  phase: "Phase 5AJ", report: path.join(OUT, "phase5aj-browser-report.json"), browser: report.browser, auditBrowser,
  independentChromiumProcess: true, browserAssertions: report.assertions, browserPass,
  historyPass: history.pass === true && history.results?.length === 20,
  entryPointPass: entries.pass === true && entries.results?.length === 7,
  distinctJPEG, distinctDecodedPixels, distinctUIStates,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && history.pass === true && history.results?.length === 20 && entries.pass === true && entries.results?.length === 7
    && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.jpegWrittenOnlyAfterAllAssertionsPassed === true
    && expectedKinds.every((kind) => report.finalFrames?.some((frame) => frame.kind === kind))
    && distinctJPEG && distinctDecodedPixels && distinctUIStates && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5aj-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ phase: result.phase, pass: result.pass, browserPass, assertions: result.assertions, passed: result.passed,
  distinctJPEG, distinctDecodedPixels, distinctUIStates,
  images: results.map((row) => ({ file: row.file, bytes: row.bytes, sha256: row.sha256, dimensions: [row.decoded.width, row.decoded.height], kind: row.kind })) }, null, 2));
if (!result.pass) process.exitCode = 1;

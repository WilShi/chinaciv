import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ar");
const report = JSON.parse(await readFile(path.join(OUT, "phase5ar-browser-report.json"), "utf8"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();
const results = [], fingerprints = [];

try {
  const page = await browser.newPage();
  for (const frame of report.finalFrames || []) {
    const body = await readFile(path.join(report.mediaDirectory, frame.file)), hash = sha(body);
    const saved = report.jpeg.find((row) => row.file === frame.file);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, count = 0, min = 255, max = 0, nonblank = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; count++;
        min = Math.min(min, value); max = Math.max(max, value); if (value > 2) nonblank++;
        for (let c = 0; c < 3; c++) fingerprint = Math.imul(fingerprint ^ pixels[i + c], 16777619) >>> 0;
      }
      const mean = sum / count;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / count - mean * mean, range: max - min, nonblank, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    fingerprints.push(decoded.fingerprint);
    const captureProof = report.results.some((row) => row.pass && row.name === `${frame.file} is the asserted final frame at JPEG quality 90`
      && row.evidence?.first === hash && row.evidence?.second === hash && row.evidence?.uiHash === frame.uiHash && row.evidence?.frameHash === frame.frameHash);
    const dimensionsPass = decoded.width === frame.width && decoded.height === frame.height
      && ((frame.kind.startsWith("desktop") && decoded.width === 1440 && decoded.height === 900)
        || (frame.kind.startsWith("mobile") && decoded.width === 390 && decoded.height === 844));
    const pixelPass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && decoded.nonblank > 1000;
    const coveragePass = frame.kind.startsWith("desktop")
      ? frame.state.selectedAdmin === "320100" && frame.state.canvasAdmin === "320100" && frame.state.level === "prefectures" && frame.state.query === "南京市"
      : frame.state.selectedAdmin === "110101" && frame.state.canvasAdmin === "110101" && frame.state.level === "counties"
        && frame.state.query === "110101" && !frame.state.columns.includes("population") && frame.state.scrollWidth <= 390;
    const pass = saved?.sha256 === hash && saved.bytes === body.length && frame.jpegSha256 === hash && frame.quality === 90
      && captureProof && dimensionsPass && pixelPass && coveragePass;
    results.push({ file: frame.file, bytes: body.length, sha256: hash, quality: frame.quality,
      captureProof, dimensionsPass, pixelPass, coveragePass, decoded, pass });
  }
} finally {
  await browser.close();
}

const browserPass = report.pass === true && report.failed === 0 && report.assertions === report.passed;
const pass = browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
  && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && results.length === 2 && results.every((row) => row.pass)
  && new Set(results.map((row) => row.sha256)).size === 2 && new Set(fingerprints).size === 2
  && results.some((row) => row.file.includes("desktop")) && results.some((row) => row.file.includes("mobile"));
const audit = { phase: "Phase 5AR", browser: report.browser, auditBrowser, independentChromiumProcess: true,
  browserAssertions: report.assertions, browserPass, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length, pass, results };
await writeFile(path.join(OUT, "phase5ar-media-audit.json"), JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ phase: audit.phase, pass, browserPass, assertions: audit.assertions, passed: audit.passed,
  images: results.map((row) => ({ file: row.file, bytes: row.bytes, sha256: row.sha256,
    dimensions: [row.decoded.width, row.decoded.height], uniqueColors: row.decoded.uniqueColors, variance: row.decoded.variance })) }, null, 2));
if (!pass) process.exitCode = 1;

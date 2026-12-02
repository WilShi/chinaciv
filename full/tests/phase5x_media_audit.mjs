// Independent Chromium read-back audit for the four gated Phase 5X final-frame JPEGs.
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5x");
const reportPath = path.join(OUT, "phase5x-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5x-desktop-numeric.jpg", "phase5x-desktop-categorical.jpg", "phase5x-mobile-touch.jpg", "phase5x-advisor-band.jpg"];
const expectedDimensions = {
  "phase5x-desktop-numeric.jpg": [1440, 900], "phase5x-desktop-categorical.jpg": [1440, 900],
  "phase5x-mobile-touch.jpg": [390, 844], "phase5x-advisor-band.jpg": [1440, 900],
};
const results = [];
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = createHash("sha256").update(body).digest("hex");
    const saved = report.jpeg?.find((row) => row.file === name);
    const frame = report.finalFrames?.find((row) => row.file === name);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++; min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min };
    }, body.toString("base64"));
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the stable final frame at JPEG quality 90`
      && row.evidence?.frameHash === frame?.frameHash && row.evidence?.minimapFrameHash === frame?.minimapFrameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const dimensions = expectedDimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && decoded.width === dimensions[0]
      && decoded.height === dimensions[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, minimapFrameSha256: frame?.minimapFrameHash ?? null,
      finalFrameMatchesJPEG: Boolean(captureProof), decoded, pass });
  }
} finally {
  await browser.close();
}
const pixelGroups = ["numeric", "categorical", "advisor", "touch"].map((name) => {
  const evidence = report.pixelEvidence?.[name];
  const pass = Boolean(evidence) && evidence.before.mapSha256 !== evidence.selected.mapSha256
    && evidence.before.minimapSha256 !== evidence.selected.minimapSha256
    && evidence.before.mapSha256 === evidence.cleared.mapSha256
    && evidence.before.minimapSha256 === evidence.cleared.minimapSha256;
  return { name, pass, evidence };
});
const edge = report.pixelEvidence?.numeric?.edge;
const edgePass = Boolean(edge) && edge.inBandDim === 0 && edge.outOfBandDim === 1 && edge.delta > 20
  && edge.rgb[0] > 150 && edge.rgb[1] > 120 && edge.rgb[0] > edge.rgb[2] + 30;
const browserPass = report.assertions === 80 && report.passed === 80 && report.failed === 0;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const result = {
  phase: "Phase 5X", report: reportPath, browser: report.browser, browserAssertions: report.assertions,
  browserPass, distinctFinalJPEG: distinctJPEG, pixelGroups, edgePass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && edgePass
    && pixelGroups.every((row) => row.pass) && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5x-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

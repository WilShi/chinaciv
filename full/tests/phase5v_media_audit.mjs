// Independent Chromium read-back audit for four gated Phase 5V final-frame JPEGs.
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress");
const reportPath = path.join(OUT, "phase5v-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5v-tianjin-hebei-desktop.jpg", "phase5v-tianjin-cityview.jpg", "phase5v-mobile-landcover.jpg", "phase5v-mobile-tianjin.jpg"];
const expectedDimensions = { [expected[0]]: [1440, 900], [expected[1]]: [1440, 900], [expected[2]]: [390, 844], [expected[3]]: [390, 844] };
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the stable final frame at JPEG quality 90` && row.evidence?.frameHash === frame?.frameHash && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const dimensions = expectedDimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && decoded.width === dimensions[0] && decoded.height === dimensions[1] && decoded.width === frame?.width && decoded.height === frame?.height && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null, finalFrameSha256: frame?.frameHash ?? null, finalFrameMatchesJPEG: !!captureProof, decoded, pass });
  }
} finally {
  await browser.close();
}
const browserPass = report.passed === 71 && report.failed === 0 && report.assertions === 71 && report.assertionInventoryPreserved === true;
const result = {
  phase: "Phase 5V", report: reportPath, browserAssertions: report.assertions,
  browserPassed: browserPass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5v-jpeg-validation.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

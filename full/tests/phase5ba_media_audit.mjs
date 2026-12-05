import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ba");
async function authenticBaseline(file) {
  const output = path.join(OUT, file);
  try {
    return await readFile(output);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const bytes = await readFile(path.join(ROOT, "tests/fixtures", file));
    await mkdir(OUT, { recursive: true });
    await writeFile(output, bytes);
    return bytes;
  }
}
const report = JSON.parse(await readFile(path.join(OUT, "phase5ba-browser-report.json"), "utf8"));
const beforeText = await authenticBaseline("phase5ba-before-report.json");
const before = JSON.parse(beforeText.toString("utf8"));
const expected = ["phase5ba-desktop-encoding-cities.jpg", "phase5ba-mobile-390-shanghai.jpg"];
const results = [], fingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser = null, failure = null;

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(report.mediaDirectory, name));
    const hash = sha(body), frame = report.finalFrames.find((item) => item.file === name), saved = report.jpeg.find((item) => item.file === name);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, count = 0, min = 255, max = 0, nonblank = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 16) {
        const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2], value = (red + green + blue) / 3;
        colors.add(`${red},${green},${blue}`); sum += value; square += value * value; count++;
        min = Math.min(min, value); max = Math.max(max, value); if (value > 2) nonblank++;
        for (let channel = 0; channel < 3; channel++) fingerprint = Math.imul(fingerprint ^ pixels[i + channel], 16777619) >>> 0;
      }
      const mean = sum / count;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / count - mean * mean, range: max - min, nonblank, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    fingerprints.push(decoded.fingerprint);
    const captureProof = report.results.some((row) => row.pass && row.name === `${name} is a double-captured quality-90 final-state/final-frame JPEG`
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash && row.evidence?.uiHash === frame.uiHash
      && row.evidence?.frameHash === frame.frameHash && row.evidence?.chartHash === frame.chartHash);
    const state = frame.state, chart = state.chart;
    const dimensionsPass = decoded.width === frame.width && decoded.height === frame.height
      && ((frame.scenario === "desktopEncodingCities" && decoded.width === 1440 && decoded.height === 900)
        || (frame.scenario === "mobileShanghaiEncoding" && decoded.width === 390 && decoded.height === 844));
    const coveragePass = frame.scenario === "desktopEncodingCities"
      ? state.level === "cities" && chart.x === "scalerank" && chart.y === "population" && chart.scale === "log"
        && chart.size === "official_students" && chart.colour === "official_gdp" && chart.total === 80 && chart.points === 78
        && chart.sizeMissing > 0 && chart.colourMissing > 0 && chart.legends.length === 2
        && chart.exclusions.includes("横轴 0 共 2 条、负数 0 条") && chart.inViewport && state.scrollWidth <= 1440
      : state.level === "cities" && state.query === " ＳＨＡＮＧＨＡＩ， " && chart.x === "scalerank" && chart.y === "official_gdp"
        && chart.scale === "linear" && chart.size === "scalerank" && chart.colour === "official_gdp"
        && chart.status === "single" && chart.total === 1 && chart.points === 1 && chart.legends.length === 2
        && state.selectedCity === "ne-1159151605" && chart.inViewport && state.scrollWidth <= 390;
    const chartFramePass = sha(chart.png) === frame.chartHash && chart.png.startsWith("data:image/png;base64,") && chart.png.length > 5000
      && sha(state.map) === frame.frameHash && state.map.length > 10000;
    const pixelPass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && body.at(-2) === 0xff && body.at(-1) === 0xd9
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && decoded.nonblank > 1000;
    const pass = saved?.sha256 === hash && saved.bytes === body.length && saved.quality === 90
      && frame.jpegSha256 === hash && frame.bytes === body.length && frame.quality === 90
      && captureProof && dimensionsPass && coveragePass && chartFramePass && pixelPass;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame.quality, captureProof, dimensionsPass,
      coveragePass, chartFramePass, pixelPass, chartSha256: frame.chartHash, mapSha256: frame.frameHash, decoded, pass });
  }
} catch (error) {
  failure = String(error?.stack || error); console.error(failure);
} finally {
  await browser?.close();
}

const browserPass = report.pass === true && report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const pass = !failure && browserPass && before.pass === true && before.mode === "before"
  && before.baseline === "481635a655cf29d088dac30de25d9cb3f470b6a2" && before.assertions === 8 && before.passed === 8 && before.failed === 0
  && sha(beforeText) === "7167141bb307c97cf2da209366954e57ab67cdfd9c1358d197774724667d63d3"
  && report.beforeSha256 === sha(beforeText) && report.beforeCsvSha256 === "cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b"
  && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.externalRequests.length === 0
  && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && report.processId !== process.pid
  && results.length === 2 && results.every((row) => row.pass)
  && new Set(results.map((row) => row.sha256)).size === 2 && new Set(fingerprints).size === 2
  && new Set(report.finalFrames.map((frame) => frame.chartHash)).size === 2;
const audit = {
  phase: "Phase 5BA", browser: report.browser, auditBrowser: browser?.version() || null,
  independentChromiumProcess: true, captureProcessId: report.processId, auditProcessId: process.pid,
  browserAssertions: report.assertions, browserPass, beforePass: before.pass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length, failure, pass, results,
};
await writeFile(path.join(OUT, "phase5ba-media-audit.json"), JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ phase: audit.phase, pass, browserPass, assertions: audit.assertions, passed: audit.passed,
  images: results.map((row) => ({ file: row.file, bytes: row.bytes, sha256: row.sha256,
    dimensions: [row.decoded.width, row.decoded.height], uniqueColors: row.decoded.uniqueColors, variance: row.decoded.variance })) }, null, 2));
if (!pass) process.exitCode = 1;

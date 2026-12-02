import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ac");
const reportPath = path.join(OUT, "browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5ac-desktop-landcover.jpg", "phase5ac-desktop-cityview.jpg", "phase5ac-mobile-geometry.jpg", "phase5ac-mobile-cityview.jpg"];
const dimensions = { [expected[0]]: [1440, 900], [expected[1]]: [1440, 900], [expected[2]]: [390, 844], [expected[3]]: [390, 844] };
const results = [], decodedFingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();
try {
  const page = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = sha(body);
    const saved = report.jpeg?.find((row) => row.file === name);
    const frame = report.finalFrames?.find((row) => row.file === name);
    const decoded = await page.evaluate(async (base64) => {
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted UI/map frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.frameHash === frame?.frameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const stableProof = report.results?.some((row) => row.pass && row.name === `${name} reaches a stable asserted final frame`);
    const size = dimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && stableProof
      && decoded.width === size[0] && decoded.height === size[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof && stableProof), decoded, pass });
  }
} finally {
  await browser.close();
}

const frames = new Map(report.finalFrames?.map((frame) => [frame.file, frame]));
const desktopLandcover = frames.get(expected[0])?.state, desktopCity = frames.get(expected[1])?.state;
const mobileGeometry = frames.get(expected[2])?.state, mobileCity = frames.get(expected[3])?.state;
const contentChecks = [
  { file: expected[0], pass: desktopLandcover?.width === 1440 && desktopLandcover.height === 900
    && desktopLandcover.mode === "advisor" && desktopLandcover.lens === "landcover_tree_share"
    && desktopLandcover.landAdvisor === "true" && desktopLandcover.city === null && desktopLandcover.scrollWidth <= 1440 },
  { file: expected[1], pass: desktopCity?.width === 1440 && desktopCity.height === 900 && desktopCity.mode === "city"
    && desktopCity.city === "ne-1159151385" && desktopCity.cityAdcode === "320100"
    && desktopCity.landcover?.id === "ne-1159151385" && desktopCity.landcover.cell === "8635"
    && desktopCity.landcover.valid === "35721" && desktopCity.scrollWidth <= 1440 },
  { file: expected[2], pass: mobileGeometry?.width === 390 && mobileGeometry.height === 844 && mobileGeometry.mode === null
    && mobileGeometry.admin === "320100" && mobileGeometry.adminLevel === "prefecture" && mobileGeometry.mapAdmin === "320100"
    && mobileGeometry.city === null && mobileGeometry.scrollWidth <= 390 },
  { file: expected[3], pass: mobileCity?.width === 390 && mobileCity.height === 844 && mobileCity.mode === "city"
    && mobileCity.city === "ne-1159149925" && mobileCity.cityAdcode === "330200"
    && mobileCity.landcover?.id === "ne-1159149925" && mobileCity.landcover.cell === "9373"
    && mobileCity.landcover.valid === "34859" && mobileCity.scrollWidth <= 390 },
];
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 250 && report.passed === 250;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctMapFrames = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const result = {
  phase: "Phase 5AC", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, assertionInventoryPreserved: browserPass,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctMapFrames, distinctUIStates,
  contentChecks, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctMapFrames && distinctUIStates
    && contentChecks.every((row) => row.pass) && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ac-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5af");
const reportPath = path.join(OUT, "phase5af-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = [
  "phase5af-desktop-lens-selection.jpg", "phase5af-desktop-advisor-layers.jpg",
  "phase5af-desktop-cityview-section.jpg", "phase5af-mobile-history.jpg",
];
const dimensions = Object.fromEntries(expected.map((name, index) => [name, index < 3 ? [1440, 900] : [390, 844]]));
const results = [], decodedFingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();
try {
  const page = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = sha(body), saved = report.jpeg?.find((row) => row.file === name), frame = report.finalFrames?.find((row) => row.file === name);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 4) {
        fingerprint = Math.imul(fingerprint ^ pixels[i], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ pixels[i + 1], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ pixels[i + 2], 16777619) >>> 0;
      }
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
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
    const state = frame?.state, onLayers = state?.layers.filter((layer) => layer.on).map((layer) => layer.id).join(",");
    const dockInBounds = !state?.dock || (state.dock.left >= 0 && state.dock.right <= state.width && state.dock.top >= 0 && state.dock.bottom <= state.height);
    const contentPass = name === expected[0] ? state?.kind === "desktop-lens-selection" && state.width === 1440 && state.height === 900
        && state.lens === "gdp" && state.city === "ne-1159151385" && state.mode === null && state.hash.includes("lens=gdp")
        && state.hash.includes("city=ne-1159151385") && state.scrollWidth <= 1440
      : name === expected[1] ? state?.kind === "desktop-advisor-layers" && state.mode === "advisor" && state.advisor === "energy"
        && state.filter?.types.join(",") === "wind" && state.filter.min === 1000 && state.checked.join(",") === "wind" && state.minimum === "1000"
        && onLayers === "roads,rail" && state.hash.includes("filter=wind%401000") && state.hash.includes("layers=roads%2Crail") && dockInBounds
      : name === expected[2] ? state?.kind === "desktop-cityview-section" && state.mode === "city" && state.city === "ne-1159151385"
        && state.section === "landcover" && state.landcover?.id === "ne-1159151385" && state.landcover.cell === "8635"
        && state.landcover.valid === "35721" && state.hash.includes("view=city") && state.hash.includes("section=landcover") && dockInBounds
      : state?.kind === "mobile-history" && state.width === 390 && state.height === 844 && state.mode === "city"
        && state.city === "ne-1159151385" && state.section === "landcover" && state.landcover?.valid === "35721"
        && state.hash.includes("section=landcover") && state.scrollWidth <= 390 && dockInBounds;
    const size = dimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && stableProof && contentPass
      && decoded.width === size[0] && decoded.height === size[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof && stableProof), contentPass, decoded, pass });
  }
} finally {
  await browser.close();
}
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 107 && report.passed === 107;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const distinctMapStates = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const pixelPass = report.pixelEvidence?.lens?.terrain !== report.pixelEvidence?.lens?.gdp
  && report.pixelEvidence?.layers?.combination !== report.pixelEvidence?.layers?.none;
const result = {
  phase: "Phase 5AF", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, assertionInventoryPreserved: browserPass,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctMapStates, pixelPass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctMapStates && pixelPass
    && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5af-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

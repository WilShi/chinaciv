import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5ae");
const reportPath = path.join(OUT, "phase5ae-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = [
  "phase5ae-desktop-help.jpg", "phase5ae-desktop-lens-minimap.jpg",
  "phase5ae-mobile-minimap.jpg", "phase5ae-desktop-layered-close.jpg",
];
const expectedDimensions = {
  "phase5ae-desktop-help.jpg": [1440, 900], "phase5ae-desktop-lens-minimap.jpg": [1440, 900],
  "phase5ae-mobile-minimap.jpg": [390, 844], "phase5ae-desktop-layered-close.jpg": [1440, 900],
};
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted UI/main-map/minimap frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.frameHash === frame?.frameHash
      && row.evidence?.minimapFrameHash === frame?.minimapFrameHash && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const stableProof = report.results?.some((row) => row.pass && row.name === `${name} reaches a stable asserted final frame`);
    const dimensions = expectedDimensions[name], state = frame?.state;
    const contentPass = name === expected[0] ? state?.kind === "help" && state.help.open && state.help.text.includes("手机小地图按钮")
        && state.help.text.includes("显示或隐藏资源图层") && state.help.text.includes("回到全国视图") && state.help.text.includes("双指")
      : name === expected[1] ? state?.kind === "lens-minimap" && state.lens === "gdp" && !state.help.open && !state.pedia
        && state.minimap.display !== "none" && Boolean(frame.frameHash) && Boolean(frame.minimapFrameHash)
      : name === expected[2] ? state?.kind === "mobile-minimap" && state.width === 390 && state.height === 844
        && state.minimap.display !== "none" && state.minimap.pressed === "true" && state.minimap.label === "隐藏小地图"
        && !state.help.open && state.scrollWidth <= 390
      : state?.kind === "layered-close" && !state.help.open && state.pedia && !state.share && !state.search
        && !state.report && !state.lensPicker && !state.mapMenu;
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && stableProof && contentPass
      && decoded.width === dimensions[0] && decoded.height === dimensions[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, minimapFrameSha256: frame?.minimapFrameHash ?? null,
      uiSha256: frame?.uiHash ?? null, finalStateMatchesJPEG: Boolean(captureProof && stableProof), contentPass, decoded, pass });
  }
} finally {
  await browser.close();
}
const lensPixels = report.pixelEvidence?.lens;
const lensPixelPass = Boolean(lensPixels) && lensPixels.terrain.mapSha256 !== lensPixels.gdp.mapSha256
  && lensPixels.terrain.minimapSha256 !== lensPixels.gdp.minimapSha256;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const result = {
  phase: "Phase 5AE", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass: report.pass === true && report.failed === 0,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctUIStates, lensPixelPass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: report.pass === true && report.failed === 0 && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctUIStates && lensPixelPass
    && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ae-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

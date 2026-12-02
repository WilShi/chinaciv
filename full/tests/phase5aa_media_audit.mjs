import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5aa");
const reportPath = path.join(OUT, "phase5aa-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5aa-desktop-landcover.jpg", "phase5aa-desktop-async-compare.jpg", "phase5aa-portrait-section.jpg", "phase5aa-landscape-section.jpg"];
const dimensions = { [expected[0]]: [1440, 900], [expected[1]]: [1440, 900], [expected[2]]: [390, 844], [expected[3]]: [844, 390] };
const content = {
  [expected[0]]: { city: report.stableIds?.nanjing, section: "landcover", name: "南京" },
  [expected[1]]: { city: report.stableIds?.ningbo, section: "compare", name: "宁波" },
  [expected[2]]: { city: report.stableIds?.nanjing, section: "landcover", name: "南京" },
  [expected[3]]: { city: report.stableIds?.nanjing, section: "landcover", name: "南京" },
};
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted city/section/map frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.frameHash === frame?.frameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const wanted = content[name], state = frame?.state;
    const contentPass = state?.mode === "city" && state.city === wanted.city && state.name === wanted.name
      && state.activeTab === wanted.section && state.visibleSections?.includes(wanted.section)
      && state.nav && state.activeTabRect && state.activeTabRect.left >= state.nav.left - 1 && state.activeTabRect.right <= state.nav.right + 1
      && state.scrollWidth <= state.width && state.optional?.citizens === "ready" && state.optional?.districts === "ready" && state.optional?.landcover === "ready";
    const size = dimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && contentPass && decoded.width === size[0] && decoded.height === size[1]
      && decoded.width === frame?.width && decoded.height === frame?.height && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof), expectedContent: wanted, contentPass: Boolean(contentPass), decoded, pass });
  }
} finally {
  await browser.close();
}

const browserPass = report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctMapFrames = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const result = {
  phase: "Phase 5AA", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels,
  distinctMapFrames, distinctUIStates, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.unexpectedFailedRequests.length === 0
    && report.expectedFaultResponses.length === 2 && report.jpegWrittenOnlyAfterAllAssertionsPassed === true
    && distinctJPEG && distinctDecodedPixels && distinctMapFrames && distinctUIStates && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5aa-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

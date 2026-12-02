import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5ab");
const reportPath = path.join(OUT, "phase5ab-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5ab-desktop-suzhou.jpg", "phase5ab-desktop-shenzhen.jpg", "phase5ab-mobile-search.jpg", "phase5ab-mobile-nanjing-geometry.jpg"];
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted search/entity/map frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.frameHash === frame?.frameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const size = dimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && decoded.width === size[0] && decoded.height === size[1]
      && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof), decoded, pass });
  }
} finally {
  await browser.close();
}

const frames = new Map(report.finalFrames?.map((frame) => [frame.file, frame]));
const suzhou = frames.get(expected[0]), shenzhen = frames.get(expected[1]), mobileSearch = frames.get(expected[2]), mobileGeometry = frames.get(expected[3]);
const cityKeys = (frame) => frame?.state.options.filter((option) => option.key.startsWith("city:")).map((option) => option.key) || [];
const contentChecks = [
  { file: expected[0], pass: suzhou?.state.width === 1440 && suzhou.state.query === "Suzhou" && suzhou.state.expanded === "true"
    && cityKeys(suzhou).join(",") === `city:${report.stableIds?.suzhouAnhui},city:${report.stableIds?.suzhouJiangsu}`
    && suzhou.state.options[0].text.includes("宿州") && suzhou.state.options[0].text.includes("安徽省")
    && suzhou.state.options[1].text.includes("苏州") && suzhou.state.options[1].text.includes("江苏省")
    && suzhou.state.active === "sr-1" && suzhou.state.options[1].selected === "true" && !suzhou.state.box.hidden && Boolean(suzhou.frameHash) },
  { file: expected[1], pass: shenzhen?.state.city === report.stableIds?.shenzhen && shenzhen.state.cityAdcode === "440300"
    && shenzhen.state.panel?.kind === "city" && shenzhen.state.panel.text.includes("深圳") && shenzhen.state.mode == null
    && shenzhen.state.expanded === "false" && shenzhen.state.query === "" && Boolean(shenzhen.frameHash) },
  { file: expected[2], pass: mobileSearch?.state.width === 390 && mobileSearch.state.height === 844 && mobileSearch.state.query === "Suzhou"
    && cityKeys(mobileSearch).join(",") === `city:${report.stableIds?.suzhouAnhui},city:${report.stableIds?.suzhouJiangsu}`
    && mobileSearch.state.expanded === "true" && mobileSearch.state.scrollWidth <= 390 && mobileSearch.state.box.left >= 0
    && mobileSearch.state.box.right <= 390 && !mobileSearch.state.box.hidden && Boolean(mobileSearch.frameHash) },
  { file: expected[3], pass: mobileGeometry?.state.width === 390 && mobileGeometry.state.height === 844
    && mobileGeometry.state.admin === "320100" && mobileGeometry.state.adminLevel === "prefecture" && mobileGeometry.state.mapAdmin === "320100"
    && mobileGeometry.state.city == null && mobileGeometry.state.panel?.kind === "admin-area" && mobileGeometry.state.panel.text.includes("320100")
    && mobileGeometry.state.mode == null && mobileGeometry.state.scrollWidth <= 390 && Boolean(mobileGeometry.frameHash) },
];
const browserPass = report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctMapFrames = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const result = {
  phase: "Phase 5AB", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctMapFrames,
  contentChecks, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.unhandledRejections.length === 0
    && report.failedRequests.length === 0 && report.unexpectedFailedRequests.length === 0 && report.expectedFaultResponses.length === 1
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctMapFrames
    && contentChecks.every((row) => row.pass) && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ab-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

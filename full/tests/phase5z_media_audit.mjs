import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5z");
const reportPath = path.join(OUT, "phase5z-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5z-desktop-nanjing.jpg", "phase5z-desktop-peer.jpg", "phase5z-portrait-sheet.jpg", "phase5z-landscape-dock.jpg"];
const dimensions = { [expected[0]]: [1440, 900], [expected[1]]: [1440, 900], [expected[2]]: [390, 844], [expected[3]]: [844, 390] };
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted final UI and map frame at JPEG quality 90`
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
const nanjing = frames.get(expected[0]), peer = frames.get(expected[1]), portrait = frames.get(expected[2]), landscape = frames.get(expected[3]);
const contentChecks = [
  { file: expected[0], pass: nanjing?.state.mode === "city" && nanjing.state.city === report.stableIds?.nanjing
    && nanjing.state.name === "南京" && nanjing.state.highlight?.join(",") === "8635" && nanjing.state.dock?.right <= 1440 && Boolean(nanjing.frameHash) },
  { file: expected[1], pass: peer?.state.mode === "city" && peer.state.city && peer.state.city !== report.stableIds?.nanjing
    && peer.state.selectedCity === peer.state.city && peer.state.name && peer.frameHash && peer.frameHash !== nanjing?.frameHash },
  { file: expected[2], pass: portrait?.state.width === 390 && portrait.state.height === 844 && portrait.state.city === report.stableIds?.nanjing
    && portrait.state.dock?.height > 400 && portrait.state.dock.left === 0 && portrait.state.dock.right === 390
    && portrait.state.transform === "" && portrait.state.scrollWidth <= 390 && Boolean(portrait.frameHash) },
  { file: expected[3], pass: landscape?.state.width === 844 && landscape.state.height === 390 && landscape.state.city === report.stableIds?.nanjing
    && landscape.state.dock?.width === Math.max(340, Math.round(844 * 0.42)) && landscape.state.dock.right === 844
    && landscape.state.transform === "" && landscape.state.scrollWidth <= 844 && Boolean(landscape.frameHash) },
];
const pixelGroups = ["entry", "peer", "restore"].map((name) => {
  const evidence = report.pixelEvidence?.[name];
  const pass = name === "entry" ? evidence?.before !== evidence?.entered
    : name === "peer" ? evidence?.before !== evidence?.peer
      : evidence?.before === evidence?.restored;
  return { name, pass: Boolean(pass), evidence };
});
const browserPass = report.failed === 0 && report.assertions > 0 && report.passed === report.assertions;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const result = {
  phase: "Phase 5Z", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels,
  contentChecks, pixelGroups, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels
    && contentChecks.every((row) => row.pass) && pixelGroups.every((row) => row.pass)
    && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5z-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

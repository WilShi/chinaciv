import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ad");
const reportPath = path.join(OUT, "phase5ad-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = [
  "phase5ad-desktop-advisor-share.jpg", "phase5ad-desktop-cityview-download.jpg",
  "phase5ad-mobile-clipboard-fallback.jpg", "phase5ad-mobile-final-map.jpg",
];
const dimensions = Object.fromEntries(expected.map((name, index) => [name, index < 2 ? [1440, 900] : [390, 844]]));
const results = [], pngResults = [], decodedFingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();
async function decode(page, body, mime) {
  return page.evaluate(async ({ base64, mime }) => {
    const image = new Image(); image.src = `data:${mime};base64,${base64}`; await image.decode();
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
    const region = (x0, y0, x1, y1) => {
      let hash = 2166136261, nonblank = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const i = (y * canvas.width + x) * 4;
        hash = Math.imul(hash ^ pixels[i], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[i + 1], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[i + 2], 16777619) >>> 0;
        if (pixels[i + 3] && (pixels[i] || pixels[i + 1] || pixels[i + 2])) nonblank++;
      }
      return { hash: hash.toString(16).padStart(8, "0"), nonblank };
    };
    return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
      variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0"),
      map: canvas.width === 1600 && canvas.height === 900 ? region(0, 0, 1600, 782) : null,
      caption: canvas.width === 1600 && canvas.height === 900 ? region(0, 782, 1600, 900) : null };
  }, { base64: body.toString("base64"), mime });
}
try {
  const page = await browser.newPage();
  for (const name of expected) {
    const body = await readFile(path.join(OUT, name));
    const hash = sha(body), saved = report.jpeg?.find((row) => row.file === name), frame = report.finalFrames?.find((row) => row.file === name);
    const decoded = await decode(page, body, "image/jpeg");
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
  for (const saved of report.downloads || []) {
    const body = await readFile(path.join(OUT, saved.file)), hash = sha(body), decoded = await decode(page, body, "image/png");
    const expectedText = saved.key === "advisor" ? ["NBS 年鉴 GDP · 2024", "DataV"]
      : saved.key === "city" ? ["南京", "地理"] : ["南京", "树木覆盖"];
    const statePass = saved.key === "advisor" ? saved.liveState?.lens === "nbs_gdp_2024" && saved.liveState.resources && saved.liveState.mode === "advisor" && saved.liveState.highlight?.cells?.includes(8635)
      : saved.liveState?.city === "ne-1159151385" && saved.liveState.mode === "city"
        && saved.liveState.lens === (saved.key === "city" ? null : "landcover_tree_share");
    const pass = hash === saved.sha256 && body.length === saved.bytes && body.length > 10000
      && body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && body.subarray(12, 16).toString() === "IHDR"
      && body.readUInt32BE(16) === 1600 && body.readUInt32BE(20) === 900 && decoded.width === 1600 && decoded.height === 900
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && decoded.map.nonblank > 1000 && decoded.caption.nonblank > 1000
      && decoded.map.hash === saved.decoded.map.hash && decoded.caption.hash === saved.decoded.caption.hash
      && expectedText.every((text) => saved.captionText.some((line) => line.includes(text))) && statePass
      && report.results.some((row) => row.pass && row.name === `${saved.key} downloaded map pixels exactly match a fresh composition of the same live state`)
      && report.results.some((row) => row.pass && row.name === `${saved.key} download preserves live camera/selection/lens/layers/highlight/cache/final frame`);
    pngResults.push({ key: saved.key, file: saved.file, suggestedFilename: saved.suggestedFilename, bytes: body.length, sha256: hash,
      decoded, captionText: saved.captionText, liveState: saved.liveState, pass });
  }
} finally {
  await browser.close();
}

const frames = new Map(report.finalFrames?.map((frame) => [frame.file, frame]));
const advisor = frames.get(expected[0])?.state, city = frames.get(expected[1])?.state;
const mobileFallback = frames.get(expected[2])?.state, mobileFinal = frames.get(expected[3])?.state;
const shareBounds = (state, width) => state?.share.rect.left >= 0 && state.share.rect.right <= width && state.share.rect.top >= 0 && state.share.rect.bottom <= state.height;
const contentChecks = [
  { file: expected[0], pass: advisor?.width === 1440 && advisor.height === 900 && advisor.mode === "advisor"
    && advisor.lens === "nbs_gdp_2024" && advisor.resources && advisor.highlight.includes(8635) && advisor.share.open
    && !advisor.share.urlVisible && advisor.share.status.includes("已复制") && advisor.scrollWidth <= 1440 && shareBounds(advisor, 1440) },
  { file: expected[1], pass: city?.width === 1440 && city.height === 900 && city.mode === "city" && city.city === "ne-1159151385"
    && city.lens === null && city.hash.includes("section=landcover") && city.landcover?.cell === "8635"
    && city.share.open && city.share.status.includes("chinaciv-geography-nanjing.png") && city.scrollWidth <= 1440 && shareBounds(city, 1440) },
  { file: expected[2], pass: mobileFallback?.width === 390 && mobileFallback.height === 844 && mobileFallback.mode === "city"
    && mobileFallback.city === "ne-1159151385" && mobileFallback.lens === "landcover_tree_share" && mobileFallback.share.open
    && mobileFallback.share.urlVisible && new URL(mobileFallback.share.url).hash === mobileFallback.hash
    && mobileFallback.share.url.includes("city=ne-1159151385") && mobileFallback.share.url.includes("view=city")
    && mobileFallback.share.url.includes("section=landcover") && mobileFallback.share.url.includes("lens=landcover_tree_share") && mobileFallback.share.status.includes("请复制")
    && mobileFallback.scrollWidth <= 390 && shareBounds(mobileFallback, 390) },
  { file: expected[3], pass: mobileFinal?.width === 390 && mobileFinal.height === 844 && mobileFinal.mode === "city"
    && mobileFinal.city === "ne-1159151385" && mobileFinal.lens === "landcover_tree_share" && !mobileFinal.share.open
    && mobileFinal.landcover?.id === "ne-1159151385" && mobileFinal.landcover.cell === "8635" && mobileFinal.landcover.valid === "35721"
    && mobileFinal.scrollWidth <= 390 },
];
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 66 && report.passed === 66;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const distinctPNG = new Set(pngResults.map((row) => row.sha256)).size === 3 && new Set(pngResults.map((row) => row.decoded.map.hash)).size === 3;
const result = {
  phase: "Phase 5AD", report: reportPath, browser: report.browser, auditBrowser,
  browserAssertions: report.assertions, browserPass, assertionInventoryPreserved: browserPass,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctPNG,
  contentChecks, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length + pngResults.length, passed: [...results, ...pngResults].filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.unhandledRejections.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctPNG
    && contentChecks.every((row) => row.pass) && results.length === 4 && pngResults.length === 3 && [...results, ...pngResults].every((row) => row.pass),
  results, pngResults,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ad-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

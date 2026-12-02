import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ah");
const reportPath = path.join(OUT, "phase5ah-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = [
  "phase5ah-dpr2-desktop-gdp-minimap.jpg", "phase5ah-dpr2-mobile-nanjing-landcover.jpg",
  "phase5ah-effective-720-energy.jpg", "phase5ah-dpr2-effective-512-share.jpg",
];
const dimensions = {
  [expected[0]]: [2880, 1800], [expected[1]]: [780, 1688],
  [expected[2]]: [720, 450], [expected[3]]: [1024, 768],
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
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    decodedFingerprints.push(decoded.fingerprint);
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the asserted UI/map/minimap frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.frameHash === frame?.frameHash
      && row.evidence?.minimapFrameHash === frame?.minimapFrameHash && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const stableProof = report.results?.some((row) => row.pass && row.name === `${name} reaches a stable asserted final frame`);
    const state = frame?.state;
    const dockInBounds = !state?.dock || (state.dock.left >= 0 && state.dock.right <= state.width
      && state.dock.top >= 0 && state.dock.bottom <= state.height);
    const contentPass = name === expected[0] ? state?.kind === "dpr2-desktop-gdp-minimap" && state.dpr === 2
        && state.width === 1440 && state.height === 900 && state.visualViewportScale === 1 && state.lens === "gdp"
        && state.mapBacking?.width === 2880 && state.mapBacking?.height === 1800
        && state.minimapBacking?.width === 460 && state.minimapBacking?.height === 392 && state.scrollWidth <= 1440
      : name === expected[1] ? state?.kind === "dpr2-mobile-nanjing-landcover" && state.dpr === 2
        && state.width === 390 && state.height === 844 && state.mode === "city" && state.city === "ne-1159151385"
        && state.section === "landcover" && state.landcover?.id === "ne-1159151385" && state.landcover.cell === "8635"
        && state.landcover.valid === "35721" && state.landcover.text.includes("35,721") && state.landcover.text.includes("不是行政市/都市区土地面积")
        && state.mapBacking?.width === 780 && state.mapBacking?.height === 1688 && state.scrollWidth <= 390 && dockInBounds
      : name === expected[2] ? state?.kind === "effective-720-energy" && state.dpr === 1
        && state.width === 720 && state.height === 450 && state.visualViewportScale === 1 && state.mode === "advisor"
        && state.advisor === "energy" && state.filter?.types.join() === "wind" && state.filter.min === 1000
        && state.active?.tag === "INPUT" && state.active.value === "1000" && state.visibleArea?.width >= 360
        && state.visibleArea.height === 410 && state.hash.includes("filter=wind%401000") && state.scrollWidth <= 720 && dockInBounds
      : state?.kind === "dpr2-effective-512-share" && state.dpr === 2 && state.width === 512 && state.height === 384
        && state.visualViewportScale === 1 && state.city === "ne-1159151385" && state.lens === "gdp"
        && state.highlight?.join() === "8635" && state.share?.open && state.share.status.includes("已保存")
        && state.mapBacking?.width === 1024 && state.mapBacking?.height === 768 && state.cacheSignature.includes("|2|512x384|")
        && state.scrollWidth <= 512 && dockInBounds;
    const size = dimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && stableProof && contentPass
      && decoded.width === size[0] && decoded.height === size[1] && decoded.width === frame?.physicalWidth && decoded.height === frame?.physicalHeight
      && frame?.physicalWidth === Math.round(frame.width * frame.dpr) && frame?.physicalHeight === Math.round(frame.height * frame.dpr)
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      finalFrameSha256: frame?.frameHash ?? null, minimapFrameSha256: frame?.minimapFrameHash ?? null, uiSha256: frame?.uiHash ?? null,
      finalStateMatchesJPEG: Boolean(captureProof && stableProof), contentPass, decoded, pass });
  }
} finally {
  await browser.close();
}
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 64 && report.passed === 64;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === expected.length;
const distinctMapStates = new Set(report.finalFrames?.map((frame) => frame.frameHash)).size === expected.length;
const pixelPass = report.pixelEvidence?.desktopLens?.terrain !== report.pixelEvidence?.desktopLens?.gdp
  && report.pixelEvidence?.desktopLens?.terrainMinimap !== report.pixelEvidence?.desktopLens?.gdpMinimap
  && report.pixelEvidence?.energy?.before !== report.pixelEvidence?.energy?.after
  && report.pixelEvidence?.share?.downloaded === report.pixelEvidence?.share?.reference
  && report.pixelEvidence?.share?.withoutHighlight !== report.pixelEvidence?.share?.reference;
const share = report.downloads?.[0];
const sharePass = share?.dpr === 2 && share.file === "phase5ah-dpr2-nanjing-gdp-share.png"
  && share.decoded?.width === 1600 && share.decoded?.height === 900 && share.decoded.map.hash === share.reference
  && share.withoutHighlight !== share.reference && share.liveCache.includes("|2|512x384|")
  && ["省级 GDP", "南京", "DataV", "Natural Earth", "ChinaCiv · 本地技术演示"].every((text) => share.captionText.some((line) => line.includes(text)));
const result = {
  phase: "Phase 5AH", report: reportPath, browser: report.browser, auditBrowser,
  actualBrowserZoom: false, effectiveLayoutProxyOnly: true,
  browserAssertions: report.assertions, browserPass, assertionInventoryPreserved: browserPass,
  distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctMapStates, pixelPass, sharePass,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0 && report.unhandledRejections.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctMapStates
    && pixelPass && sharePass && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ah-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

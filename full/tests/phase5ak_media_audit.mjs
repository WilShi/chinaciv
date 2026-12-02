import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ak");
const report = JSON.parse(await readFile(path.join(OUT, "phase5ak-browser-report.json"), "utf8"));
const sha = value => createHash("sha256").update(value).digest("hex");
const results = [], decodedFingerprints = [];
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();

try {
  const page = await browser.newPage();
  for (const frame of report.finalFrames || []) {
    const body = await readFile(path.join(OUT, frame.file));
    const hash = sha(body), saved = report.jpeg?.find(row => row.file === frame.file);
    const decoded = await page.evaluate(async base64 => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, count = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i+1] + pixels[i+2]) / 3;
        colors.add(`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`); sum += value; square += value * value; count++;
        min = Math.min(min, value); max = Math.max(max, value);
        for (let channel = 0; channel < 3; channel++) fingerprint = Math.imul(fingerprint ^ pixels[i+channel], 16777619) >>> 0;
      }
      const mean = sum / count;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / count - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    decodedFingerprints.push(decoded.fingerprint);
    const captureProof = report.results?.some(row => row.pass && row.name === `${frame.file} is a stable asserted final-state/final-frame quality-90 JPEG`
      && row.evidence?.uiHash === frame.uiHash && row.evidence?.frameHash === frame.frameHash
      && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const requiredTextPass = frame.requiredText.length > 0 && frame.state.requiredTextPresent
      && frame.requiredText.every(text => frame.state.visibleText.includes(text));
    const dimensionsPass = decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.width === Math.round(frame.state.width * frame.state.dpr) && decoded.height === Math.round(frame.state.height * frame.state.dpr);
    const pixelPass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    const state = frame.state, publicUrl = state.url.includes("/nested/chinaciv/");
    const statePass = state.servedRoot === frame.servedRoot && state.url === frame.state.url && state.scrollWidth <= state.width
      && ((frame.kind === "desktop-about-license" && publicUrl && state.pediaOpen && state.pediaPage === "about"
          && state.width === 1440 && state.visibleText.includes("MIT LICENSE") && state.visibleText.includes("第三方权利 NOTICE"))
        || (frame.kind === "mobile-help-source" && publicUrl && state.helpOpen && state.width === 390 && state.height === 844
          && state.visibleText.includes("chinaciv-source.zip") && frame.archiveSha256 === report.download?.sha256)
        || (frame.kind === "cityview-nanjing" && publicUrl && state.mode === "city" && state.city === "ne-1159151385"
          && state.cityAdcode === "320100" && state.section === "landcover" && state.visibleText.includes("35,721"))
        || (frame.kind === "source-art-gallery" && state.url.includes("/download/chinaciv/web/dev/art.html")
          && state.gallerySections.length === 9 && state.gallerySections.every(section => section.status === "complete")
          && frame.archiveSha256 === report.download?.sha256 && frame.servedRoot === report.downloadedSourceServedRoot));
    const pass = saved?.sha256 === hash && saved.bytes === body.length && saved.quality === 90 && frame.jpegSha256 === hash && frame.quality === 90
      && captureProof && requiredTextPass && dimensionsPass && pixelPass && statePass;
    results.push({ file: frame.file, kind: frame.kind, bytes: body.length, sha256: hash, quality: frame.quality,
      servedRoot: frame.servedRoot, url: state.url, archiveSha256: frame.archiveSha256,
      finalStateMatchesJPEG: Boolean(captureProof), requiredTextPass, dimensionsPass, pixelPass, statePass, decoded, pass });
  }
} finally {
  await browser.close();
}

const expectedKinds = ["desktop-about-license", "mobile-help-source", "cityview-nanjing", "source-art-gallery"];
const distinctJPEG = new Set(results.map(row => row.sha256)).size === 4;
const distinctDecodedPixels = new Set(decodedFingerprints).size === 4;
const distinctUIStates = new Set(report.finalFrames?.map(frame => frame.uiHash)).size === 4;
const distinctUrls = new Set(report.finalFrames?.map(frame => frame.state.url)).size === 4;
const publicRoot = report.publicServedRoot, sourceRoot = report.downloadedSourceServedRoot;
const rootsPass = publicRoot && sourceRoot && publicRoot !== sourceRoot
  && report.finalFrames?.filter(frame => frame.kind !== "source-art-gallery").every(frame => frame.servedRoot === publicRoot)
  && report.finalFrames?.find(frame => frame.kind === "source-art-gallery")?.servedRoot === sourceRoot;
const cleanInputPass = report.cleanInput?.length === 4 && report.cleanInput.every(row => row.name === "JavaScript syntax"
  ? row.files > 100 && row.failures.length === 0 : row.status === 0);
const result = {
  phase: "Phase 5AK", report: path.join(OUT, "phase5ak-browser-report.json"), browser: report.browser, auditBrowser,
  browserProcessId: report.processId || null, auditProcessId: process.pid, independentChromiumProcess: true,
  browserAssertions: report.assertions, browserPass: report.pass === true && report.failed === 0,
  cleanInputPass, rootsPass, distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctUrls,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter(row => row.pass).length,
  pass: report.pass === true && report.failed === 0 && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.externalRequests.length === 0 && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && cleanInputPass && rootsPass
    && expectedKinds.every(kind => report.finalFrames?.some(frame => frame.kind === kind))
    && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctUrls && results.length === 4 && results.every(row => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ak-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ phase: result.phase, pass: result.pass, browserPass: result.browserPass,
  assertions: result.assertions, passed: result.passed, cleanInputPass, rootsPass,
  distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctUrls,
  images: results.map(row => ({ file: row.file, bytes: row.bytes, sha256: row.sha256,
    dimensions: [row.decoded.width, row.decoded.height], kind: row.kind, url: row.url })) }, null, 2));
if (!result.pass) process.exitCode = 1;

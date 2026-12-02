import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ai");
const report = JSON.parse(await readFile(path.join(OUT, "phase5ai-browser-report.json"), "utf8"));
const fault = JSON.parse(await readFile(path.join(OUT, "phase5ai-fault-report.json"), "utf8"));
const determinism = JSON.parse(await readFile(path.join(OUT, "phase5ai-determinism-report.json"), "utf8"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const results = [], decodedFingerprints = [];
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const auditBrowser = browser.version();

try {
  const page = await browser.newPage();
  for (const frame of report.finalFrames || []) {
    const name = frame.file, body = await readFile(path.join(report.mediaDirectory, name)), hash = sha(body);
    const saved = report.jpeg?.find((row) => row.file === name);
    const evidence = [];
    for (const item of frame.canvasEvidence || []) {
      const png = await readFile(path.join(report.mediaDirectory, item.file));
      evidence.push({ ...item, expectedSha256: sha(png), png: png.toString("base64") });
    }
    const decoded = await page.evaluate(async ({ base64, evidence, frame }) => {
      const load = async (src) => { const image = new Image(); image.src = src; await image.decode(); return image; };
      const image = await load(`data:image/jpeg;base64,${base64}`);
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0, fingerprint = 2166136261;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
        for (let c = 0; c < 3; c++) fingerprint = Math.imul(fingerprint ^ pixels[i + c], 16777619) >>> 0;
      }
      const mean = sum / n;
      const comparisons = [];
      for (const item of evidence) {
        const source = await load(`data:image/png;base64,${item.png}`);
        const reference = document.createElement("canvas"); reference.width = source.naturalWidth; reference.height = source.naturalHeight;
        const referenceContext = reference.getContext("2d", { willReadFrequently: true });
        referenceContext.fillStyle = item.background; referenceContext.fillRect(0, 0, reference.width, reference.height); referenceContext.drawImage(source, 0, 0);
        const expected = referenceContext.getImageData(0, 0, reference.width, reference.height).data;
        const sx = Math.round((item.rect.x - frame.clip.x) * frame.dpr);
        const nominalSy = Math.round((item.rect.y - frame.clip.y) * frame.dpr);
        let bestOffset = { dy: 0, mean: Infinity };
        const alignmentStride = Math.max(4, Math.floor(expected.length / 5000 / 4) * 4);
        for (let dy = frame.dpr === 2 ? -32 : -1; dy <= 2; dy++) {
          let total = 0, samples = 0;
          for (let i = 0; i < expected.length; i += alignmentStride) {
            const point = i / 4, y = Math.floor(point / reference.width), x = point % reference.width;
            const actualIndex = ((y + nominalSy + dy) * canvas.width + x + sx) * 4;
            for (let c = 0; c < 3; c++) total += Math.abs(pixels[actualIndex + c] - expected[i + c]);
            samples += 3;
          }
          if (total / samples < bestOffset.mean) bestOffset = { dy, mean: total / samples };
        }
        const sy = nominalSy + bestOffset.dy;
        const actualCanvas = document.createElement("canvas"); actualCanvas.width = reference.width; actualCanvas.height = reference.height;
        const actualContext = actualCanvas.getContext("2d", { willReadFrequently: true });
        actualContext.drawImage(image, sx, sy, reference.width, reference.height, 0, 0, reference.width, reference.height);
        const actual = actualContext.getImageData(0, 0, actualCanvas.width, actualCanvas.height).data;
        let total = 0, samples = 0, squared = 0;
        const stride = Math.max(4, Math.floor(actual.length / 100000 / 4) * 4);
        for (let i = 0; i < actual.length; i += stride) {
          for (let c = 0; c < 3; c++) { const delta = Math.abs(actual[i + c] - expected[i + c]); total += delta; squared += delta * delta; }
          samples += 3;
        }
        comparisons.push({ section: item.section, dx: 0, dy: bestOffset.dy, meanAbsoluteChannelDelta: total / samples,
          rootMeanSquareChannelDelta: Math.sqrt(squared / samples), sourceRect: { x: sx, y: sy, width: reference.width, height: reference.height } });
      }
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0"), comparisons };
    }, { base64: body.toString("base64"), evidence, frame });
    decodedFingerprints.push(decoded.fingerprint);
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is a stable asserted final-state/final-frame quality-90 JPEG`
      && row.evidence?.uiHash === frame.uiHash && row.evidence?.first === hash && row.evidence?.second === hash);
    const requiredTextPass = frame.requiredText.every((text) => frame.sections.some((section) => section.text.toLocaleLowerCase().includes(text.toLocaleLowerCase())));
    const syntheticPass = name.includes("real-china-banners") ? frame.sections.every((section) => section.synthetic === "false" && section.realCityIds?.includes("ne-1159151595"))
      : frame.sections.every((section) => section.synthetic === "true" && section.text.includes("合成样例 / 非真实地点 / 不进入生产数据"));
    const backingPass = frame.canvases.every((canvas) => canvas.dpr === frame.dpr
      && canvas.backing.width === Math.ceil(canvas.rect.width * frame.dpr) && canvas.backing.height === Math.ceil(canvas.rect.height * frame.dpr));
    const evidenceHashPass = evidence.every((item) => item.expectedSha256 === item.sha256);
    const correspondencePass = decoded.comparisons.length === frame.sections.length && decoded.comparisons.every((row) => row.meanAbsoluteChannelDelta < 12 && row.rootMeanSquareChannelDelta < 24);
    const dimensionsPass = decoded.width === frame.physicalWidth && decoded.height === frame.physicalHeight
      && decoded.width === Math.round(frame.viewport.width * frame.dpr) && decoded.height === Math.round(frame.clip.height * frame.dpr);
    const pixelPass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    const pass = saved?.sha256 === hash && saved.bytes === body.length && frame.jpegSha256 === hash && frame.quality === 90
      && captureProof && requiredTextPass && syntheticPass && backingPass && evidenceHashPass && correspondencePass && dimensionsPass && pixelPass;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame.quality, captureLayout: frame.captureLayout,
      finalStateMatchesJPEG: Boolean(captureProof), requiredTextPass, syntheticPass, backingPass, evidenceHashPass, correspondencePass, dimensionsPass,
      decoded, pass });
  }
} finally {
  await browser.close();
}

const expectedPatterns = ["desktop-terrain-landscape", "dpr2-mobile-citizens-icons", "layers-sites", "real-china-banners"];
const browserPass = report.pass === true && report.failed === 0 && report.assertions === 172 && report.passed === 172;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === 4;
const distinctDecodedPixels = new Set(decodedFingerprints).size === 4;
const distinctUIStates = new Set(report.finalFrames?.map((frame) => frame.uiHash)).size === 4;
const distinctCanvasStates = new Set(report.finalFrames?.flatMap((frame) => frame.canvases.map((canvas) => canvas.sha256))).size >= 7;
const result = {
  phase: "Phase 5AI", report: path.join(OUT, "phase5ai-browser-report.json"), browser: report.browser, auditBrowser,
  independentChromiumProcess: true, browserAssertions: report.assertions, browserPass,
  faultIsolationPass: fault.pass === true, determinismPass: determinism.pass === true,
  distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctCanvasStates,
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && fault.pass === true && determinism.pass === true && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && expectedPatterns.every((pattern) => report.finalFrames?.some((frame) => frame.file.includes(pattern)))
    && distinctJPEG && distinctDecodedPixels && distinctUIStates && distinctCanvasStates && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5ai-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ phase: result.phase, pass: result.pass, browserPass, assertions: result.assertions, passed: result.passed,
  distinctJPEG, distinctDecodedPixels, distinctUIStates, distinctCanvasStates,
  images: results.map((row) => ({ file: row.file, bytes: row.bytes, sha256: row.sha256, dimensions: [row.decoded.width, row.decoded.height], correspondence: row.decoded.comparisons })) }, null, 2));
if (!result.pass) process.exitCode = 1;

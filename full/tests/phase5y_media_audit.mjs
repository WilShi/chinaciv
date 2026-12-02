// Independent Chromium read-back and semantic-state audit for the four gated Phase 5Y JPEGs.
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5y");
const reportPath = path.join(OUT, "phase5y-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5y-desktop-picker.jpg", "phase5y-desktop-gdp-tooltip.jpg", "phase5y-desktop-nbs-float.jpg", "phase5y-mobile-picker.jpg"];
const expectedDimensions = {
  "phase5y-desktop-picker.jpg": [1440, 900], "phase5y-desktop-gdp-tooltip.jpg": [1440, 900],
  "phase5y-desktop-nbs-float.jpg": [1440, 900], "phase5y-mobile-picker.jpg": [390, 844],
};
const results = [], decodedFingerprints = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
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
      for (let i = 0; i < pixels.length; i += 4) {
        fingerprint = Math.imul(fingerprint ^ pixels[i], 16777619) >>> 0;
      }
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], value = (r + g + b) / 3;
        colors.add(`${r},${g},${b}`); sum += value; square += value * value; n++; min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size,
        variance: square / n - mean * mean, range: max - min, fingerprint: fingerprint.toString(16).padStart(8, "0") };
    }, body.toString("base64"));
    decodedFingerprints.push(decoded.fingerprint);
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is the stable final ${frame?.kind === "picker" ? "picker UI" : "map/tooltip"} frame at JPEG quality 90`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash
      && (frame?.kind === "picker" || (row.evidence?.frameHash === frame?.frameHash && row.evidence?.minimapFrameHash === frame?.minimapFrameHash)));
    const dimensions = expectedDimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && decoded.width === dimensions[0]
      && decoded.height === dimensions[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      kind: frame?.kind ?? null, finalFrameSha256: frame?.frameHash ?? null, minimapFrameSha256: frame?.minimapFrameHash ?? null,
      uiSha256: frame?.uiHash ?? null, finalStateMatchesJPEG: Boolean(captureProof), decoded, pass });
  }
} finally {
  await browser.close();
}

const frameByName = new Map(report.finalFrames?.map((frame) => [frame.file, frame]));
const desktopPicker = frameByName.get(expected[0]);
const gdp = frameByName.get(expected[1]);
const float = frameByName.get(expected[2]);
const mobile = frameByName.get(expected[3]);
const contentChecks = [
  { file: expected[0], pass: desktopPicker?.kind === "picker" && desktopPicker.state.picker.open && desktopPicker.state.picker.groups === 11
    && desktopPicker.state.picker.ids.length === 21 && new Set(desktopPicker.state.picker.ids).size === 21 && desktopPicker.frameHash === null },
  { file: expected[1], pass: gdp?.kind === "map" && gdp.state.lens === "gdp" && !gdp.state.tooltip.hidden
    && gdp.state.tooltip.text.includes("省级 GDP · 2024 修订") && gdp.state.legend.includes("2024 年修订值（2024(r)）") && Boolean(gdp.frameHash) },
  { file: expected[2], pass: float?.kind === "map" && float.state.lens === "health_technicians_2024" && !float.state.tooltip.hidden
    && float.state.tooltip.text.includes("每千人口卫生技术人员 · 2024") && float.state.legend.includes("中国统计年鉴2025")
    && float.state.legend.includes("参考期 2024") && Boolean(float.frameHash) },
  { file: expected[3], pass: mobile?.kind === "picker" && mobile.state.width === 390 && mobile.state.height === 844
    && mobile.state.picker.open && mobile.state.lens === "employment_tertiary_share_2024" && mobile.state.picker.active.join(",") === "employment_tertiary_share_2024"
    && mobile.frameHash === null },
];
const browserPass = report.assertions === 68 && report.passed === 68 && report.failed === 0;
const distinctJPEG = new Set(results.map((row) => row.sha256)).size === expected.length;
const distinctDecodedPixels = new Set(decodedFingerprints).size === expected.length;
const pixelGroups = ["lensRestore", "phase5x"].map((name) => {
  const evidence = report.pixelEvidence?.[name];
  const pass = name === "lensRestore"
    ? evidence?.terrain.mapSha256 !== evidence?.gdp.mapSha256 && evidence?.terrain.minimapSha256 !== evidence?.gdp.minimapSha256
      && evidence?.gdp.mapSha256 !== evidence?.percentage.mapSha256 && evidence?.gdp.minimapSha256 !== evidence?.percentage.minimapSha256
      && evidence?.terrain.mapSha256 === evidence?.restored.mapSha256 && evidence?.terrain.minimapSha256 === evidence?.restored.minimapSha256
    : evidence?.before.mapSha256 !== evidence?.selected.mapSha256 && evidence?.before.minimapSha256 !== evidence?.selected.minimapSha256
      && evidence?.before.mapSha256 === evidence?.cleared.mapSha256 && evidence?.before.minimapSha256 === evidence?.cleared.minimapSha256;
  return { name, pass: Boolean(pass), evidence };
});
const result = {
  phase: "Phase 5Y", report: reportPath, browser: report.browser, browserAssertions: report.assertions,
  browserPass, distinctFinalJPEG: distinctJPEG, distinctDecodedPixels, contentChecks, pixelGroups,
  pickerCapturesUseUIStateNotFabricatedMapHashes: [desktopPicker, mobile].every((frame) => frame?.kind === "picker" && frame.frameHash === null && frame.uiHash),
  jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && distinctJPEG && distinctDecodedPixels
    && contentChecks.every((row) => row.pass) && pixelGroups.every((row) => row.pass)
    && results.length === 4 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5y-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

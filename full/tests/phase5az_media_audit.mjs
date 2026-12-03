import { chromium } from "playwright";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase5az");
const reportPath = path.join(OUT, "phase5az-browser-report.json");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const expected = ["phase5az-desktop-gdp.jpg", "phase5az-mobile-food.jpg"];
const expectedDimensions = { "phase5az-desktop-gdp.jpg": [450, 836], "phase5az-mobile-food.jpg": [390, 740] };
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
    const captureProof = report.results?.some((row) => row.pass && row.name === `${name} is a stable final quality-90 report frame`
      && row.evidence?.uiHash === frame?.uiHash && row.evidence?.firstHash === hash && row.evidence?.secondHash === hash);
    const dimensions = expectedDimensions[name];
    const pass = body.length > 5000 && body[0] === 0xff && body[1] === 0xd8 && saved?.sha256 === hash
      && frame?.jpegSha256 === hash && frame?.quality === 90 && captureProof && decoded.width === dimensions[0]
      && decoded.height === dimensions[1] && decoded.width === frame?.width && decoded.height === frame?.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100;
    results.push({ file: name, bytes: body.length, sha256: hash, quality: frame?.quality ?? null,
      key: frame?.key ?? null, uiSha256: frame?.uiHash ?? null, finalStateMatchesJPEG: Boolean(captureProof), decoded, pass });
  }
} finally {
  await browser.close();
}

const frameByName = new Map(report.finalFrames?.map((frame) => [frame.file, frame]));
const desktop = frameByName.get(expected[0]);
const mobile = frameByName.get(expected[1]);
const contentChecks = [
  { file: expected[0], pass: desktop?.key === "gold" && desktop.state.title === "GDP · 2024(r)" && desktop.state.total === "¥133.76 万亿"
    && desktop.state.viewport.width === 1440 && desktop.state.viewport.height === 900 && desktop.state.rows.length === 8
    && desktop.state.rows[0].ref === "18" && desktop.state.rows[0].title.includes("14,148,890 百万 CNY")
    && desktop.state.tabs[1].disabled && desktop.state.lenses.join(",") === "gdp" && desktop.state.advisors.join(",") === "economy"
    && desktop.state.text.includes("不计算 2024 GDP ÷ 2020 人口") && !desktop.state.text.includes("$") },
  { file: expected[1], pass: mobile?.key === "food" && mobile.state.title === "第一产业就业" && mobile.state.total === "163M 人"
    && mobile.state.viewport.width === 390 && mobile.state.viewport.height === 844 && mobile.state.documentScrollWidth <= 390
    && mobile.state.breakdown.length === 3 && mobile.state.breakdown[0].text.includes("162,980,000 人")
    && mobile.state.breakdown[1].text.includes("212,750,000 人") && mobile.state.breakdown[2].text.includes("358,660,000 人")
    && mobile.state.text.includes("734,390,000 人") && mobile.state.rows[0].text.includes("四川省")
    && mobile.state.rows[0].title.includes("14,730,000 人") && mobile.state.tabs[1].disabled && mobile.state.advisors.join(",") === "people" },
];
const files = (await readdir(OUT)).filter((name) => /^phase5az.*\.jpg$/.test(name)).sort();
const browserPass = report.assertions === 66 && report.passed === 66 && report.failed === 0 && !report.failure;
const result = {
  phase: "Phase 5AZ", report: reportPath, browser: report.browser, browserAssertions: report.assertions,
  browserPass, distinctFinalJPEG: new Set(results.map((row) => row.sha256)).size === expected.length,
  distinctDecodedPixels: new Set(decodedFingerprints).size === expected.length,
  exactlyTwoQuality90JPEG: files.length === 2 && files.join(",") === [...expected].sort().join(",") && results.every((row) => row.quality === 90),
  contentChecks, jpegWrittenOnlyAfterAllAssertionsPassed: report.jpegWrittenOnlyAfterAllAssertionsPassed,
  assertions: results.length, passed: results.filter((row) => row.pass).length,
  pass: browserPass && report.consoleErrors.length === 0 && report.failedRequests.length === 0
    && report.jpegWrittenOnlyAfterAllAssertionsPassed === true && new Set(results.map((row) => row.sha256)).size === expected.length
    && new Set(decodedFingerprints).size === expected.length && files.length === 2 && contentChecks.every((row) => row.pass)
    && results.length === 2 && results.every((row) => row.pass),
  results,
};
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "phase5az-media-audit.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (!result.pass) process.exitCode = 1;

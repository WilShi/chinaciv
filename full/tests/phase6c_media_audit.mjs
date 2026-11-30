// Independent Phase 6C final-JPEG decode/hash/nonblank audit.
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "phase6c");
const names = ["phase6c-desktop-seam-before.jpg", "phase6c-desktop-seam-after.jpg", "phase6c-mobile-product.jpg"];
const report = JSON.parse(await readFile(path.join(OUT, "phase6c-browser-report.json"), "utf8"));
if (report.failure || report.passed !== 7 || report.assertions !== 7 || !report.jpegWrittenOnlyAfterAllAssertionsPassed) throw new Error("final browser report is not 7/7 green");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  const rows = [];
  for (const name of names) {
    const body = await readFile(path.join(OUT, name));
    if (body.length < 10000 || body[0] !== 0xff || body[1] !== 0xd8 || body.at(-2) !== 0xff || body.at(-1) !== 0xd9) throw new Error(`${name}: invalid/nonempty JPEG envelope`);
    const decoded = await page.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let n = 0, sum = 0, sum2 = 0;
      const stride = Math.max(1, Math.floor((canvas.width * canvas.height) / 100000));
      for (let p = 0; p < canvas.width * canvas.height; p += stride) {
        const k = p * 4, y = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
        colors.add(`${data[k]},${data[k + 1]},${data[k + 2]}`); n++; sum += y; sum2 += y * y;
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, sampledPixels: n, uniqueSampleColors: colors.size, luminanceStdDev: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
    }, body.toString("base64"));
    const expected = name === "phase6c-mobile-product.jpg" ? [390, 844] : [1440, 900];
    if (decoded.width !== expected[0] || decoded.height !== expected[1] || decoded.uniqueSampleColors < 500 || decoded.luminanceStdDev < 5) throw new Error(`${name}: decode/nonblank contract failed ${JSON.stringify(decoded)}`);
    rows.push({ file: name, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), decoded, quality: 90, source: name.includes("before") ? "baseline Chromium quality-90 screenshot; retained as final A/B evidence only after current 7/7 pass" : "current Chromium quality-90 screenshot after all assertions passed" });
  }
  if (rows[0].sha256 === rows[1].sha256) throw new Error("before/after images are identical");
  const result = { pass: true, browser: browser.version(), files: rows, beforeAfterDistinct: true };
  await writeFile(path.join(OUT, "media-audit.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}

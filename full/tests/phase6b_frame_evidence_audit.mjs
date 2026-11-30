// Audit that a Phase 6B report/JPEG pair proves final-frame labels, not accumulated fillText history.
// Usage: node tests/phase6b_frame_evidence_audit.mjs <browser-report.json> <mobile.jpg> <result.json>
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const [reportPath, jpegPath, resultPath] = process.argv.slice(2);
if (!reportPath || !jpegPath || !resultPath) throw new Error("report, JPEG and output paths are required");
const report = JSON.parse(await readFile(reportPath, "utf8"));
const jpeg = await readFile(jpegPath);
const reasons = [];
const names = ["xinjiang", "heilongjiang", "innerMongolia", "taiwan"];
if (!report.finalFrame || report.staleHistoricalTextAccepted !== false) reasons.push("missing explicit final-frame epoch/cache evidence");
for (const name of names) {
  const row = report.finalFrame?.selected?.[name];
  if (!row || (!row.onFinalCache && !row.onFinalComposite)) reasons.push(`${name}: absent from the final map cache/composite`);
  if (!(row?.raster?.onscreenSamples >= 3 && row.raster.visibleRatio >= 0.60)) reasons.push(`${name}: no visible-Canvas raster proof`);
}
const mobile = report.jpeg?.find((row) => row.file === "phase6b-mobile-first-frame-labels.jpg");
if (!mobile) reasons.push("mobile JPEG missing from the gated delivery list");
else {
  const hash = createHash("sha256").update(jpeg).digest("hex");
  if (hash !== mobile.sha256) reasons.push(`JPEG hash mismatch: ${hash} != ${mobile.sha256}`);
  for (const name of names) {
    const row = mobile.decoded?.labelRaster?.[name];
    if (!(row?.samples >= 3 && row.ratio >= 0.50)) reasons.push(`${name}: final JPEG raster proof absent or insufficient`);
  }
}
const selected = report.finalFrame?.selected;
if (!selected && report.results) {
  const old = report.results.find((row) => row.name.startsWith("Xinjiang, Heilongjiang"))?.evidence;
  if (old) {
    const latest = Math.max(...Object.values(old).map((row) => row.index));
    if (old.heilongjiang.index < latest - 4) reasons.push(`stale historical Heilongjiang fillText index ${old.heilongjiang.index} versus latest ${latest}`);
  }
}
const result = {
  pass: reasons.length === 0,
  report: path.resolve(reportPath), jpeg: path.resolve(jpegPath), jpegSha256: createHash("sha256").update(jpeg).digest("hex"),
  finalFrameEpoch: report.finalFrame?.epoch ?? null, mapBlits: report.finalFrame?.mapBlits ?? null,
  reasons,
};
await mkdir(path.dirname(path.resolve(resultPath)), { recursive: true });
await writeFile(resultPath, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (reasons.length) process.exitCode = 1;

// Render the complete 900-frame ChinaCiv trailer through real Chromium/WebCodecs.
// The page posts trailer.mp4, trailer_audio.wav and review JPEGs to a bounded local receiver.
import { chromium } from "playwright";
import { spawn, spawnSync } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { mkdir, writeFile, readdir, stat, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.CHINACIV_TRAILER_OUT || path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "trailer");
const RESULT = path.join(OUT, "render-result.json");
const startedAt = new Date().toISOString();
await mkdir(OUT, { recursive: true });
const freePort = () => new Promise((resolve, reject) => {
  const s = createNetServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => {
    const p = s.address().port; s.close(() => resolve(p));
  });
});
const port = await freePort();
const site = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
const posted = [];
const receiver = createHttpServer(async (req, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
  try {
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    if (req.method !== "POST") { res.writeHead(200, cors); res.end("ok"); return; }
    const name = path.basename(new URL(req.url, "http://127.0.0.1").pathname);
    if (!/^[\w.-]+$/.test(name) || !/\.(mp4|wav|jpg)$/.test(name)) { res.writeHead(400, cors); res.end("bad name"); return; }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    await writeFile(path.join(OUT, name), body);
    posted.push({ name, bytes: body.length });
    console.log(`[receiver] ${name} ${body.length} bytes`);
    res.writeHead(200, cors); res.end("ok");
  } catch (error) {
    console.error(error);
    res.writeHead(500, cors); res.end(String(error));
  }
});
await new Promise((resolve, reject) => {
  receiver.once("error", reject);
  receiver.listen(8799, "127.0.0.1", resolve);
});
let browser;
let timer;
const errors = [], failedRequests = [];
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
  for (let i = 0; i < 100; i++) {
    try { const r = await page.request.get(base); if (r.ok()) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(`${base}/dev/trailer.html?save`, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForFunction(() => window.__trailer?.state.phase === "ready", null, { timeout: 120000 });
  const storyboard = await page.evaluate(() => ({ frames: window.__trailer.sb.frames, fps: window.__trailer.sb.fps, duration: window.__trailer.sb.duration }));
  if (storyboard.frames !== 900 || storyboard.fps !== 30 || storyboard.duration !== 30) throw new Error(`unexpected storyboard ${JSON.stringify(storyboard)}`);
  const mux = await page.evaluate(() => window.__trailer.selfTest());
  if (!mux.ok) throw new Error(`MP4 mux self-test failed: ${JSON.stringify(mux)}`);
  console.log(`[ready] ${JSON.stringify(storyboard)}; mux checks ${mux.checks}`);
  await page.evaluate(() => {
    window.__trailerRenderDone = window.__trailer.render({ save: true, sound: false }).catch((error) => {
      window.__trailerRenderError = String(error?.stack || error);
    });
  });
  let last = "";
  timer = setInterval(() => {
    page.evaluate(() => ({ state: window.__trailer.state, progress: window.__trailer.progress })).then((x) => {
      const key = `${x.state.phase}:${x.state.frame}:${x.progress}`;
      if (key !== last) { last = key; console.log(`[progress] ${x.progress}`); }
    }).catch(() => {});
  }, 15000);
  await page.waitForFunction(() => ["done", "error"].includes(window.__trailer.state.phase) || window.__trailerRenderError, null, { timeout: 1800000 });
  clearInterval(timer); timer = null;
  const state = await page.evaluate(() => window.__trailer.state);
  const renderError = await page.evaluate(() => window.__trailerRenderError || window.__trailer.state.error || null);
  if (renderError || state.phase !== "done" || !state.saved) throw new Error(renderError || `render did not save: ${JSON.stringify(state)}`);
  if (state.frames !== 900 || state.bytes < 1000000) throw new Error(`invalid encoded state ${JSON.stringify(state)}`);
  const videoOnly = path.join(OUT, "trailer-video-only.mp4");
  await rename(path.join(OUT, "trailer.mp4"), videoOnly);
  const videoOnlyStat = await stat(videoOnly);
  if (videoOnlyStat.size !== state.bytes) throw new Error(`video-only byte mismatch ${videoOnlyStat.size} != ${state.bytes}`);
  console.log(`[video] ${state.bytes} bytes; composing WAV without browser AAC`);
  const audioStats = await page.evaluate(() => window.__trailer.audio({ save: true }));
  if (!audioStats.masterOk) throw new Error(`audio mastering failed ${JSON.stringify(audioStats)}`);
  const wavStat = await stat(path.join(OUT, "trailer_audio.wav"));
  if (wavStat.size < 1000000) throw new Error(`audio too small ${wavStat.size}`);
  const frames = (await readdir(OUT)).filter((x) => /^frame_\d+\.jpg$/.test(x)).sort();
  if (frames.length < 20) throw new Error(`too few review frames: ${frames.length}`);
  if (errors.length || failedRequests.length) throw new Error(`browser errors=${JSON.stringify(errors)} requests=${JSON.stringify(failedRequests)}`);
  const finalMp4 = path.join(OUT, "trailer.mp4");
  const muxed = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", videoOnly, "-i", path.join(OUT, "trailer_audio.wav"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", finalMp4], { stdio: "inherit" });
  if (muxed.status !== 0) throw new Error(`ffmpeg AAC mux failed: ${muxed.status} ${muxed.error?.message || ""}`);
  const mp4Stat = await stat(finalMp4);
  if (mp4Stat.size < 1000000) throw new Error(`final MP4 too small ${mp4Stat.size}`);
  const result = { ok: true, startedAt, finishedAt: new Date().toISOString(), storyboard, state, muxChecks: mux.checks, mp4: { file: "trailer.mp4", bytes: mp4Stat.size }, videoOnly: { file: "trailer-video-only.mp4", bytes: videoOnlyStat.size }, audio: { file: "trailer_audio.wav", bytes: wavStat.size, stats: audioStats }, finalMuxer: "FFmpeg AAC-LC 192k; H.264 video copied; +faststart", reviewFrames: frames, receiverPosts: posted.length, errors, failedRequests };
  await writeFile(RESULT, JSON.stringify(result, null, 2) + "\n");
  console.log(`[done] ${JSON.stringify(result)}`);
} catch (error) {
  const result = { ok: false, startedAt, finishedAt: new Date().toISOString(), error: String(error?.stack || error), state: await (async () => { try { return await browser?.contexts()[0]?.pages()[0]?.evaluate(() => window.__trailer?.state); } catch { return null; } })(), posted, errors, failedRequests };
  await writeFile(RESULT, JSON.stringify(result, null, 2) + "\n");
  throw error;
} finally {
  if (timer) clearInterval(timer);
  if (browser) await browser.close();
  receiver.close();
  site.kill("SIGTERM");
}

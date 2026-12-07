import { chromium } from "playwright";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { access, mkdir, readFile, readdir, stat, statfs, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanVisibleText, VISIBLE_TEXT_RULES } from "./promo_visible_text_rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, "..");
const DEV = path.join(ROOT, "web/dev/final-showcase");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(REPO, "out", "promo-v2-final"));
const PRODUCT_BASELINE = "38cfd1845eb67cf492777e11f3e16d30ed302f72";
const MP4_NAME = "chinaciv-promo-v2-final-1080p.mp4";
const PREVIEW_NAME = "chinaciv-promo-v2-final-preview-1080p.mp4";
const storyboard = JSON.parse(await readFile(path.join(DEV, "storyboard.json"), "utf8"));
const startedAt = new Date().toISOString();
const RUN = startedAt.replaceAll(":", "-").replaceAll(".", "-");
const WORK = path.join(OUT, "work", RUN);
const EVIDENCE = path.join(OUT, "evidence");
const DOWNLOADS = path.join(EVIDENCE, "downloads");
const RESULT = path.join(OUT, "render-result.json");
const sourceHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
if (spawnSync("git", ["merge-base", "--is-ancestor", PRODUCT_BASELINE, sourceHead], { cwd: REPO }).status !== 0) {
  throw new Error(`source HEAD ${sourceHead} is not the required product baseline ${PRODUCT_BASELINE} or its descendant`);
}
if (!new Set(["parallel/promo-v2", "full-version"]).has(branch)) throw new Error(`unexpected branch ${branch}`);
if (storyboard.id !== "chinaciv-promo-v2-final") throw new Error("clean promo V2 storyboard is required");
if (storyboard.targetDuration !== storyboard.scenes.reduce((sum, scene) => sum + scene.duration, 0)) throw new Error("storyboard duration mismatch");
if (storyboard.targetDuration < 140 || storyboard.targetDuration > 170) throw new Error("storyboard duration outside acceptance range");
await mkdir(WORK, { recursive: true });
await mkdir(DOWNLOADS, { recursive: true });
await writeFile(path.join(OUT, "storyboard.json"), JSON.stringify(storyboard, null, 2) + "\n");
await access(process.env.TMPDIR || "/tmp", constants.W_OK);
const space = await statfs(OUT);
const freeBytes = Number(space.bavail) * Number(space.bsize);
if (freeBytes < 8e9) throw new Error(`insufficient free space: ${freeBytes} bytes`);
for (const tool of ["ffmpeg", "ffprobe"]) {
  const found = spawnSync("which", [tool], { encoding: "utf8" });
  if (found.status !== 0) throw new Error(`${tool} is required`);
}
// drawtext needs libfreetype, which some ffmpeg builds (e.g. Homebrew's default) omit. When it is
// unavailable the mobile title card is rendered as a transparent PNG with Pillow and overlaid instead.
const ffmpegFilters = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" }).stdout;
const HAS_DRAWTEXT = ffmpegFilters.includes("drawtext");
// Burned-in subtitles need libass. Without it the accepted .srt is muxed as a mov_text track instead.
const HAS_SUBTITLES = /\bsubtitles\b/.test(ffmpegFilters);

const sha = (value) => createHash("sha256").update(value).digest("hex");
const operations = [];
const sceneResults = [];
const browserErrors = [];
const failedRequests = [];
const externalRequests = [];
const posted = [];
const visibleTextSnapshots = [];
let browser = null;
let receiver = null;
let site = null;
let failure = null;
let result = null;
const resumePath = process.env.CHINACIV_FINAL_RESUME_FROM ? path.resolve(process.env.CHINACIV_FINAL_RESUME_FROM) : null;
const resume = resumePath ? JSON.parse(await readFile(resumePath, "utf8")) : null;
const recapture = new Set((process.env.CHINACIV_FINAL_RECAPTURE || "").split(",").filter(Boolean));
if (resume) {
  const relativeResume = path.relative(OUT, resumePath);
  if (relativeResume.startsWith("..") || path.isAbsolute(relativeResume)) throw new Error("clean render cannot resume from another output directory");
  if (resume.sourceHead !== sourceHead || resume.productBaseline !== PRODUCT_BASELINE) throw new Error("resume source differs from the clean product checkpoint");
  if (resume.storyboard?.id !== storyboard.id) throw new Error("resume storyboard is not the clean promotional version");
  operations.push(...resume.operations);
  visibleTextSnapshots.push(...(resume.visibleTextSnapshots || []).filter((row) => !recapture.has(row.scene)));
}

function log(scene, operation, evidence = null) {
  const row = { at: new Date().toISOString(), scene, operation, evidence };
  operations.push(row);
  console.log(`[${scene}] ${operation}${evidence == null ? "" : ` ${JSON.stringify(evidence).slice(0, 1200)}`}`);
}
function check(scene, name, ok, evidence = null) {
  log(scene, name, { pass: Boolean(ok), evidence });
  if (!ok) throw new Error(`${scene}: ${name}: ${JSON.stringify(evidence)?.slice(0, 3000)}`);
}
async function recordVisibleTextSnapshot(page, scene, phase) {
  const visibleText = await page.evaluate(() => document.body.innerText);
  const canvasText = await page.evaluate(() => [...(window.__promoCanvasText || [])]);
  const canvasMatches = scanVisibleText(canvasText.join("\n"));
  const matches = [...scanVisibleText(visibleText), ...canvasMatches.map((row) => ({ ...row, source: "canvas" }))];
  const file = path.join(EVIDENCE, "visible-text", `${scene.id}-${phase}.json`);
  const row = { scene: scene.id, phase, at: new Date().toISOString(), pass: matches.length === 0, visibleText, canvasText, canvasMatches, matches,
    file: path.relative(OUT, file) };
  visibleTextSnapshots.push(row);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(row, null, 2) + "\n");
  await writeFile(path.join(OUT, "visible-text-verification.json"), JSON.stringify({
    ok: visibleTextSnapshots.every((item) => item.pass), ruleCount: VISIBLE_TEXT_RULES.length,
    snapshotCount: visibleTextSnapshots.length, snapshots: visibleTextSnapshots,
  }, null, 2) + "\n");
  check(scene.id, `visible product text ${phase} is clean`, matches.length === 0,
    { rules: VISIBLE_TEXT_RULES.length, characters: visibleText.length, canvasStrings: canvasText.length, matches, file: row.file });
  return row;
}
function ffmpeg(args, timeout = 900000) {
  log("ffmpeg", args.join(" "));
  const run = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout });
  if (run.status !== 0 || run.error) throw new Error(`ffmpeg failed ${run.status}: ${run.error?.message || ""}\n${run.stderr || run.stdout}`);
  return run;
}
const freePort = () => new Promise((resolve, reject) => {
  const socket = createNetServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port;
    socket.close(() => resolve(port));
  });
});
const port = await freePort();
const receiverPort = await freePort();
const base = `http://127.0.0.1:${port}`;
const receiverBase = `http://127.0.0.1:${receiverPort}`;

async function productionHashes() {
  const out = {};
  for (const name of (await readdir(path.join(ROOT, "web/data"))).filter((name) => name.endsWith(".json")).sort()) {
    out[`full/web/data/${name}`] = sha(await readFile(path.join(ROOT, "web/data", name)));
  }
  return out;
}
const productionBefore = await productionHashes();

function watch(page, label) {
  page.on("pageerror", (error) => browserErrors.push({ label, text: String(error) }));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push({ label, text: message.text() });
  });
  page.on("response", (response) => {
    if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() });
  });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(base) && !url.startsWith(receiverBase) && !url.startsWith("blob:") && !url.startsWith("data:")) externalRequests.push({ label, url });
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 30000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, target = base) {
  await page.goto(target, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 3 && !document.getElementById("loading"), null, { timeout: 120000 });
  if (target.includes("page=events")) await page.waitForSelector('[data-event-catalog][data-status="ready"]', { timeout: 60000 });
  if (target.includes("page=yields")) await page.waitForSelector("[data-yield-catalog]", { timeout: 60000 });
  if (target.includes("advisor=explorer")) await page.waitForSelector("[data-explorer-chart]", { timeout: 60000 });
  if (target.includes("view=city")) await page.waitForFunction(() => window.__app.mode === "city" && !!document.querySelector(".cv-dock"), null, { timeout: 60000 });
  await settle(page);
}

async function startCapture(page, scene) {
  const directory = path.join(WORK, scene.id);
  await mkdir(directory, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  const writes = [];
  cdp.on("Page.screencastFrame", (event) => {
    const index = frames.length;
    const body = Buffer.from(event.data, "base64");
    const timestamp = Number(event.metadata?.timestamp ?? Date.now() / 1000);
    frames.push({ index, timestamp, bytes: body.length, sha256: sha(body) });
    writes.push(writeFile(path.join(directory, `frame_${String(index).padStart(6, "0")}.jpg`), body));
    cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg", quality: 90, maxWidth: scene.capture === "mobile" ? 390 : 1920,
    maxHeight: scene.capture === "mobile" ? 844 : 1080, everyNthFrame: 1,
  });
  await page.waitForTimeout(180);
  return { cdp, directory, frames, writes };
}
async function stopCapture(scene, capture) {
  await capture.cdp.send("Page.stopScreencast");
  await Promise.all(capture.writes);
  await capture.cdp.detach();
  const frames = capture.frames;
  if (frames.length < scene.duration * 2) throw new Error(`${scene.id}: only ${frames.length} source frames for ${scene.duration}s`);
  const first = frames[0].timestamp;
  const rows = frames.map((frame) => ({ ...frame, relative: frame.timestamp - first })).filter((frame) => frame.relative <= scene.duration);
  const unique = new Set(rows.map((frame) => frame.sha256)).size;
  const coverage = rows.at(-1)?.relative || 0;
  if (coverage < scene.duration - 0.5) throw new Error(`${scene.id}: capture ends at ${coverage}s, before ${scene.duration}s target`);
  if (unique < scene.duration * 1.5) throw new Error(`${scene.id}: only ${unique} distinct source frames; static capture is not acceptable`);
  const concat = [];
  for (let i = 0; i < rows.length; i++) {
    const current = rows[i], next = rows[i + 1];
    const end = next ? Math.min(scene.duration, next.relative) : scene.duration;
    const duration = Math.max(1 / 120, end - current.relative);
    concat.push(`file 'frame_${String(current.index).padStart(6, "0")}.jpg'`, `duration ${duration.toFixed(6)}`);
  }
  concat.push(`file 'frame_${String(rows.at(-1).index).padStart(6, "0")}.jpg'`);
  await writeFile(path.join(capture.directory, "frames.concat"), concat.join("\n") + "\n");
  await writeFile(path.join(capture.directory, "source-frames.json"), JSON.stringify({ scene: scene.id, frames: rows }, null, 2) + "\n");
  const raw = path.join(capture.directory, "raw-30fps.mp4");
  ffmpeg(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", path.join(capture.directory, "frames.concat"),
    "-vf", "fps=30,format=yuv420p", "-frames:v", String(scene.duration * 30), "-c:v", "libx264", "-preset", "fast", "-crf", "16",
    "-an", raw]);
  const probe = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_read_frames,r_frame_rate", "-of", "json", raw], { encoding: "utf8" });
  const video = JSON.parse(probe.stdout).streams[0];
  const wantedWidth = scene.capture === "mobile" ? 390 : 1920, wantedHeight = scene.capture === "mobile" ? 844 : 1080;
  check(scene.id, "scene capture has exact dimensions/rate/frame count", probe.status === 0 && video.width === wantedWidth && video.height === wantedHeight
    && video.r_frame_rate === "30/1" && Number(video.nb_read_frames) === scene.duration * 30, video);
  return { file: raw, sourceFrames: rows.length, distinctSourceFrames: unique, sourceCoverageSeconds: coverage, encodedFrames: Number(video.nb_read_frames) };
}

async function sceneState(page) {
  const state = await page.evaluate(() => {
    const iframe = document.querySelector("iframe");
    const win = iframe?.contentWindow || window;
    const doc = iframe?.contentDocument || document;
    const app = win.__app;
    return {
      url: location.href,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      product: app ? {
        mode: app.mode, lens: app.state.lens?.id || null, band: app.state.band?.map(String) || null,
        city: app.cityView?.city?.id || app.state.selectedCity?.id || null,
        state: app.state.selectedState == null ? null : app.data.world.states[app.state.selectedState]?.fips,
        admin: app.state.selectedAdminArea?.adcode || null,
        resources: app.state.showResources,
        camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale },
        pedia: app.pedia?.page || null,
        advisor: app.advisors?.current || null,
        performance: app.performanceSnapshot?.() || null,
      } : null,
      map: doc.getElementById("map")?.toDataURL("image/png") || null,
      minimap: doc.getElementById("minimap")?.toDataURL("image/png") || null,
      visibleText: document.body.innerText.slice(0, 50000),
      documentScrollWidth: document.documentElement.scrollWidth,
      activeElement: document.activeElement?.outerHTML?.slice(0, 500) || null,
    };
  });
  if (state.map) { state.mapSha256 = sha(state.map); delete state.map; }
  if (state.minimap) { state.minimapSha256 = sha(state.minimap); delete state.minimap; }
  return state;
}
async function saveEvidence(page, scene, expectedText) {
  await recordVisibleTextSnapshot(page, scene, "end");
  const state = await sceneState(page);
  const body = await page.screenshot({ type: "jpeg", quality: 90 });
  const file = path.join(EVIDENCE, "scenes", `${scene.id}.jpg`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  for (const text of expectedText) check(scene.id, `final UI contains ${text}`, state.visibleText.includes(text), state.visibleText.slice(0, 1200));
  if (scene.capture === "mobile") check(scene.id, "mobile layout is contained", state.viewport.width === 390 && state.viewport.height === 844 && state.documentScrollWidth <= 390,
    { viewport: state.viewport, scrollWidth: state.documentScrollWidth });
  return { file: path.relative(OUT, file), bytes: body.length, sha256: sha(body), expectedText, state };
}

async function visibleResource(page) {
  return page.evaluate(() => {
    const app = window.__app;
    for (const item of app.data.resources.items) {
      if (app.state.resourceFilter?.types && !app.state.resourceFilter.types.has(item.type)) continue;
      const [cx, cy] = app.cam.toScreen(app.w.grid.cx(item.cell), app.w.grid.cy(item.cell));
      if (cx < 20 || cx > innerWidth - 20 || cy < 80 || cy > innerHeight - 100) continue;
      for (let dy = -40; dy <= 40; dy += 8) for (let dx = -40; dx <= 40; dx += 8) {
        const x = Math.round(cx + dx), y = Math.round(cy + dy), hit = app.hitResource(x, y);
        if (hit?.id === item.id && document.elementFromPoint(x, y)?.id === "map") return { id: item.id, name: item.name, source: item.source, state: item.state, x, y };
      }
    }
    return null;
  });
}
async function selectChart(page, x, y, size, colour) {
  for (const [selector, value] of [["x", x], ["y", y], ["scale", "linear"], ["size", size], ["colour", colour]]) {
    const control = page.locator(`[data-explorer-chart-${selector}]`);
    await control.focus();
    await control.selectOption(value);
  }
}

const handlers = {
  "national-search": async ({ page, at, scene }) => {
    await at(2.4, async () => {
      await page.mouse.move(850, 500); await page.mouse.down(); await page.mouse.move(1010, 550, { steps: 18 }); await page.mouse.up();
    });
    await at(3.6, async () => { await page.mouse.move(900, 500); await page.mouse.wheel(0, -180); });
    await at(4.8, async () => { await page.locator("#search-input").fill("Suzhou"); await page.waitForFunction(() => window.__app.search.adminState !== "loading"); });
    await at(7.2, async () => { await page.locator("#sr-1").click(); await settle(page); });
    await at(9.3, async () => { await page.locator("#search-input").fill("Shenzhen"); await page.locator("#search-input").press("Enter"); await settle(page); });
    check(scene.id, "search selects real Shenzhen", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151215" && document.querySelector("#city-panel .cv-open")));
  },
  "lenses-bands": async ({ page, at, scene }) => {
    await at(0.6, async () => { await page.locator('#lens-quick [data-id="population"]').click(); await settle(page); });
    await at(1.8, async () => { await page.locator('#lens-quick [data-id="gdp"]').click(); await settle(page); });
    await at(2.9, async () => {
      const box = await page.locator(".lg-scale").boundingBox(); await page.mouse.move(box.x + box.width * 0.5, box.y + Math.min(8, box.height / 2));
    });
    await at(4.5, async () => {
      const box = await page.locator(".lg-scale").boundingBox(), y = box.y + Math.min(8, box.height / 2);
      await page.mouse.move(box.x + box.width * 0.7, y); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.3, y, { steps: 12 }); await page.mouse.up();
    });
    await at(6.2, async () => { await page.mouse.move(20, 45); });
    await at(7.4, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="relief"]').click(); await settle(page); });
    await at(9.0, async () => { await page.locator('.lg-cat[data-k="2"]').click(); await settle(page); });
    await at(10.0, async () => { await page.locator('.lg-cat[data-k="3"]').click(); await settle(page); });
    await at(11.0, async () => { await page.locator('.lg-cat[data-k="1"]').click(); await settle(page); });
    check(scene.id, "categorical band is real", await page.evaluate(() => window.__app.state.lens?.id === "relief" && window.__app.state.band?.length === 2));
  },
  "worldcover-null": async ({ page, at, scene }) => {
    await page.waitForSelector("[data-tree-lens]", { timeout: 60000 });
    await at(1.6, async () => { await page.locator("[data-tree-lens]").click(); await settle(page); });
    await at(4.4, async () => { await page.locator(".adv-close").click(); });
    await at(5.6, async () => { await page.mouse.move(900, 500); await page.mouse.wheel(0, -240); await settle(page); });
    await at(7.0, async () => {
      await page.mouse.move(820, 480); await page.mouse.down(); await page.mouse.move(970, 540, { steps: 16 }); await page.mouse.up();
    });
    await at(8.4, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="relief"]').click(); await settle(page); });
    await at(10.4, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="landcover_tree_share"]').click(); await settle(page); });
    check(scene.id, "tree lens is active", await page.evaluate(() => window.__app.state.lens?.id === "landcover_tree_share"));
  },
  "resources-map": async ({ page, at, scene }) => {
    let selectedResource = null;
    await at(0.8, async () => {
      if (!await page.evaluate(() => window.__app.state.showResources)) await page.locator("#btn-res").click();
      await page.locator("#btn-advisors").click(); await page.locator('.adv-tabs [data-adv="energy"]').click();
    });
    await at(3.0, async () => { await page.locator('.adv-chip[data-key="coal_plant"]').click(); await settle(page); });
    await at(5.8, async () => { await page.locator(".adv-close").click(); await settle(page); });
    await at(8.0, async () => {
      const target = await visibleResource(page);
      selectedResource = target;
      check(scene.id, "visible resource hit uses production record", Boolean(target), target);
      await page.mouse.move(target.x, target.y); await page.waitForTimeout(150);
      check(scene.id, "resource remains hittable at click time", await page.evaluate(({ x, y, id }) => window.__app.hitResource(x, y)?.id === id, target), target);
      await page.mouse.click(target.x, target.y); await page.waitForTimeout(500); await settle(page);
    });
    await page.waitForSelector('#city-panel[data-kind="record"]:not([hidden])', { timeout: 30000 });
    const recordText = await page.locator("#city-panel").innerText();
    check(scene.id, "map resource opens its real source record", Boolean(selectedResource)
      && recordText.includes("资源详情") && recordText.includes(selectedResource.name)
      && recordText.includes(selectedResource.source === "wri_power" ? "WRI" : selectedResource.source === "usgs_mrds" ? "USGS MRDS" : "来源记录"),
      { selectedResource, recordText });
    const expectedState = await page.evaluate((abbr) => window.__app.data.states.find((row) => row.abbr === abbr)?.name || abbr, selectedResource.state);
    check(scene.id, "resource record shows a natural province name", recordText.includes(`省份\t${expectedState}`) || recordText.includes(`省份\n${expectedState}`),
      { state: selectedResource.state, expectedState, recordText });
  },
  "city-resources-compare": async ({ page, at, scene }) => {
    await page.waitForSelector('[data-resource-id="wri-WRI1070758"]', { timeout: 60000 });
    await at(1.8, async () => { await page.locator('[data-resource-id="wri-WRI1070758"]').click(); await settle(page); });
    await at(4.3, async () => { await page.locator('.cv-tabs [data-tab="compare"]').click(); await settle(page); });
    await at(6.5, async () => { await page.locator('button[data-compare-set="official"]').click(); await settle(page); });
    await at(9.0, async () => { await page.locator('button[data-compare-set="size"]').click(); await settle(page); });
    await at(10.7, async () => { await page.locator('button[data-compare-set="official"]').click(); await settle(page); });
    check(scene.id, "official Compare retains exact city", await page.evaluate(() => window.__app.cityView.city?.id === "ne-1159151385" && document.querySelector("[data-compare]")?.dataset.compareSet === "official"));
  },
  "citizens-census": async ({ page, at, scene }) => {
    await page.waitForSelector('[data-citizens][data-optional-state="ready"]', { timeout: 60000 });
    await at(1.5, async () => { await page.locator('[data-census-key="age_0_14"]').click(); });
    await at(3.4, async () => { await page.locator('[data-census-group="education"] > summary').click(); await page.locator('[data-census-key="education_college"]').click(); });
    await at(6.4, async () => { await page.locator('[data-census-group="migration"] > summary').click(); });
    await at(8.0, async () => { await page.locator('[data-census-key="outside_province"]').click(); });
    check(scene.id, "migration readout is exact provincial background", (await page.locator('[data-census-group="migration"] [data-census-readout]').innerText()).includes("10,308,610"));
  },
  explorer: async ({ page, at, scene }) => {
    await at(0.8, async () => { await page.locator("[data-explorer-level]").selectOption("cities"); await selectChart(page, "scalerank", "population", "official_students", "official_gdp"); });
    await at(3.2, async () => { await page.locator("[data-explorer-chart-canvas]").scrollIntoViewIfNeeded(); });
    await at(3.8, async () => { await page.locator("[data-explorer-chart-scale]").selectOption("log"); });
    await at(4.3, async () => { await page.locator("[data-explorer-chart-scale]").selectOption("linear"); });
    await at(4.8, async () => { await page.locator("[data-explorer-sort]").selectOption("population"); });
    await at(5.2, async () => { await page.locator("[data-explorer-direction]").selectOption("desc"); });
    await at(5.8, async () => {
      await page.locator("[data-explorer-filter-field]").selectOption("population"); await page.locator("[data-explorer-op]").selectOption(">=");
      await page.locator("[data-explorer-filter-value]").fill("10000000"); await page.locator("[data-explorer-apply-filter]").click();
    });
    await at(6.5, async () => { await page.locator("[data-explorer-chart-size]").selectOption(""); });
    await at(6.9, async () => { await page.locator("[data-explorer-chart-size]").selectOption("official_students"); });
    await at(7.3, async () => { await page.locator("[data-explorer-chart-colour]").selectOption("official_doctors"); });
    await at(7.7, async () => { await page.locator("[data-explorer-chart-colour]").selectOption("official_gdp"); });
    await at(8.2, async () => { await page.locator("[data-explorer-table]").scrollIntoViewIfNeeded(); });
    await at(8.7, async () => { const canvas = page.locator("[data-explorer-chart-canvas]"); await canvas.focus(); await canvas.press("Home"); });
    await at(9.1, async () => { await page.locator("[data-explorer-chart-canvas]").press("End"); });
    await at(9.5, async () => { await page.locator("[data-explorer-chart-canvas]").press("ArrowLeft"); });
    await at(10.2, async () => { await page.locator("[data-explorer-clear-filter]").click(); await page.locator("[data-explorer-query]").fill("ＳＨＡＮＧＨＡＩ"); });
    await at(11.5, async () => { await page.locator("[data-explorer-chart-canvas]").scrollIntoViewIfNeeded(); });
    await at(12.4, async () => {
      const pending = page.waitForEvent("download"); await page.locator("[data-explorer-export]").click();
      const download = await pending, target = path.join(DOWNLOADS, "chinaciv-explorer-cities.csv");
      await download.saveAs(target);
      const body = await readFile(target);
      check(scene.id, "real Shanghai CSV downloads", download.suggestedFilename() === "chinaciv-explorer-cities.csv" && body.length > 300 && body[0] === 0xef,
        { bytes: body.length, sha256: sha(body) });
    });
    await at(14.2, async () => {
      const canvas = page.locator("[data-explorer-chart-canvas]"); await canvas.focus(); await canvas.press("Enter");
      await page.waitForFunction(() => window.__app.state.selectedCity?.id === "ne-1159151605");
    });
    check(scene.id, "scatter point activates Shanghai on map", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151605"));
  },
  almanac: async ({ page, at }) => {
    await at(0.6, async () => {
      await page.locator("#pedia-body").hover();
      for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 160); await page.waitForTimeout(90); }
    });
    await at(2.2, async () => { await page.locator('[data-yield-stat="gold"]').evaluate((element) => element.scrollIntoView({ block: "start" })); });
    await at(4.1, async () => { await page.locator('#pedia-nav [data-slug="events"]').click(); await page.waitForSelector('[data-event-catalog][data-status="ready"]'); });
    await at(4.8, async () => { await page.locator("[data-event-year-filter]").selectOption("2024"); });
    await at(5.3, async () => { await page.locator("[data-event-min-magnitude]").fill("6"); });
    await at(5.8, async () => { await page.locator("[data-event-reset]").click(); });
    await at(6.4, async () => { await page.locator("[data-event-search]").fill("us70006t1x"); });
    await at(7.7, async () => { await page.locator('#pedia-nav [data-slug="resources"]').click(); });
    await at(8.8, async () => { await page.locator("[data-airport-search]").fill("HLD"); });
    await at(9.4, async () => { await page.locator("[data-airport-search]").fill(""); });
    await at(10.2, async () => { await page.locator('[data-infrastructure-airport]').first().evaluate((element) => element.scrollIntoView({ block: "start" })); });
    await at(12.0, async () => {
      await page.locator("#pedia-body").hover();
      for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(120); }
    });
    await at(14.2, async () => { await page.locator("[data-airport-search]").fill("HLD"); });
    await at(15.4, async () => { await page.locator("[data-airport-search]").fill(""); });
  },
  "advisor-report": async ({ page, at, scene }) => {
    await at(0.7, async () => { await page.locator("#btn-advisors").click(); await page.locator('.adv-tabs [data-adv="economy"]').click(); });
    await at(2.4, async () => { await page.locator('[data-socio-metric="nbs_gdp"]').click(); });
    await at(4.0, async () => { await page.locator('[data-report="gold"]').click(); await page.waitForSelector("#yield-report:not([hidden])"); });
    await at(7.2, async () => { await page.locator('#yield-report [data-advisor="economy"]').click(); await settle(page); });
    await at(8.0, async () => { await page.locator('.adv-tabs [data-adv="culture"]').click(); });
    await at(8.8, async () => { await page.locator('.adv-tabs [data-adv="economy"]').click(); });
    check(scene.id, "report link returns to Economy Advisor", await page.evaluate(() => window.__app.mode === "advisor" && window.__app.advisors.current === "economy"));
  },
  "share-download": async ({ page, at, scene }) => {
    await page.evaluate(() => window.__app.setLens("landcover_tree_share")); await settle(page);
    await at(0.8, async () => { await page.locator("#btn-share").click(); });
    await at(2.5, async () => {
      await page.locator('[data-act="copy"]').click(); await page.waitForTimeout(300);
      const copy = await page.evaluate(() => ({ status: document.querySelector(".sp-status").textContent, fallback: !document.querySelector(".sp-url").hidden }));
      check(scene.id, "copy uses real success or explicit URL fallback", copy.status.includes("已复制") || copy.fallback, copy);
    });
    await at(4.2, async () => {
      const pending = page.waitForEvent("download"); await page.locator('[data-act="image"]').click(); const download = await pending;
      const target = path.join(DOWNLOADS, "chinaciv-landcover-tree-share-nanjing.png"); await download.saveAs(target);
      const body = await readFile(target);
      check(scene.id, "real 1600x900 share PNG downloads", body.length > 10000 && body.readUInt32BE(16) === 1600 && body.readUInt32BE(20) === 900,
        { bytes: body.length, sha256: sha(body) });
    });
    await at(6.8, async () => { await page.keyboard.press("Escape"); });
  },
  mobile: async ({ page, at, scene }) => {
    await at(0.8, async () => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 160, y: 390, id: 1 }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 160 + i * 7, y: 390 + i * 2, id: 1 }] });
        await page.waitForTimeout(35);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await cdp.detach();
    });
    await at(3.2, async () => { await page.locator("#search-input").fill("Suzhou"); await page.waitForFunction(() => window.__app.search.adminState !== "loading"); });
    await at(5.0, async () => { await page.locator('[data-entity-key="city:ne-1159149145"]').tap(); await settle(page); });
    await at(7.0, async () => { await page.locator(".cv-open").tap(); await page.waitForSelector('[data-citizens][data-optional-state="ready"]'); });
    await at(9.2, async () => { await page.locator('[data-census-key="age_60_plus"]').tap(); });
    check(scene.id, "touch census category is pinned", await page.locator('[data-census-key="age_60_plus"]').getAttribute("aria-pressed") === "true");
  },
  "gallery-performance": async ({ page, at, scene }) => {
    await at(0.6, async () => { await page.locator('#lens-quick [data-id="population"]').click(); await settle(page); });
    await at(2.4, async () => { await page.locator('#lens-quick [data-id="gdp"]').click(); await settle(page); });
    await at(3.4, async () => {
      await page.mouse.move(800, 480); await page.mouse.down(); await page.mouse.move(940, 525, { steps: 18 }); await page.mouse.up();
    });
    await at(4.0, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="relief"]').click(); await settle(page); });
    await at(6.2, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="landcover_tree_share"]').click(); await settle(page); });
    await at(8.2, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="city_population"]').click(); await settle(page); });
    await at(10.0, async () => { await page.locator("#btn-lenses").click(); await page.locator('.lp-tile[data-id="gdp"]').click(); await settle(page); });
    await at(10.9, async () => {
      await page.mouse.move(900, 500); await page.mouse.down(); await page.mouse.move(1030, 535, { steps: 18 }); await page.mouse.up();
    });
    check(scene.id, "theme recap ends on the GDP map", await page.evaluate(() => window.__app.state.lens?.id === "gdp"));
  },
  "sources-boundaries": async ({ page, at, scene }) => {
    await at(0.8, async () => { await page.mouse.move(900, 500); await page.mouse.wheel(0, 160); await settle(page); });
    await at(2.8, async () => {
      await page.mouse.move(820, 500); await page.mouse.down(); await page.mouse.move(960, 530, { steps: 14 }); await page.mouse.up();
    });
    await at(4.8, async () => { await page.mouse.move(900, 500); await page.mouse.wheel(0, 120); await settle(page); });
    await at(6.2, async () => {
      await page.mouse.move(880, 500); await page.mouse.down(); await page.mouse.move(990, 520, { steps: 18 }); await page.mouse.up();
    });
    check(scene.id, "brand closing remains on the interactive national map", await page.evaluate(() => Boolean(window.__app && !window.__app.cam.moving)));
  },
};

const expectedText = {
  "national-search": ["深圳", "3,680,200"],
  "lenses-bands": ["地形", "丘陵"],
  "worldcover-null": ["树木覆盖"],
  "resources-map": ["资源详情", "WRI"],
  "city-resources-compare": ["2024", "南京"],
  "citizens-census": ["登记地在省外", "全国同表"],
  explorer: ["上海", "5392700", "CSV"],
  almanac: ["机场"],
  "advisor-report": ["经济 · NBS", "2024"],
  "share-download": ["南京", "树木覆盖"],
  mobile: ["60 岁及以上", "18,505,345", "全国同表"],
  "gallery-performance": ["GDP"],
  "sources-boundaries": ["中华方略图"],
};

function assTime(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}
function srtTime(seconds) {
  const ms = Math.round(seconds * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}
async function writeSubtitles() {
  const ass = ["[Script Info]", "Title: ChinaCiv Promo V2 Chinese Subtitles", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "WrapStyle: 0", "",
    "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Chinese,WenQuanYi Zen Hei,42,&H00FFFFFF,&H000000FF,&H00101A24,&H9C101A24,0,0,0,0,100,100,0,0,3,5,0,2,90,90,32,1", "",
    "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"];
  const srt = [];
  let offset = 0, index = 1;
  for (const scene of storyboard.scenes) {
    for (const cue of scene.cues) {
      const start = offset + cue.start, end = offset + cue.end;
      ass.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Chinese,,0,0,0,,${cue.text}`);
      srt.push(String(index++), `${srtTime(start)} --> ${srtTime(end)}`, cue.text, "");
    }
    offset += scene.duration;
  }
  await writeFile(path.join(OUT, "subtitles.ass"), ass.join("\n") + "\n");
  await writeFile(path.join(OUT, "subtitles.zh-CN.srt"), srt.join("\n") + "\n");
}

async function composeVideo(sceneArtifacts) {
  const inputs = [];
  let offset = 0;
  for (const scene of storyboard.scenes) {
    const artifact = sceneArtifacts.get(scene.id);
    let file = artifact.file;
    if (scene.capture === "mobile") {
      file = path.join(WORK, "mobile-1080p.mp4");
      const font = "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc";
      const overlay = storyboard.mobileOverlay;
      if (HAS_DRAWTEXT) {
        ffmpeg(["-y", "-v", "error", "-i", artifact.file, "-f", "lavfi", "-i", `color=c=0x0b1622:s=1920x1080:r=30:d=${scene.duration}`,
          "-filter_complex", `[1:v][0:v]overlay=(W-w)/2:(H-h)/2:shortest=1,drawbox=x=725:y=78:w=470:h=924:color=0xc9a45c@0.85:t=2,drawtext=fontfile=${font}:text='${overlay.leftTitle}':fontcolor=0xecd08e:fontsize=58:x=150:y=330,drawtext=fontfile=${font}:text='${overlay.leftSubtitle}':fontcolor=white:fontsize=40:x=150:y=420,drawtext=fontfile=${font}:text='${overlay.rightTitle}':fontcolor=0xc5d1dc:fontsize=36:x=1250:y=350,drawtext=fontfile=${font}:text='${overlay.rightSubtitle}':fontcolor=0xc5d1dc:fontsize=32:x=1250:y=420[v]`,
          "-map", "[v]", "-frames:v", String(scene.duration * 30), "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-an", file]);
      } else {
        const overlayPng = path.join(WORK, "mobile-overlay.png");
        const python = process.env.PYTHON || "python3";
        execFileSync(python, [path.join(ROOT, "tests", "render_mobile_overlay.py"), path.join(DEV, "storyboard.json"), overlayPng, font], { stdio: "inherit" });
        // The PNG is a single frame: loop it so shortest=1 is bounded by the colour source (d=<duration>).
        ffmpeg(["-y", "-v", "error", "-i", artifact.file, "-f", "lavfi", "-i", `color=c=0x0b1622:s=1920x1080:r=30:d=${scene.duration}`, "-loop", "1", "-framerate", "30", "-i", overlayPng,
          // The PNG overlay is full-range RGB; normalise to limited-range yuv420p so the final
          // stream stays yuv420p (not yuvj420p) like the drawtext path and the rest of the film.
          "-filter_complex", "[1:v][0:v]overlay=(W-w)/2:(H-h)/2:shortest=1[base];[base][2:v]overlay=0:0:shortest=1,format=yuv420p,setrange=limited[v]",
          "-map", "[v]", "-frames:v", String(scene.duration * 30), "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-an", file]);
      }
    }
    inputs.push({ scene: scene.id, file, start: offset, end: offset + scene.duration });
    offset += scene.duration;
  }
  const concatFile = path.join(WORK, "scenes.concat");
  await writeFile(concatFile, inputs.map(({ file }) => `file '${file}'`).join("\n") + "\n");
  const videoOnly = path.join(OUT, "chinaciv-promo-v2-final-video-only.mp4");
  ffmpeg(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", videoOnly]);
  await writeSubtitles();
  const finalMp4 = path.join(OUT, MP4_NAME);
  const subtitleMode = HAS_SUBTITLES ? "burned" : "soft";
  if (HAS_SUBTITLES) {
    ffmpeg(["-y", "-v", "error", "-i", videoOnly, "-i", path.join(OUT, "original-score.wav"),
      "-vf", `subtitles=${path.join(OUT, "subtitles.ass")}:fontsdir=/usr/share/fonts/truetype/wqy`,
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
      "-r", "30", "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "192k", "-ar", "48000", "-ac", "2",
      "-movflags", "+faststart", "-shortest", finalMp4], 1800000);
  } else {
    // No libass: burn the cues in from Pillow-rendered PNG overlays, each enabled for its own time
    // range, so viewers see the narration without needing a subtitle track. The .srt/.ass sidecars
    // remain part of the release either way.
    const cueDir = path.join(WORK, "subtitle-cues");
    const python2 = process.env.PYTHON || "python3";
    execFileSync(python2, [path.join(ROOT, "tests", "render_subtitle_overlays.py"), path.join(OUT, "subtitles.zh-CN.srt"), cueDir, "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"], { stdio: "inherit" });
    const cueManifest = JSON.parse(await readFile(path.join(cueDir, "manifest.json"), "utf8"));
    // Pre-composite the cues into ONE alpha track (a transparent frame fills each gap), then overlay it
    // in a single pass. Overlaying 43 looped PNG inputs per frame is orders of magnitude slower.
    const blank = path.join(cueDir, "blank.png");
    const concatLines = [];
    let prevEnd = 0;
    for (const cue of cueManifest) {
      if (cue.start - prevEnd > 0.001) { concatLines.push(`file '${blank}'`, `duration ${(cue.start - prevEnd).toFixed(3)}`); }
      concatLines.push(`file '${path.join(cueDir, cue.file)}'`, `duration ${(cue.end - cue.start).toFixed(3)}`);
      prevEnd = cue.end;
    }
    const tailSeconds = Math.max(0.5, storyboard.targetDuration - prevEnd + 0.5);
    concatLines.push(`file '${blank}'`, `duration ${tailSeconds.toFixed(3)}`, `file '${blank}'`);
    const concatPath = path.join(cueDir, "cues.concat");
    await writeFile(concatPath, concatLines.join("\n") + "\n");
    execFileSync(python2, ["-c", "from PIL import Image; Image.new('RGBA', (1920, 1080), (0, 0, 0, 0)).save(" + JSON.stringify(blank) + ")"], { stdio: "inherit" });
    const cueTrack = path.join(cueDir, "cue-track.mov");
    ffmpeg(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", concatPath, "-vf", "fps=30,format=rgba", "-c:v", "qtrle", "-t", String(storyboard.targetDuration), cueTrack]);
    ffmpeg(["-y", "-v", "error", "-i", videoOnly, "-i", path.join(OUT, "original-score.wav"), "-i", cueTrack,
      "-filter_complex", "[0:v][2:v]overlay=0:0:format=auto,scale=in_range=full:out_range=limited,format=yuv420p,setrange=limited[v]",
      "-map", "[v]", "-map", "1:a",
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
      "-r", "30", "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "192k", "-ar", "48000", "-ac", "2",
      "-movflags", "+faststart", "-frames:v", String(storyboard.targetDuration * storyboard.fps), finalMp4], 1800000);
  }
  const previewMp4 = path.join(OUT, PREVIEW_NAME);
  ffmpeg(["-y", "-v", "error", "-i", finalMp4, "-vf", "scale=1920:1080", "-c:v", "libx264", "-preset", "medium",
    "-crf", "30", "-maxrate", "1000k", "-bufsize", "2000k", "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "96k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart", previewMp4], 1800000);
  const previewStat = await stat(previewMp4);
  if (previewStat.size >= 30 * 1024 * 1024) throw new Error(`preview MP4 exceeds 30 MiB: ${previewStat.size}`);
  return { finalMp4, previewMp4, previewBytes: previewStat.size, videoOnly, inputs };
}

try {
  site = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
  receiver = createHttpServer(async (req, res) => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
    try {
      if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
      if (req.method !== "POST") { res.writeHead(200, cors); res.end("ok"); return; }
      const name = path.basename(new URL(req.url, receiverBase).pathname);
      if (name !== "original-score.wav") { res.writeHead(400, cors); res.end("bad name"); return; }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      await writeFile(path.join(OUT, name), body);
      posted.push({ name, bytes: body.length, sha256: sha(body) });
      res.writeHead(200, cors); res.end("ok");
    } catch (error) {
      res.writeHead(500, cors); res.end(String(error));
    }
  });
  await new Promise((resolve, reject) => { receiver.once("error", reject); receiver.listen(receiverPort, "127.0.0.1", resolve); });
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const probe = await browser.newPage();
  let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await probe.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  check("setup", "local server is ready", serverReady, base);

  const sceneArtifacts = new Map();
  const reusedScenes = [];
  for (const scene of storyboard.scenes) {
    const previous = recapture.has(scene.id) ? null : resume?.scenes?.find((row) => row.id === scene.id);
    if (previous) {
      const { start, artifact: previousArtifact, evidence: previousEvidence, ...previousScene } = previous;
      if (JSON.stringify(previousScene) !== JSON.stringify(scene)) throw new Error(`resume storyboard version differs for ${scene.id}`);
      const artifact = previous.artifact;
      const captured = await stat(artifact.file);
      if (captured.size < 10000 || previous.evidence?.sha256 !== sha(await readFile(path.join(OUT, previous.evidence.file)))) throw new Error(`invalid resume evidence for ${scene.id}`);
      sceneArtifacts.set(scene.id, artifact);
      sceneResults.push(previous);
      reusedScenes.push(scene.id);
      log(scene.id, "reuse accepted same-HEAD capture", { artifact: artifact.file, sourceFrames: artifact.sourceFrames });
      continue;
    }
    const mobile = scene.capture === "mobile";
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1920, height: 1080 },
      deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "no-preference", acceptDownloads: true,
    });
    await context.addInitScript(() => {
      const original = CanvasRenderingContext2D.prototype.fillText;
      window.__promoCanvasText = [];
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const value = String(text);
        if (!window.__promoCanvasText.includes(value)) window.__promoCanvasText.push(value);
        return original.call(this, text, ...args);
      };
    });
    if (scene.id === "share-download") await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
    const page = await context.newPage();
    watch(page, scene.id);
    let target = base;
    if (scene.id === "worldcover-null") target = `${base}/#advisor=land`;
    if (scene.id === "city-resources-compare") target = `${base}/#city=ne-1159151385&view=city&section=resources&at=4094,2633,2`;
    if (scene.id === "citizens-census") target = `${base}/#city=ne-1159151385&view=city&section=citizens&at=4094,2633,2`;
    if (scene.id === "explorer") target = `${base}/#advisor=explorer`;
    if (scene.id === "almanac") target = `${base}/#page=yields`;
    if (scene.id === "share-download") target = `${base}/#city=ne-1159151385&view=city&section=landcover`;
    await ready(page, target);
    log(scene.id, "ready", { target });
    const capture = await startCapture(page, scene);
    const begin = Date.now();
    await recordVisibleTextSnapshot(page, scene, "start");
    let midCaptured = false;
    const at = async (offset, action) => {
      const wait = begin + offset * 1000 - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      if (!midCaptured && offset >= scene.duration / 2 && offset < scene.duration - 0.65) {
        await recordVisibleTextSnapshot(page, scene, "mid");
        midCaptured = true;
      }
      await action();
      log(scene.id, `operation@${offset}`, { actualOffset: +((Date.now() - begin) / 1000).toFixed(3) });
    };
    let evidence;
    try {
      await handlers[scene.id]({ page, at, scene, base });
      check(scene.id, "mid-operation visible text snapshot recorded", midCaptured);
      await at(scene.duration - 0.65, async () => { evidence = await saveEvidence(page, scene, expectedText[scene.id]); });
      await at(scene.duration - 0.2, async () => {
        await page.evaluate(() => {
          const app = document.querySelector("iframe")?.contentWindow.__app || window.__app;
          app.requestDraw();
        });
      });
    } catch (error) {
      await stopCapture(scene, capture).catch(() => {});
      throw error;
    }
    const remaining = begin + scene.duration * 1000 - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
    const artifact = await stopCapture(scene, capture);
    sceneArtifacts.set(scene.id, artifact);
    sceneResults.push({ ...scene, start: storyboard.scenes.filter((row) => row.duration && storyboard.scenes.indexOf(row) < storyboard.scenes.indexOf(scene)).reduce((sum, row) => sum + row.duration, 0), artifact, evidence });
    await context.close();
  }
  if (browserErrors.length || failedRequests.length || externalRequests.length) throw new Error(`browser acceptance failed: ${JSON.stringify({ browserErrors, failedRequests, externalRequests })}`);

  const scoreContext = await browser.newContext();
  const scorePage = await scoreContext.newPage(); watch(scorePage, "original-score");
  await scorePage.goto(`${base}/dev/final-showcase/score.html?receiver=${encodeURIComponent(receiverBase)}`, { waitUntil: "networkidle", timeout: 120000 });
  await scorePage.waitForFunction(() => window.__finalScore?.state === "ready", null, { timeout: 120000 });
  const audioStats = await scorePage.evaluate(() => window.__finalScore.render());
  const audioBody = await readFile(path.join(OUT, "original-score.wav"));
  if (audioBody.length < storyboard.targetDuration * 48000 * 4 || audioStats.samples !== storyboard.targetDuration * 48000) throw new Error(`invalid original score ${JSON.stringify(audioStats)}`);
  await scoreContext.close();
  const composed = await composeVideo(sceneArtifacts);
  const finalStat = await stat(composed.finalMp4);
  if (finalStat.size < 10e6) throw new Error(`final MP4 unexpectedly small ${finalStat.size}`);
  const productionAfter = await productionHashes();
  check("production", "all production JSON bytes unchanged", JSON.stringify(productionBefore) === JSON.stringify(productionAfter));
  // Compare against the commit the render started from, not a fixed historical checkpoint: the guard's job is to
  // prove the render itself did not alter protected inputs, and legitimate product history since the old
  // checkpoint (e.g. merged redaction commits) must not fail it. Working tree vs HEAD is the real invariant.
  const gitProduction = spawnSync("git", ["diff", "--exit-code", "HEAD", "--", "full/web/data", "data", "reference", "pipeline", "web"], { cwd: REPO, encoding: "utf8" });
  check("production", "protected product inputs have no git diff", gitProduction.status === 0, gitProduction.stdout || gitProduction.stderr);
  const sourceFiles = ["full/tests/render_final_showcase.mjs", "full/tests/verify_final_showcase.py", "full/tests/test_promo_v2_content.mjs",
    "full/tests/promo_visible_text_rules.mjs", "full/tests/promo_v2_visible_copy.mjs", "full/tests/promo_v2_visible_copy.test.mjs",
    ...["storyboard.json", "score.html", "score.js", "diagnostics.html"].map((name) => `full/web/dev/final-showcase/${name}`)];
  const sourceSha256 = {};
  for (const name of sourceFiles) sourceSha256[name] = sha(await readFile(path.join(REPO, name)));
  result = {
    ok: true, startedAt, finishedAt: new Date().toISOString(), sourceHead, productBaseline: PRODUCT_BASELINE, branch,
    technicalPath: "Real Chromium Page.startScreencast JPEG frames of the unmodified final application; segmented desktop 1920x1080 and genuine 390x844 touch capture; mobile composited into a promotional 1080p chapter; FFmpeg constant-30fps H.264, ASS Chinese subtitles, original Web Audio WAV and system FFmpeg AAC-LC/loudnorm/faststart; a complete 1080p preview is derived from the verified master timeline.",
    browser: browser.version(), storyboard, scenes: sceneResults, operations, visibleTextSnapshots,
    artifacts: { mp4: path.basename(composed.finalMp4), preview: path.basename(composed.previewMp4), previewBytes: composed.previewBytes, videoOnly: path.basename(composed.videoOnly), audio: "original-score.wav", storyboard: "storyboard.json", subtitles: ["subtitles.ass", "subtitles.zh-CN.srt"], bytes: finalStat.size },
    audio: audioStats, receiverPosts: posted, productionSha256: productionAfter, sourceSha256,
    recovery: resumePath ? { resumedFrom: resumePath, reusedScenes, recapturedScenes: [...recapture] } : null,
    browserErrors, failedRequests, externalRequests, freeBytesAtStart: freeBytes, workDirectory: WORK,
  };
  await writeFile(RESULT, JSON.stringify(result, null, 2) + "\n");
  await writeFile(path.join(OUT, "operations.jsonl"), operations.map((row) => JSON.stringify(row)).join("\n") + "\n");
  console.log(`[done] ${composed.finalMp4} ${finalStat.size} bytes`);
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
  result = { ok: false, startedAt, finishedAt: new Date().toISOString(), sourceHead, productBaseline: PRODUCT_BASELINE, branch, storyboard, error: failure, scenes: sceneResults, operations, visibleTextSnapshots,
    browserErrors, failedRequests, externalRequests, receiverPosts: posted, workDirectory: WORK };
  await writeFile(RESULT, JSON.stringify(result, null, 2) + "\n");
  await writeFile(path.join(OUT, "operations.jsonl"), operations.map((row) => JSON.stringify(row)).join("\n") + "\n");
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (receiver) receiver.close();
  if (site) site.kill("SIGTERM");
}

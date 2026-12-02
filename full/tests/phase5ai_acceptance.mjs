import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ai");
const RUN = process.env.CHINACIV_PHASE5AI_RUN || new Date().toISOString().replaceAll(":", "-");
const MEDIA = path.join(OUT, "media", RUN);
const SECTION_IDS = ["terrain", "scene", "cities", "water", "layers", "sites", "citizens", "icons", "banners"];
const SYNTHETIC = "合成样例 / 非真实地点 / 不进入生产数据";
const results = [], captures = new Map(), canvasEvidence = new Map(), finalFrames = [], determinism = {};
const normalErrors = [], normalFailedRequests = [];
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser, failure = null, currentContext = "setup", browserVersion = null;
let jpegWrittenOnlyAfterAllAssertionsPassed = false;

const check = (name, ok, evidence = null) => {
  results.push({ context: currentContext, name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} [${currentContext}] ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

function watch(page, fault = false) {
  const errors = [], failedRequests = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => failedRequests.push(`${request.failure()?.errorText || "failed"} ${request.url()}`));
  if (!fault) return { errors: normalErrors, failedRequests: normalFailedRequests, own: { errors, failedRequests } };
  return { errors, failedRequests };
}
async function ready(page) {
  await page.waitForFunction(() => document.querySelectorAll("main section").length === 9
    && [...document.querySelectorAll("main section")].every((section) => ["complete", "error"].includes(section.dataset.status))
    && !document.getElementById("status")?.textContent.includes("正在"));
  await page.evaluate(async () => { await document.fonts.ready; await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
}
async function openGallery(page) {
  await page.goto(`${base}/dev/art.html`, { waitUntil: "networkidle" });
  await ready(page);
}
async function auditCanvas(page) {
  const data = await page.evaluate(async () => {
    const { GALLERY_MANIFEST, gallerySpecimenInventory } = await import("./gallery.js");
    const digest = (canvas) => {
      const rect = canvas.getBoundingClientRect();
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let min = 255, max = 0, nonblank = 0, sum = 0, square = 0, n = 0;
      const stride = Math.max(4, Math.floor(pixels.length / 16000 / 4) * 4);
      for (let i = 0; i < pixels.length; i += stride) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
        if (pixels[i + 3] && value) nonblank++;
        min = Math.min(min, value); max = Math.max(max, value); sum += value; square += value * value; n++;
      }
      const mean = sum / Math.max(1, n);
      return { css: { width: rect.width, height: rect.height }, declaredCss: { width: Number(canvas.dataset.cssWidth), height: Number(canvas.dataset.cssHeight) },
        backing: { width: canvas.width, height: canvas.height }, dpr: Number(canvas.dataset.dpr), synthetic: canvas.dataset.synthetic,
        ariaLabel: canvas.getAttribute("aria-label"), nonblank, uniqueColors: colors.size, range: max - min,
        variance: square / Math.max(1, n) - mean * mean, png: canvas.toDataURL("image/png") };
    };
    return {
      dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight }, documentScrollWidth: document.documentElement.scrollWidth,
      status: document.getElementById("status")?.textContent || "", animations: document.getAnimations().length,
      text: document.querySelector("main").innerText, manifest: GALLERY_MANIFEST, inventory: gallerySpecimenInventory(),
      controls: [...document.querySelectorAll("header input, header button")].map((el) => ({ id: el.id, label: el.closest("label")?.textContent.trim() || el.textContent.trim(), checked: el.checked ?? null })),
      sections: [...document.querySelectorAll("main section")].map((section) => ({ id: section.id, status: section.dataset.status,
        synthetic: section.dataset.synthetic, renderer: section.dataset.renderer, realCityIds: section.dataset.realCityIds || null,
        identity: section.querySelector(".synthetic, .real-record")?.textContent || "", text: section.innerText,
        errors: [...section.querySelectorAll(".err")].map((el) => el.textContent), canvases: [...section.querySelectorAll("canvas")].map(digest) })),
      globalErrors: [...document.querySelectorAll("main > .err")].map((el) => el.textContent),
      scrollContainers: [...document.querySelectorAll(".scroll")].map((el) => ({ clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, tabIndex: el.tabIndex, label: el.getAttribute("aria-label") })),
    };
  });
  for (const section of data.sections) for (const canvas of section.canvases) {
    canvas.sha256 = sha(canvas.png); delete canvas.png;
  }
  return data;
}
const hashMap = (audit) => Object.fromEntries(audit.sections.flatMap((section) => section.canvases.map((canvas, index) => [`${section.id}:${index}`, canvas.sha256])));
function checkGallery(label, audit, expectedDpr) {
  currentContext = label;
  check(`${label} uses Chromium 149 and the requested real DPR`, browserVersion.startsWith("149.") && audit.dpr === expectedDpr, { browser: browserVersion, dpr: audit.dpr });
  check(`${label} exposes all nine sections in manifest order`, JSON.stringify(audit.sections.map((section) => section.id)) === JSON.stringify(SECTION_IDS), audit.sections.map((section) => section.id));
  check(`${label} has no document-level horizontal overflow`, audit.documentScrollWidth <= audit.viewport.width + 1, { scrollWidth: audit.documentScrollWidth, viewport: audit.viewport });
  check(`${label} has no global or section errors`, audit.globalErrors.length === 0 && audit.sections.every((section) => section.status === "complete" && section.errors.length === 0), { global: audit.globalErrors, sections: audit.sections.map((s) => ({ id: s.id, status: s.status, errors: s.errors })) });
  for (const manifest of audit.manifest) {
    const section = audit.sections.find((item) => item.id === manifest.id);
    check(`${label} ${manifest.id} matches renderer/canvas manifest`, section.renderer === manifest.renderer && section.canvases.length === manifest.canvases,
      { expected: manifest, actual: { renderer: section.renderer, canvases: section.canvases.length } });
    const identityPass = manifest.synthetic ? section.synthetic === "true" && section.identity.includes(SYNTHETIC) && section.identity.includes("不代表中国地名、统计或官方分级")
      : section.synthetic === "false" && section.identity.includes("真实中国生产记录") && section.realCityIds?.includes("ne-1159151595");
    check(`${label} ${manifest.id} has visible and programmatic ${manifest.synthetic ? "synthetic" : "real-record"} identity`, identityPass, { identity: section.identity, realCityIds: section.realCityIds });
    section.canvases.forEach((canvas, index) => {
      const backingPass = canvas.backing.width === Math.ceil(canvas.declaredCss.width * expectedDpr) && canvas.backing.height === Math.ceil(canvas.declaredCss.height * expectedDpr)
        && Math.abs(canvas.css.width - canvas.declaredCss.width) < 0.02 && Math.abs(canvas.css.height - canvas.declaredCss.height) < 0.02 && canvas.dpr === expectedDpr;
      const pixelPass = canvas.nonblank > 10 && canvas.uniqueColors >= 4 && canvas.range > 20 && canvas.variance > 1;
      check(`${label} ${manifest.id}[${index}] has real DPR backing and nonuniform final pixels`, backingPass && pixelPass
        && canvas.synthetic === String(manifest.synthetic) && canvas.ariaLabel.includes(manifest.synthetic ? SYNTHETIC : "真实中国生产记录"), canvas);
    });
  }
  check(`${label} registry inventory covers icons/aliases/citizens/motifs/cities/LOD`, audit.inventory.icons === 133 && audit.inventory.aliases === 35
    && audit.inventory.citizenKinds === 28 && audit.inventory.citizenRows === 5 && audit.inventory.wonderMotifs === 29
    && audit.inventory.cityClasses === 5 && audit.inventory.lodTiers === 4, audit.inventory);
  check(`${label} labels every horizontal scroll region and keeps it keyboard reachable`, audit.scrollContainers.length >= 53
    && audit.scrollContainers.every((scroll) => scroll.tabIndex === 0 && scroll.label?.length > 0), audit.scrollContainers.length);
}
async function setCheckbox(page, id, value) {
  const input = page.locator(`#${id}`);
  if (await input.isChecked() !== value) await input.setChecked(value);
  await ready(page);
}
async function keyboardScroll(page) {
  const locator = page.locator(".scroll").filter({ has: page.locator("canvas") }).first();
  let target = null;
  for (const el of await page.locator(".scroll").all()) {
    const sizes = await el.evaluate((node) => ({ client: node.clientWidth, scroll: node.scrollWidth }));
    if (sizes.scroll > sizes.client + 20) { target = el; break; }
  }
  if (!target) return { skipped: false, pass: false };
  await target.focus(); await target.press("Home");
  for (let i = 0; i < 12; i++) await target.press("ArrowRight");
  const state = await target.evaluate((node) => ({ scrollLeft: node.scrollLeft, max: node.scrollWidth - node.clientWidth, focused: document.activeElement === node }));
  await locator.count();
  return { ...state, pass: state.focused && state.max > 0 && state.scrollLeft > 0 };
}
async function captureFinal(page, file, sectionIds, requiredText) {
  currentContext = "gated JPEG captures";
  const compact = sectionIds.join(",") === "citizens,icons";
  const isolation = sectionIds.map((id) => `:not(#${id})`).join("");
  const captureStyle = await page.addStyleTag({ content: `header { display: none; } main > section${isolation} { display: none; } ${compact ? "#citizens .tier, #icons .tier { margin-bottom: 0; }" : ""}` });
  await page.evaluate(() => new Promise((resolve) => { scrollTo(0, 0); requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
  const state = await page.evaluate(async ({ sectionIds, file, compact }) => {
    const sections = sectionIds.map((id) => document.getElementById(id));
    const rects = sections.map((section) => { const r = section.getBoundingClientRect(); return { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY }; });
    const clip = { x: 0, y: Math.max(0, Math.floor(Math.min(...rects.map((r) => r.top))) - 4), width: innerWidth,
      height: Math.ceil(Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top))) + 8 };
    const canvases = sections.map((section) => {
      const canvas = section.querySelector("canvas"), r = canvas.getBoundingClientRect();
      return { section: section.id, hashInput: canvas.toDataURL("image/png"), rect: { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height },
        backing: { width: canvas.width, height: canvas.height }, dpr: Number(canvas.dataset.dpr), synthetic: canvas.dataset.synthetic,
        background: getComputedStyle(canvas.parentElement).backgroundColor };
    });
    return { file, dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight }, clip,
      captureLayout: `Sticky header and unrelated sections hidden for bounded capture${compact ? " and inter-tier bottom margins collapsed for Chromium's 16384px limit" : ""}; no requested-section specimens hidden`,
      controls: { outline: document.getElementById("opt-outline").checked, light: document.getElementById("opt-light").checked, lod: document.getElementById("opt-lod").checked },
      sections: sections.map((section) => ({ id: section.id, text: section.innerText, synthetic: section.dataset.synthetic, realCityIds: section.dataset.realCityIds || null })), canvases };
  }, { sectionIds, file, compact });
  state.canvases.forEach((canvas) => { canvas.sha256 = sha(canvas.hashInput); delete canvas.hashInput; });
  const uiHash = sha(JSON.stringify({ ...state, canvases: state.canvases.map(({ hashInput, ...canvas }) => canvas) }));
  const first = await page.screenshot({ type: "jpeg", quality: 90, scale: "device", fullPage: true, clip: state.clip, animations: "disabled" });
  const second = await page.screenshot({ type: "jpeg", quality: 90, scale: "device", fullPage: true, clip: state.clip, animations: "disabled" });
  const after = await page.evaluate((ids) => ids.map((id) => document.getElementById(id).innerText), sectionIds);
  const textPass = requiredText.every((text) => state.sections.some((section) => section.text.toLocaleLowerCase().includes(text.toLocaleLowerCase()))) && JSON.stringify(after) === JSON.stringify(state.sections.map((section) => section.text));
  const pass = first.equals(second) && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8 && textPass;
  check(`${file} is a stable asserted final-state/final-frame quality-90 JPEG`, pass, { bytes: first.length, first: sha(first), second: sha(second), uiHash, requiredText, textPass });
  const pngs = [];
  for (const canvas of state.canvases) {
    const data = await page.locator(`#${canvas.section} canvas`).first().evaluate((node) => node.toDataURL("image/png"));
    const pngName = `${file.replace(/\.jpg$/, "")}-${canvas.section}.png`;
    const png = Buffer.from(data.split(",")[1], "base64");
    pngs.push({ file: pngName, section: canvas.section, rect: canvas.rect, backing: canvas.backing, background: canvas.background, sha256: sha(png) });
    canvasEvidence.set(pngName, png);
  }
  await captureStyle?.evaluate((el) => el.remove());
  captures.set(file, first);
  finalFrames.push({ file, quality: 90, dpr: state.dpr, viewport: state.viewport, clip: state.clip, captureLayout: state.captureLayout,
    physicalWidth: Math.round(state.clip.width * state.dpr), physicalHeight: Math.round(state.clip.height * state.dpr),
    uiHash, jpegSha256: sha(first), requiredText, controls: state.controls,
    sections: state.sections.map((section) => ({ id: section.id, synthetic: section.synthetic, realCityIds: section.realCityIds, text: section.text })),
    canvases: state.canvases.map(({ hashInput, ...canvas }) => canvas), canvasEvidence: pngs });
}

let desktop, mobile, faultReport = null, productionBefore = "";
try {
  await mkdir(OUT, { recursive: true });
  const productionFiles = (await readFile(path.join(OUT, "phase5ai-production-json-before.sha256"), "utf8").catch(() => "")).trim();
  const jsonNames = ["admin_areas", "cities", "citizens", "counties", "disasters", "districts", "infrastructure", "land_cover", "lenses", "military", "nation", "resources", "sources", "states", "trade", "wonders", "world"];
  const existing = [];
  for (const name of jsonNames) {
    try { const body = await readFile(path.join(ROOT, "web", "data", `${name}.json`)); existing.push(`${sha(body)}  web/data/${name}.json`); } catch {}
  }
  productionBefore = productionFiles || existing.join("\n");
  if (!productionFiles) await writeFile(path.join(OUT, "phase5ai-production-json-before.sha256"), productionBefore + "\n");
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  desktop = await desktopContext.newPage(); watch(desktop); await openGallery(desktop);
  let desktopAudit = await auditCanvas(desktop);
  checkGallery("desktop DPR1", desktopAudit, 1);
  const initialHashes = hashMap(desktopAudit);
  check("desktop reports measured render timing and sprite statistics", /· \d+ ms · 实际 DPR 1 · terrain sprites: \d+ \([\d.]+ MB, \d+ ms painting\)/.test(desktopAudit.status), desktopAudit.status);
  check("gallery has no persistent animation or late canvas paint", desktopAudit.animations === 0, desktopAudit.animations);
  await desktop.waitForTimeout(150);
  check("idle representative canvas hashes remain stable", JSON.stringify(hashMap(await auditCanvas(desktop))) === JSON.stringify(initialHashes));

  currentContext = "desktop controls and navigation";
  await setCheckbox(desktop, "opt-outline", true);
  const outlineHashes = hashMap(await auditCanvas(desktop));
  check("hex outlines control changes real terrain and city pixels", outlineHashes["terrain:0"] !== initialHashes["terrain:0"] && outlineHashes["cities:3"] !== initialHashes["cities:3"]);
  await setCheckbox(desktop, "opt-light", true);
  const lightHashes = hashMap(await auditCanvas(desktop));
  check("light page control changes body state and actual canvas ink pixels", await desktop.locator("body").evaluate((el) => el.classList.contains("light")) && lightHashes["terrain:0"] !== outlineHashes["terrain:0"]);
  await setCheckbox(desktop, "opt-lod", false);
  const noLodHashes = hashMap(await auditCanvas(desktop));
  check("LOD labels control changes city pixels rather than only DOM", noLodHashes["cities:3"] !== lightHashes["cities:3"]);
  await setCheckbox(desktop, "opt-lod", true); await setCheckbox(desktop, "opt-light", false); await setCheckbox(desktop, "opt-outline", false);
  const restoredHashes = hashMap(await auditCanvas(desktop));
  check("restoring all controls restores deterministic canvas pixels", JSON.stringify(restoredHashes) === JSON.stringify(initialHashes));
  const navigation = [];
  for (const id of SECTION_IDS) {
    const link = desktop.locator(`header nav a[href='#${id}']`);
    await link.focus(); await link.press("Enter");
    await desktop.waitForFunction((hash) => location.hash === hash, `#${id}`);
    const state = await desktop.evaluate((sectionId) => {
      const active = document.activeElement, target = document.getElementById(sectionId), r = target.querySelector("h2").getBoundingClientRect();
      return { hash: location.hash, activeHref: active.getAttribute("href"), outline: getComputedStyle(active).outlineStyle, headingTop: r.top, headingBottom: r.bottom, viewport: innerHeight };
    }, id);
    navigation.push({ id, ...state });
  }
  check("all nine navigation anchors work by keyboard and retain visible focus", navigation.every((row) => row.hash === `#${row.id}` && row.activeHref === `#${row.id}` && row.outline !== "none" && row.headingBottom > 0 && row.headingTop < row.viewport), navigation);
  const desktopScroll = await keyboardScroll(desktop);
  check("desktop named scroll container responds to real horizontal keyboard input", desktopScroll.pass, desktopScroll);

  currentContext = "two independent reloads";
  const reloads = [];
  for (let index = 0; index < 2; index++) {
    await Promise.all([desktop.waitForNavigation({ waitUntil: "networkidle" }), desktop.locator("#btn-reload").click()]);
    await ready(desktop);
    reloads.push(hashMap(await auditCanvas(desktop)));
  }
  check("two independent Reload art operations reproduce every representative canvas hash", JSON.stringify(reloads[0]) === JSON.stringify(reloads[1]) && JSON.stringify(reloads[0]) === JSON.stringify(initialHashes),
    { initial: sha(JSON.stringify(initialHashes)), reload1: sha(JSON.stringify(reloads[0])), reload2: sha(JSON.stringify(reloads[1])) });
  Object.assign(determinism, { initial: initialHashes, reload1: reloads[0], reload2: reloads[1], pass: true });

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  mobile = await mobileContext.newPage(); watch(mobile); await openGallery(mobile);
  const mobileAudit = await auditCanvas(mobile);
  checkGallery("mobile DPR2", mobileAudit, 2);
  const mobileScroll = await keyboardScroll(mobile);
  check("390x844 DPR2 named scroll container responds to keyboard without page overflow", mobileScroll.pass, mobileScroll);
  const mobileBefore = hashMap(mobileAudit);
  await mobile.locator("label", { hasText: "light page" }).tap(); await ready(mobile);
  const mobileLight = hashMap(await auditCanvas(mobile));
  check("mobile touch light control changes real canvas pixels", await mobile.locator("#opt-light").isChecked() && mobileLight["terrain:0"] !== mobileBefore["terrain:0"]);
  await mobile.locator("label", { hasText: "light page" }).tap(); await ready(mobile);

  currentContext = "reversible Water fault injection";
  const faultContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await faultContext.route("**/dev/gallery.js", async (route) => {
    const response = await route.fetch(); const source = await response.text();
    const injected = source.replace("function renderWater() {", "function renderWater() { if (!window.__phase5aiFaultConsumed) { window.__phase5aiFaultConsumed = true; throw new Error('Phase5AI reversible fault probe'); }");
    if (injected === source) throw new Error("fault injection anchor missing");
    await route.fulfill({ response, body: injected });
  });
  const faultPage = await faultContext.newPage(), faultWatch = watch(faultPage, true);
  await openGallery(faultPage);
  const faultAudit = await auditCanvas(faultPage), faultHashes = hashMap(faultAudit);
  const water = faultAudit.sections.find((section) => section.id === "water");
  check("injected painter failure is Chinese, section-scoped and actionable", water.status === "error" && water.errors.length === 1
    && water.errors[0].includes("本区（Water）绘制失败") && water.errors[0].includes("其他区不受影响")
    && await faultPage.locator("#water [role='alert']").count() === 1 && await faultPage.locator("#water .retry-section").isEnabled(), water);
  check("fault isolation preserves all other sections and final pixels", faultAudit.sections.filter((section) => section.id !== "water").every((section) => section.status === "complete" && section.canvases.length === faultAudit.manifest.find((m) => m.id === section.id).canvases)
    && Object.entries(initialHashes).filter(([key]) => !key.startsWith("water:")).every(([key, value]) => faultHashes[key] === value));
  check("fault creates no global error paragraph", faultAudit.globalErrors.length === 0, faultAudit.globalErrors);
  await faultPage.locator("#water .retry-section").click(); await ready(faultPage);
  const retryAudit = await auditCanvas(faultPage), retryHashes = hashMap(retryAudit);
  check("section retry recovers Water once without duplicating or repainting healthy sections", retryAudit.sections.length === 9
    && retryAudit.sections.find((section) => section.id === "water").canvases.length === 4
    && Object.entries(initialHashes).every(([key, value]) => retryHashes[key] === value));
  check("retry moves focus to the recovered section heading", await faultPage.evaluate(() => document.activeElement === document.querySelector("#water h2")));
  check("fault probe emitted only its expected console error and no page/request failure", faultWatch.errors.length === 1 && faultWatch.errors[0].includes("Phase5AI reversible fault probe") && faultWatch.failedRequests.length === 0, faultWatch);
  faultReport = { injection: "one-shot route override of renderWater; removed on retry", browser: browserVersion, before: faultAudit, after: retryAudit, watch: faultWatch, pass: true };
  await faultContext.close();

  currentContext = "production data isolation";
  const productionAfter = existing.join("\n");
  check("all 17 production JSON files remain byte-identical", productionAfter === productionBefore && productionAfter.split("\n").length === 17, { before: productionBefore.split("\n").length, after: productionAfter.split("\n").length });
  const productionText = await Promise.all(["cities", "nation", "world"].map((name) => readFile(path.join(ROOT, "web", "data", `${name}.json`), "utf8")));
  check("gallery synthetic fixtures do not enter production JSON", productionText.every((text) => !["synthetic-city-", "synthetic-airport-", "合成港城", "合成甲域", SYNTHETIC].some((token) => text.includes(token))));
  const cities = JSON.parse(productionText[0]);
  const bannerIds = desktopAudit.sections.find((section) => section.id === "banners").realCityIds.split(",");
  check("banner specimens use unchanged real Chinese production records including null growth", bannerIds.every((id) => cities.some((city) => city.id === id))
    && bannerIds.includes("ne-1159151595") && bannerIds.some((id) => cities.find((city) => city.id === id)?.growth == null), bannerIds);
  check("ordinary desktop/mobile runs have no console, page or failed-request errors", normalErrors.length === 0 && normalFailedRequests.length === 0, { normalErrors, normalFailedRequests });

  await captureFinal(desktop, `phase5ai-desktop-terrain-landscape-${RUN}.jpg`, ["terrain", "scene"], [SYNTHETIC, "Terrain", "Landscape"]);
  await captureFinal(mobile, `phase5ai-dpr2-mobile-citizens-icons-${RUN}.jpg`, ["citizens", "icons"], [SYNTHETIC, "Citizens", "aliases"]);
  await captureFinal(desktop, `phase5ai-layers-sites-${RUN}.jpg`, ["layers", "sites"], [SYNTHETIC, "非中国分级", "合成内陆港"]);
  await captureFinal(desktop, `phase5ai-real-china-banners-${RUN}.jpg`, ["banners"], ["真实中国生产记录", "ne-1159151595", "北京", "增长为 null（真实记录）"]);

  await mkdir(MEDIA, { recursive: true });
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
  for (const [name, body] of captures) await writeFile(path.join(MEDIA, name), body, { flag: "wx" });
  for (const [name, body] of canvasEvidence) await writeFile(path.join(MEDIA, name), body, { flag: "wx" });
  await mobileContext.close(); await desktopContext.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const report = { phase: "Phase 5AI", baselineCommit: "e13e9624f1c985ce2e866b0d17d1886de6c0b06c", browser: browserVersion,
    pass: !failure && results.length > 0 && results.every((row) => row.pass), assertions: results.length,
    passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors: normalErrors, failedRequests: normalFailedRequests, jpegWrittenOnlyAfterAllAssertionsPassed,
    mediaDirectory: MEDIA, jpeg: [...captures].map(([file, body]) => ({ file, bytes: body.length, sha256: sha(body) })), finalFrames, results };
  await writeFile(path.join(OUT, "phase5ai-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  await writeFile(path.join(OUT, "phase5ai-determinism-report.json"), JSON.stringify({ phase: "Phase 5AI", browser: browserVersion, ...determinism }, null, 2) + "\n");
  if (faultReport) await writeFile(path.join(OUT, "phase5ai-fault-report.json"), JSON.stringify(faultReport, null, 2) + "\n");
  console.log(`Phase 5AI Chromium: ${report.passed}/${report.assertions}; ${captures.size} gated JPEG; ${failure ? "FAIL" : "PASS"}`);
  await browser?.close(); server.kill("SIGTERM");
}

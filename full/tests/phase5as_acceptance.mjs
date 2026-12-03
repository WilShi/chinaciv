import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out", "progress", "phase5as"));
const IDS = { nanjing: "ne-1159151385", shenzhen: "ne-1159151215", dongguan: "ne-1159151333" };
const jpegNames = ["phase5as-desktop-nanjing-official.jpg", "phase5as-mobile-dongguan-null.jpg"];
const citiesText = await readFile(path.join(ROOT, "web/data/cities.json"), "utf8");
const resourcesText = await readFile(path.join(ROOT, "web/data/resources.json"), "utf8");
const cities = JSON.parse(citiesText), byId = new Map(cities.map((city) => [city.id, city]));
const results = [], observations = {}, finalFrames = [], captures = new Map(), consoleErrors = [], failedRequests = [], pixelEvidence = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
let browser = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const port = await new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const value = socket.address().port; socket.close(() => resolve(value));
  });
});
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText, url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(100);
}
async function ready(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function reload(page) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
const compareUrl = (id, set = "size", at = "") => `${base}/#city=${id}&view=city&section=compare&compare=${set}${at ? `&at=${at}` : ""}`;
async function snapshot(page) {
  return page.evaluate(() => {
    const app = window.__app, dock = document.querySelector(".cv-dock"), section = dock?.querySelector('[data-sec="compare"]');
    const host = section?.querySelector("[data-compare]");
    const rows = [...(host?.querySelectorAll('[role="row"]:not(.cv-cmp-h)') || [])].map((row) => {
      const peer = row.querySelector("[data-peer]");
      return {
        id: row.dataset.currentCity || peer?.dataset.peer || null, current: row.getAttribute("aria-current") === "true",
        name: row.querySelector(".cv-cmp-n")?.textContent || null, text: row.innerText,
        values: Object.fromEntries([...row.querySelectorAll("[data-compare-field]")].map((cell) => [cell.dataset.compareField, cell.dataset.value === "" ? null : Number(cell.dataset.value)])),
        nullBars: [...row.querySelectorAll("[data-compare-bar]")].filter((bar) => bar.dataset.null === "true").length,
      };
    });
    return {
      width: innerWidth, height: innerHeight, mode: app.mode, city: app.cityView.city?.id || null,
      active: dock?.querySelector(".cv-tabs .on")?.dataset.tab || null, hash: location.hash,
      set: host?.dataset.compareSet || null,
      pressed: Object.fromEntries([...section?.querySelectorAll("button[data-compare-set]") || []].map((button) => [button.dataset.compareSet, button.getAttribute("aria-pressed")])),
      headers: [...host?.querySelectorAll('[role="columnheader"]') || []].map((header) => header.textContent.replace(/\s+/g, " ").trim()),
      rows, text: section?.innerText || "", scrollWidth: document.documentElement.scrollWidth,
      resources: dock?.querySelectorAll("[data-resource-id]").length || 0,
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale }, showResources: app.state.showResources,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  });
}
const brief = (state) => ({ ...state, map: undefined, mapSha256: sha(state.map) });
function expected(city, set) {
  return [city, ...city.peers.map((id) => byId.get(id))].map((item, index) => ({
    id: item.id, current: index === 0,
    values: set === "size" ? {
      population: item.population ?? null, population_min: item.population_min ?? null, population_rank: item.ranks?.population ?? null,
    } : {
      gdp_million_cny: item.official_city?.gdp_million_cny ?? null,
      doctors: item.official_city?.doctors ?? null,
      higher_education_students: item.official_city?.higher_education_students ?? null,
    },
  }));
}
function rowsMatch(state, city, set) {
  const wanted = expected(city, set);
  return state.city === city.id && state.active === "compare" && state.set === set && state.rows.length === wanted.length
    && state.rows.every((row, index) => row.id === wanted[index].id && row.current === wanted[index].current
      && JSON.stringify(row.values) === JSON.stringify(wanted[index].values))
    && new Set(state.rows.map((row) => row.id)).size === state.rows.length && state.rows.slice(1).every((row) => row.id !== city.id);
}
async function layoutEvidence(page) {
  return page.evaluate(() => {
    const section = document.querySelector('[data-sec="compare"]'), rows = [...section.querySelectorAll('[role="row"]')];
    const rect = (element) => {
      const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    };
    const cells = rows.map((row) => [...row.children].map((cell) => ({
      ...rect(cell), scrollWidth: cell.scrollWidth, clientWidth: cell.clientWidth,
      nameOverflow: cell.querySelector(".cv-cmp-n")?.scrollWidth > cell.querySelector(".cv-cmp-n")?.clientWidth + 1,
    })));
    const separated = cells.every((row) => row.every((cell, index) => index === 0 || cell.left >= row[index - 1].right - 1));
    const contained = cells.flat().every((cell) => cell.left >= -1 && cell.right <= innerWidth + 1 && !cell.nameOverflow);
    const buttons = [...section.querySelectorAll("button[data-compare-set]")].map((button) => rect(button));
    return { width: innerWidth, height: innerHeight, separated, contained, scrollWidth: document.documentElement.scrollWidth,
      section: rect(section), buttons, cells };
  });
}
async function stableFrame(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 4; i++) {
    current = await snapshot(page);
    const comparable = JSON.stringify(brief(current));
    stable = comparable === previous ? stable + 1 : 0; previous = comparable;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error("final Compare/map frame did not stabilize");
  return current;
}
async function captureFinal(page, name, scenario) {
  const before = await stableFrame(page);
  const body = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await snapshot(page);
  if (sha(before.map) !== sha(after.map) || JSON.stringify(brief(before)) !== JSON.stringify(brief(after))
    || body.length <= 10000 || body[0] !== 0xff || body[1] !== 0xd8 || body.at(-2) !== 0xff || body.at(-1) !== 0xd9) {
    throw new Error(`invalid final JPEG or changing frame: ${name}`);
  }
  const { map, ...state } = after;
  const frame = { file: name, scenario, quality: 90, bytes: body.length, jpegSha256: sha(body), width: after.width, height: after.height,
    frameHash: sha(map), uiHash: sha(JSON.stringify(state)), mapDataLength: map.length, state };
  captures.set(name, body); finalFrames.push(frame);
}

try {
  await mkdir(OUT, { recursive: true });
  await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  check("installed real Chromium is used", browser.version().startsWith("149."), browser.version());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(); watch(page, "desktop-samples");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  const servedCities = await page.request.get(`${base}/data/cities.json`), servedResources = await page.request.get(`${base}/data/resources.json`);
  check("production cities and resources are served byte-identically", servedCities.ok() && servedResources.ok()
    && await servedCities.text() === citiesText && await servedResources.text() === resourcesText,
    { cities: sha(citiesText), resources: sha(resourcesText) });

  for (const [key, id] of Object.entries(IDS)) {
    const city = byId.get(id); observations[key] = {};
    await ready(page, compareUrl(id, "size", "4094,2633,2"));
    let state = await snapshot(page); observations[key].size = brief(state);
    check(`${city.name} size has the current-city row, exact NE pop_max/pop_min/rank and original peer order`, rowsMatch(state, city, "size")
      && state.headers.length === 4 && state.headers[1].includes("NE pop_max") && state.headers[1].includes("人")
      && state.headers[2].includes("NE pop_min") && state.headers[3].includes("NE 人口 rank")
      && state.pressed.size === "true" && state.pressed.official === "false" && !state.text.includes("百万 CNY"), brief(state));
    await ready(page, compareUrl(id, "official"));
    state = await snapshot(page); observations[key].official = brief(state);
    check(`${city.name} official has exact NBS 2024 GDP/doctors/students with explicit units and no NE per-capita mixing`, rowsMatch(state, city, "official")
      && state.headers.length === 4 && state.headers[1].includes("2024") && state.headers[1].includes("百万 CNY")
      && state.headers[2].includes("执业（助理）医师") && state.headers[2].includes("人")
      && state.headers[3].includes("普通、职业本专科在校生") && state.headers[3].includes("名学生")
      && state.text.includes("official_city") && state.text.includes("绝不与 NE pop_max/pop_min 组成人均值"), brief(state));
    if (key === "dongguan") check("Dongguan and Hechi official nulls have three explicit null texts and null bars, never zero", state.rows[0].id === id
      && Object.values(state.rows[0].values).every((value) => value === null) && state.rows[0].nullBars === 3
      && (state.rows[0].text.match(/null \/ 不可用/g) || []).length === 3
      && Object.values(state.rows[4].values).every((value) => value === null) && state.rows[4].nullBars === 3
      && !state.rows[0].text.includes(">0<"), state.rows);
    if (key === "nanjing") check("the pre-existing seven sections and six Nanjing Resources rows remain live", state.resources === 6
      && await page.locator(".cv-tabs [data-tab]").count() === 7
      && await page.locator('[data-resource-id="wri-WRI1070758"]').getAttribute("data-resource-value") === "2060", state.resources);
  }

  await ready(page, compareUrl(IDS.nanjing));
  await page.locator('button[data-compare-set="official"]').focus(); await page.keyboard.press("Enter"); await settle(page);
  let state = await snapshot(page);
  check("Enter activates Official, repaints exact rows and preserves visible keyboard focus", state.set === "official"
    && await page.evaluate(() => document.activeElement?.dataset.compareSet === "official")
    && await page.locator('button[data-compare-set="official"]').evaluate((button) => button.matches(":focus-visible") && button.getAttribute("aria-pressed") === "true"), brief(state));
  const sizeMap = sha(state.map);
  await page.locator('button[data-compare-set="size"]').focus(); await page.keyboard.press("Space"); await settle(page);
  state = await snapshot(page);
  check("Space activates Size without changing real map pixels or stealing focus", state.set === "size" && rowsMatch(state, byId.get(IDS.nanjing), "size")
    && sha(state.map) === sizeMap && await page.evaluate(() => document.activeElement?.dataset.compareSet === "size"), brief(state));
  await context.close();

  const historyContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const history = await historyContext.newPage(); watch(history, "history");
  await ready(history, compareUrl(IDS.nanjing, "size", "4094,2633,2"));
  const sizeHash = await history.evaluate(() => location.hash);
  await history.locator('button[data-compare-set="official"]').click(); await settle(history);
  const officialHash = await history.evaluate(() => location.hash);
  const peerId = byId.get(IDS.nanjing).peers[0], peerMapBefore = sha((await snapshot(history)).map);
  await history.locator(`[data-peer="${peerId}"]`).click();
  await history.waitForFunction((id) => window.__app.cityView.city?.id === id, peerId); await settle(history);
  state = await snapshot(history); observations.peerOfficial = brief(state);
  check("dynamic peer action preserves section=compare and Official while switching exact city values and map pixels", rowsMatch(state, byId.get(peerId), "official")
    && state.hash.includes("section=compare") && state.hash.includes("compare=official") && sha(state.map) !== peerMapBefore, brief(state));
  pixelEvidence.peer = { before: peerMapBefore, after: sha(state.map) };
  const peerHash = state.hash;
  await history.goBack(); await history.waitForFunction((id) => window.__app.cityView.city?.id === id && location.hash.includes("compare=official"), IDS.nanjing); await settle(history);
  state = await snapshot(history);
  check("Back returns to the original Nanjing city and Official set", rowsMatch(state, byId.get(IDS.nanjing), "official") && state.hash === officialHash, { expected: officialHash, actual: state.hash });
  await history.goBack(); await history.waitForFunction(() => location.hash.includes("compare=size")); await settle(history);
  state = await snapshot(history);
  check("a second Back restores Size with the same section and city", rowsMatch(state, byId.get(IDS.nanjing), "size") && state.hash === sizeHash, { expected: sizeHash, actual: state.hash });
  await history.goForward(); await history.waitForFunction(() => location.hash.includes("compare=official")); await settle(history);
  check("Forward restores Official", rowsMatch(await snapshot(history), byId.get(IDS.nanjing), "official"));
  await history.goForward(); await history.waitForFunction((id) => window.__app.cityView.city?.id === id, peerId); await settle(history);
  state = await snapshot(history);
  check("a second Forward restores the peer and Official", rowsMatch(state, byId.get(peerId), "official") && state.hash === peerHash, { expected: peerHash, actual: state.hash });
  const beforeReload = brief(state);
  await reload(history); state = await snapshot(history);
  check("Reload preserves exact city/section/set/hash and URL camera", rowsMatch(state, byId.get(peerId), "official") && state.hash === beforeReload.hash
    && JSON.stringify(state.camera) === JSON.stringify(beforeReload.camera), { before: beforeReload, after: brief(state) });
  await historyContext.close();

  const invalidContext = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: "reduce" });
  const invalid = await invalidContext.newPage(); watch(invalid, "invalid-fixtures");
  await invalid.addInitScript(() => localStorage.setItem("cityview.compareSet", "housing"));
  await ready(invalid, compareUrl(IDS.nanjing, "housing"));
  state = await snapshot(invalid);
  check("illegal storage and hash values fall back to Size and normalize the URL", state.set === "size" && rowsMatch(state, byId.get(IDS.nanjing), "size")
    && state.hash.includes("compare=size") && !state.hash.includes("housing")
    && await invalid.evaluate(() => localStorage.getItem("cityview.compareSet") === "size"), state.hash);
  await invalid.evaluate(() => localStorage.setItem("cityview.compareSet", "not-a-set"));
  await ready(invalid, `${base}/#city=${IDS.nanjing}&view=city&section=compare`);
  state = await snapshot(invalid);
  check("a missing hash cannot activate an illegal stored set", state.set === "size" && state.hash.includes("compare=size")
    && rowsMatch(state, byId.get(IDS.nanjing), "size"), state.hash);
  await invalidContext.close();

  const restoreContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const restore = await restoreContext.newPage(); watch(restore, "camera-resources");
  await ready(restore, base);
  await restore.evaluate(() => window.__app.setShowResources(false)); await settle(restore);
  const entry = await snapshot(restore), entryMap = sha(entry.map);
  await restore.evaluate((id) => window.__app.cityView.open(window.__app.cityById.get(id), { section: "compare" }), IDS.nanjing); await settle(restore);
  state = await snapshot(restore);
  check("Compare entry keeps the real city map and existing resource-on behavior", state.resources === 6 && state.showResources && sha(state.map) !== entryMap, brief(state));
  pixelEvidence.entry = { before: entryMap, after: sha(state.map) };
  await restore.evaluate(() => window.__app.cityView.close()); await settle(restore);
  state = await snapshot(restore);
  check("City View close restores camera/resources and the real pre-entry map pixels", state.mode === null && !state.showResources
    && Math.abs(state.camera.x - entry.camera.x) <= 0.02 * Math.max(1, Math.abs(entry.camera.x))
    && Math.abs(state.camera.y - entry.camera.y) <= 0.02 * Math.max(1, Math.abs(entry.camera.y))
    && Math.abs(state.camera.scale - entry.camera.scale) <= 0.02 * Math.max(1, Math.abs(entry.camera.scale))
    && sha(state.map) === entryMap, { before: brief(entry), after: brief(state) });
  pixelEvidence.restore = { before: entryMap, restored: sha(state.map) };
  await restoreContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile");
  await ready(mobile, compareUrl(IDS.dongguan, "official"));
  let layout = await layoutEvidence(mobile); state = await snapshot(mobile);
  check("390x844 Official has reachable 40px touch controls, wrapped names and no horizontal/cell overflow", layout.width === 390 && layout.height === 844
    && layout.separated && layout.contained && layout.scrollWidth <= 390 && layout.buttons.every((button) => button.bottom - button.top >= 40)
    && state.rows.length === 6 && state.scrollWidth <= 390, layout);
  await mobile.locator('button[data-compare-set="size"]').tap(); await settle(mobile);
  layout = await layoutEvidence(mobile); state = await snapshot(mobile);
  check("real touch switches to Size with exact Dongguan values and no layout overlap", rowsMatch(state, byId.get(IDS.dongguan), "size")
    && state.hash.includes("compare=size") && layout.separated && layout.contained && layout.scrollWidth <= 390, layout);
  await mobile.locator('button[data-compare-set="official"]').tap(); await settle(mobile);
  const mobilePeer = byId.get(IDS.dongguan).peers[0];
  await mobile.locator(`[data-peer="${mobilePeer}"]`).tap(); await mobile.waitForFunction((id) => window.__app.cityView.city?.id === id, mobilePeer); await settle(mobile);
  state = await snapshot(mobile);
  check("real touch peer activation preserves Official on mobile", rowsMatch(state, byId.get(mobilePeer), "official") && state.scrollWidth <= 390, brief(state));
  await mobile.goBack(); await mobile.waitForFunction((id) => window.__app.cityView.city?.id === id, IDS.dongguan); await settle(mobile);
  check("mobile Back restores Dongguan and its three null official cells", rowsMatch(await snapshot(mobile), byId.get(IDS.dongguan), "official"));
  await mobileContext.close();

  const finalDesktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalDesktop = await finalDesktopContext.newPage(); watch(finalDesktop, "final-desktop");
  await ready(finalDesktop, compareUrl(IDS.nanjing, "official", "4094,2633,2"));
  state = await stableFrame(finalDesktop);
  check("final desktop evidence is asserted Nanjing Official with six rows and real map pixels", rowsMatch(state, byId.get(IDS.nanjing), "official")
    && state.map.length > 10000 && state.scrollWidth <= 1440, brief(state));
  const finalMobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const finalMobile = await finalMobileContext.newPage(); watch(finalMobile, "final-mobile");
  await ready(finalMobile, compareUrl(IDS.dongguan, "official"));
  const finalMobileState = await stableFrame(finalMobile);
  check("final mobile evidence is asserted Dongguan Official with null bars and real map pixels", rowsMatch(finalMobileState, byId.get(IDS.dongguan), "official")
    && finalMobileState.rows[0].nullBars === 3 && finalMobileState.map.length > 10000 && finalMobileState.scrollWidth <= 390, brief(finalMobileState));
  check("all normal and fixture contexts have zero console errors and failed requests", consoleErrors.length === 0 && failedRequests.length === 0,
    { consoleErrors, failedRequests });

  await captureFinal(finalDesktop, jpegNames[0], "desktopNanjingOfficial");
  await captureFinal(finalMobile, jpegNames[1], "mobileDongguanOfficialNull");
  if (captures.size !== 2 || new Set(finalFrames.map((frame) => frame.frameHash)).size !== 2
    || new Set(finalFrames.map((frame) => frame.uiHash)).size !== 2) throw new Error("exactly two distinct final frames are required");
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
  await finalDesktopContext.close(); await finalMobileContext.close();
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AS", mode: "after", baseline: "d41b9ca0dc0546d40f37f02540b4b7840d554ce6", processId: process.pid,
    browser: browser?.version() || null, productionSha256: { cities: sha(citiesText), resources: sha(resourcesText) }, stableIds: IDS,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, observations, pixelEvidence, finalFrames, jpeg,
    productionJsonOverridden: false, fixtures: "pure helper 0/null/invalid-ID tests plus invalid localStorage/hash only; production responses and files unchanged",
    jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "phase5as-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AS Chromium: ${report.passed}/${report.assertions} assertions; ${jpeg.length} JPEG written; browser ${report.browser}`);
  await browser?.close(); server.kill("SIGTERM");
}

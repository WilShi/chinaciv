import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ar");
const MEDIA = path.join(OUT, "media");
const jpegNames = ["phase5ar-desktop-explorer.jpg", "phase5ar-mobile-explorer.jpg"];
const results = [], captures = new Map(), finalFrames = [], pages = new Set();
const consoleErrors = [], failedRequests = [], pixelEvidence = {}, levelEvidence = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)?.slice(0, 5000)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer(); socket.on("error", reject); socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port; socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

await mkdir(MEDIA, { recursive: true });
await Promise.all(jpegNames.map((name) => unlink(path.join(MEDIA, name)).catch(() => {})));
function watch(page, label) {
  pages.add(page);
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page) {
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"), null, { timeout: 60000 });
  await page.waitForSelector("[data-explorer]", { timeout: 60000 });
  await settle(page);
}
async function openExplorer(page, url = `${base}/#advisor=explorer`) {
  await page.goto(url, { waitUntil: "networkidle" });
  await ready(page);
}
async function reloadExplorer(page) {
  await page.reload({ waitUntil: "networkidle" });
  await ready(page);
}
async function selectLevel(page, id) {
  await page.locator("[data-explorer-level]").selectOption(id);
  await page.waitForFunction((level) => document.querySelector("[data-explorer-level]").value === level, id);
}
async function applyFilter(page, field, op, value) {
  await page.locator("[data-explorer-filter-field]").selectOption(field);
  await page.locator("[data-explorer-op]").selectOption(op);
  await page.locator("[data-explorer-filter-value]").fill(value);
  await page.locator("[data-explorer-apply-filter]").click();
}
async function clearFilter(page) { await page.locator("[data-explorer-clear-filter]").click(); }
async function setColumn(page, key, on) {
  const details = page.locator("[data-explorer-columns]");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
  const input = page.locator(`[data-explorer-column="${key}"]`);
  if (on) await input.check(); else await input.uncheck();
}
async function closeColumns(page) {
  const details = page.locator("[data-explorer-columns]");
  if (await details.evaluate((node) => node.open)) await details.locator("summary").click();
}
async function mapFrame(page) { return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png"))); }
async function headers(page) { return page.locator("[data-explorer-header]").evaluateAll((nodes) => nodes.map((node) => node.dataset.explorerHeader)); }
async function count(page) {
  const text = await page.locator("[data-explorer-count]").textContent();
  return { text, matched: Number(text.split("/")[0].replaceAll(",", "").trim()), total: Number(text.split("/")[1].replaceAll(",", "").replace("条", "").trim()) };
}
async function rows(page) {
  return page.locator("[data-explorer-table] tbody tr[data-explorer-row]").evaluateAll((nodes) => nodes.map((node) => ({
    id: node.dataset.explorerRow,
    values: Object.fromEntries([...node.querySelectorAll("td[data-field]")].map((cell) => [cell.dataset.field, { raw: cell.dataset.value, text: cell.textContent }])),
  })));
}
async function frameState(page, kind) {
  return page.evaluate((captureKind) => {
    const app = window.__app;
    return {
      kind: captureKind, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      hash: location.hash, level: document.querySelector("[data-explorer-level]").value,
      query: document.querySelector("[data-explorer-query]").value,
      columns: [...document.querySelectorAll("[data-explorer-header]")].map((node) => node.dataset.explorerHeader),
      page: document.querySelector("[data-explorer-page-label]").textContent,
      selectedAdmin: app.adminAreas.selected?.adcode || null,
      canvasAdmin: document.getElementById("map").dataset.adminSelection || null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, kind);
}
async function captureFinal(page, name, kind) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, kind));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted UI and real renderer frame`, stable >= 4);
  const before = await frameState(page, kind);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, kind);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  check(`${name} is the asserted final frame at JPEG quality 90`, first.equals(second) && first.length > 5000
    && first[0] === 0xff && first[1] === 0xd8 && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && after.selectedAdmin === after.canvasAdmin, {
    first: sha(first), second: sha(second), bytes: first.length, frameHash, uiHash, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height,
    frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const browserVersion = browser.version();
  check("unmodified Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const probe = await browser.newPage();
  let serverReady = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await probe.request.get(base)).ok()) { serverReady = true; break; } } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();
  check("real local HTTP server is ready", serverReady, base);

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "desktop"); await openExplorer(page);
  check("production identities and inventory remain intact", await page.evaluate(() => {
    const app = window.__app;
    return app.data.states.length === 34 && app.data.cities.length === 80 && app.data.admin_areas.areas.length === 3152
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.states.some((state) => state.fips === "710000");
  }));
  for (const [id, expected, domRows] of [["states", 34, 34], ["cities", 80, 80], ["prefectures", 333, 100], ["counties", 2819, 100]]) {
    await selectLevel(page, id);
    const actual = await count(page), rendered = await rows(page);
    levelEvidence[id] = { count: actual, domRows: rendered.length, fields: await page.locator("[data-explorer-filter-field] option").count() };
    check(`${id} exposes its exact real record count with bounded DOM`, actual.matched === expected && actual.total === expected && rendered.length === domRows, levelEvidence[id]);
  }
  for (const [id, expected] of [["power", 852], ["deposits", 1053], ["airports", 585], ["earthquakes", 851]]) {
    await selectLevel(page, id);
    const actual = await count(page);
    check(`actually loaded optional ${id} records remain available`, actual.total === expected && (await rows(page)).length === 100, actual);
  }

  await selectLevel(page, "states");
  await page.locator("[data-explorer-query]").fill("香港");
  let currentRows = await rows(page);
  check("real null GDP is visible and never formatted as zero", currentRows.some((row) => row.id === "810000" && row.values.gdp.raw === "" && row.values.gdp.text.includes("暂无数据")), currentRows);
  await page.locator("[data-explorer-query]").fill("");

  await selectLevel(page, "cities");
  await setColumn(page, "scalerank", true); await closeColumns(page);
  await page.locator("[data-explorer-query]").fill(" ＳＨＡＮＧＨＡＩ， ");
  currentRows = await rows(page);
  check("NFKC Chinese/English search finds Shanghai and a real zero stays zero", currentRows.length === 1 && currentRows[0].id === "ne-1159151605"
    && currentRows[0].values.scalerank.raw === "0" && currentRows[0].values.scalerank.text === "0", currentRows);
  await page.locator("[data-explorer-query]").fill("");
  const beforeInvalid = (await count(page)).matched;
  await applyFilter(page, "population", ">", "abc");
  check("illegal numeric input has a visible error and is not silently ignored", (await page.locator("[data-explorer-filter-error]").textContent()).length > 0
    && await page.locator("[data-explorer-filter-value]").getAttribute("aria-invalid") === "true" && (await count(page)).matched === beforeInvalid);
  await applyFilter(page, "population", ">", "");
  check("empty filter input has its own visible error", (await page.locator("[data-explorer-filter-error]").textContent()).includes("不能为空"));
  await applyFilter(page, "population", ">=", "10000000");
  const expectedLargeCities = await page.evaluate(() => window.__app.data.cities.filter((city) => Number.isFinite(city.population) && city.population >= 10000000).length);
  check("numeric >= filter applies to real finite values", (await count(page)).matched === expectedLargeCities, { expected: expectedLargeCities, actual: await count(page) });
  check("active numeric filter uses natural missing-data copy without changing its exact predicate", (await page.locator("[data-explorer-active-filter]").textContent()) === `当前过滤：Natural Earth 人口估计 >= 10000000；暂无数据不参与该字段比较。`);
  await clearFilter(page);

  await selectLevel(page, "states");
  await applyFilter(page, "name_en", "contains", "ＪＩＡＮＧ");
  const expectedJiangStates = await page.evaluate(() => window.__app.data.states.filter((state) => state.name_en.toLowerCase().includes("jiang")).length);
  check("text contains filter uses normalized English text", (await count(page)).matched === expectedJiangStates && expectedJiangStates === 5, await rows(page));
  await clearFilter(page);
  await setColumn(page, "gdp", false); await setColumn(page, "year_end_population", true); await setColumn(page, "age60", true); await closeColumns(page);
  const expectedColumns = ["name", "name_en", "adcode", "population", "nbs_gdp", "year_end_population", "age60"];
  check("columns add/remove in deterministic production-schema order", JSON.stringify(await headers(page)) === JSON.stringify(expectedColumns), await headers(page));
  await page.locator("[data-explorer-sort]").selectOption("age60");
  await page.locator("[data-explorer-direction]").selectOption("desc");
  let sorted = await rows(page);
  check("descending numeric sort is null-last", sorted.at(-1).values.age60.raw === "" && sorted.filter((row) => row.values.age60.raw !== "").every((row, index, list) => index === 0 || Number(list[index - 1].values.age60.raw) >= Number(row.values.age60.raw)), sorted.map((row) => row.values.age60.raw));
  await page.locator("[data-explorer-direction]").selectOption("asc");
  sorted = await rows(page);
  check("ascending numeric sort is also null-last", sorted.at(-1).values.age60.raw === "" && sorted.filter((row) => row.values.age60.raw !== "").every((row, index, list) => index === 0 || Number(list[index - 1].values.age60.raw) <= Number(row.values.age60.raw)), sorted.map((row) => row.values.age60.raw));
  const header = page.locator('[data-explorer-header="age60"]');
  await header.focus(); await header.press("Enter");
  check("keyboard activation toggles a semantic aria-sort header", await page.locator('[data-explorer-header="age60"]').evaluate((node) => node.parentElement.getAttribute("aria-sort")) === "descending"
    && (await page.locator("[data-explorer-direction]").inputValue()) === "desc");
  await page.locator("[data-explorer-sort]").selectOption("population");
  await page.locator("[data-explorer-direction]").selectOption("desc");
  await applyFilter(page, "population", ">=", "10000000");
  await page.locator("[data-explorer-query]").fill("广东");
  const persistedBefore = await page.evaluate(() => JSON.parse(localStorage.getItem("chinaciv.explorer.v1")));
  await reloadExplorer(page);
  const restored = await page.evaluate(() => ({
    level: document.querySelector("[data-explorer-level]").value, query: document.querySelector("[data-explorer-query]").value,
    field: document.querySelector("[data-explorer-filter-field]").value, op: document.querySelector("[data-explorer-op]").value,
    value: document.querySelector("[data-explorer-filter-value]").value, sort: document.querySelector("[data-explorer-sort]").value,
    direction: document.querySelector("[data-explorer-direction]").value, storage: document.querySelector("[data-explorer-storage]").textContent,
  }));
  check("Reload restores legal level/columns/filter/sort/query from versioned storage", restored.level === "states" && restored.query === "广东"
    && restored.field === "population" && restored.op === ">=" && restored.value === "10000000" && restored.sort === "population" && restored.direction === "desc"
    && restored.storage.includes("已恢复") && JSON.stringify(await headers(page)) === JSON.stringify(expectedColumns)
    && (await rows(page)).some((row) => row.id === "440000"), { restored, persisted: persistedBefore });

  await page.evaluate(() => {
    const key = "chinaciv.explorer.v1", payload = JSON.parse(localStorage.getItem(key));
    payload.state.query = '<img data-phase5ar-injected src=x onerror="window.__phase5arInjected=true">';
    localStorage.setItem(key, JSON.stringify(payload));
  });
  await reloadExplorer(page);
  check("stored markup remains inert search text", await page.locator("[data-explorer-query]").inputValue() === '<img data-phase5ar-injected src=x onerror="window.__phase5arInjected=true">'
    && await page.locator("[data-phase5ar-injected]").count() === 0 && !await page.evaluate(() => window.__phase5arInjected));
  await page.evaluate(() => localStorage.setItem("chinaciv.explorer.v1", "{broken"));
  await reloadExplorer(page);
  check("corrupt JSON is cleared with visible recovery and safe defaults", (await page.locator("[data-explorer-storage]").textContent()).includes("已清除")
    && await page.evaluate(() => localStorage.getItem("chinaciv.explorer.v1") !== "{broken") && (await headers(page)).includes("gdp")
    && (await count(page)).matched === 34);

  await selectLevel(page, "counties");
  const firstCountyPage = await rows(page);
  await page.locator("[data-explorer-next]").focus(); await page.locator("[data-explorer-next]").press("Enter");
  const secondCountyPage = await rows(page);
  check("county pagination is keyboard operable and never mounts over 100 rows", firstCountyPage.length === 100 && secondCountyPage.length === 100
    && firstCountyPage[0].id !== secondCountyPage[0].id && (await page.locator("[data-explorer-page-label]").textContent()).includes("2 / 29"), {
    first: firstCountyPage[0].id, second: secondCountyPage[0].id, label: await page.locator("[data-explorer-page-label]").textContent(),
  });
  await page.locator("[data-explorer-previous]").click();
  await page.locator("[data-explorer-query]").fill("110101");
  currentRows = await rows(page);
  check("county adcode search returns the exact real null-statistics record", currentRows.length === 1 && currentRows[0].id === "110101"
    && currentRows[0].values.population.raw === "" && currentRows[0].values.gdp.raw === "", currentRows);

  await selectLevel(page, "prefectures");
  await page.locator("[data-explorer-query]").fill("南京市");
  const beforeAdminMap = await mapFrame(page), beforeCamera = await page.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }));
  const adminButton = page.locator('[data-explorer-select="320100"]');
  await adminButton.focus(); await adminButton.press("Enter");
  await page.waitForFunction(() => window.__app.adminAreas.selected?.adcode === "320100"); await settle(page);
  const afterAdminMap = await mapFrame(page), afterCamera = await page.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale }));
  pixelEvidence.desktopAdmin = { before: beforeAdminMap, after: afterAdminMap, beforeCamera, afterCamera,
    renderer: await page.evaluate(() => ({ selected: window.__app.adminAreas.selected?.adcode, canvas: document.getElementById("map").dataset.adminSelection })) };
  check("keyboard row selection frames real Nanjing geometry and changes map pixels", beforeAdminMap !== afterAdminMap
    && pixelEvidence.desktopAdmin.renderer.selected === "320100" && pixelEvidence.desktopAdmin.renderer.canvas === "320100"
    && JSON.stringify(beforeCamera) !== JSON.stringify(afterCamera), pixelEvidence.desktopAdmin);
  check("Explorer uses existing advisor hash only, without a parallel URL state", await page.evaluate(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    return params.get("advisor") === "explorer" && ![...params.keys()].some((key) => key.startsWith("explorer"));
  }), await page.evaluate(() => location.hash));
  await captureFinal(page, jpegNames[0], "desktop-explorer-nanjing");
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobilePage = await mobile.newPage(); watch(mobilePage, "mobile"); await openExplorer(mobilePage);
  check("390x844 Explorer has no document horizontal overflow", await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await mobilePage.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })));
  await selectLevel(mobilePage, "counties");
  await mobilePage.locator("[data-explorer-next]").tap();
  check("390px touch pagination reaches county page two", (await mobilePage.locator("[data-explorer-page-label]").textContent()).includes("2 / 29") && (await rows(mobilePage)).length === 100);
  await mobilePage.locator("[data-explorer-previous]").tap();
  await mobilePage.locator("[data-explorer-query]").tap(); await mobilePage.locator("[data-explorer-query]").fill("110101");
  await setColumn(mobilePage, "population", false); await closeColumns(mobilePage);
  check("touch column removal is applied and horizontally contained by the table scroller", !(await headers(mobilePage)).includes("population")
    && await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const beforeTouchMap = await mapFrame(mobilePage);
  await mobilePage.locator('[data-explorer-select="110101"]').tap();
  await mobilePage.waitForFunction(() => window.__app.adminAreas.selected?.adcode === "110101"); await settle(mobilePage);
  const afterTouchMap = await mapFrame(mobilePage);
  pixelEvidence.mobileAdmin = { before: beforeTouchMap, after: afterTouchMap,
    renderer: await mobilePage.evaluate(() => ({ selected: window.__app.adminAreas.selected?.adcode, canvas: document.getElementById("map").dataset.adminSelection })) };
  check("touch row selection frames real county geometry and changes canvas pixels", beforeTouchMap !== afterTouchMap
    && pixelEvidence.mobileAdmin.renderer.selected === "110101" && pixelEvidence.mobileAdmin.renderer.canvas === "110101", pixelEvidence.mobileAdmin);
  await reloadExplorer(mobilePage);
  check("mobile Reload restores county level, query and touch-selected columns", (await mobilePage.locator("[data-explorer-level]").inputValue()) === "counties"
    && (await mobilePage.locator("[data-explorer-query]").inputValue()) === "110101" && !(await headers(mobilePage)).includes("population")
    && (await rows(mobilePage)).length === 1);
  await mobilePage.locator('[data-explorer-select="110101"]').tap();
  await mobilePage.waitForFunction(() => window.__app.adminAreas.selected?.adcode === "110101"); await settle(mobilePage);
  check("final 390x844 frame retains no page overflow", await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await captureFinal(mobilePage, jpegNames[1], "mobile-explorer-county");

  check("desktop and touch scenarios have zero unexpected console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all production HTTP requests succeed", failedRequests.length === 0, failedRequests);
  check("exactly two distinct gated final frames are ready", captures.size === 2 && new Set(finalFrames.map((frame) => frame.uiHash)).size === 2
    && new Set(finalFrames.map((frame) => frame.frameHash)).size === 2, finalFrames.map((frame) => ({ file: frame.file, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const name of jpegNames) await writeFile(path.join(MEDIA, name), captures.get(name));
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const jpeg = [];
  if (jpegWrittenOnlyAfterAllAssertionsPassed) for (const name of jpegNames) {
    const body = captures.get(name); jpeg.push({ file: name, bytes: body.length, sha256: sha(body), quality: 90 });
  }
  const report = {
    phase: "Phase 5AR", browser: browser?.version() || null, base, mediaDirectory: MEDIA,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, levelEvidence, consoleErrors, failedRequests, pixelEvidence, finalFrames, jpeg, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await writeFile(path.join(OUT, "phase5ar-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  await browser?.close(); server.kill();
  if (failure) process.exitCode = 1;
}

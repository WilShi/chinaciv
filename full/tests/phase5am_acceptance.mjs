import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5am");
const jpegNames = [
  "phase5am-desktop-valued-catalogue.jpg", "phase5am-desktop-null-taiwan.jpg",
  "phase5am-mobile-390-catalogue.jpg", "phase5am-desktop-jiangsu-detail.jpg",
];
const productionText = await readFile(path.join(ROOT, "web/data/states.json"), "utf8");
const production = JSON.parse(productionText);
const productionSha256 = createHash("sha256").update(productionText).digest("hex");
const results = [], captures = new Map(), finalFrames = [];
const consoleErrors = [], failedRequests = [], historyResults = [];
let browser, browserVersion = null, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) throw new Error(`${name}: ${JSON.stringify(evidence)}`);
};
const freePort = () => new Promise((resolve, reject) => {
  const socket = createServer();
  socket.on("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const port = socket.address().port;
    socket.close(() => resolve(port));
  });
});
const port = await freePort();
const server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
await mkdir(OUT, { recursive: true });
const adcode = (page) => page.evaluate(() => {
  const index = window.__app.state.selectedState;
  return index == null ? null : window.__app.data.states[index]?.adcode;
});
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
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
async function openPage(context, label, url) {
  const page = await context.newPage();
  watch(page, label);
  await ready(page, url);
  return page;
}
async function scrollRow(page, id, block = "center") {
  await page.locator(`[data-state-row="${id}"]`).evaluate((row, position) => row.scrollIntoView({ block: position, inline: "nearest" }), block);
  await page.waitForTimeout(100);
}
async function stateSnapshot(page) {
  return page.evaluate(() => ({
    url: location.href, hash: location.hash, history: history.length,
    open: window.__app.pedia.isOpen, page: window.__app.pedia.page,
    selectedState: window.__app.state.selectedState,
    selectedAdcode: window.__app.state.selectedState == null ? null : window.__app.data.states[window.__app.state.selectedState]?.adcode,
    selectedCity: window.__app.state.selectedCity?.id || null,
    selectedCityAdcode: window.__app.state.selectedCity?.official_city?.adcode || null,
    focusInside: document.querySelector("#pedia .modal-card").contains(document.activeElement),
    panelHidden: document.getElementById("city-panel").hidden,
    panelText: document.getElementById("city-panel").innerText,
    gdp: document.querySelector("#city-panel [data-gdp]")?.getAttribute("data-gdp") ?? null,
    nbs: document.querySelector("#city-panel [data-nbs-gdp]")?.getAttribute("data-nbs-gdp") ?? null,
    population: document.querySelector("#city-panel [data-population]")?.getAttribute("data-population") ?? null,
    lens: window.__app.state.lens?.id || null,
    band: window.__app.state.band,
    layers: window.__app.ui.mapToggles().map(({ id, on }) => ({ id, on })),
    map: document.getElementById("map").toDataURL("image/png"),
  }));
}
async function frameState(page, scenario, requiredText) {
  return page.evaluate(({ scenario, requiredText }) => {
    const app = window.__app, body = document.getElementById("pedia-body"), bodyRect = body.getBoundingClientRect();
    const intersects = (rect) => rect.bottom > Math.max(0, bodyRect.top) && rect.top < Math.min(innerHeight, bodyRect.bottom) && rect.right > 0 && rect.left < innerWidth;
    const visibleRows = [...body.querySelectorAll("[data-state-row], [data-catalog-summary]")].filter((row) => intersects(row.getBoundingClientRect())).map((row) => ({
      id: row.dataset.stateRow || "summary", text: row.innerText,
    }));
    const visibleCopy = [...body.querySelectorAll("h2, p, caption, thead")].filter((element) => intersects(element.getBoundingClientRect())).map((element) => element.innerText);
    const panel = document.getElementById("city-panel");
    const visibleText = app.pedia.isOpen ? [...visibleCopy, ...visibleRows.map((row) => row.text)].join("\n") : panel.innerText;
    const index = app.state.selectedState;
    return {
      scenario, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      url: location.pathname + location.search + location.hash, hash: location.hash, history: history.length,
      open: app.pedia.isOpen, page: app.pedia.page, selectedAdcode: index == null ? null : app.data.states[index]?.adcode,
      bodyScrollTop: body.scrollTop, visibleRows, visibleText, requiredTextPresent: requiredText.every((text) => visibleText.includes(text)),
      panelHidden: panel.hidden, panelText: panel.innerText,
      documentScrollWidth: document.documentElement.scrollWidth,
      tableScrollWidth: body.querySelector(".state-catalog-table")?.scrollWidth || null,
      tableClientWidth: body.querySelector(".state-catalog-table")?.clientWidth || null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, { scenario, requiredText });
}
async function captureFinal(page, name, scenario, requiredText) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} input{caret-color:transparent!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, scenario, requiredText));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final UI and map frame`, stable >= 4);
  const before = await frameState(page, scenario, requiredText);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, scenario, requiredText);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const firstHash = sha(first), secondHash = sha(second);
  const consistent = first.equals(second) && firstHash === secondHash && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && after.requiredTextPresent && afterMap.length > 10000 && first.length > 10000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is a double-captured quality-90 final-state/final-frame JPEG`, consistent,
    { bytes: first.length, firstHash, secondHash, frameHash, uiHash, requiredText, state: afterUI });
  captures.set(name, first);
  finalFrames.push({
    file: name, scenario, requiredText, quality: 90, bytes: first.length, jpegSha256: firstHash,
    width: after.width, height: after.height, physicalWidth: Math.round(after.width * after.dpr), physicalHeight: Math.round(after.height * after.dpr),
    frameHash, uiHash, mapDataLength: afterMap.length, state: afterUI,
  });
}
async function touchSwipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1], id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from[0] + (to[0] - from[0]) * i / 6, y: from[1] + (to[1] - from[1]) * i / 6, id: 1 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(250);
}
function expectedSummary() {
  const covered = production.filter((state) => state.mainland);
  return Object.fromEntries(["gdp", "nbs_yearbook_2024", "population"].map((field) => [field, covered.reduce((sum, state) => sum + state[field], 0)]));
}
async function verifyPanel(page, state) {
  const current = await stateSnapshot(page);
  const valuesMatch = current.gdp === (state.gdp == null ? "" : String(state.gdp))
    && current.nbs === (state.nbs_yearbook_2024 == null ? "" : String(state.nbs_yearbook_2024))
    && current.population === (state.population == null ? "" : String(state.population));
  return current.selectedAdcode === state.adcode && !current.open && !current.panelHidden && valuesMatch
    && current.panelText.includes(state.name) && current.panelText.includes(state.name_en)
    && (state.mainland || ((current.panelText.match(/– \/ 未覆盖/g) || []).length === 2
      && (current.panelText.match(/暂无数据/g) || []).length >= 5 && current.panelText.includes("不代表 0")))
    && (state.adcode !== "710000" || current.panelText.includes("台湾省资料暂缺"));
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  check("installed real Chromium 149 is used", browserVersion.startsWith("149."), browserVersion);
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  const servedStates = await probe.request.get(`${base}/data/states.json`);
  check("real local HTTP serves the byte-identical unmodified production states.json", servedStates.ok() && await servedStates.text() === productionText,
    { status: servedStates.status(), productionSha256 });
  await probe.close();

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const catalogue = await openPage(desktop, "desktop-catalogue", `${base}/#page=states`);
  check("protected identities and geometry remain intact", await catalogue.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((feature) => feature.id === "100000_JD");
  }));
  const rows = await catalogue.locator("[data-state-row]").evaluateAll((elements) => elements.map((row) => ({
    adcode: row.dataset.stateRow,
    link: row.querySelector("[data-state-link]")?.getAttribute("href"),
    name: row.querySelector(".state-name")?.textContent,
    nameEn: row.querySelector(".state-name-en")?.textContent,
    values: Object.fromEntries([...row.querySelectorAll("td[data-field]")].map((cell) => [cell.dataset.field, cell.dataset.null === "true" ? null : Number(cell.dataset.value)])),
    nulls: [...row.querySelectorAll("td[data-null='true']")].map((cell) => cell.dataset.field),
  })));
  check("desktop catalogue lists exactly 34 unique production rows once in original order", rows.length === 34
    && new Set(rows.map((row) => row.adcode)).size === 34
    && rows.every((row, index) => row.adcode === production[index].adcode && row.name === production[index].name && row.nameEn === production[index].name_en
      && row.link === `#state=${row.adcode}` && ["gdp", "nbs_yearbook_2024", "population"].every((field) => row.values[field] === production[index][field])),
  { count: rows.length, rows });
  check("100000_JD is not a catalogue row or province operation", await catalogue.locator('[data-state-row="100000_JD"], [data-state-link="100000_JD"]').count() === 0);
  const summary = await catalogue.locator("[data-catalog-summary]").evaluate((row) => ({
    text: row.innerText,
    values: Object.fromEntries([...row.querySelectorAll("td[data-field]")].map((cell) => [cell.dataset.field, Number(cell.dataset.value)])),
  }));
  check("summary independently matches all and only 31 covered mainland records", summary.text.includes("31 个有值大陆省级单元")
    && summary.text.includes("不含港澳台暂缺项") && Object.entries(expectedSummary()).every(([field, value]) => summary.values[field] === value), summary);
  const nullAudit = await catalogue.locator('[data-state-row="710000"], [data-state-row="810000"], [data-state-row="820000"]').evaluateAll((elements) => elements.map((row) => ({
    adcode: row.dataset.stateRow, text: row.innerText, nullCount: row.querySelectorAll("td[data-null='true']").length,
    zeroCount: row.querySelectorAll("td[data-value='0']").length,
  })));
  check("Taiwan, Hong Kong and Macau each show three explicit unavailable cells and no zero", nullAudit.length === 3
    && nullAudit.every((row) => row.nullCount === 3 && row.zeroCount === 0 && (row.text.match(/暂无数据/g) || []).length === 3), nullAudit);
  const tableText = await catalogue.locator(".state-catalog-table").innerText();
  check("caption, accessible headers, independent GDP definitions and population units/vintages are explicit", tableText.includes("34 个省级命名区域")
    && tableText.includes("百万 CNY · 2024(r)") && tableText.includes("修订汇编序列")
    && tableText.includes("百万 CNY · 2024") && tableText.includes("独立官方指标")
    && tableText.includes("人数 · 2020 普查") && (await catalogue.locator(".state-catalog").innerText()).includes("暂不计算跨年份人均 GDP"));
  check("table and every desktop row stay within their containers without cell overlap", await catalogue.evaluate(() => {
    const table = document.querySelector(".state-catalog-table");
    return table.scrollWidth <= table.clientWidth && [...table.querySelectorAll("[data-state-row]")].every((row) => {
      const cells = [...row.children].map((cell) => cell.getBoundingClientRect());
      return cells.every((rect, index) => index === 0 || rect.left >= cells[index - 1].right - 1);
    });
  }));
  await catalogue.locator('[data-state-link="110000"]').focus();
  check("province links have a visible keyboard focus indicator", await catalogue.locator('[data-state-link="110000"]').evaluate((link) => {
    const style = getComputedStyle(link);
    return document.activeElement === link && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }));
  const beforeSource = await stateSnapshot(catalogue);
  await catalogue.locator("[data-pedia-sources]").click();
  await settle(catalogue);
  check("source/method entry opens the existing Sources page with one history entry", await catalogue.evaluate(() => window.__app.pedia.page === "sources")
    && await catalogue.evaluate((count) => history.length === count + 1, beforeSource.history));
  await catalogue.goBack();
  await catalogue.waitForFunction((hash) => location.hash === hash, beforeSource.hash);
  await settle(catalogue);
  check("Back from Sources restores the original catalogue URL without a selection change", (await stateSnapshot(catalogue)).page === "states"
    && (await stateSnapshot(catalogue)).hash === beforeSource.hash);

  await scrollRow(catalogue, "320000");
  await captureFinal(catalogue, jpegNames[0], "valuedCatalogue", ["江苏省", "Jiangsu", "13,669,690", "13,700,800", "84,748,016"]);
  await catalogue.locator("#pedia-body").evaluate((body) => { body.scrollTop = body.scrollHeight; });
  await catalogue.waitForTimeout(100);
  await captureFinal(catalogue, jpegNames[1], "nullCatalogue", ["台湾省", "Taiwan", "香港特别行政区", "Hong Kong", "澳门特别行政区", "Macau", "暂无数据", "台湾省资料暂缺", "31 个有值大陆省级单元合计"]);
  await catalogue.close();

  const deep = await desktop.newPage();
  watch(deep, "direct-reload-province-deep-links");
  for (const id of ["320000", "710000", "440000"]) {
    const state = production.find((row) => row.adcode === id);
    await ready(deep, `${base}/#state=${id}&page=states`);
    const direct = await stateSnapshot(deep);
    check(`${id} direct load restores catalogue, core selection, panel values and focus`, direct.open && direct.page === "states" && direct.focusInside
      && direct.selectedAdcode === id && !direct.panelHidden
      && direct.gdp === (state.gdp == null ? "" : String(state.gdp))
      && direct.nbs === (state.nbs_yearbook_2024 == null ? "" : String(state.nbs_yearbook_2024))
      && direct.population === (state.population == null ? "" : String(state.population)), direct);
    const mapHash = sha(direct.map);
    await reload(deep);
    const reloaded = await stateSnapshot(deep);
    check(`${id} Reload preserves exact URL, history, selection and a rendered map`, reloaded.hash === direct.hash && reloaded.history === direct.history
      && reloaded.selectedAdcode === id && reloaded.page === "states" && reloaded.focusInside && direct.map.length > 10000 && reloaded.map.length > 10000,
    { direct: { ...direct, map: mapHash }, reloaded: { ...reloaded, map: sha(reloaded.map) } });
  }
  await deep.close();

  const historyPage = await openPage(desktop, "mouse-keyboard-back-forward", `${base}/#state=710000&page=states`);
  const original = await stateSnapshot(historyPage);
  await historyPage.locator('[data-state-link="440000"]').click();
  await historyPage.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.data.states[window.__app.state.selectedState]?.adcode === "440000");
  await settle(historyPage);
  const mouseTarget = await stateSnapshot(historyPage);
  check("mouse activation closes Almanac and opens real Guangdong panel through core state route", mouseTarget.history === original.history + 1
    && await verifyPanel(historyPage, production.find((row) => row.adcode === "440000"))
    && new URLSearchParams(mouseTarget.hash.slice(1)).get("state") === "440000"
    && !new URLSearchParams(mouseTarget.hash.slice(1)).has("page"), { original: { ...original, map: sha(original.map) }, mouseTarget: { ...mouseTarget, map: sha(mouseTarget.map) } });
  await historyPage.goBack();
  await historyPage.waitForFunction((expected) => location.hash === expected, original.hash);
  await settle(historyPage);
  const back = await stateSnapshot(historyPage);
  const backPass = back.hash === original.hash && back.history === mouseTarget.history && back.open && back.page === "states" && back.selectedAdcode === "710000" && back.focusInside;
  historyResults.push({ direction: "Back", expected: original.hash, actual: back.hash, pass: backPass });
  check("Back exactly restores Taiwan, original Almanac URL and focus", backPass, { ...back, map: sha(back.map) });
  await historyPage.goForward();
  await historyPage.waitForFunction((expected) => location.hash === expected, mouseTarget.hash);
  await settle(historyPage);
  const forward = await stateSnapshot(historyPage);
  const forwardPass = forward.hash === mouseTarget.hash && forward.history === mouseTarget.history && !forward.open && forward.selectedAdcode === "440000";
  historyResults.push({ direction: "Forward", expected: mouseTarget.hash, actual: forward.hash, pass: forwardPass });
  check("Forward exactly restores Guangdong detail and selection", forwardPass && await verifyPanel(historyPage, production.find((row) => row.adcode === "440000")), { ...forward, map: sha(forward.map) });

  const keyboardPage = await openPage(desktop, "keyboard-jiangsu-detail", `${base}/#state=710000&page=states`);
  const keyboardBefore = await stateSnapshot(keyboardPage);
  await scrollRow(keyboardPage, "320000");
  await keyboardPage.locator('[data-state-link="320000"]').focus();
  await keyboardPage.keyboard.press("Enter");
  await keyboardPage.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.data.states[window.__app.state.selectedState]?.adcode === "320000");
  await settle(keyboardPage);
  check("keyboard Enter opens Jiangsu detail with exact production values and one history entry", await verifyPanel(keyboardPage, production.find((row) => row.adcode === "320000"))
    && (await stateSnapshot(keyboardPage)).history === keyboardBefore.history + 1, await stateSnapshot(keyboardPage));
  await captureFinal(keyboardPage, jpegNames[3], "jiangsuDetail", ["江苏省", "Jiangsu", "省级 GDP", "NBS 年鉴 GDP", "84,748,016 人"]);
  await keyboardPage.goBack();
  await keyboardPage.waitForFunction((expected) => location.hash === expected, keyboardBefore.hash);
  await settle(keyboardPage);
  await scrollRow(keyboardPage, "710000");
  await keyboardPage.locator('[data-state-link="710000"]').focus();
  await keyboardPage.keyboard.press("Enter");
  await keyboardPage.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.data.states[window.__app.state.selectedState]?.adcode === "710000");
  await settle(keyboardPage);
  check("keyboard activation of Taiwan preserves null copy, 710000 selection and real map geometry", await verifyPanel(keyboardPage, production.find((row) => row.adcode === "710000"))
    && await keyboardPage.evaluate(() => window.__app.data.world.states[window.__app.state.selectedState]?.fips === "710000"), await stateSnapshot(keyboardPage));
  await keyboardPage.close();
  await historyPage.close();

  const preserved = await openPage(desktop, "complex-hash-preservation", `${base}/#lens=gdp&city=ne-1159151385&view=city&section=economy&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&band=0.2,0.8&filter=wind%401000&page=states`);
  const complexBefore = await preserved.evaluate(() => ({ hash: location.hash, history: history.length, city: window.__app.state.selectedCity?.id, adcode: window.__app.state.selectedCity?.official_city?.adcode }));
  await preserved.locator('#pedia-nav [data-slug="yields"]').click();
  await settle(preserved);
  await preserved.locator('#pedia-nav [data-slug="states"]').click();
  await settle(preserved);
  const complexAfter = await preserved.evaluate(() => ({ hash: location.hash, history: history.length, city: window.__app.state.selectedCity?.id, adcode: window.__app.state.selectedCity?.official_city?.adcode }));
  const complexParams = new URLSearchParams(complexAfter.hash.slice(1));
  check("Almanac rendering preserves Nanjing, lens, city, camera and every extension hash key", complexAfter.city === "ne-1159151385" && complexAfter.adcode === "320100"
    && ["lens", "city", "state", "at", "advisor", "layers", "view", "section", "band", "filter"].every((key) => complexParams.get(key) === new URLSearchParams(complexBefore.hash.slice(1)).get(key))
    && complexAfter.history === complexBefore.history + 2, { complexBefore, complexAfter });
  await preserved.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await openPage(mobile, "mobile-390-touch-catalogue", `${base}/#page=states`);
  const mobileInitial = await touch.evaluate(() => ({
    width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
    rows: document.querySelectorAll("[data-state-row]").length,
    bodyClientHeight: document.getElementById("pedia-body").clientHeight,
    bodyScrollHeight: document.getElementById("pedia-body").scrollHeight,
    tableScrollWidth: document.querySelector(".state-catalog-table").scrollWidth,
    tableClientWidth: document.querySelector(".state-catalog-table").clientWidth,
  }));
  check("390x844 touch catalogue has 34 rows, real vertical scrolling and no horizontal overflow", mobileInitial.width === 390 && mobileInitial.height === 844
    && mobileInitial.rows === 34 && mobileInitial.scrollWidth <= 390 && mobileInitial.bodyScrollHeight > mobileInitial.bodyClientHeight
    && mobileInitial.tableScrollWidth <= mobileInitial.tableClientWidth, mobileInitial);
  await captureFinal(touch, jpegNames[2], "mobileCatalogue", ["这里列出 34 个省级区域", "北京市", "Beijing", "4,967,020", "4,984,310", "21,893,095", "省级 GDP"]);
  const bodyBox = await touch.locator("#pedia-body").boundingBox();
  await touchSwipe(touch, [200, Math.min(740, bodyBox.y + bodyBox.height - 40)], [200, Math.max(260, bodyBox.y + 100)]);
  check("real touch swipe scrolls the mobile catalogue", await touch.locator("#pedia-body").evaluate((body) => body.scrollTop > 0));
  const reachability = [];
  for (const state of production) {
    await scrollRow(touch, state.adcode);
    reachability.push(await touch.locator(`[data-state-link="${state.adcode}"]`).evaluate((link) => {
      const rect = link.getBoundingClientRect(), body = document.getElementById("pedia-body").getBoundingClientRect();
      return { id: link.dataset.stateLink, visible: rect.top >= body.top - 1 && rect.bottom <= Math.min(innerHeight, body.bottom) + 1,
        minTouchHeight: rect.height >= 44, noOverflow: link.scrollWidth <= link.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth };
    }));
  }
  check("all 34 mobile province actions are reachable, touch-sized and free of horizontal overflow", reachability.every((row) => row.visible && row.minTouchHeight && row.noOverflow), reachability);
  await scrollRow(touch, "320000");
  await touch.locator('[data-state-link="320000"]').tap();
  await touch.waitForFunction(() => !window.__app.pedia.isOpen && window.__app.data.states[window.__app.state.selectedState]?.adcode === "320000");
  await settle(touch);
  check("mobile tap opens real Jiangsu detail without document overflow", await verifyPanel(touch, production.find((row) => row.adcode === "320000"))
    && await touch.evaluate(() => document.documentElement.scrollWidth <= 390), await stateSnapshot(touch));
  await touch.close();

  check("Back and Forward each passed exactly once with no duplicate history entry", historyResults.length === 2 && historyResults.every((row) => row.pass), historyResults);
  check("all desktop/mobile scenarios have zero console/page errors", consoleErrors.length === 0, consoleErrors);
  check("all required local production requests succeed", failedRequests.length === 0, failedRequests);
  check("exactly four distinct asserted UI final frames are gated for JPEG output", captures.size === 4
    && new Set(finalFrames.map((frame) => frame.uiHash)).size === 4
    && new Set(finalFrames.map((frame) => frame.scenario)).size === 4
    && finalFrames.every((frame) => frame.quality === 90 && frame.state.requiredTextPresent && frame.frameHash.length === 64),
  finalFrames.map((frame) => ({ file: frame.file, scenario: frame.scenario, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  const jpeg = jpegWrittenOnlyAfterAllAssertionsPassed ? jpegNames.map((file) => ({ file, bytes: captures.get(file).length, sha256: sha(captures.get(file)), quality: 90 })) : [];
  const report = {
    phase: "Phase 5AM", mode: "after", baseline: "19c1028ee41b629d39d5d104b5b588d221fed3e5",
    beforeReport: path.join(OUT, "phase5am-before-report.json"),
    processId: process.pid, browser: browserVersion, base, productionSha256,
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
    pass: !failure && results.length > 0 && results.every((row) => row.pass) && jpegWrittenOnlyAfterAllAssertionsPassed,
    failure, results, consoleErrors, failedRequests, historyResults, finalFrames, jpeg,
    productionJsonOverridden: false, jpegWrittenOnlyAfterAllAssertionsPassed,
  };
  await writeFile(path.join(OUT, "phase5am-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AM report: ${report.passed}/${report.assertions} assertions; JPEG gate ${jpegWrittenOnlyAfterAllAssertionsPassed}`);
  await browser?.close();
  server.kill("SIGTERM");
  if (failure) process.exitCode = 1;
}

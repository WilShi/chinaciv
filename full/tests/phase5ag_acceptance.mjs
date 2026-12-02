import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5ag");
const NANJING = "ne-1159151385", NINGBO = "ne-1159149925";
const jpegNames = [
  "phase5ag-desktop-keyboard-energy.jpg", "phase5ag-mobile-city-landcover.jpg",
  "phase5ag-landscape-energy.jpg", "phase5ag-reduced-motion-selection.jpg",
];
const results = [], captures = new Map(), finalFrames = [], errors = [], failedRequests = [], unhandledRejections = [];
const axEvidence = {}, pixelEvidence = {};
const sha = (value) => createHash("sha256").update(value).digest("hex");
const check = (name, ok, evidence = null) => {
  results.push({ name, pass: Boolean(ok), evidence });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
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
let browser, failure = null, jpegWrittenOnlyAfterAllAssertionsPassed = false;

await mkdir(OUT, { recursive: true });
await Promise.all(jpegNames.map((name) => unlink(path.join(OUT, name)).catch(() => {})));
function watch(page, label) {
  page.on("pageerror", (error) => errors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") errors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
}
async function instrument(context) {
  await context.addInitScript(() => {
    window.__phase5agRejections = [];
    addEventListener("unhandledrejection", (event) => window.__phase5agRejections.push(String(event.reason)));
  });
}
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving, null, { timeout: 20000 });
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function mapFrame(page) {
  return sha(await page.evaluate(() => document.getElementById("map").toDataURL("image/png")));
}
async function stableMap(page) {
  let previous = null, stable = 0, current = null;
  for (let i = 0; i < 40 && stable < 3; i++) {
    current = await mapFrame(page);
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 3) await page.waitForTimeout(80);
  }
  check("main canvas reaches a stable nonempty final frame", stable >= 3 && current?.length === 64, current);
  return current;
}
async function camera(page) {
  return page.evaluate(() => ({ x: window.__app.cam.x, y: window.__app.cam.y, scale: window.__app.cam.scale, moving: window.__app.cam.moving }));
}
async function searchNanjing(page, touch = false) {
  if (!touch) await page.locator("#map").focus();
  else await page.locator("#search-input").tap();
  if (!touch) await page.keyboard.press("/");
  await page.locator("#search-input").fill("南京");
  await page.waitForFunction(() => window.__app.search.adminState !== "loading");
  await page.locator("#search-input").press("Enter");
  await page.waitForFunction((id) => window.__app.state.selectedCity?.id === id && !!document.querySelector(".cv-open"), NANJING);
  await settle(page);
}
async function openEnergyFromKeyboard(page) {
  await page.locator("#btn-advisors").focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".adv-root");
  await page.waitForFunction(() => document.activeElement === document.querySelector(".adv-council-btn") || document.activeElement?.matches(".adv-tabs [role=tab]"));
  if (await page.evaluate(() => document.activeElement === document.querySelector(".adv-council-btn"))) await page.keyboard.press("Tab");
  if (!(await page.evaluate(() => document.activeElement?.dataset.adv === "energy"))) await page.locator('.adv-tabs [data-adv="energy"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector('input[aria-label="Minimum power-site capacity in MW"]', { timeout: 20000 });
  await settle(page);
}
async function axTree(page, label) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Accessibility.enable");
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  await cdp.detach();
  const simplified = nodes.filter((node) => !node.ignored).map((node) => ({
    role: node.role?.value || "", name: node.name?.value || "",
    properties: Object.fromEntries((node.properties || []).filter((p) => ["selected", "pressed", "focusable", "focused", "checked", "valuemin", "valuemax", "valuetext", "expanded"].includes(p.name)).map((p) => [p.name, p.value?.value])),
  }));
  axEvidence[label] = simplified;
  return simplified;
}
async function rect(page, selector) {
  return page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  });
}
async function layoutEvidence(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".app-dock.adv-dock:not([hidden]), .app-dock.cv-dock:not([hidden])");
    const r = dock?.getBoundingClientRect();
    return {
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      quickHidden: document.getElementById("city-panel").hidden,
      visibleArea: window.__app.visibleArea(), selectedCity: window.__app.state.selectedCity?.id || null,
      dock: r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, clientHeight: dock.clientHeight, scrollHeight: dock.scrollHeight } : null,
    };
  });
}
async function frameState(page, kind) {
  return page.evaluate((captureKind) => {
    const app = window.__app, active = document.activeElement;
    const dock = document.querySelector(".app-dock.adv-dock:not([hidden]), .app-dock.cv-dock:not([hidden])");
    const rect = dock?.getBoundingClientRect(), landcover = document.querySelector("[data-city-landcover]");
    return {
      kind: captureKind, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      hash: location.hash, mode: app.mode, advisor: app.advisors.current, city: app.state.selectedCity?.id || null,
      section: document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab || null,
      quickHidden: document.getElementById("city-panel").hidden,
      filter: app.state.resourceFilter ? { types: [...(app.state.resourceFilter.types || [])].sort(), min: app.state.resourceFilter.minValue || 0 } : null,
      active: { tag: active?.tagName, className: active?.className || "", role: active?.getAttribute("role"), name: active?.getAttribute("aria-label") || active?.textContent?.trim().slice(0, 100), pressed: active?.getAttribute("aria-pressed") },
      camera: { x: app.cam.x, y: app.cam.y, scale: app.cam.scale, moving: app.cam.moving },
      visibleArea: app.visibleArea(),
      landcover: landcover ? { id: landcover.dataset.cityLandcover, cell: landcover.dataset.cell, valid: landcover.dataset.validSamples } : null,
      dock: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
      map: document.getElementById("map").toDataURL("image/png"),
    };
  }, kind);
}
async function captureFinal(page, name, kind) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important} #search-input{caret-color:transparent!important}" });
  await page.waitForFunction(() => document.getElementById("toast").hidden);
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await frameState(page, kind));
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  check(`${name} reaches a stable asserted final frame`, stable >= 4);
  const before = await frameState(page, kind);
  const first = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await frameState(page, kind);
  const second = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const { map: beforeMap, ...beforeUI } = before, { map: afterMap, ...afterUI } = after;
  const frameHash = sha(afterMap), uiHash = sha(JSON.stringify(afterUI));
  const consistent = first.equals(second) && JSON.stringify(beforeUI) === JSON.stringify(afterUI)
    && sha(beforeMap) === frameHash && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8;
  check(`${name} is the asserted UI/map frame at JPEG quality 90`, consistent, {
    frameHash, uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, state: afterUI,
  });
  captures.set(name, first);
  finalFrames.push({ file: name, kind, quality: 90, width: after.width, height: after.height, frameHash, uiHash, jpegSha256: sha(first), state: afterUI });
}

try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const probe = await browser.newPage();
  for (let i = 0; i < 60; i++) {
    try { if ((await probe.request.get(base)).ok()) break; } catch {}
    await probe.waitForTimeout(100);
  }
  await probe.close();

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await instrument(desktopContext);
  const page = await desktopContext.newPage(); watch(page, "desktop"); await ready(page);
  check("pinned Chromium is the required real browser", browser.version().startsWith("149."), browser.version());
  check("protected production identities and world inventory remain intact", await page.evaluate(() => {
    const app = window.__app;
    return app.data.world.states.some((state) => state.fips === "710000")
      && app.cityById.get("ne-1159151385")?.official_city?.adcode === "320100"
      && app.cityById.get("ne-1159149925")?.official_city?.adcode === "330200"
      && app.data.world.geography.some((row) => row.id === "100000_JD") && app.w.grid.size === 14640;
  }));
  const initialMap = await stableMap(page);
  check("initial main canvas is real, nonempty and stable", initialMap.length === 64);
  const initialAx = await axTree(page, "national");
  check("map CDP role/name matches its DOM equivalent", initialAx.some((node) => node.role === "image" && node.name.includes("中国省级六边形地图"))
    && await page.locator("#map").getAttribute("role") === "img" && (await page.locator("#map").getAttribute("aria-label")).includes("南海诸岛"));

  await page.evaluate(() => {
    window.__phase5agFlight = null;
    window.__app.on("select", (selection) => {
      if (selection?.kind !== "city" || window.__phase5agFlight) return;
      const cam = window.__app.cam;
      window.__phase5agFlight = {
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        destination: cam.flight ? { x: cam.flight.x1, y: cam.flight.y1, scale: cam.flight.s1 } : null,
        samples: [],
      };
      const sample = () => {
        const target = window.__phase5agFlight;
        if (!target) return;
        target.samples.push({ x: cam.x, y: cam.y, scale: cam.scale, moving: cam.moving, flight: !!cam.flight });
        if (target.samples.length < 6) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
  });
  await searchNanjing(page);
  const reducedFlight = await page.evaluate(() => window.__phase5agFlight);
  check("reduced-motion selection exposes its destination but never draws an intermediate flight", reducedFlight?.reduced && reducedFlight.destination
    && reducedFlight.samples.length >= 2 && reducedFlight.samples.every((sample) => !sample.flight && !sample.moving
      && sample.x === reducedFlight.destination.x && sample.y === reducedFlight.destination.y && sample.scale === reducedFlight.destination.scale), reducedFlight);
  check("reduced-motion selection lands on Nanjing with a stable real map", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151385")
    && (await stableMap(page)) !== initialMap);
  check("search keyboard entry focuses the quick-city region", await page.evaluate(() => document.activeElement === document.getElementById("city-panel")));
  const quickAx = await axTree(page, "quick-city");
  check("quick-city CDP region/name and Open button match DOM", quickAx.some((node) => node.role === "region" && node.name.includes("南京"))
    && quickAx.some((node) => node.role === "button" && node.name.toLowerCase().includes("打开 city view"))
    && await page.locator("#city-panel").getAttribute("role") === "region");
  const tabSequence = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    tabSequence.push(await page.evaluate(() => document.activeElement?.className || document.activeElement?.tagName));
    if (await page.evaluate(() => document.activeElement === document.querySelector(".cv-open"))) break;
  }
  check("Tab reaches Open City View through visible quick-panel controls", tabSequence.at(-1) === "cv-open" && tabSequence.includes("icon-btn cp-close"), tabSequence);
  await captureFinal(page, jpegNames[3], "reduced-motion-selection");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__app.mode === "city");
  await page.waitForSelector('[data-city-landcover="ne-1159151385"]', { timeout: 20000 });
  await settle(page);
  check("City View keyboard entry focuses its title", await page.evaluate(() => document.activeElement === document.querySelector(".cv-name")));
  const tabs = await page.locator(".cv-tabs [data-tab]").evaluateAll((nodes) => nodes.map((node) => ({
    id: node.dataset.tab, role: node.getAttribute("role"), selected: node.getAttribute("aria-selected"),
    controls: node.getAttribute("aria-controls"), current: node.getAttribute("aria-current"), tabIndex: node.tabIndex,
  })));
  check("City View seven tabs expose roles, associations, selected state and roving tabindex", tabs.length === 7
    && tabs.every((tab) => tab.role === "tab" && tab.controls === `cv-${tab.id}`)
    && tabs.filter((tab) => tab.selected === "true" && tab.current === "location" && tab.tabIndex === 0).length === 1
    && tabs.filter((tab) => tab.tabIndex === -1).length === 6, tabs);
  check("City View tablist has an accessible label", await page.locator(".cv-tabs").getAttribute("role") === "tablist"
    && (await page.locator(".cv-tabs").getAttribute("aria-label")) === "City View 章节");
  const cityAx = await axTree(page, "city-view");
  check("CDP tree exposes all seven City View tabs and one selected tab", cityAx.filter((node) => node.role === "tab").length === 7
    && cityAx.filter((node) => node.role === "tab" && node.properties.selected === true).length === 1
    && cityAx.some((node) => node.role === "tablist" && node.name === "City View 章节"));
  await page.locator('.cv-tabs [data-tab="citizens"]').focus();
  await page.keyboard.press("ArrowRight");
  check("City View ArrowRight moves selection and focus to Districts", await page.evaluate(() => document.activeElement?.dataset.tab === "districts"
    && document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab === "districts"));
  await page.keyboard.press("Home");
  check("City View Home returns to Citizens", await page.evaluate(() => document.activeElement?.dataset.tab === "citizens"
    && document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab === "citizens"));
  await page.keyboard.press("End");
  check("City View End reaches Compare", await page.evaluate(() => document.activeElement?.dataset.tab === "compare"
    && document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab === "compare"));
  await page.locator('.cv-tabs [data-tab="landcover"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab === "landcover");
  check("Landcover keyboard activation shows the exact Nanjing cell and valid-sample text", await page.locator('[data-city-landcover="ne-1159151385"]').getAttribute("data-cell") === "8635"
    && await page.locator('[data-city-landcover="ne-1159151385"]').getAttribute("data-valid-samples") === "35721"
    && (await page.locator("[data-city-landcover]").innerText()).includes("35,721"));
  check("Landcover chart/table equivalent contains all published class rows and caveat", await page.locator("[data-city-cover-class]").count() === 11
    && (await page.locator("[data-city-landcover]").innerText()).includes("类别0=no-data")
    && (await page.locator("[data-city-landcover]").innerText()).includes("不是行政市/都市区土地面积"));
  const tabFocus = await page.locator('.cv-tabs [data-tab="landcover"]').evaluate((el) => { el.focus(); const s = getComputedStyle(el); return { outline: s.outlineStyle, width: parseFloat(s.outlineWidth), focused: document.activeElement === el }; });
  check("City View keyboard focus is visibly outlined", tabFocus.focused && tabFocus.outline !== "none" && tabFocus.width >= 2, tabFocus);
  await page.keyboard.press("Escape"); await settle(page);
  check("City View Escape restores quick-panel selection and Open-button focus", await page.evaluate(() => window.__app.mode === null
    && window.__app.state.selectedCity?.id === "ne-1159151385" && document.activeElement === document.querySelector(".cv-open")));
  await page.keyboard.press("Escape");
  check("quick-city Escape closes selection and restores map focus", await page.evaluate(() => !window.__app.state.selectedCity
    && document.getElementById("city-panel").hidden && document.activeElement === document.getElementById("map")));
  await searchNanjing(page);

  const preAdvisorMap = await mapFrame(page);
  await openEnergyFromKeyboard(page);
  check("Energy keyboard entry selects its tab and preserves selected city identity", await page.evaluate(() => window.__app.advisors.current === "energy"
    && document.activeElement?.dataset.adv === "energy" && window.__app.state.selectedCity?.id === "ne-1159151385"));
  const advisorLayout = await layoutEvidence(page);
  check("Advisor suspends rather than clears the quick panel and retains usable desktop map", advisorLayout.quickHidden
    && advisorLayout.selectedCity === NANJING && advisorLayout.visibleArea.x1 - advisorLayout.visibleArea.x0 > 900, advisorLayout);
  const energyAx = await axTree(page, "energy");
  check("Energy capacity bars are native buttons in DOM and CDP tree", await page.locator(".adv-bar").first().evaluate((el) => el.tagName === "BUTTON" && el.getAttribute("role") == null)
    && energyAx.filter((node) => node.role === "button" && /燃煤电厂|水电站|燃气电厂/.test(node.name)).length >= 3);
  check("Energy stacked province bars are buttons with exact accessible values", await page.locator(".adv-srow").first().evaluate((el) => el.tagName === "BUTTON" && el.getAttribute("role") == null)
    && energyAx.some((node) => node.role === "button" && node.name.includes("江苏省: 80.2 GW")));
  check("Energy chart text equivalents preserve real values and caveats", (await page.locator(".adv-main").innerText()).includes("895 GW")
    && (await page.locator(".adv-main").innerText()).includes("不是中国或省级总装机/总产量"));
  await page.locator('.adv-tabs [data-adv="energy"]').focus(); await page.keyboard.press("End");
  await page.waitForFunction(() => window.__app.advisors.current === "explorer");
  check("Advisor End key reaches Explorer with selected tab state", await page.evaluate(() => document.activeElement?.dataset.adv === "explorer"
    && document.querySelector('.adv-tabs [aria-selected="true"]')?.dataset.adv === "explorer"));
  await page.keyboard.press("Home");
  await page.waitForSelector('input[aria-label="Minimum power-site capacity in MW"]', { timeout: 20000 });
  check("Advisor Home key returns to Energy", await page.evaluate(() => document.activeElement?.dataset.adv === "energy"
    && document.querySelector('.adv-tabs [aria-selected="true"]')?.dataset.adv === "energy"));
  const range = page.locator('input[aria-label="Minimum power-site capacity in MW"]');
  await range.focus(); await page.keyboard.press("End");
  check("Energy slider End sets 3000 MW and reveals the non-MW caveat", await range.inputValue() === "3000" && await page.locator(".adv-min-note").isVisible());
  await page.keyboard.press("Home"); await page.keyboard.press("ArrowRight");
  check("Energy slider Home then ArrowRight sets 100 MW", await range.inputValue() === "100" && (await page.locator(".adv-slider b").innerText()).includes("100"));
  await page.keyboard.press("Home");
  const windBar = page.locator('.adv-bar[data-key="wind"]');
  await windBar.focus(); await page.keyboard.press("Space"); await settle(page);
  check("Energy wind chart Space solos wind and exposes pressed state", await windBar.getAttribute("aria-pressed") === "true"
    && await page.evaluate(() => window.__app.state.resourceFilter?.types?.size === 1 && window.__app.state.resourceFilter.types.has("wind")));
  const windAx = await axTree(page, "energy-wind-focused");
  check("focused wind chart has CDP button/pressed state and visible outline", windAx.some((node) => node.role === "button" && node.name.includes("风电场") && node.properties.pressed === "true")
    && await windBar.evaluate((el) => { const s = getComputedStyle(el); return document.activeElement === el && s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2; }));
  const windMap = await stableMap(page);
  check("Energy wind-only filter changes actual main-canvas pixels", windMap !== preAdvisorMap, { preAdvisorMap, windMap });
  pixelEvidence.energy = { before: preAdvisorMap, wind: windMap };
  await captureFinal(page, jpegNames[0], "desktop-keyboard-energy");
  const body = page.locator(".adv-tbody");
  await body.focus(); await page.keyboard.press("ArrowDown");
  check("Energy table ArrowDown selects a real visible row and map highlight", await page.locator(".adv-tr.hot").count() === 1
    && await page.evaluate(() => window.__app.state.highlight?.resources?.size === 1));
  await page.keyboard.press("Enter"); await settle(page);
  check("Energy table Enter flies to the selected real resource without animation under reduce", await page.evaluate(() => !window.__app.cam.moving && window.__app.cam.scale > 0.2));
  await page.keyboard.press("Escape"); await settle(page);
  check("Energy Escape restores the invoking Advisors button", await page.evaluate(() => window.__app.mode === null && document.activeElement === document.getElementById("btn-advisors")));
  check("Energy exit restores the exact suspended quick panel and selection", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151385"
    && !document.getElementById("city-panel").hidden && !!document.querySelector(".cv-open")));

  await page.locator("#btn-maplayers").focus(); await page.keyboard.press("Enter");
  check("Map menu keyboard entry focuses a named menuitemcheckbox", await page.evaluate(() => document.activeElement?.getAttribute("role") === "menuitemcheckbox"
    && !!document.activeElement.getAttribute("aria-checked") && document.activeElement.textContent.trim().length > 0));
  const layerBefore = await mapFrame(page);
  await page.keyboard.press("ArrowDown");
  const toggled = await page.evaluate(() => ({ id: document.activeElement?.dataset.toggle, before: document.activeElement?.getAttribute("aria-checked") }));
  await page.keyboard.press("Space"); await settle(page);
  check("Map menu ArrowDown and Space toggle the focused layer state", await page.evaluate((before) => document.activeElement?.getAttribute("aria-checked") === String(before !== "true"), toggled.before));
  const layerAfter = await mapFrame(page);
  check("Map menu toggle changes actual canvas pixels", layerBefore !== layerAfter, { layerBefore, layerAfter });
  pixelEvidence.layer = { before: layerBefore, after: layerAfter };
  await page.keyboard.press("Space"); await page.keyboard.press("Escape");
  check("second Space restores the layer and Escape restores Map-button focus", await page.evaluate(() => document.getElementById("map-layers-pop").hidden
    && document.activeElement === document.getElementById("btn-maplayers")));
  await page.locator("#btn-lenses").focus(); await page.keyboard.press("Enter");
  check("lens picker keyboard entry focuses its active lens tile", await page.evaluate(() => window.__app.lensDock.pickerOpen && document.activeElement?.classList.contains("lp-tile")));
  const lensBefore = await mapFrame(page);
  await page.locator('.lp-tile[data-id="gdp"]').focus(); await page.keyboard.press("Enter"); await settle(page);
  check("lens picker Enter applies GDP and restores quick-dock focus", await page.evaluate(() => window.__app.state.lens?.id === "gdp"
    && !window.__app.lensDock.pickerOpen && document.activeElement === document.getElementById("btn-lenses")));
  check("GDP lens changes real main-canvas pixels", await mapFrame(page) !== lensBefore);
  const scale = page.locator(".lg-scale");
  await scale.focus(); await page.keyboard.press("ArrowRight");
  check("lens slider ArrowRight exposes a range value/text and real band", (await scale.getAttribute("aria-valuetext"))?.includes("hexes")
    && await page.evaluate(() => Array.isArray(window.__app.state.band)));
  await page.keyboard.press("Escape");
  check("lens slider Escape clears only its band", await page.evaluate(() => window.__app.state.lens?.id === "gdp" && window.__app.state.band == null));
  await page.locator("#btn-lenses").focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Escape");
  check("lens picker Escape restores More focus", await page.evaluate(() => !window.__app.lensDock.pickerOpen && document.activeElement === document.getElementById("btn-lenses")));
  await page.locator("#btn-share").focus(); await page.keyboard.press("Enter");
  check("Share keyboard entry starts inside its dialog", await page.evaluate(() => window.__app.share.isOpen && document.getElementById("share-pop").contains(document.activeElement)));
  await page.keyboard.press("Shift+Tab");
  check("Share Shift+Tab loops to its last action", await page.evaluate(() => document.activeElement === document.querySelector('#share-pop [data-act="image"]')));
  await page.keyboard.press("Escape");
  check("Share Escape restores its invoking button", await page.evaluate(() => !window.__app.share.isOpen && document.activeElement === document.getElementById("btn-share")));
  await page.locator("#btn-help").focus(); await page.keyboard.press("Enter");
  check("Help keyboard entry focuses its close button", await page.evaluate(() => window.__app.help.isOpen && document.activeElement === document.querySelector(".help-close")));
  await page.keyboard.press("Tab");
  check("Help Tab reaches its first real link", await page.evaluate(() => document.activeElement?.getAttribute("href") === "dev/art.html"));
  await page.keyboard.press("Escape");
  check("Help Escape restores its invoking button", await page.evaluate(() => !window.__app.help.isOpen && document.activeElement === document.getElementById("btn-help")));

  const dynamic = await desktopContext.newPage(); watch(dynamic, "dynamic-motion"); await instrument(desktopContext);
  await dynamic.emulateMedia({ reducedMotion: "no-preference" }); await ready(dynamic);
  const dynamicStart = await mapFrame(dynamic);
  const dynamicTarget = await dynamic.evaluate(() => {
    const app = window.__app, cam = app.cam;
    app.flyTo(cam.x + 600, cam.y + 250, cam.scale * 1.4, 1200);
    return { x: cam.flight.x1, y: cam.flight.y1, scale: cam.flight.s1 };
  });
  check("ordinary-motion control really starts a camera flight", await dynamic.evaluate(() => !!window.__app.cam.flight && window.__app.cam.moving));
  await dynamic.emulateMedia({ reducedMotion: "reduce" });
  await dynamic.waitForFunction(() => !window.__app.cam.moving);
  const dynamicCamera = await camera(dynamic);
  check("runtime reduce switch lands exactly on the existing flight destination", ["x", "y", "scale"].every((key) => Math.abs(dynamicCamera[key] - dynamicTarget[key]) < 1e-7), { dynamicTarget, dynamicCamera });
  const dynamicFinal = await stableMap(dynamic);
  check("runtime reduced-motion final map pixels are nonempty and changed from origin", dynamicFinal !== dynamicStart, { dynamicStart, dynamicFinal });
  pixelEvidence.dynamic = { start: dynamicStart, final: dynamicFinal };
  await openEnergyFromKeyboard(dynamic);
  await dynamic.emulateMedia({ reducedMotion: "no-preference" });
  await dynamic.locator('.adv-bar[data-key="wind"]').focus();
  check("ordinary-motion Energy focus creates a real highlight/beacon overlay", await dynamic.evaluate(() => window.__app.state.highlight?.resources?.size > 0
    && window.__app.staticLayers && document.getElementById("map").toDataURL("image/png").length > 100000));
  await dynamic.emulateMedia({ reducedMotion: "reduce" });
  const beaconA = await stableMap(dynamic);
  const beaconB = await mapFrame(dynamic);
  check("reduced-motion beacon/highlight settles to a still frame without permanent animation", beaconA === beaconB
    && await dynamic.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches && !window.__app.cam.moving));
  await dynamic.close();

  const direct = await desktopContext.newPage(); watch(direct, "direct-city"); await ready(direct, `${base}/#city=${NANJING}&view=city`);
  await direct.keyboard.press("Escape"); await settle(direct);
  check("direct City View Escape preserves the existing quick-panel return contract", await direct.evaluate(() => window.__app.mode === null
    && window.__app.state.selectedCity?.id === "ne-1159151385" && !document.getElementById("city-panel").hidden
    && document.activeElement === document.querySelector(".cv-open")));
  await direct.keyboard.press("Escape"); await settle(direct);
  check("a second direct-link Escape clears the quick panel and restores map focus", await direct.evaluate(() => !window.__app.state.selectedCity
    && document.getElementById("city-panel").hidden && document.activeElement === document.getElementById("map")));
  await direct.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await instrument(mobileContext);
  const mobile = await mobileContext.newPage(); watch(mobile, "mobile"); await ready(mobile);
  await searchNanjing(mobile, true);
  const quickLayout = await layoutEvidence(mobile);
  check("390×844 touch quick sheet has no horizontal overflow and a usable map", quickLayout.width === 390 && quickLayout.height === 844
    && quickLayout.scrollWidth <= 390 && !quickLayout.quickHidden && quickLayout.visibleArea.y1 - quickLayout.visibleArea.y0 > 300, quickLayout);
  check("390×844 quick close and Open controls meet bounded coarse-target sizes", (await rect(mobile, ".cp-close")).width >= 40
    && (await rect(mobile, ".cp-close")).height >= 40 && (await rect(mobile, ".cv-open")).height >= 44);
  check("quick sheet's source/caveat footer is reachable by real container scrolling", await mobile.locator("#city-panel").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    const foot = el.querySelector(".cp-foot").getBoundingClientRect();
    return el.scrollTop > 0 && foot.top >= el.getBoundingClientRect().top && foot.bottom <= innerHeight + 1;
  }));
  await mobile.locator(".cv-open").tap();
  await mobile.waitForFunction(() => window.__app.mode === "city");
  await mobile.waitForSelector('[data-city-landcover="ne-1159151385"]', { timeout: 20000 }); await settle(mobile);
  await mobile.locator('.cv-tabs [data-tab="landcover"]').tap();
  await mobile.waitForFunction(() => document.querySelector('.cv-tabs [aria-selected="true"]')?.dataset.tab === "landcover");
  const mobileCity = await layoutEvidence(mobile);
  check("390×844 touch City View/Landcover stays bounded with real table content", mobileCity.scrollWidth <= 390
    && mobileCity.dock?.height > 400 && mobileCity.dock?.bottom <= 844 && await mobile.locator("[data-city-cover-class]").count() === 11, mobileCity);
  check("mobile City View close and tab targets meet bounded sizes", (await rect(mobile, ".cv-close")).width >= 40
    && (await rect(mobile, '.cv-tabs [data-tab="landcover"]')).height >= 40);
  check("mobile Landcover caveat and table remain reachable within the sheet", await mobile.locator(".cv-dock").evaluate((el) => {
    const host = el.querySelector("[data-city-landcover]"); host.scrollIntoView({ block: "nearest" });
    return host.getBoundingClientRect().height > 100 && el.scrollHeight > el.clientHeight;
  }));
  await captureFinal(mobile, jpegNames[1], "mobile-city-landcover");
  await mobile.setViewportSize({ width: 844, height: 390 }); await settle(mobile);
  const rotated = await layoutEvidence(mobile);
  check("844×390 rotated City View keeps its dock bounded and map width usable", rotated.scrollWidth <= 844
    && rotated.dock?.left >= 0 && rotated.dock?.right <= 844 && rotated.visibleArea.x1 - rotated.visibleArea.x0 >= 490, rotated);
  check("rotated City View retains Landcover selection and tab state", await mobile.locator('.cv-tabs [aria-selected="true"]').getAttribute("data-tab") === "landcover"
    && await mobile.locator('[data-city-landcover="ne-1159151385"]').count() === 1);
  await mobile.locator(".cv-close").tap(); await settle(mobile);
  check("touch close restores the portrait-originated quick selection after rotation", await mobile.evaluate(() => window.__app.mode === null
    && window.__app.state.selectedCity?.id === "ne-1159151385" && !document.getElementById("city-panel").hidden));
  await mobile.locator("#btn-advisors").tap(); await mobile.locator('.adv-tabs [data-adv="energy"]').tap();
  await mobile.waitForSelector('input[aria-label="Minimum power-site capacity in MW"]', { timeout: 20000 }); await settle(mobile);
  const energyLandscape = await layoutEvidence(mobile);
  check("844×390 Energy suspends quick sheet and restores a genuinely usable map width", energyLandscape.quickHidden
    && energyLandscape.selectedCity === NANJING && energyLandscape.visibleArea.x1 - energyLandscape.visibleArea.x0 >= 500
    && energyLandscape.dock?.width >= 339 && energyLandscape.scrollWidth <= 844, energyLandscape);
  await mobile.locator('.adv-bar[data-key="wind"]').tap(); await settle(mobile);
  const mobileRange = mobile.locator('input[aria-label="Minimum power-site capacity in MW"]');
  await mobileRange.focus(); await mobileRange.press("Home");
  for (let i = 0; i < 10; i++) await mobileRange.press("ArrowRight");
  check("844×390 touch chart plus keyboard slider yields wind-only ≥1000 MW", await mobileRange.inputValue() === "1000"
    && await mobile.locator('.adv-bar[data-key="wind"]').getAttribute("aria-pressed") === "true"
    && await mobile.evaluate(() => window.__app.state.resourceFilter?.minValue === 1000 && window.__app.state.resourceFilter.types.size === 1));
  check("landscape Energy header and chart controls meet bounded coarse-target sizes", (await rect(mobile, ".adv-close")).width >= 40
    && (await rect(mobile, '.adv-tabs [data-adv="energy"]')).height >= 40 && (await rect(mobile, '.adv-bar[data-key="wind"]')).height >= 44);
  check("landscape Energy source caveats are reachable in its own scroll container", await mobile.locator(".adv-dock").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    const sources = el.querySelector(".adv-sources") || el.querySelector(".adv-sec:last-child");
    const r = sources?.getBoundingClientRect();
    return el.scrollTop > 0 && r && r.top < innerHeight && r.bottom > 0;
  }));
  await captureFinal(mobile, jpegNames[2], "landscape-energy");
  await mobile.setViewportSize({ width: 390, height: 844 }); await settle(mobile);
  const energyPortrait = await layoutEvidence(mobile);
  check("rotation back to portrait converts Energy to a bounded bottom sheet", energyPortrait.scrollWidth <= 390
    && energyPortrait.dock?.height > 400 && energyPortrait.dock?.bottom <= 844 && energyPortrait.quickHidden, energyPortrait);
  await mobile.locator(".adv-close").tap(); await settle(mobile);
  check("mobile Energy exit restores quick panel and Advisors focus", await mobile.evaluate(() => !document.getElementById("city-panel").hidden
    && window.__app.state.selectedCity?.id === "ne-1159151385" && document.activeElement === document.getElementById("btn-advisors")));
  await mobileContext.close();

  for (const [label, context] of [["desktop", desktopContext]]) {
    const pages = context.pages();
    for (const p of pages) {
      const rejected = await p.evaluate(() => window.__phase5agRejections || []);
      unhandledRejections.push(...rejected.map((text) => ({ label, text })));
    }
  }
  check("all Chromium contexts have zero console/page errors", errors.length === 0, errors);
  check("all Chromium contexts have zero required request failures", failedRequests.length === 0, failedRequests);
  check("all Chromium contexts have zero unhandled rejections", unhandledRejections.length === 0, unhandledRejections);
  check("four final frames have distinct UI states and main-canvas pixels", new Set(finalFrames.map((frame) => frame.uiHash)).size === 4
    && new Set(finalFrames.map((frame) => frame.frameHash)).size === 4, finalFrames.map((frame) => ({ file: frame.file, uiHash: frame.uiHash, frameHash: frame.frameHash })));
  for (const [name, body] of captures) await writeFile(path.join(OUT, name), body);
  jpegWrittenOnlyAfterAllAssertionsPassed = true;
} catch (error) {
  failure = String(error?.stack || error);
  console.error(failure);
} finally {
  await browser?.close();
  server.kill();
}
const report = {
  phase: "Phase 5AG", browser: browser?.version() || null,
  assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length,
  pass: !failure && results.every((row) => row.pass), failure,
  consoleErrors: errors, failedRequests, unhandledRejections,
  jpegWrittenOnlyAfterAllAssertionsPassed, results, finalFrames,
  jpeg: jpegWrittenOnlyAfterAllAssertionsPassed ? finalFrames.map((frame) => ({ file: frame.file, sha256: frame.jpegSha256, quality: 90 })) : [],
  pixelEvidence, axEvidence,
  scope: "Bounded mobile/keyboard/reduced-motion fixes in pinned Chromium; not full mobile/accessibility parity.",
};
await writeFile(path.join(OUT, "phase5ag-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`RESULT ${report.passed}/${report.assertions} pass=${report.pass}; JPEGs written=${jpegWrittenOnlyAfterAllAssertionsPassed}`);
if (!report.pass) process.exitCode = 1;

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5az");
const KEYS = ["population", "food", "production", "gold", "science", "culture", "unemployment"];
const results = [], captures = new Map(), finalFrames = [], consoleErrors = [], failedRequests = [];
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
let browser, browserVersion = null, failure = null;
const production = {};
for (const name of ["nation", "states", "cities", "lenses"]) {
  const text = await readFile(path.join(ROOT, `web/data/${name}.json`), "utf8");
  production[name] = { text, sha256: sha(text) };
}
const watch = (page, label) => {
  page.on("pageerror", (error) => consoleErrors.push({ label, text: String(error) }));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push({ label, text: message.text() }); });
  page.on("response", (response) => { if (response.status() >= 400) failedRequests.push({ label, status: response.status(), url: response.url() }); });
  page.on("requestfailed", (request) => failedRequests.push({ label, error: request.failure()?.errorText || "failed", url: request.url() }));
};
async function settle(page) {
  await page.waitForFunction(() => window.__app && !window.__app.cam.moving);
  await page.evaluate(() => window.__app.hash.flush());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function ready(page, url = base) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length === 3 && !document.getElementById("loading"));
  await settle(page);
}
async function open(page, key) {
  if (await page.locator("#yield-report").isVisible()) await page.evaluate(() => window.__app.reports.close());
  await page.locator(`[data-report="${key}"]`).click();
  await page.waitForFunction((k) => window.__app.reports.isOpen && window.__app.reports.key === k, key);
}
async function snap(page) {
  return page.evaluate(() => {
    const pop = document.getElementById("yield-report");
    const text = (selector) => pop.querySelector(selector)?.textContent.trim() || "";
    const rect = pop.getBoundingClientRect();
    return {
      key: window.__app.reports.key, title: text("h2"), kind: text(".yr-kind"), total: text(".yr-total > b"),
      context: [...pop.querySelectorAll(".yr-ctx li")].map((x) => x.textContent), definition: text(".yr-def"), source: text(".yr-src"),
      sections: [...pop.querySelectorAll(".yr-sec > h3")].map((x) => x.textContent),
      breakdown: [...pop.querySelectorAll(".yr-bar")].map((x) => ({ text: x.innerText, title: x.title, strong: x.classList.contains("strong") })),
      tabs: [...pop.querySelectorAll("[data-tab]")].map((x) => ({ id: x.dataset.tab, label: x.textContent, disabled: x.disabled, selected: x.getAttribute("aria-selected") })),
      modes: [...pop.querySelectorAll("[data-mode]")].map((x) => x.dataset.mode), hint: text(".yr-hint"),
      rows: [...pop.querySelectorAll(".yr-row")].map((x) => ({ kind: x.dataset.kind, ref: x.dataset.ref, text: x.innerText, title: x.title })),
      empty: [...pop.querySelectorAll(".yr-empty")].map((x) => x.textContent),
      lenses: [...pop.querySelectorAll("[data-lens]")].map((x) => x.dataset.lens),
      advisors: [...pop.querySelectorAll("[data-advisor]")].map((x) => x.dataset.advisor),
      relatedNotes: [...pop.querySelectorAll(".yr-lens-note, .yr-adv .yr-note")].map((x) => x.textContent),
      active: document.activeElement === pop ? "yield-report" : document.activeElement?.dataset?.report || document.activeElement?.id || document.activeElement?.tagName,
      viewport: { width: innerWidth, height: innerHeight }, documentScrollWidth: document.documentElement.scrollWidth,
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      closeRect: (() => { const r = pop.querySelector(".yr-close").getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })(),
      text: pop.innerText,
    };
  });
}
async function captureFinal(page, name, key) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  let previous = null, stable = 0;
  for (let i = 0; i < 40 && stable < 4; i++) {
    const current = JSON.stringify(await snap(page));
    stable = current === previous ? stable + 1 : 0; previous = current;
    if (stable < 4) await page.waitForTimeout(100);
  }
  if (stable < 4) throw new Error(`${name}: report UI did not stabilize`);
  const before = await snap(page);
  const target = page.locator("#yield-report");
  const bounds = await target.boundingBox();
  const first = await target.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const after = await snap(page);
  const second = await target.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
  const uiHash = sha(JSON.stringify(after));
  check(`${name} is a stable final quality-90 report frame`, first.equals(second) && JSON.stringify(before) === JSON.stringify(after)
    && first.length > 5000 && first[0] === 0xff && first[1] === 0xd8 && after.key === key,
  { uiHash, firstHash: sha(first), secondHash: sha(second), bytes: first.length, title: after.title });
  captures.set(name, first);
  finalFrames.push({ file: name, key, quality: 90, width: Math.round(bounds.width), height: Math.round(bounds.height), viewport: after.viewport, uiHash, jpegSha256: sha(first), state: after });
}
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  browserVersion = browser.version();
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await desktop.newPage(); watch(page, "desktop");
  for (let i = 0; i < 60; i++) {
    try { if ((await page.request.get(base)).ok()) break; } catch {}
    await page.waitForTimeout(100);
  }
  for (const name of Object.keys(production)) {
    const response = await page.request.get(`${base}/data/${name}.json`);
    check(`served ${name}.json is byte-identical protected production data`, response.ok() && await response.text() === production[name].text, production[name].sha256);
  }
  await ready(page);
  const topbar = await page.locator("#yields [data-report]").evaluateAll((buttons) => buttons.map((x) => ({ key: x.dataset.report, label: x.getAttribute("aria-label"), value: x.innerText })));
  check("top bar exposes all seven real China reports in production order", JSON.stringify(topbar.map((x) => x.key)) === JSON.stringify(KEYS), topbar);
  check("top bar distinguishes population, GDP, workers and null without US dollars", topbar[0].value.includes("1.4B 人")
    && topbar.some((x) => x.key === "gold" && x.value.includes("¥133.76 万亿"))
    && topbar.some((x) => x.key === "food" && x.value.includes("163M 人"))
    && topbar.filter((x) => ["science", "culture", "unemployment"].includes(x.key)).every((x) => x.value.includes("null / 待接入"))
    && !topbar.some((x) => x.value.includes("$")), topbar);

  const desktopReports = {};
  for (const key of KEYS) {
    await open(page, key); const r = await snap(page); desktopReports[key] = r;
    check(`${key} opens with focus, Chinese source and no empty-data shell`, r.active === "yield-report" && r.kind === "全国数据报告"
      && r.source.startsWith("来源：") && r.empty.length === 0, { ...r, text: undefined });
    check(`${key} has no inherited US labels or unsupported calculations`, !/United States|U\.S\.|US dollars|States|Metros|Most workers|Specialisation|Fastest growing|per person|per 1,000|current dollars|About 1 in/.test(r.text), r.text);
  }
  const pop = desktopReports.population;
  check("population report reconciles 31 provinces, 80 Natural Earth points and no growth mode", pop.title === "人口 · 2020 普查" && pop.total === "1.4B 人"
    && pop.context.some((x) => x.includes("31 个")) && pop.context.some((x) => x.includes("80 个 Natural Earth 城市点"))
    && pop.context.some((x) => x.includes("不生成增长排名")) && pop.modes.length === 0 && pop.tabs.length === 2
    && pop.tabs.every((x) => !x.disabled) && pop.rows[0].ref === "18" && pop.rows[0].title.includes("126,012,510 人"), pop);
  check("population lens and people advisor are real related targets", JSON.stringify(pop.lenses) === JSON.stringify(["population"])
    && JSON.stringify(pop.advisors) === JSON.stringify(["people"]) && pop.relatedNotes.every((x) => /相关/.test(x) && /并非|不是同一指标/.test(x)), pop.relatedNotes);
  const gold = desktopReports.gold;
  check("GDP report is 2024(r) million CNY with a 31-province board and no per-capita/city mode", gold.title === "GDP · 2024(r)" && gold.total === "¥133.76 万亿"
    && gold.context.some((x) => x.includes("不计算 2024 GDP ÷ 2020 人口")) && gold.context.some((x) => x.includes("134,031,280 百万 CNY"))
    && gold.tabs[0].label === "省级" && !gold.tabs[0].disabled && gold.tabs[1].disabled && gold.modes.length === 0
    && gold.rows[0].ref === "18" && gold.rows[0].title.includes("14,148,890 百万 CNY") && !gold.text.includes("$"), gold);
  check("GDP has real GDP lens and economy advisor only", JSON.stringify(gold.lenses) === JSON.stringify(["gdp"])
    && JSON.stringify(gold.advisors) === JSON.stringify(["economy"]) && gold.sections.join("/") === "排行榜", gold.sections);
  const food = desktopReports.food;
  check("food report shows exact three-industry national breakdown and Sichuan provincial leader", food.total === "163M 人"
    && food.breakdown.length === 3 && food.breakdown[0].text.includes("162,980,000 人") && food.breakdown[0].strong
    && food.breakdown[1].text.includes("212,750,000 人") && food.breakdown[2].text.includes("358,660,000 人")
    && food.context.some((x) => x.includes("734,390,000 人")) && food.context.some((x) => x.includes("22.19%"))
    && food.rows[0].title.includes("14,730,000 人") && food.rows[0].text.includes("四川省") && food.tabs[1].disabled && food.modes.length === 0, food);
  check("food links only to the related people/employment advisor", JSON.stringify(food.lenses) === "[]" && JSON.stringify(food.advisors) === JSON.stringify(["people"]), food.advisors);
  const productionReport = desktopReports.production;
  check("production report keeps its own 2024 count and Guangdong/Jiangsu leaders", productionReport.total === "213M 人"
    && productionReport.breakdown.length === 3 && productionReport.breakdown[1].strong
    && productionReport.context.some((x) => x.includes("28.97%")) && productionReport.rows[0].text.includes("广东省")
    && productionReport.rows[0].title.includes("25,880,000 人") && productionReport.rows[1].text.includes("江苏省")
    && productionReport.rows[1].title.includes("19,450,000 人") && productionReport.tabs[1].disabled && productionReport.modes.length === 0, productionReport);
  check("production links only to the related people/employment advisor", JSON.stringify(productionReport.advisors) === JSON.stringify(["people"])
    && JSON.stringify(productionReport.lenses) === "[]", productionReport.advisors);
  for (const key of ["science", "culture", "unemployment"]) {
    const r = desktopReports[key];
    check(`${key} null report has no breakdown, leaderboard, lens or unsupported conclusion`, r.total === "null / 待接入"
      && r.sections.length === 0 && r.rows.length === 0 && r.lenses.length === 0 && !/Highest|Lowest|Median|About 1 in/.test(r.text), r);
  }
  check("science/culture advisors are real related targets and unemployment has none", JSON.stringify(desktopReports.science.advisors) === JSON.stringify(["knowledge"])
    && JSON.stringify(desktopReports.culture.advisors) === JSON.stringify(["culture"]) && desktopReports.unemployment.advisors.length === 0,
  { science: desktopReports.science.advisors, culture: desktopReports.culture.advisors, unemployment: desktopReports.unemployment.advisors });

  await open(page, "population");
  await page.locator('[data-report="population"]').focus(); await page.keyboard.press("Tab");
  check("Tab from the anchor enters the report close control", await page.evaluate(() => document.activeElement?.classList.contains("yr-close")));
  await page.keyboard.press("Shift+Tab");
  check("Shift-Tab returns to the population anchor without closing", await page.evaluate(() => document.activeElement?.dataset?.report === "population" && window.__app.reports.isOpen));
  await page.keyboard.press("Tab"); await page.keyboard.press("Escape");
  check("Escape closes and restores anchor focus", await page.evaluate(() => !window.__app.reports.isOpen && document.activeElement?.dataset?.report === "population"));
  await open(page, "population"); await page.locator('[data-tab="states"]').focus(); await page.keyboard.press("ArrowRight");
  check("ArrowRight selects the Natural Earth city tab through the existing tabs pattern", await page.evaluate(() => document.activeElement?.dataset?.tab === "metros"
    && document.activeElement?.getAttribute("aria-selected") === "true"));
  const cityRow = page.locator('.yr-row[data-kind="city"]').first();
  check("city row uses the exact production Natural Earth ID", await cityRow.getAttribute("data-ref") === "ne-1159151605");
  await cityRow.click(); await settle(page);
  check("city row selection uses the existing city API and panel focus", await page.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151605"
    && window.__app.state.selectedState === null && document.activeElement?.id === "city-panel" && location.hash.includes("city=ne-1159151605")));
  await open(page, "population"); await page.locator('[data-tab="states"]').click();
  const stateRow = page.locator('.yr-row[data-kind="state"]').first();
  check("province row preserves the exact production index", await stateRow.getAttribute("data-ref") === "18");
  await stateRow.click(); await settle(page);
  check("province row selection resolves Guangdong 440000 through the existing state API", await page.evaluate(() => window.__app.state.selectedState === 18
    && window.__app.data.states[18].fips === "440000" && window.__app.state.selectedCity === null
    && document.activeElement?.id === "city-panel" && location.hash.includes("state=440000")));

  await ready(page);
  const historyStart = await page.evaluate(() => ({ hash: location.hash, length: history.length }));
  await open(page, "population"); await page.locator(".yr-lens").click(); await settle(page);
  const lensState = await page.evaluate(() => ({ lens: window.__app.state.lens?.id, hash: location.hash, length: history.length,
    open: window.__app.reports.isOpen, focus: document.activeElement?.dataset?.report }));
  check("population lens link uses existing lens/hash/focus path with one history step", lensState.lens === "population" && lensState.hash.includes("lens=population")
    && !lensState.open && lensState.focus === "population" && lensState.length === historyStart.length + 1, { historyStart, lensState });
  await page.goBack(); await settle(page);
  check("Back reverses the lens link without inventing report URL state", await page.evaluate(() => window.__app.state.lens === null && !location.hash.includes("lens=") && !window.__app.reports.isOpen));
  await page.goForward(); await settle(page);
  check("Forward restores the real population lens", await page.evaluate(() => window.__app.state.lens?.id === "population" && location.hash.includes("lens=population")));
  await open(page, "gold"); await page.locator(".yr-lens").click(); await settle(page);
  check("GDP lens link activates the real gdp lens", await page.evaluate(() => window.__app.state.lens?.id === "gdp" && location.hash.includes("lens=gdp") && !window.__app.reports.isOpen));

  const advisorEvidence = [];
  for (const [key, id, heading] of [["population", "people", "人口 · 普查"], ["gold", "economy", "经济 · NBS"], ["food", "people", "人口 · 普查"],
    ["production", "people", "人口 · 普查"], ["science", "knowledge", "教育与科研"], ["culture", "culture", "公共文化设施"]]) {
    await ready(page); await open(page, key); await page.locator(`[data-advisor="${id}"]`).click();
    await page.waitForFunction((expected) => window.__app.mode === "advisor" && location.hash.includes(`advisor=${expected}`)
      && document.querySelector(".adv-main")?.innerText.includes(expected === "culture" ? "公共文化设施" : expected === "knowledge" ? "教育与科研" : expected === "economy" ? "经济 · NBS" : "人口 · 普查"), id);
    const evidence = await page.evaluate((expectedHeading) => ({ mode: window.__app.mode, hash: location.hash,
      targetFound: document.querySelector(".adv-main")?.innerText.includes(expectedHeading) || false,
      text: document.querySelector(".adv-main")?.innerText.slice(0, 500), reportOpen: window.__app.reports.isOpen }), heading);
    check(`${key} related advisor opens its real ${id} China target`, evidence.mode === "advisor" && evidence.hash.includes(`advisor=${id}`) && evidence.targetFound && !evidence.reportOpen, evidence);
    advisorEvidence.push({ key, id, ...evidence });
  }
  await ready(page); await open(page, "gold"); await captureFinal(page, "phase5az-desktop-gdp.jpg", "gold");
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const touch = await mobile.newPage(); watch(touch, "mobile"); await ready(touch);
  const mobileReports = {};
  for (const key of KEYS) {
    await open(touch, key); const r = await snap(touch); mobileReports[key] = r;
    const inViewport = r.rect.left >= 0 && r.rect.right <= 390 && r.rect.top >= 0 && r.rect.bottom <= 844
      && r.closeRect.left >= 0 && r.closeRect.right <= 390 && r.closeRect.top >= r.rect.top && r.closeRect.top < 844;
    check(`390×844 ${key} report stays in viewport with no horizontal overflow and reachable close`, r.viewport.width === 390 && r.viewport.height === 844
      && r.documentScrollWidth <= 390 && inViewport && r.active === "yield-report", { ...r, text: undefined });
  }
  await open(touch, "population"); await touch.locator('[data-tab="metros"]').tap();
  check("mobile population city tab exposes the exact Shanghai row", await touch.locator('.yr-row[data-kind="city"]').first().getAttribute("data-ref") === "ne-1159151605");
  await touch.locator('.yr-row[data-kind="city"]').first().tap(); await settle(touch);
  check("mobile city selection and panel focus use the existing API", await touch.evaluate(() => window.__app.state.selectedCity?.id === "ne-1159151605" && document.activeElement?.id === "city-panel"));
  await open(touch, "population"); await touch.locator(".yr-lens").tap(); await settle(touch);
  check("mobile related lens remains operable and keeps 390px document width", await touch.evaluate(() => window.__app.state.lens?.id === "population"
    && document.documentElement.scrollWidth <= 390 && !window.__app.reports.isOpen));
  await ready(touch); await open(touch, "food"); await captureFinal(touch, "phase5az-mobile-food.jpg", "food");
  await mobile.close();

  const audit = await browser.newPage(); watch(audit, "internal-decode");
  for (const [name, body] of captures) {
    const decoded = await audit.evaluate(async (base64) => {
      const image = new Image(); image.src = `data:image/jpeg;base64,${base64}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set(); let sum = 0, square = 0, n = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`); sum += value; square += value * value; n++;
        min = Math.min(min, value); max = Math.max(max, value);
      }
      const mean = sum / n;
      return { width: image.naturalWidth, height: image.naturalHeight, uniqueColors: colors.size, variance: square / n - mean * mean, range: max - min };
    }, body.toString("base64"));
    const frame = finalFrames.find((row) => row.file === name);
    check(`${name} decodes as a nonblank nonuniform final report JPEG`, decoded.width === frame.width && decoded.height === frame.height
      && decoded.uniqueColors > 100 && decoded.variance > 100 && decoded.range > 100 && sha(body) === frame.jpegSha256, { decoded, jpegSha256: frame.jpegSha256 });
  }
  await audit.close();
  check("all real desktop/mobile/link scenarios have zero console errors", consoleErrors.length === 0, consoleErrors);
  check("all real desktop/mobile/link scenarios have zero failed requests", failedRequests.length === 0, failedRequests);
} catch (error) {
  failure = String(error?.stack || error); console.error(failure); process.exitCode = 1;
} finally {
  await mkdir(OUT, { recursive: true });
  const saved = [];
  if (!failure) {
    for (const [name, body] of captures) {
      await writeFile(path.join(OUT, name), body);
      saved.push({ file: name, bytes: body.length, sha256: sha(body) });
    }
  }
  const report = {
    phase: "Phase 5AZ", mode: "after", baseline: "8640cfb4beebff0c616a15df24bca8e3504954a5", browser: browserVersion,
    productionSha256: Object.fromEntries(Object.entries(production).map(([name, value]) => [name, value.sha256])),
    assertions: results.length, passed: results.filter((row) => row.pass).length, failed: results.filter((row) => !row.pass).length, failure,
    consoleErrors, failedRequests, finalFrames, jpegWrittenOnlyAfterAllAssertionsPassed: !failure, jpeg: saved, results,
  };
  await writeFile(path.join(OUT, "phase5az-browser-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`Phase 5AZ Chromium: ${report.passed}/${report.assertions} assertions passed; ${saved.length} JPEG written; browser ${browserVersion}`);
  await browser?.close(); server.kill("SIGTERM");
}

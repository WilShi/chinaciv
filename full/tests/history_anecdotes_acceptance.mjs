// Gate G4 scaffold acceptance: anecdotes tab, honest not-collected state, relation chips and search wiring.
// Real era JSON is never modified. Fixture anecdotes, topics and relations (labelled 夹具) are injected only into the
// browser's copy of the tang era response, so this proves the UI scaffold without publishing unreviewed content.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(process.cwd(), "out"), "progress", "history-anecdotes");
await mkdir(OUT, { recursive: true });
const results = [], errors = [], failedRequests = [];
const check = (name, ok, evidence = null) => { results.push({ name, pass: !!ok, evidence }); console.log((ok ? "PASS " : "FAIL ") + name); if (!ok) throw new Error(name + ": " + JSON.stringify(evidence)); };
const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on("error", reject); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await freePort(), server = spawn(process.env.PYTHON || "python3", ["-m", "pipeline", "serve", "--port", String(port)], { cwd: ROOT, stdio: "ignore" });
const base = "http://127.0.0.1:" + port;
const manifest = JSON.parse(await readFile(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
const readEra = async (id) => JSON.parse(await readFile(path.join(ROOT, "web/data/history/eras/" + id + ".json"), "utf8"));
const tang = await readEra("tang"), song = await readEra("northern-song-liao");
const fixture = structuredClone(tang);
fixture.anecdotes = [{ id: "tie-chu-mo-zhen", title: "铁杵磨成针（夹具）", aliases: ["铁杵成针"], summary: "夹具典故摘要：仅用于验收脚手架，不是发布内容。", origin: "《方舆胜览》（夹具标注）", people: ["libai"], events: ["tang-changan-life"], sources: [tang.sources[0].id] }];
fixture.topics = [{ id: "keju-jiaoyu", title: "科举教育（夹具）", summary: "夹具专题摘要：仅用于验收脚手架。", eraIds: ["tang", "northern-song-liao"], eventIds: ["tang-changan-life"], sources: [tang.sources[0].id] }];
fixture.people.find((p) => p.id === "libai").relations = [{ type: "交游", with: "dufu", note: "夹具：同代交游关系。" }, { type: "师承", with: "northern-song-liao/su-shi", note: "夹具：跨时代追慕关系。" }];
let browser, failure = null;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(r.status() + " " + r.url()); });
  await page.route("**/data/history/eras/tang.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture) }));
  for (let i = 0; i < 100; i++) { try { if ((await page.request.get(base)).ok()) break; } catch {} await page.waitForTimeout(100); }
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__app?.extensions?.length >= 5 && !document.getElementById("loading"));
  await page.locator("#btn-history").click();
  const tabIndex = (id) => manifest.eras.indexOf(id);
  const goEra = async (id) => {
    await page.locator("#history-timeline").evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, tabIndex(id));
    await page.waitForFunction((name) => document.querySelector(".history-title")?.innerText.includes(name), id === "tang" ? tang.name : song.name);
  };
  check("the 典故 tab follows the existing tablist pattern", await page.locator("#history-tab-anecdotes").getAttribute("role") === "tab"
    && await page.locator("#history-tab-anecdotes").getAttribute("aria-controls") === "history-panel"
    && await page.locator('.history-tabs [role="tab"]').count() === 8
    && (await page.locator(".history-tabs").innerText()).includes("典故"));
  await page.locator('[data-tab="anecdotes"]').click();
  check("eras without anecdotes show the honest not-collected state instead of generated content", (await page.locator(".history-anecdotes-empty").innerText()).includes("当前知识库尚未收录典故")
    && await page.locator("[data-anecdote]").count() === 0 && await page.locator(".history-anecdotes-empty").innerText() !== "", await page.locator(".history-anecdotes-empty").innerText());
  check("the tabpanel is labelled by the selected tab", await page.locator("#history-panel").getAttribute("aria-labelledby") === "history-tab-anecdotes" && await page.locator("#history-tab-anecdotes").getAttribute("aria-selected") === "true");
  await page.locator('[data-tab="era"]').click();
  await page.locator("#history-tab-anecdotes").focus();
  await page.keyboard.press("Enter");
  check("the 典故 tab is reachable and activatable with the keyboard", await page.locator("#history-tab-anecdotes").getAttribute("aria-selected") === "true"
    && await page.locator("#history-tab-anecdotes").evaluate((el) => el.getBoundingClientRect().width > 0));
  await goEra("tang");
  await page.locator('[data-tab="anecdotes"]').click();
  const card = page.locator("[data-anecdote]");
  check("anecdote cards render title, origin and summary", await card.count() === 1 && (await card.innerText()).includes("铁杵磨成针（夹具）") && (await card.innerText()).includes("原始出处") && (await card.innerText()).includes("《方舆胜览》（夹具标注）")
    && (await card.innerText()).includes("仅用于验收脚手架"), await card.innerText());
  await card.click();
  const detail = page.locator(".history-detail:not(.history-search-detail)");
  check("anecdote detail lists origin, summary, linked people/events and HTTPS sources", (await detail.innerText()).includes("原始出处") && (await detail.innerText()).includes("仅用于验收脚手架")
    && await detail.locator('[data-person="libai"]').count() === 1 && (await detail.locator('[data-person="libai"]').innerText()) === "李白"
    && await detail.locator('[data-event="tang-changan-life"]').count() === 1
    && await detail.locator(".history-sources a").evaluateAll((nodes) => nodes.length > 0 && nodes.every((a) => a.href.startsWith("https://"))), await detail.innerText());
  check("the anecdote tab stays selected while browsing its cards", await page.locator("#history-tab-anecdotes").getAttribute("aria-selected") === "true");
  await detail.locator('[data-person="libai"]').click();
  check("a person chip opens that person through selectPerson", await page.locator("#history-tab-people").getAttribute("aria-selected") === "true" && (await page.locator(".history-detail:not(.history-search-detail) h3").first().innerText()) === "李白");
  const relations = page.locator(".history-relations button");
  check("person relations render as chips with type and resolved names", await relations.count() === 2 && (await relations.nth(0).innerText()) === "交游 · 杜甫" && (await relations.nth(1).innerText()) === "师承 · " + song.name + " · 苏轼"
    && (await page.locator(".history-relations").innerText()).includes("夹具：同代交游关系。"), await page.locator(".history-relations").innerText());
  await relations.nth(0).click();
  check("a same-era relation chip opens the related person", (await page.locator(".history-detail:not(.history-search-detail) h3").first().innerText()) === "杜甫", await page.locator(".history-detail:not(.history-search-detail) h3").first().innerText());
  // Real data now carries relations for some Tang people, so prove the honest empty state on a person who has none.
  await page.locator('[data-person="guo-ziyi"]').click();
  check("people without relations must not show an empty 关系 section", await page.locator(".history-relations").count() === 0 && await page.locator(".history-detail h4", { hasText: "关系" }).count() === 0, await page.locator(".history-detail:not(.history-search-detail)").innerText());
  await page.locator('[data-person="libai"]').click();
  await page.locator(".history-relations button").nth(1).click();
  check("a cross-era relation chip switches era and opens the person", (await page.locator(".history-title").innerText()).includes(song.name) && await page.locator("#history-tab-people").getAttribute("aria-selected") === "true"
    && (await page.locator(".history-detail:not(.history-search-detail) h3").first().innerText()) === "苏轼");
  await page.locator("#history-search").fill("铁杵成针");
  const result = page.locator(".history-search-result");
  check("global search finds the anecdote through its alias with the 典故 type", await result.count() >= 1 && (await result.first().innerText()).includes("典故") && (await result.first().innerText()).includes("铁杵磨成针（夹具）"), await result.first().innerText());
  await page.locator("#history-search").focus();
  await page.keyboard.press("Enter");
  check("opening the search result lands on the 典故 tab with the sourced detail", await page.locator("#history-tab-anecdotes").getAttribute("aria-selected") === "true"
    && (await page.locator(".history-detail:not(.history-search-detail)").innerText()).includes("铁杵磨成针（夹具）") && await page.locator("#history-search").inputValue() === "");
  await page.locator("#history-search").fill("科举教育");
  check("cross-era topics are indexed as 专题 and match each spanned era", (await page.locator(".history-search-result").first().innerText()).includes("专题")
    && await page.locator("#history-search-era").selectOption("northern-song-liao") instanceof Object && (await page.locator(".history-search-result").first().innerText()).includes("科举教育（夹具）"));
  await page.locator("#history-search-era").selectOption("all");
  await page.keyboard.press("Escape");
  await page.locator('[data-tab="anecdotes"]').click();
  await page.locator("[data-anecdote]").click();
  await page.screenshot({ type: "png", path: path.join(OUT, "anecdotes-tab.png") });
  await page.locator('[data-tab="people"]').click();
  await page.locator('[data-person="libai"]').click();
  await page.locator(".history-relations").scrollIntoViewIfNeeded();
  await page.screenshot({ type: "png", path: path.join(OUT, "person-relations.png") });
  check("no console errors or failed resources", errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
} catch (error) { failure = String(error?.stack || error); console.error(failure); process.exitCode = 1; }
finally {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, failure ? "history-anecdotes-red.json" : "history-anecdotes-report.json"), JSON.stringify({ failure, assertions: results.length, passed: results.filter((r) => r.pass).length, consoleErrors: errors, failedRequests, results }, null, 2) + "\n");
  await browser?.close(); server.kill("SIGTERM");
}

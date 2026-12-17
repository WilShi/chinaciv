// Civilization Scroll: sourced history, people, literature and accessible reading.
import { loadHistoryData, loadHistoryAliases } from "./data.js";
import { createHistoryIndex, searchHistory, TYPE_LABELS } from "./search.js";
import { createSpeech } from "./speech.js";
import { createAmbience } from "./ambience.js";
import { createHistoryLayer } from "./mapLayer.js";
import { project } from "./geo.js";
import { esc } from "../../format.js";
import { GAME_TYPES, makeRng, buildBank, generateQuestion, checkOrder, loadProgress, saveProgress, recordResult } from "./games.js";
import { computeCoverage, eventTimeline, routePoints, TRANSPORT_ROUTES, transportRoute } from "./coverage.js";

const MODE = "history", CSS_HREF = new URL("../../../css/history.css", import.meta.url).href;
function injectCss() {
  if (document.getElementById("history-css")) return Promise.resolve();
  const link = document.createElement("link");
  link.id = "history-css"; link.rel = "stylesheet"; link.href = CSS_HREF;
  const done = new Promise((resolve) => { link.onload = link.onerror = () => resolve(); setTimeout(resolve, 1500); });
  document.head.appendChild(link); return done;
}

export async function install(app) {
  await injectCss();
  const speech = createSpeech(), ambience = createAmbience();
  const v = { data: null, era: null, eraIndex: 0, tab: "era", level: "child", peopleQuery: "", peopleCategory: "all", libraryCollectionId: null, libraryWorkId: null, searchIndex: [], searchQuery: "", searchType: "all", searchEra: "all", searchActiveIndex: -1, searchResultId: null, eventId: null, personId: null, anecdoteId: null, workId: null, dock: null, selectedLocationIds: new Set(), line: -1, error: null, speechError: speech.supported() ? null : "当前浏览器没有可用的朗读语音。请换用支持中文语音的浏览器，或直接阅读原文。" };
  const layer = createHistoryLayer(app, () => app.mode === MODE ? v : null);
  try {
    const aliases = await loadHistoryAliases();
    v.data = await loadHistoryData();
    v.searchIndex = createHistoryIndex(v.data, aliases);
    v.era = v.data.eras[0];
    v.libraryCollectionId = v.data.literature?.[0]?.id || null;
    v.selectedLocationIds = new Set(v.era.locations.map((l) => l.id));
  } catch (error) { v.error = String(error?.message || error); }
  v.game = { type: "author-work", question: null, answered: false, lastCorrect: null, orderPicks: [], seed: (Date.now() % 100000) + 1, progress: { played: 0, correct: 0, byType: {} } };
  try { v.game.progress = loadProgress(window.localStorage); } catch { /* storage unavailable */ }
  v.gameBank = v.data ? buildBank({ eras: v.data.eras, literature: v.data.literature }) : null;
  v.coverage = v.data ? computeCoverage(v.data) : null;
  v.route = null; v.timeline = { eventId: null, step: -1, playing: false, timer: null };
  function showRoute(kind, id) {
    v.route = { kind, id, points: routePoints(v.era, { kind, id }) };
    if (v.route.points.length) { const p = v.route.points[0]; flyLocation(p.id); }
    renderAll();
  }
  function clearRoute() { v.route = null; renderAll(); }
  function stopTimeline() { if (v.timeline.timer) { clearInterval(v.timeline.timer); v.timeline.timer = null; } v.timeline.playing = false; }
  function playTimeline(eventId) {
    stopTimeline();
    const ev = v.era.events.find((e) => e.id === eventId); if (!ev?.process?.length) return;
    v.timeline.eventId = eventId; v.timeline.step = 0; v.timeline.playing = true;
    const steps = eventTimeline(ev);
    const highlight = () => { const s = steps[v.timeline.step]; if (s?.locations?.length) { v.selectedLocationIds = new Set(s.locations); } renderAll(); };
    highlight();
    v.timeline.timer = setInterval(() => {
      if (v.timeline.step >= steps.length - 1) { stopTimeline(); renderDock(); return; }
      v.timeline.step += 1; highlight();
    }, app.reducedMotion ? 1600 : 1200);
  }
  function timelineStep(eventId, delta) {
    stopTimeline();
    const ev = v.era.events.find((e) => e.id === eventId); if (!ev?.process?.length) return;
    const steps = eventTimeline(ev);
    if (v.timeline.eventId !== eventId) v.timeline.step = 0; else v.timeline.step = Math.max(0, Math.min(steps.length - 1, v.timeline.step + delta));
    v.timeline.eventId = eventId;
    const s = steps[v.timeline.step]; if (s?.locations?.length) v.selectedLocationIds = new Set(s.locations);
    renderAll();
  }
  function newGameQuestion() {
    if (!v.gameBank) return;
    v.game.seed += 1;
    v.game.question = generateQuestion(v.game.type, v.gameBank, makeRng(v.game.seed));
    v.game.answered = false; v.game.lastCorrect = null; v.game.orderPicks = [];
  }
  function answerGame(choiceIndex) {
    const q = v.game.question; if (!q || v.game.answered) return;
    const correct = q.kind === "mcq" ? choiceIndex === q.correctIndex : null;
    v.game.answered = true; v.game.lastCorrect = correct;
    v.game.progress = recordResult(v.game.progress, v.game.type, correct);
    try { saveProgress(window.localStorage, v.game.progress); } catch { /* ignore */ }
    renderDock();
  }
  function pickOrder(id) {
    const q = v.game.question; if (!q || q.kind !== "order" || v.game.answered) return;
    if (v.game.orderPicks.includes(id)) return;
    v.game.orderPicks.push(id);
    if (v.game.orderPicks.length === q.correctOrder.length) {
      const res = checkOrder(q, v.game.orderPicks);
      v.game.answered = true; v.game.lastCorrect = res.correct;
      v.game.progress = recordResult(v.game.progress, v.game.type, res.correct);
      try { saveProgress(window.localStorage, v.game.progress); } catch { /* ignore */ }
    }
    renderDock();
  }
  function gameLink(link) {
    if (!link || !link.eraId) return;
    const idx = v.data.eras.findIndex((e) => e.id === link.eraId); if (idx < 0) return;
    setEra(idx);
    if (link.personId) selectPerson(link.personId);
    else if (link.eventId) selectEvent(link.eventId);
    else if (link.anecdoteId) selectAnecdote(link.anecdoteId);
    else if (link.locationId) selectLocation(link.locationId);
    else { v.tab = "era"; renderAll(); }
  }

  const source = (id) => v.era.sources.find((s) => s.id === id) || v.data.literature?.flatMap((c) => c.sources).find((s) => s.id === id);
  const event = () => v.era.events.find((e) => e.id === v.eventId);
  const person = () => v.era.people.find((p) => p.id === v.personId);
  const work = () => v.era.works.find((w) => w.id === v.workId);
  const currentWork = () => v.tab === "library" ? v.data.literature?.find((c) => c.id === v.libraryCollectionId)?.works.find((w) => w.id === v.libraryWorkId) : work();
  const author = (id) => v.era.people.find((p) => p.id === id);
  const anecdote = () => (v.era.anecdotes || []).find((a) => a.id === v.anecdoteId);
  // Relation targets are either a same-era person id or a cross-era "era-id/person-id" ref (validated in data.js).
  const relationTarget = (ref) => {
    const cross = /^([^/\s]+)\/([^/\s]+)$/.exec(String(ref || ""));
    if (!cross) { const same = v.era.people.find((p) => p.id === ref); return same ? { era: null, person: same } : null; }
    const targetEra = v.data.eras.find((item) => item.id === cross[1]);
    const person = targetEra?.people?.find((p) => p.id === cross[2]);
    return person ? { era: targetEra, person } : null;
  };
  const sourceLinks = (ids) => '<ul class="history-sources">' + ids.map((id) => {
    const s = source(id);
    return s ? '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a><small>' + esc(s.license) + (s.note ? ' · ' + esc(s.note) : "") + '</small></li>' : "";
  }).join("") + '</ul>';
  const flyLocation = (id) => {
    const location = v.era.locations.find((l) => l.id === id);
    if (!location) return;
    const [x, y] = project(location.coordinates[0], location.coordinates[1], app.data.world.projection);
    app.flyTo(x, y, Math.max(1.1, app.cam.scale), app.reducedMotion ? 0 : 350);
  };
  function selectLocation(id) {
    if (!id) { v.selectedLocationIds = new Set(v.era.locations.map((l) => l.id)); renderAll(); return; }
    v.selectedLocationIds = new Set([id]); flyLocation(id); renderAll();
  }
  function selectEvent(id) {
    v.eventId = id; v.tab = "era";
    const e = event(); if (e?.locations?.length) selectLocation(e.locations[0]); else renderAll();
  }
  function selectPerson(id) {
    v.personId = id; v.tab = "people";
    const p = person(); if (p?.locations?.length) selectLocation(p.locations[0]); else renderAll();
  }
  function selectAnecdote(id) { v.anecdoteId = id; v.tab = "anecdotes"; renderAll(); }
  function selectWork(id) {
    speech.cancel(); v.line = -1; v.speechError = speech.supported() ? null : "当前浏览器没有可用的朗读语音。请换用支持中文语音的浏览器，或直接阅读原文。"; v.workId = id; v.tab = "works";
    const w = work(); if (w?.locations?.length) selectLocation(w.locations[0]); else renderAll();
  }
  function setEra(index) {
    speech.cancel(); stopTimeline(); v.route = null; v.timeline.eventId = null; v.timeline.step = -1; v.eraIndex = Math.max(0, Math.min(v.data.eras.length - 1, index));
    v.era = v.data.eras[v.eraIndex]; v.eventId = null; v.personId = null; v.anecdoteId = null; v.workId = null; v.line = -1; v.peopleQuery = ""; v.peopleCategory = "all"; v.searchQuery = ""; v.searchResultId = null;
    v.selectedLocationIds = new Set(v.era.locations.map((l) => l.id));
    v.eraChangedAt = performance.now();
    flyToEra();
    renderAll();
  }
  function mapMarkup() {
    const map = v.era.map;
    return '<figure class="history-map">'
      + (map.src === "schematic" ? '<div class="history-schematic">本时代暂未提供可公开核验的历史边界图，主地图只展示地点，不虚构疆域。</div>' : '<button type="button" class="history-map-open" data-map-full aria-label="放大查看 ' + esc(v.era.name) + ' 历史地图"><img src="' + esc(map.src) + '" alt="' + esc(map.alt) + '" loading="lazy"></button>')
      + '<figcaption>' + esc(map.caption) + '</figcaption><small class="history-credit">' + esc(map.credit) + '</small></figure>';
  }
  function narrativeMarkup(e) {
    if (!e?.background && !e?.process?.length) return "";
    return '<div class="history-narrative">'
      + (e.background ? '<h4>背景</h4><p>' + esc(e.background) + '</p>' : "")
      + (e.causes?.length ? '<h4>起因与长期条件</h4><ul>' + e.causes.map((x) => '<li>' + esc(x) + '</li>').join("") + '</ul>' : "")
      + (e.process?.length ? '<h4>发展过程</h4><ol class="history-process">' + e.process.map((s) => '<li><small>' + esc(s.dateLabel) + '</small><b>' + esc(s.title) + '</b><p>' + esc(s.detail) + '</p></li>').join("") + '</ol>' : "")
      + (e.turningPoints?.length ? '<h4>关键转折</h4><ul>' + e.turningPoints.map((x) => '<li>' + esc(x) + '</li>').join("") + '</ul>' : "")
      + (e.outcomes?.length ? '<h4>结果</h4><ul>' + e.outcomes.map((x) => '<li>' + esc(x) + '</li>').join("") + '</ul>' : "")
      + (e.longTermImpact ? '<h4>长期影响</h4><p>' + esc(e.longTermImpact) + '</p>' : "")
      + (e.differentAccounts?.length ? '<h4>不同史料与解释</h4>' + e.differentAccounts.map((a) => '<p><b>' + esc(a.label || "另一种叙述") + '</b>：' + esc(a.detail) + '</p>').join("") : "") + '</div>';
  }
  function eraBody() {
    const e = event();
    return '<p class="history-summary">' + esc(v.era.summary[v.level]) + '</p>'
      + '<div class="history-level" role="group" aria-label="阅读深度"><button type="button" data-level="child" aria-pressed="' + (v.level === "child") + '">简明阅读</button><button type="button" data-level="adult" aria-pressed="' + (v.level === "adult") + '">探究阅读</button></div>'
      + '<h3>关键事件</h3><div class="history-cards">' + v.era.events.map((x) => '<button type="button" class="history-card' + (v.eventId === x.id ? " on" : "") + '" data-event="' + x.id + '"><b>' + esc(x.title) + '</b><span>' + esc(x.dateLabel) + '</span><p>' + esc(x.summary) + '</p></button>').join("") + '</div>'
      + (e ? '<section class="history-detail"><h3>' + esc(e.title) + '</h3><p>' + esc(e.summary) + '</p>' + (e.detail ? '<p>' + esc(e.detail) + '</p>' : "") + narrativeMarkup(e) + routeAndTimelineMarkup(e) + '<h4>史料与解释边界</h4>' + sourceLinks(e.sources) + '</section>' : "");
  }
  const categoriesFor = (p) => p.categories?.length ? p.categories : String(p.roles || "其他").split(/[、，,·]/).map((s) => s.trim()).filter(Boolean);
  function peopleBody() {
    const p = person(), query = v.peopleQuery.trim().toLowerCase();
    const allCategories = [...new Set(v.era.people.flatMap(categoriesFor))].sort((a, b) => a.localeCompare(b, "zh-CN"));
    const filtered = v.era.people.filter((x) => {
      const categories = categoriesFor(x);
      return (v.peopleCategory === "all" || categories.includes(v.peopleCategory))
        && (!query || [x.name, x.roles, x.summary, ...categories].join(" ").toLowerCase().includes(query));
    });
    return '<div class="history-people-tools"><input id="history-people-search" type="search" value="' + esc(v.peopleQuery) + '" placeholder="搜索人物、身份或贡献" aria-label="搜索历史人物"><select id="history-people-category" aria-label="按人物领域筛选"><option value="all">全部领域</option>'
      + allCategories.map((c) => '<option value="' + esc(c) + '"' + (v.peopleCategory === c ? " selected" : "") + '>' + esc(c) + '</option>').join("") + '</select><small>显示 ' + filtered.length + ' / ' + v.era.people.length + ' 人</small></div>'
      + '<div class="history-cards">' + (filtered.length ? filtered.map((x) => '<button type="button" class="history-card' + (v.personId === x.id ? " on" : "") + '" data-person="' + x.id + '"><b>' + esc(x.name) + '</b><span>' + esc(x.lifespan) + ' · ' + esc(x.roles) + '</span><p>' + esc(x.summary) + '</p></button>').join("") : '<p class="history-muted">没有符合当前搜索或领域筛选的人物，请调整条件。</p>') + '</div>'
      + (p ? '<section class="history-detail"><h3>' + esc(p.name) + '</h3><p>' + esc(p.summary) + '</p><h4>代表作品</h4><div class="history-work-links">' + (p.works || []).map((id) => {
        const w = v.era.works.find((x) => x.id === id);
        return w ? '<button type="button" class="history-link" data-work="' + id + '">' + esc(w.title) + '</button>' : "";
      }).join("") + '</div>' + (p.locations?.length ? '<div class="history-route-tools"><button type="button" class="history-btn history-btn-ghost" data-route-person="' + p.id + '">在地图显示行旅地点</button>' + (v.route?.kind === "person" && v.route.id === p.id ? '<button type="button" class="history-btn history-btn-ghost" data-route-clear>清除路线</button>' : '') + '</div>' : '') + relationsMarkup(p) + '<h4>人物资料</h4>' + sourceLinks(p.sources) + '</section>' : "");
  }
  function relationsMarkup(p) {
    if (!p.relations?.length) return "";
    return '<h4>关系</h4><ul class="history-relations">' + p.relations.map((r) => {
      const target = relationTarget(r.with);
      const name = target ? (target.era ? esc(target.era.name) + ' · ' : "") + esc(target.person.name) : esc(r.with);
      const attrs = target ? ' data-relation-person="' + esc(target.person.id) + '"' + (target.era ? ' data-relation-era="' + esc(target.era.id) + '"' : "") : "";
      return '<li><button type="button" class="history-link"' + attrs + ' title="' + esc(r.note || "") + '">' + esc(r.type) + ' · ' + name + '</button>' + (r.note ? '<small>' + esc(r.note) + '</small>' : "") + '</li>';
    }).join("") + '</ul>';
  }
  function anecdotesBody() {
    const a = anecdote(), rows = v.era.anecdotes || [];
    const chips = (ids, collection, attribute, labelOf) => '<div class="history-chips">' + ids.map((id) => {
      const row = (v.era[collection] || []).find((x) => x.id === id);
      return row ? '<button type="button" class="history-link" ' + attribute + '="' + esc(id) + '">' + esc(labelOf(row)) + '</button>' : "";
    }).join("") + '</div>';
    return (rows.length ? '<div class="history-cards">' + rows.map((x) => '<button type="button" class="history-card' + (v.anecdoteId === x.id ? " on" : "") + '" data-anecdote="' + esc(x.id) + '"><b>' + esc(x.title) + '</b><span>原始出处：' + esc(x.origin) + '</span><p>' + esc(x.summary) + '</p></button>').join("") + '</div>'
      : '<div class="history-no-results history-anecdotes-empty"><h3>当前知识库尚未收录典故</h3><p>未收录不代表这个时代没有典故，只是尚未完成来源核验。这里不会自动生成未经核验的故事；可以切换其他时代，或使用上方搜索查找已收录内容。</p></div>')
      + (a ? '<section class="history-detail"><h3>' + esc(a.title) + '</h3><dl class="history-anecdote-origin"><dt>原始出处</dt><dd>' + esc(a.origin) + '</dd></dl><p>' + esc(a.summary) + '</p>' + (a.detail ? '<p>' + esc(a.detail) + '</p>' : "")
        + (a.people?.length ? '<h4>相关人物</h4>' + chips(a.people, "people", "data-person", (x) => x.name) : "")
        + (a.events?.length ? '<h4>相关事件</h4>' + chips(a.events, "events", "data-event", (x) => x.title) : "")
        + '<h4>来源</h4>' + sourceLinks(a.sources) + '</section>' : "");
  }
  function readingMarkup(w) {
    if (!w.text) return '<p class="history-muted">这是一项文献/成果条目，原文与背景请通过来源继续阅读。</p>';
    const lines = w.text.split("\n");
    return '<div class="history-reading"><ol id="history-lines" class="history-lines">' + lines.map((line, i) => '<li data-line="' + i + '" class="' + (v.line === i ? "on" : "") + '">' + esc(line) + '</li>').join("") + '</ol>'
      + '<div class="history-audio" role="group" aria-label="朗读控制">'
      + (!speech.supported() ? '<button type="button" class="history-btn" disabled aria-disabled="true" title="' + esc(v.speechError) + '">无可用朗读语音</button>' : speech.state === "speaking" ? '<button type="button" class="history-btn" data-act="pause">暂停朗读</button>' : speech.state === "paused" ? '<button type="button" class="history-btn" data-act="resume">继续朗读</button>' : '<button type="button" class="history-btn" data-act="read">朗读全文</button>')
      + (speech.state !== "idle" ? '<button type="button" class="history-btn history-btn-ghost" data-act="cancel">停止</button>' : "")
      + '</div><small class="history-muted">' + esc(v.speechError || "现代普通话合成朗读，不是古音复原；不自动播放。") + '</small></div>';
  }
  function worksBody() {
    const w = work();
    return '<div class="history-cards">' + v.era.works.map((x) => '<button type="button" class="history-card' + (v.workId === x.id ? " on" : "") + '" data-work="' + x.id + '"><b>' + esc(x.title) + '</b><span>' + esc(author(x.authorId)?.name || x.kind) + '</span><p>' + esc(x.summary) + '</p></button>').join("") + '</div>'
      + (w ? '<section class="history-detail"><h3>' + esc(w.title) + '</h3><p>' + esc(w.summary) + '</p>' + readingMarkup(w)
        + (w.background ? '<h4>背景与版本</h4><p>' + esc(w.background) + '</p>' : "")
        + (w.notes?.length ? '<h4>简明注释</h4><ul>' + w.notes.map((n) => '<li>' + esc(n) + '</li>').join("") + '</ul>' : "")
        + (w.questions?.length ? '<h4>想一想</h4><ol>' + w.questions.map((q) => '<li>' + esc(q) + '</li>').join("") + '</ol>' : "")
        + (w.reading?.notes?.length ? '<h4>朗读提示</h4><ul>' + w.reading.notes.map((n) => '<li>' + esc(n) + '</li>').join("") + '</ul>' : "")
        + '<h4>原文与来源</h4>' + sourceLinks(w.sources) + '</section>' : "");
  }
  function selectLiteratureWork(collectionId, workId) {
    speech.cancel(); v.line = -1; v.libraryCollectionId = collectionId; v.libraryWorkId = workId; v.tab = "library";
    const w = currentWork();
    if (w?.locations?.length && v.era.locations.some((l) => l.id === w.locations[0])) selectLocation(w.locations[0]); else renderAll();
  }
  const NOTE_LABELS = { edition: "底本", sourcePage: "固定底本页", variants: "异文", upstreamAnnotations: "原注", titleVariants: "题名异文", authorVariants: "署名异文", sourceRefs: "其他来源", otherSourceTemplates: "其他模板", collation: "互校", alternateText: "另本", source: "来源", similarity: "相似度", note: "说明", title: "题名", authorName: "作者", text: "原文", requestedCatalogLink: "目录链接" };
  function noteValue(value, key = "") {
    if (value == null || value === false || value === "") return "";
    if (Array.isArray(value)) return value.length ? '<ul>' + value.map((v) => '<li>' + noteValue(v) + '</li>').join("") + '</ul>' : "";
    if (typeof value === "object") return '<dl>' + Object.entries(value).map(([k, v]) => '<dt>' + esc(NOTE_LABELS[k] || k) + '</dt><dd>' + noteValue(v, k) + '</dd>').join("") + '</dl>';
    if (key === "sourcePage" && /^https:\/\//.test(value)) return '<a href="' + esc(value) + '" target="_blank" rel="noopener">查看固定底本页</a>';
    return esc(String(value));
  }
  function libraryBody() {
    const collection = v.data.literature?.find((c) => c.id === v.libraryCollectionId);
    if (!collection) return '<p class="history-muted">文库正在建设中。</p>';
    const w = currentWork();
    return '<div class="history-library-tools"><select id="history-library-collection" aria-label="选择文集">' + v.data.literature.map((c) => '<option value="' + c.id + '"' + (c.id === collection.id ? " selected" : "") + '>' + esc(c.title) + '（' + c.works.length + '）</option>').join("") + '</select><small>' + esc(collection.version) + '</small></div>'
      + '<div class="history-cards">' + collection.works.map((x) => '<button type="button" class="history-card' + (v.libraryWorkId === x.id ? " on" : "") + '" data-literature-work="' + x.id + '"><b>' + esc(x.title) + '</b><span>' + esc(x.authorName || x.section || x.kind) + '</span><p>' + esc(x.summary) + '</p></button>').join("") + '</div>'
      + (w ? '<section class="history-detail"><h3>' + esc(w.title) + '</h3><p>' + esc(w.summary) + '</p>' + readingMarkup(w)
        + (w.background ? '<h4>背景与版本</h4><p>' + esc(w.background) + '</p>' : "")
        + (w.notes ? '<h4>版本与校记</h4>' + noteValue(w.notes) : "")
        + (w.questions?.length ? '<h4>想一想</h4><ol>' + w.questions.map((q) => '<li>' + esc(q) + '</li>').join("") + '</ol>' : "")
        + '<h4>原文与来源</h4>' + sourceLinks(w.sources) + '</section>' : "");
  }
  function searchBody() {
    const results = searchHistory(v.searchIndex, v.searchQuery, { type: v.searchType, era: v.searchEra });
    if (!results.length) return '<div class="history-no-results"><h3>当前知识库尚未收录</h3><p>未收录不代表这个人物、事件或事物不存在。这里不会自动生成未经核验的答案。</p><p>可以尝试更短的名称、别名，或切换类型与时代筛选。</p></div>';
    return '<div class="history-search-meta">找到 ' + results.length + ' 条相关结果，点击可进入详情与地图。</div><div class="history-cards">' + results.map((e, index) => '<button type="button" class="history-card history-search-result' + (v.searchActiveIndex === index ? ' on' : '') + '" data-search-id="' + esc(e.id) + '"><b>' + esc(e.title) + '</b><span>' + esc(e.typeLabel) + ' · ' + esc(e.eraName) + ' · ' + esc(e.dateLabel) + '</span><p>' + esc(e.summary) + '</p><small>' + (e.locationIds.length ? '含相关地点 · ' : '') + e.sources.length + ' 个来源' + (e.certainty === 'approximate' ? ' · 含约年/争议/传统说明' : '') + '</small></button>').join("") + '</div>';
  }
  function searchResultDetail() {
    const e = v.searchIndex.find((item) => item.id === v.searchResultId);
    if (!e) return "";
    return '<section class="history-detail history-search-detail"><small>' + esc(e.typeLabel) + ' · ' + esc(e.eraName) + ' · ' + esc(e.dateLabel) + '</small><h3>' + esc(e.title) + '</h3>' + (e.origin ? '<p><b>原始出处：</b>' + esc(e.origin) + '</p>' : '') + (e.authorName ? '<p><b>作者：</b>' + esc(e.authorName) + '</p>' : '') + (e.collectionTitle ? '<p><b>文集：</b>' + esc(e.collectionTitle) + '</p>' : '') + '<p>' + esc(e.summary) + '</p>' + (e.detail !== e.summary ? '<p>' + esc(e.detail) + '</p>' : '') + (e.type === "event" ? narrativeMarkup(v.era.events.find((x) => x.id === e.refId)) : "") + (e.sources.length ? '<h4>来源</h4>' + sourceLinks(e.sources) : '') + '</section>';
  }
  function openSearchResult(id) {
    const e = v.searchIndex.find((item) => item.id === id);
    if (!e) return;
    setEra(v.data.eras.findIndex((era) => era.id === e.eraIds[0]));
    v.searchActiveIndex = -1; v.searchResultId = id;
    if (e.type === "person") selectPerson(e.refId);
    else if (e.type === "event") selectEvent(e.refId);
    else if (e.type === "anecdote") selectAnecdote(e.refId);
    else if (e.type === "work" && e.collectionId) selectLiteratureWork(e.collectionId, e.refId.split(":").at(-1));
    else if (e.type === "work") selectWork(e.refId);
    else {
      v.tab = "era";
      v.selectedLocationIds = new Set(e.locationIds.length ? e.locationIds : v.era.locations.map((l) => l.id));
      if (e.locationIds.length) flyLocation(e.locationIds[0]);
      renderAll();
    }
    renderAll();
    const detail = v.dock?.querySelector(".history-search-detail"), body = v.dock?.querySelector(".history-body");
    if (detail && body) { body.scrollTop = 0; v.dock.scrollTop = Math.max(0, detail.offsetTop - v.dock.offsetTop - 8); }
  }
  function sourcesBody() {
    return '<h3>地图与内容来源</h3><p class="history-muted">来源用于事实核对与继续阅读；网页、古籍转录、图片和现代解释分别标注许可。未通过来源与许可审查的内容不会进入产品。</p>' + sourceLinks(v.era.sources.map((s) => s.id))
      + '<h4>历史地图署名</h4><p>' + esc(v.era.map.credit) + '</p><p><a href="' + esc(v.era.map.link) + '" target="_blank" rel="noopener">查看原图与许可</a></p>';
  }
  function gamesBody() {
    if (!v.gameBank) return '<p class="history-muted">史料数据尚未加载，无法生成学习游戏。</p>';
    const g = v.game, q = g.question;
    const typeButtons = GAME_TYPES.map((t) => '<button type="button" class="history-game-type' + (g.type === t.id ? " on" : "") + '" data-game-type="' + t.id + '" aria-pressed="' + (g.type === t.id) + '">' + esc(t.label) + '<small>' + esc(t.desc) + '</small></button>').join("");
    const p = g.progress, t = p.byType[g.type] || { played: 0, correct: 0 };
    const progressLine = '<p class="history-game-progress" aria-live="polite">本地进度：共答 ' + p.played + ' 题，答对 ' + p.correct + ' 题；本类已答 ' + t.played + ' 题，对 ' + t.correct + ' 题。<button type="button" class="history-link" data-game-reset>清空进度</button></p>';
    if (!q) return '<div class="history-games"><h3>学习游戏</h3><p class="history-muted">题目全部来自已核验的史料与文学底本，答错会给出解释与来源。进度只保存在本机，不收集任何账号或行为数据。</p><div class="history-game-types" role="group" aria-label="选择游戏类型">' + typeButtons + '</div>' + progressLine + '<button type="button" class="history-btn" data-game-start>开始答题</button></div>';
    let body = '<div class="history-games"><h3>学习游戏 · ' + esc(GAME_TYPES.find((x) => x.id === g.type).label) + '</h3><div class="history-game-types" role="group" aria-label="选择游戏类型">' + typeButtons + '</div>' + progressLine;
    body += '<section class="history-game-question" aria-live="polite"><p class="history-game-prompt">' + esc(q.prompt) + '</p>' + (q.hint ? '<p class="history-muted">' + esc(q.hint) + '</p>' : "");
    if (q.kind === "mcq") {
      body += '<div class="history-game-choices" role="group" aria-label="答案选项">' + q.choices.map((c, i) => {
        let cls = "history-game-choice";
        if (g.answered) { if (i === q.correctIndex) cls += " correct"; else if (i === g.chosenIndex) cls += " wrong"; }
        return '<button type="button" class="' + cls + '" data-game-choice="' + i + '"' + (g.answered ? " disabled" : "") + '>' + esc(c) + '</button>';
      }).join("") + '</div>';
    } else if (q.kind === "order") {
      const picked = g.orderPicks;
      body += '<p class="history-muted">已选顺序：' + (picked.length ? picked.map((id, i) => (i + 1) + ". " + esc(q.items.find((x) => x.id === id).label)).join("；") : "（尚未选择）") + '</p>';
      body += '<div class="history-game-choices" role="group" aria-label="事件排序">' + q.items.map((it) => '<button type="button" class="history-game-choice' + (picked.includes(it.id) ? " picked" : "") + '" data-game-order="' + esc(it.id) + '"' + (g.answered || picked.includes(it.id) ? " disabled" : "") + '>' + esc(it.label) + '</button>').join("") + '</div>';
    }
    if (g.answered) {
      body += '<div class="history-game-result ' + (g.lastCorrect ? "ok" : "no") + '" role="status"><b>' + (g.lastCorrect ? "答对了！" : "再想想——正确答案已标出。") + '</b><p>' + esc(q.explanation) + '</p>' + (q.sources?.length ? '<h4>来源</h4><ul class="history-sources">' + q.sources.map((s) => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a><small>' + esc(s.license || "") + '</small></li>').join("") + '</ul>' : "") + '<div class="history-game-actions"><button type="button" class="history-btn" data-game-next>下一题</button><button type="button" class="history-btn history-btn-ghost" data-game-replay>重玩本题</button>' + (q.link ? '<button type="button" class="history-btn history-btn-ghost" data-game-link>回到原文与地图</button>' : "") + '</div></div>';
    }
    body += '</section></div>';
    return body;
  }
  function coverageBody() {
    if (!v.coverage) return '<p class="history-muted">史料数据尚未加载。</p>';
    const c = v.coverage, t = c.totals;
    const head = '<tr><th>时代</th><th>人物</th><th>事件</th><th>详述</th><th>作品</th><th>典故</th><th>专题</th><th>来源</th><th>地点</th><th>说明</th></tr>';
    const rows = c.rows.map((r) => '<tr><td>' + esc(r.name) + '<small>' + esc(r.displayYears) + '</small></td><td>' + r.people + (r.approximatePeople ? '<small>含约年/不详 ' + r.approximatePeople + '</small>' : '') + '</td><td>' + r.events + '</td><td>' + r.detailedEvents + '</td><td>' + r.works + '</td><td>' + r.anecdotes + '</td><td>' + r.topics + '</td><td>' + r.sources + '</td><td>' + r.locations + '</td><td class="history-cov-notes">' + (r.schematicMap ? '<span class="history-cov-flag">地图为示意</span>' : '') + (r.disputedEvents ? '<span class="history-cov-flag">含史料争议 ' + r.disputedEvents + '</span>' : '') + (r.uncovered.anecdotes ? '<span class="history-cov-flag">典故未收录</span>' : '') + (r.uncovered.topics ? '<span class="history-cov-flag">专题未收录</span>' : '') + '</td></tr>').join("");
    const lit = c.literatureCollections.map((x) => '<li>' + esc(x.title) + '：' + x.works + ' 篇</li>').join("");
    return '<div class="history-coverage"><h3>覆盖面板</h3><p class="history-muted">公开各时代收录数量与边界：约年/生卒不详、史料争议、示意图与未收录范围如实标注，不以填充数字冒充覆盖。</p>'
      + '<div class="history-cov-totals">总计：人物 ' + t.people + ' · 事件 ' + t.events + '（详述 ' + t.detailedEvents + '）· 作品 ' + t.works + ' · 典故 ' + t.anecdotes + ' · 专题 ' + t.topics + ' · 来源 ' + t.sources + ' · 地点 ' + t.locations + '</div>'
      + '<div class="history-cov-tablewrap"><table class="history-cov-table"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>'
      + '<h4>交通网络（示意）</h4><div class="history-route-tools">' + TRANSPORT_ROUTES.map((r) => '<button type="button" class="history-btn history-btn-ghost" data-transport="' + r.id + '">' + esc(r.name) + '</button>').join("") + (v.route?.kind === "transport" ? '<button type="button" class="history-btn history-btn-ghost" data-route-clear>清除路线</button>' : '') + '</div><p class="history-muted">' + (v.route?.kind === "transport" ? esc(transportRoute(v.route.id)?.note || "") : "运河与丝路走向随时代变迁，地图以示意线标注，不虚构精确河道或疆域。") + '</p>'
      + '<h4>文学底本库</h4><ul>' + lit + '</ul>'
      + '<p class="history-muted">历史地图仅作学习示意，不虚构疆域；人物生卒年口径与史料争议见各时代条目。</p></div>';
  }
  function routeAndTimelineMarkup(e) {
    if (!e) return "";
    const steps = eventTimeline(e);
    let html = '<div class="history-route-tools"><button type="button" class="history-btn history-btn-ghost" data-route-event="' + e.id + '">在地图显示事件路线</button>';
    if (v.route?.kind === "event" && v.route.id === e.id) html += '<button type="button" class="history-btn history-btn-ghost" data-route-clear>清除路线</button>';
    html += '</div>';
    if (steps.length) {
      const active = v.timeline.eventId === e.id ? v.timeline.step : -1;
      html += '<div class="history-timeline-play"><button type="button" class="history-btn history-btn-ghost" data-timeline-play="' + e.id + '" aria-pressed="' + (v.timeline.playing && v.timeline.eventId === e.id) + '">' + (v.timeline.playing && v.timeline.eventId === e.id ? "暂停播放" : "逐步播放过程") + '</button><button type="button" class="history-btn history-btn-ghost" data-timeline-prev="' + e.id + '" aria-label="上一步">上一步</button><button type="button" class="history-btn history-btn-ghost" data-timeline-next="' + e.id + '" aria-label="下一步">下一步</button><small>' + (active >= 0 ? "第 " + (active + 1) + " / " + steps.length + " 步" : "共 " + steps.length + " 步") + '</small></div>';
      html += '<ol class="history-timeline-steps">' + steps.map((s, i) => '<li class="' + (i === active ? "on" : "") + '"><small>' + esc(s.dateLabel) + '</small><b>' + esc(s.title) + '</b></li>').join("") + '</ol>';
    }
    return html;
  }
  function renderDock() {
    if (!v.dock) return;
    if (v.error) { v.dock.innerHTML = '<div class="history-error"><h2>史料内容暂时无法加载</h2><p>' + esc(v.error) + '</p><p>为避免展示未核验内容，本模式已停止渲染。</p></div>'; return; }
    const body = v.searchQuery.trim() ? searchBody() : (v.tab === "era" ? eraBody() : v.tab === "people" ? peopleBody() : v.tab === "works" ? worksBody() : v.tab === "anecdotes" ? anecdotesBody() : v.tab === "library" ? libraryBody() : v.tab === "games" ? gamesBody() : v.tab === "coverage" ? coverageBody() : sourcesBody());
    const tabs = [["era", "时代"], ["people", "人物"], ["works", "作品"], ["anecdotes", "典故"], ...(v.data.literature?.length ? [["library", "文库"]] : []), ["games", "学习游戏"], ["coverage", "覆盖面板"], ["sources", "来源"]];
    v.dock.innerHTML = '<header class="history-head"><div class="history-title"><b>文明长卷</b><span>' + esc(v.era.name) + ' · ' + esc(v.era.displayYears) + '</span></div>'
      + '<label class="history-timeline">时间轴<input id="history-timeline" type="range" min="0" max="' + (v.data.eras.length - 1) + '" step="1" value="' + v.eraIndex + '" aria-label="选择历史时代"' + (v.data.eras.length === 1 ? " disabled" : "") + '></label>'
      + '<div class="history-era-nav"><button type="button" class="history-btn history-btn-ghost" data-act="prev"' + (v.eraIndex === 0 ? " disabled" : "") + '>上一时代</button><button type="button" class="history-btn history-btn-ghost" data-act="next"' + (v.eraIndex === v.data.eras.length - 1 ? " disabled" : "") + '>下一时代</button></div>'
      + '<div class="history-global-search"><input id="history-search" type="search" value="' + esc(v.searchQuery) + '" placeholder="搜索人物、事件、典故、作品、地点或专题" aria-label="搜索全部历史内容"><div class="history-search-filters"><select id="history-search-type" aria-label="搜索类型"><option value="all">全部类型</option>'
      + Object.entries(TYPE_LABELS).filter(([type]) => type !== "era").map(([type, label]) => '<option value="' + type + '"' + (v.searchType === type ? " selected" : "") + '>' + label + '</option>').join("") + '</select><select id="history-search-era" aria-label="搜索时代"><option value="all">全部时代</option>'
      + v.data.eras.map((era) => '<option value="' + era.id + '"' + (v.searchEra === era.id ? " selected" : "") + '>' + esc(era.name) + '</option>').join("") + '</select></div></div></header>'
      + '<nav class="history-tabs" role="tablist" aria-label="历史内容">' + tabs.map(([id, label]) => '<button type="button" role="tab" id="history-tab-' + id + '" aria-selected="' + (v.tab === id) + '" aria-controls="history-panel" data-tab="' + id + '">' + label + '</button>').join("") + '</nav>'
      + '<div class="history-body" id="history-panel" role="tabpanel" aria-labelledby="history-tab-' + v.tab + '">' + mapMarkup() + body + searchResultDetail() + '</div>'
      + '<footer class="history-foot"><p>史实、估计、传统叙述与许可分别标注；历史边界仅作学习示意。</p><button type="button" class="history-btn history-btn-ghost" data-act="music" aria-pressed="' + ambience.enabled + '">' + (ambience.enabled ? "配乐开" : "配乐关") + '</button></footer>';
    v.dock.onclick = onDockClick;
  }
  function onDockClick(e) {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.searchId) { openSearchResult(b.dataset.searchId); return; }
    if (b.hasAttribute("data-map-full")) { openMapLightbox(); return; }
    if (b.dataset.tab) { v.tab = b.dataset.tab; v.searchQuery = ""; speech.cancel(); renderDock(); return; }
    if (b.dataset.gameType) { v.game.type = b.dataset.gameType; v.game.question = null; v.game.answered = false; v.game.orderPicks = []; renderDock(); return; }
    if (b.hasAttribute("data-game-start") || b.hasAttribute("data-game-next")) { newGameQuestion(); renderDock(); return; }
    if (b.hasAttribute("data-game-replay")) { v.game.answered = false; v.game.lastCorrect = null; v.game.orderPicks = []; renderDock(); return; }
    if (b.hasAttribute("data-game-reset")) { v.game.progress = { played: 0, correct: 0, byType: {} }; try { saveProgress(window.localStorage, v.game.progress); } catch {} renderDock(); return; }
    if (b.hasAttribute("data-game-link")) { gameLink(v.game.question?.link); return; }
    if (b.dataset.gameChoice != null) { v.game.chosenIndex = +b.dataset.gameChoice; answerGame(+b.dataset.gameChoice); return; }
    if (b.dataset.gameOrder) { pickOrder(b.dataset.gameOrder); return; }
    if (b.dataset.transport) { const r = transportRoute(b.dataset.transport); if (r) { v.route = { kind: "transport", id: r.id, points: r.points }; renderAll(); } return; }
    if (b.dataset.routeEvent) { showRoute("event", b.dataset.routeEvent); return; }
    if (b.dataset.routePerson) { showRoute("person", b.dataset.routePerson); return; }
    if (b.hasAttribute("data-route-clear")) { clearRoute(); return; }
    if (b.dataset.timelinePlay) { if (v.timeline.playing && v.timeline.eventId === b.dataset.timelinePlay) { stopTimeline(); renderDock(); } else playTimeline(b.dataset.timelinePlay); return; }
    if (b.dataset.timelinePrev) { timelineStep(b.dataset.timelinePrev, -1); return; }
    if (b.dataset.timelineNext) { timelineStep(b.dataset.timelineNext, 1); return; }
    if (b.dataset.event) { selectEvent(b.dataset.event); return; }
    if (b.dataset.person) { selectPerson(b.dataset.person); return; }
    if (b.dataset.anecdote) { v.anecdoteId = b.dataset.anecdote; renderDock(); return; }
    if (b.dataset.relationPerson) {
      if (b.dataset.relationEra && b.dataset.relationEra !== v.era.id) setEra(v.data.eras.findIndex((era) => era.id === b.dataset.relationEra));
      selectPerson(b.dataset.relationPerson); return;
    }
    if (b.dataset.work) { selectWork(b.dataset.work); return; }
    if (b.dataset.literatureWork) { selectLiteratureWork(v.libraryCollectionId, b.dataset.literatureWork); return; }
    if (b.dataset.level) { v.level = b.dataset.level; renderDock(); return; }
    switch (b.dataset.act) {
      case "prev": setEra(v.eraIndex - 1); break;
      case "next": setEra(v.eraIndex + 1); break;
      case "read": speech.speak(currentWork(), { onLine: (index) => { v.line = index; v.dock.querySelectorAll("#history-lines li").forEach((li) => li.classList.toggle("on", +li.dataset.line === index)); }, onError: (error) => { v.speechError = "朗读暂时失败（" + error + "）。请检查中文语音，或直接阅读原文。"; renderDock(); } }); renderDock(); break;
      case "pause": speech.pause(); renderDock(); break;
      case "resume": speech.resume(); renderDock(); break;
      case "cancel": speech.cancel(); v.line = -1; renderDock(); break;
      case "music": ambience.toggle(); renderDock(); break;
    }
  }
  function onDockChange(e) {
    if (e.target.id === "history-timeline") setEra(+e.target.value);
    if (e.target.id === "history-people-category") { v.peopleCategory = e.target.value; renderDock(); }
    if (e.target.id === "history-search-type") { v.searchType = e.target.value; v.searchActiveIndex = -1; renderDock(); }
    if (e.target.id === "history-search-era") { v.searchEra = e.target.value; v.searchActiveIndex = -1; renderDock(); }
    if (e.target.id === "history-library-collection") { v.libraryCollectionId = e.target.value; v.libraryWorkId = null; speech.cancel(); renderDock(); }
  }
  function onDockInput(e) {
    if (!["history-people-search", "history-search"].includes(e.target.id)) return;
    const position = e.target.selectionStart;
    if (e.target.id === "history-search") { v.searchQuery = e.target.value; v.searchActiveIndex = -1; }
    else v.peopleQuery = e.target.value;
    renderDock();
    const input = v.dock.querySelector(e.target.id === "history-search" ? "#history-search" : "#history-people-search");
    input?.focus(); input?.setSelectionRange(position, position);
  }
  function onDockKeydown(e) {
    if (e.target.id !== "history-search") return;
    const results = searchHistory(v.searchIndex, v.searchQuery, { type: v.searchType, era: v.searchEra });
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!results.length) return;
      const delta = e.key === "ArrowDown" ? 1 : -1;
      v.searchActiveIndex = Math.max(0, Math.min(results.length - 1, v.searchActiveIndex + delta));
      renderDock();
      const input = v.dock.querySelector("#history-search"); input?.focus(); input?.setSelectionRange(input.value.length, input.value.length);
    } else if (e.key === "Enter" && results.length) {
      e.preventDefault(); openSearchResult(results[Math.max(0, v.searchActiveIndex)].id);
    } else if (e.key === "Escape") {
      e.preventDefault(); v.searchQuery = ""; v.searchActiveIndex = -1; renderDock();
    }
  }
  function onMapClick(e) {
    if (app.mode !== MODE || !v.era) return false;
    if (e.cell == null) return true;
    let nearest = null, best = 70;
    for (const location of v.era.locations) {
      const [x, y] = project(location.coordinates[0], location.coordinates[1], app.data.world.projection);
      const [cx, cy] = app.w.grid.cx(e.cell), dist = Math.hypot(x - cx, y - cy);
      if (dist < best) { best = dist; nearest = location; }
    }
    if (nearest) selectLocation(nearest.id);
    return true;
  }
  // --- Era historical-map panel: a large, clearly-labelled illustration of the era map shown over the
  // --- map area. It is NOT georeferenced onto the modern base map (see assets/history/ATTRIBUTION.md);
  // --- it is presented as the era's own sourced illustration with provenance, and is collapsible.
  v.mapPanelOpen = true; v.mapLightbox = null;
  function mapPanelEl() {
    if (!v.mapPanelEl) {
      const el = document.createElement("section");
      el.className = "history-map-panel"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "时代历史地图");
      document.body.appendChild(el); v.mapPanelEl = el;
      el.addEventListener("click", (ev) => {
        const b = ev.target.closest("button"); if (!b) return;
        if (b.hasAttribute("data-map-collapse")) { v.mapPanelOpen = !v.mapPanelOpen; renderMapPanel(); }
        else if (b.hasAttribute("data-map-full")) { openMapLightbox(); }
      });
    }
    return v.mapPanelEl;
  }
  function renderMapPanel() {
    const el = mapPanelEl(); if (!v.era) { el.hidden = true; return; }
    const map = v.era.map, hasMap = map.src !== "schematic";
    el.hidden = false; el.classList.toggle("collapsed", !v.mapPanelOpen);
    el.classList.toggle("schematic", !hasMap);
    const head = '<div class="history-map-panel-head"><b>' + esc(v.era.name) + '</b><span>' + esc(v.era.displayYears) + '</span>'
      + '<span class="history-map-panel-actions">'
      + (hasMap ? '<button type="button" class="history-btn history-btn-ghost" data-map-full aria-label="放大查看时代地图">放大</button>' : '')
      + '<button type="button" class="history-btn history-btn-ghost" data-map-collapse aria-expanded="' + v.mapPanelOpen + '" aria-label="' + (v.mapPanelOpen ? "收起时代地图" : "展开时代地图") + '">' + (v.mapPanelOpen ? "收起" : "展开") + '</button></span></div>';
    if (!v.mapPanelOpen) { el.innerHTML = head; return; }
    const body = hasMap
      ? '<button type="button" class="history-map-panel-img" data-map-full aria-label="放大查看 ' + esc(v.era.name) + ' 历史地图"><img src="' + esc(map.src) + '" alt="' + esc(map.alt) + '"></button>'
        + '<p class="history-map-panel-cap">' + esc(map.caption) + '</p>'
        + '<p class="history-map-panel-credit">' + esc(map.credit) + ' · <a href="' + esc(map.link) + '" target="_blank" rel="noopener">来源</a> · 示意，非配准</p>'
      : '<div class="history-map-panel-schematic"><b>本时代暂无可公开核验的历史疆域图。</b><p>主地图按现代坐标展示 ' + v.era.locations.length + ' 个相关地点作示意，不虚构疆域。可点选地点或查看事件路线。</p></div>';
    el.innerHTML = head + '<div class="history-map-panel-body">' + body + '</div>';
  }
  function openMapLightbox() {
    if (!v.era || v.era.map.src === "schematic") return;
    closeMapLightbox();
    const map = v.era.map;
    const lb = document.createElement("div");
    lb.className = "history-map-lightbox"; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", v.era.name + " 历史地图大图");
    lb.innerHTML = '<div class="history-map-lightbox-inner"><div class="history-map-lightbox-head"><b>' + esc(v.era.name) + ' · ' + esc(v.era.displayYears) + '</b><button type="button" class="history-btn" data-map-lb-close aria-label="关闭大图">关闭 ✕</button></div>'
      + '<img src="' + esc(map.src) + '" alt="' + esc(map.alt) + '">'
      + '<p class="history-map-panel-cap">' + esc(map.caption) + '</p>'
      + '<p class="history-map-panel-credit">' + esc(map.credit) + ' · <a href="' + esc(map.link) + '" target="_blank" rel="noopener">来源与许可</a> · 仅作示意，非地理配准，不用于精确疆域</p></div>';
    document.body.appendChild(lb); v.mapLightbox = lb;
    lb.addEventListener("click", (ev) => { if (ev.target === lb || ev.target.closest("[data-map-lb-close]")) closeMapLightbox(); });
    lb.querySelector("[data-map-lb-close]")?.focus();
  }
  function closeMapLightbox() { if (v.mapLightbox) { v.mapLightbox.remove(); v.mapLightbox = null; } }
  function eraCentroid() {
    const locs = v.era.locations; if (!locs.length) return null;
    let lon = 0, lat = 0; for (const l of locs) { lon += l.coordinates[0]; lat += l.coordinates[1]; }
    return [lon / locs.length, lat / locs.length];
  }
  function flyToEra() {
    const c = eraCentroid(); if (!c) return;
    const [x, y] = project(c[0], c[1], app.data.world.projection);
    app.flyTo(x, y, Math.max(1.15, Math.min(app.cam.scale, 2.2)), app.reducedMotion ? 0 : 600);
  }
  function renderAll() { app.requestDraw(); renderDock(); renderMapPanel(); }
  const offClick = app.on("mapclick", onMapClick);
  const offMode = app.on("mode", ({ name }) => { if (name !== MODE) { speech.cancel(); ambience.stop(); stopTimeline(); v.route = null; closeMapLightbox(); if (v.mapPanelEl) { v.mapPanelEl.remove(); v.mapPanelEl = null; } if (v.dock) { app.ui.undock("right"); v.dock = null; } } });
  app.registerMode(MODE, {
    enter() {
      v.dock = app.ui.dock("right", { width: app.isMobile() ? 0 : 430, label: "文明长卷 · 历史与文学" });
      v.dock.onchange = onDockChange; v.dock.oninput = onDockInput; v.dock.onkeydown = onDockKeydown; renderAll();
    },
    exit() { speech.cancel(); ambience.stop(); stopTimeline(); v.route = null; closeMapLightbox(); if (v.mapPanelEl) { v.mapPanelEl.remove(); v.mapPanelEl = null; } if (v.dock) { app.ui.undock("right"); v.dock = null; } app.requestDraw(); },
    onEscape() { if (v.mapLightbox) { closeMapLightbox(); return true; } if (v.searchQuery) { v.searchQuery = ""; renderDock(); return true; } return false; },
  });
  app.ui.addTopButton({ id: "btn-history", icon: "📜", label: "长卷", title: "文明长卷：历史、人物与诗歌", onClick: () => app.setMode(app.mode === MODE ? null : MODE) });
  return () => { offClick(); offMode(); speech.cancel(); ambience.stop(); closeMapLightbox(); if (v.mapPanelEl) { v.mapPanelEl.remove(); v.mapPanelEl = null; } layer.offs.forEach((off) => off()); };
}

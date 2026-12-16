// Civilization Scroll learning games: every question is generated from the sourced
// history/literature data, every answer carries an explanation and a source link.
// Pure logic (buildBank / generateQuestion / checkOrder) is unit-testable; the UI
// renderer lives in index.js. Progress is local-only (no accounts, no tracking).

export const GAME_TYPES = [
  { id: "author-work", label: "作者与作品", desc: "根据作品选作者" },
  { id: "person-era", label: "人物与时代", desc: "人物属于哪个时代" },
  { id: "event-order", label: "事件排序", desc: "按时间先后排列事件" },
  { id: "anecdote-source", label: "典故辨来源", desc: "典故出自哪部典籍" },
  { id: "poem-location", label: "诗句找地点", desc: "诗句涉及的地点" },
  { id: "feihualing", label: "飞花令", desc: "选出含指定字的诗句" },
  { id: "poetry-chain", label: "诗词接龙", desc: "末字接首字" },
  { id: "version", label: "版本辨析", desc: "辨别史料的不同记载" },
  { id: "map-treasure", label: "地图寻宝", desc: "按线索找地点" },
  { id: "detective", label: "历史小侦探", desc: "按线索猜人物" },
];

// Deterministic RNG (mulberry32) so a seed reproduces the same quiz.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(rng, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function sample(rng, arr, n, exclude = []) {
  const pool = arr.filter((x) => !exclude.includes(x));
  return shuffle(rng, pool).slice(0, n);
}
const stripPunct = (s) => String(s).replace(/[\s，。！？、；：""''（）《》〈〉「」『』·…—,.!?;:()"']/g, "");
const firstChar = (s) => stripPunct(s)[0] || "";
const lastChar = (s) => { const t = stripPunct(s); return t[t.length - 1] || ""; };

// Split a work text into non-empty lines (poetry lines / prose sentences).
export function workLines(work) {
  return String(work.text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
}

export function buildBank(data) {
  const eras = data.eras || [];
  const literature = data.literature || [];
  const eraName = (id) => eras.find((e) => e.id === id)?.name || id;
  const authors = [], personEra = [], events = [], anecdotes = [], poemLocations = [], lines = [], locations = [], versions = [];
  for (const era of eras) {
    for (const p of era.people || []) personEra.push({ name: p.name, eraId: era.id, eraName: era.name, summary: p.summary, lifespan: p.lifespan, roles: p.roles, categories: p.categories || [] });
    for (const e of era.events || []) {
      if (typeof e.start === "number") events.push({ id: e.id, title: e.title, start: e.start, dateLabel: e.dateLabel, eraId: era.id, eraName: era.name, summary: e.summary });
      if (e.differentAccounts?.length) versions.push({ id: e.id, title: e.title, eraId: era.id, accounts: e.differentAccounts.map((a) => a.detail).filter(Boolean), summary: e.summary, sources: e.sources || [] });
    }
    for (const a of era.anecdotes || []) anecdotes.push({ id: a.id, title: a.title, origin: a.origin, summary: a.summary, originalMeaning: a.originalMeaning, laterMeaning: a.laterMeaning, eraId: era.id, sources: a.sources || [] });
    for (const l of era.locations || []) locations.push({ id: l.id, name: l.name, modernName: l.modernName, eraId: era.id, eraName: era.name, note: l.note });
  }
  for (const c of literature) {
    const srcById = Object.fromEntries((c.sources || []).map((s) => [s.id, s]));
    for (const w of c.works || []) {
      const sources = (w.sources || []).map((id) => srcById[id]).filter(Boolean);
      if (w.authorName) authors.push({ title: w.title, authorName: w.authorName, eraId: w.eraId, summary: w.summary, kind: w.kind, collectionTitle: c.title, sources });
      const ls = workLines(w);
      for (const line of ls) lines.push({ text: line, title: w.title, authorName: w.authorName || "", collectionId: c.id, collectionTitle: c.title, sources });
      if (w.locations?.length && ls.length) {
        poemLocations.push({ title: w.title, authorName: w.authorName, line: ls[0], locationId: w.locations[0], eraId: w.eraId, sources });
      }
    }
  }
  // Resolve poem-location ids to names via era locations.
  const locById = {};
  for (const era of eras) for (const l of era.locations || []) locById[era.id + "/" + l.id] = l;
  for (const pl of poemLocations) {
    const l = locById[pl.eraId + "/" + pl.locationId] || locations.find((x) => x.id === pl.locationId);
    pl.locationName = l ? l.name : pl.locationId;
  }
  // Poetry-chain index: last char -> lines starting with that char.
  const byFirst = {};
  for (const l of lines) { const f = firstChar(l.text); (byFirst[f] = byFirst[f] || []).push(l); }
  const chains = [];
  for (const l of lines) { const lc = lastChar(l.text); if (lc && byFirst[lc] && byFirst[lc].some((x) => x.text !== l.text)) chains.push(l); }
  return { eraName, authors, personEra, events, anecdotes, poemLocations: poemLocations.filter((p) => p.locationName), lines, locations, versions, chains, byFirst };
}

function mcq(rng, prompt, correctLabel, distractorPool, explanation, sources, link, hint) {
  const distractors = sample(rng, distractorPool.filter((x) => x !== correctLabel), 3);
  const choices = shuffle(rng, [correctLabel, ...distractors]);
  return { kind: "mcq", prompt, hint: hint || "", choices, correctIndex: choices.indexOf(correctLabel), explanation, sources: sources || [], link: link || null };
}

export function generateQuestion(type, bank, rng) {
  const eraNames = [...new Set(bank.personEra.map((p) => p.eraName))];
  switch (type) {
    case "author-work": {
      const w = pick(rng, bank.authors);
      const pool = [...new Set(bank.authors.map((x) => x.authorName))];
      return mcq(rng, "《" + w.title + "》的作者是谁？", w.authorName, pool, "《" + w.title + "》（" + (w.kind || "作品") + "）的作者是" + w.authorName + "。" + (w.summary || ""), w.sources, { eraId: w.eraId }, "出自《" + w.collectionTitle + "》");
    }
    case "person-era": {
      const p = pick(rng, bank.personEra);
      return mcq(rng, "人物「" + p.name + "」属于哪个时代？", p.eraName, eraNames, p.name + "（" + (p.lifespan || "生卒年不详") + "）：" + (p.summary || ""), [], { eraId: p.eraId }, p.roles || "");
    }
    case "anecdote-source": {
      const a = pick(rng, bank.anecdotes);
      const pool = bank.anecdotes.map((x) => x.origin).filter(Boolean);
      return mcq(rng, "典故「" + a.title + "」的原始出处是？", a.origin, pool, (a.summary || "") + (a.originalMeaning ? " 原意：" + a.originalMeaning : "") + (a.laterMeaning ? " 引申义：" + a.laterMeaning : ""), [], { eraId: a.eraId, anecdoteId: a.id }, "先读故事，再想它最早见于哪部书");
    }
    case "poem-location": {
      const p = pick(rng, bank.poemLocations);
      const pool = bank.locations.map((l) => l.name);
      return mcq(rng, "诗句「" + p.line + "」（《" + p.title + "》）涉及的地点是？", p.locationName, pool, "《" + p.title + "》（" + (p.authorName || "") + "）关联地点：" + p.locationName + "。", p.sources, { eraId: p.eraId }, "");
    }
    case "feihualing": {
      const keywords = ["月", "花", "山", "水", "风", "春", "云", "夜", "人", "天"];
      const kw = pick(rng, keywords);
      const withKw = bank.lines.filter((l) => l.text.includes(kw));
      const without = bank.lines.filter((l) => !l.text.includes(kw));
      if (!withKw.length || without.length < 3) return generateQuestion("author-work", bank, rng);
      const correct = pick(rng, withKw);
      const distractors = sample(rng, without, 3).map((l) => l.text);
      const choices = shuffle(rng, [correct.text, ...distractors]);
      return { kind: "mcq", prompt: "飞花令：选出含「" + kw + "」字的诗句", hint: "含「" + kw + "」即符合", choices, correctIndex: choices.indexOf(correct.text), explanation: "「" + correct.text + "」出自《" + correct.title + "》（" + (correct.authorName || "") + "），含「" + kw + "」字。", sources: correct.sources, link: { eraId: correct.eraId } };
    }
    case "poetry-chain": {
      if (!bank.chains.length) return generateQuestion("feihualing", bank, rng);
      const a = pick(rng, bank.chains);
      const lc = lastChar(a.text);
      const followers = bank.byFirst[lc].filter((x) => x.text !== a.text);
      const correct = pick(rng, followers);
      const others = bank.lines.filter((x) => firstChar(x.text) !== lc);
      const distractors = sample(rng, others, 3).map((l) => l.text);
      const choices = shuffle(rng, [correct.text, ...distractors]);
      return { kind: "mcq", prompt: "诗词接龙：「" + a.text + "」的末字是「" + lc + "」，哪句能以「" + lc + "」开头接上？", hint: "接龙句首字须为「" + lc + "」", choices, correctIndex: choices.indexOf(correct.text), explanation: "「" + correct.text + "」以「" + lc + "」开头，出自《" + correct.title + "》。", sources: correct.sources, link: null };
    }
    case "version": {
      const v = pick(rng, bank.versions);
      const correct = pick(rng, v.accounts);
      const otherAccounts = bank.versions.filter((x) => x.id !== v.id).flatMap((x) => x.accounts);
      const distractors = sample(rng, otherAccounts, 3);
      const choices = shuffle(rng, [correct, ...distractors]);
      return { kind: "mcq", prompt: "关于「" + v.title + "」，下列哪条属于史料中的不同记载？", hint: "辨别史料中的不同记载", choices, correctIndex: choices.indexOf(correct), explanation: "「" + v.title + "」的不同史料记载包括：" + v.accounts.join("；"), sources: [], link: { eraId: v.eraId, eventId: v.id } };
    }
    case "map-treasure": {
      const l = pick(rng, bank.locations);
      const pool = bank.locations.map((x) => x.name);
      const clue = (l.modernName ? "今地：" + l.modernName + "。" : "") + (l.note || "");
      return mcq(rng, "地图寻宝：线索「" + (clue || l.eraName + "的地点") + "」指的是哪个地点？", l.name, pool, "该地点为「" + l.name + "」（" + l.eraName + "）。" + (l.note || ""), [], { eraId: l.eraId, locationId: l.id }, l.eraName);
    }
    case "detective": {
      const p = pick(rng, bank.personEra);
      const pool = [...new Set(bank.personEra.map((x) => x.name))];
      const clue = (p.lifespan ? "生活年代：" + p.lifespan + "。" : "") + (p.roles ? "身份：" + p.roles + "。" : "");
      return mcq(rng, "历史小侦探：线索「" + clue + "」描述的是谁？", p.name, pool, p.name + "：" + (p.summary || ""), [], { eraId: p.eraId }, "结合年代与身份判断");
    }
    case "event-order": {
      const eraId = pick(rng, [...new Set(bank.events.map((e) => e.eraId))]);
      let pool = bank.events.filter((e) => e.eraId === eraId);
      if (pool.length < 3) pool = bank.events;
      const items = sample(rng, pool, Math.min(4, pool.length));
      const sorted = items.slice().sort((a, b) => a.start - b.start);
      return { kind: "order", prompt: "按时间先后排列下列事件（点击依次选择，从早到晚）", hint: "共 " + items.length + " 个事件", items: shuffle(rng, items).map((e) => ({ id: e.id, label: e.title + "（" + e.dateLabel + "）", start: e.start })), correctOrder: sorted.map((e) => e.id), explanation: sorted.map((e) => e.title + "（" + e.dateLabel + "）").join(" → "), sources: [], link: { eraId } };
    }
    default:
      return generateQuestion("author-work", bank, rng);
  }
}

export function checkOrder(question, chosenIds) {
  const ok = question.correctOrder.length === chosenIds.length && question.correctOrder.every((id, i) => chosenIds[i] === id);
  return { correct: ok, explanation: question.explanation };
}

// Local-only progress (no account, no child behaviour tracking).
const STORE_KEY = "chinaciv-history-games-v1";
export function loadProgress(storage) {
  try { const raw = storage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : { played: 0, correct: 0, byType: {} }; }
  catch { return { played: 0, correct: 0, byType: {} }; }
}
export function saveProgress(storage, progress) {
  try { storage.setItem(STORE_KEY, JSON.stringify(progress)); } catch { /* private mode: ignore */ }
}
export function recordResult(progress, type, correct) {
  const next = { played: progress.played + 1, correct: progress.correct + (correct ? 1 : 0), byType: { ...progress.byType } };
  const t = next.byType[type] || { played: 0, correct: 0 };
  next.byType[type] = { played: t.played + 1, correct: t.correct + (correct ? 1 : 0) };
  return next;
}

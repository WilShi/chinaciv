// Static, deterministic history search. No generated answers: only indexed, sourced entities.
const TYPE_LABELS = { era: "时代", person: "人物", event: "事件", anecdote: "典故", work: "作品", place: "地点", topic: "专题" };
const TYPE_ORDER = ["person", "event", "anecdote", "work", "place", "topic", "era"];
const certaintyOf = (text, fallback = "established") => /约|不详|争议|传说|传统|异文|一说|未详/.test(text || "") ? "approximate" : fallback;
function aliasesFor(row, title, aliases) {
  return [...new Set([row.id, title, ...(row.aliases || []), ...(aliases[title] || [])].filter(Boolean))];
}
function entityFor(era, type, row, aliases) {
  const title = row.title || row.name;
  const summary = row.summary || era.summary.child;
  // Cross-era topics (Gate G4) stay anchored to the era file that defines them, then list every era they span.
  const eraIds = [...new Set([era.id, ...(type === "topic" ? row.eraIds || [] : [])])];
  return {
    id: type + ":" + era.id + ":" + row.id,
    type, typeLabel: TYPE_LABELS[type], title,
    aliases: aliasesFor(row, title, aliases),
    eraIds, eraName: era.name, dateLabel: row.dateLabel || row.lifespan || era.displayYears,
    summary, detail: row.detail || [row.origin, row.background, ...(row.causes || []), ...(row.process || []).map((s) => s.title + " " + s.detail), ...(row.outcomes || []), row.longTermImpact, ...(row.differentAccounts || []).map((a) => a.detail)].filter(Boolean).join(" ") || row.background || summary,
    locationIds: row.locations || [], peopleIds: row.people || (row.authorId ? [row.authorId] : []),
    eventIds: row.events || row.eventIds || [], workIds: row.works || [], topicIds: row.topics || [],
    tags: row.categories || row.tags || [], sources: row.sources || [],
    certainty: row.certainty || certaintyOf([row.lifespan, summary, row.background].join(" ")),
    origin: row.origin || null,
    refId: row.id,
    collectionId: row.collectionId || null,
    collectionTitle: row.collectionTitle || null,
    authorName: row.authorName || null,
  };
}
export function createHistoryIndex(data, aliases = {}) {
  const entities = [];
  for (const era of data.eras || []) {
    entities.push(entityFor(era, "era", { id: era.id, name: era.name, summary: era.summary.child, sources: era.sources.map((s) => s.id) }, aliases));
    for (const type of ["people", "events", "works", "anecdotes", "topics"]) {
      const singular = { people: "person", events: "event", works: "work", anecdotes: "anecdote", topics: "topic" }[type];
      for (const row of era[type] || []) entities.push(entityFor(era, singular, row, aliases));
    }
    for (const place of era.locations || []) {
      entities.push(entityFor(era, "place", { ...place, summary: place.note || place.modernName, sources: place.sources || [] }, aliases));
    }
  }
  for (const collection of data.literature || []) {
    for (const work of collection.works || []) {
      const era = (data.eras || []).find((item) => item.id === work.eraId) || { id: work.eraId || collection.id, name: collection.title, displayYears: collection.title, summary: { child: collection.title } };
      entities.push(entityFor(era, "work", { ...work, id: collection.id + ":" + work.id, collectionId: collection.id, collectionTitle: collection.title }, aliases));
    }
  }
  return entities;
}
function tokenScore(entity, token) {
  const title = entity.title.toLowerCase(), aliases = entity.aliases.map((a) => a.toLowerCase());
  if (title === token) return 120;
  if (aliases.some((a) => a === token)) return 110;
  if (title.startsWith(token)) return 90;
  if (title.includes(token)) return 75;
  if (aliases.some((a) => a.includes(token))) return 65;
  if (entity.tags.some((tag) => tag.toLowerCase().includes(token))) return 45;
  if (entity.summary.toLowerCase().includes(token)) return 35;
  if (entity.detail.toLowerCase().includes(token)) return 20;
  return 0;
}
export function searchHistory(entities, query, { type = "all", era = "all", limit = 30 } = {}) {
  const tokens = String(query || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  return entities.filter((entity) => (type === "all" || entity.type === type) && (era === "all" || entity.eraIds.includes(era)))
    .map((entity) => {
      let score = 0;
      for (const token of tokens) {
        const value = tokenScore(entity, token);
        if (!value) return null;
        score += value;
      }
      return { entity, score };
    }).filter(Boolean)
    .sort((a, b) => b.score - a.score || TYPE_ORDER.indexOf(a.entity.type) - TYPE_ORDER.indexOf(b.entity.type) || a.entity.title.localeCompare(b.entity.title, "zh-CN") || a.entity.id.localeCompare(b.entity.id))
    .slice(0, limit).map((row) => row.entity);
}
export { TYPE_LABELS };

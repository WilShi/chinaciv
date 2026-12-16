// Gate G6 coverage panel: honest per-era counts and explicit schematic/dispute/uncovered notes.
// Pure computation over the loaded history data; no fabricated coverage claims.
export function computeCoverage(data) {
  const rows = (data.eras || []).map((era) => {
    const events = era.events || [], people = era.people || [], works = era.works || [], anecdotes = era.anecdotes || [], topics = era.topics || [];
    const detailed = events.filter((e) => e.background && e.process?.length && e.differentAccounts?.length).length;
    const approximatePeople = people.filter((p) => /约|？|\?|不详|异说/.test(String(p.lifespan || ""))).length;
    const schematic = era.map?.src === "schematic";
    const disputed = events.filter((e) => e.differentAccounts?.length).length;
    return {
      eraId: era.id, name: era.name, displayYears: era.displayYears,
      people: people.length, events: events.length, detailedEvents: detailed,
      works: works.length, anecdotes: anecdotes.length, topics: topics.length,
      sources: (era.sources || []).length, locations: (era.locations || []).length,
      approximatePeople, disputedEvents: disputed, schematicMap: schematic,
      uncovered: { anecdotes: anecdotes.length === 0, topics: topics.length === 0 },
    };
  });
  const totals = rows.reduce((acc, r) => {
    for (const k of ["people", "events", "detailedEvents", "works", "anecdotes", "topics", "sources", "locations"]) acc[k] += r[k];
    return acc;
  }, { people: 0, events: 0, detailedEvents: 0, works: 0, anecdotes: 0, topics: 0, sources: 0, locations: 0 });
  return { rows, totals, literatureCollections: (data.literature || []).map((c) => ({ id: c.id, title: c.title, works: c.works.length })) };
}
// Event process steps for timeline playback (dateLabel + title + detail + locations).
export function eventTimeline(event) {
  return (event?.process || []).map((s, i) => ({ index: i, dateLabel: s.dateLabel, title: s.title, detail: s.detail, locations: s.locations || [] }));
}
// Predefined transport networks (schematic reference lines through real city coordinates;
// ancient courses varied by dynasty, so these are labelled 示意 and not claims of exact waterways).
export const TRANSPORT_ROUTES = [
  { id: "grand-canal", name: "隋唐大运河（示意）", note: "以洛阳为中心，北达涿郡、南抵余杭；历代河道有变迁，此为示意走向。", points: [
    { id: "yuhang", name: "余杭（杭州）", coordinates: [120.15, 30.28] },
    { id: "jiangdu", name: "江都（扬州）", coordinates: [119.42, 32.39] },
    { id: "luoyang", name: "洛阳", coordinates: [112.45, 34.62] },
    { id: "zhuojun", name: "涿郡（北京）", coordinates: [116.40, 39.90] },
  ] },
  { id: "silk-road", name: "丝绸之路（示意）", note: "自长安经河西走廊至西域；路线随时代与政权变化，此为示意走向。", points: [
    { id: "changan", name: "长安", coordinates: [108.94, 34.34] },
    { id: "lanzhou", name: "兰州", coordinates: [103.83, 36.06] },
    { id: "dunhuang", name: "敦煌", coordinates: [94.66, 40.14] },
    { id: "kashgar", name: "喀什", coordinates: [75.99, 39.47] },
  ] },
];
export function transportRoute(id) { return TRANSPORT_ROUTES.find((r) => r.id === id) || null; }
// Ordered route points for an event (process locations) or a person (their locations), resolved to coordinates.
export function routePoints(era, ref) {
  const locById = Object.fromEntries((era.locations || []).map((l) => [l.id, l]));
  const ids = ref?.kind === "event"
    ? (era.events.find((e) => e.id === ref.id)?.process || []).flatMap((s) => s.locations || [])
    : (era.people.find((p) => p.id === ref.id)?.locations || []);
  const seen = new Set(), points = [];
  for (const id of ids) { const l = locById[id]; if (l && !seen.has(id)) { seen.add(id); points.push({ id, name: l.name, coordinates: l.coordinates }); } }
  return points;
}

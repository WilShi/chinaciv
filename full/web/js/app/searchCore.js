export const MAX_SEARCH_RESULTS = 8;

export const normalizeSearch = (value) => String(value ?? "").normalize("NFKC").toLowerCase()
  .replace(/[\s\p{P}\p{S}]+/gu, " ").trim();

const population = (value) => Number.isFinite(value) ? value : null;

function cityEntry(city, duplicateEnglish) {
  return {
    kind: "city", city, key: `city:${city.id}`, name: city.name, n: normalizeSearch(city.name),
    full: normalizeSearch([city.full, city.name_en, ...(city.aliases || [])].join(" ")),
    pop: population(city.population), sub: `${city.full || ""}${duplicateEnglish ? ` · ${city.id}` : ""}`, label: city.name,
    englishName: normalizeSearch(city.name_en),
  };
}

function stateEntry(state, index) {
  const adcode = state.adcode || state.fips || "";
  return {
    kind: "state", index, key: `state:${adcode || index}`, name: state.name, n: normalizeSearch(state.name),
    full: normalizeSearch([state.abbr, state.name_en, adcode, state.fips, ...(state.aliases || [])].join(" ")),
    abbr: normalizeSearch(state.abbr), adcode: normalizeSearch(adcode), pop: population(state.population),
    sub: state.name_en || "省级区域", label: state.name,
  };
}

export function adminEntry(area) {
  return {
    kind: "admin", area, key: `admin:${area.adcode}`, name: area.name, n: normalizeSearch(area.name),
    full: normalizeSearch([area.full, area.adcode, area.level].join(" ")),
    abbr: normalizeSearch(area.adcode), adcode: normalizeSearch(area.adcode), pop: population(area.population),
    sub: `${area.level === "prefecture" ? "地级" : "县级"} · ${area.adcode} · ${area.full}`, label: area.name,
  };
}

export function buildSearchEntries({ cities = [], states = [] } = {}) {
  const englishCounts = new Map();
  for (const city of cities) {
    const name = normalizeSearch(city.name_en);
    if (name) englishCounts.set(name, (englishCounts.get(name) || 0) + 1);
  }
  const entries = [
    ...cities.map((city) => cityEntry(city, englishCounts.get(normalizeSearch(city.name_en)) > 1)),
    ...states.flatMap((state, index) => state ? [stateEntry(state, index)] : []),
  ];
  return deduplicateEntries(entries);
}

export function deduplicateEntries(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    if (seen.has(entry.key)) return false;
    seen.add(entry.key);
    return true;
  });
}

export function scoreSearchEntry(entry, rawQuery) {
  const query = normalizeSearch(rawQuery);
  if (!query) return -1;
  if (entry.kind === "city" && entry.englishName === query) return 0;
  if (entry.abbr && entry.abbr === query) return 0;
  if (entry.adcode && entry.adcode === query) return 0;
  if (entry.n.startsWith(query)) return entry.n === query ? 0 : 1;
  if ((" " + entry.n).includes(" " + query)) return 2;
  if ((" " + entry.full).includes(" " + query)) return 3;
  if (entry.n.includes(query)) return 4;
  if (entry.full.includes(query)) return 5;
  return -1;
}

export function rankSearchEntries(entries, rawQuery, limit = MAX_SEARCH_RESULTS) {
  const query = normalizeSearch(rawQuery);
  if (!query) return [];
  const ranked = [];
  for (const [order, entry] of deduplicateEntries(entries).entries()) {
    const score = scoreSearchEntry(entry, query);
    if (score >= 0) ranked.push({ entry, order, score });
  }
  ranked.sort((a, b) => a.score - b.score
    || Number(a.entry.pop == null) - Number(b.entry.pop == null)
    || (a.entry.pop == null || b.entry.pop == null ? 0 : b.entry.pop - a.entry.pop)
    || a.order - b.order);
  return ranked.slice(0, limit).map(({ entry }) => entry);
}

export function wrapSelection(current, direction, length) {
  if (!length) return -1;
  return (current + direction + length) % length;
}

export function activeDescendant(index, prefix = "sr") {
  return index >= 0 ? `${prefix}-${index}` : null;
}

export function selectionPayload(entry) {
  if (!entry) return null;
  if (entry.kind === "city") return { kind: "city", city: entry.city };
  if (entry.kind === "admin") return { kind: "admin", area: entry.area };
  return { kind: "state", index: entry.index };
}

export function searchPopulationText(value, format) {
  return value == null ? "" : format(value);
}

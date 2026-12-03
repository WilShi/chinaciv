export const CITY_COMPARE_COLUMNS = {
  size: [
    { key: "population", label: "NE pop_max", unit: "人", year: null },
    { key: "population_min", label: "NE pop_min", unit: "人", year: null },
    { key: "population_rank", label: "NE 人口 rank", unit: "", year: null },
  ],
  official: [
    { key: "gdp_million_cny", label: "行政区 GDP", unit: "百万 CNY", year: 2024 },
    { key: "doctors", label: "执业（助理）医师", unit: "人", year: 2024 },
    { key: "higher_education_students", label: "普通、职业本专科在校生", unit: "名学生", year: 2024 },
  ],
};

export function validCityCompareSet(value) {
  return value === "size" || value === "official" ? value : null;
}

export function normalizeCityCompareSet(value) {
  return validCityCompareSet(value) || "size";
}

const finite = (value) => Number.isFinite(value) ? value : null;

function compareValue(city, set, key) {
  if (set === "size") {
    if (key === "population_rank") return finite(city.ranks?.population);
    return finite(city[key]);
  }
  return finite(city.official_city?.[key]);
}

function canonicalPeers(city, peers, cityById) {
  const rows = [], seen = new Set([city.id]);
  for (const candidate of peers || []) {
    const id = typeof candidate === "string" ? candidate : candidate?.id;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    const peer = cityById ? cityById.get(id) : typeof candidate === "object" ? candidate : null;
    if (!peer || peer.id !== id) continue;
    seen.add(id);
    rows.push(peer);
  }
  return rows;
}

export function buildCityCompare({ city, peers, set = "size", cityById = null }) {
  const selected = normalizeCityCompareSet(set);
  if (!city || typeof city.id !== "string" || !city.id) return { set: selected, columns: CITY_COMPARE_COLUMNS[selected], rows: [], maxima: {} };
  const columns = CITY_COMPARE_COLUMNS[selected];
  const cities = [city, ...canonicalPeers(city, peers, cityById)];
  const rows = cities.map((item, index) => ({
    id: item.id,
    name: item.name,
    nameEn: item.name_en || "",
    full: item.full || item.name,
    current: index === 0,
    values: Object.fromEntries(columns.map((column) => [column.key, compareValue(item, selected, column.key)])),
  }));
  const maxima = Object.fromEntries(columns.map((column) => {
    const values = rows.map((row) => row.values[column.key]).filter((value) => value != null).map(Math.abs);
    return [column.key, values.length ? Math.max(...values) || 1 : 1];
  }));
  return { set: selected, columns, rows, maxima };
}

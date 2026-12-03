const CATEGORY_RANK = { energy: 0, mineral: 1, agri: 2 };

export function cityFootprint(city) {
  const cells = new Set();
  for (const cell of [...(Array.isArray(city?.footprint) ? city.footprint : []), city?.cell]) {
    if (Number.isInteger(cell) && cell >= 0) cells.add(cell);
  }
  return [...cells];
}

export function cityResources(city, resources) {
  if (!Array.isArray(resources?.items)) return [];
  const footprint = new Set(cityFootprint(city));
  const types = new Map((Array.isArray(resources.types) ? resources.types : []).map((type) => [type.id, type]));
  return resources.items.map((item, index) => ({ item, index }))
    .filter(({ item }) => footprint.has(item.cell))
    .map(({ item, index }) => {
      const resourceType = types.get(item.type) || null;
      return {
        id: item.id ?? null, type: item.type ?? null, name: item.name ?? null,
        source: item.source ?? null, value: item.value ?? null, unit: resourceType?.unit ?? null,
        detail: item.detail ?? null, province: item.province_id ?? null, cell: item.cell,
        index, item, resourceType,
      };
    })
    .sort((a, b) => {
      const ac = a.resourceType?.category, bc = b.resourceType?.category;
      return (CATEGORY_RANK[ac] ?? 3) - (CATEGORY_RANK[bc] ?? 3)
        || String(ac ?? "").localeCompare(String(bc ?? ""))
        || Number(Number.isFinite(b.value)) - Number(Number.isFinite(a.value))
        || (Number.isFinite(b.value) ? b.value : 0) - (Number.isFinite(a.value) ? a.value : 0)
        || a.index - b.index;
    });
}

export function mappedResourceSubtotals(sites) {
  const groups = new Map();
  for (const site of sites || []) {
    const item = site.item || site;
    const type = site.resourceType || site.type;
    if (item.source !== "wri_power" || type?.unit !== "MW" || !Number.isFinite(item.value)) continue;
    const key = `${item.type}\0${type.unit}`;
    if (!groups.has(key)) groups.set(key, { type: item.type, name: type.name || item.type, unit: type.unit, value: 0, count: 0 });
    const group = groups.get(key);
    group.value += item.value;
    group.count++;
  }
  return [...groups.values()];
}

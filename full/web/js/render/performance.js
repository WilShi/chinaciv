export function staticCacheKey({ lensBand, showResources, dpr, view, selectedCity, resourceFilter, layers }) {
  return `${lensBand}|${showResources ? 1 : 0}|${dpr}|${view}|${selectedCity ?? ""}|${resourceFilter}|${layers}`;
}

export function staticCacheSignature(key, vp) {
  return key ? `${key}|${vp?.x0},${vp?.y0},${vp?.x1},${vp?.y1},${vp?.s}` : null;
}

export function timingDistribution(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return { count: 0, min: 0, median: 0, max: 0, last: 0 };
  return {
    count: sorted.length,
    min: sorted[0],
    median: sorted[Math.floor(sorted.length / 2)],
    max: sorted.at(-1),
    last: values.filter(Number.isFinite).at(-1),
  };
}

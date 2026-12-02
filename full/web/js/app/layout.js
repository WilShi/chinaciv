export const COMPACT_LANDSCAPE_QUERY = "(min-width: 480px) and (max-width: 700px) and (max-height: 500px)";

export function isCompactLandscape(width, height) {
  return width >= 480 && width <= 700 && height <= 500;
}

export function compactDockWidth(width, height, fallback) {
  if (!isCompactLandscape(width, height)) return fallback;
  return Math.round(Math.min(300, Math.max(240, width * 0.46)));
}

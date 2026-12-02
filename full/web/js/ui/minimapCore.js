const clamp01 = (value) => Math.max(0, Math.min(1, value));

export function minimapWorldPoint(event, rect, worldWidth, worldHeight) {
  if (!(rect.width > 0 && rect.height > 0 && worldWidth > 0 && worldHeight > 0)
    || ![event.clientX, event.clientY, rect.left, rect.top].every(Number.isFinite)) return null;
  return [
    clamp01((event.clientX - rect.left) / rect.width) * worldWidth,
    clamp01((event.clientY - rect.top) / rect.height) * worldHeight,
  ];
}

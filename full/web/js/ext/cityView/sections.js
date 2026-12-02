export const GENERIC_SECTION_IDS = ["citizens", "districts", "economy", "workforce", "resources", "compare"];
export const CHINA_SECTION_IDS = ["citizens", "districts", "landcover", "economy", "workforce", "resources", "compare"];
export const CITY_SECTION_IDS = [...new Set([...GENERIC_SECTION_IDS, ...CHINA_SECTION_IDS])];

export function validCitySection(value, ids = CITY_SECTION_IDS) {
  const section = String(value ?? "");
  return ids.includes(section) ? section : null;
}

export function sectionScrollTop({ sectionOffset, navHeight = 0, gap = 4, scrollHeight = Infinity, clientHeight = 0 }) {
  const maximum = Math.max(0, scrollHeight - clientHeight);
  return Math.min(maximum, Math.max(0, sectionOffset - navHeight - gap));
}

export function scrollSpyIndex({ scrollTop, clientHeight, scrollHeight, navHeight = 0, sectionOffsets, gutter = 24, bottomTolerance = 4 }) {
  if (!sectionOffsets.length) return -1;
  if (scrollTop + clientHeight >= scrollHeight - bottomTolerance) return sectionOffsets.length - 1;
  const y = scrollTop + navHeight + gutter;
  let active = 0;
  sectionOffsets.forEach((offset, index) => { if (offset <= y) active = index; });
  return active;
}

export function visibleTabScrollLeft({ tabLeft, tabWidth, navScrollLeft, navClientWidth, navScrollWidth }) {
  const centered = tabLeft + tabWidth / 2 - navClientWidth / 2;
  const visible = tabLeft >= navScrollLeft && tabLeft + tabWidth <= navScrollLeft + navClientWidth;
  return visible ? navScrollLeft : Math.min(Math.max(0, navScrollWidth - navClientWidth), Math.max(0, centered));
}

export function optionalDataState(data, failed = false) {
  if (failed) return "failed";
  return data ? "ready" : "unavailable";
}

export function asyncHostIsCurrent(host, generation, currentGeneration) {
  return Boolean(host?.isConnected && generation === currentGeneration);
}

export function createAlignmentLifecycle({ align, observe, addIntervention, removeIntervention, schedule, cancel }) {
  let active = true;
  let stopObserving = null;
  let timer = null;
  const stop = () => {
    if (!active) return;
    active = false;
    if (timer != null) cancel(timer);
    stopObserving?.();
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) removeIntervention(type, stop);
  };
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addIntervention(type, stop);
  stopObserving = observe(() => { if (active) align(); });
  timer = schedule(stop);
  return stop;
}

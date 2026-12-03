import { parseCamera } from "../../app/urlstate.js";
import { validCitySection } from "./sections.js";
import { validCityCompareSet } from "./cityCompare.js";

export const SHEET_SWIPE_CLOSE = 80;

export function cityEntryState({ camera, selectedCity, city, quickPanelOpen, resourcesAvailable, showResources }) {
  return {
    prevCam: { x: camera.x, y: camera.y, scale: camera.scale },
    fromPreview: selectedCity === city && quickPanelOpen,
    forceResources: !!(resourcesAvailable && !showResources),
  };
}

export function resourceRestore(forced, showResources) {
  return forced && showResources ? false : null;
}

export function validCameraParameter(value) {
  return parseCamera(value) !== null;
}

export function cityHashTarget(view, selectedCity) {
  return view === "city" ? selectedCity || null : null;
}

export function cityEntryHash(hash, validSection = validCitySection) {
  const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  if (params.get("view") !== "city" || !params.get("city")) return null;
  const section = validSection(params.get("section")), compare = validCityCompareSet(params.get("compare"));
  return { city: params.get("city"), explicitCamera: validCameraParameter(params.get("at")), ...(section ? { section } : {}), ...(compare ? { compare } : {}) };
}

export function beginSheetSwipe({ pointerType, mobile, dock, head, scrollTop, control, pointerId, clientY, active }) {
  if (active || pointerType === "mouse" || !mobile || !dock || (!head && scrollTop > 0) || control) return null;
  return { y: clientY, id: pointerId, dy: 0, head: !!head };
}

export function moveSheetSwipe(state, { pointerId, clientY, scrollTop }) {
  if (!state || pointerId !== state.id) return null;
  const dy = Math.max(0, clientY - state.y);
  return { state: { ...state, dy }, dy, dragging: dy > 6 && (state.head || scrollTop <= 0) };
}

export function finishSheetSwipe(state, { pointerId, cancelled = false }) {
  if (!state || pointerId !== state.id) return null;
  return { dy: state.dy, close: !cancelled && state.dy > SHEET_SWIPE_CLOSE };
}

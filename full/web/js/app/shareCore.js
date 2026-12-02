export const SHARE_SUBTITLE = "真实数据 · 地理、经济、人口与资源透镜";
export const SHARE_CREDIT = "数据：DataV · Natural Earth · 2024(r) GDP / 2020 人口普查二手表";

export function fileSlug(value, fallback = "") {
  const slug = String(value ?? "").normalize("NFKD").toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\p{Script=Han}]+/gu, "-")
    .replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/g, "");
  return slug || fallback;
}

export function shareFileName(lens, selection = null) {
  const lensSlug = fileSlug(lens?.id || lens?.name_en || lens?.name, "geography");
  const placeSlug = selection
    ? fileSlug(selection.name_en || selection.id || selection.name, "selected-place") : "";
  return ["chinaciv", lensSlug, placeSlug].filter(Boolean).join("-") + ".png";
}

export function snapshotLayers(overlays = [], staticLayers = []) {
  return {
    overlays: overlays.filter((overlay) => overlay.snapshot && (overlay.z ?? 0) < 100),
    staticLayers: staticLayers.filter((layer) => layer.snapshot !== false),
  };
}

export async function copyTextWithFallback(text, writeClipboard, legacyCopy) {
  if (writeClipboard) {
    try {
      await writeClipboard(text);
      return { ok: true, method: "clipboard" };
    } catch {}
  }
  try {
    return await legacyCopy(text)
      ? { ok: true, method: "legacy" }
      : { ok: false, method: null };
  } catch {
    return { ok: false, method: null };
  }
}

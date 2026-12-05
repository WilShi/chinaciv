// China-specific exact source outlines and a screen-space South China Sea inset.
// The same production geometry drives the main map and inset. Drawing never edits source rings or statistical nulls.
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const recordText = (value) => String(value ?? "暂无数据")
  .replace(/\bnull\b/gi, "暂无数据")
  .replace(/(容量数据年|投运年|业主|位置来源)\s*暂无数据/g, "$1暂缺")
  .replace(/为\s*暂无数据/g, "暂缺");

export const chinaStateLabel = (states, abbr) => {
  const state = (states || []).find((row) => row.abbr === abbr);
  return state?.name || abbr || "暂无数据";
};

export const SOUTH_CHINA_SEA_GAP_KM = 200;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const identity = (point) => point;

/** Split the merged DataV line at real geographic gaps. Never join the final point back to the first. */
export function splitBoundaryRing(ring, maxGapKm = SOUTH_CHINA_SEA_GAP_KM) {
  if (!Array.isArray(ring)) throw new TypeError("boundary ring must be an array");
  if (!(maxGapKm > 0)) throw new RangeError("maxGapKm must be positive");
  const segments = [];
  let current = [];
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      throw new TypeError("boundary point must contain finite x/y");
    }
    if (current.length && distance(current.at(-1), point) > maxGapKm) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
    current.push([point[0], point[1]]);
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

/** An open Path2D for one or more merged boundary rings; each returned segment has at least two real points. */
export function openBoundaryPath(rings, project = identity) {
  const path = new Path2D();
  for (const ring of rings || []) {
    for (const segment of splitBoundaryRing(ring)) {
      segment.forEach((point, index) => {
        const [x, y] = project(point);
        if (index) path.lineTo(x, y);
        else path.moveTo(x, y);
      });
    }
  }
  return path;
}

function closedRingsPath(rings, project = identity) {
  const path = new Path2D();
  for (const ring of rings || []) {
    ring.forEach((point, index) => {
      const [x, y] = project(point);
      if (index) path.lineTo(x, y);
      else path.moveTo(x, y);
    });
    path.closePath();
  }
  return path;
}

const centroid = (ring) => [
  ring.reduce((sum, point) => sum + point[0], 0) / ring.length,
  ring.reduce((sum, point) => sum + point[1], 0) / ring.length,
];

function insetParts(geography) {
  const parts = [];
  for (const feature of geography) {
    if (feature.inset?.length) parts.push({ feature, sourcePart: "inset", rings: feature.inset });
  }
  // Existing province polygons provide geographic references; no neighbouring coast or island geometry is invented.
  for (const id of ["460000", "710000", "440000", "450000", "350000"]) {
    const feature = geography.find((entry) => entry.id === id && entry.kind === "province");
    if (feature?.main?.length) parts.push({ feature, sourcePart: "main", rings: feature.main });
  }
  return parts;
}

function boundsOf(parts) {
  const points = parts.flatMap((part) => part.rings.flat());
  if (!points.length) return null;
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Ring identities reviewed by inverse-projecting the unchanged Taiwan source geometry (Albers, 105°E).
// The eastern Chiwei Yu and Diaoyu Dao remain separate source polygons, not substitute point features.
const NAMED_ISLANDS = [
  { id: "710000", ring: 1, name: "赤尾屿", dx: 0, dy: -7 },
  { id: "710000", ring: 2, name: "钓鱼岛", dx: -4, dy: 17 },
];

export function southChinaSeaLayout(cam, geography) {
  const parts = insetParts(geography);
  const sourceBounds = boundsOf(parts);
  if (!sourceBounds) return null;
  const compact = cam.w < 700;
  const width = compact ? 148 : 220, height = compact ? 196 : 260;
  const x0 = cam.w - width - (compact ? 8 : 16), y0 = compact ? 52 : 56;
  const mapTop = y0 + (compact ? 36 : 42);
  const mapBottom = y0 + height - (compact ? 48 : 54);
  const [bx0, by0, bx1, by1] = sourceBounds;
  const scale = Math.min((width - 20) / (bx1 - bx0), (mapBottom - mapTop) / (by1 - by0));
  const usedWidth = (bx1 - bx0) * scale, usedHeight = (by1 - by0) * scale;
  const left = x0 + (width - usedWidth) / 2, top = mapTop + (mapBottom - mapTop - usedHeight) / 2;
  const project = ([x, y]) => [left + (x - bx0) * scale, top + (y - by0) * scale];
  const boundary = geography.find((feature) => feature.id === "100000_JD" && feature.kind === "boundary");
  const boundarySegments = (boundary?.inset || []).flatMap((ring) => splitBoundaryRing(ring));
  return {
    title: "南海诸岛", compact, x0, y0, width, height, mapTop, mapBottom, sourceBounds, scale, project, parts,
    screenBounds: [left, top, left + usedWidth, top + usedHeight], boundarySegments,
    minIslandPx: compact ? 1.3 : 1.5,
    scaleBar: { kilometres: 500, pixels: 500 * scale },
    references: ["460000:main", "710000:main", "440000:main", "450000:main", "350000:main"],
    namedIslands: NAMED_ISLANDS.map((item) => item.name),
  };
}

function label(ctx, text, x, y, font, fill = "#f3dfab") {
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(7,17,25,.9)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Draw the actual inset. Returns a serializable-layout summary plus live source parts for installChina. */
export function drawSouthChinaSeaInset(ctx, cam, geography) {
  const layout = southChinaSeaLayout(cam, geography);
  if (!layout) return null;
  const { x0, y0, width: W, height: H, compact, project, parts, mapTop, mapBottom } = layout;
  ctx.save();
  ctx.fillStyle = "rgba(12,25,35,.94)";
  ctx.strokeStyle = "#a88c51";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x0, y0, W, H, 6); ctx.fill(); ctx.stroke();
  label(ctx, "南海诸岛", x0 + W / 2, y0 + 17, `bold ${compact ? 11 : 13}px sans-serif`, "#f2d796");

  // All geometry is clipped to the map window; labels/scale furniture remain outside this clip.
  ctx.save();
  ctx.beginPath(); ctx.rect(x0 + 7, mapTop, W - 14, mapBottom - mapTop); ctx.clip();

  // Solid, open ten-segment line first; island fills and strokes stay above it and are never covered by it.
  const boundaryParts = parts.filter((part) => part.feature.kind === "boundary");
  for (const part of boundaryParts) {
    const path = openBoundaryPath(part.rings, project);
    ctx.strokeStyle = "#f0cb7d";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.setLineDash([]);
    ctx.stroke(path);
  }
  for (const part of parts.filter((entry) => entry.feature.kind !== "boundary")) {
    const path = closedRingsPath(part.rings, project);
    const reference = part.sourcePart === "main";
    ctx.fillStyle = reference ? "#657b55" : "#78925f";
    ctx.strokeStyle = reference ? "#d4c58c" : "#e2d297";
    ctx.lineWidth = reference ? 0.9 : layout.minIslandPx;
    ctx.fill(path, "evenodd");
    ctx.stroke(path);
  }

  // A sub-pixel source ring keeps its true closed polygon; this screen-space dot is only a visibility marker.
  const hainan = parts.find((part) => part.feature.id === "460000" && part.sourcePart === "inset");
  if (hainan) {
    ctx.fillStyle = "#d8cf91";
    for (const ring of hainan.rings) {
      const projected = ring.map(project);
      const xs = projected.map((point) => point[0]), ys = projected.map((point) => point[1]);
      const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      if (size >= layout.minIslandPx) continue;
      const [x, y] = project(centroid(ring));
      ctx.beginPath(); ctx.arc(x, y, layout.minIslandPx / 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Geographic references and the named Diaoyu/Chiwei source polygons remain legible at both viewport classes.
  for (const [id, text, dx, dy] of [["460000", "海南岛", 0, 0], ["710000", "台湾岛", 0, 0]]) {
    const feature = geography.find((entry) => entry.id === id);
    if (!feature?.main?.[0]) continue;
    const [x, y] = project(centroid(feature.main[0]));
    label(ctx, text, x + dx, y + dy, `${compact ? 8 : 9}px sans-serif`, "#f0e6c8");
  }
  const taiwan = geography.find((feature) => feature.id === "710000");
  for (const item of NAMED_ISLANDS) {
    const ring = taiwan?.main?.[item.ring];
    if (!ring) continue;
    const [px, py] = project(centroid(ring));
    const x = Math.max(x0 + 22, Math.min(x0 + W - 22, px + item.dx));
    const y = Math.max(y0 + 31, Math.min(y0 + H - 58, py + item.dy));
    label(ctx, item.name, x, y, `${compact ? 8 : 9}px sans-serif`);
  }
  ctx.restore();

  const bar = layout.scaleBar;
  const barX = x0 + 10, barY = y0 + H - 32;
  ctx.strokeStyle = "#f0dfb5"; ctx.lineWidth = 1.5; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(barX, barY - 3); ctx.lineTo(barX, barY + 3); ctx.moveTo(barX, barY); ctx.lineTo(barX + bar.pixels, barY); ctx.moveTo(barX + bar.pixels, barY - 3); ctx.lineTo(barX + bar.pixels, barY + 3); ctx.stroke();
  label(ctx, `${bar.kilometres} km`, barX + Math.max(20, bar.pixels / 2), barY - 8, `${compact ? 8 : 9}px sans-serif`, "#d9cda9");
  label(ctx, "台湾省资料暂缺 · 非官方测绘边界", x0 + W / 2, y0 + H - 12, `${compact ? 8 : 9}px sans-serif`, "#c6b991");
  ctx.restore();
  return layout;
}

/**
 * Final-composite labels for the two provinces most easily occluded by the mobile inset/city labels.
 * This changes presentation only: source label_hint anchors, production names and all statistical nulls survive.
 */
export function mobileCriticalLabelLayout(cam, states, cities, inset = null) {
  if (!(cam.w <= 700 && cam.h > cam.w * 1.15)) return [];
  const occupied = [];
  if (inset && !inset.hidden) occupied.push([inset.x0 - 6, inset.y0 - 6, inset.x0 + inset.width + 6, inset.y0 + inset.height + 6]);
  for (const city of cities || []) {
    if (!Number.isFinite(city.x) || !Number.isFinite(city.y)) continue;
    const [x, y] = cam.toScreen(city.x, city.y);
    if (x < -50 || y < 35 || x > cam.w + 50 || y > cam.h - 45) continue;
    // A conservative city-label/marker exclusion box; it is never written back to city geometry.
    const text = city.name_zh || city.name || "";
    const half = Math.max(24, Math.min(58, text.length * 7 + 16));
    occupied.push([x - half, y - 14, x + half, y + 14]);
  }
  const placements = [];
  const overlapArea = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  for (const sourceName of ["黑龙江省", "台湾省"]) {
    const text = sourceName === "黑龙江省" ? "黑龙江" : sourceName;
    const state = (states || []).find((entry) => entry.name === sourceName);
    const hint = state?.label_hint;
    if (!Array.isArray(hint) || hint.length < 2 || !hint.every(Number.isFinite)) continue;
    const [anchorX, anchorY] = cam.toScreen(hint[0], hint[1]);
    const fontPx = text === "台湾省" ? 16 : 17;
    const width = Math.ceil(text.length * fontPx + 20), height = fontPx + 14;
    const offsets = [];
    for (let radius = 0; radius <= 320; radius += 40) {
      for (let dx = -radius; dx <= radius; dx += 40) for (let dy = -radius; dy <= radius; dy += 40) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === radius) offsets.push([dx, dy]);
      }
    }
    offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    let best = null;
    for (const [dx, dy] of offsets) {
      const x = Math.max(8 + width / 2, Math.min(cam.w - 8 - width / 2, anchorX + dx));
      const y = Math.max(48 + height / 2, Math.min(cam.h - 74 - height / 2, anchorY + dy));
      const box = [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
      const collision = [...occupied, ...placements.map((p) => [p.x - p.width / 2, p.y - p.height / 2, p.x + p.width / 2, p.y + p.height / 2])]
        .reduce((sum, other) => sum + overlapArea(box, other), 0);
      const score = collision * 1000 + Math.hypot(dx, dy);
      if (!best || score < best.score) best = { text, x, y, width, height, fontPx, anchorX, anchorY, collision, finalComposite: true, score };
      if (collision === 0) { best.score = Math.hypot(dx, dy); break; }
    }
    if (best) {
      placements.push(best);
      occupied.push([best.x - best.width / 2, best.y - best.height / 2, best.x + best.width / 2, best.y + best.height / 2]);
    }
  }
  return placements;
}

function drawMobileCriticalLabels(ctx, cam, app) {
  const placements = mobileCriticalLabelLayout(cam, app.data.world.states, app.data.cities, app.china.insetMeta);
  app.china.mobileCriticalLabels = placements;
  const map = document.getElementById("map");
  map.dataset.mobileCriticalLabels = placements.map((p) => `${p.text}:${p.collision === 0 ? "clear" : "fallback"}`).join("|");
  for (const p of placements) {
    const anchorVisible = p.anchorX >= 0 && p.anchorX <= cam.w && p.anchorY >= 40 && p.anchorY <= cam.h - 64;
    if (anchorVisible && Math.hypot(p.anchorX - p.x, p.anchorY - p.y) > 24) {
      ctx.beginPath(); ctx.moveTo(p.anchorX, p.anchorY); ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = "rgba(236,208,142,.7)"; ctx.lineWidth = 1; ctx.setLineDash([]); ctx.stroke();
    }
    ctx.beginPath(); ctx.roundRect(p.x - p.width / 2, p.y - p.height / 2, p.width, p.height, 5);
    ctx.fillStyle = "rgba(9,22,32,.92)"; ctx.fill();
    ctx.strokeStyle = "#d9bd79"; ctx.lineWidth = 1; ctx.stroke();
    label(ctx, p.text, p.x, p.y, `bold ${p.fontPx}px sans-serif`, "#fff1cf");
  }
}

export function showChinaRecord(app, title, fields, note = "") {
  const panel = app.panels.element;
  panel.dataset.kind = "record";
  panel.hidden = false;
  document.body.classList.add("panel-open");
  panel.innerHTML = `<div class="cp-head"><button class="icon-btn cp-close" aria-label="关闭记录">✕</button><div class="cp-kind">资源详情</div><h2>${escapeHtml(title)}</h2></div>
    <div class="cp-section"><table>${fields.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(recordText(value))}</td></tr>`).join("")}</table>${note ? `<p class="muted">${escapeHtml(recordText(note))}</p>` : ""}<button type="button" data-sources>来源与方法 ›</button></div>`;
  panel.querySelector(".cp-close").onclick = () => app.clearSelection();
  panel.querySelector("[data-sources]").onclick = () => app.pedia.open("Sources");
}

export function installChina(app) {
  const geography = app.data.world.geography || [];
  const paths = new Map();
  for (const feature of geography) {
    for (const part of ["main", "inset"]) {
      if (feature.kind === "boundary") continue;
      paths.set(`${feature.id}:${part}`, closedRingsPath(feature[part] || []));
    }
  }
  app.registerStaticLayer({
    id: "china-source-outlines", z: 55,
    draw(ctx, vp, w) {
      ctx.save();
      ctx.lineJoin = "round";
      for (const feature of geography) {
        if (feature.kind !== "province") continue;
        const idx = w.raw.states.findIndex((state) => state.fips === feature.id);
        ctx.strokeStyle = w.stateColor[idx] || "#c9a45c";
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.4 / vp.s;
        ctx.stroke(paths.get(`${feature.id}:main`));
      }
      ctx.restore();
    },
  });

  const boundaryFeatures = geography.filter((feature) => feature.kind === "boundary" && feature.inset?.length);
  const islandFeatures = geography.filter((feature) => feature.kind === "province" && feature.inset?.length);
  const mainBoundaryPaths = boundaryFeatures.map((feature) => openBoundaryPath(feature.inset));
  const mainIslandPaths = islandFeatures.map((feature) => closedRingsPath(feature.inset));
  app.registerStaticLayer({
    // Above the rectangular world-edge fog, which otherwise covers the real geometry south of world.height.
    id: "china-south-china-sea-main", z: 75,
    draw(ctx, vp) {
      ctx.save();
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.strokeStyle = "#f0cb7d"; ctx.lineWidth = 2 / vp.s; ctx.setLineDash([]);
      for (const path of mainBoundaryPaths) ctx.stroke(path);
      ctx.fillStyle = "#71865a"; ctx.strokeStyle = "#e2d297"; ctx.lineWidth = 1.2 / vp.s;
      for (const path of mainIslandPaths) { ctx.fill(path, "evenodd"); ctx.stroke(path); }
      ctx.restore();
    },
  });

  const mainBounds = boundsOf(insetParts(geography));
  if (app.cam && mainBounds) {
    // Extend only the bounded pan domain. Home still frames the original land box and production world dimensions stay unchanged.
    app.cam.worldW = Math.max(app.cam.worldW, mainBounds[2] + 100);
    app.cam.worldH = Math.max(app.cam.worldH, mainBounds[3] + 100);
  }
  app.china = { geography, inset: true, insetMeta: null, mainBounds };
  app.registerOverlay({
    id: "south-china-sea-inset", space: "screen", z: 95,
    draw(ctx, cam) {
      const map = document.getElementById("map");
      // A southward main-map exploration replaces the inset instead of letting a fixed panel cover important islands.
      if (mainBounds && cam.y > app.data.world.height - 250) {
        app.china.insetMeta = { hidden: true, reason: "main-south-china-sea", x0: 0, y0: 0, width: 0, height: 0 };
        map.dataset.inset = "main";
        return;
      }
      const layout = drawSouthChinaSeaInset(ctx, cam, geography);
      app.china.insetMeta = layout;
      map.dataset.inset = "rendered";
      map.dataset.insetTitle = "南海诸岛";
      map.dataset.boundarySegments = String(layout?.boundarySegments.length || 0);
      map.dataset.boundaryDash = "solid";
    },
  });
  // After the inset (z=95), these mobile plates are painted on the real main canvas instead of being
  // hidden in a detached cache beneath the inset or city labels. Desktop keeps the original static renderer.
  app.registerOverlay({ id: "mobile-critical-province-labels", space: "screen", z: 96, draw: drawMobileCriticalLabels });
}

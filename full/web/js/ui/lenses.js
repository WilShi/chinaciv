// Lens dock: a quick row (Terrain + the 3 most recent lenses), a grouped lens picker, and a rich legend with a
// histogram of hex values whose ramp can be hovered or dragged to highlight a band of values on the map.
import { compact, esc } from "../format.js";
import { lensScale, lensValuePosition } from "../world.js";
import { rampColor, parseHex } from "../color.js";
import { icon, glyph } from "./icon.js";

export { glyph };

// Whole numbers read as integers, but a real fractional value under 10 keeps 1–2 significant digits so a sparse
// cell (0.34 people/km²) never shows as "0".
const intish = (v) =>
  Number.isInteger(v) || Math.abs(v) >= 10 ? compact(v) : Math.abs(v) < 1 ? String(+v.toPrecision(1)) : v.toFixed(1);
const significant = (v) => String(+v.toPrecision(2));
const preserveSmall = (v, s) => v !== 0 && /^-?0(?:\.0+)?$/.test(s) ? significant(v) : s;

export function formatLensValue(lens, v) {
  if (v == null || !Number.isFinite(v)) return "暂无数据";
  switch (lens.format) {
    case "category": return Number.isInteger(v) && lens.categories?.[v] ? lens.categories[v].name : "暂无数据";
    case "usd": return "$" + preserveSmall(v, compact(v));
    case "pct": {
      const pct = v * 100;
      return preserveSmall(v, pct.toFixed(Math.abs(v) < 0.1 ? 1 : 0)) + "%";
    }
    case "int": return intish(v) + (lens.unit?.startsWith("people") ? " /km²" : lens.unit ? " " + lens.unit : "");
    case "million_cny": return preserveSmall(v, v.toLocaleString("zh-CN")) + " 百万 CNY";
    case "minutes": return preserveSmall(v, v.toFixed(0)) + " min";
    case "years": return preserveSmall(v, v.toFixed(1)) + " yrs";
    case "float": return preserveSmall(v, Math.abs(v) < 10 ? v.toFixed(1) : compact(v)) + (lens.unit ? " " + lens.unit : "");
  }
  if (lens.unit?.includes("$")) return "$" + preserveSmall(v, compact(v));
  return preserveSmall(v, Math.abs(v) < 10 ? v.toFixed(1) : compact(v)) + (lens.unit?.startsWith("people") ? " /km²" : "");
}

// A legend tick: the number alone (a long unit such as "adherents per 100 residents" is printed once on the legend's
// unit line instead, so five ticks never overprint), "0" rather than "≤ 0.0" when the scale starts at zero, and
// ≤ / ≥ on the ends because the ramp clamps values beyond its domain.
export function formatLensTick(lens, t, k = -1) {
  const raw = lensValueAt(lens, t);
  const v = lens.format === "int" && Number.isFinite(raw) ? Math.round(raw) : raw; // a count never reads "4.5"
  const short = (lens.format === "int" || lens.format === "float") && lens.unit && lens.unit.length > 4
    && !(lens.format === "int" && lens.unit.startsWith("people")) ? { ...lens, unit: null } : lens;
  let s = formatLensValue(short, v);
  const zero = Number.isFinite(v) && Math.abs(v) < 1e-9;
  if (zero) s = s.replace(/^(\$?)0\.0+(?!\d)/, (_, d) => d + "0");
  if (k === 0 && !zero) s = "≤ " + s;
  else if (k === 4) s = "≥ " + s;
  return s;
}

// Value at position t (0..1) along the lens ramp: the inverse of world.js lensScale().
export function lensValueAt(lens, t) {
  const [d0, d1] = lens.domain;
  if (lens.scale === "log") return Math.exp(Math.log(d0) + t * (Math.log(d1) - Math.log(d0)));
  return d0 + t * (d1 - d0);
}

const TERRAIN = { id: null, icon: "terrain", emoji: "🗺️", name: "地理" };
const PUBLIC_LENS_DESCRIPTIONS = {
  gdp: "2024 年省级 GDP 修订数据，单位百万 CNY；查看地区经济规模差异，颜色不表示增长率。",
  population: "2020 年省级普查人口，观察人口分布；不与 2024 年 GDP 混合计算人均值。",
  city_population: "各省入选 Natural Earth 主要城市的人口估计合计；用于比较城市规模，不是全省人口。",
  elevation: "ETOPO1 地表高程抽样，单位米；用于浏览区域高低变化，不代表峰顶高程。",
  water_depth: "ETOPO1 水面高程抽样，负值表示海平面以下；用于地形示意，不作为航海测量。",
  relief: "ETOPO1 高程与起伏分为平缓、丘陵、山地和高山，浏览地形差异。",
  nbs_gdp_2024: "NBS《中国统计年鉴2025》2024 年地区生产总值，单位百万 CNY；与 Wikipedia 修订数据分别展示。",
  year_end_population_2024: "NBS 2024 年末人口，与 2020 年普查人口分别展示，单位为人。",
  disposable_income_2024: "NBS 2024 年居民人均可支配收入，单位为元/人/年；不是家庭收入中位数。",
  employment_tertiary_share_2024: "NBS 2024 年第三产业就业人员占同年就业总数的比例。",
  age_60_plus_share_2020: "2020 人口普查中 60 岁及以上人口占比，用于比较地区年龄结构。",
  college_plus_share_2020: "2020 人口普查中大专及以上学历占 3 岁及以上人口的比例。",
  migration_outside_share_2020: "2020 人口普查中户口登记地在省外的人口占比；登记地不代表出生地。",
  rd_expenditure_2024: "NBS 2024 年规模以上工业企业 R&D 经费，单位百万 CNY。",
  students_2024: "NBS 2024 年普通、职业本专科在校生总数，单位为人。",
  health_technicians_2024: "NBS 2024 年每千人口卫生技术人员，观察地区健康资源差异。",
  public_libraries_2024: "NBS 2024 年公共图书馆机构数，观察地区公共文化设施分布。",
  freight_2024: "NBS 2024 年分地区货运总量，单位万吨；不代表贸易额或运输路线。",
  landcover_tree_share: "ESA WorldCover 2021 树木覆盖抽样，观察地区覆盖比例；当前覆盖 21 个省级地区，抽样用于近似比较。",
  earthquakes: "USGS 2020–2024 年 M≥4.5 地震记录数；用于浏览事件分布，不代表损失或风险等级。",
};
export const lensDescription = (lens) => PUBLIC_LENS_DESCRIPTIONS[lens?.id] || lens?.description || lens?.unit || "浏览地图主题与区域差异。";
export const publicLensNote = (lens) => lens?.note?.includes("灰色")
  ? "灰色表示暂无数据、无样本或不适用，不代表数值为 0。"
  : lens?.note || "";
const RECENT_KEY = "chinaciv.recentLenses";
const DEFAULT_RECENT = ["gdp", "population", "city_population"];
const RECENT_LIMIT = 3;
export const LENS_BINS = 40;
const HOVER_HALF = 0.08; // half-width of the hover band, in ramp units
const QUANT = 80; // band edges snap to 1/80 of the ramp so tiny mouse moves don't re-render the map

export function buildLensHistogram(lens, owner) {
  const counts = new Array(LENS_BINS).fill(0);
  const scale = lensScale(lens);
  let n = 0;
  for (let i = 0; i < lens.values.length; i++) {
    if (owner[i] < 0) continue;
    const tv = lensValuePosition(lens, lens.values[i], scale);
    if (tv == null) continue;
    counts[Math.max(0, Math.min(LENS_BINS - 1, Math.floor(tv * LENS_BINS)))]++;
    n++;
  }
  return { counts, n, max: Math.max(1, ...counts) };
}

export function buildCategoryCounts(lens, owner) {
  const counts = new Array(lens.categories.length).fill(0);
  for (let i = 0; i < lens.values.length; i++) {
    const v = lens.values[i];
    if (owner[i] < 0 || !Number.isInteger(v) || v < 0 || v >= counts.length) continue;
    counts[v]++;
  }
  return counts;
}

export function countLensBand(lens, owner, band) {
  const scale = lensScale(lens);
  let count = 0;
  for (let i = 0; i < lens.values.length; i++) {
    if (owner[i] < 0) continue;
    const tv = lensValuePosition(lens, lens.values[i], scale);
    if (tv != null && (!band || (tv >= band[0] && tv <= band[1]))) count++;
  }
  return count;
}

export function categoryBand(lens, k) {
  const n = lens.categories.length;
  if (n < 2) return [-Infinity, Infinity];
  const h = 0.5 / (n - 1);
  return [k === 0 ? -Infinity : k / (n - 1) - h, k === n - 1 ? Infinity : k / (n - 1) + h];
}

// Touching an endpoint opens it so finite values beyond the ramp remain eligible.
export function normaliseLensBand(t0, t1) {
  let a = Math.round(Math.min(t0, t1) * QUANT) / QUANT;
  let b = Math.round(Math.max(t0, t1) * QUANT) / QUANT;
  if (b - a < 1 / QUANT) {
    if (a >= 1) a = 1 - 1 / QUANT;
    else b = a + 1 / QUANT;
  }
  return [a <= 0 ? -Infinity : a, b >= 1 ? Infinity : b];
}

export const lensKeyStep = (key) => ({ ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 })[key] || 0;

export function normaliseRecentLenses(value, validIds) {
  const valid = validIds instanceof Set ? validIds : new Set(validIds);
  const stored = Array.isArray(value) ? value : DEFAULT_RECENT;
  const result = [];
  for (const id of [...stored, ...valid]) {
    if (typeof id === "string" && valid.has(id) && !result.includes(id)) result.push(id);
    if (result.length === RECENT_LIMIT) break;
  }
  return result;
}

export function parseRecentLenses(raw, validIds) {
  try { return normaliseRecentLenses(JSON.parse(raw || "null"), validIds); }
  catch { return normaliseRecentLenses(null, validIds); }
}

export function rememberRecentLens(recent, id, validIds) {
  const valid = validIds instanceof Set ? validIds : new Set(validIds);
  const current = normaliseRecentLenses(recent, valid);
  return valid.has(id) ? [id, ...current.filter((other) => other !== id)].slice(0, RECENT_LIMIT) : current;
}

const loadRecent = (validIds) => {
  try { return parseRecentLenses(localStorage.getItem(RECENT_KEY), validIds); }
  catch { return normaliseRecentLenses(null, validIds); }
};
const saveRecent = (ids) => {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(ids)); } catch { /* private mode: fine */ }
};

export function lensSourceDetails(lens, sources, fallbackVintage = "") {
  const source = sources.find((entry) => entry.id === lens.source);
  const name = source ? source.publisher && source.title.length > 44 ? source.publisher : source.title : lens.source;
  return { name, vintage: source?.vintage || fallbackVintage || "" };
}

/**
 * opts: {lenses (lenses.json), sources (sources.json list), w (prepared world), onPick(lens|null), onBand(band|null)}
 */
export function initLensDock(opts) {
  const { lenses: lensFile, w } = opts;
  const lenses = lensFile?.lenses || [];
  const sources = opts.sources || [];
  const byId = new Map(lenses.map((l) => [l.id, l]));
  const quick = document.getElementById("lens-quick");
  const moreBtn = document.getElementById("btn-lenses");
  const picker = document.getElementById("lens-picker");
  const legend = document.getElementById("legend");
  let active = null;
  let band = null;
  let recent = loadRecent(new Set(byId.keys()));
  let restoreFocus = null;
  const histCache = new Map();
  let cancelScaleInteraction = null;

  // ---- quick row + picker -------------------------------------------------------------------------------------
  // CSS gradient stops: a smooth ramp, or hard-edged blocks for a categorical lens.
  const rampStops = (l) => (l.format === "category"
    ? l.ramp.map((c, k, a) => `${esc(c)} ${(k / a.length) * 100}% ${((k + 1) / a.length) * 100}%`).join(",")
    : l.ramp.map(esc).join(","));
  const isActive = (l) => (l.id ?? null) === (active?.id ?? null);
  const quickBtn = (l) =>
    `<button class="lens-btn ${isActive(l) ? "active" : ""}" data-id="${esc(l.id ?? "")}" aria-pressed="${isActive(l)}"
      title="${esc(l.name)}${l.id ? " lens" : " (no lens)"}">${glyph(l, 15)}<span>${esc(l.name)}</span></button>`;

  function renderQuick() {
    const row = [TERRAIN, ...recent.map((id) => byId.get(id)).filter(Boolean)];
    quick.innerHTML = row.map(quickBtn).join("");
    const inRow = !active || recent.includes(active.id);
    moreBtn.classList.toggle("active", !inRow);
    moreBtn.setAttribute("aria-pressed", String(!inRow));
    moreBtn.innerHTML = `${icon("layers", "▤", { size: 15 })}<span>${inRow ? "Lenses" : esc(active.name)}</span><span class="caret" aria-hidden="true">▾</span>`;
    moreBtn.title = "All lenses (L cycles)";
    moreBtn.hidden = !lenses.length;
  }

  function renderPicker() {
    const groups = [...(lensFile?.groups || [])];
    const known = new Set(groups.map((g) => g.id));
    if (lenses.some((l) => !known.has(l.group))) groups.push({ id: "__other", name: "Other" });
    const tile = (l) => `<button class="lp-tile ${isActive(l) ? "active" : ""}" data-id="${esc(l.id ?? "")}" aria-pressed="${isActive(l)}"
        title="${esc(lensDescription(l) || l.name)}">
        <span class="lp-ic">${glyph(l, 20)}</span><span class="lp-nm">${esc(l.name)}</span>
        ${l.ramp ? `<i class="lp-ramp" style="background:linear-gradient(90deg, ${rampStops(l)})"></i>` : `<i class="lp-ramp terrain"></i>`}
      </button>`;
    const sec = (g, items) => !items.length ? "" : `<section class="lp-group"><h4>${icon(g.icon || `g-${g.id}`, "", { size: 14 })}${esc(g.name)}</h4>
        <div class="lp-tiles">${items.map(tile).join("")}</div></section>`;
    picker.innerHTML = `<div class="lp-head"><span>Choose a lens</span><button class="icon-btn lp-close" aria-label="Close lens picker">${icon("close", "✕", { size: 12 })}</button></div>
      <div class="lp-body">
      ${sec({ id: "base", name: "Base map", icon: "terrain" }, [TERRAIN])}
      ${groups.map((g) => sec(g, lenses.filter((l) => (g.id === "__other" ? !known.has(l.group) : l.group === g.id)))).join("")}
      </div>`;
  }

  function remember(id) {
    if (!byId.has(id)) return;
    const next = rememberRecentLens(recent, id, new Set(byId.keys()));
    if (next.every((recentId, i) => recentId === recent[i])) return;
    recent = next;
    saveRecent(recent);
    renderQuick();
  }

  function pick(id) {
    const lens = id ? byId.get(id) || null : null;
    opts.onPick(lens);
    if (lens) remember(lens.id);
  }

  quick.onclick = (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) pick(b.dataset.id);
  };
  picker.onclick = (e) => {
    if (e.target.closest(".lp-close")) return closePicker();
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    pick(b.dataset.id);
    closePicker();
  };
  moreBtn.onclick = () => (picker.hidden ? openPicker() : closePicker());
  document.addEventListener("pointerdown", (e) => {
    if (!picker.hidden && !picker.contains(e.target) && !moreBtn.contains(e.target)) {
      e.preventDefault();
      closePicker();
    }
  });
  picker.addEventListener("keydown", (e) => {
    const tiles = [...picker.querySelectorAll(".lp-tile")];
    const i = tiles.indexOf(document.activeElement);
    if (i < 0) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      tiles[(i + step + tiles.length) % tiles.length].focus();
    }
  });

  function openPicker() {
    if (!picker.hidden) return;
    renderPicker();
    restoreFocus = document.activeElement;
    picker.hidden = false;
    legend.classList.add("behind");
    moreBtn.setAttribute("aria-expanded", "true");
    (picker.querySelector(".lp-tile.active") || picker.querySelector(".lp-tile"))?.focus();
  }
  function closePicker(restore = true) {
    if (picker.hidden) return;
    picker.hidden = true;
    legend.classList.remove("behind");
    moreBtn.setAttribute("aria-expanded", "false");
    if (restore && restoreFocus && document.contains(restoreFocus)) restoreFocus.focus();
    else if (restore) moreBtn.focus();
  }

  // ---- legend ---------------------------------------------------------------------------------------------------
  function histogram(lens) {
    if (!histCache.has(lens.id)) histCache.set(lens.id, buildLensHistogram(lens, w.raw.owner));
    return histCache.get(lens.id);
  }

  function sourceLine(lens) {
    const { name, vintage } = lensSourceDetails(lens, sources, lensFile?.vintage);
    return [name, vintage].filter(Boolean).map(esc).join(" · ");
  }

  // Categorical lenses (format "category"): values are indices into lens.categories, whose colours are the ramp
  // stops (domain [0, n-1], linear), so world.js colours them exactly. The legend is a row of swatches; clicking
  // one shows only that category (the same band mechanism as the histogram).
  const isCategorical = (l) => l?.format === "category" && Array.isArray(l.categories) && l.categories.length > 0;
  const catCounts = (l) => {
    const key = `cat:${l.id}`;
    if (!histCache.has(key)) histCache.set(key, buildCategoryCounts(l, w.raw.owner));
    return histCache.get(key);
  };
  const noteHtml = (l) => (l.note ? `<div class="lg-note">${esc(publicLensNote(l))}</div>` : "");

  function renderCategoricalLegend(l) {
    const counts = catCounts(l);
    const sw = l.categories.map((c, k) => `<button type="button" class="lg-cat" data-k="${k}" aria-pressed="false"
        title="${esc(c.description || c.name)} (${counts[k]} hexes)"><i style="background:${esc(c.color || l.ramp[k] || "#888")}"></i><span>${esc(c.name)}</span></button>`).join("");
    legend.hidden = false;
    legend.innerHTML = `
      <div class="lg-head"><span class="lg-ic">${glyph(l, 18)}</span><span class="title">${esc(l.name)}</span>
        <button class="icon-btn lg-more" aria-expanded="${legendExpanded}" aria-label="Show the full legend" title="Details">${legendExpanded ? "−" : "+"}</button>
        <button class="icon-btn lg-close" aria-label="Turn the lens off (back to terrain)" title="Back to terrain">${icon("close", "✕", { size: 11 })}</button></div>
      <div class="desc">${esc(lensDescription(l))}</div>
      ${noteHtml(l)}
      <div class="lg-cats" role="group" aria-label="${esc(l.name)} categories: click one to show only it">${sw}</div>
      <div class="lg-meta"><span class="src">${sourceLine(l)}</span></div>
      <div class="lg-hint" aria-live="polite">Click a category to show only it</div>`;
    legend.querySelector(".lg-close").onclick = () => opts.onPick(null);
    legend.classList.toggle("expanded", legendExpanded);
    legend.querySelector(".lg-more").onclick = () => {
      legendExpanded = !legendExpanded;
      renderLegend();
    };
    legend.querySelector(".lg-cats").onclick = (e) => {
      const b = e.target.closest(".lg-cat");
      if (!b) return;
      const nb = categoryBand(l, +b.dataset.k);
      setBand(same(nb, band) ? null : nb);
    };
  }

  function showCategoricalBand() {
    const l = active;
    const hint = legend.querySelector(".lg-hint");
    let picked = -1;
    legend.querySelectorAll(".lg-cat").forEach((b) => {
      const on = !!band && same(categoryBand(l, +b.dataset.k), band);
      if (on) picked = +b.dataset.k;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    legend.querySelector(".lg-cats")?.classList.toggle("filtered", !!band);
    if (hint) {
      const count = picked >= 0 ? ` · ${catCounts(l)[picked].toLocaleString("zh-CN")} hexes` : "";
      hint.textContent = picked >= 0 ? `Showing only ${l.categories[picked].name}${count}` : "Click a category to show only it";
      hint.classList.toggle("on", picked >= 0);
    }
  }

  let legendExpanded = false;
  function renderLegend() {
    cancelScaleInteraction = null;
    if (!active) {
      legend.hidden = true;
      legend.innerHTML = "";
      return;
    }
    const l = active;
    if (isCategorical(l)) return renderCategoricalLegend(l);
    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((t, k) => `<span style="left:${t * 100}%;transform:translateX(-${t * 100}%)">${esc(formatLensTick(l, t, k))}</span>`)
      .join("");
    const hib = l.higher_is === "good" ? `<span class="hib good">▲ Higher is better</span>`
      : l.higher_is === "bad" ? `<span class="hib bad">▲ Higher is worse</span>` : "";
    legend.hidden = false;
    legend.innerHTML = `
      <div class="lg-head"><span class="lg-ic">${glyph(l, 18)}</span><span class="title">${esc(l.name)}</span>
        <button class="icon-btn lg-more" aria-expanded="${legendExpanded}" aria-label="Show the full legend" title="Details">${legendExpanded ? "−" : "+"}</button>
        <button class="icon-btn lg-close" aria-label="Turn the lens off (back to terrain)" title="Back to terrain">${icon("close", "✕", { size: 11 })}</button></div>
      <div class="desc">${esc(lensDescription(l))}</div>
      ${noteHtml(l)}
      <div class="lg-scale" role="slider" tabindex="0" aria-label="Highlight a range of ${esc(l.name)} values. Hover or drag; arrow keys move the highlight, Escape clears it."
        aria-valuemin="0" aria-valuemax="100">
        <canvas class="lg-hist" aria-hidden="true"></canvas>
        <div class="ramp" style="background:linear-gradient(90deg, ${l.ramp.map(esc).join(",")})"><div class="band-mark" hidden></div></div>
      </div>
      <div class="ticks">${ticks}</div>
      ${l.unit ? `<div class="lg-unit">${esc(l.unit)}</div>` : ""}
      <div class="lg-meta">${hib}<span class="src">${l.unit ? esc(l.unit) + " · " : ""}${sourceLine(l)}</span></div>
      <div class="lg-hint" aria-live="polite">Hover or drag the scale to show only that range</div>`;
    legend.querySelector(".lg-close").onclick = () => opts.onPick(null);
    legend.classList.toggle("expanded", legendExpanded);
    legend.querySelector(".lg-more").onclick = () => {
      // Beside a docked dashboard the legend is a compact strip; this expands it (and remembers it for the session).
      legendExpanded = !legendExpanded;
      renderLegend();
    };
    wireScale(legend.querySelector(".lg-scale"));
    drawHist();
  }

  function drawHist() {
    const cv = legend.querySelector(".lg-hist");
    if (!cv || !active) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = cv.clientWidth || 256, cssH = cv.clientHeight || 38;
    if (cv.width !== Math.round(cssW * dpr)) cv.width = Math.round(cssW * dpr);
    if (cv.height !== Math.round(cssH * dpr)) cv.height = Math.round(cssH * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!active.ramp) return;
    ctx.clearRect(0, 0, cssW, cssH);
    const h = histogram(active);
    const stops = active.ramp.map(parseHex);
    const bw = cssW / LENS_BINS;
    for (let b = 0; b < LENS_BINS; b++) {
      const c = h.counts[b];
      if (!c) continue;
      const tc = (b + 0.5) / LENS_BINS;
      const hh = Math.max(1.5, Math.sqrt(c / h.max) * (cssH - 2));
      const inBand = !band || (tc >= band[0] && tc <= band[1]);
      const [r, g, bl] = rampColor(stops, tc);
      ctx.fillStyle = `rgba(${r | 0},${g | 0},${bl | 0},${inBand ? 1 : 0.22})`;
      ctx.fillRect(b * bw + 0.5, cssH - hh, Math.max(1, bw - 1), hh);
    }
    ctx.fillStyle = "rgba(201,164,92,.45)";
    ctx.fillRect(0, cssH - 1, cssW, 1);
  }

  function showBand() {
    if (isCategorical(active)) return showCategoricalBand();
    const mark = legend.querySelector(".band-mark");
    const hint = legend.querySelector(".lg-hint");
    const scale = legend.querySelector(".lg-scale");
    if (!mark || !active) return;
    if (!band) {
      mark.hidden = true;
      hint.textContent = "Hover or drag the scale to show only that range";
      hint.classList.remove("on");
      scale.removeAttribute("aria-valuenow");
      scale.removeAttribute("aria-valuetext");
    } else {
      const a = Math.max(0, band[0]), b = Math.min(1, band[1]);
      mark.hidden = false;
      mark.style.left = a * 100 + "%";
      mark.style.width = Math.max(0.5, (b - a) * 100) + "%";
      const lo = band[0] <= 0 ? "≤ " + formatLensValue(active, lensValueAt(active, b)) : null;
      const hi = band[1] >= 1 ? "≥ " + formatLensValue(active, lensValueAt(active, a)) : null;
      const txt = band[0] <= 0 && band[1] >= 1 ? "all values"
        : lo || hi || `${formatLensValue(active, lensValueAt(active, a))} – ${formatLensValue(active, lensValueAt(active, b))}`;
      const count = countLensBand(active, w.raw.owner, band).toLocaleString("zh-CN");
      hint.textContent = `Showing only ${txt} · ${count} hexes`;
      hint.classList.add("on");
      scale.setAttribute("aria-valuenow", String(Math.round(((a + b) / 2) * 100)));
      scale.setAttribute("aria-valuetext", `${txt} · ${count} hexes`);
    }
    drawHist();
  }

  const same = (p, q) => (p === q) || (p && q && p[0] === q[0] && p[1] === q[1]);
  function setBand(b) {
    if (same(b, band)) return;
    band = b;
    showBand();
    opts.onBand(b);
  }

  function wireScale(el) {
    let dragFrom = null;
    let center = 0.5;
    const cancel = () => { dragFrom = null; setBand(null); };
    cancelScaleInteraction = cancel;
    const tAt = (e) => {
      const r = el.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    };
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      dragFrom = tAt(e);
      setBand(normaliseLensBand(dragFrom - HOVER_HALF / 2, dragFrom + HOVER_HALF / 2));
    });
    el.addEventListener("pointermove", (e) => {
      const t = tAt(e);
      center = t;
      if (dragFrom != null) {
        if (Math.abs(t - dragFrom) > 0.01) setBand(normaliseLensBand(dragFrom, t));
      } else if (e.pointerType === "mouse") {
        // Near either end the band runs off the ramp, so "the top" includes values above the domain.
        let a = t - HOVER_HALF, b = t + HOVER_HALF;
        if (b > 0.96) b = 1;
        if (a < 0.04) a = 0;
        setBand(normaliseLensBand(a, b));
      }
    });
    const end = (e) => {
      if (dragFrom == null) return;
      const wasTap = Math.abs(tAt(e) - dragFrom) <= 0.01;
      dragFrom = null;
      // Touch: a tap with no drag clears the highlight; a drag keeps it until the next tap.
      if (e.pointerType !== "mouse" && wasTap) setBand(null);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse" && dragFrom == null) setBand(null);
    });
    el.addEventListener("keydown", (e) => {
      const step = lensKeyStep(e.key);
      if (step) {
        e.preventDefault();
        center = Math.max(0, Math.min(1, center + step));
        setBand(normaliseLensBand(center - HOVER_HALF, center + HOVER_HALF));
      } else if (e.key === "Escape" && band) {
        e.stopPropagation();
        setBand(null);
      }
    });
    el.addEventListener("blur", cancel);
  }

  window.addEventListener("resize", () => drawHist());
  window.addEventListener("blur", () => cancelScaleInteraction?.());

  return {
    // Called by main whenever the lens changes (band is reset by main at the same time).
    render(lens, b = null) {
      active = lens;
      band = b;
      renderQuick();
      if (!picker.hidden) renderPicker();
      renderLegend();
      showBand();
    },
    remember,
    openPicker,
    closePicker,
    clearBand() { setBand(null); },
    get pickerOpen() { return !picker.hidden; },
    get band() { return band; },
  };
}

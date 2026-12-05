import { esc, int, popShort, compact } from "../format.js";
import { formatLensValue } from "./lenses.js";
import { glyph } from "./icon.js";
import { FOREIGN } from "../world.js";

const el = () => document.getElementById("tooltip");

const nameOf = (table, id) => table.find((t) => t.id === id)?.name;

export function showCellTooltip(mx, my, w, i, lens, showResources = true) {
  const raw = w.raw;
  const lines = [];
  const city = w.cityByCell.get(i);
  if (city) lines.push(`<b>${esc(city.name)}</b> <span class="muted">· ${popShort(city.population)} 人（Natural Earth 估计）</span>`);
  if (raw.country === "CN") {
    const o = raw.owner[i];
    if (o >= 0) {
      lines.push(`<b>${esc(raw.states[o].name)}</b>`);
      const elevation = raw.elev[i];
      lines.push(elevation == null ? `<span class="muted">ETOPO1 无样本；不是 0 m</span>` : `<span class="muted">ETOPO1 网格均值 ${int(elevation)} m · ${esc(w.tables.relief[raw.relief[i]]?.name || "起伏未分类")}</span>`);
      if (raw.cover[i] != null) {
        const dominant = raw.tables.cover[raw.cover[i]]?.name || "土地覆盖";
        lines.push(`<span class="muted" data-land-cover-cell="${i}">ESA 2021 · ${esc(dominant)} · 树木 ${(raw.pct.forest[i] * 100).toFixed(2)}% · 250 m源像素抽样</span>`);
      } else lines.push(`<span class="muted" data-land-cover-cell="${i}">土地覆盖暂无数据；当前范围尚未覆盖，不代表 0</span>`);
      if (lens) lines.push(`${glyph(lens, 13)} ${esc(lens.name)}: <b>${formatLensValue(lens, lens.values[i])}</b>`);
      lines.push(`<span class="muted">点击查看${esc(raw.states[o].name)}</span>`);
    } else {
      const waterName = raw.lake_names?.[i] || w.tables.water[raw.water[i]]?.name || "水域";
      const depth = raw.elev[i] == null ? "ETOPO1 无样本" : `ETOPO1 平均水深 ${int(-raw.elev[i])} m`;
      lines.push(`<b>${esc(waterName)}</b><br><span class="muted">${esc(depth)}；全球概化模型</span>`);
      if (lens) lines.push(`${glyph(lens, 13)} ${esc(lens.name)}: <b>${formatLensValue(lens, lens.values[i])}</b>`);
    }
    show(mx, my, lines.join("<br>"));
    return;
  }

  const wt = w.water[i];
  if (wt) {
    const depth = raw.elev[i] < 0 ? ` <span class="muted">· ${int(-raw.elev[i])} m deep</span>` : "";
    lines.push(`<b>${esc(nameOf(w.tables.water, wt) || "Water")}</b>${depth}`);
  } else {
    const cover = w.cover[i] > 0 ? nameOf(w.tables.cover, w.cover[i]) : null;
    const relief = w.relief[i] > 0 ? nameOf(w.tables.relief, w.relief[i]) : null;
    const terrain = [cover, relief].filter(Boolean).join(" · ") || (relief ?? "Land");
    lines.push(`<b>${esc(terrain)}</b> <span class="muted">· ${int(raw.elev[i])} m</span>`);
  }
  const o = raw.owner[i];
  if (o >= 0) {
    const county = raw.county[i] >= 0 ? raw.counties[raw.county[i]].name + ", " : "";
    lines.push(`${esc(county)}${esc(raw.states[o].name)}`);
    if (lens) lines.push(`${glyph(lens, 13)} ${esc(lens.name)}: <b>${formatLensValue(lens, lens.values[i])}</b>`);
  } else if (o === FOREIGN) {
    lines.push(`<span class="muted">Beyond the borders (not mapped)</span>`);
  }
  const res = showResources && w.resources?.byCell.get(i);
  if (res) {
    for (const it of res.slice(0, 4)) {
      const t = w.resources.typeById.get(it.type);
      const num = it.value == null ? "" : Math.abs(it.value) < 1e6 ? int(it.value) : compact(it.value);
      const val = num ? ` · ${num}${t.unit ? " " + esc(t.unit) : ""}` : "";
      const kind = it.name && it.name !== t.name ? ` <span class="muted">· ${esc(t.name)}${val}</span>` : `<span class="muted">${val}</span>`;
      lines.push(`<span style="color:${esc(t.color || "#efe4c6")}">${glyph(t, 13)}</span> ${esc(it.name || t.name)}${kind}`);
      if (it.detail) lines.push(`<span class="muted">${esc(it.detail)}</span>`);
      if (it.source) lines.push(`<span class="muted">来源：${esc(it.source === "wri_power" ? "WRI" : it.source === "usgs_mrds" ? "USGS MRDS" : "来源记录")} · 当前记录用于位置与数值浏览</span>`);
    }
    if (res.length > 4) lines.push(`<span class="muted">+${res.length - 4} more</span>`);
  }
  if (city) lines.push(`<span class="muted">Click to open the city</span>`);
  else if (o >= 0) lines.push(`<span class="muted">Click to open ${esc(raw.states[o].name)}</span>`);
  show(mx, my, lines.join("<br>"));
}

/**
 * A tooltip with ready-made content: a string is HTML (escape any data yourself with format.js esc), {text} is
 * plain text. Used for registered static layers' tooltip(item).
 */
export function showHtmlTooltip(mx, my, content) {
  if (content == null || content === "") return hideTooltip();
  const html = typeof content === "string" ? content : esc(content.text ?? "");
  show(mx, my, html);
}

export function showResourceTooltip(mx, my, item, type) {
  const unit = type?.unit || "";
  const source = item.source === "wri_power" ? "WRI" : item.source === "usgs_mrds" ? "USGS MRDS" : "来源记录";
  const detail = item.detail == null ? "" : String(item.detail).replace(/\bnull\b/gi, "暂无数据")
    .replace(/(容量数据年|投运年|业主|位置来源)\s*暂无数据/g, "$1暂缺").replace(/为\s*暂无数据/g, "暂缺");
  const lines = [`<b>${esc(item.name)}</b>`, `${esc(type?.name || item.type)} · <b>${item.value == null ? "暂无数据" : `${int(item.value)} ${esc(unit)}`}</b>`];
  if (detail) lines.push(`<span class="muted">${esc(detail)}</span>`);
  lines.push(`<span class="muted">来源：${source} · 当前记录用于位置与数值浏览</span>`);
  show(mx, my, lines.join("<br>"));
}

export function showCityTooltip(mx, my, city) {
  show(mx, my, `<b>${esc(city.full)}</b><br><span class="muted">Click to open the city</span>`);
}

function show(mx, my, html) {
  const t = el();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.max(4, Math.min(window.innerWidth - r.width - 8, mx + 16)) + "px";
  t.style.top = Math.max(4, Math.min(window.innerHeight - r.height - 8, my + 16)) + "px";
}

export function hideTooltip() {
  el().hidden = true;
}

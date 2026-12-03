import { esc } from "./core/util.js";
import { getExplorerField, selectExplorerRows } from "./explorerCore.js";

export const EXPLORER_CHART_GEOMETRY = Object.freeze({ width: 720, height: 360, left: 78, right: 696, top: 22, bottom: 292 });
export const EXPLORER_CHART_RADIUS = Object.freeze({ none: 2.4, min: 3, max: 7.2 });
export const EXPLORER_CHART_COLOUR_STOPS = Object.freeze(["#313695", "#74add1", "#ffffbf", "#f46d43", "#a50026"]);
const SCALE_MODES = ["linear", "log"];
const DEFAULT_COLOUR = "#ecbc60";
const MISSING_COLOUR = "#65717c";
let chartSequence = 0;

function emptyAxisCounts() {
  return { missing: 0, null: 0, nonFinite: 0, zero: 0, negative: 0 };
}

function countValue(counts, value) {
  if (!Number.isFinite(value)) {
    counts.missing++;
    if (value == null) counts.null++; else counts.nonFinite++;
  } else if (value === 0) counts.zero++;
  else if (value < 0) counts.negative++;
}

function tickLabel(value) {
  const magnitude = Math.abs(value);
  if (magnitude >= 1000000 || (magnitude > 0 && magnitude < 0.001)) return value.toExponential(2);
  return Number(value.toFixed(3)).toLocaleString("zh-CN");
}

function ratioInDomain(value, domain) {
  if (domain[0] === domain[1]) return 0.5;
  return (value / 2 - domain[0] / 2) / (domain[1] / 2 - domain[0] / 2);
}

function makeAxis(field, values, scale, geometry, horizontal) {
  const transformed = values.map((value) => scale === "log" ? Math.log10(value) : value);
  let minimum = Math.min(...transformed), maximum = Math.max(...transformed);
  const constant = minimum === maximum;
  if (constant) {
    const lower = minimum - Math.max(0.5, Math.abs(minimum) * 0.05);
    const upper = minimum + Math.max(0.5, Math.abs(minimum) * 0.05);
    if (Number.isFinite(lower) && Number.isFinite(upper) && lower < upper) { minimum = lower; maximum = upper; }
  }
  const domain = [minimum, maximum];
  const ticks = Array.from({ length: 5 }, (_, index) => {
    const fraction = index / 4;
    const transformedValue = constant && minimum === maximum ? minimum : minimum * (1 - fraction) + maximum * fraction;
    const value = scale === "log" ? 10 ** transformedValue : transformedValue;
    const ratio = constant && minimum === maximum ? 0.5 : fraction;
    const position = horizontal
      ? geometry.left + ratio * (geometry.right - geometry.left)
      : geometry.bottom - ratio * (geometry.bottom - geometry.top);
    return { value, transformedValue, ratio, position, label: tickLabel(value) };
  });
  return {
    key: field.key, label: field.label, unit: field.unit, source: field.source, year: field.year, scope: field.scope,
    constant, rawDomain: [Math.min(...values), Math.max(...values)], domain, ticks,
  };
}

export function interpolateExplorerColour(ratio) {
  const t = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0.5;
  const scaled = t * (EXPLORER_CHART_COLOUR_STOPS.length - 1);
  const index = Math.min(EXPLORER_CHART_COLOUR_STOPS.length - 2, Math.floor(scaled));
  const fraction = scaled - index;
  const channels = (color) => [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  const lower = channels(EXPLORER_CHART_COLOUR_STOPS[index]), upper = channels(EXPLORER_CHART_COLOUR_STOPS[index + 1]);
  return `#${lower.map((value, channel) => Math.round(value + (upper[channel] - value) * fraction).toString(16).padStart(2, "0")).join("")}`;
}

function makeEncoding(field, eligible, kind) {
  const counts = emptyAxisCounts();
  const values = eligible.map(({ row }) => {
    const value = field ? row.v[field.key] : null;
    if (field) countValue(counts, value);
    return value;
  });
  const finite = values.filter(Number.isFinite);
  const rawDomain = field && finite.length ? [Math.min(...finite), Math.max(...finite)] : null;
  const constant = Boolean(rawDomain && rawDomain[0] === rawDomain[1]);
  const ratios = values.map((value) => Number.isFinite(value) && rawDomain ? ratioInDomain(value, rawDomain) : null);
  const radii = ratios.map((ratio) => ratio == null ? EXPLORER_CHART_RADIUS.none
    : Math.sqrt(EXPLORER_CHART_RADIUS.min ** 2 + ratio * (EXPLORER_CHART_RADIUS.max ** 2 - EXPLORER_CHART_RADIUS.min ** 2)));
  const colors = ratios.map((ratio) => ratio == null ? MISSING_COLOUR : interpolateExplorerColour(ratio));
  return {
    kind, counts, available: finite.length, missing: eligible.length - finite.length, rawDomain, constant,
    empty: Boolean(field && !finite.length), scale: "linear", ratios, radii, colors,
    ticks: rawDomain ? [0, 0.5, 1].map((ratio) => ({
      ratio, value: rawDomain[0] * (1 - ratio) + rawDomain[1] * ratio,
      label: tickLabel(rawDomain[0] * (1 - ratio) + rawDomain[1] * ratio),
    })) : [],
  };
}

export function buildExplorerChartModel(level, state, options = {}) {
  const rows = selectExplorerRows(level, state);
  const numericFields = (level?.fields || []).filter((field) => field.type === "number" && getExplorerField(level, field.key));
  const choose = (candidate, fallback) => numericFields.find((field) => field.key === candidate) || numericFields[fallback] || numericFields[0] || null;
  const chooseEncoding = (candidate) => numericFields.find((field) => field.key === candidate) || null;
  const xField = choose(options.x, 0), yField = choose(options.y, 1);
  const sizeField = chooseEncoding(options.size), colourField = chooseEncoding(options.colour);
  const scale = SCALE_MODES.includes(options.scale) ? options.scale : "linear";
  const geometry = EXPLORER_CHART_GEOMETRY;
  const excluded = { rows: 0, x: emptyAxisCounts(), y: emptyAxisCounts() };
  const eligible = [];

  for (const row of rows) {
    if (!xField || !yField) continue;
    const values = [row.v[xField.key], row.v[yField.key]];
    values.forEach((value, index) => countValue(index === 0 ? excluded.x : excluded.y, value));
    const finite = values.every(Number.isFinite);
    const positive = scale !== "log" || values.every((value) => value > 0);
    if (xField && yField && finite && positive) eligible.push({ row, x: values[0], y: values[1] });
  }

  excluded.rows = numericFields.length ? rows.length - eligible.length : 0;
  const encoding = { size: makeEncoding(sizeField, eligible, "size"), colour: makeEncoding(colourField, eligible, "colour") };
  excluded.size = encoding.size.counts;
  excluded.colour = encoding.colour.counts;
  let xAxis = null, yAxis = null;
  const points = eligible.map(({ row, x, y }, order) => ({
    id: String(row.id), name: String(row.name), sourceIndex: row.sourceIndex, order, x, y, cx: 0, cy: 0,
    size: sizeField ? row.v[sizeField.key] : null, colour: colourField ? row.v[colourField.key] : null,
    sizeMissing: Boolean(sizeField && !Number.isFinite(row.v[sizeField.key])),
    colourMissing: Boolean(colourField && !Number.isFinite(row.v[colourField.key])),
    radius: sizeField ? encoding.size.radii[order] : EXPLORER_CHART_RADIUS.none,
    color: colourField ? encoding.colour.colors[order] : DEFAULT_COLOUR,
  }));
  if (eligible.length) {
    xAxis = makeAxis(xField, eligible.map((point) => point.x), scale, geometry, true);
    yAxis = makeAxis(yField, eligible.map((point) => point.y), scale, geometry, false);
    eligible.forEach(({ x, y }, order) => {
      const tx = scale === "log" ? Math.log10(x) : x, ty = scale === "log" ? Math.log10(y) : y;
      const xRatio = ratioInDomain(tx, xAxis.domain), yRatio = ratioInDomain(ty, yAxis.domain);
      points[order].cx = geometry.left + xRatio * (geometry.right - geometry.left);
      points[order].cy = geometry.bottom - yRatio * (geometry.bottom - geometry.top);
    });
  }
  const status = !numericFields.length ? "unavailable"
    : !rows.length ? "empty"
      : !points.length ? (excluded.x.zero + excluded.x.negative + excluded.y.zero + excluded.y.negative > 0 && scale === "log" ? "no-positive" : "all-missing")
        : points.length === 1 ? "single"
          : points.every((point) => point.x === points[0].x && point.y === points[0].y) ? "constant" : "ready";
  return {
    level: level?.id || "", total: rows.length, numericFields, xField, yField, sizeField, colourField, scale,
    points, excluded, encoding, xAxis, yAxis, status, geometry,
  };
}

function encodingDescription(label, field, value, missing) {
  if (!field) return `${label}=关闭`;
  const raw = value == null ? "null" : String(value);
  return `${label} ${field.label}=${raw}${field.unit ? ` ${field.unit}` : ""}${missing ? "（缺失/非有限，仅保留 X/Y 点）" : ""}`;
}

function pointDescription(model, point) {
  if (!point) return "聚焦图表后，用方向键逐点导航，Home/End 跳转，Enter 或空格激活当前点并复用地图选择。";
  const value = (axis, raw) => `${axis.label}=${raw}${axis.unit ? ` ${axis.unit}` : ""}`;
  return `${point.name}（${point.id}） · X ${value(model.xAxis, point.x)} · Y ${value(model.yAxis, point.y)} · ${encodingDescription("大小", model.sizeField, point.size, point.sizeMissing)} · ${encodingDescription("颜色", model.colourField, point.colour, point.colourMissing)} · ${point.order + 1}/${model.points.length}`;
}

function encodingLegend(host, kind, field, encoding) {
  host.replaceChildren();
  if (!field) return;
  const title = document.createElement("p");
  title.className = "adv-note";
  title.textContent = `${kind === "size" ? "大小" : "颜色"} · ${field.label}${field.unit ? `（${field.unit}）` : ""} · 仅 linear 原值；${encoding.available} 个有值，${encoding.missing} 个缺失/非有限，缺失不删除 X/Y 点。`;
  host.appendChild(title);
  if (encoding.empty) {
    const empty = document.createElement("span");
    empty.className = "adv-empty";
    empty.textContent = "当前可绘制点在此编码字段上全部为 null/非有限；统一使用缺失视觉，不编造色带或大小域。";
    host.appendChild(empty);
    return;
  }
  const band = document.createElement("div");
  band.className = `adv-scatter-${kind}-legend`;
  band.setAttribute("aria-hidden", "true");
  if (kind === "colour") band.style.background = `linear-gradient(90deg, ${EXPLORER_CHART_COLOUR_STOPS.join(",")})`;
  else for (const radius of [EXPLORER_CHART_RADIUS.min, Math.sqrt((EXPLORER_CHART_RADIUS.min ** 2 + EXPLORER_CHART_RADIUS.max ** 2) / 2), EXPLORER_CHART_RADIUS.max]) {
    const dot = document.createElement("i");
    dot.style.width = dot.style.height = `${radius * 2}px`;
    band.appendChild(dot);
  }
  host.appendChild(band);
  const labels = document.createElement("div");
  labels.className = "adv-scatter-legend-labels";
  for (const tick of encoding.ticks) {
    const label = document.createElement("span");
    label.textContent = tick.label;
    labels.appendChild(label);
  }
  host.appendChild(labels);
  if (encoding.constant) {
    const constant = document.createElement("span");
    constant.className = "adv-note";
    constant.textContent = "编码字段全同值：所有有值点使用中点大小/颜色，原始值不变。";
    host.appendChild(constant);
  }
}

export function createExplorerChart(host, { onActivate } = {}) {
  const descriptionId = `explorer-chart-current-${++chartSequence}`;
  host.innerHTML = `<section class="adv-scatter" data-explorer-chart data-status="unavailable">
    <h4>当前真实结果 · 数值散点图</h4>
    <p class="adv-note">直接派生当前搜索、过滤与稳定排序的全部结果，不受表格 100 行分页限制。位置不是地图空间分布；不使用伪偏移或绝对值。大小与颜色仅使用 linear 原值，不继承坐标 log。</p>
    <div class="adv-axes"><label class="adv-select">X 数值字段 <select data-explorer-chart-x aria-label="散点图 X 数值字段"></select></label>
      <label class="adv-select">Y 数值字段 <select data-explorer-chart-y aria-label="散点图 Y 数值字段"></select></label>
      <label class="adv-select">坐标 <select data-explorer-chart-scale aria-label="散点图坐标刻度"><option value="linear">linear（保留 0 / 负数）</option><option value="log">log（仅严格大于 0）</option></select></label>
      <label class="adv-select">大小 <select data-explorer-chart-size aria-label="散点图大小编码"><option value="">none（统一点径）</option></select></label>
      <label class="adv-select">颜色 <select data-explorer-chart-colour aria-label="散点图颜色编码"><option value="">none（统一颜色）</option></select></label></div>
    <p class="adv-note" role="status" aria-live="polite" data-explorer-chart-summary></p>
    <p class="adv-note" data-explorer-chart-exclusions></p>
    <p class="adv-note" data-explorer-chart-encoding-exclusions></p>
    <p class="adv-empty" role="status" data-explorer-chart-state></p>
    <canvas class="adv-scatter-canvas" data-explorer-chart-canvas width="720" height="360" tabindex="0" role="group"
      aria-label="当前结果数值散点图；方向键导航点，Enter 选择地图记录" aria-describedby="${descriptionId}">当前浏览器不支持 Canvas；真实记录仍可在下表与 CSV 中查看。</canvas>
    <p class="adv-scatter-current" id="${descriptionId}" data-explorer-chart-current aria-live="polite"></p>
    <details data-explorer-chart-metadata><summary class="adv-mini">散点字段的单位、来源、年份与适用范围</summary><div class="adv-fieldinfo" data-explorer-chart-field-info></div></details>
    <p class="adv-note">未实现框选、仅显示已选记录或图表导出；点激活仍调用 Explorer 既有地图选择。大小/颜色设置不进入 URL 或跨重载存储。</p>
  </section>`;
  const $ = (selector) => host.querySelector(selector);
  const section = $("[data-explorer-chart]"), xSelect = $("[data-explorer-chart-x]"), ySelect = $("[data-explorer-chart-y]");
  const scaleSelect = $("[data-explorer-chart-scale]"), sizeSelect = $("[data-explorer-chart-size]"), colourSelect = $("[data-explorer-chart-colour]");
  const canvas = $("[data-explorer-chart-canvas]"), current = $("[data-explorer-chart-current]");
  const context = canvas.getContext("2d");
  let model = null, level = null, explorerState = null, cursor = -1, signature = "", resultSignature = "";
  const chartState = { x: "", y: "", scale: "linear", size: "", colour: "" };

  function showPoint(point) {
    cursor = point?.order ?? -1;
    current.textContent = pointDescription(model, point);
    canvas.dataset.currentId = point?.id || "";
    draw();
  }

  function draw() {
    if (!context || !model) return;
    const ratio = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1));
    canvas.width = Math.round(model.geometry.width * ratio); canvas.height = Math.round(model.geometry.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const { width, height, left, right, top, bottom } = model.geometry;
    context.clearRect(0, 0, width, height); context.fillStyle = "#0c151f"; context.fillRect(0, 0, width, height);
    if (!model.points.length) return;
    context.font = "11px sans-serif"; context.lineWidth = 1; context.strokeStyle = "#263746"; context.fillStyle = "#9aabb9";
    for (const tick of model.xAxis.ticks) {
      context.beginPath(); context.moveTo(tick.position, top); context.lineTo(tick.position, bottom); context.stroke();
      context.textAlign = "center"; context.textBaseline = "top"; context.fillText(tick.label, tick.position, bottom + 8, 105);
    }
    for (const tick of model.yAxis.ticks) {
      context.beginPath(); context.moveTo(left, tick.position); context.lineTo(right, tick.position); context.stroke();
      context.textAlign = "right"; context.textBaseline = "middle"; context.fillText(tick.label, left - 7, tick.position, 66);
    }
    context.strokeStyle = "#718393"; context.strokeRect(left, top, right - left, bottom - top);
    if (!model.sizeField && !model.colourField) {
      context.beginPath(); context.fillStyle = "rgba(236, 188, 96, .62)";
      for (const point of model.points) { context.moveTo(point.cx + EXPLORER_CHART_RADIUS.none, point.cy); context.arc(point.cx, point.cy, EXPLORER_CHART_RADIUS.none, 0, Math.PI * 2); }
      context.fill();
    } else {
      context.globalAlpha = 0.78;
      for (const point of model.points) {
        context.beginPath(); context.arc(point.cx, point.cy, point.radius, 0, Math.PI * 2);
        context.fillStyle = point.color; context.fill();
        context.globalAlpha = 1;
        if (point.sizeMissing) {
          context.setLineDash([2, 2]); context.strokeStyle = "#f2f5f7"; context.lineWidth = 1.2; context.stroke(); context.setLineDash([]);
        }
        if (point.colourMissing) {
          context.beginPath(); context.moveTo(point.cx - point.radius * 0.55, point.cy + point.radius * 0.55);
          context.lineTo(point.cx + point.radius * 0.55, point.cy - point.radius * 0.55); context.strokeStyle = "#f2f5f7"; context.lineWidth = 1; context.stroke();
        }
        context.globalAlpha = 0.78;
      }
      context.globalAlpha = 1;
    }
    context.fillStyle = "#d5dee5"; context.textAlign = "center"; context.textBaseline = "top";
    context.fillText(`${model.xField.label}${model.xField.unit ? ` · ${model.xField.unit}` : ""} · ${model.scale}`, (left + right) / 2, height - 25, right - left);
    context.save(); context.translate(17, (top + bottom) / 2); context.rotate(-Math.PI / 2); context.textBaseline = "middle";
    context.fillText(`${model.yField.label}${model.yField.unit ? ` · ${model.yField.unit}` : ""}`, 0, 0, bottom - top); context.restore();
    const point = model.points[cursor];
    if (point) {
      context.beginPath(); context.arc(point.cx, point.cy, Math.max(6, point.radius + 2), 0, Math.PI * 2); context.strokeStyle = "#ffffff"; context.lineWidth = 1.5; context.stroke();
    }
  }

  function nearestPoint(event) {
    if (!model?.points.length) return null;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * model.geometry.width / rect.width;
    const y = (event.clientY - rect.top) * model.geometry.height / rect.height;
    let nearest = null, distance = 144;
    for (const point of model.points) {
      const candidate = (point.cx - x) ** 2 + (point.cy - y) ** 2;
      if (candidate <= Math.max(distance, (point.radius + 4) ** 2)) { distance = candidate; nearest = point; }
    }
    return nearest;
  }

  function populateAxisSelect(select) {
    if (!model || (select.dataset.level === level.id && select.dataset.collapsed !== "true")) return;
    select.innerHTML = model.numericFields.map((field) => `<option value="${esc(field.key)}">${esc(field.label)}${field.unit ? ` · ${esc(field.unit)}` : ""}</option>`).join("");
    select.dataset.level = level.id; delete select.dataset.collapsed;
  }

  function collapseAxisSelect(select, kind) {
    const field = kind === "x" ? model.xField : model.yField;
    if (!field) return;
    select.innerHTML = `<option value="${esc(field.key)}">${esc(field.label)}${field.unit ? ` · ${esc(field.unit)}` : ""}</option>`;
    select.dataset.level = level.id; select.dataset.collapsed = "true"; select.value = field.key;
  }

  function ensureEncodingOptions(select, kind, populate = true) {
    if (!model || select.dataset.level === level.id) return;
    const options = populate ? [`<option value="">none（统一${kind === "size" ? "点径" : "颜色"}）</option>`]
      .concat(model.numericFields.map((field) => `<option value="${esc(field.key)}">${esc(field.label)}${field.unit ? ` · ${esc(field.unit)}` : ""}</option>`)).join("")
      : [`<option value="">none（统一${kind === "size" ? "点径" : "颜色"}）</option>`];
    select.innerHTML = options; select.dataset.level = populate ? level.id : ""; select.value = chartState[kind];
  }

  function render(nextLevel, nextState) {
    level = nextLevel; explorerState = nextState;
    const nextResultSignature = JSON.stringify([level.id, explorerState.query, explorerState.filter, explorerState.sort]);
    if (nextResultSignature !== resultSignature) {
      resultSignature = nextResultSignature;
      for (const select of [xSelect, ySelect]) { select.dataset.level = ""; delete select.dataset.collapsed; }
    }
    const nextSignature = JSON.stringify([level.id, explorerState.query, explorerState.filter, explorerState.sort, chartState]);
    if (nextSignature === signature) return;
    signature = nextSignature;
    model = buildExplorerChartModel(level, explorerState, chartState);
    chartState.x = model.xField?.key || ""; chartState.y = model.yField?.key || ""; chartState.scale = model.scale;
    chartState.size = model.sizeField?.key || ""; chartState.colour = model.colourField?.key || "";
    signature = JSON.stringify([level.id, explorerState.query, explorerState.filter, explorerState.sort, chartState]);
    if (xSelect.dataset.level !== level.id) {
      const options = model.numericFields.map((field) => `<option value="${esc(field.key)}">${esc(field.label)}${field.unit ? ` · ${esc(field.unit)}` : ""}</option>`).join("");
      xSelect.innerHTML = options; ySelect.innerHTML = options; xSelect.dataset.level = level.id; ySelect.dataset.level = level.id;
      delete xSelect.dataset.collapsed; delete ySelect.dataset.collapsed;
    }
    for (const [select, kind] of [[sizeSelect, "size"], [colourSelect, "colour"]]) {
      if (select.dataset.level && select.dataset.level !== level.id) select.dataset.level = "";
      ensureEncodingOptions(select, kind, Boolean(chartState[kind]));
      select.value = chartState[kind];
    }
    xSelect.value = chartState.x; ySelect.value = chartState.y; scaleSelect.value = chartState.scale;
    if (xSelect.dataset.collapsed === "true") collapseAxisSelect(xSelect, "x");
    if (ySelect.dataset.collapsed === "true") collapseAxisSelect(ySelect, "y");
    const unavailable = !model.numericFields.length;
    xSelect.disabled = unavailable; ySelect.disabled = unavailable; scaleSelect.disabled = unavailable;
    sizeSelect.disabled = unavailable; colourSelect.disabled = unavailable;
    section.dataset.status = model.status; section.dataset.total = String(model.total); section.dataset.points = String(model.points.length);
    section.dataset.x = chartState.x; section.dataset.y = chartState.y; section.dataset.scale = model.scale;
    section.dataset.size = chartState.size; section.dataset.colour = chartState.colour;
    section.dataset.sizeMissing = String(model.excluded.size.missing); section.dataset.colourMissing = String(model.excluded.colour.missing);
    canvas.hidden = !model.points.length; canvas.dataset.currentId = ""; cursor = -1;
    $("[data-explorer-chart-summary]").textContent = unavailable
      ? `当前 ${model.total.toLocaleString("zh-CN")} 条结果，但此层级没有真实 number 字段。`
      : `当前全部结果 ${model.total.toLocaleString("zh-CN")} 条；可绘制 ${model.points.length.toLocaleString("zh-CN")} 点，排除 ${model.excluded.rows.toLocaleString("zh-CN")} 条；跨全部表格分页。`;
    $("[data-explorer-chart-exclusions]").textContent = unavailable ? "" : [
      `X 缺失/非有限 ${model.excluded.x.missing}（null ${model.excluded.x.null}，NaN/±Infinity ${model.excluded.x.nonFinite}）`,
      `Y 缺失/非有限 ${model.excluded.y.missing}（null ${model.excluded.y.null}，NaN/±Infinity ${model.excluded.y.nonFinite}）`,
      model.scale === "log" ? `log 排除：X 0=${model.excluded.x.zero}、负数=${model.excluded.x.negative}；Y 0=${model.excluded.y.zero}、负数=${model.excluded.y.negative}` : "linear 保留真实 0 和负数；null、NaN、Infinity 不绘制。",
    ].join("；");
    $("[data-explorer-chart-encoding-exclusions]").textContent = [
      model.sizeField ? `大小 ${model.sizeField.label}：有值 ${model.encoding.size.available}，缺失/非有限 ${model.excluded.size.missing}（null ${model.excluded.size.null}，NaN/±Infinity ${model.excluded.size.nonFinite}）；虚线轮廓表示大小缺失` : "大小编码关闭",
      model.colourField ? `颜色 ${model.colourField.label}：有值 ${model.encoding.colour.available}，缺失/非有限 ${model.excluded.colour.missing}（null ${model.excluded.colour.null}，NaN/±Infinity ${model.excluded.colour.nonFinite}）；灰色斜线表示颜色缺失` : "颜色编码关闭",
    ].join("；") + "。编码缺失不删除 X/Y 点。";
    const axisConstants = [model.xAxis?.constant ? "X 全同值" : "", model.yAxis?.constant ? "Y 全同值" : ""].filter(Boolean).join("、");
    $("[data-explorer-chart-state]").textContent = model.status === "unavailable" ? "无数值字段，图表保持不可用；表格与 CSV 不受影响。"
      : model.status === "empty" ? "当前结果为空；没有可绘制记录。"
        : model.status === "all-missing" ? "没有 X/Y 均为有限值的记录；全 null 或其他非有限值不会转为 0。"
          : model.status === "no-positive" ? "没有同时满足有限且严格大于 0 的记录；log 的 0 与负数已分别计数并排除。"
            : model.status === "single" ? "仅 1 个可绘制点；显示域留白不代表新增数据。"
              : axisConstants ? `${axisConstants}；仅为可见性扩展该轴显示域，原始值不变。` : "每个点均保留稳定 row.id；悬停或聚焦后使用方向键查看原值。";
    let legendHost = $("[data-explorer-chart-legends]");
    if (!model.sizeField && !model.colourField) legendHost?.remove();
    else {
      if (!legendHost) {
        legendHost = document.createElement("div"); legendHost.dataset.explorerChartLegends = "";
        canvas.after(legendHost);
      }
      legendHost.replaceChildren();
    }
    for (const [kind, field] of [["size", model.sizeField], ["colour", model.colourField]]) if (field) {
      const legend = document.createElement("div"); legend.dataset.explorerChartLegend = kind;
      encodingLegend(legend, kind, field, model.encoding[kind]); legendHost.appendChild(legend);
    }
    const fields = [model.xField, model.yField, model.sizeField, model.colourField].filter(Boolean);
    $("[data-explorer-chart-field-info]").innerHTML = [...new Map(fields.map((field) => [field.key, field])).values()].map((field) => {
      const roles = [["X", model.xField], ["Y", model.yField], ["大小", model.sizeField], ["颜色", model.colourField]].filter(([, selected]) => selected?.key === field.key).map(([role]) => role).join("/");
      return `<p><b>${roles} · ${esc(field.label)}</b>（${esc(field.key)}）· 单位：${esc(field.unit || "无")} · 年份：${esc(field.year)}<br>来源：${esc(field.source)}<br>适用范围：${esc(field.scope)}</p>`;
    }).join("");
    showPoint(null);
  }

  for (const select of [xSelect, ySelect]) {
    select.onfocus = () => populateAxisSelect(select);
    select.onpointerdown = () => populateAxisSelect(select);
  }
  xSelect.onchange = () => { chartState.x = xSelect.value; render(level, explorerState); collapseAxisSelect(xSelect, "x"); };
  ySelect.onchange = () => { chartState.y = ySelect.value; render(level, explorerState); };
  scaleSelect.onchange = () => { chartState.scale = scaleSelect.value; render(level, explorerState); };
  for (const [select, kind] of [[sizeSelect, "size"], [colourSelect, "colour"]]) {
    select.onfocus = () => ensureEncodingOptions(select, kind);
    select.onpointerdown = () => ensureEncodingOptions(select, kind);
    select.onchange = () => { chartState[kind] = select.value; render(level, explorerState); };
  }
  canvas.onpointermove = (event) => showPoint(nearestPoint(event));
  canvas.onpointerleave = () => { if (document.activeElement !== canvas) showPoint(null); };
  canvas.onfocus = () => showPoint(model?.points[Math.max(0, cursor)] || null);
  canvas.onblur = () => showPoint(null);
  canvas.onclick = (event) => { const point = nearestPoint(event); if (point) onActivate?.(point.id); };
  canvas.onkeydown = (event) => {
    if (!model?.points.length) return;
    let point = null;
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) {
      const direction = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1;
      const index = cursor < 0 ? (direction > 0 ? 0 : model.points.length - 1) : (cursor + direction + model.points.length) % model.points.length;
      point = model.points[index];
    } else if (event.key === "Home") point = model.points[0];
    else if (event.key === "End") point = model.points.at(-1);
    else if (event.key === "Enter" || event.key === " ") {
      if (cursor >= 0) onActivate?.(model.points[cursor].id);
      event.preventDefault(); return;
    } else return;
    event.preventDefault(); showPoint(point);
  };
  showPoint(null);
  return { render };
}

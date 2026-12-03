import { esc } from "./core/util.js";
import { getExplorerField, selectExplorerRows } from "./explorerCore.js";

export const EXPLORER_CHART_GEOMETRY = Object.freeze({ width: 720, height: 360, left: 78, right: 696, top: 22, bottom: 292 });
const SCALE_MODES = ["linear", "log"];
let chartSequence = 0;

function emptyAxisCounts() {
  return { missing: 0, null: 0, nonFinite: 0, zero: 0, negative: 0 };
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

export function buildExplorerChartModel(level, state, options = {}) {
  const rows = selectExplorerRows(level, state);
  const numericFields = (level?.fields || []).filter((field) => field.type === "number" && getExplorerField(level, field.key));
  const choose = (candidate, fallback) => numericFields.find((field) => field.key === candidate) || numericFields[fallback] || numericFields[0] || null;
  const xField = choose(options.x, 0), yField = choose(options.y, 1);
  const scale = SCALE_MODES.includes(options.scale) ? options.scale : "linear";
  const geometry = EXPLORER_CHART_GEOMETRY;
  const excluded = { rows: 0, x: emptyAxisCounts(), y: emptyAxisCounts() };
  const eligible = [];

  for (const row of rows) {
    if (!xField || !yField) continue;
    const values = [row.v[xField.key], row.v[yField.key]];
    values.forEach((value, index) => {
      const counts = index === 0 ? excluded.x : excluded.y;
      if (!Number.isFinite(value)) {
        counts.missing++;
        if (value == null) counts.null++; else counts.nonFinite++;
      } else if (value === 0) counts.zero++;
      else if (value < 0) counts.negative++;
    });
    const finite = values.every(Number.isFinite);
    const positive = scale !== "log" || values.every((value) => value > 0);
    if (xField && yField && finite && positive) eligible.push({ row, x: values[0], y: values[1] });
  }

  excluded.rows = numericFields.length ? rows.length - eligible.length : 0;
  let xAxis = null, yAxis = null;
  const points = eligible.map(({ row, x, y }, order) => ({
    id: String(row.id), name: String(row.name), sourceIndex: row.sourceIndex, order, x, y, cx: 0, cy: 0,
  }));
  if (eligible.length) {
    xAxis = makeAxis(xField, eligible.map((point) => point.x), scale, geometry, true);
    yAxis = makeAxis(yField, eligible.map((point) => point.y), scale, geometry, false);
    eligible.forEach(({ row, x, y }, order) => {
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
    level: level?.id || "", total: rows.length, numericFields, xField, yField, scale, points, excluded, xAxis, yAxis, status, geometry,
  };
}

function pointDescription(model, point) {
  if (!point) return "聚焦图表后，用方向键逐点导航，Home/End 跳转，Enter 或空格激活当前点并复用地图选择。";
  const value = (axis, raw) => `${axis.label}=${raw}${axis.unit ? ` ${axis.unit}` : ""}`;
  return `${point.name}（${point.id}） · X ${value(model.xAxis, point.x)} · Y ${value(model.yAxis, point.y)} · ${point.order + 1}/${model.points.length}`;
}

export function createExplorerChart(host, { onActivate } = {}) {
  const descriptionId = `explorer-chart-current-${++chartSequence}`;
  host.innerHTML = `<section class="adv-scatter" data-explorer-chart data-status="unavailable">
    <h4>当前真实结果 · 数值散点图</h4>
    <p class="adv-note">直接派生当前搜索、过滤与稳定排序的全部结果，不受表格 100 行分页限制。位置不是地图空间分布；不使用伪偏移或绝对值。</p>
    <div class="adv-axes"><label class="adv-select">X 数值字段 <select data-explorer-chart-x aria-label="散点图 X 数值字段"></select></label>
      <label class="adv-select">Y 数值字段 <select data-explorer-chart-y aria-label="散点图 Y 数值字段"></select></label>
      <label class="adv-select">坐标 <select data-explorer-chart-scale aria-label="散点图坐标刻度"><option value="linear">linear（保留 0 / 负数）</option><option value="log">log（仅严格大于 0）</option></select></label></div>
    <p class="adv-note" role="status" aria-live="polite" data-explorer-chart-summary></p>
    <p class="adv-note" data-explorer-chart-exclusions></p>
    <p class="adv-empty" role="status" data-explorer-chart-state></p>
    <canvas class="adv-scatter-canvas" data-explorer-chart-canvas width="720" height="360" tabindex="0" role="group"
      aria-label="当前结果数值散点图；方向键导航点，Enter 选择地图记录" aria-describedby="${descriptionId}">当前浏览器不支持 Canvas；真实记录仍可在下表与 CSV 中查看。</canvas>
    <p class="adv-scatter-current" id="${descriptionId}" data-explorer-chart-current aria-live="polite"></p>
    <details data-explorer-chart-metadata><summary class="adv-mini">散点字段的单位、来源、年份与适用范围</summary><div class="adv-fieldinfo" data-explorer-chart-field-info></div></details>
    <p class="adv-note">未实现点大小或颜色编码、框选、仅显示已选记录；点激活仍调用 Explorer 既有地图选择。</p>
  </section>`;
  const $ = (selector) => host.querySelector(selector);
  const section = $("[data-explorer-chart]"), xSelect = $("[data-explorer-chart-x]"), ySelect = $("[data-explorer-chart-y]");
  const scaleSelect = $("[data-explorer-chart-scale]"), canvas = $("[data-explorer-chart-canvas]"), current = $("[data-explorer-chart-current]");
  const context = canvas.getContext("2d");
  let model = null, level = null, explorerState = null, cursor = -1, signature = "";
  const chartState = { x: "", y: "", scale: "linear" };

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
    context.beginPath(); context.fillStyle = "rgba(236, 188, 96, .62)";
    for (const point of model.points) { context.moveTo(point.cx + 2.4, point.cy); context.arc(point.cx, point.cy, 2.4, 0, Math.PI * 2); }
    context.fill();
    context.fillStyle = "#d5dee5"; context.textAlign = "center"; context.textBaseline = "top";
    context.fillText(`${model.xField.label}${model.xField.unit ? ` · ${model.xField.unit}` : ""} · ${model.scale}`, (left + right) / 2, height - 25, right - left);
    context.save(); context.translate(17, (top + bottom) / 2); context.rotate(-Math.PI / 2); context.textBaseline = "middle";
    context.fillText(`${model.yField.label}${model.yField.unit ? ` · ${model.yField.unit}` : ""}`, 0, 0, bottom - top); context.restore();
    const point = model.points[cursor];
    if (point) {
      context.beginPath(); context.arc(point.cx, point.cy, 6, 0, Math.PI * 2); context.strokeStyle = "#ffffff"; context.lineWidth = 1.5; context.stroke();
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
      if (candidate <= distance) { distance = candidate; nearest = point; }
    }
    return nearest;
  }

  function render(nextLevel, nextState) {
    level = nextLevel; explorerState = nextState;
    const nextSignature = JSON.stringify([level.id, explorerState.query, explorerState.filter, explorerState.sort, chartState]);
    if (nextSignature === signature) return;
    signature = nextSignature;
    model = buildExplorerChartModel(level, explorerState, chartState);
    chartState.x = model.xField?.key || ""; chartState.y = model.yField?.key || ""; chartState.scale = model.scale;
    signature = JSON.stringify([level.id, explorerState.query, explorerState.filter, explorerState.sort, chartState]);
    if (xSelect.dataset.level !== level.id) {
      const options = model.numericFields.map((field) => `<option value="${esc(field.key)}">${esc(field.label)}${field.unit ? ` · ${esc(field.unit)}` : ""}</option>`).join("");
      xSelect.innerHTML = options; ySelect.innerHTML = options; xSelect.dataset.level = level.id;
    }
    xSelect.value = chartState.x; ySelect.value = chartState.y; scaleSelect.value = chartState.scale;
    const unavailable = !model.numericFields.length;
    xSelect.disabled = unavailable; ySelect.disabled = unavailable; scaleSelect.disabled = unavailable;
    section.dataset.status = model.status; section.dataset.total = String(model.total); section.dataset.points = String(model.points.length);
    section.dataset.x = chartState.x; section.dataset.y = chartState.y; section.dataset.scale = model.scale;
    canvas.hidden = !model.points.length; canvas.dataset.currentId = ""; cursor = -1;
    $("[data-explorer-chart-summary]").textContent = unavailable
      ? `当前 ${model.total.toLocaleString("zh-CN")} 条结果，但此层级没有真实 number 字段。`
      : `当前全部结果 ${model.total.toLocaleString("zh-CN")} 条；可绘制 ${model.points.length.toLocaleString("zh-CN")} 点，排除 ${model.excluded.rows.toLocaleString("zh-CN")} 条；跨全部表格分页。`;
    $("[data-explorer-chart-exclusions]").textContent = unavailable ? "" : [
      `X 缺失/非有限 ${model.excluded.x.missing}（null ${model.excluded.x.null}，NaN/±Infinity ${model.excluded.x.nonFinite}）`,
      `Y 缺失/非有限 ${model.excluded.y.missing}（null ${model.excluded.y.null}，NaN/±Infinity ${model.excluded.y.nonFinite}）`,
      model.scale === "log" ? `log 排除：X 0=${model.excluded.x.zero}、负数=${model.excluded.x.negative}；Y 0=${model.excluded.y.zero}、负数=${model.excluded.y.negative}` : "linear 保留真实 0 和负数；null、NaN、Infinity 不绘制。",
    ].join("；");
    const axisConstants = [model.xAxis?.constant ? "X 全同值" : "", model.yAxis?.constant ? "Y 全同值" : ""].filter(Boolean).join("、");
    $("[data-explorer-chart-state]").textContent = model.status === "unavailable" ? "无数值字段，图表保持不可用；表格与 CSV 不受影响。"
      : model.status === "empty" ? "当前结果为空；没有可绘制记录。"
        : model.status === "all-missing" ? "没有 X/Y 均为有限值的记录；全 null 或其他非有限值不会转为 0。"
          : model.status === "no-positive" ? "没有同时满足有限且严格大于 0 的记录；log 的 0 与负数已分别计数并排除。"
            : model.status === "single" ? "仅 1 个可绘制点；显示域留白不代表新增数据。"
              : axisConstants ? `${axisConstants}；仅为可见性扩展该轴显示域，原始值不变。` : "每个点均保留稳定 row.id；悬停或聚焦后使用方向键查看原值。";
    $("[data-explorer-chart-field-info]").innerHTML = [model.xField, model.yField].filter(Boolean).map((field, index) => `<p><b>${index === 0 ? "X" : "Y"} · ${esc(field.label)}</b>（${esc(field.key)}）· 单位：${esc(field.unit || "无")} · 年份：${esc(field.year)}<br>来源：${esc(field.source)}<br>适用范围：${esc(field.scope)}</p>`).join("");
    showPoint(null);
  }

  xSelect.onchange = () => { chartState.x = xSelect.value; render(level, explorerState); };
  ySelect.onchange = () => { chartState.y = ySelect.value; render(level, explorerState); };
  scaleSelect.onchange = () => { chartState.scale = scaleSelect.value; render(level, explorerState); };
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

import { esc } from "../format.js";

const EXPECTED_QUERY = Object.freeze({
  start: "2020-01-01", end_exclusive: "2025-01-01", min_magnitude: 4.5, lat: [17, 55], lon: [72, 136],
});
const EXPECTED_UNITS = Object.freeze({
  coordinates: "degrees", depth_km: "kilometres", magnitude: "event-published magnitude scale",
});
const SORTS = new Set(["original", "time", "id", "place", "province_id", "magnitude", "depth_km"]);
const SORT_LABELS = {
  original: "生产文件原始顺序", time: "事件时间", id: "USGS ID", place: "地点", province_id: "province_id",
  magnitude: "震级", depth_km: "深度（km）",
};
const DEFAULT_VIEW = Object.freeze({
  query: "", year: "all", minMagnitude: "", maxMagnitude: "", minDepth: "", maxDepth: "",
  sort: "original", direction: "asc", page: 1, pageSize: 25,
});

function fail(message) {
  throw new Error(`Invalid earthquake event catalogue: ${message}`);
}

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} must be an object`);
  return value;
}

function text(value, label) {
  if (typeof value !== "string" || !value.trim()) fail(`${label} must be non-empty text`);
  return value;
}

function nullableNumber(value, label) {
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) fail(`${label} must be null or a finite number`);
  return value;
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function reconcileCounts(actual, published, label) {
  object(published, label);
  const keys = new Set([...Object.keys(actual), ...Object.keys(published)]);
  for (const key of keys) if (actual[key] !== published[key]) fail(`${label} ${key} does not match records`);
}

function eventModel(event, index, query) {
  object(event, `event ${index}`);
  const row = { ...event, sourceIndex: index };
  for (const field of ["id", "place", "province_id", "source", "time", "updated", "status", "state", "event_kind"]) {
    text(row[field], `event ${index} ${field}`);
  }
  if (row.event_kind !== "recorded_earthquake") fail(`${row.id} event_kind is not a recorded earthquake`);
  if (row.magnitude_type !== null) text(row.magnitude_type, `${row.id} magnitude_type`);
  nullableNumber(row.magnitude, `${row.id} magnitude`);
  nullableNumber(row.depth_km, `${row.id} depth_km`);
  if (!Number.isInteger(row.year)) fail(`${row.id} year must be an integer`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(row.time) || !Number.isFinite(Date.parse(row.time))) {
    fail(`${row.id} time must be an explicit UTC ISO string`);
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(row.updated) || !Number.isFinite(Date.parse(row.updated))) {
    fail(`${row.id} updated must be an explicit UTC ISO string`);
  }
  if (row.year !== new Date(row.time).getUTCFullYear()) fail(`${row.id} year does not match its UTC time`);
  if (row.magnitude !== null && row.magnitude < query.min_magnitude) fail(`${row.id} is below the query magnitude`);
  const start = Date.parse(`${query.start}T00:00:00.000Z`), end = Date.parse(`${query.end_exclusive}T00:00:00.000Z`);
  const time = Date.parse(row.time);
  if (time < start || time >= end) fail(`${row.id} is outside the query time window`);
  if (!Array.isArray(row.coordinates) || row.coordinates.length !== 2 || !row.coordinates.every(Number.isFinite)) {
    fail(`${row.id} coordinates must be finite longitude/latitude`);
  }
  const [longitude, latitude] = row.coordinates;
  if (latitude < query.lat[0] || latitude > query.lat[1] || longitude < query.lon[0] || longitude > query.lon[1]) {
    fail(`${row.id} is outside the query spatial window`);
  }
  return row;
}

export function buildEventCatalog(file, sources) {
  object(file, "disasters");
  if (!Array.isArray(file.events)) fail("events must be an array");
  object(file.query, "query");
  for (const [key, expected] of Object.entries(EXPECTED_QUERY)) {
    if (!sameJson(file.query[key], expected)) fail(`query ${key} does not match the fixed USGS contract`);
  }
  object(file.units, "units");
  for (const [key, expected] of Object.entries(EXPECTED_UNITS)) {
    if (file.units[key] !== expected) fail(`units ${key} does not match the USGS contract`);
  }
  if (!Array.isArray(sources) || !Array.isArray(file.sources)) fail("sources must be arrays");
  const sourceById = new Map(sources.map((source) => [source?.id, source]));
  const sourceRows = file.sources.map((id) => {
    const source = sourceById.get(id);
    if (!source) fail(`unknown source ${id}`);
    for (const field of ["title", "publisher", "homepage", "description", "license", "vintage"]) text(source[field], `${id} ${field}`);
    return source;
  });
  const events = file.events.map((event, index) => eventModel(event, index, file.query));
  const ids = new Set();
  for (const event of events) {
    if (ids.has(event.id)) fail(`duplicate event ${event.id}`);
    ids.add(event.id);
  }
  const byYear = {}, byProvince = {};
  for (const event of events) {
    byYear[event.year] = (byYear[event.year] || 0) + 1;
    byProvince[event.state] = (byProvince[event.state] || 0) + 1;
  }
  const depths = events.map((event) => event.depth_km).filter((value) => value !== null);
  const magnitudes = events.map((event) => event.magnitude).filter((value) => value !== null);
  const depthRange = depths.length ? [Math.min(...depths), Math.max(...depths)] : null;
  const maxMagnitude = magnitudes.length ? Math.max(...magnitudes) : null;
  object(file.summary, "summary");
  if (file.summary.count !== events.length) fail("summary count does not match events");
  reconcileCounts(byYear, file.summary.by_year, "summary by_year");
  reconcileCounts(byProvince, file.summary.by_province, "summary by_province");
  if (!sameJson(file.summary.depth_range_km, depthRange)) fail("summary depth_range_km does not match records");
  if (file.summary.max_magnitude !== maxMagnitude) fail("summary max_magnitude does not match records");
  const eventSources = [...new Set(events.map((event) => event.source))];
  if (!sameJson(eventSources, file.sources)) fail("event sources do not reconcile with the source registry");
  object(file.unavailable, "unavailable");
  for (const field of ["deaths", "declarations", "fema_equivalent", "losses"]) {
    if (file.unavailable[field] !== null) fail(`unavailable ${field} must remain null`);
  }
  return {
    events,
    count: events.length,
    query: { ...file.query, lat: [...file.query.lat], lon: [...file.query.lon] },
    units: { ...file.units },
    sources: sourceRows,
    byYear,
    byProvince,
    years: Object.keys(byYear).map(Number).sort((a, b) => a - b),
    depthRange,
    maxMagnitude,
    status: text(file.status, "status"),
    vintage: text(file.vintage, "vintage"),
    note: text(file.note, "note"),
    unavailable: { ...file.unavailable },
  };
}

function numericInput(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(number) ? number : null;
}

function normalizedView(view = {}) {
  if (!view || typeof view !== "object" || Array.isArray(view)) view = {};
  const yearValue = view.year === "all" || view.year === "" || view.year == null ? null : Number(view.year);
  const pageSize = Number.isInteger(view.pageSize) ? Math.max(1, Math.min(100, view.pageSize)) : DEFAULT_VIEW.pageSize;
  const numericPage = Number(view.page);
  return {
    query: typeof view.query === "string" ? view.query.slice(0, 200) : "",
    year: Number.isInteger(yearValue) ? yearValue : null,
    minMagnitude: numericInput(view.minMagnitude), maxMagnitude: numericInput(view.maxMagnitude),
    minDepth: numericInput(view.minDepth), maxDepth: numericInput(view.maxDepth),
    sort: SORTS.has(view.sort) ? view.sort : DEFAULT_VIEW.sort,
    direction: view.direction === "desc" ? "desc" : "asc",
    page: Number.isFinite(numericPage) ? Math.max(1, Math.trunc(numericPage)) : 1,
    pageSize,
  };
}

function compareText(a, b) {
  return String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" });
}

export function queryEventCatalog(model, view = {}) {
  if (!model || !Array.isArray(model.events)) fail("query expects a built catalogue");
  const normalized = normalizedView(view);
  const needle = normalized.query.trim().toLowerCase();
  const hasDepthFilter = normalized.minDepth !== null || normalized.maxDepth !== null;
  const filtered = model.events.filter((event) => {
    if (needle && ![event.id, event.place, event.province_id].some((value) => value.toLowerCase().includes(needle))) return false;
    if (normalized.year !== null && event.year !== normalized.year) return false;
    if (normalized.minMagnitude !== null && (event.magnitude === null || event.magnitude < normalized.minMagnitude)) return false;
    if (normalized.maxMagnitude !== null && (event.magnitude === null || event.magnitude > normalized.maxMagnitude)) return false;
    if (hasDepthFilter && event.depth_km === null) return false;
    if (normalized.minDepth !== null && event.depth_km < normalized.minDepth) return false;
    if (normalized.maxDepth !== null && event.depth_km > normalized.maxDepth) return false;
    return true;
  });
  const direction = normalized.direction === "desc" ? -1 : 1;
  const sorted = filtered.sort((a, b) => {
    if (normalized.sort === "original") return (a.sourceIndex - b.sourceIndex) * direction;
    const av = a[normalized.sort], bv = b[normalized.sort];
    if (av === null || bv === null) {
      if (av === null && bv !== null) return 1;
      if (bv === null && av !== null) return -1;
    } else {
      const compared = typeof av === "number" && typeof bv === "number" ? av - bv : compareText(av, bv);
      if (compared) return compared * direction;
    }
    return a.sourceIndex - b.sourceIndex;
  });
  const pageCount = Math.max(1, Math.ceil(sorted.length / normalized.pageSize));
  const page = Math.min(normalized.page, pageCount);
  const start = (page - 1) * normalized.pageSize;
  return {
    ...normalized, page, pageCount, total: model.events.length, matched: sorted.length,
    start, end: Math.min(start + normalized.pageSize, sorted.length), rows: sorted.slice(start, start + normalized.pageSize),
  };
}

export function earthquakeLayerHref(currentHash = "") {
  const params = new URLSearchParams(String(currentHash).replace(/^#/, ""));
  const current = params.get("layers");
  const layers = new Set(current === null ? [] : current.split(",").map((id) => id.trim()).filter((id) => id && id !== "none"));
  layers.add("earthquakes");
  params.set("layers", [...layers].join(","));
  params.delete("page");
  return `#${params.toString()}`;
}

function externalHref(value) {
  return /^https?:\/\//i.test(value) ? value : "";
}

function valueText(value) {
  return value === null ? "null" : String(value);
}

function sortHeader(field, label, result) {
  const active = result.sort === field;
  const ariaSort = active ? (result.direction === "asc" ? "ascending" : "descending") : "none";
  return `<th scope="col" aria-sort="${ariaSort}" data-sort-field="${field}">${esc(label)}${active ? `<span class="sort-indicator" aria-hidden="true">${result.direction === "asc" ? "↑" : "↓"}</span>` : ""}</th>`;
}

function eventRow(event) {
  return `<tr data-event-id="${esc(event.id)}" data-event-year="${event.year}" data-event-magnitude="${event.magnitude === null ? "null" : event.magnitude}" data-event-depth="${event.depth_km === null ? "null" : event.depth_km}">
    <th scope="row" data-label="USGS ID"><code>${esc(event.id)}</code></th>
    <td data-label="地点（USGS 原文）" class="event-place">${esc(event.place)}</td>
    <td data-label="事件时间"><time datetime="${esc(event.time)}">${esc(event.time)}</time><small>year=${event.year}</small></td>
    <td data-label="province_id"><code>${esc(event.province_id)}</code><small>state=${esc(event.state)}</small></td>
    <td class="num" data-label="震级 / scale">${esc(valueText(event.magnitude))}<small>magnitude_type=${esc(valueText(event.magnitude_type))}</small></td>
    <td class="num" data-label="深度（km）">${esc(valueText(event.depth_km))}</td>
    <td data-label="审核状态 / updated"><code>${esc(event.status)}</code><small>${esc(event.updated)}</small></td>
    <td data-label="来源"><code>${esc(event.source)}</code></td>
  </tr>`;
}

function pagination(result) {
  const pages = [];
  for (let page = 1; page <= result.pageCount; page++) {
    if (page === 1 || page === result.pageCount || Math.abs(page - result.page) <= 1) pages.push(page);
  }
  let previous = 0;
  const buttons = pages.map((page) => {
    const gap = previous && page > previous + 1 ? `<span aria-hidden="true">…</span>` : "";
    previous = page;
    return `${gap}<button type="button" data-event-page="${page}" ${page === result.page ? 'aria-current="page"' : ""} aria-label="地震目录第 ${page} 页">${page}</button>`;
  }).join("");
  return `<nav class="event-pagination" aria-label="地震事件目录分页"><button type="button" data-event-page="${Math.max(1, result.page - 1)}" ${result.page <= 1 ? "disabled" : ""}>上一页</button>${buttons}<button type="button" data-event-page="${Math.min(result.pageCount, result.page + 1)}" ${result.page >= result.pageCount ? "disabled" : ""}>下一页</button></nav>`;
}

export function renderEventCatalog(file, sources, currentHash = "", view = {}) {
  const model = buildEventCatalog(file, sources), result = queryEventCatalog(model, view);
  const query = model.query, source = model.sources[0], href = externalHref(source.homepage);
  const years = model.years.map((year) => `${year}=${model.byYear[year]}`).join(" · ");
  return `<section class="event-catalog" data-event-catalog data-status="ready" data-event-count="${model.count}" data-source-count="${model.sources.length}" aria-labelledby="event-catalog-title">
    <div class="event-catalog-head"><h3 class="grp" id="event-catalog-title">USGS 真实物理事件目录 <span>由生产 disasters.json 动态派生</span></h3><a class="event-layer-link" data-event-link="earthquakes" href="${esc(earthquakeLayerHref(currentHash))}">在地图中显示既有 earthquakes 图层</a></div>
    <p><b>${model.count.toLocaleString("zh-CN")} 条记录</b>，全部稳定 USGS ID 按生产文件顺序保留。固定查询：<b>M≥${query.min_magnitude}</b>、<b>${query.start} 至 ${query.end_exclusive}（排他结束）</b>、<b>${query.lat[0]}–${query.lat[1]}°N / ${query.lon[0]}–${query.lon[1]}°E</b>；只保留落入现有中国省级几何的事件点。</p>
    <p class="muted">${href ? `<a href="${esc(href)}" target="_blank" rel="noopener" data-event-source="${esc(source.id)}">${esc(source.title)}</a>` : esc(source.title)} · ${esc(source.publisher)} · ${esc(model.vintage)}。年份对账：${esc(years)}。震级使用事件发布的 scale（${esc(model.units.magnitude)}），深度单位为 km；时间与 updated 原样展示记录中的 UTC 字符串，不做本地时区转换，地点保留 USGS 原文。</p>
    <p class="muted">事件不是灾害声明、损失、死亡或风险等级；deaths / declarations / losses / fema_equivalent 均为 null。地图链接只切换既有图层并保留其他 hash 状态，不选择单个事件、不发明事件 ID URL 或新地点坐标。</p>
    <div class="event-controls" role="group" aria-label="地震事件搜索、筛选与排序">
      <label class="event-search">搜索 USGS ID / place / province_id<input type="search" data-event-search value="${esc(result.query)}" maxlength="200" autocomplete="off" spellcheck="false" aria-controls="event-catalog-table" placeholder="例如：us70006t1x、Zigong、510000"></label>
      <label>年份<select data-event-year-filter><option value="all">全部真实年份</option>${model.years.map((year) => `<option value="${year}" ${result.year === year ? "selected" : ""}>${year}（${model.byYear[year]}）</option>`).join("")}</select></label>
      <label>最小震级<input type="number" data-event-min-magnitude value="${esc(view.minMagnitude ?? "")}" step="any" inputmode="decimal" aria-controls="event-catalog-table"></label>
      <label>最大震级<input type="number" data-event-max-magnitude value="${esc(view.maxMagnitude ?? "")}" step="any" inputmode="decimal" aria-controls="event-catalog-table"></label>
      <label>最小深度（km）<input type="number" data-event-min-depth value="${esc(view.minDepth ?? "")}" step="any" inputmode="decimal" aria-controls="event-catalog-table"></label>
      <label>最大深度（km）<input type="number" data-event-max-depth value="${esc(view.maxDepth ?? "")}" step="any" inputmode="decimal" aria-controls="event-catalog-table"></label>
      <label>排序字段<select data-event-sort>${Object.entries(SORT_LABELS).map(([value, label]) => `<option value="${value}" ${value === result.sort ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
      <button type="button" class="event-direction" data-event-direction="${result.direction}" aria-label="切换排序方向；当前${result.direction === "desc" ? "降序" : "升序"}，数值 null 始终最后">${result.direction === "desc" ? "降序 ↓" : "升序 ↑"}<small>null 最后 · ties 保持原顺序</small></button>
      <button type="button" class="event-reset" data-event-reset>重置目录</button>
    </div>
    <p class="event-result-status" data-event-result-status role="status" aria-live="polite">匹配 ${result.matched.toLocaleString("zh-CN")} / ${result.total.toLocaleString("zh-CN")} 条目录记录；第 ${result.page} / ${result.pageCount} 页${result.matched ? `，显示第 ${result.start + 1}–${result.end} 条` : ""}。</p>
    <table class="event-catalog-table" id="event-catalog-table" data-event-page="${result.page}" data-event-page-count="${result.pageCount}" data-event-matched="${result.matched}">
      <caption>生产 USGS 记录；数值排序 null-last，真实 0 与 null 分开</caption>
      <thead><tr>${sortHeader("id", "USGS ID", result)}${sortHeader("place", "地点（USGS 原文）", result)}${sortHeader("time", "事件时间 / year", result)}${sortHeader("province_id", "province_id / state", result)}${sortHeader("magnitude", "震级 / scale", result)}${sortHeader("depth_km", "深度（km）", result)}<th scope="col">status / updated</th><th scope="col">source</th></tr></thead>
      <tbody>${result.rows.length ? result.rows.map(eventRow).join("") : `<tr class="event-empty"><td colspan="8">没有符合当前筛选条件的目录记录；这不等于全国无地震，也不表示无灾害、损失或死亡。请修改筛选条件。</td></tr>`}</tbody>
    </table>
    ${pagination(result)}
  </section>`;
}

export function renderEventStatus(status, error = null) {
  const safe = ["loading", "unavailable", "failed"].includes(status) ? status : "failed";
  const copy = {
    loading: ["正在加载真实 USGS 事件目录", "通过既有 app.loadData 缓存加载 disasters.json；与地震地图图层共享同一请求。"],
    unavailable: ["地震事件数据不可用", "disasters.json 返回 null 或 404；目录保持不可用，不生成演示事件。"],
    failed: ["地震事件数据加载失败", "共享加载器报告失败；不自动重试，也不以空值或 0 代替生产记录。"],
  }[safe];
  return `<section class="event-catalog event-status" data-event-catalog data-status="${safe}" role="status" aria-live="polite"><h3 class="grp">${copy[0]}</h3><p>${copy[1]}</p>${safe === "failed" && error?.message ? `<p class="muted">${esc(error.message)}</p>` : ""}</section>`;
}

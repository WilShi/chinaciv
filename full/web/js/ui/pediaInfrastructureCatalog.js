import { esc } from "../format.js";

const LAYERS = new Set(["roads", "rail", "hubs"]);
const METRICS = ["passengers", "cargo_tonnes", "movements"];
const SORTS = new Set(["name", "caac_name", "iata", "icao", "id", "elevation_ft", "rank", ...METRICS]);
const SORT_LABELS = {
  name: "英文名", caac_name: "CAAC 审核名", iata: "IATA", icao: "ICAO", id: "稳定 ID",
  elevation_ft: "海拔（英尺）", rank: "CAAC 排名", passengers: "旅客（人次）",
  cargo_tonnes: "货邮（吨）", movements: "起降（架次）",
};
const DEFAULT_VIEW = Object.freeze({ query: "", sort: "passengers", direction: "desc", page: 1, pageSize: 25 });

function fail(message) {
  throw new Error(`Invalid infrastructure catalogue: ${message}`);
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

function sourceDetails(file, sources) {
  if (!Array.isArray(sources)) fail("sources must be an array");
  const byId = new Map(sources.map((source) => [source?.id, source]));
  if (!Array.isArray(file.sources)) fail("sources registry must be an array");
  return file.sources.map((id) => {
    const source = byId.get(id);
    if (!source) fail(`unknown source ${id}`);
    for (const field of ["title", "publisher", "homepage", "description", "license", "vintage"]) text(source[field], `${id} ${field}`);
    return source;
  });
}

function transportModel(kind, definitions, links, file) {
  if (!Array.isArray(definitions) || !Array.isArray(links)) fail(`${kind} definitions and links must be arrays`);
  const classes = definitions.map((definition, index) => ({ ...object(definition, `${kind} class ${index}`), index, count: 0 }));
  const ids = new Set();
  for (const definition of classes) {
    text(definition.id, `${kind} class id`);
    text(definition.name, `${kind} class name`);
    if (ids.has(definition.id)) fail(`duplicate ${kind} class ${definition.id}`);
    ids.add(definition.id);
  }
  for (const [index, link] of links.entries()) {
    if (!Array.isArray(link) || !Number.isInteger(link[2]) || !classes[link[2]]) fail(`${kind} link ${index} has an invalid class`);
    classes[link[2]].count++;
  }
  return { count: links.length, classes, rule: text(file.rules?.[kind], `${kind} rule`), layer: kind };
}

function airportModel(airport, index) {
  object(airport, `airport ${index}`);
  const row = { ...airport, sourceIndex: index };
  for (const field of ["id", "name", "type", "source"]) text(row[field], `airport ${index} ${field}`);
  for (const field of ["caac_name", "iata", "icao", "ident", "join_method", "statistics_source", "tier_note"]) {
    if (row[field] !== null && row[field] !== undefined && typeof row[field] !== "string") fail(`${row.id} ${field} must be text or null`);
  }
  for (const field of [...METRICS, "passengers_previous", "cargo_previous", "movements_previous", "passengers_change_pct",
    "cargo_change_pct", "movements_change_pct", "elevation_ft", "rank", "year"]) nullableNumber(row[field] ?? null, `${row.id} ${field}`);
  if (row.statistics_source === "caac_2024") {
    if (!row.caac_name || !row.join_method || row.year !== 2024) fail(`${row.id} has an incomplete CAAC join`);
  } else {
    for (const field of ["caac_name", "join_method", "statistics_source", "year", "rank", ...METRICS,
      "passengers_previous", "cargo_previous", "movements_previous", "passengers_change_pct", "cargo_change_pct", "movements_change_pct"]) {
      if (row[field] !== null) fail(`${row.id} unjoined ${field} must remain null`);
    }
  }
  return row;
}

function portModel(port, index) {
  object(port, `port ${index}`);
  const row = { ...port, sourceIndex: index };
  for (const field of ["id", "name", "source", "source_table", "location_status"]) text(row[field], `port ${index} ${field}`);
  nullableNumber(row.tons_10k, `${row.id} tons_10k`);
  nullableNumber(row.tons, `${row.id} tons`);
  nullableNumber(row.year, `${row.id} year`);
  if (row.tons_10k === null || row.tons === null || Math.abs(row.tons - row.tons_10k * 10000) > 1e-6) fail(`${row.id} ton units do not reconcile`);
  if (row.location_status === "unavailable_not_reviewed") {
    for (const field of ["cell", "coordinates", "x", "y", "province_id", "state", "point_accuracy"]) {
      if (row[field] !== null) fail(`${row.id} unreviewed ${field} must remain null`);
    }
  }
  return row;
}

function sumExact(rows, field) {
  return rows.length > 0 && rows.every((row) => Number.isFinite(row[field]))
    ? rows.reduce((sum, row) => sum + row[field], 0) : null;
}

export function buildInfrastructureCatalog(file, sources) {
  object(file, "infrastructure");
  for (const field of ["roads", "rail", "airports", "ports"]) if (!Array.isArray(file[field])) fail(`${field} must be an array`);
  object(file.caac, "caac");
  object(file.port_statistics, "port_statistics");
  object(file.vintage, "vintage");
  const sourceRows = sourceDetails(file, sources);
  const airports = file.airports.map(airportModel);
  const ids = new Set();
  for (const airport of airports) {
    if (ids.has(airport.id)) fail(`duplicate airport ${airport.id}`);
    ids.add(airport.id);
  }
  const joined = airports.filter((airport) => airport.statistics_source === "caac_2024");
  if (joined.length !== file.caac.joined) fail(`CAAC joined ${file.caac.joined} does not match ${joined.length} airport records`);
  if (!Array.isArray(file.caac.unmatched) || file.caac.source_rows !== joined.length + file.caac.unmatched.length) fail("CAAC source_rows does not reconcile");
  const ports = file.ports.map(portModel);
  const portIds = new Set();
  for (const port of ports) {
    if (portIds.has(port.id)) fail(`duplicate port ${port.id}`);
    portIds.add(port.id);
    if (!sourceRows.some((source) => source.id === port.source)) fail(`${port.id} references unknown source ${port.source}`);
  }
  if (file.port_statistics.named_ports !== ports.length) fail("port named_ports does not reconcile");
  return {
    version: file.version,
    status: file.status,
    vintage: { ...file.vintage },
    rules: { ...file.rules },
    sources: sourceRows,
    roads: transportModel("roads", file.road_classes, file.roads, file),
    rail: transportModel("rail", file.rail_tiers, file.rail, file),
    airports,
    caac: { ...file.caac, joinedRecords: joined.length, unjoinedRecords: airports.length - joined.length },
    ports,
    portStatistics: {
      ...file.port_statistics,
      listedSum10kTonnes: sumExact(ports, "tons_10k"),
      listedSumTonnes: sumExact(ports, "tons"),
    },
    counts: {
      roads: file.roads.length, rail: file.rail.length, airports: airports.length,
      caacJoined: joined.length, caacSourceRows: file.caac.source_rows, ports: ports.length,
    },
  };
}

function normalizeView(view = {}) {
  if (!view || typeof view !== "object" || Array.isArray(view)) view = {};
  const query = typeof view.query === "string" ? view.query.slice(0, 200) : "";
  const sort = SORTS.has(view.sort) ? view.sort : DEFAULT_VIEW.sort;
  const direction = view.direction === "asc" || view.direction === "desc" ? view.direction : DEFAULT_VIEW.direction;
  const pageSize = Number.isInteger(view.pageSize) ? Math.max(1, Math.min(100, view.pageSize)) : DEFAULT_VIEW.pageSize;
  const page = Number.isFinite(Number(view.page)) ? Math.max(1, Math.trunc(Number(view.page))) : 1;
  return { query, sort, direction, page, pageSize };
}

function compareText(a, b) {
  return String(a ?? "").localeCompare(String(b ?? ""), "zh-CN", { numeric: true, sensitivity: "base" });
}

export function queryInfrastructureAirports(model, view = {}) {
  if (!model || !Array.isArray(model.airports)) fail("query expects a built catalogue");
  const normalized = normalizeView(view);
  const needle = normalized.query.trim().toLowerCase();
  const filtered = model.airports.filter((airport) => !needle || [airport.caac_name, airport.name, airport.iata,
    airport.icao, airport.ident, airport.id].some((value) => typeof value === "string" && value.toLowerCase().includes(needle)));
  const direction = normalized.direction === "asc" ? 1 : -1;
  const sorted = filtered.map((airport, filterIndex) => ({ airport, filterIndex })).sort((a, b) => {
    const av = a.airport[normalized.sort], bv = b.airport[normalized.sort];
    if (av == null || bv == null) {
      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
    } else {
      const compared = typeof av === "number" && typeof bv === "number" ? av - bv : compareText(av, bv);
      if (compared) return compared * direction;
    }
    return a.airport.sourceIndex - b.airport.sourceIndex || a.filterIndex - b.filterIndex;
  }).map(({ airport }) => airport);
  const pageCount = Math.max(1, Math.ceil(sorted.length / normalized.pageSize));
  const page = Math.min(normalized.page, pageCount);
  const start = (page - 1) * normalized.pageSize;
  return {
    ...normalized, page, pageCount, total: model.airports.length, matched: sorted.length,
    start, end: Math.min(start + normalized.pageSize, sorted.length), rows: sorted.slice(start, start + normalized.pageSize),
  };
}

export function infrastructureLayerHref(layer, currentHash = "") {
  if (!LAYERS.has(layer)) fail("unknown map layer");
  const params = new URLSearchParams(String(currentHash).replace(/^#/, ""));
  const current = params.get("layers");
  if (current !== null) {
    const layers = new Set(current.split(",").map((id) => id.trim()).filter((id) => id && id !== "none"));
    layers.add(layer);
    params.set("layers", [...layers].join(","));
  }
  params.delete("page");
  const value = params.toString();
  return value ? `#${value}` : "#";
}

function numberText(value, maximumFractionDigits = 3) {
  return value === null ? "null" : Number(value.toFixed(maximumFractionDigits)).toLocaleString("zh-CN", { maximumFractionDigits });
}

function externalHref(value) {
  return /^https?:\/\//i.test(value) ? value : "";
}

function sourceLink(source, attribute = "") {
  const href = externalHref(source.homepage);
  return href ? `<a href="${esc(href)}" target="_blank" rel="noopener"${attribute}>${esc(source.title)}</a>` : esc(source.title);
}

function sourceById(model, id) {
  return model.sources.find((source) => source.id === id);
}

function layerLink(layer, label, currentHash) {
  return `<a class="infrastructure-layer-link" data-infrastructure-link="${layer}" href="${esc(infrastructureLayerHref(layer, currentHash))}" aria-label="${esc(label)}；关闭典籍并保留现有地址状态">${esc(label)}</a>`;
}

function transportSection(model, kind, title, currentHash) {
  const transport = model[kind], source = sourceById(model, "natural_earth_transport");
  return `<section class="infrastructure-transport" data-infrastructure-transport="${kind}" data-link-count="${transport.count}">
    <div class="infrastructure-section-head"><h4>${esc(title)} · ${transport.count.toLocaleString("zh-CN")} 条相邻网格连接</h4>${layerLink(transport.layer, `在地图中显示${title}`, currentHash)}</div>
    <p>${esc(transport.rule)}</p>
    <ul class="infrastructure-class-list">${transport.classes.map((definition) => `<li><b>${esc(definition.name)}</b> <code>${esc(definition.id)}</code>：${definition.count.toLocaleString("zh-CN")} 条</li>`).join("")}</ul>
    <p class="muted">${sourceLink(source, ` data-infrastructure-source="${esc(source.id)}"`)} · ${esc(model.vintage.transport)}。这里只列出概化线生成的既有网格连接，不计算路线长度、旅行时间、流量或 OD。</p>
  </section>`;
}

function changeText(value, previous) {
  return value === null ? "变化=null（缺失不计算）" : `变化=${numberText(value, 1)}%（沿用 CAAC 原百分比）；上年=${numberText(previous)}`;
}

function metricCell(row, field, label) {
  const change = row[`${field === "cargo_tonnes" ? "cargo" : field === "passengers" ? "passengers" : "movements"}_change_pct`];
  const previous = row[`${field === "cargo_tonnes" ? "cargo" : field === "passengers" ? "passengers" : "movements"}_previous`];
  return `<td class="num infrastructure-metric" data-label="${esc(label)}" data-value="${row[field] === null ? "null" : row[field]}"><b>${numberText(row[field])}</b><small>${esc(changeText(change, previous))}</small></td>`;
}

function airportRow(row) {
  const caacName = row.caac_name ?? "null / 未连接 CAAC";
  const codes = [`IATA=${row.iata ?? "null"}`, `ICAO=${row.icao ?? "null"}`, `ident=${row.ident ?? "null"}`].join(" · ");
  return `<tr data-infrastructure-airport="${esc(row.id)}" data-passengers="${row.passengers === null ? "null" : row.passengers}"
    data-cargo-tonnes="${row.cargo_tonnes === null ? "null" : row.cargo_tonnes}" data-movements="${row.movements === null ? "null" : row.movements}"
    data-statistics-source="${esc(row.statistics_source ?? "null")}">
    <th scope="row" data-label="机场身份"><span class="infrastructure-airport-name">${esc(caacName)}</span><span class="infrastructure-airport-en">${esc(row.name)}</span>
      <code>${esc(row.id)}</code><small>${esc(codes)}</small><small>join_method=${esc(row.join_method ?? "null")} · statistics_source=${esc(row.statistics_source ?? "null")} · year=${esc(row.year ?? "null")} · rank=${esc(row.rank ?? "null")}</small></th>
    <td data-label="OurAirports 属性">${esc(row.type)}<br>海拔=${numberText(row.elevation_ft)} ft<br>hub=${esc(row.hub ?? "null")}</td>
    ${metricCell(row, "passengers", "2024 旅客（人次）")}${metricCell(row, "cargo_tonnes", "2024 货邮（吨）")}${metricCell(row, "movements", "2024 起降（架次）")}
  </tr>`;
}

function sortHeader(field, label, result) {
  const active = result.sort === field;
  const ariaSort = active ? (result.direction === "asc" ? "ascending" : "descending") : "none";
  return `<th scope="col" aria-sort="${ariaSort}" data-sort-field="${field}">${esc(label)}${active ? `<span class="sort-indicator" aria-hidden="true">${result.direction === "asc" ? "↑" : "↓"}</span>` : ""}</th>`;
}

function airportSection(model, view, currentHash) {
  const result = queryInfrastructureAirports(model, view), caac = model.caac;
  const ourAirports = sourceById(model, "ourairports"), caacSource = sourceById(model, "caac_2024");
  const pages = [];
  for (let page = 1; page <= result.pageCount; page++) {
    if (page === 1 || page === result.pageCount || Math.abs(page - result.page) <= 1) pages.push(page);
  }
  let previousPage = 0;
  const pageButtons = pages.map((page) => {
    const gap = previousPage && page > previousPage + 1 ? `<span aria-hidden="true">…</span>` : "";
    previousPage = page;
    return `${gap}<button type="button" data-airport-page="${page}" ${page === result.page ? 'aria-current="page"' : ""} aria-label="机场目录第 ${page} 页">${page}</button>`;
  }).join("");
  return `<section class="infrastructure-airports" aria-labelledby="infrastructure-airports-title">
    <div class="infrastructure-section-head"><h4 id="infrastructure-airports-title">OurAirports 机场目录与 CAAC 2024 审核连接</h4>${layerLink("hubs", "在地图中显示既有机场 hubs 图层", currentHash)}</div>
    <p><b>${model.airports.length.toLocaleString("zh-CN")}</b> 个 OurAirports 机场身份全部纳入检索；<b>${caac.joinedRecords}</b> 个经审核 IATA 或唯一源中文名连接 CAAC。CAAC joined=${caac.joined} / source_rows=${caac.source_rows}；未匹配源行 ${caac.unmatched.length} 条，其余 ${caac.unjoinedRecords} 个机场统计保持 null，不填 0。</p>
    <p class="muted">${sourceLink(ourAirports, ' data-infrastructure-source="ourairports"')} · ${esc(model.vintage.airports)}；${sourceLink(caacSource, ' data-infrastructure-source="caac_2024"')} · ${esc(model.vintage.caac)}。旅客单位为人次（不是登机人数），货邮为吨，起降为架次。变化字段保留 CAAC 原百分比定义；缺失时不推算增长。机场链接只切换既有 hubs 图层，不把网格或 CAAC 统计发明为新的归属关系。</p>
    <p class="muted">${esc(caac.units.passengers)} · ${esc(caac.units.cargo_tonnes)} · ${esc(caac.units.movements)}。${esc(model.airports.find((row) => row.tier_note)?.tier_note || "")}</p>
    <div class="infrastructure-airport-controls" role="group" aria-label="机场搜索与排序">
      <label>搜索审核中文名 / 英文名 / IATA / ICAO / 稳定 ID<input type="search" data-airport-search value="${esc(result.query)}" maxlength="200" autocomplete="off" spellcheck="false" aria-controls="infrastructure-airport-table" placeholder="例如：上海/浦东、PVG、ZSPD"></label>
      <label>排序字段<select data-airport-sort>${Object.entries(SORT_LABELS).map(([value, label]) => `<option value="${value}" ${value === result.sort ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
      <button type="button" class="infrastructure-direction" data-airport-direction="${result.direction}" aria-label="切换排序方向；当前${result.direction === "desc" ? "降序" : "升序"}，null 始终最后">${result.direction === "desc" ? "降序 ↓" : "升序 ↑"}<small>null 最后</small></button>
    </div>
    <p class="infrastructure-result-status" data-airport-result-status role="status" aria-live="polite">匹配 ${result.matched.toLocaleString("zh-CN")} / ${result.total.toLocaleString("zh-CN")} 个机场；第 ${result.page} / ${result.pageCount} 页${result.matched ? `，显示第 ${result.start + 1}–${result.end} 条` : ""}。</p>
    <table class="infrastructure-airport-table" id="infrastructure-airport-table" data-airport-page="${result.page}" data-airport-page-count="${result.pageCount}" data-airport-matched="${result.matched}">
      <caption>生产机场记录；数值排序 null-last，真实 0 与 null 分开</caption>
      <thead><tr>${sortHeader("name", "机场身份 / 审核连接", result)}<th scope="col">OurAirports 属性</th>${sortHeader("passengers", "2024 旅客（人次）", result)}${sortHeader("cargo_tonnes", "2024 货邮（吨）", result)}${sortHeader("movements", "2024 起降（架次）", result)}</tr></thead>
      <tbody>${result.rows.length ? result.rows.map(airportRow).join("") : `<tr class="infrastructure-empty"><td colspan="5">没有匹配记录；请修改搜索。生产目录仍包含全部 ${result.total.toLocaleString("zh-CN")} 个机场。</td></tr>`}</tbody>
    </table>
    <nav class="infrastructure-pagination" aria-label="机场目录分页"><button type="button" data-airport-page="${Math.max(1, result.page - 1)}" ${result.page <= 1 ? "disabled" : ""}>上一页</button>${pageButtons}<button type="button" data-airport-page="${Math.min(result.pageCount, result.page + 1)}" ${result.page >= result.pageCount ? "disabled" : ""}>下一页</button></nav>
  </section>`;
}

function portSection(model) {
  const source = sourceById(model, "nbs_yearbook_2025"), statistics = model.portStatistics;
  return `<section class="infrastructure-ports" aria-labelledby="infrastructure-ports-title">
    <h4 id="infrastructure-ports-title">NBS 沿海港口名称行 · ${model.ports.length} 个</h4>
    <p>${sourceLink(source, ' data-infrastructure-source="nbs_yearbook_2025"')} · ${esc(model.vintage.ports)}。逐行保留 source_table、year、tons_10k / tons 与 location_status；万吨换算为公吨，吞吐量不是贸易额。</p>
    <p class="muted">${esc(statistics.note)}</p>
    <table class="infrastructure-port-table" data-infrastructure-port-list data-port-count="${model.ports.length}"><caption>NBS ${esc(statistics.source_table)} · ${esc(statistics.year)} 年港口名称行</caption>
      <thead><tr><th scope="col">港口名称</th><th scope="col">source_table / year</th><th scope="col" class="num">tons_10k（万吨）</th><th scope="col" class="num">tons（公吨）</th><th scope="col">位置审核</th></tr></thead>
      <tbody>${model.ports.map((port) => `<tr data-infrastructure-port="${esc(port.id)}" data-tons-10k="${port.tons_10k}" data-tons="${port.tons}" data-location-status="${esc(port.location_status)}">
        <th scope="row" data-label="港口名称">${esc(port.name)}<code>${esc(port.id)}</code></th><td data-label="source_table / year">${esc(port.source_table)} / ${esc(port.year)}</td>
        <td class="num" data-label="tons_10k（万吨）">${numberText(port.tons_10k)}</td><td class="num" data-label="tons（公吨）">${numberText(port.tons)}</td>
        <td data-label="位置审核"><code>${esc(port.location_status)}</code><br>coordinates / cell / x / y = null；不生成地图点</td></tr>`).join("")}</tbody>
    </table>
    <div class="infrastructure-port-totals"><p><b>全国发布控制行（独立，不是逐行之和）</b><br>total_10k_tonnes=${numberText(statistics.total_10k_tonnes)} 万吨；total_tonnes=${numberText(statistics.total_tonnes)} 公吨；year=${esc(statistics.year)}；reviewed_locations=${esc(statistics.reviewed_locations)}。</p>
      <p><b>23 行列出值之和（另行计算）</b><br>listedSum10kTonnes=${numberText(statistics.listedSum10kTonnes)} 万吨；listedSumTonnes=${numberText(statistics.listedSumTonnes)} 公吨。不得替代上方全国控制。</p></div>
  </section>`;
}

export function renderInfrastructureCatalog(file, sources, currentHash = "", view = {}) {
  const model = buildInfrastructureCatalog(file, sources);
  return `<section class="infrastructure-catalog" data-infrastructure-catalog data-status="ready" data-road-count="${model.counts.roads}" data-rail-count="${model.counts.rail}" data-airport-count="${model.counts.airports}" data-caac-joined="${model.counts.caacJoined}" data-caac-source-rows="${model.counts.caacSourceRows}" data-port-count="${model.counts.ports}" aria-label="真实交通设施目录">
    <h3 class="grp" id="infrastructure-catalog-title">真实交通设施目录 <span>由生产 infrastructure.json 动态派生</span></h3>
    ${transportSection(model, "roads", "道路", currentHash)}${transportSection(model, "rail", "铁路", currentHash)}
    ${airportSection(model, view, currentHash)}${portSection(model)}
  </section>`;
}

export function renderInfrastructureStatus(status, error = null) {
  const safe = ["loading", "unavailable", "failed"].includes(status) ? status : "failed";
  const copy = {
    loading: ["正在加载真实交通设施目录", "通过既有 app.loadData 缓存加载 infrastructure.json；不会另发无缓存请求。"],
    unavailable: ["交通设施数据不可用", "infrastructure.json 返回 null 或 404；机场、港口与道路目录保持不可用，不生成演示记录。"],
    failed: ["交通设施数据加载失败", "共享加载器报告失败；不自动重试，也不以空值或 0 代替生产记录。"],
  }[safe];
  return `<section class="infrastructure-catalog infrastructure-status" data-infrastructure-catalog data-status="${safe}" role="status" aria-live="polite"><h3 class="grp">${copy[0]}</h3><p>${copy[1]}</p>${safe === "failed" && error?.message ? `<p class="muted">${esc(error.message)}</p>` : ""}</section>`;
}

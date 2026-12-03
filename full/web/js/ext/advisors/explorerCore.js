import { normalizeSearch } from "../../app/searchCore.js";

export const EXPLORER_STORAGE_KEY = "chinaciv.explorer.v1";
export const EXPLORER_STORAGE_VERSION = 1;
export const EXPLORER_PAGE_SIZE = 100;
export const NUMERIC_OPERATORS = [">", ">=", "<", "<=", "=", "!="];
export const TEXT_OPERATORS = ["=", "!=", "contains"];

export const CHINA_SOCIO = {
  wikipedia_gdp: { label: "Wikipedia GDP 2024(r)", unit: "百万 CNY", path: "gdp", lens: "gdp", year: "2024(r)", source: "指定 Wikipedia 修订缓存表" },
  nbs_gdp: { label: "NBS 年鉴 GDP 2024", unit: "百万 CNY", path: "nbs_yearbook_2024", lens: "nbs_gdp_2024", year: "2024", source: "NBS《中国统计年鉴2025》" },
  population_2020: { label: "普查人口 2020", unit: "人", path: "population", lens: "population", year: "2020", source: "指定历史缓存表（普查口径）" },
  year_end_population: { label: "年末人口 2024", unit: "人", path: "year_end_population_2024", lens: "year_end_population_2024", year: "2024", source: "NBS《中国统计年鉴2025》" },
  employment_total: { label: "就业人员 2024 年底", unit: "人", path: "employment_2024.counts.employment_total", year: "2024", source: "NBS《中国统计年鉴2025》C04-03" },
  primary_share: { label: "第一产业就业构成", unit: "比例", path: "employment_2024.shares.employment_primary", pct: true, year: "2024", source: "NBS《中国统计年鉴2025》C04-03" },
  secondary_share: { label: "第二产业就业构成", unit: "比例", path: "employment_2024.shares.employment_secondary", pct: true, year: "2024", source: "NBS《中国统计年鉴2025》C04-03" },
  tertiary_share: { label: "第三产业就业构成", unit: "比例", path: "employment_2024.shares.employment_tertiary", pct: true, lens: "employment_tertiary_share_2024", year: "2024", source: "NBS《中国统计年鉴2025》C04-03" },
  income: { label: "居民人均可支配收入 2024", unit: "CNY/人/年", path: "disposable_income_2024", lens: "disposable_income_2024", year: "2024", source: "NBS《中国统计年鉴2025》" },
  age60: { label: "60 岁及以上占比 2020", unit: "比例", path: "census_2020.age.shares.age_60_plus", pct: true, lens: "age_60_plus_share_2020", year: "2020", source: "NBS 2020 人口普查年鉴 A0105" },
  college: { label: "大专及以上占 3+ 人口 2020", unit: "比例", path: "census_2020.education.college_plus_share", pct: true, lens: "college_plus_share_2020", year: "2020", source: "NBS 2020 人口普查年鉴 A0106" },
  migration: { label: "登记地在省外占比 2020", unit: "比例", path: "census_2020.migration.shares.outside_province", pct: true, lens: "migration_outside_share_2020", year: "2020", source: "NBS 2020 人口普查年鉴 A0701" },
  rd_exp: { label: "规上工业 R&D 经费 2024", unit: "百万 CNY", path: "rd_2024.expenditure_million_cny", lens: "rd_expenditure_2024", year: "2024", source: "NBS《中国统计年鉴2025》C20-07" },
  rd_people: { label: "R&D 人员全时当量 2024", unit: "人年", path: "rd_2024.personnel_fte_person_years", year: "2024", source: "NBS《中国统计年鉴2025》C20-07" },
  students: { label: "本专科在校生 2024", unit: "人", path: "students_2024", lens: "students_2024", year: "2024", source: "NBS《中国统计年鉴2025》" },
  health: { label: "每千人口卫生技术人员 2024", unit: "人/千人", path: "health_2024.technicians_per_1000", lens: "health_technicians_2024", year: "2024", source: "NBS《中国统计年鉴2025》C22-03" },
  libraries: { label: "公共图书馆 2024", unit: "个", path: "culture_2024.public_libraries", lens: "public_libraries_2024", year: "2024", source: "NBS《中国统计年鉴2025》C23-25" },
  freight: { label: "货运量 2024", unit: "万吨", path: "freight_2024.volume_10k_tonnes", lens: "freight_2024", year: "2024", source: "NBS《中国统计年鉴2025》C16-13" },
};

const readPath = (row, path) => path.split(".").reduce((value, key) => value == null ? null : value[key], row);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function field(key, label, type, options = {}) {
  return {
    key, label, type, path: options.path || key, unit: options.unit || "", year: options.year || "不适用",
    source: options.source || "生产记录", scope: options.scope || "仅当前记录", pct: Boolean(options.pct),
  };
}

function textField(key, label, source, year = "不适用", path = key, scope = "仅当前记录的原始文本") {
  return field(key, label, "text", { path, source, year, scope });
}

function numberField(key, label, unit, source, year, path = key, scope = "仅当前记录；缺失保持 null") {
  return field(key, label, "number", { path, unit, source, year, scope });
}

function stateFields() {
  const scope = "34 个省级记录各自口径；不向其他城市或县级复制";
  const identity = [
    textField("name", "中文名称", "DataV / 生产 states.json", "2023", "name", scope),
    textField("name_en", "英文名称", "生产 states.json", "记录版本", "name_en", scope),
    textField("abbr", "省级缩写", "生产 states.json", "记录版本", "abbr", scope),
    textField("adcode", "省级行政区划代码", "DataV / MCA", "2023", "adcode", scope),
  ];
  const metrics = [
    numberField("population", "普查人口 2020", "人", "指定历史缓存表（普查口径）", "2020", "population", scope),
    numberField("gdp", "Wikipedia GDP 2024(r)", "百万 CNY", "指定 Wikipedia 修订缓存表", "2024(r)", "gdp", scope),
    ...Object.entries(CHINA_SOCIO).filter(([key]) => !["population_2020", "wikipedia_gdp"].includes(key)).map(([key, metric]) => ({
      ...field(key, metric.label, "number", { ...metric, scope }), path: metric.path,
    })),
  ];
  return [...identity, ...metrics];
}

function cityFields() {
  const pointScope = "Natural Earth 城市点；人口不是审核行政区统计";
  const officialScope = "审核行政区（包括市辖县）；不与 Natural Earth 人口计算人均值";
  return [
    textField("name", "中文名称", "Natural Earth 城市点", "v5.1.2"),
    textField("name_en", "英文名称", "Natural Earth 城市点", "v5.1.2"),
    textField("id", "Natural Earth 稳定 ID", "Natural Earth 城市点", "v5.1.2"),
    textField("full", "记录全称", "生产 cities.json", "记录版本"),
    textField("province_id", "省级 adcode", "审核城市连接", "记录版本"),
    textField("place_type", "地点类型", "Natural Earth 城市点", "v5.1.2"),
    numberField("population", "Natural Earth 人口估计", "人", "Natural Earth pop_max", "不同年份", "population", pointScope),
    numberField("population_min", "Natural Earth 最小人口估计", "人", "Natural Earth pop_min", "不同年份", "population_min", pointScope),
    numberField("scalerank", "Natural Earth 显示等级", "等级", "Natural Earth scalerank", "v5.1.2", "scalerank", pointScope),
    textField("official_name", "审核行政区名称", "NBS《中国统计年鉴2025》C25-02", "2024", "official_city.name", officialScope),
    textField("official_adcode", "审核行政区 adcode", "NBS《中国统计年鉴2025》C25-02", "2024", "official_city.adcode", officialScope),
    numberField("official_gdp", "行政区 GDP 2024", "百万 CNY", "NBS《中国统计年鉴2025》C25-02", "2024", "official_city.gdp_million_cny", officialScope),
    numberField("official_students", "行政区本专科在校生 2024", "人", "NBS《中国统计年鉴2025》C25-02", "2024", "official_city.higher_education_students", officialScope),
    numberField("official_doctors", "行政区医师 2024", "人", "NBS《中国统计年鉴2025》C25-02", "2024", "official_city.doctors", officialScope),
  ];
}

function adminFields() {
  const scope = "当前地级/县级几何记录；代表格不是面积或统计归属";
  const missing = "admin_areas.json 明确保留 null，未从其他层级推断";
  return [
    textField("name", "行政区名称", "DataV / MCA 交叉审核", "2023", "name", scope),
    textField("full", "完整行政路径", "DataV / MCA 交叉审核", "2023", "full", scope),
    textField("adcode", "行政区划代码", "MCA 2023", "2023", "adcode", scope),
    textField("level", "行政层级", "生产 admin_areas.json", "2023", "level", scope),
    textField("province_name", "省级名称", "DataV / MCA 交叉审核", "2023", "province_name", scope),
    textField("parent_name", "上级名称", "DataV / MCA 交叉审核", "2023", "parent_name", scope),
    textField("parent_adcode", "上级 adcode", "DataV / MCA 交叉审核", "2023", "parent_adcode", scope),
    numberField("cell", "代表网格编号", "网格索引", "现有 DataV 几何与 25 km 网格", "2023", "cell", scope),
    numberField("land_km2", "土地面积", "km²", missing, "未接入", "land_km2", scope),
    numberField("population", "人口", "人", missing, "未接入", "population", scope),
    numberField("gdp", "GDP", "百万 CNY", missing, "未接入", "gdp", scope),
    numberField("density", "人口密度", "人/km²", missing, "未接入", "density", scope),
    numberField("source_polygon_count", "源 polygon 数", "个", "DataV 源几何", "记录版本", "source_polygon_count", scope),
    numberField("source_ring_count", "源 ring 数", "个", "DataV 源几何", "记录版本", "source_ring_count", scope),
    numberField("source_vertex_count", "源顶点数", "个", "DataV 源几何", "记录版本", "source_vertex_count", scope),
    textField("crosswalk", "MCA 跨walk", "生产 admin_areas.json", "2023", "crosswalk", scope),
    textField("representative_point_source", "代表点来源", "生产 admin_areas.json", "记录版本", "representative_point_source", scope),
  ];
}

function powerFields() {
  const scope = "WRI 电厂记录；不是省级或全国总量";
  return [
    textField("name", "电厂名称", "WRI", "记录版本"), textField("id", "记录 ID", "生产 resources.json"),
    textField("state", "省级代码", "WRI / 生产连接"), textField("primary_fuel", "主要燃料", "WRI", "记录版本", "primary_fuel", scope),
    textField("owner", "所有者", "WRI", "记录版本", "owner", scope),
    numberField("capacity_mw", "装机容量", "MW", "WRI", "记录年份", "capacity_mw", scope),
    numberField("capacity_year", "容量年份", "年", "WRI", "记录年份", "capacity_year", scope),
    numberField("commissioning_year", "投运年份", "年", "WRI", "记录年份", "commissioning_year", scope),
    numberField("generation_gwh", "发电量", "GWh", "WRI", "记录年份", "generation_gwh", scope),
    numberField("estimated_generation_gwh", "估计发电量", "GWh", "WRI", "记录年份", "estimated_generation_gwh", scope),
  ];
}

function depositFields() {
  const scope = "MRDS 矿床/地点记录；不是运营矿山或可加产量";
  return [
    textField("name", "矿床记录名称", "USGS MRDS", "记录版本", "name", scope), textField("id", "记录 ID", "生产 resources.json"),
    textField("mrds_id", "MRDS ID", "USGS MRDS", "记录版本", "mrds_id", scope), textField("state", "省级代码", "USGS MRDS / 生产连接"),
    textField("development_status", "开发状态", "USGS MRDS", "记录版本", "development_status", scope),
    textField("operation_type", "地点类型", "USGS MRDS", "记录版本", "operation_type", scope),
    textField("deposit_type", "矿床类型", "USGS MRDS", "记录版本", "deposit_type", scope),
    textField("commodities", "商品", "USGS MRDS", "记录版本", "commodities", scope),
    textField("production_size_category", "生产规模类别", "USGS MRDS", "记录版本", "production_size_category", scope),
  ];
}

function airportFields() {
  const scope = "OurAirports 点位；CAAC 指标仅适用于已审核连接记录";
  return [
    textField("name", "机场名称", "OurAirports", "记录版本"), textField("id", "记录 ID", "OurAirports"),
    textField("iata", "IATA", "OurAirports / CAAC 审核连接"), textField("icao", "ICAO", "OurAirports"),
    textField("caac_name", "CAAC 审核名称", "CAAC 2024 / 审核连接", "2024"), textField("city", "城市", "OurAirports"),
    textField("type", "机场类型", "OurAirports"),
    numberField("passengers", "旅客吞吐量 2024", "人次", "CAAC 2024", "2024", "passengers", scope),
    numberField("cargo_tonnes", "货邮吞吐量 2024", "吨", "CAAC 2024", "2024", "cargo_tonnes", scope),
    numberField("movements", "起降量 2024", "架次", "CAAC 2024", "2024", "movements", scope),
    numberField("elevation_ft", "海拔", "ft", "OurAirports", "记录版本"),
    numberField("rank", "CAAC 排名", "名次", "CAAC 2024", "2024", "rank", scope),
    numberField("year", "统计年份", "年", "CAAC 2024", "2024", "year", scope),
  ];
}

function earthquakeFields() {
  const scope = "USGS 记录物理事件；不是损失或灾害等级";
  return [
    textField("name", "地点 / 事件", "USGS Earthquake Hazards Program", "2020–2024", "place", scope),
    textField("id", "USGS 事件 ID", "USGS", "记录版本"), textField("place", "地点", "USGS", "记录版本"),
    textField("time", "发震时间", "USGS", "记录版本"), textField("magnitude_type", "震级类型", "USGS", "记录版本"),
    textField("status", "审核状态", "USGS", "记录版本"),
    numberField("magnitude", "震级", "震级单位见 magnitude_type", "USGS", "2020–2024", "magnitude", scope),
    numberField("depth_km", "深度", "km", "USGS", "2020–2024", "depth_km", scope),
    numberField("year", "年份", "年", "USGS", "2020–2024", "year", scope),
  ];
}

function valuesFor(row, fields) {
  const values = {};
  for (const definition of fields) {
    const value = readPath(row, definition.path);
    if (definition.type === "number") values[definition.key] = Number.isFinite(value) ? value : null;
    else if (value == null) values[definition.key] = null;
    else if (Array.isArray(value)) values[definition.key] = value.filter((item) => item != null).join("、") || null;
    else values[definition.key] = String(value);
  }
  return values;
}

function makeRows(source, fields, options = {}) {
  return source.map((ref, index) => {
    const id = String(options.id?.(ref) ?? ref.id ?? ref.adcode ?? index);
    const name = String(options.name?.(ref) ?? ref.name ?? ref.place ?? id);
    const search = normalizeSearch([name, ref.name_en, ref.full, ref.adcode, ref.id, ref.province_name, ref.parent_name, ref.state,
      ...(ref.aliases || []), options.search?.(ref) || ""].filter(Boolean).join(" "));
    return { id, name, ref, sourceIndex: index, kind: options.kind || "point", v: valuesFor(ref, fields), search };
  });
}

function makeLevel(id, label, source, fields, options = {}) {
  const rows = makeRows(source, fields, options);
  return { id, label, scope: options.levelScope || "仅生产记录；null 不转为 0", fields, rows,
    defaults: options.defaults || ["name", ...fields.filter((item) => item.key !== "name").slice(0, 4).map((item) => item.key)] };
}

export function buildExplorerModel({ states = [], cities = [], adminAreas = null, resources = null, infrastructure = null, disasters = null } = {}) {
  const levels = {};
  const add = (level) => { levels[level.id] = level; };
  const adminSource = adminAreas?.areas || [];
  add(makeLevel("states", "省级区域", states, stateFields(), {
    id: (row) => row.adcode || row.abbr, kind: "state", levelScope: "34 个省级真实记录；不同来源与年份分列",
    defaults: ["name", "name_en", "adcode", "population", "gdp", "nbs_gdp"],
  }));
  add(makeLevel("cities", "Natural Earth 城市点 + 审核行政区指标", cities, cityFields(), {
    kind: "city", search: (row) => `${row.iata || ""} ${row.icao || ""}`, levelScope: "80 个真实城市点；行政区指标保留原适用范围",
    defaults: ["name", "name_en", "province_id", "population", "official_gdp", "official_students", "official_doctors"],
  }));
  const admins = (level) => adminSource.filter((row) => row.level === level);
  add(makeLevel("prefectures", `全国地级几何 · ${adminAreas?.coverage?.prefecture?.included ?? 0}/${adminAreas?.coverage?.prefecture?.inventory ?? 333}`, admins("prefecture"), adminFields(), {
    id: (row) => row.adcode, kind: "admin", levelScope: "333 个地级几何；不生成或下传人口、GDP、面积",
    defaults: ["name", "full", "adcode", "province_name", "parent_name", "cell", "population", "gdp"],
  }));
  add(makeLevel("counties", `全国县级几何 · ${adminAreas?.coverage?.county?.included ?? 0}/${adminAreas?.coverage?.county?.inventory ?? 2842} · 缺口${adminAreas?.coverage?.missing_counties ?? 0}`, admins("county"), adminFields(), {
    id: (row) => row.adcode, kind: "admin", levelScope: "2,819 个已核验县级几何；23 个真实缺口不补造",
    defaults: ["name", "full", "adcode", "province_name", "parent_name", "cell", "population", "gdp"],
  }));
  const items = resources?.items || [];
  const power = items.filter((row) => row.source === "wri_power");
  if (power.length) add(makeLevel("power", "WRI 电厂", power, powerFields(), { defaults: ["name", "primary_fuel", "state", "capacity_mw", "commissioning_year"] }));
  const deposits = items.filter((row) => row.source === "usgs_mrds");
  if (deposits.length) add(makeLevel("deposits", "MRDS 矿床记录", deposits, depositFields(), { defaults: ["name", "mrds_id", "state", "development_status", "operation_type"] }));
  const airports = infrastructure?.airports || [];
  if (airports.length) add(makeLevel("airports", "机场", airports, airportFields(), {
    search: (row) => `${row.iata || ""} ${row.icao || ""} ${row.caac_name || ""}`,
    defaults: ["name", "iata", "icao", "caac_name", "passengers", "cargo_tonnes", "movements"],
  }));
  const earthquakes = disasters?.events || [];
  if (earthquakes.length) add(makeLevel("earthquakes", "USGS 地震", earthquakes, earthquakeFields(), {
    name: (row) => row.place || row.id, defaults: ["name", "time", "magnitude", "depth_km", "year", "magnitude_type"],
  }));
  return { levels, order: Object.keys(levels) };
}

export function getExplorerField(level, key) {
  return level?.fields.find((item) => item.key === key) || null;
}

export function defaultExplorerState(model, levelId = model.order[0]) {
  const level = model.levels[levelId] || model.levels[model.order[0]];
  return { level: level?.id || "", query: "", columns: level ? [...level.defaults] : [], filter: null,
    sort: { field: "name", direction: "asc" }, page: 1 };
}

export function validateExplorerFilter(level, candidate) {
  if (!isObject(candidate)) return { ok: false, error: "过滤条件格式无效。" };
  const definition = getExplorerField(level, candidate.field);
  if (!definition) return { ok: false, error: "请选择当前层级的真实字段。" };
  const operators = definition.type === "number" ? NUMERIC_OPERATORS : TEXT_OPERATORS;
  if (!operators.includes(candidate.op)) return { ok: false, error: "比较操作与字段类型不匹配。" };
  const raw = candidate.value == null ? "" : String(candidate.value).trim();
  if (!raw) return { ok: false, error: "过滤值不能为空；要移除条件请使用“清除过滤”。" };
  if (definition.type === "text") return { ok: true, value: { field: definition.key, op: candidate.op, value: raw } };
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return { ok: false, error: "请输入有限数值，例如 0、12.5 或 -3.2。" };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { ok: false, error: "数值超出有限范围。" };
  return { ok: true, value: { field: definition.key, op: candidate.op, value } };
}

function matchesFilter(row, definition, filter) {
  const value = row.v[definition.key];
  if (value == null || (definition.type === "number" && !Number.isFinite(value))) return false;
  if (definition.type === "number") {
    if (filter.op === ">") return value > filter.value;
    if (filter.op === ">=") return value >= filter.value;
    if (filter.op === "<") return value < filter.value;
    if (filter.op === "<=") return value <= filter.value;
    if (filter.op === "=") return value === filter.value;
    return value !== filter.value;
  }
  const left = normalizeSearch(value), right = normalizeSearch(filter.value);
  if (filter.op === "contains") return left.includes(right);
  return filter.op === "=" ? left === right : left !== right;
}

export function sortExplorerRows(rows, definition, direction = "asc") {
  const sign = direction === "desc" ? -1 : 1;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const av = a.row.v[definition.key], bv = b.row.v[definition.key];
    const an = av == null || (definition.type === "number" && !Number.isFinite(av));
    const bn = bv == null || (definition.type === "number" && !Number.isFinite(bv));
    if (an || bn) return an === bn ? a.index - b.index : an ? 1 : -1;
    let compared = 0;
    if (definition.type === "number") compared = av === bv ? 0 : av < bv ? -1 : 1;
    else compared = String(av).localeCompare(String(bv), "zh-CN", { numeric: true, sensitivity: "base" });
    return compared * sign || a.index - b.index;
  }).map(({ row }) => row);
}

export function selectExplorerRows(level, state) {
  const query = normalizeSearch(state.query);
  const definition = state.filter ? getExplorerField(level, state.filter.field) : null;
  const rows = level.rows.filter((row) => (!query || row.search.includes(query))
    && (!state.filter || (definition && matchesFilter(row, definition, state.filter))));
  return sortExplorerRows(rows, getExplorerField(level, state.sort.field) || level.fields[0], state.sort.direction);
}

export function paginateExplorerRows(rows, requestedPage = 1, pageSize = EXPLORER_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number.isInteger(requestedPage) ? requestedPage : 1));
  return { page, totalPages, pageRows: rows.slice((page - 1) * pageSize, page * pageSize),
    start: rows.length ? (page - 1) * pageSize + 1 : 0, end: Math.min(rows.length, page * pageSize) };
}

export function formatExplorerValue(value, definition) {
  if (value == null || (definition.type === "number" && !Number.isFinite(value))) return "null / 未覆盖";
  if (definition.type === "text") return String(value);
  if (definition.pct) return `${(value * 100).toFixed(2)}%`;
  return Number(value.toFixed(3)).toLocaleString("zh-CN");
}

export function explorerSchema(model) {
  return model.order.map((id) => {
    const level = model.levels[id];
    return `${id}:${level.rows.length}:${level.fields.map((item) => `${item.key}:${item.type}`).join(",")}`;
  }).join("|");
}

export function sanitizeExplorerState(model, candidate) {
  const fallback = defaultExplorerState(model);
  if (!isObject(candidate)) return { state: fallback, repaired: true };
  const level = model.levels[candidate.level] || model.levels[fallback.level];
  const validKeys = new Set(level.fields.map((item) => item.key));
  let columns = Array.isArray(candidate.columns) ? [...new Set(candidate.columns.filter((key) => typeof key === "string" && validKeys.has(key)))] : [];
  if (!columns.includes("name")) columns.unshift("name");
  columns = level.fields.filter((item) => columns.includes(item.key)).map((item) => item.key);
  if (!columns.length) columns = [...level.defaults];
  let filter = null;
  if (candidate.filter != null) {
    const checked = validateExplorerFilter(level, candidate.filter);
    if (checked.ok) filter = checked.value;
  }
  const sortField = validKeys.has(candidate.sort?.field) ? candidate.sort.field : "name";
  const direction = ["asc", "desc"].includes(candidate.sort?.direction) ? candidate.sort.direction : "asc";
  const state = {
    level: level.id, query: typeof candidate.query === "string" ? candidate.query.slice(0, 500) : "", columns, filter,
    sort: { field: sortField, direction }, page: Number.isInteger(candidate.page) && candidate.page > 0 ? candidate.page : 1,
  };
  return { state, repaired: JSON.stringify(state) !== JSON.stringify(fallback) && JSON.stringify(candidate) !== JSON.stringify(state) };
}

export function restoreExplorerState(storage, model) {
  const fallback = defaultExplorerState(model);
  let raw;
  try { raw = storage?.getItem(EXPLORER_STORAGE_KEY); } catch {
    return { state: fallback, status: "unavailable", message: "本地设置不可写；本次会话仍可正常探索。" };
  }
  if (!raw) return { state: fallback, status: "default", message: "" };
  const clear = () => { try { storage.removeItem(EXPLORER_STORAGE_KEY); } catch {} };
  try {
    const payload = JSON.parse(raw);
    if (!isObject(payload) || payload.version !== EXPLORER_STORAGE_VERSION || payload.schema !== explorerSchema(model)) {
      clear();
      return { state: fallback, status: "cleared", message: "损坏、过期或数据版本不符的 Explorer 设置已清除。" };
    }
    const checked = sanitizeExplorerState(model, payload.state);
    return { state: checked.state, status: checked.repaired ? "repaired" : "restored",
      message: checked.repaired ? "无效 Explorer 设置已自动修复。" : "已恢复上次 Explorer 设置。" };
  } catch {
    clear();
    return { state: fallback, status: "cleared", message: "损坏的 Explorer 设置已清除，已恢复默认。" };
  }
}

export function persistExplorerState(storage, model, state) {
  try {
    storage?.setItem(EXPLORER_STORAGE_KEY, JSON.stringify({ version: EXPLORER_STORAGE_VERSION, schema: explorerSchema(model), state }));
    return true;
  } catch { return false; }
}

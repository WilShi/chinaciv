import { compact, int, millionCny, money, pct } from "../format.js";

const TOP = 8;
const fin = Number.isFinite;
const ratio = (a, b) => (fin(a) && fin(b) && b > 0 ? a / b : null);
const EMPLOYMENT = {
  food: { field: "employment_primary", label: "第一产业", emoji: "🌾" },
  production: { field: "employment_secondary", label: "第二产业", emoji: "⚙️" },
  tertiary: { field: "employment_tertiary", label: "第三产业", emoji: "•" },
};
const LENS_FOR = {
  population: { id: "population", unit: "人" },
  gold: { id: "gdp", unit: "百万 CNY" },
};

export const signedPct = (g, d = 1) => (fin(g) ? `${g >= 0 ? "+" : "−"}${Math.abs(g * 100).toFixed(d)}%` : "–");

export function count3(n) {
  if (!fin(n)) return "–";
  const a = Math.abs(n);
  const sig = (d, unit) => (n / d).toFixed(a / d >= 100 ? 0 : a / d >= 10 ? 1 : 2) + unit;
  if (a >= 1e12) return sig(1e12, "T");
  if (a >= 1e9) return sig(1e9, "B");
  if (a >= 1e6) return sig(1e6, "M");
  if (a >= 1e4) return sig(1e3, "K");
  return int(n);
}

export function fmtStat(def, v) {
  if (!fin(v) || (def.key === "gold" && def.unit !== "million_cny")) return def.key === "population" ? "– / 待接入" : "null / 待接入";
  if (def.unit === "usd") return money(v);
  if (def.unit === "million_cny") return millionCny(v);
  if (def.unit === "rate") return pct(v);
  if (def.unit === "people" || def.unit === "workers") return `${compact(v)} 人`;
  return compact(v);
}

function employmentSource(nation) {
  const employment = nation?.official?.employment_2024;
  return employment
    ? `NBS《中国统计年鉴2025》，表 ${employment.source_table || "C04-03"}；参考期 ${employment.year ?? 2024}；单位：人。`
    : "当前生产记录未提供全国就业来源。";
}

export function statDefs(nation) {
  const n = nation?.nation || {};
  const yields = (Array.isArray(nation?.yields) ? nation.yields : []).map((y) => {
    const gold = y.key === "gold";
    const hasEmployment = Object.hasOwn(EMPLOYMENT, y.key);
    return {
      key: y.key,
      label: y.label,
      name: gold ? `${y.label} · ${n.gdp_year ?? nation?.year ?? "年份待接入"}${n.gdp_year ? "(r)" : ""}` : y.label,
      color: y.color,
      yield: y,
      unit: y.unit,
      description: y.description || "",
      source: gold ? nation?.gdp_vintage || nation?.vintage || "" : hasEmployment ? employmentSource(nation) : "当前生产记录为 null；对应行业就业公共来源待接入。",
      value: gold ? n.gdp ?? n.yields?.gold ?? null : n.yields?.[y.key] ?? null,
    };
  });
  return [
    {
      key: "population", label: "人口", name: "人口 · 2020 普查", color: "#e8dcc0", iconId: "pop", emoji: "👥", unit: "people",
      description: "31 个大陆省级单元的 2020 年普查人口合计；港澳台 null 不纳入。",
      source: "2020 人口普查口径（population_year=2020）；城市榜使用 Natural Earth pop_max（年份不一）。",
      value: n.population_year === 2020 && fin(n.population) ? n.population : null,
    },
    ...yields,
    {
      key: "unemployment", label: "失业率", name: "失业率（待接入）", color: "#e8dcc0", iconId: "unemployment", emoji: "😐",
      unit: "rate", description: "中国失业率数据尚未接入；null 不是 0，不生成极值、中位数或就业人口推断。",
      source: "当前生产 nation.json、states.json、cities.json 均为 null；公共来源待接入。", value: fin(n.unemployment) ? n.unemployment : null,
    },
  ];
}

function areas(states, cities) {
  const st = (Array.isArray(states) ? states : [])
    .map((o, i) => (o && typeof o === "object" ? { kind: "state", ref: i, name: String(o.name || o.abbr || "?"), sub: o.abbr || "", o } : null))
    .filter(Boolean);
  const metros = (Array.isArray(cities) ? cities : [])
    .filter((c) => c && typeof c === "object" && c.metro !== false)
    .map((c) => ({ kind: "city", ref: c.id, name: String(c.name || c.id || "?"), sub: Array.isArray(c.states) ? c.states.join("–") : "", o: c }));
  return { st, metros };
}

function rank(list, valueOf, { fmt = count3, exact = int } = {}) {
  return list
    .map((r) => ({ r, v: valueOf(r.o) }))
    .filter((x) => fin(x.v))
    .sort((a, b) => b.v - a.v)
    .slice(0, TOP)
    .map(({ r, v }, i) => ({ rank: i + 1, kind: r.kind, ref: r.ref, name: r.name, sub: r.sub, value: v, text: fmt(v), exact: exact ? exact(v) : "" }));
}

function populationValue(o) {
  return o.mainland === true && o.population_year === 2020 && o.population_unit === "people" && fin(o.population) ? o.population : null;
}

function cityPopulationValue(o) {
  return o.population_source === "Natural Earth pop_max" && fin(o.population) ? o.population : null;
}

function gdpValue(o, year) {
  return o.mainland === true && o.gdp_year === year && o.gdp_unit === "million CNY" && fin(o.gdp) ? o.gdp : null;
}

function employmentRecord(record, year = 2024) {
  return record?.year === year && record.unit === "people" && record.counts && typeof record.counts === "object" ? record : null;
}

function stateEmploymentValue(o, key) {
  const metric = EMPLOYMENT[key];
  const record = employmentRecord(o.employment_2024);
  if (!metric || o.mainland !== true || !record) return null;
  const value = record.counts[metric.field];
  return fin(value) && o.yields?.[key] === value ? value : null;
}

function relatedLens(key, lenses, enabled) {
  const expected = LENS_FOR[key];
  const lens = enabled && expected && Array.isArray(lenses)
    ? lenses.find((l) => l?.id === expected.id && l.unit === expected.unit)
    : null;
  return lens ? { id: lens.id, name: lens.name || lens.id, unit: lens.unit, vintage: "" } : null;
}

function baseReport(key, def, nation, lenses) {
  const totalText = fmtStat(def, def.value);
  return {
    key, def, total: def.value, totalText, context: [], definition: def.description, source: def.source,
    breakdown: null, boards: { note: "", statesNote: "", modes: [] }, lens: null,
    scope: { label: "省级", inMap: "省级", note: "" },
    areaLabels: { states: "省级", metros: "Natural Earth 城市点" },
    actionsEnabled: true,
    lensData: lenses,
  };
}

function reportPopulation(rep, st, metros) {
  const stateCount = st.filter((r) => fin(populationValue(r.o))).length;
  const cityCount = metros.filter((r) => fin(cityPopulationValue(r.o))).length;
  rep.context.push(`省级榜覆盖 ${stateCount} 个有 2020 普查值的大陆省级单元；港澳台 null 不排名。`);
  rep.context.push(`城市榜覆盖 ${cityCount} 个 Natural Earth 城市点；pop_max 不是官方城市或都市区人口，年份不一。`);
  rep.context.push("未接入兼容的人口增长序列；不生成增长排名，也不把 null 当作 0。");
  rep.boards.modes = [{
    id: "abs", label: "人口规模",
    hint: `省级为 2020 普查人口；城市为 ${cityCount} 个 Natural Earth pop_max 点，两种范围与来源不得混算。`,
    states: rank(st, populationValue, { exact: (v) => `${int(v)} 人` }),
    metros: rank(metros, cityPopulationValue, { exact: (v) => `${int(v)} 人` }),
  }];
}

function reportGold(rep, nation, n, st) {
  if (rep.def.unit !== "million_cny") {
    rep.total = null;
    rep.totalText = fmtStat(rep.def, null);
    rep.context.push("gold.unit 必须为 million_cny；当前记录未通过中国 GDP 单位校验，不计算或排名。");
    rep.actionsEnabled = false;
    return;
  }
  const year = n.gdp_year;
  rep.context.push(`${year ?? "年份待接入"}(r) GDP，单位：百万 CNY；全国值为 31 个大陆省级单元合计，不含港澳台。`);
  rep.context.push("人口普查参考期为 2020；不计算 2024 GDP ÷ 2020 人口，也不生成人均 GDP 排名。");
  const nbs = nation.official?.nbs_yearbook_2024_sum_31_provinces;
  if (fin(nbs)) rep.context.push(`独立 NBS 年鉴省级合计：${int(nbs)} 百万 CNY；不替换或并入本报告的 Wikipedia 2024(r) 值。`);
  const rows = rank(st, (o) => gdpValue(o, year), { fmt: millionCny, exact: (v) => `${int(v)} 百万 CNY` });
  rep.context.push(`省级榜覆盖 ${st.filter((r) => fin(gdpValue(r.o, year))).length} 个同年同单位大陆单元；城市 Natural Earth 记录无同口径 GDP，不生成城市榜。`);
  if (rows.length) rep.boards.modes = [{
    id: "abs", label: "GDP（百万 CNY）",
    hint: `${year}(r) 省级 GDP；仅 million CNY 且年份相同的真实记录参与，null 不排名。无人均或城市 GDP 榜。`,
    states: rows, metros: [],
  }];
}

function reportEmployment(rep, def, nation, st, metros) {
  const metric = EMPLOYMENT[def.key];
  const national = employmentRecord(nation.official?.employment_2024);
  if (!metric || !national) {
    rep.context.push("全国、省级和城市同口径行业就业值待接入；null 不转为 0，不生成排行榜或全国分摊。");
    return;
  }
  const nationalValue = national.counts[metric.field];
  if (!fin(nationalValue) || def.value !== nationalValue) {
    rep.context.push("全国 yield 与 NBS 2024 全国控制记录不一致或未通过单位校验；不计算构成比。");
  }
  const control = national.counts.employment_total;
  if (fin(control)) rep.context.push(`全国就业控制值：${int(control)} 人（${national.year} 年末，表 ${national.source_table || "C04-03"}）。`);
  const share = ratio(nationalValue, control);
  if (share != null && def.value === nationalValue) rep.context.push(`${metric.label}占全国就业 ${pct(share, 2)}；分母为同年全国控制值。`);

  const rows = Object.entries(EMPLOYMENT).map(([key, item]) => {
    const value = national.counts[item.field];
    if (!fin(value)) return null;
    const publishedShare = national.shares?.[item.field];
    const s = fin(publishedShare) ? publishedShare : ratio(value, control);
    return { label: item.label, full: `${item.label}就业人员`, iconId: null, emoji: item.emoji, value,
      text: `${int(value)} 人`, sub: s == null ? "构成比待接入" : `${pct(s, 2)}（同年全国就业）`, strong: key === def.key };
  }).filter(Boolean);
  if (rows.length) rep.breakdown = {
    title: `全国三次产业就业 · ${national.year}`,
    note: "NBS 年末就业人员，单位为人；仅展示真实全国记录，缺失部门不补零，不分摊为城市就业。",
    groups: [{ rows }],
  };

  const states = rank(st, (o) => stateEmploymentValue(o, def.key), { exact: (v) => `${int(v)} 人` });
  const stateCount = st.filter((r) => fin(stateEmploymentValue(r.o, def.key))).length;
  rep.context.push(`省级榜覆盖 ${stateCount} 个同年同单位且与 yield 精确一致的大陆单元；城市就业均为 null，不生成城市榜或专业化指标。`);
  if (states.length) rep.boards.modes = [{
    id: "abs", label: "就业人数",
    hint: `${national.year} 年末${metric.label}就业人员，单位为人；仅同口径省级 counts 与 yield 精确一致的记录参与，null 不排名。`,
    states, metros: [],
  }];
}

function reportMissing(rep) {
  rep.context.push("全国、省级和城市同口径行业就业值待接入；null 不转为 0，不生成空排行榜、全国分摊或跨指标计算。");
}

function reportUnemployment(rep) {
  rep.context.push("失业率保持 null / 待接入；不生成最高/最低、中位数、“约每 N 人”或省级/城市结论。");
}

export function buildReport(key, { nation, states, cities, lenses } = {}) {
  const def = statDefs(nation).find((d) => d.key === key);
  if (!def) return null;
  const n = nation?.nation || {};
  const { st, metros } = areas(states, cities);
  const rep = baseReport(key, def, nation || {}, lenses);
  if (key === "population") reportPopulation(rep, st, metros);
  else if (key === "unemployment") reportUnemployment(rep);
  else if (key === "gold") reportGold(rep, nation || {}, n, st);
  else if (Object.hasOwn(EMPLOYMENT, key)) reportEmployment(rep, def, nation || {}, st, metros);
  else reportMissing(rep);
  rep.lens = relatedLens(key, lenses, rep.actionsEnabled && (key !== "gold" || rep.def.unit === "million_cny"));
  delete rep.lensData;
  return rep;
}

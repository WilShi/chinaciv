import { esc, int } from "../format.js";
import { buildReport, fmtStat, statDefs } from "./chinaReport.js";
import { lensCatalogHref } from "./pediaLensCatalog.js";
import { stateCatalogHref } from "./pediaCatalog.js";

const EXPECTED_UNITS = Object.freeze({
  population: "people", food: "workers", production: "workers", gold: "million_cny",
  science: "workers", culture: "workers", unemployment: "rate",
});
const SOURCE_IDS = Object.freeze({
  population: ["wikipedia_population", "nbs_census_2020", "natural_earth_cities"],
  gold: ["wikipedia_gdp", "nbs_yearbook_2025"],
  food: ["nbs_yearbook_2025"], production: ["nbs_yearbook_2025"],
  science: [], culture: [], unemployment: [],
});
const ADVISORS = Object.freeze({
  population: { id: "people", label: "人口与就业" },
  gold: { id: "economy", label: "经济" },
  food: { id: "people", label: "人口与就业" },
  production: { id: "people", label: "人口与就业" },
  science: { id: "knowledge", label: "教育与科研" },
  culture: { id: "culture", label: "文化" },
});
const UNIT_LABELS = Object.freeze({ people: "人", workers: "人（年末就业人员）", million_cny: "百万 CNY", rate: "比例（百分比显示）" });
const fin = Number.isFinite;
const validNumber = (value) => value === null || (fin(value) && value >= 0);
const metricNumber = (value) => fin(value) && value >= 0 ? value : null;

function validState(state) {
  return state && typeof state === "object" && !Array.isArray(state)
    && typeof state.adcode === "string" && /^\d{6}$/.test(state.adcode)
    && typeof state.name === "string" && state.name.trim() && state.mainland === true;
}

function stateValue(state, key) {
  if (!validState(state)) return null;
  if (key === "population") {
    return state.population_year === 2020 && state.population_unit === "people" ? metricNumber(state.population) : null;
  }
  if (key === "gold") {
    return state.gdp_year === 2024 && state.gdp_unit === "million CNY" ? metricNumber(state.gdp) : null;
  }
  const field = key === "food" ? "employment_primary" : key === "production" ? "employment_secondary" : null;
  if (!field) return null;
  const employment = state.employment_2024;
  if (employment?.year !== 2024 || employment.unit !== "people" || !employment.counts) return null;
  const value = employment.counts[field];
  return state.yields?.[key] === value ? metricNumber(value) : null;
}

function independentRows(states, key) {
  const seen = new Set();
  return (Array.isArray(states) ? states : []).map((state, ref) => {
    const value = stateValue(state, key);
    if (value === null || seen.has(state.adcode)) return null;
    seen.add(state.adcode);
    return { ref, adcode: state.adcode, name: state.name, value };
  }).filter(Boolean).sort((a, b) => b.value - a.value || a.ref - b.ref);
}

function nationalValue(nation, key, def) {
  if (def.unit !== EXPECTED_UNITS[key]) return null;
  const n = nation?.nation || {};
  if (key === "population") return n.population_year === 2020 ? metricNumber(def.value) : null;
  if (key === "gold") return n.gdp_year === 2024 ? metricNumber(def.value) : null;
  if (key === "food" || key === "production") {
    const employment = nation?.official?.employment_2024;
    const field = key === "food" ? "employment_primary" : "employment_secondary";
    return employment?.year === 2024 && employment.unit === "people" && employment.counts?.[field] === def.value
      ? metricNumber(def.value) : null;
  }
  return metricNumber(def.value);
}

function entryYear(nation, key) {
  const n = nation?.nation || {};
  if (key === "population") return n.population_year === 2020 ? "2020 人口普查" : "年份非法 / 待核验";
  if (key === "gold") return n.gdp_year === 2024 ? "2024(r)" : "年份非法 / 待核验";
  if (key === "food" || key === "production") {
    const year = nation?.official?.employment_2024?.year;
    return year === 2024 ? "2024 年末" : "年份非法 / 待核验";
  }
  if (key === "unemployment" && n.unemployment_year != null) return String(n.unemployment_year);
  return "待接入";
}

function advisorHref(id, currentHash) {
  const params = new URLSearchParams(String(currentHash || "").replace(/^#/, ""));
  params.set("advisor", id);
  params.delete("page");
  return `#${params.toString()}`;
}

function sourcesHref(currentHash) {
  const params = new URLSearchParams(String(currentHash || "").replace(/^#/, ""));
  params.set("page", "sources");
  return `#${params.toString()}`;
}

function sourceLinks(key, sources) {
  const byId = new Map((Array.isArray(sources) ? sources : []).map((source) => [source?.id, source]));
  return SOURCE_IDS[key].map((id) => byId.get(id)).filter((source) => {
    if (!source || typeof source.homepage !== "string") return false;
    try { return ["http:", "https:"].includes(new URL(source.homepage).protocol); } catch { return false; }
  }).map((source) => ({ id: source.id, title: source.title || source.id, homepage: source.homepage, vintage: source.vintage || "" }));
}

function coverageFor(states, key, rows) {
  const list = Array.isArray(states) ? states : [];
  const coveredRefs = new Set(rows.map((row) => row.ref));
  let invalid = 0;
  list.forEach((state, ref) => {
    if (coveredRefs.has(ref)) return;
    if (validState(state)) {
      const raw = key === "population" ? state.population
        : key === "gold" ? state.gdp
          : key === "food" || key === "production" ? state.employment_2024?.counts?.[key === "food" ? "employment_primary" : "employment_secondary"]
            : state.yields?.[key];
      if (raw != null && !validNumber(raw)) invalid++;
      else if (key === "gold" && state.gdp != null && (state.gdp_year !== 2024 || state.gdp_unit !== "million CNY")) invalid++;
      else if (key === "population" && state.population != null && (state.population_year !== 2020 || state.population_unit !== "people")) invalid++;
      else if ((key === "food" || key === "production") && raw != null
        && (state.employment_2024?.year !== 2024 || state.employment_2024?.unit !== "people" || state.yields?.[key] !== raw)) invalid++;
    }
  });
  return {
    states: list.length, covered: rows.length, null: Math.max(0, list.length - rows.length - invalid), invalid,
    zero: rows.filter((row) => row.value === 0).length,
  };
}

export function buildYieldCatalog({ nation, states, cities, lenses, sources } = {}) {
  const defs = statDefs(nation);
  return defs.map((def) => {
    const report = buildReport(def.key, { nation, states, cities, lenses });
    const rows = independentRows(states, def.key);
    const total = nationalValue(nation, def.key, def);
    const independentTotal = rows.length ? rows.reduce((sum, row) => sum + row.value, 0) : null;
    const reconciles = total !== null && independentTotal !== null ? total === independentTotal : null;
    const rankable = ["population", "gold", "food", "production"].includes(def.key) && total !== null
      && (def.key !== "gold" || def.unit === "million_cny") && reconciles !== false;
    const cityRows = def.key === "population" && report?.boards.modes[0]?.metros.length
      ? report.boards.modes[0].metros.slice(0, 5).map((row) => ({ ref: String(row.ref), name: row.name, value: row.value, exact: row.exact })) : [];
    return {
      key: def.key, def, report, total, totalText: fmtStat(def, total), year: entryYear(nation, def.key),
      unit: def.unit, unitLabel: UNIT_LABELS[def.unit] || `非法单位：${String(def.unit)}`,
      coverage: coverageFor(states, def.key, rows), independentTotal, reconciles,
      rankings: rankable ? rows.slice(0, 5) : [], cityRows,
      sources: sourceLinks(def.key, sources), advisor: report?.actionsEnabled === false ? null : ADVISORS[def.key] || null,
      breakdown: def.key === "food" || def.key === "production" ? report?.breakdown || null : null,
    };
  });
}

function exactValue(entry, value) {
  if (!fin(value)) return "null / 待接入";
  if (entry.key === "gold") return `${int(value)} 百万 CNY`;
  if (entry.key === "unemployment") return fmtStat(entry.def, value);
  return `${int(value)} 人`;
}

function renderSources(entry) {
  const links = entry.sources.map((source) => `<li><a data-yield-source="${esc(source.id)}" href="${esc(source.homepage)}" target="_blank" rel="noopener">${esc(source.title)}</a>${source.vintage ? `<br><span class="muted">${esc(source.vintage)}</span>` : ""}</li>`).join("");
  return `<div><dt>来源</dt><dd>${esc(entry.def.source || "来源待接入")}${links ? `<ul class="yield-source-list">${links}</ul>` : ""}</dd></div>`;
}

function renderRanking(entry, currentHash) {
  if (!entry.rankings.length) return "";
  return `<section class="yield-ranking" aria-labelledby="yield-rank-${esc(entry.key)}"><h4 id="yield-rank-${esc(entry.key)}">省级前排 · 精确值</h4>
    <p class="muted">只排同口径有效大陆省级记录；真实 0 可参与，null、非法年份/单位和不一致记录不参与。名称使用既有 <code>state=&lt;adcode&gt;</code> 入口。</p>
    <ol>${entry.rankings.map((row) => `<li data-yield-rank="${esc(entry.key)}" data-state-ref="${row.ref}" data-adcode="${esc(row.adcode)}" data-value="${row.value}">
      <a data-yield-state-link="${esc(row.adcode)}" href="${esc(stateCatalogHref(row.adcode, currentHash))}" aria-label="打开${esc(row.name)}省份详情">${esc(row.name)}</a>
      <span><code>${esc(row.adcode)}</code> · <b>${esc(exactValue(entry, row.value))}</b></span></li>`).join("")}</ol></section>`;
}

function renderCityRanking(entry) {
  if (!entry.cityRows.length) return "";
  return `<section class="yield-city-ranking" aria-labelledby="yield-cities-${esc(entry.key)}"><h4 id="yield-cities-${esc(entry.key)}">独立 Natural Earth 城市点摘要</h4>
    <p class="muted">仅单独说明 ${esc(entry.report.context[1] || "Natural Earth pop_max 城市点范围")} 这些点不是官方城市或都市区人口，不作为人均 GDP 分母，不与省级人口混算。</p>
    <ol>${entry.cityRows.map((row) => `<li data-yield-city-ref="${esc(row.ref)}" data-value="${row.value}"><span>${esc(row.name)}</span><b>${esc(row.exact)}</b><code>${esc(row.ref)}</code></li>`).join("")}</ol></section>`;
}

function renderBreakdown(entry) {
  if (!entry.breakdown) return "";
  const rows = entry.breakdown.groups.flatMap((group) => group.rows);
  return `<section class="yield-breakdown"><h4>${esc(entry.breakdown.title)}</h4><p class="muted">${esc(entry.breakdown.note)}</p>
    <ul>${rows.map((row) => `<li class="${row.strong ? "is-current" : ""}"><span>${esc(row.label)}</span><b>${esc(row.text)}</b><small>${esc(row.sub)}</small></li>`).join("")}</ul></section>`;
}

export function renderYieldCatalog(data, currentHash = "") {
  const entries = buildYieldCatalog(data);
  return `<section class="yield-catalog" data-yield-catalog data-stat-count="${entries.length}" aria-label="真实核心指标目录">
    <p>以下人口、五个 yield 与失业率直接由当前生产 <code>nation.json</code>、<code>states.json</code>、<code>cities.json</code>、<code>lenses.json</code> 和 <code>sources.json</code> 计算。全国人口/GDP 只合计有值大陆省级单元，不含港澳台；人数、人年、比例和百万 CNY 不混算。</p>
    <p class="muted">null 不是 0。无兼容指标时不生成排行榜、增长、专业化（LQ）、人均 GDP 或城市行业值。Natural Earth <code>pop_max</code> 只作独立城市点摘要。</p>
    <p class="yield-catalog-sources"><a href="${esc(sourcesHref(currentHash))}" data-pedia-sources>查看完整来源、缓存校验与方法 ›</a></p>
    <div class="yield-catalog-list">${entries.map((entry) => `<article class="yield-stat ${entry.total === null ? "is-null" : ""}" data-yield-stat="${esc(entry.key)}" data-value="${entry.total === null ? "null" : entry.total}" data-state-coverage="${entry.coverage.covered}" data-null-count="${entry.coverage.null}" data-zero-count="${entry.coverage.zero}">
      <div class="yield-stat-head"><h3 id="yield-stat-${esc(entry.key)}">${esc(entry.def.name)}</h3><data ${entry.total === null ? "" : `value="${entry.total}"`}>${esc(entry.totalText)}</data></div>
      <p>${esc(entry.def.description)}</p>
      <dl class="yield-stat-meta">
        <div><dt>年份 / 单位</dt><dd>${esc(entry.year)}<br>${esc(entry.unitLabel)} <code>${esc(entry.unit)}</code></dd></div>
        <div><dt>适用范围 / 有效省级计数</dt><dd>${entry.coverage.covered} 个有效大陆省级单元 / ${entry.coverage.states} 条省级命名记录；null / 未覆盖 ${entry.coverage.null}；真实 0 共 ${entry.coverage.zero}；非法或不一致 ${entry.coverage.invalid}。<br>${esc(entry.report?.context.join(" ") || "无兼容生产指标。")}</dd></div>
        ${renderSources(entry)}
        <div><dt>独立合计对账</dt><dd>${entry.independentTotal === null ? "无有效省级值，不将缺失合计写成 0。" : `当前省级记录独立合计：${esc(exactValue(entry, entry.independentTotal))}。`}${entry.reconciles === null ? "全国值缺失，不作相等声明。" : entry.reconciles ? "与全国总量精确一致。" : "与全国总量不一致；已停止排行榜，需核验生产记录。"}</dd></div>
      </dl>
      ${renderBreakdown(entry)}${renderRanking(entry, currentHash)}${renderCityRanking(entry)}
      <nav class="yield-actions" aria-label="${esc(entry.def.label)}相关原生入口">
        ${entry.report?.lens ? `<a data-lens-link="${esc(entry.report.lens.id)}" data-yield-link="lens" href="${esc(lensCatalogHref(entry.report.lens.id, currentHash))}">相关地图：${esc(entry.report.lens.name)}</a><small>同口径透镜；不是另一份统计。</small>` : ""}
        ${entry.advisor ? `<a data-yield-advisor-link="${esc(entry.advisor.id)}" data-yield-link="advisor" href="${esc(advisorHref(entry.advisor.id, currentHash))}">相关 Advisor：${esc(entry.advisor.label)}</a><small>相关而非同一指标。</small>` : ""}
      </nav>
    </article>`).join("")}</div>
  </section>`;
}

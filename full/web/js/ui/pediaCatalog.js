import { esc, int } from "../format.js";

const NUMERIC_FIELDS = ["gdp", "nbs_yearbook_2024", "population"];
const REQUIRED_FIELDS = [
  "adcode", "name", "name_en", "mainland",
  "gdp", "gdp_unit", "gdp_year",
  "nbs_yearbook_2024", "nbs_yearbook_2024_unit",
  "population", "population_unit", "population_year",
];

function fail(message) {
  throw new Error(`Invalid province catalogue: ${message}`);
}

export function buildStateCatalog(states) {
  if (!Array.isArray(states) || states.length !== 34) fail("expected exactly 34 production records");
  const ids = new Set();
  const rows = states.map((state, index) => {
    if (!state || typeof state !== "object" || Array.isArray(state)) fail(`record ${index} is not an object`);
    for (const field of REQUIRED_FIELDS) if (!Object.hasOwn(state, field)) fail(`record ${index} is missing ${field}`);
    const { adcode, name, name_en } = state;
    if (typeof adcode !== "string" || !/^\d{6}$/.test(adcode) || adcode === "100000_JD") fail(`record ${index} has an invalid adcode`);
    if (ids.has(adcode)) fail(`duplicate adcode ${adcode}`);
    ids.add(adcode);
    if (typeof name !== "string" || !name.trim() || typeof name_en !== "string" || !name_en.trim()) fail(`${adcode} has an invalid name`);
    if (typeof state.mainland !== "boolean") fail(`${adcode} has an invalid mainland flag`);
    if (state.gdp_unit !== "million CNY" || state.nbs_yearbook_2024_unit !== "million CNY") fail(`${adcode} has an invalid GDP unit`);
    if (state.population_unit !== "people") fail(`${adcode} has an invalid population unit`);
    for (const field of NUMERIC_FIELDS) {
      const value = state[field];
      if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) fail(`${adcode} has an invalid ${field}`);
      if (state.mainland && value === null) fail(`${adcode} is a mainland record with null ${field}`);
      if (!state.mainland && value !== null) fail(`${adcode} is a non-mainland record with a covered ${field}`);
    }
    const expectedGdpYear = state.gdp === null ? null : 2024;
    const expectedPopulationYear = state.population === null ? null : 2020;
    if (state.gdp_year !== expectedGdpYear) fail(`${adcode} has an invalid GDP vintage`);
    if (state.population_year !== expectedPopulationYear) fail(`${adcode} has an invalid population vintage`);
    return {
      adcode, name, name_en, mainland: state.mainland,
      gdp: state.gdp, nbs_yearbook_2024: state.nbs_yearbook_2024, population: state.population,
    };
  });
  const covered = rows.filter((row) => row.mainland);
  if (covered.length !== 31 || rows.filter((row) => !row.mainland).length !== 3) fail("expected 31 covered mainland records and three null-only records");
  const summary = { count: covered.length };
  for (const field of NUMERIC_FIELDS) summary[field] = covered.reduce((total, row) => total + row[field], 0);
  return { rows, summary };
}

export function stateCatalogHref(adcode, currentHash = "") {
  if (typeof adcode !== "string" || !/^\d{6}$/.test(adcode) || adcode === "100000_JD") fail(`cannot link ${String(adcode)}`);
  const params = new URLSearchParams(String(currentHash).replace(/^#/, ""));
  params.set("state", adcode);
  for (const key of ["page", "city", "view", "section", "at"]) params.delete(key);
  return `#${params.toString()}`;
}

function metricCell(row, field, label) {
  const value = row[field];
  if (value === null) return `<td class="num is-null" data-field="${field}" data-null="true" data-label="${esc(label)}">null / 未覆盖</td>`;
  return `<td class="num" data-field="${field}" data-value="${value}" data-label="${esc(label)}">${int(value)}</td>`;
}

export function renderStateCatalog(states, currentHash = "") {
  const { rows, summary } = buildStateCatalog(states);
  const body = rows.map((row) => `<tr data-state-row="${row.adcode}">
    <th scope="row"><a class="state-catalog-link" data-state-link="${row.adcode}" href="${esc(stateCatalogHref(row.adcode, currentHash))}" aria-label="打开${esc(row.name)} ${esc(row.name_en)} 省份详情"><span class="state-name">${esc(row.name)}</span><span class="state-name-en">${esc(row.name_en)}</span><code>${row.adcode}</code></a></th>
    ${metricCell(row, "gdp", "省级 GDP · 百万 CNY · 2024(r)")}
    ${metricCell(row, "nbs_yearbook_2024", "NBS 年鉴 GDP · 百万 CNY · 2024")}
    ${metricCell(row, "population", "人口 · 人数 · 2020 普查")}
  </tr>`).join("");
  return `<section class="state-catalog" data-catalog-count="${rows.length}" aria-label="省级区域目录">
    <p>以下 ${rows.length} 条记录严格按生产 <code>states.json</code> 原始顺序生成，每条恰好一次。选择名称可通过现有 <code>state=&lt;adcode&gt;</code> 路由关闭典籍并打开真实省份详情。</p>
    <p class="muted">两个 GDP 字段相互独立，不能替换或合并；所有数值均为原始单位，不计算或暗示跨年份人均 GDP。港澳台保持 null，不填 0。</p>
    <p class="state-catalog-source"><a href="#page=sources" data-pedia-sources>来源与口径：Wikipedia 修订二手序列、NBS《中国统计年鉴2025》3-9、2020 人口普查 ›</a></p>
    <table class="state-catalog-table">
      <caption>34 个省级命名区域；GDP 单位为百万 CNY，人口单位为人数</caption>
      <thead><tr><th scope="col">省级区域 / adcode</th><th scope="col" class="num">省级 GDP<br><span>百万 CNY · 2024(r)<br>修订二手序列</span></th><th scope="col" class="num">NBS 年鉴 GDP<br><span>百万 CNY · 2024<br>独立官方字段</span></th><th scope="col" class="num">人口<br><span>人数 · 2020 普查</span></th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr data-catalog-summary><th scope="row">${summary.count} 个有值大陆省级单元合计<br><span>即时计算；不含港澳台 null</span></th>${metricCell(summary, "gdp", "31 大陆单元省级 GDP 合计 · 百万 CNY")}${metricCell(summary, "nbs_yearbook_2024", "31 大陆单元 NBS 年鉴 GDP 合计 · 百万 CNY")}${metricCell(summary, "population", "31 大陆单元人口合计 · 人数 · 2020 普查")}</tr></tfoot>
    </table>
  </section>`;
}

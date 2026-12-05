import { esc } from "../format.js";
import { formatLensTick, formatLensValue, lensDescription, lensSourceDetails, publicLensNote } from "./lenses.js";

const REQUIRED_FIELDS = [
  "id", "name", "group", "description", "note", "unit", "source", "scale", "domain",
  "format", "higher_is", "scope", "ramp", "values",
];
const FORMATS = new Set(["int", "float", "pct", "million_cny", "usd", "minutes", "years", "category"]);
const SCOPES = new Set(["land", "water", "coverage"]);

function fail(message) {
  throw new Error(`Invalid lens catalogue: ${message}`);
}

function text(value, label) {
  if (typeof value !== "string" || !value.trim()) fail(`${label} must be non-empty text`);
  return value;
}

export function buildLensCatalog(lensFile, sources) {
  if (!lensFile || typeof lensFile !== "object" || !Array.isArray(lensFile.groups) || !Array.isArray(lensFile.lenses)) fail("expected groups and lenses arrays");
  if (lensFile.groups.length !== 10 || lensFile.lenses.length !== 20) fail("expected exactly 10 production groups and 20 lenses");
  if (!Array.isArray(sources)) fail("sources must be an array");
  text(lensFile.vintage, "registry vintage");
  const groupIds = new Set();
  const groups = lensFile.groups.map((group, index) => {
    if (!group || typeof group !== "object" || Array.isArray(group)) fail(`group ${index} is not an object`);
    const id = text(group.id, `group ${index} id`);
    if (!/^[a-z][a-z0-9_]*$/.test(id) || groupIds.has(id)) fail(`invalid or duplicate group id ${id}`);
    groupIds.add(id);
    return { id, name: text(group.name, `${id} name`), lenses: [] };
  });
  const sourceIds = new Set(sources.map((source) => source?.id));
  const lensIds = new Set();
  const rows = lensFile.lenses.map((lens, index) => {
    if (!lens || typeof lens !== "object" || Array.isArray(lens)) fail(`lens ${index} is not an object`);
    for (const field of REQUIRED_FIELDS) if (!Object.hasOwn(lens, field)) fail(`lens ${index} is missing ${field}`);
    const id = text(lens.id, `lens ${index} id`);
    if (!/^[a-z][a-z0-9_]*$/.test(id) || lensIds.has(id)) fail(`invalid or duplicate lens id ${id}`);
    lensIds.add(id);
    if (!groupIds.has(lens.group)) fail(`${id} references unknown group ${lens.group}`);
    if (!sourceIds.has(lens.source)) fail(`${id} references unknown source ${lens.source}`);
    const name = text(lens.name, `${id} name`);
    const description = text(lens.description, `${id} description`);
    const note = text(lens.note, `${id} note`);
    const unit = text(lens.unit, `${id} unit`);
    if (!["linear", "log"].includes(lens.scale)) fail(`${id} has invalid scale ${lens.scale}`);
    if (!FORMATS.has(lens.format)) fail(`${id} has invalid format ${lens.format}`);
    if (!["good", "bad", "neutral"].includes(lens.higher_is)) fail(`${id} has invalid higher_is`);
    if (!SCOPES.has(lens.scope)) fail(`${id} has invalid scope ${lens.scope}`);
    if (!Array.isArray(lens.domain) || lens.domain.length !== 2 || lens.domain.some((value) => typeof value !== "number" || !Number.isFinite(value))
      || lens.domain[0] > lens.domain[1] || (lens.scale === "log" && lens.domain[0] <= 0)) fail(`${id} has invalid domain`);
    if (!Array.isArray(lens.ramp) || lens.ramp.length < 2 || lens.ramp.some((color) => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) fail(`${id} has invalid ramp`);
    if (!Array.isArray(lens.values) || lens.values.some((value) => value !== null && (typeof value !== "number" || !Number.isFinite(value)))) fail(`${id} has invalid values`);
    const category = lens.format === "category";
    if (category) {
      if (!Array.isArray(lens.categories) || lens.categories.length < 2 || lens.categories.length !== lens.ramp.length
        || lens.domain[0] !== 0 || lens.domain[1] !== lens.categories.length - 1) fail(`${id} has invalid categories`);
      const categoryIds = new Set();
      for (const [k, entry] of lens.categories.entries()) {
        if (!entry || typeof entry !== "object" || !/^[a-z][a-z0-9_]*$/.test(entry.id || "") || categoryIds.has(entry.id)) fail(`${id} has invalid category ${k}`);
        categoryIds.add(entry.id);
        text(entry.name, `${id} category ${k} name`);
        if (entry.color !== lens.ramp[k]) fail(`${id} category ${k} color does not match its ramp`);
      }
      if (lens.values.some((value) => value !== null && (!Number.isInteger(value) || value < 0 || value >= lens.categories.length))) fail(`${id} has an out-of-range category value`);
    } else if (Object.hasOwn(lens, "categories")) fail(`${id} is numeric but declares categories`);
    const source = lensSourceDetails(lens, sources, lensFile.vintage);
    if (!source.name || !source.vintage) fail(`${id} has incomplete source vintage`);
    return {
      id, name, group: lens.group, description, note, unit, source: lens.source,
      sourceName: source.name, vintage: source.vintage, scale: lens.scale, domain: [...lens.domain],
      format: lens.format, higher_is: lens.higher_is, scope: lens.scope,
      categories: category ? lens.categories.map((entry) => ({ ...entry })) : null,
      nullCount: lens.values.reduce((count, value) => count + (value === null), 0),
      zeroCount: lens.values.reduce((count, value) => count + (value === 0), 0),
      valueCount: lens.values.length,
    };
  });
  for (const row of rows) groups.find((group) => group.id === row.group).lenses.push(row);
  return { vintage: lensFile.vintage, groups, rows };
}

export function lensCatalogHref(id, currentHash = "") {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_]*$/.test(id)) fail(`cannot link ${String(id)}`);
  const params = new URLSearchParams(String(currentHash).replace(/^#/, ""));
  params.set("lens", id);
  params.delete("page");
  params.delete("band");
  return `#${params.toString()}`;
}

function domainText(lens) {
  return lens.format === "category"
    ? `${lens.domain[0]}–${lens.domain[1]}（类别索引）`
    : `${formatLensTick(lens, 0, 0)} – ${formatLensTick(lens, 1, 4)}`;
}

const SCOPE_LABELS = { land: "陆地网格", water: "水面网格", coverage: "有覆盖的记录" };
const DIRECTION_LABELS = {
  good: "数值越高越有利", bad: "较高数值更需关注", neutral: "只比较差异，不作优劣排名",
};
const publicVintage = (value) => String(value).replaceAll("本阶段字段参考期", "指标参考期");

export function renderLensCatalog(lensFile, sources, currentHash = "") {
  const model = buildLensCatalog(lensFile, sources);
  const byId = new Map(lensFile.lenses.map((lens) => [lens.id, lens]));
  const item = (row) => {
    const lens = byId.get(row.id);
    return `<article class="lens-catalog-item ${row.format === "category" ? "is-category" : "is-numeric"}" data-lens-row="${esc(row.id)}" data-lens-source="${esc(row.source)}" data-null-count="${row.nullCount}" data-zero-count="${row.zeroCount}">
      <div class="lens-catalog-head"><h4>${esc(row.name)}</h4><a class="lens-catalog-apply" data-lens-link="${esc(row.id)}" href="${esc(lensCatalogHref(row.id, currentHash))}" aria-label="应用${esc(row.name)}到真实地图">应用到地图</a></div>
      <p>${esc(lensDescription(lens))}</p><p class="muted">${esc(publicLensNote(lens))} 真实 0 保留为 0；暂无数据不填为 0。</p>
      <dl class="lens-catalog-meta">
        <div><dt>单位与形式</dt><dd>${esc(row.unit)} · ${row.format === "category" ? "分类" : "数值"}</dd></div>
        <div><dt>来源与版本</dt><dd>${esc(row.sourceName)}<br>${esc(publicVintage(row.vintage))}</dd></div>
        <div><dt>刻度与着色范围</dt><dd>${row.scale === "log" ? "对数刻度" : "线性刻度"} · <span data-lens-domain="${esc(JSON.stringify(row.domain))}">${esc(domainText(lens))}</span><br><span class="muted">着色范围用于阅读地图，不是统计汇总。</span></dd></div>
        <div><dt>适用范围与数值方向</dt><dd>${esc(SCOPE_LABELS[row.scope])} · ${esc(DIRECTION_LABELS[row.higher_is])}<br>暂无数据示例：${esc(formatLensValue(lens, null))}；0 示例：${esc(formatLensValue(lens, 0))}</dd></div>
      </dl>
      ${row.categories ? `<ol class="lens-catalog-categories" aria-label="${esc(row.name)}类别">${row.categories.map((category, index) => `<li data-category-id="${esc(category.id)}"><i style="background:${esc(category.color)}" aria-hidden="true"></i><span>${index} · ${esc(category.name)}</span></li>`).join("")}</ol>` : ""}
    </article>`;
  };
  return `<section class="lens-catalog" data-lens-catalog data-catalog-count="${model.rows.length}" data-group-count="${model.groups.length}" aria-label="数据透镜目录">
    <p>这里按 ${model.groups.length} 个主题整理 ${model.rows.length} 个地图透镜。选择“应用到地图”，即可查看对应图例与地区差异。</p>
    <p class="muted">数据版本：${esc(model.vintage)}</p>
    <p class="lens-catalog-source"><a href="#page=sources" data-pedia-sources>查看完整来源与统计方法 ›</a></p>
    ${model.groups.map((group) => `<section class="lens-catalog-group" data-lens-group="${esc(group.id)}" aria-labelledby="lens-group-${esc(group.id)}"><h3 class="grp" id="lens-group-${esc(group.id)}">${esc(group.name)} <span>${group.lenses.length}</span></h3><div class="lens-catalog-list">${group.lenses.map(item).join("")}</div></section>`).join("")}
  </section>`;
}

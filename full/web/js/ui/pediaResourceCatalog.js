import { esc } from "../format.js";
import { glyph } from "./icon.js";

const TYPE_FIELDS = ["id", "name", "category", "description", "source", "min_value", "unit", "icon", "emoji"];
const CATEGORY_NAMES = { energy: "能源", mineral: "矿产" };

function fail(message) {
  throw new Error(`Invalid resource catalogue: ${message}`);
}

function text(value, label) {
  if (typeof value !== "string" || !value.trim()) fail(`${label} must be non-empty text`);
  return value;
}

function nullableNumber(value, label) {
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) fail(`${label} must be null or a finite number`);
  return value;
}

function sourceModel(source) {
  return {
    id: text(source.id, "source id"),
    title: text(source.title, `${source.id} title`),
    publisher: text(source.publisher, `${source.id} publisher`),
    homepage: text(source.homepage, `${source.id} homepage`),
    description: text(source.description, `${source.id} description`),
    license: text(source.license, `${source.id} license`),
    vintage: text(source.vintage, `${source.id} vintage`),
  };
}

export function buildResourceCatalog(resourceFile, sources) {
  if (!resourceFile || typeof resourceFile !== "object" || Array.isArray(resourceFile)
    || !Array.isArray(resourceFile.types) || !Array.isArray(resourceFile.items)) fail("expected types and items arrays");
  if (resourceFile.types.length !== 7) fail("expected exactly seven production types");
  if (!Array.isArray(sources)) fail("sources must be an array");
  const sourceById = new Map();
  for (const source of sources) {
    if (!source || typeof source !== "object" || Array.isArray(source)) fail("source records must be objects");
    const model = sourceModel(source);
    if (sourceById.has(model.id)) fail(`duplicate source ${model.id}`);
    sourceById.set(model.id, model);
  }
  const typeById = new Map();
  const rows = resourceFile.types.map((type, index) => {
    if (!type || typeof type !== "object" || Array.isArray(type)) fail(`type ${index} is not an object`);
    for (const field of TYPE_FIELDS) if (!Object.hasOwn(type, field)) fail(`type ${index} is missing ${field}`);
    const id = text(type.id, `type ${index} id`);
    if (!/^[a-z][a-z0-9_]*$/.test(id) || typeById.has(id)) fail(`invalid or duplicate type id ${id}`);
    text(type.name, `${id} name`);
    text(type.category, `${id} category`);
    text(type.description, `${id} description`);
    text(type.icon, `${id} icon`);
    text(type.emoji, `${id} emoji`);
    nullableNumber(type.min_value, `${id} min_value`);
    if (type.min_value !== null && type.min_value < 0) fail(`${id} min_value must not be negative`);
    if (type.unit !== null) text(type.unit, `${id} unit`);
    if (!sourceById.has(type.source)) fail(`${id} references unknown source ${type.source}`);
    const row = {
      id, name: type.name, category: type.category, description: type.description,
      source: type.source, sourceDetails: sourceById.get(type.source),
      min_value: type.min_value, unit: type.unit, icon: type.icon, emoji: type.emoji,
      color: type.color || "#c9a45c", itemCount: 0, knownCount: 0, nullCount: 0, zeroCount: 0,
      mappedSum: null,
    };
    typeById.set(id, row);
    return row;
  });
  const itemIds = new Set();
  const sums = new Map(rows.map((row) => [row.id, 0]));
  const summable = new Map(rows.map((row) => [row.id, true]));
  resourceFile.items.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) fail(`item ${index} is not an object`);
    const row = typeById.get(item.type);
    if (!row) fail(`item ${index} references unknown type ${item.type}`);
    text(item.id, `item ${index} id`);
    if (itemIds.has(item.id)) fail(`duplicate item id ${item.id}`);
    itemIds.add(item.id);
    if (item.source !== row.source) fail(`${item.id} source does not match ${row.id}`);
    nullableNumber(item.value, `${item.id} value`);
    if ((item.unit ?? row.unit) !== row.unit) fail(`${item.id} unit does not match ${row.unit}`);
    row.itemCount++;
    if (item.value === null) {
      row.nullCount++;
      summable.set(row.id, false);
    } else {
      row.knownCount++;
      if (item.value === 0) row.zeroCount++;
      sums.set(row.id, sums.get(row.id) + item.value);
    }
    if (row.unit === null) summable.set(row.id, false);
  });
  for (const row of rows) {
    if (row.itemCount > 0 && summable.get(row.id)) row.mappedSum = sums.get(row.id);
  }
  const groups = [];
  for (const row of rows) {
    let group = groups.find((entry) => entry.id === row.category);
    if (!group) {
      group = { id: row.category, name: CATEGORY_NAMES[row.category] || row.category, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return { rows, groups, itemCount: resourceFile.items.length };
}

function energyFilter(type) {
  const min = type.unit === "MW" && Number.isFinite(type.min_value)
    && type.min_value >= 0 && type.min_value <= 3000 && type.min_value % 100 === 0 ? type.min_value : 0;
  return `${type.id}${min ? `@${min}` : ""}`;
}

export function resourceCatalogHref(type, currentHash = "") {
  if (!type || typeof type !== "object" || !/^[a-z][a-z0-9_]*$/.test(type.id || "")) fail("cannot link this resource type");
  const filter = energyFilter(type);
  const params = new URLSearchParams(String(currentHash).replace(/^#/, ""));
  params.set("advisor", "energy");
  params.set("filter", filter);
  params.delete("page");
  return `#${params.toString()}`;
}

function numberText(value) {
  return Number(value.toFixed(3)).toLocaleString("zh-CN");
}

function thresholdText(row) {
  if (row.min_value === null) return "null / 不适用；当前类型没有数值纳入阈值";
  return `≥ ${numberText(row.min_value)}${row.unit ? ` ${row.unit}` : ""}；仅为地图纳入阈值`;
}

function sumText(row) {
  if (row.mappedSum === null) {
    return row.unit === null
      ? "mapped-sum=null；没有可加数值单位，不合计、不填 0"
      : `mapped-sum=null；${row.nullCount.toLocaleString("zh-CN")} 条 null 使合计不可用，不填 0`;
  }
  return `${numberText(row.mappedSum)} ${row.unit} · mapped-sum；仅 ${row.itemCount.toLocaleString("zh-CN")} 条当前映射记录`;
}

function resourceRow(row, currentHash) {
  const source = row.sourceDetails;
  return `<tr class="resource-catalog-item" data-resource-row="${esc(row.id)}" data-category="${esc(row.category)}"
    data-item-count="${row.itemCount}" data-known-count="${row.knownCount}" data-null-count="${row.nullCount}" data-zero-count="${row.zeroCount}"
    ${row.mappedSum === null ? 'data-mapped-sum="null"' : `data-mapped-sum="${esc(row.mappedSum)}" data-mapped-sum-value="${esc(row.mappedSum)}"`}>
    <th scope="row"><div class="resource-catalog-title"><span class="resource-catalog-icon" style="--resource-color:${esc(row.color)}">${glyph(row, 28)}</span><span><h4>${esc(row.name)} <code>${esc(row.id)}</code></h4><span class="resource-catalog-category">${esc(CATEGORY_NAMES[row.category] || row.category)} · ${esc(row.category)}</span></span></div></th>
    <td><p>${esc(row.description)}</p>
      <dl class="resource-catalog-meta">
        <div><dt>映射记录</dt><dd><b>${row.itemCount.toLocaleString("zh-CN")}</b> 条；有限已知值 ${row.knownCount.toLocaleString("zh-CN")} 条；null ${row.nullCount.toLocaleString("zh-CN")} 条；真实 0 为 ${row.zeroCount.toLocaleString("zh-CN")} 条</dd></div>
        <div><dt>单位 / 纳入阈值</dt><dd>${esc(row.unit ?? "null / 无可加数值单位")}<br>${esc(thresholdText(row))}</dd></div>
        <div class="resource-catalog-sum"><dt>当前映射子集合计</dt><dd>${esc(sumText(row))}</dd></div>
        <div><dt>来源与口径</dt><dd><a href="${esc(source.homepage)}" target="_blank" rel="noopener" data-resource-source="${esc(source.id)}">${esc(source.title)}</a><br><code>${esc(source.id)}</code> · ${esc(source.publisher)}<br>${esc(source.vintage)}<details><summary>许可与来源口径</summary><p>${esc(source.license)}</p><p>${esc(source.description)}</p></details></dd></div>
      </dl>
      <a class="resource-catalog-apply" data-resource-link="${esc(row.id)}" href="${esc(resourceCatalogHref(row, currentHash))}" aria-label="在 Energy Advisor 与地图中查看${esc(row.name)}">在 Energy Advisor 与地图中查看</a>
    </td></tr>`;
}

export function renderResourceCatalog(resourceFile, sources, currentHash = "") {
  const model = buildResourceCatalog(resourceFile, sources);
  return `<section class="resource-catalog" data-resource-catalog data-catalog-count="${model.rows.length}" data-item-count="${model.itemCount}" aria-label="真实资源映射目录">
    <p>以下 ${model.rows.length} 类、${model.itemCount.toLocaleString("zh-CN")} 条记录严格由生产 <code>resources.json</code> 的 types/items 与 <code>sources.json</code> 派生，保留类型原始顺序，每条恰好一次。</p>
    <p class="muted">记录数与 mapped-sum 只描述当前映射子集，不是全国总容量、产量或运营设施普查。有限已知值与 null 分列；只有该类型全部记录为有限数值且单位一致时才显示 mapped-sum。MRDS 矿床/地点不是运营矿山，value=null 不填 0。</p>
    ${model.groups.map((group) => `<section class="resource-catalog-group" data-resource-group="${esc(group.id)}" aria-labelledby="resource-group-${esc(group.id)}"><h3 class="grp" id="resource-group-${esc(group.id)}">${esc(group.name)} · ${esc(group.id)} <span>${group.rows.length}</span></h3>
      <table class="resource-catalog-table" aria-label="${esc(group.name)}资源类型"><tbody>${group.rows.map((row) => resourceRow(row, currentHash)).join("")}</tbody></table>
    </section>`).join("")}
  </section>`;
}

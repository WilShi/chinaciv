import { esc } from "../../format.js";

export const CHINA_CENSUS_TABLES = Object.freeze([
  Object.freeze({ key: "age", title: "年龄 · 全数表 1-5", sourceTable: "A0105" }),
  Object.freeze({ key: "education", title: "受教育程度 · 3 岁及以上 · 全数表 1-6", sourceTable: "A0106", universe: "population_age_3_plus" }),
  Object.freeze({ key: "migration", title: "户口登记地 · 全数表 7-1", sourceTable: "A0701" }),
]);

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isShare = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const closeShare = (actual, expected) => isShare(actual) && Math.abs(actual - expected) <= 1e-10;
const invalidTable = (key) => ({ key, status: "invalid", categories: [] });

function groupDefinitions(data, definition) {
  if (!isRecord(data.groups) || !Array.isArray(data.groups[definition.key])) return null;
  const groups = data.groups[definition.key], keys = new Set();
  if (!groups.length) return null;
  for (const group of groups) {
    if (!isRecord(group) || typeof group.key !== "string" || !group.key || typeof group.label !== "string" || !group.label || keys.has(group.key)) return null;
    keys.add(group.key);
  }
  return groups;
}

function validatedTable(row, national, groups, definition) {
  if (!isRecord(row) || !isRecord(national) || !isRecord(row.counts) || !isRecord(row.shares)
    || !isRecord(national.counts) || !isRecord(national.shares)
    || !isCount(row.total) || row.total <= 0 || !isCount(national.total) || national.total <= 0
    || row.year !== 2020 || national.year !== 2020 || row.sample !== "census_full_count" || national.sample !== "census_full_count"
    || row.source_table !== definition.sourceTable || national.source_table !== definition.sourceTable
    || (definition.universe && (row.universe !== definition.universe || national.universe !== definition.universe))) return null;
  let countTotal = 0, nationalCountTotal = 0;
  const categories = [];
  for (const { key, label } of groups) {
    if (!own(row.counts, key) || !own(row.shares, key) || !own(national.counts, key) || !own(national.shares, key)) return null;
    const count = row.counts[key], nationalCount = national.counts[key];
    if (!isCount(count) || !isCount(nationalCount)) return null;
    const share = count / row.total, nationalShare = nationalCount / national.total;
    if (!closeShare(row.shares[key], share) || !closeShare(national.shares[key], nationalShare)) return null;
    countTotal += count; nationalCountTotal += nationalCount;
    categories.push({ key, label, count, share, nationalCount, nationalShare });
  }
  if (countTotal !== row.total || nationalCountTotal !== national.total) return null;
  return {
    key: definition.key, title: definition.title, sourceTable: definition.sourceTable,
    year: row.year, universe: row.universe || null, status: "ready", total: row.total,
    nationalTotal: national.total, countTotal, nationalCountTotal, categories,
  };
}

function validatedSupplement(table, row, national, kind) {
  const age = kind === "age";
  const countKey = age ? "age_65_plus" : "college_plus", shareKey = `${countKey}_share`;
  const count = row[countKey], nationalCount = national[countKey];
  if (!isCount(count) || !isCount(nationalCount) || !closeShare(row[shareKey], count / table.total)
    || !closeShare(national[shareKey], nationalCount / table.nationalTotal)) return null;
  if (!age) {
    const keys = ["education_college", "education_bachelor", "education_master", "education_doctorate"];
    const sum = keys.reduce((total, key) => total + row.counts[key], 0);
    const nationalSum = keys.reduce((total, key) => total + national.counts[key], 0);
    if (sum !== count || nationalSum !== nationalCount) return null;
  }
  return {
    key: countKey, label: age ? "65 岁及以上" : "大专及以上（含专科，不是学士学位比例）",
    count, share: count / table.total, nationalCount, nationalShare: nationalCount / table.nationalTotal,
  };
}

export function chinaCensusModel(data, provinceId, failed = false) {
  if (failed) return { status: "failed" };
  if (data === undefined) return { status: "loading" };
  if (!isRecord(data) || !isRecord(data.provinces) || !isRecord(data.national)
    || data.geography !== "province_only" || !isRecord(data.cities) || !isRecord(data.counties)
    || Object.keys(data.cities).length || Object.keys(data.counties).length) return { status: "unavailable" };
  if (typeof provinceId !== "string" || !/^\d{6}$/.test(provinceId) || !own(data.provinces, provinceId)) return { status: "missing", provinceId: null };
  const province = data.provinces[provinceId];
  if (!isRecord(province) || typeof province.name !== "string" || !province.name || province.geography !== "province") return { status: "invalid", provinceId };
  const tables = [];
  for (const definition of CHINA_CENSUS_TABLES) {
    const groups = groupDefinitions(data, definition);
    if (!groups || !own(province, definition.key) || !own(data.national, definition.key)) return { status: "invalid", provinceId };
    if (province[definition.key] === null) {
      tables.push({ key: definition.key, title: definition.title, sourceTable: definition.sourceTable, status: "null", categories: [] });
      continue;
    }
    const national = data.national[definition.key];
    const table = validatedTable(province[definition.key], national, groups, definition);
    if (!table) return { status: "invalid", provinceId };
    if (definition.key !== "migration") {
      table.supplement = validatedSupplement(table, province[definition.key], national, definition.key);
      if (!table.supplement) return { status: "invalid", provinceId };
    }
    tables.push(table);
  }
  return {
    status: "ready", provinceId, name: province.name, year: 2020, geography: "province",
    vintage: typeof data.vintage === "string" ? data.vintage : null,
    tables,
    unavailable: { city: null, county: null, industry: null, occupation: null, commute: null },
  };
}

export function censusPercent(value) {
  if (value == null) return "null / 不可用";
  if (value === 0) return "0.00%";
  let places = 4, text = (value * 100).toFixed(places);
  while (Number(text) === 0 && places < 16) { places += 2; text = (value * 100).toFixed(places); }
  text = text.replace(/(\.\d*?[1-9])0+$/, "$1");
  const decimals = text.includes(".") ? text.split(".")[1].length : 0;
  return `${text}${decimals === 0 ? ".00" : decimals === 1 ? "0" : ""}%`;
}

const countText = (value) => `${value.toLocaleString("zh-CN")} 人`;
const readoutDefault = "Tab 审查；Enter/空格/触控固定。精确计数与份额见表。";

function supplementHtml(table) {
  const item = table.supplement;
  return `<p class="cv-callout cv-census-supplement" data-census-supplement="${esc(item.key)}" data-count="${item.count}" data-share="${item.share}" data-national-count="${item.nationalCount}" data-national-share="${item.nationalShare}">${esc(item.label)}：${countText(item.count)} · ${censusPercent(item.share)}；全国 ${countText(item.nationalCount)} · ${censusPercent(item.nationalShare)}</p>`;
}

function tableHtml(table, provinceName) {
  const titleId = `cv-census-title-${table.key}`, readoutId = `cv-census-readout-${table.key}`;
  if (table.status === "null") return `<section class="cv-census-group" data-census-group="${table.key}" data-table-status="null" aria-labelledby="${titleId}"><h4 id="${titleId}">${esc(table.title)}</h4><p class="adv-empty" data-official-null data-null="true">该省此表为 null / 不可用：未完整通过双次 OCR 与合计核验；不画成 0，也不用全国值填补。</p></section>`;
  const rows = table.categories.map((item) => `<tr class="cv-census-row" data-citizen-key="${esc(item.key)}" data-count="${item.count}" data-share="${item.share}" data-national-count="${item.nationalCount}" data-national-share="${item.nationalShare}" data-null="false"><th scope="row"><button type="button" class="cv-census-category" data-census-key="${esc(item.key)}" aria-pressed="false" aria-describedby="${readoutId}"><span>${esc(item.label)}</span></button></th><td data-label="省级计数" data-census-count>${countText(item.count)}</td><td data-label="省级份额" data-census-share>${censusPercent(item.share)}</td><td data-label="全国计数" data-census-national-count>${countText(item.nationalCount)}</td><td data-label="全国份额" data-census-national-share>${censusPercent(item.nationalShare)}</td></tr>`).join("");
  return `<details class="cv-census-group" data-census-group="${table.key}" data-table-status="ready" aria-labelledby="${titleId}"${table.key === "age" ? " open" : ""}><summary id="${titleId}">${esc(table.title)}</summary>${table.key === "education" ? supplementHtml(table) : ""}<table class="cv-census-table"><caption>${esc(provinceName)}与全国对照；类别顺序与 citizens.json 一致</caption><thead><tr><th scope="col">类别</th><th scope="col">省级计数</th><th scope="col">省级份额</th><th scope="col">全国计数</th><th scope="col">全国份额</th></tr></thead><tbody>${rows}</tbody></table><p class="cv-census-readout" id="${readoutId}" data-census-readout data-active-key="" aria-live="polite">${readoutDefault}</p><p class="cv-note" data-census-total="${table.total}" data-national-total="${table.nationalTotal}">省级总体：${countText(table.total)}；全国同表总体：${countText(table.nationalTotal)}。</p></details>`;
}

export function chinaCitizensHtml(city, data, failed = false) {
  const model = chinaCensusModel(data, city?.province_id, failed);
  if (model.status === "failed") return `<p class="adv-empty" data-optional-error>citizens.json 请求失败；不重试、不把失败当成零。</p>`;
  if (model.status === "loading") return `<p class="cv-note" data-census-loading>加载省级普查背景…</p>`;
  if (model.status === "unavailable") return `<p class="adv-empty" data-census-unavailable>citizens.json 不可用；不把缺失当成零。</p>`;
  if (model.status === "missing") return `<p class="adv-empty" data-empty>该城市所在地区没有已核验的省级普查背景。</p>`;
  if (model.status === "invalid") return `<p class="adv-empty" data-invalid-record>省级或全国普查记录的类别、计数、份额或合计不一致；三组均不显示，不以全国值或 0 填补。</p>`;
  return `<div class="cv-province-context cv-census" data-citizen-province="${esc(model.provinceId)}" data-census-geography="province" data-city-observations="null" data-county-observations="null"><p class="cv-lead"><b>${esc(model.name)} · 2020 普查省级背景</b></p><p class="cv-note" data-census-scope>这不是 ${esc(city.name)} 城市或都市区观测。只读取当前城市的 province_id；citizens.json 的 cities={}、counties={}，不把省级值复制成城市或县级值。</p><p class="cv-note">Tab 逐类审查；Enter、空格或触控固定。精确计数与份额见表及读数。计数独立合计，份额=计数/同表总体。</p>${model.tables.map((table) => tableHtml(table, model.name)).join("")}<p class="cv-note" data-census-boundaries>行业/职业长表与通勤没有通过本次核验，继续为 null；不生成职业、通勤或城市排名。国内户口登记地不等于出生地或外国出生。</p></div>`;
}

export function mountChinaCitizens(host) {
  host?.querySelectorAll(".cv-census-group[data-table-status='ready']").forEach((group) => {
    const out = group.querySelector("[data-census-readout]"), buttons = [...group.querySelectorAll("[data-census-key]")];
    let pinned = null;
    const show = (key) => {
      const button = buttons.find((item) => item.dataset.censusKey === key);
      group.querySelectorAll(".cv-census-row").forEach((row) => row.classList.toggle("is-reviewing", row.querySelector("[data-census-key]")?.dataset.censusKey === key));
      out.dataset.activeKey = button ? key : "";
      out.classList.toggle("on", Boolean(button));
      if (!button) { out.textContent = readoutDefault; return; }
      const row = button.closest("tr"), label = button.querySelector("span").textContent;
      const count = Number(row.dataset.count), share = Number(row.dataset.share), nationalCount = Number(row.dataset.nationalCount), nationalShare = Number(row.dataset.nationalShare);
      const provinceName = host.querySelector(".cv-lead b")?.textContent?.split(" · ")[0] || "所在省";
      out.textContent = `${label}：${provinceName} ${countText(count)}，占 ${censusPercent(share)}；全国同表 ${countText(nationalCount)}，占 ${censusPercent(nationalShare)}。`;
    };
    const paintPinned = () => buttons.forEach((button) => {
      const selected = button.dataset.censusKey === pinned;
      button.setAttribute("aria-pressed", String(selected));
      button.closest("tr").classList.toggle("is-pinned", selected);
    });
    group.addEventListener("focusin", (event) => {
      const button = event.target.closest("[data-census-key]");
      if (button) show(button.dataset.censusKey);
    });
    group.addEventListener("focusout", () => show(pinned));
    group.addEventListener("pointerover", (event) => {
      const button = event.target.closest("[data-census-key]");
      if (button) show(button.dataset.censusKey);
    });
    group.addEventListener("pointerleave", () => show(pinned));
    group.addEventListener("click", (event) => {
      const button = event.target.closest("[data-census-key]");
      if (!button) return;
      const key = button.dataset.censusKey;
      pinned = pinned === key ? null : key;
      paintPinned(); show(key);
    });
  });
}

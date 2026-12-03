import { esc } from "../../format.js";
import { glyph } from "../../ui/icon.js";
import { currentCityHost, mountSectionNavigation } from "./navigation.js";
import { optionalDataState } from "./sections.js";
import { compact } from "./fmt.js";
import { resourceValue } from "./model.js";
import { mappedResourceSubtotals } from "./cityResources.js";
import { buildCityCompare, normalizeCityCompareSet } from "./cityCompare.js";

const num = (value, unit = "") => value == null || !Number.isFinite(value) ? "null / 未核验" : `${Number(value.toFixed(3)).toLocaleString("zh-CN")}${unit ? ` ${unit}` : ""}`;
const share = (value) => value == null ? "null" : `${(value * 100).toFixed(2)}%`;

function shareRows(row, groups, national) {
  if (!row) return `<p class="adv-empty" data-official-null>该省此表未完整通过双次 OCR 与合计核验，保持 null；不从其他来源填补。</p>`;
  return `<div class="cv-share-list">${groups.map((group) => {
    const value = row.shares?.[group.key], count = row.counts?.[group.key], nat = national?.shares?.[group.key];
    return `<div class="cv-share-row" data-citizen-key="${esc(group.key)}" data-count="${count ?? ""}"><span>${esc(group.label)}</span><i style="width:${value == null ? 0 : Math.max(0.5, value * 100)}%"></i><b>${share(value)}</b><small>${num(count, "人")}${nat != null ? ` · 全国 ${share(nat)}` : ""}</small></div>`;
  }).join("")}</div><p class="cv-note">表内总体：${num(row.total, "人")}。分类计数与份额来自同一总体。</p>`;
}

function citizensHtml(city, data, failed = false) {
  if (failed) return `<p class="adv-empty" data-optional-error>citizens.json 请求失败；不重试、不把失败当成零。</p>`;
  if (!data?.provinces) return `<p class="adv-empty">citizens.json 不可用；不把缺失当成零。</p>`;
  const row = data.provinces[city.province_id];
  if (!row) return `<p class="adv-empty" data-empty>该城市所在地区没有已核验的省级普查背景。</p>`;
  const groups = data.groups;
  return `<div class="cv-province-context" data-citizen-province="${esc(city.province_id)}"><p class="cv-lead"><b>${esc(row.name)} · 2020 普查省级背景</b></p><p class="cv-note">这不是 ${esc(city.name)} 城市或都市区观测。citizens.json 的 cities={}；不把省级值复制成城市值。</p>
    <h4>年龄 · 全数表 1-5</h4>${shareRows(row.age, groups.age, data.national.age)}
    <h4>受教育程度 · 3 岁及以上 · 全数表 1-6</h4>${row.education ? `<p class="cv-callout" data-college-share="${row.education.college_plus_share}">大专及以上 ${num(row.education.college_plus, "人")} · ${share(row.education.college_plus_share)}（含专科，不是学士学位比例）</p>` : ""}${shareRows(row.education, groups.education, data.national.education)}
    <h4>户口登记地 · 全数表 7-1</h4>${shareRows(row.migration, groups.migration, data.national.migration)}
    <p class="cv-note">行业/职业长表与通勤没有通过本次核验，保持 null。国内户口登记地不等于出生地或外国出生。</p></div>`;
}

function districtsHtml(city, data, failed = false) {
  if (failed) return `<p class="adv-empty" data-optional-error>districts.json 请求失败；不重试、不把失败当成空城区。</p>`;
  if (!data?.cities) return `<p class="adv-empty">districts.json 不可用；不生成城区。</p>`;
  const row = data.cities[city.id];
  if (!row) return `<p class="adv-empty" data-empty>该 Natural Earth 点没有审核连接的 NBS 25-2 行政区城市行。无岗位数据，不生成城区。</p>`;
  const indicators = row.indicators;
  return `<div data-official-city="${esc(row.adcode)}"><p class="cv-lead"><b>${esc(row.name)} · 行政区指标（包括市辖县）</b></p><table class="cv-official-table"><tbody>
    <tr><th>地区生产总值 · 2024</th><td data-city-gdp="${indicators.gdp_million_cny ?? ""}">${num(indicators.gdp_million_cny, "百万 CNY")}</td></tr>
    <tr><th>普通、职业本专科在校生 · 2024</th><td>${num(indicators.higher_education_students, "人")}</td></tr>
    <tr><th>执业（助理）医师 · 2024</th><td>${num(indicators.doctors, "人")}</td></tr></tbody></table>
    <p class="cv-note">来源 NBS 25-2。该表无城市人口，因此不计算人均 GDP；行政区统计不改变 Natural Earth 点的 pop_max。</p>
    <p class="adv-empty" data-no-job-districts>districts=[]：没有雇主所在地行业岗位，不计算 LQ、专业化城区或城市徽章。这里不是“多元化城区”的结论。</p></div>`;
}

function economyHtml(city, state) {
  const official = city.official_city;
  return `<div class="cv-official-grid"><div><span>Natural Earth pop_max</span><b>${num(city.population, "人")}</b><small>年份/都市定义不一</small></div><div><span>NBS 省级年鉴 GDP · 2024</span><b data-nbs-province-gdp="${state?.nbs_yearbook_2024 ?? ""}">${num(state?.nbs_yearbook_2024, "百万 CNY")}</b><small>与 Wikipedia 2024(r) 分列</small></div><div><span>Wikipedia 省级 GDP · 2024(r)</span><b>${num(state?.gdp, "百万 CNY")}</b><small>不覆盖城市</small></div>${official ? `<div><span>${esc(official.name)}行政区 GDP · 2024</span><b>${num(official.gdp_million_cny, "百万 CNY")}</b><small>包括市辖县；不与 pop_max 相除</small></div>` : ""}</div><p class="cv-note">没有同口径城市人口序列、增长或行业 GDP。所有相应字段保持 null。</p>`;
}

function workforceHtml(state) {
  const employment = state?.employment_2024;
  if (!employment) return `<p class="adv-empty">省级就业数据未覆盖。</p>`;
  const groups = [{ key: "employment_primary", label: "第一产业" }, { key: "employment_secondary", label: "第二产业" }, { key: "employment_tertiary", label: "第三产业" }];
  return `<p class="cv-lead">${esc(state.name)} · 2024 年底就业人员构成</p>${shareRows({ total: employment.counts.employment_total, counts: employment.counts, shares: employment.shares }, groups, null)}<p class="cv-note">NBS 4-3 源单位为万人；此处换算为人。是省级背景，不是该城市岗位、雇主地点或通勤数据。</p>`;
}

function compareHtml(city, peers, set) {
  const model = buildCityCompare({ city, peers, set });
  const rows = model.rows.map((row) => {
    const identity = row.current
      ? `<b class="cv-cmp-n">${esc(row.name)}</b><small>当前城市 · ${esc(row.nameEn)}</small>`
      : `<button type="button" class="cv-cmp-n" data-peer="${esc(row.id)}" title="在 City View 打开 ${esc(row.full)}" aria-label="在 City View 打开 ${esc(row.full)}">${esc(row.name)}</button><small>NE peer · ${esc(row.nameEn)}</small>`;
    const values = model.columns.map((column) => {
      const value = row.values[column.key], missing = value == null;
      const ratio = missing ? 0 : Math.min(1, Math.abs(value) / model.maxima[column.key]);
      return `<span role="cell" data-compare-field="${esc(column.key)}" data-value="${value ?? ""}" data-null="${missing}"><em>${missing ? "null / 不可用" : esc(value.toLocaleString("zh-CN"))}</em><span class="cv-bar${missing ? " is-null" : ""}" data-compare-bar data-null="${missing}" aria-hidden="true"><i style="width:${ratio * 100}%;background:${row.current ? "#ecd08e" : "#8fa6bd"}"></i></span></span>`;
    }).join("");
    return `<div class="cv-cmp-r cv-cmp-cn-r${row.current ? " me" : ""}" role="row"${row.current ? ` data-current-city="${esc(row.id)}" aria-current="true"` : ""}><span role="cell">${identity}</span>${values}</div>`;
  }).join("");
  return `<div class="cv-cmp cv-cmp-cn" role="table" aria-label="${esc(city.name)}与既有 NE 人口 peers" aria-describedby="cv-compare-method"><div class="cv-cmp-r cv-cmp-cn-r cv-cmp-h" role="row"><span role="columnheader">城市 / NE peer</span>${model.columns.map((column) => `<span role="columnheader" data-compare-column="${esc(column.key)}"><b>${esc(column.label)}</b><small>${column.year ? `${column.year} · ` : ""}${esc(column.unit || "排名")}</small></span>`).join("")}</div>${rows}</div>`;
}

function compareMethod(set) {
  return set === "official"
    ? "official：三列只来自各城市已审核 official_city（NBS 2025 年鉴表 25-2，2024 行政区，包括市辖县）。没有 official_city 或字段即为 null / 不可用，不是 0；绝不与 NE pop_max/pop_min 组成人均值。"
    : "size：三列只来自同一 Natural Earth 点记录的 pop_max、pop_min 与人口 rank；年份和聚居地定义不一。peers 仅按既有 NE 人口关系保留原顺序，不表示行政区指标相近。";
}

function landcoverHtml(city, data, failed = false) {
  if (failed) return `<p class="adv-empty" data-optional-error>land_cover.json 请求失败；不重试、不把失败当成土地覆盖 null。</p>`;
  if (!data?.cells) return `<p class="adv-empty">land_cover.json 不可用；土地覆盖保持 null，不是 0。</p>`;
  const cell = data.cells[String(city.cell)];
  if (!cell) return `<p class="adv-empty" data-city-landcover-null data-empty>该城市锚点网格不在北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南有效 WorldCover 抽样覆盖内，土地覆盖为 null；不是 0。</p>`;
  const rows = data.crosswalk.map((row) => {
    const code = String(row.source_class), share = cell.class_shares[code], count = cell.class_counts[code];
    return `<tr data-city-cover-class="${code}" data-share="${share}"><td>${esc(row.name)}</td><td>${count.toLocaleString("zh-CN")}</td><td>${(share * 100).toFixed(4)}%</td></tr>`;
  }).join("");
  return `<div data-city-landcover="${esc(city.id)}" data-cell="${city.cell}" data-valid-samples="${cell.valid_samples}"><p class="cv-lead">ESA WorldCover 2021 · 城市点所在25 km网格 #${city.cell}</p><p class="cv-note">北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南分批覆盖；10 m源栅格按250 m中心抽样。有效样本 ${cell.valid_samples.toLocaleString("zh-CN")}；类别0=no-data且不进分母。这是网格近似，不是行政市/都市区土地面积。</p><table class="cv-official-table"><thead><tr><th>已发布类别</th><th>有效样本</th><th>份额</th></tr></thead><tbody>${rows}</tbody></table><p class="cv-note">没有森林亚类或独立牧场；pasture=null。永久水体80不改写ETOPO水深或Natural Earth湖泊。${esc(data.attribution)} · CC BY 4.0。</p></div>`;
}

function resourcesHtml(m) {
  const cells = m.footprint.map((cell) => `#${cell}`).join("、");
  const scope = `<p class="cv-note" data-resource-scope>仅列 resources.json 中 cell 与该城市有效 footprint（至少含锚点 ${cells}）精确相交的记录。同一25 km网格空间相交，不代表城市行政归属、运营状态或城市总容量。</p>`;
  if (!m.resourcesAvailable) return `${scope}<p class="adv-empty" data-resource-unavailable>resources.json 请求失败或数据不可用；不能据此判断这些网格是否有资源。</p>`;
  if (!m.sites.length) return `${scope}<p class="adv-empty" data-empty>这些有效网格没有精确 cell 相交记录；这不代表当地没有资源，也不是零资源或零容量。</p>`;
  const subtotals = mappedResourceSubtotals(m.sites);
  const subtotalHtml = subtotals.length ? `<div class="cv-card" data-resource-subtotals><p class="cv-lead">WRI 映射子集小计（仅同 type、同 MW 单位）</p>${subtotals.map((row) => `<p class="cv-note" data-resource-subtotal="${esc(row.type)}" data-value="${row.value}" data-unit="MW">${esc(row.name)}：${row.value.toLocaleString("zh-CN")} MW · ${row.count} 条已映射记录</p>`).join("")}<p class="cv-note">不是城市总容量或发电量；value=null 不进入小计。</p></div>` : "";
  const list = m.sites.map((site, index) => {
    const item = site.item, type = site.type;
    const value = resourceValue(item, type, compact) || "null / 未核验 · 不合计";
    return `<button type="button" class="cv-site" data-site="${index}" data-resource-id="${esc(site.id)}" data-resource-index="${site.index}" data-resource-cell="${site.cell}" data-resource-type="${esc(site.type?.id || item.type)}" data-resource-value="${item.value ?? ""}" aria-label="在地图定位并高亮 ${esc(item.name)}">
      <span class="cv-med" style="--bg:${esc(type?.color || "#3a4a5e")}">${glyph(type, 16)}</span>
      <span class="cv-site-t"><b>${esc(item.name)}</b><small>${esc(type?.name || item.type)} · ${esc(item.source)} · province ${esc(site.province)} · cell #${site.cell}</small><small>id: ${esc(item.id)} · type: ${esc(item.type)}</small>
        ${item.detail ? `<small class="cv-site-d">${esc(item.detail)}</small>` : ""}</span>
      <span class="cv-site-v">${esc(value)}<i aria-hidden="true">›</i></span>
    </button>`;
  }).join("");
  const mrds = m.sites.some((site) => site.item.source === "usgs_mrds") ? `<p class="cv-note" data-mrds-note>MRDS value=null 不合计；矿床/地点记录不是运营矿山，也不表示矿山产量。</p>` : "";
  return `${scope}<p class="cv-lead" data-resource-count="${m.sites.length}">${m.sites.length} 条同网格映射记录。点击、Enter 或触控条目可定位并高亮；从地图点击资源可回到对应条目。</p>${subtotalHtml}<div class="cv-sites">${list}</div>${mrds}<p class="cv-note">来源字段逐条保留；只描述当前映射子集，不推断最近点、行政成员关系或实时状态。</p>`;
}

export function renderChinaCity(el, m, h, generation) {
  const city = m.city, state = m.state;
  const tabs = [["citizens", "居民"], ["districts", "城区"], ["landcover", "土地覆盖"], ["economy", "经济"], ["workforce", "就业"], ["resources", "资源"], ["compare", "比较"]];
  const sections = [
    `<section class="cv-sec" data-sec="citizens"><h3>居民 · 所在省普查背景</h3><div data-citizens data-optional-state="loading"><p class="cv-note">加载省级普查背景…</p></div></section>`,
    `<section class="cv-sec" data-sec="districts"><h3>城区 · 行政区指标与数据边界</h3><div data-districts data-optional-state="loading"><p class="cv-note">加载行政区指标…</p></div></section>`,
    `<section class="cv-sec" data-sec="landcover"><h3>土地覆盖 · 城市锚点网格</h3><div data-landcover data-optional-state="loading"><p class="cv-note">加载沪苏浙皖闽粤桂琼豫鄂湘赣鲁渝蜀黔滇 ESA WorldCover 抽样…</p></div></section>`,
    `<section class="cv-sec" data-sec="economy"><h3>经济 · 严格分列</h3>${economyHtml(city, state)}</section>`,
    `<section class="cv-sec" data-sec="workforce"><h3>就业 · 省级同年构成</h3>${workforceHtml(state)}</section>`,
    `<section class="cv-sec cv-resources" data-sec="resources"><h3>资源 · 同一25 km网格</h3><div data-resources data-optional-state="${m.resourcesAvailable ? "ready" : "unavailable"}">${resourcesHtml(m)}</div></section>`,
    `<section class="cv-sec" data-sec="compare"><h3>比较 · 两组真实口径</h3><p class="cv-lead">当前城市与既有 NE 人口 peers；只切换指标，不重选或重排城市。</p><div class="cv-seg" role="group" aria-label="比较指标口径"><button type="button" data-compare-set="size" aria-pressed="${m.compareSet !== "official"}">NE 人口规模</button><button type="button" data-compare-set="official" aria-pressed="${m.compareSet === "official"}">NBS 2024 行政区</button></div><div data-compare data-compare-set="${m.compareSet === "official" ? "official" : "size"}"></div><p class="cv-note" id="cv-compare-method" data-compare-method></p></section>`,
  ];
  el.innerHTML = `<div class="sheet-grip cv-grip" aria-hidden="true"></div><header class="cv-head"><button class="icon-btn cv-close" data-close aria-label="关闭 City View">✕</button><div class="cv-kind">City View · NE 点位 + 明确行政区/省级背景</div><h2 class="cv-name" tabindex="-1">${city.capital ? "★ " : ""}${esc(city.name)}</h2><p>${esc(city.full)}</p><div class="chips">${m.states.map((s) => `<button class="chip" data-state="${s.index}">${esc(s.name)}</button>`).join("")}</div></header><nav class="cv-tabs">${tabs.map(([id, label]) => `<button data-tab="${id}">${label}</button>`).join("")}</nav>${sections.join("")}<div class="cv-foot">来源：Natural Earth；NBS 2025 年鉴与 2020 人口普查核验表；WRI v1.3.0 / USGS MRDS 映射记录。 <a href="#" data-pedia>来源与方法 ›</a></div>`;
  el.scrollTop = 0;
  el.querySelector("[data-close]").onclick = () => h.onClose();
  el.querySelectorAll("[data-state]").forEach((button) => (button.onclick = () => h.onState(+button.dataset.state)));
  el.querySelector("[data-pedia]").onclick = (event) => { event.preventDefault(); h.onPedia(); };
  const compareHost = el.querySelector("[data-compare]");
  const paintCompare = (value) => {
    const set = normalizeCityCompareSet(value);
    compareHost.dataset.compareSet = set;
    compareHost.innerHTML = compareHtml(city, m.peers, set);
    el.querySelector("[data-compare-method]").textContent = compareMethod(set);
    el.querySelectorAll("button[data-compare-set]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.compareSet === set)));
  };
  el._cvCompareSet = paintCompare;
  paintCompare(m.compareSet);
  el.querySelectorAll("button[data-compare-set]").forEach((button) => {
    button.onclick = () => {
      paintCompare(button.dataset.compareSet);
      h.onCompareSet?.(button.dataset.compareSet);
    };
  });
  compareHost.addEventListener("click", (event) => {
    const button = event.target.closest("[data-peer]");
    if (button) h.onPeer(button.dataset.peer);
  });
  el.querySelectorAll("[data-site]").forEach((button) => {
    const site = m.sites[+button.dataset.site];
    button.onclick = () => h.onSite(site);
    button.onmouseenter = button.onfocus = () => h.onSiteHover(site);
    button.onmouseleave = button.onblur = () => h.onSiteHover(null);
  });
  mountSectionNavigation(el, {
    label: "City View 章节",
    onActive: (section) => h.onSection?.(section),
    onNavigate: (section) => h.onSectionNavigate?.(section),
  });
  const citizenHost = el.querySelector("[data-citizens]");
  const districtHost = el.querySelector("[data-districts]");
  const landcoverHost = el.querySelector("[data-landcover]");
  const load = (host, name, paint) => {
    Promise.resolve().then(() => h.loadData?.(name)).then((data) => {
      if (!currentCityHost(el, generation, host)) return;
      host.dataset.optionalState = optionalDataState(data);
      paint(data, false);
    }, () => {
      if (!currentCityHost(el, generation, host)) return;
      host.dataset.optionalState = optionalDataState(null, true);
      paint(null, true);
    });
  };
  load(citizenHost, "citizens", (data, failed) => { citizenHost.innerHTML = citizensHtml(city, data, failed); });
  load(landcoverHost, "land_cover", (data, failed) => { landcoverHost.innerHTML = landcoverHtml(city, data, failed); });
  load(districtHost, "districts", (data, failed) => {
    districtHost.innerHTML = districtsHtml(city, data, failed);
    h.onDistricts?.([]);
  });
}

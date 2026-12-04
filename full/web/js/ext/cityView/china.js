import { esc } from "../../format.js";
import { glyph } from "../../ui/icon.js";
import { currentCityHost, mountSectionNavigation } from "./navigation.js";
import { optionalDataState } from "./sections.js";
import { compact } from "./fmt.js";
import { resourceValue } from "./model.js";
import { mappedResourceSubtotals } from "./cityResources.js";
import { buildCityCompare, normalizeCityCompareSet } from "./cityCompare.js";
import { chinaDistrictsHtml } from "./districts.js";
import { chinaCitizensHtml, mountChinaCitizens } from "./citizenCensus.js";

const resourceDetailText = (value) => String(value)
  .replace(/\bnull\b/gi, "暂无数据")
  .replace(/(容量数据年|投运年|业主|位置来源)\s*暂无数据/g, "$1暂缺")
  .replace(/为\s*暂无数据/g, "暂缺");
const resourceSourceName = (source) => source === "wri_power" ? "WRI" : source === "usgs_mrds" ? "USGS MRDS" : "来源记录";
const num = (value, unit = "") => value == null || !Number.isFinite(value) ? "暂无数据" : `${Number(value.toFixed(3)).toLocaleString("zh-CN")}${unit ? ` ${unit}` : ""}`;
const share = (value) => value == null ? "暂无数据" : `${(value * 100).toFixed(2)}%`;

function shareRows(row, groups, national) {
  if (!row) return `<p class="adv-empty" data-official-null>该省此项数据暂未通过完整核验，显示为暂无数据。</p>`;
  return `<div class="cv-share-list">${groups.map((group) => {
    const value = row.shares?.[group.key], count = row.counts?.[group.key], nat = national?.shares?.[group.key];
    return `<div class="cv-share-row" data-citizen-key="${esc(group.key)}" data-count="${count ?? ""}"><span>${esc(group.label)}</span><i style="width:${value == null ? 0 : Math.max(0.5, value * 100)}%"></i><b>${share(value)}</b><small>${num(count, "人")}${nat != null ? ` · 全国 ${share(nat)}` : ""}</small></div>`;
  }).join("")}</div><p class="cv-note">表内总体：${num(row.total, "人")}。分类计数与份额来自同一总体。</p>`;
}

function districtsHtml(city, data, failed = false) {
  return chinaDistrictsHtml(city, data, failed);
}

function economyHtml(city, state) {
  const official = city.official_city;
  return `<div class="cv-official-grid"><div><span>Natural Earth 估计人口</span><b>${num(city.population, "人")}</b><small>年份与都市定义不一</small></div><div><span>NBS 省级年鉴 GDP · 2024</span><b data-nbs-province-gdp="${state?.nbs_yearbook_2024 ?? ""}">${num(state?.nbs_yearbook_2024, "百万 CNY")}</b><small>与 Wikipedia 2024(r) 分列</small></div><div><span>Wikipedia 省级 GDP · 2024(r)</span><b>${num(state?.gdp, "百万 CNY")}</b><small>省级口径</small></div>${official ? `<div><span>${esc(official.name)}行政区 GDP · 2024</span><b>${num(official.gdp_million_cny, "百万 CNY")}</b><small>包括市辖县；不与估计人口相除</small></div>` : ""}</div><p class="cv-note">暂无同口径城市人口序列、增长或行业 GDP 时，相应项目显示“暂无数据”。</p>`;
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
      : `<button type="button" class="cv-cmp-n" data-peer="${esc(row.id)}" title="在 City View 打开 ${esc(row.full)}" aria-label="在 City View 打开 ${esc(row.full)}">${esc(row.name)}</button><small>对照城市 · ${esc(row.nameEn)}</small>`;
    const values = model.columns.map((column) => {
      const value = row.values[column.key], missing = value == null;
      const ratio = missing ? 0 : Math.min(1, Math.abs(value) / model.maxima[column.key]);
      return `<span role="cell" data-compare-field="${esc(column.key)}" data-value="${value ?? ""}" data-null="${missing}"><em>${missing ? "暂无数据" : esc(value.toLocaleString("zh-CN"))}</em><span class="cv-bar${missing ? " is-null" : ""}" data-compare-bar data-null="${missing}" aria-hidden="true"><i style="width:${ratio * 100}%;background:${row.current ? "#ecd08e" : "#8fa6bd"}"></i></span></span>`;
    }).join("");
    return `<div class="cv-cmp-r cv-cmp-cn-r${row.current ? " me" : ""}" role="row"${row.current ? ` data-current-city="${esc(row.id)}" aria-current="true"` : ""}><span role="cell">${identity}</span>${values}</div>`;
  }).join("");
  return `<div class="cv-cmp cv-cmp-cn" role="table" aria-label="${esc(city.name)}城市人口对照" aria-describedby="cv-compare-method"><div class="cv-cmp-r cv-cmp-cn-r cv-cmp-h" role="row"><span role="columnheader">城市 / 对照城市</span>${model.columns.map((column) => `<span role="columnheader" data-compare-column="${esc(column.key)}"><b>${esc(column.label)}</b><small>${column.year ? `${column.year} · ` : ""}${esc(column.unit || "排名")}</small></span>`).join("")}</div>${rows}</div>`;
}

function compareMethod(set) {
  return set === "official"
    ? "官方指标：三列来自 NBS 2025 年鉴表 25-2 的 2024 行政区数据，包括市辖县。暂缺项目显示“暂无数据”，不与估计人口组成人均值。"
    : "人口规模：三列来自同一 Natural Earth 城市点记录。年份和聚居地定义不一，城市顺序仅用于对照，不表示行政区指标相近。";
}

function landcoverHtml(city, data, failed = false) {
  if (failed) return `<p class="adv-empty" data-optional-error>土地覆盖数据加载失败，请稍后重试。</p>`;
  if (!data?.cells) return `<p class="adv-empty">土地覆盖数据暂不可用。</p>`;
  const cell = data.cells[String(city.cell)];
  if (!cell) return `<p class="adv-empty" data-city-landcover-null data-empty>该城市所在网格暂无土地覆盖抽样数据。</p>`;
  const rows = data.crosswalk.map((row) => {
    const code = String(row.source_class), share = cell.class_shares[code], count = cell.class_counts[code];
    return `<tr data-city-cover-class="${code}" data-share="${share}"><td>${esc(row.name)}</td><td>${count.toLocaleString("zh-CN")}</td><td>${(share * 100).toFixed(4)}%</td></tr>`;
  }).join("");
  return `<div data-city-landcover="${esc(city.id)}" data-cell="${city.cell}" data-valid-samples="${cell.valid_samples}"><p class="cv-lead">ESA WorldCover 2021 · 城市所在 25 km 网格</p><p class="cv-note">当前已覆盖部分省级地区；10 m 源栅格按 250 m 中心抽样。有效样本 ${cell.valid_samples.toLocaleString("zh-CN")}；无数据类别不计入份额。这里展示网格近似值，而非行政市土地面积。</p><table class="cv-official-table"><thead><tr><th>土地类别</th><th>有效样本</th><th>份额</th></tr></thead><tbody>${rows}</tbody></table><p class="cv-note">牧场数据暂缺。永久水体保留源类别。${esc(data.attribution)} · CC BY 4.0。</p></div>`;
}

function resourcesHtml(m) {
  const cells = m.footprint.map((cell) => `#${cell}`).join("、");
  const scope = `<p class="cv-note" data-resource-scope>这里列出与城市所在网格（${cells}）相交的资源记录。同一网格相交不代表城市行政归属或运营状态。</p>`;
  if (!m.resourcesAvailable) return `${scope}<p class="adv-empty" data-resource-unavailable>资源数据暂不可用，无法据此判断当地资源情况。</p>`;
  if (!m.sites.length) return `${scope}<p class="adv-empty" data-empty>这些网格暂无相交的资源记录。</p>`;
  const subtotals = mappedResourceSubtotals(m.sites);
  const subtotalHtml = subtotals.length ? `<div class="cv-card" data-resource-subtotals><p class="cv-lead">WRI 资源小计（同类型、同单位）</p>${subtotals.map((row) => `<p class="cv-note" data-resource-subtotal="${esc(row.type)}" data-value="${row.value}" data-unit="MW">${esc(row.name)}：${row.value.toLocaleString("zh-CN")} MW · ${row.count} 条记录</p>`).join("")}<p class="cv-note">小计仅用于浏览当前资源记录，暂缺数值不参与合计。</p></div>` : "";
  const list = m.sites.map((site, index) => {
    const item = site.item, type = site.type;
    const value = resourceValue(item, type, compact) || "暂无数据";
    return `<button type="button" class="cv-site" data-site="${index}" data-resource-id="${esc(site.id)}" data-resource-index="${site.index}" data-resource-cell="${site.cell}" data-resource-type="${esc(site.type?.id || item.type)}" data-resource-value="${item.value ?? ""}" aria-label="在地图定位并高亮 ${esc(item.name)}">
      <span class="cv-med" style="--bg:${esc(type?.color || "#3a4a5e")}">${glyph(type, 16)}</span>
      <span class="cv-site-t"><b>${esc(item.name)}</b><small>${esc(type?.name || "资源记录")} · ${esc(resourceSourceName(item.source))} · 所属省份 ${esc(site.province)} · 地图网格 #${site.cell}</small>
        ${item.detail ? `<small class="cv-site-d">${esc(resourceDetailText(item.detail))}</small>` : ""}</span>
      <span class="cv-site-v">${esc(value)}<i aria-hidden="true">›</i></span>
    </button>`;
  }).join("");
  const mrds = m.sites.some((site) => site.item.source === "usgs_mrds") ? `<p class="cv-note" data-mrds-note>MRDS 展示矿床与地点记录，不提供可合计的矿山产量。</p>` : "";
  return `${scope}<p class="cv-lead" data-resource-count="${m.sites.length}">${m.sites.length} 条同网格资源记录。点击、Enter 或触控条目可定位并高亮。</p>${subtotalHtml}<div class="cv-sites">${list}</div>${mrds}<p class="cv-note">来源信息逐条保留，便于继续查阅。</p>`;
}

export function renderChinaCity(el, m, h, generation) {
  const city = m.city, state = m.state;
  const tabs = [["citizens", "居民"], ["districts", "城区"], ["landcover", "土地覆盖"], ["economy", "经济"], ["workforce", "就业"], ["resources", "资源"], ["compare", "比较"]];
  const sections = [
    `<section class="cv-sec" data-sec="citizens"><h3>居民 · 所在省普查背景</h3><div data-citizens data-optional-state="loading"><p class="cv-note">加载省级普查背景…</p></div></section>`,
    `<section class="cv-sec" data-sec="districts"><h3>城区 · 行政区指标说明</h3><div data-districts data-optional-state="loading"><p class="cv-note">加载行政区指标…</p></div></section>`,
    `<section class="cv-sec" data-sec="landcover"><h3>土地覆盖 · 城市锚点网格</h3><div data-landcover data-optional-state="loading"><p class="cv-note">加载沪苏浙皖闽粤桂琼豫鄂湘赣鲁渝蜀黔滇 ESA WorldCover 抽样…</p></div></section>`,
    `<section class="cv-sec" data-sec="economy"><h3>经济 · 严格分列</h3>${economyHtml(city, state)}</section>`,
    `<section class="cv-sec" data-sec="workforce"><h3>就业 · 省级同年构成</h3>${workforceHtml(state)}</section>`,
    `<section class="cv-sec cv-resources" data-sec="resources"><h3>资源 · 同一25 km网格</h3><div data-resources data-optional-state="${m.resourcesAvailable ? "ready" : "unavailable"}">${resourcesHtml(m)}</div></section>`,
    `<section class="cv-sec" data-sec="compare"><h3>比较 · 两组指标</h3><p class="cv-lead">切换指标，对照当前城市与其他城市。</p><div class="cv-seg" role="group" aria-label="比较指标口径"><button type="button" data-compare-set="size" aria-pressed="${m.compareSet !== "official"}">人口规模</button><button type="button" data-compare-set="official" aria-pressed="${m.compareSet === "official"}">NBS 2024 行政区</button></div><div data-compare data-compare-set="${m.compareSet === "official" ? "official" : "size"}"></div><p class="cv-note" id="cv-compare-method" data-compare-method></p></section>`,
  ];
  el.innerHTML = `<div class="sheet-grip cv-grip" aria-hidden="true"></div><header class="cv-head"><button class="icon-btn cv-close" data-close aria-label="关闭 City View">✕</button><div class="cv-kind">City View · 城市与区域背景</div><h2 class="cv-name" tabindex="-1">${city.capital ? "★ " : ""}${esc(city.name)}</h2><p>${esc(city.full)}</p><div class="chips">${m.states.map((s) => `<button class="chip" data-state="${s.index}">${esc(s.name)}</button>`).join("")}</div></header><nav class="cv-tabs">${tabs.map(([id, label]) => `<button data-tab="${id}">${label}</button>`).join("")}</nav>${sections.join("")}<div class="cv-foot">来源：Natural Earth；NBS 2025 年鉴与 2020 人口普查核验表；WRI v1.3.0 / USGS MRDS 资源记录。 <a href="#" data-pedia>来源与方法 ›</a></div>`;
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
  load(citizenHost, "citizens", (data, failed) => {
    citizenHost.innerHTML = chinaCitizensHtml(city, data, failed);
    mountChinaCitizens(citizenHost);
  });
  load(landcoverHost, "land_cover", (data, failed) => { landcoverHost.innerHTML = landcoverHtml(city, data, failed); });
  load(districtHost, "districts", (data, failed) => {
    districtHost.innerHTML = districtsHtml(city, data, failed);
    h.onDistricts?.([]);
  });
}

import { escapeHtml, gdp, number, population } from "./format.js";
import { LENSES, legendModel } from "./lenses.js";
import { AtlasMap } from "./map.js";

const $ = selector => document.querySelector(selector);
const elements = {
  canvas: $("#atlas"), loading: $("#loading"), error: $("#load-error"), details: $("#details-content"),
  closeDetails: $("#close-details"), legend: $("#legend"), tooltip: $("#tooltip"), search: $("#search"),
  results: $("#search-results"), dialog: $("#sources-dialog"), sources: $("#source-list"), methods: $("#method-list"),
};

let map;
let data;
let currentLens = "gdp";
let selected = null;
let searchMatches = [];
let searchActive = -1;

async function fetchJson(name) {
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw new Error(`${name}.json：HTTP ${response.status}`);
  return response.json();
}

function sourceById(id) {
  return data.sources.sources.find(source => source.id === id);
}

function openSources() {
  elements.tooltip.hidden = true;
  if (!elements.dialog.open) elements.dialog.showModal();
}

function renderLegend() {
  const model = legendModel(currentLens, data.provinces.features, data.cities.items);
  elements.legend.innerHTML = `
    <p class="eyebrow">${escapeHtml(model.eyebrow)}</p>
    <h2>${escapeHtml(model.title)}</h2>
    <div class="legend-meta"><span>${escapeHtml(model.vintage)}</span><span>${escapeHtml(model.unit)}</span></div>
    <div class="legend-stops">${model.stops.map(stop => `<div class="legend-stop"><span class="legend-swatch" style="background:${stop.color}"></span><span>${escapeHtml(stop.label)}</span></div>`).join("")}</div>
    <p class="legend-caveat">${escapeHtml(model.caveat)}</p>
    <button class="legend-source" id="legend-source">来源与完整口径 →</button>`;
  $("#legend-source").addEventListener("click", openSources);
}

function metric(label, value, formatted, exact) {
  return `<section class="metric ${value == null ? "missing" : ""}">
    <div class="metric-label">${escapeHtml(label)}</div>
    <div class="metric-value">${escapeHtml(formatted)}</div>
    <div class="metric-exact">${escapeHtml(exact)}</div>
  </section>`;
}

function renderProvince(feature) {
  const economicNote = feature.mainland
    ? "GDP 为 2024 年修订值，人口为 2020 年普查值。两者年份不同，因此不计算人均 GDP。"
    : "本地图保留该区域几何，但这两个经济 MVP 数据集未覆盖此处。null 表示缺失或未覆盖，不是数值 0。";
  elements.details.innerHTML = `
    <span class="detail-badge">${feature.mainland ? "省级经济单元" : "地图覆盖 · 经济数据未覆盖"}</span>
    <h2>${escapeHtml(feature.nameZh)}</h2>
    <p class="english-name">${escapeHtml(feature.nameEn)} · ${feature.adcode}</p>
    ${metric("地区生产总值 · 2024(r)", feature.gdp2024, gdp(feature.gdp2024), feature.gdp2024 == null ? "null / 未覆盖，不等于 0" : `${number(feature.gdp2024)} 百万 CNY`)}
    ${metric("人口 · 2020 年普查", feature.population2020, population(feature.population2020), feature.population2020 == null ? "null / 未覆盖，不等于 0" : `${number(feature.population2020)} 人`)}
    <p class="detail-note">${economicNote}</p>
    <div class="detail-links"><a href="${sourceById("wikipedia-gdp").url}" target="_blank" rel="noreferrer">GDP 来源表 ↗</a><a href="${sourceById("wikipedia-population").url}" target="_blank" rel="noreferrer">人口来源表 ↗</a></div>`;
}

function renderCity(city) {
  const province = data.provinces.features.find(feature => feature.id === city.provinceId);
  elements.details.innerHTML = `
    <span class="detail-badge">Natural Earth 人口聚居地</span>
    <h2>${escapeHtml(city.nameZh)}</h2>
    <p class="english-name">${escapeHtml(city.nameEn)}${city.hasReviewedChineseName ? "" : " · 英文源名回退"}</p>
    ${metric("估计人口 · pop_max", city.populationEstimated, population(city.populationEstimated), city.populationEstimated == null ? "null / 源数据缺失" : `约 ${number(city.populationEstimated)} 人`)}
    <p class="detail-note">Natural Earth 估计人口，都市定义与年份不一；不是 2026 年官方城市人口，也不用于替代省级普查人口。</p>
    <dl class="detail-facts">
      <div><dt>源国家字段</dt><dd>${escapeHtml(city.adm0name)}</dd></div>
      <div><dt>源一级行政区</dt><dd>${escapeHtml(city.adm1name || "—")}</dd></div>
      <div><dt>几何所属区域</dt><dd>${province ? escapeHtml(province.nameZh) : "未关联"}</dd></div>
      <div><dt>经度 / 纬度</dt><dd>${city.coordinates.map(value => value.toFixed(4)).join(" / ")}</dd></div>
      <div><dt>Natural Earth ID</dt><dd>${city.neId}</dd></div>
      <div><dt>源 scalerank</dt><dd>${city.scalerank ?? "—"}</dd></div>
    </dl>
    <div class="detail-links"><a href="${sourceById("natural-earth-cities").url}" target="_blank" rel="noreferrer">Natural Earth 来源 ↗</a></div>`;
}

function select(hit) {
  if (!hit) return;
  selected = hit;
  document.body.classList.add("details-open");
  elements.closeDetails.hidden = false;
  if (hit.type === "province") renderProvince(hit.item); else renderCity(hit.item);
  map.setSelected(hit);
}

function clearSelection() {
  selected = null;
  document.body.classList.remove("details-open");
  elements.closeDetails.hidden = true;
  map.setSelected(null);
  elements.details.innerHTML = `
    <p class="eyebrow">图卷导览</p><h1>以数据阅读山河</h1>
    <p>点击省级区域查看经济与人口，或点击城市标记查看 Natural Earth 估计人口。</p>
    <div class="guide-row"><span>01</span><p>切换 GDP、人口与城市透镜，颜色只代表当前注明的年份与口径。</p></div>
    <div class="guide-row"><span>02</span><p>拖动平移、滚轮缩放；搜索支持中英文名称。</p></div>
    <div class="guide-row"><span>03</span><p>灰色表示缺失或未覆盖，绝不把缺失值当作零。</p></div>
    <button class="text-link" id="guide-sources">查看数据来源与方法 →</button>`;
  $("#guide-sources").addEventListener("click", openSources);
}

function setLens(lens) {
  currentLens = lens;
  document.querySelectorAll("[data-lens]").forEach(button => {
    const active = button.dataset.lens === lens;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  elements.tooltip.hidden = true;
  map.setLens(lens);
  renderLegend();
}

function showTooltip(hit, point) {
  if (!hit || !point || window.matchMedia("(pointer: coarse)").matches) {
    elements.tooltip.hidden = true;
    return;
  }
  let title;
  let value;
  let note;
  if (hit.type === "city") {
    title = `${hit.item.nameZh} · ${hit.item.nameEn}`;
    value = `估计人口 ${population(hit.item.populationEstimated)}`;
    note = "Natural Earth · 多年份混合";
  } else {
    title = `${hit.item.nameZh} · ${hit.item.nameEn}`;
    if (currentLens === "gdp") value = `2024(r) GDP：${gdp(hit.item.gdp2024)}`;
    else if (currentLens === "population") value = `2020 人口：${population(hit.item.population2020)}`;
    else if (currentLens === "cities") value = "点击查看省级经济与普查人口";
    else value = "省级几何 · 点击查看详情";
    note = hit.item.gdp2024 == null && currentLens === "gdp" ? "缺失 / 未覆盖，不是 0" : "点击查看完整口径";
  }
  elements.tooltip.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(value)}</span><small>${escapeHtml(note)}</small>`;
  const x = point.x > map.width - 255 ? point.x - 235 : point.x + 16;
  const y = point.y > map.height - 100 ? point.y - 80 : point.y + 16;
  elements.tooltip.style.left = `${Math.max(5, x)}px`;
  elements.tooltip.style.top = `${Math.max(5, y)}px`;
  elements.tooltip.hidden = false;
}

function normalized(value) {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function updateSearch() {
  const query = normalized(elements.search.value);
  searchActive = -1;
  if (!query) {
    elements.results.hidden = true;
    elements.search.setAttribute("aria-expanded", "false");
    return;
  }
  const provinces = data.provinces.features.filter(feature => feature.kind === "province").map(item => ({
    type: "province", item, title: item.nameZh, subtitle: `${item.nameEn} · ${item.adcode}`, typeLabel: "省级",
    names: [item.nameZh, item.nameEn, String(item.adcode)],
  }));
  const cities = data.cities.items.map(item => ({
    type: "city", item, title: item.nameZh, subtitle: `${item.nameEn} · ${item.adm1name || "China"}`, typeLabel: "城市",
    names: [item.nameZh, item.nameEn, item.source.name, item.source.namealt],
  }));
  searchMatches = [...provinces, ...cities].map(result => {
    const names = result.names.filter(Boolean).map(normalized);
    const score = names.some(name => name.startsWith(query)) ? 0 : names.some(name => name.includes(query)) ? 1 : 99;
    return { ...result, score };
  }).filter(result => result.score < 99).sort((a, b) => a.score - b.score || (a.type === "province" ? -1 : 1) - (b.type === "province" ? -1 : 1)).slice(0, 9);
  elements.results.innerHTML = searchMatches.length ? searchMatches.map((result, index) => `
    <button class="search-result" role="option" data-result="${index}" aria-selected="false">
      <span class="result-type">${result.typeLabel}</span><span><strong>${escapeHtml(result.title)}</strong><small>${escapeHtml(result.subtitle)}</small></span>
    </button>`).join("") : `<div class="search-empty">未找到匹配的省份或入选城市</div>`;
  elements.results.hidden = false;
  elements.search.setAttribute("aria-expanded", "true");
}

function chooseSearchResult(index) {
  const result = searchMatches[index];
  if (!result) return;
  elements.search.value = result.title;
  elements.results.hidden = true;
  elements.search.setAttribute("aria-expanded", "false");
  if (result.type === "province") map.focusProvince(result.item); else map.focusCity(result.item);
  select(result);
  elements.canvas.focus();
}

function renderSources() {
  elements.sources.innerHTML = data.sources.sources.map(source => `
    <article class="source-card">
      <h4>${escapeHtml(source.title)}</h4>
      <div class="source-meta">${escapeHtml(source.publisher)} · ${escapeHtml(source.vintage)}</div>
      <p>${escapeHtml(source.caveat)}</p>
      <div class="source-meta"><a href="${source.url}" target="_blank" rel="noreferrer">原始来源链接 ↗</a><br>缓存：${escapeHtml(source.rawFile)} · SHA-256 ${source.retrievalProvenance.sha256}</div>
    </article>`).join("");
  const labels = { projection: "投影", geometry: "几何与远海", hexes: "六边形", cities: "城市筛选", economy: "经济映射", inspiration: "灵感与边界" };
  elements.methods.innerHTML = Object.entries(data.sources.methodology).map(([key, value]) => `
    <div class="method-item"><strong>${labels[key] || key}</strong><p>${escapeHtml(value)}</p></div>`).join("");
}

function bindUi() {
  document.querySelectorAll("[data-lens]").forEach(button => button.addEventListener("click", () => setLens(button.dataset.lens)));
  $("#open-sources").addEventListener("click", openSources);
  $("#guide-sources").addEventListener("click", openSources);
  $("#close-sources").addEventListener("click", () => elements.dialog.close());
  elements.dialog.addEventListener("click", event => {
    if (event.target === elements.dialog) {
      const box = elements.dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) elements.dialog.close();
    }
  });
  elements.closeDetails.addEventListener("click", clearSelection);
  $("#zoom-in").addEventListener("click", () => map.zoomAt(1.35));
  $("#zoom-out").addEventListener("click", () => map.zoomAt(1 / 1.35));
  $("#reset-map").addEventListener("click", () => map.fit());
  elements.search.addEventListener("input", updateSearch);
  elements.search.addEventListener("focus", updateSearch);
  elements.search.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!searchMatches.length) return;
      searchActive = (searchActive + (event.key === "ArrowDown" ? 1 : -1) + searchMatches.length) % searchMatches.length;
      elements.results.querySelectorAll(".search-result").forEach((button, index) => {
        button.classList.toggle("active", index === searchActive);
        button.setAttribute("aria-selected", String(index === searchActive));
      });
    } else if (event.key === "Enter") {
      event.preventDefault();
      chooseSearchResult(searchActive >= 0 ? searchActive : 0);
    } else if (event.key === "Escape") {
      elements.results.hidden = true;
      elements.search.blur();
    }
  });
  elements.results.addEventListener("click", event => {
    const button = event.target.closest("[data-result]");
    if (button) chooseSearchResult(Number(button.dataset.result));
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".search-wrap")) {
      elements.results.hidden = true;
      elements.search.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", event => {
    if (elements.dialog.open || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (event.key === "/") { event.preventDefault(); elements.search.focus(); }
    else if (event.key === "+" || event.key === "=") map.zoomAt(1.35);
    else if (event.key === "-") map.zoomAt(1 / 1.35);
    else if (event.key === "0") map.fit();
    else if (event.key === "?") openSources();
    else if (event.key === "Escape" && selected) clearSelection();
  });
}

async function start() {
  try {
    const [provinces, cities, hexes, sources] = await Promise.all([
      fetchJson("provinces"), fetchJson("cities"), fetchJson("hexes"), fetchJson("sources"),
    ]);
    data = { provinces, cities, hexes, sources };
    map = new AtlasMap(elements.canvas, data, {
      onSelect: select,
      onHover: showTooltip,
    });
    renderLegend();
    renderSources();
    bindUi();
    $("#map-status").textContent = `34 个省级区域 · ${cities.items.length} 座入选城市 · ${number(hexes.items.length)} 个六边形中心 · ${hexes.nominalSizeKm} km 标称半径`;
    elements.loading.hidden = true;
    document.documentElement.dataset.ready = "true";
  } catch (error) {
    console.error(error);
    elements.loading.hidden = true;
    elements.error.hidden = false;
    elements.error.innerHTML = `<strong>图卷未能展开</strong><br>${escapeHtml(error.message)}<br><small>请通过本地 HTTP 服务打开本页，不要直接使用 file://。</small>`;
  }
}

start();

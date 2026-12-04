// Real China Phase 3 dashboards. These never reuse FAA/FAF/FEMA semantics.
import { esc } from "./core/util.js";
import {
  CHINA_SOCIO, EXPLORER_PAGE_SIZE, NUMERIC_OPERATORS, TEXT_OPERATORS, buildExplorerModel, defaultExplorerState,
  formatExplorerValue, getExplorerField, paginateExplorerRows, persistExplorerState, restoreExplorerState,
  selectExplorerRows, validateExplorerFilter,
} from "./explorerCore.js";
import { buildExplorerExport, downloadExplorerExport } from "./explorerExport.js";
import { createExplorerChart } from "./explorerChart.js";
import { cleanVisibleCopy } from "../../format.js";

const advisorCopyObservers = new WeakMap();
function maintainVisibleCopy(el) {
  if (advisorCopyObservers.has(el)) return;
  const observer = new MutationObserver(() => cleanVisibleCopy(el));
  observer.observe(el, { childList: true, subtree: true });
  advisorCopyObservers.set(el, observer);
}

const fmt = (v, unit = "") => v == null || !Number.isFinite(v) ? "暂无数据" : `${Number(v.toFixed(3)).toLocaleString("zh-CN")}${unit ? ` ${unit}` : ""}`;
const txt = (v) => esc(v ?? "暂无数据");
const bar = (label, value, max, text, id) => `<button type="button" class="china-bar" data-id="${esc(id ?? label)}"><span>${esc(label)}</span><i style="width:${value == null ? 0 : Math.max(1, value / Math.max(max, 1e-9) * 100)}%"></i><b>${esc(text)}</b></button>`;
const fly = (app, row) => {
  if (!Number.isFinite(row?.x) || !Number.isFinite(row?.y)) return;
  app.flyTo(row.x, row.y, Math.min(app.cam.maxScale, Math.max(app.cam.scale, (app.cam.fitScale || 1) * 3.2)), 650);
  app.setHighlight({ cells: new Set(row.cell == null ? [] : [row.cell]), label: row.name || row.id });
};

const valueAt = (row, path) => path.split(".").reduce((value, key) => value == null ? null : value[key], row);
const SOCIO = CHINA_SOCIO;
const socioValue = (row, key) => valueAt(row, SOCIO[key].path);
const socioText = (value, metric) => metric.pct ? (value == null ? "null" : `${(value * 100).toFixed(2)}%`) : fmt(value, metric.unit);

function socioDashboard(ctx, title, note, keys, showCities = false) {
  const { app, el } = ctx;
  const states = app.data.states.filter((row) => row.mainland);
  const state = { metric: keys[0], query: "" };
  el.innerHTML = `<h3>${esc(title)}</h3><p class="adv-callout">${esc(note)}</p><div class="adv-row" role="group" aria-label="官方指标">${keys.map((key) => `<button type="button" data-socio-metric="${key}" aria-pressed="${key === state.metric}">${esc(SOCIO[key].label)}</button>`).join("")}</div><label class="china-filter">搜索省份 <input type="search" data-socio-query></label><div class="adv-row"><button type="button" data-socio-lens>显示当前指标透镜</button></div><div data-socio-chart></div><div data-socio-table></div>${showCities ? `<h3>行政区城市指标 · NBS 25-2</h3><p class="adv-note">包括市辖县；不与 Natural Earth pop_max 计算人均值。</p><table><thead><tr><th>城市</th><th>GDP · 百万 CNY</th><th>在校生</th></tr></thead><tbody>${app.data.cities.filter((c) => c.official_city).map((c) => `<tr><td>${esc(c.official_city.name)}</td><td>${fmt(c.official_city.gdp_million_cny)}</td><td>${fmt(c.official_city.higher_education_students)}</td></tr>`).join("")}</tbody></table>` : ""}`;
  const render = () => {
    const metric = SOCIO[state.metric];
    const rows = states.filter((row) => !state.query || `${row.name} ${row.name_en} ${row.abbr}`.toLocaleLowerCase().includes(state.query.toLocaleLowerCase())).map((row) => ({ ...row, id: row.abbr, x: row.label?.x, y: row.label?.y, value: socioValue(row, state.metric) }));
    rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.name.localeCompare(b.name));
    const max = Math.max(...rows.map((row) => row.value).filter(Number.isFinite), 1e-9);
    el.querySelector("[data-socio-chart]").innerHTML = rows.slice(0, 12).map((row) => bar(row.name, row.value, max, socioText(row.value, metric), row.id)).join("");
    el.querySelector("[data-socio-table]").innerHTML = `<table><thead><tr><th>省份</th><th>${esc(metric.label)}</th></tr></thead><tbody>${rows.map((row) => `<tr><td><button type="button" data-id="${row.abbr}">${esc(row.name)}</button></td><td data-socio-value="${row.value ?? ""}">${socioText(row.value, metric)}</td></tr>`).join("")}</tbody></table><p class="adv-note">来源：${state.metric.startsWith("wikipedia") || state.metric === "population_2020" ? "指定历史缓存表" : state.metric === "age60" || state.metric === "college" || state.metric === "migration" ? "NBS 2020 人口普查年鉴" : "NBS《中国统计年鉴2025》"}。null 不参与数值排名，不转换为 0。</p>`;
    el.querySelectorAll("[data-socio-metric]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.socioMetric === state.metric)));
    installRowLinks(el, app, rows);
  };
  el.querySelectorAll("[data-socio-metric]").forEach((button) => button.onclick = () => { state.metric = button.dataset.socioMetric; render(); });
  el.querySelector("[data-socio-query]").oninput = (event) => { state.query = event.target.value; render(); };
  el.querySelector("[data-socio-lens]").onclick = () => { const lens = SOCIO[state.metric].lens; if (lens) ctx.setLens(lens); };
  render();
}

function installRowLinks(el, app, rows) {
  el.querySelectorAll("[data-id]").forEach((button) => {
    button.onclick = () => {
      const row = rows.find((r) => String(r.id ?? r.name) === button.dataset.id);
      if (row?.main && (row.level === "prefecture" || row.level === "county") && app.adminAreas) app.adminAreas.select(row);
      else if (row) fly(app, row);
    };
  });
}

function commerce(ctx) {
  const { app, el } = ctx;
  const infra = app.data.infrastructure;
  const freightRows = app.data.states.filter((row) => row.freight_2024?.volume_10k_tonnes != null).sort((a, b) => b.freight_2024.volume_10k_tonnes - a.freight_2024.volume_10k_tonnes);
  const freightMax = freightRows[0]?.freight_2024.volume_10k_tonnes || 1;
  const ports = infra?.ports || [];
  const portStats = infra?.port_statistics;
  if (!infra) { el.innerHTML = `<p class="adv-empty pad">infrastructure.json 不可用。</p>`; return; }
  const fields = {
    passengers: { label: "旅客吞吐量", unit: "人次（非登机人数）" },
    cargo_tonnes: { label: "货邮吞吐量", unit: "吨" },
    movements: { label: "起降量", unit: "架次" },
  };
  const state = { metric: "passengers", query: "", caacOnly: false };
  let portQuery = "";
  el.innerHTML = `<h3>省级货运 · NBS 2024</h3><p class="adv-note">货运总量单位为万吨，不是 OD 流、贸易额或运输路径；不分地区行未分配给省份。</p><div data-freight-chart>${freightRows.slice(0, 10).map((row) => `<div data-freight-value="${row.freight_2024.volume_10k_tonnes}">${bar(row.name, row.freight_2024.volume_10k_tonnes, freightMax, fmt(row.freight_2024.volume_10k_tonnes, "万吨"), row.abbr)}</div>`).join("")}</div><section data-ports><h3>沿海港口货物吞吐量 · NBS 16-25</h3><p class="adv-note">2024 年，源单位万吨。全国控制 ${fmt(portStats?.total_10k_tonnes, "万吨")}，不是 ${ports.length} 个列出港口求和；吞吐量不是贸易额。表内顺序不是排名，坐标未审核，全部为 null，不生成地图 glyph。</p><label class="china-filter">搜索沿海港口 <input type="search" data-port-query aria-label="搜索沿海港口"></label><div data-port-table></div></section><h3>机场与概化交通</h3><p class="adv-note">OurAirports ${infra.airports.length} 个点位；CAAC 审核连接 ${infra.caac.joined}/${infra.caac.source_rows}。货运 OD 保持不可用，不生成示意路径。</p>
    <div class="adv-row" role="group" aria-label="机场指标">${Object.entries(fields).map(([key, f]) => `<button type="button" data-metric="${key}" aria-pressed="${key === state.metric}">${f.label}</button>`).join("")}</div>
    <label class="china-filter">搜索机场/IATA/ICAO <input type="search" data-query aria-label="搜索机场"></label>
    <label class="china-filter"><input type="checkbox" data-caac> 仅显示已连接 CAAC 的机场</label>
    <div class="adv-row"><button type="button" data-toggle="roads">切换道路</button><button type="button" data-toggle="rail">切换铁路</button><button type="button" data-toggle="hubs">切换机场</button></div>
    <p class="adv-note">道路 ${infra.roads.length.toLocaleString()} 条相邻网格连接 · 铁路 ${infra.rail.length.toLocaleString()} 条；Natural Earth v5.1.2 概化线，不是导航或交通量。</p>
    <div data-chart></div><div data-table></div><p class="adv-note">CAAC 2024：旅客为人次，货邮为吨，起降为架次；不使用 enplanements、cargo_lbs 或 FAA 等级。</p>`;
  const renderPorts = () => {
    const query = portQuery.toLocaleLowerCase();
    const rows = ports.filter((port) => !query || port.name.toLocaleLowerCase().includes(query));
    el.querySelector("[data-port-table]").innerHTML = `<p class="adv-note">${rows.length} / ${ports.length} 个名称行；全国控制 ${fmt(portStats?.total_tonnes, "吨")}。</p><table><thead><tr><th>港口</th><th>2024 吞吐量</th><th>换算</th><th>位置</th></tr></thead><tbody>${rows.map((port) => `<tr data-port-row="${port.id}" data-port-tonnes="${port.tons}"><td>${esc(port.name)}</td><td>${fmt(port.tons_10k, "万吨")}</td><td>${fmt(port.tons, "吨")}</td><td>null / 未审核</td></tr>`).join("")}</tbody></table>`;
  };
  el.querySelector("[data-port-query]").oninput = (event) => { portQuery = event.target.value; renderPorts(); };
  renderPorts();
  const render = () => {
    const query = state.query.toLocaleLowerCase();
    const rows = infra.airports.filter((a) => (!state.caacOnly || a.caac_name) && (!query || `${a.name} ${a.iata || ""} ${a.icao || ""} ${a.caac_name || ""}`.toLocaleLowerCase().includes(query)));
    rows.sort((a, b) => (b[state.metric] ?? -Infinity) - (a[state.metric] ?? -Infinity) || a.id.localeCompare(b.id));
    const max = Math.max(...rows.map((a) => a[state.metric]).filter(Number.isFinite), 1);
    el.querySelector("[data-chart]").innerHTML = rows.slice(0, 10).map((a) => bar(a.caac_name || a.name, a[state.metric], max, fmt(a[state.metric], fields[state.metric].unit), a.id)).join("") || `<p class="adv-empty">无符合筛选的记录；null 不参与数值排序。</p>`;
    el.querySelector("[data-table]").innerHTML = `<table><thead><tr><th>机场</th><th>IATA/ICAO</th><th>${fields[state.metric].label}</th></tr></thead><tbody>${rows.slice(0, 100).map((a) => `<tr><td><button type="button" data-id="${esc(a.id)}">${esc(a.caac_name || a.name)}</button></td><td>${esc(a.iata || "null")}/${esc(a.icao || "null")}</td><td>${fmt(a[state.metric], fields[state.metric].unit)}</td></tr>`).join("")}</tbody></table>`;
    el.querySelectorAll("[data-metric]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === state.metric)));
    installRowLinks(el, app, rows);
  };
  el.querySelectorAll("[data-metric]").forEach((b) => b.onclick = () => { state.metric = b.dataset.metric; render(); });
  el.querySelector("[data-query]").oninput = (e) => { state.query = e.target.value; render(); };
  el.querySelector("[data-caac]").onchange = (e) => { state.caacOnly = e.target.checked; render(); };
  el.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = () => { const current = app.ui.mapToggles().find((t) => t.id === b.dataset.toggle); app.ui.setMapToggle(b.dataset.toggle, !current?.on); });
  render();
}

function culture(ctx) {
  const { app, el } = ctx;
  const doc = app.data.disasters;
  const wonderDoc = app.data.wonders;
  const wonders = [...(wonderDoc?.wonders || [])].sort((a, b) => a.list_order - b.list_order);
  let wonderQuery = "";
  const libraryRows = app.data.states.filter((row) => row.culture_2024?.public_libraries != null).sort((a, b) => b.culture_2024.public_libraries - a.culture_2024.public_libraries);
  const libraryMax = libraryRows[0]?.culture_2024.public_libraries || 1;
  if (!doc) { el.innerHTML = `<p class="adv-empty pad">USGS 物理事件文件不可用。</p>`; return; }
  const state = { year: "all", min: 4.5, query: "" };
  const wonderIntro = wonderDoc ? `<section data-wonders data-wonder-count="${wonders.length}" data-wonder-unmapped="${wonderDoc.unmapped_institutions?.length || 0}"><h3>第二轮双一流建设高校 · 2022</h3><p class="adv-callout">${esc(wonderDoc.note)}</p><p class="adv-note">${wonders.length} 所经教育部 2026 普通高校名单精确匹配；${wonderDoc.unmapped_institutions?.length || 0} 所保留未映射：${esc((wonderDoc.unmapped_institutions || []).map((row) => row.designation_name).join("、"))}。名单顺序不是排名。</p><label class="china-filter">搜索高校 / 城市 / 学校标识码 <input type="search" data-wonder-query aria-label="搜索双一流建设高校"></label><div data-wonder-table></div></section>` : `<p class="adv-empty">wonders.json 不可用；不生成高校记录。</p>`;
  el.innerHTML = `${wonderIntro}<h3>公共文化设施 · NBS 2024</h3><p class="adv-note">公共图书馆机构数（个），不是访问量、信仰或福祉指标。</p><div data-library-chart>${libraryRows.slice(0, 10).map((row) => `<div data-library-value="${row.culture_2024.public_libraries}">${bar(row.name, row.culture_2024.public_libraries, libraryMax, fmt(row.culture_2024.public_libraries, "个"), row.abbr)}</div>`).join("")}</div><h3>USGS 记录物理事件</h3><p class="adv-callout">${esc(doc.note)}</p>
    <div class="adv-row"><label>年份 <select data-year><option value="all">全部</option>${Object.keys(doc.summary.by_year).map((y) => `<option>${y}</option>`).join("")}</select></label><label>最小震级 <select data-min>${[4.5, 5, 5.5, 6, 6.5].map((v) => `<option value="${v}">M≥${v}</option>`).join("")}</select></label><button type="button" data-lens>显示网格事件透镜</button></div>
    <label class="china-filter">搜索地点/USGS ID <input type="search" data-query aria-label="搜索地震事件"></label><div data-chart></div><div data-table></div>`;
  const render = () => {
    const events = doc.events.filter((e) => (state.year === "all" || e.year === +state.year) && e.magnitude >= state.min && (!state.query || `${e.place || ""} ${e.id}`.toLocaleLowerCase().includes(state.query.toLocaleLowerCase())));
    const years = Object.fromEntries([2020, 2021, 2022, 2023, 2024].map((y) => [y, events.filter((e) => e.year === y).length]));
    const max = Math.max(...Object.values(years), 1);
    el.querySelector("[data-chart]").innerHTML = `<h4>符合筛选的事件数（不是损失）</h4>${Object.entries(years).map(([y, n]) => bar(y, n, max, `${n} 次`, y)).join("")}<p class="adv-note">当前 ${events.length} 条；最大震级 ${events.length ? Math.max(...events.map((e) => e.magnitude)) : "null"}。</p>`;
    const rows = [...events].sort((a, b) => b.magnitude - a.magnitude || b.time.localeCompare(a.time)).slice(0, 250);
    el.querySelector("[data-table]").innerHTML = `<table><thead><tr><th>时间/地点</th><th>震级</th><th>深度</th></tr></thead><tbody>${rows.map((e) => `<tr><td><button type="button" data-id="${esc(e.id)}">${esc(e.time.slice(0, 10))} · ${esc(e.place || e.id)}</button></td><td>${fmt(e.magnitude, e.magnitude_type || "")}</td><td>${fmt(e.depth_km, "km")}</td></tr>`).join("")}</tbody></table>`;
    installRowLinks(el, app, rows);
  };
  const renderWonders = () => {
    if (!wonderDoc) return;
    const query = wonderQuery.toLocaleLowerCase();
    const rows = wonders.filter((w) => !query || `${w.name} ${w.metrics?.city || ""} ${w.metrics?.institution_code || ""}`.toLocaleLowerCase().includes(query));
    el.querySelector("[data-wonder-table]").innerHTML = `<p class="adv-note">${rows.length} / ${wonders.length} 所；R&D、R1、在校生均为 null，不生成数值排名。</p><table><thead><tr><th>高校</th><th>所在地</th><th>建设学科</th></tr></thead><tbody>${rows.map((w) => `<tr data-wonder-row="${esc(w.id)}"><td><button type="button" data-wonder-id="${esc(w.id)}">${esc(w.name)}</button></td><td>${esc(w.metrics?.city)}</td><td>${w.metrics?.self_defined ? "自主确定并自行公布" : `${w.metrics?.disciplines?.length || 0} 项`}</td></tr>`).join("")}</tbody></table>`;
    el.querySelectorAll("[data-wonder-id]").forEach((button) => {
      button.onclick = () => fly(app, wonders.find((w) => w.id === button.dataset.wonderId));
    });
  };
  el.querySelector("[data-wonder-query]")?.addEventListener("input", (event) => { wonderQuery = event.target.value; renderWonders(); });
  renderWonders();
  el.querySelector("[data-year]").onchange = (e) => { state.year = e.target.value; render(); };
  el.querySelector("[data-min]").onchange = (e) => { state.min = +e.target.value; render(); };
  el.querySelector("[data-query]").oninput = (e) => { state.query = e.target.value; render(); };
  el.querySelector("[data-lens]").onclick = () => ctx.setLens("earthquakes");
  render();
}

function defence(ctx) {
  const { app, el } = ctx;
  const doc = app.data.military;
  const expenditure = doc?.national?.defence_expenditure;
  const veterans = doc?.national?.veterans;
  const census = doc?.national?.active_duty_census_2020;
  if (!expenditure || !veterans || !census) { el.innerHTML = `<p class="adv-empty pad">全国公开国防 aggregate 不可用；不生成点位或人员估值。</p>`; return; }
  el.innerHTML = `<h3>全国公开国防与退役军人背景</h3><p class="adv-callout">${esc(doc.note)}</p>
    <section data-defence-national><h4>2025 年全国一般公共预算支出决算</h4><p class="adv-note">财政部，单位：亿元；全国口径，不与中央本级表相加，不分配到省份。</p><table><thead><tr><th>项目</th><th>预算数</th><th>决算数</th><th>决算/预算</th></tr></thead><tbody><tr data-defence-final="${expenditure.final}"><td>国防支出</td><td>${fmt(expenditure.budget)}</td><td><b>${fmt(expenditure.final)}</b></td><td>${fmt(expenditure.budget_execution_pct, "%")}</td></tr></tbody></table><p class="adv-note">决算数为上年决算数的 ${fmt(expenditure.previous_final_pct, "%")}；2026-09-16 发布。</p></section>
    <section><h4>全国退役军人约数</h4><p data-veterans-approximate="${veterans.people}"><b>约 ${fmt(veterans.people)} 人</b></p><p class="adv-note">${esc(veterans.note)}</p></section>
    <section data-active-duty-national><h4>2020 人口普查·全国现役军人附录</h4><p data-active-duty-total="${census.total}">标准时点 ${esc(census.standard_time)}；总计 <b>${fmt(census.total)} 人</b>，男 ${fmt(census.male)}，女 ${fmt(census.female)}。</p><p class="adv-note">${esc(census.note)}</p><h4>受教育程度（全国，人）</h4><table><thead><tr><th>类别</th><th>人数</th><th>构成</th></tr></thead><tbody>${census.education_rows.slice(1).map((row) => `<tr data-education="${row.id}"><td>${esc(row.name)}</td><td>${fmt(row.count)}</td><td>${(row.count / census.total * 100).toFixed(2)}%</td></tr>`).join("")}</tbody></table><details><summary>查看 44 行 published 年龄构成</summary><table><thead><tr><th>年龄</th><th>合计</th><th>男</th><th>女</th></tr></thead><tbody>${census.age_rows.slice(1).map((row) => `<tr><td>${esc(row.name)}</td><td>${fmt(row.total)}</td><td>${fmt(row.male)}</td><td>${fmt(row.female)}</td></tr>`).join("")}</tbody></table></details></section>
    <p class="adv-callout" data-military-empty>installations=${doc.installations.length}、ranges=${doc.ranges.length} 只是未接入，不表示中国为零；没有省级/城市现役或退役人员、国防合同或县级退役军人推断。</p>`;
}

function land(ctx) {
  const { app, el } = ctx;
  const w = app.data.world;
  const doc = app.data.land_cover;
  const labels = ["平缓", "丘陵", "山地", "高山"];
  const counts = labels.map((_, k) => w.relief.filter((v) => v === k).length);
  const elevations = w.elev.filter((v, i) => v != null && w.owner[i] >= 0);
  if (!doc || doc.status !== "partial_phase_5w") { el.innerHTML = `<p class="adv-empty pad">land_cover.json 不可用；土地覆盖保持 null，不转为 0。</p>`; return; }
  if (!app.data.admin_areas) { el.innerHTML = `<p class="adv-empty pad">admin_areas.json 不可用；土地覆盖记录保持原值，不从城市点推断行政区代表格。</p>`; return; }
  const coverage = doc.coverage;
  const classRows = doc.crosswalk.map((row) => {
    const samples = coverage.class_samples[String(row.source_class)] || 0;
    const dominant = Object.values(doc.cells).filter((cell) => cell.dominant_class === row.source_class).length;
    return `<tr data-cover-class="${row.source_class}" data-samples="${samples}"><td>${esc(row.name)}</td><td>${samples.toLocaleString("zh-CN")}</td><td>${dominant}</td></tr>`;
  }).join("");
  const cityRows = [["ne-1159151595", "北京"], ["ne-1159151381", "天津"], ["ne-1159149907", "石家庄"], ["ne-1159147045", "唐山"], ["ne-1159149909", "邯郸"], ["ne-1159151365", "太原"], ["ne-1159146991", "大同"], ["ne-1159151605", "上海"], ["ne-1159151385", "南京"], ["ne-1159149925", "宁波"], ["ne-1159149793", "合肥"], ["ne-1159151379", "济南"], ["ne-1159149917", "青岛"], ["ne-1159151383", "南昌"], ["ne-1159147095", "赣州"], ["ne-1159151329", "福州"], ["ne-1159149129", "厦门"], ["ne-1159151375", "郑州"], ["ne-1159147063", "洛阳"], ["ne-1159151367", "武汉"], ["ne-1159146997", "仙桃"], ["ne-1159151369", "长沙"], ["ne-1159140809", "湘潭"], ["ne-1159147011", "常德"], ["ne-1159151331", "广州"], ["ne-1159151215", "深圳"], ["ne-1159149797", "湛江"], ["ne-1159151323", "南宁"], ["ne-1159139657", "河池"], ["ne-1159146879", "柳州"], ["ne-1159146977", "海口"], ["ne-1159151327", "重庆"], ["ne-1159146887", "万州"], ["ne-1159151533", "成都"], ["ne-1159149131", "南充"], ["ne-1159147025", "泸州"], ["ne-1159149133", "内江"], ["ne-1159148461", "遂宁"], ["ne-1159149899", "绵阳"], ["ne-1159151325", "贵阳"], ["ne-1159151371", "昆明"]].map(([id, name]) => {
    const city = app.data.cities.find((row) => row.id === id), cell = doc.cells[String(city.cell)];
    if (!cell) return `<tr data-city-landcover="${id}" data-cell="${city.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-city-landcover="${id}" data-cell="${city.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const hainanAdminRows = [["460200", "三亚"], ["460300", "三沙"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    if (area.cell === null) return `<tr data-hainan-admin-anchor="${adcode}" data-cell="" data-valid-samples=""><td>${name}</td><td>null / 无代表格</td><td>null</td><td>null</td></tr>`;
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-hainan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-hainan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const chongqingAdminRows = [["500103", "渝中"], ["500101", "万州"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-chongqing-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-chongqing-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const sichuanAdminRows = [["510100", "成都"], ["510700", "绵阳"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-sichuan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-sichuan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const guizhouAdminRows = [["520100", "贵阳"], ["520300", "遵义"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-guizhou-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-guizhou-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const yunnanAdminRows = [["530100", "昆明"], ["532900", "大理"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-yunnan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-yunnan-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const beijingAdminRows = [["110101", "东城"], ["110108", "海淀"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-beijing-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-beijing-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const phase5vAdminRows = [["120101", "和平"], ["130102", "长安"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-phase5v-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-phase5v-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const phase5wAdminRows = [["140105", "小店"], ["140213", "平城"]].map(([adcode, name]) => {
    const area = app.data.admin_areas.areas.find((row) => row.adcode === adcode);
    const cell = doc.cells[String(area.cell)];
    if (!cell) return `<tr data-phase5w-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples=""><td>${name}</td><td>null / 未覆盖</td><td>null</td><td>null</td></tr>`;
    return `<tr data-phase5w-admin-anchor="${adcode}" data-cell="${area.cell}" data-valid-samples="${cell.valid_samples}"><td>${name}</td><td>${cell.valid_samples.toLocaleString("zh-CN")}</td><td>${(cell.class_shares["10"] * 100).toFixed(2)}%</td><td>${(cell.class_shares["50"] * 100).toFixed(2)}%</td></tr>`;
  }).join("");
  const batch = doc.phase_5w_batch;
  const tileRows = coverage.tiles.filter((tile) => batch.added_tile_files.includes(tile.file)).map((tile) => `<tr data-added-cover-tile="${esc(tile.file)}" data-sha256="${tile.sha256}" data-cache-tier="${tile.cache_tier}"><td>${esc(tile.file)}</td><td>${tile.cache_tier}</td><td>${tile.samples.toLocaleString("zh-CN")}</td><td><code>${tile.sha256}</code></td></tr>`).join("");
  const provinceNames = { "110000": "北京", "120000": "天津", "130000": "河北", "140000": "山西", "310000": "上海", "320000": "江苏", "330000": "浙江", "340000": "安徽", "350000": "福建", "360000": "江西", "370000": "山东", "410000": "河南", "420000": "湖北", "430000": "湖南", "440000": "广东", "450000": "广西", "460000": "海南", "500000": "重庆", "510000": "四川", "520000": "贵州", "530000": "云南" };
  const provinceRows = doc.province_adcodes.map((code) => `<tr data-landcover-province="${code}"><td>${provinceNames[code]}</td><td>${coverage.province_cells[code]}</td></tr>`).join("");
  el.innerHTML = `<h3>ESA WorldCover 2021 · 京津冀晋沪苏浙皖闽粤桂琼豫鄂湘赣鲁渝蜀黔滇分批扩展</h3><p class="adv-callout" data-landcover-scope>${coverage.covered_cells} / ${coverage.grid_cells} 个网格有真实源样本；${coverage.valid_samples.toLocaleString("zh-CN")} 个有效样本，${coverage.tile_count} 个精确相交瓦片。仅北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南，不是全国土地覆盖。</p>
    <p class="adv-note" data-landcover-batch data-added-tiles="${batch.added_tile_files.length}">Phase 5W 新增山西：完整保留此前十八个批次，以及 Phase 5V 合并后的63个tile、2,188个网格/68,262,884个有效样本；N36E108唯一新增官方tile只进入仓库外扩展层，其余六块真实复用两层缓存，主缓存58个既有文件及4 GiB预算不变。山西1个源polygon、1个ring和468个顶点全部参与精确选择，7个理论相交tile均发布，无官方缺失tile。相对 Phase 5V 净增 ${coverage.covered_cells_delta_from_phase_5v} 个覆盖网格、${coverage.valid_samples_delta_from_phase_5v.toLocaleString("zh-CN")} 个有效样本；山西使用独立贡献批次，重叠网格只累加真实源样本，既有63块瓦片内容不变，海洋或无数据格不冒充覆盖。</p>
    <table><thead><tr><th>已覆盖省级区域</th><th>省拥有的覆盖网格</th></tr></thead><tbody>${provinceRows}</tbody></table>
    <details><summary>本阶段新增官方tile、逻辑tier、样本数与SHA-256（山西1个为extension）</summary><table><thead><tr><th>文件</th><th>Tier</th><th>本tile匹配样本</th><th>SHA-256</th></tr></thead><tbody>${tileRows}</tbody></table><p class="adv-note">精确请求/最终URL与取得时间见来源目录及对应tier的manifest.json；扩展目录由CHINACIV_WORLDCOVER_EXTENSION配置，浏览器数据不保存机器绝对路径。</p></details>
    <p class="adv-note">10 m 源栅格按 250 m 中心网格抽样，归入25 km六边形。有效类别份额以非no-data样本为分母；抽样是面积近似，不是逐像元全量统计或法定面积。当前匹配样本中 no-data=${coverage.no_data_samples.toLocaleString("zh-CN")}；仅no-data网格=${coverage.no_data_only_cells}个，其cover/pct/valid保持null。${esc(doc.attribution)} · CC BY 4.0。</p>
    <div class="adv-row"><button type="button" class="adv-lensbtn" data-tree-lens>显示树木覆盖透镜</button><button type="button" class="adv-lensbtn" data-relief>显示地形起伏透镜</button></div>
    <h3>北京 / 天津 / 石家庄 / 唐山 / 邯郸 / 太原 / 大同 / 上海 / 南京 / 宁波 / 合肥 / 济南 / 青岛 / 南昌 / 赣州 / 福州 / 厦门 / 郑州 / 洛阳 / 武汉 / 仙桃 / 长沙 / 湘潭 / 常德 / 广州 / 深圳 / 湛江 / 南宁 / 河池 / 柳州 / 海口 / 重庆 / 万州 / 成都 / 南充 / 泸州 / 内江 / 遂宁 / 绵阳 / 贵阳 / 昆明所在城市锚点网格</h3><table><thead><tr><th>城市</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${cityRows}</tbody></table><p class="adv-note">这是城市点所在的单个25 km网格，不是行政市或都市区统计。</p>
    <h3>山西行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${phase5wAdminRows}</tbody></table><p class="adv-note">太原使用既有Natural Earth城市锚点ne-1159151365与审核连接140100，大同使用既有城市点ne-1159146991且不补造审核连接；小店140105经140100到山西省140000，平城140213经140200到山西省140000，不虚构城市点、行政路径或审核join。</p>
    <h3>天津 / 河北行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${phase5vAdminRows}</tbody></table><p class="adv-note">天津和平120101的父级直接为天津市120000；河北石家庄长安130102经既有地级130100到河北省130000。天津使用既有Natural Earth城市锚点ne-1159151381与审核连接120000，石家庄使用ne-1159149907与130100；不虚构城市点、行政路径或审核join。</p>
    <h3>北京行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${beijingAdminRows}</tbody></table><p class="adv-note">北京使用已有Natural Earth城市锚点ne-1159151595与审核连接110000；东城110101和海淀110108只使用既有DataV县级代表格，父级直接为北京市110000，不虚构地级层级或新城市点。</p>
    <h3>云南行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${yunnanAdminRows}</tbody></table><p class="adv-note">昆明530100与大理532900使用既有行政区代表格；530102、532901的县级路径分别经530100、532900到云南省530000。昆明唯一Natural Earth城市锚点为ne-1159151371并保留审核join 530100，不新增未审核城市连接。</p>
    <h3>贵州行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${guizhouAdminRows}</tbody></table><p class="adv-note">贵阳520100与遵义520300使用既有行政区代表格；520102、520302的县级路径分别经520100、520300到贵州省520000。贵阳唯一Natural Earth城市锚点为ne-1159151325并保留审核join 520100，不新增未审核城市连接。</p>
    <h3>四川行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${sichuanAdminRows}</tbody></table><p class="adv-note">成都510100与绵阳510700使用既有行政区代表格；县级路径分别经510100、510700到四川省510000，不创建新的Natural Earth点或未经审核join。</p>
    <h3>重庆直辖市县级行政区代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${chongqingAdminRows}</tbody></table><p class="adv-note">渝中500103与万州500101均使用既有DataV县级代表格，父级直接为重庆市500000；不虚构地级层级、Natural Earth点或审核join。</p>
    <h3>海南行政区代表格 / 三沙无代表格</h3><table><thead><tr><th>行政区</th><th>有效样本</th><th>树木覆盖</th><th>建成区</th></tr></thead><tbody>${hainanAdminRows}</tbody></table><p class="adv-note">三亚使用既有460200行政区代表格，不创建Natural Earth城市点或未经审核join；三沙460300保持cell=null、land_cover=null，海域/无数据格不冒充覆盖。</p>
    <details open><summary>11个已发布类别（0是有效样本中的真实零）</summary><table><thead><tr><th>源类别</th><th>有效样本</th><th>作为主导的网格</th></tr></thead><tbody>${classRows}</tbody></table></details><p class="adv-note">没有森林亚类或独立牧场数据。永久水体80保留为源类别，不改写ETOPO水深/Natural Earth湖泊。</p>
    <h3>ETOPO1 地形</h3><p class="adv-note">陆地均值 ${Math.min(...elevations).toLocaleString()}–${Math.max(...elevations).toLocaleString()} m；水面 relief=null。</p><div>${counts.map((n, k) => bar(labels[k], n, Math.max(...counts), `${n.toLocaleString()} 个陆地网格`, String(k))).join("")}</div>
    <p class="adv-note">Natural Earth：${w.physical.lake_cells} 个湖泊网格、${w.physical.river_parts} 段有界河线。DataV GCJ-02与ESA WGS84直接对齐的偏移未消除；仅作研究演示。</p>`;
  el.querySelector("[data-relief]").onclick = () => ctx.setLens("relief");
  el.querySelector("[data-tree-lens]").onclick = () => ctx.setLens("landcover_tree_share");
}

function explorer(ctx) {
  const { app, el } = ctx;
  const model = buildExplorerModel({
    states: app.data.states, cities: app.data.cities, adminAreas: app.data.admin_areas,
    resources: app.data.resources, infrastructure: app.data.infrastructure, disasters: app.data.disasters,
  });
  const restored = restoreExplorerState(localStorage, model);
  const state = restored.state;
  let draft = { field: "population", op: ">", value: "" };
  const level = () => model.levels[state.level];
  const adminFailure = app.data.admin_areas ? "" : `<p class="adv-empty pad" data-admin-unavailable>admin_areas.json 不可用；省份与城市记录仍可浏览，地级/县级几何保持不可用，不生成空几何。</p>`;
  el.innerHTML = `<section class="adv-sec" data-explorer>
    <h3>Explorer · 真实字段与记录</h3><p class="adv-note">层级、列、搜索、类型化过滤和稳定排序均直接读取现有生产记录。null 始终最后且不等于 0；县级不继承省级或城市指标。</p>
    ${adminFailure}<p class="adv-note" role="status" data-explorer-storage>${esc(restored.message)}</p>
    <div class="adv-row"><label class="adv-select">数据层级 <select data-explorer-level aria-label="Explorer 数据层级">${model.order.map((id) => `<option value="${id}">${esc(model.levels[id].label)}</option>`).join("")}</select></label></div>
    <div class="adv-tsearch"><input type="search" data-explorer-query aria-label="搜索当前层级的中英文名称、别名或 ID" placeholder="搜索中文 / English / ID"><span class="cnt" data-explorer-count aria-live="polite"></span></div>
    <div class="adv-row"><details class="adv-cols" data-explorer-columns><summary class="adv-mini">字段 / 列（增删）</summary><div class="adv-cols-pop" data-explorer-column-list></div></details><button type="button" class="adv-mini" data-explorer-reset-columns>重置列</button></div>
    <div class="adv-row"><button type="button" class="adv-mini" data-explorer-export>下载当前结果 CSV</button><span class="adv-note" data-explorer-export-summary></span></div>
    <p class="adv-note" role="status" aria-live="polite" data-explorer-export-status></p>
    <div class="adv-fbuild"><label class="adv-select">过滤字段 <select data-explorer-filter-field aria-label="过滤字段"></select></label><label class="adv-select">比较 <select data-explorer-op aria-label="过滤比较操作"></select></label><label class="adv-select">值 <input type="text" data-explorer-filter-value aria-label="过滤值" autocomplete="off"></label><button type="button" class="adv-mini" data-explorer-apply-filter>应用过滤</button><button type="button" class="adv-mini" data-explorer-clear-filter>清除过滤</button></div>
    <p class="adv-empty" role="alert" data-explorer-filter-error></p><p class="adv-note" data-explorer-active-filter></p>
    <div class="adv-row"><label class="adv-select">排序字段 <select data-explorer-sort aria-label="排序字段"></select></label><label class="adv-select">方向 <select data-explorer-direction aria-label="排序方向"><option value="asc">升序</option><option value="desc">降序</option></select></label></div>
    <details data-explorer-metadata><summary class="adv-mini">当前列的中文口径、单位、来源、年份与适用范围</summary><div class="adv-fieldinfo" data-explorer-field-info></div></details>
    <div data-explorer-chart-host></div>
    <div style="max-width:100%;overflow-x:auto;overscroll-behavior-x:contain" data-explorer-table-wrap><table data-explorer-table><caption class="sr-only">Explorer 真实记录；每页最多 ${EXPLORER_PAGE_SIZE} 条</caption><thead></thead><tbody></tbody></table></div>
    <div class="adv-row" data-explorer-page><button type="button" class="adv-mini" data-explorer-previous>上一页</button><span class="adv-note" data-explorer-page-label></span><button type="button" class="adv-mini" data-explorer-next>下一页</button></div>
    <p class="adv-note">点击名称使用真实省级选择、城市点或行政区几何框选与高亮。表格每页最多 ${EXPLORER_PAGE_SIZE} 行，不一次挂载全国县级 DOM。</p>
  </section>`;

  const $ = (selector) => el.querySelector(selector);
  const levelSelect = $("[data-explorer-level]"), queryInput = $("[data-explorer-query]");
  const filterField = $("[data-explorer-filter-field]"), filterOp = $("[data-explorer-op]"), filterValue = $("[data-explorer-filter-value]");
  const sortField = $("[data-explorer-sort]"), sortDirection = $("[data-explorer-direction]");

  function syncFilterOperator() {
    const definition = getExplorerField(level(), filterField.value);
    const operators = definition?.type === "number" ? NUMERIC_OPERATORS : TEXT_OPERATORS;
    if (!operators.includes(draft.op)) draft.op = operators[0];
    filterOp.innerHTML = operators.map((op) => `<option value="${op}">${op === "contains" ? "contains（包含）" : op}</option>`).join("");
    filterOp.value = draft.op;
    filterValue.inputMode = definition?.type === "number" ? "decimal" : "text";
    filterValue.placeholder = definition?.type === "number" ? "有限数值，包括 0 和负数" : "非空文本";
  }

  function renderColumns() {
    const selected = new Set(state.columns);
    $("[data-explorer-column-list]").innerHTML = `<fieldset><legend>按生产 schema 顺序显示</legend>${level().fields.map((definition) => `<label title="${esc(`${definition.source} · ${definition.year} · ${definition.scope}`)}"><input type="checkbox" data-explorer-column="${definition.key}" ${selected.has(definition.key) ? "checked" : ""} ${definition.key === "name" ? "disabled" : ""}><span>${esc(definition.label)} · ${definition.type === "number" ? "数值" : "文本"}${definition.unit ? ` · ${esc(definition.unit)}` : ""}</span></label>`).join("")}</fieldset>`;
    $("[data-explorer-column-list]").querySelectorAll("[data-explorer-column]").forEach((input) => {
      input.onchange = () => {
        const chosen = new Set(state.columns);
        if (input.checked) chosen.add(input.dataset.explorerColumn); else chosen.delete(input.dataset.explorerColumn);
        chosen.add("name");
        state.columns = level().fields.filter((definition) => chosen.has(definition.key)).map((definition) => definition.key);
        state.page = 1;
        renderColumns(); renderMetadata(); renderResults();
      };
    });
  }

  function renderMetadata() {
    $("[data-explorer-field-info]").innerHTML = state.columns.map((key) => {
      const definition = getExplorerField(level(), key);
      return `<p><b>${esc(definition.label)}</b>（${definition.key}）· ${definition.type === "number" ? "数值" : "文本"} · 单位：${esc(definition.unit || "无")} · 年份：${esc(definition.year)}<br>来源：${esc(definition.source)}<br>适用范围：${esc(definition.scope)}</p>`;
    }).join("");
  }

  function renderLevel() {
    levelSelect.value = state.level;
    queryInput.value = state.query;
    sortField.innerHTML = level().fields.map((definition) => `<option value="${definition.key}">${esc(definition.label)}</option>`).join("");
    sortField.value = state.sort.field;
    sortDirection.value = state.sort.direction;
    filterField.innerHTML = level().fields.map((definition) => `<option value="${definition.key}">${esc(definition.label)} · ${definition.type === "number" ? "数值" : "文本"}</option>`).join("");
    const defaultField = level().fields.some((definition) => definition.key === "population") ? "population" : level().fields.find((definition) => definition.type === "number")?.key || "name";
    draft = state.filter ? { ...state.filter, value: String(state.filter.value) } : { field: defaultField, op: getExplorerField(level(), defaultField)?.type === "number" ? ">" : "contains", value: "" };
    filterField.value = draft.field;
    filterValue.value = draft.value;
    syncFilterOperator();
    $("[data-explorer-filter-error]").textContent = "";
    filterValue.removeAttribute("aria-invalid");
    renderColumns(); renderMetadata(); renderResults();
  }

  function selectRow(row) {
    if (!row) return;
    if (row.kind === "state") app.selectState(app.data.states.indexOf(row.ref), { fly: true });
    else if (row.kind === "city") app.selectCity(row.ref, { fly: true });
    else if (row.kind === "admin" && app.adminAreas) app.adminAreas.select(row.ref);
    else fly(app, { ...row.ref, id: row.id, name: row.name });
  }

  const chart = createExplorerChart($("[data-explorer-chart-host]"), {
    onActivate: (id) => selectRow(level().rows.find((row) => row.id === id)),
  });

  function renderResults() {
    const current = level();
    const rows = selectExplorerRows(current, state);
    chart.render(current, state);
    const paged = paginateExplorerRows(rows, state.page);
    state.page = paged.page;
    $("[data-explorer-count]").textContent = `${rows.length.toLocaleString("zh-CN")} / ${current.rows.length.toLocaleString("zh-CN")} 条`;
    $("[data-explorer-export]").disabled = rows.length === 0;
    $("[data-explorer-export-summary]").textContent = rows.length
      ? `导出全部 ${rows.length.toLocaleString("zh-CN")} 条当前结果（跨 ${paged.totalPages} 页；本页 ${paged.start}–${paged.end}），按当前排序，含稳定行 ID 与 ${state.columns.length} 个可见列；null 为空，0 保留为 0。`
      : "当前结果 0 条，没有可下载记录；请调整搜索或过滤。null 为空，真实 0 不会转为空。";
    $("[data-explorer-export-status]").textContent = "";
    const activeFilter = state.filter ? getExplorerField(current, state.filter.field) : null;
    $("[data-explorer-active-filter]").textContent = activeFilter ? `当前过滤：${activeFilter.label} ${state.filter.op} ${state.filter.value}；null 不参与该字段比较。` : "当前无字段过滤；空输入不会被当作无过滤。";
    const table = $("[data-explorer-table]");
    table.querySelector("thead").innerHTML = `<tr>${state.columns.map((key) => {
      const definition = getExplorerField(current, key), active = state.sort.field === key;
      const ariaSort = active ? (state.sort.direction === "asc" ? "ascending" : "descending") : "none";
      return `<th scope="col" aria-sort="${ariaSort}"><button type="button" class="adv-link" data-explorer-header="${key}" aria-label="按${esc(definition.label)}排序">${esc(definition.label)}${definition.unit ? ` · ${esc(definition.unit)}` : ""}${active ? (state.sort.direction === "asc" ? " ▲" : " ▼") : ""}</button></th>`;
    }).join("")}</tr>`;
    table.querySelector("tbody").innerHTML = paged.pageRows.length ? paged.pageRows.map((row) => `<tr data-explorer-row="${esc(row.id)}" data-source-index="${row.sourceIndex}">${state.columns.map((key) => {
      const definition = getExplorerField(current, key), value = row.v[key];
      const display = formatExplorerValue(value, definition);
      return `<td data-field="${key}" data-value="${esc(value == null ? "" : String(value))}">${key === "name" ? `<button type="button" data-id="${esc(row.id)}" data-explorer-select="${esc(row.id)}" aria-label="在地图选择 ${esc(row.name)}">${esc(display)}</button>` : esc(display)}</td>`;
    }).join("")}</tr>`).join("") : `<tr><td colspan="${state.columns.length}" class="adv-empty">无符合搜索与过滤条件的真实记录。</td></tr>`;
    table.querySelectorAll("[data-explorer-header]").forEach((button) => {
      button.onclick = () => {
        if (state.sort.field === button.dataset.explorerHeader) state.sort.direction = state.sort.direction === "asc" ? "desc" : "asc";
        else state.sort = { field: button.dataset.explorerHeader, direction: "asc" };
        state.page = 1;
        sortField.value = state.sort.field; sortDirection.value = state.sort.direction;
        renderResults();
      };
    });
    table.querySelectorAll("[data-explorer-select]").forEach((button) => {
      button.onclick = () => selectRow(current.rows.find((row) => row.id === button.dataset.explorerSelect));
    });
    $("[data-explorer-page-label]").textContent = `第 ${paged.page} / ${paged.totalPages} 页 · ${paged.start}–${paged.end}`;
    $("[data-explorer-previous]").disabled = paged.page <= 1;
    $("[data-explorer-next]").disabled = paged.page >= paged.totalPages;
    persistExplorerState(localStorage, model, state);
  }

  levelSelect.onchange = () => {
    const replacement = defaultExplorerState(model, levelSelect.value);
    Object.assign(state, replacement);
    renderLevel();
  };
  queryInput.oninput = () => { state.query = queryInput.value; state.page = 1; renderResults(); };
  filterField.onchange = () => { draft.field = filterField.value; draft.op = getExplorerField(level(), draft.field)?.type === "number" ? ">" : "contains"; syncFilterOperator(); };
  filterOp.onchange = () => { draft.op = filterOp.value; };
  filterValue.oninput = () => { draft.value = filterValue.value; };
  $("[data-explorer-apply-filter]").onclick = () => {
    draft = { field: filterField.value, op: filterOp.value, value: filterValue.value };
    const checked = validateExplorerFilter(level(), draft);
    if (!checked.ok) {
      $("[data-explorer-filter-error]").textContent = checked.error;
      filterValue.setAttribute("aria-invalid", "true");
      filterValue.focus();
      return;
    }
    state.filter = checked.value; state.page = 1;
    $("[data-explorer-filter-error]").textContent = ""; filterValue.removeAttribute("aria-invalid");
    renderResults();
  };
  $("[data-explorer-clear-filter]").onclick = () => {
    state.filter = null; state.page = 1; draft.value = ""; filterValue.value = "";
    $("[data-explorer-filter-error]").textContent = ""; filterValue.removeAttribute("aria-invalid");
    renderResults();
  };
  sortField.onchange = () => { state.sort.field = sortField.value; state.page = 1; renderResults(); };
  sortDirection.onchange = () => { state.sort.direction = sortDirection.value; state.page = 1; renderResults(); };
  $("[data-explorer-reset-columns]").onclick = () => { state.columns = [...level().defaults]; state.page = 1; renderColumns(); renderMetadata(); renderResults(); };
  $("[data-explorer-export]").onclick = () => {
    const current = level(), rows = selectExplorerRows(current, state);
    if (!rows.length) return;
    const result = buildExplorerExport(current, state, rows);
    downloadExplorerExport(result);
    $("[data-explorer-export-status]").textContent = `已生成 ${result.filename}：${result.rowCount.toLocaleString("zh-CN")} 条记录、${result.columns.length} 列（含稳定行 ID）。`;
  };
  $("[data-explorer-previous]").onclick = () => { if (state.page > 1) { state.page--; renderResults(); } };
  $("[data-explorer-next]").onclick = () => { state.page++; renderResults(); };
  renderLevel();
}

export async function mountChinaAdvisor(ctx, adv, module) {
  maintainVisibleCopy(ctx.el);
  cleanVisibleCopy(ctx.el);
  if (adv.id === "energy" && ctx.app.data.resources?.items?.length) return (await module.mount(ctx)) || {};
  if (adv.id === "economy") return socioDashboard(ctx, "经济 · NBS 年鉴与 Wikipedia 修订口径分列", "GDP、就业、研发与货运只展示已核验字段；NBS 年鉴与 Wikipedia 修订 GDP 不互相替换。", ["wikipedia_gdp", "nbs_gdp", "income", "rd_exp", "rd_people", "freight"], true);
  if (adv.id === "people") return socioDashboard(ctx, "人口 · 普查、年末人口、就业与迁移", "2020 普查与 2024 年末人口是不同口径；产业构成由同年计数计算，西藏等未核验构成比保持 null。", ["population_2020", "year_end_population", "employment_total", "primary_share", "secondary_share", "tertiary_share", "age60", "migration"]);
  if (adv.id === "prosperity") return socioDashboard(ctx, "民生 · 收入与健康资源", "可支配收入不是家庭收入中位数，卫生技术人员是资源指标，不是健康状况或幸福感。", ["income", "health"]);
  if (adv.id === "knowledge") return socioDashboard(ctx, "教育与科研 · 官方核验数据", "大专及以上含专科、本科、硕士、博士；R&D 仅指规模以上工业企业，不能当作高校研发。", ["college", "students", "rd_exp", "rd_people"], true);
  if (adv.id === "commerce") return commerce(ctx);
  if (adv.id === "culture") return culture(ctx);
  if (adv.id === "military") return defence(ctx);
  if (adv.id === "land") return land(ctx);
  if (adv.id === "explorer") return explorer(ctx);
  const { data, el } = ctx;
  const states = data.levels.states.rows, cities = data.levels.metros.rows;
  const table = (rows, key, unit) => `<table><thead><tr><th>名称</th><th>${key}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${fmt(r.v[key], unit)}</td></tr>`).join("")}</tbody></table>`;
  let content = `<p class="adv-empty pad" data-wip="${adv.id}">${esc(adv.name)}：其余中国数据待接入；空值不表示 0。</p>`;
  if (adv.id === "economy") content += `<h3>省级 GDP · 2024(r)</h3>${table(states, "gdp", "百万 CNY")}<p class="adv-note">香港、澳门、台湾为 null；不计算跨年份人均 GDP。</p>`;
  else if (adv.id === "people") content += `<h3>省级人口 · 2020 普查</h3>${table(states, "population", "人")}<h3>主要城市 · Natural Earth 估计</h3>${table(cities, "population", "人")}`;
  el.innerHTML = content;
}

// Real China Phase 3 dashboards. These never reuse FAA/FAF/FEMA semantics.
import { esc } from "./core/util.js";

const fmt = (v, unit = "") => v == null || !Number.isFinite(v) ? "null / 未覆盖" : `${Number(v.toFixed(3)).toLocaleString("zh-CN")}${unit ? ` ${unit}` : ""}`;
const txt = (v) => esc(v ?? "null / 未覆盖");
const bar = (label, value, max, text, id) => `<button type="button" class="china-bar" data-id="${esc(id ?? label)}"><span>${esc(label)}</span><i style="width:${value == null ? 0 : Math.max(1, value / Math.max(max, 1e-9) * 100)}%"></i><b>${esc(text)}</b></button>`;
const fly = (app, row) => {
  if (!Number.isFinite(row?.x) || !Number.isFinite(row?.y)) return;
  app.flyTo(row.x, row.y, Math.min(app.cam.maxScale, Math.max(app.cam.scale, (app.cam.fitScale || 1) * 3.2)), 650);
  app.setHighlight({ cells: new Set(row.cell == null ? [] : [row.cell]), label: row.name || row.id });
};

function installRowLinks(el, app, rows) {
  el.querySelectorAll("[data-id]").forEach((button) => {
    button.onclick = () => {
      const row = rows.find((r) => String(r.id ?? r.name) === button.dataset.id);
      if (row) fly(app, row);
    };
  });
}

function commerce(ctx) {
  const { app, el } = ctx;
  const infra = app.data.infrastructure;
  if (!infra) { el.innerHTML = `<p class="adv-empty pad">infrastructure.json 不可用。</p>`; return; }
  const fields = {
    passengers: { label: "旅客吞吐量", unit: "人次（非登机人数）" },
    cargo_tonnes: { label: "货邮吞吐量", unit: "吨" },
    movements: { label: "起降量", unit: "架次" },
  };
  const state = { metric: "passengers", query: "", caacOnly: false };
  el.innerHTML = `<h3>机场与概化交通</h3><p class="adv-note">OurAirports ${infra.airports.length} 个点位；CAAC 审核连接 ${infra.caac.joined}/${infra.caac.source_rows}。港口、货运 OD 保持不可用，不生成示意记录。</p>
    <div class="adv-row" role="group" aria-label="机场指标">${Object.entries(fields).map(([key, f]) => `<button type="button" data-metric="${key}" aria-pressed="${key === state.metric}">${f.label}</button>`).join("")}</div>
    <label class="china-filter">搜索机场/IATA/ICAO <input type="search" data-query aria-label="搜索机场"></label>
    <label class="china-filter"><input type="checkbox" data-caac> 仅显示已连接 CAAC 的机场</label>
    <div class="adv-row"><button type="button" data-toggle="roads">切换道路</button><button type="button" data-toggle="rail">切换铁路</button><button type="button" data-toggle="hubs">切换机场</button></div>
    <p class="adv-note">道路 ${infra.roads.length.toLocaleString()} 条相邻网格连接 · 铁路 ${infra.rail.length.toLocaleString()} 条；Natural Earth v5.1.2 概化线，不是导航或交通量。</p>
    <div data-chart></div><div data-table></div><p class="adv-note">CAAC 2024：旅客为人次，货邮为吨，起降为架次；不使用 enplanements、cargo_lbs 或 FAA 等级。</p>`;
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
  if (!doc) { el.innerHTML = `<p class="adv-empty pad">USGS 物理事件文件不可用。</p>`; return; }
  const state = { year: "all", min: 4.5, query: "" };
  el.innerHTML = `<h3>USGS 记录物理事件</h3><p class="adv-callout">${esc(doc.note)}</p>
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
  el.querySelector("[data-year]").onchange = (e) => { state.year = e.target.value; render(); };
  el.querySelector("[data-min]").onchange = (e) => { state.min = +e.target.value; render(); };
  el.querySelector("[data-query]").oninput = (e) => { state.query = e.target.value; render(); };
  el.querySelector("[data-lens]").onclick = () => ctx.setLens("earthquakes");
  render();
}

function land(ctx) {
  const { app, el } = ctx;
  const w = app.data.world;
  const labels = ["平缓", "丘陵", "山地", "高山"];
  const counts = labels.map((_, k) => w.relief.filter((v) => v === k).length);
  const elevations = w.elev.filter((v, i) => v != null && w.owner[i] >= 0);
  el.innerHTML = `<h3>真实地形，尚无土地覆盖</h3><p class="adv-note">ETOPO1 陆地均值 ${Math.min(...elevations).toLocaleString()}–${Math.max(...elevations).toLocaleString()} m；水面 relief=null。ESA WorldCover 全国下载/处理尚未完成，不把 cover=0 当作无植被。</p>
    <button type="button" data-relief>显示地形起伏透镜</button><div>${counts.map((n, k) => bar(labels[k], n, Math.max(...counts), `${n.toLocaleString()} 个陆地网格`, String(k))).join("")}</div>
    <p class="adv-note">Natural Earth：${w.physical.lake_cells} 个湖泊网格、${w.physical.river_parts} 段有界河线。行政/水文概化不等于精确面积。</p>`;
  el.querySelector("[data-relief]").onclick = () => ctx.setLens("relief");
}

function explorer(ctx) {
  const { app, data, el } = ctx;
  const resources = app.data.resources?.items || [];
  const airports = app.data.infrastructure?.airports || [];
  const earthquakes = app.data.disasters?.events || [];
  const levels = {
    provinces: { label: "省级区域", rows: data.levels.states.rows.map((r) => ({ id: r.key, name: r.name, ...r.v })), metrics: ["population", "gdp"] },
    cities: { label: "Natural Earth 城市点", rows: data.levels.metros.rows.map((r) => ({ id: r.key, name: r.name, x: r.ref.x, y: r.ref.y, cell: r.ref.cell, ...r.v })), metrics: ["population"] },
    power: { label: "WRI 电厂", rows: resources.filter((r) => r.source === "wri_power"), metrics: ["capacity_mw", "commissioning_year"] },
    deposits: { label: "MRDS 矿床记录", rows: resources.filter((r) => r.source === "usgs_mrds"), metrics: [] },
    airports: { label: "机场", rows: airports, metrics: ["passengers", "cargo_tonnes", "movements", "elevation_ft"] },
    earthquakes: { label: "USGS 地震", rows: earthquakes, metrics: ["magnitude", "depth_km", "year"] },
  };
  const state = { level: "provinces", metric: "population", query: "", min: "" };
  el.innerHTML = `<h3>Explorer · 真实可用字段</h3><div class="adv-row"><label>数据层级 <select data-level>${Object.entries(levels).map(([key, l]) => `<option value="${key}">${l.label}</option>`).join("")}</select></label><label>数值字段 <select data-metric></select></label></div>
    <div class="adv-row"><label>搜索 <input type="search" data-query></label><label>最小数值 <input type="number" data-min min="0" placeholder="不限"></label></div><div data-chart></div><div data-table></div><p class="adv-note">无县级复制行；null 不转为 0。点击记录定位真实坐标。MRDS 不提供可加产量，因此不提供数值字段。</p>`;
  const render = () => {
    const level = levels[state.level];
    if (!level.metrics.includes(state.metric)) state.metric = level.metrics[0] || "";
    const metricSelect = el.querySelector("[data-metric]");
    metricSelect.innerHTML = level.metrics.length ? level.metrics.map((m) => `<option value="${m}" ${m === state.metric ? "selected" : ""}>${m}</option>`).join("") : `<option value="">无数值字段</option>`;
    const q = state.query.toLocaleLowerCase();
    const rows = level.rows.filter((r) => (!q || `${r.name || ""} ${r.state || ""} ${r.id || ""}`.toLocaleLowerCase().includes(q)) && (!state.metric || state.min === "" || !Number.isFinite(r[state.metric]) || r[state.metric] >= state.min));
    rows.sort((a, b) => state.metric ? (b[state.metric] ?? -Infinity) - (a[state.metric] ?? -Infinity) : String(a.name).localeCompare(String(b.name)));
    const max = Math.max(...rows.map((r) => r[state.metric]).filter(Number.isFinite), 1);
    el.querySelector("[data-chart]").innerHTML = state.metric ? rows.slice(0, 10).map((r) => bar(r.name, r[state.metric], max, fmt(r[state.metric]), r.id)).join("") : "";
    el.querySelector("[data-table]").innerHTML = `<p class="adv-note">${rows.length.toLocaleString()} / ${level.rows.length.toLocaleString()} 条真实记录</p><table><thead><tr><th>名称</th><th>省份</th><th>${esc(state.metric || "数值不可用")}</th></tr></thead><tbody>${rows.slice(0, 200).map((r) => `<tr><td><button type="button" data-id="${esc(r.id)}">${esc(r.name)}</button></td><td>${txt(r.state)}</td><td>${state.metric ? fmt(r[state.metric]) : "null / 不适用"}</td></tr>`).join("")}</tbody></table>`;
    installRowLinks(el, app, rows);
  };
  el.querySelector("[data-level]").onchange = (e) => { state.level = e.target.value; state.metric = levels[state.level].metrics[0] || ""; render(); };
  el.querySelector("[data-metric]").onchange = (e) => { state.metric = e.target.value; render(); };
  el.querySelector("[data-query]").oninput = (e) => { state.query = e.target.value; render(); };
  el.querySelector("[data-min]").oninput = (e) => { state.min = e.target.value === "" ? "" : +e.target.value; render(); };
  render();
}

export async function mountChinaAdvisor(ctx, adv, module) {
  if (adv.id === "energy" && ctx.app.data.resources?.items?.length) return (await module.mount(ctx)) || {};
  if (adv.id === "commerce") return commerce(ctx);
  if (adv.id === "culture") return culture(ctx);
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

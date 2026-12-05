import { css } from "../color.js";
import { esc, int, millionCny } from "../format.js";
import { showPanel } from "./infoPanel.js";

export function openStatePanel(idx, ctx) {
  const { w, nation } = ctx;
  const geo = w.raw.states[idx] || {};
  const st = ctx.states?.[idx] || geo;
  const cities = (ctx.cities || []).filter((c) => (c.states || []).includes(st.abbr)).slice(0, 10);
  const cityRows = cities.length ? `<div class="city-list">${cities.map((c) => `<button class="city-row" data-city="${esc(c.id)}"><span class="cr-name">${esc(c.name)}</span><span class="cr-pop">${int(c.population)}</span><span class="cr-go">›</span></button>`).join("")}</div>` : `<p class="muted">本省暂无入选的 80 个 Natural Earth 主要聚居地；这不是城市数量为零。</p>`;
  showPanel({
    kind: "state", stripe: css(w.stateColor[idx] || [190, 190, 190]), title: st.name,
    sub: `${esc(st.name_en || geo.name_en || "")} · DataV adcode ${esc(st.fips || geo.fips || "")}`,
    sections: [
      { title: "省级 GDP · 2024(r)", html: `<div class="cp-pop"><b data-gdp="${st.gdp ?? ""}">${millionCny(st.gdp)}</b></div><p class="muted">单位：百万 CNY。Wikipedia 二手修订序列；不与下方 NBS 年鉴值互相替换。</p>` },
      { title: "NBS 年鉴 GDP · 2024", html: `<div class="cp-pop"><b data-nbs-gdp="${st.nbs_yearbook_2024 ?? ""}">${millionCny(st.nbs_yearbook_2024)}</b></div><p class="muted">《中国统计年鉴2025》3-9，当年价格，亿元×100。独立官方字段。</p>` },
      { title: "NBS 2024 社会经济", html: `<table><tr><th>年末人口</th><td>${st.year_end_population_2024 == null ? "暂无数据" : int(st.year_end_population_2024) + " 人"}</td></tr><tr><th>居民人均可支配收入</th><td>${st.disposable_income_2024 == null ? "暂无数据" : int(st.disposable_income_2024) + " CNY/人/年"}</td></tr><tr><th>规上工业 R&D 经费</th><td>${st.rd_2024?.expenditure_million_cny == null ? "暂无数据" : int(st.rd_2024.expenditure_million_cny) + " 百万 CNY"}</td></tr><tr><th>公共图书馆</th><td>${st.culture_2024?.public_libraries == null ? "暂无数据" : int(st.culture_2024.public_libraries) + " 个"}</td></tr></table>` },
      { title: "省级人口 · 2020 普查", html: `<div class="cp-pop"><b data-population="${st.population ?? ""}">${st.population == null ? "暂无数据" : int(st.population) + " 人"}</b></div><p class="muted">不与 2024 GDP 混合计算人均指标。</p>` },
      st.fips === "710000" || geo.fips === "710000"
        ? { title: "台湾省资料暂缺", html: `<p class="muted"><b>台湾省资料暂缺</b>：当前 GDP 与人口数据暂不显示，不代表 0；地形颜色不代表土地覆盖。</p>` }
        : st.mainland === false ? { title: "缺失值说明", html: `<p class="muted">香港、澳门、台湾的当前经济数据暂不显示，不代表 0。</p>` } : null,
      { title: "入选主要城市", html: cityRows },
    ],
    foot: "排名与统计仅覆盖有数据的 31 个大陆省级单元。几何来自 DataV 技术演示缓存。",
    onClose: ctx.onClose, onPedia: () => ctx.onPedia?.("Sources"),
    wire(panel) {
      panel.querySelectorAll("[data-city]").forEach((b) => {
        b.onclick = () => { const c = ctx.cities.find((x) => x.id === b.dataset.city); if (c) ctx.onCity(c); };
      });
    },
  });
}

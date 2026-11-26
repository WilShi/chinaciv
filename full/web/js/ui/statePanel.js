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
      { title: "省级 GDP · 2024(r)", html: `<div class="cp-pop"><b data-gdp="${st.gdp ?? ""}">${millionCny(st.gdp)}</b></div><p class="muted">单位：百万 CNY。Wikipedia 二手汇编，原始发布为国家统计局（NBS）。</p>` },
      { title: "省级人口 · 2020 普查", html: `<div class="cp-pop"><b data-population="${st.population ?? ""}">${st.population == null ? "null / 未覆盖" : int(st.population) + " 人"}</b></div><p class="muted">不与 2024 GDP 混合计算人均指标。</p>` },
      st.mainland === false ? { title: "缺失值说明", html: `<p class="muted">香港、澳门、台湾在这两个指定经济数据集中保持 <b>null</b>，不是 0。</p>` } : null,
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

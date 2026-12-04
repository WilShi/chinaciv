import { css } from "../color.js";
import { esc, int } from "../format.js";
import { isCapital } from "../world.js";
import { showPanel, hidePanel } from "./infoPanel.js";

export function openCityPanel(city, ctx) {
  const { w } = ctx;
  const owner = city.cell != null ? w.raw.owner[city.cell] : -1;
  const states = (city.states || []).map((abbr) => {
    const i = w.raw.states.findIndex((s) => s.abbr === abbr);
    return i >= 0 ? `<button class="chip" data-state="${i}">${esc(w.raw.states[i].name)}</button>` : `<span class="chip">${esc(abbr)}</span>`;
  }).join("");
  showPanel({
    kind: "city", stripe: css(w.stateColor[owner] || [190, 190, 190]), title: city.name,
    titleHtml: `${isCapital(city) ? `<span class="cap" title="国家首都">★</span> ` : ""}${esc(city.name)}`,
    sub: `${esc(city.full || city.name_en || "")}<div class="chips">${states}</div>`,
    sections: [
      { title: "Natural Earth 估计人口", html: `<div class="cp-pop"><b data-city-population="${city.population}">${int(city.population)} 人</b></div><p class="muted">pop_max；都市定义与年份不一，不是当前官方城市人口。坐标：${city.coordinates.map((v) => v.toFixed(4)).join(", ")}</p>` },
      city.official_city ? { title: "NBS 行政区城市指标 · 2024", html: `<table><tr><th>地区生产总值</th><td data-official-city-gdp="${city.official_city.gdp_million_cny ?? ""}">${city.official_city.gdp_million_cny == null ? "暂无数据" : int(city.official_city.gdp_million_cny) + " 百万 CNY"}</td></tr><tr><th>本专科在校生</th><td>${int(city.official_city.higher_education_students)} 人</td></tr><tr><th>执业（助理）医师</th><td>${city.official_city.doctors == null ? "暂无数据" : int(city.official_city.doctors) + " 人"}</td></tr></table><p class="muted">${esc(city.official_city.name)}行政区，包括市辖县。不与人口估计值相除。</p>` } : null,
      { title: "城市信息说明", html: `<p class="muted">City View 的居民结构展示所在省 2020 普查背景。暂无同口径城市人口、就业城区或县级成员数据时，将显示“暂无数据”。</p>` },
    ],
    foot: "来源：Natural Earth 1:10m populated places。中文名仅使用显式映射，未映射时保留英文源名。",
    onClose: ctx.onClose, onPedia: () => ctx.onPedia?.("Sources"),
    wire(panel) { panel.querySelectorAll("[data-state]").forEach((b) => (b.onclick = () => ctx.onState(+b.dataset.state))); },
  });
}

export const closeCityPanel = hidePanel;

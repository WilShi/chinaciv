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
      { title: "Phase 2 数据边界", html: `<p class="muted">该缓存没有城市 GDP、就业、行业、公民或县级成员数据，均保持 null。这里是一座 Natural Earth 人口聚居地，不是美国 CBSA 都市区。</p>` },
    ],
    foot: "来源：Natural Earth 1:10m populated places。中文名仅使用显式映射，未映射时保留英文源名。",
    onClose: ctx.onClose, onPedia: () => ctx.onPedia?.("Sources"),
    wire(panel) { panel.querySelectorAll("[data-state]").forEach((b) => (b.onclick = () => ctx.onState(+b.dataset.state))); },
  });
}

export const closeCityPanel = hidePanel;

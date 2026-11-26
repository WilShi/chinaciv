// ChinaCiv Almanac: methods, limitations, and the exact cached source bibliography.
import { esc } from "../format.js";
import { icon, glyph } from "./icon.js";

export function initPedia(data) {
  const modal = document.getElementById("pedia");
  const card = modal.querySelector(".modal-card");
  const nav = document.getElementById("pedia-nav");
  const body = document.getElementById("pedia-body");
  let restoreFocus = null;
  const h2 = (text) => `<h2>${icon("pedia", "📖", { size: 24 })}<span>${esc(text)}</span></h2>`;
  const pages = {
    "关于本图": () => `${h2("关于 ChinaCiv / 中华方略图")}
      <p><b>这是数据可视化，不是完整回合制游戏。</b>Phase 1 保留 USACIV 的完整前端架构与高级模块，只展示已有真实来源的中国核心数据。</p>
      <p>34 个省级命名区域和 <code>100000_JD</code> 几何全部保留。主图是中国 Albers 等积投影（中央经线 105°E、原点 35°N、标准纬线 25°N/47°N）上的标称 25 km 六边形；南海使用独立比例尺插图。</p>
      <p>香港、澳门、台湾在指定 GDP 与人口表中为 <b>null</b>，不是 0。GDP 为 2024(r)，人口为 2020 普查，绝不混算人均 GDP。</p>
      <p><b>地图声明：</b>${esc(data.nation.map_notice)}</p>
      <p>USACIV 原作者 Andrej Karpathy，MIT 许可保存在项目 LICENSE。中国适配不改变原数据权利。</p>`,
    "核心指标": () => `${h2("核心指标与缺失值")}
      <table>${data.nation.yields.map((y) => `<tr><td class="ic" style="color:${esc(y.color)}">${glyph(y, 26)}</td><td><b>${esc(y.label)}</b><br>${esc(y.description)}</td></tr>`).join("")}</table>
      <p>全国 GDP 与人口分别是有值的 31 个大陆省级单元之和，不冒充包含港澳台的完整全国值。Natural Earth 城市人口是 pop_max 估计，不是当前官方统计。</p>`,
    "省级区域": () => `${h2("省级区域")}
      <p>点击陆地网格或搜索中英文名可打开省份详情。GDP 单位为百万 CNY，年份为 2024 修订值；人口单位为人数，年份为 2020 普查。缺少经济的区域使用灰色与 null 文案。</p>
      <p><code>100000_JD</code> 是南海边界几何，不是省份，不生成省份面板或六边形归属。</p>`,
    "地形与网格": () => `${h2("地形与网格")}
      <p>Phase 1 尚无中国高程、土地覆盖、河流或县界数据。渲染器中的 elev/relief/cover 数组只是中性绘制占位，不是观测值，界面不把它们作为统计展示。</p>
      <p>尖顶六边形的标称尺寸为中心到顶点 25 km，名义面积为 ${data.world.methodology.hex_nominal_area_km2.toLocaleString()} km²。按中心点做点在面内归属，不沿省界裁切；极小区域可分配一个未占用锚点以便选择。</p>
      <p>原始 feature、polygon、ring 和顶点均保留；投影坐标量化到 0.01 km。完全位于 18°N 以南的多边形与南海边界进入独立插图。</p>`,
    "数据透镜": () => `${h2("数据透镜")}
      <p>GDP 与人口透镜按省份扩展到其六边形。主要城市透镜是每省入选 80 城的 Natural Earth pop_max 合计，只是筛选子集；没有入选城市时为 null，不写 0。</p>
      ${data.lenses.lenses.map((l) => `<h4>${esc(l.name)}</h4><p>${esc(l.description)}<br><span class="muted">${esc(l.note || "")}</span></p>`).join("")}`,
    "高级模块": () => `${h2("高级模块状态")}
      <p>City View、九位 Advisors 与 Explorer、资源、道路铁路、军事、奇观、贸易、公民与城区模块仍保留并通过扩展 API 加载。</p>
      <p>当前没有经审核的中国县级、资源、贸易、军事、奇观、公民或城区数据；相关界面显示“待接入”而不是生成演示值。开发艺术画廊与 trailer maker（含原合成音轨）位于 <code>dev/art.html</code> 和 <code>dev/trailer.html</code>。</p>`,
    "来源": () => `${h2("数据来源与缓存校验")}
      <p>所有文件均来自任务提供的只读缓存；原始取得时间未记录，因此为 null。以下 SHA-256 在构建与检查中重新计算。</p>
      ${data.sources.map((s) => `<h4>${esc(s.title)}</h4><p>${esc(s.description)}<br><span class="muted">${esc(s.publisher)} · ${esc(s.license)}${s.vintage ? " · " + esc(s.vintage) : ""} · <a href="${esc(s.homepage)}" target="_blank" rel="noopener">原始来源</a></span></p>
        ${(s.files || []).map((f) => `<table><tr><td><code>${esc(f.file)}</code><br><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.url)}</a></td><td>${f.bytes.toLocaleString()} bytes<br><code>${esc(f.sha256)}</code></td></tr></table>`).join("")}`).join("")}`,
  };
  const aliases = { Sources: "来源", Yields: "核心指标", States: "省级区域", Terrain: "地形与网格", Lenses: "数据透镜", "About this map": "关于本图" };
  const show = (name) => {
    name = aliases[name] || name;
    if (!pages[name]) name = "关于本图";
    body.innerHTML = pages[name]();
    body.scrollTop = 0;
    nav.querySelectorAll("button").forEach((b) => { const on = b.dataset.page === name; b.classList.toggle("active", on); b.setAttribute("aria-current", on ? "page" : "false"); });
  };
  nav.innerHTML = `<div class="hd">数据典籍</div>` + Object.keys(pages).map((p) => `<button data-page="${esc(p)}">${esc(p)}</button>`).join("");
  nav.onclick = (e) => { const b = e.target.closest("button[data-page]"); if (b) show(b.dataset.page); };
  const close = () => { if (modal.hidden) return; modal.hidden = true; if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus(); restoreFocus = null; };
  modal.onclick = (e) => { if (e.target === modal || e.target.closest("[data-close]")) close(); };
  modal.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = [...card.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  return {
    open(page = "关于本图") { if (modal.hidden) restoreFocus = document.activeElement; show(page); modal.hidden = false; (nav.querySelector("button.active") || card.querySelector("[data-close]"))?.focus(); },
    close, get isOpen() { return !modal.hidden; },
  };
}

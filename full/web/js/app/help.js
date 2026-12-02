import { icon } from "../ui/icon.js";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
const MOD = isMac ? "⌘" : "Ctrl";
const ROWS = [
  ["移动", [
    [["拖动", "←↑→↓", "WASD"], "平移地图"], [["滚轮", "+", "–"], "缩放"], [["0"], "回到全国视图"], [["双击"], "放大到位置"], [["双指"], "触屏缩放与拖动"], [["小地图"], "点击或拖动跳转"], [["手机小地图按钮"], "显示或隐藏小地图"],
  ]],
  ["探索", [
    [["点击城市"], "打开 City View"], [["点击陆地"], "打开省份详情"], [["/", `${MOD} K`], "中英文搜索"], [["L", "Shift L"], "切换透镜"], [["R"], "显示或隐藏资源图层"], [["图例"], "悬停或拖动以筛选数值范围"],
  ]],
  ["面板", [[["?"], "帮助"], [["Esc"], "依次关闭对话框、模式或详情"]]],
];

export function initHelp() {
  const modal = document.getElementById("help");
  if (!modal) return { open() {}, close() {}, get isOpen() { return false; } };
  const card = modal.querySelector(".help-card");
  let restore = null;
  card.innerHTML = `
    <button class="icon-btn help-close" data-close aria-label="关闭帮助">${icon("close", "✕", { size: 13 })}</button>
    <h2 id="help-title">${icon("help", "?", { size: 22 })}<span>操作指南</span></h2>
    <div class="help-cols">${ROWS.map(([title, rows]) => `<section><h3>${title}</h3>${rows.map(([keys, what]) => `<div class="help-row"><span class="keys">${keys.map((k) => `<kbd>${k}</kbd>`).join("")}</span><span>${what}</span></div>`).join("")}</section>`).join("")}</div>
    <p class="help-foot">每个核心数值都可追溯到“来源”中的缓存与校验值。地址栏链接可恢复当前透镜、选择和视图。<br>开发入口：<a href="dev/art.html">艺术画廊</a> · <a href="dev/trailer.html">Trailer maker</a>。源码包（打包后）：<a href="chinaciv-source.zip" download>chinaciv-source.zip</a>（MIT）。</p>`;
  const close = () => { if (modal.hidden) return; modal.hidden = true; if (restore && document.contains(restore)) restore.focus(); restore = null; };
  modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest("[data-close]")) close(); });
  modal.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = [...card.querySelectorAll("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")]
      .filter((element) => element.getClientRects().length && !element.closest("[hidden]"));
    const first = items[0], last = items.at(-1);
    if (!first) return;
    if (e.shiftKey && (document.activeElement === first || !card.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !card.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  });
  return { open() { if (!modal.hidden) return; restore = document.activeElement; modal.hidden = false; card.querySelector("[data-close]").focus(); }, close, toggle() { modal.hidden ? this.open() : close(); }, get isOpen() { return !modal.hidden; } };
}

import { ALIASES, ICON_IDS, ICONS, drawIcon } from "../js/icons.js";
import { icon } from "../js/ui/icon.js";

export const ICON_MATRIX_SIZES = [14, 20, 32];
export const ICON_MATRIX_THEMES = ["dark", "light"];
export const ICON_MATRIX_MODES = ["medallion", "bare"];
export const UNKNOWN_ICON_ID = "phase5aq-unknown";
const PAGE_SIZE = 12, CELL_W = 280, CELL_H = 112, COLUMNS = 4;

export function iconMatrixEntries() {
  return [
    { id: UNKNOWN_ICON_ID, kind: "fallback", target: null },
    ...ICON_IDS.filter((id) => !(id in ALIASES)).sort().map((id) => ({ id, kind: "canonical", target: id })),
    ...Object.keys(ALIASES).sort().map((id) => ({ id, kind: "alias", target: ALIASES[id] })),
  ];
}

export function iconMatrixGeometry(entries, { columns = COLUMNS } = {}) {
  const cells = entries.map((entry, index) => {
    const x = (index % columns) * CELL_W + 5, y = Math.floor(index / columns) * CELL_H + 5;
    const icons = [];
    for (const [themeIndex, theme] of ICON_MATRIX_THEMES.entries()) {
      let cursor = x + 30;
      const cy = y + 24 + themeIndex * 44;
      for (const mode of ICON_MATRIX_MODES) for (const size of ICON_MATRIX_SIZES) {
        icons.push({ theme, mode, size, x: cursor + size / 2, y: cy });
        cursor += size + 6;
      }
    }
    return { ...entry, index, x, y, width: CELL_W, height: CELL_H, icons };
  });
  return { width: columns * CELL_W + 10, height: Math.ceil(entries.length / columns) * CELL_H + 10, cellWidth: CELL_W, cellHeight: CELL_H, columns, cells };
}

export function drawUnknownIconFallback(ctx, x, y, size, { theme = "dark", medallion = true } = {}) {
  const ink = theme === "light" ? "#2a2116" : "#f8f0d8";
  if (medallion) {
    ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = theme === "light" ? "#d8c49c" : "#6b3a2f"; ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.07); ctx.strokeStyle = "#c9a45c"; ctx.stroke();
  }
  ctx.fillStyle = ink; ctx.font = `700 ${Math.max(9, Math.round(size * 0.58))}px system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("?", x, y + size * 0.03);
}

function drawCanvasMatrix(host, entries, { makeCanvas, text, DPR, dimColor, columns = COLUMNS }) {
  host.replaceChildren();
  const geometry = iconMatrixGeometry(entries, { columns });
  const ctx = makeCanvas(host, geometry.width, geometry.height);
  ctx.canvas.dataset.matrixColumns = String(columns);
  ctx.canvas.dataset.matrixEntries = entries.map((entry) => entry.id).join(",");
  for (const cell of geometry.cells) {
    for (const [themeIndex, theme] of ICON_MATRIX_THEMES.entries()) {
      const rowY = cell.y + 4 + themeIndex * 44;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = theme === "light" ? "#e8dfcb" : "#121d29";
      ctx.fillRect(cell.x + 2, rowY, CELL_W - 4, 40);
      text(ctx, theme === "light" ? "明" : "暗", cell.x + 13, rowY + 20, { color: theme === "light" ? "#6b5d45" : "#b9ab88", font: "9px system-ui, sans-serif" });
    }
    for (const spec of cell.icons) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const options = { medallion: spec.mode === "medallion", color: spec.mode === "bare" ? spec.theme === "light" ? "#2a2116" : "#f8f0d8" : "", shadow: false };
      const drawn = drawIcon(ctx, cell.id, spec.x, spec.y, spec.size, options);
      if (!drawn) drawUnknownIconFallback(ctx, spec.x, spec.y, spec.size, { theme: spec.theme, medallion: options.medallion });
    }
    const label = cell.kind === "alias" ? `${cell.id} → ${cell.target}` : cell.kind === "fallback" ? `${cell.id} · 回退` : cell.id;
    text(ctx, label, cell.x + CELL_W / 2, cell.y + 101, { color: cell.kind === "fallback" ? "#f08a6a" : dimColor(), font: "9.5px ui-monospace, Menlo, monospace" });
  }
  return geometry;
}

function drawSvgMatrix(host, entries) {
  const grid = document.createElement("div");
  grid.className = "icon-svg-grid";
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "SVG 全状态图标矩阵；合成绘制样例");
  for (const entry of entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `icon-matrix-item${entry.kind === "fallback" ? " is-fallback" : ""}`;
    button.dataset.iconId = entry.id;
    button.dataset.kind = entry.kind;
    button.dataset.fallback = String(entry.kind === "fallback");
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", entry.kind === "fallback"
      ? "未知图标回退：SVG 明暗主题、裸图标与徽章、14、20、32 像素；点击突出显示"
      : `${entry.kind === "alias" ? "别名" : "有效"}图标 ${entry.id}：SVG 明暗主题、裸图标与徽章、14、20、32 像素；点击突出显示`);
    for (const theme of ICON_MATRIX_THEMES) {
      const row = document.createElement("span");
      row.className = `icon-theme-row ${theme}`;
      row.dataset.themeRow = theme;
      for (const mode of ICON_MATRIX_MODES) for (const size of ICON_MATRIX_SIZES) {
        const state = document.createElement("span");
        state.className = "icon-svg-state";
        state.dataset.theme = theme; state.dataset.mode = mode; state.dataset.size = String(size);
        const frame = document.createElement("span");
        frame.className = `icon-svg-frame ${mode}`;
        frame.style.width = frame.style.height = `${size}px`;
        if (mode === "medallion") frame.style.background = ICONS[entry.id]?.bg || (theme === "light" ? "#d8c49c" : "#6b3a2f");
        frame.innerHTML = icon(entry.id, "？", { size });
        state.appendChild(frame);
        const sizeLabel = document.createElement("span");
        sizeLabel.className = "icon-size-label"; sizeLabel.textContent = String(size);
        state.appendChild(sizeLabel); row.appendChild(state);
      }
      button.appendChild(row);
    }
    const label = document.createElement("span");
    label.className = "icon-entry-label";
    label.textContent = entry.kind === "alias" ? `${entry.id} → ${entry.target}` : entry.kind === "fallback" ? "未知 ID · fallback · 回退" : entry.id;
    button.appendChild(label);
    button.addEventListener("click", () => {
      const selected = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("is-selected", selected);
    });
    grid.appendChild(button);
  }
  const scroll = document.createElement("div");
  scroll.className = "scroll"; scroll.tabIndex = 0; scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "SVG 图标矩阵横向滚动区域；合成绘制样例");
  scroll.appendChild(grid); host.replaceChildren(scroll);
}

export function renderIconMatrix(sec, { makeCanvas, tierBlock, text, DPR, dimColor }) {
  const entries = iconMatrixEntries();
  let page = 0, showAll = false;
  const description = document.createElement("p");
  description.textContent = "完整诊断矩阵：每个 canonical、alias 与未知 ID fallback 均覆盖暗/明、Canvas/SVG、徽章/裸图标、14/20/32 px；DPR 取当前浏览器实际值。分页仅控制可见范围，不改变覆盖清单。";
  sec.appendChild(description);
  const controls = document.createElement("div");
  controls.className = "icon-matrix-controls";
  const previous = document.createElement("button"); previous.type = "button"; previous.textContent = "上一页"; previous.setAttribute("aria-label", "上一页图标矩阵");
  const next = document.createElement("button"); next.type = "button"; next.textContent = "下一页"; next.setAttribute("aria-label", "下一页图标矩阵");
  const all = document.createElement("button"); all.type = "button"; all.setAttribute("aria-label", "切换显示全部图标矩阵"); all.setAttribute("aria-pressed", "false");
  const status = document.createElement("span"); status.setAttribute("role", "status"); status.className = "icon-matrix-page";
  controls.append(previous, next, all, status); sec.appendChild(controls);
  const canvasHost = document.createElement("div"), svgHost = document.createElement("div");
  sec.appendChild(canvasHost);
  const svgBlock = tierBlock(sec, "SVG accessibility matrix", "按钮均有中文名称；内部图形为 decorative，名称由按钮提供");
  svgBlock.dataset.matrixSvg = "true";
  svgBlock.appendChild(svgHost);

  const update = () => {
    const pages = Math.ceil(entries.length / PAGE_SIZE);
    page = Math.max(0, Math.min(pages - 1, page));
    const visible = showAll ? entries : entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    previous.disabled = showAll || page === 0; next.disabled = showAll || page === pages - 1;
    all.textContent = showAll ? "恢复分页" : `显示全部 ${entries.length} 项`;
    all.setAttribute("aria-pressed", String(showAll));
    status.textContent = showAll ? `全部 ${entries.length} 项 × 12 状态` : `第 ${page + 1}/${pages} 页 · ${visible.length} 项 × 12 状态`;
    canvasHost.dataset.page = String(page + 1); canvasHost.dataset.showAll = String(showAll);
    const columns = window.innerWidth < 600 ? showAll ? 2 : 1 : COLUMNS;
    drawCanvasMatrix(canvasHost, visible, { makeCanvas, text, DPR, dimColor, columns });
    drawSvgMatrix(svgHost, visible);
  };
  previous.addEventListener("click", () => { page--; update(); });
  next.addEventListener("click", () => { page++; update(); });
  all.addEventListener("click", () => { showAll = !showAll; update(); });
  update();

  const aliasIds = Object.keys(ALIASES).sort(), cellW = 150, cellH = 64;
  const perRow = Math.max(1, Math.floor((Math.min(window.innerWidth, 1800) - 60) / cellW));
  const aliases = makeCanvas(tierBlock(sec, `Aliases (${aliasIds.length})`, "deterministic canonical targets"), cellW * perRow + 10, Math.ceil(aliasIds.length / perRow) * cellH + 10);
  aliasIds.forEach((id, k) => {
    const x = (k % perRow) * cellW + 8, y = Math.floor(k / perRow) * cellH + 6;
    aliases.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawIcon(aliases, id, x + 24, y + 22, 32);
    drawIcon(aliases, id, x + 70, y + 22, 32, { medallion: false, color: "#f8f0d8" });
    text(aliases, `${id} → ${ALIASES[id]}`, x + cellW / 2, y + 50, { color: dimColor(), font: "9.5px ui-monospace, Menlo, monospace" });
  });

  const pipIds = ["r-nuclear", "r-wind", "r-solar", "r-coal_mine", "r-oil"].filter((id) => ICON_IDS.includes(id));
  const pips = makeCanvas(tierBlock(sec, "value pips (1–5) at 24 px"), 5 * 44 * pipIds.length / 2 + 40, 6 + 40 * Math.ceil(pipIds.length / 2));
  pips.setTransform(DPR, 0, 0, DPR, 0, 0);
  pipIds.forEach((id, k) => {
    for (let p = 1; p <= 5; p++) drawIcon(pips, id, 24 + ((k % 2) * 5 + p - 1) * 44, 24 + Math.floor(k / 2) * 40, 24, { pips: p });
  });
}

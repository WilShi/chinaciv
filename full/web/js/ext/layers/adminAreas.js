// Phase 5E: 333 prefectures + 2819 audited counties; viewport LOD, real outlines only, never statistical relabelling.
import { showChinaRecord } from "../../app/china.js";

function pathFor(area) {
  const path = new Path2D();
  for (const ring of area.main || []) {
    ring.forEach(([x, y], index) => index ? path.lineTo(x, y) : path.moveTo(x, y));
    path.closePath();
  }
  return path;
}

export function installAdminAreas(app) {
  let areas = [], selected = null;
  const paths = new Map();
  const canvas = document.getElementById("map");
  const hitContext = document.createElement("canvas").getContext("2d");

  function select(area) {
    if (!area) return;
    app.clearSelection();
    selected = area;
    app.state.selectedAdminArea = area;
    app.setHighlight({ cells: new Set(area.cell == null ? [] : [area.cell]), label: area.name, color: "#72d6ff" });
    const [x0, y0, x1, y1] = area.geometry_bbox;
    app.fitBounds(x0, y0, x1, y1, { maxScale: 5, ms: 650 });
    showChinaRecord(app, `${area.name} · ${area.adcode}`, [
      ["层级", area.level === "prefecture" ? "地级（prefecture）" : "县级（county-level）"],
      ["完整行政路径", area.full],
      ["上级 adcode", area.parent_adcode],
      ["覆盖范围", app.data.admin_areas?.scope?.description],
      ["代表网格", area.cell == null ? "null / 无网格中心落入几何" : `${area.cell}（仅代表，不是归属）`],
      ["源 polygon / ring / vertex", `${area.source_polygon_count} / ${area.source_ring_count} / ${area.source_vertex_count}`],
      ["源文件", area.source_file],
      ["源层级 / MCA 跨walk", `${area.source_level} → ${area.level} · ${area.crosswalk}`],
      ...(area.mca_name !== area.name ? [["MCA 原始名称", area.mca_name]] : []),
      ["人口 / GDP / 土地覆盖", "null / 未接入，不从几何推断"],
    ], `MCA 2023 全国333个地级与2819个县级几何逐项交叉审核；23个新 adcode 保持真实缺口。DataV 仅供技术演示，不是批准标准地图；按完整几何框选，不宣称2842全国县级完整覆盖。`);
    const panel = app.panels.element;
    panel.dataset.kind = "admin-area";
    panel.dataset.adcode = area.adcode;
    panel.dataset.province = area.province_id;
    panel.dataset.parent = area.parent_adcode;
    const cityAdcode = area.level === "prefecture" ? area.adcode : area.parent_adcode;
    const city = app.data.cities.find((row) => row.official_city?.adcode === cityAdcode);
    if (city && ["320100", "330200"].includes(cityAdcode)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.adminCityView = city.id;
      button.textContent = `打开${city.name} City View ›`;
      button.onclick = () => app.setMode("city", { id: city.id });
      panel.querySelector(".cp-section")?.appendChild(button);
    }
    app.emit("select", { kind: "admin", area });
    app.requestDraw();
  }

  app.on("adminpick", ({ area }) => select(area));
  app.on("mapclick", (ev) => {
    // Site/city/layer interactions retain priority; otherwise the smallest real containing admin geometry wins.
    if (ev.city || ev.resource || ev.layer || ev.item) return false;
    const [x, y] = app.cam.toWorld(ev.x, ev.y);
    const hits = areas.filter((area) => {
      const [x0, y0, x1, y1] = area.geometry_bbox;
      return x >= x0 && x <= x1 && y >= y0 && y <= y1 && hitContext.isPointInPath(paths.get(area.adcode), x, y, "evenodd");
    });
    hits.sort((a, b) => (a.level === b.level ? 0 : a.level === "county" ? -1 : 1) || a.adcode.localeCompare(b.adcode));
    if (!hits.length) return false;
    select(hits[0]);
    return true;
  });
  app.on("select", (selection) => {
    if (selection?.kind === "admin") return;
    if (selected) {
      selected = null;
      app.state.selectedAdminArea = null;
      delete canvas.dataset.adminSelection;
      app.requestDraw();
    }
  });
  app.on("data", ({ name, data }) => { if (name === "admin_areas") apply(data); });

  function apply(data) {
    areas = data?.areas || [];
    paths.clear();
    for (const area of areas) paths.set(area.adcode, pathFor(area));
    app.requestDraw();
  }

  app.registerStaticLayer({
    id: "admin-area-boundaries", z: 56, minRpx: 0.4,
    visible: () => areas.length > 0,
    draw(ctx, vp) {
      ctx.save();
      ctx.lineJoin = "round";
      const showCounties = vp.s >= 1.35;
      let drawn = 0, countyDrawn = 0;
      for (const area of areas) {
        if (area.level === "county" && !showCounties) continue;
        const [x0, y0, x1, y1] = area.geometry_bbox;
        if (x1 < vp.x0 || x0 > vp.x1 || y1 < vp.y0 || y0 > vp.y1) continue;
        ctx.strokeStyle = area.level === "prefecture" ? "rgba(99,211,255,.58)" : "rgba(173,237,199,.38)";
        ctx.lineWidth = (area.level === "prefecture" ? 1.15 : 0.75) / vp.s;
        ctx.stroke(paths.get(area.adcode));
        drawn++;
        if (area.level === "county") countyDrawn++;
      }
      canvas.dataset.adminAreas = String(areas.length);
      canvas.dataset.adminBoundaries = String(drawn);
      canvas.dataset.adminCountyBoundaries = String(countyDrawn);
      canvas.dataset.adminBoundaryMode = showCounties ? "prefectures-and-visible-counties" : "prefectures";
      ctx.restore();
    },
  });
  app.registerOverlay({
    id: "admin-area-selection", space: "world", z: 96,
    draw(ctx, cam) {
      if (!selected) return;
      const path = paths.get(selected.adcode);
      ctx.save();
      ctx.fillStyle = "rgba(78,198,255,.20)";
      ctx.strokeStyle = "#a4edff";
      ctx.lineWidth = 3 / cam.scale;
      ctx.fill(path, "evenodd");
      ctx.stroke(path);
      canvas.dataset.adminSelection = selected.adcode;
      ctx.restore();
    },
  });

  // Search, Explorer and Land explicitly request this large file through app.loadData. Do not prefetch it here:
  // installing the interaction layer must leave the default first screen free of the 23 MB source document.
  if (app.data.admin_areas) apply(app.data.admin_areas);
  app.adminAreas = { select, get selected() { return selected; }, get areas() { return areas; }, get pathCount() { return paths.size; } };
}

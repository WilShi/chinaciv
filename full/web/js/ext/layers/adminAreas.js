// Phase 5D: all 333 MCA prefectures + preserved county slices; real outlines only, never statistical relabelling.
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
      ["人口 / GDP / 土地覆盖", "null / 未接入，不从几何推断"],
    ], "MCA 2023 全国333个地级代码与 DataV name/level/parent/真实几何逐项交叉审核；县级仍仅43个既有子集。DataV 仅供技术演示，不是批准标准地图；按完整几何框选，不代表全国县级覆盖。");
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
      for (const area of areas) {
        ctx.strokeStyle = area.level === "prefecture" ? "rgba(99,211,255,.58)" : "rgba(173,237,199,.38)";
        ctx.lineWidth = (area.level === "prefecture" ? 1.15 : 0.75) / vp.s;
        ctx.stroke(paths.get(area.adcode));
      }
      canvas.dataset.adminBoundaries = String(areas.length);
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

  if (app.data.admin_areas) apply(app.data.admin_areas);
  else app.loadData("admin_areas").then(apply);
  app.adminAreas = { select, get selected() { return selected; }, get areas() { return areas; }, get pathCount() { return paths.size; } };
}

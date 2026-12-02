// Map-art extension: tile improvements (Interstates and major highways, railroads, ports, airports),
// military forts and restricted ground, wonders and protected land, and freight trade routes, each as a static layer
// drawn into the cached map (nothing animates; an idle map draws no frames), with a switch in the "Map" menu.
//
// Data: infrastructure.json, military.json, wonders.json and trade.json (loaded eagerly by main.js right after the
// first frame; app.loadData returns the same promise). A missing file (null) leaves its layers off and their switches
// harmless. Defaults: roads, rail, ports & airports, military and wonders on (roads, rail and hubs only from the region
// view in: see each layer's minRpx), trade routes off.
import { createModel } from "./model.js";
import { makeLayers } from "./layers.js";
import { tips } from "./tips.js";
import { showChinaRecord } from "../../app/china.js";
import { installAdminAreas } from "./adminAreas.js";

const TOGGLES = [
  { id: "roads", label: "道路", icon: "t-road", def: true, title: "Natural Earth v5.1.2 概化道路；非导航或流量数据", layers: ["roads"] },
  { id: "rail", label: "铁路", icon: "t-rail", def: true, title: "Natural Earth v5.1.2 概化铁路；非完整当前网络", layers: ["rail"] },
  { id: "hubs", label: "机场", icon: "d-harbor", def: true, title: "OurAirports 机场点与 CAAC 2024；NBS 23 个港口吞吐记录无审核点位，不绘制港口 glyph", layers: ["hubs"] },
  { id: "military", label: "军事", icon: "m-army", def: true, title: "仅全国公开财政/退役军人/普查 aggregate；没有军事点位或地区人员推断", layers: ["forts", "restricted", "plates"] },
  { id: "wonders", label: "奇观", icon: "w-landmark", def: true, title: "143 所双一流建设高校；DataV 城市中心示意，非校园坐标，不是科研排名", layers: ["wonders", "protected", "plates"] },
  { id: "trade", label: "货运路径", icon: "t-trade", def: false, title: "货运 OD 尚未审核接入；没有示意弧线", layers: ["trade"] },
  { id: "earthquakes", label: "地震事件", icon: "l-disasters", def: false, title: "USGS M≥4.5、2020–2024 记录物理事件；不是灾害声明", layers: [] },
];

export function install(app) {
  const model = createModel(app.w);
  const on = Object.fromEntries(TOGGLES.map((t) => [t.id, t.def]));
  const layers = makeLayers(model, on, { tips, app });
  for (const l of layers) app.registerStaticLayer(l);

  for (const t of TOGGLES) {
    app.ui.addMapToggle({
      id: t.id, label: t.label, icon: t.icon, title: t.title, default: t.def,
      get: () => on[t.id],
      set: (v) => {
        on[t.id] = !!v;
        app.requestDraw();
      },
    });
  }

  const apply = (name, data) => {
    model.setData(name, data);
    app.requestDraw();
  };
  for (const name of ["infrastructure", "military", "wonders", "trade"]) {
    if (app.data[name] !== undefined) apply(name, app.data[name]);
    else app.loadData(name).then((d) => apply(name, d), (err) => console.warn(`map layers: ${name} failed to load`, err));
  }

  let earthquakeEvents = [];
  let earthquakeVersion = 0;
  const earthquakeLayer = {
    id: "earthquake-events", z: 82, minRpx: 1.5,
    visible: () => !!on.earthquakes && earthquakeEvents.length > 0,
    sig: () => `v${earthquakeVersion}`,
    draw(ctx, vp, w, o) {
      for (const event of earthquakeEvents) {
        if (event.x < vp.x0 || event.x > vp.x1 || event.y < vp.y0 || event.y > vp.y1) continue;
        const radius = (2.4 + Math.max(0, event.magnitude - 4.5) * 1.5) / vp.s;
        ctx.beginPath(); ctx.arc(event.x, event.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(221,99,64,.55)"; ctx.fill();
        ctx.strokeStyle = "#ffd39a"; ctx.lineWidth = 0.8 / vp.s; ctx.stroke();
      }
    },
    hit(x, y, Rpx) {
      let best = null, distance = Infinity;
      const tolerance = Math.max(5, Rpx * 0.7) * model.w.grid.R / Math.max(Rpx, 0.001);
      for (const event of earthquakeEvents) {
        const d = Math.hypot(event.x - x, event.y - y);
        if (d <= tolerance && d < distance) { best = event; distance = d; }
      }
      return best;
    },
    tooltip: (event) => tips.earthquake?.(event) ?? null,
    click(event) {
      showChinaRecord(app, `USGS 地震 ${event.id}`, [["时间", event.time], ["地点", event.place], ["震级", `${event.magnitude} (${event.magnitude_type || "null"})`], ["深度", event.depth_km == null ? null : `${event.depth_km} km`], ["坐标", event.coordinates.join(", ")], ["省份", event.state], ["目录状态", event.status]], "M≥4.5、2020–2024 的记录物理事件；不是灾害声明、损失或死亡。");
      return true;
    },
  };
  app.registerStaticLayer(earthquakeLayer);
  app.loadData("disasters").then((doc) => {
    earthquakeEvents = doc?.events || [];
    earthquakeVersion++;
    app.requestDraw();
  }, (err) => console.warn("map layers: disasters failed to load", err));

  // For debugging and the gallery: the model and switches.
  app.mapArt = { model, on, layers, earthquakeLayer, get earthquakeEvents() { return earthquakeEvents; } };
  installAdminAreas(app);
}

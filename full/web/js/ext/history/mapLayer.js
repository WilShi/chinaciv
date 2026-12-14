// History location markers. Modern coordinates are references, not claims of unchanged borders.
import { project } from "./geo.js";
const SANS = "-apple-system, 'Segoe UI', system-ui, sans-serif";
export function createHistoryLayer(app, getView) {
  const marks = {
    id: "history-marks", z: 120, space: "screen", snapshot: false,
    draw(ctx, cam) {
      const v = getView();
      if (!v?.era) return;
      const selected = v.selectedLocationIds?.size ? v.selectedLocationIds : new Set(v.era.locations.map((l) => l.id));
      for (const location of v.era.locations) {
        if (!selected.has(location.id)) continue;
        const [x, y] = project(location.coordinates[0], location.coordinates[1], app.data.world.projection);
        const [sx, sy] = cam.toScreen(x, y);
        if (sx < -40 || sy < -40 || sx > cam.w + 40 || sy > cam.h + 40) continue;
        const active = v.selectedLocationIds?.has(location.id);
        ctx.beginPath(); ctx.arc(sx, sy, active ? 10 : 7, 0, Math.PI * 2);
        ctx.fillStyle = active ? "#ffe9a8" : "rgba(201,164,92,0.8)"; ctx.fill();
        ctx.lineWidth = active ? 3 : 2; ctx.strokeStyle = "#20160b"; ctx.stroke();
        ctx.font = (active ? "bold 15px" : "13px") + " " + SANS;
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.8)";
        ctx.strokeText(location.name, sx, sy - 12);
        ctx.fillStyle = "#f8f0d8"; ctx.fillText(location.name, sx, sy - 12);
      }
    },
  };
  return { offs: [app.registerOverlay(marks)] };
}

// History location markers. Modern coordinates are references, not claims of unchanged borders.
import { project } from "./geo.js";
const SANS = "-apple-system, 'Segoe UI', system-ui, sans-serif";
export function createHistoryLayer(app, getView) {
  const marks = {
    id: "history-marks", z: 120, space: "screen", snapshot: false,
    draw(ctx, cam) {
      const v = getView();
      if (!v?.era) return;
      // Marker entrance animation on era change (ease-out), skipped for reduced motion.
      const animT = v.eraChangedAt && !cam.reducedMotion ? Math.min(1, (performance.now() - v.eraChangedAt) / 500) : 1;
      const ease = 1 - Math.pow(1 - animT, 3);
      if (animT < 1) app.requestDraw();
      // Event route / person journey: a dashed polyline through resolved locations (modern coords as reference).
      if (v.route?.points?.length > 1) {
        ctx.save();
        ctx.beginPath();
        v.route.points.forEach((p, i) => {
          const [x, y] = project(p.coordinates[0], p.coordinates[1], app.data.world.projection);
          const [sx, sy] = cam.toScreen(x, y);
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        ctx.setLineDash([7, 5]);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "rgba(255,233,168,0.9)";
        ctx.stroke();
        ctx.setLineDash([]);
        // Direction arrow at the last segment.
        const a = v.route.points[v.route.points.length - 2], b = v.route.points[v.route.points.length - 1];
        const [ax, ay] = cam.toScreen(...project(a.coordinates[0], a.coordinates[1], app.data.world.projection));
        const [bx, by] = cam.toScreen(...project(b.coordinates[0], b.coordinates[1], app.data.world.projection));
        const ang = Math.atan2(by - ay, bx - ax);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - 12 * Math.cos(ang - 0.4), by - 12 * Math.sin(ang - 0.4));
        ctx.lineTo(bx - 12 * Math.cos(ang + 0.4), by - 12 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fillStyle = "rgba(255,233,168,0.9)";
        ctx.fill();
        ctx.restore();
      }
      const selected = v.selectedLocationIds?.size ? v.selectedLocationIds : new Set(v.era.locations.map((l) => l.id));
      for (const location of v.era.locations) {
        if (!selected.has(location.id)) continue;
        const [x, y] = project(location.coordinates[0], location.coordinates[1], app.data.world.projection);
        const [sx, sy] = cam.toScreen(x, y);
        if (sx < -40 || sy < -40 || sx > cam.w + 40 || sy > cam.h + 40) continue;
        const active = v.selectedLocationIds?.has(location.id);
        const r = (active ? 10 : 7) * (0.5 + 0.5 * ease);
        ctx.save();
        ctx.globalAlpha = 0.35 + 0.65 * ease;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = active ? "#ffe9a8" : "rgba(201,164,92,0.8)"; ctx.fill();
        ctx.lineWidth = active ? 3 : 2; ctx.strokeStyle = "#20160b"; ctx.stroke();
        ctx.font = (active ? "bold 15px" : "13px") + " " + SANS;
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.8)";
        ctx.strokeText(location.name, sx, sy - 12);
        ctx.fillStyle = "#f8f0d8"; ctx.fillText(location.name, sx, sy - 12);
        ctx.restore();
      }
    },
  };
  return { offs: [app.registerOverlay(marks)] };
}

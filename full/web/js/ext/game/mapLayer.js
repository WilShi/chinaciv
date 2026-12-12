// Game mode map layer. Faction tints in world space; units, cities, reachability and targets in screen space.
import { UNIT_TYPES } from "../../game/world.js";
import { unitAt, reachable, attackTargets, canFoundCity, atWar } from "../../game/queries.js";
import { effectProgress } from "./feedback.js";

const SANS = "-apple-system, 'Segoe UI', system-ui, sans-serif";
// Golden-angle hues keep neighbouring factions visually distinct without a hard-coded palette.
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(255 * x).toString(16).padStart(2, "0")).join("");
}
export const factionColor = (id) => hslHex((id * 137.508) % 360, 52 + (id % 3) * 6, 46 + (id % 4) * 4);

function hexPath(ctx, sx, sy, r) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = ((60 * k - 30) * Math.PI) / 180;
    const x = sx + r * Math.cos(a), y = sy + r * Math.sin(a);
    if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

export function createGameLayer(app, getView) {
  const territory = {
    id: "game-territory", z: 4, space: "world", snapshot: true,
    draw(ctx, cam) {
      const v = getView();
      if (!v || !v.state) return;
      const g = app.w.grid, C = g.corners, s = cam.scale;
      const st = v.state, player = st.player;
      for (let i = 0; i < st.owner.length; i++) {
        const f = st.owner[i];
        if (f < 0) continue;
        const x = g.cx(i), y = g.cy(i);
        ctx.beginPath();
        ctx.moveTo(x + C[0][0], y + C[0][1]);
        for (let k = 1; k < 6; k++) ctx.lineTo(x + C[k][0], y + C[k][1]);
        ctx.closePath();
        ctx.fillStyle = factionColor(f);
        ctx.globalAlpha = f === player ? 0.5 : 0.34;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(1.5, 2.2 * s);
      for (let i = 0; i < st.owner.length; i++) {
        const f = st.owner[i];
        if (f < 0) continue;
        const x = g.cx(i), y = g.cy(i);
        for (let d = 0; d < 6; d++) {
          const j = g.neighbour(i, d);
          const oj = j < 0 ? -1 : st.owner[j];
          if (oj === f) continue;
          ctx.strokeStyle = oj < 0 ? "rgba(20,16,10,0.55)" : atWar(st, f, oj) ? "rgba(255,90,70,0.95)" : "rgba(255,255,255,0.8)";
          ctx.beginPath();
          ctx.moveTo(x + C[d][0], y + C[d][1]);
          ctx.lineTo(x + C[(d + 1) % 6][0], y + C[(d + 1) % 6][1]);
          ctx.stroke();
        }
      }
    },
  };
  const fog = {
    id: "game-fog", z: 110, space: "screen", snapshot: false,
    draw(ctx, cam) {
      const v = getView();
      if (!v || !v.state) return;
      const g = app.w.grid, hexR = Math.max(4, g.R * cam.scale * 1.03);
      const [x0, y0] = cam.toWorld(0, 0), [x1, y1] = cam.toWorld(cam.w, cam.h);
      const { r0, r1, c0, c1 } = g.range(x0, y0, x1, y1);
      for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
        const i = row * g.cols + col, explored = v.explored.has(i), visible = v.visible.has(i);
        if (explored && visible) continue;
        const [sx, sy] = cam.toScreen(g.cx(i), g.cy(i));
        if (sx < -hexR * 2 || sy < -hexR * 2 || sx > cam.w + hexR * 2 || sy > cam.h + hexR * 2) continue;
        hexPath(ctx, sx, sy, hexR);
        ctx.fillStyle = explored ? "rgba(7,10,16,0.46)" : "rgba(5,8,14,0.96)";
        ctx.fill();
      }
    },
  };
  const marks = {
    id: "game-marks", z: 120, space: "screen",
    draw(ctx, cam) {
      const v = getView();
      if (!v || !v.state) return;
      const g = app.w.grid, s = cam.scale, st = v.state;
      const hexR = Math.max(4, g.R * s * 0.92);
      if (v.selectedUnit && v.reach) {
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.lineWidth = 1;
        for (const [cell] of v.reach) {
          const [sx, sy] = cam.toScreen(g.cx(cell), g.cy(cell));
          hexPath(ctx, sx, sy, hexR); ctx.fill(); ctx.stroke();
        }
      }
      if (v.preview?.path?.length > 1) {
        ctx.strokeStyle = "rgba(255,233,168,0.95)"; ctx.lineWidth = 3; ctx.setLineDash([7, 4]);
        ctx.beginPath();
        v.preview.path.forEach((cell, index) => {
          const [sx, sy] = cam.toScreen(g.cx(cell), g.cy(cell));
          if (index) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        });
        ctx.stroke(); ctx.setLineDash([]);
      }
      if (v.targets && v.targets.length) {
        ctx.fillStyle = "rgba(255,70,50,0.38)";
        ctx.strokeStyle = "rgba(255,120,100,0.95)";
        ctx.lineWidth = 1.5;
        for (const t of v.targets) {
          const [sx, sy] = cam.toScreen(g.cx(t.cell), g.cy(t.cell));
          hexPath(ctx, sx, sy, hexR); ctx.fill(); ctx.stroke();
        }
      }
      if (v.selectedUnit && v.selectedUnit.type === "settler" && v.selectedUnit.faction === st.player && !v.selectedUnit.moved && v.reach) {
        ctx.strokeStyle = "rgba(120,230,160,0.9)";
        ctx.lineWidth = 1.5;
        for (const [cell] of v.reach) {
          if (!canFoundCity(st, cell, st.player)) continue;
          const [sx, sy] = cam.toScreen(g.cx(cell), g.cy(cell));
          hexPath(ctx, sx, sy, hexR); ctx.stroke();
        }
      }
      const fontPx = Math.max(10, Math.round(12 * Math.min(1.4, s + 0.3)));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const c of st.cities) {
        if (c.faction !== st.player && !v.explored.has(c.cell)) continue;
        const [sx, sy] = cam.toScreen(g.cx(c.cell), g.cy(c.cell));
        if (sx < -40 || sy < -40 || sx > cam.w + 40 || sy > cam.h + 40) continue;
        const r = Math.max(7, 7.5 * Math.min(1.6, s + 0.4) + c.size * 0.7);
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = "#1b1a17"; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = factionColor(c.faction); ctx.stroke();
        if (c.isCapital) {
          ctx.fillStyle = "#ffe9a8";
          ctx.font = Math.round(r * 1.5) + "px " + SANS;
          ctx.fillText("★", sx, sy + 0.5);
        }
        if (c.hp < 200) {
          ctx.fillStyle = "rgba(0,0,0,0.6)";
          ctx.fillRect(sx - r, sy + r + 3, 2 * r, 3);
          ctx.fillStyle = "#ffb347";
          ctx.fillRect(sx - r, sy + r + 3, 2 * r * Math.max(0, c.hp / 200), 3);
        }
        if (s > 0.55 || c.isCapital) {
          ctx.font = fontPx + "px " + SANS;
          ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.75)";
          ctx.strokeText(c.name, sx, sy - r - 8);
          ctx.fillStyle = "#f8f0d8";
          ctx.fillText(c.name, sx, sy - r - 8);
        }
      }
      for (const u of st.units) {
        if (u.faction !== st.player && !v.visible.has(u.cell)) continue;
        const [sx, sy] = cam.toScreen(g.cx(u.cell), g.cy(u.cell));
        if (sx < -30 || sy < -30 || sx > cam.w + 30 || sy > cam.h + 30) continue;
        const r = Math.max(6.5, 6.5 * Math.min(1.5, s + 0.35));
        const sel = v.selectedUnit && v.selectedUnit.id === u.id;
        const moved = u.moved || u.moves <= 0;
        const stack = unitAt(st, u.cell, u.id);
        const dy = stack ? -r * 1.2 : 0;
        ctx.globalAlpha = moved ? 0.6 : 1;
        ctx.beginPath(); ctx.arc(sx, sy + dy, r, 0, Math.PI * 2);
        ctx.fillStyle = "#12100c"; ctx.fill();
        ctx.lineWidth = sel ? 3 : 2;
        ctx.strokeStyle = sel ? "#ffe9a8" : u.faction === st.player ? "#c9a45c" : factionColor(u.faction);
        ctx.stroke();
        ctx.fillStyle = UNIT_TYPES[u.type].civilian ? "#9fd3ff" : "#ffb6a3";
        ctx.font = Math.round(r * 1.35) + "px " + SANS;
        ctx.fillText(UNIT_TYPES[u.type].civilian ? "⚑" : "⚔", sx, sy + dy + 0.5);
        ctx.globalAlpha = 1;
      }
      ctx.font = fontPx + "px " + SANS;
      if (v.selectedCell != null) {
        const [sx, sy] = cam.toScreen(g.cx(v.selectedCell), g.cy(v.selectedCell));
        ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 2.5;
        hexPath(ctx, sx, sy, hexR + 1); ctx.stroke();
      }
      if (v.effect && v.effect.cell != null) {
        const progress = effectProgress(v.effect.start, v.effect.duration, performance.now());
        const [sx, sy] = cam.toScreen(g.cx(v.effect.cell), g.cy(v.effect.cell));
        const combat = ["unitDamaged", "cityDamaged", "cityCaptured"].includes(v.effect.type);
        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = combat ? "#ff8a75" : "#ffe9a8";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(sx, sy, hexR * (0.6 + progress * 1.4), 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = combat ? "#ffc3ba" : "#ffe9a8";
        ctx.font = "bold " + Math.max(13, fontPx + 2) + "px " + SANS;
        ctx.fillText(v.effect.type === "victory" ? "胜利" : combat ? "战斗" : v.effect.type === "move" ? "移动" : "建成", sx, sy - hexR - 14 - progress * 22);
        ctx.globalAlpha = 1;
      }
    },
  };
  return { territory, fog, marks, offs: [app.registerOverlay(territory), app.registerOverlay(fog), app.registerOverlay(marks)] };
}

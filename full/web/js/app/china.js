// China-specific exact source outlines and a screen-space South China Sea inset.
// This supplements, rather than replaces, USACIV's extension and painted-hex renderer.
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showChinaRecord(app, title, fields, note = "") {
  const panel = app.panels.element;
  panel.dataset.kind = "record";
  panel.hidden = false;
  document.body.classList.add("panel-open");
  panel.innerHTML = `<div class="cp-head"><button class="icon-btn cp-close" aria-label="关闭记录">✕</button><div class="cp-kind">真实来源记录</div><h2>${escapeHtml(title)}</h2></div>
    <div class="cp-section"><table>${fields.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value ?? "null / 未覆盖")}</td></tr>`).join("")}</table>${note ? `<p class="muted">${escapeHtml(note)}</p>` : ""}<button type="button" data-sources>来源与方法 ›</button></div>`;
  panel.querySelector(".cp-close").onclick = () => app.clearSelection();
  panel.querySelector("[data-sources]").onclick = () => app.pedia.open("Sources");
}

export function installChina(app) {
  const paths = new Map();
  for (const feature of app.data.world.geography || []) {
    for (const part of ["main", "inset"]) {
      const path = new Path2D();
      for (const ring of feature[part] || []) {
        ring.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y));
        path.closePath();
      }
      paths.set(`${feature.id}:${part}`, path);
    }
  }
  app.registerStaticLayer({
    id: "china-source-outlines", z: 55,
    draw(ctx, vp, w) {
      ctx.save();
      ctx.lineJoin = "round";
      for (const feature of app.data.world.geography || []) {
        if (feature.kind !== "province") continue;
        const idx = w.raw.states.findIndex((s) => s.fips === feature.id);
        ctx.strokeStyle = w.stateColor[idx] || "#c9a45c";
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.4 / vp.s;
        ctx.stroke(paths.get(`${feature.id}:main`));
      }
      ctx.restore();
    },
  });
  app.registerOverlay({
    id: "south-china-sea-inset", space: "screen", z: 95,
    draw(ctx, cam) {
      const compact = cam.w < 700;
      const W = compact ? 116 : 176, H = compact ? 152 : 206;
      const x0 = cam.w - W - 12, y0 = 52;
      ctx.fillStyle = "rgba(12,25,35,.9)";
      ctx.strokeStyle = "#a88c51";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x0, y0, W, H, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ecd08e";
      ctx.font = `${compact ? 10 : 12}px sans-serif`;
      ctx.fillText("南海插图", x0 + 9, y0 + 18);
      const features = (app.data.world.geography || []).filter((g) => g.inset?.length);
      const pts = features.flatMap((g) => g.inset.flat());
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
      const scale = Math.min((W - 18) / (bx1 - bx0), (H - 52) / (by1 - by0));
      const tx = (x) => x0 + 9 + (x - bx0) * scale;
      const ty = (y) => y0 + 26 + (y - by0) * scale;
      for (const feature of features) {
        const path = new Path2D();
        for (const ring of feature.inset) {
          ring.forEach(([x, y], i) => i ? path.lineTo(tx(x), ty(y)) : path.moveTo(tx(x), ty(y)));
          path.closePath();
        }
        if (feature.kind === "boundary") {
          ctx.strokeStyle = "#e0c177"; ctx.lineWidth = 1; ctx.setLineDash([3, 2]); ctx.stroke(path); ctx.setLineDash([]);
        } else {
          ctx.fillStyle = "#657d54"; ctx.strokeStyle = "#c5b476"; ctx.lineWidth = 0.5; ctx.fill(path, "evenodd"); ctx.stroke(path);
        }
      }
      ctx.fillStyle = "#b9ab88"; ctx.font = `${compact ? 8 : 9}px sans-serif`;
      ctx.fillText("独立比例尺 · 非官方测绘边界", x0 + 8, y0 + H - 9);
      document.getElementById("map").dataset.inset = "rendered";
    },
  });
  app.china = { geography: app.data.world.geography, inset: true };
}

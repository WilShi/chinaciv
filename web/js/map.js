import { cityRadius, colorForValue, createScale, geographyColor } from "./lenses.js";

function geometryPath(geometry) {
  const path = new Path2D();
  for (const polygon of geometry.coordinates) {
    for (const ring of polygon) {
      ring.forEach(([x, y], index) => index ? path.lineTo(x, y) : path.moveTo(x, y));
      path.closePath();
    }
  }
  return path;
}

function hexPath(items, radius) {
  const path = new Path2D();
  const r = radius * 0.91;
  for (const tile of items) {
    for (let vertex = 0; vertex < 6; vertex += 1) {
      const angle = (Math.PI / 180) * (60 * vertex - 90);
      const x = tile.x + r * Math.cos(angle);
      const y = tile.y + r * Math.sin(angle);
      if (vertex) path.lineTo(x, y); else path.moveTo(x, y);
    }
    path.closePath();
  }
  return path;
}

function pointInRing(x, y, ring) {
  let inside = false;
  let previous = ring.length - 1;
  for (let index = 0; index < ring.length; index += 1) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    previous = index;
  }
  return inside;
}

function pointInGeometry(x, y, geometry) {
  return geometry.coordinates.some(polygon => polygon.length && pointInRing(x, y, polygon[0]) &&
    !polygon.slice(1).some(ring => pointInRing(x, y, ring)));
}

function unionBounds(items, key = "bbox") {
  const boxes = items.map(item => item[key]).filter(Boolean);
  return [
    Math.min(...boxes.map(box => box[0])), Math.min(...boxes.map(box => box[1])),
    Math.max(...boxes.map(box => box[2])), Math.max(...boxes.map(box => box[3])),
  ];
}

export class AtlasMap {
  constructor(canvas, data, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.provinces = data.provinces.features;
    this.cities = data.cities.items;
    this.tiles = data.hexes.items;
    this.hexRadius = data.hexes.nominalSizeKm;
    this.callbacks = callbacks;
    this.lens = "gdp";
    this.selected = null;
    this.camera = { x: 0, y: 0, scale: 0.1 };
    this.initialized = false;
    this.activePointers = new Map();
    this.scales = {
      gdp: createScale(this.provinces, "gdp"),
      population: createScale(this.provinces, "population"),
      cities: createScale(this.cities, "cities"),
    };
    this.prepareGeometry();
    this.bindEvents();
    this.resize();
  }

  prepareGeometry() {
    this.named = this.provinces.filter(feature => feature.kind === "province");
    this.boundary = this.provinces.find(feature => feature.id === "100000_JD");
    for (const feature of this.provinces) {
      feature.path = geometryPath(feature.geometry);
      feature.insetPath = geometryPath(feature.insetGeometry);
    }
    this.mainBounds = unionBounds(this.named);
    const insetFeatures = this.provinces.filter(feature => feature.insetGeometry.coordinates.length);
    this.insetBounds = unionBounds(insetFeatures, "fullBbox");
    this.hexPaths = {};
    for (const feature of this.named) {
      const own = this.tiles.filter(tile => tile.provinceId === feature.id);
      const inset = feature.insetGeometry.coordinates.length ? own.filter(tile => pointInGeometry(tile.x, tile.y, feature.insetGeometry)) : [];
      const insetIds = new Set(inset.map(tile => tile.id));
      this.hexPaths[feature.id] = {
        main: hexPath(own.filter(tile => !insetIds.has(tile.id)), this.hexRadius),
        inset: hexPath(inset, this.hexRadius),
      };
    }
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas.parentElement);
    this.canvas.addEventListener("wheel", event => {
      event.preventDefault();
      const point = this.eventPoint(event);
      this.zoomAt(Math.exp(-event.deltaY * 0.0015), point.x, point.y);
    }, { passive: false });
    this.canvas.addEventListener("dblclick", event => {
      const point = this.eventPoint(event);
      this.zoomAt(1.6, point.x, point.y);
    });
    this.canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const point = this.eventPoint(event);
      this.activePointers.set(event.pointerId, point);
      this.canvas.setPointerCapture(event.pointerId);
      this.dragged = false;
      this.canvas.classList.add("dragging");
      this.callbacks.onHover?.(null);
    });
    this.canvas.addEventListener("pointermove", event => {
      const point = this.eventPoint(event);
      if (!this.activePointers.has(event.pointerId)) {
        const hit = this.hitTest(point.x, point.y);
        this.canvas.classList.toggle("hovering", Boolean(hit));
        this.callbacks.onHover?.(hit, point);
        return;
      }
      event.preventDefault();
      const previous = new Map(this.activePointers);
      this.activePointers.set(event.pointerId, point);
      if (this.activePointers.size === 1) {
        const old = previous.get(event.pointerId);
        const dx = point.x - old.x;
        const dy = point.y - old.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) this.dragged = true;
        this.camera.x -= dx / this.camera.scale;
        this.camera.y += dy / this.camera.scale;
      } else if (this.activePointers.size === 2) {
        const [idA, idB] = [...this.activePointers.keys()];
        const a = this.activePointers.get(idA);
        const b = this.activePointers.get(idB);
        const oldA = previous.get(idA);
        const oldB = previous.get(idB);
        const oldDistance = Math.hypot(oldA.x - oldB.x, oldA.y - oldB.y);
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const oldMid = { x: (oldA.x + oldB.x) / 2, y: (oldA.y + oldB.y) / 2 };
        this.camera.x -= (mid.x - oldMid.x) / this.camera.scale;
        this.camera.y += (mid.y - oldMid.y) / this.camera.scale;
        if (oldDistance > 0) this.zoomAt(distance / oldDistance, mid.x, mid.y, false);
        this.dragged = true;
      }
      this.requestDraw();
    });
    const finish = event => {
      const point = this.eventPoint(event);
      const wasSingle = this.activePointers.size === 1;
      const select = wasSingle && !this.dragged;
      this.activePointers.delete(event.pointerId);
      if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
      if (!this.activePointers.size) this.canvas.classList.remove("dragging");
      if (select && event.type === "pointerup") this.callbacks.onSelect?.(this.hitTest(point.x, point.y));
    };
    this.canvas.addEventListener("pointerup", finish);
    this.canvas.addEventListener("pointercancel", finish);
    this.canvas.addEventListener("pointerleave", () => {
      if (!this.activePointers.size) this.callbacks.onHover?.(null);
    });
  }

  eventPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    if (!this.initialized && this.width && this.height) {
      this.fit();
      this.initialized = true;
    } else this.requestDraw();
  }

  fit() {
    const [minX, minY, maxX, maxY] = this.mainBounds;
    this.camera.x = (minX + maxX) / 2;
    this.camera.y = (minY + maxY) / 2;
    this.camera.scale = Math.max(0.02, Math.min((this.width - 110) / (maxX - minX), (this.height - 100) / (maxY - minY)));
    this.requestDraw();
  }

  focusProvince(feature) {
    const box = feature.bbox || feature.fullBbox;
    if (!box) return;
    this.camera.x = (box[0] + box[2]) / 2;
    this.camera.y = (box[1] + box[3]) / 2;
    this.camera.scale = Math.max(0.04, Math.min(2, Math.min((this.width * 0.58) / Math.max(box[2] - box[0], 1), (this.height * 0.6) / Math.max(box[3] - box[1], 1))));
    this.requestDraw();
  }

  focusCity(city) {
    [this.camera.x, this.camera.y] = city.point;
    this.camera.scale = 0.85;
    this.requestDraw();
  }

  zoomAt(factor, x = this.width / 2, y = this.height / 2, redraw = true) {
    const world = this.screenToWorld(x, y);
    this.camera.scale = Math.max(0.025, Math.min(4, this.camera.scale * factor));
    this.camera.x = world.x - (x - this.width / 2) / this.camera.scale;
    this.camera.y = world.y + (y - this.height / 2) / this.camera.scale;
    if (redraw) this.requestDraw();
  }

  setLens(lens) {
    this.lens = lens;
    this.requestDraw();
  }

  setSelected(selection) {
    this.selected = selection;
    this.requestDraw();
  }

  screenToWorld(x, y) {
    return {
      x: this.camera.x + (x - this.width / 2) / this.camera.scale,
      y: this.camera.y - (y - this.height / 2) / this.camera.scale,
    };
  }

  worldToScreen(x, y) {
    return {
      x: this.width / 2 + (x - this.camera.x) * this.camera.scale,
      y: this.height / 2 - (y - this.camera.y) * this.camera.scale,
    };
  }

  setWorldTransform(scale = this.camera.scale, centerX = this.camera.x, centerY = this.camera.y, offsetX = this.width / 2, offsetY = this.height / 2) {
    this.ctx.setTransform(this.dpr * scale, 0, 0, -this.dpr * scale,
      this.dpr * (offsetX - centerX * scale), this.dpr * (offsetY + centerY * scale));
  }

  setScreenTransform() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  featureColor(feature) {
    if (this.lens === "geography" || this.lens === "cities") return geographyColor(feature.id);
    return colorForValue(feature[this.lens === "gdp" ? "gdp2024" : "population2020"], this.scales[this.lens]);
  }

  requestDraw() {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.draw();
    });
  }

  draw() {
    if (!this.width || !this.height) return;
    const ctx = this.ctx;
    this.setScreenTransform();
    const ocean = ctx.createLinearGradient(0, 0, this.width, this.height);
    ocean.addColorStop(0, "#102e2d");
    ocean.addColorStop(0.55, "#0b2425");
    ocean.addColorStop(1, "#081c20");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, this.width, this.height);

    this.setWorldTransform();
    for (const feature of this.named) {
      const color = this.featureColor(feature);
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = color;
      ctx.fill(feature.path, "evenodd");
      if (this.camera.scale > 0.035) {
        ctx.globalAlpha = this.lens === "geography" ? 0.3 : 0.24;
        ctx.fillStyle = this.lens === "cities" ? "#91aa82" : color;
        ctx.fill(this.hexPaths[feature.id].main);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(222, 207, 158, .65)";
      ctx.lineWidth = 0.65 / this.camera.scale;
      ctx.stroke(feature.path);
    }
    if (this.selected?.type === "province") {
      const feature = this.selected.item;
      ctx.strokeStyle = "#ffe5a5";
      ctx.lineWidth = 2.2 / this.camera.scale;
      ctx.stroke(feature.path);
    }
    this.setScreenTransform();
    this.drawProvinceLabels();
    this.drawCities();
    this.drawInset();
  }

  drawProvinceLabels() {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${this.camera.scale > 0.18 ? 12 : 10}px "Microsoft YaHei", sans-serif`;
    for (const feature of this.named) {
      if (!feature.label || !feature.bbox) continue;
      const point = this.worldToScreen(...feature.label);
      if (point.x < 45 || point.x > this.width - 20 || point.y < 15 || point.y > this.height - 30) continue;
      const width = (feature.bbox[2] - feature.bbox[0]) * this.camera.scale;
      if (width < 24 && !["110000", "120000", "310000", "810000", "820000"].includes(feature.id)) continue;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(7, 26, 23, .82)";
      ctx.strokeText(feature.nameZh, point.x, point.y);
      ctx.fillStyle = "rgba(239, 235, 205, .88)";
      ctx.fillText(feature.nameZh, point.x, point.y);
    }
  }

  visibleCities() {
    if (this.lens === "cities" && this.camera.scale > 0.055) return this.cities;
    if (this.camera.scale > 0.16) return this.cities;
    return this.cities.slice(0, this.lens === "cities" ? 45 : 26);
  }

  drawCities() {
    const ctx = this.ctx;
    const selectedId = this.selected?.type === "city" ? this.selected.item.id : null;
    for (const city of this.visibleCities()) {
      const point = this.worldToScreen(...city.point);
      if (point.x < -20 || point.x > this.width + 20 || point.y < -20 || point.y > this.height + 20) continue;
      const radius = cityRadius(city.populationEstimated) * Math.max(0.78, Math.min(1.3, this.camera.scale / 0.1));
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius + 2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(5, 22, 20, .78)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = this.lens === "cities" ? colorForValue(city.populationEstimated, this.scales.cities) : "#d9bd79";
      ctx.fill();
      ctx.strokeStyle = city.id === selectedId ? "#ffffff" : "rgba(245, 227, 174, .75)";
      ctx.lineWidth = city.id === selectedId ? 2.5 : 0.8;
      ctx.stroke();
      const rank = this.cities.indexOf(city);
      if (city.id === selectedId || this.camera.scale > 0.19 || (this.lens === "cities" && rank < 12)) {
        ctx.font = "11px 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(5, 22, 20, .9)";
        ctx.strokeText(city.nameZh, point.x + radius + 5, point.y);
        ctx.fillStyle = "#f0e8ca";
        ctx.fillText(city.nameZh, point.x + radius + 5, point.y);
      }
    }
  }

  insetRect() {
    const mobile = this.width < 700;
    const width = mobile ? 108 : 154;
    const height = mobile ? 132 : 184;
    return { x: this.width - width - (mobile ? 10 : 22), y: mobile ? 12 : this.height - height - 50, width, height };
  }

  insetTransform() {
    const rect = this.insetRect();
    const box = this.insetBounds;
    const scale = Math.min((rect.width - 14) / (box[2] - box[0]), (rect.height - 28) / (box[3] - box[1]));
    return { rect, scale, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, offsetX: rect.x + rect.width / 2, offsetY: rect.y + (rect.height + 15) / 2 };
  }

  drawInset() {
    const ctx = this.ctx;
    const { rect, scale, x, y, offsetX, offsetY } = this.insetTransform();
    ctx.fillStyle = "rgba(7, 27, 27, .78)";
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.strokeStyle = "rgba(213, 190, 134, .28)";
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    this.setWorldTransform(scale, x, y, offsetX, offsetY);
    for (const feature of this.provinces) {
      if (!feature.insetGeometry.coordinates.length) continue;
      if (feature.kind === "province") {
        ctx.fillStyle = this.featureColor(feature);
        ctx.globalAlpha = 0.96;
        ctx.fill(feature.insetPath, "evenodd");
        ctx.globalAlpha = 0.25;
        ctx.fill(this.hexPaths[feature.id].inset);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = feature.kind === "boundary" ? "#c4a875" : "rgba(222, 207, 158, .6)";
      ctx.lineWidth = (feature.kind === "boundary" ? 1 : 0.65) / scale;
      if (feature.kind === "boundary") ctx.setLineDash([3 / scale, 3 / scale]);
      ctx.stroke(feature.insetPath);
      ctx.setLineDash([]);
    }
    this.setScreenTransform();
    ctx.fillStyle = "#a99f7e";
    ctx.font = "9px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("南海及远海几何 · 独立比例尺", rect.x + rect.width / 2, rect.y + 6);
  }

  hitTest(screenX, screenY) {
    for (const city of this.visibleCities()) {
      const point = this.worldToScreen(...city.point);
      const radius = cityRadius(city.populationEstimated) + 6;
      if (Math.hypot(point.x - screenX, point.y - screenY) <= Math.max(10, radius)) return { type: "city", item: city };
    }
    const inset = this.insetTransform();
    if (screenX >= inset.rect.x && screenX <= inset.rect.x + inset.rect.width && screenY >= inset.rect.y && screenY <= inset.rect.y + inset.rect.height) {
      const worldX = inset.x + (screenX - inset.offsetX) / inset.scale;
      const worldY = inset.y - (screenY - inset.offsetY) / inset.scale;
      for (const feature of this.named) {
        if (feature.insetGeometry.coordinates.length && pointInGeometry(worldX, worldY, feature.insetGeometry)) return { type: "province", item: feature };
      }
      return null;
    }
    const world = this.screenToWorld(screenX, screenY);
    for (const feature of this.named) {
      const box = feature.bbox;
      if (box && world.x >= box[0] && world.x <= box[2] && world.y >= box[1] && world.y <= box[3] && pointInGeometry(world.x, world.y, feature.geometry)) {
        return { type: "province", item: feature };
      }
    }
    return null;
  }
}

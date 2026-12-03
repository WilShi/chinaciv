// City View: a Civ-style city screen as an app mode ("city").
//
//   * Clicking a city on the map opens it directly; the quick city panel (search, reports, state lists) gets an
//     "Open City View" button. Esc or the ✕ leaves it and flies back to the camera from before.
//   * URL: #city=<id>&view=city round-trips; explicit section=<id> and compare=size|official survive history/reload.
//   * Map: the metro footprint is outlined in its state colour with a glow, the rest is dimmed; each hex shows
//     estimated residents and its main land use; the metro's resource sites are labelled; its real districts
//     (districts.json, BLS QCEW, plus military.json's Encampment) stand on nearby hexes at schematic positions.
//   * Screen: a right-hand dock (a bottom sheet on phones), see screen.js.
//   * Banners: zoomed in, the banners that show their yield row also carry the city-type badge (districts.json),
//     handed to render/banners.js as app.state.cityBadges; districts.json loads the first time the map is zoomed in
//     that far (or a City View opens).
import { buildModel, placeDistricts } from "./model.js";
import { badgeOf } from "./districts.js";
import { createMapLayer } from "./mapLayer.js";
import { createBannerFocus } from "./bannerFocus.js";
import { render, goToSection } from "./screen.js";
import { destroyCityRender, resetCitySections } from "./navigation.js";
import { validCitySection } from "./sections.js";
import { normalizeCityCompareSet } from "./cityCompare.js";
import { icon } from "../../ui/icon.js";
import { esc } from "../../format.js";
import { beginSheetSwipe, cityEntryHash, cityEntryState, cityHashTarget, finishSheetSwipe, moveSheetSwipe, resourceRestore, validCameraParameter } from "./state.js";
import { compactDockWidth } from "../../app/layout.js";

const MODE = "city";
const CSS_HREF = new URL("../../../css/cityview.css", import.meta.url).href;

// The stylesheet, injected once; resolves when it has loaded (or after a short timeout), so a City View opened
// from a link on page load never shows unstyled.
function injectCss() {
  if (document.getElementById("cityview-css")) return Promise.resolve();
  const l = document.createElement("link");
  l.id = "cityview-css";
  l.rel = "stylesheet";
  l.href = CSS_HREF;
  const done = new Promise((resolve) => {
    l.onload = l.onerror = () => resolve();
    setTimeout(resolve, 1500);
  });
  document.head.appendChild(l);
  return done;
}

export async function install(app, { initialHash = location.hash, didNavigate = () => false } = {}) {
  let pendingEntry = didNavigate() ? null : cityEntryHash(initialHash);
  const cancelPendingEntry = () => { pendingEntry = null; };
  addEventListener("popstate", cancelPendingEntry);
  addEventListener("hashchange", cancelPendingEntry);
  try { await injectCss(); } finally {
    removeEventListener("popstate", cancelPendingEntry);
    removeEventListener("hashchange", cancelPendingEntry);
    if (didNavigate()) pendingEntry = null;
  }
  const banners = createBannerFocus(app);
  const layer = createMapLayer(app, { focusRect: banners.focusRect });
  const COMPARE_STORAGE = "cityview.compareSet";
  let initialCompareSet = "size";
  try { initialCompareSet = normalizeCityCompareSet(localStorage.getItem(COMPARE_STORAGE)); } catch { /* storage blocked */ }
  const cv = {
    city: null, model: null, dock: null, legend: null, highlight: null,
    pinned: -1, prevCam: null, fromPreview: false, restoreCam: true, exiting: false, resForced: false, timer: 0, fitEntry: true,
    section: null, sectionInHash: false, activeSection: "citizens", compareSet: initialCompareSet,
  };
  const origCityPanel = app.panels.city;
  let lastCtx = null;

  // --- the quick panel: keep it, add an "Open City View" button -------------------------------------------------
  function addOpenButton(city) {
    const panel = app.panels.element;
    const head = panel?.querySelector(".cp-head");
    if (!head || head.querySelector(".cv-open")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cv-open";
    b.innerHTML = `<span class="cv-open-ic" aria-hidden="true">${icon("layers", "▦", { size: 15 })}</span><span>打开 City View</span><span class="cv-open-go" aria-hidden="true">›</span>`;
    b.title = `打开${city.name}的 City View：位置、Natural Earth 人口、同类城市与待接入数据说明`;
    b.onclick = () => openCityView(city);
    head.appendChild(b);
    addDistrictsLink(panel, city);
  }

  // The quick panel links its industry/admin record to the corresponding City View section without conflating scopes.
  function addDistrictsLink(panel, city) {
    const sec = [...panel.querySelectorAll(".cp-section")].find((s) => /where (people|residents) work|NBS 行政区城市指标/i.test(s.querySelector("h3")?.textContent || ""));
    if (!sec || sec.querySelector(".cv-plink")) return;
    const p = document.createElement("p");
    p.className = "cv-plink";
    p.innerHTML = app.data.nation.country === "CN"
      ? `行政区指标与就业城区数据边界见 City View。<button type="button">城区章节 ›</button>`
      : `These are residents' industries (ACS). The metro's specialised districts, from jobs counted at employers (BLS QCEW), are in the City View. <button type="button">Districts ›</button>`;
    p.querySelector("button").onclick = () => openCityView(city, { section: "districts" });
    sec.appendChild(p);
  }
  app.panels.city = (city, ctx) => {
    lastCtx = ctx;
    if (app.mode === MODE) {
      app.panels.close(); // the City View replaces the quick panel while it is open
      show(city, { fit: cv.fitEntry });
      return;
    }
    origCityPanel(city, ctx);
    addOpenButton(city);
  };

  // The quick panel's callbacks, for when it was opened before this extension installed (a #city= link).
  const fallbackCtx = () => ({
    w: app.w, nation: app.data.nation, states: app.data.states, cities: app.data.cities,
    onClose: () => app.clearSelection(),
    onPedia: () => app.pedia?.open?.("Yields"),
    onState: (idx) => app.selectState(idx, { fly: true }),
    onCity: (c) => app.selectCity(c, { fly: true }),
  });

  function rememberCompareSet(value) {
    cv.compareSet = normalizeCityCompareSet(value);
    try { localStorage.setItem(COMPARE_STORAGE, cv.compareSet); } catch { /* storage blocked */ }
  }

  // Explicit section actions/deep links use section=<id>; ordinary City View URLs retain their Phase 5Z form.
  function openCityView(city, opts = {}) {
    if (!city) return;
    cv.section = validCitySection(opts.section);
    cv.sectionInHash = !!cv.section;
    if (app.mode === MODE) app.selectCity(city, { fly: false });
    else app.setMode(MODE, { id: city.id });
  }

  // --- showing a city -------------------------------------------------------------------------------------------
  function dockWidth() {
    const w = innerWidth;
    const fallback = w >= 1500 ? 470 : w >= 1100 ? 430 : Math.max(340, Math.round(w * 0.42));
    return compactDockWidth(w, innerHeight, fallback);
  }

  function show(city, { fit = true } = {}) {
    if (!city) return;
    const same = cv.city === city && cv.dock && !cv.dock.hidden;
    cv.city = city;
    const m = buildModel(app, city);
    m.cityList = app.data.cities;
    m.compareSet = cv.compareSet;
    m.landColor = layer.landColor;
    cv.model = m;
    layer.set(m); // a new model restarts the border animation
    banners.set(m);
    cv.pinned = -1;
    layer.focus(-1);

    cv.dock = app.ui.dock("right", { width: dockWidth(), label: `City View: ${city.name}` });
    if (!same) {
      render(cv.dock, m, {
        onClose: () => leave(true),
        onState: (idx) => { leave(false); app.selectState(idx, { fly: true }); },
        onPeer: (id) => openCityView(app.cityById.get(id), { section: cv.sectionInHash ? cv.activeSection : null }),
        onCompareSet: (set) => {
          rememberCompareSet(set);
          cv.sectionInHash = true;
          cv.activeSection = "compare";
          app.hash.update();
        },
        onSite: (s) => flyToSite(s),
        onSiteHover: (s) => layer.focus(s ? s.item.cell ?? -1 : cv.pinned),
        onPedia: () => {
          const section = cv.sectionInHash ? validCitySection(app.hash.value("section")) : null;
          if (section) goToSection(cv.dock, section);
          app.pedia?.open?.("Yields");
        },
        loadCounties: () => app.loadCounties(),
        loadData: (name) => app.loadData(name),
        onSection: (section) => {
          cv.activeSection = section;
          if (cv.sectionInHash && cv.city === city) app.hash.update();
        },
        onSectionNavigate: () => { cv.sectionInHash = true; app.hash.update(); },
        onDistricts: (list) => {
          if (cv.model !== m) return;
          placeDistricts(m, list);
          app.requestDraw();
        },
      });
      installSwipe(cv.dock);
    }
    if (cv.section) {
      goToSection(cv.dock, cv.section);
      cv.section = null;
    }

    cv.highlight = {
      cells: new Set(m.footprint),
      resources: new Set(m.sites.map((s) => s.index)),
      dimOthers: true,
      color: `rgb(${m.stateRGB.map((v) => v | 0).join(",")})`,
    };
    app.setHighlight(cv.highlight);
    updateLegend(m);
    // A camera applied by the core after the panel callback (notably URL "at") wins over the automatic fit.
    const flight = app.cam.flight;
    if (fit) queueMicrotask(() => { if (cv.model === m && app.cam.flight === flight) fitMetro(m); });
    app.hash.update();
    app.requestDraw();
    if (!cv.timer) startAnim();
    if (!same) {
      requestAnimationFrame(() => cv.dock?.querySelector(".cv-name")?.focus({ preventScroll: true }));
    }
  }

  function fitMetro(m) {
    const b = m.bbox;
    if (!b) return;
    const R = app.w.grid.R;
    const mobile = app.isMobile();
    // Room for the city banner above, the lens dock below and the legend at the top left.
    app.fitBounds(b.x0, b.y0, b.x1, b.y1, {
      padTop: mobile ? 72 : 84, padBottom: mobile ? 16 : 86, padLeft: mobile ? 16 : 60, padRight: mobile ? 16 : 40,
      maxScale: 90 / R, ms: 850,
    });
  }

  function flyToSite(s) {
    const it = s.item;
    const g = app.w.grid;
    const x = it.cell != null ? g.cx(it.cell) : it.x, y = it.cell != null ? g.cy(it.cell) : it.y;
    app.flyTo(x, y, Math.max(app.cam.scale, 70 / g.R), 700);
    cv.pinned = it.cell ?? -1;
    layer.focus(cv.pinned);
  }

  // --- map legend (schematic note) --------------------------------------------------------------------------------
  // One line (swatch · NAME · N hexes · ⓘ); the ⓘ opens the key and the note on the schematic districts. On
  // desktop the "districts are schematic" line stays visible while folded; on phones only the one line shows.
  const LEGEND_KEY = "cityview.legendOpen";
  let legendOpen = null; // null: not chosen by the viewer yet
  try {
    const v = localStorage.getItem(LEGEND_KEY);
    if (v === "1" || v === "0") legendOpen = v === "1";
  } catch { /* storage blocked */ }

  function updateLegend(m) {
    if (!cv.legend) {
      cv.legend = document.createElement("div");
      cv.legend.className = "panel cv-maplegend";
      cv.legend.setAttribute("role", "note");
      cv.legend.addEventListener("click", (e) => {
        if (!e.target.closest(".cv-ml-i")) return;
        legendOpen = !cv.legend.classList.contains("open");
        try { localStorage.setItem(LEGEND_KEY, legendOpen ? "1" : "0"); } catch { /* storage blocked */ }
        setLegendOpen(legendOpen);
      });
      document.body.appendChild(cv.legend);
    }
    const col = `rgb(${m.stateRGB.map((v) => v | 0).join(",")})`;
    const n = m.footprint.length;
    cv.legend.setAttribute("aria-label", `${m.city.name} metro on the map`);
    if (m.nation.country === "CN") {
      cv.legend.innerHTML = `<div class="cv-ml-t"><i class="cv-ml-sw" style="--sc:${col}"></i><b>${esc(m.city.name)}</b><span class="cv-ml-k">· ${n} 个锚点</span></div><div class="cv-ml-sch">位置来自 Natural Earth；城区与居民结构待接入</div>`;
    } else {
      cv.legend.innerHTML = `
      <div class="cv-ml-t"><i class="cv-ml-sw" style="--sc:${col}"></i><b title="${esc(m.city.full || m.city.name)}">${esc(m.city.name)}</b><span class="cv-ml-k">· ${n} hex${n === 1 ? "" : "es"}</span><button type="button" class="cv-ml-i" aria-controls="cv-ml-body" title="Map key">i</button></div>
      <div class="cv-ml-sch">${icon("layers", "▦", { size: 11 })}District positions are schematic</div>
      <div class="cv-ml-body" id="cv-ml-body">
        <div class="cv-ml-r"><span class="cv-ml-pill">${icon("pop", "👥", { size: 11 })}≈</span>residents per hex <small>(density × area)</small></div>
        <div class="cv-ml-r"><span class="cv-ml-pill">${icon("l-developed", "▦", { size: 11 })}%</span>main land use</div>
        <div class="cv-ml-r"><span class="cv-ml-hex" aria-hidden="true"></span>districts: real specialisations <small>(BLS QCEW)</small></div>
        <p class="cv-ml-n">The districts are real (industries with a high share of the metro's jobs), but their positions are schematic: they are not where the jobs are.</p>
      </div>`;
    }
    setLegendOpen(legendOpen ?? false);
  }
  function setLegendOpen(open) {
    if (!cv.legend) return;
    cv.legend.classList.toggle("open", open);
    const b = cv.legend.querySelector(".cv-ml-i");
    if (b) {
      b.setAttribute("aria-expanded", open ? "true" : "false");
      b.setAttribute("aria-label", open ? "Hide the map key" : "Show the map key");
    }
  }

  // --- swipe the bottom sheet down to close (phones) ----------------------------------------------------------------
  function installSwipe(el) {
    if (el._cvSwipe) return;
    el._cvSwipe = true;
    let st = null;
    const reset = () => {
      st = null;
      el.classList.remove("cv-dragging");
      el.style.transform = "";
    };
    el._cvSwipeReset = reset;
    el.addEventListener("pointerdown", (e) => {
      const fromHead = e.target.closest(".cv-grip, .cv-head");
      st = beginSheetSwipe({
        pointerType: e.pointerType, mobile: app.isMobile(), dock: el.classList.contains("cv-dock"), head: !!fromHead,
        scrollTop: el.scrollTop, control: !!e.target.closest("button, a, input, textarea, select, summary, [contenteditable=true]"),
        pointerId: e.pointerId, clientY: e.clientY, active: !!st,
      }) || st;
    });
    el.addEventListener("pointermove", (e) => {
      const next = moveSheetSwipe(st, { pointerId: e.pointerId, clientY: e.clientY, scrollTop: el.scrollTop });
      if (!next) return;
      st = next.state;
      el.classList.toggle("cv-dragging", next.dragging);
      el.style.transform = next.dragging ? `translateY(${st.dy}px)` : "";
    });
    const end = (e, cancelled = false) => {
      const result = finishSheetSwipe(st, { pointerId: e.pointerId, cancelled });
      if (!result) return;
      reset();
      if (result.close && app.mode === MODE) leave(true);
    };
    el.addEventListener("pointerup", (e) => end(e));
    el.addEventListener("pointercancel", (e) => end(e, true));
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" && e.target.closest("button, a, input, textarea, select, [contenteditable=true]")) e.stopPropagation();
    });
  }

  // --- animation (the border's glow and marching line) -------------------------------------------------------------
  function startAnim() {
    stopAnim();
    if (!layer.animates()) return;
    // The layer settles on a still frame a few seconds after a city opens: draw that frame, then stop.
    cv.timer = setInterval(() => {
      if (!document.hidden) app.requestDraw();
      if (!layer.animates()) stopAnim();
    }, 40);
  }
  function stopAnim() {
    clearInterval(cv.timer);
    cv.timer = 0;
  }

  // The hover tooltip says "Click to open the city"; inside the City View that is wrong for the open city (it is
  // already open: the line goes) and for its neighbours (a click switches the view). The tooltip belongs to the
  // core, so this rewrites its line after the core has drawn it.
  let hoverCity = null;
  app.on("hover", (h) => { hoverCity = h?.city || null; });
  const tipObserver = new MutationObserver(() => {
    if (app.mode !== MODE || !cv.city) return;
    const tip = document.getElementById("tooltip");
    if (!tip) return;
    for (const s of tip.querySelectorAll("span.muted")) {
      const chineseCity = hoverCity && app.data.nation.country === "CN" && s.textContent.startsWith("点击查看");
      if (s.textContent !== "Click to open the city" && !chineseCity) continue;
      if (hoverCity === cv.city) {
        const br = s.previousSibling;
        if (br && br.nodeName === "BR") br.remove();
        s.remove();
      } else {
        s.textContent = app.data.nation.country === "CN" ? "点击切换 City View" : "Click to open its City View";
      }
    }
  });

  // --- the mode ---------------------------------------------------------------------------------------------------
  function leave(restoreCam) {
    if (app.mode !== MODE) return;
    cv.restoreCam = restoreCam;
    app.setMode(null);
  }

  app.registerMode(MODE, {
    enter(p) {
      const city = (p?.id && app.cityById.get(String(p.id))) || app.state.selectedCity;
      if (!city) {
        queueMicrotask(() => app.mode === MODE && app.setMode(null));
        return;
      }
      const entry = cityEntryState({
        camera: app.cam, selectedCity: app.state.selectedCity, city,
        quickPanelOpen: !!app.panels.element && !app.panels.element.hidden,
        resourcesAvailable: !!app.w.resources, showResources: app.state.showResources,
      });
      cv.prevCam = entry.prevCam;
      cv.fromPreview = entry.fromPreview;
      cv.resForced = entry.forceResources;
      cv.restoreCam = true;
      cv.city = null;
      cv.fitEntry = !p?.explicitCamera;
      const explicitCamera = p?.explicitCamera ? (app.cam.flight
        ? { x: app.cam.flight.x1, y: app.cam.flight.y1, scale: app.cam.flight.s1 }
        : { ...entry.prevCam }) : null;
      document.body.classList.add("cv-on");
      if (entry.forceResources) app.setShowResources(true);
      if (app.state.selectedCity !== city) app.selectCity(city, { fly: false }); // → app.panels.city → show()
      else {
        app.panels.close();
        show(city, { fit: cv.fitEntry });
      }
      cv.fitEntry = true;
      if (explicitCamera) queueMicrotask(() => {
        if (app.mode !== MODE || cv.city !== city) return;
        app.cam.stop();
        app.cam.x = explicitCamera.x;
        app.cam.y = explicitCamera.y;
        app.cam.scale = explicitCamera.scale;
        app.cam.clamp();
        app.hash.update();
        app.requestDraw();
      });
      startAnim();
      const tip = document.getElementById("tooltip");
      if (tip) tipObserver.observe(tip, { childList: true, subtree: true, characterData: true });
    },
    exit() {
      cv.exiting = true;
      try {
        stopAnim();
        const city = cv.city;
        cv.city = null;
        cv.model = null;
        layer.set(null);
        banners.set(null);
        tipObserver.disconnect();
        if (cv.dock) {
          destroyCityRender(cv.dock);
          cv.dock._cvSwipeReset?.();
          cv.dock.classList.remove("cv-dock");
          cv.dock.onscroll = null;
        }
        app.ui.undock("right");
        cv.dock = null;
        cv.section = null;
        cv.sectionInHash = false;
        cv.activeSection = "citizens";
        cv.legend?.remove();
        cv.legend = null;
        document.body.classList.remove("cv-on");
        if (app.state.highlight === cv.highlight) app.setHighlight(null);
        cv.highlight = null;
        const restore = resourceRestore(cv.resForced, app.state.showResources);
        cv.resForced = false;
        if (restore != null) app.setShowResources(restore);
        if (cv.restoreCam && cv.prevCam) {
          const p = cv.prevCam;
          app.cam.flyTo(p.x, p.y, p.scale, 700);
          app.requestDraw();
        }
        cv.prevCam = null;
        // Back to where we came from: the quick panel if it was open, else nothing selected.
        if (city && app.state.selectedCity === city) {
          if (cv.fromPreview) {
            origCityPanel(city, lastCtx || fallbackCtx());
            addOpenButton(city);
            if (cv.restoreCam) app.panels.element.querySelector(".cv-open")?.focus({ preventScroll: true });
          } else {
            app.clearSelection();
            document.getElementById("map")?.focus({ preventScroll: true });
          }
        }
      } finally {
        cv.exiting = false;
      }
    },
  });

  // The selection moved elsewhere (a state, nothing, Back in the browser): leave without flying back.
  app.on("select", (sel) => {
    if (app.mode !== MODE || cv.exiting) return;
    if (sel?.kind === "city") return; // app.panels.city already switched the view
    cv.restoreCam = false;
    app.setMode(null);
  });

  // Map clicks: a city opens (or switches) the City View; inside the metro clicks stay in it; a click outside
  // closes it.
  app.on("mapclick", (e) => {
    if (app.mode && app.mode !== MODE) return false; // another extension's mode owns the clicks
    if (app.mode !== MODE) {
      if (e.city) {
        openCityView(e.city);
        return true;
      }
      return false;
    }
    const m = cv.model;
    if (e.resource && m) {
      const s = m.sites.find((x) => x.item === e.resource || (x.item.id != null && x.item.id === e.resource.id));
      if (s) {
        cv.pinned = s.item.cell ?? -1;
        layer.focus(cv.pinned);
        goToSection(cv.dock, "resources");
        const row = cv.dock?.querySelector(`[data-resource-index="${s.index}"]`) || cv.dock?.querySelector(`[data-site="${m.sites.indexOf(s)}"]`);
        cv.dock?.querySelectorAll("[data-site][aria-current]").forEach((item) => item.removeAttribute("aria-current"));
        row?.setAttribute("aria-current", "true");
        row?.scrollIntoView({ block: "center", behavior: "smooth" });
        row?.focus({ preventScroll: true });
        row?.classList.add("flash");
        setTimeout(() => row?.classList.remove("flash"), 1200);
        return true;
      }
    }
    if (e.city) {
      if (e.city !== cv.city) openCityView(e.city);
      return true;
    }
    if (m && m.mask.has(e.cell)) return true;
    // Outside the metro: the click only closes the City View (the camera stays where the user is looking).
    cv.restoreCam = false;
    app.setMode(null);
    return true;
  });

  // URL: #city=<id>&view=city with optional section=<id>
  app.hash.register("view", {
    get: () => (app.mode === MODE && cv.city ? "city" : null),
    set(v) {
      const city = cityHashTarget(v, app.state.selectedCity);
      if (v === "city") {
        if (!city) return;
        const explicitCamera = validCameraParameter(app.hash.value("at"));
        if (app.mode !== MODE) app.setMode(MODE, { id: city.id, explicitCamera });
        else if (cv.city !== city) show(city, { fit: !explicitCamera });
      } else if (app.mode === MODE) {
        cv.restoreCam = false; // the URL's own camera ("at") wins
        app.setMode(null);
      }
    },
  });
  app.hash.register("section", {
    get: () => (app.mode === MODE && cv.city && cv.sectionInHash ? validCitySection(cv.activeSection) : null),
    set(value) {
      cv.section = validCitySection(value);
      cv.sectionInHash = !!cv.section;
      if (app.mode === MODE && cv.city && cv.dock) {
        if (cv.section) goToSection(cv.dock, cv.section);
        else resetCitySections(cv.dock);
      }
      app.hash.update();
    },
  });
  app.hash.register("compare", {
    get: () => (app.mode === MODE && cv.city && cv.sectionInHash && cv.activeSection === "compare" ? cv.compareSet : null),
    set(value) {
      if (value == null) return;
      rememberCompareSet(value);
      if (cv.model) cv.model.compareSet = cv.compareSet;
      cv.dock?._cvCompareSet?.(cv.compareSet);
      app.hash.update();
    },
  });
  queueMicrotask(() => {
    const request = pendingEntry;
    pendingEntry = null;
    if (request && app.mode !== MODE && app.state.selectedCity?.id === request.city) {
      cv.section = request.section || null;
      cv.sectionInHash = !!cv.section;
      if (request.compare) rememberCompareSet(request.compare);
      app.setMode(MODE, { id: request.city, explicitCamera: request.explicitCamera });
    }
  });

  // A dock-width change on resize (desktop) keeps the dock proportionate.
  let rz = 0;
  addEventListener("resize", () => {
    cv.dock?._cvSwipeReset?.();
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (app.mode === MODE && cv.dock && !app.isMobile()) app.ui.dock("right", { width: dockWidth(), label: `City View: ${cv.city?.name || ""}` });
    }, 150);
  });

  // If the quick panel is already showing a city (a #city= link opened before we installed), add the button.
  if (app.state.selectedCity && app.panels.element && !app.panels.element.hidden && app.panels.element.dataset.kind === "city") {
    addOpenButton(app.state.selectedCity);
  }

  // --- city-type badges on the map banners ------------------------------------------------------------------------
  // render/banners.js draws a badge on banners that show their yield row (zoomed in) when app.state.cityBadges
  // (Map id → {label, color}) has one. districts.json is big, so it loads only once the map is zoomed in that far.
  const BADGE_RPX = 24; // banners.js shows yield rows above this hex radius
  function setBadges(dd) {
    if (!dd?.cities) return;
    const map = new Map();
    for (const c of app.data.cities) {
      const b = badgeOf(dd, c.id);
      if (b?.district) map.set(c.id, { label: b.label, color: b.color });
    }
    app.state.cityBadges = map;
    app.requestDraw();
  }
  const wantBadges = (Rpx) => {
    if (Rpx > BADGE_RPX && app.data.districts === undefined) app.loadData("districts").catch(() => {});
  };
  app.on("data", (e) => { if (e?.name === "districts") setBadges(e.data); });
  app.on("camera", (e) => wantBadges(e?.Rpx ?? 0));
  if (app.data.districts) setBadges(app.data.districts);
  else wantBadges(app.w.grid.R * app.cam.scale);

  app.cityView = { open: openCityView, close: () => leave(true), get city() { return cv.city; }, get model() { return cv.model; } };
}

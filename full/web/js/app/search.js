// Top-bar search over cities and states: prefix matches first, then word-prefix, then substring; ties by population.
import { esc, popShort } from "../format.js";
import { icon } from "../ui/icon.js";
import {
  activeDescendant, adminEntry, buildSearchEntries, rankSearchEntries, searchPopulationText, selectionPayload, wrapSelection,
} from "./searchCore.js";

/**
 * opts: {cities, states (list of {name, abbr, population?}), onPick({kind:'city'|'state', city?, index?})}
 */
export function initSearch(opts) {
  const input = document.getElementById("search-input");
  const box = document.getElementById("search-results");
  if (!input || !box) return { focus() {}, close() {}, get isOpen() { return false; } };
  // The full placeholder only fits the wide search box; narrower ones say just "Search".
  const narrow = matchMedia("(max-width: 1120px)");
  const setPlaceholder = () => (input.placeholder = narrow.matches ? "搜索" : "搜索省份、城市与地级/县级几何");
  setPlaceholder();
  narrow.addEventListener?.("change", setPlaceholder);

  const entries = buildSearchEntries(opts);
  const adminEntries = [];
  function setAdminAreas(rows) {
    adminEntries.splice(0, adminEntries.length, ...(rows || []).map(adminEntry));
  }

  let adminState = "idle", adminPromise = null, pendingEnter = null;
  let results = [];
  let sel = -1;
  const query = (value) => rankSearchEntries([...entries, ...adminEntries], value);

  function ensureAdminAreas() {
    if (adminPromise || typeof opts.loadAdminAreas !== "function") return adminPromise;
    adminState = "loading";
    adminPromise = Promise.resolve().then(() => opts.loadAdminAreas()).then((data) => {
      adminState = data ? "ready" : "unavailable";
      if (input.value.trim() && (document.activeElement === input || !box.hidden)) {
        results = query(input.value);
        sel = results.length ? 0 : -1;
        render();
      }
      if (pendingEnter) {
        const pending = pendingEnter;
        pendingEnter = null;
        if (pending.query === input.value && document.activeElement === input && !box.hidden) {
          results = query(input.value);
          if (results.length) choose(0);
          else render();
        }
      }
      return data;
    }).catch(() => {
      adminState = "failed";
      pendingEnter = null;
      results = query(input.value);
      render();
      return null;
    });
    return adminPromise;
  }

  function position() {
    const r = input.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 320), window.innerWidth - 16);
    box.style.top = r.bottom + 6 + "px";
    box.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left)) + "px";
    box.style.width = width + "px";
  }

  function syncActive() {
    box.querySelectorAll(".sr-item").forEach((option, i) => {
      option.classList.toggle("sel", i === sel);
      option.setAttribute("aria-selected", String(i === sel));
    });
    const active = activeDescendant(sel);
    if (active) input.setAttribute("aria-activedescendant", active);
    else input.removeAttribute("aria-activedescendant");
  }

  function render() {
    const status = adminState === "loading" && input.value.trim() ? `<div class="sr-empty sr-status" role="status">正在按需加载地级/县级几何…</div>`
      : adminState === "unavailable" && input.value.trim() ? `<div class="sr-empty sr-status" role="status">admin_areas.json 不可用；省份与城市搜索仍可用</div>`
        : adminState === "failed" && input.value.trim() ? `<div class="sr-empty sr-status" role="status" data-admin-error>admin_areas.json 加载失败；省份与城市搜索仍可用</div>` : "";
    if (!results.length) {
      box.innerHTML = input.value.trim() ? `${adminState === "loading" ? "" : `<div class="sr-empty">没有匹配“${esc(input.value.trim())}”的省份、城市或已接入地级/县级几何</div>`}${status}` : "";
      box.hidden = !input.value.trim();
      input.setAttribute("aria-expanded", String(!box.hidden));
      input.removeAttribute("aria-activedescendant");
      if (!box.hidden) position();
      return;
    }
    box.innerHTML = results
      .map((e, i) => `<div class="sr-item ${i === sel ? "sel" : ""}" role="option" id="sr-${i}" aria-selected="${i === sel}" data-i="${i}" data-entity-key="${esc(e.key)}">
        <span class="sr-ic">${e.kind === "state" ? icon("terrain", "🗺️", { size: 16 }) : icon("pop", "🏙️", { size: 16 })}</span>
        <span class="sr-main"><b>${esc(e.label)}</b><span class="sr-sub">${esc(e.sub)}</span></span>
        <span class="sr-pop">${searchPopulationText(e.pop, popShort)}</span></div>`)
      .join("") + status;
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
    syncActive();
    position();
  }

  function choose(i) {
    const payload = selectionPayload(results[i]);
    if (!payload) return;
    close();
    input.value = "";
    input.blur();
    opts.onPick(payload);
  }

  function close() {
    pendingEnter = null;
    box.hidden = true;
    results = [];
    sel = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  input.addEventListener("input", () => {
    pendingEnter = null;
    if (input.value.trim()) ensureAdminAreas();
    results = query(input.value);
    sel = results.length ? 0 : -1;
    render();
  });
  input.addEventListener("focus", () => {
    if (input.value.trim()) {
      results = query(input.value);
      sel = results.length ? 0 : -1;
      render();
    }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!results.length) return;
      sel = wrapSelection(sel, e.key === "ArrowDown" ? 1 : -1, results.length);
      render();
      box.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Before the first admin response there may be a same-named city; defer the choice so 南京市
      // and exact adcode searches retain their established administrative-geometry behaviour.
      if (adminState === "loading") { pendingEnter = { query: input.value }; render(); return; }
      if (results.length) choose(Math.max(0, sel));
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (!box.hidden && input.value) { input.value = ""; close(); }
      else { close(); input.blur(); }
    }
  });
  input.addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement !== input) close();
  }, 150));
  box.addEventListener("pointerdown", (e) => e.preventDefault()); // keep focus in the input
  box.addEventListener("click", (e) => {
    const it = e.target.closest(".sr-item");
    if (it) choose(+it.dataset.i);
  });
  box.addEventListener("pointermove", (e) => {
    const it = e.target.closest(".sr-item");
    if (it && +it.dataset.i !== sel) {
      sel = +it.dataset.i;
      syncActive();
    }
  });
  window.addEventListener("resize", () => !box.hidden && position());

  return {
    setAdminAreas,
    focus() {
      input.focus();
      input.select();
    },
    close() {
      close();
      input.blur();
    },
    query,
    get adminState() { return adminState; },
    get isOpen() { return document.activeElement === input || !box.hidden; },
  };
}

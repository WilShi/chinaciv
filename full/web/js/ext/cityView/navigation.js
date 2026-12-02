import { asyncHostIsCurrent, createAlignmentLifecycle, scrollSpyIndex, sectionScrollTop, visibleTabScrollLeft } from "./sections.js";

const controllers = new WeakMap();
const generations = new WeakMap();

export function beginCityRender(el) {
  controllers.get(el)?.destroy();
  const generation = (generations.get(el) || 0) + 1;
  generations.set(el, generation);
  return generation;
}

export function currentCityHost(el, generation, host) {
  return asyncHostIsCurrent(host, generation, generations.get(el));
}

export function destroyCityRender(el) {
  if (!el) return;
  controllers.get(el)?.destroy();
  generations.set(el, (generations.get(el) || 0) + 1);
}

export function mountSectionNavigation(el, { label = "City View sections", onActive = () => {}, onNavigate = () => {} } = {}) {
  controllers.get(el)?.destroy();
  const nav = el.querySelector(".cv-tabs");
  const tabs = [...el.querySelectorAll("[data-tab]")];
  const sections = tabs.map((tab) => el.querySelector(`[data-sec="${tab.dataset.tab}"]`));
  if (!nav || !tabs.length || sections.some((section) => !section)) return null;
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", label);
  tabs.forEach((tab, index) => {
    const section = sections[index];
    const heading = section.querySelector("h3");
    section.id ||= `cv-${tab.dataset.tab}`;
    if (heading) {
      heading.id ||= `cv-h-${tab.dataset.tab}`;
      section.setAttribute("aria-labelledby", heading.id);
    }
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
    tab.setAttribute("aria-controls", section.id);
  });

  let active = -1;
  let alignCleanup = null;
  let preferredIndex = null;
  let expectedScrollTop = null;
  let destroyed = false;
  const stopAlign = () => { alignCleanup?.(); alignCleanup = null; };
  const spy = () => {
    if (destroyed) return;
    let index = scrollSpyIndex({
      scrollTop: el.scrollTop, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight,
      navHeight: nav.offsetHeight, sectionOffsets: sections.map((section) => section.offsetTop),
    });
    if (preferredIndex != null) {
      if (Math.abs(el.scrollTop - expectedScrollTop) <= 2) index = preferredIndex;
      else { preferredIndex = null; expectedScrollTop = null; }
    }
    if (index < 0 || index === active) return;
    active = index;
    tabs.forEach((tab, k) => {
      const selected = k === active;
      tab.classList.toggle("on", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) tab.setAttribute("aria-current", "location");
      else tab.removeAttribute("aria-current");
    });
    const tab = tabs[active];
    nav.scrollLeft = visibleTabScrollLeft({
      tabLeft: tab.offsetLeft, tabWidth: tab.offsetWidth, navScrollLeft: nav.scrollLeft,
      navClientWidth: nav.clientWidth, navScrollWidth: nav.scrollWidth,
    });
    onActive(tabs[active].dataset.tab);
  };
  const goTo = (id, { navigate = true } = {}) => {
    const index = tabs.findIndex((tab) => tab.dataset.tab === id);
    if (index < 0 || destroyed) return false;
    stopAlign();
    if (navigate) onNavigate(id);
    const section = sections[index];
    preferredIndex = index;
    const align = () => {
      if (destroyed || !section.isConnected) return;
      expectedScrollTop = sectionScrollTop({
        sectionOffset: section.offsetTop, navHeight: nav.offsetHeight,
        scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
      });
      el.scrollTo({ top: expectedScrollTop, behavior: "auto" });
      spy();
    };
    align();
    let stop = null;
    stop = createAlignmentLifecycle({
      align: () => align(),
      observe(callback) {
        if (typeof ResizeObserver !== "function") return null;
        const observer = new ResizeObserver(() => {
          if (!section.isConnected) stop?.();
          else callback();
        });
        observer.observe(el);
        [...el.children].forEach((child) => observer.observe(child));
        return () => observer.disconnect();
      },
      addIntervention: (type, listener) => el.addEventListener(type, listener, { passive: true }),
      removeIntervention: (type, listener) => el.removeEventListener(type, listener),
      schedule: (listener) => setTimeout(listener, 4000),
      cancel: clearTimeout,
    });
    alignCleanup = () => { stop(); if (alignCleanup) alignCleanup = null; };
    return true;
  };
  const keydown = (event) => {
    const tab = event.target.closest("[data-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const current = tabs.indexOf(tab);
    const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabs[index].focus({ preventScroll: true });
    goTo(tabs[index].dataset.tab);
  };
  tabs.forEach((tab) => {
    tab.onclick = () => goTo(tab.dataset.tab);
  });
  nav.addEventListener("keydown", keydown);
  const resize = () => {
    if (active >= 0) goTo(tabs[active].dataset.tab, { navigate: false });
  };
  addEventListener("resize", resize);
  el.onscroll = spy;
  const controller = {
    goTo,
    reset() { stopAlign(); preferredIndex = null; expectedScrollTop = null; el.scrollTo({ top: 0, behavior: "auto" }); spy(); },
    get active() { return tabs[active]?.dataset.tab || null; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopAlign();
      nav.removeEventListener("keydown", keydown);
      removeEventListener("resize", resize);
      if (el.onscroll === spy) el.onscroll = null;
      if (controllers.get(el) === controller) controllers.delete(el);
    },
  };
  controllers.set(el, controller);
  spy();
  return controller;
}

export function goToCitySection(el, id) {
  return controllers.get(el)?.goTo(id) || false;
}

export function resetCitySections(el) {
  controllers.get(el)?.reset();
}

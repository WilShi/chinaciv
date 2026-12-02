// Shareable URL state:  #lens=income&city=35620&state=06&at=x,y,zoom
//   at = map-km centre (rounded) and zoom as log2(scale / home-fit scale), so a link frames the same area on any screen.
// Lens or selection changes push a history entry (so Back undoes them); camera moves replace the current one.

const DEBOUNCE_MS = 350;

export function parseCamera(value) {
  if (value == null) return null;
  const parts = String(value).split(",");
  if (parts.length !== 3 || parts.some((part) => !part.trim())) return null;
  const at = parts.map(Number);
  return at.every(Number.isFinite) ? at : null;
}

export function parseLensBand(value) {
  if (value == null) return null;
  const parts = String(value).split(",");
  if (parts.length !== 2 || parts.some((part) => !part.trim())) return null;
  const band = parts.map((part) => part === "-Infinity" ? -Infinity : part === "Infinity" ? Infinity : Number(part));
  if (band.some((v) => Number.isNaN(v)) || band[0] === Infinity || band[1] === -Infinity || band[0] > band[1]) return null;
  return band;
}

export function formatLensBand(band) {
  if (!Array.isArray(band)) return null;
  const valid = parseLensBand(band.map(String).join(","));
  return valid ? valid.map(String).join(",") : null;
}

export function parseHash(hash) {
  const p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  return { lens: p.get("lens") || null, city: p.get("city") || null, state: p.get("state") || null, at: parseCamera(p.get("at")) };
}

export function formatHash(o) {
  const parts = [];
  if (o.lens) parts.push(`lens=${encodeURIComponent(o.lens)}`);
  if (o.city) parts.push(`city=${encodeURIComponent(o.city)}`);
  if (o.state) parts.push(`state=${encodeURIComponent(o.state)}`);
  const at = parseCamera(Array.isArray(o.at) ? o.at.join(",") : null);
  if (at) parts.push(`at=${Math.round(at[0])},${Math.round(at[1])},${at[2].toFixed(2).replace(/\.?0+$/, "") || "0"}`);
  return parts.length ? "#" + parts.join("&") : "";
}

const sig = (o) => `${o.lens || ""}|${o.city || ""}|${o.state || ""}`;

/**
 * opts: {read() → {lens, city, state, at}, apply(parsed, {initial}), busy() → true while the camera is animating}
 * Returns {schedule(), applyCurrent(initial), flush()}.
 */
export function initUrlState(opts) {
  let timer = 0;
  let lastWritten = location.hash;
  let entrySig = sig(parseHash(location.hash));
  let applying = false;

  function write(force = false) {
    timer = 0;
    if (applying) return;
    if (!force && opts.busy?.()) return schedule(); // wait for the camera to settle
    const o = opts.read();
    const hash = formatHash(o);
    if (hash === location.hash || (!hash && !location.hash)) {
      lastWritten = location.hash;
      return;
    }
    const url = location.pathname + location.search + (hash || "");
    const s = sig(o);
    try {
      if (s !== entrySig) history.pushState(null, "", url);
      else history.replaceState(null, "", url);
    } catch {
      /* some sandboxes forbid history writes: the app still works, the link just doesn't update */
    }
    entrySig = s;
    lastWritten = location.hash;
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => write(), DEBOUNCE_MS);
  }

  function applyCurrent(initial = false) {
    const parsed = parseHash(location.hash);
    applying = true;
    try {
      opts.apply(parsed, { initial });
    } finally {
      applying = false;
    }
    entrySig = sig(parsed);
    lastWritten = location.hash;
  }

  const onNav = () => {
    if (location.hash === lastWritten) return;
    clearTimeout(timer);
    applyCurrent(false);
  };
  window.addEventListener("popstate", onNav);
  window.addEventListener("hashchange", onNav);

  return {
    schedule,
    applyCurrent,
    flush() {
      clearTimeout(timer);
      write(true);
    },
  };
}

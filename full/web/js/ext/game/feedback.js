// Local, optional feedback: synthesized sound only after explicit opt-in, plus reduced-motion helpers.
export function effectProgress(start, duration, now) {
  if (!Number.isFinite(start) || !Number.isFinite(now) || duration <= 0) return 1;
  return Math.max(0, Math.min(1, (now - start) / duration));
}
export function soundEnabled(storage, key = "chinaciv.game.sound") {
  try { return storage?.getItem(key) === "1"; } catch { return false; }
}
export const SOUND_PATTERNS = Object.freeze({
  move: [[240, 0, 0.06]], build: [[420, 0, 0.08], [560, 0.07, 0.1]],
  combat: [[130, 0, 0.12], [90, 0.09, 0.15]], peace: [[440, 0, 0.1], [660, 0.1, 0.14]],
  victory: [[392, 0, 0.16], [494, 0.14, 0.16], [587, 0.28, 0.25]],
});
export function createFeedback({ storage = globalThis.localStorage, media = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") } = {}) {
  let enabled = soundEnabled(storage), context = null;
  const reduced = () => !!media?.matches;
  function setEnabled(value) {
    enabled = !!value;
    try { storage?.setItem("chinaciv.game.sound", enabled ? "1" : "0"); } catch { /* private storage */ }
    return enabled;
  }
  function play(kind) {
    if (!enabled || !globalThis.AudioContext && !globalThis.webkitAudioContext) return false;
    try {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      context ||= new Ctor();
      if (context.state === "suspended") context.resume().catch(() => {});
      for (const [frequency, delay, duration] of SOUND_PATTERNS[kind] || SOUND_PATTERNS.move) {
        const osc = context.createOscillator(), gain = context.createGain(), at = context.currentTime + delay;
        osc.type = kind === "combat" ? "sawtooth" : "sine";
        osc.frequency.setValueAtTime(frequency, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.06, at + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        osc.connect(gain); gain.connect(context.destination);
        osc.start(at); osc.stop(at + duration + 0.02);
      }
      return true;
    } catch { return false; }
  }
  return {
    get enabled() { return enabled; },
    get reducedMotion() { return reduced(); },
    toggle() { return setEnabled(!enabled); },
    setEnabled, play,
    effect(events, now = performance.now()) {
      if (reduced()) return null;
      const priority = ["victory", "cityCaptured", "cityDamaged", "unitDamaged", "buildingBuilt", "unitBuilt", "move"];
      const e = priority.map((type) => events.find((x) => x.type === type)).find(Boolean);
      return e ? { type: e.type, cell: e.cell ?? e.to ?? null, start: now, duration: e.type === "victory" ? 1600 : 850 } : null;
    },
    dispose() { context?.close().catch(() => {}); context = null; },
  };
}

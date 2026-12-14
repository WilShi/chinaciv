// Optional original ambient tones for the history mode. No recording, no claim of historical music.
export function createAmbience({ storage = globalThis.localStorage } = {}) {
  let ctx = null, timer = 0, master = null, enabled = false;
  try { enabled = storage?.getItem("chinaciv.history.music") === "1"; } catch { enabled = false; }
  function stop() {
    if (timer) clearInterval(timer); timer = 0;
    if (master) { master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08); }
    if (ctx) { ctx.close().catch(() => {}); ctx = null; master = null; }
  }
  function start() {
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return false;
    try {
      ctx = new Ctor(); master = ctx.createGain(); master.gain.value = 0.012; master.connect(ctx.destination);
      const notes = [220, 261.63, 293.66, 329.63, 392], play = () => {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), at = ctx.currentTime;
        const frequency = notes[Math.floor(at * 1.3) % notes.length];
        osc.type = "sine"; osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.35, at + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
        osc.connect(gain); gain.connect(master); osc.start(at); osc.stop(at + 1.2);
      };
      play(); timer = setInterval(play, 1300); return true;
    } catch { stop(); return false; }
  }
  return {
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      try { storage?.setItem("chinaciv.history.music", enabled ? "1" : "0"); } catch { /* storage blocked */ }
      if (enabled) { if (!start()) enabled = false; } else stop();
      return enabled;
    },
    stop,
  };
}

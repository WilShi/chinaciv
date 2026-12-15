// History literature reading: explicit user-initiated speech with per-line highlighting.
// The visible original text is never changed; pronunciation hints affect only the spoken copy.
export function spokenText(work) {
  let text = work.text;
  for (const [from, to] of Object.entries(work.reading?.homophones || {})) {
    text = text.split(from).join(to);
  }
  return text;
}
export function createSpeech({ synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance } = {}) {
  let queue = [], index = 0, active = null, state = "idle";
  const supported = () => !!synth && !!Utterance;
  function stop() { queue = []; active = null; state = "idle"; synth?.cancel?.(); }
  function next() {
    if (index >= queue.length) { active = null; state = "idle"; return; }
    const item = queue[index], utter = new Utterance(item.text);
    active = utter;
    utter.lang = item.lang || "zh-CN"; utter.rate = item.rate || 0.86;
    utter.onend = () => { if (active !== utter) return; index++; item.onLine?.(index); next(); };
    utter.onerror = (event) => { if (active !== utter) return; if (event.error !== "canceled" && event.error !== "interrupted") { state = "error"; item.onError?.(event.error || "speech-failed"); } };
    synth.speak(utter);
  }
  return {
    get state() { return state; },
    supported,
    speak(work, { onLine, onError, rate } = {}) {
      if (!supported()) { onError?.("unsupported"); return false; }
      stop();
      const lines = spokenText(work).split(/\n+/).filter(Boolean);
      queue = lines.map((text) => ({ text, rate, onLine, onError }));
      index = 0; state = "speaking"; onLine?.(0); next(); return true;
    },
    pause() { if (state === "speaking") { synth.pause(); state = "paused"; } },
    resume() { if (state === "paused") { synth.resume(); state = "speaking"; } },
    cancel: stop,
  };
}

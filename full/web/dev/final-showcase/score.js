const SR = 48000;
const storyboard = await fetch("./storyboard.json").then((response) => {
  if (!response.ok) throw new Error(`storyboard HTTP ${response.status}`);
  return response.json();
});
const receiver = new URLSearchParams(location.search).get("receiver");
if (!receiver) throw new Error("receiver query parameter is required");
const state = { state: "ready", duration: storyboard.targetDuration, sampleRate: SR, channels: 2 };
window.__finalScore = state;

const mtof = (note) => 440 * 2 ** ((note - 69) / 12);
function random(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function envelope(param, start, end, attack, release, peak) {
  param.setValueAtTime(0, start);
  param.linearRampToValueAtTime(peak, start + attack);
  param.setValueAtTime(peak, Math.max(start + attack, end - release));
  param.linearRampToValueAtTime(0, end);
}
function tone(context, destination, { start, duration, frequency, type = "sine", gain = 0.05, attack = 0.03, release = 0.2, detune = 0, pan = 0 }) {
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  oscillator.detune.value = detune;
  const amp = context.createGain();
  envelope(amp.gain, start, start + duration, attack, release, gain);
  const panner = context.createStereoPanner();
  panner.pan.value = pan;
  oscillator.connect(amp).connect(panner).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}
function bell(context, destination, start, note, pan, strength = 1) {
  const frequency = mtof(note);
  for (const [ratio, level, decay] of [[1, 0.065, 1.8], [2.01, 0.025, 1.1], [2.76, 0.014, 0.7], [4.07, 0.007, 0.4]]) {
    tone(context, destination, { start, duration: decay, frequency: frequency * ratio, gain: level * strength, attack: 0.006, release: decay * 0.85, pan });
  }
}
function wav(buffer) {
  const channels = buffer.numberOfChannels, samples = buffer.length;
  const bytes = new ArrayBuffer(44 + samples * channels * 2), view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + samples * channels * 2, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, SR, true); view.setUint32(28, SR * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples * channels * 2, true);
  const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let offset = 44;
  for (let i = 0; i < samples; i++) for (let channel = 0; channel < channels; channel++) {
    const sample = Math.max(-1, Math.min(1, data[channel][i]));
    view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
    offset += 2;
  }
  return new Blob([bytes], { type: "audio/wav" });
}

state.render = async () => {
  state.state = "rendering";
  try {
    const duration = storyboard.targetDuration;
    const context = new OfflineAudioContext(2, duration * SR, SR);
    const master = context.createGain();
    master.gain.value = 0.75;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 14;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.3;
    master.connect(compressor).connect(context.destination);
    const music = context.createGain();
    music.gain.value = 0.82;
    music.connect(master);
    const rnd = random(20261203);
    const chords = [
      [50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 57, 62], [45, 52, 57, 61],
      [50, 57, 62, 66], [48, 55, 60, 64], [43, 50, 57, 62], [45, 52, 57, 61],
    ];
    let offset = 0;
    storyboard.scenes.forEach((scene, sceneIndex) => {
      const chord = chords[sceneIndex % chords.length];
      const end = Math.min(duration, offset + scene.duration + 1.4);
      chord.forEach((note, voice) => {
        for (const detune of [-4, 4]) tone(context, music, {
          start: Math.max(0, offset - 0.15), duration: end - Math.max(0, offset - 0.15), frequency: mtof(note),
          type: voice < 2 ? "triangle" : "sine", gain: voice === 0 ? 0.035 : 0.024,
          attack: 1.2, release: 1.35, detune, pan: (voice - 1.5) * 0.36,
        });
      });
      const step = scene.capture === "mobile" ? 0.5 : 0.75;
      for (let t = offset + 0.35, index = 0; t < offset + scene.duration - 0.25; t += step, index++) {
        const note = chord[(index * 3 + sceneIndex) % chord.length] + 12 + (index % 8 === 6 ? 7 : 0);
        tone(context, music, { start: t, duration: step * 0.82, frequency: mtof(note), type: "triangle", gain: 0.022,
          attack: 0.018, release: step * 0.55, pan: Math.sin(index * 1.7) * 0.55 });
        if (index % 4 === 0) tone(context, music, { start: t, duration: 0.16, frequency: mtof(chord[0] - 12), type: "sine", gain: 0.065,
          attack: 0.004, release: 0.14, pan: 0 });
      }
      scene.cues.forEach((cue, cueIndex) => bell(context, music, offset + cue.start, chord[(cueIndex + 1) % chord.length] + 24,
        cueIndex % 2 ? 0.45 : -0.45, sceneIndex === 0 || sceneIndex === storyboard.scenes.length - 1 ? 1.25 : 0.75));
      offset += scene.duration;
    });
    const noise = context.createBuffer(1, SR * 2, SR), noiseData = noise.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = rnd() * 2 - 1;
    for (let t = 0.5; t < duration - 1; t += 3) {
      const source = context.createBufferSource(); source.buffer = noise;
      const filter = context.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = 700 + rnd() * 900; filter.Q.value = 1.8;
      const amp = context.createGain(); envelope(amp.gain, t, t + 0.12, 0.003, 0.11, 0.008);
      source.connect(filter).connect(amp).connect(music); source.start(t); source.stop(t + 0.14);
    }
    master.gain.setValueAtTime(0.75, Math.max(0, duration - 1.3));
    master.gain.linearRampToValueAtTime(0, duration - 0.04);
    const buffer = await context.startRendering();
    let peak = 0, energy = 0;
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) { peak = Math.max(peak, Math.abs(data[i])); energy += data[i] * data[i]; }
    }
    const blob = wav(buffer);
    const response = await fetch(`${receiver}/original-score.wav`, { method: "POST", body: blob });
    if (!response.ok) throw new Error(`score receiver HTTP ${response.status}`);
    Object.assign(state, { state: "done", samples: buffer.length, bytes: blob.size, peak, rms: Math.sqrt(energy / (buffer.length * 2)),
      chapters: storyboard.scenes.length, synthesis: "original oscillators and seeded filtered noise; no samples" });
    return { samples: buffer.length, bytes: blob.size, peak, rms: state.rms, chapters: storyboard.scenes.length, synthesis: state.synthesis };
  } catch (error) {
    state.state = "error"; state.error = String(error?.stack || error); throw error;
  }
};

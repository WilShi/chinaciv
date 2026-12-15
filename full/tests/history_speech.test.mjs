import test from "node:test";
import assert from "node:assert/strict";
import { createSpeech, spokenText } from "../web/js/ext/history/speech.js";

function fakeSpeech() {
  const utterances = [];
  class U { constructor(text) { this.text = text; utterances.push(this); } }
  const synth = { spoken: [], speak(u) { this.spoken.push(u); }, cancel() {}, pause() {}, resume() {} };
  return { synth, U, utterances };
}

test("spoken hints change only the spoken copy, never the original", () => {
  const work = { text: "将进酒", reading: { homophones: { "将进酒": "枪进酒" } } };
  assert.equal(spokenText(work), "枪进酒");
  assert.equal(work.text, "将进酒");
});

test("reading advances line by line with highlighting and can be cancelled", () => {
  const { synth, U, utterances } = fakeSpeech(), lines = [];
  const speech = createSpeech({ synth, Utterance: U });
  assert.equal(speech.speak({ text: "床前明月光\n疑是地上霜" }, { onLine: (i) => lines.push(i) }), true);
  assert.equal(speech.state, "speaking");
  assert.deepEqual(lines, [0]);
  utterances[0].onend(); assert.deepEqual(lines, [0, 1]);
  utterances[1].onend(); assert.equal(speech.state, "idle");
  speech.speak({ text: "白日依山尽" }); speech.pause(); assert.equal(speech.state, "paused");
  speech.resume(); assert.equal(speech.state, "speaking"); speech.cancel(); assert.equal(speech.state, "idle");
});

test("a cancelled utterance's late onend or onerror cannot disturb the new reading", () => {
  // Regression for the CI flake: the browser (or the test double) may deliver the previous
  // utterance's onend after cancel() and a new speak() have already started.
  const { synth, U, utterances } = fakeSpeech(), lines = [];
  const speech = createSpeech({ synth, Utterance: U });
  speech.speak({ text: "關關雎鳩\n在河之洲" }, { onLine: (i) => lines.push(i) });
  const stale = utterances[0];
  speech.speak({ text: "牀前明月光\n疑是地上霜\n舉頭望明月" }, { onLine: (i) => lines.push(i) });
  const before = [...lines], spokenBefore = synth.spoken.length;
  stale.onend(); stale.onerror({ error: "interrupted" });
  assert.equal(speech.state, "speaking", "stale callbacks must not end the new reading");
  assert.deepEqual(lines, before, "stale onend must not advance the new reading's line");
  assert.equal(synth.spoken.length, spokenBefore, "stale callbacks must not start extra utterances");
  utterances[1].onend(); utterances[2].onend(); utterances[3].onend();
  assert.equal(speech.state, "idle");
  assert.deepEqual(lines, [0, 0, 1, 2, 3]);
});

test("unsupported browsers fail explicitly and speech errors are surfaced", () => {
  const silent = createSpeech({ synth: null, Utterance: null });
  let error = null;
  assert.equal(silent.speak({ text: "test" }, { onError: (e) => { error = e; } }), false);
  assert.equal(error, "unsupported");
  const { synth, U, utterances } = fakeSpeech(), speech = createSpeech({ synth, Utterance: U });
  speech.speak({ text: "测试" }, { onError: (e) => { error = e; } });
  utterances[0].onerror({ error: "voice-unavailable" });
  assert.equal(speech.state, "error");
  assert.equal(error, "voice-unavailable");
});

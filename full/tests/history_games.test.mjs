import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_TYPES, makeRng, buildBank, generateQuestion, checkOrder, workLines, loadProgress, saveProgress, recordResult } from "../web/js/ext/history/games.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
function loadData() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
  const eras = manifest.eras.map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/history/eras", id + ".json"), "utf8")));
  const literature = (manifest.literature || []).map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/literature", id + ".json"), "utf8")));
  return { eras, literature };
}
const data = loadData();
const bank = buildBank(data);

test("bank has material for every game type", () => {
  assert.ok(bank.authors.length > 10, "authors");
  assert.ok(bank.personEra.length > 100, "personEra");
  assert.ok(bank.events.length > 50, "events");
  assert.ok(bank.anecdotes.length >= 10, "anecdotes");
  assert.ok(bank.poemLocations.length > 10, "poemLocations");
  assert.ok(bank.lines.length > 500, "lines");
  assert.ok(bank.locations.length > 50, "locations");
  assert.ok(bank.versions.length > 5, "versions");
  assert.ok(bank.chains.length > 20, "chains");
});

test("every game type generates a well-formed question", () => {
  for (const { id } of GAME_TYPES) {
    const q = generateQuestion(id, bank, makeRng(42));
    assert.ok(q, id + " generated");
    assert.ok(q.prompt, id + " has prompt");
    assert.ok(q.explanation, id + " has explanation");
    if (q.kind === "mcq") {
      assert.equal(q.choices.length, 4, id + " has 4 choices");
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4, id + " correctIndex valid");
      assert.ok(q.choices[q.correctIndex], id + " correct choice non-empty");
      assert.equal(new Set(q.choices).size, 4, id + " choices unique");
    } else if (q.kind === "order") {
      assert.ok(q.items.length >= 3, id + " has >=3 items");
      assert.equal(q.correctOrder.length, q.items.length, id + " order length");
      const starts = q.correctOrder.map((cid) => q.items.find((i) => i.id === cid).start);
      for (let i = 1; i < starts.length; i++) assert.ok(starts[i] >= starts[i - 1], id + " sorted ascending");
    }
  }
});

test("same seed reproduces the same question", () => {
  for (const { id } of GAME_TYPES) {
    const a = generateQuestion(id, bank, makeRng(7));
    const b = generateQuestion(id, bank, makeRng(7));
    assert.deepEqual(a, b, id + " deterministic");
  }
});

test("different seeds vary questions", () => {
  const a = generateQuestion("author-work", bank, makeRng(1));
  const b = generateQuestion("author-work", bank, makeRng(2));
  assert.notDeepEqual(a.choices, b.choices);
});

test("checkOrder validates the correct sequence", () => {
  const q = generateQuestion("event-order", bank, makeRng(3));
  assert.equal(checkOrder(q, q.correctOrder).correct, true);
  assert.equal(checkOrder(q, q.correctOrder.slice().reverse()).correct, false);
  assert.equal(checkOrder(q, q.correctOrder.slice(0, -1)).correct, false);
});

test("feihualing correct choice contains the keyword", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const q = generateQuestion("feihualing", bank, makeRng(seed));
    if (!q.prompt.startsWith("飞花令")) continue;
    const kw = q.prompt.match(/含「(.)」/)[1];
    assert.ok(q.choices[q.correctIndex].includes(kw), "correct contains keyword");
  }
});

test("poetry-chain correct choice starts with the required char", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const q = generateQuestion("poetry-chain", bank, makeRng(seed));
    if (!q.prompt.startsWith("诗词接龙")) continue;
    const ch = q.prompt.match(/末字是「(.)」/)[1];
    const stripped = q.choices[q.correctIndex].replace(/[\s，。！？、；：""''（）《》·…—,.!?;:()]/g, "");
    assert.equal(stripped[0], ch, "correct starts with chain char");
  }
});

test("workLines splits and trims", () => {
  assert.deepEqual(workLines({ text: "床前明月光\n\n疑是地上霜\n" }), ["床前明月光", "疑是地上霜"]);
  assert.deepEqual(workLines({ text: "" }), []);
});

test("progress records locally and survives round-trip", () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  let p = loadProgress(storage);
  assert.equal(p.played, 0);
  p = recordResult(p, "author-work", true);
  p = recordResult(p, "author-work", false);
  p = recordResult(p, "event-order", true);
  saveProgress(storage, p);
  const loaded = loadProgress(storage);
  assert.equal(loaded.played, 3);
  assert.equal(loaded.correct, 2);
  assert.equal(loaded.byType["author-work"].played, 2);
  assert.equal(loaded.byType["author-work"].correct, 1);
  assert.equal(loaded.byType["event-order"].correct, 1);
});

test("loadProgress tolerates corrupt storage", () => {
  const storage = { getItem: () => "{not json", setItem: () => {} };
  assert.deepEqual(loadProgress(storage), { played: 0, correct: 0, byType: {} });
});

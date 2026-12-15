import test from "node:test";
import assert from "node:assert/strict";
import { validateHistoryData, validatePeopleCoverage, validateEventNarratives, validateAnecdoteCoverage, RELATION_TYPES } from "../web/js/ext/history/data.js";
const era = {
  id: "tang", name: "唐", displayYears: "618–907", start: 618, end: 907,
  summary: { child: "简明", adult: "探究" },
  map: { src: "map.svg", alt: "示意", credit: "许可" },
  locations: [{ id: "changan", name: "长安", coordinates: [108.9, 34.3] }],
  events: [{ id: "e1", title: "事件", summary: "说明", locations: ["changan"], people: ["p1"], sources: ["s1"] }],
  people: [{ id: "p1", name: "人物", summary: "说明", locations: ["changan"], works: ["w1"], categories: ["文学"], sources: ["s1"] }],
  works: [{ id: "w1", title: "作品", summary: "说明", sources: ["s1"] }],
  sources: [{ id: "s1", title: "来源", url: "https://example.org/source", license: "公共领域" }],
};
test("a complete era with linked content and provenance passes", () => {
  assert.deepEqual(validateHistoryData({ version: 1, eras: [era] }), []);
});
test("missing sources, bad references and non-HTTPS sources fail closed", () => {
  const bad = structuredClone(era);
  bad.people[0].works = ["missing"];
  bad.events[0].sources = ["unknown"];
  bad.sources[0].url = "http://example.org";
  const errors = validateHistoryData({ version: 1, eras: [bad] });
  assert.ok(errors.some((e) => e.includes("unknown work")));
  assert.ok(errors.some((e) => e.includes("unknown source ref")));
  assert.ok(errors.some((e) => e.includes("must use HTTPS")));
});
test("expanded people coverage enforces counts and useful categories", () => {
  assert.deepEqual(validatePeopleCoverage({ eras: [era] }, { tang: 1 }), []);
  assert.equal(validatePeopleCoverage({ eras: [era] }, { tang: 2 }).length, 1);
  const bad = structuredClone(era); delete bad.people[0].categories;
  assert.equal(validatePeopleCoverage({ eras: [bad] }, { tang: 1 }).length, 1);
});
test("detailed events require complete narrative structure and topics", () => {
  const full = structuredClone(era);
  full.events = [{ id: "e1", title: "事件", summary: "说明", background: "背景", causes: ["原因"], process: [{ dateLabel: "某年", title: "过程", detail: "经过", locations: ["changan"] }], turningPoints: ["转折"], outcomes: ["结果"], longTermImpact: "影响", differentAccounts: [{ label: "异说", detail: "说明" }], topics: ["政治制度"], sources: ["s1"], locations: ["changan"], people: ["p1"] }];
  assert.deepEqual(validateEventNarratives({ eras: [full] }, { tang: 1 }, { tang: 1 }), []);
  const bad = structuredClone(full); delete bad.events[0].process[0].title; delete bad.events[0].topics;
  assert.equal(validateEventNarratives({ eras: [bad] }, { tang: 1 }, { tang: 1 }).length, 2);
});
test("both reading levels and map attribution are mandatory", () => {
  const bad = structuredClone(era);
  delete bad.summary.adult; delete bad.map.credit;
  const errors = validateHistoryData({ version: 1, eras: [bad] });
  assert.equal(errors.length, 2);
});
// Gate G4 fixtures: anecdotes (典故), topics (专题) and person relations only live in tests until content is authored.
const g4 = () => {
  const tang = structuredClone(era); tang.id = "tang"; tang.name = "唐"; tang.people[0].id = "li-bai"; tang.events[0].people = ["li-bai"];
  const song = structuredClone(era); song.id = "song"; song.name = "宋"; song.people[0].id = "su-shi"; song.events[0].id = "s-e1"; song.events[0].people = ["su-shi"];
  song.people.push({ id: "su-zhe", name: "苏辙", summary: "说明", sources: ["s1"], categories: ["文学"] });
  song.people[0].relations = [{ type: "师承", with: "tang/li-bai", note: "文学上的追慕" }, { type: "家族", with: "su-zhe", note: "兄弟" }];
  song.anecdotes = [{ id: "an1", title: "典故", summary: "说明", origin: "《史记》", people: ["su-shi"], events: ["s-e1"], sources: ["s1"] }];
  song.topics = [{ id: "t1", title: "科举", summary: "说明", eraIds: ["song", "tang", "not-yet-authored"], eventIds: ["s-e1"], sources: ["s1"] }];
  return { version: 1, eras: [tang, song] };
};
test("valid anecdotes, topics and same-era or cross-era relations pass", () => {
  assert.deepEqual(validateHistoryData(g4()), []);
  assert.deepEqual(RELATION_TYPES, ["师承", "家族", "交游", "政治", "军事", "外交"]);
});
test("empty anecdotes, topics and relations arrays produce no errors", () => {
  const data = g4();
  data.eras[1].anecdotes = []; data.eras[1].topics = []; data.eras[1].people[0].relations = []; data.eras[1].people[1].relations = [];
  assert.deepEqual(validateHistoryData(data), []);
  const absent = structuredClone(era); absent.anecdotes = []; absent.topics = []; absent.people[0].relations = [];
  assert.deepEqual(validateHistoryData({ version: 1, eras: [absent] }), []);
});
test("anecdotes and topics fail closed on unknown source refs and incomplete structure", () => {
  const bad = g4();
  bad.eras[1].anecdotes[0].sources = ["unknown"]; bad.eras[1].anecdotes[0].origin = " "; delete bad.eras[1].anecdotes[0].people; delete bad.eras[1].anecdotes[0].events;
  bad.eras[1].topics[0].sources = ["unknown"]; delete bad.eras[1].topics[0].eraIds; bad.eras[1].topics[0].eventIds = ["missing", "tang/nope", "nowhere/e1"];
  const errors = validateHistoryData(bad);
  assert.ok(errors.some((e) => e.includes("unknown source ref unknown in an1")));
  assert.ok(errors.some((e) => e.includes("missing origin (原始出处) in anecdote an1")));
  assert.ok(errors.some((e) => e.includes("needs people and/or events refs in anecdote an1")));
  assert.ok(errors.some((e) => e.includes("unknown source ref unknown in t1")));
  assert.ok(errors.some((e) => e.includes("requires non-empty eraIds in topic t1")));
  assert.ok(errors.some((e) => e.includes("unknown event missing in topic t1")));
  assert.ok(errors.some((e) => e.includes("unknown event tang/nope in topic t1")));
  assert.ok(errors.some((e) => e.includes("unknown era nowhere in topic t1")));
  assert.equal(errors.length, 8);
  const cross = g4(); cross.eras[1].topics[0].eventIds = ["tang/e1"];
  assert.deepEqual(validateHistoryData(cross), []);
});
test("relations fail closed on unknown people, invalid types and missing notes", () => {
  const bad = g4();
  bad.eras[1].people[0].relations = [{ type: "朋友", with: "missing", note: "说明" }, { type: "交游", with: "tang/nobody", note: "说明" }, { type: "交游", with: "nowhere/li-bai", note: "说明" }, { type: "政治", with: "su-shi", note: "自己" }, { type: "政治", with: "su-zhe" }, { type: "军事", with: "su-zhe", note: "同僚" }];
  bad.eras[1].people[1].relations = { type: "家族", with: "su-shi", note: "兄弟" };
  const errors = validateHistoryData(bad);
  assert.ok(errors.some((e) => e.includes("invalid relation type 朋友 in relation 0 of su-shi")));
  assert.ok(errors.some((e) => e.includes("unknown relation person missing in relation 0 of su-shi")));
  assert.ok(errors.some((e) => e.includes("unknown relation person tang/nobody in relation 1 of su-shi")));
  assert.ok(errors.some((e) => e.includes("unknown era nowhere in relation 2 of su-shi")));
  assert.ok(errors.some((e) => e.includes("self relation in relation 3 of su-shi")));
  assert.ok(errors.some((e) => e.includes("missing relation note in relation 4 of su-shi")));
  assert.ok(errors.some((e) => e.includes("relations must be an array in su-zhe")));
  assert.equal(errors.length, 7);
});
test("validateAnecdoteCoverage enforces per-era minimum counts", () => {
  const data = g4();
  assert.deepEqual(validateAnecdoteCoverage(data, { song: 1 }), []);
  assert.equal(validateAnecdoteCoverage(data, { song: 2 }).length, 1);
  assert.match(validateAnecdoteCoverage(data, { song: 2 })[0], /song requires at least 2 anecdotes, found 1/);
  assert.equal(validateAnecdoteCoverage(data, { tang: 1 }).length, 1);
  assert.deepEqual(validateAnecdoteCoverage(data), []);
});

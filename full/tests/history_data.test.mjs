import test from "node:test";
import assert from "node:assert/strict";
import { validateHistoryData } from "../web/js/ext/history/data.js";
const era = {
  id: "tang", name: "唐", displayYears: "618–907", start: 618, end: 907,
  summary: { child: "简明", adult: "探究" },
  map: { src: "map.svg", alt: "示意", credit: "许可" },
  locations: [{ id: "changan", name: "长安", coordinates: [108.9, 34.3] }],
  events: [{ id: "e1", title: "事件", summary: "说明", locations: ["changan"], people: ["p1"], sources: ["s1"] }],
  people: [{ id: "p1", name: "人物", summary: "说明", locations: ["changan"], works: ["w1"], sources: ["s1"] }],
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
test("both reading levels and map attribution are mandatory", () => {
  const bad = structuredClone(era);
  delete bad.summary.adult; delete bad.map.credit;
  const errors = validateHistoryData({ version: 1, eras: [bad] });
  assert.equal(errors.length, 2);
});

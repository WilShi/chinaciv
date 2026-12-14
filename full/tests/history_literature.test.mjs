import test from "node:test";
import assert from "node:assert/strict";
import { validateLiteratureCollection } from "../web/js/ext/history/literature.js";
import { createHistoryIndex, searchHistory } from "../web/js/ext/history/search.js";
const collection = {
  id: "demo", title: "示例文集", version: "测试底本", expectedCount: 1,
  sources: [{ id: "source", title: "来源", url: "https://example.org/source", license: "公有领域" }],
  works: [{ id: "poem", title: "示例诗", kind: "poem", eraId: "tang", text: "床前明月光", summary: "示例", sources: ["source"] }],
};
test("a complete literature collection passes validation and enters global search", () => {
  assert.deepEqual(validateLiteratureCollection(collection), []);
  const index = createHistoryIndex({ eras: [], literature: [collection] });
  assert.equal(index.length, 1);
  assert.equal(searchHistory(index, "示例诗")[0].collectionId, "demo");
});
test("missing sources, wrong counts and non-HTTPS sources fail closed", () => {
  const bad = structuredClone(collection);
  bad.works[0].sources = ["missing"];
  bad.expectedCount = 2;
  bad.sources[0].url = "http://example.org";
  const errors = validateLiteratureCollection(bad);
  assert.ok(errors.some((e) => e.includes("unknown source")));
  assert.ok(errors.some((e) => e.includes("expected 2 works")));
  assert.ok(errors.some((e) => e.includes("must use HTTPS")));
});

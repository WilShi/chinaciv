import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PEDIA_PAGES, formatPediaPage, normalizePediaHash, parsePediaPage, resolvePediaPage, sourceFileModel } from "../web/js/ui/pediaCore.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const expected = [
  ["关于本图", "about", ["About this map"]], ["核心指标", "yields", ["Yields"]], ["省级区域", "states", ["States"]],
  ["地形与网格", "terrain", ["Terrain"]], ["数据透镜", "lenses", ["Lenses"]], ["资源与设施", "resources", []],
  ["物理事件", "events", []], ["高级模块", "modules", []], ["来源", "sources", ["Sources"]],
];

test("nine-page registry has stable unique Chinese names, ASCII slugs and all existing English aliases", () => {
  assert.deepEqual(PEDIA_PAGES.map(({ name, slug, aliases }) => [name, slug, [...aliases]]), expected);
  assert.equal(new Set(PEDIA_PAGES.map((page) => page.name)).size, 9);
  assert.equal(new Set(PEDIA_PAGES.map((page) => page.slug)).size, 9);
  assert.ok(PEDIA_PAGES.every((page) => /^[a-z]+$/.test(page.slug)));
  const references = PEDIA_PAGES.flatMap((page) => [page.name, page.slug, ...page.aliases]);
  assert.equal(new Set(references).size, references.length);
});

test("page parse/format accepts every display name, slug and alias without inventing fallbacks", () => {
  for (const page of PEDIA_PAGES) {
    for (const reference of [page.name, page.slug, ...page.aliases]) {
      assert.equal(parsePediaPage(reference), page.slug, reference);
      assert.equal(formatPediaPage(reference), page.slug, reference);
      assert.equal(resolvePediaPage(reference), page, reference);
    }
  }
  for (const value of [null, undefined, "", " ", " sources", "sources ", "unknown", "sources,yields", "sources\0", 0, {}, [], ["sources"]]) {
    assert.equal(parsePediaPage(value), null, String(value));
    assert.equal(formatPediaPage(value), null, String(value));
  }
});

test("URL normalization canonicalizes aliases and preserves every existing core/extension state key", () => {
  const input = "#lens=gdp&city=ne-1159151385&state=710000&at=4094,2633,1.5&advisor=energy&layers=roads,rail&view=city&section=economy&band=0.2,0.8&filter=wind@1000&page=Sources";
  const normalized = normalizePediaHash(input);
  assert.equal(normalized.slug, "sources");
  assert.equal(normalized.valid, true);
  const params = new URLSearchParams(normalized.hash.slice(1));
  assert.equal(params.get("page"), "sources");
  for (const key of ["lens", "city", "state", "at", "advisor", "layers", "view", "section", "band", "filter"]) {
    assert.equal(params.get(key), new URLSearchParams(input.slice(1)).get(key), key);
  }
  assert.equal(normalizePediaHash("#state=710000").hash, "#state=710000");
  assert.deepEqual(normalizePediaHash(""), { hash: "", slug: null, valid: true });
});

test("unknown, malformed and duplicate page parameters are removed without touching other keys", () => {
  for (const hash of ["#state=710000&page=unknown", "#page=&city=ne-1159149925", "#page=sources&page=yields&state=710000", "#page=unknown&page=unknown&view=city"]) {
    const normalized = normalizePediaHash(hash);
    const before = new URLSearchParams(hash.slice(1)), after = new URLSearchParams(normalized.hash.slice(1));
    assert.equal(normalized.slug, null, hash);
    assert.equal(normalized.valid, false, hash);
    assert.equal(after.has("page"), false, hash);
    for (const key of ["state", "city", "view"]) assert.equal(after.get(key), before.get(key), `${hash}: ${key}`);
  }
});

test("Sources models every actual file's visible URL, bytes, checksum and retrieved-null semantics", () => {
  const sources = read("sources");
  assert.equal(sources.length, 22);
  let files = 0, nullRetrieved = 0;
  for (const source of sources) {
    assert.ok(source.title && source.description && source.homepage);
    for (const file of source.files || []) {
      files++;
      const model = sourceFileModel(file);
      assert.equal(model.file, file.file);
      assert.equal(model.url, file.url);
      assert.equal(model.finalUrl, file.final_url || null);
      assert.equal(model.bytes, `${file.bytes.toLocaleString()} bytes`);
      assert.equal(model.sha256, file.sha256);
      assert.match(model.sha256, /^[0-9a-f]{64}$/);
      assert.ok(Number.isFinite(file.bytes) && file.bytes >= 0);
      assert.equal(model.retrieved, file.retrieved ?? "null / 未记录");
      assert.equal(model.contentType, file.content_type ?? "null / 未记录");
      assert.equal(model.provenance, file.retrieval_provenance || "未记录");
      if (file.retrieved == null) {
        nullRetrieved++;
        assert.equal(model.retrieved, "null / 未记录");
      }
    }
  }
  assert.ok(files > 22);
  assert.ok(nullRetrieved > 0);
});

test("real yield, lens and resource definitions remain complete inputs to generated Almanac pages", () => {
  const nation = read("nation"), lenses = read("lenses"), resources = read("resources");
  assert.ok(nation.yields.length > 0);
  for (const yieldDefinition of nation.yields) {
    assert.ok(yieldDefinition.key && yieldDefinition.label && yieldDefinition.description && yieldDefinition.color);
  }
  assert.equal(lenses.lenses.length, 20);
  assert.equal(new Set(lenses.lenses.map((lens) => lens.id)).size, 20);
  for (const lens of lenses.lenses) {
    assert.ok(lens.id && lens.name && lens.description);
    assert.ok(lens.note == null || typeof lens.note === "string");
  }
  assert.ok(resources.types.length > 0);
  assert.equal(new Set(resources.types.map((type) => type.id)).size, resources.types.length);
  for (const type of resources.types) assert.ok(type.id && type.name && type.description);
});

test("protected production identities remain explicit in the real JSON inputs", () => {
  const cities = read("cities"), world = read("world");
  assert.equal(cities.find((city) => city.id === "ne-1159151385")?.official_city?.adcode, "320100");
  assert.equal(cities.find((city) => city.id === "ne-1159149925")?.official_city?.adcode, "330200");
  assert.ok(world.states.some((state) => state.fips === "710000"));
  assert.ok(world.geography.some((feature) => feature.id === "100000_JD"));
});

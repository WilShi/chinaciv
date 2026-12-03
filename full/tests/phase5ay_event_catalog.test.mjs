import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildEventCatalog, earthquakeLayerHref, queryEventCatalog, renderEventCatalog, renderEventStatus,
} from "../web/js/ui/pediaEventCatalog.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = read("disasters"), sources = read("sources");
const model = buildEventCatalog(production, sources);
const clone = () => structuredClone(production);
const event = (id) => production.events.find((row) => row.id === id);

function independentSummary(file) {
  const byYear = {}, byProvince = {};
  for (const row of file.events) {
    byYear[row.year] = (byYear[row.year] || 0) + 1;
    byProvince[row.state] = (byProvince[row.state] || 0) + 1;
  }
  const depths = file.events.map((row) => row.depth_km).filter((value) => value !== null);
  return {
    count: file.events.length, byYear, byProvince,
    depthRange: [Math.min(...depths), Math.max(...depths)],
    maxMagnitude: Math.max(...file.events.map((row) => row.magnitude).filter((value) => value !== null)),
  };
}

function reconcile(file) {
  const summary = independentSummary(file);
  file.summary.count = summary.count;
  file.summary.by_year = summary.byYear;
  file.summary.by_province = summary.byProvince;
  file.summary.depth_range_km = summary.depthRange;
  file.summary.max_magnitude = summary.maxMagnitude;
  file.sources = [...new Set(file.events.map((row) => row.source))];
  return file;
}

test("production events, fixed query, units, sources and summary reconcile independently", () => {
  const expected = independentSummary(production);
  assert.equal(model.count, expected.count);
  assert.equal(model.count, 851);
  assert.deepEqual(model.byYear, expected.byYear);
  assert.deepEqual(model.byYear, { 2020: 153, 2021: 176, 2022: 168, 2023: 121, 2024: 233 });
  assert.deepEqual(model.byProvince, expected.byProvince);
  assert.deepEqual(model.depthRange, expected.depthRange);
  assert.deepEqual(model.depthRange, [1.358, 142.52]);
  assert.equal(model.maxMagnitude, expected.maxMagnitude);
  assert.equal(model.maxMagnitude, 7.4);
  assert.deepEqual(model.query, { start: "2020-01-01", end_exclusive: "2025-01-01", min_magnitude: 4.5, lat: [17, 55], lon: [72, 136] });
  assert.deepEqual(model.units, production.units);
  assert.deepEqual(model.sources.map((source) => source.id), [...new Set(production.events.map((row) => row.source))]);
  assert.deepEqual(model.sources.map((source) => source.id), ["usgs_earthquakes"]);
  for (const row of production.events) {
    assert.ok(row.time >= "2020-01-01T00:00:00.000Z" && row.time < "2025-01-01T00:00:00.000Z", row.id);
    assert.ok(row.magnitude >= 4.5, row.id);
    assert.ok(row.coordinates[1] >= 17 && row.coordinates[1] <= 55 && row.coordinates[0] >= 72 && row.coordinates[0] <= 136, row.id);
    assert.equal(row.year, Number(row.time.slice(0, 4)), row.id);
  }
});

test("all 851 stable USGS IDs and original order survive, and every ID is independently searchable", () => {
  assert.deepEqual(model.events.map((row) => row.id), production.events.map((row) => row.id));
  assert.deepEqual(queryEventCatalog(model).rows.map((row) => row.id), production.events.slice(0, 25).map((row) => row.id));
  assert.equal(new Set(model.events.map((row) => row.id)).size, production.events.length);
  for (const [sourceIndex, row] of production.events.entries()) {
    const built = model.events[sourceIndex];
    assert.equal(built.sourceIndex, sourceIndex);
    const result = queryEventCatalog(model, { query: row.id });
    assert.equal(result.matched, 1, row.id);
    assert.equal(result.rows[0].id, row.id);
  }
});

test("exact first, last and maximum-magnitude samples preserve all displayed source fields", () => {
  for (const source of [production.events[0], production.events.at(-1), event("us7000m9g4")]) {
    const row = model.events.find((entry) => entry.id === source.id);
    for (const field of ["id", "place", "province_id", "state", "time", "updated", "year", "magnitude", "magnitude_type", "depth_km", "status", "source"]) {
      assert.equal(row[field], source[field], `${source.id} ${field}`);
    }
    const html = renderEventCatalog(production, sources, "", { query: source.id });
    assert.ok(html.includes(`data-event-id="${source.id}"`));
    assert.ok(html.includes(source.time) && html.includes(source.updated) && html.includes(source.place));
    assert.ok(html.includes(`magnitude_type=${source.magnitude_type}`) && html.includes(`>${source.depth_km}</td>`));
    assert.ok(html.includes(source.province_id) && html.includes(source.status) && html.includes(source.source));
  }
  assert.equal(event("us70006t1x").time, "2020-01-01T03:01:58.092Z");
  assert.equal(event("us7000m9g4").magnitude, 7.4);
  assert.equal(event("us7000m9g4").place, "15 km S of Hualien City, Taiwan");
  assert.equal(event("us6000pgc2").time, "2024-12-29T19:51:36.526Z");
});

test("ID, original place and province_id search match independently filtered production records", () => {
  for (const query of ["Zigong", "zigong", "510000", "Hualien City", "710000"]) {
    const expected = production.events.filter((row) => [row.id, row.place, row.province_id].some((value) => value.toLowerCase().includes(query.toLowerCase())));
    const actual = queryEventCatalog(model, { query, pageSize: 100 });
    assert.equal(actual.matched, expected.length, query);
    assert.deepEqual(actual.rows.map((row) => row.id), expected.slice(0, 100).map((row) => row.id), query);
  }
  assert.equal(queryEventCatalog(model, { query: "  US70006T1X  " }).matched, 1);
  assert.equal(queryEventCatalog(model, { query: "not-an-event" }).matched, 0);
});

test("real year, magnitude and depth filters combine without converting null or zero", () => {
  for (const year of model.years) {
    const expected = production.events.filter((row) => row.year === year);
    assert.equal(queryEventCatalog(model, { year }).matched, expected.length);
  }
  const views = [
    { minMagnitude: 6 }, { maxMagnitude: 4.6 }, { minMagnitude: 5, maxMagnitude: 6 },
    { minDepth: 10 }, { maxDepth: 20 }, { minDepth: 10, maxDepth: 40 },
    { year: 2024, minMagnitude: 6, minDepth: 10, maxDepth: 100 },
  ];
  for (const view of views) {
    const expected = production.events.filter((row) => (view.year == null || row.year === view.year)
      && (view.minMagnitude == null || row.magnitude >= view.minMagnitude)
      && (view.maxMagnitude == null || row.magnitude <= view.maxMagnitude)
      && (view.minDepth == null || row.depth_km >= view.minDepth)
      && (view.maxDepth == null || row.depth_km <= view.maxDepth));
    const actual = queryEventCatalog(model, { ...view, pageSize: 100 });
    assert.equal(actual.matched, expected.length, JSON.stringify(view));
    assert.deepEqual(actual.rows.map((row) => row.id), expected.slice(0, 100).map((row) => row.id));
  }
  assert.equal(queryEventCatalog(model, { year: 2019 }).matched, 0);
  assert.equal(queryEventCatalog(model, { minMagnitude: 8, maxMagnitude: 4 }).matched, 0);
});

test("numeric sorting is null-last in both directions and ties retain production order", () => {
  for (const field of ["magnitude", "depth_km"]) {
    for (const direction of ["asc", "desc"]) {
      const rows = queryEventCatalog(model, { sort: field, direction, pageSize: 100 }).rows;
      for (let page = 2; page <= 9; page++) rows.push(...queryEventCatalog(model, { sort: field, direction, pageSize: 100, page }).rows);
      const known = rows.filter((row) => row[field] !== null);
      assert.ok(known.every((row, index) => index === 0 || (direction === "asc" ? known[index - 1][field] <= row[field] : known[index - 1][field] >= row[field])));
      for (const value of new Set(known.map((row) => row[field]))) {
        const tied = known.filter((row) => row[field] === value);
        assert.deepEqual(tied.map((row) => row.id), production.events.filter((row) => row[field] === value).map((row) => row.id));
      }
    }
  }
  const changed = structuredClone(model);
  changed.events[0].magnitude = null;
  changed.events[1].magnitude = 0;
  changed.events[2].depth_km = null;
  changed.events[3].depth_km = 0;
  for (const [field, zeroIndex, nullIndex] of [["magnitude", 1, 0], ["depth_km", 3, 2]]) {
    for (const direction of ["asc", "desc"]) {
      const rows = Array.from({ length: 9 }, (_, page) => queryEventCatalog(changed, { sort: field, direction, pageSize: 100, page: page + 1 }).rows).flat();
      assert.equal(rows.find((row) => row.sourceIndex === zeroIndex)[field], 0);
      assert.equal(rows.find((row) => row.sourceIndex === nullIndex)[field], null);
      assert.ok(rows.findIndex((row) => row.sourceIndex === zeroIndex) < rows.findIndex((row) => row.sourceIndex === nullIndex));
      assert.ok(rows.filter((row) => row[field] !== null).every((row) => rows.findIndex((entry) => entry.sourceIndex === nullIndex) > rows.indexOf(row)));
    }
    const filtered = queryEventCatalog(changed, { sort: field, [field === "magnitude" ? "minMagnitude" : "minDepth"]: 0 });
    assert.ok(filtered.rows.some((row) => row.sourceIndex === zeroIndex));
    assert.ok(!filtered.rows.some((row) => row.sourceIndex === nullIndex));
  }
});

test("bounded pagination covers every record exactly once and clamps illegal inputs", () => {
  const first = queryEventCatalog(model), last = queryEventCatalog(model, { page: 99999 });
  assert.equal(first.rows.length, 25);
  assert.equal(first.pageCount, Math.ceil(production.events.length / 25));
  assert.equal(last.page, first.pageCount);
  assert.equal(last.rows.length, production.events.length - (first.pageCount - 1) * 25);
  const all = Array.from({ length: first.pageCount }, (_, index) => queryEventCatalog(model, { page: index + 1 }).rows).flat();
  assert.deepEqual(all.map((row) => row.id), production.events.map((row) => row.id));
  assert.equal(queryEventCatalog(model, { page: -100 }).page, 1);
  assert.equal(queryEventCatalog(model, { page: "bad" }).page, 1);
  assert.equal(queryEventCatalog(model, { pageSize: 10000 }).pageSize, 100);
  assert.equal(queryEventCatalog(model, { pageSize: 0 }).pageSize, 1);
  assert.equal(queryEventCatalog(model, { sort: "not-a-field", direction: "bad" }).sort, "original");
  assert.equal(queryEventCatalog(model, { sort: "not-a-field", direction: "bad" }).direction, "asc");
  assert.equal(queryEventCatalog(model, { year: "bad", minMagnitude: "Infinity", maxDepth: "bad" }).year, null);
  assert.equal(queryEventCatalog(model, { minMagnitude: "Infinity", maxDepth: "bad" }).minMagnitude, null);
  assert.equal(queryEventCatalog(model, { minMagnitude: "Infinity", maxDepth: "bad" }).maxDepth, null);
  assert.equal(queryEventCatalog(model, { query: "x".repeat(500) }).query.length, 200);
  const empty = queryEventCatalog(model, { query: "no-match", page: 50 });
  assert.equal(empty.page, 1);
  assert.equal(empty.pageCount, 1);
  assert.deepEqual(empty.rows, []);
});

test("record additions and removals dynamically change reconciliation, filters, pages and rendered counts", () => {
  const added = clone(), extra = { ...added.events[0], id: "us-focused-addition", place: "Focused <place>" };
  added.events.push(extra); reconcile(added);
  const addedModel = buildEventCatalog(added, sources);
  assert.equal(addedModel.count, production.events.length + 1);
  assert.equal(addedModel.byYear[2020], model.byYear[2020] + 1);
  assert.equal(queryEventCatalog(addedModel, { query: extra.id }).rows[0].place, extra.place);
  assert.ok(renderEventCatalog(added, sources).includes('data-event-count="852"'));
  const removed = clone(); removed.events.pop(); reconcile(removed);
  const removedModel = buildEventCatalog(removed, sources);
  assert.equal(removedModel.count, 850);
  assert.equal(removedModel.byYear[2024], model.byYear[2024] - 1);
  assert.equal(queryEventCatalog(removedModel, { query: "us6000pgc2" }).matched, 0);
});

test("native earthquakes layer href preserves camera, selection, lens, advisor and extension hash only", () => {
  const input = "#lens=gdp&city=ne-1159151385&state=710000&at=4094,2633,1.5&advisor=explorer&layers=none&view=city&section=economy&band=0.2,0.8&filter=wind%401000&page=events&extension=keep";
  const href = earthquakeLayerHref(input), before = new URLSearchParams(input.slice(1)), after = new URLSearchParams(href.slice(1));
  assert.equal(after.get("layers"), "earthquakes");
  assert.equal(after.has("page"), false);
  for (const key of ["lens", "city", "state", "at", "advisor", "view", "section", "band", "filter", "extension"]) assert.equal(after.get(key), before.get(key), key);
  for (const key of ["event", "event_id", "cell", "x", "y"]) assert.equal(after.has(key), false);
  assert.equal(earthquakeLayerHref("#layers=roads,rail&page=events"), "#layers=roads%2Crail%2Cearthquakes");
  assert.equal(earthquakeLayerHref("#at=1,2,3&page=events"), "#at=1%2C2%2C3&layers=earthquakes");
  assert.equal(earthquakeLayerHref("#layers=earthquakes&page=events"), "#layers=earthquakes");
});

test("renderer exposes exact query scope, accessible sort headers, bounded controls, sources and explicit limitations", () => {
  const html = renderEventCatalog(production, sources, "#at=1,2,3&page=events", { sort: "depth_km", direction: "desc", page: 2 });
  assert.ok(html.includes('data-status="ready"') && html.includes('data-event-count="851"'));
  assert.equal((html.match(/data-event-id=/g) || []).length, 25);
  assert.equal((html.match(/data-event-link="earthquakes"/g) || []).length, 1);
  assert.ok(html.includes("M≥4.5") && html.includes("2020-01-01 至 2025-01-01（排他结束）") && html.includes("17–55°N / 72–136°E"));
  assert.ok(html.includes("现有中国省级几何") && html.includes("事件发布的 scale") && html.includes("深度单位为 km"));
  assert.ok(html.includes("deaths / declarations / losses / fema_equivalent 均为 null"));
  assert.ok(html.includes("不选择单个事件、不发明事件 ID URL 或新地点坐标"));
  assert.ok(html.includes('data-sort-field="depth_km"') && html.includes('aria-sort="descending"'));
  assert.ok(html.includes('data-event-page="2" aria-current="page"') && html.includes('aria-label="地震事件目录分页"'));
  assert.ok(html.includes('data-event-search') && html.includes('data-event-year-filter') && html.includes('data-event-sort'));
  assert.ok(html.includes('data-event-source="usgs_earthquakes"') && html.includes('target="_blank" rel="noopener"'));
  assert.ok((html.match(/<th scope="col"/g) || []).length === 8);
  const empty = renderEventCatalog(production, sources, "", { query: "not-an-event" });
  assert.ok(empty.includes("这不等于全国无地震") && !empty.includes("data-event-id="));
});

test("invalid query, identities, source fields, summary, UTC strings and unavailable values fail closed", () => {
  assert.throws(() => buildEventCatalog(null, sources), /must be an object/);
  const duplicate = clone(); duplicate.events[1].id = duplicate.events[0].id;
  assert.throws(() => buildEventCatalog(duplicate, sources), /duplicate event/);
  const badCount = clone(); badCount.summary.count++;
  assert.throws(() => buildEventCatalog(badCount, sources), /summary count/);
  const badYear = clone(); badYear.summary.by_year[2020]++;
  assert.throws(() => buildEventCatalog(badYear, sources), /by_year 2020/);
  const badQuery = clone(); badQuery.query.end_exclusive = "2026-01-01";
  assert.throws(() => buildEventCatalog(badQuery, sources), /query end_exclusive/);
  const badTime = clone(); badTime.events[0].time = "2020-01-01 03:01:58";
  assert.throws(() => buildEventCatalog(badTime, sources), /explicit UTC ISO/);
  const outside = clone(); outside.events[0].coordinates = [0, 0];
  assert.throws(() => buildEventCatalog(outside, sources), /spatial window/);
  const badMetric = clone(); badMetric.events[0].depth_km = Infinity;
  assert.throws(() => buildEventCatalog(badMetric, sources), /null or a finite number/);
  const badSource = clone(); badSource.events[0].source = "not_registered"; reconcile(badSource);
  assert.throws(() => buildEventCatalog(badSource, sources), /unknown source/);
  const badLoss = clone(); badLoss.unavailable.losses = 0;
  assert.throws(() => buildEventCatalog(badLoss, sources), /unavailable losses/);
});

test("malicious search, event and source content is escaped and unsafe source URLs are not emitted", () => {
  const changed = clone(), changedSources = structuredClone(sources);
  changed.events[0].place = `<img src=x onerror="alert('x')">`;
  changed.events[0].id = `us"><script>alert("id")</script>`;
  changedSources.find((source) => source.id === "usgs_earthquakes").title = `USGS"><script>alert("source")</script>`;
  changedSources.find((source) => source.id === "usgs_earthquakes").homepage = "javascript:alert('x')";
  const html = renderEventCatalog(changed, changedSources, "", { query: `<img src=x onerror="alert('x')">` });
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("<script>alert"), false);
  assert.equal(html.includes('href="javascript:'), false);
  assert.ok(html.includes("&lt;img src=x") && html.includes("USGS&quot;&gt;&lt;script&gt;"));
});

test("loading, unavailable and failed states are explicit and contain no substitute records", () => {
  for (const status of ["loading", "unavailable", "failed"]) {
    const html = renderEventStatus(status, new Error(`<b>${status}</b>`));
    assert.ok(html.includes(`data-status="${status}"`) && html.includes('role="status"'));
    assert.ok(!html.includes("data-event-id") && !html.includes(`<b>${status}</b>`));
  }
});

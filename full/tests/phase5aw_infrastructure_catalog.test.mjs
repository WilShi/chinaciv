import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildInfrastructureCatalog, infrastructureLayerHref, queryInfrastructureAirports,
  renderInfrastructureCatalog, renderInfrastructureStatus,
} from "../web/js/ui/pediaInfrastructureCatalog.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const production = read("infrastructure"), sources = read("sources");
const model = buildInfrastructureCatalog(production, sources);
const clone = () => structuredClone(production);
const airport = (id) => production.airports.find((row) => row.id === id);

function independentCounts(file) {
  const joined = file.airports.filter((row) => row.statistics_source === "caac_2024");
  return {
    roads: file.roads.length, rail: file.rail.length, airports: file.airports.length,
    caacJoined: joined.length, caacSourceRows: joined.length + file.caac.unmatched.length,
    ports: file.ports.length,
  };
}

test("production counts, CAAC reconciliation, vintages, rules and sources are derived from actual JSON", () => {
  assert.deepEqual(model.counts, independentCounts(production));
  assert.deepEqual(model.counts, { roads: 6657, rail: 1642, airports: 585, caacJoined: 65, caacSourceRows: 263, ports: 23 });
  assert.equal(production.caac.joined, 65);
  assert.equal(production.caac.source_rows, 263);
  assert.equal(model.caac.unjoinedRecords, production.airports.length - production.caac.joined);
  assert.deepEqual(model.vintage, production.vintage);
  assert.deepEqual(model.rules, production.rules);
  assert.deepEqual(model.sources.map((source) => source.id), production.sources);
  for (const source of model.sources) assert.strictEqual(source, sources.find((entry) => entry.id === source.id));
  assert.equal(model.portStatistics.named_ports, production.ports.length);
  assert.equal(model.portStatistics.reviewed_locations, 0);
});

test("road and rail class counts reconcile independently without inventing route lengths", () => {
  for (const [key, definitions] of [["roads", production.road_classes], ["rail", production.rail_tiers]]) {
    assert.deepEqual(model[key].classes.map((row) => row.id), definitions.map((row) => row.id));
    assert.deepEqual(model[key].classes.map((row) => row.name), definitions.map((row) => row.name));
    assert.deepEqual(model[key].classes.map((row) => row.count), definitions.map((_, index) => production[key].filter((link) => link[2] === index).length));
    assert.equal(model[key].classes.reduce((sum, row) => sum + row.count, 0), production[key].length);
    assert.equal(model[key].rule, production.rules[key]);
    assert.equal(model[key].layer, key);
    assert.equal(Object.hasOwn(model[key], "lengthKm"), false);
  }
});

test("all 585 stable airport identities are retained exactly once and independently searchable", () => {
  assert.equal(new Set(model.airports.map((row) => row.id)).size, production.airports.length);
  assert.deepEqual(model.airports.map((row) => row.id), production.airports.map((row) => row.id));
  for (const record of production.airports) {
    const result = queryInfrastructureAirports(model, { query: record.id, pageSize: 100 });
    assert.ok(result.rows.some((row) => row.id === record.id), record.id);
    assert.equal(result.total, production.airports.length);
  }
});

test("Pudong exact CAAC metrics, units, join and original change fields survive the model and renderer", () => {
  const source = airport("ourairports-27223"), row = model.airports.find((entry) => entry.id === source.id);
  for (const field of ["caac_name", "name", "iata", "icao", "ident", "join_method", "statistics_source", "year", "rank",
    "passengers", "cargo_tonnes", "movements", "passengers_previous", "cargo_previous", "movements_previous",
    "passengers_change_pct", "cargo_change_pct", "movements_change_pct", "elevation_ft"]) assert.equal(row[field], source[field], field);
  assert.deepEqual({ passengers: row.passengers, cargo: row.cargo_tonnes, movements: row.movements, year: row.year },
    { passengers: 76787039, cargo: 3778331.004, movements: 528074, year: 2024 });
  const html = renderInfrastructureCatalog(production, sources);
  const markup = html.match(/<tr data-infrastructure-airport="ourairports-27223"[\s\S]*?<\/tr>/)?.[0];
  assert.ok(markup.includes("上海/浦东") && markup.includes("Shanghai Pudong International Airport"));
  assert.ok(markup.includes("76,787,039") && markup.includes("3,778,331.004") && markup.includes("528,074"));
  assert.ok(markup.includes("变化=41%") && markup.includes("上年=54,476,397"));
  assert.ok(html.includes("旅客单位为人次") && html.includes("货邮为吨") && html.includes("起降为架次"));
  assert.ok(html.includes("joined=65 / source_rows=263"));
});

test("Chinese, English, IATA, ICAO, ident and stable-ID search use the same production records", () => {
  for (const query of ["上海/浦东", "pudong international", "pvg", "zspd", "ourairports-27223"]) {
    const result = queryInfrastructureAirports(model, { query });
    assert.ok(result.rows.some((row) => row.id === "ourairports-27223"), query);
  }
  const nullCode = production.airports.find((row) => row.iata === null && row.icao === null);
  assert.ok(queryInfrastructureAirports(model, { query: nullCode.ident }).rows.some((row) => row.id === nullCode.id));
  assert.equal(queryInfrastructureAirports(model, { query: "  PVG  " }).matched, 1);
  assert.equal(queryInfrastructureAirports(model, { query: "not-an-airport" }).matched, 0);
});

test("numeric sorting is null-last in both directions, stable, bounded and reconciles every page", () => {
  for (const field of ["passengers", "cargo_tonnes", "movements", "elevation_ft", "rank"]) {
    for (const direction of ["asc", "desc"]) {
      const result = queryInfrastructureAirports(model, { sort: field, direction, pageSize: 100 });
      const values = result.rows.map((row) => row[field]);
      const firstNull = values.indexOf(null), lastKnown = values.map((value, index) => value === null ? -1 : index).at(-1);
      assert.ok(firstNull === -1 || firstNull > lastKnown, `${field} ${direction} null-last`);
      const known = values.filter((value) => value !== null);
      assert.ok(known.every((value, index) => index === 0 || (direction === "asc" ? known[index - 1] <= value : known[index - 1] >= value)), `${field} ${direction}`);
    }
  }
  const first = queryInfrastructureAirports(model, { page: 1 }), last = queryInfrastructureAirports(model, { page: 9999 });
  assert.equal(first.rows.length, 25);
  assert.equal(first.pageCount, Math.ceil(production.airports.length / 25));
  assert.equal(last.page, first.pageCount);
  assert.equal(last.rows.length, production.airports.length - (first.pageCount - 1) * 25);
  const all = Array.from({ length: first.pageCount }, (_, index) => queryInfrastructureAirports(model, { page: index + 1 }).rows).flat();
  assert.equal(all.length, production.airports.length);
  assert.equal(new Set(all.map((row) => row.id)).size, production.airports.length);
  assert.equal(queryInfrastructureAirports(model, { page: -100 }).page, 1);
  assert.equal(queryInfrastructureAirports(model, { page: "bad", pageSize: 10000 }).pageSize, 100);
  assert.equal(queryInfrastructureAirports(model, { sort: "not-a-field", direction: "bad" }).sort, "passengers");
});

test("unjoined CAAC values remain null, while real zero sorts as known and missing growth is never calculated", () => {
  const unjoined = model.airports.find((row) => row.id === "ourairports-27190");
  for (const field of ["caac_name", "statistics_source", "year", "passengers", "cargo_tonnes", "movements", "passengers_change_pct"]) assert.equal(unjoined[field], null);
  const html = renderInfrastructureCatalog(production, sources, "", { query: "HLD" });
  const markup = html.match(/<tr data-infrastructure-airport="ourairports-27190"[\s\S]*?<\/tr>/)?.[0];
  assert.ok(markup.includes('data-passengers="null"') && markup.includes('data-cargo-tonnes="null"') && markup.includes('data-movements="null"'));
  assert.ok(!markup.includes('data-passengers="0"'));
  assert.ok(markup.includes("缺失不计算"));

  const changed = clone();
  changed.airports.find((row) => row.id === "ourairports-27223").passengers = 0;
  const zeroModel = buildInfrastructureCatalog(changed, sources);
  assert.equal(queryInfrastructureAirports(zeroModel, { sort: "passengers", direction: "asc" }).rows[0].passengers, 0);
  const desc = queryInfrastructureAirports(zeroModel, { sort: "passengers", direction: "desc", pageSize: 100 }).rows;
  assert.equal(desc.find((row) => row.id === "ourairports-27223").passengers, 0);
  assert.ok(desc.findIndex((row) => row.id === "ourairports-27223") < desc.findIndex((row) => row.passengers === null));
});

test("record additions and removals change dynamic counts, class counts, sums and rendered output", () => {
  const changed = clone();
  changed.roads.push([0, 1, 0]); changed.rail.push([0, 1, 1]);
  const addedAirport = { ...changed.airports.find((row) => row.id === "ourairports-27190"), id: "focused-added-airport", name: "Focused Added Airport" };
  changed.airports.push(addedAirport);
  const addedPort = { ...changed.ports[0], id: "focused-added-port", name: "测试新增港", tons_10k: 1, tons: 10000 };
  changed.ports.push(addedPort); changed.port_statistics.named_ports++;
  const beforeCounts = independentCounts(production), after = buildInfrastructureCatalog(changed, sources);
  assert.deepEqual(after.counts, { ...beforeCounts, roads: beforeCounts.roads + 1, rail: beforeCounts.rail + 1,
    airports: beforeCounts.airports + 1, ports: beforeCounts.ports + 1 });
  assert.equal(after.roads.classes[0].count, model.roads.classes[0].count + 1);
  assert.equal(after.rail.classes[1].count, model.rail.classes[1].count + 1);
  assert.equal(after.portStatistics.listedSumTonnes, model.portStatistics.listedSumTonnes + 10000);
  const html = renderInfrastructureCatalog(changed, sources, "", { query: addedAirport.id });
  assert.ok(html.includes("Focused Added Airport") && html.includes('data-airport-count="586"') && html.includes('data-port-count="24"'));
});

test("all 23 ports retain names, table/year, both units and unreviewed null locations; controls stay separate", () => {
  assert.deepEqual(model.ports.map((row) => row.id), production.ports.map((row) => row.id));
  for (const [index, row] of model.ports.entries()) {
    const source = production.ports[index];
    for (const field of ["name", "source_table", "year", "tons_10k", "tons", "location_status"]) assert.equal(row[field], source[field], `${row.id} ${field}`);
    for (const field of ["coordinates", "cell", "x", "y", "province_id", "state"]) assert.equal(row[field], null);
    assert.equal(row.tons, row.tons_10k * 10000);
  }
  assert.equal(model.portStatistics.listedSum10kTonnes, production.ports.reduce((sum, row) => sum + row.tons_10k, 0));
  assert.equal(model.portStatistics.listedSumTonnes, production.ports.reduce((sum, row) => sum + row.tons, 0));
  assert.equal(model.portStatistics.total_10k_tonnes, production.port_statistics.total_10k_tonnes);
  assert.equal(model.portStatistics.total_tonnes, production.port_statistics.total_tonnes);
  assert.notEqual(model.portStatistics.listedSumTonnes, model.portStatistics.total_tonnes);
  const html = renderInfrastructureCatalog(production, sources);
  assert.equal((html.match(/data-infrastructure-port=/g) || []).length, production.ports.length);
  assert.ok(html.includes("全国发布控制行（独立，不是逐行之和）") && html.includes("23 行列出值之和（另行计算）"));
  assert.ok(html.includes("coordinates / cell / x / y = null"));
});

test("native layer hrefs preserve camera, selection, lens, advisor and extension hash without cell attribution", () => {
  const input = "#lens=gdp&city=ne-1159151385&state=710000&at=4094,2633,1.5&advisor=explorer&layers=none&view=city&section=economy&band=0.2,0.8&filter=wind%401000&page=resources&extension=keep";
  for (const layer of ["roads", "rail", "hubs"]) {
    const href = infrastructureLayerHref(layer, input), before = new URLSearchParams(input.slice(1)), after = new URLSearchParams(href.slice(1));
    assert.equal(after.get("layers"), layer);
    assert.equal(after.has("page"), false);
    for (const key of ["lens", "city", "state", "at", "advisor", "view", "section", "band", "filter", "extension"]) assert.equal(after.get(key), before.get(key), key);
    assert.equal(after.has("cell"), false);
  }
  assert.equal(infrastructureLayerHref("roads", "#layers=rail,military&page=resources"), "#layers=rail%2Cmilitary%2Croads");
  assert.equal(infrastructureLayerHref("hubs", "#at=1,2,3&page=resources"), "#at=1%2C2%2C3");
  assert.equal(infrastructureLayerHref("roads", "#page=resources"), "#");
  for (const layer of ["ports", "cell", "roads,rail", "", null]) assert.throws(() => infrastructureLayerHref(layer, input), /unknown map layer/);
});

test("renderer exposes accessible headers, sort state, bounded pagination, sources and no port map action", () => {
  const html = renderInfrastructureCatalog(production, sources, "#at=1,2,3&page=resources", { sort: "cargo_tonnes", direction: "asc", page: 2 });
  assert.ok(html.includes('data-status="ready"'));
  assert.equal((html.match(/data-infrastructure-airport=/g) || []).length, 25);
  assert.equal((html.match(/data-infrastructure-link=/g) || []).length, 3);
  assert.equal((html.match(/data-infrastructure-link="roads"/g) || []).length, 1);
  assert.equal((html.match(/data-infrastructure-link="rail"/g) || []).length, 1);
  assert.equal((html.match(/data-infrastructure-link="hubs"/g) || []).length, 1);
  assert.ok(!html.includes('data-infrastructure-link="ports"'));
  assert.ok(html.includes('data-sort-field="cargo_tonnes" aria-sort="ascending"') || html.includes('aria-sort="ascending" data-sort-field="cargo_tonnes"'));
  assert.ok(html.includes('data-airport-page="2" aria-current="page"'));
  for (const id of production.sources) assert.ok(html.includes(`data-infrastructure-source="${id}"`));
  assert.ok((html.match(/<th scope="col"/g) || []).length >= 10);
  assert.ok(html.includes('data-airport-search') && html.includes('data-airport-sort') && html.includes('aria-label="机场目录分页"'));
});

test("invalid registries, identities, joins, metrics, links and port units fail closed", () => {
  assert.throws(() => buildInfrastructureCatalog(null, sources), /must be an object/);
  const duplicate = clone(); duplicate.airports[1].id = duplicate.airports[0].id;
  assert.throws(() => buildInfrastructureCatalog(duplicate, sources), /duplicate airport/);
  const unknownSource = clone(); unknownSource.sources[0] = "not_registered";
  assert.throws(() => buildInfrastructureCatalog(unknownSource, sources), /unknown source/);
  const badJoin = clone(); badJoin.caac.joined++;
  assert.throws(() => buildInfrastructureCatalog(badJoin, sources), /does not match/);
  const badRows = clone(); badRows.caac.source_rows++;
  assert.throws(() => buildInfrastructureCatalog(badRows, sources), /source_rows/);
  const badMetric = clone(); badMetric.airports[0].passengers = Infinity;
  assert.throws(() => buildInfrastructureCatalog(badMetric, sources), /null or a finite number/);
  const badLink = clone(); badLink.roads[0][2] = 99;
  assert.throws(() => buildInfrastructureCatalog(badLink, sources), /invalid class/);
  const badPort = clone(); badPort.ports[0].tons++;
  assert.throws(() => buildInfrastructureCatalog(badPort, sources), /ton units/);
  const located = clone(); located.ports[0].x = 1;
  assert.throws(() => buildInfrastructureCatalog(located, sources), /unreviewed x must remain null/);
  const filled = clone(); filled.airports.find((row) => row.statistics_source === null).passengers = 0;
  assert.throws(() => buildInfrastructureCatalog(filled, sources), /unjoined passengers must remain null/);
});

test("malicious search, airport, port and source content is escaped and unsafe source URLs are not emitted", () => {
  const changed = clone(), changedSources = structuredClone(sources);
  changed.airports.find((row) => row.id === "ourairports-27190").name = `<img src=x onerror="alert('x')">`;
  changed.ports[0].name = `<svg onload="alert('port')">`;
  changedSources.find((source) => source.id === "ourairports").title = `OurAirports"><script>alert("x")</script>`;
  changedSources.find((source) => source.id === "caac_2024").homepage = "javascript:alert('x')";
  const html = renderInfrastructureCatalog(changed, changedSources, "", { query: `<img src=x onerror="alert('x')">` });
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("<svg onload="), false);
  assert.equal(html.includes("<script>alert"), false);
  assert.equal(html.includes('href="javascript:'), false);
  assert.ok(html.includes("&lt;img src=x") && html.includes("&lt;svg onload=") && html.includes("OurAirports&quot;&gt;&lt;script&gt;"));
});

test("loading, unavailable and failed states are explicit and do not render substitute records", () => {
  for (const status of ["loading", "unavailable", "failed"]) {
    const html = renderInfrastructureStatus(status, new Error(`<b>${status}</b>`));
    assert.ok(html.includes(`data-status="${status}"`) && html.includes('role="status"'));
    assert.ok(!html.includes("data-infrastructure-airport") && !html.includes("data-infrastructure-port"));
    assert.ok(!html.includes(`<b>${status}</b>`));
  }
});

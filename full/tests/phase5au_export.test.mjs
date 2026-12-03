import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildExplorerModel, paginateExplorerRows, selectExplorerRows } from "../web/js/ext/advisors/explorerCore.js";
import { EXPLORER_STABLE_ID_HEADER, buildExplorerExport, explorerExportFilename } from "../web/js/ext/advisors/explorerExport.js";

const load = (name) => JSON.parse(readFileSync(new URL(`../web/data/${name}.json`, import.meta.url), "utf8"));
const stateFor = (columns, extra = {}) => ({ query: "", columns, filter: null, sort: { field: "name", direction: "asc" }, page: 1, ...extra });

function parseCsv(csv) {
  assert.ok(csv.startsWith("\uFEFF"));
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 1; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(value); value = ""; }
    else if (char === "\r" && csv[i + 1] === "\n") { row.push(value); rows.push(row); row = []; value = ""; i++; }
    else value += char;
  }
  assert.equal(quoted, false);
  assert.equal(value, ""); assert.deepEqual(row, []);
  return rows;
}

function fixtureLevel(rows) {
  return {
    id: "cities",
    fields: [
      { key: "name", label: "中文名称", type: "text", unit: "" },
      { key: "t", label: "文本", type: "text", unit: "" },
      { key: "n", label: "真实数值", type: "number", unit: "人" },
      { key: "other", label: "未选择", type: "text", unit: "" },
    ],
    rows: rows.map((row, sourceIndex) => ({ sourceIndex, search: `${row.id} ${row.name} ${row.v.t || ""}`.toLowerCase(), ...row })),
  };
}

test("UTF-8 BOM, CRLF, Chinese, commas, quotes and embedded CR/LF round-trip with selected column order", () => {
  const level = fixtureLevel([
    { id: 'id,"一', name: "北京", v: { name: "北京", t: "中文，\"引号\"\r\n第二行", n: 0, other: "不得导出" } },
    { id: "id-2", name: "上海", v: { name: "上海", t: null, n: -12.5, other: "不得导出" } },
  ]);
  const result = buildExplorerExport(level, stateFor(["t", "name", "n"]));
  assert.equal(result.filename, "chinaciv-explorer-cities.csv");
  assert.equal(result.rowCount, 2);
  assert.deepEqual(result.columns, ["row.id", "t", "name", "n"]);
  assert.ok(result.csv.includes("\r\n")); assert.ok(!result.csv.slice(1).replaceAll("\r\n", "").includes("\n"));
  assert.ok(result.csv.includes('"中文，""引号""\r\n第二行"'));
  const rows = parseCsv(result.csv);
  assert.deepEqual(rows[0], [EXPLORER_STABLE_ID_HEADER, "文本（t）", "中文名称（name）", "真实数值 · 人（n）"]);
  assert.deepEqual(rows[1], ['id,"一', "中文，\"引号\"\r\n第二行", "北京", "0"]);
  assert.deepEqual(rows[2], ["id-2", "", "上海", "-12.5"]);
  assert.ok(!result.csv.includes("不得导出"));
});

test("optional-whitespace formula text is prefixed while finite negative numbers remain numeric", () => {
  const dangerous = ["=1+1", "  +SUM(A1:A2)", "\t-2+3", "\r\n@command", "   =cmd", "-12.5"];
  const level = fixtureLevel(dangerous.map((text, index) => ({
    id: `formula-${index}`, name: text, v: { name: text, t: text, n: index === 0 ? -42 : index, other: null },
  })));
  const result = buildExplorerExport(level, stateFor(["name", "t", "n"]));
  const rows = parseCsv(result.csv).slice(1);
  rows.forEach((row) => {
    const index = Number(row[0].split("-").at(-1));
    assert.equal(row[1], `'${dangerous[index]}`); assert.equal(row[2], `'${dangerous[index]}`);
  });
  assert.equal(rows.find((row) => row[0] === "formula-0")[3], "-42");
  assert.ok(result.csv.includes(',"-42"') === false);
  assert.ok(result.csv.includes(",-42\r\n"));
  assert.ok(result.csv.includes('"\t-2+3"') === false);
  assert.ok(result.csv.includes('"\'\t-2+3"'));
});

test("null, zero and invalid values never become undefined, NaN or Infinity", () => {
  const level = fixtureLevel([
    { id: "zero", name: "零", v: { name: "零", t: "0", n: 0, other: null } },
    { id: "null", name: "空", v: { name: "空", t: null, n: null, other: null } },
    { id: "nan", name: "非法", v: { name: "非法", t: undefined, n: NaN, other: null } },
    { id: "infinity", name: "非法", v: { name: "非法", t: Infinity, n: Infinity, other: null } },
    { id: "negative-infinity", name: "非法", v: { name: "非法", t: -Infinity, n: -Infinity, other: null } },
  ]);
  const result = buildExplorerExport(level, stateFor(["name", "t", "n"], { sort: { field: "name", direction: "asc" } }));
  assert.ok(!/undefined|NaN|Infinity/.test(result.csv));
  const rows = parseCsv(result.csv);
  assert.deepEqual(rows.find((row) => row[0] === "zero").slice(1), ["零", "0", "0"]);
  for (const id of ["null", "nan", "infinity", "negative-infinity"]) assert.deepEqual(rows.find((row) => row[0] === id).slice(2), ["", ""]);
  const empty = buildExplorerExport({ ...level, rows: [] }, stateFor(["name", "n"]));
  assert.equal(empty.rowCount, 0); assert.equal(parseCsv(empty.csv).length, 1);
});

test("real selectExplorerRows filtering, search and stable sorting export every result beyond page two", () => {
  const source = Array.from({ length: 305 }, (_, index) => ({
    id: `row-${String(index).padStart(3, "0")}`, name: `记录 ${index}`,
    v: { name: `记录 ${index}`, t: index % 2 ? "保留" : "排除", n: index % 20, other: null },
  }));
  const level = fixtureLevel(source);
  const state = stateFor(["name", "n"], {
    query: "row", filter: { field: "n", op: ">=", value: 5 }, sort: { field: "n", direction: "desc" }, page: 2,
  });
  const selected = selectExplorerRows(level, state), secondPage = paginateExplorerRows(selected, state.page);
  const result = buildExplorerExport(level, state, selected), rows = parseCsv(result.csv);
  assert.ok(selected.length > 200); assert.equal(secondPage.page, 2); assert.equal(secondPage.pageRows.length, 100);
  assert.equal(result.rowCount, selected.length); assert.equal(rows.length, selected.length + 1);
  assert.deepEqual(rows.slice(1).map((row) => row[0]), selected.map((row) => row.id));
  assert.deepEqual(rows.slice(1).map((row) => row[2]), selected.map((row) => String(row.v.n)));
  assert.ok(rows.slice(1).some((row) => row[0] === secondPage.pageRows[0].id));
  assert.equal(state.page, 2);
});

test("production Chinese identity, real zero and null statistics remain field-exact", () => {
  const model = buildExplorerModel({
    states: load("states"), cities: load("cities"), adminAreas: load("admin_areas"), resources: load("resources"),
    infrastructure: load("infrastructure"), disasters: load("disasters"),
  });
  const cityState = stateFor(["name", "id", "scalerank", "official_gdp"], { query: " ＳＨＡＮＧＨＡＩ， " });
  const city = parseCsv(buildExplorerExport(model.levels.cities, cityState).csv);
  assert.deepEqual(city[1], ["ne-1159151605", "上海", "ne-1159151605", "0", "5392700"]);
  const countyState = stateFor(["name", "adcode", "population", "gdp"], { query: "110101" });
  const county = parseCsv(buildExplorerExport(model.levels.counties, countyState).csv);
  assert.deepEqual(county[1], ["110101", "东城区", "110101", "", ""]);
});

test("filename uses only a legal level token and never query or path input", () => {
  assert.equal(explorerExportFilename({ id: "counties" }), "chinaciv-explorer-counties.csv");
  assert.equal(explorerExportFilename({ id: "power_2-test" }), "chinaciv-explorer-power_2-test.csv");
  for (const id of ["../../etc/passwd", "县级", "cities.csv", "cities/evil", "cities\\evil", "cities?query=x", ""]) {
    assert.equal(explorerExportFilename({ id }), "chinaciv-explorer-records.csv");
  }
  const level = fixtureLevel([{ id: "one", name: "一", v: { name: "一", t: "一", n: 1, other: null } }]);
  const result = buildExplorerExport(level, stateFor(["name"], { query: "../../=unsafe@path" }));
  assert.equal(result.filename, "chinaciv-explorer-cities.csv"); assert.ok(!result.filename.includes("unsafe"));
});

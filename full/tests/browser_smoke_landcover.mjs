import { createHash } from "node:crypto";

export const PHASE5W_STATUS = "partial_phase_5w";
export const PHASE5W_PHYSICAL_STATUS = "partial_phase_5w_beijing_tianjin_hebei_shanxi_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan";
export const PHASE5W_PROVINCES = ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"];

export const PHASE5W_BATCHES = [
  { id: "phase5b_jiangsu_zhejiang", cells: 192, valid: 4588441, matched: 4588441, noData: 0, hash: "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468" },
  { id: "phase5f_anhui_shanghai", cells: 134, valid: 3252912, matched: 3252912, noData: 0, hash: "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71" },
  { id: "phase5g_shandong", cells: 135, valid: 3651571, matched: 3651571, noData: 0, hash: "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8" },
  { id: "phase5h_jiangxi", cells: 138, valid: 3516230, matched: 3516230, noData: 0, hash: "65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c" },
  { id: "phase5i_fujian", cells: 106, valid: 2590293, matched: 2590293, noData: 0, hash: "ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915" },
  { id: "phase5j_henan", cells: 137, valid: 3718862, matched: 3718862, noData: 0, hash: "1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71" },
  { id: "phase5k_hubei", cells: 155, valid: 4047096, matched: 4047096, noData: 0, hash: "9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c" },
  { id: "phase5l_hunan", cells: 173, valid: 4465959, matched: 4465959, noData: 0, hash: "238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953" },
  { id: "phase5m_guangdong", cells: 159, valid: 3687944, matched: 3690814, noData: 2870, hash: "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6" },
  { id: "phase5n_guangxi", cells: 191, valid: 4848672, matched: 4848672, noData: 0, hash: "6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f" },
  { id: "phase5o_hainan", cells: 43, valid: 739955, matched: 746499, noData: 6544, hash: "4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c" },
  { id: "phase5p_chongqing", cells: 79, valid: 1776514, matched: 1776514, noData: 0, hash: "25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf" },
  { id: "phase5q_sichuan", cells: 370, valid: 10548088, matched: 10548088, noData: 0, hash: "83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e" },
  { id: "phase5r_guizhou", cells: 148, valid: 3685855, matched: 3685855, noData: 0, hash: "cb3208d20e3ecd72669171f04aeaa91927ab36e2e23bf6f9dd09ad4c143b880c" },
  { id: "phase5s_yunnan", cells: 308, valid: 7899001, matched: 7899001, noData: 0, hash: "05c44240d21f94358c051ed209b3a8915c35addc1d178c316050234b25f08655" },
  { id: "phase5u_beijing", cells: 20, valid: 400133, matched: 400133, noData: 0, hash: "5ce62bbfd354f40bf057d44968ab3fbd5f63bc7a85fc941336ec18ce313bc647" },
  { id: "phase5v_tianjin", cells: 15, valid: 291424, matched: 291424, noData: 0, hash: "dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d" },
  { id: "phase5v_hebei", cells: 175, valid: 4553934, matched: 4553934, noData: 0, hash: "4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0" },
  { id: "phase5w_shanxi", cells: 127, valid: 3687551, matched: 3687551, noData: 0, hash: "1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9" },
];

export const PHASE5W_CITY_ANCHORS = [
  { id: "ne-1159151385", adcode: "320100", cell: 8635, valid: 35721, tree: 0.36692702 },
  { id: "ne-1159149925", adcode: "330200", cell: 9373, valid: 34859, tree: 0.56349865 },
  { id: "ne-1159151365", adcode: "140100", cell: 6668, valid: 38394, tree: 0.2993176 },
  { id: "ne-1159146991", adcode: null, cell: 5937, valid: 39466, tree: 0.02576902 },
];

export const PHASE5W_CELL_HASHES = Object.freeze({
  phase5vBaseline: "f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb",
  shanxi: "1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9",
  current: "c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe",
});

function pythonFloat(value) {
  if (value === 0) return Object.is(value, -0) ? "-0.0" : "0.0";
  const exponent = Number(value.toExponential().split("e")[1]);
  if (exponent < -4 || exponent >= 16) {
    const [mantissa] = value.toExponential().split("e");
    return `${mantissa}e${exponent >= 0 ? "+" : "-"}${String(Math.abs(exponent)).padStart(2, "0")}`;
  }
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

function canonicalStringify(value, floatField = false) {
  if (typeof value === "number") return floatField ? pythonFloat(value) : JSON.stringify(value);
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((row) => canonicalStringify(row)).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key], floatField || key === "class_shares" || key === "pct")}`).join(",")}}`;
}

export function canonicalDigest(value) {
  return createHash("sha256").update(canonicalStringify(value)).digest("hex");
}

const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);
const contractCheck = (name, actual, expected) => ({ name, pass: same(actual, expected), evidence: { actual, expected } });

export function landcoverContractChecks(doc, world, cities) {
  const coverage = doc.coverage || {};
  const batchRows = PHASE5W_BATCHES.map((expected) => {
    const batch = doc.batches?.[expected.id] || {};
    return {
      id: expected.id,
      cells: batch.covered_cells,
      valid: batch.valid_samples,
      matched: batch.matched_samples,
      noData: batch.no_data_samples,
      hash: canonicalDigest(batch.cells || {}),
    };
  });
  const oldIds = PHASE5W_BATCHES.filter((row) => row.id !== "phase5w_shanxi").map((row) => row.id);
  const oldCells = new Set(oldIds.flatMap((id) => Object.keys(doc.batches?.[id]?.cells || {})));
  const shanxiCells = new Set(Object.keys(doc.batches?.phase5w_shanxi?.cells || {}));
  const overlap = [...shanxiCells].filter((cell) => oldCells.has(cell)).length;
  const phase5f = doc.phase_5f_batch || {}, phase5s = doc.phase_5s_batch || {};
  const phase5u = doc.phase_5u_batch || {}, phase5v = doc.phase_5v_batch || {}, phase5w = doc.phase_5w_batch || {};
  const batchTotals = batchRows.reduce((sum, row) => ({
    valid: sum.valid + (row.valid || 0), matched: sum.matched + (row.matched || 0), noData: sum.noData + (row.noData || 0),
  }), { valid: 0, matched: 0, noData: 0 });
  const additiveActual = {
    phase5f: { baseCells: phase5f.base_covered_cells, baseValid: phase5f.base_valid_samples, combinedCells: phase5f.combined_covered_cells, combinedValid: phase5f.combined_valid_samples },
    phase5s: { baseCells: phase5s.base_covered_cells, baseValid: phase5s.base_valid_samples, yunnanCells: doc.batches?.phase5s_yunnan?.covered_cells, yunnanValid: doc.batches?.phase5s_yunnan?.valid_samples },
    phase5u: { baseCells: phase5u.base_covered_cells, baseValid: phase5u.base_valid_samples, beijingCells: doc.batches?.phase5u_beijing?.covered_cells, beijingValid: doc.batches?.phase5u_beijing?.valid_samples },
    phase5v: { baseCells: phase5v.base_covered_cells, baseValid: phase5v.base_valid_samples, tianjinCells: doc.batches?.phase5v_tianjin?.covered_cells, tianjinValid: doc.batches?.phase5v_tianjin?.valid_samples, hebeiCells: doc.batches?.phase5v_hebei?.covered_cells, hebeiValid: doc.batches?.phase5v_hebei?.valid_samples, combinedCells: phase5w.base_covered_cells, combinedValid: phase5w.base_valid_samples },
    phase5w: { baseCells: phase5w.base_covered_cells, baseValid: phase5w.base_valid_samples, baseMatched: phase5w.base_matched_samples, baseNoData: phase5w.base_no_data_samples, baseHash: phase5w.base_cell_sha256, shanxiCells: doc.batches?.phase5w_shanxi?.covered_cells, shanxiValid: doc.batches?.phase5w_shanxi?.valid_samples, overlap, netNew: shanxiCells.size - overlap, cellDelta: coverage.covered_cells_delta_from_phase_5v, validDelta: coverage.valid_samples_delta_from_phase_5v, shanxiHash: canonicalDigest(doc.batches?.phase5w_shanxi?.cells || {}), currentHash: canonicalDigest(doc.cells || {}) },
    batchTotals,
  };
  const additiveExpected = {
    phase5f: { baseCells: 192, baseValid: 4588441, combinedCells: 282, combinedValid: 7841353 },
    phase5s: { baseCells: 1786, baseValid: 55118392, yunnanCells: 308, yunnanValid: 7899001 },
    phase5u: { baseCells: 2025, baseValid: 63017393, beijingCells: 20, beijingValid: 400133 },
    phase5v: { baseCells: 2045, baseValid: 63417526, tianjinCells: 15, tianjinValid: 291424, hebeiCells: 175, hebeiValid: 4553934, combinedCells: 2188, combinedValid: 68262884 },
    phase5w: { baseCells: 2188, baseValid: 68262884, baseMatched: 68272298, baseNoData: 9414, baseHash: PHASE5W_CELL_HASHES.phase5vBaseline, shanxiCells: 127, shanxiValid: 3687551, overlap: 31, netNew: 96, cellDelta: 96, validDelta: 3687551, shanxiHash: PHASE5W_CELL_HASHES.shanxi, currentHash: PHASE5W_CELL_HASHES.current },
    batchTotals: { valid: 71950435, matched: 71959849, noData: 9414 },
  };
  const anchors = PHASE5W_CITY_ANCHORS.map((expected) => {
    const city = cities.find((row) => row.id === expected.id);
    const aggregate = doc.cells?.[String(city?.cell)] || {};
    return { id: city?.id, adcode: city?.official_city?.adcode ?? null, cell: city?.cell, valid: aggregate.valid_samples, tree: aggregate.class_shares?.["10"] };
  });
  const taiwanOwner = world.states.findIndex((state) => state.fips === "710000");
  const taiwanCells = world.owner.map((owner, cell) => owner === taiwanOwner ? cell : -1).filter((cell) => cell >= 0);
  const nanjing = doc.cells?.["8635"] || {};
  const pctArrays = Object.values(world.pct || {});
  const nullActual = {
    taiwanExcluded: !doc.province_adcodes?.includes("710000"),
    taiwanCells: taiwanCells.length,
    taiwanNull: taiwanCells.every((cell) => world.cover[cell] === null && pctArrays.every((values) => values[cell] === null)),
    nullOutside: world.cover.every((value, cell) => value !== null || pctArrays.every((values) => values[cell] === null)),
    coveredCells: Object.keys(doc.cells || {}).length,
    nonNullCover: world.cover.filter((value) => value !== null).length,
    worldMatchesCells: Object.entries(doc.cells || {}).every(([cell, row]) => world.cover[cell] === row.cover && Object.entries(row.pct || {}).every(([key, value]) => world.pct?.[key]?.[cell] === value)),
    measuredZero: nanjing.class_counts?.["70"] === 0 && nanjing.class_shares?.["70"] === 0 && nanjing.pct?.snow_ice === 0,
    unavailableNull: nanjing.pct?.pasture === null,
    southChinaSea: world.geography.some((row) => row.id === "100000_JD" && row.main.length + row.inset.length > 0),
  };
  const nullExpected = { taiwanExcluded: true, taiwanCells: 24, taiwanNull: true, nullOutside: true, coveredCells: 2284, nonNullCover: 2284, worldMatchesCells: true, measuredZero: true, unavailableNull: true, southChinaSea: true };

  return [
    contractCheck("Phase 5W status, 21-province scope and 11-class crosswalk are exact", {
      version: doc.version, status: doc.status, source: doc.source, physicalStatus: world.physical?.land_cover_status,
      provinces: doc.province_adcodes, classes: doc.crosswalk?.length,
    }, { version: 18, status: PHASE5W_STATUS, source: "worldcover_2021", physicalStatus: PHASE5W_PHYSICAL_STATUS, provinces: PHASE5W_PROVINCES, classes: 11 }),
    contractCheck("Phase 5W exact cell, sample, no-data and selected/cache-byte totals", {
      gridCells: coverage.grid_cells, tiles: coverage.tile_count, covered: coverage.covered_cells, land: coverage.covered_land_cells,
      water: coverage.covered_water_cells, uncovered: coverage.uncovered_cells, valid: coverage.valid_samples, matched: coverage.matched_samples,
      noData: coverage.no_data_samples, noDataOnly: coverage.no_data_only_cells, tileBytes: coverage.tile_bytes,
      primarySelected: coverage.primary_selected_bytes, extensionSelected: coverage.extension_selected_bytes,
      primaryCache: coverage.primary_cache_bytes, primaryBudget: coverage.primary_cache_budget_bytes,
      extensionCache: coverage.extension_cache_bytes, extensionBudget: coverage.extension_cache_budget_bytes,
      combinedCache: coverage.cache_bytes, combinedBudget: coverage.cache_budget_bytes,
    }, {
      gridCells: 14640, tiles: 64, covered: 2284, land: 2128, water: 156, uncovered: 12356, valid: 71950435, matched: 71959849,
      noData: 9414, noDataOnly: 10, tileBytes: 5056633165, primarySelected: 4184751903, extensionSelected: 871881262,
      primaryCache: 4185470937, primaryBudget: 4294967296, extensionCache: 871886348, extensionBudget: 1073741824,
      combinedCache: 5057357285, combinedBudget: 5368709120,
    }),
    contractCheck("actual primary/extension cache tiers remain within their exact budgets", doc.cache_tiers?.map((row) => ({ tier: row.tier, files: row.files, bytes: row.bytes, budget: row.budget_bytes })), [
      { tier: "primary", files: 58, bytes: 4185470937, budget: 4294967296 },
      { tier: "extension", files: 11, bytes: 871886348, budget: 1073741824 },
    ]),
    contractCheck("all 19 Phase 5B–5W batch counts and canonical cell hashes are preserved", {
      ids: Object.keys(doc.batches || {}).sort(), batches: batchRows,
    }, { ids: PHASE5W_BATCHES.map((row) => row.id).sort(), batches: PHASE5W_BATCHES }),
    contractCheck("Phase 5S/5U/5V/5W additive increments, 31 overlaps and canonical hashes reconcile", additiveActual, additiveExpected),
    contractCheck("Nanjing/Ningbo/Taiyuan/Datong IDs, adcodes, cells and source aggregates are exact", anchors, PHASE5W_CITY_ANCHORS),
    contractCheck("Taiwan, null-outside, South China Sea and measured-zero/unavailable-null semantics survive", nullActual, nullExpected),
  ];
}

export function assertLandcoverContract(doc, world, cities) {
  const checks = landcoverContractChecks(doc, world, cities);
  const failures = checks.filter((row) => !row.pass);
  if (failures.length) throw new Error(`Phase 5W land-cover contract failed: ${JSON.stringify(failures)}`);
  return checks;
}

"""Phase 5W Shanxi exact pixels, additive batches and immutable Phase 5V inputs."""

import copy
import hashlib
import json
import math
import subprocess
import unittest
import urllib.request
from functools import cache
from pathlib import Path
from unittest.mock import patch

from pipeline import check as production_check
from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core import fetch as fetch_core
from pipeline.core.worldcover import CLASS_IDS, CogReader, geometry_intersects_rect
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, MAX_EXTENSION_CACHE_BYTES, MAX_TOTAL_CACHE_BYTES,
    PHASE5V_PROVINCES, PHASE5V_TILE_FILES, PHASE5W_BATCH_TILE_FILES,
    PHASE5W_NEW_PROVINCES, PHASE5W_NEW_TILE_FILES, TILE_FILES,
    WorldCoverEastChina, exact_selection, read_index, resolve_worldcover_file,
    worldcover_extension_dir,
)
from test_phase5b import independent_cell_recompute
from test_phase5v import (
    HISTORICAL_BATCH_IDS as PRE_PHASE5V_BATCH_IDS,
    HISTORICAL_CELL_SHA256 as PRE_PHASE5V_CELL_SHA256,
    OLD_TILE_SHA256 as PRE_PHASE5V_TILE_SHA256, NEW_HASHES as PHASE5V_NEW_HASHES,
    PROTECTED_WEB_SHA256, WORLD_PROTECTED_SHA256,
    canonical_digest, combine,
)
from _support import OUT, requires_files, requires_inputs, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
PRIMARY = ROOT / "data" / "cache" / "worldcover_2021"
NEW_BYTES = {"ESA_WorldCover_10m_2021_v200_N36E108_Map.tif": 125186941}
NEW_HASHES = {"ESA_WorldCover_10m_2021_v200_N36E108_Map.tif": "dced9fe500a2c0575a859857a25119ffe64bf8da2321cefc96c02b8144759fe3"}
OLD_TILE_SHA256 = {**PRE_PHASE5V_TILE_SHA256, **PHASE5V_NEW_HASHES}
HISTORICAL_BATCH_IDS = [*PRE_PHASE5V_BATCH_IDS, "phase5v_tianjin", "phase5v_hebei"]
HISTORICAL_CELL_SHA256 = [
    *PRE_PHASE5V_CELL_SHA256,
    "dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d",
    "4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0",
]
HISTORICAL_BATCH_METADATA_SHA256 = {
    "phase5b_jiangsu_zhejiang": "e2d0ce24697a18b90bc285cad7ba8b84ee070ad45cf1aa086b4e6467f96f44b7",
    "phase5f_anhui_shanghai": "ee3cd4be958d4cd5cbb394191ae2aa0ceca930d460d86a0ec6f853c5e7a233e7",
    "phase5g_shandong": "7cb5c6074dcbfce46ee446bb48bb1ee4f43749d670bc58a780a82282fdf9b080",
    "phase5h_jiangxi": "e195a19bf93061b53f1e6682f77186a4136ca12046be6927231d2c6216d15dbd",
    "phase5i_fujian": "661bc8d72ae3f1b8f8196b19f6607fbb90ca12653226cb5c75c9fb9a555e242a",
    "phase5j_henan": "fb246bb7db780bc9466fa0a411b8a903d520e9cbb0b779c73798c53863c1dff0",
    "phase5k_hubei": "da097d02a0c4d542cfaf01a687be654ecfb63ce696f6802a3fc1dffcb3fba708",
    "phase5l_hunan": "7d6386583f5cddc0549377e2541a0950555273916a3fc42875de792db2625708",
    "phase5m_guangdong": "100ebb9522fb944f127cbaa896d0972b5d14fc11a1f66f088ebb83caaa82ced7",
    "phase5n_guangxi": "2b69f28d990df45309af467bd08d878a3922f230465f46208362c994c3bcdaf2",
    "phase5o_hainan": "012ad5ebd984da4913d845f1e256462ac6275eeda6cf8b58b22dc7f1f634be69",
    "phase5p_chongqing": "5abca64dc03a6edb23d05104757121f9b5f41fc634f808db29e7f9a92e3b5e93",
    "phase5q_sichuan": "3655d8e8fdf29b2540e256d801fe73ddd8bdcefabf39ba6109b559725f15ec8b",
    "phase5r_guizhou": "9f575c4e0eb59e1bec9025e16eb081d8c4d227e74e4d046810e49bc652490acb",
    "phase5s_yunnan": "5e0ba55c83dc15ead38ce9c8c68e976f10f3f88efca7eb40e77213b479e36dbe",
    "phase5u_beijing": "62a8c579ec4b41bdf2f0f056af13c8ceb57aa97077db6567a53d8e3e0c67e251",
    "phase5v_hebei": "bdcc13f5f479752ccc05d6b2a8656093294403cd098699e82d10a4cc71796eb8",
    "phase5v_tianjin": "87bf12f90394d4586ad47cc5d8cee35466fa2e041a5c95d53b4c370dace35639",
}
EXPECTED_COVERAGE = {'class_samples': {'10': 37110381,
                   '100': 305716,
                   '20': 28778,
                   '30': 11512102,
                   '40': 16369152,
                   '50': 3642545,
                   '60': 884202,
                   '70': 19753,
                   '80': 1939398,
                   '90': 135225,
                   '95': 3183},
 'covered_cells': 2284,
 'covered_land_cells': 2128,
 'covered_water_cells': 156,
 'matched_samples': 71959849,
 'no_data_only_cells': 10,
 'no_data_samples': 9414,
 'province_cells': {'110000': 11,
                    '120000': 8,
                    '130000': 115,
                    '140000': 96,
                    '310000': 4,
                    '320000': 62,
                    '330000': 66,
                    '340000': 84,
                    '350000': 75,
                    '360000': 101,
                    '370000': 100,
                    '410000': 101,
                    '420000': 118,
                    '430000': 132,
                    '440000': 111,
                    '450000': 148,
                    '460000': 23,
                    '500000': 49,
                    '510000': 306,
                    '520000': 106,
                    '530000': 235},
 'uncovered_cells': 12356,
 'valid_samples': 71950435}
EXPECTED_SHANXI = {'class_samples': {'10': 908672,
                   '100': 1,
                   '20': 1,
                   '30': 1597887,
                   '40': 983195,
                   '50': 132255,
                   '60': 51435,
                   '70': 0,
                   '80': 13935,
                   '90': 170,
                   '95': 0},
 'covered_cells': 127,
 'matched_samples': 3687551,
 'no_data_only_cells': 0,
 'no_data_samples': 0,
 'valid_samples': 3687551}
CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N33E108_Map.tif': 343817,
 'ESA_WorldCover_10m_2021_v200_N33E111_Map.tif': 2072588,
 'ESA_WorldCover_10m_2021_v200_N36E108_Map.tif': 255294,
 'ESA_WorldCover_10m_2021_v200_N36E111_Map.tif': 2073357,
 'ESA_WorldCover_10m_2021_v200_N36E114_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N39E111_Map.tif': 715923,
 'ESA_WorldCover_10m_2021_v200_N39E114_Map.tif': 1956625}
CITY_ANCHORS = [['ne-1159151365', '140100', 6668, 38394, 0.2993176], ['ne-1159146991', None, 5937, 39466, 0.02576902]]
BATCH_CELL_SHA256 = '1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9'
TOTAL_CELL_SHA256 = 'c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe'
RECOMPUTE_CELLS = [6668, 5937, 6300, 6669, 7034, 7400, 5938]
RECOMPUTE_CELL_OWNERS = {}
EXPECTED_BROWSER_ASSERTIONS = 74


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def short_tile(lon, lat):
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


class Phase5WSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_worldcover(*PHASE5W_NEW_TILE_FILES)
    @requires_interim("worldcover_2021")
    @requires_files(OUT / "progress" / "phase5w-exact-plan-preacquisition.json", reason="requires the independently frozen Phase 5W preacquisition plan")
    def test_exact_full_geometry_inventory_tiers_urls_bytes_hashes_and_budgets(self):
        source = WorldCoverEastChina()
        paths = source.index_paths()
        index = read_index(paths)
        self.assertEqual(len(index), 2651)
        self.assertEqual([path.stat().st_size for path in paths], [260114, 260202, 169300])
        self.assertEqual([hashlib.sha256(path.read_bytes()).hexdigest() for path in paths], [
            "2a6c4d6c7cc8ab39473ca3e05e0567e0c9b980edbc5d09bd480ba054b53e5f28",
            "9f162f28d8f361c0a425dfd80380f0231a59360de3bee5548dbf998f2ed3ff7d",
            "d7955c715a78d29b4f2c261babf6da6adca34f247434abb8e0df96198d4215b4",
        ])
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5V_PROVINCES)], PHASE5V_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5W_NEW_PROVINCES)], PHASE5W_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual((len(plan), len(PHASE5V_TILE_FILES), len(PHASE5W_NEW_TILE_FILES)), (64, 63, 1))
        self.assertEqual(sum(row["bytes"] for row in plan), 5056633165)
        self.assertEqual(sum(row["bytes"] for row in plan if row["cache_tier"] == "primary"), 4184751903)
        self.assertEqual(sum(row["bytes"] for row in plan if row["cache_tier"] == "extension"), 871881262)
        extension = worldcover_extension_dir()
        self.assertEqual(extension.name, "worldcover_2021")
        self.assertFalse(extension.is_relative_to(ROOT))
        self.assertEqual(len([p for p in PRIMARY.iterdir() if p.is_file()]), 58)
        self.assertEqual(sum(p.stat().st_size for p in PRIMARY.iterdir() if p.is_file()), 4185470937)
        self.assertEqual(len([p for p in extension.iterdir() if p.is_file()]), 11)
        self.assertEqual(sum(p.stat().st_size for p in extension.iterdir() if p.is_file()), 871886348)
        extension_manifest = json.loads((extension / "manifest.json").read_text())
        expected_extension = {row["file"] for row in plan if row["cache_tier"] == "extension"}
        self.assertEqual(set(extension_manifest), expected_extension)
        self.assertEqual(len(expected_extension), 10)
        name = PHASE5W_NEW_TILE_FILES[0]
        self.assertFalse((PRIMARY / name).exists())
        resolved = resolve_worldcover_file(name)
        self.assertEqual((resolved.tier, resolved.bytes, resolved.sha256), ("extension", NEW_BYTES[name], NEW_HASHES[name]))
        self.assertEqual(resolved.entry["url"], resolved.entry["final_url"])
        self.assertEqual(resolved.entry["url"], BASE + "v200/2021/map/" + name)
        self.assertIsNotNone(resolved.entry["retrieved"])
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5w_batch"]
        self.assertEqual((frozen["selected_bytes"], frozen["cache_bytes"]), (5056633165, 5057357285))
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], MAX_EXTENSION_CACHE_BYTES)
        self.assertLessEqual(frozen["cache_bytes"], MAX_TOTAL_CACHE_BYTES)
        self.assertEqual(batch["added_tile_files"], PHASE5W_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 125186941)
        self.assertEqual(batch["added_cache_tier"], "extension")
        self.assertEqual(batch["base_cell_sha256"], "f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb")
        self.assertEqual(batch["tile_files"], PHASE5W_BATCH_TILE_FILES)
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (1, 1, 468))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 7)
        self.assertEqual(batch["unpublished_no_data_tiles"], [])
        preacquisition = json.loads((OUT / "progress" / "phase5w-exact-plan-preacquisition.json").read_text())
        self.assertEqual(preacquisition["totals"]["new_download_bytes"], 125186941)
        self.assertEqual(preacquisition["totals"]["new_download_count"], 1)
        self.assertEqual(preacquisition["totals"]["extension"]["manifest_growth_reserve_bytes"], 1048576)
        self.assertEqual(preacquisition["theoretical_unpublished_tiles"], [])
        self.assertEqual([row["file"] for row in preacquisition["tiles"] if row["action"] == "verified_reuse"], [name for name in PHASE5W_BATCH_TILE_FILES if name not in PHASE5W_NEW_TILE_FILES])
        raw_path = ROOT.parent / "data" / "raw" / "china_provinces.geojson"
        self.assertEqual(hashlib.sha256(raw_path.read_bytes()).hexdigest(), "99adfeded5223848bbe37a0a12f8023e11ee12161c7800521c27db42fdeac275")
        raw = json.loads(raw_path.read_text())
        feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == "140000")
        polygons = feature["geometry"]["coordinates"]
        self.assertEqual(feature["geometry"]["type"], "MultiPolygon")
        self.assertEqual((len(polygons), sum(map(len, polygons)), sum(len(r) for p in polygons for r in p)), (1, 1, 468))
        theoretical = set()
        for polygon in polygons:
            xs = [point[0] for ring in polygon for point in ring]
            ys = [point[1] for ring in polygon for point in ring]
            for lon in range(math.floor(min(xs) / 3) * 3, math.floor(max(xs) / 3) * 3 + 1, 3):
                for lat in range(math.floor(min(ys) / 3) * 3, math.floor(max(ys) / 3) * 3 + 1, 3):
                    geometry = {"type": "MultiPolygon", "coordinates": [polygon]}
                    if geometry_intersects_rect(geometry, lon, lat, lon + 3, lat + 3):
                        theoretical.add(f"ESA_WorldCover_10m_2021_v200_{short_tile(lon, lat)}_Map.tif")
        self.assertEqual(theoretical, set(PHASE5W_BATCH_TILE_FILES))
        self.assertEqual(theoretical - {row["file"] for row in index}, set())

    @requires_worldcover(*PHASE5W_NEW_TILE_FILES)
    def test_new_cog_embedded_licence_fixed_pixels_and_no_redownload(self):
        reader = CogReader(resolve_worldcover_file(PHASE5W_NEW_TILE_FILES[0]).path)
        try:
            self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
            self.assertEqual((reader.scalar(258), reader.scalar(259), reader.scalar(277)), (8, 8, 1))
            self.assertEqual(reader.scalar(42113, text=True), "0")
            self.assertAlmostEqual(reader.pixel_width, 1 / 12000)
            metadata = reader.scalar(42112, text=True)
            for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                self.assertIn(text, metadata)
            coordinates = [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]
            self.assertEqual([reader.sample(row, col) for row, col in coordinates], [30, 30, 30, 30, 30])
        finally:
            reader.close()
        with patch.object(fetch_core, "OFFLINE", True), patch.object(urllib.request, "urlopen", side_effect=AssertionError("verified cache triggered network I/O")):
            WorldCoverEastChina().fetch()

    @requires_worldcover(*OLD_TILE_SHA256)
    def test_all_63_old_tile_hashes_and_primary_inventory_are_immutable(self):
        self.assertEqual(len(OLD_TILE_SHA256), 63)
        for name, expected in OLD_TILE_SHA256.items():
            self.assertEqual(resolve_worldcover_file(name).sha256, expected, name)
        primary_names = {p.name for p in PRIMARY.iterdir() if p.is_file()}
        expected_primary = {name for name in OLD_TILE_SHA256 if (PRIMARY / name).is_file()}
        self.assertEqual(len(expected_primary), 54)
        self.assertEqual(primary_names, expected_primary | {"manifest.json", "s3_v200_2021_map_index.xml", "s3_v200_2021_map_index_page_02.xml", "s3_v200_2021_map_index_page_03.xml"})
        self.assertEqual(hashlib.sha256((PRIMARY / "manifest.json").read_bytes()).hexdigest(), "09cae81c7d55813d88e57d2264496cb5667b3ea934f7740f38172400ad4f4f93")


class Phase5WOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")
        cls.previous = [cls.doc["batches"][key] for key in HISTORICAL_BATCH_IDS]
        cls.shanxi = cls.doc["batches"]["phase5w_shanxi"]

    def test_actual_coverage_batch_tiles_overlap_and_budgets(self):
        for value in (EXPECTED_COVERAGE, EXPECTED_SHANXI, CURRENT_TILE_SAMPLES, CITY_ANCHORS, BATCH_CELL_SHA256, TOTAL_CELL_SHA256, RECOMPUTE_CELLS):
            self.assertIsNotNone(value)
        coverage = self.doc["coverage"]
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        for key, expected in EXPECTED_SHANXI.items():
            self.assertEqual(self.shanxi[key], expected, key)
        self.assertEqual((coverage["grid_cells"], coverage["tile_count"]), (14640, 64))
        self.assertEqual((coverage["tile_bytes"], coverage["primary_cache_bytes"], coverage["extension_cache_bytes"], coverage["cache_bytes"]), (5056633165, 4185470937, 871886348, 5057357285))
        self.assertEqual(coverage["covered_cells_delta_from_phase_5v"], coverage["covered_cells"] - 2188)
        self.assertEqual(coverage["valid_samples_delta_from_phase_5v"], coverage["valid_samples"] - 68262884)
        self.assertEqual({row["file"] for row in coverage["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in coverage["tiles"]), coverage["matched_samples"])
        tile_samples = {row["file"]: row["samples"] for row in coverage["tiles"]}
        self.assertEqual({name: tile_samples[name] for name in PHASE5W_BATCH_TILE_FILES}, CURRENT_TILE_SAMPLES)
        self.assertEqual(self.shanxi["province_adcodes"], ["140000"])
        self.assertEqual(self.shanxi["tile_files"], PHASE5W_BATCH_TILE_FILES)
        self.assertEqual(self.shanxi["new_cache_tile_files"], PHASE5W_NEW_TILE_FILES)
        combined5v = combine(self.previous)
        overlap = set(combined5v) & set(self.shanxi["cells"])
        net_new = set(self.shanxi["cells"]) - set(combined5v)
        self.assertEqual(coverage["covered_cells_delta_from_phase_5v"], len(net_new))
        self.assertEqual(coverage["valid_samples_delta_from_phase_5v"], self.shanxi["valid_samples"])
        for key in overlap:
            counts = empty_counts()
            for batch in [*self.previous, self.shanxi]:
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            self.assertEqual(self.doc["cells"][key], finish_counts(counts), key)
        owner_codes = {"110000", "120000", "130000", "140000", "370000", "410000", "510000"}
        owners = {code: sum(self.world["owner"][int(cell)] >= 0 and self.world["states"][self.world["owner"][int(cell)]]["fips"] == code for cell in self.shanxi["cells"]) for code in owner_codes}
        self.assertGreater(owners["140000"], 0)
        self.assertLessEqual(sum(owners.values()), len(self.shanxi["cells"]))

    def test_all_18_historical_batches_and_full_grid_additive_contract_are_exact(self):
        self.assertEqual(self.doc["version"], 18)
        self.assertEqual(self.doc["status"], "partial_phase_5w")
        self.assertEqual(self.doc["province_adcodes"], ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        self.assertEqual(set(self.doc["batches"]), set(HISTORICAL_BATCH_IDS) | {"phase5w_shanxi"})
        self.assertEqual(len(self.previous), 18)
        for batch, digest in zip(self.previous, HISTORICAL_CELL_SHA256):
            self.assertEqual(canonical_digest(batch["cells"]), digest, batch["province_adcodes"])
        self.assertEqual({key: canonical_digest(self.doc["batches"][key]) for key in HISTORICAL_BATCH_IDS}, HISTORICAL_BATCH_METADATA_SHA256)
        combined5v = combine(self.previous)
        self.assertEqual((len(combined5v), canonical_digest(combined5v)), (2188, "f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb"))
        self.assertEqual(canonical_digest(self.shanxi["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.doc["cells"]), TOTAL_CELL_SHA256)
        changed_keys = set(self.shanxi["cells"])
        for key, old in combined5v.items():
            if key not in changed_keys:
                self.assertEqual(self.doc["cells"][key], old, key)
        batches = [*self.previous, self.shanxi]
        for i in range(14640):
            key = str(i)
            counts = empty_counts()
            for batch in batches:
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            row = self.doc["cells"].get(key)
            self.assertEqual(row["class_counts"] if row else empty_counts(), counts, key)
            matched = sum(batch["matched_samples_by_cell"].get(key, 0) for batch in batches)
            no_data = sum(batch["no_data_samples_by_cell"].get(key, 0) for batch in batches)
            self.assertEqual(self.doc["matched_samples"][i], matched or None)
            self.assertEqual(self.doc["no_data_samples"][i], no_data if matched else None)
            expected = finish_counts(counts)
            if expected is None:
                self.assertIsNone(self.world["cover"][i])
                self.assertTrue(all(self.world["pct"][pct][i] is None for pct in PCT_KEYS))
            else:
                self.assertEqual(row, expected)
                self.assertEqual(self.world["cover"][i], expected["cover"])
                for pct in PCT_KEYS:
                    self.assertEqual(self.world["pct"][pct][i], expected["pct"][pct])

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5W_BATCH_TILE_FILES)
    def test_actual_cells_independent_pixel_crosstab_no_data_and_ownership(self):
        self.assertIsNotNone(RECOMPUTE_CELLS)
        provinces = interim("datav_provinces")
        source = {**interim("worldcover_2021"), "province_adcodes": ["140000"]}
        cross_table = {str(value): 0 for value in CLASS_IDS}
        for cell in RECOMPUTE_CELLS:
            with self.subTest(cell=cell):
                owner = self.world["owner"][cell]
                self.assertEqual(self.world["states"][owner]["fips"], RECOMPUTE_CELL_OWNERS.get(cell, "140000"))
                expected = self.shanxi["cells"][str(cell)]
                actual = independent_cell_recompute(cell, self.world, source, provinces)
                self.assertEqual(actual["class_counts"], expected["class_counts"])
                self.assertEqual(actual["matched_samples"], self.shanxi["matched_samples_by_cell"][str(cell)])
                self.assertEqual(actual["no_data_samples"], self.shanxi["no_data_samples_by_cell"].get(str(cell), 0))
                self.assertEqual(actual["matched_samples"], expected["valid_samples"] + actual["no_data_samples"])
                self.assertEqual(actual["distinct_source_pixels"], actual["matched_samples"])
                self.assertGreater(actual["distinct_source_pixels"], 1000)
                self.assertEqual(finish_counts(actual["class_counts"]), expected)
                for value, count in actual["class_counts"].items():
                    cross_table[value] += count
        expected_cross_table = {value: sum(self.shanxi["cells"][str(cell)]["class_counts"][value] for cell in RECOMPUTE_CELLS) for value in cross_table}
        self.assertEqual(cross_table, expected_cross_table)
        self.assertEqual(sum(cross_table.values()), sum(self.shanxi["cells"][str(cell)]["valid_samples"] for cell in RECOMPUTE_CELLS))
        self.assertGreater(sum(value > 0 for value in cross_table.values()), 3)

    def test_city_admin_catalog_and_protected_null_contracts(self):
        for name, expected_digest in PROTECTED_WEB_SHA256.items():
            path = ROOT / "web" / "data" / f"{name}.json"
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), expected_digest, name)
        self.assertIsNotNone(CITY_ANCHORS)
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["cell"], cell)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            expected = self.doc["cells"][str(cell)]
            self.assertEqual(expected["valid_samples"], valid_samples)
            self.assertEqual(expected["class_shares"]["10"], tree_share)
        validate_required_cities(self.cities)
        for city_id, adcode, cell, valid, tree in [("ne-1159151385", "320100", 8635, 35721, 0.36692702), ("ne-1159149925", "330200", 9373, 34859, 0.56349865)]:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city["official_city"]["adcode"], city["cell"]), (adcode, cell))
            self.assertEqual(self.doc["cells"][str(cell)]["valid_samples"], valid)
            self.assertEqual(self.doc["cells"][str(cell)]["class_shares"]["10"], tree)
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for county, prefecture, cell in (("140105", "140100", 6668), ("140213", "140200", 5937)):
            self.assertEqual((areas[county]["parent_adcode"], areas[county]["province_id"], areas[county]["cell"]), (prefecture, "140000", cell))
            self.assertEqual((areas[prefecture]["parent_adcode"], areas[prefecture]["province_id"]), ("140000", "140000"))
        for key, expected_digest in WORLD_PROTECTED_SHA256.items():
            self.assertEqual(canonical_digest(self.world[key]), expected_digest, key)
        taiwan = next(i for i, row in enumerate(self.world["states"]) if row["fips"] == "710000")
        taiwan_cells = [i for i, owner in enumerate(self.world["owner"]) if owner == taiwan]
        self.assertEqual(len(taiwan_cells), 24)
        self.assertTrue(all(self.world["cover"][i] is None for i in taiwan_cells))
        self.assertTrue(any(row["id"] == "100000_JD" and row["main"] + row["inset"] for row in self.world["geography"]))
        catalog = next(row for row in web("sources") if row["id"] == "worldcover_2021")
        self.assertEqual(len(catalog["files"]), 67)
        for name, expected in NEW_HASHES.items():
            row = next(row for row in catalog["files"] if row["file"] == name)
            self.assertEqual((row["cache_tier"], row["sha256"], row["bytes"]), ("extension", expected, NEW_BYTES[name]))
            self.assertIsNotNone(row["retrieved"])
        self.assertIn("山西", catalog["title"])
        self.assertIn("山西", catalog["used_for"][0])

    @requires_interim("worldcover_2021")
    def test_interim_tiers_and_rebuild_have_no_host_absolute_path(self):
        source = interim("worldcover_2021")
        serialized = json.dumps(source, ensure_ascii=False, sort_keys=True)
        self.assertNotIn("/home/", serialized)
        self.assertNotIn(str(worldcover_extension_dir()), serialized)
        self.assertEqual(len(source["selected_tiles"]), 64)
        self.assertEqual(sum(row["cache_tier"] == "extension" for row in source["selected_tiles"]), 10)
        self.assertIn("CHINACIV_WORLDCOVER_EXTENSION", source["rebuild"]["offline"])
        self.assertEqual(self.doc["cache_tiers"], source["cache_tiers"])

    def test_present_but_tampered_contract_fails(self):
        doc = copy.deepcopy(self.doc)
        cell = next(iter(doc["cells"]))
        doc["cells"][cell]["class_counts"]["10"] += 1
        report = production_check.Report()
        production_check.check_landcover(report, doc, self.world, web("lenses"))
        self.assertTrue(report.failed)

    @requires_files(OUT / "progress" / "phase5w-offline-audit.json", reason="requires the completed independent Phase 5W offline rebuild audit")
    def test_production_and_independent_offline_build_are_byte_identical(self):
        audit = json.loads((OUT / "progress" / "phase5w-offline-audit.json").read_text())
        self.assertTrue(audit["pass"])
        self.assertEqual(audit["exitCode"], 0)
        self.assertEqual(audit["json_outputs"], 40)
        self.assertTrue(all(row["identical"] for row in audit["comparisons"].values()))
        current = {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in (ROOT / "web" / "data").glob("*.json")}
        self.assertEqual(audit["after_web_sha256"], current)


class Phase5WRegistrationTest(unittest.TestCase):
    @requires_inputs(ROOT / "node_modules" / "playwright" / "package.json", reason="requires locked JavaScript dependencies (npm ci --include=dev)")
    def test_shared_browser_and_offline_fixture_registration(self):
        completed = subprocess.run(["node", "tests/phase5_landcover_acceptance.mjs", "--fixture", "--json"], cwd=ROOT, check=True, text=True, capture_output=True)
        rows = json.loads(completed.stdout)
        self.assertEqual([row["phase"] for row in rows], [f"5{letter}" for letter in "fghijklmnopqrsuvw"])
        current = rows[-1]
        self.assertEqual((current["phase"], current["expectedAssertions"], current["stageCheckCalls"]), ("5w", EXPECTED_BROWSER_ASSERTIONS, 28))
        self.assertGreater(current["stageCheckCalls"], 20)
        offline = subprocess.run(["python3", "tests/phase5_offline_audit.py", "--phase", "all", "--fixture", "--json"], cwd=ROOT, check=True, text=True, capture_output=True)
        report = json.loads(offline.stdout)
        self.assertTrue(report["pass"])
        self.assertEqual(report["buildInvocations"], 0)
        self.assertEqual([row["phase"] for row in report["stages"]], [f"Phase 5{letter.upper()}" for letter in "fghijklmnopqrsuvw"])
        self.assertEqual(report["stages"][-1]["comparisons"]["worldcover_primary_cache"]["files_before"], 1)
        self.assertEqual(report["stages"][-1]["comparisons"]["worldcover_extension_cache"]["files_before"], 1)


if __name__ == "__main__":
    unittest.main()

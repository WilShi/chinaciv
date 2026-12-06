"""Phase 5V Tianjin/Hebei exact pixels, additive batches and immutable old tiles."""

import hashlib
import json
import math
import subprocess
import unittest
import urllib.request
from functools import cache
from pathlib import Path
from unittest.mock import patch

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core import fetch as fetch_core
from pipeline.core.worldcover import CLASS_IDS, CogReader, geometry_intersects_rect
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, MAX_EXTENSION_CACHE_BYTES, MAX_TOTAL_CACHE_BYTES,
    PHASE5U_PROVINCES, PHASE5U_TILE_FILES, PHASE5V_BATCH_TILE_FILES,
    PHASE5V_HEBEI_PROVINCES, PHASE5V_HEBEI_TILE_FILES, PHASE5V_NEW_PROVINCES,
    PHASE5V_NEW_TILE_FILES, PHASE5V_TIANJIN_PROVINCES, PHASE5V_TIANJIN_TILE_FILES,
    TILE_FILES, WorldCoverEastChina, exact_selection, read_index,
    resolve_worldcover_file, worldcover_extension_dir,
)
from test_phase5b import independent_cell_recompute
from test_phase5u import (
    BATCH_CELL_SHA256 as BEIJING_CELL_SHA256,
    HISTORICAL_CELL_SHA256 as PRE_BEIJING_CELL_SHA256,
    NEW_HASHES as BEIJING_HASHES,
    OLD_TILE_SHA256 as PRE_BEIJING_TILE_SHA256,
)
from _support import requires_inputs, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
PRIMARY = ROOT / "data" / "cache" / "worldcover_2021"
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif": 85843217,
    "ESA_WorldCover_10m_2021_v200_N42E114_Map.tif": 37884850,
    "ESA_WorldCover_10m_2021_v200_N42E117_Map.tif": 67082677,
}
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif": "55f74da5eb676d03dc53908b51bd93268d472324d83f77b84a6746ee88a09552",
    "ESA_WorldCover_10m_2021_v200_N42E114_Map.tif": "a1e624e3c1bb96377f830a0ff0680085a52fb69cdbd283aaf8a896f8f548763f",
    "ESA_WorldCover_10m_2021_v200_N42E117_Map.tif": "b2cfc7c487fd8165fa992751e7f0df733878a92767360b7364cffb1e20a136b0",
}
OLD_TILE_SHA256 = {**PRE_BEIJING_TILE_SHA256, **BEIJING_HASHES}
HISTORICAL_BATCH_IDS = [
    "phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong",
    "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei",
    "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan",
    "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou", "phase5s_yunnan",
    "phase5u_beijing",
]
HISTORICAL_CELL_SHA256 = [*PRE_BEIJING_CELL_SHA256, BEIJING_CELL_SHA256]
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
EXPECTED_TIANJIN = {
    "class_samples": {"10": 22182, "100": 0, "20": 1210, "30": 19865, "40": 137904, "50": 59099, "60": 7278, "70": 0, "80": 38851, "90": 5035, "95": 0},
    "covered_cells": 15, "matched_samples": 291424, "no_data_only_cells": 0, "no_data_samples": 0, "valid_samples": 291424,
}
EXPECTED_HEBEI = {
    "class_samples": {"10": 1020617, "100": 0, "20": 4367, "30": 1141138, "40": 1843138, "50": 426447, "60": 44432, "70": 0, "80": 68201, "90": 5594, "95": 0},
    "covered_cells": 175, "matched_samples": 4553934, "no_data_only_cells": 0, "no_data_samples": 0, "valid_samples": 4553934,
}
CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N36E111_Map.tif': 2073357,
 'ESA_WorldCover_10m_2021_v200_N36E114_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N36E117_Map.tif': 1439240,
 'ESA_WorldCover_10m_2021_v200_N39E111_Map.tif': 715923,
 'ESA_WorldCover_10m_2021_v200_N39E114_Map.tif': 1956625,
 'ESA_WorldCover_10m_2021_v200_N39E117_Map.tif': 1401118,
 'ESA_WorldCover_10m_2021_v200_N42E114_Map.tif': 21760,
 'ESA_WorldCover_10m_2021_v200_N42E117_Map.tif': 128267}
CITY_ANCHORS = [['ne-1159151381', '120000', 6189, 38916, 0.03654024], ['ne-1159149907', '130100', 6672, 38325, 0.06645793]]
TIANJIN_CELL_SHA256 = "dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d"
HEBEI_CELL_SHA256 = "4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0"
TOTAL_CELL_SHA256 = 'c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe'
RECOMPUTE_CELLS = {"120000": [6189, 6066], "130000": [6672, 5947, 7160, 6549, 5943]}
RECOMPUTE_CELL_OWNERS = {("130000", 5943): "110000"}
EXPECTED_BROWSER_ASSERTIONS = 71
PROTECTED_WEB_SHA256 = {
    "admin_areas": "a0d25d3e2f7ca8f4b2aa76042e63b81651ec9f3733acc678a156e0d7a48cc954",
    "cities": "0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164",
    "states": "e0633f7e926242049c727e5f26c723f34e2c954980875a3ca7aaab75073a613f",
    "disasters": "01319ccc48bce6b806b0db82976bac506b8f5d131d8725da069fab4ef3924815",
}
WORLD_PROTECTED_SHA256 = {
    "grid": "85215859bf7ca7bf89dbdc3f8842b4d8b37dff9a23d7638933ddc499b2eabbec",
    "projection": "60e4012654d28bf90c3274a4524b95b18410276f4d9cd85596b17fcd0b6c6432",
    "owner": "49bdb1773d7c3dbba8e51acd6e251768a4ed6cd07244cf4a8c073faf51786249",
    "china_mask": "1ef23bc33d31420afca8979e72b1293f694745b4a9197a073e5aaa266e26ad9f",
    "county": "673a758c09fd4c0a5f65c5d0eb2993ade9b0fa283a4c6063142b389f811a5ae6",
    "states": "572a9d962229d4b876911d49346d15faf86d24ddad5ccb0ff6fa827d36ef40f3",
    "geography": "9a0c0152c1fae3f834d9ee818d4b4ae141f6633472e01f48116ec6fbe8df1644",
    "rivers": "db9f01e9f60eb1b2651c8307fae05163fb0fd0c16fd4276128428ff82f8c4f92",
    "lake_names": "a1f9bc61797e773038384fbd579f16707fca15e0855a070662c97521a59f5de8",
    "water": "94646e0d03e68b36ca89a280817a7d718ad1747e236f1165c62a6d7aa3271d3f",
    "elev": "14654a92a31fa0935b5e79fc490817be15db06be73e54fb52fe3f67471a3fd20",
    "elev_max": "9002be2c56a103fed4db4f642df623a9e28c15aab0231fe1c7e729c2eed81841",
    "relief": "c6eeffe72952af1ed251250aeb215da3283db68ba3891bc6d3dbb5885fb8eb67",
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def combine(batches):
    combined = {}
    for key in set().union(*(set(batch["cells"]) for batch in batches)):
        counts = empty_counts()
        for batch in batches:
            row = batch["cells"].get(key)
            if row:
                for code, value in row["class_counts"].items():
                    counts[code] += value
        combined[key] = finish_counts(counts)
    return combined


def short_tile(lon, lat):
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


class Phase5VSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_worldcover(*PHASE5V_NEW_TILE_FILES)
    @requires_interim("worldcover_2021")
    def test_exact_full_geometry_inventory_tiers_bytes_hashes_and_budgets(self):
        source = WorldCoverEastChina()
        paths = source.index_paths()
        index = read_index(paths)
        self.assertEqual(len(index), 2651)
        self.assertEqual([path.stat().st_size for path in paths], [260114, 260202, 169300])
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5U_PROVINCES)], PHASE5U_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5V_TIANJIN_PROVINCES)], PHASE5V_TIANJIN_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5V_HEBEI_PROVINCES)], PHASE5V_HEBEI_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5V_NEW_PROVINCES)], PHASE5V_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual((len(plan), len(PHASE5U_TILE_FILES), len(PHASE5V_NEW_TILE_FILES)), (64, 60, 3))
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
        for name in PHASE5V_NEW_TILE_FILES:
            self.assertFalse((PRIMARY / name).exists())
            resolved = resolve_worldcover_file(name)
            self.assertEqual((resolved.tier, resolved.bytes, resolved.sha256), ("extension", NEW_BYTES[name], NEW_HASHES[name]))
            self.assertEqual(resolved.entry["url"], resolved.entry["final_url"])
            self.assertEqual(resolved.entry["url"], BASE + "v200/2021/map/" + name)
            self.assertIsNotNone(resolved.entry["retrieved"])
            self.assertEqual(extension_manifest[name]["sha256"], NEW_HASHES[name])
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5v_batch"]
        self.assertEqual((frozen["selected_bytes"], frozen["cache_bytes"]), (5056633165, 5057357285))
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], MAX_EXTENSION_CACHE_BYTES)
        self.assertLessEqual(frozen["cache_bytes"], MAX_TOTAL_CACHE_BYTES)
        self.assertEqual(batch["added_tile_files"], PHASE5V_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 190810744)
        self.assertEqual(batch["added_cache_tier"], "extension")
        self.assertEqual(batch["base_cell_sha256"], "386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70")
        self.assertEqual(batch["scope_tile_files"], {"120000": PHASE5V_TIANJIN_TILE_FILES, "130000": PHASE5V_HEBEI_TILE_FILES})
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (6, 6, 1391))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 8)
        self.assertEqual(batch["unpublished_no_data_tiles"], [])
        raw = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        published = {row["file"] for row in index}
        for code, expected in (("120000", (2, 2, 254, 4)), ("130000", (4, 4, 1137, 8))):
            feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == code)
            polygons = feature["geometry"]["coordinates"]
            self.assertEqual(feature["geometry"]["type"], "MultiPolygon")
            self.assertEqual((len(polygons), sum(map(len, polygons)), sum(len(r) for p in polygons for r in p)), expected[:3])
            theoretical = set()
            for polygon in polygons:
                xs = [point[0] for ring in polygon for point in ring]
                ys = [point[1] for ring in polygon for point in ring]
                for lon in range(math.floor(min(xs) / 3) * 3, math.floor(max(xs) / 3) * 3 + 1, 3):
                    for lat in range(math.floor(min(ys) / 3) * 3, math.floor(max(ys) / 3) * 3 + 1, 3):
                        geometry = {"type": "MultiPolygon", "coordinates": [polygon]}
                        if geometry_intersects_rect(geometry, lon, lat, lon + 3, lat + 3):
                            theoretical.add(f"ESA_WorldCover_10m_2021_v200_{short_tile(lon, lat)}_Map.tif")
            self.assertEqual(len(theoretical), expected[3])
            self.assertEqual(theoretical, set(batch["scope_tile_files"][code]))
            self.assertEqual(theoretical - published, set())
            self.assertEqual(batch["source_geometries"][code]["unpublished_no_data_tiles"], [])
            self.assertEqual(batch["source_geometries"][code]["unpublished_no_data_polygon_indices"], [])

    @requires_worldcover(*PHASE5V_NEW_TILE_FILES)
    def test_three_cogs_embedded_licence_fixed_pixels_and_no_redownload(self):
        expected_samples = {
            PHASE5V_NEW_TILE_FILES[0]: [30, 30, 30, 40, 30],
            PHASE5V_NEW_TILE_FILES[1]: [30, 30, 30, 30, 10],
            PHASE5V_NEW_TILE_FILES[2]: [30, 10, 30, 40, 40],
        }
        for name in PHASE5V_NEW_TILE_FILES:
            reader = CogReader(resolve_worldcover_file(name).path)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual((reader.scalar(258), reader.scalar(259), reader.scalar(277)), (8, 8, 1))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                self.assertAlmostEqual(reader.pixel_width, 1 / 12000)
                metadata = reader.scalar(42112, text=True)
                for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                    self.assertIn(text, metadata)
                coordinates = [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]
                self.assertEqual([reader.sample(row, col) for row, col in coordinates], expected_samples[name])
            finally:
                reader.close()
        with patch.object(fetch_core, "OFFLINE", True), patch.object(urllib.request, "urlopen", side_effect=AssertionError("verified cache triggered network I/O")):
            WorldCoverEastChina().fetch()

    @requires_worldcover(*OLD_TILE_SHA256)
    def test_all_60_old_tile_hashes_and_primary_inventory_are_immutable(self):
        self.assertEqual(len(OLD_TILE_SHA256), 60)
        for name, expected in OLD_TILE_SHA256.items():
            self.assertEqual(resolve_worldcover_file(name).sha256, expected, name)
        primary_names = {p.name for p in PRIMARY.iterdir() if p.is_file()}
        expected_primary = {name for name in PRE_BEIJING_TILE_SHA256 if (PRIMARY / name).is_file()}
        self.assertEqual(len(expected_primary), 54)
        self.assertEqual(primary_names, expected_primary | {"manifest.json", "s3_v200_2021_map_index.xml", "s3_v200_2021_map_index_page_02.xml", "s3_v200_2021_map_index_page_03.xml"})
        self.assertEqual(hashlib.sha256((PRIMARY / "manifest.json").read_bytes()).hexdigest(), "09cae81c7d55813d88e57d2264496cb5667b3ea934f7740f38172400ad4f4f93")


class Phase5VOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")
        cls.previous = [cls.doc["batches"][key] for key in HISTORICAL_BATCH_IDS]
        cls.tianjin = cls.doc["batches"]["phase5v_tianjin"]
        cls.hebei = cls.doc["batches"]["phase5v_hebei"]
        cls.shanxi = cls.doc["batches"]["phase5w_shanxi"]

    def test_actual_coverage_batches_tiles_overlap_and_budgets(self):
        for value in (EXPECTED_COVERAGE, EXPECTED_TIANJIN, EXPECTED_HEBEI, CURRENT_TILE_SAMPLES):
            self.assertIsNotNone(value)
        coverage = self.doc["coverage"]
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        self.assertEqual((coverage["grid_cells"], coverage["tile_count"]), (14640, 64))
        self.assertEqual((coverage["tile_bytes"], coverage["primary_cache_bytes"], coverage["extension_cache_bytes"], coverage["cache_bytes"]), (5056633165, 4185470937, 871886348, 5057357285))
        self.assertEqual(coverage["covered_cells_delta_from_phase_5u"], coverage["covered_cells"] - 2045)
        self.assertEqual(coverage["valid_samples_delta_from_phase_5u"], coverage["valid_samples"] - 63417526)
        self.assertEqual(coverage["uncovered_cells"], 14640 - coverage["covered_cells"])
        self.assertEqual({row["file"] for row in coverage["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in coverage["tiles"]), coverage["matched_samples"])
        tile_samples = {row["file"]: row["samples"] for row in coverage["tiles"]}
        self.assertEqual({name: tile_samples[name] for name in PHASE5V_BATCH_TILE_FILES}, CURRENT_TILE_SAMPLES)
        for batch, expected in ((self.tianjin, EXPECTED_TIANJIN), (self.hebei, EXPECTED_HEBEI)):
            for key, value in expected.items():
                self.assertEqual(batch[key], value, key)
        self.assertEqual(self.tianjin["province_adcodes"], ["120000"])
        self.assertEqual(self.hebei["province_adcodes"], ["130000"])
        self.assertEqual(self.tianjin["tile_files"], PHASE5V_TIANJIN_TILE_FILES)
        self.assertEqual(self.hebei["tile_files"], PHASE5V_HEBEI_TILE_FILES)
        self.assertEqual(self.tianjin["new_cache_tile_files"], [])
        self.assertEqual(self.hebei["new_cache_tile_files"], PHASE5V_NEW_TILE_FILES)
        combined5u = combine(self.previous)
        combined5v = combine([*self.previous, self.tianjin, self.hebei])
        old_overlap = (set(combined5u) & set(self.tianjin["cells"])) | (set(combined5u) & set(self.hebei["cells"]))
        new_overlap = set(self.tianjin["cells"]) & set(self.hebei["cells"])
        net_new = (set(self.tianjin["cells"]) | set(self.hebei["cells"])) - set(combined5u)
        shanxi_net_new = set(self.shanxi["cells"]) - set(combined5v)
        self.assertEqual(coverage["covered_cells_delta_from_phase_5u"], len(net_new) + len(shanxi_net_new))
        self.assertEqual(len(self.doc["cells"]), len(combined5u) + len(net_new) + len(shanxi_net_new))
        self.assertEqual(coverage["valid_samples_delta_from_phase_5u"], self.tianjin["valid_samples"] + self.hebei["valid_samples"] + self.shanxi["valid_samples"])
        beijing = self.doc["batches"]["phase5u_beijing"]
        self.assertEqual(beijing["cells"]["5943"]["valid_samples"], 38203)
        self.assertEqual(self.hebei["cells"]["5943"]["valid_samples"], 1133)
        self.assertEqual(self.doc["cells"]["5943"]["valid_samples"], 39336)
        self.assertEqual(self.doc["cells"]["5943"]["class_shares"]["10"], 0.21057047)
        for key in old_overlap | new_overlap:
            counts = empty_counts()
            for batch in [*self.previous, self.tianjin, self.hebei, self.shanxi]:
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            self.assertEqual(self.doc["cells"][key], finish_counts(counts), key)
        owner_codes = ("110000", "120000", "130000", "410000", "370000")
        for batch, code in ((self.tianjin, "120000"), (self.hebei, "130000")):
            counts = {owner: sum(self.world["owner"][int(cell)] >= 0 and self.world["states"][self.world["owner"][int(cell)]]["fips"] == owner for cell in batch["cells"]) for owner in owner_codes}
            counts["other_or_water"] = len(batch["cells"]) - sum(counts.values())
            self.assertGreater(counts[code], 0)
            self.assertEqual(sum(counts.values()), len(batch["cells"]))

    def test_all_16_historical_batches_and_non_overlap_cells_are_exact(self):
        self.assertEqual(self.doc["version"], 18)
        self.assertEqual(self.doc["status"], "partial_phase_5w")
        self.assertEqual(self.doc["province_adcodes"], ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        self.assertEqual(set(self.doc["batches"]), set(HISTORICAL_BATCH_IDS) | {"phase5v_tianjin", "phase5v_hebei", "phase5w_shanxi"})
        self.assertEqual(len(self.previous), 16)
        for batch, digest in zip(self.previous, HISTORICAL_CELL_SHA256):
            self.assertEqual(canonical_digest(batch["cells"]), digest, batch["province_adcodes"])
        combined5u = combine(self.previous)
        self.assertEqual((len(combined5u), canonical_digest(combined5u)), (2045, "386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70"))
        for value in (TIANJIN_CELL_SHA256, HEBEI_CELL_SHA256, TOTAL_CELL_SHA256):
            self.assertIsNotNone(value)
        self.assertEqual(canonical_digest(self.tianjin["cells"]), TIANJIN_CELL_SHA256)
        self.assertEqual(canonical_digest(self.hebei["cells"]), HEBEI_CELL_SHA256)
        self.assertEqual(canonical_digest(self.doc["cells"]), TOTAL_CELL_SHA256)
        changed_keys = set(self.tianjin["cells"]) | set(self.hebei["cells"]) | set(self.shanxi["cells"])
        for key, old in combined5u.items():
            if key not in changed_keys:
                self.assertEqual(self.doc["cells"][key], old, key)
        batches = [*self.previous, self.tianjin, self.hebei, self.shanxi]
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
    @requires_worldcover(*PHASE5V_BATCH_TILE_FILES)
    def test_actual_cells_independent_pixel_crosstab_no_data_and_ownership(self):
        provinces = interim("datav_provinces")
        for code, cells in RECOMPUTE_CELLS.items():
            source = {**interim("worldcover_2021"), "province_adcodes": [code]}
            batch = self.tianjin if code == "120000" else self.hebei
            cross_table = {str(value): 0 for value in CLASS_IDS}
            for cell in cells:
                with self.subTest(province=code, cell=cell):
                    owner = self.world["owner"][cell]
                    self.assertEqual(self.world["states"][owner]["fips"], RECOMPUTE_CELL_OWNERS.get((code, cell), code))
                    expected = batch["cells"][str(cell)]
                    actual = independent_cell_recompute(cell, self.world, source, provinces)
                    self.assertEqual(actual["class_counts"], expected["class_counts"])
                    self.assertEqual(actual["matched_samples"], batch["matched_samples_by_cell"][str(cell)])
                    self.assertEqual(actual["no_data_samples"], batch["no_data_samples_by_cell"].get(str(cell), 0))
                    self.assertEqual(actual["matched_samples"], expected["valid_samples"] + actual["no_data_samples"])
                    self.assertEqual(actual["distinct_source_pixels"], actual["matched_samples"])
                    self.assertGreater(actual["distinct_source_pixels"], 1000)
                    self.assertEqual(finish_counts(actual["class_counts"]), expected)
                    for value, count in actual["class_counts"].items():
                        cross_table[value] += count
            expected_cross_table = {value: sum(batch["cells"][str(cell)]["class_counts"][value] for cell in cells) for value in cross_table}
            self.assertEqual(cross_table, expected_cross_table)
            self.assertEqual(sum(cross_table.values()), sum(batch["cells"][str(cell)]["valid_samples"] for cell in cells))
            self.assertGreater(sum(value > 0 for value in cross_table.values()), 3)

    def test_city_admin_catalog_and_protected_null_contracts(self):
        for name, expected_digest in PROTECTED_WEB_SHA256.items():
            path = ROOT / "web" / "data" / f"{name}.json"
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), expected_digest, name)
        self.assertIsNotNone(CITY_ANCHORS)
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["cell"], cell)
            self.assertEqual(city["official_city"]["adcode"], adcode)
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
        self.assertEqual((areas["120101"]["parent_adcode"], areas["120101"]["province_id"], areas["120101"]["cell"]), ("120000", "120000", 6189))
        self.assertEqual((areas["130102"]["parent_adcode"], areas["130102"]["province_id"], areas["130102"]["cell"]), ("130100", "130000", 6672))
        self.assertEqual((areas["130100"]["parent_adcode"], areas["130100"]["province_id"]), ("130000", "130000"))
        for code in ("120101", "130102", "460300"):
            self.assertIsNone(areas[code]["land_cover"])
        self.assertIsNone(areas["460300"]["cell"])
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
        for text in ("天津", "河北"):
            self.assertIn(text, catalog["title"])
            self.assertIn(text, catalog["used_for"][0])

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


class Phase5VRegistrationTest(unittest.TestCase):
    @requires_inputs(ROOT / "node_modules" / "playwright" / "package.json", reason="requires locked JavaScript dependencies (npm ci --include=dev)")
    def test_shared_browser_and_offline_fixture_registration(self):
        completed = subprocess.run(["node", "tests/phase5_landcover_acceptance.mjs", "--fixture", "--json"], cwd=ROOT, check=True, text=True, capture_output=True)
        rows = json.loads(completed.stdout)
        self.assertEqual([row["phase"] for row in rows], [f"5{letter}" for letter in "fghijklmnopqrsuvw"])
        current = next(row for row in rows if row["phase"] == "5v")
        self.assertIsNotNone(EXPECTED_BROWSER_ASSERTIONS)
        self.assertEqual((current["phase"], current["expectedAssertions"]), ("5v", EXPECTED_BROWSER_ASSERTIONS))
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

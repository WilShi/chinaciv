"""Phase 5S Yunnan full-geometry pixels and relocatable layered WorldCover cache."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, MAX_EXTENSION_CACHE_BYTES, MAX_TOTAL_CACHE_BYTES,
    PHASE5R_PROVINCES, PHASE5R_TILE_FILES, PHASE5S_BATCH_TILE_FILES,
    PHASE5S_NEW_PROVINCES, PHASE5S_NEW_TILE_FILES, PHASE5U_NEW_TILE_FILES, TILE_FILES,
    WorldCoverEastChina, exact_selection, read_index, resolve_worldcover_file,
    worldcover_extension_dir,
)
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
PRIMARY = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif": "69d5fd5c2bd634cfa9acd1a5d983e719a4c223abc619f600d039ae0e34bec5e5",
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif": "95305f00d04af0fc3f4a5caa278a843b836505bdd3f6a192859c218856f8bef4",
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif": "93d716d61771eb16fb459e44caebaebd4e0af487b050d8484dc6ec60a0e9a43d",
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif": "b2cbb0b92d308852cd34208208933b53f2982463d9faf72eec8895e4eb3a0876",
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif": 93309494,
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif": 85470786,
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif": 106663209,
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif": 48641297,
}
REUSED_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif": "321baa319d64788b726b3bb808da9d987ff5e0c927dbf9bba0a5d4be15b36f92",
    "ESA_WorldCover_10m_2021_v200_N24E099_Map.tif": "b296fb2218fe1533eb6d693ea249c1d664cef0b7815c49061e83fe5c799452d1",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif": "09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif": "b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48",
    "ESA_WorldCover_10m_2021_v200_N27E096_Map.tif": "fad67c5665b16eb8eb9a580ed56c226c87b215d97f829f44f4511279981a8ff4",
    "ESA_WorldCover_10m_2021_v200_N27E099_Map.tif": "9912c024c9995ec522dee8e742a8d0bec445dad4d96fe36590bf0ebb74470894",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif": "c4ace3d034a41739ed872fc20a35fef791086bea5c0169a8226ea12732745c20",
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif": "d2d2cb358b348eb540abda1b133de6b31192b6f845fc301c7e18821431a7091e",
}
# Filled only from the real aggregate; None deliberately fails until then.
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
EXPECTED_BATCH = {'class_samples': {'10': 5159165,
                   '100': 8655,
                   '20': 428,
                   '30': 1511971,
                   '40': 990975,
                   '50': 98890,
                   '60': 59443,
                   '70': 2887,
                   '80': 66586,
                   '90': 1,
                   '95': 0},
 'covered_cells': 308,
 'matched_samples': 7899001,
 'no_data_only_cells': 0,
 'no_data_samples': 0,
 'valid_samples': 7899001}
CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N21E096_Map.tif': 40369,
 'ESA_WorldCover_10m_2021_v200_N21E099_Map.tif': 1458922,
 'ESA_WorldCover_10m_2021_v200_N21E102_Map.tif': 905821,
 'ESA_WorldCover_10m_2021_v200_N21E105_Map.tif': 1048184,
 'ESA_WorldCover_10m_2021_v200_N24E096_Map.tif': 532925,
 'ESA_WorldCover_10m_2021_v200_N24E099_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N24E102_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N24E105_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N27E096_Map.tif': 210259,
 'ESA_WorldCover_10m_2021_v200_N27E099_Map.tif': 2064793,
 'ESA_WorldCover_10m_2021_v200_N27E102_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N27E105_Map.tif': 2073600}
CITY_ANCHORS = [['ne-1159151371', '530100', 11405, 33440, 0.62852871]]
BATCH_CELL_SHA256 = '05c44240d21f94358c051ed209b3a8915c35addc1d178c316050234b25f08655'
TOTAL_CELL_SHA256 = 'c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe'


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5SSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_full_yunnan_twelve_tiles_layered_bytes_and_manifests(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5R_PROVINCES)], PHASE5R_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5S_NEW_PROVINCES)], PHASE5S_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual(len(plan), 64)
        self.assertEqual(sum(row.get("cache_tier", "primary") == "primary" for row in plan), 54)
        self.assertEqual(sum(row.get("cache_tier", "primary") == "extension" for row in plan), 10)
        self.assertEqual([row["file"] for row in plan if row["file"] in PHASE5S_NEW_TILE_FILES and row.get("cache_tier", "primary") == "extension"], sorted(PHASE5S_NEW_TILE_FILES))
        self.assertEqual(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "primary"), 4184751903)
        self.assertEqual(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "extension"), 871881262)
        self.assertEqual(sum(row["bytes"] for row in plan), 5056633165)
        primary_files = [path for path in PRIMARY.iterdir() if path.is_file()]
        extension = worldcover_extension_dir()
        extension_files = [path for path in extension.iterdir() if path.is_file()]
        self.assertEqual((len(primary_files), sum(path.stat().st_size for path in primary_files)), (58, 4185470937))
        self.assertEqual((len(extension_files), sum(path.stat().st_size for path in extension_files)), (11, 871886348))
        self.assertEqual(len(json.loads((PRIMARY / "manifest.json").read_text())), 57)
        extension_manifest = json.loads((extension / "manifest.json").read_text())
        self.assertEqual(len(extension_manifest), 10)
        self.assertEqual(set(extension_manifest), {row["file"] for row in plan if row["cache_tier"] == "extension"})
        for name in PHASE5S_NEW_TILE_FILES:
            self.assertFalse((PRIMARY / name).exists())
            resolved = resolve_worldcover_file(name)
            self.assertEqual((resolved.tier, resolved.bytes, resolved.sha256), ("extension", NEW_BYTES[name], NEW_HASHES[name]))
            self.assertEqual(resolved.entry["url"], resolved.entry["final_url"])
            self.assertEqual(resolved.entry["url"], BASE + "v200/2021/map/" + name)
        for name, expected in REUSED_HASHES.items():
            resolved = resolve_worldcover_file(name)
            self.assertEqual((resolved.tier, resolved.sha256), ("primary", expected))
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5s_batch"]
        self.assertEqual(frozen["selected_bytes"], 5056633165)
        self.assertEqual((frozen["primary_cache_bytes"], frozen["extension_cache_bytes"], frozen["cache_bytes"]), (4185470937, 871886348, 5057357285))
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], MAX_EXTENSION_CACHE_BYTES)
        self.assertLessEqual(frozen["cache_bytes"], MAX_TOTAL_CACHE_BYTES)
        self.assertEqual(batch["added_tile_files"], PHASE5S_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 334084786)
        self.assertEqual(batch["added_cache_tier"], "extension")
        self.assertEqual(batch["base_cell_sha256"], "21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0")
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (1, 1, 1053))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 12)
        self.assertEqual(batch["unpublished_no_data_tiles"], [])
        self.assertEqual(batch["unpublished_no_data_polygon_indices"], [])
        raw = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == "530000")
        polygons = feature["geometry"]["coordinates"]
        self.assertEqual((feature["properties"]["name"], feature["geometry"]["type"]), ("云南省", "MultiPolygon"))
        self.assertEqual((len(polygons), sum(len(p) for p in polygons), sum(len(r) for p in polygons for r in p)), (1, 1, 1053))

    @requires_worldcover(*PHASE5S_BATCH_TILE_FILES)
    def test_twelve_cogs_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5S_BATCH_TILE_FILES:
            resolved = resolve_worldcover_file(name)
            reader = CogReader(resolved.path)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual((reader.scalar(258), reader.scalar(259), reader.scalar(277)), (8, 8, 1))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                metadata = reader.scalar(42112, text=True)
                for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                    self.assertIn(text, metadata)
                samples = [reader.sample(row, col) for row, col in [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]]
                self.assertTrue(all(value == 0 or 10 <= value <= 100 for value in samples))
            finally:
                reader.close()


class Phase5SOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")
        ids = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou"]
        cls.previous = [cls.doc["batches"][key] for key in ids]
        cls.yunnan = cls.doc["batches"]["phase5s_yunnan"]

    @staticmethod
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

    def test_exact_yunnan_seventeen_province_coverage_and_tier_budgets(self):
        self.assertIsNotNone(EXPECTED_COVERAGE)
        self.assertIsNotNone(EXPECTED_BATCH)
        coverage = self.doc["coverage"]
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        self.assertEqual((coverage["grid_cells"], coverage["tile_count"]), (14640, 64))
        self.assertEqual((coverage["tile_bytes"], coverage["primary_cache_bytes"], coverage["extension_cache_bytes"], coverage["cache_bytes"]), (5056633165, 4185470937, 871886348, 5057357285))
        self.assertEqual((coverage["primary_cache_budget_bytes"], coverage["extension_cache_budget_bytes"], coverage["cache_budget_bytes"]), (MAX_CACHE_BYTES, MAX_EXTENSION_CACHE_BYTES, MAX_TOTAL_CACHE_BYTES))
        self.assertLessEqual(coverage["primary_cache_bytes"], coverage["primary_cache_budget_bytes"])
        self.assertLessEqual(coverage["extension_cache_bytes"], coverage["extension_cache_budget_bytes"])
        self.assertLessEqual(coverage["cache_bytes"], coverage["cache_budget_bytes"])
        self.assertEqual(coverage["covered_cells_delta_from_phase_5r"], coverage["covered_cells"] - 1786)
        self.assertEqual(coverage["valid_samples_delta_from_phase_5r"], coverage["valid_samples"] - 55118392)
        self.assertEqual(coverage["uncovered_cells"], 14640 - coverage["covered_cells"])
        self.assertEqual({row["file"] for row in coverage["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in coverage["tiles"]), coverage["matched_samples"])
        self.assertEqual(sum(row.get("cache_tier", "primary") == "extension" for row in coverage["tiles"]), 10)
        self.assertEqual(sum(row.get("cache_tier", "primary") == "extension" for row in coverage["tiles"] if row["file"] in PHASE5S_NEW_TILE_FILES), 4)
        self.assertIsNotNone(CURRENT_TILE_SAMPLES)
        tile_samples = {row["file"]: row["samples"] for row in coverage["tiles"]}
        for name, samples in CURRENT_TILE_SAMPLES.items():
            self.assertEqual(tile_samples[name], samples)
        for key, expected in EXPECTED_BATCH.items():
            self.assertEqual(self.yunnan[key], expected, key)
        self.assertEqual(self.yunnan["province_adcodes"], ["530000"])
        self.assertEqual(self.yunnan["tile_files"], PHASE5S_BATCH_TILE_FILES)
        self.assertEqual(self.yunnan["new_cache_tile_files"], PHASE5S_NEW_TILE_FILES)
        combined5r = self.combine(self.previous)
        overlap = set(combined5r) & set(self.yunnan["cells"])
        self.assertEqual(coverage["covered_cells_delta_from_phase_5r"], self.yunnan["covered_cells"] - len(overlap) + self.doc["batches"]["phase5u_beijing"]["covered_cells"] + coverage["covered_cells_delta_from_phase_5u"])

    def test_all_fourteen_historical_batches_and_every_total_cell_reconcile(self):
        self.assertEqual(self.doc["version"], 18)
        self.assertEqual(self.doc["status"], "partial_phase_5w")
        self.assertEqual(self.doc["province_adcodes"], ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        expected_historical = ["557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468", "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71", "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8", "65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c", "ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915", "1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71", "9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c", "238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953", "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6", "6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f", "4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c", "25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf", "83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e", "cb3208d20e3ecd72669171f04aeaa91927ab36e2e23bf6f9dd09ad4c143b880c"]
        for batch, digest in zip(self.previous, expected_historical):
            self.assertEqual(canonical_digest(batch["cells"]), digest)
        combined5r = self.combine(self.previous)
        self.assertEqual((len(combined5r), canonical_digest(combined5r)), (1786, "21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0"))
        self.assertIsNotNone(BATCH_CELL_SHA256)
        self.assertIsNotNone(TOTAL_CELL_SHA256)
        self.assertEqual(canonical_digest(self.yunnan["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.doc["cells"]), TOTAL_CELL_SHA256)
        batches = tuple(self.doc["batches"].values())
        coverage = self.doc["coverage"]
        for field in ("valid_samples", "matched_samples", "no_data_samples"):
            self.assertEqual(sum(batch[field] for batch in batches), coverage[field])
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
            expected = finish_counts(counts)
            if expected is None:
                self.assertIsNone(self.world["cover"][i])
                self.assertTrue(all(self.world["pct"][pct][i] is None for pct in PCT_KEYS))
            else:
                self.assertEqual(row["class_shares"], expected["class_shares"])
                self.assertEqual(self.world["cover"][i], expected["cover"])
                for pct in PCT_KEYS:
                    self.assertEqual(self.world["pct"][pct][i], expected["pct"][pct])
            matched = sum(batch["matched_samples_by_cell"].get(key, 0) for batch in batches)
            no_data = sum(batch["no_data_samples_by_cell"].get(key, 0) for batch in batches)
            self.assertEqual(self.doc["matched_samples"][i], matched or None)
            self.assertEqual(self.doc["no_data_samples"][i], no_data if matched else None)
        no_data_only = [i for i in range(14640) if self.doc["matched_samples"][i] is not None and str(i) not in self.doc["cells"]]
        self.assertEqual(len(no_data_only), coverage["no_data_only_cells"])
        for i in no_data_only:
            self.assertIsNone(self.doc["valid_samples"][i])
            self.assertIsNone(self.world["cover"][i])
            self.assertTrue(all(self.world["pct"][pct][i] is None for pct in PCT_KEYS))
            self.assertEqual(self.doc["no_data_samples"][i], self.doc["matched_samples"][i])

    @property
    def source(self):
        return interim("worldcover_2021")

    @property
    def provinces(self):
        return interim("datav_provinces")

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5S_BATCH_TILE_FILES)
    def test_kunming_city_anchor_recomputes_from_source_pixels(self):
        self.assertIsNotNone(CITY_ANCHORS)
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city["province_id"], city["cell"]), ("530000", cell))
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            expected_total = self.doc["cells"][str(cell)]
            self.assertEqual(expected_total["valid_samples"], valid_samples)
            self.assertEqual(expected_total["class_shares"]["10"], tree_share)
            expected_batch = self.yunnan["cells"][str(cell)]
            scoped = {**self.source, "province_adcodes": ["530000"]}
            actual = independent_cell_recompute(cell, self.world, scoped, self.provinces)
            self.assertEqual(actual["class_counts"], expected_batch["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.yunnan["matched_samples_by_cell"][str(cell)], city_id)
            self.assertEqual(actual["no_data_samples"], self.yunnan["no_data_samples_by_cell"].get(str(cell), 0), city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected_batch["class_shares"])
            self.assertEqual(recomputed["cover"], expected_batch["cover"])

    def test_yunnan_admin_paths_and_sansha_no_cell_guard(self):
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for prefecture, county, prefecture_cell in (("530100", "530102", 11405), ("532900", "532901", 11278)):
            city = areas[prefecture]
            child = areas[county]
            self.assertEqual((city["level"], city["parent_adcode"], city["province_id"], city["cell"]), ("prefecture", "530000", "530000", prefecture_cell))
            self.assertEqual((child["level"], child["parent_adcode"], child["province_id"]), ("county", prefecture, "530000"))
            self.assertTrue(child["main"] and city["main"])
            self.assertIsNone(city["land_cover"])
            self.assertIsNone(child["land_cover"])
        yunnan_cities = [row for row in self.cities if row["province_id"] == "530000"]
        self.assertEqual([(row["id"], row["name_en"], row["official_city"]["adcode"]) for row in yunnan_cities], [("ne-1159151371", "Kunming", "530100")])
        sansha = areas["460300"]
        self.assertIsNone(sansha["cell"])
        self.assertEqual(sansha["representative_point_source"], "datav_point_no_cell")
        self.assertEqual(sansha["source_vertex_count"], 599)
        self.assertIsNone(sansha["land_cover"])

    @requires_interim("worldcover_2021")
    def test_logical_tiers_catalog_rebuild_and_no_absolute_host_paths(self):
        serialized = json.dumps(self.source, ensure_ascii=False, sort_keys=True)
        self.assertNotIn("/home/", serialized)
        self.assertNotIn(str(worldcover_extension_dir()), serialized)
        self.assertEqual(len(self.source["selected_tiles"]), 64)
        self.assertEqual(sum(row.get("cache_tier", "primary") == "extension" for row in self.source["selected_tiles"]), 10)
        self.assertEqual(self.doc["cache_tiers"], self.source["cache_tiers"])
        self.assertEqual(self.doc["rebuild"], self.source["rebuild"])
        self.assertIn("CHINACIV_WORLDCOVER_EXTENSION", self.doc["rebuild"]["offline"])
        catalog = next(row for row in web("sources") if row["id"] == "worldcover_2021")
        files = {row["file"]: row for row in catalog["files"]}
        self.assertEqual(len(files), 67)
        for name, expected in NEW_HASHES.items():
            self.assertEqual((files[name]["cache_tier"], files[name]["sha256"], files[name]["bytes"]), ("extension", expected, NEW_BYTES[name]))
            self.assertIsNotNone(files[name]["retrieved"])
        for name, expected in REUSED_HASHES.items():
            self.assertEqual((files[name]["cache_tier"], files[name]["sha256"]), ("primary", expected))
        self.assertIn("CC BY 4.0", catalog["license"])

    def test_protected_cities_admin_port_rail_and_trailer_guards(self):
        validate_required_cities(self.cities)
        protected = [
            ("ne-1159151385", "320100", 8635, 35721, 0.36692702),
            ("ne-1159149925", "330200", 9373, 34859, 0.56349865),
            ("ne-1159146977", "460100", 13254, 23981, 0.50231433),
            ("ne-1159151327", "500000", 9829, 34788, 0.67580775),
            ("ne-1159151533", "510100", 9457, 35126, 0.40081422),
            ("ne-1159151325", "520100", 10927, 33827, 0.6396961),
        ]
        for city_id, adcode, cell, valid, tree in protected:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            self.assertEqual(city["cell"], cell)
            expected = self.doc["cells"][str(cell)]
            self.assertEqual(expected["valid_samples"], valid)
            self.assertEqual(expected["class_shares"]["10"], tree)
        admin = web("admin_areas")
        self.assertEqual(admin["coverage"]["prefecture"]["included"], 333)
        self.assertEqual(admin["coverage"]["county"]["included"], 2819)
        self.assertEqual(admin["coverage"]["missing_counties"], 23)
        self.assertEqual(admin["coverage"]["features"], 3152)
        self.assertEqual(self.world["counties"], [])
        self.assertTrue(all(value == -1 for value in self.world["county"]))
        self.assertEqual(web("counties")["rows"], [])
        port = next(row for row in web("infrastructure")["ports"] if row["id"] == "nbs16-25-ningbo_zhoushan")
        self.assertEqual(port["tons"], 1377090000)
        self.assertTrue(all(port[key] is None for key in ("coordinates", "x", "y", "cell", "province_id")))
        trade = web("trade")
        self.assertEqual(trade["status"], "empty_phase_1")
        self.assertEqual(trade["routes"], [])
        self.assertEqual(trade["zones"], [])


    @requires_files(TRAILER, reason="requires restored ChinaCiv media; run python3 scripts/restore_media.py")
    def test_accepted_trailer_identity_after_release_restore(self):
        trailer = TRAILER
        self.assertEqual(trailer.stat().st_size, 9251746)
        self.assertEqual(hashlib.sha256(trailer.read_bytes()).hexdigest(), "14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c")


if __name__ == "__main__":
    unittest.main()

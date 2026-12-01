"""Phase 5Q Sichuan ESA WorldCover source, additive batch and independent pixels."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5P_PROVINCES, PHASE5P_TILE_FILES,
    PHASE5Q_BATCH_TILE_FILES, PHASE5Q_NEW_PROVINCES, PHASE5Q_NEW_TILE_FILES,
    TILE_FILES, WorldCoverEastChina, exact_selection, read_index,
)
from pipeline.sources.worldcover import PHASE5S_NEW_TILE_FILES, PHASE5U_NEW_TILE_FILES
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {'ESA_WorldCover_10m_2021_v200_N24E099_Map.tif': 'b296fb2218fe1533eb6d693ea249c1d664cef0b7815c49061e83fe5c799452d1',
 'ESA_WorldCover_10m_2021_v200_N27E096_Map.tif': 'fad67c5665b16eb8eb9a580ed56c226c87b215d97f829f44f4511279981a8ff4',
 'ESA_WorldCover_10m_2021_v200_N27E099_Map.tif': '9912c024c9995ec522dee8e742a8d0bec445dad4d96fe36590bf0ebb74470894',
 'ESA_WorldCover_10m_2021_v200_N27E102_Map.tif': 'c4ace3d034a41739ed872fc20a35fef791086bea5c0169a8226ea12732745c20',
 'ESA_WorldCover_10m_2021_v200_N30E096_Map.tif': '6cd23633cbcdf8f7da8c96b7cc2d4912e69a694158f9e41cf0d1d1c9b70a837c',
 'ESA_WorldCover_10m_2021_v200_N30E099_Map.tif': '8ac5f32b69a39cdd5304ef33cdd962b4c0b39573f132060c99e0cc204c695605',
 'ESA_WorldCover_10m_2021_v200_N30E102_Map.tif': '03b137637b20922f19409e8a1b2a3db65efd83a0f9b782c887f13ed9fc878ff4',
 'ESA_WorldCover_10m_2021_v200_N33E096_Map.tif': '08f4ec13a54926fd9bd0d0a0d5c9e1438f1fc127547d07b5646bb1cbaf982da3',
 'ESA_WorldCover_10m_2021_v200_N33E099_Map.tif': '6a80a977123eaa7c7ffc1d3edc264aa1a83dd9ca1582a3edeba6d33459dbef63',
 'ESA_WorldCover_10m_2021_v200_N33E102_Map.tif': '4d227cf042c5dc94438f24d287a04d7d714bd0a1f8bb0f790f4e4f40bdf2da38'}
NEW_BYTES = {'ESA_WorldCover_10m_2021_v200_N24E099_Map.tif': 122787872,
 'ESA_WorldCover_10m_2021_v200_N27E096_Map.tif': 96124189,
 'ESA_WorldCover_10m_2021_v200_N27E099_Map.tif': 84036195,
 'ESA_WorldCover_10m_2021_v200_N27E102_Map.tif': 119425887,
 'ESA_WorldCover_10m_2021_v200_N30E096_Map.tif': 87758216,
 'ESA_WorldCover_10m_2021_v200_N30E099_Map.tif': 70568090,
 'ESA_WorldCover_10m_2021_v200_N30E102_Map.tif': 103720346,
 'ESA_WorldCover_10m_2021_v200_N33E096_Map.tif': 82459347,
 'ESA_WorldCover_10m_2021_v200_N33E099_Map.tif': 52475157,
 'ESA_WorldCover_10m_2021_v200_N33E102_Map.tif': 84673925}
NEW_RETRIEVED = {'ESA_WorldCover_10m_2021_v200_N24E099_Map.tif': '2026-11-28T20:56:53+00:00',
 'ESA_WorldCover_10m_2021_v200_N27E096_Map.tif': '2026-11-28T20:57:08+00:00',
 'ESA_WorldCover_10m_2021_v200_N27E099_Map.tif': '2026-11-28T20:57:22+00:00',
 'ESA_WorldCover_10m_2021_v200_N27E102_Map.tif': '2026-11-28T20:57:41+00:00',
 'ESA_WorldCover_10m_2021_v200_N30E096_Map.tif': '2026-11-28T20:57:55+00:00',
 'ESA_WorldCover_10m_2021_v200_N30E099_Map.tif': '2026-11-28T20:58:06+00:00',
 'ESA_WorldCover_10m_2021_v200_N30E102_Map.tif': '2026-11-28T20:58:22+00:00',
 'ESA_WorldCover_10m_2021_v200_N33E096_Map.tif': '2026-11-28T20:58:35+00:00',
 'ESA_WorldCover_10m_2021_v200_N33E099_Map.tif': '2026-11-28T20:58:44+00:00',
 'ESA_WorldCover_10m_2021_v200_N33E102_Map.tif': '2026-11-28T20:58:57+00:00'}
# Filled only from the real production aggregate, never from a target estimate.
EXPECTED_COVERAGE = {'class_samples': {'10': 27493147,
                   '100': 297060,
                   '20': 22442,
                   '30': 6444879,
                   '40': 11816618,
                   '50': 2793202,
                   '60': 698856,
                   '70': 16866,
                   '80': 1722060,
                   '90': 124224,
                   '95': 3183},
 'covered_cells': 1700,
 'covered_land_cells': 1581,
 'covered_water_cells': 119,
 'matched_samples': 51441951,
 'no_data_only_cells': 10,
 'no_data_samples': 9414,
 'province_cells': {'310000': 4,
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
                    '510000': 306},
 'uncovered_cells': 12940,
 'valid_samples': 51432537}
EXPECTED_BATCH = {'class_samples': {'10': 5225863,
                   '100': 297060,
                   '20': 7261,
                   '30': 3563214,
                   '40': 918142,
                   '50': 143538,
                   '60': 269617,
                   '70': 16866,
                   '80': 81339,
                   '90': 25188,
                   '95': 0},
 'covered_cells': 370,
 'matched_samples': 10548088,
 'no_data_only_cells': 0,
 'no_data_samples': 0,
 'valid_samples': 10548088}
NEW_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N24E099_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N27E096_Map.tif': 210259,
 'ESA_WorldCover_10m_2021_v200_N27E099_Map.tif': 2064793,
 'ESA_WorldCover_10m_2021_v200_N27E102_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N30E096_Map.tif': 365810,
 'ESA_WorldCover_10m_2021_v200_N30E099_Map.tif': 1960657,
 'ESA_WorldCover_10m_2021_v200_N30E102_Map.tif': 2025442,
 'ESA_WorldCover_10m_2021_v200_N33E096_Map.tif': 289787,
 'ESA_WorldCover_10m_2021_v200_N33E099_Map.tif': 54688,
 'ESA_WorldCover_10m_2021_v200_N33E102_Map.tif': 427120}
REUSED_CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N24E102_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N27E105_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N30E105_Map.tif': 1809007,
 'ESA_WorldCover_10m_2021_v200_N30E108_Map.tif': 1674629}
CITY_ANCHORS = [['ne-1159151533', '510100', 9457, 35126, 0.40081422],
 ['ne-1159149131', None, 9461, 35135, 0.53732745],
 ['ne-1159147025', None, 10070, 34534, 0.46554121],
 ['ne-1159149133', None, 9825, 34750, 0.4385036],
 ['ne-1159148461', None, 9460, 35172, 0.63928693],
 ['ne-1159149899', None, 9092, 35543, 0.49767886]]
BATCH_CELL_SHA256 = '83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e'
TOTAL_CELL_SHA256 = 'f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098'


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5QSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_sichuan_selection_full_geometry_hash_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5P_PROVINCES)], PHASE5P_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5Q_NEW_PROVINCES)], PHASE5Q_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual([row["file"] for row in plan], sorted(PHASE5P_TILE_FILES + PHASE5Q_NEW_TILE_FILES + PHASE5S_NEW_TILE_FILES + PHASE5U_NEW_TILE_FILES))
        self.assertEqual(len(plan), 60)
        self.assertEqual(sum(row["bytes"] for row in plan), 4740635480)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5Q_NEW_TILE_FILES), 904029224)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertEqual(len(manifest), 57)
        for name in PHASE5Q_NEW_TILE_FILES:
            body = (CACHE / name).read_bytes()
            entry = manifest[name]
            expected_url = BASE + "v200/2021/map/" + name
            self.assertEqual((entry["url"], entry["final_url"]), (expected_url, expected_url))
            self.assertEqual(entry["bytes"], NEW_BYTES[name])
            self.assertEqual(entry["sha256"], NEW_HASHES[name])
            self.assertEqual(entry["retrieved"], NEW_RETRIEVED[name])
            self.assertEqual(hashlib.sha256(body).hexdigest(), NEW_HASHES[name])
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5q_batch"]
        self.assertEqual(frozen["selected_bytes"], 4740635480)
        self.assertEqual(frozen["cache_bytes"], 4741357567)
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], 1024 ** 3)
        self.assertLessEqual(frozen["cache_bytes"], 5 * 1024 ** 3)
        self.assertEqual(batch["added_tile_files"], PHASE5Q_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 904029224)
        self.assertEqual(batch["base_cell_sha256"], "106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1")
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (4, 4, 1187))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 14)
        self.assertEqual(batch["unpublished_no_data_tiles"], [])
        self.assertEqual(batch["unpublished_no_data_polygon_indices"], [])
        raw = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == "510000")
        polygons = feature["geometry"]["coordinates"]
        self.assertEqual(feature["geometry"]["type"], "MultiPolygon")
        self.assertEqual(len(polygons), 4)
        self.assertEqual(sum(len(polygon) for polygon in polygons), 4)
        self.assertEqual(sum(len(ring) for polygon in polygons for ring in polygon), 1187)
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5Q_NEW_TILE_FILES)
    def test_new_cog_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5Q_NEW_TILE_FILES:
            reader = CogReader(CACHE / name)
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


class Phase5QOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")
        cls.base = cls.doc["batches"]["phase5b_jiangsu_zhejiang"]
        cls.phase5f = cls.doc["batches"]["phase5f_anhui_shanghai"]
        cls.shandong = cls.doc["batches"]["phase5g_shandong"]
        cls.jiangxi = cls.doc["batches"]["phase5h_jiangxi"]
        cls.fujian = cls.doc["batches"]["phase5i_fujian"]
        cls.henan = cls.doc["batches"]["phase5j_henan"]
        cls.hubei = cls.doc["batches"]["phase5k_hubei"]
        cls.hunan = cls.doc["batches"]["phase5l_hunan"]
        cls.guangdong = cls.doc["batches"]["phase5m_guangdong"]
        cls.guangxi = cls.doc["batches"]["phase5n_guangxi"]
        cls.hainan = cls.doc["batches"]["phase5o_hainan"]
        cls.chongqing = cls.doc["batches"]["phase5p_chongqing"]
        cls.sichuan = cls.doc["batches"]["phase5q_sichuan"]
        cls.guizhou = cls.doc["batches"]["phase5r_guizhou"]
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

    def historical_batches(self):
        return (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing)

    @property
    def source(self):
        return interim("worldcover_2021")

    @property
    def provinces(self):
        return interim("datav_provinces")

    @requires_interim("worldcover_2021")
    def test_exact_sichuan_and_fifteen_province_coverage(self):
        self.assertIsNotNone(EXPECTED_COVERAGE)
        self.assertIsNotNone(EXPECTED_BATCH)
        previous = (*self.historical_batches(), self.sichuan)
        combined5q = self.combine(previous)
        states = [state["fips"] for state in self.world["states"]]
        covered = {int(key) for key in combined5q}
        coverage = {
            "class_samples": {code: sum(row["class_counts"][code] for row in combined5q.values()) for code in EXPECTED_COVERAGE["class_samples"]},
            "covered_cells": len(covered), "covered_land_cells": sum(self.world["owner"][i] >= 0 for i in covered),
            "covered_water_cells": sum(self.world["owner"][i] < 0 for i in covered),
            "matched_samples": sum(batch["matched_samples"] for batch in previous),
            "no_data_only_cells": sum(any(batch["matched_samples_by_cell"].get(str(i), 0) for batch in previous) and str(i) not in combined5q for i in range(14640)),
            "no_data_samples": sum(batch["no_data_samples"] for batch in previous),
            "province_cells": {code: sum(self.world["owner"][i] == states.index(code) for i in covered) for code in EXPECTED_COVERAGE["province_cells"]},
            "uncovered_cells": 14640 - len(covered), "valid_samples": sum(row["valid_samples"] for row in combined5q.values()),
        }
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        baseline = self.doc["phase_5r_batch"]
        self.assertEqual((baseline["base_covered_cells"], baseline["base_valid_samples"], baseline["base_matched_samples"], baseline["base_no_data_samples"]), (1700, 51432537, 51441951, 9414))
        self.assertEqual(baseline["base_cell_sha256"], canonical_digest(combined5q))
        current = self.doc["coverage"]
        self.assertEqual((current["grid_cells"], current["tile_count"]), (14640, 60))
        self.assertEqual((current["tile_bytes"], current["cache_bytes"]), (4740635480, 4741357567))
        self.assertEqual({row["file"] for row in current["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in current["tiles"]), current["matched_samples"])
        for row in current["tiles"]:
            self.assertEqual(row["sha256"], self.source["source_hashes"][row["file"]])
        tile_samples = {row["file"]: row["samples"] for row in current["tiles"]}
        for expected in (NEW_TILE_SAMPLES, REUSED_CURRENT_TILE_SAMPLES):
            self.assertIsNotNone(expected)
            for name, samples in expected.items():
                self.assertEqual(tile_samples[name], samples)
        for key, expected in EXPECTED_BATCH.items():
            self.assertEqual(self.sichuan[key], expected, key)
        self.assertEqual(self.sichuan["province_adcodes"], ["510000"])
        self.assertEqual(self.sichuan["tile_files"], PHASE5Q_BATCH_TILE_FILES)
        self.assertEqual(self.sichuan["new_cache_tile_files"], PHASE5Q_NEW_TILE_FILES)
        combined5p = self.combine(self.historical_batches())
        overlap = set(combined5p) & set(self.sichuan["cells"])
        self.assertEqual(len(combined5q) - 1353, self.sichuan["covered_cells"] - len(overlap))
        self.assertEqual(coverage["valid_samples"] - 40884449, self.sichuan["valid_samples"])

    def test_all_historical_batches_and_every_total_cell_reconcile(self):
        self.assertEqual(self.doc["version"], 16)
        self.assertEqual(self.doc["status"], "partial_phase_5u")
        self.assertEqual(self.doc["province_adcodes"], ["110000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        historical = [
            (self.base, "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468"),
            (self.phase5f, "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71"),
            (self.shandong, "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8"),
            (self.jiangxi, "65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c"),
            (self.fujian, "ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915"),
            (self.henan, "1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71"),
            (self.hubei, "9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c"),
            (self.hunan, "238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953"),
            (self.guangdong, "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6"),
            (self.guangxi, "6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f"),
            (self.hainan, "4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c"),
            (self.chongqing, "25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf"),
        ]
        for batch, digest in historical:
            self.assertEqual(canonical_digest(batch["cells"]), digest)
        expected_combined = [
            (2, 282, "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468"),
            (3, 401, "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a"),
            (4, 524, "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400"),
            (5, 602, "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16"),
            (6, 707, "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c"),
            (7, 829, "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7"),
            (8, 966, "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a"),
            (9, 1094, "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870"),
            (10, 1251, "ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a"),
            (11, 1294, "ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22"),
            (12, 1353, "106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1"),
        ]
        all_previous = self.historical_batches()
        for count, cells, digest in expected_combined:
            combined = self.combine(all_previous[:count])
            self.assertEqual((len(combined), canonical_digest(combined)), (cells, digest))
        self.assertEqual(canonical_digest(self.sichuan["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.combine((*self.historical_batches(), self.sichuan))), TOTAL_CELL_SHA256)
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

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5Q_BATCH_TILE_FILES)
    def test_sichuan_city_anchors_recompute_from_source_pixels(self):
        self.assertIsNotNone(CITY_ANCHORS)
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city["province_id"], city["cell"]), ("510000", cell))
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            expected_total = self.doc["cells"][str(cell)]
            self.assertEqual(expected_total["valid_samples"], valid_samples)
            self.assertEqual(expected_total["class_shares"]["10"], tree_share)
            expected_batch = self.sichuan["cells"][str(cell)]
            scoped = {**self.source, "province_adcodes": ["510000"]}
            actual = independent_cell_recompute(cell, self.world, scoped, self.provinces)
            self.assertEqual(actual["class_counts"], expected_batch["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.sichuan["matched_samples_by_cell"][str(cell)], city_id)
            self.assertEqual(actual["no_data_samples"], self.sichuan["no_data_samples_by_cell"].get(str(cell), 0), city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected_batch["class_shares"])
            self.assertEqual(recomputed["cover"], expected_batch["cover"])

    def test_sichuan_admin_paths_and_sansha_no_cell_guard(self):
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for prefecture, county, prefecture_cell in (("510100", "510107", 9457), ("510700", "510703", 9093)):
            city = areas[prefecture]
            child = areas[county]
            self.assertEqual((city["level"], city["parent_adcode"], city["province_id"], city["cell"]), ("prefecture", "510000", "510000", prefecture_cell))
            self.assertEqual((child["level"], child["parent_adcode"], child["province_id"]), ("county", prefecture, "510000"))
            self.assertTrue(child["main"] and city["main"])
            self.assertIsNone(city["land_cover"])
            self.assertIsNone(child["land_cover"])
        chengdu = next(row for row in self.cities if row["id"] == "ne-1159151533")
        self.assertEqual(chengdu["official_city"]["adcode"], "510100")
        for city_id in ("ne-1159149131", "ne-1159147025", "ne-1159149133", "ne-1159148461", "ne-1159149899"):
            self.assertIsNone(next(row for row in self.cities if row["id"] == city_id)["official_city"])
        mianyang = next(row for row in self.cities if row["id"] == "ne-1159149899")
        self.assertEqual((mianyang["cell"], areas["510700"]["cell"]), (9092, 9093))
        sansha = areas["460300"]
        self.assertIsNone(sansha["cell"])
        self.assertEqual(sansha["representative_point_source"], "datav_point_no_cell")
        self.assertEqual(sansha["source_vertex_count"], 599)
        self.assertIsNone(sansha["land_cover"])

    def test_protected_cities_admin_port_rail_and_trailer_guards(self):
        validate_required_cities(self.cities)
        protected = [
            ("ne-1159151385", "320100", 8635, 35721, 0.36692702),
            ("ne-1159149925", "330200", 9373, 34859, 0.56349865),
            ("ne-1159146977", "460100", 13254, 23981, 0.50231433),
            ("ne-1159151327", "500000", 9829, 34788, 0.67580775),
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

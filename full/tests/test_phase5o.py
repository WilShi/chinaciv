"""Phase 5O Hainan ESA WorldCover source, additive batch and independent pixels."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5N_PROVINCES, PHASE5N_TILE_FILES,
    PHASE5O_BATCH_TILE_FILES, PHASE5O_NEW_PROVINCES, PHASE5O_NEW_TILE_FILES, PHASE5P_NEW_TILE_FILES, PHASE5Q_NEW_TILE_FILES,
    TILE_FILES, WorldCoverEastChina, exact_selection, read_index,
)
from pipeline.sources.worldcover import PHASE5S_NEW_TILE_FILES
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif": "d979845236dcb0574527a1db1fda03be17ec8ea1a94f18b7d4fced5538d23ab2",
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif": "8aab42ec5b70e67558081bb702b9f3977d0899e9d9fad18909f2988c01f05430",
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif": "73c892801376ec5fc7e3452505ad665990fbc1e2a1c57c7bf2e41a7fe1224127",
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif": "2b76f693ca9d8560b1cf33cc2f7d92ffe9d7ac918e10d19bfe500c6ae3bc08cc",
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif": "e7b9435c87413ecbcc53e368adda7a2ba17ff40698f461487b6c8e09266f4fae",
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif": "010093a608ee7ca21a9f6f4b16bef00fba5eff8fc7fb219640b690ac7bab34cc",
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif": "2f111a0d4df25c4cafa27e0e3858a364ad35a79cbb9cf0294588405bd464bfa6",
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif": "41cdb810571ebe3f8aacb02b350dcad112c70e806e75eb4fe218572bde530962",
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif": "7530f38c58ce90ac6efde05c9b15dc3fe1fef2115f4333d24ab32599c550f77f"
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif": 5529253,
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif": 2298862,
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif": 5451260,
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif": 2088798,
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif": 2560868,
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif": 7312318,
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif": 2259838,
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif": 4352224,
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif": 2024956
}
NEW_RETRIEVED = {
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif": "2026-11-28T15:32:08+00:00",
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif": "2026-11-28T15:32:10+00:00",
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif": "2026-11-28T15:32:14+00:00",
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif": "2026-11-28T15:32:17+00:00",
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif": "2026-11-28T15:32:19+00:00",
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif": "2026-11-28T15:32:23+00:00",
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif": "2026-11-28T15:32:26+00:00",
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif": "2026-11-28T15:32:30+00:00",
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif": "2026-11-28T15:32:32+00:00"
}
# These are replaced only with values extracted from the real production aggregate.
EXPECTED_COVERAGE = {'class_samples': {'10': 20918778,
                   '100': 0,
                   '20': 15180,
                   '30': 2790871,
                   '40': 10647056,
                   '50': 2601314,
                   '60': 417514,
                   '70': 0,
                   '80': 1615009,
                   '90': 99030,
                   '95': 3183},
 'covered_cells': 1294,
 'covered_land_cells': 1175,
 'covered_water_cells': 119,
 'matched_samples': 39117349,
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
                    '460000': 23},
 'uncovered_cells': 13346,
 'valid_samples': 39107935}
EXPECTED_BATCH = {'class_samples': {'10': 526441,
                   '100': 0,
                   '20': 11,
                   '30': 39499,
                   '40': 64860,
                   '50': 22822,
                   '60': 5208,
                   '70': 0,
                   '80': 79406,
                   '90': 906,
                   '95': 802},
 'covered_cells': 43,
 'matched_samples': 746499,
 'no_data_only_cells': 8,
 'no_data_samples': 6544,
 'valid_samples': 739955}
NEW_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N03E111_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N06E111_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N06E114_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N09E111_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N09E114_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N09E117_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N15E111_Map.tif': 8590,
 'ESA_WorldCover_10m_2021_v200_N15E117_Map.tif': 0,
 'ESA_WorldCover_10m_2021_v200_N18E111_Map.tif': 5251}
REUSED_CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N18E108_Map.tif': 846462}
CITY_ANCHORS = [
    ('ne-1159146977', '460100', 13254, 23981, 0.50231433),
]
SANYA_ADMIN_ANCHOR = ('460200', 13862, 27304, 0.60727367)
BATCH_CELL_SHA256 = '4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c'
TOTAL_CELL_SHA256 = 'ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22'


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5OSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_hainan_selection_full_geometry_hash_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5N_PROVINCES)], PHASE5N_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5O_NEW_PROVINCES)], PHASE5O_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual([row["file"] for row in plan], sorted(PHASE5N_TILE_FILES + PHASE5O_NEW_TILE_FILES + PHASE5P_NEW_TILE_FILES + PHASE5Q_NEW_TILE_FILES + PHASE5S_NEW_TILE_FILES))
        self.assertEqual(len(plan), 58)
        self.assertEqual(sum(row["bytes"] for row in plan), 4518836689)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5O_NEW_TILE_FILES), 33878377)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertEqual(len(manifest), 57)
        for name in PHASE5O_NEW_TILE_FILES:
            body = (CACHE / name).read_bytes()
            entry = manifest[name]
            expected_url = BASE + "v200/2021/map/" + name
            self.assertEqual((entry["url"], entry["final_url"]), (expected_url, expected_url))
            self.assertEqual(entry["bytes"], NEW_BYTES[name])
            self.assertEqual(entry["sha256"], NEW_HASHES[name])
            self.assertEqual(entry["retrieved"], NEW_RETRIEVED[name])
            self.assertEqual(hashlib.sha256(body).hexdigest(), NEW_HASHES[name])
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5o_batch"]
        self.assertEqual(frozen["selected_bytes"], 4518836689)
        self.assertEqual(frozen["cache_bytes"], 4519557758)
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], 1024 ** 3)
        self.assertLessEqual(frozen["cache_bytes"], 5 * 1024 ** 3)
        self.assertEqual(batch["added_tile_files"], PHASE5O_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 33878377)
        self.assertEqual(batch["base_cell_sha256"], "ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a")
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (133, 133, 848))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 13)
        self.assertEqual(batch["unpublished_no_data_tiles"], ["N06E108", "N12E114", "N15E114"])
        self.assertEqual(batch["unpublished_no_data_polygon_indices"], [22, 44, 54, 63, 69, 70, 74, 78, 80, 92, 95, 103, 118, 127])
        for short in batch["unpublished_no_data_tiles"]:
            filename = f"ESA_WorldCover_10m_2021_v200_{short}_Map.tif"
            self.assertFalse((CACHE / filename).exists())
            self.assertNotIn(filename, manifest)
        raw = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == "460000")
        polygons = feature["geometry"]["coordinates"]
        self.assertEqual(len(polygons), 133)
        self.assertEqual(sum(len(ring) for polygon in polygons for ring in polygon), 848)
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5O_NEW_TILE_FILES)
    def test_new_cog_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5O_NEW_TILE_FILES:
            reader = CogReader(CACHE / name)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                metadata = reader.scalar(42112, text=True)
                for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                    self.assertIn(text, metadata)
                samples = [reader.sample(row, col) for row, col in [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]]
                self.assertTrue(all(value == 0 or 10 <= value <= 100 for value in samples))
            finally:
                reader.close()


class Phase5OOutputTest(unittest.TestCase):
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
        return (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi)

    @property
    def source(self):
        return interim("worldcover_2021")

    @property
    def provinces(self):
        return interim("datav_provinces")

    @requires_interim("worldcover_2021")
    def test_exact_hainan_and_thirteen_province_coverage(self):
        self.assertIsNotNone(EXPECTED_COVERAGE)
        self.assertIsNotNone(EXPECTED_BATCH)
        previous = (*self.historical_batches(), self.hainan)
        combined5o = self.combine(previous)
        states = [state["fips"] for state in self.world["states"]]
        covered = {int(key) for key in combined5o}
        coverage = {
            "class_samples": {code: sum(row["class_counts"][code] for row in combined5o.values()) for code in EXPECTED_COVERAGE["class_samples"]},
            "covered_cells": len(covered), "covered_land_cells": sum(self.world["owner"][i] >= 0 for i in covered),
            "covered_water_cells": sum(self.world["owner"][i] < 0 for i in covered),
            "matched_samples": sum(batch["matched_samples"] for batch in previous),
            "no_data_only_cells": sum(any(batch["matched_samples_by_cell"].get(str(i), 0) for batch in previous) and str(i) not in combined5o for i in range(14640)),
            "no_data_samples": sum(batch["no_data_samples"] for batch in previous),
            "province_cells": {code: sum(self.world["owner"][i] == states.index(code) for i in covered) for code in EXPECTED_COVERAGE["province_cells"]},
            "uncovered_cells": 14640 - len(covered), "valid_samples": sum(row["valid_samples"] for row in combined5o.values()),
        }
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        baseline = self.doc["phase_5p_batch"]
        self.assertEqual((baseline["base_covered_cells"], baseline["base_valid_samples"], baseline["base_matched_samples"], baseline["base_no_data_samples"]), (1294, 39107935, 39117349, 9414))
        self.assertEqual((baseline["base_tile_bytes"], baseline["base_cache_bytes"]), (3023774467, 3024487400))
        self.assertEqual(baseline["base_cell_sha256"], canonical_digest(combined5o))
        current = self.doc["coverage"]
        self.assertEqual((current["grid_cells"], current["tile_count"]), (14640, 58))
        self.assertEqual((current["tile_bytes"], current["cache_bytes"]), (4518836689, 4519557758))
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
            self.assertEqual(self.hainan[key], expected, key)
        self.assertEqual(self.hainan["province_adcodes"], ["460000"])
        self.assertEqual(self.hainan["tile_files"], PHASE5O_BATCH_TILE_FILES)
        self.assertEqual(self.hainan["new_cache_tile_files"], PHASE5O_NEW_TILE_FILES)
        combined5n = self.combine(self.historical_batches())
        overlap = set(combined5n) & set(self.hainan["cells"])
        self.assertEqual(len(combined5o) - 1251, self.hainan["covered_cells"] - len(overlap))

    def test_all_historical_batches_and_every_total_cell_reconcile(self):
        self.assertEqual(self.doc["version"], 15)
        self.assertEqual(self.doc["status"], "partial_phase_5s")
        self.assertEqual(self.doc["province_adcodes"], ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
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
        ]
        for batch, digest in historical:
            self.assertEqual(canonical_digest(batch["cells"]), digest)
        combined5f = self.combine((self.base, self.phase5f))
        combined5g = self.combine((self.base, self.phase5f, self.shandong))
        combined5h = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi))
        combined5i = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian))
        combined5j = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan))
        combined5k = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei))
        combined5l = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan))
        combined5m = self.combine(self.historical_batches()[:-1])
        combined5n = self.combine(self.historical_batches())
        self.assertEqual((len(combined5f), canonical_digest(combined5f)), (282, "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468"))
        self.assertEqual((len(combined5g), canonical_digest(combined5g)), (401, "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a"))
        self.assertEqual((len(combined5h), canonical_digest(combined5h)), (524, "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400"))
        self.assertEqual((len(combined5i), canonical_digest(combined5i)), (602, "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16"))
        self.assertEqual((len(combined5j), canonical_digest(combined5j)), (707, "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c"))
        self.assertEqual((len(combined5k), canonical_digest(combined5k)), (829, "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7"))
        self.assertEqual((len(combined5l), canonical_digest(combined5l)), (966, "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a"))
        self.assertEqual((len(combined5m), canonical_digest(combined5m)), (1094, "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870"))
        self.assertEqual((len(combined5n), canonical_digest(combined5n)), (1251, "ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a"))
        self.assertEqual(canonical_digest(self.hainan["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.combine((*self.historical_batches(), self.hainan))), TOTAL_CELL_SHA256)
        batches = (*self.historical_batches(), self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)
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
    @requires_worldcover(*PHASE5O_BATCH_TILE_FILES)
    def test_hainan_city_and_admin_anchors_recompute_from_source_pixels(self):
        city_id, adcode, cell, valid_samples, tree_share = CITY_ANCHORS[0]
        city = next(row for row in self.cities if row["id"] == city_id)
        self.assertEqual((city["province_id"], city["cell"]), ("460000", cell))
        self.assertEqual(city["official_city"]["adcode"], adcode)
        sanya_code, sanya_cell, sanya_valid, sanya_tree = SANYA_ADMIN_ANCHOR
        sanya = next(row for row in web("admin_areas")["areas"] if row["adcode"] == sanya_code)
        self.assertEqual(sanya["cell"], sanya_cell)
        self.assertIsNone(sanya["land_cover"])
        self.assertFalse(any((row.get("official_city") or {}).get("adcode") == "460200" for row in self.cities))
        for label, target_cell, valid, tree in [("Haikou", cell, valid_samples, tree_share), ("Sanya admin", sanya_cell, sanya_valid, sanya_tree)]:
            self.assertIsNotNone(valid)
            expected_total = self.doc["cells"][str(target_cell)]
            self.assertEqual(expected_total["valid_samples"], valid)
            self.assertEqual(expected_total["class_shares"]["10"], tree)
            expected_batch = self.hainan["cells"][str(target_cell)]
            scoped = {**self.source, "province_adcodes": ["460000"]}
            actual = independent_cell_recompute(target_cell, self.world, scoped, self.provinces)
            self.assertEqual(actual["class_counts"], expected_batch["class_counts"], label)
            self.assertEqual(actual["matched_samples"], self.hainan["matched_samples_by_cell"][str(target_cell)], label)
            self.assertEqual(actual["no_data_samples"], self.hainan["no_data_samples_by_cell"].get(str(target_cell), 0), label)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected_batch["class_shares"])
            self.assertEqual(recomputed["cover"], expected_batch["cover"])

    def test_hainan_admin_paths_and_sansha_no_cell_guard(self):
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for prefecture, county in (("460100", "460106"), ("460200", "460204")):
            city = areas[prefecture]
            child = areas[county]
            self.assertEqual((city["level"], city["parent_adcode"], city["province_id"]), ("prefecture", "460000", "460000"))
            self.assertEqual((child["level"], child["parent_adcode"], child["province_id"]), ("county", prefecture, "460000"))
            self.assertTrue(child["main"] and city["main"])
        sansha = areas["460300"]
        self.assertIsNone(sansha["cell"])
        self.assertEqual(sansha["representative_point_source"], "datav_point_no_cell")
        self.assertEqual(sansha["source_vertex_count"], 599)
        self.assertIsNone(sansha["land_cover"])
        self.assertTrue(sansha["main"])
        haikou = next(row for row in self.cities if row["id"] == "ne-1159146977")
        self.assertEqual(haikou["official_city"]["adcode"], "460100")
        self.assertFalse(any((row.get("official_city") or {}).get("adcode") == "460200" for row in self.cities))

    def test_protected_cities_admin_port_rail_and_trailer_guards(self):
        validate_required_cities(self.cities)
        protected = [
            ("ne-1159151385", "320100", 8635, 35721, 0.36692702),
            ("ne-1159149925", "330200", 9373, 34859, 0.56349865),
            ("ne-1159151331", "440100", 12041, 32922, 0.42354657),
            ("ne-1159151215", "440300", 12164, 32825, 0.47405942),
            ("ne-1159149797", None, 12766, 32471, 0.47325306),
        ]
        for city_id, adcode, cell, valid, tree in protected:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            self.assertEqual(city["cell"], cell)
            expected = self.guangdong["cells"][str(cell)] if city["province_id"] == "440000" else self.doc["cells"][str(cell)]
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

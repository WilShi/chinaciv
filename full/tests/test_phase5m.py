"""Phase 5M Guangdong ESA WorldCover source, additive batch and independent pixels."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5L_PROVINCES, PHASE5L_TILE_FILES,
    PHASE5M_BATCH_TILE_FILES, PHASE5M_NEW_PROVINCES, PHASE5M_NEW_TILE_FILES,
    PHASE5N_NEW_TILE_FILES, PHASE5O_NEW_TILE_FILES, PHASE5P_NEW_TILE_FILES, PHASE5Q_NEW_TILE_FILES,
    TILE_FILES, WorldCoverEastChina, exact_selection, read_index,
)
from pipeline.sources.worldcover import PHASE5S_NEW_TILE_FILES
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif": "6fceb7876a47898297c9ddc7be7957bfc16382fe85489344addacac5b1b723fb",
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif": "0b55b9ce8b92fcf34b0b304c27529461a8fb8b664f92c575376113964b607f08",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif": "bed57ab256b7943852154d10c7b2153fc96f5b8e6a203b6956e81a81e3a2bcfb",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif": "adeea611f361fc82058e964a0f936b8ccb51136defcfb43c4ef36037165e7fd4",
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif": 43115466,
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif": 2004366,
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif": 111126504,
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif": 87692242,
}
NEW_RETRIEVED = {
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif": "2026-11-28T12:00:15+00:00",
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif": "2026-11-28T12:00:17+00:00",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif": "2026-11-28T12:00:31+00:00",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif": "2026-11-28T12:00:43+00:00",
}
# Filled only from the actual 30-tile production aggregate, never inferred.
EXPECTED_COVERAGE = {'class_samples': {'10': 16740651,
                   '100': 0,
                   '20': 15143,
                   '30': 2340455,
                   '40': 10023538,
                   '50': 2453478,
                   '60': 386180,
                   '70': 0,
                   '80': 1460704,
                   '90': 97961,
                   '95': 1198},
 'covered_cells': 1094,
 'covered_land_cells': 1008,
 'covered_water_cells': 86,
 'matched_samples': 33522178,
 'no_data_only_cells': 2,
 'no_data_samples': 2870,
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
                    '440000': 111},
 'uncovered_cells': 13546,
 'valid_samples': 33519308}
EXPECTED_BATCH = {'class_samples': {'10': 2527138,
                   '100': 0,
                   '20': 56,
                   '30': 307129,
                   '40': 357787,
                   '50': 250883,
                   '60': 52209,
                   '70': 0,
                   '80': 189766,
                   '90': 1838,
                   '95': 1138},
 'covered_cells': 159,
 'matched_samples': 3690814,
 'no_data_only_cells': 2,
 'no_data_samples': 2870,
 'valid_samples': 3687944}
NEW_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N18E108_Map.tif': 113804,
 'ESA_WorldCover_10m_2021_v200_N18E114_Map.tif': 4117,
 'ESA_WorldCover_10m_2021_v200_N21E108_Map.tif': 277470,
 'ESA_WorldCover_10m_2021_v200_N21E111_Map.tif': 1355615}
REUSED_CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N21E114_Map.tif': 825549,
 'ESA_WorldCover_10m_2021_v200_N21E117_Map.tif': 67074,
 'ESA_WorldCover_10m_2021_v200_N24E111_Map.tif': 1806599,
 'ESA_WorldCover_10m_2021_v200_N24E114_Map.tif': 2073600}
CITY_ANCHORS = [('ne-1159151331', '440100', 12041, 32922, 0.42354657),
 ('ne-1159151215', '440300', 12164, 32825, 0.47405942),
 ('ne-1159149797', None, 12766, 32471, 0.47325306)]
BATCH_CELL_SHA256 = "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6"
TOTAL_CELL_SHA256 = "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870"


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5MSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_guangdong_selection_real_url_hash_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5L_PROVINCES)], PHASE5L_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5M_NEW_PROVINCES)], PHASE5M_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual([row["file"] for row in plan], sorted(PHASE5L_TILE_FILES + PHASE5M_NEW_TILE_FILES + PHASE5N_NEW_TILE_FILES + PHASE5O_NEW_TILE_FILES + PHASE5P_NEW_TILE_FILES + PHASE5Q_NEW_TILE_FILES + PHASE5S_NEW_TILE_FILES))
        self.assertEqual(len(plan), 58)
        self.assertEqual(sum(row["bytes"] for row in plan), 4518836689)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5M_NEW_TILE_FILES), 243938578)
        self.assertLess(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "primary"), MAX_CACHE_BYTES)
        self.assertLessEqual(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "extension"), 1024 ** 3)
        self.assertLessEqual(sum(row["bytes"] for row in plan), 5 * 1024 ** 3)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertEqual(len(manifest), 57)
        for name in PHASE5M_NEW_TILE_FILES:
            body = (CACHE / name).read_bytes()
            entry = manifest[name]
            expected_url = BASE + "v200/2021/map/" + name
            self.assertEqual(entry["url"], expected_url)
            self.assertEqual(entry["final_url"], expected_url)
            self.assertEqual(entry["bytes"], NEW_BYTES[name])
            self.assertEqual(entry["sha256"], NEW_HASHES[name])
            self.assertEqual(entry["retrieved"], NEW_RETRIEVED[name])
            self.assertEqual(hashlib.sha256(body).hexdigest(), NEW_HASHES[name])
        frozen = interim("worldcover_2021")
        self.assertEqual(frozen["selected_bytes"], 4518836689)
        self.assertEqual(frozen["cache_bytes"], 4519557758)
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], 1024 ** 3)
        self.assertLessEqual(frozen["cache_bytes"], 5 * 1024 ** 3)
        self.assertEqual(frozen["phase_5m_batch"]["added_tile_files"], PHASE5M_NEW_TILE_FILES)
        self.assertEqual(frozen["phase_5m_batch"]["added_tile_bytes"], 243938578)
        self.assertEqual(frozen["phase_5m_batch"]["base_cell_sha256"], "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a")
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5M_NEW_TILE_FILES)
    def test_new_cog_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5M_NEW_TILE_FILES:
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


class Phase5MOutputTest(unittest.TestCase):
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
        cls.guangdong = cls.doc["batches"].get("phase5m_guangdong", {})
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

    @property
    def source(self):
        return interim("worldcover_2021")

    @property
    def provinces(self):
        return interim("datav_provinces")

    @requires_interim("worldcover_2021")
    def test_exact_guangdong_batch_and_phase5m_combined_preservation(self):
        self.assertIsNotNone(EXPECTED_COVERAGE, "extract actual production coverage first")
        self.assertIsNotNone(EXPECTED_BATCH, "extract actual production Guangdong batch first")
        batches = (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong)
        combined5m = self.combine(batches)
        coverage = {
            "covered_cells": len(combined5m),
            "covered_land_cells": sum(self.world["owner"][int(key)] >= 0 for key in combined5m),
            "covered_water_cells": sum(self.world["owner"][int(key)] < 0 for key in combined5m),
            "valid_samples": sum(row["valid_samples"] for row in combined5m.values()),
            "matched_samples": sum(batch["matched_samples"] for batch in batches),
            "no_data_samples": sum(batch["no_data_samples"] for batch in batches),
            "no_data_only_cells": sum(batch["no_data_only_cells"] for batch in batches),
            "uncovered_cells": 14640 - len(combined5m),
            "class_samples": {code: sum(row["class_counts"][code] for row in combined5m.values()) for code in EXPECTED_COVERAGE["class_samples"]},
        }
        states = [state["fips"] for state in self.world["states"]]
        coverage["province_cells"] = {code: sum(self.world["owner"][int(key)] == states.index(code) for key in combined5m) for code in EXPECTED_COVERAGE["province_cells"]}
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        baseline = self.doc["phase_5n_batch"]
        self.assertEqual((baseline["base_covered_cells"], baseline["base_valid_samples"], baseline["base_matched_samples"], baseline["base_no_data_samples"]), (1094, 33519308, 33522178, 2870))
        self.assertEqual((baseline["base_tile_bytes"], baseline["base_cache_bytes"]), (2607509136, 2608215979))
        self.assertEqual(baseline["base_cell_sha256"], canonical_digest(combined5m))
        current = self.doc["coverage"]
        self.assertEqual(current["grid_cells"], 14640)
        self.assertEqual({row["file"] for row in current["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in current["tiles"]), current["matched_samples"])
        for row in current["tiles"]:
            self.assertEqual(row["sha256"], self.source["source_hashes"][row["file"]])
        tile_samples = {row["file"]: row["samples"] for row in current["tiles"]}
        for expected in (NEW_TILE_SAMPLES, REUSED_CURRENT_TILE_SAMPLES):
            for name, samples in expected.items():
                self.assertGreaterEqual(tile_samples[name], samples)
        for key, expected in EXPECTED_BATCH.items():
            self.assertEqual(self.guangdong[key], expected, key)
        self.assertEqual(self.guangdong["province_adcodes"], ["440000"])
        self.assertEqual(self.guangdong["tile_files"], PHASE5M_BATCH_TILE_FILES)
        self.assertEqual(self.guangdong["new_cache_tile_files"], PHASE5M_NEW_TILE_FILES)
        combined5l = self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan))
        overlap = set(combined5l) & set(self.guangdong["cells"])
        self.assertEqual(1094 - 966, self.guangdong["covered_cells"] - len(overlap))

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
        self.assertEqual((len(combined5f), canonical_digest(combined5f)), (282, "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468"))
        self.assertEqual((len(combined5g), canonical_digest(combined5g)), (401, "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a"))
        self.assertEqual((len(combined5h), canonical_digest(combined5h)), (524, "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400"))
        self.assertEqual((len(combined5i), canonical_digest(combined5i)), (602, "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16"))
        self.assertEqual((len(combined5j), canonical_digest(combined5j)), (707, "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c"))
        self.assertEqual((len(combined5k), canonical_digest(combined5k)), (829, "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7"))
        self.assertEqual((len(combined5l), canonical_digest(combined5l)), (966, "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a"))
        self.assertIsNotNone(BATCH_CELL_SHA256)
        self.assertIsNotNone(TOTAL_CELL_SHA256)
        self.assertEqual(canonical_digest(self.guangdong["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.combine((self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong))), TOTAL_CELL_SHA256)
        batches = (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)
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
        self.assertGreaterEqual(len(no_data_only), 2)
        self.assertTrue({12657, 12780}.issubset(no_data_only))
        for i in no_data_only:
            self.assertIsNone(self.doc["valid_samples"][i])
            self.assertIsNone(self.world["cover"][i])
            self.assertTrue(all(self.world["pct"][pct][i] is None for pct in PCT_KEYS))
            self.assertGreater(self.doc["matched_samples"][i], 0)
            self.assertEqual(self.doc["no_data_samples"][i], self.doc["matched_samples"][i])

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5M_BATCH_TILE_FILES)
    def test_guangdong_cities_recompute_from_independent_source_pixels(self):
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            self.assertIsNotNone(valid_samples, "extract actual Guangdong source aggregates first")
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["province_id"], "440000")
            self.assertEqual(city["cell"], cell)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            expected = self.guangdong["cells"][str(cell)]
            self.assertGreater(expected["valid_samples"], 1000)
            self.assertEqual(expected["valid_samples"], valid_samples)
            self.assertEqual(expected["class_shares"]["10"], tree_share)
            scoped = {**self.source, "province_adcodes": ["440000"]}
            actual = independent_cell_recompute(cell, self.world, scoped, self.provinces)
            self.assertEqual(actual["class_counts"], expected["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.guangdong["matched_samples_by_cell"][str(cell)], city_id)
            self.assertEqual(actual["no_data_samples"], self.guangdong["no_data_samples_by_cell"].get(str(cell), 0), city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected["class_shares"])
            self.assertEqual(recomputed["cover"], expected["cover"])

    def test_guangdong_admin_paths_and_city_admin_semantics_are_separate(self):
        admin = web("admin_areas")
        areas = {row["adcode"]: row for row in admin["areas"]}
        for prefecture, county in (("440100", "440104"), ("440300", "440305"), ("440800", "440802")):
            city = areas[prefecture]
            child = areas[county]
            self.assertEqual((city["level"], city["parent_adcode"], city["province_id"]), ("prefecture", "440000", "440000"))
            self.assertEqual((child["level"], child["parent_adcode"], child["province_id"]), ("county", prefecture, "440000"))
            self.assertTrue(child["main"] and city["main"])
        zhanjiang = next(row for row in self.cities if row["id"] == "ne-1159149797")
        self.assertIsNone(zhanjiang["official_city"])
        self.assertNotEqual(zhanjiang["id"], areas["440800"]["id"])

    def test_protected_cities_admin_port_rail_and_trailer_guards(self):
        validate_required_cities(self.cities)
        protected = [
            ("ne-1159151367", "420100", 9357, 35139, 0.20757563),
            ("ne-1159146997", None, 9477, 35039, 0.1331659),
            ("ne-1159151369", "430100", 10208, 34373, 0.46693626),
            ("ne-1159151385", "320100", 8635, 35721, 0.36692702),
            ("ne-1159149925", "330200", 9373, 34859, 0.56349865),
        ]
        for city_id, adcode, cell, valid, tree in protected:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            self.assertEqual(city["cell"], cell)
            self.assertEqual(self.doc["cells"][str(cell)]["valid_samples"], valid)
            self.assertEqual(self.doc["cells"][str(cell)]["class_shares"]["10"], tree)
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

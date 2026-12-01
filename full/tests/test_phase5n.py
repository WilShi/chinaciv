"""Phase 5N Guangxi ESA WorldCover source, additive batch and independent pixels."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5M_PROVINCES, PHASE5M_TILE_FILES,
    PHASE5N_BATCH_TILE_FILES, PHASE5N_NEW_PROVINCES, PHASE5N_NEW_TILE_FILES,
    PHASE5O_NEW_TILE_FILES, PHASE5P_NEW_TILE_FILES, PHASE5Q_NEW_TILE_FILES,
    TILE_FILES, WorldCoverEastChina, exact_selection, read_index,
)
from pipeline.sources.worldcover import PHASE5S_NEW_TILE_FILES
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif": "321baa319d64788b726b3bb808da9d987ff5e0c927dbf9bba0a5d4be15b36f92",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif": "09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif": "b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48",
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif": 102974131,
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif": 146160980,
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif": 133251843,
}
NEW_RETRIEVED = {
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif": "2026-11-28T13:46:19+00:00",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif": "2026-11-28T13:46:40+00:00",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif": "2026-11-28T13:47:01+00:00",
}
# These are replaced only with values extracted from the real production aggregate.
EXPECTED_COVERAGE = {'class_samples': {'10': 20392337,
                   '100': 0,
                   '20': 15169,
                   '30': 2751372,
                   '40': 10582196,
                   '50': 2578492,
                   '60': 412306,
                   '70': 0,
                   '80': 1535603,
                   '90': 98124,
                   '95': 2381},
 'covered_cells': 1251,
 'covered_land_cells': 1152,
 'covered_water_cells': 99,
 'matched_samples': 38370850,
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
                    '440000': 111,
                    '450000': 148},
 'uncovered_cells': 13389,
 'valid_samples': 38367980}
EXPECTED_BATCH = {'class_samples': {'10': 3651686,
                   '100': 0,
                   '20': 26,
                   '30': 410917,
                   '40': 558658,
                   '50': 125014,
                   '60': 26126,
                   '70': 0,
                   '80': 74899,
                   '90': 163,
                   '95': 1183},
 'covered_cells': 191,
 'matched_samples': 4848672,
 'no_data_only_cells': 0,
 'no_data_samples': 0,
 'valid_samples': 4848672}
NEW_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N21E105_Map.tif': 1048184,
 'ESA_WorldCover_10m_2021_v200_N24E102_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N24E105_Map.tif': 2073600}
REUSED_CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N21E108_Map.tif': 1824698,
 'ESA_WorldCover_10m_2021_v200_N21E111_Map.tif': 1499191,
 'ESA_WorldCover_10m_2021_v200_N24E108_Map.tif': 2073600,
 'ESA_WorldCover_10m_2021_v200_N24E111_Map.tif': 2073600}
CITY_ANCHORS = [
    ('ne-1159151323', '450100', 12273, 32832, 0.5693226),
    ('ne-1159139657', None, 11540, 33341, 0.79496715),
    ('ne-1159146879', None, 11665, 33239, 0.57080538),
]

BATCH_CELL_SHA256 = '6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f'
TOTAL_CELL_SHA256 = 'ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a'


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5NSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_guangxi_selection_real_url_hash_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5M_PROVINCES)], PHASE5M_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5N_NEW_PROVINCES)], PHASE5N_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual([row["file"] for row in plan], sorted(PHASE5M_TILE_FILES + PHASE5N_NEW_TILE_FILES + PHASE5O_NEW_TILE_FILES + PHASE5P_NEW_TILE_FILES + PHASE5Q_NEW_TILE_FILES + PHASE5S_NEW_TILE_FILES))
        self.assertEqual(len(plan), 58)
        self.assertEqual(sum(row["bytes"] for row in plan), 4518836689)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5N_NEW_TILE_FILES), 382386954)
        self.assertLess(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "primary"), MAX_CACHE_BYTES)
        self.assertLessEqual(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "extension"), 1024 ** 3)
        self.assertLessEqual(sum(row["bytes"] for row in plan), 5 * 1024 ** 3)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertEqual(len(manifest), 57)
        for name in PHASE5N_NEW_TILE_FILES:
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
        self.assertEqual(frozen["phase_5n_batch"]["added_tile_files"], PHASE5N_NEW_TILE_FILES)
        self.assertEqual(frozen["phase_5n_batch"]["added_tile_bytes"], 382386954)
        self.assertEqual(frozen["phase_5n_batch"]["base_cell_sha256"], "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870")
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5N_NEW_TILE_FILES)
    def test_new_cog_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5N_NEW_TILE_FILES:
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


class Phase5NOutputTest(unittest.TestCase):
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
        return (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong)

    def test_exact_guangxi_batch_and_phase5n_combined_preservation(self):
        batches = (*self.historical_batches(), self.guangxi)
        combined5n = self.combine(batches)
        coverage = {
            "covered_cells": len(combined5n),
            "covered_land_cells": sum(self.world["owner"][int(key)] >= 0 for key in combined5n),
            "covered_water_cells": sum(self.world["owner"][int(key)] < 0 for key in combined5n),
            "valid_samples": sum(row["valid_samples"] for row in combined5n.values()),
            "matched_samples": sum(batch["matched_samples"] for batch in batches),
            "no_data_samples": sum(batch["no_data_samples"] for batch in batches),
            "no_data_only_cells": sum(batch["no_data_only_cells"] for batch in batches),
            "uncovered_cells": 14640 - len(combined5n),
            "class_samples": {code: sum(row["class_counts"][code] for row in combined5n.values()) for code in EXPECTED_COVERAGE["class_samples"]},
        }
        states = [state["fips"] for state in self.world["states"]]
        coverage["province_cells"] = {code: sum(self.world["owner"][int(key)] == states.index(code) for key in combined5n) for code in EXPECTED_COVERAGE["province_cells"]}
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        baseline = self.doc["phase_5o_batch"]
        self.assertEqual((baseline["base_covered_cells"], baseline["base_valid_samples"], baseline["base_matched_samples"], baseline["base_no_data_samples"]), (1251, 38367980, 38370850, 2870))
        self.assertEqual((baseline["base_tile_bytes"], baseline["base_cache_bytes"]), (2989896090, 2990604460))
        self.assertEqual(baseline["base_cell_sha256"], canonical_digest(combined5n))
        current = self.doc["coverage"]
        self.assertEqual({row["file"] for row in current["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in current["tiles"]), current["matched_samples"])
        tile_samples = {row["file"]: row["samples"] for row in current["tiles"]}
        for expected in (NEW_TILE_SAMPLES, REUSED_CURRENT_TILE_SAMPLES):
            for name, samples in expected.items():
                self.assertEqual(tile_samples[name], samples)
        for key, expected in EXPECTED_BATCH.items():
            self.assertEqual(self.guangxi[key], expected, key)
        combined5m = self.combine(self.historical_batches())
        overlap = set(combined5m) & set(self.guangxi["cells"])
        self.assertEqual(1251 - 1094, self.guangxi["covered_cells"] - len(overlap))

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
        combined5m = self.combine(self.historical_batches())
        self.assertEqual((len(combined5f), canonical_digest(combined5f)), (282, "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468"))
        self.assertEqual((len(combined5g), canonical_digest(combined5g)), (401, "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a"))
        self.assertEqual((len(combined5h), canonical_digest(combined5h)), (524, "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400"))
        self.assertEqual((len(combined5i), canonical_digest(combined5i)), (602, "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16"))
        self.assertEqual((len(combined5j), canonical_digest(combined5j)), (707, "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c"))
        self.assertEqual((len(combined5k), canonical_digest(combined5k)), (829, "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7"))
        self.assertEqual((len(combined5l), canonical_digest(combined5l)), (966, "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a"))
        self.assertEqual((len(combined5m), canonical_digest(combined5m)), (1094, "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870"))
        self.assertEqual(canonical_digest(self.guangxi["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.combine((*self.historical_batches(), self.guangxi))), TOTAL_CELL_SHA256)
        batches = (*self.historical_batches(), self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)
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
    @requires_worldcover(*PHASE5N_BATCH_TILE_FILES)
    def test_guangxi_cities_recompute_from_independent_source_pixels(self):
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            self.assertIsNotNone(valid_samples, "extract actual Guangxi source aggregates first")
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["province_id"], "450000")
            self.assertEqual(city["cell"], cell)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)
            expected_total = self.doc["cells"][str(cell)]
            self.assertEqual(expected_total["valid_samples"], valid_samples)
            self.assertEqual(expected_total["class_shares"]["10"], tree_share)
            expected_batch = self.guangxi["cells"][str(cell)]
            scoped = {**self.source, "province_adcodes": ["450000"]}
            actual = independent_cell_recompute(cell, self.world, scoped, self.provinces)
            self.assertEqual(actual["class_counts"], expected_batch["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.guangxi["matched_samples_by_cell"][str(cell)], city_id)
            self.assertEqual(actual["no_data_samples"], self.guangxi["no_data_samples_by_cell"].get(str(cell), 0), city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected_batch["class_shares"])
            self.assertEqual(recomputed["cover"], expected_batch["cover"])

    def test_guangxi_admin_paths_and_unreviewed_city_join_semantics(self):
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for prefecture, county in (("450100", "450102"), ("451200", "451202"), ("450200", "450202")):
            city = areas[prefecture]
            child = areas[county]
            self.assertEqual((city["level"], city["parent_adcode"], city["province_id"]), ("prefecture", "450000", "450000"))
            self.assertEqual((child["level"], child["parent_adcode"], child["province_id"]), ("county", prefecture, "450000"))
            self.assertTrue(child["main"] and city["main"])
        for city_id, adcode in (("ne-1159151323", "450100"), ("ne-1159139657", None), ("ne-1159146879", None)):
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city.get("official_city") or {}).get("adcode"), adcode)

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

"""Phase 5G Shandong ESA WorldCover source, additive batch and source-pixel acceptance."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CLASS_CROSSWALK, CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5F_PROVINCES, PHASE5F_TILE_FILES,
    PHASE5G_BATCH_TILE_FILES, PHASE5G_NEW_PROVINCES, PHASE5G_NEW_TILE_FILES,
    PHASE5G_PROVINCES, WorldCoverEastChina, exact_selection, read_index,
)
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif": "504166402d3e171b3ee91b8a938246ab69e2755191ffa2867a28eb5e78953850",
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif": "d399d6fa767195388143a0bd48f2fd69d830e39d081a6f2524f06d413334c466",
    "ESA_WorldCover_10m_2021_v200_N36E120_Map.tif": "e20e9438176922e5fc9d9342f4adf8908f0d4c3a02b27376836a552675db31e7",
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif": 104201679,
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif": 87380206,
    "ESA_WorldCover_10m_2021_v200_N36E120_Map.tif": 48847827,
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(cells):
    return hashlib.sha256(json.dumps(cells, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class Phase5GSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_shandong_selection_real_urls_hashes_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5F_PROVINCES)], PHASE5F_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5G_NEW_PROVINCES)], PHASE5G_BATCH_TILE_FILES)
        plan = exact_selection(index, PHASE5G_PROVINCES)
        self.assertEqual(len(plan), 12)
        self.assertEqual(sum(row["bytes"] for row in plan), 1097688262)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5G_NEW_TILE_FILES), 240429712)
        self.assertLess(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "primary"), MAX_CACHE_BYTES)
        self.assertLessEqual(sum(row["bytes"] for row in plan if row.get("cache_tier", "primary") == "extension"), 1024 ** 3)
        self.assertLessEqual(sum(row["bytes"] for row in plan), 5 * 1024 ** 3)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertGreaterEqual(len(manifest), 15)
        for name in PHASE5G_NEW_TILE_FILES:
            body = (CACHE / name).read_bytes()
            entry = manifest[name]
            expected_url = BASE + "v200/2021/map/" + name
            self.assertEqual(entry["url"], expected_url)
            self.assertEqual(entry["final_url"], expected_url)
            self.assertEqual(entry["bytes"], NEW_BYTES[name])
            self.assertEqual(entry["sha256"], NEW_HASHES[name])
            self.assertEqual(hashlib.sha256(body).hexdigest(), NEW_HASHES[name])
            self.assertTrue(entry["retrieved"].startswith(("2026-11-27T23:57:", "2026-11-27T23:58:")))
        frozen = interim("worldcover_2021")
        self.assertEqual(frozen["phase_5h_batch"]["base_tile_bytes"], 1097688262)
        self.assertEqual(frozen["phase_5h_batch"]["base_cache_bytes"], 1098385954)
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], 1024 ** 3)
        self.assertLessEqual(frozen["cache_bytes"], 5 * 1024 ** 3)
        self.assertEqual(frozen["phase_5g_batch"]["added_tile_files"], PHASE5G_NEW_TILE_FILES)
        self.assertEqual(frozen["phase_5g_batch"]["added_tile_bytes"], 240429712)
        self.assertEqual(frozen["phase_5f_batch"]["combined_cell_sha256"], "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468")
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5G_NEW_TILE_FILES)
    def test_new_cogs_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5G_NEW_TILE_FILES:
            reader = CogReader(CACHE / name)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                metadata = reader.scalar(42112, text=True)
                for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                    self.assertIn(text, metadata)
                samples = [reader.sample(row, col) for row, col in [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]]
                self.assertTrue(all(value == 0 or value in CLASS_CROSSWALK for value in samples))
                self.assertTrue(any(value in CLASS_CROSSWALK for value in samples))
            finally:
                reader.close()


class Phase5GOutputTest(unittest.TestCase):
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

    def test_exact_shandong_batch_and_phase5g_combined_preservation(self):
        baseline = self.doc["phase_5h_batch"]
        self.assertEqual((baseline["base_covered_cells"], baseline["base_valid_samples"], baseline["base_matched_samples"], baseline["base_no_data_samples"]), (401, 11492924, 11492924, 0))
        self.assertEqual((baseline["base_tile_bytes"], baseline["base_cache_bytes"]), (1097688262, 1098385954))
        self.assertEqual((self.shandong["covered_cells"], self.shandong["valid_samples"], self.shandong["matched_samples"], self.shandong["no_data_samples"]), (135, 3651571, 3651571, 0))
        self.assertEqual(self.shandong["class_samples"], {"10": 442112, "100": 0, "20": 9065, "30": 356408, "40": 2075187, "50": 508897, "60": 65856, "70": 0, "80": 180716, "90": 13330, "95": 0})
        self.assertEqual(canonical_digest(self.shandong["cells"]), "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8")
        combined = {}
        for key in set(self.base["cells"]) | set(self.phase5f["cells"]) | set(self.shandong["cells"]):
            counts = empty_counts()
            for batch in (self.base, self.phase5f, self.shandong):
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            combined[key] = finish_counts(counts)
        self.assertEqual(len(combined), 401)
        self.assertEqual(sum(row["valid_samples"] for row in combined.values()), 11492924)
        self.assertEqual(canonical_digest(combined), "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a")
        self.assertEqual(baseline["base_cell_sha256"], canonical_digest(combined))

    def test_all_historical_batches_and_every_total_cell_reconcile(self):
        self.assertEqual(self.doc["version"], 15)
        self.assertEqual(self.doc["status"], "partial_phase_5s")
        self.assertEqual(self.doc["province_adcodes"], ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        self.assertEqual(canonical_digest(self.base["cells"]), "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468")
        self.assertEqual(canonical_digest(self.phase5f["cells"]), "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71")
        self.assertEqual((self.base["covered_cells"], self.base["valid_samples"]), (192, 4588441))
        self.assertEqual((self.phase5f["covered_cells"], self.phase5f["valid_samples"]), (134, 3252912))
        combined5f = {}
        for key in set(self.base["cells"]) | set(self.phase5f["cells"]):
            counts = empty_counts()
            for batch in (self.base, self.phase5f):
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            combined5f[key] = finish_counts(counts)
        self.assertEqual(len(combined5f), 282)
        self.assertEqual(canonical_digest(combined5f), "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468")
        self.assertEqual(self.shandong["province_adcodes"], ["370000"])
        self.assertEqual(self.shandong["tile_files"], PHASE5G_BATCH_TILE_FILES)
        self.assertEqual(self.shandong["new_cache_tile_files"], PHASE5G_NEW_TILE_FILES)
        self.assertGreater(self.shandong["covered_cells"], 0)
        self.assertGreater(self.shandong["valid_samples"], 0)
        self.assertGreater(self.jiangxi["covered_cells"], 0)
        self.assertGreater(self.jiangxi["valid_samples"], 0)
        self.assertGreater(self.fujian["covered_cells"], 0)
        self.assertGreater(self.fujian["valid_samples"], 0)
        coverage = self.doc["coverage"]
        self.assertEqual(sum(batch["valid_samples"] for batch in (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)), coverage["valid_samples"])
        self.assertEqual(sum(batch["matched_samples"] for batch in (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)), coverage["matched_samples"])
        self.assertEqual(sum(batch["no_data_samples"] for batch in (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan)), coverage["no_data_samples"])
        for i in range(14640):
            key = str(i)
            counts = empty_counts()
            for batch in (self.base, self.phase5f, self.shandong, self.jiangxi, self.fujian, self.henan, self.hubei, self.hunan, self.guangdong, self.guangxi, self.hainan, self.chongqing, self.sichuan, self.guizhou, self.yunnan):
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

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5G_BATCH_TILE_FILES)
    def test_jinan_and_qingdao_recompute_from_independent_source_pixels(self):
        anchors = [("ne-1159151379", 7043, 37715, 0.23887048), ("ne-1159149917", 7172, 16667, 0.19613608)]
        for city_id, cell, valid_samples, tree_share in anchors:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["province_id"], "370000")
            self.assertEqual(city["cell"], cell)
            expected = self.doc["cells"][str(cell)]
            self.assertGreater(expected["valid_samples"], 1000)
            self.assertEqual(expected["valid_samples"], valid_samples)
            self.assertEqual(expected["class_shares"]["10"], tree_share)
            scoped = {**interim("worldcover_2021"), "province_adcodes": ["370000"]}
            actual = independent_cell_recompute(cell, self.world, scoped, interim("datav_provinces"))
            self.assertEqual(actual["class_counts"], expected["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.doc["matched_samples"][cell], city_id)
            self.assertEqual(actual["no_data_samples"], self.doc["no_data_samples"][cell], city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected["class_shares"])
            self.assertEqual(recomputed["cover"], expected["cover"])

    def test_required_cities_admin_port_rail_and_trailer_guards(self):
        validate_required_cities(self.cities)
        for city_id, adcode, cell, valid, tree in [("ne-1159151385", "320100", 8635, 35721, 0.36692702), ("ne-1159149925", "330200", 9373, 34859, 0.56349865)]:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["official_city"]["adcode"], adcode)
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
        port = next(row for row in web("infrastructure")["ports"] if row["id"] == "nbs16-25-ningbo_zhoushan")
        self.assertEqual(port["tons"], 1377090000)
        self.assertTrue(all(port[key] is None for key in ("coordinates", "x", "y", "cell", "province_id")))
        trade = web("trade")
        self.assertEqual(trade["status"], "empty_phase_1")
        self.assertEqual(trade["routes"], [])


    @requires_files(TRAILER, reason="requires restored ChinaCiv media; run python3 scripts/restore_media.py")
    def test_accepted_trailer_identity_after_release_restore(self):
        trailer = TRAILER
        self.assertEqual(trailer.stat().st_size, 9251746)
        self.assertEqual(hashlib.sha256(trailer.read_bytes()).hexdigest(), "14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c")


if __name__ == "__main__":
    unittest.main()

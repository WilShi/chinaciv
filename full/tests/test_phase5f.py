"""Phase 5F additive Anhui/Shanghai ESA WorldCover batch and independent source-pixel checks."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import empty_counts, finish_counts
from pipeline.core.worldcover import CLASS_CROSSWALK, CLASS_IDS, CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, PHASE5B_PROVINCES, PHASE5B_TILE_FILES,
    PHASE5F_BATCH_TILE_FILES, PHASE5F_NEW_PROVINCES, PHASE5F_NEW_TILE_FILES,
    PHASE5F_PROVINCES, WorldCoverEastChina, exact_selection, read_index,
)
from test_phase5b import independent_cell_recompute
from _support import TRAILER, requires_files, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "worldcover_2021"
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif": "69d46093251324a1b6e90b4f31411de94a9023cfde407f69776dd0daef0a95ee",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif": "75377b6fec2dde3ad3bcea6e1c3c67af2f6ca50443bee23f1ac8e268c699d6c3",
}
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif": 114368904,
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif": 133365844,
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class Phase5FSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_interim("worldcover_2021")
    def test_exact_additive_tile_plan_real_urls_hashes_and_cache_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5B_PROVINCES)], PHASE5B_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5F_NEW_PROVINCES)], PHASE5F_BATCH_TILE_FILES)
        plan = exact_selection(index, PHASE5F_PROVINCES)
        self.assertEqual(len(plan), 9)
        self.assertEqual(sum(row["bytes"] for row in plan), 857258550)
        self.assertEqual(sum(row["bytes"] for row in plan if row["file"] in PHASE5F_NEW_TILE_FILES), 247734748)
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertGreaterEqual(len(manifest), 12)
        for name in PHASE5F_NEW_TILE_FILES:
            body = (CACHE / name).read_bytes()
            entry = manifest[name]
            expected_url = BASE + "v200/2021/map/" + name
            self.assertEqual(entry["url"], expected_url)
            self.assertEqual(entry["final_url"], expected_url)
            self.assertEqual(entry["bytes"], NEW_BYTES[name])
            self.assertEqual(entry["sha256"], NEW_HASHES[name])
            self.assertEqual(hashlib.sha256(body).hexdigest(), NEW_HASHES[name])
            self.assertTrue(entry["retrieved"].startswith("2026-11-27T22:52:"))
        frozen = interim("worldcover_2021")
        self.assertEqual(frozen["phase_5f_batch"]["combined_tile_bytes"], 857258550)
        self.assertEqual(frozen["phase_5f_batch"]["combined_cache_bytes"], 857954717)
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], 1024 ** 3)
        self.assertLessEqual(frozen["cache_bytes"], 5 * 1024 ** 3)
        self.assertEqual(frozen["phase_5f_batch"]["added_tile_files"], PHASE5F_NEW_TILE_FILES)
        self.assertEqual(frozen["phase_5f_batch"]["added_tile_bytes"], 247734748)
        for name, sha in NEW_HASHES.items():
            self.assertEqual(frozen["source_hashes"][name], sha)

    @requires_worldcover(*PHASE5F_NEW_TILE_FILES)
    def test_new_cogs_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5F_NEW_TILE_FILES:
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


class Phase5FOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")

    def test_exact_phase5f_batch_and_combined_preservation(self):
        phase5f = self.doc["phase_5f_batch"]
        self.assertEqual(phase5f["combined_tile_bytes"], 857258550)
        self.assertEqual(phase5f["combined_cache_bytes"], 857954717)
        self.assertEqual(phase5f["combined_covered_cells"], 282)
        self.assertEqual(phase5f["combined_valid_samples"], 7841353)
        self.assertEqual(phase5f["combined_matched_samples"], 7841353)
        self.assertEqual(phase5f["combined_no_data_samples"], 0)
        base = self.doc["batches"]["phase5b_jiangsu_zhejiang"]
        added = self.doc["batches"]["phase5f_anhui_shanghai"]
        base_digest = hashlib.sha256(json.dumps(base["cells"], sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        added_digest = hashlib.sha256(json.dumps(added["cells"], sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(base_digest, "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468")
        self.assertEqual(added_digest, "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71")
        self.assertEqual((base["covered_cells"], base["valid_samples"], base["matched_samples"], base["no_data_samples"]), (192, 4588441, 4588441, 0))
        self.assertEqual(added["province_adcodes"], ["310000", "340000"])
        self.assertEqual(added["tile_files"], PHASE5F_BATCH_TILE_FILES)
        self.assertEqual(added["new_cache_tile_files"], PHASE5F_NEW_TILE_FILES)
        self.assertEqual((added["covered_cells"], added["valid_samples"], added["matched_samples"], added["no_data_samples"]), (134, 3252912, 3252912, 0))
        self.assertEqual(added["class_samples"], {"10": 1163047, "100": 0, "20": 6, "30": 132240, "40": 1481585, "50": 256914, "60": 34868, "70": 0, "80": 169524, "90": 14728, "95": 0})
        combined = {}
        for key in set(base["cells"]) | set(added["cells"]):
            counts = empty_counts()
            for batch in (base, added):
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            combined[key] = finish_counts(counts)
        self.assertEqual(len(combined), 282)
        self.assertEqual(sum(row["valid_samples"] for row in combined.values()), 7841353)
        digest = hashlib.sha256(json.dumps(combined, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(digest, phase5f["combined_cell_sha256"])
        self.assertEqual(digest, "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468")
        for city_id, cell, valid_samples in [("ne-1159151385", "8635", 35721), ("ne-1159149925", "9373", 34859), ("ne-1159151605", "8885", 34908), ("ne-1159149793", "8753", 35660)]:
            self.assertEqual(combined[cell]["valid_samples"], valid_samples, city_id)

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5F_BATCH_TILE_FILES)
    def test_four_city_anchor_cells_recompute_from_independent_source_pixels(self):
        validate_required_cities(self.cities)
        anchors = [
            ("ne-1159151385", "320000", 8635, 35721, 0.36692702),
            ("ne-1159149925", "330000", 9373, 34859, 0.56349865),
            ("ne-1159151605", "310000", 8885, 34908, 0.13323593),
            ("ne-1159149793", "340000", 8753, 35660, 0.20504767),
        ]
        for city_id, province, cell, valid_samples, tree_share in anchors:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual(city["cell"], cell)
            expected = self.doc["cells"][str(cell)]
            self.assertGreater(expected["valid_samples"], 1000)
            if valid_samples is not None:
                self.assertEqual(expected["valid_samples"], valid_samples)
                self.assertEqual(expected["class_shares"]["10"], tree_share)
            scoped = {**interim("worldcover_2021"), "province_adcodes": [province]}
            actual = independent_cell_recompute(cell, self.world, scoped, interim("datav_provinces"))
            self.assertEqual(actual["class_counts"], expected["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.doc["matched_samples"][cell], city_id)
            self.assertEqual(actual["no_data_samples"], self.doc["no_data_samples"][cell], city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected["class_shares"])
            self.assertEqual(recomputed["cover"], expected["cover"])

    def test_admin_cities_port_rail_and_trailer_guards_remain_intact(self):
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

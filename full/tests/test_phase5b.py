"""Phase 5B ESA WorldCover source bytes, exact tile geometry and per-cell recomputation."""

import hashlib
import json
import math
import unittest
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.geo import MapProjection, Shape
from pipeline.core.hexgrid import HexGrid
from pipeline.core.worldcover import CLASS_CROSSWALK, CLASS_IDS, CogReader, geometry_intersects_rect, tile_grid
from pipeline.sources.worldcover import MAX_CACHE_BYTES, PHASE5B_PROVINCES, PHASE5B_TILE_FILES, WorldCoverEastChina, exact_selection, read_index, worldcover_extension_dir
from _support import requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
EXPECTED_TILE_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif": "53f6bd53f1be768d7ed26654d9e8b0a1afd4d57283b6d83e4caf7508226f3dbf",
    "ESA_WorldCover_10m_2021_v200_N27E120_Map.tif": "300d43375645fd177f042eb23bc6156affa78be3e63e49d55bd29c19b87c7f66",
    "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif": "2ecba0b373296bd1f2641503065648e80d2adc33cdea1b8d2e8247e77fa97426",
    "ESA_WorldCover_10m_2021_v200_N30E120_Map.tif": "f3859c80b7bd8d61a82f0adafee02378d418a2f1bafe32d8229b84301329c814",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif": "5d3f1c50942c8f673e1f0ccfa47fe98c8fb1e0f9f061b3ab8ade948000b07f5f",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif": "942dd0970d56840dfab540a70c459b392e39da5ecfa81df728fbcec6f52e0007",
    "ESA_WorldCover_10m_2021_v200_N33E120_Map.tif": "adf847a8099592b504c72fb6f599893330df657818b353c5d53d6cb92137943e",
}
EXPECTED_INDEX_HASHES = {
    "s3_v200_2021_map_index.xml": "2a6c4d6c7cc8ab39473ca3e05e0567e0c9b980edbc5d09bd480ba054b53e5f28",
    "s3_v200_2021_map_index_page_02.xml": "9f162f28d8f361c0a425dfd80380f0231a59360de3bee5548dbf998f2ed3ff7d",
    "s3_v200_2021_map_index_page_03.xml": "d7955c715a78d29b4f2c261babf6da6adca34f247434abb8e0df96198d4215b4",
}


def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def independent_cell_recompute(cell, world, source, provinces):
    """Read source pixels directly without the production aggregation loop.

    Enumerate the regular 250m centre lattice in each exact-intersection tile,
    use the inverse projection of the real hex vertices for candidate bounds,
    then independently apply hex and province-polygon predicates to every pixel.
    """
    grid = HexGrid(**world["grid"])
    proj = MapProjection(**world["projection"])
    col, row = grid.col_row(cell)
    cx, cy = grid.center(col, row)
    radius = grid.radius
    corners = [(0, -radius), (math.sqrt(3) * radius / 2, -radius / 2), (math.sqrt(3) * radius / 2, radius / 2), (0, radius), (-math.sqrt(3) * radius / 2, radius / 2), (-math.sqrt(3) * radius / 2, -radius / 2)]
    vertices = [proj.inverse(cx + dx, cy + dy) for dx, dy in corners]
    lon_min, lon_max = min(p[0] for p in vertices), max(p[0] for p in vertices)
    lat_min, lat_max = min(p[1] for p in vertices), max(p[1] for p in vertices)
    shapes = []
    for code in source["province_adcodes"]:
        feature = next(row for row in provinces["features"] if row["id"] == code)
        shapes.extend(Shape(polygon) for polygon in feature["polygons"])
    counts, no_data, matched = empty_counts(), 0, 0
    evidence_pixels = set()
    for tile in source["selected_tiles"]:
        lon0, lat0, lon1, lat1 = tile_grid(tile["file"])
        if lon_max < lon0 or lon_min > lon1 or lat_max < lat0 or lat_min > lat1:
            continue
        tier_base = CACHE / "worldcover_2021" if tile.get("cache_tier", "primary") == "primary" else worldcover_extension_dir()
        reader = CogReader(tier_base / tile["file"])
        try:
            min_col = max(0, math.ceil(((lon_min - reader.origin_x) / reader.pixel_width - 0.5) / 25) * 25)
            max_col = min(reader.width - 1, math.floor(((lon_max - reader.origin_x) / reader.pixel_width - 0.5) / 25) * 25)
            min_row = max(0, math.ceil(((reader.origin_y - lat_max) / reader.pixel_height - 0.5) / 25) * 25)
            max_row = min(reader.height - 1, math.floor(((reader.origin_y - lat_min) / reader.pixel_height - 0.5) / 25) * 25)
            for source_row in range(min_row, max_row + 1, 25):
                lat = reader.origin_y - (source_row + 0.5) * reader.pixel_height
                for source_col in range(min_col, max_col + 1, 25):
                    lon = reader.origin_x + (source_col + 0.5) * reader.pixel_width
                    x, y = proj(lon, lat)
                    if grid.cell_at(x, y) != cell:
                        continue
                    hits = sum(shape.contains(lon, lat) for shape in shapes)
                    if not hits:
                        continue
                    value = reader.sample(source_row, source_col)
                    if value not in CLASS_CROSSWALK and value != 0:
                        raise AssertionError(f"unpublished source class {value}")
                    evidence_pixels.add((tile["file"], source_row, source_col))
                    for _ in range(hits):
                        matched += 1
                        if value == 0:
                            no_data += 1
                        else:
                            counts[str(value)] += 1
        finally:
            reader.close()
    return {"class_counts": counts, "matched_samples": matched, "no_data_samples": no_data, "distinct_source_pixels": len(evidence_pixels)}


class Phase5BSourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    def test_frozen_index_hashes_exact_tile_inventory_and_budget(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        baseline = exact_selection(index, PHASE5B_PROVINCES)
        self.assertEqual([row["file"] for row in baseline], PHASE5B_TILE_FILES)
        self.assertEqual(sum(row["bytes"] for row in baseline), 609523802)
        current_plan = source.plan()
        self.assertTrue(set(PHASE5B_TILE_FILES) <= {row["file"] for row in current_plan})
        self.assertLess(sum(row["bytes"] for row in current_plan if row.get("cache_tier", "primary") == "primary"), MAX_CACHE_BYTES)
        self.assertLessEqual(sum(row["bytes"] for row in current_plan if row.get("cache_tier", "primary") == "extension"), 1024 ** 3)
        self.assertLessEqual(sum(row["bytes"] for row in current_plan), 5 * 1024 ** 3)
        manifest = json.loads((CACHE / "worldcover_2021" / "manifest.json").read_text())
        self.assertGreaterEqual(len(manifest), 12)
        for name, expected in {**EXPECTED_TILE_HASHES, **EXPECTED_INDEX_HASHES}.items():
            body = (CACHE / "worldcover_2021" / name).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), expected)
            self.assertEqual(manifest[name]["sha256"], expected)
            self.assertEqual(manifest[name]["bytes"], len(body))
            self.assertTrue(manifest[name]["final_url"].startswith("https://esa-worldcover.s3.eu-central-1.amazonaws.com/"))

    @requires_worldcover(*PHASE5B_TILE_FILES)
    def test_cog_layout_embedded_licence_and_direct_source_pixels(self):
        for name in PHASE5B_TILE_FILES:
            reader = CogReader(CACHE / "worldcover_2021" / name)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                self.assertAlmostEqual(reader.pixel_width, 1 / 12000)
                metadata = reader.scalar(42112, text=True)
                self.assertIn("CC-BY 4.0", metadata)
                self.assertIn("Contains modified Copernicus Sentinel data (2021)", metadata)
                self.assertIn("EPSG:4326", metadata)
                self.assertIn("11 classes", doc_text(metadata))
            finally:
                reader.close()
        reader = CogReader(CACHE / "worldcover_2021" / "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif")
        try:
            self.assertEqual([reader.sample(row, col) for row, col in [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]], [40, 40, 50, 40, 50])
        finally:
            reader.close()

    def test_exact_polygon_rectangle_intersection_not_bbox_only(self):
        triangle = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [0, 1], [0, 0]]]}
        self.assertFalse(geometry_intersects_rect(triangle, 0.9, 0.9, 1.2, 1.2))
        self.assertTrue(geometry_intersects_rect(triangle, 0.2, 0.2, 0.4, 0.4))
        containing = {"type": "Polygon", "coordinates": [[[-1, -1], [2, -1], [2, 2], [-1, 2], [-1, -1]]]}
        self.assertTrue(geometry_intersects_rect(containing, 0, 0, 1, 1))
        self.assertFalse(geometry_intersects_rect(containing, 3, 3, 4, 4))
        self.assertEqual(tile_grid("ESA_WorldCover_10m_2021_v200_N00W051_Map.tif"), (-51, 0, -48, 3))
        self.assertEqual(tile_grid("ESA_WorldCover_10m_2021_v200_S03E117_Map.tif"), (117, -3, 120, 0))

    def test_no_data_and_measured_zero_are_distinct(self):
        self.assertIsNone(finish_counts(empty_counts()))
        counts = empty_counts()
        counts["40"] = 2
        result = finish_counts(counts)
        self.assertEqual(result["valid_samples"], 2)
        self.assertEqual(result["class_shares"]["40"], 1.0)
        self.assertEqual(result["class_shares"]["10"], 0.0)
        self.assertIsNone(result["pct"]["pasture"])
        self.assertEqual(result["cover"], 7)
        self.assertEqual(sum(result["class_shares"].values()), 1.0)


def doc_text(metadata):
    """Visible legend text is the explicit published class crosswalk source."""
    return "11 classes" if all(f"{code}" in metadata for code in CLASS_IDS) else "missing classes"


class Phase5BOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.batch = cls.doc["batches"]["phase5b_jiangsu_zhejiang"]
        cls.world = web("world")
        cls.lenses = {lens["id"]: lens for lens in web("lenses")["lenses"]}

    def test_exact_phase5b_batch_preservation_class_shares_and_nulls(self):
        coverage = self.batch
        self.assertEqual(self.doc["source"], "worldcover_2021")
        self.assertIn("phase5f_anhui_shanghai", self.doc["batches"])
        self.assertEqual(self.doc["source_resolution_m"], 10)
        self.assertEqual(self.doc["sample_step_pixels"], 25)
        self.assertEqual(coverage["covered_cells"], 192)
        self.assertEqual(coverage["valid_samples"], 4588441)
        self.assertEqual(coverage["matched_samples"], 4588441)
        self.assertEqual(coverage["no_data_samples"], 0)
        self.assertEqual(coverage["no_data_only_cells"], 0)
        self.assertEqual(coverage["province_adcodes"], ["320000", "330000"])
        self.assertEqual(coverage["tile_files"], PHASE5B_TILE_FILES)
        self.assertEqual(coverage["new_cache_tile_files"], [])
        self.assertIn("不是全国", self.doc["scope"])
        self.assertIn("CC BY 4.0", self.doc["license"])
        class_totals = {str(code): 0 for code in CLASS_IDS}
        for key, row in self.batch["cells"].items():
            cell = int(key)
            expected = finish_counts(row["class_counts"])
            self.assertEqual(row["class_shares"], expected["class_shares"])
            self.assertEqual(row["dominant_class"], expected["dominant_class"])
            self.assertEqual(row["cover"], expected["cover"])
            self.assertEqual(row["pct"], expected["pct"])
            self.assertEqual(self.batch["matched_samples_by_cell"][key], row["valid_samples"] + self.batch["no_data_samples_by_cell"].get(key, 0))
            self.assertAlmostEqual(sum(row["class_shares"].values()), 1.0)
            for code in CLASS_IDS:
                class_totals[str(code)] += row["class_counts"][str(code)]
        self.assertEqual(coverage["class_samples"], class_totals)
        self.assertEqual(sum(class_totals.values()), coverage["valid_samples"])
        digest = hashlib.sha256(json.dumps(self.batch["cells"], sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(digest, "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468")
        self.assertEqual(self.lenses["landcover_tree_share"]["values"], self.world["pct"]["forest"])
        self.assertGreaterEqual(sum(value is not None for value in self.lenses["landcover_tree_share"]["values"]), 192)
        for cell, cover in enumerate(self.world["cover"]):
            if cover is None:
                self.assertNotIn(str(cell), self.doc["cells"])
                self.assertTrue(all(self.world["pct"][key][cell] is None for key in PCT_KEYS))

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5B_TILE_FILES)
    def test_required_city_cells_recompute_from_independent_source_pixels(self):
        cities = web("cities")
        validate_required_cities(cities)
        anchors = [("ne-1159151385", 8635, 35721, 0.36692702), ("ne-1159149925", 9373, 34859, 0.56349865)]
        for city_id, cell, valid_samples, tree_share in anchors:
            city = next(row for row in cities if row["id"] == city_id)
            self.assertEqual(city["cell"], cell)
            expected = self.doc["cells"][str(cell)]
            self.assertEqual(expected["valid_samples"], valid_samples)
            self.assertEqual(expected["class_shares"]["10"], tree_share)
            actual = independent_cell_recompute(cell, self.world, interim("worldcover_2021"), interim("datav_provinces"))
            self.assertEqual(actual["class_counts"], expected["class_counts"], city_id)
            self.assertEqual(actual["matched_samples"], self.doc["matched_samples"][cell], city_id)
            self.assertEqual(actual["no_data_samples"], self.doc["no_data_samples"][cell], city_id)
            self.assertGreater(actual["distinct_source_pixels"], 1000)
            recomputed = finish_counts(actual["class_counts"])
            self.assertEqual(recomputed["class_shares"], expected["class_shares"])
            self.assertEqual(recomputed["cover"], expected["cover"])

    def test_prior_guards_admin_geometry_and_rail_od_remain_preserved(self):
        validate_required_cities(web("cities"))
        admin = web("admin_areas")
        self.assertEqual(admin["status"], "partial_phase_5e")
        self.assertEqual(admin["coverage"]["features"], 3152)
        self.assertEqual(admin["coverage"]["county"]["included"], 2819)
        self.assertTrue(all(value == -1 for value in self.world["county"]))
        self.assertEqual(self.world["counties"], [])
        trade = web("trade")
        self.assertEqual(trade["status"], "empty_phase_1")
        self.assertEqual(trade["routes"], [])
        self.assertEqual(trade["zones"], [])
        for area in admin["areas"]:
            self.assertIsNone(area["land_cover"])


if __name__ == "__main__":
    unittest.main()

"""Phase 5A verified Hebei/Shijiazhuang geometry, mappings and representative-cell contracts."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from _support import requires_interim, requires_source_cache

from pipeline.build.admin_areas import representative
from pipeline.core.geo import MapProjection, polygons
from pipeline.core.hexgrid import HexGrid

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
EXPECTED_HASHES = {
    "mca_2023_codes/202301xzqh.html": "4909c8bc2384429a5da76c954c13bc3c7dec4bf2153b4a6dabaf0d1ce332771f",
    "datav_admin_geometry/130000_full.json": "c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7",
    "datav_admin_geometry/130100_full.json": "556b51cd1f2b058e6e0b3f62939f68891f6f45c6284e6d3bb5fbf87ca4212e7b",
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


@requires_source_cache("mca_2023_codes", "datav_admin_geometry")
@requires_interim("mca_2023_codes", "datav_admin_geometry")
class Phase5ASourceTest(unittest.TestCase):
    def test_frozen_hashes_and_mca_inventory(self):
        for relative, expected in EXPECTED_HASHES.items():
            path = CACHE / relative
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), expected)
            manifest = json.loads((path.parent / "manifest.json").read_text())
            self.assertEqual(manifest[path.name]["sha256"], expected)
        mca = interim("mca_2023_codes")
        self.assertEqual(mca["inventory"], {"total": 3209, "province": 34, "prefecture": 333, "county": 2842})
        self.assertEqual(len(mca["rows"]), 3209)
        self.assertEqual(len({row["adcode"] for row in mca["rows"]}), 3209)
        self.assertEqual(mca["source_sha256"], EXPECTED_HASHES["mca_2023_codes/202301xzqh.html"])

    def test_datav_inventory_and_exact_subset_crosswalk(self):
        features = [feature for feature in interim("datav_admin_geometry")["features"] if feature["source_file"] in {"130000_full.json", "130100_full.json"}]
        mca = {row["adcode"]: row for row in interim("mca_2023_codes")["rows"]}
        self.assertEqual(len(features), 33)
        self.assertEqual(sum(feature["source_level"] == "city" for feature in features), 11)
        self.assertEqual(sum(feature["source_level"] == "district" for feature in features), 22)
        for feature in features:
            code = feature["adcode"]
            expected_level = "prefecture" if feature["source_level"] == "city" else "county"
            self.assertEqual(mca[code]["name"], feature["name"])
            self.assertEqual(mca[code]["preliminary_level"], expected_level)
            self.assertEqual(str(feature["parent"]["adcode"]), "130000" if expected_level == "prefecture" else "130100")
            self.assertEqual(feature["source_sha256"], EXPECTED_HASHES[f"datav_admin_geometry/{feature['source_file']}"])


class Phase5AOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("admin_areas")
        cls.areas = [area for area in cls.doc["areas"] if area["source_file"] in {"130000_full.json", "130100_full.json"}]
        cls.world = web("world")
        cls.proj = MapProjection(**cls.world["projection"])
        cls.grid = HexGrid(**cls.world["grid"])

    @property
    def source(self):
        return {feature["adcode"]: feature for feature in interim("datav_admin_geometry")["features"]}

    def test_scoped_coverage_and_no_province_relabel(self):
        self.assertEqual(self.doc["status"], "partial_phase_5e")
        self.assertEqual(self.doc["sources"], ["mca_2023_codes", "datav_admin_geometry"])
        coverage = self.doc["coverage"]
        self.assertEqual(coverage["features"], 3152)
        self.assertEqual(coverage["prefecture"]["included"], 333)
        self.assertEqual(coverage["county"]["included"], 2819)
        self.assertEqual(len(self.areas), 33)
        self.assertEqual(sum(area["level"] == "prefecture" for area in self.areas), 11)
        self.assertEqual(sum(area["level"] == "county" for area in self.areas), 22)
        self.assertEqual(coverage["prefecture_scopes"]["130000"], 11)
        self.assertEqual(coverage["county_scopes"]["130100"], 22)
        self.assertEqual(coverage["mca_inventory"], {"total": 3209, "province": 34, "prefecture": 333, "county": 2842})
        self.assertNotIn("130000", {area["adcode"] for area in self.doc["areas"]})
        self.assertEqual(self.world["counties"], [])
        self.assertEqual(set(self.world["county"]), {-1})
        self.assertIn("不是全国县级完整覆盖", self.doc["scope"]["description"])
        self.assertIn("不是批准标准地图", self.doc["note"])

    @requires_interim("datav_admin_geometry")
    def test_every_projected_ring_and_vertex_is_preserved(self):
        self.assertEqual(sum(area["source_vertex_count"] for area in self.areas), 9056)
        for area in self.areas:
            feature = self.source[area["adcode"]]
            source_polygons = polygons(feature["geometry"])
            expected = [[[round(x, 2), round(y, 2)] for x, y in (self.proj(lon, lat) for lon, lat in ring)] for polygon in source_polygons for ring in polygon]
            self.assertEqual(area["main"], expected, area["adcode"])
            self.assertEqual(area["source_polygon_count"], len(source_polygons))
            self.assertEqual(area["source_ring_count"], sum(len(polygon) for polygon in source_polygons))
            self.assertEqual(area["source_vertex_count"], sum(len(ring) for polygon in source_polygons for ring in polygon))
            self.assertEqual(area["source_geometry_type"], feature["geometry"]["type"])
            self.assertEqual(area["source_file"], feature["source_file"])
            self.assertEqual(area["source_sha256"], feature["source_sha256"])

    @requires_interim("datav_admin_geometry")
    def test_representative_cells_recompute_and_no_cell_fixture_is_explicit(self):
        with_cell = 0
        for area in self.areas:
            feature = self.source[area["adcode"]]
            expected = representative(feature, area["main"], self.grid, self.proj)
            for key in ("x", "y", "cell", "representative_point_source", "representative_cell_semantics", "cell_note"):
                self.assertEqual(area[key], expected[key], (area["adcode"], key))
            if area["cell"] is not None:
                with_cell += 1
                self.assertEqual(area["representative_cell_semantics"], "representative_cell_not_ownership")
                self.assertEqual(self.grid.cell_at(area["x"], area["y"]), area["cell"])
            else:
                self.assertEqual(area["representative_cell_semantics"], "no_grid_cell_inside")
        self.assertEqual(with_cell, 33)
        self.assertEqual(self.doc["coverage"]["with_representative_cell"], 3151)
        self.assertEqual(self.doc["coverage"]["without_representative_cell"], 1)
        grid = HexGrid(radius=25, cols=1, rows=1)
        square = [[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]
        no_cell = representative({"center": [0, 0], "centroid": [0, 0]}, [square], grid, lambda lon, lat: (lon, lat))
        self.assertIsNone(no_cell["cell"])
        self.assertEqual(no_cell["representative_cell_semantics"], "no_grid_cell_inside")
        self.assertIn("不伪造代表网格", no_cell["cell_note"])

    def test_all_socioeconomic_values_stay_null_and_bbox_recomputes(self):
        for area in self.doc["areas"]:
            for key in ("population", "gdp", "land_km2", "density", "land_cover"):
                self.assertIsNone(area[key], (area["adcode"], key))
            xs = [point[0] for ring in area["main"] for point in ring]
            ys = [point[1] for ring in area["main"] for point in ring]
            self.assertEqual(area["geometry_bbox"], [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)])
        self.assertTrue(all(value is None for value in self.doc["unavailable"].values()))


if __name__ == "__main__":
    unittest.main()

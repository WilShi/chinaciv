"""Phase 5C Jiangsu/Zhejiang prefecture and Nanjing/Ningbo county geometry acceptance."""

import hashlib
import json
import unittest
from functools import cache
from pathlib import Path

from _support import requires_interim, requires_source_cache

from pipeline.build.admin_areas import representative
from pipeline.build.cities import validate_required_cities
from pipeline.core.geo import MapProjection, polygons
from pipeline.core.hexgrid import HexGrid

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
EXPECTED_HASHES = {
    "130000_full.json": "c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7",
    "320000_full.json": "6af17f07a3c83bad7d4d552efdd7f59ba8f7574363d1a686f59bc1d0f91733e7",
    "330000_full.json": "f87241d47687264861aa619b8dc37ffeb61a2be5d6018a8c01ec0ce0acb5cb38",
    "130100_full.json": "556b51cd1f2b058e6e0b3f62939f68891f6f45c6284e6d3bb5fbf87ca4212e7b",
    "320100_full.json": "14871d1526fb14cc967a33aa06df20f157ad7b0759b7d9281be377f2e1adac6d",
    "330200_full.json": "c6358c107be40715aac44a681258d49c8dad9698c9504c7c970a6b96e1cf2169",
}
SCOPES = {
    "130000_full.json": (11, "city", 130000),
    "320000_full.json": (13, "city", 320000),
    "330000_full.json": (11, "city", 330000),
    "130100_full.json": (22, "district", 130100),
    "320100_full.json": (11, "district", 320100),
    "330200_full.json": (10, "district", 330200),
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class Phase5CSourceTest(unittest.TestCase):
    @requires_source_cache("datav_admin_geometry", "datav_cities")
    def test_six_frozen_sources_and_offline_byte_reuse(self):
        manifest = json.loads((CACHE / "datav_admin_geometry" / "manifest.json").read_text())
        city_manifest = json.loads((CACHE / "datav_cities" / "manifest.json").read_text())
        for name, expected in EXPECTED_HASHES.items():
            body = (CACHE / "datav_admin_geometry" / name).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), expected)
            self.assertEqual(manifest[name]["sha256"], expected)
            self.assertEqual(manifest[name]["bytes"], len(body))
            self.assertEqual(manifest[name]["final_url"], "https://geo.datav.aliyun.com/areas_v3/bound/" + name)
        for name in ("320000_full.json", "330000_full.json"):
            self.assertEqual((CACHE / "datav_admin_geometry" / name).read_bytes(), (CACHE / "datav_cities" / name).read_bytes())
            self.assertEqual(manifest[name]["sha256"], city_manifest[name]["sha256"])
            # Current delivery records explicit offline reuse; a fresh online-first
            # cache may instead record a real retrieval of the same frozen bytes.
            if "reused_from_cache" in manifest[name]:
                self.assertEqual(manifest[name]["reused_from_cache"], "datav_cities")
                self.assertIsNone(manifest[name]["retrieved"])
            else:
                self.assertIsNotNone(manifest[name]["retrieved"])
        for name in ("320100_full.json", "330200_full.json"):
            self.assertIsNotNone(manifest[name]["retrieved"])

    @requires_interim("datav_admin_geometry", "mca_2023_codes")
    def test_exact_mca_crosswalk_and_scope_inventories(self):
        source = [feature for feature in interim("datav_admin_geometry")["features"] if feature["source_file"] in SCOPES]
        mca = {row["adcode"]: row for row in interim("mca_2023_codes")["rows"]}
        self.assertEqual(len(source), 78)
        self.assertEqual(len({feature["adcode"] for feature in source}), 78)
        for filename, (count, level, parent) in SCOPES.items():
            rows = [feature for feature in source if feature["source_file"] == filename]
            self.assertEqual(len(rows), count, filename)
            for feature in rows:
                code = feature["adcode"]
                expected_level = "prefecture" if level == "city" else "county"
                self.assertEqual(feature["source_level"], level)
                self.assertEqual(feature["parent"], {"adcode": parent})
                self.assertEqual(mca[code]["name"], feature["name"])
                self.assertEqual(mca[code]["preliminary_level"], expected_level)
                self.assertEqual(feature["source_sha256"], EXPECTED_HASHES[filename])


class Phase5COutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("admin_areas")
        cls.areas = [area for area in cls.doc["areas"] if area["source_file"] in SCOPES]
        cls.world = web("world")
        cls.proj = MapProjection(**cls.world["projection"])
        cls.grid = HexGrid(**cls.world["grid"])

    @property
    def source(self):
        return {feature["adcode"]: feature for feature in interim("datav_admin_geometry")["features"]}

    def test_scope_coverage_full_paths_and_no_national_claim(self):
        self.assertEqual(self.doc["version"], 2)
        self.assertEqual(self.doc["status"], "partial_phase_5e")
        self.assertEqual(len(self.doc["scope"]["province_adcodes"]), 31)
        self.assertEqual(self.doc["coverage"]["preserved_county_scopes"], {"130100": 22, "320100": 11, "330200": 10})
        self.assertIn("不是全国县级完整覆盖", self.doc["scope"]["description"])
        self.assertEqual(self.doc["coverage"]["features"], 3152)
        self.assertEqual(self.doc["coverage"]["prefecture"], {"included": 333, "inventory": 333, "scope": "MCA 2023 全国333个地级单位完整覆盖"})
        self.assertEqual(self.doc["coverage"]["prefecture_scopes"]["130000"], 11)
        self.assertEqual(self.doc["coverage"]["prefecture_scopes"]["320000"], 13)
        self.assertEqual(self.doc["coverage"]["prefecture_scopes"]["330000"], 11)
        self.assertEqual({code: self.doc["coverage"]["county_scopes"][code] for code in ("130100", "320100", "330200")}, {"130100": 22, "320100": 11, "330200": 10})
        self.assertEqual(self.doc["coverage"]["prefecture"]["inventory"], 333)
        self.assertEqual(self.doc["coverage"]["county"]["inventory"], 2842)
        self.assertEqual(self.world["counties"], [])
        self.assertEqual(set(self.world["county"]), {-1})
        expected_paths = {
            "320100": ("江苏省南京市", "江苏省", "江苏省", "320000"),
            "330200": ("浙江省宁波市", "浙江省", "浙江省", "330000"),
            "320102": ("江苏省南京市玄武区", "江苏省", "南京市", "320100"),
            "330203": ("浙江省宁波市海曙区", "浙江省", "宁波市", "330200"),
            "330282": ("浙江省宁波市慈溪市", "浙江省", "宁波市", "330200"),
        }
        for code, (full, province, parent_name, parent) in expected_paths.items():
            area = next(area for area in self.doc["areas"] if area["adcode"] == code)
            self.assertEqual((area["full"], area["province_name"], area["parent_name"], area["parent_adcode"]), (full, province, parent_name, parent))

    @requires_interim("datav_admin_geometry")
    def test_every_ring_vertex_bbox_and_null_statistic_recomputes(self):
        self.assertEqual(len(self.areas), 78)
        self.assertEqual(sum(area["source_vertex_count"] for area in self.areas), 24387)
        for area in self.areas:
            feature = self.source[area["adcode"]]
            source_polygons = polygons(feature["geometry"])
            expected = [[[round(x, 2), round(y, 2)] for x, y in (self.proj(lon, lat) for lon, lat in ring)] for polygon in source_polygons for ring in polygon]
            self.assertEqual(area["main"], expected, area["adcode"])
            self.assertEqual(area["source_polygon_count"], len(source_polygons))
            self.assertEqual(area["source_ring_count"], sum(len(polygon) for polygon in source_polygons))
            self.assertEqual(area["source_vertex_count"], sum(len(ring) for polygon in source_polygons for ring in polygon))
            xs = [point[0] for ring in expected for point in ring]
            ys = [point[1] for ring in expected for point in ring]
            self.assertEqual(area["geometry_bbox"], [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)])
            for key in ("population", "gdp", "land_km2", "density", "land_cover"):
                self.assertIsNone(area[key], (area["adcode"], key))

    @requires_interim("datav_admin_geometry")
    def test_representative_cells_and_required_city_protection(self):
        for area in self.areas:
            expected = representative(self.source[area["adcode"]], area["main"], self.grid, self.proj)
            for key in ("x", "y", "cell", "representative_point_source", "representative_cell_semantics", "cell_note"):
                self.assertEqual(area[key], expected[key], (area["adcode"], key))
        self.assertEqual(self.doc["coverage"]["with_representative_cell"], 3151)
        self.assertEqual(self.doc["coverage"]["without_representative_cell"], 1)
        cities = web("cities")
        validate_required_cities(cities)
        for city_id, adcode, cell in (("ne-1159151385", "320100", 8635), ("ne-1159149925", "330200", 9373)):
            city = next(row for row in cities if row["id"] == city_id)
            area = next(row for row in self.doc["areas"] if row["adcode"] == adcode)
            self.assertEqual(city["official_city"]["adcode"], adcode)
            self.assertEqual(city["cell"], cell)
            self.assertEqual(area["cell"], cell)
        port = next(row for row in web("infrastructure")["ports"] if row["id"] == "nbs16-25-ningbo_zhoushan")
        self.assertTrue(all(port[key] is None for key in ("coordinates", "x", "y", "cell", "province_id")))


if __name__ == "__main__":
    unittest.main()

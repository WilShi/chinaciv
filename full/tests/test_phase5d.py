"""Phase 5D nationwide prefecture geometry and preserved prior-feature acceptance."""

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
from pipeline.sources.datav_admin_geometry import COUNTY_FILES, MAINLAND_PROVINCE_ADODES, PROVINCE_FILES, geometry_errors

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
EXPECTED_PROVINCE_COUNTS = {
    "110000": 0, "120000": 0, "130000": 11, "140000": 11, "150000": 12,
    "210000": 14, "220000": 9, "230000": 13, "310000": 0, "320000": 13,
    "330000": 11, "340000": 16, "350000": 9, "360000": 11, "370000": 16,
    "410000": 17, "420000": 13, "430000": 14, "440000": 21, "450000": 14,
    "460000": 4, "500000": 0, "510000": 21, "520000": 9, "530000": 16,
    "540000": 7, "610000": 10, "620000": 14, "630000": 8, "640000": 5, "650000": 14,
}
EXPECTED_PROVINCE_HASHES = {
    "110000": "7a333e5737d1e69a7e90400874ec908d5cb5c6a8d8efead24c0f137345054d95",
    "120000": "9626c700abca708da272e03879ad98db4f1385fad11b8877481b13a0c2ef86db",
    "130000": "c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7",
    "140000": "5da8144cc2d3a6ab6be40a63fd2ed099a33f1deae8e727214542e73f410ff607",
    "150000": "9a4a3b95d903b064c8e815b78d4f80f391b4bdafd3b52dabd854755457385660",
    "210000": "679ec739045413f4de0898a9d6a7957f6ffc551809f3f52c786a30d6242b02c5",
    "220000": "828be8771e676322a81f560611821230d66e1e1dca87308efd7865b27423e605",
    "230000": "f8d3bdbee4068811237efd23fe349a4c6e3bc99334079f9746f19e7df5ea4854",
    "310000": "f699513d5eb63d56350018d90db92345aeefc88c9e4f76197ea405178b6c31ae",
    "320000": "6af17f07a3c83bad7d4d552efdd7f59ba8f7574363d1a686f59bc1d0f91733e7",
    "330000": "f87241d47687264861aa619b8dc37ffeb61a2be5d6018a8c01ec0ce0acb5cb38",
    "340000": "7ca3290e0458f34086df4d61fa9804e2c624d55dfe5f8f6a841844b5dcd43207",
    "350000": "0c749acd0048a5042a5ee701ddd5a87c17ff91afb9b728d23b7253799135b58f",
    "360000": "ee9696faaca6e644fb0f1aebfc0bd800beb938dd2eb1737fcb8b244072405d9e",
    "370000": "04d600e257db17869aa7fabcfcd6a87a7236791a7f02dd891636f5f58da0133f",
    "410000": "34119256db754324763c8484122d71524818c9cec974207bd27a9aafe2d8ad63",
    "420000": "0acb559fcfe2ab2c5d2707c2477e60facdf4328ad89b8ab7d9126c5166675502",
    "430000": "091cb4e77e2bc73fb37c8a9b3b174db9b2008db5f544a7156f5a8ad34e77dd66",
    "440000": "209ad617a296b154c4fd0828180b2a9ab2b270044990ab34e72a344ce913c8c7",
    "450000": "5bdcaa8808d78065be4a496718b449c5b97d1ef27900bbfcd2407f69c5f6c041",
    "460000": "ae44b392cf32ff7f7df5466ca16fa7f1b70b9fb9c36f00f54d6f142d011c65e4",
    "500000": "ab7c6769ee2c8941054b71d82261eae5385e237354aea1887e00c416872c457d",
    "510000": "e8e3a3820d97ca3453c18c6335703f4e4f93df95ba394a1259eebab59e7072b1",
    "520000": "3336ddee76a8d33a5841f928c764ec4e4bb33988ec59d08efc75000251af1cf6",
    "530000": "c11c7adf7581fc53e965bf0fd2b3217213f118c59ebddf4cab929c51ee00aa6e",
    "540000": "ba95ab3f6b9183942c183d66d1258ac710dcdf9cb49c51f79915532379747c81",
    "610000": "969ca94cc865bf3a37c22e30d7c0125196fd22175f7c212953185f7c67921682",
    "620000": "5252d2ce49a7b6f721d5ca9404a2960b428fab09b6f62256fe62db0218d1123e",
    "630000": "42caf689c3c37630aa725bac2351153bac00fb626a01fbe5f141c3a279706936",
    "640000": "99e03114c3f7dff3fad5b87a88ddf2fb08687d117c62bf999236191ca29d78f9",
    "650000": "587b5069eddcad4b5a2f784380351f756f0ba955211721091b85a6528ae74745",
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class Phase5DSourceTest(unittest.TestCase):
    @requires_source_cache("datav_admin_geometry", "datav_cities")
    def test_31_frozen_province_responses_match_hashes_and_original_cache(self):
        manifest = json.loads((CACHE / "datav_admin_geometry" / "manifest.json").read_text())
        original = json.loads((CACHE / "datav_cities" / "manifest.json").read_text())
        self.assertEqual(MAINLAND_PROVINCE_ADODES, list(EXPECTED_PROVINCE_COUNTS))
        self.assertEqual(len(PROVINCE_FILES), 31)
        for code, expected_hash in EXPECTED_PROVINCE_HASHES.items():
            name = f"{code}_full.json"
            body = (CACHE / "datav_admin_geometry" / name).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), expected_hash)
            self.assertEqual(manifest[name]["sha256"], expected_hash)
            self.assertEqual(manifest[name]["bytes"], len(body))
            self.assertEqual(body, (CACHE / "datav_cities" / name).read_bytes())
            self.assertEqual(manifest[name]["sha256"], original[name]["sha256"])
            if code != "130000":
                self.assertEqual(manifest[name]["reused_from_cache"], "datav_cities")
                self.assertIsNone(manifest[name]["retrieved"])
        for name in COUNTY_FILES:
            body = (CACHE / "datav_admin_geometry" / name).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), manifest[name]["sha256"])
            self.assertEqual(manifest[name]["bytes"], len(body))

    @requires_interim("datav_admin_geometry", "mca_2023_codes")
    def test_phase5d_subset_and_30_direct_admin_crosswalks_are_preserved(self):
        source = interim("datav_admin_geometry")
        mca = {row["adcode"]: row for row in interim("mca_2023_codes")["rows"]}
        target = {code for code, row in mca.items() if row["preliminary_level"] == "prefecture"}
        features = source["features"]
        prefectures = [feature for feature in features if feature["level"] == "prefecture"]
        counties = [feature for feature in features if feature["source_file"] in COUNTY_FILES]
        phase5d = prefectures + counties
        self.assertEqual(len(phase5d), 376)
        self.assertEqual(len({feature["adcode"] for feature in phase5d}), 376)
        self.assertEqual({feature["adcode"] for feature in prefectures}, target)
        self.assertEqual(len(counties), 43)
        for feature in phase5d:
            code = feature["adcode"]
            expected_level = feature["level"]
            expected_parent = code[:2] + "0000" if expected_level == "prefecture" else feature["source_file"][:6]
            expected_name = mca[code]["name"] if expected_level == "prefecture" else mca[code]["name"].removesuffix("*")
            self.assertEqual(expected_name, feature["name"])
            self.assertEqual(mca[code]["preliminary_level"], expected_level)
            self.assertEqual(str(feature["parent"]["adcode"]), expected_parent)
            self.assertEqual(geometry_errors(feature["geometry"]), [], code)
        audit = source["audit"]
        self.assertEqual(audit["source_records"], 3177)
        self.assertEqual(audit["matched_prefectures"], 333)
        self.assertEqual(audit["target_prefectures"], 333)
        self.assertEqual(audit["target_failures"], [])
        self.assertEqual(audit["geometry_failures"], [])
        self.assertEqual(audit["out_of_scope_direct_municipality_districts"], 86)
        direct = audit["province_administered_county_crosswalks"]
        self.assertEqual(len(direct), 30)
        self.assertTrue({row["adcode"] for row in direct}.isdisjoint(target))
        self.assertTrue({row["adcode"] for row in direct} <= {feature["adcode"] for feature in features if feature["level"] == "county"})
        for row in direct:
            self.assertEqual(row["source_level"], "city")
            self.assertEqual(row["level"], "county")
            self.assertEqual(row["crosswalk"], "province_administered_mca_county")
        self.assertEqual({code: sum(row["source_file"] == f"{code}_full.json" for row in direct) for code in ("410000", "420000", "460000", "650000")}, {"410000": 1, "420000": 4, "460000": 15, "650000": 10})

    @requires_interim("datav_admin_geometry")
    def test_every_province_audit_reconciles_to_mca(self):
        responses = interim("datav_admin_geometry")["audit"]["province_responses"]
        self.assertEqual(len(responses), 31)
        self.assertEqual({row["province_adcode"]: row["matched_prefectures"] for row in responses}, EXPECTED_PROVINCE_COUNTS)
        for row in responses:
            self.assertEqual(row["source_sha256"], EXPECTED_PROVINCE_HASHES[row["province_adcode"]])
            self.assertEqual(row["matched_prefectures"], EXPECTED_PROVINCE_COUNTS[row["province_adcode"]])
        self.assertEqual(sum(row["mca_prefecture_inventory"] for row in responses), 333)
        self.assertEqual(sum(row["matched_prefectures"] for row in responses), 333)

    def test_geometry_rejects_fake_or_malformed_substitutes(self):
        valid = {"type": "Polygon", "coordinates": [[[110, 30], [111, 30], [111, 31], [110, 30]]]}
        self.assertEqual(geometry_errors(valid), [])
        self.assertTrue(geometry_errors({"type": "Point", "coordinates": [110, 30]}))
        self.assertTrue(geometry_errors({"type": "Polygon", "coordinates": []}))
        self.assertTrue(geometry_errors({"type": "Polygon", "coordinates": [[[110, 30], [111, 30], [111, 31]]]}))
        self.assertTrue(geometry_errors({"type": "Polygon", "coordinates": [[[110, 30], [111, 30], [float("nan"), 31], [110, 30]]]}))


class Phase5DOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("admin_areas")
        cls.areas = [area for area in cls.doc["areas"] if area["level"] == "prefecture" or area["source_file"] in COUNTY_FILES]
        cls.world = web("world")
        cls.proj = MapProjection(**cls.world["projection"])
        cls.grid = HexGrid(**cls.world["grid"])

    @property
    def source(self):
        return {feature["adcode"]: feature for feature in interim("datav_admin_geometry")["features"]}

    @requires_interim("datav_admin_geometry")
    def test_exact_nationwide_coverage_and_no_county_overclaim(self):
        self.assertEqual(self.doc["status"], "partial_phase_5e")
        self.assertEqual(self.doc["coverage"]["features"], 3152)
        self.assertEqual(self.doc["coverage"]["prefecture"]["included"], 333)
        self.assertEqual(self.doc["coverage"]["prefecture"]["inventory"], 333)
        self.assertEqual(self.doc["coverage"]["county"]["included"], 2819)
        self.assertEqual(self.doc["coverage"]["county"]["inventory"], 2842)
        self.assertEqual(len(self.areas), 376)
        self.assertEqual(sum(area["source_vertex_count"] for area in self.areas), 150736)
        self.assertEqual(sum(area["source_polygon_count"] for area in self.areas), 1072)
        self.assertEqual(sum(area["source_ring_count"] for area in self.areas), 1077)
        self.assertEqual(self.doc["coverage"]["with_representative_cell"], 3151)
        self.assertEqual(self.doc["coverage"]["without_representative_cell"], 1)
        self.assertIn("不是全国县级完整覆盖", self.doc["scope"]["description"])
        self.assertEqual(self.doc["audit"], interim("datav_admin_geometry")["audit"])
        self.assertEqual(self.world["counties"], [])
        self.assertEqual(set(self.world["county"]), {-1})

    @requires_interim("datav_admin_geometry")
    def test_all_real_geometry_parent_paths_nulls_and_representative_cells_recompute(self):
        for area in self.areas:
            code = area["adcode"]
            feature = self.source[code]
            source_polygons = polygons(feature["geometry"])
            expected = [[[round(x, 2), round(y, 2)] for x, y in (self.proj(lon, lat) for lon, lat in ring)] for polygon in source_polygons for ring in polygon]
            self.assertEqual(area["main"], expected, code)
            self.assertEqual(area["source_vertex_count"], sum(len(ring) for polygon in source_polygons for ring in polygon))
            self.assertEqual(area["source_ring_count"], sum(len(polygon) for polygon in source_polygons))
            self.assertEqual(area["source_polygon_count"], len(source_polygons))
            self.assertEqual(area["full"], area["province_name"] + (area["parent_name"] if area["level"] == "county" else "") + area["name"])
            for key in ("population", "gdp", "land_km2", "density", "land_cover"):
                self.assertIsNone(area[key], (code, key))
            point = representative(feature, expected, self.grid, self.proj)
            for key in ("x", "y", "cell", "representative_point_source", "representative_cell_semantics", "cell_note"):
                self.assertEqual(area[key], point[key], (code, key))
        sansha = next(area for area in self.doc["areas"] if area["adcode"] == "460300")
        self.assertEqual(sansha["name"], "三沙市")
        self.assertIsNone(sansha["cell"])
        self.assertEqual(sansha["representative_cell_semantics"], "no_grid_cell_inside")
        self.assertEqual(sansha["source_vertex_count"], 599)
        self.assertTrue(sansha["main"])

    def test_required_cities_landcover_port_and_rail_od_guards_remain_intact(self):
        cities = web("cities")
        validate_required_cities(cities)
        for city_id, adcode, cell in (("ne-1159151385", "320100", 8635), ("ne-1159149925", "330200", 9373)):
            city = next(row for row in cities if row["id"] == city_id)
            area = next(row for row in self.doc["areas"] if row["adcode"] == adcode)
            self.assertEqual(city["official_city"]["adcode"], adcode)
            self.assertEqual(city["cell"], cell)
            self.assertEqual(area["cell"], cell)
        urumqi = next(row for row in self.doc["areas"] if row["adcode"] == "650100")
        self.assertEqual((urumqi["name"], urumqi["full"], urumqi["cell"]), ("乌鲁木齐市", "新疆维吾尔自治区乌鲁木齐市", 4181))
        port = next(row for row in web("infrastructure")["ports"] if row["id"] == "nbs16-25-ningbo_zhoushan")
        self.assertTrue(all(port[key] is None for key in ("coordinates", "x", "y", "cell", "province_id")))
        self.assertEqual(port["tons"], 1377090000)
        self.assertIn("phase5f_anhui_shanghai", web("land_cover")["batches"])
        self.assertEqual(web("land_cover")["batches"]["phase5b_jiangsu_zhejiang"]["covered_cells"], 192)
        self.assertGreater(web("land_cover")["coverage"]["covered_cells"], 192)
        self.assertEqual(web("trade")["routes"], [])
        self.assertEqual(web("trade")["status"], "empty_phase_1")


if __name__ == "__main__":
    unittest.main()

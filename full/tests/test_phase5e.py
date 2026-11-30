"""Phase 5E nationwide county geometry, explicit gaps and preserved-feature acceptance."""

import hashlib
import json
import unittest
from collections import Counter
from functools import cache
from pathlib import Path

from _support import requires_interim, requires_source_cache

from pipeline.build.admin_areas import representative
from pipeline.build.cities import validate_required_cities
from pipeline.core.geo import MapProjection, polygons
from pipeline.core.hexgrid import HexGrid
from pipeline.sources.datav_admin_geometry import COUNTY_FILES, EXPECTED_EMPTY_PARENT_ADODES, PROVINCE_FILES, geometry_errors

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "datav_admin_geometry"
MISSING = {
    "320613": "崇川区", "320614": "海门区", "340212": "繁昌区", "350404": "三元区",
    "350405": "沙县区", "350604": "龙海区", "350605": "长泰区", "410307": "偃师区",
    "410308": "孟津区", "421088": "监利市", "431181": "祁阳市", "450181": "横州市",
    "513402": "会理市", "520204": "水城区", "520581": "黔西市", "532302": "禄丰市",
    "540481": "米林市", "540581": "错那市", "610305": "凤翔区", "610981": "旬阳市",
    "654203": "沙湾市", "659011": "新星市*", "659012": "白杨市*",
}
UNEXPECTED = {
    "232718", "320602", "320684", "340211", "350403", "350427", "350625", "350681",
    "410306", "410381", "421023", "431121", "450127", "460301", "460302", "513425",
    "520221", "520522", "532331", "540422", "540530", "610322", "610928", "632825", "654223",
}


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


@requires_interim("datav_admin_geometry", "mca_2023_codes")
class Phase5ESourceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = interim("datav_admin_geometry")
        cls.audit = cls.source["audit"]
        cls.mca = {row["adcode"]: row for row in interim("mca_2023_codes")["rows"]}
        cls.features = cls.source["features"]

    @requires_source_cache("datav_admin_geometry")
    def test_360_real_response_hashes_and_parent_inventories(self):
        manifest = json.loads((CACHE / "manifest.json").read_text())
        self.assertEqual(len(manifest), 360)
        self.assertEqual(self.audit["available_source_files"], 360)
        self.assertEqual(len(self.audit["parent_responses"]), 333)
        available = [row for row in self.audit["parent_responses"] if row["status"] == "available"]
        empty = [row for row in self.audit["parent_responses"] if row["status"] == "expected_empty_no_county_units"]
        self.assertEqual(len(available), 329)
        self.assertEqual({row["parent_adcode"] for row in empty}, EXPECTED_EMPTY_PARENT_ADODES)
        self.assertEqual(sum(row["source_features"] for row in available), 2728)
        self.assertEqual(self.audit["source_records"], 3177)
        for name, entry in manifest.items():
            body = (CACHE / name).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), entry["sha256"], name)
            self.assertEqual(len(body), entry["bytes"], name)
            self.assertEqual(entry["final_url"], "https://geo.datav.aliyun.com/areas_v3/bound/" + name)
        new_files = set(manifest) - set(PROVINCE_FILES) - set(COUNTY_FILES)
        self.assertEqual(len(new_files), 326)
        self.assertTrue(all(manifest[name]["retrieved"] for name in new_files))

    def test_exact_county_target_gaps_and_unexpected_source_records(self):
        target = {code for code, row in self.mca.items() if row["preliminary_level"] == "county"}
        emitted = {feature["adcode"] for feature in self.features if feature["level"] == "county"}
        missing = self.audit["missing_counties"]
        self.assertEqual(len(target), 2842)
        self.assertEqual(len(emitted), 2819)
        self.assertEqual({row["adcode"] for row in missing}, set(MISSING))
        self.assertEqual({row["mca_name"] for row in missing}, set(MISSING.values()))
        self.assertEqual(emitted | {row["adcode"] for row in missing}, target)
        self.assertTrue(emitted.isdisjoint(MISSING))
        unexpected = self.audit["unexpected_source_records"]
        self.assertEqual({row["adcode"] for row in unexpected}, UNEXPECTED)
        self.assertEqual(len(unexpected), 25)
        self.assertTrue({feature["adcode"] for feature in self.features}.isdisjoint(UNEXPECTED))
        self.assertEqual(self.audit["target_failures"], [])
        self.assertEqual(self.audit["county_crosswalk_failures"], [])
        self.assertEqual(self.audit["geometry_failures"], [])
        for row in missing:
            self.assertIn("HTTP 404", row["single_adcode_response"])

    def test_every_feature_has_exact_mca_identity_parent_and_real_geometry(self):
        self.assertEqual(len(self.features), 3152)
        self.assertEqual(Counter(feature["level"] for feature in self.features), {"prefecture": 333, "county": 2819})
        self.assertEqual(Counter(feature["source_level"] for feature in self.features), {"city": 363, "district": 2789})
        for feature in self.features:
            code = feature["adcode"]
            row = self.mca[code]
            self.assertEqual(feature["mca_name"], row["name"])
            expected_name = row["name"] if feature["level"] == "prefecture" else row["name"].removesuffix("*")
            self.assertEqual(feature["name"], expected_name, code)
            self.assertEqual(row["preliminary_level"], feature["level"])
            self.assertEqual(str(feature["parent"]["adcode"]), code[:2] + "0000" if feature["level"] == "prefecture" else feature["source_file"][:6])
            self.assertEqual(geometry_errors(feature["geometry"]), [], code)
        direct = self.audit["province_administered_county_crosswalks"]
        self.assertEqual(len(direct), 30)
        self.assertTrue(all(row["source_level"] == "city" and row["level"] == "county" and row["mca_name"].endswith("*") for row in direct))
        self.assertTrue({"659011", "659012"}.isdisjoint({row["adcode"] for row in direct}))
        self.assertEqual(self.audit["out_of_scope_direct_municipality_districts"], 86)


class Phase5EOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("admin_areas")
        cls.world = web("world")
        cls.proj = MapProjection(**cls.world["projection"])
        cls.grid = HexGrid(**cls.world["grid"])

    @property
    def source(self):
        return {feature["adcode"]: feature for feature in interim("datav_admin_geometry")["features"]}

    def test_coverage_totals_null_statistics_and_explicit_gaps(self):
        self.assertEqual(self.doc["status"], "partial_phase_5e")
        self.assertEqual(self.doc["coverage"]["features"], 3152)
        self.assertEqual(self.doc["coverage"]["prefecture"]["included"], 333)
        self.assertEqual(self.doc["coverage"]["county"], {"included": 2819, "inventory": 2842, "scope": "全国2819个已核验县级 feature；23个真实缺口"})
        self.assertEqual(sum(self.doc["coverage"]["county_scopes"].values()), 2819)
        self.assertEqual(self.doc["coverage"]["missing_counties"], 23)
        self.assertEqual(self.doc["coverage"]["unexpected_source_records"], 25)
        self.assertEqual(sum(area["source_vertex_count"] for area in self.doc["areas"]), 1111258)
        self.assertEqual(sum(area["source_polygon_count"] for area in self.doc["areas"]), 5362)
        self.assertEqual(sum(area["source_ring_count"] for area in self.doc["areas"]), 5372)
        self.assertEqual(self.doc["coverage"]["with_representative_cell"], 3151)
        self.assertEqual(self.doc["coverage"]["without_representative_cell"], 1)
        self.assertIn("23个新 adcode", self.doc["scope"]["description"])
        self.assertIn("不是全国县级完整覆盖", self.doc["scope"]["description"])
        self.assertEqual(self.world["counties"], [])
        self.assertEqual(set(self.world["county"]), {-1})
        for area in self.doc["areas"]:
            for key in ("population", "gdp", "land_km2", "density", "land_cover"):
                self.assertIsNone(area[key], (area["adcode"], key))

    @requires_interim("datav_admin_geometry")
    def test_every_projected_vertex_parent_path_and_representative_cell_recomputes(self):
        for area in self.doc["areas"]:
            code = area["adcode"]
            feature = self.source[code]
            source_polygons = polygons(feature["geometry"])
            expected = [[[round(x, 2), round(y, 2)] for x, y in (self.proj(lon, lat) for lon, lat in ring)] for polygon in source_polygons for ring in polygon]
            self.assertEqual(area["main"], expected, code)
            self.assertEqual(area["source_vertex_count"], sum(len(ring) for polygon in source_polygons for ring in polygon))
            self.assertEqual(area["source_ring_count"], sum(len(polygon) for polygon in source_polygons))
            self.assertEqual(area["source_polygon_count"], len(source_polygons))
            expected_full = area["province_name"] + (area["parent_name"] if area["level"] == "county" and area["parent_adcode"] != area["province_id"] else "") + area["name"]
            self.assertEqual(area["full"], expected_full, code)
            self.assertEqual(area["mca_name"], feature["mca_name"])
            self.assertEqual(area["source_level"], feature["source_level"])
            point = representative(feature, expected, self.grid, self.proj)
            for key in ("x", "y", "cell", "representative_point_source", "representative_cell_semantics", "cell_note"):
                self.assertEqual(area[key], point[key], (code, key))
        no_cell = [area for area in self.doc["areas"] if area["cell"] is None]
        self.assertEqual([(area["adcode"], area["source_vertex_count"]) for area in no_cell], [("460300", 599)])

    def test_preserved_slices_and_direct_admin_paths_are_not_relabelled(self):
        preserved = [area for area in self.doc["areas"] if area["source_file"] in COUNTY_FILES]
        self.assertEqual(len(preserved), 43)
        self.assertEqual(sum(area["source_vertex_count"] for area in preserved), 12083)
        self.assertEqual(self.doc["coverage"]["preserved_county_scopes"], {"130100": 22, "320100": 11, "330200": 10})
        phase5d = [area for area in self.doc["areas"] if area["level"] == "prefecture" or area["source_file"] in COUNTY_FILES]
        self.assertEqual(len(phase5d), 376)
        self.assertEqual(sum(area["source_vertex_count"] for area in phase5d), 150736)
        fixtures = {
            "110101": ("北京市东城区", "district", "exact"),
            "419001": ("河南省济源市", "city", "province_administered_mca_county"),
            "659010": ("新疆维吾尔自治区胡杨河市", "city", "province_administered_mca_county"),
            "320102": ("江苏省南京市玄武区", "district", "exact"),
            "330203": ("浙江省宁波市海曙区", "district", "exact"),
        }
        for code, (full, source_level, crosswalk) in fixtures.items():
            area = next(row for row in self.doc["areas"] if row["adcode"] == code)
            self.assertEqual((area["full"], area["level"], area["source_level"], area["crosswalk"]), (full, "county", source_level, crosswalk))

    def test_required_cities_landcover_port_and_rail_od_remain_intact(self):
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
        self.assertEqual(port["tons"], 1377090000)
        self.assertEqual(web("land_cover")["batches"]["phase5b_jiangsu_zhejiang"]["covered_cells"], 192)
        self.assertGreater(web("land_cover")["coverage"]["covered_cells"], 192)
        self.assertEqual(web("trade")["routes"], [])
        self.assertEqual(web("trade")["status"], "empty_phase_1")


if __name__ == "__main__":
    unittest.main()

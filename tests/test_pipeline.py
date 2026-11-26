import csv
import hashlib
import json
import math
import tempfile
import unittest
from pathlib import Path

from pipeline.build import build_all
from pipeline.economy import read_economy
from pipeline.geo import hex_centres, point_in_geometry, project
from pipeline.mapping import PROVINCE_BY_ID
from pipeline.paths import INTERIM, RAW, WEB_DATA


def strict_load(path):
    with Path(path).open(encoding="utf-8") as handle:
        return json.load(handle, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))


class GeneratedDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.provinces = strict_load(WEB_DATA / "provinces.json")
        cls.cities = strict_load(WEB_DATA / "cities.json")
        cls.hexes = strict_load(WEB_DATA / "hexes.json")
        cls.sources = strict_load(WEB_DATA / "sources.json")
        cls.named = [feature for feature in cls.provinces["features"] if feature["kind"] == "province"]
        cls.by_id = {feature["id"]: feature for feature in cls.named}

    def test_all_generated_json_has_metadata_and_strict_values(self):
        for name, dataset in (("provinces", self.provinces), ("cities", self.cities), ("hexes", self.hexes), ("sources", self.sources)):
            with self.subTest(dataset=name):
                self.assertEqual(dataset["schemaVersion"], 1)
                self.assertTrue(dataset["sourceIds"])
                self.assertIn("units", dataset)
                self.assertIn("vintages", dataset)
        self.assertEqual(self.provinces["units"]["gdp2024"], "million CNY")
        self.assertEqual(self.provinces["units"]["population2020"], "people")
        self.assertIn("2024", self.provinces["vintages"]["gdp2024"])
        self.assertIn("2020", self.provinces["vintages"]["population2020"])

    def test_34_named_features_plus_boundary(self):
        self.assertEqual(len(self.named), 34)
        self.assertEqual(len(self.provinces["features"]), 35)
        self.assertEqual(len({feature["id"] for feature in self.named}), 34)
        boundary = [feature for feature in self.provinces["features"] if feature["id"] == "100000_JD"]
        self.assertEqual(len(boundary), 1)
        self.assertEqual(boundary[0]["kind"], "boundary")
        self.assertFalse(boundary[0]["geometry"]["coordinates"])
        self.assertTrue(boundary[0]["insetGeometry"]["coordinates"])

    def test_geometry_preserves_every_polygon_ring_and_vertex(self):
        raw = strict_load(RAW / "china_provinces.geojson")
        raw_by_id = {str(feature["properties"].get("adcode")): feature for feature in raw["features"]}
        for output in self.provinces["features"]:
            with self.subTest(feature=output["id"]):
                source = raw_by_id[output["id"]]["geometry"]
                source_polygons = source["coordinates"] if source["type"] == "MultiPolygon" else [source["coordinates"]]
                output_polygons = output["geometry"]["coordinates"] + output["insetGeometry"]["coordinates"]
                self.assertEqual(len(output_polygons), len(source_polygons))
                self.assertEqual(sorted(len(polygon) for polygon in output_polygons), sorted(len(polygon) for polygon in source_polygons))
                self.assertEqual(
                    sorted(len(ring) for polygon in output_polygons for ring in polygon),
                    sorted(len(ring) for polygon in source_polygons for ring in polygon),
                )

    def test_exactly_31_mainland_economic_values(self):
        gdp_covered = [feature for feature in self.named if feature["gdp2024"] is not None]
        population_covered = [feature for feature in self.named if feature["population2020"] is not None]
        self.assertEqual(len(gdp_covered), 31)
        self.assertEqual(len(population_covered), 31)
        self.assertTrue(all(feature["mainland"] for feature in gdp_covered))
        self.assertTrue(all(feature["mainland"] for feature in population_covered))
        for province_id in ("710000", "810000", "820000"):
            self.assertIsNone(self.by_id[province_id]["gdp2024"])
            self.assertIsNone(self.by_id[province_id]["population2020"])

    def test_gdp_units_source_and_spot_checks(self):
        self.assertEqual(self.by_id["440000"]["gdp2024"], 14148890)
        self.assertEqual(self.by_id["320000"]["gdp2024"], 13669690)
        source_values = read_economy(RAW)
        for feature in self.named:
            self.assertEqual(feature["gdp2024"], source_values[feature["id"]]["gdp2024"])
            self.assertEqual(feature["population2020"], source_values[feature["id"]]["population2020"])

    def test_population_spot_checks(self):
        self.assertEqual(self.by_id["440000"]["population2020"], 126012510)
        self.assertEqual(self.by_id["370000"]["population2020"], 101527453)

    def test_no_missing_economic_value_is_zero(self):
        for feature in self.named:
            for field in ("gdp2024", "population2020"):
                value = feature[field]
                self.assertFalse(value == 0 and not feature["mainland"])
                if feature["mainland"]:
                    self.assertIsInstance(value, int)
                    self.assertGreater(value, 0)
                else:
                    self.assertIsNone(value)

    def test_cities_are_valid_unique_china_places(self):
        items = self.cities["items"]
        self.assertEqual(len(items), 80)
        self.assertEqual(self.cities["selection"]["availableChinaPlaces"], 400)
        self.assertEqual(len({city["id"] for city in items}), len(items))
        required = {"id", "neId", "nameEn", "nameZh", "adm0name", "coordinates", "point", "populationEstimated", "scalerank", "source", "sourceIds"}
        for city in items:
            with self.subTest(city=city["id"]):
                self.assertTrue(required <= city.keys())
                self.assertEqual(city["adm0name"], "China")
                self.assertEqual(city["source"]["adm0name"], "China")
                self.assertIn("ne_id", city["source"])
                lon, lat = city["coordinates"]
                self.assertTrue(-180 <= lon <= 180 and -90 <= lat <= 90)
                self.assertTrue(all(math.isfinite(value) for value in city["point"]))
                self.assertIsInstance(city["populationEstimated"], int)
                self.assertGreater(city["populationEstimated"], 0)
        self.assertEqual(next(city for city in items if city["nameEn"] == "Beijing")["nameZh"], "北京")
        suzhou = [city["nameZh"] for city in items if city["nameEn"] == "Suzhou"]
        self.assertEqual(set(suzhou), {"苏州", "宿州"})

    def test_hexes_have_valid_unique_province_associations(self):
        items = self.hexes["items"]
        self.assertGreater(len(items), 5000)
        self.assertEqual(self.hexes["nominalSizeKm"], 25)
        self.assertAlmostEqual(self.hexes["nominalCellAreaKm2"], 1623.8, places=1)
        ids = [tile["id"] for tile in items]
        self.assertEqual(len(ids), len(set(ids)))
        for tile in items:
            self.assertIn(tile["provinceId"], PROVINCE_BY_ID)
            self.assertNotEqual(tile["provinceId"], "100000_JD")
            self.assertTrue(math.isfinite(tile["x"]) and math.isfinite(tile["y"]))

    def test_normalized_csv_preserves_blanks_for_uncovered(self):
        with (INTERIM / "province_economy.csv").open(encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual(len(rows), 34)
        self.assertEqual(sum(bool(row["gdp_2024_revised_million_cny"]) for row in rows), 31)
        self.assertEqual(sum(bool(row["population_2020_census_people"]) for row in rows), 31)
        for row in rows:
            if row["province_id"] in {"710000", "810000", "820000"}:
                self.assertEqual(row["gdp_2024_revised_million_cny"], "")
                self.assertEqual(row["population_2020_census_people"], "")

    def test_source_checksums_match_immutable_raw_files(self):
        for source in self.sources["sources"]:
            path = Path(source["rawFile"])
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            self.assertEqual(source["retrievalProvenance"]["sha256"], digest)
            self.assertTrue(source["url"].startswith("https://"))
            self.assertEqual(source["retrievalProvenance"]["mode"], "task-supplied offline cache")


class GeoTests(unittest.TestCase):
    def test_projection_origin_and_equal_area_configuration(self):
        x, y = project(105, 35)
        self.assertAlmostEqual(x, 0, places=8)
        self.assertAlmostEqual(y, 0, places=8)
        self.assertGreater(project(120, 35)[0], 0)
        self.assertLess(project(90, 35)[0], 0)

    def test_point_in_polygon_holes(self):
        polygon = [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]], [[40, 40], [60, 40], [60, 60], [40, 60], [40, 40]]]
        self.assertTrue(point_in_geometry(20, 20, [polygon]))
        self.assertFalse(point_in_geometry(50, 50, [polygon]))
        self.assertFalse(point_in_geometry(110, 20, [polygon]))

    def test_hex_grid_has_stable_unique_inside_centres(self):
        polygon = [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]]
        first = list(hex_centres([polygon], [0, 0, 100, 100], 25))
        second = list(hex_centres([polygon], [0, 0, 100, 100], 25))
        self.assertEqual(first, second)
        self.assertEqual(len({item[0] for item in first}), len(first))
        self.assertTrue(all(point_in_geometry(x, y, [polygon]) for _, x, y in first))


class DeterminismTests(unittest.TestCase):
    def test_two_complete_builds_are_byte_identical(self):
        tests_dir = Path(__file__).parent
        with tempfile.TemporaryDirectory(prefix=".china-build-", dir=tests_dir) as temporary:
            root = Path(temporary)
            build_all(raw_dir=RAW, interim_dir=root / "interim", web_data=root / "data")
            first = {path.name: path.read_bytes() for path in (root / "data").glob("*.json")}
            first[ "province_economy.csv"] = (root / "interim" / "province_economy.csv").read_bytes()
            build_all(raw_dir=RAW, interim_dir=root / "interim", web_data=root / "data")
            second = {path.name: path.read_bytes() for path in (root / "data").glob("*.json")}
            second["province_economy.csv"] = (root / "interim" / "province_economy.csv").read_bytes()
            self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()

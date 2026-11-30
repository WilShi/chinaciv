"""Required protected, Guangdong, Guangxi, Hainan, Guizhou and Yunnan city-selection guards."""

import json
import unittest
from pathlib import Path

from pipeline.build.cities import REQUIRED_CITIES, validate_required_cities

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "data"


def load(name):
    return json.loads((DATA / f"{name}.json").read_text())


class RequiredCityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cities = load("cities")
        cls.by_id = {city["id"]: city for city in cls.cities}
        cls.infrastructure = load("infrastructure")
        cls.wonders = load("wonders")

    def test_stable_inventory_and_guard_rejects_loss_or_mismatch(self):
        self.assertEqual(REQUIRED_CITIES, {
            "ne-1159151385": {"name_en": "Nanjing", "province_id": "320000", "official_adcode": "320100"},
            "ne-1159149925": {"name_en": "Ningbo", "province_id": "330000", "official_adcode": "330200"},
            "ne-1159151331": {"name_en": "Guangzhou", "province_id": "440000", "official_adcode": "440100"},
            "ne-1159151215": {"name_en": "Shenzhen", "province_id": "440000", "official_adcode": "440300"},
            "ne-1159149797": {"name_en": "Zhanjiang", "province_id": "440000", "official_adcode": None},
            "ne-1159151323": {"name_en": "Nanning", "province_id": "450000", "official_adcode": "450100"},
            "ne-1159139657": {"name_en": "Hechi", "province_id": "450000", "official_adcode": None},
            "ne-1159146879": {"name_en": "Liuzhou", "province_id": "450000", "official_adcode": None},
            "ne-1159146977": {"name_en": "Haikou", "province_id": "460000", "official_adcode": "460100"},
            "ne-1159151325": {"name_en": "Guiyang", "province_id": "520000", "official_adcode": "520100"},
            "ne-1159151371": {"name_en": "Kunming", "province_id": "530000", "official_adcode": "530100"},
        })
        validate_required_cities(self.cities)
        for city_id, required in REQUIRED_CITIES.items():
            self.assertEqual(sum(city["id"] == city_id for city in self.cities), 1)
            city = self.by_id[city_id]
            self.assertEqual(city["name_en"], required["name_en"])
            self.assertEqual(city["province_id"], required["province_id"])
            self.assertEqual((city.get("official_city") or {}).get("adcode"), required["official_adcode"])
        with self.assertRaisesRegex(ValueError, "required city ne-1159149925"):
            validate_required_cities([city for city in self.cities if city["id"] != "ne-1159149925"])
        with self.assertRaisesRegex(ValueError, "official adcode mismatch"):
            validate_required_cities([{**city, "official_city": None} if city["id"] == "ne-1159151385" else city for city in self.cities])

    def test_nanjing_city_and_related_anchors(self):
        city = self.by_id["ne-1159151385"]
        self.assertEqual(city["name"], "南京")
        self.assertEqual(city["coordinates"], [118.778029, 32.051965])
        self.assertEqual(city["cell"], 8635)
        self.assertEqual(city["states"], ["JS"])
        self.assertEqual(city["official_city"]["gdp_million_cny"], 1850100)
        self.assertEqual(city["official_city"]["higher_education_students"], 834347)
        self.assertEqual(city["official_city"]["doctors"], 45824)
        airport = next(row for row in self.infrastructure["airports"] if row["iata"] == "NKG")
        self.assertEqual(airport["icao"], "ZSNJ")
        self.assertEqual(airport["province_id"], "320000")
        universities = [row for row in self.wonders["wonders"] if row["metrics"]["city"] == "南京市"]
        self.assertEqual(len(universities), 13)

    def test_ningbo_city_and_university_and_null_port_location(self):
        city = self.by_id["ne-1159149925"]
        self.assertEqual(city["name"], "宁波")
        self.assertEqual(city["coordinates"], [121.548092, 29.881917])
        self.assertEqual(city["cell"], 9373)
        self.assertEqual(city["states"], ["ZJ"])
        self.assertEqual(city["official_city"]["gdp_million_cny"], 1814800)
        self.assertEqual(city["official_city"]["higher_education_students"], 193807)
        self.assertEqual(city["official_city"]["doctors"], 39719)
        airport = next(row for row in self.infrastructure["airports"] if row["iata"] == "NGB")
        self.assertEqual(airport["icao"], "ZSNB")
        self.assertEqual(airport["province_id"], "330000")
        self.assertEqual([row["name"] for row in self.wonders["wonders"] if row["metrics"]["city"] == "宁波市"], ["宁波大学"])
        port = next(row for row in self.infrastructure["ports"] if row["id"] == "nbs16-25-ningbo_zhoushan")
        self.assertEqual(port["tons"], 1377090000)
        self.assertEqual(port["tons_10k"], 137709)
        for key in ("cell", "coordinates", "x", "y", "province_id", "state", "point_accuracy"):
            self.assertIsNone(port[key], key)
        self.assertNotEqual((port["x"], port["y"]), (city["x"], city["y"]))


if __name__ == "__main__":
    unittest.main()

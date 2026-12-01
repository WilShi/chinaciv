"""Every generated Phase 1 core and optional China contract."""

import hashlib
import json
import unittest
from pathlib import Path

from _support import requires_all_source_caches
from pipeline.sources.worldcover import resolve_worldcover_file

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "data"
RAW = ROOT.parent / "data" / "raw"


def load(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


class ChinaCoreTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.world = load("world")
        cls.states = load("states")
        cls.cities = load("cities")
        cls.nation = load("nation")
        cls.lenses = load("lenses")
        cls.sources = load("sources")
        cls.by_id = {s["fips"]: s for s in cls.states}

    def test_world_inventory_and_vertex_preservation(self):
        raw = json.loads((RAW / "china_provinces.geojson").read_text())["features"]
        self.assertEqual(len(raw), 35)
        self.assertEqual(len(self.world["geography"]), 35)
        self.assertEqual(len(self.world["states"]), 34)
        raw_counts = {}
        for f in raw:
            key = str(f["properties"].get("adcode"))
            polys = [f["geometry"]["coordinates"]] if f["geometry"]["type"] == "Polygon" else f["geometry"]["coordinates"]
            raw_counts[key] = sum(len(ring) for poly in polys for ring in poly)
        for feature in self.world["geography"]:
            count = sum(len(ring) for ring in feature["main"] + feature["inset"])
            self.assertEqual(count, raw_counts[feature["id"]], feature["id"])
        boundary = next(g for g in self.world["geography"] if g["id"] == "100000_JD")
        self.assertEqual(boundary["kind"], "boundary")
        self.assertTrue(boundary["inset"])
        self.assertNotIn("100000_JD", [s["fips"] for s in self.world["states"]])

    def test_china_projection_and_hex_assignment(self):
        method = self.world["methodology"]
        self.assertEqual(method["projection"]["lon0"], 105)
        self.assertEqual(method["projection"]["lat1"], 25)
        self.assertEqual(method["projection"]["lat2"], 47)
        self.assertEqual(self.world["grid"]["radius"], 25)
        owner = self.world["owner"]
        self.assertEqual(len(owner), self.world["grid"]["cols"] * self.world["grid"]["rows"])
        self.assertEqual(set(o for o in owner if o >= 0), set(range(34)))
        self.assertTrue(all(o < 34 for o in owner))
        self.assertEqual(set(self.world["county"]), {-1})
        self.assertEqual(self.world["counties"], [])

    def test_gdp_population_units_vintages_and_nulls(self):
        self.assertEqual(self.by_id["440000"]["gdp"], 14148890)
        self.assertEqual(self.by_id["320000"]["gdp"], 13669690)
        self.assertEqual(self.by_id["440000"]["population"], 126012510)
        self.assertEqual(self.by_id["370000"]["population"], 101527453)
        self.assertEqual(sum(s["gdp"] is not None for s in self.states), 31)
        self.assertEqual(sum(s["population"] is not None for s in self.states), 31)
        for fips in ("710000", "810000", "820000"):
            self.assertIsNone(self.by_id[fips]["gdp"])
            self.assertIsNone(self.by_id[fips]["population"])
        for state in self.states:
            self.assertEqual(state["gdp_unit"], "million CNY")
            if state["gdp"] is not None:
                self.assertEqual(state["gdp_year"], 2024)
                self.assertNotEqual(state["gdp"], 0)
            if state["population"] is not None:
                self.assertEqual(state["population_year"], 2020)
                self.assertNotEqual(state["population"], 0)
            self.assertIsNone(state["growth"])

    def test_city_contract_and_natural_earth_provenance(self):
        self.assertEqual(len(self.cities), 80)
        self.assertEqual(len({c["id"] for c in self.cities}), 80)
        self.assertEqual([c["population"] for c in self.cities], sorted((c["population"] for c in self.cities), reverse=True))
        for city in self.cities:
            self.assertEqual(city["source_properties"]["adm0name"], "China")
            expected_sources = ["natural_earth_cities"] + (["nbs_yearbook_2025"] if city.get("official_city") else [])
            self.assertEqual(city["source_ids"], expected_sources)
            official = city.get("official_city")
            if official:
                self.assertEqual(len(official["adcode"]), 6)
                self.assertTrue(official["adcode"].isdigit())
                self.assertEqual(official["year"], 2024)
                self.assertEqual(official["source_table"], "C25-02")
                self.assertIn("不与 Natural Earth", official["note"])
            self.assertTrue(city["name"] and city["name_en"])
            self.assertIsNone(city["gdp"])
            self.assertIsNone(city["pop_series"])
            self.assertTrue(all(v is None for v in city["yields"].values()))
            self.assertEqual(city["footprint"], [city["cell"]])
            self.assertGreaterEqual(self.world["owner"][city["cell"]], 0)
            lon, lat = city["coordinates"]
            self.assertTrue(-180 <= lon <= 180 and -90 <= lat <= 90)
        self.assertEqual(sum(c.get("official_city") is not None for c in self.cities), 33)
        self.assertEqual(sum(c["capital"] for c in self.cities), 1)
        self.assertEqual(next(c for c in self.cities if c["capital"])["name_en"], "Beijing")

    def test_nation_totals_do_not_hide_coverage(self):
        n = self.nation["nation"]
        self.assertEqual(n["gdp"], sum(s["gdp"] for s in self.states if s["gdp"] is not None))
        self.assertEqual(n["population"], sum(s["population"] for s in self.states if s["population"] is not None))
        self.assertEqual(self.nation["coverage"]["mainland_provinces"], 31)
        self.assertIn("标准地图", self.nation["map_notice"])
        gold = next(y for y in self.nation["yields"] if y["key"] == "gold")
        self.assertEqual(gold["unit"], "million_cny")
        self.assertEqual(len(self.nation["yields"]), 5)

    def test_all_lens_arrays_match_owner_and_sources(self):
        self.assertEqual({l["id"] for l in self.lenses["lenses"]}, {"gdp", "population", "city_population", "elevation", "water_depth", "relief", "earthquakes", "nbs_gdp_2024", "year_end_population_2024", "disposable_income_2024", "employment_tertiary_share_2024", "age_60_plus_share_2020", "college_plus_share_2020", "migration_outside_share_2020", "rd_expenditure_2024", "students_2024", "health_technicians_2024", "public_libraries_2024", "freight_2024", "landcover_tree_share"})
        n = len(self.world["owner"])
        source_ids = {s["id"] for s in self.sources}
        for lens in self.lenses["lenses"]:
            self.assertEqual(len(lens["values"]), n)
            self.assertIn(lens["source"], source_ids)
            self.assertLess(lens["domain"][0], lens["domain"][1])
            for value, owner in zip(lens["values"], self.world["owner"]):
                if owner < 0 and lens["id"] not in {"water_depth", "earthquakes", "landcover_tree_share"}:
                    self.assertIsNone(value)
                else:
                    state = self.states[owner]
                    expected = state["gdp"] if lens["id"] == "gdp" else state["population"] if lens["id"] == "population" else None
                    if expected is not None:
                        self.assertEqual(value, expected)
            if lens["id"] == "elevation":
                for i, value in enumerate(lens["values"]):
                    self.assertEqual(value, self.world["elev"][i] if self.world["owner"][i] >= 0 else None)
            if lens["id"] == "water_depth":
                for i, value in enumerate(lens["values"]):
                    self.assertEqual(value, self.world["elev"][i] if self.world["owner"][i] < 0 else None)
            self.assertIn("null", lens["note"])

    @requires_all_source_caches
    def test_sources_have_real_cache_checksums(self):
        self.assertEqual(len(self.sources), 22)
        self.assertEqual({s["id"] for s in self.sources}, {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population", "etopo_china", "natural_earth_hydro", "wri_power", "usgs_mrds", "natural_earth_transport", "ourairports", "caac_2024", "usgs_earthquakes", "nbs_yearbook_2025", "nbs_census_2020", "datav_cities", "moe_2026", "double_first_class_2022", "mof_defence_2025", "mva_veterans_2024", "mca_2023_codes", "datav_admin_geometry", "worldcover_2021"})
        for source in self.sources:
            self.assertTrue(source["homepage"].startswith("https://"))
            self.assertGreaterEqual(len(source["files"]), 1)
            for f in source["files"]:
                if source["id"] == "worldcover_2021":
                    # Phase 5S/5U/5V extension TIFFs live in the verified external tier, not the primary directory.
                    path = resolve_worldcover_file(f["file"]).path
                elif source["id"] not in {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"}:
                    path = ROOT / "data" / "cache" / source["id"] / f["file"]
                else:
                    path = RAW / f["file"]
                body = path.read_bytes()
                self.assertEqual(f["sha256"], hashlib.sha256(body).hexdigest())
                self.assertEqual(f["bytes"], len(body))
                if source["id"] not in {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"}:
                    if source["id"] == "datav_cities" or f.get("reused_from_cache") == "datav_cities":
                        self.assertIsNone(f["retrieved"])
                        if f.get("reused_from_cache"):
                            self.assertIn("逐字节复用 datav_cities", f["retrieval_provenance"])
                    else:
                        self.assertIsNotNone(f["retrieved"])
                    if f["final_url"].startswith("http://"):
                        self.assertIn(source["id"], {"moe_2026", "double_first_class_2022"})
                        self.assertTrue(f["final_url"].startswith("http://www.moe.gov.cn/"))
                    else:
                        self.assertTrue(f["final_url"].startswith("https://"))
                else:
                    self.assertIsNone(f["retrieved"])

    def test_optional_layers_are_explicitly_empty_not_zero(self):
        for name, key in {"counties": "rows", "trade": "routes"}.items():
            doc = load(name)
            self.assertEqual(doc["status"], "empty_phase_1")
            self.assertEqual(doc[key], [])
            self.assertIn("不表示", doc["note"])
        for name, key in {"resources": "items", "disasters": "events"}.items():
            self.assertEqual(load(name)["status"], "partial_phase_3")
            self.assertTrue(load(name)[key])
        citizens = load("citizens")
        districts = load("districts")
        self.assertEqual(citizens["status"], "partial_phase_4a")
        self.assertEqual(districts["status"], "partial_phase_4a")
        self.assertEqual(citizens["cities"], {})
        self.assertEqual(len(citizens["provinces"]), 31)
        self.assertEqual(len(districts["cities"]), 33)
        self.assertTrue(all(row["districts"] == [] for row in districts["cities"].values()))
        self.assertEqual(load("counties")["rows"], [])
        wonders = load("wonders")
        self.assertEqual(wonders["status"], "partial_phase_4b")
        self.assertEqual(len(wonders["wonders"]), 143)
        self.assertEqual(len(wonders["unmapped_institutions"]), 4)
        self.assertTrue(all(w["rank"] is None for w in wonders["wonders"]))
        self.assertTrue(all("非校园" in w["metrics"]["point_accuracy"] for w in wonders["wonders"]))
        military = load("military")
        self.assertEqual(military["status"], "partial_phase_4b")
        self.assertEqual(military["national"]["defence_expenditure"]["final"], 18106.23)
        self.assertEqual(military["national"]["active_duty_census_2020"]["total"], 2000000)
        self.assertEqual(military["installations"], [])
        self.assertEqual(military["ranges"], [])
        infrastructure = load("infrastructure")
        self.assertEqual(infrastructure["status"], "partial_phase_4b")
        self.assertEqual(len(infrastructure["ports"]), 23)
        self.assertEqual(infrastructure["ports_status"], "throughput_only_locations_unavailable")
        self.assertTrue(all(port["cell"] is None for port in infrastructure["ports"]))
        admin = load("admin_areas")
        self.assertEqual(admin["status"], "partial_phase_5e")
        self.assertEqual(admin["coverage"]["features"], 3152)
        self.assertEqual(admin["coverage"]["prefecture"]["included"], 333)
        self.assertEqual(admin["coverage"]["county"]["included"], 2819)
        self.assertTrue(all(area["population"] is None for area in admin["areas"]))

    def test_no_us_production_metrics_or_labels_in_china_data(self):
        text = "\n".join(p.read_text(encoding="utf-8") for p in DATA.glob("*.json"))
        for forbidden in ("United States", "ACS 2025", "BEA CAGDP", "New York-Newark", "Washington-Arlington"):
            self.assertNotIn(forbidden, text)
        self.assertIn("广东省", text)


if __name__ == "__main__":
    unittest.main()

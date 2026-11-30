"""Phase 4A official NBS/census data, provenance and scope regression tests."""

import json
import math
import unittest
from functools import cached_property
from pathlib import Path

from pipeline.sources.official_review import read_tables
from _support import requires_interim, requires_source_cache

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "data"
YEARBOOK_TABLES = ["C03-09", "C02-05", "C04-03", "C06-18", "C25-02", "C20-07", "C21-14", "C22-03", "C23-25", "C16-13"]
CENSUS_TABLES = ["A0105", "A0106", "A0701"]
OFFICIAL_LENSES = {
    "nbs_gdp_2024": ("nbs_yearbook_2024",),
    "year_end_population_2024": ("year_end_population_2024",),
    "disposable_income_2024": ("disposable_income_2024",),
    "employment_tertiary_share_2024": ("employment_2024", "shares", "employment_tertiary"),
    "age_60_plus_share_2020": ("census_2020", "age", "shares", "age_60_plus"),
    "college_plus_share_2020": ("census_2020", "education", "college_plus_share"),
    "migration_outside_share_2020": ("census_2020", "migration", "shares", "outside_province"),
    "rd_expenditure_2024": ("rd_2024", "expenditure_million_cny"),
    "students_2024": ("students_2024",),
    "health_technicians_2024": ("health_2024", "technicians_per_1000"),
    "public_libraries_2024": ("culture_2024", "public_libraries"),
    "freight_2024": ("freight_2024", "volume_10k_tonnes"),
}


def load(name):
    return json.loads((DATA / f"{name}.json").read_text())


def at(row, path):
    value = row
    for key in path:
        if value is None:
            return None
        value = value.get(key)
    return value


class Phase4ADataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.world = load("world")
        cls.states = load("states")
        cls.cities = load("cities")
        cls.nation = load("nation")
        cls.citizens = load("citizens")
        cls.districts = load("districts")
        cls.lenses = {lens["id"]: lens for lens in load("lenses")["lenses"]}
        cls.by_id = {state["fips"]: state for state in cls.states}

    @cached_property
    def yearbook(self):
        return read_tables("nbs_yearbook_2025", YEARBOOK_TABLES)

    @cached_property
    def census(self):
        return read_tables("nbs_census_2020", CENSUS_TABLES)

    @requires_source_cache("nbs_yearbook_2025", "nbs_census_2020")
    def test_every_production_extract_is_double_verified(self):
        for source, tables in (("nbs_yearbook_2025", self.yearbook), ("nbs_census_2020", self.census)):
            for table_id, table in tables.items():
                self.assertGreater(table["accepted_rows"], 0)
                self.assertEqual(len(table["records"]), table["accepted_rows"])
                for row in table["records"]:
                    self.assertEqual(row["double_ocr_match"], "true")
                    self.assertEqual(float(row["value"]), float(row["ocr_initial"]))
                    self.assertEqual(float(row["value"]), float(row["ocr_second"]))
        # The previously misidentified A0103 table is household-registration migration, not age.
        text = (ROOT / "data/reviewed/ocr/nbs_census_2020/A0103.jpg.original.txt").read_text()
        self.assertIn("户口登记地在外乡镇街道", text)
        self.assertNotIn("各地区分年龄、性别的人口", text)

    @requires_source_cache("nbs_yearbook_2025")
    def test_official_gdp_population_income_and_units_recompute(self):
        gdp = self.yearbook["C03-09"]["values"]
        population = self.yearbook["C02-05"]["values"]
        income = self.yearbook["C06-18"]["values"]
        for state in self.states:
            if not state["mainland"]:
                self.assertIsNone(state["nbs_yearbook_2024"])
                continue
            fips = state["fips"]
            self.assertEqual(state["nbs_yearbook_2024"], round(gdp[fips]["values"]["nbs_gdp_100m_cny"] * 100))
            self.assertEqual(state["year_end_population_2024"], population[fips]["values"]["year_end_population_10k"] * 10000)
            self.assertEqual(state["disposable_income_2024"], income[fips]["values"]["disposable_income_cny_per_person"])
        self.assertEqual(self.by_id["110000"]["nbs_yearbook_2024"], 4984310)
        self.assertEqual(self.by_id["440000"]["nbs_yearbook_2024"], 14163380)
        self.assertEqual(self.by_id["440000"]["gdp"], 14148890)
        self.assertNotEqual(self.by_id["440000"]["nbs_yearbook_2024"], self.by_id["440000"]["gdp"])
        expected = sum(s["nbs_yearbook_2024"] for s in self.states if s["nbs_yearbook_2024"] is not None)
        self.assertEqual(self.nation["official"]["nbs_yearbook_2024_sum_31_provinces"], expected)

    @requires_source_cache("nbs_yearbook_2025")
    def test_employment_counts_shares_and_yields_recompute(self):
        table = self.yearbook["C04-03"]["values"]
        for state in self.states:
            if not state["mainland"]:
                continue
            model = state["employment_2024"]
            raw = table.get(state["fips"])
            if not raw:
                self.assertIsNone(model)
                continue
            values = raw["values"]
            self.assertIsNotNone(model)
            for key, raw_key in (("employment_total", "employment_total_10k"), ("employment_primary", "employment_primary_10k"), ("employment_secondary", "employment_secondary_10k"), ("employment_tertiary", "employment_tertiary_10k")):
                expected = values.get(raw_key)
                self.assertEqual(model["counts"][key], expected * 10000 if expected is not None else None)
            self.assertEqual(state["yields"]["food"], model["counts"]["employment_primary"])
            self.assertEqual(state["yields"]["production"], model["counts"]["employment_secondary"])
            if all(value is not None for value in model["counts"].values()):
                self.assertAlmostEqual(sum(model["shares"].values()), 1.0)
            else:
                self.assertIsNone(model["shares"])
        self.assertIsNone(self.by_id["540000"]["employment_2024"]["shares"])

    def test_census_group_arithmetic_and_reviewed_nulls(self):
        coverage = {"age": 0, "education": 0, "migration": 0}
        for state in self.states:
            if not state["mainland"]:
                continue
            census = state["census_2020"]
            for kind in coverage:
                model = census[kind]
                if model is None:
                    continue
                coverage[kind] += 1
                self.assertEqual(sum(model["counts"].values()), model["total"])
                self.assertAlmostEqual(sum(model["shares"].values()), 1.0)
            if census["age"]:
                age = census["age"]
                self.assertLessEqual(age["age_65_plus"], age["counts"]["age_60_plus"])
                self.assertEqual(age["age_65_plus_share"], age["age_65_plus"] / age["total"])
            if census["education"]:
                education = census["education"]
                college = sum(education["counts"][key] for key in ("education_college", "education_bachelor", "education_master", "education_doctorate"))
                self.assertEqual(education["college_plus"], college)
                self.assertEqual(education["college_plus_share"], college / education["total"])
            self.assertIsNone(census["industry_long_form"])
            self.assertIsNone(census["occupation_long_form"])
        self.assertEqual(coverage, {"age": 24, "education": 30, "migration": 31})
        self.assertIsNone(self.by_id["540000"]["census_2020"]["age"])
        self.assertIsNone(self.by_id["540000"]["census_2020"]["education"])
        self.assertIsNone(self.by_id["630000"]["students_2024"])
        self.assertIsNone(self.by_id["500000"]["health_2024"])

    def test_citizens_are_province_context_not_city_or_county_observations(self):
        expected = {state["fips"] for state in self.states if state["mainland"]}
        self.assertEqual(set(self.citizens["provinces"]), expected)
        self.assertEqual(self.citizens["cities"], {})
        self.assertEqual(self.citizens["counties"], {})
        self.assertEqual(set(self.citizens["rejected_tables"]), {"A0103", "B0404", "B0406"})
        for fips, row in self.citizens["provinces"].items():
            self.assertEqual(row["geography"], "province")
            for kind in ("age", "education", "migration"):
                self.assertEqual(row[kind], self.by_id[fips]["census_2020"][kind])
        for kind in ("age", "education", "migration"):
            self.assertEqual(self.citizens["national"][kind], self.nation["official"]["census_2020"][kind])

    def test_reviewed_city_joins_and_districts_never_invent_employment(self):
        official = [city for city in self.cities if city.get("official_city")]
        self.assertEqual(len(official), 33)
        self.assertEqual(len({city["official_city"]["adcode"] for city in official}), 33)
        self.assertEqual(set(self.districts["cities"]), {city["id"] for city in official})
        for city in official:
            source = city["official_city"]
            self.assertEqual(source["source_table"], "C25-02")
            self.assertEqual(source["scope"], "administrative_city_including_municipal_counties")
            self.assertIn("不与 Natural Earth", source["note"])
            self.assertIsNone(city["gdp"])
            self.assertTrue(all(value is None for value in city["yields"].values()))
            row = self.districts["cities"][city["id"]]
            self.assertEqual(row["adcode"], source["adcode"])
            self.assertEqual(row["districts"], [])
            self.assertIsNone(row["badge"])
            self.assertIsNone(row["emp"])
            self.assertEqual(row["indicators"], {key: source[key] for key in ("gdp_million_cny", "higher_education_students", "doctors")})
        unmapped = self.districts["unmapped_official_rows"]
        self.assertEqual({row["adcode"] for row in unmapped}, {"540100", "630100", "640100"})
        self.assertEqual(len(official) + len(unmapped), self.nation["coverage"]["official_city_source_rows"])
        self.assertEqual(self.districts["catalog"], [])
        self.assertEqual(self.districts["industries"], {})

    def test_official_lenses_recompute_from_states_and_keep_water_null(self):
        # Phase 5B adds one separately sourced tree-cover lens. Preserve every
        # Phase 4A official lens and its exact cell semantics; do not weaken this
        # inventory to a mere lower bound when the module count changes.
        self.assertEqual(len(self.lenses), 20)
        self.assertIn("landcover_tree_share", self.lenses)
        self.assertEqual(self.lenses["landcover_tree_share"]["scope"], "coverage")
        self.assertEqual(self.lenses["landcover_tree_share"]["values"], self.world["pct"]["forest"])
        expected_lens_ids = set(OFFICIAL_LENSES) | {
            "gdp", "population", "city_population", "elevation", "water_depth", "relief", "earthquakes",
            "landcover_tree_share",
        }
        self.assertEqual(expected_lens_ids, set(self.lenses))
        for lens_id, path in OFFICIAL_LENSES.items():
            lens = self.lenses[lens_id]
            self.assertEqual(lens["scope"], "land")
            expected_source = "nbs_census_2020" if lens_id.endswith("_2020") else "nbs_yearbook_2025"
            self.assertEqual(lens["source"], expected_source)
            self.assertEqual(len(lens["values"]), len(self.world["owner"]))
            for cell, owner in enumerate(self.world["owner"]):
                expected = at(self.states[owner], path) if owner >= 0 else None
                self.assertEqual(lens["values"][cell], expected, f"{lens_id} cell {cell}")
            self.assertIn("null", lens["note"])


if __name__ == "__main__":
    unittest.main()

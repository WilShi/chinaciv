"""National-only public defence expenditure, veteran context and 2020 census aggregates."""

import hashlib
import json
import unittest
from pathlib import Path

from _support import requires_cache, requires_interim, requires_source_cache

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"


def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class DefenceSourceTest(unittest.TestCase):
    @requires_source_cache("mof_defence_2025", "mva_veterans_2024", "nbs_census_2020")
    @requires_interim("mof_defence_2025")
    def test_frozen_official_hashes_and_mof_row(self):
        expected = {
            "mof_defence_2025/2025_national_general_public_budget_expenditure.html": "90c39a19a14d533b27c1104531f246749cac67853f4a22eef147e789965dacec",
            "mva_veterans_2024/2024_national_veterans_article.html": "1de56668816e4b92b4339524648219d9d9c6ade80e8da88e5ddd76757d7293f4",
            "nbs_census_2020/fu0101.jpg": "f168efbe904515c9308d33a66a450785b954058ee1b4d6474ee8d5c6fcf6a03d",
            "nbs_census_2020/fu0103.jpg": "075a55274aafee2cb496be05f5b3ec7d770ba6aa7e22cd721522bd2c796a9e5c",
        }
        for relative, sha in expected.items():
            path = CACHE / relative
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), sha)
            manifest = json.loads((path.parent / "manifest.json").read_text())
            self.assertEqual(manifest[path.name]["sha256"], sha)
        record = interim("mof_defence_2025")["record"]
        self.assertEqual(record["scope"], "national_general_public_budget")
        self.assertEqual(record["year"], 2025)
        self.assertEqual(record["status"], "final_accounts")
        self.assertEqual(record["unit"], "100 million CNY")
        self.assertEqual(record["budget"], 18121.19)
        self.assertEqual(record["final"], 18106.23)
        self.assertEqual(record["final_million_cny"], 1810623)
        self.assertEqual(record["budget_execution_pct"], 99.9)
        self.assertEqual(record["previous_final_pct"], 107.1)

    @requires_interim("mva_veterans_2024")
    def test_mva_is_approximate_national_stock_not_register(self):
        record = interim("mva_veterans_2024")["record"]
        self.assertEqual(record["scope"], "national")
        self.assertEqual(record["people"], 39000000)
        self.assertIs(record["approximate"], True)
        self.assertIsNone(record["methodology"])
        self.assertIsNone(record["registry_coverage"])
        self.assertIn("不分配", record["note"])

    @requires_interim("nbs_census_2020")
    def test_every_census_cell_is_double_verified_and_reconciles(self):
        tables = interim("nbs_census_2020")["tables"]
        age = tables["fu0101"]
        education = tables["fu0103"]
        self.assertEqual(len(age["records"]), 135)
        self.assertEqual(len(education["records"]), 8)
        for table in (age, education):
            for row in table["records"]:
                self.assertEqual(row["double_ocr_match"], "true")
                self.assertEqual(float(row["value"]), float(row["ocr_initial"]))
                self.assertEqual(float(row["value"]), float(row["ocr_second"]))
                self.assertEqual(row["year"], 2020)
                self.assertEqual(row["unit"], "people")
        totals = age["values"]["total"]["values"]
        self.assertEqual(totals, {"active_duty_total": 2000000, "active_duty_male": 1923562, "active_duty_female": 76438})
        for key in totals:
            self.assertEqual(sum(row["values"][key] for row_id, row in age["values"].items() if row_id != "total"), totals[key])
        for row_id, row in age["values"].items():
            if row_id != "total":
                self.assertEqual(row["values"]["active_duty_male"] + row["values"]["active_duty_female"], row["values"]["active_duty_total"])
        self.assertEqual(education["values"]["total"]["values"]["active_duty_education_count"], 2000000)
        self.assertEqual(sum(row["values"]["active_duty_education_count"] for row_id, row in education["values"].items() if row_id != "total"), 2000000)


class DefenceOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("military")

    @requires_interim("mof_defence_2025", "mva_veterans_2024", "nbs_census_2020")
    def test_national_output_rederives_and_preserves_vintages(self):
        self.assertEqual(self.doc["status"], "partial_phase_4b")
        self.assertEqual(self.doc["sources"], ["mof_defence_2025", "mva_veterans_2024", "nbs_census_2020"])
        national = self.doc["national"]
        self.assertEqual(national["defence_expenditure"], interim("mof_defence_2025")["record"])
        self.assertEqual(national["veterans"], interim("mva_veterans_2024")["record"])
        census = national["active_duty_census_2020"]
        self.assertEqual(census["scope"], "national")
        self.assertEqual(census["standard_time"], "2020-11-01 00:00")
        self.assertEqual(census["total"], 2000000)
        self.assertEqual(census["male"], 1923562)
        self.assertEqual(census["female"], 76438)
        self.assertEqual(len(census["age_rows"]), 45)
        self.assertEqual(len(census["education_rows"]), 8)
        self.assertEqual([row["id"] for row in census["age_rows"][:4]], ["total", "under_18", "age_18", "age_19"])
        self.assertEqual(census["age_rows"][-1], {"id": "age_60_plus", "name": "60岁及以上", "total": 548, "male": 491, "female": 57})
        self.assertEqual(census["education_rows"][-1], {"id": "doctorate", "name": "博士研究生", "count": 24987})

    def test_no_bases_ranges_regional_personnel_or_inferred_fields(self):
        for key in ("components", "installations", "ranges"):
            self.assertEqual(self.doc[key], [])
        for key in ("states", "cities"):
            self.assertEqual(self.doc[key], {})
        self.assertTrue(all(value is None for value in self.doc["unavailable"].values()))
        self.assertIn("不是零", self.doc["note"])
        self.assertIn("不推断", self.doc["note"])
        serialized = json.dumps(self.doc, ensure_ascii=False)
        for forbidden in ("longitude", "latitude", "coordinates", "duty_station", "base_count"):
            self.assertNotIn(forbidden, serialized)


if __name__ == "__main__":
    unittest.main()

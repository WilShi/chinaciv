"""NBS 16-25 named coastal-port throughput with explicit null locations."""

import json
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.infrastructure import PORT_ORDER
from _support import requires_interim

ROOT = Path(__file__).resolve().parents[1]


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class CoastalPortTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("infrastructure")

    @property
    def table(self):
        return interim("nbs_yearbook_2025")["tables"]["C16-25"]

    @requires_interim("nbs_yearbook_2025")
    def test_all_24_reviewed_cells_are_double_verified_2024_values(self):
        self.assertEqual(self.table["source_sha256"], "c4d8e1b11221e467141caf6d4092bcdb4a8c07d57e140be9bcc6e1bb97c92e68")
        self.assertEqual(len(self.table["records"]), 24)
        for row in self.table["records"]:
            self.assertEqual(row["double_ocr_match"], "true")
            self.assertEqual(float(row["value"]), float(row["ocr_initial"]))
            self.assertEqual(float(row["value"]), float(row["ocr_second"]))
            self.assertEqual(row["year"], 2024)
            self.assertEqual(row["field"], "coastal_cargo_throughput_10k_tonnes")
            self.assertEqual(row["unit"], "10,000 metric tonnes")
        self.assertEqual(self.table["values"]["total"]["values"]["coastal_cargo_throughput_10k_tonnes"], 1121779)
        self.assertEqual(self.table["values"]["shanghai"]["values"]["coastal_cargo_throughput_10k_tonnes"], 78959)
        self.assertEqual(self.table["values"]["ningbo_zhoushan"]["values"]["coastal_cargo_throughput_10k_tonnes"], 137709)
        self.assertEqual(self.table["values"]["shenzhen"]["values"]["coastal_cargo_throughput_10k_tonnes"], 31790)

    @requires_interim("nbs_yearbook_2025")
    def test_output_rederives_all_names_units_and_national_control(self):
        self.assertEqual(self.doc["status"], "partial_phase_4b")
        self.assertEqual(self.doc["ports_status"], "throughput_only_locations_unavailable")
        self.assertIn("nbs_yearbook_2025", self.doc["sources"])
        self.assertEqual([port["id"] for port in self.doc["ports"]], [f"nbs16-25-{port_id}" for port_id in PORT_ORDER])
        for order, port in enumerate(self.doc["ports"], 1):
            port_id = port["id"].removeprefix("nbs16-25-")
            source = self.table["values"][port_id]
            expected = source["values"]["coastal_cargo_throughput_10k_tonnes"]
            self.assertEqual(port["name"], source["name"])
            self.assertEqual(port["year"], 2024)
            self.assertEqual(port["type"], "coastal")
            self.assertEqual(port["source"], "nbs_yearbook_2025")
            self.assertEqual(port["source_ids"], ["nbs_yearbook_2025"])
            self.assertEqual(port["source_table"], "C16-25")
            self.assertEqual(port["tons_10k"], expected)
            self.assertEqual(port["tons"], expected * 10000)
            self.assertEqual(port["list_order"], order)
        stats = self.doc["port_statistics"]
        self.assertEqual(stats["total_10k_tonnes"], 1121779)
        self.assertEqual(stats["total_tonnes"], 11217790000)
        self.assertEqual(stats["named_ports"], 23)
        self.assertEqual(stats["unit"], "10,000 metric tonnes")
        self.assertIn("不是23个列出港口求和", stats["note"])

    def test_every_location_rank_and_unsupported_breakdown_is_explicitly_null(self):
        self.assertEqual(self.doc["port_statistics"]["reviewed_locations"], 0)
        for port in self.doc["ports"]:
            self.assertIsNone(port["rank"])
            self.assertEqual(port["location_status"], "unavailable_not_reviewed")
            for key in ("foreign", "domestic", "imports", "exports", "state", "province_id", "coordinates", "x", "y", "cell", "point_accuracy"):
                self.assertIsNone(port[key], (port["id"], key))
        shanghai = next(port for port in self.doc["ports"] if port["id"] == "nbs16-25-shanghai")
        self.assertEqual(shanghai["tons"], 789590000)
        self.assertEqual(shanghai["tons_10k"], 78959)


if __name__ == "__main__":
    unittest.main()

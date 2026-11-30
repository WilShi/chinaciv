"""Phase 3 source semantics, joins, transport, resources and physical events."""

import hashlib
import json
import math
import unittest
from collections import Counter
from functools import cache
from pathlib import Path

from pipeline.build.infrastructure import CAAC_IATA, join_caac
from pipeline.build.resources import WRI_DISPLAY_MIN_MW
from pipeline.core.hexgrid import HexGrid
from pipeline.sources.caac import workbook_rows
from pipeline.sources.earthquakes import URL as EARTHQUAKE_URL
from _support import requires_cache, requires_interim, requires_source_cache

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class SourceSnapshotTest(unittest.TestCase):
    @requires_source_cache("wri_power", "usgs_mrds", "natural_earth_transport", "ourairports", "caac_2024", "usgs_earthquakes")
    def test_phase3_original_bytes_and_final_provenance(self):
        expected = {
            "wri_power/globalpowerplantdatabasev130.zip": (4178889, "59f3e57312a85eec3c281608e5f3c8f993d8fdad5dde179430dca42f2ac6ce99"),
            "usgs_mrds/mrds-csv.zip": (25791223, "31be4baaa86b082787bc74989146183db21badf7157db39b3f0a6fe0b38a5477"),
            "natural_earth_transport/ne_10m_roads.geojson": (50474096, "66a0c7b438e92fd124822cc5921cfa11042f48c294ade5e0f03f2c6640fd0248"),
            "natural_earth_transport/ne_10m_railroads.geojson": (39598080, "a0962d7866060ae3e24df255f6d662389ac9ba7e0df40cf329c2281190b861e6"),
            "ourairports/airports.csv": (12764821, "87a8ff07a823702153d4e5d4caa72148633812fb8c9a9cd81fca610ff3c112bf"),
            "caac_2024/caac_2024_airport_throughput.xlsx": (42770, "aaea12704f7983d1e7aa378acadefd6036176a27ed0929caf3e6cca8f14357d1"),
            "usgs_earthquakes/usgs_earthquakes_2020_2024_m4_5_china_window.csv": (483817, "2a0c1338769cfb03ad809d9b1d3eb16813d3256727499a0f5dad5bc4c7e9e109"),
        }
        for relative, (size, sha) in expected.items():
            path = CACHE / relative
            self.assertEqual(path.stat().st_size, size)
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), sha)
            entry = json.loads((path.parent / "manifest.json").read_text())[path.name]
            self.assertEqual(entry["bytes"], size)
            self.assertEqual(entry["sha256"], sha)
            self.assertTrue(entry["final_url"].startswith("https://"))
            self.assertTrue(entry["content_type"])
            self.assertIsNotNone(entry["retrieved"])

    @requires_interim("wri_power", "usgs_mrds", "ourairports", "caac_2024", "usgs_earthquakes")
    def test_source_inventory_counts_and_units(self):
        self.assertEqual(len(interim("wri_power")["plants"]), 4235)
        self.assertEqual(len(interim("usgs_mrds")["deposits"]), 1053)
        self.assertEqual(len(interim("ourairports")["airports"]), 789)
        self.assertEqual(len(interim("caac_2024")["airports"]), 263)
        self.assertEqual(len(interim("usgs_earthquakes")["events"]), 2641)
        self.assertEqual(interim("ourairports")["units"]["elevation_ft"], "feet")
        self.assertEqual(interim("usgs_earthquakes")["units"]["depth_km"], "kilometres")
        self.assertEqual(EARTHQUAKE_URL, interim("usgs_earthquakes")["source_final_url"])


class ResourceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("resources")

    @property
    def wri(self):
        return interim("wri_power")

    @property
    def mrds(self):
        return interim("usgs_mrds")

    @requires_interim("wri_power")
    def test_wri_dedup_and_capacity_generation_units(self):
        ids = [p["id"] for p in self.wri["plants"]]
        self.assertEqual(len(ids), len(set(ids)))
        for plant in self.wri["plants"]:
            if plant["capacity_mw"] is not None:
                self.assertGreaterEqual(plant["capacity_mw"], 0)
            self.assertEqual(set(plant["generation_gwh"]), {str(y) for y in range(2013, 2020)})
            self.assertEqual(set(plant["estimated_generation_gwh"]), {str(y) for y in range(2013, 2018)})
        self.assertEqual(self.wri["units"]["generation_gwh"], "GWh")
        self.assertIn("modelled", self.wri["units"]["estimated_generation_gwh"])

    @requires_interim("wri_power")
    def test_wri_selection_and_source_facility_recompute(self):
        expected = [p for p in self.wri["plants"] if p["capacity_mw"] is not None and p["capacity_mw"] >= WRI_DISPLAY_MIN_MW]
        actual = [i for i in self.doc["items"] if i["source"] == "wri_power"]
        self.assertEqual(len(actual), len(expected))
        self.assertEqual(len({i["source_facility_id"] for i in actual}), len(actual))
        for item in actual:
            self.assertEqual(item["value"], item["capacity_mw"])
            self.assertGreaterEqual(item["value"], 500)
        first = expected[0]
        output = next(i for i in actual if i["source_facility_id"] == first["id"])
        self.assertEqual(output["capacity_mw"], first["capacity_mw"])
        self.assertEqual(output["generation_gwh"], first["generation_gwh"])
        self.assertEqual(output["estimated_generation_gwh"], first["estimated_generation_gwh"])

    def test_summary_is_selected_records_not_china_capacity(self):
        self.assertIn("不是中国或省级总装机", self.doc["summary"]["note"])
        for type_id, summary in self.doc["summary"]["national"].items():
            items = [i for i in self.doc["items"] if i["type"] == type_id]
            values = [i["value"] for i in items if i["value"] is not None]
            self.assertEqual(summary["count"], len(items))
            self.assertEqual(summary["value"], sum(values) if values else None)
        self.assertEqual(self.doc["summary"]["national"]["coal_plant"]["value"], 894670)

    @requires_interim("usgs_mrds")
    def test_mrds_is_deposit_not_mine_production(self):
        deposits = [i for i in self.doc["items"] if i["source"] == "usgs_mrds"]
        self.assertEqual(len(deposits), len(self.mrds["deposits"]))
        self.assertEqual(len({i["source_deposit_id"] for i in deposits}), len(deposits))
        self.assertTrue(all(i["value"] is None for i in deposits))
        self.assertTrue(all(i["production_size_category"] == next(d for d in self.mrds["deposits"] if d["id"] == i["source_deposit_id"])["production_size_category"] for i in deposits[:20]))
        self.assertIsNone(self.doc["summary"]["national"]["mineral_deposit"]["value"])

    def test_state_energy_reconciles_with_mapped_wri_only(self):
        states = web("states")
        for state in states:
            energy = state["energy"]
            self.assertEqual(energy["unit"], "MW")
            self.assertIn("不是省级总装机", energy["note"])
            self.assertAlmostEqual(energy["total"], sum(energy["by_type"].values()))
            for key in energy["sites"]:
                rows = [i for i in self.doc["items"] if i["state"] == state["abbr"] and i["type"] == key]
                self.assertEqual(energy["sites"][key], len(rows))
                self.assertEqual(energy["by_type"][key], sum(i["value"] for i in rows))


class AirportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("infrastructure")

    @property
    def our(self):
        return interim("ourairports")

    @property
    def caac(self):
        return interim("caac_2024")

    @requires_interim("ourairports", "caac_2024")
    @requires_cache("caac_2024/caac_2024_airport_throughput.xlsx")
    def test_caac_workbook_title_columns_and_exact_anchors(self):
        self.assertEqual(self.caac["title"], "2024年全国民用运输机场吞吐量排名")
        self.assertEqual(self.caac["period"], ["2024-01-01", "2024-12-31"])
        self.assertEqual(self.caac["units"]["cargo_tonnes"], "metric tonnes of cargo and mail")
        self.assertIn("not enplanements", self.caac["units"]["passengers"])
        first = self.caac["airports"][0]
        self.assertEqual(first["name"], "上海/浦东")
        self.assertEqual(first["passengers"], 76787039)
        self.assertEqual(first["cargo_tonnes"], 3778331.004)
        self.assertEqual(first["movements"], 528074)
        self.assertAlmostEqual((first["passengers"] / first["passengers_previous"] - 1) * 100, first["passengers_change_pct"], places=1)
        rows = workbook_rows(CACHE / "caac_2024" / "caac_2024_airport_throughput.xlsx")
        self.assertEqual(rows[5][2], first["passengers"])

    @requires_interim("caac_2024")
    def test_caac_blank_values_are_null_not_zero(self):
        row = next(r for r in self.caac["airports"] if r["name"] == "黔东南/黎平")
        self.assertIsNone(row["passengers"])
        self.assertIsNone(row["cargo_tonnes"])
        self.assertEqual(row["movements"], 26921)
        self.assertEqual(row["passengers_previous"], 4433)

    @requires_interim("ourairports", "caac_2024")
    def test_crosswalk_is_reviewed_and_reconciled(self):
        joins, unmatched = join_caac(self.caac["airports"], self.our["airports"])
        self.assertEqual(len(joins), 65)
        self.assertEqual(len(unmatched), 263 - 65)
        self.assertEqual(self.doc["caac"]["joined"], 65)
        self.assertEqual(len(self.doc["caac"]["unmatched"]), 198)
        for caac_name, iata in CAAC_IATA.items():
            joined = next((v for v in joins.values() if v["row"]["name"] == caac_name), None)
            if joined:
                source = next(a for a in self.our["airports"] if a["id"] == next(k for k, v in joins.items() if v == joined))
                self.assertEqual(source["iata"], iata)
                self.assertEqual(joined["join_method"], "reviewed_iata")

    def test_airport_location_units_and_no_faa_fields(self):
        self.assertEqual(len(self.doc["airports"]), 585)
        self.assertEqual(len({a["id"] for a in self.doc["airports"]}), 585)
        pvg = next(a for a in self.doc["airports"] if a["iata"] == "PVG")
        self.assertEqual(pvg["caac_name"], "上海/浦东")
        self.assertEqual(pvg["passengers"], 76787039)
        self.assertEqual(pvg["cargo_tonnes"], 3778331.004)
        self.assertEqual(pvg["movements"], 528074)
        self.assertEqual(pvg["year"], 2024)
        for airport in self.doc["airports"]:
            self.assertNotIn("enplanements", airport)
            self.assertNotIn("cargo_lbs", airport)
            self.assertNotRegex(airport["name"], r"\bAir Base\b")
            if airport["elevation_ft"] is not None:
                self.assertTrue(math.isfinite(airport["elevation_ft"]))


class TransportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("infrastructure")
        cls.world = web("world")

    def test_real_links_are_unique_adjacent_cells(self):
        grid = HexGrid(**self.world["grid"])
        n = grid.size
        for key in ("roads", "rail"):
            seen = set()
            for a, b, cls, *rest in self.doc[key]:
                self.assertTrue(0 <= a < n and 0 <= b < n)
                self.assertNotEqual(a, b)
                pair = tuple(sorted((a, b)))
                self.assertNotIn(pair, seen)
                seen.add(pair)
                self.assertIn(cls, (0, 1))
                self.assertIn(b, grid.neighbours(a))
        self.assertEqual(len(self.doc["roads"]), 6657)
        self.assertEqual(len(self.doc["rail"]), 1642)

    def test_transport_scope_and_no_navigation_or_ports_claim(self):
        self.assertIn("不是 Interstate", self.doc["rules"]["roads"])
        self.assertIn("不是完整", self.doc["rules"]["rail"])
        self.assertEqual(self.doc["ports_status"], "throughput_only_locations_unavailable")
        self.assertEqual(len(self.doc["ports"]), 23)
        self.assertEqual(self.doc["status"], "partial_phase_4b")
        self.assertEqual(self.doc["vintage"]["transport"], "Natural Earth v5.1.2（固定发布）")


class EarthquakeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("disasters")
        cls.world = web("world")

    @property
    def source(self):
        return interim("usgs_earthquakes")

    @requires_interim("usgs_earthquakes")
    def test_fixed_query_and_raw_event_anchor(self):
        self.assertEqual(self.doc["query"], {"start": "2020-01-01", "end_exclusive": "2025-01-01", "min_magnitude": 4.5, "lat": [17, 55], "lon": [72, 136]})
        first = self.source["events"][0]
        self.assertEqual(first["id"], "us70006t1x")
        self.assertEqual(first["magnitude"], 4.8)
        self.assertEqual(first["depth_km"], 10)
        self.assertEqual(first["year"], 2020)
        self.assertEqual(first["place"], "41 km SE of Zigong, China")

    def test_events_are_sorted_deduped_clipped_and_in_range(self):
        events = self.doc["events"]
        self.assertEqual(len(events), 851)
        self.assertEqual(len({e["id"] for e in events}), 851)
        self.assertEqual([e["time"] for e in events], sorted(e["time"] for e in events))
        for event in events:
            self.assertGreaterEqual(event["magnitude"], 4.5)
            self.assertIn(event["year"], range(2020, 2025))
            self.assertTrue(event["province_id"])
            self.assertIsNotNone(event["cell"])
            self.assertEqual(event["event_kind"], "recorded_earthquake")

    def test_summary_recomputes_and_never_means_disaster_declaration(self):
        by_year = Counter(e["year"] for e in self.doc["events"])
        self.assertEqual(self.doc["summary"]["count"], 851)
        self.assertEqual(self.doc["summary"]["by_year"], {str(k): by_year[k] for k in sorted(by_year)})
        cells = Counter(e["cell"] for e in self.doc["events"])
        self.assertEqual(self.doc["summary"]["cell_counts"], {str(k): cells[k] for k in sorted(cells)})
        self.assertTrue(all(v is None for v in self.doc["unavailable"].values()))
        self.assertNotIn("declarations", self.doc["note"].lower()) if "declarations" in self.doc["note"].lower() else None
        self.assertIn("不是灾害声明", self.doc["note"])

    def test_earthquake_lens_has_real_zero_and_null_coverage(self):
        lens = next(l for l in web("lenses")["lenses"] if l["id"] == "earthquakes")
        cells = Counter(e["cell"] for e in self.doc["events"])
        for i, value in enumerate(lens["values"]):
            covered = self.world["china_mask"][i] or i in cells
            self.assertEqual(value, cells.get(i, 0) if covered else None)
        self.assertIn(0, lens["values"])
        self.assertIn(None, lens["values"])
        self.assertGreater(max(v for v in lens["values"] if v is not None), 0)


if __name__ == "__main__":
    unittest.main()

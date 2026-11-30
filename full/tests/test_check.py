"""The checker rejects wrong units, missing values and invalid geography."""

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from pipeline import check
from _support import requires_interim

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "data"


class CheckTest(unittest.TestCase):
    def test_production_contracts_pass(self):
        report = check.run(quiet=True)
        self.assertFalse(report.failed, report.lines)
        self.assertGreaterEqual(report.count("PASS"), 6)

    def test_tampered_gdp_and_zero_null_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            states = json.loads((web / "states.json").read_text())
            gd = next(s for s in states if s["fips"] == "440000")
            gd["gdp"] = 0
            hk = next(s for s in states if s["fips"] == "810000")
            hk["population"] = 0
            (web / "states.json").write_text(json.dumps(states))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)

    def test_tampered_water_depth_and_relief_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            world = json.loads((web / "world.json").read_text())
            cell = next(i for i, water in enumerate(world["water"]) if water)
            world["elev"][cell] = 10
            world["relief"][cell] = 0
            (web / "world.json").write_text(json.dumps(world))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)

    def test_tampered_mrds_value_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            resources = json.loads((web / "resources.json").read_text())
            deposit = next(i for i in resources["items"] if i["source"] == "usgs_mrds")
            deposit["value"] = 0
            (web / "resources.json").write_text(json.dumps(resources))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            self.assertTrue(any("MRDS value must be null" in message for _, message in report.lines))

    def test_tampered_transport_link_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            infrastructure = json.loads((web / "infrastructure.json").read_text())
            infrastructure["roads"][0][1] = infrastructure["roads"][0][0]
            infrastructure["rail"].append(list(infrastructure["rail"][0]))
            (web / "infrastructure.json").write_text(json.dumps(infrastructure))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            self.assertTrue(any("nonadjacent/self/duplicate link" in message for _, message in report.lines))

    def test_tampered_earthquake_semantics_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            disasters = json.loads((web / "disasters.json").read_text())
            disasters["events"][0]["magnitude"] = 4.4
            disasters["unavailable"]["declarations"] = 0
            (web / "disasters.json").write_text(json.dumps(disasters))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            self.assertTrue(any("magnitude below query" in message for _, message in report.lines))
            self.assertTrue(any("declaration/loss" in message for _, message in report.lines))

    @requires_interim("double_first_class_2022", "moe_2026", "datav_cities")
    def test_tampered_wonder_designation_and_schematic_location_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            wonders = json.loads((web / "wonders.json").read_text())
            wonder = wonders["wonders"][0]
            wonder["rank"] = 1
            wonder["metrics"]["rd_usd"] = 1
            wonder["metrics"]["self_defined"] = not wonder["metrics"]["self_defined"]
            wonder["metrics"]["schematic_center"] = [0, 0]
            wonder["metrics"]["point_accuracy"] = "campus coordinate"
            (web / "wonders.json").write_text(json.dumps(wonders))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            messages = "\n".join(message for _, message in report.lines)
            self.assertIn("designation order must not be emitted as a rank", messages)
            self.assertIn("R&D/R1/enrollment must remain unavailable", messages)
            self.assertIn("official disciplines/self-defined designation mismatch", messages)
            self.assertIn("DataV schematic centre/adcode mismatch", messages)
            self.assertIn("schematic city-centre caveat missing", messages)

    @requires_interim("mof_defence_2025", "mva_veterans_2024", "nbs_census_2020")
    def test_tampered_military_national_scope_and_geolocation_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            military = json.loads((web / "military.json").read_text())
            military["national"]["defence_expenditure"]["final"] += 1
            military["installations"].append({"name": "invented", "cell": 0})
            military["unavailable"]["province_or_city_personnel"] = 0
            (web / "military.json").write_text(json.dumps(military))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            messages = "\n".join(message for _, message in report.lines)
            self.assertIn("installations/ranges/regional personnel/geolocation must remain empty", messages)
            self.assertIn("unsupported regional personnel/ethnicity/veteran fields must remain null", messages)
            self.assertIn("MOF national final defence expenditure row mismatch", messages)

    def test_tampered_port_conversion_rank_and_location_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            infrastructure = json.loads((web / "infrastructure.json").read_text())
            port = infrastructure["ports"][0]
            port["tons"] += 1
            port["rank"] = 1
            port["cell"] = 0
            (web / "infrastructure.json").write_text(json.dumps(infrastructure))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            messages = "\n".join(message for _, message in report.lines)
            self.assertIn("万吨→metric tonnes conversion mismatch", messages)
            self.assertIn("printed order must not become a throughput rank", messages)
            self.assertIn("unreviewed location/breakdown fields must remain null", messages)

    @requires_interim("mca_2023_codes", "datav_admin_geometry")
    def test_tampered_admin_geometry_and_statistics_fail(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            admin = json.loads((web / "admin_areas.json").read_text())
            area = admin["areas"][0]
            area["main"][0][0][0] += 0.01
            area["cell"] = None
            area["population"] = 0
            (web / "admin_areas.json").write_text(json.dumps(admin))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            messages = "\n".join(message for _, message in report.lines)
            self.assertIn("projected rings/vertices differ from source geometry", messages)
            self.assertIn("representative-cell/no-cell semantics mismatch", messages)
            self.assertIn("source IDs or null-statistics contract mismatch", messages)

    def test_tampered_landcover_pixel_recompute_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            doc = json.loads((web / "land_cover.json").read_text())
            doc["cells"]["8635"]["class_counts"]["10"] += 1
            (web / "land_cover.json").write_text(json.dumps(doc))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            self.assertIn("source-pixel counts", "\n".join(message for _, message in report.lines))

    def test_tampered_landcover_uncovered_zero_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            web = Path(tmp) / "web"
            shutil.copytree(DATA, web)
            world = json.loads((web / "world.json").read_text())
            cell = next(i for i, value in enumerate(world["cover"]) if value is None)
            world["cover"][cell] = 3
            world["pct"]["forest"][cell] = 0
            (web / "world.json").write_text(json.dumps(world))
            report = check.run(web, quiet=True, builder_checks_=[])
            self.assertTrue(report.failed)
            self.assertIn("uncovered cell", "\n".join(message for _, message in report.lines))

    def test_builder_check_protocol(self):
        report = check.run(quiet=True, builder_checks_=[("demo", lambda wd: [("PASS", "ok"), ("note", "note")])])
        self.assertIn(("PASS", "demo: ok"), report.lines)
        self.assertIn(("NOTE", "demo: note"), report.lines)
        report = check.run(quiet=True, builder_checks_=[("bad", lambda wd: [("FAIL", "bad")])])
        self.assertTrue(report.failed)


if __name__ == "__main__":
    unittest.main()

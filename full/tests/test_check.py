"""The checker rejects wrong units, missing values and invalid geography."""

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from pipeline import check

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

    def test_builder_check_protocol(self):
        report = check.run(quiet=True, builder_checks_=[("demo", lambda wd: [("PASS", "ok"), ("note", "note")])])
        self.assertIn(("PASS", "demo: ok"), report.lines)
        self.assertIn(("NOTE", "demo: note"), report.lines)
        report = check.run(quiet=True, builder_checks_=[("bad", lambda wd: [("FAIL", "bad")])])
        self.assertTrue(report.failed)


if __name__ == "__main__":
    unittest.main()

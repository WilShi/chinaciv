"""Phase 6C P2 regressions: product identity, shared audits and licensing."""
from __future__ import annotations

import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import unittest

from _support import requires_inputs

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
TESTS = ROOT / "tests"
LETTERS = tuple("fghijklmnopqrsuvw")
EXPECTED_BROWSER_ASSERTIONS = {
    "f": 44, "g": 59, "h": 72, "i": 88, "j": 101, "k": 132, "l": 162,
    "m": 213, "n": 96, "o": 67, "p": 82, "q": 139, "r": 72, "s": 71, "u": 53, "v": 71, "w": 74,
}
EXPECTED_STATIC_CHECK_CALLS = {
    "f": 18, "g": 18, "h": 19, "i": 23, "j": 23, "k": 30, "l": 31,
    "m": 35, "n": 29, "o": 32, "p": 33, "q": 34, "r": 37, "s": 38, "u": 30, "v": 34, "w": 28,
}


class Phase6CProductAndLicenseTest(unittest.TestCase):
    def test_notice_uses_product_identity_not_stale_phase(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        notice = re.search(r'<div id="phase-notice".*?</div>', html, re.S)
        self.assertIsNotNone(notice)
        text = notice.group(0)
        self.assertNotRegex(text, r"ChinaCiv\s*·\s*Phase\s+\d+")
        self.assertIn("<b>ChinaCiv · 中华方略图</b>", text)
        self.assertTrue((REPO / "README.md").read_text(encoding="utf-8").startswith("# ChinaCiv · 中华方略图\n"))

    def test_root_code_license_and_notice_are_explicit(self):
        license_path = REPO / "LICENSE"
        notice_path = REPO / "NOTICE"
        self.assertTrue(license_path.is_file(), "root code LICENSE is required")
        self.assertTrue(notice_path.is_file(), "root NOTICE is required")
        license_text = license_path.read_text(encoding="utf-8")
        notice = notice_path.read_text(encoding="utf-8")
        self.assertIn("MIT License", license_text)
        self.assertIn("ChinaCiv contributors", license_text)
        self.assertIn("code", license_text.lower())
        for required in (
            "Andrej Karpathy", "USACIV", "full/LICENSE", "DataV", "NBS",
            "China Statistics Press", "ESA WorldCover", "CC BY 4.0",
            "not approved standard-map data", "No game publisher", "No endorsement",
        ):
            self.assertIn(required, notice)
        self.assertRegex(notice.lower(), r"data.*(?:not|excluded).*(?:mit|code license)|(?:mit|code license).*data.*(?:not|excluded)")
        upstream = (ROOT / "LICENSE").read_bytes()
        self.assertEqual(hashlib.sha256(upstream).hexdigest(), "524ef04febfda81cc092c4b9fa2c7658e4f0e1f97ecec650d372344085012d22")


class Phase6CSharedAuditTest(unittest.TestCase):
    def test_unified_entries_and_all_compatibility_wrappers_exist(self):
        self.assertTrue((TESTS / "phase5_landcover_acceptance.mjs").is_file())
        self.assertTrue((TESTS / "phase5_landcover_stages" / "index.mjs").is_file())
        self.assertTrue((TESTS / "phase5_landcover_offline_audit.py").is_file())
        self.assertTrue((TESTS / "phase5_offline_audit.py").is_file())
        for letter in LETTERS:
            with self.subTest(phase=letter):
                wrapper = TESTS / f"phase5{letter}_acceptance.mjs"
                self.assertLessEqual(len(wrapper.read_text(encoding="utf-8").splitlines()), 12)
                offline = TESTS / f"phase5{letter}_offline_audit.py"
                self.assertLessEqual(len(offline.read_text(encoding="utf-8").splitlines()), 12)
        core = (TESTS / "phase5_landcover_core.mjs").read_text(encoding="utf-8")
        self.assertIn("`phase${config.phase}-browser-report.json`", core)
        self.assertNotIn("`phase5${config.phase}-browser-report.json`", core)

    @requires_inputs(ROOT / "node_modules" / "playwright" / "package.json", reason="requires locked JavaScript dependencies (npm ci --include=dev)")
    def test_shared_registry_preserves_every_stage_and_assertion_inventory(self):
        script = "node tests/phase5_landcover_acceptance.mjs --fixture --json"
        completed = subprocess.run(script.split(), cwd=ROOT, text=True, capture_output=True)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        rows = json.loads(completed.stdout)
        self.assertEqual([row["phase"] for row in rows], [f"5{x}" for x in LETTERS])
        self.assertEqual({row["phase"][-1]: row["expectedAssertions"] for row in rows}, EXPECTED_BROWSER_ASSERTIONS)
        self.assertEqual(sum(row["expectedAssertions"] for row in rows), 1596)
        for row in rows:
            self.assertGreaterEqual(row["staticCheckCalls"], EXPECTED_STATIC_CHECK_CALLS[row["phase"][-1]])
            self.assertTrue(row["stageModule"].startswith("phase5_landcover_stages/"))

    def test_offline_fixture_covers_all_phases_without_running_builds(self):
        marker = TESTS / "FIXTURE_BUILD_MUST_NOT_RUN"
        completed = subprocess.run(
            [sys.executable, "tests/phase5_offline_audit.py", "--phase", "all", "--fixture", "--json"],
            cwd=ROOT, text=True, capture_output=True, env={"CHINACIV_FIXTURE_MARKER": str(marker)},
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        report = json.loads(completed.stdout)
        self.assertEqual(report["fixture"], True)
        self.assertEqual(report["buildInvocations"], 0)
        self.assertEqual([row["phase"] for row in report["stages"]], [f"Phase 5{x.upper()}" for x in LETTERS])
        self.assertEqual(len(report["stages"]), 17)
        self.assertTrue(all(row["comparisons"]["web"]["identical"] for row in report["stages"]))
        self.assertTrue(all(row["comparisons"]["reference"]["identical"] for row in report["stages"]))
        self.assertTrue(all(row["pass"] for row in report["stages"]))
        self.assertFalse(marker.exists())

    def test_phase5s_two_tier_special_assertions_survive(self):
        shared = (TESTS / "phase5_landcover_offline_audit.py").read_text(encoding="utf-8")
        for token in ("worldcover_primary_cache", "worldcover_extension_cache", "all_cache", "reviewed", "CHINACIV_WORLDCOVER_EXTENSION"):
            self.assertIn(token, shared)
        stage = (TESTS / "phase5_landcover_stages" / "phase5s.mjs").read_text(encoding="utf-8")
        for token in ("Phase 5S exact 58-tile", "all fourteen historical batches", "four Yunnan COGs", "uncovered Urumqi"):
            self.assertIn(token, stage)


if __name__ == "__main__":
    unittest.main()

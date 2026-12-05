"""Two independent offline builds are byte-identical and never modify raw inputs."""

import ast
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from _support import requires_full_local_build

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT.parent / "data" / "raw"
OFFLINE_BUILD_TIMEOUT_SECONDS = 7200


class IntegrationTest(unittest.TestCase):
    def build(self, root, cities=80):
        env = os.environ.copy()
        env.update(CHINACIV_RAW=str(RAW), CHINACIV_CACHE=str(ROOT / "data" / "cache"), CHINACIV_INTERIM=str(root / "interim"), CHINACIV_WEB_DATA=str(root / "web"))
        # Three real offline builds include source-pixel processing; a measured healthy audit took 4,696 s.
        # The 7,200 s bound leaves headroom while remaining a hang guard, not a skip or reduced coverage.
        result = subprocess.run([sys.executable, "-m", "pipeline", "all", "--offline", "--cities", str(cities)], cwd=ROOT, env=env, text=True, capture_output=True, timeout=OFFLINE_BUILD_TIMEOUT_SECONDS)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob("*.json")}

    @requires_full_local_build
    def test_deterministic_build_and_raw_immutability(self):
        raw_before = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in RAW.iterdir() if p.is_file()}
        cache_before = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / "data" / "cache").rglob("*") if p.is_file()}
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            first = self.build(Path(a))
            second = self.build(Path(b))
        self.assertEqual(len(first), 40)
        self.assertTrue({"interim/nbs_yearbook_2025.json", "interim/nbs_census_2020.json", "interim/datav_cities.json", "interim/moe_2026.json", "interim/double_first_class_2022.json", "interim/mof_defence_2025.json", "interim/mva_veterans_2024.json", "interim/mca_2023_codes.json", "interim/datav_admin_geometry.json", "web/citizens.json", "web/districts.json", "web/wonders.json", "web/military.json", "web/admin_areas.json", "interim/worldcover_2021.json", "web/land_cover.json"} <= set(first))
        self.assertEqual(first, second)
        raw_after = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in RAW.iterdir() if p.is_file()}
        self.assertEqual(raw_before, raw_after)
        cache_after = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / "data" / "cache").rglob("*") if p.is_file()}
        self.assertEqual(cache_before, cache_after)

    @requires_full_local_build
    def test_required_cities_survive_minimum_selection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.build(root, cities=60)
            cities = json.loads((root / "web" / "cities.json").read_text())
            self.assertEqual(len(cities), 60)
            validate_required_cities(cities)
            ids = {city["id"] for city in cities}
            self.assertIn("ne-1159151385", ids)
            self.assertIn("ne-1159149925", ids)

    def test_offline_build_hang_guard_covers_measured_healthy_runtime(self):
        tree = ast.parse(Path(__file__).read_text(encoding="utf-8"))
        assignments = [
            node for node in tree.body
            if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Name) and target.id == "OFFLINE_BUILD_TIMEOUT_SECONDS" for target in node.targets)
        ]
        self.assertEqual(len(assignments), 1)
        self.assertEqual(ast.literal_eval(assignments[0].value), 7200)
        integration_class = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "IntegrationTest")
        build = next(node for node in integration_class.body if isinstance(node, ast.FunctionDef) and node.name == "build")
        run_calls = [
            node for node in ast.walk(build)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
            and isinstance(node.func.value, ast.Name) and node.func.value.id == "subprocess" and node.func.attr == "run"
        ]
        self.assertEqual(len(run_calls), 1)
        timeouts = [keyword.value for keyword in run_calls[0].keywords if keyword.arg == "timeout"]
        self.assertEqual(len(timeouts), 1)
        self.assertIsInstance(timeouts[0], ast.Name)
        self.assertEqual(timeouts[0].id, "OFFLINE_BUILD_TIMEOUT_SECONDS")

    def test_pipeline_inventory_and_optional_contract_discovery(self):
        result = subprocess.run([sys.executable, "-m", "pipeline", "list"], cwd=ROOT, text=True, capture_output=True, check=True)
        for source in ("datav_provinces", "natural_earth_cities", "datav_cities", "moe_2026", "double_first_class_2022", "mof_defence_2025", "mva_veterans_2024", "mca_2023_codes", "datav_admin_geometry", "worldcover_2021"):
            self.assertIn(source, result.stdout)
        for builder in ("world", "cities", "states", "lenses", "optional", "wonders", "military", "admin_areas", "catalog"):
            self.assertIn(builder, result.stdout)


if __name__ == "__main__":
    unittest.main()

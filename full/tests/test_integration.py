"""Two independent offline builds are byte-identical and never modify raw inputs."""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT.parent / "data" / "raw"


class IntegrationTest(unittest.TestCase):
    def build(self, root):
        env = os.environ.copy()
        env.update(CHINACIV_RAW=str(RAW), CHINACIV_CACHE=str(ROOT / "data" / "cache"), CHINACIV_INTERIM=str(root / "interim"), CHINACIV_WEB_DATA=str(root / "web"))
        result = subprocess.run([sys.executable, "-m", "pipeline", "all", "--offline"], cwd=ROOT, env=env, text=True, capture_output=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob("*.json")}

    def test_deterministic_build_and_raw_immutability(self):
        raw_before = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in RAW.iterdir() if p.is_file()}
        cache_before = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / "data" / "cache").rglob("*") if p.is_file()}
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            first = self.build(Path(a))
            second = self.build(Path(b))
        self.assertEqual(len(first), 35)
        self.assertTrue({"interim/nbs_yearbook_2025.json", "interim/nbs_census_2020.json", "interim/datav_cities.json", "interim/moe_2026.json", "interim/double_first_class_2022.json", "interim/mof_defence_2025.json", "interim/mva_veterans_2024.json", "web/citizens.json", "web/districts.json", "web/wonders.json", "web/military.json"} <= set(first))
        self.assertEqual(first, second)
        raw_after = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in RAW.iterdir() if p.is_file()}
        self.assertEqual(raw_before, raw_after)
        cache_after = {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / "data" / "cache").rglob("*") if p.is_file()}
        self.assertEqual(cache_before, cache_after)

    def test_pipeline_inventory_and_optional_contract_discovery(self):
        result = subprocess.run([sys.executable, "-m", "pipeline", "list"], cwd=ROOT, text=True, capture_output=True, check=True)
        for source in ("datav_provinces", "natural_earth_cities", "datav_cities", "moe_2026", "double_first_class_2022", "mof_defence_2025", "mva_veterans_2024"):
            self.assertIn(source, result.stdout)
        for builder in ("world", "cities", "states", "lenses", "optional", "wonders", "military", "catalog"):
            self.assertIn(builder, result.stdout)


if __name__ == "__main__":
    unittest.main()

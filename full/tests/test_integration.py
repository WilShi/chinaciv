"""Two independent offline builds are byte-identical and never modify raw inputs."""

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


class IntegrationTest(unittest.TestCase):
    def build(self, root, cities=80):
        env = os.environ.copy()
        env.update(CHINACIV_RAW=str(RAW), CHINACIV_CACHE=str(ROOT / "data" / "cache"), CHINACIV_INTERIM=str(root / "interim"), CHINACIV_WEB_DATA=str(root / "web"))
        # Three real offline builds include source-pixel processing; 600 s truncated a healthy build on the
        # development host. The generous limit is a hang guard, not a skip or a reduction in build coverage.
        result = subprocess.run([sys.executable, "-m", "pipeline", "all", "--offline", "--cities", str(cities)], cwd=ROOT, env=env, text=True, capture_output=True, timeout=3600)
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

    def test_pipeline_inventory_and_optional_contract_discovery(self):
        result = subprocess.run([sys.executable, "-m", "pipeline", "list"], cwd=ROOT, text=True, capture_output=True, check=True)
        for source in ("datav_provinces", "natural_earth_cities", "datav_cities", "moe_2026", "double_first_class_2022", "mof_defence_2025", "mva_veterans_2024", "mca_2023_codes", "datav_admin_geometry", "worldcover_2021"):
            self.assertIn(source, result.stdout)
        for builder in ("world", "cities", "states", "lenses", "optional", "wonders", "military", "admin_areas", "catalog"):
            self.assertIn(builder, result.stdout)


if __name__ == "__main__":
    unittest.main()

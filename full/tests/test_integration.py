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

from pipeline.build.cities import select_cities, validate_required_cities
from _support import requires_full_local_build

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT.parent / "data" / "raw"
OFFLINE_BUILD_TIMEOUT_SECONDS = 7200


class CitySelectionTest(unittest.TestCase):
    @staticmethod
    def place(ne_id, population=100, scalerank=1):
        return {"properties": {"ne_id": ne_id, "pop_max": population, "scalerank": scalerank}}

    @staticmethod
    def ids(places):
        return [f'ne-{place["properties"]["ne_id"]}' for place in places]

    def test_required_below_cutoff_displaces_lowest_non_required(self):
        ordered = [
            self.place("1", 100),
            self.place("2", 90),
            self.place("1159149797", 80),
            self.place("3", 70),
            self.place("1159146879", 60),
        ]
        selected = select_cities(ordered, 4)
        self.assertEqual(self.ids(selected), ["ne-1", "ne-2", "ne-1159149797", "ne-1159146879"])
        self.assertNotIn("ne-3", self.ids(selected))

    def test_exact_requested_count_and_no_duplicates(self):
        ordered = [self.place(str(rank), 100 - rank) for rank in range(1, 7)]
        ordered[4] = self.place("1159149797", 96)
        ordered[5] = self.place("1159146879", 95)
        selected = select_cities(ordered, 5)
        ids = self.ids(selected)
        self.assertEqual(len(selected), 5)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(ids, ["ne-1", "ne-2", "ne-3", "ne-1159149797", "ne-1159146879"])

    def test_ties_retain_scalerank_and_ne_id_order(self):
        places = [
            self.place("20", 100, 2),
            self.place("1159149797", 100, 2),
            self.place("3", 100, 1),
            self.place("1159146879", 100, 2),
            self.place("9", 100, 0),
        ]
        ordered = sorted(places, key=lambda place: (
            -place["properties"]["pop_max"],
            place["properties"]["scalerank"] if place["properties"]["scalerank"] is not None else 99,
            str(place["properties"]["ne_id"]),
        ))
        selected = select_cities(ordered, 3)
        self.assertEqual(self.ids(selected), ["ne-9", "ne-1159146879", "ne-1159149797"])

    def test_already_included_required_places_preserve_original_top_n(self):
        ordered = [
            self.place("1159149797", 100),
            self.place("1", 90),
            self.place("1159146879", 80),
            self.place("2", 70),
            self.place("3", 60),
        ]
        self.assertEqual(select_cities(ordered, 4), ordered[:4])

    def test_limit_below_available_required_places_fails_explicitly(self):
        ordered = [self.place("1"), self.place("1159149797"), self.place("1159146879")]
        with self.assertRaisesRegex(ValueError, "city limit 1 is below the 2 available required cities"):
            select_cities(ordered, 1)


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

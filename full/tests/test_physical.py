"""ETOPO1/Natural Earth source, physical-model and full-grid regression tests."""

import csv
import hashlib
import json
import math
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.physical import aggregate_etopo, classify_relief, clip_polyline, mean_std, physical_cells, river_runs
from pipeline.core.geo import MapProjection, Shape, ShapeIndex
from pipeline.core.hexgrid import HexGrid
from pipeline.sources.etopo import ETOPOChina, URL as ETOPO_URL
from _support import requires_interim, requires_source_cache

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"


@cache
def load_interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def load_web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class PhysicalFixtureTest(unittest.TestCase):
    def test_mean_max_and_relief_rules(self):
        mean, std, maximum = mean_std([100, 200, 300])
        self.assertEqual((mean, maximum), (200, 300))
        self.assertAlmostEqual(std, math.sqrt(20000 / 3))
        self.assertEqual(mean_std([]), (None, None, None))
        self.assertEqual(classify_relief(100, 20), 0)
        self.assertEqual(classify_relief(100, 85), 1)
        self.assertEqual(classify_relief(100, 260), 2)
        self.assertEqual(classify_relief(2300, 0), 2)
        self.assertEqual(classify_relief(2700, 0), 3)
        self.assertIsNone(classify_relief(None, None))

    def test_etopo_aggregation_and_negative_depth(self):
        grid = HexGrid(25, 1, 1)
        proj = MapProjection(0, 0, 0)
        # Coordinates are chosen so the projected points all land in this one cell.
        lon, lat = proj.inverse(*grid.center(0, 0))
        data = {"lat": [lat, lat, lat], "lon": [lon, lon, lon], "alt": [-100.0, -200.0, 300.0]}
        stats = aggregate_etopo(data, grid, proj)[0]
        self.assertEqual(stats[:3], [3, 0.0, 140000.0])
        self.assertEqual(stats[3:], [300.0, 2, -300.0])
        mean, std = __import__("pipeline.build.physical", fromlist=["stats_mean_std"]).stats_mean_std(stats)
        self.assertEqual(mean, 0)
        self.assertAlmostEqual(std, math.sqrt(140000 / 3))

    def test_lake_and_no_data_semantics(self):
        grid = HexGrid(25, 2, 1)
        stats = [[0, 0.0, 0.0, None, 0, 0.0] for _ in range(grid.size)]
        lake = ShapeIndex([Shape([[grid.center(0, 0), grid.center(1, 0), (20, 60)]])])
        result = physical_cells(grid, [0, 0], stats, lake)
        self.assertEqual(result["owner"][0], -1)
        self.assertEqual(result["water"][0], 3)
        self.assertIsNone(result["elev"][0])
        self.assertIsNone(result["relief"][0])
        self.assertIsNotNone(result["lake_names"][0])

    def test_clipping_and_no_invented_river_connections(self):
        clipped = clip_polyline([(-10, 5), (5, 5), (20, 5)], 10, 10)
        self.assertEqual(clipped, [[(0.0, 5), (5, 5), (10, 5)]])
        shape = ShapeIndex([Shape([[(0, 0), (10, 0), (10, 10), (0, 10)]])])
        runs = river_runs([(-5, 5), (5, 5), (15, 5)], shape, step_km=1)
        self.assertEqual(len(runs), 1)
        self.assertTrue(all(0 <= x <= 10 for x, _ in runs[0]))
        self.assertEqual(river_runs([(0, 0), (20, 20)], ShapeIndex([])), [])


class PhysicalProductionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.world = load_web("world")
        cls.lenses = {l["id"]: l for l in load_web("lenses")["lenses"]}

    @property
    def etopo(self):
        return load_interim("etopo_china")

    @property
    def hydro(self):
        return load_interim("natural_earth_hydro")

    @requires_source_cache("etopo_china", "natural_earth_hydro")
    def test_exact_pinned_urls_hashes_and_cache_bytes(self):
        expected = {
            "etopo_china/etopo1_china_17_55N_72_136E_stride5.csv": "d90330fedcd183c5786d4b746636022424bffc8f28cadc7063fffa2ba4a2c0e2",
            "natural_earth_hydro/ne_50m_lakes.geojson": "d350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52",
            "natural_earth_hydro/ne_50m_rivers_lake_centerlines.geojson": "f286e0ce978fde999ca2d7a78c764be08542e19b63cded52b05c12d5173ccc51",
        }
        for relative, sha in expected.items():
            path = CACHE / relative
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), sha)
            manifest = json.loads((path.parent / "manifest.json").read_text())[path.name]
            self.assertEqual(manifest["sha256"], sha)
            self.assertEqual(manifest["bytes"], path.stat().st_size)
            self.assertIsNotNone(manifest["retrieved"])
            self.assertTrue(manifest["content_type"])
            self.assertTrue(manifest["final_url"].startswith("https://"))
        etopo_entry = json.loads((CACHE / "etopo_china" / "manifest.json").read_text())
        self.assertEqual(next(iter(etopo_entry.values()))["url"], ETOPO_URL)

    @requires_source_cache("etopo_china")
    @requires_interim("etopo_china")
    def test_etopo_raw_csv_matches_interim_and_units(self):
        self.assertEqual(self.etopo["units"], {"lat": "degrees_north", "lon": "degrees_east", "alt": "metres"})
        self.assertEqual(self.etopo["window"]["lat"], [17, 55])
        self.assertEqual(self.etopo["window"]["lon"], [72, 136])
        self.assertEqual(self.etopo["window"]["stride"], 5)
        path = CACHE / "etopo_china" / "etopo1_china_17_55N_72_136E_stride5.csv"
        with path.open(newline="", encoding="utf-8") as handle:
            reader = csv.reader(handle)
            self.assertEqual(next(reader), ["latitude", "longitude", "altitude"])
            self.assertEqual(next(reader), ["degrees_north", "degrees_east", "m"])
            first = next(reader)
        self.assertEqual([float(v) for v in first], [self.etopo["lat"][0], self.etopo["lon"][0], self.etopo["alt"][0]])
        self.assertEqual(self.etopo["rows"], len(self.etopo["alt"]))

    @requires_interim("etopo_china")
    def test_recompute_highest_land_cell_from_cached_samples(self):
        grid = HexGrid(**self.world["grid"])
        proj = MapProjection(**self.world["projection"])
        stats = aggregate_etopo(self.etopo, grid, proj)
        cell = max((i for i, o in enumerate(self.world["owner"]) if o >= 0), key=lambda i: self.world["elev_max"][i])
        row = stats[cell]
        self.assertGreater(row[0], 0)
        self.assertEqual(self.world["elev_max"][cell], round(row[3]))
        mean = row[1] / row[0]
        std = math.sqrt(max(0, row[2] / row[0] - mean * mean))
        self.assertEqual(self.world["elev"][cell], round(mean))
        self.assertEqual(self.world["relief"][cell], classify_relief(mean, std))
        self.assertGreaterEqual(self.world["elev_max"][cell], 3000)

    def test_world_full_grid_water_land_and_null_rules(self):
        w = self.world
        n = w["grid"]["cols"] * w["grid"]["rows"]
        for key in ("owner", "water", "elev", "elev_max", "relief", "cover"):
            self.assertEqual(len(w[key]), n)
        self.assertEqual(w["physical"]["land_with_elevation"], sum(o >= 0 and e is not None for o, e in zip(w["owner"], w["elev"])))
        self.assertEqual(w["physical"]["land_with_elevation"], w["physical"]["land_cells"])
        self.assertEqual(w["physical"]["water_with_depth"], sum(o < 0 and e is not None for o, e in zip(w["owner"], w["elev"])))
        for i, water in enumerate(w["water"]):
            if water:
                self.assertIsNone(w["relief"][i])
                if w["elev"][i] is not None:
                    self.assertLessEqual(w["elev"][i], 0)
            elif w["elev"][i] is not None:
                self.assertIsNotNone(w["relief"][i])
        self.assertIn(3, w["water"])
        self.assertTrue(any(name for name in w["lake_names"]))
        self.assertEqual(w["physical"]["land_cover_status"], "partial_phase_5w_beijing_tianjin_hebei_shanxi_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan")
        self.assertGreater(sum(v is not None for v in w["cover"]), 192)
        self.assertEqual(sum(v is None for v in w["cover"]), 14640 - sum(v is not None for v in w["cover"]))
        self.assertTrue(all(v is None for v in w["pct"]["pasture"]))

    @requires_interim("natural_earth_hydro")
    def test_lake_name_comes_from_pinned_natural_earth(self):
        source_names = {lake["properties"].get(key) for lake in self.hydro["lakes"] for key in ("name", "name_en", "name_zh")}
        for name in self.world["lake_names"]:
            if name is not None:
                self.assertIn(name, source_names)

    @requires_interim("natural_earth_hydro")
    def test_known_source_mistranslation_uses_documented_english_fallback(self):
        self.assertNotIn("塔什幹日本滯留者墓地", self.world["lake_names"])
        self.assertIn("Nam Ngum Dam", self.world["lake_names"])
        raw = next(lake for lake in self.hydro["lakes"] if str(lake["properties"].get("ne_id")) == "1159125069")
        self.assertEqual(raw["properties"]["name_zh"], "塔什幹日本滯留者墓地")

    @requires_interim("natural_earth_hydro")
    def test_river_source_references_and_finite_geometry(self):
        rivers = self.world["rivers"]
        self.assertGreater(len(rivers), 0)
        self.assertEqual(len({r["id"] for r in rivers}), len(rivers))
        source_ids = {str(r["properties"].get("ne_id") or r.get("id") or "unknown") for r in self.hydro["rivers"]}
        for river in rivers:
            self.assertIn(river["source_id"], source_ids)
            self.assertEqual(river["source"], "natural_earth_hydro")
            self.assertIn("not verified", river["direction"])
            self.assertGreaterEqual(len(river["pts"]), 4)
            self.assertEqual(len(river["pts"]) % 2, 0)
            self.assertTrue(all(math.isfinite(v) for v in river["pts"]))
            self.assertGreater(river["length_km"], 0)

    def test_physical_lenses_follow_full_grid_semantics(self):
        n = len(self.world["owner"])
        self.assertEqual(set(self.lenses), {"gdp", "population", "city_population", "elevation", "water_depth", "relief", "earthquakes", "nbs_gdp_2024", "year_end_population_2024", "disposable_income_2024", "employment_tertiary_share_2024", "age_60_plus_share_2020", "college_plus_share_2020", "migration_outside_share_2020", "rd_expenditure_2024", "students_2024", "health_technicians_2024", "public_libraries_2024", "freight_2024", "landcover_tree_share"})
        for key, lens in self.lenses.items():
            self.assertEqual(len(lens["values"]), n)
            self.assertIn(lens["source"], {"etopo_china", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population", "usgs_earthquakes", "nbs_yearbook_2025", "nbs_census_2020", "worldcover_2021"})
            for i, value in enumerate(lens["values"]):
                if key == "elevation":
                    self.assertEqual(value, self.world["elev"][i] if self.world["owner"][i] >= 0 else None)
                elif key == "water_depth":
                    self.assertEqual(value, self.world["elev"][i] if self.world["owner"][i] < 0 else None)
                elif key == "relief":
                    self.assertEqual(value, self.world["relief"][i] if self.world["owner"][i] >= 0 else None)
                elif key == "earthquakes":
                    self.assertTrue(value is None or isinstance(value, int) and value >= 0)
                elif key == "landcover_tree_share":
                    self.assertEqual(value, self.world["pct"]["forest"][i])
                elif self.world["owner"][i] < 0:
                    self.assertIsNone(value)
        self.assertEqual(self.lenses["relief"]["domain"], [0, 3])
        self.assertEqual(len(self.lenses["relief"]["categories"]), 4)


if __name__ == "__main__":
    unittest.main()

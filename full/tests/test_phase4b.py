"""Phase 4B official university designations, identities and schematic-centre contracts."""

import hashlib
import json
import unittest
from pathlib import Path

from pipeline.core.geo import MapProjection, Shape, ShapeIndex
from pipeline.core.hexgrid import HexGrid
from _support import requires_interim, requires_source_cache

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
EXPECTED_UNMAPPED = {"上海体育学院", "国防科技大学", "海军军医大学", "空军军医大学"}
MUNICIPALITIES = {"110000", "120000", "310000", "500000"}


def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


class Phase4BSourceTest(unittest.TestCase):
    @requires_source_cache("moe_2026", "double_first_class_2022")
    @requires_interim("moe_2026")
    def test_frozen_official_bytes_and_reviewed_inventories(self):
        expected = {
            "moe_2026/moe_2026_regular.xls": (464896, "29c40f083b639888e429cf40b68f9a75782d1ce81131c99aabca65b65b36eaea"),
            "moe_2026/moe_2026_adult.xls": (56832, "34765edba0ceda935ca7d4455bc2eb105b94eee8d8d4d7c9150fba327cf11bbf"),
            "double_first_class_2022/double_first_class_2022.pdf": (143886, "305f73ed08c091984a75e3c29289c166fbaf6778b87fb9802afa176104c1f7ac"),
        }
        for relative, (size, sha) in expected.items():
            path = CACHE / relative
            body = path.read_bytes()
            self.assertEqual(len(body), size)
            self.assertEqual(hashlib.sha256(body).hexdigest(), sha)
            entry = json.loads((path.parent / "manifest.json").read_text())[path.name]
            self.assertEqual(entry["bytes"], size)
            self.assertEqual(entry["sha256"], sha)
            self.assertEqual(entry["final_url"], entry["url"])
            self.assertTrue(entry["final_url"].startswith("http://www.moe.gov.cn/"))
        moe = interim("moe_2026")
        self.assertEqual(len(moe["regular"]), 2952)
        self.assertEqual(len(moe["adult"]), 244)
        self.assertEqual(sum(row["level"] == "本科" for row in moe["regular"]), 1412)
        self.assertEqual(sum(row["level"] == "专科" for row in moe["regular"]), 1540)
        self.assertEqual(len({row["institution_code"] for row in moe["regular"]}), 2952)
        self.assertEqual(len({row["name"] for row in moe["regular"]}), 2952)
        self.assertEqual(len({row["province_section"] for row in moe["regular"]}), 31)

    @requires_source_cache("datav_cities")
    @requires_interim("datav_cities")
    def test_datav_inventory_and_schematic_point_contract(self):
        data = interim("datav_cities")
        manifest = json.loads((CACHE / "datav_cities" / "manifest.json").read_text())
        source = next(row for row in web("sources") if row["id"] == "datav_cities")
        self.assertEqual(len(source["files"]), 31)
        self.assertEqual({row["file"] for row in source["files"]}, set(manifest))
        for row in source["files"]:
            path = CACHE / "datav_cities" / row["file"]
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), row["sha256"])
            self.assertEqual(path.stat().st_size, row["bytes"])
        for code in MUNICIPALITIES:
            centre = data["values"][code]
            self.assertEqual(centre["level"], "province")
            self.assertEqual(len(centre["center"]), 2)
            self.assertIn("非校园", centre["point_accuracy"])
        self.assertIn("130100", data["values"])
        self.assertEqual(data["values"]["130100"]["name"], "石家庄市")


@requires_interim("moe_2026", "double_first_class_2022", "datav_cities")
class Phase4BWondersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("wonders")
        cls.world = web("world")
        cls.moe = interim("moe_2026")["regular"]
        cls.designations = interim("double_first_class_2022")["entries"]
        cls.centres = interim("datav_cities")["values"]
        cls.by_code = {row["institution_code"]: row for row in cls.moe}
        cls.by_designation = {row["designation_name"]: row for row in cls.designations}

    def test_all_147_designations_reconcile_without_forced_matches(self):
        self.assertEqual(self.doc["status"], "partial_phase_4b")
        self.assertEqual(len(self.designations), 147)
        self.assertEqual(len(self.doc["wonders"]), 143)
        self.assertEqual(len(self.doc["unmapped_institutions"]), 4)
        self.assertEqual({row["designation_name"] for row in self.doc["unmapped_institutions"]}, EXPECTED_UNMAPPED)
        self.assertEqual({row["name"] for row in self.doc["wonders"]}, set(self.by_designation) - EXPECTED_UNMAPPED)
        self.assertEqual(self.doc["national"]["count"], 143)
        self.assertEqual(self.doc["national"]["unmapped"], 4)
        for row in self.doc["unmapped_institutions"]:
            self.assertIn("未强行匹配", row["reason"])
        self.assertIn("上海体育大学", {row["name"] for row in self.moe})
        self.assertNotIn("上海体育大学", {row["name"] for row in self.doc["wonders"]})

    def test_every_institution_and_discipline_rederives_from_official_rows(self):
        for wonder in self.doc["wonders"]:
            code = wonder["id"].removeprefix("univ-")
            institution = self.by_code[code]
            designation = self.by_designation[wonder["name"]]
            metrics = wonder["metrics"]
            self.assertEqual(wonder["name"], institution["name"])
            self.assertEqual(metrics["institution_code"], code)
            self.assertEqual(metrics["city"], institution["city"])
            self.assertEqual(metrics["province_section"], institution["province_section"])
            self.assertEqual(metrics["disciplines"], designation["disciplines"])
            self.assertEqual(metrics["self_defined"], designation["self_defined"])
            self.assertEqual(metrics["year"], 2022)
            self.assertEqual(wonder["source_ids"][-2:], ["moe_2026", "double_first_class_2022"])
        self_defined = {row["name"] for row in self.doc["wonders"] if row["metrics"]["self_defined"]}
        self.assertEqual(self_defined, {"北京大学", "清华大学"})
        for name in self_defined:
            self.assertEqual(next(row for row in self.doc["wonders"] if row["name"] == name)["metrics"]["disciplines"], [])

    def test_schematic_points_recompute_and_are_not_campuses(self):
        proj = MapProjection(**self.world["projection"])
        grid = HexGrid(**self.world["grid"])
        geography = [g for g in self.world["geography"] if g["kind"] == "province"]
        shape_index = ShapeIndex([Shape(g["main"]) for g in geography])
        cross_province = []
        for wonder in self.doc["wonders"]:
            metrics = wonder["metrics"]
            centre = self.centres[metrics["city_adcode"]]
            self.assertEqual(centre["name"], metrics["city"])
            self.assertEqual(metrics["schematic_center"], centre["center"])
            x, y = proj(*centre["center"])
            self.assertEqual(wonder["x"], round(x, 1))
            self.assertEqual(wonder["y"], round(y, 1))
            self.assertEqual(wonder["cell"], grid.cell_at(x, y))
            shape = shape_index.locate(x, y)
            self.assertGreaterEqual(shape, 0)
            self.assertEqual(wonder["province_id"], geography[shape]["id"])
            self.assertIn("非校园", metrics["point_accuracy"])
            expected_source = "datav_provinces" if metrics["city_adcode"] in MUNICIPALITIES else "datav_cities"
            self.assertEqual(wonder["source_ids"][0], expected_source)
            if metrics["cross_province"]:
                cross_province.append(wonder["name"])
        self.assertEqual(cross_province, ["河北工业大学"])
        hebei = next(row for row in self.doc["wonders"] if row["name"] == "河北工业大学")
        self.assertEqual(hebei["metrics"]["province_section"], "河北省")
        self.assertEqual(hebei["metrics"]["city"], "天津市")
        self.assertEqual(hebei["province_id"], "120000")

    def test_list_order_is_not_rank_and_unavailable_metrics_stay_null(self):
        expected_order = {row["designation_name"]: order for order, row in enumerate(self.designations, 1)}
        self.assertEqual([row["list_order"] for row in self.doc["wonders"]], sorted(expected_order[row["name"]] for row in self.doc["wonders"]))
        for wonder in self.doc["wonders"]:
            self.assertIsNone(wonder["rank"])
            self.assertEqual(wonder["list_order"], expected_order[wonder["name"]])
            self.assertEqual(wonder["metrics"]["order"], "按学校代码排序，不是排名")
            self.assertIs(wonder["curated"], False)
            for key in ("rd_usd", "r1", "enrollment"):
                self.assertIsNone(wonder["metrics"][key])
                self.assertIsNone(self.doc["national"][key])
        self.assertTrue(all(value is None for value in self.doc["unavailable"].values()))
        self.assertIn("不是科研排名", self.doc["note"])
        self.assertIn("不是校园坐标", self.doc["note"])
        self.assertIn("不是 R1", self.doc["rules"][0]["text"])


if __name__ == "__main__":
    unittest.main()

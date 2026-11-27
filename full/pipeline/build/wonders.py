"""Double First-Class university wonders with explicit non-campus schematic city centres."""

from ..china_mapping import PROVINCE_BY_ID
from ..core.geo import MapProjection, Shape, ShapeIndex
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, load_web, write_web
from .spatial import place_point

REQUIRES = ["_world", "datav_cities", "moe_2026", "double_first_class_2022"]
PRODUCES = ["wonders.json"]
SOURCE_IDS = ["datav_cities", "moe_2026", "double_first_class_2022"]
DOCUMENT_SOURCES = ["datav_cities", "datav_provinces", "moe_2026", "double_first_class_2022"]
UNMATCHED_NAMES = {"上海体育学院", "国防科技大学", "海军军医大学", "空军军医大学"}


def build():
    world = load_interim("_world")
    centres = load_interim("datav_cities")["values"]
    regular = load_interim("moe_2026")["regular"]
    designations = load_interim("double_first_class_2022")["entries"]
    proj = MapProjection(**world["projection"])
    grid = HexGrid(**world["grid"])
    states = {state["fips"]: state for state in load_web("states.json")}
    shape_index = ShapeIndex([Shape(g["main"]) for g in world["geography"] if g["kind"] == "province"])
    geo_ids = [g["id"] for g in world["geography"] if g["kind"] == "province"]
    by_name = {row["name"]: row for row in regular}
    by_city = {}
    for code, row in centres.items():
        by_city.setdefault(row["name"], []).append((code, row))
    wonders, unmapped = [], []
    for list_order, designation in enumerate(designations, 1):
        name = designation["designation_name"]
        institution = by_name.get(name)
        if institution is None:
            reason = "名称与教育部 2026 普通高校名单不一致或为军事院校，未强行匹配" if name in UNMATCHED_NAMES else "未在教育部普通高校名单中精确匹配"
            unmapped.append({"designation_name": name, "reason": reason})
            continue
        location = institution["city"]
        province_id = next((key for key, row in PROVINCE_BY_ID.items() if row[3] == institution["province_section"]), None)
        candidates = by_city.get(location, [])
        if not candidates:
            unmapped.append({"designation_name": name, "institution_code": institution["institution_code"], "province_section": institution["province_section"], "location": location, "reason": "没有审核一致的 DataV 城市中心，保持未定位"})
            continue
        code, centre = candidates[0]
        lon, lat = centre["center"]
        position = place_point(lon, lat, world, grid, proj, shape_index, geo_ids, states)
        if position["cell"] is None:
            unmapped.append({"designation_name": name, "institution_code": institution["institution_code"], "location": location, "reason": "DataV 城市中心不在审核所属省内，未强行放置"})
            continue
        cross_province = position["province_id"] != province_id
        state = position["state"] or states[province_id]
        centre_source = "datav_provinces" if code in {"110000", "120000", "310000", "500000"} else "datav_cities"
        wonders.append({
            "id": f"univ-{institution['institution_code']}", "name": institution["name"], "short": institution["name"],
            "kind": "university", "rule": "double_first_class_2022", "rank": None, "list_order": list_order,
            "x": position["x"], "y": position["y"], "cell": position["cell"], "province_id": position["province_id"],
            "state": state["abbr"], "county": None, "cbsa": None, "cells": None, "curated": False,
            "metrics": {
                "year": 2022, "designation": "第二轮双一流建设高校及建设学科", "disciplines": designation["disciplines"],
                "self_defined": designation["self_defined"], "rd_usd": None, "r1": None, "enrollment": None,
                "institution_code": institution["institution_code"], "city_adcode": code,
                "city": location, "schematic_center": centre["center"],
                "province_section": institution["province_section"], "location_province_id": position["province_id"], "cross_province": cross_province,
                "point_accuracy": centre["point_accuracy"], "order": "按学校代码排序，不是排名",
            },
            "source_ids": [centre_source, "moe_2026", "double_first_class_2022"],
        })
    assert len(wonders) == 143 and len(unmapped) == 4
    assert {row["designation_name"] for row in unmapped} == UNMATCHED_NAMES
    rules = [{
        "id": "double_first_class_2022", "kind": "university", "year": 2022,
        "text": "教育部等三部委第二轮双一流建设高校及建设学科名单，共 147 所，按学校代码排序，不是 R1、科研经费或商业排名。点位为 DataV 城市中心示意，不是校园坐标；R&D、R1 和 12 个月在校生不推断。",
    }]
    write_web("wonders.json", {
        "version": 2, "status": "partial_phase_4b", "vintage": "MOE 2026-06-17；双一流 2022",
        "sources": DOCUMENT_SOURCES, "rules": rules,
        "national": {"count": len(wonders), "unmapped": len(unmapped), "rd_usd": None, "r1": None, "enrollment": None},
        "wonders": wonders, "unmapped_institutions": unmapped,
        "unavailable": {"campus_coordinates": None, "rd_expenditure": None, "r1": None, "enrollment": None},
        "note": "双一流是公开 designation，不是科研排名。城市中心仅作示意，不是校园坐标；空的城市匹配和未匹配名单均保留。",
    })
    print(f"    {len(wonders)} university wonders; {len(unmapped)} unmapped designations")

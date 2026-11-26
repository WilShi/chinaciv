"""China hex world and full source geometry, including a separate southern inset."""

from __future__ import annotations

from collections import Counter

from ..china import ABBR
from ..china_mapping import PROVINCE_BY_ID, PROVINCES
from ..core.geo import Albers, MapProjection, Shape, ShapeIndex, rounded_rings
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, save_interim, write_web

REQUIRES = ["datav_provinces"]
PRODUCES = ["_world", "world.json"]
HEX_RADIUS_KM = 25.0
MARGIN_KM = 200.0
WATER, FOREIGN = -1, -2
PCT_KEYS = ["forest", "crop", "pasture", "grass", "shrub", "wetland", "developed"]
COVER_KEYS = ["none", "forest_deciduous", "forest_evergreen", "forest_mixed", "scrub", "grassland", "pasture", "cropland", "wetland", "urban", "barren", "ice"]


def split_feature(feature):
    main, inset = [], []
    for polygon in feature["polygons"]:
        southern = max(p[1] for p in polygon[0]) < 18.0
        target = inset if feature["id"] == "100000_JD" or southern else main
        target.extend(polygon)
    return main, inset


def build():
    source = load_interim("datav_provinces")
    raw = {f["id"]: f for f in source["features"]}
    split = {key: split_feature(f) for key, f in raw.items()}
    albers = Albers()
    main_points = [p for key in PROVINCE_BY_ID for ring in split[key][0] for p in ring]
    xs, ys = zip(*(albers(lon, lat) for lon, lat in main_points))
    proj = MapProjection(min(xs), max(ys), MARGIN_KM)
    width, height = max(xs) - min(xs) + 2 * MARGIN_KM, max(ys) - min(ys) + 2 * MARGIN_KM
    grid = HexGrid.covering(width, height, HEX_RADIUS_KM)

    projected = {}
    geography = []
    states = []
    for province_id, adcode, name_en, name_zh, mainland in PROVINCES:
        main, inset = split[province_id]
        pmain = [[proj(lon, lat) for lon, lat in ring] for ring in main]
        pinset = [[proj(lon, lat) for lon, lat in ring] for ring in inset]
        projected[province_id] = pmain
        center = raw[province_id]["properties"].get("centroid") or raw[province_id]["properties"].get("center")
        label = proj(*center) if center else None
        states.append({"fips": province_id, "abbr": ABBR[province_id], "name": name_zh, "name_en": name_en, "mainland": mainland, "label_hint": label})
        geography.append({"id": province_id, "kind": "province", "main": rounded_rings(pmain), "inset": rounded_rings(pinset)})
    boundary_main, boundary_inset = split["100000_JD"]
    boundary = [[proj(lon, lat) for lon, lat in ring] for ring in boundary_main + boundary_inset]
    geography.append({"id": "100000_JD", "kind": "boundary", "name": "南海边界图层", "main": [], "inset": rounded_rings(boundary)})
    index = ShapeIndex([Shape(projected[p[0]]) for p in PROVINCES])

    owner = [WATER] * grid.size
    for i in range(grid.size):
        owner[i] = index.locate(*grid.center(*grid.col_row(i)))

    # Small provinces still need a searchable, selectable anchor. Only otherwise
    # unowned cells are used; the exact source polygon remains in geography.
    for s, province in enumerate(states):
        if any(o == s for o in owner):
            continue
        hint = province["label_hint"]
        if not hint:
            continue
        candidates = []
        for i, o in enumerate(owner):
            if o == WATER:
                x, y = grid.center(*grid.col_row(i))
                candidates.append(((x - hint[0]) ** 2 + (y - hint[1]) ** 2, i))
        if candidates:
            owner[min(candidates)[1]] = s

    water = [0 if o >= 0 else 1 for o in owner]
    for i, o in enumerate(owner):
        if o < 0 and any(owner[j] >= 0 for j in grid.neighbours(i)):
            water[i] = 2
    n = grid.size
    zeros = [0] * n
    tables = {
        "water": [
            {"id": 0, "name": "陆地（几何采样）"}, {"id": 1, "name": "海域（示意）", "color": "#1b4266", "rule": "六边形中心未落入省级几何；不代表实测海深。"},
            {"id": 2, "name": "近岸（示意）", "color": "#2d6d97", "rule": "邻接陆地的未归属网格。"}, {"id": 3, "name": "湖泊（尚无数据）", "color": "#3a80b0", "rule": "Phase 1 未接入湖泊数据。"},
        ],
        "relief": [
            {"id": 0, "name": "未接入高程", "rule": "Phase 1 不使用零值表示真实高程；所有地形仅为中性示意。"}, {"id": 1, "name": "丘陵（待接入）"},
            {"id": 2, "name": "山地（待接入）"}, {"id": 3, "name": "高峰（待接入）"},
        ],
        "cover": [{"id": i, "key": key, "name": "未知 / 待接入中国土地覆盖" if i == 0 else key, **({"color": "#68785b"} if i else {})} for i, key in enumerate(COVER_KEYS)],
        "notes": {"terrain": "Phase 1 只有行政几何；elev/relief/cover 数组是渲染器所需的非统计占位字段，不在界面作为观测值展示。"},
    }
    write_web("world.json", {
        "version": 2, "country": "CN", "grid": grid.to_dict(), "width": round(width, 1), "height": round(height, 1), "margin": MARGIN_KM,
        "owner": owner, "county": [-1] * n, "elev": zeros, "elev_max": zeros, "water": water, "relief": zeros, "cover": zeros,
        "pct": {k: zeros.copy() for k in PCT_KEYS}, "tables": tables, "states": states, "counties": [], "rivers": [],
        "geography": geography,
        "inset": {"title": "南海诸岛及边界几何", "note": "独立比例尺；100000_JD 不是省份。DataV 仅用于技术演示，不是官方测绘边界。"},
        "methodology": {"projection": proj.to_dict(), "hex_assignment": "point-in-polygon at each centre; small unrepresented provinces get the nearest unowned anchor cell", "hex_nominal_area_km2": round(1.5 * 3 ** 0.5 * HEX_RADIUS_KM ** 2, 2)},
    })
    save_interim("_world", {
        "grid": grid.to_dict(), "projection": proj.to_dict(), "owner": owner, "county": [-1] * n, "county_samples": [[] for _ in range(n)],
        "states": [s["fips"] for s in states], "counties": [], "water": water, "cover": zeros, "pct": {k: zeros.copy() for k in PCT_KEYS},
        "geography": geography,
    })
    print(f"    grid {grid.cols}×{grid.rows} = {n}; {sum(o >= 0 for o in owner)} province cells; {len(geography)} source features")

"""China shared hex world with real ETOPO1 relief and Natural Earth hydrography."""

from __future__ import annotations

from ..china import ABBR
from ..china_mapping import PROVINCE_BY_ID, PROVINCES
from ..core.geo import Albers, MapProjection, Shape, ShapeIndex, polygons, rounded_rings
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, save_interim, write_web
from ..core.worldcover import CLASS_CROSSWALK
from .landcover import PCT_KEYS as LANDCOVER_PCT_KEYS, aggregate_worldcover
from .physical import aggregate_etopo, clip_polyline, physical_cells, river_runs

REQUIRES = ["datav_provinces", "etopo_china", "natural_earth_hydro", "worldcover_2021"]
PRODUCES = ["_world", "world.json", "land_cover.json"]
HEX_RADIUS_KM = 25.0
MARGIN_KM = 200.0
WATER, FOREIGN = -1, -2
PCT_KEYS = LANDCOVER_PCT_KEYS
COVER_KEYS = ["none", "forest_deciduous", "forest_evergreen", "forest_mixed", "scrub", "grassland", "pasture", "cropland", "wetland", "urban", "barren", "ice"]


def split_feature(feature):
    main, inset = [], []
    for polygon in feature["polygons"]:
        southern = max(p[1] for p in polygon[0]) < 18.0
        target = inset if feature["id"] == "100000_JD" or southern else main
        target.extend(polygon)
    return main, inset


def lake_geometry(feature, proj):
    return [[proj(lon, lat) for lon, lat in ring] for polygon in polygons(feature["geometry"]) for ring in polygon]


def river_lines(feature):
    geometry = feature["geometry"]
    return [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]


def line_intersects_window(line):
    lats = [p[1] for p in line]
    lons = [p[0] for p in line]
    return max(lats) >= 17 and min(lats) <= 55 and max(lons) >= 72 and min(lons) <= 136


def build_rivers(hydro, proj, grid, width, height, province_index):
    rivers = []
    for feature in hydro["rivers"]:
        props = feature["properties"]
        source_id = str(props.get("ne_id") or feature.get("id") or "unknown")
        for line_number, source_line in enumerate(river_lines(feature)):
            if not line_intersects_window(source_line):
                continue
            line = [proj(lon, lat) for lon, lat in source_line]
            for clipped in clip_polyline(line, width, height):
                for run in river_runs(clipped, province_index):
                    length = sum(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5 for a, b in zip(run, run[1:]))
                    if length < 20:
                        continue
                    rank = props.get("scalerank")
                    rivers.append({
                        "id": f"ne-{source_id}-{line_number}-{len(rivers)}", "name": props.get("name") or props.get("name_en") or None,
                        "name_en": props.get("name_en") or props.get("name") or None, "rank": int(rank) if rank is not None else 9,
                        "pts": [round(v, 1) for point in run for v in point], "source": "natural_earth_hydro",
                        "source_id": source_id, "direction": "source vertex order; flow direction not verified",
                        "length_km": round(length, 1),
                    })
    return rivers


def lake_display_name(properties):
    # Preserve raw source properties in interim. This source record's Chinese
    # fields name an unrelated cemetery, so the English source name is safer.
    if str(properties.get("ne_id")) == "1159125069":
        return properties.get("name_en") or properties.get("name")
    return properties.get("name_zh") or properties.get("name_en") or properties.get("name")


def build():
    source = load_interim("datav_provinces")
    etopo = load_interim("etopo_china")
    hydro = load_interim("natural_earth_hydro")
    worldcover = load_interim("worldcover_2021")
    raw = {f["id"]: f for f in source["features"]}
    split = {key: split_feature(f) for key, f in raw.items()}
    albers = Albers()
    main_points = [p for key in PROVINCE_BY_ID for ring in split[key][0] for p in ring]
    xs, ys = zip(*(albers(lon, lat) for lon, lat in main_points))
    proj = MapProjection(min(xs), max(ys), MARGIN_KM)
    width, height = max(xs) - min(xs) + 2 * MARGIN_KM, max(ys) - min(ys) + 2 * MARGIN_KM
    grid = HexGrid.covering(width, height, HEX_RADIUS_KM)

    projected, geography, states = {}, [], []
    for province_id, adcode, name_en, name_zh, mainland in PROVINCES:
        main, inset = split[province_id]
        pmain = [[proj(lon, lat) for lon, lat in ring] for ring in main]
        pinset = [[proj(lon, lat) for lon, lat in ring] for ring in inset]
        projected[province_id] = pmain
        center = raw[province_id]["properties"].get("centroid") or raw[province_id]["properties"].get("center")
        label = proj(*center) if center else None
        states.append({"fips": province_id, "abbr": ABBR[province_id], "name": name_zh, "name_en": name_en, "mainland": mainland, "label_hint": label})
        geography.append({"id": province_id, "kind": "province", "main": rounded_rings(pmain), "inset": rounded_rings(pinset)})
    boundary = [[proj(lon, lat) for ring in split["100000_JD"][0] + split["100000_JD"][1] for lon, lat in ring]]
    geography.append({"id": "100000_JD", "kind": "boundary", "name": "南海边界图层", "main": [], "inset": rounded_rings(boundary)})
    index = ShapeIndex([Shape(projected[p[0]]) for p in PROVINCES])
    original_owner = [index.locate(*grid.center(*grid.col_row(i))) for i in range(grid.size)]
    for s, province in enumerate(states):
        if any(o == s for o in original_owner) or not province["label_hint"]:
            continue
        hint = province["label_hint"]
        candidates = []
        for i, o in enumerate(original_owner):
            if o == WATER:
                x, y = grid.center(*grid.col_row(i))
                candidates.append(((x - hint[0]) ** 2 + (y - hint[1]) ** 2, i))
        if candidates:
            original_owner[min(candidates)[1]] = s

    lakes = [lake_geometry(feature, proj) for feature in hydro["lakes"]]
    lake_index = ShapeIndex([Shape(rings) for rings in lakes])
    stats = aggregate_etopo(etopo, grid, proj)
    physical = physical_cells(grid, original_owner, stats, lake_index)
    owner, water, elev, elev_max, relief = (physical[k] for k in ("owner", "water", "elev", "elev_max", "relief"))
    lake_names = [lake_display_name(hydro["lakes"][index]["properties"]) if index is not None else None for index in physical["lake_names"]]
    # Preserve selectability after lake masking without assigning a lake as land.
    for s, province in enumerate(states):
        if any(o == s for o in owner) or not province["label_hint"]:
            continue
        hint = province["label_hint"]
        candidates = []
        for i, o in enumerate(owner):
            if o == WATER and water[i] != 3:
                x, y = grid.center(*grid.col_row(i))
                candidates.append(((x - hint[0]) ** 2 + (y - hint[1]) ** 2, i))
        if candidates:
            cell = min(candidates)[1]
            owner[cell], water[cell] = s, 0
            mean = stats[cell][1] / stats[cell][0] if stats[cell][0] else None
            elev[cell] = round(mean) if mean is not None else None
    rivers = build_rivers(hydro, proj, grid, width, height, index)
    n = grid.size
    landcover = aggregate_worldcover(worldcover, {
        "grid": grid.to_dict(), "projection": proj.to_dict(), "states": [s["fips"] for s in states], "owner": owner,
    }, source)
    cover, pct, landcover_doc = landcover["cover"], landcover["pct"], landcover["document"]
    write_web("land_cover.json", landcover_doc)
    tables = {
        "water": [
            {"id": 0, "name": "陆地"}, {"id": 1, "name": "海洋", "color": "#1b4266", "rule": "ETOPO1 平均水深；无样本时 null，不写 0。"},
            {"id": 2, "name": "近岸水域", "color": "#2d6d97", "rule": "邻接陆地或 ETOPO1 水深小于 200 m。"},
            {"id": 3, "name": "湖泊", "color": "#3a80b0", "rule": "六边形中心落入 Natural Earth v5.1.2 1:50m 湖泊；名称来自源记录。"},
        ],
        "relief": [
            {"id": 0, "name": "平缓", "rule": "ETOPO1 样本高程标准差 <85 m。"}, {"id": 1, "name": "丘陵", "rule": "标准差 ≥85 m。"},
            {"id": 2, "name": "山地", "rule": "标准差 ≥260 m 或平均高程 ≥2300 m。"}, {"id": 3, "name": "高山", "rule": "平均高程 ≥2700 m。"},
        ],
        "cover": [
            {"id": 0, "key": "none", "name": "未覆盖 / null（不是无植被）"},
            {"id": 1, "key": "forest_deciduous", "name": "落叶林（未由WorldCover提供）"},
            {"id": 2, "key": "forest_evergreen", "name": "常绿林（未由WorldCover提供）"},
            {"id": 3, "key": "tree_cover", "name": "树木覆盖（通用树冠符号，不分森林亚类）", "color": CLASS_CROSSWALK[10]["color"]},
            {"id": 4, "key": "shrubland", "name": "灌木地", "color": CLASS_CROSSWALK[20]["color"]},
            {"id": 5, "key": "grassland", "name": "草地（不含牧场细分）", "color": CLASS_CROSSWALK[30]["color"]},
            {"id": 6, "key": "pasture", "name": "牧场（WorldCover不提供，保持null）"},
            {"id": 7, "key": "cropland", "name": "耕地", "color": CLASS_CROSSWALK[40]["color"]},
            {"id": 8, "key": "herbaceous_wetland", "name": "草本湿地", "color": CLASS_CROSSWALK[90]["color"]},
            {"id": 9, "key": "built_up", "name": "建成区", "color": CLASS_CROSSWALK[50]["color"]},
            {"id": 10, "key": "barren", "name": "裸地/稀疏植被", "color": CLASS_CROSSWALK[60]["color"]},
            {"id": 11, "key": "ice", "name": "冰雪", "color": CLASS_CROSSWALK[70]["color"]},
            {"id": 12, "key": "permanent_water", "name": "永久水体（WorldCover 80）", "color": CLASS_CROSSWALK[80]["color"]},
            {"id": 13, "key": "mangroves", "name": "红树林", "color": CLASS_CROSSWALK[95]["color"]},
            {"id": 14, "key": "moss_lichen", "name": "苔藓/地衣", "color": CLASS_CROSSWALK[100]["color"]},
        ],
        "notes": {
            "terrain": "ETOPO1 中国窗口 stride 5（约 9 km）全球模型；25 km 网格仅显示示意均值和起伏，不用于精确峰顶或工程。",
            "land_cover": f"Phase 5V：ESA WorldCover 2021 v200，北京/天津/河北/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南{landcover_doc['coverage']['tile_count']}个精确相交3°瓦片；完整保留此前十六个批次，新增天津与河北两个独立贡献批次，N39E111/N42E114/N42E117三个新增COG进入仓库外扩展层，主缓存58个既有文件及4 GiB硬预算不变。天津完整2个源polygon、2个ring和254个顶点，河北完整4个源polygon、4个ring和1,137个顶点全部保留；天津4个、河北8个理论相交tile均在官方清单发布，无缺失tile。海南既有3个未发布理论tile及14个相关polygon继续明确为无数据，三沙行政记录继续无代表格。250m源像素中心抽样，只有具有效源像素的网格有cover/pct，其余全部为null。0=no-data且不进分母。抽样比例是面积近似，不是法定面积或全像元统计；DataV GCJ-02与ESA WGS84直接对齐的偏移未消除。",
            "hydrography": "Natural Earth v5.1.2 1:50m 为概化几何；河流仅保留原线的省内片段，不推断连接或流向。",
        },
    }
    land_cells = [i for i, o in enumerate(owner) if o >= 0]
    water_cells = [i for i, o in enumerate(owner) if o < 0]
    write_web("world.json", {
        "version": 2, "country": "CN", "grid": grid.to_dict(), "width": round(width, 1), "height": round(height, 1), "margin": MARGIN_KM,
        "projection": proj.to_dict(), "owner": owner, "china_mask": [1 if o >= 0 else 0 for o in original_owner], "county": [-1] * n, "elev": elev, "elev_max": elev_max, "water": water, "relief": relief,
        "cover": cover, "pct": pct, "land_cover": {"status": "partial_phase_5v", "source": "worldcover_2021", "coverage": landcover_doc["coverage"], "attribution": landcover_doc["attribution"], "license": "CC BY 4.0", "license_url": landcover_doc["license_url"], "scope": landcover_doc["scope"]}, "tables": tables, "states": states, "counties": [], "rivers": rivers,
        "lake_names": lake_names, "geography": geography,
        "inset": {"title": "南海诸岛及边界几何", "note": "独立比例尺；100000_JD 不是省份。DataV 仅用于技术演示，不是官方测绘边界。插图不推断高程或水文数据。"},
        "physical": {
            "source_ids": ["etopo_china", "natural_earth_hydro", "worldcover_2021"], "elevation_unit": "metres", "depth_unit": "metres below sea level (negative values)",
            "etopo_rows": etopo["rows"], "etopo_window": etopo["window"], "vertical_datum": etopo["vertical_datum"],
            "land_cells": len(land_cells), "land_with_elevation": sum(elev[i] is not None for i in land_cells),
            "water_cells": len(water_cells), "water_with_depth": sum(elev[i] is not None for i in water_cells),
            "lake_cells": water.count(3), "river_parts": len(rivers), "land_cover_status": "partial_phase_5v_beijing_tianjin_hebei_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan",
        },
        "methodology": {"projection": proj.to_dict(), "hex_assignment": "point-in-polygon at each centre; small unrepresented provinces get the nearest unowned non-lake anchor cell", "hex_nominal_area_km2": round(1.5 * 3 ** 0.5 * HEX_RADIUS_KM ** 2, 2)},
    })
    save_interim("_world", {
        "grid": grid.to_dict(), "projection": proj.to_dict(), "width": round(width, 1), "height": round(height, 1), "owner": owner, "china_mask": [1 if o >= 0 else 0 for o in original_owner], "county": [-1] * n, "county_samples": [[] for _ in range(n)],
        "states": [s["fips"] for s in states], "counties": [], "water": water, "elev": elev, "elev_max": elev_max, "relief": relief,
        "cover": cover, "pct": pct, "geography": geography, "rivers": rivers, "lake_names": lake_names,
    })
    print(f"    grid {grid.cols}×{grid.rows} = {n}; {len(land_cells)} land/{len(water_cells)} water; {len(rivers)} river parts; {water.count(3)} lake cells")
    print(f"    elevation: {sum(elev[i] is not None for i in land_cells)}/{len(land_cells)} land, depth: {sum(elev[i] is not None for i in water_cells)}/{len(water_cells)} water")

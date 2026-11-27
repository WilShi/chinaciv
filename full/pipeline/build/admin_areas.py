"""Phase 5D nationwide prefecture geometry + preserved county vertical slices."""

from ..core.geo import MapProjection, Shape, polygons, rounded_rings
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web
from .spatial import load_source

REQUIRES = ["_world", "mca_2023_codes", "datav_admin_geometry"]
PRODUCES = ["admin_areas.json"]
SOURCE_IDS = ["mca_2023_codes", "datav_admin_geometry"]
LEVEL = {"city": "prefecture", "district": "county"}
NULL_STATISTICS = {"population": None, "gdp": None, "land_km2": None, "density": None, "land_cover": None}
EXPECTED_PREFECTURES = 333
EXPECTED_COUNTIES = 43
COUNTY_SCOPES = {"130100": 22, "320100": 11, "330200": 10}


def project_geometry(feature, proj):
    rings = [[proj(lon, lat) for lon, lat in ring] for polygon in polygons(feature["geometry"]) for ring in polygon]
    return rounded_rings(rings)


def representative(feature, main, grid, proj):
    shape = Shape(main)
    candidates = []
    for source_key in ("center", "centroid"):
        coordinates = feature.get(source_key)
        if not coordinates or len(coordinates) != 2:
            continue
        x, y = proj(*coordinates)
        if shape.contains(x, y):
            candidates.append((source_key, x, y))
    for source_key, x, y in candidates:
        cell = grid.cell_at(x, y)
        if cell >= 0:
            return {
                "x": round(x, 1), "y": round(y, 1), "cell": cell,
                "representative_point_source": f"datav_{source_key}",
                "representative_cell_semantics": "representative_cell_not_ownership",
                "cell_note": "代表网格仅用于定位/选择，不表示网格归属、完整覆盖或面积。",
            }
    anchor = candidates[0][1:] if candidates else None
    x0, y0, x1, y1 = shape.bbox
    inside = []
    for cell in range(grid.size):
        col, row = grid.col_row(cell)
        x, y = grid.center(col, row)
        if x0 <= x <= x1 and y0 <= y <= y1 and shape.contains(x, y):
            inside.append((cell, x, y))
    if inside:
        if anchor:
            ax, ay = anchor
            cell, x, y = min(inside, key=lambda row: ((row[1] - ax) ** 2 + (row[2] - ay) ** 2, row[0]))
        else:
            cell, x, y = inside[0]
        return {
            "x": round(x, 1), "y": round(y, 1), "cell": cell,
            "representative_point_source": "grid_cell_center",
            "representative_cell_semantics": "representative_cell_not_ownership",
            "cell_note": "DataV center/centroid 未落入几何时采用几何内网格中心；仍只是代表网格，不是归属。",
        }
    if anchor:
        x, y = anchor
    else:
        x, y = (x0 + x1) / 2, (y0 + y1) / 2
    return {
        "x": round(x, 1), "y": round(y, 1), "cell": None,
        "representative_point_source": "geometry_bounds_only" if not anchor else "datav_point_no_cell",
        "representative_cell_semantics": "no_grid_cell_inside",
        "cell_note": "25 km 网格中心未落入此 feature 几何，cell=null；仍可按完整几何框选，不伪造代表网格。",
    }


def build():
    world = load_interim("_world")
    mca = load_source("mca_2023_codes")
    source = load_source("datav_admin_geometry")
    proj = MapProjection(**world["projection"])
    grid = HexGrid(**world["grid"])
    codes = {row["adcode"]: row for row in mca["rows"]}
    provinces = {code: row["name"] for code, row in codes.items() if row["preliminary_level"] == "province"}
    prefecture_names = {feature["adcode"]: feature["name"] for feature in source["features"] if feature["source_level"] == "city"}
    areas = []
    for feature in source["features"]:
        code = feature["adcode"]
        mca_row = codes[code]
        level = LEVEL[feature["source_level"]]
        assert feature["name"] == mca_row["name"]
        assert mca_row["preliminary_level"] == level
        parent = str(feature["parent"]["adcode"])
        expected_parent = code[:2] + "0000" if level == "prefecture" else feature["source_file"].split("_")[0]
        assert parent == expected_parent
        province_id = code[:2] + "0000"
        assert province_id in provinces
        if level == "county":
            assert parent in prefecture_names
        main = project_geometry(feature, proj)
        assert main and all(len(ring) >= 4 for ring in main)
        source_polygons = polygons(feature["geometry"])
        point = representative(feature, main, grid, proj)
        xs = [position[0] for ring in main for position in ring]
        ys = [position[1] for ring in main for position in ring]
        areas.append({
            "id": code, "adcode": code, "name": feature["name"], "level": level,
            "parent_adcode": parent, "province_id": province_id,
            "province_name": provinces[province_id],
            "parent_name": provinces[province_id] if level == "prefecture" else prefecture_names[parent],
            "full": provinces[province_id] + (prefecture_names[parent] if level == "county" else "") + feature["name"],
            **point, "geometry_bbox": [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)],
            "main": main, "source_file": feature["source_file"], "source_sha256": feature["source_sha256"],
            "source_geometry_type": feature["geometry"]["type"], "source_polygon_count": len(source_polygons),
            "source_ring_count": sum(len(polygon) for polygon in source_polygons),
            "source_vertex_count": sum(len(ring) for polygon in source_polygons for ring in polygon),
            "source_center": feature.get("center"), "source_centroid": feature.get("centroid"),
            "source_ids": SOURCE_IDS, **NULL_STATISTICS,
        })
    assert len(areas) == EXPECTED_PREFECTURES + EXPECTED_COUNTIES
    assert len({area["adcode"] for area in areas}) == len(areas)
    assert sum(area["level"] == "prefecture" for area in areas) == EXPECTED_PREFECTURES
    assert sum(area["level"] == "county" for area in areas) == EXPECTED_COUNTIES
    assert {area["adcode"] for area in areas if area["level"] == "prefecture"} == {code for code, row in codes.items() if row["preliminary_level"] == "prefecture"}
    assert all(area["adcode"] != area["province_id"] for area in areas)
    areas.sort(key=lambda area: (area["level"] != "prefecture", area["adcode"]))
    with_cell = sum(area["cell"] is not None for area in areas)
    prefecture_scopes = {
        code: sum(area["level"] == "prefecture" and area["province_id"] == code for area in areas)
        for code in sorted(provinces) if code[:2] != "71" and code not in {"810000", "820000"}
    }
    prefecture_scopes = {code: count for code, count in prefecture_scopes.items() if count}
    audit = source["audit"]
    assert audit["matched_prefectures"] == audit["target_prefectures"] == EXPECTED_PREFECTURES
    assert not audit["target_failures"] and not audit["geometry_failures"]
    write_web("admin_areas.json", {
        "version": 2, "status": "partial_phase_5d", "sources": SOURCE_IDS,
        "vintage": {"codes": mca["vintage"], "geometry": source["vintage"]},
        "scope": {
            "province_adcodes": [row["province_adcode"] for row in audit["province_responses"]],
            "prefecture_parent_adcodes": sorted(prefecture_scopes),
            "county_parent_adcodes": list(COUNTY_SCOPES),
            "description": "MCA 2023 全国333个地级 feature 已333/333完整接入；县级仍仅石家庄、南京、宁波43个 feature（43/2842），不是全国县级完整覆盖。",
        },
        "coverage": {
            "mca_inventory": mca["inventory"], "features": len(areas),
            "prefecture": {"included": EXPECTED_PREFECTURES, "inventory": 333, "scope": "MCA 2023 全国333个地级单位完整覆盖"},
            "county": {"included": EXPECTED_COUNTIES, "inventory": 2842, "scope": "石家庄、南京、宁波完整县级子集"},
            "prefecture_scopes": prefecture_scopes, "county_scopes": COUNTY_SCOPES,
            "province_responses": len(audit["province_responses"]),
            "source_records": audit["source_records"],
            "excluded_county_level_source_conflicts": len(audit["excluded_county_level_source_conflicts"]),
            "out_of_scope_direct_municipality_districts": audit["out_of_scope_direct_municipality_districts"],
            "with_representative_cell": with_cell, "without_representative_cell": len(areas) - with_cell,
        },
        "audit": audit,
        "areas": areas,
        "unavailable": {**NULL_STATISTICS, "national_county_coverage": None},
        "note": "MCA 2023 全国333个地级代码与 DataV name/level/parent/真实几何逐项审核，333/333；30个 MCA 县级省直辖单位的 DataV city 冲突已排除且不计入地级覆盖。县级仍只有43个明确子集。DataV 仅供技术演示，不是批准标准地图、官方测绘或人口经济/土地覆盖证据。代表网格不是归属；无网格时为 null，完整几何始终保留。",
    })
    print(f"    {len(areas)} admin features: {EXPECTED_PREFECTURES}/{EXPECTED_PREFECTURES} prefectures + {EXPECTED_COUNTIES}/2842 counties; {with_cell} representative cells, {len(areas) - with_cell} explicit no-cell; {len(audit['excluded_county_level_source_conflicts'])} county-level source conflicts excluded")

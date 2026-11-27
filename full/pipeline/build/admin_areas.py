"""Phase 5A verified Hebei prefecture + Shijiazhuang county geometry vertical slice."""

from ..core.geo import MapProjection, Shape, polygons, rounded_rings
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web
from .spatial import load_source

REQUIRES = ["_world", "mca_2023_codes", "datav_admin_geometry"]
PRODUCES = ["admin_areas.json"]
SOURCE_IDS = ["mca_2023_codes", "datav_admin_geometry"]
LEVEL = {"city": "prefecture", "district": "county"}
NULL_STATISTICS = {"population": None, "gdp": None, "land_km2": None, "density": None, "land_cover": None}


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
    areas = []
    for feature in source["features"]:
        code = feature["adcode"]
        mca_row = codes[code]
        level = LEVEL[feature["source_level"]]
        assert feature["name"] == mca_row["name"]
        assert mca_row["preliminary_level"] == level
        parent = str(feature["parent"]["adcode"])
        expected_parent = "130000" if level == "prefecture" else "130100"
        assert parent == expected_parent
        main = project_geometry(feature, proj)
        source_polygons = polygons(feature["geometry"])
        point = representative(feature, main, grid, proj)
        xs = [point[0] for ring in main for point in ring]
        ys = [point[1] for ring in main for point in ring]
        areas.append({
            "id": code, "adcode": code, "name": feature["name"], "level": level,
            "parent_adcode": parent, "province_id": "130000",
            "full": "河北省" + ("石家庄市" if level == "county" else "") + feature["name"],
            **point, "geometry_bbox": [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)],
            "main": main, "source_file": feature["source_file"], "source_sha256": feature["source_sha256"],
            "source_geometry_type": feature["geometry"]["type"], "source_polygon_count": len(source_polygons),
            "source_ring_count": sum(len(polygon) for polygon in source_polygons),
            "source_vertex_count": sum(len(ring) for polygon in source_polygons for ring in polygon),
            "source_center": feature.get("center"), "source_centroid": feature.get("centroid"),
            "source_ids": SOURCE_IDS, **NULL_STATISTICS,
        })
    assert len(areas) == 33
    assert sum(area["level"] == "prefecture" for area in areas) == 11
    assert sum(area["level"] == "county" for area in areas) == 22
    assert all(area["adcode"].startswith("13") for area in areas)
    assert all(area["adcode"] != "130000" for area in areas)
    areas.sort(key=lambda area: (area["level"] != "prefecture", area["adcode"]))
    with_cell = sum(area["cell"] is not None for area in areas)
    write_web("admin_areas.json", {
        "version": 1, "status": "partial_phase_5a", "sources": SOURCE_IDS,
        "vintage": {"codes": mca["vintage"], "geometry": source["vintage"]},
        "scope": {
            "province_adcode": "130000", "prefecture_parent_adcode": "130000", "county_parent_adcode": "130100",
            "description": "河北省全部11个地级 feature + 石家庄市全部22个县级 feature；不是全国县级完整覆盖。",
        },
        "coverage": {
            "mca_inventory": mca["inventory"], "features": len(areas),
            "prefecture": {"included": 11, "inventory": 333, "scope": "河北省完整地级子集"},
            "county": {"included": 22, "inventory": 2842, "scope": "石家庄市完整县级子集"},
            "with_representative_cell": with_cell, "without_representative_cell": len(areas) - with_cell,
        },
        "areas": areas,
        "unavailable": {**NULL_STATISTICS, "national_county_coverage": None},
        "note": "MCA 2023 代码与 DataV name/level/parent 逐项审核。DataV 仅供技术演示，不是批准标准地图、官方测绘或人口经济/土地覆盖证据。代表网格不是归属；无网格时为 null，完整几何始终保留。",
    })
    print(f"    {len(areas)} admin features: 11 Hebei prefectures + 22 Shijiazhuang counties; {with_cell} representative cells, {len(areas) - with_cell} explicit no-cell")

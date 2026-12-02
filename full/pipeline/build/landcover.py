"""Phase 5B/5F–5S/5U/5V/5W ESA WorldCover sampled shares on the existing China hex grid.

This module is a calculation helper imported by world.py (not an independently
registered builder), avoiding two writers for world.json. Source TIFFs remain
immutable and every aggregate can be recomputed with aggregate_cell().
"""

from __future__ import annotations

import math

from ..core.geo import MapProjection, Shape
from ..core.hexgrid import HexGrid
from ..core.paths import CACHE
from ..core.worldcover import CLASS_CROSSWALK, CLASS_IDS, CogReader

PCT_KEYS = ["forest", "crop", "pasture", "grass", "shrub", "developed", "barren", "snow_ice", "water", "wetland", "mangroves", "moss_lichen"]
SAMPLE_STEP = 25


def empty_counts():
    return {str(code): 0 for code in CLASS_IDS}


def finish_counts(counts):
    valid = sum(counts.values())
    if not valid:
        return None
    shares = {str(code): counts[str(code)] / valid for code in CLASS_IDS}
    # Sum exactly 1 in the shipped decimal representation, changing only the
    # largest class by the final tiny rounding residual.
    dominant = max(CLASS_IDS, key=lambda code: (counts[str(code)], -code))
    rounded = {key: round(value, 8) for key, value in shares.items()}
    rounded[str(dominant)] = round(1.0 - sum(value for key, value in rounded.items() if key != str(dominant)), 8)
    # A measured zero for a published class is valid inside a covered cell.
    # Only pasture is unavailable: WorldCover does not publish that category.
    pct = {key: None if key == "pasture" else 0.0 for key in PCT_KEYS}
    for code, crosswalk in CLASS_CROSSWALK.items():
        if crosswalk["pct"] in pct:
            pct[crosswalk["pct"]] = rounded[str(code)]
    # Tree cover uses the renderer's existing mixed-forest artwork as a generic
    # tree canopy only; no deciduous/evergreen/mixed subtype is claimed.
    dominant_crosswalk = CLASS_CROSSWALK[dominant]
    return {
        "valid_samples": valid,
        "class_counts": {key: counts[key] for key in sorted(counts, key=int)},
        "class_shares": {key: rounded[key] for key in sorted(rounded, key=int)},
        "dominant_class": dominant,
        "cover": dominant_crosswalk["cover"],
        "pct": pct,
        "tree_cover_symbol": "generic_mixed_canopy_not_forest_subtype" if dominant == 10 else None,
    }


def iter_tile_samples(reader, shape):
    """Yield exact 250m source-pixel centres inside one reviewed polygon.

    Work is restricted by the source tile/province bounds first, but inclusion
    is always the full point-in-polygon test, including holes/islands.
    """
    step = SAMPLE_STEP
    for polygon_index, polygon in enumerate(shape.source_polygons):
        polygon_shape = Shape(polygon)
        x0, y0, x1, y1 = polygon_shape.bbox
        min_col = max(0, int((x0 - reader.lon0) / reader.pixel_width - 0.5))
        max_col = min(reader.width - 1, int((x1 - reader.lon0) / reader.pixel_width + 0.5))
        min_row = max(0, int((reader.lat1 - y1) / reader.pixel_height - 0.5))
        max_row = min(reader.height - 1, int((reader.lat1 - y0) / reader.pixel_height + 0.5))
        min_col = ((min_col + step - 1) // step) * step
        min_row = ((min_row + step - 1) // step) * step
        # Exact even/odd scanline intervals at each source-sample latitude.
        # This evaluates the same full polygon (including holes) without running
        # every edge for every one of millions of sample points.
        edges = []
        for ring in polygon:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                if a[1] != b[1]:
                    edges.append((a, b))
        block_cache = {}
        for row in range(min_row, max_row + 1, step):
            lat = reader.origin_y - (row + 0.5) * reader.pixel_height
            crossings = []
            for a, b in edges:
                if (a[1] > lat) != (b[1] > lat):
                    crossings.append(a[0] + (b[0] - a[0]) * (lat - a[1]) / (b[1] - a[1]))
            crossings.sort()
            for left, right in zip(crossings[::2], crossings[1::2]):
                first = max(min_col, math.ceil(((left - reader.origin_x) / reader.pixel_width - 0.5) / step) * step)
                last = min(max_col, math.floor(((right - reader.origin_x) / reader.pixel_width - 0.5) / step) * step)
                for col in range(first, last + 1, step):
                    lon = reader.origin_x + (col + 0.5) * reader.pixel_width
                    # Keep the original point-in-polygon predicate at interval
                    # endpoints/edge cases; normal interior points take the same
                    # even/odd result from the exact scanline intervals.
                    if not polygon_shape.contains(lon, lat):
                        continue
                    key = (col // reader.block_width, row // reader.block_height)
                    current = block_cache.get(key)
                    if current is None:
                        # Keep one 1024px block row, never a whole 1.3 Gpixel tile.
                        if key[1] != next(iter(block_cache), (None, key[1]))[1]:
                            block_cache.clear()
                        current = reader.block(*key)
                        block_cache[key] = current
                    offset = (row % reader.block_height) * reader.block_width + col % reader.block_width
                    yield lon, lat, current[offset], row, col, polygon_index


def aggregate_cell(reader, shape, grid, proj, target_cell, source_polygons=None):
    """Independently recompute one cell by enumerating source sample centres.

    This deliberately uses CogReader.sample() rather than block-local offsets,
    giving tests a separate direct-source-pixel path from bulk aggregation.
    """
    if source_polygons is not None:
        shape.source_polygons = source_polygons
    counts = empty_counts()
    no_data = 0
    matched = 0
    for lon, lat, _bulk_value, row, col, _part in iter_tile_samples(reader, shape):
        x, y = proj(lon, lat)
        if grid.cell_at(x, y) != target_cell:
            continue
        matched += 1
        value = reader.sample(row, col)
        if value == 0:
            no_data += 1
        elif value in CLASS_CROSSWALK:
            counts[str(value)] += 1
        else:
            raise ValueError(f"unpublished WorldCover class {value} at {reader.path.name} row={row} col={col}")
    result = finish_counts(counts)
    return {"matched_samples": matched, "no_data_samples": no_data, **(result or {"valid_samples": 0, "class_counts": counts, "class_shares": None, "dominant_class": None, "cover": None, "pct": None})}


def worldcover_batch_specs(source):
    """Ordered historical/additive scopes; each source pixel belongs to exactly one."""
    phase5f, phase5g, phase5h, phase5i, phase5j, phase5k, phase5l, phase5m, phase5n, phase5o, phase5p, phase5q, phase5r, phase5s, phase5u, phase5v, phase5w = (source[f"phase_5{letter}_batch"] for letter in "fghijklmnopqrsuvw")
    return [
        {"id": "phase5b_jiangsu_zhejiang", "province_adcodes": phase5f["base_province_adcodes"], "tile_files": phase5f["base_tile_files"], "new_cache_tile_files": []},
        {"id": "phase5f_anhui_shanghai", "province_adcodes": phase5f["added_province_adcodes"], "tile_files": phase5f["tile_files"], "new_cache_tile_files": phase5f["added_tile_files"]},
        {"id": "phase5g_shandong", "province_adcodes": phase5g["added_province_adcodes"], "tile_files": phase5g["tile_files"], "new_cache_tile_files": phase5g["added_tile_files"]},
        {"id": "phase5h_jiangxi", "province_adcodes": phase5h["added_province_adcodes"], "tile_files": phase5h["tile_files"], "new_cache_tile_files": phase5h["added_tile_files"]},
        {"id": "phase5i_fujian", "province_adcodes": phase5i["added_province_adcodes"], "tile_files": phase5i["tile_files"], "new_cache_tile_files": phase5i["added_tile_files"]},
        {"id": "phase5j_henan", "province_adcodes": phase5j["added_province_adcodes"], "tile_files": phase5j["tile_files"], "new_cache_tile_files": phase5j["added_tile_files"]},
        {"id": "phase5k_hubei", "province_adcodes": phase5k["added_province_adcodes"], "tile_files": phase5k["tile_files"], "new_cache_tile_files": phase5k["added_tile_files"]},
        {"id": "phase5l_hunan", "province_adcodes": phase5l["added_province_adcodes"], "tile_files": phase5l["tile_files"], "new_cache_tile_files": phase5l["added_tile_files"]},
        {"id": "phase5m_guangdong", "province_adcodes": phase5m["added_province_adcodes"], "tile_files": phase5m["tile_files"], "new_cache_tile_files": phase5m["added_tile_files"]},
        {"id": "phase5n_guangxi", "province_adcodes": phase5n["added_province_adcodes"], "tile_files": phase5n["tile_files"], "new_cache_tile_files": phase5n["added_tile_files"]},
        {"id": "phase5o_hainan", "province_adcodes": phase5o["added_province_adcodes"], "tile_files": phase5o["tile_files"], "new_cache_tile_files": phase5o["added_tile_files"]},
        {"id": "phase5p_chongqing", "province_adcodes": phase5p["added_province_adcodes"], "tile_files": phase5p["tile_files"], "new_cache_tile_files": phase5p["added_tile_files"]},
        {"id": "phase5q_sichuan", "province_adcodes": phase5q["added_province_adcodes"], "tile_files": phase5q["tile_files"], "new_cache_tile_files": phase5q["added_tile_files"]},
        {"id": "phase5r_guizhou", "province_adcodes": phase5r["added_province_adcodes"], "tile_files": phase5r["tile_files"], "new_cache_tile_files": phase5r["added_tile_files"]},
        {"id": "phase5s_yunnan", "province_adcodes": phase5s["added_province_adcodes"], "tile_files": phase5s["tile_files"], "new_cache_tile_files": phase5s["added_tile_files"]},
        {"id": "phase5u_beijing", "province_adcodes": phase5u["added_province_adcodes"], "tile_files": phase5u["tile_files"], "new_cache_tile_files": phase5u["added_tile_files"]},
        {"id": "phase5v_tianjin", "province_adcodes": ["120000"], "tile_files": phase5v["scope_tile_files"]["120000"], "new_cache_tile_files": []},
        {"id": "phase5v_hebei", "province_adcodes": ["130000"], "tile_files": phase5v["scope_tile_files"]["130000"], "new_cache_tile_files": phase5v["added_tile_files"]},
        {"id": "phase5w_shanxi", "province_adcodes": phase5w["added_province_adcodes"], "tile_files": phase5w["tile_files"], "new_cache_tile_files": phase5w["added_tile_files"]},
    ]


def aggregate_worldcover(source, world, province_documents):
    grid = HexGrid(**world["grid"])
    proj = MapProjection(**world["projection"])
    states = world["states"]
    scoped_geography = []
    for code in source["province_adcodes"]:
        feature = next(row for row in province_documents["features"] if row["id"] == code)
        scoped_geography.append((code, feature["polygons"]))
    cell_counts = [empty_counts() for _ in range(grid.size)]
    cell_no_data = [0] * grid.size
    cell_matched = [0] * grid.size
    specs = worldcover_batch_specs(source)
    batch_ids = {code: spec["id"] for spec in specs for code in spec["province_adcodes"]}
    tile_files_by_province = {code: frozenset(spec["tile_files"]) for spec in specs for code in spec["province_adcodes"]}
    batch_counts = {spec["id"]: [empty_counts() for _ in range(grid.size)] for spec in specs}
    batch_no_data = {key: [0] * grid.size for key in batch_counts}
    batch_matched = {key: [0] * grid.size for key in batch_counts}
    matched_samples = 0
    tile_counts = []
    from ..sources.worldcover import resolve_worldcover_file
    for tile in source["selected_tiles"]:
        resolved = resolve_worldcover_file(tile["file"])
        if resolved.tier != tile["cache_tier"] or resolved.sha256 != tile["sha256"]:
            raise ValueError(f"WorldCover source tier/hash changed after processing: {tile['file']}")
        reader = CogReader(resolved.path)
        before = [sum(row.values()) + nodata for row, nodata in zip(cell_counts, cell_no_data)]
        tile_geography = [(code, source_polygons) for code, source_polygons in scoped_geography if tile["file"] in tile_files_by_province[code]]
        try:
            for code, source_polygons in tile_geography:
                shape = Shape([])
                shape.source_polygons = source_polygons
                for lon, lat, value, row, col, _part in iter_tile_samples(reader, shape):
                    x, y = proj(lon, lat)
                    cell = grid.cell_at(x, y)
                    if cell < 0:
                        continue
                    matched_samples += 1
                    cell_matched[cell] += 1
                    batch = batch_ids[code]
                    batch_matched[batch][cell] += 1
                    if value == 0:
                        cell_no_data[cell] += 1
                        batch_no_data[batch][cell] += 1
                    elif value in CLASS_CROSSWALK:
                        cell_counts[cell][str(value)] += 1
                        batch_counts[batch][cell][str(value)] += 1
                    else:
                        raise ValueError(f"unpublished WorldCover class {value} at {tile['file']} row={row} col={col}")
        finally:
            reader.close()
        after = [sum(row.values()) + nodata for row, nodata in zip(cell_counts, cell_no_data)]
        tile_counts.append({"file": tile["file"], "samples": sum(after) - sum(before), "sha256": source["source_hashes"][tile["file"]], "cache_tier": tile["cache_tier"]})
        print(f"      {tile['file']}: {tile_counts[-1]['samples']:,} clipped samples")
    results = [finish_counts(counts) for counts in cell_counts]
    n = grid.size
    cover = [result["cover"] if result else None for result in results]
    pct = {key: [result["pct"][key] if result else None for result in results] for key in PCT_KEYS}
    valid = [result["valid_samples"] if result else None for result in results]
    no_data = [cell_no_data[i] if cell_matched[i] else None for i in range(n)]
    matched = [cell_matched[i] or None for i in range(n)]
    covered_cells = [i for i, result in enumerate(results) if result]
    province_cells = {code: [i for i in covered_cells if world["owner"][i] == states.index(code)] for code in source["province_adcodes"]}
    class_totals = {str(code): sum(cell_counts[i][str(code)] for i in covered_cells) for code in CLASS_IDS}
    batches = {}
    for spec in specs:
        batch, counts = spec["id"], batch_counts[spec["id"]]
        batch_results = [finish_counts(row) for row in counts]
        batch_covered = [i for i, result in enumerate(batch_results) if result]
        batches[batch] = {
            "province_adcodes": spec["province_adcodes"], "tile_files": spec["tile_files"],
            "new_cache_tile_files": spec["new_cache_tile_files"],
            "covered_cells": len(batch_covered), "valid_samples": sum(row["valid_samples"] for row in batch_results if row),
            "matched_samples": sum(batch_matched[batch]), "no_data_samples": sum(batch_no_data[batch]),
            "no_data_only_cells": sum(bool(batch_matched[batch][i]) and result is None for i, result in enumerate(batch_results)),
            "class_samples": {str(code): sum(counts[i][str(code)] for i in batch_covered) for code in CLASS_IDS},
            "cells": {str(i): batch_results[i] for i in batch_covered},
            "matched_samples_by_cell": {str(i): value for i, value in enumerate(batch_matched[batch]) if value},
            "no_data_samples_by_cell": {str(i): value for i, value in enumerate(batch_no_data[batch]) if value},
        }
    document = {
        "version": 18, "status": "partial_phase_5w", "source": "worldcover_2021",
        "scope": "北京市、天津市、河北省、山西省、上海市、江苏省、浙江省、安徽省、福建省、广东省、广西壮族自治区、海南省、河南省、湖北省、湖南省、江西省、山东省、重庆市、四川省、贵州省与云南省省级多边形内 250m 源像素中心抽样；不是全国土地覆盖",
        "province_adcodes": source["province_adcodes"],
        "phase_5f_batch": source["phase_5f_batch"], "phase_5g_batch": source["phase_5g_batch"], "phase_5h_batch": source["phase_5h_batch"], "phase_5i_batch": source["phase_5i_batch"], "phase_5j_batch": source["phase_5j_batch"], "phase_5k_batch": source["phase_5k_batch"], "phase_5l_batch": source["phase_5l_batch"], "phase_5m_batch": source["phase_5m_batch"], "phase_5n_batch": source["phase_5n_batch"], "phase_5o_batch": source["phase_5o_batch"], "phase_5p_batch": source["phase_5p_batch"], "phase_5q_batch": source["phase_5q_batch"], "phase_5r_batch": source["phase_5r_batch"], "phase_5s_batch": source["phase_5s_batch"], "phase_5u_batch": source["phase_5u_batch"], "phase_5v_batch": source["phase_5v_batch"], "phase_5w_batch": source["phase_5w_batch"],
        "batches": batches,
        "cache_tiers": source["cache_tiers"], "rebuild": source["rebuild"],
        "reference_year": 2021, "crs": source["crs"], "source_resolution_m": 10,
        "sample_step_pixels": SAMPLE_STEP, "sample_spacing_m_nominal": 250,
        "sample_rule": source["sample_rule"], "area_semantics": source["area_semantics"],
        "no_data": {"value": 0, "rule": "excluded from valid-sample denominator; cells without any valid sample are null, not zero"},
        "water_semantics": source["water_semantics"],
        "coordinate_alignment": "DataV GCJ-02 technical province geometry is used directly with ESA WGS84; datum/offset mismatch is not silently corrected. Research demonstration only.",
        "attribution": source["attribution"], "license": "CC BY 4.0", "license_url": source["license_url"],
        "crosswalk": [{"source_class": code, **CLASS_CROSSWALK[code]} for code in CLASS_IDS],
        "coverage": {
            "grid_cells": n, "covered_cells": len(covered_cells), "uncovered_cells": n - len(covered_cells),
            "covered_land_cells": sum(world["owner"][i] >= 0 for i in covered_cells),
            "covered_water_cells": sum(world["owner"][i] < 0 for i in covered_cells),
            "no_data_only_cells": sum(bool(cell_matched[i]) and result is None for i, result in enumerate(results)),
            "province_cells": {code: len(cells) for code, cells in province_cells.items()},
            "valid_samples": sum(row["valid_samples"] for row in results if row),
            "no_data_samples": sum(cell_no_data),
            "matched_samples": matched_samples,
            "class_samples": class_totals,
            "tile_count": len(tile_counts), "tile_bytes": source["selected_bytes"], "cache_bytes": source["cache_bytes"],
            "cache_budget_bytes": source["cache_budget_bytes"], "primary_cache_budget_bytes": source["primary_cache_budget_bytes"], "extension_cache_budget_bytes": source["extension_cache_budget_bytes"],
            "primary_cache_bytes": source["primary_cache_bytes"], "extension_cache_bytes": source["extension_cache_bytes"],
            "primary_selected_bytes": source["primary_selected_bytes"], "extension_selected_bytes": source["extension_selected_bytes"], "tiles": tile_counts,
            "covered_cells_delta_from_phase_5b": len(covered_cells) - source["phase_5f_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5b": sum(row["valid_samples"] for row in results if row) - source["phase_5f_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5f": len(covered_cells) - source["phase_5g_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5f": sum(row["valid_samples"] for row in results if row) - source["phase_5g_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5g": len(covered_cells) - source["phase_5h_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5g": sum(row["valid_samples"] for row in results if row) - source["phase_5h_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5h": len(covered_cells) - source["phase_5i_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5h": sum(row["valid_samples"] for row in results if row) - source["phase_5i_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5i": len(covered_cells) - source["phase_5j_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5i": sum(row["valid_samples"] for row in results if row) - source["phase_5j_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5j": len(covered_cells) - source["phase_5k_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5j": sum(row["valid_samples"] for row in results if row) - source["phase_5k_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5k": len(covered_cells) - source["phase_5l_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5k": sum(row["valid_samples"] for row in results if row) - source["phase_5l_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5l": len(covered_cells) - source["phase_5m_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5l": sum(row["valid_samples"] for row in results if row) - source["phase_5m_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5m": len(covered_cells) - source["phase_5n_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5m": sum(row["valid_samples"] for row in results if row) - source["phase_5n_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5n": len(covered_cells) - source["phase_5o_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5n": sum(row["valid_samples"] for row in results if row) - source["phase_5o_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5o": len(covered_cells) - source["phase_5p_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5o": sum(row["valid_samples"] for row in results if row) - source["phase_5p_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5p": len(covered_cells) - source["phase_5q_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5p": sum(row["valid_samples"] for row in results if row) - source["phase_5q_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5q": len(covered_cells) - source["phase_5r_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5q": sum(row["valid_samples"] for row in results if row) - source["phase_5r_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5r": len(covered_cells) - source["phase_5s_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5r": sum(row["valid_samples"] for row in results if row) - source["phase_5s_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5s": len(covered_cells) - source["phase_5u_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5s": sum(row["valid_samples"] for row in results if row) - source["phase_5u_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5u": len(covered_cells) - source["phase_5v_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5u": sum(row["valid_samples"] for row in results if row) - source["phase_5v_batch"]["base_valid_samples"],
            "covered_cells_delta_from_phase_5v": len(covered_cells) - source["phase_5w_batch"]["base_covered_cells"],
            "valid_samples_delta_from_phase_5v": sum(row["valid_samples"] for row in results if row) - source["phase_5w_batch"]["base_valid_samples"],
        },
        "cells": {str(i): results[i] for i in covered_cells},
        "matched_samples": matched, "no_data_samples": no_data, "valid_samples": valid,
        "note": "250m规则抽样是面积近似，不是逐像元全量统计或法定面积。0=no-data且不进分母；无有效样本的整个网格为null。WorldCover没有森林亚类或独立牧场类别。永久水体80保留为源类别，不替换ETOPO水深/Natural Earth湖泊。",
    }
    return {"document": document, "cover": cover, "pct": pct}

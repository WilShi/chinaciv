"""Shared placement of true WGS84 points on the existing China grid."""

from ..core.geo import Shape, ShapeIndex
from ..core.store import load_interim, load_interim_payload


def load_source(name):
    return {**load_interim(name), "vintage": load_interim_payload(name).get("vintage")}


def province_shapes(world):
    provinces = [g for g in world["geography"] if g["kind"] == "province"]
    return ShapeIndex([Shape(g["main"]) for g in provinces]), [g["id"] for g in provinces]


def place_point(lon, lat, world, grid, proj, shape_index, geo_ids, states):
    x, y = proj(lon, lat)
    cell = grid.cell_at(x, y)
    shape = shape_index.locate(x, y)
    province_id = geo_ids[shape] if shape >= 0 else None
    state = states.get(province_id) if province_id else None
    return {"x": round(x, 1), "y": round(y, 1), "cell": cell if cell >= 0 else None, "province_id": province_id, "state": state}

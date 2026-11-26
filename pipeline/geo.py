"""Albers projection and polygon helpers, in kilometre world coordinates."""

import math

EARTH_RADIUS_KM = 6371.0088
CENTRAL_MERIDIAN = 105.0
LATITUDE_ORIGIN = 35.0
STANDARD_PARALLEL_1 = 25.0
STANDARD_PARALLEL_2 = 47.0

_PHI1 = math.radians(STANDARD_PARALLEL_1)
_PHI2 = math.radians(STANDARD_PARALLEL_2)
_N = (math.sin(_PHI1) + math.sin(_PHI2)) / 2
_C = math.cos(_PHI1) ** 2 + 2 * _N * math.sin(_PHI1)
_RHO0 = EARTH_RADIUS_KM * math.sqrt(_C - 2 * _N * math.sin(math.radians(LATITUDE_ORIGIN))) / _N


def project(lon, lat):
    """China Albers equal-area conic; output is kilometres, not screen pixels."""
    phi = math.radians(lat)
    theta = _N * math.radians(lon - CENTRAL_MERIDIAN)
    rho = EARTH_RADIUS_KM * math.sqrt(_C - 2 * _N * math.sin(phi)) / _N
    return rho * math.sin(theta), _RHO0 - rho * math.cos(theta)


def polygons(geometry):
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiPolygon":
        return geometry["coordinates"]
    raise ValueError(f"Unsupported geometry: {geometry['type']}")


def project_geometry(geometry):
    return [
        [[list(project(lon, lat)) for lon, lat in ring] for ring in polygon]
        for polygon in polygons(geometry)
    ]


def round_geometry(projected, digits=2):
    """No vertices or rings are removed; rounding is 0.01 km by default."""
    return [
        [[[round(x, digits), round(y, digits)] for x, y in ring] for ring in polygon]
        for polygon in projected
    ]


def ring_bbox(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return min(xs), min(ys), max(xs), max(ys)


def geometry_bbox(projected):
    boxes = [ring_bbox(polygon[0]) for polygon in projected if polygon and polygon[0]]
    if not boxes:
        return None
    return [
        min(b[0] for b in boxes), min(b[1] for b in boxes),
        max(b[2] for b in boxes), max(b[3] for b in boxes),
    ]


def point_in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i, (xi, yi) in enumerate(ring):
        xj, yj = ring[j]
        if (yi > y) != (yj > y):
            crossing_x = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < crossing_x:
                inside = not inside
        j = i
    return inside


def point_in_polygon(x, y, polygon):
    if not polygon or not point_in_ring(x, y, polygon[0]):
        return False
    return not any(point_in_ring(x, y, hole) for hole in polygon[1:])


def point_in_geometry(x, y, projected, bbox=None):
    if bbox and not (bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3]):
        return False
    return any(point_in_polygon(x, y, polygon) for polygon in projected)


def hex_centres(projected, bbox, nominal_size_km=25.0):
    """Pointy-top hex centroids; radius means centre to any vertex.

    Rows are 1.5*r apart and columns sqrt(3)*r apart. A full cell covers
    (3*sqrt(3)/2)*r² km²; centres are assigned, never clipped to borders.
    """
    if nominal_size_km <= 0:
        raise ValueError("Hex size must be positive")
    radius = float(nominal_size_km)
    row_step = 1.5 * radius
    col_step = math.sqrt(3) * radius
    first_row = math.floor(bbox[1] / row_step) - 1
    last_row = math.ceil(bbox[3] / row_step) + 1
    first_col = math.floor(bbox[0] / col_step) - 1
    last_col = math.ceil(bbox[2] / col_step) + 1
    for row in range(first_row, last_row + 1):
        y = row * row_step
        offset = 0.5 if row % 2 else 0.0
        for col in range(first_col, last_col + 1):
            x = (col + offset) * col_step
            if point_in_geometry(x, y, projected, bbox):
                yield f"hx:{row}:{col}", round(x, 2), round(y, 2)

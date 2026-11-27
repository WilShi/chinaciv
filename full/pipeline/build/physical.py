"""Pure physical-geography calculations shared by the world builder and tests."""

from __future__ import annotations

import math
from collections import Counter


def mean_std(samples):
    """(mean, population standard deviation, maximum), or (None, None, None)."""
    if not samples:
        return None, None, None
    mean = sum(samples) / len(samples)
    return mean, math.sqrt(max(0.0, sum((v - mean) ** 2 for v in samples) / len(samples))), max(samples)


def classify_relief(mean, std):
    """Published ChinaCiv schematic rule from ETOPO mean and within-hex spread."""
    if mean is None or std is None:
        return None
    if mean >= 2700:
        return 3
    if std >= 260 or mean >= 2300:
        return 2
    if std >= 85:
        return 1
    return 0


def aggregate_etopo(data, grid, proj):
    """Aggregate source metres by shared cell; no sampling or elevation invention."""
    stats = [[0, 0.0, 0.0, None, 0, 0.0] for _ in range(grid.size)]
    for lat, lon, alt in zip(data["lat"], data["lon"], data["alt"]):
        cell = grid.cell_at(*proj(lon, lat))
        if cell < 0:
            continue
        row = stats[cell]
        row[0] += 1
        row[1] += alt
        row[2] += alt * alt
        row[3] = alt if row[3] is None else max(row[3], alt)
        if alt < 0:
            row[4] += 1
            row[5] += alt
    return stats


def stats_mean_std(row):
    n, total, total2, _, _, _ = row
    if not n:
        return None, None
    mean = total / n
    return mean, math.sqrt(max(0.0, total2 / n - mean * mean))


def physical_cells(grid, original_owner, stats, lake_index):
    """Return owner/water/elev/elev_max/relief/lake_names from ETOPO + NE lakes."""
    n = grid.size
    owner = list(original_owner)
    water = [0 if o >= 0 else 1 for o in owner]
    elev = [None] * n
    elev_max = [None] * n
    relief = [None] * n
    lake_names = [None] * n
    for i in range(n):
        lake = lake_index.locate(*grid.center(*grid.col_row(i)))
        if lake >= 0:
            owner[i] = -1
            lake_names[i] = lake
    for i in range(n):
        mean, std = stats_mean_std(stats[i])
        if owner[i] >= 0:
            if mean is not None:
                elev[i] = round(mean)
                elev_max[i] = round(stats[i][3])
                relief[i] = classify_relief(mean, std)
            continue
        negative_n, negative_sum = stats[i][4], stats[i][5]
        if negative_n:
            elev[i] = round(negative_sum / negative_n)
        if lake_names[i] is not None:
            water[i] = 3
        else:
            near_land = any(owner[j] >= 0 for j in grid.neighbours(i))
            water[i] = 2 if near_land or (elev[i] is not None and elev[i] > -200) else 1
    return {"owner": owner, "water": water, "elev": elev, "elev_max": elev_max, "relief": relief, "lake_names": lake_names}


def clip_segment(p, q, width, height):
    """Liang–Barsky clip to the map rectangle; no extrapolated line is created."""
    (x0, y0), (x1, y1) = p, q
    dx, dy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    for pk, qk in ((-dx, x0), (dx, width - x0), (-dy, y0), (dy, height - y0)):
        if pk == 0:
            if qk < 0:
                return None
            continue
        t = qk / pk
        if pk < 0:
            t0 = max(t0, t)
        else:
            t1 = min(t1, t)
        if t0 > t1:
            return None
    return (x0 + t0 * dx, y0 + t0 * dy), (x0 + t1 * dx, y0 + t1 * dy)


def clip_polyline(points, width, height):
    pieces, current = [], []
    for p, q in zip(points, points[1:]):
        segment = clip_segment(p, q, width, height)
        if segment is None:
            if len(current) >= 2:
                pieces.append(current)
            current = []
            continue
        a, b = segment
        if current and math.dist(current[-1], a) < 1e-9:
            current.append(b)
        else:
            if len(current) >= 2:
                pieces.append(current)
            current = [a, b]
        if b != q:
            pieces.append(current)
            current = []
    if len(current) >= 2:
        pieces.append(current)
    return pieces


def river_runs(points, province_index, step_km=4.0):
    """Split source line work where it leaves reviewed province geometry.

    Each output run is a subset of one original line. No cross-line connection,
    confluence or flow direction is inferred.
    """
    runs, current = [], []
    for k, (p, q) in enumerate(zip(points, points[1:])):
        n = max(1, math.ceil(math.dist(p, q) / step_km))
        for j in range(0 if k == 0 else 1, n + 1):
            t = j / n
            point = (p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]))
            if province_index.locate(*point) >= 0:
                current.append(point)
            else:
                if len(current) >= 2:
                    runs.append(current)
                current = []
    if len(current) >= 2:
        runs.append(current)
    return runs

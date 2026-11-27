"""USGS recorded physical earthquake events; no declaration/loss semantics."""

from collections import Counter

from ..china import ABBR
from ..core.geo import MapProjection
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web
from .spatial import load_source, place_point, province_shapes

REQUIRES = ["_world", "usgs_earthquakes"]
PRODUCES = ["disasters.json"]


def build():
    world = load_interim("_world")
    source = load_source("usgs_earthquakes")
    grid = HexGrid(**world["grid"])
    proj = MapProjection(**world["projection"])
    shape_index, geo_ids = province_shapes(world)
    states = {fips: ABBR[fips] for fips in world["states"]}
    events = []
    for event in source["events"]:
        placed = place_point(*event["coordinates"], world, grid, proj, shape_index, geo_ids, states)
        if not placed["province_id"]:
            continue  # fixed rectangle includes neighbouring countries
        events.append({**event, **placed, "event_kind": "recorded_earthquake", "source": "usgs_earthquakes"})
    events.sort(key=lambda e: (e["time"], e["id"]))
    by_year = Counter(e["year"] for e in events)
    by_province = Counter(e["state"] for e in events if e["state"])
    cells = Counter(e["cell"] for e in events if e["cell"] is not None)
    write_web("disasters.json", {
        "version": 2, "status": "partial_phase_3", "kind": "recorded_physical_earthquakes",
        "vintage": source["vintage"], "sources": ["usgs_earthquakes"], "query": source["query"], "units": source["units"],
        "note": "USGS 记录地震 M≥4.5（2020–2024），只保留落入现有中国省级几何的点。不是灾害声明、损失、死亡或 FEMA 等价物。0 仅表示该网格/年份无符合筛选条件的目录事件。",
        "events": events,
        "summary": {
            "count": len(events), "by_year": dict(sorted(by_year.items())), "by_province": dict(sorted(by_province.items())),
            "max_magnitude": max((e["magnitude"] for e in events), default=None),
            "depth_range_km": [min((e["depth_km"] for e in events if e["depth_km"] is not None), default=None), max((e["depth_km"] for e in events if e["depth_km"] is not None), default=None)],
            "cell_counts": {str(k): cells[k] for k in sorted(cells)},
        },
        "unavailable": {"declarations": None, "losses": None, "deaths": None, "fema_equivalent": None},
    })
    print(f"    {len(events)} recorded earthquake events inside map provinces; {len(cells)} cells")

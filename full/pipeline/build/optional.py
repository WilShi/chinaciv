"""Honest, machine-readable empty contracts for China layers awaiting real sources."""

from ..core.store import write_web

REQUIRES = []
PRODUCES = ["resources.json", "counties.json", "infrastructure.json", "military.json", "wonders.json", "trade.json", "citizens.json", "districts.json", "disasters.json"]
STATUS = "empty_phase_1"
NOTE = "Phase 1 尚无经过审核的中国数据；空列表不表示数量为零。"


def build():
    common = {"version": 1, "status": STATUS, "note": NOTE, "sources": []}
    write_web("resources.json", {**common, "types": [], "items": [], "summary": {"note": NOTE, "national": {}, "states": {}}})
    county_fields = [
        ("geoid", "县级标识", "text"), ("name", "名称", "text"), ("state", "省级单元", "text"),
        ("population", "人口", "int"), ("land_km2", "陆地面积", "km2"), ("density", "人口密度", "float"), ("cbsa", "城市关联", "text"),
    ]
    write_web("counties.json", {**common, "vintage": "未接入县级数据", "fields": [
        {"key": k, "label": label, "format": fmt, "unit": None, "higher_is": "neutral", "source": "", "description": NOTE}
        for k, label, fmt in county_fields
    ], "columns": [k for k, _, _ in county_fields], "rows": []})
    write_web("infrastructure.json", {**common, "vintage": {}, "rules": {}, "road_classes": [], "rail_tiers": [], "hubs": {}, "roads": [], "rail": [], "ports": [], "airports": []})
    write_web("military.json", {**common, "vintage": {}, "rules": {}, "components": [], "installations": [], "ranges": [], "states": {}, "cities": {}})
    write_web("wonders.json", {**common, "vintage": {}, "rules": [], "national": {}, "wonders": []})
    write_web("trade.json", {**common, "vintage": None, "year": None, "units": {}, "modes": [], "commodities": {}, "zones": [], "routes": []})
    write_web("citizens.json", {**common, "vintage": None, "year": None, "figures": {}, "rows": {}, "groups": {}, "national": {}, "cities": {}})
    write_web("districts.json", {**common, "vintage": None, "year": None, "rule": {}, "catalog": [], "industries": {}, "national": {}, "cities": {}, "counties": {}})
    write_web("disasters.json", {**common, "vintage": None, "events": []})

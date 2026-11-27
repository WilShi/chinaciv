"""Natural Earth major populated places fitted to the shared China hex grid."""

from __future__ import annotations

import math

from ..china import ABBR, YIELD_KEYS, empty_econ, ranks
from ..china_mapping import CITY_NAMES_ZH, PROVINCE_BY_ID, PROVINCES
from ..core.geo import MapProjection, Shape, ShapeIndex
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web

REQUIRES = ["_world", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"]
PRODUCES = ["cities.json", "nation.json"]
CITY_LIMIT = 80
RANK_KEYS = ["population", "gdp", "gdp_per_capita", "growth", *YIELD_KEYS]


def nearest_land(grid, owner, cell, x, y, state=-1, taken=None):
    taken = taken or set()
    candidates = []
    for c, o in enumerate(owner):
        if o < 0 or c in taken:
            continue
        cx, cy = grid.center(*grid.col_row(c))
        candidates.append(((o != state, math.hypot(cx - x, cy - y), c), c))
    return min(candidates)[1] if candidates else -1


def add_peers(cities):
    for i, city in enumerate(cities):
        peers = sorted((abs(math.log(other["population"] / city["population"])), j) for j, other in enumerate(cities) if i != j)
        city["peers"] = [cities[j]["id"] for _, j in peers[:5]]


def build():
    world = load_interim("_world")
    source = load_interim("natural_earth_cities")
    proj = MapProjection(**world["projection"])
    grid = HexGrid(**world["grid"])
    owner = world["owner"]
    state_by_id = {fips: i for i, fips in enumerate(world["states"])}
    geography = {g["id"]: g for g in world["geography"]}
    shape_index = ShapeIndex([Shape(g["main"]) for g in world["geography"] if g["kind"] == "province"])
    geo_ids = [g["id"] for g in world["geography"] if g["kind"] == "province"]

    candidates = {}
    for place in source["places"]:
        p = place["properties"]
        key = (str(p.get("nameascii") or p.get("name")).casefold(), p.get("adm1name"))
        candidates.setdefault(key, place)
    ordered = sorted(candidates.values(), key=lambda place: (
        -place["properties"]["pop_max"], place["properties"].get("scalerank") if place["properties"].get("scalerank") is not None else 99,
        str(place["properties"]["ne_id"]),
    ))
    if len(ordered) < CITY_LIMIT:
        raise ValueError("fewer unique China places than the required city limit")
    cities = []
    taken = set()
    for place in ordered[:CITY_LIMIT]:
        p = place["properties"]
        ne_id = str(p["ne_id"])
        lon, lat = place["coordinates"]
        x, y = proj(lon, lat)
        geo_index = shape_index.locate(x, y)
        province_id = geo_ids[geo_index] if geo_index >= 0 else None
        state = state_by_id.get(province_id, -1)
        cell = grid.cell_at(x, y)
        if cell < 0 or owner[cell] < 0 or cell in taken or (state >= 0 and owner[cell] != state):
            cell = nearest_land(grid, owner, max(cell, 0), x, y, state, taken)
        if cell < 0:
            raise ValueError(f"no China land cell for Natural Earth place {ne_id}")
        if state < 0 and owner[cell] >= 0:
            state = owner[cell]
            province_id = world["states"][state]
        taken.add(cell)
        name_en = p.get("nameascii") or p.get("name")
        name = CITY_NAMES_ZH.get(ne_id, name_en)
        province = PROVINCE_BY_ID.get(province_id)
        cities.append({
            "id": f"ne-{ne_id}", "ne_id": p["ne_id"], "name": name, "name_en": name_en, "aliases": [name, name_en, p.get("name")],
            "full": f"Natural Earth 人口聚居地 · {name_en}" + (f" · {province[3]}" if province else ""),
            "states": [ABBR[province_id]] if province_id else [], "metro": None, "place_type": "Natural Earth populated place",
            "capital": ne_id == "1159151595", "x": round(x, 1), "y": round(y, 1), "cell": cell,
            **empty_econ(p["pop_max"]), "population_source": "Natural Earth pop_max", "population_vintage": "varying vintages; not an official current-year statistic",
            "population_min": p.get("pop_min"), "scalerank": p.get("scalerank"), "feature_class": p.get("featurecla"),
            "coordinates": [lon, lat], "province_id": province_id, "source_properties": p, "source_ids": ["natural_earth_cities"],
            "counties": [], "footprint": [cell], "pop_series": None,
        })
    cities.sort(key=lambda c: -c["population"])
    ranks(cities, RANK_KEYS)
    add_peers(cities)
    write_web("cities.json", cities)

    gdp = load_interim("wikipedia_gdp")["values"]
    pop = load_interim("wikipedia_population")["values"]
    gdp_total = sum(v for v in gdp.values() if v is not None)
    pop_total = sum(v for v in pop.values() if v is not None)
    nation = empty_econ(pop_total, gdp_total, 2024)
    nation["yields"]["gold"] = gdp_total
    nation["population_year"] = 2020
    write_web("nation.json", {
        "country": "CN", "phase": "Phase 3 · 资源、交通与物理事件", "vintage": "2020 年人口普查；Natural Earth 城市估计（年份不一）", "year": 2024,
        "gdp_vintage": "2024(r)，百万 CNY；Wikipedia 二手汇编，原始发布为国家统计局（NBS）",
        "nation": nation,
        "yields": [
            {"key": "food", "icon": "y-food", "emoji": "🌾", "label": "粮食", "color": "#7fbf3f", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
            {"key": "production", "icon": "y-production", "emoji": "⚙️", "label": "生产", "color": "#d98a4a", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
            {"key": "gold", "icon": "y-gold", "emoji": "💰", "label": "GDP", "color": "#e3b23c", "unit": "million_cny", "description": "2024 年修订 GDP，百万 CNY；国家值为 31 个大陆省级单元合计，不含缺失的港澳台。"},
            {"key": "science", "icon": "y-science", "emoji": "🔬", "label": "科技", "color": "#6aaed6", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
            {"key": "culture", "icon": "y-culture", "emoji": "🎭", "label": "文化", "color": "#c27ba0", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
        ],
        "industries": {}, "units": {"gdp": "million CNY", "population": "people"},
        "coverage": {"mainland_provinces": 31, "map_provinces": 34, "selected_cities": len(cities), "available_china_places": source["available_china_places"]},
        "map_notice": "技术演示；DataV 几何不是官方测绘边界。公开生产部署须使用经批准的标准地图并完成适用的中国地图审核/合规程序。",
        "data_gaps": ["县级、港口、货运 OD、页岩、军事、奇观、公民与城区完整数据尚未接入", "WRI/MRDS 仅为筛选记录；CAAC 只连接审核通过的机场", "不计算 2024 GDP / 2020 人口的跨年份人均指标"],
    })
    print(f"    {len(cities)} cities; nation totals explicitly cover 31 mainland provinces")

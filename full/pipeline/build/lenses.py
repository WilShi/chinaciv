"""Province GDP, census population and selected-city estimate lenses."""

import math

from ..core.store import load_interim, load_web, write_web

REQUIRES = ["_world", "cities.json", "wikipedia_gdp", "wikipedia_population"]
PRODUCES = ["lenses.json"]


def domain(values, log=False):
    vals = sorted(v for v in values if v is not None and (v > 0 or not log))
    lo, hi = vals[int(0.02 * (len(vals) - 1))], vals[int(0.98 * (len(vals) - 1))]
    if hi <= lo:
        hi = vals[-1]
    return [lo, hi] if hi > lo else [max(1, lo - 1), lo + 1]


def build():
    world = load_interim("_world")
    owner = world["owner"]
    gdp = load_interim("wikipedia_gdp")["values"]
    pop = load_interim("wikipedia_population")["values"]
    cities = load_web("cities.json")
    city_totals = {}
    for city in cities:
        if city.get("province_id"):
            city_totals[city["province_id"]] = city_totals.get(city["province_id"], 0) + city["population"]
    series = {
        "gdp": [gdp.get(world["states"][o]) if o >= 0 else None for o in owner],
        "population": [pop.get(world["states"][o]) if o >= 0 else None for o in owner],
        "city_population": [city_totals.get(world["states"][o]) if o >= 0 else None for o in owner],
    }
    definitions = [
        ("gdp", "economy", "省级 GDP · 2024 修订", "y-gold", "💰", "百万 CNY", "wikipedia_gdp",
         "31 个大陆省级单元的 2024(r) 名义 GDP，单位百万 CNY；港澳台为 null。颜色按六边形值域显示，不是增长率。"),
        ("population", "people", "省级人口 · 2020 普查", "l-people", "👥", "人", "wikipedia_population",
         "31 个大陆省级单元的 2020 年普查人口；港澳台为 null。不与 2024 GDP 混合计算人均值。"),
        ("city_population", "cities", "已选主要城市估计人口", "pop", "🏙️", "人（Natural Earth 估计）", "natural_earth_cities",
         "每个省内已选 80 个 Natural Earth 主要聚居地的 pop_max 合计；仅是筛选子集，不是全省城市人口，没有已选城市的省为 null。年份与都市定义不一。"),
    ]
    lenses = []
    for key, group, name, icon, emoji, unit, source, description in definitions:
        vals = series[key]
        lenses.append({
            "id": key, "group": group, "name": name, "icon": icon, "emoji": emoji, "unit": unit, "format": "int",
            "scale": "log" if key != "city_population" else "linear", "domain": domain(vals, key != "city_population"),
            "ramp": ["#30210e", "#675019", "#a77b25", "#d7ae45", "#f3d77b"] if key == "gdp" else ["#152b48", "#28557a", "#438aa0", "#7ec7b2", "#e5f2c2"],
            "higher_is": "neutral", "source": source, "description": description + " 色域取非空六边形的第 2–98 百分位。",
            "note": "灰色 = null / 未覆盖，绝不表示 0。", "values": vals,
        })
    write_web("lenses.json", {
        "vintage": "GDP 2024(r)；人口 2020 普查；Natural Earth 城市估计年份不一",
        "groups": [{"id": "economy", "name": "经济"}, {"id": "people", "name": "人口"}, {"id": "cities", "name": "主要城市"}], "lenses": lenses,
    })

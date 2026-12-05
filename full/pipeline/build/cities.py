"""Natural Earth major populated places fitted to the shared China hex grid."""

from __future__ import annotations

import math

from ..china import ABBR, YIELD_KEYS, empty_econ, ranks
from ..china_mapping import CITY_NAMES_ZH, PROVINCE_BY_ID, PROVINCES
from ..core.geo import MapProjection, Shape, ShapeIndex
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web

from .official import city_official, province_official

REQUIRES = ["_world", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population", "nbs_yearbook_2025", "nbs_census_2020"]
PRODUCES = ["cities.json", "nation.json"]
CITY_LIMIT = 80
REQUIRED_CITIES = {
    "ne-1159151385": {"name_en": "Nanjing", "province_id": "320000", "official_adcode": "320100"},
    "ne-1159149925": {"name_en": "Ningbo", "province_id": "330000", "official_adcode": "330200"},
    "ne-1159151331": {"name_en": "Guangzhou", "province_id": "440000", "official_adcode": "440100"},
    "ne-1159151215": {"name_en": "Shenzhen", "province_id": "440000", "official_adcode": "440300"},
    "ne-1159149797": {"name_en": "Zhanjiang", "province_id": "440000", "official_adcode": None},
    "ne-1159151323": {"name_en": "Nanning", "province_id": "450000", "official_adcode": "450100"},
    "ne-1159139657": {"name_en": "Hechi", "province_id": "450000", "official_adcode": None},
    "ne-1159146879": {"name_en": "Liuzhou", "province_id": "450000", "official_adcode": None},
    "ne-1159146977": {"name_en": "Haikou", "province_id": "460000", "official_adcode": "460100"},
    "ne-1159151325": {"name_en": "Guiyang", "province_id": "520000", "official_adcode": "520100"},
    "ne-1159151371": {"name_en": "Kunming", "province_id": "530000", "official_adcode": "530100"},
}
RANK_KEYS = ["population", "gdp", "gdp_per_capita", "growth", *YIELD_KEYS]


def select_cities(ordered, limit):
    if len(ordered) < limit:
        raise ValueError("fewer unique China places than the required city limit")
    required = [place for place in ordered if f'ne-{place["properties"]["ne_id"]}' in REQUIRED_CITIES]
    if len(required) > limit:
        raise ValueError(f"city limit {limit} is below the {len(required)} available required cities")
    selected = []
    non_required_count = 0
    non_required_limit = limit - len(required)
    for place in ordered:
        is_required = f'ne-{place["properties"]["ne_id"]}' in REQUIRED_CITIES
        if is_required:
            selected.append(place)
        elif non_required_count < non_required_limit:
            selected.append(place)
            non_required_count += 1
        if len(selected) == limit:
            break
    return selected


def validate_required_cities(cities):
    for city_id, required in REQUIRED_CITIES.items():
        rows = [city for city in cities if city["id"] == city_id]
        if len(rows) != 1:
            raise ValueError(f"required city {city_id} must occur exactly once, got {len(rows)}")
        city = rows[0]
        official = city.get("official_city") or {}
        for key, expected in (("name_en", required["name_en"]), ("province_id", required["province_id"])):
            if city.get(key) != expected:
                raise ValueError(f"required city {city_id} {key} mismatch: {city.get(key)!r} != {expected!r}")
        if official.get("adcode") != required["official_adcode"]:
            raise ValueError(f"required city {city_id} official adcode mismatch: {official.get('adcode')!r}")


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
    yearbook = load_interim("nbs_yearbook_2025")
    census = load_interim("nbs_census_2020")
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
    selected = select_cities(ordered, CITY_LIMIT)
    cities = []
    taken = set()
    for place in selected:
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
        official_city = city_official(yearbook["tables"]["C25-02"], f"ne-{ne_id}")
        province = PROVINCE_BY_ID.get(province_id)
        cities.append({
            "id": f"ne-{ne_id}", "ne_id": p["ne_id"], "name": name, "name_en": name_en, "aliases": [name, name_en, p.get("name")],
            "full": f"Natural Earth 人口聚居地 · {name_en}" + (f" · {province[3]}" if province else ""),
            "states": [ABBR[province_id]] if province_id else [], "metro": None, "place_type": "Natural Earth populated place",
            "capital": ne_id == "1159151595", "x": round(x, 1), "y": round(y, 1), "cell": cell,
            **empty_econ(p["pop_max"]), "population_source": "Natural Earth pop_max", "population_vintage": "varying vintages; not an official current-year statistic",
            "population_min": p.get("pop_min"), "scalerank": p.get("scalerank"), "feature_class": p.get("featurecla"),
            "coordinates": [lon, lat], "province_id": province_id, "source_properties": p, "source_ids": ["natural_earth_cities"] + (["nbs_yearbook_2025"] if official_city else []),
            "official_city": official_city,
            "counties": [], "footprint": [cell], "pop_series": None,
        })
    cities.sort(key=lambda c: -c["population"])
    validate_required_cities(cities)
    ranks(cities, RANK_KEYS)
    add_peers(cities)
    write_web("cities.json", cities)

    gdp = load_interim("wikipedia_gdp")["values"]
    pop = load_interim("wikipedia_population")["values"]
    gdp_total = sum(v for v in gdp.values() if v is not None)
    pop_total = sum(v for v in pop.values() if v is not None)
    nation = empty_econ(pop_total, gdp_total, 2024)
    official_nation = province_official(yearbook, census, "000000")
    employment = official_nation["employment_2024"]
    nation["yields"]["gold"] = gdp_total
    nation["yields"]["food"] = employment["counts"]["employment_primary"]
    nation["yields"]["production"] = employment["counts"]["employment_secondary"]
    nation["population_year"] = 2020
    nbs_gdp_total = round(sum(row["values"]["nbs_gdp_100m_cny"] for key, row in yearbook["tables"]["C03-09"]["values"].items() if key != "000000") * 100)
    write_web("nation.json", {
        "country": "CN", "phase": "Phase 5E · 全国333地级与2819/2842县级几何（23个真实缺口）", "vintage": "NBS 2025 年鉴（2024 参考期）；2020 人口普查；MOE 2026 高校名单；双一流 2022；MCA 2023 区划代码；ESA WorldCover 2021 v200；Natural Earth 城市估计（年份不一）", "year": 2024,
        "gdp_vintage": "2024(r)，百万 CNY；Wikipedia 二手汇编。NBS 年鉴 2024 总量在独立 official.nbs_yearbook_2024 字段，绝不互相替换。",
        "nation": nation,
        "official": {**official_nation, "nbs_yearbook_2024_sum_31_provinces": nbs_gdp_total, "note": "NBS 年鉴与 Wikipedia 修订 GDP 分列；全国就业/收入/货运等采用表内全国控制行。省级合计不替代全国发布值。"},
        "yields": [
            {"key": "food", "icon": "y-food", "emoji": "🌾", "label": "第一产业就业", "color": "#7fbf3f", "unit": "workers", "description": "NBS 2024 年底第一产业就业人员，人；不是美国行业交叉表或县级就业。"},
            {"key": "production", "icon": "y-production", "emoji": "⚙️", "label": "第二产业就业", "color": "#d98a4a", "unit": "workers", "description": "NBS 2024 年底第二产业就业人员，人；不等于企业地点岗位或当前城市就业。"},
            {"key": "gold", "icon": "y-gold", "emoji": "💰", "label": "GDP", "color": "#e3b23c", "unit": "million_cny", "description": "2024 年修订 GDP，百万 CNY；国家值为 31 个大陆省级单元合计，不含缺失的港澳台。"},
            {"key": "science", "icon": "y-science", "emoji": "🔬", "label": "科技", "color": "#6aaed6", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
            {"key": "culture", "icon": "y-culture", "emoji": "🎭", "label": "文化", "color": "#c27ba0", "unit": "workers", "description": "尚无中国行业就业数据；保持 null。"},
        ],
        "industries": {}, "units": {"gdp": "million CNY", "population": "people"},
        "coverage": {"mainland_provinces": 31, "map_provinces": 34, "selected_cities": len(cities), "available_china_places": source["available_china_places"], "official_city_joins": sum(c["official_city"] is not None for c in cities), "official_city_source_rows": len(yearbook["tables"]["C25-02"]["values"])},
        "map_notice": "技术演示；DataV 几何不是官方测绘边界。公开生产部署须使用经批准的标准地图并完成适用的中国地图审核/合规程序。",
        "data_gaps": ["全国县级统计、货运 OD、页岩、军事、公民与城区完整数据尚未接入；Phase 5E 保留MCA 2023全国333/333地级几何，县级达到2819/2842，23个新 adcode 因缺少可核验 DataV 真实几何而保持缺口；Phase 5W 土地覆盖仅北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南，在既有分批样本基础上真实扩展，仍不是全国覆盖", "WRI/MRDS 仅为筛选记录；CAAC 只连接审核通过的机场；高校点位为城市中心示意，非校园坐标", "不计算 2024 GDP / 2020 人口的跨年份人均指标"],
    })
    print(f"    {len(cities)} cities; nation totals explicitly cover 31 mainland provinces")

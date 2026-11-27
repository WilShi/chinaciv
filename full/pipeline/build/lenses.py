"""Full-grid province, elevation, water-depth, relief and city-estimate lenses."""

from ..core.store import load_interim, load_web, write_web

REQUIRES = ["_world", "cities.json", "wikipedia_gdp", "wikipedia_population", "disasters.json"]
PRODUCES = ["lenses.json"]


def domain(values, log=False):
    vals = sorted(v for v in values if v is not None and (v > 0 or not log))
    if not vals:
        raise ValueError("a lens cannot have an empty domain")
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
    disasters = load_web("disasters.json")
    event_cells = {int(cell) for cell in disasters["summary"]["cell_counts"]}
    series = {
        "gdp": [gdp.get(world["states"][o]) if o >= 0 else None for o in owner],
        "population": [pop.get(world["states"][o]) if o >= 0 else None for o in owner],
        "city_population": [city_totals.get(world["states"][o]) if o >= 0 else None for o in owner],
        "elevation": [world["elev"][i] if o >= 0 else None for i, o in enumerate(owner)],
        "water_depth": [world["elev"][i] if o < 0 else None for i, o in enumerate(owner)],
        "relief": [world["relief"][i] if o >= 0 else None for i, o in enumerate(owner)],
        "earthquakes": [0 if covered or i in event_cells else None for i, covered in enumerate(world["china_mask"])],
    }
    for cell, count in disasters["summary"]["cell_counts"].items():
        series["earthquakes"][int(cell)] = count
    definitions = [
        ("gdp", "economy", "省级 GDP · 2024 修订", "y-gold", "💰", "百万 CNY", "wikipedia_gdp", "log", "int",
         ["#30210e", "#675019", "#a77b25", "#d7ae45", "#f3d77b"],
         "31 个大陆省级单元的 2024(r) 名义 GDP，单位百万 CNY；港澳台与水面为 null。颜色不是增长率。"),
        ("population", "people", "省级人口 · 2020 普查", "l-people", "👥", "人", "wikipedia_population", "log", "int",
         ["#152b48", "#28557a", "#438aa0", "#7ec7b2", "#e5f2c2"],
         "31 个大陆省级单元的 2020 年普查人口；港澳台与水面为 null。不与 2024 GDP 混合计算人均值。"),
        ("city_population", "cities", "已选主要城市估计人口", "pop", "🏙️", "人（Natural Earth 估计）", "natural_earth_cities", "linear", "int",
         ["#1b283d", "#3c547c", "#5b91a9", "#a6cbb1", "#f2dfa0"],
         "每省入选 80 个 Natural Earth 聚居地的 pop_max 合计；仅是筛选子集，不是全省城市人口，无入选城市的省与水面为 null。"),
        ("elevation", "physical", "地表高程 · ETOPO1", "terrain", "⛰️", "米", "etopo_china", "linear", "int",
         ["#173f35", "#4c7b48", "#a18c52", "#8b6c57", "#e4e8e8"],
         "每个陆地六边形内 ETOPO1 中国窗口 stride 5 高程样本的平均值，单位米。约 9 km 源采样支持区域示意，不是峰顶或法定高程。"),
        ("water_depth", "physical", "水深 · ETOPO1", "r-hydro", "💧", "米（海平面以下）", "etopo_china", "linear", "int",
         ["#acdbe8", "#4b9bb5", "#28658b", "#163d65", "#091c38"],
         "水面六边形内 ETOPO1 负高程样本的平均值，负值表示海平面以下。无样本、陆地均为 null；不是实测航海水深。"),
        ("relief", "physical", "地形起伏 · ETOPO1", "terrain", "⛰️", "地形类别", "etopo_china", "linear", "category",
         ["#77915b", "#a68c55", "#795f50", "#e1e6e8"],
         "由 ETOPO1 网格内平均高程和标准差分类：平缓 <85 m；丘陵 ≥85 m；山地标准差 ≥260 m 或均值 ≥2300 m；高山均值 ≥2700 m。水面为 null。"),
        ("earthquakes", "events", "记录地震数 · USGS", "l-disasters", "⚠️", "次（M≥4.5，2020–2024）", "usgs_earthquakes", "linear", "int",
         ["#efe3c0", "#e7ad62", "#d5734d", "#a84050", "#4c203a"],
         "中国陆地网格及有目录事件的近海网格内 USGS 记录地震数，M≥4.5，2020–2024。陆地 0 表示无符合筛选条件的目录事件；无事件的水面为 null。不是灾害声明、损失、死亡或风险等级。"),
    ]
    lenses = []
    for key, group, name, icon, emoji, unit, source, scale, fmt, ramp, description in definitions:
        vals = series[key]
        lens = {
            "id": key, "group": group, "name": name, "icon": icon, "emoji": emoji, "unit": unit, "format": fmt,
            "scale": scale, "domain": domain(vals, scale == "log"), "ramp": ramp, "higher_is": "neutral", "source": source,
            "description": description + (" 色域取非空六边形的第 2–98 百分位。" if fmt != "category" else ""),
            "note": "灰色 = null / 无样本 / 不适用，绝不表示 0。", "scope": "water" if key == "water_depth" else "coverage" if key == "earthquakes" else "land", "values": vals,
        }
        if key == "earthquakes":
            lens["domain"] = [0, max(v for v in vals if v is not None)]
        if key == "relief":
            lens["domain"] = [0, 3]
            lens["categories"] = [
                {"id": "flat", "name": "平缓", "color": ramp[0]}, {"id": "hills", "name": "丘陵", "color": ramp[1]},
                {"id": "mountains", "name": "山地", "color": ramp[2]}, {"id": "alpine", "name": "高山", "color": ramp[3]},
            ]
        lenses.append(lens)
    write_web("lenses.json", {
        "vintage": "GDP 2024(r)；人口 2020 普查；ETOPO1 缓存快照；Natural Earth 城市估计年份不一",
        "groups": [{"id": "economy", "name": "经济"}, {"id": "people", "name": "人口"}, {"id": "cities", "name": "主要城市"}, {"id": "physical", "name": "自然地理"}, {"id": "events", "name": "物理事件"}],
        "lenses": lenses,
    })

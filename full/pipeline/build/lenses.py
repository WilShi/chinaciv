"""Full-grid province, elevation, water-depth, relief and city-estimate lenses."""

from ..core.store import load_interim, load_web, write_web

REQUIRES = ["_world", "cities.json", "states.json", "wikipedia_gdp", "wikipedia_population", "disasters.json"]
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
    states = {state["fips"]: state for state in load_web("states.json")}
    city_totals = {}
    for city in cities:
        if city.get("province_id"):
            city_totals[city["province_id"]] = city_totals.get(city["province_id"], 0) + city["population"]
    disasters = load_web("disasters.json")
    event_cells = {int(cell) for cell in disasters["summary"]["cell_counts"]}
    def pick(state, *keys):
        value = state
        for key in keys:
            if value is None:
                return None
            value = value.get(key)
        return value

    def official_series(accessor):
        values = {fips: accessor(state) for fips, state in states.items()}
        return [values.get(world["states"][o]) if o >= 0 else None for o in owner]

    series = {
        "gdp": [gdp.get(world["states"][o]) if o >= 0 else None for o in owner],
        "population": [pop.get(world["states"][o]) if o >= 0 else None for o in owner],
        "city_population": [city_totals.get(world["states"][o]) if o >= 0 else None for o in owner],
        "elevation": [world["elev"][i] if o >= 0 else None for i, o in enumerate(owner)],
        "water_depth": [world["elev"][i] if o < 0 else None for i, o in enumerate(owner)],
        "relief": [world["relief"][i] if o >= 0 else None for i, o in enumerate(owner)],
        "nbs_gdp_2024": official_series(lambda s: pick(s, "nbs_yearbook_2024")),
        "year_end_population_2024": official_series(lambda s: pick(s, "year_end_population_2024")),
        "disposable_income_2024": official_series(lambda s: pick(s, "disposable_income_2024")),
        "employment_tertiary_share_2024": official_series(lambda s: pick(s, "employment_2024", "shares", "employment_tertiary")),
        "age_60_plus_share_2020": official_series(lambda s: pick(s, "census_2020", "age", "shares", "age_60_plus")),
        "college_plus_share_2020": official_series(lambda s: pick(s, "census_2020", "education", "college_plus_share")),
        "migration_outside_share_2020": official_series(lambda s: pick(s, "census_2020", "migration", "shares", "outside_province")),
        "rd_expenditure_2024": official_series(lambda s: pick(s, "rd_2024", "expenditure_million_cny")),
        "students_2024": official_series(lambda s: pick(s, "students_2024")),
        "health_technicians_2024": official_series(lambda s: pick(s, "health_2024", "technicians_per_1000")),
        "public_libraries_2024": official_series(lambda s: pick(s, "culture_2024", "public_libraries")),
        "freight_2024": official_series(lambda s: pick(s, "freight_2024", "volume_10k_tonnes")),
        "landcover_tree_share": list(world["pct"]["forest"]),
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
        ("nbs_gdp_2024", "economy", "NBS 年鉴 GDP · 2024", "y-gold", "💰", "百万 CNY", "nbs_yearbook_2025", "log", "int",
         ["#26352b", "#496446", "#7f8b4d", "#c1a85b", "#f0d48a"],
         "国家统计局《中国统计年鉴2025》3-9 地区生产总值，当年价格，亿元×100 为百万 CNY。与 Wikipedia 2024(r) 修订序列独立，不互相替换。"),
        ("year_end_population_2024", "people", "年末人口 · NBS 2024", "l-people", "👥", "人", "nbs_yearbook_2025", "log", "int",
         ["#1f3048", "#355873", "#4f7f91", "#86afa4", "#d7e5c5"],
         "NBS 2-5 的 2024 年末人口，万人×10,000。不同于 2020 普查人口；不据此计算跨年人均 GDP 或增长率。"),
        ("disposable_income_2024", "prosperity", "居民人均可支配收入 · 2024", "l-income", "💵", "CNY/人/年", "nbs_yearbook_2025", "linear", "int",
         ["#293035", "#3f595b", "#628b7c", "#a0b78b", "#e3ddb0"],
         "NBS 6-18 全体居民人均可支配收入，元/人/年；不是家庭收入中位数，不提供房价、租金或贫困推断。"),
        ("employment_tertiary_share_2024", "work", "第三产业就业构成 · 2024", "y-production", "⚙️", "占就业人员比例", "nbs_yearbook_2025", "linear", "pct",
         ["#382a20", "#66503a", "#96784e", "#c5a56c", "#e6d6a6"],
         "NBS 4-3 年末第三产业就业人员÷就业人员总数。源为万人计数，构成比由同年计数计算；部门缺失的省份为 null。"),
        ("age_60_plus_share_2020", "people", "60 岁及以上占比 · 普查 2020", "l-people", "👥", "占普查人口比例", "nbs_census_2020", "linear", "pct",
         ["#25334a", "#4b5b7a", "#807c91", "#b49c9c", "#e3c7ac"],
         "2020 普查全数表 1-5，60 岁及以上各年龄带合计÷全部年龄带。仅完整双核验省份有值；不是城市中位年龄。"),
        ("college_plus_share_2020", "knowledge", "大专及以上占比 · 普查 2020", "y-science", "🎓", "占 3 岁及以上人口比例", "nbs_census_2020", "linear", "pct",
         ["#21304b", "#365c84", "#5787a0", "#8fb5b3", "#d2e3c8"],
         "2020 普查全数表 1-6，大学专科+本科+硕士+博士÷3 岁及以上人口；不是学士学位或 25 岁以上口径。"),
        ("migration_outside_share_2020", "people", "登记地在省外占比 · 普查 2020", "l-people", "🧭", "占人户分离人口比例", "nbs_census_2020", "linear", "pct",
         ["#283248", "#4b5274", "#756c8a", "#aa8e9b", "#e0c4b3"],
         "2020 普查全数表 7-1，户口登记地在省外÷户口登记地在外乡镇街道人口。不是外国出生、出生地或长表迁移样本。"),
        ("rd_expenditure_2024", "knowledge", "规上工业 R&D 经费 · 2024", "y-science", "🔬", "百万 CNY", "nbs_yearbook_2025", "log", "float",
         ["#242c43", "#3e4e77", "#616f9a", "#9b99b7", "#d9c9d4"],
         "NBS 20-7 规模以上工业企业 R&D 经费，万元÷100 为百万 CNY；不是全社会或高校研发。"),
        ("students_2024", "knowledge", "本专科在校生 · 2024", "y-science", "🎓", "人", "nbs_yearbook_2025", "log", "int",
         ["#26364a", "#3d6173", "#608b8c", "#9ab8a2", "#dbe5bd"],
         "NBS 21-14 普通、职业本专科在校生总数，人；不是招生、毕业生或研发人员。未核验省份为 null。"),
        ("health_technicians_2024", "prosperity", "每千人口卫生技术人员 · 2024", "l-health", "⚕️", "人/千人", "nbs_yearbook_2025", "linear", "float",
         ["#2d3440", "#485e68", "#6d8985", "#a3b9a1", "#dce4c4"],
         "NBS 22-3 地区表每千人口卫生技术人员；是健康资源，不是健康状况、医保或幸福感。"),
        ("public_libraries_2024", "culture", "公共图书馆 · 2024", "y-culture", "📚", "个", "nbs_yearbook_2025", "log", "int",
         ["#3d2941", "#674467", "#906c83", "#c095a1", "#e6c9bd"],
         "NBS 23-25 公共图书馆机构数，个；不是访问人次、信仰或文化福祉指数。"),
        ("freight_2024", "commerce", "货运量 · 2024", "i-transportation", "🚚", "万吨", "nbs_yearbook_2025", "log", "int",
         ["#28353e", "#3f5963", "#5f7f83", "#94aaa0", "#d1d7b5"],
         "NBS 16-13 分地区货运总量，万吨；不是 OD 流、贸易额或观测路径。不分地区行不归入任何省。"),
        ("landcover_tree_share", "physical", "树木覆盖 · 京津冀沪苏浙皖闽粤桂琼豫鄂湘赣鲁渝蜀黔滇 · ESA 2021", "terrain", "🌳", "有效抽样中树木覆盖比例", "worldcover_2021", "linear", "pct",
         ["#25372b", "#365c3b", "#4f7f48", "#77a85e", "#c0d99a"],
         f"ESA WorldCover 2021 v200 类别10，仅在北京/天津/河北/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南省级多边形内按250 m规则抽取10 m源像素并归入现有25 km六边形。{sum(v is not None for v in world['pct']['forest'])}个具有效样本的网格有值，其余为null；0仅表示覆盖网格中没有抽到类别10。Phase 5V新增天津完整2个源polygon与河北完整4个源polygon，三个新增扩展层COG为N39E111/N42E114/N42E117，保留此前十六个批次及北京/云南扩展层对象；海南既有未发布tile继续不计覆盖。抽样比例是面积近似，不是森林亚类、法定面积或全国覆盖。"),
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
            "note": "灰色 = null / 无样本 / 不适用，绝不表示 0。", "scope": "water" if key == "water_depth" else "coverage" if key in {"earthquakes", "landcover_tree_share"} else "land", "values": vals,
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
        "vintage": "NBS 2025 年鉴（2024 参考期）；2020 普查；Wikipedia GDP 2024(r)；人口 2020；ETOPO1/Natural Earth；USGS 2020–2024；ESA WorldCover 2021 北京/天津/河北/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南",
        "groups": [{"id": "economy", "name": "经济"}, {"id": "people", "name": "人口"}, {"id": "cities", "name": "主要城市"}, {"id": "prosperity", "name": "民生"}, {"id": "work", "name": "就业"}, {"id": "knowledge", "name": "教育科研"}, {"id": "culture", "name": "文化设施"}, {"id": "commerce", "name": "货运"}, {"id": "physical", "name": "自然地理"}, {"id": "events", "name": "物理事件"}],
        "lenses": lenses,
    })

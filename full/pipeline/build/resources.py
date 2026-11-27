"""Selected WRI power facilities and USGS MRDS mineral-deposit records."""

from collections import Counter

from ..china import ABBR
from ..core.geo import MapProjection
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web
from .spatial import load_source, place_point, province_shapes

REQUIRES = ["_world", "wri_power", "usgs_mrds"]
PRODUCES = ["resources.json"]
WRI_DISPLAY_MIN_MW = 500
FUEL = {
    "Coal": ("coal_plant", "燃煤电厂", "🏭", "r-coal_plant", "#5a5a5a"),
    "Gas": ("gas_plant", "燃气电厂", "⚡", "r-gas_plant", "#f08a24"),
    "Hydro": ("hydro", "水电站", "💧", "r-hydro", "#3fa7d6"),
    "Nuclear": ("nuclear", "核电厂", "☢️", "r-nuclear", "#e8d44d"),
    "Wind": ("wind", "风电场", "🌬️", "r-wind", "#9fd8cb"),
    "Solar": ("solar", "太阳能电站", "☀️", "r-solar", "#ffc93c"),
    "Geothermal": ("geothermal", "地热电站", "♨", "r-geothermal", "#d9534f"),
    "Oil": ("oil_plant", "燃油电厂", "🛢️", "r-gas_plant", "#704c35"),
    "Biomass": ("biomass_plant", "生物质电厂", "🌾", "y-production", "#79a64a"),
    "Waste": ("waste_plant", "废弃物发电厂", "♻️", "y-production", "#6a9a70"),
    "Petcoke": ("petcoke_plant", "石油焦电厂", "🏭", "r-coal_plant", "#625950"),
    "Cogeneration": ("cogeneration_plant", "热电联产", "⚡", "r-gas_plant", "#e49a54"),
    "Storage": ("battery", "储能设施（WRI 覆盖不可靠）", "🔋", "r-battery", "#7bc96f"),
    "Wave": ("wave_plant", "海洋能电站", "🌊", "r-hydro", "#4f9ad6"),
    "Other": ("other_power", "其他电厂", "⚡", "r-gas_plant", "#a89b84"),
}


def resource_type(key, name, emoji, icon, color, source):
    is_power = source == "wri_power"
    return {
        "id": key, "name": name, "category": "energy" if is_power else "mineral", "emoji": emoji, "icon": icon, "color": color,
        "unit": "MW" if is_power else None,
        "description": (f"WRI v1.3.0 中国设施；Phase 3 地图只纳入容量 ≥{WRI_DISPLAY_MIN_MW} MW 的该燃料记录。容量不是发电量，缺失为 null。"
                        "燃料/位置可能为估计，燃料与运行现状未由中国官方核验；汇总仅表示所选映射记录。")
        if is_power else "USGS MRDS 中国矿床/地点记录；不是运营矿山或产量。没有可加的产量指标，value 永远为 null；数量只表示记录数。",
        "source": source, "min_value": WRI_DISPLAY_MIN_MW if is_power else None,
    }


def build():
    world = load_interim("_world")
    wri = load_source("wri_power")
    mrds = load_source("usgs_mrds")
    grid = HexGrid(**world["grid"])
    proj = MapProjection(**world["projection"])
    shape_index, geo_ids = province_shapes(world)
    states = {fips: ABBR[fips] for fips in world["states"]}
    items = []
    for plant in wri["plants"]:
        capacity = plant["capacity_mw"]
        if capacity is None or capacity < WRI_DISPLAY_MIN_MW:
            continue
        fuel = FUEL.get(plant["primary_fuel"], FUEL["Other"])
        items.append({
            "id": f"wri-{plant['id']}", "type": fuel[0], "name": plant["name"],
            **place_point(*plant["coordinates"], world, grid, proj, shape_index, geo_ids, states),
            "value": capacity, "detail": None, "cbsa": None,
            "source": "wri_power", "source_facility_id": plant["id"], "primary_fuel": plant["primary_fuel"],
            "capacity_mw": capacity, "capacity_year": plant["year_of_capacity_data"], "commissioning_year": plant["commissioning_year"],
            "owner": plant["owner"], "source_agency": plant["source"], "geolocation_source": plant["geolocation_source"],
            "record_url": plant["record_url"], "generation_gwh": plant["generation_gwh"],
            "estimated_generation_gwh": plant["estimated_generation_gwh"], "generation_data_source": plant["generation_data_source"],
            "estimated_generation_notes": plant["estimated_generation_notes"],
        })
    for item in items:
        years = [int(y) for y, v in item["generation_gwh"].items() if v is not None]
        item["detail"] = "；".join(filter(None, [
            f"装机容量 {item['capacity_mw']:g} MW（容量数据年 {item['capacity_year'] or 'null'}）",
            f"投运年 {item['commissioning_year'] or 'null'}", f"业主 {item['owner'] or 'null'}",
            f"位置来源 {item['geolocation_source'] or 'null'}",
            f"报告发电量 {min(years)}–{max(years)} 年字段（GWh，逐年见数据）" if years else "报告发电量为 null",
            "2013–2017 模型估计 GWh 与报告值分列；均不是当前实时发电",
        ]))
    for deposit in mrds["deposits"]:
        commodities = [x for x in deposit["commodities"] if x]
        items.append({
            "id": f"mrds-{deposit['id']}", "type": "mineral_deposit", "name": deposit["name"],
            **place_point(*deposit["coordinates"], world, grid, proj, shape_index, geo_ids, states),
            "value": None, "detail": "；".join(filter(None, [
                "商品：" + ("、".join(commodities) if commodities else "null"),
                f"开发状态：{deposit['development_status'] or 'null'}", f"地点类型：{deposit['deposit_type'] or 'null'}",
                "MRDS 矿床/地点记录；不是运营矿山，产量与实时状态为 null",
            ])),
            "cbsa": None, "source": "usgs_mrds", "source_deposit_id": deposit["id"], "mrds_id": deposit["mrds_id"],
            "commodities": deposit["commodities"], "development_status": deposit["development_status"],
            "deposit_type": deposit["deposit_type"], "operation_type": deposit["operation_type"],
            "production_size_category": deposit["production_size_category"], "record_url": deposit["record_url"],
        })
    fuel_by_id = {value[0]: value for value in FUEL.values()}
    used_fuels = sorted({item["type"] for item in items if item["source"] == "wri_power"}, key=lambda k: list(fuel_by_id).index(k))
    types = [resource_type(*fuel_by_id[key], "wri_power") for key in used_fuels]
    types.append(resource_type("mineral_deposit", "矿床/地点记录", "◇", "resources", "#b8a26a", "usgs_mrds"))
    items.sort(key=lambda item: (item["source"], -(item["value"] or -1), item["id"]))

    national = {}
    state_summary = {}
    for type_def in types:
        selected = [item for item in items if item["type"] == type_def["id"]]
        values = [item["value"] for item in selected if item["value"] is not None]
        national[type_def["id"]] = {"count": len(selected), "value": sum(values) if values else None, "unit": type_def["unit"]}
    for item in items:
        if not item["state"]:
            continue
        row = state_summary.setdefault(item["state"], {}).setdefault(item["type"], {"count": 0, "value": None, "unit": next(t["unit"] for t in types if t["id"] == item["type"])})
        row["count"] += 1
        if item["value"] is not None:
            row["value"] = (row["value"] or 0) + item["value"]
    write_web("resources.json", {
        "version": 2, "status": "partial_phase_3", "vintage": {"wri": wri["vintage"], "mrds": mrds["vintage"]},
        "sources": ["wri_power", "usgs_mrds"], "selection": {"wri_china_facilities": wri["china_facilities"], "wri_min_capacity_mw": WRI_DISPLAY_MIN_MW, "mrds_china_records": len(mrds["deposits"])},
        "types": types, "items": items,
        "summary": {
            "note": f"只汇总 Phase 3 实际展示的 WRI ≥{WRI_DISPLAY_MIN_MW} MW 设施与 MRDS 矿床记录；不是中国或省级总装机/总产量。WRI 发电量为历史 GWh 字段，MRDS value 永远 null。",
            "national": national, "states": state_summary,
        },
    })
    print(f"    {len(items)} resource records; {sum(i['source']=='wri_power' for i in items)} WRI ≥{WRI_DISPLAY_MIN_MW} MW; {sum(i['source']=='usgs_mrds' for i in items)} MRDS")

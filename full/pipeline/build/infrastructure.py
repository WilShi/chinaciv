"""Natural Earth roads/rail, OurAirports points and conservatively joined CAAC 2024 totals."""

from collections import Counter
import re

from ..china import ABBR
from ..core.geo import MapProjection
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, write_web
from .physical import clip_polyline, river_runs
from .spatial import load_source, place_point, province_shapes

REQUIRES = ["_world", "natural_earth_transport", "ourairports", "caac_2024", "nbs_yearbook_2025"]
PRODUCES = ["infrastructure.json"]

# Reviewed CAAC row name → IATA. Every IATA is checked against OurAirports;
# mismatches are errors, not fuzzy joins. Other joins require unique source
# Chinese name/keyword evidence and both IATA and ICAO.
CAAC_IATA = {
    "上海/浦东": "PVG", "广州/白云": "CAN", "北京/首都": "PEK", "深圳/宝安": "SZX", "成都/天府": "TFU",
    "北京/大兴": "PKX", "上海/虹桥": "SHA", "昆明/长水": "KMG", "西安/咸阳": "XIY", "杭州/萧山": "HGH",
    "重庆/江北": "CKG", "成都/双流": "CTU", "南京/禄口": "NKG", "武汉/天河": "WUH", "厦门/高崎": "XMN",
    "长沙/黄花": "CSX", "青岛/胶东": "TAO", "郑州/新郑": "CGO", "海口/美兰": "HAK", "乌鲁木齐/天山": "URC",
    "贵阳/龙洞堡": "KWE", "哈尔滨/太平": "HRB", "沈阳/桃仙": "SHE", "大连/周水子": "DLC", "济南/遥墙": "TNA",
    "福州/长乐": "FOC", "兰州/中川": "LHW", "南宁/吴圩": "NNG", "太原/武宿": "TYN", "南昌/昌北": "KHN",
    "宁波/栎社": "NGB", "温州/龙湾": "WNZ", "合肥/新桥": "HFE", "天津/滨海": "TSN", "银川/河东": "INC",
    "泉州/晋江": "JJN", "珠海/金湾": "ZUH", "拉萨/贡嘎": "LXA", "西宁/曹家堡": "XNN", "呼和浩特/白塔": "HET",
    "烟台/蓬莱": "YNT", "石家庄/正定": "SJW", "无锡/硕放": "WUX", "常州/奔牛": "CZX", "徐州/观音": "XUZ",
    "桂林/两江": "KWL", "丽江/三义": "LJG", "西双版纳/嘎洒": "JHG", "喀什/徕宁": "KHG", "长春/龙嘉": "CGQ",
}
MILITARY_NAME = re.compile(r"\b(air base|military|army|navy|air force|pla|garrison)\b", re.I)
PORT_ORDER = ["dalian", "yingkou", "qinhuangdao", "tianjin", "yantai", "weihai", "qingdao", "rizhao", "shanghai", "lianyungang", "ningbo_zhoushan", "taizhou", "wenzhou", "fuzhou", "xiamen", "shantou", "shenzhen", "guangzhou", "zhanjiang", "beihai", "fangcheng", "haikou", "basuo"]


def norm(text):
    return "".join(ch.casefold() for ch in str(text or "") if ch.isalnum())


def join_caac(caac_rows, airports):
    """Return OurAirports id → {row, join_method}; ambiguous/unmatched stay out."""
    by_iata = {}
    for airport in airports:
        if airport["iata"]:
            by_iata.setdefault(airport["iata"], []).append(airport)
    result = {}
    unmatched = []
    for row in caac_rows:
        iata = CAAC_IATA.get(row["name"])
        candidates = by_iata.get(iata, []) if iata else []
        if iata and len(candidates) != 1:
            raise ValueError(f"reviewed CAAC IATA is absent/ambiguous in OurAirports: {row['name']} {iata}")
        method = "reviewed_iata" if iata else None
        if not candidates:
            city, _, airport_name = row["name"].partition("/")
            city_n, airport_n = norm(city), norm(airport_name)
            candidates = []
            for airport in airports:
                if not airport["iata"] or not airport["icao"] or airport["type"] == "closed":
                    continue
                text = norm(" ".join(str(airport.get(k) or "") for k in ("name", "keywords", "municipality")))
                if city_n and airport_n and city_n in text and airport_n in text:
                    candidates.append(airport)
            method = "unique_source_chinese_name" if len(candidates) == 1 else None
        if len(candidates) == 1:
            result[candidates[0]["id"]] = {"row": row, "join_method": method, "caac_name": row["name"]}
        else:
            unmatched.append({"id": row["id"], "name": row["name"], "reason": "no unique reviewed IATA/source-name match"})
    return result, unmatched


def transport_links(source, kind, proj, grid, width, height, province_index):
    """Sample/snap source lines to unique neighbouring hex links without crossing gaps."""
    out = {}
    for feature in source[kind]:
        props = feature["properties"]
        for source_line in feature["lines"]:
            line = [proj(lon, lat) for lon, lat in source_line]
            for clipped in clip_polyline(line, width, height):
                for run in river_runs(clipped, province_index):
                    cells = []
                    for point in run:
                        cell = grid.cell_at(*point)
                        if cell >= 0 and (not cells or cells[-1] != cell):
                            cells.append(cell)
                    for a, b in zip(cells, cells[1:]):
                        if a == b or b not in grid.neighbours(a):
                            continue
                        pair = tuple(sorted((a, b)))
                        if kind == "roads":
                            text = str(props.get("type") or "").casefold()
                            cls = 0 if props.get("expressway") or "major highway" in text or "expressway" in text or "beltway" in text else 1
                            name = props.get("name") or props.get("routeraw") or props.get("local") or None
                            if pair not in out or cls < out[pair][0]:
                                out[pair] = [cls, Counter()]
                            out[pair][1][name] += 1
                        else:
                            rank = props.get("scalerank")
                            tier = 0 if rank is not None and rank <= 5 else 1
                            out[pair] = min(out.get(pair, 1), tier)
    if kind == "roads":
        return [[a, b, value[0], value[1].most_common(1)[0][0]] for (a, b), value in sorted(out.items())]
    return [[a, b, tier] for (a, b), tier in sorted(out.items())]


def build():
    world = load_interim("_world")
    transport = load_source("natural_earth_transport")
    our = load_source("ourairports")
    caac = load_source("caac_2024")
    nbs = load_source("nbs_yearbook_2025")
    grid = HexGrid(**world["grid"])
    proj = MapProjection(**world["projection"])
    shape_index, geo_ids = province_shapes(world)
    states = {fips: ABBR[fips] for fips in world["states"]}
    joins, unmatched = join_caac(caac["airports"], our["airports"])
    airports = []
    for source in our["airports"]:
        if source["type"] == "closed" or MILITARY_NAME.search(source["name"]):
            continue
        joined = joins.get(source["id"])
        row = joined["row"] if joined else None
        passengers = row["passengers"] if row else None
        # Presentation only: no FAA hub meaning is imported.
        hub = "L" if passengers is not None and passengers >= 20000000 else "M" if passengers is not None and passengers >= 5000000 else "S" if passengers is not None and passengers > 0 else None
        airports.append({
            "id": f"ourairports-{source['id']}", "ident": source["ident"], "name": source["name"],
            "city": source["municipality"], **place_point(*source["coordinates"], world, grid, proj, shape_index, geo_ids, states),
            "county": None, "cbsa": None, "type": source["type"], "iata": source["iata"], "icao": source["icao"],
            "elevation_ft": source["elevation_ft"], "scheduled_service": source["scheduled_service"],
            "hub": hub, "tier_note": "hub 仅决定地图图形；L/M/S 按已连接 CAAC 2024 旅客总量 2000万/500万展示，不是 FAA 分类" if row else "未连接 CAAC 吞吐量；不推定机场等级",
            "year": 2024 if row else None, "caac_name": joined["caac_name"] if joined else None, "join_method": joined["join_method"] if joined else None,
            "rank": row["rank_passengers"] if row else None,
            "passengers": passengers, "passengers_previous": row["passengers_previous"] if row else None, "passengers_change_pct": row["passengers_change_pct"] if row else None,
            "cargo_tonnes": row["cargo_tonnes"] if row else None, "cargo_previous": row["cargo_previous"] if row else None, "cargo_change_pct": row["cargo_change_pct"] if row else None,
            "movements": row["movements"] if row else None, "movements_previous": row["movements_previous"] if row else None, "movements_change_pct": row["movements_change_pct"] if row else None,
            "source": "ourairports", "statistics_source": "caac_2024" if row else None,
            "home_link": source["home_link"], "wikipedia_link": source["wikipedia_link"],
        })
    airports.sort(key=lambda a: (-(a["passengers"] if a["passengers"] is not None else -1), a["id"]))
    port_values = nbs["tables"]["C16-25"]["values"]
    port_total = port_values["total"]["values"]["coastal_cargo_throughput_10k_tonnes"]
    ports = []
    for list_order, port_id in enumerate(PORT_ORDER, 1):
        row = port_values[port_id]
        value = row["values"]["coastal_cargo_throughput_10k_tonnes"]
        ports.append({
            "id": f"nbs16-25-{port_id}", "name": row["name"], "type": "coastal", "year": 2024,
            "source": "nbs_yearbook_2025", "source_ids": ["nbs_yearbook_2025"], "source_table": "C16-25",
            "rank": None, "list_order": list_order, "tons_10k": value, "tons": value * 10000,
            "foreign": None, "domestic": None, "imports": None, "exports": None,
            "state": None, "province_id": None, "coordinates": None, "x": None, "y": None, "cell": None,
            "location_status": "unavailable_not_reviewed", "point_accuracy": None,
        })
    assert len(ports) == 23 and port_total == 1121779
    port_statistics = {
        "year": 2024, "source_table": "C16-25", "unit": "10,000 metric tonnes",
        "total_10k_tonnes": port_total, "total_tonnes": port_total * 10000,
        "named_ports": len(ports), "reviewed_locations": 0,
        "note": "全国沿海规模以上港口总计为发布控制行，不是23个列出港口求和；吞吐量不是贸易额。坐标未独立审核，全部为 null，不生成地图点位。",
    }
    roads = transport_links(transport, "roads", proj, grid, world["width"], world["height"], shape_index)
    rail = transport_links(transport, "rail", proj, grid, world["width"], world["height"], shape_index)
    write_web("infrastructure.json", {
        "version": 2, "status": "partial_phase_4b",
        "vintage": {"transport": transport["vintage"], "airports": our["vintage"], "caac": caac["vintage"], "ports": nbs["vintage"]},
        "sources": ["natural_earth_transport", "ourairports", "caac_2024", "nbs_yearbook_2025"],
        "rules": {
            "roads": "Natural Earth v5.1.2 道路按 4 km 采样并吸附到相邻六边形中心。expressway/主要公路为 class 0，其余为 class 1；不是 Interstate、导航网络或交通量。",
            "rail": "Natural Earth v5.1.2 铁路按 4 km 采样吸附。scale rank ≤5 为展示 tier 0，其余 tier 1；不是完整、当前铁路网。",
            "airports": "OurAirports 非关闭机场点，排除名称明确为军事基地的记录。海拔只用英尺。CAAC 通过审核 IATA 或唯一源中文名连接；不匹配不猜坐标。",
            "ports": "NBS 16-25 的2024年沿海港口货物吞吐量，23个名称行加全国控制；万吨转换为公吨。点位未独立审核，坐标/网格/省份均为 null，不排名、不生成地图 glyph。",
        },
        "road_classes": [{"id": "expressway", "name": "高速/主要公路（Natural Earth）"}, {"id": "other_road", "name": "其他概化道路"}],
        "rail_tiers": [{"id": "prominent", "name": "较显著铁路（源 scale rank ≤5）"}, {"id": "other_rail", "name": "其他概化铁路"}],
        "hubs": {"L": "CAAC 旅客 ≥2000万（展示）", "M": "CAAC 旅客 ≥500万（展示）", "S": "CAAC 旅客 >0（展示）", "N": "无已连接 CAAC 数据"},
        "roads": roads, "rail": rail, "ports": ports, "ports_status": "throughput_only_locations_unavailable", "port_statistics": port_statistics, "airports": airports,
        "caac": {"title": caac["title"], "period": caac["period"], "source_rows": len(caac["airports"]), "joined": len(joins), "unmatched": unmatched, "published_total": caac["total"], "notes": caac["notes"], "units": caac["units"]},
    })
    print(f"    roads {len(roads)}, rail {len(rail)}, airports {len(airports)}, ports {len(ports)} throughput-only, CAAC joined {len(joins)}/{len(caac['airports'])}")

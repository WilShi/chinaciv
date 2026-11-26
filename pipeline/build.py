import hashlib
import json
import math
from pathlib import Path

from .economy import GDP_URL, POP_URL, read_economy, write_economy_csv
from .geo import geometry_bbox, hex_centres, point_in_geometry, project, project_geometry, round_geometry
from .mapping import CITY_NAMES_ZH, PROVINCE_BY_ID, PROVINCES
from .paths import INTERIM, RAW, WEB_DATA

DATAV_URL = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json"
CITIES_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson"
SOURCE_FILES = {
    "datav-provinces": "china_provinces.geojson",
    "natural-earth-cities": "natural_earth_cities.geojson",
    "wikipedia-gdp": "List_of_Chinese_administrative_divisions_by_GDP.html",
    "wikipedia-population": "List_of_Chinese_administrative_divisions_by_population.html",
}


def load_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True) + "\n"
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(payload, encoding="utf-8")
    temporary.replace(path)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def source_catalog(raw_dir):
    definitions = [
        ("datav-provinces", "中国省级边界数据", "阿里云 DataV.GeoAtlas", DATAV_URL,
         "技术演示用边界几何；不是官方测绘边界。34 个省级命名要素及 100000_JD 南海边界图层。",
         "缓存文件；原文件未标注单一数据年份。"),
        ("natural-earth-cities", "Natural Earth 1:10m 人口聚居地", "Natural Earth", CITIES_URL,
         "公共领域。pop_max 为 Natural Earth 估计人口，都市定义与年份不一，不是 2026 年官方城市人口。",
         "Natural Earth 多版本混合；不作统一年份声明。"),
        ("wikipedia-gdp", "中国行政区划 GDP 历史表", "Wikipedia 二手汇编；原始发布为国家统计局（NBS）", GDP_URL,
         "仅使用 read_html 表索引 3 的 2024(r) 列，单位百万人民币。Wikipedia 不是国家统计局 API。",
         "2024 年修订值（r）；不采用 2025(p) 临时值。"),
        ("wikipedia-population", "中国行政区划人口历史表", "Wikipedia 二手汇编；2020 年人口普查", POP_URL,
         "仅使用 read_html 表索引 5 的 2020 [6] 列。GDP 与人口年份不同，不据此计算人均 GDP。",
         "2020 年人口普查。"),
    ]
    sources = []
    for source_id, title, publisher, url, caveat, vintage in definitions:
        path = raw_dir / SOURCE_FILES[source_id]
        sources.append({
            "id": source_id, "title": title, "publisher": publisher, "url": url,
            "rawFile": f"data/raw/{SOURCE_FILES[source_id]}", "caveat": caveat, "vintage": vintage,
            "retrievalProvenance": {
                "mode": "task-supplied offline cache", "originalUrl": url,
                "sha256": sha256(path), "retrievedAt": None,
            },
        })
    return sources


def build_sources(raw_dir):
    sources = source_catalog(raw_dir)
    return {
        "schemaVersion": 1,
        "sourceIds": [source["id"] for source in sources],
        "units": {"sourceFiles": "bytes and SHA-256 in provenance", "derivedCoordinates": "kilometres"},
        "vintages": {source["id"]: source["vintage"] for source in sources},
        "sources": sources,
        "methodology": {
            "projection": "Albers equal-area conic, WGS84-like spherical radius 6371.0088 km; central meridian 105°E, origin 35°N, standard parallels 25°N and 47°N.",
            "geometry": "All source features, polygons, rings and vertices are retained. Projected coordinates are rounded to 0.01 km. Polygons wholly south of 18°N and 100000_JD render in a separate inset.",
            "hexes": "Offline pointy-top hex-centroid grid. Nominal size is centre-to-vertex radius in projected kilometres; row spacing 1.5r, column spacing sqrt(3)r, nominal cell area 3sqrt(3)r²/2. Centres use point-in-polygon; cells are not clipped and do not measure exact provincial area.",
            "cities": "Filter adm0name=China, deduplicate by source name and admin-1 name, sort by pop_max descending then scalerank and Natural Earth ID, retain the top N. Chinese labels use an explicit Natural Earth ID mapping; other labels retain source names.",
            "economy": "One reviewed English-name/DataV adcode/Chinese-name mapping. Exactly 31 mainland divisions receive values; Hong Kong, Macau and Taiwan remain null. No cross-vintage per-capita calculation.",
            "inspiration": "Original implementation inspired by USACIV (Andrej Karpathy, MIT license); no game simulation or real-time claims.",
        },
    }


def split_geometry(feature):
    main, inset = [], []
    is_boundary = str(feature["properties"].get("adcode")) == "100000_JD"
    for polygon in feature["geometry"]["coordinates"] if feature["geometry"]["type"] == "MultiPolygon" else [feature["geometry"]["coordinates"]]:
        southern = max(point[1] for point in polygon[0]) < 18.0
        target = inset if is_boundary or southern else main
        target.append(polygon)
    geometry = {"type": "MultiPolygon", "coordinates": main}
    inset_geometry = {"type": "MultiPolygon", "coordinates": inset}
    return geometry, inset_geometry


def build_provinces(raw_dir, economy):
    source = load_json(raw_dir / "china_provinces.geojson")
    by_id = {str(feature["properties"].get("adcode")): feature for feature in source["features"]}
    expected = set(PROVINCE_BY_ID) | {"100000_JD"}
    if len(source["features"]) != 35 or set(by_id) != expected:
        raise ValueError("DataV feature inventory differs from the reviewed 34 + boundary mapping")
    features = []
    projected_full = {}
    for province_id, adcode, name_en, name_zh, mainland in PROVINCES:
        raw = by_id[province_id]
        if raw["properties"]["name"] != name_zh:
            raise ValueError(f"Province name mapping mismatch: {province_id}")
        main, inset = split_geometry(raw)
        projected_main = project_geometry(main)
        projected_inset = project_geometry(inset)
        projected_all = projected_main + projected_inset
        projected_full[province_id] = projected_all
        center = raw["properties"].get("centroid") or raw["properties"].get("center")
        values = economy[province_id]
        features.append({
            "id": province_id, "adcode": adcode, "kind": "province", "mainland": mainland,
            "nameZh": name_zh, "nameEn": name_en,
            "gdp2024": values["gdp2024"], "population2020": values["population2020"],
            "label": [round(v, 2) for v in project(*center)],
            "bbox": geometry_bbox(projected_main), "fullBbox": geometry_bbox(projected_all),
            "geometry": {"type": "MultiPolygon", "coordinates": round_geometry(projected_main)},
            "insetGeometry": {"type": "MultiPolygon", "coordinates": round_geometry(projected_inset)},
            "sourceProperties": raw["properties"], "sourceIds": ["datav-provinces", "wikipedia-gdp", "wikipedia-population"],
        })
    raw = by_id["100000_JD"]
    main, inset = split_geometry(raw)
    projected_inset = project_geometry(inset)
    projected_full["100000_JD"] = projected_inset
    features.append({
        "id": "100000_JD", "adcode": "100000_JD", "kind": "boundary", "mainland": False,
        "nameZh": "南海边界图层", "nameEn": "South China Sea boundary geometry",
        "gdp2024": None, "population2020": None, "label": None,
        "bbox": None, "fullBbox": geometry_bbox(projected_inset),
        "geometry": {"type": "MultiPolygon", "coordinates": []},
        "insetGeometry": {"type": "MultiPolygon", "coordinates": round_geometry(projected_inset)},
        "sourceProperties": raw["properties"], "sourceIds": ["datav-provinces"],
    })
    return {
        "schemaVersion": 1,
        "sourceIds": ["datav-provinces", "wikipedia-gdp", "wikipedia-population"],
        "units": {"gdp2024": "million CNY", "population2020": "people", "coordinates": "kilometres (China Albers)"},
        "vintages": {"geometry": "DataV cached source; undated", "gdp2024": "2024 revised (r)", "population2020": "2020 census"},
        "features": features,
    }, projected_full


def build_cities(raw_dir, projected_provinces, limit):
    source = load_json(raw_dir / "natural_earth_cities.geojson")
    candidates = {}
    for feature in source["features"]:
        props = feature["properties"]
        if props.get("adm0name") != "China" or feature["geometry"]["type"] != "Point":
            continue
        lon, lat = feature["geometry"]["coordinates"]
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError(f"Invalid city coordinates: {props.get('ne_id')}")
        key = (str(props.get("nameascii") or props.get("name")).casefold(), props.get("adm1name"))
        if key not in candidates:
            candidates[key] = feature
    ordered = sorted(candidates.values(), key=lambda feature: (
        -(feature["properties"].get("pop_max") or 0),
        feature["properties"].get("scalerank") if feature["properties"].get("scalerank") is not None else 99,
        str(feature["properties"]["ne_id"]),
    ))
    if not 60 <= limit <= 100 or len(ordered) < limit:
        raise ValueError("City selection limit must be between 60 and 100 and available in cache")
    items = []
    for feature in ordered[:limit]:
        props = feature["properties"]
        ne_id = str(props["ne_id"])
        lon, lat = feature["geometry"]["coordinates"]
        x, y = project(lon, lat)
        province_id = None
        for candidate_id, geometry in projected_provinces.items():
            if candidate_id == "100000_JD":
                continue
            if point_in_geometry(x, y, geometry):
                province_id = candidate_id
                break
        name_en = props.get("nameascii") or props.get("name")
        items.append({
            "id": f"ne-{ne_id}", "neId": props["ne_id"], "nameEn": name_en,
            "nameZh": CITY_NAMES_ZH.get(ne_id, name_en), "hasReviewedChineseName": ne_id in CITY_NAMES_ZH,
            "adm0name": props["adm0name"], "adm1name": props.get("adm1name"), "provinceId": province_id,
            "coordinates": [lon, lat], "point": [round(x, 2), round(y, 2)],
            "populationEstimated": props.get("pop_max"), "populationMin": props.get("pop_min"),
            "scalerank": props.get("scalerank"), "featureClass": props.get("featurecla"),
            "source": props, "sourceIds": ["natural-earth-cities"],
        })
    if len({item["id"] for item in items}) != len(items):
        raise ValueError("Duplicate selected city IDs")
    return {
        "schemaVersion": 1, "sourceIds": ["natural-earth-cities"],
        "units": {"populationEstimated": "people (Natural Earth pop_max estimate)", "coordinates": "longitude/latitude degrees", "point": "kilometres (China Albers)"},
        "vintages": {"populationEstimated": "Natural Earth varying vintages; not an official current-year statistic", "selection": "deterministic top population/rank subset"},
        "selection": {"availableChinaPlaces": sum(1 for f in source["features"] if f["properties"].get("adm0name") == "China"), "selected": len(items), "limit": limit},
        "items": items,
    }


def build_hexes(projected_provinces, nominal_size_km):
    tiles = {}
    for province_id, _, _, _, _ in PROVINCES:
        geometry = projected_provinces[province_id]
        bbox = geometry_bbox(geometry)
        if not bbox:
            continue
        for tile_id, x, y in hex_centres(geometry, bbox, nominal_size_km):
            if tile_id not in tiles:
                tiles[tile_id] = {"id": tile_id, "provinceId": province_id, "x": x, "y": y}
    if not tiles or len(tiles) > 25000:
        raise ValueError(f"Unexpected hex count: {len(tiles)}")
    return {
        "schemaVersion": 1, "sourceIds": ["datav-provinces"],
        "units": {"x": "kilometres (China Albers)", "y": "kilometres (China Albers)", "nominalSize": "kilometres"},
        "vintages": {"geometry": "DataV cached source; undated"},
        "nominalSizeKm": nominal_size_km,
        "nominalCellAreaKm2": round(3 * math.sqrt(3) * nominal_size_km ** 2 / 2, 2),
        "definition": "Pointy-top centre-to-vertex radius; centroid point-in-polygon association; no border clipping. 100000_JD is excluded.",
        "items": list(tiles.values()),
    }


def validate_outputs(provinces, cities, hexes):
    named = [feature for feature in provinces["features"] if feature["kind"] == "province"]
    assert len(named) == 34 and len(provinces["features"]) == 35
    assert sum(feature["gdp2024"] is not None for feature in named) == 31
    assert sum(feature["population2020"] is not None for feature in named) == 31
    assert all(feature["gdp2024"] != 0 and feature["population2020"] != 0 for feature in named if feature["mainland"])
    assert 60 <= len(cities["items"]) <= 100
    valid_ids = {feature["id"] for feature in named}
    assert len({tile["id"] for tile in hexes["items"]}) == len(hexes["items"])
    assert all(tile["provinceId"] in valid_ids for tile in hexes["items"])


def build_all(raw_dir=RAW, interim_dir=INTERIM, web_data=WEB_DATA, hex_size=25.0, city_limit=80):
    raw_dir, interim_dir, web_data = Path(raw_dir), Path(interim_dir), Path(web_data)
    economy = read_economy(raw_dir)
    write_economy_csv(economy, interim_dir / "province_economy.csv")
    provinces, projected = build_provinces(raw_dir, economy)
    cities = build_cities(raw_dir, projected, city_limit)
    hexes = build_hexes(projected, hex_size)
    sources = build_sources(raw_dir)
    validate_outputs(provinces, cities, hexes)
    for name, value in (("provinces", provinces), ("cities", cities), ("hexes", hexes), ("sources", sources)):
        write_json(web_data / f"{name}.json", value)
    return {"provinces": len(provinces["features"]), "cities": len(cities["items"]), "hexes": len(hexes["items"])}

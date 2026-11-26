"""Natural Earth populated places, filtered to China without altering source fields."""

import json

from ..china import CITIES_URL
from ..core.paths import RAW
from ..core.source import Source, SourceInfo


class NaturalEarthCities(Source):
    info = SourceInfo(
        id="natural_earth_cities", title="Natural Earth 1:10m 人口聚居地", publisher="Natural Earth",
        homepage=CITIES_URL, license="Public domain",
        description="筛选 adm0name=China；pop_max 是都市定义和年份不一的 Natural Earth 估计人口，不是当前官方城市人口。",
        used_for=["主要城市位置", "城市估计人口", "城市透镜"],
    )
    filename = "natural_earth_cities.geojson"

    def fetch(self, force=False):
        if not (RAW / self.filename).is_file():
            raise FileNotFoundError(f"read-only China cache is missing {RAW / self.filename}")

    def process(self):
        self.fetch()
        doc = json.loads((RAW / self.filename).read_text(encoding="utf-8"))
        places = []
        for feature in doc["features"]:
            p = feature.get("properties", {})
            if p.get("adm0name") != "China" or feature.get("geometry", {}).get("type") != "Point":
                continue
            lon, lat = feature["geometry"]["coordinates"]
            if not (-180 <= lon <= 180 and -90 <= lat <= 90):
                raise ValueError(f"invalid Natural Earth coordinates: {p.get('ne_id')}")
            if not isinstance(p.get("pop_max"), (int, float)) or p["pop_max"] <= 0:
                continue
            places.append({"properties": p, "coordinates": [lon, lat]})
        return {
            "vintage": "Natural Earth 多版本混合；不是统一年份官方统计", "places": places,
            "available_china_places": sum(1 for f in doc["features"] if f.get("properties", {}).get("adm0name") == "China"),
            "_files": [self.filename],
        }

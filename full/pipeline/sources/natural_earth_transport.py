"""Pinned Natural Earth v5.1.2 generalized roads and railroads."""

import json

from ..core.source import Source, SourceInfo
from ._cache import verify

BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/"
FILES = ["ne_10m_roads.geojson", "ne_10m_railroads.geojson"]


def lines(feature):
    geometry = feature.get("geometry") or {}
    if geometry.get("type") == "LineString":
        return [geometry["coordinates"]]
    if geometry.get("type") == "MultiLineString":
        return geometry["coordinates"]
    return []


def in_china_window(line):
    lats = [p[1] for p in line]
    lons = [p[0] for p in line]
    return max(lats) >= 17 and min(lats) <= 55 and max(lons) >= 72 and min(lons) <= 136


class NaturalEarthTransport(Source):
    info = SourceInfo(
        id="natural_earth_transport", title="Natural Earth v5.1.2 道路与铁路概化线", publisher="Natural Earth",
        homepage="https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2", license="Public domain",
        description="固定 v5.1.2 全球 1:10m 概化道路/铁路 GeoJSON，WGS84 经纬度。不是完整或当前中国交通网络，无可靠流量、权属、旅行时间或导航含义。",
        used_for=["道路地图线", "铁路地图线", "来源名称与 scale rank"],
    )

    def fetch(self, force=False):
        for filename in FILES:
            self.download(BASE + filename, filename, force=force, timeout=300)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        out = {"vintage": "Natural Earth v5.1.2（固定发布）", "crs": "WGS84 / EPSG:4326", "units": {"geometry": "degrees"}}
        for kind, filename in (("roads", FILES[0]), ("rail", FILES[1])):
            features = []
            doc = json.loads(verify(self.id, filename)[0].read_text())
            for feature in doc["features"]:
                selected = [line for line in lines(feature) if in_china_window(line)]
                if selected:
                    features.append({"properties": feature.get("properties", {}), "lines": selected})
            out[kind] = features
            out[f"{kind}_source_features"] = len(doc["features"])
        out["source_hashes"] = {name: verify(self.id, name)[1]["sha256"] for name in FILES}
        out["_files"] = FILES
        return out

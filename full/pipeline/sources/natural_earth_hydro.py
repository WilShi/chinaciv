"""Pinned Natural Earth v5.1.2 lakes and river/lake centerlines."""

import hashlib
import json

from ..core.fetch import read_manifest
from ..core.paths import CACHE
from ..core.source import Source, SourceInfo

BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/"
FILES = ["ne_50m_lakes.geojson", "ne_50m_rivers_lake_centerlines.geojson"]


class NaturalEarthHydro(Source):
    info = SourceInfo(
        id="natural_earth_hydro", title="Natural Earth v5.1.2 湖泊与河流中心线", publisher="Natural Earth",
        homepage="https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2", license="Public domain",
        description="固定 v5.1.2 的 ne_50m_lakes 与 ne_50m_rivers_lake_centerlines GeoJSON。全球 1:50m 概化水文几何，WGS84 经纬度；不是中国官方水文测量、完整河湖名录或实测流量/流向。多语言名称保留源字段；ne_id=1159125069 的中文名误指墓地，显示时改用源英文名 Nam Ngum Dam，原始属性不修改。",
        used_for=["湖泊水面", "河流中心线", "岸线与水系绘制"],
    )

    def fetch(self, force=False):
        for filename in FILES:
            self.download(BASE + filename, filename, force=force, timeout=120)
        manifest = read_manifest(self.id)
        for filename in FILES:
            body = (CACHE / self.id / filename).read_bytes()
            if hashlib.sha256(body).hexdigest() != manifest[filename]["sha256"] or len(body) != manifest[filename]["bytes"]:
                raise ValueError(f"Natural Earth cache/manifest mismatch: {filename}")

    def process(self):
        self.fetch()
        lakes, rivers = [], []
        for feature in json.loads((CACHE / self.id / FILES[0]).read_text())["features"]:
            geometry = feature.get("geometry") or {}
            if geometry.get("type") not in ("Polygon", "MultiPolygon"):
                continue
            lakes.append({"id": str(feature.get("id", "")), "properties": feature.get("properties", {}), "geometry": geometry})
        for feature in json.loads((CACHE / self.id / FILES[1]).read_text())["features"]:
            geometry = feature.get("geometry") or {}
            if geometry.get("type") not in ("LineString", "MultiLineString"):
                continue
            rivers.append({"id": str(feature.get("id", "")), "properties": feature.get("properties", {}), "geometry": geometry})
        if not lakes or not rivers:
            raise ValueError("pinned Natural Earth hydrography is unexpectedly empty")
        return {
            "vintage": "Natural Earth v5.1.2（固定发布）", "lakes": lakes, "rivers": rivers,
            "crs": "WGS84 / EPSG:4326 longitude-latitude degrees", "units": {"geometry": "degrees"},
            "source_hashes": {name: read_manifest(self.id)[name]["sha256"] for name in FILES}, "_files": FILES,
        }

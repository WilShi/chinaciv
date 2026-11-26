"""Cached DataV China provincial geometry."""

import json

from ..china import DATAV_URL
from ..china_mapping import PROVINCE_BY_ID
from ..core.geo import polygons
from ..core.paths import RAW
from ..core.source import Source, SourceInfo


class DataVProvinces(Source):
    info = SourceInfo(
        id="datav_provinces", title="中国省级边界与南海几何", publisher="阿里云 DataV.GeoAtlas",
        homepage=DATAV_URL, license="数据来源页面未注明统一开放许可；保留来源署名",
        description="技术演示用几何，不是官方测绘边界。34 个省级命名要素及 100000_JD；公开生产使用须换用经批准的标准地图并完成适用审核。",
        used_for=["省级几何", "25 km 六边形归属", "南海插图"],
    )
    filename = "china_provinces.geojson"

    def fetch(self, force=False):
        if not (RAW / self.filename).is_file():
            raise FileNotFoundError(f"read-only China cache is missing {RAW / self.filename}")

    def process(self):
        self.fetch()
        doc = json.loads((RAW / self.filename).read_text(encoding="utf-8"))
        by_id = {str(f.get("properties", {}).get("adcode")): f for f in doc["features"]}
        if len(doc["features"]) != 35 or set(by_id) != set(PROVINCE_BY_ID) | {"100000_JD"}:
            raise ValueError("DataV inventory must be the reviewed 34 provinces plus 100000_JD")
        features = []
        for adcode, feature in by_id.items():
            props = feature["properties"]
            if adcode in PROVINCE_BY_ID and props.get("name") != PROVINCE_BY_ID[adcode][3]:
                raise ValueError(f"reviewed province-name mapping mismatch: {adcode}")
            features.append({
                "id": adcode, "kind": "boundary" if adcode == "100000_JD" else "province",
                "properties": props, "polygons": polygons(feature["geometry"]),
            })
        features.sort(key=lambda f: f["id"])
        return {"vintage": "任务提供的离线缓存；源文件未标注统一数据年份", "features": features, "_files": [self.filename]}

"""DataV demonstration admin geometry for the reviewed Hebei/Shijiazhuang Phase 5A subset."""

import json

from ._cache import verify
from ..core.paths import CACHE
from ..core.source import Source, SourceInfo

BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"
FILES = ["130000_full.json", "130100_full.json"]


class DataVAdminGeometry(Source):
    info = SourceInfo(
        id="datav_admin_geometry", title="DataV 河北地级与石家庄县级几何（技术演示）", publisher="Alibaba Cloud DataV",
        homepage=BASE, license="仅供学习交流的技术演示；不是批准标准地图、官方测绘或一般再发布许可",
        description="130000_full.json 的 11 个河北地级 feature 与 130100_full.json 的 22 个石家庄县级 feature。保留所有 polygon/ring/vertex、adcode/name/level/parent/center/centroid；不作为批准标准地图或人口经济证据。",
        used_for=["Phase 5A 河北地级几何子集", "石家庄县级几何与代表网格语义"],
    )

    def fetch(self, force=False):
        for filename in FILES:
            if not (CACHE / self.id / filename).exists():
                self.download(BASE + filename, filename, force=force, timeout=120, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        features = []
        for filename in FILES:
            path, entry = verify(self.id, filename)
            document = json.loads(path.read_text())
            assert document.get("type") == "FeatureCollection"
            for feature in document["features"]:
                properties = feature["properties"]
                code = str(properties["adcode"])
                assert feature["geometry"]["type"] in {"Polygon", "MultiPolygon"}
                features.append({
                    "source_file": filename, "source_sha256": entry["sha256"], "adcode": code,
                    "name": properties["name"], "source_level": properties.get("level"),
                    "parent": properties.get("parent"), "center": properties.get("center"), "centroid": properties.get("centroid"),
                    "geometry": feature["geometry"],
                })
        assert len(features) == 33
        assert len({feature["adcode"] for feature in features}) == 33
        assert sum(feature["source_level"] == "city" for feature in features) == 11
        assert sum(feature["source_level"] == "district" for feature in features) == 22
        return {"vintage": "DataV areas_v3 固定响应缓存；技术演示几何", "features": features, "_files": FILES}

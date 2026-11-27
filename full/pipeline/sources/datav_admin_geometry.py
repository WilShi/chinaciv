"""DataV demonstration admin geometry for the reviewed Phase 5A/5C subsets."""

import json

from ._cache import verify
from ..core.paths import CACHE
from ..core.source import Source, SourceInfo

BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"
FILES = [
    "130000_full.json", "320000_full.json", "330000_full.json",
    "130100_full.json", "320100_full.json", "330200_full.json",
]


class DataVAdminGeometry(Source):
    info = SourceInfo(
        id="datav_admin_geometry", title="DataV 三省地级与三市县级几何（技术演示）", publisher="Alibaba Cloud DataV",
        homepage=BASE, license="仅供学习交流的技术演示；不是批准标准地图、官方测绘或一般再发布许可",
        description="河北/江苏/浙江 35 个地级 feature，以及石家庄/南京/宁波 43 个县级 feature。江苏/浙江响应复用 datav_cities 的相同冻结字节；南京/宁波响应单独缓存。保留所有 polygon/ring/vertex、adcode/name/level/parent/center/centroid；不作为批准标准地图或人口经济证据。",
        used_for=["Phase 5A/5C 河北、江苏、浙江地级几何子集", "石家庄、南京、宁波县级几何与代表网格语义"],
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
        assert len(features) == 78
        assert len({feature["adcode"] for feature in features}) == 78
        assert sum(feature["source_level"] == "city" for feature in features) == 35
        assert sum(feature["source_level"] == "district" for feature in features) == 43
        for filename, expected_count, parent in (
            ("130000_full.json", 11, 130000), ("320000_full.json", 13, 320000), ("330000_full.json", 11, 330000),
            ("130100_full.json", 22, 130100), ("320100_full.json", 11, 320100), ("330200_full.json", 10, 330200),
        ):
            subset = [feature for feature in features if feature["source_file"] == filename]
            assert len(subset) == expected_count
            assert all(feature["parent"]["adcode"] == parent for feature in subset)
        return {"vintage": "DataV areas_v3 固定响应缓存；技术演示几何", "features": features, "_files": FILES}

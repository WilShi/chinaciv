"""DataV prefecture/city centre points for schematic map placement, never campus coordinates."""

import json

from ._cache import verify
from ..core.source import Source, SourceInfo
from ..core.paths import CACHE, ROOT

BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"
MUNICIPALITIES = {"110000", "120000", "310000", "500000"}
PROVINCE_CODES = [
    "130000", "140000", "150000", "210000", "220000", "230000", "320000", "330000", "340000", "350000",
    "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "510000", "520000",
    "530000", "540000", "610000", "620000", "630000", "640000", "650000",
]
FILES = [f"{code}_full.json" for code in PROVINCE_CODES]
MUNICIPALITY_FILES = [f"{code}_full.json" for code in sorted(MUNICIPALITIES)]
ALL_FILES = FILES + MUNICIPALITY_FILES


class DataVCities(Source):
    info = SourceInfo(
        id="datav_cities", title="DataV 市级中心点（示意位置）", publisher="Alibaba Cloud DataV",
        homepage="https://geo.datav.aliyun.com/areas_v3/bound/", license="仅作技术演示，不声称官方测绘或校园坐标",
        description="省/市级 center/centroid 仅用于将机构或设施放置到大致城市位置。城市中心不是校区、园区或实际设施坐标；不据此推断边界或人口。",
        used_for=["高校奇观的城市级示意点", "其他需要明确非精确位置的公开点位"],
    )

    def fetch(self, force=False):
        for filename in ALL_FILES:
            if not (CACHE / self.id / filename).exists():
                self.download(BASE + filename, filename, force=force, timeout=90, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        values = {}
        for filename in ALL_FILES:
            document = json.loads((CACHE / self.id / filename).read_text())
            for feature in document["features"]:
                p = feature["properties"]
                code = str(p["adcode"])
                values[code] = {
                    "adcode": code, "name": p["name"], "level": p.get("level"),
                    "center": p.get("center"), "centroid": p.get("centroid"), "parent": p.get("parent"),
                    "point_accuracy": "DataV 市级中心示意点，非校园/机构精确坐标",
                }
        root_geo = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        for feature in root_geo["features"]:
            p = feature["properties"]
            code = str(p["adcode"])
            if code not in MUNICIPALITIES:
                continue
            values[code] = {
                "adcode": code, "name": p["name"], "level": "province", "center": p.get("center"),
                "centroid": p.get("centroid"), "parent": {"adcode": 100000},
                "point_accuracy": "DataV 直辖市中心示意点，非校园/机构精确坐标",
            }
        return {"vintage": "DataV areas_v3 缓存；城市中心为示意点，非校区坐标", "values": values, "_files": ALL_FILES}

"""USGS recorded earthquake events for the exact fixed 2020–2024 China-window query."""

import csv
import math

from ..core.source import Source, SourceInfo
from ._cache import verify

URL = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=2020-01-01&endtime=2025-01-01&minlatitude=17&maxlatitude=55&minlongitude=72&maxlongitude=136&minmagnitude=4.5&orderby=time-asc"
FILENAME = "usgs_earthquakes_2020_2024_m4_5_china_window.csv"


def number(value):
    if value is None or str(value).strip() == "":
        return None
    result = float(value)
    return result if math.isfinite(result) else None


class Earthquakes(Source):
    info = SourceInfo(
        id="usgs_earthquakes", title="USGS 记录地震事件 M≥4.5 · 2020–2024", publisher="US Geological Survey",
        homepage="https://earthquake.usgs.gov/fdsnws/event/1/", license="US Government 通常公有领域；具体记录另注除外",
        description="固定窗口 17–55°N、72–136°E，2020-01-01 至 2025-01-01（endtime 为服务端排他边界），M≥4.5，按时间升序。深度为 km，震级使用事件发布的 scale。目录完整性与震级类型可变。它们是被记录的物理事件，不是灾害声明、损失、死亡或 FEMA 等价物。零仅表示无符合筛选条件的目录事件。",
        used_for=["地震事件点", "物理事件时间/深度/震级", "年度事件计数"],
    )

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=180)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        path, entry = verify(self.id, FILENAME)
        events = []
        seen = set()
        with path.open(encoding="utf-8-sig", newline="") as handle:
            for record in csv.DictReader(handle):
                if record["type"] != "earthquake":
                    continue
                if record["id"] in seen:
                    raise ValueError(f"duplicate USGS event id {record['id']}")
                seen.add(record["id"])
                lat, lon, depth, mag = (number(record[k]) for k in ("latitude", "longitude", "depth", "mag"))
                if None in (lat, lon, mag) or mag < 4.5 or not (17 <= lat <= 55 and 72 <= lon <= 136):
                    continue
                year = int(record["time"][:4])
                if not 2020 <= year <= 2024:
                    continue
                events.append({
                    "id": record["id"], "time": record["time"], "year": year, "coordinates": [lon, lat],
                    "depth_km": depth, "magnitude": mag, "magnitude_type": record["magType"] or None,
                    "place": record["place"] or None, "network": record["net"] or None, "status": record["status"] or None,
                    "updated": record["updated"] or None, "location_source": record["locationSource"] or None,
                    "magnitude_source": record["magSource"] or None, "source_record": record,
                })
        events.sort(key=lambda e: (e["time"], e["id"]))
        if not events:
            raise ValueError("fixed USGS query has no valid events")
        return {
            "vintage": "USGS 地震目录固定查询，2020–2024", "events": events,
            "query": {"start": "2020-01-01", "end_exclusive": "2025-01-01", "min_magnitude": 4.5, "lat": [17, 55], "lon": [72, 136]},
            "units": {"depth_km": "kilometres", "magnitude": "event-published magnitude scale", "coordinates": "degrees"},
            "source_hash": entry["sha256"], "source_final_url": entry.get("final_url"), "_files": [FILENAME],
        }

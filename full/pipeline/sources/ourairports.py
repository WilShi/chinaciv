"""OurAirports open airport point register."""

import csv
import math

from ..core.source import Source, SourceInfo
from ._cache import verify

URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
FILENAME = "airports.csv"


def number(value):
    if value is None or str(value).strip() == "":
        return None
    value = float(value)
    return value if math.isfinite(value) else None


class OurAirports(Source):
    info = SourceInfo(
        id="ourairports", title="OurAirports 机场点位与属性", publisher="OurAirports / David Megginson",
        homepage="https://davidmegginson.github.io/ourairports-data/", license="Public domain",
        description="可变当前 CSV 快照已冻结。提供稳定 ID、IATA/ICAO、名称、类型、计划航班标志与 WGS84 类经纬度；elevation_ft 为英尺，不是米。机场点不是 CAAC 吞吐量的天然同名连接。",
        used_for=["机场点", "IATA/ICAO 交叉核对", "机场海拔英尺"],
    )

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=180)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        path, entry = verify(self.id, FILENAME)
        airports = []
        seen = set()
        with path.open(encoding="utf-8-sig", newline="") as handle:
            for record in csv.DictReader(handle):
                if record["iso_country"] != "CN":
                    continue
                if record["id"] in seen:
                    raise ValueError(f"duplicate OurAirports id {record['id']}")
                seen.add(record["id"])
                lat, lon = number(record["latitude_deg"]), number(record["longitude_deg"])
                if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    continue
                airports.append({
                    "id": record["id"], "ident": record["ident"], "name": record["name"], "type": record["type"],
                    "coordinates": [lon, lat], "elevation_ft": number(record["elevation_ft"]),
                    "municipality": record["municipality"] or None, "scheduled_service": record["scheduled_service"] == "yes",
                    "iata": record["iata_code"] or None, "icao": record["icao_code"] or None,
                    "iso_region": record["iso_region"] or None, "keywords": record["keywords"] or None,
                    "home_link": record["home_link"] or None, "wikipedia_link": record["wikipedia_link"] or None,
                    "source_record": record,
                })
        if not airports:
            raise ValueError("OurAirports snapshot has no China records")
        return {
            "vintage": "OurAirports 可变快照；取得时间见 manifest", "airports": airports,
            "units": {"elevation_ft": "feet", "coordinates": "degrees"}, "source_hash": entry["sha256"],
            "source_final_url": entry.get("final_url"), "_files": [FILENAME],
        }

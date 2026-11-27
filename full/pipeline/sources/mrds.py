"""USGS MRDS mineral-deposit records, never operating-mine production."""

import csv
import io
import math
import zipfile

from ..core.source import Source, SourceInfo
from ._cache import verify

URL = "https://mrdata.usgs.gov/mrds/mrds-csv.zip"
FILENAME = "mrds-csv.zip"


def number(value):
    if value is None or str(value).strip() == "":
        return None
    result = float(value)
    return result if math.isfinite(result) else None


class MRDS(Source):
    info = SourceInfo(
        id="usgs_mrds", title="USGS MRDS 矿产地点/矿床记录", publisher="US Geological Survey",
        homepage="https://mrdata.usgs.gov/mrds/", license="USGS/US Government 通常公有领域；具体记录另注除外",
        description="可变坐标精度的全球矿床/地点记录。不是运营矿山或产量普查；只计 MRDS 记录，value 保持 null，不推断煤矿/金属矿产量。可变 URL 已冻结并记录取得时间与哈希。",
        used_for=["矿产地点/矿床点", "商品与开发状态"],
    )

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=300, expect_binary=True)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        path, entry = verify(self.id, FILENAME)
        deposits = []
        seen = set()
        with zipfile.ZipFile(path) as archive, archive.open("mrds.csv") as body:
            reader = csv.DictReader(io.TextIOWrapper(body, encoding="utf-8-sig", errors="replace", newline=""))
            for record in reader:
                if record.get("country") != "China":
                    continue
                dep_id = record.get("dep_id")
                if not dep_id or dep_id in seen:
                    raise ValueError(f"duplicate/missing MRDS dep_id {dep_id}")
                seen.add(dep_id)
                lat, lon = number(record.get("latitude")), number(record.get("longitude"))
                if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    continue
                deposits.append({
                    "id": dep_id, "mrds_id": record.get("mrds_id") or None, "name": record.get("site_name") or dep_id,
                    "coordinates": [lon, lat], "commodities": [record.get(k) or None for k in ("commod1", "commod2", "commod3")],
                    "commodity_type": record.get("com_type") or None, "development_status": record.get("dev_stat") or None,
                    "operation_type": record.get("oper_type") or None, "deposit_type": record.get("dep_type") or None,
                    "production_size_category": record.get("prod_size") or None,
                    "work_type": record.get("work_type") or None, "region": record.get("region") or None,
                    "state_source": record.get("state") or None, "county_source": record.get("county") or None,
                    "record_url": record.get("url") or None, "value": None,
                    "source_record": record,
                })
        if not deposits:
            raise ValueError("frozen MRDS ZIP contains no valid China coordinates")
        return {
            "vintage": "USGS MRDS 可变快照；取得时间见 manifest", "deposits": deposits,
            "units": {"coordinates": "WGS84 degrees", "value": "null; no additive production measure"},
            "source_hash": entry["sha256"], "source_final_url": entry.get("final_url"), "_files": [FILENAME],
        }

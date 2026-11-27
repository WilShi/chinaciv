"""WRI Global Power Plant Database formal v1.3.0 snapshot."""

import csv
import io
import math
import zipfile

from ..core.source import Source, SourceInfo
from ._cache import verify

URL = "https://datasets.wri.org/private-admin/dataset/53623dfd-3df6-4f15-a091-67457cdb571f/resource/66bcdacc-3d0e-46ad-9271-a5a76b1853d2/download/globalpowerplantdatabasev130.zip"
FILENAME = "globalpowerplantdatabasev130.zip"


def number(value):
    if value is None or str(value).strip() == "":
        return None
    value = float(value)
    if not math.isfinite(value):
        raise ValueError("non-finite WRI number")
    return value


class WRIPower(Source):
    info = SourceInfo(
        id="wri_power", title="WRI 全球电厂数据库 v1.3.0 正式版", publisher="World Resources Institute",
        homepage="https://datasets.wri.org/datasets/global-power-plant-database", license="CC BY 4.0；源代码 MIT",
        description="正式 2021-06-02 发布，不是当前官方中国运行名册。capacity_mw 为 MW；报告发电量为 2013–2019 GWh，2013–2017 可为模型估计；缺失保持 null。燃料与位置可能为估计，电池/抽水蓄能覆盖不可靠。汇总只代表筛选后的映射记录。",
        used_for=["中国电厂点", "装机容量 MW", "报告/估计发电量 GWh"],
    )

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=300, expect_binary=True)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        path, entry = verify(self.id, FILENAME)
        plants = []
        seen = set()
        with zipfile.ZipFile(path) as archive, archive.open("global_power_plant_database.csv") as body:
            reader = csv.DictReader(io.TextIOWrapper(body, encoding="utf-8-sig", newline=""))
            for record in reader:
                if record["country"] != "CHN":
                    continue
                if record["gppd_idnr"] in seen:
                    raise ValueError(f"duplicate WRI gppd_idnr {record['gppd_idnr']}")
                seen.add(record["gppd_idnr"])
                lat, lon = number(record["latitude"]), number(record["longitude"])
                if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    continue
                generation = {str(year): number(record[f"generation_gwh_{year}"]) for year in range(2013, 2020)}
                estimated = {str(year): number(record[f"estimated_generation_gwh_{year}"]) for year in range(2013, 2018)}
                plants.append({
                    "id": record["gppd_idnr"], "name": record["name"], "coordinates": [lon, lat],
                    "capacity_mw": number(record["capacity_mw"]), "primary_fuel": record["primary_fuel"] or None,
                    "commissioning_year": number(record["commissioning_year"]), "owner": record["owner"] or None,
                    "source": record["source"] or None, "record_url": record["url"] or None,
                    "geolocation_source": record["geolocation_source"] or None, "year_of_capacity_data": number(record["year_of_capacity_data"]),
                    "generation_gwh": generation, "estimated_generation_gwh": estimated,
                    "generation_data_source": record["generation_data_source"] or None,
                    "estimated_generation_notes": {str(year): record[f"estimated_generation_note_{year}"] or None for year in range(2013, 2018)},
                    "source_record": record,
                })
        if len(plants) != 4235:
            raise ValueError(f"expected 4,235 unique China WRI facilities in the frozen release, got {len(plants)}")
        return {
            "vintage": "WRI GPPD v1.3.0，2021-06-02", "plants": plants, "china_facilities": len(plants),
            "units": {"capacity_mw": "MW", "generation_gwh": "GWh", "estimated_generation_gwh": "GWh (modelled)", "coordinates": "WGS84 degrees"},
            "source_hash": entry["sha256"], "source_final_url": entry.get("final_url"), "_files": [FILENAME],
        }

"""NOAA ETOPO1 China-window elevation and ocean depth, cached byte-for-byte."""

from array import array
import csv
import hashlib
import math

from ..core.fetch import read_manifest
from ..core.paths import CACHE
from ..core.source import Source, SourceInfo

URL = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude%5B(17):5:(55)%5D%5B(72):5:(136)%5D"
FILENAME = "etopo1_china_17_55N_72_136E_stride5.csv"


class ETOPOChina(Source):
    info = SourceInfo(
        id="etopo_china", title="NOAA ETOPO1 中国窗口高程与水深", publisher="NOAA NCEI，经 CoastWatch ERDDAP",
        homepage="https://www.ncei.noaa.gov/products/etopo-global-relief-model", license="US Government public domain（除非具体记录另注）",
        description="固定查询 17–55°N、72–136°E，1 弧分 ETOPO1 网格 stride 5（约 9 km）。altitude 单位为米；经纬度为度。全球模型而非中国官方测量；25 km 六边形仅用于示意均值/起伏，不用于精确峰顶、法定高程或工程。窗口含邻国，构建时按地图归属处理。",
        used_for=["陆地平均/最高高程", "地形起伏", "海洋水深", "近岸/远海分类"],
    )

    @property
    def path(self):
        return CACHE / self.id / FILENAME

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=180)
        entry = read_manifest(self.id)[FILENAME]
        body = self.path.read_bytes()
        if hashlib.sha256(body).hexdigest() != entry["sha256"] or len(body) != entry["bytes"]:
            raise ValueError("ETOPO1 cached bytes do not match their manifest")

    def process(self):
        self.fetch()
        lat, lon, alt = array("d"), array("d"), array("d")
        with self.path.open(newline="", encoding="utf-8") as handle:
            reader = csv.reader(handle)
            header = next(reader)
            if header != ["latitude", "longitude", "altitude"]:
                raise ValueError(f"unexpected ETOPO1 CSV columns: {header}")
            next(reader, None)  # ERDDAP unit row: degrees_north, degrees_east, meters
            for row in reader:
                if len(row) != 3:
                    continue
                lat.append(float(row[0])); lon.append(float(row[1])); alt.append(float(row[2]))
        if not len(lat) or len({*lat}) < 2 or len({*lon}) < 2:
            raise ValueError("ETOPO1 window has insufficient sampled geography")
        if min(alt) < -12000 or max(alt) > 10000 or not all(math.isfinite(v) for v in alt):
            raise ValueError("ETOPO1 altitude outside plausible global bounds")
        entry = read_manifest(self.id)[FILENAME]
        return {
            "vintage": "ETOPO1 全球模型；ERDDAP 快照取得时间见 manifest",
            "lat": list(lat), "lon": list(lon), "alt": list(alt),
            "window": {"lat": [17, 55], "lon": [72, 136], "stride": 5, "source_resolution": "1 arc-minute; sampled at roughly 9 km"},
            "units": {"lat": "degrees_north", "lon": "degrees_east", "alt": "metres"},
            "vertical_datum": "ETOPO1 global relief model; metres relative to mean sea level",
            "rows": len(lat), "source_hash": entry["sha256"], "source_final_url": entry.get("final_url"),
            "_files": [FILENAME],
        }

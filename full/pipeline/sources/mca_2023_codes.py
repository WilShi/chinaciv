"""MCA 2023 county-and-above administrative code inventory with exact reviewed-subset joins."""

import csv
import re

from ._cache import verify
from ..core.paths import CACHE, ROOT
from ..core.source import Source, SourceInfo

FILENAME = "202301xzqh.html"
URL = "https://www.mca.gov.cn/mzsj/xzqh/2023/202301xzqh.html"


def preliminary_level(code):
    if code.endswith("0000"):
        return "province"
    if code.endswith("00"):
        return "prefecture"
    return "county"


class MCA2023Codes(Source):
    info = SourceInfo(
        id="mca_2023_codes", title="2023年中华人民共和国县以上行政区划代码", publisher="中华人民共和国民政部",
        homepage=URL, license="官方公开代码表；不假定开放许可或批量再发布权",
        description="固定的 2023 县以上行政区划代码 HTML。3,209 个唯一代码按后缀初步分为 34 省级、333 地级、2,842 县级；生产子集还需与 DataV name/level/parent 逐项交叉审核。代码不是人口、经济或几何证据。",
        used_for=["县级/地级 adcode 与中文名核验", "河北 11 地级与石家庄 22 县级子集审核"],
    )

    def fetch(self, force=False):
        if not (CACHE / self.id / FILENAME).exists():
            self.download(URL, FILENAME, force=force, timeout=120)
        verify(self.id, FILENAME)

    def process(self):
        import pandas as pd

        path, entry = verify(self.id, FILENAME)
        tables = pd.read_html(path)
        assert len(tables) == 1
        rows = []
        for code, name in tables[0].iloc[:, [1, 2]].itertuples(index=False, name=None):
            if pd.isna(code) or pd.isna(name):
                continue
            code = str(code).strip()
            name = str(name).strip()
            if not re.fullmatch(r"[0-9]{6}", code):
                continue
            rows.append({"adcode": code, "name": name, "preliminary_level": preliminary_level(code)})
        assert len(rows) == 3209
        assert len({row["adcode"] for row in rows}) == 3209
        assert {level: sum(row["preliminary_level"] == level for row in rows) for level in ("province", "prefecture", "county")} == {"province": 34, "prefecture": 333, "county": 2842}
        reviewed_path = ROOT.parent / "data" / "reviewed" / "mca_2023_codes.csv"
        with reviewed_path.open(encoding="utf-8", newline="") as handle:
            reviewed = list(csv.DictReader(handle))
        assert [{"adcode": row["adcode"], "name": row["name"]} for row in rows] == reviewed
        return {
            "vintage": "MCA 2023 县以上行政区划代码（固定表）", "rows": rows,
            "inventory": {"total": 3209, "province": 34, "prefecture": 333, "county": 2842},
            "source_sha256": entry["sha256"], "source_final_url": entry["final_url"], "_files": [FILENAME],
        }

"""Ministry of Education 2026 ordinary and adult higher-education institution lists."""

import csv

from ._cache import verify
from ..core.source import Source, SourceInfo
from ..core.paths import CACHE, ROOT

REGULAR = "moe_2026_regular.xls"
ADULT = "moe_2026_adult.xls"
REGULAR_URL = "http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618416094865984.xls"
ADULT_URL = "http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618307096079727.xls"


class MOE2026(Source):
    info = SourceInfo(
        id="moe_2026", title="教育部全国普通高等学校名单（2026）", publisher="教育部",
        homepage="https://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/", license="官方公开表格，不假定开放许可或批量再发布权",
        description="截至 2026-06-17 的高校名单，保留学校标识码、主管部门、所在地、办学层次和备注。所在地城市不是校园坐标。",
        used_for=["教育部高校身份核验", "高校奇观候选名单"],
    )

    def fetch(self, force=False):
        for filename, url in ((REGULAR, REGULAR_URL), (ADULT, ADULT_URL)):
            if not (CACHE / self.id / filename).exists():
                self.download(url, filename, force=force, timeout=120, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        root = ROOT.parent / "data" / "reviewed"
        def rows(filename):
            with (root / filename).open(encoding="utf-8", newline="") as handle:
                return list(csv.DictReader(handle))
        regular = rows("moe_regular_2026.csv")
        adult = rows("moe_adult_2026.csv")
        assert len(regular) == 2952 and len(adult) == 244
        assert len({row["institution_code"] for row in regular}) == len(regular)
        assert len({row["institution_code"] for row in adult}) == len(adult)
        assert len({row["name"] for row in regular}) == len(regular)
        assert {row["level"] for row in regular} == {"本科", "专科"}
        assert sum(row["level"] == "本科" for row in regular) == 1412
        assert all(row["province_section"] and row["city"] for row in regular)
        return {"vintage": "2026-06-17", "regular": regular, "adult": adult, "_files": [REGULAR, ADULT]}

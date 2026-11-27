"""Official second-round Double First-Class designation list, not a research ranking."""

import csv

from ._cache import verify
from ..core.source import Source, SourceInfo
from ..core.paths import CACHE, ROOT

FILENAME = "double_first_class_2022.pdf"


class DoubleFirstClass2022(Source):
    info = SourceInfo(
        id="double_first_class_2022", title="第二轮“双一流”建设高校及建设学科名单", publisher="教育部、财政部、国家发展改革委",
        homepage="https://www.moe.gov.cn/srcsite/A22/s7065/202202/t20220211_598710.html", license="官方公开名单，不假定开放许可或批量再发布权",
        description="2022 年正式附件，共 147 所建设高校；按学校代码排序，不是 R1、研发经费或商业排名。北京大学、清华大学自主确定建设学科。",
        used_for=["双一流 designation 高校奇观", "学校与建设学科核验"],
    )

    def fetch(self, force=False):
        if not (CACHE / self.id / FILENAME).exists():
            self.download("http://www.moe.gov.cn/srcsite/A22/s7065/202202/W020220214318455516037.pdf", FILENAME, force=force, timeout=120, expect_binary=True)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        with (ROOT.parent / "data" / "reviewed" / "double_first_class_2022.csv").open(encoding="utf-8", newline="") as handle:
            entries = list(csv.DictReader(handle))
        assert len(entries) == 147
        assert len({row["designation_name"] for row in entries}) == 147
        for row in entries:
            row["self_defined"] = row["self_defined"].strip().lower() == "true"
            row["disciplines"] = row["disciplines"].split("|") if row["disciplines"] else []
        assert {row["designation_name"] for row in entries if row["self_defined"]} == {"北京大学", "清华大学"}
        return {"vintage": "2022 第二轮双一流建设高校及建设学科名单", "entries": entries, "_files": [FILENAME]}

"""Ministry of Veterans Affairs public article with an approximate national veteran stock."""

import html
import re

from ._cache import verify
from ..core.source import Source, SourceInfo
from ..core.paths import CACHE

FILENAME = "2024_national_veterans_article.html"
URL = "https://www.mva.gov.cn/sy/zzxc/202408/t20240823_440196.html"


class MVAVeterans2024(Source):
    info = SourceInfo(
        id="mva_veterans_2024", title="退役军人事务部全国退役军人工作会议侧记", publisher="退役军人事务部",
        homepage=URL, license="官方公开文章；不假定开放许可或批量再发布权",
        description="2024-08-14 官方文章使用“3900万退役军人”表述。作为国家约数背景，approximate=true；不是精确登记总数、普查值或省/县分布。",
        used_for=["全国退役军人约数背景", "县级/省级退役军人不可用的说明"],
    )

    def fetch(self, force=False):
        if not (CACHE / self.id / FILENAME).exists():
            self.download(URL, FILENAME, force=force, timeout=120)
        verify(self.id, FILENAME)

    def process(self):
        path, entry = verify(self.id, FILENAME)
        text = html.unescape(re.sub(r"<[^>]+>", " ", path.read_text(encoding="utf-8")))
        text = re.sub(r"\s+", " ", text)
        assert "2024年08月14日" in text
        occurrences = text.count("3900万退役军人")
        assert occurrences >= 2, occurrences
        return {
            "vintage": "2024-08-14 官方文章",
            "record": {
                "scope": "national", "year": 2024, "approximate": True, "people": 39000000,
                "methodology": None, "registry_coverage": None,
                "note": "官方新闻文章的全国约数，不是精确普查或登记总数；不分配到省、市或县。",
                "source_final_url": entry["final_url"], "source_sha256": entry["sha256"],
            },
            "_files": [FILENAME],
        }

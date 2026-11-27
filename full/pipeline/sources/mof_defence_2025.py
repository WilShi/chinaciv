"""Ministry of Finance 2025 national final general-public-budget defence expenditure."""

import html
import re

from ._cache import verify
from ..core.source import Source, SourceInfo
from ..core.paths import CACHE

FILENAME = "2025_national_general_public_budget_expenditure.html"
URL = "https://yss.mof.gov.cn/2025zyjs/202609/t20260916_3997526.htm"


def clean_text(body):
    text = html.unescape(re.sub(r"<[^>]+>", " ", body.decode("utf-8")))
    return re.sub(r"\s+", " ", text)


class MOFDefence2025(Source):
    info = SourceInfo(
        id="mof_defence_2025", title="2025年全国一般公共预算支出决算表·国防支出", publisher="财政部",
        homepage=URL, license="官方公开决算表；不假定开放许可或批量再发布权",
        description="2026-09-16 发布的 2025 年全国一般公共预算支出决算表，单位亿元。仅使用全国国防支出预算/决算控制行，不分配到省份，不与中央本级表相加。",
        used_for=["全国国防支出决算背景", "国家军事顾问公开 aggregate"],
    )

    def fetch(self, force=False):
        if not (CACHE / self.id / FILENAME).exists():
            self.download(URL, FILENAME, force=force, timeout=120)
        verify(self.id, FILENAME)

    def process(self):
        path, entry = verify(self.id, FILENAME)
        text = clean_text(path.read_bytes())
        assert "2025年全国一般公共预算支出决算表" in text
        assert "National General Public Budget Expenditure" in text
        assert "单位：亿元" in text and "预算数" in text and "决算数" in text
        matches = re.findall(r"三、国防支出\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)", text)
        assert len(matches) == 1, matches
        budget, final, budget_pct, previous_pct = map(float, matches[0])
        assert (budget, final, budget_pct, previous_pct) == (18121.19, 18106.23, 99.9, 107.1)
        return {
            "vintage": "2025 年决算；2026-09-16 发布",
            "record": {
                "scope": "national_general_public_budget", "year": 2025, "status": "final_accounts", "published": "2026-09-16",
                "unit": "100 million CNY", "budget": budget, "final": final, "final_million_cny": round(final * 100),
                "budget_execution_pct": budget_pct, "previous_final_pct": previous_pct,
                "source_final_url": entry["final_url"], "source_sha256": entry["sha256"],
            },
            "_files": [FILENAME],
        }

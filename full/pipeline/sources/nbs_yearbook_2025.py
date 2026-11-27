"""Official NBS China Statistical Yearbook 2025 JPG tables and reviewed extracts."""

from ._cache import verify
from .official_review import read_tables
from ..core.source import Source, SourceInfo

BASE = "https://www.stats.gov.cn/sj/ndsj/2025/html/"
FILES = {
    "C03-09.jpg": "province_gdp_2024",
    "C02-05.jpg": "province_year_end_population",
    "C04-03.jpg": "province_employment_composition_2024",
    "C06-18.jpg": "province_disposable_income",
    "C25-02.jpg": "capital_planned_city_indicators_2024",
    "C20-07.jpg": "province_industrial_rd_2024",
    "C21-14.jpg": "province_students_2024",
    "C22-03.jpg": "province_health_technicians",
    "C23-25.jpg": "province_public_libraries_2024",
    "C16-13.jpg": "province_freight_2024",
    "C16-25.jpg": "named_coastal_port_throughput_2024",
}


class NBSYearbook2025(Source):
    info = SourceInfo(
        id="nbs_yearbook_2025", title="国家统计局《中国统计年鉴2025》核验表", publisher="国家统计局 / 中国统计出版社",
        homepage="https://www.stats.gov.cn/sj/ndsj/2025/indexch.htm", license="©中国统计出版社；官方公开表格，不假定开放许可或批量再发布权",
        description="固定官方 JPG 表冻结在本地核验缓存，不进入前端或发布包。仅采用双次 OCR 一致并逐行审核的 CSV 字段；原图与识别不可得的其他字段不填补。2025 年鉴主要刊载 2024 年数据。",
        used_for=["省级官方社会经济指标", "省会与计划单列市指标", "独立 NBS GDP 2024 字段", "2024 沿海港口货物吞吐量"],
    )

    def fetch(self, force=False):
        self.download("https://www.stats.gov.cn/sj/ndsj/2025/left.htm", "left.htm", force=force, timeout=180)
        for filename in FILES:
            self.download(BASE + filename, filename, force=force, timeout=180, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        tables = ["C03-09", "C02-05", "C04-03", "C06-18", "C25-02", "C20-07", "C21-14", "C22-03", "C23-25", "C16-13", "C16-25"]
        return {
            "vintage": "中国统计年鉴2025；本阶段字段参考期 2024 年",
            "tables": read_tables(self.id, tables),
            "_files": ["left.htm"] + [table + ".jpg" for table in tables],
        }

"""Official 2020 China census yearbook JPG tables and reviewed province extracts."""

from ._cache import verify
from .official_review import read_tables
from ..core.source import Source, SourceInfo

BASE = "https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/html/"
FILES = {
    "A0103.jpg": "province_hukou_outside_township_full_count_2020_rejected_for_age",
    "A0105.jpg": "province_age_full_count_2020",
    "A0106.jpg": "province_education_age_3plus_full_count_2020",
    "B0404.jpg": "province_industry_long_form_sample_2020",
    "B0406.jpg": "province_occupation_long_form_sample_2020",
    "A0701.jpg": "province_migration_full_count_2020",
    "fu0101.jpg": "national_active_duty_age_2020",
    "fu0103.jpg": "national_active_duty_education_2020",
}


class NBSCensus2020(Source):
    info = SourceInfo(
        id="nbs_census_2020", title="国家统计局《中国人口普查年鉴2020》核验表", publisher="国家统计局 / 中国统计出版社",
        homepage="https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/indexch.htm", license="©中国统计出版社；官方公开表格，不假定开放许可或批量再发布权",
        description="固定官方 JPG 表冻结在本地核验缓存，不进入前端或发布包。只采用双次 OCR 一致并逐行审核的省级字段及全国现役军人附录。短表全数与长表 10% 抽样严格分开；抽样记录不扩张成当前人口或城市观测。",
        used_for=["2020 省级年龄与教育", "2020 长表行业职业样本", "2020 长表迁移样本", "2020 全国现役军人年龄与教育附录"],
    )

    def fetch(self, force=False):
        self.download("https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/left.htm", "left.htm", force=force, timeout=180)
        for filename in FILES:
            self.download(BASE + filename, filename, force=force, timeout=180, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        tables = ["A0105", "A0106", "A0701", "fu0101", "fu0103"]
        return {
            "vintage": "中国人口普查年鉴2020；标准时点 2020-11-01",
            "tables": read_tables(self.id, tables),
            "rejected_tables": {
                "A0103": "实际为户口登记地在外乡镇街道人口的性别表，不是研究所称年龄表；未接入。",
                "B0404": "全行业长表整图双次 OCR 未得到可读表格；不接入行业样本。",
                "B0406": "全职业长表整图双次 OCR 未得到可读表格；不接入职业样本。",
            },
            "_files": ["left.htm"] + [table + ".jpg" for table in tables],
        }

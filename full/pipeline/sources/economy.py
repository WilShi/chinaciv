"""The specified historical GDP and census tables; no provisional-year substitution."""

import math
import re

from ..china import GDP_URL, POP_URL
from ..china_mapping import MAINLAND_IDS, PROVINCE_BY_EN, PROVINCES
from ..core.paths import RAW
from ..core.source import Source, SourceInfo


def clean_name(value):
    return re.sub(r"\[(?:FN\s*)?\d+\]", "", str(value)).strip()


def integer(value):
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    text = str(value).replace(",", "").strip()
    return None if not text or text in {"*", "—", "nan"} else int(float(text))


class CachedTable(Source):
    filename = ""
    url = ""

    def fetch(self, force=False):
        if not (RAW / self.filename).is_file():
            raise FileNotFoundError(f"read-only China cache is missing {RAW / self.filename}")


class GDP(CachedTable):
    info = SourceInfo(
        id="wikipedia_gdp", title="中国行政区划 GDP 历史表", publisher="Wikipedia 二手汇编；原始发布为国家统计局（NBS）",
        homepage=GDP_URL, license="二手汇编；数据权利归原来源所有",
        description="仅使用 pandas.read_html 表索引 3 的 2024(r) 列，单位百万 CNY；不是 NBS API，也不采用 2025(p) 临时值。",
        used_for=["省级 GDP", "GDP 透镜", "国家合计（31 个大陆单元）"],
    )
    filename = "List_of_Chinese_administrative_divisions_by_GDP.html"
    url = GDP_URL

    def process(self):
        import pandas as pd
        self.fetch()
        table = pd.read_html(RAW / self.filename)[3]
        if table.columns[0][0] != "year" or table.columns[2][0] != "2024(r)":
            raise ValueError("GDP cache no longer has the reviewed table/index/column layout")
        values = {clean_name(name): integer(value) for name, value in zip(table.iloc[:, 0], table.iloc[:, 2])}
        out = {p[0]: (values.get(p[2]) if p[0] in MAINLAND_IDS else None) for p in PROVINCES}
        if any(out[p[0]] is None for p in PROVINCES if p[0] in MAINLAND_IDS):
            raise ValueError("a mainland province lacks its required GDP value")
        return {"vintage": "2024 年修订值（2024(r)）", "units": "million CNY", "values": out, "_files": [self.filename]}


class Population(CachedTable):
    info = SourceInfo(
        id="wikipedia_population", title="中国行政区划人口历史表", publisher="Wikipedia 二手汇编；2020 年人口普查",
        homepage=POP_URL, license="二手汇编；数据权利归原来源所有",
        description="仅使用 pandas.read_html 表索引 5 的 2020 [6] 列。与 GDP 年份分开，不计算跨年份人均 GDP。",
        used_for=["省级人口", "人口透镜", "国家合计（31 个大陆单元）"],
    )
    filename = "List_of_Chinese_administrative_divisions_by_population.html"
    url = POP_URL

    def process(self):
        import pandas as pd
        self.fetch()
        table = pd.read_html(RAW / self.filename)[5]
        values = {clean_name(row["Administrative Division"]): integer(row["2020 [6]"]) for _, row in table.iterrows()}
        out = {p[0]: (values.get(p[2]) if p[0] in MAINLAND_IDS else None) for p in PROVINCES}
        if any(out[p[0]] is None for p in PROVINCES if p[0] in MAINLAND_IDS):
            raise ValueError("a mainland province lacks its required census population")
        return {"vintage": "2020 年人口普查", "units": "people", "values": out, "_files": [self.filename]}

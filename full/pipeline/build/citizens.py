"""Province-only 2020 census citizen context; no fabricated city observations."""

from ..core.store import load_interim, write_web
from .official import age_model, education_model, migration_model

REQUIRES = ["nbs_census_2020"]
PRODUCES = ["citizens.json"]


def build():
    source = load_interim("nbs_census_2020")
    tables = source["tables"]
    provinces = {}
    for adcode, row in tables["A0701"]["values"].items():
        if adcode == "000000":
            continue
        provinces[adcode] = {
            "name": row["name"], "geography": "province", "age": age_model(tables["A0105"], adcode),
            "education": education_model(tables["A0106"], adcode), "migration": migration_model(tables["A0701"], adcode),
            "industry_long_form": None, "occupation_long_form": None, "commute": None,
        }
    write_web("citizens.json", {
        "version": 2, "status": "partial_phase_4a", "vintage": "2020 人口普查，标准时点 2020-11-01",
        "sources": ["nbs_census_2020"], "geography": "province_only",
        "note": "居民结构只有省级 2020 普查数据。City View 显示所在省背景，不是 Natural Earth 城市/都市区观测；不扩散到县或六边形。长表行业和职业因 OCR 不可核验保持 null。",
        "figures": {"age": 10, "education": 10, "migration": 10},
        "groups": {
            "age": [{"key": "age_0_14", "label": "0–14 岁"}, {"key": "age_15_59", "label": "15–59 岁"}, {"key": "age_60_plus", "label": "60 岁及以上"}],
            "education": [{"key": key, "label": label} for key, label in (("education_no_school", "未上过学"), ("education_preschool", "学前教育"), ("education_primary", "小学"), ("education_junior_secondary", "初中"), ("education_senior_secondary", "高中"), ("education_college", "大学专科"), ("education_bachelor", "大学本科"), ("education_master", "硕士研究生"), ("education_doctorate", "博士研究生"))],
            "migration": [{"key": "within_province", "label": "登记地在本省"}, {"key": "outside_province", "label": "登记地在省外"}],
        },
        "rows": sorted(provinces), "provinces": provinces,
        "national": {
            "name": "全国", "geography": "national", "age": age_model(tables["A0105"], "000000"),
            "education": education_model(tables["A0106"], "000000"), "migration": migration_model(tables["A0701"], "000000"),
        },
        "cities": {}, "counties": {}, "unavailable": {"city_observations": None, "county_observations": None, "industry_long_form": None, "occupation_long_form": None, "commute": None},
        "rejected_tables": source["rejected_tables"],
    })
    print(f"    {len(provinces)} province citizen contexts; age {sum(p['age'] is not None for p in provinces.values())}, education {sum(p['education'] is not None for p in provinces.values())}, migration {sum(p['migration'] is not None for p in provinces.values())}")

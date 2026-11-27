"""Lawful national public defence/census aggregates; never installation or regional personnel geodata."""

from ..core.store import load_interim, write_web

REQUIRES = ["mof_defence_2025", "mva_veterans_2024", "nbs_census_2020"]
PRODUCES = ["military.json"]
SOURCE_IDS = ["mof_defence_2025", "mva_veterans_2024", "nbs_census_2020"]
AGE_ORDER = ["total", "under_18"] + [f"age_{age}" for age in range(18, 60)] + ["age_60_plus"]
EDUCATION_ORDER = ["total", "primary", "junior_secondary", "senior_secondary", "college", "bachelor", "master", "doctorate"]


def build():
    expenditure = load_interim("mof_defence_2025")["record"]
    veterans = load_interim("mva_veterans_2024")["record"]
    tables = load_interim("nbs_census_2020")["tables"]
    age_table = tables["fu0101"]["values"]
    education_table = tables["fu0103"]["values"]
    age_rows = [{
        "id": row_id, "name": age_table[row_id]["name"], "total": age_table[row_id]["values"]["active_duty_total"],
        "male": age_table[row_id]["values"]["active_duty_male"], "female": age_table[row_id]["values"]["active_duty_female"],
    } for row_id in AGE_ORDER]
    education_rows = [{"id": row_id, "name": education_table[row_id]["name"], "count": education_table[row_id]["values"]["active_duty_education_count"]} for row_id in EDUCATION_ORDER]
    total = age_rows[0]
    assert total == {"id": "total", "name": "总计", "total": 2000000, "male": 1923562, "female": 76438}
    assert sum(row["total"] for row in age_rows[1:]) == total["total"]
    assert sum(row["male"] for row in age_rows[1:]) == total["male"]
    assert sum(row["female"] for row in age_rows[1:]) == total["female"]
    assert all(row["male"] + row["female"] == row["total"] for row in age_rows[1:])
    assert education_rows[0]["count"] == total["total"]
    assert sum(row["count"] for row in education_rows[1:]) == total["total"]
    write_web("military.json", {
        "version": 2, "status": "partial_phase_4b", "sources": SOURCE_IDS,
        "vintage": {"defence_expenditure": "2025 final accounts", "veterans": "2024-08-14 article", "active_duty": "2020 census standard time 2020-11-01"},
        "rules": {
            "public_scope": "仅全国公开财政、退役军人文章与人口普查附录 aggregates；不代表当前编制。",
            "no_geolocation": "不采集或推断基地、训练区、驻地、人员地理分布；空数组不表示数量为零。",
        },
        "national": {
            "defence_expenditure": expenditure,
            "veterans": veterans,
            "active_duty_census_2020": {
                "scope": "national", "standard_time": "2020-11-01 00:00", "unit": "people",
                "total": total["total"], "male": total["male"], "female": total["female"],
                "age_rows": age_rows, "education_rows": education_rows,
                "note": "公开普查附录的全国现役军人年龄/教育构成；不是当前人数、驻地或省级分布。",
            },
        },
        "components": [], "installations": [], "ranges": [], "states": {}, "cities": {},
        "unavailable": {
            "installations": None, "ranges": None, "province_or_city_personnel": None,
            "defence_contracts_by_province": None, "county_veterans": None, "active_duty_ethnicity": None,
        },
        "note": "全国公开 aggregate 与空点位并存：installations/ranges/states/cities 为空不是零；不推断现役、退役或国防支出地区分布。",
    })
    print("    national defence expenditure, approximate veterans and census age/education aggregates; no military geolocation")

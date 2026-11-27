"""Shared, explicit transformations of reviewed official province/city extracts."""


def entity(table, adcode):
    return table["values"].get(adcode)


def raw_values(table, adcode):
    row = entity(table, adcode)
    return row["values"] if row else {}


def employment_model(table, adcode):
    raw = raw_values(table, adcode)
    if not raw:
        return None
    counts = {key.replace("_10k", ""): raw.get(key) * 10000 if raw.get(key) is not None else None for key in (
        "employment_total_10k", "employment_primary_10k", "employment_secondary_10k", "employment_tertiary_10k")}
    complete = all(counts[key] is not None for key in counts)
    shares = {key: counts[key] / counts["employment_total"] for key in ("employment_primary", "employment_secondary", "employment_tertiary")} if complete else None
    return {"year": 2024, "unit": "people", "counts": counts, "shares": shares, "source_table": "C04-03", "note": "年末就业人员，三次产业人数；构成比由同年人数计算。缺失部门不补零。"}


def age_model(table, adcode):
    raw = raw_values(table, adcode)
    if not raw:
        return None
    groups = [raw[f"age_group_{i:02d}"] for i in range(22)]
    total = raw["census_age_total"]
    assert sum(groups) == total
    counts = {"age_0_14": sum(groups[:4]), "age_15_59": sum(groups[4:13]), "age_60_plus": sum(groups[13:])}
    return {
        "year": 2020, "sample": "census_full_count", "total": total, "counts": counts,
        "shares": {key: value / total for key, value in counts.items()},
        "age_65_plus": sum(groups[14:]), "age_65_plus_share": sum(groups[14:]) / total,
        "source_table": "A0105", "note": "2020 普查全数省级年龄带汇总；不是城市观测，不推算中位年龄。",
    }


def education_model(table, adcode):
    raw = raw_values(table, adcode)
    if not raw:
        return None
    keys = ["education_no_school", "education_preschool", "education_primary", "education_junior_secondary", "education_senior_secondary", "education_college", "education_bachelor", "education_master", "education_doctorate"]
    total = raw["education_age_3plus_total"]
    counts = {key: raw[key] for key in keys}
    assert sum(counts.values()) == total
    college = sum(raw[key] for key in ("education_college", "education_bachelor", "education_master", "education_doctorate"))
    return {
        "year": 2020, "sample": "census_full_count", "universe": "population_age_3_plus", "total": total,
        "counts": counts, "shares": {key: value / total for key, value in counts.items()},
        "college_plus": college, "college_plus_share": college / total,
        "source_table": "A0106", "note": "3 岁及以上人口受教育类别；大专及以上含专科、本科、硕士、博士，不是学士学位比例。",
    }


def migration_model(table, adcode):
    raw = raw_values(table, adcode)
    if not raw:
        return None
    total = raw["migration_total"]
    counts = {"within_province": raw["migration_within_province"], "outside_province": raw["migration_outside_province"]}
    assert sum(counts.values()) == total
    return {
        "year": 2020, "sample": "census_full_count", "total": total, "counts": counts,
        "shares": {key: value / total for key, value in counts.items()}, "source_table": "A0701",
        "note": "户口登记地在外乡镇街道人口，按登记地在本省/省外分类；不是出生地、外国出生或长表抽样。",
    }


def province_official(yearbook, census, adcode):
    tables = yearbook["tables"]
    census_tables = census["tables"]
    gdp = raw_values(tables["C03-09"], adcode).get("nbs_gdp_100m_cny")
    population = raw_values(tables["C02-05"], adcode).get("year_end_population_10k")
    rd = raw_values(tables["C20-07"], adcode)
    freight = raw_values(tables["C16-13"], adcode).get("freight_volume_10k_tonnes")
    health = raw_values(tables["C22-03"], adcode).get("health_technicians_per_1000")
    return {
        "nbs_yearbook_2024": round(gdp * 100) if gdp is not None else None,
        "nbs_yearbook_2024_unit": "million CNY",
        "year_end_population_2024": population * 10000 if population is not None else None,
        "disposable_income_2024": raw_values(tables["C06-18"], adcode).get("disposable_income_cny_per_person"),
        "employment_2024": employment_model(tables["C04-03"], adcode),
        "rd_2024": {
            "personnel_fte_person_years": rd.get("rd_personnel_fte_person_years"),
            "expenditure_million_cny": rd.get("rd_expenditure_10k_cny") / 100 if rd.get("rd_expenditure_10k_cny") is not None else None,
            "scope": "industrial_enterprises_above_designated_size", "source_table": "C20-07",
        } if rd else None,
        "students_2024": raw_values(tables["C21-14"], adcode).get("higher_education_enrolled_students"),
        "health_2024": {"technicians_per_1000": health, "source_table": "C22-03"} if health is not None else None,
        "culture_2024": {"public_libraries": raw_values(tables["C23-25"], adcode).get("public_libraries"), "source_table": "C23-25"},
        "freight_2024": {"volume_10k_tonnes": freight, "volume_tonnes": freight * 10000 if freight is not None else None, "source_table": "C16-13", "note": "省级货运总量，不是 OD 流或路径。"} if freight is not None else None,
        "census_2020": {
            "age": age_model(census_tables["A0105"], adcode),
            "education": education_model(census_tables["A0106"], adcode),
            "migration": migration_model(census_tables["A0701"], adcode),
            "industry_long_form": None, "occupation_long_form": None,
        },
    }


def city_official(table, ne_id):
    for row in table["values"].values():
        if row["ne_id"] == ne_id:
            values = row["values"]
            return {
                "adcode": next(key for key, value in table["values"].items() if value is row),
                "name": row["name"], "year": 2024, "scope": "administrative_city_including_municipal_counties",
                "gdp_million_cny": round(values.get("city_gdp_100m_cny") * 100) if values.get("city_gdp_100m_cny") is not None else None,
                "higher_education_students": values.get("city_higher_education_students"), "doctors": values.get("city_doctors"),
                "source_table": "C25-02", "note": "行政区指标，包括市辖县；不与 Natural Earth pop_max 组成人均值，不生成就业城区或 LQ。",
            }
    return None

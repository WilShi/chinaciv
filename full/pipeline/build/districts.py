"""Official administrative-city indicators without invented employer-location districts."""

from ..core.store import load_interim, load_web, write_web

REQUIRES = ["cities.json", "nbs_yearbook_2025"]
PRODUCES = ["districts.json"]


def build():
    cities = load_web("cities.json")
    source = load_interim("nbs_yearbook_2025")
    rows = {}
    for city in cities:
        official = city.get("official_city")
        if not official:
            continue
        rows[city["id"]] = {
            "adcode": official["adcode"], "name": official["name"], "scope": official["scope"],
            "indicators": {"gdp_million_cny": official["gdp_million_cny"], "higher_education_students": official["higher_education_students"], "doctors": official["doctors"]},
            "districts": [], "badge": None, "emp": None, "avg_pay": None, "top": [],
            "pending_reason": "没有该行政区的雇主所在地行业岗位表；不计算 LQ、专业化城区或城市类型徽章。",
        }
    mapped = {city["official_city"]["adcode"] for city in cities if city.get("official_city")}
    unmapped = [{"adcode": adcode, "name": row["name"]} for adcode, row in source["tables"]["C25-02"]["values"].items() if adcode not in mapped]
    write_web("districts.json", {
        "version": 2, "status": "partial_phase_4a", "vintage": "NBS 2025 年鉴 25-2，2024 参考期", "year": 2024,
        "sources": ["nbs_yearbook_2025"], "rule": {"text": "仅提供审核连接的行政区城市指标。districts 永远为空，直到取得同地理范围的雇主所在地行业岗位；不将 GDP、学生或医师转换成就业城区。"},
        "catalog": [], "industries": {}, "national": {}, "cities": rows, "counties": {},
        "unmapped_official_rows": unmapped,
        "unavailable": {"employer_location_jobs": None, "location_quotients": None, "district_badges": None, "city_footprints": None},
    })
    print(f"    {len(rows)} official city indicator rows; no fabricated job districts; {len(unmapped)} source rows outside selected NE cities")

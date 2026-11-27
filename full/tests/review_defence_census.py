"""Review national-only 2020 census active-duty appendix tables.

Read-only OCR inputs; writes reviewed CSV/provenance after exact two-pass and arithmetic checks.
Run from full/: `PYTHONPATH=. python3 tests/review_defence_census.py`.
"""

from pipeline.sources.official_review import REVIEWED
from review_official_tables import column, write_review

SOURCE = "nbs_census_2020"
AGE_ENTITIES = [("total", "总计"), ("under_18", "18岁以下")] + [(f"age_{age}", f"{age}岁") for age in range(18, 60)] + [("age_60_plus", "60岁及以上")]
EDU_ENTITIES = [
    ("total", "总计"), ("primary", "小学"), ("junior_secondary", "初中"), ("senior_secondary", "高中"),
    ("college", "大学专科"), ("bachelor", "大学本科"), ("master", "硕士研究生"), ("doctorate", "博士研究生"),
]
COMMON = ("people", 2020, "national active-duty military personnel", "2020 census national active-duty appendix")


def rows_for(table, entities, specs):
    columns = [column(SOURCE, table, x, y0=145, y1=1650, tolerance=35) for x, _ in specs]
    assert all(len(pairs) == len(entities) for pairs in columns), [len(pairs) for pairs in columns]
    rows = []
    for index, (entity_id, name) in enumerate(entities):
        for (field, pairs) in zip((field for _, field in specs), columns):
            original, enhanced = pairs[index]
            a = original["text"].replace(",", "")
            b = enhanced["text"].replace(",", "")
            assert a == b, (table, name, field, a, b)
            rows.append({
                "id": entity_id, "name": name, "field": field, "value": a,
                "unit": COMMON[0], "year": str(COMMON[1]), "universe": COMMON[2], "sample": COMMON[3],
                "ocr_initial": original["text"], "ocr_second": enhanced["text"], "double_ocr_match": "true", "ne_id": "",
            })
    return rows


def age():
    specs = [(190, "active_duty_total"), (305, "active_duty_male"), (422, "active_duty_female")]
    rows = rows_for("fu0101", AGE_ENTITIES, specs)
    by_id = {}
    for row in rows:
        by_id.setdefault(row["id"], {})[row["field"]] = int(row["value"])
    assert len(by_id) == 45
    totals = by_id["total"]
    assert totals == {"active_duty_total": 2000000, "active_duty_male": 1923562, "active_duty_female": 76438}
    for entity_id, values in by_id.items():
        if entity_id == "total":
            continue
        assert values["active_duty_male"] + values["active_duty_female"] == values["active_duty_total"], (entity_id, values)
    for field in ("active_duty_total", "active_duty_male", "active_duty_female"):
        assert sum(values[field] for entity_id, values in by_id.items() if entity_id != "total") == totals[field]
    write_review(SOURCE, "fu0101", "中国人民解放军现役军人的年龄构成", rows,
        "National-only 2020 census appendix, unit 人. All 45 published rows (total plus 44 age rows) and all three columns match across original/enhanced OCR. Every age row male+female equals total; all age rows sum exactly to the published national total and sex controls. No regional/duty-station inference.")


def education():
    rows = rows_for("fu0103", EDU_ENTITIES, [(460, "active_duty_education_count")])
    assert len(rows) == 8
    values = {row["id"]: int(row["value"]) for row in rows}
    assert values["total"] == 2000000
    assert sum(value for key, value in values.items() if key != "total") == values["total"]
    write_review(SOURCE, "fu0103", "中国人民解放军现役军人的受教育程度构成", rows,
        "National-only 2020 census appendix, unit 人. Total plus seven education categories match across original/enhanced OCR and sum exactly to 2,000,000. These are published national counts, not current personnel or provincial distributions.")


if __name__ == "__main__":
    age()
    education()
    print(f"Reviewed outputs under {REVIEWED / SOURCE}")

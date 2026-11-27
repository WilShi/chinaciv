"""Generate reviewed long-form extracts from two saved OCR passes.

Each table function asserts its expected row order and exact numeric agreement. This utility is not build-time code.
"""

import csv
import hashlib
import json
from pathlib import Path
import re
import sys

from pipeline.china_mapping import PROVINCES
from pipeline.sources.official_review import COLUMNS, REVIEWED, sha256

ROOT = Path(__file__).resolve().parents[1]
MAINLAND = [p for p in PROVINCES if p[4]]


def ocr(source, table, label):
    return json.loads((REVIEWED / "ocr" / source / f"{table}.jpg.{label}.json").read_text())


def column(source, table, x, y0=150, y1=1450, tolerance=30):
    passes = []
    for label in ("original", "enhanced"):
        rows = [r for r in ocr(source, table, label)["items"] if re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", r["text"].replace(",", "")) and abs(r["x"] - x) <= tolerance and y0 <= r["y"] <= y1]
        passes.append(sorted(rows, key=lambda r: r["y"]))
    a, b = passes
    if len(a) != len(b) or not a:
        raise ValueError(f"OCR row count mismatch {source}/{table}: {len(a)} vs {len(b)}")
    return list(zip(a, b))


def province_rows(source, table, x, field, unit, year, universe, sample, include_national=True, allow_mismatch=None, **kwargs):
    pairs = column(source, table, x, **kwargs)
    entities = ([("000000", "全国")] if include_national else []) + [(p[0], p[3]) for p in MAINLAND]
    if len(pairs) != len(entities):
        raise ValueError(f"expected {len(entities)} province/control rows for {table}, got {len(pairs)}")
    rows = []
    for (adcode, name), (a, b) in zip(entities, pairs):
        if a["text"].replace(",", "") != b["text"].replace(",", ""):
            if allow_mismatch and (adcode, field) in allow_mismatch:
                continue
            raise ValueError(f"OCR mismatch {table}/{name}: {a['text']} vs {b['text']}")
        rows.append({"id": adcode, "name": name, "field": field, "value": a["text"].replace(",", ""), "unit": unit, "year": str(year), "universe": universe, "sample": sample, "ocr_initial": a["text"], "ocr_second": b["text"], "double_ocr_match": "true", "ne_id": ""})
    return rows


def province_columns(source, table, specs, include_national=True, allow_mismatch=None, **kwargs):
    entities = ([("000000", "全国")] if include_national else []) + [(p[0], p[3]) for p in MAINLAND]
    columns = [column(source, table, spec[0], **kwargs) for spec in specs]
    if any(len(pairs) != len(entities) for pairs in columns):
        raise ValueError(f"wrong multi-column row counts for {table}: {[len(p) for p in columns]}")
    rows = []
    for i, (adcode, name) in enumerate(entities):
        for (x, field, unit, year, universe, sample), pairs in zip(specs, columns):
            a, b = pairs[i]
            if a["text"].replace(",", "") != b["text"].replace(",", ""):
                if allow_mismatch and (adcode, field) in allow_mismatch:
                    continue
                raise ValueError(f"OCR mismatch {table}/{name}/{field}: {a['text']} vs {b['text']}")
            rows.append({"id": adcode, "name": name, "field": field, "value": a["text"].replace(",", ""), "unit": unit, "year": str(year), "universe": universe, "sample": sample, "ocr_initial": a["text"], "ocr_second": b["text"], "double_ocr_match": "true", "ne_id": ""})
    return rows


def write_review(source, table, title, rows, notes, rejected_fields=None):
    out = REVIEWED / source
    out.mkdir(parents=True, exist_ok=True)
    csv_path = out / f"{table}.csv"
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    image_path = ROOT / "data" / "cache" / source / f"{table}.jpg"
    review = {
        "table_title": title, "row_order_reviewed": True, "verification": "two independent RapidOCR passes: original and autocontrast/sharpened image; exact normalized numeric token agreement",
        "accepted_rows": len(rows), "source_sha256": sha256(image_path), "csv_sha256": sha256(csv_path),
        "ocr_original_sha256": sha256(REVIEWED / "ocr" / source / f"{table}.jpg.original.json"),
        "ocr_enhanced_sha256": sha256(REVIEWED / "ocr" / source / f"{table}.jpg.enhanced.json"),
        "notes": notes, "rejected_fields": rejected_fields or [],
    }
    (out / f"{table}.review.json").write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n")
    print(f"{source}/{table}: {len(rows)} double-verified rows")


def c02():
    rows = province_rows("nbs_yearbook_2025", "C02-05", 906, "year_end_population_10k", "10,000 people", 2024, "province year-end resident population", "official yearbook annual series", y1=1400)
    write_review("nbs_yearbook_2025", "C02-05", "分地区年末人口数", rows, "2024 column; source unit 万人. National row retained as a control, not summed with provinces. Conversion to people is exactly ×10,000 downstream.")


def c03():
    rows = province_rows("nbs_yearbook_2025", "C03-09", 143.6, "nbs_gdp_100m_cny", "100 million CNY", 2024, "province gross regional product at current prices", "official yearbook 2024 table", include_national=False, y0=200, y1=1400)
    prior = {r["adcode"]: r["nbs_yearbook_2024_gdp_100m_cny"] for r in csv.DictReader((ROOT.parent / "data" / "reviewed" / "nbs_gdp_2024.csv").open())}
    for row in rows:
        if row["id"] in prior and float(prior[row["id"]]) != float(row["value"]):
            raise ValueError(f"new OCR differs from prior independently reviewed GDP extract: {row}")
    write_review("nbs_yearbook_2025", "C03-09", "地区生产总值（2024年）", rows, "Total GRP column; source unit 亿元. Matches the prior independently reviewed root CSV for all 31 provinces. Kept separate from Wikipedia 2024(r); conversion to million CNY is ×100 downstream.")


def c04():
    source = "nbs_yearbook_2025"
    sample = "official yearbook year-end employment estimates"
    common = ("10,000 people", 2024, "employed people at year end", sample)
    specs = [(141.5, "employment_total_10k", *common), (391, "employment_primary_10k", *common), (470, "employment_secondary_10k", *common), (552, "employment_tertiary_10k", *common)]
    rows = province_columns(source, "C04-03", specs, allow_mismatch={("540000", "employment_tertiary_10k")}, y0=150, y1=1400)
    by_id = {}
    for row in rows:
        by_id.setdefault(row["id"], {})[row["field"]] = int(row["value"])
    for adcode, v in by_id.items():
        if "employment_tertiary_10k" not in v:
            assert adcode == "540000"
            continue
        assert v["employment_primary_10k"] + v["employment_secondary_10k"] + v["employment_tertiary_10k"] == v["employment_total_10k"], (adcode, v)
    write_review(source, "C04-03", "分地区就业人员构成（2024年底数）", rows, "Source publishes counts in 万人, not percentages. Three-sector counts sum exactly to total employment for every fully verified control/province row. Tibet tertiary is omitted because OCR read 99 versus 66; its sector shares remain null rather than inferred from arithmetic. Shares are derived downstream only where all four cells verify.", rejected_fields=["540000/employment_tertiary_10k: original 99, enhanced 66"])


def c06():
    rows = province_rows("nbs_yearbook_2025", "C06-18", 693, "disposable_income_cny_per_person", "CNY per person per year", 2024, "all residents per-capita disposable income", "official yearbook annual household income series", y0=140, y1=1400)
    write_review("nbs_yearbook_2025", "C06-18", "分地区居民人均可支配收入", rows, "2024 column, all residents, CNY/person/year. This is per-capita disposable income, not median household income. National row is a publisher control and is not a sum of provinces.")


def c20():
    source = "nbs_yearbook_2025"
    universe = "industrial enterprises above designated size"
    sample = "official yearbook 2024 R&D and patent table"
    specs = [(148.5, "rd_personnel_fte_person_years", "person-years (full-time equivalent)", 2024, universe, sample), (237, "rd_expenditure_10k_cny", "10,000 CNY", 2024, universe, sample)]
    rows = province_columns(source, "C20-07", specs, y0=170, y1=1400)
    write_review(source, "C20-07", "分地区规模以上工业企业研究与试验发展（R&D）活动及专利情况（2024年）", rows, "R&D personnel is full-time equivalent person-years; expenditure source unit is 万元. Scope is industrial enterprises above designated size, not all economy or higher education. Conversion to million CNY is ÷100 downstream.")


def c21():
    field = "higher_education_enrolled_students"
    rows = province_rows("nbs_yearbook_2025", "C21-14", 504.5, field, "people", 2024, "students enrolled in regular and vocational undergraduate/specialist programmes", "official yearbook 2024 education table", allow_mismatch={("630000", field)}, y0=150, y1=1400)
    write_review("nbs_yearbook_2025", "C21-14", "分地区普通、职业本专科学生情况（2024年）", rows, "Total enrolled students (在校生数 合计), people. Not admissions, graduates, academic staff, or university R&D. Qinghai is omitted because OCR read 88598 versus 86588; no replacement is inferred.", rejected_fields=["630000/higher_education_enrolled_students: original 88598, enhanced 86588"])


CITIES = [
    ("110000", "北京", "ne-1159151595"), ("120000", "天津", "ne-1159151381"), ("130100", "石家庄", "ne-1159149907"),
    ("140100", "太原", "ne-1159151365"), ("150100", "呼和浩特", "ne-1159149941"), ("210100", "沈阳", "ne-1159151377"),
    ("210200", "大连", "ne-1159149913"), ("220100", "长春", "ne-1159151393"), ("230100", "哈尔滨", "ne-1159151397"),
    ("310000", "上海", "ne-1159151605"), ("320100", "南京", "ne-1159151385"), ("330100", "杭州", "ne-1159151387"),
    ("330200", "宁波", "ne-1159149925"), ("340100", "合肥", "ne-1159149793"), ("350100", "福州", "ne-1159151329"),
    ("350200", "厦门", "ne-1159149129"), ("360100", "南昌", "ne-1159151383"), ("370100", "济南", "ne-1159151379"),
    ("370200", "青岛", "ne-1159149917"), ("410100", "郑州", "ne-1159151375"), ("420100", "武汉", "ne-1159151367"),
    ("430100", "长沙", "ne-1159151369"), ("440100", "广州", "ne-1159151331"), ("440300", "深圳", "ne-1159151215"),
    ("450100", "南宁", "ne-1159151323"), ("460100", "海口", "ne-1159146977"), ("500000", "重庆", "ne-1159151327"),
    ("510100", "成都", "ne-1159151533"), ("520100", "贵阳", "ne-1159151325"), ("530100", "昆明", "ne-1159151371"),
    ("540100", "拉萨", ""), ("610100", "西安", "ne-1159151363"), ("620100", "兰州", "ne-1159151321"),
    ("630100", "西宁", ""), ("640100", "银川", ""), ("650100", "乌鲁木齐", "ne-1159151531"),
]


def c25():
    source = "nbs_yearbook_2025"
    universe = "administrative city including municipal counties"
    sample = "official yearbook 2024 provincial-capital/separately-planned-city table"
    specs = [(157, "city_gdp_100m_cny", "100 million CNY"), (1033, "city_higher_education_students", "people"), (1227, "city_doctors", "people")]
    columns = [column(source, "C25-02", x, y0=200, y1=1500) for x, _, _ in specs]
    if any(len(pairs) != len(CITIES) for pairs in columns):
        raise ValueError(f"wrong city table row counts: {[len(p) for p in columns]}")
    rows = []
    for i, (adcode, name, ne_id) in enumerate(CITIES):
        for (x, field, unit), pairs in zip(specs, columns):
            a, b = pairs[i]
            if a["text"].replace(",", "") != b["text"].replace(",", ""):
                if (adcode, field) == ("410100", "city_doctors"):
                    continue
                raise ValueError(f"city OCR mismatch {name}/{field}: {a['text']} vs {b['text']}")
            rows.append({"id": adcode, "name": name, "field": field, "value": a["text"].replace(",", ""), "unit": unit, "year": "2024", "universe": universe, "sample": sample, "ocr_initial": a["text"], "ocr_second": b["text"], "double_ocr_match": "true", "ne_id": ne_id})
    write_review(source, "C25-02", "省会城市和计划单列市主要指标（2024年）", rows, "Thirty-six reviewed administrative-city rows in printed order, including municipal counties. NE IDs are explicit reviewed links for 33 points present in the selected city layer; Lhasa/Xining/Yinchuan remain official rows without a selected NE join. No city population exists in this table, so no city per-capita GDP is derived. Hospital counts are omitted because original/enhanced passes miss different rows; Zhengzhou physicians are omitted for 89665 versus 59968. These indicators do not create employer-location districts or LQs.", rejected_fields=["city_hospitals: incomplete in both OCR passes", "410100/city_doctors: original 89665, enhanced 59968"])


def c22():
    field = "health_technicians_per_1000"
    rows = province_rows("nbs_yearbook_2025", "C22-03", 143.4, field, "people per 1,000 population", 2024, "health technical personnel per 1,000 residents", "official yearbook 2024 regional table", include_national=False, allow_mismatch={("500000", field)}, y0=1000, y1=2150)
    write_review("nbs_yearbook_2025", "C22-03", "每千人口卫生技术人员", rows, "Regional 2024 section, total health technical personnel per 1,000 population. The upper national time series is not mixed into province rows. Chongqing is omitted for OCR 688 versus 8.89. This is a health-resource measure, not wellbeing, insurance, or disease prevalence.", rejected_fields=["500000/health_technicians_per_1000: original 688, enhanced 8.89"])


def c23():
    rows = province_rows("nbs_yearbook_2025", "C23-25", 150, "public_libraries", "institutions", 2024, "public libraries", "official yearbook 2024 public-library table", y0=170, y1=1400)
    write_review("nbs_yearbook_2025", "C23-25", "分地区公共图书馆基本情况（2024年）", rows, "Public-library institution counts (公共图书馆 个). National total is a control, not a sum of selected city records. This is cultural infrastructure, not visits, adherents, or wellbeing.")


def c16():
    rows = province_rows("nbs_yearbook_2025", "C16-13", 160, "freight_volume_10k_tonnes", "10,000 metric tonnes", 2024, "freight volume by all published modes", "official yearbook 2024 regional freight table", y0=140, y1=1400)
    write_review("nbs_yearbook_2025", "C16-13", "分地区货运量（2024年）", rows, "Total freight volume, source unit 万吨 (10,000 metric tonnes). The separate 不分地区 row (civil aviation, pipelines etc.) is explicitly excluded from province mapping. Modal blanks are not converted to zero and modes are not shipped in this phase. Province totals are not origin-destination flows or shipment routes.")


AGE_X = [377.5, 638.5, 899.5, 1160.5, 1421, 1682, 1942.5, 2204.5, 2465, 2726.5, 2987.5, 3248.5, 3509, 3770, 4031, 4292, 4553, 4814, 5074, 5335, 5596, 5857]
AGE_LABELS = ["0", "1-4", "5-9", "10-14", "15-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65-69", "70-74", "75-79", "80-84", "85-89", "90-94", "95-99", "100+"]


def a0105():
    source = "nbs_census_2020"
    common = ("people", 2020, "all residents by five-year age band", "2020 census full count (short form)")
    specs = [(130, "census_age_total", "people", 2020, "all residents", "2020 census full count (short form)")] + [(x, f"age_group_{i:02d}", *common) for i, x in enumerate(AGE_X)]
    entities = [("000000", "全国")] + [(p[0], p[3]) for p in MAINLAND]
    docs = {label: ocr(source, "A0105", label)["items"] for label in ("original", "enhanced")}
    totals = {}
    for label, items in docs.items():
        totals[label] = sorted([r for r in items if re.fullmatch(r"[0-9]+", r["text"]) and abs(r["x"] - 130) <= 30 and 160 <= r["y"] <= 1400], key=lambda r: r["y"])
        assert len(totals[label]) == len(entities)
    rows, rejected = [], []
    for i, (adcode, name) in enumerate(entities):
        candidate, problems = [], []
        for x, field, unit, year, universe, sample in specs:
            found = {}
            for label in ("original", "enhanced"):
                y = totals[label][i]["y"]
                near = [r for r in docs[label] if re.fullmatch(r"[0-9]+", r["text"]) and abs(r["x"] - x) <= 30 and abs(r["y"] - y) < 5]
                if len(near) != 1:
                    problems.append(f"{field}/{label}:{len(near)} tokens")
                else:
                    found[label] = near[0]
            if len(found) == 2 and found["original"]["text"] != found["enhanced"]["text"]:
                problems.append(f"{field}:{found['original']['text']} vs {found['enhanced']['text']}")
            if len(found) == 2:
                candidate.append({"id": adcode, "name": name, "field": field, "value": found["original"]["text"], "unit": unit, "year": str(year), "universe": universe, "sample": sample, "ocr_initial": found["original"]["text"], "ocr_second": found["enhanced"]["text"], "double_ocr_match": "true", "ne_id": ""})
        if not problems:
            values = {row["field"]: int(row["value"]) for row in candidate}
            if sum(values[f"age_group_{j:02d}"] for j in range(22)) != values["census_age_total"]:
                problems.append("age bands do not sum to total")
        if problems:
            rejected.append(f"{adcode}/{name}: " + "; ".join(problems))
        else:
            rows.extend(candidate)
    assert len(rows) >= 25 * 23, f"too few complete age rows: {len(rows) // 23}"
    write_review(source, "A0105", "各地区分年龄、性别的人口", rows, "Tiled double OCR for published total plus 22 age-band subtotal columns: " + ", ".join(f"{i:02d}={label}" for i, label in enumerate(AGE_LABELS)) + ". Only complete rows whose components double-match and sum exactly to the published total are accepted. Broad age groups are derived downstream only from complete rows.", rejected_fields=rejected)


EDU_SPECS = [
    (130, "education_age_3plus_total", "3岁及以上人口 合计"),
    (380.5, "education_no_school", "未上过学"),
    (644.5, "education_preschool", "学前教育"),
    (908.5, "education_primary", "小学"),
    (1172.5, "education_junior_secondary", "初中"),
    (1436.5, "education_senior_secondary", "高中"),
    (1700.5, "education_college", "大学专科"),
    (1964.5, "education_bachelor", "大学本科"),
    (2228.5, "education_master", "硕士研究生"),
    (2492.5, "education_doctorate", "博士研究生"),
]


def a0106():
    source = "nbs_census_2020"
    entities = [("000000", "全国")] + [(p[0], p[3]) for p in MAINLAND]
    docs = {label: ocr(source, "A0106", label)["items"] for label in ("original", "enhanced")}
    totals = {}
    for label, items in docs.items():
        totals[label] = sorted([r for r in items if re.fullmatch(r"[0-9]+", r["text"]) and abs(r["x"] - 130) <= 30 and 160 <= r["y"] <= 1400], key=lambda r: r["y"])
        assert len(totals[label]) == len(entities)
    rows, rejected = [], []
    for i, (adcode, name) in enumerate(entities):
        candidate, problems = [], []
        for x, field, label_zh in EDU_SPECS:
            found = {}
            for label in ("original", "enhanced"):
                y = totals[label][i]["y"]
                near = [r for r in docs[label] if re.fullmatch(r"[0-9]+", r["text"]) and abs(r["x"] - x) <= 30 and abs(r["y"] - y) < 5]
                if len(near) != 1:
                    problems.append(f"{field}/{label}:{len(near)} tokens")
                else:
                    found[label] = near[0]
            if len(found) == 2 and found["original"]["text"] != found["enhanced"]["text"]:
                problems.append(f"{field}:{found['original']['text']} vs {found['enhanced']['text']}")
            if len(found) == 2:
                candidate.append({"id": adcode, "name": name, "field": field, "value": found["original"]["text"], "unit": "people", "year": "2020", "universe": "population age 3 and above by highest education category", "sample": "2020 census full count (short form)", "ocr_initial": found["original"]["text"], "ocr_second": found["enhanced"]["text"], "double_ocr_match": "true", "ne_id": ""})
        if not problems:
            values = {row["field"]: int(row["value"]) for row in candidate}
            if sum(values[field] for _, field, _ in EDU_SPECS[1:]) != values["education_age_3plus_total"]:
                problems.append("education categories do not sum to age 3+ total")
        if problems:
            rejected.append(f"{adcode}/{name}: " + "; ".join(problems))
        else:
            rows.extend(candidate)
    assert len(rows) >= 25 * len(EDU_SPECS), f"too few complete education rows: {len(rows) // len(EDU_SPECS)}"
    write_review(source, "A0106", "各地区分性别、受教育程度的3岁及以上人口", rows, "Age 3+ full-count census table. Only rows where all nine categories and total double-match and sum exactly are accepted. College-and-above is derived downstream as junior college + bachelor + master + doctorate, divided by the age 3+ total; it is not a bachelor's-degree measure.", rejected_fields=rejected)


def a0701():
    source = "nbs_census_2020"
    universe = "people whose household registration is outside their current township/town/subdistrict"
    sample = "2020 census full count (short form)"
    common = ("people", 2020, universe, sample)
    specs = [
        (130, "migration_total", *common),
        (400, "migration_within_province", *common),
        (1208, "migration_outside_province", *common),
    ]
    rows = province_columns(source, "A0701", specs, y0=200, y1=1450)
    by_id = {}
    for row in rows:
        by_id.setdefault(row["id"], {})[row["field"]] = int(row["value"])
    for adcode, values in by_id.items():
        assert values["migration_within_province"] + values["migration_outside_province"] == values["migration_total"], (adcode, values)
    write_review(source, "A0701", "全国按现住地、户口登记地、性别分的户口登记地在外乡镇街道的人口", rows, "Full-count 2020 census table, not the long-form migration sample. Within-province and outside-province counts sum exactly to the published total for every control/province row. City-district/intra-province subcategories are omitted because three direct OCR cells did not match. These are household-registration location categories, never birthplace or foreign-born measures.", rejected_fields=["migration_city_district_separation", "migration_intra_province"])


if __name__ == "__main__":
    globals()[sys.argv[1].lower()]()

"""Review the double-OCR-verified 2024 column of NBS 16-25 coastal-port throughput."""

from review_official_tables import column, write_review

SOURCE = "nbs_yearbook_2025"
TABLE = "C16-25"
ENTITIES = [
    ("total", "总计"), ("dalian", "大连"), ("yingkou", "营口"), ("qinhuangdao", "秦皇岛"),
    ("tianjin", "天津"), ("yantai", "烟台"), ("weihai", "威海"), ("qingdao", "青岛"),
    ("rizhao", "日照"), ("shanghai", "上海"), ("lianyungang", "连云港"), ("ningbo_zhoushan", "宁波-舟山"),
    ("taizhou", "台州"), ("wenzhou", "温州"), ("fuzhou", "福州"), ("xiamen", "厦门"),
    ("shantou", "汕头"), ("shenzhen", "深圳"), ("guangzhou", "广州"), ("zhanjiang", "湛江"),
    ("beihai", "北海"), ("fangcheng", "防城"), ("haikou", "海口"), ("basuo", "八所"),
]


def main():
    pairs = column(SOURCE, TABLE, 906, y0=140, y1=940, tolerance=35)
    assert len(pairs) == len(ENTITIES) == 24, len(pairs)
    rows = []
    for (port_id, name), (original, enhanced) in zip(ENTITIES, pairs):
        a = original["text"].replace(",", "")
        b = enhanced["text"].replace(",", "")
        assert a == b, (name, a, b)
        rows.append({
            "id": port_id, "name": name, "field": "coastal_cargo_throughput_10k_tonnes", "value": a,
            "unit": "10,000 metric tonnes", "year": "2024", "universe": "named coastal ports above designated size",
            "sample": "official yearbook coastal-port historical table", "ocr_initial": original["text"],
            "ocr_second": enhanced["text"], "double_ocr_match": "true", "ne_id": "",
        })
    values = {row["id"]: int(row["value"]) for row in rows}
    assert values["total"] == 1121779
    assert values["shanghai"] == 78959
    assert values["ningbo_zhoushan"] == 137709
    assert values["shenzhen"] == 31790
    write_review(SOURCE, TABLE, "沿海港口货物吞吐量", rows,
        "2024 column only: national total plus 23 named coastal ports, source unit 万吨 (10,000 metric tonnes). The national total is a published control, not a required sum of the 23 displayed ports. Historical columns are not used. Names preserve the printed row order and are not a throughput rank. Coordinates are independently unreviewed and remain null downstream. Footnotes on Ningbo-Zhoushan/Yantai/Xiamen historical scope do not alter the selected 2024 values.")


if __name__ == "__main__":
    main()

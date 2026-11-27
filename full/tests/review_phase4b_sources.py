"""Independently compare Phase 4B reviewed CSVs with frozen MOE XLS/PDF bytes.

Optional review tool: run from full/ with `PYTHONPATH=.ocr-tools python3 tests/review_phase4b_sources.py`.
Install xlrd into .ocr-tools and poppler's pdftotext on the host first. This script is read-only;
normal application builds and unit tests do not require xlrd or pdftotext.
"""

import csv
import hashlib
import json
import re
import subprocess
from pathlib import Path

import xlrd

ROOT = Path(__file__).resolve().parents[1]
REVIEWED = ROOT.parent / "data" / "reviewed"
CACHE = ROOT / "data" / "cache"


def csv_rows(name):
    with (REVIEWED / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def text(value):
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def workbook_rows(filename, regular):
    sheet = xlrd.open_workbook(str(CACHE / "moe_2026" / filename)).sheet_by_index(0)
    title = text(sheet.cell_value(1, 0))
    assert "截至2026年6月17日" in title, title
    output = []
    province = None
    for index in range(3, sheet.nrows):
        row = [text(value) for value in sheet.row_values(index)]
        if row[0] and not row[1]:
            match = re.fullmatch(r"(.+?)（(\d+)所）", row[0])
            assert match, (index, row)
            province = match.group(1)
            continue
        if not any(row):
            continue
        assert province and row[0].isdigit(), (index, row)
        if regular:
            assert len(row) == 7
            item = dict(zip(("name", "institution_code", "authority", "city", "level", "note"), row[1:]))
        else:
            assert len(row) == 5
            item = dict(zip(("name", "institution_code", "authority", "note"), row[1:]))
        output.append({"province_section": province, **item})
    return output


def verify_workbooks():
    for filename, csv_name, regular, count in (
        ("moe_2026_regular.xls", "moe_regular_2026.csv", True, 2952),
        ("moe_2026_adult.xls", "moe_adult_2026.csv", False, 244),
    ):
        actual = workbook_rows(filename, regular)
        expected = csv_rows(csv_name)
        assert len(actual) == len(expected) == count
        for index, (source, reviewed) in enumerate(zip(actual, expected), 1):
            assert source == reviewed, (csv_name, index, source, reviewed)
        print(f"PASS {filename}: all {count} rows and every reviewed field match {csv_name}")


def verify_designations():
    pdf = CACHE / "double_first_class_2022" / "double_first_class_2022.pdf"
    result = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True)
    compact = re.sub(r"\s+", "", result.stdout)
    rows = csv_rows("double_first_class_2022.csv")
    assert len(rows) == 147
    positions = []
    for row in rows:
        marker = row["designation_name"] + "："
        position = compact.find(marker)
        assert position >= 0, row["designation_name"]
        positions.append(position)
    assert positions == sorted(positions) and len(set(positions)) == 147
    for index, row in enumerate(rows):
        end = positions[index + 1] if index + 1 < len(rows) else len(compact)
        section = compact[positions[index]:end]
        expected = row["designation_name"] + "：" + row["raw_disciplines"]
        assert section.startswith(expected), (row["designation_name"], expected, section[:len(expected) + 100])
        reviewed_disciplines = row["disciplines"].split("|") if row["disciplines"] else []
        source_disciplines = [] if "自主确定" in row["raw_disciplines"] else row["raw_disciplines"].split("、")
        assert reviewed_disciplines == source_disciplines
        assert (row["self_defined"].strip().lower() == "true") == ("自主确定" in row["raw_disciplines"])
    print("PASS double_first_class_2022.pdf: all 147 ordered names, raw disciplines and self-defined flags match the reviewed CSV")


def verify_hashes():
    for source in ("moe_2026", "double_first_class_2022"):
        manifest = json.loads((CACHE / source / "manifest.json").read_text())
        for filename, entry in manifest.items():
            body = (CACHE / source / filename).read_bytes()
            assert len(body) == entry["bytes"]
            assert hashlib.sha256(body).hexdigest() == entry["sha256"]
    print("PASS source manifests: every frozen Phase 4B MOE/PDF byte matches its SHA-256 and size")


if __name__ == "__main__":
    verify_hashes()
    verify_workbooks()
    verify_designations()

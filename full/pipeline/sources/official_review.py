"""Strict loader for reviewed long-form transcriptions of official image tables."""

import csv
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
from pathlib import Path

from ..core.paths import ROOT
from ._cache import verify

REVIEWED = ROOT / "data" / "reviewed"
COLUMNS = ["id", "name", "field", "value", "unit", "year", "universe", "sample", "ocr_initial", "ocr_second", "double_ocr_match", "ne_id"]


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def number_token(value):
    text = str(value).strip().replace(",", "").replace("，", "")
    try:
        number = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError(f"non-numeric reviewed/OCR token: {value!r}") from exc
    if not number.is_finite():
        raise ValueError(f"non-finite reviewed/OCR token: {value!r}")
    return number


def read_table(source, table):
    image = f"{table}.jpg"
    _, image_entry = verify(source, image)
    base = REVIEWED / source / table
    csv_path = base.with_suffix(".csv")
    review_path = base.with_suffix(".review.json")
    review = json.loads(review_path.read_text())
    if review.get("source_sha256") != image_entry["sha256"] or review.get("csv_sha256") != sha256(csv_path):
        raise ValueError(f"review provenance mismatch: {source}/{table}")
    for label in ("original", "enhanced"):
        ocr_path = REVIEWED / "ocr" / source / f"{image}.{label}.json"
        if review.get(f"ocr_{label}_sha256") != sha256(ocr_path):
            raise ValueError(f"OCR evidence hash mismatch: {source}/{table}/{label}")
        ocr = json.loads(ocr_path.read_text())
        if ocr.get("source_sha256") != image_entry["sha256"]:
            raise ValueError(f"OCR source mismatch: {source}/{table}/{label}")
    values = {}
    fields = {}
    records = []
    with csv_path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != COLUMNS:
            raise ValueError(f"wrong reviewed CSV columns: {source}/{table}: {reader.fieldnames}")
        for row in reader:
            if row["double_ocr_match"] != "true":
                raise ValueError(f"unverified row entered production extract: {source}/{table}: {row}")
            value = float(number_token(row["value"]))
            if not math.isfinite(value) or number_token(row["ocr_initial"]) != number_token(row["value"]) or number_token(row["ocr_second"]) != number_token(row["value"]):
                raise ValueError(f"reviewed value differs from double OCR: {source}/{table}: {row}")
            entity = values.setdefault(row["id"], {"name": row["name"], "ne_id": row["ne_id"] or None, "values": {}})
            if entity["name"] != row["name"] or row["field"] in entity["values"]:
                raise ValueError(f"duplicate/inconsistent reviewed entity-field: {source}/{table}: {row}")
            entity["values"][row["field"]] = int(value) if value.is_integer() else value
            year = int(row["year"])
            metadata = {"unit": row["unit"], "year": year, "universe": row["universe"], "sample": row["sample"]}
            previous = fields.get(row["field"])
            if previous is not None and previous != metadata:
                raise ValueError(f"inconsistent field metadata: {source}/{table}/{row['field']}")
            fields[row["field"]] = metadata
            records.append({**row, "value": entity["values"][row["field"]], "year": year})
    if not records or len(records) != review.get("accepted_rows"):
        raise ValueError(f"review accepted-row count mismatch: {source}/{table}")
    return {**review, "table": table, "image": image, "values": values, "fields": fields, "records": records}


def read_tables(source, tables):
    return {table: read_table(source, table) for table in tables}

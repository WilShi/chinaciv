"""Normalize only the specified historical tables and vintages."""

import csv
import math
import re

from .mapping import MAINLAND_IDS, PROVINCE_BY_EN, PROVINCES

GDP_URL = "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_GDP"
POP_URL = "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_population"


def clean_name(value):
    return re.sub(r"\[(?:FN\s*)?\d+\]", "", str(value)).strip()


def integer(value):
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    text = str(value).replace(",", "").strip()
    if not text or text in {"*", "—", "nan"}:
        return None
    return int(float(text))


def read_economy(raw_dir):
    import pandas as pd

    gdp_table = pd.read_html(raw_dir / "List_of_Chinese_administrative_divisions_by_GDP.html")[3]
    pop_table = pd.read_html(raw_dir / "List_of_Chinese_administrative_divisions_by_population.html")[5]
    assert gdp_table.columns[0][0] == "year" and gdp_table.columns[2][0] == "2024(r)"
    gdp = {clean_name(name): integer(value) for name, value in zip(gdp_table.iloc[:, 0], gdp_table.iloc[:, 2])}
    pop = {clean_name(row["Administrative Division"]): integer(row["2020 [6]"]) for _, row in pop_table.iterrows()}
    result = {}
    for province_id, _, name_en, _, mainland in PROVINCES:
        result[province_id] = {
            "gdp2024": gdp.get(name_en) if mainland else None,
            "population2020": pop.get(name_en) if mainland else None,
        }
        if mainland and (result[province_id]["gdp2024"] is None or result[province_id]["population2020"] is None):
            raise ValueError(f"Missing mainland economic value: {name_en}")
    if len(gdp) < 31 or len(pop) < 31:
        raise ValueError("Unexpected source table coverage")
    return result


def write_economy_csv(values, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["province_id", "adcode", "name_en", "name_zh", "gdp_2024_revised_million_cny", "population_2020_census_people"])
        for province_id, adcode, name_en, name_zh, _ in PROVINCES:
            value = values[province_id]
            writer.writerow([
                province_id, adcode, name_en, name_zh,
                "" if value["gdp2024"] is None else value["gdp2024"],
                "" if value["population2020"] is None else value["population2020"],
            ])

"""Shared China metadata, units and null-safe economic records."""

from .china_mapping import MAINLAND_IDS, PROVINCE_BY_EN, PROVINCE_BY_ID, PROVINCES

ABBR = dict(zip(
    [p[0] for p in PROVINCES],
    "BJ TJ HE SX NM LN JL HL SH JS ZJ AH FJ JX SD HA HB HN GD GX HI CQ SC GZ YN XZ SN GS QH NX XJ TW HK MO".split(),
))
GDP_URL = "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_GDP"
POP_URL = "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_population"
DATAV_URL = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json"
CITIES_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson"
YIELD_KEYS = ["food", "production", "gold", "science", "culture"]


def empty_econ(population=None, gdp=None, gdp_year=None):
    return {
        "population": population, "employed": None,
        "yields": dict.fromkeys(YIELD_KEYS), "jobs": {},
        "median_income": None, "median_rent": None, "home_value": None,
        "unemployment": None, "rent_burden": None,
        "gdp": gdp, "gdp_year": gdp_year if gdp is not None else None,
        "growth": None, "growth_years": None,
    }


def ranks(rows, keys):
    for row in rows:
        row["ranks"] = dict.fromkeys(keys)
    for key in keys:
        def value(row):
            if key == "gdp_per_capita":
                return None
            return row.get(key) if key in ("population", "gdp", "growth") else row.get("yields", {}).get(key)
        ordered = sorted((r for r in rows if value(r) is not None), key=lambda r: (-value(r), r["id"] if "id" in r else r["fips"]))
        for rank, row in enumerate(ordered, 1):
            row["ranks"][key] = rank

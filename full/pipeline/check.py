"""Validate every implemented China contract and its provenance.

Diagnostics are PASS, NOTE, WARN, SKIP or FAIL. SKIP is reserved for an
explicit INPUT_MISSING condition; only FAIL makes the default command exit 1.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import math
import pkgutil
import re
from collections import Counter
from pathlib import Path

from .core.hexgrid import HexGrid
from .core.geo import MapProjection, Shape, polygons
from .core.paths import CACHE, INTERIM, RAW, WEB_DATA
from .core.fetch import read_manifest

REQUIRED = ["world.json", "cities.json", "states.json", "nation.json", "lenses.json", "sources.json", "counties.json"]
OPTIONAL = ["resources.json", "infrastructure.json", "military.json", "wonders.json", "trade.json", "citizens.json", "districts.json", "disasters.json", "admin_areas.json", "land_cover.json"]
YIELD_KEYS = ["food", "production", "gold", "science", "culture"]
LEVELS = ("PASS", "NOTE", "WARN", "SKIP", "FAIL")
BASELINE_SOURCES = {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"}
PHASE3_SOURCES = {"etopo_china", "natural_earth_hydro", "natural_earth_transport", "wri_power", "usgs_mrds", "ourairports", "caac_2024", "usgs_earthquakes"}
PHASE4A_SOURCES = {"nbs_yearbook_2025", "nbs_census_2020"}
PHASE4B_SOURCES = {"datav_cities", "moe_2026", "double_first_class_2022", "mof_defence_2025", "mva_veterans_2024"}
PHASE5A_SOURCES = {"mca_2023_codes", "datav_admin_geometry"}
PHASE5B_SOURCES = {"worldcover_2021"}
EXPECTED_SOURCES = BASELINE_SOURCES | PHASE3_SOURCES | PHASE4A_SOURCES | PHASE4B_SOURCES | PHASE5A_SOURCES | PHASE5B_SOURCES
CORE_LENSES = {"gdp", "population", "city_population", "elevation", "water_depth", "relief", "earthquakes", "landcover_tree_share"}
# Every official lens is a cell expansion of one explicitly named province field.
# Keeping the paths here makes the checker recompute values instead of merely counting lenses.
OFFICIAL_LENSES = {
    "nbs_gdp_2024": (("nbs_yearbook_2024",), "nbs_yearbook_2025", "economy", "百万 CNY", "int"),
    "year_end_population_2024": (("year_end_population_2024",), "nbs_yearbook_2025", "people", "人", "int"),
    "disposable_income_2024": (("disposable_income_2024",), "nbs_yearbook_2025", "prosperity", "CNY/人/年", "int"),
    "employment_tertiary_share_2024": (("employment_2024", "shares", "employment_tertiary"), "nbs_yearbook_2025", "work", "占就业人员比例", "pct"),
    "age_60_plus_share_2020": (("census_2020", "age", "shares", "age_60_plus"), "nbs_census_2020", "people", "占普查人口比例", "pct"),
    "college_plus_share_2020": (("census_2020", "education", "college_plus_share"), "nbs_census_2020", "knowledge", "占 3 岁及以上人口比例", "pct"),
    "migration_outside_share_2020": (("census_2020", "migration", "shares", "outside_province"), "nbs_census_2020", "people", "占人户分离人口比例", "pct"),
    "rd_expenditure_2024": (("rd_2024", "expenditure_million_cny"), "nbs_yearbook_2025", "knowledge", "百万 CNY", "float"),
    "students_2024": (("students_2024",), "nbs_yearbook_2025", "knowledge", "人", "int"),
    "health_technicians_2024": (("health_2024", "technicians_per_1000"), "nbs_yearbook_2025", "prosperity", "人/千人", "float"),
    "public_libraries_2024": (("culture_2024", "public_libraries"), "nbs_yearbook_2025", "culture", "个", "int"),
    "freight_2024": (("freight_2024", "volume_10k_tonnes"), "nbs_yearbook_2025", "commerce", "万吨", "int"),
}
EXPECTED_LENSES = CORE_LENSES | set(OFFICIAL_LENSES)
NBS_YEARBOOK_FILES = {"left.htm", "C03-09.jpg", "C02-05.jpg", "C04-03.jpg", "C06-18.jpg", "C25-02.jpg", "C20-07.jpg", "C21-14.jpg", "C22-03.jpg", "C23-25.jpg", "C16-13.jpg", "C16-25.jpg"}
NBS_CENSUS_FILES = {"left.htm", "A0105.jpg", "A0106.jpg", "A0701.jpg", "fu0101.jpg", "fu0103.jpg"}


class Report:
    def __init__(self, quiet=False):
        self.lines = []
        self.quiet = quiet

    def _add(self, level, msg):
        self.lines.append((level, msg))
        if not self.quiet:
            print(f"  {level:4}  {msg}")

    ok = lambda self, msg: self._add("PASS", msg)
    warn = lambda self, msg: self._add("WARN", msg)
    skip = lambda self, msg: self._add("SKIP", msg)
    fail = lambda self, msg: self._add("FAIL", msg)
    note = lambda self, msg: self._add("NOTE", msg)

    def section(self, title):
        if not self.quiet:
            print(f"\n[{title}]")

    def count(self, level):
        return sum(level == lv for lv, _ in self.lines)

    @property
    def failed(self):
        return self.count("FAIL") > 0


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def need_keys(r, what, obj, keys):
    if not isinstance(obj, dict):
        r.fail(f"{what}: expected object")
        return False
    missing = [k for k in keys if k not in obj]
    if missing:
        r.fail(f"{what}: missing {missing}")
        return False
    return True


def check_cells(r, name, values, n, lo=None, hi=None):
    if not isinstance(values, list) or len(values) != n:
        r.fail(f"{name}: expected {n} values")
        return False
    bad = [v for v in values if not isinstance(v, int) or isinstance(v, bool) or (lo is not None and v < lo) or (hi is not None and v > hi)]
    if bad:
        r.fail(f"{name}: {len(bad)} invalid/out-of-range values")
        return False
    return True


def check_world(r, world):
    if not need_keys(r, "world.json", world, ["version", "country", "grid", "width", "height", "owner", "county", "elev", "water", "relief", "cover", "pct", "states", "counties", "rivers", "geography", "inset"]):
        return None
    if world["version"] != 2 or world["country"] != "CN":
        r.fail("world.json: expected v2 China contract")
    grid = world["grid"]
    if not (grid.get("radius") == 25 and grid.get("cols", 0) > 0 and grid.get("rows", 0) > 0):
        r.fail(f"world.json: grid must use 25 km nominal radius, got {grid}")
        return None
    n = grid["cols"] * grid["rows"]
    states = world["states"]
    geo = world["geography"]
    if len(states) != 34 or len({s.get("fips") for s in states}) != 34:
        r.fail("world.json: expected exactly 34 unique provincial states")
    if len(geo) != 35 or sum(g.get("kind") == "province" for g in geo) != 34 or sum(g.get("id") == "100000_JD" for g in geo) != 1:
        r.fail("world.json: geography must contain 34 provinces plus 100000_JD")
    for g in geo:
        if not isinstance(g.get("main"), list) or not isinstance(g.get("inset"), list):
            r.fail(f"world.json geography {g.get('id')}: missing polygon arrays")
        if g.get("kind") == "province" and not g["main"] and not g["inset"]:
            r.fail(f"world.json geography {g.get('id')}: empty province")
    for key, lo, hi in (("owner", -1, 33), ("county", -1, -1), ("water", 0, 3)):
        check_cells(r, f"world.json {key}", world[key], n, lo, hi)
    if not isinstance(world["cover"], list) or len(world["cover"]) != n or any(v is not None and (not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 14) for v in world["cover"]):
        r.fail("world.json cover: expected nullable published WorldCover renderer IDs 1–14")
    expected_pct_keys = {"forest", "crop", "pasture", "grass", "shrub", "developed", "barren", "snow_ice", "water", "wetland", "mangroves", "moss_lichen"}
    if set(world["pct"]) != expected_pct_keys:
        r.fail("world.json pct: published class crosswalk keys are incomplete/unsupported")
    for key, values in world["pct"].items():
        if not isinstance(values, list) or len(values) != n or any(v is not None and (not is_num(v) or not 0 <= v <= 1) for v in values):
            r.fail(f"world.json pct {key}: expected full-grid null or measured shares in [0,1]")
    for i, cover in enumerate(world["cover"]):
        if cover is None and any(world["pct"][key][i] is not None for key in expected_pct_keys):
            r.fail(f"world.json land cover: uncovered cell {i} must remain null, never measured zero")
            break
        if cover is not None and (world["pct"]["forest"][i] is None or world["pct"]["pasture"][i] is not None):
            r.fail(f"world.json land cover: covered cell {i} needs measured classes and null pasture")
            break
    for key, lo, hi in (("elev", -12000, 10000), ("elev_max", -12000, 10000), ("relief", 0, 3)):
        values = world[key]
        if not isinstance(values, list) or len(values) != n or any(v is not None and (not isinstance(v, int) or isinstance(v, bool) or v < lo or v > hi) for v in values):
            r.fail(f"world.json {key}: expected {n} nullable integers in [{lo}, {hi}]")
    for i, water in enumerate(world["water"]):
        if water and world["relief"][i] is not None:
            r.fail("world.json relief: water cells must have null relief")
            break
        if water and world["elev"][i] is not None and world["elev"][i] > 0:
            r.fail("world.json elev: water depth must be <= 0")
            break
        if not water and world["elev"][i] is not None and world["relief"][i] is None:
            r.fail("world.json relief: land with elevation needs a derived relief class")
            break
    if world.get("physical", {}).get("land_with_elevation") != sum(o >= 0 and e is not None for o, e in zip(world["owner"], world["elev"])):
        r.fail("world.json physical: land elevation coverage total is wrong")
    if any(v != -1 for v in world["county"]) or world["counties"]:
        r.fail("world.json: provinces must not be relabelled as counties")
    if world.get("physical", {}).get("land_cover_status") != "partial_phase_5w_beijing_tianjin_hebei_shanxi_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan" or world.get("land_cover", {}).get("source") != "worldcover_2021":
        r.fail("world.json: Phase 5W must declare scoped WorldCover source/status")
    river_ids = [river.get("id") for river in world.get("rivers", [])]
    if len(river_ids) != len(set(river_ids)):
        r.fail("world.json rivers: IDs are not unique")
    for river in world.get("rivers", []):
        points = river.get("pts", [])
        if len(points) < 4 or len(points) % 2 or not all(is_num(v) for v in points):
            r.fail(f"world.json river {river.get('id')}: invalid point array")
        if river.get("source") != "natural_earth_hydro" or not river.get("direction"):
            r.fail(f"world.json river {river.get('id')}: missing source or direction caveat")
    owners = Counter(o for o in world["owner"] if o >= 0)
    if len(owners) != 34:
        r.fail(f"world.json: only {len(owners)} provinces have a selectable hex anchor")
    if not world["inset"].get("title") or "官方" not in world["inset"].get("note", ""):
        r.fail("world.json: inset needs title and map-compliance caveat")
    r.ok(f"world.json: {grid['cols']}×{grid['rows']} 25 km grid, {len(states)} provinces, 34+1 preserved features")
    return {"n": n, "grid": grid, "owner": world["owner"], "china_mask": world["china_mask"], "states": states,
            "elev": world["elev"], "relief": world["relief"], "pct": world["pct"], "width": world["width"], "height": world["height"]}


def check_econ(r, what, row, city=False):
    for key in ("population", "gdp", "employed", "median_income", "median_rent", "home_value", "unemployment", "rent_burden"):
        if key in row and row[key] is not None and not is_num(row[key]):
            r.fail(f"{what}: {key} is not number|null")
    if set(row.get("yields", {})) != set(YIELD_KEYS) or any(v is not None and not is_num(v) for v in row.get("yields", {}).values()):
        r.fail(f"{what}: invalid five-yield null/number contract")
    if row.get("growth") is not None or row.get("growth_years") is not None:
        r.fail(f"{what}: unavailable growth must be null")
    if row.get("gdp") is not None and row.get("gdp_year") != 2024:
        r.fail(f"{what}: GDP vintage is not 2024")
    if not city and row.get("population") is not None and row.get("population_year") != 2020:
        r.fail(f"{what}: population vintage is not 2020")


def value_at(row, path):
    value = row
    for key in path:
        if value is None:
            return None
        value = value.get(key)
    return value


def nullable_number(r, what, value, *, positive=False):
    if value is not None and (not is_num(value) or value < 0 or positive and value <= 0):
        r.fail(f"{what}: expected {'positive ' if positive else 'nonnegative '}number|null")


def check_share_group(r, what, row, keys, table, *, universe=None):
    if row is None:
        return
    if not need_keys(r, what, row, ["year", "sample", "total", "counts", "shares", "source_table"]):
        return
    if row["year"] != 2020 or row["sample"] != "census_full_count" or row["source_table"] != table:
        r.fail(f"{what}: wrong census vintage/sample/table")
    if universe is not None and row.get("universe") != universe:
        r.fail(f"{what}: wrong statistical universe")
    counts, shares = row["counts"], row["shares"]
    if not isinstance(counts, dict) or set(counts) != set(keys) or not isinstance(shares, dict) or set(shares) != set(keys):
        r.fail(f"{what}: count/share keys do not match the published categories")
        return
    if not isinstance(row["total"], int) or isinstance(row["total"], bool) or row["total"] <= 0:
        r.fail(f"{what}: total must be a positive integer")
        return
    if any(not isinstance(counts.get(k), int) or isinstance(counts.get(k), bool) or counts[k] < 0 for k in keys):
        r.fail(f"{what}: category counts must be nonnegative integers")
        return
    if sum(counts.values()) != row["total"]:
        r.fail(f"{what}: category counts do not reconcile to the table total")
    for key in keys:
        expected = counts[key] / row["total"]
        if not is_num(shares.get(key)) or not math.isclose(shares[key], expected, rel_tol=0, abs_tol=1e-12):
            r.fail(f"{what}: {key} share is not count ÷ total")


def check_official_values(r, what, row):
    """Validate NBS/census units, arithmetic, scopes and nulls without requiring fabricated completeness."""
    keys = ["nbs_yearbook_2024", "nbs_yearbook_2024_unit", "year_end_population_2024", "disposable_income_2024",
            "employment_2024", "rd_2024", "students_2024", "health_2024", "culture_2024", "freight_2024", "census_2020"]
    if not need_keys(r, what, row, keys):
        return
    for key in ("nbs_yearbook_2024", "year_end_population_2024", "disposable_income_2024", "students_2024"):
        nullable_number(r, f"{what} {key}", row[key])
    if row["nbs_yearbook_2024_unit"] != "million CNY":
        r.fail(f"{what}: NBS GDP unit must remain million CNY")

    employment = row["employment_2024"]
    if employment is not None:
        ewhat = f"{what} employment_2024"
        if need_keys(r, ewhat, employment, ["year", "unit", "counts", "shares", "source_table"]):
            counts = employment["counts"]
            expected_counts = {"employment_total", "employment_primary", "employment_secondary", "employment_tertiary"}
            if employment["year"] != 2024 or employment["unit"] != "people" or employment["source_table"] != "C04-03":
                r.fail(f"{ewhat}: wrong vintage/unit/source table")
            if not isinstance(counts, dict) or set(counts) != expected_counts:
                r.fail(f"{ewhat}: wrong employment count fields")
            else:
                for key, value in counts.items():
                    nullable_number(r, f"{ewhat} {key}", value)
                complete = all(value is not None for value in counts.values())
                if complete:
                    if sum(counts[k] for k in ("employment_primary", "employment_secondary", "employment_tertiary")) != counts["employment_total"]:
                        r.fail(f"{ewhat}: three industry counts do not sum to total employment")
                    shares = employment["shares"]
                    if not isinstance(shares, dict) or set(shares) != expected_counts - {"employment_total"}:
                        r.fail(f"{ewhat}: complete counts require three employment shares")
                    else:
                        for key, value in shares.items():
                            expected = counts[key] / counts["employment_total"]
                            if not is_num(value) or not math.isclose(value, expected, rel_tol=0, abs_tol=1e-12):
                                r.fail(f"{ewhat} {key}: share is not same-year count ÷ total")
                elif employment["shares"] is not None:
                    r.fail(f"{ewhat}: incomplete sector counts must have null shares, not partial/zero shares")

    rd = row["rd_2024"]
    if rd is not None:
        if need_keys(r, f"{what} rd_2024", rd, ["personnel_fte_person_years", "expenditure_million_cny", "scope", "source_table"]):
            nullable_number(r, f"{what} R&D personnel", rd["personnel_fte_person_years"])
            nullable_number(r, f"{what} R&D expenditure", rd["expenditure_million_cny"])
            if rd["scope"] != "industrial_enterprises_above_designated_size" or rd["source_table"] != "C20-07":
                r.fail(f"{what} rd_2024: wrong enterprise scope/source table")
    health = row["health_2024"]
    if health is not None:
        if need_keys(r, f"{what} health_2024", health, ["technicians_per_1000", "source_table"]):
            nullable_number(r, f"{what} health technicians", health["technicians_per_1000"], positive=True)
            if health["source_table"] != "C22-03":
                r.fail(f"{what} health_2024: wrong source table")
    culture = row["culture_2024"]
    if need_keys(r, f"{what} culture_2024", culture, ["public_libraries", "source_table"]):
        nullable_number(r, f"{what} public libraries", culture["public_libraries"])
        if culture["source_table"] != "C23-25":
            r.fail(f"{what} culture_2024: wrong source table")
    freight = row["freight_2024"]
    if freight is not None:
        if need_keys(r, f"{what} freight_2024", freight, ["volume_10k_tonnes", "volume_tonnes", "source_table", "note"]):
            nullable_number(r, f"{what} freight 10k tonnes", freight["volume_10k_tonnes"])
            nullable_number(r, f"{what} freight tonnes", freight["volume_tonnes"])
            if freight["source_table"] != "C16-13" or freight["volume_tonnes"] != (freight["volume_10k_tonnes"] * 10000 if freight["volume_10k_tonnes"] is not None else None):
                r.fail(f"{what} freight_2024: wrong source or 万吨→tonnes conversion")

    census = row["census_2020"]
    if need_keys(r, f"{what} census_2020", census, ["age", "education", "migration", "industry_long_form", "occupation_long_form"]):
        if census["industry_long_form"] is not None or census["occupation_long_form"] is not None:
            r.fail(f"{what}: rejected long-form industry/occupation tables must remain null")
        check_share_group(r, f"{what} census age", census["age"], ["age_0_14", "age_15_59", "age_60_plus"], "A0105")
        age = census["age"]
        if age is not None and isinstance(age.get("counts"), dict):
            expected65 = age["counts"]["age_60_plus"]  # independently checked against reviewed source in test_phase4a
            if not is_num(age.get("age_65_plus")) or not 0 <= age["age_65_plus"] <= expected65 or age.get("age_65_plus_share") != age["age_65_plus"] / age["total"]:
                r.fail(f"{what} census age: invalid 65+ count/share")
        education_keys = ["education_no_school", "education_preschool", "education_primary", "education_junior_secondary", "education_senior_secondary", "education_college", "education_bachelor", "education_master", "education_doctorate"]
        check_share_group(r, f"{what} census education", census["education"], education_keys, "A0106", universe="population_age_3_plus")
        education = census["education"]
        if education is not None and isinstance(education.get("counts"), dict):
            college = sum(education["counts"][k] for k in ("education_college", "education_bachelor", "education_master", "education_doctorate"))
            if education.get("college_plus") != college or education.get("college_plus_share") != college / education["total"]:
                r.fail(f"{what} census education: college-plus must include 专科/本科/硕士/博士")
        check_share_group(r, f"{what} census migration", census["migration"], ["within_province", "outside_province"], "A0701")


def check_states(r, states, ctx):
    if not isinstance(states, list) or len(states) != 34:
        r.fail("states.json: expected 34 provinces")
        return
    if [s.get("fips") for s in states] != [s.get("fips") for s in ctx["states"]]:
        r.fail("states.json: order differs from world.json")
    for state in states:
        check_econ(r, f"states.json {state.get('fips')}", state)
        what = f"states.json {state.get('fips')}"
        check_official_values(r, what, state)
        if set(state.get("source_ids", [])) != ((BASELINE_SOURCES - {"natural_earth_cities"}) | PHASE4A_SOURCES):
            r.fail(f"{what}: wrong geometry/Wikipedia/NBS provenance")
        if state.get("mainland") and (state.get("gdp") is None or state.get("population") is None):
            r.fail(f"states.json {state.get('fips')}: mainland value missing")
        if not state.get("mainland") and (state.get("gdp") is not None or state.get("population") is not None):
            r.fail(f"states.json {state.get('fips')}: HK/Macau/Taiwan must remain null")
        employment = state.get("employment_2024")
        for yield_key, count_key in (("food", "employment_primary"), ("production", "employment_secondary")):
            expected = employment["counts"][count_key] if employment else None
            if state.get("yields", {}).get(yield_key) != expected:
                r.fail(f"{what}: {yield_key} does not equal the named NBS employment count")
        if not state.get("mainland"):
            for path in [spec[0] for spec in OFFICIAL_LENSES.values()]:
                if value_at(state, path) is not None:
                    r.fail(f"{what}: non-mainland official value {'.'.join(path)} must remain null")
    by_id = {s["fips"]: s for s in states}
    spots = [("440000", "gdp", 14148890), ("320000", "gdp", 13669690), ("440000", "population", 126012510), ("370000", "population", 101527453),
             ("440000", "nbs_yearbook_2024", 14163380), ("110000", "nbs_yearbook_2024", 4984310), ("440000", "year_end_population_2024", 127800000)]
    for fips, key, expected in spots:
        if by_id[fips][key] != expected:
            r.fail(f"states.json {fips} {key}: expected {expected}, got {by_id[fips][key]}")
    if sum(s["gdp"] is not None for s in states) != 31 or sum(s["population"] is not None for s in states) != 31:
        r.fail("states.json: expected exactly 31 values in each economic dataset")
    # These are reviewed source gaps, not zeros and not values to borrow from another table.
    for fips, path in [("540000", ("census_2020", "age")), ("540000", ("census_2020", "education")),
                       ("540000", ("employment_2024", "shares")), ("630000", ("students_2024",)), ("500000", ("health_2024",))]:
        path = (path,) if isinstance(path, str) else path
        if value_at(by_id[fips], path) is not None:
            r.fail(f"states.json {fips}: reviewed null coverage was overwritten at {'.'.join(path)}")
    r.ok("states.json: Wikipedia/NBS vintages, official units/arithmetic, reviewed nulls and HK/Macau/Taiwan nulls pass")


def check_cities(r, cities, ctx):
    if not isinstance(cities, list) or not 60 <= len(cities) <= 100:
        r.fail("cities.json: expected 60–100 selected cities")
        return
    ids = [c.get("id") for c in cities]
    if len(set(ids)) != len(ids) or any(not re.fullmatch(r"ne-\d+", str(i)) for i in ids):
        r.fail("cities.json: IDs must be unique Natural Earth ne-* identifiers")
    if [c.get("population") for c in cities] != sorted((c.get("population") for c in cities), reverse=True):
        r.fail("cities.json: not sorted by Natural Earth population")
    official_adcodes = set()
    for city in cities:
        what = f"cities.json {city.get('id')}"
        if not all(k in city for k in ("name", "name_en", "coordinates", "source_properties", "source_ids", "footprint", "ranks", "peers")):
            r.fail(f"{what}: missing identity/source/geometry fields")
            continue
        lon, lat = city["coordinates"]
        if not (-180 <= lon <= 180 and -90 <= lat <= 90) or city["source_properties"].get("adm0name") != "China":
            r.fail(f"{what}: invalid coordinates or non-China source")
        cell = city.get("cell")
        if not isinstance(cell, int) or not 0 <= cell < ctx["n"] or ctx["owner"][cell] < 0:
            r.fail(f"{what}: city cell is not on a province")
        if city.get("footprint") != [cell]:
            r.fail(f"{what}: Phase 1 footprint must contain only the honest anchor cell")
        check_econ(r, what, city, city=True)
        if city.get("gdp") is not None or any(v is not None for v in city["yields"].values()):
            r.fail(f"{what}: no city GDP/yields exist in the China cache")
        official = city.get("official_city")
        expected_sources = ["natural_earth_cities"] + (["nbs_yearbook_2025"] if official else [])
        if city.get("source_ids") != expected_sources:
            r.fail(f"{what}: provenance must distinguish the NE point from a reviewed NBS city join")
        if official is not None:
            if not need_keys(r, f"{what} official_city", official, ["adcode", "name", "year", "scope", "gdp_million_cny", "higher_education_students", "doctors", "source_table", "note"]):
                continue
            if official["adcode"] in official_adcodes:
                r.fail(f"{what}: duplicate reviewed administrative-city join {official['adcode']}")
            official_adcodes.add(official["adcode"])
            if not re.fullmatch(r"\d{6}", str(official["adcode"])) or official["year"] != 2024 or official["source_table"] != "C25-02":
                r.fail(f"{what}: invalid administrative adcode/year/source table")
            if official["scope"] != "administrative_city_including_municipal_counties" or "人均" not in official["note"]:
                r.fail(f"{what}: NBS administrative scope or no-mixed-per-capita caveat missing")
            for key in ("gdp_million_cny", "higher_education_students", "doctors"):
                nullable_number(r, f"{what} {key}", official[key])
            province = city.get("province_id")
            if province and official["adcode"][:2] != province[:2] and not (official["adcode"].endswith("0000") and official["adcode"] != province):
                r.fail(f"{what}: reviewed NBS adcode is outside the NE point's province")
        if len(city["peers"]) != 5 or city["id"] in city["peers"] or not set(city["peers"]) <= set(ids):
            r.fail(f"{what}: invalid peer references")
    if sum(c.get("capital") is True for c in cities) != 1:
        r.fail("cities.json: expected Beijing as the sole national capital")
    r.ok(f"cities.json: {len(cities)} NE places and {len(official_adcodes)} reviewed NBS administrative-city joins; scopes remain separate")


def check_nation(r, nation, states, cities):
    if not need_keys(r, "nation.json", nation, ["country", "vintage", "year", "gdp_vintage", "nation", "official", "yields", "industries", "coverage", "map_notice"]):
        return
    if nation["country"] != "CN" or nation["year"] != 2024:
        r.fail("nation.json: wrong country/year")
    if [y.get("key") for y in nation["yields"]] != YIELD_KEYS:
        r.fail("nation.json: advanced yield definitions must all remain present")
    if next(y for y in nation["yields"] if y["key"] == "gold")["unit"] != "million_cny":
        r.fail("nation.json: GDP must stay in million CNY")
    check_econ(r, "nation.json nation", nation["nation"])
    expected_gdp = sum(s["gdp"] for s in states if s["gdp"] is not None)
    expected_pop = sum(s["population"] for s in states if s["population"] is not None)
    if nation["nation"]["gdp"] != expected_gdp or nation["nation"]["population"] != expected_pop:
        r.fail("nation.json: totals do not match 31 mainland provinces")
    official = nation["official"]
    check_official_values(r, "nation.json official", official)
    expected_nbs_gdp = sum(s["nbs_yearbook_2024"] for s in states if s["nbs_yearbook_2024"] is not None)
    if official.get("nbs_yearbook_2024_sum_31_provinces") != expected_nbs_gdp:
        r.fail("nation.json: NBS 31-province GDP sum does not reconcile")
    employment = official.get("employment_2024")
    if not employment:
        r.fail("nation.json: national NBS employment control row is missing")
    else:
        for key, count_key in (("food", "employment_primary"), ("production", "employment_secondary")):
            if nation["nation"]["yields"].get(key) != employment["counts"][count_key]:
                r.fail(f"nation.json: {key} yield does not match national NBS {count_key}")
    if nation["coverage"].get("selected_cities") != len(cities) or nation["coverage"].get("official_city_joins") != sum(c.get("official_city") is not None for c in cities):
        r.fail("nation.json: selected-city/official-join coverage mismatch")
    if "NBS" not in nation["vintage"] or "2020" not in nation["vintage"] or "NBS" not in nation["gdp_vintage"] or "Wikipedia" not in nation["gdp_vintage"]:
        r.fail("nation.json: NBS and Wikipedia vintages must be separately documented")
    if "标准地图" not in nation["map_notice"]:
        r.fail("nation.json: missing map-review compliance notice")
    r.ok("nation.json: independent NBS/Wikipedia totals, national census/employment controls and compliance notice pass")


def check_lenses(r, doc, ctx, source_ids, states, cities):
    fails_before = r.count("FAIL")
    if not need_keys(r, "lenses.json", doc, ["vintage", "groups", "lenses"]):
        return
    ids = Counter(l.get("id") for l in doc["lenses"])
    if set(ids) != EXPECTED_LENSES or any(n != 1 for n in ids.values()):
        r.fail(f"lenses.json: expected exactly {len(EXPECTED_LENSES)} core/official lenses, got {sorted(ids)}")
    groups = [g.get("id") for g in doc["groups"]]
    if len(groups) != len(set(groups)) or not set(groups) >= {l.get("group") for l in doc["lenses"]}:
        r.fail("lenses.json: group IDs must be unique and cover every lens")
    state_by_id = {s["fips"]: s for s in states}
    city_totals = {}
    for city in cities:
        if city.get("province_id"):
            city_totals[city["province_id"]] = city_totals.get(city["province_id"], 0) + city["population"]
    core_sources = {"gdp": "wikipedia_gdp", "population": "wikipedia_population", "city_population": "natural_earth_cities",
                    "elevation": "etopo_china", "water_depth": "etopo_china", "relief": "etopo_china", "earthquakes": "usgs_earthquakes", "landcover_tree_share": "worldcover_2021"}
    for lens in doc["lenses"]:
        key = lens.get("id")
        vals = lens.get("values")
        if not isinstance(vals, list) or len(vals) != ctx["n"]:
            r.fail(f"lenses.json {key}: wrong cell-array length")
            continue
        if any(v is not None and not is_num(v) for v in vals):
            r.fail(f"lenses.json {key}: non-finite/non-numeric cell value")
        expected_scope = "water" if key == "water_depth" else "coverage" if key in {"earthquakes", "landcover_tree_share"} else "land"
        if lens.get("scope") != expected_scope:
            r.fail(f"lenses.json {key}: wrong geographic scope")
        if key != "earthquakes":
            expected = []
            for i, owner in enumerate(ctx["owner"]):
                world_state = ctx["states"][owner] if owner >= 0 else None
                fips = world_state.get("fips") if isinstance(world_state, dict) else world_state
                state = state_by_id.get(fips)
                if key in {"gdp", "population"}:
                    value = state[key] if state else None
                elif key == "city_population":
                    value = city_totals.get(fips) if fips else None
                elif key == "elevation":
                    value = ctx["elev"][i] if owner >= 0 else None
                elif key == "water_depth":
                    value = ctx["elev"][i] if owner < 0 else None
                elif key == "relief":
                    value = ctx["relief"][i] if owner >= 0 else None
                elif key == "landcover_tree_share":
                    value = ctx["pct"]["forest"][i]
                elif key in OFFICIAL_LENSES:
                    value = value_at(state, OFFICIAL_LENSES[key][0]) if state else None
                else:
                    value = None
                expected.append(value)
            if vals != expected:
                mismatch = next((i for i, (a, b) in enumerate(zip(vals, expected)) if a != b), None)
                r.fail(f"lenses.json {key}: cell values do not recompute from the named province/physical source (first cell {mismatch})")
        if key == "water_depth":
            if any(v is not None and o >= 0 for v, o in zip(vals, ctx["owner"])) or any(v is not None and v > 0 for v in vals):
                r.fail("lenses.json water_depth: values must be nonpositive and restricted to water")
        if key == "earthquakes" and any(v is not None and (not isinstance(v, int) or isinstance(v, bool) or v < 0) for v in vals):
            r.fail("lenses.json earthquakes: expected nonnegative integer catalogue counts or null")
        if key == "landcover_tree_share" and ((lens.get("group"), lens.get("format")) != ("physical", "pct") or any(v is not None and not 0 <= v <= 1 for v in vals)):
            r.fail("lenses.json landcover_tree_share: expected physical measured shares in [0,1] with null outside coverage")
        if key == "relief":
            if lens.get("format") != "category" or len(lens.get("categories", [])) != 4 or any(v is not None and (not isinstance(v, int) or not 0 <= v <= 3) for v in vals):
                r.fail("lenses.json relief: expected four categorical classes and nullable integer indices")
        expected_source = OFFICIAL_LENSES[key][1] if key in OFFICIAL_LENSES else core_sources.get(key)
        if lens.get("source") != expected_source or lens.get("source") not in source_ids:
            r.fail(f"lenses.json {key}: expected declared source {expected_source}")
        if key in OFFICIAL_LENSES:
            _, _, group, unit, fmt = OFFICIAL_LENSES[key]
            if (lens.get("group"), lens.get("unit"), lens.get("format")) != (group, unit, fmt):
                r.fail(f"lenses.json {key}: group/unit/format changed across the official contract")
            if fmt == "pct" and any(v is not None and not 0 <= v <= 1 for v in vals):
                r.fail(f"lenses.json {key}: percentage share outside [0,1]")
            if any(v is not None and v < 0 for v in vals):
                r.fail(f"lenses.json {key}: official count/amount/share cannot be negative")
        if not lens.get("note") or "null" not in lens["note"] or "0" not in lens["note"]:
            r.fail(f"lenses.json {key}: missing null-not-zero legend")
        lo, hi = lens.get("domain", [])
        if not is_num(lo) or not is_num(hi) or lo >= hi:
            r.fail(f"lenses.json {key}: invalid domain")
    if r.count("FAIL") == fails_before:
        r.ok(f"lenses.json: {len(doc['lenses'])} sourced full-grid lenses recompute exactly; NBS/Wikipedia vintages and null coverage stay separate")


def check_earthquake_lens(r, lenses, disasters, ctx):
    if not isinstance(disasters, dict) or disasters.get("status") != "partial_phase_3":
        return
    lens = next((item for item in lenses.get("lenses", []) if item.get("id") == "earthquakes"), None)
    if lens is None:
        return
    counts = {int(cell): count for cell, count in disasters["summary"]["cell_counts"].items()}
    expected = [counts.get(i, 0) if covered or i in counts else None for i, covered in enumerate(ctx["china_mask"])]
    if lens.get("values") != expected:
        r.fail("lenses.json earthquakes: values must equal catalogue counts on land/event water cells and null elsewhere")
    else:
        r.ok("lenses.json earthquakes: land zeros, offshore event cells and null water reconcile exactly")


def check_sources(r, sources):
    fails_before = r.count("FAIL")
    skips_before = r.count("SKIP")
    if not isinstance(sources, list):
        r.fail("sources.json: expected an array")
        return set()
    ids = set()
    source_list_ids = [s.get("id") for s in sources if isinstance(s, dict)]
    if set(source_list_ids) != EXPECTED_SOURCES or len(source_list_ids) != len(EXPECTED_SOURCES):
        missing = sorted(EXPECTED_SOURCES - set(source_list_ids))
        extra = sorted(set(source_list_ids) - EXPECTED_SOURCES)
        r.fail(f"sources.json: expected 4 baseline + 8 physical/Phase 3 + 2 Phase 4A + 5 Phase 4B + 2 Phase 5A + 1 Phase 5B sources; missing={missing}, extra={extra}")
    for source in sources:
        if not need_keys(r, f"sources.json {source.get('id')}", source, ["id", "title", "publisher", "homepage", "license", "description", "used_for", "vintage", "files"]):
            continue
        missing = []
        ids.add(source["id"])
        if source_list_ids.count(source["id"]) != 1:
            r.fail(f"sources.json {source['id']}: duplicate source ID")
        if not isinstance(source.get("used_for"), list) or not source["used_for"]:
            r.fail(f"sources.json {source['id']}: used_for must document actual uses")
        if not source["files"]:
            r.fail(f"sources.json {source['id']}: no cached files cited")
            continue
        manifest = read_manifest(source["id"])
        for file in source["files"]:
            is_new = source["id"] not in {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"}
            resolved = None
            if source["id"] == "worldcover_2021":
                from .sources.worldcover import resolve_worldcover_file
                try:
                    resolved = resolve_worldcover_file(file["file"])
                except FileNotFoundError:
                    missing.append(file["file"])
                    continue
                except (OSError, ValueError) as exc:
                    r.fail(f"sources.json worldcover_2021: layered resolution failed: {exc}")
                    continue
                path = resolved.path
                if file.get("cache_tier") != resolved.tier:
                    r.fail("sources.json worldcover_2021: logical cache tier mismatch")
            else:
                path = CACHE / source["id"] / file["file"] if is_new else RAW / file["file"]
            if not path.is_file():
                missing.append(file["file"])
                continue
            body = path.read_bytes()
            if file.get("sha256") != hashlib.sha256(body).hexdigest() or file.get("bytes") != len(body):
                r.fail(f"sources.json {source['id']}: checksum/size mismatch")
            if is_new:
                entry = resolved.entry if resolved else manifest.get(file["file"], {})
                if file.get("retrieved") != entry.get("retrieved") or not file.get("final_url") or file.get("final_url") != entry.get("final_url"):
                    r.fail(f"sources.json {source['id']}: final URL/retrieval provenance mismatch")
            elif file.get("retrieved") is not None:
                r.fail(f"sources.json {source['id']}: unknown retrieval time must be null")
        if source["id"] == "etopo_china" and source.get("metadata", {}).get("units", {}).get("alt") != "metres":
            r.fail("sources.json etopo_china: altitude unit must be metres")
        expected_files = NBS_YEARBOOK_FILES if source["id"] == "nbs_yearbook_2025" else NBS_CENSUS_FILES if source["id"] == "nbs_census_2020" else None
        if expected_files is not None:
            names = [f.get("file") for f in source["files"]]
            if set(names) != expected_files or len(names) != len(expected_files):
                r.fail(f"sources.json {source['id']}: official JPG/review inventory mismatch")
            vintage = str(source.get("vintage") or "")
            if source["id"] == "nbs_yearbook_2025" and not ("2025" in vintage and "2024" in vintage):
                r.fail("sources.json nbs_yearbook_2025: publication year and 2024 reference period must be distinct")
            if source["id"] == "nbs_census_2020" and not ("2020" in vintage and "2020-11-01" in vintage):
                r.fail("sources.json nbs_census_2020: census standard time is missing")
        if missing:
            r.skip(f"sources.json {source['id']}: INPUT_MISSING: {len(missing)} cached file(s) unavailable; their hash/size/URL checks were not run")
    if r.count("FAIL") == fails_before and r.count("SKIP") == skips_before:
        r.ok(f"sources.json: {len(sources)} sources, final URLs, official inventories, cache sizes and SHA-256 hashes verified")
    return ids


def check_resources(r, doc, ctx):
    if not need_keys(r, "resources.json", doc, ["types", "items", "summary", "selection", "sources"]):
        return
    types = {t.get("id"): t for t in doc["types"]}
    items = doc["items"]
    if len(types) != len(doc["types"]) or len({i.get("id") for i in items}) != len(items):
        r.fail("resources.json: duplicate type or item IDs")
    state_abbrs = {s["abbr"] for s in ctx["states"]}
    for item in items:
        if item.get("type") not in types or item.get("source") not in {"wri_power", "usgs_mrds"}:
            r.fail(f"resources.json {item.get('id')}: unknown type/source")
        if item.get("state") is not None and item["state"] not in state_abbrs:
            r.fail(f"resources.json {item.get('id')}: invalid province")
        if item.get("cell") is not None and not 0 <= item["cell"] < ctx["n"]:
            r.fail(f"resources.json {item.get('id')}: invalid cell")
        if item.get("source") == "wri_power":
            value = item.get("value")
            if not is_num(value) or value < doc["selection"]["wri_min_capacity_mw"] or item.get("capacity_mw") != value:
                r.fail(f"resources.json {item.get('id')}: invalid WRI capacity/threshold")
        elif item.get("value") is not None:
            r.fail(f"resources.json {item.get('id')}: MRDS value must be null")
    for key, type_def in types.items():
        selected = [i for i in items if i["type"] == key]
        values = [i["value"] for i in selected if i["value"] is not None]
        summary = doc["summary"]["national"].get(key)
        if not summary or summary["count"] != len(selected) or summary["value"] != (sum(values) if values else None) or summary["unit"] != type_def.get("unit"):
            r.fail(f"resources.json summary {key}: count/value/unit mismatch")
    for abbr, rows in doc["summary"]["states"].items():
        for key, summary in rows.items():
            selected = [i for i in items if i["state"] == abbr and i["type"] == key]
            values = [i["value"] for i in selected if i["value"] is not None]
            if summary["count"] != len(selected) or summary["value"] != (sum(values) if values else None):
                r.fail(f"resources.json state summary {abbr}/{key}: mismatch")
    r.ok(f"resources.json: {len(items)} real records, {len(types)} types, summary arithmetic passes")


def check_infrastructure(r, doc, ctx):
    if not need_keys(r, "infrastructure.json", doc, ["roads", "rail", "airports", "ports", "rules", "caac"]):
        return
    grid = HexGrid(**ctx["grid"])
    for key, classes in (("roads", {0, 1}), ("rail", {0, 1})):
        seen = set()
        for link in doc[key]:
            if len(link) < 3 or link[2] not in classes:
                r.fail(f"infrastructure.json {key}: invalid class/tier")
                continue
            a, b = link[:2]
            pair = tuple(sorted((a, b)))
            if not (0 <= a < ctx["n"] and 0 <= b < ctx["n"]) or a == b or b not in grid.neighbours(a) or pair in seen:
                r.fail(f"infrastructure.json {key}: nonadjacent/self/duplicate link {pair}")
            seen.add(pair)
    if doc.get("ports_status") != "throughput_only_locations_unavailable":
        r.fail("infrastructure.json: wrong throughput-only port status")
    port_values = None
    try:
        port_values = json.loads((INTERIM / "nbs_yearbook_2025.json").read_text())["data"]["tables"]["C16-25"]["values"]
    except FileNotFoundError:
        r.skip("infrastructure.json ports: INPUT_MISSING: interim nbs_yearbook_2025.json; source-value rederivation skipped")
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        r.fail(f"infrastructure.json: cannot rederive NBS 16-25 ports: {exc}")
    port_order = ["dalian", "yingkou", "qinhuangdao", "tianjin", "yantai", "weihai", "qingdao", "rizhao", "shanghai", "lianyungang", "ningbo_zhoushan", "taizhou", "wenzhou", "fuzhou", "xiamen", "shantou", "shenzhen", "guangzhou", "zhanjiang", "beihai", "fangcheng", "haikou", "basuo"]
    if len(doc["ports"]) != len(port_order):
        r.fail("infrastructure.json: expected 23 named coastal-port throughput records")
    for list_order, (port, port_id) in enumerate(zip(doc["ports"], port_order), 1):
        what = f"infrastructure.json port {port.get('id')}"
        source = (port_values or {}).get(port_id, {})
        expected = source.get("values", {}).get("coastal_cargo_throughput_10k_tonnes")
        if port.get("id") != f"nbs16-25-{port_id}" or port.get("source") != "nbs_yearbook_2025" or port.get("source_ids") != ["nbs_yearbook_2025"] or port.get("source_table") != "C16-25" or port_values is not None and port.get("name") != source.get("name"):
            r.fail(f"{what}: NBS identity/provenance mismatch")
        tons_10k, tons = port.get("tons_10k"), port.get("tons")
        internally_consistent = is_num(tons_10k) and is_num(tons) and tons == tons_10k * 10000
        source_consistent = port_values is None or (expected is not None and tons_10k == expected and internally_consistent)
        if port.get("year") != 2024 or port.get("type") != "coastal" or not internally_consistent or not source_consistent:
            r.fail(f"{what}: 2024 万吨→metric tonnes conversion mismatch")
        if port.get("rank") is not None or port.get("list_order") != list_order:
            r.fail(f"{what}: printed order must not become a throughput rank")
        if any(port.get(key) is not None for key in ("foreign", "domestic", "imports", "exports", "state", "province_id", "coordinates", "x", "y", "cell", "point_accuracy")) or port.get("location_status") != "unavailable_not_reviewed":
            r.fail(f"{what}: unreviewed location/breakdown fields must remain null")
    stats = doc.get("port_statistics", {})
    total = (port_values or {}).get("total", {}).get("values", {}).get("coastal_cargo_throughput_10k_tonnes")
    totals_match = port_values is None or (total is not None and stats.get("total_10k_tonnes") == total and stats.get("total_tonnes") == total * 10000)
    if stats.get("year") != 2024 or stats.get("source_table") != "C16-25" or stats.get("unit") != "10,000 metric tonnes" or not totals_match:
        r.fail("infrastructure.json: national coastal-port control/unit mismatch")
    if stats.get("named_ports") != len(doc["ports"]) or stats.get("reviewed_locations") != 0:
        r.fail("infrastructure.json: port/location coverage mismatch")
    airport_ids = set()
    for airport in doc["airports"]:
        if airport.get("id") in airport_ids:
            r.fail(f"infrastructure.json airport duplicate {airport.get('id')}")
        airport_ids.add(airport.get("id"))
        if not is_num(airport.get("x")) or not is_num(airport.get("y")) or airport.get("cell") is not None and not 0 <= airport["cell"] < ctx["n"]:
            r.fail(f"infrastructure.json airport {airport.get('id')}: invalid point/cell")
        if airport.get("elevation_ft") is not None and not is_num(airport["elevation_ft"]):
            r.fail(f"infrastructure.json airport {airport.get('id')}: elevation_ft invalid")
        for forbidden in ("enplanements", "enplanements_prev", "cargo_lbs"):
            if forbidden in airport:
                r.fail(f"infrastructure.json airport {airport.get('id')}: forbidden FAA field {forbidden}")
        for key in ("passengers", "cargo_tonnes", "movements"):
            if airport.get(key) is not None and not is_num(airport[key]):
                r.fail(f"infrastructure.json airport {airport.get('id')}: {key} invalid")
        if airport.get("caac_name") and airport.get("join_method") not in {"reviewed_iata", "unique_source_chinese_name"}:
            r.fail(f"infrastructure.json airport {airport.get('id')}: unreviewed CAAC join")
    joined = sum(a.get("caac_name") is not None for a in doc["airports"])
    if doc["caac"]["joined"] != joined or doc["caac"]["source_rows"] != joined + len(doc["caac"]["unmatched"]):
        r.fail("infrastructure.json: CAAC join coverage does not reconcile")
    r.ok(f"infrastructure.json: {len(doc['roads'])} roads, {len(doc['rail'])} rail links, {len(doc['airports'])} airports, {joined} CAAC joins, {len(doc['ports'])} throughput-only ports")


def check_disasters(r, doc, ctx):
    if not need_keys(r, "disasters.json", doc, ["kind", "query", "units", "events", "summary", "unavailable"]):
        return
    if doc["kind"] != "recorded_physical_earthquakes" or any(v is not None for v in doc["unavailable"].values()):
        r.fail("disasters.json: physical events must not acquire declaration/loss values")
    ids = set()
    by_year, cells = Counter(), Counter()
    for event in doc["events"]:
        if event["id"] in ids:
            r.fail(f"disasters.json: duplicate event {event['id']}")
        ids.add(event["id"])
        if not is_num(event.get("magnitude")) or event["magnitude"] < doc["query"]["min_magnitude"]:
            r.fail(f"disasters.json {event['id']}: magnitude below query")
        if not 2020 <= event.get("year", 0) <= 2024 or not event.get("time", "").startswith(str(event.get("year"))):
            r.fail(f"disasters.json {event['id']}: wrong year/time")
        if event.get("depth_km") is not None and not is_num(event["depth_km"]):
            r.fail(f"disasters.json {event['id']}: invalid depth")
        if event.get("cell") is not None:
            if not 0 <= event["cell"] < ctx["n"]:
                r.fail(f"disasters.json {event['id']}: invalid cell")
            cells[event["cell"]] += 1
        by_year[event["year"]] += 1
    if sum(by_year.values()) != len(doc["events"]) or doc["summary"]["count"] != len(doc["events"]) or doc["summary"]["by_year"] != {str(k): v for k, v in sorted(by_year.items())}:
        r.fail("disasters.json: event/year summary mismatch")
    if doc["summary"]["cell_counts"] != {str(k): cells[k] for k in sorted(cells)}:
        r.fail("disasters.json: cell count summary mismatch")
    r.ok(f"disasters.json: {len(doc['events'])} recorded physical events, no declaration/loss semantics")


def check_citizens(r, doc, states, nation):
    if not need_keys(r, "citizens.json", doc, ["version", "status", "vintage", "sources", "geography", "note", "figures", "groups", "rows", "provinces", "national", "cities", "counties", "unavailable", "rejected_tables"]):
        return
    if doc["status"] != "partial_phase_4a" or doc["version"] != 2 or doc["geography"] != "province_only" or doc["sources"] != ["nbs_census_2020"]:
        r.fail("citizens.json: wrong Phase 4A province-only provenance contract")
    if doc["cities"] != {} or doc["counties"] != {} or any(v is not None for v in doc["unavailable"].values()):
        r.fail("citizens.json: province context must not be relabelled as city/county observations or unavailable zeros")
    expected_unavailable = {"city_observations", "county_observations", "industry_long_form", "occupation_long_form", "commute"}
    if set(doc["unavailable"]) != expected_unavailable or set(doc["rejected_tables"]) != {"A0103", "B0404", "B0406"}:
        r.fail("citizens.json: unavailable/rejected-table inventory mismatch")
    mainland = {s["fips"]: s for s in states if s["mainland"]}
    if set(doc["provinces"]) != set(mainland) or doc["rows"] != sorted(mainland):
        r.fail("citizens.json: province keys/rows must exactly cover the 31 mainland provincial units")
    group_keys = {
        "age": {"age_0_14", "age_15_59", "age_60_plus"},
        "education": {"education_no_school", "education_preschool", "education_primary", "education_junior_secondary", "education_senior_secondary", "education_college", "education_bachelor", "education_master", "education_doctorate"},
        "migration": {"within_province", "outside_province"},
    }
    if set(doc["groups"]) != set(group_keys):
        r.fail("citizens.json: wrong census group inventory")
    for key, expected in group_keys.items():
        if {g.get("key") for g in doc["groups"].get(key, [])} != expected:
            r.fail(f"citizens.json groups {key}: category keys mismatch")
    for fips, province in doc["provinces"].items():
        state = mainland.get(fips)
        what = f"citizens.json {fips}"
        if not state or province.get("geography") != "province" or province.get("name") != state["name"]:
            r.fail(f"{what}: wrong province identity/scope")
            continue
        for key in ("age", "education", "migration"):
            if province.get(key) != state["census_2020"][key]:
                r.fail(f"{what}: {key} differs from states.json census model")
        for key in ("industry_long_form", "occupation_long_form", "commute"):
            if province.get(key) is not None:
                r.fail(f"{what}: unavailable {key} must remain null")
    national = doc["national"]
    official = nation["official"]["census_2020"]
    if national.get("geography") != "national":
        r.fail("citizens.json national: wrong scope")
    for key in ("age", "education", "migration"):
        if national.get(key) != official[key]:
            r.fail(f"citizens.json national: {key} differs from nation.json official control row")
    r.ok(f"citizens.json: {len(doc['provinces'])} province contexts plus national controls; city/county observations remain empty and null gaps survive")


def check_districts(r, doc, cities, nation):
    if not need_keys(r, "districts.json", doc, ["version", "status", "vintage", "year", "sources", "rule", "catalog", "industries", "national", "cities", "counties", "unmapped_official_rows", "unavailable"]):
        return
    if doc["status"] != "partial_phase_4a" or doc["version"] != 2 or doc["year"] != 2024 or doc["sources"] != ["nbs_yearbook_2025"]:
        r.fail("districts.json: wrong Phase 4A source/vintage contract")
    if any(doc[key] not in ({}, []) for key in ("catalog", "industries", "national", "counties")) or any(v is not None for v in doc["unavailable"].values()):
        r.fail("districts.json: no employer-location jobs means no districts/LQ/badges/county footprints")
    expected_unavailable = {"employer_location_jobs", "location_quotients", "district_badges", "city_footprints"}
    if set(doc["unavailable"]) != expected_unavailable:
        r.fail("districts.json: unavailable-field inventory mismatch")
    city_by_id = {c["id"]: c for c in cities}
    expected_ids = {c["id"] for c in cities if c.get("official_city")}
    if set(doc["cities"]) != expected_ids:
        r.fail("districts.json: administrative rows must exactly match reviewed joins in cities.json")
    used_adcodes = set()
    for city_id, row in doc["cities"].items():
        city = city_by_id.get(city_id)
        official = city.get("official_city") if city else None
        what = f"districts.json {city_id}"
        if not official:
            r.fail(f"{what}: missing corresponding reviewed city join")
            continue
        if row.get("adcode") != official["adcode"] or row.get("name") != official["name"] or row.get("scope") != official["scope"]:
            r.fail(f"{what}: administrative identity/scope mismatch")
        if row["adcode"] in used_adcodes:
            r.fail(f"{what}: duplicate administrative adcode")
        used_adcodes.add(row["adcode"])
        expected_indicators = {key: official[key] for key in ("gdp_million_cny", "higher_education_students", "doctors")}
        if row.get("indicators") != expected_indicators:
            r.fail(f"{what}: indicators differ from the reviewed NBS city row")
        if row.get("districts") != [] or row.get("badge") is not None or row.get("emp") is not None or row.get("avg_pay") is not None or row.get("top") != [] or not row.get("pending_reason"):
            r.fail(f"{what}: administrative indicators were illegally converted to job districts/badges")
    unmapped = doc["unmapped_official_rows"]
    if len(unmapped) != len({row.get("adcode") for row in unmapped}) or any(row.get("adcode") in used_adcodes for row in unmapped):
        r.fail("districts.json: unmapped official rows overlap mapped joins or contain duplicates")
    if len(doc["cities"]) + len(unmapped) != nation["coverage"].get("official_city_source_rows"):
        r.fail("districts.json: mapped + unmapped rows do not reconcile to the NBS 25-2 source inventory")
    r.ok(f"districts.json: {len(doc['cities'])} administrative indicator rows and {len(unmapped)} unmapped source rows; no fabricated employment districts or badges")


def check_wonders(r, doc, states, world):
    if not need_keys(r, "wonders.json", doc, ["version", "status", "vintage", "sources", "rules", "national", "wonders", "unmapped_institutions", "unavailable", "note"]):
        return
    expected_sources = ["datav_cities", "datav_provinces", "moe_2026", "double_first_class_2022"]
    if doc["version"] != 2 or doc["status"] != "partial_phase_4b" or doc["sources"] != expected_sources:
        r.fail("wonders.json: wrong Phase 4B provenance contract")
    if len(doc["rules"]) != 1 or doc["rules"][0].get("id") != "double_first_class_2022":
        r.fail("wonders.json: expected the official designation rule, not an R&D ranking")
    try:
        designations = json.loads((INTERIM / "double_first_class_2022.json").read_text())["data"]["entries"]
        institutions = json.loads((INTERIM / "moe_2026.json").read_text())["data"]["regular"]
        centres = json.loads((INTERIM / "datav_cities.json").read_text())["data"]["values"]
    except FileNotFoundError as exc:
        r.skip(f"wonders.json: INPUT_MISSING: {Path(exc.filename).name if exc.filename else 'required interim'}; official designation/centre rederivation skipped")
        return
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        r.fail(f"wonders.json: cannot rederive official designations/centres: {exc}")
        return
    designation_by_name = {row["designation_name"]: row for row in designations}
    institution_by_code = {row["institution_code"]: row for row in institutions}
    expected_unmapped = {"上海体育学院", "国防科技大学", "海军军医大学", "空军军医大学"}
    if len(designations) != 147 or len(doc["wonders"]) != 143 or {row.get("designation_name") for row in doc["unmapped_institutions"]} != expected_unmapped:
        r.fail("wonders.json: expected exactly 143 mapped designations and the four reviewed unmapped names")
    proj = MapProjection(**world["projection"])
    grid = HexGrid(**world["grid"])
    province_ids = {s["fips"] for s in states["states"]}
    ids, orders, designation_names = set(), set(), set()
    for wonder in doc["wonders"]:
        what = f"wonders.json {wonder.get('id')}"
        keys = ["id", "name", "kind", "rule", "rank", "list_order", "x", "y", "cell", "province_id", "curated", "metrics", "source_ids"]
        if not need_keys(r, what, wonder, keys):
            continue
        if wonder["id"] in ids or not wonder["id"].startswith("univ-"):
            r.fail(f"{what}: duplicate/invalid institution ID")
        ids.add(wonder["id"])
        code = wonder["id"].removeprefix("univ-")
        institution = institution_by_code.get(code)
        designation = designation_by_name.get(wonder["name"])
        if institution is None or designation is None or institution["name"] != wonder["name"]:
            r.fail(f"{what}: institution/designation identity does not match the official sources")
            continue
        designation_names.add(wonder["name"])
        if wonder["kind"] != "university" or wonder["rule"] != "double_first_class_2022" or wonder["curated"] is not False:
            r.fail(f"{what}: wrong university designation semantics")
        if wonder["rank"] is not None or not isinstance(wonder["list_order"], int) or wonder["list_order"] in orders:
            r.fail(f"{what}: designation order must not be emitted as a rank")
        orders.add(wonder["list_order"])
        metrics = wonder["metrics"]
        metric_keys = ["year", "designation", "disciplines", "self_defined", "rd_usd", "r1", "enrollment", "institution_code", "city_adcode", "city", "schematic_center", "province_section", "location_province_id", "cross_province", "point_accuracy", "order"]
        if not need_keys(r, f"{what} metrics", metrics, metric_keys):
            continue
        if any(metrics.get(key) is not None for key in ("rd_usd", "r1", "enrollment")):
            r.fail(f"{what}: R&D/R1/enrollment must remain unavailable, not inferred")
        if metrics["year"] != 2022 or metrics["order"] != "按学校代码排序，不是排名":
            r.fail(f"{what}: designation year/order mismatch")
        if metrics["disciplines"] != designation["disciplines"] or metrics["self_defined"] is not designation["self_defined"]:
            r.fail(f"{what}: official disciplines/self-defined designation mismatch")
        if metrics["institution_code"] != code or metrics["city"] != institution["city"] or metrics["province_section"] != institution["province_section"]:
            r.fail(f"{what}: MOE institution identity/location fields mismatch")
        centre = centres.get(metrics["city_adcode"])
        if centre is None or centre["name"] != institution["city"] or metrics["schematic_center"] != centre["center"]:
            r.fail(f"{what}: DataV schematic centre/adcode mismatch")
        else:
            x, y = proj(*centre["center"])
            if wonder["x"] != round(x, 1) or wonder["y"] != round(y, 1) or wonder["cell"] != grid.cell_at(x, y):
                r.fail(f"{what}: projected point/cell does not recompute from the DataV centre")
        if "非校园" not in metrics["point_accuracy"]:
            r.fail(f"{what}: schematic city-centre caveat missing")
        if not is_num(wonder["x"]) or not is_num(wonder["y"]) or not isinstance(wonder["cell"], int) or not 0 <= wonder["cell"] < states["n"]:
            r.fail(f"{what}: invalid schematic position")
        if wonder["province_id"] not in province_ids or metrics["location_province_id"] != wonder["province_id"]:
            r.fail(f"{what}: invalid province")
        centre_source = "datav_provinces" if metrics["city_adcode"] in {"110000", "120000", "310000", "500000"} else "datav_cities"
        if wonder["source_ids"] != [centre_source, "moe_2026", "double_first_class_2022"]:
            r.fail(f"{what}: wrong source IDs for institution and schematic centre")
    if designation_names != set(designation_by_name) - expected_unmapped:
        r.fail("wonders.json: emitted designation names do not reconcile exactly to the official list")
    if len(doc["wonders"]) + len(doc["unmapped_institutions"]) != 147:
        r.fail("wonders.json: mapped + unmapped designations do not reconcile to 147")
    if doc["national"].get("count") != len(doc["wonders"]) or doc["national"].get("unmapped") != len(doc["unmapped_institutions"]):
        r.fail("wonders.json: national counts mismatch")
    if any(doc["national"].get(key) is not None for key in ("rd_usd", "r1", "enrollment")):
        r.fail("wonders.json: national R&D/R1/enrollment fields must remain null")
    if any(v is not None for v in doc["unavailable"].values()):
        r.fail("wonders.json: unavailable campus/R&D/enrollment fields must remain null")
    r.ok(f"wonders.json: {len(doc['wonders'])} designation-based university wonders; city centres are schematic, not campuses")


def check_military(r, doc):
    keys = ["version", "status", "sources", "vintage", "rules", "national", "components", "installations", "ranges", "states", "cities", "unavailable", "note"]
    if not need_keys(r, "military.json", doc, keys):
        return
    expected_sources = ["mof_defence_2025", "mva_veterans_2024", "nbs_census_2020"]
    if doc["version"] != 2 or doc["status"] != "partial_phase_4b" or doc["sources"] != expected_sources:
        r.fail("military.json: wrong national-only Phase 4B provenance contract")
    if doc["components"] or doc["installations"] or doc["ranges"] or doc["states"] or doc["cities"]:
        r.fail("military.json: installations/ranges/regional personnel/geolocation must remain empty")
    if any(value is not None for value in doc["unavailable"].values()):
        r.fail("military.json: unsupported regional personnel/ethnicity/veteran fields must remain null")
    if "不是零" not in doc["note"] or "不推断" not in doc["note"]:
        r.fail("military.json: empty-map/not-zero and no-inference caveats missing")
    try:
        expenditure = json.loads((INTERIM / "mof_defence_2025.json").read_text())["data"]["record"]
        veterans = json.loads((INTERIM / "mva_veterans_2024.json").read_text())["data"]["record"]
        tables = json.loads((INTERIM / "nbs_census_2020.json").read_text())["data"]["tables"]
    except FileNotFoundError as exc:
        r.skip(f"military.json: INPUT_MISSING: {Path(exc.filename).name if exc.filename else 'required interim'}; national-source rederivation skipped")
        return
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        r.fail(f"military.json: cannot rederive national sources: {exc}")
        return
    national = doc["national"]
    if national.get("defence_expenditure") != expenditure:
        r.fail("military.json: MOF national final defence expenditure row mismatch")
    if national.get("veterans") != veterans or veterans["people"] != 39000000 or veterans["approximate"] is not True:
        r.fail("military.json: MVA approximate national veteran context mismatch")
    age_order = ["total", "under_18"] + [f"age_{age}" for age in range(18, 60)] + ["age_60_plus"]
    education_order = ["total", "primary", "junior_secondary", "senior_secondary", "college", "bachelor", "master", "doctorate"]
    expected_age = [{
        "id": row_id, "name": tables["fu0101"]["values"][row_id]["name"],
        "total": tables["fu0101"]["values"][row_id]["values"]["active_duty_total"],
        "male": tables["fu0101"]["values"][row_id]["values"]["active_duty_male"],
        "female": tables["fu0101"]["values"][row_id]["values"]["active_duty_female"],
    } for row_id in age_order]
    expected_education = [{
        "id": row_id, "name": tables["fu0103"]["values"][row_id]["name"],
        "count": tables["fu0103"]["values"][row_id]["values"]["active_duty_education_count"],
    } for row_id in education_order]
    census = national.get("active_duty_census_2020", {})
    if census.get("scope") != "national" or census.get("standard_time") != "2020-11-01 00:00" or census.get("unit") != "people":
        r.fail("military.json: active-duty census must remain national people at the 2020 standard time")
    if census.get("age_rows") != expected_age or census.get("education_rows") != expected_education:
        r.fail("military.json: census age/education rows differ from double-verified source extracts")
    if len(expected_age) != 45 or len(expected_education) != 8:
        r.fail("military.json: census appendix row inventory mismatch")
    else:
        total = expected_age[0]
        if (census.get("total"), census.get("male"), census.get("female")) != (2000000, 1923562, 76438):
            r.fail("military.json: active-duty national total/sex controls mismatch")
        if sum(row["total"] for row in expected_age[1:]) != total["total"] or sum(row["male"] for row in expected_age[1:]) != total["male"] or sum(row["female"] for row in expected_age[1:]) != total["female"]:
            r.fail("military.json: active-duty age rows do not reconcile to published controls")
        if any(row["male"] + row["female"] != row["total"] for row in expected_age[1:]):
            r.fail("military.json: active-duty age sex arithmetic mismatch")
        if expected_education[0]["count"] != total["total"] or sum(row["count"] for row in expected_education[1:]) != total["total"]:
            r.fail("military.json: active-duty education rows do not reconcile to 2,000,000")
    r.ok("military.json: national MOF/MVA/census aggregates only; no bases, ranges, regional personnel or inferred geolocation")


def check_admin_areas(r, doc, world):
    keys = ["version", "status", "sources", "vintage", "scope", "coverage", "audit", "areas", "unavailable", "note"]
    if not need_keys(r, "admin_areas.json", doc, keys):
        return
    if doc["version"] != 2 or doc["status"] != "partial_phase_5e" or doc["sources"] != ["mca_2023_codes", "datav_admin_geometry"]:
        r.fail("admin_areas.json: wrong Phase 5E provenance contract")
    coverage = doc["coverage"]
    if coverage.get("features") != 3152 or coverage.get("prefecture", {}).get("included") != 333 or coverage.get("county", {}).get("included") != 2819:
        r.fail("admin_areas.json: expected all 333 MCA prefectures plus 2819 verified counties with 23 explicit gaps")
    if (sum(coverage.get("prefecture_scopes", {}).values()) != 333 or len(coverage.get("prefecture_scopes", {})) != 27 or
            coverage.get("prefecture_scopes", {}).get("130000") != 11 or coverage.get("prefecture_scopes", {}).get("320000") != 13 or
            coverage.get("prefecture_scopes", {}).get("650000") != 14 or sum(coverage.get("county_scopes", {}).values()) != 2819 or
            coverage.get("preserved_county_scopes") != {"130100": 22, "320100": 11, "330200": 10}):
        r.fail("admin_areas.json: exact national province/prefecture or county scope inventories mismatch")
    if coverage.get("mca_inventory") != {"total": 3209, "province": 34, "prefecture": 333, "county": 2842}:
        r.fail("admin_areas.json: MCA inventory/coverage mismatch")
    if coverage.get("prefecture", {}).get("inventory") != 333 or coverage.get("county", {}).get("inventory") != 2842:
        r.fail("admin_areas.json: MCA national prefecture inventory or partial county denominator mismatch")
    if (coverage.get("province_responses") != 31 or coverage.get("county_parent_responses") != 333 or
            coverage.get("available_county_parent_responses") != 329 or coverage.get("source_records") != 3177 or
            coverage.get("missing_counties") != 23 or coverage.get("unexpected_source_records") != 25 or
            coverage.get("province_administered_county_crosswalks") != 30):
        r.fail("admin_areas.json: 360-file/3177-record audit, 23 gaps, 25 exclusions or 30 direct-admin crosswalks mismatch")
    if any(value is not None for value in doc["unavailable"].values()) or "技术演示" not in doc["note"] or "不是批准标准地图" not in doc["note"]:
        r.fail("admin_areas.json: null-statistics or demonstration-map caveat missing")
    try:
        mca = json.loads((INTERIM / "mca_2023_codes.json").read_text())["data"]
        source = json.loads((INTERIM / "datav_admin_geometry.json").read_text())["data"]
    except FileNotFoundError as exc:
        r.skip(f"admin_areas.json: INPUT_MISSING: {Path(exc.filename).name if exc.filename else 'required interim'}; source-geometry rederivation skipped")
        return
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        r.fail(f"admin_areas.json: cannot load source interims: {exc}")
        return
    from .build.admin_areas import representative
    codes = {row["adcode"]: row for row in mca["rows"]}
    features = {feature["adcode"]: feature for feature in source["features"]}
    if len(features) != 3152 or set(features) != {area.get("adcode") for area in doc["areas"]}:
        r.fail("admin_areas.json: output/source adcode inventory mismatch")
    mca_prefectures = {code for code, row in codes.items() if row["preliminary_level"] == "prefecture"}
    mca_counties = {code for code, row in codes.items() if row["preliminary_level"] == "county"}
    if {code for code, feature in features.items() if feature["level"] == "prefecture"} != mca_prefectures:
        r.fail("admin_areas.json: source/output does not exactly equal all 333 MCA prefecture codes")
    audit = source.get("audit", {})
    missing = {row["adcode"] for row in audit.get("missing_counties", [])}
    if {code for code, feature in features.items() if feature["level"] == "county"} != mca_counties - missing or len(missing) != 23:
        r.fail("admin_areas.json: county output plus 23 explicit gaps does not equal the 2842 MCA inventory")
    if doc.get("audit") != audit or audit.get("target_failures") or audit.get("county_crosswalk_failures") or audit.get("geometry_failures"):
        r.fail("admin_areas.json: province/county crosswalk/geometry audit is missing, altered or failed")
    unexpected = audit.get("unexpected_source_records", [])
    if len(unexpected) != 25 or any(row["adcode"] in features for row in unexpected):
        r.fail("admin_areas.json: 25 non-MCA/old-code source records must remain excluded")
    direct = audit.get("province_administered_county_crosswalks", [])
    if len(direct) != 30 or any(row["level"] != "county" or row["source_level"] != "city" or not row["mca_name"].endswith("*") for row in direct):
        r.fail("admin_areas.json: 30 province-administered county crosswalks must remain explicit")
    proj = MapProjection(**world["projection"])
    grid = HexGrid(**world["grid"])
    with_cell = 0
    for area in doc["areas"]:
        code = area.get("adcode")
        what = f"admin_areas.json {code}"
        feature = features.get(code)
        if feature is None or code not in codes:
            r.fail(f"{what}: missing source/MCA record")
            continue
        expected_level = feature["level"]
        expected_parent = code[:2] + "0000" if expected_level == "prefecture" else feature["source_file"].split("_")[0]
        expected_province = code[:2] + "0000"
        expected_name = codes[code]["name"] if expected_level == "prefecture" else codes[code]["name"].removesuffix("*")
        if area.get("id") != code or area.get("name") != feature["name"] or area.get("level") != expected_level or area.get("parent_adcode") != expected_parent or area.get("province_id") != expected_province:
            r.fail(f"{what}: exact adcode/name/level/parent mapping mismatch")
        if codes[code]["name"] != feature["mca_name"] or feature["name"] != expected_name or codes[code]["preliminary_level"] != expected_level or str(feature["parent"]["adcode"]) != expected_parent:
            r.fail(f"{what}: MCA/DataV cross-check mismatch")
        if area.get("mca_name") != feature["mca_name"] or area.get("source_level") != feature["source_level"] or area.get("crosswalk") != feature["crosswalk"]:
            r.fail(f"{what}: source-level/MCA-name/crosswalk provenance mismatch")
        source_polygons = polygons(feature["geometry"])
        expected_main = [[[round(x, 2), round(y, 2)] for x, y in (proj(lon, lat) for lon, lat in ring)] for polygon in source_polygons for ring in polygon]
        if area.get("main") != expected_main:
            r.fail(f"{what}: projected rings/vertices differ from source geometry")
        if area.get("source_vertex_count") != sum(len(ring) for polygon in source_polygons for ring in polygon) or area.get("source_ring_count") != sum(len(polygon) for polygon in source_polygons) or area.get("source_polygon_count") != len(source_polygons):
            r.fail(f"{what}: source polygon/ring/vertex counts mismatch")
        if area.get("source_file") != feature["source_file"] or area.get("source_sha256") != feature["source_sha256"] or area.get("source_geometry_type") != feature["geometry"]["type"] or area.get("source_center") != feature.get("center") or area.get("source_centroid") != feature.get("centroid"):
            r.fail(f"{what}: source geometry provenance mismatch")
        expected_point = representative(feature, expected_main, grid, proj)
        if any(area.get(key) != expected_point[key] for key in ("x", "y", "cell", "representative_point_source", "representative_cell_semantics", "cell_note")):
            r.fail(f"{what}: representative-cell/no-cell semantics mismatch")
        if area.get("source_ids") != ["mca_2023_codes", "datav_admin_geometry"] or any(area.get(key) is not None for key in ("population", "gdp", "land_km2", "density", "land_cover")):
            r.fail(f"{what}: source IDs or null-statistics contract mismatch")
        xs = [point[0] for ring in expected_main for point in ring]
        ys = [point[1] for ring in expected_main for point in ring]
        expected_bbox = [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)]
        if area.get("geometry_bbox") != expected_bbox:
            r.fail(f"{what}: geometry bounds mismatch")
        with_cell += area.get("cell") is not None
    if coverage.get("with_representative_cell") != with_cell or coverage.get("without_representative_cell") != len(doc["areas"]) - with_cell:
        r.fail("admin_areas.json: representative-cell coverage mismatch")
    vertices = sum(area.get("source_vertex_count", 0) for area in doc["areas"])
    r.ok(f"admin_areas.json: 333/333 national MCA prefectures + 2819/2842 verified counties; 23 explicit gaps, 25 exclusions, exact codes/levels, {vertices:,} vertices, {with_cell} representative cells, {len(doc['areas']) - with_cell} explicit no-cell")


def check_landcover(r, doc, world, lenses):
    """Recompute every scoped cell from source-class counts and enforce null coverage."""
    from .build.landcover import PCT_KEYS, empty_counts, finish_counts
    if not isinstance(doc, dict) or doc.get("version") != 18 or doc.get("status") != "partial_phase_5w" or doc.get("source") != "worldcover_2021":
        r.fail("land_cover.json: wrong Phase 5W version/status/source")
        return
    if doc.get("province_adcodes") != ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"] or doc.get("reference_year") != 2021 or doc.get("source_resolution_m") != 10 or doc.get("sample_step_pixels") != 25 or doc.get("sample_spacing_m_nominal") != 250:
        r.fail("land_cover.json: scope, vintage, source resolution or sampling grid changed")
    phase5f = doc.get("phase_5f_batch", {})
    phase5g = doc.get("phase_5g_batch", {})
    phase5h = doc.get("phase_5h_batch", {})
    phase5i = doc.get("phase_5i_batch", {})
    phase5j = doc.get("phase_5j_batch", {})
    phase5k = doc.get("phase_5k_batch", {})
    phase5l = doc.get("phase_5l_batch", {})
    phase5m = doc.get("phase_5m_batch", {})
    phase5n = doc.get("phase_5n_batch", {})
    phase5o = doc.get("phase_5o_batch", {})
    phase5p = doc.get("phase_5p_batch", {})
    phase5q = doc.get("phase_5q_batch", {})
    phase5r = doc.get("phase_5r_batch", {})
    phase5s = doc.get("phase_5s_batch", {})
    phase5u = doc.get("phase_5u_batch", {})
    phase5v = doc.get("phase_5v_batch", {})
    phase5w = doc.get("phase_5w_batch", {})
    if (phase5f.get("id") != "phase5f_anhui_shanghai" or phase5f.get("base_status") != "partial_phase_5b" or
            phase5f.get("base_province_adcodes") != ["320000", "330000"] or phase5f.get("added_province_adcodes") != ["310000", "340000"] or
            phase5f.get("base_covered_cells") != 192 or phase5f.get("base_valid_samples") != 4588441 or phase5f.get("base_tile_bytes") != 609523802 or
            phase5f.get("added_tile_bytes") != 247734748 or phase5f.get("combined_covered_cells") != 282 or phase5f.get("combined_valid_samples") != 7841353 or
            phase5f.get("combined_cell_sha256") != "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468"):
        r.fail("land_cover.json: Phase 5B baseline or Phase 5F Anhui/Shanghai batch identity changed")
    if (phase5g.get("id") != "phase5g_shandong" or phase5g.get("base_status") != "partial_phase_5f" or
            phase5g.get("base_province_adcodes") != ["310000", "320000", "330000", "340000"] or phase5g.get("added_province_adcodes") != ["370000"] or
            phase5g.get("base_covered_cells") != 282 or phase5g.get("base_valid_samples") != 7841353 or phase5g.get("base_tile_bytes") != 857258550 or
            phase5g.get("added_tile_bytes") != 240429712 or phase5g.get("base_cell_sha256") != phase5f.get("combined_cell_sha256")):
        r.fail("land_cover.json: Phase 5F baseline or Phase 5G Shandong batch identity changed")
    if (phase5h.get("id") != "phase5h_jiangxi" or phase5h.get("base_status") != "partial_phase_5g" or
            phase5h.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "370000"] or phase5h.get("added_province_adcodes") != ["360000"] or
            phase5h.get("base_covered_cells") != 401 or phase5h.get("base_valid_samples") != 11492924 or phase5h.get("base_matched_samples") != 11492924 or
            phase5h.get("base_no_data_samples") != 0 or phase5h.get("base_tile_bytes") != 1097688262 or phase5h.get("base_cache_bytes") != 1098385954 or
            phase5h.get("added_tile_bytes") != 352973118 or phase5h.get("base_cell_sha256") != "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a"):
        r.fail("land_cover.json: Phase 5G baseline or Phase 5H Jiangxi batch identity changed")
    if (phase5i.get("id") != "phase5i_fujian" or phase5i.get("base_status") != "partial_phase_5h" or
            phase5i.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "360000", "370000"] or phase5i.get("added_province_adcodes") != ["350000"] or
            phase5i.get("base_covered_cells") != 524 or phase5i.get("base_valid_samples") != 15009154 or phase5i.get("base_matched_samples") != 15009154 or
            phase5i.get("base_no_data_samples") != 0 or phase5i.get("base_tile_bytes") != 1450661380 or phase5i.get("base_cache_bytes") != 1451360599 or
            phase5i.get("added_tile_bytes") != 147715274 or phase5i.get("base_cell_sha256") != "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400"):
        r.fail("land_cover.json: Phase 5H baseline or Phase 5I Fujian batch identity changed")
    if (phase5j.get("id") != "phase5j_henan" or phase5j.get("base_status") != "partial_phase_5i" or
            phase5j.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000"] or phase5j.get("added_province_adcodes") != ["410000"] or
            phase5j.get("base_covered_cells") != 602 or phase5j.get("base_valid_samples") != 17599447 or phase5j.get("base_matched_samples") != 17599447 or
            phase5j.get("base_no_data_samples") != 0 or phase5j.get("base_tile_bytes") != 1598376654 or phase5j.get("base_cache_bytes") != 1599077904 or
            phase5j.get("added_tile_bytes") != 482901428 or phase5j.get("base_cell_sha256") != "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16"):
        r.fail("land_cover.json: Phase 5I baseline or Phase 5J Henan batch identity changed")
    if (phase5k.get("id") != "phase5k_hubei" or phase5k.get("base_status") != "partial_phase_5j" or
            phase5k.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000"] or phase5k.get("added_province_adcodes") != ["420000"] or
            phase5k.get("base_covered_cells") != 707 or phase5k.get("base_valid_samples") != 21318309 or phase5k.get("base_matched_samples") != 21318309 or
            phase5k.get("base_no_data_samples") != 0 or phase5k.get("base_tile_bytes") != 2081278082 or phase5k.get("base_cache_bytes") != 2081981368 or
            phase5k.get("added_tile_bytes") != 183911634 or phase5k.get("base_cell_sha256") != "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c"):
        r.fail("land_cover.json: Phase 5J baseline or Phase 5K Hubei batch identity changed")
    if (phase5l.get("id") != "phase5l_hunan" or phase5l.get("base_status") != "partial_phase_5k" or
            phase5l.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000"] or phase5l.get("added_province_adcodes") != ["430000"] or
            phase5l.get("base_covered_cells") != 829 or phase5l.get("base_valid_samples") != 25365405 or phase5l.get("base_matched_samples") != 25365405 or
            phase5l.get("base_no_data_samples") != 0 or phase5l.get("base_tile_bytes") != 2265189716 or phase5l.get("base_cache_bytes") != 2265894019 or
            phase5l.get("added_tile_bytes") != 98380842 or phase5l.get("base_cell_sha256") != "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7"):
        r.fail("land_cover.json: Phase 5K baseline or Phase 5L Hunan batch identity changed")
    if (phase5m.get("id") != "phase5m_guangdong" or phase5m.get("base_status") != "partial_phase_5l" or
            phase5m.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000"] or phase5m.get("added_province_adcodes") != ["440000"] or
            phase5m.get("base_covered_cells") != 966 or phase5m.get("base_valid_samples") != 29831364 or phase5m.get("base_matched_samples") != 29831364 or
            phase5m.get("base_no_data_samples") != 0 or phase5m.get("base_tile_bytes") != 2363570558 or phase5m.get("base_cache_bytes") != 2364275369 or
            phase5m.get("added_tile_bytes") != 243938578 or phase5m.get("base_cell_sha256") != "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a"):
        r.fail("land_cover.json: Phase 5L baseline or Phase 5M Guangdong batch identity changed")
    if (phase5n.get("id") != "phase5n_guangxi" or phase5n.get("base_status") != "partial_phase_5m" or
            phase5n.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000"] or phase5n.get("added_province_adcodes") != ["450000"] or
            phase5n.get("base_covered_cells") != 1094 or phase5n.get("base_valid_samples") != 33519308 or phase5n.get("base_matched_samples") != 33522178 or
            phase5n.get("base_no_data_samples") != 2870 or phase5n.get("base_tile_bytes") != 2607509136 or phase5n.get("base_cache_bytes") != 2608215979 or
            phase5n.get("added_tile_bytes") != 382386954 or phase5n.get("base_cell_sha256") != "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870"):
        r.fail("land_cover.json: Phase 5M baseline or Phase 5N Guangxi batch identity changed")
    if (phase5o.get("id") != "phase5o_hainan" or phase5o.get("base_status") != "partial_phase_5n" or
            phase5o.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000"] or phase5o.get("added_province_adcodes") != ["460000"] or
            phase5o.get("base_covered_cells") != 1251 or phase5o.get("base_valid_samples") != 38367980 or phase5o.get("base_matched_samples") != 38370850 or
            phase5o.get("base_no_data_samples") != 2870 or phase5o.get("base_tile_bytes") != 2989896090 or phase5o.get("base_cache_bytes") != 2990604460 or
            phase5o.get("added_tile_bytes") != 33878377 or phase5o.get("base_cell_sha256") != "ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a" or
            phase5o.get("source_polygon_count") != 133 or phase5o.get("source_ring_count") != 133 or phase5o.get("source_vertex_count") != 848 or
            phase5o.get("full_geometry_retained") is not True or phase5o.get("cropped_for_download_reduction") is not False or phase5o.get("theoretical_intersecting_tile_count") != 13 or
            phase5o.get("unpublished_no_data_tiles") != ["N06E108", "N12E114", "N15E114"] or
            phase5o.get("unpublished_no_data_polygon_indices") != [22, 44, 54, 63, 69, 70, 74, 78, 80, 92, 95, 103, 118, 127]):
        r.fail("land_cover.json: Phase 5N baseline, full Hainan geometry or Phase 5O no-data tile audit changed")
    if (phase5p.get("id") != "phase5p_chongqing" or phase5p.get("base_status") != "partial_phase_5o" or
            phase5p.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000"] or phase5p.get("added_province_adcodes") != ["500000"] or
            phase5p.get("base_covered_cells") != 1294 or phase5p.get("base_valid_samples") != 39107935 or phase5p.get("base_matched_samples") != 39117349 or
            phase5p.get("base_no_data_samples") != 9414 or phase5p.get("base_tile_bytes") != 3023774467 or phase5p.get("base_cache_bytes") != 3024487400 or
            phase5p.get("added_tile_bytes") != 256948212 or phase5p.get("base_cell_sha256") != "ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22" or
            phase5p.get("source_polygon_count") != 5 or phase5p.get("source_ring_count") != 5 or phase5p.get("source_vertex_count") != 590 or
            phase5p.get("full_geometry_retained") is not True or phase5p.get("cropped_for_download_reduction") is not False or phase5p.get("theoretical_intersecting_tile_count") != 4 or
            phase5p.get("unpublished_no_data_tiles") != [] or phase5p.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5O baseline or full Chongqing geometry/published-tile audit changed")
    if (phase5q.get("id") != "phase5q_sichuan" or phase5q.get("base_status") != "partial_phase_5p" or
            phase5q.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000"] or phase5q.get("added_province_adcodes") != ["510000"] or
            phase5q.get("base_covered_cells") != 1353 or phase5q.get("base_valid_samples") != 40884449 or phase5q.get("base_matched_samples") != 40893863 or
            phase5q.get("base_no_data_samples") != 9414 or phase5q.get("base_tile_bytes") != 3280722679 or phase5q.get("base_cache_bytes") != 3281436630 or
            phase5q.get("added_tile_bytes") != 904029224 or phase5q.get("base_cell_sha256") != "106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1" or
            phase5q.get("source_polygon_count") != 4 or phase5q.get("source_ring_count") != 4 or phase5q.get("source_vertex_count") != 1187 or
            phase5q.get("full_geometry_retained") is not True or phase5q.get("cropped_for_download_reduction") is not False or phase5q.get("theoretical_intersecting_tile_count") != 14 or
            phase5q.get("unpublished_no_data_tiles") != [] or phase5q.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5P baseline or full Sichuan geometry/published-tile audit changed")
    if (phase5r.get("id") != "phase5r_guizhou" or phase5r.get("base_status") != "partial_phase_5q" or
            phase5r.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000"] or phase5r.get("added_province_adcodes") != ["520000"] or
            phase5r.get("base_covered_cells") != 1700 or phase5r.get("base_valid_samples") != 51432537 or phase5r.get("base_matched_samples") != 51441951 or
            phase5r.get("base_no_data_samples") != 9414 or phase5r.get("base_tile_bytes") != 4184751903 or phase5r.get("base_cache_bytes") != 4185470937 or
            phase5r.get("added_tile_bytes") != 0 or phase5r.get("base_cell_sha256") != "f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098" or
            phase5r.get("source_polygon_count") != 3 or phase5r.get("source_ring_count") != 3 or phase5r.get("source_vertex_count") != 664 or
            phase5r.get("full_geometry_retained") is not True or phase5r.get("cropped_for_download_reduction") is not False or phase5r.get("theoretical_intersecting_tile_count") != 6 or
            phase5r.get("unpublished_no_data_tiles") != [] or phase5r.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5Q baseline or full Guizhou geometry/zero-download tile audit changed")
    if (phase5s.get("id") != "phase5s_yunnan" or phase5s.get("base_status") != "partial_phase_5r" or
            phase5s.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000"] or phase5s.get("added_province_adcodes") != ["530000"] or
            phase5s.get("base_covered_cells") != 1786 or phase5s.get("base_valid_samples") != 55118392 or phase5s.get("base_matched_samples") != 55127806 or
            phase5s.get("base_no_data_samples") != 9414 or phase5s.get("base_tile_bytes") != 4184751903 or phase5s.get("base_cache_bytes") != 4185470937 or
            phase5s.get("added_tile_bytes") != 334084786 or phase5s.get("added_cache_tier") != "extension" or phase5s.get("base_cell_sha256") != "21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0" or
            phase5s.get("source_polygon_count") != 1 or phase5s.get("source_ring_count") != 1 or phase5s.get("source_vertex_count") != 1053 or
            phase5s.get("full_geometry_retained") is not True or phase5s.get("cropped_for_download_reduction") is not False or phase5s.get("theoretical_intersecting_tile_count") != 12 or
            phase5s.get("unpublished_no_data_tiles") != [] or phase5s.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5R baseline or full Yunnan geometry/layered-tile audit changed")
    if (phase5u.get("id") != "phase5u_beijing" or phase5u.get("base_status") != "partial_phase_5s" or
            phase5u.get("base_province_adcodes") != ["310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"] or phase5u.get("added_province_adcodes") != ["110000"] or
            phase5u.get("base_covered_cells") != 2025 or phase5u.get("base_valid_samples") != 63017393 or phase5u.get("base_matched_samples") != 63026807 or
            phase5u.get("base_no_data_samples") != 9414 or phase5u.get("base_tile_bytes") != 4518836689 or phase5u.get("base_cache_bytes") != 4519557758 or
            phase5u.get("added_tile_bytes") != 221798791 or phase5u.get("added_cache_tier") != "extension" or phase5u.get("base_cell_sha256") != "0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069" or
            phase5u.get("source_polygon_count") != 1 or phase5u.get("source_ring_count") != 1 or phase5u.get("source_vertex_count") != 243 or
            phase5u.get("full_geometry_retained") is not True or phase5u.get("cropped_for_download_reduction") is not False or phase5u.get("theoretical_intersecting_tile_count") != 2 or
            phase5u.get("unpublished_no_data_tiles") != [] or phase5u.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5S baseline or full Beijing geometry/layered-tile audit changed")
    if (phase5v.get("id") != "phase5v_tianjin_hebei" or phase5v.get("base_status") != "partial_phase_5u" or
            phase5v.get("base_province_adcodes") != ["110000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"] or phase5v.get("added_province_adcodes") != ["120000", "130000"] or
            phase5v.get("base_covered_cells") != 2045 or phase5v.get("base_valid_samples") != 63417526 or phase5v.get("base_matched_samples") != 63426940 or
            phase5v.get("base_no_data_samples") != 9414 or phase5v.get("base_tile_bytes") != 4740635480 or phase5v.get("base_cache_bytes") != 4741357567 or
            phase5v.get("added_tile_bytes") != 190810744 or phase5v.get("added_cache_tier") != "extension" or phase5v.get("base_cell_sha256") != "386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70" or
            phase5v.get("source_polygon_count") != 6 or phase5v.get("source_ring_count") != 6 or phase5v.get("source_vertex_count") != 1391 or
            phase5v.get("source_geometries", {}).get("120000") != {"polygon_count": 2, "ring_count": 2, "vertex_count": 254, "theoretical_intersecting_tile_count": 4, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []} or
            phase5v.get("source_geometries", {}).get("130000") != {"polygon_count": 4, "ring_count": 4, "vertex_count": 1137, "theoretical_intersecting_tile_count": 8, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []} or
            phase5v.get("full_geometry_retained") is not True or phase5v.get("cropped_for_download_reduction") is not False or phase5v.get("theoretical_intersecting_tile_count") != 8 or
            phase5v.get("unpublished_no_data_tiles") != [] or phase5v.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5U baseline or full Tianjin/Hebei geometry/layered-tile audit changed")
    if (phase5w.get("id") != "phase5w_shanxi" or phase5w.get("base_status") != "partial_phase_5v" or
            phase5w.get("base_province_adcodes") != ["110000", "120000", "130000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"] or phase5w.get("added_province_adcodes") != ["140000"] or
            phase5w.get("base_covered_cells") != 2188 or phase5w.get("base_valid_samples") != 68262884 or phase5w.get("base_matched_samples") != 68272298 or
            phase5w.get("base_no_data_samples") != 9414 or phase5w.get("base_tile_bytes") != 4931446224 or phase5w.get("base_cache_bytes") != 4932169835 or
            phase5w.get("added_tile_bytes") != 125186941 or phase5w.get("added_cache_tier") != "extension" or phase5w.get("base_cell_sha256") != "f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb" or
            phase5w.get("source_polygon_count") != 1 or phase5w.get("source_ring_count") != 1 or phase5w.get("source_vertex_count") != 468 or
            phase5w.get("source_geometries", {}).get("140000") != {"polygon_count": 1, "ring_count": 1, "vertex_count": 468, "theoretical_intersecting_tile_count": 7, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []} or
            phase5w.get("full_geometry_retained") is not True or phase5w.get("cropped_for_download_reduction") is not False or phase5w.get("theoretical_intersecting_tile_count") != 7 or
            phase5w.get("unpublished_no_data_tiles") != [] or phase5w.get("unpublished_no_data_polygon_indices") != []):
        r.fail("land_cover.json: Phase 5V baseline or full Shanxi geometry/layered-tile audit changed")
    batches = doc.get("batches", {})
    base = batches.get("phase5b_jiangsu_zhejiang", {})
    added = batches.get("phase5f_anhui_shanghai", {})
    shandong = batches.get("phase5g_shandong", {})
    jiangxi = batches.get("phase5h_jiangxi", {})
    fujian = batches.get("phase5i_fujian", {})
    henan = batches.get("phase5j_henan", {})
    hubei = batches.get("phase5k_hubei", {})
    hunan = batches.get("phase5l_hunan", {})
    guangdong = batches.get("phase5m_guangdong", {})
    guangxi = batches.get("phase5n_guangxi", {})
    hainan = batches.get("phase5o_hainan", {})
    chongqing = batches.get("phase5p_chongqing", {})
    sichuan = batches.get("phase5q_sichuan", {})
    guizhou = batches.get("phase5r_guizhou", {})
    yunnan = batches.get("phase5s_yunnan", {})
    beijing = batches.get("phase5u_beijing", {})
    tianjin = batches.get("phase5v_tianjin", {})
    hebei = batches.get("phase5v_hebei", {})
    shanxi = batches.get("phase5w_shanxi", {})
    base_digest = hashlib.sha256(json.dumps(base.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    added_digest = hashlib.sha256(json.dumps(added.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    shandong_digest = hashlib.sha256(json.dumps(shandong.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    jiangxi_digest = hashlib.sha256(json.dumps(jiangxi.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    fujian_digest = hashlib.sha256(json.dumps(fujian.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    henan_digest = hashlib.sha256(json.dumps(henan.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    hubei_digest = hashlib.sha256(json.dumps(hubei.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    hunan_digest = hashlib.sha256(json.dumps(hunan.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    guangdong_digest = hashlib.sha256(json.dumps(guangdong.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    guangxi_digest = hashlib.sha256(json.dumps(guangxi.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    hainan_digest = hashlib.sha256(json.dumps(hainan.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    chongqing_digest = hashlib.sha256(json.dumps(chongqing.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    sichuan_digest = hashlib.sha256(json.dumps(sichuan.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    guizhou_digest = hashlib.sha256(json.dumps(guizhou.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    yunnan_digest = hashlib.sha256(json.dumps(yunnan.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    beijing_digest = hashlib.sha256(json.dumps(beijing.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    tianjin_digest = hashlib.sha256(json.dumps(tianjin.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    hebei_digest = hashlib.sha256(json.dumps(hebei.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if (set(batches) != {"phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou", "phase5s_yunnan", "phase5u_beijing", "phase5v_tianjin", "phase5v_hebei", "phase5w_shanxi"} or base_digest != "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468" or
            added_digest != "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71" or
            shandong_digest != "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8" or
            jiangxi_digest != "65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c" or
            fujian_digest != "ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915" or henan_digest != "1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71" or hubei_digest != "9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c" or hunan_digest != "238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953" or guangdong_digest != "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6" or guangxi_digest != "6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f" or
            hainan_digest != "4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c" or chongqing_digest != "25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf" or sichuan_digest != "83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e" or guizhou_digest != "cb3208d20e3ecd72669171f04aeaa91927ab36e2e23bf6f9dd09ad4c143b880c" or yunnan_digest != "05c44240d21f94358c051ed209b3a8915c35addc1d178c316050234b25f08655" or
            beijing_digest != "5ce62bbfd354f40bf057d44968ab3fbd5f63bc7a85fc941336ec18ce313bc647" or
            tianjin_digest != "dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d" or hebei_digest != "4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0" or
            base.get("covered_cells") != 192 or base.get("valid_samples") != 4588441 or base.get("matched_samples") != 4588441 or base.get("no_data_samples") != 0):
        r.fail("land_cover.json: exact historical Phase 5B/5F–5V per-cell class aggregates were not preserved")
    combined5f = {}
    for key in set(base.get("cells", {})) | set(added.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5f[key] = finish_counts(counts)
    combined5f_digest = hashlib.sha256(json.dumps(combined5f, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5f_digest != "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468" or len(combined5f) != 282:
        r.fail("land_cover.json: exact 282-cell combined Phase 5F aggregate was not preserved")
    combined5g = {}
    for key in set(combined5f) | set(shandong.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5g[key] = finish_counts(counts)
    combined5g_digest = hashlib.sha256(json.dumps(combined5g, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5g_digest != phase5h.get("base_cell_sha256") or len(combined5g) != 401 or sum(row["valid_samples"] for row in combined5g.values()) != 11492924:
        r.fail("land_cover.json: exact 401-cell combined Phase 5G aggregate was not preserved")
    combined5h = {}
    for key in set(combined5g) | set(jiangxi.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5h[key] = finish_counts(counts)
    combined5h_digest = hashlib.sha256(json.dumps(combined5h, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5h_digest != phase5i.get("base_cell_sha256") or len(combined5h) != 524 or sum(row["valid_samples"] for row in combined5h.values()) != 15009154:
        r.fail("land_cover.json: exact 524-cell combined Phase 5H aggregate was not preserved")
    combined5i = {}
    for key in set(combined5h) | set(fujian.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5i[key] = finish_counts(counts)
    combined5i_digest = hashlib.sha256(json.dumps(combined5i, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5i_digest != phase5j.get("base_cell_sha256") or len(combined5i) != 602 or sum(row["valid_samples"] for row in combined5i.values()) != 17599447:
        r.fail("land_cover.json: exact 602-cell combined Phase 5I aggregate was not preserved")
    combined5j = {}
    for key in set(combined5i) | set(henan.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5j[key] = finish_counts(counts)
    combined5j_digest = hashlib.sha256(json.dumps(combined5j, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5j_digest != phase5k.get("base_cell_sha256") or len(combined5j) != 707 or sum(row["valid_samples"] for row in combined5j.values()) != 21318309:
        r.fail("land_cover.json: exact 707-cell combined Phase 5J aggregate was not preserved")
    combined5k = {}
    for key in set(combined5j) | set(hubei.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5k[key] = finish_counts(counts)
    combined5k_digest = hashlib.sha256(json.dumps(combined5k, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5k_digest != phase5l.get("base_cell_sha256") or len(combined5k) != 829 or sum(row["valid_samples"] for row in combined5k.values()) != 25365405:
        r.fail("land_cover.json: exact 829-cell combined Phase 5K aggregate was not preserved")
    combined5l = {}
    for key in set(combined5k) | set(hunan.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5l[key] = finish_counts(counts)
    combined5l_digest = hashlib.sha256(json.dumps(combined5l, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5l_digest != phase5m.get("base_cell_sha256") or len(combined5l) != 966 or sum(row["valid_samples"] for row in combined5l.values()) != 29831364:
        r.fail("land_cover.json: exact 966-cell combined Phase 5L aggregate was not preserved")
    combined5m = {}
    for key in set(combined5l) | set(guangdong.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5m[key] = finish_counts(counts)
    combined5m_digest = hashlib.sha256(json.dumps(combined5m, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5m_digest != phase5n.get("base_cell_sha256") or len(combined5m) != 1094 or sum(row["valid_samples"] for row in combined5m.values()) != 33519308:
        r.fail("land_cover.json: exact 1,094-cell combined Phase 5M aggregate was not preserved")
    combined5n = {}
    for key in set(combined5m) | set(guangxi.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5n[key] = finish_counts(counts)
    combined5n_digest = hashlib.sha256(json.dumps(combined5n, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5n_digest != phase5o.get("base_cell_sha256") or len(combined5n) != 1251 or sum(row["valid_samples"] for row in combined5n.values()) != 38367980:
        r.fail("land_cover.json: exact 1,251-cell combined Phase 5N aggregate was not preserved")
    combined5o = {}
    for key in set(combined5n) | set(hainan.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5o[key] = finish_counts(counts)
    combined5o_digest = hashlib.sha256(json.dumps(combined5o, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if combined5o_digest != phase5p.get("base_cell_sha256") or len(combined5o) != 1294 or sum(row["valid_samples"] for row in combined5o.values()) != 39107935:
        r.fail("land_cover.json: exact 1,294-cell combined Phase 5O aggregate was not preserved")
    combined5p = {}
    for key in set(combined5o) | set(chongqing.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan, chongqing):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5p[key] = finish_counts(counts)
    combined5p_digest = hashlib.sha256(json.dumps(combined5p, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    combined5q = {}
    for key in set(combined5p) | set(sichuan.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan, chongqing, sichuan):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5q[key] = finish_counts(counts)
    combined5q_digest = hashlib.sha256(json.dumps(combined5q, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    combined5r = {}
    for key in set(combined5q) | set(guizhou.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan, chongqing, sichuan, guizhou):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5r[key] = finish_counts(counts)
    combined5r_digest = hashlib.sha256(json.dumps(combined5r, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    combined5s = {}
    for key in set(combined5r) | set(yunnan.get("cells", {})):
        counts = empty_counts()
        for aggregate in (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan, chongqing, sichuan, guizhou, yunnan):
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5s[key] = finish_counts(counts)
    combined5s_digest = hashlib.sha256(json.dumps(combined5s, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    historical = (base, added, shandong, jiangxi, fujian, henan, hubei, hunan, guangdong, guangxi, hainan, chongqing, sichuan, guizhou, yunnan, beijing)
    combined5u = {}
    for key in set(combined5s) | set(beijing.get("cells", {})):
        counts = empty_counts()
        for aggregate in historical:
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5u[key] = finish_counts(counts)
    combined5u_digest = hashlib.sha256(json.dumps(combined5u, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    historical5v = (*historical, tianjin, hebei)
    combined5v = {}
    for key in set(combined5u) | set(tianjin.get("cells", {})) | set(hebei.get("cells", {})):
        counts = empty_counts()
        for aggregate in historical5v:
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    counts[code] += count
        combined5v[key] = finish_counts(counts)
    combined5v_digest = hashlib.sha256(json.dumps(combined5v, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    total_digest = hashlib.sha256(json.dumps(doc.get("cells", {}), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    if (combined5p_digest != phase5q.get("base_cell_sha256") or len(combined5p) != 1353 or sum(row["valid_samples"] for row in combined5p.values()) != 40884449 or
            combined5q_digest != phase5r.get("base_cell_sha256") or len(combined5q) != 1700 or sum(row["valid_samples"] for row in combined5q.values()) != 51432537 or
            combined5r_digest != phase5s.get("base_cell_sha256") or len(combined5r) != 1786 or sum(row["valid_samples"] for row in combined5r.values()) != 55118392 or
            combined5s_digest != phase5u.get("base_cell_sha256") or len(combined5s) != 2025 or sum(row["valid_samples"] for row in combined5s.values()) != 63017393 or
            combined5u_digest != phase5v.get("base_cell_sha256") or len(combined5u) != 2045 or sum(row["valid_samples"] for row in combined5u.values()) != 63417526 or
            combined5v_digest != phase5w.get("base_cell_sha256") or len(combined5v) != 2188 or sum(row["valid_samples"] for row in combined5v.values()) != 68262884 or
            total_digest != "c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe"):
        r.fail("land_cover.json: exact Phase 5P/5Q/5R/5S/5U/5V baselines or current Phase 5W total hash were not preserved")
    if doc.get("no_data", {}).get("value") != 0 or "not" not in doc.get("no_data", {}).get("rule", "") or "CC BY 4.0" != doc.get("license") or "ESA WorldCover project 2021" not in doc.get("attribution", ""):
        r.fail("land_cover.json: no-data or CC BY 4.0 attribution semantics missing")
    crosswalk = doc.get("crosswalk", [])
    ids = [row.get("source_class") for row in crosswalk]
    if ids != [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100] or len({row.get("key") for row in crosswalk}) != 11:
        r.fail("land_cover.json: published 11-class crosswalk mismatch")
    if any(row.get("key") in {"pasture", "forest_deciduous", "forest_evergreen"} for row in crosswalk):
        r.fail("land_cover.json: unsupported forest subtypes/pasture invented")
    n = len(world["cover"])
    if len(doc.get("valid_samples", [])) != n or len(doc.get("no_data_samples", [])) != n or len(doc.get("matched_samples", [])) != n:
        r.fail("land_cover.json: full-grid sample arrays have wrong lengths")
        return
    class_totals = {str(code): 0 for code in ids}
    valid_total = matched_total = nodata_total = 0
    for i in range(n):
        row = doc.get("cells", {}).get(str(i))
        if row is None:
            if world["cover"][i] is not None or any(world["pct"][key][i] is not None for key in PCT_KEYS) or doc["valid_samples"][i] is not None:
                r.fail(f"land_cover.json: uncovered cell {i} became measured zero/non-null")
                break
            matched = doc["matched_samples"][i]
            nodata = doc["no_data_samples"][i]
            if matched is None:
                if nodata is not None:
                    r.fail(f"land_cover.json: unmatched cell {i} has a no-data count")
                    break
            else:
                if not isinstance(matched, int) or matched <= 0 or nodata != matched:
                    r.fail(f"land_cover.json: no-data-only cell {i} must retain matched=no-data and null valid/cover")
                    break
                matched_total += matched
                nodata_total += nodata
            continue
        expected = finish_counts(row.get("class_counts", {}))
        if expected is None or row.get("valid_samples") != expected["valid_samples"] or row.get("class_shares") != expected["class_shares"] or row.get("dominant_class") != expected["dominant_class"] or row.get("cover") != expected["cover"] or row.get("pct") != expected["pct"]:
            r.fail(f"land_cover.json: cell {i} shares/dominant class do not recompute from source-pixel counts")
            break
        if world["cover"][i] != row["cover"] or any(world["pct"][key][i] != row["pct"][key] for key in PCT_KEYS):
            r.fail(f"land_cover.json: cell {i} world cover/pct arrays differ from sourced aggregate")
            break
        if not isinstance(row["valid_samples"], int) or row["valid_samples"] <= 0 or sum(row["class_counts"].values()) != row["valid_samples"] or abs(sum(row["class_shares"].values()) - 1) > 1e-7:
            r.fail(f"land_cover.json: cell {i} sample/share totals do not reconcile")
            break
        valid = row["valid_samples"]
        matched = doc["matched_samples"][i]
        nodata = doc["no_data_samples"][i]
        if not isinstance(matched, int) or not isinstance(nodata, int) or matched != valid + nodata or doc["valid_samples"][i] != valid:
            r.fail(f"land_cover.json: cell {i} valid/no-data sample accounting mismatch")
            break
        for code in ids:
            class_totals[str(code)] += row["class_counts"][str(code)]
        valid_total += valid
        matched_total += matched
        nodata_total += nodata
    coverage = doc.get("coverage", {})
    covered = {int(key) for key in doc.get("cells", {})}
    checks = {
        "grid_cells": n, "covered_cells": len(covered), "uncovered_cells": n - len(covered),
        "covered_land_cells": sum(world["owner"][i] >= 0 for i in covered),
        "covered_water_cells": sum(world["owner"][i] < 0 for i in covered),
        "no_data_only_cells": sum(doc["matched_samples"][i] is not None and i not in covered for i in range(n)),
        "valid_samples": valid_total, "matched_samples": matched_total, "no_data_samples": nodata_total,
    }
    for key, expected in checks.items():
        if coverage.get(key) != expected:
            r.fail(f"land_cover.json coverage {key}: {coverage.get(key)} != recomputed {expected}")
    for i in range(n):
        key = str(i)
        expected_counts = empty_counts()
        for aggregate in batches.values():
            row = aggregate.get("cells", {}).get(key)
            if row:
                for code, count in row["class_counts"].items():
                    expected_counts[code] += count
        actual = doc.get("cells", {}).get(key)
        if (actual["class_counts"] if actual else empty_counts()) != expected_counts:
            r.fail(f"land_cover.json: cell {i} is not the exact sum of its Phase 5B/5F–5S/5U/5V/5W batch contributions")
            break
        expected_matched = sum(aggregate.get("matched_samples_by_cell", {}).get(key, 0) for aggregate in batches.values())
        expected_no_data = sum(aggregate.get("no_data_samples_by_cell", {}).get(key, 0) for aggregate in batches.values())
        if doc["matched_samples"][i] != (expected_matched or None) or doc["no_data_samples"][i] != (expected_no_data if expected_matched else None):
            r.fail(f"land_cover.json: cell {i} matched/no-data counts differ from batch contributions")
            break
    for batch_id, aggregate in batches.items():
        cells = aggregate.get("cells", {})
        if (aggregate.get("covered_cells") != len(cells) or
                aggregate.get("valid_samples") != sum(row["valid_samples"] for row in cells.values()) or
                aggregate.get("matched_samples") != sum(aggregate.get("matched_samples_by_cell", {}).values()) or
                aggregate.get("no_data_samples") != sum(aggregate.get("no_data_samples_by_cell", {}).values()) or
                aggregate.get("class_samples") != {str(code): sum(row["class_counts"][str(code)] for row in cells.values()) for code in ids}):
            r.fail(f"land_cover.json: {batch_id} batch totals do not recompute")
    if sum(aggregate.get("valid_samples", 0) for aggregate in batches.values()) != valid_total or sum(aggregate.get("matched_samples", 0) for aggregate in batches.values()) != matched_total or sum(aggregate.get("no_data_samples", 0) for aggregate in batches.values()) != nodata_total:
        r.fail("land_cover.json: Phase 5B/5F–5S/5U/5V/5W sample totals do not add to the current scope")
    if not shandong.get("covered_cells") or not shandong.get("valid_samples"):
        r.fail("land_cover.json: Shandong batch has no real covered cells/samples")
    if not jiangxi.get("covered_cells") or not jiangxi.get("valid_samples"):
        r.fail("land_cover.json: Jiangxi batch has no real covered cells/samples")
    if not fujian.get("covered_cells") or not fujian.get("valid_samples"):
        r.fail("land_cover.json: Fujian batch has no real covered cells/samples")
    if not henan.get("covered_cells") or not henan.get("valid_samples"):
        r.fail("land_cover.json: Henan batch has no real covered cells/samples")
    if not hubei.get("covered_cells") or not hubei.get("valid_samples"):
        r.fail("land_cover.json: Hubei batch has no real covered cells/samples")
    if not hunan.get("covered_cells") or not hunan.get("valid_samples"):
        r.fail("land_cover.json: Hunan batch has no real covered cells/samples")
    if not guangdong.get("covered_cells") or not guangdong.get("valid_samples"):
        r.fail("land_cover.json: Guangdong batch has no real covered cells/samples")
    if not guangxi.get("covered_cells") or not guangxi.get("valid_samples"):
        r.fail("land_cover.json: Guangxi batch has no real covered cells/samples")
    if not hainan.get("covered_cells") or not hainan.get("valid_samples"):
        r.fail("land_cover.json: Hainan batch has no real covered cells/samples")
    if not chongqing.get("covered_cells") or not chongqing.get("valid_samples"):
        r.fail("land_cover.json: Chongqing batch has no real covered cells/samples")
    if not sichuan.get("covered_cells") or not sichuan.get("valid_samples"):
        r.fail("land_cover.json: Sichuan batch has no real covered cells/samples")
    if not guizhou.get("covered_cells") or not guizhou.get("valid_samples"):
        r.fail("land_cover.json: Guizhou batch has no real covered cells/samples")
    if not yunnan.get("covered_cells") or not yunnan.get("valid_samples"):
        r.fail("land_cover.json: Yunnan batch has no real covered cells/samples")
    if not beijing.get("covered_cells") or not beijing.get("valid_samples"):
        r.fail("land_cover.json: Beijing batch has no real covered cells/samples")
    if not tianjin.get("covered_cells") or not tianjin.get("valid_samples"):
        r.fail("land_cover.json: Tianjin batch has no real covered cells/samples")
    if not hebei.get("covered_cells") or not hebei.get("valid_samples"):
        r.fail("land_cover.json: Hebei batch has no real covered cells/samples")
    if not shanxi.get("covered_cells") or not shanxi.get("valid_samples"):
        r.fail("land_cover.json: Shanxi batch has no real covered cells/samples")
    if coverage.get("class_samples") != class_totals:
        r.fail("land_cover.json: class sample totals do not recompute")
    state_ids = [state["fips"] for state in world["states"]]
    if coverage.get("province_cells") != {code: sum(world["owner"][i] == state_ids.index(code) for i in covered) for code in doc["province_adcodes"]}:
        r.fail("land_cover.json: province-owned cell coverage does not recompute")
    if (coverage.get("tile_count") != 64 or coverage.get("tile_bytes") != 5056633165 or
            coverage.get("primary_selected_bytes") != 4184751903 or coverage.get("extension_selected_bytes") != 871881262 or
            coverage.get("primary_cache_bytes") != 4185470937 or coverage.get("extension_cache_bytes") != 871886348 or coverage.get("cache_bytes") != 5057357285 or
            coverage.get("primary_cache_budget_bytes") != 4 * 1024 ** 3 or coverage.get("extension_cache_budget_bytes") != 1024 ** 3 or coverage.get("cache_budget_bytes") != 5 * 1024 ** 3 or
            coverage.get("primary_cache_bytes") > 4 * 1024 ** 3 or coverage.get("extension_cache_bytes") > 1024 ** 3 or coverage.get("cache_bytes") > 5 * 1024 ** 3):
        r.fail("land_cover.json: exact sixty-four-tile or independent primary/extension byte budget mismatch")
    tiers = doc.get("cache_tiers", [])
    if (len(tiers) != 2 or [row.get("tier") for row in tiers] != ["primary", "extension"] or
            tiers[0].get("bytes") != 4185470937 or tiers[1].get("bytes") != 871886348 or
            "CHINACIV_WORLDCOVER_EXTENSION" not in doc.get("rebuild", {}).get("offline", "") or
            "/home/" in json.dumps({"tiers": tiers, "rebuild": doc.get("rebuild")}, ensure_ascii=False)):
        r.fail("land_cover.json: logical cache tiers, relocatable rebuild instructions or host-path exclusion failed")
    tiles = coverage.get("tiles", [])
    if (len(tiles) != 64 or len({row.get("file") for row in tiles}) != 64 or
            {row.get("file") for row in tiles} != set(phase5w.get("base_tile_files", []) + phase5w.get("added_tile_files", [])) or
            any(len(str(row.get("sha256", ""))) != 64 for row in tiles) or sum(row.get("samples", -1) for row in tiles) != matched_total or
            sum(row.get("cache_tier") == "primary" for row in tiles) != 54 or sum(row.get("cache_tier") == "extension" for row in tiles) != 10 or
            any(row.get("cache_tier") != "extension" for row in tiles if row.get("file") in phase5s.get("added_tile_files", []) + phase5u.get("added_tile_files", []) + phase5v.get("added_tile_files", []) + phase5w.get("added_tile_files", [])) or
            coverage.get("covered_cells_delta_from_phase_5b") != len(covered) - 192 or
            coverage.get("valid_samples_delta_from_phase_5b") != valid_total - 4588441 or
            coverage.get("covered_cells_delta_from_phase_5f") != len(covered) - 282 or
            coverage.get("valid_samples_delta_from_phase_5f") != valid_total - 7841353 or
            coverage.get("covered_cells_delta_from_phase_5g") != len(covered) - 401 or
            coverage.get("valid_samples_delta_from_phase_5g") != valid_total - 11492924 or
            coverage.get("covered_cells_delta_from_phase_5h") != len(covered) - 524 or
            coverage.get("valid_samples_delta_from_phase_5h") != valid_total - 15009154 or
            coverage.get("covered_cells_delta_from_phase_5i") != len(covered) - 602 or
            coverage.get("valid_samples_delta_from_phase_5i") != valid_total - 17599447 or
            coverage.get("covered_cells_delta_from_phase_5j") != len(covered) - 707 or
            coverage.get("valid_samples_delta_from_phase_5j") != valid_total - 21318309 or
            coverage.get("covered_cells_delta_from_phase_5k") != len(covered) - 829 or
            coverage.get("valid_samples_delta_from_phase_5k") != valid_total - 25365405 or
            coverage.get("covered_cells_delta_from_phase_5l") != len(covered) - 966 or
            coverage.get("valid_samples_delta_from_phase_5l") != valid_total - 29831364 or
            coverage.get("covered_cells_delta_from_phase_5m") != len(covered) - 1094 or
            coverage.get("valid_samples_delta_from_phase_5m") != valid_total - 33519308 or
            coverage.get("covered_cells_delta_from_phase_5n") != len(covered) - 1251 or
            coverage.get("valid_samples_delta_from_phase_5n") != valid_total - 38367980 or
            coverage.get("covered_cells_delta_from_phase_5o") != len(covered) - 1294 or
            coverage.get("valid_samples_delta_from_phase_5o") != valid_total - 39107935 or
            coverage.get("covered_cells_delta_from_phase_5p") != len(covered) - 1353 or
            coverage.get("valid_samples_delta_from_phase_5p") != valid_total - 40884449 or
            coverage.get("covered_cells_delta_from_phase_5q") != len(covered) - 1700 or
            coverage.get("valid_samples_delta_from_phase_5q") != valid_total - 51432537 or
            coverage.get("covered_cells_delta_from_phase_5r") != len(covered) - 1786 or
            coverage.get("valid_samples_delta_from_phase_5r") != valid_total - 55118392 or
            coverage.get("covered_cells_delta_from_phase_5s") != len(covered) - 2025 or
            coverage.get("valid_samples_delta_from_phase_5s") != valid_total - 63017393 or
            coverage.get("covered_cells_delta_from_phase_5u") != len(covered) - 2045 or
            coverage.get("valid_samples_delta_from_phase_5u") != valid_total - 63417526 or
            coverage.get("covered_cells_delta_from_phase_5v") != len(covered) - 2188 or
            coverage.get("valid_samples_delta_from_phase_5v") != valid_total - 68262884):
        r.fail("land_cover.json: tile samples/hashes or additive Phase 5F–5S/5U/5V/5W deltas do not reconcile")
    tree = next((lens for lens in lenses.get("lenses", []) if lens.get("id") == "landcover_tree_share"), None)
    if tree is None or tree.get("values") != world["pct"]["forest"]:
        r.fail("land_cover.json: tree-cover lens is not the sourced per-cell forest share")
    if r.count("FAIL") == 0 or not any("land_cover" in message for _, message in r.lines):
        r.ok(f"land_cover.json: 64 exact tiles, {len(covered)} covered cells and {valid_total:,} valid samples; all Phase 5B–5V batches plus Shanxi, full-geometry/layered-cache audit and world/lens arrays reconcile")


def check_empty(r, name, doc):
    if name in {"resources.json", "infrastructure.json", "disasters.json", "citizens.json", "districts.json"}:
        r.fail(f"{name}: populated contract was replaced by an empty/legacy output")
    if not isinstance(doc, dict) or doc.get("status") != "empty_phase_1" or not doc.get("note"):
        r.fail(f"{name}: optional layer needs explicit empty_phase_1 status and explanation")
        return
    keys = {"resources.json": ["items"], "counties.json": ["rows"], "infrastructure.json": ["roads", "rail", "ports", "airports"],
            "military.json": ["installations", "ranges"], "wonders.json": ["wonders"], "trade.json": ["zones", "routes"], "disasters.json": ["events"]}
    for key in keys.get(name, []):
        if doc.get(key) != []:
            r.fail(f"{name}: {key} must be empty until real China data exists")
    if name == "counties.json" and (not doc.get("columns") or doc.get("fields") == []):
        r.fail("counties.json: empty rows still need a documented table contract")
    r.note(f"{name}: honest empty/WIP contract")


def builder_checks():
    from . import build as build_pkg
    out = []
    for m in sorted(pkgutil.iter_modules(build_pkg.__path__), key=lambda m: m.name):
        mod = importlib.import_module(f"{build_pkg.__name__}.{m.name}")
        if callable(getattr(mod, "check", None)):
            out.append((m.name, mod.check))
    return out


def run_builder_checks(r, web_dir, checks=None):
    checks = builder_checks() if checks is None else checks
    for name, fn in checks:
        try:
            lines = fn(web_dir) or []
        except Exception as exc:
            r.fail(f"{name}: check() raised {type(exc).__name__}: {exc}")
            continue
        for item in lines:
            try:
                level, msg = item
            except (TypeError, ValueError):
                r.fail(f"{name}: malformed builder check {item!r}")
                continue
            level = str(level).upper()
            if level not in LEVELS:
                r.fail(f"{name}: unknown level {level}")
            else:
                r._add(level, f"{name}: {msg}")


def _load(r, web_dir, name, required=True):
    path = Path(web_dir) / name
    if not path.exists():
        (r.fail if required else r.note)(f"{name}: missing")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError as exc:
        r.fail(f"{name}: invalid JSON ({exc})")
        return None


def run(web_dir=WEB_DATA, interim_dir=INTERIM, quiet=False, builder_checks_=None):
    r = Report(quiet)
    r.section("core contracts")
    docs = {name: _load(r, web_dir, name) for name in REQUIRED}
    docs.update({name: _load(r, web_dir, name, name in {"citizens.json", "districts.json"}) for name in OPTIONAL})
    if any(docs[name] is None for name in REQUIRED):
        return r
    ctx = check_world(r, docs["world.json"])
    sources = check_sources(r, docs["sources.json"])
    if ctx:
        check_states(r, docs["states.json"], ctx)
        check_cities(r, docs["cities.json"], ctx)
        check_lenses(r, docs["lenses.json"], ctx, sources, docs["states.json"], docs["cities.json"])
    check_nation(r, docs["nation.json"], docs["states.json"], docs["cities.json"])
    check_empty(r, "counties.json", docs["counties.json"])
    r.section("optional layers")
    for name in OPTIONAL:
        doc = docs[name]
        if doc is None:
            continue
        if name == "citizens.json" and doc.get("status") == "partial_phase_4a":
            check_citizens(r, doc, docs["states.json"], docs["nation.json"])
        elif name == "districts.json" and doc.get("status") == "partial_phase_4a":
            check_districts(r, doc, docs["cities.json"], docs["nation.json"])
        elif name == "admin_areas.json" and doc.get("status") == "partial_phase_5e":
            check_admin_areas(r, doc, docs["world.json"])
        elif name == "land_cover.json" and doc.get("status") == "partial_phase_5w":
            check_landcover(r, doc, docs["world.json"], docs["lenses.json"])
        elif name == "infrastructure.json" and doc.get("status") == "partial_phase_4b":
            check_infrastructure(r, doc, ctx)
        elif name == "military.json" and doc.get("status") == "partial_phase_4b":
            check_military(r, doc)
        elif name == "wonders.json" and doc.get("status") == "partial_phase_4b":
            check_wonders(r, doc, ctx, docs["world.json"])
        elif doc.get("status") == "partial_phase_3":
            if name == "resources.json":
                check_resources(r, doc, ctx)
            elif name == "infrastructure.json":
                check_infrastructure(r, doc, ctx)
            elif name == "disasters.json":
                check_disasters(r, doc, ctx)
        else:
            check_empty(r, name, doc)
    if ctx:
        check_earthquake_lens(r, docs["lenses.json"], docs["disasters.json"], ctx)
    r.section("builder checks")
    run_builder_checks(r, web_dir, builder_checks_)
    return r


def main(web_dir=WEB_DATA, interim_dir=INTERIM):
    report = run(web_dir, interim_dir)
    print(f"\ncheck: {report.count('PASS')} pass, {report.count('WARN')} warn, {report.count('SKIP')} skip, {report.count('FAIL')} fail")
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

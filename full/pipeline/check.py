"""Validate every Phase 2 China contract and its provenance.

Every diagnostic is PASS, NOTE, WARN or FAIL; any FAIL exits 1.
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
from .core.paths import CACHE, INTERIM, RAW, WEB_DATA
from .core.fetch import read_manifest

REQUIRED = ["world.json", "cities.json", "states.json", "nation.json", "lenses.json", "sources.json", "counties.json"]
OPTIONAL = ["resources.json", "infrastructure.json", "military.json", "wonders.json", "trade.json", "citizens.json", "districts.json", "disasters.json"]
YIELD_KEYS = ["food", "production", "gold", "science", "culture"]
LEVELS = ("PASS", "NOTE", "WARN", "FAIL")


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
    for key, lo, hi in (("owner", -1, 33), ("county", -1, -1), ("water", 0, 3), ("cover", 0, 11)):
        check_cells(r, f"world.json {key}", world[key], n, lo, hi)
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
    if not all(set(world["pct"][k]) == {0} for k in world["pct"]):
        r.fail("world.json: unavailable land cover must not contain invented shares")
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
    return {"n": n, "grid": grid, "owner": world["owner"], "states": states, "width": world["width"], "height": world["height"]}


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


def check_states(r, states, ctx):
    if not isinstance(states, list) or len(states) != 34:
        r.fail("states.json: expected 34 provinces")
        return
    if [s.get("fips") for s in states] != [s.get("fips") for s in ctx["states"]]:
        r.fail("states.json: order differs from world.json")
    for state in states:
        check_econ(r, f"states.json {state.get('fips')}", state)
        if state.get("mainland") and (state.get("gdp") is None or state.get("population") is None):
            r.fail(f"states.json {state.get('fips')}: mainland value missing")
        if not state.get("mainland") and (state.get("gdp") is not None or state.get("population") is not None):
            r.fail(f"states.json {state.get('fips')}: HK/Macau/Taiwan must remain null")
    by_id = {s["fips"]: s for s in states}
    spots = [("440000", "gdp", 14148890), ("320000", "gdp", 13669690), ("440000", "population", 126012510), ("370000", "population", 101527453)]
    for fips, key, expected in spots:
        if by_id[fips][key] != expected:
            r.fail(f"states.json {fips} {key}: expected {expected}, got {by_id[fips][key]}")
    if sum(s["gdp"] is not None for s in states) != 31 or sum(s["population"] is not None for s in states) != 31:
        r.fail("states.json: expected exactly 31 values in each economic dataset")
    r.ok("states.json: 31 mainland values; corrected GDP/population spot checks and HK/Macau/Taiwan nulls pass")


def check_cities(r, cities, ctx):
    if not isinstance(cities, list) or not 60 <= len(cities) <= 100:
        r.fail("cities.json: expected 60–100 selected cities")
        return
    ids = [c.get("id") for c in cities]
    if len(set(ids)) != len(ids) or any(not re.fullmatch(r"ne-\d+", str(i)) for i in ids):
        r.fail("cities.json: IDs must be unique Natural Earth ne-* identifiers")
    if [c.get("population") for c in cities] != sorted((c.get("population") for c in cities), reverse=True):
        r.fail("cities.json: not sorted by Natural Earth population")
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
        if len(city["peers"]) != 5 or city["id"] in city["peers"] or not set(city["peers"]) <= set(ids):
            r.fail(f"{what}: invalid peer references")
    if sum(c.get("capital") is True for c in cities) != 1:
        r.fail("cities.json: expected Beijing as the sole national capital")
    r.ok(f"cities.json: {len(cities)} sourced China places, unique IDs, valid cells and population ranks")


def check_nation(r, nation, states):
    if not need_keys(r, "nation.json", nation, ["country", "vintage", "year", "gdp_vintage", "nation", "yields", "industries", "coverage", "map_notice"]):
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
    if "标准地图" not in nation["map_notice"]:
        r.fail("nation.json: missing map-review compliance notice")
    r.ok("nation.json: units, vintages, 31-province totals and compliance notice pass")


def check_lenses(r, doc, ctx, source_ids):
    fails_before = r.count("FAIL")
    if not need_keys(r, "lenses.json", doc, ["vintage", "groups", "lenses"]):
        return
    ids = Counter(l.get("id") for l in doc["lenses"])
    expected = {"gdp", "population", "city_population", "elevation", "water_depth", "relief"}
    if set(ids) != expected or any(n != 1 for n in ids.values()):
        r.fail(f"lenses.json: expected {sorted(expected)}")
    for lens in doc["lenses"]:
        vals = lens.get("values")
        if not isinstance(vals, list) or len(vals) != ctx["n"]:
            r.fail(f"lenses.json {lens.get('id')}: wrong cell-array length")
            continue
        if any(v is not None and not is_num(v) for v in vals):
            r.fail(f"lenses.json {lens.get('id')}: non-finite/non-numeric cell value")
        if lens["id"] in {"gdp", "population", "city_population", "elevation", "relief"} and any(v is not None and o < 0 for v, o in zip(vals, ctx["owner"])):
            r.fail(f"lenses.json {lens.get('id')}: land/province metric has a value on water")
        if lens["id"] == "water_depth":
            if any(v is not None and o >= 0 for v, o in zip(vals, ctx["owner"])) or any(v is not None and v > 0 for v in vals):
                r.fail("lenses.json water_depth: values must be nonpositive and restricted to water")
        if lens["id"] == "relief":
            if lens.get("format") != "category" or len(lens.get("categories", [])) != 4 or any(v is not None and (not isinstance(v, int) or not 0 <= v <= 3) for v in vals):
                r.fail("lenses.json relief: expected four categorical classes and nullable integer indices")
        if lens.get("source") not in source_ids:
            r.fail(f"lenses.json {lens.get('id')}: unknown source")
        if not lens.get("note") or "0" not in lens["note"]:
            r.fail(f"lenses.json {lens.get('id')}: missing null-not-zero legend")
        lo, hi = lens.get("domain", [])
        if not is_num(lo) or not is_num(hi) or lo >= hi:
            r.fail(f"lenses.json {lens.get('id')}: invalid domain")
    if r.count("FAIL") == fails_before:
        r.ok(f"lenses.json: {len(doc['lenses'])} sourced, full-grid, null-safe lenses pass")


def check_sources(r, sources):
    if not isinstance(sources, list) or len(sources) != 6:
        r.fail("sources.json: expected four baseline plus two physical-data sources")
        return set()
    ids = set()
    for source in sources:
        if not need_keys(r, f"sources.json {source.get('id')}", source, ["id", "title", "publisher", "homepage", "license", "description", "used_for", "vintage", "files"]):
            continue
        ids.add(source["id"])
        if not source["files"]:
            r.fail(f"sources.json {source['id']}: no cached files cited")
            continue
        manifest = read_manifest(source["id"])
        for file in source["files"]:
            is_new = source["id"] in {"etopo_china", "natural_earth_hydro"}
            path = CACHE / source["id"] / file["file"] if is_new else RAW / file["file"]
            if not path.is_file():
                r.fail(f"sources.json {source['id']}: cached file missing")
                continue
            body = path.read_bytes()
            if file.get("sha256") != hashlib.sha256(body).hexdigest() or file.get("bytes") != len(body):
                r.fail(f"sources.json {source['id']}: checksum/size mismatch")
            if is_new:
                entry = manifest.get(file["file"], {})
                if file.get("retrieved") != entry.get("retrieved") or not file.get("final_url") or file.get("final_url") != entry.get("final_url"):
                    r.fail(f"sources.json {source['id']}: final URL/retrieval provenance mismatch")
            elif file.get("retrieved") is not None:
                r.fail(f"sources.json {source['id']}: unknown retrieval time must be null")
        if source["id"] == "etopo_china" and source.get("metadata", {}).get("units", {}).get("alt") != "metres":
            r.fail("sources.json etopo_china: altitude unit must be metres")
    r.ok("sources.json: six sources, final URLs, cache sizes and SHA-256 hashes verified")
    return ids


def check_empty(r, name, doc):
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
    docs.update({name: _load(r, web_dir, name, False) for name in OPTIONAL})
    if any(docs[name] is None for name in REQUIRED):
        return r
    ctx = check_world(r, docs["world.json"])
    sources = check_sources(r, docs["sources.json"])
    if ctx:
        check_states(r, docs["states.json"], ctx)
        check_cities(r, docs["cities.json"], ctx)
        check_lenses(r, docs["lenses.json"], ctx, sources)
    check_nation(r, docs["nation.json"], docs["states.json"])
    check_empty(r, "counties.json", docs["counties.json"])
    r.section("optional layers")
    for name in OPTIONAL:
        if docs[name] is not None:
            check_empty(r, name, docs[name])
    r.section("builder checks")
    run_builder_checks(r, web_dir, builder_checks_)
    return r


def main(web_dir=WEB_DATA, interim_dir=INTERIM):
    report = run(web_dir, interim_dir)
    print(f"\ncheck: {report.count('PASS')} pass, {report.count('WARN')} warn, {report.count('FAIL')} fail")
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

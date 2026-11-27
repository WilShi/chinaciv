"""Province panels: exact 2024(r) GDP and 2020 census population, null elsewhere."""

from ..china import ABBR, empty_econ, ranks
from ..china_mapping import PROVINCE_BY_ID
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, load_web, write_web

from .official import province_official

REQUIRES = ["_world", "wikipedia_gdp", "wikipedia_population", "resources.json", "nbs_yearbook_2025", "nbs_census_2020"]
PRODUCES = ["states.json"]


def build():
    world = load_interim("_world")
    gdp = load_interim("wikipedia_gdp")
    pop = load_interim("wikipedia_population")
    resources = load_web("resources.json")
    yearbook = load_interim("nbs_yearbook_2025")
    census = load_interim("nbs_census_2020")
    energy_types = [t["id"] for t in resources["types"] if t.get("unit") == "MW"]
    grid = HexGrid(**world["grid"])
    states = []
    for i, fips in enumerate(world["states"]):
        _, _, name_en, name_zh, mainland = PROVINCE_BY_ID[fips]
        cells = [c for c, o in enumerate(world["owner"]) if o == i]
        label = None
        if cells:
            label = {
                "x": round(sum(grid.center(*grid.col_row(c))[0] for c in cells) / len(cells), 1),
                "y": round(sum(grid.center(*grid.col_row(c))[1] for c in cells) / len(cells), 1),
                "angle": 0, "size": 70,
            }
        value_gdp, value_pop = gdp["values"][fips], pop["values"][fips]
        mapped = resources["summary"]["states"].get(ABBR[fips], {})
        official = province_official(yearbook, census, fips)
        econ = empty_econ(value_pop, value_gdp, 2024)
        employment = official["employment_2024"]
        if employment:
            econ["yields"]["food"] = employment["counts"]["employment_primary"]
            econ["yields"]["production"] = employment["counts"]["employment_secondary"]
        energy = {
            "unit": "MW",
            "total": sum((mapped.get(k, {}).get("value") or 0) for k in energy_types),
            "by_type": {k: mapped.get(k, {}).get("value") or 0 for k in energy_types},
            "sites": {k: mapped.get(k, {}).get("count") or 0 for k in energy_types},
            "note": "仅为 Phase 3 展示的 WRI ≥500 MW 记录；不是省级总装机容量。MRDS 不以 MW 计入。",
        }
        states.append({
            "fips": fips, "adcode": fips, "abbr": ABBR[fips], "name": name_zh, "name_en": name_en, "aliases": [name_zh, name_en, ABBR[fips]],
            "mainland": mainland, **econ, **official, "population_year": 2020 if value_pop is not None else None,
            "gdp_unit": "million CNY", "population_unit": "people", "ranks": {}, "label": label, "land": None, "energy": energy,
            "source_ids": ["datav_provinces", "wikipedia_gdp", "wikipedia_population", "nbs_yearbook_2025", "nbs_census_2020"],
            "missing_note": None if mainland else "香港、澳门、台湾在这两个指定经济数据集中保持 null；不是 0。",
        })
    ranks(states, ["food", "production", "gold", "science", "culture"])
    pop_order = sorted((s for s in states if s["population"] is not None), key=lambda s: -s["population"])
    for rank, state in enumerate(pop_order, 1):
        state["ranks"]["population"] = rank
    write_web("states.json", states)
    print(f"    {len(states)} provinces; {sum(s['gdp'] is not None for s in states)} GDP and {sum(s['population'] is not None for s in states)} population values")

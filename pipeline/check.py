import json
from pathlib import Path

from .paths import WEB_DATA


def check(web_data=WEB_DATA):
    web_data = Path(web_data)
    loaded = {}
    for name in ("provinces", "cities", "hexes", "sources"):
        with (web_data / f"{name}.json").open(encoding="utf-8") as handle:
            loaded[name] = json.load(handle, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
        for key in ("sourceIds", "units", "vintages"):
            assert key in loaded[name], f"{name}.json lacks {key}"
    provinces = loaded["provinces"]["features"]
    named = [feature for feature in provinces if feature["kind"] == "province"]
    assert len(provinces) == 35 and len(named) == 34
    assert sum(feature["gdp2024"] is not None for feature in named) == 31
    assert sum(feature["population2020"] is not None for feature in named) == 31
    ids = {feature["id"] for feature in named}
    tiles = loaded["hexes"]["items"]
    assert len({tile["id"] for tile in tiles}) == len(tiles)
    assert all(tile["provinceId"] in ids for tile in tiles)
    cities = loaded["cities"]["items"]
    assert len({city["id"] for city in cities}) == len(cities)
    return {"provinces": len(provinces), "cities": len(cities), "hexes": len(tiles), "status": "PASS"}

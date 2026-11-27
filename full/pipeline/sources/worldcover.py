"""ESA WorldCover 2021 v200 exact Jiangsu/Zhejiang tile inventory and frozen bytes."""

from __future__ import annotations

import hashlib
import json
import urllib.parse
import xml.etree.ElementTree as ET

from ..core.fetch import read_manifest
from ..core.geo import polygons
from ..core.paths import CACHE, RAW
from ..core.source import Source, SourceInfo
from ..core.worldcover import CogReader, geometry_intersects_rect, tile_grid
from ._cache import verify

BASE = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/"
INDEX = BASE + "?list-type=2&prefix=v200/2021/map/"
PREFIX = "v200/2021/map/"
MAX_CACHE_BYTES = 4 * 1024 ** 3
PROVINCES = {"320000": "江苏省", "330000": "浙江省"}
INDEX_FILE = "s3_v200_2021_map_index.xml"
INDEX_GLOB = "s3_v200_2021_map_index*.xml"
# Frozen after exact polygon/rectangle intersection, not bounding-box selection.
TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E120_Map.tif",
]


def province_geometries():
    document = json.loads((RAW / "china_provinces.geojson").read_text())
    features = {str(row["properties"]["adcode"]): row for row in document["features"]}
    for code, name in PROVINCES.items():
        if features[code]["properties"]["name"] != name:
            raise ValueError(f"province geometry/name mismatch: {code}")
    return [features[code]["geometry"] for code in PROVINCES]


NAMESPACE = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}


def index_files():
    return sorted(path.name for path in (CACHE / "worldcover_2021").glob(INDEX_GLOB))


def read_index(paths):
    if isinstance(paths, (str, bytes)) or hasattr(paths, "__fspath__"):
        paths = [paths]
    tiles = []
    truncated = []
    for path in paths:
        root = ET.parse(path).getroot()
        truncated.append(root.findtext("s:IsTruncated", namespaces=NAMESPACE))
        for row in root.findall("s:Contents", NAMESPACE):
            key = row.findtext("s:Key", namespaces=NAMESPACE)
            size = int(row.findtext("s:Size", namespaces=NAMESPACE))
            if not key.startswith(PREFIX) or not key.endswith("_Map.tif"):
                continue
            filename = key.removeprefix(PREFIX)
            lon0, lat0, lon1, lat1 = tile_grid(filename)
            tiles.append({"file": filename, "key": key, "url": BASE + key, "bytes": size, "lon0": lon0, "lat0": lat0, "lon1": lon1, "lat1": lat1})
    if not paths or truncated[-1] != "false":
        raise ValueError("ESA S3 index is truncated; refusing incomplete inventory")
    if any(value != "true" for value in truncated[:-1]):
        raise ValueError("ESA S3 index has an unexpected nonterminal page")
    if len(tiles) <= 1000 or len({row["file"] for row in tiles}) != len(tiles):
        raise ValueError(f"ESA S3 paginated inventory is not unique/complete: {len(tiles)}")
    return sorted(tiles, key=lambda row: row["file"])


def exact_selection(index):
    geometries = province_geometries()
    selected = []
    for tile in index:
        if any(geometry_intersects_rect(geometry, tile["lon0"], tile["lat0"], tile["lon1"], tile["lat1"]) for geometry in geometries):
            selected.append(tile)
    return selected


class WorldCoverJiangsuZhejiang(Source):
    info = SourceInfo(
        id="worldcover_2021", title="ESA WorldCover 2021 v200 · 江苏/浙江真实栅格", publisher="ESA WorldCover consortium",
        homepage="https://esa-worldcover.org/en/data-access", license="CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/",
        description="固定官方S3索引与江苏/浙江省级多边形精确相交瓦片。10 m nominal EPSG:4326分类栅格；按250 m中心网格抽样，只覆盖有真实源像素的网格，不推断全国、森林亚类或牧场。DataV为GCJ-02技术几何，与ESA WGS84直接对齐的偏移未消除；仅作研究演示，不作法定界线或精确面积。",
        used_for=["江苏/浙江网格土地覆盖", "树木覆盖透镜", "Land顾问分类构成", "有覆盖区域地形着色"],
    )

    def index_path(self):
        return CACHE / self.id / INDEX_FILE

    def index_paths(self):
        return [CACHE / self.id / name for name in index_files()]

    def fetch_index(self, force=False):
        if not self.index_path().exists():
            self.download(INDEX, INDEX_FILE, force=force, timeout=90, expect_binary=True)
        for page in range(1, 11):
            name = INDEX_FILE if page == 1 else f"s3_v200_2021_map_index_page_{page:02d}.xml"
            path = CACHE / self.id / name
            if not path.exists():
                raise ValueError(f"WorldCover S3 index page sequence is missing {name}")
            verify(self.id, path.name)
            root = ET.parse(path).getroot()
            if root.findtext("s:IsTruncated", namespaces=NAMESPACE) == "false":
                return self.index_paths()
            token = root.findtext("s:NextContinuationToken", namespaces=NAMESPACE)
            if not token:
                raise ValueError("truncated S3 index has no continuation token")
            url = BASE + "?" + urllib.parse.urlencode({"list-type": "2", "prefix": PREFIX, "continuation-token": token})
            next_name = f"s3_v200_2021_map_index_page_{page + 1:02d}.xml"
            self.download(url, next_name, force=force, timeout=90, expect_binary=True)
        raise ValueError("S3 index exceeded ten pages without completing")

    def plan(self):
        paths = self.index_paths()
        if not paths:
            raise FileNotFoundError("WorldCover S3 index is not cached")
        for path in paths:
            verify(self.id, path.name)
        selected = exact_selection(read_index(paths))
        names = [row["file"] for row in selected]
        if names != TILE_FILES:
            raise ValueError(f"exact polygon/tile selection differs from frozen inventory: {names}")
        index_bytes = sum(path.stat().st_size for path in paths)
        if not selected or sum(row["bytes"] for row in selected) + index_bytes > MAX_CACHE_BYTES:
            raise ValueError("Phase 5B cache plan exceeds the hard 4 GiB budget")
        return selected

    def fetch(self, force=False):
        self.fetch_index(force=force)
        for row in self.plan():
            path = CACHE / self.id / row["file"]
            if not path.exists():
                self.download(row["url"], row["file"], force=force, timeout=900, expect_binary=True)
            path, entry = verify(self.id, row["file"])
            if entry["bytes"] != row["bytes"]:
                raise ValueError(f"S3 index and manifest size differ: {row['file']}")
            reader = CogReader(path)
            reader.close()
        actual = sum(path.stat().st_size for path in (CACHE / self.id).iterdir() if path.is_file())
        if actual > MAX_CACHE_BYTES:
            raise ValueError(f"Phase 5B cache exceeds 4 GiB: {actual}")

    def process(self):
        self.fetch()
        selected = self.plan()
        files = index_files() + [row["file"] for row in selected]
        entries = read_manifest(self.id)
        hashes = {}
        for name in files:
            body = (CACHE / self.id / name).read_bytes()
            sha = hashlib.sha256(body).hexdigest()
            if sha != entries[name]["sha256"] or len(body) != entries[name]["bytes"]:
                raise ValueError(f"WorldCover cache mismatch: {name}")
            hashes[name] = sha
        return {
            "vintage": "ESA WorldCover 2021 v200 / algorithm V2.0.0；2021参考年；原始响应取得时间见manifest",
            "product": "ESA_WorldCover_10m_2021_v200", "reference_year": 2021,
            "province_adcodes": list(PROVINCES), "coverage_scope": "江苏省与浙江省技术几何范围内；不是全国覆盖",
            "crs": "EPSG:4326 / WGS 84", "source_resolution_m": 10,
            "sample_step_pixels": 25, "sample_spacing_m_nominal": 250,
            "sample_rule": "pixel centres at global 10 m raster row/col indices divisible by 25; province polygon contains centre",
            "no_data": 0, "area_semantics": "equal sample-count shares; approximate area proxy, not geodesic polygon area",
            "water_semantics": "class 80 permanent water remains a WorldCover share; ETOPO water/depth arrays are unchanged",
            "attribution": "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
            "license_url": "https://creativecommons.org/licenses/by/4.0/", "doi": "https://doi.org/10.5281/zenodo.7254221",
            "cache_budget_bytes": MAX_CACHE_BYTES, "selected_tiles": selected,
            "selected_bytes": sum(row["bytes"] for row in selected),
            "cache_bytes": sum((CACHE / self.id / name).stat().st_size for name in files) + (CACHE / self.id / "manifest.json").stat().st_size,
            "source_hashes": hashes, "_files": files,
        }

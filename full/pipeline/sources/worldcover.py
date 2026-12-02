"""ESA WorldCover 2021 v200 exact scoped-China tile inventory and frozen bytes."""

from __future__ import annotations

import hashlib
import json
import shutil
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from ..core.fetch import USER_AGENT, read_manifest
from ..core.geo import polygons
from ..core.paths import CACHE, RAW, worldcover_extension
from ..core.source import Source, SourceInfo
from ..core.tiered_cache import CacheTier, resolve_tiered_file
from ..core.worldcover import CogReader, geometry_intersects_rect, tile_grid
from ._cache import verify

BASE = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/"
INDEX = BASE + "?list-type=2&prefix=v200/2021/map/"
PREFIX = "v200/2021/map/"
MAX_CACHE_BYTES = 4 * 1024 ** 3  # immutable primary tier only
MAX_EXTENSION_CACHE_BYTES = 1 * 1024 ** 3
MAX_TOTAL_CACHE_BYTES = MAX_CACHE_BYTES + MAX_EXTENSION_CACHE_BYTES
PHASE5B_PROVINCES = {"320000": "江苏省", "330000": "浙江省"}
PHASE5F_NEW_PROVINCES = {"310000": "上海市", "340000": "安徽省"}
PHASE5F_PROVINCES = {"310000": "上海市", "320000": "江苏省", "330000": "浙江省", "340000": "安徽省"}
PHASE5G_NEW_PROVINCES = {"370000": "山东省"}
PHASE5G_PROVINCES = {**PHASE5F_PROVINCES, **PHASE5G_NEW_PROVINCES}
PHASE5H_NEW_PROVINCES = {"360000": "江西省"}
PHASE5H_PROVINCES = dict(sorted({**PHASE5G_PROVINCES, **PHASE5H_NEW_PROVINCES}.items()))
PHASE5I_NEW_PROVINCES = {"350000": "福建省"}
PHASE5I_PROVINCES = dict(sorted({**PHASE5H_PROVINCES, **PHASE5I_NEW_PROVINCES}.items()))
PHASE5J_NEW_PROVINCES = {"410000": "河南省"}
PHASE5J_PROVINCES = dict(sorted({**PHASE5I_PROVINCES, **PHASE5J_NEW_PROVINCES}.items()))
PHASE5K_NEW_PROVINCES = {"420000": "湖北省"}
PHASE5K_PROVINCES = dict(sorted({**PHASE5J_PROVINCES, **PHASE5K_NEW_PROVINCES}.items()))
PHASE5L_NEW_PROVINCES = {"430000": "湖南省"}
PHASE5L_PROVINCES = dict(sorted({**PHASE5K_PROVINCES, **PHASE5L_NEW_PROVINCES}.items()))
PHASE5M_NEW_PROVINCES = {"440000": "广东省"}
PHASE5M_PROVINCES = dict(sorted({**PHASE5L_PROVINCES, **PHASE5M_NEW_PROVINCES}.items()))
PHASE5N_NEW_PROVINCES = {"450000": "广西壮族自治区"}
PHASE5N_PROVINCES = dict(sorted({**PHASE5M_PROVINCES, **PHASE5N_NEW_PROVINCES}.items()))
PHASE5O_NEW_PROVINCES = {"460000": "海南省"}
PHASE5O_PROVINCES = dict(sorted({**PHASE5N_PROVINCES, **PHASE5O_NEW_PROVINCES}.items()))
PHASE5P_NEW_PROVINCES = {"500000": "重庆市"}
PHASE5P_PROVINCES = dict(sorted({**PHASE5O_PROVINCES, **PHASE5P_NEW_PROVINCES}.items()))
PHASE5Q_NEW_PROVINCES = {"510000": "四川省"}
PHASE5Q_PROVINCES = dict(sorted({**PHASE5P_PROVINCES, **PHASE5Q_NEW_PROVINCES}.items()))
PHASE5R_NEW_PROVINCES = {"520000": "贵州省"}
PHASE5R_PROVINCES = dict(sorted({**PHASE5Q_PROVINCES, **PHASE5R_NEW_PROVINCES}.items()))
PHASE5S_NEW_PROVINCES = {"530000": "云南省"}
PHASE5S_PROVINCES = dict(sorted({**PHASE5R_PROVINCES, **PHASE5S_NEW_PROVINCES}.items()))
PHASE5U_NEW_PROVINCES = {"110000": "北京市"}
PHASE5U_PROVINCES = dict(sorted({**PHASE5S_PROVINCES, **PHASE5U_NEW_PROVINCES}.items()))
PHASE5V_NEW_PROVINCES = {"120000": "天津市", "130000": "河北省"}
PHASE5V_TIANJIN_PROVINCES = {"120000": "天津市"}
PHASE5V_HEBEI_PROVINCES = {"130000": "河北省"}
PHASE5V_PROVINCES = dict(sorted({**PHASE5U_PROVINCES, **PHASE5V_NEW_PROVINCES}.items()))
PHASE5W_NEW_PROVINCES = {"140000": "山西省"}
PROVINCES = dict(sorted({**PHASE5V_PROVINCES, **PHASE5W_NEW_PROVINCES}.items()))
INDEX_FILE = "s3_v200_2021_map_index.xml"
INDEX_GLOB = "s3_v200_2021_map_index*.xml"
# Frozen after exact polygon/rectangle intersection, not bounding-box selection.
PHASE5B_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E120_Map.tif",
]
PHASE5F_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif",
]
PHASE5F_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif",
]
PHASE5F_TILE_FILES = sorted(PHASE5B_TILE_FILES + PHASE5F_NEW_TILE_FILES)
PHASE5G_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E120_Map.tif",
]
PHASE5G_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E120_Map.tif",
    *PHASE5G_NEW_TILE_FILES,
]
PHASE5G_TILE_FILES = sorted(PHASE5F_TILE_FILES + PHASE5G_NEW_TILE_FILES)
PHASE5H_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E111_Map.tif",
]
PHASE5H_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif",
]
PHASE5H_TILE_FILES = sorted(PHASE5G_TILE_FILES + PHASE5H_NEW_TILE_FILES)
PHASE5I_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E120_Map.tif",
]
PHASE5I_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E120_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E120_Map.tif",
]
PHASE5I_TILE_FILES = sorted(PHASE5H_TILE_FILES + PHASE5I_NEW_TILE_FILES)
PHASE5J_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N30E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E111_Map.tif",
]
PHASE5J_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N30E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif",
]
PHASE5J_TILE_FILES = sorted(PHASE5I_TILE_FILES + PHASE5J_NEW_TILE_FILES)
PHASE5K_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif",
]
PHASE5K_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E111_Map.tif",
]
PHASE5K_TILE_FILES = sorted(PHASE5J_TILE_FILES + PHASE5K_NEW_TILE_FILES)
PHASE5L_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E108_Map.tif",
]
PHASE5L_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E111_Map.tif",
]
PHASE5L_TILE_FILES = sorted(PHASE5K_TILE_FILES + PHASE5L_NEW_TILE_FILES)
PHASE5M_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif",
]
PHASE5M_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif",
]
PHASE5M_TILE_FILES = sorted(PHASE5L_TILE_FILES + PHASE5M_NEW_TILE_FILES)
PHASE5N_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif",
]
PHASE5N_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif",
]
PHASE5N_TILE_FILES = sorted(PHASE5M_TILE_FILES + PHASE5N_NEW_TILE_FILES)
PHASE5O_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif",
]
PHASE5O_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif",
]
PHASE5O_TILE_FILES = sorted(PHASE5N_TILE_FILES + PHASE5O_NEW_TILE_FILES)
PHASE5P_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E105_Map.tif",
]
PHASE5P_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif",
]
PHASE5P_TILE_FILES = sorted(PHASE5O_TILE_FILES + PHASE5P_NEW_TILE_FILES)
PHASE5Q_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E102_Map.tif",
]
PHASE5Q_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E102_Map.tif",
]
PHASE5Q_TILE_FILES = sorted(PHASE5P_TILE_FILES + PHASE5Q_NEW_TILE_FILES)
# Guizhou needs no additional cache object: all six exact intersections are reused.
PHASE5R_NEW_TILE_FILES = []
PHASE5R_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif",
]
PHASE5R_TILE_FILES = sorted(PHASE5Q_TILE_FILES + PHASE5R_NEW_TILE_FILES)
PHASE5S_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif",
]
PHASE5S_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E096_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E099_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif",
]
PHASE5S_TILE_FILES = sorted(PHASE5R_TILE_FILES + PHASE5S_NEW_TILE_FILES)
PHASE5U_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E117_Map.tif",
]
PHASE5U_BATCH_TILE_FILES = list(PHASE5U_NEW_TILE_FILES)
PHASE5U_TILE_FILES = sorted(PHASE5S_TILE_FILES + PHASE5U_NEW_TILE_FILES)
PHASE5V_TIANJIN_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E117_Map.tif",
]
PHASE5V_HEBEI_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N36E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E117_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N42E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N42E117_Map.tif",
]
PHASE5V_BATCH_TILE_FILES = list(PHASE5V_HEBEI_TILE_FILES)
PHASE5V_NEW_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N42E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N42E117_Map.tif",
]
PHASE5V_TILE_FILES = sorted(PHASE5U_TILE_FILES + PHASE5V_NEW_TILE_FILES)
PHASE5W_BATCH_TILE_FILES = [
    "ESA_WorldCover_10m_2021_v200_N33E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N33E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E108_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E111_Map.tif",
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif",
]
PHASE5W_NEW_TILE_FILES = ["ESA_WorldCover_10m_2021_v200_N36E108_Map.tif"]
TILE_FILES = sorted(PHASE5V_TILE_FILES + PHASE5W_NEW_TILE_FILES)
EXTENSION_TILE_FILES = frozenset(PHASE5S_NEW_TILE_FILES + PHASE5U_NEW_TILE_FILES + PHASE5V_NEW_TILE_FILES + PHASE5W_NEW_TILE_FILES)


def province_geometries(adcodes=None):
    document = json.loads((RAW / "china_provinces.geojson").read_text())
    features = {str(row["properties"]["adcode"]): row for row in document["features"]}
    selected = PROVINCES if adcodes is None else {code: PROVINCES[code] for code in adcodes}
    for code, name in selected.items():
        if features[code]["properties"]["name"] != name:
            raise ValueError(f"province geometry/name mismatch: {code}")
    return [features[code]["geometry"] for code in selected]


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


def exact_selection(index, adcodes=None):
    geometries = province_geometries(adcodes)
    selected = []
    for tile in index:
        if any(geometry_intersects_rect(geometry, tile["lon0"], tile["lat0"], tile["lon1"], tile["lat1"]) for geometry in geometries):
            selected.append(tile)
    return selected


def worldcover_extension_dir():
    path = worldcover_extension()
    if path.name != "worldcover_2021":
        raise ValueError("CHINACIV_WORLDCOVER_EXTENSION must name a worldcover_2021 directory")
    return path


def cache_tiers():
    """Primary wins; extension is a fallback. Both manifests are always checked."""
    return [CacheTier("primary", CACHE / "worldcover_2021"), CacheTier("extension", worldcover_extension_dir())]


def resolve_worldcover_file(filename):
    return resolve_tiered_file(filename, cache_tiers())


def tier_usage(path):
    files = sorted(item for item in path.iterdir() if item.is_file()) if path.is_dir() else []
    return {"files": len(files), "bytes": sum(item.stat().st_size for item in files)}


class WorldCoverEastChina(Source):
    info = SourceInfo(
        id="worldcover_2021", title="ESA WorldCover 2021 v200 · 北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南真实栅格", publisher="ESA WorldCover consortium",
        homepage="https://esa-worldcover.org/en/data-access", license="CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/",
        description="固定官方S3索引与北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南省级多边形精确相交瓦片。Phase 5B江苏/浙江7个原始tile、Phase 5F安徽/上海2个新增tile、Phase 5G山东3个新增tile、Phase 5H江西3个新增tile、Phase 5I福建4个新增tile、Phase 5J河南4个新增tile、Phase 5K湖北2个新增tile、Phase 5L湖南1个新增tile、Phase 5M广东4个新增tile、Phase 5N广西3个新增tile及其逐网格聚合完整保留；Phase 5O新增海南及9个真实tile，完整保留133个海南/三沙相关源polygon，3个未发布理论tile涉及14个polygon并明确保持无数据。Phase 5P新增重庆及N27E105/N30E105两个真实tile，复用N27E108/N30E108，完整保留5个polygon和590个顶点。Phase 5Q仅新增四川及10个真实tile，复用N24E102/N27E105/N30E105/N30E108；完整保留4个polygon、4个ring和1,187个顶点，14个理论相交tile均在官方清单发布，无缺失瓦片。Phase 5R仅新增贵州完整3个polygon、3个ring和664个顶点的真实抽样，6个理论相交tile全部复用既有缓存，新增下载为0且无缺失瓦片。Phase 5S新增云南完整1个polygon、1个ring和1,053个顶点，12个理论相交tile均发布；4个新增COG只进入仓库外扩展层，8个复用主层。Phase 5U新增北京完整1个polygon、1个ring和243个顶点，N39E114/N39E117两个精确相交COG只进入仓库外扩展层，主缓存58个既有文件及4 GiB硬预算不变。Phase 5V新增天津完整2个polygon、2个ring和254个顶点，以及河北完整4个polygon、4个ring和1,137个顶点；天津4个、河北8个理论相交tile均发布，N39E111/N42E114/N42E117三个新增COG只进入扩展层，其余真实复用两层缓存。Phase 5W新增山西完整1个polygon、1个ring和468个顶点，7个理论相交tile均发布；N36E108唯一新增COG只进入扩展层，其余六块真实复用既有缓存。10 m nominal EPSG:4326分类栅格；按250 m中心网格抽样，只覆盖有真实源像素的网格，不推断全国、森林亚类或牧场。DataV为GCJ-02技术几何，与ESA WGS84直接对齐的偏移未消除；仅作研究演示，不作法定界线或精确面积。",
        used_for=["北京/天津/河北/山西/上海/江苏/浙江/安徽/福建/广东/广西/海南/河南/湖北/湖南/江西/山东/重庆/四川/贵州/云南网格土地覆盖", "树木覆盖透镜", "Land顾问分类构成", "有覆盖区域地形着色"],
    )

    def resolve_cache_file(self, filename):
        return resolve_worldcover_file(filename)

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
        index = read_index(paths)
        selected = exact_selection(index)
        names = [row["file"] for row in selected]
        if names != TILE_FILES:
            raise ValueError(f"exact polygon/tile selection differs from frozen inventory: {names}")
        if [row["file"] for row in exact_selection(index, PHASE5B_PROVINCES)] != PHASE5B_TILE_FILES:
            raise ValueError("Phase 5B Jiangsu/Zhejiang exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5F_NEW_PROVINCES)] != PHASE5F_BATCH_TILE_FILES:
            raise ValueError("Phase 5F Anhui/Shanghai exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5F_PROVINCES)] != PHASE5F_TILE_FILES:
            raise ValueError("Phase 5F combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5G_NEW_PROVINCES)] != PHASE5G_BATCH_TILE_FILES:
            raise ValueError("Phase 5G Shandong exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5G_PROVINCES)] != PHASE5G_TILE_FILES:
            raise ValueError("Phase 5G combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5H_NEW_PROVINCES)] != PHASE5H_BATCH_TILE_FILES:
            raise ValueError("Phase 5H Jiangxi exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5H_PROVINCES)] != PHASE5H_TILE_FILES:
            raise ValueError("Phase 5H combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5I_NEW_PROVINCES)] != PHASE5I_BATCH_TILE_FILES:
            raise ValueError("Phase 5I Fujian exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5I_PROVINCES)] != PHASE5I_TILE_FILES:
            raise ValueError("Phase 5I combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5J_NEW_PROVINCES)] != PHASE5J_BATCH_TILE_FILES:
            raise ValueError("Phase 5J Henan exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5J_PROVINCES)] != PHASE5J_TILE_FILES:
            raise ValueError("Phase 5J combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5K_NEW_PROVINCES)] != PHASE5K_BATCH_TILE_FILES:
            raise ValueError("Phase 5K Hubei exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5K_PROVINCES)] != PHASE5K_TILE_FILES:
            raise ValueError("Phase 5K combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5L_NEW_PROVINCES)] != PHASE5L_BATCH_TILE_FILES:
            raise ValueError("Phase 5L Hunan exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5L_PROVINCES)] != PHASE5L_TILE_FILES:
            raise ValueError("Phase 5L combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5M_NEW_PROVINCES)] != PHASE5M_BATCH_TILE_FILES:
            raise ValueError("Phase 5M Guangdong exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5M_PROVINCES)] != PHASE5M_TILE_FILES:
            raise ValueError("Phase 5M combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5N_NEW_PROVINCES)] != PHASE5N_BATCH_TILE_FILES:
            raise ValueError("Phase 5N Guangxi exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5N_PROVINCES)] != PHASE5N_TILE_FILES:
            raise ValueError("Phase 5N combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5O_NEW_PROVINCES)] != PHASE5O_BATCH_TILE_FILES:
            raise ValueError("Phase 5O Hainan full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5O_PROVINCES)] != PHASE5O_TILE_FILES:
            raise ValueError("Phase 5O combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5P_NEW_PROVINCES)] != PHASE5P_BATCH_TILE_FILES:
            raise ValueError("Phase 5P Chongqing full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5P_PROVINCES)] != PHASE5P_TILE_FILES:
            raise ValueError("Phase 5P combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5Q_NEW_PROVINCES)] != PHASE5Q_BATCH_TILE_FILES:
            raise ValueError("Phase 5Q Sichuan full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5Q_PROVINCES)] != PHASE5Q_TILE_FILES:
            raise ValueError("Phase 5Q combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5R_NEW_PROVINCES)] != PHASE5R_BATCH_TILE_FILES:
            raise ValueError("Phase 5R Guizhou full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5R_PROVINCES)] != PHASE5R_TILE_FILES:
            raise ValueError("Phase 5R combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5S_NEW_PROVINCES)] != PHASE5S_BATCH_TILE_FILES:
            raise ValueError("Phase 5S Yunnan full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5S_PROVINCES)] != PHASE5S_TILE_FILES:
            raise ValueError("Phase 5S combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5U_NEW_PROVINCES)] != PHASE5U_BATCH_TILE_FILES:
            raise ValueError("Phase 5U Beijing full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5U_PROVINCES)] != PHASE5U_TILE_FILES:
            raise ValueError("Phase 5U combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5V_TIANJIN_PROVINCES)] != PHASE5V_TIANJIN_TILE_FILES:
            raise ValueError("Phase 5V Tianjin full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5V_HEBEI_PROVINCES)] != PHASE5V_HEBEI_TILE_FILES:
            raise ValueError("Phase 5V Hebei full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5V_NEW_PROVINCES)] != PHASE5V_BATCH_TILE_FILES:
            raise ValueError("Phase 5V Tianjin/Hebei full-geometry exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5V_PROVINCES)] != PHASE5V_TILE_FILES:
            raise ValueError("Phase 5V combined exact tile selection changed")
        if [row["file"] for row in exact_selection(index, PHASE5W_NEW_PROVINCES)] != PHASE5W_BATCH_TILE_FILES:
            raise ValueError("Phase 5W Shanxi full-geometry exact tile selection changed")
        index_bytes = sum(path.stat().st_size for path in paths)
        primary_selected = sum(row["bytes"] for row in selected if row["file"] not in EXTENSION_TILE_FILES)
        primary_manifest = (CACHE / self.id / "manifest.json").stat().st_size
        primary_projected = primary_selected + index_bytes + primary_manifest
        extension_new = sum(row["bytes"] for row in selected if row["file"] in EXTENSION_TILE_FILES)
        if not selected or primary_projected > MAX_CACHE_BYTES:
            raise ValueError("Phase 5W primary cache plan exceeds the unchanged hard 4 GiB budget")
        if extension_new + 1048576 > MAX_EXTENSION_CACHE_BYTES:
            raise ValueError("Phase 5W extension cache plan exceeds its conservative 1 GiB budget")
        if primary_projected + extension_new + 1048576 > MAX_TOTAL_CACHE_BYTES:
            raise ValueError("Phase 5W combined cache plan exceeds the fixed 5 GiB total budget")
        return [{**row, "cache_tier": "extension" if row["file"] in EXTENSION_TILE_FILES else "primary"} for row in selected]

    def fetch(self, force=False):
        self.fetch_index(force=force)
        selected = self.plan()
        extension = worldcover_extension_dir()
        missing_new = []
        for row in selected:
            name = row["file"]
            primary = CACHE / self.id / name
            if row["cache_tier"] == "primary":
                if not primary.is_file():
                    raise FileNotFoundError(f"immutable primary WorldCover tile missing: {name}")
            else:
                if primary.exists():
                    raise ValueError(f"Phase 5S/5U/5V/5W extension tile must not enter the primary cache: {name}")
                if force or not (extension / name).is_file():
                    missing_new.append(row)
        required = sum(row["bytes"] for row in missing_new)
        if missing_new and not self.offline:
            if shutil.disk_usage(CACHE).free < required + 1073741824:
                raise ValueError("insufficient free disk for WorldCover extension plus a 1 GiB reserve")
            # Revalidate the frozen URL and exact official byte count immediately
            # before each body download; HEAD never reads TIFF content.
            for row in missing_new:
                request = urllib.request.Request(row["url"], method="HEAD", headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(request, timeout=90) as response:
                    length = int(response.headers["Content-Length"]) if response.headers.get("Content-Length", "").isdigit() else None
                    if response.status != 200 or response.geturl() != row["url"] or length != row["bytes"]:
                        raise ValueError(f"official HEAD/final-URL/size mismatch: {row['file']}")
            for row in missing_new:
                from ..core import fetch as fetch_core
                fetch_core.download(self.id, row["url"], row["file"], force=force, timeout=900, expect_binary=True, cache_root=extension.parent)
        for row in selected:
            resolved = resolve_worldcover_file(row["file"])
            if resolved.tier != row["cache_tier"] or resolved.bytes != row["bytes"]:
                raise ValueError(f"WorldCover tier/index mismatch: {row['file']} ({resolved.tier}, {resolved.bytes})")
            if resolved.entry.get("url") != row["url"] or resolved.entry.get("final_url") != row["url"]:
                raise ValueError(f"WorldCover official URL provenance mismatch: {row['file']}")
            reader = CogReader(resolved.path)
            reader.close()
        primary = tier_usage(CACHE / self.id)
        external = tier_usage(extension)
        if primary["bytes"] > MAX_CACHE_BYTES:
            raise ValueError(f"WorldCover primary cache exceeds unchanged 4 GiB: {primary['bytes']}")
        if external["bytes"] > MAX_EXTENSION_CACHE_BYTES:
            raise ValueError(f"WorldCover extension cache exceeds 1 GiB: {external['bytes']}")
        if primary["bytes"] + external["bytes"] > MAX_TOTAL_CACHE_BYTES:
            raise ValueError("WorldCover combined cache exceeds fixed 5 GiB")

    def process(self):
        self.fetch()
        selected = self.plan()
        files = index_files() + [row["file"] for row in selected]
        hashes = {}
        resolved_tiles = {}
        for name in files:
            resolved = resolve_worldcover_file(name)
            hashes[name] = resolved.sha256
            if name in {row["file"] for row in selected}:
                resolved_tiles[name] = resolved
        selected = [{**row, "cache_tier": resolved_tiles[row["file"]].tier, "sha256": hashes[row["file"]]} for row in selected]
        primary_usage = tier_usage(CACHE / self.id)
        extension_usage = tier_usage(worldcover_extension_dir())
        primary_selected_bytes = sum(row["bytes"] for row in selected if row["cache_tier"] == "primary")
        extension_selected_bytes = sum(row["bytes"] for row in selected if row["cache_tier"] == "extension")
        return {
            "vintage": "ESA WorldCover 2021 v200 / algorithm V2.0.0；2021参考年；原始响应取得时间见manifest",
            "product": "ESA_WorldCover_10m_2021_v200", "reference_year": 2021,
            "province_adcodes": list(PROVINCES), "coverage_scope": "北京市、天津市、河北省、山西省、上海市、江苏省、浙江省、安徽省、福建省、广东省、广西壮族自治区、海南省、河南省、湖北省、湖南省、江西省、山东省、重庆市、四川省、贵州省与云南省技术几何范围内；不是全国覆盖",
            "phase_5f_batch": {
                "id": "phase5f_anhui_shanghai", "base_status": "partial_phase_5b",
                "base_province_adcodes": list(PHASE5B_PROVINCES), "added_province_adcodes": list(PHASE5F_NEW_PROVINCES),
                "base_tile_files": PHASE5B_TILE_FILES, "added_tile_files": PHASE5F_NEW_TILE_FILES,
                "tile_files": PHASE5F_BATCH_TILE_FILES,
                "base_covered_cells": 192, "base_valid_samples": 4588441, "base_tile_bytes": 609523802,
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5F_NEW_TILE_FILES),
                "combined_tile_files": PHASE5F_TILE_FILES, "combined_covered_cells": 282,
                "combined_valid_samples": 7841353, "combined_matched_samples": 7841353, "combined_no_data_samples": 0,
                "combined_tile_bytes": 857258550, "combined_cache_bytes": 857954717,
                "combined_cell_sha256": "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468",
                "batch_cell_sha256": "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71",
            },
            "phase_5g_batch": {
                "id": "phase5g_shandong", "base_status": "partial_phase_5f",
                "base_province_adcodes": list(PHASE5F_PROVINCES), "added_province_adcodes": list(PHASE5G_NEW_PROVINCES),
                "base_tile_files": PHASE5F_TILE_FILES, "added_tile_files": PHASE5G_NEW_TILE_FILES,
                "tile_files": PHASE5G_BATCH_TILE_FILES,
                "base_covered_cells": 282, "base_valid_samples": 7841353,
                "base_matched_samples": 7841353, "base_no_data_samples": 0,
                "base_tile_bytes": 857258550, "base_cache_bytes": 857954717,
                "base_cell_sha256": "e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5G_NEW_TILE_FILES),
            },
            "phase_5h_batch": {
                "id": "phase5h_jiangxi", "base_status": "partial_phase_5g",
                "base_province_adcodes": list(PHASE5G_PROVINCES), "added_province_adcodes": list(PHASE5H_NEW_PROVINCES),
                "base_tile_files": PHASE5G_TILE_FILES, "added_tile_files": PHASE5H_NEW_TILE_FILES,
                "tile_files": PHASE5H_BATCH_TILE_FILES,
                "base_covered_cells": 401, "base_valid_samples": 11492924,
                "base_matched_samples": 11492924, "base_no_data_samples": 0,
                "base_tile_bytes": 1097688262, "base_cache_bytes": 1098385954,
                "base_cell_sha256": "d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5H_NEW_TILE_FILES),
            },
            "phase_5i_batch": {
                "id": "phase5i_fujian", "base_status": "partial_phase_5h",
                "base_province_adcodes": list(PHASE5H_PROVINCES), "added_province_adcodes": list(PHASE5I_NEW_PROVINCES),
                "base_tile_files": PHASE5H_TILE_FILES, "added_tile_files": PHASE5I_NEW_TILE_FILES,
                "tile_files": PHASE5I_BATCH_TILE_FILES,
                "base_covered_cells": 524, "base_valid_samples": 15009154,
                "base_matched_samples": 15009154, "base_no_data_samples": 0,
                "base_tile_bytes": 1450661380, "base_cache_bytes": 1451360599,
                "base_cell_sha256": "83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5I_NEW_TILE_FILES),
            },
            "phase_5j_batch": {
                "id": "phase5j_henan", "base_status": "partial_phase_5i",
                "base_province_adcodes": list(PHASE5I_PROVINCES), "added_province_adcodes": list(PHASE5J_NEW_PROVINCES),
                "base_tile_files": PHASE5I_TILE_FILES, "added_tile_files": PHASE5J_NEW_TILE_FILES,
                "tile_files": PHASE5J_BATCH_TILE_FILES,
                "base_covered_cells": 602, "base_valid_samples": 17599447,
                "base_matched_samples": 17599447, "base_no_data_samples": 0,
                "base_tile_bytes": 1598376654, "base_cache_bytes": 1599077904,
                "base_cell_sha256": "96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5J_NEW_TILE_FILES),
            },
            "phase_5k_batch": {
                "id": "phase5k_hubei", "base_status": "partial_phase_5j",
                "base_province_adcodes": list(PHASE5J_PROVINCES), "added_province_adcodes": list(PHASE5K_NEW_PROVINCES),
                "base_tile_files": PHASE5J_TILE_FILES, "added_tile_files": PHASE5K_NEW_TILE_FILES,
                "tile_files": PHASE5K_BATCH_TILE_FILES,
                "base_covered_cells": 707, "base_valid_samples": 21318309,
                "base_matched_samples": 21318309, "base_no_data_samples": 0,
                "base_tile_bytes": 2081278082, "base_cache_bytes": 2081981368,
                "base_cell_sha256": "670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5K_NEW_TILE_FILES),
            },
            "phase_5l_batch": {
                "id": "phase5l_hunan", "base_status": "partial_phase_5k",
                "base_province_adcodes": list(PHASE5K_PROVINCES), "added_province_adcodes": list(PHASE5L_NEW_PROVINCES),
                "base_tile_files": PHASE5K_TILE_FILES, "added_tile_files": PHASE5L_NEW_TILE_FILES,
                "tile_files": PHASE5L_BATCH_TILE_FILES,
                "base_covered_cells": 829, "base_valid_samples": 25365405,
                "base_matched_samples": 25365405, "base_no_data_samples": 0,
                "base_tile_bytes": 2265189716, "base_cache_bytes": 2265894019,
                "base_cell_sha256": "f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5L_NEW_TILE_FILES),
            },
            "phase_5m_batch": {
                "id": "phase5m_guangdong", "base_status": "partial_phase_5l",
                "base_province_adcodes": list(PHASE5L_PROVINCES), "added_province_adcodes": list(PHASE5M_NEW_PROVINCES),
                "base_tile_files": PHASE5L_TILE_FILES, "added_tile_files": PHASE5M_NEW_TILE_FILES,
                "tile_files": PHASE5M_BATCH_TILE_FILES,
                "base_covered_cells": 966, "base_valid_samples": 29831364,
                "base_matched_samples": 29831364, "base_no_data_samples": 0,
                "base_tile_bytes": 2363570558, "base_cache_bytes": 2364275369,
                "base_cell_sha256": "d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5M_NEW_TILE_FILES),
            },
            "phase_5n_batch": {
                "id": "phase5n_guangxi", "base_status": "partial_phase_5m",
                "base_province_adcodes": list(PHASE5M_PROVINCES), "added_province_adcodes": list(PHASE5N_NEW_PROVINCES),
                "base_tile_files": PHASE5M_TILE_FILES, "added_tile_files": PHASE5N_NEW_TILE_FILES,
                "tile_files": PHASE5N_BATCH_TILE_FILES,
                "base_covered_cells": 1094, "base_valid_samples": 33519308,
                "base_matched_samples": 33522178, "base_no_data_samples": 2870,
                "base_tile_bytes": 2607509136, "base_cache_bytes": 2608215979,
                "base_cell_sha256": "52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5N_NEW_TILE_FILES),
            },
            "phase_5o_batch": {
                "id": "phase5o_hainan", "base_status": "partial_phase_5n",
                "base_province_adcodes": list(PHASE5N_PROVINCES), "added_province_adcodes": list(PHASE5O_NEW_PROVINCES),
                "base_tile_files": PHASE5N_TILE_FILES, "added_tile_files": PHASE5O_NEW_TILE_FILES,
                "tile_files": PHASE5O_BATCH_TILE_FILES,
                "base_covered_cells": 1251, "base_valid_samples": 38367980,
                "base_matched_samples": 38370850, "base_no_data_samples": 2870,
                "base_tile_bytes": 2989896090, "base_cache_bytes": 2990604460,
                "base_cell_sha256": "ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5O_NEW_TILE_FILES),
                "source_polygon_count": 133, "source_ring_count": 133, "source_vertex_count": 848,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 13,
                "unpublished_no_data_tiles": ["N06E108", "N12E114", "N15E114"],
                "unpublished_no_data_polygon_indices": [22, 44, 54, 63, 69, 70, 74, 78, 80, 92, 95, 103, 118, 127],
            },
            "phase_5p_batch": {
                "id": "phase5p_chongqing", "base_status": "partial_phase_5o",
                "base_province_adcodes": list(PHASE5O_PROVINCES), "added_province_adcodes": list(PHASE5P_NEW_PROVINCES),
                "base_tile_files": PHASE5O_TILE_FILES, "added_tile_files": PHASE5P_NEW_TILE_FILES,
                "tile_files": PHASE5P_BATCH_TILE_FILES,
                "base_covered_cells": 1294, "base_valid_samples": 39107935,
                "base_matched_samples": 39117349, "base_no_data_samples": 9414,
                "base_tile_bytes": 3023774467, "base_cache_bytes": 3024487400,
                "base_cell_sha256": "ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5P_NEW_TILE_FILES),
                "source_polygon_count": 5, "source_ring_count": 5, "source_vertex_count": 590,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 4,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5q_batch": {
                "id": "phase5q_sichuan", "base_status": "partial_phase_5p",
                "base_province_adcodes": list(PHASE5P_PROVINCES), "added_province_adcodes": list(PHASE5Q_NEW_PROVINCES),
                "base_tile_files": PHASE5P_TILE_FILES, "added_tile_files": PHASE5Q_NEW_TILE_FILES,
                "tile_files": PHASE5Q_BATCH_TILE_FILES,
                "base_covered_cells": 1353, "base_valid_samples": 40884449,
                "base_matched_samples": 40893863, "base_no_data_samples": 9414,
                "base_tile_bytes": 3280722679, "base_cache_bytes": 3281436630,
                "base_cell_sha256": "106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5Q_NEW_TILE_FILES),
                "source_polygon_count": 4, "source_ring_count": 4, "source_vertex_count": 1187,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 14,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5r_batch": {
                "id": "phase5r_guizhou", "base_status": "partial_phase_5q",
                "base_province_adcodes": list(PHASE5Q_PROVINCES), "added_province_adcodes": list(PHASE5R_NEW_PROVINCES),
                "base_tile_files": PHASE5Q_TILE_FILES, "added_tile_files": PHASE5R_NEW_TILE_FILES,
                "tile_files": PHASE5R_BATCH_TILE_FILES,
                "base_covered_cells": 1700, "base_valid_samples": 51432537,
                "base_matched_samples": 51441951, "base_no_data_samples": 9414,
                "base_tile_bytes": 4184751903, "base_cache_bytes": 4185470937,
                "base_cell_sha256": "f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098",
                "added_tile_bytes": 0,
                "source_polygon_count": 3, "source_ring_count": 3, "source_vertex_count": 664,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 6,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5s_batch": {
                "id": "phase5s_yunnan", "base_status": "partial_phase_5r",
                "base_province_adcodes": list(PHASE5R_PROVINCES), "added_province_adcodes": list(PHASE5S_NEW_PROVINCES),
                "base_tile_files": PHASE5R_TILE_FILES, "added_tile_files": PHASE5S_NEW_TILE_FILES,
                "tile_files": PHASE5S_BATCH_TILE_FILES,
                "base_covered_cells": 1786, "base_valid_samples": 55118392,
                "base_matched_samples": 55127806, "base_no_data_samples": 9414,
                "base_tile_bytes": 4184751903, "base_cache_bytes": 4185470937,
                "base_cell_sha256": "21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5S_NEW_TILE_FILES),
                "added_cache_tier": "extension",
                "source_polygon_count": 1, "source_ring_count": 1, "source_vertex_count": 1053,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 12,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5u_batch": {
                "id": "phase5u_beijing", "base_status": "partial_phase_5s",
                "base_province_adcodes": list(PHASE5S_PROVINCES), "added_province_adcodes": list(PHASE5U_NEW_PROVINCES),
                "base_tile_files": PHASE5S_TILE_FILES, "added_tile_files": PHASE5U_NEW_TILE_FILES,
                "tile_files": PHASE5U_BATCH_TILE_FILES,
                "base_covered_cells": 2025, "base_valid_samples": 63017393,
                "base_matched_samples": 63026807, "base_no_data_samples": 9414,
                "base_tile_bytes": 4518836689, "base_cache_bytes": 4519557758,
                "base_cell_sha256": "0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5U_NEW_TILE_FILES),
                "added_cache_tier": "extension",
                "source_polygon_count": 1, "source_ring_count": 1, "source_vertex_count": 243,
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 2,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5v_batch": {
                "id": "phase5v_tianjin_hebei", "base_status": "partial_phase_5u",
                "base_province_adcodes": list(PHASE5U_PROVINCES), "added_province_adcodes": list(PHASE5V_NEW_PROVINCES),
                "base_tile_files": PHASE5U_TILE_FILES, "added_tile_files": PHASE5V_NEW_TILE_FILES,
                "tile_files": PHASE5V_BATCH_TILE_FILES,
                "scope_tile_files": {"120000": PHASE5V_TIANJIN_TILE_FILES, "130000": PHASE5V_HEBEI_TILE_FILES},
                "base_covered_cells": 2045, "base_valid_samples": 63417526,
                "base_matched_samples": 63426940, "base_no_data_samples": 9414,
                "base_tile_bytes": 4740635480, "base_cache_bytes": 4741357567,
                "base_cell_sha256": "386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5V_NEW_TILE_FILES),
                "added_cache_tier": "extension",
                "source_polygon_count": 6, "source_ring_count": 6, "source_vertex_count": 1391,
                "source_geometries": {
                    "120000": {"polygon_count": 2, "ring_count": 2, "vertex_count": 254, "theoretical_intersecting_tile_count": 4, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []},
                    "130000": {"polygon_count": 4, "ring_count": 4, "vertex_count": 1137, "theoretical_intersecting_tile_count": 8, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []},
                },
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 8,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "phase_5w_batch": {
                "id": "phase5w_shanxi", "base_status": "partial_phase_5v",
                "base_province_adcodes": list(PHASE5V_PROVINCES), "added_province_adcodes": list(PHASE5W_NEW_PROVINCES),
                "base_tile_files": PHASE5V_TILE_FILES, "added_tile_files": PHASE5W_NEW_TILE_FILES,
                "tile_files": PHASE5W_BATCH_TILE_FILES,
                "scope_tile_files": {"140000": PHASE5W_BATCH_TILE_FILES},
                "base_covered_cells": 2188, "base_valid_samples": 68262884,
                "base_matched_samples": 68272298, "base_no_data_samples": 9414,
                "base_tile_bytes": 4931446224, "base_cache_bytes": 4932169835,
                "base_cell_sha256": "f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb",
                "added_tile_bytes": sum(row["bytes"] for row in selected if row["file"] in PHASE5W_NEW_TILE_FILES),
                "added_cache_tier": "extension",
                "source_polygon_count": 1, "source_ring_count": 1, "source_vertex_count": 468,
                "source_geometries": {
                    "140000": {"polygon_count": 1, "ring_count": 1, "vertex_count": 468, "theoretical_intersecting_tile_count": 7, "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": []},
                },
                "full_geometry_retained": True, "cropped_for_download_reduction": False,
                "theoretical_intersecting_tile_count": 7,
                "unpublished_no_data_tiles": [], "unpublished_no_data_polygon_indices": [],
            },
            "crs": "EPSG:4326 / WGS 84", "source_resolution_m": 10,
            "sample_step_pixels": 25, "sample_spacing_m_nominal": 250,
            "sample_rule": "pixel centres at global 10 m raster row/col indices divisible by 25; province polygon contains centre",
            "no_data": 0, "area_semantics": "equal sample-count shares; approximate area proxy, not geodesic polygon area",
            "water_semantics": "class 80 permanent water remains a WorldCover share; ETOPO water/depth arrays are unchanged",
            "attribution": "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
            "license_url": "https://creativecommons.org/licenses/by/4.0/", "doi": "https://doi.org/10.5281/zenodo.7254221",
            "cache_budget_bytes": MAX_TOTAL_CACHE_BYTES,
            "primary_cache_budget_bytes": MAX_CACHE_BYTES, "extension_cache_budget_bytes": MAX_EXTENSION_CACHE_BYTES,
            "selected_tiles": selected, "selected_bytes": sum(row["bytes"] for row in selected),
            "primary_selected_bytes": primary_selected_bytes, "extension_selected_bytes": extension_selected_bytes,
            "primary_cache_bytes": primary_usage["bytes"], "extension_cache_bytes": extension_usage["bytes"],
            "cache_bytes": primary_usage["bytes"] + extension_usage["bytes"],
            "cache_tiers": [
                {"tier": "primary", "location": "repository:data/cache/worldcover_2021", "priority": 1, **primary_usage, "budget_bytes": MAX_CACHE_BYTES},
                {"tier": "extension", "location": "external:CHINACIV_WORLDCOVER_EXTENSION", "default": "repository-sibling:chinaciv-external-cache/worldcover_2021", "priority": 2, **extension_usage, "budget_bytes": MAX_EXTENSION_CACHE_BYTES},
            ],
            "rebuild": {
                "online": "python3 -m pipeline process worldcover_2021 (CHINACIV_WORLDCOVER_EXTENSION optionally overrides the external worldcover_2021 directory)",
                "offline": "CHINACIV_WORLDCOVER_EXTENSION optionally selects the external worldcover_2021 directory; python3 -m pipeline all --offline resolves and verifies both tiers locally without serializing host paths",
            },
            "source_hashes": hashes, "_files": files,
        }

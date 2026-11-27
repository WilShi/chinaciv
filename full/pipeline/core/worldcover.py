"""Minimal deterministic reader and exact geometry selection for ESA WorldCover COGs.

The frozen v200 source uses classic little-endian tiled TIFF, uint8, DEFLATE,
1024px blocks, EPSG:4326 and no-data 0. This reader intentionally accepts only
that reviewed layout instead of pretending to be a general TIFF implementation.
"""

from __future__ import annotations

import math
import re
import struct
import zlib
from pathlib import Path

from .geo import Shape, polygons

CLASS_CROSSWALK = {
    10: {"key": "tree_cover", "name": "树木覆盖", "name_en": "Tree cover", "color": "#3f753b", "cover": 3, "pct": "forest"},
    20: {"key": "shrubland", "name": "灌木地", "name_en": "Shrubland", "color": "#a18f55", "cover": 4, "pct": "shrub"},
    30: {"key": "grassland", "name": "草地（不含牧场细分）", "name_en": "Grassland (not pasture-specific)", "color": "#a5b866", "cover": 5, "pct": "grass"},
    40: {"key": "cropland", "name": "耕地", "name_en": "Cropland", "color": "#d2b866", "cover": 7, "pct": "crop"},
    50: {"key": "built_up", "name": "建成区", "name_en": "Built-up", "color": "#b66b60", "cover": 9, "pct": "developed"},
    60: {"key": "bare_sparse", "name": "裸地/稀疏植被", "name_en": "Bare/sparse vegetation", "color": "#c5b89c", "cover": 10, "pct": "barren"},
    70: {"key": "snow_ice", "name": "冰雪", "name_en": "Snow and ice", "color": "#e8eef2", "cover": 11, "pct": "snow_ice"},
    80: {"key": "permanent_water", "name": "永久水体", "name_en": "Permanent water bodies", "color": "#568ba6", "cover": 12, "pct": "water"},
    90: {"key": "herbaceous_wetland", "name": "草本湿地", "name_en": "Herbaceous wetland", "color": "#64a28c", "cover": 8, "pct": "wetland"},
    95: {"key": "mangroves", "name": "红树林", "name_en": "Mangroves", "color": "#3d8a73", "cover": 13, "pct": "mangroves"},
    100: {"key": "moss_lichen", "name": "苔藓/地衣", "name_en": "Moss and lichen", "color": "#94a986", "cover": 14, "pct": "moss_lichen"},
}
CLASS_IDS = tuple(CLASS_CROSSWALK)
EXPECTED_LEGEND = "10  Tree cover\n20  Shrubland\n30  Grassland\n40  Cropland\n50  Built-up\n60  Bare/sparse vegetation\n70  Snow and ice\n80  Permanent water bodies\n90  Herbaceous wetland\n95  Mangroves\n100 Moss and lichen\n"
TYPE_SIZE = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8}


def orientation(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def segments_intersect(a, b, c, d):
    ab1, ab2, cd1, cd2 = orientation(a, b, c), orientation(a, b, d), orientation(c, d, a), orientation(c, d, b)
    if ((ab1 > 0 and ab2 < 0) or (ab1 < 0 and ab2 > 0)) and ((cd1 > 0 and cd2 < 0) or (cd1 < 0 and cd2 > 0)):
        return True
    def on(p, q, r):
        return abs(orientation(p, q, r)) <= 1e-12 and min(p[0], q[0]) - 1e-12 <= r[0] <= max(p[0], q[0]) + 1e-12 and min(p[1], q[1]) - 1e-12 <= r[1] <= max(p[1], q[1]) + 1e-12
    return (abs(ab1) <= 1e-12 and on(a, b, c)) or (abs(ab2) <= 1e-12 and on(a, b, d)) or (abs(cd1) <= 1e-12 and on(c, d, a)) or (abs(cd2) <= 1e-12 and on(c, d, b))


def geometry_intersects_rect(geometry, lon0, lat0, lon1, lat1):
    """Exact polygon/rectangle intersection, not bbox-only; honours polygon holes."""
    rect = [(lon0, lat0), (lon1, lat0), (lon1, lat1), (lon0, lat1)]
    rect_edges = list(zip(rect, rect[1:] + rect[:1]))
    for polygon in polygons(geometry):
        shape = Shape(polygon)
        x0, y0, x1, y1 = shape.bbox
        if x1 < lon0 or x0 > lon1 or y1 < lat0 or y0 > lat1:
            continue
        if shape.contains((lon0 + lon1) / 2, (lat0 + lat1) / 2) or any(shape.contains(*point) for point in rect):
            return True
        for ring in polygon:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                if lon0 <= a[0] <= lon1 and lat0 <= a[1] <= lat1:
                    return True
                if any(segments_intersect(a, b, c, d) for c, d in rect_edges):
                    return True
    return False


def tile_grid(filename):
    match = re.fullmatch(r"ESA_WorldCover_10m_2021_v200_([NS])(\d{2})([EW])(\d{3})_Map\.tif", filename)
    if not match:
        raise ValueError(f"unexpected WorldCover filename: {filename}")
    ns, lat, ew, lon = match.groups()
    lat0 = int(lat) * (-1 if ns == "S" else 1)
    lon0 = int(lon) * (-1 if ew == "W" else 1)
    return lon0, lat0, lon0 + 3, lat0 + 3


class CogReader:
    def __init__(self, path):
        self.path = Path(path)
        self.handle = self.path.open("rb")
        if self.handle.read(8) != b"II*\x00\xc0\x00\x00\x00":
            raise ValueError(f"{self.path.name}: expected reviewed classic little-endian TIFF with IFD at 192")
        self.tags = self._read_ifd()
        self.width = self.scalar(256); self.height = self.scalar(257)
        self.block_width = self.scalar(322); self.block_height = self.scalar(323)
        self.offsets = self.values(324); self.lengths = self.values(325)
        self.origin_x, self.origin_y = self.values(33922)[3:5]
        self.pixel_width, self.pixel_height = self.values(33550)[:2]
        if (self.width, self.height, self.block_width, self.block_height) != (36000, 36000, 1024, 1024):
            raise ValueError(f"{self.path.name}: unexpected raster/block dimensions")
        if self.scalar(258) != 8 or self.scalar(259) != 8 or self.scalar(277) != 1 or self.scalar(284) != 1 or self.scalar(317) != 1:
            raise ValueError(f"{self.path.name}: only uint8 single-band DEFLATE without predictor is supported")
        if abs(self.pixel_width - 1 / 12000) > 1e-12 or abs(self.pixel_height - 1 / 12000) > 1e-12:
            raise ValueError(f"{self.path.name}: unexpected WorldCover 10 m pixel size")
        if self.scalar(42113, text=True) != "0":
            raise ValueError(f"{self.path.name}: no-data must be 0")
        metadata = self.scalar(42112, text=True)
        legend = re.search(r'<Item name="legend">(.*?)</Item>', metadata, re.S)
        if not legend or legend.group(1) != EXPECTED_LEGEND:
            raise ValueError(f"{self.path.name}: embedded published class legend mismatch")
        for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
            if text not in metadata:
                raise ValueError(f"{self.path.name}: missing embedded product/licence attribution: {text}")
        keys = self.values(34735)
        if 4326 not in keys or "WGS 84" not in self.scalar(34737, text=True):
            raise ValueError(f"{self.path.name}: expected WGS84 / EPSG:4326")
        self.lon0, self.lat0, self.lon1, self.lat1 = tile_grid(self.path.name)
        if (self.origin_x, self.origin_y) != (float(self.lon0), float(self.lat1)):
            raise ValueError(f"{self.path.name}: raster georeference differs from filename")
        self.blocks_x = math.ceil(self.width / self.block_width)
        self.blocks_y = math.ceil(self.height / self.block_height)
        self._sample_block_key = None
        self._sample_block = None
        if len(self.offsets) != self.blocks_x * self.blocks_y or len(self.offsets) != len(self.lengths):
            raise ValueError(f"{self.path.name}: invalid block directory")

    def _read_ifd(self):
        self.handle.seek(192)
        count = struct.unpack("<H", self.handle.read(2))[0]
        out = {}
        for _ in range(count):
            entry = self.handle.read(12)
            tag, typ, n = struct.unpack("<HHI", entry[:8])
            size = TYPE_SIZE[typ] * n
            offset = struct.unpack("<I", entry[8:12])[0]
            if size <= 4:
                raw = entry[8:8 + size]
            else:
                here = self.handle.tell(); self.handle.seek(offset); raw = self.handle.read(size); self.handle.seek(here)
            if len(raw) != size:
                raise ValueError(f"short TIFF tag {tag}")
            out[tag] = (typ, n, raw)
        return out

    def values(self, tag):
        typ, n, raw = self.tags[tag]
        if typ == 2:
            return raw.rstrip(b"\0").decode("utf-8")
        fmt = {1: "B", 3: "H", 4: "I", 6: "b", 7: "B", 8: "h", 9: "i", 11: "f", 12: "d", 16: "Q"}.get(typ)
        if fmt is None:
            raise ValueError(f"unsupported TIFF field type {typ}")
        return list(struct.unpack("<" + fmt * n, raw))

    def scalar(self, tag, text=False):
        values = self.values(tag)
        return values if text else values[0]

    def block(self, bx, by):
        index = by * self.blocks_x + bx
        self.handle.seek(self.offsets[index])
        raw = zlib.decompress(self.handle.read(self.lengths[index]))
        if len(raw) != self.block_width * self.block_height:
            raise ValueError(f"{self.path.name}: invalid decoded block {bx},{by}")
        return raw

    def sample(self, row, col):
        """Return one exact source pixel; tests use this independent point path."""
        if not (0 <= row < self.height and 0 <= col < self.width):
            return 0
        bx, by = col // self.block_width, row // self.block_height
        key = (bx, by)
        if key != self._sample_block_key:
            self._sample_block = self.block(bx, by)
            self._sample_block_key = key
        return self._sample_block[(row % self.block_height) * self.block_width + col % self.block_width]


def close(self):
    self.handle.close()
CogReader.close = close

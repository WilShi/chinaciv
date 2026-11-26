"""Projection, polygon and browser-mirrored hex geometry."""

import math
import unittest

from pipeline.core.geo import Albers, MapProjection, Shape, ShapeIndex
from pipeline.core.hexgrid import HexGrid


class GeoTest(unittest.TestCase):
    def test_albers_china_roundtrip(self):
        a = Albers()
        for lon, lat in ((105, 35), (73.5, 39), (135, 48), (121.5, 31.2), (110, 20)):
            x, y = a(lon, lat)
            lon2, lat2 = a.inverse(x, y)
            self.assertAlmostEqual(lon, lon2, places=8)
            self.assertAlmostEqual(lat, lat2, places=8)

    def test_map_projection_roundtrip(self):
        p = MapProjection(-2000, 3000, 200)
        x, y = p(116.4, 39.9)
        lon, lat = p.inverse(x, y)
        self.assertAlmostEqual(lon, 116.4)
        self.assertAlmostEqual(lat, 39.9)

    def test_point_in_shape_with_hole_and_index(self):
        square = Shape([[(0, 0), (10, 0), (10, 10), (0, 10), (0, 0)]])
        donut = Shape([[(0, 0), (10, 0), (10, 10), (0, 10), (0, 0)], [(2, 2), (2, 8), (8, 8), (8, 2), (2, 2)]])
        self.assertTrue(square.contains(5, 5))
        self.assertFalse(donut.contains(5, 5))
        self.assertTrue(donut.contains(1, 1))
        index = ShapeIndex([square, donut], cell_km=2)
        self.assertEqual(index.locate(5, 5), 0)
        self.assertEqual(index.locate(20, 20), -1)

    def test_hex_radius_is_nominal_center_to_vertex(self):
        grid = HexGrid(25, 122, 120)
        self.assertAlmostEqual(grid.to_dict()["radius"], 25)
        self.assertAlmostEqual(math.dist(grid.center(5, 5), grid.center(*grid.col_row(grid.neighbours(grid.index(5, 5))[0]))), math.sqrt(3) * 25)
        self.assertAlmostEqual(1.5 * math.sqrt(3) * 25**2, 1623.7976320958226, places=8)


if __name__ == "__main__":
    unittest.main()

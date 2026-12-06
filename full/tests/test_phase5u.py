"""Phase 5U Beijing exact source pixels, additive batches and immutable old tiles."""

import hashlib
import json
import subprocess
import unittest
from functools import cache
from pathlib import Path

from pipeline.build.cities import validate_required_cities
from pipeline.build.landcover import PCT_KEYS, empty_counts, finish_counts
from pipeline.core.worldcover import CLASS_IDS, CogReader
from pipeline.sources.worldcover import (
    BASE, MAX_CACHE_BYTES, MAX_EXTENSION_CACHE_BYTES, MAX_TOTAL_CACHE_BYTES,
    PHASE5S_NEW_TILE_FILES, PHASE5S_PROVINCES, PHASE5S_TILE_FILES, PHASE5U_BATCH_TILE_FILES,
    PHASE5U_NEW_PROVINCES, PHASE5U_NEW_TILE_FILES, TILE_FILES,
    WorldCoverEastChina, exact_selection, read_index, resolve_worldcover_file,
    worldcover_extension_dir,
)
from test_phase5b import independent_cell_recompute
from _support import requires_inputs, requires_interim, requires_source_cache, requires_worldcover

ROOT = Path(__file__).resolve().parents[1]
PRIMARY = ROOT / "data" / "cache" / "worldcover_2021"
NEW_BYTES = {
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif": 108133854,
    "ESA_WorldCover_10m_2021_v200_N39E117_Map.tif": 113664937,
}
NEW_HASHES = {
    "ESA_WorldCover_10m_2021_v200_N39E114_Map.tif": "1abcb25bdbc0030eb2656dfba9881a333e0535f88a6d5ecee719c9ac476ea9ea",
    "ESA_WorldCover_10m_2021_v200_N39E117_Map.tif": "a42457b72757c64ea3aae8f36f41b3f6b541bcad6caa0ed0b624a31a64719267",
}
OLD_TILE_SHA256 = {
    "ESA_WorldCover_10m_2021_v200_N03E111_Map.tif": "d979845236dcb0574527a1db1fda03be17ec8ea1a94f18b7d4fced5538d23ab2",
    "ESA_WorldCover_10m_2021_v200_N06E111_Map.tif": "8aab42ec5b70e67558081bb702b9f3977d0899e9d9fad18909f2988c01f05430",
    "ESA_WorldCover_10m_2021_v200_N06E114_Map.tif": "73c892801376ec5fc7e3452505ad665990fbc1e2a1c57c7bf2e41a7fe1224127",
    "ESA_WorldCover_10m_2021_v200_N09E111_Map.tif": "2b76f693ca9d8560b1cf33cc2f7d92ffe9d7ac918e10d19bfe500c6ae3bc08cc",
    "ESA_WorldCover_10m_2021_v200_N09E114_Map.tif": "e7b9435c87413ecbcc53e368adda7a2ba17ff40698f461487b6c8e09266f4fae",
    "ESA_WorldCover_10m_2021_v200_N09E117_Map.tif": "010093a608ee7ca21a9f6f4b16bef00fba5eff8fc7fb219640b690ac7bab34cc",
    "ESA_WorldCover_10m_2021_v200_N15E111_Map.tif": "2f111a0d4df25c4cafa27e0e3858a364ad35a79cbb9cf0294588405bd464bfa6",
    "ESA_WorldCover_10m_2021_v200_N15E117_Map.tif": "41cdb810571ebe3f8aacb02b350dcad112c70e806e75eb4fe218572bde530962",
    "ESA_WorldCover_10m_2021_v200_N18E108_Map.tif": "6fceb7876a47898297c9ddc7be7957bfc16382fe85489344addacac5b1b723fb",
    "ESA_WorldCover_10m_2021_v200_N18E111_Map.tif": "7530f38c58ce90ac6efde05c9b15dc3fe1fef2115f4333d24ab32599c550f77f",
    "ESA_WorldCover_10m_2021_v200_N18E114_Map.tif": "0b55b9ce8b92fcf34b0b304c27529461a8fb8b664f92c575376113964b607f08",
    "ESA_WorldCover_10m_2021_v200_N21E096_Map.tif": "69d5fd5c2bd634cfa9acd1a5d983e719a4c223abc619f600d039ae0e34bec5e5",
    "ESA_WorldCover_10m_2021_v200_N21E099_Map.tif": "95305f00d04af0fc3f4a5caa278a843b836505bdd3f6a192859c218856f8bef4",
    "ESA_WorldCover_10m_2021_v200_N21E102_Map.tif": "93d716d61771eb16fb459e44caebaebd4e0af487b050d8484dc6ec60a0e9a43d",
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif": "321baa319d64788b726b3bb808da9d987ff5e0c927dbf9bba0a5d4be15b36f92",
    "ESA_WorldCover_10m_2021_v200_N21E108_Map.tif": "bed57ab256b7943852154d10c7b2153fc96f5b8e6a203b6956e81a81e3a2bcfb",
    "ESA_WorldCover_10m_2021_v200_N21E111_Map.tif": "adeea611f361fc82058e964a0f936b8ccb51136defcfb43c4ef36037165e7fd4",
    "ESA_WorldCover_10m_2021_v200_N21E114_Map.tif": "7a67580730d8f8195635f584e7e182e61f4c1b279d71db81e3adb9667812aa3b",
    "ESA_WorldCover_10m_2021_v200_N21E117_Map.tif": "072533cfdf31cfddf3f4d033fe4b48df36448a5b36dd20f80abd80e2841244fb",
    "ESA_WorldCover_10m_2021_v200_N24E096_Map.tif": "b2cbb0b92d308852cd34208208933b53f2982463d9faf72eec8895e4eb3a0876",
    "ESA_WorldCover_10m_2021_v200_N24E099_Map.tif": "b296fb2218fe1533eb6d693ea249c1d664cef0b7815c49061e83fe5c799452d1",
    "ESA_WorldCover_10m_2021_v200_N24E102_Map.tif": "09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9",
    "ESA_WorldCover_10m_2021_v200_N24E105_Map.tif": "b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48",
    "ESA_WorldCover_10m_2021_v200_N24E108_Map.tif": "c8bc926e71d619269f0528a360dba3bcabac2b353e9e750ffa91e6e75841bd19",
    "ESA_WorldCover_10m_2021_v200_N24E111_Map.tif": "b2b2a2fd28e25a2a4d14e249dfb30b11b9bfb7e15d3776a1ac21d5f367df8140",
    "ESA_WorldCover_10m_2021_v200_N24E114_Map.tif": "eb90b2776db601bbb063c21db16cc41c65a7c495532b043efaeabe2853203a92",
    "ESA_WorldCover_10m_2021_v200_N24E117_Map.tif": "99cbc3abd8b76a1bcb81e1e614323506807076dad6799b0727644cbf6a4024c1",
    "ESA_WorldCover_10m_2021_v200_N24E120_Map.tif": "730c11c72158595d6fcc9b0fe4a61ff2fb786e17f08a3412542ce7e4de17a3c9",
    "ESA_WorldCover_10m_2021_v200_N27E096_Map.tif": "fad67c5665b16eb8eb9a580ed56c226c87b215d97f829f44f4511279981a8ff4",
    "ESA_WorldCover_10m_2021_v200_N27E099_Map.tif": "9912c024c9995ec522dee8e742a8d0bec445dad4d96fe36590bf0ebb74470894",
    "ESA_WorldCover_10m_2021_v200_N27E102_Map.tif": "c4ace3d034a41739ed872fc20a35fef791086bea5c0169a8226ea12732745c20",
    "ESA_WorldCover_10m_2021_v200_N27E105_Map.tif": "d2d2cb358b348eb540abda1b133de6b31192b6f845fc301c7e18821431a7091e",
    "ESA_WorldCover_10m_2021_v200_N27E108_Map.tif": "117231962600d1ee37e22317218fdace56f2c40c98c2ac87de22d95cea4d07fa",
    "ESA_WorldCover_10m_2021_v200_N27E111_Map.tif": "d3880dbd10c409046e966f04664801b69b0de33a1366c65a6ccc5ef026a73bd5",
    "ESA_WorldCover_10m_2021_v200_N27E114_Map.tif": "69d46093251324a1b6e90b4f31411de94a9023cfde407f69776dd0daef0a95ee",
    "ESA_WorldCover_10m_2021_v200_N27E117_Map.tif": "53f6bd53f1be768d7ed26654d9e8b0a1afd4d57283b6d83e4caf7508226f3dbf",
    "ESA_WorldCover_10m_2021_v200_N27E120_Map.tif": "300d43375645fd177f042eb23bc6156affa78be3e63e49d55bd29c19b87c7f66",
    "ESA_WorldCover_10m_2021_v200_N30E096_Map.tif": "6cd23633cbcdf8f7da8c96b7cc2d4912e69a694158f9e41cf0d1d1c9b70a837c",
    "ESA_WorldCover_10m_2021_v200_N30E099_Map.tif": "8ac5f32b69a39cdd5304ef33cdd962b4c0b39573f132060c99e0cc204c695605",
    "ESA_WorldCover_10m_2021_v200_N30E102_Map.tif": "03b137637b20922f19409e8a1b2a3db65efd83a0f9b782c887f13ed9fc878ff4",
    "ESA_WorldCover_10m_2021_v200_N30E105_Map.tif": "9c0aa8a2af23745510c2d9cedaf6028e8e591262bc988fd8094d2bcdfeb16290",
    "ESA_WorldCover_10m_2021_v200_N30E108_Map.tif": "673f25109b986a7bf0ce2ec51e0de7ead9141d94c7dccf4a3bbee8cb6bb82ee2",
    "ESA_WorldCover_10m_2021_v200_N30E111_Map.tif": "00454dd4b7cc0705ff9d876b9d37b9001c2bf5a17834692c462450b358abe60e",
    "ESA_WorldCover_10m_2021_v200_N30E114_Map.tif": "75377b6fec2dde3ad3bcea6e1c3c67af2f6ca50443bee23f1ac8e268c699d6c3",
    "ESA_WorldCover_10m_2021_v200_N30E117_Map.tif": "2ecba0b373296bd1f2641503065648e80d2adc33cdea1b8d2e8247e77fa97426",
    "ESA_WorldCover_10m_2021_v200_N30E120_Map.tif": "f3859c80b7bd8d61a82f0adafee02378d418a2f1bafe32d8229b84301329c814",
    "ESA_WorldCover_10m_2021_v200_N33E096_Map.tif": "08f4ec13a54926fd9bd0d0a0d5c9e1438f1fc127547d07b5646bb1cbaf982da3",
    "ESA_WorldCover_10m_2021_v200_N33E099_Map.tif": "6a80a977123eaa7c7ffc1d3edc264aa1a83dd9ca1582a3edeba6d33459dbef63",
    "ESA_WorldCover_10m_2021_v200_N33E102_Map.tif": "4d227cf042c5dc94438f24d287a04d7d714bd0a1f8bb0f790f4e4f40bdf2da38",
    "ESA_WorldCover_10m_2021_v200_N33E108_Map.tif": "74d61496fdc6d156c68769ac8f1a18a5c40080da88bfc9a22eba761c2bd8d24a",
    "ESA_WorldCover_10m_2021_v200_N33E111_Map.tif": "d70b317b612aaabc4eda86f1a4ef468f93fc7be8b6e9c738ab682f9856ff330c",
    "ESA_WorldCover_10m_2021_v200_N33E114_Map.tif": "5d3f1c50942c8f673e1f0ccfa47fe98c8fb1e0f9f061b3ab8ade948000b07f5f",
    "ESA_WorldCover_10m_2021_v200_N33E117_Map.tif": "942dd0970d56840dfab540a70c459b392e39da5ecfa81df728fbcec6f52e0007",
    "ESA_WorldCover_10m_2021_v200_N33E120_Map.tif": "adf847a8099592b504c72fb6f599893330df657818b353c5d53d6cb92137943e",
    "ESA_WorldCover_10m_2021_v200_N36E111_Map.tif": "305f0e3694289c1425cedf6ed19dbe7510358cb75fe40d0b9c9d106883e8443a",
    "ESA_WorldCover_10m_2021_v200_N36E114_Map.tif": "504166402d3e171b3ee91b8a938246ab69e2755191ffa2867a28eb5e78953850",
    "ESA_WorldCover_10m_2021_v200_N36E117_Map.tif": "d399d6fa767195388143a0bd48f2fd69d830e39d081a6f2524f06d413334c466",
    "ESA_WorldCover_10m_2021_v200_N36E120_Map.tif": "e20e9438176922e5fc9d9342f4adf8908f0d4c3a02b27376836a552675db31e7",
}
HISTORICAL_CELL_SHA256 = [
    "557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468",
    "d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71",
    "8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8",
    "65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c",
    "ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915",
    "1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71",
    "9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c",
    "238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953",
    "ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6",
    "6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f",
    "4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c",
    "25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf",
    "83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e",
    "cb3208d20e3ecd72669171f04aeaa91927ab36e2e23bf6f9dd09ad4c143b880c",
    "05c44240d21f94358c051ed209b3a8915c35addc1d178c316050234b25f08655",
]
EXPECTED_COVERAGE = {'class_samples': {'10': 37110381,
                   '100': 305716,
                   '20': 28778,
                   '30': 11512102,
                   '40': 16369152,
                   '50': 3642545,
                   '60': 884202,
                   '70': 19753,
                   '80': 1939398,
                   '90': 135225,
                   '95': 3183},
 'covered_cells': 2284,
 'covered_land_cells': 2128,
 'covered_water_cells': 156,
 'matched_samples': 71959849,
 'no_data_only_cells': 10,
 'no_data_samples': 9414,
 'province_cells': {'110000': 11,
                    '120000': 8,
                    '130000': 115,
                    '140000': 96,
                    '310000': 4,
                    '320000': 62,
                    '330000': 66,
                    '340000': 84,
                    '350000': 75,
                    '360000': 101,
                    '370000': 100,
                    '410000': 101,
                    '420000': 118,
                    '430000': 132,
                    '440000': 111,
                    '450000': 148,
                    '460000': 23,
                    '500000': 49,
                    '510000': 306,
                    '520000': 106,
                    '530000': 235},
 'uncovered_cells': 12356,
 'valid_samples': 71950435}
EXPECTED_BATCH = {
    "class_samples": {"10": 200549, "100": 0, "20": 17, "30": 60933, "40": 66938, "50": 63366, "60": 1821, "70": 0, "80": 6308, "90": 201, "95": 0},
    "covered_cells": 20, "matched_samples": 400133, "no_data_only_cells": 0,
    "no_data_samples": 0, "valid_samples": 400133,
}
CURRENT_TILE_SAMPLES = {'ESA_WorldCover_10m_2021_v200_N39E114_Map.tif': 1956625, 'ESA_WorldCover_10m_2021_v200_N39E117_Map.tif': 1401118}
CITY_ANCHORS = [['ne-1159151595', '110000', 5943, 39336, 0.21057047]]
BATCH_CELL_SHA256 = "5ce62bbfd354f40bf057d44968ab3fbd5f63bc7a85fc941336ec18ce313bc647"
TOTAL_CELL_SHA256 = 'c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe'
RECOMPUTE_CELLS = [5943, 5821, 5820, 5698, 5699, 5700]


@cache
def interim(name):
    return json.loads((ROOT / "data" / "interim" / f"{name}.json").read_text())["data"]


def web(name):
    return json.loads((ROOT / "web" / "data" / f"{name}.json").read_text())


def canonical_digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def combine(batches):
    combined = {}
    for key in set().union(*(set(batch["cells"]) for batch in batches)):
        counts = empty_counts()
        for batch in batches:
            row = batch["cells"].get(key)
            if row:
                for code, value in row["class_counts"].items():
                    counts[code] += value
        combined[key] = finish_counts(counts)
    return combined


class Phase5USourceTest(unittest.TestCase):
    @requires_source_cache("worldcover_2021")
    @requires_worldcover(*PHASE5U_NEW_TILE_FILES)
    @requires_interim("worldcover_2021")
    def test_exact_beijing_inventory_extension_bytes_hashes_and_budgets(self):
        source = WorldCoverEastChina()
        index = read_index(source.index_paths())
        self.assertEqual(len(index), 2651)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5S_PROVINCES)], PHASE5S_TILE_FILES)
        self.assertEqual([row["file"] for row in exact_selection(index, PHASE5U_NEW_PROVINCES)], PHASE5U_BATCH_TILE_FILES)
        plan = source.plan()
        self.assertEqual([row["file"] for row in plan], TILE_FILES)
        self.assertEqual((len(plan), len(PHASE5S_TILE_FILES), len(PHASE5U_NEW_TILE_FILES)), (64, 58, 2))
        self.assertEqual(sum(row["bytes"] for row in plan), 5056633165)
        self.assertEqual(sum(row["bytes"] for row in plan if row["cache_tier"] == "primary"), 4184751903)
        self.assertEqual(sum(row["bytes"] for row in plan if row["cache_tier"] == "extension"), 871881262)
        extension = worldcover_extension_dir()
        self.assertEqual(extension.name, "worldcover_2021")
        self.assertFalse(extension.is_relative_to(ROOT))
        self.assertEqual(len([p for p in PRIMARY.iterdir() if p.is_file()]), 58)
        self.assertEqual(sum(p.stat().st_size for p in PRIMARY.iterdir() if p.is_file()), 4185470937)
        self.assertEqual(len([p for p in extension.iterdir() if p.is_file()]), 11)
        self.assertEqual(sum(p.stat().st_size for p in extension.iterdir() if p.is_file()), 871886348)
        extension_manifest = json.loads((extension / "manifest.json").read_text())
        self.assertEqual(set(extension_manifest), {row["file"] for row in plan if row["cache_tier"] == "extension"})
        for name in PHASE5U_NEW_TILE_FILES:
            self.assertFalse((PRIMARY / name).exists())
            resolved = resolve_worldcover_file(name)
            self.assertEqual((resolved.tier, resolved.bytes, resolved.sha256), ("extension", NEW_BYTES[name], NEW_HASHES[name]))
            self.assertEqual(resolved.entry["url"], resolved.entry["final_url"])
            self.assertEqual(resolved.entry["url"], BASE + "v200/2021/map/" + name)
            self.assertIsNotNone(resolved.entry["retrieved"])
            self.assertEqual(extension_manifest[name]["sha256"], NEW_HASHES[name])
        frozen = interim("worldcover_2021")
        batch = frozen["phase_5u_batch"]
        self.assertEqual((frozen["selected_bytes"], frozen["cache_bytes"]), (5056633165, 5057357285))
        self.assertLessEqual(frozen["primary_cache_bytes"], MAX_CACHE_BYTES)
        self.assertLessEqual(frozen["extension_cache_bytes"], MAX_EXTENSION_CACHE_BYTES)
        self.assertLessEqual(frozen["cache_bytes"], MAX_TOTAL_CACHE_BYTES)
        self.assertEqual(batch["added_tile_files"], PHASE5U_NEW_TILE_FILES)
        self.assertEqual(batch["added_tile_bytes"], 221798791)
        self.assertEqual(batch["added_cache_tier"], "extension")
        self.assertEqual(batch["base_cell_sha256"], "0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069")
        self.assertEqual((batch["source_polygon_count"], batch["source_ring_count"], batch["source_vertex_count"]), (1, 1, 243))
        self.assertTrue(batch["full_geometry_retained"])
        self.assertFalse(batch["cropped_for_download_reduction"])
        self.assertEqual(batch["theoretical_intersecting_tile_count"], 2)
        self.assertEqual(batch["unpublished_no_data_tiles"], [])
        raw = json.loads((ROOT.parent / "data" / "raw" / "china_provinces.geojson").read_text())
        feature = next(row for row in raw["features"] if str(row["properties"]["adcode"]) == "110000")
        polygons = feature["geometry"]["coordinates"]
        self.assertEqual((feature["properties"]["name"], feature["geometry"]["type"]), ("北京市", "MultiPolygon"))
        self.assertEqual((len(polygons), sum(map(len, polygons)), sum(len(r) for p in polygons for r in p)), (1, 1, 243))

    @requires_worldcover(*PHASE5U_NEW_TILE_FILES)
    def test_two_cogs_embedded_licence_and_fixed_direct_source_pixels(self):
        expected_samples = {
            PHASE5U_NEW_TILE_FILES[0]: [30, 10, 30, 30, 40],
            PHASE5U_NEW_TILE_FILES[1]: [10, 10, 30, 10, 0],
        }
        for name in PHASE5U_NEW_TILE_FILES:
            reader = CogReader(resolve_worldcover_file(name).path)
            try:
                self.assertEqual((reader.width, reader.height, reader.block_width, reader.block_height), (36000, 36000, 1024, 1024))
                self.assertEqual((reader.scalar(258), reader.scalar(259), reader.scalar(277)), (8, 8, 1))
                self.assertEqual(reader.scalar(42113, text=True), "0")
                self.assertAlmostEqual(reader.pixel_width, 1 / 12000)
                metadata = reader.scalar(42112, text=True)
                for text in ("EPSG:4326", "V2.0.0", "CC-BY 4.0", "ESA WorldCover project 2021", "Contains modified Copernicus Sentinel data (2021)"):
                    self.assertIn(text, metadata)
                self.assertEqual([reader.sample(row, col) for row, col in [(0, 0), (12000, 9600), (15000, 18000), (20000, 16000), (35975, 35975)]], expected_samples[name])
            finally:
                reader.close()

    @requires_worldcover(*OLD_TILE_SHA256)
    def test_all_58_old_tile_hashes_and_primary_inventory_are_immutable(self):
        self.assertEqual(len(OLD_TILE_SHA256), 58)
        for name, expected in OLD_TILE_SHA256.items():
            resolved = resolve_worldcover_file(name)
            self.assertEqual(resolved.sha256, expected, name)
        primary_names = {p.name for p in PRIMARY.iterdir() if p.is_file()}
        expected_primary = {name for name in OLD_TILE_SHA256 if (PRIMARY / name).is_file()}
        self.assertEqual(len(expected_primary), 54)
        self.assertEqual(primary_names, expected_primary | {"manifest.json", "s3_v200_2021_map_index.xml", "s3_v200_2021_map_index_page_02.xml", "s3_v200_2021_map_index_page_03.xml"})
        self.assertEqual(hashlib.sha256((PRIMARY / "manifest.json").read_bytes()).hexdigest(), "09cae81c7d55813d88e57d2264496cb5667b3ea934f7740f38172400ad4f4f93")


class Phase5UOutputTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = web("land_cover")
        cls.world = web("world")
        cls.cities = web("cities")
        historical_ids = ["phase5b_jiangsu_zhejiang", "phase5f_anhui_shanghai", "phase5g_shandong", "phase5h_jiangxi", "phase5i_fujian", "phase5j_henan", "phase5k_hubei", "phase5l_hunan", "phase5m_guangdong", "phase5n_guangxi", "phase5o_hainan", "phase5p_chongqing", "phase5q_sichuan", "phase5r_guizhou", "phase5s_yunnan"]
        cls.previous = [cls.doc["batches"][key] for key in historical_ids]
        cls.beijing = cls.doc["batches"]["phase5u_beijing"]

    def test_actual_beijing_coverage_batch_tiles_and_budgets(self):
        self.assertIsNotNone(EXPECTED_COVERAGE)
        self.assertIsNotNone(EXPECTED_BATCH)
        coverage = self.doc["coverage"]
        for key, expected in EXPECTED_COVERAGE.items():
            self.assertEqual(coverage[key], expected, key)
        self.assertEqual((coverage["grid_cells"], coverage["tile_count"]), (14640, 64))
        self.assertEqual((coverage["tile_bytes"], coverage["primary_cache_bytes"], coverage["extension_cache_bytes"], coverage["cache_bytes"]), (5056633165, 4185470937, 871886348, 5057357285))
        self.assertEqual(coverage["covered_cells_delta_from_phase_5s"], coverage["covered_cells"] - 2025)
        self.assertEqual(coverage["valid_samples_delta_from_phase_5s"], coverage["valid_samples"] - 63017393)
        self.assertEqual(coverage["uncovered_cells"], 14640 - coverage["covered_cells"])
        self.assertEqual({row["file"] for row in coverage["tiles"]}, set(TILE_FILES))
        self.assertEqual(sum(row["samples"] for row in coverage["tiles"]), coverage["matched_samples"])
        self.assertIsNotNone(CURRENT_TILE_SAMPLES)
        tile_samples = {row["file"]: row["samples"] for row in coverage["tiles"]}
        for name, samples in CURRENT_TILE_SAMPLES.items():
            self.assertEqual(tile_samples[name], samples)
        for key, expected in EXPECTED_BATCH.items():
            self.assertEqual(self.beijing[key], expected, key)
        self.assertEqual(self.beijing["province_adcodes"], ["110000"])
        self.assertEqual(self.beijing["tile_files"], PHASE5U_BATCH_TILE_FILES)
        self.assertEqual(self.beijing["new_cache_tile_files"], PHASE5U_NEW_TILE_FILES)
        combined5s = combine(self.previous)
        overlap = set(combined5s) & set(self.beijing["cells"])
        self.assertEqual(overlap, set())
        owner_counts = {code: sum(self.world["owner"][int(cell)] >= 0 and self.world["states"][self.world["owner"][int(cell)]]["fips"] == code for cell in self.beijing["cells"]) for code in ("110000", "130000")}
        self.assertEqual(owner_counts, {"110000": 11, "130000": 9})
        self.assertEqual(coverage["covered_cells_delta_from_phase_5s"], self.beijing["covered_cells"] - len(overlap) + coverage["covered_cells_delta_from_phase_5u"])

    def test_all_15_historical_batches_and_non_beijing_cells_are_exact(self):
        self.assertEqual(self.doc["version"], 18)
        self.assertEqual(self.doc["status"], "partial_phase_5w")
        self.assertEqual(self.doc["province_adcodes"], ["110000", "120000", "130000", "140000", "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000", "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000", "530000"])
        self.assertEqual(len(self.previous), 15)
        for batch, digest in zip(self.previous, HISTORICAL_CELL_SHA256):
            self.assertEqual(canonical_digest(batch["cells"]), digest, batch["province_adcodes"])
        combined5s = combine(self.previous)
        self.assertEqual((len(combined5s), canonical_digest(combined5s)), (2025, "0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069"))
        self.assertIsNotNone(BATCH_CELL_SHA256)
        self.assertIsNotNone(TOTAL_CELL_SHA256)
        self.assertEqual(canonical_digest(self.beijing["cells"]), BATCH_CELL_SHA256)
        self.assertEqual(canonical_digest(self.doc["cells"]), TOTAL_CELL_SHA256)
        beijing_cells = set(self.beijing["cells"])
        phase5v_cells = set(self.doc["batches"]["phase5v_tianjin"]["cells"]) | set(self.doc["batches"]["phase5v_hebei"]["cells"]) | set(self.doc["batches"]["phase5w_shanxi"]["cells"])
        for key, old in combined5s.items():
            if key not in beijing_cells and key not in phase5v_cells:
                self.assertEqual(self.doc["cells"][key], old, key)
        batches = list(self.doc["batches"].values())
        for i in range(14640):
            key = str(i)
            counts = empty_counts()
            for batch in batches:
                row = batch["cells"].get(key)
                if row:
                    for code, value in row["class_counts"].items():
                        counts[code] += value
            row = self.doc["cells"].get(key)
            self.assertEqual(row["class_counts"] if row else empty_counts(), counts, key)
            matched = sum(batch["matched_samples_by_cell"].get(key, 0) for batch in batches)
            no_data = sum(batch["no_data_samples_by_cell"].get(key, 0) for batch in batches)
            self.assertEqual(self.doc["matched_samples"][i], matched or None)
            self.assertEqual(self.doc["no_data_samples"][i], no_data if matched else None)
            expected = finish_counts(counts)
            if expected is None:
                self.assertIsNone(self.world["cover"][i])
                self.assertTrue(all(self.world["pct"][pct][i] is None for pct in PCT_KEYS))
            else:
                self.assertEqual(row, expected)
                self.assertEqual(self.world["cover"][i], expected["cover"])
                for pct in PCT_KEYS:
                    self.assertEqual(self.world["pct"][pct][i], expected["pct"][pct])

    @requires_interim("worldcover_2021", "datav_provinces")
    @requires_worldcover(*PHASE5U_BATCH_TILE_FILES)
    def test_six_beijing_cells_independent_pixel_crosstab_and_cell_ownership(self):
        source = {**interim("worldcover_2021"), "province_adcodes": ["110000"]}
        provinces = interim("datav_provinces")
        cross_table = {str(code): 0 for code in CLASS_IDS}
        for cell in RECOMPUTE_CELLS:
            with self.subTest(cell=cell):
                owner = self.world["owner"][cell]
                self.assertEqual(self.world["states"][owner]["fips"], "110000")
                expected = self.beijing["cells"][str(cell)]
                actual = independent_cell_recompute(cell, self.world, source, provinces)
                self.assertEqual(actual["class_counts"], expected["class_counts"])
                self.assertEqual(actual["matched_samples"], self.beijing["matched_samples_by_cell"][str(cell)])
                self.assertEqual(actual["no_data_samples"], self.beijing["no_data_samples_by_cell"].get(str(cell), 0))
                self.assertEqual(actual["matched_samples"], expected["valid_samples"] + actual["no_data_samples"])
                self.assertEqual(actual["distinct_source_pixels"], actual["matched_samples"])
                self.assertGreater(actual["distinct_source_pixels"], 1000)
                self.assertEqual(finish_counts(actual["class_counts"]), expected)
                for code, count in actual["class_counts"].items():
                    cross_table[code] += count
        expected_cross_table = {code: sum(self.beijing["cells"][str(cell)]["class_counts"][code] for cell in RECOMPUTE_CELLS) for code in cross_table}
        self.assertEqual(cross_table, expected_cross_table)
        self.assertEqual(sum(cross_table.values()), sum(self.beijing["cells"][str(cell)]["valid_samples"] for cell in RECOMPUTE_CELLS))
        self.assertGreater(sum(value > 0 for value in cross_table.values()), 3)

    def test_beijing_city_admin_catalog_and_protected_null_contracts(self):
        self.assertIsNotNone(CITY_ANCHORS)
        for city_id, adcode, cell, valid_samples, tree_share in CITY_ANCHORS:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city["province_id"], city["cell"]), ("110000", cell))
            self.assertEqual(city["official_city"]["adcode"], adcode)
            expected = self.doc["cells"][str(cell)]
            self.assertEqual(expected["valid_samples"], valid_samples)
            self.assertEqual(expected["class_shares"]["10"], tree_share)
        validate_required_cities(self.cities)
        for city_id, adcode, cell, valid, tree in [("ne-1159151385", "320100", 8635, 35721, 0.36692702), ("ne-1159149925", "330200", 9373, 34859, 0.56349865)]:
            city = next(row for row in self.cities if row["id"] == city_id)
            self.assertEqual((city["official_city"]["adcode"], city["cell"]), (adcode, cell))
            self.assertEqual(self.doc["cells"][str(cell)]["valid_samples"], valid)
            self.assertEqual(self.doc["cells"][str(cell)]["class_shares"]["10"], tree)
        areas = {row["adcode"]: row for row in web("admin_areas")["areas"]}
        for code, cell in (("110101", 5821), ("110108", 5820)):
            self.assertEqual((areas[code]["parent_adcode"], areas[code]["province_id"], areas[code]["cell"]), ("110000", "110000", cell))
            self.assertIsNone(areas[code]["land_cover"])
        sansha = areas["460300"]
        self.assertIsNone(sansha["cell"])
        self.assertIsNone(sansha["land_cover"])
        taiwan = next(i for i, row in enumerate(self.world["states"]) if row["fips"] == "710000")
        self.assertTrue(all(self.world["cover"][i] is None for i, owner in enumerate(self.world["owner"]) if owner == taiwan))
        catalog = next(row for row in web("sources") if row["id"] == "worldcover_2021")
        self.assertEqual(len(catalog["files"]), 67)
        for name, expected in NEW_HASHES.items():
            row = next(row for row in catalog["files"] if row["file"] == name)
            self.assertEqual((row["cache_tier"], row["sha256"], row["bytes"]), ("extension", expected, NEW_BYTES[name]))
            self.assertIsNotNone(row["retrieved"])
        self.assertIn("北京", catalog["title"])
        self.assertIn("北京", catalog["used_for"][0])

    @requires_interim("worldcover_2021")
    def test_interim_tiers_and_rebuild_have_no_host_absolute_path(self):
        source = interim("worldcover_2021")
        serialized = json.dumps(source, ensure_ascii=False, sort_keys=True)
        self.assertNotIn("/home/", serialized)
        self.assertNotIn(str(worldcover_extension_dir()), serialized)
        self.assertEqual(len(source["selected_tiles"]), 64)
        self.assertEqual(sum(row["cache_tier"] == "extension" for row in source["selected_tiles"]), 10)
        self.assertIn("CHINACIV_WORLDCOVER_EXTENSION", source["rebuild"]["offline"])
        self.assertEqual(self.doc["cache_tiers"], source["cache_tiers"])


class Phase5URegistrationTest(unittest.TestCase):
    @requires_inputs(ROOT / "node_modules" / "playwright" / "package.json", reason="requires locked JavaScript dependencies (npm ci --include=dev)")
    def test_shared_browser_and_offline_fixture_registration(self):
        completed = subprocess.run(["node", "tests/phase5_landcover_acceptance.mjs", "--fixture", "--json"], cwd=ROOT, check=True, text=True, capture_output=True)
        rows = json.loads(completed.stdout)
        self.assertEqual([row["phase"] for row in rows], [f"5{letter}" for letter in "fghijklmnopqrsuvw"])
        current = next(row for row in rows if row["phase"] == "5u")
        self.assertEqual((current["phase"], current["expectedAssertions"], current["stageCheckCalls"]), ("5u", 53, 23))
        offline = subprocess.run(["python3", "tests/phase5_offline_audit.py", "--phase", "all", "--fixture", "--json"], cwd=ROOT, check=True, text=True, capture_output=True)
        report = json.loads(offline.stdout)
        self.assertTrue(report["pass"])
        self.assertEqual(report["buildInvocations"], 0)
        self.assertEqual([row["phase"] for row in report["stages"]], [f"Phase 5{letter.upper()}" for letter in "fghijklmnopqrsuvw"])
        stage5u = next(row for row in report["stages"] if row["phase"] == "Phase 5U")
        self.assertEqual(stage5u["comparisons"]["worldcover_primary_cache"]["files_before"], 1)
        self.assertEqual(stage5u["comparisons"]["worldcover_extension_cache"]["files_before"], 1)


if __name__ == "__main__":
    unittest.main()

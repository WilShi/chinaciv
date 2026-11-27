"""Phase 5D nationwide MCA-verified prefecture geometry + preserved county slices."""

import json
import math

from ._cache import verify
from ..core.paths import CACHE
from ..core.source import Source, SourceInfo

BASE = "https://geo.datav.aliyun.com/areas_v3/bound/"
MAINLAND_PROVINCE_ADODES = [
    "110000", "120000", "130000", "140000", "150000", "210000", "220000", "230000",
    "310000", "320000", "330000", "340000", "350000", "360000", "370000", "410000",
    "420000", "430000", "440000", "450000", "460000", "500000", "510000", "520000",
    "530000", "540000", "610000", "620000", "630000", "640000", "650000",
]
PROVINCE_FILES = [f"{code}_full.json" for code in MAINLAND_PROVINCE_ADODES]
COUNTY_FILES = ["130100_full.json", "320100_full.json", "330200_full.json"]
FILES = PROVINCE_FILES + COUNTY_FILES
DIRECT_MUNICIPALITIES = {"110000", "120000", "310000", "500000"}
LEVEL = {"city": "prefecture", "district": "county"}


def geometry_errors(geometry):
    """Structural acceptance only; never replace a bad administrative polygon with a point."""
    if not isinstance(geometry, dict) or geometry.get("type") not in {"Polygon", "MultiPolygon"}:
        return ["geometry_type_not_polygon_or_multipolygon"]
    polygons = [geometry.get("coordinates")] if geometry["type"] == "Polygon" else geometry.get("coordinates")
    if not isinstance(polygons, list) or not polygons:
        return ["empty_polygon_inventory"]
    errors = []
    for polygon_index, polygon in enumerate(polygons):
        if not isinstance(polygon, list) or not polygon:
            errors.append(f"polygon_{polygon_index}_empty")
            continue
        for ring_index, ring in enumerate(polygon):
            label = f"polygon_{polygon_index}_ring_{ring_index}"
            if not isinstance(ring, list) or len(ring) < 4:
                errors.append(f"{label}_fewer_than_four_positions")
                continue
            valid_positions = True
            for position in ring:
                if (not isinstance(position, list) or len(position) < 2 or
                        not all(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) for value in position[:2]) or
                        not -180 <= position[0] <= 180 or not -90 <= position[1] <= 90):
                    valid_positions = False
                    break
            if not valid_positions:
                errors.append(f"{label}_nonfinite_or_out_of_range_position")
                continue
            if ring[0][:2] != ring[-1][:2]:
                errors.append(f"{label}_not_closed")
            if len({(position[0], position[1]) for position in ring[:-1]}) < 3:
                errors.append(f"{label}_fewer_than_three_distinct_vertices")
    return errors


class DataVAdminGeometry(Source):
    info = SourceInfo(
        id="datav_admin_geometry", title="DataV 全国地级与三市县级几何（技术演示）", publisher="Alibaba Cloud DataV",
        homepage=BASE, license="仅供学习交流的技术演示；不是批准标准地图、官方测绘或一般再发布许可",
        description="31 个大陆省级响应共449个原始 feature；与 MCA 2023 逐项交叉审核后纳入全国333个地级 feature，并保留石家庄/南京/宁波43个县级 feature。30个 DataV 标为 city、实为 MCA 县级省直辖单位的记录明确排除，四个直辖市86个 district 不纳入本阶段县级子集。保留所有入选 polygon/ring/vertex、adcode/name/level/parent/center/centroid；不作为批准标准地图或人口经济证据。",
        used_for=["Phase 5D MCA 2023 全国333个地级几何完整覆盖", "保留石家庄、南京、宁波43个县级几何与代表网格语义"],
    )

    def fetch(self, force=False):
        for filename in FILES:
            if not (CACHE / self.id / filename).exists():
                self.download(BASE + filename, filename, force=force, timeout=120, expect_binary=True)
            verify(self.id, filename)

    def process(self):
        self.fetch()
        # The source module cannot depend on a generated interim. Parse the same fixed MCA
        # table through the registered source so every join uses the official 2023 inventory.
        from .mca_2023_codes import MCA2023Codes
        mca = MCA2023Codes().process()
        codes = {row["adcode"]: row for row in mca["rows"]}
        target_codes = {code for code, row in codes.items() if row["preliminary_level"] == "prefecture"}
        features, province_responses, target_failures, excluded = [], [], [], []
        direct_municipality_districts = 0
        seen = set()

        for filename, province_adcode in zip(PROVINCE_FILES, MAINLAND_PROVINCE_ADODES):
            path, entry = verify(self.id, filename)
            document = json.loads(path.read_text())
            if document.get("type") != "FeatureCollection" or not isinstance(document.get("features"), list):
                raise ValueError(f"{filename}: expected a GeoJSON FeatureCollection")
            raw = document["features"]
            by_code = {}
            for feature in raw:
                properties = feature.get("properties", {})
                code = str(properties.get("adcode", ""))
                if code in by_code:
                    target_failures.append({"source_file": filename, "adcode": code, "reason": "duplicate_source_adcode"})
                by_code[code] = feature
            expected = sorted(code for code in target_codes if code[:2] + "0000" == province_adcode)
            matched = []
            file_geometry_failures = []
            for code in expected:
                feature = by_code.get(code)
                if feature is None:
                    target_failures.append({"source_file": filename, "adcode": code, "mca_name": codes[code]["name"], "reason": "missing_mca_prefecture_in_source"})
                    continue
                properties = feature.get("properties", {})
                reasons = []
                if properties.get("name") != codes[code]["name"]:
                    reasons.append("name_mismatch")
                if properties.get("level") != "city":
                    reasons.append("level_mismatch")
                if properties.get("parent") != {"adcode": int(province_adcode)}:
                    reasons.append("parent_mismatch")
                errors = geometry_errors(feature.get("geometry"))
                if errors:
                    file_geometry_failures.append({"adcode": code, "errors": errors})
                if reasons or errors:
                    target_failures.append({"source_file": filename, "adcode": code, "reasons": reasons, "geometry_errors": errors})
                    continue
                matched.append(code)
                seen.add(code)
                features.append(self._feature(feature, filename, entry))

            # These are not missing national prefectures. DataV calls 30 province-administered
            # county-level cities "city" and gives them a province parent; MCA marks them county.
            for code, feature in sorted(by_code.items()):
                if code in target_codes:
                    continue
                properties = feature.get("properties", {})
                row = codes.get(code)
                errors = geometry_errors(feature.get("geometry"))
                if properties.get("level") == "city" and row and row["preliminary_level"] == "county":
                    reasons = ["mca_county_not_prefecture", "datav_city_level_conflicts_with_mca_county"]
                    if properties.get("name") != row["name"]:
                        reasons.append("name_mismatch")
                    if properties.get("parent") != {"adcode": int(province_adcode)}:
                        reasons.append("parent_mismatch")
                    excluded.append({
                        "adcode": code, "source_file": filename, "source_name": properties.get("name"),
                        "mca_name": row["name"], "source_level": properties.get("level"), "mca_level": "county",
                        "parent": properties.get("parent"), "reasons": reasons, "geometry_errors": errors,
                    })
                elif (province_adcode in DIRECT_MUNICIPALITIES and properties.get("level") == "district" and
                      row and row["preliminary_level"] == "county" and properties.get("name") == row["name"] and
                      properties.get("parent") == {"adcode": int(province_adcode)} and not errors):
                    direct_municipality_districts += 1
                else:
                    target_failures.append({"source_file": filename, "adcode": code, "reason": "unexpected_unclassified_source_record"})
            province_responses.append({
                "province_adcode": province_adcode, "source_file": filename, "source_sha256": entry["sha256"],
                "bytes": entry["bytes"], "retrieved": entry.get("retrieved"), "reused_from_cache": entry.get("reused_from_cache"),
                "source_features": len(raw), "mca_prefecture_inventory": len(expected), "matched_prefectures": len(matched),
                "missing_prefecture_adcodes": sorted(set(expected) - set(matched)),
                "target_failures": [failure for failure in target_failures if failure.get("source_file") == filename and failure.get("adcode") in expected],
                "geometry_failures": file_geometry_failures,
                "excluded_county_level_source_conflicts": sum(row["source_file"] == filename for row in excluded),
            })

        for filename in COUNTY_FILES:
            path, entry = verify(self.id, filename)
            document = json.loads(path.read_text())
            if document.get("type") != "FeatureCollection":
                raise ValueError(f"{filename}: expected a GeoJSON FeatureCollection")
            expected_parent = int(filename[:6])
            for feature in document["features"]:
                properties = feature.get("properties", {})
                code = str(properties.get("adcode", ""))
                row = codes.get(code)
                errors = geometry_errors(feature.get("geometry"))
                if (not row or row["preliminary_level"] != "county" or properties.get("name") != row["name"] or
                        properties.get("level") != "district" or properties.get("parent") != {"adcode": expected_parent} or errors):
                    target_failures.append({"source_file": filename, "adcode": code, "reason": "county_slice_crosswalk_or_geometry_failure", "geometry_errors": errors})
                    continue
                if code in seen:
                    target_failures.append({"source_file": filename, "adcode": code, "reason": "duplicate_output_adcode"})
                    continue
                seen.add(code)
                features.append(self._feature(feature, filename, entry))

        matched_codes = {feature["adcode"] for feature in features if feature["source_level"] == "city"}
        missing = sorted(target_codes - matched_codes)
        if missing:
            target_failures.append({"reason": "national_prefecture_inventory_incomplete", "missing_adcodes": missing})
        if target_failures:
            raise ValueError("DataV/MCA Phase 5D acceptance failed; no nationwide claim allowed: " + json.dumps(target_failures, ensure_ascii=False))
        assert len(features) == 376 and len(seen) == 376
        assert len(matched_codes) == len(target_codes) == 333
        assert sum(feature["source_level"] == "district" for feature in features) == 43
        assert len(province_responses) == 31 and all(not row["missing_prefecture_adcodes"] for row in province_responses)
        assert len(excluded) == 30 and direct_municipality_districts == 86
        return {
            "vintage": "DataV areas_v3 固定响应缓存；MCA 2023 全国地级交叉审核；技术演示几何",
            "features": features,
            "audit": {
                "province_responses": province_responses, "source_records": 449,
                "matched_prefectures": len(matched_codes), "target_prefectures": len(target_codes),
                "target_failures": target_failures, "geometry_failures": [],
                "excluded_county_level_source_conflicts": excluded,
                "out_of_scope_direct_municipality_districts": direct_municipality_districts,
                "note": "30个冲突记录是 MCA 县级省直辖单位，不属于333个地级目标；未被计入地级覆盖。四个直辖市86个县级 district 仅核验但不扩展本阶段43个县级子集。",
            },
            "_files": FILES,
        }

    @staticmethod
    def _feature(feature, filename, entry):
        properties = feature["properties"]
        return {
            "source_file": filename, "source_sha256": entry["sha256"], "adcode": str(properties["adcode"]),
            "name": properties["name"], "source_level": properties.get("level"),
            "parent": properties.get("parent"), "center": properties.get("center"), "centroid": properties.get("centroid"),
            "geometry": feature["geometry"],
        }

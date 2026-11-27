"""Phase 5E nationwide MCA-verified prefecture/county geometry with explicit gaps."""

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
COUNTY_FILES = ["130100_full.json", "320100_full.json", "330200_full.json"]  # preserved Phase 5C slices
EXPECTED_EMPTY_PARENT_ADODES = {"441900", "442000", "460400", "620200"}  # DataV 404; no missing MCA child results
DIRECT_MUNICIPALITIES = {"110000", "120000", "310000", "500000"}
EXPECTED_PREFECTURES = 333
EXPECTED_COUNTIES = 2819
EXPECTED_MISSING_COUNTIES = 23
EXPECTED_UNEXPECTED_SOURCE_RECORDS = 25


def mca_name(row):
    """MCA's terminal '*' is a direct-admin annotation, not part of the place name."""
    return row["name"].removesuffix("*")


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
        id="datav_admin_geometry", title="DataV 全国地级/县级几何（技术演示，含真实缺口）", publisher="Alibaba Cloud DataV",
        homepage=BASE, license="仅供学习交流的技术演示；不是批准标准地图、官方测绘或一般再发布许可",
        description="固定 MCA 2023 代码与31个省级、329个地级子响应逐项交叉核验。全国333个地级全部保留；县级达到2819/2842，23个 MCA 新代码在 DataV 父响应和独立 adcode 响应中均缺失，25个旧代码/非目标记录明确排除。30个省直辖县级单位保留 DataV source_level=city 与 MCA level=county 的显式跨walk，星号仅作 MCA 注释去除。所有入选真实 polygon/ring/vertex 保留，不以旧代码改名或点/伪多边形补齐。",
        used_for=["Phase 5D 全国333个地级几何完整覆盖", "Phase 5E 全国2819/2842县级几何与23个真实缺口", "搜索、Explorer、真实地图选择和代表网格语义"],
    )

    @staticmethod
    def _mca():
        from .mca_2023_codes import MCA2023Codes
        return MCA2023Codes().process()

    def fetch(self, force=False):
        mca = self._mca()
        parents = sorted(row["adcode"] for row in mca["rows"] if row["preliminary_level"] == "prefecture")
        for filename in PROVINCE_FILES + [f"{code}_full.json" for code in parents]:
            parent = filename[:6]
            if (CACHE / self.id / filename).exists():
                verify(self.id, filename)
            elif parent in EXPECTED_EMPTY_PARENT_ADODES:
                continue  # independently audited 404, with no resulting MCA county gap
            elif self.offline:
                raise FileNotFoundError(f"cache/manifest missing required response: {self.id}/{filename}")
            else:
                self.download(BASE + filename, filename, force=force, timeout=120, expect_binary=True)
                verify(self.id, filename)

    def process(self):
        self.fetch()
        mca = self._mca()
        codes = {row["adcode"]: row for row in mca["rows"]}
        prefecture_target = {code for code, row in codes.items() if row["preliminary_level"] == "prefecture"}
        county_target = {code for code, row in codes.items() if row["preliminary_level"] == "county"}
        features, province_responses, parent_responses = [], [], []
        prefecture_failures, county_crosswalk_failures, geometry_failures = [], [], []
        unexpected, direct_crosswalks = [], []
        seen_prefectures, seen_counties = set(), set()
        source_records = 0

        for filename, province_adcode in zip(PROVINCE_FILES, MAINLAND_PROVINCE_ADODES):
            path, entry = verify(self.id, filename)
            document = self._document(path)
            raw = document["features"]
            source_records += len(raw)
            matched_prefectures = matched_counties = 0
            for feature in raw:
                properties = feature.get("properties", {})
                code = str(properties.get("adcode", ""))
                row = codes.get(code)
                errors = geometry_errors(feature.get("geometry"))
                if row and row["preliminary_level"] == "prefecture":
                    reasons = self._identity_errors(feature, row, province_adcode, "city", exact_mca_name=True)
                    if reasons or errors:
                        failure = self._failure(filename, code, reasons, errors)
                        prefecture_failures.append(failure)
                        if errors:
                            geometry_failures.append(failure)
                        continue
                    seen_prefectures.add(code)
                    matched_prefectures += 1
                    features.append(self._feature(feature, filename, entry, "prefecture", row))
                elif row and row["preliminary_level"] == "county":
                    reasons = self._identity_errors(feature, row, province_adcode, "city" if row["name"].endswith("*") else "district")
                    if reasons or errors:
                        failure = self._failure(filename, code, reasons, errors)
                        county_crosswalk_failures.append(failure)
                        if errors:
                            geometry_failures.append(failure)
                        continue
                    if code in seen_counties:
                        county_crosswalk_failures.append(self._failure(filename, code, ["duplicate_county_adcode"], []))
                        continue
                    normalized = self._feature(feature, filename, entry, "county", row)
                    features.append(normalized)
                    seen_counties.add(code)
                    matched_counties += 1
                    if row["name"].endswith("*"):
                        direct_crosswalks.append({
                            "adcode": code, "source_file": filename, "source_name": properties.get("name"), "mca_name": row["name"],
                            "normalized_name": normalized["name"], "source_level": properties.get("level"), "level": "county",
                            "parent_adcode": province_adcode, "crosswalk": "province_administered_mca_county",
                            "name_crosswalk": "terminal_mca_direct_admin_annotation_removed",
                        })
                else:
                    unexpected.append(self._unexpected(feature, filename, "not_mca_2023_county_or_prefecture", errors))
            province_responses.append({
                "province_adcode": province_adcode, "source_file": filename, "source_sha256": entry["sha256"],
                "bytes": entry["bytes"], "retrieved": entry.get("retrieved"), "reused_from_cache": entry.get("reused_from_cache"),
                "source_features": len(raw), "matched_prefectures": matched_prefectures, "matched_counties": matched_counties,
                "mca_prefecture_inventory": sum(code[:2] + "0000" == province_adcode for code in prefecture_target),
            })

        for parent in sorted(prefecture_target):
            filename = f"{parent}_full.json"
            path = CACHE / self.id / filename
            if not path.exists():
                assert parent in EXPECTED_EMPTY_PARENT_ADODES, f"missing required county-parent response {filename}"
                parent_responses.append({
                    "parent_adcode": parent, "source_file": filename, "status": "expected_empty_no_county_units",
                    "http_status": 404, "source_features": 0, "matched_counties": 0, "unexpected_source_records": 0,
                })
                continue
            path, entry = verify(self.id, filename)
            document = self._document(path)
            raw = document["features"]
            source_records += len(raw)
            matched = 0
            unexpected_before = len(unexpected)
            for feature in raw:
                properties = feature.get("properties", {})
                code = str(properties.get("adcode", ""))
                row = codes.get(code)
                errors = geometry_errors(feature.get("geometry"))
                if not row or row["preliminary_level"] != "county":
                    unexpected.append(self._unexpected(feature, filename, "not_in_mca_2023_county_inventory", errors))
                    if errors:
                        geometry_failures.append(self._failure(filename, code, ["geometry_invalid"], errors))
                    continue
                reasons = self._identity_errors(feature, row, parent, "district")
                if reasons or errors:
                    failure = self._failure(filename, code, reasons, errors)
                    county_crosswalk_failures.append(failure)
                    if errors:
                        geometry_failures.append(failure)
                    continue
                if code in seen_counties:
                    county_crosswalk_failures.append(self._failure(filename, code, ["duplicate_county_adcode"], []))
                    continue
                features.append(self._feature(feature, filename, entry, "county", row))
                seen_counties.add(code)
                matched += 1
            parent_responses.append({
                "parent_adcode": parent, "source_file": filename, "status": "available", "source_sha256": entry["sha256"],
                "bytes": entry["bytes"], "retrieved": entry.get("retrieved"), "source_features": len(raw),
                "matched_counties": matched, "unexpected_source_records": len(unexpected) - unexpected_before,
            })

        assert seen_prefectures == prefecture_target and not prefecture_failures, "Phase 5D prefecture coverage must not regress"
        missing = [{
            "adcode": code, "mca_name": codes[code]["name"], "normalized_name": mca_name(codes[code]),
            "province_adcode": code[:2] + "0000", "reason": "absent_from_all_reviewed_datav_responses",
            "single_adcode_response": "HTTP 404 (2026-11-27 acquisition audit)",
        } for code in sorted(county_target - seen_counties)]
        assert len(features) == EXPECTED_PREFECTURES + EXPECTED_COUNTIES
        assert len(seen_counties) == EXPECTED_COUNTIES and len(missing) == EXPECTED_MISSING_COUNTIES
        assert len(unexpected) == EXPECTED_UNEXPECTED_SOURCE_RECORDS
        assert len(direct_crosswalks) == 30
        assert not county_crosswalk_failures and not geometry_failures
        assert sum(parent in COUNTY_FILES for parent in (feature["source_file"] for feature in features)) == 43
        available_files = PROVINCE_FILES + [f"{code}_full.json" for code in sorted(prefecture_target) if code not in EXPECTED_EMPTY_PARENT_ADODES]
        assert len(available_files) == 360 and source_records == 3177
        return {
            "vintage": "DataV areas_v3 固定响应缓存；MCA 2023 全国地级/县级交叉审核；23个真实代码缺口",
            "features": features,
            "audit": {
                "province_responses": province_responses, "parent_responses": parent_responses,
                "source_records": source_records, "available_source_files": len(available_files),
                "matched_prefectures": len(seen_prefectures), "target_prefectures": len(prefecture_target),
                "matched_counties": len(seen_counties), "target_counties": len(county_target),
                "target_failures": prefecture_failures, "county_crosswalk_failures": county_crosswalk_failures,
                "geometry_failures": geometry_failures, "missing_counties": missing,
                "unexpected_source_records": unexpected,
                "province_administered_county_crosswalks": direct_crosswalks,
                "out_of_scope_direct_municipality_districts": sum(
                    feature["adcode"][:2] + "0000" in DIRECT_MUNICIPALITIES and feature["level"] == "county" and feature["source_file"] in PROVINCE_FILES
                    for feature in features
                ),
                "expected_empty_parent_responses": sorted(EXPECTED_EMPTY_PARENT_ADODES),
                "note": "333/333地级完整保留；县级2819/2842。23个 MCA 新代码没有可核验 DataV 几何，保持缺口。25个旧代码/非目标源记录不纳入。30个省直辖县级单位按 MCA level=county 显式跨walk，绝不再计入地级。",
            },
            "_files": available_files,
        }

    @staticmethod
    def _document(path):
        document = json.loads(path.read_text())
        if document.get("type") != "FeatureCollection" or not isinstance(document.get("features"), list):
            raise ValueError(f"{path.name}: expected a GeoJSON FeatureCollection")
        return document

    @staticmethod
    def _identity_errors(feature, row, expected_parent, expected_source_level, exact_mca_name=False):
        properties = feature.get("properties", {})
        reasons = []
        expected_name = row["name"] if exact_mca_name else mca_name(row)
        if properties.get("name") != expected_name:
            reasons.append("name_mismatch")
        if properties.get("level") != expected_source_level:
            reasons.append("source_level_mismatch")
        if properties.get("parent") != {"adcode": int(expected_parent)}:
            reasons.append("parent_mismatch")
        return reasons

    @staticmethod
    def _failure(filename, code, reasons, errors):
        return {"source_file": filename, "adcode": code, "reasons": reasons, "geometry_errors": errors}

    @staticmethod
    def _unexpected(feature, filename, reason, errors):
        properties = feature.get("properties", {})
        return {
            "adcode": str(properties.get("adcode", "")), "source_file": filename, "source_name": properties.get("name"),
            "source_level": properties.get("level"), "parent": properties.get("parent"), "reason": reason,
            "geometry_errors": errors,
        }

    @staticmethod
    def _feature(feature, filename, entry, level, mca_row):
        properties = feature["properties"]
        return {
            "source_file": filename, "source_sha256": entry["sha256"], "adcode": str(properties["adcode"]),
            "name": properties["name"], "mca_name": mca_row["name"], "level": level,
            "source_level": properties.get("level"), "parent": properties.get("parent"),
            "center": properties.get("center"), "centroid": properties.get("centroid"), "geometry": feature["geometry"],
            "crosswalk": "province_administered_mca_county" if mca_row["name"].endswith("*") else "exact",
        }

export const CHINA_DISTRICT_INDICATORS = Object.freeze([
  Object.freeze({ key: "gdp_million_cny", label: "地区生产总值", unit: "百万 CNY" }),
  Object.freeze({ key: "doctors", label: "执业（助理）医师", unit: "人" }),
  Object.freeze({ key: "higher_education_students", label: "普通、职业本专科在校生", unit: "名学生" }),
]);

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.length ? value : null;
const number = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

export function chinaDistrictModel(data, cityId, failed = false) {
  if (failed) return { status: "failed" };
  if (data === undefined) return { status: "loading" };
  if (!isRecord(data) || !isRecord(data.cities)) return { status: "unavailable" };
  if (typeof cityId !== "string" || !cityId || !own(data.cities, cityId)) return { status: "missing" };
  const row = data.cities[cityId];
  if (!isRecord(row)) return { status: "invalid", cityId };
  const source = isRecord(row.indicators) ? row.indicators : {};
  return {
    status: "ready",
    cityId,
    name: text(row.name),
    adcode: text(row.adcode),
    scope: text(row.scope),
    pendingReason: text(row.pending_reason),
    year: Number.isInteger(data.year) ? data.year : null,
    vintage: text(data.vintage),
    indicators: Object.fromEntries(CHINA_DISTRICT_INDICATORS.map(({ key }) => [key, number(source[key])])),
    industry: {
      emp: number(row.emp),
      top: Array.isArray(row.top) ? row.top : null,
      districts: Array.isArray(row.districts) ? row.districts : null,
    },
    mapPlaques: [],
  };
}

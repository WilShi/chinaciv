import { compactPopulation, gdp, population } from "./format.js";

export const LENSES = {
  geography: {
    title: "地理", eyebrow: "基础图层", unit: "省级边界与六边形中心",
    vintage: "DataV 缓存几何", caveat: "边界仅作技术演示，不作官方测绘依据。",
  },
  gdp: {
    title: "地区生产总值", eyebrow: "经济透镜", field: "gdp2024", unit: "百万人民币（CNY）",
    vintage: "2024 年修订值（r）", caveat: "Wikipedia 历史表二手汇编；原始发布为国家统计局。不采用 2025(p)。",
    colors: ["#183f3b", "#286457", "#438c70", "#8cab72", "#e2c375"],
    format: gdp,
  },
  population: {
    title: "省级人口", eyebrow: "人口透镜", field: "population2020", unit: "人",
    vintage: "2020 年人口普查", caveat: "人口与 GDP 年份不同；本应用不计算跨年份人均 GDP。",
    colors: ["#263c50", "#315f74", "#478b91", "#83b6a4", "#e3cf9a"],
    format: population,
  },
  cities: {
    title: "主要城市估计人口", eyebrow: "城市透镜", field: "populationEstimated", unit: "人（Natural Earth pop_max）",
    vintage: "Natural Earth 多年份混合", caveat: "估计值的都市定义和年份不一，不是 2026 年官方城市人口。",
    colors: ["#396d69", "#4f8c7d", "#79ad8d", "#c0c68c", "#f0c778"],
    format: population,
  },
};

export function createScale(items, lens) {
  const definition = LENSES[lens];
  if (!definition.field) return null;
  const values = items.map(item => item[definition.field]).filter(value => value != null).sort((a, b) => a - b);
  if (!values.length) return null;
  const thresholds = definition.colors.slice(1).map((_, index) => values[Math.floor((index + 1) * values.length / definition.colors.length) - 1]);
  return { values, thresholds, colors: definition.colors, min: values[0], max: values.at(-1) };
}

export function colorForValue(value, scale) {
  if (value == null) return "#414b49";
  if (!scale) return "#54776a";
  let index = 0;
  while (index < scale.thresholds.length && value > scale.thresholds[index]) index += 1;
  return scale.colors[Math.min(index, scale.colors.length - 1)];
}

export function geographyColor(id) {
  const palette = ["#345f50", "#3c6855", "#476f58", "#526f55", "#3c645b", "#426d63"];
  const numeric = Number.parseInt(id, 10) || 0;
  return palette[numeric % palette.length];
}

export function cityRadius(value) {
  return 3 + Math.sqrt(Math.max(value || 0, 0)) / 480;
}

export function legendModel(lens, provinces, cities) {
  const definition = LENSES[lens];
  if (lens === "geography") {
    return { ...definition, stops: [{ color: "#476f58", label: "省级区域" }, { color: "#c4ab75", label: "边界线" }] };
  }
  const items = lens === "cities" ? cities : provinces.filter(item => item.kind === "province");
  const scale = createScale(items, lens);
  const formatter = lens === "cities" ? compactPopulation : definition.format;
  const stops = scale ? scale.colors.map((color, index) => {
    const lower = index === 0 ? scale.min : scale.thresholds[index - 1];
    const upper = index === scale.colors.length - 1 ? scale.max : scale.thresholds[index];
    return { color, label: `${formatter(lower)}–${formatter(upper)}` };
  }) : [];
  if (lens !== "cities") stops.push({ color: "#414b49", label: "缺失 / 未覆盖（非 0）" });
  return { ...definition, stops };
}

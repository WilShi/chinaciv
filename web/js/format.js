export function number(value) {
  return value == null ? "暂无数据" : new Intl.NumberFormat("zh-CN").format(value);
}

export function population(value) {
  if (value == null) return "暂无数据";
  if (Math.abs(value) >= 100000000) return `${(value / 100000000).toFixed(3)} 亿人`;
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(1)} 万人`;
  return `${number(value)} 人`;
}

export function gdp(millionCny) {
  if (millionCny == null) return "暂无数据";
  if (Math.abs(millionCny) >= 1000000) return `${(millionCny / 1000000).toFixed(3)} 万亿元`;
  if (Math.abs(millionCny) >= 1000) return `${(millionCny / 1000).toFixed(1)} 十亿元`;
  return `${number(millionCny)} 百万元`;
}

export function compactPopulation(value) {
  if (value == null) return "暂无";
  if (value >= 100000000) return `${(value / 100000000).toFixed(2)} 亿`;
  return `${(value / 10000).toFixed(0)} 万`;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[character]);
}

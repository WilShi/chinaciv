export function compact(n) {
  if (n == null || Number.isNaN(n)) return "–";
  const a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(a >= 1e13 ? 1 : 2) + "T";
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e11 ? 0 : 1) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e8 ? 0 : 1) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
}

export const money = (n) => (n == null ? "–" : "$" + compact(n));
export const millionCny = (n) => {
  if (n == null || Number.isNaN(n)) return "– / 未覆盖";
  if (Math.abs(n) >= 1e6) return `¥${(n / 1e6).toFixed(2)} 万亿`;
  if (Math.abs(n) >= 1e4) return `¥${(n / 1e4).toFixed(2)} 亿`;
  return `¥${int(n)} 百万`;
};
export const dollars = (n) => (n == null ? "–" : "$" + Math.round(n).toLocaleString("en-US"));
export const int = (n) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
export const pct = (x, d = 1) => (x == null ? "–" : (x * 100).toFixed(d) + "%");

export function yieldValue(y, v) {
  return y.unit === "usd" ? money(v) : y.unit === "million_cny" ? millionCny(v) : compact(v);
}

export function popShort(n) {
  if (n >= 1e7) return Math.round(n / 1e6) + "M";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  return Math.round(n / 1e3) + "K";
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function displayText(value) {
  return String(value ?? "")
    .replace(/\bnull\b/gi, "暂无数据")
    .replace(/\bprovince_id\b/gi, "所属省份代码")
    .replace(/\bcitizens\.json\b/gi, "人口普查数据")
    .replace(/\b(?:nation|states|cities|lenses|sources|resources|districts|land_cover|infrastructure|disasters)\.json\b/gi, "数据记录")
    .replace(/Phase\s*\d+[A-Z]*/gi, "数据更新")
    .replace(/待接入|未接入/g, "暂无数据")
    .replace(/缓存/g, "资料")
    .replace(/\blinear\b/gi, "线性刻度")
    .replace(/\bHEAD\b/g, "版本")
    .replace(/SHA-256/gi, "校验值")
    .replace(/mapped-sum/gi, "当前记录合计")
    .replace(/null-last/gi, "缺失值最后")
    .replace(/\b(?:value|pasture|emp)\s*=\s*暂无数据/gi, "数值暂缺")
    .replace(/\bDPR\b/g, "像素密度");
}

export function cleanVisibleCopy(root) {
  if (!root?.ownerDocument) return;
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) node.nodeValue = displayText(node.nodeValue);
}

export const VISIBLE_TEXT_RULES = [
  ["null", /\bn\s*u\s*l\s*l\b/i], ["province_id", /province\s*_\s*id/i],
  ["citizens.json", /citizens\s*\.\s*json/i], ["internal JSON filename", /\b[\w-]+\s*\.\s*json\b/i],
  ["Phase marker", /Phase\s*\d+/i], ["pending integration", /(?:待|未)\s*接\s*入/],
  ["HEAD", /\bH\s*E\s*A\s*D\b/i], ["SHA-256", /S\s*H\s*A\s*-\s*2\s*5\s*6/i],
  ["DPR", /\bD\s*P\s*R\b/i], ["cache", /缓存/], ["linear", /\blinear\b/i],
  ["performance diagnostics", /性能\s*诊断/], ["test acceptance", /测试\s*验收/],
  ["publication disclaimer", /不\s*伪\s*称/], ["technical boundary", /(?:技术|数据)\s*边界/],
  ["turn-based product disclaimer", /回合制/], ["development gallery", /开发\s*艺术\s*画廊/],
  ["mapped-sum", /mapped-sum/i], ["null-last variant", /(?:null|暂无数据)\s*-\s*last/i],
  ["internal underscore identifier", /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/i],
  ["assignment-style copy", /\b[a-z][a-z0-9_]*(?:\s*\/\s*[a-z][a-z0-9_]*)*\s*=/i],
  ["internal field list", /types\s*\/\s*items|coordinates\s*\/\s*cell|pop_max|pop_min|NE\s+POP|NE\s+peer|\bpeers\b|NE\s+人口\s+rank/i],
  ["nonfinite implementation values", /\b(?:NaN|Infinity)\b|no-data|\bLQ\b/i],
  ["awkward replacement grammar", /尚暂无数据|保持\s*暂无数据|暂无数据兼容|数据更新|为\s*暂无数据|暂无数据\s*(?:始终|为空)|暂无数据\s*\/\s*暂无数据|data-update/i],
  ["development acceptance wording", /严格由生产|每条恰好一次|不生成演示|不生成地图|有限已知值|真实\s*0\s*为|生产(?:记录|文件|目录|机场)|映射(?:记录|子集)|稳定行\s*ID|row\.id|保留类型原始顺序/i],
  ["development roadmap wording", /未实现|不生成城区|不进入\s*URL|跨重载存储|\bnone\s*（|显示域/i],
  ["encoding assignment copy", /(?:大小|颜色)[^=\n]*=/],
];

export function scanVisibleText(visibleText) {
  const matches = [];
  for (const line of String(visibleText || "").split("\n")) {
    for (const [rule, pattern] of VISIBLE_TEXT_RULES) {
      if (pattern.test(line)) matches.push({ rule, line: line.slice(0, 2000) });
    }
  }
  return matches;
}

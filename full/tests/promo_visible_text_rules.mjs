export const VISIBLE_TEXT_RULES = [
  ["null", /\bn\s*u\s*l\s*l\b/i], ["province_id", /province\s*_\s*id/i],
  ["citizens.json", /citizens\s*\.\s*json/i], ["internal JSON filename", /\b[\w-]+\s*\.\s*json\b/i],
  ["Phase marker", /Phase\s*\d+/i], ["pending integration", /(?:待|未)\s*接\s*入/],
  ["HEAD", /\bH\s*E\s*A\s*D\b/i], ["SHA-256", /S\s*H\s*A\s*-\s*2\s*5\s*6/i],
  ["DPR", /\bD\s*P\s*R\b/i], ["cache", /缓存/], ["linear", /\blinear\b/i],
  ["performance diagnostics", /性能\s*诊断/], ["test acceptance", /测试\s*验收/],
  ["publication disclaimer", /不\s*伪\s*称/], ["technical boundary", /(?:技术|数据)\s*边界/],
  ["turn-based product disclaimer", /回合制/], ["development gallery", /开发\s*艺术\s*画廊/],
  ["raw value assignment", /\b(?:value|emp|pasture|official_city)\s*=/i], ["mapped-sum", /mapped-sum|null-last/i],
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

import assert from "node:assert/strict";
import test from "node:test";
import { scanVisibleText, VISIBLE_TEXT_RULES } from "./promo_visible_text_rules.mjs";

test("natural public copy keeps real sources, record names, years, units and zero", () => {
  const clean = [
    "Natural Earth 人口估计上限与下限，人口普查参考年：2020。",
    "WRI、USGS、CAAC 与 OurAirports 来源信息逐条保留。",
    "Three Gorges Dam · 燃煤电厂 · 所属省份 320000。",
    "真实 0 仍显示 0；暂缺项目显示“暂无数据”。",
    "人口估计上限 14,987,000 人；GDP 5,392,700 百万 CNY。",
    "位置信息暂缺；机场统计暂未连接。",
  ].join("\n");
  assert.deepEqual(scanVisibleText(clean), []);
});

test("expanded public-copy rules reject residual fields, IDs, assignments and grammar", () => {
  const blocked = [
    "pop_max / pop_min / NE POP_MAX / NE POP_MIN",
    "population_year=2020", "types/items", "coordinates / cell / x / y = 暂无数据",
    "joined=65 / source_rows=263", "暂无数据-last", "coal_plant", "wri_power", "caac_2024",
    "中国失业率数据尚暂无数据", "失业率保持 暂无数据 / 暂无数据", "暂无数据兼容的人口增长序列",
    "数据更新 地图只纳入容量", "严格由生产记录派生，保留类型原始顺序，每条恰好一次",
    "不生成演示记录", "不生成地图点", "真实 0 为 0 条", "有限已知值 670 条",
    "稳定行 ID（row.id）", "NE 人口 rank", "NaN/Infinity", "no-data", "LQ",
    "未实现框选；设置不进入 URL 或跨重载存储", "无岗位数据，不生成城区", "none（统一点径）",
    "大小 行政区 GDP=5392700 百万 CNY", "大小=关闭", "仅为可见性扩展该轴显示域",
  ];
  for (const text of blocked) assert.ok(scanVisibleText(text).length > 0, text);
  assert.ok(VISIBLE_TEXT_RULES.length >= 25);
});

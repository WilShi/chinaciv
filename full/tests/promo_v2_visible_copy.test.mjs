import assert from "node:assert/strict";
import test from "node:test";
import { displayText } from "../web/js/format.js";

test("public display copy replaces internal terminology without changing numeric values", () => {
  const input = "null / 待接入；province_id；citizens.json；Phase 5W；同一 HEAD；SHA-256；DPR；缓存；linear；official_city";
  const output = displayText(input);
  for (const pattern of [/null/i, /待接入/, /province_id/i, /citizens\.json/i, /Phase\s*\d/i, /HEAD/i, /SHA-256/i, /DPR/i, /缓存/, /linear/i]) {
    assert.ok(!pattern.test(output), `${pattern} remains in ${output}`);
  }
  assert.match(output, /暂无数据/);
  assert.match(output, /所属省份代码/);
  assert.match(output, /人口普查数据/);
  assert.match(output, /线性刻度/);
  assert.match(output, /official_city/, "unrelated internal keys must not be rewritten indiscriminately");
  assert.equal(displayText("真实 0 与 5,392,700 百万 CNY"), "真实 0 与 5,392,700 百万 CNY");
  assert.equal(displayText("2020 人口普查"), "2020 人口普查");
});

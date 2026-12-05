import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanVisibleText, VISIBLE_TEXT_RULES } from "./promo_visible_text_rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, "..");
const DEV = path.join(ROOT, "web/dev/final-showcase");
const OUT = path.resolve(process.env.CHINACIV_OUT || path.join(REPO, "out", "promo-v2-final"));
const expectedFeatures = {
  "national-search": "全国浏览与地名搜索",
  "lenses-bands": "主题透镜与范围筛选",
  "worldcover-null": "土地覆盖浏览",
  "resources-map": "资源图层筛选与详情",
  "city-resources-compare": "城市资源详情与多维比较",
  "citizens-census": "人口普查分组阅读",
  explorer: "散点对照、筛选、导出与地图联动",
  almanac: "图纳指标、事件与设施阅读",
  "advisor-report": "经济顾问与全国报告",
  "share-download": "视角链接与分享图",
  mobile: "手机触控探索",
  "gallery-performance": "主题视角回顾",
  "sources-boundaries": "品牌探索收束",
};
const forbidden = [
  /同一\s*(?:最终\s*)?HEAD/i, /稳定\s*ID/i, /province_id/i, /\bnull\b/i, /\blinear\b/i, /原值/,
  /[XＸ]\s*[／/]\s*[YＹ]/i, /SHA[-\s]?256/i, /缓存/, /\bDPR\b/i, /精灵预算/, /生产数据派生/,
  /不伪称/, /不冒称/, /开发艺术画廊/, /性能诊断/, /回合制/, /未覆盖/, /不是/, /不宣称/,
  /真实操作录屏/, /开发工具/, /性能计数/, /合规声明/, /字节数/, /许可/, /\bband\b/i,
];

function displayWidth(text) {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0);
    width += (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf)
      || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff)
      || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60)
      || (code >= 0xffe0 && code <= 0xffe6) ? 2 : 1;
  }
  return width;
}

function srtTime(seconds) {
  const ms = Math.round(seconds * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}

function assTime(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}

function sha256(body) {
  return createHash("sha256").update(body).digest("hex");
}

test("promo V2 visible content, timing, storyboard, ASS and SRT stay in sync", async () => {
  const storyboardBody = await readFile(path.join(DEV, "storyboard.json"), "utf8");
  const storyboard = JSON.parse(storyboardBody);
  assert.equal(storyboard.id, "chinaciv-promo-v2-final");
  assert.equal(storyboard.language, "zh-CN");
  assert.equal(storyboard.width, 1920);
  assert.equal(storyboard.height, 1080);
  assert.equal(storyboard.fps, 30);
  assert.ok(storyboard.targetDuration >= 140 && storyboard.targetDuration <= 170);
  assert.equal(storyboard.targetDuration, storyboard.scenes.reduce((sum, scene) => sum + scene.duration, 0));
  assert.equal(storyboard.scenes.length, 13);
  assert.deepEqual(Object.keys(expectedFeatures), storyboard.scenes.map((scene) => scene.id));

  const visibleRows = [
    ...storyboard.scenes.flatMap((scene) => [scene.title, scene.feature, ...scene.cues.map((cue) => cue.text)]),
    ...Object.values(storyboard.mobileOverlay),
  ];
  for (const text of visibleRows) {
    assert.ok(text.trim().length > 0, "visible text must not be empty");
    assert.ok(!/[\r\n]/.test(text), `visible text must stay on one line: ${text}`);
    for (const pattern of forbidden) assert.ok(!pattern.test(text), `forbidden internal/defensive copy ${pattern}: ${text}`);
  }

  const expectedCues = [];
  let offset = 0;
  for (const scene of storyboard.scenes) {
    assert.equal(scene.feature, expectedFeatures[scene.id]);
    assert.ok(["desktop", "mobile"].includes(scene.capture));
    assert.ok(scene.duration >= 8 && scene.duration <= 17);
    assert.ok(scene.cues.length >= 3, `${scene.id} needs clear user guidance`);
    let previousEnd = 0;
    for (const cue of scene.cues) {
      assert.ok(Number.isFinite(cue.start) && Number.isFinite(cue.end));
      assert.ok(cue.start >= previousEnd + 0.1 - 1e-9, `${scene.id}: overlapping or crowded cues`);
      assert.ok(cue.end > cue.start && cue.end <= scene.duration, `${scene.id}: invalid cue range`);
      assert.ok(cue.end - cue.start >= 1.7 && cue.end - cue.start <= 9, `${scene.id}: unsuitable cue duration`);
      assert.ok(displayWidth(cue.text) <= 42, `${scene.id}: subtitle is too long for the safe single-line band`);
      expectedCues.push({ scene: scene.id, start: offset + cue.start, end: offset + cue.end, text: cue.text });
      previousEnd = cue.end;
    }
    offset += scene.duration;
  }
  assert.equal(expectedCues.length, 43, "the old 41-cue narration must be fully replaced, not rearranged");
  assert.equal(new Set(expectedCues.map((cue) => cue.text)).size, expectedCues.length);
  assert.equal(storyboard.scenes[0].cues[0].text, "ChinaCiv 中华方略图");
  assert.equal(expectedCues.at(-1).text, "ChinaCiv 中华方略图 · 换个视角，探索中国");
  assert.equal(expectedCues.at(-1).end, 157.8);

  const deliveredStoryboard = JSON.parse(await readFile(path.join(OUT, "storyboard.json"), "utf8"));
  assert.deepEqual(deliveredStoryboard, storyboard, "delivered storyboard must be the same content version");
  const render = JSON.parse(await readFile(path.join(OUT, "render-result.json"), "utf8"));
  assert.equal(render.ok, true);
  assert.deepEqual(render.storyboard, storyboard, "recorded visuals must use the reviewed storyboard");
  assert.deepEqual(render.scenes.map((scene) => scene.id), storyboard.scenes.map((scene) => scene.id));
  render.scenes.forEach((scene, index) => {
    const { start, artifact, evidence, ...recordedScene } = scene;
    assert.deepEqual(recordedScene, storyboard.scenes[index], `recorded scene content differs for ${scene.id}`);
  });
  assert.ok(render.scenes.every((scene) => scene.evidence?.file && scene.artifact?.distinctSourceFrames >= scene.duration * 1.5));

  const expectedSnapshotKeys = storyboard.scenes.flatMap((scene) => ["start", "mid", "end"].map((phase) => `${scene.id}:${phase}`));
  assert.equal(render.visibleTextSnapshots?.length, 39, "every scene needs start, mid-operation and end text evidence");
  assert.deepEqual(render.visibleTextSnapshots.map((row) => `${row.scene}:${row.phase}`), expectedSnapshotKeys);
  for (const row of render.visibleTextSnapshots) {
    const matches = scanVisibleText(row.visibleText);
    assert.equal(row.pass, true, `${row.scene} ${row.phase} recorded a failed text scan`);
    assert.deepEqual(row.matches, [], `${row.scene} ${row.phase} stored forbidden matches`);
    assert.deepEqual(matches, [], `${row.scene} ${row.phase}: ${JSON.stringify(matches.slice(0, 5))}`);
    const stored = JSON.parse(await readFile(path.join(OUT, row.file), "utf8"));
    assert.equal(stored.visibleText, row.visibleText, `${row.scene} ${row.phase} evidence file differs`);
    assert.deepEqual(stored.canvasText, row.canvasText, `${row.scene} ${row.phase} canvas evidence differs`);
    assert.deepEqual(stored.canvasMatches, [], `${row.scene} ${row.phase} stored forbidden canvas matches`);
    assert.deepEqual(scanVisibleText((row.canvasText || []).join("\n")), [], `${row.scene} ${row.phase}: canvas text contains forbidden copy`);
    assert.equal(stored.pass, true);
  }
  for (const scene of render.scenes) {
    const visibleText = scene.evidence.state.visibleText;
    const matches = scanVisibleText(visibleText);
    assert.deepEqual(matches, [], `${scene.id} final evidence: ${JSON.stringify(matches.slice(0, 5))}`);
  }

  const deliveredVisibleTextReport = JSON.parse(await readFile(path.join(OUT, "visible-text-verification.json"), "utf8"));
  assert.equal(deliveredVisibleTextReport.ok, true);
  assert.equal(deliveredVisibleTextReport.snapshotCount, 39);
  assert.deepEqual(deliveredVisibleTextReport.snapshots, render.visibleTextSnapshots);

  const srt = await readFile(path.join(OUT, "subtitles.zh-CN.srt"), "utf8");
  const blocks = srt.trim().split(/\r?\n\r?\n/);
  assert.equal(blocks.length, expectedCues.length);
  blocks.forEach((block, index) => {
    const lines = block.split(/\r?\n/), expected = expectedCues[index];
    assert.equal(lines[0], String(index + 1));
    assert.equal(lines[1], `${srtTime(expected.start)} --> ${srtTime(expected.end)}`);
    assert.equal(lines.slice(2).join("\n"), expected.text);
  });

  const ass = await readFile(path.join(OUT, "subtitles.ass"), "utf8");
  const dialogue = ass.split(/\r?\n/).filter((line) => line.startsWith("Dialogue:"));
  assert.equal(dialogue.length, expectedCues.length);
  dialogue.forEach((line, index) => {
    const match = line.match(/^Dialogue: 0,([^,]+),([^,]+),Chinese,,0,0,0,,(.*)$/);
    assert.ok(match, `invalid ASS dialogue: ${line}`);
    const expected = expectedCues[index];
    assert.equal(match[1], assTime(expected.start));
    assert.equal(match[2], assTime(expected.end));
    assert.equal(match[3], expected.text);
  });
  for (let index = 1; index < expectedCues.length; index++) {
    assert.ok(expectedCues[index].start >= expectedCues[index - 1].end + 0.1 - 1e-9, "global subtitles must not overlap");
  }

  const report = {
    ok: true,
    storyboard: storyboard.id,
    duration: storyboard.targetDuration,
    scenes: storyboard.scenes.map((scene) => ({ id: scene.id, title: scene.title, feature: scene.feature, cues: scene.cues.map((cue) => cue.text) })),
    visibleRows: visibleRows.length,
    cueCount: expectedCues.length,
    forbiddenRuleCount: forbidden.length,
    maxSubtitleDisplayWidth: Math.max(...expectedCues.map((cue) => displayWidth(cue.text))),
    subtitles: { srtBlocks: blocks.length, assDialogue: dialogue.length, synchronized: true, overlaps: 0 },
    visibleProductText: { ruleCount: VISIBLE_TEXT_RULES.length, snapshots: 39, finalScenes: 13, matches: 0,
      phases: ["start", "mid", "end"] },
    artifacts: {
      storyboardSha256: sha256(JSON.stringify(deliveredStoryboard, null, 2) + "\n"),
      srtSha256: sha256(srt),
      assSha256: sha256(ass),
    },
  };
  await writeFile(path.join(OUT, "content-verification.json"), JSON.stringify(report, null, 2) + "\n");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ALIASES, ICON_IDS, ICONS, hasIcon, svgIcon } from "../web/js/icons.js";
import { icon, glyph } from "../web/js/ui/icon.js";
import { auditProductionIconReferences } from "./phase5aq_audit.mjs";
import { ICON_MATRIX_MODES, ICON_MATRIX_SIZES, ICON_MATRIX_THEMES, UNKNOWN_ICON_ID, iconMatrixEntries, iconMatrixGeometry } from "../web/dev/icon-matrix.js";

const canonical = ICON_IDS.filter((id) => !(id in ALIASES));

test("production literal and data-driven references resolve or have an explicit fallback", async () => {
  const audit = await auditProductionIconReferences();
  assert.equal(audit.pass, true, JSON.stringify({ staticMissing: audit.static.missing, citizens: audit.static.unresolvedCitizens, dynamic: audit.dynamic.unresolvedWithoutFallback }));
  assert.deepEqual(audit.registry, { canonical: 98, aliases: 35, total: 133 });
  assert.ok(audit.static.occurrences > 0);
  assert.ok(audit.static.canonicalUnique > 20);
  assert.ok(audit.static.aliasUnique > 0);
  assert.ok(audit.static.citizenRendererUnique > 0);
  assert.ok(audit.dynamic.references > 0);
  assert.equal(audit.dynamic.resolvedReferences + audit.dynamic.explicitFallbackReferences, audit.dynamic.references);
  assert.ok(audit.dynamic.explicitFallbacks.some((row) => row.id === "l-health"));
  assert.ok(audit.dynamic.explicitFallbacks.some((row) => row.id === "g-economy"));
});

test("all aliases are deterministic and render exactly their canonical paths", () => {
  assert.equal(new Set(ICON_IDS).size, ICON_IDS.length);
  for (const [alias, target] of Object.entries(ALIASES)) {
    assert.ok(canonical.includes(target), `${alias} target ${target}`);
    assert.strictEqual(ICONS[alias], ICONS[target], alias);
    const paths = (id) => svgIcon(id, { size: 20, title: "相同路径" }).replace(`icon-${id}`, "icon-ID");
    assert.equal(paths(alias), paths(target), alias);
  }
});

test("unknown, empty and prototype-chain ids use safe fallbacks without HTML injection", () => {
  const malicious = ["", null, undefined, "__proto__", "constructor", "toString", 'x\"><img src=x onerror=alert(1)>', "<script>alert(1)</script>"];
  for (const id of malicious) {
    assert.equal(hasIcon(id), false, String(id));
    const html = icon(id, '?<img src=x onerror="alert(1)">', { title: '未知<图标>"&\'' });
    assert.match(html, /^<span class="emoji"/);
    assert.match(html, /role="img" aria-label="未知&lt;图标&gt;&quot;&amp;&#39;"/);
    assert.ok(!html.includes("<img") && !html.includes("<script") && !html.includes('\"><img'), html);
    const direct = svgIcon(id, { title: "未知" });
    assert.ok(!direct.includes("<img") && !direct.includes("<script") && !direct.includes('\"><img'), direct);
  }
  assert.equal(icon(null), '<span class="emoji" aria-hidden="true" style="font-size:14px">•</span>');
  assert.equal(glyph(null, 20, "无数据").includes('aria-label="无数据"'), true);
  assert.equal(glyph({ icon: "not-an-icon", emoji: "？" }, 20).includes("？"), true);
});

test("SVG accessible names and decorative semantics are explicit at every gallery size", () => {
  for (const size of [14, 20, 32]) {
    const labelled = svgIcon("y-food", { size, title: '粮食<产出>"&\'' });
    assert.match(labelled, new RegExp(`<svg class="icon icon-y-food" role="img" aria-label="粮食&lt;产出&gt;&quot;&amp;&#39;" width="${size}" height="${size}"`));
    assert.match(labelled, /<title>粮食&lt;产出&gt;&quot;&amp;&#39;<\/title>/);
    assert.ok(!labelled.includes("aria-hidden"));
    const decorative = svgIcon("y-food", { size });
    assert.match(decorative, /role="img" aria-hidden="true" focusable="false"/);
    assert.ok(!decorative.includes("<title") && !decorative.includes("aria-label"));
    assert.match(decorative, /<path d="[^"]+"/);
  }
});

test("gallery model covers every canonical, alias and fallback in all twelve states", () => {
  const entries = iconMatrixEntries();
  assert.equal(entries.length, 134);
  assert.equal(entries.filter((entry) => entry.kind === "canonical").length, 98);
  assert.equal(entries.filter((entry) => entry.kind === "alias").length, 35);
  assert.equal(entries.filter((entry) => entry.kind === "fallback").length, 1);
  assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length);
  assert.equal(entries.find((entry) => entry.kind === "fallback").id, UNKNOWN_ICON_ID);
  const geometry = iconMatrixGeometry(entries);
  assert.equal(geometry.cells.length, entries.length);
  for (const cell of geometry.cells) {
    assert.equal(cell.icons.length, 12);
    assert.deepEqual(new Set(cell.icons.map((spec) => `${spec.theme}/${spec.mode}/${spec.size}`)), new Set(ICON_MATRIX_THEMES.flatMap((theme) => ICON_MATRIX_MODES.flatMap((mode) => ICON_MATRIX_SIZES.map((size) => `${theme}/${mode}/${size}`)))));
    for (const spec of cell.icons) {
      assert.ok(spec.x - spec.size / 2 >= cell.x && spec.x + spec.size / 2 <= cell.x + cell.width);
      assert.ok(spec.y - spec.size / 2 >= cell.y && spec.y + spec.size / 2 <= cell.y + cell.height);
    }
  }
});

test("sprite cache source keys every output-affecting option and has a hard LRU bound", async () => {
  const source = await readFile(new URL("../web/js/icons.js", import.meta.url), "utf8");
  assert.match(source, /const SPRITE_MAX = 1200;/);
  assert.match(source, /if \(sprites\.size > SPRITE_MAX\) sprites\.delete\(sprites\.keys\(\)\.next\(\)\.value\);/);
  assert.match(source, /sprites\.delete\(id\);\s*\/\/ LRU: move to the end/);
  const key = source.match(/const id = `([^`]+)`;\n\s*let sp = sprites\.get\(id\);/)?.[1];
  assert.ok(key);
  for (const state of ["${key}", "${size}", "${scale}", "${o.medallion ? 1 : 0}", "${o.shadow ? 1 : 0}", "${o.bg || ''}", "${o.ring || ''}", "${o.color || ''}", "${o.pips || 0}"]) {
    assert.ok(key.includes(state), `${state}: ${key}`);
  }
});

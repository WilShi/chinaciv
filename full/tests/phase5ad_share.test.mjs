import test from "node:test";
import assert from "node:assert/strict";
import {
  copyTextWithFallback, fileSlug, SHARE_CREDIT, SHARE_SUBTITLE, shareFileName, snapshotLayers,
} from "../web/js/app/shareCore.js";

test("share filenames preserve ChinaCiv, real lens IDs and readable English place names", () => {
  assert.equal(shareFileName({ id: "nbs_gdp_2024" }, { kind: "city", name: "南京", name_en: "Nanjing", id: "ne-1159151385" }),
    "chinaciv-nbs-gdp-2024-nanjing.png");
  assert.equal(shareFileName(null), "chinaciv-geography.png");
  assert.equal(shareFileName({ id: "population" }, { name: "江苏省", name_en: "Jiangsu", id: "320000" }),
    "chinaciv-population-jiangsu.png");
});

test("filename slugs remove path/control punctuation and retain stable IDs or Han fallbacks", () => {
  assert.equal(shareFileName({ id: "../GDP / 2024" }, { name: "南京", id: "ne-1159151385" }),
    "chinaciv-gdp-2024-ne-1159151385.png");
  assert.equal(shareFileName({ id: "gdp" }, { name: "南京/市区" }), "chinaciv-gdp-南京-市区.png");
  assert.equal(shareFileName({ id: "gdp" }, {}), "chinaciv-gdp-selected-place.png");
  assert.equal(fileSlug(" Crème   brûlée "), "creme-brulee");
  for (const name of ["chinaciv-gdp-南京-市区.png", "chinaciv-gdp-selected-place.png"]) {
    assert.ok(!/[\\/\0<>:"|?*]/.test(name));
    assert.ok(name.length < 120);
  }
});

test("share caption and credits describe the current product without a fabricated public URL", () => {
  assert.ok(SHARE_SUBTITLE.includes("真实数据"));
  assert.ok(!/Phase\s*3/i.test(SHARE_SUBTITLE));
  assert.ok(SHARE_CREDIT.includes("DataV") && SHARE_CREDIT.includes("Natural Earth"));
  assert.ok(!/https?:\/\//i.test(`${SHARE_SUBTITLE} ${SHARE_CREDIT}`));
});

test("Clipboard API success does not invoke the legacy fallback", async () => {
  const writes = [];
  let legacyCalls = 0;
  const result = await copyTextWithFallback("https://local.test/#lens=gdp", async (text) => writes.push(text), () => legacyCalls++);
  assert.deepEqual(result, { ok: true, method: "clipboard" });
  assert.deepEqual(writes, ["https://local.test/#lens=gdp"]);
  assert.equal(legacyCalls, 0);
});

test("clipboard denial uses legacy copy, then reports double failure honestly", async () => {
  let legacyText = null;
  const denied = async () => { throw new Error("denied"); };
  assert.deepEqual(await copyTextWithFallback("current-url", denied, (text) => {
    legacyText = text;
    return true;
  }), { ok: true, method: "legacy" });
  assert.equal(legacyText, "current-url");
  assert.deepEqual(await copyTextWithFallback("current-url", denied, () => false), { ok: false, method: null });
  assert.deepEqual(await copyTextWithFallback("current-url", denied, () => { throw new Error("legacy denied"); }), { ok: false, method: null });
  assert.deepEqual(await copyTextWithFallback("current-url", null, () => true), { ok: true, method: "legacy" });
});

test("snapshot selection preserves included static/overlay layers and excludes UI/high overlays", () => {
  const includedStatic = { id: "included-static" };
  const defaultStatic = { id: "default-static" };
  const excludedStatic = { id: "excluded-static", snapshot: false };
  const includedOverlay = { id: "included-overlay", snapshot: true, z: 50 };
  const highOverlay = { id: "high-overlay", snapshot: true, z: 100 };
  const ordinaryOverlay = { id: "ordinary-overlay", z: 40 };
  const overlays = [includedOverlay, highOverlay, ordinaryOverlay];
  const staticLayers = [includedStatic, defaultStatic, excludedStatic];
  const selected = snapshotLayers(overlays, staticLayers);
  assert.deepEqual(selected, { overlays: [includedOverlay], staticLayers: [includedStatic, defaultStatic] });
  assert.equal(overlays.length, 3);
  assert.equal(staticLayers.length, 3);
  assert.deepEqual(snapshotLayers(), { overlays: [], staticLayers: [] });
});

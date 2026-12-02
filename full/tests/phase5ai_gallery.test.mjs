import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GALLERY_MANIFEST, SYNTHETIC_NOTICE, gallerySpecimenInventory } from "../web/dev/gallery.js";
import { ICON_IDS, ALIASES } from "../web/js/icons.js";
import { CITIZEN_KINDS, CITIZEN_ROWS } from "../web/js/render/art/people.js";
import { WONDER_MOTIFS } from "../web/js/render/art/sites.js";

const inventory = gallerySpecimenInventory();

test("gallery manifest preserves all nine real-renderer sections and canvas inventory", () => {
  assert.deepEqual(GALLERY_MANIFEST.map((item) => item.id), ["terrain", "scene", "cities", "water", "layers", "sites", "citizens", "icons", "banners"]);
  assert.equal(GALLERY_MANIFEST.reduce((sum, item) => sum + item.canvases, 0), 49);
  assert.equal(GALLERY_MANIFEST.filter((item) => item.synthetic).length, 8);
  assert.equal(GALLERY_MANIFEST.find((item) => item.id === "banners").synthetic, false);
  assert.ok(GALLERY_MANIFEST.every((item) => item.renderer && item.specimens));
});

test("icon specimens cover every canonical ID and every alias exactly once", () => {
  const canonical = ICON_IDS.filter((id) => !(id in ALIASES));
  const rendered = [...canonical, ...Object.keys(ALIASES)];
  assert.equal(new Set(rendered).size, rendered.length);
  assert.deepEqual(new Set(rendered), new Set([...ICON_IDS, ...Object.keys(ALIASES)]));
  assert.equal(inventory.icons, rendered.length);
  assert.equal(inventory.aliases, Object.keys(ALIASES).length);
});

test("citizen and wonder inventories include every production painter registry entry", () => {
  const citizens = Object.values(CITIZEN_ROWS).flat();
  assert.equal(new Set(citizens).size, citizens.length);
  assert.ok(citizens.every((kind) => CITIZEN_KINDS[kind]));
  assert.equal(inventory.citizenKinds, citizens.length);
  assert.equal(inventory.citizenRows, Object.keys(CITIZEN_ROWS).length);
  assert.equal(inventory.wonderMotifs, Object.values(WONDER_MOTIFS).flat().length);
  assert.equal(inventory.lodTiers, 4);
});

test("synthetic identity is explicit and U.S. real-place labels are absent", async () => {
  assert.equal(SYNTHETIC_NOTICE, "合成样例 / 非真实地点 / 不进入生产数据");
  const source = await readFile(new URL("../web/dev/gallery.js", import.meta.url), "utf8");
  for (const forbidden of ["Interstate", "FAA hub", "Great Lakes", "Johns Hopkins", "Statue of Liberty", "Fort Bragg", "Great Smoky Mountains", "Harbor City", "Fort Alpha", "name: \"Alpha\"", "name: \"Beta\""]) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
  assert.match(source, /great_lakes 绘制分支（合成内陆港）/);
  assert.match(source, /非中国分级/);
  assert.equal(source.includes("-nogrowth"), false);
});

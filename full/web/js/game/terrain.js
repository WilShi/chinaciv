// Terrain is derived from the production world.json arrays (water / relief / cover / elev).
// Yields are GAME values, not statistics: see docs/GAME_DESIGN.md §3.
export const TERRAIN = {
  ocean:    { id: "ocean",    name: "海洋", food: 1, prod: 0, gold: 1, move: Infinity, passable: false, water: true, defense: 0 },
  plains:   { id: "plains",   name: "平原", food: 2, prod: 0, gold: 0, move: 1, passable: true, water: false, defense: 0 },
  hills:    { id: "hills",    name: "丘陵", food: 1, prod: 1, gold: 0, move: 2, passable: true, water: false, defense: 0.25 },
  mountain: { id: "mountain", name: "山地", food: 0, prod: 2, gold: 0, move: 3, passable: true, water: false, defense: 0.5 },
  developed:{ id: "developed",name: "开发用地", food: 1, prod: 2, gold: 3, move: 1, passable: true, water: false, defense: 0.1 },
  cropland: { id: "cropland", name: "耕地", food: 3, prod: 0, gold: 0, move: 1, passable: true, water: false, defense: 0 },
  forest:   { id: "forest",   name: "森林", food: 1, prod: 1, gold: 0, move: 2, passable: true, water: false, defense: 0.25 },
  grassland:{ id: "grassland",name: "草地", food: 2, prod: 0, gold: 0, move: 1, passable: true, water: false, defense: 0 },
  wetland:  { id: "wetland",  name: "湿地", food: 1, prod: 0, gold: 0, move: 2, passable: true, water: false, defense: 0.1 },
  barren:   { id: "barren",   name: "裸地/雪冰", food: 0, prod: 0, gold: 0, move: 3, passable: true, water: false, defense: 0.3 },
  impassable:{ id: "impassable", name: "雪冰高原", food: 0, prod: 0, gold: 0, move: Infinity, passable: false, water: false, defense: 0 },
};
const COVER = { 9: "developed", 7: "cropland", 3: "forest", 5: "grassland", 4: "grassland", 8: "wetland", 13: "wetland", 14: "wetland", 10: "barren", 11: "barren" };

/** Returns the terrain id for cell i given the world arrays. */
export function terrainAt(world, i) {
  if (world.water[i]) return "ocean";
  if (world.cover?.[i] === 11 && (world.elev?.[i] ?? 0) > 4500) return "impassable";
  if ((world.elev?.[i] ?? 0) > 4500) return "impassable";
  const cover = world.cover?.[i] ?? 0;
  if (COVER[cover]) return COVER[cover];
  return world.relief?.[i] === 2 ? "mountain" : world.relief?.[i] === 1 ? "hills" : "plains";
}

export const HIGH_ELEVATION = 4500;

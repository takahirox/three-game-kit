/**
 * Landmarks scattered over the wilderness: ruined watchtowers, wayfarer camps, dune shrines, trapper
 * huts, standing stones and overgrown field plots. Everything is a pure function of (seed, cell) so any
 * runtime stamps identical blocks and rolls identical caches.
 */
import {
  AIR, BED, CHEST, COBBLESTONE, COBBLESTONE_SLAB, COOKFIRE, CRAFTING_TABLE, DIRT, FURNACE, GLASS, GLOWSTONE, GRASS, LADDER, LANTERN, LOG, MOSSY_COBBLESTONE, OAK_DOOR, OAK_FENCE, OAK_SLAB, PLANKS, SAND, SANDSTONE, SANDSTONE_SLAB, STONE_BRICKS, STONE_BRICK_SLAB, SUNGRAIN, TILLED_SOIL_WET, WAKE_IDOL, WATER, WOOL,
} from "./blocks.js";
import { hash2, hash3 } from "./noise.js";

export type StructureKind = "tower" | "camp" | "shrine" | "hut" | "stones" | "plot";

export interface Structure {
  readonly kind: StructureKind;
  readonly name: string;
  /** Centre column and the ground block level the structure stands on. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly cellX: number;
  readonly cellZ: number;
  /** World position of the cache chest, if this landmark holds one. */
  readonly chest: Readonly<{ x: number; y: number; z: number }> | null;
}

export interface LootStack { readonly key: string; readonly count: number; }

/** Landmarks are rolled once per cell of this many blocks; footprints never cross a cell border. */
export const STRUCTURE_CELL = 72;
const MARGIN = 8;

const NAMES: Readonly<Record<StructureKind, string>> = Object.freeze({
  tower: "Old Watchtower", camp: "Wayfarer Camp", shrine: "Dune Shrine", hut: "Trapper's Hut", stones: "Standing Stones", plot: "Overgrown Plot",
});
const RADIUS: Readonly<Record<StructureKind, number>> = Object.freeze({ tower: 2, camp: 3, shrine: 3, hut: 3, stones: 4, plot: 3 });
const CHEST_OFFSET: Readonly<Record<StructureKind, readonly [number, number, number] | null>> = Object.freeze({
  tower: [-1, 1, -1], camp: [2, 1, -2], shrine: [0, 2, 0], hut: [1, 1, -1], stones: [0, -1, 0], plot: null,
});

/** Biome ids as terrain.ts numbers them; kept local so this module stays free of a circular import. */
const OCEAN = 0, BEACH = 1, PLAINS = 2, FOREST = 3, BIRCH = 4, DESERT = 5, SNOWY = 6, MOUNTAINS = 7, RIVER = 8;

function kindFor(biome: number, roll: number): StructureKind | null {
  switch (biome) {
    case PLAINS: return roll < 0.3 ? "camp" : roll < 0.55 ? "plot" : roll < 0.8 ? "tower" : "stones";
    case FOREST: return roll < 0.4 ? "camp" : roll < 0.7 ? "hut" : "tower";
    case BIRCH: return roll < 0.4 ? "stones" : roll < 0.75 ? "camp" : "hut";
    case DESERT: return roll < 0.75 ? "shrine" : "camp";
    case SNOWY: return roll < 0.6 ? "hut" : roll < 0.8 ? "stones" : "tower";
    case MOUNTAINS: return roll < 0.5 ? "tower" : "stones";
    default: return null;
  }
}

/**
 * Rolls the landmark of a cell: a few candidate spots are tried and the first one on level, dry ground
 * wins. `column` is the terrain's height/biome lookup.
 */
export function planStructure(seed: number, cellX: number, cellZ: number, column: (x: number, z: number) => Readonly<{ height: number; biome: number }>, seaLevel: number, maximumHeight: number): Structure | null {
  if (hash2(cellX, cellZ, seed + 201) > 0.85) return null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const x = cellX * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 203) * (STRUCTURE_CELL - MARGIN * 2));
    const z = cellZ * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 205) * (STRUCTURE_CELL - MARGIN * 2));
    const centre = column(x, z);
    const kind = kindFor(centre.biome, hash3(cellX, attempt, cellZ, seed + 207));
    if (kind === null || centre.height <= seaLevel + 1 || centre.height + 12 >= maximumHeight) continue;
    const radius = RADIUS[kind];
    let level = true;
    for (let dz = -radius - 1; dz <= radius + 1 && level; dz += 1) for (let dx = -radius - 1; dx <= radius + 1; dx += 1) {
      const other = column(x + dx, z + dz);
      // Level enough to seat: a step of one inside the footprint, two around its skirt.
      const skirt = Math.abs(dx) > radius || Math.abs(dz) > radius;
      if (Math.abs(other.height - centre.height) > (skirt ? 2 : 1) || other.biome === OCEAN || other.biome === RIVER || other.biome === BEACH) { level = false; break; }
    }
    if (!level) continue;
    const offset = CHEST_OFFSET[kind];
    return Object.freeze({
      kind, name: NAMES[kind], x, y: centre.height, z, radius, cellX, cellZ,
      chest: offset === null ? null : Object.freeze({ x: x + offset[0], y: centre.height + offset[1], z: z + offset[2] }),
    });
  }
  return null;
}

type Put = (x: number, y: number, z: number, id: number) => void;

/**
 * Writes a landmark's blocks through `put` (which clips to the chunk being generated). `groundAt` is the
 * natural surface height of a column, used to seat the footprint on uneven ground.
 */
export function stampStructure(structure: Structure, seed: number, biome: number, groundAt: (x: number, z: number) => number, put: Put): void {
  const { x: ox, y: oy, z: oz, radius, kind } = structure;
  const at = (dx: number, dy: number, dz: number, id: number): void => put(ox + dx, oy + dy, oz + dz, id);
  const roll = (dx: number, dy: number, dz: number, salt: number): number => hash3(ox + dx, oy + dy, oz + dz, seed + salt);
  const turf = biome === DESERT ? SAND : GRASS;
  // Seat the footprint: fill dips up to the floor and shave bumps down to it.
  for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
    const ground = groundAt(ox + dx, oz + dz);
    for (let y = ground + 1; y <= oy; y += 1) put(ox + dx, y, oz + dz, y === oy ? turf : biome === DESERT ? SAND : DIRT);
    if (ground > oy) { put(ox + dx, oy, oz + dz, turf); for (let y = oy + 1; y <= ground + 1; y += 1) put(ox + dx, y, oz + dz, AIR); }
    else at(dx, 1, dz, AIR);
  }
  const masonry = (dx: number, dy: number, dz: number): number => { const r = roll(dx, dy, dz, 211); return r < 0.3 ? MOSSY_COBBLESTONE : r < 0.55 ? COBBLESTONE : STONE_BRICKS; };

  if (kind === "tower") {
    const top = 6 + Math.floor(hash2(ox, oz, seed + 213) * 2);
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
      at(dx, 0, dz, masonry(dx, 0, dz));
      const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      // The ladder's wall stands to full height; the rest of the rim has crumbled unevenly.
      const height = !wall ? 0 : dx === 0 && dz === 2 ? top : top - Math.floor(roll(dx, 0, dz, 215) * 3);
      for (let dy = 1; dy <= top + 1; dy += 1) at(dx, dy, dz, dy <= height ? masonry(dx, dy, dz) : AIR);
    }
    at(0, 1, -2, AIR); at(0, 2, -2, AIR);                       // doorway on the north side
    at(-2, 3, 0, AIR); at(2, 3, 0, AIR);                         // arrow slits
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) if (!(dx === 0 && dz === 1)) at(dx, 4, dz, OAK_SLAB + 1);
    for (let dy = 1; dy <= 5; dy += 1) at(0, dy, 1, LADDER + 2);
    at(-1, 1, -1, CHEST);
    at(1, 1, -1, LANTERN);
  } else if (kind === "camp") {
    // A cookfire in the middle, with stones to sit on round it.
    at(0, 0, 0, COBBLESTONE); at(0, 1, 0, COOKFIRE);
    at(1, 1, 0, COBBLESTONE_SLAB); at(-1, 1, 1, COBBLESTONE_SLAB); at(0, 1, -1, COBBLESTONE_SLAB);
    at(0, 1, 2, LOG); at(2, 1, 1, LOG);
    // A low awning over the bedroll.
    for (const [dx, dz] of [[-3, -3], [-1, -3], [-3, -1], [-1, -1]] as const) { at(dx, 1, dz, OAK_FENCE); at(dx, 2, dz, OAK_FENCE); }
    for (let dz = -3; dz <= -1; dz += 1) for (let dx = -3; dx <= -1; dx += 1) at(dx, 3, dz, WOOL);
    at(-2, 1, -2, BED);
    at(2, 1, -2, CHEST);
    at(3, 1, -2, CRAFTING_TABLE);
  } else if (kind === "shrine") {
    for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) {
      const rim = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      at(dx, 0, dz, SANDSTONE);
      at(dx, 1, dz, rim ? SANDSTONE_SLAB : SANDSTONE);
      for (let dy = 2; dy <= 5; dy += 1) at(dx, dy, dz, AIR);
    }
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
      const broken = roll(dx, 0, dz, 217) < 0.3;
      for (let dy = 2; dy <= (broken ? 3 : 4); dy += 1) at(dx, dy, dz, SANDSTONE);
      if (!broken) at(dx, 5, dz, SANDSTONE_SLAB);
    }
    at(0, 2, 0, CHEST);
    at(-2, 2, 0, LANTERN); at(2, 2, 0, LANTERN);
  } else if (kind === "hut") {
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
      const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      at(dx, 0, dz, PLANKS);
      for (let dy = 1; dy <= 3; dy += 1) at(dx, dy, dz, corner ? LOG : wall ? PLANKS : AIR);
    }
    // A shallow stepped roof with eaves.
    for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      at(dx, 4, dz, ring === 3 ? OAK_SLAB : PLANKS);
      if (ring <= 1) at(dx, 5, dz, OAK_SLAB);
    }
    at(0, 1, 2, OAK_DOOR); at(0, 2, 2, OAK_DOOR + 8);             // door in the south wall
    at(-2, 2, 0, GLASS); at(2, 2, 0, GLASS); at(0, 2, -2, GLASS);
    at(-1, 1, -1, BED);
    at(1, 1, -1, CHEST);
    at(1, 1, 0, FURNACE);
    at(-1, 1, 1, LANTERN);
  } else if (kind === "stones") {
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]] as const) {
      const height = 2 + Math.floor(roll(dx, 0, dz, 219) * 3);
      for (let dy = 1; dy <= height; dy += 1) at(dx, dy, dz, masonry(dx, dy, dz));
      if (roll(dx, 1, dz, 221) < 0.4) at(dx, height + 1, dz, STONE_BRICK_SLAB);
    }
    // Most rings keep a lumen stone at their heart; one in three keeps a wake idol, waiting to be fed.
    at(0, 0, 0, STONE_BRICKS); at(0, 1, 0, roll(0, 1, 0, 229) < 0.34 ? WAKE_IDOL : GLOWSTONE);
    at(0, -1, 0, CHEST);                                           // a cache buried under the lumen stone
  } else {
    for (let dz = -3; dz <= 3; dz += 1) for (let dx = -3; dx <= 3; dx += 1) {
      const rim = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      if (rim) { if (!(dx === 0 && dz === 3) && roll(dx, 1, dz, 223) > 0.12) at(dx, 1, dz, OAK_FENCE); continue; }
      if (dx === 0 && dz === 0) { at(0, 0, 0, WATER); continue; }
      at(dx, 0, dz, TILLED_SOIL_WET);
      const sown = roll(dx, 1, dz, 225);
      if (sown < 0.8) at(dx, 1, dz, SUNGRAIN + Math.min(3, Math.floor(roll(dx, 1, dz, 227) * 5)));
    }
  }
}

/** True for columns a tree must keep clear of. */
export function structureCovers(structure: Structure, x: number, z: number, margin = 4): boolean {
  return Math.abs(x - structure.x) <= structure.radius + margin && Math.abs(z - structure.z) <= structure.radius + margin;
}

type LootEntry = readonly [key: string, chance: number, minimum: number, maximum: number];
const LOOT: Readonly<Record<StructureKind, readonly LootEntry[]>> = Object.freeze({
  tower: [["iron_ingot", 0.75, 1, 4], ["coal", 0.8, 2, 6], ["torch", 0.8, 3, 8], ["bread", 0.6, 1, 3], ["ladder", 0.5, 3, 6], ["amber_shard", 0.4, 1, 3], ["iron_pickaxe", 0.2, 1, 1], ["stone_sword", 0.35, 1, 1], ["diamond", 0.12, 1, 1]],
  camp: [["bread", 0.8, 1, 3], ["dewberries", 0.7, 2, 6], ["torch", 0.7, 2, 6], ["stick", 0.6, 2, 6], ["cooked_shank", 0.45, 1, 2], ["sungrain_seeds", 0.6, 2, 5], ["hide", 0.4, 1, 3], ["stone_axe", 0.3, 1, 1], ["wooden_hoe", 0.25, 1, 1], ["string", 0.4, 1, 3]],
  shrine: [["gold_ingot", 0.85, 1, 4], ["amber_shard", 0.8, 2, 5], ["bread", 0.5, 1, 2], ["lantern", 0.5, 1, 2], ["diamond", 0.25, 1, 2], ["glowstone", 0.4, 1, 3], ["flint", 0.5, 1, 4]],
  hut: [["coal", 0.85, 3, 8], ["cooked_haunch", 0.6, 1, 3], ["hide", 0.6, 2, 4], ["iron_ingot", 0.45, 1, 3], ["lantern", 0.4, 1, 2], ["string", 0.5, 2, 4], ["feather", 0.5, 2, 5], ["iron_axe", 0.15, 1, 1], ["apple", 0.5, 1, 3]],
  stones: [["amber_shard", 0.9, 3, 6], ["gold_ingot", 0.6, 1, 3], ["glowstone", 0.5, 1, 2], ["diamond", 0.35, 1, 1], ["quill", 0.4, 1, 3]],
  plot: [],
});

/** The cache a landmark's chest holds the first time it is opened: 27 slots, mostly empty. */
export function structureLoot(structure: Structure, seed: number): readonly (LootStack | null)[] {
  const slots: (LootStack | null)[] = new Array<LootStack | null>(27).fill(null);
  LOOT[structure.kind].forEach(([key, chance, minimum, maximum], index) => {
    if (hash3(structure.x, index, structure.z, seed + 231) >= chance) return;
    const count = minimum + Math.floor(hash3(structure.x, index, structure.z, seed + 233) * (maximum - minimum + 1));
    let slot = Math.floor(hash3(structure.x, index, structure.z, seed + 235) * 27);
    while (slots[slot] !== null) slot = (slot + 1) % 27;
    slots[slot] = Object.freeze({ key, count });
  });
  return slots;
}

/** Every item key a cache can hold; lets the host verify the tables against the item registry. */
export const LOOT_KEYS: readonly string[] = Object.freeze([...new Set(Object.values(LOOT).flatMap((entries) => entries.map(([key]) => key)))]);

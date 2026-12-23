/**
 * Landmarks scattered over the wilderness: ruined watchtowers, wayfarer camps, dune shrines, trapper
 * huts, standing stones and overgrown field plots. Everything is a pure function of (seed, cell) so any
 * runtime stamps identical blocks and rolls identical caches.
 */
import {
  AIR, AMBER_ORE, BED, CHEST, COAL_ORE, COBBLESTONE, COBBLESTONE_SLAB, COOKFIRE, CRAFTING_TABLE, DIRT, DUSKSTONE, DUSK_BRICKS, FURNACE, GLASS, GLASS_PANE, GLOAM_TURF, GLOWSTONE, GRASS, GRAVEL, IRON_ORE, LADDER, LANTERN, LOG, MOSSY_COBBLESTONE, OAK_DOOR, OAK_FENCE, OAK_GATE, OAK_HATCH, OAK_SLAB, PLANKS, RUG, SAND, SANDSTONE, SANDSTONE_SLAB, SIGNPOST, STARBLOOM, STONE, STONE_BRICKS, STONE_BRICK_SLAB, SUNGRAIN, THATCH_SLAB, THATCH_STAIRS, TILLED_SOIL_WET, TRACK, WAKE_IDOL, WATER, WELLSTONE, WHETSTONE, WOOL,
} from "./blocks.js";
import { hash2, hash3 } from "./noise.js";

export type StructureKind = "tower" | "camp" | "shrine" | "hut" | "stones" | "plot" | "hamlet" | "delving" | "court" | "spire" | "barge";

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
/** A cell of open sea has a barge on its bed a little over half the time, where the water is at least this deep. */
const BARGE_CHANCE = 0.55;
const BARGE_DEPTH = 7;
const MARGIN = 8;

const NAMES: Readonly<Record<StructureKind, string>> = Object.freeze({
  tower: "Old Watchtower", camp: "Wayfarer Camp", shrine: "Dune Shrine", hut: "Trapper's Hut", stones: "Standing Stones", plot: "Overgrown Plot", hamlet: "Hamlet", delving: "Old Delving", court: "Quiet Court", spire: "Lodestar Spire", barge: "Sunken Barge",
});

/** A delving's gallery runs this many blocks east and west of the foot of its shaft. */
const DELVING_REACH = 8;
/** The share of cells with no other landmark that hold a delving. */
const DELVING_CHANCE = 0.9;
/** The lowest a delving's gallery floor goes: well clear of the lava that pools in the deep. */
const DELVING_FLOOR = 16;

/** The height of a delving's gallery floor: fourteen to twenty-two blocks under its headframe, where the ground allows. */
function delvingFloor(seed: number, x: number, y: number, z: number): number {
  return Math.max(DELVING_FLOOR, y - 14 - Math.floor(hash2(x, z, seed + 263) * 9));
}

/** A hamlet is far the widest landmark: a well, three cottages, a field and a fire, all within this many blocks of the well. */
const HAMLET_RADIUS = 9;
/** How far the ground of a hamlet site may rise or fall from the well's level. */
const HAMLET_ROLL = 4;
/** Where a hamlet's signpost stands, relative to its well: beside the path at the southern edge. */
export const HAMLET_SIGN: readonly [number, number] = Object.freeze([1, 8]) as readonly [number, number];
const NAME_HEADS = ["Amber", "Dew", "Moss", "Rush", "Thorn", "Ember", "Fen", "Pip", "Wil", "Stone", "Loper", "Tuft"] as const;
const NAME_TAILS = ["ford", "stead", "wick", "mere", "holt", "by", "field", "hollow", "well", "rest"] as const;

/** Every hamlet has a name of its own, the same on every visit. */
function hamletName(seed: number, x: number, z: number): string {
  const head = NAME_HEADS[Math.floor(hash2(x, z, seed + 245) * NAME_HEADS.length)]!;
  const tail = NAME_TAILS[Math.floor(hash2(x, z, seed + 247) * NAME_TAILS.length)]!;
  return `${head}${tail}`;
}
const RADIUS: Readonly<Record<StructureKind, number>> = Object.freeze({ tower: 2, camp: 3, shrine: 3, hut: 3, stones: 4, plot: 3, hamlet: 9, delving: DELVING_REACH + 1, court: 4, spire: 2, barge: 5 });
const CHEST_OFFSET: Readonly<Record<StructureKind, readonly [number, number, number] | null>> = Object.freeze({
  tower: [-1, 1, -1], camp: [2, 1, -2], shrine: [0, 2, 0], hut: [1, 1, -1], stones: [0, -1, 0], plot: null, hamlet: [-6, 1, -6], delving: [DELVING_REACH, 1, 0], court: [3, 1, -2], spire: [0, 1, -1], barge: [2, 1, 0],
});

/** The share of landmark cells that look for a hamlet site before anything else. */
const HAMLET_CHANCE = 0.6;

/** Biome ids as terrain.ts numbers them; kept local so this module stays free of a circular import. */
const OCEAN = 0, BEACH = 1, PLAINS = 2, FOREST = 3, BIRCH = 4, DESERT = 5, SNOWY = 6, MOUNTAINS = 7, RIVER = 8, GLOAM = 9;
/** The share of the Gloam's cells that hold something built. */
const GLOAM_CHANCE = 0.8;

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
  // The Gloam keeps its own landmarks, on whichever isle is level enough to carry them.
  if (column(cellX * STRUCTURE_CELL + STRUCTURE_CELL / 2, cellZ * STRUCTURE_CELL + STRUCTURE_CELL / 2).biome === GLOAM) {
    if (hash2(cellX, cellZ, seed + 281) >= GLOAM_CHANCE) return null;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const kind: StructureKind = hash3(cellX, attempt, cellZ, seed + 287) < 0.6 ? "court" : "spire";
      const radius = RADIUS[kind];
      const x = cellX * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 283) * (STRUCTURE_CELL - MARGIN * 2));
      const z = cellZ * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 285) * (STRUCTURE_CELL - MARGIN * 2));
      const centre = column(x, z);
      if (centre.biome !== GLOAM || centre.height < 8 || centre.height + 22 >= maximumHeight) continue;
      // The whole footprint and a skirt round it must be isle, and of one deck.
      let level = true;
      for (let dz = -radius - 2; dz <= radius + 2 && level; dz += 1) for (let dx = -radius - 2; dx <= radius + 2; dx += 1) if (Math.abs(column(x + dx, z + dz).height - centre.height) > 2) { level = false; break; }
      if (!level) continue;
      const offset = CHEST_OFFSET[kind]!;
      return Object.freeze({ kind, name: NAMES[kind], x, y: centre.height, z, radius, cellX, cellZ, chest: Object.freeze({ x: x + offset[0], y: centre.height + offset[1], z: z + offset[2] }) });
    }
    return null;
  }
  if (hash2(cellX, cellZ, seed + 201) > 0.85) {
    // A cell with nothing standing in it may still have something under it: an old delving, marked by its headframe.
    if (hash2(cellX, cellZ, seed + 261) >= DELVING_CHANCE) return null;
    const edge = DELVING_REACH + 3;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const x = cellX * STRUCTURE_CELL + edge + Math.floor(hash3(cellX, attempt, cellZ, seed + 265) * (STRUCTURE_CELL - edge * 2));
      const z = cellZ * STRUCTURE_CELL + edge + Math.floor(hash3(cellX, attempt, cellZ, seed + 267) * (STRUCTURE_CELL - edge * 2));
      const centre = column(x, z);
      if (centre.biome === OCEAN || centre.biome === RIVER || centre.biome === BEACH || centre.biome === DESERT || centre.biome === GLOAM || centre.height <= seaLevel + 2 || centre.height + 12 >= maximumHeight || centre.height - DELVING_FLOOR < 10) continue;
      // Only the headframe needs level ground; and no water over the gallery's ends.
      let level = true;
      for (let dz = -2; dz <= 2 && level; dz += 1) for (let dx = -2; dx <= 2; dx += 1) if (Math.abs(column(x + dx, z + dz).height - centre.height) > 2) { level = false; break; }
      for (const dx of [-DELVING_REACH, DELVING_REACH]) { const end = column(x + dx, z); if (end.biome === OCEAN || end.biome === RIVER || end.height <= seaLevel) level = false; }
      if (!level) continue;
      const offset = CHEST_OFFSET.delving!;
      return Object.freeze({ kind: "delving" as const, name: NAMES.delving, x, y: centre.height, z, radius: RADIUS.delving, cellX, cellZ, chest: Object.freeze({ x: x + offset[0], y: delvingFloor(seed, x, centre.height, z) + offset[1], z: z + offset[2] }) });
    }
    return null;
  }
  // Some cells try first for a hamlet, which wants a wide stretch of nearly level green country and seldom finds it.
  if (hash2(cellX, cellZ, seed + 241) < HAMLET_CHANCE) {
    const edge = HAMLET_RADIUS + 2;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const x = cellX * STRUCTURE_CELL + edge + Math.floor(hash3(cellX, attempt, cellZ, seed + 243) * (STRUCTURE_CELL - edge * 2));
      const z = cellZ * STRUCTURE_CELL + edge + Math.floor(hash3(cellX, attempt, cellZ, seed + 249) * (STRUCTURE_CELL - edge * 2));
      const centre = column(x, z);
      if ((centre.biome !== PLAINS && centre.biome !== BIRCH && centre.biome !== FOREST) || centre.height <= seaLevel + 1 || centre.height + 12 >= maximumHeight) continue;
      let level = true;
      // Sampled every other column: the ground may roll gently, since each building is seated on its own level.
      for (let dz = -HAMLET_RADIUS - 1; dz <= HAMLET_RADIUS + 1 && level; dz += 2) for (let dx = -HAMLET_RADIUS - 1; dx <= HAMLET_RADIUS + 1; dx += 2) {
        const other = column(x + dx, z + dz);
        if (Math.abs(other.height - centre.height) > HAMLET_ROLL || other.biome === OCEAN || other.biome === RIVER || other.biome === BEACH) { level = false; break; }
      }
      if (!level) continue;
      // The chest stands on the floor of the north-west cottage, which is seated at the height of its own middle.
      const offset = CHEST_OFFSET.hamlet!;
      return Object.freeze({ kind: "hamlet" as const, name: hamletName(seed, x, z), x, y: centre.height, z, radius: HAMLET_RADIUS, cellX, cellZ, chest: Object.freeze({ x: x + offset[0], y: column(x - 5, z - 5).height + offset[1], z: z + offset[2] }) });
    }
  }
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
  // Nothing ashore; but a cell of open sea may have something lying on its bed.
  if (hash2(cellX, cellZ, seed + 301) < BARGE_CHANCE) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const x = cellX * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 303) * (STRUCTURE_CELL - MARGIN * 2));
      const z = cellZ * STRUCTURE_CELL + MARGIN + Math.floor(hash3(cellX, attempt, cellZ, seed + 305) * (STRUCTURE_CELL - MARGIN * 2));
      const centre = column(x, z);
      if (centre.biome !== OCEAN || centre.height > seaLevel - BARGE_DEPTH || centre.height < 24) continue;
      const along = bargeAlongX(seed, x, z);
      let level = true;
      for (let b = -2; b <= 2 && level; b += 1) for (let a = -5; a <= 5; a += 1) {
        const other = column(x + (along ? a : b), z + (along ? b : a));
        if (other.biome !== OCEAN || Math.abs(other.height - centre.height) > 2) { level = false; break; }
      }
      if (!level) continue;
      const offset = CHEST_OFFSET.barge!;
      return Object.freeze({ kind: "barge" as const, name: NAMES.barge, x, y: centre.height, z, radius: RADIUS.barge, cellX, cellZ, chest: Object.freeze({ x: x + (along ? offset[0] : offset[2]), y: centre.height + offset[1], z: z + (along ? offset[2] : offset[0]) }) });
    }
  }
  return null;
}

/** Which way a sunken barge lies: bow to the east, or bow to the south. */
function bargeAlongX(seed: number, x: number, z: number): boolean { return hash2(x, z, seed + 307) < 0.5; }

/**
 * A flat-bottomed barge on the sea bed, settled into the silt: a plank floor pointed at both ends, low sides
 * with strakes missing, a snapped mast, and under a scrap of deck at the stern its strongbox and a lumen
 * block that still burns, which is how it is found from the surface. Nothing is cleared: the water stays.
 */
function stampBarge(structure: Structure, seed: number, groundAt: (x: number, z: number) => number, put: Put): void {
  const { x: ox, y: oy, z: oz } = structure;
  const along = bargeAlongX(seed, ox, oz);
  const at = (a: number, dy: number, b: number, id: number): void => put(ox + (along ? a : b), oy + dy, oz + (along ? b : a), id);
  const roll = (a: number, b: number, salt: number): number => hash3(ox + a, oy, oz + b, seed + salt);
  for (let a = -4; a <= 4; a += 1) for (let b = -1; b <= 1; b += 1) {
    if (Math.abs(a) === 4 && b !== 0) continue;
    // Silt has drifted in under the hull wherever the bed dips away from it.
    const ground = groundAt(ox + (along ? a : b), oz + (along ? b : a));
    for (let y = ground + 1; y < oy; y += 1) put(ox + (along ? a : b), y, oz + (along ? b : a), GRAVEL);
    // The floor, with a board gone here and there (never under the strongbox or the lamp).
    if (roll(a, b, 311) >= 0.12 || (b === 0 && a >= 2)) at(a, 0, b, PLANKS);
    if (b !== 0 && Math.abs(a) <= 3 && roll(a, b, 313) < 0.72) at(a, 1, b, PLANKS);
  }
  at(-4, 1, 0, LOG); at(4, 1, 0, LOG);
  // The mast went by the board: a stump, and the rest of it lying off to one side.
  at(-1, 1, 0, LOG); at(-1, 2, 0, LOG);
  if (roll(0, 0, 315) < 0.6) at(-1, 3, 0, OAK_FENCE);
  for (let a = -3; a <= 0; a += 1) { const ground = groundAt(ox + (along ? a : 3), oz + (along ? 3 : a)); if (ground <= oy + 1) put(ox + (along ? a : 3), ground + 1, oz + (along ? 3 : a), LOG); }
  // The stern: a scrap of deck over the strongbox and the lamp.
  for (let a = 2; a <= 3; a += 1) for (let b = -1; b <= 1; b += 1) { at(a, 1, b, b === 0 ? (a === 2 ? CHEST : GLOWSTONE) : PLANKS); if (roll(a, b, 317) < 0.8) at(a, 2, b, OAK_SLAB); }
}

type Put = (x: number, y: number, z: number, id: number) => void;

/**
 * Writes a landmark's blocks through `put` (which clips to the chunk being generated). `groundAt` is the
 * natural surface height of a column, used to seat the footprint on uneven ground.
 */
export function stampStructure(structure: Structure, seed: number, biome: number, groundAt: (x: number, z: number) => number, put: Put): void {
  if (structure.kind === "hamlet") { stampHamlet(structure, seed, groundAt, put); return; }
  if (structure.kind === "delving") { stampDelving(structure, seed, biome, groundAt, put); return; }
  if (structure.kind === "court" || structure.kind === "spire") { stampGloam(structure, seed, groundAt, put); return; }
  if (structure.kind === "barge") { stampBarge(structure, seed, groundAt, put); return; }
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

/**
 * The Gloam's landmarks, in dusk brick. A quiet court is a paved square with broken columns round a well that has
 * run dry: its ring of wellstones is whole, and wants only water and amber to be a stillpool again. A lodestar
 * spire is a thin tower with a lumen stone at its head, to steer by from other isles.
 */
function stampGloam(structure: Structure, seed: number, groundAt: (x: number, z: number) => number, put: Put): void {
  const { x: ox, y: oy, z: oz, radius, kind } = structure;
  const at = (dx: number, dy: number, dz: number, id: number): void => put(ox + dx, oy + dy, oz + dz, id);
  const roll = (dx: number, dy: number, dz: number, salt: number): number => hash3(ox + dx, oy + dy, oz + dz, seed + salt);
  // Seat the footprint on the isle: fill dips with duskstone, shave bumps, and clear the air over it.
  for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
    const ground = groundAt(ox + dx, oz + dz);
    for (let y = Math.max(1, ground + 1); y < oy; y += 1) put(ox + dx, y, oz + dz, DUSKSTONE);
    for (let y = oy + 1; y <= Math.max(ground, oy) + 2; y += 1) put(ox + dx, y, oz + dz, AIR);
  }
  if (kind === "court") {
    // Paving, with the turf come back through it here and there.
    for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) {
      const rim = Math.abs(dx) === 4 || Math.abs(dz) === 4;
      at(dx, 0, dz, roll(dx, 0, dz, 291) < (rim ? 0.45 : 0.12) ? GLOAM_TURF : DUSK_BRICKS);
      if (rim && roll(dx, 1, dz, 293) < 0.12) at(dx, 1, dz, STARBLOOM);
    }
    // The dry well: a whole ring, and an empty basin one block deep.
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dz === 0) { at(0, 0, 0, AIR); at(0, -1, 0, DUSK_BRICKS); }
      else at(dx, 0, dz, WELLSTONE);
    }
    // Eight columns round it, no two broken at the same height; the two on the north side still carry their lintel.
    for (const [dx, dz] of [[-3, -3], [0, -3], [3, -3], [-3, 0], [3, 0], [-3, 3], [0, 3], [3, 3]] as const) {
      const lintel = dz === -3 && dx <= 0;
      const height = lintel ? 4 : 1 + Math.floor(roll(dx, 0, dz, 295) * 4);
      for (let dy = 1; dy <= height; dy += 1) at(dx, dy, dz, DUSK_BRICKS);
    }
    for (let dx = -3; dx <= 0; dx += 1) at(dx, 5, -3, DUSK_BRICKS);
    at(3, 1, -2, CHEST);
    at(-2, 1, 3, LANTERN);
  } else {
    // A stepped foot, a shaft one block thick banded with wellstone, and the lodestar.
    const top = 13 + Math.floor(hash2(ox, oz, seed + 297) * 5);
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      at(dx, 0, dz, DUSK_BRICKS);
      if (ring === 1 && !(dx === 0 && dz === -1)) { at(dx, 1, dz, DUSK_BRICKS); if (dx === 0 || dz === 0) at(dx, 2, dz, DUSK_BRICKS); }
    }
    for (let dy = 1; dy <= top; dy += 1) at(0, dy, 0, dy % 5 === 0 ? WELLSTONE : DUSK_BRICKS);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) at(dx, top, dz, DUSK_BRICKS);
    at(0, top + 1, 0, GLOWSTONE);
    // The cache sits in the niche on the north side of the foot.
    at(0, 1, -1, CHEST);
  }
}

/**
 * An old delving: a little headframe over a hatch, a ladder down a lined shaft, and at its foot a timbered gallery
 * with a line of track from one working face to the other and a chest by the eastern one.
 */
function stampDelving(structure: Structure, seed: number, biome: number, groundAt: (x: number, z: number) => number, put: Put): void {
  const { x: ox, y: oy, z: oz } = structure;
  const floor = delvingFloor(seed, ox, oy, oz);
  const set = (dx: number, y: number, dz: number, id: number): void => put(ox + dx, y, oz + dz, id);
  const roll = (dx: number, y: number, dz: number, salt: number): number => hash3(ox + dx, y, oz + dz, seed + salt);
  const masonry = (dx: number, y: number, dz: number): number => roll(dx, y, dz, 269) < 0.35 ? MOSSY_COBBLESTONE : COBBLESTONE;
  const turf = biome === SNOWY ? DIRT : GRASS;
  // Seat the headframe's patch of ground.
  for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
    const ground = groundAt(ox + dx, oz + dz);
    for (let y = ground + 1; y <= oy; y += 1) set(dx, y, dz, y === oy ? turf : DIRT);
    if (ground > oy) { set(dx, oy, dz, turf); for (let y = oy + 1; y <= ground + 1; y += 1) set(dx, y, dz, AIR); }
    else set(dx, oy + 1, dz, AIR);
  }
  // The gallery: three wide and three high, its floor made good and its line of track down the middle.
  for (let dx = -DELVING_REACH; dx <= DELVING_REACH; dx += 1) for (let dz = -2; dz <= 0; dz += 1) {
    set(dx, floor, dz, roll(dx, floor, dz, 271) < 0.3 ? COBBLESTONE : STONE);
    for (let dy = 1; dy <= 3; dy += 1) set(dx, floor + dy, dz, AIR);
    if (dz === -1) set(dx, floor + 1, dz, TRACK);
  }
  // Timber frames hold the roof up: a post either side and a beam across.
  for (const dx of [-6, -2, 2, 6]) {
    for (const dz of [-2, 0]) { set(dx, floor + 1, dz, OAK_FENCE); set(dx, floor + 2, dz, OAK_FENCE); }
    for (let dz = -2; dz <= 0; dz += 1) set(dx, floor + 3, dz, PLANKS);
  }
  set(-4, floor + 1, 0, LANTERN); set(4, floor + 1, 0, LANTERN);
  // The working faces at either end still show what was being dug for.
  for (const dx of [-DELVING_REACH - 1, DELVING_REACH + 1]) for (let dz = -2; dz <= 0; dz += 1) for (let dy = 1; dy <= 3; dy += 1) {
    const r = roll(dx, floor + dy, dz, 273);
    set(dx, floor + dy, dz, r < 0.3 ? IRON_ORE : r < 0.6 ? COAL_ORE : r < 0.68 ? AMBER_ORE : STONE);
  }
  set(DELVING_REACH, floor + 1, 0, CHEST);
  // The shaft: a ladder on a lined wall from the gallery's south side up to the hatch.
  for (let y = floor + 1; y <= oy; y += 1) {
    set(0, y, 1, masonry(0, y, 1));
    if (y > floor + 3) for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]] as const) set(dx, y, dz, masonry(dx, y, dz));
    set(0, y, 0, LADDER + 2);
  }
  // The headframe: a stone kerb round the mouth, four posts, a plank roof with a lantern on it, and the hatch.
  for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (dx !== 0 || dz !== 0) set(dx, oy, dz, masonry(dx, oy, dz));
    if (dx !== 0 && dz !== 0) { set(dx, oy + 1, dz, OAK_FENCE); set(dx, oy + 2, dz, OAK_FENCE); }
    set(dx, oy + 3, dz, PLANKS);
  }
  set(0, oy + 4, 0, LANTERN);
  set(0, oy + 1, 0, OAK_HATCH);
}

/**
 * A hamlet follows the lie of the land instead of flattening it: each building levels only its own patch at the
 * height of its middle, the ground a step outside eases toward it, and the gravel ways run over whatever lies between.
 */
function stampHamlet(structure: Structure, seed: number, groundAt: (x: number, z: number) => number, put: Put): void {
  const { x: ox, z: oz, radius } = structure;
  const roll = (dx: number, dz: number, salt: number): number => hash3(ox + dx, salt, oz + dz, seed + 251);
  /** Surface heights after seating, by column; a column not listed keeps its natural height. */
  const surface = new Map<string, number>();
  const seated = new Set<string>();
  const top = (dx: number, dz: number): number => surface.get(`${dx},${dz}`) ?? groundAt(ox + dx, oz + dz);
  const set = (dx: number, y: number, dz: number, id: number): void => put(ox + dx, y, oz + dz, id);
  const reshape = (dx: number, dz: number, target: number): void => {
    const ground = top(dx, dz);
    for (let y = ground + 1; y <= target; y += 1) set(dx, y, dz, y === target ? GRASS : DIRT);
    if (ground > target) { set(dx, target, dz, GRASS); for (let y = target + 1; y <= ground + 1; y += 1) set(dx, y, dz, AIR); }
    else set(dx, target + 1, dz, AIR);
    surface.set(`${dx},${dz}`, target);
  };
  /** Levels the square of ground within `half` of (cx, cz) at the height of its middle and eases the ring outside it; returns that height. */
  const seat = (cx: number, cz: number, half: number): number => {
    const level = groundAt(ox + cx, oz + cz);
    for (let dz = -half - 1; dz <= half + 1; dz += 1) for (let dx = -half - 1; dx <= half + 1; dx += 1) {
      const key = `${cx + dx},${cz + dz}`;
      if (Math.abs(dx) <= half && Math.abs(dz) <= half) { reshape(cx + dx, cz + dz, level); seated.add(key); }
      else if (!seated.has(key)) reshape(cx + dx, cz + dz, Math.max(level - 1, Math.min(level + 1, top(cx + dx, cz + dz))));
    }
    return level;
  };
  const pave = (dx: number, dz: number): void => { const y = top(dx, dz); set(dx, y, dz, roll(dx, dz, 1) < 0.25 ? COBBLESTONE : GRAVEL); set(dx, y + 1, dz, AIR); };
  const post = (dx: number, dz: number): void => { const y = top(dx, dz); set(dx, y + 1, dz, OAK_FENCE); set(dx, y + 2, dz, OAK_FENCE); set(dx, y + 3, dz, LANTERN); };

  // Three cottages, each five by five under a pitched thatch roof, with its door toward the east-west way.
  const cottage = (cx: number, cz: number, doorSouth: boolean): number => {
    const level = seat(cx, cz, 3);
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
      const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      set(cx + dx, level, cz + dz, PLANKS);
      // A footing of cobbles under the walls, in case the ground falls away beside them.
      if (wall) set(cx + dx, level - 1, cz + dz, COBBLESTONE);
      for (let dy = 1; dy <= 3; dy += 1) set(cx + dx, level + dy, cz + dz, corner ? LOG : wall ? PLANKS : AIR);
      for (let dy = 4; dy <= 6; dy += 1) set(cx + dx, level + dy, cz + dz, AIR);
    }
    const front = doorSouth ? 2 : -2;
    set(cx, level + 1, cz + front, OAK_DOOR + (doorSouth ? 0 : 2)); set(cx, level + 2, cz + front, OAK_DOOR + (doorSouth ? 0 : 2) + 8);
    set(cx - 2, level + 2, cz, GLASS_PANE); set(cx + 2, level + 2, cz, GLASS_PANE); set(cx, level + 2, cz - front, GLASS_PANE);
    // The roof's ridge runs east and west; stairs climb to it from both eaves, and planks fill the gables.
    for (let dx = -3; dx <= 3; dx += 1) {
      for (let rise = 0; rise < 3; rise += 1) { set(cx + dx, level + 3 + rise, cz - 3 + rise, THATCH_STAIRS + 2); set(cx + dx, level + 3 + rise, cz + 3 - rise, THATCH_STAIRS); }
      set(cx + dx, level + 6, cz, THATCH_SLAB);
    }
    for (const gable of [-2, 2]) { for (let dz = -1; dz <= 1; dz += 1) set(cx + gable, level + 4, cz + dz, PLANKS); set(cx + gable, level + 5, cz, PLANKS); }
    return level;
  };
  // Inside: a bed each; the first keeps the hamlet's chest, the second a furnace and workbench, the third a whetstone.
  const first = cottage(-5, -5, true);
  set(-6, first + 1, -6, CHEST); set(-4, first + 1, -6, BED); set(-5, first + 1, -5, RUG + 1); set(-6, first + 1, -4, LANTERN);
  const second = cottage(5, -5, true);
  set(4, second + 1, -6, FURNACE); set(5, second + 1, -6, CRAFTING_TABLE); set(6, second + 1, -6, BED); set(5, second + 1, -5, RUG + 6); set(4, second + 1, -4, LANTERN);
  const third = cottage(-5, 5, false);
  set(-6, third + 1, 6, BED); set(-4, third + 1, 6, WHETSTONE); set(-5, third + 1, 5, RUG + 4); set(-4, third + 1, 4, LANTERN);

  // The field: sungrain round a water hole, fenced, with a gate toward the well.
  const field = seat(5, 5, 2);
  for (let dz = 3; dz <= 7; dz += 1) for (let dx = 3; dx <= 7; dx += 1) {
    const rim = dx === 3 || dx === 7 || dz === 3 || dz === 7;
    if (rim) { set(dx, field + 1, dz, dx === 5 && dz === 3 ? OAK_GATE : OAK_FENCE); continue; }
    if (dx === 5 && dz === 5) { set(dx, field, dz, WATER); continue; }
    set(dx, field, dz, TILLED_SOIL_WET);
    set(dx, field + 1, dz, SUNGRAIN + Math.min(3, 1 + Math.floor(roll(dx, dz, 2) * 3)));
  }

  // The well: a stone ring round two blocks of water, under a little thatch roof on four posts.
  const well = seat(0, 0, 1);
  for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (dx === 0 && dz === 0) { set(0, well, 0, WATER); set(0, well - 1, 0, WATER); set(0, well - 2, 0, COBBLESTONE); continue; }
    set(dx, well - 1, dz, COBBLESTONE); set(dx, well, dz, COBBLESTONE); set(dx, well + 1, dz, roll(dx, dz, 3) < 0.4 ? MOSSY_COBBLESTONE : COBBLESTONE);
    if (dx !== 0 && dz !== 0) { set(dx, well + 2, dz, OAK_FENCE); set(dx, well + 3, dz, OAK_FENCE); }
  }
  for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) set(dx, well + 4, dz, THATCH_SLAB);

  // Two gravel ways cross at the well and run out to the edges, with a spur to each door and to the gate.
  for (let d = -radius; d <= radius; d += 1) if (Math.abs(d) > 1) { pave(d, 0); pave(0, d); }
  for (const [x, from, to] of [[-5, -2, -1], [5, -2, -1], [-5, 1, 2], [5, 1, 2]] as const) for (let z = from; z <= to; z += 1) pave(x, z);

  // A cookfire with two seats, lantern posts by the ways, and a signpost at the southern end.
  { const y = top(2, 2); set(2, y, 2, COBBLESTONE); set(2, y + 1, 2, COOKFIRE); set(1, top(1, 2) + 1, 2, COBBLESTONE_SLAB); set(2, top(2, 1) + 1, 1, COBBLESTONE_SLAB); }
  for (const [dx, dz] of [[1, -8], [-1, 7], [8, 1], [-8, -1]] as const) post(dx, dz);
  set(HAMLET_SIGN[0], top(HAMLET_SIGN[0], HAMLET_SIGN[1]) + 1, HAMLET_SIGN[1], SIGNPOST);
}

/** True for columns a tree must keep clear of. */
export function structureCovers(structure: Structure, x: number, z: number, margin = 4): boolean {
  // A delving shows above ground only as its headframe.
  const radius = structure.kind === "delving" ? 2 : structure.radius;
  return Math.abs(x - structure.x) <= radius + margin && Math.abs(z - structure.z) <= radius + margin;
}

type LootEntry = readonly [key: string, chance: number, minimum: number, maximum: number];
const LOOT: Readonly<Record<StructureKind, readonly LootEntry[]>> = Object.freeze({
  tower: [["iron_ingot", 0.75, 1, 4], ["coal", 0.8, 2, 6], ["torch", 0.8, 3, 8], ["bread", 0.6, 1, 3], ["ladder", 0.5, 3, 6], ["amber_shard", 0.4, 1, 3], ["iron_pickaxe", 0.2, 1, 1], ["stone_sword", 0.35, 1, 1], ["diamond", 0.12, 1, 1]],
  camp: [["bread", 0.8, 1, 3], ["dewberries", 0.7, 2, 6], ["torch", 0.7, 2, 6], ["stick", 0.6, 2, 6], ["cooked_shank", 0.45, 1, 2], ["sungrain_seeds", 0.6, 2, 5], ["hide", 0.4, 1, 3], ["stone_axe", 0.3, 1, 1], ["wooden_hoe", 0.25, 1, 1], ["string", 0.4, 1, 3]],
  shrine: [["gold_ingot", 0.85, 1, 4], ["amber_shard", 0.8, 2, 5], ["bread", 0.5, 1, 2], ["lantern", 0.5, 1, 2], ["diamond", 0.25, 1, 2], ["glowstone", 0.4, 1, 3], ["flint", 0.5, 1, 4]],
  hut: [["coal", 0.85, 3, 8], ["cooked_haunch", 0.6, 1, 3], ["hide", 0.6, 2, 4], ["iron_ingot", 0.45, 1, 3], ["lantern", 0.4, 1, 2], ["string", 0.5, 2, 4], ["feather", 0.5, 2, 5], ["iron_axe", 0.15, 1, 1], ["apple", 0.5, 1, 3]],
  stones: [["amber_shard", 0.9, 3, 6], ["gold_ingot", 0.6, 1, 3], ["glowstone", 0.5, 1, 2], ["diamond", 0.35, 1, 1], ["quill", 0.4, 1, 3]],
  plot: [],
  court: [["amber_shard", 0.9, 2, 5], ["glowpear", 0.8, 2, 5], ["drift_silk", 0.75, 2, 4], ["water_bucket", 0.6, 1, 1], ["starbloom", 0.6, 2, 4], ["wellstone", 0.5, 2, 6], ["lantern", 0.4, 1, 2], ["diamond", 0.25, 1, 2], ["driftwing", 0.2, 1, 1]],
  barge: [["iron_ingot", 0.8, 2, 6], ["gold_ingot", 0.6, 1, 4], ["amber_shard", 0.6, 2, 5], ["string", 0.7, 2, 6], ["glowstone", 0.5, 1, 3], ["bucket", 0.45, 1, 1], ["angling_rod", 0.35, 1, 1], ["deepbreath_tonic", 0.5, 1, 2], ["diamond", 0.3, 1, 2], ["chart", 0.25, 1, 1]],
  spire: [["amber_shard", 0.8, 2, 4], ["gold_ingot", 0.65, 1, 4], ["glowstone", 0.55, 1, 3], ["drift_silk", 0.5, 1, 3], ["iron_ingot", 0.5, 2, 5], ["glowpear", 0.5, 1, 3], ["diamond", 0.35, 1, 2]],
  delving: [["track", 0.9, 8, 24], ["trundle", 0.6, 1, 1], ["coal", 0.9, 4, 12], ["torch", 0.8, 4, 12], ["iron_ingot", 0.6, 1, 4], ["bread", 0.6, 1, 3], ["amber_shard", 0.45, 1, 3], ["sporekeg", 0.4, 1, 2], ["lantern", 0.4, 1, 2], ["drive_track", 0.35, 2, 6], ["iron_pickaxe", 0.2, 1, 1]],
  hamlet: [["bread", 0.9, 2, 5], ["apple", 0.8, 2, 5], ["sungrain_seeds", 0.7, 3, 8], ["cooked_rib", 0.5, 1, 3], ["white_wool", 0.6, 2, 5], ["thatch", 0.6, 4, 10], ["lantern", 0.5, 1, 2], ["signpost", 0.4, 1, 3], ["shears", 0.35, 1, 1], ["riding_pad", 0.3, 1, 1], ["chime", 0.3, 1, 2], ["iron_ingot", 0.4, 1, 3], ["amber_shard", 0.4, 1, 3], ["mulch", 0.5, 2, 6]],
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

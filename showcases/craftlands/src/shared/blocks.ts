/**
 * Block registry for Craftlands. Ids are stable Uint8 values stored in chunk arrays and saves.
 * This module is authority-neutral: no DOM, no Three.js, so a server can host the same rules.
 */
export const AIR = 0;
export const STONE = 1;
export const GRASS = 2;
export const DIRT = 3;
export const COBBLESTONE = 4;
export const PLANKS = 5;
export const BEDROCK = 6;
export const WATER = 7;
export const LAVA = 8;
export const SAND = 9;
export const GRAVEL = 10;
export const GOLD_ORE = 11;
export const IRON_ORE = 12;
export const COAL_ORE = 13;
export const LOG = 14;
export const LEAVES = 15;
export const GLASS = 16;
export const DIAMOND_ORE = 17;
export const CRAFTING_TABLE = 18;
export const FURNACE = 19;
export const FURNACE_LIT = 20;
export const TORCH = 21;
export const SNOW = 22;
export const SANDSTONE = 23;
export const BRICKS = 24;
export const STONE_BRICKS = 25;
export const OBSIDIAN = 26;
export const TALL_GRASS = 27;
export const DANDELION = 28;
export const POPPY = 29;
export const WOOL = 30;
export const MOSSY_COBBLESTONE = 31;
export const CACTUS = 32;
export const DEAD_BUSH = 33;
export const BIRCH_LOG = 34;
export const BIRCH_LEAVES = 35;
export const GLOWSTONE = 36;
export const BOOKSHELF = 37;
export const ICE = 38;
export const CLAY = 39;
export const SAPLING = 40;
export const CHEST = 41;
export const BED = 42;
export const SNOW_LAYER = 43;
// Shaped building blocks keep one id per orientation so a chunk stays a plain Uint8 array.
export const OAK_SLAB = 44;
export const COBBLESTONE_SLAB = 46;
export const STONE_BRICK_SLAB = 48;
export const SANDSTONE_SLAB = 50;
/** Stairs: base id + facing (0 north, 1 east, 2 south, 3 west); the tall half lies toward the facing. */
export const OAK_STAIRS = 52;
export const COBBLESTONE_STAIRS = 56;
export const STONE_BRICK_STAIRS = 60;
/** Doors: base id + facing + 4 when open + 8 for the upper half. */
export const OAK_DOOR = 64;
export const OAK_FENCE = 80;
/** Ladders: base id + facing, where the facing points at the wall the ladder hangs on. */
export const LADDER = 81;
export const TILLED_SOIL = 85;
export const TILLED_SOIL_WET = 86;
/** Sungrain: base id + growth stage 0–3. */
export const SUNGRAIN = 87;
export const DEWBERRY_BUSH = 91;
export const DEWBERRY_BUSH_RIPE = 92;
export const LANTERN = 93;
/** Flowing water, levels 1–7 (ids 94–100), and flowing lava, levels 1–3 (ids 101–103). */
export const WATER_FLOW = 94;
export const LAVA_FLOW = 101;
export const PINE_LOG = 104;
export const PINE_LEAVES = 105;
export const BASALT = 106;
export const BASALT_BRICKS = 107;
export const AMBER_ORE = 108;
export const EMBERCAP = 109;
export const WHETSTONE = 110;
export const SPOREKEG = 111;
export const RUSHES = 112;
export const RUSH_STALK = 113;
export const THATCH = 114;
// Amberwork: thread carries a signal from a lever or a tread plate to lamps, doors and kegs. Each part's lit twin is the next id.
export const AMBER_THREAD = 123;
export const AMBER_THREAD_LIT = 124;
export const LEVER = 125;
export const LEVER_ON = 126;
export const TREAD_PLATE = 127;
export const TREAD_PLATE_DOWN = 128;
export const GLOWLAMP = 129;
export const GLOWLAMP_LIT = 130;
/** A carved basalt idol: fed amber, it wakes as a stonewake. */
export const WAKE_IDOL = 131;
/** Signposts: base id + 1 when the board runs north–south (read from east and west) rather than east–west. */
export const SIGNPOST = 132;
/** Gates: base id + 1 when the bar runs north–south + 2 when open. */
export const OAK_GATE = 134;
/** Hatches: base id + facing (the edge the leaf is hinged on) + 4 when open + 8 when set in the top of the cell. */
export const OAK_HATCH = 138;
/** Rugs: white, then one per dye in the order of DYES. */
export const RUG = 154;
export const GLASS_PANE = 163;
/** More slabs (base id + 1 for the top half) and stairs (base id + facing). */
export const BRICK_SLAB = 164;
export const BASALT_BRICK_SLAB = 166;
export const THATCH_SLAB = 168;
export const BRICK_STAIRS = 170;
export const BASALT_BRICK_STAIRS = 174;
export const SANDSTONE_STAIRS = 178;
export const THATCH_STAIRS = 182;
export const COOKFIRE = 186;
export const CHIME = 187;
/** Shunts: twelve ids from here — six directions drawn in, then the same six thrust out. */
export const SHUNT = 188;
/** A shunt's arm, standing in the cell before a thrust-out shunt: six ids, one a direction. */
export const SHUNT_ARM = 200;
/** Relays: eight ids from here — four facings, each dark then lit. A relay takes a signal at its back and gives it on at its front. */
export const RELAY = 206;
/** Contraries: eight ids laid out like relays. A contrary gives a signal exactly when it is not being given one. */
export const CONTRARY = 214;
/** The Gloam: the rock and turf of its drifting isles, its lit trees and flowers, and the stones and still water of the way there. */
export const DUSKSTONE = 234;
export const GLOAM_TURF = 235;
export const GLOWBOUGH_LOG = 236;
export const GLOWBOUGH_LEAVES = 237;
export const WELLSTONE = 238;
export const STILLPOOL = 239;
export const WISPGRASS = 240;
export const STARBLOOM = 241;
export const DUSK_BRICKS = 242;
export const GLOWBOUGH_PLANKS = 243;
/** A caged star: cold until amber kindles it high over the Gloam, then the lamp that holds that realm's morning. */
export const DAYSTAR = 244;
export const DAYSTAR_LIT = 245;
/**
 * Ribbonweed grows under water and its cell stays full of it: the block counts as a water source for flow,
 * swimming and the look of the water round it, while being a plant that can be seen, struck and gathered.
 */
export const RIBBONWEED = 246;
export const PEAT = 247;
export const FLOATLEAF = 248;
export const GLOWJAR = 249;
/** A skep: a straw hive. Empty of comb, and brimming with it. */
export const SKEP = 250;
export const SKEP_FULL = 251;
/** A hanging: cloth stretched on a wall, to be painted. Which wall is read from its neighbours, so it wants only the one id. */
export const HANGING = 252;
/** A taper: comb wax round a string. A smaller light than a torch, stood or stuck to a wall the same way. */
export const TAPER = 253;
/** Chutes: five ids — one that empties straight down, then one for each side it can empty out of. */
export const CHUTE = 229;
/** Which way a chute empties, as a step to the next cell; null for anything else. */
export function chuteWay(id: number): readonly [number, number, number] | null {
  if (id < CHUTE || id > CHUTE + 4) return null;
  if (id === CHUTE) return [0, -1, 0];
  const [dx, dz] = FACING_OFFSET[id - CHUTE - 1]!;
  return [dx, 0, dz];
}
/** Shelves: four ids, one for each wall a shelf can hang on. */
export const SHELF = 225;
/** Trackway: plain track, and drive track dark and lit. */
export const TRACK = 222;
export const DRIVE_TRACK = 223;
export const DRIVE_TRACK_LIT = 224;
/** The ways a shunt can point, in the order of its ids: up first, since that is how it lies in the hand. */
export const SHUNT_DIRECTIONS: readonly (readonly [number, number, number])[] = Object.freeze([[0, 1, 0], [0, -1, 0], [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]]);
/** Which way a shunt or its arm points, as an index into `SHUNT_DIRECTIONS`; -1 for anything else. */
export function shuntDirection(id: number): number { return id >= SHUNT && id < SHUNT + 12 ? (id - SHUNT) % 6 : id >= SHUNT_ARM && id < SHUNT_ARM + 6 ? id - SHUNT_ARM : -1; }
/** The role a block plays in amberwork. */
export type AmberPart = "thread" | "lever" | "plate" | "lamp" | "shunt" | "relay";
/** Dyed wool: eight block ids from here, in the order of `DYES`. */
export const DYED_WOOL = 115;
/** The dye colours, with the tone each gives wool. */
export const DYES: readonly Readonly<{ key: string; name: string; color: number }>[] = Object.freeze([
  { key: "red", name: "Red", color: 0xb8433a }, { key: "orange", name: "Orange", color: 0xe0872e }, { key: "yellow", name: "Yellow", color: 0xe8c84a }, { key: "green", name: "Green", color: 0x5f9a3e },
  { key: "teal", name: "Teal", color: 0x3f9a96 }, { key: "blue", name: "Blue", color: 0x3f6fc4 }, { key: "purple", name: "Purple", color: 0x8a56b5 }, { key: "black", name: "Black", color: 0x2e2e35 },
]);

/** Atlas tile indices: 16 px tiles, sixteen to a row and thirty-two rows deep (256 × 512 px), numbered row by row. Rows 0–3 are blocks, 4–7 items, 8–11 mob skins; rows 16 on took the overflow once the first sixteen filled. */
export const TILE = Object.freeze({
  stone: 0, grassTop: 1, grassSide: 2, dirt: 3, cobblestone: 4, planks: 5, bedrock: 6, water: 7, lava: 8, sand: 9, gravel: 10, goldOre: 11, ironOre: 12, coalOre: 13, logSide: 14, logTop: 15,
  leaves: 16, glass: 17, diamondOre: 18, craftingTop: 19, craftingSide: 20, craftingFront: 21, furnaceSide: 22, furnaceFront: 23, furnaceFrontLit: 24, furnaceTop: 25, torch: 26, snow: 27, grassSideSnow: 28, sandstoneTop: 29, sandstoneSide: 30, bricks: 31,
  stoneBricks: 32, obsidian: 33, tallGrass: 34, dandelion: 35, poppy: 36, wool: 37, mossyCobblestone: 38, cactusSide: 39, cactusTop: 40, deadBush: 41, birchLogSide: 42, birchLogTop: 43, birchLeaves: 44, glowstone: 45, bookshelf: 46, ice: 47,
  chestTop: 112, chestSide: 113, chestFront: 114, bedTop: 115, bedSide: 116,
  signpost: 173, hatch: 175,
  // Rows 16 on: the overflow.
  cookfireTop: 256, cookfireSide: 257, flame: 258, cookfireIcon: 259, flameHigh: 262, chimeTop: 269, chimeSide: 270,
  shuntFace: 271, shuntSide: 272, shuntBack: 273, shuntOpen: 274, shuntHead: 275, shuntShaft: 276,
  // Relays and contraries: eight tiles each from here, in the order of their block ids.
  relay: 277, contrary: 285,
  // Track is drawn running north and south, and its bend joining north to east; the mesher turns them to suit.
  trackStraight: 293, trackBend: 294, driveTrack: 295, driveTrackLit: 296, shelfIcon: 298, chuteTop: 299, chuteSide: 300,
  duskstone: 301, gloamTurfTop: 302, gloamTurfSide: 303, glowboughLog: 304, glowboughLogTop: 305, glowboughLeaves: 306, wellstone: 307, wellstoneTop: 308, stillpool: 309, wispgrass: 310, starbloom: 311, duskBricks: 312, glowboughPlanks: 313, daystar: 323, daystarLit: 324, ribbonweed: 325, peat: 330, floatleaf: 331, glowjarSide: 332, glowjarTop: 333, ribbonweedTip: 339, skepSide: 349, skepTop: 350, skepFullSide: 351, hanging: 354, taper: 355,
  doorUpper: 192, doorLower: 193, doorIcon: 194, ladder: 195, tilledSoil: 196, tilledSoilWet: 197, sungrain0: 198, sungrain1: 199, sungrain2: 200, sungrain3: 201, dewberryBush: 202, dewberryBushRipe: 203, lanternSide: 204, lanternTop: 205, pineLogSide: 206, pineLogTop: 207, pineLeaves: 208, basalt: 209, basaltBricks: 210, amberOre: 211, embercap: 212, whetstoneSide: 213, whetstoneTop: 214, sporekegSide: 215, sporekegTop: 216, rushes: 217, rushStalk: 218, thatch: 219, wakeIdol: 220, wakeIdolTop: 221, dyedWool: 248,
  // Amberwork borrows the free end of the creature rows.
  amberThread: 176, amberThreadLit: 177, lever: 178, leverOn: 179, treadPlate: 180, glowlamp: 181, glowlampLit: 182,
  clay: 48, sapling: 49, crack0: 50, crack1: 51, crack2: 52, crack3: 53, crack4: 54, crack5: 55, crack6: 56, crack7: 57, crack8: 58, crack9: 59, sun: 60, moon: 61, cloud: 62, arm: 63,
});

export type ToolType = "pickaxe" | "axe" | "shovel" | "sword" | "hoe" | "bow" | "rod" | "shears" | "armor" | "buckler" | "none";
export type BlockShape = "cube" | "cross" | "torch" | "liquid" | "slab" | "stairs" | "door" | "fence" | "ladder" | "crop" | "bush" | "lantern" | "skep" | "hanging" | "sign" | "gate" | "hatch" | "pane" | "fire" | "arm" | "track" | "shelf" | "chute";
/** 0 north (−z), 1 east (+x), 2 south (+z), 3 west (−x). */
export type Facing = 0 | 1 | 2 | 3;
export const FACING_OFFSET: readonly (readonly [number, number])[] = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);
export type Tint = "none" | "grass" | "foliage" | "amber" | "pine";
/** Liquids come as a still source (level 0) plus flows that thin out with every step away from it. */
export type Fluid = "water" | "lava";
export const FLUID_REACH: Readonly<Record<Fluid, number>> = Object.freeze({ water: 7, lava: 3 });

export interface BlockDefinition {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly solid: boolean;
  readonly opaque: boolean;
  readonly liquid: boolean;
  readonly shape: BlockShape;
  /** Hardness; mining time derives from hardness, tool type and tier. Infinity is unbreakable. */
  readonly hardness: number;
  readonly tool: ToolType;
  /** Minimum tool tier to harvest a drop: 0 hand, 1 wood, 2 stone, 3 iron, 4 diamond. */
  readonly tier: number;
  /** Dropped item key and count; null drops nothing (leaves may still roll saplings / apples via `bonus`). */
  readonly drop: Readonly<{ readonly key: string; readonly min: number; readonly max: number }> | null;
  readonly bonus: Readonly<{ readonly key: string; readonly chance: number }> | null;
  /** Emitted light 0–15. */
  readonly light: number;
  /** How much light this block absorbs when passing through (15 = opaque). */
  readonly lightFilter: number;
  readonly tiles: Readonly<{ readonly top: number; readonly side: number; readonly bottom: number; readonly front: number }>;
  readonly tint: Tint;
  readonly color: number;
  /** Experience orbs dropped when mined with the correct tool. */
  readonly xp: Readonly<[number, number]>;
  readonly replaceable: boolean;
  /** Height of slab-shaped blocks in block units. */
  readonly slabHeight: number;
  readonly sound: "stone" | "grass" | "gravel" | "sand" | "wood" | "cloth" | "glass" | "snow" | "none";
  /** Key of the item that places this block; orientation and growth variants share their base block's item. */
  readonly item: string;
  readonly facing: Facing;
  /** Upper slab, or the upper half of a door. */
  readonly upper: boolean;
  readonly open: boolean;
  /** Growth stage of crops (0 sprout – 3 ripe). */
  readonly stage: number;
  /** Full cube this slab becomes when a second slab is laid on it. */
  readonly doubled: string | null;
  /** Flat icon tile for blocks that are not drawn as a box in the pack. */
  readonly icon: number;
  /** Which liquid this is, and how far it has run from its source (0 = the source itself). */
  readonly fluid: Fluid | null;
  readonly level: number;
  /** Role in amberwork, or null for everything else. */
  readonly amber: AmberPart | null;
  /** Whether an amberwork part is carrying or giving a signal: a glowing thread, a thrown lever, a trodden plate, a shining lamp. */
  readonly lit: boolean;
  /** Laid on a floor, and taken up when the floor goes. */
  readonly rug: boolean;
}

interface BlockOptions {
  readonly solid?: boolean;
  readonly opaque?: boolean;
  readonly liquid?: boolean;
  readonly shape?: BlockShape;
  readonly hardness: number;
  readonly tool?: ToolType;
  readonly tier?: number;
  readonly drop?: string | null;
  readonly dropCount?: readonly [number, number];
  readonly bonus?: Readonly<{ readonly key: string; readonly chance: number }>;
  readonly light?: number;
  readonly lightFilter?: number;
  readonly top: number;
  readonly side?: number;
  readonly bottom?: number;
  readonly front?: number;
  readonly tint?: Tint;
  readonly color: number;
  readonly xp?: readonly [number, number];
  readonly replaceable?: boolean;
  readonly slabHeight?: number;
  readonly sound?: BlockDefinition["sound"];
  readonly item?: string;
  readonly facing?: Facing;
  readonly upper?: boolean;
  readonly open?: boolean;
  readonly stage?: number;
  readonly doubled?: string;
  readonly icon?: number;
  readonly fluid?: Fluid;
  readonly level?: number;
  readonly amber?: AmberPart;
  readonly lit?: boolean;
  readonly rug?: boolean;
}

function block(id: number, key: string, name: string, options: BlockOptions): BlockDefinition {
  const opaque = options.opaque ?? true;
  const dropKey = options.drop === undefined ? options.item ?? key : options.drop;
  const [min, max] = options.dropCount ?? [1, 1];
  const side = options.side ?? options.top;
  return Object.freeze({
    id,
    key,
    name,
    solid: options.solid ?? true,
    opaque,
    liquid: options.liquid ?? false,
    shape: options.shape ?? "cube",
    hardness: options.hardness,
    tool: options.tool ?? "none",
    tier: options.tier ?? 0,
    drop: dropKey === null ? null : Object.freeze({ key: dropKey, min, max }),
    bonus: options.bonus === undefined ? null : Object.freeze({ ...options.bonus }),
    light: options.light ?? 0,
    lightFilter: options.lightFilter ?? (opaque ? 15 : 0),
    tiles: Object.freeze({ top: options.top, side, bottom: options.bottom ?? side, front: options.front ?? side }),
    tint: options.tint ?? "none",
    color: options.color,
    xp: Object.freeze<[number, number]>([options.xp?.[0] ?? 0, options.xp?.[1] ?? 0]),
    replaceable: options.replaceable ?? false,
    slabHeight: options.slabHeight ?? 0.5,
    sound: options.sound ?? "stone",
    item: options.item ?? key,
    facing: options.facing ?? 0,
    upper: options.upper ?? false,
    open: options.open ?? false,
    stage: options.stage ?? 0,
    doubled: options.doubled ?? null,
    icon: options.icon ?? side,
    fluid: options.fluid ?? null,
    level: options.level ?? 0,
    amber: options.amber ?? null,
    lit: options.lit ?? false,
    rug: options.rug ?? false,
  });
}

const FACING_NAME = ["north", "east", "south", "west"] as const;
const SHUNT_NAMES = ["up", "down", "north", "east", "south", "west"] as const;

function slabPair(id: number, key: string, name: string, doubled: string, options: BlockOptions): BlockDefinition[] {
  const shared: BlockOptions = { ...options, opaque: false, shape: "slab", lightFilter: 0, doubled };
  return [block(id, key, name, shared), block(id + 1, `${key}_top`, name, { ...shared, item: key, upper: true })];
}

function stairSet(id: number, key: string, name: string, options: BlockOptions): BlockDefinition[] {
  return FACING_NAME.map((facing, index) => block(id + index, index === 0 ? key : `${key}_${facing}`, name, { ...options, opaque: false, shape: "stairs", lightFilter: 0, item: key, facing: index as Facing }));
}

function doorSet(id: number, key: string, name: string, options: BlockOptions): BlockDefinition[] {
  const result: BlockDefinition[] = [];
  for (let variant = 0; variant < 16; variant += 1) {
    const facing = (variant & 3) as Facing;
    const open = (variant & 4) !== 0;
    const upper = (variant & 8) !== 0;
    result.push(block(id + variant, variant === 0 ? key : `${key}_${FACING_NAME[facing]}${open ? "_open" : ""}${upper ? "_upper" : ""}`, name, { ...options, opaque: false, shape: "door", lightFilter: 0, item: key, facing, open, upper, top: upper ? TILE.doorUpper : TILE.doorLower, icon: TILE.doorIcon }));
  }
  return result;
}


const DEFINITIONS: readonly BlockDefinition[] = [
  block(AIR, "air", "Air", { solid: false, opaque: false, hardness: Infinity, drop: null, top: 0, color: 0x000000, replaceable: true, sound: "none" }),
  block(STONE, "stone", "Stone", { hardness: 1.5, tool: "pickaxe", tier: 1, drop: "cobblestone", top: TILE.stone, color: 0x7d7d7d }),
  block(GRASS, "grass_block", "Grass Block", { hardness: 0.6, tool: "shovel", drop: "dirt", top: TILE.grassTop, side: TILE.grassSide, bottom: TILE.dirt, tint: "grass", color: 0x6faa3a, sound: "grass" }),
  block(DIRT, "dirt", "Dirt", { hardness: 0.5, tool: "shovel", top: TILE.dirt, color: 0x866043, sound: "gravel" }),
  block(COBBLESTONE, "cobblestone", "Cobblestone", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.cobblestone, color: 0x7a7a7a }),
  block(PLANKS, "planks", "Oak Planks", { hardness: 2, tool: "axe", top: TILE.planks, color: 0xa8845a, sound: "wood" }),
  block(BEDROCK, "bedrock", "Bedrock", { hardness: Infinity, drop: null, top: TILE.bedrock, color: 0x3a3a3a }),
  block(WATER, "water", "Water", { solid: false, opaque: false, liquid: true, shape: "liquid", hardness: Infinity, drop: null, lightFilter: 1, top: TILE.water, color: 0x3f76e4, replaceable: true, sound: "none", fluid: "water" }),
  block(LAVA, "lava", "Lava", { solid: false, opaque: false, liquid: true, shape: "liquid", hardness: Infinity, drop: null, light: 15, lightFilter: 0, top: TILE.lava, color: 0xd96a1c, replaceable: true, sound: "none", fluid: "lava" }),
  block(SAND, "sand", "Sand", { hardness: 0.5, tool: "shovel", top: TILE.sand, color: 0xdbd3a0, sound: "sand" }),
  block(GRAVEL, "gravel", "Gravel", { hardness: 0.6, tool: "shovel", top: TILE.gravel, color: 0x837f7e, sound: "gravel" }),
  block(GOLD_ORE, "gold_ore", "Gold Ore", { hardness: 3, tool: "pickaxe", tier: 3, top: TILE.goldOre, color: 0xfcee4b }),
  block(IRON_ORE, "iron_ore", "Iron Ore", { hardness: 3, tool: "pickaxe", tier: 2, top: TILE.ironOre, color: 0xd8af93 }),
  block(COAL_ORE, "coal_ore", "Coal Ore", { hardness: 3, tool: "pickaxe", tier: 1, drop: "coal", top: TILE.coalOre, color: 0x373737, xp: [0, 2] }),
  block(LOG, "oak_log", "Oak Log", { hardness: 2, tool: "axe", top: TILE.logTop, side: TILE.logSide, color: 0x6b5030, sound: "wood" }),
  block(LEAVES, "oak_leaves", "Oak Leaves", { opaque: false, hardness: 0.2, drop: null, bonus: { key: "apple", chance: 0.08 }, lightFilter: 1, top: TILE.leaves, tint: "foliage", color: 0x48b518, sound: "grass" }),
  block(GLASS, "glass", "Glass", { opaque: false, hardness: 0.3, drop: null, top: TILE.glass, color: 0xc0f0ff, sound: "glass" }),
  block(DIAMOND_ORE, "diamond_ore", "Diamond Ore", { hardness: 3, tool: "pickaxe", tier: 3, drop: "diamond", top: TILE.diamondOre, color: 0x5decf5, xp: [3, 7] }),
  block(CRAFTING_TABLE, "crafting_table", "Workbench", { hardness: 2.5, tool: "axe", top: TILE.craftingTop, side: TILE.craftingSide, bottom: TILE.planks, front: TILE.craftingFront, color: 0x8b6b43, sound: "wood" }),
  block(FURNACE, "furnace", "Furnace", { hardness: 3.5, tool: "pickaxe", tier: 1, top: TILE.furnaceTop, side: TILE.furnaceSide, front: TILE.furnaceFront, color: 0x6e6e6e }),
  block(FURNACE_LIT, "furnace_lit", "Furnace", { hardness: 3.5, tool: "pickaxe", tier: 1, drop: "furnace", light: 13, top: TILE.furnaceTop, side: TILE.furnaceSide, front: TILE.furnaceFrontLit, color: 0x6e6e6e }),
  block(TAPER, "taper", "Taper", { solid: false, opaque: false, shape: "torch", hardness: 0, light: 11, top: TILE.taper, color: 0xf2e6c2, sound: "wood" }),
  block(TORCH, "torch", "Torch", { solid: false, opaque: false, shape: "torch", hardness: 0, light: 14, top: TILE.torch, color: 0xffd86b, sound: "wood" }),
  block(SNOW, "snow_block", "Snow Block", { hardness: 0.2, tool: "shovel", drop: "snowball", dropCount: [4, 4], top: TILE.snow, color: 0xf4fbfb, sound: "snow" }),
  block(SANDSTONE, "sandstone", "Sandstone", { hardness: 0.8, tool: "pickaxe", tier: 1, top: TILE.sandstoneTop, side: TILE.sandstoneSide, bottom: TILE.sandstoneTop, color: 0xd9cfa0 }),
  block(BRICKS, "bricks", "Bricks", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.bricks, color: 0x976654 }),
  block(STONE_BRICKS, "stone_bricks", "Stone Bricks", { hardness: 1.5, tool: "pickaxe", tier: 1, top: TILE.stoneBricks, color: 0x7a7a7a }),
  block(OBSIDIAN, "obsidian", "Obsidian", { hardness: 50, tool: "pickaxe", tier: 4, top: TILE.obsidian, color: 0x14121e }),
  block(TALL_GRASS, "short_grass", "Grass", { solid: false, opaque: false, shape: "cross", hardness: 0, drop: null, bonus: { key: "sungrain_seeds", chance: 0.14 }, top: TILE.tallGrass, tint: "grass", color: 0x6faa3a, replaceable: true, sound: "grass" }),
  block(DANDELION, "dandelion", "Dandelion", { solid: false, opaque: false, shape: "cross", hardness: 0, top: TILE.dandelion, color: 0xffec4f, sound: "grass" }),
  block(POPPY, "poppy", "Poppy", { solid: false, opaque: false, shape: "cross", hardness: 0, top: TILE.poppy, color: 0xe03030, sound: "grass" }),
  block(WOOL, "white_wool", "White Wool", { hardness: 0.8, top: TILE.wool, color: 0xe9ecec, sound: "cloth" }),
  block(MOSSY_COBBLESTONE, "mossy_cobblestone", "Mossy Cobblestone", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.mossyCobblestone, color: 0x627a5a }),
  block(CACTUS, "cactus", "Cactus", { opaque: false, hardness: 0.4, top: TILE.cactusTop, side: TILE.cactusSide, color: 0x5a8a2c, sound: "cloth" }),
  block(DEAD_BUSH, "dead_bush", "Dead Bush", { solid: false, opaque: false, shape: "cross", hardness: 0, drop: "stick", dropCount: [0, 2], top: TILE.deadBush, color: 0x8a6a3a, replaceable: true, sound: "grass" }),
  block(BIRCH_LOG, "birch_log", "Birch Log", { hardness: 2, tool: "axe", top: TILE.birchLogTop, side: TILE.birchLogSide, color: 0xd7d3c8, sound: "wood" }),
  block(BASALT, "basalt", "Basalt", { hardness: 2.2, tool: "pickaxe", tier: 1, top: TILE.basalt, color: 0x454b57 }),
  block(BASALT_BRICKS, "basalt_bricks", "Basalt Bricks", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.basaltBricks, color: 0x4d5361 }),
  // Rushes stand in clumps at the water's edge: a plumed tip over plain stalks.
  block(RUSHES, "rushes", "Rushes", { solid: false, opaque: false, shape: "cross", hardness: 0, top: TILE.rushes, color: 0x7fa650, sound: "grass" }),
  block(RUSH_STALK, "rush_stalk", "Rushes", { solid: false, opaque: false, shape: "cross", hardness: 0, item: "rushes", drop: "rushes", top: TILE.rushStalk, color: 0x7fa650, sound: "grass" }),
  ...DYES.map((dye, index) => block(DYED_WOOL + index, `${dye.key}_wool`, `${dye.name} Wool`, { hardness: 0.8, top: TILE.dyedWool + index, color: dye.color, sound: "cloth" })),
  block(AMBER_THREAD, "amber_thread", "Amber Thread", { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 16, hardness: 0, top: TILE.amberThread, color: 0x8a5a1c, sound: "cloth", amber: "thread" }),
  block(AMBER_THREAD_LIT, "amber_thread_lit", "Amber Thread", { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 16, hardness: 0, light: 5, top: TILE.amberThreadLit, color: 0xf6bd55, sound: "cloth", item: "amber_thread", amber: "thread", lit: true }),
  block(LEVER, "lever", "Lever", { solid: false, opaque: false, shape: "cross", hardness: 0.3, top: TILE.lever, color: 0x8b6a3e, sound: "wood", amber: "lever" }),
  block(LEVER_ON, "lever_on", "Lever", { solid: false, opaque: false, shape: "cross", hardness: 0.3, light: 4, top: TILE.leverOn, color: 0xf6bd55, sound: "wood", item: "lever", amber: "lever", lit: true }),
  block(TREAD_PLATE, "tread_plate", "Tread Plate", { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 16, hardness: 0.5, tool: "pickaxe", top: TILE.treadPlate, color: 0x8f959c, amber: "plate" }),
  block(TREAD_PLATE_DOWN, "tread_plate_down", "Tread Plate", { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 32, hardness: 0.5, tool: "pickaxe", top: TILE.treadPlate, color: 0x8f959c, item: "tread_plate", amber: "plate", lit: true }),
  block(GLOWLAMP, "glowlamp", "Glowlamp", { hardness: 0.6, top: TILE.glowlamp, color: 0x6b5a3a, sound: "glass", amber: "lamp" }),
  block(GLOWLAMP_LIT, "glowlamp_lit", "Glowlamp", { hardness: 0.6, light: 15, top: TILE.glowlampLit, color: 0xffd98a, sound: "glass", item: "glowlamp", amber: "lamp", lit: true }),
  ...[0, 1].map((turn) => block(SIGNPOST + turn, turn === 0 ? "signpost" : "signpost_east", "Signpost", { solid: false, opaque: false, shape: "sign", hardness: 0.6, tool: "axe", top: TILE.signpost, color: 0xd9ad72, sound: "wood", item: "signpost", facing: turn as Facing })),
  ...[0, 1, 2, 3].map((variant) => block(OAK_GATE + variant, `oak_gate${(variant & 1) !== 0 ? "_east" : ""}${(variant & 2) !== 0 ? "_open" : ""}`, "Oak Gate", { solid: (variant & 2) === 0, opaque: false, shape: "gate", lightFilter: 0, hardness: 2, tool: "axe", top: TILE.planks, color: 0xc8955a, sound: "wood", item: "oak_gate", facing: (variant & 1) as Facing, open: (variant & 2) !== 0 })),
  ...Array.from({ length: 16 }, (_, variant) => block(OAK_HATCH + variant, variant === 0 ? "oak_hatch" : `oak_hatch_${FACING_NAME[variant & 3]}${(variant & 4) !== 0 ? "_open" : ""}${(variant & 8) !== 0 ? "_upper" : ""}`, "Oak Hatch", { opaque: false, shape: "hatch", lightFilter: 0, hardness: 2, tool: "axe", top: TILE.hatch, color: 0xc8955a, sound: "wood", item: "oak_hatch", facing: (variant & 3) as Facing, open: (variant & 4) !== 0, upper: (variant & 8) !== 0 })),
  block(RUG, "white_rug", "White Rug", { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 16, hardness: 0.1, top: TILE.wool, color: 0xe9ecec, sound: "cloth", rug: true }),
  ...DYES.map((dye, index) => block(RUG + 1 + index, `${dye.key}_rug`, `${dye.name} Rug`, { solid: false, opaque: false, shape: "slab", slabHeight: 1 / 16, hardness: 0.1, top: TILE.dyedWool + index, color: dye.color, sound: "cloth", rug: true })),
  block(GLASS_PANE, "glass_pane", "Glass Pane", { opaque: false, shape: "pane", lightFilter: 0, hardness: 0.3, drop: null, top: TILE.glass, color: 0xc0f0ff, sound: "glass" }),
  block(CHIME, "chime", "Chime", { hardness: 0.8, tool: "axe", top: TILE.chimeTop, side: TILE.chimeSide, bottom: TILE.planks, color: 0xc8955a, sound: "wood" }),
  ...([[RELAY, "relay", "Relay", TILE.relay], [CONTRARY, "contrary", "Contrary", TILE.contrary]] as const).flatMap(([id, key, name, tile]) => FACING_NAME.flatMap((facing, index) => [false, true].map((lit) => block(id + index * 2 + (lit ? 1 : 0), `${key}${index === 0 ? "" : `_${facing}`}${lit ? "_lit" : ""}`, name, { solid: false, opaque: false, shape: "slab", slabHeight: 2 / 16, lightFilter: 0, hardness: 0.4, light: lit ? 4 : 0, top: tile + index * 2 + (lit ? 1 : 0), side: TILE.stone, color: 0x8f959c, item: key, facing: index as Facing, amber: "relay", lit })))),
  ...FACING_NAME.map((facing, index) => block(SHELF + index, index === 0 ? "shelf" : `shelf_${facing}`, "Shelf", { solid: false, opaque: false, shape: "shelf", lightFilter: 0, hardness: 0.6, tool: "axe", top: TILE.planks, icon: TILE.shelfIcon, color: 0xc8955a, sound: "wood", item: "shelf", facing: index as Facing })),
  block(DUSKSTONE, "duskstone", "Duskstone", { hardness: 1.5, tool: "pickaxe", tier: 1, top: TILE.duskstone, color: 0x5c5876 }),
  block(GLOAM_TURF, "gloam_turf", "Gloam Turf", { hardness: 0.7, tool: "shovel", top: TILE.gloamTurfTop, side: TILE.gloamTurfSide, bottom: TILE.duskstone, color: 0x4f9a94, sound: "grass" }),
  block(GLOWBOUGH_LOG, "glowbough_log", "Glowbough Log", { hardness: 2, tool: "axe", top: TILE.glowboughLogTop, side: TILE.glowboughLog, color: 0xb9c4cf, sound: "wood" }),
  block(GLOWBOUGH_LEAVES, "glowbough_leaves", "Glowbough Leaves", { opaque: false, hardness: 0.2, drop: null, bonus: { key: "glowpear", chance: 0.1 }, lightFilter: 1, light: 9, top: TILE.glowboughLeaves, color: 0x5fe0c8, sound: "grass" }),
  block(WELLSTONE, "wellstone", "Wellstone", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.wellstoneTop, side: TILE.wellstone, bottom: TILE.wellstone, color: 0x6f7f95 }),
  block(STILLPOOL, "stillpool", "Stillpool", { solid: false, opaque: false, shape: "slab", slabHeight: 14 / 16, lightFilter: 0, light: 9, hardness: 0.3, drop: null, top: TILE.stillpool, color: 0x2a2f5a, sound: "glass" }),
  block(WISPGRASS, "wispgrass", "Wispgrass", { solid: false, opaque: false, shape: "cross", hardness: 0, drop: null, top: TILE.wispgrass, color: 0x9fd8d0, replaceable: true, sound: "grass" }),
  block(STARBLOOM, "starbloom", "Starbloom", { solid: false, opaque: false, shape: "cross", hardness: 0, light: 8, top: TILE.starbloom, color: 0xf4f0c0, sound: "grass" }),
  block(DUSK_BRICKS, "dusk_bricks", "Dusk Bricks", { hardness: 1.5, tool: "pickaxe", tier: 1, top: TILE.duskBricks, color: 0x5c5876 }),
  block(GLOWBOUGH_PLANKS, "glowbough_planks", "Glowbough Planks", { hardness: 2, tool: "axe", top: TILE.glowboughPlanks, color: 0xc9d6dc, sound: "wood" }),
  // Peat: the black, fibrous soil of the Reedmire. It cuts like turf and burns slow and long.
  block(PEAT, "peat", "Peat", { hardness: 0.55, tool: "shovel", top: TILE.peat, color: 0x3b2a1e, sound: "gravel" }),
  // Floatleaf: a pad lying on still water, in the water's own cell, firm enough to cross a pool on.
  block(FLOATLEAF, "floatleaf", "Floatleaf", { opaque: false, shape: "slab", upper: true, slabHeight: 1 / 16, hardness: 0, lightFilter: 1, top: TILE.floatleaf, color: 0x4f9a4a, sound: "grass", fluid: "water" }),
  block(RIBBONWEED, "ribbonweed", "Ribbonweed", { solid: false, opaque: false, shape: "cross", hardness: 0, lightFilter: 1, top: TILE.ribbonweed, color: 0x2f9a72, sound: "grass", fluid: "water" }),
  block(DAYSTAR, "daystar", "Daystar", { hardness: 1.2, light: 5, top: TILE.daystar, color: 0x9aa6c4, sound: "glass" }),
  block(DAYSTAR_LIT, "daystar_lit", "Daystar", { hardness: 1.2, light: 15, top: TILE.daystarLit, color: 0xfff0b0, sound: "glass", item: "daystar" }),
  block(CHUTE, "chute", "Chute", { opaque: false, shape: "chute", lightFilter: 0, hardness: 3, tool: "pickaxe", top: TILE.chuteTop, side: TILE.chuteSide, color: 0x6a707a }),
  ...FACING_NAME.map((facing, index) => block(CHUTE + 1 + index, `chute_${facing}`, "Chute", { opaque: false, shape: "chute", lightFilter: 0, hardness: 3, tool: "pickaxe", top: TILE.chuteTop, side: TILE.chuteSide, color: 0x6a707a, item: "chute", facing: index as Facing })),
  block(TRACK, "track", "Track", { solid: false, opaque: false, shape: "track", lightFilter: 0, hardness: 0.7, tool: "pickaxe", top: TILE.trackStraight, side: TILE.trackBend, color: 0x8b6a3e, sound: "wood" }),
  block(DRIVE_TRACK, "drive_track", "Drive Track", { solid: false, opaque: false, shape: "track", lightFilter: 0, hardness: 0.7, tool: "pickaxe", top: TILE.driveTrack, color: 0x8a5a1c, sound: "wood", amber: "thread" }),
  block(DRIVE_TRACK_LIT, "drive_track_lit", "Drive Track", { solid: false, opaque: false, shape: "track", lightFilter: 0, hardness: 0.7, tool: "pickaxe", light: 4, top: TILE.driveTrackLit, color: 0xf6bd55, sound: "wood", item: "drive_track", amber: "thread", lit: true }),
  // A shunt's tiles are named for its own ends, whichever way it points: `top` is its working face, `bottom` its back.
  ...SHUNT_NAMES.flatMap((direction, index) => [false, true].map((out) => block(SHUNT + index + (out ? 6 : 0), index === 0 && !out ? "shunt" : `shunt_${direction}${out ? "_out" : ""}`, "Shunt", { hardness: 1.5, tool: "pickaxe", top: out ? TILE.shuntOpen : TILE.shuntFace, side: TILE.shuntSide, bottom: TILE.shuntBack, color: 0x8b6a3e, sound: "wood", item: "shunt", amber: "shunt", open: out }))),
  ...SHUNT_NAMES.map((direction, index) => block(SHUNT_ARM + index, `shunt_arm_${direction}`, "Shunt Arm", { opaque: false, shape: "arm", lightFilter: 0, hardness: 1.5, tool: "pickaxe", drop: null, top: TILE.shuntHead, side: TILE.shuntShaft, color: 0xc8955a, sound: "wood" })),
  block(COOKFIRE, "cookfire", "Cookfire", { solid: false, opaque: false, shape: "fire", lightFilter: 0, light: 13, hardness: 0.6, tool: "axe", top: TILE.cookfireTop, side: TILE.cookfireSide, icon: TILE.cookfireIcon, color: 0xd9822e, sound: "wood" }),
  block(WAKE_IDOL, "wake_idol", "Wake Idol", { hardness: 3, tool: "pickaxe", light: 3, top: TILE.wakeIdolTop, side: TILE.wakeIdol, color: 0x3a3d4a }),
  block(THATCH, "thatch", "Thatch", { hardness: 0.5, top: TILE.thatch, color: 0xd9b25a, sound: "grass" }),
  block(SPOREKEG, "sporekeg", "Sporekeg", { hardness: 0.6, tool: "axe", top: TILE.sporekegTop, side: TILE.sporekegSide, color: 0x9a7fc0, sound: "wood" }),
  block(WHETSTONE, "whetstone", "Whetstone", { hardness: 2.5, tool: "pickaxe", tier: 1, top: TILE.whetstoneTop, side: TILE.whetstoneSide, bottom: TILE.basalt, color: 0x8d97a3 }),
  block(AMBER_ORE, "amber_ore", "Amber Vein", { hardness: 3, tool: "pickaxe", tier: 2, drop: "amber_shard", dropCount: [1, 3], light: 4, top: TILE.amberOre, color: 0xf2a23a, xp: [1, 3] }),
  block(EMBERCAP, "embercap", "Embercap", { solid: false, opaque: false, shape: "cross", hardness: 0, light: 7, top: TILE.embercap, color: 0xf29a2e, sound: "grass" }),
  block(PINE_LOG, "pine_log", "Frostpine Log", { hardness: 2, tool: "axe", top: TILE.pineLogTop, side: TILE.pineLogSide, color: 0x4a3628, sound: "wood" }),
  block(PINE_LEAVES, "pine_leaves", "Frostpine Needles", { opaque: false, hardness: 0.2, drop: null, bonus: { key: "stick", chance: 0.08 }, lightFilter: 1, top: TILE.pineLeaves, tint: "pine", color: 0x2f6f62, sound: "grass" }),
  block(BIRCH_LEAVES, "birch_leaves", "Birch Leaves", { opaque: false, hardness: 0.2, drop: null, bonus: { key: "sapling", chance: 0.05 }, lightFilter: 1, top: TILE.birchLeaves, tint: "amber", color: 0xe89a38, sound: "grass" }),
  block(GLOWSTONE, "glowstone", "Lumen Block", { hardness: 0.3, light: 15, top: TILE.glowstone, color: 0xf9d17a, sound: "glass" }),
  block(BOOKSHELF, "bookshelf", "Bookshelf", { hardness: 1.5, tool: "axe", top: TILE.planks, side: TILE.bookshelf, color: 0xa8845a, sound: "wood" }),
  block(ICE, "ice", "Ice", { opaque: false, hardness: 0.5, tool: "pickaxe", drop: null, lightFilter: 2, top: TILE.ice, color: 0x9fd2ff, sound: "glass" }),
  block(CLAY, "clay", "Clay", { hardness: 0.6, tool: "shovel", drop: "clay_ball", dropCount: [4, 4], top: TILE.clay, color: 0x9ea4b0, sound: "gravel" }),
  block(SAPLING, "sapling", "Sapling", { solid: false, opaque: false, shape: "cross", hardness: 0, top: TILE.sapling, color: 0x4f8a2a, sound: "grass" }),
  block(BED, "bed", "Bed", { opaque: false, shape: "slab", hardness: 0.2, top: TILE.bedTop, side: TILE.bedSide, bottom: TILE.planks, color: 0xb02e26, sound: "wood" }),
  block(SNOW_LAYER, "snow", "Snow", { solid: false, opaque: false, shape: "slab", slabHeight: 0.125, hardness: 0.1, tool: "shovel", drop: "snowball", top: TILE.snow, color: 0xf4fbfb, replaceable: true, sound: "snow" }),
  ...slabPair(OAK_SLAB, "oak_slab", "Oak Slab", "planks", { hardness: 2, tool: "axe", top: TILE.planks, color: 0xc8955a, sound: "wood" }),
  ...slabPair(COBBLESTONE_SLAB, "cobblestone_slab", "Cobblestone Slab", "cobblestone", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.cobblestone, color: 0x7a7a7a }),
  ...slabPair(STONE_BRICK_SLAB, "stone_brick_slab", "Stone Brick Slab", "stone_bricks", { hardness: 1.5, tool: "pickaxe", tier: 1, top: TILE.stoneBricks, color: 0x7a7a7a }),
  ...slabPair(SANDSTONE_SLAB, "sandstone_slab", "Sandstone Slab", "sandstone", { hardness: 0.8, tool: "pickaxe", tier: 1, top: TILE.sandstoneTop, side: TILE.sandstoneSide, bottom: TILE.sandstoneTop, color: 0xd9cfa0 }),
  ...stairSet(OAK_STAIRS, "oak_stairs", "Oak Stairs", { hardness: 2, tool: "axe", top: TILE.planks, color: 0xc8955a, sound: "wood" }),
  ...stairSet(COBBLESTONE_STAIRS, "cobblestone_stairs", "Cobblestone Stairs", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.cobblestone, color: 0x7a7a7a }),
  ...stairSet(STONE_BRICK_STAIRS, "stone_brick_stairs", "Stone Brick Stairs", { hardness: 1.5, tool: "pickaxe", tier: 1, top: TILE.stoneBricks, color: 0x7a7a7a }),
  ...slabPair(BRICK_SLAB, "brick_slab", "Brick Slab", "bricks", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.bricks, color: 0x976654 }),
  ...slabPair(BASALT_BRICK_SLAB, "basalt_brick_slab", "Basalt Brick Slab", "basalt_bricks", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.basaltBricks, color: 0x4d5361 }),
  ...slabPair(THATCH_SLAB, "thatch_slab", "Thatch Slab", "thatch", { hardness: 0.5, top: TILE.thatch, color: 0xd9b25a, sound: "grass" }),
  ...stairSet(BRICK_STAIRS, "brick_stairs", "Brick Stairs", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.bricks, color: 0x976654 }),
  ...stairSet(BASALT_BRICK_STAIRS, "basalt_brick_stairs", "Basalt Brick Stairs", { hardness: 2, tool: "pickaxe", tier: 1, top: TILE.basaltBricks, color: 0x4d5361 }),
  ...stairSet(SANDSTONE_STAIRS, "sandstone_stairs", "Sandstone Stairs", { hardness: 0.8, tool: "pickaxe", tier: 1, top: TILE.sandstoneTop, side: TILE.sandstoneSide, bottom: TILE.sandstoneTop, color: 0xd9cfa0 }),
  ...stairSet(THATCH_STAIRS, "thatch_stairs", "Thatch Stairs", { hardness: 0.5, top: TILE.thatch, color: 0xd9b25a, sound: "grass" }),
  ...doorSet(OAK_DOOR, "oak_door", "Oak Door", { hardness: 3, tool: "axe", top: TILE.doorLower, color: 0xc8955a, sound: "wood" }),
  block(OAK_FENCE, "oak_fence", "Oak Fence", { opaque: false, shape: "fence", lightFilter: 0, hardness: 2, tool: "axe", top: TILE.planks, color: 0xc8955a, sound: "wood" }),
  ...FACING_NAME.map((facing, index) => block(LADDER + index, index === 0 ? "ladder" : `ladder_${facing}`, "Ladder", { solid: false, opaque: false, shape: "ladder", hardness: 0.4, tool: "axe", top: TILE.ladder, color: 0xc8955a, sound: "wood", item: "ladder", facing: index as Facing })),
  block(TILLED_SOIL, "tilled_soil", "Tilled Soil", { opaque: false, shape: "slab", slabHeight: 15 / 16, lightFilter: 15, hardness: 0.6, tool: "shovel", drop: "dirt", top: TILE.tilledSoil, side: TILE.dirt, bottom: TILE.dirt, color: 0x9a5a3c, sound: "gravel" }),
  block(TILLED_SOIL_WET, "tilled_soil_wet", "Tilled Soil", { opaque: false, shape: "slab", slabHeight: 15 / 16, lightFilter: 15, hardness: 0.6, tool: "shovel", drop: "dirt", top: TILE.tilledSoilWet, side: TILE.dirt, bottom: TILE.dirt, color: 0x6e3f2c, sound: "gravel", item: "tilled_soil" }),
  ...[TILE.sungrain0, TILE.sungrain1, TILE.sungrain2, TILE.sungrain3].map((tile, stage) => block(SUNGRAIN + stage, stage === 0 ? "sungrain_crop" : `sungrain_crop_${stage}`, "Sungrain", { solid: false, opaque: false, shape: "crop", hardness: 0, drop: "sungrain_seeds", top: tile, color: 0xe8b84a, sound: "grass", item: "sungrain_seeds", stage })),
  block(DEWBERRY_BUSH, "dewberry_bush", "Dewberry Bush", { opaque: false, shape: "bush", lightFilter: 1, hardness: 0.3, top: TILE.dewberryBush, tint: "foliage", color: 0x3f9a5a, sound: "grass" }),
  block(DEWBERRY_BUSH_RIPE, "dewberry_bush_ripe", "Dewberry Bush", { opaque: false, shape: "bush", lightFilter: 1, hardness: 0.3, top: TILE.dewberryBushRipe, tint: "foliage", color: 0x3f9a5a, sound: "grass", item: "dewberry_bush" }),
  ...[1, 2, 3, 4, 5, 6, 7].map((level) => block(WATER_FLOW + level - 1, `water_flow_${level}`, "Water", { solid: false, opaque: false, liquid: true, shape: "liquid", hardness: Infinity, drop: null, lightFilter: 1, top: TILE.water, color: 0x3f76e4, replaceable: true, sound: "none", item: "water", fluid: "water", level })),
  ...[1, 2, 3].map((level) => block(LAVA_FLOW + level - 1, `lava_flow_${level}`, "Lava", { solid: false, opaque: false, liquid: true, shape: "liquid", hardness: Infinity, drop: null, light: 15, lightFilter: 0, top: TILE.lava, color: 0xd96a1c, replaceable: true, sound: "none", item: "lava", fluid: "lava", level })),
  // A glowjar: fireflies of the Reedmire kept under a lid. It asks for no fuel and gives a steady, gentler light than a lantern.
  block(GLOWJAR, "glowjar", "Glowjar", { opaque: false, shape: "lantern", lightFilter: 0, light: 13, hardness: 0.2, top: TILE.glowjarTop, side: TILE.glowjarSide, color: 0xe9e27a, sound: "glass" }),
  block(HANGING, "hanging", "Hanging", { solid: false, opaque: false, shape: "hanging", lightFilter: 0, hardness: 0.2, top: TILE.hanging, icon: TILE.hanging, color: 0xe9dcc0, sound: "cloth" }),
  // A skep: coiled straw that hummers move into where flowers are near, and fill with comb.
  block(SKEP, "skep", "Skep", { opaque: false, shape: "skep", lightFilter: 0, hardness: 0.4, top: TILE.skepTop, side: TILE.skepSide, color: 0xd9b25a, sound: "grass" }),
  block(SKEP_FULL, "skep_full", "Skep", { opaque: false, shape: "skep", lightFilter: 0, hardness: 0.4, top: TILE.skepTop, side: TILE.skepFullSide, color: 0xd9b25a, sound: "grass", item: "skep" }),
  block(LANTERN, "lantern", "Lantern", { opaque: false, shape: "lantern", lightFilter: 0, light: 15, hardness: 0.5, top: TILE.lanternTop, side: TILE.lanternSide, color: 0xf2b84a, sound: "glass" }),
  block(CHEST, "chest", "Chest", { opaque: false, hardness: 2.5, tool: "axe", top: TILE.chestTop, side: TILE.chestSide, bottom: TILE.chestTop, front: TILE.chestFront, color: 0x9a6e34, sound: "wood" }),
];

export const BLOCKS: readonly BlockDefinition[] = Object.freeze((() => {
  const table: BlockDefinition[] = [];
  for (const definition of DEFINITIONS) table[definition.id] = definition;
  for (let id = 0; id < table.length; id += 1) if (table[id] === undefined) table[id] = DEFINITIONS[0]!;
  return table;
})());

const BY_KEY: ReadonlyMap<string, BlockDefinition> = new Map(DEFINITIONS.map((definition) => [definition.key, definition]));

export function blockById(id: number): BlockDefinition {
  return BLOCKS[id] ?? BLOCKS[AIR]!;
}

/** Block id of a liquid at a flow level; level 0 is the still source. */
export function fluidId(fluid: Fluid, level: number): number {
  if (fluid === "water") return level <= 0 ? WATER : WATER_FLOW + Math.min(7, level) - 1;
  return level <= 0 ? LAVA : LAVA_FLOW + Math.min(3, level) - 1;
}

/** How high a liquid stands in its cell, before neighbours and a column above are taken into account. */
export function fluidHeight(definition: BlockDefinition): number {
  if (definition.level === 0) return 14 / 16;
  return (definition.fluid === "lava" ? 8 - definition.level * 2 : 8 - definition.level) / 9;
}

export function blockByKey(key: string): BlockDefinition | undefined {
  return BY_KEY.get(key);
}

/** True for solid blocks that fill their whole cell: the only ones plants, torches and ladders can lean on. */
export function isFullCube(definition: BlockDefinition): boolean {
  return definition.solid && definition.shape === "cube";
}

export function isOpaqueId(id: number): boolean {
  return blockById(id).opaque;
}

/** Tool speed multipliers by tier (hand, wood, stone, iron, diamond). */
export const TIER_SPEED: readonly number[] = Object.freeze([1, 2, 4, 6, 8]);

/**
 * Seconds of continuous mining for a block, using a per-tick damage model:
 * damage per tick = speed / hardness / (harvestable ? 30 : 100), 20 ticks per second.
 */
export function miningSeconds(definition: BlockDefinition, tool: ToolType, tier: number): number {
  if (!Number.isFinite(definition.hardness)) return Infinity;
  if (definition.hardness <= 0) return 0.05;
  const harvestable = definition.tool === "none" || definition.tier === 0 || (tool === definition.tool && tier >= definition.tier);
  const effective = definition.tool !== "none" && tool === definition.tool;
  // Shears go through leaves and cloth as an iron tool goes through its own material.
  const snips = tool === "shears" && (definition.sound === "cloth" || definition.key.endsWith("_leaves"));
  const speed = effective || snips ? TIER_SPEED[tier] ?? 1 : 1;
  const perTick = speed / definition.hardness / (harvestable ? 30 : 100);
  return Math.ceil(1 / perTick) / 20;
}

export function canHarvest(definition: BlockDefinition, tool: ToolType, tier: number): boolean {
  if (definition.drop === null) return false;
  if (definition.tool === "none" || definition.tier === 0) return true;
  return tool === definition.tool && tier >= definition.tier;
}

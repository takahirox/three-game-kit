import { BLOCKS, DYES, type BlockDefinition, type ToolType, blockByKey } from "./blocks.js";
import { EFFECTS, TONICS } from "./tonics.js";

/** Item icon tiles live in atlas rows 4–7 (tile indices 64–127); armour icons fill row 14 (224–235). */
export const ITEM_TILE = Object.freeze({
  stick: 64, coal: 65, charcoal: 66, ironIngot: 67, goldIngot: 68, diamond: 69, apple: 70, bread: 71, rawShank: 72, cookedShank: 73, rawHaunch: 74, cookedHaunch: 75, rawRib: 76, cookedRib: 77, amberShard: 78, snowball: 79,
  woodenPickaxe: 80, woodenAxe: 81, woodenShovel: 82, woodenSword: 83, stonePickaxe: 84, stoneAxe: 85, stoneShovel: 86, stoneSword: 87, ironPickaxe: 88, ironAxe: 89, ironShovel: 90, ironSword: 91, diamondPickaxe: 92, diamondAxe: 93, diamondShovel: 94, diamondSword: 95,
  clayBall: 96, brick: 97, sungrain: 98, seeds: 99, string: 100, feather: 101, hide: 102, sporePowder: 103, quill: 104, egg: 105, rawFowl: 106, cookedFowl: 107, flint: 108, bucket: 109, waterBucket: 110, bowl: 111,
  woodenHoe: 117, stoneHoe: 118, ironHoe: 119, diamondHoe: 120, dewberries: 121, lavaBucket: 122, thornbow: 123, berryTart: 124, emberStew: 125, rawFinlet: 126, cookedFinlet: 127,
  glowpear: 314, driftSilk: 318, driftwing: 319, ribbonCrisp: 326, jar: 334,
  hideCap: 224, hideJerkin: 225, hideLeggings: 226, hideBoots: 227, ironHelm: 228, ironCuirass: 229, ironGreaves: 230, ironSabatons: 231, diamondHelm: 232, diamondCuirass: 233, diamondGreaves: 234, diamondSabatons: 235, skiff: 236, anglingRod: 237, chart: 238, dye: 240, wakeheart: 222, hearthstone: 223, tonic: 186, mulch: 174, shears: 260, ridingPad: 268, trundle: 297,
  /** Skyflares: eight tiles from here, in the order of `DYES`. */
  skyflare: 340, buckler: 348, comb: 352, sweetloaf: 353, bottledNote: 356,
});

export type ItemKind = "block" | "material" | "tool" | "food";

export interface ToolStats {
  readonly type: ToolType;
  readonly tier: number;
  readonly durability: number;
  readonly attackDamage: number;
}

export interface FoodStats {
  readonly hunger: number;
  readonly saturation: number;
}

export interface ItemDefinition {
  readonly key: string;
  readonly name: string;
  readonly kind: ItemKind;
  readonly maxStack: number;
  readonly block: BlockDefinition | null;
  readonly tool: ToolStats | null;
  readonly food: FoodStats | null;
  /** Atlas tile for the flat item icon; block items render an isometric cube from their block tiles instead. */
  readonly tile: number;
  readonly color: number;
  /** Furnace fuel value in seconds of burn time (0 = not a fuel). */
  readonly fuel: number;
}

const TIER_NAME = ["", "Wooden", "Stone", "Iron", "Diamond"] as const;
const TIER_DURABILITY = [0, 59, 131, 250, 1561] as const;
const TIER_COLOR = [0, 0x9a7b4f, 0x8a8a8a, 0xdcdcdc, 0x4de3e3] as const;
const TOOL_DAMAGE: Readonly<Record<Exclude<ToolType, "none">, readonly number[]>> = Object.freeze({
  pickaxe: [0, 2, 3, 4, 5],
  axe: [0, 7, 9, 9, 9],
  shovel: [0, 2.5, 3.5, 4.5, 5.5],
  sword: [0, 4, 5, 6, 7],
  hoe: [0, 1, 1, 1, 1],
  bow: [0, 1, 1, 1, 1],
  rod: [0, 1, 1, 1, 1],
  shears: [0, 1, 1, 1, 1],
  armor: [0, 1, 1, 1, 1],
  buckler: [0, 1, 1, 1, 1],
});

/** Where a piece of armour is worn: 0 head, 1 body, 2 legs, 3 feet. */
export type ArmorSlot = 0 | 1 | 2 | 3;
export const ARMOR_SLOT_NAMES: readonly string[] = Object.freeze(["Head", "Body", "Legs", "Feet"]);

export interface ArmorStats {
  readonly slot: ArmorSlot;
  /** Each point turns aside four percent of a blow. */
  readonly defence: number;
  readonly material: "hide" | "iron" | "diamond";
}

const ARMOR_PIECES: readonly Readonly<{ key: string; name: string; tile: number; slot: ArmorSlot; defence: number; durability: number; material: ArmorStats["material"]; color: number }>[] = [
  { key: "hide_cap", name: "Hide Cap", tile: ITEM_TILE.hideCap, slot: 0, defence: 1, durability: 55, material: "hide", color: 0xa9774a },
  { key: "hide_jerkin", name: "Hide Jerkin", tile: ITEM_TILE.hideJerkin, slot: 1, defence: 3, durability: 80, material: "hide", color: 0xa9774a },
  { key: "hide_leggings", name: "Hide Leggings", tile: ITEM_TILE.hideLeggings, slot: 2, defence: 2, durability: 75, material: "hide", color: 0xa9774a },
  { key: "hide_boots", name: "Hide Boots", tile: ITEM_TILE.hideBoots, slot: 3, defence: 1, durability: 65, material: "hide", color: 0xa9774a },
  { key: "iron_helm", name: "Iron Helm", tile: ITEM_TILE.ironHelm, slot: 0, defence: 2, durability: 165, material: "iron", color: 0xdcdcdc },
  { key: "iron_cuirass", name: "Iron Cuirass", tile: ITEM_TILE.ironCuirass, slot: 1, defence: 6, durability: 240, material: "iron", color: 0xdcdcdc },
  { key: "iron_greaves", name: "Iron Greaves", tile: ITEM_TILE.ironGreaves, slot: 2, defence: 5, durability: 225, material: "iron", color: 0xdcdcdc },
  { key: "iron_sabatons", name: "Iron Sabatons", tile: ITEM_TILE.ironSabatons, slot: 3, defence: 2, durability: 195, material: "iron", color: 0xdcdcdc },
  { key: "diamond_helm", name: "Diamond Helm", tile: ITEM_TILE.diamondHelm, slot: 0, defence: 3, durability: 363, material: "diamond", color: 0x4de3e3 },
  { key: "diamond_cuirass", name: "Diamond Cuirass", tile: ITEM_TILE.diamondCuirass, slot: 1, defence: 8, durability: 528, material: "diamond", color: 0x4de3e3 },
  { key: "diamond_greaves", name: "Diamond Greaves", tile: ITEM_TILE.diamondGreaves, slot: 2, defence: 6, durability: 495, material: "diamond", color: 0x4de3e3 },
  { key: "diamond_sabatons", name: "Diamond Sabatons", tile: ITEM_TILE.diamondSabatons, slot: 3, defence: 3, durability: 429, material: "diamond", color: 0x4de3e3 },
];

const ARMOR: Readonly<Record<string, ArmorStats>> = Object.freeze(Object.fromEntries(ARMOR_PIECES.map((piece) => [piece.key, Object.freeze({ slot: piece.slot, defence: piece.defence, material: piece.material })])));

/** Armour stats for an item key, or null when it is not worn. */
export function armorOf(key: string | null | undefined): ArmorStats | null {
  return key === null || key === undefined ? null : ARMOR[key] ?? null;
}

/** Share of a blow turned aside by `defence` points of armour, capped at four fifths. */
export function armorReduction(defence: number): number {
  return Math.min(0.8, Math.max(0, defence) * 0.04);
}

function material(key: string, name: string, tile: number, color: number, extra: Partial<Pick<ItemDefinition, "fuel" | "maxStack">> = {}): ItemDefinition {
  return Object.freeze({ key, name, kind: "material", maxStack: extra.maxStack ?? 64, block: null, tool: null, food: null, tile, color, fuel: extra.fuel ?? 0 });
}

function food(key: string, name: string, tile: number, color: number, hunger: number, saturation: number): ItemDefinition {
  return Object.freeze({ key, name, kind: "food", maxStack: 64, block: null, tool: null, food: Object.freeze({ hunger, saturation }), tile, color, fuel: 0 });
}

function tool(type: Exclude<ToolType, "none">, tier: number, tile: number): ItemDefinition {
  const tierName = TIER_NAME[tier]!;
  const key = `${tierName.toLowerCase()}_${type}`;
  return Object.freeze({
    key,
    name: `${tierName} ${type.charAt(0).toUpperCase()}${type.slice(1)}`,
    kind: "tool",
    maxStack: 1,
    block: null,
    tool: Object.freeze({ type, tier, durability: TIER_DURABILITY[tier]!, attackDamage: TOOL_DAMAGE[type][tier]! }),
    food: null,
    tile,
    color: TIER_COLOR[tier]!,
    fuel: tier === 1 ? 10 : 0,
  });
}

const FUEL_BY_BLOCK: Readonly<Record<string, number>> = Object.freeze({ peat: 40, thatch: 10, thatch_slab: 5, thatch_stairs: 10, oak_gate: 15, oak_hatch: 15, signpost: 10, rushes: 3, planks: 15, oak_log: 15, birch_log: 15, pine_log: 15, crafting_table: 15, bookshelf: 15, sapling: 5, dead_bush: 5, white_wool: 5, oak_slab: 7, oak_stairs: 15, oak_door: 10, oak_fence: 15, ladder: 15 });

/** Items that plant a block with a different key (seeds place the first crop stage). */
function planter(key: string, name: string, tile: number, color: number, blockKey: string): ItemDefinition {
  return Object.freeze({ key, name, kind: "material", maxStack: 64, block: blockByKey(blockKey) ?? null, tool: null, food: null, tile, color, fuel: 0 });
}

const BLOCK_ITEMS: readonly ItemDefinition[] = BLOCKS
  .filter((definition, index) => index > 0 && definition.id === index && definition.item === definition.key && definition.key !== "furnace_lit" && !definition.liquid)
  .map((definition) => Object.freeze<ItemDefinition>({ key: definition.key, name: definition.name, kind: "block", maxStack: 64, block: definition, tool: null, food: null, tile: definition.icon, color: definition.color, fuel: FUEL_BY_BLOCK[definition.key] ?? 0 }));

const OTHER_ITEMS: readonly ItemDefinition[] = [
  material("stick", "Stick", ITEM_TILE.stick, 0x8b6a3e, { fuel: 5 }),
  material("coal", "Coal", ITEM_TILE.coal, 0x2b2b2b, { fuel: 80 }),
  material("charcoal", "Charcoal", ITEM_TILE.charcoal, 0x3a2d24, { fuel: 80 }),
  material("iron_ingot", "Iron Ingot", ITEM_TILE.ironIngot, 0xd8d8d8),
  material("gold_ingot", "Gold Ingot", ITEM_TILE.goldIngot, 0xf5d93a),
  material("diamond", "Diamond", ITEM_TILE.diamond, 0x4de3e3),
  material("snowball", "Snowball", ITEM_TILE.snowball, 0xeef7f7, { maxStack: 16 }),
  material("clay_ball", "Clay Ball", ITEM_TILE.clayBall, 0x9ea4b0),
  material("brick", "Brick", ITEM_TILE.brick, 0xb0603f),
  material("string", "String", ITEM_TILE.string, 0xe8e8e8),
  material("spore_powder", "Spore Powder", ITEM_TILE.sporePowder, 0x9a7fc0),
  material("hide", "Hide", ITEM_TILE.hide, 0xa0673e),
  material("drift_silk", "Drift Silk", ITEM_TILE.driftSilk, 0xddd0fb),
  material("driftwing", "Driftwing", ITEM_TILE.driftwing, 0xddd0fb, { maxStack: 1 }),
  material("quill", "Quill", ITEM_TILE.quill, 0xc23a7a),
  material("egg", "Pipwing Egg", ITEM_TILE.egg, 0xe9dfc8),
  ...DYES.map((dye, index) => material(`${dye.key}_dye`, `${dye.name} Dye`, ITEM_TILE.dye + index, dye.color)),
  ...TONICS.map((tonic, index) => material(tonic.key, tonic.name, ITEM_TILE.tonic + index, EFFECTS[tonic.effect].color, { maxStack: 16 })),
  material("wakeheart", "Wakeheart", ITEM_TILE.wakeheart, 0xf6a531),
  material("hearthstone", "Hearthstone", ITEM_TILE.hearthstone, 0xffd98a, { maxStack: 1 }),
  material("chart", "Wayfinder's Chart", ITEM_TILE.chart, 0xe6d3a3, { maxStack: 1 }),
  material("skiff", "Skiff", ITEM_TILE.skiff, 0xc79a5a, { maxStack: 1, fuel: 20 }),
  material("trundle", "Trundle", ITEM_TILE.trundle, 0xc8955a, { maxStack: 1 }),
  // A buckler: boards round an iron boss. Held up (use, held down), it turns what comes from in front, and wears for it.
  Object.freeze({ key: "buckler", name: "Buckler", kind: "tool", maxStack: 1, block: null, tool: Object.freeze({ type: "buckler", tier: 2, durability: 160, attackDamage: 1 }), food: null, tile: ITEM_TILE.buckler, color: 0x9a6f3c, fuel: 0 }) as ItemDefinition,
  ...DYES.map((dye, index) => material(`${dye.key}_skyflare`, `${dye.name} Skyflare`, ITEM_TILE.skyflare + index, dye.color, { maxStack: 16 })),
  material("bowl", "Bowl", ITEM_TILE.bowl, 0x9a7b4f, { fuel: 5 }),
  material("jar", "Jar", ITEM_TILE.jar, 0xbfe3d0, { maxStack: 16 }),
  material("bottled_note", "Bottled Note", ITEM_TILE.bottledNote, 0xcfe6da, { maxStack: 16 }),
  material("amber_shard", "Amber Shard", ITEM_TILE.amberShard, 0xf2a93a),
  material("feather", "Feather", ITEM_TILE.feather, 0xf2f2f2),
  material("riding_pad", "Riding Pad", ITEM_TILE.ridingPad, 0x2f6d70, { maxStack: 1 }),
  material("flint", "Flint", ITEM_TILE.flint, 0x4a4a4a),
  Object.freeze({ key: "angling_rod", name: "Angling Rod", kind: "tool", maxStack: 1, block: null, tool: Object.freeze({ type: "rod", tier: 1, durability: 64, attackDamage: 1 }), food: null, tile: ITEM_TILE.anglingRod, color: 0x9a7b4f, fuel: 0 }) as ItemDefinition,
  Object.freeze({ key: "shears", name: "Shears", kind: "tool", maxStack: 1, block: null, tool: Object.freeze({ type: "shears", tier: 2, durability: 238, attackDamage: 1 }), food: null, tile: ITEM_TILE.shears, color: 0xd8d8d8, fuel: 0 }) as ItemDefinition,
  Object.freeze({ key: "thornbow", name: "Thornbow", kind: "tool", maxStack: 1, block: null, tool: Object.freeze({ type: "bow", tier: 1, durability: 192, attackDamage: 1 }), food: null, tile: ITEM_TILE.thornbow, color: 0x9a7b4f, fuel: 0 }) as ItemDefinition,
  ...ARMOR_PIECES.map((piece) => Object.freeze({ key: piece.key, name: piece.name, kind: "tool", maxStack: 1, block: null, tool: Object.freeze({ type: "armor", tier: 1, durability: piece.durability, attackDamage: 1 }), food: null, tile: piece.tile, color: piece.color, fuel: 0 }) as ItemDefinition),
  material("bucket", "Bucket", ITEM_TILE.bucket, 0xb0b0b0, { maxStack: 16 }),
  material("water_bucket", "Water Bucket", ITEM_TILE.waterBucket, 0x3f76e4, { maxStack: 1 }),
  material("lava_bucket", "Lava Bucket", ITEM_TILE.lavaBucket, 0xd96a1c, { maxStack: 1, fuel: 100 }),
  material("sungrain", "Sungrain", ITEM_TILE.sungrain, 0xe8b84a),
  planter("sungrain_seeds", "Sungrain Seeds", ITEM_TILE.seeds, 0xb8c46a, "sungrain_crop"),
  material("mulch", "Mulch", ITEM_TILE.mulch, 0x5b4a2e),
  food("dewberries", "Dewberries", ITEM_TILE.dewberries, 0x5a6ee0, 2, 1.6),
  food("glowpear", "Glowpear", ITEM_TILE.glowpear, 0x7fe8d0, 3, 3.6),
  food("ribbon_crisp", "Ribbon Crisp", ITEM_TILE.ribbonCrisp, 0x4f8a5a, 2, 2.4),
  food("ember_stew", "Ember Stew", ITEM_TILE.emberStew, 0xd9822e, 7, 8.4),
  food("berry_tart", "Berry Tart", ITEM_TILE.berryTart, 0xb85a8a, 8, 9.6),
  food("comb", "Comb", ITEM_TILE.comb, 0xe8a92c, 3, 3.6),
  food("sweetloaf", "Sweetloaf", ITEM_TILE.sweetloaf, 0xd9973a, 9, 12),
  food("apple", "Apple", ITEM_TILE.apple, 0xe23b2f, 4, 2.4),
  food("bread", "Bread", ITEM_TILE.bread, 0xc48d3f, 5, 6),
  food("raw_shank", "Raw Shank", ITEM_TILE.rawShank, 0xf0a0a0, 3, 1.8),
  food("cooked_shank", "Roast Shank", ITEM_TILE.cookedShank, 0xd28b5a, 8, 12.8),
  food("raw_haunch", "Raw Haunch", ITEM_TILE.rawHaunch, 0xc85050, 3, 1.8),
  food("cooked_haunch", "Seared Haunch", ITEM_TILE.cookedHaunch, 0x7a4a2a, 8, 12.8),
  food("raw_rib", "Raw Rib", ITEM_TILE.rawRib, 0xe07070, 2, 1.2),
  food("cooked_rib", "Grilled Rib", ITEM_TILE.cookedRib, 0xa06040, 6, 9.6),
  food("raw_finlet", "Raw Finlet", ITEM_TILE.rawFinlet, 0x9fc4d4, 2, 0.8),
  food("cooked_finlet", "Seared Finlet", ITEM_TILE.cookedFinlet, 0xd9a25a, 5, 6),
  food("raw_fowl", "Raw Fowl", ITEM_TILE.rawFowl, 0xf0c8b8, 2, 1.2),
  food("cooked_fowl", "Roast Fowl", ITEM_TILE.cookedFowl, 0xd09050, 6, 7.2),
  tool("pickaxe", 1, ITEM_TILE.woodenPickaxe), tool("axe", 1, ITEM_TILE.woodenAxe), tool("shovel", 1, ITEM_TILE.woodenShovel), tool("sword", 1, ITEM_TILE.woodenSword),
  tool("pickaxe", 2, ITEM_TILE.stonePickaxe), tool("axe", 2, ITEM_TILE.stoneAxe), tool("shovel", 2, ITEM_TILE.stoneShovel), tool("sword", 2, ITEM_TILE.stoneSword),
  tool("pickaxe", 3, ITEM_TILE.ironPickaxe), tool("axe", 3, ITEM_TILE.ironAxe), tool("shovel", 3, ITEM_TILE.ironShovel), tool("sword", 3, ITEM_TILE.ironSword),
  tool("pickaxe", 4, ITEM_TILE.diamondPickaxe), tool("axe", 4, ITEM_TILE.diamondAxe), tool("shovel", 4, ITEM_TILE.diamondShovel), tool("sword", 4, ITEM_TILE.diamondSword),
  tool("hoe", 1, ITEM_TILE.woodenHoe), tool("hoe", 2, ITEM_TILE.stoneHoe), tool("hoe", 3, ITEM_TILE.ironHoe), tool("hoe", 4, ITEM_TILE.diamondHoe),
];

export const ITEMS: readonly ItemDefinition[] = Object.freeze([...BLOCK_ITEMS, ...OTHER_ITEMS]);
const ITEM_BY_KEY: ReadonlyMap<string, ItemDefinition> = new Map(ITEMS.map((item) => [item.key, item]));

export function itemByKey(key: string): ItemDefinition | undefined {
  return ITEM_BY_KEY.get(key);
}

export function itemForBlock(definition: BlockDefinition): ItemDefinition | undefined {
  return ITEM_BY_KEY.get(definition.item) ?? (definition.key === "furnace_lit" ? ITEM_BY_KEY.get("furnace") : undefined);
}

/** Creative-mode palette order: every placeable block, then materials, food, and tools. */
export const CREATIVE_ITEMS: readonly string[] = Object.freeze(ITEMS.filter((item) => item.key !== "air" && item.key !== "tilled_soil").map((item) => item.key));

export function blockDefinitionForItem(key: string): BlockDefinition | undefined {
  return blockByKey(key);
}

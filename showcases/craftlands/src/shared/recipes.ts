/** Crafting and smelting recipes. Authority-neutral: pure data plus matching functions over a grid of item keys. */
import { DYES } from "./blocks.js";
import { TONICS } from "./tonics.js";

export interface ItemStack { readonly key: string; readonly count: number; }
export type Grid = readonly (string | null)[];

export interface ShapedRecipe {
  readonly kind: "shaped";
  readonly pattern: readonly string[];
  readonly keys: Readonly<Record<string, readonly string[]>>;
  readonly result: ItemStack;
}

export interface ShapelessRecipe {
  readonly kind: "shapeless";
  readonly ingredients: readonly (readonly string[])[];
  readonly result: ItemStack;
}

export type Recipe = ShapedRecipe | ShapelessRecipe;

export const LOGS = ["oak_log", "birch_log", "pine_log"] as const;
const P = ["planks"] as const;
const S = ["stick"] as const;
const GREENS = ["sungrain_seeds", "rushes", "dandelion", "poppy", "sapling", "dewberries", "dead_bush", "ribbonweed"] as const;
const C = ["cobblestone"] as const;
const I = ["iron_ingot"] as const;
const D = ["diamond"] as const;

function shaped(result: ItemStack, pattern: readonly string[], keys: Record<string, readonly string[]>): ShapedRecipe {
  return Object.freeze({ kind: "shaped", pattern: Object.freeze([...pattern]), keys: Object.freeze({ ...keys }), result: Object.freeze({ ...result }) });
}

function shapeless(result: ItemStack, ingredients: readonly (readonly string[])[]): ShapelessRecipe {
  return Object.freeze({ kind: "shapeless", ingredients: Object.freeze(ingredients.map((entry) => Object.freeze([...entry]))), result: Object.freeze({ ...result }) });
}

function toolSet(material: readonly string[], prefix: string): Recipe[] {
  return [
    shaped({ key: `${prefix}_pickaxe`, count: 1 }, ["MMM", " S ", " S "], { M: material, S }),
    shaped({ key: `${prefix}_axe`, count: 1 }, ["MM", "MS", " S"], { M: material, S }),
    shaped({ key: `${prefix}_shovel`, count: 1 }, ["M", "S", "S"], { M: material, S }),
    shaped({ key: `${prefix}_sword`, count: 1 }, ["M", "M", "S"], { M: material, S }),
    shaped({ key: `${prefix}_hoe`, count: 1 }, ["MM", " S", " S"], { M: material, S }),
  ];
}

export const RECIPES: readonly Recipe[] = Object.freeze([
  shapeless({ key: "planks", count: 4 }, [LOGS]),
  shaped({ key: "stick", count: 4 }, ["P", "P"], { P }),
  shaped({ key: "crafting_table", count: 1 }, ["PP", "PP"], { P }),
  shaped({ key: "torch", count: 4 }, ["C", "S"], { C: ["coal", "charcoal"], S }),
  shaped({ key: "furnace", count: 1 }, ["CCC", "C C", "CCC"], { C }),
  shaped({ key: "chest", count: 1 }, ["PPP", "P P", "PPP"], { P }),
  shaped({ key: "bed", count: 1 }, ["WWW", "PPP"], { W: ["white_wool"], P }),
  shaped({ key: "stone_bricks", count: 4 }, ["SS", "SS"], { S: ["stone"] }),
  shaped({ key: "sandstone", count: 1 }, ["SS", "SS"], { S: ["sand"] }),
  shaped({ key: "bricks", count: 1 }, ["BB", "BB"], { B: ["brick"] }),
  shaped({ key: "snow_block", count: 1 }, ["SS", "SS"], { S: ["snowball"] }),
  shaped({ key: "bookshelf", count: 1 }, ["PPP", "HHH", "PPP"], { P, H: ["hide"] }),
  shaped({ key: "oak_slab", count: 6 }, ["PPP"], { P }),
  shaped({ key: "cobblestone_slab", count: 6 }, ["CCC"], { C }),
  shaped({ key: "stone_brick_slab", count: 6 }, ["BBB"], { B: ["stone_bricks"] }),
  shaped({ key: "sandstone_slab", count: 6 }, ["SSS"], { S: ["sandstone"] }),
  shaped({ key: "brick_slab", count: 6 }, ["BBB"], { B: ["bricks"] }),
  shaped({ key: "basalt_brick_slab", count: 6 }, ["BBB"], { B: ["basalt_bricks"] }),
  shaped({ key: "thatch_slab", count: 6 }, ["TTT"], { T: ["thatch"] }),
  shaped({ key: "brick_stairs", count: 4 }, ["B  ", "BB ", "BBB"], { B: ["bricks"] }),
  shaped({ key: "basalt_brick_stairs", count: 4 }, ["B  ", "BB ", "BBB"], { B: ["basalt_bricks"] }),
  shaped({ key: "sandstone_stairs", count: 4 }, ["S  ", "SS ", "SSS"], { S: ["sandstone"] }),
  shaped({ key: "thatch_stairs", count: 4 }, ["T  ", "TT ", "TTT"], { T: ["thatch"] }),
  shaped({ key: "oak_stairs", count: 4 }, ["P  ", "PP ", "PPP"], { P }),
  shaped({ key: "cobblestone_stairs", count: 4 }, ["C  ", "CC ", "CCC"], { C }),
  shaped({ key: "stone_brick_stairs", count: 4 }, ["B  ", "BB ", "BBB"], { B: ["stone_bricks"] }),
  shaped({ key: "oak_door", count: 1 }, ["PP", "PP", "PP"], { P }),
  shaped({ key: "oak_fence", count: 3 }, ["PSP", "PSP"], { P, S }),
  shaped({ key: "oak_gate", count: 1 }, ["SPS", "SPS"], { P, S }),
  shaped({ key: "oak_hatch", count: 2 }, ["PPP", "PPP"], { P }),
  shaped({ key: "glass_pane", count: 16 }, ["GGG", "GGG"], { G: ["glass"] }),
  shaped({ key: "white_rug", count: 3 }, ["WW"], { W: ["white_wool"] }),
  ...DYES.map((dye) => shaped({ key: `${dye.key}_rug`, count: 3 }, ["WW"], { W: [`${dye.key}_wool`] })),
  shaped({ key: "ladder", count: 3 }, ["S S", "SSS", "S S"], { S }),
  shaped({ key: "signpost", count: 3 }, ["PPP", "PPP", " S "], { P, S }),
  shaped({ key: "lantern", count: 1 }, ["I", "T"], { I, T: ["torch"] }),
  shaped({ key: "bucket", count: 1 }, ["I I", " I "], { I }),
  shaped({ key: "jar", count: 2 }, ["G G", " G "], { G: ["glass"] }),
  ...([["hide", "hide_cap", "hide_jerkin", "hide_leggings", "hide_boots"], ["iron_ingot", "iron_helm", "iron_cuirass", "iron_greaves", "iron_sabatons"], ["diamond", "diamond_helm", "diamond_cuirass", "diamond_greaves", "diamond_sabatons"]] as const).flatMap(([material, head, body, legs, feet]) => [
    shaped({ key: head, count: 1 }, ["MMM", "M M"], { M: [material] }),
    shaped({ key: body, count: 1 }, ["M M", "MMM", "MMM"], { M: [material] }),
    shaped({ key: legs, count: 1 }, ["MMM", "M M", "M M"], { M: [material] }),
    shaped({ key: feet, count: 1 }, ["M M", "M M"], { M: [material] }),
  ]),
  shaped({ key: "angling_rod", count: 1 }, ["  S", " SG", "S G"], { S, G: ["string"] }),
  shaped({ key: "thornbow", count: 1 }, [" SG", "S G", " SG"], { S, G: ["string"] }),
  shaped({ key: "quill", count: 4 }, ["F", "S", "E"], { F: ["flint"], S, E: ["feather"] }),
  shaped({ key: "glowstone", count: 1 }, ["AA", "AA"], { A: ["amber_shard"] }),
  shaped({ key: "bread", count: 1 }, ["GGG"], { G: ["sungrain"] }),
  shaped({ key: "white_wool", count: 1 }, ["SS", "SS"], { S: ["string"] }),
  shapeless({ key: "mossy_cobblestone", count: 1 }, [C, ["sapling"]]),
  shaped({ key: "skiff", count: 1 }, ["P P", "PPP"], { P: ["planks"] }),
  shaped({ key: "bowl", count: 4 }, ["P P", " P "], { P: ["planks"] }),
  shapeless({ key: "ember_stew", count: 1 }, [["bowl"], ["embercap"], ["embercap"]]),
  shaped({ key: "shears", count: 1 }, [" I", "I "], { I: ["iron_ingot"] }),
  shaped({ key: "buckler", count: 1 }, [" P ", "PIP", " P "], { P, I: ["iron_ingot"] }),
  shaped({ key: "riding_pad", count: 1 }, ["HWH", "H H"], { H: ["hide"], W: ["white_wool"] }),
  shaped({ key: "cookfire", count: 1 }, [" S ", "SLS", "CCC"], { S, L: ["oak_log", "birch_log", "pine_log"], C }),
  // Ribbonweed, split and twisted: two lengths of string from three fronds.
  shaped({ key: "string", count: 2 }, ["RRR"], { R: ["ribbonweed"] }),
  // Mulch: any three bits of greenery, rotted down.
  shapeless({ key: "mulch", count: 2 }, [GREENS, GREENS, GREENS]),
  // Tonics: a bowl and the two things that give each its virtue.
  ...TONICS.map((tonic) => shapeless({ key: tonic.key, count: 1 }, [["bowl"], ...tonic.ingredients.map((ingredient) => [ingredient])])),
  shaped({ key: "basalt_bricks", count: 4 }, ["BB", "BB"], { B: ["basalt"] }),
  // Dyes come from flowers, fruit, fungus and coal; two dyes side by side blend into a third.
  shaped({ key: "red_dye", count: 2 }, ["F"], { F: ["poppy"] }),
  shaped({ key: "yellow_dye", count: 2 }, ["F"], { F: ["dandelion"] }),
  shaped({ key: "orange_dye", count: 2 }, ["F"], { F: ["embercap"] }),
  shaped({ key: "blue_dye", count: 1 }, ["F"], { F: ["dewberries"] }),
  shaped({ key: "black_dye", count: 2 }, ["F"], { F: ["coal", "charcoal"] }),
  shaped({ key: "orange_dye", count: 2 }, ["RY"], { R: ["red_dye"], Y: ["yellow_dye"] }),
  shaped({ key: "purple_dye", count: 2 }, ["RB"], { R: ["red_dye"], B: ["blue_dye"] }),
  shaped({ key: "teal_dye", count: 2 }, ["GB"], { G: ["green_dye"], B: ["blue_dye"] }),
  ...DYES.map((dye) => shaped({ key: `${dye.key}_wool`, count: 1 }, ["WD"], { W: ["white_wool"], D: [`${dye.key}_dye`] })),
  // Skyflares: a charge of spore powder under a pinch of dye, on a stick to stand it by.
  ...DYES.map((dye) => shaped({ key: `${dye.key}_skyflare`, count: 2 }, ["DP", " S"], { D: [`${dye.key}_dye`], P: ["spore_powder"], S: ["stick"] })),
  // Amberwork: thread to carry a signal, a lever and a tread plate to give one, a lamp to show it.
  shaped({ key: "amber_thread", count: 6 }, ["SAS"], { S: ["string"], A: ["amber_shard"] }),
  shaped({ key: "lever", count: 1 }, ["S", "C"], { S: ["stick"], C: ["cobblestone"] }),
  shaped({ key: "tread_plate", count: 1 }, ["CC"], { C: ["stone"] }),
  shaped({ key: "glowlamp", count: 1 }, [" G ", "GAG", " G "], { G: ["glass"], A: ["amber_shard"] }),
  shaped({ key: "chime", count: 1 }, ["PPP", "PAP", "PPP"], { P: ["planks"], A: ["amber_shard"] }),
  shaped({ key: "shelf", count: 2 }, ["PPP", "S S"], { P: ["planks"], S: ["stick"] }),
  shaped({ key: "driftwing", count: 1 }, ["KKK", "KSK", "S S"], { K: ["drift_silk"], S: ["stick"] }),
  // A stonewake's heart, caged in silk and ripe glowpears: the one thing of the waking world the Gloam's dusk gives way to.
  shaped({ key: "daystar", count: 1 }, ["KPK", "PWP", "KPK"], { K: ["drift_silk"], P: ["glowpear"], W: ["wakeheart"] }),
  shaped({ key: "wellstone", count: 8 }, ["BAB", "A A", "BAB"], { B: ["stone_bricks"], A: ["amber_shard"] }),
  shaped({ key: "dusk_bricks", count: 4 }, ["DD", "DD"], { D: ["duskstone"] }),
  shapeless({ key: "glowbough_planks", count: 4 }, [["glowbough_log"]]),
  shaped({ key: "chute", count: 1 }, ["P P", "I I", " I "], { P: ["planks"], I: ["iron_ingot"] }),
  shaped({ key: "track", count: 16 }, ["I I", "ISI", "I I"], { I: ["iron_ingot"], S: ["stick"] }),
  shaped({ key: "drive_track", count: 6 }, ["I I", "ISI", "IAI"], { I: ["iron_ingot"], S: ["stick"], A: ["amber_shard"] }),
  shaped({ key: "trundle", count: 1 }, ["P P", "PPP", "I I"], { P: ["planks"], I: ["iron_ingot"] }),
  shaped({ key: "relay", count: 2 }, ["TAT", "SSS"], { T: ["amber_thread"], A: ["amber_shard"], S: ["stone"] }),
  shaped({ key: "contrary", count: 2 }, ["TET", "SSS"], { T: ["amber_thread"], E: ["embercap"], S: ["stone"] }),
  shaped({ key: "shunt", count: 1 }, ["PPP", "CIC", "CAC"], { P: ["planks"], C: ["cobblestone"], I: ["iron_ingot"], A: ["amber_shard"] }),
  // The idol that wakes a stonewake, and the stone made from what it leaves behind.
  shaped({ key: "wake_idol", count: 1 }, ["BAB", "ADA", "BAB"], { B: ["basalt_bricks"], A: ["amber_shard"], D: ["diamond"] }),
  shaped({ key: "hearthstone", count: 1 }, [" A ", "AWA", " A "], { A: ["amber_shard"], W: ["wakeheart"] }),
  shaped({ key: "chart", count: 1 }, ["RRR", "RAR", "RRR"], { R: ["rushes"], A: ["amber_shard"] }),
  shaped({ key: "thatch", count: 1 }, ["RR", "RR"], { R: ["rushes"] }),
  shaped({ key: "string", count: 1 }, ["RRR"], { R: ["rushes"] }),
  shaped({ key: "sporekeg", count: 1 }, ["PSP", "SSS", "PSP"], { P, S: ["spore_powder"] }),
  shaped({ key: "whetstone", count: 1 }, ["AA", "BB"], { A: ["amber_shard"], B: ["basalt"] }),
  shapeless({ key: "berry_tart", count: 1 }, [["sungrain"], ["egg"], ["dewberries"], ["dewberries"]]),
  shapeless({ key: "sweetloaf", count: 1 }, [["bread"], ["comb"], ["comb"]]),
  shaped({ key: "hanging", count: 2 }, [" S ", "SWS", " S "], { S: ["stick"], W: ["white_wool"] }),
  shaped({ key: "taper", count: 2 }, ["S", "C"], { S: ["string"], C: ["comb"] }),
  shaped({ key: "skep", count: 1 }, [" T ", "TTT", "T T"], { T: ["thatch"] }),
  shapeless({ key: "dirt", count: 4 }, [["gravel"], ["sand"], ["clay_ball"], ["clay_ball"]]),
  ...toolSet(P, "wooden"),
  ...toolSet(C, "stone"),
  ...toolSet(I, "iron"),
  ...toolSet(D, "diamond"),
]);

export interface SmeltingRecipe { readonly input: string; readonly output: ItemStack; readonly seconds: number; readonly xp: number; }

export const SMELTING: readonly SmeltingRecipe[] = Object.freeze([
  { input: "iron_ore", output: { key: "iron_ingot", count: 1 }, seconds: 10, xp: 0.7 },
  { input: "gold_ore", output: { key: "gold_ingot", count: 1 }, seconds: 10, xp: 1 },
  { input: "cobblestone", output: { key: "stone", count: 1 }, seconds: 10, xp: 0.1 },
  { input: "sand", output: { key: "glass", count: 1 }, seconds: 10, xp: 0.1 },
  { input: "oak_log", output: { key: "charcoal", count: 1 }, seconds: 10, xp: 0.15 },
  { input: "birch_log", output: { key: "charcoal", count: 1 }, seconds: 10, xp: 0.15 },
  { input: "pine_log", output: { key: "charcoal", count: 1 }, seconds: 10, xp: 0.15 },
  { input: "clay_ball", output: { key: "brick", count: 1 }, seconds: 10, xp: 0.3 },
  { input: "raw_shank", output: { key: "cooked_shank", count: 1 }, seconds: 10, xp: 0.35 },
  { input: "raw_haunch", output: { key: "cooked_haunch", count: 1 }, seconds: 10, xp: 0.35 },
  { input: "raw_rib", output: { key: "cooked_rib", count: 1 }, seconds: 10, xp: 0.35 },
  { input: "raw_fowl", output: { key: "cooked_fowl", count: 1 }, seconds: 10, xp: 0.35 },
  { input: "raw_finlet", output: { key: "cooked_finlet", count: 1 }, seconds: 8, xp: 0.35 },
  { input: "ribbonweed", output: { key: "ribbon_crisp", count: 1 }, seconds: 5, xp: 0.1 },
  { input: "cactus", output: { key: "green_dye", count: 1 }, seconds: 10, xp: 0.2 },
].map((recipe) => Object.freeze({ ...recipe, output: Object.freeze({ ...recipe.output }) })));

const SMELT_BY_INPUT: ReadonlyMap<string, SmeltingRecipe> = new Map(SMELTING.map((recipe) => [recipe.input, recipe]));

export function smeltingFor(input: string | null): SmeltingRecipe | null {
  return input === null ? null : SMELT_BY_INPUT.get(input) ?? null;
}

interface Trimmed { readonly width: number; readonly height: number; readonly cells: readonly (string | null)[]; }

function trimGrid(grid: Grid, size: number): Trimmed | null {
  let minX = size;
  let minY = size;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    if ((grid[y * size + x] ?? null) === null) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (maxX < 0) return null;
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const cells: (string | null)[] = [];
  for (let y = minY; y <= maxY; y += 1) for (let x = minX; x <= maxX; x += 1) cells.push(grid[y * size + x] ?? null);
  return { width, height, cells };
}

function matchesShaped(recipe: ShapedRecipe, trimmed: Trimmed, mirrored: boolean): boolean {
  const height = recipe.pattern.length;
  const width = Math.max(...recipe.pattern.map((row) => row.length));
  if (width !== trimmed.width || height !== trimmed.height) return false;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const row = recipe.pattern[y]!;
    const symbol = row[mirrored ? width - 1 - x : x] ?? " ";
    const cell = trimmed.cells[y * width + x] ?? null;
    if (symbol === " ") { if (cell !== null) return false; continue; }
    const allowed = recipe.keys[symbol];
    if (allowed === undefined || cell === null || !allowed.includes(cell)) return false;
  }
  return true;
}

function matchesShapeless(recipe: ShapelessRecipe, grid: Grid): boolean {
  const present = grid.filter((cell): cell is string => cell !== null);
  if (present.length !== recipe.ingredients.length) return false;
  const remaining = [...recipe.ingredients];
  for (const cell of present) {
    const index = remaining.findIndex((options) => options.includes(cell));
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return remaining.length === 0;
}

/** Finds the recipe whose inputs match a square crafting grid (2 × 2 or 3 × 3) of item keys. */
export function matchRecipe(grid: Grid, size: number): Recipe | null {
  const trimmed = trimGrid(grid, size);
  if (trimmed === null) return null;
  for (const recipe of RECIPES) {
    if (recipe.kind === "shapeless") { if (matchesShapeless(recipe, grid)) return recipe; continue; }
    if (recipe.pattern.length > size || Math.max(...recipe.pattern.map((row) => row.length)) > size) continue;
    if (matchesShaped(recipe, trimmed, false) || matchesShaped(recipe, trimmed, true)) return recipe;
  }
  return null;
}

export interface RecipeCell { readonly cell: number; readonly options: readonly string[]; }

/**
 * Where a recipe's ingredients go on a `size` × `size` crafting grid (cell indices are row-major on a
 * 3-wide grid, as the grid is stored), or null when it does not fit.
 */
export function recipeLayout(recipe: Recipe, size: number): readonly RecipeCell[] | null {
  const cells: RecipeCell[] = [];
  if (recipe.kind === "shapeless") {
    if (recipe.ingredients.length > size * size) return null;
    recipe.ingredients.forEach((options, index) => cells.push({ cell: Math.floor(index / size) * 3 + (index % size), options }));
    return cells;
  }
  const height = recipe.pattern.length;
  const width = Math.max(...recipe.pattern.map((row) => row.length));
  if (width > size || height > size) return null;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const symbol = recipe.pattern[y]![x] ?? " ";
    if (symbol === " ") continue;
    cells.push({ cell: y * 3 + x, options: recipe.keys[symbol] ?? [] });
  }
  return cells;
}

/**
 * Chooses a concrete item for every cell from what is on hand, `sets` times over. Returns the item per
 * cell, or null when the stock falls short.
 */
export function planRecipe(layout: readonly RecipeCell[], available: (key: string) => number, sets = 1): readonly string[] | null {
  const used = new Map<string, number>();
  const chosen: string[] = [];
  for (const { options } of layout) {
    const key = options.find((option) => available(option) - (used.get(option) ?? 0) >= sets);
    if (key === undefined) return null;
    used.set(key, (used.get(key) ?? 0) + sets);
    chosen.push(key);
  }
  return chosen;
}

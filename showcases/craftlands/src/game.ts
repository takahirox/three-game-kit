import { Runtime as ClientRuntime } from "@three-game-kit/client";
import { createDebugDevToolsClientFeature } from "@three-game-kit/client/advanced";
import { createAudioFeature, type AudioRuntime } from "@three-game-kit/client/audio";
import { createGameFlowClientFeature, createHealthClientFeature, createHudFeature, type HudAdapter } from "@three-game-kit/client/gameplay";
import { createSaveLoadClientFeature } from "@three-game-kit/client/genre";
import { createInputFeature, createMovementInput, createSemanticActionInput } from "@three-game-kit/client/input";
import { createParticleFeature } from "@three-game-kit/client/particles";
import { createRenderingFeature } from "@three-game-kit/client/rendering";
import {
  createDeterministicPresentationFrameSource,
  createTelemetryStore,
  defineFeatureConfiguration,
  type ClientFeatureDescriptor,
  type ClientFeatureSetupContext,
  type RuntimeErrorRecord,
} from "@three-game-kit/core";
import { createDebugDevToolsRuntime, type DebugSnapshot } from "@three-game-kit/shared/advanced";
import { createGameFlowRuntime, createHealthRuntime, createHudStateStore } from "@three-game-kit/shared/gameplay";
import { createSaveLoadRuntime, type SaveAdapter, type SaveValue } from "@three-game-kit/shared/genre";
import type { CraftlandsRenderer, CraftlandsRendererInspection } from "./client/renderer.js";
import { FLUID_REACH, LEVER, LEVER_ON, STONE_BRICKS, TREAD_PLATE, TREAD_PLATE_DOWN, fluidId, type Fluid } from "./shared/blocks.js";
import { CHIME, CHUTE, CONTRARY, COOKFIRE, DAYSTAR, DAYSTAR_LIT, DUSKSTONE, FLOATLEAF, GLOAM_TURF, GLOWSTONE, RIBBONWEED, GLOWLAMP_LIT, STILLPOOL, WELLSTONE, SHUNT, SHUNT_ARM, SHUNT_DIRECTIONS, WAKE_IDOL, chuteWay, shuntDirection } from "./shared/blocks.js";
import { SHORN_TICKS } from "./shared/mobs.js";
import { planAmberwork, signalTouches } from "./shared/amberwork.js";
import { CART_TOP_SPEED, isTrack, stepCart, trackPoint, trackShape, type Cart } from "./shared/tracks.js";
import { SIGN_MARKS, SIGN_READ_RANGE, signMarkName, tidySignText } from "./shared/signs.js";
import { BLANK_HANGING, HANGING_CELLS, HANGING_PAINTS, HANGING_VIEW_RANGE, hangingSide, tidyHanging } from "./shared/hangings.js";
import { DEEPBREATH_PACE, EFFECTS, EFFECT_KINDS, FLEET_PACE, MENDING_INTERVAL_TICKS, STONESKIN_SHARE, tonicEffect, type EffectKind } from "./shared/tonics.js";
import { DYES, GLASS, ICE, SAND, SNOW_LAYER } from "./shared/blocks.js";
import { AIR, AMBER_ORE, BED, BEDROCK, CACTUS, CHEST, COAL_ORE, COBBLESTONE, SKEP, SKEP_FULL, CRAFTING_TABLE, DEWBERRY_BUSH, DEWBERRY_BUSH_RIPE, DIAMOND_ORE, GOLD_ORE, DIRT, FACING_OFFSET, FURNACE, FURNACE_LIT, GRASS, IRON_ORE, LADDER, LANTERN, LOG, OAK_DOOR, OAK_FENCE, OAK_SLAB, OAK_STAIRS, OBSIDIAN, PLANKS, STONE, SUNGRAIN, TILLED_SOIL, TILLED_SOIL_WET, RUSHES, RUSH_STALK, SPOREKEG, TORCH, WATER, WHETSTONE, blockById, blockByKey, canHarvest, fluidHeight, isFullCube, miningSeconds, type BlockDefinition, type ToolType } from "./shared/blocks.js";
import { Container, GRADE_NAMES, MAX_GRADE, clickSlot, gradeOf, honingCost, sameItem, stack, tidySlots, transferStack, wearOf, wearTool, withGrade, type SlotValue } from "./shared/inventory.js";
import { CREATIVE_ITEMS, armorOf, armorReduction, itemByKey, itemForBlock } from "./shared/items.js";
import { MOB_DEFINITIONS, SQUALL_PASSES, createMob, createMobRng, damageMob, deserializeMobs, feedMob, serializeMobs, spawnMobs, stepMobs, type Mob, type MobKind } from "./shared/mobs.js";
import { hash3 } from "./shared/noise.js";
import { peddlerName, peddlerOffers } from "./shared/barter.js";
import { askDaysLeft, askPeriod, hamletAsk } from "./shared/asks.js";
import { CHART_REACH, CHARTED_AFIELD, CHARTED_MOST, packCharted, unpackCharted } from "./shared/charting.js";
import { bodyInLiquid, boxIntersectsBlock, boxIntersectsBoxes, moveWithCollision, overlapsSolid, vec3 } from "./shared/physics.js";
import { RECIPES, matchRecipe, planRecipe, recipeLayout, smeltingFor } from "./shared/recipes.js";
import { collisionBoxes, facingFromYaw } from "./shared/shapes.js";
import {
  AUTOSAVE_TICKS, DAY_TICKS, DEFAULT_SEED, DT, NEUTRAL_HELD, NEUTRAL_MOVE, PLAYER_ID, SAVE_SLOT, SAVE_VERSION, START_TIME, TUNING, bearingOf, formatClock, xpForLevel,
  type Action, type CraftlandsEvent, type DayNote, type HamletAsk, type Place, type CraftlandsSnapshot, type FurnaceSnapshot, type GameMode, type HeldInput, type ItemEntitySnapshot, type MobSnapshot, type MoveInput, type Phase, type Scenario, type Screen, type TargetSnapshot, type Waymark, type WeatherKind,
} from "./shared/state.js";
import { BIOME, BIOME_NAMES, CHUNK, GLOAM_Z, HEIGHT, SEA_LEVEL, realmAt, stampTree, treeKindFor, type Realm } from "./shared/terrain.js";
import { SKYLINE_STRIDE, World, isChestState, type ChestState, type FurnaceState, type Vec3 } from "./shared/world.js";
import type { Structure, StructureKind } from "./shared/structures.js";
import { HAMLET_SIGN, STRUCTURE_CELL } from "./shared/structures.js";

const MAX_STEPS = 1_200;
const ACTIONS: readonly Action[] = Object.freeze([
  "jump", "jump-end", "attack-start", "attack-end", "use-start", "use-end", "sprint-start", "sprint-end", "sneak-start", "sneak-end",
  "select-1", "select-2", "select-3", "select-4", "select-5", "select-6", "select-7", "select-8", "select-9",
  "next-slot", "previous-slot", "drop", "inventory", "escape", "start", "continue", "respawn", "save", "quit", "toggle-perspective", "toggle-debug", "toggle-hud", "chat", "fly-toggle", "pick",
]);
const EMPTY = defineFeatureConfiguration<Readonly<Record<string, never>>>({
  defaultValue: () => Object.freeze({}),
  parse(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value) && Reflect.ownKeys(value).length === 0
      ? { ok: true as const, value: Object.freeze({}) }
      : { ok: false as const, issues: [{ path: [], code: "empty-object-required" }] };
  },
});
const HOTBAR = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8]);
/** Milestones: id, title, description, and the item that unlocks it when first obtained. */
/** How a note that never saw the place speaks of it. */
const LANDMARK_RUMOUR: Readonly<Record<StructureKind, string>> = Object.freeze({ tower: "a watchtower", camp: "a wayfarer's camp", shrine: "a shrine in the sand", hut: "a hut", stones: "a ring of standing stones", plot: "a tended plot", hamlet: "a hamlet", delving: "an old delving", court: "a quiet court", spire: "a spire", barge: "a sunken barge" });
/** One pull in so many brings up a bottle with a note in it, and how many cells of country round the reader a note can speak of. */
const NOTE_CHANCE = 0.08;
const NOTE_REACH = 6;
const LANDMARK_ICON: Readonly<Record<StructureKind, string>> = Object.freeze({ tower: "stone_bricks", camp: "bed", shrine: "sandstone", hut: "oak_door", stones: "glowstone", plot: "sungrain", hamlet: "thatch", delving: "track", court: "wellstone", spire: "dusk_bricks", barge: "planks" });

const MOB_KIND_COUNT = Object.keys(MOB_DEFINITIONS).length;

export const MILESTONES: readonly Readonly<{ id: string; title: string; description: string; item: string; icon?: string }>[] = Object.freeze([
  // In the order a new wayfarer is nudged through them; the HUD shows the first one still open as the next goal.
  { id: "wood", title: "First Timber", description: "Bring down a tree and pocket the log", item: "oak_log" },
  { id: "planks", title: "A Place to Work", description: "Saw planks and build a workbench", item: "crafting_table" },
  { id: "pickaxe", title: "Break Ground", description: "Lash planks and sticks into a pickaxe", item: "wooden_pickaxe" },
  { id: "torch", title: "Hold Back the Dusk", description: "Make a torch from coal and a stick", item: "torch" },
  { id: "food", title: "Square Meal", description: "Eat something", item: "*ate", icon: "apple" },
  { id: "furnace", title: "Stoke the Kiln", description: "Stack cobblestone into a furnace", item: "furnace" },
  { id: "door", title: "A Door of One's Own", description: "Hang a door", item: "*door", icon: "oak_door" },
  { id: "tilled", title: "Turned Earth", description: "Till a patch of soil with a hoe", item: "*tilled", icon: "wooden_hoe" },
  { id: "harvest", title: "First Harvest", description: "Reap ripe sungrain", item: "*harvest", icon: "sungrain" },
  { id: "cache", title: "Something Left Behind", description: "Open the cache at a landmark", item: "*cache", icon: "chest" },
  { id: "iron", title: "Ironworks", description: "Smelt your first iron ingot", item: "iron_ingot" },
  { id: "iron-pickaxe", title: "Harder Edge", description: "Forge an iron pickaxe", item: "iron_pickaxe" },
  { id: "monster", title: "Night Watch", description: "Drive off a creature of the dusk", item: "*kill", icon: "iron_sword" },
  { id: "diamond", title: "Deep Sparkle", description: "Pry a diamond out of the deep rock", item: "diamond" },
  { id: "amber", title: "Light in the Basalt", description: "Chip an amber shard out of the deep", item: "amber_shard" },
  { id: "honed", title: "A Finer Edge", description: "Hone a tool on a whetstone", item: "*honed", icon: "whetstone" },
  { id: "trundle", title: "Rolling Stock", description: "Ride a trundle along a track", item: "*rolled", icon: "trundle" },
  { id: "skiff", title: "Out on the Water", description: "Climb aboard a skiff", item: "*rowed", icon: "skiff" },
  { id: "barter", title: "Fair Exchange", description: "See what a peddler has set out", item: "*barter", icon: "lantern" },
  { id: "catch", title: "First Catch", description: "Land something with an angling rod", item: "*catch", icon: "angling_rod" },
  { id: "roused", title: "What Sleeps in Basalt", description: "Feed amber to a wake idol", item: "*roused", icon: "wake_idol" },
  { id: "stonefall", title: "Stonefall", description: "Bring a stonewake down and take its heart", item: "wakeheart" },
  { id: "tonic", title: "First Draught", description: "Mix a tonic in a bowl and drink it", item: "*tonic", icon: "fleetfoot_tonic" },
  { id: "sign", title: "Wayside Words", description: "Plant a signpost and write on it", item: "*sign", icon: "signpost" },
  { id: "hamlet", title: "Among Friends", description: "Find a hamlet", item: "*hamlet", icon: "thatch" },
  { id: "relay", title: "Second Thoughts", description: "Send a signal through a relay or a contrary", item: "*relayed", icon: "relay" },
  { id: "shunt", title: "Heave-Ho", description: "Shove a block with a shunt", item: "*shunted", icon: "shunt" },
  { id: "chime", title: "First Notes", description: "Set a chime ringing", item: "*chime", icon: "chime" },
  { id: "glowjar", title: "Borrowed Light", description: "Carry a jar into the Reedmire after dark and sweep it through the fireflies", item: "glowjar", icon: "glowjar" },
  { id: "aurora", title: "Lights Over the Frost", description: "Stand out in the Frostfield on a clear night and look up", item: "*aurora", icon: "snowball" },
  { id: "towed", title: "Shell and Wake", description: "Hold ribbonweed out to a paddleback in deep water, and let it tow you", item: "*towed", icon: "ribbonweed" },
  { id: "rode", title: "In the Saddle", description: "Win a loper with an apple, saddle it with a riding pad and ride", item: "*rode", icon: "riding_pad" },
  { id: "mended", title: "Make Do and Mend", description: "Lay two worn tools of a kind on the grid to make one good one", item: "*mended", icon: "iron_pickaxe" },
  { id: "sheared", title: "Close Shave", description: "Clip a tuftram's fleece with shears", item: "*sheared", icon: "shears" },
  { id: "stilled", title: "Still Water", description: "Ring water with eight wellstones and quiet it with amber", item: "*stilled", icon: "wellstone" },
  { id: "befriended", title: "Good Company", description: "Feed a snuffler until it takes to you", item: "*befriended", icon: "dewberries" },
  { id: "nosed", title: "A Nose for It", description: "Dig up what your snuffler has found", item: "*nosed", icon: "iron_ore" },
  { id: "glided", title: "On the Wind", description: "Ride a driftwing through the air", item: "*glided", icon: "driftwing" },
  { id: "crossed", title: "The Other Shore", description: "Sink through a stillpool into the Gloam", item: "*crossed", icon: "gloam_turf" },
  { id: "daybreak", title: "Daybreak", description: "Kindle a daystar high over the Gloam and bring that realm its morning", item: "*daybreak", icon: "daystar" },
  { id: "chute", title: "Hands Free", description: "Let a chute carry something into a chest or a furnace", item: "*chute", icon: "chute" },
  { id: "shelf", title: "Pride of Place", description: "Stand something on a shelf", item: "*shelved", icon: "shelf" },
  { id: "fireside", title: "Fireside Supper", description: "Cook something over a cookfire", item: "*fireside", icon: "cookfire" },
  { id: "lamp", title: "First Glow", description: "Light a glowlamp from a lever or a tread plate", item: "*lamp", icon: "glowlamp" },
  { id: "skyflare", title: "Colour Overhead", description: "Send a skyflare up", item: "*skyflare", icon: "red_skyflare" },
  { id: "hanging", title: "A Hand for It", description: "Paint a hanging", item: "*painted", icon: "hanging" },
  { id: "comb", title: "Smoke and Shears", description: "Cut comb from a skep", item: "*comb", icon: "comb" },
  { id: "buckler", title: "Turned Aside", description: "Meet a blow with a raised buckler", item: "*turned", icon: "buckler" },
  { id: "note", title: "Word from the Water", description: "Read a note the water gave up", item: "*note", icon: "bottled_note" },
  { id: "told", title: "As the Note Said", description: "Find a place a note told of", item: "*told", icon: "chart" },
  { id: "ask", title: "A Good Turn", description: "Bring a hamlet what it asks for", item: "*ask", icon: "bread" },
  { id: "afield", title: "Far Afield", description: "Walk four hundred chunks of country", item: "*afield", icon: "chart" },
]);
const MAIN = Object.freeze(Array.from({ length: 27 }, (_, index) => 9 + index));
/** The chronicle keeps this many lines, each this long at most. */
const CHRONICLE_MOST = 240;
const CHRONICLE_LINE = 80;
/** How near a heading the wayfarer must come for it to count as reached. */
const HEADING_REACH = 10;
/** The order a tidied pack is laid out in: the order of the creative stores. */
const TIDY_RANK: ReadonlyMap<string, number> = new Map(CREATIVE_ITEMS.map((key, index) => [key, index] as const));
/** Harm that armour cannot meet. */
const UNARMOURED_SOURCES: ReadonlySet<string> = new Set(["fall", "void", "drowning", "starvation", "lava", "command", "restore"]);

export interface CraftlandsRuntimeInspection { readonly lifecycleState: string; readonly installedFeatureIds: readonly string[]; readonly scheduleSystemIds: readonly string[]; readonly schedulerTick: number; readonly debugProviders: readonly string[]; }
export interface CraftlandsWorldInspection { readonly seed: number; readonly loadedChunks: number; readonly editCount: number; readonly spawn: Vec3; readonly blockEntities: number; readonly simulationDistance: number; }
export interface CraftlandsSaveInspection { readonly ready: boolean; readonly lastLoad: string | null; readonly lastSave: string | null; readonly hasSave: boolean; readonly editCount: number; }
export interface CraftlandsLeakInspection { readonly activeListeners: number; readonly activeFeatures: number; readonly disposed: boolean; }
export type SlotContainer = "inventory" | "craft" | "furnace-input" | "furnace-fuel" | "furnace-output" | "craft-result" | "creative" | "chest" | "armor";

export interface CraftlandsGame {
  readonly disposed: boolean;
  readonly world: World;
  advance(seconds: number): number;
  present(timestampMs: number): boolean;
  start(): void;
  continueWorld(): void;
  setMove(x: number, z: number): void;
  setLook(yaw: number, pitch: number): void;
  look(deltaYaw: number, deltaPitch: number): void;
  setHeld(patch: Partial<HeldInput>): void;
  press(action: Action): void;
  clickSlot(container: SlotContainer, index: number, button: "left" | "right", shift: boolean): void;
  fillRecipe(index: number, all?: boolean): boolean;
  /** Swaps what a slot holds with a belt slot (a number key pressed over it); from the creative stores, fills the belt slot. */
  beltSwap(container: SlotContainer, index: number, belt: number): boolean;
  /** Gathers matching stacks from the rest of the pack into a pack slot, up to a full stack (a double click). */
  gatherStack(index: number): boolean;
  /** Puts the pack proper (not the belt), or the open chest, in order: like stacks pressed together, gaps closed. */
  tidy(container: "inventory" | "chest"): boolean;
  /** Makes a place (by its `Place` id) the wayfarer's heading, or with null gives the heading up; false if nothing changed. */
  setHeading(id: string | null): boolean;
  /** The chunks the wayfarer has walked near ("cx,cz"): what the unrolled chart shows. A live view; do not change it. */
  charted(): ReadonlySet<string>;
  /** Puts away into the open chest everything in the pack proper of a kind the chest already holds. */
  stowPack(): boolean;
  /** Sets down what the open signpost says; `mark` puts it on the ribbon and chart as a waymark of the wayfarer's own. */
  writeSign(text: string, mark?: boolean): boolean;
  /** Sets down the picture painted on the open hanging (256 hex digits, row by row) and closes the easel; false if it asks for a paint that is not to hand. */
  paintHanging(picture: string): boolean;
  /** Makes one of the open peddler's swaps (as many times as the pack covers with `all`); false if it cannot be made. */
  trade(index: number, all?: boolean): boolean;
  /** Hands the hamlet whose peddler is open what it asks for, if the pack holds it and it has not been brought already. */
  answerAsk(): boolean;
  command(text: string): void;
  /** Puts things in the pack; `damage` is a tool's packed wear and edge, for setting up worn or honed ones. */
  give(key: string, count: number, damage?: number): void;
  setMode(mode: GameMode): void;
  setSimulationDistance(chunks: number): void;
  /** The way to face from a spot for the longest look at the country: of eight ways, the one whose ground lies lowest ahead. */
  openFacing(x: number, z: number): number;
  /** Saves the open world at once, without waiting for a tick: for when the page is about to be put away. False on the title screen. */
  saveNow(reason: string): boolean;
  /** Whether a block-high step met while walking is hopped without the jump being asked for. */
  setAutoHop(on: boolean): void;
  loadScenario(id: Scenario): void;
  setTimeOfDay(fraction: number): void;
  snapshot(): CraftlandsSnapshot;
  setPeaceful(peaceful: boolean): void;
  events(): readonly CraftlandsEvent[];
  ruleFailures(): readonly Readonly<{ tick: number; message: string }>[];
  errors(): readonly RuntimeErrorRecord[];
  debugSnapshot(): DebugSnapshot | null;
  inspectRuntime(): CraftlandsRuntimeInspection;
  inspectRenderer(): CraftlandsRendererInspection | null;
  inspectWorld(): CraftlandsWorldInspection;
  nearestLandmark(kind?: StructureKind): Structure | null;
  /** Every landmark found and every one a note has told of: the wayfarer's own realm first, and nearest first within a realm. */
  places(): readonly Place[];
  /** The chronicle: what is worth telling of the journey, day by day, oldest first. */
  chronicle(): readonly DayNote[];
  blockAt(x: number, y: number, z: number): string;
  /** What the long view remembers of the four-block cell round a column in a changed chunk that has been let go: null where nothing is remembered. */
  skylineAt(x: number, z: number): Readonly<{ ground: number; groundKey: string; top: number; topKey: string; beacon: number }> | null;
  inspectSave(): CraftlandsSaveInspection;
  inspectInventory(): Readonly<Record<string, number>>;
  inspectLeaks(): CraftlandsLeakInspection;
  subscribe(listener: (event: CraftlandsEvent) => void): () => void;
  dispose(): void;
}

export interface CraftlandsGameOptions {
  readonly renderer?: CraftlandsRenderer;
  readonly hudAdapter: HudAdapter;
  readonly saveAdapter: SaveAdapter;
  readonly seed?: number;
  readonly simulationDistance?: number;
  readonly testMode?: boolean;
  /** Optional public Audio Feature runtime; the host maps rule events to synthesised clips. */
  readonly audio?: AudioRuntime;
}

type Contribution = ClientFeatureDescriptor<Readonly<Record<string, never>>>["runtimeContributions"][number];

function feature(id: string, description: string, contribution: Contribution): ClientFeatureDescriptor<Readonly<Record<string, never>>> {
  return Object.freeze({
    id,
    description,
    runtimeContributions: Object.freeze([contribution]),
    requires: Object.freeze([]),
    conflicts: Object.freeze([]),
    configuration: EMPTY,
    setup({ ledger }: ClientFeatureSetupContext<Readonly<Record<string, never>>>): void { ledger.activateSystem(contribution.id); },
    dispose(): void { /* nothing to release */ },
  });
}

function clampUnit(value: number): number {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

interface ItemEntity { id: number; key: string; count: number; damage: number; position: Vec3; velocity: Vec3; age: number; pickupDelay: number; }
/** The angling rod's float. `wait` counts down to the next bite; `bite` is how long the catch stays on. */
interface Bobber { position: Vec3; velocity: Vec3; state: "flying" | "floating" | "snagged"; wait: number; bite: number; }
/** What the water gives up, by the upper bound of the roll that lands on it. */
const CATCHES: readonly (readonly [number, string, number, number])[] = [
  [0.7, "raw_finlet", 1, 1], [0.78, "string", 1, 2], [0.84, "stick", 1, 2], [0.88, "bowl", 1, 1], [0.92, "hide", 1, 1], [0.97, "amber_shard", 1, 2], [1, "iron_ingot", 1, 1],
];

/** A lit sporekeg, loose in the world until its fuse runs out. `position` is the middle of its underside. */
interface Keg { id: number; position: Vec3; velocity: Vec3; fuse: number; }
const KEG_FUSE_TICKS = 80;
/** How many blocks a shunt shoves in a row, and how hard it tosses whoever it carries (blocks a second). */
const SHUNT_REACH = 8;
/** Blocks a shunt cannot budge: obsidian, and whatever keeps things inside it or answers to where it stands. */
const SHUNT_FAST: ReadonlySet<number> = new Set([OBSIDIAN, CHEST, FURNACE, FURNACE_LIT, WAKE_IDOL]);
const SHUNT_TOSS = 10;
/** How long a relay or a contrary holds a change before passing it on, in ticks; each use steps it to the next. */
export const RELAY_WAITS: readonly number[] = Object.freeze([12, 24, 48, 96]);
/** Doors, gates and hatches all swing open and shut, by hand or on an amber signal. */
const swings = (definition: BlockDefinition): boolean => definition.shape === "door" || definition.shape === "gate" || definition.shape === "hatch";
/** Trunks hold leaves up: foliage further than this many steps through other foliage from any log withers. */
const LOGS: ReadonlySet<number> = new Set(["oak_log", "birch_log", "pine_log", "glowbough_log"].map((key) => blockByKey(key)!.id));
const FOLIAGE: ReadonlySet<number> = new Set(["oak_leaves", "birch_leaves", "pine_leaves", "glowbough_leaves"].map((key) => blockByKey(key)!.id));
/** How long a stillpool takes to draw the wayfarer under, in ticks, and how bright the Gloam's unending dusk counts as daylight. */
const STILLPOOL_TICKS = 70;
/** The odds that a snuffler fed by hand takes to the wayfarer. */
const FRIEND_CHANCE = 1 / 3;
/** What a snuffler's nose is good for, best first; how far it reaches sideways and down; and how often it tries. */
const SCENTS: readonly number[] = Object.freeze([DIAMOND_ORE, GOLD_ORE, AMBER_ORE, IRON_ORE, COAL_ORE]);
const SCENT_REACH = 7;
const SCENT_DEPTH = 12;
const SCENT_TICKS = 600;
/** A driftwing spread in the air: its level speed and sink in blocks a second, and how much of each a full dive adds. */
/** One shower in three is a storm; while it is at its height a bolt comes down every eight seconds or so, somewhere within earshot. */
const STORM_SHARE = 0.34;
/**
 * Morning mist. It gathers before sunrise on a share of mornings (most of them over the Reedmire, never the first), stands through
 * sunrise and lifts by mid-morning; it lies in the low ground, thinning out above MIST_TOP. Its veil halves the daylight that reaches
 * the night's creatures, so they do not wither until it lifts.
 */
const MIST_SHARE = 0.4;
const MIST_SHARE_FEN = 0.85;
const MIST_GATHERS = 0.19;
const MIST_LIFTS = 0.32;
const MIST_TOP = 86;
const MIST_VEIL = 0.5;
const eased = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const STRIKE_MEAN_TICKS = 480;
const STRIKE_NEAR = 14;
const STRIKE_FAR = 72;
/** What a bolt does to anything within three blocks of where it lands. */
const STRIKE_REACH = 3;
const STRIKE_HARM = 8;
/** A daystar takes forty seconds of the wayfarer's company to kindle, and loses ground as fast as it gained it while they are away. */
export /** How long a paddleback tows for one ribbon of weed. */
const TOW_TICKS = 2400;
const TOW_FLAGGING = 300;
const KINDLE_TICKS = 2400;
const KINDLE_REACH = 6;
const KINDLE_LOSS = 1;
/** How far above everything around it a daystar must stand before it will catch. */
const KINDLE_CLEAR = 8;
/** Daylight in the Gloam once it has a morning. */
const GLOAM_MORNING = 0.92;
const GLIDE_SPEED = 7.5;
/** Hauling out of the water: the pace of the rise, and how far above the feet a bank's top may be (a block above the water, no more). */
const HAUL_SPEED = 3.6;
const HAUL_REACH = 1.5;
const GLIDE_SINK = 1.3;
const GLIDE_DIVE = 12;
const GLOAM_DAYLIGHT = 0.5;
const LEAF_REACH = 5;
/** What shears lift whole instead of shredding: leaves and the small plants that otherwise leave nothing behind. */
const SHEARABLE: ReadonlySet<number> = new Set([...FOLIAGE, ...["short_grass", "dead_bush"].map((key) => blockByKey(key)?.id ?? -1).filter((id) => id >= 0)]);
const NO_HANGINGS: CraftlandsSnapshot["hangings"] = Object.freeze([]);
/** What is said over a wayfarer by the harm that ended them (creatures are named where they are met). */
const EPITAPHS: Readonly<Record<string, string>> = Object.freeze({
  fall: "The ground came up too fast",
  drowning: "The water kept you",
  starvation: "An empty belly, too long",
  lava: "The molten rock took you",
  fire: "The fire had you",
  lightning: "The storm singled you out",
  void: "You fell out of the world",
  quill: "A thornback's quill found you",
  boulder: "A hurled boulder found you",
  explosion: "Too near the blast",
  sting: "The hummers had the last word",
  command: "By your own word",
});
/** The flowers hummers work. */
const FLOWERS: ReadonlySet<number> = new Set([blockByKey("dandelion")!.id, blockByKey("poppy")!.id, blockByKey("starbloom")!.id]);
/** The chance a sampled skep fills, for each flower in reach up to the most that count; how light it must be for hummers to fly; what a sting costs. */
const SKEP_FILL = 0.02;
const SKEP_MOST_FLOWERS = 6;
const HUMMER_DAYLIGHT = 0.3;
const STING_HURT = 3;
/** How fast a wayfarer walks behind a raised buckler (blocks a second), and how far round to either side it covers (the cosine of 75 degrees). */
const GUARD_PACE = 2.2;
const GUARD_ARC = 0.26;
/** How fast whatever struck a raised buckler is thrown back off it (blocks a second). */
const GUARD_THROW = 5.5;
/** A skyflare in flight: where it is, how it is moving, how many ticks of climb it has left, and the colour it will burst in. */
interface Flare { x: number; y: number; z: number; vx: number; vy: number; vz: number; ticks: number; readonly colour: number; readonly seed: number }
/** How fast a skyflare leaves the hand (blocks a second), how quickly its climb slackens, and how long it climbs before it bursts. */
const FLARE_SPEED = 19;
const FLARE_DRAG = 7;
const FLARE_CLIMB_TICKS = 62;
/** Which colour each skyflare bursts in: its dye's, brightened so it shows against a night sky. */
const SKYFLARE_COLOURS: ReadonlyMap<string, number> = new Map(DYES.map((dye) => [`${dye.key}_skyflare`, dye.key === "black" ? 0xd8d8e6 : tintToward(dye.color, 0xffffff, 0.25)]));
function tintToward(colour: number, toward: number, amount: number): number {
  const channel = (shift: number): number => Math.round(((colour >> shift) & 255) * (1 - amount) + ((toward >> shift) & 255) * amount);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/** How many things a cookfire takes at once, how far from the wayfarer one is still drawn, and how much slower than a furnace it cooks. */
/** How far above a loper's feet the rider's own feet hang. */
const MOUNT_SEAT = 0.55;
/** A chime's notes: ten steps of a five-note scale, as semitones above its lowest. */
export const CHIME_NOTES: readonly number[] = Object.freeze([0, 2, 4, 7, 9, 12, 14, 16, 19, 21]);
const CHIME_NOTE_COLORS: readonly number[] = Object.freeze([0xe2553f, 0xe8823a, 0xe8a33a, 0xd9c23c, 0x8fbf3f, 0x3fae6a, 0x2f9c95, 0x3f7fd0, 0x7a5fd0, 0xc45fb5]);
const COOKFIRE_SLOTS = 4;
const COOKFIRE_VIEW_RANGE = 64;
const SHELF_VIEW_RANGE = 40;
const COOKFIRE_PACE = 1.5;
/** Chutes: how many places one has, and how many ticks pass between one thing going through and the next. */
const CHUTE_SLOTS = 5;
const CHUTE_BEAT = 8;
/** A shelf and the two things that can stand on it. */
interface Shelf { readonly x: number; readonly y: number; readonly z: number; readonly slots: ({ key: string; damage: number } | null)[]; }
const SHELF_SLOTS = 2;
interface Cookfire { readonly x: number; readonly y: number; readonly z: number; readonly slots: ({ key: string; ticks: number } | null)[]; }
/** What an item turns into over an open fire: only food cooks there, ore and sand want a furnace. */
function fireCooks(key: string | null | undefined): Readonly<{ key: string; ticks: number }> | null {
  const recipe = smeltingFor(key ?? null);
  if (recipe === null || itemByKey(recipe.output.key)?.food == null) return null;
  return Object.freeze({ key: recipe.output.key, ticks: Math.round(recipe.seconds * 60 * COOKFIRE_PACE) });
}
const SIX: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const KEG_RADIUS = 3.6;

/** A small boat: `position` is the middle of the hull's underside. */
interface Skiff { id: number; position: Vec3; velocity: Vec3; yaw: number; }
/** A trundle: its place on the line (see `Cart`), and where that puts it in the world. */
interface Trundle extends Cart { id: number; position: Vec3; yaw: number; pitch: number; }
/** How high a rider's feet sit above the rails, and how tall and wide a trundle is to the crosshair. */
const TRUNDLE_SEAT = 0.12;
/** Two trundles' centres come no nearer than this along a line, and a bump passes on this share of the pace. */
const TRUNDLE_GAP = 0.98;
const TRUNDLE_BUMP_KEEP = 0.9;
/** A trundle rolling at least this fast bowls a creature off the line, keeps this share of its pace, and knocks a wild one for a point of harm per this much pace (one at the least). */
const TRUNDLE_BOWL_PACE = 2.2;
const TRUNDLE_BOWL_KEEP = 0.75;
const TRUNDLE_BOWL_HARM_PACE = 3;
const TRUNDLE_HEIGHT = 0.75;
const TRUNDLE_HALF_WIDTH = 0.5;
const SKIFF_HALF_WIDTH = 0.55;
const SKIFF_HEIGHT = 0.5;
/** Height of the deck above the hull's underside; the waterline settles a little below it. */
const SKIFF_DECK = 0.28;
/** How far the hull's underside rests below the water's surface. */
const SKIFF_DRAUGHT = 0.16;

interface Quill { id: number; position: Vec3; velocity: Vec3; age: number; stuck: boolean; /** Loosed by the wayfarer: harms creatures and can be picked up again. */ mine: boolean; damage: number; }
/** A boulder a stonewake has thrown: it flies in an arc and bursts where it lands. */
interface Boulder { id: number; position: Vec3; velocity: Vec3; age: number; }
interface XpOrb { id: number; position: Vec3; velocity: Vec3; value: number; age: number; }

interface Player {
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  inWater: boolean;
  eyeInWater: boolean;
  inLava: boolean;
  sprinting: boolean;
  sneaking: boolean;
  flying: boolean;
  health: number;
  hunger: number;
  saturation: number;
  exhaustion: number;
  air: number;
  xp: number;
  level: number;
  hurtTicks: number;
  fallStart: number;
  lastDamageTick: number;
  regenTick: number;
  starveTick: number;
  walkPhase: number;
  lastJumpTick: number;
  lastSpaceTick: number;
}

type SaveShape = Readonly<{
  readonly seed: number;
  readonly edits: readonly (readonly number[])[];
  readonly blockEntities: SaveValue;
  readonly player: Readonly<Record<string, number | boolean>>;
  readonly inventory: readonly (readonly [number, string, number, number])[];
  readonly mobs: SaveValue;
  readonly stats: Readonly<{ mined: number; placed: number; crafted: number; kills: number; deaths: number; eaten?: number; minedByKey: Readonly<Record<string, number>> }>;
  readonly unlocked?: SaveValue;
  readonly discovered?: SaveValue;
  readonly rumoured?: SaveValue;
  readonly asks?: SaveValue;
  readonly charted?: SaveValue;
  readonly heading?: SaveValue;
  readonly chronicle?: SaveValue;
  readonly met?: SaveValue;
  readonly timeTicks: number;
  readonly weather?: SaveValue;
  readonly armor?: SaveValue;
  readonly lastFall?: SaveValue;
  readonly wayBack?: SaveValue;
  readonly peaceful?: SaveValue;
  readonly daybreak?: SaveValue;
  readonly skiffs?: SaveValue;
  readonly trundles?: SaveValue;
  readonly kegs?: SaveValue;
  readonly plates?: SaveValue;
  readonly effects?: SaveValue;
  readonly signs?: SaveValue;
  readonly hangings?: SaveValue;
  readonly cookfires?: SaveValue;
  readonly shelves?: SaveValue;
  readonly chimes?: SaveValue;
  readonly relays?: SaveValue;
  readonly relayDue?: SaveValue;
  readonly leaves?: SaveValue;
  readonly fluids?: SaveValue;
  readonly hearth?: number;
  readonly playTicks: number;
  readonly selectedSlot: number;
  readonly mode: GameMode;
  readonly spawn: Readonly<{ x: number; y: number; z: number }>;
}>;

function isSaveShape(data: SaveValue): data is SaveShape {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  const record = data as Readonly<Record<string, SaveValue>>;
  return typeof record["seed"] === "number" && Array.isArray(record["edits"]) && typeof record["player"] === "object" && record["player"] !== null
    && Array.isArray(record["inventory"]) && typeof record["stats"] === "object" && record["stats"] !== null && typeof record["timeTicks"] === "number" && typeof record["playTicks"] === "number"
    && typeof record["selectedSlot"] === "number" && (record["mode"] === "survival" || record["mode"] === "creative") && typeof record["spawn"] === "object" && record["spawn"] !== null;
}

/** Block light at or over this clears settled snow and opens ice. */
const FROST_THAW_LIGHT = 11;
/** How much of the usual footing ice gives. */
const ICE_GRIP = 0.09;

class Game implements CraftlandsGame {
  readonly world: World;
  private spawn: Vec3;
  private readonly renderer: CraftlandsRenderer | null;
  private readonly testMode: boolean;
  private simulationDistance: number;
  private readonly movement = createMovementInput();
  private readonly actions = createSemanticActionInput(ACTIONS);
  private readonly pressed = new Set<Action>();
  private readonly listeners = new Set<(event: CraftlandsEvent) => void>();
  private readonly collected: CraftlandsEvent[] = [];
  private tickEvents: CraftlandsEvent[] = [];
  private readonly errorRecords: RuntimeErrorRecord[] = [];
  private readonly telemetry = createTelemetryStore({ runtime: "client", observeRuntimeError: (record) => { if (this.errorRecords.length >= 64) this.errorRecords.shift(); this.errorRecords.push(record); } });
  private readonly frames = createDeterministicPresentationFrameSource();
  private readonly health = createHealthRuntime();
  private readonly flow = createGameFlowRuntime({ initialState: "title", states: [{ id: "title", allowedTo: ["playing"] }, { id: "playing", allowedTo: ["dead", "paused", "title"] }, { id: "paused", allowedTo: ["playing", "title"] }, { id: "dead", allowedTo: ["playing", "title"] }] });
  private readonly hud = createHudStateStore({ screen: "title", health: TUNING.maximumHealth, maximumHealth: TUNING.maximumHealth, extras: {} });
  private readonly debug = createDebugDevToolsRuntime();
  private readonly saveLoad: ReturnType<typeof createSaveLoadRuntime>;
  private readonly runtime: ClientRuntime;
  private readonly mobRng: (tick: number, salt: number) => number;

  // --- Mutable game state ---
  private tick = 0;
  private phase: Phase = "title";
  private screen: Screen = "none";
  private mode: GameMode = "survival";
  private player: Player;
  private move: MoveInput = NEUTRAL_MOVE;
  private held: HeldInput = NEUTRAL_HELD;
  private target: TargetSnapshot | null = null;
  private miningProgress = 0;
  private miningKey: string | null = null;
  private selectedSlot = 0;
  private readonly inventory = new Container(36);
  /** Worn armour: head, body, legs, feet. */
  private readonly armor = new Container(4);
  /** Set when a blow armour can meet is requested, so the pieces wear only if it lands. */
  private armorStruck = false;
  /** What last did the wayfarer harm, and — while they lie fallen — what is said of it and where it happened. */
  private lastHarm = "";
  private epitaph = "";
  private fellAt = "";
  private cursor: SlotValue = null;
  private readonly craft = new Container(9);
  private craftSize = 2;
  private craftResult: SlotValue = null;
  /** True while the result on offer is two worn tools made into one, not a recipe. */
  private craftMends = false;
  private furnacePos: Vec3 | null = null;
  private items: ItemEntity[] = [];
  private quills: Quill[] = [];
  private skiffs: Skiff[] = [];
  private trundles: Trundle[] = [];
  /** Skyflares on their way up. They are not kept in a save: one that was climbing when the world was left is simply spent. */
  private flares: Flare[] = [];
  /** Id of the trundle the wayfarer is sitting in, if any. */
  private aboard: number | null = null;
  private bobber: Bobber | null = null;
  private kegs: Keg[] = [];
  private boulders: Boulder[] = [];
  /** Leaves near a felled log, each waiting its turn to be checked for a trunk still holding it up. */
  private readonly leafWatch = new Map<string, { x: number; y: number; z: number; due: number }>();
  /** What is written on each signpost, keyed by its cell. */
  private readonly signs = new Map<string, { x: number; y: number; z: number; lines: string[]; mark?: boolean }>();
  /** The signpost the sign screen is writing on. */
  private writingAt: { x: number; y: number; z: number } | null = null;
  /** The picture on each hanging, keyed by its cell (a bare one is all cloth). */
  private readonly hangings = new Map<string, { x: number; y: number; z: number; cells: string }>();
  /** The hanging the easel screen is painting. */
  private paintingAt: { x: number; y: number; z: number } | null = null;
  /** Tonic effects at work, with the ticks each has left. */
  private readonly effects = new Map<EffectKind, number>();
  /** Ticks until the hearthstone will answer again. */
  private hearthTicks = 0;
  /** Places where amberwork changed and its network has yet to settle. */
  private readonly amberDirty = new Map<string, readonly [number, number, number]>();
  /** Levers and plates that changed this tick, with the state they had before. */
  private readonly amberWas = new Map<string, boolean>();
  /** Tread plates pressed down, with the last tick something stood on each. */
  private readonly plates = new Map<string, { x: number; y: number; z: number; tick: number }>();
  /** The line under the reticle, refreshed a few times a second, and the tick the wayfarer last climbed aboard a skiff. */
  private prompt: Readonly<{ text: string; urgent: boolean }> | null = null;
  private boardedTick = -10_000;
  /** Id of the peddler whose wares are open. */
  private barterMob: number | null = null;
  /** Id of the skiff the wayfarer is sitting in, if any. */
  private riding: number | null = null;
  /** Id of the saddled loper the wayfarer is riding, if any. */
  private mounted: number | null = null;
  private hoofTravel = 0;
  private orbs: XpOrb[] = [];
  private mobs: Mob[] = [];
  private nextEntityId = 1;
  private eating = 0;
  private attackCooldown = 0;
  private swing = 0;
  private thirdPerson = false;
  /** 0 first person, 1 behind the player, 2 facing the player (F5 cycles). */
  private perspective = 0;
  private debugOverlay = false;
  private hudHidden = false;
  private timeTicks = Math.round(START_TIME * DAY_TICKS);
  /** Weather: spells of clear sky and rain whose lengths are rolled from the seed. `rain` eases between them. */
  private weatherKind: WeatherKind = "clear";
  private weatherTimer = 0;
  private weatherIndex = 0;
  /** Set by hand with /weather: this shower is (or is not) a storm whatever its roll says. */
  private stormForced: boolean | null = null;
  /** Set by hand with /weather mist: a mist stands whatever the hour, until the weather is next set. */
  private mistForced = false;
  private mistUp = false;
  private rain = 0;
  private playTicks = 0;
  private stats = { mined: 0, placed: 0, crafted: 0, kills: 0, deaths: 0, eaten: 0, minedByKey: {} as Record<string, number> };
  private chatLog: string[] = [];
  private explosions: Vec3[] = [];
  private readonly unlocked = new Set<string>();
  private toast: Readonly<{ title: string; description: string; item: string; label: string; until: number }> | null = null;
  /** Structure cells whose landmark the wayfarer has already come across. */
  private readonly discovered = new Set<string>();
  /** Landmarks a bottled note has told of and the wayfarer has not yet seen, by cell. */
  private readonly rumoured = new Set<string>();
  /** Hamlets helped, by landmark cell: the span of days whose ask was last met, and how many have been met in all. */
  private readonly asks = new Map<string, { met: number; count: number }>();
  /** Chunks walked near, for the unrolled chart, and the chunk the wayfarer was last seen in. */
  /** The hop: on, a block-high step in the way is jumped without asking; `bumped` is whether last tick's walking was stopped sideways. */
  private autoHop = false;
  private bumped = false;
  /** Whether the wayfarer is hauling out of the water onto a bank this tick. */
  private hauling = false;
  /** What is worth telling of the journey, oldest first: see `tell`. */
  private days: DayNote[] = [];
  /** The place the wayfarer is making for, by `Place` id. */
  private heading: string | null = null;
  private readonly walked = new Set<string>();
  private walkedFrom = "";
  /** Kinds of creature met so far: the journal keeps a note on each. */
  private readonly met = new Set<MobKind>();
  private metList: readonly string[] = Object.freeze([]);
  /** Where the wayfarer last fell in survival, until they walk back to it. */
  private lastFall: Vec3 | null = null;
  /** The stillpool in the Gloam the wayfarer last came or went by: the way home from there. */
  private wayBack: Vec3 | null = null;
  /** Set with /peace: nothing hostile comes of its own accord, and what was abroad is gone. */
  private peaceful = false;
  /** The kindled daystar that holds the Gloam's morning, if it has one. */
  private daybreak: Vec3 | null = null;
  /** A daystar catching: where it stands and how far along it is. */
  private kindling: { x: number; y: number; z: number; ticks: number } | null = null;
  /** The Gloam's sky, eased: 0 its old dusk, 1 full morning. */
  private dawn = 0;
  private waymarks: readonly Waymark[] = Object.freeze([]);
  private waymarkTick = -1;
  private towTicks = 0;
  private hasSave = false;
  private lastSaveTick: number | null = null;
  private dirtySinceSave = false;
  private accumulator = 0;
  private presentationStarted = false;
  private lastTimestamp = -1;
  private isDisposed = false;
  private lastDebug: DebugSnapshot | null = null;
  private saveReady = false;
  private lastLoad: string | null = null;
  private lastSave: string | null = null;
  private saving = false;
  private pendingCommands: string[] = [];
  private stepDistance = 0;
  private readonly swelling = new Set<number>();
  /** Friends that are scrabbling over a find, and the finds already pointed out this session. */
  private readonly scrabbling = new Set<number>();
  private readonly scented = new Set<string>();
  /** Positions whose neighbours need a block update (gravity blocks, plant support) on the next tick. */
  private blockUpdates: number[] = [];

  constructor(options: CraftlandsGameOptions) {
    this.world = new World(options.seed ?? DEFAULT_SEED);
    this.testMode = options.testMode ?? false;
    this.simulationDistance = options.simulationDistance ?? (this.testMode ? 2 : 6);
    this.mobRng = createMobRng(this.world.seed);
    this.spawn = this.world.findSpawn();
    this.player = this.createPlayer(this.spawn);
    this.renderer = options.renderer ?? null;
    this.renderer?.attachWorld(this.world);
    this.renderer?.setRenderDistance(this.simulationDistance);
    this.world.subscribe((x, y, z) => { if (this.blockUpdates.length < 4_096) this.blockUpdates.push(x, y, z); });
    this.health.register(PLAYER_ID, TUNING.maximumHealth);
    this.debug.registerProvider("player", () => ({ x: this.player.position.x, y: this.player.position.y, z: this.player.position.z, health: this.player.health, hunger: this.player.hunger, phase: this.phase, mode: this.mode }));
    this.debug.registerProvider("world", () => ({ seed: this.world.seed, chunks: this.world.loadedChunkCount, edits: this.world.editCount, mobs: this.mobs.length, items: this.items.length }));
    this.saveLoad = createSaveLoadRuntime({ currentVersion: SAVE_VERSION, adapter: options.saveAdapter, capture: () => this.captureSave(), validate: (data) => isSaveShape(data), restore: (data) => this.restoreSave(data) });
    void this.saveLoad.load(SAVE_SLOT).then((outcome) => {
      this.lastLoad = outcome.ok ? "loaded" : outcome.code;
      this.saveReady = true;
      this.hasSave = outcome.ok;
      if (outcome.ok) this.emit("world-loaded", SAVE_SLOT, this.world.editCount);
      this.publishFrame();
    });
    const features: ClientFeatureDescriptor<unknown>[] = [
      createInputFeature({ input: this.movement, publish: (command) => { this.move = Object.freeze({ x: command.x, z: command.z }); }, actions: this.actions, publishAction: (action) => this.handleAction(action as Action) }),
      feature("craftlands.rules", "Advances the deterministic survival sandbox rules", { kind: "system", id: "craftlands.rules.step", domain: "client-simulation", phase: "shared-predict", priority: 50, run: ({ tick }: { readonly tick: number }) => this.stepRules(tick) }),
      createHealthClientFeature({ runtime: this.health, publish: (events) => this.applyHealthEvents(events) }),
      createGameFlowClientFeature(this.flow),
      createSaveLoadClientFeature(this.saveLoad),
      createHudFeature({ store: this.hud, adapter: options.hudAdapter }),
      createDebugDevToolsClientFeature(this.debug, (value) => { this.lastDebug = value; }),
    ];
    if (options.audio !== undefined) features.push(createAudioFeature(options.audio));
    if (this.renderer !== null) {
      const renderer = this.renderer;
      features.push(
        feature("craftlands.camera", "Publishes the first-person eye transform each presentation frame", { kind: "system", id: "craftlands.camera.view", domain: "client-presentation", phase: "camera-view", priority: 0, run: () => renderer.setCamera(this.eyePosition(), this.player.yaw, this.player.pitch) }),
        createParticleFeature({ emitters: [renderer.debris, renderer.flames, renderer.smoke, renderer.leafFall, renderer.sparks, renderer.bubbles] }),
        createRenderingFeature({ renderer }),
      );
    }
    this.runtime = new ClientRuntime({ features, driver: "exact", telemetryStore: this.telemetry, frameSource: this.frames });
    void this.runtime.start().then((started) => {
      if (started.state !== "running" || this.isDisposed || this.renderer === null) return;
      const presentation = this.runtime.startPresentation();
      if (presentation.ok) this.presentationStarted = presentation.value;
      if (this.presentationStarted) this.present(0);
    });
    this.loadChunksAround(this.spawn, this.simulationDistance, Number.POSITIVE_INFINITY);
    this.publishFrame();
  }

  get disposed(): boolean { return this.isDisposed; }

  private createPlayer(spawn: Vec3): Player {
    return { position: spawn, velocity: vec3(0, 0, 0), yaw: 0, pitch: 0, grounded: false, inWater: false, eyeInWater: false, inLava: false, sprinting: false, sneaking: false, flying: false, health: TUNING.maximumHealth, hunger: TUNING.maximumHunger, saturation: 5, exhaustion: 0, air: TUNING.maximumAir, xp: 0, level: 0, hurtTicks: 0, fallStart: spawn.y, lastDamageTick: -10_000, regenTick: 0, starveTick: 0, walkPhase: 0, lastJumpTick: -100, lastSpaceTick: -100 };
  }

  // --- Events ---------------------------------------------------------------------

  private emit(kind: string, subject?: string, value?: number): void {
    const event: CraftlandsEvent = Object.freeze({ kind, tick: this.tick, ...(subject === undefined ? {} : { subject }), ...(value === undefined ? {} : { value }) });
    if (subject !== undefined && (kind === "crafted" || kind === "item-collected" || kind === "gave" || kind === "smelted")) this.pendingObtained.add(subject);
    if (this.collected.length >= 768) this.collected.shift();
    this.collected.push(event);
    this.tickEvents.push(event);
    for (const listener of this.listeners) listener(event);
  }

  private chat(line: string): void {
    this.chatLog.push(line);
    if (this.chatLog.length > 8) this.chatLog.shift();
    this.emit("chat", line);
  }

  private transition(phase: Phase, reason: string): boolean {
    const outcome = this.flow.transition(phase, { tick: this.tick, reason });
    if (!outcome.ok) return false;
    this.phase = phase;
    this.emit("phase-changed", phase);
    return true;
  }

  private handleAction(action: Action): void {
    switch (action) {
      case "attack-start": this.held = Object.freeze({ ...this.held, attack: true }); return;
      case "attack-end": this.held = Object.freeze({ ...this.held, attack: false }); return;
      case "use-start": this.held = Object.freeze({ ...this.held, use: true }); return;
      case "use-end": this.held = Object.freeze({ ...this.held, use: false }); return;
      case "sprint-start": this.held = Object.freeze({ ...this.held, sprint: true }); return;
      case "sprint-end": this.held = Object.freeze({ ...this.held, sprint: false }); return;
      case "sneak-start": this.held = Object.freeze({ ...this.held, sneak: true }); return;
      case "sneak-end": this.held = Object.freeze({ ...this.held, sneak: false }); return;
      case "jump": this.held = Object.freeze({ ...this.held, jump: true }); this.pressed.add(action); return;
      case "jump-end": this.held = Object.freeze({ ...this.held, jump: false }); return;
      default: this.pressed.add(action);
    }
  }

  // --- Save / load ------------------------------------------------------------------

  private captureSave(): SaveValue {
    const player = this.player;
    return {
      seed: this.world.seed,
      edits: this.world.serializeEdits(),
      blockEntities: this.world.serializeBlockEntities().map(([key, state]) => [key, state as unknown as SaveValue]) as unknown as SaveValue,
      player: { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.yaw, pitch: player.pitch, health: player.health, hunger: player.hunger, saturation: player.saturation, air: player.air, xp: player.xp, level: player.level, flying: player.flying },
      inventory: this.inventory.serialize().map((entry) => [...entry]),
      armor: this.armor.serialize().map((entry) => [...entry]),
      mobs: serializeMobs(this.mobs) as SaveValue,
      skiffs: this.skiffs.map((skiff) => [skiff.position.x, skiff.position.y, skiff.position.z, skiff.yaw]),
      // Trundles: the cell each stands in, how far through it, and its speed.
      trundles: this.trundles.slice(0, 1024).map((trundle) => [trundle.x, trundle.y, trundle.z, Math.round(trundle.s * 1000) / 1000, Math.round(trundle.speed * 1000) / 1000]),
      kegs: this.kegs.map((keg) => [keg.position.x, keg.position.y, keg.position.z, keg.fuse]),
      plates: [...this.plates.values()].map((plate) => [plate.x, plate.y, plate.z]),
      effects: [...this.effects].map(([kind, ticks]) => [kind, ticks]),
      // Water and lava still on the move, each with the ticks left before it next spreads.
      fluids: [...this.fluidTicks].slice(0, 4096).map(([key, due]) => [...key.split(",").map(Number), Math.max(0, due - this.blockTick)]),
      hearth: this.hearthTicks,
      leaves: [...this.leafWatch.values()].slice(0, 4096).map((leaf) => [leaf.x, leaf.y, leaf.z, Math.max(0, leaf.due - this.tick)]),
      chimes: [...this.chimes].filter(([, note]) => note > 0).slice(0, 4096).map(([key, note]) => [...key.split(",").map(Number), note]),
      // Relays set to a longer wait, and those part-way through one: [x, y, z, step] and [x, y, z, want, ticks left].
      relays: [...this.relayWaits].slice(0, 4096).map(([key, step]) => [...key.split(",").map(Number), step]),
      relayDue: [...this.relayDue.values()].slice(0, 4096).map((flip) => [flip.x, flip.y, flip.z, flip.want ? 1 : 0, Math.max(0, flip.due - this.tick)]),
      shelves: [...this.shelves.values()].slice(0, 4096).map((shelf) => [shelf.x, shelf.y, shelf.z, shelf.slots.map((slot) => (slot === null ? null : [slot.key, slot.damage]))]) as unknown as SaveValue,
      cookfires: [...this.cookfires.values()].filter((fire) => fire.slots.some((slot) => slot !== null)).map((fire) => [fire.x, fire.y, fire.z, fire.slots.map((slot) => (slot === null ? null : [slot.key, slot.ticks]))]) as unknown as SaveValue,
      hangings: [...this.hangings.values()].filter((hanging) => !this.world.isLoaded(hanging.x, hanging.z) || this.world.definition(hanging.x, hanging.y, hanging.z).shape === "hanging").map((hanging) => [hanging.x, hanging.y, hanging.z, hanging.cells]),
      signs: [...this.signs.values()].filter((sign) => !this.world.isLoaded(sign.x, sign.z) || this.world.definition(sign.x, sign.y, sign.z).shape === "sign").map((sign) => (sign.mark === true ? [sign.x, sign.y, sign.z, sign.lines.join("\n"), 1] : [sign.x, sign.y, sign.z, sign.lines.join("\n")])),
      stats: { mined: this.stats.mined, placed: this.stats.placed, crafted: this.stats.crafted, kills: this.stats.kills, deaths: this.stats.deaths, eaten: this.stats.eaten, minedByKey: { ...this.stats.minedByKey } },
      unlocked: [...this.unlocked],
      discovered: [...this.discovered],
      rumoured: [...this.rumoured],
      asks: [...this.asks].map(([key, value]) => [key, value.met, value.count]),
      charted: packCharted(this.walked),
      heading: this.heading,
      chronicle: this.days.map((note) => [note.day, note.text]),
      met: [...this.met],
      lastFall: this.lastFall === null ? null : [this.lastFall.x, this.lastFall.y, this.lastFall.z],
      wayBack: this.wayBack === null ? null : [this.wayBack.x, this.wayBack.y, this.wayBack.z],
      peaceful: this.peaceful,
      daybreak: this.daybreak === null ? null : [this.daybreak.x, this.daybreak.y, this.daybreak.z],
      timeTicks: this.timeTicks,
      weather: { kind: this.weatherKind, timer: this.weatherTimer, index: this.weatherIndex, storm: this.stormForced },
      playTicks: this.playTicks,
      selectedSlot: this.selectedSlot,
      mode: this.mode,
      spawn: { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z },
    } as SaveValue;
  }

  private restoreSave(data: SaveValue): void {
    if (!isSaveShape(data)) throw new TypeError("Craftlands save data is invalid");
    if (data.seed !== this.world.seed) throw new TypeError("Craftlands save belongs to a different world seed");
    this.world.reset();
    this.world.applyEdits(data.edits);
    if (Array.isArray(data.blockEntities)) for (const entry of data.blockEntities as readonly SaveValue[]) {
      if (!Array.isArray(entry) || typeof entry[0] !== "string" || typeof entry[1] !== "object" || entry[1] === null) continue;
      const raw = entry[1] as Record<string, unknown>;
      if (raw["kind"] === "chest") {
        const slots = Array.isArray(raw["slots"]) ? (raw["slots"] as unknown[]).slice(0, 27).map((value) => (typeof value === "object" && value !== null && typeof (value as { key?: unknown }).key === "string" && typeof (value as { count?: unknown }).count === "number" && itemByKey((value as { key: string }).key) !== undefined ? { key: (value as { key: string }).key, count: (value as { count: number }).count, damage: typeof (value as { damage?: unknown }).damage === "number" ? (value as { damage: number }).damage : 0 } : null)) : [];
        // A chute's store is the short one.
        const places = Array.isArray(raw["slots"]) && raw["slots"].length === CHUTE_SLOTS ? CHUTE_SLOTS : 27;
        while (slots.length < places) slots.push(null);
        this.world.blockEntities.set(entry[0], { kind: "chest", slots });
        continue;
      }
      const slot = (value: unknown): FurnaceState["input"] => (typeof value === "object" && value !== null && typeof (value as { key?: unknown }).key === "string" && typeof (value as { count?: unknown }).count === "number") ? { key: (value as { key: string }).key, count: (value as { count: number }).count, damage: typeof (value as { damage?: unknown }).damage === "number" ? (value as { damage: number }).damage : 0 } : null;
      this.world.blockEntities.set(entry[0], { input: slot(raw["input"]), fuel: slot(raw["fuel"]), output: slot(raw["output"]), burn: typeof raw["burn"] === "number" ? raw["burn"] : 0, burnTotal: typeof raw["burnTotal"] === "number" ? raw["burnTotal"] : 0, progress: typeof raw["progress"] === "number" ? raw["progress"] : 0 });
    }
    this.spawn = vec3(Number(data.spawn.x), Number(data.spawn.y), Number(data.spawn.z));
    const p = data.player;
    const player = this.createPlayer(vec3(Number(p["x"]), Number(p["y"]), Number(p["z"])));
    player.yaw = Number(p["yaw"] ?? 0);
    player.pitch = Number(p["pitch"] ?? 0);
    player.health = Math.max(1, Math.min(TUNING.maximumHealth, Number(p["health"] ?? TUNING.maximumHealth)));
    player.hunger = Math.max(0, Math.min(TUNING.maximumHunger, Number(p["hunger"] ?? TUNING.maximumHunger)));
    player.saturation = Math.max(0, Number(p["saturation"] ?? 0));
    player.air = Math.max(0, Math.min(TUNING.maximumAir, Number(p["air"] ?? TUNING.maximumAir)));
    player.xp = Math.max(0, Number(p["xp"] ?? 0));
    player.level = Math.max(0, Math.floor(Number(p["level"] ?? 0)));
    player.flying = p["flying"] === true;
    this.player = player;
    this.health.reset(PLAYER_ID);
    if (player.health < TUNING.maximumHealth) this.health.requestDamage(PLAYER_ID, TUNING.maximumHealth - player.health, { sourceId: "restore" });
    this.inventory.restore(data.inventory);
    this.armor.restore(data.armor ?? []);
    for (let slot = 0; slot < 4; slot += 1) if (armorOf(this.armor.get(slot)?.key)?.slot !== slot) this.armor.set(slot, null);
    this.mobs = deserializeMobs(data.mobs);
    this.nextEntityId = this.mobs.reduce((max, mob) => Math.max(max, mob.id + 1), 1);
    this.riding = null; this.mounted = null; this.aboard = null;
    this.bobber = null;
    this.kegs = [];
    this.skiffs = [];
    this.fluidTicks.clear();
    if (Array.isArray(data.fluids)) for (const entry of data.fluids) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isInteger(value)) || this.fluidTicks.size >= 4096) continue;
      const [fx, fy, fz, wait] = entry as number[];
      this.fluidTicks.set(`${fx},${fy},${fz}`, this.blockTick + Math.max(0, Math.min(600, wait!)));
    }
    this.hearthTicks = typeof data.hearth === "number" && Number.isFinite(data.hearth) ? Math.max(0, Math.min(1800, Math.floor(data.hearth))) : 0;
    this.leafWatch.clear();
    if (Array.isArray(data.leaves)) for (const entry of data.leaves) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isInteger(value)) || this.leafWatch.size >= 4096) continue;
      const [lx, ly, lz, wait] = entry as number[];
      this.leafWatch.set(`${lx},${ly},${lz}`, { x: lx!, y: ly!, z: lz!, due: this.tick + Math.max(0, Math.min(400, wait!)) });
    }
    this.relayWaits.clear();
    this.relayDue.clear();
    if (Array.isArray(data.relays)) for (const entry of data.relays) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isInteger(value)) || this.relayWaits.size >= 4096) continue;
      const [rx, ry, rz, step] = entry as number[];
      if (step! > 0 && step! < RELAY_WAITS.length) this.relayWaits.set(`${rx},${ry},${rz}`, step!);
    }
    if (Array.isArray(data.relayDue)) for (const entry of data.relayDue) {
      if (!Array.isArray(entry) || entry.length !== 5 || !entry.every((value) => typeof value === "number" && Number.isInteger(value)) || this.relayDue.size >= 4096) continue;
      const [rx, ry, rz, want, wait] = entry as number[];
      this.relayDue.set(`${rx},${ry},${rz}`, { x: rx!, y: ry!, z: rz!, want: want === 1, due: this.tick + Math.max(0, Math.min(RELAY_WAITS[RELAY_WAITS.length - 1]!, wait!)) });
    }
    this.chimes.clear();
    if (Array.isArray(data.chimes)) for (const entry of data.chimes) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isInteger(value)) || this.chimes.size >= 4096) continue;
      const [cx, cy, cz, note] = entry as number[];
      if (note! > 0 && note! < CHIME_NOTES.length) this.chimes.set(`${cx},${cy},${cz}`, note!);
    }
    this.shelves.clear();
    if (Array.isArray(data.shelves)) for (const entry of data.shelves) {
      if (!Array.isArray(entry) || entry.length !== 4 || !Array.isArray(entry[3]) || ![entry[0], entry[1], entry[2]].every((value) => typeof value === "number" && Number.isInteger(value)) || this.shelves.size >= 4096) continue;
      const slots = new Array<{ key: string; damage: number } | null>(SHELF_SLOTS).fill(null);
      (entry[3] as readonly SaveValue[]).slice(0, SHELF_SLOTS).forEach((raw, index) => { if (Array.isArray(raw) && typeof raw[0] === "string" && itemByKey(raw[0]) !== undefined) slots[index] = { key: raw[0], damage: typeof raw[1] === "number" && Number.isInteger(raw[1]) ? raw[1] : 0 }; });
      if (slots.some((slot) => slot !== null)) this.shelves.set(`${entry[0]},${entry[1]},${entry[2]}`, { x: entry[0] as number, y: entry[1] as number, z: entry[2] as number, slots });
    }
    this.cookfires.clear();
    if (Array.isArray(data.cookfires)) for (const entry of data.cookfires) {
      if (!Array.isArray(entry) || entry.length !== 4 || !Array.isArray(entry[3]) || ![entry[0], entry[1], entry[2]].every((value) => typeof value === "number" && Number.isInteger(value)) || this.cookfires.size >= 1024) continue;
      const slots = new Array<{ key: string; ticks: number } | null>(COOKFIRE_SLOTS).fill(null);
      (entry[3] as readonly SaveValue[]).slice(0, COOKFIRE_SLOTS).forEach((raw, index) => {
        if (Array.isArray(raw) && raw.length === 2 && typeof raw[0] === "string" && typeof raw[1] === "number" && Number.isFinite(raw[1]) && fireCooks(raw[0]) !== null) slots[index] = { key: raw[0], ticks: Math.max(0, Math.floor(raw[1])) };
      });
      this.cookfires.set(`${entry[0]},${entry[1]},${entry[2]}`, { x: entry[0] as number, y: entry[1] as number, z: entry[2] as number, slots });
    }
    this.signs.clear();
    this.hangings.clear();
    if (Array.isArray(data.hangings)) for (const entry of data.hangings) {
      if (!Array.isArray(entry) || entry.length !== 4 || ![entry[0], entry[1], entry[2]].every((value) => typeof value === "number" && Number.isInteger(value))) continue;
      const cells = tidyHanging(entry[3]);
      if (cells !== null && this.hangings.size < 4096) this.hangings.set(`${entry[0]},${entry[1]},${entry[2]}`, { x: entry[0] as number, y: entry[1] as number, z: entry[2] as number, cells });
    }
    if (Array.isArray(data.signs)) for (const entry of data.signs) {
      if (!Array.isArray(entry) || (entry.length !== 4 && entry.length !== 5) || typeof entry[3] !== "string" || ![entry[0], entry[1], entry[2]].every((value) => typeof value === "number" && Number.isInteger(value))) continue;
      const lines = tidySignText(entry[3]);
      if (lines.length > 0 && this.signs.size < 4096) this.signs.set(`${entry[0]},${entry[1]},${entry[2]}`, { x: entry[0] as number, y: entry[1] as number, z: entry[2] as number, lines, ...(entry[4] === 1 ? { mark: true } : {}) });
    }
    this.effects.clear();
    if (Array.isArray(data.effects)) for (const entry of data.effects) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[1] !== "number" || !EFFECT_KINDS.includes(entry[0] as EffectKind)) continue;
      this.effects.set(entry[0] as EffectKind, Math.max(1, Math.min(EFFECTS[entry[0] as EffectKind].ticks, Math.floor(entry[1]))));
    }
    // Plates that were down spring back on their own once the world wakes with nobody standing on them.
    this.plates.clear();
    this.amberDirty.clear();
    if (Array.isArray(data.plates)) for (const entry of data.plates) {
      if (!Array.isArray(entry) || entry.length !== 3 || !entry.every((value) => Number.isSafeInteger(value))) continue;
      this.plates.set(`${entry[0]},${entry[1]},${entry[2]}`, { x: entry[0] as number, y: entry[1] as number, z: entry[2] as number, tick: -100 });
    }
    // A keg with its fuse lit when the world was saved is still lit when it is opened again.
    if (Array.isArray(data.kegs)) for (const entry of data.kegs) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isFinite(value))) continue;
      this.kegs.push({ id: this.nextEntityId++, position: vec3(entry[0] as number, entry[1] as number, entry[2] as number), velocity: vec3(0, 0, 0), fuse: Math.max(1, Math.floor(entry[3] as number)) });
    }
    this.trundles = [];
    this.flares = [];
    if (Array.isArray(data.trundles)) for (const entry of data.trundles) {
      if (!Array.isArray(entry) || entry.length !== 5 || !entry.every((value) => typeof value === "number" && Number.isFinite(value)) || this.trundles.length >= 1024) continue;
      const [tx, ty, tz, ts, speed] = entry as number[];
      this.trundles.push({ id: this.nextEntityId++, x: Math.floor(tx!), y: Math.floor(ty!), z: Math.floor(tz!), s: Math.min(1, Math.max(0, ts!)), speed: Math.max(-CART_TOP_SPEED, Math.min(CART_TOP_SPEED, speed!)), position: vec3(tx! + 0.5, ty!, tz! + 0.5), yaw: 0, pitch: 0 });
    }
    if (Array.isArray(data.skiffs)) for (const entry of data.skiffs) {
      if (!Array.isArray(entry) || entry.length !== 4 || !entry.every((value) => typeof value === "number" && Number.isFinite(value))) continue;
      this.skiffs.push({ id: this.nextEntityId++, position: vec3(entry[0] as number, entry[1] as number, entry[2] as number), velocity: vec3(0, 0, 0), yaw: entry[3] as number });
    }
    this.items = [];
    this.stats = { mined: data.stats.mined, placed: data.stats.placed, crafted: data.stats.crafted ?? 0, kills: data.stats.kills ?? 0, deaths: data.stats.deaths, eaten: data.stats.eaten ?? 0, minedByKey: { ...data.stats.minedByKey } };
    this.unlocked.clear();
    this.discovered.clear();
    if (Array.isArray(data.unlocked)) for (const id of data.unlocked) if (typeof id === "string") this.unlocked.add(id);
    this.discovered.clear();
    if (Array.isArray(data.discovered)) for (const id of data.discovered) if (typeof id === "string") this.discovered.add(id);
    this.rumoured.clear();
    if (Array.isArray(data.rumoured)) for (const id of data.rumoured) if (typeof id === "string" && !this.discovered.has(id)) this.rumoured.add(id);
    this.walked.clear(); this.walkedFrom = "";
    unpackCharted(data.charted, this.walked);
    this.heading = typeof data.heading === "string" && data.heading.length < 64 ? data.heading : null;
    this.days = (Array.isArray(data.chronicle) ? data.chronicle : []).flatMap((entry) => Array.isArray(entry) && typeof entry[0] === "number" && Number.isSafeInteger(entry[0]) && entry[0] >= 1 && typeof entry[1] === "string" && entry[1].length > 0 && entry[1].length <= CHRONICLE_LINE ? [Object.freeze({ day: entry[0], text: entry[1] })] : []).slice(-CHRONICLE_MOST);
    this.asks.clear();
    if (Array.isArray(data.asks)) for (const entry of data.asks) if (Array.isArray(entry) && typeof entry[0] === "string" && Number.isSafeInteger(entry[1]) && Number.isSafeInteger(entry[2]) && (entry[2] as number) > 0) this.asks.set(entry[0], { met: entry[1] as number, count: entry[2] as number });
    this.met.clear();
    if (Array.isArray(data.met)) for (const kind of data.met) if (typeof kind === "string" && MOB_DEFINITIONS[kind as MobKind] !== undefined) this.met.add(kind as MobKind);
    this.metList = Object.freeze([...this.met]);
    this.peaceful = data.peaceful === true;
    const star = data.daybreak;
    this.daybreak = Array.isArray(star) && star.length === 3 && star.every((value) => typeof value === "number" && Number.isFinite(value)) ? vec3(star[0] as number, star[1] as number, star[2] as number) : null;
    this.kindling = null;
    this.dawn = this.daybreak === null ? 0 : 1;
    const back = data.wayBack;
    this.wayBack = Array.isArray(back) && back.length === 3 && back.every((value) => typeof value === "number" && Number.isFinite(value)) ? vec3(back[0] as number, back[1] as number, back[2] as number) : null;
    const fall = data.lastFall;
    this.lastFall = Array.isArray(fall) && fall.length === 3 && fall.every((value) => typeof value === "number" && Number.isFinite(value)) ? vec3(fall[0] as number, fall[1] as number, fall[2] as number) : null;
    this.waymarkTick = -1;
    this.timeTicks = data.timeTicks;
    const weather = (typeof data.weather === "object" && data.weather !== null && !Array.isArray(data.weather) ? data.weather : {}) as Record<string, unknown>;
    this.weatherKind = weather["kind"] === "rain" ? "rain" : "clear";
    this.weatherTimer = typeof weather["timer"] === "number" && Number.isFinite(weather["timer"]) ? Math.max(0, Math.floor(weather["timer"])) : 0;
    this.weatherIndex = typeof weather["index"] === "number" && Number.isFinite(weather["index"]) ? Math.max(0, Math.floor(weather["index"])) : 0;
    this.stormForced = typeof weather["storm"] === "boolean" ? weather["storm"] : null;
    this.rain = this.weatherKind === "rain" ? 1 : 0;
    this.playTicks = data.playTicks;
    this.selectedSlot = Math.max(0, Math.min(8, Math.floor(data.selectedSlot)));
    this.mode = data.mode;
    this.dirtySinceSave = false;
    this.loadChunksAround(player.position, Math.min(this.testMode ? this.simulationDistance : 3, this.simulationDistance), Number.POSITIVE_INFINITY);
  }

  private requestSave(reason: string): void {
    if (this.saving || this.isDisposed) return;
    this.saving = true;
    void this.saveLoad.save(SAVE_SLOT).then((outcome) => {
      this.saving = false;
      this.lastSave = outcome.ok ? "saved" : outcome.code;
      if (outcome.ok) { this.hasSave = true; this.lastSaveTick = this.tick; this.dirtySinceSave = false; }
      this.emit(outcome.ok ? "world-saved" : "world-save-failed", reason, this.world.editCount);
    });
  }

  // --- Lifecycle -------------------------------------------------------------------

  private newWorld(): void {
    this.world.reset();
    this.spawn = this.world.findSpawn();
    this.player = this.createPlayer(this.spawn);
    // A new world is met looking out over it, not into the nearest bank. (Tests keep to the north, which their steps are written for.)
    if (!this.testMode) this.player.yaw = this.openFacing(this.spawn.x, this.spawn.z);
    this.health.reset(PLAYER_ID);
    this.inventory.clear();
    this.armor.clear();
    this.craft.clear();
    this.cursor = null;
    this.items = [];
    this.quills = [];
    this.skiffs = [];
    this.trundles = [];
    this.flares = [];
    this.riding = null; this.mounted = null; this.aboard = null;
    this.bobber = null;
    this.kegs = [];
    this.boulders = [];
    this.effects.clear();
    this.cookfires.clear();
    this.shelves.clear();
    this.chimes.clear();
    this.relayWaits.clear();
    this.relayDue.clear();
    this.signs.clear();
    this.hangings.clear();
    this.leafWatch.clear();
    this.fluidTicks.clear();
    this.writingAt = null;
    this.hearthTicks = 0;
    this.plates.clear();
    this.amberDirty.clear();
    this.orbs = [];
    this.mobs = [];
    this.nextEntityId = 1;
    this.stats = { mined: 0, placed: 0, crafted: 0, kills: 0, deaths: 0, eaten: 0, minedByKey: {} };
    this.unlocked.clear();
    this.discovered.clear();
    this.rumoured.clear();
    this.asks.clear();
    this.walked.clear(); this.walkedFrom = "";
    this.heading = null;
    this.days = [];
    this.met.clear();
    this.metList = Object.freeze([]);
    this.lastFall = null;
    this.wayBack = null;
    this.peaceful = false;
    this.daybreak = null;
    this.kindling = null;
    this.dawn = 0;
    this.poolTicks = 0;
    this.waymarkTick = -1;
    this.toast = null;
    this.timeTicks = Math.round(START_TIME * DAY_TICKS);
    this.weatherKind = "clear"; this.weatherTimer = 0; this.weatherIndex = 0; this.rain = 0; this.stormForced = null;
    this.playTicks = 0;
    this.selectedSlot = 0;
    this.mode = "survival";
    this.dirtySinceSave = true;
    this.miningProgress = 0;
    this.miningKey = null;
    this.held = NEUTRAL_HELD;
    this.screen = "none";
    this.chatLog = [];
    // Load the immediate surroundings synchronously; the streaming step fills the rest over the next seconds.
    this.loadChunksAround(this.spawn, Math.min(this.testMode ? this.simulationDistance : 3, this.simulationDistance), Number.POSITIVE_INFINITY);
    this.seedPassiveMobs();
  }

  private seedPassiveMobs(): void {
    const kinds: MobKind[] = ["snuffler", "mossback", "tuftram", "pipwing"];
    let placed = 0;
    for (let attempt = 0; attempt < 40 && placed < 6; attempt += 1) {
      const angle = hash3(attempt, 1, 0, this.world.seed) * Math.PI * 2;
      const radius = 6 + hash3(attempt, 2, 0, this.world.seed) * 14;
      const x = Math.floor(this.spawn.x + Math.cos(angle) * radius);
      const z = Math.floor(this.spawn.z + Math.sin(angle) * radius);
      if (!this.world.isLoaded(x, z)) continue;
      const top = this.world.topSolid(x, z);
      if (top <= SEA_LEVEL || this.world.get(x, top, z) !== blockByKey("grass_block")!.id) continue;
      const kind = kinds[Math.floor(hash3(attempt, 3, 0, this.world.seed) * kinds.length)]!;
      this.mobs.push(createMob(this.nextEntityId++, kind, vec3(x + 0.5, top + 1, z + 0.5)));
      placed += 1;
    }
  }

  private beginPlay(reason: string): void {
    if (this.phase !== "title") return;
    this.transition("playing", reason);
    this.emit("play-started", reason);
  }

  private die(cause: string): void {
    this.riding = null; this.mounted = null; this.aboard = null;
    this.effects.clear();
    this.stats.deaths += 1;
    this.held = NEUTRAL_HELD;
    this.miningProgress = 0;
    this.screen = "none";
    // Survival death scatters the inventory as item entities.
    if (this.mode === "survival") {
      this.lastFall = this.player.position;
      this.waymarkTick = -1;
      this.inventory.slots.forEach((slot, index) => { if (slot !== null) { this.spawnItem(slot.key, slot.count, slot.damage, vec3(this.player.position.x, this.player.position.y + 0.8, this.player.position.z), hash3(index, this.tick, 1, 3) * Math.PI * 2, 2.5); } });
      this.inventory.clear();
      this.armor.slots.forEach((slot, index) => { if (slot !== null) this.spawnItem(slot.key, slot.count, slot.damage, vec3(this.player.position.x, this.player.position.y + 0.8, this.player.position.z), hash3(index + 40, this.tick, 1, 3) * Math.PI * 2, 2.5); });
      this.armor.clear();
      this.player.xp = 0;
      this.player.level = 0;
    }
    this.renderer?.emitDebris(this.player.position, 0xff5b68, 40, this.tick);
    this.epitaph = this.epitaphFor(this.lastHarm);
    this.fellAt = `${Math.floor(this.player.position.x)}, ${Math.floor(this.player.position.y)}, ${Math.floor(this.player.position.z)}`;
    this.tell(this.epitaph);
    this.transition("dead", cause);
    this.emit("player-died", cause, this.stats.deaths);
  }

  /** What is said over a fallen wayfarer, by what it was that did for them. */
  private epitaphFor(source: string): string {
    if (source.startsWith("mob:")) {
      const mob = this.mobs.find((entry) => `mob:${entry.id}` === source);
      if (mob === undefined) return "Something in the dark got the better of you";
      return mob.kind === "stonewake" ? "The stonewake brought its fists down" : mob.kind === "squall" ? "A squall struck you out of the air" : `A ${MOB_DEFINITIONS[mob.kind].name.toLowerCase()} got the better of you`;
    }
    return EPITAPHS[source] ?? "The wilds claimed you";
  }

  private respawn(): void {
    this.epitaph = ""; this.fellAt = ""; this.lastHarm = "";
    this.loadChunksAround(this.spawn, this.simulationDistance, Number.POSITIVE_INFINITY);
    const top = this.world.topSolid(Math.floor(this.spawn.x), Math.floor(this.spawn.z));
    const spawn = vec3(this.spawn.x, Math.max(this.spawn.y, top + 1), this.spawn.z);
    const previous = this.player;
    this.player = this.createPlayer(spawn);
    this.player.xp = this.mode === "creative" ? previous.xp : 0;
    this.player.level = this.mode === "creative" ? previous.level : 0;
    this.player.flying = this.mode === "creative" && previous.flying;
    this.health.reset(PLAYER_ID);
    this.transition("playing", "respawn");
    this.emit("respawned", PLAYER_ID);
  }

  private applyHealthEvents(events: readonly { readonly kind: string; readonly entityId: string; readonly after: number; readonly appliedAmount: number }[]): void {
    for (const event of events) {
      if (event.entityId !== PLAYER_ID) continue;
      this.player.health = event.after;
      if (event.kind === "damaged") { this.player.lastDamageTick = this.tick; this.player.hurtTicks = 10; if (this.armorStruck) this.wearArmor(); this.emit("player-damaged", PLAYER_ID, event.appliedAmount); }
      if (event.kind === "healed") this.emit("player-healed", PLAYER_ID, event.appliedAmount);
      if (event.kind === "died" && this.phase === "playing") this.die("damage");
    }
    this.armorStruck = false;
  }

  /** Total defence points of the armour being worn. */
  private defence(): number {
    let total = 0;
    for (const slot of this.armor.slots) total += slot === null ? 0 : (armorOf(slot.key)?.defence ?? 0) + gradeOf(slot.damage);
    return total;
  }

  private hurt(amount: number, source: string, invulnerabilityTicks = 30): void {
    if (this.mode === "creative" || amount <= 0) return;
    this.lastHarm = source;
    // Armour meets blows, quills, blasts and thorns; it is no help against falls, hunger, drowning or lava.
    const met = !UNARMOURED_SOURCES.has(source);
    const defence = met ? this.defence() : 0;
    if (defence > 0) { amount = Math.max(1, Math.round(amount * (1 - armorReduction(defence)))); this.armorStruck = true; }
    // Stoneskin turns part of any harm the body can brace against; it is no help against hunger, drowning or the void.
    if (this.effects.has("stoneskin") && source !== "starvation" && source !== "drowning" && source !== "void" && source !== "command" && source !== "restore") amount = Math.max(1, Math.round(amount * STONESKIN_SHARE));
    this.health.requestDamage(PLAYER_ID, amount, { sourceId: source, invulnerabilityTicks });
  }

  /** Whether hummers are abroad: by day and in the dry. By night and in rain they keep indoors. */
  private hummersOut(): boolean {
    return this.daylight() >= HUMMER_DAYLIGHT && this.rain < 0.2 && this.mist() < 0.5;
  }

  /** Flowers a skep's hummers can reach: within four blocks to any side and two up or down. */
  private flowersBy(x: number, y: number, z: number): number {
    let flowers = 0;
    for (let dy = -2; dy <= 2; dy += 1) for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) if (FLOWERS.has(this.world.get(x + dx, y + dy, z + dz))) flowers += 1;
    return flowers;
  }

  /** Whether a skep's hummers will let it be handled: they are indoors, or there is a cookfire's smoke coming up under them. */
  private hummersLulled(x: number, y: number, z: number): boolean {
    if (!this.hummersOut()) return true;
    for (let dy = -4; dy <= 0; dy += 1) for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) if (this.world.get(x + dx, y + dy, z + dz) === COOKFIRE) return true;
    return false;
  }

  /** Roused hummers go for whoever is at their skep. */
  private sting(x: number, y: number, z: number): void {
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.8, z + 0.5), 0xf2b93a, 10, this.tick);
    this.emit("stung", `${x},${y},${z}`, this.mode === "creative" ? 0 : STING_HURT);
    if (this.mode !== "creative") this.hurt(STING_HURT, "sting", 20);
  }

  /** Cuts the comb out of a full skep with shears and leaves the skep to fill again. */
  private cutComb(x: number, y: number, z: number, tick: number): void {
    const lulled = this.hummersLulled(x, y, z);
    this.world.set(x, y, z, SKEP);
    this.spawnItem("comb", 2 + Math.floor(hash3(x, y, z, tick) * 2), 0, vec3(x + 0.5, y + 0.6, z + 0.5), this.player.yaw + Math.PI, 0.5);
    if (this.mode === "survival") this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
    this.swing = 1; this.dirtySinceSave = true;
    this.pendingObtained.add("*comb");
    this.emit("harvested", "comb", lulled ? 1 : 0);
    if (!lulled) this.sting(x, y, z);
  }

  /** Whether a buckler is up: in hand, with use held down, and nothing else open. */
  private get guarding(): boolean {
    return this.phase === "playing" && this.screen === "none" && this.held.use && this.heldStack()?.key === "buckler";
  }

  /**
   * Meets harm coming from a place with the buckler, if it is up and that place lies within the arc in front of
   * its holder. The buckler wears for it (the harder the blow, the more), and breaks in the end. Returns whether
   * the blow was turned; what that spares the wayfarer is the caller's to say.
   */
  private turnBlow(fromX: number, fromZ: number, amount: number, source: string): boolean {
    if (!this.guarding || this.mode === "creative" || amount <= 0) return false;
    const dx = fromX - this.player.position.x; const dz = fromZ - this.player.position.z;
    const away = Math.hypot(dx, dz);
    if (away > 1e-6 && (-Math.sin(this.player.yaw) * dx - Math.cos(this.player.yaw) * dz) / away < GUARD_ARC) return false;
    let buckler = this.heldStack();
    for (let wear = Math.max(1, Math.ceil(amount / 2)); wear > 0 && buckler !== null; wear -= 1) buckler = wearTool(buckler);
    this.inventory.set(this.selectedSlot, buckler);
    this.dirtySinceSave = true;
    this.pendingObtained.add("*turned");
    this.emit("blow-turned", source, amount);
    if (buckler === null) this.emit("buckler-broke", "buckler");
    return true;
  }

  /** Every worn piece takes a point of wear from a blow that landed; a spent piece falls apart. */
  private wearArmor(): void {
    for (let slot = 0; slot < 4; slot += 1) {
      const piece = this.armor.get(slot);
      if (piece === null) continue;
      const worn = wearTool(piece);
      this.armor.set(slot, worn);
      if (worn === null) this.emit("armor-broke", piece.key, slot);
    }
    this.dirtySinceSave = true;
  }

  /** Puts on the armour in the selected hotbar slot, swapping with whatever was worn there. */
  private don(): boolean {
    const held = this.heldStack();
    const stats = armorOf(held?.key);
    if (held === null || stats === null) return false;
    const worn = this.armor.get(stats.slot);
    this.armor.set(stats.slot, held);
    this.inventory.set(this.selectedSlot, worn);
    this.swing = 1;
    this.dirtySinceSave = true;
    this.emit("armor-donned", held.key, stats.slot);
    return true;
  }

  // --- Chunk streaming ---------------------------------------------------------------

  private loadChunksAround(position: Vec3, radius: number, budget: number): number {
    const cx = Math.floor(position.x / CHUNK);
    const cz = Math.floor(position.z / CHUNK);
    let loaded = 0;
    for (let ring = 0; ring <= radius && loaded < budget; ring += 1) {
      for (let dx = -ring; dx <= ring && loaded < budget; dx += 1) for (let dz = -ring; dz <= ring && loaded < budget; dz += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        if (this.world.hasChunk(cx + dx, cz + dz)) continue;
        this.world.ensureChunk(cx + dx, cz + dz);
        loaded += 1;
      }
    }
    return loaded;
  }

  // --- Simulation ------------------------------------------------------------------

  private stepRules(tick: number): void {
    try { this.stepRulesInner(tick); }
    catch (cause) { const message = cause instanceof Error ? `${cause.message}\n${cause.stack ?? ""}` : String(cause); if (this.ruleFailureList.length >= 16) this.ruleFailureList.shift(); this.ruleFailureList.push(Object.freeze({ tick, message })); throw cause; }
  }

  private readonly ruleFailureList: Array<Readonly<{ tick: number; message: string }>> = [];

  private stepRulesInner(tick: number): void {
    this.tick = tick;
    this.tickEvents = [];
    this.explosions = [];
    for (const text of this.pendingCommands.splice(0)) this.runCommand(text);
    if (this.phase === "title") {
      if (this.pressed.has("start")) { this.newWorld(); this.beginPlay("new-world"); this.tell("Set out"); }
      else if (this.pressed.has("continue") && this.hasSave) this.beginPlay("continue");
    } else if (this.phase === "dead") {
      if (this.pressed.has("respawn")) this.respawn();
      else if (this.pressed.has("quit")) this.quitToTitle();
    } else if (this.phase === "paused") {
      if (this.pressed.has("escape") || this.pressed.has("continue")) this.transition("playing", "resume");
      else if (this.pressed.has("quit")) { this.requestSave("quit"); this.quitToTitle(); }
    }
    if (this.phase === "playing") this.stepPlay(tick);
    if (this.pressed.has("save") && this.phase !== "title") this.requestSave("manual");
    this.pressed.clear();
    this.publishFrame();
  }

  private quitToTitle(): void {
    this.screen = "none";
    this.held = NEUTRAL_HELD;
    this.transition("title", "quit");
  }

  private stepPlay(tick: number): void {
    const player = this.player;
    this.playTicks += 1;
    this.timeTicks = (this.timeTicks + 1) % DAY_TICKS;
    this.stepWeather(tick);
    if (this.pressed.has("escape")) {
      if (this.screen !== "none") { this.closeScreen(); }
      else { this.held = NEUTRAL_HELD; this.transition("paused", "menu"); return; }
    }
    if (this.pressed.has("inventory")) { if (this.screen === "none") this.openScreen("inventory"); else this.closeScreen(); }
    if (this.pressed.has("chat") && this.screen === "none") this.openScreen("chat");
    if (this.pressed.has("toggle-perspective")) { this.perspective = (this.perspective + 1) % 3; this.thirdPerson = this.perspective !== 0; this.emit("perspective", ["first", "third-back", "third-front"][this.perspective] ?? "first"); }
    if (this.pressed.has("toggle-debug")) this.debugOverlay = !this.debugOverlay;
    if (this.pressed.has("toggle-hud")) this.hudHidden = !this.hudHidden;
    if (this.pressed.has("fly-toggle") && this.mode === "creative") { player.flying = !player.flying; player.velocity = vec3(player.velocity.x, 0, player.velocity.z); }
    this.handleHotbar();
    if (this.pressed.has("drop")) this.dropHeld();
    const uiOpen = this.screen !== "none";
    if (uiOpen) { this.held = Object.freeze({ ...this.held, attack: false, use: false }); }

    // Streaming: a few chunks per tick near the player, unload far ones.
    this.loadChunksAround(player.position, this.simulationDistance, this.testMode ? 64 : 2);
    if (tick % 120 === 0) this.world.unloadBeyond(Math.floor(player.position.x / CHUNK), Math.floor(player.position.z / CHUNK), this.simulationDistance + 2);

    this.stepSkiffs();
    this.stepTrundles(tick);
    this.stepFlares(tick);
    this.stepMovement(tick);
    this.stepSurvival(tick);
    this.updateTarget();
    if (!uiOpen) {
      this.stepMining(tick);
      if (this.pressed.has("use-start")) { /* handled through held */ }
      this.stepUse(tick);
    } else { this.miningProgress = 0; this.eating = 0; }
    this.stepItems(tick);
    this.stepMobs(tick);
    if (tick % 20 === 0) this.noteCreatures();
    if (tick % 40 === 0 && this.auroraOut()) this.pendingObtained.add("*aurora");
    this.stepQuills(tick);
    this.stepBobber(tick);
    this.stepKegs(tick);
    this.stepBoulders(tick);
    this.stepEffects(tick);
    if (tick % 40 === 0 && this.signs.size > 0) this.pruneSigns();
    if (tick % 40 === 10 && this.hangings.size > 0) for (const [key, hanging] of this.hangings) if (this.world.isLoaded(hanging.x, hanging.z) && this.world.definition(hanging.x, hanging.y, hanging.z).shape !== "hanging") this.hangings.delete(key);
    if (tick % 40 === 20 && this.chimes.size > 0) for (const key of [...this.chimes.keys()]) { const [cx, cy, cz] = key.split(",").map(Number) as [number, number, number]; if (this.world.isLoaded(cx, cz) && this.world.get(cx, cy, cz) !== CHIME) this.chimes.delete(key); }
    if (this.cookfires.size > 0) this.stepCookfires(tick);
    if (this.shelves.size > 0 && tick % 10 === 5) this.stepShelves();
    this.stepCompanions(tick);
    this.stepDaybreak(tick);
    if (this.leafWatch.size > 0) this.stepLeaves(tick);
    if (this.hearthTicks > 0) this.hearthTicks -= 1;
    if (tick % 4 === 0) this.prompt = uiOpen ? null : this.readPrompt(tick);
    // The wares fold away if the peddler is lost sight of or left behind.
    if (this.screen === "barter") { const post = this.barterPost(); if (post === null || Math.hypot(post.mob.position.x - this.player.position.x, post.mob.position.z - this.player.position.z) > 6) this.closeScreen(); }
    this.stepOrbs();
    this.stepFurnaces();
    this.stepChutes(tick);
    this.stepStillpool();
    this.stepPlates(tick);
    this.stepRelays(tick);
    this.stepBlocks(tick);
    this.settleAmberwork();
    this.stepMilestones(tick);
    if (this.attackCooldown > 0) this.attackCooldown -= 1;
    if (this.swing > 0) this.swing -= 0.1;
    if (player.hurtTicks > 0) player.hurtTicks -= 1;
    if (this.dirtySinceSave && this.playTicks % AUTOSAVE_TICKS === 0) this.requestSave("autosave");
  }

  private openScreen(screen: Screen, furnace: Vec3 | null = null): void {
    this.screen = screen;
    this.craftSize = screen === "crafting" ? 3 : 2;
    this.furnacePos = furnace;
    this.held = NEUTRAL_HELD;
    this.miningProgress = 0;
    this.eating = 0;
    this.updateCraftResult();
    this.emit("screen-opened", screen);
  }

  private closeScreen(): void {
    // Anything left on the crafting grid or the cursor returns to the inventory (or drops).
    for (let index = 0; index < 9; index += 1) { const slot = this.craft.get(index); if (slot !== null) { const leftover = this.inventory.add(slot.key, slot.count, HOTBAR, slot.damage); if (leftover > 0) this.spawnItem(slot.key, leftover, slot.damage, this.eyePosition(), this.player.yaw, 3); this.craft.set(index, null); } }
    if (this.cursor !== null) { const leftover = this.inventory.add(this.cursor.key, this.cursor.count, HOTBAR, this.cursor.damage); if (leftover > 0) this.spawnItem(this.cursor.key, leftover, this.cursor.damage, this.eyePosition(), this.player.yaw, 3); this.cursor = null; }
    this.craftResult = null;
    this.writingAt = null;
    this.paintingAt = null;
    this.emit("screen-closed", this.screen);
    this.screen = "none";
    this.furnacePos = null;
    this.barterMob = null;
  }

  private handleHotbar(): void {
    for (let slot = 1; slot <= 9; slot += 1) if (this.pressed.has(`select-${slot}` as Action)) { this.selectedSlot = slot - 1; this.emit("slot-selected", this.inventory.get(slot - 1)?.key ?? "", slot - 1); }
    if (this.pressed.has("next-slot")) { this.selectedSlot = (this.selectedSlot + 1) % 9; this.emit("slot-selected", this.inventory.get(this.selectedSlot)?.key ?? "", this.selectedSlot); }
    if (this.pressed.has("previous-slot")) { this.selectedSlot = (this.selectedSlot + 8) % 9; this.emit("slot-selected", this.inventory.get(this.selectedSlot)?.key ?? "", this.selectedSlot); }
    if (this.pressed.has("pick")) this.pickBlock();
  }

  /**
   * Reaches for the block looked at. If the belt holds it, that slot is taken in hand; if only the pack does, it
   * changes places with a belt slot (the one in hand if that is empty, else the first empty one, else the one in
   * hand); in creative, with none anywhere, a full stack of it is made there. Nothing is ever lost to it.
   */
  private pickBlock(): void {
    if (this.target === null || this.screen !== "none") return;
    const item = itemForBlock(blockById(this.world.get(this.target.x, this.target.y, this.target.z)));
    if (item === undefined || item.key === "air") return;
    let slot = -1;
    let from = -1;
    for (let index = 0; index < this.inventory.size; index += 1) {
      if (this.inventory.get(index)?.key !== item.key) continue;
      if (index < 9) { slot = index; break; }
      if (from < 0) from = index;
    }
    if (slot < 0) {
      if (from < 0 && this.mode !== "creative") { this.emit("block-picked", item.key, -1); return; }
      let to = this.selectedSlot;
      if (this.inventory.get(to) !== null) for (let index = 0; index < 9; index += 1) if (this.inventory.get(index) === null) { to = index; break; }
      if (from < 0) {
        // Creative makes one. What was in the way is put by in the pack, or stays in hand if the pack is full and another belt slot must do.
        const displaced = this.inventory.get(to);
        if (displaced !== null) {
          let room = -1;
          for (let index = 9; index < this.inventory.size; index += 1) if (this.inventory.get(index) === null) { room = index; break; }
          if (room < 0) { this.emit("block-picked", item.key, -1); return; }
          this.inventory.set(room, displaced);
        }
        this.inventory.set(to, stack(item.key, item.maxStack));
      } else {
        const moved = this.inventory.get(from);
        this.inventory.set(from, this.inventory.get(to));
        this.inventory.set(to, moved);
      }
      this.dirtySinceSave = true;
      slot = to;
    }
    this.selectedSlot = slot;
    this.emit("slot-selected", item.key, slot);
    this.emit("block-picked", item.key, slot);
  }

  private heldStack(): SlotValue { return this.inventory.get(this.selectedSlot); }

  private heldTool(): { type: ToolType; tier: number } {
    const tool = itemByKey(this.heldStack()?.key ?? "")?.tool;
    return tool === null || tool === undefined ? { type: "none", tier: 0 } : { type: tool.type, tier: tool.tier };
  }

  private dropHeld(): void {
    const slot = this.heldStack();
    if (slot === null) return;
    this.inventory.take(this.selectedSlot, 1);
    this.spawnItem(slot.key, 1, slot.damage, this.eyePosition(), this.player.yaw, 5, TUNING.dropPickupDelayTicks);
    this.emit("item-dropped", slot.key, 1);
  }

  // --- Movement ---------------------------------------------------------------------

  // --- Skiffs ------------------------------------------------------------------------

  /** Nearest skiff whose hull the view ray meets within reach, with the distance to it. */
  private skiffUnderCrosshair(reach: number): { skiff: Skiff; distance: number } | null {
    const eye = this.eyePosition();
    const dir = this.viewDirection();
    let best: { skiff: Skiff; distance: number } | null = null;
    for (const skiff of this.skiffs) {
      if (skiff.id === this.riding) continue;
      let tMin = 0; let tMax = best?.distance ?? reach;
      let hit = true;
      for (const [o, d, lo, hi] of [[eye.x, dir.x, skiff.position.x - 0.7, skiff.position.x + 0.7], [eye.y, dir.y, skiff.position.y, skiff.position.y + SKIFF_HEIGHT], [eye.z, dir.z, skiff.position.z - 0.7, skiff.position.z + 0.7]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { hit = false; break; } continue; }
        let t1 = (lo - o) / d; let t2 = (hi - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
        if (tMin > tMax) { hit = false; break; }
      }
      if (!hit || (this.target !== null && this.target.distance < tMin)) continue;
      best = { skiff, distance: tMin };
    }
    return best;
  }

  /** Nearest trundle the view ray meets within reach, with the distance to it. */
  private trundleUnderCrosshair(reach: number): { trundle: Trundle; distance: number } | null {
    const eye = this.eyePosition();
    const dir = this.viewDirection();
    let best: { trundle: Trundle; distance: number } | null = null;
    for (const trundle of this.trundles) {
      if (trundle.id === this.aboard) continue;
      let tMin = 0; let tMax = best?.distance ?? reach;
      let hit = true;
      const at = trundle.position;
      for (const [o, d, lo, hi] of [[eye.x, dir.x, at.x - TRUNDLE_HALF_WIDTH, at.x + TRUNDLE_HALF_WIDTH], [eye.y, dir.y, at.y, at.y + TRUNDLE_HEIGHT], [eye.z, dir.z, at.z - TRUNDLE_HALF_WIDTH, at.z + TRUNDLE_HALF_WIDTH]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { hit = false; break; } continue; }
        let t1 = (lo - o) / d; let t2 = (hi - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
        if (tMin > tMax) { hit = false; break; }
      }
      // The track it stands on is a sliver under it, so only a block well in front of the trundle hides it.
      if (!hit || (this.target !== null && this.target.distance < tMin - 0.2)) continue;
      best = { trundle, distance: tMin };
    }
    return best;
  }

  /** Works out where a trundle's place on the line puts it in the world. */
  private seatTrundle(trundle: Trundle): void {
    const shape = trackShape((x, y, z) => this.world.get(x, y, z), trundle.x, trundle.y, trundle.z);
    if (shape === null) return;
    const point = trackPoint(shape, trundle.s);
    trundle.position = vec3(trundle.x + point.x, trundle.y + point.y + 1 / 16, trundle.z + point.z);
    trundle.yaw = Math.atan2(-point.dx, -point.dz);
    trundle.pitch = Math.asin(Math.max(-1, Math.min(1, point.dy)));
  }

  /** Sets a trundle from the hand onto the length of track under the crosshair. */
  private setTrundle(): boolean {
    const target = this.target;
    if (target === null || !isTrack(this.world.get(target.x, target.y, target.z))) return false;
    if (this.trundles.some((other) => other.x === target.x && other.y === target.y && other.z === target.z) || this.trundles.length >= 1024) return false;
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    const trundle: Trundle = { id: this.nextEntityId++, x: target.x, y: target.y, z: target.z, s: 0.5, speed: 0, position: vec3(target.x + 0.5, target.y, target.z + 0.5), yaw: 0, pitch: 0 };
    this.seatTrundle(trundle);
    this.trundles.push(trundle);
    this.swing = 1;
    this.dirtySinceSave = true;
    this.emit("trundle-set", `${target.x},${target.y},${target.z}`);
    return true;
  }

  /** Rolls every trundle on. A rider punts theirs along the line, the way they face; one whose track is taken up falls back into something to carry. */
  private stepTrundles(tick: number): void {
    if (this.trundles.length === 0) return;
    const get = (x: number, y: number, z: number): number => this.world.get(x, y, z);
    const lost: Trundle[] = [];
    const rolled: { trundle: Trundle; x: number; y: number; z: number; s: number; speed: number }[] = [];
    for (const trundle of this.trundles) {
      if (!this.world.isLoaded(trundle.x, trundle.z)) continue;
      rolled.push({ trundle, x: trundle.x, y: trundle.y, z: trundle.z, s: trundle.s, speed: trundle.speed });
      const ridden = trundle.id === this.aboard && this.phase === "playing";
      let push = 0;
      if (ridden && this.screen === "none" && this.move.z !== 0) {
        // Forward punts it along whichever way down the line the wayfarer is facing; back hauls against that.
        const facing = -Math.sin(this.player.yaw) * -Math.sin(trundle.yaw) + -Math.cos(this.player.yaw) * -Math.cos(trundle.yaw) >= 0 ? 1 : -1;
        push = this.move.z < 0 ? facing : -facing;
      }
      const before = trundle.speed;
      const step = stepCart(get, trundle, DT, push);
      if (!step.onTrack) { lost.push(trundle); continue; }
      this.seatTrundle(trundle);
      if (ridden) {
        if (step.crossed > 0) { this.emit("trundle-clack", `${trundle.x},${trundle.y},${trundle.z}`, Math.round(Math.abs(trundle.speed) * 10)); this.pendingObtained.add("*rolled"); }
        if (step.stopped && Math.abs(before) > 1) this.emit("trundle-stopped", `${trundle.x},${trundle.y},${trundle.z}`, Math.round(Math.abs(before) * 10));
      }
      if (trundle.speed !== 0 || before !== 0) this.dirtySinceSave = true;
    }
    // Trundles on one line bump: the one closing on the other stays where it was and hands its pace on, a little the poorer.
    for (let i = 0; i < rolled.length; i += 1) for (let j = i + 1; j < rolled.length; j += 1) {
      const a = rolled[i]!; const b = rolled[j]!;
      if (lost.includes(a.trundle) || lost.includes(b.trundle)) continue;
      const span = (): [number, number, number, number] => { const dx = b.trundle.position.x - a.trundle.position.x; const dy = b.trundle.position.y - a.trundle.position.y; const dz = b.trundle.position.z - a.trundle.position.z; return [dx, dy, dz, Math.hypot(dx, dy, dz)]; };
      const along = (trundle: Trundle, dx: number, dy: number, dz: number, gap: number): number => { const shape = trackShape(get, trundle.x, trundle.y, trundle.z); if (shape === null) return 0; const point = trackPoint(shape, trundle.s); return (point.dx * dx + point.dy * dy + point.dz * dz) / gap; };
      let [dx, dy, dz, gap] = span();
      if (gap >= TRUNDLE_GAP || gap < 1e-6) continue;
      if (a.trundle.speed * along(a.trundle, dx, dy, dz, gap) - b.trundle.speed * along(b.trundle, dx, dy, dz, gap) <= 0.01) continue;
      for (const was of [a, b]) { was.trundle.x = was.x; was.trundle.y = was.y; was.trundle.z = was.z; was.trundle.s = was.s; was.trundle.speed = was.speed; this.seatTrundle(was.trundle); }
      [dx, dy, dz, gap] = span();
      if (gap < 1e-6) continue;
      const ka = along(a.trundle, dx, dy, dz, gap); const kb = along(b.trundle, dx, dy, dz, gap);
      const ua = a.speed * ka; const ub = b.speed * kb;
      a.trundle.speed = Math.abs(ka) > 0.2 ? ub * TRUNDLE_BUMP_KEEP / ka : 0;
      b.trundle.speed = Math.abs(kb) > 0.2 ? ua * TRUNDLE_BUMP_KEEP / kb : 0;
      if (ua - ub > 0.8) this.emit("trundle-bump", `${b.trundle.x},${b.trundle.y},${b.trundle.z}`, Math.round((ua - ub) * 10));
      this.dirtySinceSave = true;
    }
    // A trundle at a roll bowls creatures off the line: they are thrown clear to one side, the wild ones the worse for the knock,
    // and it rolls on the slower. Whoever will not be moved stops it dead.
    for (const { trundle } of rolled) {
      const pace = Math.abs(trundle.speed);
      if (pace < TRUNDLE_BOWL_PACE || lost.includes(trundle)) continue;
      const shape = trackShape(get, trundle.x, trundle.y, trundle.z);
      if (shape === null) continue;
      const point = trackPoint(shape, trundle.s);
      const way = Math.sign(trundle.speed); const flat = Math.hypot(point.dx, point.dz) || 1;
      const tx = point.dx * way / flat; const tz = point.dz * way / flat;
      for (const mob of this.mobs) {
        if (mob.deadTicks > 0 || mob.hurtTicks > 0 || mob.id === this.riding || mob.id === this.mounted) continue;
        const definition = MOB_DEFINITIONS[mob.kind];
        const dx = mob.position.x - trundle.position.x; const dz = mob.position.z - trundle.position.z;
        if (Math.hypot(dx, dz) > TRUNDLE_HALF_WIDTH + definition.halfWidth || dx * tx + dz * tz < -0.2) continue;
        if (mob.position.y > trundle.position.y + TRUNDLE_HEIGHT || mob.position.y + definition.height < trundle.position.y) continue;
        if (definition.steadfast) { trundle.speed = 0; this.emit("trundle-bump", `${trundle.x},${trundle.y},${trundle.z}`, Math.round(pace * 10)); this.dirtySinceSave = true; break; }
        // Thrown on and to whichever side of the line it stood nearer (by its number, if it stood square on it).
        const across = dx * -tz + dz * tx;
        const side = Math.abs(across) > 0.05 ? Math.sign(across) : mob.id % 2 === 0 ? 1 : -1;
        damageMob(mob, definition.hostile ? Math.max(1, Math.round(pace / TRUNDLE_BOWL_HARM_PACE)) : 0, mob.position.x - tx * 0.6 - -tz * side, mob.position.z - tz * 0.6 - tx * side, 0.3 + pace / 24);
        trundle.speed *= TRUNDLE_BOWL_KEEP;
        this.emit("trundle-bowled", mob.kind, Math.round(pace * 10));
        this.dirtySinceSave = true;
      }
    }
    for (const trundle of lost) this.breakTrundle(trundle, tick);
  }

  /** Knocks a trundle back into something that can be carried, setting down whoever was in it. */
  private breakTrundle(trundle: Trundle, tick: number): void {
    this.trundles = this.trundles.filter((other) => other !== trundle);
    if (this.aboard === trundle.id) { this.aboard = null; this.player.position = vec3(trundle.position.x, trundle.position.y + 0.05, trundle.position.z); this.player.velocity = vec3(0, 0, 0); this.player.fallStart = this.player.position.y; }
    if (this.mode === "survival") this.spawnItem("trundle", 1, 0, vec3(trundle.position.x, trundle.position.y + 0.3, trundle.position.z), 0, 0.5);
    this.renderer?.emitDebris(vec3(trundle.position.x, trundle.position.y + 0.3, trundle.position.z), 0xc8955a, 14, tick);
    this.dirtySinceSave = true;
    this.emit("trundle-broken", PLAYER_ID);
  }

  /** Seats the wayfarer in the trundle they are riding. Returns false once they have climbed out. */
  private rideTrundle(tick: number): boolean {
    const trundle = this.trundles.find((candidate) => candidate.id === this.aboard);
    const player = this.player;
    if (trundle === undefined) { this.aboard = null; return false; }
    if (this.held.sneak && this.screen === "none" && tick - this.boardedTick > 12) {
      this.aboard = null;
      // Out onto footing beside the line if there is any within a stride; otherwise straight up out of the tub.
      let landing: Vec3 | null = null;
      for (let ring = 1; ring <= 2 && landing === null; ring += 1) for (let dx = -ring; dx <= ring && landing === null; dx += 1) for (let dz = -ring; dz <= ring && landing === null; dz += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        for (let y = trundle.y + 1; y >= trundle.y - 1; y -= 1) {
          const spot = vec3(trundle.x + dx + 0.5, y, trundle.z + dz + 0.5);
          if (!isFullCube(this.world.definition(trundle.x + dx, y - 1, trundle.z + dz)) || isTrack(this.world.get(trundle.x + dx, y, trundle.z + dz)) || this.world.isLiquid(trundle.x + dx, y, trundle.z + dz) || overlapsSolid(this.world, spot.x - TUNING.halfWidth, spot.y, spot.z - TUNING.halfWidth, spot.x + TUNING.halfWidth, spot.y + TUNING.height, spot.z + TUNING.halfWidth)) continue;
          landing = spot;
          break;
        }
      }
      player.position = landing ?? vec3(trundle.position.x, trundle.position.y + TRUNDLE_HEIGHT + 0.05, trundle.position.z);
      player.velocity = vec3(0, 0, 0);
      player.fallStart = player.position.y;
      this.emit("trundle-left", PLAYER_ID);
      return false;
    }
    player.position = vec3(trundle.position.x, trundle.position.y + TRUNDLE_SEAT, trundle.position.z);
    player.velocity = vec3(0, 0, 0);
    player.grounded = true;
    player.fallStart = player.position.y;
    player.inWater = false; player.eyeInWater = false; player.inLava = false;
    player.sprinting = false; player.sneaking = false; player.flying = false;
    player.walkPhase = 0;
    return true;
  }

  /** Sets a skiff from the hand onto the water (or the ground) under the crosshair. */
  private launchSkiff(): boolean {
    const hit = this.world.raycast(this.eyePosition(), this.viewDirection(), this.mode === "creative" ? TUNING.creativeReach : TUNING.reach, true);
    if (hit === null) return false;
    const definition = blockById(hit.id);
    const afloat = definition.fluid === "water";
    if (!afloat && hit.normal.y !== 1) return false;
    const position = vec3(hit.x + 0.5, afloat ? hit.y + fluidHeight(definition) - SKIFF_DRAUGHT : hit.y + 1, hit.z + 0.5);
    if (this.world.isSolid(Math.floor(position.x), Math.floor(position.y + 0.3), Math.floor(position.z))) return false;
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.skiffs.push({ id: this.nextEntityId++, position, velocity: vec3(0, 0, 0), yaw: this.player.yaw });
    this.swing = 1;
    this.dirtySinceSave = true;
    this.emit("skiff-launched", afloat ? "water" : "ground");
    return true;
  }

  private stepSkiffs(): void {
    const world = this.world;
    const uiOpen = this.screen !== "none";
    for (const skiff of this.skiffs) {
      const { x, y, z } = skiff.position;
      if (!world.isLoaded(Math.floor(x), Math.floor(z))) continue;
      // How deep the hull sits under the water's surface in its own column; it settles at its draught.
      const bx = Math.floor(x); const bz = Math.floor(z);
      let depth = 0;
      for (let by = Math.floor(y + 0.9); by >= Math.floor(y - 0.2); by -= 1) {
        const definition = blockById(world.get(bx, by, bz));
        if (definition.fluid !== "water") continue;
        depth = by + (blockById(world.get(bx, by + 1, bz)).fluid === "water" ? 1 : fluidHeight(definition)) - y;
        break;
      }
      const wet = depth > 0 ? 1 : 0;
      let vx = skiff.velocity.x; let vy = skiff.velocity.y; let vz = skiff.velocity.z;
      if (wet === 0) vy = Math.max(-40, vy - TUNING.gravity * DT);
      else vy += (Math.min(2.4, (depth - SKIFF_DRAUGHT) * 7) - vy) * 0.25;
      let wishX = 0; let wishZ = 0;
      const ridden = skiff.id === this.riding && this.phase === "playing";
      if (ridden && !uiOpen && wet > 0) {
        // Left and right swing the bow; forward and back row along it.
        skiff.yaw -= this.move.x * 1.9 * DT;
        const pace = this.move.z < 0 ? 6.4 * -this.move.z : -2.2 * this.move.z;
        wishX = -Math.sin(skiff.yaw) * pace;
        wishZ = -Math.cos(skiff.yaw) * pace;
      }
      const grip = wet > 0 ? (ridden ? 0.045 : 0.02) : 0.25;
      vx += (wishX - vx) * grip;
      vz += (wishZ - vz) * grip;
      const moved = moveWithCollision(world, skiff.position, SKIFF_HALF_WIDTH, SKIFF_HEIGHT, vx * DT, vy * DT, vz * DT);
      skiff.position = moved.position;
      skiff.velocity = vec3(moved.hitX ? 0 : vx, moved.hitY ? 0 : vy, moved.hitZ ? 0 : vz);
      if (skiff.position.y < -16) skiff.position = vec3(skiff.position.x, -16, skiff.position.z);
    }
  }

  /** Seats the wayfarer in the skiff they are riding. Returns false once they have stepped out. */
  private rideSkiff(): boolean {
    const skiff = this.skiffs.find((candidate) => candidate.id === this.riding);
    const player = this.player;
    if (skiff === undefined) { this.riding = null; this.mounted = null; this.aboard = null; return false; }
    if (this.held.sneak && this.screen === "none") {
      this.riding = null; this.mounted = null; this.aboard = null;
      // Step out onto dry footing if any lies within a stride; otherwise over the side.
      let landing: Vec3 | null = null;
      const bx = Math.floor(skiff.position.x); const by = Math.floor(skiff.position.y + 0.5); const bz = Math.floor(skiff.position.z);
      for (let ring = 1; ring <= 2 && landing === null; ring += 1) for (let dx = -ring; dx <= ring && landing === null; dx += 1) for (let dz = -ring; dz <= ring && landing === null; dz += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        for (let y = by + 1; y >= by - 1; y -= 1) {
          const spot = vec3(bx + dx + 0.5, y, bz + dz + 0.5);
          if (!isFullCube(this.world.definition(bx + dx, y - 1, bz + dz)) || this.world.isLiquid(bx + dx, y, bz + dz) || overlapsSolid(this.world, spot.x - TUNING.halfWidth, spot.y, spot.z - TUNING.halfWidth, spot.x + TUNING.halfWidth, spot.y + TUNING.height, spot.z + TUNING.halfWidth)) continue;
          landing = spot;
          break;
        }
      }
      if (landing === null) {
        // Over the port side, if there is room for it; otherwise straight up off the deck.
        const side = vec3(skiff.position.x - Math.cos(skiff.yaw) * 1.15, skiff.position.y - 0.4, skiff.position.z + Math.sin(skiff.yaw) * 1.15);
        landing = overlapsSolid(this.world, side.x - TUNING.halfWidth, side.y, side.z - TUNING.halfWidth, side.x + TUNING.halfWidth, side.y + TUNING.height, side.z + TUNING.halfWidth) ? vec3(skiff.position.x, skiff.position.y + SKIFF_HEIGHT + 0.05, skiff.position.z) : side;
      }
      player.position = landing;
      player.velocity = vec3(0, 0, 0);
      skiff.velocity = vec3(0, skiff.velocity.y, 0);
      player.fallStart = player.position.y;
      this.emit("skiff-left", PLAYER_ID);
      return false;
    }
    player.position = vec3(skiff.position.x, skiff.position.y + SKIFF_DECK - 0.55, skiff.position.z);
    player.velocity = vec3(0, 0, 0);
    player.grounded = true;
    player.fallStart = player.position.y;
    player.inWater = false; player.eyeInWater = false; player.inLava = false;
    player.sprinting = false; player.sneaking = false; player.flying = false;
    player.walkPhase = 0;
    return true;
  }

  /** Keeps the wayfarer in the saddle of the loper they ride. Returns false once they are off it. */
  private rideMount(tick: number): boolean {
    const mob = this.mobs.find((candidate) => candidate.id === this.mounted && candidate.deadTicks === 0);
    const player = this.player;
    if (mob !== undefined && mob.kind === "paddleback") return this.rideTow(mob, tick);
    if (mob === undefined || !mob.saddled) { this.mounted = null; return false; }
    const height = MOB_DEFINITIONS[mob.kind].height;
    if (this.held.sneak && this.screen === "none" && tick - this.boardedTick > 12) {
      this.mounted = null;
      // Down on the near side if there is room, then the off side, else straight off the top.
      const clear = (spot: Vec3): boolean => !overlapsSolid(this.world, spot.x - TUNING.halfWidth, spot.y, spot.z - TUNING.halfWidth, spot.x + TUNING.halfWidth, spot.y + TUNING.height, spot.z + TUNING.halfWidth);
      const near = vec3(mob.position.x - Math.cos(mob.yaw) * 1.05, mob.position.y + 0.05, mob.position.z + Math.sin(mob.yaw) * 1.05);
      const off = vec3(mob.position.x + Math.cos(mob.yaw) * 1.05, mob.position.y + 0.05, mob.position.z - Math.sin(mob.yaw) * 1.05);
      // A side with nothing under it for a long way down is no place to get off: on a ledge the wayfarer comes off the top, onto the ground the mount stands on.
      const footed = (spot: Vec3): boolean => {
        for (let depth = 0; depth <= 3; depth += 1) { const id = this.world.get(Math.floor(spot.x), Math.floor(spot.y) - 1 - depth, Math.floor(spot.z)); if (id !== AIR && blockById(id).fluid !== "lava") return true; }
        return false;
      };
      const good = (spot: Vec3): boolean => clear(spot) && footed(spot);
      player.position = good(near) ? near : good(off) ? off : vec3(mob.position.x, mob.position.y + height + 0.05, mob.position.z);
      player.velocity = vec3(0, 0, 0);
      player.fallStart = player.position.y;
      this.emit("dismounted", mob.kind, mob.id);
      return false;
    }
    const seat = mob.position.y + MOUNT_SEAT;
    // A block taken in stride lifts the saddle at once; the view follows it up smoothly.
    const rise = seat - player.position.y;
    this.stepLift = rise > 0.3 && rise < 1.3 ? Math.min(1.2, this.stepLift + rise) : this.stepLift < 0.004 ? 0 : this.stepLift * 0.82;
    player.position = vec3(mob.position.x, seat, mob.position.z);
    player.velocity = vec3(0, 0, 0);
    player.grounded = true;
    player.fallStart = player.position.y;
    player.inWater = false; player.eyeInWater = false; player.inLava = false;
    player.sprinting = false; player.sneaking = false; player.flying = false;
    player.walkPhase = 0;
    // Hoofbeats on whatever is underfoot.
    this.hoofTravel += Math.hypot(mob.velocity.x, mob.velocity.z) * DT;
    if (mob.grounded && this.hoofTravel > 1.9) {
      this.hoofTravel = 0;
      const sound = this.world.definition(Math.floor(mob.position.x), Math.floor(mob.position.y - 0.05), Math.floor(mob.position.z)).sound;
      if (sound !== "none") this.emit("hoofbeat", sound);
    }
    return true;
  }

  /**
   * Keeps the wayfarer along the shell of the paddleback that tows them: it swims where they look for as long as its
   * mouthful of ribbonweed lasts, and the air it carries under its shell is theirs to breathe meanwhile.
   */
  private rideTow(mob: Mob, tick: number): boolean {
    const player = this.player;
    const released = this.held.sneak && this.screen === "none" && tick - this.boardedTick > 12;
    this.towTicks -= 1;
    if (released || this.towTicks <= 0 || !mob.inWater) {
      this.mounted = null;
      this.towTicks = 0;
      player.velocity = vec3(mob.velocity.x * 0.5, 0, mob.velocity.z * 0.5);
      player.fallStart = player.position.y;
      if (!released) this.chat(mob.inWater ? "The paddleback shrugs you off and rows on" : "The paddleback will not leave the water");
      this.emit("tow-ended", mob.kind, mob.id);
      return false;
    }
    if (this.towTicks === TOW_FLAGGING) { this.chat("The paddleback is slowing: it wants more ribbonweed"); this.emit("tow-flagging", mob.kind, mob.id); }
    player.position = vec3(mob.position.x, mob.position.y + 0.3, mob.position.z);
    player.velocity = vec3(0, 0, 0);
    player.grounded = false;
    player.fallStart = player.position.y;
    player.inWater = true; player.inLava = false;
    player.eyeInWater = this.world.submerged(player.position.x, player.position.y + this.eyeHeight(), player.position.z);
    player.sprinting = false; player.sneaking = false; player.flying = false;
    player.walkPhase = 0;
    return true;
  }

  /** Whether fireflies are out where the wayfarer stands: over the Reedmire, after dark, in dry air. */
  private firefliesOut(): boolean {
    const player = this.player;
    if (realmAt(player.position.z) === "gloam" || player.eyeInWater || player.position.y > 96) return false;
    return this.world.biomeAt(Math.floor(player.position.x), Math.floor(player.position.z)) === BIOME.fen && this.daylight() < 0.4 && this.rain < 0.3;
  }

  /** Sweeps the jar in hand through the fireflies and claps the lid on: a glowjar. */
  private catchFireflies(tick: number): boolean {
    if (!this.firefliesOut()) return false;
    this.swing = 1;
    if (this.mode === "survival") this.swapHeld("glowjar");
    else if (this.inventory.add("glowjar", 1, HOTBAR) > 0) this.spawnItem("glowjar", 1, 0, this.eyePosition(), this.player.yaw, 3);
    const eye = this.eyePosition(); const direction = this.viewDirection();
    this.renderer?.emitDebris(vec3(eye.x + direction.x * 1.2, eye.y + direction.y * 1.2, eye.z + direction.z * 1.2), 0xf2e36a, 10, tick);
    this.pendingObtained.add("glowjar");
    this.dirtySinceSave = true;
    this.emit("fireflies-caught", "glowjar");
    return true;
  }

  /** Lays the floatleaf in hand on the still water under the crosshair, where there is open air over it. */
  private layFloatleaf(tick: number): boolean {
    const reach = this.mode === "creative" ? TUNING.creativeReach : TUNING.reach;
    const hit = this.world.raycast(this.eyePosition(), this.viewDirection(), reach, true);
    if (hit === null || hit.id !== WATER) return false;
    if (this.world.get(hit.x, hit.y + 1, hit.z) !== AIR) { this.emit("place-blocked", "floatleaf"); return true; }
    if (this.mode === "survival" && this.inventory.take(this.selectedSlot, 1) <= 0) return false;
    this.world.set(hit.x, hit.y, hit.z, FLOATLEAF);
    this.stats.placed += 1;
    this.dirtySinceSave = true;
    this.swing = 1;
    this.renderer?.emitDebris(vec3(hit.x + 0.5, hit.y + 1, hit.z + 0.5), 0x4f9a4a, 6, tick);
    this.emit("block-placed", "floatleaf", this.stats.placed);
    this.updateTarget();
    return true;
  }

  /** What use does to a paddleback under the crosshair: a ribbon of weed buys a tow; more of it, held out mid-tow, buys a longer one. */
  private handlePaddleback(tick: number): boolean {
    const slot = this.heldStack();
    if (slot?.key !== "ribbonweed" || this.riding !== null || this.aboard !== null) return false;
    const towing = this.mounted === null ? null : this.mobs.find((candidate) => candidate.id === this.mounted && candidate.kind === "paddleback" && candidate.deadTicks === 0) ?? null;
    if (this.mounted !== null && towing === null) return false;
    const mob = towing ?? this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : 3.5, (candidate) => candidate.kind === "paddleback");
    if (mob === null) return false;
    if (towing !== null && this.towTicks > TOW_TICKS - 100) return true;
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1;
    this.towTicks = TOW_TICKS;
    this.renderer?.emitDebris(vec3(mob.position.x, mob.position.y + 0.8, mob.position.z), 0x7fd6c2, 9, tick);
    this.emit("mob-fed", mob.kind, mob.id);
    if (towing === null) {
      this.mounted = mob.id; this.boardedTick = tick; this.drawTicks = 0;
      this.pendingObtained.add("*towed");
      this.emit("tow-began", mob.kind, mob.id);
    }
    return true;
  }

  /** What use does to a grown loper under the crosshair: pad it, climb on, or (sneaking, bare-handed) take the pad off. */
  private handleLoper(tick: number): boolean {
    if (this.mounted !== null || this.riding !== null) return false;
    const slot = this.heldStack();
    const mob = this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : 3.5, (candidate) => candidate.kind === "loper" && candidate.age >= 0);
    if (mob === null) return false;
    if (!mob.saddled) {
      if (slot?.key !== "riding_pad") return false;
      // A wild one will not stand for it.
      if (!mob.kept && this.mode !== "creative") { mob.panicTicks = 60; this.emit("mob-refused", mob.kind, mob.id); return true; }
      mob.saddled = true; mob.kept = true;
      if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
      this.swing = 1; this.dirtySinceSave = true;
      this.emit("saddled", mob.kind, mob.id);
      return true;
    }
    if (this.held.sneak) {
      if (slot !== null) return false;
      mob.saddled = false;
      this.spawnItem("riding_pad", 1, 0, vec3(mob.position.x, mob.position.y + 1.2, mob.position.z), this.player.yaw + Math.PI, 1);
      this.swing = 1; this.dirtySinceSave = true;
      this.emit("unsaddled", mob.kind, mob.id);
      return true;
    }
    // Its treat still goes to its mouth, not its back.
    if (slot?.key === MOB_DEFINITIONS[mob.kind].favourite) return false;
    this.mounted = mob.id; this.boardedTick = tick; this.drawTicks = 0; this.swing = 1; this.hoofTravel = 0;
    this.pendingObtained.add("*rode");
    this.emit("mounted", mob.kind, mob.id);
    return true;
  }

  private stepMovement(tick: number): void {
    if (this.riding !== null && this.rideSkiff()) return;
    if (this.mounted !== null && this.rideMount(tick)) return;
    if (this.aboard !== null && this.rideTrundle(tick)) return;
    const player = this.player;
    const uiOpen = this.screen !== "none";
    const move = uiOpen ? NEUTRAL_MOVE : this.move;
    const inWater = bodyInLiquid(this.world, player.position, TUNING.height);
    const feet = this.world.definition(Math.floor(player.position.x), Math.floor(player.position.y + 0.3), Math.floor(player.position.z));
    player.inWater = inWater;
    player.inLava = feet.fluid === "lava" && this.world.submerged(player.position.x, player.position.y + 0.1, player.position.z);
    player.eyeInWater = this.world.submerged(player.position.x, player.position.y + this.eyeHeight(), player.position.z);
    const sneaking = this.held.sneak && !player.flying && !uiOpen;
    player.sneaking = sneaking;
    if (this.mode !== "creative") player.flying = false;
    const wantsSprint = (this.held.sprint || player.sprinting) && move.z < -0.1 && !sneaking && !uiOpen && (this.mode === "creative" || player.hunger > 6);
    player.sprinting = wantsSprint && !inWater;
    const speed = player.flying ? TUNING.flySpeed * (player.sprinting ? 2 : 1) : inWater ? TUNING.waterSpeed * (this.effects.has("deepbreath") ? DEEPBREATH_PACE : 1) : (sneaking ? TUNING.sneakSpeed : this.guarding ? GUARD_PACE : player.sprinting ? TUNING.sprintSpeed : TUNING.walkSpeed) * (this.effects.has("fleet") ? FLEET_PACE : 1);
    const forwardX = -Math.sin(player.yaw);
    const forwardZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    const wishX = (forwardX * -move.z + rightX * move.x) * speed;
    const wishZ = (forwardZ * -move.z + rightZ * move.x) * speed;
    let vx = player.velocity.x;
    let vy = player.velocity.y;
    let vz = player.velocity.z;
    const onLadder = !player.flying && this.world.definition(Math.floor(player.position.x), Math.floor(player.position.y + 0.2), Math.floor(player.position.z)).shape === "ladder";
    // Ice gives the feet almost nothing to push against: slow to get going, and slower to stop.
    const onIce = player.grounded && !inWater && !player.flying && !onLadder && this.world.get(Math.floor(player.position.x), Math.floor(player.position.y - 0.05), Math.floor(player.position.z)) === ICE;
    const control = onIce ? ICE_GRIP : player.grounded || inWater || player.flying || onLadder ? 1 : TUNING.airControl;
    vx += (wishX - vx) * Math.min(1, control * 0.5);
    vz += (wishZ - vz) * Math.min(1, control * 0.5);
    const jump = this.pressed.has("jump") && !uiOpen;
    if (jump && this.mode === "creative" && tick - player.lastSpaceTick < 18 && tick - player.lastSpaceTick > 2) { player.flying = !player.flying; vy = 0; }
    if (jump) player.lastSpaceTick = tick;
    // Holding jump keeps rising while flying and keeps swimming up.
    const holdingJump = this.held.jump && !uiOpen;
    // With the hop on, a step that stopped the wayfarer last tick is taken as if the jump had been asked for.
    const hop = this.autoHop && this.bumped && !jump && player.grounded && !player.flying && !inWater && !player.inLava && !onLadder && !sneaking && !uiOpen && this.stepInTheWay(wishX, wishZ);
    if (hop) { vy = TUNING.jumpSpeed; player.grounded = false; player.lastJumpTick = tick; this.addExhaustion(player.sprinting ? 0.2 : 0.05); this.emit("jumped", PLAYER_ID, 1); }
    if (player.flying) {
      const rise = jump || holdingJump ? 1 : 0;
      const sink = this.held.sneak ? 1 : 0;
      vy = (rise - sink) * TUNING.flySpeed * 0.8;
      if (this.gliding) { this.gliding = false; this.glideTicks = 0; this.emit("glide", "furled"); }
    } else {
      if (jump || holdingJump) {
        if (inWater || player.inLava) vy = TUNING.swimSpeed;
        else if (jump && player.grounded) { vy = TUNING.jumpSpeed; player.grounded = false; player.lastJumpTick = tick; this.addExhaustion(player.sprinting ? 0.2 : 0.05); this.emit("jumped", PLAYER_ID); }
      }
      if (player.inLava) { vy -= 12 * DT; if (vy < -1.5) vy = -1.5; vx *= 0.5; vz *= 0.5; }
      else vy -= (inWater ? TUNING.waterGravity : TUNING.gravity) * DT;
      const terminal = inWater ? TUNING.waterTerminalSpeed : TUNING.terminalSpeed;
      if (vy < -terminal) vy = -terminal;
      if (inWater && vy > TUNING.swimSpeed) vy = TUNING.swimSpeed;
      // A driftwing in hand, spread by holding jump once falling: a slow sink, and speed bought with height by tipping forward.
      const gliding = holdingJump && !player.grounded && !inWater && !player.inLava && !onLadder && this.heldStack()?.key === "driftwing" && (this.gliding || vy < -1);
      if (gliding) {
        const look = this.viewDirection();
        const dive = Math.max(0, -look.y);
        const flat = Math.hypot(look.x, look.z) || 1;
        const pace = GLIDE_SPEED + dive * GLIDE_DIVE;
        // The wing carries the wayfarer's whole weight: it eases last tick's speed toward its own, with no fall and no footing to answer to.
        vx = player.velocity.x + (look.x / flat * pace - player.velocity.x) * 0.08;
        vz = player.velocity.z + (look.z / flat * pace - player.velocity.z) * 0.08;
        vy = player.velocity.y + (-(GLIDE_SINK + dive * GLIDE_DIVE * 0.9) - player.velocity.y) * 0.15;
        this.glideTicks += 1;
        if (this.glideTicks === 90) this.pendingObtained.add("*glided");
      } else this.glideTicks = 0;
      if (gliding !== this.gliding) { this.gliding = gliding; this.emit("glide", gliding ? "spread" : "furled"); }
      if (onLadder) {
        // On a ladder: slide slowly, hold still while sneaking, climb while holding jump or pushing into the wall.
        if (vy < -TUNING.ladderSpeed) vy = -TUNING.ladderSpeed;
        if (sneaking && vy < 0) vy = 0;
        if (holdingJump || this.pushingWall) vy = TUNING.ladderSpeed;
      }
    }
    // Hauling out: a swimmer pressing on toward a bank, with the jump held (or the hop on), goes on rising past the water's
    // top until their feet clear the bank. Without it the last push of a swim falls a hand short of even a level shore.
    const haul = !player.flying && !player.inLava && !onLadder && !sneaking && !uiOpen && (jump || holdingJump || this.autoHop) && (inWater || this.hauling) && this.bankAhead(wishX, wishZ);
    if (haul) { if (vy < HAUL_SPEED) vy = HAUL_SPEED; if (!this.hauling) this.emit("hauled-out", PLAYER_ID); }
    this.hauling = haul;
    const height = sneaking ? TUNING.sneakHeight : TUNING.height;
    const resolved = moveWithCollision(this.world, player.position, TUNING.halfWidth, height, vx * DT, vy * DT, vz * DT, sneaking && player.grounded, player.flying ? 0 : TUNING.stepHeight);
    this.pushingWall = onLadder && (resolved.hitX || resolved.hitZ) && (Math.abs(wishX) > 0.1 || Math.abs(wishZ) > 0.1);
    this.bumped = resolved.hitX || resolved.hitZ;
    this.stepLift = resolved.stepped > 0 ? Math.min(0.7, this.stepLift + resolved.stepped) : this.stepLift < 0.004 ? 0 : this.stepLift * 0.82;
    const moved = Math.hypot(resolved.position.x - player.position.x, resolved.position.z - player.position.z);
    player.walkPhase += moved * 4;
    if (player.grounded && !inWater && !player.flying) {
      this.stepDistance += moved;
      if (this.stepDistance >= (sneaking ? 2.4 : 1.7)) {
        this.stepDistance = 0;
        const ground = this.groundBlock();
        if (ground !== null) {
          this.emit("step", ground.sound);
          // A runner's heels kick a little of the ground up.
          if (player.sprinting) this.renderer?.emitDebris(vec3(resolved.position.x, resolved.position.y + 0.08, resolved.position.z), ground.color, 3, tick);
        }
      }
    }
    if (inWater && !this.wasInWater && player.velocity.y < -2.5) {
      this.emit("splash", PLAYER_ID, -player.velocity.y);
      this.renderer?.emitDebris(vec3(resolved.position.x, resolved.position.y + 0.6, resolved.position.z), 0xbfe6f2, Math.min(36, Math.round(8 - player.velocity.y * 2)), tick);
    }
    this.wasInWater = inWater;
    if (player.sprinting && moved > 0) this.addExhaustion(0.1 * moved);
    player.position = resolved.position;
    if (resolved.hitX) vx = 0;
    if (resolved.hitZ) vz = 0;
    const land = (): void => {
      const fall = player.fallStart - player.position.y;
      if (!inWater && !player.flying && fall > 3) { const damage = Math.max(0, Math.round(fall - 3)); if (damage > 0) { this.hurt(damage, "fall", 10); this.renderer?.emitDebris(player.position, 0x8a5a33, 14, tick); this.emit("hard-landing", PLAYER_ID, fall); } }
      else if (fall > 1) {
        const ground = this.groundBlock();
        this.emit("landed", ground === null ? "stone" : ground.sound, fall);
        // Coming down off a ledge raises a puff of whatever was landed on.
        if (ground !== null && !inWater && !player.flying) this.renderer?.emitDebris(vec3(player.position.x, player.position.y + 0.08, player.position.z), ground.color, Math.min(12, Math.round(3 + fall * 2)), tick);
      }
    };
    if (resolved.hitY) {
      if (vy < 0) {
        if (!player.grounded) land();
        player.grounded = true;
        player.fallStart = player.position.y;
      }
      vy = 0;
    } else {
      // Standing still on a flat floor never hits Y (dy is tiny), so probe just under the feet before declaring free fall.
      const onFloor = vy <= 0 && !player.flying && overlapsSolid(this.world, player.position.x - TUNING.halfWidth, player.position.y - 0.06, player.position.z - TUNING.halfWidth, player.position.x + TUNING.halfWidth, player.position.y, player.position.z + TUNING.halfWidth);
      // A fall that ends the tick a hair above the floor has landed all the same: it is owed its thud, and its hurt.
      if (onFloor && !player.grounded && vy < 0) land();
      player.grounded = onFloor;
      if (onFloor) vy = 0;
      if (vy > 0 || inWater || player.flying || this.gliding) player.fallStart = player.position.y;
    }
    if (player.grounded || onLadder) player.fallStart = player.position.y;
    player.velocity = vec3(vx, vy, vz);
    // Under the Gloam's lowest rock there is only mist: whoever falls that far falls out of it.
    if (realmAt(player.position.z) === "gloam") { if (player.position.y < 2.5 && this.phase === "playing") this.fallOut(); }
    else if (player.position.y < -12) this.hurt(100, "void", 0);
    // Cactus contact.
    const hx = Math.floor(player.position.x);
    const hz = Math.floor(player.position.z);
    for (let y = Math.floor(player.position.y); y <= Math.floor(player.position.y + 1.5); y += 1) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (this.world.get(hx + dx, y, hz + dz) === CACTUS && boxIntersectsBlock(player.position, TUNING.halfWidth + 0.02, height, hx + dx, y, hz + dz)) { this.hurt(1, "cactus", 20); break; }
    }
    if (player.inLava) { this.hurt(4, "lava", 30); }
    // Standing on a cookfire singes.
    if (this.world.get(hx, Math.floor(player.position.y + 0.01), hz) === COOKFIRE && this.mode === "survival") this.hurt(1, "fire", 30);
  }

  private wasInWater = false;
  private pushingWall = false;

  /** Sound family of the block under any corner of the player's footprint (edges count as the block still under a foot). */
  /** What the wayfarer stands on: the block under the middle of their feet, or failing that under a corner. Null over nothing that sounds. */
  private groundBlock(): BlockDefinition | null {
    const p = this.player.position;
    const y = Math.floor(p.y - 0.05);
    for (const [dx, dz] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const definition = this.world.definition(Math.floor(p.x + dx * (TUNING.halfWidth - 0.02)), y, Math.floor(p.z + dz * (TUNING.halfWidth - 0.02)));
      if (definition.solid && definition.sound !== "none") return definition;
    }
    return null;
  }

  private addExhaustion(amount: number): void {
    if (this.mode === "creative") return;
    const player = this.player;
    player.exhaustion += amount;
    while (player.exhaustion >= 4) {
      player.exhaustion -= 4;
      if (player.saturation > 0) player.saturation = Math.max(0, player.saturation - 1);
      else if (player.hunger > 0) { player.hunger -= 1; this.emit("hunger", PLAYER_ID, player.hunger); }
    }
  }

  private stepSurvival(tick: number): void {
    const player = this.player;
    if (this.mode === "creative") { player.air = TUNING.maximumAir; return; }
    if (player.eyeInWater && this.towTicks > 0 && this.mounted !== null) {
      // A paddleback shares the air under its shell.
      player.air = Math.min(TUNING.maximumAir, player.air + 2);
    } else if (player.eyeInWater) {
      if (!this.effects.has("deepbreath")) player.air -= 1;
      if (player.air <= 0) { player.air = 0; if (tick % 60 === 0) this.hurt(2, "drowning", 0); }
    } else player.air = Math.min(TUNING.maximumAir, player.air + 4);
    if (player.hunger >= 18 && player.health < TUNING.maximumHealth && tick - player.lastDamageTick > 60 && tick - player.regenTick >= (player.hunger >= 20 && player.saturation > 0 ? 30 : TUNING.regenIntervalTicks)) {
      player.regenTick = tick;
      this.health.requestHealing(PLAYER_ID, 1, "regeneration");
      this.addExhaustion(6);
    }
    if (player.hunger <= 0 && tick - player.starveTick >= TUNING.starveIntervalTicks) { player.starveTick = tick; if (player.health > 1) this.hurt(1, "starvation", 0); }
    if (this.eating > 0) {
      this.eating -= 1;
      if (!this.held.use) this.eating = 0;
      else if (this.eating === 0) this.finishEating();
    }
  }

  /** A log that goes leaves the foliage around it to be looked over, a few leaves at a time. */
  private watchLeaves(x: number, y: number, z: number, tick: number): void {
    if (this.leafWatch.size > 6000) return;
    for (let dx = -LEAF_REACH; dx <= LEAF_REACH; dx += 1) for (let dy = -LEAF_REACH; dy <= LEAF_REACH; dy += 1) for (let dz = -LEAF_REACH; dz <= LEAF_REACH; dz += 1) {
      const lx = x + dx; const ly = y + dy; const lz = z + dz;
      if (!FOLIAGE.has(this.world.get(lx, ly, lz))) continue;
      const key = `${lx},${ly},${lz}`;
      if (!this.leafWatch.has(key)) this.leafWatch.set(key, { x: lx, y: ly, z: lz, due: tick + 30 + Math.floor(hash3(lx, ly, lz, tick) * 170) });
    }
  }

  /** Whether a trunk is within reach of a leaf, stepping through touching foliage. */
  private leafHeld(x: number, y: number, z: number): boolean {
    const seen = new Set<number>();
    let frontier: (readonly [number, number, number])[] = [[x, y, z]];
    for (let step = 1; step <= LEAF_REACH && frontier.length > 0; step += 1) {
      const next: (readonly [number, number, number])[] = [];
      for (const [cx, cy, cz] of frontier) for (const [dx, dy, dz] of SIX) {
        const nx = cx + dx; const ny = cy + dy; const nz = cz + dz;
        const id = this.world.get(nx, ny, nz);
        if (LOGS.has(id)) return true;
        if (!FOLIAGE.has(id)) continue;
        const mark = ((nx - x + 8) * 17 + (ny - y + 8)) * 17 + (nz - z + 8);
        if (seen.has(mark)) continue;
        seen.add(mark);
        next.push([nx, ny, nz]);
      }
      frontier = next;
    }
    return false;
  }

  /** Withers watched leaves that no trunk holds up any more; now and then one leaves a sapling or its tree's fruit. */
  private stepLeaves(tick: number): void {
    let budget = 6;
    for (const [key, leaf] of this.leafWatch) {
      if (leaf.due > tick) continue;
      if (!this.world.isLoaded(leaf.x, leaf.z)) { leaf.due = tick + 200; continue; }
      this.leafWatch.delete(key);
      const id = this.world.get(leaf.x, leaf.y, leaf.z);
      if (!FOLIAGE.has(id) || this.leafHeld(leaf.x, leaf.y, leaf.z)) continue;
      const definition = blockById(id);
      this.world.set(leaf.x, leaf.y, leaf.z, AIR);
      this.dirtySinceSave = true;
      if (this.mode === "survival") {
        const at = vec3(leaf.x + 0.5, leaf.y + 0.3, leaf.z + 0.5);
        if (definition.bonus !== null && hash3(leaf.x, leaf.y, leaf.z, tick + 13) < definition.bonus.chance) this.spawnItem(definition.bonus.key, 1, 0, at, 0, 0.3);
        if (hash3(leaf.x, leaf.y, leaf.z, tick + 17) < 0.05) this.spawnItem("sapling", 1, 0, at, 0, 0.3);
      }
      this.renderer?.emitDebris(vec3(leaf.x + 0.5, leaf.y + 0.5, leaf.z + 0.5), definition.color, 5, tick);
      this.emit("leaf-fell", definition.key, this.leafWatch.size);
      budget -= 1;
      if (budget <= 0) break;
    }
  }

  /** Spreads mulch on what is under the crosshair: crops and bushes come on, saplings may shoot up, bare grass sprouts. */
  private mulch(target: { x: number; y: number; z: number }, tick: number): boolean {
    const { x, y, z } = target;
    const id = this.world.get(x, y, z);
    let took = false;
    if (id >= SUNGRAIN && id < SUNGRAIN + 3) {
      const stage = Math.min(3, id - SUNGRAIN + 1 + (hash3(x, y, z, tick) < 0.5 ? 1 : 0));
      this.world.set(x, y, z, SUNGRAIN + stage); this.emit("crop-grew", "sungrain", stage); took = true;
    } else if (id === DEWBERRY_BUSH) { this.world.set(x, y, z, DEWBERRY_BUSH_RIPE); took = true; }
    else if (id === blockByKey("sapling")!.id) { if (hash3(x, y, z, tick + 2) < 0.5) this.growTree(x, y, z, tick); took = true; }
    else if (id === GRASS && this.world.get(x, y + 1, z) === AIR) {
      // Bare turf: grass and a few flowers come up around the spot.
      for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) {
        if (this.world.get(x + dx, y, z + dz) !== GRASS || this.world.get(x + dx, y + 1, z + dz) !== AIR) continue;
        const roll = hash3(x + dx, z + dz, y, tick + 5);
        if (roll > 0.55 && (dx !== 0 || dz !== 0)) continue;
        this.world.set(x + dx, y + 1, z + dz, roll < 0.06 ? blockByKey("dandelion")!.id : roll < 0.12 ? blockByKey("poppy")!.id : blockByKey("short_grass")!.id);
        took = true;
      }
    }
    if (!took) return false;
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1; this.dirtySinceSave = true;
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.8, z + 0.5), 0x6fae4a, 14, tick);
    this.emit("mulched", blockById(id).key);
    return true;
  }

  private openSign(x: number, y: number, z: number): void {
    this.openScreen("sign");
    this.writingAt = { x, y, z };
  }

  /** Sets down what the open signpost says and closes the sign screen. */
  writeSign(text: string, mark = false): boolean {
    const at = this.writingAt;
    if (this.isDisposed || this.phase !== "playing" || this.screen !== "sign" || at === null) return false;
    const lines = tidySignText(text);
    const key = `${at.x},${at.y},${at.z}`;
    if (this.world.definition(at.x, at.y, at.z).shape === "sign") {
      if (lines.length === 0) this.signs.delete(key); else { this.signs.set(key, mark ? { ...at, lines, mark: true } : { ...at, lines }); this.pendingObtained.add("*sign"); }
      this.dirtySinceSave = true;
      this.waymarkTick = -1;
      this.emit("sign-written", key, lines.length);
      if (mark && lines.length > 0) this.emit("sign-marked", key, lines.length);
    }
    this.closeScreen();
    return true;
  }

  private openHanging(x: number, y: number, z: number): void {
    this.openScreen("easel");
    this.paintingAt = { x, y, z };
  }

  /** Which of the sixteen paints are to hand: all of them in creative; otherwise the bare cloth, and each dye that is in the pack. */
  private paintsToHand(): boolean[] {
    return HANGING_PAINTS.map((paint) => this.mode === "creative" || paint.dye === null || this.inventory.count(paint.dye) > 0);
  }

  /**
   * Sets down the picture painted on the open hanging and closes the easel. A pixel may only be changed to a paint
   * that is to hand; a picture that asks for more is refused, and the easel stays open.
   */
  paintHanging(picture: string): boolean {
    const at = this.paintingAt;
    if (this.isDisposed || this.phase !== "playing" || this.screen !== "easel" || at === null) return false;
    const cells = tidyHanging(picture);
    if (cells === null) return false;
    const key = `${at.x},${at.y},${at.z}`;
    const before = this.hangings.get(key)?.cells ?? BLANK_HANGING;
    const paints = this.paintsToHand();
    let changed = 0;
    for (let index = 0; index < HANGING_CELLS; index += 1) {
      if (cells[index] === before[index]) continue;
      if (!paints[parseInt(cells[index]!, 16)]) return false;
      changed += 1;
    }
    if (changed > 0 && this.world.definition(at.x, at.y, at.z).shape === "hanging") {
      this.hangings.set(key, { ...at, cells });
      if (cells !== BLANK_HANGING) this.pendingObtained.add("*painted");
      this.dirtySinceSave = true;
      this.emit("hanging-painted", key, changed);
    }
    this.closeScreen();
    return true;
  }

  private hangingViews(): CraftlandsSnapshot["hangings"] {
    if (this.hangings.size === 0) return NO_HANGINGS;
    const { x, y, z } = this.player.position;
    const views: CraftlandsSnapshot["hangings"][number][] = [];
    for (const hanging of this.hangings.values()) {
      if (Math.abs(hanging.x + 0.5 - x) > HANGING_VIEW_RANGE || Math.abs(hanging.z + 0.5 - z) > HANGING_VIEW_RANGE || Math.abs(hanging.y - y) > HANGING_VIEW_RANGE) continue;
      const definition = this.world.definition(hanging.x, hanging.y, hanging.z);
      if (definition.shape !== "hanging") continue;
      views.push(Object.freeze({ x: hanging.x, y: hanging.y, z: hanging.z, side: hangingSide(this.world.connectionMask(hanging.x, hanging.y, hanging.z, definition)), cells: hanging.cells }));
    }
    return Object.freeze(views);
  }

  /** Writing goes with its board: a signpost that is gone takes its words with it. */
  /** The step each tuned chime is set to; one not listed is on its lowest note. */
  private readonly chimes = new Map<string, number>();

  /** Rings a chime: its note comes from its tuning, its voice from what it stands on. */
  private ringChime(x: number, y: number, z: number, tick: number): void {
    if (this.world.get(x, y, z) !== CHIME) return;
    const note = this.chimes.get(`${x},${y},${z}`) ?? 0;
    const under = this.world.definition(x, y - 1, z).sound;
    const voice = under === "wood" ? "wood" : under === "glass" || under === "snow" ? "glass" : under === "sand" || under === "gravel" || under === "cloth" ? "soft" : "bell";
    this.renderer?.emitDebris(vec3(x + 0.5, y + 1.15, z + 0.5), CHIME_NOTE_COLORS[note] ?? 0xffffff, 3, tick);
    this.pendingObtained.add("*chime");
    this.emit("chime", `${voice}:${x},${y},${z}`, note);
  }

  private chimeViews(): CraftlandsSnapshot["chimes"] {
    const { x, y, z } = this.player.position;
    const views: { x: number; y: number; z: number; note: number }[] = [];
    for (const [key, note] of this.chimes) {
      const [cx, cy, cz] = key.split(",").map(Number) as [number, number, number];
      if (Math.abs(cx + 0.5 - x) > 32 || Math.abs(cz + 0.5 - z) > 32 || Math.abs(cy - y) > 32) continue;
      views.push(Object.freeze({ x: cx, y: cy, z: cz, note }));
    }
    return Object.freeze(views);
  }

  private readonly cookfires = new Map<string, Cookfire>();
  private readonly shelves = new Map<string, Shelf>();

  /** Stands the thing in hand on a shelf, or with a bare hand takes down the last thing stood there. */
  private tendShelf(x: number, y: number, z: number): boolean {
    const key = `${x},${y},${z}`;
    const held = this.heldStack();
    const shelf = this.shelves.get(key);
    if (held === null) {
      if (shelf === undefined) return false;
      let last = -1;
      shelf.slots.forEach((slot, index) => { if (slot !== null) last = index; });
      if (last < 0) return false;
      const taken = shelf.slots[last]!;
      shelf.slots[last] = null;
      if (shelf.slots.every((slot) => slot === null)) this.shelves.delete(key);
      if (this.mode === "survival" && this.inventory.add(taken.key, 1, [this.selectedSlot], taken.damage) > 0) this.spawnItem(taken.key, 1, taken.damage, vec3(x + 0.5, y + 0.6, z + 0.5), this.player.yaw + Math.PI, 0.5);
      this.swing = 1; this.dirtySinceSave = true;
      this.emit("shelf-cleared", taken.key);
      return true;
    }
    const state = shelf ?? { x, y, z, slots: new Array<{ key: string; damage: number } | null>(SHELF_SLOTS).fill(null) };
    const free = state.slots.indexOf(null);
    // A full shelf still answers, so the thing in hand is not set down as a block by the same click.
    if (free < 0) return true;
    state.slots[free] = { key: held.key, damage: held.damage };
    this.shelves.set(key, state);
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1; this.dirtySinceSave = true;
    this.pendingObtained.add("*shelved");
    this.emit("shelf-set", held.key, free);
    return true;
  }

  /** A shelf that has come off its wall lets go of what stood on it. */
  /**
   * A snuffler at heel tries its nose every ten seconds. If anything worth digging lies within seven blocks of it
   * sideways and twelve down, it goes and stands over the best of it and scrabbles at the ground for five seconds.
   */
  private stepCompanions(tick: number): void {
    for (const mob of this.mobs) {
      if (!mob.friend || mob.deadTicks > 0) { this.scrabbling.delete(mob.id); continue; }
      const scent = mob.scent;
      if (scent !== null) {
        if (blockById(this.world.get(scent.x, scent.y, scent.z)).key !== scent.key) { mob.scent = null; this.scrabbling.delete(mob.id); continue; }
        if (!scent.arrived) continue;
        if (!this.scrabbling.has(mob.id)) {
          this.scrabbling.add(mob.id);
          this.chat(`Your snuffler scrabbles at the ground: ${blockById(this.world.get(scent.x, scent.y, scent.z)).name.toLowerCase()}, ${Math.max(1, Math.floor(mob.position.y) - scent.y)} down`);
          this.emit("snuffler-found", scent.key, mob.id);
        }
        if (tick % 9 === 0) this.renderer?.emitDebris(vec3(mob.position.x - Math.sin(mob.yaw) * 0.5, mob.position.y + 0.1, mob.position.z - Math.cos(mob.yaw) * 0.5), 0x8a5a33, 4, tick);
        if (tick % 24 === 0) this.emit("snuffle", mob.kind, mob.id);
        continue;
      }
      this.scrabbling.delete(mob.id);
      if (mob.staying || this.phase !== "playing" || tick % SCENT_TICKS !== (mob.id * 37) % SCENT_TICKS) continue;
      // Only at heel: while it is catching the wayfarer up it has no nose for anything else.
      if (Math.hypot(mob.position.x - this.player.position.x, mob.position.z - this.player.position.z) > 6) continue;
      const mx = Math.floor(mob.position.x); const my = Math.floor(mob.position.y); const mz = Math.floor(mob.position.z);
      let best: { x: number; y: number; z: number; id: number } | null = null;
      let bestScore = Infinity;
      for (let dy = 1; dy >= -SCENT_DEPTH; dy -= 1) for (let dz = -SCENT_REACH; dz <= SCENT_REACH; dz += 1) for (let dx = -SCENT_REACH; dx <= SCENT_REACH; dx += 1) {
        const id = this.world.get(mx + dx, my + dy, mz + dz);
        const rank = SCENTS.indexOf(id);
        if (rank < 0 || this.scented.has(`${mx + dx},${my + dy},${mz + dz}`)) continue;
        const score = rank * 100 + Math.hypot(dx, dy, dz);
        if (score < bestScore) { bestScore = score; best = { x: mx + dx, y: my + dy, z: mz + dz, id }; }
      }
      if (best === null) continue;
      this.scented.add(`${best.x},${best.y},${best.z}`);
      mob.scent = { x: best.x, y: best.y, z: best.z, key: blockById(best.id).key, patience: 420, ticks: 300, arrived: false };
      this.emit("snuffler-scent", mob.scent.key, mob.id);
    }
  }

  private stepShelves(): void {
    for (const [key, shelf] of this.shelves) {
      if (!this.world.isLoaded(shelf.x, shelf.z) || this.world.definition(shelf.x, shelf.y, shelf.z).shape === "shelf") continue;
      shelf.slots.forEach((slot, index) => { if (slot !== null) this.spawnItem(slot.key, 1, slot.damage, vec3(shelf.x + 0.5, shelf.y + 0.5, shelf.z + 0.5), index * Math.PI, 0.4); });
      this.shelves.delete(key);
      this.dirtySinceSave = true;
    }
  }

  private shelfViews(): CraftlandsSnapshot["shelves"] {
    const { x, y, z } = this.player.position;
    const views: CraftlandsSnapshot["shelves"][number][] = [];
    for (const shelf of this.shelves.values()) {
      if (Math.abs(shelf.x + 0.5 - x) > SHELF_VIEW_RANGE || Math.abs(shelf.z + 0.5 - z) > SHELF_VIEW_RANGE || Math.abs(shelf.y - y) > SHELF_VIEW_RANGE) continue;
      const definition = this.world.definition(shelf.x, shelf.y, shelf.z);
      if (definition.shape !== "shelf") continue;
      views.push(Object.freeze({ x: shelf.x, y: shelf.y, z: shelf.z, facing: definition.facing, items: Object.freeze(shelf.slots.map((slot) => slot?.key ?? "")) }));
    }
    return Object.freeze(views);
  }

  /** Lays the thing in hand on a cookfire if it will cook there; a bare hand takes back whatever is still raw. */
  private tendCookfire(x: number, y: number, z: number, tick: number): boolean {
    const key = `${x},${y},${z}`;
    const held = this.heldStack();
    const fire = this.cookfires.get(key);
    if (held === null) {
      if (fire === undefined || fire.slots.every((slot) => slot === null)) return false;
      fire.slots.forEach((slot, index) => { if (slot !== null) { this.spawnItem(slot.key, 1, 0, vec3(x + 0.5, y + 0.6, z + 0.5), index * (Math.PI / 2), 0.6); fire.slots[index] = null; } });
      this.swing = 1; this.dirtySinceSave = true;
      this.emit("cookfire-cleared", key);
      return true;
    }
    if (fireCooks(held.key) === null) return false;
    const state = fire ?? { x, y, z, slots: new Array<{ key: string; ticks: number } | null>(COOKFIRE_SLOTS).fill(null) };
    const free = state.slots.indexOf(null);
    // A full fire still answers, so the food in hand is not eaten raw by the same click.
    if (free < 0) return true;
    state.slots[free] = { key: held.key, ticks: 0 };
    this.cookfires.set(key, state);
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1; this.dirtySinceSave = true;
    this.emit("cookfire-laid", held.key, free);
    void tick;
    return true;
  }

  private stepCookfires(tick: number): void {
    for (const [key, fire] of this.cookfires) {
      if (!this.world.isLoaded(fire.x, fire.z)) continue;
      const at = vec3(fire.x + 0.5, fire.y + 0.6, fire.z + 0.5);
      if (this.world.get(fire.x, fire.y, fire.z) !== COOKFIRE) {
        // The fire is gone: whatever lay on it falls where it stood.
        fire.slots.forEach((slot, index) => { if (slot !== null) this.spawnItem(slot.key, 1, 0, at, index * (Math.PI / 2), 0.4); });
        this.cookfires.delete(key);
        continue;
      }
      let busy = false;
      fire.slots.forEach((slot, index) => {
        if (slot === null) return;
        const cooked = fireCooks(slot.key);
        if (cooked === null) { fire.slots[index] = null; return; }
        slot.ticks += 1;
        if (slot.ticks < cooked.ticks) { busy = true; return; }
        fire.slots[index] = null;
        this.spawnItem(cooked.key, 1, 0, at, index * (Math.PI / 2) + Math.PI / 4, 0.9);
        this.pendingObtained.add("*fireside");
        this.dirtySinceSave = true;
        this.emit("fire-cooked", cooked.key, index);
      });
      if (!busy && fire.slots.every((slot) => slot === null)) this.cookfires.delete(key);
      else if (tick % 30 === 0) this.renderer?.emitDebris(vec3(fire.x + 0.5, fire.y + 0.7, fire.z + 0.5), 0xffb347, 2, tick);
    }
  }

  private cookfireViews(): CraftlandsSnapshot["cookfires"] {
    const { x, y, z } = this.player.position;
    const views: { x: number; y: number; z: number; items: readonly string[] }[] = [];
    for (const fire of this.cookfires.values()) {
      if (Math.abs(fire.x + 0.5 - x) > COOKFIRE_VIEW_RANGE || Math.abs(fire.z + 0.5 - z) > COOKFIRE_VIEW_RANGE || Math.abs(fire.y - y) > COOKFIRE_VIEW_RANGE) continue;
      views.push(Object.freeze({ x: fire.x, y: fire.y, z: fire.z, items: Object.freeze(fire.slots.map((slot) => slot?.key ?? "")) }));
    }
    return Object.freeze(views);
  }

  /** Clips the fleece from a grown tuftram under the crosshair; false if there is none to clip. */
  private shear(tick: number): boolean {
    const reach = this.mode === "creative" ? TUNING.creativeReach : 3.5;
    const mob = this.mobUnderCrosshair(reach, (candidate) => candidate.kind === "tuftram" && candidate.age >= 0 && candidate.shornTicks === 0);
    if (mob === null) return false;
    mob.shornTicks = SHORN_TICKS;
    const count = 1 + Math.floor(hash3(mob.id, tick, 3, 17) * 3);
    this.spawnItem("white_wool", count, 0, vec3(mob.position.x, mob.position.y + 0.9, mob.position.z), hash3(mob.id, tick, 5, 19) * Math.PI * 2, 1);
    if (this.mode === "survival") this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
    this.swing = 1; this.dirtySinceSave = true;
    this.renderer?.emitDebris(vec3(mob.position.x, mob.position.y + 0.9, mob.position.z), 0xe9ecec, 14, tick);
    this.pendingObtained.add("*sheared");
    this.emit("sheared", mob.kind, mob.id);
    return true;
  }

  private pruneSigns(): void {
    for (const [key, sign] of this.signs) if (this.world.isLoaded(sign.x, sign.z) && this.world.definition(sign.x, sign.y, sign.z).shape !== "sign") this.signs.delete(key);
  }

  private signViews(): CraftlandsSnapshot["signs"] {
    const { x, y, z } = this.player.position;
    const views: { x: number; y: number; z: number; turned: boolean; lines: readonly string[] }[] = [];
    for (const sign of this.signs.values()) {
      if (Math.abs(sign.x + 0.5 - x) > SIGN_READ_RANGE || Math.abs(sign.z + 0.5 - z) > SIGN_READ_RANGE || Math.abs(sign.y - y) > SIGN_READ_RANGE) continue;
      const definition = this.world.definition(sign.x, sign.y, sign.z);
      if (definition.shape !== "sign") continue;
      views.push(Object.freeze({ x: sign.x, y: sign.y, z: sign.z, turned: definition.facing === 1, lines: Object.freeze([...sign.lines]) }));
    }
    return Object.freeze(views);
  }

  /** Runs down the tonics at work; mending closes a wound every so often while it lasts. */
  private stepEffects(tick: number): void {
    if (this.effects.size === 0) return;
    for (const [kind, left] of this.effects) {
      if (left <= 1) { this.effects.delete(kind); this.emit("effect-ended", kind); continue; }
      this.effects.set(kind, left - 1);
      if (kind === "mending" && left % MENDING_INTERVAL_TICKS === 0 && this.player.health < TUNING.maximumHealth) this.health.requestHealing(PLAYER_ID, 1, "mending");
    }
    void tick;
  }

  private finishEating(): void {
    const slot = this.heldStack();
    const item = itemByKey(slot?.key ?? "");
    const effect = tonicEffect(slot?.key);
    if (slot !== null && item !== undefined && effect !== null) {
      // A tonic is drunk whether or not the wayfarer is hungry; the bowl comes back empty.
      this.inventory.take(this.selectedSlot, 1);
      const leftover = this.inventory.add("bowl", 1, HOTBAR);
      if (leftover > 0) this.spawnItem("bowl", leftover, 0, this.eyePosition(), this.player.yaw, 1);
      this.effects.set(effect, EFFECTS[effect].ticks);
      this.pendingObtained.add("*tonic");
      this.dirtySinceSave = true;
      this.emit("drank", item.key, EFFECTS[effect].ticks);
      this.renderer?.emitDebris(vec3(this.player.position.x, this.player.position.y + 1.3, this.player.position.z), item.color, 10, this.tick);
      return;
    }
    if (slot === null || item === undefined || item.food === null) return;
    this.inventory.take(this.selectedSlot, 1);
    this.player.hunger = Math.min(TUNING.maximumHunger, this.player.hunger + item.food.hunger);
    this.player.saturation = Math.min(this.player.hunger, this.player.saturation + item.food.saturation);
    this.stats.eaten += 1;
    // A glowpear lends its light to the eyes for a little while.
    if (item.key === "glowpear") this.effects.set("brightsight", Math.max(this.effects.get("brightsight") ?? 0, 1200));
    this.emit("ate", item.key, item.food.hunger);
    this.renderer?.emitDebris(vec3(this.player.position.x, this.player.position.y + 1.3, this.player.position.z), item.color, 10, this.tick);
  }

  // --- Targeting, mining, using ---------------------------------------------------------

  private eyeHeight(): number { return this.player.sneaking ? TUNING.sneakEyeHeight : TUNING.eyeHeight; }
  /** Height the view still has to catch up after climbing a ledge, so steps and slabs glide instead of popping. */
  private stepLift = 0;
  private eyePosition(): Vec3 { const p = this.player; return vec3(p.position.x, p.position.y + this.eyeHeight() - this.stepLift, p.position.z); }
  private viewDirection(): Vec3 { const p = this.player; const c = Math.cos(p.pitch); return vec3(-Math.sin(p.yaw) * c, Math.sin(p.pitch), -Math.cos(p.yaw) * c); }

  private updateTarget(): void {
    const reach = this.mode === "creative" ? TUNING.creativeReach : TUNING.reach;
    const hit = this.world.raycast(this.eyePosition(), this.viewDirection(), reach);
    if (hit === null) { if (this.target !== null) { this.miningProgress = 0; this.miningKey = null; } this.target = null; return; }
    const definition = blockById(hit.id);
    const previous = this.target;
    this.target = Object.freeze({ x: hit.x, y: hit.y, z: hit.z, normal: hit.normal, blockKey: definition.key, blockName: definition.name, distance: hit.distance });
    if (previous === null || previous.x !== hit.x || previous.y !== hit.y || previous.z !== hit.z) { this.miningProgress = 0; this.miningKey = null; }
  }

  /** Nearest mob whose bounding box intersects the view ray within reach. */
  private mobUnderCrosshair(reach: number, accept?: (mob: Mob) => boolean): Mob | null {
    const eye = this.eyePosition();
    const dir = this.viewDirection();
    let best: Mob | null = null;
    let bestDistance = reach;
    for (const mob of this.mobs) {
      if (mob.deadTicks > 0 || mob.id === this.mounted || (accept !== undefined && !accept(mob))) continue;
      const definition = MOB_DEFINITIONS[mob.kind];
      const minX = mob.position.x - definition.halfWidth; const maxX = mob.position.x + definition.halfWidth;
      const minY = mob.position.y; const maxY = mob.position.y + definition.height;
      const minZ = mob.position.z - definition.halfWidth; const maxZ = mob.position.z + definition.halfWidth;
      let tMin = 0; let tMax = bestDistance;
      let ok = true;
      for (const [o, d, lo, hi] of [[eye.x, dir.x, minX, maxX], [eye.y, dir.y, minY, maxY], [eye.z, dir.z, minZ, maxZ]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
        let t1 = (lo - o) / d; let t2 = (hi - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
        if (tMin > tMax) { ok = false; break; }
      }
      if (!ok) continue;
      if (this.target !== null && this.target.distance < tMin) continue;
      bestDistance = tMin;
      best = mob;
    }
    return best;
  }

  private stepMining(tick: number): void {
    if (this.pressed.has("attack-start") || (this.held.attack && this.attackCooldown === 0 && this.pressed.size >= 0)) {
      // Attack a mob under the crosshair on press (and while holding, on cooldown).
      const mob = this.attackCooldown === 0 ? this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : 3) : null;
      if (mob !== null && this.held.attack) {
        const tool = itemByKey(this.heldStack()?.key ?? "")?.tool;
        const damage = tool === null || tool === undefined ? 1 : tool.attackDamage + gradeOf(this.heldStack()?.damage ?? 0);
        const killed = damageMob(mob, damage, this.player.position.x, this.player.position.z, this.player.sprinting ? 0.8 : 0.4);
        this.attackCooldown = TUNING.attackCooldownTicks;
        this.swing = 1;
        this.addExhaustion(0.1);
        if (tool !== null && tool !== undefined && this.mode === "survival") this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
        this.renderer?.emitDebris(vec3(mob.position.x, mob.position.y + MOB_DEFINITIONS[mob.kind].height * 0.6, mob.position.z), 0xc0392b, 6, tick);
        this.emit("attack", mob.kind, damage);
        this.emit("mob-hurt", mob.kind, mob.id);
        if (killed) { /* death handled in stepMobs via deadTicks */ }
        this.miningProgress = 0;
        return;
      }
      // A knock on a chime rings it as it is tuned.
      if (this.pressed.has("attack-start") && this.target !== null && this.target.blockKey === "chime") this.ringChime(this.target.x, this.target.y, this.target.z, tick);
      // So does a blow to an empty trundle.
      const cart = this.pressed.has("attack-start") ? this.trundleUnderCrosshair(4) : null;
      if (cart !== null) { this.breakTrundle(cart.trundle, tick); this.swing = 1; return; }
      // A blow to an empty skiff knocks it back into something that can be carried.
      const found = this.pressed.has("attack-start") ? this.skiffUnderCrosshair(4) : null;
      if (found !== null) {
        this.skiffs = this.skiffs.filter((skiff) => skiff !== found.skiff);
        if (this.mode === "survival") this.spawnItem("skiff", 1, 0, vec3(found.skiff.position.x, found.skiff.position.y + 0.4, found.skiff.position.z), 0, 0.5);
        this.renderer?.emitDebris(vec3(found.skiff.position.x, found.skiff.position.y + 0.3, found.skiff.position.z), 0xc79a5a, 14, tick);
        this.swing = 1;
        this.dirtySinceSave = true;
        this.emit("skiff-broken", PLAYER_ID);
        return;
      }
    }
    const target = this.target;
    if (!this.held.attack || target === null) { if (this.miningProgress > 0) { this.miningProgress = 0; this.miningKey = null; } return; }
    const definition = blockByKey(target.blockKey);
    if (definition === undefined || definition.liquid) { this.miningProgress = 0; return; }
    if (!Number.isFinite(definition.hardness) && this.mode !== "creative") { this.miningProgress = 0; this.miningKey = definition.key; return; }
    if (this.miningKey !== definition.key) { this.miningKey = definition.key; this.miningProgress = 0; }
    const tool = this.heldTool();
    // Each honing grade takes a fifth off the time a tool needs.
    const seconds = this.mode === "creative" ? 0 : miningSeconds(definition, tool.type, tool.tier) / (1 + (tool.type === "none" ? 0 : gradeOf(this.heldStack()?.damage ?? 0)) * 0.2);
    this.miningProgress = seconds <= 0 ? 1 : Math.min(1, this.miningProgress + DT / seconds);
    if (tick % 15 === 7 && this.mode !== "creative" && this.miningProgress < 1) this.emit("mining-hit", definition.sound);
    if (tick % 8 === 0 && this.mode !== "creative") this.renderer?.emitDebris(vec3(target.x + 0.5 + target.normal.x * 0.5, target.y + 0.5 + target.normal.y * 0.5, target.z + 0.5 + target.normal.z * 0.5), definition.color, 2, tick);
    if (this.miningProgress < 1) return;
    this.breakBlock(target.x, target.y, target.z, definition, tool, tick);
    this.miningProgress = 0;
    this.miningKey = null;
    if (this.mode === "creative") this.held = Object.freeze({ ...this.held, attack: this.held.attack });
    this.updateTarget();
    if (this.mode === "creative") this.attackCooldown = 8;
  }

  /** Throws out whatever a chest or furnace holds, before the block itself goes. */
  private spill(x: number, y: number, z: number, id: number, tick: number): void {
    const entity = id === CHEST ? this.chestAt(x, y, z) : this.world.blockEntities.get(`${x},${y},${z}`);
    if (entity === undefined) return;
    const contents = isChestState(entity) ? entity.slots : [entity.input, entity.fuel, entity.output];
    contents.forEach((slot, index) => { if (slot !== null) this.spawnItem(slot.key, slot.count, slot.damage, vec3(x + 0.5, y + 0.5, z + 0.5), hash3(index, tick, 3, 4) * Math.PI * 2, 0.6); });
  }

  private breakBlock(x: number, y: number, z: number, definition: BlockDefinition, tool: { type: ToolType; tier: number }, tick: number): void {
    this.spill(x, y, z, definition.id, tick);
    // A plant that grew in water leaves its water behind.
    this.world.set(x, y, z, definition.fluid === "water" && !definition.liquid ? WATER : AIR);
    if (LOGS.has(definition.id)) this.watchLeaves(x, y, z, tick);
    if (definition.shape === "door") { const other = definition.upper ? y - 1 : y + 1; if (this.world.definition(x, other, z).shape === "door") this.world.set(x, other, z, AIR); }
    this.stats.mined += 1;
    this.stats.minedByKey[definition.key] = (this.stats.minedByKey[definition.key] ?? 0) + 1;
    this.dirtySinceSave = true;
    if (this.mode === "survival") {
      this.addExhaustion(0.005);
      // Shears lift leaves and small plants whole.
      if (tool.type === "shears" && SHEARABLE.has(definition.id) && itemByKey(definition.key) !== undefined) this.spawnItem(definition.key, 1, 0, vec3(x + 0.5, y + 0.3, z + 0.5), hash3(x, y, z, 7) * Math.PI * 2, 0.8);
      else if (canHarvest(definition, tool.type, tool.tier) && definition.drop !== null) {
        const count = definition.drop.min + Math.floor(hash3(x, y, z, this.tick) * (definition.drop.max - definition.drop.min + 1));
        if (count > 0) this.spawnItem(definition.drop.key, count, 0, vec3(x + 0.5, y + 0.3, z + 0.5), hash3(x, y, z, 7) * Math.PI * 2, 0.8);
        const xp = definition.xp[0] + Math.floor(hash3(x, y, z, 11) * (definition.xp[1] - definition.xp[0] + 1));
        if (xp > 0) this.spawnOrbs(xp, vec3(x + 0.5, y + 0.5, z + 0.5), tick);
      }
      if (definition.bonus !== null && hash3(x, y, z, 13) < definition.bonus.chance) this.spawnItem(definition.bonus.key, 1, 0, vec3(x + 0.5, y + 0.3, z + 0.5), 0, 0.5);
      if (definition.shape === "crop" && definition.stage === 3) this.reap(x, y, z);
      if (definition.id === DEWBERRY_BUSH_RIPE) this.spawnItem("dewberries", 1 + Math.floor(hash3(x, y, z, this.tick + 5) * 3), 0, vec3(x + 0.5, y + 0.5, z + 0.5), hash3(x, y, z, 9) * Math.PI * 2, 0.6);
      // Breaking a full skep open saves one comb of it, and its keepers take that badly unless they are lulled.
      if (definition.id === SKEP_FULL) { this.spawnItem("comb", 1, 0, vec3(x + 0.5, y + 0.4, z + 0.5), hash3(x, y, z, 9) * Math.PI * 2, 0.6); if (!this.hummersLulled(x, y, z)) this.sting(x, y, z); }
      if (tool.type !== "none" && (definition.tool === tool.type || definition.hardness > 0)) this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
    }
    // Torches and plants above lose their support.
    const above = blockById(this.world.get(x, y + 1, z));
    if (above.shape === "cross" || above.shape === "torch" || above.shape === "crop") { this.world.set(x, y + 1, z, AIR); if (above.drop !== null && this.mode === "survival") this.spawnItem(above.drop.key, 1, 0, vec3(x + 0.5, y + 1.2, z + 0.5), 0, 0.3); }
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.5, z + 0.5), definition.color, 24, tick);
    // Dug up on a snuffler's say-so.
    if (this.scented.delete(`${x},${y},${z}`) && SCENTS.includes(definition.id)) this.pendingObtained.add("*nosed");
    this.emit("block-mined", definition.key, this.stats.mined);
  }

  /** Feeds the creature under the crosshair its favourite treat. Returns true when it took an interest. */
  private offerTreat(key: string, tick: number): boolean {
    // In a huddle the treat goes to the nearest creature that will still take it.
    const reach = this.mode === "creative" ? TUNING.creativeReach : 3.5;
    const likes = (candidate: Mob): boolean => MOB_DEFINITIONS[candidate.kind].favourite === key;
    const mob = this.mobUnderCrosshair(reach, (candidate) => likes(candidate) && (candidate.age < 0 || (candidate.fondTicks === 0 && candidate.restTicks === 0))) ?? this.mobUnderCrosshair(reach, likes);
    if (mob === null) return false;
    const result = feedMob(mob, key);
    if (result === "refused") { this.emit("mob-refused", mob.kind, mob.id); return true; }
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1;
    this.renderer?.emitDebris(vec3(mob.position.x, mob.position.y + MOB_DEFINITIONS[mob.kind].height + 0.25, mob.position.z), 0xff6f91, 9, tick);
    this.emit("mob-fed", mob.kind, mob.id);
    // One snuffler in three, fed by hand, takes to the hand that fed it.
    if (mob.kind === "snuffler" && result === "fond" && !mob.friend && this.mobRng(tick, mob.id * 31 + 7) < FRIEND_CHANCE) {
      mob.friend = true; mob.kept = true;
      this.renderer?.emitDebris(vec3(mob.position.x, mob.position.y + 1.1, mob.position.z), 0xffc24a, 16, tick);
      this.pendingObtained.add("*befriended");
      this.chat("The snuffler has taken to you");
      this.tell("A snuffler took to you");
      this.emit("mob-befriended", mob.kind, mob.id);
    }
    // A driftling pays for a starbloom with a skein of its silk.
    if (mob.kind === "driftling") this.spawnItem("drift_silk", 1, 0, vec3(mob.position.x, mob.position.y + 0.2, mob.position.z), hash3(mob.id, tick, 3, 11) * Math.PI * 2, 0.8);
    return true;
  }

  private stepUse(tick: number): void {
    const pressedUse = this.pressed.has("use-start");
    const slot = this.heldStack();
    const item = itemByKey(slot?.key ?? "");
    // A skiff under the crosshair is boarded; one in hand is set down on the water.
    if (pressedUse && this.riding === null) {
      const found = this.skiffUnderCrosshair(4);
      if (found !== null) { this.riding = found.skiff.id; this.boardedTick = tick; this.drawTicks = 0; this.swing = 1; this.pendingObtained.add("*rowed"); this.emit("skiff-boarded", PLAYER_ID); return; }
    }
    if (pressedUse && item?.key === "skiff" && this.launchSkiff()) return;
    if (pressedUse && item?.key === "floatleaf" && this.layFloatleaf(tick)) return;
    if (pressedUse && item?.key === "jar" && this.catchFireflies(tick)) return;
    // A trundle under the crosshair is climbed into; one in hand is set on the track.
    if (pressedUse && this.aboard === null && this.riding === null && this.mounted === null) {
      const found = this.trundleUnderCrosshair(4);
      if (found !== null) { this.aboard = found.trundle.id; this.boardedTick = tick; this.drawTicks = 0; this.swing = 1; this.emit("trundle-boarded", PLAYER_ID); return; }
    }
    if (pressedUse && item?.key === "trundle" && this.setTrundle()) return;
    if (pressedUse && this.handlePaddleback(tick)) return;
    if (pressedUse && this.handleLoper(tick)) return;
    // A bare hand on a snuffler that has taken to the wayfarer tells it to wait, or calls it along again.
    if (pressedUse && slot === null) {
      const friend = this.mobUnderCrosshair(3.5, (candidate) => candidate.friend && candidate.deadTicks === 0);
      if (friend !== null) { friend.staying = !friend.staying; friend.scent = null; this.swing = 1; this.dirtySinceSave = true; this.emit(friend.staying ? "mob-stay" : "mob-follow", friend.kind, friend.id); return; }
    }
    // A peddler under the crosshair lays out their wares.
    if (pressedUse) {
      const peddler = this.mobUnderCrosshair(3.5, (mob) => mob.kind === "peddler");
      if (peddler !== null) { this.openScreen("barter"); this.barterMob = peddler.id; this.pendingObtained.add("*barter"); this.emit("barter-opened", String(peddler.id)); return; }
    }
    if (pressedUse && item?.tool?.type === "shears" && this.shear(tick)) return;
    // A gentle creature under the crosshair is offered whatever is in hand before anything else.
    if (pressedUse && slot !== null && this.offerTreat(slot.key, tick)) return;
    if (this.held.use && item !== undefined && tonicEffect(item.key) !== null && this.eating === 0 && pressedUse && !this.targetAnswersUse()) { this.eating = TUNING.drinkTicks; this.emit("drinking", item.key); return; }
    if (this.held.use && item?.food !== null && item !== undefined && this.eating === 0 && this.player.hunger < TUNING.maximumHunger && pressedUse) { this.eating = TUNING.eatTicks; this.emit("eating", item.key); return; }
    // The thornbow draws while use is held and looses on release.
    if (item?.key === "thornbow") {
      if (this.drawTicks > 0) {
        if (this.held.use) { this.drawTicks += 1; return; }
        this.loose();
        return;
      }
      if (pressedUse && !this.targetAnswersUse()) {
        if (this.mode === "survival" && this.inventory.count("quill") === 0) this.emit("bow-empty");
        else { this.drawTicks = 1; this.emit("bow-draw"); }
        return;
      }
    } else this.drawTicks = 0;
    if (!pressedUse) return;
    // The angling rod casts its float, and a second pull reels it in — with a catch, if one is on.
    if (item?.key === "angling_rod" && !this.targetAnswersUse()) { if (this.bobber === null) this.cast(); else this.reel(tick); return; }
    if (armorOf(item?.key) !== null && !this.targetAnswersUse() && this.don()) return;
    if (item?.key === "bucket" && this.scoop()) return;
    if (item?.key === "hearthstone" && !this.targetAnswersUse()) { this.hearthReturn(tick); return; }
    if (item?.key === "bottled_note" && !this.targetAnswersUse()) { this.readNote(); return; }
    if (item !== undefined && SKYFLARE_COLOURS.has(item.key) && !this.targetAnswersUse()) { this.sendSkyflare(item.key, tick); return; }
    const target = this.target;
    if (target !== null) {
      const blockId = blockByKey(target.blockKey)?.id;
      if (!this.player.sneaking) {
        if (blockId === CRAFTING_TABLE) { this.openScreen("crafting"); this.emit("use", "crafting_table"); return; }
        if (blockId === WHETSTONE) { this.hone(target, tick); return; }
        if (blockId === WAKE_IDOL && item?.key === "amber_shard") { this.rouse(target.x, target.y, target.z, tick); return; }
        if (blockId === DAYSTAR && item?.key === "amber_shard") { this.kindle(target.x, target.y, target.z, tick); return; }
        if (blockId === WELLSTONE && item?.key === "amber_shard" && this.stillWater(target.x, target.y, target.z, tick)) return;
        // A spark from flint, or a torch's flame, lights a sporekeg's fuse.
        if (blockId === SPOREKEG && (item?.key === "flint" || item?.key === "torch")) { this.swing = 1; this.prime(target.x, target.y, target.z, KEG_FUSE_TICKS); return; }
        if (blockId === BED) { this.trySleep(target); return; }
        const targeted = blockByKey(target.blockKey);
        if (targeted !== undefined && swings(targeted)) { this.toggleDoor(target.x, target.y, target.z, targeted); return; }
        if (targeted?.amber === "lever") { this.throwLever(target.x, target.y, target.z, targeted); return; }
        if (targeted?.shape === "sign") { this.openSign(target.x, target.y, target.z); return; }
        if (targeted?.shape === "hanging") { this.openHanging(target.x, target.y, target.z); return; }
        if (blockId === SKEP_FULL && item?.tool?.type === "shears") { this.cutComb(target.x, target.y, target.z, tick); return; }
        if (blockId === DEWBERRY_BUSH_RIPE) {
          this.world.set(target.x, target.y, target.z, DEWBERRY_BUSH);
          this.spawnItem("dewberries", 1 + Math.floor(hash3(target.x, target.y, target.z, tick) * 3), 0, vec3(target.x + 0.5, target.y + 0.6, target.z + 0.5), this.player.yaw + Math.PI, 0.5);
          this.swing = 1; this.dirtySinceSave = true; this.emit("harvested", "dewberries"); return;
        }
        if (targeted?.shape === "crop" && targeted.stage === 3) {
          this.world.set(target.x, target.y, target.z, SUNGRAIN);
          this.reap(target.x, target.y, target.z);
          this.swing = 1; this.dirtySinceSave = true; return;
        }
        if (blockId === COOKFIRE && this.tendCookfire(target.x, target.y, target.z, tick)) return;
        if (targeted?.shape === "shelf" && !this.held.sneak && this.tendShelf(target.x, target.y, target.z)) return;
        if (targeted?.amber === "relay") {
          // Each use steps the wait to the next longer one, and round to the shortest again.
          const key = `${target.x},${target.y},${target.z}`;
          const step = ((this.relayWaits.get(key) ?? 0) + 1) % RELAY_WAITS.length;
          if (step === 0) this.relayWaits.delete(key); else this.relayWaits.set(key, step);
          this.swing = 1; this.dirtySinceSave = true;
          this.emit("relay-set", key, step);
          return;
        }
        if (blockId === CHIME) {
          // Each use steps the chime up a note, round to the lowest again, and lets it be heard.
          const key = `${target.x},${target.y},${target.z}`;
          const note = ((this.chimes.get(key) ?? 0) + 1) % CHIME_NOTES.length;
          if (note === 0) this.chimes.delete(key); else this.chimes.set(key, note);
          this.swing = 1; this.dirtySinceSave = true;
          this.ringChime(target.x, target.y, target.z, tick);
          return;
        }
        if (item?.key === "mulch" && this.mulch(target, tick)) return;
        if (item?.tool?.type === "hoe" && (blockId === GRASS || blockId === DIRT) && target.normal.y === 1) {
          const over = this.world.definition(target.x, target.y + 1, target.z);
          if (over.id === AIR || over.replaceable && !over.liquid) {
            if (over.id !== AIR) this.world.set(target.x, target.y + 1, target.z, AIR);
            this.world.set(target.x, target.y, target.z, TILLED_SOIL);
            if (this.mode === "survival") this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
            this.swing = 1; this.dirtySinceSave = true;
            this.renderer?.emitDebris(vec3(target.x + 0.5, target.y + 1, target.z + 0.5), 0x9a5a3c, 8, tick);
            this.pendingObtained.add("*tilled");
            this.emit("tilled", "tilled_soil");
            this.updateTarget();
            return;
          }
        }
        if (blockId === CHEST) { this.chestAt(target.x, target.y, target.z); this.openScreen("chest", vec3(target.x, target.y, target.z)); this.emit("use", "chest"); return; }
        if (blockId !== undefined && chuteWay(blockId) !== null) { this.chuteAt(target.x, target.y, target.z); this.openScreen("chest", vec3(target.x, target.y, target.z)); this.emit("use", "chute"); return; }
        if (blockId === FURNACE || blockId === FURNACE_LIT) { const key = `${target.x},${target.y},${target.z}`; if (!this.world.blockEntities.has(key)) this.world.blockEntities.set(key, { input: null, fuel: null, output: null, burn: 0, burnTotal: 0, progress: 0 }); this.openScreen("furnace", vec3(target.x, target.y, target.z)); this.emit("use", "furnace"); return; }
      }
      if (item?.key === "water_bucket" || item?.key === "lava_bucket") { this.pour(target, item.key === "water_bucket" ? "water" : "lava"); return; }
      if (item?.block !== null && item !== undefined) this.placeBlock(target, item.block, tick);
    }
  }

  /** Swaps one of the held stack for another item: an emptied or a filled bucket. */
  private swapHeld(key: string): void {
    if (this.mode !== "survival") return;
    this.inventory.take(this.selectedSlot, 1);
    if (this.inventory.get(this.selectedSlot) === null) { this.inventory.set(this.selectedSlot, stack(key, 1)); return; }
    const leftover = this.inventory.add(key, 1, HOTBAR);
    if (leftover > 0) this.spawnItem(key, leftover, 0, this.eyePosition(), this.player.yaw, 3);
  }

  /** An empty bucket lifts the liquid source under the crosshair. Returns false when no liquid is aimed at. */
  private scoop(): boolean {
    const reach = this.mode === "creative" ? TUNING.creativeReach : TUNING.reach;
    const eye = this.eyePosition();
    const direction = this.viewDirection();
    // Flows are too thin to fill a bucket, so the ray passes through them to the first source behind.
    let travelled = 0;
    let hit = this.world.raycast(eye, direction, reach, true);
    for (let pass = 0; pass < 12 && hit !== null && blockById(hit.id).fluid !== null && blockById(hit.id).level > 0; pass += 1) {
      travelled += hit.distance + 0.02;
      if (travelled >= reach) { hit = null; break; }
      hit = this.world.raycast(vec3(eye.x + direction.x * travelled, eye.y + direction.y * travelled, eye.z + direction.z * travelled), direction, reach - travelled, true);
    }
    if (hit === null) return false;
    const definition = blockById(hit.id);
    if (definition.fluid === null || !definition.liquid) return false;
    this.swing = 1;
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.swapHeld(definition.fluid === "water" ? "water_bucket" : "lava_bucket");
    this.pendingObtained.add(definition.fluid === "water" ? "water_bucket" : "lava_bucket");
    this.dirtySinceSave = true;
    this.emit("bucket-filled", definition.fluid);
    this.updateTarget();
    return true;
  }

  /** A full bucket sets a source against the targeted face, washing away loose cover and small plants. */
  private pour(target: TargetSnapshot, fluid: Fluid): void {
    const into = this.world.definition(target.x, target.y, target.z);
    const direct = into.replaceable || into.liquid;
    const x = direct ? target.x : target.x + target.normal.x;
    const y = direct ? target.y : target.y + target.normal.y;
    const z = direct ? target.z : target.z + target.normal.z;
    const cell = this.world.definition(x, y, z);
    // Its own kind tops up to a source, a thin flow of the other kind is displaced, anything solid refuses.
    if (!((cell.liquid && (cell.fluid === fluid || cell.level > 0)) || this.fluidCanEnter(x, y, z))) { this.emit("place-rejected", `${fluid}_bucket`); return; }
    if (cell.fluid !== null) this.world.set(x, y, z, fluidId(fluid, 0)); else this.fluidEnter(x, y, z, fluidId(fluid, 0));
    this.dirtySinceSave = true;
    this.swapHeld("bucket");
    this.swing = 1;
    this.emit("bucket-emptied", fluid);
    this.updateTarget();
  }

  /** Length in ticks of the weather spell with this index: long clear stretches, shorter showers. */
  private weatherSpell(kind: WeatherKind, index: number): number {
    const roll = hash3(index, 17, kind === "rain" ? 1 : 0, this.world.seed + 301);
    return Math.round((kind === "rain" ? 0.18 + roll * 0.3 : (index === 0 ? 1.1 : 0.6) + roll * 1.2) * DAY_TICKS);
  }

  private setWeather(kind: WeatherKind, announce: boolean, storm: boolean | null = null): void {
    if (kind !== this.weatherKind) { this.weatherKind = kind; this.weatherIndex += 1; this.emit("weather", kind); }
    this.stormForced = kind === "rain" ? storm : null;
    this.weatherTimer = this.weatherSpell(kind, this.weatherIndex);
    this.dirtySinceSave = true;
    if (announce) this.chat(kind !== "rain" ? "The sky clears" : this.storming() ? "A storm comes up" : "The sky clouds over");
  }

  /** How thick the morning mist stands about the wayfarer, 0 to 1. Rain washes it out; the dunes and the Gloam have none. */
  private mist(): number {
    const eye = this.eyePosition();
    const biome = this.world.biomeAt(Math.floor(eye.x), Math.floor(eye.z));
    if (biome === BIOME.gloam || biome === BIOME.desert) return 0;
    const low = (1 - eased((eye.y - MIST_TOP) / 24)) * (1 - this.rain);
    if (this.mistForced) return low;
    // Mornings are counted from the world's first midnight, so the roll holds from the mist's gathering to its lifting.
    const dawn = Math.round((this.playTicks - this.timeTicks) / DAY_TICKS);
    if (dawn < 1 || hash3(dawn, 41, 0, this.world.seed + 517) >= (biome === BIOME.fen ? MIST_SHARE_FEN : MIST_SHARE)) return 0;
    const hour = this.timeTicks / DAY_TICKS;
    return eased((hour - MIST_GATHERS) / 0.035) * (1 - eased((hour - MIST_LIFTS) / 0.05)) * low;
  }

  /** Whether the shower now falling is a storm: rolled from the seed for each shower, unless set by hand. */
  private storming(): boolean {
    return this.weatherKind === "rain" && (this.stormForced ?? hash3(this.weatherIndex, 23, 0, this.world.seed + 303) < STORM_SHARE);
  }

  /**
   * Brings a bolt down on a column, or rather on the tallest thing within two blocks of it. It harms whatever
   * stands within three blocks, fuses sand to glass, lights a sporekeg and wakes a wake idol without being asked.
   */
  private strike(x: number, z: number, tick: number): boolean {
    if (!this.world.isLoaded(x, z)) return false;
    const biome = this.world.biomeAt(x, z);
    if (biome === BIOME.desert || biome === BIOME.snowy || biome === BIOME.gloam) return false;
    let bx = x; let bz = z; let top = this.world.heightAt(x, z);
    for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) {
      if (!this.world.isLoaded(x + dx, z + dz)) continue;
      const height = this.world.heightAt(x + dx, z + dz);
      if (height > top) { top = height; bx = x + dx; bz = z + dz; }
    }
    const at = vec3(bx + 0.5, top + 1, bz + 0.5);
    const id = this.world.get(bx, top, bz);
    if (id === SAND) { this.world.set(bx, top, bz, GLASS); this.dirtySinceSave = true; }
    else if (id === SPOREKEG) this.prime(bx, top, bz, 20);
    else if (id === WAKE_IDOL) this.rouse(bx, top, bz, tick, false);
    const player = this.player.position;
    const gap = Math.hypot(player.x - at.x, player.y - at.y, player.z - at.z);
    if (this.phase === "playing" && this.mode === "survival" && gap < STRIKE_REACH) this.hurt(STRIKE_HARM, "lightning");
    for (const mob of this.mobs) if (mob.deadTicks === 0 && Math.hypot(mob.position.x - at.x, mob.position.y - at.y, mob.position.z - at.z) < STRIKE_REACH) damageMob(mob, STRIKE_HARM, at.x, at.z, 0.6);
    this.renderer?.emitDebris(at, 0xdfe8ff, 30, tick);
    this.emit("lightning", `${bx},${top + 1},${bz}`, Math.round(gap));
    return true;
  }

  private stepWeather(tick: number): void {
    if (this.weatherTimer <= 0) this.weatherTimer = this.weatherSpell(this.weatherKind, this.weatherIndex);
    this.weatherTimer -= 1;
    if (this.weatherTimer <= 0) this.setWeather(this.weatherKind === "rain" ? "clear" : "rain", false);
    // Showers roll in and out over about ten seconds.
    const target = this.weatherKind === "rain" ? 1 : 0;
    this.rain = Math.max(0, Math.min(1, this.rain + Math.sign(target - this.rain) * (1 / 600)));
    if (tick % 20 === 0) {
      const mist = this.mist();
      if (!this.mistUp && mist > 0.5) { this.mistUp = true; this.emit("mist", "gathered"); }
      else if (this.mistUp && mist < 0.2) { this.mistUp = false; this.emit("mist", "lifted"); }
    }
    // A storm at its height throws a bolt now and then, somewhere between close and far.
    if (this.rain > 0.8 && this.phase === "playing" && this.storming() && this.mobRng(tick, 9100) < 1 / STRIKE_MEAN_TICKS) {
      const angle = this.mobRng(tick, 9101) * Math.PI * 2;
      const radius = STRIKE_NEAR + this.mobRng(tick, 9102) * (STRIKE_FAR - STRIKE_NEAR);
      this.strike(Math.floor(this.player.position.x + Math.cos(angle) * radius), Math.floor(this.player.position.z + Math.sin(angle) * radius), tick);
    }
  }

  /** True where falling rain reaches a column's surface: open sky above and not a frozen or arid biome. */
  private rainsOn(x: number, y: number, z: number): boolean {
    if (this.rain < 0.5) return false;
    const biome = this.world.biomeAt(x, z);
    return biome !== BIOME.desert && biome !== BIOME.snowy && biome !== BIOME.gloam && this.world.skyLight(x, y + 1, z) >= 15;
  }

  private trySleep(target: TargetSnapshot): void {
    const timeOfDay = this.timeTicks / DAY_TICKS;
    const night = timeOfDay > 0.72 || timeOfDay < 0.22;
    // There is no night to sleep through in the Gloam, and no waking there after a fall.
    if (realmAt(target.z) === "gloam") { this.chat("There is no rest to be had in the Gloam"); this.emit("bed", "gloam"); return; }
    this.spawn = vec3(target.x + 0.5, target.y + 1, target.z + 0.5);
    this.waymarkTick = -1;
    this.dirtySinceSave = true;
    if (!night) { this.chat("You can only sleep at night"); this.emit("bed", "respawn-set"); return; }
    const hostileNear = this.mobs.some((mob) => MOB_DEFINITIONS[mob.kind].hostile && mob.deadTicks === 0 && Math.hypot(mob.position.x - this.player.position.x, mob.position.z - this.player.position.z) < 8);
    if (hostileNear) { this.chat("You may not rest now; there are monsters nearby"); this.emit("bed", "monsters"); return; }
    this.timeTicks = Math.round(0.3 * DAY_TICKS);
    if (this.weatherKind === "rain") { this.setWeather("clear", false); this.rain = 0; }
    this.mobs = this.mobs.filter((mob) => !MOB_DEFINITIONS[mob.kind].hostile);
    this.chat("You slept through the night");
    this.emit("slept", PLAYER_ID, this.day());
  }

  private weatherSnapshot(): CraftlandsSnapshot["weather"] {
    const eye = this.eyePosition();
    const x = Math.floor(eye.x); const y = Math.floor(eye.y); const z = Math.floor(eye.z);
    const biome = this.world.biomeAt(x, z);
    // No rain falls in the Gloam.
    if (biome === BIOME.gloam) return Object.freeze({ kind: "clear" as const, rain: 0, exposed: this.world.skyLight(x, y, z) >= 12, snowing: false, dry: true, storm: false, mist: 0 });
    return Object.freeze({ kind: this.weatherKind, rain: this.rain, exposed: this.world.skyLight(x, y, z) >= 12, snowing: biome === BIOME.snowy, dry: biome === BIOME.desert, storm: this.storming(), mist: this.mist() });
  }

  private day(): number { return Math.floor(this.playTicks / DAY_TICKS) + 1; }

  /** Ripe sungrain gives a sheaf or two and usually a few seeds to replant. */
  private reap(x: number, y: number, z: number): void {
    const origin = vec3(x + 0.5, y + 0.4, z + 0.5);
    this.spawnItem("sungrain", 1 + Math.floor(hash3(x, y, z, this.tick + 1) * 2), 0, origin, hash3(x, y, z, this.tick + 2) * Math.PI * 2, 0.5);
    const seeds = Math.floor(hash3(x, y, z, this.tick + 3) * 3);
    if (seeds > 0) this.spawnItem("sungrain_seeds", seeds, 0, origin, hash3(x, y, z, this.tick + 4) * Math.PI * 2, 0.5);
    this.pendingObtained.add("*harvest");
    this.emit("harvested", "sungrain");
  }

  /** Flips a lever and lets the amberwork around it settle. */
  private throwLever(x: number, y: number, z: number, definition: BlockDefinition): void {
    this.amberWas.set(`${x},${y},${z}`, definition.lit);
    this.world.set(x, y, z, definition.lit ? LEVER : LEVER_ON);
    this.swing = 1;
    this.dirtySinceSave = true;
    this.emit("lever", definition.lit ? "off" : "on");
    this.updateTarget();
  }

  /** Tread plates sink under the wayfarer or any creature and spring back a moment after they step off. */
  private stepPlates(tick: number): void {
    const tread = (position: Vec3): void => {
      const x = Math.floor(position.x); const y = Math.floor(position.y + 0.02); const z = Math.floor(position.z);
      const id = this.world.get(x, y, z);
      if (id !== TREAD_PLATE && id !== TREAD_PLATE_DOWN) return;
      const key = `${x},${y},${z}`;
      const held = this.plates.get(key);
      if (held !== undefined) { held.tick = tick; return; }
      this.plates.set(key, { x, y, z, tick });
      if (id === TREAD_PLATE) { this.amberWas.set(key, false); this.world.set(x, y, z, TREAD_PLATE_DOWN); this.emit("plate", "down"); }
    };
    if (this.phase === "playing") tread(this.player.position);
    for (const mob of this.mobs) if (mob.deadTicks === 0) tread(mob.position);
    for (const [key, plate] of this.plates) {
      if (tick - plate.tick < 10) continue;
      this.plates.delete(key);
      if (this.world.get(plate.x, plate.y, plate.z) === TREAD_PLATE_DOWN) { this.amberWas.set(key, true); this.world.set(plate.x, plate.y, plate.z, TREAD_PLATE); this.emit("plate", "up"); }
    }
  }

  /** Relays and contraries about to change what they give, by position. */
  private readonly relayDue = new Map<string, { x: number; y: number; z: number; want: boolean; due: number }>();
  /** Relays and contraries set to wait longer than the shortest wait, by position: an index into `RELAY_WAITS`. */
  private readonly relayWaits = new Map<string, number>();

  /** Lets every relay whose wait is up change over; the amberwork around it settles later in the same tick. */
  private stepRelays(tick: number): void {
    if (tick % 40 === 30 && this.relayWaits.size > 0) for (const key of [...this.relayWaits.keys()]) { const [rx, ry, rz] = key.split(",").map(Number) as [number, number, number]; if (this.world.isLoaded(rx, rz) && this.world.definition(rx, ry, rz).amber !== "relay") this.relayWaits.delete(key); }
    if (this.relayDue.size === 0) return;
    for (const [key, flip] of [...this.relayDue]) {
      if (flip.due > tick) continue;
      this.relayDue.delete(key);
      const definition = this.world.definition(flip.x, flip.y, flip.z);
      if (definition.amber !== "relay" || definition.lit === flip.want) continue;
      this.amberWas.set(key, definition.lit);
      this.world.set(flip.x, flip.y, flip.z, definition.id + (flip.want ? 1 : -1));
      this.dirtySinceSave = true;
      this.pendingObtained.add("*relayed");
      this.emit("relay", key, flip.want ? 1 : 0);
    }
  }

  /** Brings every amberwork network that changed to rest: threads and lamps light or go dark, doors swing, kegs catch. */
  private settleAmberwork(): void {
    if (this.amberDirty.size === 0) { this.amberWas.clear(); return; }
    const pending = [...this.amberDirty.values()];
    this.amberDirty.clear();
    const get = (x: number, y: number, z: number): number => this.world.get(x, y, z);
    for (const [x, y, z] of pending.slice(0, 24)) {
      const plan = planAmberwork(get, x, y, z, this.amberWas);
      for (const [sx, sy, sz, id] of plan.sets) this.world.set(sx, sy, sz, id);
      for (const [dx, dy, dz, open] of plan.doors) { const door = this.world.definition(dx, dy, dz); if (swings(door) && door.open !== open) this.toggleDoor(dx, dy, dz, door, false); }
      for (const [kx, ky, kz] of plan.kegs) this.prime(kx, ky, kz, KEG_FUSE_TICKS);
      for (const [cx, cy, cz] of plan.chimes) this.ringChime(cx, cy, cz, this.tick);
      for (const [sx, sy, sz, out] of plan.shunts) this.driveShunt(sx, sy, sz, out);
      for (const [rx, ry, rz, input] of plan.relays) {
        // A relay wants what stands at its back, a contrary the opposite; either takes its wait to come round to it.
        const relay = this.world.definition(rx, ry, rz);
        if (relay.amber !== "relay") continue;
        const key = `${rx},${ry},${rz}`;
        const want = input !== (relay.id >= CONTRARY);
        if (want === relay.lit) { this.relayDue.delete(key); continue; }
        if (this.relayDue.get(key)?.want !== want) this.relayDue.set(key, { x: rx, y: ry, z: rz, want, due: this.tick + RELAY_WAITS[this.relayWaits.get(key) ?? 0]! });
      }
      if (plan.sets.length > 0) this.dirtySinceSave = true;
      if (plan.sets.some(([, , , id]) => id === GLOWLAMP_LIT)) this.pendingObtained.add("*lamp");
    }
    for (const at of pending.slice(24)) this.amberDirty.set(`${at[0]},${at[1]},${at[2]}`, at);
    this.amberWas.clear();
  }

  /**
   * Thrusts a shunt's arm out, or draws it back. Going out it shoves the row of plain blocks before it one pace
   * (up to `SHUNT_REACH` of them), carries along whoever stands in the way, and gives them a toss. It stays put
   * if the row meets something that will not move, or if someone would be crushed. Coming back it leaves the row be.
   */
  private driveShunt(x: number, y: number, z: number, out: boolean): void {
    const id = this.world.get(x, y, z);
    const pointing = shuntDirection(id);
    if (pointing < 0 || id >= SHUNT_ARM || (id >= SHUNT + 6) === out) return;
    const [dx, dy, dz] = SHUNT_DIRECTIONS[pointing]!;
    const where = `${x},${y},${z}`;
    if (!out) {
      if (this.world.get(x + dx, y + dy, z + dz) === SHUNT_ARM + pointing) this.world.set(x + dx, y + dy, z + dz, AIR);
      this.world.set(x, y, z, SHUNT + pointing);
      this.dirtySinceSave = true;
      this.emit("shunt-in", where);
      return;
    }
    // The row: plain blocks from the shunt's face to the first cell that can take one.
    const row: number[] = [];
    let cx = x + dx; let cy = y + dy; let cz = z + dz;
    for (;;) {
      if (cy < 1 || cy >= HEIGHT || !this.world.isLoaded(cx, cz)) { this.emit("shunt-jammed", where); return; }
      const definition = this.world.definition(cx, cy, cz);
      if (definition.id === AIR || definition.fluid !== null || definition.replaceable || (!definition.solid && (definition.shape === "cross" || definition.shape === "torch" || definition.shape === "crop" || definition.amber === "thread" || definition.shape === "track" || definition.rug))) break;
      const shoves = definition.shape === "cube" && definition.solid && definition.amber === null && Number.isFinite(definition.hardness) && !SHUNT_FAST.has(definition.id) && !this.world.blockEntities.has(`${cx},${cy},${cz}`);
      if (!shoves || row.length >= SHUNT_REACH) { this.emit("shunt-jammed", where); return; }
      row.push(definition.id);
      cx += dx; cy += dy; cz += dz;
    }
    // Whoever stands where the row is going rides along, unless there is nowhere for them to go.
    const inPath = (position: Vec3, halfWidth: number, height: number): boolean => {
      for (let step = 1; step <= row.length + 1; step += 1) if (boxIntersectsBlock(position, halfWidth, height, x + dx * step, y + dy * step, z + dz * step)) return true;
      return false;
    };
    const room = (position: Vec3, halfWidth: number, height: number): boolean => !overlapsSolid(this.world, position.x + dx - halfWidth, position.y + dy, position.z + dz - halfWidth, position.x + dx + halfWidth, position.y + dy + height, position.z + dz + halfWidth);
    const carried = this.riding === null && this.phase === "playing" && inPath(this.player.position, TUNING.halfWidth, TUNING.height);
    if (carried && !room(this.player.position, TUNING.halfWidth, TUNING.height)) { this.emit("shunt-jammed", where); return; }
    const riders = this.mobs.filter((mob) => mob.deadTicks === 0 && inPath(mob.position, MOB_DEFINITIONS[mob.kind].halfWidth, MOB_DEFINITIONS[mob.kind].height));
    if (riders.some((mob) => !room(mob.position, MOB_DEFINITIONS[mob.kind].halfWidth, MOB_DEFINITIONS[mob.kind].height))) { this.emit("shunt-jammed", where); return; }

    const last = this.world.definition(cx, cy, cz);
    if (last.id !== AIR && last.fluid === null && !last.replaceable) this.pop(cx, cy, cz, last);
    for (let index = row.length - 1; index >= 0; index -= 1) {
      const fx = x + dx * (index + 1); const fy = y + dy * (index + 1); const fz = z + dz * (index + 1);
      this.world.set(fx + dx, fy + dy, fz + dz, row[index]!);
      // A chime keeps its tuning wherever it is shoved.
      const note = this.chimes.get(`${fx},${fy},${fz}`);
      if (note !== undefined) { this.chimes.delete(`${fx},${fy},${fz}`); this.chimes.set(`${fx + dx},${fy + dy},${fz + dz}`, note); }
    }
    this.world.set(x + dx, y + dy, z + dz, SHUNT_ARM + pointing);
    this.world.set(x, y, z, SHUNT + 6 + pointing);
    const toss = (velocity: Vec3): Vec3 => vec3(velocity.x + dx * SHUNT_TOSS, dy > 0 ? Math.max(velocity.y, SHUNT_TOSS) : velocity.y + dy * SHUNT_TOSS, velocity.z + dz * SHUNT_TOSS);
    if (carried) {
      this.player.position = vec3(this.player.position.x + dx, this.player.position.y + dy, this.player.position.z + dz);
      this.player.velocity = toss(this.player.velocity);
      this.emit("shunt-tossed", where);
    }
    for (const mob of riders) { mob.position = vec3(mob.position.x + dx, mob.position.y + dy, mob.position.z + dz); mob.velocity = toss(mob.velocity); }
    for (const item of this.items) if (inPath(item.position, 0.125, 0.25)) { item.position = vec3(item.position.x + dx, item.position.y + dy, item.position.z + dz); item.velocity = toss(item.velocity); }
    this.dirtySinceSave = true;
    if (row.length > 0) this.pendingObtained.add("*shunted");
    this.emit("shunt-out", where, row.length);
  }

  /** Swings a door, a gate or a hatch. A door answers as one leaf: its other half goes with it. */
  private toggleDoor(x: number, y: number, z: number, definition: BlockDefinition, byHand = true): void {
    const step = definition.shape === "gate" ? 2 : 4;
    const flip = definition.open ? -step : step;
    this.world.set(x, y, z, definition.id + flip);
    if (definition.shape === "door") {
      const otherY = definition.upper ? y - 1 : y + 1;
      const other = this.world.definition(x, otherY, z);
      if (other.shape === "door" && other.open === definition.open) this.world.set(x, otherY, z, other.id + flip);
    }
    if (byHand) this.swing = 1;
    // A leaf does not swing through a body: whoever stands where it comes to rest is shouldered aside, and if there is nowhere
    // for the wayfarer to go, it stays as it was.
    const beside = Math.abs(this.player.position.x - x - 0.5) <= 2 && Math.abs(this.player.position.z - z - 0.5) <= 2 && Math.abs(this.player.position.y - y) <= 3;
    if (beside && this.phase === "playing" && this.riding === null && this.aboard === null && this.mounted === null) {
      const aside = this.shoulderAside(this.player.position, TUNING.halfWidth, this.held.sneak ? TUNING.sneakHeight : TUNING.height);
      if (aside === null) {
        this.world.set(x, y, z, definition.id);
        if (definition.shape === "door") { const otherY = definition.upper ? y - 1 : y + 1; const other = this.world.definition(x, otherY, z); if (other.shape === "door" && other.open !== definition.open) this.world.set(x, otherY, z, other.id - flip); }
        this.emit(definition.shape, "held");
        this.updateTarget();
        return;
      }
      this.player.position = aside;
    }
    for (const mob of this.mobs) {
      if (Math.abs(mob.position.x - x - 0.5) > 2 || Math.abs(mob.position.z - z - 0.5) > 2 || Math.abs(mob.position.y - y) > 3) continue;
      const aside = this.shoulderAside(mob.position, MOB_DEFINITIONS[mob.kind].halfWidth, MOB_DEFINITIONS[mob.kind].height);
      if (aside !== null) mob.position = aside;
    }
    this.dirtySinceSave = true;
    this.emit(definition.shape, definition.open ? "closed" : "opened");
    this.updateTarget();
  }

  /** Where a body can stand clear of whatever solid it now finds itself in: the nearest spot within most of a block to one side, or null if there is none. */
  private shoulderAside(position: Vec3, halfWidth: number, height: number): Vec3 | null {
    const stuck = (px: number, pz: number): boolean => overlapsSolid(this.world, px - halfWidth, position.y + 0.01, pz - halfWidth, px + halfWidth, position.y + height, pz + halfWidth);
    if (!stuck(position.x, position.z)) return position;
    for (let reach = 0.05; reach <= 0.8001; reach += 0.05) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const px = position.x + dx * reach; const pz = position.z + dz * reach;
      if (!stuck(px, pz)) return vec3(px, position.y, pz);
    }
    return null;
  }

  private placeBlock(target: TargetSnapshot, base: BlockDefinition, tick: number): void {
    const targetDefinition = blockByKey(target.blockKey);
    let x = target.x + target.normal.x;
    let y = target.y + target.normal.y;
    let z = target.z + target.normal.z;
    if (targetDefinition?.replaceable) { x = target.x; y = target.y; z = target.z; }
    const stackable = base.shape === "slab" && base.doubled !== null;
    // A second slab laid onto the open face of a matching slab closes it into a full block.
    if (stackable && targetDefinition !== undefined && targetDefinition.item === base.key && ((target.normal.y === 1 && !targetDefinition.upper) || (target.normal.y === -1 && targetDefinition.upper))) { x = target.x; y = target.y; z = target.z; }
    if (y < 0 || y >= HEIGHT || !this.world.isLoaded(x, z)) return;
    const existing = blockById(this.world.get(x, y, z));
    let definition = base;
    const merging = stackable && existing.item === base.key;
    if (merging) definition = blockByKey(base.doubled!) ?? base;
    else if (!existing.replaceable) return;
    const below = blockById(this.world.get(x, y - 1, z));
    const blocked = (): void => { this.emit("place-blocked", base.key); };
    // A floatleaf is laid on water, never set against a block.
    if (base.id === FLOATLEAF) { blocked(); return; }
    // Ribbonweed is planted in still water, on a bed or on more of itself, with water left over its head.
    if (base.id === RIBBONWEED && (existing.id !== WATER || this.world.definition(x, y + 1, z).fluid !== "water" || !(isFullCube(below) || below.id === RIBBONWEED))) { blocked(); return; }
    if (!merging) switch (base.shape) {
      case "slab": {
        if ((base.amber !== null || base.rug) && !isFullCube(below)) { blocked(); return; }
        // A relay is laid pointing the way its setter faces: the signal runs on away from them.
        if (base.amber === "relay") definition = blockById(base.id + facingFromYaw(this.player.yaw) * 2);
        if (!stackable) break;
        const eye = this.eyePosition();
        const hitY = eye.y + this.viewDirection().y * target.distance - target.y;
        if (target.normal.y === -1 || (target.normal.y === 0 && hitY > 0.5 && !(targetDefinition?.replaceable ?? false))) definition = blockById(base.id + 1);
        break;
      }
      case "stairs": definition = blockById(base.id + facingFromYaw(this.player.yaw)); break;
      case "cube": {
        // A shunt is set with its working face toward whoever sets it: up when they look well down at it.
        if (base.amber !== "shunt") break;
        const look = this.viewDirection();
        definition = blockById(base.id + (look.y < -0.7 ? 0 : look.y > 0.7 ? 1 : 2 + ((facingFromYaw(this.player.yaw) + 2) % 4)));
        break;
      }
      case "ladder": {
        if (target.normal.y !== 0 || targetDefinition === undefined || !isFullCube(targetDefinition) || (targetDefinition.replaceable)) { blocked(); return; }
        definition = blockById(base.id + (target.normal.z === 1 ? 0 : target.normal.x === -1 ? 1 : target.normal.z === -1 ? 2 : 3));
        break;
      }
      case "door": {
        if (!below.solid || y + 1 >= HEIGHT || !blockById(this.world.get(x, y + 1, z)).replaceable) { blocked(); return; }
        definition = blockById(base.id + facingFromYaw(this.player.yaw));
        break;
      }
      case "crop": if (below.id !== TILLED_SOIL && below.id !== TILLED_SOIL_WET) { blocked(); return; } break;
      case "cross": case "bush": if (!isFullCube(below) && below.id !== TILLED_SOIL && below.id !== TILLED_SOIL_WET && !(definition.id === RUSHES && (below.id === RUSHES || below.id === RUSH_STALK)) && !(definition.id === RIBBONWEED && below.id === RIBBONWEED)) { blocked(); return; } break;
      case "lantern": case "skep": if (!below.solid) { blocked(); return; } break;
      case "track": if (!isFullCube(below)) { blocked(); return; } break;
      case "chute": {
        // Set against the side of something, a chute empties into it; set down on or under something, it empties straight down.
        if (target.normal.y === 0) definition = blockById(CHUTE + 1 + (target.normal.z === 1 ? 0 : target.normal.x === -1 ? 1 : target.normal.z === -1 ? 2 : 3));
        break;
      }
      case "shelf": {
        // A shelf hangs on the side of a full block.
        if (target.normal.y !== 0 || targetDefinition === undefined || !isFullCube(targetDefinition) || targetDefinition.replaceable) { blocked(); return; }
        definition = blockById(base.id + (target.normal.z === 1 ? 0 : target.normal.x === -1 ? 1 : target.normal.z === -1 ? 2 : 3));
        break;
      }
      // A gate bars the way of whoever sets it; a hatch hinges on the far edge, in the floor or the top of the cell.
      case "gate": definition = blockById(base.id + (facingFromYaw(this.player.yaw) % 2)); break;
      case "hatch": {
        const hitY = this.eyePosition().y + this.viewDirection().y * target.distance - target.y;
        const high = target.normal.y === -1 || (target.normal.y === 0 && hitY > 0.5 && !(targetDefinition?.replaceable ?? false));
        definition = blockById(base.id + facingFromYaw(this.player.yaw) + (high ? 8 : 0));
        break;
      }
      // A hanging wants a wall beside its cell to lie against.
      case "hanging": if (this.world.connectionMask(x, y, z, definition) === 0) { blocked(); return; } break;
      // A signpost's board faces whoever plants it.
      case "sign": { if (!isFullCube(below)) { blocked(); return; } definition = blockById(base.id + (facingFromYaw(this.player.yaw) % 2)); break; }
      case "torch": if (!isFullCube(below) && !(target.normal.y === 0 && targetDefinition !== undefined && isFullCube(targetDefinition))) { blocked(); return; } break;
      default: break;
    }
    if (definition.solid) {
      const boxes = collisionBoxes(definition, this.world.connectionMask(x, y, z, definition));
      const player = this.player;
      if (boxIntersectsBoxes(player.position, TUNING.halfWidth, TUNING.height, x, y, z, boxes)) { blocked(); return; }
      for (const mob of this.mobs) if (boxIntersectsBoxes(mob.position, MOB_DEFINITIONS[mob.kind].halfWidth, MOB_DEFINITIONS[mob.kind].height, x, y, z, boxes)) { blocked(); return; }
    }
    if (this.mode === "survival" && this.inventory.take(this.selectedSlot, 1 as number) <= 0) { this.emit("place-rejected", base.key); return; }
    this.world.set(x, y, z, definition.id);
    // Rushes set on rushes grow the clump taller: the one underneath becomes a plain stalk.
    if (definition.id === RUSHES && below.id === RUSHES) this.world.set(x, y - 1, z, RUSH_STALK);
    // A chest set down by hand starts empty, even where a landmark's cache once stood.
    if (definition.id === CHEST) this.world.blockEntities.set(`${x},${y},${z}`, { kind: "chest", slots: new Array<null>(27).fill(null) });
    if (definition.shape === "chute") this.chuteAt(x, y, z);
    if (definition.shape === "door") { this.world.set(x, y + 1, z, definition.id + 8); this.pendingObtained.add("*door"); }
    // A fresh signpost is blank, and asks at once what it should say.
    if (definition.shape === "sign") { this.signs.delete(`${x},${y},${z}`); this.openSign(x, y, z); }
    // A fresh hanging is bare cloth, kept from the first so that its cloth is drawn as its picture will be.
    if (definition.shape === "hanging") this.hangings.set(`${x},${y},${z}`, { x, y, z, cells: BLANK_HANGING });
    this.stats.placed += 1;
    this.dirtySinceSave = true;
    this.swing = 1;
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.5, z + 0.5), definition.color, 6, tick);
    this.emit("block-placed", base.key, this.stats.placed);
    this.updateTarget();
  }

  // --- Items on the ground ------------------------------------------------------------

  private spawnItem(key: string, count: number, damage: number, origin: Vec3, yaw: number, speed: number, pickupDelay: number = TUNING.itemPickupDelayTicks): void {
    if (itemByKey(key) === undefined || count <= 0) return;
    const spread = hash3(this.nextEntityId, this.tick, 5, 9) - 0.5;
    this.items.push({ id: this.nextEntityId++, key, count, damage, position: origin, velocity: vec3(-Math.sin(yaw) * speed + spread, 2.5 + spread, -Math.cos(yaw) * speed - spread), age: 0, pickupDelay });
    if (this.items.length > 200) this.items.shift();
  }

  private stepItems(tick: number): void {
    const player = this.player;
    const survivors: ItemEntity[] = [];
    for (const item of this.items) {
      item.age += 1;
      if (item.pickupDelay > 0) item.pickupDelay -= 1;
      const inWater = this.world.isLiquid(Math.floor(item.position.x), Math.floor(item.position.y), Math.floor(item.position.z));
      let vy = item.velocity.y - (inWater ? -2 : 24) * DT;
      if (inWater) vy = Math.min(vy, 1);
      const resolved = moveWithCollision(this.world, item.position, 0.125, 0.25, item.velocity.x * DT, vy * DT, item.velocity.z * DT);
      item.position = resolved.position;
      const damping = resolved.hitY ? 0.6 : 0.98;
      item.velocity = vec3(resolved.hitX ? 0 : item.velocity.x * damping, resolved.hitY ? 0 : vy, resolved.hitZ ? 0 : item.velocity.z * damping);
      if (item.age > 60 * 60 * 5 || item.position.y < -8) continue;
      if (this.world.definition(Math.floor(item.position.x), Math.floor(item.position.y), Math.floor(item.position.z)).fluid === "lava") { this.emit("item-burned", item.key); continue; }
      const dx = item.position.x - player.position.x;
      const dy = item.position.y - (player.position.y + 0.8);
      const dz = item.position.z - player.position.z;
      if (item.pickupDelay === 0 && this.phase === "playing" && dx * dx + dy * dy + dz * dz < TUNING.pickupRadius * TUNING.pickupRadius) {
        const leftover = this.inventory.add(item.key, item.count, HOTBAR, item.damage);
        if (leftover < item.count) { this.emit("item-collected", item.key, item.count - leftover); this.dirtySinceSave = true; }
        if (leftover <= 0) continue;
        item.count = leftover;
        item.pickupDelay = 30;
      }
      survivors.push(item);
    }
    // Nearby stacks of the same item merge, so a felled tree leaves one pile per material.
    for (let a = 0; a < survivors.length; a += 1) {
      const first = survivors[a]!;
      if (first.count <= 0) continue;
      const limit = itemByKey(first.key)?.maxStack ?? 64;
      for (let b = a + 1; b < survivors.length && first.count < limit; b += 1) {
        const second = survivors[b]!;
        if (second.count <= 0 || second.key !== first.key || second.damage !== first.damage) continue;
        if (Math.abs(second.position.x - first.position.x) > 0.75 || Math.abs(second.position.y - first.position.y) > 0.75 || Math.abs(second.position.z - first.position.z) > 0.75) continue;
        const moved = Math.min(second.count, limit - first.count);
        first.count += moved;
        second.count -= moved;
      }
    }
    this.items = survivors.filter((item) => item.count > 0);
    void tick;
  }

  // --- Mobs -----------------------------------------------------------------------------

  /** Whether the aurora stands over the wayfarer: in the Frostfield, under the open sky, on a clear night. */
  private auroraOut(): boolean {
    const at = this.player.position;
    if (realmAt(at.z) === "gloam" || this.rain > 0.1 || this.daylight() > 0.12) return false;
    const x = Math.floor(at.x); const z = Math.floor(at.z);
    return this.world.biomeAt(x, z) === BIOME.snowy && this.world.skyLight(x, Math.floor(at.y + 1.6), z) >= 12;
  }

  /** A creature within a dozen blocks, alive, is one the wayfarer has met: the journal takes a note of its kind. */
  private noteCreatures(): void {
    if (this.met.size === MOB_KIND_COUNT) return;
    const at = this.player.position;
    for (const mob of this.mobs) {
      if (this.met.has(mob.kind) || mob.deadTicks > 0) continue;
      if (Math.abs(mob.position.x - at.x) > 12 || Math.abs(mob.position.z - at.z) > 12 || Math.abs(mob.position.y - at.y) > 8) continue;
      this.met.add(mob.kind);
      this.metList = Object.freeze([...this.met]);
      this.dirtySinceSave = true;
      this.emit("creature-met", mob.kind, this.met.size);
    }
  }

  private stepMobs(tick: number): void {
    // Under a mist the sun is a pale disc: the night's creatures neither wither nor are joined by more until it lifts.
    const daylight = this.daylight() * (1 - MIST_VEIL * this.mist());
    const context = { world: this.world, tick, dt: DT, daylight, peaceful: this.peaceful, squalls: this.daybreak !== null ? "still" as const : this.kindling !== null ? "gale" as const : "wild" as const, player: { position: this.player.position, eye: this.eyePosition(), alive: this.phase === "playing", creative: this.mode === "creative", heldKey: this.heldStack()?.key ?? null, sneaking: this.player.sneaking }, rng: (salt: number) => this.mobRng(tick, salt), rider: this.mounted === null || this.phase !== "playing" ? null : { mobId: this.mounted, yaw: this.player.yaw, forward: this.screen === "none" ? -this.move.z : 0, strafe: this.screen === "none" ? this.move.x : 0, jump: this.screen === "none" && this.held.jump, pitch: this.player.pitch } };
    const events = [...stepMobs(this.mobs, context, () => this.nextEntityId++), ...spawnMobs(this.mobs, context, () => this.nextEntityId++)];
    for (const mob of this.mobs) {
      if (mob.swell > 0 && !this.swelling.has(mob.id)) { this.swelling.add(mob.id); this.emit(mob.kind === "stonewake" ? "wake-rears" : mob.kind === "squall" ? "squall-stoops" : "sporecap-swell", mob.kind, mob.id); }
      else if (mob.swell === 0 && this.swelling.has(mob.id)) this.swelling.delete(mob.id);
      if (tick % 60 === mob.id % 60 && mob.deadTicks === 0 && Math.hypot(mob.position.x - this.player.position.x, mob.position.z - this.player.position.z) < 20 && this.mobRng(tick, mob.id * 977 + 5) < (MOB_DEFINITIONS[mob.kind].hostile ? 0.05 : 0.09) && !MOB_DEFINITIONS[mob.kind].aquatic) this.emit("mob-say", mob.kind, mob.id);
    }
    for (const event of events) {
      if (event.kind === "attack-player") {
        const turned = this.turnBlow(this.player.position.x - event.knockbackX, this.player.position.z - event.knockbackZ, event.damage, `mob:${event.mobId}`);
        if (!turned) this.hurt(event.damage, `mob:${event.mobId}`, 20);
        else {
          // What struck the boards is thrown back off them, which wins its holder room; a stonewake is too heavy to notice.
          const attacker = this.mobs.find((mob) => mob.id === event.mobId);
          if (attacker !== undefined && attacker.kind !== "stonewake") attacker.velocity = vec3(-event.knockbackX * GUARD_THROW, 3.2, -event.knockbackZ * GUARD_THROW);
        }
        // A blow met on the buckler still drives its holder back, though not far.
        const shove = 6 * (event.shove ?? 1) * (turned ? 0.35 : 1);
        this.player.velocity = vec3(this.player.velocity.x + event.knockbackX * shove, Math.max(this.player.velocity.y, 4), this.player.velocity.z + event.knockbackZ * shove);
        this.player.grounded = false;
        this.emit("mob-attack", String(event.mobId), event.damage);
      } else if (event.kind === "mob-born") {
        this.renderer?.emitDebris(vec3(event.x, event.y + 0.9, event.z), 0xff6f91, 14, tick);
        this.spawnOrbs(2, vec3(event.x, event.y + 0.5, event.z), tick);
        this.dirtySinceSave = true;
        this.emit("mob-born", event.mobKind, event.mobId);
      } else if (event.kind === "egg-laid") {
        this.spawnItem("egg", 1, 0, vec3(event.x, event.y, event.z), 0, 0);
        this.emit("egg-laid", "pipwing", event.mobId);
      } else if (event.kind === "mob-died") {
        this.stats.kills += 1;
        for (const drop of event.drops) this.spawnItem(drop.key, drop.count, 0, vec3(event.x, event.y + 0.5, event.z), hash3(event.mobId, tick, 1, 2) * Math.PI * 2, 1);
        if (event.xp > 0) this.spawnOrbs(event.xp, vec3(event.x, event.y + 0.5, event.z), tick);
        this.renderer?.emitDebris(vec3(event.x, event.y + 0.5, event.z), 0xdddddd, 16, tick);
        this.emit("mob-killed", event.mobKind, this.stats.kills);
      } else if (event.kind === "explosion") {
        this.explode(event.x, event.y, event.z, event.radius, tick);
      } else if (event.kind === "shoot") {
        this.quills.push({ id: this.nextEntityId++, position: vec3(event.x, event.y, event.z), velocity: vec3(event.vx, event.vy, event.vz), age: 0, stuck: false, mine: false, damage: 2 });
        if (this.quills.length > 64) this.quills.shift();
        this.emit("quill-shot", String(event.mobId));
      } else if (event.kind === "slam") {
        // The ground jumps: whoever stands inside the ring is struck — hardest close in — and thrown back and up.
        const p = this.player.position;
        const flat = Math.hypot(p.x - event.x, p.z - event.z);
        let dealt = 0;
        if (this.phase === "playing" && this.mode !== "creative" && flat < event.radius && Math.abs(p.y - event.y) < 3 && (this.player.grounded || p.y - event.y < 1.2)) {
          dealt = flat < 2.6 ? event.damage : Math.ceil(event.damage * 0.55);
          this.hurt(dealt, `mob:${event.mobId}`, 20);
          const away = Math.max(0.2, flat);
          this.player.velocity = vec3(this.player.velocity.x + (p.x - event.x) / away * 8, Math.max(this.player.velocity.y, 7.5), this.player.velocity.z + (p.z - event.z) / away * 8);
          this.player.grounded = false;
        }
        this.renderer?.emitDebris(vec3(event.x, event.y + 0.2, event.z), 0x454b57, 60, tick);
        this.emit("wake-slam", String(event.mobId), dealt);
      } else if (event.kind === "hurl") {
        // A lob timed by distance, so far throws hang longer rather than fly flatter.
        const flat = Math.hypot(event.tx - event.x, event.tz - event.z);
        const flight = Math.max(0.7, Math.min(1.5, flat / 14));
        this.boulders.push({ id: this.nextEntityId++, position: vec3(event.x, event.y, event.z), velocity: vec3((event.tx - event.x) / flight, (event.ty - event.y) / flight + 0.5 * TUNING.gravity * flight, (event.tz - event.z) / flight), age: 0 });
        this.emit("wake-hurl", String(event.mobId));
      } else if (event.kind === "mob-spawned") {
        this.emit("mob-spawned", event.mobKind, event.mobId);
      }
    }
  }

  /**
   * One tick of flight for a quill the wayfarer loosed, in short sub-steps so a fast shot cannot skip
   * through a small creature. Returns false once it is spent on a hit.
   */
  private flyQuill(quill: Quill, tick: number): boolean {
    const speed = Math.hypot(quill.velocity.x, quill.velocity.y, quill.velocity.z);
    const steps = Math.max(1, Math.ceil(speed * DT / 0.2));
    const dt = DT / steps;
    for (let step = 0; step < steps; step += 1) {
      const vy = quill.velocity.y - TUNING.gravity * 0.6 * dt;
      const next = vec3(quill.position.x + quill.velocity.x * dt, quill.position.y + vy * dt, quill.position.z + quill.velocity.z * dt);
      if (this.world.isSolid(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z))) {
        // A quill driven into a sporekeg sets it off.
        if (this.world.get(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z)) === SPOREKEG) { this.prime(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z), KEG_FUSE_TICKS); this.emit("quill-hit", "block"); return false; }
        quill.stuck = true; quill.velocity = vec3(0, 0, 0); this.emit("quill-hit", "block"); return true;
      }
      for (const mob of this.mobs) {
        if (mob.deadTicks > 0 || mob.id === this.mounted) continue;
        const definition = MOB_DEFINITIONS[mob.kind];
        const reach = definition.halfWidth + 0.12;
        if (Math.abs(next.x - mob.position.x) > reach || Math.abs(next.z - mob.position.z) > reach || next.y < mob.position.y - 0.1 || next.y > mob.position.y + definition.height + 0.1) continue;
        damageMob(mob, quill.damage, next.x - quill.velocity.x, next.z - quill.velocity.z, 0.5);
        this.renderer?.emitDebris(vec3(next.x, next.y, next.z), 0xc0392b, 6, tick);
        this.emit("quill-hit", mob.kind, quill.damage);
        this.emit("mob-hurt", mob.kind, mob.id);
        return false;
      }
      quill.position = next;
      quill.velocity = vec3(quill.velocity.x * 0.999, vy, quill.velocity.z * 0.999);
    }
    return true;
  }

  /** Ticks the thornbow has been held drawn; 0 while slack. */
  private drawTicks = 0;

  /** True when the block under the crosshair answers a use press itself, so the bow stays slack. */
  private targetAnswersUse(): boolean {
    const target = this.target;
    if (target === null || this.player.sneaking) return false;
    const definition = blockByKey(target.blockKey);
    return definition !== undefined && (definition.id === CRAFTING_TABLE || definition.id === WHETSTONE || definition.id === BED || definition.id === CHEST || definition.shape === "chute" || definition.id === FURNACE || definition.id === FURNACE_LIT || swings(definition) || definition.shape === "sign" || definition.shape === "hanging" || definition.amber === "lever");
  }

  /** Looses the drawn quill: the longer the draw, the faster and harder it flies. */
  private loose(): void {
    const charge = Math.max(0.15, Math.min(1, this.drawTicks / TUNING.bowDrawTicks));
    const grade = gradeOf(this.heldStack()?.damage ?? 0);
    this.drawTicks = 0;
    if (this.mode === "survival") {
      const slot = this.inventory.slots.findIndex((value) => value !== null && value.key === "quill");
      if (slot < 0) { this.emit("bow-empty"); return; }
      this.inventory.take(slot, 1);
      this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
    }
    const eye = this.eyePosition();
    const direction = this.viewDirection();
    const speed = TUNING.bowSlackSpeed + (TUNING.bowFullSpeed - TUNING.bowSlackSpeed) * charge;
    this.quills.push({ id: this.nextEntityId++, position: vec3(eye.x + direction.x * 0.4, eye.y - 0.12 + direction.y * 0.4, eye.z + direction.z * 0.4), velocity: vec3(direction.x * speed, direction.y * speed, direction.z * speed), age: 0, stuck: false, mine: true, damage: Math.round(2 + 7 * charge) + grade });
    if (this.quills.length > 64) this.quills.shift();
    this.swing = 1;
    this.addExhaustion(0.05);
    this.dirtySinceSave = true;
    this.emit("bow-shot", "quill", Math.round(charge * 100));
  }

  // --- Prompt ------------------------------------------------------------------------

  /** What using the thing under the reticle would do, in the order `stepUse` would try it. */
  private readPrompt(tick: number): Readonly<{ text: string; urgent: boolean }> | null {
    const say = (text: string, urgent = false): Readonly<{ text: string; urgent: boolean }> => Object.freeze({ text, urgent });
    const slot = this.heldStack();
    const item = itemByKey(slot?.key ?? "");
    if (this.riding === null && this.skiffUnderCrosshair(4) !== null) return say("Board the skiff");
    if (this.aboard === null && this.riding === null && this.mounted === null && this.trundleUnderCrosshair(4) !== null) return say("Climb into the trundle");
    if (item?.key === "trundle" && this.target !== null && isTrack(this.world.get(this.target.x, this.target.y, this.target.z))) return say("Set the trundle on the track");
    if (item?.key === "jar" && this.firefliesOut()) return say("Sweep the jar through the fireflies");
    if (item !== undefined && SKYFLARE_COLOURS.has(item.key) && !this.targetAnswersUse()) return say(this.player.eyeInWater ? "The fuse is wet" : "Send the skyflare up");
    if (item?.key === "buckler" && !this.guarding && !this.targetAnswersUse()) return say("Hold to raise the buckler");
    if (this.mounted === null && this.riding === null && this.aboard === null && this.mobUnderCrosshair(3.5, (mob) => mob.kind === "paddleback") !== null) return say(item?.key === "ribbonweed" ? "Offer the ribbonweed and take hold" : "It would tow you for ribbonweed");
    const peddler = this.mobUnderCrosshair(3.5, (mob) => mob.kind === "peddler");
    if (peddler !== null) return say(`Barter with ${peddlerName(peddler.home?.x ?? peddler.position.x, peddler.home?.z ?? peddler.position.z, this.world.seed)}`);
    if (this.mounted === null && this.riding === null) {
      const loper = this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : 3.5, (mob) => mob.kind === "loper" && mob.age >= 0);
      if (loper !== null && !loper.saddled && item?.key === "riding_pad") return say(loper.kept || this.mode === "creative" ? "Saddle the loper" : "It shies from the pad: win it with an apple first");
      if (loper !== null && loper.saddled && item?.key !== "apple") return say(this.held.sneak && slot === null ? "Take the pad off" : "Ride the loper");
    }
    if (slot === null) { const friend = this.mobUnderCrosshair(3.5, (mob) => mob.friend && mob.deadTicks === 0); if (friend !== null) return say(friend.staying ? "Call the snuffler along" : "Tell the snuffler to wait"); }
    if (item?.tool?.type === "shears" && this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : 3.5, (mob) => mob.kind === "tuftram" && mob.age >= 0 && mob.shornTicks === 0) !== null) return say("Clip the fleece");
    if (item !== undefined && this.mobUnderCrosshair(this.mode === "creative" ? TUNING.creativeReach : TUNING.reach, (mob) => MOB_DEFINITIONS[mob.kind].favourite === item.key && mob.deadTicks === 0) !== null) return say(`Offer ${item.name}`);
    if (item?.key === "angling_rod" && this.bobber !== null) return this.bobber.bite > 0 ? say("Pull!", true) : say(this.bobber.state === "floating" ? "Waiting for a bite" : this.bobber.state === "snagged" ? "Reel in" : "");
    const target = this.target;
    const block = target === null ? undefined : blockByKey(target.blockKey);
    if (block !== undefined && !this.player.sneaking) {
      if (block.id === CRAFTING_TABLE) return say("Use the workbench");
      if (block.id === CHEST) return say("Open the chest");
      if (block.shape === "chute") return say("Look in the chute");
      if (block.id === FURNACE || block.id === FURNACE_LIT) return say("Tend the furnace");
      if (block.id === BED) return say("Rest");
      if (swings(block)) return say(`${block.open ? "Close" : "Open"} the ${block.shape}`);
      if (block.amber === "lever") return say(block.lit ? "Throw the lever back" : "Throw the lever");
      if (block.shape === "sign") return say("Write on the signpost");
      if (block.shape === "hanging") return say("Paint the hanging");
      if (block.amber === "relay") return say(`Set the ${block.id >= CONTRARY ? "contrary" : "relay"}'s wait (now ${RELAY_WAITS[this.relayWaits.get(`${target!.x},${target!.y},${target!.z}`) ?? 0]! / 60} s)`);
      if (block.id === CHIME) return say(`Tune the chime (note ${(this.chimes.get(`${target!.x},${target!.y},${target!.z}`) ?? 0) + 1} of ${CHIME_NOTES.length})`);
      if (block.shape === "shelf" && !this.held.sneak) {
        const stood = this.shelves.get(`${target!.x},${target!.y},${target!.z}`)?.slots.filter((entry) => entry !== null) ?? [];
        if (item !== undefined) return say(stood.length >= SHELF_SLOTS ? "The shelf is full" : `Stand the ${item.name} on the shelf`);
        if (stood.length > 0) return say(`Take the ${itemByKey(stood[stood.length - 1]!.key)?.name ?? "thing"} down`);
      }
      if (block.id === COOKFIRE) {
        const fire = this.cookfires.get(`${target!.x},${target!.y},${target!.z}`);
        const laid = fire === undefined ? 0 : fire.slots.filter((entry) => entry !== null).length;
        if (item !== undefined && fireCooks(item.key) !== null) return say(laid >= COOKFIRE_SLOTS ? "The fire is full" : `Lay the ${item.name} on the fire`);
        if (slot === null && laid > 0) return say("Take it off the fire");
      }
      if (block.id === SKEP_FULL) return say(item?.tool?.type !== "shears" ? "Shears will cut the comb" : this.hummersLulled(target!.x, target!.y, target!.z) ? "Cut the comb" : "Cut the comb (its hummers are awake: smoke or nightfall quiets them)");
      if (block.id === SKEP && this.flowersBy(target!.x, target!.y, target!.z) === 0) return say("No flowers near enough for hummers");
      if (item?.key === "mulch" && (block.shape === "crop" && block.stage < 3 || block.id === DEWBERRY_BUSH || block.key === "sapling" || block.id === GRASS && this.world.get(target!.x, target!.y + 1, target!.z) === AIR)) return say("Spread mulch");
      if (block.id === WAKE_IDOL) return say(item?.key === "amber_shard" ? "Feed it amber" : "It hungers for amber");
      if (block.id === DAYSTAR) return say(this.kindling !== null && this.kindling.x === target!.x && this.kindling.y === target!.y && this.kindling.z === target!.z ? "Stay by it" : item?.key === "amber_shard" ? "Kindle the daystar" : "It wants a touch of amber");
      if (block.id === WELLSTONE && item?.key === "amber_shard") {
        if (this.wellMiddle(target!.x, target!.y, target!.z) !== null) return say("Still the water");
        // A stone already ringing a stillpool has nothing more to ask for.
        let stilled = false;
        for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) if (this.world.get(target!.x + dx, target!.y, target!.z + dz) === STILLPOOL) stilled = true;
        if (!stilled) return say("Ring water with eight wellstones");
      }
      if (block.id === SPOREKEG && (item?.key === "flint" || item?.key === "torch")) return say("Light the fuse");
      if (block.id === WHETSTONE) {
        if (item === undefined || item.tool === null || slot === null) return say("Hold a tool or armour to hone it");
        const grade = gradeOf(slot.damage);
        if (grade >= MAX_GRADE) return say(`${item.name} will take no finer edge`);
        const cost = honingCost(grade);
        return say(this.mode === "creative" ? `Hone ${item.name}` : `Hone ${item.name} · ${cost.levels} levels, ${cost.shards} amber`);
      }
    }
    if (this.riding !== null && tick - this.boardedTick < 420) return say("Sneak to step out");
    if (this.aboard !== null && tick - this.boardedTick < 420) return say("Forward to punt along; sneak to climb out");
    if (this.mounted !== null && this.towTicks > 0) return tick - this.boardedTick < 420 ? say("Look where you would go; sneak to let go") : null;
    if (this.mounted !== null && tick - this.boardedTick < 420) return say("Sneak to dismount");
    return null;
  }

  // --- Sporekegs ---------------------------------------------------------------------

  /** Lights the keg at a block position: it leaves the grid and sits loose, hissing, until the fuse is spent. */
  private prime(x: number, y: number, z: number, fuse: number): void {
    if (this.world.get(x, y, z) !== SPOREKEG) return;
    this.world.set(x, y, z, AIR);
    this.kegs.push({ id: this.nextEntityId++, position: vec3(x + 0.5, y, z + 0.5), velocity: vec3(0, 3, 0), fuse });
    this.dirtySinceSave = true;
    this.emit("keg-lit", `${x},${y},${z}`, fuse);
  }

  private stepKegs(tick: number): void {
    if (this.kegs.length === 0) return;
    const spent: Keg[] = [];
    for (const keg of this.kegs) {
      const vy = Math.max(-40, keg.velocity.y - TUNING.gravity * DT);
      const moved = moveWithCollision(this.world, keg.position, 0.49, 0.98, keg.velocity.x * DT, vy * DT, keg.velocity.z * DT);
      keg.position = moved.position;
      keg.velocity = vec3(moved.hitX ? 0 : keg.velocity.x * 0.9, moved.hitY ? 0 : vy, moved.hitZ ? 0 : keg.velocity.z * 0.9);
      keg.fuse -= 1;
      if (keg.fuse <= 0) spent.push(keg);
    }
    if (spent.length === 0) return;
    this.kegs = this.kegs.filter((keg) => keg.fuse > 0);
    for (const keg of spent) this.explode(keg.position.x, keg.position.y + 0.5, keg.position.z, KEG_RADIUS, tick);
  }

  // --- Honing ------------------------------------------------------------------------

  /** Works the held tool or armour piece on a whetstone: levels and amber shards buy it the next grade. */
  private hone(target: TargetSnapshot, tick: number): void {
    const slot = this.heldStack();
    const item = itemByKey(slot?.key ?? "");
    this.swing = 1;
    if (slot === null || item === undefined || item.tool === null) { this.chat("Hold a tool or a piece of armour to hone it"); this.emit("hone-refused", "nothing"); return; }
    const grade = gradeOf(slot.damage);
    if (grade >= MAX_GRADE) { this.chat(`${item.name} will take no finer edge`); this.emit("hone-refused", "peerless"); return; }
    const cost = honingCost(grade);
    if (this.mode === "survival") {
      if (this.player.level < cost.levels || this.inventory.count("amber_shard") < cost.shards) {
        this.chat(`Honing ${item.name} takes ${cost.levels} levels and ${cost.shards} amber shard${cost.shards === 1 ? "" : "s"}`);
        this.emit("hone-refused", "cost");
        return;
      }
      this.player.level -= cost.levels;
      this.player.xp = Math.min(this.player.xp, xpForLevel(this.player.level) - 1);
      this.inventory.remove("amber_shard", cost.shards);
    }
    this.inventory.set(this.selectedSlot, stack(slot.key, slot.count, withGrade(slot.damage, grade + 1)));
    this.renderer?.emitDebris(vec3(target.x + 0.5, target.y + 1.05, target.z + 0.5), 0xf6bd55, 16, tick);
    this.dirtySinceSave = true;
    this.chat(`${item.name} is now ${GRADE_NAMES[grade + 1]!.toLowerCase()}`);
    this.pendingObtained.add("*honed");
    this.emit("honed", slot.key, grade + 1);
  }

  // --- Angling -----------------------------------------------------------------------

  private cast(): void {
    const eye = this.eyePosition();
    const direction = this.viewDirection();
    this.bobber = { position: vec3(eye.x + direction.x * 0.5, eye.y - 0.1 + direction.y * 0.5, eye.z + direction.z * 0.5), velocity: vec3(direction.x * 12, direction.y * 12 + 3, direction.z * 12), state: "flying", wait: 0, bite: 0 };
    this.swing = 1;
    this.emit("rod-cast", PLAYER_ID);
  }

  private reel(tick: number): void {
    const bobber = this.bobber;
    if (bobber === null) return;
    this.bobber = null;
    this.swing = 1;
    if (bobber.state !== "floating" || bobber.bite === 0) { this.emit("rod-reeled", bobber.state); return; }
    const roll = hash3(tick, this.stats.crafted + this.stats.mined, 21, this.world.seed);
    // Now and then what comes up is a bottle somebody stopped with a note in it.
    const bottle = hash3(tick, this.stats.crafted + this.stats.mined, 23, this.world.seed) < NOTE_CHANCE;
    const [, key, min, max] = bottle ? [0, "bottled_note", 1, 1] as const : CATCHES.find(([bound]) => roll < bound) ?? CATCHES[0]!;
    const count = min + Math.floor(hash3(tick, 22, 0, this.world.seed) * (max - min + 1));
    // The catch arcs from the float to the wayfarer's hands.
    const player = this.player.position;
    const dx = player.x - bobber.position.x; const dz = player.z - bobber.position.z;
    const flight = 0.8 + Math.hypot(dx, dz) * 0.05;
    this.items.push({ id: this.nextEntityId++, key, count, damage: 0, position: vec3(bobber.position.x, bobber.position.y + 0.3, bobber.position.z), velocity: vec3(dx / flight, (player.y + 1 - bobber.position.y) / flight + TUNING.gravity * flight * 0.5, dz / flight), age: 0, pickupDelay: 10 });
    this.spawnOrbs(1 + Math.floor(roll * 3), vec3(player.x, player.y + 0.6, player.z), tick);
    if (this.mode === "survival") this.inventory.set(this.selectedSlot, wearTool(this.heldStack()));
    this.renderer?.emitDebris(bobber.position, 0xbfe6f2, 10, tick);
    this.dirtySinceSave = true;
    this.pendingObtained.add("*catch");
    this.emit("rod-catch", key, count);
  }

  private stepBobber(tick: number): void {
    const bobber = this.bobber;
    if (bobber === null) return;
    const player = this.player.position;
    const { x, y, z } = bobber.position;
    // Putting the rod away, or wandering off, brings the line in.
    if (this.heldStack()?.key !== "angling_rod" || this.phase !== "playing" || Math.hypot(x - player.x, y - player.y, z - player.z) > 30) { this.bobber = null; this.emit("rod-reeled", "away"); return; }
    const world = this.world;
    if (bobber.state === "snagged") return;
    if (bobber.state === "flying") {
      const velocity = vec3(bobber.velocity.x * 0.992, bobber.velocity.y - TUNING.gravity * DT * 0.8, bobber.velocity.z * 0.992);
      const next = vec3(x + velocity.x * DT, y + velocity.y * DT, z + velocity.z * DT);
      if (world.isSolid(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z))) { bobber.state = "snagged"; bobber.velocity = vec3(0, 0, 0); this.emit("rod-snagged", PLAYER_ID); return; }
      bobber.position = next;
      bobber.velocity = velocity;
      if (blockById(world.get(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z))).fluid === "water" && world.submerged(next.x, next.y, next.z)) {
        bobber.state = "floating";
        bobber.velocity = vec3(0, 0, 0);
        // A honed rod draws a bite sooner.
        bobber.wait = Math.floor((150 + Math.floor(hash3(tick, Math.floor(next.x), Math.floor(next.z), this.world.seed + 23) * 420)) * (1 - gradeOf(this.heldStack()?.damage ?? 0) * 0.15));
        this.renderer?.emitDebris(next, 0xbfe6f2, 8, tick);
        this.emit("rod-splash", PLAYER_ID);
      }
      return;
    }
    // Afloat: ride the surface of this column, dipping under while a catch is on.
    const bx = Math.floor(x); const bz = Math.floor(z);
    let by = Math.floor(y);
    if (blockById(world.get(bx, by, bz)).fluid !== "water") by -= 1;
    if (blockById(world.get(bx, by, bz)).fluid !== "water") { bobber.state = "flying"; bobber.bite = 0; return; }
    while (blockById(world.get(bx, by + 1, bz)).fluid === "water") by += 1;
    const surface = by + fluidHeight(blockById(world.get(bx, by, bz)));
    bobber.position = vec3(x, y + (surface - 0.06 - (bobber.bite > 0 ? 0.24 : 0) - y) * 0.3, z);
    if (bobber.bite > 0) {
      bobber.bite -= 1;
      if (bobber.bite === 0) { bobber.wait = 120 + Math.floor(hash3(tick, bx, bz, this.world.seed + 24) * 360); this.emit("rod-missed", PLAYER_ID); }
      return;
    }
    // Finlets schooling close by bring a bite on sooner.
    bobber.wait -= this.mobs.some((mob) => mob.kind === "finlet" && mob.health > 0 && Math.abs(mob.position.x - x) < 6 && Math.abs(mob.position.z - z) < 6) ? 2 : 1;
    if (bobber.wait <= 0) {
      bobber.bite = 50;
      this.renderer?.emitDebris(vec3(x, surface, z), 0xbfe6f2, 6, tick);
      this.emit("rod-bite", PLAYER_ID);
    }
  }

  /** Boulders arc under gravity and burst on the first thing they meet, striking the wayfarer if close by. */
  private stepBoulders(tick: number): void {
    if (this.boulders.length === 0) return;
    const player = this.player;
    const survivors: Boulder[] = [];
    for (const boulder of this.boulders) {
      boulder.age += 1;
      const vy = boulder.velocity.y - TUNING.gravity * DT;
      const next = vec3(boulder.position.x + boulder.velocity.x * DT, boulder.position.y + vy * DT, boulder.position.z + boulder.velocity.z * DT);
      const landed = this.world.isSolid(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z)) || next.y < 0 || boulder.age > 360;
      const struck = this.phase === "playing" && next.x > player.position.x - TUNING.halfWidth - 0.3 && next.x < player.position.x + TUNING.halfWidth + 0.3 && next.y > player.position.y - 0.3 && next.y < player.position.y + TUNING.height + 0.3 && next.z > player.position.z - TUNING.halfWidth - 0.3 && next.z < player.position.z + TUNING.halfWidth + 0.3;
      if (!landed && !struck) { boulder.position = next; boulder.velocity = vec3(boulder.velocity.x, vy, boulder.velocity.z); survivors.push(boulder); continue; }
      const gap = Math.hypot(player.position.x - next.x, player.position.y + 0.9 - next.y, player.position.z - next.z);
      let dealt = 0;
      if (this.phase === "playing" && this.mode !== "creative" && (struck || gap < 2.2)) {
        dealt = struck ? 7 : 4;
        // A buckler takes the worst of a thrown stone, not all of it.
        if (this.turnBlow(player.position.x - boulder.velocity.x, player.position.z - boulder.velocity.z, dealt, "boulder")) dealt = Math.ceil(dealt * 0.3);
        this.hurt(dealt, "boulder", 20);
        const push = Math.max(0.1, Math.hypot(boulder.velocity.x, boulder.velocity.z));
        player.velocity = vec3(player.velocity.x + boulder.velocity.x / push * 5, Math.max(player.velocity.y, 4.5), player.velocity.z + boulder.velocity.z / push * 5);
        player.grounded = false;
      }
      this.renderer?.emitDebris(boulder.position, 0x454b57, 28, tick);
      this.emit("boulder-burst", `${Math.floor(next.x)},${Math.floor(next.y)},${Math.floor(next.z)}`, dealt);
    }
    this.boulders = survivors;
  }

  /** The roused creature nearest the wayfarer, for the bar across the top of the view; a daystar catching borrows the same bar. */
  private bossView(): Readonly<{ id: number; name: string; health: number; maxHealth: number }> | null {
    const star = this.kindling;
    if (star !== null && Math.hypot(star.x + 0.5 - this.player.position.x, star.y - this.player.position.y, star.z + 0.5 - this.player.position.z) < 56) return Object.freeze({ id: 0, name: "The daystar kindles", health: star.ticks, maxHealth: KINDLE_TICKS });
    let nearest: Mob | null = null;
    let best = 56;
    for (const mob of this.mobs) {
      if (!MOB_DEFINITIONS[mob.kind].boss || mob.deadTicks > 0) continue;
      const gap = Math.hypot(mob.position.x - this.player.position.x, mob.position.y - this.player.position.y, mob.position.z - this.player.position.z);
      if (gap < best) { best = gap; nearest = mob; }
    }
    return nearest === null ? null : Object.freeze({ id: nearest.id, name: MOB_DEFINITIONS[nearest.kind].name, health: Math.max(0, nearest.health), maxHealth: MOB_DEFINITIONS[nearest.kind].maxHealth });
  }

  /** Why a daystar here would not catch, or null if it would. */
  private kindleBar(x: number, y: number, z: number): string | null {
    if (realmAt(z) !== "gloam") return "A daystar answers only the Gloam's dusk";
    if (this.daybreak !== null) return "The Gloam already has its morning";
    if (this.world.get(x, y - 1, z) !== GLOWSTONE) return "A daystar wants a lumen block under it";
    for (let up = y + 1; up < HEIGHT; up += 1) if (this.world.get(x, up, z) !== AIR) return "A daystar wants open sky over it";
    // Eight columns three blocks out: it has to stand well clear of all of them.
    for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [3, -3], [-3, 3], [-3, -3]] as const) {
      if (this.world.isLoaded(x + dx, z + dz) && this.world.heightAt(x + dx, z + dz) > y - KINDLE_CLEAR) return "A daystar must stand high: eight blocks clear of everything around it";
    }
    return null;
  }

  /** Touches amber to a daystar: if it stands where the whole Gloam can see it, it catches. */
  private kindle(x: number, y: number, z: number, tick: number): void {
    if (this.world.get(x, y, z) !== DAYSTAR) return;
    if (this.kindling !== null && this.kindling.x === x && this.kindling.y === y && this.kindling.z === z) return;
    this.swing = 1;
    const bar = this.kindleBar(x, y, z);
    if (bar !== null) { this.chat(bar); this.emit("daystar-cold", `${x},${y},${z}`); return; }
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.kindling = { x, y, z, ticks: 0 };
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.9, z + 0.5), 0xffd66a, 20, tick);
    this.chat(this.peaceful || this.mode === "creative" ? "The daystar catches. Stay by it" : "The daystar catches. Stay by it: the dusk will not go quietly");
    this.emit("daystar-kindled", `${x},${y},${z}`);
  }

  /** A catching daystar gains while the wayfarer keeps near and loses when they do not; kindled, it holds the Gloam's morning for as long as it stands. */
  private stepDaybreak(tick: number): void {
    const star = this.kindling;
    if (star !== null) {
      const at = this.player.position;
      const near = this.phase === "playing" && Math.hypot(star.x + 0.5 - at.x, star.y - at.y, star.z + 0.5 - at.z) <= KINDLE_REACH;
      if (this.world.isLoaded(star.x, star.z) && this.world.get(star.x, star.y, star.z) !== DAYSTAR) { this.kindling = null; this.emit("daystar-guttered", `${star.x},${star.y},${star.z}`); }
      else {
        star.ticks += near ? 1 : -KINDLE_LOSS;
        if (star.ticks < 0) {
          this.kindling = null;
          this.chat("The daystar gutters out");
          this.emit("daystar-guttered", `${star.x},${star.y},${star.z}`);
        } else if (star.ticks >= KINDLE_TICKS) {
          this.kindling = null;
          this.world.set(star.x, star.y, star.z, DAYSTAR_LIT);
          this.daybreak = vec3(star.x, star.y, star.z);
          this.dirtySinceSave = true;
          // What is left of the gale has nothing to stay for.
          for (const mob of this.mobs) if (mob.kind === "squall") { mob.passes = SQUALL_PASSES; mob.swell = 0; }
          this.renderer?.emitDebris(vec3(star.x + 0.5, star.y + 0.9, star.z + 0.5), 0xfff3c0, 48, tick);
          this.pendingObtained.add("*daybreak");
          this.chat("Morning comes to the Gloam");
          this.tell("Brought the Gloam its morning");
          this.emit("daybreak", `${star.x},${star.y},${star.z}`);
        } else {
          if (tick % 8 === 0) this.renderer?.emitDebris(vec3(star.x + 0.5, star.y + 1, star.z + 0.5), tick % 16 === 0 ? 0xffd66a : 0xfff3c0, 2, tick);
          if (near && star.ticks % 240 === 0) this.emit("daystar-swell", `${star.x},${star.y},${star.z}`, Math.round(star.ticks / KINDLE_TICKS * 100));
        }
      }
    }
    const lit = this.daybreak;
    if (lit !== null && this.world.isLoaded(lit.x, lit.z) && this.world.get(lit.x, lit.y, lit.z) !== DAYSTAR_LIT) {
      this.daybreak = null;
      this.dirtySinceSave = true;
      this.chat("The dusk settles back over the Gloam");
      this.emit("dusk-returned", `${lit.x},${lit.y},${lit.z}`);
    }
    // The sky follows: a daystar catching pales it a little, a kindled one brings it all the way round.
    const wanted = this.daybreak !== null ? 1 : this.kindling !== null ? 0.3 * this.kindling.ticks / KINDLE_TICKS : 0;
    this.dawn += Math.max(-1 / 480, Math.min(1 / 480, wanted - this.dawn));
  }

  /** Feeds amber to a wake idol: the idol cracks apart and a stonewake stands where it was. */
  private rouse(x: number, y: number, z: number, tick: number, fed = true): void {
    if (this.world.get(x, y, z) !== WAKE_IDOL) return;
    if (fed && this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.world.set(x, y, z, AIR);
    const mob = createMob(this.nextEntityId++, "stonewake", vec3(x + 0.5, y, z + 0.5));
    mob.kept = true;
    mob.yaw = Math.atan2(-(this.player.position.x - mob.position.x), -(this.player.position.z - mob.position.z));
    mob.attackCooldown = 80;
    this.mobs.push(mob);
    this.swing = 1;
    this.dirtySinceSave = true;
    this.pendingObtained.add("*roused");
    this.renderer?.emitDebris(vec3(x + 0.5, y + 0.6, z + 0.5), 0xf6a531, 50, tick);
    this.emit("wake-roused", String(mob.id));
    this.updateTarget();
  }

  /**
   * Sets a skyflare off from the hand: it climbs the way the wayfarer looks, leaning well toward the sky whatever
   * that way is, and bursts at the top of its climb or against whatever it meets first. A wet fuse does not take.
   */
  private sendSkyflare(key: string, tick: number): void {
    const eye = this.eyePosition();
    if (this.player.eyeInWater || this.world.definition(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z)).fluid === "water") { this.emit("skyflare-damp", key); return; }
    if (this.flares.length >= 32) return;
    if (this.mode === "survival" && this.inventory.take(this.selectedSlot, 1) <= 0) return;
    const yaw = this.player.yaw; const pitch = this.player.pitch;
    let dx = -Math.sin(yaw) * Math.cos(pitch) * 0.5; let dy = Math.sin(pitch) * 0.5 + 1; let dz = -Math.cos(yaw) * Math.cos(pitch) * 0.5;
    const length = Math.hypot(dx, dy, dz);
    dx /= length; dy = Math.max(0.45, dy / length); dz /= length;
    this.flares.push({ x: eye.x + dx * 0.5, y: eye.y + dy * 0.5, z: eye.z + dz * 0.5, vx: dx * FLARE_SPEED, vy: dy * FLARE_SPEED, vz: dz * FLARE_SPEED, ticks: FLARE_CLIMB_TICKS + Math.floor(hash3(tick, this.selectedSlot, 5, 61) * 14), colour: SKYFLARE_COLOURS.get(key)!, seed: (tick * 2654435761) >>> 0 });
    this.swing = 1;
    this.pendingObtained.add("*skyflare");
    this.emit("skyflare-lit", key);
  }

  /** Carries every skyflare up a tick, trailing sparks, and bursts those whose climb is done or cut short. */
  private stepFlares(tick: number): void {
    if (this.flares.length === 0) return;
    const spent: Flare[] = [];
    for (const flare of this.flares) {
      const nx = flare.x + flare.vx * DT; const ny = flare.y + flare.vy * DT; const nz = flare.z + flare.vz * DT;
      const into = this.world.definition(Math.floor(nx), Math.floor(ny), Math.floor(nz));
      flare.ticks -= 1;
      if (into.solid || into.fluid !== undefined && into.liquid || ny >= HEIGHT + 24 || flare.ticks <= 0) { spent.push(flare); continue; }
      flare.x = nx; flare.y = ny; flare.z = nz;
      flare.vy -= FLARE_DRAG * DT;
      if (tick % 2 === 0) this.renderer?.emitSparks(vec3(flare.x, flare.y, flare.z), 0xffc878, 1, (flare.seed + flare.ticks) >>> 0, true);
    }
    if (spent.length === 0) return;
    this.flares = this.flares.filter((flare) => !spent.includes(flare));
    for (const flare of spent) {
      const at = vec3(flare.x, flare.y, flare.z);
      // Three in ten burst with a pale heart, and three more throw a second, lighter ring.
      const style = hash3(flare.seed & 0xffff, flare.ticks, 9, 67);
      this.renderer?.emitSparks(at, flare.colour, 96, flare.seed, false);
      if (style < 0.3) this.renderer?.emitSparks(at, 0xfff3d6, 30, flare.seed + 1, false, 0.45);
      else if (style < 0.6) this.renderer?.emitSparks(at, tintToward(flare.colour, 0xffffff, 0.55), 48, flare.seed + 2, false, 1.35);
      const p = this.player.position;
      this.emit("skyflare-burst", `${flare.colour}`, Math.round(Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z)));
    }
  }

  /** The hearthstone carries its holder back to camp, then lies cold for a while. */
  private hearthReturn(tick: number): void {
    if (this.hearthTicks > 0) { this.emit("hearth-cold", "hearthstone", Math.ceil(this.hearthTicks / 60)); this.chat(`The hearthstone is still cold (${Math.ceil(this.hearthTicks / 60)}s)`); return; }
    const from = this.player.position;
    this.riding = null; this.mounted = null; this.aboard = null;
    this.bobber = null;
    this.player.position = this.spawn;
    this.player.velocity = vec3(0, 0, 0);
    this.player.fallStart = this.spawn.y;
    this.hearthTicks = 1800;
    this.swing = 1;
    this.renderer?.emitDebris(vec3(from.x, from.y + 1, from.z), 0xffd98a, 30, tick);
    this.renderer?.emitDebris(vec3(this.spawn.x, this.spawn.y + 1, this.spawn.z), 0xffd98a, 30, tick);
    this.emit("hearth-return", "hearthstone");
  }

  private stepQuills(tick: number): void {
    const player = this.player;
    const survivors: Quill[] = [];
    for (const quill of this.quills) {
      quill.age += 1;
      if (quill.age > 60 * (quill.mine ? 90 : 20)) continue;
      if (quill.stuck) {
        // The wayfarer's own quills wait where they landed to be gathered up again.
        if (quill.mine && this.phase === "playing" && quill.age > 30 && Math.hypot(quill.position.x - player.position.x, quill.position.y - player.position.y - 0.8, quill.position.z - player.position.z) < 1.4 && this.inventory.add("quill", 1, HOTBAR) === 0) { this.emit("item-collected", "quill", 1); continue; }
        survivors.push(quill);
        continue;
      }
      if (quill.mine) { if (this.flyQuill(quill, tick)) survivors.push(quill); continue; }
      const vy = quill.velocity.y - TUNING.gravity * 0.6 * DT;
      const next = vec3(quill.position.x + quill.velocity.x * DT, quill.position.y + vy * DT, quill.position.z + quill.velocity.z * DT);
      if (this.world.isSolid(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z))) { quill.stuck = true; quill.velocity = vec3(0, 0, 0); this.emit("quill-hit", "block"); survivors.push(quill); continue; }
      const hitsPlayer = this.phase === "playing" && this.mode !== "creative" && next.x > player.position.x - TUNING.halfWidth && next.x < player.position.x + TUNING.halfWidth && next.y > player.position.y && next.y < player.position.y + TUNING.height && next.z > player.position.z - TUNING.halfWidth && next.z < player.position.z + TUNING.halfWidth;
      if (hitsPlayer) {
        if (this.turnBlow(player.position.x - quill.velocity.x, player.position.z - quill.velocity.z, 2, "quill")) { this.emit("quill-hit", "buckler"); continue; }
        this.hurt(2, "quill", 20);
        const push = Math.max(0.1, Math.hypot(quill.velocity.x, quill.velocity.z));
        player.velocity = vec3(player.velocity.x + quill.velocity.x / push * 4, Math.max(player.velocity.y, 3), player.velocity.z + quill.velocity.z / push * 4);
        this.emit("quill-hit", PLAYER_ID, 2);
        continue;
      }
      quill.position = next;
      quill.velocity = vec3(quill.velocity.x * 0.995, vy, quill.velocity.z * 0.995);
      survivors.push(quill);
    }
    this.quills = survivors;
    void tick;
  }

  private explode(x: number, y: number, z: number, radius: number, tick: number): void {
    const r = Math.ceil(radius);
    for (let dx = -r; dx <= r; dx += 1) for (let dy = -r; dy <= r; dy += 1) for (let dz = -r; dz <= r; dz += 1) {
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance > radius - hash3(dx, dy, dz, tick) * 0.6) continue;
      const bx = Math.floor(x) + dx; const by = Math.floor(y) + dy; const bz = Math.floor(z) + dz;
      const id = this.world.get(bx, by, bz);
      if (id === AIR || id === BEDROCK || id === OBSIDIAN || blockById(id).liquid) continue;
      // A keg caught in a blast goes up a moment later rather than being swept away.
      if (id === SPOREKEG) { this.prime(bx, by, bz, 8 + Math.floor(hash3(bx, by, bz, tick) * 20)); continue; }
      const definition = blockById(id);
      // What a chest or furnace held is thrown clear rather than lost with it.
      this.spill(bx, by, bz, id, tick);
      this.world.set(bx, by, bz, AIR);
      if (LOGS.has(id)) this.watchLeaves(bx, by, bz, tick);
      if (definition.drop !== null && hash3(bx, by, bz, tick + 1) < 0.3) this.spawnItem(definition.drop.key, 1, 0, vec3(bx + 0.5, by + 0.5, bz + 0.5), 0, 0.5);
    }
    const dx = this.player.position.x - x; const dy = this.player.position.y + 0.9 - y; const dz = this.player.position.z - z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance < radius * 2) { const blast = Math.round((1 - distance / (radius * 2)) * 24); const damage = blast > 0 && this.turnBlow(x, z, blast, "explosion") ? Math.ceil(blast * 0.4) : blast; this.hurt(damage, "explosion", 10); const push = 10 * (1 - distance / (radius * 2)); this.player.velocity = vec3(this.player.velocity.x + dx / Math.max(0.1, distance) * push, this.player.velocity.y + 5, this.player.velocity.z + dz / Math.max(0.1, distance) * push); }
    for (const mob of this.mobs) { const mdx = mob.position.x - x; const mdz = mob.position.z - z; if (Math.hypot(mdx, mob.position.y - y, mdz) < radius * 2) damageMob(mob, 12, x, z, 1); }
    this.explosions.push(vec3(x, y, z));
    this.renderer?.emitDebris(vec3(x, y, z), 0x777777, 80, tick);
    this.dirtySinceSave = true;
    this.emit("explosion", `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`, radius);
  }

  /** Splits experience into motes that drift toward the player and are collected on contact. */
  private spawnOrbs(amount: number, origin: Vec3, tick: number): void {
    let remaining = amount;
    let index = 0;
    while (remaining > 0 && index < 8) {
      const value = remaining >= 7 ? 7 : remaining >= 3 ? 3 : 1;
      remaining -= value;
      const angle = hash3(tick, index, 21, this.world.seed) * Math.PI * 2;
      this.orbs.push({ id: this.nextEntityId++, position: origin, velocity: vec3(Math.cos(angle) * 1.5, 3, Math.sin(angle) * 1.5), value, age: 0 });
      index += 1;
    }
    if (this.orbs.length > 96) this.orbs.splice(0, this.orbs.length - 96);
  }

  private stepOrbs(): void {
    const player = this.player;
    const survivors: XpOrb[] = [];
    for (const orb of this.orbs) {
      orb.age += 1;
      if (orb.age > 60 * 60 * 5) continue;
      const dx = player.position.x - orb.position.x;
      const dy = player.position.y + 0.9 - orb.position.y;
      const dz = player.position.z - orb.position.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance < 1 && orb.age > 10 && this.phase === "playing") { this.addXp(orb.value); continue; }
      let vx = orb.velocity.x * 0.9;
      let vy = orb.velocity.y - 12 * DT;
      let vz = orb.velocity.z * 0.9;
      if (distance < 8) { const pull = (1 - distance / 8) * 40 * DT; vx += dx / distance * pull * 6; vy += dy / distance * pull * 6; vz += dz / distance * pull * 6; }
      const resolved = moveWithCollision(this.world, orb.position, 0.12, 0.25, vx * DT, vy * DT, vz * DT);
      orb.position = resolved.position;
      orb.velocity = vec3(resolved.hitX ? 0 : vx, resolved.hitY ? 0 : vy, resolved.hitZ ? 0 : vz);
      survivors.push(orb);
    }
    this.orbs = survivors;
  }

  private addXp(amount: number): void {
    const player = this.player;
    player.xp += amount;
    while (player.xp >= xpForLevel(player.level)) { player.xp -= xpForLevel(player.level); player.level += 1; this.emit("level-up", PLAYER_ID, player.level); }
    this.emit("xp", PLAYER_ID, amount);
  }

  private daylight(): number {
    // The Gloam keeps its own unending dusk, whatever the hour in the waking world.
    if (realmAt(this.player.position.z) === "gloam") return GLOAM_DAYLIGHT + (GLOAM_MORNING - GLOAM_DAYLIGHT) * this.dawn;
    const theta = (this.timeTicks / DAY_TICKS - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(theta);
    const t = Math.max(0, Math.min(1, (sunHeight + 0.14) / 0.38));
    return t * t * (3 - 2 * t);
  }

  // --- Furnaces --------------------------------------------------------------------------

  // --- Milestones ----------------------------------------------------------------------------

  private readonly toastQueue: Array<Readonly<{ title: string; description: string; item: string; label: string }>> = [];
  /** Item keys obtained since the last milestone check; UI clicks emit between ticks, so events alone are not enough. */
  private readonly pendingObtained = new Set<string>();

  private stepMilestones(tick: number): void {
    if (this.toast !== null && tick >= this.toast.until) this.toast = null;
    if (this.toast === null && this.toastQueue.length > 0) { const next = this.toastQueue.shift()!; this.toast = Object.freeze({ ...next, until: tick + 60 * 5 }); }
    // Obtaining events award immediately; the periodic inventory scan catches anything else (loaded saves, drops).
    const obtained = new Set(this.pendingObtained);
    this.pendingObtained.clear();
    const scan = tick % 20 === 0;
    for (const milestone of MILESTONES) {
      if (this.unlocked.has(milestone.id)) continue;
      const done = milestone.item === "*ate" ? this.stats.eaten > 0
        : milestone.item === "*kill" ? this.stats.kills > 0
        : obtained.has(milestone.item) || (scan && this.inventory.count(milestone.item) > 0);
      if (!done) continue;
      this.unlocked.add(milestone.id);
      this.toastQueue.push(Object.freeze({ title: milestone.title, description: milestone.description, item: milestone.icon ?? milestone.item, label: "Milestone" }));
      this.tell(`Reached ${milestone.title}`);
      this.emit("milestone", milestone.id);
    }
    if (scan) { this.stepDiscovery(); this.stepCharted(); }
  }

  /** Coming within sight of a landmark for the first time names it and pays a little lore. */
  /**
   * The compass ribbon's marks, refreshed a few times a second: camp, the place of the last fall (until
   * the wayfarer returns to it), and the five nearest landmarks already discovered.
   */
  private currentWaymarks(): readonly Waymark[] {
    if (this.waymarkTick >= 0 && this.tick - this.waymarkTick < 20) return this.waymarks;
    this.waymarkTick = this.tick;
    const position = this.player.position;
    // Each realm shows its own marks: in the Gloam, camp gives way to the pool that leads home.
    const gloam = realmAt(position.z) === "gloam";
    const marks: Waymark[] = !gloam ? [{ id: "camp", kind: "camp", name: "Camp", icon: "bed", x: this.spawn.x, z: this.spawn.z }] : this.wayBack === null ? [] : [{ id: "pool", kind: "camp", name: "Stillpool", icon: "wellstone", x: this.wayBack.x + 0.5, z: this.wayBack.z + 0.5 }];
    if (this.lastFall !== null && this.phase === "playing" && Math.hypot(this.lastFall.x - position.x, this.lastFall.z - position.z) < 3 && Math.abs(this.lastFall.y - position.y) < 6) { this.lastFall = null; this.dirtySinceSave = true; }
    if (this.lastFall !== null && (realmAt(this.lastFall.z) === "gloam") === gloam) marks.push({ id: "fall", kind: "fall", name: "Where you fell", icon: "", x: this.lastFall.x, z: this.lastFall.z });
    const found: { mark: Waymark; distance: number }[] = [];
    for (const key of this.discovered) {
      const [cellX, cellZ] = key.split(",").map(Number);
      const structure = Number.isSafeInteger(cellX) && Number.isSafeInteger(cellZ) ? this.world.generator.structureInCell(cellX!, cellZ!) : null;
      if (structure === null || (realmAt(structure.z) === "gloam") !== gloam) continue;
      const distance = Math.hypot(structure.x + 0.5 - position.x, structure.z + 0.5 - position.z);
      if (distance < 640) found.push({ mark: { id: key, kind: structure.kind, name: structure.name, icon: LANDMARK_ICON[structure.kind], x: structure.x + 0.5, z: structure.z + 0.5 }, distance });
    }
    found.sort((a, b) => a.distance - b.distance);
    for (const entry of found.slice(0, 5)) marks.push(entry.mark);
    // And the three nearest places a note has told of, under the note's own mark and no name but what it said.
    const told: { mark: Waymark; distance: number }[] = [];
    for (const key of this.rumoured) {
      const [cellX, cellZ] = key.split(",").map(Number);
      const structure = Number.isSafeInteger(cellX) && Number.isSafeInteger(cellZ) ? this.world.generator.structureInCell(cellX!, cellZ!) : null;
      if (structure === null || (realmAt(structure.z) === "gloam") !== gloam) continue;
      const said = LANDMARK_RUMOUR[structure.kind];
      told.push({ mark: { id: `rumour:${key}`, kind: "rumour", name: `Told of: ${said}`, icon: "bottled_note", x: structure.x + 0.5, z: structure.z + 0.5 }, distance: Math.hypot(structure.x + 0.5 - position.x, structure.z + 0.5 - position.z) });
    }
    told.sort((a, b) => a.distance - b.distance);
    for (const entry of told.slice(0, 3)) marks.push(entry.mark);
    // And the wayfarer's own: the nearest few signposts written to be marked.
    const own: { mark: Waymark; distance: number }[] = [];
    for (const [key, sign] of this.signs) {
      if (sign.mark !== true || (realmAt(sign.z) === "gloam") !== gloam) continue;
      own.push({ mark: { id: `sign:${key}`, kind: "sign", name: signMarkName(sign.lines), icon: "signpost", x: sign.x + 0.5, z: sign.z + 0.5 }, distance: Math.hypot(sign.x + 0.5 - position.x, sign.z + 0.5 - position.z) });
    }
    own.sort((a, b) => a.distance - b.distance);
    for (const entry of own.slice(0, SIGN_MARKS)) marks.push(entry.mark);
    // The heading is ringed, and carried on the ribbon however far off it lies; coming up to it lets it go.
    const bound = this.headingPlace();
    if (bound !== null && bound.gloam === gloam) {
      if (this.phase === "playing" && Math.hypot(bound.x - position.x, bound.z - position.z) < HEADING_REACH) {
        this.chat(bound.rumour ? "You have come to the place the note told of" : `You have come to ${bound.name}`);
        this.emit("heading-reached", bound.id, 0);
        this.heading = null;
        this.dirtySinceSave = true;
      } else {
        const at = marks.findIndex((mark) => mark.id === bound.id);
        if (at >= 0) marks[at] = { ...marks[at]!, heading: true };
        else marks.push({ id: bound.id, kind: bound.rumour ? "rumour" : bound.kind, name: bound.name, icon: bound.icon, x: bound.x, z: bound.z, heading: true });
      }
    }
    this.waymarks = Object.freeze(marks.map((mark) => Object.freeze(mark)));
    return this.waymarks;
  }

  /**
   * Reading a bottled note: it tells of the nearest landmark of this realm the wayfarer has neither seen nor been
   * told of — what it is, how far and which way — and that place is marked on the compass ribbon until it is found.
   * A note with nothing new to tell is kept.
   */
  private readNote(): void {
    const position = this.player.position;
    const gloam = realmAt(position.z) === "gloam";
    const cellX = Math.floor(position.x / STRUCTURE_CELL);
    const cellZ = Math.floor(position.z / STRUCTURE_CELL);
    let best: Structure | null = null;
    let bestDistance = Infinity;
    for (let dz = -NOTE_REACH; dz <= NOTE_REACH; dz += 1) for (let dx = -NOTE_REACH; dx <= NOTE_REACH; dx += 1) {
      const structure = this.world.generator.structureInCell(cellX + dx, cellZ + dz);
      if (structure === null || (realmAt(structure.z) === "gloam") !== gloam) continue;
      const key = `${structure.cellX},${structure.cellZ}`;
      if (this.discovered.has(key) || this.rumoured.has(key)) continue;
      const distance = Math.hypot(structure.x + 0.5 - position.x, structure.z + 0.5 - position.z);
      if (distance < bestDistance) { best = structure; bestDistance = distance; }
    }
    this.swing = 1;
    if (best === null) { this.emit("note-read", "", 0); this.chat("The note tells of nowhere you have not been or heard of"); return; }
    this.rumoured.add(`${best.cellX},${best.cellZ}`);
    this.pendingObtained.add("*note");
    this.waymarkTick = -1;
    this.dirtySinceSave = true;
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    const bearing = bearingOf(best.x + 0.5 - position.x, best.z + 0.5 - position.z);
    const paces = Math.max(10, Math.round(bestDistance / 10) * 10);
    this.chat(`The note tells of ${LANDMARK_RUMOUR[best.kind]}, some ${paces} paces to the ${bearing}`);
    this.tell(`Read a note that told of ${LANDMARK_RUMOUR[best.kind]}`);
    this.emit("note-read", best.kind, paces);
  }

  /** Takes the land round the wayfarer into the chart whenever they have crossed into another chunk. */
  private stepCharted(): void {
    const cx = Math.floor(this.player.position.x / CHUNK); const cz = Math.floor(this.player.position.z / CHUNK);
    const from = `${cx},${cz}`;
    if (from === this.walkedFrom) return;
    this.walkedFrom = from;
    for (let dz = -CHART_REACH; dz <= CHART_REACH; dz += 1) for (let dx = -CHART_REACH; dx <= CHART_REACH; dx += 1) {
      const key = `${cx + dx},${cz + dz}`;
      if (this.walked.has(key) || this.walked.size >= CHARTED_MOST) continue;
      this.walked.add(key);
      this.dirtySinceSave = true;
    }
    if (this.walked.size >= CHARTED_AFIELD && !this.unlocked.has("afield")) this.pendingObtained.add("*afield");
  }

  charted(): ReadonlySet<string> { return this.walked; }

  chronicle(): readonly DayNote[] { return this.days; }

  /** Sets a line down in the chronicle under today; a thing already told today is not told twice, and the oldest lines give way. */
  private tell(text: string): void {
    const day = this.day();
    const line = text.length > CHRONICLE_LINE ? `${text.slice(0, CHRONICLE_LINE - 1)}…` : text;
    if (this.days.some((note) => note.day === day && note.text === line)) return;
    this.days.push(Object.freeze({ day, text: line }));
    if (this.days.length > CHRONICLE_MOST) this.days.splice(0, this.days.length - CHRONICLE_MOST);
    this.dirtySinceSave = true;
  }

  /** The place the heading names, as it stands now: a place told of keeps the heading once it is found. */
  private headingPlace(): Place | null {
    if (this.heading === null) return null;
    const places = this.places();
    let place = places.find((entry) => entry.id === this.heading);
    if (place === undefined && this.heading.startsWith("rumour:")) {
      const found = this.heading.slice("rumour:".length);
      place = places.find((entry) => entry.id === found);
      if (place !== undefined) this.heading = found;
    }
    if (place === undefined) { this.heading = null; return null; }
    return place;
  }

  setHeading(id: string | null): boolean {
    if (this.isDisposed || id === this.heading) return false;
    if (id !== null && !this.places().some((place) => place.id === id)) return false;
    this.heading = id;
    this.waymarkTick = -1;
    this.dirtySinceSave = true;
    this.emit(id === null ? "heading-dropped" : "heading-set", id ?? "", 0);
    this.publishFrame();
    return true;
  }

  private stepDiscovery(): void {
    const position = this.player.position;
    const structure = this.world.structureAt(position.x, position.z);
    if (structure === null) return;
    const key = `${structure.cellX},${structure.cellZ}`;
    if (this.discovered.has(key)) return;
    const reach = structure.radius + 6;
    // What lies on the sea bed is made out from a skiff overhead.
    if (Math.abs(position.x - structure.x - 0.5) > reach || Math.abs(position.z - structure.z - 0.5) > reach || Math.abs(position.y - structure.y) > (structure.kind === "barge" ? 28 : 12)) return;
    this.discovered.add(key);
    if (this.rumoured.delete(key)) this.pendingObtained.add("*told");
    this.waymarkTick = -1;
    this.dirtySinceSave = true;
    this.toastQueue.push(Object.freeze({ title: structure.name, description: "", item: LANDMARK_ICON[structure.kind], label: "Discovered" }));
    if (this.mode === "survival") this.addXp(6);
    if (structure.kind === "camp" || structure.kind === "hut") this.postPeddler(structure);
    if (structure.kind === "hamlet") {
      // Two peddlers keep the hamlet, and its signpost bids the wayfarer welcome by name.
      this.postPeddler(structure, 2); this.postPeddler(structure, 5);
      // The post stands on whatever the ground does there, so look for it up and down its column.
      const sx = structure.x + HAMLET_SIGN[0]; const sz = structure.z + HAMLET_SIGN[1];
      for (let sy = structure.y - 5; sy <= structure.y + 6; sy += 1) {
        if (this.world.definition(sx, sy, sz).shape !== "sign") continue;
        if (!this.signs.has(`${sx},${sy},${sz}`)) this.signs.set(`${sx},${sy},${sz}`, { x: sx, y: sy, z: sz, lines: tidySignText(`Welcome to\n${structure.name}`) });
        break;
      }
      this.pendingObtained.add("*hamlet");
    }
    this.tell(`Came upon ${structure.name}`);
    this.emit("discovered", structure.kind);
  }

  /** A landmark chest holds its cache until someone first opens or breaks it. */
  private chestAt(x: number, y: number, z: number): ChestState {
    const key = `${x},${y},${z}`;
    const existing = this.world.blockEntities.get(key);
    if (isChestState(existing)) return existing;
    const loot = this.world.lootAt(x, y, z);
    const state: ChestState = { kind: "chest", slots: loot === null ? new Array<null>(27).fill(null) : loot.map((slot) => (slot === null ? null : { key: slot.key, count: slot.count, damage: 0 })) };
    this.world.blockEntities.set(key, state);
    if (loot !== null) { this.pendingObtained.add("*cache"); this.dirtySinceSave = true; this.emit("cache-opened", this.world.structureAt(x, z)?.kind ?? ""); }
    return state;
  }

  // --- Block updates: gravity blocks, unsupported plants, random ticks for saplings ----------------

  /** Liquid cells waiting for their next flow step, keyed by position, with the tick they are due. */
  private readonly fluidTicks = new Map<string, number>();
  private blockTick = 0;

  private scheduleFluid(x: number, y: number, z: number, fluid: Fluid): void {
    const key = `${x},${y},${z}`;
    if (!this.fluidTicks.has(key)) this.fluidTicks.set(key, this.blockTick + (fluid === "lava" ? TUNING.lavaFlowTicks : TUNING.waterFlowTicks));
  }

  private stepFluids(tick: number): void {
    if (this.fluidTicks.size === 0) return;
    let budget = 160;
    for (const [key, due] of this.fluidTicks) {
      if (due > tick) continue;
      this.fluidTicks.delete(key);
      const [x, y, z] = key.split(",").map(Number) as [number, number, number];
      this.flowAt(x, y, z);
      budget -= 1;
      if (budget <= 0) break;
    }
  }

  /** True when a liquid may spread into a cell: air, loose cover, or a plant or torch it washes away. */
  private fluidCanEnter(x: number, y: number, z: number): boolean {
    if (y < 0 || y >= HEIGHT || !this.world.isLoaded(x, z)) return false;
    const definition = this.world.definition(x, y, z);
    if (definition.id === AIR) return true;
    if (definition.fluid !== null || definition.solid) return false;
    return definition.replaceable || definition.shape === "cross" || definition.shape === "torch" || definition.shape === "crop";
  }

  private fluidEnter(x: number, y: number, z: number, id: number): void {
    const definition = this.world.definition(x, y, z);
    if (definition.id !== AIR && !definition.replaceable) this.pop(x, y, z, definition);
    this.world.set(x, y, z, id);
    this.dirtySinceSave = true;
  }

  /**
   * One flow step for a liquid cell. A flow lives off its neighbours (a column above, or one step thinner
   * than the nearest feeder) and dries up when cut off; whatever is left runs down if it can, otherwise
   * sideways. Two neighbouring water sources over a floor well up into a third; lava touched by water sets.
   */
  private flowAt(x: number, y: number, z: number): void {
    const world = this.world;
    if (!world.isLoaded(x, z)) return;
    const definition = world.definition(x, y, z);
    const fluid = definition.fluid;
    if (fluid === null) return;
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    if (fluid === "lava" && (world.definition(x, y + 1, z).fluid === "water" || sides.some(([dx, dz]) => world.definition(x + dx, y, z + dz).fluid === "water"))) {
      world.set(x, y, z, definition.level === 0 ? OBSIDIAN : COBBLESTONE);
      this.dirtySinceSave = true;
      this.emit("lava-set", definition.level === 0 ? "obsidian" : "cobblestone");
      return;
    }
    const below = world.definition(x, y - 1, z);
    let level = definition.level;
    if (level > 0) {
      let expected = 1;
      let sources = 0;
      if (world.definition(x, y + 1, z).fluid !== fluid) {
        let nearest = Infinity;
        for (const [dx, dz] of sides) {
          const neighbour = world.definition(x + dx, y, z + dz);
          if (neighbour.fluid !== fluid) continue;
          if (neighbour.level === 0) sources += 1;
          nearest = Math.min(nearest, neighbour.level);
        }
        expected = nearest + 1;
      }
      if (fluid === "water" && sources >= 2 && (below.solid || (below.fluid === "water" && below.level === 0))) expected = 0;
      if (expected > FLUID_REACH[fluid]) { world.set(x, y, z, AIR); this.dirtySinceSave = true; return; }
      if (expected !== level) { world.set(x, y, z, fluidId(fluid, expected)); this.dirtySinceSave = true; level = expected; }
    }
    if (y > 0 && this.fluidCanEnter(x, y - 1, z)) { this.fluidEnter(x, y - 1, z, fluidId(fluid, 1)); return; }
    // Lava running down onto water caps it with stone.
    if (fluid === "lava" && below.fluid === "water") { world.set(x, y - 1, z, STONE); this.dirtySinceSave = true; this.emit("lava-set", "stone"); return; }
    // Only a source spreads across the top of its own kind; a flow needs a floor to fan out on.
    if (level > 0 && below.fluid === fluid) return;
    const next = level + 1;
    if (next > FLUID_REACH[fluid]) return;
    for (const [dx, dz] of sides) {
      const neighbour = world.definition(x + dx, y, z + dz);
      if (neighbour.fluid === fluid) { if (neighbour.level > next && world.definition(x + dx, y + 1, z + dz).fluid !== fluid) { world.set(x + dx, y, z + dz, fluidId(fluid, next)); this.dirtySinceSave = true; } continue; }
      if (this.fluidCanEnter(x + dx, y, z + dz)) this.fluidEnter(x + dx, y, z + dz, fluidId(fluid, next));
    }
  }

  private stepBlocks(tick: number): void {
    this.blockTick = tick;
    this.stepFluids(tick);
    const queue = this.blockUpdates;
    this.blockUpdates = [];
    const visited = new Set<string>();
    for (let cursor = 0; cursor + 2 < queue.length; cursor += 3) {
      const ox = queue[cursor]!; const oy = queue[cursor + 1]!; const oz = queue[cursor + 2]!;
      let amber = false;
      for (const [dx, dy, dz] of [[0, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
        const x = ox + dx; const y = oy + dy; const z = oz + dz;
        if (this.world.definition(x, y, z).amber !== null) amber = true;
        const key = `${x},${y},${z}`;
        if (visited.has(key)) continue;
        visited.add(key);
        this.updateBlock(x, y, z);
      }
      // A change touching amberwork leaves its network to settle; so does one where a thread could step up or down to it.
      if (!amber) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (this.world.definition(ox + dx, oy + 1, oz + dz).amber === "thread" || this.world.definition(ox + dx, oy - 1, oz + dz).amber === "thread") { amber = true; break; }
      if (amber) this.amberDirty.set(`${ox},${oy},${oz}`, [ox, oy, oz]);
      // A stillpool lasts only as long as its ring is whole.
      for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) if (this.world.get(ox + dx, oy, oz + dz) === STILLPOOL && !this.ringed(ox + dx, oy, oz + dz)) { this.world.set(ox + dx, oy, oz + dz, AIR); this.emit("pool-drained", `${ox + dx},${oy},${oz + dz}`); }
    }
    // Random ticks: a few loaded columns near the player each tick.
    for (let sample = 0; sample < 3; sample += 1) {
      const rx = Math.floor(this.player.position.x) + Math.floor((hash3(tick, sample, 1, this.world.seed) - 0.5) * 48);
      const rz = Math.floor(this.player.position.z) + Math.floor((hash3(tick, sample, 2, this.world.seed) - 0.5) * 48);
      if (!this.world.isLoaded(rx, rz)) continue;
      const ry = this.world.heightAt(rx, rz);
      if (ry < 0) continue;
      const id = this.world.get(rx, ry, rz);
      this.frostAt(rx, ry, rz, tick, sample);
      // Growing things further down the column (under a roof, behind a fence) tick too.
      for (let y = ry; y >= Math.max(1, ry - 24); y -= 1) this.growAt(rx, y, rz, tick, sample);
      if (id === blockByKey("sapling")!.id && hash3(tick, rx, rz, this.world.seed + 9) < 0.35) this.growTree(rx, ry, rz, tick);
      else if (id === blockByKey("dirt")!.id && this.world.get(rx, ry + 1, rz) === AIR && this.world.skyLight(rx, ry + 1, rz) >= 9 && hash3(tick, rx, rz, this.world.seed + 10) < 0.2) {
        // Dirt next to grass grows grass.
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (this.world.get(rx + dx, ry, rz + dz) === blockByKey("grass_block")!.id || this.world.get(rx + dx, ry + 1, rz + dz) === blockByKey("grass_block")!.id || this.world.get(rx + dx, ry - 1, rz + dz) === blockByKey("grass_block")!.id) { this.world.set(rx, ry, rz, blockByKey("grass_block")!.id); break; }
      }
    }
  }

  /**
   * Weather leaves its mark on the column a random tick lands on. While it snows on the Frostfield, snow settles on open ground,
   * roofs and crowns, and still water skins over within two blocks of a bank. A strong light close by clears snow and opens ice
   * again, and so, for ice lying on open water, does a clear day's sun.
   */
  private frostAt(x: number, y: number, z: number, tick: number, sample: number): void {
    const id = this.world.get(x, y, z);
    const roll = hash3(tick, x * 31 + z, sample, this.world.seed + 77);
    if (id === SNOW_LAYER) {
      if (this.world.blockLight(x, y, z) >= FROST_THAW_LIGHT && roll < 0.6) { this.world.set(x, y, z, AIR); this.dirtySinceSave = true; this.emit("thawed", "snow"); }
      return;
    }
    if (id === ICE) {
      const lamp = Math.max(this.world.blockLight(x, y, z), this.world.blockLight(x, y + 1, z)) >= FROST_THAW_LIGHT;
      const wet = this.world.get(x, y - 1, z) === WATER || this.world.get(x + 1, y, z) === WATER || this.world.get(x - 1, y, z) === WATER || this.world.get(x, y, z + 1) === WATER || this.world.get(x, y, z - 1) === WATER;
      const sun = wet && this.rain < 0.1 && this.daylight() > 0.8 && this.world.skyLight(x, y + 1, z) >= 15 && realmAt(z) !== "gloam";
      // Only a skin of ice on water opens again: a block of it set down dry stays a block, whatever burns beside it.
      if (wet && ((lamp && roll < 0.6) || (sun && roll < 0.15))) { this.world.set(x, y, z, WATER); this.dirtySinceSave = true; this.emit("thawed", "ice"); }
      return;
    }
    if (this.rain < 0.5 || this.world.biomeAt(x, z) !== BIOME.snowy || this.world.skyLight(x, y + 1, z) < 15) return;
    if (this.world.get(x, y + 1, z) !== AIR || this.world.blockLight(x, y + 1, z) >= FROST_THAW_LIGHT - 1) return;
    if (id === WATER) {
      // Ice starts from the bank and creeps out no further than two blocks from it.
      let bank = false;
      for (let dz = -2; dz <= 2 && !bank; dz += 1) for (let dx = -2; dx <= 2; dx += 1) { const side = this.world.definition(x + dx, y, z + dz); if (side.solid && side.id !== ICE && side.shape === "cube") { bank = true; break; } }
      if (bank && roll < 0.4) { this.world.set(x, y, z, ICE); this.dirtySinceSave = true; this.emit("froze", "ice"); }
      return;
    }
    const definition = blockById(id);
    if (definition.solid && definition.shape === "cube" && definition.light === 0 && roll < 0.5) {
      this.world.set(x, y + 1, z, SNOW_LAYER); this.dirtySinceSave = true; this.emit("snow-settled", "snow");
    }
  }

  /** Random-tick growth: sungrain ripens (faster on watered soil), soil soaks or dries, dewberries swell. */
  private growAt(x: number, y: number, z: number, tick: number, salt: number): void {
    const id = this.world.get(x, y, z);
    if (id === AIR) return;
    const roll = hash3(tick, x * 31 + z, y, this.world.seed + 40 + salt);
    if (id >= SUNGRAIN && id < SUNGRAIN + 3) {
      const lit = Math.max(this.world.skyLight(x, y, z), this.world.blockLight(x, y, z)) >= 9;
      const watered = this.world.get(x, y - 1, z) === TILLED_SOIL_WET;
      if (lit && roll < (watered ? TUNING.cropGrowthWet : TUNING.cropGrowthDry)) { this.world.set(x, y, z, id + 1); this.dirtySinceSave = true; this.emit("crop-grew", "sungrain", id + 1 - SUNGRAIN); }
      return;
    }
    if (id === DEWBERRY_BUSH) { if (roll < TUNING.bushGrowth) { this.world.set(x, y, z, DEWBERRY_BUSH_RIPE); this.dirtySinceSave = true; } return; }
    // A skep fills while its hummers are out — by day, in the dry — and the faster the more flowers they can reach.
    if (id === SKEP) { if (this.hummersOut() && roll < SKEP_FILL * Math.min(SKEP_MOST_FLOWERS, this.flowersBy(x, y, z))) { this.world.set(x, y, z, SKEP_FULL); this.dirtySinceSave = true; this.emit("skep-filled", `${x},${y},${z}`); } return; }
    if (id === TILLED_SOIL || id === TILLED_SOIL_WET) {
      let watered = this.rainsOn(x, y, z);
      for (let dx = -4; dx <= 4 && !watered; dx += 1) for (let dz = -4; dz <= 4; dz += 1) if (this.world.definition(x + dx, y, z + dz).fluid === "water") { watered = true; break; }
      const planted = this.world.definition(x, y + 1, z).shape === "crop";
      if (watered !== (id === TILLED_SOIL_WET)) { this.world.set(x, y, z, watered ? TILLED_SOIL_WET : TILLED_SOIL); this.dirtySinceSave = true; }
      else if (!watered && !planted && roll < 0.2) { this.world.set(x, y, z, DIRT); this.dirtySinceSave = true; }
    }
  }

  /** Removes a block that lost its footing, leaving its item behind in survival. */
  private pop(x: number, y: number, z: number, definition: BlockDefinition, drop = true): void {
    this.world.set(x, y, z, definition.fluid === "water" && !definition.liquid ? WATER : AIR);
    if (drop && definition.drop !== null && this.mode === "survival") this.spawnItem(definition.drop.key, 1, 0, vec3(x + 0.5, y + 0.2, z + 0.5), 0, 0.3);
  }

  private updateBlock(x: number, y: number, z: number): void {
    const id = this.world.get(x, y, z);
    if (id === AIR) return;
    const definition = blockById(id);
    // Ribbonweed wants something to root in (a bed, or more of itself) and water over its head.
    // A floatleaf lies on the surface: water closing over it, or anything set down on it, sinks it.
    if (id === FLOATLEAF && this.world.get(x, y + 1, z) !== AIR) { this.pop(x, y, z, definition); return; }
    if (id === RIBBONWEED && (!(isFullCube(this.world.definition(x, y - 1, z)) || this.world.get(x, y - 1, z) === RIBBONWEED) || this.world.definition(x, y + 1, z).fluid !== "water")) { this.pop(x, y, z, definition); return; }
    if (definition.fluid !== null) { this.scheduleFluid(x, y, z, definition.fluid); return; }
    const pointing = shuntDirection(id);
    if (pointing >= 0) {
      // An arm goes with its shunt, and a shunt that has lost its arm stands drawn in again.
      const [dx, dy, dz] = SHUNT_DIRECTIONS[pointing]!;
      if (definition.shape === "arm") { if (this.world.get(x - dx, y - dy, z - dz) !== SHUNT + 6 + pointing) this.world.set(x, y, z, AIR); }
      else if (definition.open && this.world.get(x + dx, y + dy, z + dz) !== SHUNT_ARM + pointing) this.world.set(x, y, z, SHUNT + pointing);
      return;
    }
    switch (definition.shape) {
      case "crop": { const soil = this.world.get(x, y - 1, z); if (soil !== TILLED_SOIL && soil !== TILLED_SOIL_WET) this.pop(x, y, z, definition); return; }
      case "door": {
        const other = this.world.definition(x, definition.upper ? y - 1 : y + 1, z);
        if (other.shape !== "door" || other.upper === definition.upper) { this.pop(x, y, z, definition, false); return; }
        if (!definition.upper && !this.world.isSolid(x, y - 1, z)) this.pop(x, y, z, definition);
        return;
      }
      case "shelf": { const [dx, dz] = FACING_OFFSET[definition.facing]!; if (!isFullCube(this.world.definition(x + dx, y, z + dz))) this.pop(x, y, z, definition); return; }
      case "ladder": { const [dx, dz] = FACING_OFFSET[definition.facing]!; if (!isFullCube(this.world.definition(x + dx, y, z + dz))) this.pop(x, y, z, definition); return; }
      case "bush": case "lantern": case "skep": if (!this.world.isSolid(x, y - 1, z)) this.pop(x, y, z, definition); return;
      case "sign": if (!isFullCube(this.world.definition(x, y - 1, z))) this.pop(x, y, z, definition); return;
      case "hanging": if (this.world.connectionMask(x, y, z, definition) === 0) this.pop(x, y, z, definition); return;
      default: break;
    }
    // Thread and tread plates lie on a floor and come up when it goes.
    if ((definition.amber === "thread" || definition.amber === "plate" || definition.amber === "relay" || definition.rug || definition.shape === "track") && !isFullCube(this.world.definition(x, y - 1, z))) { this.pop(x, y, z, definition); return; }
    if ((id === TILLED_SOIL || id === TILLED_SOIL_WET) && isFullCube(this.world.definition(x, y + 1, z))) { this.world.set(x, y, z, DIRT); return; }
    if (definition.key === "sand" || definition.key === "gravel") {
      const below = blockById(this.world.get(x, y - 1, z));
      if (y > 0 && (!below.solid || below.replaceable) && !below.solid) {
        // Gravity: the column slides down one block per tick until it lands, re-queuing itself.
        this.world.set(x, y, z, AIR);
        if (below.liquid || below.replaceable || this.world.get(x, y - 1, z) === AIR) this.world.set(x, y - 1, z, id);
        this.blockUpdates.push(x, y - 1, z);
        this.emit("block-fell", definition.key, y - 1);
      }
      return;
    }
    if (definition.shape === "cross" || definition.shape === "torch") {
      const below = blockById(this.world.get(x, y - 1, z));
      const wallSupported = definition.shape === "torch" && (this.world.isSolid(x + 1, y, z) || this.world.isSolid(x - 1, y, z) || this.world.isSolid(x, y, z + 1) || this.world.isSolid(x, y, z - 1));
      const stalk = (definition.id === RUSHES || definition.id === RUSH_STALK) && (below.id === RUSHES || below.id === RUSH_STALK);
      if (!below.solid && !wallSupported && !stalk) {
        this.world.set(x, y, z, AIR);
        if (definition.drop !== null && this.mode === "survival") this.spawnItem(definition.drop.key, 1, 0, vec3(x + 0.5, y + 0.2, z + 0.5), 0, 0.3);
      }
      return;
    }
    if (definition.key === "grass_block" && blockById(this.world.get(x, y + 1, z)).opaque) this.world.set(x, y, z, blockByKey("dirt")!.id);
  }

  private growTree(x: number, y: number, z: number, tick: number): void {
    // A sapling grows into whatever tree its biome favours; rooted in gloam turf it grows a glowbough, wherever the turf has been carried.
    const biome = this.world.biomeAt(x, z);
    const kind = biome === BIOME.gloam || this.world.get(x, y - 1, z) === GLOAM_TURF ? "glow" : treeKindFor(biome, hash3(x, z, y, tick + 3));
    const trunk = (kind === "pine" ? 6 : kind === "glow" ? 5 : 4) + Math.floor(hash3(x, y, z, tick) * (kind === "pine" ? 4 : 3));
    if (y + trunk + 3 >= HEIGHT) return;
    for (let dy = 1; dy <= trunk; dy += 1) if (this.world.get(x, y + dy, z) !== AIR) return;
    stampTree(kind, trunk + 1, tick, x, y - 1, z, (px, py, pz, id, onlyAir) => { if (!onlyAir || this.world.get(px, py, pz) === AIR) this.world.set(px, py, pz, id); });
    this.dirtySinceSave = true;
    this.emit("tree-grown", kind, trunk);
  }

  private stepFurnaces(): void {
    for (const [key, state] of this.world.blockEntities) {
      if (isChestState(state)) continue;
      const [x, y, z] = key.split(",").map(Number) as [number, number, number];
      const blockId = this.world.get(x, y, z);
      if (blockId !== FURNACE && blockId !== FURNACE_LIT) { this.world.blockEntities.delete(key); continue; }
      const recipe = smeltingFor(state.input?.key ?? null);
      const canOutput = recipe !== null && (state.output === null || (state.output.key === recipe.output.key && state.output.count + recipe.output.count <= 64));
      if (state.burn > 0) state.burn -= 1;
      if (state.burn === 0 && canOutput && state.fuel !== null) {
        const fuel = itemByKey(state.fuel.key)?.fuel ?? 0;
        if (fuel > 0) { state.burn = Math.round(fuel * 60); state.burnTotal = state.burn; state.fuel = state.fuel.count <= 1 ? null : { ...state.fuel, count: state.fuel.count - 1 }; this.dirtySinceSave = true; }
      }
      if (state.burn > 0 && canOutput && recipe !== null) {
        state.progress += 1;
        if (state.progress >= recipe.seconds * 60) {
          state.progress = 0;
          state.output = state.output === null ? { key: recipe.output.key, count: recipe.output.count, damage: 0 } : { ...state.output, count: state.output.count + recipe.output.count };
          state.input = state.input === null || state.input.count <= 1 ? null : { ...state.input, count: state.input.count - 1 };
          this.dirtySinceSave = true;
          this.emit("smelted", recipe.output.key);
        }
      } else if (state.progress > 0) state.progress = Math.max(0, state.progress - 2);
      const lit = state.burn > 0;
      if (lit && blockId === FURNACE) { this.world.set(x, y, z, FURNACE_LIT); this.world.blockEntities.set(key, state); }
      else if (!lit && blockId === FURNACE_LIT) { this.world.set(x, y, z, FURNACE); this.world.blockEntities.set(key, state); }
    }
  }

  // --- The Gloam: stillpools, and the way between the realms ---------------------------------------------

  /** Whether a driftwing is spread overhead, and for how many ticks it has been. */
  private gliding = false;
  private glideTicks = 0;

  /** How long the wayfarer has stood in a stillpool. */
  private poolTicks = 0;

  /** Whether eight wellstones ring a cell. */
  private ringed(x: number, y: number, z: number): boolean {
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) if ((dx !== 0 || dz !== 0) && this.world.get(x + dx, y, z + dz) !== WELLSTONE) return false;
    return true;
  }

  /** The water a wellstone helps to ring, if the ring round it is whole. */
  private wellMiddle(x: number, y: number, z: number): { readonly x: number; readonly z: number } | null {
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) {
      if (dx === 0 && dz === 0) continue;
      const middle = this.world.definition(x + dx, y, z + dz);
      if (middle.fluid === "water" && middle.level === 0 && this.ringed(x + dx, y, z + dz)) return { x: x + dx, z: z + dz };
    }
    return null;
  }

  /** Amber touched to a whole ring quiets the water in it into a stillpool. */
  private stillWater(x: number, y: number, z: number, tick: number): boolean {
    const middle = this.wellMiddle(x, y, z);
    if (middle === null) return false;
    this.world.set(middle.x, y, middle.z, STILLPOOL);
    if (this.mode === "survival") this.inventory.take(this.selectedSlot, 1);
    this.swing = 1; this.dirtySinceSave = true;
    this.pendingObtained.add("*stilled");
    this.renderer?.emitDebris(vec3(middle.x + 0.5, y + 1, middle.z + 0.5), 0x8fd6ff, 24, tick);
    this.emit("pool-stilled", `${middle.x},${y},${middle.z}`);
    return true;
  }

  /** Standing in a stillpool, the wayfarer is drawn under and comes up in the other realm. */
  private stepStillpool(): void {
    const at = this.player.position;
    const x = Math.floor(at.x); const y = Math.floor(at.y + 0.2); const z = Math.floor(at.z);
    if (this.phase !== "playing" || this.world.get(x, y, z) !== STILLPOOL) { this.poolTicks = 0; return; }
    this.poolTicks += 1;
    if (this.poolTicks === 1) this.emit("pool-entered", realmAt(z));
    if (this.poolTicks < STILLPOOL_TICKS) return;
    this.poolTicks = 0;
    const to: Realm = realmAt(z) === "waking" ? "gloam" : "waking";
    const tz = z + (to === "gloam" ? GLOAM_Z : -GLOAM_Z);
    const pool = this.poolNear(x, tz) ?? this.raisePool(x, tz, to);
    // Come up standing on the ring, on whichever stone has room overhead.
    const spots = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
    const [sx, sz] = spots.find(([dx, dz]) => !this.world.definition(pool.x + dx, pool.y + 1, pool.z + dz).solid && !this.world.definition(pool.x + dx, pool.y + 2, pool.z + dz).solid) ?? spots[0];
    this.land(vec3(pool.x + sx + 0.5, pool.y + 1, pool.z + sz + 0.5));
    this.wayBack = to === "gloam" ? vec3(pool.x, pool.y, pool.z) : vec3(x, y, z);
    // A friend at heel comes through too.
    for (const mob of this.mobs) if (mob.friend && !mob.staying && mob.deadTicks === 0 && Math.hypot(mob.position.x - at.x, mob.position.z - at.z) < 16) { mob.position = vec3(pool.x + sx + 0.5, pool.y + 1, pool.z + sz + 0.5); mob.velocity = vec3(0, 0, 0); mob.fallStart = mob.position.y; mob.scent = null; }
    this.pendingObtained.add("*crossed");
    this.chat(to === "gloam" ? "Still water closes over you, and opens on the Gloam" : "The water lets you up into the waking world");
    this.tell(to === "gloam" ? "Crossed into the Gloam" : "Came back to the waking world");
    this.emit("crossed", to);
  }

  /** Sets the wayfarer down somewhere else, on their own feet and at rest. */
  private land(position: Vec3): void {
    this.riding = null; this.mounted = null; this.aboard = null;
    this.bobber = null;
    this.player.position = position;
    this.player.velocity = vec3(0, 0, 0);
    this.player.fallStart = position.y;
    this.waymarkTick = -1;
    this.dirtySinceSave = true;
  }

  /** The stillpool nearest a column, within a few blocks of it; loads the ground there first. */
  private poolNear(x: number, z: number): { readonly x: number; readonly y: number; readonly z: number } | null {
    this.loadChunksAround(vec3(x + 0.5, 64, z + 0.5), Math.min(3, this.simulationDistance), Number.POSITIVE_INFINITY);
    let best: { x: number; y: number; z: number } | null = null;
    let nearest = Infinity;
    for (let dx = -8; dx <= 8; dx += 1) for (let dz = -8; dz <= 8; dz += 1) {
      const reach = dx * dx + dz * dz;
      if (reach >= nearest) continue;
      for (let y = this.world.heightAt(x + dx, z + dz); y > 0; y -= 1) if (this.world.get(x + dx, y, z + dz) === STILLPOOL) { best = { x: x + dx, y, z: z + dz }; nearest = reach; break; }
    }
    return best;
  }

  /** Where no pool answers the one just entered, the crossing makes one: a ring set into the ground there, or into a small isle of its own over open air. */
  private raisePool(x: number, z: number, realm: Realm): { readonly x: number; readonly y: number; readonly z: number } {
    let y = -1;
    // The ground, not the canopy over it.
    for (let top = HEIGHT - 6; top > 0; top -= 1) { const definition = this.world.definition(x, top, z); if (definition.solid && !LOGS.has(definition.id) && !FOLIAGE.has(definition.id)) { y = top; break; } }
    // Over open water the ring floats at the surface.
    while (y >= 0 && y < HEIGHT - 6 && this.world.definition(x, y + 1, z).fluid !== null) y += 1;
    const rock = realm === "gloam" ? DUSKSTONE : STONE;
    if (y < 6) {
      y = 64;
      for (let dx = -3; dx <= 3; dx += 1) for (let dz = -3; dz <= 3; dz += 1) {
        const reach = dx * dx + dz * dz;
        if (reach > 10) continue;
        for (let fill = y - (reach <= 2 ? 3 : reach <= 5 ? 2 : 1); fill <= y; fill += 1) this.world.set(x + dx, fill, z + dz, fill === y && realm === "gloam" ? GLOAM_TURF : rock);
      }
    }
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) {
      if (!this.world.definition(x + dx, y - 1, z + dz).solid) this.world.set(x + dx, y - 1, z + dz, rock);
      for (let up = 1; up <= 3; up += 1) if (this.world.get(x + dx, y + up, z + dz) !== AIR) this.world.set(x + dx, y + up, z + dz, AIR);
      if (dx !== 0 || dz !== 0) this.world.set(x + dx, y, z + dz, WELLSTONE);
    }
    this.world.set(x, y, z, STILLPOOL);
    return { x, y, z };
  }

  /** Falling out of the bottom of the Gloam is waking with a start: back in the waking world at the place that answers, and sore. */
  private fallOut(): void {
    const x = Math.floor(this.player.position.x);
    const z = Math.floor(this.player.position.z) - GLOAM_Z;
    const pool = this.poolNear(x, z);
    let y = pool === null ? this.world.topSolid(x, z) + 1 : pool.y + 1;
    while (pool === null && y < HEIGHT - 2 && this.world.definition(x, y, z).fluid !== null) y += 1;
    this.land(pool === null ? vec3(x + 0.5, y, z + 0.5) : vec3(pool.x + 0.5, y, pool.z + 1.5));
    this.chat("You fall out of the Gloam, and wake with a start");
    this.emit("fell-out", "gloam");
    this.hurt(6, "fall");
  }

  // --- Chutes: one thing every beat, out of whatever stands above and into whatever the spout meets ------

  /** The store of the chute at a spot, made empty if it has none yet. */
  private chuteAt(x: number, y: number, z: number): ChestState {
    const key = `${x},${y},${z}`;
    const existing = this.world.blockEntities.get(key);
    if (isChestState(existing)) return existing;
    const state: ChestState = { kind: "chest", slots: new Array<null>(CHUTE_SLOTS).fill(null) };
    this.world.blockEntities.set(key, state);
    return state;
  }

  /** Puts things into a row of places, topping up like stacks before taking a bare one; says how many would not go. */
  private stow(slots: ChestState["slots"], key: string, count: number, damage: number): number {
    const most = itemByKey(key)?.maxStack ?? 64;
    let left = count;
    for (let index = 0; index < slots.length && left > 0; index += 1) {
      const slot = slots[index] ?? null;
      if (slot === null || slot.key !== key || slot.damage !== damage || slot.count >= most) continue;
      const moved = Math.min(left, most - slot.count);
      slots[index] = { ...slot, count: slot.count + moved };
      left -= moved;
    }
    for (let index = 0; index < slots.length && left > 0; index += 1) {
      if ((slots[index] ?? null) !== null) continue;
      const moved = Math.min(left, most);
      slots[index] = { key, count: moved, damage };
      left -= moved;
    }
    return left;
  }

  private stepChutes(tick: number): void {
    if (tick % CHUTE_BEAT !== 0) return;
    const get = (x: number, y: number, z: number): number => this.world.get(x, y, z);
    // A chute handed something by another chute this beat keeps it till the next, so a thing goes one chute a beat.
    const fed = new Set<string>();
    for (const [key, state] of this.world.blockEntities) {
      if (!isChestState(state) || state.slots.length !== CHUTE_SLOTS) continue;
      const [x, y, z] = key.split(",").map(Number) as [number, number, number];
      if (!this.world.isLoaded(x, z)) continue;
      const way = chuteWay(this.world.get(x, y, z));
      if (way === null) { this.world.blockEntities.delete(key); continue; }
      // A signal against a chute stops it: nothing in, nothing out.
      if (signalTouches(get, x, y, z)) continue;
      if (!fed.has(key)) this.chuteGive(x, y, z, way, state, fed);
      this.chuteTake(x, y, z, state);
    }
  }

  /** Sends one thing out of the spout: into a store it meets, or out into the open where it meets none. A wall stops it. */
  private chuteGive(x: number, y: number, z: number, way: readonly [number, number, number], state: ChestState, fed: Set<string>): void {
    const tx = x + way[0]; const ty = y + way[1]; const tz = z + way[2];
    const targetId = this.world.get(tx, ty, tz);
    const target = blockById(targetId);
    const store = target.shape === "chute" || targetId === CHEST || targetId === FURNACE || targetId === FURNACE_LIT;
    if (!store && target.solid) return;
    for (let index = 0; index < state.slots.length; index += 1) {
      const slot = state.slots[index] ?? null;
      if (slot === null) continue;
      if (target.shape === "chute") { if (this.stow(this.chuteAt(tx, ty, tz).slots, slot.key, 1, slot.damage) > 0) continue; fed.add(`${tx},${ty},${tz}`); }
      else if (targetId === CHEST) { if (this.stow(this.chestAt(tx, ty, tz).slots, slot.key, 1, slot.damage) > 0) continue; }
      else if (store) { if (!this.feedFurnace(tx, ty, tz, slot.key, slot.damage, way[1] < 0)) continue; }
      else this.items.push({ id: this.nextEntityId++, key: slot.key, count: 1, damage: slot.damage, position: way[1] < 0 ? vec3(x + 0.5, y - 0.3, z + 0.5) : vec3(x + 0.5 + way[0] * 0.66, y + 0.3, z + 0.5 + way[2] * 0.66), velocity: vec3(way[0] * 1.2, 0, way[2] * 1.2), age: 0, pickupDelay: 10 });
      state.slots[index] = slot.count <= 1 ? null : { ...slot, count: slot.count - 1 };
      this.dirtySinceSave = true;
      if (store && target.shape !== "chute") this.pendingObtained.add("*chute");
      return;
    }
  }

  /** A chute over a furnace feeds what will smelt; one at its side feeds what will burn. */
  private feedFurnace(x: number, y: number, z: number, key: string, damage: number, fromAbove: boolean): boolean {
    const at = `${x},${y},${z}`;
    let furnace = this.world.blockEntities.get(at);
    if (furnace === undefined) { furnace = { input: null, fuel: null, output: null, burn: 0, burnTotal: 0, progress: 0 }; this.world.blockEntities.set(at, furnace); }
    if (isChestState(furnace)) return false;
    if (fromAbove ? smeltingFor(key) === null : (itemByKey(key)?.fuel ?? 0) <= 0) return false;
    const held = fromAbove ? furnace.input : furnace.fuel;
    if (held !== null && (held.key !== key || held.damage !== damage || held.count >= (itemByKey(key)?.maxStack ?? 64))) return false;
    const next = held === null ? { key, count: 1, damage } : { ...held, count: held.count + 1 };
    if (fromAbove) furnace.input = next; else furnace.fuel = next;
    return true;
  }

  /** Takes one thing from the chest or furnace standing on the chute, or everything loose lying in its bowl. */
  private chuteTake(x: number, y: number, z: number, state: ChestState): void {
    const aboveId = this.world.get(x, y + 1, z);
    if (aboveId === CHEST) {
      const chest = this.chestAt(x, y + 1, z);
      for (let index = 0; index < chest.slots.length; index += 1) {
        const slot = chest.slots[index] ?? null;
        if (slot === null || this.stow(state.slots, slot.key, 1, slot.damage) > 0) continue;
        chest.slots[index] = slot.count <= 1 ? null : { ...slot, count: slot.count - 1 };
        this.dirtySinceSave = true;
        return;
      }
      return;
    }
    if (aboveId === FURNACE || aboveId === FURNACE_LIT) {
      const furnace = this.world.blockEntities.get(`${x},${y + 1},${z}`);
      if (furnace === undefined || isChestState(furnace) || furnace.output === null || this.stow(state.slots, furnace.output.key, 1, furnace.output.damage) > 0) return;
      furnace.output = furnace.output.count <= 1 ? null : { ...furnace.output, count: furnace.output.count - 1 };
      this.dirtySinceSave = true;
      return;
    }
    let emptied = false;
    for (const item of this.items) {
      const at = item.position;
      if (item.count <= 0 || at.x < x || at.x >= x + 1 || at.z < z || at.z >= z + 1 || at.y < y + 0.6 || at.y > y + 1.6) continue;
      const left = this.stow(state.slots, item.key, item.count, item.damage);
      if (left === item.count) continue;
      item.count = left;
      this.dirtySinceSave = true;
      if (left <= 0) emptied = true;
    }
    if (emptied) this.items = this.items.filter((item) => item.count > 0);
  }

  private currentFurnace(): FurnaceState | null {
    if (this.furnacePos === null || this.screen !== "furnace") return null;
    const state = this.world.blockEntities.get(`${this.furnacePos.x},${this.furnacePos.y},${this.furnacePos.z}`);
    return state === undefined || isChestState(state) ? null : state;
  }

  private currentChest(): ChestState | null {
    if (this.furnacePos === null || this.screen !== "chest") return null;
    const state = this.world.blockEntities.get(`${this.furnacePos.x},${this.furnacePos.y},${this.furnacePos.z}`);
    return isChestState(state) ? state : null;
  }

  // --- Crafting & slot clicks -------------------------------------------------------------

  private updateCraftResult(): void {
    const size = this.craftSize;
    const grid: (string | null)[] = [];
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) grid.push(this.craft.get(y * 3 + x)?.key ?? null);
    const recipe = matchRecipe(grid, size);
    this.craftResult = recipe === null ? this.mendResult() : stack(recipe.result.key, recipe.result.count);
    this.craftMends = recipe === null && this.craftResult !== null;
  }

  /**
   * Two worn tools (or pieces of armour) of one kind laid on the grid make one: what use is left in each is
   * added together with a twentieth of a new one's, and the better of their two edges is kept.
   */
  private mendResult(): SlotValue {
    const laid: NonNullable<SlotValue>[] = [];
    for (let index = 0; index < 9; index += 1) { const slot = this.craft.get(index); if (slot !== null) laid.push(slot); }
    const [first, second] = laid;
    if (laid.length !== 2 || first === undefined || second === undefined || first.key !== second.key || first.count !== 1 || second.count !== 1) return null;
    const tool = itemByKey(first.key)?.tool;
    if (tool === null || tool === undefined || tool.durability <= 0) return null;
    // Two whole ones would only lose one of them.
    if (wearOf(first.damage) === 0 && wearOf(second.damage) === 0) return null;
    const left = (tool.durability - wearOf(first.damage)) + (tool.durability - wearOf(second.damage)) + Math.floor(tool.durability / 20);
    return stack(first.key, 1, withGrade(Math.max(0, tool.durability - left), Math.max(gradeOf(first.damage), gradeOf(second.damage))));
  }

  private consumeCraftGrid(): void {
    for (let index = 0; index < 9; index += 1) if (this.craft.get(index) !== null) this.craft.take(index, 1);
  }

  /**
   * Lays a known recipe out on the open crafting grid from the pack: one set, or with `all` as many sets as
   * the stock and stack sizes allow. Whatever was on the grid goes back to the pack first.
   */
  /** The peddler whose wares are open, with the post their offers follow from. */
  private barterPost(): { mob: Mob; x: number; z: number } | null {
    if (this.screen !== "barter" || this.barterMob === null) return null;
    const mob = this.mobs.find((candidate) => candidate.id === this.barterMob && candidate.deadTicks === 0);
    if (mob === undefined) return null;
    return { mob, x: mob.home?.x ?? mob.position.x, z: mob.home?.z ?? mob.position.z };
  }

  /** The hamlet a post belongs to, if it stands in one. */
  private hamletAt(x: number, z: number): Structure | null {
    const cellX = Math.floor(x / STRUCTURE_CELL); const cellZ = Math.floor(z / STRUCTURE_CELL);
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const structure = this.world.generator.structureInCell(cellX + dx, cellZ + dz);
      if (structure !== null && structure.kind === "hamlet" && Math.hypot(structure.x + 0.5 - x, structure.z + 0.5 - z) <= structure.radius + 8) return structure;
    }
    return null;
  }

  /** What the hamlet of the open peddler asks for just now. */
  private openAsk(): HamletAsk | null {
    const post = this.barterPost();
    const hamlet = post === null ? null : this.hamletAt(post.x, post.z);
    if (hamlet === null) return null;
    const day = Math.floor(this.playTicks / DAY_TICKS) + 1;
    const asked = hamletAsk(hamlet.cellX, hamlet.cellZ, askPeriod(day), this.world.seed);
    return Object.freeze({ hamlet: hamlet.name, want: asked.want, thanks: asked.thanks, covered: this.inventory.count(asked.want.key) >= asked.want.count, met: this.asks.get(`${hamlet.cellX},${hamlet.cellZ}`)?.met === askPeriod(day), days: askDaysLeft(day) });
  }

  answerAsk(): boolean {
    if (this.isDisposed || this.phase !== "playing") return false;
    const post = this.barterPost();
    const hamlet = post === null ? null : this.hamletAt(post.x, post.z);
    const asked = this.openAsk();
    if (hamlet === null || asked === null) return false;
    if (asked.met || !asked.covered) { this.emit("trade-refused", asked.thanks.key); return false; }
    this.inventory.remove(asked.want.key, asked.want.count);
    const leftover = this.inventory.add(asked.thanks.key, asked.thanks.count, HOTBAR);
    if (leftover > 0) this.spawnItem(asked.thanks.key, leftover, 0, this.eyePosition(), this.player.yaw, 2);
    const key = `${hamlet.cellX},${hamlet.cellZ}`;
    const count = (this.asks.get(key)?.count ?? 0) + 1;
    this.asks.set(key, { met: askPeriod(Math.floor(this.playTicks / DAY_TICKS) + 1), count });
    if (this.mode === "survival") this.addXp(10);
    this.pendingObtained.add(asked.thanks.key);
    this.pendingObtained.add("*ask");
    this.chat(`${hamlet.name} thanks you for the ${(itemByKey(asked.want.key)?.name ?? asked.want.key).toLowerCase()}`);
    this.dirtySinceSave = true;
    this.tell(`Did ${hamlet.name} a good turn`);
    this.emit("ask-met", key, count);
    return true;
  }

  trade(index: number, all = false): boolean {
    if (this.isDisposed || this.phase !== "playing") return false;
    const post = this.barterPost();
    const offer = post === null ? undefined : peddlerOffers(post.x, post.z, this.world.seed)[index];
    if (post === null || offer === undefined) return false;
    const affordable = Math.floor(this.inventory.count(offer.give.key) / offer.give.count);
    const times = Math.min(affordable, all ? 16 : 1);
    if (times <= 0) { this.emit("trade-refused", offer.get.key); return false; }
    this.inventory.remove(offer.give.key, offer.give.count * times);
    const leftover = this.inventory.add(offer.get.key, offer.get.count * times, HOTBAR);
    if (leftover > 0) this.spawnItem(offer.get.key, leftover, 0, this.eyePosition(), this.player.yaw, 2);
    this.pendingObtained.add(offer.get.key);
    this.dirtySinceSave = true;
    this.emit("traded", offer.get.key, offer.get.count * times);
    return true;
  }

  /** Sets a peddler down beside a newly found camp or hut, where they stay. */
  private postPeddler(structure: Structure, nearest = 2): void {
    for (let ring = nearest; ring <= structure.radius + 3; ring += 1) for (let step = 0; step < 8; step += 1) {
      const angle = (step / 8) * Math.PI * 2 + ring;
      const x = Math.floor(structure.x + 0.5 + Math.cos(angle) * ring);
      const z = Math.floor(structure.z + 0.5 + Math.sin(angle) * ring);
      if (!this.world.isLoaded(x, z)) continue;
      const y = this.world.topSolid(x, z) + 1;
      if (Math.abs(y - 1 - structure.y) > 2 || this.world.isLiquid(x, y, z) || this.world.isLiquid(x, y - 1, z) || this.world.isSolid(x, y + 1, z)) continue;
      const mob = createMob(this.nextEntityId++, "peddler", vec3(x + 0.5, y, z + 0.5));
      mob.kept = true;
      mob.home = Object.freeze({ x: x + 0.5, z: z + 0.5 });
      mob.yaw = Math.atan2(-(this.player.position.x - mob.position.x), -(this.player.position.z - mob.position.z));
      mob.wanderYaw = mob.yaw; mob.headYaw = mob.yaw;
      this.mobs.push(mob);
      this.emit("peddler-arrived", structure.kind);
      return;
    }
  }

  fillRecipe(index: number, all = false): boolean {
    if (this.isDisposed || this.phase !== "playing" || (this.screen !== "inventory" && this.screen !== "crafting") || (this.screen === "inventory" && this.mode === "creative")) return false;
    const recipe = RECIPES[index];
    const layout = recipe === undefined ? null : recipeLayout(recipe, this.craftSize);
    if (recipe === undefined || layout === null) return false;
    for (let cell = 0; cell < 9; cell += 1) { const slot = this.craft.get(cell); if (slot === null) continue; const leftover = this.inventory.add(slot.key, slot.count, [], slot.damage); this.craft.set(cell, leftover > 0 ? stack(slot.key, leftover, slot.damage) : null); }
    const blocked = (): boolean => { this.updateCraftResult(); this.emit("recipe-missing", recipe.result.key); return false; };
    if (!this.craft.isEmpty()) return blocked();
    const available = (key: string): number => this.inventory.count(key);
    let sets = 1;
    if (all) { sets = 64; while (sets > 1 && planRecipe(layout, available, sets) === null) sets -= 1; }
    const plan = planRecipe(layout, available, sets);
    if (plan === null) return blocked();
    const stackable = plan.every((key) => (itemByKey(key)?.maxStack ?? 1) > 1);
    if (!stackable) sets = 1;
    layout.forEach(({ cell }, order) => {
      const key = plan[order]!;
      let needed = sets;
      let damage = 0;
      for (let slot = 0; slot < this.inventory.size && needed > 0; slot += 1) {
        const held = this.inventory.get(slot);
        if (held === null || held.key !== key) continue;
        damage = held.damage;
        needed -= this.inventory.take(slot, Math.min(needed, held.count));
      }
      this.craft.set(cell, stack(key, sets - needed, damage));
    });
    this.updateCraftResult();
    this.emit("recipe-filled", recipe.result.key, sets);
    this.publishFrame();
    return true;
  }

  beltSwap(container: SlotContainer, index: number, belt: number): boolean {
    if (this.isDisposed || this.phase !== "playing" || this.screen === "none" || this.screen === "chat" || this.screen === "sign" || this.screen === "easel") return false;
    if (!Number.isInteger(belt) || belt < 0 || belt > 8 || !Number.isInteger(index) || index < 0) return false;
    if (container === "creative") {
      const key = CREATIVE_ITEMS[index];
      if (this.mode !== "creative" || key === undefined) return false;
      this.inventory.set(belt, stack(key, itemByKey(key)?.maxStack ?? 64));
    } else if (container === "inventory") {
      if (index === belt || index >= this.inventory.size) return false;
      const moved = this.inventory.get(index);
      this.inventory.set(index, this.inventory.get(belt));
      this.inventory.set(belt, moved);
    } else if (container === "chest") {
      const chest = this.currentChest();
      if (chest === null || index >= chest.slots.length) return false;
      const moved = chest.slots[index] ?? null;
      const from = this.inventory.get(belt);
      chest.slots[index] = from === null ? null : { key: from.key, count: from.count, damage: from.damage };
      this.inventory.set(belt, moved === null ? null : stack(moved.key, moved.count, moved.damage));
    } else return false;
    this.dirtySinceSave = true;
    this.emit("belt-swap", container, belt);
    this.publishFrame();
    return true;
  }

  stowPack(): boolean {
    if (this.isDisposed || this.phase !== "playing") return false;
    const chest = this.currentChest();
    if (chest === null) return false;
    const held = new Container(chest.slots.length);
    chest.slots.forEach((slot, index) => { if (slot !== null) held.set(index, stack(slot.key, slot.count, slot.damage)); });
    // Only kinds the chest held to begin with: what goes in does not open the door to more.
    const kinds = new Set(chest.slots.filter((slot) => slot !== null).map((slot) => slot!.key));
    let moved = 0;
    for (const slot of MAIN) {
      const from = this.inventory.get(slot);
      if (from === null || !kinds.has(from.key)) continue;
      const left = transferStack(this.inventory, slot, held);
      moved += from.count - (left?.count ?? 0);
    }
    if (moved === 0) return false;
    chest.slots = held.slots.map((slot) => (slot === null ? null : { key: slot.key, count: slot.count, damage: slot.damage }));
    this.dirtySinceSave = true;
    this.emit("stowed", "chest", moved);
    this.publishFrame();
    return true;
  }

  tidy(container: "inventory" | "chest"): boolean {
    if (this.isDisposed || this.phase !== "playing" || this.screen === "none" || this.screen === "chat" || this.screen === "sign" || this.screen === "easel") return false;
    const rank = (key: string): number => TIDY_RANK.get(key) ?? TIDY_RANK.size;
    const changed = (before: readonly SlotValue[], after: readonly SlotValue[]): boolean => before.some((slot, index) => { const other = after[index] ?? null; return slot === null ? other !== null : other === null || slot.key !== other.key || slot.count !== other.count || slot.damage !== other.damage; });
    let stacks = 0;
    if (container === "chest") {
      const chest = this.currentChest();
      if (chest === null) return false;
      const before = chest.slots.map((slot) => (slot === null ? null : stack(slot.key, slot.count, slot.damage)));
      const after = tidySlots(before, rank);
      if (!changed(before, after)) return false;
      chest.slots = after.map((slot) => (slot === null ? null : { key: slot.key, count: slot.count, damage: slot.damage }));
      stacks = after.filter((slot) => slot !== null).length;
    } else {
      const before = MAIN.map((slot) => this.inventory.get(slot));
      const after = tidySlots(before, rank);
      if (!changed(before, after)) return false;
      MAIN.forEach((slot, index) => this.inventory.set(slot, after[index] ?? null));
      stacks = after.filter((slot) => slot !== null).length;
    }
    this.dirtySinceSave = true;
    this.emit("tidied", container, stacks);
    this.publishFrame();
    return true;
  }

  gatherStack(index: number): boolean {
    if (this.isDisposed || this.phase !== "playing" || this.screen === "none" || this.screen === "chat" || this.screen === "sign" || this.screen === "easel") return false;
    const into = this.inventory.get(index);
    if (into === null) return false;
    const room = (itemByKey(into.key)?.maxStack ?? 64) - into.count;
    if (room <= 0) return false;
    let count = into.count;
    let left = room;
    // Smaller stacks are emptied first, so loose ends get tidied away.
    const others = Array.from({ length: this.inventory.size }, (_, slot) => slot).filter((slot) => slot !== index && this.inventory.get(slot) !== null && sameItem(this.inventory.get(slot)!, into)).sort((a, b) => this.inventory.get(a)!.count - this.inventory.get(b)!.count);
    for (const slot of others) {
      if (left <= 0) break;
      const other = this.inventory.get(slot)!;
      const take = Math.min(left, other.count);
      this.inventory.set(slot, take === other.count ? null : stack(other.key, other.count - take, other.damage));
      count += take; left -= take;
    }
    if (count === into.count) return false;
    this.inventory.set(index, stack(into.key, count, into.damage));
    this.dirtySinceSave = true;
    this.emit("gathered", into.key, count);
    this.publishFrame();
    return true;
  }

  clickSlot(container: SlotContainer, index: number, button: "left" | "right", shift: boolean): void {
    if (this.isDisposed || this.phase !== "playing" || this.screen === "none" || this.screen === "chat" || this.screen === "sign" || this.screen === "easel") return;
    const furnace = this.currentFurnace();
    const furnaceContainer = (name: "input" | "fuel" | "output"): Container => { const c = new Container(1); if (furnace !== null && furnace[name] !== null) c.set(0, stack(furnace[name]!.key, furnace[name]!.count, furnace[name]!.damage)); return c; };
    const writeFurnace = (name: "input" | "fuel" | "output", c: Container): void => { if (furnace === null) return; const slot = c.get(0); furnace[name] = slot === null ? null : { key: slot.key, count: slot.count, damage: slot.damage }; this.dirtySinceSave = true; };
    if (container === "creative") {
      // Creative palette: pick a full stack, or destroy whatever is on the cursor.
      if (this.mode !== "creative") return;
      const key = CREATIVE_ITEMS[index];
      if (this.cursor !== null) this.cursor = null;
      else if (key !== undefined) { if (shift) this.inventory.add(key, itemByKey(key)?.maxStack ?? 64, HOTBAR); else this.cursor = stack(key, itemByKey(key)?.maxStack ?? 64); }
      this.publishFrame();
      return;
    }
    if (container === "craft-result") {
      if (this.craftResult === null) return;
      const craftOnce = (): boolean => {
        if (this.craftResult === null) return false;
        const mended = this.craftMends;
        if (shift) { const leftover = this.inventory.add(this.craftResult.key, this.craftResult.count, HOTBAR, this.craftResult.damage); if (leftover > 0) return false; }
        else if (this.cursor === null) this.cursor = this.craftResult;
        else if (sameItem(this.cursor, this.craftResult) && this.cursor.count + this.craftResult.count <= (itemByKey(this.cursor.key)?.maxStack ?? 64)) this.cursor = stack(this.cursor.key, this.cursor.count + this.craftResult.count);
        else return false;
        this.consumeCraftGrid();
        this.stats.crafted += 1;
        if (mended) { this.pendingObtained.add("*mended"); this.emit("mended", this.craftResult.key, wearOf(this.craftResult.damage)); }
        else this.emit("crafted", this.craftResult.key, this.craftResult.count);
        this.updateCraftResult();
        return true;
      };
      let guard = 0;
      do { if (!craftOnce()) break; guard += 1; } while (shift && guard < 64);
      this.dirtySinceSave = true;
      this.publishFrame();
      return;
    }
    if (container === "armor") {
      if (index < 0 || index > 3 || this.mode === "creative" || this.screen !== "inventory") return;
      if (shift) transferStack(this.armor, index, this.inventory, MAIN);
      else if (this.cursor === null || armorOf(this.cursor.key)?.slot === index) {
        // Only the right kind of piece goes on; an empty hand takes the piece off.
        const worn = this.armor.get(index);
        this.armor.set(index, this.cursor);
        if (this.cursor !== null) this.emit("armor-donned", this.cursor.key, index);
        this.cursor = worn;
      }
      this.dirtySinceSave = true;
      this.publishFrame();
      return;
    }
    const chest = this.currentChest();
    const chestContainer = (): Container => { const c = new Container(chest?.slots.length ?? 27); chest?.slots.forEach((slot, i) => { if (slot !== null) c.set(i, stack(slot.key, slot.count, slot.damage)); }); return c; };
    const writeChest = (c: Container): void => { if (chest === null) return; chest.slots = c.slots.map((slot) => (slot === null ? null : { key: slot.key, count: slot.count, damage: slot.damage })); this.dirtySinceSave = true; };
    if (container === "chest") {
      if (chest === null) return;
      const c = chestContainer();
      if (shift) transferStack(c, index, this.inventory, HOTBAR); else this.cursor = clickSlot(c, index, this.cursor, button);
      writeChest(c);
      this.publishFrame();
      return;
    }
    if (container === "inventory") {
      if (shift) {
        const slot = this.inventory.get(index);
        if (slot !== null && chest !== null) { const c = chestContainer(); transferStack(this.inventory, index, c); writeChest(c); this.publishFrame(); return; }
        if (slot !== null) {
          if (this.screen === "furnace" && furnace !== null) {
            const fuelValue = itemByKey(slot.key)?.fuel ?? 0;
            const targetName: "input" | "fuel" | null = smeltingFor(slot.key) !== null ? "input" : fuelValue > 0 ? "fuel" : null;
            if (targetName !== null) { const c = furnaceContainer(targetName); transferStack(this.inventory, index, c); writeFurnace(targetName, c); this.publishFrame(); return; }
          }
          const piece = armorOf(slot.key);
          if (piece !== null && this.screen === "inventory" && this.mode !== "creative" && this.armor.get(piece.slot) === null) { this.armor.set(piece.slot, slot); this.inventory.set(index, null); this.emit("armor-donned", slot.key, piece.slot); this.dirtySinceSave = true; this.publishFrame(); return; }
          transferStack(this.inventory, index, this.inventory, index < 9 ? MAIN : HOTBAR);
        }
      } else this.cursor = clickSlot(this.inventory, index, this.cursor, button);
    } else if (container === "craft") {
      const size = this.craftSize;
      const gx = index % 3; const gy = Math.floor(index / 3);
      if (gx >= size || gy >= size) return;
      if (shift) transferStack(this.craft, index, this.inventory, HOTBAR);
      else this.cursor = clickSlot(this.craft, index, this.cursor, button);
      this.updateCraftResult();
    } else if (furnace !== null) {
      const name: "input" | "fuel" | "output" = container === "furnace-input" ? "input" : container === "furnace-fuel" ? "fuel" : "output";
      const c = furnaceContainer(name);
      if (shift) transferStack(c, 0, this.inventory, HOTBAR);
      else this.cursor = clickSlot(c, 0, this.cursor, button, name !== "output");
      writeFurnace(name, c);
    }
    this.dirtySinceSave = true;
    this.publishFrame();
  }

  // --- Commands -------------------------------------------------------------------------

  /** Keeps everything hostile from coming of its own accord (and sends off what was abroad), or lets it back. Takes hold at once, paused or not. */
  setPeaceful(peaceful: boolean): void {
    if (this.isDisposed || this.peaceful === peaceful) return;
    this.peaceful = peaceful;
    if (peaceful) for (let index = this.mobs.length - 1; index >= 0; index -= 1) { const definition = MOB_DEFINITIONS[this.mobs[index]!.kind]; if (definition.hostile && !definition.boss) this.mobs.splice(index, 1); }
    this.dirtySinceSave = true;
    this.chat(peaceful ? "The dusk keeps to itself" : "The dusk is abroad again");
  }

  command(text: string): void {
    if (this.isDisposed) return;
    this.pendingCommands.push(text);
  }

  private runCommand(raw: string): void {
    const text = raw.trim();
    if (text.length === 0) { if (this.screen === "chat") this.closeScreen(); return; }
    if (!text.startsWith("/")) { this.chat(`<${PLAYER_ID}> ${text}`); if (this.screen === "chat") this.closeScreen(); return; }
    const [name, ...args] = text.slice(1).split(/\s+/);
    switch (name) {
      case "time": {
        if (args[0] === "add") {
          // Time passes at a stroke: the clock and the count of days both move on.
          const ticks = Math.round(Number(args[1]) / 24_000 * DAY_TICKS);
          if (!Number.isFinite(ticks) || ticks < 0 || ticks > DAY_TICKS * 100) { this.chat("Usage: /time add <0-2400000>"); break; }
          this.playTicks += ticks;
          this.timeTicks = (this.timeTicks + ticks) % DAY_TICKS;
          this.chat(`It is ${formatClock(this.timeTicks / DAY_TICKS)} on day ${this.day()}`);
          break;
        }
        const value = args[0] === "set" ? args[1] : args[0];
        const fraction = value === "day" ? 0.28 : value === "noon" ? 0.5 : value === "night" ? 0.85 : value === "midnight" ? 0 : Number(value) / 24_000;
        if (Number.isFinite(fraction)) { this.setTimeOfDay(fraction); this.chat(`Set the time to ${formatClock(this.timeTicks / DAY_TICKS)}`); } else this.chat("Usage: /time set <day|noon|night|midnight|0-24000> or /time add <0-2400000>");
        break;
      }
      case "setblock": {
        // Sets one block by key; for building test pieces and for tinkering in creative.
        const [x, y, z] = [Math.floor(Number(args[0])), Math.floor(Number(args[1])), Math.floor(Number(args[2]))];
        const definition = blockByKey(args[3] ?? "");
        if (![x, y, z].every(Number.isFinite) || definition === undefined || y < 0 || y >= HEIGHT || !this.world.isLoaded(x, z)) { this.chat("Usage: /setblock <x> <y> <z> <block>"); break; }
        const felled = LOGS.has(this.world.get(x, y, z)) && !LOGS.has(definition.id);
        this.world.set(x, y, z, definition.id);
        if (felled) this.watchLeaves(x, y, z, this.tick);
        if (definition.shape === "door" && !definition.upper) this.world.set(x, y + 1, z, definition.id + 8);
        if (definition.shape === "chute") this.chuteAt(x, y, z);
        this.dirtySinceSave = true;
        this.chat(`Set ${definition.name} at ${x}, ${y}, ${z}`);
        break;
      }
      case "xp": { const levels = Math.max(0, Math.min(100, Math.floor(Number(args[0] ?? 1)) || 0)); this.player.level += levels; this.chat(`Gave ${levels} level${levels === 1 ? "" : "s"}`); break; }
      case "gamemode": { const mode = args[0] === "creative" || args[0] === "1" || args[0] === "c" ? "creative" : "survival"; this.setMode(mode); this.chat(`Set own game mode to ${mode}`); break; }
      case "give": { const key = args[0] ?? ""; const count = Math.max(1, Math.min(64, Number(args[1] ?? 1) || 1)); if (itemByKey(key) === undefined) { this.chat(`Unknown item: ${key}`); break; } this.give(key, count); this.chat(`Gave ${count} [${itemByKey(key)!.name}] to ${PLAYER_ID}`); break; }
      case "tp": { const x = Number(args[0]); const y = Number(args[1]); const z = Number(args[2]); if ([x, y, z].every(Number.isFinite)) { this.riding = null; this.mounted = null; this.aboard = null; this.player.position = vec3(x, y, z); this.player.velocity = vec3(0, 0, 0); this.player.fallStart = y; this.loadChunksAround(this.player.position, this.simulationDistance, Number.POSITIVE_INFINITY); this.chat(`Teleported to ${[x, y, z].map((value) => Math.round(value * 10) / 10).join(", ")}`); } else this.chat("Usage: /tp <x> <y> <z>"); break; }
      case "weather": {
        if (args[0] === "mist") { this.setWeather("clear", false); this.rain = 0; this.mistForced = true; this.chat("A mist gathers"); break; }
        const kind = args[0] === "rain" || args[0] === "storm" ? "rain" : args[0] === "clear" ? "clear" : null;
        if (kind === null) { this.chat("Usage: /weather <clear|rain|storm|mist>"); break; }
        this.mistForced = false;
        this.setWeather(kind, true, kind === "rain" ? args[0] === "storm" : null);
        // Typed weather arrives at once, which also keeps tests and screenshots short.
        this.rain = kind === "rain" ? 1 : 0;
        break;
      }
      case "strike": {
        // A bolt on a named column, or four blocks ahead.
        const look = this.viewDirection();
        const x = args[0] === undefined ? Math.floor(this.player.position.x + look.x * 4) : Math.floor(Number(args[0]));
        const z = args[1] === undefined ? Math.floor(this.player.position.z + look.z * 4) : Math.floor(Number(args[1]));
        if (!Number.isFinite(x) || !Number.isFinite(z)) { this.chat("Usage: /strike [x z]"); break; }
        if (!this.strike(x, z, this.tick)) this.chat("No bolt falls there");
        break;
      }
      case "seed": this.chat(`Seed: [${this.world.seed}]`); break;
      case "kill": this.hurt(1000, "command", 0); break;
      case "spawn": { const kind = args[0] as MobKind; if (MOB_DEFINITIONS[kind] === undefined) { this.chat("Usage: /spawn <mossback|snuffler|tuftram|pipwing|finlet|paddleback|stiltwader|driftling|peddler|squall|gloomkin|sporecap|thornback|stonewake>"); break; } const d = this.viewDirection(); const p = this.player.position; const sx = Math.floor(p.x + d.x * 4); const sz = Math.floor(p.z + d.z * 4); const surface = this.world.heightAt(sx, sz); const spot = vec3(sx + 0.5, MOB_DEFINITIONS[kind].aquatic && this.world.isLiquid(sx, surface, sz) ? surface - 0.7 : this.world.topSolid(sx, sz) + 1, sz + 0.5); const summoned = createMob(this.nextEntityId++, kind, spot); if (MOB_DEFINITIONS[kind].steadfast) { summoned.kept = true; summoned.home = Object.freeze({ x: spot.x, z: spot.z }); } this.mobs.push(summoned); this.chat(`Summoned ${MOB_DEFINITIONS[kind].name}`); break; }
      case "peace": {
        if (args[0] !== "on" && args[0] !== "off") { this.chat("Usage: /peace <on|off>"); break; }
        this.setPeaceful(args[0] === "on");
        break;
      }
      case "clear": { const before = this.mobs.length; for (let index = this.mobs.length - 1; index >= 0; index -= 1) if (!this.mobs[index]!.kept && !MOB_DEFINITIONS[this.mobs[index]!.kind].steadfast) this.mobs.splice(index, 1); this.chat(`Cleared ${before - this.mobs.length} creatures`); break; }
      case "help": this.chat("/time set <day|night>, /weather <clear|rain>, /gamemode <survival|creative>, /give <item> [n], /xp <levels>, /tp x y z, /setblock x y z <block>, /spawn <mob>, /clear, /peace <on|off>, /seed, /kill"); break;
      default: this.chat(`Unknown command: /${name}`);
    }
    if (this.screen === "chat") this.closeScreen();
  }

  give(key: string, count: number, damage = 0): void {
    if (this.isDisposed || itemByKey(key) === undefined) return;
    const leftover = this.inventory.add(key, count, HOTBAR, Number.isSafeInteger(damage) && damage > 0 ? damage : 0);
    if (leftover > 0) this.spawnItem(key, leftover, 0, this.eyePosition(), this.player.yaw, 1);
    this.dirtySinceSave = true;
    this.emit("gave", key, count - leftover);
  }

  openFacing(x: number, z: number): number {
    const height = (px: number, pz: number): number => Math.max(SEA_LEVEL, Math.floor(this.world.generator.survey(Math.floor(px), Math.floor(pz)) / 16));
    const here = height(x, z);
    // What stands close by — a tree, mostly — is read from the blocks themselves, which are made here if they are not yet.
    for (let cx = Math.floor((x - 14) / CHUNK); cx <= Math.floor((x + 14) / CHUNK); cx += 1) for (let cz = Math.floor((z - 14) / CHUNK); cz <= Math.floor((z + 14) / CHUNK); cz += 1) this.world.ensureChunk(cx, cz);
    const eye = here + 2;
    let best = 0; let least = Number.POSITIVE_INFINITY;
    for (let turn = 0; turn < 8; turn += 1) {
      const yaw = turn * Math.PI / 4;
      // A bank close by shuts out more of the view than a hill far off.
      let cost = 0;
      for (let reach = 4; reach <= 40; reach += 4) cost += (height(x - Math.sin(yaw) * reach, z - Math.cos(yaw) * reach) - here) * (reach <= 16 ? 2 : 1);
      // And something in the face shuts out the most: three sightlines, each the worse the sooner it is stopped.
      for (const lean of [-0.3, 0, 0.3]) {
        const dx = -Math.sin(yaw + lean); const dz = -Math.cos(yaw + lean);
        for (let reach = 1; reach <= 14; reach += 1) {
          const bx = Math.floor(x + dx * reach); const bz = Math.floor(z + dz * reach);
          if (this.world.isSolid(bx, eye, bz) || this.world.isSolid(bx, eye + 1, bz)) { cost += (15 - reach) * 3; break; }
        }
      }
      if (cost < least - 0.5) { least = cost; best = yaw; }
    }
    return best;
  }

  saveNow(reason: string): boolean {
    if (this.isDisposed || this.phase === "title") return false;
    this.requestSave(reason);
    return true;
  }

  setAutoHop(on: boolean): void { this.autoHop = on; }

  /**
   * Whether a step stands in the way of where the wayfarer is trying to go that a hop would clear: a block-high
   * rise (more than a stride takes) with room for the body on top of it, and room overhead to leave the ground.
   */
  /**
   * Whether dry footing stands in the swimmer's way, near enough overhead to haul out onto: a solid block ahead whose top
   * is above the feet by no more than a block and a half, with two clear, dry cells over it and room for the head to come up.
   */
  private bankAhead(wishX: number, wishZ: number): boolean {
    const length = Math.hypot(wishX, wishZ);
    if (length < 0.2) return false;
    const at = this.player.position;
    const reach = TUNING.halfWidth + 0.3;
    const px = Math.floor(at.x); const pz = Math.floor(at.z); const base = Math.floor(at.y + 0.05);
    const sx = Math.abs(wishX) / length > 0.3 ? Math.floor(at.x + Math.sign(wishX) * reach) : px;
    const sz = Math.abs(wishZ) / length > 0.3 ? Math.floor(at.z + Math.sign(wishZ) * reach) : pz;
    const bank = (x: number, z: number): boolean => {
      if (x === px && z === pz) return false;
      for (let y = base; y <= base + 1; y += 1) {
        const rise = y + 1 - at.y;
        if (rise <= 0 || rise > HAUL_REACH) continue;
        const block = this.world.definition(x, y, z);
        if (!block.solid || block.shape === "fence" || block.shape === "gate" || block.key === "cactus") continue;
        const over = this.world.definition(x, y + 1, z); const top = this.world.definition(x, y + 2, z);
        if (over.solid || top.solid || over.fluid !== null) continue;
        if (this.world.definition(px, y + 2, pz).solid) continue;
        return true;
      }
      return false;
    };
    return bank(sx, sz) || bank(sx, pz) || bank(px, sz);
  }

  private stepInTheWay(wishX: number, wishZ: number): boolean {
    const length = Math.hypot(wishX, wishZ);
    if (length < 0.2) return false;
    const at = this.player.position;
    const reach = TUNING.halfWidth + 0.3;
    const px = Math.floor(at.x); const pz = Math.floor(at.z); const y = Math.floor(at.y + 0.05);
    if (this.world.definition(px, y + 2, pz).solid) return false;
    const sx = Math.abs(wishX) / length > 0.3 ? Math.floor(at.x + Math.sign(wishX) * reach) : px;
    const sz = Math.abs(wishZ) / length > 0.3 ? Math.floor(at.z + Math.sign(wishZ) * reach) : pz;
    const rises = (x: number, z: number): boolean => {
      if (x === px && z === pz) return false;
      const step = this.world.definition(x, y, z);
      if (!step.solid || step.shape === "fence" || step.shape === "gate" || step.key === "cactus" || y + 1 - at.y <= TUNING.stepHeight) return false;
      return !this.world.definition(x, y + 1, z).solid && !this.world.definition(x, y + 2, z).solid;
    };
    return rises(sx, sz) || rises(sx, pz) || rises(px, sz);
  }

  setSimulationDistance(chunks: number): void {
    if (this.isDisposed || !Number.isFinite(chunks)) return;
    this.simulationDistance = Math.max(2, Math.min(16, Math.round(chunks)));
    this.renderer?.setRenderDistance(this.simulationDistance);
    this.world.unloadBeyond(Math.floor(this.player.position.x / CHUNK), Math.floor(this.player.position.z / CHUNK), this.simulationDistance + 2);
    this.emit("render-distance", PLAYER_ID, this.simulationDistance);
  }

  setMode(mode: GameMode): void {
    if (this.isDisposed) return;
    this.mode = mode;
    if (mode === "survival") this.player.flying = false;
    this.emit("mode", mode);
  }

  // --- HUD & snapshot --------------------------------------------------------------------

  private hudExtras(): Record<string, string | number | boolean> {
    const player = this.player;
    const target = this.target;
    const held = this.heldStack();
    const heldItem = itemByKey(held?.key ?? "");
    const timeOfDay = this.timeTicks / DAY_TICKS;
    const extras: Record<string, string | number | boolean> = {
      screen: this.screen,
      mode: this.mode,
      clock: formatClock(timeOfDay),
      day: Math.floor(this.playTicks / DAY_TICKS) + 1,
      coords: `${player.position.x.toFixed(3)} / ${player.position.y.toFixed(5)} / ${player.position.z.toFixed(3)}`,
      block: `${Math.floor(player.position.x)} ${Math.floor(player.position.y)} ${Math.floor(player.position.z)}`,
      chunk: `${Math.floor(player.position.x) & 15} ${Math.floor(player.position.y) & 15} ${Math.floor(player.position.z) & 15} in ${Math.floor(player.position.x / CHUNK)} ${Math.floor(player.position.y / CHUNK)} ${Math.floor(player.position.z / CHUNK)}`,
      facing: this.facing(),
      biome: BIOME_NAMES[this.world.biomeAt(Math.floor(player.position.x), Math.floor(player.position.z))] ?? "Meadow",
      light: `${this.world.blockLight(Math.floor(player.position.x), Math.floor(player.position.y), Math.floor(player.position.z))} block, ${this.world.skyLight(Math.floor(player.position.x), Math.floor(player.position.y), Math.floor(player.position.z))} sky`,
      chunks: this.world.loadedChunkCount,
      entities: this.mobs.length + this.items.length,
      targetName: target === null ? "" : target.blockName,
      targetPos: target === null ? "" : `${target.x}, ${target.y}, ${target.z}`,
      mining: this.miningProgress,
      selectedSlot: this.selectedSlot,
      selectedName: heldItem?.name ?? "",
      health: player.health,
      hunger: player.hunger,
      saturation: player.saturation,
      air: player.air,
      airVisible: player.eyeInWater || player.air < TUNING.maximumAir,
      xpLevel: player.level,
      xpProgress: player.xp / xpForLevel(player.level),
      underwater: player.eyeInWater,
      night: this.daylight() < 0.4,
      hasSave: this.hasSave,
      saved: this.lastSaveTick !== null && this.tick - this.lastSaveTick < 120,
      seed: this.world.seed,
      edits: this.world.editCount,
      deaths: this.stats.deaths,
      epitaph: this.epitaph,
      fellAt: this.fellAt,
      score: this.player.level * 10 + this.stats.mined + this.stats.kills * 5,
      craftSize: this.craftSize,
      debug: this.debugOverlay,
      hudHidden: this.hudHidden,
      hurt: player.hurtTicks > 0,
      eating: this.eating > 0,
      playTime: `${Math.floor(this.playTicks * DT / 60)}:${String(Math.floor(this.playTicks * DT) % 60).padStart(2, "0")}`,
      chat: this.chatLog.join("\n"),
      toastTitle: this.toast?.title ?? "",
      toastDescription: this.toast?.description ?? "",
      toastItem: this.toast?.item ?? "",
      milestones: this.unlocked.size,
      version: "Craftlands 0.1 (three-game-kit)",
    };
    return extras;
  }

  private facing(): string {
    const yaw = ((this.player.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const octant = Math.round(yaw / (Math.PI / 2)) % 4;
    return ["north (Towards negative Z)", "west (Towards negative X)", "south (Towards positive Z)", "east (Towards positive X)"][octant] ?? "north";
  }

  private publishFrame(): void {
    this.hud.update({ screen: this.phase, score: this.stats.mined, timerSeconds: this.playTicks * DT, health: this.player.health, maximumHealth: TUNING.maximumHealth, extras: this.hudExtras() });
    this.renderer?.prepare(this.snapshot(), Object.freeze([...this.tickEvents]));
  }

  snapshot(): CraftlandsSnapshot {
    const player = this.player;
    const furnace = this.currentFurnace();
    const furnaceSnapshot: FurnaceSnapshot | null = furnace === null || this.furnacePos === null ? null : Object.freeze({
      x: this.furnacePos.x, y: this.furnacePos.y, z: this.furnacePos.z,
      input: furnace.input === null ? null : stack(furnace.input.key, furnace.input.count, furnace.input.damage),
      fuel: furnace.fuel === null ? null : stack(furnace.fuel.key, furnace.fuel.count, furnace.fuel.damage),
      output: furnace.output === null ? null : stack(furnace.output.key, furnace.output.count, furnace.output.damage),
      burnFraction: furnace.burnTotal > 0 ? furnace.burn / furnace.burnTotal : 0,
      progressFraction: furnace.input === null ? 0 : furnace.progress / ((smeltingFor(furnace.input.key)?.seconds ?? 10) * 60),
    });
    const items: ItemEntitySnapshot[] = this.items.map((item) => Object.freeze({ id: item.id, key: item.key, count: item.count, position: item.position, age: item.age }));
    const mobs: MobSnapshot[] = this.mobs.map((mob) => Object.freeze({ id: mob.id, kind: mob.kind, position: mob.position, yaw: mob.yaw, headYaw: mob.headYaw, walkPhase: mob.walkPhase, hurtTicks: mob.hurtTicks, deadTicks: mob.deadTicks, swell: mob.swell, sunstruck: mob.sunstruck, health: mob.health, young: mob.age < 0, shorn: mob.shornTicks > 0, saddled: mob.saddled, fond: mob.fondTicks > 0, friend: mob.friend, staying: mob.staying, scrabbling: mob.scent !== null && mob.scent.arrived }));
    const inventory = this.inventory.snapshot();
    return Object.freeze({
      tick: this.tick,
      time: this.tick * DT,
      phase: this.phase,
      screen: this.screen,
      mode: this.mode,
      seed: this.world.seed,
      spawn: this.spawn,
      player: Object.freeze({ position: player.position, velocity: player.velocity, yaw: player.yaw, pitch: player.pitch, grounded: player.grounded, inWater: player.inWater, eyeInWater: player.eyeInWater, inLava: player.inLava, sprinting: player.sprinting, sneaking: player.sneaking, flying: player.flying, health: player.health, maximumHealth: TUNING.maximumHealth, hunger: player.hunger, saturation: player.saturation, air: player.air, xp: player.xp, level: player.level, xpProgress: player.xp / xpForLevel(player.level), hurtTicks: player.hurtTicks, eyeHeight: this.eyeHeight(), walkPhase: player.walkPhase }),
      move: this.move,
      held: this.held,
      target: this.target,
      mining: Object.freeze({ progress: this.miningProgress, blockKey: this.miningKey }),
      selectedSlot: this.selectedSlot,
      hotbar: Object.freeze(inventory.slice(0, 9)),
      inventory,
      cursor: this.cursor,
      craftGrid: this.craft.snapshot(),
      armor: this.armor.snapshot(),
      defence: this.defence(),
      craftResult: this.craftResult,
      furnace: furnaceSnapshot,
      chest: (() => { const state = this.currentChest(); return state === null ? null : Object.freeze(state.slots.map((slot) => (slot === null ? null : stack(slot.key, slot.count, slot.damage)))); })(),
      heldItem: this.heldStack(),
      items: Object.freeze(items),
      orbs: Object.freeze(this.orbs.map((orb) => Object.freeze({ id: orb.id, position: orb.position, value: orb.value }))),
      skiffs: Object.freeze(this.skiffs.map((skiff) => Object.freeze({ id: skiff.id, position: skiff.position, yaw: skiff.yaw }))),
      riding: this.riding,
      mount: this.mounted,
      tow: this.mounted !== null ? this.towTicks : 0,
      trundles: Object.freeze(this.trundles.map((trundle) => Object.freeze({ id: trundle.id, position: trundle.position, yaw: trundle.yaw, pitch: trundle.pitch, speed: trundle.speed }))),
      aboard: this.aboard,
      prompt: this.prompt !== null && this.prompt.text !== "" ? this.prompt : null,
      kegs: Object.freeze(this.kegs.map((keg) => Object.freeze({ id: keg.id, position: keg.position, fuse: keg.fuse }))),
      boulders: Object.freeze(this.boulders.map((boulder) => Object.freeze({ id: boulder.id, position: boulder.position }))),
      boss: this.bossView(),
      signs: this.signViews(),
      hangings: this.hangingViews(),
      painting: this.paintingAt === null ? null : Object.freeze({ ...this.paintingAt, cells: this.hangings.get(`${this.paintingAt.x},${this.paintingAt.y},${this.paintingAt.z}`)?.cells ?? BLANK_HANGING, paints: Object.freeze(this.paintsToHand()) }),
      cookfires: this.cookfireViews(),
      shelves: this.shelfViews(),
      chimes: this.chimeViews(),
      writing: this.writingAt === null ? null : Object.freeze({ ...this.writingAt, lines: Object.freeze([...(this.signs.get(`${this.writingAt.x},${this.writingAt.y},${this.writingAt.z}`)?.lines ?? [])]), mark: this.signs.get(`${this.writingAt.x},${this.writingAt.y},${this.writingAt.z}`)?.mark === true }),
      effects: Object.freeze([...this.effects].map(([kind, ticks]) => Object.freeze({ kind, name: EFFECTS[kind].name, ticks, total: EFFECTS[kind].ticks }))),
      barter: (() => {
        const post = this.barterPost();
        if (post === null) return null;
        return Object.freeze({ name: peddlerName(post.x, post.z, this.world.seed), offers: Object.freeze(peddlerOffers(post.x, post.z, this.world.seed).map((offer) => Object.freeze({ give: offer.give, get: offer.get, stock: Math.floor(this.inventory.count(offer.give.key) / offer.give.count) }))), ask: this.openAsk() });
      })(),
      bobber: this.bobber === null ? null : Object.freeze({ position: this.bobber.position, state: this.bobber.state, biting: this.bobber.bite > 0 }),
      quills: Object.freeze(this.quills.map((quill) => Object.freeze({ id: quill.id, position: quill.position, velocity: quill.velocity, stuck: quill.stuck }))),
      mobs: Object.freeze(mobs),
      eating: this.eating,
      swing: this.swing,
      thirdPerson: this.thirdPerson,
      perspective: this.perspective,
      debug: this.debugOverlay,
      hudHidden: this.hudHidden,
      timeOfDay: this.timeTicks / DAY_TICKS,
      bowDraw: Math.min(1, this.drawTicks / TUNING.bowDrawTicks),
      guarding: this.guarding,
      epitaph: this.epitaph,
      hummersOut: this.hummersOut(),
      weather: this.weatherSnapshot(),
      daylight: this.daylight(),
      day: Math.floor(this.playTicks / DAY_TICKS) + 1,
      playTimeSeconds: this.playTicks * DT,
      editCount: this.world.editCount,
      loadedChunks: this.world.loadedChunkCount,
      hasSave: this.hasSave,
      lastSaveTick: this.lastSaveTick,
      deaths: this.stats.deaths,
      stats: Object.freeze({ mined: this.stats.mined, placed: this.stats.placed, crafted: this.stats.crafted, kills: this.stats.kills, deaths: this.stats.deaths, eaten: this.stats.eaten, minedByKey: Object.freeze({ ...this.stats.minedByKey }) }),
      met: this.metList,
      chatLog: Object.freeze([...this.chatLog]),
      biome: BIOME_NAMES[this.world.biomeAt(Math.floor(player.position.x), Math.floor(player.position.z))] ?? "Meadow",
      realm: realmAt(player.position.z),
      sinking: this.poolTicks / STILLPOOL_TICKS,
      gliding: this.gliding,
      peaceful: this.peaceful,
      dawn: this.dawn,
      explosions: Object.freeze([...this.explosions]),
      milestones: Object.freeze([...this.unlocked]),
      toast: this.toast === null ? null : Object.freeze({ title: this.toast.title, description: this.toast.description, item: this.toast.item, label: this.toast.label }),
      discovered: this.discovered.size,
      waymarks: this.currentWaymarks(),
      heading: this.heading,
    });
  }

  // --- Public API -------------------------------------------------------------------------

  advance(seconds: number): number {
    if (this.isDisposed || !Number.isFinite(seconds) || seconds < 0) return 0;
    this.accumulator += seconds;
    let steps = 0;
    while (this.accumulator >= DT - 1e-9 && steps < MAX_STEPS) {
      this.accumulator -= DT;
      const result = this.runtime.stepExact(1);
      if (!result.ok) break;
      steps += 1;
    }
    if (steps === MAX_STEPS) this.accumulator = 0;
    return steps;
  }

  present(timestampMs: number): boolean {
    if (this.isDisposed || !this.presentationStarted || !Number.isFinite(timestampMs) || timestampMs < 0) return false;
    this.lastTimestamp = Math.max(timestampMs, this.lastTimestamp + 1);
    return this.frames.deliver(this.lastTimestamp);
  }

  start(): void { if (!this.isDisposed) this.actions.press("start"); }
  continueWorld(): void { if (!this.isDisposed) this.actions.press("continue"); }

  setMove(x: number, z: number): void {
    if (this.isDisposed) return;
    const cx = clampUnit(x);
    const cz = clampUnit(z);
    const magnitude = Math.hypot(cx, cz);
    const scale = magnitude > 1 ? (1 - 1e-6) / magnitude : 1;
    this.movement.setMovement(cx * scale, cz * scale);
  }

  setLook(yaw: number, pitch: number): void {
    if (this.isDisposed || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    this.player.yaw = yaw;
    this.player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitch));
  }

  look(deltaYaw: number, deltaPitch: number): void {
    if (this.screen !== "none" || this.phase !== "playing") return;
    this.setLook(this.player.yaw + deltaYaw, this.player.pitch + deltaPitch);
  }

  setHeld(patch: Partial<HeldInput>): void {
    if (this.isDisposed) return;
    const next = Object.freeze({ attack: patch.attack ?? this.held.attack, use: patch.use ?? this.held.use, sprint: patch.sprint ?? this.held.sprint, sneak: patch.sneak ?? this.held.sneak, jump: patch.jump ?? this.held.jump });
    if (patch.attack === true && !this.held.attack) this.pressed.add("attack-start");
    if (patch.use === true && !this.held.use) this.pressed.add("use-start");
    if (patch.jump === true && !this.held.jump) this.pressed.add("jump");
    this.held = next;
  }

  press(action: Action): void {
    if (this.isDisposed || !ACTIONS.includes(action)) return;
    if (action === "attack-start") { this.pressed.add("attack-start"); }
    if (action === "use-start") { this.pressed.add("use-start"); }
    this.actions.press(action);
  }

  setTimeOfDay(fraction: number): void {
    if (this.isDisposed || !Number.isFinite(fraction)) return;
    this.timeTicks = Math.round(((fraction % 1) + 1) % 1 * DAY_TICKS);
    this.emit("time-set", PLAYER_ID, fraction);
    this.publishFrame();
  }

  loadScenario(id: Scenario): void {
    if (this.isDisposed) return;
    if (this.phase === "title") { this.newWorld(); this.transition("playing", "qa-scenario"); }
    if (this.phase === "dead") this.respawn();
    if (this.phase === "paused") this.transition("playing", "qa-scenario");
    if (this.screen !== "none") this.closeScreen();
    this.riding = null; this.mounted = null; this.aboard = null;
    this.bobber = null;
    const player = this.player;
    player.velocity = vec3(0, 0, 0);
    const lookAt = (block: Vec3, standing: Vec3): void => {
      player.position = standing;
      const eye = vec3(standing.x, standing.y + TUNING.eyeHeight, standing.z);
      const dx = block.x + 0.5 - eye.x; const dy = block.y + 0.5 - eye.y; const dz = block.z + 0.5 - eye.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.max(-1.4, Math.min(1.4, Math.atan2(dy, Math.hypot(dx, dz))));
    };
    const standBeside = (block: Vec3, keep: number | null): void => {
      for (let dx = 1; dx <= 2; dx += 1) for (let dy = 0; dy < 2; dy += 1) { const id = this.world.get(block.x + dx, block.y + dy, block.z); if (id !== AIR && id !== keep) this.world.set(block.x + dx, block.y + dy, block.z, AIR); }
      for (let dx = 1; dx <= 2; dx += 1) if (!this.world.isSolid(block.x + dx, block.y - 1, block.z)) this.world.set(block.x + dx, block.y - 1, block.z, STONE);
      lookAt(block, vec3(block.x + 2.5, block.y, block.z + 0.5));
    };
    const pocketBeside = (blockId: number): void => { const block = this.world.findNearest(blockId, this.spawn, 40); if (block === null) { player.position = this.spawn; return; } standBeside(block, null); };
    const placeInFront = (id: number): Vec3 => {
      const x = Math.floor(this.spawn.x);
      const z = Math.floor(this.spawn.z) - 2;
      const ground = this.world.topSolid(Math.floor(this.spawn.x), Math.floor(this.spawn.z));
      for (let dz = 0; dz >= -3; dz -= 1) for (let dy = 1; dy <= 3; dy += 1) if (this.world.get(x, ground + dy, Math.floor(this.spawn.z) + dz) !== AIR) this.world.set(x, ground + dy, Math.floor(this.spawn.z) + dz, AIR);
      for (let dz = 0; dz >= -3; dz -= 1) if (!this.world.isSolid(x, ground, Math.floor(this.spawn.z) + dz)) this.world.set(x, ground, Math.floor(this.spawn.z) + dz, STONE);
      const y = ground + 1;
      this.world.set(x, y, z, id);
      lookAt(vec3(x, y, z), vec3(this.spawn.x, ground + 1, this.spawn.z));
      return vec3(x, y, z);
    };
    switch (id) {
      case "spawn": player.position = this.spawn; player.yaw = 0; player.pitch = 0; break;
      case "tree": { const log = this.world.findNearest(LOG, this.spawn, 48); if (log === null) { player.position = this.spawn; break; } let bottom = log.y; while (bottom > 0 && this.world.get(log.x, bottom - 1, log.z) === LOG) bottom -= 1; standBeside(vec3(log.x, bottom, log.z), LOG); break; }
      case "stone": pocketBeside(STONE); break;
      case "iron": pocketBeside(IRON_ORE); break;
      case "diamond": { let block = this.world.findNearest(DIAMOND_ORE, this.spawn, 40); if (block === null) { const x = Math.floor(this.spawn.x); const z = Math.floor(this.spawn.z); this.world.set(x, 8, z, DIAMOND_ORE); block = vec3(x, 8, z); } standBeside(block, null); break; }
      case "cliff": player.position = vec3(this.spawn.x, this.spawn.y + 14, this.spawn.z); player.pitch = -0.6; player.fallStart = player.position.y; break;
      case "water": { const water = this.world.findNearest(WATER, this.spawn, 48); player.position = water === null ? this.spawn : vec3(water.x + 0.5, SEA_LEVEL + 3, water.z + 0.5); player.pitch = -0.5; break; }
      case "cave": { const x = Math.floor(this.spawn.x); const z = Math.floor(this.spawn.z); for (let y = 20; y <= 23; y += 1) for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) this.world.set(x + dx, y, z + dz, AIR); for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) if (!this.world.isSolid(x + dx, 19, z + dz)) this.world.set(x + dx, 19, z + dz, STONE); player.position = vec3(x + 0.5, 20, z + 0.5); player.yaw = 0; player.pitch = 0; break; }
      case "night": player.position = this.spawn; this.setTimeOfDay(0.85); break;
      case "crafting": { placeInFront(CRAFTING_TABLE); this.give("oak_log", 8); this.give("cobblestone", 16); this.give("coal", 4); break; }
      case "furnace": { placeInFront(FURNACE); this.give("iron_ore", 4); this.give("coal", 4); this.give("cobblestone", 8); break; }
      case "chest": { placeInFront(CHEST); this.give("cobblestone", 8); break; }
      case "homestead": {
        // A flat yard south of camp with one of everything a homestead is built from, for QA and tests.
        const ox = Math.floor(this.spawn.x);
        const oz = Math.floor(this.spawn.z);
        const ground = this.world.topSolid(ox, oz);
        for (let dx = -6; dx <= 6; dx += 1) for (let dz = -10; dz <= 2; dz += 1) {
          for (let dy = 1; dy <= 6; dy += 1) if (this.world.get(ox + dx, ground + dy, oz + dz) !== AIR) this.world.set(ox + dx, ground + dy, oz + dz, AIR);
          this.world.set(ox + dx, ground, oz + dz, GRASS);
          if (!this.world.isSolid(ox + dx, ground - 1, oz + dz)) this.world.set(ox + dx, ground - 1, oz + dz, DIRT);
        }
        const y = ground + 1;
        // Field: a water channel with two tilled rows either side, sungrain at every stage.
        for (let dz = -8; dz <= -5; dz += 1) {
          this.world.set(ox - 4, ground, oz + dz, WATER);
          for (const dx of [-6, -5, -3, -2]) { this.world.set(ox + dx, ground, oz + dz, TILLED_SOIL_WET); this.world.set(ox + dx, y, oz + dz, SUNGRAIN + ((dz + 8) & 3)); }
        }
        // Pen: a fence ring with a gap.
        for (let dx = 2; dx <= 5; dx += 1) for (let dz = -8; dz <= -5; dz += 1) if ((dx === 2 || dx === 5 || dz === -8 || dz === -5) && !(dx === 2 && dz === -6)) this.world.set(ox + dx, y, oz + dz, OAK_FENCE);
        // Porch: plank wall with a door, a lantern, a slab step, stairs up to a ladder tower.
        for (let dx = -1; dx <= 1; dx += 1) for (let dy = 0; dy <= 2; dy += 1) this.world.set(ox + dx, y + dy, oz - 4, PLANKS);
        this.world.set(ox, y, oz - 4, OAK_DOOR + 0);
        this.world.set(ox, y + 1, oz - 4, OAK_DOOR + 8);
        this.world.set(ox + 1, y, oz - 3, LANTERN);
        this.world.set(ox - 2, y, oz - 3, OAK_SLAB);
        this.world.set(ox - 2, y, oz - 2, OAK_STAIRS + 0);
        this.world.set(ox + 3, y, oz - 2, OAK_STAIRS + 1);
        this.world.set(ox + 4, y, oz - 2, PLANKS);
        this.world.set(ox + 4, y + 1, oz - 2, OAK_SLAB + 1);
        for (let dy = 0; dy <= 3; dy += 1) { this.world.set(ox + 3, y + dy, oz, STONE); this.world.set(ox + 2, y + dy, oz, LADDER + 1); }
        this.world.set(ox - 3, y, oz - 2, DEWBERRY_BUSH_RIPE);
        this.world.set(ox - 4, y, oz - 2, DEWBERRY_BUSH);
        player.position = vec3(ox + 0.5, y, oz + 0.5);
        player.yaw = 0; player.pitch = -0.12;
        player.velocity = vec3(0, 0, 0);
        break;
      }
      case "basin": {
        // A level stone floor under open air, for watching liquids run.
        const ox = Math.floor(this.spawn.x);
        const oz = Math.floor(this.spawn.z);
        // Coming back from far off, the ground at spawn may have been let go: have it back before it is levelled.
        this.loadChunksAround(this.spawn, 2, Number.POSITIVE_INFINITY);
        const ground = this.world.topSolid(ox, oz);
        for (let dz = -12; dz <= 12; dz += 1) for (let dx = -12; dx <= 12; dx += 1) {
          for (let dy = 10; dy >= 1; dy -= 1) if (this.world.get(ox + dx, ground + dy, oz + dz) !== AIR) this.world.set(ox + dx, ground + dy, oz + dz, AIR);
          this.world.set(ox + dx, ground, oz + dz, Math.max(Math.abs(dx), Math.abs(dz)) === 12 ? STONE_BRICKS : STONE);
          if (Math.max(Math.abs(dx), Math.abs(dz)) === 12) this.world.set(ox + dx, ground + 1, oz + dz, STONE_BRICKS);
        }
        this.blockUpdates = [];
        this.fluidTicks.clear();
        player.position = vec3(ox + 0.5, ground + 1, oz + 0.5);
        player.yaw = 0; player.pitch = 0;
        this.give("bucket", 1); this.give("water_bucket", 1); this.give("lava_bucket", 1);
        break;
      }
      case "gloam": {
        // Stand on the isle of the Gloam nearest the place that answers to spawn, a few steps in from its rim.
        const ox = Math.floor(this.spawn.x); const oz = Math.floor(this.spawn.z) + GLOAM_Z;
        const firm = (x: number, z: number): boolean => [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => this.world.generator.column(x + dx!, z + dz!).height >= 0);
        let found: readonly [number, number] = [ox, oz];
        search: for (let ring = 0; ring <= 80; ring += 1) for (let dx = -ring; dx <= ring; dx += 1) for (let dz = -ring; dz <= ring; dz += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring || !firm(ox + dx * 4, oz + dz * 4)) continue;
          found = [ox + dx * 4, oz + dz * 4];
          break search;
        }
        this.loadChunksAround(vec3(found[0] + 0.5, 64, found[1] + 0.5), this.simulationDistance, Number.POSITIVE_INFINITY);
        // Open turf, not the crown of a glowbough.
        let [x, z] = found;
        for (let step = 0; step < 12 && this.world.topSolid(x, z) !== this.world.generator.column(x, z).height; step += 1) x += 1;
        player.position = vec3(x + 0.5, this.world.topSolid(x, z) + 1, z + 0.5);
        break;
      }
      case "landmark": case "tower": case "camp": case "shrine": case "hut": case "stones": case "plot": case "hamlet": case "delving": {
        // Stand a few steps north of the nearest landmark (of that kind), looking at it.
        const structure = id === "landmark" ? this.world.nearestStructure(this.spawn.x, this.spawn.z, 3) : this.world.nearestStructure(this.spawn.x, this.spawn.z, id === "hamlet" || id === "delving" ? 24 : 8, id);
        if (structure === null) { player.position = this.spawn; break; }
        const x = structure.x;
        this.loadChunksAround(vec3(x + 0.5, structure.y, structure.z + 0.5), this.simulationDistance, Number.POSITIVE_INFINITY);
        // The first open column north of the footprint: tree crowns make poor vantage points.
        // A delving shows above ground only as its headframe.
        let z = structure.z - (structure.kind === "delving" ? 2 : structure.radius) - 3;
        for (let step = 0; step < 5 && this.world.topSolid(x, z) !== this.world.generator.column(x, z).height; step += 1) z -= 1;
        lookAt(vec3(structure.x, structure.y + 1, structure.z), vec3(x + 0.5, this.world.topSolid(x, z) + 1, z + 0.5));
        break;
      }
      case "mobs": { player.position = this.spawn; player.yaw = 0; player.pitch = 0; const x = Math.floor(this.spawn.x); const z = Math.floor(this.spawn.z) - 4; this.mobs.push(createMob(this.nextEntityId++, "snuffler", vec3(x + 0.5, this.world.topSolid(x, z) + 1, z + 0.5))); this.mobs.push(createMob(this.nextEntityId++, "gloomkin", vec3(x + 2.5, this.world.topSolid(x + 2, z) + 1, z + 0.5))); break; }
    }
    this.miningProgress = 0;
    // A scenario starts at rest: whatever fall or flight it interrupted is forgotten (the cliff keeps the height it sets).
    player.velocity = vec3(0, 0, 0);
    player.fallStart = player.position.y;
    if (this.gliding) { this.gliding = false; this.glideTicks = 0; }
    this.loadChunksAround(player.position, this.simulationDistance, Number.POSITIVE_INFINITY);
    this.updateTarget();
    this.publishFrame();
    this.emit("scenario-loaded", id);
    void COBBLESTONE; void TORCH;
  }

  events(): readonly CraftlandsEvent[] { return Object.freeze([...this.collected]); }
  ruleFailures(): readonly Readonly<{ tick: number; message: string }>[] { return Object.freeze([...this.ruleFailureList]); }
  errors(): readonly RuntimeErrorRecord[] { return Object.freeze([...this.errorRecords]); }
  debugSnapshot(): DebugSnapshot | null { return this.lastDebug; }
  inspectRuntime(): CraftlandsRuntimeInspection {
    const life = this.runtime.inspectLifecycle();
    return Object.freeze({ lifecycleState: life.state, installedFeatureIds: Object.freeze([...life.installedFeatureIds]), scheduleSystemIds: Object.freeze(life.scheduleReport.map(({ systemId }) => systemId)), schedulerTick: this.runtime.tick, debugProviders: this.debug.disposed ? Object.freeze([]) : this.debug.inspect().providerIds });
  }
  inspectRenderer(): CraftlandsRendererInspection | null { return this.renderer?.inspect() ?? null; }
  blockAt(x: number, y: number, z: number): string { return this.world.definition(Math.floor(x), Math.floor(y), Math.floor(z)).key; }
  skylineAt(x: number, z: number): Readonly<{ ground: number; groundKey: string; top: number; topKey: string; beacon: number }> | null {
    const bx = Math.floor(x); const bz = Math.floor(z);
    const skyline = this.world.skyline(Math.floor(bx / CHUNK), Math.floor(bz / CHUNK));
    if (skyline === undefined) return null;
    const at = ((((bz % CHUNK) + CHUNK) % CHUNK >> 2) * 4 + (((bx % CHUNK) + CHUNK) % CHUNK >> 2)) * SKYLINE_STRIDE;
    return Object.freeze({ ground: skyline[at]!, groundKey: blockById(skyline[at + 1]!).key, top: skyline[at + 2]!, topKey: blockById(skyline[at + 3]!).key, beacon: skyline[at + 4]! });
  }
  places(): readonly Place[] {
    const position = this.player.position;
    const here = realmAt(position.z) === "gloam";
    const listed: { place: Place; distance: number }[] = [];
    const list = (key: string, rumour: boolean): void => {
      const [cellX, cellZ] = key.split(",").map(Number);
      const structure = Number.isSafeInteger(cellX) && Number.isSafeInteger(cellZ) ? this.world.generator.structureInCell(cellX!, cellZ!) : null;
      if (structure === null) return;
      listed.push({ place: Object.freeze({ id: rumour ? `rumour:${key}` : key, kind: structure.kind, name: rumour ? `Told of: ${LANDMARK_RUMOUR[structure.kind]}` : structure.name, icon: rumour ? "bottled_note" : LANDMARK_ICON[structure.kind], x: structure.x + 0.5, z: structure.z + 0.5, rumour, gloam: realmAt(structure.z) === "gloam", asksMet: rumour ? 0 : this.asks.get(key)?.count ?? 0 }), distance: Math.hypot(structure.x + 0.5 - position.x, structure.z + 0.5 - position.z) });
    };
    for (const key of this.discovered) list(key, false);
    for (const key of this.rumoured) list(key, true);
    // The wayfarer's own marked signposts stand among them, under what they say.
    for (const [key, sign] of this.signs) if (sign.mark === true) listed.push({ place: Object.freeze({ id: `sign:${key}`, kind: "sign", name: signMarkName(sign.lines), icon: "signpost", x: sign.x + 0.5, z: sign.z + 0.5, rumour: false, gloam: realmAt(sign.z) === "gloam", asksMet: 0 }), distance: Math.hypot(sign.x + 0.5 - position.x, sign.z + 0.5 - position.z) });
    listed.sort((a, b) => Number(a.place.gloam !== here) - Number(b.place.gloam !== here) || a.distance - b.distance);
    return Object.freeze(listed.map((entry) => entry.place));
  }
  nearestLandmark(kind?: StructureKind): Structure | null { return this.world.nearestStructure(this.player.position.x, this.player.position.z, kind === undefined ? 3 : 8, kind); }
  inspectWorld(): CraftlandsWorldInspection { return Object.freeze({ seed: this.world.seed, loadedChunks: this.world.loadedChunkCount, editCount: this.world.editCount, spawn: this.spawn, blockEntities: this.world.blockEntities.size, simulationDistance: this.simulationDistance }); }
  inspectSave(): CraftlandsSaveInspection { return Object.freeze({ ready: this.saveReady, lastLoad: this.lastLoad, lastSave: this.lastSave, hasSave: this.hasSave, editCount: this.world.editCount }); }
  inspectInventory(): Readonly<Record<string, number>> { const result: Record<string, number> = {}; for (const slot of this.inventory.slots) if (slot !== null) result[slot.key] = (result[slot.key] ?? 0) + slot.count; return Object.freeze(result); }
  inspectLeaks(): CraftlandsLeakInspection { return Object.freeze({ activeListeners: this.listeners.size, activeFeatures: this.isDisposed ? 0 : this.runtime.inspectLifecycle().installedFeatureIds.length, disposed: this.isDisposed }); }
  subscribe(listener: (event: CraftlandsEvent) => void): () => void { if (this.isDisposed) return () => undefined; this.listeners.add(listener); return () => this.listeners.delete(listener); }
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    void this.runtime.shutdown();
    this.movement.dispose();
    this.actions.dispose();
    this.listeners.clear();
    this.pressed.clear();
  }
}

export function createCraftlandsGame(options: CraftlandsGameOptions): CraftlandsGame {
  return new Game(options);
}

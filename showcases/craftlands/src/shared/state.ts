/** Snapshot and input types shared by the rules, renderer, HUD and tests. Authority-neutral. */
import type { SlotValue } from "./inventory.js";
import type { MobKind } from "./mobs.js";
import type { Vec3 } from "./world.js";

export type Phase = "title" | "playing" | "paused" | "dead";
export type Screen = "none" | "inventory" | "crafting" | "furnace" | "chest" | "barter" | "chat" | "sign" | "easel";
export type GameMode = "survival" | "creative";
export type Action =
  | "jump" | "jump-end" | "attack-start" | "attack-end" | "use-start" | "use-end" | "sprint-start" | "sprint-end" | "sneak-start" | "sneak-end"
  | "select-1" | "select-2" | "select-3" | "select-4" | "select-5" | "select-6" | "select-7" | "select-8" | "select-9"
  | "next-slot" | "previous-slot" | "drop" | "inventory" | "escape" | "start" | "continue" | "respawn" | "save" | "quit" | "toggle-perspective" | "toggle-debug" | "toggle-hud" | "chat" | "fly-toggle" | "pick";
export type WeatherKind = "clear" | "rain";
export type Scenario = "spawn" | "tree" | "stone" | "iron" | "diamond" | "cliff" | "water" | "cave" | "night" | "crafting" | "furnace" | "chest" | "mobs" | "homestead" | "basin" | "landmark" | "tower" | "camp" | "shrine" | "hut" | "hamlet" | "delving" | "gloam" | "stones" | "plot";

export interface HeldInput { readonly attack: boolean; readonly use: boolean; readonly sprint: boolean; readonly sneak: boolean; readonly jump: boolean; }
export interface MoveInput { readonly x: number; readonly z: number; }

export interface TargetSnapshot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly normal: Vec3;
  readonly blockKey: string;
  readonly blockName: string;
  readonly distance: number;
}

export interface PlayerSnapshot {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly yaw: number;
  readonly pitch: number;
  readonly grounded: boolean;
  readonly inWater: boolean;
  readonly eyeInWater: boolean;
  readonly inLava: boolean;
  readonly sprinting: boolean;
  readonly sneaking: boolean;
  readonly flying: boolean;
  readonly health: number;
  readonly maximumHealth: number;
  readonly hunger: number;
  readonly saturation: number;
  readonly air: number;
  readonly xp: number;
  readonly level: number;
  readonly xpProgress: number;
  readonly hurtTicks: number;
  readonly eyeHeight: number;
  readonly walkPhase: number;
}

export interface ItemEntitySnapshot { readonly id: number; readonly key: string; readonly count: number; readonly position: Vec3; readonly age: number; }

export interface MobSnapshot {
  readonly id: number;
  readonly kind: MobKind;
  readonly position: Vec3;
  readonly yaw: number;
  readonly headYaw: number;
  readonly walkPhase: number;
  readonly hurtTicks: number;
  readonly deadTicks: number;
  readonly swell: number;
  readonly sunstruck: boolean;
  readonly health: number;
  /** Still growing: drawn small, and drops nothing. */
  readonly young: boolean;
  /** A tuftram clipped of its fleece, until it grows back. */
  readonly shorn: boolean;
  /** A loper wearing a riding pad. */
  readonly saddled: boolean;
  /** Fed and looking for another of its kind. */
  readonly fond: boolean;
  /** A snuffler that has taken to the wayfarer; whether it has been told to wait; and whether it is scrabbling over a find. */
  readonly friend: boolean;
  readonly staying: boolean;
  readonly scrabbling: boolean;
}

export interface FurnaceSnapshot { readonly x: number; readonly y: number; readonly z: number; readonly input: SlotValue; readonly fuel: SlotValue; readonly output: SlotValue; readonly burnFraction: number; readonly progressFraction: number; }

export interface CraftlandsSnapshot {
  readonly tick: number;
  readonly time: number;
  readonly phase: Phase;
  readonly screen: Screen;
  readonly mode: GameMode;
  readonly seed: number;
  readonly spawn: Vec3;
  readonly player: PlayerSnapshot;
  readonly move: MoveInput;
  readonly held: HeldInput;
  readonly target: TargetSnapshot | null;
  readonly mining: Readonly<{ readonly progress: number; readonly blockKey: string | null }>;
  readonly selectedSlot: number;
  readonly hotbar: readonly SlotValue[];
  readonly inventory: readonly SlotValue[];
  readonly cursor: SlotValue;
  readonly craftGrid: readonly SlotValue[];
  /** Worn armour: head, body, legs, feet. */
  readonly armor: readonly SlotValue[];
  /** Defence points of the worn armour; each turns aside four percent of a blow. */
  readonly defence: number;
  readonly craftResult: SlotValue;
  readonly furnace: FurnaceSnapshot | null;
  readonly chest: readonly SlotValue[] | null;
  readonly heldItem: SlotValue;
  readonly items: readonly ItemEntitySnapshot[];
  readonly orbs: readonly Readonly<{ readonly id: number; readonly position: Vec3; readonly value: number }>[];
  /** What using the thing under the reticle would do right now, in a few words; `urgent` asks for it at once. */
  readonly prompt: Readonly<{ readonly text: string; readonly urgent: boolean }> | null;
  /** Lit sporekegs: `fuse` is the ticks left before each goes up. */
  readonly kegs: readonly Readonly<{ readonly id: number; readonly position: Vec3; readonly fuse: number }>[];
  /** Boulders in the air. */
  readonly boulders: readonly Readonly<{ readonly id: number; readonly position: Vec3 }>[];
  /** Chimes near the wayfarer that have been tuned off their lowest note, with the step each is set to. */
  readonly chimes: readonly Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly note: number }>[];
  /** Cookfires near the wayfarer and what lies cooking on each. */
  readonly cookfires: readonly Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly items: readonly string[] }>[];
  /** Signposts near enough to read: where each stands, which way its board runs, and what is written on it. */
  readonly signs: readonly Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly turned: boolean; readonly lines: readonly string[] }>[];
  /** The signpost being written on while the sign screen is open. */
  /** The painted hangings near the wayfarer: where each is, which wall it lies against (0 north, 1 east, 2 south, 3 west), and its picture (256 hex digits, row by row). */
  readonly hangings: readonly Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly side: number; readonly cells: string }>[];
  /** The hanging being painted while the easel screen is open: its picture so far, and which of the sixteen paints are to hand. */
  readonly painting: Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly cells: string; readonly paints: readonly boolean[] }> | null;
  readonly writing: Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly lines: readonly string[]; readonly mark: boolean }> | null;
  /** Tonic effects at work on the wayfarer. */
  readonly effects: readonly Readonly<{ readonly kind: string; readonly name: string; readonly ticks: number; readonly total: number }>[];
  /** The roused creature near enough to fight, or null. */
  readonly boss: Readonly<{ readonly id: number; readonly name: string; readonly health: number; readonly maxHealth: number }> | null;
  /** The peddler being bartered with and what they have set out; `stock` is how many times the pack can cover each swap. */
  readonly barter: Readonly<{ readonly name: string; readonly offers: readonly Readonly<{ readonly give: Readonly<{ key: string; count: number }>; readonly get: Readonly<{ key: string; count: number }>; readonly stock: number }>[]; readonly ask: HamletAsk | null }> | null;
  /** The angling rod's float while it is out: in the air, riding the water (dipping while a catch is on), or caught on something. */
  readonly bobber: Readonly<{ readonly position: Vec3; readonly state: "flying" | "floating" | "snagged"; readonly biting: boolean }> | null;
  /** Skiffs afloat or beached; `position` is the middle of the hull's underside. */
  readonly skiffs: readonly Readonly<{ readonly id: number; readonly position: Vec3; readonly yaw: number }>[];
  /** Id of the skiff the wayfarer is sitting in, if any. */
  readonly riding: number | null;
  /** Id of the loper the wayfarer is riding, if any. */
  readonly mount: number | null;
  /** Ticks left of a paddleback's tow; zero when not towed. */
  readonly tow: number;
  /** Shelves in view with something on them: the wall each hangs on, and the item keys standing left and right ("" for a bare place). */
  readonly shelves: readonly Readonly<{ readonly x: number; readonly y: number; readonly z: number; readonly facing: number; readonly items: readonly string[] }>[];
  /** Trundles on their tracks; `position` is the middle of the wheels' footing, `speed` is along the line (blocks a second). */
  readonly trundles: readonly Readonly<{ readonly id: number; readonly position: Vec3; readonly yaw: number; readonly pitch: number; readonly speed: number }>[];
  /** Id of the trundle the wayfarer is sitting in, if any. */
  readonly aboard: number | null;
  readonly quills: readonly Readonly<{ readonly id: number; readonly position: Vec3; readonly velocity: Vec3; readonly stuck: boolean }>[];
  readonly mobs: readonly MobSnapshot[];
  readonly eating: number;
  readonly swing: number;
  readonly thirdPerson: boolean;
  readonly perspective: number;
  readonly debug: boolean;
  readonly hudHidden: boolean;
  /** How far the thornbow is drawn, 0 (slack) to 1 (full). */
  readonly bowDraw: number;
  /** What is said over the wayfarer while they lie fallen (what it was that did for them); empty otherwise. */
  readonly epitaph: string;
  /** Whether hummers are abroad from their skeps: by day, in the dry. */
  readonly hummersOut: boolean;
  /** Whether a buckler is held up. */
  readonly guarding: boolean;
  readonly timeOfDay: number;
  /** `rain` eases 0…1 as a shower rolls in; `exposed` is whether the eye is under open sky; frozen biomes snow and dunes stay dry. */
  readonly weather: Readonly<{ readonly kind: WeatherKind; readonly rain: number; readonly exposed: boolean; readonly snowing: boolean; readonly dry: boolean; /** True while this shower is a storm: darker, with lightning. */ readonly storm: boolean; /** How thick a morning mist stands about the wayfarer, 0 to 1. */ readonly mist: number }>;
  readonly daylight: number;
  readonly day: number;
  readonly playTimeSeconds: number;
  readonly editCount: number;
  readonly loadedChunks: number;
  readonly hasSave: boolean;
  readonly lastSaveTick: number | null;
  readonly deaths: number;
  readonly stats: Readonly<{ readonly mined: number; readonly placed: number; readonly crafted: number; readonly kills: number; readonly deaths: number; readonly eaten: number; readonly minedByKey: Readonly<Record<string, number>> }>;
  /** Kinds of creature the wayfarer has come close to, for the journal. */
  readonly met: readonly string[];
  readonly chatLog: readonly string[];
  readonly biome: string;
  /** Which realm the wayfarer is in, and how far a stillpool has drawn them under (0 to 1) on the way to the other. */
  readonly realm: "waking" | "gloam";
  readonly sinking: number;
  /** True while /peace is on: nothing hostile spawns. */
  readonly peaceful: boolean;
  /** How far the Gloam's morning has come, 0 (its old dusk) to 1 (a daystar holds the day there). */
  readonly dawn: number;
  /** True while a driftwing is spread and carrying the wayfarer. */
  readonly gliding: boolean;
  readonly explosions: readonly Vec3[];
  readonly milestones: readonly string[];
  readonly toast: Readonly<{ readonly title: string; readonly description: string; readonly item: string; readonly label: string }> | null;
  /** Landmarks the wayfarer has come across so far. */
  readonly discovered: number;
  /** Places worth walking back to, for the compass ribbon: camp, where the wayfarer last fell, and nearby discoveries. */
  readonly waymarks: readonly Waymark[];
  /** The id of the place made the wayfarer's heading (a `Place` id), or null. */
  readonly heading: string | null;
}

/** The eight bearings, clockwise from north, and the one a step of (dx east, dz south) lies along. */
export const BEARINGS: readonly string[] = Object.freeze(["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"]);
export function bearingOf(dx: number, dz: number): string { return BEARINGS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) % 8]!; }

/** A place in the journal: a landmark found, or one a bottled note has told of. */
/** What the hamlet a peddler keeps is asking for just now. */
export interface HamletAsk {
  readonly hamlet: string;
  readonly want: Readonly<{ key: string; count: number }>;
  readonly thanks: Readonly<{ key: string; count: number }>;
  /** The pack holds what is asked. */
  readonly covered: boolean;
  /** Already brought: nothing more is asked until the hamlet thinks of something else. */
  readonly met: boolean;
  /** Days left, today counted, before it does. */
  readonly days: number;
}

/** A line of the wayfarer's chronicle: something worth telling, and the day it happened. */
export interface DayNote { readonly day: number; readonly text: string }

export interface Place {
  readonly id: string;
  readonly kind: string;
  /** Its own name once found; what the note called it until then. */
  readonly name: string;
  readonly icon: string;
  readonly x: number;
  readonly z: number;
  readonly rumour: boolean;
  readonly gloam: boolean;
  /** How many of a hamlet's asks have been met; 0 for any other place. */
  readonly asksMet: number;
}

export interface Waymark {
  readonly id: string;
  /** "camp", "fall", or a landmark kind. */
  readonly kind: string;
  readonly name: string;
  /** Item key for the mark's icon; empty for the fall mark, which is drawn plainly. */
  readonly icon: string;
  readonly x: number;
  readonly z: number;
  /** The place the wayfarer has made their heading: ringed on the ribbon, and shown however far off it lies. */
  readonly heading?: boolean;
}

export type CraftlandsEvent = Readonly<{ readonly kind: string; readonly tick: number; readonly subject?: string; readonly value?: number }>;

export const DT = 1 / 60;
export const PLAYER_ID = "wayfarer";
export const SAVE_SLOT = "craftlands-world";
export const SAVE_VERSION = 1;
export const DEFAULT_SEED = 8_675_309;
/** A full day lasts 20 real minutes; ticks at 60 Hz. */
export const DAY_TICKS = 60 * 60 * 20;
export const START_TIME = 0.3;
export const AUTOSAVE_TICKS = 60 * 30;
export const NEUTRAL_MOVE: MoveInput = Object.freeze({ x: 0, z: 0 });
export const NEUTRAL_HELD: HeldInput = Object.freeze({ attack: false, use: false, sprint: false, sneak: false, jump: false });

export const TUNING = Object.freeze({
  halfWidth: 0.3,
  height: 1.8,
  sneakHeight: 1.5,
  eyeHeight: 1.62,
  /** Ledges up to this height are climbed without jumping (slabs, stairs, tilled soil). */
  stepHeight: 0.6,
  /** Ticks between flow steps: water runs about five blocks a second, lava creeps. */
  waterFlowTicks: 12,
  lavaFlowTicks: 45,
  /** Ticks to draw the thornbow fully; a loosed quill flies between the slack and full speeds. */
  bowDrawTicks: 48,
  bowSlackSpeed: 13,
  bowFullSpeed: 34,
  ladderSpeed: 2.4,
  /** Chance per random tick that sungrain advances a stage, on watered and on dry soil. */
  cropGrowthWet: 0.22,
  cropGrowthDry: 0.08,
  bushGrowth: 0.1,
  sneakEyeHeight: 1.27,
  walkSpeed: 4.317,
  sprintSpeed: 5.612,
  sneakSpeed: 1.31,
  flySpeed: 10.9,
  waterSpeed: 2.2,
  airControl: 0.35,
  gravity: 32,
  waterGravity: 6,
  jumpSpeed: 8.9,
  swimSpeed: 3.6,
  terminalSpeed: 78,
  waterTerminalSpeed: 3,
  reach: 4.5,
  creativeReach: 5.5,
  maximumHealth: 20,
  maximumHunger: 20,
  maximumAir: 900,
  regenIntervalTicks: 60 * 4,
  starveIntervalTicks: 60 * 4,
  pickupRadius: 1.5,
  itemPickupDelayTicks: 20,
  dropPickupDelayTicks: 60 * 2,
  eatTicks: 96,
  drinkTicks: 64,
  attackCooldownTicks: 30,
});

export function formatClock(timeOfDay: number): string {
  // Sunrise is at 0.25, noon at 0.5, sunset at 0.75, so the fraction maps straight onto a 24-hour clock.
  const minutes = Math.floor((((timeOfDay % 1) + 1) % 1) * 24 * 60);
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Experience needed to go from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  if (level >= 30) return 112 + (level - 30) * 9;
  if (level >= 15) return 37 + (level - 15) * 5;
  return 7 + level * 2;
}

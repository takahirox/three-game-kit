/**
 * Mob definitions, deterministic AI, spawning and persistence. Authority-neutral: no DOM, no Three.js,
 * no Math.random — every roll comes from the context's seeded rng so a server would step identically.
 */
import { AIR, GLOAM_TURF, GRASS, WATER, blockById } from "./blocks.js";
import { hash3 } from "./noise.js";
import { bodyInLiquid, moveWithCollision, vec3 } from "./physics.js";
import { BIOME, HEIGHT, realmAt } from "./terrain.js";
import type { Vec3, World } from "./world.js";

export type MobKind = "mossback" | "snuffler" | "tuftram" | "pipwing" | "finlet" | "loper" | "peddler" | "gloomkin" | "sporecap" | "thornback" | "stonewake" | "driftling" | "squall" | "paddleback" | "stiltwader";

export interface MobDrop { readonly key: string; readonly min: number; readonly max: number; }

export interface MobDefinition {
  readonly kind: MobKind;
  readonly name: string;
  readonly halfWidth: number;
  readonly height: number;
  readonly eyeHeight: number;
  readonly maxHealth: number;
  /** Walking speed in metres per second. */
  readonly speed: number;
  readonly hostile: boolean;
  readonly drops: readonly MobDrop[];
  readonly xp: number;
  readonly attackDamage: number;
  readonly attackReach: number;
  /** The treat a gentle creature follows, and that makes two of them pair off; null for dusk creatures. */
  readonly favourite: string | null;
  /** Lives in water: swims instead of walking, and cannot last long out of it. */
  readonly aquatic: boolean;
  /** Goes where it likes through the air. */
  readonly flies: boolean;
  /** Hangs in the air a little way over the ground, and never falls. */
  readonly floats: boolean;
  /** Keeps to a post, turns to face a visitor, and cannot be harmed. */
  readonly steadfast: boolean;
  /** Roused rather than met by chance: never spawns or thins out on its own, and its health shows across the top of the view. */
  readonly boss: boolean;
}

/** What a wayfarer's journal says of each creature once they have met one, in the order the journal lists them. */
export const MOB_NOTES: Readonly<Record<MobKind, string>> = Object.freeze({
  mossback: "Grazes the meadows under a shell of living moss. Slow and mild.",
  snuffler: "A quick striped burrower with its nose always down. One won over with dewberries will keep at heel.",
  tuftram: "Shaggy, horned and hill-bred. Shears take its fleece without harm, and it grows back.",
  pipwing: "A small crested ground bird that flutters down from heights rather than fall.",
  loper: "Long-legged and proud. A patient hand makes a mount of it.",
  finlet: "Shoals in rivers and shallow seas, silver with an amber back. Takes a baited line.",
  stiltwader: "Stands in the Reedmire's shallows on legs like reeds. Shy of a careless step: go softly.",
  paddleback: "A lone shell rowing the deep sea bed. It will tow a swimmer a while, and share its air.",
  peddler: "Walks between the hamlets under a pack taller than its hat, with things to trade.",
  gloomkin: "Comes out when the light goes, closes in and swipes. Withers in the open day.",
  thornback: "Bark-skinned. Holds its range and flings quills; withers in the open day.",
  sporecap: "A walking mushroom that swells when it is close, and then bursts. What stood near it is gone too.",
  stonewake: "What a wake idol is an idol of. Roused, it is the size of a doorway and does not tire.",
  driftling: "A soft bell hanging in the Gloam's air, trailing ribbons. Mild, and good company.",
  squall: "A dark ray of the Gloam's air, fast and low. It knocks things off edges.",
});

/** Ticks a newborn takes to grow up, a fed adult stays fond, and a parent rests before pairing again. */
export const YOUNG_TICKS = 14400;
export const FOND_TICKS = 900;
export const REST_TICKS = 7200;
/** How long a clipped tuftram takes to grow its fleece back. */
export const SHORN_TICKS = 7200;

function define(kind: MobKind, name: string, options: Omit<MobDefinition, "kind" | "name" | "drops" | "aquatic" | "steadfast" | "boss" | "floats" | "flies"> & { readonly drops: readonly MobDrop[]; readonly aquatic?: boolean; readonly floats?: boolean; readonly flies?: boolean; readonly steadfast?: boolean; readonly boss?: boolean }): MobDefinition {
  return Object.freeze({ kind, name, aquatic: false, steadfast: false, boss: false, floats: false, flies: false, ...options, drops: Object.freeze(options.drops.map((drop) => Object.freeze({ ...drop }))) });
}

/** How near a gloomkin comes before it stops walking and only strikes (its reach is 1.6). */
const GLOOMKIN_STANDOFF = 1;

export const MOB_DEFINITIONS: Readonly<Record<MobKind, MobDefinition>> = Object.freeze({
  mossback: define("mossback", "Mossback", { halfWidth: 0.48, height: 0.85, eyeHeight: 0.45, maxHealth: 12, speed: 1.1, hostile: false, drops: [{ key: "raw_haunch", min: 1, max: 3 }, { key: "hide", min: 0, max: 2 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "sungrain" }),
  snuffler: define("snuffler", "Snuffler", { halfWidth: 0.35, height: 0.8, eyeHeight: 0.6, maxHealth: 8, speed: 1.9, hostile: false, drops: [{ key: "raw_shank", min: 1, max: 3 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "dewberries" }),
  tuftram: define("tuftram", "Tuftram", { halfWidth: 0.45, height: 1.35, eyeHeight: 1.15, maxHealth: 10, speed: 1.5, hostile: false, drops: [{ key: "raw_rib", min: 1, max: 2 }, { key: "white_wool", min: 1, max: 1 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "sungrain" }),
  pipwing: define("pipwing", "Pipwing", { halfWidth: 0.2, height: 0.8, eyeHeight: 0.7, maxHealth: 4, speed: 1.7, hostile: false, drops: [{ key: "raw_fowl", min: 1, max: 1 }, { key: "feather", min: 0, max: 2 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "seeds" }),
  loper: define("loper", "Loper", { halfWidth: 0.42, height: 1.6, eyeHeight: 1.5, maxHealth: 24, speed: 1.8, hostile: false, drops: [{ key: "hide", min: 0, max: 2 }], xp: 3, attackDamage: 0, attackReach: 0, favourite: "apple" }),
  peddler: define("peddler", "Peddler", { halfWidth: 0.3, height: 1.7, eyeHeight: 1.45, maxHealth: 20, speed: 0.9, hostile: false, drops: [], xp: 0, attackDamage: 0, attackReach: 0, favourite: null, steadfast: true }),
  finlet: define("finlet", "Finlet", { halfWidth: 0.2, height: 0.3, eyeHeight: 0.15, maxHealth: 3, speed: 1.5, hostile: false, drops: [{ key: "raw_finlet", min: 1, max: 1 }], xp: 1, attackDamage: 0, attackReach: 0, favourite: null, aquatic: true }),
  gloomkin: define("gloomkin", "Gloomkin", { halfWidth: 0.35, height: 1.7, eyeHeight: 1.35, maxHealth: 20, speed: 2.3, hostile: true, drops: [{ key: "amber_shard", min: 0, max: 2 }], xp: 5, attackDamage: 3, attackReach: 1.6, favourite: null }),
  sporecap: define("sporecap", "Sporecap", { halfWidth: 0.3, height: 1.5, eyeHeight: 0.8, maxHealth: 18, speed: 2.5, hostile: true, drops: [{ key: "spore_powder", min: 0, max: 2 }], xp: 5, attackDamage: 0, attackReach: 3, favourite: null }),
  stonewake: define("stonewake", "Stonewake", { halfWidth: 0.7, height: 2.8, eyeHeight: 2.35, maxHealth: 150, speed: 1.8, hostile: true, drops: [{ key: "wakeheart", min: 1, max: 1 }, { key: "amber_shard", min: 4, max: 8 }], xp: 60, attackDamage: 9, attackReach: 4, favourite: null, boss: true }),
  driftling: define("driftling", "Driftling", { halfWidth: 0.3, height: 0.9, eyeHeight: 0.6, maxHealth: 6, speed: 0.9, hostile: false, drops: [{ key: "drift_silk", min: 1, max: 2 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "starbloom", floats: true }),
  squall: define("squall", "Squall", { halfWidth: 0.4, height: 0.45, eyeHeight: 0.25, maxHealth: 12, speed: 5, hostile: true, drops: [{ key: "feather", min: 1, max: 3 }, { key: "drift_silk", min: 0, max: 1 }], xp: 6, attackDamage: 3, attackReach: 1.4, favourite: null, flies: true }),
  paddleback: define("paddleback", "Paddleback", { halfWidth: 0.55, height: 0.6, eyeHeight: 0.35, maxHealth: 20, speed: 1.1, hostile: false, drops: [], xp: 3, attackDamage: 0, attackReach: 0, favourite: "ribbonweed", aquatic: true }),
  stiltwader: define("stiltwader", "Stiltwader", { halfWidth: 0.25, height: 1.7, eyeHeight: 1.6, maxHealth: 8, speed: 1.3, hostile: false, drops: [{ key: "feather", min: 1, max: 3 }], xp: 2, attackDamage: 0, attackReach: 0, favourite: "raw_finlet" }),
  thornback: define("thornback", "Thornback", { halfWidth: 0.42, height: 1.0, eyeHeight: 0.75, maxHealth: 16, speed: 2.2, hostile: true, drops: [{ key: "quill", min: 0, max: 3 }], xp: 5, attackDamage: 2, attackReach: 1.6, favourite: null }),
});

export const MOB_KINDS: readonly MobKind[] = Object.freeze(Object.keys(MOB_DEFINITIONS) as MobKind[]);

export interface Mob {
  readonly id: number;
  readonly kind: MobKind;
  /** Feet centre. */
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  headYaw: number;
  headPitch: number;
  health: number;
  grounded: boolean;
  inWater: boolean;
  hurtTicks: number;
  /** 0 while alive; counts up after death so the renderer can play the fall-over before removal. */
  deadTicks: number;
  wanderTicks: number;
  wanderYaw: number;
  moving: boolean;
  attackCooldown: number;
  /** Sporecap swell in 60 Hz ticks; it bursts at 90. */
  swell: number;
  /** True while direct daylight is wearing a dusk creature away. */
  sunstruck: boolean;
  sunTicks: number;
  walkPhase: number;
  fallStart: number;
  /** Below zero while young: counts up to zero, when the creature is grown. */
  age: number;
  /** Counts down after a treat; two fond adults of a kind seek each other out. */
  fondTicks: number;
  /** Counts down after pairing before the creature will take a treat again. */
  restTicks: number;
  /** Counts down while a struck gentle creature bolts. */
  panicTicks: number;
  /** Fed or born under the wayfarer's care: never thins out with distance. */
  kept: boolean;
  /** A loper wearing a riding pad will carry the wayfarer. */
  saddled: boolean;
  /** Counts down while a shorn tuftram's fleece grows back; 0 when it is in full fleece. */
  shornTicks: number;
  /** Ticks until a grown pipwing next leaves an egg. */
  layTicks: number;
  /** A swimmer's vertical intent, −1 (down) to 1 (up). */
  drift: number;
  /** Where a steadfast creature keeps its post, if it has one. */
  home: Readonly<{ x: number; z: number }> | null;
  /** Ticks a swimmer has spent out of water. */
  dryTicks: number;
  /** A snuffler that has taken to the wayfarer: it follows them about and noses out what lies buried. */
  friend: boolean;
  /** A friend told to wait where it is. */
  staying: boolean;
  /** What a friend has caught the scent of: the column it makes for, how long it will try to get there, and how long it has left to scrabble once it has. */
  scent: { x: number; y: number; z: number; key: string; patience: number; ticks: number; arrived: boolean } | null;
  /** Stoops a squall has made at the wayfarer: after its third it has had enough and goes. */
  passes: number;
}

export type MobEvent = Readonly<
  | { readonly kind: "attack-player"; readonly mobId: number; readonly damage: number; readonly knockbackX: number; readonly knockbackZ: number; /** How hard the blow throws, where 1 is an ordinary one. */ readonly shove?: number }
  | { readonly kind: "mob-died"; readonly mobId: number; readonly mobKind: MobKind; readonly x: number; readonly y: number; readonly z: number; readonly drops: readonly Readonly<{ readonly key: string; readonly count: number }>[]; readonly xp: number }
  | { readonly kind: "explosion"; readonly mobId: number; readonly x: number; readonly y: number; readonly z: number; readonly radius: number }
  | { readonly kind: "shoot"; readonly mobId: number; readonly x: number; readonly y: number; readonly z: number; readonly vx: number; readonly vy: number; readonly vz: number }
  /** A stonewake's fists come down: everything on the ground within the radius is struck and thrown. */
  | { readonly kind: "slam"; readonly mobId: number; readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly damage: number }
  /** A stonewake tears a boulder loose and lobs it from (x, y, z) at (tx, ty, tz). */
  | { readonly kind: "hurl"; readonly mobId: number; readonly x: number; readonly y: number; readonly z: number; readonly tx: number; readonly ty: number; readonly tz: number }
  | { readonly kind: "mob-spawned"; readonly mobId: number; readonly mobKind: MobKind }
  | { readonly kind: "mob-despawned"; readonly mobId: number }
  | { readonly kind: "mob-born"; readonly mobId: number; readonly mobKind: MobKind; readonly x: number; readonly y: number; readonly z: number }
  | { readonly kind: "egg-laid"; readonly mobId: number; readonly x: number; readonly y: number; readonly z: number }
>;

export interface PlayerView {
  readonly position: Vec3;
  readonly eye: Vec3;
  readonly alive: boolean;
  readonly creative: boolean;
  /** Key of the item in the wayfarer's hand, if any: gentle creatures follow their favourite treat. */
  readonly heldKey?: string | null;
  /** Going softly: shy creatures let a sneaking wayfarer come close. */
  readonly sneaking?: boolean;
}

export interface MobWorldContext {
  readonly world: World;
  readonly tick: number;
  readonly dt: number;
  /** 0 at midnight … 1 at noon. */
  readonly daylight: number;
  readonly player: PlayerView;
  /** Deterministic 0–1 roll for this tick and salt. */
  rng(salt: number): number;
  /** The wayfarer in the saddle, if they are riding: which creature, where they face, and what they ask of it. */
  /** The dusk keeps to itself: nothing hostile comes of its own accord. */
  readonly peaceful?: boolean;
  /** How the Gloam's air stands: "still" once it has a morning (no squalls come), "gale" while a daystar kindles (they come thick and fast). */
  readonly squalls?: "still" | "gale" | "wild";
  readonly rider?: Readonly<{ readonly mobId: number; readonly yaw: number; readonly forward: number; readonly strafe: number; readonly jump: boolean; readonly pitch?: number }> | null;
}

/** A ridden loper's pace flat out, sideways and backing up, and the spring in its leap (a block and a half and a bit). */
export const RIDE_SPEED = 8.2;
const RIDE_SIDE_SPEED = 2.6;
const RIDE_BACK_SPEED = 2.2;
const RIDE_JUMP_SPEED = 10.4;

export type MobRng = (tick: number, salt: number) => number;

/** Seeded per-tick roll: `rng(tick, salt)` is identical on every runtime for the same seed. */
export function createMobRng(seed: number): MobRng {
  return (tick, salt) => hash3(tick | 0, salt | 0, (salt / 4294967296) | 0, seed + 977);
}

const GRAVITY = 32;
const FLUTTER_GRAVITY = 8;
const TERMINAL = 78;
const JUMP_SPEED = 8.9;
const DEATH_TICKS = 20;
const SWELL_TICKS = 90;
const CHASE_RANGE = 20;
/** A squall hangs this long before it stoops, holds its stoop at most this long, and comes this fast. */
export const STOOP_WINDUP = 40;
/** While a daystar kindles the squalls gather: three at once, a fresh one every few seconds. */
const GALE_CAP = 3;
const GALE_CHANCE = 0.22;
/** A catching daystar draws them from as far off as they gather. */
const GALE_RANGE = 56;
const STOOP_TICKS = 55;
const STOOP_SPEED = 14;
/** How hard a stoop that lands throws the wayfarer along its line, against the 1 of an ordinary blow. */
const STOOP_SHOVE = 5;
const SQUALL_CAP = 2;
/** After a stoop, hit or miss, a squall is spent: it hangs where it ended up until its cooldown runs down to this. */
const STOOP_SPENT = 100;
const SPENT_TICKS = 100;
/** A squall makes this many stoops and is gone, back up into the dark. */
export const SQUALL_PASSES = 3;
/** A roused stonewake keeps after the wayfarer from further off, rears this long before its fists land, and strikes this wide. */
const BOSS_CHASE_RANGE = 30;
export const SLAM_WINDUP = 36;
export const SLAM_RADIUS = 5.5;
const PASSIVE_CAP = 12;
const AQUATIC_CAP = 8;
const WADER_CAP = 3;
/** How fast a paddleback tows whoever holds its shell, and how deep the water must stand for one to live in it. */
export const TOW_SPEED = 4.4;
const PADDLEBACK_DEPTH = 6;
const PADDLEBACK_CHANCE = 0.2;
const LOPER_CAP = 2;
const HOSTILE_CAP = 10;

export function createMob(id: number, kind: MobKind, position: Vec3): Mob {
  const definition = MOB_DEFINITIONS[kind];
  return {
    id,
    kind,
    position: vec3(position.x, position.y, position.z),
    velocity: vec3(0, 0, 0),
    yaw: 0,
    headYaw: 0,
    headPitch: 0,
    health: definition.maxHealth,
    grounded: false,
    inWater: false,
    hurtTicks: 0,
    deadTicks: 0,
    wanderTicks: 0,
    wanderYaw: 0,
    moving: false,
    attackCooldown: 0,
    swell: 0,
    sunstruck: false,
    sunTicks: 0,
    walkPhase: 0,
    fallStart: position.y,
    age: 0,
    fondTicks: 0,
    restTicks: 0,
    panicTicks: 0,
    kept: false,
    shornTicks: 0,
    saddled: false,
    layTicks: 7200 + (id * 2654435761 >>> 0) % 7200,
    drift: 0,
    home: null,
    dryTicks: 0,
    friend: false,
    staying: false,
    scent: null,
    passes: 0,
  };
}

export type FeedResult = "fond" | "nourished" | "refused";

/**
 * Offers a gentle creature its favourite treat. A grown one that is neither resting nor already fond
 * becomes fond; a young one grows a tenth of the way sooner. Either way it is healed and kept.
 */
export function feedMob(mob: Mob, key: string): FeedResult {
  const definition = MOB_DEFINITIONS[mob.kind];
  if (mob.deadTicks > 0 || definition.favourite === null || definition.favourite !== key) return "refused";
  if (mob.age < 0) {
    mob.age = Math.min(0, mob.age + Math.floor(YOUNG_TICKS / 10));
    mob.health = definition.maxHealth;
    mob.kept = true;
    return "nourished";
  }
  if (mob.fondTicks > 0 || mob.restTicks > 0) return "refused";
  mob.fondTicks = FOND_TICKS;
  mob.health = definition.maxHealth;
  mob.kept = true;
  mob.panicTicks = 0;
  return "fond";
}

function hurt(mob: Mob, amount: number): void {
  // Falls, drowning and daylight leave a steadfast creature alone too.
  if (mob.deadTicks > 0 || MOB_DEFINITIONS[mob.kind].steadfast) return;
  mob.health -= amount;
  mob.hurtTicks = 10;
}

/** Applies damage with knockback away from (sourceX, sourceZ). Returns true when the hit was lethal. Ignored during invulnerability frames. */
export function damageMob(mob: Mob, amount: number, sourceX: number, sourceZ: number, knockback = 0.4): boolean {
  if (mob.hurtTicks > 0 || mob.deadTicks > 0 || MOB_DEFINITIONS[mob.kind].steadfast) return false;
  mob.health -= amount;
  mob.hurtTicks = 10;
  let dx = mob.position.x - sourceX;
  let dz = mob.position.z - sourceZ;
  const length = Math.hypot(dx, dz);
  if (length < 1e-4) { dx = -Math.sin(mob.yaw); dz = -Math.cos(mob.yaw); } else { dx /= length; dz /= length; }
  mob.velocity = vec3(mob.velocity.x + dx * knockback * 8, 4, mob.velocity.z + dz * knockback * 8);
  mob.swell = mob.kind === "sporecap" ? mob.swell : 0;
  // A struck gentle creature bolts away from whatever hit it.
  if (!MOB_DEFINITIONS[mob.kind].hostile) { mob.panicTicks = 100; mob.fondTicks = 0; mob.wanderYaw = Math.atan2(-dx, -dz); mob.wanderTicks = 30; }
  return mob.health <= 0;
}

function rollDrops(definition: MobDefinition, roll: (salt: number) => number): readonly Readonly<{ readonly key: string; readonly count: number }>[] {
  const drops: Readonly<{ readonly key: string; readonly count: number }>[] = [];
  definition.drops.forEach((drop, index) => {
    const count = drop.min + Math.floor(roll(500 + index) * (drop.max - drop.min + 1));
    if (count > 0) drops.push(Object.freeze({ key: drop.key, count }));
  });
  return Object.freeze(drops);
}

/** True when a wandering mob should refuse to step onto the block ahead (liquid or a drop deeper than three blocks). */
function unsafeAhead(world: World, mob: Mob, yaw: number): boolean {
  const ax = Math.floor(mob.position.x - Math.sin(yaw) * 0.9);
  const az = Math.floor(mob.position.z - Math.cos(yaw) * 0.9);
  const feet = Math.floor(mob.position.y);
  // A stiltwader wades: water it can stand in is no edge to it.
  if (mob.kind === "stiltwader") { if (world.isLiquid(ax, feet - 1, az) || (world.isLiquid(ax, feet, az) && world.isLiquid(ax, feet + 1, az))) return true; }
  else if (world.isLiquid(ax, feet, az) || world.isLiquid(ax, feet - 1, az)) return true;
  for (let dy = 1; dy <= 4; dy += 1) if (world.isSolid(ax, feet - dy, az)) return false;
  return true;
}

/** Steps every mob in place: AI, physics, daylight wither, death. Returns the events raised during this tick. */
export function stepMobs(mobs: Mob[], context: MobWorldContext, nextId?: () => number): MobEvent[] {
  const events: MobEvent[] = [];
  const { world, dt, daylight, player } = context;
  for (let index = mobs.length - 1; index >= 0; index -= 1) {
    const mob = mobs[index]!;
    const definition = MOB_DEFINITIONS[mob.kind];
    const roll = (salt: number): number => context.rng(mob.id * 131 + salt);

    if (mob.deadTicks > 0) {
      mob.deadTicks += 1;
      if (mob.deadTicks > DEATH_TICKS) { mobs.splice(index, 1); continue; }
      let vy = mob.velocity.y - GRAVITY * dt;
      if (vy < -TERMINAL) vy = -TERMINAL;
      const resolved = moveWithCollision(world, mob.position, definition.halfWidth, definition.height, 0, vy * dt, 0);
      mob.position = resolved.position;
      mob.velocity = vec3(0, resolved.hitY ? 0 : vy, 0);
      mob.grounded = resolved.hitY && vy < 0;
      continue;
    }

    if (mob.hurtTicks > 0) mob.hurtTicks -= 1;
    if (mob.attackCooldown > 0) mob.attackCooldown -= 1;

    const dx = player.position.x - mob.position.x;
    const dy = player.position.y - mob.position.y;
    const dz = player.position.z - mob.position.z;
    const horizontal = Math.hypot(dx, dz);
    const distance = Math.hypot(horizontal, dy);
    if (distance > 96 && !mob.kept) { mobs.splice(index, 1); events.push(Object.freeze({ kind: "mob-despawned" as const, mobId: mob.id })); continue; }
    // Kept creatures wait, untouched, while the land under them is not loaded.
    if (mob.kept && !world.isLoaded(Math.floor(mob.position.x), Math.floor(mob.position.z))) continue;
    if (!definition.hostile) {
      if (mob.age < 0) mob.age += 1;
      if (mob.fondTicks > 0) mob.fondTicks -= 1;
      if (mob.restTicks > 0) mob.restTicks -= 1;
      if (mob.shornTicks > 0) mob.shornTicks -= 1;
      if (mob.panicTicks > 0) mob.panicTicks -= 1;
      if (mob.kind === "pipwing" && mob.age === 0) {
        mob.layTicks -= 1;
        if (mob.layTicks <= 0) {
          mob.layTicks = 7200 + Math.floor(roll(21) * 7200);
          events.push(Object.freeze({ kind: "egg-laid" as const, mobId: mob.id, x: mob.position.x, y: mob.position.y + 0.2, z: mob.position.z }));
        }
      }
    }

    mob.inWater = bodyInLiquid(world, mob.position, definition.height);
    const headInWater = world.isLiquid(Math.floor(mob.position.x), Math.floor(mob.position.y + definition.eyeHeight), Math.floor(mob.position.z));

    let wishX = 0;
    let wishZ = 0;
    /** A flier's wish in the third direction. */
    let wishY = 0;
    let exploded = false;
    const chasing = definition.hostile && player.alive && !player.creative && distance <= (definition.boss ? BOSS_CHASE_RANGE : definition.flies && context.squalls === "gale" ? GALE_RANGE : CHASE_RANGE);
    const rider = context.rider !== undefined && context.rider !== null && context.rider.mobId === mob.id ? context.rider : null;
    if (definition.flies) {
      // A squall wheels round the wayfarer out of reach, hangs a moment with its head down, then stoops in a straight
      // line through where they stood. A stoop that lands is more shove than wound: the danger is the edge behind.
      const aimY = dy + 0.9 - definition.height / 2;
      const stooping = mob.swell > STOOP_WINDUP;
      if (!chasing && !stooping) mob.swell = 0;
      const leaving = mob.passes >= SQUALL_PASSES && !stooping && mob.attackCooldown <= STOOP_SPENT;
      if (leaving) {
        // It has had enough: up and away from the wayfarer, and gone once it is out of sight.
        const flat = Math.max(1e-4, horizontal);
        wishX = -dx / flat * definition.speed * 1.4; wishZ = -dz / flat * definition.speed * 1.4; wishY = definition.speed * 0.6;
        mob.yaw = Math.atan2(-wishX, -wishZ);
        if (distance > 40) { mobs.splice(index, 1); events.push(Object.freeze({ kind: "mob-despawned" as const, mobId: mob.id })); continue; }
      } else if (stooping) {
        mob.swell += 1;
        if (player.alive && !player.creative && Math.hypot(dx, aimY, dz) < definition.attackReach) {
          const flat = Math.max(1e-4, Math.hypot(mob.velocity.x, mob.velocity.z));
          events.push(Object.freeze({ kind: "attack-player" as const, mobId: mob.id, damage: definition.attackDamage, knockbackX: mob.velocity.x / flat, knockbackZ: mob.velocity.z / flat, shove: STOOP_SHOVE }));
          mob.swell = 0; mob.attackCooldown = STOOP_SPENT + SPENT_TICKS;
        } else if (mob.swell > STOOP_WINDUP + STOOP_TICKS) { mob.swell = 0; mob.attackCooldown = STOOP_SPENT + SPENT_TICKS; }
      } else if (mob.swell > 0) {
        // Struck while it hangs, it loses its nerve and breaks off.
        if (mob.hurtTicks > 0) { mob.swell = 0; mob.attackCooldown = 90; }
        else {
          mob.swell += 1;
          mob.yaw = Math.atan2(-dx, -dz);
          if (mob.swell > STOOP_WINDUP) { mob.passes += 1; const length = Math.max(1e-4, Math.hypot(dx, aimY, dz)); mob.velocity = vec3(dx / length * STOOP_SPEED, aimY / length * STOOP_SPEED, dz / length * STOOP_SPEED); }
        }
      } else if (mob.attackCooldown > STOOP_SPENT) {
        // Spent: it hangs where its stoop left it, low and slow, which is the time to answer it.
        mob.yaw = Math.atan2(-dx, -dz);
      } else if (chasing) {
        // Wheeling: the place it makes for runs round the wayfarer, nine blocks out and a little overhead.
        mob.wanderYaw += (mob.id % 2 === 0 ? 0.011 : -0.011);
        const tx = player.position.x + Math.cos(mob.wanderYaw) * 9 - mob.position.x;
        const ty = player.position.y + 5.5 - mob.position.y;
        const tz = player.position.z + Math.sin(mob.wanderYaw) * 9 - mob.position.z;
        const length = Math.max(1, Math.hypot(tx, ty, tz));
        wishX = tx / length * definition.speed; wishY = ty / length * definition.speed; wishZ = tz / length * definition.speed;
        mob.yaw = Math.atan2(-wishX, -wishZ);
        if (mob.attackCooldown === 0 && distance > 5 && distance < 16 && aimY < -1.5) mob.swell = 1;
      } else {
        // With nobody to harry it quarters the isles, some way up.
        mob.wanderTicks -= 1;
        if (mob.wanderTicks <= 0) { mob.wanderTicks = 100 + Math.floor(roll(1) * 200); mob.wanderYaw = roll(3) * Math.PI * 2; mob.drift = (roll(5) - 0.5) * 2; }
        const ground = world.heightAt(Math.floor(mob.position.x), Math.floor(mob.position.z));
        if (world.heightAt(Math.floor(mob.position.x - Math.sin(mob.wanderYaw) * 8), Math.floor(mob.position.z - Math.cos(mob.wanderYaw) * 8)) < 0) mob.wanderYaw += 0.03;
        wishX = -Math.sin(mob.wanderYaw) * definition.speed * 0.6; wishZ = -Math.cos(mob.wanderYaw) * definition.speed * 0.6;
        wishY = ground < 0 ? 0 : Math.max(-1, Math.min(1, ground + 8 + mob.drift * 2 - mob.position.y)) * 1.5;
        mob.yaw = mob.wanderYaw;
        if (distance > 32 && context.tick % 60 === 0 && roll(9) < 0.02) {
          mobs.splice(index, 1);
          events.push(Object.freeze({ kind: "mob-despawned" as const, mobId: mob.id }));
          continue;
        }
      }
      mob.moving = true;
      mob.headYaw = mob.yaw;
      mob.headPitch = 0;
    } else if (rider !== null && definition.aquatic) {
      // With a hand on its shell it swims where the wayfarer looks, up and down as well as along, and keeps under the surface.
      mob.panicTicks = 0;
      mob.yaw = rider.yaw; mob.wanderYaw = rider.yaw; mob.headYaw = rider.yaw; mob.headPitch = 0;
      const pitch = rider.pitch ?? 0;
      const push = Math.max(0, rider.forward) * TOW_SPEED;
      wishX = -Math.sin(mob.yaw) * Math.cos(pitch) * push;
      wishZ = -Math.cos(mob.yaw) * Math.cos(pitch) * push;
      mob.drift = (Math.sin(pitch) * push + (rider.jump ? 1.6 : 0)) / definition.speed;
      if (world.definition(Math.floor(mob.position.x), Math.floor(mob.position.y + 2.1), Math.floor(mob.position.z)).fluid !== "water") mob.drift = Math.min(mob.drift, -0.4);
      if (mob.inWater) mob.dryTicks = 0;
      mob.moving = push > 0.05;
      mob.wanderTicks = 60;
    } else if (rider !== null) {
      // Under the saddle it goes where it is pointed: no wandering, no bolting, no balking at edges.
      mob.panicTicks = 0; mob.fondTicks = 0;
      mob.yaw = rider.yaw; mob.wanderYaw = rider.yaw; mob.headYaw = rider.yaw; mob.headPitch = 0;
      const ahead = rider.forward >= 0 ? rider.forward * RIDE_SPEED : rider.forward * RIDE_BACK_SPEED;
      const across = rider.strafe * RIDE_SIDE_SPEED;
      wishX = -Math.sin(mob.yaw) * ahead + Math.cos(mob.yaw) * across;
      wishZ = -Math.cos(mob.yaw) * ahead - Math.sin(mob.yaw) * across;
      mob.moving = Math.hypot(wishX, wishZ) > 0.05;
      mob.wanderTicks = 60;
    } else if (chasing) {
      mob.yaw = Math.atan2(-dx, -dz);
      mob.headYaw = mob.yaw;
      mob.headPitch = Math.max(-0.8, Math.min(0.8, Math.atan2(player.eye.y - (mob.position.y + definition.eyeHeight), Math.max(0.01, horizontal))));
      mob.moving = true;
      if (mob.kind === "sporecap") {
        if (distance <= 3) {
          mob.moving = false;
          mob.swell += 1;
          if (mob.swell >= SWELL_TICKS) {
            events.push(Object.freeze({ kind: "explosion" as const, mobId: mob.id, x: mob.position.x, y: mob.position.y + definition.height * 0.5, z: mob.position.z, radius: 3 }));
            exploded = true;
          }
        } else if (distance > 6) {
          mob.swell = Math.max(0, mob.swell - 1);
        }
      } else if (mob.kind === "stonewake") {
        // Its blows are slow and plain to read: close in, it rears and brings both fists down; from afar it tears a boulder loose and hurls it.
        if (mob.swell > 0) {
          mob.moving = false;
          mob.swell += 1;
          if (mob.swell >= SLAM_WINDUP) {
            events.push(Object.freeze({ kind: "slam" as const, mobId: mob.id, x: mob.position.x, y: mob.position.y, z: mob.position.z, radius: SLAM_RADIUS, damage: definition.attackDamage }));
            mob.swell = 0;
            mob.attackCooldown = 70;
          }
        } else if (mob.attackCooldown === 0 && horizontal <= definition.attackReach && Math.abs(dy) < 3.5) {
          mob.swell = 1;
          mob.moving = false;
        } else if (mob.attackCooldown === 0 && distance > 7 && distance <= 24) {
          events.push(Object.freeze({ kind: "hurl" as const, mobId: mob.id, x: mob.position.x, y: mob.position.y + definition.height * 0.9, z: mob.position.z, tx: player.position.x, ty: player.position.y + 0.9, tz: player.position.z }));
          mob.attackCooldown = 150;
        } else if (horizontal < 2.2) mob.moving = false;
      } else if (mob.kind === "thornback" && distance <= 15 && distance > 3 && mob.attackCooldown === 0) {
        // Thornbacks keep their distance and fling a quill every two seconds with a slight lob.
        mob.moving = distance > 8;
        const ox = mob.position.x; const oy = mob.position.y + definition.eyeHeight; const oz = mob.position.z;
        const tx = player.position.x - ox; const ty = player.position.y + 0.9 - oy; const tz = player.position.z - oz;
        const flat = Math.max(0.01, Math.hypot(tx, tz));
        const speed = 18;
        const lob = flat * 0.02;
        events.push(Object.freeze({ kind: "shoot" as const, mobId: mob.id, x: ox, y: oy, z: oz, vx: tx / flat * speed, vy: (ty / flat + lob) * speed * 0.9, vz: tz / flat * speed }));
        mob.attackCooldown = 120;
      } else if (mob.kind === "thornback" && distance <= 8) {
        mob.moving = false;
        if (distance <= 3 && horizontal <= definition.attackReach && mob.attackCooldown === 0) {
          const length = Math.max(1e-4, horizontal);
          events.push(Object.freeze({ kind: "attack-player" as const, mobId: mob.id, damage: definition.attackDamage, knockbackX: dx / length, knockbackZ: dz / length }));
          mob.attackCooldown = 60;
        }
      } else if (mob.kind === "thornback" && distance <= 3 && horizontal <= definition.attackReach && mob.attackCooldown === 0) {
        const length = Math.max(1e-4, horizontal);
        events.push(Object.freeze({ kind: "attack-player" as const, mobId: mob.id, damage: definition.attackDamage, knockbackX: dx / length, knockbackZ: dz / length }));
        mob.attackCooldown = 60;
      } else if (mob.kind !== "thornback" && horizontal <= definition.attackReach && Math.abs(dy) < 2 && mob.attackCooldown === 0) {
        const length = Math.max(1e-4, horizontal);
        events.push(Object.freeze({ kind: "attack-player" as const, mobId: mob.id, damage: definition.attackDamage, knockbackX: dx / length, knockbackZ: dz / length }));
        mob.attackCooldown = 60;
      }
      // A gloomkin closes to arm's length and stands there to strike; it does not walk on through its quarry.
      if (mob.kind === "gloomkin" && horizontal < GLOOMKIN_STANDOFF && Math.abs(dy) < 2) mob.moving = false;
      if (mob.moving) { wishX = -Math.sin(mob.yaw) * definition.speed; wishZ = -Math.cos(mob.yaw) * definition.speed; }
    } else {
      if (mob.kind === "sporecap") mob.swell = Math.max(0, mob.swell - 1);
      else if (mob.kind === "stonewake") mob.swell = 0;
      // Hostiles far from a target thin out: two percent per second beyond 32 blocks.
      if (definition.hostile && !definition.boss && distance > 32 && context.tick % 60 === 0 && roll(9) < 0.02) {
        mobs.splice(index, 1);
        events.push(Object.freeze({ kind: "mob-despawned" as const, mobId: mob.id }));
        continue;
      }
      let pace = 1;
      if (definition.aquatic) {
        // Swimmers keep to the water: turn from banks and the bed, level off under the surface.
        const wet = (px: number, py: number, pz: number): boolean => world.definition(Math.floor(px), Math.floor(py), Math.floor(pz)).fluid === "water";
        mob.wanderTicks -= 1;
        if (mob.wanderTicks <= 0) {
          mob.wanderTicks = 60 + Math.floor(roll(1) * 160);
          mob.wanderYaw += (roll(3) - 0.5) * 2.4;
          mob.drift = (roll(5) - 0.5) * 0.9;
        }
        if (mob.inWater) {
          mob.dryTicks = 0;
          const aheadX = mob.position.x - Math.sin(mob.wanderYaw) * (0.7 + definition.halfWidth);
          const aheadZ = mob.position.z - Math.cos(mob.wanderYaw) * (0.7 + definition.halfWidth);
          if (!wet(aheadX, mob.position.y + 0.15, aheadZ)) { mob.wanderYaw += Math.PI * (0.55 + roll(6) * 0.5); mob.wanderTicks = Math.max(mob.wanderTicks, 20); }
          if (!wet(mob.position.x, mob.position.y + 0.9, mob.position.z)) mob.drift = -0.5;
          else if (!wet(mob.position.x, mob.position.y - 0.5, mob.position.z)) mob.drift = 0.4;
          // A paddleback keeps near the bed, where the ribbonweed is.
          else if (mob.kind === "paddleback" && wet(mob.position.x, mob.position.y - 2.5, mob.position.z)) mob.drift = Math.min(mob.drift, -0.25);
          mob.moving = true;
          pace = mob.panicTicks > 0 ? 2.4 : 1;
        } else {
          // Stranded: it flops about and soon gives out.
          mob.dryTicks += 1;
          mob.drift = 0;
          mob.moving = false;
          if (mob.grounded && mob.dryTicks % 24 === 1) { mob.wanderYaw += (roll(7) - 0.5) * 3; mob.velocity = vec3(-Math.sin(mob.wanderYaw) * 1.6, 4.2, -Math.cos(mob.wanderYaw) * 1.6); mob.grounded = false; }
          if (mob.dryTicks % 40 === 0) hurt(mob, 1);
        }
        mob.yaw = mob.wanderYaw;
        mob.headYaw = mob.yaw;
        mob.headPitch = 0;
        if (mob.moving) { wishX = -Math.sin(mob.yaw) * definition.speed * pace; wishZ = -Math.cos(mob.yaw) * definition.speed * pace; }
      } else {
      // A fond adult looks for another of its kind in the same mood.
      let mate: Mob | null = null;
      if (mob.fondTicks > 0 && mob.age === 0) {
        let nearest = 10;
        for (const other of mobs) {
          if (other === mob || other.kind !== mob.kind || other.fondTicks <= 0 || other.age < 0 || other.deadTicks > 0) continue;
          const gap = Math.hypot(other.position.x - mob.position.x, other.position.y - mob.position.y, other.position.z - mob.position.z);
          if (gap < nearest) { nearest = gap; mate = other; }
        }
        // They nuzzle for a moment before the young one appears.
        if (mate !== null && nearest < 1.4 && nextId !== undefined && Math.max(mob.fondTicks, mate.fondTicks) < FOND_TICKS - 90) {
          const young = createMob(nextId(), mob.kind, vec3((mob.position.x + mate.position.x) / 2, Math.max(mob.position.y, mate.position.y), (mob.position.z + mate.position.z) / 2));
          young.age = -YOUNG_TICKS;
          young.kept = true;
          young.yaw = mob.yaw;
          young.wanderYaw = mob.yaw;
          mobs.push(young);
          mob.fondTicks = 0; mate.fondTicks = 0;
          mob.restTicks = REST_TICKS; mate.restTicks = REST_TICKS;
          events.push(Object.freeze({ kind: "mob-born" as const, mobId: young.id, mobKind: young.kind, x: young.position.x, y: young.position.y, z: young.position.z }));
          mate = null;
        }
      }
      // A steadfast creature drifts back toward its post, and stops to face a visitor.
      const post = definition.steadfast && mob.home !== null ? mob.home : null;
      // A stiltwader is shy: anyone who walks up to it puts it to flight, unless they go softly or bring a finlet.
      if (mob.kind === "stiltwader" && player.alive && !player.creative && distance < 5 && player.sneaking !== true && player.heldKey !== definition.favourite && mob.panicTicks === 0 && mob.fondTicks === 0) {
        mob.panicTicks = 90; mob.wanderYaw = Math.atan2(dx, dz);
      }
      const visited = definition.steadfast && player.alive && distance < 4.5;
      const tempted = !definition.hostile && player.alive && player.heldKey !== undefined && player.heldKey !== null && player.heldKey === definition.favourite && distance < 9;
      if (mob.friend) mob.panicTicks = 0;
      // No scent is worth letting the wayfarer out of its sight.
      if (mob.friend && mob.scent !== null && distance > 12) mob.scent = null;
      if (mob.friend && mob.scent !== null) {
        // It has the scent of something: straight to the spot over it, then nose down and scrabble.
        const sx = mob.scent.x + 0.5 - mob.position.x; const sz = mob.scent.z + 0.5 - mob.position.z;
        if (Math.hypot(sx, sz) > 0.4 && !mob.scent.arrived) {
          mob.wanderYaw = Math.atan2(-sx, -sz); mob.moving = true; pace = 1.3; mob.wanderTicks = 30;
          mob.scent.patience -= 1;
          if (mob.scent.patience <= 0) mob.scent = null;
        } else if (mob.scent.arrived && player.alive && horizontal < 1.7 && Math.abs(dy) < 2.5) {
          // The wayfarer has come to see: it trots clear of their pick.
          mob.wanderYaw = horizontal > 0.3 ? Math.atan2(dx, dz) : mob.yaw + Math.PI;
          mob.scent = null; mob.moving = true; mob.wanderTicks = 45;
        } else {
          mob.scent.arrived = true; mob.moving = false; mob.wanderTicks = 30;
          mob.scent.ticks -= 1;
          if (mob.scent.ticks <= 0) mob.scent = null;
        }
      } else if (mob.friend && mob.staying) {
        mob.moving = false; mob.wanderTicks = 40;
      } else if (mob.friend && player.alive && distance > 4 && mate === null) {
        // Left far behind it does not walk: it is simply there again, a step or two away.
        if (distance > 22) {
          const px = Math.floor(player.position.x); const py = Math.floor(player.position.y + 0.01); const pz = Math.floor(player.position.z);
          search: for (const dy of [0, 1, -1]) for (let ring = 1; ring <= 2; ring += 1) for (let ox = -ring; ox <= ring; ox += 1) for (let oz = -ring; oz <= ring; oz += 1) {
            if (Math.max(Math.abs(ox), Math.abs(oz)) !== ring || !standable(world, px + ox, py + dy, pz + oz)) continue;
            mob.position = vec3(px + ox + 0.5, py + dy, pz + oz + 0.5); mob.velocity = vec3(0, 0, 0); mob.fallStart = mob.position.y;
            break search;
          }
        }
        mob.wanderYaw = Math.atan2(-dx, -dz); mob.moving = true; mob.wanderTicks = 30;
        pace = distance > 9 ? 2.3 : 1.3;
      } else if (mob.panicTicks > 0) {
        // Bolting: keep running, veering every half second.
        pace = 1.9;
        mob.moving = true;
        if (mob.panicTicks % 30 === 0) mob.wanderYaw += (roll(4) - 0.5) * 1.6;
      } else if (mate !== null) {
        mob.wanderYaw = Math.atan2(-(mate.position.x - mob.position.x), -(mate.position.z - mob.position.z));
        mob.moving = true;
        mob.wanderTicks = 30;
      } else if (visited) {
        mob.moving = false;
        mob.yaw = Math.atan2(-dx, -dz);
        mob.wanderYaw = mob.yaw;
        mob.wanderTicks = 40;
      } else if (post !== null && Math.hypot(post.x - mob.position.x, post.z - mob.position.z) > 5) {
        mob.wanderYaw = Math.atan2(-(post.x - mob.position.x), -(post.z - mob.position.z));
        mob.moving = true;
        mob.wanderTicks = 30;
      } else if (tempted) {
        // Trail after the treat, stopping a couple of blocks short.
        mob.wanderYaw = Math.atan2(-dx, -dz);
        mob.moving = horizontal > 2.4;
        mob.wanderTicks = 30;
        pace = 1.15;
      } else {
        mob.wanderTicks -= 1;
        if (mob.wanderTicks <= 0) {
          mob.wanderTicks = 120 + Math.floor(roll(1) * 240);
          mob.moving = roll(2) < (definition.floats ? 0.8 : mob.kind === "stiltwader" ? 0.28 : 0.5);
          mob.wanderYaw = roll(3) * Math.PI * 2;
          if (definition.floats) mob.drift = (roll(5) - 0.5) * 2;
        }
      }
      if (mob.moving && mob.grounded && !mob.inWater && unsafeAhead(world, mob, mob.wanderYaw)) {
        mob.moving = false;
        if (mob.panicTicks > 0) mob.wanderYaw += Math.PI / 2;
        else mob.wanderTicks = Math.min(mob.wanderTicks, 30);
      }
      // A floater keeps over the isles: where there is nothing under the way ahead, it comes about.
      if (definition.floats && mob.moving && world.heightAt(Math.floor(mob.position.x - Math.sin(mob.wanderYaw) * 4), Math.floor(mob.position.z - Math.cos(mob.wanderYaw) * 4)) < 0) mob.wanderYaw += Math.PI * 0.75;
      if (mob.moving) {
        mob.yaw = mob.wanderYaw;
        wishX = -Math.sin(mob.yaw) * definition.speed * pace;
        wishZ = -Math.cos(mob.yaw) * definition.speed * pace;
      } else if (tempted) mob.yaw = mob.wanderYaw;
      if (distance < 6) {
        mob.headYaw = Math.atan2(-dx, -dz);
        mob.headPitch = Math.max(-0.8, Math.min(0.8, Math.atan2(player.eye.y - (mob.position.y + definition.eyeHeight), Math.max(0.01, horizontal))));
      } else {
        mob.headYaw = mob.yaw;
        mob.headPitch = 0;
      }
      }
    }
    if (exploded) { mobs.splice(index, 1); continue; }

    // Creatures standing in one another shoulder apart.
    for (const other of mobs) {
      if (other === mob || other.deadTicks > 0) continue;
      const ox = mob.position.x - other.position.x;
      const oz = mob.position.z - other.position.z;
      const room = definition.halfWidth + MOB_DEFINITIONS[other.kind].halfWidth;
      if (Math.abs(ox) >= room || Math.abs(oz) >= room || Math.abs(mob.position.y - other.position.y) > 1) continue;
      const gap = Math.hypot(ox, oz);
      // Exactly stacked: part along a direction fixed by their ids.
      const awayX = gap < 1e-3 ? Math.cos(mob.id * 2.4) * (mob.id < other.id ? 1 : -1) : ox / gap;
      const awayZ = gap < 1e-3 ? Math.sin(mob.id * 2.4) * (mob.id < other.id ? 1 : -1) : oz / gap;
      const shove = (room - gap) * 2.5;
      wishX += awayX * shove;
      wishZ += awayZ * shove;
    }

    // --- Physics ---
    let vx = mob.velocity.x;
    let vy = mob.velocity.y;
    let vz = mob.velocity.z;
    const control = mob.grounded || mob.inWater ? 0.45 : 0.15;
    vx += (wishX - vx) * control;
    vz += (wishZ - vz) * control;
    if (definition.flies) {
      // A flier answers to nothing but its own wish; in a stoop it holds its line.
      if (mob.swell > STOOP_WINDUP) { vx = mob.velocity.x; vy = mob.velocity.y; vz = mob.velocity.z; }
      else { const ease = mob.swell > 0 ? 0.2 : 0.08; vx = mob.velocity.x + (wishX - mob.velocity.x) * ease; vy = mob.velocity.y + (wishY - mob.velocity.y) * ease; vz = mob.velocity.z + (wishZ - mob.velocity.z) * ease; }
    } else if (mob.inWater && definition.aquatic) {
      vy += (mob.drift * definition.speed - vy) * 0.2;
    } else if (definition.floats) {
      // A floater holds a height of its own choosing over whatever is under it, and goes up out of reach when struck.
      const ground = world.heightAt(Math.floor(mob.position.x), Math.floor(mob.position.z));
      // It comes down to head height for a treat held out to it, or for another in the same mood.
      const drawn = mob.fondTicks > 0 || (player.alive && player.heldKey === definition.favourite && Math.hypot(player.position.x - mob.position.x, player.position.z - mob.position.z) < 9);
      const hover = drawn ? 1.5 : 3.2 + mob.drift * 1.4;
      const want = mob.panicTicks > 0 ? 1.6 : ground < 0 ? 0 : Math.max(-1, Math.min(1, (ground + hover - mob.position.y) * 1.2));
      vy += (want * definition.speed - vy) * 0.08;
    } else if (mob.inWater) {
      const target = headInWater ? 1.5 : -0.3;
      vy += (target - vy) * 0.15;
    } else {
      const gravity = mob.kind === "pipwing" && vy < 0 ? FLUTTER_GRAVITY : GRAVITY;
      vy -= gravity * dt;
      if (vy < -TERMINAL) vy = -TERMINAL;
    }
    if (rider !== null && rider.jump && mob.grounded && !mob.inWater) { vy = RIDE_JUMP_SPEED; mob.grounded = false; }
    // A ridden loper takes a full block in its stride.
    // A towing paddleback makes room for whoever lies along its shell.
    const resolved = moveWithCollision(world, mob.position, definition.halfWidth, rider !== null && definition.aquatic ? 1.9 : definition.height, vx * dt, vy * dt, vz * dt, false, rider !== null && !definition.aquatic ? 1.05 : 0.6);
    mob.position = resolved.position;
    if (resolved.hitX) vx = 0;
    if (resolved.hitZ) vz = 0;
    if (resolved.hitY) {
      if (vy < 0) {
        mob.grounded = true;
        const fall = mob.fallStart - mob.position.y - 3;
        if (fall > 0 && !mob.inWater && mob.kind !== "pipwing" && !definition.aquatic && !definition.floats && !definition.flies) hurt(mob, Math.floor(fall));
      }
      vy = 0;
    } else {
      mob.grounded = false;
    }
    if (mob.grounded || mob.inWater) mob.fallStart = mob.position.y;
    else mob.fallStart = Math.max(mob.fallStart, mob.position.y);
    // A stoop that meets stone is over.
    if (definition.flies && mob.swell > STOOP_WINDUP && (resolved.hitX || resolved.hitY || resolved.hitZ)) { mob.swell = 0; mob.attackCooldown = STOOP_SPENT + SPENT_TICKS; }
    if ((resolved.hitX || resolved.hitZ) && (mob.grounded || mob.inWater) && (mob.moving || chasing) && !definition.aquatic && !definition.flies) {
      vy = mob.inWater ? 3 : JUMP_SPEED;
      mob.grounded = false;
    }
    mob.velocity = vec3(vx, vy, vz);
    mob.walkPhase += Math.hypot(vx, vz) * dt * 6;
    if (mob.position.y < -8) hurt(mob, 100);

    // --- Dusk creatures wither in direct daylight ---
    if ((mob.kind === "gloomkin" || mob.kind === "thornback") && daylight > 0.6 && !mob.inWater
      && world.skyLight(Math.floor(mob.position.x), Math.floor(mob.position.y + definition.eyeHeight), Math.floor(mob.position.z)) === 15) {
      mob.sunstruck = true;
      mob.sunTicks += 1;
      if (mob.sunTicks % 30 === 0) hurt(mob, 1);
    } else {
      mob.sunstruck = false;
      mob.sunTicks = 0;
    }

    // --- Death ---
    if (mob.health <= 0) {
      mob.deadTicks = 1;
      mob.moving = false;
      mob.swell = 0;
      events.push(Object.freeze({
        kind: "mob-died" as const,
        mobId: mob.id,
        mobKind: mob.kind,
        x: mob.position.x,
        y: mob.position.y,
        z: mob.position.z,
        drops: mob.age < 0 ? Object.freeze([]) : Object.freeze([...rollDrops(definition, roll).filter((drop) => mob.shornTicks === 0 || drop.key !== "white_wool"), ...(mob.saddled ? [Object.freeze({ key: "riding_pad", count: 1 })] : [])]),
        xp: mob.age < 0 ? 0 : definition.xp,
      }));
    }
  }
  return events;
}

function standable(world: World, x: number, y: number, z: number): boolean {
  if (y < 1 || y + 1 >= HEIGHT) return false;
  const below = world.isSolid(x, y - 1, z);
  const feet = blockById(world.get(x, y, z));
  const head = blockById(world.get(x, y + 1, z));
  return below && !feet.solid && !feet.liquid && !head.solid && !head.liquid;
}

function passiveKind(roll: number): MobKind {
  return roll < 0.3 ? "snuffler" : roll < 0.55 ? "mossback" : roll < 0.8 ? "tuftram" : "pipwing";
}

function hostileKind(roll: number): MobKind {
  return roll < 0.45 ? "gloomkin" : roll < 0.7 ? "thornback" : "sporecap";
}

/** Attempts natural spawns once per second: passive herds on lit grass, hostiles in darkness. Never spawns in creative mode. */
export function spawnMobs(mobs: Mob[], context: MobWorldContext, nextId: () => number): MobEvent[] {
  const events: MobEvent[] = [];
  if (context.tick % 60 !== 0) return events;
  const { world, player, daylight } = context;
  let passive = 0;
  let hostile = 0;
  let aquatic = 0;
  for (const mob of mobs) if (mob.deadTicks === 0) { if (MOB_DEFINITIONS[mob.kind].boss) continue; if (MOB_DEFINITIONS[mob.kind].hostile) hostile += 1; else if (MOB_DEFINITIONS[mob.kind].aquatic) aquatic += 1; else if (!mob.kept && mob.kind !== "loper") passive += 1; }
  const px = player.position.x;
  const pz = player.position.z;
  const spawn = (kind: MobKind, x: number, y: number, z: number, yaw: number): void => {
    const mob = createMob(nextId(), kind, vec3(x + 0.5, y, z + 0.5));
    mob.yaw = yaw;
    mob.wanderYaw = yaw;
    mob.headYaw = yaw;
    mobs.push(mob);
    events.push(Object.freeze({ kind: "mob-spawned" as const, mobId: mob.id, mobKind: kind }));
  };

  for (let attempt = 0; attempt < 3 && passive < PASSIVE_CAP; attempt += 1) {
    const salt = 1000 + attempt * 10;
    const angle = context.rng(salt) * Math.PI * 2;
    const radius = 24 + context.rng(salt + 1) * 24;
    const x = Math.floor(px + Math.cos(angle) * radius);
    const z = Math.floor(pz + Math.sin(angle) * radius);
    if (!world.isLoaded(x, z)) continue;
    const top = world.heightAt(x, z);
    // The Gloam's turf has a herd of its own: driftlings, hanging a little way over it.
    if (top >= 0 && world.get(x, top, z) === GLOAM_TURF) {
      const cluster = 2 + Math.floor(context.rng(salt + 3) * 2);
      for (let member = 0; member < cluster && passive < PASSIVE_CAP; member += 1) {
        const ox = x + Math.floor(context.rng(salt + 4 + member * 2) * 7) - 3;
        const oz = z + Math.floor(context.rng(salt + 5 + member * 2) * 7) - 3;
        if (!world.isLoaded(ox, oz)) continue;
        const oy = world.heightAt(ox, oz) + 3;
        if (oy < 4 || world.isSolid(ox, oy, oz) || world.isSolid(ox, oy + 1, oz)) continue;
        spawn("driftling", ox, oy, oz, context.rng(salt + 6 + member) * Math.PI * 2);
        passive += 1;
      }
      continue;
    }
    // The Reedmire keeps stiltwaders: one or two together, standing in the shallows or at their edge.
    if (top >= 0 && world.biomeAt(x, z) === BIOME.fen) {
      let waders = 0;
      for (const mob of mobs) if (mob.kind === "stiltwader" && mob.deadTicks === 0) waders += 1;
      const pair = 1 + Math.floor(context.rng(salt + 3) * 2);
      for (let member = 0; member < pair && waders < WADER_CAP && passive < PASSIVE_CAP; member += 1) {
        const ox = x + Math.floor(context.rng(salt + 4 + member * 2) * 7) - 3;
        const oz = z + Math.floor(context.rng(salt + 5 + member * 2) * 7) - 3;
        if (!world.isLoaded(ox, oz) || world.biomeAt(ox, oz) !== BIOME.fen) continue;
        // Down through the water to the bed: no deeper than one block of it.
        let oy = world.heightAt(ox, oz);
        if (world.definition(ox, oy, oz).fluid === "water") { oy -= 1; if (world.definition(ox, oy, oz).fluid !== null) continue; }
        else if (world.get(ox, oy, oz) !== GRASS) continue;
        if (!world.isSolid(ox, oy, oz) || world.isSolid(ox, oy + 1, oz) || world.isSolid(ox, oy + 2, oz)) continue;
        spawn("stiltwader", ox, oy + 1, oz, context.rng(salt + 6 + member) * Math.PI * 2);
        waders += 1; passive += 1;
      }
      continue;
    }
    if (top < 0 || world.get(x, top, z) !== GRASS || world.skyLight(x, top + 1, z) < 9 || !standable(world, x, top + 1, z)) continue;
    const kind = passiveKind(context.rng(salt + 2));
    const herd = 2 + Math.floor(context.rng(salt + 3) * 3);
    for (let member = 0; member < herd && passive < PASSIVE_CAP; member += 1) {
      const ox = x + Math.floor(context.rng(salt + 4 + member * 2) * 7) - 3;
      const oz = z + Math.floor(context.rng(salt + 5 + member * 2) * 7) - 3;
      if (!world.isLoaded(ox, oz)) continue;
      const oy = world.heightAt(ox, oz) + 1;
      if (world.get(ox, oy - 1, oz) === AIR || !standable(world, ox, oy, oz)) continue;
      spawn(kind, ox, oy, oz, context.rng(salt + 6 + member) * Math.PI * 2);
      passive += 1;
    }
  }

  // Lopers keep to open grass in ones and twos, and are counted apart from the herds.
  if (context.tick % 600 === 300 && context.rng(5000) < 0.5 && mobs.filter((mob) => mob.kind === "loper" && mob.deadTicks === 0).length < LOPER_CAP) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const salt = 5010 + attempt * 10;
      const angle = context.rng(salt) * Math.PI * 2;
      const radius = 26 + context.rng(salt + 1) * 22;
      const x = Math.floor(px + Math.cos(angle) * radius);
      const z = Math.floor(pz + Math.sin(angle) * radius);
      if (!world.isLoaded(x, z)) continue;
      const top = world.heightAt(x, z);
      if (top < 0 || world.get(x, top, z) !== GRASS || world.skyLight(x, top + 1, z) < 13 || !standable(world, x, top + 1, z) || world.isSolid(x, top + 3, z)) continue;
      const pair = 1 + Math.floor(context.rng(salt + 2) * 2);
      for (let member = 0; member < pair; member += 1) {
        const ox = x + member * 2;
        if (!world.isLoaded(ox, z)) continue;
        const oy = world.heightAt(ox, z) + 1;
        if (world.get(ox, oy - 1, z) !== GRASS || !standable(world, ox, oy, z) || world.isSolid(ox, oy + 2, z)) continue;
        spawn("loper", ox, oy, z, context.rng(salt + 3 + member) * Math.PI * 2);
      }
      break;
    }
  }

  // Finlets school in open water at least three blocks deep.
  for (let attempt = 0; attempt < 2 && aquatic < AQUATIC_CAP; attempt += 1) {
    const salt = 3000 + attempt * 10;
    const angle = context.rng(salt) * Math.PI * 2;
    const radius = 16 + context.rng(salt + 1) * 28;
    const x = Math.floor(px + Math.cos(angle) * radius);
    const z = Math.floor(pz + Math.sin(angle) * radius);
    if (!world.isLoaded(x, z)) continue;
    const surface = world.heightAt(x, z);
    if (surface < 3 || world.get(x, surface, z) !== WATER) continue;
    let depth = 1;
    while (depth < 8 && world.get(x, surface - depth, z) === WATER) depth += 1;
    if (depth < 3) continue;
    const school = 2 + Math.floor(context.rng(salt + 2) * 3);
    for (let member = 0; member < school && aquatic < AQUATIC_CAP; member += 1) {
      const ox = x + Math.floor(context.rng(salt + 3 + member * 2) * 3) - 1;
      const oz = z + Math.floor(context.rng(salt + 4 + member * 2) * 3) - 1;
      const oy = surface - 1 - Math.floor(context.rng(salt + 9 + member) * (depth - 2));
      if (!world.isLoaded(ox, oz) || world.get(ox, oy, oz) !== WATER) continue;
      spawn("finlet", ox, oy + 0.3, oz, context.rng(salt + 6 + member) * Math.PI * 2);
      aquatic += 1;
    }
  }

  // A paddleback rows alone along the bed of deep water: never more than one about.
  if (!mobs.some((mob) => mob.kind === "paddleback" && mob.deadTicks === 0) && context.rng(3100) < PADDLEBACK_CHANCE) {
    const angle = context.rng(3101) * Math.PI * 2;
    const radius = 18 + context.rng(3102) * 26;
    const x = Math.floor(px + Math.cos(angle) * radius);
    const z = Math.floor(pz + Math.sin(angle) * radius);
    const surface = world.isLoaded(x, z) ? world.heightAt(x, z) : -1;
    if (surface >= PADDLEBACK_DEPTH + 1 && world.get(x, surface, z) === WATER) {
      let depth = 1;
      while (depth < 24 && world.get(x, surface - depth, z) === WATER) depth += 1;
      if (depth >= PADDLEBACK_DEPTH) spawn("paddleback", x, surface - depth + 1.4, z, context.rng(3103) * Math.PI * 2);
    }
  }

  if (player.creative || context.peaceful === true) return events;
  // The Gloam's open air has squalls in it: never many, never often, and never close when they come.
  const gale = context.squalls === "gale";
  if (realmAt(pz) === "gloam" && context.squalls !== "still" && context.rng(4000) < (gale ? GALE_CHANCE : 0.025) && mobs.filter((mob) => mob.kind === "squall" && mob.deadTicks === 0).length < (gale ? GALE_CAP : SQUALL_CAP)) {
    const angle = context.rng(4001) * Math.PI * 2;
    const radius = 26 + context.rng(4002) * 14;
    const x = Math.floor(px + Math.cos(angle) * radius);
    const z = Math.floor(pz + Math.sin(angle) * radius);
    const ground = world.isLoaded(x, z) ? world.heightAt(x, z) : -1;
    const y = Math.min(HEIGHT - 4, Math.floor(Math.max(ground, player.position.y) + 8 + context.rng(4003) * 6));
    if (world.isLoaded(x, z) && !world.isSolid(x, y, z) && !world.isSolid(x, y + 1, z)) spawn("squall", x, y, z, context.rng(4004) * Math.PI * 2);
  }
  for (let attempt = 0; attempt < 4 && hostile < HOSTILE_CAP; attempt += 1) {
    const salt = 2000 + attempt * 10;
    const angle = context.rng(salt) * Math.PI * 2;
    const radius = 24 + context.rng(salt + 1) * 24;
    const x = Math.floor(px + Math.cos(angle) * radius);
    const z = Math.floor(pz + Math.sin(angle) * radius);
    if (!world.isLoaded(x, z)) continue;
    const surface = world.heightAt(x, z);
    if (surface < 2) continue;
    const y = context.rng(salt + 2) < 0.5 ? surface + 1 : 4 + Math.floor(context.rng(salt + 3) * Math.max(1, surface - 4));
    if (!standable(world, x, y, z)) continue;
    const dark = Math.max(world.skyLight(x, y, z) * daylight, world.blockLight(x, y, z)) <= 7;
    if (!dark) continue;
    spawn(hostileKind(context.rng(salt + 4)), x, y, z, context.rng(salt + 5) * Math.PI * 2);
    hostile += 1;
  }
  return events;
}

export type SerializedMob = Readonly<{ readonly id: number; readonly kind: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly health: number; readonly age?: number; readonly rest?: number; readonly kept?: boolean; readonly friend?: boolean; readonly staying?: boolean; readonly shorn?: number; readonly saddled?: boolean; readonly home?: readonly [number, number] }>;

export function serializeMobs(mobs: readonly Mob[]): readonly SerializedMob[] {
  return mobs.filter((mob) => mob.deadTicks === 0).map((mob) => Object.freeze({ id: mob.id, kind: mob.kind, x: mob.position.x, y: mob.position.y, z: mob.position.z, yaw: mob.yaw, health: mob.health, ...(mob.age < 0 ? { age: mob.age } : {}), ...(mob.restTicks > 0 ? { rest: mob.restTicks } : {}), ...(mob.kept ? { kept: true } : {}), ...(mob.friend ? { friend: true, ...(mob.staying ? { staying: true } : {}) } : {}), ...(mob.shornTicks > 0 ? { shorn: mob.shornTicks } : {}), ...(mob.saddled ? { saddled: true } : {}), ...(mob.home !== null ? { home: [mob.home.x, mob.home.z] as const } : {}) }));
}

function isMobKind(value: unknown): value is MobKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MOB_DEFINITIONS, value);
}

/** Restores mobs from a save; entries with an unknown kind or non-finite numbers are dropped. */
export function deserializeMobs(data: unknown): Mob[] {
  if (!Array.isArray(data)) return [];
  const result: Mob[] = [];
  for (const entry of data) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const { id, kind, x, y, z, yaw, health } = record;
    if (!Number.isSafeInteger(id) || !isMobKind(kind)) continue;
    if (![x, y, z, yaw, health].every((value) => typeof value === "number" && Number.isFinite(value))) continue;
    const mob = createMob(id as number, kind, vec3(x as number, y as number, z as number));
    mob.yaw = yaw as number;
    mob.wanderYaw = yaw as number;
    mob.headYaw = yaw as number;
    mob.health = Math.max(1, Math.min(MOB_DEFINITIONS[kind].maxHealth, health as number));
    const { age, rest, kept, home } = record;
    if (Array.isArray(home) && home.length === 2 && home.every((value) => typeof value === "number" && Number.isFinite(value))) mob.home = Object.freeze({ x: home[0] as number, z: home[1] as number });
    if (typeof age === "number" && Number.isFinite(age)) mob.age = Math.max(-YOUNG_TICKS, Math.min(0, Math.floor(age)));
    if (typeof rest === "number" && Number.isFinite(rest)) mob.restTicks = Math.max(0, Math.min(REST_TICKS, Math.floor(rest)));
    mob.kept = kept === true;
    mob.friend = record["friend"] === true && kind === "snuffler";
    mob.staying = mob.friend && record["staying"] === true;
    if (mob.friend) mob.kept = true;
    mob.saddled = record["saddled"] === true && kind === "loper";
    if (typeof record["shorn"] === "number" && Number.isFinite(record["shorn"])) mob.shornTicks = Math.max(0, Math.min(SHORN_TICKS, Math.floor(record["shorn"])));
    result.push(mob);
  }
  return result;
}

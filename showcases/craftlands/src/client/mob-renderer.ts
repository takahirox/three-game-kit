/// <reference lib="dom" />
/**
 * Box-built creature models and the third-person wayfarer, textured from the runtime atlas.
 * Each model is a small tree of pivots so legs, arms and heads animate around their joints.
 */
import * as THREE from "three";
import { MOB_TILE } from "../shared/mob-tiles.js";
import { MOB_DEFINITIONS, STOOP_WINDUP, type MobKind } from "../shared/mobs.js";
import type { Vec3 } from "../shared/world.js";

export interface MobRendererInspection {
  readonly models: number;
  readonly kinds: Readonly<Record<string, number>>;
}

export interface MobView {
  readonly id: number;
  readonly kind: MobKind;
  readonly position: Vec3;
  readonly yaw: number;
  readonly headYaw: number;
  readonly headPitch?: number;
  readonly walkPhase: number;
  readonly hurtTicks: number;
  readonly deadTicks: number;
  readonly swell: number;
  readonly sunstruck: boolean;
  readonly health: number;
  readonly young?: boolean;
  readonly shorn?: boolean;
  readonly saddled?: boolean;
  readonly friend?: boolean;
  readonly staying?: boolean;
  readonly scrabbling?: boolean;
}

export interface PlayerModelView {
  readonly position: Vec3;
  readonly yaw: number;
  readonly pitch: number;
  readonly walkPhase: number;
  readonly swing: number;
  readonly sneaking: boolean;
  readonly hurtTicks: number;
  /** Heading of the seat the wayfarer is sitting in, or null when on foot. */
  readonly seatYaw: number | null;
  /** Seated astride a mount, legs down either side, instead of on a deck with legs out in front. */
  readonly astride?: boolean;
  /** Material of the piece worn on the head, body, legs and feet, or null where nothing is worn. */
  readonly armor: readonly (string | null)[];
}

export interface MobRenderer {
  sync(mobs: readonly MobView[], timeSeconds: number, brightnessAt: (x: number, y: number, z: number) => number): void;
  setPlayerModel(view: PlayerModelView | null): void;
  inspect(): MobRendererInspection;
  dispose(): void;
}

type TileUv = (tile: number) => readonly [number, number, number, number];
/** Tiles per BoxGeometry face in Three.js order: +x, −x, +y, −y, +z, −z. The model faces −z. */
type FaceTiles = readonly [number, number, number, number, number, number];
type Role = string;

interface PartSpec {
  readonly role: Role;
  readonly parent: Role | null;
  readonly pivot: readonly [number, number, number];
  /** Width, height, depth in blocks; null for an empty joint. */
  readonly size: readonly [number, number, number] | null;
  readonly offset: readonly [number, number, number];
  readonly tiles: FaceTiles;
  /** Initial rotation applied before animation (a hunched back, a raked quill). */
  readonly rest?: readonly [number, number, number];
}

type ModelKind = MobKind | "wayfarer";

const DEATH_TICKS = 20;

function uniform(tile: number): FaceTiles {
  return [tile, tile, tile, tile, tile, tile];
}

function withFront(front: number, other: number, bottom = other, top = other): FaceTiles {
  return [other, other, top, bottom, other, front];
}

const ARMOR_MATERIALS = ["hide", "iron", "diamond"] as const;
/** Plate roles by armour slot: head, body, legs, feet. */
const ARMOR_PIECES: readonly (readonly string[])[] = [["helm"], ["body", "bodyL", "bodyR"], ["legsL", "legsR"], ["feetL", "feetR"]];

function part(role: Role, parent: Role | null, pivot: readonly [number, number, number], size: readonly [number, number, number] | null, offset: readonly [number, number, number], tiles: FaceTiles, rest?: readonly [number, number, number]): PartSpec {
  return rest === undefined ? { role, parent, pivot, size, offset, tiles } : { role, parent, pivot, size, offset, tiles, rest };
}

/** Four legs under a body box; role names drive the diagonal walk cycle. */
function fourLegs(parent: Role | null, x: number, z: number, top: number, width: number, height: number, tile: number): readonly PartSpec[] {
  const size: readonly [number, number, number] = [width, height, width];
  const offset: readonly [number, number, number] = [0, -height / 2, 0];
  return [
    part("legFL", parent, [x, top, -z], size, offset, uniform(tile)),
    part("legFR", parent, [-x, top, -z], size, offset, uniform(tile)),
    part("legBL", parent, [x, top, z], size, offset, uniform(tile)),
    part("legBR", parent, [-x, top, z], size, offset, uniform(tile)),
  ];
}

const T = MOB_TILE;

/**
 * Every creature is a small tree of boxes. Models face −z; roles named leg*, arm* and head are animated,
 * every other role is a fixed ornament (shell, horns, crest, quills, cap) that gives the silhouette.
 */
const MODEL_SPECS: Readonly<Record<ModelKind, readonly PartSpec[]>> = Object.freeze({
  // Squall: a flat dark body, two long wings that beat, a pale belly and a whip of a tail.
  squall: [
    part("body", null, [0, 0.22, 0], [0.5, 0.2, 0.8], [0, 0, 0], withFront(T.squallFace, T.squallBack, T.squallBelly)),
    part("wingL", "body", [0.25, 0.02, 0.02], [0.75, 0.06, 0.56], [0.375, 0, 0], withFront(T.squallBack, T.squallBack, T.squallBelly)),
    part("wingR", "body", [-0.25, 0.02, 0.02], [0.75, 0.06, 0.56], [-0.375, 0, 0], withFront(T.squallBack, T.squallBack, T.squallBelly)),
    part("tail", "body", [0, 0, 0.4], [0.07, 0.07, 0.8], [0, 0, 0.4], uniform(T.squallBack)),
  ],
  // Driftling: a soft bell hung in the air, a pale crown, a frilled hem, and four ribbons trailing under it.
  driftling: [
    part("body", null, [0, 0.5, 0], [0.5, 0.34, 0.5], [0, 0.17, 0], withFront(T.driftlingFace, T.driftlingBell)),
    part("crown", "body", [0, 0.34, 0], [0.32, 0.12, 0.32], [0, 0.06, 0], uniform(T.driftlingRibbon)),
    part("hem", "body", [0, 0, 0], [0.6, 0.07, 0.6], [0, 0, 0], uniform(T.driftlingRibbon)),
    part("legFL", null, [0.14, 0.5, -0.14], [0.06, 0.46, 0.06], [0, -0.23, 0], uniform(T.driftlingRibbon)),
    part("legFR", null, [-0.14, 0.5, -0.14], [0.06, 0.4, 0.06], [0, -0.2, 0], uniform(T.driftlingRibbon)),
    part("legBL", null, [0.14, 0.5, 0.14], [0.06, 0.38, 0.06], [0, -0.19, 0], uniform(T.driftlingRibbon)),
    part("legBR", null, [-0.14, 0.5, 0.14], [0.06, 0.48, 0.06], [0, -0.24, 0], uniform(T.driftlingRibbon)),
  ],
  // Mossback: wide and low, with a two-tier mossy shell and a small head peeking out in front.
  mossback: [
    part("body", null, [0, 0.2, 0], [0.7, 0.28, 0.95], [0, 0.14, 0], uniform(T.mossbackSkin)),
    part("shell", "body", [0, 0.24, 0.03], [0.94, 0.3, 1.12], [0, 0.15, 0], [T.mossbackShell, T.mossbackShell, T.mossbackShellTop, T.mossbackSkin, T.mossbackShell, T.mossbackShell]),
    part("shellTop", "shell", [0, 0.3, 0.02], [0.62, 0.16, 0.78], [0, 0.08, 0], uniform(T.mossbackShellTop)),
    part("head", null, [0, 0.38, -0.5], [0.3, 0.28, 0.34], [0, 0, -0.14], withFront(T.mossbackFace, T.mossbackSkin)),
    part("tail", "body", [0, 0.16, 0.5], [0.1, 0.1, 0.2], [0, 0, 0.08], uniform(T.mossbackSkin), [0.4, 0, 0]),
    ...fourLegs(null, 0.3, 0.36, 0.22, 0.22, 0.22, T.mossbackSkin),
  ],
  // Loper: all leg and neck. A narrow body carried high, a long face with a pale blaze, swept ears, a dark mane and a switch of a tail.
  loper: [
    part("body", null, [0, 0.8, 0], [0.5, 0.4, 1.1], [0, 0.2, 0], uniform(T.loperCoat)),
    part("neck", "body", [0, 0.3, -0.46], [0.22, 0.56, 0.24], [0, 0.24, 0], uniform(T.loperCoat), [-0.42, 0, 0]),
    part("mane", "neck", [0, 0.02, 0.14], [0.07, 0.56, 0.08], [0, 0.26, 0], uniform(T.loperMane)),
    part("head", null, [0, 1.58, -0.7], [0.26, 0.26, 0.48], [0, 0.03, -0.13], withFront(T.loperFace, T.loperCoat)),
    part("earL", "head", [0.09, 0.15, 0.06], [0.07, 0.2, 0.06], [0, 0.09, 0], uniform(T.loperMane), [0.4, 0, -0.22]),
    part("earR", "head", [-0.09, 0.15, 0.06], [0.07, 0.2, 0.06], [0, 0.09, 0], uniform(T.loperMane), [0.4, 0, 0.22]),
    part("tail", "body", [0, 0.34, 0.55], [0.1, 0.52, 0.1], [0, -0.24, 0.02], uniform(T.loperMane), [0.3, 0, 0]),
    // The riding pad and its flaps: shown only once it has been put on.
    part("pad", "body", [0, 0.4, 0.02], [0.56, 0.07, 0.52], [0, 0.035, 0], uniform(T.loperPad)),
    part("padL", "pad", [0.27, 0.03, 0], [0.04, 0.26, 0.4], [0, -0.13, 0], uniform(T.loperPad)),
    part("padR", "pad", [-0.27, 0.03, 0], [0.04, 0.26, 0.4], [0, -0.13, 0], uniform(T.loperPad)),
    ...fourLegs(null, 0.17, 0.42, 0.82, 0.14, 0.82, T.loperLeg),
  ],
  // Snuffler: a slim striped body, a long drooping snout, upright ears and a flag tail.
  snuffler: [
    part("body", null, [0, 0.3, 0], [0.46, 0.4, 0.9], [0, 0.2, 0], [T.snufflerHide, T.snufflerHide, T.snufflerHide, T.snufflerSnout, T.snufflerHide, T.snufflerHide]),
    part("head", null, [0, 0.56, -0.45], [0.38, 0.36, 0.36], [0, 0.02, -0.16], withFront(T.snufflerFace, T.snufflerHide)),
    part("snout", "head", [0, -0.06, -0.34], [0.16, 0.16, 0.3], [0, -0.02, -0.13], uniform(T.snufflerSnout), [0.35, 0, 0]),
    part("earL", "head", [0.13, 0.2, -0.08], [0.1, 0.2, 0.06], [0, 0.08, 0], uniform(T.snufflerSnout), [0, 0, -0.25]),
    part("earR", "head", [-0.13, 0.2, -0.08], [0.1, 0.2, 0.06], [0, 0.08, 0], uniform(T.snufflerSnout), [0, 0, 0.25]),
    part("tail", "body", [0, 0.36, 0.45], [0.08, 0.34, 0.08], [0, 0.15, 0], uniform(T.snufflerSnout), [0.5, 0, 0]),
    // One that has taken to the wayfarer wears a twist of their scarf.
    part("scarf", "body", [0, 0.2, -0.36], [0.5, 0.44, 0.14], [0, 0, 0], uniform(T.wayfarerScarf)),
    ...fourLegs(null, 0.15, 0.33, 0.3, 0.14, 0.3, T.snufflerSnout),
  ],
  // Tuftram: a tall shaggy barrel on dark legs with a hump and two swept-back horns.
  tuftram: [
    part("body", null, [0, 0.5, 0], [0.74, 0.7, 1.0], [0, 0.35, 0], uniform(T.tuftramFleece)),
    part("hump", "body", [0, 0.7, -0.22], [0.58, 0.18, 0.5], [0, 0.08, 0], uniform(T.tuftramFleece)),
    // The same animal without its fleece: shown in place of the body and hump while it grows back.
    part("clipped", null, [0, 0.52, 0], [0.56, 0.5, 0.92], [0, 0.25, 0], uniform(T.tuftramShorn)),
    part("head", null, [0, 0.98, -0.5], [0.4, 0.46, 0.38], [0, 0, -0.17], withFront(T.tuftramFace, T.tuftramLeg, T.tuftramLeg, T.tuftramFleece)),
    part("hornL", "head", [0.2, 0.2, -0.1], [0.1, 0.1, 0.42], [0.04, 0, 0.16], uniform(T.tuftramHorn), [0.5, 0.35, 0]),
    part("hornR", "head", [-0.2, 0.2, -0.1], [0.1, 0.1, 0.42], [-0.04, 0, 0.16], uniform(T.tuftramHorn), [0.5, -0.35, 0]),
    ...fourLegs(null, 0.24, 0.36, 0.5, 0.2, 0.5, T.tuftramLeg),
  ],
  // Pipwing: a round body on two stilt legs, a raised neck, a tall crest and a fanned tail.
  pipwing: [
    part("body", null, [0, 0.36, 0], [0.34, 0.32, 0.44], [0, 0.16, 0], uniform(T.pipwingBody)),
    part("wingL", "body", [0.18, 0.2, 0], [0.05, 0.22, 0.34], [0, 0, 0.02], uniform(T.pipwingCrest)),
    part("wingR", "body", [-0.18, 0.2, 0], [0.05, 0.22, 0.34], [0, 0, 0.02], uniform(T.pipwingCrest)),
    part("tailFan", "body", [0, 0.26, 0.22], [0.3, 0.05, 0.26], [0, 0, 0.11], uniform(T.pipwingCrest), [0.7, 0, 0]),
    part("head", null, [0, 0.62, -0.16], [0.2, 0.3, 0.2], [0, 0.1, -0.02], withFront(T.pipwingFace, T.pipwingBody)),
    part("beak", "head", [0, 0.1, -0.12], [0.08, 0.07, 0.16], [0, 0, -0.07], uniform(T.pipwingBeak)),
    part("crest", "head", [0, 0.25, 0.0], [0.05, 0.2, 0.2], [0, 0.08, 0.03], uniform(T.pipwingCrest), [-0.3, 0, 0]),
    part("legL", null, [0.08, 0.36, 0.02], [0.05, 0.36, 0.05], [0, -0.18, 0], uniform(T.pipwingLeg)),
    part("legR", null, [-0.08, 0.36, 0.02], [0.05, 0.36, 0.05], [0, -0.18, 0], uniform(T.pipwingLeg)),
  ],
  // Stiltwader: a small body carried high on two reed-thin legs, a long neck held in a crook, and a bill like a spearhead.
  stiltwader: [
    part("body", null, [0, 1.0, 0.04], [0.3, 0.3, 0.52], [0, 0.15, 0], uniform(T.stiltwaderPlume)),
    part("tailFan", "body", [0, 0.2, 0.26], [0.22, 0.05, 0.22], [0, 0, 0.1], uniform(T.stiltwaderPlume), [0.5, 0, 0]),
    part("wingL", "body", [0.16, 0.16, 0], [0.04, 0.22, 0.44], [0, 0, 0.02], uniform(T.stiltwaderWing)),
    part("wingR", "body", [-0.16, 0.16, 0], [0.04, 0.22, 0.44], [0, 0, 0.02], uniform(T.stiltwaderWing)),
    part("neck", "body", [0, 0.24, -0.22], [0.1, 0.42, 0.1], [0, 0.2, 0], uniform(T.stiltwaderPlume), [0.25, 0, 0]),
    part("head", null, [0, 1.62, -0.3], [0.16, 0.16, 0.2], [0, 0.04, -0.02], withFront(T.stiltwaderFace, T.stiltwaderPlume)),
    part("beak", "head", [0, 0.02, -0.12], [0.05, 0.05, 0.3], [0, 0, -0.14], uniform(T.stiltwaderLeg)),
    part("legL", null, [0.07, 1.0, 0.04], [0.04, 1.0, 0.04], [0, -0.5, 0], uniform(T.stiltwaderLeg)),
    part("legR", null, [-0.07, 1.0, 0.04], [0.04, 1.0, 0.04], [0, -0.5, 0], uniform(T.stiltwaderLeg)),
  ],
  // Peddler: a stout figure under a wide-brimmed hat, bent a little by a tall pack with a bedroll on top.
  peddler: [
    part("upper", null, [0, 0.62, 0], null, [0, 0, 0], uniform(0), [0.08, 0, 0]),
    part("torso", "upper", [0, 0, 0], [0.58, 0.72, 0.36], [0, 0.36, 0], uniform(T.peddlerCoat)),
    part("pack", "torso", [0, 0.42, 0.26], [0.5, 0.74, 0.3], [0, 0, 0.04], uniform(T.peddlerPack)),
    part("roll", "pack", [0, 0.44, 0.04], [0.62, 0.2, 0.22], [0, 0, 0], uniform(T.peddlerRoll)),
    part("head", "upper", [0, 0.72, 0], [0.46, 0.44, 0.46], [0, 0.22, 0], withFront(T.peddlerFace, T.peddlerHat, T.peddlerCoat, T.peddlerHat)),
    part("brim", "head", [0, 0.4, 0], [0.86, 0.06, 0.86], [0, 0, 0], uniform(T.peddlerHat)),
    part("crown", "head", [0, 0.44, 0], [0.4, 0.2, 0.4], [0, 0.08, 0], uniform(T.peddlerHat)),
    part("armL", "upper", [0.39, 0.62, 0], [0.2, 0.64, 0.24], [0, -0.26, 0], uniform(T.peddlerCoat)),
    part("armR", "upper", [-0.39, 0.62, 0], [0.2, 0.64, 0.24], [0, -0.26, 0], uniform(T.peddlerCoat)),
    part("legL", null, [0.14, 0.62, 0], [0.26, 0.62, 0.28], [0, -0.31, 0], uniform(T.peddlerPack)),
    part("legR", null, [-0.14, 0.62, 0], [0.26, 0.62, 0.28], [0, -0.31, 0], uniform(T.peddlerPack)),
  ],
  // Finlet: a narrow body with a tail that beats from side to side, a back fin and two small side fins.
  // Paddleback: a low dome of shell, a blunt head out in front, and four paddles that row in pairs.
  paddleback: [
    part("body", null, [0, 0.3, 0], [1.0, 0.36, 1.25], [0, 0.02, 0], uniform(T.paddlebackShell)),
    part("crown", "body", [0, 0.2, 0], [0.7, 0.14, 0.9], [0, 0.05, 0], uniform(T.paddlebackShell)),
    part("plate", "body", [0, -0.16, 0], [0.9, 0.08, 1.1], [0, -0.03, 0], uniform(T.paddlebackSkin)),
    part("head", "body", [0, -0.02, -0.62], [0.3, 0.24, 0.34], [0, 0, -0.15], withFront(T.paddlebackFace, T.paddlebackSkin)),
    part("paddleFL", "body", [0.45, -0.1, -0.36], [0.6, 0.07, 0.3], [0.3, 0, 0], uniform(T.paddlebackSkin), [0, -0.35, 0]),
    part("paddleFR", "body", [-0.45, -0.1, -0.36], [0.6, 0.07, 0.3], [-0.3, 0, 0], uniform(T.paddlebackSkin), [0, 0.35, 0]),
    part("paddleBL", "body", [0.42, -0.1, 0.48], [0.36, 0.06, 0.24], [0.18, 0, 0], uniform(T.paddlebackSkin), [0, 0.5, 0]),
    part("paddleBR", "body", [-0.42, -0.1, 0.48], [0.36, 0.06, 0.24], [-0.18, 0, 0], uniform(T.paddlebackSkin), [0, -0.5, 0]),
    part("tail", "body", [0, -0.1, 0.62], [0.1, 0.07, 0.2], [0, 0, 0.1], uniform(T.paddlebackSkin)),
  ],
  finlet: [
    part("body", null, [0, 0.15, 0], [0.14, 0.2, 0.4], [0, 0, 0], withFront(T.finletFace, T.finletScale)),
    part("tail", "body", [0, 0, 0.2], [0.04, 0.22, 0.18], [0, 0, 0.09], uniform(T.finletFin)),
    part("backFin", "body", [0, 0.1, 0.02], [0.03, 0.1, 0.18], [0, 0.04, 0], uniform(T.finletFin), [-0.25, 0, 0]),
    part("finL", "body", [0.07, -0.05, -0.06], [0.1, 0.03, 0.1], [0.05, 0, 0], uniform(T.finletFin), [0, 0, -0.5]),
    part("finR", "body", [-0.07, -0.05, -0.06], [0.1, 0.03, 0.1], [-0.05, 0, 0], uniform(T.finletFin), [0, 0, 0.5]),
  ],
  // Gloomkin: short legs, a broad back bent forward, a heavy neckless head and arms that reach the ground.
  // Stonewake: a slab-shouldered giant of basalt, arms hanging to its knees, amber burning in its chest.
  stonewake: [
    part("upper", null, [0, 1.15, 0], null, [0, 0, 0], uniform(0), [0.1, 0, 0]),
    part("torso", "upper", [0, 0, 0], [1.3, 1.05, 0.72], [0, 0.52, 0], withFront(T.stonewakeCore, T.stonewakeBody)),
    part("shoulders", "torso", [0, 0.95, 0], [1.7, 0.36, 0.8], [0, 0.1, 0], uniform(T.stonewakeBody)),
    part("head", "upper", [0, 1.22, -0.08], [0.66, 0.6, 0.62], [0, 0.3, -0.04], withFront(T.stonewakeFace, T.stonewakeBody)),
    part("armL", "upper", [0.86, 0.98, 0], [0.42, 1.55, 0.46], [0, -0.7, 0], uniform(T.stonewakeBody), [-0.1, 0, 0]),
    part("armR", "upper", [-0.86, 0.98, 0], [0.42, 1.55, 0.46], [0, -0.7, 0], uniform(T.stonewakeBody), [-0.1, 0, 0]),
    part("legL", null, [0.36, 1.15, 0], [0.5, 1.15, 0.54], [0, -0.575, 0], uniform(T.stonewakeBody)),
    part("legR", null, [-0.36, 1.15, 0], [0.5, 1.15, 0.54], [0, -0.575, 0], uniform(T.stonewakeBody)),
  ],
  gloomkin: [
    part("upper", null, [0, 0.5, 0], null, [0, 0, 0], uniform(0), [0.38, 0, 0]),
    part("torso", "upper", [0, 0, 0], [0.66, 0.7, 0.42], [0, 0.35, 0], withFront(T.gloomkinBelly, T.gloomkinHide)),
    part("ridge", "torso", [0, 0.5, 0.22], [0.2, 0.5, 0.12], [0, 0, 0.05], uniform(T.gloomkinBelly)),
    part("head", "upper", [0, 0.66, -0.12], [0.62, 0.5, 0.56], [0, 0.2, -0.1], withFront(T.gloomkinFace, T.gloomkinHide)),
    part("armL", "upper", [0.44, 0.6, 0], [0.2, 1.0, 0.22], [0, -0.42, 0], uniform(T.gloomkinHide), [-0.38, 0, 0]),
    part("armR", "upper", [-0.44, 0.6, 0], [0.2, 1.0, 0.22], [0, -0.42, 0], uniform(T.gloomkinHide), [-0.38, 0, 0]),
    part("legL", null, [0.17, 0.5, 0], [0.24, 0.5, 0.26], [0, -0.25, 0], uniform(T.gloomkinHide)),
    part("legR", null, [-0.17, 0.5, 0], [0.24, 0.5, 0.26], [0, -0.25, 0], uniform(T.gloomkinHide)),
  ],
  // Thornback: a low bark-plated beast bristling with raked quills.
  thornback: [
    part("body", null, [0, 0.34, 0], [0.72, 0.46, 1.04], [0, 0.23, 0], uniform(T.thornbackBark)),
    part("head", null, [0, 0.56, -0.52], [0.46, 0.38, 0.4], [0, 0, -0.18], withFront(T.thornbackFace, T.thornbackBark)),
    part("quillA", "body", [0, 0.46, -0.3], [0.08, 0.5, 0.08], [0, 0.22, 0], uniform(T.thornbackQuill), [0.5, 0, 0]),
    part("quillB", "body", [0.2, 0.46, -0.05], [0.08, 0.6, 0.08], [0, 0.27, 0], uniform(T.thornbackQuill), [0.55, 0, -0.3]),
    part("quillC", "body", [-0.2, 0.46, -0.05], [0.08, 0.6, 0.08], [0, 0.27, 0], uniform(T.thornbackQuill), [0.55, 0, 0.3]),
    part("quillD", "body", [0.12, 0.46, 0.25], [0.08, 0.52, 0.08], [0, 0.24, 0], uniform(T.thornbackQuill), [0.75, 0, -0.18]),
    part("quillE", "body", [-0.12, 0.46, 0.25], [0.08, 0.52, 0.08], [0, 0.24, 0], uniform(T.thornbackQuill), [0.75, 0, 0.18]),
    part("quillF", "body", [0, 0.4, 0.5], [0.08, 0.44, 0.08], [0, 0.2, 0], uniform(T.thornbackQuill), [1.1, 0, 0]),
    ...fourLegs(null, 0.26, 0.38, 0.34, 0.2, 0.34, T.thornbackBark),
  ],
  // Sporecap: a pale stem on two stubby feet under a broad two-tier cap.
  sporecap: [
    part("body", null, [0, 0.28, 0], [0.42, 0.72, 0.42], [0, 0.36, 0], withFront(T.sporecapFace, T.sporecapStem)),
    part("cap", "body", [0, 0.7, 0], [1.02, 0.28, 1.02], [0, 0.14, 0], [T.sporecapCap, T.sporecapCap, T.sporecapCap, T.sporecapGill, T.sporecapCap, T.sporecapCap]),
    part("capTop", "cap", [0, 0.28, 0], [0.68, 0.2, 0.68], [0, 0.1, 0], uniform(T.sporecapCap)),
    part("legL", null, [0.12, 0.28, 0], [0.18, 0.28, 0.2], [0, -0.14, 0], uniform(T.sporecapStem)),
    part("legR", null, [-0.12, 0.28, 0], [0.18, 0.28, 0.2], [0, -0.14, 0], uniform(T.sporecapStem)),
  ],
  // The wayfarer: hooded head, scarf, tunic and a pack on the back.
  wayfarer: [
    part("upper", null, [0, 0.75, 0], null, [0, 0, 0], uniform(0)),
    part("torso", "upper", [0, 0, 0], [0.5, 0.75, 0.25], [0, 0.375, 0], uniform(T.wayfarerTunic)),
    part("pack", "torso", [0, 0.4, 0.2], [0.4, 0.46, 0.18], [0, 0, 0.02], uniform(T.wayfarerPack)),
    part("scarf", "upper", [0, 0.72, 0], [0.56, 0.12, 0.34], [0, 0, 0], uniform(T.wayfarerScarf)),
    part("head", "upper", [0, 0.75, 0], [0.5, 0.5, 0.5], [0, 0.25, 0], withFront(T.wayfarerFace, T.wayfarerHood, T.wayfarerSkin, T.wayfarerHood)),
    part("hoodPeak", "head", [0, 0.5, 0.12], [0.3, 0.1, 0.3], [0, 0.04, 0], uniform(T.wayfarerHood)),
    part("armL", "upper", [0.375, 0.625, 0], [0.25, 0.75, 0.25], [0, -0.25, 0], [T.wayfarerTunic, T.wayfarerTunic, T.wayfarerTunic, T.wayfarerSkin, T.wayfarerTunic, T.wayfarerTunic]),
    part("armR", "upper", [-0.375, 0.625, 0], [0.25, 0.75, 0.25], [0, -0.25, 0], [T.wayfarerTunic, T.wayfarerTunic, T.wayfarerTunic, T.wayfarerSkin, T.wayfarerTunic, T.wayfarerTunic]),
    part("legL", null, [0.125, 0.75, 0], [0.25, 0.75, 0.25], [0, -0.375, 0], uniform(T.wayfarerTrousers)),
    part("legR", null, [-0.125, 0.75, 0], [0.25, 0.75, 0.25], [0, -0.375, 0], uniform(T.wayfarerTrousers)),
    // Armour plates ride on the limbs they cover, one set per material; only the worn ones are shown.
    ...ARMOR_MATERIALS.flatMap((material) => {
      const plate = uniform(material === "hide" ? T.armorHide : material === "iron" ? T.armorIron : T.armorDiamond);
      return [
        part(`helm:${material}`, "head", [0, 0, 0], [0.56, 0.27, 0.56], [0, 0.47, 0], plate),
        part(`body:${material}`, "torso", [0, 0, 0], [0.56, 0.5, 0.31], [0, 0.47, 0], plate),
        part(`bodyL:${material}`, "armL", [0, 0, 0], [0.31, 0.3, 0.31], [0, -0.03, 0], plate),
        part(`bodyR:${material}`, "armR", [0, 0, 0], [0.31, 0.3, 0.31], [0, -0.03, 0], plate),
        part(`legsL:${material}`, "legL", [0, 0, 0], [0.3, 0.42, 0.3], [0, -0.23, 0], plate),
        part(`legsR:${material}`, "legR", [0, 0, 0], [0.3, 0.42, 0.3], [0, -0.23, 0], plate),
        part(`feetL:${material}`, "legL", [0, 0, 0], [0.31, 0.22, 0.34], [0, -0.64, -0.015], plate),
        part(`feetR:${material}`, "legR", [0, 0, 0], [0.31, 0.22, 0.34], [0, -0.64, -0.015], plate),
      ];
    }),
  ],
});

interface Model {
  readonly kind: ModelKind;
  readonly root: THREE.Group;
  readonly parts: Map<Role, THREE.Group>;
  /** Rest pitch per role, so animation adds to the authored pose instead of replacing it. */
  readonly rest: Map<Role, number>;
  readonly material: THREE.MeshBasicMaterial;
}

function wrapAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

class Renderer implements MobRenderer {
  private readonly baseMaterial: THREE.MeshBasicMaterial;
  private readonly geometries = new Map<string, THREE.BoxGeometry>();
  private readonly models = new Map<number, Model>();
  private playerModel: Model | null = null;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene, atlas: THREE.Texture, private readonly tileUv: TileUv) {
    this.baseMaterial = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.5, side: THREE.FrontSide });
  }

  private geometry(kind: ModelKind, spec: PartSpec): THREE.BoxGeometry {
    const key = `${kind}:${spec.role}`;
    const cached = this.geometries.get(key);
    if (cached !== undefined) return cached;
    const [width, height, depth] = spec.size ?? [0.1, 0.1, 0.1];
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    // BoxGeometry emits four vertices per face in the order (0,1), (1,1), (0,0), (1,0).
    spec.tiles.forEach((tile, face) => {
      const [u0, v0, u1, v1] = this.tileUv(tile);
      uv.setXY(face * 4, u0, v1);
      uv.setXY(face * 4 + 1, u1, v1);
      uv.setXY(face * 4 + 2, u0, v0);
      uv.setXY(face * 4 + 3, u1, v0);
    });
    uv.needsUpdate = true;
    this.geometries.set(key, geometry);
    return geometry;
  }

  private build(kind: ModelKind): Model {
    const root = new THREE.Group();
    root.rotation.order = "YXZ";
    const material = this.baseMaterial.clone();
    const parts = new Map<Role, THREE.Group>();
    const rest = new Map<Role, number>();
    for (const spec of MODEL_SPECS[kind]) {
      rest.set(spec.role, spec.rest?.[0] ?? 0);
      const pivot = new THREE.Group();
      pivot.position.set(spec.pivot[0], spec.pivot[1], spec.pivot[2]);
      if (spec.rest !== undefined) pivot.rotation.set(spec.rest[0], spec.rest[1], spec.rest[2]);
      if (spec.size !== null) {
        const mesh = new THREE.Mesh(this.geometry(kind, spec), material);
        mesh.layers.enable(1);
        mesh.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
        mesh.frustumCulled = true;
        pivot.add(mesh);
      }
      const parent = spec.parent === null ? root : parts.get(spec.parent) ?? root;
      parent.add(pivot);
      parts.set(spec.role, pivot);
    }
    this.scene.add(root);
    return { kind, root, parts, rest, material };
  }

  private drop(model: Model): void {
    this.scene.remove(model.root);
    model.material.dispose();
  }

  /** Swings legs (and arms, around their rest pose) with the walk phase. `reach` scales the arm swing. */
  private animateLimbs(model: Model, walkPhase: number, reach: number): void {
    const swing = Math.sin(walkPhase) * 0.6;
    const rotate = (role: Role, x: number): void => { const joint = model.parts.get(role); if (joint !== undefined) joint.rotation.x = (model.rest.get(role) ?? 0) + x; };
    rotate("legFL", swing);
    rotate("legBR", swing);
    rotate("legFR", -swing);
    rotate("legBL", -swing);
    rotate("legL", swing);
    rotate("legR", -swing);
    rotate("armL", -swing * reach);
    rotate("armR", swing * reach);
    // A swimmer's tail beats sideways, the body answering a little.
    const tail = model.parts.get("tail");
    if (tail !== undefined) { tail.rotation.y = Math.sin(walkPhase * 1.5) * 0.6; const body = model.parts.get("body"); if (body !== undefined) body.rotation.y = -Math.sin(walkPhase * 1.5) * 0.12; }
  }

  private animateHead(model: Model, relativeYaw: number, pitch: number): void {
    const head = model.parts.get("head");
    if (head === undefined) return;
    head.rotation.y = clamp(wrapAngle(relativeYaw), -1.2, 1.2);
    head.rotation.x = clamp(pitch, -0.8, 0.8);
  }

  private tint(model: Model, brightness: number, hurt: boolean, sunstruck: boolean, flash: boolean, deadTicks: number): void {
    let r = 1;
    let g = 1;
    let b = 1;
    if (hurt) { g = 0.45; b = 0.45; }
    else if (sunstruck) { r = 1.25; g = 1.2; b = 1.05; }
    const level = flash ? Math.max(brightness, 1) * 2 : brightness;
    model.material.color.setRGB(r * level, g * level, b * level);
    const dying = deadTicks > 0;
    if (model.material.transparent !== dying) { model.material.transparent = dying; model.material.needsUpdate = true; }
    model.material.opacity = dying ? 1 - Math.min(1, deadTicks / DEATH_TICKS) * 0.9 : 1;
  }

  sync(mobs: readonly MobView[], timeSeconds: number, brightnessAt: (x: number, y: number, z: number) => number): void {
    if (this.disposed) return;
    const seen = new Set<number>();
    for (const view of mobs) {
      seen.add(view.id);
      let model = this.models.get(view.id);
      if (model === undefined || model.kind !== view.kind) {
        if (model !== undefined) this.drop(model);
        model = this.build(view.kind);
        this.models.set(view.id, model);
      }
      const definition = MOB_DEFINITIONS[view.kind];
      const tilt = Math.min(1, view.deadTicks / DEATH_TICKS) * (Math.PI / 2);
      model.root.position.set(view.position.x, view.position.y, view.position.z);
      model.root.rotation.set(0, view.yaw, tilt);
      // The young are small all over except the head, which they grow into.
      const young = view.young === true;
      model.root.scale.setScalar(young ? 0.55 : 1);
      model.parts.get("head")?.scale.setScalar(young ? 1.35 : 1);
      const pad = model.parts.get("pad");
      if (pad !== undefined) pad.visible = view.saddled === true;
      const scarf = model.parts.get("scarf");
      if (scarf !== undefined) scarf.visible = view.friend === true;
      const clipped = model.parts.get("clipped");
      if (clipped !== undefined) { const shorn = view.shorn === true; clipped.visible = shorn; const body = model.parts.get("body"); if (body !== undefined) body.visible = !shorn; }
      this.animateLimbs(model, view.deadTicks > 0 ? 0 : view.walkPhase, view.kind === "gloomkin" ? 0.45 : view.kind === "stonewake" ? 0.35 : 1);
      // A stonewake rears before its blow: both arms go up over its head, then come down as the count runs out.
      if (view.kind === "stonewake" && view.swell > 0 && view.deadTicks === 0) {
        const lift = Math.min(1, view.swell / 26);
        for (const role of ["armL", "armR"]) { const arm = model.parts.get(role); if (arm !== undefined) arm.rotation.x = -0.1 - lift * 2.7; }
        const upper = model.parts.get("upper"); if (upper !== undefined) upper.rotation.x = 0.1 - lift * 0.28;
      } else if (view.kind === "stonewake") { const upper = model.parts.get("upper"); if (upper !== undefined) upper.rotation.x = 0.1; }
      // Scrabbling over a find: nose to the ground, working at it. Told to wait: sat back on its haunches.
      this.animateHead(model, view.scrabbling === true ? 0 : view.headYaw - view.yaw, view.scrabbling === true ? -0.75 + Math.sin(timeSeconds * 14) * 0.18 : view.headPitch ?? 0);
      if (view.kind === "snuffler" && view.deadTicks === 0) model.root.rotation.x = view.staying === true ? 0.32 : 0;
      // A sporecap's cap balloons and pulses pale as it gets ready to burst.
      const cap = model.parts.get("cap");
      if (cap !== undefined) { const grow = 1 + Math.min(1, view.swell / 90) * 0.45 + (view.swell > 0 ? Math.sin(timeSeconds * 22) * 0.03 : 0); cap.scale.set(grow, 1 + (grow - 1) * 1.6, grow); }
      const flash = view.kind === "sporecap" && view.swell > 0 && Math.floor(view.swell / 6) % 2 === 0;
      // A squall's wings beat slow when it wheels, sweep back when it hangs, and fold when it stoops.
      if (view.kind === "squall") {
        const stoop = view.swell > STOOP_WINDUP; const hang = view.swell > 0 && !stoop;
        const beat = view.deadTicks > 0 ? 0.5 : stoop ? -0.55 : hang ? 0.45 + Math.sin(timeSeconds * 22) * 0.08 : Math.sin(timeSeconds * 5 + view.id) * 0.45;
        const left = model.parts.get("wingL"); const right = model.parts.get("wingR"); const tail = model.parts.get("tail");
        if (left !== undefined) left.rotation.z = beat;
        if (right !== undefined) right.rotation.z = -beat;
        if (tail !== undefined) tail.rotation.y = Math.sin(timeSeconds * 3 + view.id) * 0.3;
        model.root.rotation.x = stoop ? -0.7 : hang ? -0.35 : 0;
      }
      // A paddleback rows: fore paddles sweep down and back together, hind ones trail and steer.
      if (view.kind === "paddleback") {
        const stroke = view.deadTicks > 0 ? 0 : Math.sin(view.walkPhase * 0.9 + timeSeconds * 1.6 + view.id);
        const reach = 0.42;
        const fl = model.parts.get("paddleFL"); const fr = model.parts.get("paddleFR"); const bl = model.parts.get("paddleBL"); const br = model.parts.get("paddleBR");
        if (fl !== undefined) { fl.rotation.z = stroke * reach; fl.rotation.y = -0.35 + stroke * 0.25; }
        if (fr !== undefined) { fr.rotation.z = -stroke * reach; fr.rotation.y = 0.35 - stroke * 0.25; }
        if (bl !== undefined) bl.rotation.z = -stroke * reach * 0.5;
        if (br !== undefined) br.rotation.z = stroke * reach * 0.5;
      }
      // A driftling carries its own soft light, and bobs where it hangs.
      const lit = brightnessAt(view.position.x, view.position.y + definition.height * 0.5, view.position.z);
      const brightness = view.kind === "driftling" ? Math.max(lit, 0.85) : view.kind === "squall" ? Math.max(lit, 0.6) : lit;
      if (view.kind === "driftling" && view.deadTicks === 0) model.root.position.y += Math.sin(timeSeconds * 1.7 + view.id * 1.3) * 0.08;
      this.tint(model, brightness, view.hurtTicks > 0, view.sunstruck, flash, view.deadTicks);
    }
    for (const [id, model] of [...this.models]) {
      if (seen.has(id)) continue;
      this.drop(model);
      this.models.delete(id);
    }
  }

  setPlayerModel(view: PlayerModelView | null): void {
    if (this.disposed) return;
    if (view === null) {
      if (this.playerModel !== null) this.playerModel.root.visible = false;
      return;
    }
    if (this.playerModel === null) this.playerModel = this.build("wayfarer");
    const model = this.playerModel;
    model.root.visible = true;
    model.root.position.set(view.position.x, view.position.y, view.position.z);
    const seated = view.seatYaw !== null;
    model.root.rotation.set(0, view.seatYaw ?? view.yaw, 0);
    if (seated) model.root.position.y -= 0.08;
    this.animateLimbs(model, seated ? 0 : view.walkPhase, 1);
    // Seated: legs out along the deck, hands forward on the oars.
    const astride = seated && view.astride === true;
    for (const role of ["legL", "legR"]) { const leg = model.parts.get(role); if (leg === undefined) continue; if (seated) leg.rotation.x = astride ? 0.3 : 1.45; leg.rotation.z = astride ? (role === "legL" ? 0.5 : -0.5) : 0; }
    for (const role of ["armL", "armR"]) { const arm = model.parts.get(role); if (arm !== undefined && seated) arm.rotation.x = astride ? -0.55 : -0.7; }
    // Worn pieces show over the tunic: only the plates of the material in each slot.
    ARMOR_PIECES.forEach((roles, slot) => { for (const material of ARMOR_MATERIALS) for (const role of roles) { const plate = model.parts.get(`${role}:${material}`); if (plate !== undefined) plate.visible = view.armor[slot] === material; } });
    const upper = model.parts.get("upper");
    const head = model.parts.get("head");
    if (upper !== undefined) {
      upper.rotation.x = view.sneaking ? 0.5 : 0;
      upper.position.y = view.sneaking ? 0.6 : 0.75;
    }
    if (head !== undefined) {
      // In a seat the body keeps the bow's heading and the head turns to look around.
      head.rotation.y = view.seatYaw === null ? 0 : clamp(Math.atan2(Math.sin(view.yaw - view.seatYaw), Math.cos(view.yaw - view.seatYaw)), -1.3, 1.3);
      head.rotation.x = clamp(view.pitch, -1.4, 1.4) - (view.sneaking ? 0.5 : 0);
    }
    const armR = model.parts.get("armR");
    if (armR !== undefined && view.swing > 0) armR.rotation.x = -Math.sin(view.swing * Math.PI) * 1.4 - 0.2;
    this.tint(model, 1, view.hurtTicks > 0, false, false, 0);
  }

  inspect(): MobRendererInspection {
    const kinds: Record<string, number> = {};
    for (const model of this.models.values()) kinds[model.kind] = (kinds[model.kind] ?? 0) + 1;
    if (this.playerModel !== null && this.playerModel.root.visible) kinds["wayfarer"] = 1;
    return Object.freeze({ models: this.models.size + (this.playerModel !== null && this.playerModel.root.visible ? 1 : 0), kinds: Object.freeze(kinds) });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const model of this.models.values()) this.drop(model);
    this.models.clear();
    if (this.playerModel !== null) { this.drop(this.playerModel); this.playerModel = null; }
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
    this.baseMaterial.dispose();
  }
}

export function createMobRenderer(scene: THREE.Scene, atlas: THREE.Texture, tileUv: TileUv): MobRenderer {
  return new Renderer(scene, atlas, tileUv);
}

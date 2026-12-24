/// <reference lib="dom" />
import * as THREE from "three";
import { createParticleEmitter, type ParticleEmitter } from "@three-game-kit/client/particles";
import { createSkeins, type Skeins } from "./skeins.js";
import { createHummers, type Hummers, type SkepHome } from "./hummers.js";
import { createMoths, type Lamp, type Moths } from "./moths.js";
import { createFlits, type Bloom, type Flits } from "./flits.js";
import { HANGING_PAINTS, HANGING_SIZE } from "../shared/hangings.js";
import type { RenderingFeatureAdapter } from "@three-game-kit/client/rendering";
import { SKEP, SKEP_FULL, AIR, GRASS, SNOW_LAYER, TILE, blockById, blockByKey, type BlockDefinition } from "../shared/blocks.js";
import { armorOf, itemByKey } from "../shared/items.js";
import { BIOME, CHUNK, HEIGHT, chunkKey } from "../shared/terrain.js";
import type { CraftlandsEvent, CraftlandsSnapshot } from "../shared/state.js";
import { TUNING } from "../shared/state.js";
import type { Vec3, World } from "../shared/world.js";
import { ATLAS_HEIGHT, ATLAS_WIDTH, TILES_PER_ROW, TILE_SIZE, paintAtlas, tileUv } from "./atlas.js";
import { meshChunk, type ChunkGeometry, type ChunkMeshes, hasModel, meshBlockModel } from "./mesher.js";
import { createMeshPool, type MeshPool } from "./mesh-pool.js";
import { FAR_TILE, createFarTerrain, type FarMark, type FarPalette, type FarStuff, type FarTerrain } from "./far-terrain.js";
import { STRUCTURE_CELL } from "../shared/structures.js";
import { TORCH_LEAN_HEAD, boundsOf, torchLean } from "../shared/shapes.js";
import { createMobRenderer, type MobRenderer } from "./mob-renderer.js";
import { CHUNK_FRAGMENT, CHUNK_VERTEX, CLOUD_FRAGMENT, CLOUD_VERTEX, FAR_FRAGMENT, FAR_VERTEX, HALO_FRAGMENT, HALO_VERTEX, MOTE_FRAGMENT, MOTE_VERTEX, PRECIPITATION_FRAGMENT, PRECIPITATION_VERTEX, PROP_FRAGMENT, PROP_VERTEX, SHADOW_FRAGMENT, SHADOW_VERTEX, SKY_FRAGMENT, SKY_VERTEX } from "./shaders.js";
import { MOB_TILE } from "../shared/mob-tiles.js";

export interface CraftlandsRendererInspection {
  readonly backend: "three-webgl";
  readonly disposed: boolean;
  readonly frames: number;
  readonly drawCalls: number;
  readonly sceneObjects: number;
  readonly meshes: number;
  readonly triangles: number;
  readonly textures: number;
  readonly estimatedTextureBytes: number;
  readonly shadowMapSize: number;
  /** Fraction of the rain / snow pool in the air, and how far the sky has greyed over. */
  readonly precipitation: number;
  readonly overcast: number;
  /** How bright the last bolt still leaves the sky, 0 to 1, and whether the bolt itself is still drawn. */
  readonly flash: number;
  readonly bolt: boolean;
  readonly shadows: boolean;
  readonly chunks: number;
  readonly chunkRebuilds: number;
  readonly dirtyChunks: number;
  /** Whether streaming chunks are meshed off the main thread, and how many have been so far. */
  readonly meshWorkers: boolean;
  /** Whether the air has lights adrift in it: the Gloam's motes, or fireflies over the Reedmire by night (and how thick they are). */
  /** 0 to 1: how strongly a rainbow stands in the sky opposite the sun. */
  readonly rainbow: number;
  /** Whether the view sways with the wayfarer's step, and where the camera stands. */
  readonly viewBob: boolean;
  readonly cameraY: number;
  readonly motes: boolean;
  /** How strongly the aurora stands in the sky, 0 to 1. */
  readonly aurora: number;
  /** The long view: whether it is being drawn, how many far tiles stand, how many are still to build, and their triangles. */
  readonly longView: boolean;
  readonly farTiles: number;
  readonly farPending: number;
  readonly farTriangles: number;
  /** Landmarks (watchtowers, hamlets, shrines, huts) standing in the long view. */
  readonly farMarks: number;
  /** Cells of the long view drawn from the skylines changed chunks left behind, and how many of those show something built. */
  readonly farRemembered: number;
  readonly farBuilds: number;
  /** Lights left burning under the open sky that the long view shows as points of light. */
  readonly farBeacons: number;
  /** Every far light that glows by night: beacons, hamlet and camp fires, headframe lanterns, lodestars. */
  readonly farGlows: number;
  /** How strongly passing clouds shade the land, 0 (off, or no clouds overhead) to 1. */
  readonly cloudShadow: number;
  /** Cookfires near enough that their smoke is drawn. */
  readonly smoking: number;
  /** Glowing sparks let go since the renderer was made (skyflare trails and bursts). */
  readonly sparks: number;
  /** Painted hangings whose pictures are being drawn. */
  readonly hangings: number;
  /** Lampmoths: torches and lanterns in the drawn set, the moths round them, and how plainly they show (0 by day, in rain, in the Gloam). */
  readonly moths: Readonly<{ readonly lamps: number; readonly count: number; readonly strength: number }>;
  /** Flits: open flowers in the drawn set, the flits over them, and how plainly they show (1 on a fair day; 0 by night, in rain, in the Gloam). */
  readonly flits: Readonly<{ readonly flowers: number; readonly count: number; readonly strength: number }>;
  /** The hummers about the skeps near the eye: skeps in the drawn set, hummers round them, how plainly they show (0 when indoors), and the nearest skep. */
  readonly hummers: Readonly<{ readonly skeps: number; readonly count: number; readonly strength: number; readonly nearest: Vec3 | null }>;
  /** Breaths the wayfarer has let go under water since the renderer was made (each a few bubbles, outside test mode). */
  readonly breaths: number;
  /** How strongly the last skyflare burst still lights the land, 1 as it opens to 0. */
  readonly burstGlow: number;
  /** The birds wheeling far overhead: skeins in the cells round the eye, birds in them, and how plainly they show (0 by night, in rain, in the Gloam). */
  readonly skeins: Readonly<{ readonly flocks: number; readonly birds: number; readonly strength: number }>;
  /** Block faces in the loaded chunks that look into water, and so are lit with caustics. */
  readonly wetFaces: number;
  /** Leaves that have let go of the crowns round the eye since the renderer was made. */
  readonly leavesShed: number;
  /** Where the haze closes, in blocks from the eye. */
  readonly fogFar: number;
  /** How thick the morning mist is drawn, 0 to 1. */
  readonly mist: number;
  /** How bright the light in the wayfarer's hand is, 0 (none) to 1 (as a lantern set down). */
  readonly carriedLight: number;
  /** How many small lights in the loaded chunks carry a glow. */
  readonly halos: number;
  readonly fireflies: number;
  readonly workerMeshes: number;
  readonly renderDistance: number;
  readonly particles: Readonly<{ readonly active: number; readonly emitted: number; readonly capacity: number }>;
  readonly mobModels: number;
  readonly itemEntities: number;
  readonly width: number;
  readonly height: number;
  readonly fov: number;
  readonly daylight: number;
  readonly hand: Readonly<{ readonly visible: boolean; readonly key: string }>;
  readonly stars: Readonly<{ readonly visible: boolean; readonly opacity: number }>;
  readonly thirdPerson: boolean;
}

export interface CraftlandsRenderer extends RenderingFeatureAdapter {
  readonly debris: ParticleEmitter;
  readonly flames: ParticleEmitter;
  readonly smoke: ParticleEmitter;
  readonly leafFall: ParticleEmitter;
  readonly sparks: ParticleEmitter;
  readonly bubbles: ParticleEmitter;
  readonly disposed: boolean;
  readonly screenshotReady: boolean;
  readonly atlasCanvas: HTMLCanvasElement;
  /** Draws the frame last presented, if it is still owed. Only a page under test owes one: see the end of `render`. */
  flush(): void;
  /** The view as a PNG, drawn afresh without the hand or the outline of the block looked at; null once disposed. */
  capture(): Promise<Blob | null>;
  attachWorld(world: World): void;
  setCamera(eye: Vec3, yaw: number, pitch: number): void;
  emitDebris(position: Vec3, color: number, count: number, seed: number): void;
  /** Sparks that glow: a burst thrown out all round (`reach` scales how far), or with `trail` a few that hang where they were left. */
  emitSparks(position: Vec3, color: number, count: number, seed: number, trail: boolean, reach?: number): void;
  prepare(snapshot: CraftlandsSnapshot, events: readonly CraftlandsEvent[]): void;
  resize(width?: number, height?: number): void;
  setRenderDistance(chunks: number): void;
  setBaseFov(degrees: number): void;
  setViewBob(on: boolean): void;
  /** The long view: far land and sea drawn beyond the loaded chunks, and the haze pushed back to show them. */
  setLongView(on: boolean): void;
  /** Whether the cloud sheet throws its shade on the land under it. */
  setCloudShadows(on: boolean): void;
  /** Squinting: the view narrows to a third while it is held, to look at something far off. */
  setZoom(on: boolean): void;
  setShadows(enabled: boolean): void;
  inspect(): CraftlandsRendererInspection;
}

const BASE_FOV = 70;
const CLOUD_HEIGHT = HEIGHT + 30;
const CLOUD_FADE = 720;
/** The sun's shadow map covers this many blocks either side of the eye. */
const SHADOW_RANGE = 56;
const SHADOW_SIZE = 2048;
/** Meshes on this layer cast shadows: terrain and creatures. */
export const SHADOW_LAYER = 1;

/** Sky and light palette keyed by time of day; every colour is interpolated on the CPU and fed to the shaders. */
/** The darkest the world is ever drawn, and where brightsight lifts that to. */
const DARK_FLOOR = new THREE.Color(0.03, 0.032, 0.045);
const SIGHT_FLOOR = new THREE.Color(0.5, 0.56, 0.6);
const MOTE_TINT = new THREE.Color(0.5, 1.0, 0.74);
const FIREFLY_TINT = new THREE.Color(2.6, 2.3, 0.6);
/** Where round the eye the ground is asked whether it is Reedmire. */
const FEN_SAMPLES: readonly (readonly [number, number])[] = [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]];
/** The least the sea bed can look to an eye that is under water by day: water scatters what light it has. */
const WATER_FLOOR = new THREE.Color(0.13, 0.25, 0.3);
const PALETTE = Object.freeze({
  zenithDay: new THREE.Color(0x3a8ad8), zenithDusk: new THREE.Color(0x4b4a9c), zenithNight: new THREE.Color(0x060a1a),
  horizonDay: new THREE.Color(0xc4e6f0), horizonDusk: new THREE.Color(0xffa565), horizonNight: new THREE.Color(0x131c38),
  ambientDay: new THREE.Color(0.5, 0.55, 0.7), ambientNight: new THREE.Color(0.17, 0.2, 0.32),
  sunHigh: new THREE.Color(0.66, 0.6, 0.46), sunLow: new THREE.Color(0.7, 0.42, 0.22), moon: new THREE.Color(0.12, 0.15, 0.25),
  glowDay: new THREE.Color(0.3, 0.28, 0.22), glowDusk: new THREE.Color(1.0, 0.46, 0.16), glowNight: new THREE.Color(0.06, 0.08, 0.14),
  cloudDay: new THREE.Color(0xffffff), cloudDusk: new THREE.Color(0xffc49a), cloudNight: new THREE.Color(0x2a3350),
  mistDay: new THREE.Color(0xdde4e2), mistNight: new THREE.Color(0x1b2230),
  stormDay: new THREE.Color(0xbfc7cf), stormNight: new THREE.Color(0x0c1017), stormCloudDay: new THREE.Color(0xb6bcc4), stormCloudShadeDay: new THREE.Color(0x959ca7), stormCloudNight: new THREE.Color(0x161b26),
  cloudShadeDay: new THREE.Color(0xb9c9e2), cloudShadeDusk: new THREE.Color(0x8a6a8e), cloudShadeNight: new THREE.Color(0x121a30),
  underwater: new THREE.Color(0x0e5a78), torch: new THREE.Color(1.08, 0.82, 0.52),
});

/** The Gloam's one hour: indigo overhead, sea-green mist at the horizon, and a cool moon for a lamp. */
const GLOAM = Object.freeze({
  zenith: new THREE.Color(0x1a1a4c), horizon: new THREE.Color(0x4d8794), glow: new THREE.Color(0.1, 0.24, 0.26),
  moon: new THREE.Color(0.26, 0.34, 0.46), ambient: new THREE.Color(0.36, 0.42, 0.56),
});
/** The Gloam once a daystar holds its morning: a low gold sun on a rose horizon, the stars not quite gone. */
const GLOAM_DAWN = Object.freeze({
  zenith: new THREE.Color(0.2, 0.36, 0.66), horizon: new THREE.Color(0.9, 0.74, 0.66), glow: new THREE.Color(0.98, 0.72, 0.42),
  sun: new THREE.Color(0.98, 0.78, 0.56), ambient: new THREE.Color(0.5, 0.5, 0.56),
});

/** The sky under a bolt, and how many straight pieces a bolt is made of (its trunk and one fork). */
const FLASH_SKY = new THREE.Color(0.86, 0.9, 1);
const BOLT_SEGMENTS = 20;

/** Where a full mist's haze begins and where it closes the view, in blocks. */
const MIST_NEAR = 2;
const MIST_FAR = 52;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Texels along the side of the cover map: one to a chunk, centred on the eye. */
const COVER_SIZE = 64;
/** How far the view narrows while squinting. */
export const ZOOM_FACTOR = 0.3;
/** How many far tiles are kept each way from the eye's own, and how far that lets the eye see. */
const FAR_RADIUS = 5;
const FAR_REACH = FAR_RADIUS * FAR_TILE;
/** The Gloam's long view reaches less far into its dusk. */
const GLOAM_FAR_REACH = 420;

/** A cookfire or working furnace as the smoke sees it: where the smoke leaves it, and whether the sky is open straight above. */
interface Fire { readonly x: number; readonly y: number; readonly z: number; readonly open: boolean }
/** How far off a cookfire's smoke is still drawn, and how often (in frames) each fire lets a puff go. */
/** How long the land under a skyflare's burst stays washed in its colour. */
const BURST_GLOW_SECONDS = 0.8;
const SMOKE_REACH = 56;
const SMOKE_EVERY = 0.16;
/** Leaves let go: how often the crowns round the eye are tried, how many columns a try looks down, and how far out. */
const SHED_EVERY = 0.3;
const SHED_TRIES = 3;
const SHED_REACH = 14;
/** How far off (in x or z) a skep's hummers are still drawn. */
const HUMMER_REACH = 40;
const FLIT_REACH = 30;
const MOST_BLOOMS = 64;
const DANDELION = blockByKey("dandelion")!.id;
const POPPY = blockByKey("poppy")!.id;
/** How often a wayfarer under water lets a breath go (seconds), and how fast a bubble rises once it is up to speed (blocks a second). */
const BREATH_EVERY = 1.6;
const BUBBLE_RISE = 1.2;
/** A bubble as the block art would draw it: a four-pixel ring with a glint in one corner. */
function ringTexture(): THREE.DataTexture {
  const rows = [".oo.", "O..o", "o..o", ".oo."];
  const data = new Uint8Array(4 * 4 * 4);
  rows.forEach((row, y) => [...row].forEach((cell, x) => data.set([255, 255, 255, cell === "O" ? 255 : cell === "o" ? 190 : 0], (y * 4 + x) * 4)));
  const texture = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
/** One opaque pixel, so a particle is drawn as a plain square the size of a block-art texel or two. */
function speckTexture(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
/** A puff of smoke as the block art would draw it: a blunt-cornered square of pixels, thicker at the heart. */
const PUFF = ["..oooo..", ".oooooo.", "oooOOooo", "ooOOOOoo", "ooOOOOoo", "oooOOooo", ".oooooo.", "..oooo.."];
function puffTexture(): THREE.DataTexture {
  const data = new Uint8Array(8 * 8 * 4);
  PUFF.forEach((row, y) => [...row].forEach((cell, x) => data.set([255, 255, 255, cell === "O" ? 255 : cell === "o" ? 170 : 0], (y * 8 + x) * 4)));
  const texture = new THREE.DataTexture(data, 8, 8, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
interface ChunkEntry { readonly cx: number; readonly cz: number; readonly opaque: THREE.Mesh; readonly cutout: THREE.Mesh; readonly water: THREE.Mesh; readonly torches: readonly Vec3[]; readonly fires: readonly Fire[]; readonly skeps: readonly SkepHome[]; readonly lamps: readonly Lamp[]; readonly blooms: readonly Bloom[]; readonly wet: number; readonly halos: THREE.Mesh | null; readonly haloCount: number; }

/** A small light's glow: how high in its cell it sits, how wide the glow reaches (blocks), its colour, how strong, and how much it wavers. */
interface HaloSpec { readonly lift: number; readonly reach: number; readonly tint: readonly [number, number, number]; readonly power: number; readonly flicker: number; }
const HALO_SPECS: Readonly<Record<string, HaloSpec>> = {
  torch: { lift: 0.72, reach: 1.7, tint: [1.0, 0.6, 0.24], power: 0.75, flicker: 0.1 },
  taper: { lift: 0.6, reach: 1.2, tint: [1.0, 0.7, 0.34], power: 0.6, flicker: 0.12 },
  lantern: { lift: 0.3, reach: 1.9, tint: [1.0, 0.68, 0.3], power: 0.8, flicker: 0.03 },
  glowjar: { lift: 0.3, reach: 1.6, tint: [0.86, 0.95, 0.36], power: 0.65, flicker: 0.05 },
  cookfire: { lift: 0.35, reach: 2.1, tint: [1.0, 0.48, 0.18], power: 0.8, flicker: 0.14 },
  glowlamp_lit: { lift: 0.5, reach: 2.6, tint: [1.0, 0.78, 0.46], power: 0.7, flicker: 0 },
  glowstone: { lift: 0.5, reach: 2.6, tint: [1.0, 0.8, 0.44], power: 0.7, flicker: 0 },
  daystar_lit: { lift: 0.5, reach: 3.2, tint: [1.0, 0.94, 0.7], power: 0.8, flicker: 0.02 },
  embercap: { lift: 0.3, reach: 1.0, tint: [1.0, 0.4, 0.14], power: 0.5, flicker: 0.04 },
  starbloom: { lift: 0.4, reach: 1.2, tint: [0.56, 0.8, 1.0], power: 0.5, flicker: 0.04 },
};
/** The light an item gives while it is only carried: a block that shines keeps most of its light in the hand. */
function carriedLight(key: string): number {
  if (key === "lava_bucket") return 0.6;
  if (key === "driftwing") return 0.45;
  const light = blockByKey(key)?.light ?? 0;
  return light >= 7 ? (light - 1) / 15 : 0;
}

const HALO_NEIGHBOURS: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const HALO_BY_ID: (HaloSpec | undefined)[] = [];
for (const [key, spec] of Object.entries(HALO_SPECS)) { const definition = blockByKey(key); if (definition !== undefined) HALO_BY_ID[definition.id] = spec; }
interface ItemEntry { readonly group: THREE.Group; readonly material: THREE.ShaderMaterial; readonly geometry: THREE.BufferGeometry; key: string; }

class Renderer implements CraftlandsRenderer {
  readonly debris: ParticleEmitter;
  readonly flames: ParticleEmitter;
  readonly smoke: ParticleEmitter;
  readonly leafFall: ParticleEmitter;
  readonly sparks: ParticleEmitter;
  readonly bubbles: ParticleEmitter;
  readonly atlasCanvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.05, 900);
  private readonly atlas: THREE.CanvasTexture;
  private readonly opaqueMaterial: THREE.ShaderMaterial;
  private readonly cutoutMaterial: THREE.ShaderMaterial;
  private readonly waterMaterial: THREE.ShaderMaterial;
  private readonly skyUniforms: { zenithColor: { value: THREE.Color }; horizonColor: { value: THREE.Color }; sunDir: { value: THREE.Vector3 }; glowColor: { value: THREE.Color }; fogTint: { value: THREE.Color }; fogTintMix: { value: number } };
  private readonly lightUniforms: { ambientColor: { value: THREE.Color }; sunColor: { value: THREE.Color }; torchColor: { value: THREE.Color }; lightFloor: { value: THREE.Color }; fogNear: { value: number }; fogFar: { value: number }; fogDarken: { value: number }; time: { value: number }; carried: { value: THREE.Vector4 }; cloudShadow: { value: THREE.Vector3 }; burst: { value: THREE.Vector4 }; burstColor: { value: THREE.Color } };
  private readonly skyDome: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  /** Worker pool for streaming chunks (absent in test mode, where meshing stays inline and deterministic). */
  private pool: MeshPool | null = null;
  private readonly meshing = new Set<string>();
  private readonly meshVersion = new Map<string, number>();
  private workerMeshes = 0;
  private readonly clouds: THREE.Mesh;
  private readonly precipitation: THREE.Mesh;
  /** The last bolt of lightning: a jagged ribbon from the cloud to what it struck, drawn for a fifth of a second. */
  private readonly bolt: THREE.Mesh;
  private boltUntil = -1;
  private wetSight = 0;
  private fireflies = 0;
  private wetAirAt = -1;
  private viewBob = true;
  private rainbow = 0;
  private boltLive = false;
  private flash = 0;
  /** Slow lights adrift in the Gloam's air. */
  private readonly motes: THREE.Points;
  private readonly moteMaterial: THREE.ShaderMaterial;
  private readonly haloMaterial: THREE.ShaderMaterial;
  private readonly farGlowMaterial: THREE.ShaderMaterial;
  private carriedLight = 0;
  private cloudShadows = false;
  private skeins: Skeins | null = null;
  private hummers: Hummers | null = null;
  private hummersDirty = true;
  private moths: Moths | null = null;
  private flits: Flits | null = null;
  private hummersAt = { x: Number.NaN, z: Number.NaN };
  private nearestSkep: Vec3 | null = null;
  private smoking = 0;
  private guard = 0;
  private readonly guardPose = new THREE.Vector3(0.16, -0.5, -0.95);
  private sparksEmitted = 0;
  private burstFresh = false;
  private burstAt = -1;
  private burstGlow = 0;
  private smokeAt = 0;
  private readonly puff = puffTexture();
  private readonly speck = speckTexture();
  private readonly ring = ringTexture();
  private breathAt = 0;
  private breaths = 0;
  private shedAt = 0;
  private shedSeed = 1;
  private shed = 0;
  private readonly leafColours: (number | null | undefined)[] = [];
  private dayLight = 1;
  private readonly farMaterial: THREE.ShaderMaterial;
  private far: FarTerrain | null = null;
  /** What each block looks like from afar, as the long view asks. */
  private readonly farStuff: (FarStuff | undefined)[] = [];
  /** Far tiles waiting to be drawn again once the skylines owed to them have been taken. */
  private readonly farStale = new Set<string>();
  private farStaleFrames = 0;
  private longView = false;
  private zoom = false;
  private longViewLive = false;
  private readonly coverData = new Uint8Array(COVER_SIZE * COVER_SIZE);
  private readonly coverTexture: THREE.DataTexture;
  private coverDirty = true;
  private coverOriginX = Number.NaN;
  private coverOriginZ = Number.NaN;
  private readonly precipitationMaterial: THREE.ShaderMaterial;
  private readonly heightMap: THREE.DataTexture;
  private heightMapKey = "";
  private heightMapAge = 0;
  private overcast = 0;
  private readonly storm = new THREE.Color();
  private readonly pale = new THREE.Color();
  /** How thick the morning mist is drawn, eased toward what the game reports so that walking out of the mire does not snap it off. */
  private mist = 0;
  private readonly cloudMaterial: THREE.ShaderMaterial;
  private readonly sunPosition = new THREE.Vector3(0, 1, 0);
  private readonly highlight: THREE.LineSegments;
  private readonly crack: THREE.Mesh;
  private readonly crackMaterial: THREE.MeshBasicMaterial;
  private readonly crackGeometry: THREE.BoxGeometry;
  private readonly handScene = new THREE.Scene();
  private readonly handCamera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.05, 10);
  private readonly handBlock: THREE.Mesh;
  private readonly handBlockGeometry: THREE.BoxGeometry;
  private handModel: THREE.BufferGeometry | null = null;
  private readonly shadowTarget: THREE.WebGLRenderTarget;
  private readonly shadowCamera: THREE.OrthographicCamera;
  private readonly shadowMaterial: THREE.ShaderMaterial;
  private readonly shadowUniforms: { shadowMap: { value: THREE.DepthTexture }; shadowMatrix: { value: THREE.Matrix4 }; shadowStrength: { value: number }; shadowTexel: { value: number } };
  private shadowsEnabled = true;
  private shadowFade = 0;
  private readonly handItem: THREE.Mesh;
  private readonly handItemGeometry: THREE.PlaneGeometry;
  private atlasPixels: Uint8ClampedArray | null = null;
  private readonly handArm: THREE.Mesh;
  private readonly handMaterial: THREE.ShaderMaterial;
  private readonly handItemMaterial: THREE.ShaderMaterial;
  private readonly handArmMaterial: THREE.MeshBasicMaterial;
  private readonly mobs: MobRenderer;
  private readonly items = new Map<number, ItemEntry>();
  private readonly quills = new Map<number, THREE.Mesh>();
  private readonly skiffs = new Map<number, { group: THREE.Group; material: THREE.ShaderMaterial; oars: THREE.Group[]; x: number; z: number; stroke: number }>();
  private oarPart: THREE.BoxGeometry[] | null = null;
  private skiffParts: THREE.BoxGeometry[] | null = null;
  private readonly shelves = new Map<string, { group: THREE.Group; geometries: THREE.BufferGeometry[]; material: THREE.ShaderMaterial; items: string }>();
  private readonly trundles = new Map<number, { group: THREE.Group; material: THREE.ShaderMaterial }>();
  private trundleParts: THREE.BoxGeometry[] | null = null;
  private readonly kegs = new Map<number, { mesh: THREE.Mesh; material: THREE.ShaderMaterial }>();
  private kegGeometry: THREE.BoxGeometry | null = null;
  /** 0 to 1: how far brightsight has lifted the dark. */
  private sight = 0;
  private readonly boulders = new Map<number, { mesh: THREE.Mesh; material: THREE.ShaderMaterial }>();
  private boulderGeometry: THREE.BoxGeometry | null = null;
  /** Writing drawn on both faces of each signpost near the wayfarer. */
  private readonly cookfires = new Map<string, { group: THREE.Group; geometries: THREE.BufferGeometry[]; items: string }>();
  private cookfireMaterial: THREE.ShaderMaterial | null = null;
  private readonly signs = new Map<string, { group: THREE.Group; material: THREE.MeshBasicMaterial; texture: THREE.CanvasTexture; text: string }>();
  private signGeometry: THREE.PlaneGeometry | null = null;
  /** The picture on each painted hanging near the wayfarer: a square of sixteen pixels laid over its cloth. */
  private readonly hangings = new Map<string, { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; texture: THREE.DataTexture; cells: string; side: number }>();
  private hangingGeometry: THREE.PlaneGeometry | null = null;
  /** The angling float (a red cap over a pale keel) and the line that runs to it from the rod. */
  private float: { group: THREE.Group; cap: THREE.MeshBasicMaterial; keel: THREE.MeshBasicMaterial; line: THREE.Line; points: THREE.BufferAttribute; thread: THREE.LineBasicMaterial } | null = null;
  private readonly orbs = new Map<number, THREE.Mesh>();
  private readonly orbGeometry: THREE.PlaneGeometry;
  private readonly orbMaterial: THREE.MeshBasicMaterial;
  private readonly quillGeometry: THREE.BoxGeometry;
  private readonly quillMaterial: THREE.MeshBasicMaterial;
  private readonly chunks = new Map<string, ChunkEntry>();
  private readonly dirty = new Set<string>();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private world: World | null = null;
  private unsubscribe: (() => void) | null = null;
  private snapshot: CraftlandsSnapshot | null = null;
  private handKey = "\u0000";
  private handVisible = false;
  private glide = 0;
  private readonly glidePose = new THREE.Vector3(0, 0.68, -1.3);
  private swing = 0;
  private bob = 0;
  private fov = BASE_FOV;
  private baseFov = BASE_FOV;
  private daylight = 1;
  private starOpacity = 0;
  private aurora = 0;
  private frameCount = 0;
  private drawCalls = 0;
  private chunkRebuilds = 0;
  private renderDistance = 6;
  private width = 1;
  private height = 1;
  private ready = false;
  private drawOwed = false;
  private isDisposed = false;
  private eye: Vec3 = { x: 0, y: 70, z: 0 };
  private yaw = 0;
  private pitch = 0;

  constructor(canvas: HTMLCanvasElement, private readonly testMode: boolean) {
    // Shading stays in gamma space: raw texel × light with no linear conversion anywhere.
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    // Phones ship 3× screens; rendering at more than 1.5× costs far more than the pixel art gains.
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    this.renderer.setPixelRatio(testMode ? 1 : Math.min(devicePixelRatio, coarse ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.scene.background = PALETTE.horizonDay.clone();
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);

    this.atlasCanvas = paintAtlas(document.createElement("canvas"));
    this.atlas = new THREE.CanvasTexture(this.atlasCanvas);
    this.atlas.magFilter = THREE.NearestFilter;
    this.atlas.minFilter = THREE.NearestFilter;
    this.atlas.generateMipmaps = false;
    this.atlas.colorSpace = THREE.NoColorSpace;
    this.skyUniforms = { zenithColor: { value: PALETTE.zenithDay.clone() }, horizonColor: { value: PALETTE.horizonDay.clone() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, glowColor: { value: PALETTE.glowDay.clone() }, fogTint: { value: PALETTE.underwater.clone() }, fogTintMix: { value: 0 } };
    this.shadowTarget = new THREE.WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.shadowTarget.depthTexture = new THREE.DepthTexture(SHADOW_SIZE, SHADOW_SIZE, THREE.UnsignedIntType);
    this.shadowTarget.depthTexture.minFilter = THREE.NearestFilter;
    this.shadowTarget.depthTexture.magFilter = THREE.NearestFilter;
    this.shadowCamera = new THREE.OrthographicCamera(-SHADOW_RANGE, SHADOW_RANGE, SHADOW_RANGE, -SHADOW_RANGE, 1, 520);
    this.shadowCamera.layers.set(SHADOW_LAYER);
    this.shadowMaterial = this.mat(new THREE.ShaderMaterial({ vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, uniforms: { atlas: { value: this.atlas } }, side: THREE.DoubleSide, colorWrite: false }));
    this.shadowUniforms = { shadowMap: { value: this.shadowTarget.depthTexture }, shadowMatrix: { value: new THREE.Matrix4() }, shadowStrength: { value: 0 }, shadowTexel: { value: 1 / SHADOW_SIZE } };
    this.lightUniforms = { ambientColor: { value: PALETTE.ambientDay.clone() }, sunColor: { value: PALETTE.sunHigh.clone() }, torchColor: { value: PALETTE.torch.clone() }, lightFloor: { value: DARK_FLOOR.clone() }, fogNear: { value: 60 }, fogFar: { value: 120 }, fogDarken: { value: 1 }, time: { value: 0 }, carried: { value: new THREE.Vector4(0, 0, 0, 0) }, cloudShadow: { value: new THREE.Vector3(0, 0.5, CLOUD_HEIGHT) }, burst: { value: new THREE.Vector4(0, 0, 0, 0) }, burstColor: { value: new THREE.Color(1, 1, 1) } };
    // The uniform objects are shared by reference, so one update per frame reaches every material.
    const chunkMaterial = (alphaTest: number, transparent: boolean, doubleSide: boolean): THREE.ShaderMaterial => this.mat(new THREE.ShaderMaterial({
      vertexShader: CHUNK_VERTEX,
      fragmentShader: CHUNK_FRAGMENT,
      uniforms: { atlas: { value: this.atlas }, alphaTest: { value: alphaTest }, liquid: { value: transparent ? 1 : 0 }, ...this.skyUniforms, ...this.lightUniforms, ...this.shadowUniforms },
      transparent,
      depthWrite: !transparent,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    }));
    this.opaqueMaterial = chunkMaterial(0, false, false);
    this.cutoutMaterial = chunkMaterial(0.5, false, true);
    this.waterMaterial = chunkMaterial(0, true, true);

    // Sky dome: drawn at the far plane around the camera; sun, moon and stars live in its shader.
    this.skyMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: { moonDir: { value: new THREE.Vector3(0, -1, 0) }, sunPos: { value: this.sunPosition }, sunDisc: { value: new THREE.Color(1, 0.97, 0.85) }, starOpacity: { value: 0 }, skyDarken: { value: 1 }, rainbow: { value: 0 }, aurora: { value: 0 }, time: this.lightUniforms.time, ...this.skyUniforms },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    }));
    this.skyDome = new THREE.Mesh(this.geo(new THREE.BoxGeometry(2, 2, 2)), this.skyMaterial);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -100;
    this.scene.add(this.skyDome);

    // Clouds: one large sheet that follows the camera; the pattern is anchored to world space so it drifts, not slides.
    this.cloudMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX,
      fragmentShader: CLOUD_FRAGMENT,
      uniforms: { time: this.lightUniforms.time, coverage: { value: 0.5 }, opacity: { value: 0.92 }, cloudLight: { value: PALETTE.cloudDay.clone() }, cloudShade: { value: PALETTE.cloudShadeDay.clone() }, fade: { value: CLOUD_FADE }, rainbow: { value: 0 }, sunPos: { value: this.sunPosition }, ...this.skyUniforms },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const cloudGeometry = this.geo(new THREE.PlaneGeometry(CLOUD_FADE * 2.2, CLOUD_FADE * 2.2));
    cloudGeometry.rotateX(-Math.PI / 2);
    this.clouds = new THREE.Mesh(cloudGeometry, this.cloudMaterial);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 5;
    this.scene.add(this.clouds);

    // Rain and snow: a pool of streaks plus a 64 × 64 height map around the eye that stops them at roofs.
    const DROPS = 3600;
    const seeds = new Float32Array(DROPS * 4 * 3);
    const corners = new Float32Array(DROPS * 4 * 2);
    const dropIndex = new Uint16Array(DROPS * 6);
    let dropState = 0x9e3779b9;
    const dropRandom = (): number => { dropState = (Math.imul(dropState ^ (dropState >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0; return dropState / 4294967296; };
    for (let drop = 0; drop < DROPS; drop += 1) {
      const sx = dropRandom(); const sy = dropRandom(); const sz = dropRandom();
      for (let corner = 0; corner < 4; corner += 1) {
        seeds.set([sx, sy, sz], (drop * 4 + corner) * 3);
        corners.set([corner === 0 || corner === 3 ? -0.5 : 0.5, corner < 2 ? 0 : 1], (drop * 4 + corner) * 2);
      }
      dropIndex.set([drop * 4, drop * 4 + 1, drop * 4 + 2, drop * 4, drop * 4 + 2, drop * 4 + 3], drop * 6);
    }
    const dropGeometry = this.geo(new THREE.BufferGeometry());
    dropGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DROPS * 4 * 3), 3));
    dropGeometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 3));
    dropGeometry.setAttribute("corner", new THREE.BufferAttribute(corners, 2));
    dropGeometry.setIndex(new THREE.BufferAttribute(dropIndex, 1));
    this.heightMap = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.heightMap.magFilter = THREE.NearestFilter;
    this.heightMap.minFilter = THREE.NearestFilter;
    this.precipitationMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: PRECIPITATION_VERTEX,
      fragmentShader: PRECIPITATION_FRAGMENT,
      uniforms: { time: this.lightUniforms.time, eye: { value: new THREE.Vector3() }, amount: { value: 0 }, brightness: { value: 1 }, heights: { value: this.heightMap }, heightOrigin: { value: new THREE.Vector2() } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    this.precipitation = new THREE.Mesh(dropGeometry, this.precipitationMaterial);
    this.precipitation.frustumCulled = false;
    this.precipitation.renderOrder = 8;
    this.precipitation.visible = false;
    this.scene.add(this.precipitation);

    const boltGeometry = this.geo(new THREE.BufferGeometry());
    boltGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BOLT_SEGMENTS * 8 * 3), 3));
    const boltIndex = new Uint16Array(BOLT_SEGMENTS * 12);
    for (let quad = 0; quad < BOLT_SEGMENTS * 2; quad += 1) boltIndex.set([quad * 4, quad * 4 + 1, quad * 4 + 2, quad * 4, quad * 4 + 2, quad * 4 + 3], quad * 6);
    boltGeometry.setIndex(new THREE.BufferAttribute(boltIndex, 1));
    this.bolt = new THREE.Mesh(boltGeometry, this.mat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.94, 1), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })));
    this.bolt.frustumCulled = false;
    this.bolt.renderOrder = 9;
    this.bolt.visible = false;
    this.scene.add(this.bolt);

    const MOTES = 320;
    const moteSeeds = new Float32Array(MOTES * 3);
    for (let index = 0; index < moteSeeds.length; index += 1) moteSeeds[index] = dropRandom();
    const moteGeometry = this.geo(new THREE.BufferGeometry());
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    moteGeometry.setAttribute("seed", new THREE.BufferAttribute(moteSeeds, 3));
    this.moteMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      uniforms: { time: this.lightUniforms.time, eyeWrapped: { value: new THREE.Vector3() }, scale: { value: 600 }, rise: { value: 1 }, blink: { value: 0 }, strength: { value: 1 }, tint: { value: MOTE_TINT.clone() } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.coverTexture = new THREE.DataTexture(this.coverData, COVER_SIZE, COVER_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this.coverTexture.magFilter = THREE.NearestFilter;
    this.coverTexture.minFilter = THREE.NearestFilter;
    this.coverTexture.colorSpace = THREE.NoColorSpace;
    this.coverTexture.needsUpdate = true;
    this.farMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: FAR_VERTEX,
      fragmentShader: FAR_FRAGMENT,
      uniforms: { cover: { value: this.coverTexture }, coverOrigin: { value: new THREE.Vector2() }, ...this.skyUniforms, ...this.lightUniforms },
    }));
    this.haloMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: HALO_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      uniforms: { time: this.lightUniforms.time, day: { value: 1 }, fogNear: this.lightUniforms.fogNear, fogFar: this.lightUniforms.fogFar, strength: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    // Far lights glow through the same shader, and give way where the cover map says a real chunk is drawn.
    this.farGlowMaterial = this.mat(new THREE.ShaderMaterial({
      vertexShader: HALO_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      defines: { FAR_GLOW: "" },
      uniforms: { time: this.lightUniforms.time, day: this.haloMaterial.uniforms["day"]!, fogNear: this.lightUniforms.fogNear, fogFar: this.lightUniforms.fogFar, strength: { value: 1 }, cover: { value: this.coverTexture }, coverOrigin: this.farMaterial.uniforms["coverOrigin"]! },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.motes = new THREE.Points(moteGeometry, this.moteMaterial);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 7;
    this.motes.visible = false;
    this.scene.add(this.motes);

    this.highlight = new THREE.LineSegments(this.geo(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004))), this.mat(new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 })));
    this.highlight.visible = false;
    this.crackGeometry = this.geo(new THREE.BoxGeometry(1.01, 1.01, 1.01));
    this.crackMaterial = this.mat(new THREE.MeshBasicMaterial({ map: this.atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    this.crack = new THREE.Mesh(this.crackGeometry, this.crackMaterial);
    this.crack.visible = false;
    this.scene.add(this.highlight, this.crack);

    // First-person hand: block cube, flat item sprite, or the bare arm; drawn in a depth-cleared pass.
    this.handMaterial = this.propMaterial(false);
    this.handBlockGeometry = this.geo(new THREE.BoxGeometry(0.4, 0.4, 0.4));
    this.handBlock = new THREE.Mesh(this.handBlockGeometry, this.handMaterial);
    this.handBlock.frustumCulled = false;
    this.handItemMaterial = this.propMaterial(true);
    this.handItemGeometry = this.geo(new THREE.PlaneGeometry(0.55, 0.55));
    this.paintGeometry(this.handItemGeometry, 1, 1, 1);
    this.handItem = new THREE.Mesh(this.handItemGeometry, this.handItemMaterial);
    this.handItem.frustumCulled = false;
    this.handArmMaterial = this.mat(new THREE.MeshBasicMaterial({ map: this.atlas }));
    const armGeometry = this.geo(new THREE.BoxGeometry(0.2, 0.2, 0.75));
    this.setBoxTiles(armGeometry, [MOB_TILE.wayfarerSkin, MOB_TILE.wayfarerSkin, MOB_TILE.wayfarerSkin, MOB_TILE.wayfarerSkin, MOB_TILE.wayfarerSkin, MOB_TILE.wayfarerTunic]);
    this.handArm = new THREE.Mesh(armGeometry, this.handArmMaterial);
    this.handArm.frustumCulled = false;
    this.handScene.add(this.handBlock, this.handItem, this.handArm);
    this.handBlock.visible = false;
    this.handItem.visible = false;
    this.handArm.visible = false;

    this.orbGeometry = this.geo(new THREE.PlaneGeometry(0.28, 0.28));
    this.setPlaneTile(this.orbGeometry, MOB_TILE.mote);
    this.orbMaterial = this.mat(new THREE.MeshBasicMaterial({ map: this.atlas, transparent: true, alphaTest: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.quillGeometry = this.geo(new THREE.BoxGeometry(0.05, 0.05, 0.6));
    this.quillMaterial = this.mat(new THREE.MeshBasicMaterial({ color: 0xc23a7a }));
    this.mobs = createMobRenderer(this.scene, this.atlas, tileUv);

    const cube = [-0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5];
    const cubeIndices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
    this.debris = createParticleEmitter(this.scene, {
      capacity: 800,
      seed: 7,
      shape: { kind: "box", halfExtents: { x: 0.3, y: 0.3, z: 0.3 } },
      speed: [1.2, 4],
      lifetimeMs: [400, 900],
      size: [0.05, 0.1],
      acceleration: { x: 0, y: -18, z: 0 },
      drag: 0.7,
      rotation3D: { x: [0, 6.28], y: [0, 6.28], z: [0, 6.28] },
      angularVelocity3D: { x: [-7, 7], y: [-7, 7], z: [-7, 7] },
      renderer: { kind: "mesh", positions: cube, indices: cubeIndices },
      lighting: { ambient: 0.6, intensity: 0.7, direction: { x: 0.4, y: 1, z: 0.35 } },
      blending: "normal",
    });
    // Torch flames and smoke: tiny rising billboards, emitted each frame above nearby torches.
    this.flames = createParticleEmitter(this.scene, {
      capacity: 256,
      seed: 11,
      shape: { kind: "box", halfExtents: { x: 0.04, y: 0.02, z: 0.04 } },
      speed: [0.05, 0.25],
      lifetimeMs: [350, 700],
      size: [0.05, 0.09],
      acceleration: { x: 0, y: 0.6, z: 0 },
      drag: 0.4,
      blending: "additive",
    });
    // Cookfire smoke: grey puffs that swell and thin as they climb, leaning the way the clouds drift.
    this.smoke = createParticleEmitter(this.scene, {
      capacity: 512,
      seed: 23,
      shape: { kind: "box", halfExtents: { x: 0.14, y: 0.03, z: 0.14 } },
      speed: [0.04, 0.26],
      lifetimeMs: [5200, 7600],
      size: [0.26, 0.4],
      sizeOverLife: [{ time: 0, value: 0.55 }, { time: 1, value: 2.8 }],
      opacityOverLife: [{ time: 0, value: 0 }, { time: 0.07, value: 0.5 }, { time: 0.6, value: 0.26 }, { time: 1, value: 0 }],
      acceleration: { x: -0.13, y: 0.36, z: -0.035 },
      drag: 0.26,
      blending: "normal",
      renderOrder: 12,
      texture: this.puff,
    });
    // Sparks: square points of light thrown out all round, that slow, sink a little and wink out. A skyflare's burst and its trail.
    this.sparks = createParticleEmitter(this.scene, {
      capacity: 1400,
      seed: 41,
      shape: { kind: "sphere", radius: 0.15 },
      speed: [6.5, 12],
      lifetimeMs: [1100, 2100],
      size: [0.13, 0.22],
      sizeOverLife: [{ time: 0, value: 1 }, { time: 0.7, value: 0.8 }, { time: 1, value: 0.2 }],
      opacityOverLife: [{ time: 0, value: 1 }, { time: 0.65, value: 0.9 }, { time: 1, value: 0 }],
      acceleration: { x: 0, y: -3.2, z: 0 },
      drag: 1.45,
      blending: "additive",
      renderOrder: 13,
      texture: this.speck,
    });
    // Breath under water: small rings that wobble up from the mouth and are gone at the surface.
    this.bubbles = createParticleEmitter(this.scene, {
      capacity: 96,
      seed: 53,
      shape: { kind: "box", halfExtents: { x: 0.16, y: 0.08, z: 0.16 } },
      speed: [0.05, 0.35],
      lifetimeMs: [900, 1500],
      size: [0.035, 0.07],
      opacityOverLife: [{ time: 0, value: 0 }, { time: 0.12, value: 0.8 }, { time: 0.85, value: 0.8 }, { time: 1, value: 0 }],
      acceleration: { x: 0, y: 2.4, z: 0 },
      drag: 2,
      blending: "normal",
      renderOrder: 12,
      texture: this.ring,
    });
    // Leaves that have let go: single specks that sink slowly, turning, and drift the way the smoke leans.
    this.leafFall = createParticleEmitter(this.scene, {
      capacity: 160,
      seed: 31,
      shape: { kind: "box", halfExtents: { x: 0.4, y: 0.02, z: 0.4 } },
      speed: [0, 0.25],
      lifetimeMs: [3600, 6200],
      size: [0.07, 0.11],
      angularVelocity: [-3.5, 3.5],
      opacityOverLife: [{ time: 0, value: 1 }, { time: 0.85, value: 1 }, { time: 1, value: 0 }],
      acceleration: { x: -0.4, y: -1.35, z: -0.11 },
      drag: 1.25,
      blending: "normal",
      renderOrder: 12,
      texture: this.speck,
    });
    this.resize(testMode ? 1280 : innerWidth, testMode ? 720 : innerHeight);
    if (!testMode) this.pool = createMeshPool(
      (result) => {
        this.meshing.delete(result.key);
        // A result for a chunk that has since been unloaded, or meshed again inline, is dropped.
        if (this.isDisposed || this.meshVersion.get(result.key) !== result.version) return;
        this.applyMeshes(result.key, result.meshes);
        this.workerMeshes += 1;
      },
      () => {
        // A dead worker hands everything it held back to the inline mesher.
        for (const key of this.meshing) this.dirty.add(key);
        this.meshing.clear();
        this.pool = null;
      },
    );
  }

  private geo<T extends THREE.BufferGeometry>(geometry: T): T { this.geometries.push(geometry); return geometry; }
  private mat<T extends THREE.Material>(material: T): T { this.materials.push(material); return material; }

  /** Material for small atlas-textured props (held block, dropped items): vertex tint × a brightness uniform. */
  private propMaterial(doubleSide: boolean): THREE.ShaderMaterial {
    return this.mat(new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } }, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }));
  }

  /** Fills (or creates) the per-vertex tint attribute with one colour. */
  private paintGeometry(geometry: THREE.BufferGeometry, r: number, g: number, b: number): void {
    const count = geometry.getAttribute("position").count;
    let attribute = geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (attribute === undefined) { attribute = new THREE.BufferAttribute(new Float32Array(count * 3), 3); geometry.setAttribute("color", attribute); }
    for (let index = 0; index < count; index += 1) attribute.setXYZ(index, r, g, b);
    attribute.needsUpdate = true;
  }

  /**
   * An item tile cut out of the atlas and given one texel of thickness: front and back carry the tile,
   * and every edge between a painted texel and an empty one gets a rim in that texel's colour.
   */
  private spriteGeometry(tile: number, size: number, tint: readonly [number, number, number] = [1, 1, 1]): THREE.BufferGeometry {
    if (this.atlasPixels === null) this.atlasPixels = this.atlasCanvas.getContext("2d")!.getImageData(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT).data;
    const pixels = this.atlasPixels;
    const originX = (tile % 16) * 16;
    const originY = Math.floor(tile / 16) * 16;
    const solid = (px: number, py: number): boolean => px >= 0 && py >= 0 && px < 16 && py < 16 && pixels[((originY + py) * ATLAS_WIDTH + originX + px) * 4 + 3]! >= 128;
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const half = size / 32;
    const quad = (corners: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[], shade: number): void => {
      const base = positions.length / 3;
      for (let index = 0; index < 4; index += 1) { positions.push(...corners[index]!); uvs.push(...uv[index]!); colors.push(tint[0] * shade, tint[1] * shade, tint[2] * shade); }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const [u0, v0, u1, v1] = tileUv(tile);
    const edge = size / 2;
    quad([[-edge, -edge, half], [edge, -edge, half], [edge, edge, half], [-edge, edge, half]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], 1);
    quad([[edge, -edge, -half], [-edge, -edge, -half], [-edge, edge, -half], [edge, edge, -half]], [[u1, v0], [u0, v0], [u0, v1], [u1, v1]], 0.82);
    const step = size / 16;
    for (let py = 0; py < 16; py += 1) for (let px = 0; px < 16; px += 1) {
      if (!solid(px, py)) continue;
      const x0 = -edge + px * step; const x1 = x0 + step;
      const y1 = edge - py * step; const y0 = y1 - step;
      const u = (originX + px + 0.5) / ATLAS_WIDTH;
      const v = 1 - (originY + py + 0.5) / ATLAS_HEIGHT;
      const at: readonly (readonly [number, number])[] = [[u, v], [u, v], [u, v], [u, v]];
      if (!solid(px, py - 1)) quad([[x0, y1, half], [x1, y1, half], [x1, y1, -half], [x0, y1, -half]], at, 0.95);
      if (!solid(px, py + 1)) quad([[x0, y0, -half], [x1, y0, -half], [x1, y0, half], [x0, y0, half]], at, 0.6);
      if (!solid(px - 1, py)) quad([[x0, y0, -half], [x0, y0, half], [x0, y1, half], [x0, y1, -half]], at, 0.74);
      if (!solid(px + 1, py)) quad([[x1, y0, half], [x1, y0, -half], [x1, y1, -half], [x1, y1, half]], at, 0.74);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colors), 3));
    geometry.setIndex(indices);
    return geometry;
  }

  /** A block's own shape (slab, stairs, fence, lantern …) as a small prop mesh, `size` blocks across. */
  private modelGeometry(block: BlockDefinition, size: number): THREE.BufferGeometry {
    const tint: readonly [number, number, number] = block.tint === "grass" ? [0.61, 0.82, 0.35] : block.tint === "foliage" ? [0.44, 0.75, 0.29] : block.tint === "amber" ? [0.93, 0.6, 0.22] : block.tint === "pine" ? [0.24, 0.52, 0.44] : [1, 1, 1];
    const data = meshBlockModel(block, tileUv, tint);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(data.uvs, 2));
    geometry.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.scale(size, size, size);
    return geometry;
  }

  /** Tiles and per-face shading for a block-shaped prop; turf and leaves pick up a representative tint. */
  private paintBlockGeometry(geometry: THREE.BoxGeometry, block: BlockDefinition): void {
    const t = block.tiles;
    this.setBoxTiles(geometry, [t.side, t.side, t.top, t.bottom, t.front, t.side]);
    const tint = block.tint === "grass" ? [0.61, 0.82, 0.35] : block.tint === "foliage" ? [0.44, 0.75, 0.29] : block.tint === "amber" ? [0.93, 0.6, 0.22] : block.tint === "pine" ? [0.24, 0.52, 0.44] : [1, 1, 1];
    const shades = [0.72, 0.72, 1, 0.55, 0.86, 0.86];
    let attribute = geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (attribute === undefined) { attribute = new THREE.BufferAttribute(new Float32Array(24 * 3), 3); geometry.setAttribute("color", attribute); }
    for (let face = 0; face < 6; face += 1) for (let vertex = 0; vertex < 4; vertex += 1) {
      const tinted = block.tint !== "none" && !(block.tint === "grass" && face === 3);
      const shade = shades[face]!;
      attribute.setXYZ(face * 4 + vertex, shade * (tinted ? tint[0]! : 1), shade * (tinted ? tint[1]! : 1), shade * (tinted ? tint[2]! : 1));
    }
    attribute.needsUpdate = true;
  }

  private setPlaneTile(geometry: THREE.PlaneGeometry, tile: number): void {
    const [u0, v0, u1, v1] = tileUv(tile);
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  }

  /** BoxGeometry face order: +x, -x, +y, -y, +z, -z; four vertices per face. */
  private setBoxTiles(geometry: THREE.BoxGeometry, tiles: readonly number[]): void {
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    tiles.forEach((tile, face) => {
      const [u0, v0, u1, v1] = tileUv(tile);
      uv.setXY(face * 4, u0, v1); uv.setXY(face * 4 + 1, u1, v1); uv.setXY(face * 4 + 2, u0, v0); uv.setXY(face * 4 + 3, u1, v0);
    });
    uv.needsUpdate = true;
  }

  // --- World meshes ------------------------------------------------------------------

  attachWorld(world: World): void {
    if (this.isDisposed) return;
    this.unsubscribe?.();
    for (const entry of this.chunks.values()) this.dropChunk(entry);
    this.chunks.clear();
    this.dirty.clear();
    this.meshVersion.clear();
    this.world = world;
    this.far?.dispose();
    // Landmarks tall enough to be made out from afar stand in the long view too, each in the tile its centre falls in.
    const marks = (x0: number, z0: number, x1: number, z1: number): FarMark[] => {
      const found: FarMark[] = [];
      for (let cellZ = Math.floor(z0 / STRUCTURE_CELL); cellZ <= Math.floor((z1 - 1) / STRUCTURE_CELL); cellZ += 1) for (let cellX = Math.floor(x0 / STRUCTURE_CELL); cellX <= Math.floor((x1 - 1) / STRUCTURE_CELL); cellX += 1) {
        const structure = world.generator.structureInCell(cellX, cellZ);
        if (structure === null || structure.x < x0 || structure.x >= x1 || structure.z < z0 || structure.z >= z1) continue;
        if (structure.kind === "tower" || structure.kind === "hamlet" || structure.kind === "shrine" || structure.kind === "hut" || structure.kind === "spire" || structure.kind === "camp" || structure.kind === "delving") found.push({ kind: structure.kind, x: structure.x, y: structure.y, z: structure.z, salt: structure.x * 31 + structure.z });
      }
      return found;
    };
    this.far = createFarTerrain(this.scene, this.farMaterial, (x, z) => world.generator.survey(x, z), world.seed, this.farPalette(), FAR_RADIUS, marks, { skyline: (cx, cz) => world.skyline(cx, cz), describe: (id) => this.describeFar(id) }, (x, z, deck) => world.generator.surveyIsle(x, z, deck), this.farGlowMaterial);
    this.farStale.clear();
    this.skeins?.dispose();
    this.skeins = createSkeins(this.scene, this.lightUniforms.time, world.seed);
    this.hummers?.dispose();
    this.hummers = createHummers(this.scene, this.lightUniforms.time);
    this.moths?.dispose();
    this.moths = createMoths(this.scene, this.lightUniforms.time);
    this.flits?.dispose();
    this.flits = createFlits(this.scene, this.lightUniforms.time);
    this.hummersDirty = true;
    this.unsubscribe = world.subscribeChunks((cx, cz, kind) => {
      const key = chunkKey(cx, cz);
      // A changed chunk going out of reach leaves its skyline to the long view.
      if (kind === "unloaded" && world.skyline(cx, cz) !== undefined) this.far?.invalidate(cx * 16, cz * 16);
      if (kind === "unloaded") { const entry = this.chunks.get(key); if (entry !== undefined) { this.dropChunk(entry); this.chunks.delete(key); } this.dirty.delete(key); this.meshVersion.delete(key); return; }
      this.dirty.add(key);
    });
    for (const chunk of world.loadedChunks()) this.dirty.add(chunkKey(chunk.cx, chunk.cz));
  }

  setRenderDistance(chunks: number): void {
    this.renderDistance = Math.max(2, Math.min(16, Math.floor(chunks)));
  }

  setBaseFov(degrees: number): void {
    if (Number.isFinite(degrees)) this.baseFov = Math.max(30, Math.min(110, degrees));
  }

  /** Whether the view and the hand sway with the wayfarer's step. */
  setViewBob(on: boolean): void { this.viewBob = on; }
  setLongView(on: boolean): void { this.longView = on; if (!on) this.far?.clear(); }
  setCloudShadows(on: boolean): void { this.cloudShadows = on; }
  setZoom(on: boolean): void { this.zoom = on; }

  /** Marks, a texel to a chunk, where real chunks are drawn round the eye: the long view is cut away there. */
  private updateCover(eye: Vec3): void {
    const originX = Math.floor(eye.x / CHUNK) - COVER_SIZE / 2;
    const originZ = Math.floor(eye.z / CHUNK) - COVER_SIZE / 2;
    if (!this.coverDirty && originX === this.coverOriginX && originZ === this.coverOriginZ) return;
    this.coverDirty = false;
    this.coverOriginX = originX;
    this.coverOriginZ = originZ;
    this.coverData.fill(0);
    for (const entry of this.chunks.values()) {
      const u = entry.cx - originX; const v = entry.cz - originZ;
      if (u >= 0 && v >= 0 && u < COVER_SIZE && v < COVER_SIZE) this.coverData[v * COVER_SIZE + u] = 255;
    }
    this.coverTexture.needsUpdate = true;
    (this.farMaterial.uniforms["coverOrigin"]!.value as THREE.Vector2).set(originX, originZ);
  }

  /** Mean colours of the ground's tiles, read off the atlas, for painting the far land to match the near. */
  /** What a block looks like from afar: grass, snow, water and the three kinds of crown take the long view's own colours; anything else, its top tile's mean. */
  /** A roll for the leaf fall: the renderer's own small generator, so the simulation's randomness is left alone. */
  private shedRoll(): number {
    this.shedSeed = (Math.imul(this.shedSeed, 1664525) + 1013904223) >>> 0;
    return this.shedSeed / 4294967296;
  }

  /** The colour a falling leaf of this block takes, or null if the block is no leaf. */
  private leafColour(id: number): number | null {
    const known = this.leafColours[id];
    if (known !== undefined) return known;
    const definition = blockById(id);
    let colour: number | null = null;
    if (definition.key.endsWith("_leaves")) {
      const tint = definition.tint === "foliage" ? [0.44, 0.75, 0.29] : definition.tint === "amber" ? [0.93, 0.6, 0.22] : definition.tint === "pine" ? [0.24, 0.52, 0.44] : [1, 1, 1];
      const { tinted, plain } = this.tileParts(definition.tiles.top);
      const channel = (index: number) => Math.min(255, Math.round((tinted[index]! * tint[index]! + plain[index]!) * 255));
      colour = (channel(0) << 16) | (channel(1) << 8) | channel(2);
    }
    this.leafColours[id] = colour;
    return colour;
  }

  private describeFar(id: number): FarStuff {
    const known = this.farStuff[id];
    if (known !== undefined) return known;
    const definition = blockById(id);
    const leaf = definition.key.endsWith("_leaves");
    const kind: FarStuff["kind"] = id === GRASS ? "grass" : definition.key === "snow" || definition.key === "snow_block" ? "snow" : definition.fluid === "water" ? "water" : leaf && definition.tint === "foliage" ? "oak" : definition.tint === "pine" ? "pine" : definition.tint === "amber" ? "birch" : "other";
    const { tinted, plain } = this.tileParts(definition.tiles.top);
    const stuff: FarStuff = { kind, colour: [tinted[0] + plain[0], tinted[1] + plain[1], tinted[2] + plain[2]], leaf, thin: id === SNOW_LAYER };
    this.farStuff[id] = stuff;
    return stuff;
  }

  /** A tile's mean colour in two parts: the pixels that take a tint (full alpha) and those flagged just under it that do not. */
  private tileParts(tile: number): Readonly<{ tinted: [number, number, number]; plain: [number, number, number] }> {
    const context = this.atlasCanvas.getContext("2d", { willReadFrequently: true });
    {
      const tinted: [number, number, number] = [0, 0, 0]; const plain: [number, number, number] = [0, 0, 0];
      if (context === null) return { tinted: [0.5, 0.5, 0.5], plain };
      const pixels = context.getImageData((tile % TILES_PER_ROW) * TILE_SIZE, Math.floor(tile / TILES_PER_ROW) * TILE_SIZE, TILE_SIZE, TILE_SIZE).data;
      let count = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const alpha = pixels[index + 3]!;
        if (alpha < 128) continue;
        const into = alpha > 252 ? tinted : plain;
        into[0] += pixels[index]! / 255; into[1] += pixels[index + 1]! / 255; into[2] += pixels[index + 2]! / 255;
        count += 1;
      }
      if (count === 0) return { tinted: [0.5, 0.5, 0.5], plain };
      for (let channel = 0; channel < 3; channel += 1) { tinted[channel] = tinted[channel]! / count; plain[channel] = plain[channel]! / count; }
      return { tinted, plain };
    }
  }

  private farPalette(): FarPalette {
    const parts = (tile: number): Readonly<{ tinted: [number, number, number]; plain: [number, number, number] }> => this.tileParts(tile);
    const mean = (tile: number, tint: readonly [number, number, number] = [1, 1, 1]): readonly [number, number, number] => { const { tinted, plain } = parts(tile); return [tinted[0] * tint[0] + plain[0], tinted[1] * tint[1] + plain[1], tinted[2] * tint[2] + plain[2]]; };
    return {
      grass: parts(TILE.grassTop), leaves: parts(TILE.leaves), birch: mean(TILE.birchLeaves, [0.92, 0.59, 0.22]), pine: mean(TILE.pineLeaves, [0.24, 0.51, 0.43]),
      sand: mean(TILE.sand), stone: mean(TILE.stone), snow: mean(TILE.snow), dirt: mean(TILE.dirt), water: mean(TILE.water),
      masonry: mean(TILE.cobblestone), thatch: mean(TILE.thatch), planks: mean(TILE.planks), sandstone: mean(TILE.sandstoneSide),
      gloamTurf: mean(TILE.gloamTurfTop), duskstone: mean(TILE.duskstone), glowbough: mean(TILE.glowboughLeaves), duskBricks: mean(TILE.duskBricks), lodestar: mean(TILE.glowstone),
    };
  }

  private toGeometry(chunk: ChunkGeometry): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(chunk.positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(chunk.uvs, 2));
    geometry.setAttribute("normal", new THREE.BufferAttribute(chunk.normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(chunk.colors, 3));
    geometry.setAttribute("light", new THREE.BufferAttribute(chunk.lights, 3));
    geometry.setIndex(new THREE.BufferAttribute(chunk.indices, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }

  private dropChunk(entry: ChunkEntry): void {
    this.coverDirty = true;
    if (entry.skeps.length > 0 || entry.lamps.length > 0 || entry.blooms.length > 0) this.hummersDirty = true;
    this.scene.remove(entry.opaque, entry.cutout, entry.water);
    if (entry.halos !== null) { this.scene.remove(entry.halos); entry.halos.geometry.dispose(); }
    entry.opaque.geometry.dispose();
    entry.cutout.geometry.dispose();
    entry.water.geometry.dispose();
  }

  private rebuildChunk(key: string): void {
    if (this.world === null || this.isDisposed) return;
    const [cx, cz] = key.split(",").map(Number) as [number, number];
    const chunk = this.world.chunkAt(cx, cz);
    this.dirty.delete(key);
    // Whatever a worker is still building for this chunk is now out of date.
    this.meshVersion.set(key, (this.meshVersion.get(key) ?? 0) + 1);
    if (chunk === undefined) { const previous = this.chunks.get(key); if (previous !== undefined) { this.dropChunk(previous); this.chunks.delete(key); } return; }
    this.applyMeshes(key, meshChunk(this.world, chunk, tileUv));
  }

  /** Swaps a chunk's meshes for freshly built geometry, from the inline mesher or a worker. */
  private applyMeshes(key: string, meshes: ChunkMeshes): void {
    if (this.world === null || this.isDisposed) return;
    const [cx, cz] = key.split(",").map(Number) as [number, number];
    const chunk = this.world.chunkAt(cx, cz);
    const previous = this.chunks.get(key);
    if (previous !== undefined) { this.dropChunk(previous); this.chunks.delete(key); }
    if (chunk === undefined) return;
    // Faces that look into water (flagged by the mesher with 2 over their shade) are counted, four corners a face.
    let wet = 0;
    for (const lights of [meshes.opaque.lights, meshes.cutout.lights]) for (let index = 2; index < lights.length; index += 12) if (lights[index]! > 1.5) wet += 1;
    const opaque = new THREE.Mesh(this.toGeometry(meshes.opaque), this.opaqueMaterial);
    const cutout = new THREE.Mesh(this.toGeometry(meshes.cutout), this.cutoutMaterial);
    const water = new THREE.Mesh(this.toGeometry(meshes.water), this.waterMaterial);
    water.renderOrder = 10;
    cutout.renderOrder = 1;
    for (const mesh of [opaque, cutout, water]) { mesh.position.set(cx * CHUNK, 0, cz * CHUNK); mesh.updateMatrixWorld(); }
    opaque.layers.enable(SHADOW_LAYER);
    cutout.layers.enable(SHADOW_LAYER);
    this.scene.add(opaque, cutout, water);
    const torches: Vec3[] = [];
    const fires: Fire[] = [];
    const skeps: SkepHome[] = [];
    const lamps: Lamp[] = [];
    const blooms: Bloom[] = [];
    const lanternId = blockByKey("lantern")!.id;
    const taperId = blockByKey("taper")!.id;
    const torchId = blockByKey("torch")!.id;
    const cookfireId = blockByKey("cookfire")!.id;
    const furnaceId = blockByKey("furnace_lit")!.id;
    // Each small light in the chunk gets a glow: four corners of a card that the shader turns to the eye.
    const glow: number[] = [];
    const blocks = chunk.blocks;
    for (let index = 0; index < blocks.length; index += 1) {
      const id = blocks[index]!;
      const spec = HALO_BY_ID[id];
      // A flower under the open sky may keep a flit by day.
      if ((id === DANDELION || id === POPPY) && blooms.length < MOST_BLOOMS) {
        const bx = cx * CHUNK + index % CHUNK; const by = Math.floor(index / (CHUNK * CHUNK)); const bz = cz * CHUNK + Math.floor(index / CHUNK) % CHUNK;
        if (this.world.skyLight(bx, by, bz) >= 15) blooms.push({ x: bx + 0.5, y: by + 0.45, z: bz + 0.5 });
      }
      if (id === SKEP || id === SKEP_FULL) skeps.push({ x: cx * CHUNK + index % CHUNK + 0.5, y: Math.floor(index / (CHUNK * CHUNK)) + 0.8, z: cz * CHUNK + Math.floor(index / CHUNK) % CHUNK + 0.5, full: id === SKEP_FULL });
      if (spec === undefined && id !== furnaceId) continue;
      const lx = index % CHUNK; const lz = Math.floor(index / CHUNK) % CHUNK; const y = Math.floor(index / (CHUNK * CHUNK));
      // A furnace at work smokes from its top, if nothing is set on it.
      if (id === furnaceId) { const fx = cx * CHUNK + lx; const fz = cz * CHUNK + lz; if (this.world.get(fx, y + 1, fz) === 0) fires.push({ x: fx + 0.5, y: y + 1.05, z: fz + 0.5, open: this.world.skyLight(fx, y + 1, fz) >= 15 }); }
      if (spec === undefined) continue;
      // A torch held by a wall leans out from it: its flame, its glow and its moths go with its head.
      const lean = id === torchId || id === taperId ? torchLean((dx, dy, dz) => this.world!.isSolid(cx * CHUNK + lx + dx, y + dy, cz * CHUNK + lz + dz)) : null;
      const leanX = lean === null ? 0 : lean[0] * TORCH_LEAN_HEAD; const leanZ = lean === null ? 0 : lean[1] * TORCH_LEAN_HEAD; const leanY = lean === null ? 0 : 0.11;
      if (id === torchId || id === taperId) torches.push({ x: cx * CHUNK + lx + 0.5 + leanX, y: y + (id === torchId ? 0.85 : 0.6) + leanY, z: cz * CHUNK + lz + 0.5 + leanZ });
      // Lampmoths come to a flame they can get at: a torch or a lantern with open air over it.
      if ((id === torchId || id === lanternId || id === taperId) && this.world.get(cx * CHUNK + lx, y + 1, cz * CHUNK + lz) === 0) lamps.push({ x: cx * CHUNK + lx + 0.5 + leanX, y: y + (id === torchId ? 0.95 : id === taperId ? 0.7 : 0.75) + leanY, z: cz * CHUNK + lz + 0.5 + leanZ });
      // A light walled in on every side shows nothing: no card for it.
      const wx = cx * CHUNK + lx; const wz = cz * CHUNK + lz;
      if (id === cookfireId) fires.push({ x: wx + 0.5, y: y + 0.55, z: wz + 0.5, open: this.world.skyLight(wx, y + 1, wz) >= 15 });
      let open = false; let sky = 0;
      for (const [dx, dy, dz] of HALO_NEIGHBOURS) { if (!this.world.definition(wx + dx, y + dy, wz + dz).opaque) { open = true; sky = Math.max(sky, this.world.skyLight(wx + dx, y + dy, wz + dz)); } }
      if (!open) continue;
      glow.push(lx + 0.5 + leanX, y + spec.lift + leanY, lz + 0.5 + leanZ, spec.reach, Math.max(sky, this.world.skyLight(wx, y, wz)) / 15, spec.flicker, spec.power, spec.tint[0], spec.tint[1], spec.tint[2]);
    }
    let halos: THREE.Mesh | null = null;
    const haloCount = glow.length / 10;
    if (haloCount > 0) {
      const positions = new Float32Array(haloCount * 12); const corners = new Float32Array(haloCount * 8); const params = new Float32Array(haloCount * 16); const tints = new Float32Array(haloCount * 12);
      const indices = new Uint16Array(haloCount * 6);
      for (let h = 0; h < haloCount; h += 1) {
        for (let corner = 0; corner < 4; corner += 1) {
          const v = h * 4 + corner;
          positions[v * 3] = glow[h * 10]!; positions[v * 3 + 1] = glow[h * 10 + 1]!; positions[v * 3 + 2] = glow[h * 10 + 2]!;
          corners[v * 2] = corner === 0 || corner === 3 ? -1 : 1; corners[v * 2 + 1] = corner < 2 ? -1 : 1;
          params[v * 4] = glow[h * 10 + 3]!; params[v * 4 + 1] = glow[h * 10 + 4]!; params[v * 4 + 2] = glow[h * 10 + 5]!; params[v * 4 + 3] = glow[h * 10 + 6]!;
          tints[v * 3] = glow[h * 10 + 7]!; tints[v * 3 + 1] = glow[h * 10 + 8]!; tints[v * 3 + 2] = glow[h * 10 + 9]!;
        }
        indices.set([h * 4, h * 4 + 1, h * 4 + 2, h * 4, h * 4 + 2, h * 4 + 3], h * 6);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute("corner", new THREE.BufferAttribute(corners, 2));
      geometry.setAttribute("halo", new THREE.BufferAttribute(params, 4));
      geometry.setAttribute("tint", new THREE.BufferAttribute(tints, 3));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius += 3;
      halos = new THREE.Mesh(geometry, this.haloMaterial);
      halos.position.set(cx * CHUNK, 0, cz * CHUNK);
      halos.updateMatrixWorld();
      halos.renderOrder = 11;
      this.scene.add(halos);
    }
    if (skeps.length > 0 || lamps.length > 0 || blooms.length > 0) this.hummersDirty = true;
    this.chunks.set(key, { cx, cz, opaque, cutout, water, torches, fires, skeps, lamps, blooms, halos, haloCount, wet });
    this.coverDirty = true;
    this.chunkRebuilds += 1;
  }

  private flushDirty(limit: number): void {
    if (this.dirty.size === 0) return;
    // Nearest chunks first so the player's surroundings appear before the horizon.
    const ecx = Math.floor(this.eye.x / CHUNK);
    const ecz = Math.floor(this.eye.z / CHUNK);
    const keys = [...this.dirty].sort((a, b) => {
      const [ax, az] = a.split(",").map(Number) as [number, number];
      const [bx, bz] = b.split(",").map(Number) as [number, number];
      return (Math.abs(ax - ecx) + Math.abs(az - ecz)) - (Math.abs(bx - ecx) + Math.abs(bz - ecz));
    });
    let count = 0;
    for (const key of keys) {
      if (this.meshing.has(key)) continue;
      if (this.pool !== null && this.world !== null) {
        // Streaming chunks are built by the workers. An edit beside the wayfarer rebuilds inline so a
        // broken or placed block never lags a frame behind the hand.
        const [cx, cz] = key.split(",").map(Number) as [number, number];
        const beside = Math.max(Math.abs(cx - ecx), Math.abs(cz - ecz)) <= 1 && this.chunks.has(key);
        if (!beside) {
          if (this.pool.free <= 0) continue;
          const version = (this.meshVersion.get(key) ?? 0) + 1;
          this.meshVersion.set(key, version);
          if (this.pool.submit(this.world, cx, cz, key, version)) { this.meshing.add(key); this.dirty.delete(key); }
          continue;
        }
      }
      if (count >= limit) continue;
      this.rebuildChunk(key);
      count += 1;
    }
  }

  // --- Hand ---------------------------------------------------------------------------

  private setHand(key: string): void {
    if (key === this.handKey) return;
    this.handKey = key;
    const block = blockByKey(key);
    const item = itemByKey(key);
    this.handBlock.visible = false;
    this.handItem.visible = false;
    this.handArm.visible = false;
    if (this.handModel !== null) { this.handModel.dispose(); this.handModel = null; }
    if (block !== undefined && block.id !== AIR && block.shape === "cube" && item?.block === block) {
      this.paintBlockGeometry(this.handBlockGeometry, block);
      this.handBlock.geometry = this.handBlockGeometry;
      this.handBlock.visible = true;
    } else if (block !== undefined && block.id !== AIR && hasModel(block) && item?.block === block) {
      this.handModel = this.modelGeometry(block, 0.4);
      this.handBlock.geometry = this.handModel;
      this.handBlock.visible = true;
    } else if (block !== undefined && block.id !== AIR && item?.block === block) {
      // Plants, torches, doors and ladders are held as cut-outs of their own tile.
      this.handModel = this.spriteGeometry(block.shape === "door" || block.shape === "fire" || block.shape === "shelf" ? block.icon : block.tiles.top, 0.55, block.tint === "grass" ? [0.61, 0.82, 0.35] : [1, 1, 1]);
      this.handItem.geometry = this.handModel;
      this.handItem.visible = true;
    } else if (item !== undefined) {
      this.handModel = this.spriteGeometry(item.tile, 0.55);
      this.handItem.geometry = this.handModel;
      this.handItem.visible = true;
    } else {
      this.handArm.visible = true;
    }
    this.handVisible = true;
  }

  // --- Presentation -------------------------------------------------------------------

  get disposed(): boolean { return this.isDisposed; }
  get screenshotReady(): boolean { return this.ready && !this.isDisposed; }

  flush(): void { if (this.drawOwed && !this.isDisposed) this.draw(); }

  capture(): Promise<Blob | null> {
    if (this.isDisposed) return Promise.resolve(null);
    const hand = this.handVisible;
    const outline = this.highlight.visible;
    this.handVisible = false;
    this.highlight.visible = false;
    this.draw();
    // The canvas hands over its picture as it stands at this call; only the packing of it into a file waits.
    const taken = new Promise<Blob | null>((resolve) => this.renderer.domElement.toBlob(resolve, "image/png"));
    this.handVisible = hand;
    this.highlight.visible = outline;
    this.drawOwed = true;
    return taken;
  }

  setCamera(eye: Vec3, yaw: number, pitch: number): void {
    if (this.isDisposed) return;
    this.eye = eye;
    this.yaw = yaw;
    this.pitch = pitch;
  }

  emitSparks(position: Vec3, color: number, count: number, seed: number, trail: boolean, reach = 1): void {
    if (this.isDisposed) return;
    // A full burst lights the land under it; the clock is read at the next frame.
    if (!trail && count >= 60) { this.lightUniforms.burst.value.set(position.x, position.y, position.z, 0); this.lightUniforms.burstColor.value.setHex(color); this.burstFresh = true; }
    this.sparksEmitted += this.sparks.emit(count, { position: { x: position.x, y: position.y, z: position.z }, color, seed: (seed * 2246822519 + count) >>> 0, ...(trail ? { speed: [0, 0.5] as const, lifetimeMs: [350, 700] as const, size: [0.08, 0.13] as const } : reach !== 1 ? { speed: [6.5 * reach, 12 * reach] as const } : {}) });
  }

  emitDebris(position: Vec3, color: number, count: number, seed: number): void {
    if (this.isDisposed) return;
    this.debris.emit(count, { position: { x: position.x, y: position.y, z: position.z }, color, seed: (seed * 2654435761 + count) >>> 0 });
  }

  prepare(snapshot: CraftlandsSnapshot, events: readonly CraftlandsEvent[]): void {
    if (this.isDisposed) return;
    this.snapshot = snapshot;
    // Meshing costs ~10 ms per chunk on the main thread; two per frame keeps streaming hitches short while edits near the player rebuild first.
    this.flushDirty(this.testMode ? 64 : 2);
    const target = snapshot.target;
    const playing = snapshot.phase === "playing" && snapshot.screen === "none";
    this.highlight.visible = target !== null && snapshot.phase === "playing";
    if (target !== null) {
      // The outline and the crack overlay hug the block's own shape: half height on a slab, a slim post on a fence.
      const bounds = this.world === null ? ([0, 0, 0, 1, 1, 1] as const) : boundsOf(this.world.selectionAt(target.x, target.y, target.z));
      this.highlight.position.set(target.x + (bounds[0] + bounds[3]) / 2, target.y + (bounds[1] + bounds[4]) / 2, target.z + (bounds[2] + bounds[5]) / 2);
      this.highlight.scale.set(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2]);
      this.crack.position.copy(this.highlight.position);
      this.crack.scale.copy(this.highlight.scale);
    }
    const progress = snapshot.mining.progress;
    this.crack.visible = progress > 0 && target !== null;
    if (this.crack.visible) { const stage = Math.min(9, Math.floor(progress * 10)); const tile = TILE.crack0 + stage; this.setBoxTiles(this.crackGeometry, [tile, tile, tile, tile, tile, tile]); }
    this.setHand(snapshot.heldItem?.key ?? "");
    for (const event of events) if (event.kind === "block-mined" || event.kind === "block-placed" || event.kind === "attack" || event.kind === "use") this.swing = 1;
    for (const event of events) if (event.kind === "lightning" && event.subject !== undefined) {
      const [x, y, z] = event.subject.split(",").map(Number) as [number, number, number];
      this.drawBolt(x + 0.5, y, z + 0.5, x * 31 + z * 17 + y);
      this.boltUntil = snapshot.time + 0.2;
      // A bolt close by whites the whole sky out; one at the edge of hearing only lifts it.
      this.flash = Math.max(this.flash, 1 - Math.min(0.75, (event.value ?? 0) / 110));
    }
    // It flickers while it lasts.
    this.boltLive = snapshot.time < this.boltUntil && snapshot.time > this.boltUntil - 0.25;
    this.bolt.visible = this.boltLive && this.frameCount % 3 !== 2;
    this.flash = this.flash < 0.01 ? 0 : this.flash * 0.86;
    if (snapshot.held.attack && target !== null && playing) this.swing = Math.max(this.swing, 0.4);
    this.syncItems(snapshot);
    this.syncSkiffs(snapshot);
    this.syncTrundles(snapshot);
    this.syncKegs(snapshot);
    this.syncBoulders(snapshot);
    this.syncSigns(snapshot);
    this.syncHangings(snapshot);
    this.syncCookfires(snapshot);
    this.syncShelves(snapshot);
    this.syncBobber(snapshot);
    this.syncQuills(snapshot);
    this.syncOrbs(snapshot);
  }

  private syncOrbs(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const orb of snapshot.orbs) {
      seen.add(orb.id);
      let mesh = this.orbs.get(orb.id);
      if (mesh === undefined) { mesh = new THREE.Mesh(this.orbGeometry, this.orbMaterial); mesh.renderOrder = 12; this.scene.add(mesh); this.orbs.set(orb.id, mesh); }
      mesh.position.set(orb.position.x, orb.position.y + 0.15 + Math.sin(snapshot.time * 6 + orb.id) * 0.04, orb.position.z);
      mesh.quaternion.copy(this.camera.quaternion);
      const pulse = 0.85 + 0.15 * Math.sin(snapshot.time * 9 + orb.id);
      mesh.scale.setScalar(pulse * (orb.value >= 7 ? 1.4 : orb.value >= 3 ? 1.15 : 1));
    }
    for (const [id, mesh] of this.orbs) if (!seen.has(id)) { this.scene.remove(mesh); this.orbs.delete(id); }
  }

  private syncQuills(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const quill of snapshot.quills) {
      seen.add(quill.id);
      let mesh = this.quills.get(quill.id);
      if (mesh === undefined) { mesh = new THREE.Mesh(this.quillGeometry, this.quillMaterial); this.scene.add(mesh); this.quills.set(quill.id, mesh); }
      mesh.position.set(quill.position.x, quill.position.y, quill.position.z);
      if (!quill.stuck) { const v = quill.velocity; const length = Math.hypot(v.x, v.y, v.z); if (length > 0.01) mesh.lookAt(quill.position.x + v.x / length, quill.position.y + v.y / length, quill.position.z + v.z / length); }
    }
    for (const [id, mesh] of this.quills) if (!seen.has(id)) { this.scene.remove(mesh); this.quills.delete(id); }
  }

  /** Lit sporekegs flash as the fuse burns — faster toward the end — and swell just before they go. */
  private syncKegs(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const keg of snapshot.kegs) {
      seen.add(keg.id);
      let entry = this.kegs.get(keg.id);
      if (entry === undefined) {
        if (this.kegGeometry === null) { this.kegGeometry = this.geo(new THREE.BoxGeometry(0.98, 0.98, 0.98)); this.kegGeometry.translate(0, 0.49, 0); this.paintBlockGeometry(this.kegGeometry, blockByKey("sporekeg")!); }
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } } });
        entry = { mesh: new THREE.Mesh(this.kegGeometry, material), material };
        this.kegs.set(keg.id, entry);
        this.scene.add(entry.mesh);
      }
      entry.mesh.position.set(keg.position.x, keg.position.y, keg.position.z);
      const swell = keg.fuse < 14 ? 1 + (14 - keg.fuse) * 0.012 : 1;
      entry.mesh.scale.set(swell, swell, swell);
      const flash = Math.floor(keg.fuse / (keg.fuse < 30 ? 4 : 8)) % 2 === 0;
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(flash ? 2.6 : this.brightnessAt(keg.position.x, keg.position.y + 0.5, keg.position.z));
    }
    for (const [id, entry] of this.kegs) if (!seen.has(id)) { this.scene.remove(entry.mesh); entry.material.dispose(); this.kegs.delete(id); }
  }

  /** Thrown boulders: tumbling lumps of basalt. */
  private syncBoulders(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const boulder of snapshot.boulders) {
      seen.add(boulder.id);
      let entry = this.boulders.get(boulder.id);
      if (entry === undefined) {
        if (this.boulderGeometry === null) { this.boulderGeometry = this.geo(new THREE.BoxGeometry(0.7, 0.7, 0.7)); this.paintBlockGeometry(this.boulderGeometry, blockByKey("basalt")!); }
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } } });
        entry = { mesh: new THREE.Mesh(this.boulderGeometry, material), material };
        this.boulders.set(boulder.id, entry);
        this.scene.add(entry.mesh);
      }
      entry.mesh.position.set(boulder.position.x, boulder.position.y, boulder.position.z);
      entry.mesh.rotation.set(snapshot.tick * 0.21 + boulder.id, snapshot.tick * 0.13, 0);
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(this.brightnessAt(boulder.position.x, boulder.position.y, boulder.position.z));
    }
    for (const [id, entry] of this.boulders) if (!seen.has(id)) { this.scene.remove(entry.mesh); entry.material.dispose(); this.boulders.delete(id); }
  }

  /** Signpost writing: one small canvas a board, shown on both of its faces and dimmed with the light around it. */
  private syncSigns(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<string>();
    const eye = snapshot.player.position;
    for (const sign of snapshot.signs) {
      const key = `${sign.x},${sign.y},${sign.z}`;
      seen.add(key);
      const text = `${sign.turned ? 1 : 0}|${sign.lines.join("\n")}`;
      let entry = this.signs.get(key);
      if (entry !== undefined && entry.text !== text) { this.dropSign(key); entry = undefined; }
      if (entry === undefined) {
        const canvas = document.createElement("canvas");
        canvas.width = 256; canvas.height = 128;
        const context = canvas.getContext("2d");
        if (context === null) continue;
        context.fillStyle = "#2b1c0e"; context.textAlign = "center"; context.textBaseline = "middle";
        context.font = "700 24px ui-rounded, 'Trebuchet MS', system-ui, sans-serif";
        const first = 64 - (sign.lines.length - 1) * 14;
        sign.lines.forEach((line, index) => context.fillText(line, 128, first + index * 28 + 1, 240));
        const texture = new THREE.CanvasTexture(canvas);
        texture.anisotropy = 4;
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        if (this.signGeometry === null) this.signGeometry = this.geo(new THREE.PlaneGeometry(0.75, 0.375));
        const group = new THREE.Group();
        const front = new THREE.Mesh(this.signGeometry, material);
        const back = new THREE.Mesh(this.signGeometry, material);
        front.position.z = 1 / 16 + 0.004;
        back.position.z = -(1 / 16 + 0.004); back.rotation.y = Math.PI;
        group.add(front, back);
        group.position.set(sign.x + 0.5, sign.y + 0.75, sign.z + 0.5);
        group.rotation.y = sign.turned ? Math.PI / 2 : 0;
        entry = { group, material, texture, text };
        this.signs.set(key, entry);
        this.scene.add(group);
      }
      // Ink is only as bright as the board it is on, and fades out before it is too far to read.
      const distance = Math.hypot(sign.x + 0.5 - eye.x, sign.y + 0.75 - eye.y, sign.z + 0.5 - eye.z);
      entry.group.visible = distance < 30;
      entry.material.opacity = Math.min(1, Math.max(0, (30 - distance) / 8));
      entry.material.color.setScalar(Math.min(1, this.brightnessAt(sign.x + 0.5, sign.y + 0.75, sign.z + 0.5)));
    }
    for (const key of [...this.signs.keys()]) if (!seen.has(key)) this.dropSign(key);
  }

  /** Painted hangings: each picture is a 16 x 16 texture on a plane a hair in front of its cloth, as bright as the wall it is on. */
  private syncHangings(snapshot: CraftlandsSnapshot): void {
    if (snapshot.hangings.length === 0 && this.hangings.size === 0) return;
    const seen = new Set<string>();
    const eye = this.camera.position;
    for (const hanging of snapshot.hangings) {
      const key = `${hanging.x},${hanging.y},${hanging.z}`;
      seen.add(key);
      let entry = this.hangings.get(key);
      if (entry !== undefined && (entry.cells !== hanging.cells || entry.side !== hanging.side)) { this.dropHanging(key); entry = undefined; }
      if (entry === undefined) {
        const data = new Uint8Array(HANGING_SIZE * HANGING_SIZE * 4);
        for (let row = 0; row < HANGING_SIZE; row += 1) for (let column = 0; column < HANGING_SIZE; column += 1) {
          const paint = parseInt(hanging.cells[row * HANGING_SIZE + column] ?? "0", 16);
          const color = HANGING_PAINTS[paint]?.color ?? 0;
          data.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], ((HANGING_SIZE - 1 - row) * HANGING_SIZE + column) * 4);
        }
        const texture = new THREE.DataTexture(data, HANGING_SIZE, HANGING_SIZE, THREE.RGBAFormat);
        texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
        texture.needsUpdate = true;
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        if (this.hangingGeometry === null) this.hangingGeometry = this.geo(new THREE.PlaneGeometry(1, 1));
        const mesh = new THREE.Mesh(this.hangingGeometry, material);
        const out = 1 / 16 + 0.004;
        const [dx, dz] = hanging.side === 0 ? [0.5, out] : hanging.side === 1 ? [1 - out, 0.5] : hanging.side === 2 ? [0.5, 1 - out] : [out, 0.5];
        mesh.position.set(hanging.x + dx!, hanging.y + 0.5, hanging.z + dz!);
        mesh.rotation.y = hanging.side === 0 ? 0 : hanging.side === 1 ? -Math.PI / 2 : hanging.side === 2 ? Math.PI : Math.PI / 2;
        entry = { mesh, material, texture, cells: hanging.cells, side: hanging.side };
        this.hangings.set(key, entry);
        this.scene.add(mesh);
      }
      const distance = Math.hypot(hanging.x + 0.5 - eye.x, hanging.y + 0.5 - eye.y, hanging.z + 0.5 - eye.z);
      entry.mesh.visible = distance < 46;
      entry.material.opacity = Math.min(1, Math.max(0, (46 - distance) / 8));
      entry.material.color.setScalar(Math.min(1, this.brightnessAt(entry.mesh.position.x, entry.mesh.position.y, entry.mesh.position.z)));
    }
    for (const key of [...this.hangings.keys()]) if (!seen.has(key)) this.dropHanging(key);
  }

  private dropHanging(key: string): void {
    const entry = this.hangings.get(key);
    if (entry === undefined) return;
    this.scene.remove(entry.mesh); entry.material.dispose(); entry.texture.dispose(); this.hangings.delete(key);
  }

  /** Whatever lies cooking on a nearby cookfire, set out on the stones at its four corners. */
  private syncCookfires(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<string>();
    for (const fire of snapshot.cookfires) {
      const key = `${fire.x},${fire.y},${fire.z}`;
      seen.add(key);
      const items = fire.items.join("|");
      let entry = this.cookfires.get(key);
      if (entry !== undefined && entry.items !== items) { this.dropCookfire(key); entry = undefined; }
      if (entry !== undefined) continue;
      // Lit by the fire itself, whatever the hour.
      if (this.cookfireMaterial === null) this.cookfireMaterial = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 0.93, 0.82) } }, side: THREE.DoubleSide });
      const group = new THREE.Group();
      const geometries: THREE.BufferGeometry[] = [];
      fire.items.forEach((itemKey, index) => {
        const tile = itemKey === "" ? undefined : itemByKey(itemKey)?.tile;
        if (tile === undefined) return;
        const geometry = this.spriteGeometry(tile, 0.3);
        const mesh = new THREE.Mesh(geometry, this.cookfireMaterial!);
        mesh.rotation.set(-Math.PI / 2, 0, index * 1.1 + 0.3);
        mesh.position.set(index % 2 === 0 ? -0.29 : 0.29, 0.27, index < 2 ? -0.29 : 0.29);
        geometries.push(geometry);
        group.add(mesh);
      });
      group.position.set(fire.x + 0.5, fire.y, fire.z + 0.5);
      this.cookfires.set(key, { group, geometries, items });
      this.scene.add(group);
    }
    for (const key of [...this.cookfires.keys()]) if (!seen.has(key)) this.dropCookfire(key);
  }

  /** How a thing shows out of the pack: a block as its little model, anything flat as a cut-out of its tile. */
  private itemGeometry(key: string, modelSize: number, spriteSize: number, shapedSize = modelSize): { geometry: THREE.BufferGeometry; lift: number | null } {
    const block = blockByKey(key);
    const definition = itemByKey(key);
    if (block !== undefined && block.shape === "cube" && definition?.block === block) {
      const box = new THREE.BoxGeometry(modelSize, modelSize, modelSize);
      this.paintBlockGeometry(box, block);
      return { geometry: box, lift: modelSize / 2 };
    }
    // A shaped block's model is its whole cell scaled down, so it stands on the cell's floor.
    if (block !== undefined && hasModel(block) && definition?.block === block) return { geometry: this.modelGeometry(block, shapedSize), lift: shapedSize / 2 };
    return { geometry: this.spriteGeometry(block !== undefined && block.shape !== "door" && block.shape !== "fire" && block.shape !== "shelf" && definition?.block === block ? block.tiles.top : definition?.tile ?? 0, spriteSize, block?.tint === "grass" ? [0.61, 0.82, 0.35] : [1, 1, 1]), lift: null };
  }

  /** What stands on each shelf in view: one upright sprite a thing, side by side, facing out from the wall. */
  private syncShelves(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<string>();
    for (const shelf of snapshot.shelves) {
      const key = `${shelf.x},${shelf.y},${shelf.z}`;
      seen.add(key);
      const items = `${shelf.facing}:${shelf.items.join("|")}`;
      let entry = this.shelves.get(key);
      if (entry !== undefined && entry.items !== items) { this.dropShelf(key); entry = undefined; }
      if (entry === undefined) {
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, side: THREE.DoubleSide, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } } });
        const group = new THREE.Group();
        const geometries: THREE.BufferGeometry[] = [];
        shelf.items.forEach((itemKey, index) => {
          if (itemKey === "" || itemByKey(itemKey) === undefined) return;
          const { geometry, lift } = this.itemGeometry(itemKey, 0.3, 0.36, 0.44);
          const mesh = new THREE.Mesh(geometry, material);
          // Left and right along the board, a little out from the wall, standing on its top; a block sits a touch askew.
          mesh.position.set(index === 0 ? -0.24 : 0.24, 7 / 16 + (lift ?? 0.18), -0.5 + 3.5 / 16);
          if (lift !== null) mesh.rotation.y = index === 0 ? 0.35 : -0.3;
          geometries.push(geometry);
          group.add(mesh);
        });
        group.position.set(shelf.x + 0.5, shelf.y, shelf.z + 0.5);
        // Drawn for a shelf on the north wall, then turned to whichever wall it hangs on.
        group.rotation.y = shelf.facing === 0 ? 0 : shelf.facing === 1 ? -Math.PI / 2 : shelf.facing === 2 ? Math.PI : Math.PI / 2;
        this.scene.add(group);
        entry = { group, geometries, material, items };
        this.shelves.set(key, entry);
      }
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(this.brightnessAt(shelf.x + 0.5, shelf.y + 0.6, shelf.z + 0.5));
    }
    for (const key of [...this.shelves.keys()]) if (!seen.has(key)) this.dropShelf(key);
  }

  private dropShelf(key: string): void {
    const entry = this.shelves.get(key);
    if (entry === undefined) return;
    this.scene.remove(entry.group);
    for (const geometry of entry.geometries) geometry.dispose();
    entry.material.dispose();
    this.shelves.delete(key);
  }

  private dropCookfire(key: string): void {
    const entry = this.cookfires.get(key);
    if (entry === undefined) return;
    this.scene.remove(entry.group);
    for (const geometry of entry.geometries) geometry.dispose();
    this.cookfires.delete(key);
  }

  private dropSign(key: string): void {
    const entry = this.signs.get(key);
    if (entry === undefined) return;
    this.scene.remove(entry.group); entry.material.dispose(); entry.texture.dispose(); this.signs.delete(key);
  }

  private syncBobber(snapshot: CraftlandsSnapshot): void {
    const bobber = snapshot.bobber;
    if (bobber === null) { if (this.float !== null) { this.float.group.visible = false; this.float.line.visible = false; } return; }
    if (this.float === null) {
      const cap = this.mat(new THREE.MeshBasicMaterial({ color: 0xd9483b }));
      const keel = this.mat(new THREE.MeshBasicMaterial({ color: 0xf4f1e6 }));
      const thread = this.mat(new THREE.LineBasicMaterial({ color: 0xe8e4d8 }));
      const group = new THREE.Group();
      const top = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.1, 0.14)), cap); top.position.y = 0.1;
      const bottom = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.1, 0.14)), keel);
      const stem = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.04, 0.1, 0.04)), cap); stem.position.y = 0.2;
      group.add(top, bottom, stem);
      const points = new THREE.BufferAttribute(new Float32Array(12 * 3), 3);
      const line = new THREE.Line(this.geo(new THREE.BufferGeometry().setAttribute("position", points)), thread);
      line.frustumCulled = false;
      this.scene.add(group, line);
      this.float = { group, cap, keel, line, points, thread };
    }
    const float = this.float;
    float.group.visible = true; float.line.visible = true;
    float.group.position.set(bobber.position.x, bobber.position.y, bobber.position.z);
    const light = this.brightnessAt(bobber.position.x, bobber.position.y + 0.5, bobber.position.z);
    float.cap.color.setHex(0xd9483b).multiplyScalar(light);
    float.keel.color.setHex(0xf4f1e6).multiplyScalar(light);
    float.thread.color.setHex(0xe8e4d8).multiplyScalar(light);
  }

  /** Runs the line from the rod's tip to the float; called once the camera and the hand are posed for the frame. */
  private poseLine(snapshot: CraftlandsSnapshot): void {
    const bobber = snapshot.bobber;
    const float = this.float;
    if (bobber === null || float === null) return;
    const tip = new THREE.Vector3();
    if (snapshot.thirdPerson) tip.set(snapshot.player.position.x - Math.sin(snapshot.player.yaw) * 0.7, snapshot.player.position.y + 1.5, snapshot.player.position.z - Math.cos(snapshot.player.yaw) * 0.7);
    else {
      // The tip of the rod as the hand holds it, carried from the hand's view into the world.
      this.handItem.updateMatrixWorld();
      tip.set(0.23, 0.25, 0).applyMatrix4(this.handItem.matrixWorld).applyQuaternion(this.camera.quaternion).add(this.camera.position);
    }
    const slack = bobber.state === "flying" ? 0.1 : 0.45;
    for (let index = 0; index < 12; index += 1) {
      const t = index / 11;
      float.points.setXYZ(index, tip.x + (bobber.position.x - tip.x) * t, tip.y + (bobber.position.y + 0.25 - tip.y) * t - Math.sin(t * Math.PI) * slack, tip.z + (bobber.position.z - tip.z) * t);
    }
    float.points.needsUpdate = true;
  }

  /** A skiff's planks: a thick deck that hides the water under it, low walls, a blunt prow and a thwart. The bow points −z. */
  private skiffGeometry(): THREE.BoxGeometry[] {
    if (this.skiffParts !== null) return this.skiffParts;
    const planks = blockByKey("planks")!;
    const log = blockByKey("oak_log") ?? planks;
    const boxes: readonly (readonly [number, number, number, number, number, number, BlockDefinition])[] = [
      [0.94, 0.28, 1.7, 0, 0.14, 0, planks],
      [0.1, 0.5, 1.7, 0.52, 0.25, 0, planks],
      [0.1, 0.5, 1.7, -0.52, 0.25, 0, planks],
      [1.14, 0.5, 0.1, 0, 0.25, 0.9, planks],
      [1.14, 0.5, 0.1, 0, 0.25, -0.9, planks],
      [0.6, 0.4, 0.26, 0, 0.26, -1.08, planks],
      [0.94, 0.07, 0.24, 0, 0.42, 0.42, log],
    ];
    this.skiffParts = boxes.map(([width, height, depth, x, y, z, block]) => {
      const box = new THREE.BoxGeometry(width, height, depth);
      box.translate(x, y, z);
      this.paintBlockGeometry(box, block);
      return box;
    });
    return this.skiffParts;
  }

  private syncSkiffs(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const skiff of snapshot.skiffs) {
      seen.add(skiff.id);
      let entry = this.skiffs.get(skiff.id);
      if (entry === undefined) {
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } } });
        const group = new THREE.Group();
        for (const part of this.skiffGeometry()) group.add(new THREE.Mesh(part, material));
        // An oar pivots on each gunwale: a shaft reaching out and down to a blade in the water.
        if (this.oarPart === null) {
          const planks = blockByKey("planks")!;
          const shaft = new THREE.BoxGeometry(1.2, 0.05, 0.05); shaft.translate(0.35, 0, 0);
          const blade = new THREE.BoxGeometry(0.34, 0.04, 0.16); blade.translate(0.95, 0, 0);
          this.paintBlockGeometry(shaft, planks); this.paintBlockGeometry(blade, planks);
          this.oarPart = [shaft, blade];
        }
        const oars = [1, -1].map((side) => {
          const oar = new THREE.Group();
          oar.position.set(side * 0.57, 0.53, 0.1);
          oar.scale.x = side;
          for (const part of this.oarPart!) oar.add(new THREE.Mesh(part, material));
          group.add(oar);
          return oar;
        });
        entry = { group, material, oars, x: skiff.position.x, z: skiff.position.z, stroke: 0 };
        this.skiffs.set(skiff.id, entry);
        this.scene.add(group);
      }
      // A slow bob and roll, a little out of step from one skiff to the next.
      const sway = snapshot.time * 1.4 + skiff.id * 1.7;
      entry.group.position.set(skiff.position.x, skiff.position.y + Math.sin(sway) * 0.02, skiff.position.z);
      entry.group.rotation.set(Math.sin(sway * 0.8) * 0.02, skiff.yaw, Math.cos(sway) * 0.03, "YXZ");
      // The oars pull one stroke for every block and a half of headway, and trail at rest.
      entry.stroke += Math.min(0.5, Math.hypot(skiff.position.x - entry.x, skiff.position.z - entry.z)) * 4.2;
      entry.x = skiff.position.x; entry.z = skiff.position.z;
      for (const [index, oar] of entry.oars.entries()) {
        const side = index === 0 ? 1 : -1;
        oar.rotation.set(0, side * Math.sin(entry.stroke) * 0.5, side * (-0.3 + Math.max(0, Math.cos(entry.stroke)) * 0.22), "YZX");
      }
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(this.brightnessAt(skiff.position.x, skiff.position.y + 0.7, skiff.position.z));
    }
    for (const [id, entry] of this.skiffs) if (!seen.has(id)) { this.scene.remove(entry.group); entry.material.dispose(); this.skiffs.delete(id); }
  }

  /** Which way a rider sits in their trundle: along the line, whichever way is nearer to where they are looking. */
  private trundleSeatYaw(snapshot: CraftlandsSnapshot): number | null {
    const trundle = snapshot.trundles.find((candidate) => candidate.id === snapshot.aboard);
    if (trundle === undefined) return null;
    return Math.cos(snapshot.player.yaw - trundle.yaw) >= 0 ? trundle.yaw : trundle.yaw + Math.PI;
  }

  /** A trundle: a plank tub banded in iron on four stone wheels. It rolls along −z. */
  private trundleGeometry(): THREE.BoxGeometry[] {
    if (this.trundleParts !== null) return this.trundleParts;
    const planks = blockByKey("planks")!;
    const iron = blockByKey("iron_block") ?? blockByKey("stone")!;
    const dark = blockByKey("basalt") ?? blockByKey("cobblestone")!;
    const boxes: readonly (readonly [number, number, number, number, number, number, BlockDefinition])[] = [
      // Floor, two long sides, two ends.
      [0.8, 0.08, 1.0, 0, 0.22, 0, planks],
      [0.08, 0.42, 1.0, 0.4, 0.45, 0, planks],
      [0.08, 0.42, 1.0, -0.4, 0.45, 0, planks],
      [0.88, 0.42, 0.08, 0, 0.45, 0.5, planks],
      [0.88, 0.42, 0.08, 0, 0.45, -0.5, planks],
      // An iron band round the rim.
      [0.92, 0.07, 0.1, 0, 0.66, 0.5, iron], [0.92, 0.07, 0.1, 0, 0.66, -0.5, iron],
      [0.1, 0.07, 1.0, 0.41, 0.66, 0, iron], [0.1, 0.07, 1.0, -0.41, 0.66, 0, iron],
      // Axles and wheels.
      [0.72, 0.06, 0.06, 0, 0.14, 0.3, iron], [0.72, 0.06, 0.06, 0, 0.14, -0.3, iron],
      [0.08, 0.28, 0.28, 0.32, 0.14, 0.3, dark], [0.08, 0.28, 0.28, -0.32, 0.14, 0.3, dark],
      [0.08, 0.28, 0.28, 0.32, 0.14, -0.3, dark], [0.08, 0.28, 0.28, -0.32, 0.14, -0.3, dark],
    ];
    this.trundleParts = boxes.map(([width, height, depth, x, y, z, block]) => {
      const box = new THREE.BoxGeometry(width, height, depth);
      box.translate(x, y, z);
      this.paintBlockGeometry(box, block);
      return box;
    });
    return this.trundleParts;
  }

  private syncTrundles(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const trundle of snapshot.trundles) {
      seen.add(trundle.id);
      let entry = this.trundles.get(trundle.id);
      if (entry === undefined) {
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } } });
        const group = new THREE.Group();
        for (const part of this.trundleGeometry()) group.add(new THREE.Mesh(part, material));
        entry = { group, material };
        this.trundles.set(trundle.id, entry);
        this.scene.add(group);
      }
      // A little rattle at speed, a little out of step from one trundle to the next.
      const rattle = Math.min(1, Math.abs(trundle.speed) / 8) * Math.sin(snapshot.time * 31 + trundle.id) * 0.012;
      entry.group.position.set(trundle.position.x, trundle.position.y + rattle, trundle.position.z);
      entry.group.rotation.set(trundle.pitch, trundle.yaw, rattle * 1.5, "YXZ");
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(this.brightnessAt(trundle.position.x, trundle.position.y + 0.7, trundle.position.z));
    }
    for (const [id, entry] of this.trundles) if (!seen.has(id)) { this.scene.remove(entry.group); entry.material.dispose(); this.trundles.delete(id); }
  }

  private syncItems(snapshot: CraftlandsSnapshot): void {
    const seen = new Set<number>();
    for (const item of snapshot.items) {
      seen.add(item.id);
      let entry = this.items.get(item.id);
      if (entry === undefined || entry.key !== item.key) {
        if (entry !== undefined) this.dropItem(entry);
        const group = new THREE.Group();
        const geometry = this.itemGeometry(item.key, 0.25, 0.3).geometry;
        const material = new THREE.ShaderMaterial({ vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, uniforms: { atlas: { value: this.atlas }, brightness: { value: new THREE.Color(1, 1, 1) } }, side: THREE.DoubleSide });
        group.add(new THREE.Mesh(geometry, material));
        entry = { group, material, geometry, key: item.key };
        this.items.set(item.id, entry);
        this.scene.add(group);
      }
      const bobTime = (snapshot.time + item.id * 0.37);
      entry.group.position.set(item.position.x, item.position.y + 0.15 + Math.sin(bobTime * 2.2) * 0.05, item.position.z);
      entry.group.rotation.y = bobTime * 1.6;
      (entry.material.uniforms["brightness"]!.value as THREE.Color).setScalar(this.brightnessAt(item.position.x, item.position.y + 0.3, item.position.z));
    }
    for (const [id, entry] of this.items) if (!seen.has(id)) { this.dropItem(entry); this.items.delete(id); }
  }

  private dropItem(entry: ItemEntry): void {
    this.scene.remove(entry.group);
    entry.material.dispose();
    entry.geometry.dispose();
  }

  setShadows(enabled: boolean): void { this.shadowsEnabled = enabled; }

  /** Lays the bolt's ribbon out from what it struck up into the cloud: a wandering trunk, and a fork that gives out half way down. */
  private drawBolt(x: number, y: number, z: number, seed: number): void {
    const positions = (this.bolt.geometry.getAttribute("position") as THREE.BufferAttribute);
    const array = positions.array as Float32Array;
    let state = (Math.floor(seed) | 0) ^ 0x51ed270b;
    const random = (): number => { state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0; return ((state ^ (state >>> 14)) >>> 0) / 4294967296; };
    let cursor = 0;
    const piece = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number): void => {
      // Two ribbons at right angles, so the bolt has some width from every side.
      for (const [wx, wz] of [[width, 0], [0, width]] as const) {
        array.set([ax - wx, ay, az - wz, ax + wx, ay, az + wz, bx + wx, by, bz + wz, bx - wx, by, bz - wz], cursor);
        cursor += 12;
      }
    };
    const TRUNK = 14;
    const rise = Math.max(40, CLOUD_HEIGHT + 6 - y) / TRUNK;
    let px = x; let py = y; let pz = z;
    let forkX = x; let forkY = y; let forkZ = z;
    for (let step = 0; step < TRUNK; step += 1) {
      const nx = x + (px - x) * 0.7 + (random() - 0.5) * 5; const ny = py + rise; const nz = z + (pz - z) * 0.7 + (random() - 0.5) * 5;
      piece(px, py, pz, nx, ny, nz, 0.16 + step * 0.012);
      px = nx; py = ny; pz = nz;
      if (step === 7) { forkX = px; forkY = py; forkZ = pz; }
    }
    const leanX = (random() - 0.5) * 2; const leanZ = (random() - 0.5) * 2;
    for (let step = 0; step < BOLT_SEGMENTS - TRUNK; step += 1) {
      const nx = forkX + leanX * 3 + (random() - 0.5) * 3; const ny = forkY - rise * 0.8; const nz = forkZ + leanZ * 3 + (random() - 0.5) * 3;
      piece(forkX, forkY, forkZ, nx, ny, nz, 0.09);
      forkX = nx; forkY = ny; forkZ = nz;
    }
    positions.needsUpdate = true;
  }

  private readonly shadowCenter = new THREE.Vector3();
  private readonly shadowRight = new THREE.Vector3();
  private readonly shadowUp = new THREE.Vector3();
  private readonly shadowBias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  /**
   * Draws terrain and creatures into the sun's (or moon's) depth map from an orthographic camera that follows
   * the eye. The camera moves in whole shadow texels so edges do not crawl as the player walks.
   */
  /** Keeps the shower centred on the eye and its height map current. */
  private updatePrecipitation(rain: number, underwater: boolean): void {
    const visible = rain > 0.01 && !underwater && this.world !== null;
    this.precipitation.visible = visible;
    if (!visible || this.world === null) return;
    const eye = this.eye;
    const uniforms = this.precipitationMaterial.uniforms;
    (uniforms["eye"]!.value as THREE.Vector3).set(eye.x, eye.y, eye.z);
    uniforms["amount"]!.value = rain;
    uniforms["brightness"]!.value = 0.4 + 0.6 * this.daylight;
    const x0 = Math.floor(eye.x) - 32;
    const z0 = Math.floor(eye.z) - 32;
    const key = `${x0},${z0}`;
    this.heightMapAge += 1;
    if (key === this.heightMapKey && this.heightMapAge < 30) return;
    this.heightMapKey = key;
    this.heightMapAge = 0;
    const data = this.heightMap.image.data as Uint8Array;
    for (let z = 0; z < 64; z += 1) for (let x = 0; x < 64; x += 1) {
      const biome = this.world.biomeAt(x0 + x, z0 + z);
      const offset = (z * 64 + x) * 4;
      data[offset] = Math.max(0, Math.min(255, this.world.heightAt(x0 + x, z0 + z)));
      data[offset + 1] = biome === BIOME.snowy ? 255 : 0;
      data[offset + 2] = biome === BIOME.desert ? 255 : 0;
      data[offset + 3] = 255;
    }
    this.heightMap.needsUpdate = true;
    (uniforms["heightOrigin"]!.value as THREE.Vector2).set(x0, z0);
  }

  private renderShadows(): void {
    const uniforms = this.shadowUniforms;
    const direction = this.skyUniforms.sunDir.value;
    const strength = this.shadowsEnabled && this.snapshot !== null && !this.snapshot.player.eyeInWater ? this.shadowFade : 0;
    uniforms.shadowStrength.value = strength;
    if (strength <= 0.001) return;
    const camera = this.shadowCamera;
    const center = this.shadowCenter.set(this.eye.x, Math.min(HEIGHT, Math.max(0, this.eye.y)), this.eye.z);
    camera.up.set(0, 1, 0);
    camera.position.copy(center).addScaledVector(direction, 260);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const texel = (SHADOW_RANGE * 2) / SHADOW_SIZE;
    this.shadowRight.setFromMatrixColumn(camera.matrixWorld, 0);
    this.shadowUp.setFromMatrixColumn(camera.matrixWorld, 1);
    const alongRight = center.dot(this.shadowRight);
    const alongUp = center.dot(this.shadowUp);
    center.addScaledVector(this.shadowRight, Math.round(alongRight / texel) * texel - alongRight).addScaledVector(this.shadowUp, Math.round(alongUp / texel) * texel - alongUp);
    camera.position.copy(center).addScaledVector(direction, 260);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    uniforms.shadowMatrix.value.copy(this.shadowBias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    const background = this.scene.background;
    this.scene.background = null;
    this.scene.overrideMaterial = this.shadowMaterial;
    this.renderer.setRenderTarget(this.shadowTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, camera);
    this.renderer.setRenderTarget(null);
    this.scene.overrideMaterial = null;
    this.scene.background = background;
  }

  /** Scalar light for props and creatures, following the same curves as the terrain shader. */
  private brightnessAt(x: number, y: number, z: number): number {
    if (this.world === null) return 1;
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    const curve = (level: number): number => level * level * (0.55 + 0.45 * level);
    const sky = curve(this.world.skyLight(bx, by, bz) / 15) * this.daylight;
    const lamp = this.lightUniforms.carried.value;
    const block = curve(Math.max(this.world.blockLight(bx, by, bz) / 15, lamp.w - Math.hypot(x - lamp.x, y - lamp.y, z - lamp.z) / 15));
    return Math.min(1.1, Math.max(0.05 + this.sight * 0.5 + this.wetSight * 0.3, sky + block * 0.95));
  }

  render(): void {
    if (this.isDisposed) throw new Error("Craftlands renderer has been disposed");
    const snapshot = this.snapshot;
    if (snapshot !== null) {
      // The Gloam has no sun: its sky holds one unchanging hour, a moon well up over a horizon of mist.
      const gloam = snapshot.realm === "gloam";
      // A daystar turns that sky: the moon climbs over and sets in the west while a sun comes up in the east and stops low.
      const dawn = gloam ? smoothstep(0, 1, snapshot.dawn) : 0;
      const theta = gloam ? Math.PI * (-0.82 + 0.91 * dawn) : (snapshot.timeOfDay - 0.25) * Math.PI * 2;
      const sunHeight = Math.sin(theta);
      // The sun's path leans south so east, west, north and south faces all shade differently through the day.
      this.sunPosition.set(Math.cos(theta), sunHeight, 0.36).normalize();
      const day = smoothstep(-0.1, 0.22, sunHeight);
      this.dayLight = gloam ? 0.35 : day;
      const dusk = 1 - smoothstep(0.02, 0.4, Math.abs(sunHeight));
      const underwater = snapshot.player.eyeInWater;
      const eye = this.eye;
      // Underground the sky and fog go nearly black so unloaded space beyond a cavern never reads as daylight.
      const eyeSky = this.world === null ? 15 : this.world.skyLight(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z));
      // An eye under water adjusts to it: the gloom lifts a little, more by day than by night.
      this.wetSight += ((underwater ? 0.3 + 0.7 * day : 0) - this.wetSight) * 0.1;
      const caveDark = Math.max(0.06 + 0.4 * this.wetSight, Math.pow(eyeSky / 15, 1.5));

      const sky = this.skyUniforms;
      sky.zenithColor.value.copy(PALETTE.zenithNight).lerp(PALETTE.zenithDay, day).lerp(PALETTE.zenithDusk, dusk * 0.55 * Math.max(0.25, day));
      sky.horizonColor.value.copy(PALETTE.horizonNight).lerp(PALETTE.horizonDay, day).lerp(PALETTE.horizonDusk, dusk * Math.max(0.3, day) * 0.85);
      sky.glowColor.value.copy(PALETTE.glowNight).lerp(PALETTE.glowDay, day).lerp(PALETTE.glowDusk, dusk * Math.max(0.2, day));
      sky.fogTintMix.value = underwater ? 1 : 0;
      // One light direction: the sun while it is up, the moon once it has set; both fade out at the horizon.
      const light = this.lightUniforms;
      // Brightsight lifts the darkest the world can look, easing in and out over a moment.
      this.sight += ((snapshot.effects.some((effect) => effect.kind === "brightsight") ? 1 : 0) - this.sight) * 0.08;
      light.lightFloor.value.copy(DARK_FLOOR).lerp(WATER_FLOOR, this.wetSight).lerp(SIGHT_FLOOR, this.sight);
      if (sunHeight >= 0) {
        sky.sunDir.value.copy(this.sunPosition);
        light.sunColor.value.copy(PALETTE.sunLow).lerp(PALETTE.sunHigh, smoothstep(0.05, 0.5, sunHeight)).multiplyScalar(smoothstep(0, 0.16, sunHeight));
      } else {
        sky.sunDir.value.copy(this.sunPosition).negate();
        light.sunColor.value.copy(PALETTE.moon).multiplyScalar(smoothstep(0, 0.2, -sunHeight));
      }
      // Shadows fade out while the sun or moon grazes the horizon, where they would stretch without end.
      this.shadowFade = smoothstep(0.04, 0.2, Math.abs(sunHeight)) * (sunHeight >= 0 ? 1 : 0.6);
      light.ambientColor.value.copy(PALETTE.ambientNight).lerp(PALETTE.ambientDay, day);
      light.ambientColor.value.r += dusk * day * 0.06;
      if (gloam) {
        sky.zenithColor.value.copy(GLOAM.zenith).lerp(GLOAM_DAWN.zenith, dawn);
        sky.horizonColor.value.copy(GLOAM.horizon).lerp(GLOAM_DAWN.horizon, dawn);
        sky.glowColor.value.copy(GLOAM.glow).lerp(GLOAM_DAWN.glow, dawn);
        if (sunHeight >= 0) light.sunColor.value.copy(GLOAM_DAWN.sun).multiplyScalar(smoothstep(0, 0.16, sunHeight));
        else light.sunColor.value.copy(GLOAM.moon).multiplyScalar(smoothstep(0, 0.2, -sunHeight));
        light.ambientColor.value.copy(GLOAM.ambient).lerp(GLOAM_DAWN.ambient, dawn);
        // The moon is too soft a lamp to throw shadows worth drawing; the morning sun is not.
        this.shadowFade = sunHeight > 0 ? smoothstep(0.08, 0.24, sunHeight) : 0;
      }
      // A shower greys the sky, hides the sun and pulls the fog in; over the dunes it only clouds over.
      const overcast = gloam ? 0 : snapshot.weather.rain * (snapshot.weather.dry ? 0.4 : 1);
      this.overcast = overcast;
      if (overcast > 0) {
        const storm = this.storm.copy(PALETTE.stormNight).lerp(PALETTE.stormDay, day);
        sky.zenithColor.value.lerp(storm, overcast * 0.9);
        sky.horizonColor.value.lerp(storm, overcast * 0.8);
        sky.glowColor.value.lerp(storm, overcast * 0.9);
        // Overcast light is flat: hardly any sun, a little more sky.
        light.sunColor.value.multiplyScalar(1 - 0.85 * overcast);
        light.ambientColor.value.multiplyScalar(1 + 0.3 * overcast);
        this.shadowFade *= 1 - overcast;
      }
      if (snapshot.weather.storm && overcast > 0) {
        // A storm's cloud is a good deal heavier than a shower's.
        sky.zenithColor.value.multiplyScalar(1 - 0.35 * overcast);
        sky.horizonColor.value.multiplyScalar(1 - 0.25 * overcast);
        light.ambientColor.value.multiplyScalar(1 - 0.2 * overcast);
      }
      // A morning mist: the air goes pale and close, and the sun is a disc behind it that throws hardly a shadow.
      this.mist += ((gloam || underwater ? 0 : snapshot.weather.mist * Math.min(1, eyeSky / 10)) - this.mist) * (this.testMode ? 1 : 0.03);
      const mist = this.mist < 0.003 ? 0 : this.mist;
      if (mist > 0) {
        const pale = this.pale.copy(PALETTE.mistNight).lerp(PALETTE.mistDay, day);
        sky.zenithColor.value.lerp(pale, mist * 0.8);
        sky.horizonColor.value.lerp(pale, mist * 0.92);
        sky.glowColor.value.lerp(pale, mist * 0.6);
        light.sunColor.value.multiplyScalar(1 - 0.45 * mist);
        light.ambientColor.value.multiplyScalar(1 + 0.18 * mist);
        this.shadowFade *= 1 - 0.7 * mist;
      }
      if (this.flash > 0) {
        sky.zenithColor.value.lerp(FLASH_SKY, this.flash * 0.7);
        sky.horizonColor.value.lerp(FLASH_SKY, this.flash * 0.6);
        sky.glowColor.value.lerp(FLASH_SKY, this.flash * 0.6);
        light.ambientColor.value.addScalar(this.flash * 0.5);
      }
      // The long view: beyond the loaded chunks the land is drawn from its survey, and the haze stands back to show it. Rain closes it in again.
      this.longViewLive = this.longView && !underwater && this.far !== null;
      this.far?.setVisible(this.longViewLive);
      if (this.longViewLive) {
        // Changed chunks that came out of a save owe the long view their skylines: a few are taken each frame, and the tiles
        // they stand in are drawn again once the last of them is in (or, on a long catch-up, every second or so).
        const world = this.world;
        if (world !== null) {
          this.farStaleFrames += 1;
          let owed = true;
          for (let take = this.testMode ? 24 : this.farStaleFrames % 3 === 0 ? 1 : 0; take > 0 && owed; take -= 1) {
            const taken = world.takeStaleSkyline(Math.floor(eye.x / 16), Math.floor(eye.z / 16), FAR_REACH / 16 + 12);
            if (taken === null) owed = false;
            else this.farStale.add(`${taken[0] * 16},${taken[1] * 16}`);
          }
          if (this.farStale.size > 0 && (!owed || this.farStaleFrames % 60 === 0)) { for (const key of this.farStale) { const [x, z] = key.split(",").map(Number) as [number, number]; this.far!.invalidate(x, z); } this.farStale.clear(); }
        }
        this.far!.update(eye.x, eye.z, this.testMode ? 40 : 2.5);
        this.updateCover(eye);
      }
      const reach = this.renderDistance * CHUNK;
      // The Gloam's dusk is thicker than the waking day: its long view reaches two thirds as far.
      const farReach = gloam ? GLOAM_FAR_REACH : FAR_REACH;
      light.fogNear.value = underwater ? 1 : this.longViewLive ? Math.max(reach * (gloam ? 0.4 : 0.62 - 0.4 * overcast), farReach * ((gloam ? 0.16 : 0.3) - 0.2 * overcast)) : reach * (gloam ? 0.4 : 0.62 - 0.4 * overcast);
      light.fogFar.value = underwater ? 18 : this.longViewLive ? Math.max(reach * (1.0 - 0.2 * overcast), farReach * (1.0 - 0.55 * overcast)) : reach * (1.0 - 0.2 * overcast);
      if (mist > 0 && !underwater) { light.fogNear.value += (Math.min(MIST_NEAR, light.fogNear.value) - light.fogNear.value) * mist; light.fogFar.value += (Math.min(MIST_FAR, light.fogFar.value) - light.fogFar.value) * mist; }
      light.fogDarken.value = caveDark;
      // Wrapped, so the shaders keep their fine grain however long the sitting — but rarely: at each wrap the sway and the swell skip a beat.
      light.time.value = snapshot.time % 8192;
      // Scalar daylight for props and creatures: the luminance a sky-lit upward face receives.
      this.daylight = Math.min(1, light.ambientColor.value.g + light.sunColor.value.g * 0.7);

      (this.skyMaterial.uniforms["moonDir"]!.value as THREE.Vector3).copy(this.sunPosition).negate();
      (this.skyMaterial.uniforms["sunDisc"]!.value as THREE.Color).setRGB(1, 0.72 + 0.25 * smoothstep(0, 0.4, sunHeight), 0.42 + 0.43 * smoothstep(0, 0.4, sunHeight));
      (this.skyMaterial.uniforms["sunDisc"]!.value as THREE.Color).lerp(sky.zenithColor.value, overcast);
      // With nothing under the Gloam's isles to hide it, the set sun would show through the mist below.
      if (gloam) (this.skyMaterial.uniforms["sunDisc"]!.value as THREE.Color).multiplyScalar(smoothstep(0.02, 0.12, sunHeight));
      // Stars wait for the dusk to deepen: none while the sun is still up, the first as it sets, all of them once it is well down.
      this.starOpacity = gloam ? 0.95 - 0.83 * dawn : smoothstep(0.6, 1, 1 - day) * 0.95 * (1 - overcast) * (1 - mist);
      this.skyMaterial.uniforms["starOpacity"]!.value = underwater ? 0 : this.starOpacity;
      // Over the Frostfield, on a clear night, the aurora comes up.
      const frost = gloam || this.world === null ? 0 : FEN_SAMPLES.reduce((sum, [dx, dz]) => sum + (this.world!.biomeAt(Math.floor(eye.x) + dx * 2, Math.floor(eye.z) + dz * 2) === BIOME.snowy ? 1 : 0), 0) / FEN_SAMPLES.length;
      this.aurora += (frost * Math.max(0, 1 - day * 4) * (1 - overcast) - this.aurora) * (this.testMode ? 1 : 0.01);
      this.skyMaterial.uniforms["aurora"]!.value = underwater ? 0 : this.aurora;
      this.skyMaterial.uniforms["skyDarken"]!.value = caveDark;
      (this.scene.background as THREE.Color).copy(sky.horizonColor.value).multiplyScalar(caveDark);
      this.skyDome.position.set(eye.x, eye.y, eye.z);

      this.clouds.visible = caveDark > 0.3 && !underwater && !gloam;
      this.clouds.position.set(eye.x, CLOUD_HEIGHT, eye.z);
      (this.cloudMaterial.uniforms["cloudLight"]!.value as THREE.Color).copy(PALETTE.cloudNight).lerp(PALETTE.cloudDay, day).lerp(PALETTE.cloudDusk, dusk * day * 0.8);
      (this.cloudMaterial.uniforms["cloudShade"]!.value as THREE.Color).copy(PALETTE.cloudShadeNight).lerp(PALETTE.cloudShadeDay, day).lerp(PALETTE.cloudShadeDusk, dusk * day * 0.7);
      if (overcast > 0) {
        (this.cloudMaterial.uniforms["cloudLight"]!.value as THREE.Color).lerp(this.storm.copy(PALETTE.stormCloudNight).lerp(PALETTE.stormCloudDay, day), overcast);
        (this.cloudMaterial.uniforms["cloudShade"]!.value as THREE.Color).lerp(this.storm.copy(PALETTE.stormCloudNight).lerp(PALETTE.stormCloudShadeDay, day), overcast);
      }
      // A night the aurora is out on is a clear one: the cloud thins to let it be seen.
      this.cloudMaterial.uniforms["coverage"]!.value = 0.5 + 0.34 * overcast - 0.3 * this.aurora;
      if (this.burstFresh) { this.burstFresh = false; this.burstAt = snapshot.time; }
      // The wash of a burst is brightest as it opens and gone in under a second.
      const sinceBurst = this.burstAt < 0 || snapshot.time < this.burstAt ? 1 : (snapshot.time - this.burstAt) / BURST_GLOW_SECONDS;
      this.burstGlow = sinceBurst >= 1 ? 0 : (1 - sinceBurst) ** 2;
      light.burst.value.w = this.burstGlow * (0.8 - 0.55 * day);
      // The sheet's shade on the land: none in the Gloam, which has no clouds to throw it, and eased under an overcast that has dimmed the sun already.
      // A mist hides the sheet overhead, and its shade with it.
      this.cloudMaterial.uniforms["opacity"]!.value = 0.92 * (1 - 0.85 * mist);
      light.cloudShadow.value.set(this.cloudShadows && !gloam ? (1 - 0.6 * overcast) * (1 - mist) : 0, 1 - (this.cloudMaterial.uniforms["coverage"]!.value as number), CLOUD_HEIGHT);
      this.updatePrecipitation(snapshot.weather.rain, underwater);
      // Rain leaves the air wet for a minute and a half; a sun low enough behind the wayfarer throws a bow on it as the cloud thins.
      if (snapshot.weather.rain > 0.3 && !snapshot.weather.snowing && !snapshot.weather.dry) this.wetAirAt = snapshot.time;
      const wetAir = this.wetAirAt < 0 || snapshot.time < this.wetAirAt ? 0 : Math.max(0, 1 - (snapshot.time - this.wetAirAt) / 90);
      this.rainbow = gloam || underwater ? 0 : wetAir * (1 - snapshot.weather.rain) ** 2 * smoothstep(0.03, 0.16, sunHeight) * (1 - smoothstep(0.52, 0.66, sunHeight));
      this.skyMaterial.uniforms["rainbow"]!.value = this.rainbow;
      this.cloudMaterial.uniforms["rainbow"]!.value = this.rainbow;
      // Fireflies come out over the Reedmire once the light goes, and keep in when it rains.
      const mire = gloam || this.world === null ? 0 : FEN_SAMPLES.reduce((sum, [dx, dz]) => sum + (this.world!.biomeAt(Math.floor(eye.x) + dx, Math.floor(eye.z) + dz) === BIOME.fen ? 1 : 0), 0) / FEN_SAMPLES.length;
      this.fireflies += (mire * (1 - day) * (1 - snapshot.weather.rain) * (eye.y < 96 ? 1 : 0) - this.fireflies) * (this.testMode ? 1 : 0.04);
      // The Gloam has no day to drown a glow; under water it is the murk that dims it.
      this.haloMaterial.uniforms["day"]!.value = gloam ? 0.25 : day * (1 - this.overcast * 0.35);
      this.haloMaterial.uniforms["strength"]!.value = underwater ? 0.6 : 1;
      // Birds wheel overhead by day while the weather holds; they are down before dark and stay down in the rain.
      this.skeins?.update(eye.x, eye.z, gloam || underwater ? 0 : smoothstep(0.35, 0.8, day) * (1 - smoothstep(0.1, 0.5, snapshot.weather.rain)), this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), 0.5 + 0.5 * day);
      // Hummers keep to their skeps: the nearest few are drawn, out by day in the dry and indoors otherwise.
      if (this.hummers !== null) {
        if (this.hummersDirty || Math.abs(eye.x - this.hummersAt.x) > 6 || Math.abs(eye.z - this.hummersAt.z) > 6) {
          this.hummersDirty = false; this.hummersAt = { x: eye.x, z: eye.z };
          const homes: SkepHome[] = [];
          const lamps: Lamp[] = [];
          const blooms: Bloom[] = [];
          for (const entry of this.chunks.values()) {
            for (const bloom of entry.blooms) if (Math.abs(bloom.x - eye.x) < FLIT_REACH && Math.abs(bloom.z - eye.z) < FLIT_REACH) blooms.push(bloom);
            for (const skep of entry.skeps) if (Math.abs(skep.x - eye.x) < HUMMER_REACH && Math.abs(skep.z - eye.z) < HUMMER_REACH) homes.push(skep);
            for (const lamp of entry.lamps) if (Math.abs(lamp.x - eye.x) < HUMMER_REACH && Math.abs(lamp.z - eye.z) < HUMMER_REACH) lamps.push(lamp);
          }
          const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z);
          homes.sort(near);
          lamps.sort(near);
          blooms.sort(near);
          this.moths?.set(lamps);
          this.flits?.set(blooms);
          this.hummers.set(homes);
          this.nearestSkep = homes.length > 0 ? { x: homes[0]!.x, y: homes[0]!.y, z: homes[0]!.z } : null;
        }
        // Lampmoths keep the other watch: out in the dark while it is dry, gone by day. The Gloam has motes of its own.
        this.moths?.update(gloam || underwater ? 0 : (1 - smoothstep(0.15, 0.5, day)) * (1 - smoothstep(0.1, 0.5, snapshot.weather.rain)), this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
        // Flits have the fair days: out over the flowers while the sun is well up and it is dry.
        this.flits?.update(gloam || underwater ? 0 : smoothstep(0.45, 0.8, day) * (1 - smoothstep(0.1, 0.5, snapshot.weather.rain)), this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), Math.min(1, 0.4 + 0.7 * day) * (1 - 0.25 * this.overcast));
        this.hummers.update(snapshot.hummersOut && !underwater ? 1 : 0, this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), Math.min(1, 0.35 + 0.75 * day));
      }
      this.motes.visible = (gloam || this.fireflies > 0.02) && !underwater;
      if (this.motes.visible) {
        this.moteMaterial.uniforms["rise"]!.value = gloam ? 1 : 0.12;
        this.moteMaterial.uniforms["blink"]!.value = gloam ? 0 : 1;
        this.moteMaterial.uniforms["strength"]!.value = gloam ? 1 : this.fireflies;
        (this.moteMaterial.uniforms["tint"]!.value as THREE.Color).copy(gloam ? MOTE_TINT : FIREFLY_TINT);
        const fold = (value: number, size: number): number => ((value % size) + size) % size;
        (this.moteMaterial.uniforms["eyeWrapped"]!.value as THREE.Vector3).set(fold(eye.x, 36), fold(eye.y, 26), fold(eye.z, 36));
        this.moteMaterial.uniforms["scale"]!.value = this.height * (gloam ? 0.9 : 1.5);
      }
      const speed = Math.hypot(snapshot.player.velocity.x, snapshot.player.velocity.z);
      const squint = this.zoom && snapshot.phase === "playing" && snapshot.screen === "none";
      const targetFov = squint ? this.baseFov * ZOOM_FACTOR : this.baseFov + (snapshot.player.sprinting ? this.baseFov * 0.14 : 0) + (snapshot.player.flying ? 6 : 0) + (underwater ? -6 : 0) - snapshot.bowDraw * 9;
      this.fov = this.testMode ? targetFov : this.fov + (targetFov - this.fov) * (squint || this.fov < this.baseFov * 0.8 ? 0.3 : 0.15);
      if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); this.handCamera.fov = this.fov; this.handCamera.updateProjectionMatrix(); }
      this.bob += Math.min(1, speed / TUNING.walkSpeed) * (snapshot.player.grounded ? 0.2 : 0.04);
      this.swing = Math.max(0, this.swing - (this.testMode ? 0.5 : 0.09));
      const sway = this.viewBob ? 1 : 0;
      const bobX = Math.sin(this.bob) * 0.02 * sway;
      const bobY = Math.abs(Math.cos(this.bob)) * 0.03 * sway;
      const eat = snapshot.eating > 0 ? Math.sin(snapshot.time * 30) * 0.03 + 0.12 : 0;
      const swingAngle = Math.sin(this.swing * Math.PI) ;
      const camOffsetY = snapshot.player.hurtTicks > 0 ? Math.sin(snapshot.player.hurtTicks * 0.9) * 0.01 : 0;
      this.camera.position.set(eye.x, eye.y + Math.abs(Math.cos(this.bob)) * 0.025 * Math.min(1, speed / TUNING.walkSpeed) * sway + camOffsetY, eye.z);
      this.camera.rotation.set(this.pitch, this.yaw, snapshot.player.hurtTicks > 0 ? Math.sin(snapshot.player.hurtTicks * 0.8) * 0.015 : 0);
      if (snapshot.phase === "title") {
        // Title panorama: a slow orbit above the spawn.
        const orbit = (this.testMode ? 0 : performance.now() / 1000) * 0.06;
        const height = (this.world?.heightAt(Math.floor(snapshot.spawn.x), Math.floor(snapshot.spawn.z)) ?? snapshot.spawn.y) + 10;
        this.camera.position.set(snapshot.spawn.x + Math.sin(orbit) * 6, height, snapshot.spawn.z + Math.cos(orbit) * 6);
        this.camera.rotation.set(-0.28, orbit + Math.PI, 0);
      }
      if (snapshot.thirdPerson) {
        const back = 4;
        const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
        let distance = back;
        if (this.world !== null) {
          // Probe from just behind the head so the player's own head block never counts as a wall.
          const start = { x: eye.x - dir.x * 0.4, y: eye.y - dir.y * 0.4, z: eye.z - dir.z * 0.4 };
          const hit = this.world.raycast(start, { x: -dir.x, y: -dir.y, z: -dir.z }, back - 0.4);
          if (hit !== null) distance = Math.max(0.8, hit.distance + 0.4 - 0.35);
        }
        this.camera.position.set(eye.x - dir.x * distance, eye.y - dir.y * distance, eye.z - dir.z * distance);
        if (snapshot.perspective === 2) {
          // Front view: mirror the probe forward and turn the camera back toward the player.
          let front = back;
          if (this.world !== null) { const start = { x: eye.x + dir.x * 0.4, y: eye.y + dir.y * 0.4, z: eye.z + dir.z * 0.4 }; const hit = this.world.raycast(start, dir, back - 0.4); if (hit !== null) front = Math.max(0.8, hit.distance + 0.4 - 0.35); }
          this.camera.position.set(eye.x + dir.x * front, eye.y + dir.y * front, eye.z + dir.z * front);
          this.camera.rotation.set(-this.pitch, this.yaw + Math.PI, 0);
        }
      }
      // The sky is a small box drawn round the camera itself: left at the wayfarer's eye, a third-person or title camera would stand outside it.
      this.skyDome.position.copy(this.camera.position);
      this.handBlock.position.set(0.56 + bobX, -0.52 + bobY - swingAngle * 0.35 - eat, -0.9 - swingAngle * 0.1);
      this.handBlock.rotation.set(0.1 - swingAngle * 0.9, -0.6 - swingAngle * 0.4, 0.05);
      // A drawn bow comes up toward the eye line and tips upright.
      const draw = snapshot.bowDraw;
      this.handItem.position.set(0.62 + bobX - draw * 0.27, -0.5 + bobY - swingAngle * 0.3 - eat + draw * 0.2, -0.95 - swingAngle * 0.15 + draw * 0.14);
      this.handItem.rotation.set(-0.25 - swingAngle * 1.2 + draw * 0.2, -0.45 - swingAngle * 0.5 + draw * 0.3, 0.35 - draw * 0.5);
      this.handArm.position.set(0.72 + bobX, -0.78 + bobY - swingAngle * 0.35, -0.8 - swingAngle * 0.2);
      this.handArm.rotation.set(-0.75 - swingAngle * 1.1, -0.2 - swingAngle * 0.4, 0.35);
      // A raised buckler comes across in front of the body, face on, and fills the low middle of the view.
      this.guard = this.testMode ? (snapshot.guarding ? 1 : 0) : this.guard + ((snapshot.guarding ? 1 : 0) - this.guard) * 0.3;
      if (this.guard > 0.001) {
        const g = this.guard;
        this.handItem.position.lerp(this.guardPose, g);
        this.handItem.rotation.set(this.handItem.rotation.x * (1 - g) - 0.08 * g, this.handItem.rotation.y * (1 - g) + 0.18 * g, this.handItem.rotation.z * (1 - g));
        this.handArm.position.x -= g * 0.3;
        this.handArm.position.y += g * 0.12;
      }
      // A spread driftwing is held overhead: the item swings up across the top of the view and the arm follows it.
      this.glide = this.testMode ? (snapshot.gliding ? 1 : 0) : this.glide + ((snapshot.gliding ? 1 : 0) - this.glide) * 0.18;
      if (this.glide > 0.001) {
        const g = this.glide;
        this.handItem.position.lerp(this.glidePose, g);
        this.handItem.rotation.set(this.handItem.rotation.x + (-0.55 - this.handItem.rotation.x) * g, this.handItem.rotation.y * (1 - g), this.handItem.rotation.z * (1 - g));
        this.handItem.scale.setScalar(1 + g * 1.7);
        this.handArm.position.y += g * 0.5;
        this.handArm.rotation.x += g * 1.3;
      } else this.handItem.scale.setScalar(1 + this.guard * 0.3);
      this.poseLine(snapshot);
      // The hand is put down while squinting: at that narrowness it would fill the view.
      this.handVisible = snapshot.phase === "playing" && !snapshot.thirdPerson && !snapshot.hudHidden && this.fov > this.baseFov * 0.7;
      // A light in the hand lights the way: as bright as it would be set down, a little shy of that so setting it down is still worth doing.
      const lampTarget = snapshot.phase === "title" ? 0 : carriedLight(this.handKey);
      this.carriedLight += (lampTarget - this.carriedLight) * (this.testMode ? 1 : 0.2);
      this.lightUniforms.carried.value.set(snapshot.player.position.x, snapshot.player.position.y + 1.3, snapshot.player.position.z, this.carriedLight < 0.01 ? 0 : this.carriedLight);
      const brightness = this.brightnessAt(eye.x, eye.y, eye.z);
      (this.handMaterial.uniforms["brightness"]!.value as THREE.Color).setScalar(brightness);
      // Drift silk carries a little light of its own.
      (this.handItemMaterial.uniforms["brightness"]!.value as THREE.Color).setScalar(this.handKey === "driftwing" ? Math.max(brightness, 0.8) : brightness);
      this.handArmMaterial.color.setScalar(brightness);
      this.mobs.sync(snapshot.mobs, snapshot.time, (x, y, z) => this.brightnessAt(x, y, z));
      if (this.testMode || snapshot.time - this.smokeAt >= SMOKE_EVERY || snapshot.time < this.smokeAt) {
        this.smokeAt = snapshot.time;
        // Smoke takes the light it rises through: pale by day, a dim smudge by night.
        const grey = Math.round(255 * (0.2 + 0.5 * this.dayLight));
        let smoking = 0;
        for (const entry of this.chunks.values()) for (const fire of entry.fires) {
          if (Math.abs(fire.x - eye.x) > SMOKE_REACH || Math.abs(fire.z - eye.z) > SMOKE_REACH) continue;
          smoking += 1;
          // Under a roof only a wisp gets away before it is lost against the ceiling.
          if (!this.testMode) this.smoke.emit(1, { position: { x: fire.x, y: fire.y, z: fire.z }, color: (grey << 16) | (grey << 8) | Math.min(255, grey + 6), seed: (this.frameCount * 11 + Math.floor(fire.x) * 17 + Math.floor(fire.z) * 29) >>> 0, ...(fire.open ? {} : { lifetimeMs: [700, 1100] as const }) });
        }
        this.smoking = smoking;
      }
      if (this.world !== null && underwater && snapshot.phase === "playing" && (snapshot.time - this.breathAt >= BREATH_EVERY || snapshot.time < this.breathAt)) {
        this.breathAt = snapshot.time;
        this.breaths += 1;
        // A breath goes up from the mouth, and each bubble lives only as long as there is water over it.
        const ahead = 0.8; const mouthX = eye.x - Math.sin(snapshot.player.yaw) * ahead; const mouthZ = eye.z - Math.cos(snapshot.player.yaw) * ahead;
        let over = 0;
        while (over < 12 && this.world.definition(Math.floor(mouthX), Math.floor(eye.y) + over + 1, Math.floor(mouthZ)).fluid === "water") over += 1;
        const reach = Math.max(250, ((over + 1 - (eye.y - Math.floor(eye.y))) / BUBBLE_RISE) * 1000);
        const light = Math.round(255 * Math.min(1, 0.35 + this.brightnessAt(eye.x, eye.y, eye.z)));
        if (!this.testMode) this.bubbles.emit(3 + (this.breaths % 3), { position: { x: mouthX, y: eye.y - 0.32, z: mouthZ }, color: (Math.round(light * 0.84) << 16) | (Math.round(light * 0.96) << 8) | light, seed: (this.breaths * 2654435761) >>> 0, lifetimeMs: [Math.min(900, reach * 0.7), Math.min(1500, reach)] as const });
      }
      if (this.world !== null && (snapshot.time - this.shedAt >= SHED_EVERY || snapshot.time < this.shedAt)) {
        this.shedAt = snapshot.time;
        // Now and then a leaf with air under it lets go. A couple of columns round the eye are looked down each time, so a wood sheds steadily and a lone tree seldom.
        for (let attempt = 0; attempt < SHED_TRIES; attempt += 1) {
          const x = Math.floor(eye.x + (this.shedRoll() - 0.5) * 2 * SHED_REACH); const z = Math.floor(eye.z + (this.shedRoll() - 0.5) * 2 * SHED_REACH);
          let y = Math.min(HEIGHT - 1, Math.floor(eye.y) + 12); const floor = Math.max(1, Math.floor(eye.y) - 12);
          let colour: number | null = null;
          for (; y >= floor; y -= 1) { colour = this.leafColour(this.world.get(x, y, z)); if (colour !== null && this.world.get(x, y - 1, z) === AIR) break; colour = null; }
          if (colour === null) continue;
          this.shed += 1;
          // It takes the light of the air it drops into, as the crown over it does.
          const light = Math.min(1, this.brightnessAt(x + 0.5, y - 0.5, z + 0.5));
          const r = Math.round(((colour >> 16) & 255) * light); const g = Math.round(((colour >> 8) & 255) * light); const b = Math.round((colour & 255) * light);
          if (!this.testMode) this.leafFall.emit(1, { position: { x: x + 0.5, y: y - 0.06, z: z + 0.5 }, color: (r << 16) | (g << 8) | b, seed: (this.shedSeed ^ (x * 73856093) ^ (z * 19349663)) >>> 0 });
        }
      }
      if (!this.testMode && this.frameCount % 3 === 0) {
        for (const entry of this.chunks.values()) for (const torch of entry.torches) {
          if (Math.abs(torch.x - eye.x) > 24 || Math.abs(torch.z - eye.z) > 24) continue;
          this.flames.emit(1, { position: { x: torch.x, y: torch.y, z: torch.z }, color: (this.frameCount % 6 === 0) ? 0xffd14a : 0x555555, seed: (this.frameCount * 7 + Math.floor(torch.x) * 13 + Math.floor(torch.z) * 31) >>> 0 });
        }
      }
      this.mobs.setPlayerModel(snapshot.thirdPerson && snapshot.phase !== "title" ? { position: snapshot.player.position, yaw: snapshot.player.yaw, pitch: snapshot.player.pitch, walkPhase: snapshot.player.walkPhase, swing: this.swing, sneaking: snapshot.player.sneaking, hurtTicks: snapshot.player.hurtTicks, seatYaw: snapshot.mount !== null ? snapshot.mobs.find((mob) => mob.id === snapshot.mount)?.yaw ?? null : snapshot.aboard !== null ? this.trundleSeatYaw(snapshot) : snapshot.riding === null ? null : snapshot.skiffs.find((skiff) => skiff.id === snapshot.riding)?.yaw ?? null, astride: snapshot.mount !== null, armor: snapshot.armor.map((slot) => armorOf(slot?.key)?.material ?? null) } : null);
      this.highlight.visible = this.highlight.visible && snapshot.phase === "playing";
    }
    this.frameCount += 1;
    // A page under test is stepped a frame at a time and looked at rarely, and a software rasteriser spends far
    // longer on the picture than the game does on the step: there the scene is brought up to date every frame but
    // drawn only when something looks — `flush`, which asking whether the page is fit to be shot calls, as do its
    // idle moments. What `inspect` reports is the scene as presented; only its draw calls and texture count wait on a draw.
    if (this.testMode) this.drawOwed = true;
    else this.draw();
  }

  private draw(): void {
    this.drawOwed = false;
    this.renderer.info.reset();
    this.renderShadows();
    this.renderer.render(this.scene, this.camera);
    if (this.handVisible) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.handScene, this.handCamera);
      this.renderer.autoClear = true;
    }
    this.drawCalls = this.renderer.info.render.calls;
    this.ready = true;
  }

  resize(width = innerWidth, height = innerHeight): void {
    if (this.isDisposed) return;
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.handCamera.aspect = this.width / this.height;
    this.handCamera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  inspect(): CraftlandsRendererInspection {
    let objects = 0;
    let meshes = 0;
    let triangles = 0;
    this.scene.traverse((object) => {
      objects += 1;
      if (object instanceof THREE.Mesh) {
        meshes += 1;
        const geometry = object.geometry as THREE.BufferGeometry;
        const instances = object instanceof THREE.InstancedMesh ? object.count : 1;
        triangles += instances * (geometry.index === null ? Math.floor((geometry.attributes["position"]?.count ?? 0) / 3) : Math.floor(geometry.index.count / 3));
      }
    });
    const particles = this.debris.inspect();
    return Object.freeze({
      backend: "three-webgl",
      disposed: this.isDisposed,
      frames: this.frameCount,
      drawCalls: this.drawCalls,
      sceneObjects: objects,
      meshes,
      triangles,
      textures: this.renderer.info.memory.textures,
      estimatedTextureBytes: ATLAS_WIDTH * ATLAS_HEIGHT * 4,
      shadowMapSize: SHADOW_SIZE,
      precipitation: this.precipitation.visible ? Number(this.precipitationMaterial.uniforms["amount"]!.value) : 0,
      overcast: this.overcast,
      flash: this.flash,
      bolt: this.boltLive,
      rainbow: this.rainbow,
      viewBob: this.viewBob,
      cameraY: this.camera.position.y,
      motes: this.motes.visible,
      aurora: this.aurora,
      longView: this.longViewLive,
      farTiles: this.far?.tiles ?? 0,
      farPending: this.far?.pending ?? 0,
      farTriangles: this.far?.triangles ?? 0,
      farMarks: this.far?.marks ?? 0,
      farRemembered: this.far?.remembered ?? 0,
      farBuilds: this.far?.builds ?? 0,
      farBeacons: this.far?.beacons ?? 0,
      farGlows: this.far?.glows ?? 0,
      cloudShadow: this.lightUniforms.cloudShadow.value.x,
      smoking: this.smoking,
      sparks: this.sparksEmitted,
      breaths: this.breaths,
      hangings: this.hangings.size,
      moths: Object.freeze({ lamps: this.moths?.lamps ?? 0, count: this.moths?.count ?? 0, strength: this.moths?.strength ?? 0 }),
      flits: Object.freeze({ flowers: this.flits?.flowers ?? 0, count: this.flits?.count ?? 0, strength: this.flits?.strength ?? 0 }),
      hummers: Object.freeze({ skeps: this.hummers?.skeps ?? 0, count: this.hummers?.count ?? 0, strength: this.hummers?.strength ?? 0, nearest: this.nearestSkep }),
      burstGlow: this.burstGlow,
      skeins: Object.freeze({ flocks: this.skeins?.flocks ?? 0, birds: this.skeins?.birds ?? 0, strength: this.skeins?.strength ?? 0 }),
      wetFaces: [...this.chunks.values()].reduce((sum, entry) => sum + entry.wet, 0),
      leavesShed: this.shed,
      fogFar: this.lightUniforms.fogFar.value,
      mist: this.mist,
      carriedLight: this.lightUniforms.carried.value.w,
      halos: [...this.chunks.values()].reduce((sum, entry) => sum + entry.haloCount, 0),
      fireflies: this.motes.visible && this.fireflies > 0.02 ? this.fireflies : 0,
      shadows: this.shadowsEnabled,
      chunks: this.chunks.size,
      chunkRebuilds: this.chunkRebuilds,
      dirtyChunks: this.dirty.size + this.meshing.size,
      meshWorkers: this.pool !== null,
      workerMeshes: this.workerMeshes,
      renderDistance: this.renderDistance,
      particles: Object.freeze({ active: particles.activeParticleCount, emitted: particles.emittedParticleCount, capacity: particles.capacity }),
      mobModels: this.mobs.inspect().models,
      itemEntities: this.items.size,
      width: this.width,
      height: this.height,
      fov: this.camera.fov,
      daylight: this.daylight,
      hand: Object.freeze({ visible: this.handVisible, key: this.handKey }),
      stars: Object.freeze({ visible: this.starOpacity > 0.02 && !(this.snapshot?.player.eyeInWater ?? false), opacity: this.starOpacity }),
      thirdPerson: this.snapshot?.thirdPerson ?? false,
    });
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const entry of this.chunks.values()) this.dropChunk(entry);
    this.chunks.clear();
    this.dirty.clear();
    this.far?.dispose();
    this.far = null;
    this.skeins?.dispose();
    this.skeins = null;
    this.hummers?.dispose();
    this.hummers = null;
    this.moths?.dispose();
    this.moths = null;
    this.flits?.dispose();
    this.flits = null;
    this.coverTexture.dispose();
    this.puff.dispose();
    this.speck.dispose();
    this.ring.dispose();
    this.pool?.dispose();
    this.pool = null;
    this.meshing.clear();
    for (const entry of this.items.values()) this.dropItem(entry);
    this.items.clear();
    for (const mesh of this.quills.values()) this.scene.remove(mesh);
    for (const entry of this.skiffs.values()) { this.scene.remove(entry.group); entry.material.dispose(); }
    this.skiffs.clear();
    for (const entry of this.trundles.values()) { this.scene.remove(entry.group); entry.material.dispose(); }
    this.trundles.clear();
    for (const key of [...this.shelves.keys()]) this.dropShelf(key);
    for (const entry of this.kegs.values()) { this.scene.remove(entry.mesh); entry.material.dispose(); }
    this.kegs.clear();
    for (const entry of this.boulders.values()) { this.scene.remove(entry.mesh); entry.material.dispose(); }
    for (const key of [...this.signs.keys()]) this.dropSign(key);
    for (const key of [...this.hangings.keys()]) this.dropHanging(key);
    for (const key of [...this.cookfires.keys()]) this.dropCookfire(key);
    this.cookfireMaterial?.dispose();
    this.boulders.clear();
    this.quills.clear();
    for (const mesh of this.orbs.values()) this.scene.remove(mesh);
    this.orbs.clear();
    this.mobs.dispose();
    this.shadowTarget.depthTexture?.dispose();
    this.shadowTarget.dispose();
    this.heightMap.dispose();
    for (const geometry of new Set(this.geometries)) geometry.dispose();
    for (const material of new Set(this.materials)) material.dispose();
    this.atlas.dispose();
    this.renderer.dispose();
    this.scene.clear();
    this.handScene.clear();
    this.ready = false;
  }
}

export function createCraftlandsRenderer(canvas: HTMLCanvasElement, testMode = false): CraftlandsRenderer {
  return new Renderer(canvas, testMode);
}

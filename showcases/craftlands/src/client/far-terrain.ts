/**
 * The long view: the lie of the land beyond the chunks that are loaded, drawn from the terrain generator's survey
 * alone as coarse flat-topped cells (four blocks square near to, eight further off) in the colours the real ground
 * will have when the wayfarer gets there. Nothing here is world state: it is a picture of what generation will make.
 */
import * as THREE from "three";
import { hash2 } from "../shared/noise.js";
import { BIOME, BIOME_FOLIAGE, BIOME_GRASS, SEA_LEVEL, realmAt } from "../shared/terrain.js";

/** Blocks along the side of one far tile. */
export const FAR_TILE = 128;
/** Cell size near the eye and further off. */
const NEAR_STEP = 4;
const FAR_STEP = 8;
/** Where still water lies, as the mesher draws it. */
const WATER_TOP = SEA_LEVEL + 0.875;

/** The fourth byte of a vertex's tint says what it is: land, water, or something that gives its own light. */
const SELF_LIT = 100;
/** The colour of a flame seen from afar, and the bytes a skyline keeps for each cell. */
const BEACON_LIGHT: Rgb = [1, 0.82, 0.48];
const STRIDE = 5;
/** How many rings of tiles round the eye's own are drawn in the Gloam. */
const GLOAM_RINGS = 4;

type Rgb = readonly [number, number, number];

/** The mean colour of each kind of ground, read off the block atlas so the far land matches the near. */
export interface FarPalette {
  /** Turf and broadleaf crowns take their biome's tint on some pixels and not on others: the two parts, each already weighted by its share of the tile. */
  readonly grass: Readonly<{ tinted: Rgb; plain: Rgb }>;
  readonly leaves: Readonly<{ tinted: Rgb; plain: Rgb }>;
  readonly birch: Rgb;
  readonly pine: Rgb;
  readonly sand: Rgb;
  readonly stone: Rgb;
  readonly snow: Rgb;
  readonly dirt: Rgb;
  readonly water: Rgb;
  /** What landmarks are built of. */
  readonly masonry: Rgb;
  readonly thatch: Rgb;
  readonly planks: Rgb;
  readonly sandstone: Rgb;
  /** The Gloam's own stuff: turf, the rock under it, glowbough crowns, its masonry and a lodestar's light. */
  readonly gloamTurf: Rgb;
  readonly duskstone: Rgb;
  readonly glowbough: Rgb;
  readonly duskBricks: Rgb;
  readonly lodestar: Rgb;
}

/** What a block looks like from afar: the kind of thing it is, and its colour where the kind does not settle that. */
export interface FarStuff { readonly kind: "grass" | "snow" | "water" | "oak" | "pine" | "birch" | "other"; readonly colour: Rgb; readonly leaf: boolean; readonly thin: boolean; }

/** What the world remembers of chunks that have been changed, for the long view to draw in place of the survey. */
export interface FarMemory {
  /** A changed chunk's skyline: sixteen four-block cells of [ground height, ground id, top height, top id, beacon height], or nothing if the chunk is as generated. */
  skyline(cx: number, cz: number): Uint8Array | undefined;
  describe(id: number): FarStuff;
}

/** A landmark that stands tall enough to be made out from afar: where it stands, and what kind it is. */
export interface FarMark { readonly kind: "tower" | "hamlet" | "shrine" | "hut" | "spire" | "camp" | "delving"; readonly x: number; readonly y: number; readonly z: number; readonly salt: number; }

export interface FarTerrain {
  /** Moves the long view to stand round the eye, building tiles for at most `budgetMs` of this frame. */
  update(eyeX: number, eyeZ: number, budgetMs: number): void;
  /** Drops every tile: the world under them has changed. */
  clear(): void;
  /** The land round this column is remembered differently now: its tile is drawn again. */
  invalidate(x: number, z: number): void;
  /** Cells drawn from memory in the tiles as built, and how many of those carry something built. */
  readonly remembered: number;
  readonly builds: number;
  /** Lights left burning in the open that the tiles show as points of light. */
  readonly beacons: number;
  /** Every far light that glows by night: those beacons, hamlet and camp fires, headframe lanterns, lodestars. */
  readonly glows: number;
  setVisible(visible: boolean): void;
  readonly tiles: number;
  readonly pending: number;
  readonly triangles: number;
  /** Landmarks standing in the tiles as built. */
  readonly marks: number;
  dispose(): void;
}

interface Tile { readonly mesh: THREE.Mesh | null; readonly step: number; readonly triangles: number; readonly marks: number; readonly remembered: number; readonly builds: number; readonly beacons: number; readonly glow: THREE.Mesh | null; readonly glows: number; }

/** A far light's glow: how wide it spreads (blocks), and the colours of flame and of a lodestar. */
const GLOW_REACH = 7;
const FLAME_GLOW: Rgb = [1, 0.62, 0.26];
const STAR_GLOW: Rgb = [1, 0.74, 0.36];

const unpack = (hex: number): Rgb => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const GRASS_TINTS = BIOME_GRASS.map(unpack);
const FOLIAGE_TINTS = BIOME_FOLIAGE.map(unpack);
/** How thickly each biome is wooded, as the generator sows it. */
/** How far in from its cell's edge a far crown stands, as a share of the cell: pines are narrower than broadleaves. And the share of the cell that leaves covered. */
const PINE_INSET = 0.15;
const BROAD_INSET = 0.07;
const PINE_FILL = (1 - 2 * PINE_INSET) ** 2;
const BROAD_FILL = (1 - 2 * BROAD_INSET) ** 2;
const WOODED: readonly number[] = [0, 0, 0.004, 0.055, 0.05, 0, 0.022, 0.012, 0, 0, 0.014];

export function createFarTerrain(scene: THREE.Scene, material: THREE.Material, survey: (x: number, z: number) => number, seed: number, palette: FarPalette, radius: number, marksIn: (x0: number, z0: number, x1: number, z1: number) => readonly FarMark[] = () => [], memory: FarMemory | null = null, isles: ((x: number, z: number, deck: 0 | 1) => number) | null = null, glowMaterial: THREE.Material | null = null): FarTerrain {
  const tiles = new Map<string, Tile>();
  let queue: { tx: number; tz: number; step: number }[] = [];
  /** Tiles on show that are known to be out of date. */
  const dirty = new Set<string>();
  let centreX = Number.NaN;
  let centreZ = Number.NaN;
  let visible = true;
  let triangles = 0;
  let marks = 0;
  let remembered = 0;
  let builds = 0;
  let beacons = 0;
  let glows = 0;
  let disposed = false;

  /** The glows of a tile's far lights, as eye-facing cards for the halo shader: [x, y, z, r, g, b, reach, flicker] each, in world blocks. */
  const toGlow = (lights: readonly number[]): THREE.Mesh | null => {
    const count = lights.length / 8;
    if (count === 0 || glowMaterial === null) return null;
    const positions = new Float32Array(count * 12); const corners = new Float32Array(count * 8); const params = new Float32Array(count * 16); const tints = new Float32Array(count * 12);
    const indices = new Uint16Array(count * 6);
    for (let light = 0; light < count; light += 1) {
      for (let corner = 0; corner < 4; corner += 1) {
        const v = light * 4 + corner;
        positions[v * 3] = lights[light * 8]!; positions[v * 3 + 1] = lights[light * 8 + 1]!; positions[v * 3 + 2] = lights[light * 8 + 2]!;
        corners[v * 2] = corner === 0 || corner === 3 ? -1 : 1; corners[v * 2 + 1] = corner < 2 ? -1 : 1;
        // Reach, open to the sky (so no glow by day), flicker, power.
        params[v * 4] = lights[light * 8 + 6]!; params[v * 4 + 1] = 1; params[v * 4 + 2] = lights[light * 8 + 7]!; params[v * 4 + 3] = 1.5;
        tints[v * 3] = lights[light * 8 + 3]!; tints[v * 3 + 1] = lights[light * 8 + 4]!; tints[v * 3 + 2] = lights[light * 8 + 5]!;
      }
      indices.set([light * 4, light * 4 + 1, light * 4 + 2, light * 4, light * 4 + 2, light * 4 + 3], light * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("corner", new THREE.BufferAttribute(corners, 2));
    geometry.setAttribute("halo", new THREE.BufferAttribute(params, 4));
    geometry.setAttribute("tint", new THREE.BufferAttribute(tints, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    geometry.boundingSphere!.radius += GLOW_REACH + 2;
    const mesh = new THREE.Mesh(geometry, glowMaterial);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 11;
    mesh.visible = visible;
    scene.add(mesh);
    return mesh;
  };

  const drop = (key: string): void => {
    const tile = tiles.get(key);
    if (tile === undefined) return;
    if (tile.mesh !== null) { scene.remove(tile.mesh); tile.mesh.geometry.dispose(); }
    if (tile.glow !== null) { scene.remove(tile.glow); tile.glow.geometry.dispose(); }
    glows -= tile.glows;
    triangles -= tile.triangles;
    marks -= tile.marks;
    remembered -= tile.remembered;
    builds -= tile.builds;
    beacons -= tile.beacons;
    tiles.delete(key);
  };

  const toMesh = (positions: number[], normals: number[], tints: number[], indices: number[], x0: number, z0: number): THREE.Mesh => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(normals), 3));
    geometry.setAttribute("tint", new THREE.BufferAttribute(new Uint8Array(tints), 4, true));
    geometry.setIndex(new THREE.BufferAttribute(positions.length / 3 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x0, 0, z0);
    mesh.updateMatrixWorld();
    mesh.matrixAutoUpdate = false;
    mesh.visible = visible;
    scene.add(mesh);
    return mesh;
  };

  /**
   * A tile of the Gloam: each of its two decks of isles as slabs hanging in the air — turf on top, rock down the
   * sides and underneath — with glowbough crowns standing on them, lit by their own light.
   */
  const buildGloam = (tx: number, tz: number, step: number, survey: (x: number, z: number, deck: 0 | 1) => number): Tile => {
    const n = FAR_TILE / step;
    const side = n + 2;
    const x0 = tx * FAR_TILE;
    const z0 = tz * FAR_TILE;
    const positions: number[] = [];
    const normals: number[] = [];
    const tints: number[] = [];
    const indices: number[] = [];
    const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, colour: Rgb, kind: number): void => {
      const base = positions.length / 3;
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (let corner = 0; corner < 4; corner += 1) { normals.push(nx, ny, nz); tints.push(Math.round(Math.min(1, colour[0]) * 255), Math.round(Math.min(1, colour[1]) * 255), Math.round(Math.min(1, colour[2]) * 255), kind); }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const box = (ax: number, az: number, bx: number, bz: number, low: number, high: number, top: Rgb, flank: Rgb, kind: number): void => {
      quad(ax, high, az, ax, high, bz, bx, high, bz, bx, high, az, 0, 1, 0, top, kind);
      quad(ax, low, bz, ax, low, az, bx, low, az, bx, low, bz, 0, -1, 0, flank, kind);
      quad(ax, high, az, ax, low, az, ax, low, bz, ax, high, bz, -1, 0, 0, flank, kind);
      quad(bx, high, bz, bx, low, bz, bx, low, az, bx, high, az, 1, 0, 0, flank, kind);
      quad(bx, high, az, bx, low, az, ax, low, az, ax, high, az, 0, 0, -1, flank, kind);
      quad(ax, high, bz, ax, low, bz, bx, low, bz, bx, high, bz, 0, 0, 1, flank, kind);
    };
    const rock = palette.duskstone;
    const under: Rgb = [rock[0] * 0.8, rock[1] * 0.8, rock[2] * 0.8];
    const glow = palette.glowbough;
    const glowSide: Rgb = [glow[0] * 0.85, glow[1] * 0.85, glow[2] * 0.85];
    const crownChance = 1 - Math.pow(1 - 0.005, step * step);
    const tops = new Float32Array(side * side);
    const bottoms = new Float32Array(side * side);
    for (const deck of [0, 1] as const) {
      for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
        const packed = survey(x0 + (i - 1) * step + (step >> 1), z0 + (j - 1) * step + (step >> 1), deck);
        const index = j * side + i;
        if (packed < 0) { tops[index] = -1; bottoms[index] = -1; continue; }
        tops[index] = (packed >> 9) + 1;
        // Keels are cut to a coarse measure: from afar the underside is a few broad steps, not a stair to every cell.
        bottoms[index] = Math.min((packed >> 9) - 1, Math.round(((packed >> 1) & 255) / 4) * 4);
        // The low bit says whether the column stands far enough in for a glowbough; it rides along in the fraction.
        if ((packed & 1) === 1) tops[index] += 0.001;
      }
      for (let j = 1; j <= n; j += 1) for (let i = 1; i <= n; i += 1) {
        const index = j * side + i;
        const top = Math.floor(tops[index]!);
        if (top < 0) continue;
        const bottom = bottoms[index]!;
        const lx = (i - 1) * step; const lz = (j - 1) * step;
        // Turf and underside are each drawn a run at a time: one quad for as many cells along the row as share a level.
        if (i === 1 || Math.floor(tops[index - 1]!) !== top) {
          let run = 1;
          while (i + run <= n && Math.floor(tops[index + run]!) === top) run += 1;
          quad(lx, top, lz, lx, top, lz + step, lx + run * step, top, lz + step, lx + run * step, top, lz, 0, 1, 0, palette.gloamTurf, 0);
        }
        if (i === 1 || tops[index - 1]! < 0 || bottoms[index - 1] !== bottom) {
          let run = 1;
          while (i + run <= n && tops[index + run]! >= 0 && bottoms[index + run] === bottom) run += 1;
          quad(lx, bottom, lz + step, lx, bottom, lz, lx + run * step, bottom, lz, lx + run * step, bottom, lz + step, 0, -1, 0, under, 0);
        }
        // A flank wherever the neighbour is open air, stands lower, or hangs less deep.
        const flank = (other: number, wall: (high: number, low: number) => void): void => {
          const otherTop = Math.floor(tops[other]!);
          if (otherTop < 0) { wall(top, bottom); return; }
          if (otherTop < top) wall(top, Math.max(otherTop, bottom));
          const otherBottom = bottoms[other]!;
          if (otherBottom > bottom) wall(Math.min(otherBottom, top), bottom);
        };
        flank(index - 1, (high, low) => quad(lx, high, lz, lx, low, lz, lx, low, lz + step, lx, high, lz + step, -1, 0, 0, rock, 0));
        flank(index + 1, (high, low) => quad(lx + step, high, lz + step, lx + step, low, lz + step, lx + step, low, lz, lx + step, high, lz, 1, 0, 0, rock, 0));
        flank(index - side, (high, low) => quad(lx + step, high, lz, lx + step, low, lz, lx, low, lz, lx, high, lz, 0, 0, -1, rock, 0));
        flank(index + side, (high, low) => quad(lx, high, lz + step, lx, low, lz + step, lx + step, low, lz + step, lx + step, high, lz + step, 0, 0, 1, rock, 0));
        if (tops[index]! - top > 0.0005 && hash2(Math.floor((x0 + lx) / step) + deck * 977, Math.floor((z0 + lz) / step), seed + 821) < crownChance) {
          const inset = step * 0.14;
          const low = top + 3.5; const tall = 3 + Math.floor(hash2(Math.floor((x0 + lx) / step), Math.floor((z0 + lz) / step) + deck * 977, seed + 822) * 2);
          box(lx + inset, lz + inset, lx + step - inset, lz + step - inset, low, low + tall, glow, glowSide, SELF_LIT);
        }
      }
    }
    const standing = marksIn(x0, z0, x0 + FAR_TILE, z0 + FAR_TILE);
    const lights: number[] = [];
    for (const mark of standing) {
      if (mark.kind !== "spire") continue;
      const cx = mark.x - x0; const cz = mark.z - z0; const top = mark.y + 14 + (mark.salt % 5);
      box(cx - 1, cz - 1, cx + 2, cz + 2, mark.y, top, palette.duskBricks, palette.duskBricks, 0);
      box(cx - 0.5, cz - 0.5, cx + 1.5, cz + 1.5, top, top + 2, palette.lodestar, palette.lodestar, SELF_LIT);
      lights.push(mark.x + 0.5, top + 1, mark.z + 0.5, STAR_GLOW[0], STAR_GLOW[1], STAR_GLOW[2], GLOW_REACH * 1.3, 0.02);
    }
    const halo = toGlow(lights);
    if (indices.length === 0) return { mesh: null, step, triangles: 0, marks: standing.length, remembered: 0, builds: 0, beacons: 0, glow: halo, glows: lights.length / 8 };
    return { mesh: toMesh(positions, normals, tints, indices, x0, z0), step, triangles: indices.length / 3, marks: standing.length, remembered: 0, builds: 0, beacons: 0, glow: halo, glows: lights.length / 8 };
  };

  /** One tile's cells as geometry: a top to each cell (runs of open water drawn as one), and a wall wherever a neighbour stands lower. */
  const build = (tx: number, tz: number, step: number): Tile => {
    const n = FAR_TILE / step;
    const side = n + 2;
    const x0 = tx * FAR_TILE;
    const z0 = tz * FAR_TILE;
    if (isles !== null && realmAt(z0) === "gloam") return buildGloam(tx, tz, step, isles);
    // Tops and kinds for the tile's cells and one cell beyond each edge.
    const tops = new Float32Array(side * side);
    const kinds = new Uint8Array(side * side);
    const colours = new Float32Array(side * side * 3);
    const walls = new Float32Array(side * side * 3);
    // A wooded cell carries a crown over its ground: how tall, how far in from the cell's edge, and its colour.
    const crowns = new Float32Array(side * side * 6);
    let tileRemembered = 0;
    let tileBuilds = 0;
    let tileBeacons = 0;
    const grassOf = (biome: number): Rgb => { const tint = GRASS_TINTS[biome] ?? GRASS_TINTS[BIOME.plains]!; const { tinted, plain } = palette.grass; return [tinted[0] * tint[0] + plain[0], tinted[1] * tint[1] + plain[1], tinted[2] * tint[2] + plain[2]]; };
    const leavesOf = (biome: number): Rgb => { const tint = FOLIAGE_TINTS[biome] ?? FOLIAGE_TINTS[BIOME.plains]!; const { tinted, plain } = palette.leaves; return [tinted[0] * tint[0] + plain[0], tinted[1] * tint[1] + plain[1], tinted[2] * tint[2] + plain[2]]; };
    // The side of a rise of turf or snow: soil for the most part, with the fringe its top hangs over it. Real slopes are steps a block high, each with that fringe.
    const bank = (top: Rgb): Rgb => [palette.dirt[0] * 0.68 + top[0] * 0.32, palette.dirt[1] * 0.68 + top[1] * 0.32, palette.dirt[2] * 0.68 + top[2] * 0.32];
    const colourOf = (stuff: FarStuff, biome: number): Rgb => stuff.kind === "grass" ? grassOf(biome) : stuff.kind === "snow" ? palette.snow : stuff.kind === "water" ? palette.water : stuff.kind === "oak" ? leavesOf(biome) : stuff.kind === "pine" ? palette.pine : stuff.kind === "birch" ? palette.birch : stuff.colour;
    let heldCx = Number.NaN; let heldCz = Number.NaN; let held: Uint8Array | undefined;
    /** Lights left burning in the open, as [cell i, cell j, height] triples. */
    const beacons: number[] = [];
    // How likely a cell is to carry a crown: the share of the ground that the biome's trees really shade (each trunk spreads a
    // crown over twenty-odd columns), made up for the part of its cell a far crown leaves bare.
    const canopyChance = (biome: number): number => { const pine = biome === BIOME.snowy || biome === BIOME.mountains; return Math.min(0.96, (1 - Math.exp(-(WOODED[biome] ?? 0) * (pine ? 21 : 25))) / (pine ? PINE_FILL : BROAD_FILL)); };
    let land = false;
    for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
      const x = x0 + (i - 1) * step + (step >> 1);
      const z = z0 + (j - 1) * step + (step >> 1);
      const packed = survey(x, z);
      const height = packed >> 4;
      const biome = packed & 15;
      const index = j * side + i;
      if (memory !== null) {
        const cx = x >> 4; const cz = z >> 4;
        if (cx !== heldCx || cz !== heldCz) { heldCx = cx; heldCz = cz; held = memory.skyline(cx, cz); }
        if (held !== undefined) {
          // A changed chunk is drawn as it was left: the ground under the cell's middle, and whatever stands tallest in the cell.
          const a = (x & 15) >> 2; const b = (z & 15) >> 2;
          const at = (b * 4 + a) * STRIDE;
          const groundY = held[at]!; const ground = memory.describe(held[at + 1]!);
          let topY = held[at + 2]!; let topId = held[at + 3]!; let beacon = held[at + 4]!;
          if (step === FAR_STEP) for (const [da, db] of [[-1, -1], [0, -1], [-1, 0]] as const) { const other = ((b + db) * 4 + a + da) * STRIDE; if (held[other + 2]! > topY) { topY = held[other + 2]!; topId = held[other + 3]!; } beacon = Math.max(beacon, held[other + 4]!); }
          if (beacon > 0) beacons.push(i, j, beacon);
          const standing = topY - groundY >= 2 ? memory.describe(topId) : null;
          tileRemembered += 1;
          if (ground.kind === "water" && groundY <= SEA_LEVEL && (standing === null || standing.leaf)) { tops[index] = WATER_TOP; kinds[index] = 1; colours.set(palette.water, index * 3); continue; }
          land = true;
          let top = ground.thin ? groundY + 0.125 : groundY + 1;
          let colour = colourOf(ground, biome);
          let wall: Rgb = ground.kind === "grass" || ground.kind === "snow" ? bank(colour) : [colour[0] * 0.86, colour[1] * 0.86, colour[2] * 0.86];
          if (standing !== null && standing.leaf) {
            // A tree that really stands there: its crown, from a little over the ground to its top.
            const high = topY + 1; const low = Math.min(top + (standing.kind === "pine" ? 1.5 : 2.5), high - 1);
            crowns[index * 6] = high - low; crowns[index * 6 + 1] = low - top; crowns[index * 6 + 2] = standing.kind === "pine" ? step * PINE_INSET : step * BROAD_INSET;
            crowns.set(colourOf(standing, biome), index * 6 + 3);
          } else if (standing !== null) {
            // Something built: the cell stands to its height, in its colour.
            top = standing.thin ? topY + 0.125 : topY + 1;
            colour = colourOf(standing, biome);
            wall = [colour[0] * 0.86, colour[1] * 0.86, colour[2] * 0.86];
            tileBuilds += 1;
          }
          tops[index] = top;
          colours.set(colour, index * 3);
          walls.set(wall, index * 3);
          continue;
        }
      }
      if (height < SEA_LEVEL) { tops[index] = WATER_TOP; kinds[index] = 1; colours.set(palette.water, index * 3); continue; }
      land = true;
      let top = height + 1;
      let colour: Rgb;
      let wall: Rgb = palette.dirt;
      const sandy = biome === BIOME.desert || biome === BIOME.beach || biome === BIOME.river || biome === BIOME.ocean;
      const rocky = biome === BIOME.mountains && height > SEA_LEVEL + 26;
      if (rocky) { colour = palette.stone; wall = palette.stone; }
      else if (sandy) { colour = palette.sand; wall = palette.sand; }
      else if (biome === BIOME.snowy) { colour = palette.snow; top += 0.125; wall = bank(colour); }
      else { colour = grassOf(biome); wall = bank(colour); }
      // Woods show as crowns standing over the ground on their trunks' height, in the colour of their leaves.
      if (!rocky && !sandy && hash2(Math.floor(x / step), Math.floor(z / step), seed + 811) < canopyChance(biome)) {
        const kind = hash2(Math.floor(x / step), Math.floor(z / step), seed + 813);
        const pine = biome === BIOME.snowy || biome === BIOME.mountains;
        let leaf: Rgb;
        if (pine) leaf = palette.pine;
        else if (biome === BIOME.birchForest || (biome !== BIOME.fen && kind < 0.1)) leaf = palette.birch;
        else leaf = leavesOf(biome);
        const tall = (pine ? 5 : 3) + Math.floor(hash2(Math.floor(x / step), Math.floor(z / step), seed + 812) * 3);
        crowns[index * 6] = tall;
        crowns[index * 6 + 1] = tall > 5 ? 1.5 : 2.5;
        crowns[index * 6 + 2] = pine ? step * PINE_INSET : step * BROAD_INSET;
        crowns.set(leaf, index * 6 + 3);
      }
      tops[index] = top;
      colours.set(colour, index * 3);
      walls.set(wall, index * 3);
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const tints: number[] = [];
    const indices: number[] = [];
    const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, kind: number): void => {
      const base = positions.length / 3;
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      for (let corner = 0; corner < 4; corner += 1) { normals.push(nx, ny, nz); tints.push(Math.round(Math.min(1, r) * 255), Math.round(Math.min(1, g) * 255), Math.round(Math.min(1, b) * 255), kind); }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    if (!land) {
      // Open sea from edge to edge: one sheet.
      quad(0, WATER_TOP, 0, 0, WATER_TOP, FAR_TILE, FAR_TILE, WATER_TOP, FAR_TILE, FAR_TILE, WATER_TOP, 0, 0, 1, 0, palette.water[0], palette.water[1], palette.water[2], 255);
    } else {
      for (let j = 1; j <= n; j += 1) {
        for (let i = 1; i <= n; i += 1) {
          const index = j * side + i;
          const top = tops[index]!;
          const lx = (i - 1) * step;
          const lz = (j - 1) * step;
          if (kinds[index] === 1) {
            // A run of water along the row is one quad.
            let run = 1;
            while (i + run <= n && kinds[j * side + i + run] === 1) run += 1;
            quad(lx, top, lz, lx, top, lz + step, lx + run * step, top, lz + step, lx + run * step, top, lz, 0, 1, 0, palette.water[0], palette.water[1], palette.water[2], 255);
            i += run - 1;
            continue;
          }
          const r = colours[index * 3]!; const g = colours[index * 3 + 1]!; const b = colours[index * 3 + 2]!;
          quad(lx, top, lz, lx, top, lz + step, lx + step, top, lz + step, lx + step, top, lz, 0, 1, 0, r, g, b, 0);
          const wr = walls[index * 3]!; const wg = walls[index * 3 + 1]!; const wb = walls[index * 3 + 2]!;
          // A wall on each side where the land beyond stands lower; at the tile's own edge it runs deeper, to meet a neighbour cut to a different measure.
          const west = tops[index - 1]!; const east = tops[index + 1]!; const north = tops[index - side]!; const south = tops[index + side]!;
          if (west < top) { const foot = i === 1 ? west - 6 : west; quad(lx, top, lz, lx, foot, lz, lx, foot, lz + step, lx, top, lz + step, -1, 0, 0, wr, wg, wb, 0); }
          if (east < top) { const foot = i === n ? east - 6 : east; quad(lx + step, top, lz + step, lx + step, foot, lz + step, lx + step, foot, lz, lx + step, top, lz, 1, 0, 0, wr, wg, wb, 0); }
          if (north < top) { const foot = j === 1 ? north - 6 : north; quad(lx + step, top, lz, lx + step, foot, lz, lx, foot, lz, lx, top, lz, 0, 0, -1, wr, wg, wb, 0); }
          if (south < top) { const foot = j === n ? south - 6 : south; quad(lx, top, lz + step, lx, foot, lz + step, lx + step, foot, lz + step, lx + step, top, lz + step, 0, 0, 1, wr, wg, wb, 0); }
          const tall = crowns[index * 6]!;
          if (tall > 0) {
            // The crown: a block of leaves held clear of the ground, a little in from the cell's edge and darker down its sides.
            const inset = crowns[index * 6 + 2]!; const cr = crowns[index * 6 + 3]!; const cg = crowns[index * 6 + 4]!; const cb = crowns[index * 6 + 5]!;
            const ax = lx + inset; const bx = lx + step - inset; const az = lz + inset; const bz = lz + step - inset;
            const low = top + crowns[index * 6 + 1]!; const high = low + tall;
            const sr = cr * 0.84; const sg = cg * 0.84; const sb = cb * 0.84;
            quad(ax, high, az, ax, high, bz, bx, high, bz, bx, high, az, 0, 1, 0, cr, cg, cb, 0);
            quad(ax, high, az, ax, low, az, ax, low, bz, ax, high, bz, -1, 0, 0, sr, sg, sb, 0);
            quad(bx, high, bz, bx, low, bz, bx, low, az, bx, high, az, 1, 0, 0, sr, sg, sb, 0);
            quad(bx, high, az, bx, low, az, ax, low, az, ax, high, az, 0, 0, -1, sr, sg, sb, 0);
            quad(ax, high, bz, ax, low, bz, bx, low, bz, bx, high, bz, 0, 0, 1, sr, sg, sb, 0);
          }
        }
      }
    }
    // Landmarks that stand in this tile, as plain blocks of their own stuff: a watchtower's shaft, a hamlet's roofs.
    const block = (cx: number, cz: number, halfX: number, halfZ: number, foot: number, top: number, colour: Rgb, roof: Rgb): void => {
      const ax = cx - halfX - x0; const bx = cx + halfX + 1 - x0; const az = cz - halfZ - z0; const bz = cz + halfZ + 1 - z0;
      quad(ax, top, az, ax, top, bz, bx, top, bz, bx, top, az, 0, 1, 0, roof[0], roof[1], roof[2], 0);
      quad(ax, top, az, ax, foot, az, ax, foot, bz, ax, top, bz, -1, 0, 0, colour[0], colour[1], colour[2], 0);
      quad(bx, top, bz, bx, foot, bz, bx, foot, az, bx, top, az, 1, 0, 0, colour[0], colour[1], colour[2], 0);
      quad(bx, top, az, bx, foot, az, ax, foot, az, ax, top, az, 0, 0, -1, colour[0], colour[1], colour[2], 0);
      quad(ax, top, bz, ax, foot, bz, bx, foot, bz, bx, top, bz, 0, 0, 1, colour[0], colour[1], colour[2], 0);
    };
    const lights: number[] = [];
    // A light left burning under the open sky is a point of light from afar, whatever the hour.
    for (let cursor = 0; cursor + 2 < beacons.length; cursor += 3) {
      const i = beacons[cursor]!; const j = beacons[cursor + 1]!; const y = beacons[cursor + 2]!;
      if (i < 1 || i > n || j < 1 || j > n) continue;
      const mx = x0 + (i - 1) * step + step / 2; const mz = z0 + (j - 1) * step + step / 2;
      const half = step === NEAR_STEP ? 0.75 : 1.25;
      quad(mx - half - x0, y + 1.5, mz - half - z0, mx - half - x0, y + 1.5, mz + half - z0, mx + half - x0, y + 1.5, mz + half - z0, mx + half - x0, y + 1.5, mz - half - z0, 0, 1, 0, BEACON_LIGHT[0], BEACON_LIGHT[1], BEACON_LIGHT[2], SELF_LIT);
      quad(mx - half - x0, y + 1.5, mz - half - z0, mx - half - x0, y, mz - half - z0, mx - half - x0, y, mz + half - z0, mx - half - x0, y + 1.5, mz + half - z0, -1, 0, 0, BEACON_LIGHT[0], BEACON_LIGHT[1], BEACON_LIGHT[2], SELF_LIT);
      quad(mx + half - x0, y + 1.5, mz + half - z0, mx + half - x0, y, mz + half - z0, mx + half - x0, y, mz - half - z0, mx + half - x0, y + 1.5, mz - half - z0, 1, 0, 0, BEACON_LIGHT[0], BEACON_LIGHT[1], BEACON_LIGHT[2], SELF_LIT);
      quad(mx + half - x0, y + 1.5, mz - half - z0, mx + half - x0, y, mz - half - z0, mx - half - x0, y, mz - half - z0, mx - half - x0, y + 1.5, mz - half - z0, 0, 0, -1, BEACON_LIGHT[0], BEACON_LIGHT[1], BEACON_LIGHT[2], SELF_LIT);
      quad(mx - half - x0, y + 1.5, mz + half - z0, mx - half - x0, y, mz + half - z0, mx + half - x0, y, mz + half - z0, mx + half - x0, y + 1.5, mz + half - z0, 0, 0, 1, BEACON_LIGHT[0], BEACON_LIGHT[1], BEACON_LIGHT[2], SELF_LIT);
      tileBeacons += 1;
      lights.push(mx, y + 0.8, mz, FLAME_GLOW[0], FLAME_GLOW[1], FLAME_GLOW[2], GLOW_REACH, 0.06);
    }
    const standing = marksIn(x0, z0, x0 + FAR_TILE, z0 + FAR_TILE);
    for (const mark of standing) {
      const foot = mark.y - 3;
      if (mark.kind === "tower") block(mark.x, mark.z, 2, 2, foot, mark.y + 7 + (mark.salt & 1), palette.masonry, palette.masonry);
      else if (mark.kind === "shrine") block(mark.x, mark.z, 2, 2, foot, mark.y + 5, palette.sandstone, palette.sandstone);
      else if (mark.kind === "hut") block(mark.x, mark.z, 2, 2, foot, mark.y + 5, palette.planks, palette.thatch);
      else if (mark.kind === "hamlet") for (const [dx, dz] of [[-6, -5], [6, -4], [-5, 6]] as const) block(mark.x + dx, mark.z + dz, 2, 2, foot, mark.y + 5, palette.planks, palette.thatch);
      // The fire a hamlet or a camp keeps, and the lantern in a delving's headframe, where the land is still as it was made.
      const fire = mark.kind === "hamlet" ? [2, 1.6, 2] as const : mark.kind === "camp" ? [0, 1.6, 0] as const : mark.kind === "delving" ? [0, 4.5, 0] as const : null;
      if (fire !== null && (memory === null || memory.skyline((mark.x + fire[0]) >> 4, (mark.z + fire[2]) >> 4) === undefined)) lights.push(mark.x + fire[0] + 0.5, mark.y + fire[1], mark.z + fire[2] + 0.5, FLAME_GLOW[0], FLAME_GLOW[1], FLAME_GLOW[2], GLOW_REACH, 0.08);
    }
    const mesh = toMesh(positions, normals, tints, indices, x0, z0);
    return { mesh, step, triangles: indices.length / 3, marks: standing.length, remembered: tileRemembered, builds: tileBuilds, beacons: tileBeacons, glow: toGlow(lights), glows: lights.length / 8 };
  };

  const plan = (tx: number, tz: number): void => {
    centreX = tx;
    centreZ = tz;
    // The Gloam's dusk closes in sooner than the waking day's haze: fewer rings of tiles are worth drawing there.
    const rings = isles !== null && realmAt(tz * FAR_TILE) === "gloam" ? Math.min(radius, GLOAM_RINGS) : radius;
    for (const key of [...tiles.keys()]) {
      const [x, z] = key.split(",").map(Number) as [number, number];
      if (Math.max(Math.abs(x - tx), Math.abs(z - tz)) > rings + 1) { drop(key); dirty.delete(key); }
    }
    queue = [];
    for (let dz = -rings; dz <= rings; dz += 1) for (let dx = -rings; dx <= rings; dx += 1) {
      const step = Math.max(Math.abs(dx), Math.abs(dz)) <= 1 ? NEAR_STEP : FAR_STEP;
      const existing = tiles.get(`${tx + dx},${tz + dz}`);
      if (existing === undefined || existing.step !== step || dirty.has(`${tx + dx},${tz + dz}`)) queue.push({ tx: tx + dx, tz: tz + dz, step });
    }
    // Nearest first, so what is closest fills in first; the queue is taken from its end.
    queue.sort((a, b) => Math.max(Math.abs(b.tx - tx), Math.abs(b.tz - tz)) - Math.max(Math.abs(a.tx - tx), Math.abs(a.tz - tz)));
  };

  return {
    update(eyeX: number, eyeZ: number, budgetMs: number): void {
      if (disposed) return;
      const tx = Math.floor(eyeX / FAR_TILE);
      const tz = Math.floor(eyeZ / FAR_TILE);
      if (tx !== centreX || tz !== centreZ) plan(tx, tz);
      if (queue.length === 0) return;
      const started = performance.now();
      do {
        const next = queue.pop()!;
        const key = `${next.tx},${next.tz}`;
        const built = build(next.tx, next.tz, next.step);
        dirty.delete(key);
        drop(key);
        tiles.set(key, built);
        triangles += built.triangles;
        marks += built.marks;
        remembered += built.remembered;
        builds += built.builds;
        beacons += built.beacons;
        glows += built.glows;
      } while (queue.length > 0 && performance.now() - started < budgetMs);
    },
    clear(): void {
      for (const key of [...tiles.keys()]) drop(key);
      queue = [];
      dirty.clear();
      centreX = Number.NaN;
      centreZ = Number.NaN;
    },
    invalidate(x: number, z: number): void {
      if (disposed || Number.isNaN(centreX)) return;
      const tx = Math.floor(x / FAR_TILE); const tz = Math.floor(z / FAR_TILE);
      const reach = Math.max(Math.abs(tx - centreX), Math.abs(tz - centreZ));
      if (reach > radius + 1) return;
      dirty.add(`${tx},${tz}`);
      if (reach > radius || queue.some((entry) => entry.tx === tx && entry.tz === tz)) return;
      // Ahead of everything else that is waiting: this one is already on show, and wrong.
      queue.push({ tx, tz, step: reach <= 1 ? NEAR_STEP : FAR_STEP });
    },
    setVisible(next: boolean): void {
      if (next === visible) return;
      visible = next;
      for (const tile of tiles.values()) { if (tile.mesh !== null) tile.mesh.visible = next; if (tile.glow !== null) tile.glow.visible = next; }
    },
    get tiles() { return tiles.size; },
    get pending() { return queue.length; },
    get triangles() { return triangles; },
    get marks() { return marks; },
    get remembered() { return remembered; },
    get builds() { return builds; },
    get beacons() { return beacons; },
    get glows() { return glows; },
    dispose(): void {
      if (disposed) return;
      for (const key of [...tiles.keys()]) drop(key);
      queue = [];
      disposed = true;
    },
  };
}

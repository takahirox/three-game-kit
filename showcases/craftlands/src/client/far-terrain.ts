/**
 * The long view: the lie of the land beyond the chunks that are loaded, drawn from the terrain generator's survey
 * alone as coarse flat-topped cells (four blocks square near to, eight further off) in the colours the real ground
 * will have when the wayfarer gets there. Nothing here is world state: it is a picture of what generation will make.
 */
import * as THREE from "three";
import { hash2 } from "../shared/noise.js";
import { BIOME, BIOME_FOLIAGE, BIOME_GRASS, SEA_LEVEL } from "../shared/terrain.js";

/** Blocks along the side of one far tile. */
export const FAR_TILE = 128;
/** Cell size near the eye and further off. */
const NEAR_STEP = 4;
const FAR_STEP = 8;
/** Where still water lies, as the mesher draws it. */
const WATER_TOP = SEA_LEVEL + 0.875;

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
}

/** A landmark that stands tall enough to be made out from afar: where it stands, and what kind it is. */
export interface FarMark { readonly kind: "tower" | "hamlet" | "shrine" | "hut"; readonly x: number; readonly y: number; readonly z: number; readonly salt: number; }

export interface FarTerrain {
  /** Moves the long view to stand round the eye, building tiles for at most `budgetMs` of this frame. */
  update(eyeX: number, eyeZ: number, budgetMs: number): void;
  /** Drops every tile: the world under them has changed. */
  clear(): void;
  setVisible(visible: boolean): void;
  readonly tiles: number;
  readonly pending: number;
  readonly triangles: number;
  /** Landmarks standing in the tiles as built. */
  readonly marks: number;
  dispose(): void;
}

interface Tile { readonly mesh: THREE.Mesh | null; readonly step: number; readonly triangles: number; readonly marks: number; }

const unpack = (hex: number): Rgb => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const GRASS_TINTS = BIOME_GRASS.map(unpack);
const FOLIAGE_TINTS = BIOME_FOLIAGE.map(unpack);
/** How thickly each biome is wooded, as the generator sows it. */
const WOODED: readonly number[] = [0, 0, 0.004, 0.055, 0.05, 0, 0.022, 0.012, 0, 0, 0.014];

export function createFarTerrain(scene: THREE.Scene, material: THREE.Material, survey: (x: number, z: number) => number, seed: number, palette: FarPalette, radius: number, marksIn: (x0: number, z0: number, x1: number, z1: number) => readonly FarMark[] = () => []): FarTerrain {
  const tiles = new Map<string, Tile>();
  let queue: { tx: number; tz: number; step: number }[] = [];
  let centreX = Number.NaN;
  let centreZ = Number.NaN;
  let visible = true;
  let triangles = 0;
  let marks = 0;
  let disposed = false;

  const drop = (key: string): void => {
    const tile = tiles.get(key);
    if (tile === undefined) return;
    if (tile.mesh !== null) { scene.remove(tile.mesh); tile.mesh.geometry.dispose(); }
    triangles -= tile.triangles;
    marks -= tile.marks;
    tiles.delete(key);
  };

  /** One tile's cells as geometry: a top to each cell (runs of open water drawn as one), and a wall wherever a neighbour stands lower. */
  const build = (tx: number, tz: number, step: number): Tile => {
    const n = FAR_TILE / step;
    const side = n + 2;
    const x0 = tx * FAR_TILE;
    const z0 = tz * FAR_TILE;
    // Tops and kinds for the tile's cells and one cell beyond each edge.
    const tops = new Float32Array(side * side);
    const kinds = new Uint8Array(side * side);
    const colours = new Float32Array(side * side * 3);
    const walls = new Float32Array(side * side * 3);
    // A wooded cell carries a crown over its ground: how tall, how far in from the cell's edge, and its colour.
    const crowns = new Float32Array(side * side * 5);
    const canopyChance = (biome: number): number => 1 - Math.pow(1 - (WOODED[biome] ?? 0), step * step * 0.45);
    let land = false;
    for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) {
      const x = x0 + (i - 1) * step + (step >> 1);
      const z = z0 + (j - 1) * step + (step >> 1);
      const packed = survey(x, z);
      const height = packed >> 4;
      const biome = packed & 15;
      const index = j * side + i;
      if (height < SEA_LEVEL) { tops[index] = WATER_TOP; kinds[index] = 1; colours.set(palette.water, index * 3); continue; }
      land = true;
      let top = height + 1;
      let colour: Rgb;
      let wall: Rgb = palette.dirt;
      const sandy = biome === BIOME.desert || biome === BIOME.beach || biome === BIOME.river || biome === BIOME.ocean;
      const rocky = biome === BIOME.mountains && height > SEA_LEVEL + 26;
      if (rocky) { colour = palette.stone; wall = palette.stone; }
      else if (sandy) { colour = palette.sand; wall = palette.sand; }
      else if (biome === BIOME.snowy) { colour = palette.snow; top += 0.125; }
      else { const tint = GRASS_TINTS[biome] ?? GRASS_TINTS[BIOME.plains]!; const { tinted, plain } = palette.grass; colour = [tinted[0] * tint[0] + plain[0], tinted[1] * tint[1] + plain[1], tinted[2] * tint[2] + plain[2]]; }
      // Woods show as crowns standing over the ground on their trunks' height, in the colour of their leaves.
      if (!rocky && !sandy && hash2(Math.floor(x / step), Math.floor(z / step), seed + 811) < canopyChance(biome)) {
        const kind = hash2(Math.floor(x / step), Math.floor(z / step), seed + 813);
        const pine = biome === BIOME.snowy || biome === BIOME.mountains;
        let leaf: Rgb;
        if (pine) leaf = palette.pine;
        else if (biome === BIOME.birchForest || (biome !== BIOME.fen && kind < 0.1)) leaf = palette.birch;
        else { const tint = FOLIAGE_TINTS[biome] ?? FOLIAGE_TINTS[BIOME.plains]!; const { tinted, plain } = palette.leaves; leaf = [tinted[0] * tint[0] + plain[0], tinted[1] * tint[1] + plain[1], tinted[2] * tint[2] + plain[2]]; }
        crowns[index * 5] = (pine ? 5 : 3) + Math.floor(hash2(Math.floor(x / step), Math.floor(z / step), seed + 812) * 3);
        crowns[index * 5 + 1] = pine ? step * 0.25 : step * 0.12;
        crowns.set(leaf, index * 5 + 2);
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
          const tall = crowns[index * 5]!;
          if (tall > 0) {
            // The crown: a block of leaves held clear of the ground, a little in from the cell's edge and darker down its sides.
            const inset = crowns[index * 5 + 1]!; const cr = crowns[index * 5 + 2]!; const cg = crowns[index * 5 + 3]!; const cb = crowns[index * 5 + 4]!;
            const ax = lx + inset; const bx = lx + step - inset; const az = lz + inset; const bz = lz + step - inset;
            const low = top + (tall > 5 ? 1.5 : 2.5); const high = low + tall;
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
    const standing = marksIn(x0, z0, x0 + FAR_TILE, z0 + FAR_TILE);
    for (const mark of standing) {
      const foot = mark.y - 3;
      if (mark.kind === "tower") block(mark.x, mark.z, 2, 2, foot, mark.y + 7 + (mark.salt & 1), palette.masonry, palette.masonry);
      else if (mark.kind === "shrine") block(mark.x, mark.z, 2, 2, foot, mark.y + 5, palette.sandstone, palette.sandstone);
      else if (mark.kind === "hut") block(mark.x, mark.z, 2, 2, foot, mark.y + 5, palette.planks, palette.thatch);
      else for (const [dx, dz] of [[-6, -5], [6, -4], [-5, 6]] as const) block(mark.x + dx, mark.z + dz, 2, 2, foot, mark.y + 5, palette.planks, palette.thatch);
    }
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
    return { mesh, step, triangles: indices.length / 3, marks: standing.length };
  };

  const plan = (tx: number, tz: number): void => {
    centreX = tx;
    centreZ = tz;
    for (const key of [...tiles.keys()]) {
      const [x, z] = key.split(",").map(Number) as [number, number];
      if (Math.max(Math.abs(x - tx), Math.abs(z - tz)) > radius + 1) drop(key);
    }
    queue = [];
    for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
      const step = Math.max(Math.abs(dx), Math.abs(dz)) <= 1 ? NEAR_STEP : FAR_STEP;
      const existing = tiles.get(`${tx + dx},${tz + dz}`);
      if (existing === undefined || existing.step !== step) queue.push({ tx: tx + dx, tz: tz + dz, step });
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
        drop(key);
        tiles.set(key, built);
        triangles += built.triangles;
        marks += built.marks;
      } while (queue.length > 0 && performance.now() - started < budgetMs);
    },
    clear(): void {
      for (const key of [...tiles.keys()]) drop(key);
      queue = [];
      centreX = Number.NaN;
      centreZ = Number.NaN;
    },
    setVisible(next: boolean): void {
      if (next === visible) return;
      visible = next;
      for (const tile of tiles.values()) if (tile.mesh !== null) tile.mesh.visible = next;
    },
    get tiles() { return tiles.size; },
    get pending() { return queue.length; },
    get triangles() { return triangles; },
    get marks() { return marks; },
    dispose(): void {
      if (disposed) return;
      for (const key of [...tiles.keys()]) drop(key);
      queue = [];
      disposed = true;
    },
  };
}

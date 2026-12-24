/**
 * Chunk meshing with face culling, per-vertex ambient occlusion, smooth sky / block light sampling,
 * biome tints blended across borders, cross-shaped plants, crops, torches, lowered liquid surfaces, and
 * box-built shapes (slabs, stairs, doors, fences, ladders, lanterns) cut from the same block tiles.
 *
 * Vertex layout: position, uv, normal (the shader lights faces from the moving sun), colour (pure
 * biome tint) and light (sky visibility, block light, ambient occlusion).
 */
import { TAPER, AIR, BEDROCK, FLOATLEAF, GRASS, RIBBONWEED, TILE, WATER, blockById, fluidHeight, type BlockDefinition, type Fluid, SHUNT_DIRECTIONS, shuntDirection } from "../shared/blocks.js";
import { trackShape } from "../shared/tracks.js";
import { hash3 } from "../shared/noise.js";
import { TORCH_LEAN, linkMask, renderBoxes, torchLean, type Box } from "../shared/shapes.js";
import { BIOME, BIOME_FOLIAGE, BIOME_GRASS, CHUNK, HEIGHT, chunkIndex } from "../shared/terrain.js";
import type { Chunk, World } from "../shared/world.js";

export interface ChunkGeometry {
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array;
  readonly lights: Float32Array;
  readonly indices: Uint32Array;
  readonly quadCount: number;
}

export interface ChunkMeshes { readonly opaque: ChunkGeometry; readonly cutout: ChunkGeometry; readonly water: ChunkGeometry; }
export type TileUv = (tile: number) => readonly [u0: number, v0: number, u1: number, v1: number];

interface FaceSpec {
  readonly normal: readonly [number, number, number];
  readonly corners: readonly (readonly [number, number, number])[];
  readonly ao: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[];
  readonly tile: "top" | "side" | "bottom" | "front" | "back";
}

const FACES: readonly FaceSpec[] = Object.freeze([
  { normal: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], ao: [[[-1, 1, 0], [0, 1, 1]], [[1, 1, 0], [0, 1, 1]], [[1, 1, 0], [0, 1, -1]], [[-1, 1, 0], [0, 1, -1]]], tile: "top" },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], ao: [[[-1, -1, 0], [0, -1, -1]], [[1, -1, 0], [0, -1, -1]], [[1, -1, 0], [0, -1, 1]], [[-1, -1, 0], [0, -1, 1]]], tile: "bottom" },
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], ao: [[[1, -1, 0], [1, 0, 1]], [[1, -1, 0], [1, 0, -1]], [[1, 1, 0], [1, 0, -1]], [[1, 1, 0], [1, 0, 1]]], tile: "side" },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], ao: [[[-1, -1, 0], [-1, 0, -1]], [[-1, -1, 0], [-1, 0, 1]], [[-1, 1, 0], [-1, 0, 1]], [[-1, 1, 0], [-1, 0, -1]]], tile: "side" },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], ao: [[[0, -1, 1], [-1, 0, 1]], [[0, -1, 1], [1, 0, 1]], [[0, 1, 1], [1, 0, 1]], [[0, 1, 1], [-1, 0, 1]]], tile: "front" },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], ao: [[[0, -1, -1], [1, 0, -1]], [[0, -1, -1], [-1, 0, -1]], [[0, 1, -1], [-1, 0, -1]], [[0, 1, -1], [1, 0, -1]]], tile: "back" },
]);

const UV_CORNERS: readonly (readonly [number, number])[] = Object.freeze([[0, 0], [1, 0], [1, 1], [0, 1]]);
const AO_LEVELS: readonly number[] = Object.freeze([0.5, 0.7, 0.85, 1]);

/**
 * Surface height at a block corner: the mean of the same liquid in the four cells that meet there, or a
 * full block wherever one of them has more of it standing on top.
 */
function liquidCorner(world: Sampler, x: number, y: number, z: number, fluid: Fluid | null): number {
  let total = 0;
  let count = 0;
  for (let dz = -1; dz <= 0; dz += 1) for (let dx = -1; dx <= 0; dx += 1) {
    const definition = blockById(world.get(x + dx, y, z + dz));
    if (definition.fluid !== fluid) continue;
    if (blockById(world.get(x + dx, y + 1, z + dz)).fluid === fluid) return 1;
    total += fluidHeight(definition);
    count += 1;
  }
  return count === 0 ? 0 : total / count;
}

function unpackColor(hex: number): readonly [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

class GeometryBuilder {
  positions: number[] = [];
  uvs: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  lights: number[] = [];
  indices: number[] = [];
  quadCount = 0;

  quad(x: number, y: number, z: number, face: FaceSpec, uv: readonly [number, number, number, number], ao: readonly [number, number, number, number], light: readonly (readonly [number, number])[], tint: readonly [number, number, number], lower = 0, inset = 0, wet = false): void {
    const base = this.positions.length / 3;
    for (let corner = 0; corner < 4; corner += 1) {
      const offset = face.corners[corner]!;
      const cornerY = offset[1] === 1 ? 1 - lower : 0;
      const px = offset[0] === 1 ? 1 - inset : inset;
      const pz = offset[2] === 1 ? 1 - inset : inset;
      this.positions.push(x + (face.normal[0] === 0 ? px : offset[0]), y + cornerY, z + (face.normal[2] === 0 ? pz : offset[2]));
      const uvCorner = UV_CORNERS[corner]!;
      this.uvs.push(uvCorner[0] === 0 ? uv[0] : uv[2], uvCorner[1] === 0 ? uv[1] : uv[3]);
      this.normals.push(face.normal[0], face.normal[1], face.normal[2]);
      this.colors.push(tint[0], tint[1], tint[2]);
      const sample = light[corner]!;
      // A face that looks into water carries 2 over its shade, which the shader takes off again and lights with caustics.
      this.lights.push(sample[0], sample[1], (AO_LEVELS[ao[corner]!] ?? 1) + (wet ? 2 : 0));
    }
    if (ao[0]! + ao[2]! > ao[1]! + ao[3]!) this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    this.quadCount += 1;
  }

  /** A liquid face whose upper corners sit at the heights `cornerHeight` gives for each corner of the cell. */
  surfaceQuad(x: number, y: number, z: number, face: FaceSpec, uv: readonly [number, number, number, number], light: readonly [number, number], tint: readonly [number, number, number], cornerHeight: (cx: number, cz: number) => number): void {
    const base = this.positions.length / 3;
    for (let corner = 0; corner < 4; corner += 1) {
      const offset = face.corners[corner]!;
      const height = offset[1] === 1 ? cornerHeight(offset[0], offset[2]) : 0;
      this.positions.push(x + offset[0], y + height, z + offset[2]);
      const uvCorner = UV_CORNERS[corner]!;
      this.uvs.push(uvCorner[0] === 0 ? uv[0] : uv[2], uvCorner[1] === 0 ? uv[1] : uv[1] + (uv[3] - uv[1]) * (face.normal[1] === 0 ? Math.max(0.05, height) : 1));
      this.normals.push(face.normal[0], face.normal[1], face.normal[2]);
      this.colors.push(tint[0], tint[1], tint[2]);
      this.lights.push(light[0], light[1], 1);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.quadCount += 1;
  }

  /** Two crossed diagonal quads for plants; both sides are drawn by the material. */
  cross(x: number, y: number, z: number, uv: readonly [number, number, number, number], light: readonly [number, number], tint: readonly [number, number, number]): void {
    const diagonals: readonly (readonly [number, number, number, number])[] = [[0.15, 0.15, 0.85, 0.85], [0.85, 0.15, 0.15, 0.85]];
    for (const [ax, az, bx, bz] of diagonals) {
      const base = this.positions.length / 3;
      this.positions.push(x + ax, y, z + az, x + bx, y, z + bz, x + bx, y + 1, z + bz, x + ax, y + 1, z + az);
      this.uvs.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
      // Plants are lit as if they faced the sky, a touch darker at the root.
      for (let corner = 0; corner < 4; corner += 1) { this.normals.push(0, 1, 0); this.colors.push(tint[0], tint[1], tint[2]); this.lights.push(light[0], light[1], corner < 2 ? 0.72 : 0.96); }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      this.quadCount += 2;
    }
  }

  /** A cookfire's flame: two crossed quads above the embers, flagged (colour over 1) so the shader makes them waver and glow. */
  flame(x: number, y: number, z: number, uv: readonly [number, number, number, number], sky: number): void {
    const diagonals: readonly (readonly [number, number, number, number])[] = [[0.2, 0.2, 0.8, 0.8], [0.8, 0.2, 0.2, 0.8]];
    for (const [ax, az, bx, bz] of diagonals) {
      const base = this.positions.length / 3;
      this.positions.push(x + ax, y + 0.2, z + az, x + bx, y + 0.2, z + bz, x + bx, y + 1.05, z + bz, x + ax, y + 1.05, z + az);
      this.uvs.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
      for (let corner = 0; corner < 4; corner += 1) { this.normals.push(0, 1, 0); this.colors.push(2, 2, 2); this.lights.push(sky, 1, corner < 2 ? 0 : 1); }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      this.quadCount += 2;
    }
  }

  /**
   * One face of a block-local box. Texture coordinates follow the face's position inside the cell, so a slab
   * shows the lower half of its tile and a fence rail a thin strip of it; `squash` fits the whole tile instead.
   */
  boxFace(x: number, y: number, z: number, box: Box, face: FaceSpec, uv: readonly [number, number, number, number], light: readonly [number, number], shade: number, tint: readonly [number, number, number], squash: boolean, turn = 0): void {
    const base = this.positions.length / 3;
    const c0 = face.corners[0]!;
    const c1 = face.corners[1]!;
    const c3 = face.corners[3]!;
    for (let corner = 0; corner < 4; corner += 1) {
      const unit = face.corners[corner]!;
      const px = unit[0] === 1 ? box[3] : box[0];
      const py = unit[1] === 1 ? box[4] : box[1];
      const pz = unit[2] === 1 ? box[5] : box[2];
      this.positions.push(x + px, y + py, z + pz);
      let u = (c1[0] - c0[0]) * (px - c0[0]) + (c1[1] - c0[1]) * (py - c0[1]) + (c1[2] - c0[2]) * (pz - c0[2]);
      let v = (c3[0] - c0[0]) * (px - c0[0]) + (c3[1] - c0[1]) * (py - c0[1]) + (c3[2] - c0[2]) * (pz - c0[2]);
      if (squash && face.normal[1] === 0) v = unit[1];
      u = Math.min(1, Math.max(0, u));
      v = Math.min(1, Math.max(0, v));
      // Quarter turns of the tile on its face, for things that lie whichever way they fell.
      for (let quarter = 0; quarter < turn; quarter += 1) { const held = u; u = v; v = 1 - held; }
      this.uvs.push(uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v);
      this.normals.push(face.normal[0], face.normal[1], face.normal[2]);
      this.colors.push(tint[0], tint[1], tint[2]);
      this.lights.push(light[0], light[1], shade);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.quadCount += 1;
  }

  /**
   * A length of track: one quad over the cell with a height at each corner (north-west, north-east, south-east,
   * south-west), its tile turned clockwise by quarter turns.
   */
  track(x: number, y: number, z: number, uv: readonly [number, number, number, number], heights: readonly [number, number, number, number], turns: number, light: readonly [number, number]): void {
    const base = this.positions.length / 3;
    // South-west, south-east, north-east, north-west: the winding of an upward face.
    const corners = [[0, 1, 3], [1, 1, 2], [1, 0, 1], [0, 0, 0]] as const;
    const tile = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
    for (let corner = 0; corner < 4; corner += 1) {
      const [cx, cz, height] = corners[corner]!;
      const [u, v] = tile[(corner + turns) % 4]!;
      this.positions.push(x + cx, y + heights[height]!, z + cz);
      this.uvs.push(uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v);
      this.normals.push(0, 1, 0);
      this.colors.push(1, 1, 1);
      this.lights.push(light[0], light[1], 1);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
    this.quadCount += 2;
  }

  /** Four upright planes in a # pattern for row crops; both sides are drawn. */
  hash(x: number, y: number, z: number, uv: readonly [number, number, number, number], light: readonly [number, number], tint: readonly [number, number, number]): void {
    const planes: readonly (readonly [number, number, number, number])[] = [[0, 0.28, 1, 0.28], [0, 0.72, 1, 0.72], [0.28, 0, 0.28, 1], [0.72, 0, 0.72, 1]];
    for (const [ax, az, bx, bz] of planes) {
      const base = this.positions.length / 3;
      this.positions.push(x + ax, y - 1 / 16, z + az, x + bx, y - 1 / 16, z + bz, x + bx, y + 15 / 16, z + bz, x + ax, y + 15 / 16, z + az);
      this.uvs.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
      for (let corner = 0; corner < 4; corner += 1) { this.normals.push(0, 1, 0); this.colors.push(tint[0], tint[1], tint[2]); this.lights.push(light[0], light[1], corner < 2 ? 0.78 : 1); }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      this.quadCount += 2;
    }
  }

  /** A slim upright box (torch) using the torch tile column, plus a top cap. */
  torch(x: number, y: number, z: number, uv: readonly [number, number, number, number], light: readonly [number, number], tall = 13, lean: readonly [number, number] | null = null): void {
    const from = this.positions.length;
    this.upright(x, y, z, uv, light, tall);
    if (lean === null) return;
    // The column just laid is sheared over: its foot goes to the wall and a little up it, and its head stays out in the cell.
    const h = tall / 16;
    for (let at = from; at < this.positions.length; at += 3) {
      const up = (this.positions[at + 1]! - y) / h;
      const out = 0.5 - 1 / 16 - TORCH_LEAN.reach * up;
      this.positions[at] = this.positions[at]! + lean[0] * out;
      this.positions[at + 1] = y + TORCH_LEAN.lift + up * h * TORCH_LEAN.squash;
      this.positions[at + 2] = this.positions[at + 2]! + lean[1] * out;
    }
  }

  private upright(x: number, y: number, z: number, uv: readonly [number, number, number, number], light: readonly [number, number], tall: number): void {
    const r = 1 / 16;
    const x0 = x + 0.5 - r;
    const x1 = x + 0.5 + r;
    const z0 = z + 0.5 - r;
    const z1 = z + 0.5 + r;
    const h = tall / 16;
    const uw = uv[2] - uv[0];
    const vh = uv[3] - uv[1];
    const su0 = uv[0] + uw * (7 / 16);
    const su1 = uv[0] + uw * (9 / 16);
    const vTop = uv[1] + vh * (tall / 16);
    const sides: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
      [x0, z0, x1, z0, x1, z0, x0, z0], [x1, z1, x0, z1, x0, z1, x1, z1], [x1, z0, x1, z1, x1, z1, x1, z0], [x0, z1, x0, z0, x0, z0, x0, z1],
    ];
    for (const side of sides) {
      const base = this.positions.length / 3;
      this.positions.push(side[0], y, side[1], side[2], y, side[3], side[4], y + h, side[5], side[6], y + h, side[7]);
      this.uvs.push(su0, uv[1], su1, uv[1], su1, vTop, su0, vTop);
      for (let corner = 0; corner < 4; corner += 1) { this.normals.push(0, 1, 0); this.colors.push(1, 1, 1); this.lights.push(light[0], light[1], 1); }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2);
      this.quadCount += 2;
    }
    const base = this.positions.length / 3;
    this.positions.push(x0, y + h, z1, x1, y + h, z1, x1, y + h, z0, x0, y + h, z0);
    this.uvs.push(su0, uv[1] + vh * ((tall - 2) / 16), su1, uv[1] + vh * ((tall - 2) / 16), su1, vTop, su0, vTop);
    for (let corner = 0; corner < 4; corner += 1) { this.normals.push(0, 1, 0); this.colors.push(1, 1, 1); this.lights.push(light[0], light[1], 1); }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.quadCount += 1;
  }

  /**
   * `originX` and `originZ` are taken off every vertex, so a chunk's geometry is written from its own corner
   * and its mesh is set down where the chunk lies. Far from the world's middle that keeps the numbers the
   * graphics card multiplies small, and the picture steady.
   */
  build(originX = 0, originZ = 0): ChunkGeometry {
    const positions = new Float32Array(this.positions);
    if (originX !== 0 || originZ !== 0) for (let index = 0; index < positions.length; index += 3) { positions[index] = this.positions[index]! - originX; positions[index + 2] = this.positions[index + 2]! - originZ; }
    return Object.freeze({
      positions,
      uvs: new Float32Array(this.uvs),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      lights: new Float32Array(this.lights),
      indices: new Uint32Array(this.indices),
      quadCount: this.quadCount,
    });
  }
}

/**
 * Direct array access over the 3 × 3 chunk neighbourhood of the chunk being meshed. The mesher never reads
 * more than one block outside its chunk, so this avoids a string-keyed map lookup per sample.
 */
class Sampler {
  private readonly chunks: (Chunk | undefined)[] = new Array<Chunk | undefined>(9);
  constructor(world: World, private readonly cx: number, private readonly cz: number) {
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) this.chunks[(dz + 1) * 3 + (dx + 1)] = world.chunkAt(cx + dx, cz + dz);
  }
  private chunkFor(x: number, z: number): Chunk | undefined {
    const dx = Math.floor(x / CHUNK) - this.cx;
    const dz = Math.floor(z / CHUNK) - this.cz;
    if (dx < -1 || dx > 1 || dz < -1 || dz > 1) return undefined;
    return this.chunks[(dz + 1) * 3 + (dx + 1)];
  }
  get(x: number, y: number, z: number): number {
    if (y < 0) return BEDROCK;
    if (y >= HEIGHT) return AIR;
    const chunk = this.chunkFor(x, z);
    return chunk === undefined ? AIR : chunk.blocks[chunkIndex(x & 15, y, z & 15)] ?? AIR;
  }
  /** Packed light: high nibble sky, low nibble block; unloaded neighbours count as open sky. */
  light(x: number, y: number, z: number): number {
    if (y >= HEIGHT) return 0xf0;
    if (y < 0) return 0;
    const chunk = this.chunkFor(x, z);
    return chunk === undefined ? 0xf0 : chunk.light[chunkIndex(x & 15, y, z & 15)] ?? 0;
  }
  /** Biome of a column, falling back to `fallback` where the neighbour chunk is not loaded. */
  biome(x: number, z: number, fallback: number): number {
    const chunk = this.chunkFor(x, z);
    return chunk === undefined ? fallback : chunk.biomes[(z & 15) * CHUNK + (x & 15)] ?? fallback;
  }
  skyLight(x: number, y: number, z: number): number { return this.light(x, y, z) >> 4; }
  blockLight(x: number, y: number, z: number): number { return this.light(x, y, z) & 15; }
}

function occludes(world: Sampler, x: number, y: number, z: number): boolean {
  const definition = blockById(world.get(x, y, z));
  return definition.solid && definition.opaque;
}

function vertexAo(world: Sampler, x: number, y: number, z: number, sideA: readonly [number, number, number], sideB: readonly [number, number, number]): number {
  const a = occludes(world, x + sideA[0], y + sideA[1], z + sideA[2]) ? 1 : 0;
  const b = occludes(world, x + sideB[0], y + sideB[1], z + sideB[2]) ? 1 : 0;
  const cornerX = sideA[0] + sideB[0];
  const cornerY = sideA[1] === 0 ? sideB[1] : sideA[1];
  const cornerZ = sideA[2] + sideB[2];
  const corner = occludes(world, x + (cornerX === 0 ? 0 : Math.sign(cornerX)), y + cornerY, z + (cornerZ === 0 ? 0 : Math.sign(cornerZ))) ? 1 : 0;
  if (a === 1 && b === 1) return 0;
  return 3 - (a + b + corner);
}

/** Average light of the four blocks touching a face vertex on the face's outer side so light falls off smoothly across faces. */
function vertexLight(world: Sampler, x: number, y: number, z: number, normal: readonly [number, number, number], sideA: readonly [number, number, number], sideB: readonly [number, number, number]): readonly [number, number] {
  const nx = x + normal[0];
  const ny = y + normal[1];
  const nz = z + normal[2];
  const cornerX = sideA[0] + sideB[0] - normal[0];
  const cornerY = sideA[1] + sideB[1] - normal[1];
  const cornerZ = sideA[2] + sideB[2] - normal[2];
  const cells: readonly (readonly [number, number, number])[] = [
    [nx, ny, nz],
    [x + sideA[0], y + sideA[1], z + sideA[2]],
    [x + sideB[0], y + sideB[1], z + sideB[2]],
    [x + cornerX, y + cornerY, z + cornerZ],
  ];
  let sky = 0;
  let block = 0;
  let count = 0;
  let bestSky = 0;
  let bestBlock = 0;
  for (const [cx, cy, cz] of cells) {
    if (occludes(world, cx, cy, cz)) continue;
    const s = world.skyLight(cx, cy, cz);
    const b = world.blockLight(cx, cy, cz);
    sky += s;
    block += b;
    count += 1;
    if (s > bestSky) bestSky = s;
    if (b > bestBlock) bestBlock = b;
  }
  if (count === 0) return [world.skyLight(nx, ny, nz) / 15, world.blockLight(nx, ny, nz) / 15];
  return [Math.max(sky / count, bestSky * 0.7) / 15, Math.max(block / count, bestBlock * 0.7) / 15];
}

function blockLightSample(world: Sampler, x: number, y: number, z: number): readonly [number, number] {
  return [world.skyLight(x, y, z) / 15, world.blockLight(x, y, z) / 15];
}

const WHITE: readonly [number, number, number] = Object.freeze([1, 1, 1]) as readonly [number, number, number];
const AMBER_LIGHT = unpackColor(0xf6b83c);
const AMBER_DEEP = unpackColor(0xdd7632);
const PINE_LIGHT = unpackColor(0x4f9a7c);
const PINE_DEEP = unpackColor(0x2a6a60);

/** Per-column grass and foliage tints, averaged over a 5 × 5 neighbourhood so biome borders melt into each other. */
function blendTints(world: Sampler, x0: number, z0: number, biomes: Uint8Array): Readonly<{ grass: Float32Array; foliage: Float32Array }> {
  const grass = new Float32Array(CHUNK * CHUNK * 3);
  const foliage = new Float32Array(CHUNK * CHUNK * 3);
  const palette = (table: readonly number[]): readonly (readonly [number, number, number])[] => table.map(unpackColor);
  const grassPalette = palette(BIOME_GRASS);
  const foliagePalette = palette(BIOME_FOLIAGE);
  for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
    const own = biomes[lz * CHUNK + lx] ?? BIOME.plains;
    let gr = 0; let gg = 0; let gb = 0; let fr = 0; let fg = 0; let fb = 0;
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const biome = world.biome(x0 + lx + dx, z0 + lz + dz, own);
      const g = grassPalette[biome] ?? grassPalette[BIOME.plains]!;
      const f = foliagePalette[biome] ?? foliagePalette[BIOME.plains]!;
      gr += g[0]; gg += g[1]; gb += g[2]; fr += f[0]; fg += f[1]; fb += f[2];
    }
    const index = (lz * CHUNK + lx) * 3;
    grass[index] = gr / 25; grass[index + 1] = gg / 25; grass[index + 2] = gb / 25;
    foliage[index] = fr / 25; foliage[index + 1] = fg / 25; foliage[index + 2] = fb / 25;
  }
  return { grass, foliage };
}

/** Builds opaque, cutout (alpha-tested) and water geometry for one chunk column. */
export function meshChunk(source: World, chunk: Chunk, tileUv: TileUv): ChunkMeshes {
  const world = new Sampler(source, chunk.cx, chunk.cz);
  const opaque = new GeometryBuilder();
  const cutout = new GeometryBuilder();
  const water = new GeometryBuilder();
  const x0 = chunk.cx * CHUNK;
  const z0 = chunk.cz * CHUNK;
  const tints = blendTints(world, x0, z0, chunk.biomes);
  const tintFor = (definition: BlockDefinition, lx: number, lz: number, x: number, y: number, z: number, face: FaceSpec["tile"]): readonly [number, number, number] => {
    if (definition.tint === "none") return WHITE;
    const index = (lz * CHUNK + lx) * 3;
    if (definition.tint === "grass") {
      // The soil under a turf block keeps its own colour; the side tile marks its soil pixels as untinted.
      if (face === "bottom") return WHITE;
      return [tints.grass[index]!, tints.grass[index + 1]!, tints.grass[index + 2]!];
    }
    // Every leaf block leans a little lighter or darker so canopies read as dappled, not flat.
    const dapple = 0.9 + hash3(x, y, z, 77) * 0.2;
    if (definition.tint === "pine") { const t = hash3(x, y, z, 79); return [(PINE_DEEP[0] + (PINE_LIGHT[0] - PINE_DEEP[0]) * t) * dapple, (PINE_DEEP[1] + (PINE_LIGHT[1] - PINE_DEEP[1]) * t) * dapple, (PINE_DEEP[2] + (PINE_LIGHT[2] - PINE_DEEP[2]) * t) * dapple]; }
    if (definition.tint === "amber") { const t = hash3(x, y, z, 78); return [(AMBER_DEEP[0] + (AMBER_LIGHT[0] - AMBER_DEEP[0]) * t) * dapple, (AMBER_DEEP[1] + (AMBER_LIGHT[1] - AMBER_DEEP[1]) * t) * dapple, (AMBER_DEEP[2] + (AMBER_LIGHT[2] - AMBER_DEEP[2]) * t) * dapple]; }
    return [tints.foliage[index]! * dapple, tints.foliage[index + 1]! * dapple, tints.foliage[index + 2]! * dapple];
  };
  let maxHeight = 0;
  for (let column = 0; column < CHUNK * CHUNK; column += 1) if ((chunk.heights[column] ?? -1) > maxHeight) maxHeight = chunk.heights[column]!;
  const topY = Math.min(HEIGHT - 1, maxHeight + 1);
  for (let y = 0; y <= topY; y += 1) for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
    const id = chunk.blocks[chunkIndex(lx, y, lz)] ?? AIR;
    if (id === AIR) continue;
    const definition = blockById(id);
    const x = x0 + lx;
    const z = z0 + lz;
    const biome = chunk.biomes[lz * CHUNK + lx] ?? BIOME.plains;
    // Things that give off light are drawn at least as bright as their own glow, so an embercap or an
    // amber vein shows in the dark rather than only lighting what is around it.
    const glow = definition.light > 0 ? Math.min(15, definition.light + 6) / 15 : 0;
    if (definition.shape === "cross") {
      const sampled = blockLightSample(world, x, y, z);
      // The topmost length of a ribbonweed stand tapers to its tips.
      const tile = id === RIBBONWEED && world.get(x, y + 1, z) !== RIBBONWEED ? TILE.ribbonweedTip : definition.tiles.top;
      cutout.cross(x, y, z, tileUv(tile), glow > sampled[1] ? [sampled[0], glow] : sampled, tintFor(definition, lx, lz, x, y, z, "top"));
      continue;
    }
    if (definition.shape === "torch") {
      // A taper is a torch cut short: the same column, eleven pixels of its own tile.
      // Held by a wall and not a floor, it leans out from the wall.
      cutout.torch(x, y, z, tileUv(definition.tiles.top), [world.skyLight(x, y, z) / 15, 1], id === TAPER ? 11 : 13, torchLean((dx, dy, dz) => blockById(world.get(x + dx, y + dy, z + dz)).solid));
      continue;
    }
    if (definition.shape === "crop") {
      cutout.hash(x, y, z, tileUv(definition.tiles.top), blockLightSample(world, x, y, z), WHITE);
      continue;
    }
    if (definition.shape === "track") {
      const shape = trackShape((tx, ty, tz) => world.get(tx, ty, tz), x, y, z);
      if (shape === null) continue;
      const bend = shape.b !== (shape.a + 2) % 4;
      // Heights by corner (north-west, north-east, south-east, south-west): the two on a climbing end stand a block up.
      const lift = 1 / 16;
      const raised = (facing: number): number => shape.high === facing ? 1 + lift : lift;
      const heights: [number, number, number, number] = shape.high === null ? [lift, lift, lift, lift]
        : shape.high === 0 || shape.high === 2 ? [raised(0), raised(0), raised(2), raised(2)] : [raised(3), raised(1), raised(1), raised(3)];
      const sampled = blockLightSample(world, x, y, z);
      const tile = bend ? definition.tiles.side : definition.tiles.top;
      // A straight is drawn north-south and a bend north-to-east; west-and-north is the bend turned three times.
      const turns = bend ? (shape.a === 0 && shape.b === 3 ? 3 : shape.a) : shape.a === 1 ? 1 : 0;
      cutout.track(x, y, z, tileUv(tile), heights, turns, glow > sampled[1] ? [sampled[0], glow] : sampled);
      continue;
    }
    if (definition.shape !== "cube" && definition.shape !== "liquid") {
      // Box-built shapes: every box face is drawn unless it lies flush against a cell-filling neighbour.
      const boxes = renderBoxes(definition, linkMask(definition, (dx, dz) => world.get(x + dx, y, z + dz)));
      const own = blockLightSample(world, x, y, z);
      const builder = definition.shape === "slab" && definition.doubled !== null || definition.shape === "stairs" || definition.shape === "fence" || definition.shape === "gate" || definition.shape === "hatch" || definition.shape === "fire" || definition.shape === "chute" ? opaque : cutout;
      if (definition.shape === "fire") cutout.flame(x, y, z, tileUv(TILE.flame), world.skyLight(x, y, z) / 15);
      const squash = definition.shape === "slab" && definition.doubled === null;
      // A plant standing in the top of the water keeps the water's surface round it.
      if (definition.fluid === "water" && blockById(world.get(x, y + 1, z)).fluid !== "water") {
        const up = FACES.find((face) => face.normal[1] === 1)!;
        water.surfaceQuad(x, y, z, up, tileUv(blockById(WATER).tiles.top), blockLightSample(world, x, y + 1, z), WHITE, (cx, cz) => liquidCorner(world, x + cx, y, z + cz, "water"));
      }
      for (const box of boxes) for (const face of FACES) {
        const axis = face.normal[0] !== 0 ? 0 : face.normal[1] !== 0 ? 1 : 2;
        const positive = face.normal[axis]! > 0;
        // Amber thread is a line on the floor: only its upper face is drawn.
        if (definition.amber === "thread" && !(axis === 1 && positive)) continue;
        // A floatleaf is a leaf, not a slab: it has an upper side and an under side and no edge to speak of.
        if (id === FLOATLEAF && axis !== 1) continue;
        const flush = positive ? box[axis + 3]! >= 1 : box[axis]! <= 0;
        const nx = x + face.normal[0];
        const ny = y + face.normal[1];
        const nz = z + face.normal[2];
        let light = own;
        if (flush) {
          const neighbour = world.get(nx, ny, nz);
          const neighbourDefinition = blockById(neighbour);
          if (neighbourDefinition.opaque && neighbourDefinition.solid) continue;
          // Slabs and soil laid side by side hide the seam between them.
          if (neighbour === id && definition.shape === "slab" && axis !== 1) continue;
          light = blockLightSample(world, nx, ny, nz);
        } else if (!occludes(world, nx, ny, nz)) {
          const outer = blockLightSample(world, nx, ny, nz);
          light = [Math.max(own[0], outer[0]), Math.max(own[1], outer[1])];
        }
        // A shunt's arm wears one tile on its head plate and another on its shaft, whichever way it points.
        const tile = definition.shape === "arm" ? (box === boxes[0] ? definition.tiles.top : definition.tiles.side) : face.tile === "top" ? definition.tiles.top : face.tile === "bottom" ? definition.tiles.bottom : definition.tiles.side;
        // Faces tucked inside the cell (a stair's riser, a rail's underside) sit in a little shade.
        const shade = flush ? 1 : axis === 1 && positive ? 0.97 : 0.88;
        // Floatleaves lie on the water each its own way round.
        const turn = id === FLOATLEAF ? Math.floor(hash3(x, 5, z, 4711) * 4) & 3 : 0;
        builder.boxFace(x, y, z, box, face, tileUv(tile), light, shade, tintFor(definition, lx, lz, x, y, z, face.tile), squash, turn);
      }
      continue;
    }
    const snowy = id === GRASS && biome === BIOME.snowy;
    for (const face of FACES) {
      const nx = x + face.normal[0];
      const ny = y + face.normal[1];
      const nz = z + face.normal[2];
      const neighbour = world.get(nx, ny, nz);
      const neighbourDefinition = blockById(neighbour);
      if (definition.liquid) {
        if (neighbourDefinition.fluid === definition.fluid) continue;
        // A thin flow under a ceiling still shows its surface; sides against solid rock never do.
        if (face.normal[1] !== 1 && neighbourDefinition.opaque && neighbourDefinition.solid) continue;
        if (face.normal[1] === 1 && neighbourDefinition.opaque && neighbourDefinition.solid && definition.level === 0) continue;
        if (face.normal[1] === -1 && neighbourDefinition.solid) continue;
        const uv = tileUv(definition.tiles.top);
        const light = blockLightSample(world, nx, ny, nz);
        // The surface dips with the flow: every corner averages the liquid cells that meet there.
        water.surfaceQuad(x, y, z, face, uv, light, WHITE, (cx, cz) => liquidCorner(world, x + cx, y, z + cz, definition.fluid));
        continue;
      }
      if (neighbourDefinition.opaque && neighbourDefinition.solid) continue;
      // Glass, ice and water hide faces between equal neighbours; leaves keep every face so holes never line up.
      if (!definition.opaque && neighbour === id && definition.tint === "none") continue;
      if (neighbourDefinition.fluid === "water" && !definition.opaque && definition.solid && face.normal[1] === 1) continue;
      const ao: [number, number, number, number] = [3, 3, 3, 3];
      const light: (readonly [number, number])[] = [];
      for (let corner = 0; corner < 4; corner += 1) {
        const spec = face.ao[corner]!;
        ao[corner] = vertexAo(world, x, y, z, spec[0], spec[1]);
        const sampled = vertexLight(world, x, y, z, face.normal, spec[0], spec[1]);
        light.push(glow > sampled[1] ? [sampled[0], glow] : sampled);
      }
      let tile = face.tile === "top" ? definition.tiles.top : face.tile === "bottom" ? definition.tiles.bottom : face.tile === "front" ? definition.tiles.front : definition.tiles.side;
      if (snowy) tile = face.tile === "top" ? TILE.snow : face.tile === "bottom" ? TILE.dirt : TILE.grassSideSnow;
      if (definition.amber === "shunt") {
        // A shunt's tiles follow the way it points: its working face ahead, its back behind.
        const [sx, sy, sz] = SHUNT_DIRECTIONS[shuntDirection(id)]!;
        const along = face.normal[0] * sx + face.normal[1] * sy + face.normal[2] * sz;
        tile = along > 0 ? definition.tiles.top : along < 0 ? definition.tiles.bottom : definition.tiles.side;
      }
      const tint = snowy ? WHITE : tintFor(definition, lx, lz, x, y, z, face.tile);
      const builder = definition.opaque ? opaque : cutout;
      builder.quad(x, y, z, face, tileUv(tile), ao, light, tint, 0, definition.key === "cactus" && face.normal[1] === 0 ? 1 / 16 : 0, neighbourDefinition.fluid === "water" && face.normal[1] !== -1);
    }
  }
  return Object.freeze({ opaque: opaque.build(x0, z0), cutout: cutout.build(x0, z0), water: water.build(x0, z0) });
}

/** Blocks shown as a small 3D model in the hand, as drops and in the pack; everything else is a flat sprite. */
export function hasModel(definition: BlockDefinition): boolean {
  return definition.shape === "cube" || definition.shape === "slab" || definition.shape === "stairs" || definition.shape === "fence" || definition.shape === "gate" || definition.shape === "hatch" || definition.shape === "bush" || definition.shape === "lantern" || definition.shape === "skep" || definition.shape === "hanging" || definition.shape === "chute";
}

/** Fence posts are shown with one rail either side wherever they stand alone (hand, drops, icons). */
export const MODEL_FENCE_MASK = 0b1010;

const MODEL_SHADES: readonly number[] = Object.freeze([1, 0.55, 0.72, 0.72, 0.86, 0.86]);

/** A block's boxes as a standalone mesh centred on the origin, with face shading baked into the vertex colour. */
export function meshBlockModel(definition: BlockDefinition, tileUv: TileUv, tint: readonly [number, number, number]): ChunkGeometry {
  const builder = new GeometryBuilder();
  const boxes = renderBoxes(definition, definition.shape === "fence" ? MODEL_FENCE_MASK : 0);
  const squash = definition.shape === "slab" && definition.doubled === null;
  for (const box of boxes) FACES.forEach((face, index) => {
    const tile = face.tile === "top" ? definition.tiles.top : face.tile === "bottom" ? definition.tiles.bottom : face.tile === "front" ? definition.tiles.front : definition.tiles.side;
    const shade = MODEL_SHADES[index]!;
    const tinted = definition.tint !== "none" && !(definition.tint === "grass" && face.tile === "bottom");
    builder.boxFace(-0.5, -0.5, -0.5, box, face, tileUv(tile), [1, 1], 1, tinted ? [tint[0] * shade, tint[1] * shade, tint[2] * shade] : [shade, shade, shade], squash);
  });
  return builder.build();
}

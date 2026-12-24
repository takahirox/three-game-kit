/**
 * Infinite chunked voxel world with a sparse edit journal, block entities, flood-fill sky and block
 * lighting, and a grid ray walk. Authority-neutral: no DOM, no Three.js.
 */
import { AIR, BEDROCK, LOG, SNOW_LAYER, WATER, blockById, fluidHeight, type BlockDefinition } from "./blocks.js";
import type { LootStack, Structure, StructureKind } from "./structures.js";
import { FULL_BOXES, NO_BOXES, collisionBoxes, linkMask, selectionBoxes, torchLean, type Box } from "./shapes.js";
import { CHUNK, CHUNK_VOLUME, HEIGHT, SEA_LEVEL, TerrainGenerator, chunkIndex, chunkKey, type BiomeId } from "./terrain.js";

export interface Vec3 { readonly x: number; readonly y: number; readonly z: number; }
export interface BlockHit { readonly x: number; readonly y: number; readonly z: number; readonly id: number; readonly normal: Vec3; readonly distance: number; }
export type BlockListener = (x: number, y: number, z: number) => void;
export type ChunkListener = (cx: number, cz: number, kind: "loaded" | "unloaded" | "dirty") => void;

export interface FurnaceState {
  input: ItemSlotData | null;
  fuel: ItemSlotData | null;
  output: ItemSlotData | null;
  /** Remaining burn ticks of the current fuel item and the total it started with. */
  burn: number;
  burnTotal: number;
  progress: number;
}

export interface ItemSlotData { key: string; count: number; damage: number; }
export interface ChestState { kind: "chest"; slots: (ItemSlotData | null)[]; }
export type BlockEntityState = FurnaceState | ChestState;
export function isChestState(state: BlockEntityState | undefined): state is ChestState { return state !== undefined && (state as ChestState).kind === "chest"; }

export class Chunk {
  readonly blocks = new Uint8Array(CHUNK_VOLUME);
  /** High nibble sky light, low nibble block light. */
  readonly light = new Uint8Array(CHUNK_VOLUME);
  readonly biomes = new Uint8Array(CHUNK * CHUNK);
  /** Highest non-air block per column, -1 if empty. */
  readonly heights = new Int16Array(CHUNK * CHUNK).fill(-1);
  constructor(readonly cx: number, readonly cz: number) {}
}

const NEIGHBOURS: readonly (readonly [number, number, number])[] = Object.freeze([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]);

function posKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

/** Cells along a chunk's side in its skyline: each is four blocks square. */
export const SKYLINE_CELLS = 4;
/** Which blocks stand in a skyline (solid things, liquids and lying snow, not plants or fittings), and which of them are parts of trees. */
const STANDS = new Uint8Array(256);
const TREE_PART = new Uint8Array(256);
const SEEN_AS = new Uint8Array(256);
/** Blocks that burn brightly enough to be made out from afar. */
const BEACON = new Uint8Array(256);
/** Bytes a skyline keeps for each cell: ground height and id, top height and id, and the height of the highest light burning in the open (0 for none). */
export const SKYLINE_STRIDE = 5;
for (let id = 1; id < 256; id += 1) {
  const definition = blockById(id);
  if (definition.id !== id) continue;
  if (definition.solid || definition.liquid || id === SNOW_LAYER) STANDS[id] = 1;
  // Things that grow or float in water are the water they stand in, from afar.
  SEEN_AS[id] = definition.fluid === "water" && !definition.liquid ? WATER : id;
  if (SEEN_AS[id] === WATER) STANDS[id] = 1;
  if (definition.light >= 12 && !definition.liquid) BEACON[id] = 1;
  if (definition.key.endsWith("_leaves") || definition.key.endsWith("_log")) TREE_PART[id] = 1;
}

/**
 * A chunk as the long view needs to remember it: for each four-block cell, the ground under the cell's middle
 * (height, block id — under any tree standing there), the tallest thing standing anywhere in the cell (height, block id),
 * and how high the highest light stands that burns under the open sky there.
 */
function skylineOf(chunk: Chunk): Uint8Array {
  const out = new Uint8Array(SKYLINE_CELLS * SKYLINE_CELLS * SKYLINE_STRIDE);
  const stands = (lx: number, lz: number): number => {
    let y = chunk.heights[lz * CHUNK + lx] ?? -1;
    while (y > 0 && STANDS[chunk.blocks[chunkIndex(lx, y, lz)]!] === 0) y -= 1;
    return Math.max(0, y);
  };
  const size = CHUNK / SKYLINE_CELLS;
  for (let b = 0; b < SKYLINE_CELLS; b += 1) for (let a = 0; a < SKYLINE_CELLS; a += 1) {
    const sx = a * size + (size >> 1); const sz = b * size + (size >> 1);
    let ground = stands(sx, sz);
    while (ground > 0) { const id = chunk.blocks[chunkIndex(sx, ground, sz)]!; if (STANDS[id] === 1 && TREE_PART[id] === 0) break; ground -= 1; }
    let top = ground; let topId = chunk.blocks[chunkIndex(sx, ground, sz)]!; let beacon = 0;
    for (let dz = 0; dz < size; dz += 1) for (let dx = 0; dx < size; dx += 1) {
      const lx = a * size + dx; const lz = b * size + dz;
      const y = stands(lx, lz);
      if (y > top) { top = y; topId = chunk.blocks[chunkIndex(lx, y, lz)]!; }
      // A light counts where nothing stands over it: the topmost block of its column, or the one a torch is set on.
      const open = chunk.heights[lz * CHUNK + lx] ?? -1;
      if (open > beacon && BEACON[chunk.blocks[chunkIndex(lx, open, lz)]!] === 1) beacon = open;
    }
    const offset = (b * SKYLINE_CELLS + a) * SKYLINE_STRIDE;
    out[offset] = ground; out[offset + 1] = SEEN_AS[chunk.blocks[chunkIndex(sx, ground, sz)]!]!; out[offset + 2] = top; out[offset + 3] = SEEN_AS[topId]!; out[offset + 4] = beacon;
  }
  return out;
}

export class World {
  readonly generator: TerrainGenerator;
  private readonly chunks = new Map<string, Chunk>();
  /** Persistent journal of edits per chunk key: local index → block id. Survives chunk unloads. */
  private readonly journal = new Map<string, Map<number, number>>();
  /** What a changed chunk looked like from afar when it was last let go: see `skylineOf`. */
  private readonly skylines = new Map<string, Uint8Array>();
  /** How many times each chunk has been changed this sitting: see `skylineStamp`. */
  private readonly revisions = new Map<string, number>();
  /** Changed chunks whose skyline has not been taken yet, because the changes came out of a save. */
  private readonly staleSkylines = new Map<string, readonly [number, number]>();
  readonly blockEntities = new Map<string, BlockEntityState>();
  private readonly blockListeners = new Set<BlockListener>();
  private readonly chunkListeners = new Set<ChunkListener>();
  private readonly dirtyChunks = new Set<string>();
  private lightQueue: number[] = [];

  constructor(readonly seed: number) {
    this.generator = new TerrainGenerator(seed);
  }

  /** Landmark lookups, straight from the terrain generator. */
  nearestStructure(x: number, z: number, cells?: number, kind?: StructureKind): Structure | null { return this.generator.nearestStructure(Math.floor(x), Math.floor(z), cells, kind); }
  structureAt(x: number, z: number): Structure | null { return this.generator.structureAt(Math.floor(x), Math.floor(z)); }
  lootAt(x: number, y: number, z: number): readonly (LootStack | null)[] | null { return this.generator.lootAt(x, y, z); }

  // --- Chunk access ---------------------------------------------------------------

  get loadedChunkCount(): number { return this.chunks.size; }
  get editCount(): number { let total = 0; for (const edits of this.journal.values()) total += edits.size; return total; }

  chunkAt(cx: number, cz: number): Chunk | undefined {
    return this.chunkFor(cx, cz);
  }

  // Block and light lookups come in runs over one chunk or the seam between two, so the last chunk
  // found in each of four slots (by the parity of its coordinates) is remembered: neighbours never
  // share a slot, and a hit skips building a string key for the map.
  private readonly slotCx = new Int32Array(4);
  private readonly slotCz = new Int32Array(4);
  private readonly slotChunk: (Chunk | undefined | null)[] = [null, null, null, null];

  private chunkFor(cx: number, cz: number): Chunk | undefined {
    const slot = (cx & 1) | ((cz & 1) << 1);
    const held = this.slotChunk[slot];
    if (held !== null && this.slotCx[slot] === cx && this.slotCz[slot] === cz) return held;
    const chunk = this.chunks.get(chunkKey(cx, cz));
    this.slotCx[slot] = cx;
    this.slotCz[slot] = cz;
    this.slotChunk[slot] = chunk;
    return chunk;
  }

  /** Forgets remembered lookups; called whenever a chunk is added or removed. */
  private forgetSlots(): void {
    this.slotChunk.fill(null);
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  loadedChunks(): IterableIterator<Chunk> {
    return this.chunks.values();
  }

  /** Generates (or returns) a chunk, re-applies journaled edits, and seeds its lighting. */
  ensureChunk(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing !== undefined) return existing;
    const chunk = new Chunk(cx, cz);
    this.generator.generate(cx, cz, chunk.blocks, chunk.biomes);
    const edits = this.journal.get(key);
    if (edits !== undefined) for (const [index, id] of edits) chunk.blocks[index] = id;
    this.chunks.set(key, chunk);
    this.forgetSlots();
    this.recomputeHeights(chunk);
    this.seedLight(chunk);
    this.propagateLight();
    this.markDirty(cx, cz);
    for (const listener of this.chunkListeners) listener(cx, cz, "loaded");
    return chunk;
  }

  unloadChunk(cx: number, cz: number): boolean {
    const key = chunkKey(cx, cz);
    const leaving = this.chunks.get(key);
    if (leaving === undefined) return false;
    // A chunk that has been changed leaves its skyline behind, so the long view can show it as it was left.
    if ((this.journal.get(key)?.size ?? 0) > 0) { this.skylines.set(key, skylineOf(leaving)); this.staleSkylines.delete(key); }
    this.chunks.delete(key);
    this.forgetSlots();
    this.dirtyChunks.delete(key);
    for (const listener of this.chunkListeners) listener(cx, cz, "unloaded");
    return true;
  }

  /** The skyline a changed chunk left behind, if it has been taken: sixteen cells of [ground height, ground id, top height, top id, beacon height]. */
  skyline(cx: number, cz: number): Uint8Array | undefined { return this.skylines.get(chunkKey(cx, cz)); }

  /** A changed chunk's skyline as it stands this moment: taken afresh from a loaded chunk, otherwise the one it left behind. */
  skylineNow(cx: number, cz: number): Uint8Array | undefined {
    const key = chunkKey(cx, cz);
    if ((this.journal.get(key)?.size ?? 0) === 0) return undefined;
    const chunk = this.chunks.get(key);
    return chunk !== undefined ? skylineOf(chunk) : this.skylines.get(key);
  }

  /** A number that differs whenever a chunk's skyline may: 0 for a chunk never changed. For those who keep a drawing of it. */
  skylineStamp(key: string): number {
    if (!this.journal.has(key)) return 0;
    return 1 + (this.revisions.get(key) ?? 0) * 4 + (this.chunks.has(key) ? 2 : 0) + (this.skylines.has(key) ? 1 : 0);
  }

  /**
   * Takes the skyline of one changed, unloaded chunk within `radius` chunks that has none yet, by generating it to one
   * side and laying its journal over it. Returns the chunk's coordinates, or null when none is owed.
   */
  takeStaleSkyline(centerX: number, centerZ: number, radius: number): readonly [number, number] | null {
    // Nearest first: what is closest is what is looked at.
    const owed = [...this.staleSkylines].filter(([, [cx, cz]]) => Math.max(Math.abs(cx - centerX), Math.abs(cz - centerZ)) <= radius);
    owed.sort((a, b) => Math.max(Math.abs(a[1][0] - centerX), Math.abs(a[1][1] - centerZ)) - Math.max(Math.abs(b[1][0] - centerX), Math.abs(b[1][1] - centerZ)));
    for (const [key, [cx, cz]] of owed) {
      this.staleSkylines.delete(key);
      // A loaded chunk leaves its own skyline when it goes.
      if (this.chunks.has(key)) continue;
      const edits = this.journal.get(key);
      if (edits === undefined || edits.size === 0) continue;
      const scratch = new Chunk(cx, cz);
      this.generator.generate(cx, cz, scratch.blocks, scratch.biomes);
      for (const [index, id] of edits) scratch.blocks[index] = id;
      this.recomputeHeights(scratch);
      this.skylines.set(key, skylineOf(scratch));
      return [cx, cz];
    }
    return null;
  }

  /** Unloads every chunk farther than `radius` chunks (Chebyshev) from the given chunk. */
  unloadBeyond(centerX: number, centerZ: number, radius: number): number {
    let count = 0;
    for (const chunk of [...this.chunks.values()]) {
      if (Math.max(Math.abs(chunk.cx - centerX), Math.abs(chunk.cz - centerZ)) > radius && this.unloadChunk(chunk.cx, chunk.cz)) count += 1;
    }
    return count;
  }

  takeDirtyChunks(): string[] {
    const result = [...this.dirtyChunks];
    this.dirtyChunks.clear();
    return result;
  }

  private markDirty(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    if (!this.chunks.has(key)) return;
    // Listeners (the renderer) keep their own dedupe set, so every edit notifies even while a previous
    // dirty mark is still pending in `dirtyChunks` for pull-style consumers.
    this.dirtyChunks.add(key);
    for (const listener of this.chunkListeners) listener(cx, cz, "dirty");
  }

  private markDirtyAround(x: number, y: number, z: number): void {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const lx = x - cx * CHUNK;
    const lz = z - cz * CHUNK;
    this.markDirty(cx, cz);
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK - 1) this.markDirty(cx, cz + 1);
    if (lx === 0 && lz === 0) this.markDirty(cx - 1, cz - 1);
    if (lx === 0 && lz === CHUNK - 1) this.markDirty(cx - 1, cz + 1);
    if (lx === CHUNK - 1 && lz === 0) this.markDirty(cx + 1, cz - 1);
    if (lx === CHUNK - 1 && lz === CHUNK - 1) this.markDirty(cx + 1, cz + 1);
    void y;
  }

  // --- Block access -----------------------------------------------------------------

  get(x: number, y: number, z: number): number {
    if (y < 0) return BEDROCK;
    if (y >= HEIGHT) return AIR;
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    if (chunk === undefined) return AIR;
    return chunk.blocks[chunkIndex(x & 15, y, z & 15)] ?? AIR;
  }

  definition(x: number, y: number, z: number): BlockDefinition {
    return blockById(this.get(x, y, z));
  }

  isSolid(x: number, y: number, z: number): boolean {
    return blockById(this.get(x, y, z)).solid;
  }

  private readonly maskLookup = { x: 0, y: 0, z: 0 };
  private readonly maskAt = (dx: number, dz: number): number => this.get(this.maskLookup.x + dx, this.maskLookup.y, this.maskLookup.z + dz);

  /** Fence connection mask at a position (0 for every other shape). */
  connectionMask(x: number, y: number, z: number, definition: BlockDefinition): number {
    if (definition.shape === "torch") {
      // A torch's mask says which wall it leans from: 0 for none (it stands), then 1 north, 2 east, 3 south, 4 west.
      const lean = torchLean((dx, dy, dz) => this.isSolid(x + dx, y + dy, z + dz));
      return lean === null ? 0 : lean[1] === -1 ? 1 : lean[0] === 1 ? 2 : lean[1] === 1 ? 3 : 4;
    }
    if (definition.shape !== "fence" && definition.shape !== "pane" && definition.shape !== "hanging") return 0;
    this.maskLookup.x = x; this.maskLookup.y = y; this.maskLookup.z = z;
    return linkMask(definition, this.maskAt);
  }

  /** Block-local boxes bodies collide with at a position; empty for air, plants and liquids. */
  collisionAt(x: number, y: number, z: number): readonly Box[] {
    const definition = blockById(this.get(x, y, z));
    if (!definition.solid) return NO_BOXES;
    if (definition.shape === "cube") return FULL_BOXES;
    return collisionBoxes(definition, this.connectionMask(x, y, z, definition));
  }

  /** Block-local boxes the crosshair can hit at a position. */
  selectionAt(x: number, y: number, z: number): readonly Box[] {
    const definition = blockById(this.get(x, y, z));
    if (definition.shape === "cube") return FULL_BOXES;
    return selectionBoxes(definition, this.connectionMask(x, y, z, definition));
  }

  /** True when a point lies inside liquid: anywhere in a source or a fed column, below the surface of a thin flow. */
  submerged(px: number, py: number, pz: number): boolean {
    const x = Math.floor(px); const y = Math.floor(py); const z = Math.floor(pz);
    const definition = blockById(this.get(x, y, z));
    if (definition.fluid === null) return false;
    if (definition.level === 0 || blockById(this.get(x, y + 1, z)).fluid === definition.fluid) return true;
    return py - y < fluidHeight(definition);
  }

  isLiquid(x: number, y: number, z: number): boolean {
    return blockById(this.get(x, y, z)).liquid;
  }

  isLoaded(x: number, z: number): boolean {
    return this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK)) !== undefined;
  }

  biomeAt(x: number, z: number): BiomeId {
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    if (chunk !== undefined) return (chunk.biomes[(z & 15) * CHUNK + (x & 15)] ?? 2) as BiomeId;
    return this.generator.column(x, z).biome;
  }

  /** Sky light 0–15 (before daylight scaling) and block light 0–15 at a position. */
  skyLight(x: number, y: number, z: number): number {
    if (y >= HEIGHT) return 15;
    if (y < 0) return 0;
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    return chunk === undefined ? 15 : (chunk.light[chunkIndex(x & 15, y, z & 15)] ?? 0) >> 4;
  }

  blockLight(x: number, y: number, z: number): number {
    if (y >= HEIGHT || y < 0) return 0;
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    return chunk === undefined ? 0 : (chunk.light[chunkIndex(x & 15, y, z & 15)] ?? 0) & 15;
  }

  /** Highest non-air block in a column of a loaded chunk, or the generated height when unloaded. */
  heightAt(x: number, z: number): number {
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    if (chunk === undefined) return this.generator.column(x, z).height;
    return chunk.heights[(z & 15) * CHUNK + (x & 15)] ?? -1;
  }

  /** Sets a block, journals the edit, updates lighting and heights, and notifies listeners. */
  set(x: number, y: number, z: number, id: number): boolean {
    if (y < 0 || y >= HEIGHT) return false;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (chunk === undefined) return false;
    const index = chunkIndex(x & 15, y, z & 15);
    const previous = chunk.blocks[index] ?? AIR;
    if (previous === id) return false;
    chunk.blocks[index] = id;
    const key = chunkKey(cx, cz);
    let edits = this.journal.get(key);
    if (edits === undefined) { edits = new Map(); this.journal.set(key, edits); }
    edits.set(index, id);
    this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1);
    const column = (z & 15) * CHUNK + (x & 15);
    if (id !== AIR && y > (chunk.heights[column] ?? -1)) chunk.heights[column] = y;
    else if (id === AIR && y === chunk.heights[column]) { let top = y - 1; while (top >= 0 && chunk.blocks[chunkIndex(x & 15, top, z & 15)] === AIR) top -= 1; chunk.heights[column] = top; }
    if (previous !== AIR && blockById(previous).light === 0 && id === AIR) { /* nothing */ }
    this.blockEntities.delete(posKey(x, y, z));
    this.updateLightAfterEdit(x, y, z, blockById(previous), blockById(id));
    this.markDirtyAround(x, y, z);
    for (const listener of this.blockListeners) listener(x, y, z);
    return true;
  }

  /** Persistence: every journaled edit as [cx, cz, index, id, index, id, ...] groups. */
  serializeEdits(): number[][] {
    const result: number[][] = [];
    for (const [key, edits] of [...this.journal].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (edits.size === 0) continue;
      const [cx, cz] = key.split(",").map(Number) as [number, number];
      const group = [cx, cz];
      for (const [index, id] of [...edits].sort((a, b) => a[0] - b[0])) group.push(index, id);
      result.push(group);
    }
    return result;
  }

  applyEdits(groups: readonly (readonly number[])[]): number {
    let applied = 0;
    for (const group of groups) {
      if (group.length < 4) continue;
      const cx = group[0]!;
      const cz = group[1]!;
      if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cz)) continue;
      const key = chunkKey(cx, cz);
      let edits = this.journal.get(key);
      if (edits === undefined) { edits = new Map(); this.journal.set(key, edits); }
      this.staleSkylines.set(key, [cx, cz]);
      for (let cursor = 2; cursor + 1 < group.length; cursor += 2) {
        const index = group[cursor]!;
        const id = group[cursor + 1]!;
        if (!Number.isSafeInteger(index) || index < 0 || index >= CHUNK_VOLUME || !Number.isSafeInteger(id) || id < 0 || id > 255) continue;
        edits.set(index, id);
        applied += 1;
      }
    }
    return applied;
  }

  serializeBlockEntities(): readonly (readonly [string, BlockEntityState])[] {
    return [...this.blockEntities].map(([key, state]) => {
      if (isChestState(state)) return [key, { kind: "chest", slots: state.slots.map((slot) => (slot === null ? null : { ...slot })) }] as const;
      return [key, { input: state.input === null ? null : { ...state.input }, fuel: state.fuel === null ? null : { ...state.fuel }, output: state.output === null ? null : { ...state.output }, burn: state.burn, burnTotal: state.burnTotal, progress: state.progress }] as const;
    });
  }

  /** Drops every loaded chunk and journal entry; used when starting a fresh world. */
  reset(): void {
    for (const chunk of [...this.chunks.values()]) this.unloadChunk(chunk.cx, chunk.cz);
    this.journal.clear();
    this.skylines.clear();
    this.staleSkylines.clear();
    this.blockEntities.clear();
    this.dirtyChunks.clear();
    this.lightQueue = [];
    this.litChunks.clear();
    this.lastLitKey = -1;
    this.forgetSlots();
  }

  subscribe(listener: BlockListener): () => void {
    this.blockListeners.add(listener);
    return () => this.blockListeners.delete(listener);
  }

  subscribeChunks(listener: ChunkListener): () => void {
    this.chunkListeners.add(listener);
    return () => this.chunkListeners.delete(listener);
  }

  // --- Queries ----------------------------------------------------------------------

  private recomputeHeights(chunk: Chunk): void {
    for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
      let top = HEIGHT - 1;
      while (top >= 0 && chunk.blocks[chunkIndex(lx, top, lz)] === AIR) top -= 1;
      chunk.heights[lz * CHUNK + lx] = top;
    }
  }

  topSolid(x: number, z: number): number {
    for (let y = HEIGHT - 1; y >= 0; y -= 1) if (blockById(this.get(x, y, z)).solid) return y;
    return -1;
  }

  /** Flat grass near the origin, above sea level, with head room. Scans generated column data first, then loads the winning chunk. */
  findSpawn(): Vec3 {
    let best: Vec3 | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let radius = 0; radius <= 320 && best === null; radius += 8) {
      for (let dx = -radius; dx <= radius; dx += 8) for (let dz = -radius; dz <= radius; dz += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const column = this.generator.column(dx, dz);
        if (column.height <= SEA_LEVEL + 1 || column.height > SEA_LEVEL + 24 || column.biome === 0 || column.biome === 1 || column.biome === 8 || column.biome === 5 || column.biome === 6 || column.biome === 7) continue;
        let flat = true;
        for (let nx = -3; nx <= 3 && flat; nx += 1) for (let nz = -3; nz <= 3; nz += 1) {
          if (Math.abs(this.generator.column(dx + nx, dz + nz).height - column.height) > 1) { flat = false; break; }
        }
        if (!flat) continue;
        const score = dx * dx + dz * dz;
        if (score < bestScore) { bestScore = score; best = { x: dx + 0.5, y: column.height + 1, z: dz + 0.5 }; }
      }
    }
    const candidate = best ?? { x: 0.5, y: this.generator.column(0, 0).height + 1, z: 0.5 };
    const bx = Math.floor(candidate.x);
    const bz = Math.floor(candidate.z);
    this.ensureChunk(Math.floor(bx / CHUNK), Math.floor(bz / CHUNK));
    let top = this.topSolid(bx, bz);
    // Never spawn inside a tree trunk or under leaves: walk down to the ground block.
    while (top > 0 && this.get(bx, top, bz) === LOG) top -= 1;
    for (let y = top + 1; y <= top + 2; y += 1) if (this.get(bx, y, bz) !== AIR && !blockById(this.get(bx, y, bz)).replaceable) this.set(bx, y, bz, AIR);
    return { x: candidate.x, y: top + 1, z: candidate.z };
  }

  /** Nearest block of the given id to a point, scanning loaded chunks in expanding shells. */
  findNearest(id: number, origin: Vec3, maximumRadius = 48): Vec3 | null {
    const ox = Math.floor(origin.x);
    const oy = Math.floor(origin.y);
    const oz = Math.floor(origin.z);
    let best: Vec3 | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let radius = 0; radius <= maximumRadius; radius += 1) {
      for (let x = ox - radius; x <= ox + radius; x += 1) for (let z = oz - radius; z <= oz + radius; z += 1) {
        if (Math.max(Math.abs(x - ox), Math.abs(z - oz)) !== radius || !this.isLoaded(x, z)) continue;
        for (let y = 0; y < HEIGHT; y += 1) {
          if (this.get(x, y, z) !== id) continue;
          const distance = Math.abs(x - ox) + Math.abs(z - oz) + Math.abs(y - oy) * 0.5;
          if (distance < bestDistance) { bestDistance = distance; best = { x, y, z }; }
        }
      }
      if (best !== null && radius >= Math.min(maximumRadius, Math.ceil(bestDistance))) break;
    }
    return best;
  }

  /**
   * Amanatides–Woo grid traversal; inside each occupied cell the ray is tested against the block's own boxes,
   * so it slips past a fence post or over a slab. Liquids are transparent to the ray unless `hitLiquid` is set.
   */
  raycast(origin: Vec3, direction: Vec3, maximumDistance: number, hitLiquid = false): BlockHit | null {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = direction.x > 0 ? 1 : direction.x < 0 ? -1 : 0;
    const stepY = direction.y > 0 ? 1 : direction.y < 0 ? -1 : 0;
    const stepZ = direction.z > 0 ? 1 : direction.z < 0 ? -1 : 0;
    const deltaX = stepX === 0 ? Number.POSITIVE_INFINITY : Math.abs(1 / direction.x);
    const deltaY = stepY === 0 ? Number.POSITIVE_INFINITY : Math.abs(1 / direction.y);
    const deltaZ = stepZ === 0 ? Number.POSITIVE_INFINITY : Math.abs(1 / direction.z);
    let maxX = stepX === 0 ? Number.POSITIVE_INFINITY : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = stepY === 0 ? Number.POSITIVE_INFINITY : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = stepZ === 0 ? Number.POSITIVE_INFINITY : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;
    let normal: Vec3 = { x: 0, y: 0, z: 0 };
    let distance = 0;
    for (let iteration = 0; iteration < 256; iteration += 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && y >= 0 && y < HEIGHT) {
        const definition = blockById(id);
        if (!definition.liquid || hitLiquid) {
          if (definition.shape === "cube" || definition.liquid) {
            if (iteration > 0) return Object.freeze({ x, y, z, id, normal: Object.freeze(normal), distance });
          } else {
            const hit = this.raycastBoxes(origin, direction, x, y, z, this.selectionAt(x, y, z));
            if (hit !== null && hit.distance <= maximumDistance) return Object.freeze({ x, y, z, id, normal: Object.freeze(hit.normal), distance: hit.distance });
          }
        }
      }
      if (maxX < maxY && maxX < maxZ) { distance = maxX; x += stepX; maxX += deltaX; normal = { x: -stepX, y: 0, z: 0 }; }
      else if (maxY < maxZ) { distance = maxY; y += stepY; maxY += deltaY; normal = { x: 0, y: -stepY, z: 0 }; }
      else { distance = maxZ; z += stepZ; maxZ += deltaZ; normal = { x: 0, y: 0, z: -stepZ }; }
      if (distance > maximumDistance) return null;
      if (y < 0 || y >= HEIGHT) return null;
    }
    return null;
  }

  /** Nearest entry of a ray into any of a block's boxes (slab test); a ray that starts inside a box does not hit it. */
  private raycastBoxes(origin: Vec3, direction: Vec3, bx: number, by: number, bz: number, boxes: readonly Box[]): { distance: number; normal: Vec3 } | null {
    let best: { distance: number; normal: Vec3 } | null = null;
    for (const box of boxes) {
      let enter = -Infinity;
      let exit = Infinity;
      let axis = 0;
      let missed = false;
      for (let index = 0; index < 3; index += 1) {
        const o = index === 0 ? origin.x - bx : index === 1 ? origin.y - by : origin.z - bz;
        const d = index === 0 ? direction.x : index === 1 ? direction.y : direction.z;
        const lo = box[index]!;
        const hi = box[index + 3]!;
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { missed = true; break; } continue; }
        let t0 = (lo - o) / d;
        let t1 = (hi - o) / d;
        if (t0 > t1) { const swap = t0; t0 = t1; t1 = swap; }
        if (t0 > enter) { enter = t0; axis = index; }
        if (t1 < exit) exit = t1;
        if (enter > exit) { missed = true; break; }
      }
      if (missed || enter < 0 || enter > exit) continue;
      if (best !== null && enter >= best.distance) continue;
      const d = axis === 0 ? direction.x : axis === 1 ? direction.y : direction.z;
      const sign = d > 0 ? -1 : 1;
      best = { distance: enter, normal: { x: axis === 0 ? sign : 0, y: axis === 1 ? sign : 0, z: axis === 2 ? sign : 0 } };
    }
    return best;
  }

  // --- Lighting --------------------------------------------------------------------

  private lightAt(x: number, y: number, z: number): number {
    if (y >= HEIGHT) return 0xf0;
    if (y < 0) return 0;
    const chunk = this.chunkFor(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    return chunk === undefined ? -1 : chunk.light[chunkIndex(x & 15, y, z & 15)] ?? 0;
  }

  private setLight(x: number, y: number, z: number, packed: number): void {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const chunk = this.chunkFor(cx, cz);
    if (chunk === undefined) return;
    chunk.light[chunkIndex(x & 15, y, z & 15)] = packed;
    // A spread touches thousands of cells in a handful of chunks: note each chunk (and, on a seam, the
    // ones across it) once, and tell listeners when the spread is done.
    const lx = x & 15;
    const lz = z & 15;
    const west = lx === 0 ? -1 : 0; const east = lx === CHUNK - 1 ? 1 : 0;
    const north = lz === 0 ? -1 : 0; const south = lz === CHUNK - 1 ? 1 : 0;
    for (let dx = west; dx <= east; dx += 1) for (let dz = north; dz <= south; dz += 1) {
      const key = (cx + dx + 0x200000) * 0x400000 + (cz + dz + 0x200000);
      if (key === this.lastLitKey) continue;
      this.lastLitKey = key;
      this.litChunks.add(key);
    }
  }

  private readonly litChunks = new Set<number>();
  private lastLitKey = -1;

  /** Marks every chunk whose light changed since the last call as dirty. */
  private flushLitChunks(): void {
    for (const key of this.litChunks) this.markDirty(Math.floor(key / 0x400000) - 0x200000, (key % 0x400000) - 0x200000);
    this.litChunks.clear();
    this.lastLitKey = -1;
  }

  private push(x: number, y: number, z: number): void {
    this.lightQueue.push(x, y, z);
  }

  private seedLight(chunk: Chunk): void {
    const x0 = chunk.cx * CHUNK;
    const z0 = chunk.cz * CHUNK;
    for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
      let y = HEIGHT - 1;
      for (; y >= 0; y -= 1) {
        const definition = blockById(chunk.blocks[chunkIndex(lx, y, lz)] ?? AIR);
        if (definition.lightFilter > 0) break;
        chunk.light[chunkIndex(lx, y, lz)] = 0xf0;
      }
      // Every column edge between full light and the shaded part below spreads sideways from here.
      if (y + 1 < HEIGHT) this.push(x0 + lx, y + 1, z0 + lz);
      if (y >= 0) this.push(x0 + lx, y, z0 + lz);
    }
    for (let y = 0; y < HEIGHT; y += 1) for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
      const definition = blockById(chunk.blocks[chunkIndex(lx, y, lz)] ?? AIR);
      if (definition.light > 0) { const index = chunkIndex(lx, y, lz); chunk.light[index] = ((chunk.light[index] ?? 0) & 0xf0) | definition.light; this.push(x0 + lx, y, z0 + lz); }
    }
    // Border columns of neighbouring chunks re-spread into this fresh chunk.
    for (let lz = 0; lz < CHUNK; lz += 1) for (let lx = 0; lx < CHUNK; lx += 1) {
      if (lx !== 0 && lx !== CHUNK - 1 && lz !== 0 && lz !== CHUNK - 1) continue;
      const nx = lx === 0 ? x0 - 1 : lx === CHUNK - 1 ? x0 + CHUNK : x0 + lx;
      const nz = lz === 0 ? z0 - 1 : lz === CHUNK - 1 ? z0 + CHUNK : z0 + lz;
      if (!this.isLoaded(nx, nz)) continue;
      for (let y = 0; y < HEIGHT; y += 1) if (this.lightAt(nx, y, nz) > 0) this.push(nx, y, nz);
      if (lx === 0 || lx === CHUNK - 1) for (let y = 0; y < HEIGHT; y += 1) if (this.isLoaded(x0 + lx, nz) && this.lightAt(x0 + lx, y, nz) > 0) this.push(x0 + lx, y, nz);
    }
  }

  /** Breadth-first spread of both light channels from every queued position. */
  private propagateLight(): void {
    const queue = this.lightQueue;
    let head = 0;
    while (head < queue.length) {
      const x = queue[head]!;
      const y = queue[head + 1]!;
      const z = queue[head + 2]!;
      head += 3;
      const packed = this.lightAt(x, y, z);
      if (packed <= 0) continue;
      const sky = packed >> 4;
      const block = packed & 15;
      for (const [dx, dy, dz] of NEIGHBOURS) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (ny < 0 || ny >= HEIGHT) continue;
        const current = this.lightAt(nx, ny, nz);
        if (current < 0) continue;
        const filter = blockById(this.get(nx, ny, nz)).lightFilter;
        if (filter >= 15) continue;
        const nextSky = dy === -1 && sky === 15 && filter === 0 ? 15 : Math.max(0, sky - 1 - filter);
        const nextBlock = Math.max(0, block - 1 - filter);
        const currentSky = current >> 4;
        const currentBlock = current & 15;
        if (nextSky <= currentSky && nextBlock <= currentBlock) continue;
        this.setLight(nx, ny, nz, (Math.max(nextSky, currentSky) << 4) | Math.max(nextBlock, currentBlock));
        this.push(nx, ny, nz);
      }
      if (head > 30_000 && head === queue.length) break;
    }
    this.lightQueue = [];
    this.flushLitChunks();
  }

  /** Removes a light channel from a region by flood fill, re-queuing brighter borders for re-propagation. */
  private removeLight(x: number, y: number, z: number, channel: "sky" | "block"): void {
    const shift = channel === "sky" ? 4 : 0;
    const mask = channel === "sky" ? 0x0f : 0xf0;
    const start = this.lightAt(x, y, z);
    if (start < 0) return;
    const startLevel = (start >> shift) & 15;
    this.setLight(x, y, z, start & mask);
    const removal: number[] = [x, y, z, startLevel];
    let head = 0;
    while (head < removal.length) {
      const rx = removal[head]!;
      const ry = removal[head + 1]!;
      const rz = removal[head + 2]!;
      const level = removal[head + 3]!;
      head += 4;
      for (const [dx, dy, dz] of NEIGHBOURS) {
        const nx = rx + dx;
        const ny = ry + dy;
        const nz = rz + dz;
        if (ny < 0 || ny >= HEIGHT) continue;
        const packed = this.lightAt(nx, ny, nz);
        if (packed < 0) continue;
        const neighbourLevel = (packed >> shift) & 15;
        if (neighbourLevel === 0) continue;
        const fedByUs = neighbourLevel < level || (channel === "sky" && level === 15 && neighbourLevel === 15 && dy === -1);
        if (fedByUs) {
          this.setLight(nx, ny, nz, packed & mask);
          removal.push(nx, ny, nz, neighbourLevel);
        } else {
          this.push(nx, ny, nz);
        }
      }
      if (removal.length > 200_000) break;
    }
  }

  private updateLightAfterEdit(x: number, y: number, z: number, previous: BlockDefinition, next: BlockDefinition): void {
    if (previous.light > 0) this.removeLight(x, y, z, "block");
    if (next.lightFilter > previous.lightFilter) {
      this.removeLight(x, y, z, "sky");
      if (next.lightFilter < 15) { for (const [dx, dy, dz] of NEIGHBOURS) this.push(x + dx, y + dy, z + dz); }
      if (previous.light === 0 && next.light === 0) this.removeLight(x, y, z, "block");
    } else if (next.lightFilter < previous.lightFilter) {
      for (const [dx, dy, dz] of NEIGHBOURS) this.push(x + dx, y + dy, z + dz);
    }
    if (next.light > 0) {
      const packed = Math.max(0, this.lightAt(x, y, z));
      this.setLight(x, y, z, (packed & 0xf0) | Math.max(packed & 15, next.light));
      this.push(x, y, z);
    }
    this.propagateLight();
  }

  /** Sea level exposed for spawn logic and swimming checks. */
  static readonly seaLevel = SEA_LEVEL;
  static readonly water = WATER;
}

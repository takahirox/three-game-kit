/// <reference lib="dom" />
/**
 * A small pool of meshing workers. The renderer hands it chunks that are streaming in; each job copies
 * the chunk and its neighbours (about half a megabyte) so the simulation can keep editing the world
 * while the geometry is built off the main thread.
 */
import type { World } from "../shared/world.js";
import type { ChunkMeshes } from "./mesher.js";

export interface ChunkData { readonly blocks: Uint8Array; readonly light: Uint8Array; readonly biomes: Uint8Array; readonly heights: Int16Array; }
export interface MeshJob { readonly key: string; readonly version: number; readonly cx: number; readonly cz: number; readonly chunks: readonly (ChunkData | null)[]; }
export interface MeshResult { readonly key: string; readonly version: number; readonly meshes: ChunkMeshes; }

export interface MeshPool {
  /** Jobs that can be submitted right now without queueing behind others. */
  readonly free: number;
  readonly pending: number;
  submit(world: World, cx: number, cz: number, key: string, version: number): boolean;
  dispose(): void;
}

/**
 * Starts the pool, or returns null where module workers are not available. `onResult` receives finished
 * meshes; `onFailure` is called once if a worker dies, after which the pool accepts no more work.
 */
export function createMeshPool(onResult: (result: MeshResult) => void, onFailure: () => void): MeshPool | null {
  if (typeof Worker === "undefined") return null;
  const size = Math.max(1, Math.min(3, (navigator.hardwareConcurrency ?? 4) - 2));
  const workers: Worker[] = [];
  const load: number[] = [];
  let pending = 0;
  let failed = false;
  const fail = (): void => {
    if (failed) return;
    failed = true;
    for (const worker of workers) worker.terminate();
    onFailure();
  };
  try {
    for (let index = 0; index < size; index += 1) {
      const worker = new Worker(new URL("./mesh-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<MeshResult>) => { load[index] = Math.max(0, (load[index] ?? 1) - 1); pending -= 1; if (!failed) onResult(event.data); };
      worker.onerror = fail;
      workers.push(worker);
      load.push(0);
    }
  } catch {
    for (const worker of workers) worker.terminate();
    return null;
  }
  // Two jobs in flight per worker keeps each one busy without building a long stale queue.
  const capacity = size * 2;
  return {
    get free() { return failed ? 0 : capacity - pending; },
    get pending() { return pending; },
    submit(world, cx, cz, key, version) {
      if (failed || pending >= capacity) return false;
      const chunks: (ChunkData | null)[] = [];
      const transfer: ArrayBuffer[] = [];
      for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const chunk = world.chunkAt(cx + dx, cz + dz);
        if (chunk === undefined) { chunks.push(null); continue; }
        const data: ChunkData = { blocks: chunk.blocks.slice(), light: chunk.light.slice(), biomes: chunk.biomes.slice(), heights: chunk.heights.slice() };
        chunks.push(data);
        transfer.push(data.blocks.buffer as ArrayBuffer, data.light.buffer as ArrayBuffer, data.biomes.buffer as ArrayBuffer, data.heights.buffer as ArrayBuffer);
      }
      if (chunks[4] === null) return false;
      let target = 0;
      for (let index = 1; index < workers.length; index += 1) if ((load[index] ?? 0) < (load[target] ?? 0)) target = index;
      load[target] = (load[target] ?? 0) + 1;
      pending += 1;
      const job: MeshJob = { key, version, cx, cz, chunks };
      workers[target]!.postMessage(job, transfer);
      return true;
    },
    dispose() {
      failed = true;
      for (const worker of workers) worker.terminate();
      workers.length = 0;
    },
  };
}

/**
 * Meshing worker: receives a chunk and its eight neighbours as plain arrays, builds the same geometry
 * the renderer would build inline, and hands the buffers back. It shares the mesher with the main
 * thread, so both paths produce identical meshes.
 */
import type { Chunk, World } from "../shared/world.js";
import { meshChunk, type ChunkGeometry } from "./mesher.js";
import type { MeshJob, MeshResult } from "./mesh-pool.js";
import { tileUv } from "./tile-uv.js";

interface WorkerScope {
  onmessage: ((event: { readonly data: MeshJob }) => void) | null;
  postMessage(message: MeshResult, transfer: ArrayBuffer[]): void;
}

const scope = globalThis as unknown as WorkerScope;

function buffers(geometry: ChunkGeometry): ArrayBuffer[] {
  return [geometry.positions.buffer, geometry.uvs.buffer, geometry.normals.buffer, geometry.colors.buffer, geometry.lights.buffer, geometry.indices.buffer] as ArrayBuffer[];
}

scope.onmessage = (event) => {
  const job = event.data;
  const chunks = job.chunks.map((data, index) => (data === null ? undefined : { cx: job.cx + (index % 3) - 1, cz: job.cz + Math.floor(index / 3) - 1, ...data }));
  const source = { chunkAt: (cx: number, cz: number) => { const dx = cx - job.cx; const dz = cz - job.cz; return dx < -1 || dx > 1 || dz < -1 || dz > 1 ? undefined : chunks[(dz + 1) * 3 + (dx + 1)]; } };
  const meshes = meshChunk(source as unknown as World, chunks[4] as unknown as Chunk, tileUv);
  scope.postMessage({ key: job.key, version: job.version, meshes }, [...buffers(meshes.opaque), ...buffers(meshes.cutout), ...buffers(meshes.water)]);
};

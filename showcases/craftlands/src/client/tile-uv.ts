/**
 * Atlas layout shared by the painter, the renderer and the meshing worker: a 16 × 16 grid of 16 px
 * tiles. Kept apart from the painter so a worker can address tiles without loading any tile art.
 */
export const TILE_SIZE = 16;
export const TILES_PER_ROW = 16;
export const ATLAS_SIZE = TILE_SIZE * TILES_PER_ROW;

/** UV rectangle for a tile with a half-texel inset so nearest sampling never bleeds into neighbours. */
export function tileUv(tile: number): readonly [u0: number, v0: number, u1: number, v1: number] {
  const inset = 0.5 / ATLAS_SIZE;
  const column = tile % TILES_PER_ROW;
  const row = Math.floor(tile / TILES_PER_ROW);
  const u0 = column / TILES_PER_ROW + inset;
  const u1 = (column + 1) / TILES_PER_ROW - inset;
  // Canvas rows grow downward while UV v grows upward.
  const v1 = 1 - row / TILES_PER_ROW - inset;
  const v0 = 1 - (row + 1) / TILES_PER_ROW + inset;
  return [u0, v0, u1, v1];
}

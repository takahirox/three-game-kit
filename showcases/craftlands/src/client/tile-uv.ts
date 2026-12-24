/**
 * Atlas layout shared by the painter, the renderer and the meshing worker: 16 px tiles, sixteen to a
 * row and thirty-two rows deep (256 × 512 px), numbered row by row. Kept apart from the painter so a
 * worker can address tiles without loading any tile art.
 */
export const TILE_SIZE = 16;
export const TILES_PER_ROW = 16;
export const TILE_ROWS = 32;
export const ATLAS_WIDTH = TILE_SIZE * TILES_PER_ROW;
export const ATLAS_HEIGHT = TILE_SIZE * TILE_ROWS;

/** UV rectangle for a tile with a half-texel inset so nearest sampling never bleeds into neighbours. */
export function tileUv(tile: number): readonly [u0: number, v0: number, u1: number, v1: number] {
  const insetU = 0.5 / ATLAS_WIDTH;
  const insetV = 0.5 / ATLAS_HEIGHT;
  const column = tile % TILES_PER_ROW;
  const row = Math.floor(tile / TILES_PER_ROW);
  const u0 = column / TILES_PER_ROW + insetU;
  const u1 = (column + 1) / TILES_PER_ROW - insetU;
  // Canvas rows grow downward while UV v grows upward.
  const v1 = 1 - row / TILE_ROWS - insetV;
  const v0 = 1 - (row + 1) / TILE_ROWS + insetV;
  return [u0, v0, u1, v1];
}

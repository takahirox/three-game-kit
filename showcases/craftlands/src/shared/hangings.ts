/** Hangings: stretched cloth on a wall, painted a pixel at a time. What one may hold, and the paints for it. Authority-neutral. */
import { DYES } from "./blocks.js";

/** A hanging is a square of this many pixels a side. */
export const HANGING_SIZE = 16;
export const HANGING_CELLS = HANGING_SIZE * HANGING_SIZE;
/** How near the wayfarer must be for a hanging's picture to be drawn. */
export const HANGING_VIEW_RANGE = 48;
/** The bare cloth. */
export const HANGING_CLOTH = 0xe9dcc0;

const mix = (a: number, b: number, share: number): number => {
  const channel = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - share) + ((b >> shift) & 255) * share);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
};

/**
 * Sixteen paints, one hex digit each: 0 is the bare cloth, 1–8 the eight dyes full strength (in the order of `DYES`),
 * and 9–f the first seven of them thinned to a wash. A paint is to hand when its dye is in the pack.
 */
export const HANGING_PAINTS: readonly Readonly<{ color: number; dye: string | null; name: string }>[] = Object.freeze([
  Object.freeze({ color: HANGING_CLOTH, dye: null, name: "Bare cloth" }),
  ...DYES.map((dye) => Object.freeze({ color: dye.color, dye: `${dye.key}_dye`, name: dye.name })),
  ...DYES.slice(0, 7).map((dye) => Object.freeze({ color: mix(dye.color, 0xf4ecd8, 0.55), dye: `${dye.key}_dye`, name: `${dye.name} wash` })),
]);

export const BLANK_HANGING = "0".repeat(HANGING_CELLS);

/** A picture as it is kept: 256 hex digits, row by row from the top left. Anything else is no picture. */
export function tidyHanging(cells: unknown): string | null {
  return typeof cells === "string" && cells.length === HANGING_CELLS && /^[0-9a-f]+$/.test(cells) ? cells : null;
}

/** Which wall a hanging is on, from the walls round its cell (bit 0 north, 1 east, 2 south, 3 west): the first it finds, north first. */
export function hangingSide(mask: number): 0 | 1 | 2 | 3 {
  return (mask & 1) !== 0 ? 0 : (mask & 2) !== 0 ? 1 : (mask & 4) !== 0 ? 2 : (mask & 8) !== 0 ? 3 : 0;
}

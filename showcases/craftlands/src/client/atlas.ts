/// <reference lib="dom" />
/**
 * Runtime-painted texture atlas: a 16 × 16 grid of 16 px tiles (256 × 256 px) covering blocks, cracks,
 * sky sprites, item icons and mob skins. Every pixel is computed from deterministic hashes; no image
 * files, data URLs or remote resources are involved.
 */
import { DYES, TILE } from "../shared/blocks.js";
import { EFFECTS, TONICS } from "../shared/tonics.js";
import { ITEM_TILE } from "../shared/items.js";
import { MOB_TILE } from "../shared/mob-tiles.js";
import { hash2 } from "../shared/noise.js";

import { ATLAS_HEIGHT, ATLAS_WIDTH, TILES_PER_ROW, TILE_ROWS, TILE_SIZE, tileUv } from "./tile-uv.js";

export { ATLAS_HEIGHT, ATLAS_WIDTH, TILES_PER_ROW, TILE_ROWS, TILE_SIZE, tileUv };

type Pixel = readonly [number, number, number, number];
type Painter = (px: number, py: number, noise: number) => Pixel;
type Palette = Readonly<Record<string, number>>;

const CLEAR: Pixel = [0, 0, 0, 0];

// --- Colour helpers -------------------------------------------------------------------------

function rgb(hex: number, shade = 1): readonly [number, number, number] {
  return [((hex >> 16) & 255) * shade, ((hex >> 8) & 255) * shade, (hex & 255) * shade];
}

function solid(hex: number, shade = 1, alpha = 255): Pixel {
  const [r, g, b] = rgb(hex, shade);
  return [r, g, b, alpha];
}

/** Base colour modulated by ±amount/2 of noise. */
function speckle(base: number, noise: number, amount: number, alpha = 255): Pixel {
  return solid(base, 1 - amount / 2 + noise * amount, alpha);
}

/** Tileable Worley cells: nearest / second-nearest jittered centre distances and the winning cell id. */
function worley(px: number, py: number, seed: number, cells: number): Readonly<{ d1: number; d2: number; id: number }> {
  const size = TILE_SIZE / cells;
  const cx = Math.floor(px / size);
  const cy = Math.floor(py / size);
  let d1 = 99;
  let d2 = 99;
  let id = 0;
  for (let oy = -1; oy <= 1; oy += 1) for (let ox = -1; ox <= 1; ox += 1) {
    const gx = (cx + ox + cells) % cells;
    const gy = (cy + oy + cells) % cells;
    const centreX = (cx + ox) * size + hash2(gx, gy, seed) * size;
    const centreY = (cy + oy) * size + hash2(gx, gy, seed + 1) * size;
    const distance = Math.hypot(px + 0.5 - centreX, py + 0.5 - centreY);
    if (distance < d1) { d2 = d1; d1 = distance; id = gx * 31 + gy; } else if (distance < d2) d2 = distance;
  }
  return { d1, d2, id };
}

// --- Painted block surfaces ------------------------------------------------------------------
//
// Craftlands tiles are painted, not speckled: each surface is a flat colour washed with a soft
// low-frequency blotch, then finished with a few deliberate marks (a lit edge, a seam, a ripple).

/** Alpha value marking opaque pixels that must ignore the biome tint (soil under turf). */
export const UNTINTED_ALPHA = 250;

/** Tileable smooth value noise across the 16 px tile with `cells` lattice points per side. */
function smooth(px: number, py: number, seed: number, cells: number): number {
  const size = TILE_SIZE / cells;
  const fx = px / size;
  const fy = py / size;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const at = (x: number, y: number): number => hash2(((x % cells) + cells) % cells, ((y % cells) + cells) % cells, seed);
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

/** Flat colour with a soft blotch (`depth`) and a whisper of grain. */
function wash(hex: number, px: number, py: number, noise: number, seed: number, depth = 0.1, grain = 0.04, alpha = 255): Pixel {
  const blotch = smooth(px, py, seed, 4) - 0.5;
  return solid(hex, 1 + blotch * depth * 2 + (noise - 0.5) * grain, alpha);
}

/** Grayscale wash for tinted tiles. */
function washGray(level: number, px: number, py: number, noise: number, seed: number, depth = 0.1, alpha = 255): Pixel {
  const value = Math.max(0, Math.min(255, level * (1 + (smooth(px, py, seed, 4) - 0.5) * depth * 2 + (noise - 0.5) * 0.04) * 255));
  return [value, value, value, alpha];
}

/** Terracotta earth: soft blotches, dark flecks and the odd pale pebble. */
function soil(px: number, py: number, noise: number, alpha = 255): Pixel {
  const fleck = hash2(px, py, 901);
  if (fleck < 0.045) return solid(0x7a4632, 1, alpha);
  if (fleck > 0.968) return solid(0xc08a66, 1, alpha);
  return wash(0x9c5e44, px, py, noise, 902, 0.09, 0.05, alpha);
}

/** Meadow turf seen from above: a soft wash with small two-pixel tufts. */
function turfTop(px: number, py: number, noise: number): Pixel {
  if (hash2(px, py, 907) < 0.1) return washGray(0.98, px, py, noise, 903, 0.06);
  if (hash2(px, (py + 15) % 16, 907) < 0.1) return washGray(0.74, px, py, noise, 903, 0.06);
  return washGray(0.86, px, py, noise, 903, 0.1);
}

/** Depth of the scalloped turf edge hanging over a block side at column `px`. */
function turfEdge(px: number): number {
  return 3 + Math.round(Math.sin((px + 1) * Math.PI / 4) * 1.2 + (hash2(px, 0, 908) < 0.25 ? 1 : 0));
}

function turfSide(px: number, py: number, noise: number): Pixel {
  const edge = turfEdge(px);
  if (py < edge) return washGray(py === 0 ? 0.95 : 0.84, px, py, noise, 903, 0.08);
  if (py === edge) return washGray(0.64, px, py, noise, 903, 0.04);
  return soil(px, py, noise, UNTINTED_ALPHA);
}

/** Slate: broad flat facets, each with a lit upper edge and a shadowed seam. */
function rock(px: number, py: number, noise: number, base = 0x78818f, seed = 11): Pixel {
  const cell = worley(px, py, seed, 3);
  if (cell.d2 - cell.d1 < 0.7) return solid(base, 0.72 + noise * 0.04);
  const shade = 0.9 + hash2(cell.id, 7, seed) * 0.2;
  const above = worley(px, (py + 15) % 16, seed, 3);
  if (above.id !== cell.id || above.d2 - above.d1 < 0.7) return solid(base, shade + 0.1);
  return solid(base, shade + (noise - 0.5) * 0.04);
}

/** River cobbles: rounded stones in three hues, lighter toward each crown. */
function cobble(px: number, py: number, noise: number, seed = 13, mortar = 0x3f4450): Pixel {
  const cell = worley(px, py, seed, 4);
  if (cell.d2 - cell.d1 < 0.9) return solid(mortar, 0.95 + noise * 0.1);
  const pick = hash2(cell.id, 3, seed);
  const hue = pick < 0.4 ? 0x858e9c : pick < 0.75 ? 0x6c7584 : 0x938c86;
  return solid(hue, 1.1 - Math.min(0.24, cell.d1 * 0.07) + (noise - 0.5) * 0.04);
}

/** Honey boards: four planks per tile with a lit top row, a dark seam, staggered joints and pegs. */
/** A straight length of track running up the tile: a rail down each side over sleepers, with nothing between them. */
function trackTile(px: number, py: number, noise: number, rail: number, shadow: number): Pixel {
  if (px === 3 || px === 12) return solid(rail, 0.95 + noise * 0.12);
  if (px === 2 || px === 13) return solid(shadow, 0.95 + noise * 0.1);
  if (py % 4 === 1 || py % 4 === 2) return px >= 1 && px <= 14 ? solid(0x86582f, (py % 4 === 1 ? 1.05 : 0.88) + noise * 0.15) : CLEAR;
  return CLEAR;
}

/** Turns a painter drawn pointing up the tile (north) to point north, east, south or west. */
function turned(facing: number, painter: Painter): Painter {
  return (px, py, noise) => facing === 0 ? painter(px, py, noise) : facing === 1 ? painter(py, 15 - px, noise) : facing === 2 ? painter(15 - px, 15 - py, noise) : painter(15 - py, px, noise);
}

/**
 * The top of a relay (an amber arrow) or a contrary (an ember-red bar and ring), drawn pointing up the tile.
 * Lit, the mark glows; dark, it is a dull inlay in the stone.
 */
function tablet(bx: number, by: number, noise: number, contrary: boolean, lit: boolean): Pixel {
  const bright = contrary ? 0xff8a5a : 0xffd27a;
  const dull = contrary ? 0x8a3524 : 0x8a5a1c;
  const mark = solid(lit ? bright : dull, (lit ? 1 : 0.95) + noise * 0.08);
  if (bx === 0 || by === 0 || bx === 15 || by === 15) return solid(0x5f656d, 0.9 + noise * 0.12);
  const centre = Math.abs(bx - 7.5);
  // A stem up the middle from the back edge.
  if (centre < 1 && by >= 7 && by <= 13) return mark;
  if (contrary) {
    // A ring at the front, and a bar across the stem behind it.
    const reach = Math.hypot(bx - 7.5, by - 4.5);
    if (reach >= 1.4 && reach < 2.9) return mark;
    if (by >= 9 && by <= 10 && centre < 4) return mark;
  } else if (by >= 2 && by <= 7 && centre < by - 1.5) return mark;
  return solid(0x9aa0a8, 0.94 + noise * 0.1 + ((bx + by) % 7 === 0 ? -0.05 : 0));
}

/** The plate on a shunt's face and on the end of its arm: boards in an iron band, an iron stud in each corner, an amber boss. */
function shuntPlate(px: number, py: number, noise: number): Pixel {
  if (px === 0 || py === 0 || px === 15 || py === 15) return solid(0x4a4f57, 0.9 + noise * 0.15);
  if ((px === 2 || px === 13) && (py === 2 || py === 13)) return solid(0xb8bec8, 1 + noise * 0.08);
  const reach = Math.hypot(px - 7.5, py - 7.5);
  if (reach < 1.7) return solid(0xffd27a, 1 + noise * 0.08);
  if (reach < 2.8) return solid(0xe8a33a, 0.95 + noise * 0.1);
  if (reach < 3.7) return solid(0x4a4f57, 0.95 + noise * 0.1);
  return planks(px, py, noise);
}

function planks(px: number, py: number, noise: number, base = 0xc8955a, seam = 0x86582f): Pixel {
  const board = Math.floor(py / 4);
  const row = py % 4;
  const along = (px + board * 6) % 16;
  if (row === 3) return solid(seam, 0.95 + noise * 0.1);
  if (along === 0) return solid(seam, 1.05 + noise * 0.1);
  if ((along === 2 || along === 14) && row === 1) return solid(seam, 0.8);
  const grain = hash2(Math.floor((px + board * 3) / 3), board, 904) < 0.3 && row === 1 ? 0.93 : 1;
  return solid(base, (row === 0 ? 1.08 : 1) * grain + (noise - 0.5) * 0.04);
}

/** Bark: wandering vertical ridges with a lit flank, plus one knot. */
function bark(px: number, py: number, noise: number, base = 0x6e4a33, groove = 0x47301f, knot = true): Pixel {
  if (knot) {
    const radius = Math.hypot(px - 10.5, py - 6.5);
    if (radius < 1.2) return solid(groove, 0.85);
    if (radius < 2.3) return solid(base, 1.12);
  }
  const column = (px + Math.round(Math.sin(py * 0.8 + Math.floor(px / 4) * 2.1) * 0.7) + 16) % 4;
  if (column === 0) return solid(groove, 0.95 + noise * 0.08);
  return solid(base, (column === 1 ? 1.1 : column === 3 ? 0.92 : 1) + (noise - 0.5) * 0.04);
}

/** End grain: growth rings around a dark heart, wrapped in bark, with one drying crack. */
function endGrain(px: number, py: number, noise: number, light = 0xd3a468, dark = 0xb07f47, rim = 0x6e4a33): Pixel {
  const dx = px - 7.5;
  const dy = py - 7.5;
  const radius = Math.hypot(dx, dy);
  if (radius > 7.2 || Math.max(Math.abs(dx), Math.abs(dy)) > 6.6) return solid(rim, 0.95 + noise * 0.1);
  if (radius < 1) return solid(dark, 0.8);
  if (Math.abs(dy) < 0.6 && dx > 1 && dx < 5.5) return solid(dark, 0.86);
  return solid(Math.floor(radius * 0.9) % 2 === 0 ? light : dark, 1 + (noise - 0.5) * 0.04);
}

/** Leaf clumps: rounded blobs with a lit upper-left side and see-through gaps between them. */
function foliage(px: number, py: number, noise: number, seed: number): Pixel {
  const cell = worley(px, py, seed, 4);
  if (cell.d1 > 2.55 && hash2(cell.id, 1, seed) < 0.75) return CLEAR;
  const lit = worley((px + 1) % 16, (py + 1) % 16, seed, 4);
  const shade = lit.id === cell.id && lit.d1 < cell.d1 ? 0.96 : 0.74;
  const rim = cell.d1 > 2.1 ? 0.84 : 1;
  const value = Math.max(0, Math.min(255, (shade * rim + (hash2(cell.id, 2, seed) - 0.5) * 0.1 + (noise - 0.5) * 0.04) * 255));
  return [value, value, value, 255];
}

function glass(px: number, py: number): Pixel {
  const edge = px === 0 || py === 0 || px === 15 || py === 15;
  const corner = (px === 0 || px === 15) && (py === 0 || py === 15);
  if (corner) return [150, 190, 196, 255];
  if (edge) return [205, 236, 238, 255];
  if (px === 1 || py === 1) return [236, 250, 250, 120];
  if ((px + py === 8 && px > 2 && px < 6) || (px + py === 10 && px > 3 && px < 6)) return [255, 255, 255, 190];
  return [190, 232, 236, 36];
}

/** Lagoon water: turquoise with drifting crest lines. */
function water(px: number, py: number, noise: number): Pixel {
  const crest = Math.sin(py * 1.18 + Math.sin(px * 0.39) * 1.6) > 0.86;
  return solid(0x2a9fc0, (crest ? 1.22 : 0.96) + (smooth(px, py, 931, 4) - 0.5) * 0.12 + (noise - 0.5) * 0.03, 176);
}

/** Lava: dark crust plates floating on bright seams. */
function lava(px: number, py: number, noise: number): Pixel {
  const cell = worley(px, py, 906, 4);
  const edge = cell.d2 - cell.d1;
  if (edge < 0.6) return solid(0xffe27a, 0.96 + noise * 0.08);
  if (edge < 1.3) return solid(0xff9a2e, 0.96 + noise * 0.08);
  return solid(hash2(cell.id, 4, 906) < 0.4 ? 0xd9541c : 0xb83c14, 0.94 + noise * 0.12);
}

function gravel(px: number, py: number, noise: number): Pixel {
  const cell = worley(px, py, 17, 6);
  if (cell.d2 - cell.d1 < 0.5) return solid(0x4a4f5a, 0.95 + noise * 0.1);
  const pick = hash2(cell.id, 3, 17);
  const hue = pick < 0.35 ? 0x8f97a3 : pick < 0.6 ? 0x6e7682 : pick < 0.82 ? 0xa39a8c : 0x7d756c;
  return solid(hue, 1.06 - Math.min(0.16, cell.d1 * 0.08) + (noise - 0.5) * 0.04);
}

/** Dune sand: warm peach combed into shallow ripples, with a few glints. */
function sand(px: number, py: number, noise: number): Pixel {
  if (hash2(px, py, 921) > 0.975) return solid(0xfff3d0);
  const ripple = Math.sin((py + px * 0.35) * 1.18 + Math.sin(px * 0.39) * 1.3);
  return wash(ripple > 0.8 ? 0xd9b97e : 0xe8cf9a, px, py, noise, 922, 0.05, 0.04);
}

/** Sandstone face: strata of uneven thickness. */
function strata(px: number, py: number, noise: number): Pixel {
  const bands = [0, 0, 1, 2, 2, 2, 3, 0, 0, 1, 1, 2, 3, 3, 0, 1] as const;
  const band = bands[py] ?? 0;
  const hue = band === 0 ? 0xdcb982 : band === 1 ? 0xcfa76e : band === 2 ? 0xe6c894 : 0xb98f5c;
  return solid(hue, 1 + (smooth(px, py, 923, 4) - 0.5) * 0.08 + (noise - 0.5) * 0.04);
}

/** Kiln bricks: eight-by-four courses, each brick with its own tone and a lit top row. */
function bricks(px: number, py: number, noise: number, brick = 0xb5583c, mortar = 0xe2d2bc): Pixel {
  const course = Math.floor(py / 4);
  const shifted = (px + (course % 2) * 4) % 8;
  if (py % 4 === 3 || shifted === 7) return solid(mortar, 0.95 + noise * 0.08);
  const tone = 0.9 + hash2(Math.floor((px + (course % 2) * 4) / 8), course, 924) * 0.2;
  return solid(brick, tone * (py % 4 === 0 ? 1.1 : 1) + (noise - 0.5) * 0.04);
}

/** Dressed slate blocks with a bevel: lit top and left, shadowed bottom and right. */
function dressed(px: number, py: number, noise: number, base = 0x7d8695): Pixel {
  const x = px % 8;
  const y = py % 8;
  if (x === 7 || y === 7) return solid(base, 0.6 + noise * 0.04);
  const bevel = x === 0 || y === 0 ? 1.14 : x === 6 || y === 6 ? 0.88 : 1;
  return solid(base, bevel * (0.96 + hash2(Math.floor(px / 8), Math.floor(py / 8), 925) * 0.1) + (noise - 0.5) * 0.04);
}

function obsidian(px: number, py: number, noise: number): Pixel {
  const streak = (px + py * 2) % 9;
  if (streak === 0 && hash2(Math.floor(px / 3), Math.floor(py / 3), 912) < 0.6) return solid(0x6a54a8, 0.95 + noise * 0.1);
  return wash(streak < 3 ? 0x1e1730 : 0x130f20, px, py, noise, 926, 0.12, 0.06);
}

function snow(px: number, py: number, noise: number): Pixel {
  if (hash2(px, py, 927) > 0.972) return solid(0xffffff);
  return wash(smooth(px, py, 928, 3) > 0.6 ? 0xdfeafb : 0xf3f8ff, px, py, noise, 929, 0.03, 0.02);
}

function ice(px: number, py: number, noise: number): Pixel {
  const fracture = (px * 2 + py) % 13 === 0 || (px - py * 2 + 32) % 17 === 0;
  if (fracture) return solid(0xe9fbff, 1, 215);
  return wash(0x9fdcec, px, py, noise, 930, 0.06, 0.03, 200);
}

/** Knitted wool: rows of small V stitches. */
/** A colour pushed toward white (amount above zero) or toward black (below). */
function lighten(hex: number, amount: number): number {
  const channel = (value: number): number => Math.max(0, Math.min(255, Math.round(amount >= 0 ? value + (255 - value) * amount : value * (1 + amount))));
  return (channel((hex >> 16) & 255) << 16) | (channel((hex >> 8) & 255) << 8) | channel(hex & 255);
}

function knit(px: number, py: number, noise: number, base = 0xefe7d6): Pixel {
  const stitch = (px + (py % 4 < 2 ? 0 : 2)) % 4;
  const row = py % 2;
  return solid(base, ((row === 0 && stitch === 0) || (row === 1 && stitch === 1) ? 0.86 : 1) + (noise - 0.5) * 0.04);
}

/** Ribbed cactus flank with paired spines. */
function cactusSide(px: number, py: number, noise: number): Pixel {
  const rib = px % 4;
  if (rib === 0) return solid(0x2f6a3e, 0.95 + noise * 0.1);
  if (rib === 2 && py % 4 === 1) return solid(0xf2ead0);
  return solid(0x4f9a5a, (rib === 1 ? 1.1 : 1) + (noise - 0.5) * 0.04);
}

/** Lumen block: amber crystal shards that glow brightest at their hearts. */
function lumen(px: number, py: number, noise: number): Pixel {
  const cell = worley(px, py, 19, 4);
  if (cell.d2 - cell.d1 < 0.7) return solid(0xa8621e, 0.95 + noise * 0.1);
  if (cell.d1 < 1.1) return solid(0xfff6c8);
  return solid(hash2(cell.id, 5, 19) < 0.5 ? 0xffcf5a : 0xf7a93a, 1 + (noise - 0.5) * 0.05);
}

type OreCut = "gem" | "nugget" | "chunk";

/** Ore: slate studded with three clusters, cut as rhombic gems, round nuggets or blocky chunks. */
function ore(px: number, py: number, noise: number, color: number, seed: number, cut: OreCut, ground: Painter = rock, rim = 0x4a505c): Pixel {
  for (let cluster = 0; cluster < 4; cluster += 1) {
    const cx = 2 + Math.floor(hash2(cluster, 0, seed) * 12);
    const cy = 2 + Math.floor(hash2(cluster, 1, seed) * 12);
    const size = 1.4 + hash2(cluster, 2, seed) * 1.2;
    const dx = px - cx;
    const dy = py - cy;
    const distance = cut === "gem" ? Math.abs(dx) + Math.abs(dy) : cut === "nugget" ? Math.hypot(dx, dy) : Math.max(Math.abs(dx), Math.abs(dy) * 1.3);
    if (distance > size + 1) continue;
    if (distance > size) return solid(rim, 0.95 + noise * 0.1);
    if (dx <= 0 && dy <= 0 && distance > size - 1.1) return solid(color, 1.25);
    return solid(color, 0.92 + (noise - 0.5) * 0.06 + (dx + dy > 0 ? -0.12 : 0));
  }
  return ground(px, py, noise);
}

/** Basalt: dark columns split by narrow joints, each with a lit left edge. */
function basalt(px: number, py: number, noise: number): Pixel {
  const column = Math.floor((px + (py >> 3) * 2) / 4);
  const x = (px + (py >> 3) * 2) % 4;
  if (x === 3 || (py % 8 === 7 && hash2(column, py >> 3, 961) < 0.5)) return solid(0x23262e, 0.95 + noise * 0.08);
  const tone = 0.88 + hash2(column, py >> 3, 962) * 0.22;
  return solid(0x474d5a, tone * (x === 0 ? 1.12 : 1) + (noise - 0.5) * 0.05);
}

const EMBERCAP = sprite([
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  ".....AAAA.......",
  "....AHAAAA......",
  "...AAAAHAAA.....",
  "...DDDDDDDD.....",
  ".....SS...AAA...",
  ".....SS..AHAAA..",
  ".....SS..DDDDD..",
  ".....SS...SS....",
  "....SSS...SS....",
  "................",
], { A: 0xf29a2e, H: 0xffe08a, D: 0xb85a1c, S: 0xe9dcc0 }, { shade: 0.04 });

function cracks(stage: number): Painter {
  // Ten random walks from near the centre; stage s reveals walks 0..s, each a little longer than the last.
  const mask = new Uint8Array(TILE_SIZE * TILE_SIZE);
  for (let walk = 0; walk <= stage; walk += 1) {
    let x = 6 + Math.floor(hash2(walk, 0, 41) * 4);
    let y = 6 + Math.floor(hash2(walk, 1, 41) * 4);
    const length = 4 + walk * 2;
    for (let step = 0; step < length; step += 1) {
      mask[y * TILE_SIZE + x] = 1;
      const roll = hash2(walk, step + 2, 41);
      if (roll < 0.25) x += 1; else if (roll < 0.5) x -= 1; else if (roll < 0.75) y += 1; else y -= 1;
      x = Math.max(0, Math.min(15, x));
      y = Math.max(0, Math.min(15, y));
    }
  }
  return (px, py) => {
    if (mask[py * TILE_SIZE + px] === 1) return [18, 14, 20, 215];
    // A pale lip under each crack makes the fracture read on dark and light blocks alike.
    if (py > 0 && mask[(py - 1) * TILE_SIZE + px] === 1) return [255, 244, 224, 70];
    return CLEAR;
  };
}

/** Curved grass blades fanned from the base of the tile, lighter toward their tips (grayscale, tinted). */
function blades(px: number, py: number): Pixel {
  const specs: readonly (readonly [base: number, height: number, lean: number])[] = [[3, 9, -2.5], [5, 13, 1.5], [7, 11, -1], [9, 14, 0.6], [11, 10, 2.4], [13, 8, -1.6], [8, 6, 3]];
  const up = 15 - py;
  for (const [base, height, lean] of specs) {
    if (up >= height) continue;
    const t = up / height;
    if (Math.round(base + lean * t * t) !== px) continue;
    const value = Math.round((0.62 + t * 0.36) * 255);
    return [value, value, value, 255];
  }
  return CLEAR;
}

// --- Sprites ------------------------------------------------------------------------------------

interface SpriteOptions { readonly outline?: boolean; readonly alpha?: number; readonly shade?: number; }

/** Rows of palette letters ("." transparent). With `outline`, edge pixels darken to form a 1 px outline. */
function sprite(rows: readonly string[], palette: Palette, options: SpriteOptions = {}): Painter {
  const pixels: Pixel[] = new Array<Pixel>(TILE_SIZE * TILE_SIZE).fill(CLEAR);
  const filled = new Uint8Array(TILE_SIZE * TILE_SIZE);
  for (let y = 0; y < TILE_SIZE; y += 1) for (let x = 0; x < TILE_SIZE; x += 1) {
    const symbol = rows[y]?.[x] ?? ".";
    if (symbol === ".") continue;
    const hex = palette[symbol];
    pixels[y * TILE_SIZE + x] = hex === undefined ? [255, 0, 255, 255] : solid(hex, 1, options.alpha ?? 255);
    filled[y * TILE_SIZE + x] = 1;
  }
  if (options.outline === true) {
    // Edges are judged against the shape as drawn: a pixel is rim only if it touches empty space, not if it touches rim.
    const rim: number[] = [];
    for (let y = 0; y < TILE_SIZE; y += 1) for (let x = 0; x < TILE_SIZE; x += 1) {
      const index = y * TILE_SIZE + x;
      if (filled[index] === 0) continue;
      if (x === 0 || filled[index - 1] === 0 || x === 15 || filled[index + 1] === 0 || y === 0 || filled[index - TILE_SIZE] === 0 || y === 15 || filled[index + TILE_SIZE] === 0) rim.push(index);
    }
    for (const index of rim) { const [r, g, b, a] = pixels[index]!; pixels[index] = [r * 0.45, g * 0.45, b * 0.45, a]; filled[index] = 2; }
  }
  const shade = options.shade ?? 0.1;
  return (px, py, noise) => {
    const index = py * TILE_SIZE + px;
    const pixel = pixels[index] ?? CLEAR;
    if (pixel[3] === 0 || filled[index] === 2 || shade === 0) return pixel;
    const factor = 1 - shade / 2 + noise * shade;
    return [pixel[0] * factor, pixel[1] * factor, pixel[2] * factor, pixel[3]];
  };
}

/** Draws `top` wherever it is non-transparent, otherwise `base`. */
function overlay(base: Painter, top: Painter): Painter {
  return (px, py, noise) => {
    const pixel = top(px, py, noise);
    return pixel[3] === 0 ? base(px, py, noise) : pixel;
  };
}

function skepSide(full: boolean): Painter {
  return (px, py, noise) => {
    // The door: two pixels wide at the foot of the lowest course.
    if (py >= 13 && px >= 7 && px <= 8) return solid(0x2a1c0c, 1);
    // Comb that has run out round the door and down the coils.
    if (full && (py === 12 && px >= 6 && px <= 9 || py >= 12 && (px === 6 || px === 9) || (px * 7 + py * 3) % 17 === 0 && py > 3)) return solid(0xf2b93a, 1.05 + noise * 0.1);
    const coil = py % 3;
    return speckle(coil === 2 ? 0x8f6f2c : (px + Math.floor(py / 3) * 2) % 5 === 0 ? 0xb8923f : coil === 0 ? 0xe8c876 : 0xd9b25a, noise, 0.1);
  };
}

function item(rows: readonly string[], palette: Palette): Painter {
  return sprite(rows, palette, { outline: true });
}

const LUMP = [
  "................",
  "................",
  ".....XXXX.......",
  "....XXXXXX......",
  "...XXLXXXXX.....",
  "...XLXXXXXXX....",
  "..XXXXXXXXXX....",
  "..XXXXXXXXXXX...",
  "...XXXXXXXXXX...",
  "...XXXXXXXXX....",
  "....XXXXXXXX....",
  ".....XXXXXX.....",
  "......XXXX......",
  "................",
];

const BALL = [
  "................",
  "................",
  "................",
  "......XXXX......",
  ".....XLXXXX.....",
  "....XLXXXXXX....",
  "....XXXXXXXX....",
  "....XXXXXXXX....",
  "....XXXXXXXX....",
  ".....XXXXXX.....",
  "......XXXX......",
  "................",
];

const INGOT = [
  "................",
  "................",
  "................",
  "................",
  ".....LLLLLLLL...",
  "....LLLLLLLLLL..",
  "...XXXXXXXXXXXX.",
  "..XXXXXXXXXXXXX.",
  "..XXXXXXXXXXXXX.",
  "..DDDDDDDDDDDDD.",
  "................",
];

const CHOP = [
  "................",
  "................",
  ".....MMMM.......",
  "....MMMMMM......",
  "...MMMMMMMM.....",
  "...MMFMMMMMM....",
  "....MMMMMMMMW...",
  ".....MMMMMWWW...",
  "......MMMWWW....",
  ".......WWWW.....",
  "........WW......",
  "................",
];

const SLAB = [
  "................",
  "................",
  "................",
  "....MMMMMMMM....",
  "...MMMMMMMMMM...",
  "...MMMFMMMMMM...",
  "...MMMMMMMFMM...",
  "...MMMMMMMMMM...",
  "....MMMMMMMM....",
  "................",
];

const DRUMSTICK = [
  "................",
  "................",
  "....MMMM........",
  "...MMMMMM.......",
  "...MMMMMMM......",
  "...MMMMMMMM.....",
  "....MMMMMMMM....",
  ".....MMMMMMW....",
  "......MMMWWW....",
  ".........WWW....",
  "..........WW....",
  "................",
];

function toolRows(type: "pickaxe" | "axe" | "shovel" | "sword" | "hoe"): readonly string[] {
  switch (type) {
    case "hoe": return [
      "................",
      ".........MMMM...",
      "........MMMMMM..",
      ".......HH...MM..",
      "......HH....M...",
      ".....HH.........",
      "....HH..........",
      "...HH...........",
      "..HH............",
      ".HH.............",
      ".H..............",
      "................",
    ];
    case "pickaxe": return [
      "................",
      "..........MMM...",
      "........MMMMMM..",
      ".......MM...MMM.",
      "......MM.....MM.",
      ".....HM.......M.",
      "....HH..........",
      "...HH...........",
      "..HH............",
      ".HH.............",
      ".H..............",
      "................",
    ];
    case "axe": return [
      "................",
      "........MMM.....",
      ".......MMMMM....",
      ".......MMMMM....",
      "......HMMMMM....",
      ".....HH.MMM.....",
      "....HH..........",
      "...HH...........",
      "..HH............",
      ".HH.............",
      ".H..............",
      "................",
    ];
    case "shovel": return [
      "..........MMM...",
      ".........MMMMM..",
      ".........MMMMM..",
      "........HMMMM...",
      ".......HH.......",
      "......HH........",
      ".....HH.........",
      "....HH..........",
      "...HH...........",
      "..HH............",
      ".HH.............",
      "................",
    ];
    case "sword": return [
      ".............MM.",
      "............MMM.",
      "...........MMM..",
      "..........MMM...",
      ".........MMM....",
      "....G...MMM.....",
      ".....G.MMM......",
      "......GGG.......",
      ".....HHGG.......",
      "....HH..G.......",
      "...HH...........",
      "..HH............",
    ];
  }
}

const HANDLE = 0x7a5a32;
const TOOL_MATERIAL = Object.freeze({ wooden: 0x9a7b4f, stone: 0x8a8a8a, iron: 0xdcdcdc, diamond: 0x4de3e3 });

function tool(type: "pickaxe" | "axe" | "shovel" | "sword" | "hoe", material: keyof typeof TOOL_MATERIAL): Painter {
  const M = TOOL_MATERIAL[material];
  return item(toolRows(type), { M, H: HANDLE, G: material === "wooden" ? 0x5f4527 : 0x6d6d6d });
}

// --- Homestead tiles ----------------------------------------------------------------------

/** Door leaf: framed boards with a brace; the upper half carries a four-pane window you can see through. */
function doorLeaf(upper: boolean): Painter {
  return (px, py, noise) => {
    const frame = px === 0 || px === 15 || (upper ? py === 0 : py === 15);
    if (frame) return solid(0x6e4a2a, 0.95 + noise * 0.1);
    if (px === 1 || px === 14 || (upper ? py === 1 : py === 14)) return solid(0xa9743f, 0.96 + noise * 0.08);
    if (upper) {
      if (px >= 4 && px <= 11 && py >= 3 && py <= 10) {
        if (px === 4 || px === 11 || py === 3 || py === 10) return solid(0x6e4a2a);
        if (px === 7 || px === 8 || py === 6 || py === 7) return solid(0x86582f);
        return CLEAR;
      }
    } else {
      // Latch near the top of the lower half, and a diagonal brace across the boards.
      if (px >= 11 && px <= 12 && py >= 1 && py <= 2) return solid(px === 11 && py === 1 ? 0xffe2a0 : 0xe8a33a);
      if (py >= 5 && py <= 12 && Math.abs((px - 3) - (py - 5) * 1.25) < 1.1) return solid(0x86582f, 0.95 + noise * 0.1);
    }
    const board = px % 4 === 1 ? 0.9 : 1;
    return solid(0xc8955a, board * (0.97 + noise * 0.06));
  };
}

const DOOR_ICON = sprite([
  "................",
  "....FFFFFFFF....",
  "....FBBBBBBF....",
  "....FBWWWWBF....",
  "....FBWWWWBF....",
  "....FBWWWWBF....",
  "....FBBBBBBF....",
  "....FBBBBBBF....",
  "....FBBBBKBF....",
  "....FBBBBBBF....",
  "....FBDBBDBF....",
  "....FBDBBDBF....",
  "....FBDBBDBF....",
  "....FBBBBBBF....",
  "....FFFFFFFF....",
  "................",
], { F: 0x6e4a2a, B: 0xc8955a, W: 0x9fd8e6, K: 0xe8a33a, D: 0xa9743f }, { shade: 0.06 });

function ladderTile(px: number, py: number, noise: number): Pixel {
  const rail = px === 2 || px === 3 || px === 12 || px === 13;
  const rung = py % 4 === 1 && px >= 2 && px <= 13;
  if (!rail && !rung) return CLEAR;
  if (rung && !rail) return solid(0xb07f47, 0.95 + noise * 0.1);
  return solid(px === 2 || px === 12 ? 0xd3a468 : 0x9a6c3e, 0.96 + noise * 0.08);
}

/** Tilled soil seen from above: ridges and furrows running east to west, darker and cooler when watered. */
function tilled(wet: boolean): Painter {
  return (px, py, noise) => {
    const row = py % 4;
    const base = wet ? 0x6a3d30 : 0x9c5e44;
    if (row === 0) return wash(base, px, py, noise, 951, 0.06, 0.05).map((value, index) => (index < 3 ? value * 1.14 : value)) as unknown as Pixel;
    if (row === 2 || row === 3) return solid(wet ? 0x3f2420 : 0x6e3f2c, (row === 3 ? 0.9 : 1) * (0.95 + noise * 0.1) * (hash2(px, py, 952) < 0.12 ? 1.25 : 1));
    return wash(base, px, py, noise, 953, 0.08, 0.05);
  };
}

/** Sungrain at one of four stages: sprouts, green blades, tall stalks with pale heads, then heavy amber ears. */
function sungrain(stage: number): Painter {
  const columns: readonly (readonly [x: number, lean: number, trim: number])[] = [[1, 0.6, 1], [4, -0.5, 0], [6, 0.9, 2], [9, -0.8, 0], [11, 0.4, 1], [14, -0.6, 0]];
  const heights = [4, 8, 12, 15];
  const height = heights[stage] ?? 4;
  const green = stage === 3 ? 0xc9a23c : stage === 2 ? 0x8fbf4a : 0x6fc04a;
  const head = stage === 3 ? 0xf2c14e : 0xcfd77a;
  return (px, py) => {
    const up = 15 - py;
    for (const [base, lean, trim] of columns) {
      const tall = height - trim;
      if (up >= tall) continue;
      const t = up / tall;
      const x = Math.round(base + lean * t * t * 2);
      const ear = stage >= 2 && up >= tall - (stage === 3 ? 5 : 3);
      if (ear && stage === 3 && (px === x - 1 || px === x + 1) && (up - tall) % 2 === 0 && px >= 0 && px <= 15) return solid(0xe8a33a);
      if (px !== x) continue;
      if (ear) return solid(head, up % 2 === 0 ? 1 : 0.88);
      return solid(green, 0.72 + t * 0.34);
    }
    return CLEAR;
  };
}

/** Dewberry bush: a dense leafy mound (tinted); ripe ones are studded with blue-violet berries that keep their own colour. */
function dewberryBush(ripe: boolean): Painter {
  const berries: readonly (readonly [number, number])[] = [[2, 3], [7, 2], [12, 4], [4, 8], [10, 9], [13, 12], [2, 12], [7, 13]];
  return (px, py, noise) => {
    if (ripe) for (const [bx, by] of berries) {
      const dx = px - bx;
      const dy = py - by;
      if (dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1) return solid(dx === 0 && dy === 0 ? 0xa9b6ff : dx === 1 && dy === 1 ? 0x3a3f9a : 0x5a6ee0, 1, UNTINTED_ALPHA);
    }
    const leaf = foliage(px, py, noise, 921);
    if (leaf[3] !== 0) return leaf;
    const value = (0.5 + (noise - 0.5) * 0.06) * 255;
    return [value, value, value, 255];
  };
}

/** Lantern: an iron cage around amber glass. Only the middle of the tile is sampled by the small box. */
function lanternSide(px: number, py: number, noise: number): Pixel {
  const glass = px >= 6 && px <= 9 && py >= 9 && py <= 14;
  if (glass) { const glow = 1 - Math.hypot(px - 7.5, py - 11.5) / 5; return solid(glow > 0.72 ? 0xfff3c4 : glow > 0.45 ? 0xffd66b : 0xf2a93a); }
  return solid(py === 8 || py === 15 ? 0x2c313b : 0x3f4652, 0.94 + noise * 0.12);
}

function lanternTop(px: number, py: number, noise: number): Pixel {
  const ring = Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5));
  return solid(ring < 1 ? 0x6a7384 : ring < 2.6 ? 0x3f4652 : 0x2c313b, 0.94 + noise * 0.12);
}

// --- Block-level sprites ------------------------------------------------------------------

/** Torch: only columns 7–8 are sampled by the mesher's slim box; the flame around them shows in the inventory icon. */
function torchTile(px: number, py: number): Pixel {
  const core = px === 7 || px === 8;
  if (py <= 5) {
    const dx = Math.abs(px - 7.5);
    const reach = py === 0 ? -1 : py === 1 ? 0.6 : py === 2 ? 1.6 : py === 3 ? 2.6 : py === 4 ? 2.6 : 1.6;
    if (dx > reach) return CLEAR;
    if (core) return py <= 2 ? [255, 246, 190, 255] : [255, 196, 84, 255];
    return [255, 132, 44, 255];
  }
  if (!core) return CLEAR;
  if (py === 6) return [58, 40, 30, 255];
  return py % 3 === 0 ? [122, 86, 50, 255] : [150, 108, 64, 255];
}

const DANDELION = sprite([
  "................",
  "................",
  "................",
  "................",
  "......YYYY......",
  ".....YYOOYY.....",
  ".....YOOOOY.....",
  ".....YYOOYY.....",
  "......YYYY......",
  ".......GG.......",
  ".......G........",
  "...GG..G..GG....",
  "....GG.G.GG.....",
  ".....GGGGG......",
  ".......G........",
  ".......G........",
], { Y: 0xffd84a, O: 0xf29a2e, G: 0x4f9a4a }, { shade: 0.04 });

const POPPY = sprite([
  "................",
  "................",
  "................",
  ".....RR.RR......",
  "....RRRRRRR.....",
  "....RRKKRRR.....",
  ".....RKKRR......",
  "....RRRRRRR.....",
  ".....RR.RR......",
  ".......G........",
  ".......G..GG....",
  "....GG.G.GG.....",
  ".....GGGG.......",
  ".......G........",
  ".......G........",
  ".......G........",
], { R: 0xe8483a, K: 0x3a1c2a, G: 0x4f9a4a }, { shade: 0.04 });

const SAPLING = sprite([
  "................",
  "................",
  "......LLL.......",
  ".....LLGLL......",
  "....LGGGGLL.....",
  "....GGGLGGG.....",
  "....GGGGGGD.....",
  ".....GGGGDD.....",
  "......DGD.......",
  ".......B........",
  ".......B........",
  "......LB........",
  ".....LLB.G......",
  ".......BGG......",
  ".......B........",
  "......BBB.......",
], { L: 0x8fd06a, G: 0x4fa85a, D: 0x2f7a48, B: 0x6e4a33 }, { shade: 0.04 });

const DEAD_BUSH = sprite([
  "................",
  "................",
  "..B.........B...",
  "...B...B...B....",
  "...B...B..B.....",
  "....B..B.B......",
  ".B...B.BB.....B.",
  "..B...BB.....B..",
  "...BB.BB...BB...",
  ".....BBB..B.....",
  "......BBBB......",
  ".......BB.......",
  ".......BB.......",
  ".......BB.......",
  ".......BB.......",
  "......BBBB......",
], { B: 0x9a7448 }, { shade: 0.08 });

/** Workbench top: a framed board scored with a rule and a set square. */
const BENCH_TOP = sprite([
  "FFFFFFFFFFFFFFFF",
  "F..............F",
  "F.KKKKKKKKKKKK.F",
  "F.K.K.K.K.K.K..F",
  "F..............F",
  "F........S.....F",
  "F.......SS.....F",
  "F......S.S.....F",
  "F.....S..S.....F",
  "F....S...S.....F",
  "F...SSSSSS.....F",
  "F..............F",
  "F..........PP..F",
  "F..........PP..F",
  "F..............F",
  "FFFFFFFFFFFFFFFF",
], { F: 0x6e4a33, K: 0x4a2e1c, S: 0xe8d8b8, P: 0x3a3f4a }, { shade: 0.04 });

/** Workbench side: a mallet and a saw hung on pegs. */
const BENCH_TOOLS = sprite([
  "FFFFFFFFFFFFFFFF",
  "................",
  "..P........P....",
  "..MMMM.....SSSSS",
  "..MMMM.....S.S.S",
  "...HH......SSSSS",
  "...HH.......HH..",
  "...HH.......HH..",
  "...HH...........",
  "...HH...........",
  "................",
  "................",
  "FFFFFFFFFFFFFFFF",
  "F......FF......F",
  "F......FF......F",
  "F......FF......F",
], { F: 0x6e4a33, P: 0x3a3f4a, M: 0x8a909c, H: 0xe8c890, S: 0xc9d0da }, { shade: 0.04 });

/** Workbench front: a drawer with a brass pull and a small vise. */
const BENCH_DRAWER = sprite([
  "FFFFFFFFFFFFFFFF",
  "................",
  ".DDDDDDDDDDDDDD.",
  ".D............D.",
  ".D.....BB.....D.",
  ".D.....BB.....D.",
  ".D............D.",
  ".DDDDDDDDDDDDDD.",
  "................",
  "....VVVVVVVV....",
  "....V......V....",
  "......VVVV......",
  "FFFFFFFFFFFFFFFF",
  "F......FF......F",
  "F......FF......F",
  "F......FF......F",
], { F: 0x6e4a33, D: 0x86582f, B: 0xf2c14e, V: 0x5a606c }, { shade: 0.04 });

/** Furnace mouth: a round arch with a grate; `lit` fills it with embers. */
function furnaceFront(lit: boolean): Painter {
  return (px, py, noise) => {
    const dx = px - 7.5;
    const arch = py >= 5 && py <= 12 && Math.abs(dx) <= 4.5 && (py >= 8 || Math.hypot(dx, py - 8.5) <= 4.6);
    if (py === 13 && Math.abs(dx) <= 5.5) return solid(0x3f4450, 0.9 + noise * 0.1);
    if (!arch) {
      const rim = py >= 4 && py <= 12 && Math.abs(dx) <= 5.5 && (py >= 8 || Math.hypot(dx, py - 8.5) <= 5.6);
      return rim ? solid(0x535a68, 0.95 + noise * 0.1) : dressed(px, py, noise, 0x747d8c);
    }
    if (px % 3 === 0 && py >= 10) return solid(0x2a2d36);
    if (!lit) return solid(0x16181e, 1 + noise * 0.3);
    const heat = (py - 5) / 7;
    return heat > 0.7 ? solid(0xfff0a0, 0.95 + noise * 0.1) : heat > 0.35 ? solid(0xff9a2e, 0.95 + noise * 0.1) : solid(0xc8401c, 0.9 + noise * 0.2);
  };
}

const BOOKS = sprite([
  "................",
  ".AAB.CCDDD.EFFG.",
  ".AAB.CCDDD.EFFG.",
  ".AABBCCDDDEEFFG.",
  ".AABBCCDDDEEFFG.",
  ".AABBCCDDDEEFFG.",
  ".AABBCCDDDEEFFG.",
  "................",
  "................",
  ".HHII.JJJKK.LLM.",
  ".HHII.JJJKK.LLM.",
  ".HHIIJJJJKKLLLM.",
  ".HHIIJJJJKKLLLM.",
  ".HHIIJJJJKKLLLM.",
  ".HHIIJJJJKKLLLM.",
  "................",
], { A: 0x2f5d62, B: 0xe8a33a, C: 0xb5583c, D: 0x4f9a5a, E: 0x7a4fb5, F: 0xd9c9a8, G: 0x3a5f8a, H: 0xb5583c, I: 0xd9c9a8, J: 0x2f5d62, K: 0xe8a33a, L: 0x4f9a5a, M: 0x7a4fb5 }, { shade: 0.05 });

/** Chest panel: honey wood bound with teal straps; the front carries a brass clasp. */
function chestPanel(kind: "top" | "side" | "front"): Painter {
  return (px, py, noise) => {
    if (kind === "front" && px >= 6 && px <= 9 && py >= 5 && py <= 9) return px >= 7 && px <= 8 && py >= 6 && py <= 8 ? solid(0x8a6a1e) : solid(0xf2c14e, 0.95 + noise * 0.1);
    if (px === 0 || px === 15 || py === 0 || py === 15) return solid(0x4a2e1c, 0.95 + noise * 0.1);
    if (kind === "top" ? px === 4 || px === 11 : px === 3 || px === 12) return solid(0x2f6d70, 0.95 + noise * 0.1);
    if (kind !== "top" && py === 6) return solid(0x4a2e1c, 0.95 + noise * 0.1);
    return planks(px, py, noise, kind !== "top" && py < 6 ? 0xd3a468 : 0xc8955a);
  };
}

function mobFace(base: Painter, rows: readonly string[], palette: Palette): Painter {
  return overlay(base, sprite(rows, palette, { shade: 0 }));
}

// Creature faces: 16 × 16 letter maps laid over each creature's skin painter.

const MOSSBACK_FACE = [
  "................",
  "................",
  "................",
  "................",
  "..DD........DD..",
  "..KW........WK..",
  "..KK........KK..",
  "................",
  "................",
  "................",
  "......N..N......",
  "................",
  "...MMMMMMMMMM...",
  "....M......M....",
  "................",
  "................",
];

const SNUFFLER_FACE = [
  "................",
  "SS............SS",
  "SS............SS",
  "................",
  "...KK......KK...",
  "...KW......WK...",
  "................",
  ".....PPPPPP.....",
  "....PPPPPPPP....",
  "....PPPPPPPP....",
  "....PPNPPNPP....",
  "....PPPPPPPP....",
  ".....PPPPPP.....",
  "................",
  "................",
  "................",
];

const LOPER_FACE = [
  "................",
  "......BBBB......",
  "......BBBB......",
  ".KK...BBBB...KK.",
  ".KW...BBBB...WK.",
  ".KK...BBBB...KK.",
  "......BBBB......",
  "......BBBB......",
  ".....BBBBBB.....",
  "....MMMMMMMM....",
  "...MMMMMMMMMM...",
  "...MMNMMMMNMM...",
  "...MMNMMMMNMM...",
  "...MMMMMMMMMM...",
  "....MMDDDDMM....",
  "................",
];

const TUFTRAM_FACE = [
  "FFFFFFFFFFFFFFFF",
  "FFFFFFFFFFFFFFFF",
  "FF.FFFFFFFFFF.FF",
  "F....FFFFFF....F",
  "................",
  "..YY........YY..",
  "..YK........KY..",
  "..YY........YY..",
  "................",
  "................",
  ".....LLLLLL.....",
  "....LLNLLNLL....",
  "....LLLLLLLL....",
  ".....LMMMML.....",
  "................",
  "................",
];

function finletScale(px: number, py: number, noise: number): Pixel {
  if (py < 5) return speckle((px + py) % 4 === 0 ? 0xb9762a : 0xd9963a, noise, 0.08);
  const scale = (px + (py % 4 < 2 ? 0 : 2)) % 4 === 0 && py % 2 === 0;
  return speckle(scale ? 0x8fb0bd : py > 12 ? 0xe4f0f2 : 0xbcd6de, noise, 0.06);
}

const RUSH_PALETTE = { G: 0x6f9a48, L: 0x93bd5c, D: 0x4f7636, B: 0x7a4f2a, T: 0x9c6b3a };
const RUSH_TIP = sprite([
  "................",
  "...B.......T....",
  "...B..B....T....",
  "...T..B....B..B.",
  "...T..T.L..B..B.",
  "...G..T.L..G..T.",
  "..DG..G.L..G..T.",
  "..DG..G.LD.G..G.",
  "..DG.LG.LD.G.LG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
  "..DG.LG.GD.GDLG.",
], RUSH_PALETTE);
const RUSH_STALK_SPRITE = sprite(Array.from({ length: 16 }, () => "..DG.LG.GD.GDLG."), RUSH_PALETTE);

// The stonewake's face, and the same carving on the idol that wakes it: a heavy brow, amber eyes, a slot of a mouth.
const STONEWAKE_FACE = [
  "................",
  "................",
  "..KKKKKKKKKKKK..",
  "..KDDDDDDDDDDK..",
  "................",
  "..AAAA....AAAA..",
  "..AYYA....AYYA..",
  "..AAAA....AAAA..",
  "................",
  "......KKKK......",
  "................",
  "...KKKKKKKKKK...",
  "...KAKAKKAKAK...",
  "...KKKKKKKKKK...",
  "................",
  "................",
];

const PEDDLER_FACE = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "..KK........KK..",
  "..WK........WK..",
  "................",
  "......MMMM......",
  "....BBBBBBBB....",
  "...BBBBBBBBBB...",
  "....BBBBBBBB....",
  ".....BBBBBB.....",
  "................",
  "................",
  "................",
];

const FINLET_FACE = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  ".WWW........WWW.",
  ".WKW........WKW.",
  ".WWW........WWW.",
  "................",
  "................",
  ".....MMMMMM.....",
  "................",
  "................",
  "................",
  "................",
];

const PIPWING_FACE = [
  "................",
  "................",
  "................",
  "..WWW......WWW..",
  "..WKW......WKW..",
  "..WWW......WWW..",
  "................",
  "................",
  ".....OOOOOO.....",
  "......OOOO......",
  ".......OO.......",
  "................",
  "...CC......CC...",
  "..CCCC....CCCC..",
  "................",
  "................",
];

function paddlebackShell(px: number, py: number, noise: number): Pixel {
  // Plates eight across, each with a pale seam round it and a darker heart.
  const cx = px % 8; const cy = py % 8;
  const seam = cx === 0 || cy === 0;
  const heart = cx >= 3 && cx <= 5 && cy >= 3 && cy <= 5;
  return solid(seam ? 0xa9d6c0 : heart ? 0x1f5f58 : 0x2f8073, 0.9 + noise * 0.16);
}

function paddlebackSkin(px: number, py: number, noise: number): Pixel {
  return solid((px * 5 + py * 3) % 13 === 0 ? 0x8c7448 : 0xd8c28e, 0.9 + noise * 0.14);
}

const PADDLEBACK_FACE = [
  "................",
  "................",
  "................",
  "................",
  "KKK..........KKK",
  "KWK..........KWK",
  "KKK..........KKK",
  "................",
  "................",
  "................",
  "..MMMMMMMMMMMM..",
  "................",
  "................",
  "................",
  "................",
  "................",
];

function stiltwaderPlume(px: number, py: number, noise: number): Pixel {
  return solid((py + Math.floor(px / 4)) % 4 === 0 ? 0x566574 : 0x74879a, 0.9 + noise * 0.16);
}

const STILTWADER_FACE = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  ".KK..........KK.",
  ".YK..........KY.",
  ".KK..........KK.",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
];

const SQUALL_FACE = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "KKKK........KKKK",
  "KYYK........KYYK",
  "KYYK........KYYK",
  "KKKK........KKKK",
  "................",
  "................",
  "....MMMMMMMM....",
  "....M.M..M.M....",
  "................",
  "................",
  "................",
];

const DRIFTLING_FACE = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "...KK......KK...",
  "..KWKK....KWKK..",
  "..KKKK....KKKK..",
  "...KK......KK...",
  "................",
  "......MMMM......",
  ".......MM.......",
  "................",
  "................",
  "................",
  "................",
];

const GLOOMKIN_FACE = [
  "................",
  "................",
  "................",
  "................",
  ".AAAA......AAAA.",
  ".AYYA......AYYA.",
  ".AYYA......AYYA.",
  ".AAAA......AAAA.",
  "................",
  "................",
  "................",
  "..K..K..K..K..K.",
  "..KKKKKKKKKKKK..",
  "...K..K..K..K...",
  "................",
  "................",
];

const THORNBACK_FACE = [
  "................",
  "Q..............Q",
  "QQ............QQ",
  "................",
  "................",
  "..RRR......RRR..",
  "..RKR......RKR..",
  "................",
  "................",
  "................",
  "....DD....DD....",
  "................",
  "..W.W.W..W.W.W..",
  "..DDDDDDDDDDDD..",
  "................",
  "................",
];

const SPORECAP_FACE = [
  "................",
  "................",
  "................",
  "................",
  "....KK....KK....",
  "....KK....KK....",
  "....KW....KW....",
  "................",
  "................",
  "......DDDD......",
  ".......DD.......",
  "................",
  "................",
  "................",
  "................",
  "................",
];

const WAYFARER_FACE = [
  "HHHHHHHHHHHHHHHH",
  "HHHHHHHHHHHHHHHH",
  "HHHHHHHHHHHHHHHH",
  "HHH..........HHH",
  "HH............HH",
  "HH.BBB....BBB.HH",
  "HH............HH",
  "HH..WG....GW..HH",
  "HH..WG....GW..HH",
  "HH............HH",
  "HH.....NN.....HH",
  "HH............HH",
  "HH....MMMM....HH",
  "HHH..........HHH",
  "SSSSSSSSSSSSSSSS",
  "SSSSSSSSSSSSSSSS",
];

// --- Painter table ----------------------------------------------------------------------

/** Armour icons: one silhouette per slot, recoloured per material. */
const ARMOR_SHAPES: readonly (readonly string[])[] = [
  [
    "................",
    "................",
    "................",
    "....MMMMMMMM....",
    "...MLLLLLLMMM...",
    "..MLLLMMMMMMDM..",
    "..MLLMMMMMMMDM..",
    "..MLMMMMMMMMDM..",
    "..MMMMMMMMMMDM..",
    "..MMMDDDDDDMDM..",
    "..MMD......DDM..",
    "..MMD......DDM..",
    "..MD........DM..",
    "................",
    "................",
    "................",
  ],
  [
    "................",
    "..MMM......MMM..",
    ".MLLMM....MMMDM.",
    ".MLMMMMMMMMMMDM.",
    ".MLMMMLLLMMMMDM.",
    ".MMMMMLMMMMMDDM.",
    "..MMMMMMMMMMDM..",
    "...MLMMMMMMDM...",
    "...MLMMMMMMDM...",
    "...MLMMMMMMDM...",
    "...MMMMMMMMDM...",
    "...MMMMMMMDDM...",
    "...MMDDDDDDDM...",
    "...MMMMMMMMMM...",
    "................",
    "................",
  ],
  [
    "................",
    "...MMMMMMMMMM...",
    "...MLLLLLLMDM...",
    "...MLMMMMMMDM...",
    "...MMMMMMMMDM...",
    "...MLMMDDMMDM...",
    "...MLMM..MMDM...",
    "...MLMM..MMDM...",
    "...MLMM..MMDM...",
    "...MLMM..MMDM...",
    "...MMMM..MMDM...",
    "...MMMM..MMDM...",
    "...MMDM..MDDM...",
    "...MMMM..MMMM...",
    "................",
    "................",
  ],
  [
    "................",
    "................",
    "................",
    "................",
    "................",
    "..MMMM....MMMM..",
    "..MLMM....MLMM..",
    "..MLMM....MLMM..",
    "..MLMM....MLMM..",
    "..MLMM....MLMM..",
    ".MMLMM....MLMMM.",
    ".MLMMM....MMMDM.",
    ".MMMDM....MDDDM.",
    ".MMMMM....MMMMM.",
    "................",
    "................",
  ],
];
const ARMOR_PALETTES: readonly Palette[] = [{ L: 0xd8a877, M: 0xa9774a, D: 0x7a5232 }, { L: 0xf4f4f4, M: 0xc9cdd3, D: 0x8d939c }, { L: 0xb8fbf5, M: 0x4de3e3, D: 0x1fa3ad }];
/** Tiles 224–235: hide, iron and diamond rows of head, body, legs and feet. */
const ARMOR_PAINTERS: Readonly<Record<number, Painter>> = Object.fromEntries(ARMOR_PALETTES.flatMap((palette, material) => ARMOR_SHAPES.map((rows, slot) => [ITEM_TILE.hideCap + material * 4 + slot, item(rows, palette)] as const)));

const PAINTERS: Readonly<Record<number, Painter>> = Object.freeze({
  ...ARMOR_PAINTERS,
  // Blocks
  [TILE.stone]: (px, py, noise) => rock(px, py, noise),
  [TILE.grassTop]: turfTop,
  [TILE.grassSide]: turfSide,
  [TILE.dirt]: (px, py, noise) => soil(px, py, noise),
  [TILE.cobblestone]: (px, py, noise) => cobble(px, py, noise),
  [TILE.planks]: (px, py, noise) => planks(px, py, noise),
  // A hatch: upright boards in a darker frame, held by two battens, with an iron pull.
  [TILE.hatch]: (px, py, noise) => {
    if (px === 0 || py === 0 || px === 15 || py === 15) return solid(0x86582f, 0.9 + noise * 0.1);
    if (px >= 11 && px <= 12 && py >= 7 && py <= 8) return solid(0x4a4f57, py === 7 ? 1.15 : 0.9);
    if (py === 3 || py === 4 || py === 11 || py === 12) return solid(0xa9773f, (py === 3 || py === 11 ? 1.06 : 0.92) + (noise - 0.5) * 0.06);
    if (px % 5 === 0) return solid(0x86582f, 1 + noise * 0.1);
    return solid(0xc8955a, (px % 5 === 1 ? 1.07 : 1) + (noise - 0.5) * 0.05);
  },
  // Chime: a plank box with a round sound hole on top and an amber stud in each side.
  [TILE.chimeTop]: (px, py, noise) => {
    const reach = Math.hypot(px - 7.5, py - 7.5);
    if (reach < 3.2) return solid(0x2b1c12, 0.9 + noise * 0.15);
    if (reach < 4.3) return solid(0x86582f, 1 + noise * 0.1);
    return planks(px, py, noise);
  },
  [TILE.chimeSide]: (px, py, noise) => {
    if (px === 0 || px === 15 || py === 0 || py === 15) return solid(0x86582f, 0.92 + noise * 0.1);
    const reach = Math.hypot(px - 7.5, py - 7.5);
    if (reach < 1.6) return solid(0xffd27a, 1 + noise * 0.08);
    if (reach < 2.7) return solid(0xe8a33a, 0.95 + noise * 0.1);
    if (reach < 3.6) return solid(0x86582f, 0.95 + noise * 0.1);
    return planks(px, py, noise);
  },
  // The Gloam. Duskstone: slate with the violet of the sky it hangs in.
  [TILE.duskstone]: (px, py, noise) => rock(px, py, noise, 0x5c5876, 31),
  // Gloam turf: a deep sea-green moss with pale tufts and a mote of light here and there.
  [TILE.gloamTurfTop]: (px, py, noise) => {
    const fleck = hash2(px, py, 951);
    if (fleck > 0.985) return solid(0xd8fff0, 1);
    if (fleck < 0.1) return wash(0x6fc7b8, px, py, noise, 952, 0.06);
    if (hash2(px, (py + 15) % 16, 951) < 0.1) return wash(0x2c6f70, px, py, noise, 952, 0.06);
    return wash(0x3f8f8a, px, py, noise, 952, 0.1);
  },
  [TILE.gloamTurfSide]: (px, py, noise) => {
    const edge = turfEdge(px);
    if (py < edge) return wash(py === 0 ? 0x57aaa0 : 0x3f8f8a, px, py, noise, 952, 0.08);
    if (py === edge) return wash(0x2a5f62, px, py, noise, 952, 0.04);
    return rock(px, py, noise, 0x5c5876, 31);
  },
  // Glowbough: silver bark with threads of light in its grooves, a pale heart, and leaves that shine of themselves.
  [TILE.glowboughLog]: (px, py, noise) => hash2(px, py >> 1, 955) < 0.05 ? solid(0x7fe8d0, 0.95 + noise * 0.1) : bark(px, py, noise, 0xaeb9c6, 0x6f7a8c, true),
  [TILE.glowboughLogTop]: (px, py, noise) => endGrain(px, py, noise, 0xd6e2e6, 0xa9bcc6, 0x8f9aaa),
  [TILE.glowboughLeaves]: (px, py, noise) => {
    const leaf = foliage(px, py, noise, 921);
    if (leaf[3] === 0) return CLEAR;
    if (hash2(px, py, 956) < 0.07) return solid(0xe8fff6, 1);
    return solid(0x5fe0c8, 0.35 + leaf[0] / 255 * 0.7);
  },
  // Wellstone: dressed stone with a course of amber studs; from above, one stud in the middle of each.
  [TILE.wellstone]: (px, py, noise) => (py === 7 || py === 8) && px % 4 < 2 ? solid(py === 7 ? 0xf2bd5a : 0xc9862a, 0.95 + noise * 0.1) : dressed(px, py, noise, 0x6f7f95),
  [TILE.wellstoneTop]: (px, py, noise) => {
    const reach = Math.hypot(px - 7.5, py - 7.5);
    if (reach < 1.6) return solid(0xf2bd5a, 0.95 + noise * 0.1);
    if (reach < 2.7) return solid(0x4a5568, 0.9 + noise * 0.1);
    return dressed(px, py, noise, 0x6f7f95);
  },
  // A stillpool: water gone dark and quiet, holding another sky's stars.
  [TILE.stillpool]: (px, py, noise) => {
    const star = hash2(px, py, 957);
    if (star > 0.988) return solid(0xffffff, 1);
    if (star > 0.95) return solid(0x9fc8ff, 0.8 + noise * 0.2);
    const drift = smooth(px, py, 958, 3);
    return drift > 0.62 ? solid(0x2a4a7a, 0.8 + noise * 0.1) : solid(0x1a1f4a, 0.85 + drift * 0.4 + noise * 0.06);
  },
  // Wispgrass: thin pale blades whose tips catch the light.
  [TILE.wispgrass]: (px, py) => {
    const blade = blades(px, py);
    if (blade[3] === 0) return CLEAR;
    return blade[0] > 225 ? solid(0xe8fff6, 1) : solid(0x9fd8d0, 0.4 + blade[0] / 255 * 0.65);
  },
  // Starbloom: five pale petals round a bright heart, on a thin stem.
  [TILE.starbloom]: sprite([
    "................",
    "................",
    "................",
    ".......P........",
    "......PPP.......",
    "...PP.PWP.PP....",
    "...PPPWHWPPP....",
    "....PPWHWPP.....",
    ".....PPWPP......",
    "....PP.G.PP.....",
    "....P..G..P.....",
    ".......G........",
    "....LL.G.LL.....",
    ".....LLGLL......",
    ".......G........",
    ".......G........",
  ], { P: 0xcfe0ff, W: 0xf4f8ff, H: 0xfff2a8, G: 0x4f9a94, L: 0x6fc7b8 }, { shade: 0.04 }),
  [TILE.duskBricks]: (px, py, noise) => bricks(px, py, noise, 0x5c5876, 0x38354c),
  [TILE.glowboughPlanks]: (px, py, noise) => planks(px, py, noise, 0xc9d6dc, 0x8f9fae),
  // Ribbonweed: three fronds that sway once over the height of a tile, so a stand of it joins from cell to cell.
  // Peat: near-black fibrous soil, with pale root threads lying every which way in it.
  [TILE.peat]: (px, py, noise) => {
    const thread = (px * 7 + py * 3) % 17 === 0 || (px * 2 + py * 9) % 23 === 0;
    return thread ? solid(0x7a5c3a, 0.85 + noise * 0.2) : wash((px + py * 3) % 7 < 2 ? 0x2c1f16 : 0x3b2a1e, px, py, noise, 947, 0.1, 0.05);
  },
  // Floatleaf: a round pad with a notch cut to its middle, veins fanning from the stalk.
  [TILE.floatleaf]: (px, py, noise) => {
    const dx = px - 7.5; const dy = py - 7.5;
    const reach = Math.hypot(dx, dy);
    if (reach > 7.2) return CLEAR;
    // The notch: a wedge open to the south-east.
    if (dx > 0.5 && dy > 0.5 && Math.abs(dx - dy) < 1.2 + reach * 0.12) return CLEAR;
    if (reach > 6.2) return solid(0x2f6f3a, 0.9 + noise * 0.12);
    const angle = Math.atan2(dy, dx);
    const vein = Math.abs(Math.sin(angle * 4)) < 0.16 && reach > 1.2;
    return solid(vein ? 0x9bd27a : reach < 1.3 ? 0xd9e88a : 0x4f9a4a, 0.9 + noise * 0.14);
  },
  // The tip: the same three ribbons, each running out at its own height.
  [TILE.ribbonweedTip]: (px, py, noise) => {
    for (const [root, phase, wide, ends] of [[3, 0, 2, 5], [8, 2.1, 3, 1], [12, 4.2, 2, 8]] as const) {
      if (py < ends) continue;
      const lean = Math.round(Math.sin((py / 16) * Math.PI * 2 + phase) * 1.4);
      // A ribbon narrows to a point over its last three pixels.
      const taper = py - ends < 3 ? (wide > 2 && py - ends >= 1 ? 2 : 1) : wide;
      const from = root + lean + (wide - taper > 1 ? 1 : 0);
      if (px < from || px >= from + taper) continue;
      if (px === from && taper > 1) return solid(0x1f6f5a, 0.9 + noise * 0.15);
      return py - ends < 2 ? solid(0x8fe0b0, 0.95 + noise * 0.1) : (py + root) % 5 === 0 ? solid(0x8fe0b0, 0.95 + noise * 0.1) : solid(px === from + taper - 1 && taper > 2 ? 0x57c08c : 0x2f9a72, 0.92 + noise * 0.14);
    }
    return CLEAR;
  },
  [TILE.ribbonweed]: (px, py, noise) => {
    for (const [root, phase, wide] of [[3, 0, 2], [8, 2.1, 3], [12, 4.2, 2]] as const) {
      const lean = Math.round(Math.sin((py / 16) * Math.PI * 2 + phase) * 1.4);
      const from = root + lean;
      if (px < from || px >= from + wide) continue;
      if (px === from) return solid(0x1f6f5a, 0.9 + noise * 0.15);
      return (py + root) % 5 === 0 ? solid(0x8fe0b0, 0.95 + noise * 0.1) : solid(px === from + wide - 1 && wide > 2 ? 0x57c08c : 0x2f9a72, 0.92 + noise * 0.14);
    }
    return CLEAR;
  },
  [ITEM_TILE.ribbonCrisp]: item([
    "................",
    "................",
    "................",
    "....DDDD........",
    "...DGGGLD.......",
    "...DGLGGGDD.....",
    "....DGGLGGGD....",
    ".....DGGGLGGD...",
    "......DLGGGGD...",
    ".....DGGGLGD....",
    "....DGGLGGD.....",
    "....DGGGGD......",
    ".....DDDD.......",
    "................",
    "................",
    "................",
  ], { D: 0x2a4a34, G: 0x4f8a5a, L: 0x9ac878 }),
  // A daystar: a four-rayed star in a dusk-brick cage, slate and dim until it is kindled, then white gold.
  ...Object.fromEntries(([[TILE.daystar, false], [TILE.daystarLit, true]] as const).map(([tile, lit]) => [tile, (px: number, py: number, noise: number): Pixel => {
    const cx = Math.abs(px - 7.5); const cy = Math.abs(py - 7.5);
    if (Math.max(cx, cy) > 6.5) return speckle((px + py) % 4 === 0 ? 0x565c7a : 0x3d4160, noise, 0.06);
    const ray = cx * cy;
    const reach = Math.hypot(cx, cy);
    if (reach < 1.6) return lit ? solid(0xffffff) : solid(0xd9a24a, 0.9 + noise * 0.1);
    if (ray < 1.3 && reach < 6.2) return lit ? solid(0xfff3c0, 1.08 - reach * 0.03) : solid(0xaab4d0, 0.95 - reach * 0.04 + noise * 0.05);
    if (ray < 3.4 && reach < 4.2) return lit ? solid(0xffd66a, 1.05 - reach * 0.03) : solid(0x7f89aa, 0.9 + noise * 0.06);
    return lit ? solid(0xf2a83a, 0.92 + (noise - 0.5) * 0.08 - reach * 0.02) : solid(0x2c3050, 0.9 + noise * 0.12);
  }])),
  [ITEM_TILE.glowpear]: item([
    "................",
    "................",
    "........S.......",
    ".......SL.......",
    "......GGGG......",
    ".....GGWGGG.....",
    ".....GWGGGG.....",
    "....GGGGGGGG....",
    "...GGWGGGGGGG...",
    "...GGGGGGGGGG...",
    "...GGGGGGGGGG...",
    "....GGGGGGGG....",
    ".....GGGGGG.....",
    "................",
    "................",
    "................",
  ], { S: 0x8f9aaa, L: 0x5fe0c8, G: 0x7fe8d0, W: 0xe8fff6 }),
  // A chute from above: a plank rim round an iron bowl that falls away to a dark throat.
  [TILE.chuteTop]: (px, py, noise) => {
    const edge = Math.min(px, py, 15 - px, 15 - py);
    if (edge < 2) return solid(0xc8955a, 0.9 + noise * 0.16 + (edge === 0 ? -0.14 : 0) + ((px + py) % 5 === 0 ? -0.06 : 0));
    const reach = Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5));
    if (reach < 2) return solid(0x14161a, 0.9 + noise * 0.1);
    return solid(0x5a606a, 0.62 + reach * 0.06 + noise * 0.1);
  },
  // Its side: a band of planks for the bowl, riveted iron below for the throat and spout.
  [TILE.chuteSide]: (px, py, noise) => {
    if (py < 6) return solid(py === 5 ? 0x86582f : 0xc8955a, 0.9 + noise * 0.16 + (py === 0 ? 0.06 : 0) + (px % 8 === 0 ? -0.14 : 0));
    if ((px === 5 || px === 10) && (py === 7 || py === 13)) return solid(0xb8bec8, 1 + noise * 0.08);
    if (py === 6 || py === 12) return solid(0x3c4048, 0.95 + noise * 0.1);
    return solid(0x6a707a, 0.86 + noise * 0.16 + (px === 4 || px === 11 ? -0.1 : 0));
  },
  // A shelf, as it shows in the pack: a board on two brackets with a jar and a book stood on it.
  [TILE.shelfIcon]: item([
    "................",
    "................",
    "..GGG...........",
    ".GJJJG....RRBB..",
    ".GJJJG....RRBB..",
    ".GJJJG....RRBB..",
    ".GJJJG....RRBB..",
    "..GGG.....RRBB..",
    "LLLLLLLLLLLLLLLL",
    "PPPPPPPPPPPPPPPP",
    "..D..........D..",
    "..DD........DD..",
    "..D.D......D.D..",
    "..D..........D..",
    "................",
    "................",
  ], { L: 0xe6c487, P: 0xc8955a, D: 0x86582f, G: 0xb8d4dc, J: 0xe8a33a, R: 0xb0452e, B: 0xe6dcc0 }),
  // Track, seen from above and running north and south: two iron rails on oak sleepers, clear between.
  [TILE.trackStraight]: (px, py, noise) => trackTile(px, py, noise, 0x9aa0a8, 0x5f656d),
  // Drive track: the same line with amber let into the rails and a studded sleeper, bright when a signal is on it.
  [TILE.driveTrack]: (px, py, noise) => (py % 4 === 1 && px >= 6 && px <= 9 ? solid(0x8a5a1c, 0.95 + noise * 0.1) : trackTile(px, py, noise, 0xa9823f, 0x6e5220)),
  [TILE.driveTrackLit]: (px, py, noise) => (py % 4 === 1 && px >= 6 && px <= 9 ? solid(0xffd27a, 1 + noise * 0.06) : trackTile(px, py, noise, 0xffc861, 0xc98a2b)),
  // A bend joining the north edge to the east: both rails swing round the north-east corner.
  [TILE.trackBend]: (px, py, noise) => {
    const reach = Math.hypot(px - 15.5, py + 0.5);
    // The rails meet the straights' own: bright at 3.5 and 12.5 pixels out from the corner, shadowed on their outer sides.
    if (Math.abs(reach - 3.5) < 0.55 || Math.abs(reach - 12.5) < 0.55) return solid(0x9aa0a8, 0.95 + noise * 0.12);
    if (Math.abs(reach - 2.5) < 0.5 || Math.abs(reach - 13.5) < 0.5) return solid(0x5f656d, 0.95 + noise * 0.1);
    // Three sleepers fan out from the corner.
    if (reach > 1.5 && reach < 14.6) {
      const turn = Math.atan2(py + 0.5, 15.5 - px) / (Math.PI / 2);
      for (const spoke of [1 / 6, 1 / 2, 5 / 6]) if (Math.abs(turn - spoke) * (Math.PI / 2) * reach < 1.05) return solid(0x86582f, (turn < spoke ? 1.05 : 0.88) + noise * 0.15);
    }
    return CLEAR;
  },
  // Relays and contraries, seen from above: a stone tablet with its mark pointing the way the signal runs on.
  ...Object.fromEntries([0, 1, 2, 3].flatMap((facing) => [false, true].flatMap((lit) => [
    [TILE.relay + facing * 2 + (lit ? 1 : 0), turned(facing, (bx, by, noise) => tablet(bx, by, noise, false, lit))],
    [TILE.contrary + facing * 2 + (lit ? 1 : 0), turned(facing, (bx, by, noise) => tablet(bx, by, noise, true, lit))],
  ]))) as Record<number, Painter>,
  // A shunt: its working face is a plank plate bound in iron with an amber boss; the same plate rides the end of its arm.
  [TILE.shuntFace]: shuntPlate,
  [TILE.shuntHead]: shuntPlate,
  // With the arm out, the face is an iron-rimmed well with the shaft standing in it.
  [TILE.shuntOpen]: (px, py, noise) => {
    if (px === 0 || py === 0 || px === 15 || py === 15) return solid(0x4a4f57, 0.9 + noise * 0.15);
    if (px === 1 || py === 1 || px === 14 || py === 14) return solid(0x6a707a, 0.95 + noise * 0.1);
    if (px >= 6 && px <= 9 && py >= 6 && py <= 9) return solid(0xb5803a, (px === 6 || py === 6 ? 1.12 : px === 9 || py === 9 ? 0.82 : 1) + (noise - 0.5) * 0.06);
    return solid(0x2b1c12, 0.75 + noise * 0.25 + (px === 2 || py === 2 ? -0.15 : 0));
  },
  // Its sides are fieldstone in an iron frame, cross-braced corner to corner, so they read the same whichever way it lies.
  [TILE.shuntSide]: (px, py, noise) => {
    if (px === 0 || py === 0 || px === 15 || py === 15) return solid(0x4a4f57, 0.9 + noise * 0.15);
    if ((px === 1 || px === 14) && (py === 1 || py === 14)) return solid(0xb8bec8, 1 + noise * 0.08);
    if (px === py || px === 15 - py) return solid(0xc9923f, 1 + noise * 0.12);
    if (px === py + 1 || px === 14 - py) return solid(0x7a5320, 0.9 + noise * 0.1);
    if (px === 1 || py === 1 || px === 14 || py === 14) return solid(0x6a707a, 0.95 + noise * 0.1);
    return cobble(px, py, noise);
  },
  // Its back: fieldstone in the same frame, with an amber socket where the signal is taken in.
  [TILE.shuntBack]: (px, py, noise) => {
    if (px === 0 || py === 0 || px === 15 || py === 15) return solid(0x4a4f57, 0.9 + noise * 0.15);
    const reach = Math.hypot(px - 7.5, py - 7.5);
    if (reach < 1.6) return solid(0xe8a33a, 0.95 + noise * 0.12);
    if (reach < 2.8) return solid(0x4a4f57, 0.9 + noise * 0.12);
    return cobble(px, py, noise);
  },
  [TILE.shuntShaft]: (px, py, noise) => solid(0xb5803a, 0.92 + noise * 0.16 + ((px + py) % 4 === 0 ? -0.08 : 0)),
  // Cookfire, seen from above: a ring of fieldstones round two charred logs and a bed of embers.
  [TILE.cookfireTop]: (px, py, noise) => {
    const dx = px - 7.5; const dy = py - 7.5;
    const reach = Math.max(Math.abs(dx), Math.abs(dy));
    if (reach > 5.5) {
      const stone = (Math.floor((px + (py > 12 || py < 3 ? 1 : 0)) / 4) + Math.floor(py / 4)) % 2 === 0 ? 0x8d9199 : 0x777b84;
      const seam = reach > 7 ? 0.82 : (px % 4 === 3 && (py < 3 || py > 12)) || (py % 4 === 3 && (px < 3 || px > 12)) ? 0.78 : 1;
      return solid(stone, seam * (0.94 + noise * 0.12));
    }
    if (reach > 4.5) return solid(0x2a2523, 0.9 + noise * 0.2);
    const onLog = Math.abs(dx - dy) < 1.6 || Math.abs(dx + dy) < 1.6;
    if (onLog) return noise > 0.72 ? solid(0xff8a2b, 1.05) : solid(0x3b2a20, 0.85 + noise * 0.3);
    return noise > 0.55 ? solid(0xffb347, 0.95 + noise * 0.1) : noise > 0.25 ? solid(0xd9541e) : solid(0x4a2a1c);
  },
  // Its side: one course of fieldstones, drawn the same all the way up so any slice of it reads as stone.
  [TILE.cookfireSide]: (px, py, noise) => {
    const stone = Math.floor((px + (Math.floor(py / 4) % 2) * 2) / 4) % 2 === 0 ? 0x8d9199 : 0x777b84;
    const seam = py % 4 === 0 || (px + (Math.floor(py / 4) % 2) * 2) % 4 === 0 ? 0.76 : 1;
    return solid(stone, seam * (0.94 + noise * 0.12));
  },
  [TILE.flame]: sprite([
    "................",
    "................",
    ".......R........",
    ".......RR.......",
    "......RRO.......",
    "......ROOR..R...",
    "..R..RROOR.RR...",
    "..RR.ROOORRRO...",
    "..ORRROYOORROR..",
    "..OORROYYOROOR..",
    ".ROOROOYYOOOYR..",
    ".ROYOOYYYYOYYOR.",
    ".ROYYOYYWYYYYOR.",
    ".ROYYYYWWYYWYOR.",
    "..OYYWWWWWWWYO..",
    "..OOYWWWWWWYOO..",
  ], { R: 0xd9541e, O: 0xff8a2b, Y: 0xffc94a, W: 0xfff1b0 }),
  [TILE.flameHigh]: sprite([
    "................",
    ".........R......",
    "........RR......",
    "...R....ROR.....",
    "...RR..RROR.....",
    "...ROR.ROORR....",
    "..RROR.ROYOR.R..",
    "..ROORRROYORRR..",
    "..ROYOROOYOROR..",
    ".RROYOOOYYOOOR..",
    ".ROOYYOYYYYOYRR.",
    ".ROYYYOYWYYYYOR.",
    ".ROYWYYWWYYWYOR.",
    ".ROYWWYWWWYWYOR.",
    "..OYYWWWWWWWYO..",
    "..OOYWWWWWWYOO..",
  ], { R: 0xd9541e, O: 0xff8a2b, Y: 0xffc94a, W: 0xfff1b0 }),
  [TILE.cookfireIcon]: sprite([
    "................",
    "................",
    ".......R........",
    "......RRO.......",
    "......ROOR.R....",
    "...R.RROORRR....",
    "...RRROYOORO....",
    "...OOROYYOOOR...",
    "..ROOOYYYYOYR...",
    "..ROYYYWWYYYOR..",
    "..LOYYWWWWYYOL..",
    ".LLDLLLLLLLLDLL.",
    ".GGSGGSSGGSGGSG.",
    "GGSSGSSGGSSGGSSG",
    "GSSGGSSSGGSSGGSG",
    ".GGGSGGGGSGGGGG.",
  ], { R: 0xd9541e, O: 0xff8a2b, Y: 0xffc94a, W: 0xfff1b0, L: 0x5a3d28, D: 0x3b2a20, G: 0x8d9199, S: 0x6f737c }),
  [TILE.bedrock]: (px, py, noise) => rock(px, py, noise, 0x2c2f3a, 31),
  [TILE.water]: water,
  [TILE.lava]: lava,
  [TILE.sand]: sand,
  [TILE.gravel]: gravel,
  [TILE.goldOre]: (px, py, noise) => ore(px, py, noise, 0xf6cf45, 21, "nugget"),
  [TILE.ironOre]: (px, py, noise) => ore(px, py, noise, 0xd9a27a, 22, "nugget"),
  [TILE.coalOre]: (px, py, noise) => ore(px, py, noise, 0x23262c, 23, "chunk"),
  [TILE.diamondOre]: (px, py, noise) => ore(px, py, noise, 0x63e6e0, 24, "gem"),
  [TILE.logSide]: (px, py, noise) => bark(px, py, noise),
  [TILE.logTop]: (px, py, noise) => endGrain(px, py, noise),
  [TILE.leaves]: (px, py, noise) => foliage(px, py, noise, 909),
  [TILE.glass]: (px, py) => glass(px, py),
  [TILE.craftingTop]: overlay((px, py, noise) => planks(px, py, noise, 0xd3a468), BENCH_TOP),
  [TILE.craftingSide]: overlay((px, py, noise) => planks(px, py, noise), BENCH_TOOLS),
  [TILE.craftingFront]: overlay((px, py, noise) => planks(px, py, noise), BENCH_DRAWER),
  [TILE.furnaceSide]: (px, py, noise) => dressed(px, py, noise, 0x747d8c),
  [TILE.furnaceFront]: furnaceFront(false),
  [TILE.furnaceFrontLit]: furnaceFront(true),
  [TILE.furnaceTop]: (px, py, noise) => (Math.hypot(px - 7.5, py - 7.5) < 3 ? solid(0x16181e, 1 + noise * 0.3) : Math.hypot(px - 7.5, py - 7.5) < 4.2 ? solid(0x535a68) : dressed(px, py, noise, 0x747d8c)),
  [TILE.torch]: (px, py) => torchTile(px, py),
  // Taper: a short stub of pale wax, a run down one side, and a small flame on a dark wick.
  [TILE.taper]: (px, py) => {
    const core = px === 7 || px === 8;
    if (py >= 5 && py <= 7) { const reach = py === 5 ? 0.6 : 1.6; if (Math.abs(px - 7.5) > reach) return CLEAR; return core ? (py === 5 ? [255, 246, 190, 255] : [255, 206, 96, 255]) : [255, 140, 52, 255]; }
    if (py === 8) return core ? [58, 40, 30, 255] : CLEAR;
    if (py < 9) return CLEAR;
    if (px === 9 && py >= 9 && py <= 11) return [226, 208, 160, 255];
    if (!core) return CLEAR;
    return px === 7 ? [246, 236, 204, 255] : [232, 218, 178, 255];
  },
  // Bed: a striped amber-and-teal blanket under a cream pillow, on a timber frame.
  [TILE.bedTop]: (px, py, noise) => (py < 5 ? solid(px === 0 || px === 15 || py === 0 ? 0xd9cdb4 : 0xf6efe0, 0.97 + noise * 0.06) : py === 5 ? solid(0x254a4e) : solid(Math.floor((py - 6) / 2) % 2 === 0 ? 0xe8a33a : 0x2f6d70, (px === 0 || px === 15 ? 0.8 : 1) + (noise - 0.5) * 0.05)),
  [TILE.bedSide]: (px, py, noise) => (py >= 9 ? planks(px, py, noise, 0x9a6c3e) : py === 8 ? solid(0x254a4e) : solid(px < 5 ? 0xf6efe0 : Math.floor((px - 5) / 2) % 2 === 0 ? 0xe8a33a : 0x2f6d70, 0.97 + noise * 0.06)),
  [TILE.chestTop]: chestPanel("top"),
  [TILE.chestSide]: chestPanel("side"),
  [TILE.chestFront]: chestPanel("front"),
  [TILE.snow]: snow,
  [TILE.grassSideSnow]: (px, py, noise) => {
    const edge = turfEdge(px) + 1;
    if (py < edge) return snow(px, py, noise);
    if (py === edge) return solid(0xb9c8e0, 0.97 + noise * 0.06);
    return soil(px, py, noise);
  },
  [TILE.sandstoneTop]: (px, py, noise) => wash(0xdcb982, px, py, noise, 932, 0.06, 0.04),
  [TILE.sandstoneSide]: strata,
  [TILE.bricks]: (px, py, noise) => bricks(px, py, noise),
  [TILE.stoneBricks]: (px, py, noise) => dressed(px, py, noise),
  [TILE.obsidian]: obsidian,
  [TILE.tallGrass]: (px, py) => blades(px, py),
  [TILE.dandelion]: DANDELION,
  [TILE.poppy]: POPPY,
  [TILE.wool]: (px, py, noise) => knit(px, py, noise),
  ...Object.fromEntries(DYES.map((dye, index) => [TILE.dyedWool + index, (px: number, py: number, noise: number): Pixel => knit(px, py, noise, dye.color)])),
  [TILE.mossyCobblestone]: (px, py, noise) => (smooth(px, py, 913, 4) > 0.58 ? wash(hash2(px, py, 914) < 0.2 ? 0x8fd06a : 0x4f9a5a, px, py, noise, 915, 0.1, 0.06) : cobble(px, py, noise)),
  [TILE.cactusSide]: cactusSide,
  [TILE.cactusTop]: (px, py, noise) => { const ring = Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5)); return solid(ring > 6.6 ? 0x2f6a3e : ring < 2 ? 0x8fd06a : 0x4f9a5a, (Math.floor(ring) % 2 === 0 ? 1.06 : 0.96) + (noise - 0.5) * 0.04); },
  [TILE.deadBush]: DEAD_BUSH,
  [TILE.birchLogSide]: (px, py, noise) => {
    // Pale bark banded with short dark lenticels.
    const mark = py % 4 === 1 && hash2(Math.floor(px / 3), Math.floor(py / 4), 916) < 0.55 && px % 3 !== 2;
    if (mark) return solid(0x3a3f4a, 0.95 + noise * 0.1);
    return solid(0xe9e4d6, (px % 5 === 0 ? 0.93 : 1) + (noise - 0.5) * 0.04);
  },
  [TILE.birchLogTop]: (px, py, noise) => endGrain(px, py, noise, 0xf0e2c0, 0xd6c49a, 0xe9e4d6),
  [TILE.birchLeaves]: (px, py, noise) => foliage(px, py, noise, 917),
  [TILE.pineLogSide]: (px, py, noise) => bark(px, py, noise, 0x4f382b, 0x2c1e17, false),
  [TILE.pineLogTop]: (px, py, noise) => endGrain(px, py, noise, 0xa9794c, 0x7d5232, 0x4f382b),
  [TILE.pineLeaves]: (px, py, noise) => {
    // Small drooping tufts: lit along the top of each, darker toward the hem, with a needle dither.
    const tuft = worley(px, py, 951, 5);
    if (tuft.d1 > 1.95 && hash2(tuft.id, 1, 951) < 0.8) return CLEAR;
    const above = worley(px, (py + 15) % 16, 951, 5);
    const lit = above.id !== tuft.id || above.d1 > tuft.d1 ? 0.97 : 0.76;
    const needle = (px + py) % 2 === 0 ? 0 : -0.09;
    const value = Math.max(0, Math.min(255, (lit + needle + (hash2(tuft.id, 2, 951) - 0.5) * 0.12 + (noise - 0.5) * 0.04) * 255));
    return [value, value, value, 255];
  },
  [TILE.basalt]: basalt,
  [TILE.basaltBricks]: (px, py, noise) => dressed(px, py, noise, 0x4d5361),
  // Sporekeg: staves bound by two dark hoops, a violet stain where the powder has worked through, and a lid with a fuse hole.
  [TILE.sporekegSide]: (px, py, noise) => {
    if (py === 2 || py === 3 || py === 12 || py === 13) return speckle(py === 2 || py === 12 ? 0x4a4038 : 0x2f2924, noise, 0.06);
    const stain = py >= 6 && py <= 9 && hash2(px, py, 77) < 0.75 - Math.abs(py - 7.5) * 0.2;
    if (stain) return speckle((px + py) % 3 === 0 ? 0xc3a6e6 : 0x9a7fc0, noise, 0.1);
    return px % 4 === 3 ? speckle(0x6b4a2a, noise, 0.06) : speckle(0xa97a48, noise, 0.1);
  },
  [TILE.sporekegTop]: (px, py, noise) => {
    const r = Math.hypot(px - 7.5, py - 7.5);
    if (r > 7.6) return speckle(0x2f2924, noise, 0.06);
    if (r > 6.2) return speckle(0x4a4038, noise, 0.06);
    if (r < 1.4) return speckle(0x1c1814, noise, 0.04);
    if (r < 2.6) return speckle(0x9a7fc0, noise, 0.1);
    return py % 4 === 3 ? speckle(0x6b4a2a, noise, 0.06) : speckle(0xa97a48, noise, 0.1);
  },
  // Whetstone: a basalt block banded in amber, its top a grey grinding face worn into rings round an amber boss.
  [TILE.whetstoneSide]: (px, py, noise) => {
    if (px === 0 || px === 15 || py === 15) return solid(0x4d5361, 0.62 + noise * 0.05);
    if (py <= 2) return speckle(py === 2 ? 0x6f7884 : 0x8d97a3, noise, 0.06);
    if (py === 6 || py === 7) return speckle(py === 6 ? 0xf6bd55 : 0xd48a22, noise, 0.08);
    return speckle(0x4d5361, noise, 0.09);
  },
  [TILE.whetstoneTop]: (px, py, noise) => {
    const r = Math.hypot(px - 7.5, py - 7.5);
    if (px === 0 || px === 15 || py === 0 || py === 15) return solid(0x4d5361, 0.7 + noise * 0.05);
    if (r < 1.6) return speckle(0xf6bd55, noise, 0.08);
    if (r < 2.6) return speckle(0xb9741c, noise, 0.06);
    if (r > 7.2) return speckle(0x5d6672, noise, 0.07);
    return speckle(Math.floor(r) % 2 === 0 ? 0x9aa4b0 : 0x858f9b, noise, 0.06);
  },
  [TILE.amberOre]: (px, py, noise) => ore(px, py, noise, 0xf2a23a, 29, "gem", basalt, 0x1c1f26),
  [TILE.embercap]: EMBERCAP,
  [TILE.rushes]: RUSH_TIP,
  [TILE.rushStalk]: RUSH_STALK_SPRITE,
  // Thatch: bundles of dry rush laid in courses, each course shadowed by the one above.
  // Amber thread: a braided line to every edge with a knot at the middle; dull when idle, bright when it carries a signal.
  ...Object.fromEntries(([[TILE.amberThread, 0x8a5a1c, 0x5e3c12], [TILE.amberThreadLit, 0xffd98a, 0xf6a531]] as const).map(([tile, base, twist]) => [tile, (px: number, py: number, noise: number): Pixel => {
    const along = py === 7 || py === 8; const across = px === 7 || px === 8;
    const knot = px >= 6 && px <= 9 && py >= 6 && py <= 9;
    if (!along && !across && !knot) return CLEAR;
    if (knot) return speckle((px === 6 || px === 9) && (py === 6 || py === 9) ? twist : base, noise, 0.05);
    return speckle((along ? px + py : px - py + 16) % 3 === 0 ? twist : base, noise, 0.06);
  }])),
  // Lever: a handle on a stone foot — pushed down and dull when idle, drawn up with its knob aglow when thrown.
  // A signpost: a pale board with a darker frame on a post. The mesher's boxes sample the same layout.
  [TILE.signpost]: sprite([
    ".FFFFFFFFFFFFFF.",
    ".FBBBBBBBBBBBBF.",
    ".FBBBBBBBBBBBBF.",
    ".FBBBBBBBBBBBBF.",
    ".FBBBBBBBBBBBBF.",
    ".FBBBBBBBBBBBBF.",
    ".FBBBBBBBBBBBBF.",
    ".FFFFFFFFFFFFFF.",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
    ".......PQ.......",
  ], { F: 0xa9773f, B: 0xe6c692, P: 0x8b5e34, Q: 0x74492a }),
  [TILE.lever]: sprite([
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "......KKKK......",
    "......KKKK......",
    ".......SS.......",
    ".......SS.......",
    "......BBBB......",
    ".....BBBBBB.....",
    "....BBDBBDBB....",
    "....BBBBBBBB....",
    "....DDDDDDDD....",
  ], { K: 0x8a5a1c, S: 0x8b6a3e, B: 0x8f959c, D: 0x5f656c }),
  [TILE.leverOn]: sprite([
    "................",
    "......GGGG......",
    ".....GKKKKG.....",
    ".....GKKKKG.....",
    "......GGGG......",
    ".......SS.......",
    ".......SS.......",
    ".......SS.......",
    ".......SS.......",
    ".......SS.......",
    ".......SS.......",
    "......BBBB......",
    ".....BBBBBB.....",
    "....BBDBBDBB....",
    "....BBBBBBBB....",
    "....DDDDDDDD....",
  ], { K: 0xffd98a, G: 0xf6a531, S: 0x8b6a3e, B: 0x8f959c, D: 0x5f656c }),
  // Tread plate: a worn stone slab, rimmed, with an amber stud at each corner.
  [TILE.treadPlate]: (px, py, noise) => {
    const rim = px === 0 || px === 15 || py === 0 || py === 15;
    if ((px === 3 || px === 12) && (py === 3 || py === 12)) return speckle(0xd99a3a, noise, 0.05);
    if (rim) return speckle(0x6a7078, noise, 0.06);
    return speckle(px === 1 || py === 1 ? 0xb3b9c0 : (px + py * 3) % 11 === 0 ? 0x858b93 : 0x9aa0a8, noise, 0.07);
  },
  // Glowlamp: amber glass in a dark frame; the lit one burns from the middle out.
  ...Object.fromEntries(([[TILE.glowlamp, false], [TILE.glowlampLit, true]] as const).map(([tile, lit]) => [tile, (px: number, py: number, noise: number): Pixel => {
    const frame = px === 0 || px === 15 || py === 0 || py === 15 || px === 7 || px === 8 || py === 7 || py === 8;
    if (frame) return speckle((px + py) % 5 === 0 ? 0x4a3a26 : 0x33281a, noise, 0.06);
    const reach = Math.hypot(px - 7.5, py - 7.5) / 10;
    return lit ? solid(0xffd98a, 1.12 - reach * 0.32 + (noise - 0.5) * 0.04) : solid(0x7a5a2e, 0.95 - reach * 0.25 + (noise - 0.5) * 0.06);
  }])),
  [TILE.wakeIdol]: mobFace(basalt, STONEWAKE_FACE, { K: 0x1f222b, D: 0x2f3340, A: 0x8a5a1c, Y: 0xd99a3a }),
  [TILE.wakeIdolTop]: (px, py, noise) => { const ring = Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5)); return ring > 2 && ring < 4 ? speckle(0x8a5a1c, noise, 0.06) : ring < 1 ? speckle(0xd99a3a, noise, 0.05) : basalt(px, py, noise); },
  [TILE.thatch]: (px, py, noise) => {
    const course = py % 5;
    if (course === 4) return speckle(0x8f6f2c, noise, 0.08);
    return speckle((px + Math.floor(py / 5) * 3) % 4 === 0 ? 0xb8923f : course === 0 ? 0xe8c876 : 0xd9b25a, noise, 0.1);
  },
  [TILE.glowstone]: lumen,
  [TILE.bookshelf]: overlay((px, py, noise) => planks(px, py, noise, 0x9a6c3e), BOOKS),
  [TILE.ice]: ice,
  [TILE.clay]: (px, py, noise) => wash(py % 5 === 2 ? 0x8f9cb0 : 0xa3aec0, px, py, noise, 933, 0.06, 0.03),
  [TILE.sapling]: SAPLING,
  [TILE.crack0]: cracks(0), [TILE.crack1]: cracks(1), [TILE.crack2]: cracks(2), [TILE.crack3]: cracks(3), [TILE.crack4]: cracks(4),
  [TILE.crack5]: cracks(5), [TILE.crack6]: cracks(6), [TILE.crack7]: cracks(7), [TILE.crack8]: cracks(8), [TILE.crack9]: cracks(9),
  [TILE.doorUpper]: doorLeaf(true),
  [TILE.doorLower]: doorLeaf(false),
  [TILE.doorIcon]: DOOR_ICON,
  [TILE.ladder]: ladderTile,
  [TILE.tilledSoil]: tilled(false),
  [TILE.tilledSoilWet]: tilled(true),
  [TILE.sungrain0]: sungrain(0), [TILE.sungrain1]: sungrain(1), [TILE.sungrain2]: sungrain(2), [TILE.sungrain3]: sungrain(3),
  [TILE.dewberryBush]: dewberryBush(false),
  [TILE.dewberryBushRipe]: dewberryBush(true),
  // Hanging: bare cloth with the weave showing, the picture is laid over it.
  [TILE.hanging]: (px, py, noise) => speckle((px + py) % 2 === 0 ? 0xe9dcc0 : 0xe2d3b4, noise, 0.05),
  // Skep: coils of straw bound round and round, a dark door low in the front; a full one runs with comb.
  [TILE.skepSide]: skepSide(false),
  [TILE.skepFullSide]: skepSide(true),
  [TILE.skepTop]: (px, py, noise) => { const ring = Math.floor(Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5))); return speckle(ring % 3 === 2 ? 0x8f6f2c : ring % 3 === 0 ? 0xe8c876 : 0xd9b25a, noise, 0.1); },
  [ITEM_TILE.comb]: item([
    "................",
    "................",
    "....DDDDDDDD....",
    "...DGLGDGLGDD...",
    "..DGLLGDGLLGDD..",
    "..DGGGDDDGGGDD..",
    "..DDDGLGDDDGLD..",
    "..DDGLLGDDGLLD..",
    "..DDGGGDDDGGGD..",
    "..DGLGDDGLGDDD..",
    "..DGLLGDGLLGDD..",
    "..DGGGDDDGGGD...",
    "...DDDDDDDDDH...",
    "..........HH....",
    "...........H....",
    "................",
  ], { D: 0xc9811c, G: 0xe8a92c, L: 0xffd76a, H: 0xf2b93a }),
  [ITEM_TILE.sweetloaf]: item([
    "................",
    "................",
    "................",
    "....HHHHHHHH....",
    "...HGGHGGHGGH...",
    "..HGGHGGHGGHGH..",
    "..BHHBBHHBBHHB..",
    "..BBBBBBBBBBBB..",
    "..BCBBBBCBBBBB..",
    "..BBBBBBBBBCBB..",
    "..DBBBBBBBBBBD..",
    "...DDDDDDDDDD...",
    "................",
    "................",
    "................",
    "................",
  ], { H: 0xf2c04a, G: 0xffe08a, B: 0xc48d3f, C: 0xe0b060, D: 0x8f6229 }),
  // Glowjar: pale glass with a wooden lid, and the lights of what is kept in it.
  [TILE.glowjarSide]: (px, py, noise) => {
    if (py <= 8) return solid(py === 8 ? 0x6b4a2a : 0x8b6a3e, 0.92 + noise * 0.12);
    const light = (px * 5 + py * 7) % 11 === 0 || (px * 3 + py * 2) % 13 === 5;
    return light ? solid(0xfffbd0, 1.25) : solid(px === 5 || px === 10 ? 0xb9d9a0 : 0xe6f2b8, 0.98 + noise * 0.1);
  },
  [TILE.glowjarTop]: (px, py, noise) => { const ring = Math.max(Math.abs(px - 7.5), Math.abs(py - 7.5)); return solid(ring < 1 ? 0x6b4a2a : 0x8b6a3e, 0.9 + noise * 0.14); },
  [ITEM_TILE.jar]: item([
    "................",
    "................",
    "....LLLLLLLL....",
    "....LDDDDDDL....",
    "....GGGGGGGG....",
    "...G........G...",
    "...G..W.....G...",
    "...G..W.....G...",
    "...G........G...",
    "...G........G...",
    "...G........G...",
    "...G........G...",
    "...G........G...",
    "....GGGGGGGG....",
    "................",
    "................",
  ], { L: 0x8b6a3e, D: 0x6b4a2a, G: 0xbfe3d0, W: 0xffffff }),
  [TILE.lanternSide]: lanternSide,
  [TILE.lanternTop]: lanternTop,
  [TILE.arm]: (_px, py, noise) => (py < 4 ? speckle(0xb3542e, noise, 0.1) : speckle(0xb07a52, noise, 0.06)),

  // Items
  [ITEM_TILE.stick]: item([
    "................",
    "...........HH...",
    "..........HHH...",
    ".........HHH....",
    "........HHH.....",
    ".......HHH......",
    "......HHH.......",
    ".....HHH........",
    "....HHH.........",
    "...HHH..........",
    "...HH...........",
    "................",
  ], { H: 0x8b6a3e }),
  [ITEM_TILE.coal]: item(LUMP, { X: 0x2b2b2b, L: 0x505050 }),
  [ITEM_TILE.charcoal]: item(LUMP, { X: 0x3a2d24, L: 0x5a4a3c }),
  [ITEM_TILE.ironIngot]: item(INGOT, { L: 0xf0f0f0, X: 0xd8d8d8, D: 0xa0a0a0 }),
  [ITEM_TILE.goldIngot]: item(INGOT, { L: 0xfff2a0, X: 0xf5d93a, D: 0xb59a1e }),
  [ITEM_TILE.diamond]: item([
    "................",
    "................",
    "................",
    ".....LLLLLL.....",
    "....LXXXXXXL....",
    "...LXXXXXXXXL...",
    "...XXXXXXXXXX...",
    "....XXXXXXXX....",
    ".....XXXXXX.....",
    "......XXXX......",
    ".......XX.......",
    "................",
  ], { L: 0xe6ffff, X: 0x4de3e3 }),
  [ITEM_TILE.apple]: item([
    "................",
    "................",
    ".......S........",
    ".......S.GG.....",
    "....RRRRRRRR....",
    "...RRRRRRRRRR...",
    "...RLRRRRRRRR...",
    "...RRRRRRRRRR...",
    "...RRRRRRRRRR...",
    "...RRRRRRRRRR...",
    "....RRRRRRRR....",
    ".....RRRRRR.....",
    "................",
  ], { S: 0x6b4a2b, G: 0x4a8a2c, R: 0xe23b2f, L: 0xff8a80 }),
  [ITEM_TILE.bread]: item([
    "................",
    "................",
    "................",
    "................",
    "........BBBB....",
    "......BBBBBBBB..",
    "....BBBBBLBBBBB.",
    "...BBBBBBBBBBBB.",
    "...BBBBBBBBBBB..",
    "....DDDDDDDDD...",
    "................",
  ], { B: 0xc48d3f, L: 0xe0b06a, D: 0x8a5f2a }),
  [ITEM_TILE.rawShank]: item(CHOP, { M: 0xf0a0a0, F: 0xffd0d0, W: 0xf4f0e8 }),
  [ITEM_TILE.cookedShank]: item(CHOP, { M: 0xd28b5a, F: 0xe8b080, W: 0xf4f0e8 }),
  [ITEM_TILE.rawHaunch]: item(SLAB, { M: 0xc85050, F: 0xf0b0b0 }),
  [ITEM_TILE.cookedHaunch]: item(SLAB, { M: 0x7a4a2a, F: 0xa87a55 }),
  [ITEM_TILE.rawRib]: item(CHOP, { M: 0xe07070, F: 0xf8b0b0, W: 0xf4f0e8 }),
  [ITEM_TILE.cookedRib]: item(CHOP, { M: 0xa06040, F: 0xc08a60, W: 0xf4f0e8 }),
  [ITEM_TILE.amberShard]: item([
    "................",
    "................",
    ".......LL.......",
    "......LXXL......",
    ".....LXXXX......",
    ".....XXXXXD.....",
    "....LXXXXXD.....",
    "....XXXXXDD.....",
    "....XXXXDD......",
    ".....XXDD.......",
    "......DD........",
    "................",
  ], { L: 0xffe08a, X: 0xf2a93a, D: 0xb8701e }),
  [ITEM_TILE.snowball]: item(BALL, { X: 0xeef7f7, L: 0xffffff }),
  [ITEM_TILE.woodenPickaxe]: tool("pickaxe", "wooden"), [ITEM_TILE.woodenAxe]: tool("axe", "wooden"), [ITEM_TILE.woodenShovel]: tool("shovel", "wooden"), [ITEM_TILE.woodenSword]: tool("sword", "wooden"),
  [ITEM_TILE.stonePickaxe]: tool("pickaxe", "stone"), [ITEM_TILE.stoneAxe]: tool("axe", "stone"), [ITEM_TILE.stoneShovel]: tool("shovel", "stone"), [ITEM_TILE.stoneSword]: tool("sword", "stone"),
  [ITEM_TILE.ironPickaxe]: tool("pickaxe", "iron"), [ITEM_TILE.ironAxe]: tool("axe", "iron"), [ITEM_TILE.ironShovel]: tool("shovel", "iron"), [ITEM_TILE.ironSword]: tool("sword", "iron"),
  [ITEM_TILE.diamondPickaxe]: tool("pickaxe", "diamond"), [ITEM_TILE.diamondAxe]: tool("axe", "diamond"), [ITEM_TILE.diamondShovel]: tool("shovel", "diamond"), [ITEM_TILE.diamondSword]: tool("sword", "diamond"),
  [ITEM_TILE.clayBall]: item(BALL, { X: 0x9ea4b0, L: 0xc0c6d0 }),
  [ITEM_TILE.brick]: item([
    "................",
    "................",
    "................",
    "................",
    "................",
    "....BBBBBBBB....",
    "....BBBBBBBB....",
    "....BBBBBBBB....",
    "....DDDDDDDD....",
    "................",
  ], { B: 0xb0603f, D: 0x7a3f28 }),
  [ITEM_TILE.sungrain]: item([
    "................",
    "..........W.....",
    ".....W...WWW....",
    "....WWW.W.W.W...",
    "...W.W.W.WWW....",
    "....WWW.W.W.W...",
    "...W.W.W.WG.....",
    "....WWW...G.....",
    ".....G...G......",
    ".....GG.GG......",
    "......TTT.......",
    ".....GGGGG......",
    "....G..G..G.....",
    "................",
  ], { W: 0xf2c14e, G: 0xc9a23c, T: 0xb3542e }),
  [ITEM_TILE.woodenHoe]: tool("hoe", "wooden"), [ITEM_TILE.stoneHoe]: tool("hoe", "stone"), [ITEM_TILE.ironHoe]: tool("hoe", "iron"), [ITEM_TILE.diamondHoe]: tool("hoe", "diamond"),
  [ITEM_TILE.dewberries]: item([
    "................",
    "................",
    ".........LL.....",
    "........LLL.....",
    ".......SL.......",
    "....BB.S........",
    "...BHBBS.BB.....",
    "...BBBB.BHBB....",
    "....BB..BBBB....",
    "......BB.BB.....",
    ".....BHBB.......",
    ".....BBBB.......",
    "......BB........",
    "................",
  ], { B: 0x5a6ee0, H: 0xa9b6ff, S: 0x6e4a2a, L: 0x4fa85a }),
  // Mulch: a dark crumbly heap with a green shoot.
  [ITEM_TILE.mulch]: item([
    "................",
    "................",
    "........G.......",
    ".......GG.G.....",
    "........GGG.....",
    "........G.......",
    ".....DDDMDD.....",
    "....DMMDMMMD....",
    "...DMMLMMDMMD...",
    "..DMMDMMMMLMMD..",
    "..DMLMMDMMMMDD..",
    ".DMMMMMMLMDMMMD.",
    ".DMDMMLMMMMMMDD.",
    ".DDDDDDDDDDDDDD.",
    "................",
    "................",
  ], { D: 0x3a2d1a, M: 0x5b4a2e, L: 0x7a6640, G: 0x6fae4a }),
  [ITEM_TILE.seeds]: item([
    "................",
    "................",
    "................",
    "................",
    ".....SS.........",
    ".....SS...SS....",
    "..........SS....",
    ".......SS.......",
    ".......SS.......",
    "................",
  ], { S: 0x5a8a2c }),
  [ITEM_TILE.string]: item([
    "................",
    "................",
    "....WW..........",
    "...W..W.........",
    "...W...W........",
    "....W...W.......",
    ".....W...W......",
    "......W...W.....",
    ".......W...W....",
    "........W..W....",
    ".........WW.....",
    "................",
  ], { W: 0xe8e8e8 }),
  [ITEM_TILE.feather]: item([
    "................",
    "...........WW...",
    "..........WWW...",
    ".........WWWW...",
    "........WWWWW...",
    ".......WWWWW....",
    "......WWWWW.....",
    ".....WWWWW......",
    "....WWWW........",
    "...SSW..........",
    "..SS............",
    "................",
  ], { W: 0xf2f2f2, S: 0xb0b0b0 }),
  [ITEM_TILE.ridingPad]: item([
    "................",
    "................",
    "....BBBBBBBB....",
    "...BTTTTTTTTB...",
    "..BTAAAAAAAATB..",
    "..BTTTTTTTTTTB..",
    "..BTAAAAAAAATB..",
    "..BTTTTTTTTTTB..",
    "...BTTTTTTTTB...",
    "...SBBBBBBBBS...",
    "...S........S...",
    "...S........S...",
    "..SIS......SIS..",
    "..SSS......SSS..",
    "................",
    "................",
  ], { B: 0x6e4a30, T: 0x2f6d70, A: 0xe8a33a, S: 0x8a5a36, I: 0xc9ced6 }),
  [ITEM_TILE.hide]: item([
    "................",
    "................",
    "................",
    "....LLLLL.......",
    "...LLLLLLLL.....",
    "...LLLLLLLLLL...",
    "...LLLLLLLLLL...",
    "....LLLLLLLLL...",
    "....LLLLLLLL....",
    ".....LLLLLL.....",
    "................",
  ], { L: 0xa0673e }),
  // Dyes: a heap of ground pigment in a shallow dish, in each colour.
  ...Object.fromEntries(DYES.map((dye, index) => [ITEM_TILE.dye + index, item([
    "................",
    "................",
    "................",
    "................",
    "......PP........",
    ".....PLPP.......",
    "....PPPPPPP.....",
    "...PPLPPPPDP....",
    "..BPPPPPPDDPB...",
    "..BBPPPPDDDBB...",
    "...BBBBBBBBB....",
    "....SSSSSSS.....",
    "................",
    "................",
    "................",
    "................",
  ], { P: dye.color, L: lighten(dye.color, 0.35), D: lighten(dye.color, -0.3), B: 0x9a7b4f, S: 0x6b4f2c })])),
  // Skyflares: a paper tube of powder capped in its colour, on a stick, with a fuse at the foot.
  ...Object.fromEntries(DYES.map((dye, index) => [ITEM_TILE.skyflare + index, item([
    "................",
    "..........C.....",
    ".........CLC....",
    "........CLCCC...",
    ".......WWCCD....",
    "......CWWWD.....",
    ".....CLCWW......",
    "....CLCCD.......",
    "....CCCD........",
    "...S.DD.........",
    "..S.F...........",
    ".S...F..........",
    "S.....Y.........",
    "................",
    "................",
    "................",
  ], { C: dye.color, L: lighten(dye.color, 0.4), D: lighten(dye.color, -0.3), W: 0xefe6d2, S: 0x8b6a3e, F: 0x5a4a3a, Y: 0xffc24a })])),
  [ITEM_TILE.sporePowder]: item([
    "................",
    "................",
    "................",
    "......L...L.....",
    "...L............",
    "......PP....L...",
    ".....PPPP.P.....",
    "....PPLPPPPP....",
    "...PPPPPPPLPP...",
    "...PPPPPPPPPPP..",
    "................",
  ], { P: 0x9a7fc0, L: 0xe6dcf5 }),
  [ITEM_TILE.quill]: item([
    "................",
    "............QQ..",
    "...........QQ...",
    "..........QQ....",
    ".........QQ.....",
    "........QQ......",
    ".......QQ.......",
    "......QQ........",
    ".....WW.........",
    "....WW..........",
    "...WW...........",
    "................",
  ], { Q: 0xc23a7a, W: 0xf2e6d8 }),
  [ITEM_TILE.egg]: item([
    "................",
    "................",
    "......XX........",
    ".....XXXX.......",
    "....XXXXXX......",
    "....XLXXXX......",
    "....XXXXXX......",
    "....XXXXXX......",
    ".....XXXX.......",
    "................",
  ], { X: 0xf0e6c8, L: 0xfffbea }),
  [ITEM_TILE.rawFowl]: item(DRUMSTICK, { M: 0xf0c8b8, W: 0xf4f0e8 }),
  [ITEM_TILE.cookedFowl]: item(DRUMSTICK, { M: 0xd09050, W: 0xf4f0e8 }),
  [ITEM_TILE.buckler]: item([
    "................",
    ".....PPPPPP.....",
    "...PPLLLLPPDP...",
    "..PLLPPPPPPPDP..",
    "..PLPPPPPPPPDP..",
    ".PLPPPPIIPPPPDP.",
    ".PLPPPIHIIPPPDP.",
    ".PLPPIHIIIIPPDP.",
    ".PPPPIIIIIIPPDP.",
    ".PPPPPIIIGPPPDP.",
    ".PPPPPPGGPPPDDP.",
    "..PPPPPPPPPPDP..",
    "..PDPPPPPPDDDP..",
    "...PDDDDDDDDP...",
    ".....PPPPPP.....",
    "................",
  ], { P: 0x9a6f3c, L: 0xc79a5a, D: 0x6e4c28, I: 0xc9ccd2, H: 0xf2f4f7, G: 0x8a8f99 }),
  [ITEM_TILE.shears]: item([
    "................",
    "..........S.....",
    ".........SS.....",
    "...S....SSW.....",
    "...SS..SSW......",
    "....SSSSW.......",
    ".....SSW........",
    "....SSPSS.......",
    "...HH.SSSS......",
    "..H..H..SSS.....",
    "..H..H...SS.....",
    "...HH..HH.......",
    "......H..H......",
    "......H..H......",
    ".......HH.......",
    "................",
  ], { S: 0xc9ced6, W: 0xf2f4f7, P: 0x5d6470, H: 0xb5553c }),
  [ITEM_TILE.flint]: item([
    "................",
    "................",
    "................",
    "......FF........",
    ".....FFFF.......",
    "....FFFFFF......",
    "....FFFFFFF.....",
    ".....FFFFFF.....",
    "......FFFF......",
    ".......FF.......",
    "................",
  ], { F: 0x4a4a4a }),
  [ITEM_TILE.bucket]: item([
    "................",
    "................",
    "................",
    "....GGGGGGGG....",
    "...G........G...",
    "...GGGGGGGGGG...",
    "...GGGGGGGGGG...",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    ".....GGGGGG.....",
    ".....GGGGGG.....",
    "................",
  ], { G: 0xb0b0b0 }),
  [ITEM_TILE.waterBucket]: item([
    "................",
    "................",
    "................",
    "....GGGGGGGG....",
    "...G........G...",
    "...GWWWWWWWWG...",
    "...GWWWWWWWWG...",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    ".....GGGGGG.....",
    ".....GGGGGG.....",
    "................",
  ], { G: 0xb0b0b0, W: 0x3f76e4 }),
  ...Object.fromEntries(([[ITEM_TILE.rawFinlet, { B: 0xbcd6de, A: 0xd9963a, F: 0xeaa648, K: 0x14181a, L: 0xe4f0f2 }], [ITEM_TILE.cookedFinlet, { B: 0xc98f4e, A: 0x8f5a2a, F: 0xa9703a, K: 0x3a2414, L: 0xe2b06a }]] as const).map(([tile, palette]) => [tile, item([
    "................",
    "................",
    "................",
    "................",
    "..........AAA...",
    ".F......AAAAAA..",
    ".FF...AAAAAAAAA.",
    ".FFF.BBBBBBBKBB.",
    ".FFFBBBBBBBBBBB.",
    ".FFF.BLLLLLLBB..",
    ".FF...LLLLLL....",
    ".F......FF......",
    "................",
    "................",
    "................",
    "................",
  ], palette)])),
  [ITEM_TILE.anglingRod]: item([
    "................",
    ".............SS.",
    "............SSG.",
    "...........SS.G.",
    "..........SS..G.",
    ".........SS...G.",
    "........SS....G.",
    ".......SS.....G.",
    "......SS......G.",
    ".....SS......RRR",
    "....SS.......RRR",
    "...SS........WWW",
    "..DD..........W.",
    ".DD.............",
    "................",
    "................",
  ], { S: 0x9a7b4f, D: 0x6b4f2c, G: 0xe8e4d8, R: 0xd9483b, W: 0xf4f1e6 }),
  // Tonics: a bowl brimming with each draught's colour, a bright bead riding on top.
  ...Object.fromEntries(TONICS.map((tonic, index) => [ITEM_TILE.tonic + index, item([
    "................",
    "................",
    "................",
    "................",
    "......H.........",
    "................",
    "..WWWWWWWWWWWW..",
    "..WLLLLHLLLLLW..",
    "..BLLLLLLLLDLB..",
    "..BBLLLLLLDDBB..",
    "...BBBBBBBBBB...",
    "....BBBBBBBB....",
    ".....SSSSSS.....",
    "................",
    "................",
    "................",
  ], { W: 0xb8935f, B: 0x9a7b4f, S: 0x6b4f2c, L: EFFECTS[tonic.effect].color, H: lighten(EFFECTS[tonic.effect].color, 0.6), D: lighten(EFFECTS[tonic.effect].color, -0.3) })])),
  [ITEM_TILE.wakeheart]: item([
    "................",
    "................",
    "....KKK..KKK....",
    "...KAAAKKAAAK...",
    "..KAYYAAAAYAAK..",
    "..KAYAAAAAAAAK..",
    "..KAAAAKAAAAAK..",
    "..KAAAAAKAAAAK..",
    "...KAAAAKKAAK...",
    "....KAAAAKAK....",
    ".....KAAAAK.....",
    "......KAAK......",
    ".......KK.......",
    "................",
    "................",
    "................",
  ], { K: 0x2a2d38, A: 0xf6a531, Y: 0xfff0b8 }),
  [ITEM_TILE.bottledNote]: item([
    "................",
    "..........CC....",
    ".........CCC....",
    "........GGC.....",
    ".......G..G.....",
    "......G.PP.G....",
    ".....G.PPIP.G...",
    "....G.PPIPP.G...",
    "...G.PPIPP.G....",
    "...G.PIPP.G.....",
    "...G..PP.G......",
    "....G...G.......",
    ".....GGG........",
    "................",
    "................",
    "................",
  ], { C: 0x8b6a3e, G: 0xbfe3d0, P: 0xf4e9c8, I: 0x6b5a48 }),
  [ITEM_TILE.hearthstone]: item([
    "................",
    "................",
    ".....BBBBBB.....",
    "....BLLBBBBB....",
    "...BLBBAABBBB...",
    "...BBBAYYABBD...",
    "..BBBAYYYYABDB..",
    "..BBBAYYYYABDB..",
    "..BBBBAYYABBDB..",
    "...BBBBAABBDD...",
    "...BBBBBBBDDD...",
    "....BDDDDDDD....",
    ".....DDDDDD.....",
    "................",
    "................",
    "................",
  ], { B: 0x5a6070, L: 0x7d8496, D: 0x3a3d4a, A: 0xf6a531, Y: 0xfff0b8 }),
  [ITEM_TILE.chart]: item([
    "................",
    "..PPPPPPPPPPPP..",
    ".PLLLLLLLLLLLLP.",
    ".PLGGLLLLBBLLLP.",
    ".PLGGGLLBBBBLLP.",
    ".PLLGGLLLBBLLLP.",
    ".PLLLLLRLLLLLLP.",
    ".PLLLLRRRLLGGLP.",
    ".PLBBLLRLLLGGLP.",
    ".PLBBBLLLLLLLLP.",
    ".PLLBBLLLDLDLLP.",
    ".PLLLLLLLLDLLLP.",
    ".PLLLLLLLDLDLLP.",
    ".PLLLLLLLLLLLLP.",
    "..PPPPPPPPPPPP..",
    "................",
  ], { P: 0xa8874f, L: 0xe6d3a3, G: 0x7fa650, B: 0x5f9fd6, R: 0xd9483b, D: 0x6b4f2c }),
  [ITEM_TILE.trundle]: item([
    "................",
    "................",
    "................",
    ".L............L.",
    ".PLLLLLLLLLLLLP.",
    ".PPPPPPPPPPPPPP.",
    ".IIIIIIIIIIIIII.",
    ".PPPPPPPPPPPPPP.",
    ".PDPPPPPPPPPPDP.",
    "..DDDDDDDDDDDD..",
    "..WWW......WWW..",
    ".WWSWW....WWSWW.",
    "..WWW......WWW..",
    "................",
    "................",
    "................",
  ], { L: 0xe6c487, P: 0xc8955a, D: 0x86582f, I: 0x8f959c, W: 0x4a4f57, S: 0xb8bec8 }),
  [ITEM_TILE.skiff]: item([
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    ".LL..........LL.",
    ".PLLLLLLLLLLLLP.",
    ".PPPPPPPPPPPPPP.",
    "..PDPPPPPPPPDP..",
    "...DDDDDDDDDD...",
    "....DDDDDDDD....",
    "................",
    "................",
    "................",
    "................",
  ], { L: 0xe6c487, P: 0xc79a5a, D: 0x9a6f3c }),
  [ITEM_TILE.emberStew]: item([
    "................",
    "................",
    "................",
    "................",
    "....EeEEeEEE....",
    "...BEEeEEhEEB...",
    "...BBBBBBBBBB...",
    "....BBBBBBBB....",
    ".....BBBBBB.....",
    "......BBBB......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ], { B: 0x8b6a3e, E: 0xd9822e, e: 0xb85a1c, h: 0xffe08a }),
  [ITEM_TILE.berryTart]: item([
    "................",
    "................",
    "................",
    "................",
    "....BbBBbBBb....",
    "..CCbBBbBBbBCC..",
    ".CcBBbBhBBbBBcC.",
    ".CcbBBbBBbBBbcC.",
    ".CccBbBBbBBbccC.",
    ".DCccccccccccCD.",
    ".DDCCCCCCCCCCDD.",
    "..DDDDDDDDDDDD..",
    "...DDDDDDDDDD...",
    "................",
    "................",
    "................",
  ], { B: 0x5a6ee0, b: 0x3d4fb8, h: 0xa9b6ff, C: 0xe2b56a, c: 0xf0cf8e, D: 0xb9843f }),
  [ITEM_TILE.thornbow]: item([
    "................",
    "..........WWG...",
    "........WWW.G...",
    ".......WW...G...",
    "......WW....G...",
    ".....WW.....G...",
    ".....W.....G....",
    "....WW....G.....",
    "....W....G......",
    "....W...G.......",
    "....WW.G........",
    ".....WG.........",
    ".....GWW........",
    "....G..WWW......",
    "...GGGGGGWW.....",
    "................",
  ], { W: 0x9a6b3c, G: 0xe6dcc8 }),
  [ITEM_TILE.lavaBucket]: item([
    "................",
    "................",
    "................",
    "....GGGGGGGG....",
    "...G........G...",
    "...GLLYLLLYLG...",
    "...GLYLLLLLLG...",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    "....GGGGGGGG....",
    ".....GGGGGG.....",
    ".....GGGGGG.....",
    "................",
  ], { G: 0xb0b0b0, L: 0xd96a1c, Y: 0xf2b03a }),
  [ITEM_TILE.bowl]: item([
    "................",
    "................",
    "................",
    "................",
    "................",
    "...BBBBBBBBBB...",
    "....BBBBBBBB....",
    ".....BBBBBB.....",
    "......BBBB......",
    "................",
  ], { B: 0x8b6a3e }),

  // Creature skins
  [MOB_TILE.mossbackFace]: mobFace((_px, _py, noise) => speckle(0xc9b48a, noise, 0.08), MOSSBACK_FACE, { D: 0xa8946a, K: 0x1c1a16, W: 0xfbf6e6, N: 0x7a6844, M: 0x8a7550 }),
  [MOB_TILE.mossbackSkin]: (px, py, noise) => speckle((px + py * 3) % 7 === 0 ? 0xb39f76 : 0xc9b48a, noise, 0.08),
  [MOB_TILE.mossbackShell]: (px, py, noise) => {
    // Overlapping scale plates with a dark lower rim.
    const row = Math.floor(py / 5);
    const along = (px + (row % 2) * 4) % 8;
    if (py % 5 === 4 || along === 0) return speckle(0x2f5a3c, noise, 0.1);
    return speckle(along < 3 ? 0x5f9a5a : 0x4a8250, noise, 0.1);
  },
  [MOB_TILE.mossbackShellTop]: (px, py, noise) => {
    const cell = worley(px, py, 61, 3);
    if (cell.d2 - cell.d1 < 1) return speckle(0x2f5a3c, noise, 0.1);
    return speckle(hash2(cell.id, 2, 61) < 0.45 ? 0x79b25e : 0x5f9a5a, noise, 0.12);
  },
  [MOB_TILE.snufflerFace]: mobFace((_px, _py, noise) => speckle(0xb5653a, noise, 0.08), SNUFFLER_FACE, { S: 0x5a3424, K: 0x1a120e, W: 0xfff4e0, P: 0xe8c9a0, N: 0x5a3424 }),
  [MOB_TILE.snufflerHide]: (px, _py, noise) => speckle(px % 6 === 1 || px % 6 === 2 ? 0x5a3424 : 0xb5653a, noise, 0.08),
  [MOB_TILE.snufflerSnout]: (_px, _py, noise) => speckle(0xe8c9a0, noise, 0.08),
  [MOB_TILE.tuftramFace]: mobFace((_px, _py, noise) => speckle(0x3d4a63, noise, 0.08), TUFTRAM_FACE, { F: 0xe9dcc0, Y: 0xf2c14e, K: 0x15171c, L: 0x56658a, N: 0x1d2433, M: 0x2a3348 }),
  [MOB_TILE.tuftramFleece]: (px, py, noise) => {
    // Long hanging locks: wavy vertical strands in two cream tones.
    const strand = Math.floor((px + Math.sin(py * 0.9 + px) * 0.8) / 2);
    return speckle(strand % 3 === 0 ? 0xcdbb98 : 0xe9dcc0, noise, 0.08);
  },
  // Loper: a russet coat dappled paler over the back, dark stockings, a dark mane, and a cream blaze down a long face.
  [MOB_TILE.loperCoat]: (px, py, noise) => speckle(hash2(Math.floor(px / 3), Math.floor(py / 3), 41) > 0.72 ? 0xc99a66 : 0xa8683a, noise, 0.07),
  [MOB_TILE.loperLeg]: (_px, py, noise) => speckle(py >= 9 ? 0x3f2c22 : py === 8 ? 0x6e4a30 : 0xa8683a, noise, 0.07),
  [MOB_TILE.loperMane]: (px, _py, noise) => speckle(px % 3 === 0 ? 0x2c1e18 : 0x46302a, noise, 0.08),
  [MOB_TILE.loperFace]: mobFace((_px, _py, noise) => speckle(0xa8683a, noise, 0.07), LOPER_FACE, { B: 0xf0e2c4, K: 0x15171c, W: 0xf7f3e8, M: 0x5a3d2e, N: 0x1d1512, D: 0x3a2620 }),
  // The riding pad on its back: a teal blanket banded in amber, bound at the edges.
  [MOB_TILE.loperPad]: (px, py, noise) => {
    if (px === 0 || px === 15 || py === 0 || py === 15) return solid(0x6e4a30, 0.95 + noise * 0.1);
    const band = py % 6 === 2 || py % 6 === 3;
    return solid(band ? 0xe8a33a : 0x2f6d70, 0.95 + noise * 0.1);
  },
  // Clipped close: the slate hide shows through short cream stubble, with the odd tuft the shears missed.
  [MOB_TILE.tuftramShorn]: (px, py, noise) => speckle((px * 3 + py * 5) % 7 === 0 ? 0xe9dcc0 : noise > 0.7 ? 0xa9a595 : 0x6d7a96, noise, 0.06),
  [MOB_TILE.tuftramHorn]: (_px, py, noise) => speckle(py % 4 === 0 ? 0x8a7a5e : 0xd9cba8, noise, 0.06),
  [MOB_TILE.tuftramLeg]: (_px, _py, noise) => speckle(0x3d4a63, noise, 0.08),
  [MOB_TILE.pipwingFace]: mobFace((_px, _py, noise) => speckle(0x2f9c95, noise, 0.08), PIPWING_FACE, { W: 0xfdf8ec, K: 0x14181a, O: 0xf2a03a, C: 0xf4d06a }),
  [MOB_TILE.pipwingBody]: (px, py, noise) => speckle((px + py) % 5 === 0 ? 0x237a74 : 0x2f9c95, noise, 0.08),
  [MOB_TILE.pipwingCrest]: (_px, py, noise) => speckle(py % 3 === 0 ? 0xc9502a : 0xf07c3a, noise, 0.08),
  [MOB_TILE.pipwingBeak]: (_px, _py, noise) => speckle(0xf2a03a, noise, 0.06),
  [MOB_TILE.pipwingLeg]: (_px, _py, noise) => speckle(0xd9903a, noise, 0.06),
  [MOB_TILE.gloomkinFace]: mobFace(gloomHide, GLOOMKIN_FACE, { A: 0x1a1430, Y: 0xffc24a, K: 0x120e22 }),
  [MOB_TILE.gloomkinHide]: gloomHide,
  [MOB_TILE.gloomkinBelly]: (px, py, noise) => speckle(py % 4 === 3 ? 0x4a3f78 : 0x6a5fa0, noise, 0.08 + (px % 5 === 0 ? 0.04 : 0)),
  [MOB_TILE.thornbackFace]: mobFace(thornBark, THORNBACK_FACE, { Q: 0xc23a7a, R: 0xff5a4a, K: 0x1a0c10, D: 0x10302c, W: 0xf2e6d8 }),
  [MOB_TILE.thornbackBark]: thornBark,
  [MOB_TILE.thornbackQuill]: (_px, py, noise) => speckle(py < 4 ? 0xf2e6d8 : py % 5 === 0 ? 0x8a2456 : 0xc23a7a, noise, 0.06),
  [MOB_TILE.sporecapFace]: mobFace((px, _py, noise) => speckle(px % 5 === 0 ? 0xd8cdb4 : 0xefe6d2, noise, 0.06), SPORECAP_FACE, { K: 0x2a1c3a, W: 0xffffff, D: 0x8a7a66 }),
  [MOB_TILE.sporecapStem]: (px, _py, noise) => speckle(px % 5 === 0 ? 0xd8cdb4 : 0xefe6d2, noise, 0.06),
  [MOB_TILE.sporecapCap]: (px, py, noise) => {
    // Round pale spots scattered over a violet cap.
    const cell = worley(px, py, 67, 3);
    if (cell.d1 < 1.7) return speckle(0xf4ecd8, noise, 0.05);
    if (cell.d1 < 2.4) return speckle(0x5a3a8a, noise, 0.08);
    return speckle(0x7a4fb5, noise, 0.1);
  },
  [MOB_TILE.sporecapGill]: (px, _py, noise) => speckle(px % 2 === 0 ? 0xd9c4e8 : 0xa98fc8, noise, 0.06),
  [MOB_TILE.wayfarerFace]: mobFace((_px, _py, noise) => speckle(0xb07a52, noise, 0.06), WAYFARER_FACE, { H: 0x2f5d62, S: 0xe8a33a, B: 0x3a2618, W: 0xfbf4e8, G: 0x3a7d5a, N: 0x8e5e3c, M: 0x6e4028 }),
  [MOB_TILE.wayfarerSkin]: (_px, _py, noise) => speckle(0xb07a52, noise, 0.06),
  [MOB_TILE.wayfarerHood]: (px, py, noise) => speckle((px + py * 2) % 6 === 0 ? 0x254a4e : 0x2f5d62, noise, 0.08),
  [MOB_TILE.wayfarerTunic]: (px, py, noise) => (py > 11 && py < 14 ? speckle(0x4a2e1c, noise, 0.08) : px === 7 || px === 8 ? speckle(0x8a3c22, noise, 0.08) : speckle(0xb3542e, noise, 0.1)),
  [MOB_TILE.wayfarerTrousers]: (_px, py, noise) => speckle(py > 11 ? 0x4a2e1c : 0x3a3f4a, noise, 0.08),
  [MOB_TILE.wayfarerScarf]: (px, _py, noise) => speckle(px % 4 === 0 ? 0xc9852a : 0xe8a33a, noise, 0.08),
  [MOB_TILE.wayfarerPack]: (px, py, noise) => (py === 5 || py === 6 || px === 3 || px === 12 ? speckle(0x5a4028, noise, 0.08) : speckle(0x8a6a44, noise, 0.1)),
  // Worn armour on the wayfarer: a plate of each material, rimmed darker and riveted at the corners.
  ...Object.fromEntries(([[MOB_TILE.armorHide, 0xa0673e, 0x6b4226, 0xc98f62], [MOB_TILE.armorIron, 0xc9ced4, 0x7d858f, 0xf0f3f6], [MOB_TILE.armorDiamond, 0x4de3e3, 0x1f9aa3, 0xb5f7f4]] as const).map(([tile, base, rim, shine]) => [tile, (px: number, py: number, noise: number): Pixel => {
    if (px === 0 || px === 15 || py === 0 || py === 15) return speckle(rim, noise, 0.06);
    if ((px === 2 || px === 13) && (py === 2 || py === 13)) return speckle(rim, noise, 0.04);
    if (py === 1 || (px + py) % 9 === 0) return speckle(shine, noise, 0.05);
    return speckle(base, noise, 0.08);
  }])),
  // Peddler: a moss-green coat with a stitched hem, a weathered face under a straw hat, and a canvas pack bound in cord.
  [MOB_TILE.peddlerCoat]: (px, py, noise) => py === 13 && px % 3 !== 0 ? speckle(0xe6c487, noise, 0.06) : px === 7 || px === 8 ? speckle(0x3f5a40, noise, 0.06) : speckle(0x56784f, noise, 0.1),
  // Stonewake: rough basalt, a carved face, and a cracked chest with amber burning through.
  [MOB_TILE.stonewakeBody]: (px, py, noise) => { const pixel = basalt(px, py, noise); return (px * 3 + py * 5) % 23 === 0 ? speckle(0x2a2d38, noise, 0.05) : pixel; },
  [MOB_TILE.stonewakeFace]: mobFace(basalt, STONEWAKE_FACE, { K: 0x1f222b, D: 0x2f3340, A: 0xf6a531, Y: 0xfff0b8 }),
  [MOB_TILE.stonewakeCore]: (px, py, noise) => {
    const crack = Math.abs(px - 7.5 + Math.sin(py * 0.9) * 2.2) < 1.4 || (py > 5 && py < 10 && Math.abs(py - 7.5 + Math.sin(px * 0.7) * 1.5) < 1.1);
    return crack ? solid(0xffc24a, 1.05 - Math.hypot(px - 7.5, py - 7.5) * 0.03 + (noise - 0.5) * 0.06) : basalt(px, py, noise);
  },
  [MOB_TILE.peddlerFace]: mobFace((_px, py, noise) => speckle(py < 3 ? 0xd9b25a : py > 12 ? 0x56784f : 0xc98f62, noise, 0.06), PEDDLER_FACE, { K: 0x2a1c14, W: 0xf3ead8, M: 0x8a4f38, B: 0xe8e4d8 }),
  [MOB_TILE.peddlerHat]: (px, py, noise) => speckle((px + py * 2) % 4 === 0 ? 0xb8923f : 0xd9b25a, noise, 0.08),
  [MOB_TILE.peddlerPack]: (px, py, noise) => py === 4 || py === 11 ? speckle(0x5a4630, noise, 0.06) : px === 3 || px === 12 ? speckle(0x6b5338, noise, 0.06) : speckle(0x9c7f55, noise, 0.1),
  [MOB_TILE.peddlerRoll]: (px, _py, noise) => px % 5 === 2 ? speckle(0x5a4630, noise, 0.06) : speckle(0xa8473a, noise, 0.1),
  // Finlet: silver flanks under an amber back, scales picked out in a staggered grid.
  // Paddleback: sea-green plates ringed pale, over sandy skin freckled dark.
  [MOB_TILE.paddlebackShell]: paddlebackShell,
  [MOB_TILE.paddlebackSkin]: paddlebackSkin,
  [MOB_TILE.paddlebackFace]: mobFace(paddlebackSkin, PADDLEBACK_FACE, { K: 0x14181a, W: 0xfdf8ec, M: 0x6d5a3c }),
  // Stiltwader: slate plumage barred a little darker; reed-amber legs and bill.
  [MOB_TILE.stiltwaderPlume]: stiltwaderPlume,
  [MOB_TILE.stiltwaderFace]: mobFace((px, py, noise) => (py > 3 && py < 13 ? solid(0xf1f3f0, 0.94 + noise * 0.08) : stiltwaderPlume(px, py, noise)), STILTWADER_FACE, { K: 0x14181a, Y: 0xf0b23a }),
  [MOB_TILE.stiltwaderWing]: (px, py, noise) => solid((px + py) % 5 === 0 ? 0x2f3a46 : 0x445464, 0.9 + noise * 0.14),
  [MOB_TILE.stiltwaderLeg]: (_px, py, noise) => solid(py % 6 === 0 ? 0xa8742a : 0xd79a3c, 0.9 + noise * 0.14),
  [MOB_TILE.squallBack]: (px, py, noise) => solid((px * 3 + py * 5) % 11 === 0 ? 0x4a5a8c : 0x1d2440, 0.9 + noise * 0.2),
  [MOB_TILE.squallBelly]: (px, py, noise) => solid(py % 4 === 0 ? 0x9fb4c8 : 0xc9d8e4, 0.9 + noise * 0.1 - (px === 0 || px === 15 ? 0.2 : 0)),
  [MOB_TILE.squallFace]: mobFace((px, py, noise) => solid((px * 3 + py * 5) % 11 === 0 ? 0x4a5a8c : 0x1d2440, 0.9 + noise * 0.2), SQUALL_FACE, { Y: 0xfff3a8, K: 0x0b0e1a, M: 0xc9d8e4 }),
  [MOB_TILE.driftlingBell]: (px, py, noise) => solid(0xcbb8f6, 0.78 + (15 - py) * 0.012 + noise * 0.08 + (px % 4 === 0 ? -0.07 : 0)),
  [MOB_TILE.driftlingFace]: mobFace((px, py, noise) => solid(0xcbb8f6, 0.78 + (15 - py) * 0.012 + noise * 0.08 + (px % 4 === 0 ? -0.07 : 0)), DRIFTLING_FACE, { K: 0x1c2a44, W: 0xffffff, M: 0x8f78c9 }),
  [MOB_TILE.driftlingRibbon]: (_px, py, noise) => solid(py % 4 < 2 ? 0xf5eeff : 0xddd0fb, 0.9 + noise * 0.1),
  [ITEM_TILE.driftSilk]: item([
    "................",
    "................",
    "....WWWWWW......",
    "...WSSSSSSW.....",
    "..WSWWWWWWSW....",
    "..WSWSSSSWSWW...",
    "..WSWSWWSWSSW...",
    "..WSWSWWSWSWW...",
    "..WSWSSSSWSW....",
    "..WSWWWWWWSW....",
    "...WSSSSSSWWW...",
    "....WWWWWW.WSW..",
    "............WSW.",
    ".............WW.",
    "................",
    "................",
  ], { W: 0xf5eeff, S: 0xcbb8f6 }),
  [ITEM_TILE.driftwing]: item([
    "................",
    "................",
    ".......SS.......",
    "......SWWS......",
    ".....SWWWWS.....",
    "....SWWTTWWS....",
    "...SWWTWWTWWS...",
    "..SWWTWWWWTWWS..",
    ".SWWTWWWWWWTWWS.",
    ".SWTWWWWWWWWTWS.",
    ".STBBBBBBBBBBTS.",
    "......B..B......",
    "......B..B......",
    ".......BB.......",
    "................",
    "................",
  ], { S: 0x8f78c9, W: 0xf5eeff, T: 0xcbb8f6, B: 0x86582f }),
  [MOB_TILE.finletScale]: finletScale,
  [MOB_TILE.finletFace]: mobFace(finletScale, FINLET_FACE, { W: 0xfdf8ec, K: 0x14181a, M: 0x7d97a3 }),
  [MOB_TILE.finletFin]: (px, _py, noise) => speckle(px % 3 === 0 ? 0xc77a28 : 0xeaa648, noise, 0.08),
  [MOB_TILE.mote]: (px, py) => {
    // A four-pointed spark.
    const dx = Math.abs(px - 7.5);
    const dy = Math.abs(py - 7.5);
    const star = dx * dy;
    if (dx + dy > 6.5 || star > 3.2) return CLEAR;
    if (dx + dy < 2.2) return [255, 252, 224, 255];
    return [255, 196, 92, star > 1.6 ? 150 : 255];
  },
});

/** Gloomkin hide: deep indigo with faint lighter streaks running down the fur. */
function gloomHide(px: number, py: number, noise: number): Pixel {
  const streak = hash2(px, Math.floor(py / 5), 25) < 0.22;
  return speckle(streak ? 0x4a3f78 : 0x362c5c, noise, 0.1);
}

/** Thornback bark: dark teal plates separated by pale seams. */
function thornBark(px: number, py: number, noise: number): Pixel {
  const cell = worley(px, py, 29, 4);
  if (cell.d2 - cell.d1 < 0.8) return speckle(0x10302c, noise, 0.1);
  return speckle(hash2(cell.id, 4, 29) < 0.4 ? 0x2f7a6a : 0x226055, noise, 0.1);
}

function missing(px: number, py: number): Pixel {
  return ((px >> 2) + (py >> 2)) % 2 === 0 ? [255, 0, 255, 255] : [0, 0, 0, 255];
}

/** Paints the whole atlas into a canvas at runtime; no image files are involved. */
export function paintAtlas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Craftlands atlas requires a 2D canvas context");
  const image = context.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  for (let tile = 0; tile < TILES_PER_ROW * TILE_ROWS; tile += 1) {
    const painter = PAINTERS[tile] ?? missing;
    const originX = (tile % TILES_PER_ROW) * TILE_SIZE;
    const originY = Math.floor(tile / TILES_PER_ROW) * TILE_SIZE;
    for (let py = 0; py < TILE_SIZE; py += 1) for (let px = 0; px < TILE_SIZE; px += 1) {
      const noise = hash2(px + tile * 17, py + tile * 29, 1);
      const [r, g, b, a] = painter(px, py, noise);
      const offset = ((originY + py) * ATLAS_WIDTH + originX + px) * 4;
      image.data[offset] = Math.max(0, Math.min(255, Math.round(r)));
      image.data[offset + 1] = Math.max(0, Math.min(255, Math.round(g)));
      image.data[offset + 2] = Math.max(0, Math.min(255, Math.round(b)));
      image.data[offset + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/** Pixel rectangle of a tile inside the atlas canvas, for 2D icon drawing. */
export function tileRect(tile: number): Readonly<{ x: number; y: number; size: number }> {
  return Object.freeze({ x: (tile % TILES_PER_ROW) * TILE_SIZE, y: Math.floor(tile / TILES_PER_ROW) * TILE_SIZE, size: TILE_SIZE });
}

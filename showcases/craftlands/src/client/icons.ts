/// <reference lib="dom" />
/** 2D icon painting for the HUD: isometric block cubes and flat item sprites from the runtime atlas. */
import { blockByKey } from "../shared/blocks.js";
import { itemByKey } from "../shared/items.js";
import { tileRect } from "./atlas.js";

import { UNTINTED_ALPHA } from "./atlas.js";
import { MODEL_FENCE_MASK, hasModel } from "./mesher.js";
import { renderBoxes, type Box } from "../shared/shapes.js";

/** Representative meadow tints for inventory icons (the world blends them per biome). */
const TINTS: Readonly<Record<string, readonly [number, number, number]>> = Object.freeze({ grass: [0.61, 0.82, 0.35], foliage: [0.44, 0.75, 0.29], amber: [0.93, 0.6, 0.22], pine: [0.24, 0.52, 0.44] });

export interface IconPainter { readonly icon: (key: string) => string; readonly soil: () => string; /** One atlas tile, flat: a creature's face for the journal. */ readonly tile: (index: number) => string; }

/** Copies one atlas tile, multiplying tinted pixels by `tint`; pixels flagged untinted keep their own colour. */
function tileCanvas(atlas: HTMLCanvasElement, tile: number, tint: readonly [number, number, number] | null): HTMLCanvasElement {
  const rect = tileRect(tile);
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  context.drawImage(atlas, rect.x, rect.y, rect.size, rect.size, 0, 0, 16, 16);
  const image = context.getImageData(0, 0, 16, 16);
  const data = image.data;
  for (let offset = 0; offset < data.length; offset += 4) {
    const alpha = data[offset + 3]!;
    if (alpha === UNTINTED_ALPHA) { data[offset + 3] = 255; continue; }
    if (tint === null || alpha === 0) continue;
    data[offset] = data[offset]! * tint[0];
    data[offset + 1] = data[offset + 1]! * tint[1];
    data[offset + 2] = data[offset + 2]! * tint[2];
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function paintCube(atlas: HTMLCanvasElement, top: number, side: number, front: number, tint: readonly [number, number, number] | null): string {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  const faces: readonly (readonly [HTMLCanvasElement, readonly [number, number, number, number, number, number], number])[] = [
    [tileCanvas(atlas, top, tint), [14 / 16, 7 / 16, -14 / 16, 7 / 16, 16, 2], 0],
    [tileCanvas(atlas, front, tint), [14 / 16, 7 / 16, 0, 1, 2, 9], 0.32],
    [tileCanvas(atlas, side, tint), [14 / 16, -7 / 16, 0, 1, 16, 16], 0.18],
  ];
  for (const [tile, transform, darken] of faces) {
    context.setTransform(...transform);
    context.drawImage(tile, 0, 0, 16, 16);
    if (darken > 0) {
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = `rgba(0,0,0,${darken})`;
      context.fillRect(0, 0, 16, 16);
      context.globalCompositeOperation = "source-over";
    }
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  return canvas.toDataURL();
}

/**
 * Isometric drawing of a block built from boxes (slab, stairs, fence, lantern …), using the same projection
 * as the cube icon. Boxes are painted back to front; each shows its top, south and east faces.
 */
function paintModel(atlas: HTMLCanvasElement, boxes: readonly Box[], top: number, side: number, tint: readonly [number, number, number] | null, squash: boolean): string {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  const topTile = tileCanvas(atlas, top, tint);
  const sideTile = tileCanvas(atlas, side, tint);
  const shade = (darken: number, x: number, y: number, w: number, h: number): void => {
    if (darken <= 0) return;
    context.globalCompositeOperation = "source-atop";
    context.fillStyle = `rgba(0,0,0,${darken})`;
    context.fillRect(x, y, w, h);
    context.globalCompositeOperation = "source-over";
  };
  const ordered = [...boxes].sort((a, b) => ((a[0] + a[2]) * 2 + a[1]) - ((b[0] + b[2]) * 2 + b[1]));
  for (const [x0, y0, z0, x1, y1, z1] of ordered) {
    const w = (x1 - x0) * 16;
    const d = (z1 - z0) * 16;
    const h = (y1 - y0) * 16;
    const sv = squash ? 0 : (1 - y1) * 16;
    const sh = squash ? 16 : h;
    // Each face is clipped to its own quad so shading never spills onto faces painted earlier.
    const face = (transform: readonly [number, number, number, number, number, number], tile: HTMLCanvasElement, sx: number, sy: number, sw: number, shh: number, dx: number, dy: number, dw: number, dh: number, darken: number): void => {
      context.save();
      context.setTransform(...transform);
      context.beginPath();
      context.rect(dx, dy, dw, dh);
      context.clip();
      context.drawImage(tile, sx, sy, sw, shh, dx, dy, dw, dh);
      shade(darken, dx, dy, dw, dh);
      context.restore();
    };
    face([14 / 16, 7 / 16, -14 / 16, 7 / 16, 16, 2 + 16 * (1 - y1)], topTile, x0 * 16, z0 * 16, w, d, x0 * 16, z0 * 16, w, d, 0);
    face([14 / 16, 7 / 16, 0, 1, 16 - 14 * z1, 2 + 7 * z1], sideTile, x0 * 16, sv, w, sh, x0 * 16, (1 - y1) * 16, w, h, 0.32);
    face([14 / 16, -7 / 16, 0, 1, 2 + 14 * x1, 9 + 7 * x1], sideTile, (1 - z1) * 16, sv, d, sh, (1 - z1) * 16, (1 - y1) * 16, d, h, 0.18);
  }
  return canvas.toDataURL();
}

function paintFlat(atlas: HTMLCanvasElement, tile: number, tint: readonly [number, number, number] | null): string {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  context.drawImage(tileCanvas(atlas, tile, tint), 0, 0, 32, 32);
  return canvas.toDataURL();
}

export function createIconPainter(atlas: HTMLCanvasElement): IconPainter {
  const cache = new Map<string, string>();
  return Object.freeze({
    icon(key: string): string {
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const block = blockByKey(key);
      const item = itemByKey(key);
      const tint = block === undefined ? null : TINTS[block.tint] ?? null;
      let url: string;
      const placesOwnBlock = block !== undefined && item?.block === block;
      if (placesOwnBlock && block.shape === "cube") url = paintCube(atlas, block.tiles.top, block.tiles.side, block.tiles.front, tint);
      else if (placesOwnBlock && hasModel(block)) url = paintModel(atlas, renderBoxes(block, block.shape === "fence" ? MODEL_FENCE_MASK : 0), block.tiles.top, block.tiles.side, tint, block.shape === "slab" && block.doubled === null);
      else if (placesOwnBlock && block.shape !== "door" && block.shape !== "fire" && block.shape !== "shelf") url = paintFlat(atlas, block.tiles.top, tint);
      else if (item !== undefined) url = paintFlat(atlas, item.tile, null);
      else url = "";
      cache.set(key, url);
      return url;
    },
    tile(index: number): string {
      const cached = cache.get(`__tile${index}`);
      if (cached !== undefined) return cached;
      const url = paintFlat(atlas, index, null);
      cache.set(`__tile${index}`, url);
      return url;
    },
    soil(): string {
      const cached = cache.get("__soil");
      if (cached !== undefined) return cached;
      const url = paintFlat(atlas, blockByKey("dirt")!.tiles.top, null);
      cache.set("__soil", url);
      return url;
    },
  });
}

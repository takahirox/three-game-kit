/// <reference lib="dom" />
/** 2D icon painting for the HUD: isometric block cubes and flat item sprites from the runtime atlas. */
import { blockByKey } from "../shared/blocks.js";
import { itemByKey } from "../shared/items.js";
import { tileRect } from "./atlas.js";

import { UNTINTED_ALPHA } from "./atlas.js";

/** Representative meadow tints for inventory icons (the world blends them per biome). */
const TINTS: Readonly<Record<string, readonly [number, number, number]>> = Object.freeze({ grass: [0.61, 0.82, 0.35], foliage: [0.44, 0.75, 0.29], amber: [0.93, 0.6, 0.22] });

export interface IconPainter { readonly icon: (key: string) => string; readonly soil: () => string; }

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
      if (block !== undefined && (block.shape === "cube" || block.shape === "slab")) url = paintCube(atlas, block.tiles.top, block.tiles.side, block.tiles.front, tint);
      else if (block !== undefined) url = paintFlat(atlas, block.tiles.top, tint);
      else if (item !== undefined) url = paintFlat(atlas, item.tile, null);
      else url = "";
      cache.set(key, url);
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

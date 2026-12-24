import { CHUNK } from "../shared/terrain.js";

/**
 * The chart unrolled: a wide sheet of everywhere the wayfarer has walked, north up, drawn from the lie of the land
 * itself rather than from loaded chunks — so country left behind long ago is still on it. Each chunk is sixteen
 * cells of four blocks; unwalked land is bare parchment.
 */
export const SHEET_WIDTH = 320;
export const SHEET_HEIGHT = 240;
const CELLS = 4;
const CELL = CHUNK / CELLS;
const PARCHMENT: readonly [number, number, number] = [0xd6, 0xc3, 0x93];
const MOST_KEPT = 24_000;

export interface SheetLand {
  /** The colour of the land at a column, and the height it is shaded by. */
  tone(x: number, z: number): readonly [number, number, number, number];
  /** A number that differs whenever what stands in a chunk may have changed (its key is "cx,cz"); 0 for land as it was made. */
  stamp?(key: string): number;
}

export interface SheetView { readonly centreX: number; readonly centreZ: number; readonly scale: number }

export interface Sheet {
  /** Draws the walked chunks round a centre at a scale (blocks to a pixel); returns how many chunks were drawn. */
  draw(view: SheetView, charted: ReadonlySet<string>): number;
  /** Forgets what it has worked out: for a new world. */
  clear(): void;
}

function grain(i: number, j: number): number {
  const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return (h - Math.floor(h)) * 10 - 5;
}

export function createSheet(canvas: HTMLCanvasElement, land: SheetLand): Sheet {
  const context = canvas.getContext("2d");
  const image = context?.createImageData(SHEET_WIDTH, SHEET_HEIGHT) ?? null;
  // Sixteen cells of colour to a chunk, worked out once and again only when something there has been built or broken.
  const kept = new Map<string, Uint8Array>();
  const stamps = new Map<string, number>();
  const cells = (cx: number, cz: number, key: string): Uint8Array => {
    let tones = kept.get(key);
    const stamp = land.stamp?.(key) ?? 0;
    if (tones !== undefined && (stamps.get(key) ?? 0) === stamp) return tones;
    if (stamp === 0) stamps.delete(key); else stamps.set(key, stamp);
    tones = new Uint8Array(CELLS * CELLS * 3);
    for (let b = 0; b < CELLS; b += 1) for (let a = 0; a < CELLS; a += 1) {
      const x = cx * CHUNK + a * CELL + CELL / 2; const z = cz * CHUNK + b * CELL + CELL / 2;
      const [r, g, bl, height] = land.tone(x, z);
      // Slopes that climb to the south catch the light, as on the small chart.
      const north = land.tone(x, z - CELL)[3];
      const shade = height < 0 ? 1 : 1 + Math.max(-0.22, Math.min(0.22, (height - (north < 0 ? height : north)) * 0.045));
      const at = (b * CELLS + a) * 3;
      tones[at] = Math.max(0, Math.min(255, r * shade)); tones[at + 1] = Math.max(0, Math.min(255, g * shade)); tones[at + 2] = Math.max(0, Math.min(255, bl * shade));
    }
    if (kept.size >= MOST_KEPT) { kept.clear(); stamps.clear(); if (stamp !== 0) stamps.set(key, stamp); }
    kept.set(key, tones);
    return tones;
  };

  return {
    draw(view, charted) {
      if (context === null || image === null) return 0;
      const data = image.data;
      for (let j = 0; j < SHEET_HEIGHT; j += 1) for (let i = 0; i < SHEET_WIDTH; i += 1) {
        const at = (j * SHEET_WIDTH + i) * 4; const speck = grain(i, j);
        data[at] = PARCHMENT[0] + speck; data[at + 1] = PARCHMENT[1] + speck; data[at + 2] = PARCHMENT[2] + speck; data[at + 3] = 255;
      }
      const scale = view.scale;
      const left = Math.floor(view.centreX - (SHEET_WIDTH / 2) * scale); const top = Math.floor(view.centreZ - (SHEET_HEIGHT / 2) * scale);
      const cx0 = Math.floor(left / CHUNK); const cx1 = Math.floor((left + SHEET_WIDTH * scale) / CHUNK);
      const cz0 = Math.floor(top / CHUNK); const cz1 = Math.floor((top + SHEET_HEIGHT * scale) / CHUNK);
      // A cell is four blocks: two pixels square up close, one in the middle fold, and every other cell far out.
      const size = Math.max(1, CELL / scale); const stride = scale > CELL ? scale / CELL : 1;
      let drawn = 0;
      for (let cz = cz0; cz <= cz1; cz += 1) for (let cx = cx0; cx <= cx1; cx += 1) {
        const key = `${cx},${cz}`;
        if (!charted.has(key)) continue;
        drawn += 1;
        const tones = cells(cx, cz, key);
        for (let b = 0; b < CELLS; b += stride) for (let a = 0; a < CELLS; a += stride) {
          const from = (b * CELLS + a) * 3;
          const px = Math.floor((cx * CHUNK + a * CELL - left) / scale); const py = Math.floor((cz * CHUNK + b * CELL - top) / scale);
          for (let dj = 0; dj < size; dj += 1) for (let di = 0; di < size; di += 1) {
            const i = px + di; const j = py + dj;
            if (i < 0 || j < 0 || i >= SHEET_WIDTH || j >= SHEET_HEIGHT) continue;
            const at = (j * SHEET_WIDTH + i) * 4;
            data[at] = tones[from]!; data[at + 1] = tones[from + 1]!; data[at + 2] = tones[from + 2]!;
          }
        }
      }
      context.putImageData(image, 0, 0);
      return drawn;
    },
    clear() { kept.clear(); stamps.clear(); },
  };
}

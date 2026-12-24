/** The land a wayfarer has walked, as the unrolled chart keeps it: chunk by chunk. Authority-neutral. */

/** How far round the wayfarer the land counts as seen: this many chunks each way. */
export const CHART_REACH = 3;
/** The most chunks a chart remembers; past that it takes no more in. */
export const CHARTED_MOST = 60_000;
/** Chunks walked that earn the milestone Far Afield. */
export const CHARTED_AFIELD = 400;
/** Blocks to a pixel of the sheet at each fold: near, middle and far. */
export const CHART_SCALES = Object.freeze([2, 4, 8] as const);

/**
 * Packs chunk keys ("cx,cz") for a save: rows of runs, flat triples of [cz, first cx, length]. Walked land is mostly
 * solid patches, so a run stands for many chunks.
 */
export function packCharted(charted: ReadonlySet<string>): number[] {
  const rows = new Map<number, number[]>();
  for (const key of charted) {
    const comma = key.indexOf(",");
    const cx = Number(key.slice(0, comma)); const cz = Number(key.slice(comma + 1));
    if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cz)) continue;
    const row = rows.get(cz);
    if (row === undefined) rows.set(cz, [cx]); else row.push(cx);
  }
  const out: number[] = [];
  for (const cz of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(cz)!.sort((a, b) => a - b);
    let first = row[0]!; let length = 1;
    for (let index = 1; index < row.length; index += 1) {
      if (row[index] === first + length) { length += 1; continue; }
      if (row[index] === first + length - 1) continue;
      out.push(cz, first, length);
      first = row[index]!; length = 1;
    }
    out.push(cz, first, length);
  }
  return out;
}

/** Reads back what `packCharted` wrote, into a set; anything misshapen is passed over. */
export function unpackCharted(packed: unknown, into: Set<string>): void {
  if (!Array.isArray(packed)) return;
  for (let index = 0; index + 2 < packed.length; index += 3) {
    const cz = packed[index]; const first = packed[index + 1]; const length = packed[index + 2];
    if (!Number.isSafeInteger(cz) || !Number.isSafeInteger(first) || !Number.isSafeInteger(length) || length < 1 || length > 65_536) continue;
    for (let step = 0; step < length && into.size < CHARTED_MOST; step += 1) into.add(`${first + step},${cz}`);
  }
}

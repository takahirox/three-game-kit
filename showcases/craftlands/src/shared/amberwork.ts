/**
 * Amberwork: how a signal runs from levers and tread plates along amber thread to lamps, doors, kegs and shunts.
 * Authority-neutral and pure — given a way to read blocks and the place something changed, it returns the
 * block swaps and device actions that bring the network there to rest. Thread carries a signal fifteen
 * blocks from its source, runs across level ground and up or down single steps, and gives it to whatever
 * device touches it.
 */
import { AMBER_THREAD, AMBER_THREAD_LIT, CHIME, GLOWLAMP, GLOWLAMP_LIT, SPOREKEG, blockById } from "./blocks.js";

/** How many threads a signal crosses before it gives out. */
export const SIGNAL_REACH = 15;
/** Largest network settled in one go; anything past it keeps its present state. */
const NETWORK_CAP = 1024;

export interface AmberPlan {
  /** Blocks to swap: threads and lamps changing between dark and lit. */
  readonly sets: readonly (readonly [x: number, y: number, z: number, id: number])[];
  /** Doors (by their lower half) whose signal just arrived or left: open on arrival, shut on leaving. */
  readonly doors: readonly (readonly [x: number, y: number, z: number, open: boolean])[];
  /** Kegs a signal just reached. */
  readonly kegs: readonly (readonly [x: number, y: number, z: number])[];
  /** Chimes a signal just reached: each rings once. */
  readonly chimes: readonly (readonly [x: number, y: number, z: number])[];
  /** Shunts standing the wrong way for the signal at them: thrust out with one, drawn in without. */
  readonly shunts: readonly (readonly [x: number, y: number, z: number, out: boolean])[];
  /** Threads in the network, and how many of them end up lit. */
  readonly threads: number;
  readonly lit: number;
}

const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/**
 * Settles the network around a changed block.
 * `was` lists sources that changed just now with the state they had before, so a door or keg touching one
 * directly can tell the signal has only now arrived or left.
 */
export function planAmberwork(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number, was: ReadonlyMap<string, boolean> = new Map()): AmberPlan {
  const isThread = (id: number): boolean => id === AMBER_THREAD || id === AMBER_THREAD_LIT;
  const isSource = (id: number): boolean => { const definition = blockById(id); return (definition.amber === "lever" || definition.amber === "plate") && definition.lit; };

  // The threads of the network: everything joined to a thread within a block of the change.
  const threads = new Map<string, readonly [number, number, number]>();
  const frontier: (readonly [number, number, number])[] = [];
  const devices = new Map<string, readonly [number, number, number]>();
  const join = (tx: number, ty: number, tz: number): void => { const key = keyOf(tx, ty, tz); if (threads.size < NETWORK_CAP && !threads.has(key) && isThread(get(tx, ty, tz))) { const at = [tx, ty, tz] as const; threads.set(key, at); frontier.push(at); } };
  for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) { join(x + dx, y + dy, z + dz); devices.set(keyOf(x + dx, y + dy, z + dz), [x + dx, y + dy, z + dz]); }
  while (frontier.length > 0) {
    const [tx, ty, tz] = frontier.pop()!;
    for (const [dx, dz] of AROUND) for (let dy = -1; dy <= 1; dy += 1) join(tx + dx, ty + dy, tz + dz);
  }

  // A signal starts at every thread touching a thrown lever or a trodden plate and spreads thread by thread.
  const depth = new Map<string, number>();
  let wave: (readonly [number, number, number])[] = [];
  for (const [key, at] of threads) if (SIX.some(([dx, dy, dz]) => isSource(get(at[0] + dx, at[1] + dy, at[2] + dz)))) { depth.set(key, 0); wave.push(at); }
  for (let step = 1; step < SIGNAL_REACH && wave.length > 0; step += 1) {
    const next: (readonly [number, number, number])[] = [];
    for (const [tx, ty, tz] of wave) for (const [dx, dz] of AROUND) for (let dy = -1; dy <= 1; dy += 1) {
      const key = keyOf(tx + dx, ty + dy, tz + dz);
      const at = threads.get(key);
      if (at !== undefined && !depth.has(key)) { depth.set(key, step); next.push(at); }
    }
    wave = next;
  }

  const sets: [number, number, number, number][] = [];
  for (const [key, at] of threads) {
    const want = depth.has(key) ? AMBER_THREAD_LIT : AMBER_THREAD;
    if (get(at[0], at[1], at[2]) !== want) sets.push([at[0], at[1], at[2], want]);
    for (const [dx, dy, dz] of SIX) devices.set(keyOf(at[0] + dx, at[1] + dy, at[2] + dz), [at[0] + dx, at[1] + dy, at[2] + dz]);
  }

  // Whether a signal touches a cell: now, and as things stood before this change.
  const signalAt = (cx: number, cy: number, cz: number, before: boolean): boolean => SIX.some(([dx, dy, dz]) => {
    const nx = cx + dx; const ny = cy + dy; const nz = cz + dz;
    const key = keyOf(nx, ny, nz);
    const id = get(nx, ny, nz);
    if (isThread(id)) return before || !threads.has(key) ? id === AMBER_THREAD_LIT : depth.has(key);
    const definition = blockById(id);
    if (definition.amber !== "lever" && definition.amber !== "plate") return false;
    return before ? was.get(key) ?? definition.lit : definition.lit;
  });

  const doors: [number, number, number, boolean][] = [];
  const kegs: [number, number, number][] = [];
  const chimes: [number, number, number][] = [];
  const shunts: [number, number, number, boolean][] = [];
  const seenDoors = new Set<string>();
  for (const [cx, cy, cz] of devices.values()) {
    const id = get(cx, cy, cz);
    if (id === GLOWLAMP || id === GLOWLAMP_LIT) {
      const want = signalAt(cx, cy, cz, false) ? GLOWLAMP_LIT : GLOWLAMP;
      if (id !== want) sets.push([cx, cy, cz, want]);
      continue;
    }
    if (id === SPOREKEG) { if (signalAt(cx, cy, cz, false) && !signalAt(cx, cy, cz, true)) kegs.push([cx, cy, cz]); continue; }
    if (id === CHIME) { if (signalAt(cx, cy, cz, false) && !signalAt(cx, cy, cz, true)) chimes.push([cx, cy, cz]); continue; }
    const definition = blockById(id);
    if (definition.amber === "shunt") { const now = signalAt(cx, cy, cz, false); if (now !== definition.open) shunts.push([cx, cy, cz, now]); continue; }
    // A gate or a hatch is one leaf in one cell.
    if (definition.shape === "gate" || definition.shape === "hatch") {
      const now = signalAt(cx, cy, cz, false);
      if (now !== signalAt(cx, cy, cz, true)) doors.push([cx, cy, cz, now]);
      continue;
    }
    if (definition.shape !== "door") continue;
    // A door answers as one leaf: a signal at either half moves both.
    const baseY = definition.upper ? cy - 1 : cy;
    const key = keyOf(cx, baseY, cz);
    if (seenDoors.has(key)) continue;
    seenDoors.add(key);
    const now = signalAt(cx, baseY, cz, false) || signalAt(cx, baseY + 1, cz, false);
    const before = signalAt(cx, baseY, cz, true) || signalAt(cx, baseY + 1, cz, true);
    if (now !== before) doors.push([cx, baseY, cz, now]);
  }
  return Object.freeze({ sets: Object.freeze(sets), doors: Object.freeze(doors), kegs: Object.freeze(kegs), chimes: Object.freeze(chimes), shunts: Object.freeze(shunts), threads: threads.size, lit: depth.size });
}

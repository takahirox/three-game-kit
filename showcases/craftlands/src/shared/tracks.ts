/**
 * Trackway: how lengths of track join into a line, and how a trundle rolls along it.
 * Authority-neutral and pure. A length of track keeps no state of its own: which way it runs, whether it
 * bends and whether it climbs are all read off the track around it, so a line re-lays itself as it is built.
 */
import { DRIVE_TRACK, DRIVE_TRACK_LIT, FACING_OFFSET, TRACK, type Facing } from "./blocks.js";

export interface TrackShape {
  /** The two ways out of the cell, lower facing first. Opposite for a straight, at right angles for a bend. */
  readonly a: Facing;
  readonly b: Facing;
  /** The end that stands a block higher than the other, if the track climbs. */
  readonly high: Facing | null;
  /** Drive track, and whether a signal is on it. */
  readonly drive: boolean;
  readonly lit: boolean;
}

/** A trundle's place on the line: the cell it is in, how far through it (0 at end `a`, 1 at end `b`), and its speed toward `b`. */
export interface Cart { x: number; y: number; z: number; s: number; speed: number }

export interface CartStep {
  /** False when there is no track under the trundle any more. */
  readonly onTrack: boolean;
  /** How many lengths of track it rolled off the end of and onto the next. */
  readonly crossed: number;
  /** True when it ran up against the end of the line this step. */
  readonly stopped: boolean;
}

type Get = (x: number, y: number, z: number) => number;

/** How fast a trundle can go at all, how fast drive track takes it, and how fast a rider can punt it along (blocks a second). */
export const CART_TOP_SPEED = 12;
export const DRIVE_SPEED = 9;
export const PUNT_SPEED = 3.2;
const SLOPE_PULL = 6.5;
const DRIVE_PULL = 14;
const PUNT_PULL = 6;
const ROLLING_DRAG = 0.5;

export function isTrack(id: number): boolean { return id === TRACK || id === DRIVE_TRACK || id === DRIVE_TRACK_LIT; }

const opposite = (facing: Facing): Facing => ((facing + 2) % 4) as Facing;

/** The shape of the length of track in a cell, or null if there is none there. */
export function trackShape(get: Get, x: number, y: number, z: number): TrackShape | null {
  const id = get(x, y, z);
  if (!isTrack(id)) return null;
  const drive = id !== TRACK;
  // What lies each way: track on the level, a step up, or a step down.
  const level: boolean[] = [];
  const up: boolean[] = [];
  const linked: Facing[] = [];
  for (let facing = 0; facing < 4; facing += 1) {
    const [dx, dz] = FACING_OFFSET[facing]!;
    level.push(isTrack(get(x + dx, y, z + dz)));
    up.push(!level[facing]! && isTrack(get(x + dx, y + 1, z + dz)));
    if (level[facing]! || up[facing]! || isTrack(get(x + dx, y - 1, z + dz))) linked.push(facing as Facing);
  }
  let a: Facing = 0;
  let b: Facing = 2;
  if (linked.length === 1) { a = Math.min(linked[0]!, opposite(linked[0]!)) as Facing; b = opposite(a); }
  else if (linked.length === 2) {
    [a, b] = linked as [Facing, Facing];
    // Drive track never bends: it keeps to the north-south line of the two.
    if (drive && b !== opposite(a)) { a = 0; b = 2; }
  } else if (linked.length >= 3) {
    // At a meeting of ways the through line wins: north-south if both run through.
    const northSouth = linked.includes(0) && linked.includes(2);
    a = northSouth ? 0 : 1;
    b = opposite(a);
  }
  // Only a straight climbs, and only toward one end.
  let high: Facing | null = null;
  if (b === opposite(a)) high = up[a]! && !up[b]! ? a : up[b]! && !up[a]! ? b : null;
  return { a, b, high, drive, lit: id === DRIVE_TRACK_LIT };
}

const endPoint = (shape: TrackShape, end: Facing): readonly [number, number, number] => {
  const [dx, dz] = FACING_OFFSET[end]!;
  return [0.5 + dx * 0.5, shape.high === end ? 1 : 0, 0.5 + dz * 0.5];
};

/** How long the run through a cell is: a straight, a climb, or the cut corner of a bend. */
export function trackLength(shape: TrackShape): number {
  return shape.b !== opposite(shape.a) ? 0.81 : shape.high !== null ? Math.SQRT2 : 1;
}

/**
 * Where a point `s` of the way through a cell lies inside it, and which way the line runs there (toward `b`).
 * A bend cuts its corner along a curve from one edge to the other.
 */
export function trackPoint(shape: TrackShape, s: number): { readonly x: number; readonly y: number; readonly z: number; readonly dx: number; readonly dy: number; readonly dz: number } {
  const from = endPoint(shape, shape.a);
  const to = endPoint(shape, shape.b);
  const middle = [0.5, shape.high !== null ? 0.5 : 0, 0.5] as const;
  const t = Math.min(1, Math.max(0, s));
  const along = (axis: 0 | 1 | 2): number => (1 - t) * (1 - t) * from[axis] + 2 * t * (1 - t) * middle[axis] + t * t * to[axis];
  const slope = (axis: 0 | 1 | 2): number => 2 * (1 - t) * (middle[axis] - from[axis]) + 2 * t * (to[axis] - middle[axis]);
  const dx = slope(0); const dy = slope(1); const dz = slope(2);
  const length = Math.hypot(dx, dy, dz) || 1;
  return { x: along(0), y: along(1), z: along(2), dx: dx / length, dy: dy / length, dz: dz / length };
}

/**
 * Rolls a trundle on by one step of `dt` seconds. `push` is a rider punting it along: 1 toward `b`, -1 toward `a`.
 * Climbs slow it and drops hurry it; lit drive track takes a moving trundle up to speed, and dark drive track
 * holds it fast. At the end of the line it simply stops.
 */
export function stepCart(get: Get, cart: Cart, dt: number, push: number): CartStep {
  let shape = trackShape(get, cart.x, cart.y, cart.z);
  if (shape === null) return { onTrack: false, crossed: 0, stopped: false };
  let speed = cart.speed;
  if (shape.high !== null) speed += (shape.high === shape.a ? 1 : -1) * SLOPE_PULL * dt;
  if (push !== 0 && speed * push < PUNT_SPEED) speed += push * PUNT_PULL * dt;
  if (shape.drive) {
    if (shape.lit) { if (Math.abs(speed) > 0.05 && Math.abs(speed) < DRIVE_SPEED) speed += Math.sign(speed) * DRIVE_PULL * dt; }
    else { speed *= 0.8; if (Math.abs(speed) < 0.5) speed = 0; }
  }
  const drag = ROLLING_DRAG * dt;
  speed = Math.abs(speed) <= drag ? (shape.high === null || (shape.drive && !shape.lit) ? 0 : speed) : speed - Math.sign(speed) * drag;
  speed = Math.max(-CART_TOP_SPEED, Math.min(CART_TOP_SPEED, speed));

  let left = speed * dt;
  let crossed = 0;
  let stopped = false;
  for (let hop = 0; hop < 4 && left !== 0; hop += 1) {
    const length = trackLength(shape);
    const next = cart.s + left / length;
    if (next >= 0 && next <= 1) { cart.s = next; left = 0; break; }
    const end = next > 1 ? shape.b : shape.a;
    const over = (next > 1 ? next - 1 : -next) * length;
    const [dx, dz] = FACING_OFFSET[end]!;
    const back = opposite(end);
    const nx = cart.x + dx; const nz = cart.z + dz;
    // Straight on (a step up, if this length climbs that way), or else down onto a length that climbs back toward here.
    let ny = cart.y + (shape.high === end ? 1 : 0);
    let onward = trackShape(get, nx, ny, nz);
    if (onward !== null && onward.a !== back && onward.b !== back) onward = null;
    if (onward === null && shape.high !== end) {
      const below = trackShape(get, nx, ny - 1, nz);
      if (below !== null && below.high === back) { onward = below; ny -= 1; }
    }
    if (onward === null) { cart.s = next > 1 ? 1 : 0; speed = 0; left = 0; stopped = true; break; }
    cart.x = nx; cart.y = ny; cart.z = nz;
    shape = onward;
    crossed += 1;
    if (onward.a === back) { cart.s = 0; speed = Math.abs(speed); left = over; }
    else { cart.s = 1; speed = -Math.abs(speed); left = -over; }
  }
  cart.speed = speed;
  return { onTrack: true, crossed, stopped };
}

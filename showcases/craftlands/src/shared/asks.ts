/** What a hamlet asks of a wayfarer. Authority-neutral: the ask follows from where the hamlet stands and what day it is. */
import { hash2 } from "./noise.js";
import type { BarterStack } from "./barter.js";

export interface Ask { readonly want: BarterStack; readonly thanks: BarterStack; }

const ask = (wantKey: string, wantCount: number, thanksKey: string, thanksCount: number): Ask =>
  Object.freeze({ want: Object.freeze({ key: wantKey, count: wantCount }), thanks: Object.freeze({ key: thanksKey, count: thanksCount }) });

/** Things a hamlet runs short of — the stuff of fields, water, woods and fires — and what it gives in thanks, with an open hand. */
export const ASK_POOL: readonly Ask[] = Object.freeze([
  ask("sungrain", 12, "amber_shard", 4),
  ask("bread", 4, "iron_ingot", 3),
  ask("cooked_finlet", 5, "lantern", 3),
  ask("oak_log", 16, "amber_shard", 3),
  ask("comb", 3, "gold_ingot", 2),
  ask("coal", 10, "iron_ingot", 3),
  ask("dewberries", 10, "glowstone", 3),
  ask("thatch", 8, "amber_shard", 3),
  ask("hide", 4, "quill", 12),
  ask("glowjar", 2, "diamond", 1),
]);

/** A hamlet keeps one ask for this many days, then thinks of another. */
export const ASK_DAYS = 3;

/** Which span of days this one falls in: days 1 to 3 are the first, 4 to 6 the next. */
export function askPeriod(day: number): number {
  return Math.floor((Math.max(1, day) - 1) / ASK_DAYS);
}

/** Days left, today counted, before the hamlets think of something else. */
export function askDaysLeft(day: number): number {
  return ASK_DAYS - ((Math.max(1, day) - 1) % ASK_DAYS);
}

const STRIDES = [1, 3, 7, 9] as const;

/** The ask of the hamlet in this landmark cell over this span: each walks the pool at its own stride, so it never asks the same thing twice running. */
export function hamletAsk(cellX: number, cellZ: number, period: number, seed: number): Ask {
  const start = Math.floor(hash2(cellX, cellZ, seed + 71) * ASK_POOL.length) % ASK_POOL.length;
  const stride = STRIDES[Math.floor(hash2(cellX, cellZ, seed + 72) * STRIDES.length) % STRIDES.length]!;
  return ASK_POOL[(start + Math.max(0, period) * stride) % ASK_POOL.length]!;
}

/** What a peddler will swap for what. Authority-neutral: offers follow from where the peddler keeps their post. */
import { hash2 } from "./noise.js";

export interface BarterStack { readonly key: string; readonly count: number; }
export interface BarterOffer { readonly give: BarterStack; readonly get: BarterStack; }

const swap = (giveKey: string, giveCount: number, getKey: string, getCount: number): BarterOffer =>
  Object.freeze({ give: Object.freeze({ key: giveKey, count: giveCount }), get: Object.freeze({ key: getKey, count: getCount }) });

/** Everything a peddler might carry; each one sets out four of these. */
export const BARTER_POOL: readonly BarterOffer[] = Object.freeze([
  swap("amber_shard", 3, "iron_ingot", 2),
  swap("raw_finlet", 4, "quill", 8),
  swap("hide", 3, "string", 4),
  swap("sungrain", 8, "amber_shard", 2),
  swap("egg", 4, "sapling", 2),
  swap("coal", 6, "lantern", 2),
  swap("iron_ingot", 5, "diamond", 1),
  swap("amber_shard", 6, "skiff", 1),
  swap("dewberries", 8, "bread", 3),
  swap("gold_ingot", 2, "glowstone", 2),
  swap("cooked_finlet", 3, "amber_shard", 1),
  swap("string", 4, "angling_rod", 1),
]);

export const BARTER_OFFERS = 4;

const NAMES = ["Orrin", "Tamsin", "Wick", "Bram", "Sella", "Juno", "Fenn", "Maro", "Idris", "Petra", "Corin", "Yara"] as const;

/** The name a peddler goes by at this post. */
export function peddlerName(homeX: number, homeZ: number, seed: number): string {
  return NAMES[Math.floor(hash2(Math.floor(homeX), Math.floor(homeZ), seed + 61) * NAMES.length) % NAMES.length]!;
}

/** The four offers set out at this post: a stable draw from the pool without repeats. */
export function peddlerOffers(homeX: number, homeZ: number, seed: number): readonly BarterOffer[] {
  const order = BARTER_POOL.map((offer, index) => ({ offer, rank: hash2(Math.floor(homeX) + index * 7, Math.floor(homeZ) - index * 13, seed + 62) }));
  order.sort((a, b) => a.rank - b.rank);
  return Object.freeze(order.slice(0, BARTER_OFFERS).map((entry) => entry.offer));
}

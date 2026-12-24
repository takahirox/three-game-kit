/**
 * Tonics: draughts mixed in a bowl that leave the wayfarer with an effect for a while. Authority-neutral data —
 * which tonic gives which effect, for how long, and how strong each effect is.
 */

export type EffectKind = "fleet" | "deepbreath" | "stoneskin" | "mending" | "brightsight";

export interface EffectDefinition {
  readonly kind: EffectKind;
  readonly name: string;
  /** What it does, for the tooltip. */
  readonly summary: string;
  /** How long one draught lasts. */
  readonly ticks: number;
  readonly color: number;
}

export const EFFECTS: Readonly<Record<EffectKind, EffectDefinition>> = Object.freeze({
  fleet: Object.freeze({ kind: "fleet", name: "Fleetfoot", summary: "Walk and run a third faster", ticks: 5400, color: 0x6fb7e8 }),
  deepbreath: Object.freeze({ kind: "deepbreath", name: "Deepbreath", summary: "Breathe under water and swim faster", ticks: 7200, color: 0x3f9a96 }),
  stoneskin: Object.freeze({ kind: "stoneskin", name: "Stoneskin", summary: "Take two fifths less harm", ticks: 3600, color: 0x8f959c }),
  mending: Object.freeze({ kind: "mending", name: "Mending", summary: "Wounds close on their own", ticks: 1200, color: 0xd9483b }),
  brightsight: Object.freeze({ kind: "brightsight", name: "Brightsight", summary: "See in the dark", ticks: 10800, color: 0xf6bd55 }),
});

export const EFFECT_KINDS: readonly EffectKind[] = Object.freeze(Object.keys(EFFECTS) as EffectKind[]);

/** Each tonic: its item key, name and the effect it gives, with what goes into the bowl. */
export const TONICS: readonly Readonly<{ key: string; name: string; effect: EffectKind; ingredients: readonly string[] }>[] = Object.freeze([
  { key: "fleetfoot_tonic", name: "Fleetfoot Tonic", effect: "fleet", ingredients: ["dewberries", "sungrain"] },
  { key: "deepbreath_tonic", name: "Deepbreath Tonic", effect: "deepbreath", ingredients: ["raw_finlet", "rushes"] },
  { key: "stoneskin_tonic", name: "Stoneskin Tonic", effect: "stoneskin", ingredients: ["embercap", "flint"] },
  { key: "mending_tonic", name: "Mending Tonic", effect: "mending", ingredients: ["poppy", "apple"] },
  { key: "brightsight_tonic", name: "Brightsight Tonic", effect: "brightsight", ingredients: ["amber_shard", "dandelion"] },
]);

const TONIC_BY_KEY: ReadonlyMap<string, EffectKind> = new Map(TONICS.map((tonic) => [tonic.key, tonic.effect]));

/** The effect a tonic gives, or null for anything that is not a tonic. */
export function tonicEffect(key: string | null | undefined): EffectKind | null {
  return key === null || key === undefined ? null : TONIC_BY_KEY.get(key) ?? null;
}

/** How much faster a fleet-footed wayfarer moves, how much harm stoneskin turns, and how often mending closes a wound. */
export const FLEET_PACE = 1.3;
export const DEEPBREATH_PACE = 1.5;
export const STONESKIN_SHARE = 0.6;
export const MENDING_INTERVAL_TICKS = 40;

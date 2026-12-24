/**
 * The ambient mix: how loud each looping bed should be for where the wayfarer stands. Pure — it reads a
 * handful of facts about the moment and returns levels from 0 to 1, so the host can fade real voices toward
 * them and tests can read the same numbers without any audio device.
 */

export interface AmbienceContext {
  /** False on the title screen, when paused or after a fall: everything fades out. */
  readonly playing: boolean;
  /** Open sky overhead. */
  readonly exposed: boolean;
  readonly eyeInWater: boolean;
  /** 0 at night to 1 in full day. */
  readonly daylight: number;
  /** Biome name as the HUD shows it. */
  readonly biome: string;
  /** Feet height. */
  readonly y: number;
  /** Height of the ground in the wayfarer's column. */
  readonly surface: number;
  /** 0 to 1: how much open water lies within a few blocks at about foot level. */
  readonly nearWater: number;
  /** 0 to 1: how hard it is raining or snowing. */
  readonly rain: number;
}

export interface AmbienceMix {
  /** Wind over open ground, stronger on heights, ice and dunes. */
  readonly wind: number;
  /** Night insects in the grass. */
  readonly night: number;
  /** The low drone of deep stone, with a drip now and then. */
  readonly deep: number;
  /** The muffled press of water over the ears. */
  readonly under: number;
  /** Water lapping at a bank. */
  readonly shore: number;
  /** Whether birds would call here: daylight, open sky, green country, no rain. */
  readonly birds: number;
  /** How ready the Reedmire's frogs are to speak: by night, and at any hour in the rain. */
  readonly frogs: number;
}

export const AMBIENCE_BEDS = ["wind", "night", "deep", "under", "shore"] as const;
export type AmbienceBed = (typeof AMBIENCE_BEDS)[number];

const SILENT: AmbienceMix = Object.freeze({ wind: 0, night: 0, deep: 0, under: 0, shore: 0, birds: 0, frogs: 0 });
const BARE = new Set(["Frostfield", "Highlands", "Dunes"]);
const GREEN = new Set(["Meadow", "Deepwood", "Amber Grove", "River", "Shore", "Reedmire"]);
const clamp = (value: number): number => Math.max(0, Math.min(1, value));

export function ambienceMix(context: AmbienceContext): AmbienceMix {
  if (!context.playing) return SILENT;
  if (context.eyeInWater) return Object.freeze({ ...SILENT, under: 1 });
  // The Gloam has no insects, no birds and no deep: only the wind between the isles, a little quieter under one of them.
  if (context.biome === "The Gloam") return Object.freeze({ ...SILENT, wind: clamp((context.exposed ? 0.6 : 0.4) + clamp((context.y - 80) / 40) * 0.25), shore: clamp(context.nearWater) });
  // Under a roof the outdoors is muffled; far enough under the ground it is gone and the stone hums instead.
  const depth = context.exposed ? 0 : clamp((context.surface - context.y - 4) / 10);
  const open = context.exposed ? 1 : 0.3 * (1 - depth);
  const height = clamp((context.y - 80) / 40) * 0.5;
  const wind = clamp(open * (0.35 + height + (BARE.has(context.biome) ? 0.25 : context.biome === "Ocean" || context.biome === "Shore" ? 0.15 : 0)));
  const insects = context.biome === "Frostfield" || context.biome === "Ocean" ? 0 : context.biome === "Dunes" || context.biome === "Highlands" ? 0.35 : 1;
  // Insects sing from the grass, so they fall away with height above it.
  const aloft = clamp((context.y - context.surface - 6) / 12);
  const night = clamp(open * (1 - context.daylight) * insects * (1 - context.rain * 0.8) * (1 - aloft));
  const birds = context.exposed && context.daylight > 0.6 && context.rain < 0.2 && GREEN.has(context.biome) ? 1 : 0;
  const frogs = context.biome === "Reedmire" && context.exposed ? clamp(Math.max(1 - context.daylight * 1.8, context.rain * 0.7) * (1 - aloft)) : 0;
  return Object.freeze({ wind, night, deep: depth, under: 0, shore: clamp(context.nearWater * open), birds, frogs });
}

export const MUSIC_PIECES = Object.freeze(["music.calm", "music.night", "music.deep", "music.gloam"] as const);
export type MusicPiece = (typeof MUSIC_PIECES)[number];

export interface MusicContext {
  /** The title screen keeps the day's piece whatever the hour behind it. */
  readonly title: boolean;
  readonly realm: string;
  /** 0 at night to 1 in full day. */
  readonly daylight: number;
  /** 0 at the surface or under a roof near it, to 1 well under the ground. */
  readonly depth: number;
}

/**
 * Which piece the moment calls for. The Gloam has its own; deep stone has its own; the open world has one for the
 * day and one for the night. Each change has slack in it — the piece now playing holds on through the dusk, the
 * dawn and the mouth of a cave — so standing on a threshold does not flick the music back and forth.
 */
export function musicFor(context: MusicContext, last: MusicPiece): MusicPiece {
  if (context.title) return "music.calm";
  if (context.realm === "gloam") return "music.gloam";
  if (context.depth >= 0.9 || (last === "music.deep" && context.depth > 0.4)) return "music.deep";
  if (context.daylight < 0.22) return "music.night";
  if (context.daylight > 0.4) return "music.calm";
  return last === "music.night" || last === "music.calm" ? last : context.daylight < 0.31 ? "music.night" : "music.calm";
}

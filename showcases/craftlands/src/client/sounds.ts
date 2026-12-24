/// <reference lib="dom" />
/**
 * Runtime-synthesised sound bank: every clip is generated sample by sample into an AudioBuffer at
 * boot from deterministic noise and simple oscillators, so no audio file is ever downloaded.
 */

export type SoundFamily = "stone" | "grass" | "gravel" | "sand" | "wood" | "cloth" | "glass" | "snow";
export const SOUND_FAMILIES: readonly SoundFamily[] = Object.freeze(["stone", "grass", "gravel", "sand", "wood", "cloth", "glass", "snow"]);

type Sample = (t: number, noise: number, i: number) => number;

interface ClipSpec { readonly id: string; readonly seconds: number; readonly sample: Sample; readonly gain?: number; /** Looping bed: its tail is folded into its head so the seam is silent. */ readonly loop?: boolean; }

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One-pole low-pass over white noise; `a` near 0 is muffled, near 1 is bright. */
function noiseSource(a: number, seed: number): (i: number) => number {
  const random = mulberry(seed);
  let y = 0;
  return () => { const x = random() * 2 - 1; y += a * (x - y); return y; };
}

const decay = (t: number, rate: number): number => Math.exp(-t * rate);
const attack = (t: number, seconds: number): number => Math.min(1, t / seconds);
const saw = (phase: number): number => 2 * (phase - Math.floor(phase + 0.5));
const square = (phase: number): number => (phase % 1 < 0.5 ? 1 : -1);

function noiseClip(id: string, seconds: number, a: number, rate: number, gain: number, seed: number, shape: (t: number, n: number) => number = (_t, n) => n): ClipSpec {
  const source = noiseSource(a, seed);
  return { id, seconds, gain, sample: (t) => shape(t, source(0)) * decay(t, rate) };
}

function digFamily(family: SoundFamily, seed: number): ClipSpec[] {
  const base = (prefix: string, seconds: number, gain: number, rateScale: number): ClipSpec => {
    switch (family) {
      case "stone": return noiseClip(`${prefix}.stone`, seconds, 0.16, 26 * rateScale, gain, seed);
      case "grass": return noiseClip(`${prefix}.grass`, seconds * 0.9, 0.34, 34 * rateScale, gain * 0.8, seed + 1);
      case "gravel": return noiseClip(`${prefix}.gravel`, seconds, 0.26, 24 * rateScale, gain, seed + 2, (t, n) => (Math.sin(t * 900) > -0.2 ? n : n * 0.2));
      case "sand": return noiseClip(`${prefix}.sand`, seconds, 0.42, 22 * rateScale, gain * 0.7, seed + 3);
      case "wood": { const source = noiseSource(0.1, seed + 4); return { id: `${prefix}.wood`, seconds, gain, sample: (t) => (Math.sin(t * 2 * Math.PI * 170) * 0.6 * decay(t, 40 * rateScale) + source(0) * 0.8 * decay(t, 30 * rateScale)) }; }
      case "cloth": return noiseClip(`${prefix}.cloth`, seconds * 0.8, 0.08, 30 * rateScale, gain * 0.8, seed + 5);
      case "glass": { const source = noiseSource(0.7, seed + 6); return { id: `${prefix}.glass`, seconds: seconds * 2, gain: gain * 0.7, sample: (t) => source(0) * decay(t, 18 * rateScale) + (Math.sin(t * 2 * Math.PI * 2100) + Math.sin(t * 2 * Math.PI * 3300) * 0.6) * 0.25 * decay(t, 12 * rateScale) }; }
      case "snow": return noiseClip(`${prefix}.snow`, seconds * 0.9, 0.3, 30 * rateScale, gain * 0.7, seed + 7);
    }
  };
  return [base("dig", 0.2, 0.55, 1), base("step", 0.1, 0.22, 1.6), base("hit", 0.11, 0.3, 1.5)];
}

function tone(id: string, seconds: number, gain: number, sample: Sample, loop = false): ClipSpec {
  return { id, seconds, gain, sample, loop };
}

/** One sliding whistle note from `from` to `to` hertz over `length` seconds; silent outside it. */
function chirp(local: number, from: number, to: number, length: number): number {
  if (local < 0 || local > length) return 0;
  return Math.sin(2 * Math.PI * (from * local + ((to - from) * local * local) / (2 * length))) * Math.sin((local / length) * Math.PI) ** 2;
}

const CLIPS: readonly ClipSpec[] = [
  // Rain bed: bright hiss over a softer patter, steady enough to loop.
  ((): ClipSpec => {
    const hiss = noiseSource(0.55, 9101);
    const body = noiseSource(0.12, 9102);
    const seconds = 4;
    return { id: "ambient.rain", seconds, gain: 0.5, loop: true, sample: (t, _noise, i) => (hiss(i) * 0.55 + body(i) * 1.6) * (0.82 + 0.18 * Math.sin((t / seconds) * Math.PI * 2 * 3)) };
  })(),
  // Wind: a low rush that swells and thins, with a thin whistle riding the gusts.
  ((): ClipSpec => {
    const low = noiseSource(0.035, 9201);
    const high = noiseSource(0.14, 9202);
    const seconds = 8;
    return { id: "ambient.wind", seconds, gain: 0.5, loop: true, sample: (t) => { const turn = (t / seconds) * Math.PI * 2; const swell = 0.55 + 0.3 * Math.sin(turn) + 0.15 * Math.sin(turn * 3 + 1.3); return (low(0) * 2.6 + high(0) * 0.45 * swell) * swell; } };
  })(),
  // Night: one insect trilling in short bursts, another buzzing lower and slower behind it.
  tone("ambient.night", 6, 0.14, (t) => {
    const a = t % 0.75;
    const trill = a < 0.28 ? Math.sin(((a % 0.07) / 0.07) * Math.PI) ** 2 : 0;
    const b = (t + 0.4) % 1.5;
    const buzz = b < 0.6 ? Math.sin((b / 0.6) * Math.PI) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 38 * t)) : 0;
    return Math.sin(2 * Math.PI * 4300 * t) * trill * 0.8 + Math.sin(2 * Math.PI * 2900 * t) * buzz * 0.35;
  }, true),
  // Deep stone: a slow low drone that beats against itself, and two drips falling somewhere out of sight.
  ((): ClipSpec => {
    const rumble = noiseSource(0.008, 9301);
    const seconds = 8;
    const drip = (local: number, from: number): number => (local < 0 || local > 0.25 ? 0 : Math.sin(2 * Math.PI * (from * local - from * 0.9 * local * local)) * decay(local, 26) * attack(local, 0.003));
    return { id: "ambient.deep", seconds, gain: 0.5, loop: true, sample: (t) => {
      const turn = (t / seconds) * Math.PI * 2; const local = t % seconds;
      return Math.sin(2 * Math.PI * 55 * t) * 0.3 * (0.6 + 0.4 * Math.sin(turn)) + Math.sin(2 * Math.PI * 110 * t) * 0.14 * (0.5 + 0.5 * Math.sin(turn * 2 + 1)) + Math.sin(2 * Math.PI * 165 * t) * 0.05 * (0.5 + 0.5 * Math.sin(turn * 3 + 2)) + rumble(0) * 5 + drip(local - 2.3, 1900) * 0.2 + drip(local - 5.9, 1500) * 0.14;
    } };
  })(),
  // Under water: a muffled press with bubbles rising past the ears.
  ((): ClipSpec => {
    const press = noiseSource(0.012, 9401);
    const seconds = 6;
    const bubble = (local: number, from: number): number => (local < 0 || local > 0.1 ? 0 : Math.sin(2 * Math.PI * (from * local + from * 6 * local * local)) * Math.sin((local / 0.1) * Math.PI) ** 2);
    return { id: "ambient.under", seconds, gain: 0.55, loop: true, sample: (t) => { const local = t % seconds; return press(0) * 5.5 * (0.8 + 0.2 * Math.sin((t / 3) * Math.PI * 2)) + (bubble(local - 0.7, 320) + bubble(local - 0.86, 410) + bubble(local - 3.1, 280) + bubble(local - 4.4, 360) + bubble(local - 4.52, 450)) * 0.16; } };
  })(),
  // Shore: water running up a bank and drawing back, twice a loop.
  ((): ClipSpec => {
    const wash = noiseSource(0.3, 9501);
    const body = noiseSource(0.05, 9502);
    return { id: "ambient.shore", seconds: 6, gain: 0.4, loop: true, sample: (t) => { const w = (t % 3) / 3; const run = w < 0.35 ? (w / 0.35) ** 2 : Math.exp(-(w - 0.35) * 5); return (wash(0) * 0.6 + body(0) * 1.4) * (0.12 + 0.88 * run); } };
  })(),
  // Birds: three short calls for daylight over green country.
  // Frogs of the Reedmire: a rasping croak, a pair of rising peeps, and a deep single knock.
  // Hummers at a skep: a thin, wavering drone.
  tone("hum", 0.9, 0.16, (t) => (saw(t * 212) * 0.5 + saw(t * 219) * 0.4 + Math.sin(2 * Math.PI * 430 * t) * 0.2) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 23 * t)) * attack(t, 0.15) * Math.min(1, (0.9 - t) / 0.25)),
  tone("frog.a", 0.34, 0.3, (t) => (saw(t * (150 - t * 60)) * 0.6 + Math.sin(2 * Math.PI * 300 * t) * 0.3) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 38 * t)) * attack(t, 0.02) * decay(t, 7)),
  tone("frog.b", 0.4, 0.22, (t) => chirp(t, 1500, 2100, 0.11) + chirp(t - 0.17, 1600, 2250, 0.13)),
  tone("frog.c", 0.22, 0.32, (t) => Math.sin(2 * Math.PI * (120 - t * 160) * t) * attack(t, 0.008) * decay(t, 16)),
  tone("bird.a", 0.45, 0.3, (t) => chirp(t, 3400, 2600, 0.09) + chirp(t - 0.14, 3300, 2500, 0.09) + chirp(t - 0.28, 3100, 2300, 0.1)),
  tone("bird.b", 0.6, 0.3, (t) => chirp(t, 2000, 2900, 0.18) + chirp(t - 0.22, 2900, 2650, 0.3)),
  tone("bird.c", 0.55, 0.26, (t) => { let sum = 0; for (let k = 0; k < 6; k += 1) sum += chirp(t - k * 0.08, 4200, 3600, 0.05); return sum; }),
  ...SOUND_FAMILIES.flatMap((family, index) => digFamily(family, 100 + index * 10)),
  tone("hurt", 0.32, 0.5, (t, n) => (saw(t * (230 - t * 200)) * 0.6 + n * 0.4) * decay(t, 9)),
  tone("death", 0.7, 0.5, (t, n) => (saw(t * (180 - t * 120)) * 0.6 + n * 0.5) * decay(t, 5)),
  tone("fall", 0.3, 0.6, (t, n) => n * decay(t, 14) + Math.sin(t * 2 * Math.PI * 70) * 0.5 * decay(t, 20)),
  // A shunt: a wooden thump with a short rasp of the shaft going out, and a softer clack coming back.
  tone("shunt.out", 0.32, 0.6, (t) => (Math.sin(2 * Math.PI * (95 - 180 * t) * t) * decay(t, 14) + Math.sin(2 * Math.PI * 310 * t) * 0.25 * decay(t, 30) + (Math.sin(t * 9173) * Math.sin(t * 3301)) * 0.3 * decay(t, 18)) * attack(t, 0.002)),
  tone("shunt.in", 0.26, 0.5, (t) => (Math.sin(2 * Math.PI * (70 + 120 * t) * t) * decay(t, 16) + Math.sin(2 * Math.PI * 240 * t) * 0.2 * decay(t, 34) + (Math.sin(t * 7919) * Math.sin(t * 2713)) * 0.2 * decay(t, 22)) * attack(t, 0.004)),
  // Chime voices, all on one low note (the A below middle C): the chime's tuning plays them faster.
  tone("chime.bell", 1.4, 0.4, (t) => (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 440 * t) * 0.45 + Math.sin(2 * Math.PI * 607 * t) * 0.25 * decay(t, 6) + Math.sin(2 * Math.PI * 1101 * t) * 0.12 * decay(t, 10)) * decay(t, 3.2) * attack(t, 0.004)),
  tone("chime.wood", 0.5, 0.5, (t) => (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 880 * t) * 0.3 * decay(t, 30)) * decay(t, 11) * attack(t, 0.003)),
  tone("chime.glass", 1.2, 0.3, (t) => (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 1320 * t) * 0.2) * decay(t, 4.5) * attack(t, 0.006)),
  tone("chime.soft", 0.7, 0.4, (t) => (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 330 * t) * 0.2) * decay(t, 7) * attack(t, 0.03)),
  tone("pop", 0.14, 0.4, (t) => Math.sin(2 * Math.PI * (500 * t + 1400 * t * t)) * decay(t, 18) * attack(t, 0.005)),
  tone("orb", 0.3, 0.28, (t) => (Math.sin(2 * Math.PI * 1568 * t) + Math.sin(2 * Math.PI * 2349 * t) * 0.5) * decay(t, 14) * attack(t, 0.004)),
  tone("levelup", 0.9, 0.3, (t) => { const notes = [880, 1108, 1318, 1760]; const index = Math.min(3, Math.floor(t / 0.16)); const local = t - index * 0.16; return Math.sin(2 * Math.PI * notes[index]! * t) * decay(local, 8) * (index === 3 ? decay(local, 3) : 1); }),
  tone("eat", 1.5, 0.45, (t, n) => { const local = t % 0.5; return local < 0.18 ? n * decay(local, 22) * attack(local, 0.01) : 0; }),
  tone("burp", 0.35, 0.35, (t, n) => (square(t * (90 + t * 60)) * 0.3 + n * 0.5) * decay(t, 8)),
  tone("click", 0.05, 0.35, (t, n) => n * decay(t, 90)),
  tone("splash", 0.45, 0.4, (t, n) => n * attack(t, 0.03) * decay(t, 9)),
  tone("explode", 1.3, 0.8, (t, n) => n * decay(t, 3) + Math.sin(2 * Math.PI * 55 * t) * 0.6 * decay(t, 7)),
  tone("swell", 1.5, 0.4, (t, n) => (Math.sin(2 * Math.PI * (140 + t * 260) * t) * 0.5 + n * 0.25) * attack(t, 0.2) * (0.4 + 0.6 * Math.min(1, t / 1.5))),
  tone("punch", 0.12, 0.45, (t, n) => n * decay(t, 40) + Math.sin(2 * Math.PI * 120 * t) * 0.6 * decay(t, 30)),
  // Creature voices: each is a short synthesised call with its own contour.
  tone("mob.snuffler", 0.3, 0.33, (t, n) => { const local = t % 0.1; return (n * 0.5 + square(t * 190) * 0.3) * decay(local, 30) * attack(local, 0.008); }),
  tone("mob.mossback", 0.8, 0.35, (t) => (Math.sin(2 * Math.PI * (88 + Math.sin(t * 9) * 5) * t) * 0.7 + saw(t * 44) * 0.2) * attack(t, 0.15) * decay(t, 2.5)),
  tone("mob.tuftram", 0.6, 0.32, (t) => saw(t * (210 - t * 60)) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 9)) * attack(t, 0.06) * decay(t, 3.5)),
  tone("mob.pipwing", 0.3, 0.3, (t) => { const local = t % 0.15; return Math.sin(2 * Math.PI * (1500 + local * 3800) * local) * decay(local, 22) * attack(local, 0.004); }),
  tone("mob.peddler", 0.34, 0.3, (t) => { const second = t > 0.16; const local = second ? t - 0.16 : t; return (Math.sin(2 * Math.PI * (second ? 196 : 165) * t) + 0.4 * Math.sin(2 * Math.PI * (second ? 392 : 330) * t)) * attack(local, 0.02) * decay(local, 14) * 0.6; }),
  tone("mob.driftling", 0.7, 0.26, (t) => (Math.sin(2 * Math.PI * (620 + Math.sin(t * 2 * Math.PI * 4) * 40) * t) + 0.3 * Math.sin(2 * Math.PI * 1240 * t)) * attack(t, 0.12) * decay(t, 3.2) * 0.6),
  // Thunder: a crack that falls away into a long uneven roll.
  tone("thunder", 3.6, 0.55, (t, n) => {
    const roll = Math.sin(2 * Math.PI * 41 * t + 3.2 * Math.sin(2 * Math.PI * 2.7 * t)) * 0.5 + Math.sin(2 * Math.PI * 63 * t + 2.1 * Math.sin(2 * Math.PI * 4.3 * t)) * 0.32 + Math.sin(2 * Math.PI * 97 * t + Math.sin(2 * Math.PI * 6.1 * t)) * 0.16;
    return (roll * (0.55 + 0.45 * Math.sin(2 * Math.PI * 5.3 * t + 1)) * decay(t, 1.05) + n * (0.7 * decay(t, 14) + 0.12 * decay(t, 2.2))) * attack(t, 0.006);
  }),
  // Daybreak: four glass bells climbing a fifth and an octave, the last left to ring.
  tone("daybreak", 4.6, 0.34, (t) => { let out = 0; const notes = [293.66, 440, 587.33, 880, 1174.66]; for (let index = 0; index < notes.length; index += 1) { const local = t - index * 0.42; if (local < 0) break; out += (Math.sin(2 * Math.PI * notes[index]! * local) + 0.22 * Math.sin(2 * Math.PI * notes[index]! * 3 * local) * decay(local, 5)) * decay(local, index === notes.length - 1 ? 0.9 : 1.6) * attack(local, 0.008) * 0.5; } return out; }),
  tone("mob.stiltwader", 0.5, 0.3, (t) => (chirp(t, 900, 620, 0.16) * 0.8 + chirp(t - 0.2, 1000, 560, 0.26)) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 55 * t))),
  tone("mob.paddleback", 0.6, 0.3, (t, n) => (Math.sin(2 * Math.PI * (150 - t * 60) * t) * 0.7 + Math.sin(2 * Math.PI * (305 - t * 110) * t) * 0.2 + n * 0.08) * attack(t, 0.06) * decay(t, 3.4)),
  tone("mob.squall", 0.55, 0.36, (t, n) => (saw(t * (980 - t * 900)) * 0.45 + Math.sin(2 * Math.PI * (1500 - t * 1500) * t) * 0.35 + n * 0.2) * attack(t, 0.015) * decay(t, 4.5)),
  tone("mob.finlet", 0.16, 0.22, (t, n) => (n * 0.5 * decay(t, 40) + Math.sin(2 * Math.PI * (620 - t * 1400) * t) * 0.4 * decay(t, 18)) * attack(t, 0.004)),
  // Stonewake: stone grinding on stone, far down in the chest.
  tone("mob.stonewake", 1.2, 0.5, (t, n) => (Math.sin(2 * Math.PI * (46 + Math.sin(t * 2 * Math.PI * 1.5) * 5) * t) * 0.7 + saw(t * 61) * 0.18 + n * 0.25 * (0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 9))) * attack(t, 0.15) * decay(t, 1.8)),
  // Its fists landing: a deep thud with the ground rattling after it.
  tone("slam", 0.9, 0.8, (t, n) => Math.sin(2 * Math.PI * (70 - t * 40) * t) * 0.9 * decay(t, 6) + n * 0.7 * decay(t, 9) + n * 0.2 * decay(t, 2.5) * (Math.sin(t * 2 * Math.PI * 22) > 0 ? 1 : 0.3)),
  tone("mob.gloomkin", 0.9, 0.4, (t, n) => (Math.sin(2 * Math.PI * (70 + Math.sin(t * 2 * Math.PI * 3) * 8) * t) * 0.6 + saw(t * 141) * 0.2 + n * 0.12) * attack(t, 0.2) * decay(t, 2.4)),
  tone("mob.thornback", 0.5, 0.3, (t, n) => { const local = t % 0.055; return (local < 0.012 ? n * decay(local, 160) : 0) + Math.sin(2 * Math.PI * 320 * t) * 0.15 * decay(t, 8); }),
  tone("mob.sporecap", 0.35, 0.3, (t, n) => (n * 0.6 + Math.sin(2 * Math.PI * (420 - t * 500) * t) * 0.4) * decay(t, 9) * attack(t, 0.02)),
];

export interface SoundBank { readonly ids: readonly string[]; readonly buffers: ReadonlyMap<string, AudioBuffer>; }

/** A gentle 48-second pentatonic piano-like loop for the title screen and the open world. */
export function synthesiseMusic(context: AudioContext, seed = 5): AudioBuffer {
  const sampleRate = context.sampleRate;
  const seconds = 48;
  const buffer = context.createBuffer(2, seconds * sampleRate, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const random = mulberry(seed);
  const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
  let t = 0.5;
  while (t < seconds - 4) {
    const note = scale[Math.floor(random() * scale.length)]!;
    const chord = random() < 0.35;
    const length = 2 + random() * 3;
    const pan = random() * 0.6 - 0.3;
    const notes = chord ? [note, note * 1.5, note * 2] : [note];
    for (const frequency of notes) {
      const start = Math.floor(t * sampleRate);
      const end = Math.min(buffer.length, Math.floor((t + length) * sampleRate));
      for (let i = start; i < end; i += 1) {
        const local = (i - start) / sampleRate;
        const envelope = Math.min(1, local / 0.02) * Math.exp(-local * 1.1);
        const sample = (Math.sin(2 * Math.PI * frequency * local) + 0.35 * Math.sin(4 * Math.PI * frequency * local) + 0.12 * Math.sin(6 * Math.PI * frequency * local)) * envelope * 0.12 / notes.length;
        left[i] = (left[i] ?? 0) + sample * (1 - pan);
        right[i] = (right[i] ?? 0) + sample * (1 + pan);
      }
    }
    t += 1.2 + random() * 2.4;
  }
  return buffer;
}

/**
 * The Gloam's music: slow glass bells in a low minor mode over a drone that swells and ebbs, with a long way
 * between one note and the next. It fades to nothing at both ends so the loop has no seam.
 */
export function synthesiseGloamMusic(context: AudioContext, seed = 23): AudioBuffer {
  const sampleRate = context.sampleRate;
  const seconds = 64;
  const buffer = context.createBuffer(2, seconds * sampleRate, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const random = mulberry(seed);
  // D, F, G, A, C over two octaves, with the E above for the odd lift.
  const scale = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0];
  for (let i = 0; i < buffer.length; i += 1) {
    const t = i / sampleRate;
    const edge = Math.min(1, t / 6, (seconds - t) / 6);
    const swell = 0.6 + 0.4 * Math.sin(2 * Math.PI * t / 16);
    const drone = (Math.sin(2 * Math.PI * 73.42 * t) + 0.6 * Math.sin(2 * Math.PI * 110.0 * t + Math.sin(2 * Math.PI * t / 9) * 0.6) + 0.25 * Math.sin(2 * Math.PI * 146.83 * t)) * 0.03 * edge * swell;
    left[i] = drone;
    right[i] = drone;
  }
  let t = 2;
  while (t < seconds - 9) {
    const note = scale[Math.floor(random() * scale.length)]!;
    const pair = random() < 0.3;
    const pan = random() * 1.2 - 0.6;
    const notes = pair ? [note, note * 1.5] : [note];
    notes.forEach((frequency, voice) => {
      const start = Math.floor((t + voice * 0.35) * sampleRate);
      const end = Math.min(buffer.length, start + Math.floor(8 * sampleRate));
      for (let i = start; i < end; i += 1) {
        const local = (i - start) / sampleRate;
        const envelope = Math.min(1, local / 0.008) * Math.exp(-local * 0.55);
        // A bell rather than a string: the upper partials sit off the harmonic series and die sooner than the note.
        const sample = (Math.sin(2 * Math.PI * frequency * local) + 0.4 * Math.sin(2 * Math.PI * frequency * 2.76 * local) * Math.exp(-local * 1.6) + 0.18 * Math.sin(2 * Math.PI * frequency * 5.4 * local) * Math.exp(-local * 3.2)) * envelope * 0.085 / notes.length;
        left[i] = (left[i] ?? 0) + sample * (1 - pan * 0.5);
        right[i] = (right[i] ?? 0) + sample * (1 + pan * 0.5);
      }
    });
    t += 2.6 + random() * 4.2;
  }
  return buffer;
}

/** Renders every clip into an AudioBuffer of the given context. */
/**
 * The night's music: a slow nocturne in a low minor pentatonic. Soft felt-hammered notes, some answered a third
 * or so up a moment later, over a pad that leans from one open fifth to another and back.
 */
export function synthesiseNightMusic(context: AudioContext, seed = 61): AudioBuffer {
  const sampleRate = context.sampleRate;
  const seconds = 56;
  const buffer = context.createBuffer(2, seconds * sampleRate, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const random = mulberry(seed);
  // A, C, D, E, G over two octaves, from the A two below middle C.
  const scale = [110.0, 130.81, 146.83, 164.81, 196.0, 220.0, 261.63, 293.66, 329.63];
  for (let i = 0; i < buffer.length; i += 1) {
    const t = i / sampleRate;
    const edge = Math.min(1, t / 5, (seconds - t) / 5);
    // The pad leans from A and E to F and C and back, twice in the piece.
    const lean = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / 28);
    const home = Math.sin(2 * Math.PI * 110.0 * t) + 0.7 * Math.sin(2 * Math.PI * 164.81 * t);
    const away = Math.sin(2 * Math.PI * 87.31 * t) + 0.7 * Math.sin(2 * Math.PI * 130.81 * t);
    const pad = (home * (1 - lean) + away * lean) * 0.022 * edge * (0.8 + 0.2 * Math.sin(2 * Math.PI * t / 7));
    left[i] = pad;
    right[i] = pad;
  }
  let t = 3;
  while (t < seconds - 9) {
    const index = Math.floor(random() * scale.length);
    const answered = random() < 0.45;
    const wait = 0.9 + random() * 0.4;
    const pan = random() * 0.8 - 0.4;
    const notes = answered ? [scale[index]!, scale[Math.min(scale.length - 1, index + 2)]!] : [scale[index]!];
    notes.forEach((frequency, voice) => {
      const start = Math.floor((t + voice * wait) * sampleRate);
      const end = Math.min(buffer.length, start + Math.floor(7 * sampleRate));
      const side = voice === 0 ? pan : -pan;
      for (let i = start; i < end; i += 1) {
        const local = (i - start) / sampleRate;
        // Felt on the hammer: the note comes up over a twentieth of a second rather than at once, and its overtones go first.
        const envelope = Math.min(1, local / 0.05) * Math.exp(-local * 0.7) * Math.min(1, (end - i) / (0.05 * sampleRate));
        const sample = (Math.sin(2 * Math.PI * frequency * local) + 0.22 * Math.sin(4 * Math.PI * frequency * local) * Math.exp(-local * 2) + 0.06 * Math.sin(6 * Math.PI * frequency * local) * Math.exp(-local * 4)) * envelope * (voice === 0 ? 0.1 : 0.07);
        left[i] = (left[i] ?? 0) + sample * (1 - side);
        right[i] = (right[i] ?? 0) + sample * (1 + side);
      }
    });
    t += 2.8 + random() * 3.6;
  }
  return buffer;
}

/**
 * The music of deep stone: two low bowed tones a fifth apart, each beating slowly against a neighbour, and now
 * and then a high note struck somewhere far off and thrown back twice by the rock.
 */
export function synthesiseDeepMusic(context: AudioContext, seed = 97): AudioBuffer {
  const sampleRate = context.sampleRate;
  const seconds = 60;
  const buffer = context.createBuffer(2, seconds * sampleRate, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const random = mulberry(seed);
  for (let i = 0; i < buffer.length; i += 1) {
    const t = i / sampleRate;
    const edge = Math.min(1, t / 6, (seconds - t) / 6);
    const low = Math.sin(2 * Math.PI * 82.41 * t) + Math.sin(2 * Math.PI * 82.83 * t);
    const fifth = Math.sin(2 * Math.PI * 123.47 * t) + Math.sin(2 * Math.PI * 124.02 * t);
    const bowed = (low + 0.6 * fifth) * 0.023 * edge * (0.65 + 0.35 * Math.sin(2 * Math.PI * t / 20));
    left[i] = bowed;
    right[i] = bowed;
  }
  // E, G, A, B, D, E: the notes over the drone that do not quarrel with it.
  const scale = [329.63, 392.0, 440.0, 493.88, 587.33, 659.25];
  let t = 5;
  while (t < seconds - 13) {
    const frequency = scale[Math.floor(random() * scale.length)]!;
    const pan = random() < 0.5 ? -0.5 : 0.5;
    // The note, then the rock's two answers: later, fainter, duller, and from the other side.
    [[0, 1, pan], [0.42, 0.42, -pan], [0.84, 0.18, pan * 0.4]].forEach(([delay, gain, side], echo) => {
      const start = Math.floor((t + delay!) * sampleRate);
      const end = Math.min(buffer.length, start + Math.floor(9 * sampleRate));
      for (let i = start; i < end; i += 1) {
        const local = (i - start) / sampleRate;
        const envelope = Math.min(1, local / 0.006) * Math.exp(-local * 0.5) * Math.min(1, (end - i) / (0.05 * sampleRate));
        const sample = (Math.sin(2 * Math.PI * frequency * local) + (echo === 0 ? 0.3 : 0.1) * Math.sin(2 * Math.PI * frequency * 3.01 * local) * Math.exp(-local * 2.4)) * envelope * 0.066 * gain!;
        left[i] = (left[i] ?? 0) + sample * (1 - side!);
        right[i] = (right[i] ?? 0) + sample * (1 + side!);
      }
    });
    t += 6 + random() * 7;
  }
  return buffer;
}

export function synthesiseSoundBank(context: AudioContext): SoundBank {
  const sampleRate = context.sampleRate;
  const buffers = new Map<string, AudioBuffer>();
  CLIPS.forEach((clip, index) => {
    const length = Math.max(1, Math.floor(clip.seconds * sampleRate));
    const buffer = context.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    const noise = noiseSource(0.9, 900 + index);
    const gain = clip.gain ?? 0.5;
    if (clip.loop === true) {
      // Render a little past the end and fold that tail into the head, so the last sample runs straight into the first.
      const fold = Math.min(length, Math.floor(sampleRate * 0.25));
      const raw = new Float32Array(length + fold);
      for (let i = 0; i < raw.length; i += 1) raw[i] = Math.max(-1, Math.min(1, clip.sample(i / sampleRate, noise(i), i) * gain));
      for (let i = 0; i < length; i += 1) data[i] = i < fold ? raw[i]! * (i / fold) + raw[length + i]! * (1 - i / fold) : raw[i]!;
    } else for (let i = 0; i < length; i += 1) {
      const t = i / sampleRate;
      const release = Math.min(1, (length - i) / (sampleRate * 0.01));
      data[i] = Math.max(-1, Math.min(1, clip.sample(t, noise(i), i) * gain)) * release;
    }
    buffers.set(clip.id, buffer);
  });
  return Object.freeze({ ids: Object.freeze(CLIPS.map((clip) => clip.id)), buffers });
}

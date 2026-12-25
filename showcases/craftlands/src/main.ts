/// <reference lib="dom" />
import { createAudioRuntime, createSilentAudioDriver, createWebAudioDriver, type AudioRuntime } from "@three-game-kit/client/audio";
import { createDomHudAdapter, type HudAdapter } from "@three-game-kit/client/gameplay";
import { createBrowserStorageSaveAdapter } from "@three-game-kit/client/genre";
import type { HudState } from "@three-game-kit/shared/gameplay";
import { createInMemorySaveAdapter, type SaveAdapter } from "@three-game-kit/shared/genre";
import { createIconPainter, type IconPainter } from "./client/icons.js";
import { synthesiseDeepMusic, synthesiseGloamMusic, synthesiseMusic, synthesiseNightMusic, synthesiseSoundBank } from "./client/sounds.js";
import { type GamepadControls, installGamepadControls } from "./client/gamepad.js";
import { EFFECTS, tonicEffect, type EffectKind } from "./shared/tonics.js";
import { SIGN_LINES, SIGN_LINE_LENGTH } from "./shared/signs.js";
import { BLANK_HANGING, HANGING_PAINTS, HANGING_SIZE } from "./shared/hangings.js";
import { BIOME, GLOAM_Z, SEA_LEVEL, realmAt } from "./shared/terrain.js";
import { CHART_SCALES } from "./shared/charting.js";
import { SHEET_HEIGHT, SHEET_WIDTH, createSheet, type Sheet, type SheetLand } from "./client/sheet.js";
import { AMBIENCE_BEDS, type AmbienceBed, type AmbienceMix, type MusicPiece, ambienceMix, musicFor } from "./client/ambience.js";
import { detectTouchDevice, installTouchControls, type TouchControls } from "./client/touch.js";
import { blockById, blockByKey } from "./shared/blocks.js";
import { SKYLINE_CELLS, SKYLINE_STRIDE } from "./shared/world.js";
import { MOB_DEFINITIONS, MOB_NOTES, type MobKind } from "./shared/mobs.js";
import { MOB_TILE } from "./shared/mob-tiles.js";
import { createCraftlandsRenderer, type CraftlandsRenderer, type CraftlandsRendererInspection } from "./client/renderer.js";
import { CHIME_NOTES, MILESTONES, createCraftlandsGame, type CraftlandsGame, type CraftlandsLeakInspection, type CraftlandsRuntimeInspection, type CraftlandsSaveInspection, type CraftlandsWorldInspection, type SlotContainer } from "./game.js";
import { GRADE_NAMES, gradeOf, wearOf, type SlotValue } from "./shared/inventory.js";
import type { Structure, StructureKind } from "./shared/structures.js";
import { ARMOR_SLOT_NAMES, CREATIVE_ITEMS, armorOf, itemByKey } from "./shared/items.js";
import { RECIPES, planRecipe, recipeLayout, type RecipeCell } from "./shared/recipes.js";
import { DAY_TICKS, SAVE_SLOT, SAVE_VERSION, TUNING, bearingOf, formatClock, type Action, type CraftlandsEvent, type CraftlandsSnapshot, type GameMode, type DayNote, type HeldInput, type Place, type Scenario } from "./shared/state.js";

type HostMode = "normal" | "test";
interface HostError { readonly source: string; readonly message: string; }

export interface CraftlandsHandle {
  readonly ready: boolean;
  readonly screenshotReady: boolean;
  readonly mode: HostMode;
  readonly status: string;
  start(): void;
  continueWorld(): void;
  dispose(): void;
  setMove(x: number, z: number): void;
  setLook(yaw: number, pitch: number): void;
  look(deltaYaw: number, deltaPitch: number): void;
  setHeld(patch: Partial<HeldInput>): void;
  press(action: Action): void;
  clickSlot(container: SlotContainer, index: number, button?: "left" | "right", shift?: boolean): void;
  fillRecipe(index: number, all?: boolean): boolean;
  beltSwap(container: SlotContainer, index: number, belt: number): boolean;
  gatherStack(index: number): boolean;
  writeSign(text: string, mark?: boolean): boolean;
  /** Sets down a picture (256 hex digits, row by row) on the hanging the easel has open; false if it is refused. */
  paintHanging(cells: string): boolean;
  trade(index: number, all?: boolean): boolean;
  /** Puts the pack proper, or the open chest, in order. */
  tidy(container?: "inventory" | "chest"): boolean;
  /** Puts away into the open chest what it already keeps a kind of. */
  stow(): boolean;
  /** Makes a place (a `Place` id) the heading, or gives it up with null. */
  setHeading(id: string | null): boolean;
  /** The chart unrolled: whether it is open and a chart is carried, its scale and centre, chunks walked and drawn, and the marks on it. */
  inspectChart(): Readonly<{ open: boolean; carried: boolean; scale: number; centre: readonly [number, number]; walked: number; drawn: number; marks: readonly Readonly<{ id: string; name: string; kind: string; left: number; top: number }>[] }>;
  /** Hands the open peddler's hamlet what it asks for. */
  answerAsk(): boolean;
  command(text: string): void;
  give(key: string, count: number, damage?: number): void;
  setMode(mode: GameMode): void;
  setOption(key: "distance" | "fov" | "sensitivity" | "volume" | "shadows" | "music" | "invert" | "bob" | "far" | "clouds" | "hop", value: number): void;
  /** What the options stand at, and the level the music is being played at (0 to 1). */
  inspectOptions(): Readonly<Record<string, number>>;
  /** Holds or lets go the squint (the C key), for tests. */
  squint(on: boolean): void;
  advance(seconds: number): number;
  loadScenario(id: Scenario): void;
  setTimeOfDay(fraction: number): void;
  snapshot(): CraftlandsSnapshot;
  events(): readonly CraftlandsEvent[];
  errors(): readonly HostError[];
  inspectRuntime(): CraftlandsRuntimeInspection | null;
  inspectRenderer(): CraftlandsRendererInspection | null;
  inspectWorld(): CraftlandsWorldInspection | null;
  nearestLandmark(kind?: StructureKind): Structure | null;
  blockAt(x: number, y: number, z: number): string;
  skylineAt(x: number, z: number): Readonly<{ ground: number; groundKey: string; top: number; topKey: string; beacon: number }> | null;
  inspectSave(): CraftlandsSaveInspection | null;
  /** The ambient mix wanted for where the wayfarer stands: a level from 0 to 1 for each looping bed. */
  inspectAmbience(): AmbienceMix | null;
  /** The piece of music the moment calls for. */
  inspectMusic(): MusicPiece | null;
  /** The journal's places: landmarks found and those a note has told of. */
  inspectPlaces(): readonly Place[];
  /** The way a new world's wayfarer is turned to face from a spot: toward the lowest-lying ground of eight ways. */
  openFacing(x: number, z: number): number;
  /** The chronicle: what was worth telling of the journey, and the day of each, oldest first. */
  inspectChronicle(): readonly DayNote[];
  /** The postcard F2 would keep, described: its file name, its caption, its size and how many bytes of PNG it is. */
  postcard(): Promise<Readonly<{ name: string; caption: string; width: number; height: number; bytes: number }> | null>;
  /** The open world's save as the text of the file "Keep a Copy" writes; null where nothing is saved. */
  exportWorld(): string | null;
  /** Puts such a text in the open world's place (the page must be loaded again to open it); says why not when it cannot. */
  importWorld(text: string, replace?: boolean): Readonly<{ ok: boolean; message: string }>;
  inspectGamepad(): ReturnType<GamepadControls["inspect"]> | null;
  inspectInventory(): Readonly<Record<string, number>> | null;
  inspectLeaks(): Readonly<{ hostListeners: number; rafActive: boolean; pointerLocked: boolean; hostDisposed: boolean; game: CraftlandsLeakInspection | null }>;
  inspectTouch(): Readonly<{ enabled: boolean; moveTouch: boolean; lookTouch: boolean; holding: string | null; sneaking: boolean; squinting: boolean }>;
}

declare global { interface Window { __CRAFTLANDS__?: CraftlandsHandle; } }

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) throw new Error(`Craftlands host: missing ${selector}`);
  return element;
}

const canvas = requireElement<HTMLCanvasElement>("#game-canvas");
const hud = requireElement<HTMLElement>("#hud");
const statusElement = requireElement<HTMLElement>("#status");
const params = new URLSearchParams(location.search);
const mode: HostMode = params.get("test") === "1" ? "test" : "normal";
document.body.dataset["mode"] = mode;
/** Touch UI: on by default for coarse pointers, forced with `?touch=1`, off with `?touch=0`. */
const touchMode = params.get("touch") === "1" || (params.get("touch") !== "0" && detectTouchDevice());
document.body.classList.toggle("is-touch", touchMode);
let touchControls: TouchControls | null = null;
let padControls: GamepadControls | null = null;
const seedParam = Number(params.get("seed"));
/**
 * Three worlds are kept side by side, each under its own storage prefix; the first is where a world saved
 * before there were three lives. Which one is open is a matter for the address (`?world=2`), remembered between visits.
 */
const WORLD_COUNT = 3;
const WORLD_KEY = "craftlands:world";
const worldPrefix = (index: number): string => (index === 1 ? "craftlands:" : `craftlands:w${index}:`);
/** Saves go to browser storage in normal play, and in a test that asks for it; otherwise a test keeps them in memory. */
const storedSaves = mode === "normal" || params.get("store") === "local";
const currentWorld = ((): number => {
  const asked = Number(params.get("world"));
  if (Number.isInteger(asked) && asked >= 1 && asked <= WORLD_COUNT) { try { if (storedSaves) localStorage.setItem(WORLD_KEY, String(asked)); } catch { /* private mode */ } return asked; }
  try { const kept = Number(storedSaves ? localStorage.getItem(WORLD_KEY) : null); if (Number.isInteger(kept) && kept >= 1 && kept <= WORLD_COUNT) return kept; } catch { /* private mode */ }
  return 1;
})();
/** What a world's save says of itself without opening it: the day it has reached and its seed; null for an empty place. */
function peekWorld(index: number): Readonly<{ day: number; seed: number }> | null {
  if (!storedSaves) return null;
  try {
    const raw = localStorage.getItem(`${worldPrefix(index)}${SAVE_SLOT}`);
    if (raw === null) return null;
    const data = (JSON.parse(raw) as { data?: { seed?: unknown; playTicks?: unknown } }).data;
    if (data === undefined || typeof data.seed !== "number") return null;
    return Object.freeze({ day: Math.floor((typeof data.playTicks === "number" ? data.playTicks : 0) / DAY_TICKS) + 1, seed: data.seed });
  } catch { return null; }
}

// --- Postcards: the view, without hand or HUD, on a card that says where and when it was ---

const CARD_PAPER = "#f6efe0";
const CARD_INK = "#2b3a3d";
type Postcard = Readonly<{ name: string; caption: string; width: number; height: number; blob: Blob }>;
let cardBusy = false;

/** Takes the view and sets it on a card: a cream border, and under the picture the place, the day and hour, and the seed. */
async function postcard(): Promise<Postcard | null> {
  if (game === null || renderer === null || cardBusy) return null;
  const snapshot = game.snapshot();
  if (snapshot.phase === "title") return null;
  cardBusy = true;
  try {
    const shot = await renderer.capture();
    if (shot === null) return null;
    const picture = await createImageBitmap(shot);
    const border = Math.max(8, Math.round(picture.width * 0.022));
    const foot = Math.max(28, Math.round(picture.width * 0.052));
    const card = document.createElement("canvas");
    card.width = picture.width + border * 2;
    card.height = picture.height + border + foot;
    const pen = card.getContext("2d");
    if (pen === null) return null;
    pen.fillStyle = CARD_PAPER;
    pen.fillRect(0, 0, card.width, card.height);
    pen.drawImage(picture, border, border);
    const tall = picture.height;
    picture.close();
    const place = snapshot.biome;
    const when = `day ${snapshot.day}, ${formatClock(snapshot.timeOfDay)}`;
    const caption = `${place} · ${when} · seed ${snapshot.seed}`;
    const family = getComputedStyle(document.body).fontFamily;
    const size = Math.round(foot * 0.36);
    const line = tall + border + foot / 2;
    pen.fillStyle = CARD_INK;
    pen.textBaseline = "middle";
    pen.font = `800 ${Math.round(size * 1.15)}px ${family}`;
    pen.fillText("Craftlands", border, line);
    const mark = pen.measureText("Craftlands").width;
    pen.font = `500 ${size}px ${family}`;
    pen.fillText(`${place} · ${when}`, border + mark + size, line);
    pen.textAlign = "right";
    pen.globalAlpha = 0.7;
    pen.fillText(`seed ${snapshot.seed}`, card.width - border, line);
    const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, "image/png"));
    if (blob === null) return null;
    const slug = place.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "somewhere";
    return Object.freeze({ name: `craftlands-day-${snapshot.day}-${slug}.png`, caption, width: card.width, height: card.height, blob });
  } finally { cardBusy = false; }
}

/** F2: a shutter's blink and click, and the card goes to the downloads. */
async function keepPostcard(): Promise<void> {
  const card = await postcard();
  if (card === null) return;
  playSound("click", 0.6, 0.7);
  const shutter = document.querySelector<HTMLElement>("#shutter");
  if (shutter !== null) { shutter.hidden = false; shutter.classList.remove("blink"); void shutter.offsetWidth; shutter.classList.add("blink"); }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(card.blob);
  link.download = card.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// --- Kept copies: a world leaves the browser as a file, and comes back from one ---

const COPY_MARK = "craftlands";
/** Browser storage holds about five million characters to an origin: nothing longer than this can be a world. */
const COPY_LIMIT = 6_000_000;
type CopyReading = Readonly<{ ok: true; raw: string; day: number; seed: number }> | Readonly<{ ok: false; message: string }>;

/** The open world's save as the text of a file to keep; null where nothing is saved or nothing is stored. */
function worldCopy(): string | null {
  if (!storedSaves) return null;
  try {
    const raw = localStorage.getItem(`${worldPrefix(currentWorld)}${SAVE_SLOT}`);
    if (raw === null) return null;
    const kept = JSON.parse(raw) as { schemaVersion?: unknown; data?: unknown };
    return JSON.stringify({ game: COPY_MARK, schemaVersion: kept.schemaVersion, data: kept.data });
  } catch { return null; }
}

/** Reads a kept copy: what it would put in storage and what it says of itself, or why it cannot be a world. */
function readCopy(text: string): CopyReading {
  const not = (message: string): CopyReading => Object.freeze({ ok: false, message });
  if (text.length > COPY_LIMIT) return not("That file is too large to be a world");
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return not("That file is not a Craftlands world"); }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return not("That file is not a Craftlands world");
  const copy = parsed as { game?: unknown; schemaVersion?: unknown; data?: unknown };
  if (copy.game !== COPY_MARK || typeof copy.schemaVersion !== "number" || !Number.isSafeInteger(copy.schemaVersion) || copy.schemaVersion < 1) return not("That file is not a Craftlands world");
  if (copy.schemaVersion > SAVE_VERSION) return not("That world was kept by a newer Craftlands than this one");
  if (typeof copy.data !== "object" || copy.data === null || Array.isArray(copy.data)) return not("That file is not a Craftlands world");
  const data = copy.data as { seed?: unknown; playTicks?: unknown };
  if (typeof data.seed !== "number" || !Number.isSafeInteger(data.seed) || data.seed <= 0) return not("That file is not a Craftlands world");
  const ticks = typeof data.playTicks === "number" && Number.isFinite(data.playTicks) && data.playTicks > 0 ? data.playTicks : 0;
  return Object.freeze({ ok: true, raw: JSON.stringify({ schemaVersion: copy.schemaVersion, data: copy.data }), day: Math.floor(ticks / DAY_TICKS) + 1, seed: data.seed });
}

/** Puts a kept copy in the open world's place; one already there is only written over when that is asked for. */
function bringIn(text: string, replace: boolean): Readonly<{ ok: boolean; message: string }> {
  if (!storedSaves) return Object.freeze({ ok: false, message: "This page keeps nothing between visits" });
  const reading = readCopy(text);
  if (!reading.ok) return reading;
  try {
    const key = `${worldPrefix(currentWorld)}${SAVE_SLOT}`;
    if (!replace && localStorage.getItem(key) !== null) return Object.freeze({ ok: false, message: `World ${currentWorld} already holds a world` });
    localStorage.setItem(key, reading.raw);
  } catch { return Object.freeze({ ok: false, message: "The browser would not store it" }); }
  return Object.freeze({ ok: true, message: `day ${reading.day}, seed ${reading.seed}` });
}

const distanceParam = Number(params.get("distance"));
const hostErrors: HostError[] = [];
const held = new Set<string>();
const removers: Array<() => void> = [];
/** Blocks along each side of the wayfinder's chart. */
const CHART_SIZE = 96;
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const GAME_KEYS = new Set(["KeyJ", "KeyM", "KeyC", "KeyV", "KeyR", "KeyG", ...MOVE_KEYS, "Space", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "KeyQ", "KeyE", "KeyF", "KeyT", "Slash", "Escape", "Enter", "F1", "F2", "F3", "F5"]);
let game: CraftlandsGame | null = null;
let renderer: CraftlandsRenderer | null = null;
let icons: IconPainter | null = null;
let raf: number | null = null;
let disposed = false;
let lastTime = 0;
let lastForwardTap = -1000;
let mouseX = 0;
/** The pack, chest or stores slot the pointer is over, for number-key swaps. */
let hoverSlot: HTMLElement | null = null;
let mouseY = 0;
/** Intentional pointer-lock exits (inventory, chat) must not read as the user pressing Esc. */
let suppressPauseUntil = 0;
/** The screen the HUD last saw open, to tell a panel opening from one that is merely still open. */
let screenSeen = "none";

function statusLine(snapshot: CraftlandsSnapshot): string {
  if (snapshot.phase === "title") return "Craftlands · choose New World, then click the world to look around";
  if (snapshot.phase === "dead") return "The wilds claimed you";
  const p = snapshot.player.position;
  const sky = snapshot.weather.mist > 0.5 ? " · mist" : snapshot.weather.rain < 0.5 || snapshot.weather.dry ? "" : snapshot.weather.snowing ? " · snow" : " · rain";
  // In the Gloam the count runs from the place that answers to the waking world's middle, so the two realms read alike.
  return `${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z) - (snapshot.realm === "gloam" ? GLOAM_Z : 0)} · ${snapshot.target?.blockName ?? "—"} · ${snapshot.biome} · day ${snapshot.day}${sky}`;
}

// --- HUD adapter ----------------------------------------------------------------------

function slotElement(container: SlotContainer, index: number, extraClass = ""): HTMLElement {
  const element = document.createElement("div");
  element.className = `slot ${extraClass}`.trim();
  element.dataset["container"] = container;
  element.dataset["index"] = String(index);
  const count = document.createElement("span");
  element.append(count);
  return element;
}

function paintSlot(element: HTMLElement, value: SlotValue): void {
  let count = element.querySelector("span");
  if (count === null) { count = document.createElement("span"); element.append(count); }
  if (value === null || icons === null) { element.style.backgroundImage = ""; count.textContent = ""; element.querySelector(".durability")?.remove(); element.dataset["key"] = ""; delete element.dataset["grade"]; return; }
  const url = icons.icon(value.key);
  const image = `url("${url}")`;
  if (element.style.backgroundImage !== image) element.style.backgroundImage = image;
  count.textContent = value.count > 1 ? String(value.count) : "";
  element.dataset["key"] = value.key;
  const tool = itemByKey(value.key)?.tool ?? null;
  let bar = element.querySelector<HTMLElement>(".durability");
  const grade = tool === null ? 0 : gradeOf(value.damage);
  if (grade > 0) element.dataset["grade"] = String(grade); else delete element.dataset["grade"];
  if (tool !== null && wearOf(value.damage) > 0) {
    if (bar === null) { bar = document.createElement("div"); bar.className = "durability"; bar.append(document.createElement("i")); element.append(bar); }
    const fraction = 1 - wearOf(value.damage) / tool.durability;
    const fill = bar.querySelector<HTMLElement>("i")!;
    fill.style.width = `${Math.round(fraction * 100)}%`;
    fill.style.background = fraction > 0.5 ? "#9bd05a" : fraction > 0.25 ? "#e8a33a" : "#ec6a52";
  } else bar?.remove();
}

function createCraftlandsHudAdapter(root: HTMLElement, onAction: (action: string) => void): HudAdapter {
  const dom = createDomHudAdapter(root, { onAction });
  const healthFill = requireElement<HTMLElement>("#health-fill");
  const armorChip = requireElement<HTMLElement>("#armor-chip");
  const foodFill = requireElement<HTMLElement>("#food-fill");
  const breathFill = requireElement<HTMLElement>("#breath-fill");
  const vitals = [requireElement<HTMLElement>("#vital-health"), requireElement<HTMLElement>("#vital-food")];
  const breath = requireElement<HTMLElement>("#vital-breath");
  const loreFill = requireElement<HTMLElement>("#lore-fill");
  const loreLevel = requireElement<HTMLElement>("#lore-level");
  const hotbar = requireElement<HTMLElement>("#hotbar");
  const itemName = requireElement<HTMLElement>("#item-name");
  const debug = requireElement<HTMLElement>("#debug");
  const chatLog = requireElement<HTMLElement>("#chat-log");
  const chatForm = requireElement<HTMLFormElement>("#chat-form");
  const chatInput = requireElement<HTMLInputElement>("#chat-input");
  const saved = requireElement<HTMLElement>("#saved");
  const veil = requireElement<HTMLElement>("#veil");
  let veilLevel = 0;
  const continueButton = requireElement<HTMLButtonElement>('[data-hud-action="continue"]');
  const panel = requireElement<HTMLElement>("#panel");
  const panelTitle = requireElement<HTMLElement>("#panel-title");
  const panelTop = requireElement<HTMLElement>("#panel-top");
  const panelInventory = requireElement<HTMLElement>("#panel-inventory");
  const panelHotbar = requireElement<HTMLElement>("#panel-hotbar");
  const cursorItem = requireElement<HTMLElement>("#cursor-item");
  const tooltip = requireElement<HTMLElement>("#tooltip");
  const compass = requireElement<HTMLElement>("#compass");
  const compassRibbon = requireElement<HTMLElement>("#compass-ribbon");
  const compassCaption = requireElement<HTMLElement>("#compass-caption");
  // Eight bearings as yaw: yaw grows turning left, so west sits a quarter turn on from north.
  const bearings = (["N", "NW", "W", "SW", "S", "SE", "E", "NE"] as const).map((label, index) => { const element = document.createElement("b"); element.textContent = label; if (label.length > 1) element.className = "minor"; compassRibbon.append(element); return { element, yaw: index * Math.PI / 4 }; });
  const compassMarks = new Map<string, HTMLElement>();
  let compassKey = "";
  const COMPASS_PIXELS_PER_RADIAN = 2.3 * 180 / Math.PI;
  /** Slides a ribbon element to where `yaw` lies relative to the view; returns how far off centre it sits, in radians. */
  const slide = (element: HTMLElement, yaw: number, view: number): number => {
    let delta = (yaw - view) % (Math.PI * 2);
    if (delta > Math.PI) delta -= Math.PI * 2; else if (delta < -Math.PI) delta += Math.PI * 2;
    const visible = Math.abs(delta) < 1.5;
    if (element.hidden === visible) element.hidden = !visible;
    if (visible) element.style.transform = `translateX(${(-delta * COMPASS_PIXELS_PER_RADIAN).toFixed(1)}px)`;
    return delta;
  };
  const updateCompass = (snapshot: CraftlandsSnapshot): void => {
    const playing = snapshot.phase === "playing";
    if (compass.hidden === playing) compass.hidden = !playing;
    if (!playing || icons === null) return;
    const { position, yaw } = snapshot.player;
    const key = `${yaw.toFixed(3)}|${position.x.toFixed(1)}|${position.z.toFixed(1)}|${snapshot.heading ?? ""}|${snapshot.waymarks.map((mark) => mark.id).join(";")}`;
    if (key === compassKey) return;
    compassKey = key;
    for (const bearing of bearings) slide(bearing.element, bearing.yaw, yaw);
    const live = new Set<string>();
    let caption = "";
    let making = "";
    let nearest = 0.09;
    for (const mark of snapshot.waymarks) {
      live.add(mark.id);
      let element = compassMarks.get(mark.id);
      if (element === undefined) {
        element = document.createElement("i");
        if (mark.icon === "") element.className = "fall"; else element.style.backgroundImage = `url("${icons.icon(mark.icon)}")`;
        compassRibbon.append(element);
        compassMarks.set(mark.id, element);
      }
      element.classList.toggle("heading", mark.heading === true);
      const dx = mark.x - position.x; const dz = mark.z - position.z;
      const distance = Math.hypot(dx, dz);
      // Standing on a mark it has no bearing: tuck it away.
      if (distance < 2) { element.hidden = true; continue; }
      const off = Math.abs(slide(element, Math.atan2(-dx, -dz), yaw));
      // The mark nearest the notch is named below the ribbon with its distance.
      if (off < nearest) { nearest = off; caption = `${mark.name} · ${Math.round(distance)} m`; }
      if (mark.heading === true) making = `Making for ${mark.name} · ${Math.round(distance)} m`;
    }
    // With nothing under the notch, the ribbon says how far the heading still lies.
    if (caption === "") caption = making;
    for (const [id, element] of compassMarks) if (!live.has(id)) { element.remove(); compassMarks.delete(id); }
    if (compassCaption.textContent !== caption) compassCaption.textContent = caption;
  };
  const prompt = requireElement<HTMLElement>("#prompt");
  const effectList = requireElement<HTMLElement>("#effects");
  const signForm = requireElement<HTMLFormElement>("#sign-form");
  const easelForm = requireElement<HTMLFormElement>("#easel-form");
  const signInput = requireElement<HTMLTextAreaElement>("#sign-input");
  const bossBar = requireElement<HTMLElement>("#boss");
  const bossName = requireElement<HTMLElement>("#boss b");
  const bossFill = requireElement<HTMLElement>("#boss i");
  // The wayfinder's chart: one pixel a block, north up, redrawn when the wayfarer has moved or a second has passed.
  const chart = requireElement<HTMLElement>("#chart");
  const chartCanvas = requireElement<HTMLCanvasElement>("#chart canvas");
  const chartArrow = requireElement<HTMLElement>("#chart i");
  const chartContext = chartCanvas.getContext("2d");
  const chartImage = chartContext?.createImageData(CHART_SIZE, CHART_SIZE) ?? null;
  let chartKey = "";
  const drawChart = (snapshot: CraftlandsSnapshot): void => {
    const world = game?.world;
    if (world === undefined || chartContext === null || chartContext === undefined || chartImage === null) return;
    const ox = Math.floor(snapshot.player.position.x) - CHART_SIZE / 2;
    const oz = Math.floor(snapshot.player.position.z) - CHART_SIZE / 2;
    const data = chartImage.data;
    for (let j = 0; j < CHART_SIZE; j += 1) for (let i = 0; i < CHART_SIZE; i += 1) {
      const x = ox + i; const z = oz + j;
      const at = (j * CHART_SIZE + i) * 4;
      if (!world.isLoaded(x, z)) { data[at] = 0xc9; data[at + 1] = 0xb7; data[at + 2] = 0x8a; data[at + 3] = 255; continue; }
      const top = world.heightAt(x, z);
      const block = blockById(world.get(x, top, z));
      // Slopes facing north catch the light; those falling away to the north sit in shade.
      const shade = block.liquid ? 1 : 1 + Math.max(-0.28, Math.min(0.28, (top - world.heightAt(x, z - 1)) * 0.14));
      const color = block.tint === "grass" ? 0x79b548 : block.tint === "foliage" ? 0x4f9a35 : block.tint === "pine" ? 0x3d7d68 : block.color;
      data[at] = Math.min(255, ((color >> 16) & 255) * shade); data[at + 1] = Math.min(255, ((color >> 8) & 255) * shade); data[at + 2] = Math.min(255, (color & 255) * shade); data[at + 3] = 255;
    }
    // Camp and discoveries inside the sheet show as small squares.
    for (const mark of snapshot.waymarks) {
      const i = Math.floor(mark.x) - ox; const j = Math.floor(mark.z) - oz;
      if (i < 1 || j < 1 || i >= CHART_SIZE - 1 || j >= CHART_SIZE - 1) continue;
      const tone = mark.kind === "camp" ? [0xf6, 0xbd, 0x55] : mark.kind === "fall" ? [0xd9, 0x48, 0x3b] : mark.kind === "rumour" ? [0xcf, 0xe6, 0xda] : mark.kind === "sign" ? [0x8f, 0xd0, 0xf0] : [0x1a, 0x14, 0x08];
      for (let dj = -1; dj <= 1; dj += 1) for (let di = -1; di <= 1; di += 1) { const at = ((j + dj) * CHART_SIZE + i + di) * 4; data[at] = tone[0]!; data[at + 1] = tone[1]!; data[at + 2] = tone[2]!; }
    }
    chartContext.putImageData(chartImage, 0, 0);
  };
  const updateChart = (snapshot: CraftlandsSnapshot): void => {
    const carried = snapshot.phase === "playing" && snapshot.inventory.some((slot) => slot?.key === "chart");
    if (chart.hidden === carried) chart.hidden = !carried;
    if (!carried) { chartKey = ""; return; }
    chartArrow.style.transform = `rotate(${(-snapshot.player.yaw).toFixed(3)}rad)`;
    const key = `${Math.floor(snapshot.player.position.x)},${Math.floor(snapshot.player.position.z)},${Math.floor(snapshot.tick / 60)},${snapshot.waymarks.length}`;
    if (key === chartKey) return;
    chartKey = key;
    drawChart(snapshot);
  };
  const goal = requireElement<HTMLElement>("#goal");
  const goalTitle = requireElement<HTMLElement>("#goal b");
  const goalText = requireElement<HTMLElement>("#goal span");
  const goalIcon = requireElement<HTMLElement>("#goal i");
  const recipePanel = requireElement<HTMLElement>("#panel-recipes");
  const recipeGrid = requireElement<HTMLElement>("#recipe-grid");
  /** A filter box over a grid of slots: typing hides every slot whose item name does not contain the words typed. */
  const filterSlots = (grid: HTMLElement, query: string): void => {
    const words = query.trim().toLowerCase().split(/\s+/).filter((word) => word !== "");
    for (const slot of grid.children) {
      const name = (itemByKey((slot as HTMLElement).dataset["key"] ?? "")?.name ?? "").toLowerCase();
      (slot as HTMLElement).hidden = !words.every((word) => name.includes(word));
    }
  };
  const searchBox = (id: string, placeholder: string, grid: HTMLElement): HTMLInputElement => {
    const input = document.createElement("input");
    input.type = "search"; input.id = id; input.className = "search"; input.placeholder = placeholder; input.autocomplete = "off"; input.spellcheck = false;
    input.setAttribute("aria-label", placeholder);
    input.addEventListener("input", () => filterSlots(grid, input.value));
    return input;
  };
  const recipeSearch = searchBox("recipe-search", "Search recipes", recipeGrid);
  recipeGrid.before(recipeSearch);
  let recipeSlots: { element: HTMLElement; layout: readonly RecipeCell[] }[] = [];
  const seedLabel = requireElement<HTMLElement>("#seed-label");
  const hotbarSlots: HTMLElement[] = [];
  for (let index = 0; index < 9; index += 1) { const slot = slotElement("inventory", index); hotbar.append(slot); hotbarSlots.push(slot); }
  let lastSelectedName = "";
  let nameTimer = 0;
  let builtScreen = "";
  const stowButton = requireElement<HTMLElement>("#btn-stow");
  let panelSlots = new Map<string, HTMLElement>();
  let lastChat = "";
  let lastDebug = "";
  let lastSeed = "";

  const buildPanel = (snapshot: CraftlandsSnapshot): void => {
    panelTop.replaceChildren();
    panelInventory.replaceChildren();
    panelHotbar.replaceChildren();
    panelSlots = new Map();
    const register = (element: HTMLElement): HTMLElement => { panelSlots.set(`${element.dataset["container"]}:${element.dataset["index"]}`, element); return element; };
    const grid = (size: 2 | 3): HTMLElement => {
      const element = document.createElement("div");
      element.className = `grid ${size === 2 ? "two" : "three"}`;
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) element.append(register(slotElement("craft", y * 3 + x)));
      return element;
    };
    const arrow = (): HTMLElement => { const element = document.createElement("div"); element.className = "arrow"; element.append(document.createElement("i")); return element; };
    const result = (container: SlotContainer): HTMLElement => { const element = document.createElement("div"); element.className = "result"; element.append(register(slotElement(container, 0))); return element; };
    if (snapshot.screen === "inventory" && snapshot.mode === "creative") {
      panelTitle.textContent = "Creative Stores";
      const palette = document.createElement("div"); palette.className = "grid nine palette";
      CREATIVE_ITEMS.forEach((key, index) => { const slot = slotElement("creative", index); paintSlot(slot, { key, count: 1, damage: 0 }); palette.append(slot); });
      const stores = document.createElement("div"); stores.className = "stores";
      stores.append(searchBox("store-search", "Search the stores", palette), palette);
      panelTop.append(stores);
    } else if (snapshot.screen === "inventory") {
      panelTitle.textContent = "Pack";
      const card = document.createElement("div"); card.className = "pack-card"; card.append(document.createElement("i"), document.createTextNode("Wayfarer"));
      // Worn armour sits beside the crafting grid: head and body above legs and feet.
      const worn = document.createElement("div"); worn.className = "grid two worn";
      ARMOR_SLOT_NAMES.forEach((label, index) => { const slot = register(slotElement("armor", index, "armor")); slot.dataset["label"] = label; worn.append(slot); });
      panelTop.append(card, worn, grid(2), arrow(), result("craft-result"));
    } else if (snapshot.screen === "crafting") {
      panelTitle.textContent = "Workbench";
      panelTop.append(grid(3), arrow(), result("craft-result"));
    } else if (snapshot.screen === "chest") {
      // A chute is looked into the same way as a chest; it just has fewer places.
      const places = snapshot.chest?.length ?? 27;
      panelTitle.textContent = places < 27 ? "Chute" : "Chest";
      const grid = document.createElement("div"); grid.className = places < 27 ? "grid five" : "grid nine";
      for (let index = 0; index < places; index += 1) grid.append(register(slotElement("chest", index)));
      panelTop.append(grid);
    } else if (snapshot.screen === "barter") {
      // A peddler's wares: what they ask on the left, what they hand over on the right. A row is lit when the pack covers it.
      panelTitle.textContent = snapshot.barter === null ? "Peddler" : `${snapshot.barter.name} the Peddler`;
      const list = document.createElement("div"); list.className = "offers";
      (snapshot.barter?.offers ?? []).forEach((offer, index) => {
        const row = document.createElement("button"); row.type = "button"; row.className = "offer"; row.dataset["offer"] = String(index);
        const give = document.createElement("div"); give.className = "slot"; paintSlot(give, { key: offer.give.key, count: offer.give.count, damage: 0 });
        const get = document.createElement("div"); get.className = "slot"; paintSlot(get, { key: offer.get.key, count: offer.get.count, damage: 0 });
        const label = document.createElement("span"); label.textContent = `${itemByKey(offer.give.key)?.name ?? offer.give.key} for ${itemByKey(offer.get.key)?.name ?? offer.get.key}`;
        row.append(give, arrow(), get, label);
        list.append(row);
      });
      // A hamlet's peddler also carries the hamlet's ask: what it is short of, and what it gives in thanks.
      const ask = snapshot.barter?.ask ?? null;
      if (ask !== null) {
        const row = document.createElement("button"); row.type = "button"; row.className = "offer ask"; row.dataset["ask"] = "1";
        const want = document.createElement("div"); want.className = "slot"; paintSlot(want, { key: ask.want.key, count: ask.want.count, damage: 0 });
        const thanks = document.createElement("div"); thanks.className = "slot"; paintSlot(thanks, { key: ask.thanks.key, count: ask.thanks.count, damage: 0 });
        const label = document.createElement("span"); label.className = "ask-label";
        row.append(want, arrow(), thanks, label);
        list.append(row);
      }
      panelTop.append(list);
    } else if (snapshot.screen === "furnace") {
      panelTitle.textContent = "Furnace";
      const column = document.createElement("div"); column.className = "furnace-column";
      const fire = document.createElement("div"); fire.className = "fire"; fire.append(document.createElement("i"));
      column.append(register(slotElement("furnace-input", 0)), fire, register(slotElement("furnace-fuel", 0)));
      panelTop.append(column, arrow(), result("furnace-output"));
    }
    // Recipe guide: everything the open grid can make; what the pack can cover right now is lit.
    const crafting = snapshot.mode !== "creative" && (snapshot.screen === "inventory" || snapshot.screen === "crafting");
    recipePanel.hidden = !crafting;
    recipeGrid.replaceChildren();
    recipeSearch.value = "";
    recipeSlots = [];
    if (crafting) RECIPES.forEach((recipe, index) => {
      const layout = recipeLayout(recipe, snapshot.screen === "crafting" ? 3 : 2);
      if (layout === null) return;
      const element = document.createElement("div");
      element.className = "slot recipe";
      element.dataset["recipe"] = String(index);
      paintSlot(element, { key: recipe.result.key, count: recipe.result.count, damage: 0 });
      recipeGrid.append(element);
      recipeSlots.push({ element, layout });
    });
    const main = document.createElement("div"); main.className = "grid nine";
    for (let index = 9; index < 36; index += 1) main.append(register(slotElement("inventory", index)));
    panelInventory.append(main);
    const bar = document.createElement("div"); bar.className = "grid nine";
    for (let index = 0; index < 9; index += 1) bar.append(register(slotElement("inventory", index)));
    panelHotbar.append(bar);
  };

  const paintPanel = (snapshot: CraftlandsSnapshot): void => {
    const key = `${snapshot.screen}:${snapshot.mode}:${snapshot.barter?.name ?? ""}:${snapshot.chest?.length ?? 0}`;
    if (key !== builtScreen) { builtScreen = key; buildPanel(snapshot); stowButton.hidden = snapshot.screen !== "chest"; }
    if (snapshot.barter !== null) {
      panelTop.querySelectorAll<HTMLElement>(".offer[data-offer]").forEach((row, index) => row.classList.toggle("ready", (snapshot.barter?.offers[index]?.stock ?? 0) > 0));
      const ask = snapshot.barter.ask; const row = panelTop.querySelector<HTMLElement>(".offer.ask");
      if (ask !== null && row !== null) {
        row.classList.toggle("ready", ask.covered && !ask.met);
        row.classList.toggle("met", ask.met);
        const later = ask.days === 1 ? "tomorrow" : `in ${ask.days} days`;
        const text = ask.met ? `${ask.hamlet} has what it asked for, and will think of something else ${later}` : `${ask.hamlet} asks for ${(itemByKey(ask.want.key)?.name ?? ask.want.key).toLowerCase()}, and gives ${(itemByKey(ask.thanks.key)?.name ?? ask.thanks.key).toLowerCase()} in thanks`;
        const label = row.querySelector<HTMLElement>(".ask-label");
        if (label !== null && label.textContent !== text) label.textContent = text;
      }
    }
    snapshot.inventory.forEach((value, index) => { const element = panelSlots.get(`inventory:${index}`); if (element !== undefined) paintSlot(element, value); });
    snapshot.craftGrid.forEach((value, index) => { const element = panelSlots.get(`craft:${index}`); if (element !== undefined) paintSlot(element, value); });
    snapshot.armor.forEach((value, index) => { const element = panelSlots.get(`armor:${index}`); if (element !== undefined) paintSlot(element, value); });
    const resultSlot = panelSlots.get("craft-result:0"); if (resultSlot !== undefined) paintSlot(resultSlot, snapshot.craftResult);
    snapshot.chest?.forEach((value, index) => { const element = panelSlots.get(`chest:${index}`); if (element !== undefined) paintSlot(element, value); });
    if (snapshot.furnace !== null) {
      const input = panelSlots.get("furnace-input:0"); if (input !== undefined) paintSlot(input, snapshot.furnace.input);
      const fuel = panelSlots.get("furnace-fuel:0"); if (fuel !== undefined) paintSlot(fuel, snapshot.furnace.fuel);
      const output = panelSlots.get("furnace-output:0"); if (output !== undefined) paintSlot(output, snapshot.furnace.output);
      const fire = panelTop.querySelector<HTMLElement>(".fire i"); if (fire !== null) fire.style.height = `${Math.round(snapshot.furnace.burnFraction * 100)}%`;
      const arrowFill = panelTop.querySelector<HTMLElement>(".arrow i"); if (arrowFill !== null) arrowFill.style.width = `${Math.round(snapshot.furnace.progressFraction * 100)}%`;
    }
    if (recipeSlots.length > 0) {
      const stock = new Map<string, number>();
      for (const value of [...snapshot.inventory, ...snapshot.craftGrid]) if (value !== null) stock.set(value.key, (stock.get(value.key) ?? 0) + value.count);
      const available = (key: string): number => stock.get(key) ?? 0;
      for (const { element, layout } of recipeSlots) element.classList.toggle("ready", planRecipe(layout, available) !== null);
    }
    cursorItem.hidden = snapshot.cursor === null;
    if (snapshot.cursor !== null) { paintSlot(cursorItem, snapshot.cursor); cursorItem.style.left = `${mouseX}px`; cursorItem.style.top = `${mouseY}px`; }
  };

  return Object.freeze({
    get disposed(): boolean { return dom.disposed; },
    render(state: HudState): void {
      try { renderHud(state); }
      catch (cause) { record("hud.render", cause instanceof Error ? `${cause.message} ${cause.stack ?? ""}` : cause); throw cause; }
    },
    inspect() { return dom.inspect(); },
    dispose(): void { dom.dispose(); },
  });

  function renderHud(state: HudState): void {
      dom.render(state);
      if (game === null || icons === null) return;
      const snapshot = game.snapshot();
      const creative = snapshot.mode === "creative";
      for (const vital of vitals) vital.style.visibility = creative ? "hidden" : "visible";
      healthFill.style.width = `${Math.max(0, Math.min(100, snapshot.player.health / snapshot.player.maximumHealth * 100))}%`;
      armorChip.hidden = snapshot.defence <= 0;
      if (snapshot.defence > 0 && armorChip.textContent !== String(snapshot.defence)) armorChip.textContent = String(snapshot.defence);
      foodFill.style.width = `${Math.max(0, Math.min(100, snapshot.player.hunger / TUNING.maximumHunger * 100))}%`;
      const breathVisible = !creative && (snapshot.player.eyeInWater || snapshot.player.air < TUNING.maximumAir);
      breath.hidden = !breathVisible;
      if (breathVisible) breathFill.style.width = `${Math.max(0, Math.min(100, snapshot.player.air / TUNING.maximumAir * 100))}%`;
      loreFill.style.width = `${Math.round(snapshot.player.xpProgress * 100)}%`;
      loreLevel.hidden = snapshot.player.level <= 0;
      loreLevel.textContent = String(snapshot.player.level);
      hotbarSlots.forEach((slot, index) => { slot.classList.toggle("selected", index === snapshot.selectedSlot); paintSlot(slot, snapshot.hotbar[index] ?? null); });
      const selected = snapshot.hotbar[snapshot.selectedSlot] ?? null;
      const name = selected === null ? "" : itemByKey(selected.key)?.name ?? selected.key;
      if (name !== lastSelectedName) { lastSelectedName = name; itemName.textContent = name; nameTimer = 90; itemName.classList.add("show"); }
      else if (nameTimer > 0) { nameTimer -= 1; if (nameTimer === 0) itemName.classList.remove("show"); }
      root.classList.toggle("is-underwater", snapshot.player.eyeInWater);
      root.classList.toggle("is-hurt", snapshot.player.hurtTicks > 0);
      root.classList.toggle("is-scorched", snapshot.player.inLava && snapshot.mode !== "creative");
      root.classList.toggle("is-low-health", snapshot.mode !== "creative" && snapshot.player.health <= 4);
      root.classList.toggle("hud-hidden", snapshot.hudHidden);
      // A save the browser would not keep is said plainly, and for longer, so it is not mistaken for one that was.
      const unkept = saveFailedTick !== null && snapshot.tick - saveFailedTick < 600;
      saved.hidden = !unkept && !(snapshot.lastSaveTick !== null && snapshot.tick - snapshot.lastSaveTick < 90);
      if (saved.classList.contains("failed") !== unkept) { saved.classList.toggle("failed", unkept); saved.textContent = unkept ? "Not saved: the browser would not keep it" : "World saved"; }
      // The veil closes as a stillpool draws the wayfarer under, and lifts again over a moment on the far side.
      veilLevel = snapshot.phase !== "playing" ? 0 : mode === "test" ? Math.min(1, snapshot.sinking * 1.15) : Math.max(Math.min(1, snapshot.sinking * 1.15), veilLevel - 0.04);
      veil.hidden = veilLevel <= 0.01;
      if (!veil.hidden) veil.style.opacity = veilLevel.toFixed(3);
      updateCompass(snapshot);
      updateChart(snapshot);
      // Tonics at work: a pill each, draining as the effect runs out.
      const working = snapshot.phase === "playing" ? snapshot.effects : [];
      const effectKey = working.map((effect) => effect.kind).join(",");
      if (effectList.dataset["kinds"] !== effectKey) {
        effectList.dataset["kinds"] = effectKey;
        effectList.replaceChildren(...working.map((effect) => { const pill = document.createElement("div"); pill.className = "effect"; pill.dataset["effect"] = effect.kind; pill.style.setProperty("--tone", `#${(EFFECTS[effect.kind as EffectKind]?.color ?? 0xffffff).toString(16).padStart(6, "0")}`); const name = document.createElement("b"); name.textContent = effect.name; pill.append(document.createElement("i"), name, document.createElement("small")); return pill; }));
        effectList.hidden = working.length === 0;
      }
      working.forEach((effect, index) => {
        const pill = effectList.children[index] as HTMLElement | undefined;
        if (pill === undefined) return;
        const seconds = Math.ceil(effect.ticks / 60);
        const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
        const clock = pill.querySelector("small")!;
        if (clock.textContent !== text) clock.textContent = text;
        pill.classList.toggle("fading", effect.ticks < 600);
      });
      const foe = snapshot.phase === "playing" ? snapshot.boss : null;
      if (bossBar.hidden === (foe !== null)) bossBar.hidden = foe === null;
      if (foe !== null) { if (bossName.textContent !== foe.name) bossName.textContent = foe.name; const width = `${Math.round((foe.health / foe.maxHealth) * 100)}%`; if (bossFill.style.width !== width) bossFill.style.width = width; }
      const promptText = snapshot.phase === "playing" && snapshot.screen === "none" ? snapshot.prompt?.text ?? "" : "";
      if (prompt.textContent !== promptText) { prompt.textContent = promptText; prompt.hidden = promptText === ""; }
      prompt.classList.toggle("urgent", snapshot.prompt?.urgent === true);
      // Next goal: the first milestone still open, as a quiet nudge for new wayfarers.
      const next = snapshot.mode === "creative" || snapshot.phase !== "playing" ? undefined : MILESTONES.find((milestone) => !snapshot.milestones.includes(milestone.id));
      if (goal.hidden === (next !== undefined)) goal.hidden = next === undefined;
      if (next !== undefined && goal.dataset["id"] !== next.id) { goal.dataset["id"] = next.id; goalTitle.textContent = next.title; goalText.textContent = next.description; goalIcon.style.backgroundImage = `url("${icons.icon(next.icon ?? next.item)}")`; }
      const toast = requireElement<HTMLElement>("#toast");
      const toastVisible = snapshot.toast !== null && snapshot.phase === "playing";
      if (toast.hidden === toastVisible) toast.hidden = !toastVisible;
      if (toastVisible && toast.dataset["title"] !== snapshot.toast!.title) { toast.dataset["title"] = snapshot.toast!.title; toast.querySelector("b")!.textContent = snapshot.toast!.title; toast.querySelector("small")!.textContent = snapshot.toast!.label; (toast.querySelector<HTMLElement>(".slot")!).style.backgroundImage = `url("${icons.icon(snapshot.toast!.item)}")`; }
      const loadingScreen = document.querySelector<HTMLElement>("#loading");
      if (loadingScreen !== null && !loadingScreen.hidden && snapshot.phase !== "title") loadingScreen.hidden = true;
      const lockHint = requireElement<HTMLElement>("#lock-hint");
      // Squinting narrows the view while C is held; the edges of the HUD darken with it.
      const squint = squinting() && snapshot.phase === "playing" && snapshot.screen === "none";
      renderer?.setZoom(squint);
      const squintVeil = requireElement<HTMLElement>("#squint");
      if (squintVeil.hidden === squint) squintVeil.hidden = !squint;
      lockHint.hidden = !(mode === "normal" && snapshot.phase === "playing" && snapshot.screen === "none" && !pointerLocked());
      continueButton.hidden = !snapshot.hasSave;
      // The row of worlds is redrawn when this one's day or its having a save changes.
      const worldsKey = snapshot.phase === "title" ? `${snapshot.hasSave}:${snapshot.day}:${snapshot.lastSaveTick}` : "";
      if (snapshot.phase === "title" && worldsKey !== lastWorldsKey) { lastWorldsKey = worldsKey; drawWorlds(snapshot); }
      if (snapshot.phase !== "title") { lastWorldsKey = ""; if (replaceArmed) disarmReplace(); }
      const seedText = String(snapshot.seed); if (seedText !== lastSeed) { lastSeed = seedText; seedLabel.textContent = seedText; }
      const panelOpen = snapshot.phase === "playing" && (snapshot.screen === "inventory" || snapshot.screen === "crafting" || snapshot.screen === "furnace" || snapshot.screen === "chest" || snapshot.screen === "barter");
      panel.hidden = !panelOpen;
      if (panelOpen) paintPanel(snapshot); else { tooltip.hidden = true; cursorItem.hidden = true; }
      const chatOpen = snapshot.phase === "playing" && snapshot.screen === "chat";
      if (chatForm.hidden === chatOpen) { chatForm.hidden = !chatOpen; if (chatOpen) { chatInput.value = chatInput.dataset["prefill"] ?? ""; chatInput.dataset["prefill"] = ""; chatInput.focus(); } }
      const easelOpen = snapshot.phase === "playing" && snapshot.screen === "easel";
      if (easelForm.hidden === easelOpen) { easelForm.hidden = !easelOpen; if (easelOpen) openEasel(snapshot.painting?.cells ?? BLANK_HANGING, snapshot.painting?.paints ?? []); }
      const signOpen = snapshot.phase === "playing" && snapshot.screen === "sign";
      if (signForm.hidden === signOpen) { signForm.hidden = !signOpen; if (signOpen) { signInput.value = (snapshot.writing?.lines ?? []).join("\n"); requireElement<HTMLInputElement>("#sign-mark").checked = snapshot.writing?.mark === true; signInput.focus(); signInput.setSelectionRange(signInput.value.length, signInput.value.length); } }
      // A panel opened from the world (a workbench, a chest, a signpost) needs the pointer back.
      // Only as the panel opens: a key that closes one locks the pointer a beat before the game reports the panel gone.
      if (mode === "normal" && snapshot.phase === "playing" && snapshot.screen !== "none" && screenSeen === "none" && pointerLocked()) { suppressPauseUntil = performance.now() + 500; document.exitPointerLock(); }
      screenSeen = snapshot.phase === "playing" ? snapshot.screen : "none";
      const chatText = snapshot.chatLog.join("\n");
      if (chatText !== lastChat) { lastChat = chatText; chatLog.replaceChildren(...snapshot.chatLog.map((line) => { const div = document.createElement("div"); div.textContent = line; return div; })); }
      debug.hidden = !snapshot.debug || snapshot.phase !== "playing";
      if (!debug.hidden) {
        const extras = state.extras;
        const lines = [String(extras["version"]), `${Math.round(1 / Math.max(1 / 240, frameSeconds))} fps · ${snapshot.loadedChunks} chunks · E: ${snapshot.mobs.length + snapshot.items.length}`, "", `XYZ: ${extras["coords"]}`, `Block: ${extras["block"]}`, `Chunk: ${extras["chunk"]}`, `Facing: ${extras["facing"]}`, `Light: ${extras["light"]}`, `Biome: ${extras["biome"]}`, `Day ${snapshot.day} · ${extras["clock"]} · Seed ${snapshot.seed}`, `Mode: ${snapshot.mode}${snapshot.player.flying ? " (flying)" : ""}`, snapshot.target === null ? "" : `Targeted: ${snapshot.target.blockKey} @ ${extras["targetPos"]}`];
        const text = lines.join("\n");
        if (text !== lastDebug) { lastDebug = text; debug.replaceChildren(...lines.map((line) => { const span = document.createElement("span"); span.textContent = line; return span; }).flatMap((span) => [span, document.createTextNode("\n")])); }
      }
  }
}

let frameSeconds = 1 / 60;
let lastWorldsKey = "";
let replaceArmed = false;
let replaceTimer = 0;
const START_LABEL = "New World";

function armReplace(): void {
  const button = document.querySelector<HTMLButtonElement>('.title [data-hud-action="start"]');
  if (button === null) return;
  replaceArmed = true;
  button.textContent = "Replace this world?";
  button.dataset["armed"] = "true";
  window.clearTimeout(replaceTimer);
  replaceTimer = window.setTimeout(disarmReplace, 5000);
}

function disarmReplace(): void {
  replaceArmed = false;
  window.clearTimeout(replaceTimer);
  const button = document.querySelector<HTMLButtonElement>('.title [data-hud-action="start"]');
  if (button !== null) { button.textContent = START_LABEL; delete button.dataset["armed"]; }
}

/**
 * The row of worlds under the title menu: the open one marked, the others a click (and a reload) away. The buttons
 * are made once and relabelled in place, so a redraw between a press and its release never swallows the click.
 */
function drawWorlds(snapshot: CraftlandsSnapshot): void {
  const row = document.querySelector<HTMLElement>("#worlds");
  if (row === null) return;
  if (row.childElementCount === 0) {
    for (let index = 1; index <= WORLD_COUNT; index += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn small";
      button.dataset["world"] = String(index);
      button.setAttribute("aria-pressed", String(index === currentWorld));
      button.append(`World ${index}`, document.createElement("small"));
      if (index !== currentWorld) button.addEventListener("click", () => { const url = new URL(location.href); url.searchParams.set("world", String(index)); url.searchParams.delete("seed"); location.href = url.toString(); });
      row.append(button);
    }
  }
  for (let index = 1; index <= WORLD_COUNT; index += 1) {
    const button = row.children[index - 1] as HTMLButtonElement;
    // The open world speaks for itself; when its place holds a save it could not open (one from another seed), that is still shown.
    const kept = index === currentWorld && snapshot.hasSave ? { day: snapshot.day, seed: snapshot.seed } : peekWorld(index);
    const note = kept === null ? "empty" : `day ${kept.day}`;
    const small = button.querySelector("small")!;
    if (small.textContent !== note) small.textContent = note;
    button.title = kept === null ? "Nothing saved here yet" : `Seed ${kept.seed}`;
  }
}

/**
 * The seed the open world is raised from: the one asked for in the address, else the one its save was made with
 * (a save only opens over its own seed, so a world begun from a chosen seed is found again without it), else its place's own.
 */
function worldSeed(): { seed?: number } {
  if (Number.isSafeInteger(seedParam) && seedParam > 0) return { seed: seedParam };
  const kept = peekWorld(currentWorld);
  if (kept !== null && Number.isSafeInteger(kept.seed) && kept.seed > 0) return { seed: kept.seed };
  return currentWorld > 1 ? { seed: 8675309 + (currentWorld - 1) * 104729 } : {};
}

function createSaveAdapter(): SaveAdapter {
  if (!storedSaves) return createInMemorySaveAdapter();
  try { if (typeof localStorage !== "undefined") return createBrowserStorageSaveAdapter(localStorage, worldPrefix(currentWorld)); } catch { /* private mode */ }
  return createInMemorySaveAdapter();
}

function listen<T extends EventTarget>(target: T, type: string, listener: EventListener, options?: AddEventListenerOptions): void {
  target.addEventListener(type, listener, options);
  removers.push(() => target.removeEventListener(type, listener, options));
}

function record(source: string, cause: unknown): void {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (hostErrors.length >= 64) hostErrors.shift();
  hostErrors.push(Object.freeze({ source, message }));
  statusElement.textContent = `Runtime error: ${message}`;
}

/** When the page under test was last stepped: the picture it owes is drawn once it has been left alone a moment. */
let steppedAt = 0;

function renderNow(): void {
  if (game === null) return;
  steppedAt = performance.now();
  game.present(steppedAt);
  statusElement.textContent = statusLine(game.snapshot());
}

function stepTestFrame(): void {
  if (mode === "test") { game?.advance(1 / 60); renderNow(); }
}

function updateMove(): void {
  const x = (held.has("KeyD") || held.has("ArrowRight") ? 1 : 0) - (held.has("KeyA") || held.has("ArrowLeft") ? 1 : 0);
  const z = (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0) - (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0);
  game?.setMove(x, z);
}

function pointerLocked(): boolean {
  return document.pointerLockElement === canvas;
}

/** How many days of the chronicle the journal shows. */
const JOURNAL_DAYS = 12;
/** Whether the journal or the chart was opened straight from play (J, M) rather than from the pause menu: put away by its key or Done, play goes on. */
let overPlay = false;
function backToPlay(): void {
  if (!overPlay) return;
  overPlay = false;
  if (game?.snapshot().phase !== "paused") return;
  game.press("continue");
  if (mode === "normal") lockPointer();
  stepTestFrame();
}

/** Pointer lock can be refused (no user gesture, sandboxed frame); that is not a game error. */
function lockPointer(): void {
  if (touchMode) return;
  try {
    const outcome = canvas.requestPointerLock?.() as unknown;
    if (outcome instanceof Promise) outcome.catch(() => undefined);
  } catch { /* ignored */ }
}

function uiCaptured(): boolean {
  const snapshot = game?.snapshot();
  return snapshot === undefined || snapshot.phase !== "playing" || snapshot.screen !== "none";
}

listen(window, "keydown", ((event: KeyboardEvent) => {
  unlockAudio();
  const snapshot = game?.snapshot();
  if (snapshot?.screen === "chat") {
    if (event.code === "Escape") { event.preventDefault(); game?.press("escape"); stepTestFrame(); if (mode === "normal") lockPointer(); }
    return;
  }
  if (snapshot?.screen === "easel") {
    // Escape leaves the cloth as it was; Enter sets the picture down.
    if (event.code === "Escape") { event.preventDefault(); game?.press("escape"); stepTestFrame(); if (mode === "normal") lockPointer(); }
    else if (event.key === "Enter") { event.preventDefault(); game?.paintHanging(easelCells.join("")); stepTestFrame(); if (mode === "normal") lockPointer(); }
    return;
  }
  if (snapshot?.screen === "sign") {
    // Escape leaves the board as it was; Enter starts a new line until the fourth, then sets the writing down.
    const page = document.querySelector<HTMLTextAreaElement>("#sign-input");
    if (event.code === "Escape") { event.preventDefault(); game?.press("escape"); stepTestFrame(); if (mode === "normal") lockPointer(); }
    else if (event.key === "Enter" && !event.isComposing && page !== null && (event.ctrlKey || event.metaKey || page.value.split("\n").length >= SIGN_LINES)) { event.preventDefault(); game?.writeSign(page.value, document.querySelector<HTMLInputElement>("#sign-mark")?.checked === true); stepTestFrame(); if (mode === "normal") lockPointer(); }
    return;
  }
  // Typing in a search box is typing, not playing; Escape still closes the panel.
  if (event.target instanceof HTMLInputElement && event.target.type === "search" && event.code !== "Escape") return;
  if (!GAME_KEYS.has(event.code)) return;
  event.preventDefault();
  if (event.repeat) return;
  held.add(event.code);
  if (MOVE_KEYS.has(event.code)) {
    updateMove();
    if (event.code === "KeyW" || event.code === "ArrowUp") { const now = performance.now(); if (now - lastForwardTap < 300) game?.press("sprint-start"); lastForwardTap = now; }
  }
  else if (event.code === "Space") game?.press("jump");
  else if (event.code === "ShiftLeft" || event.code === "ShiftRight") game?.press("sneak-start");
  else if (event.code === "ControlLeft" || event.code === "ControlRight") game?.press("sprint-start");
  else if (event.code === "KeyR") {
    // R with a panel open puts in order whatever the pointer is over — the open chest, or else the pack.
    if (snapshot?.phase === "playing" && snapshot.screen !== "none") tidy(hoverSlot?.isConnected === true && hoverSlot.dataset["container"] === "chest" ? "chest" : "inventory");
  }
  else if (event.code === "KeyG") { if (snapshot?.phase === "playing" && snapshot.screen === "chest") stow(); }
  else if (event.code.startsWith("Digit")) {
    // A number key over a slot in an open panel swaps that slot with the belt slot of that number.
    const over = snapshot?.phase === "playing" && snapshot.screen !== "none" && hoverSlot?.isConnected === true && hoverSlot.offsetParent !== null ? hoverSlot : null;
    const belt = Number(event.code.slice(5)) - 1;
    if (over !== null && belt >= 0 && belt <= 8) { if (game?.beltSwap(over.dataset["container"] as SlotContainer, Number(over.dataset["index"]), belt) === true) playSound("click", 0.5, 1.2); }
    else game?.press(`select-${event.code.slice(5)}` as Action);
  }
  else if (event.code === "KeyQ") game?.press("drop");
  else if (event.code === "KeyE") { const open = snapshot?.screen !== "none"; game?.press("inventory"); if (mode === "normal") { if (!open && pointerLocked()) { suppressPauseUntil = performance.now() + 500; document.exitPointerLock(); } else if (open) lockPointer(); } }
  else if (event.code === "KeyF") game?.press("save");
  else if (event.code === "KeyT" || event.code === "Slash") { if (snapshot?.phase === "playing" && snapshot.screen === "none") { requireElement<HTMLInputElement>("#chat-input").dataset["prefill"] = event.code === "Slash" ? "/" : ""; game?.press("chat"); if (mode === "normal" && pointerLocked()) { suppressPauseUntil = performance.now() + 500; document.exitPointerLock(); } } }
  else if (event.code === "KeyJ") { if (closeJournal()) backToPlay(); else { closeAtlas(); if (snapshot?.phase === "paused") openJournal(); else if (snapshot?.phase === "playing" && snapshot.screen === "none") { game?.press("escape"); if (mode === "normal" && pointerLocked()) { suppressPauseUntil = performance.now() + 500; document.exitPointerLock(); } overPlay = true; openJournal(); } } }
  else if (event.code === "KeyM") { if (closeAtlas()) backToPlay(); else { closeJournal(); if (snapshot?.phase === "paused") openAtlas(); else if (snapshot?.phase === "playing" && snapshot.screen === "none") { game?.press("escape"); if (mode === "normal" && pointerLocked()) { suppressPauseUntil = performance.now() + 500; document.exitPointerLock(); } overPlay = true; openAtlas(); } } }
  else if (event.code === "Escape") { const optionsScreen = document.querySelector<HTMLElement>("#options"); if (closeAtlas() || closeJournal()) { overPlay = false; /* back to the pause menu */ } else if (optionsScreen !== null && !optionsScreen.hidden) { optionsScreen.hidden = true; saveOptions(); } else { const closingScreen = snapshot?.phase === "playing" && snapshot.screen !== "none"; game?.press("escape"); if (closingScreen && mode === "normal") lockPointer(); } }
  else if (event.code === "F1") game?.press("toggle-hud");
  else if (event.code === "F2") { if (!event.repeat) void keepPostcard(); }
  else if (event.code === "F3") game?.press("toggle-debug");
  // V turns the view: in a browser F5 reads as "reload", and is one wherever the page does not hold the keys. F5 is kept for hands that know it.
  else if (event.code === "KeyV" || event.code === "F5") game?.press("toggle-perspective");
  else if (event.code === "Enter") { const phase = snapshot?.phase; if (phase === "title") game?.press(snapshot?.hasSave === true ? "continue" : "start"); else if (phase === "dead") game?.press("respawn"); else if (phase === "paused") game?.press("continue"); }
  stepTestFrame();
}) as EventListener);
listen(window, "keyup", ((event: KeyboardEvent) => {
  if (!GAME_KEYS.has(event.code)) return;
  held.delete(event.code);
  if (MOVE_KEYS.has(event.code)) { updateMove(); if ((event.code === "KeyW" || event.code === "ArrowUp") && !held.has("ControlLeft") && !held.has("ControlRight")) game?.press("sprint-end"); }
  else if (event.code === "Space") game?.press("jump-end");
  else if (event.code === "ShiftLeft" || event.code === "ShiftRight") game?.press("sneak-end");
  else if (event.code === "ControlLeft" || event.code === "ControlRight") game?.press("sprint-end");
  stepTestFrame();
}) as EventListener);
// Put away — the tab hidden, the phone locked, the app switched — the world is saved there and then, and play waits at the pause menu.
const putAway = (): void => {
  const snapshot = game?.snapshot();
  if (game === null || snapshot === undefined || snapshot.phase === "title") return;
  game.saveNow("hidden");
  if (snapshot.phase === "playing" && snapshot.screen === "none") game.press("escape");
};
listen(document, "visibilitychange", (() => { if (document.visibilityState === "hidden") putAway(); }) as EventListener);
listen(window, "pagehide", (() => putAway()) as EventListener);
listen(window, "blur", (() => { held.clear(); updateMove(); game?.press("sprint-end"); game?.press("sneak-end"); game?.press("attack-end"); game?.press("use-end"); game?.press("jump-end"); }) as EventListener);
listen(canvas, "click", (() => {
  if (mode === "normal" && game?.snapshot().phase === "playing" && game.snapshot().screen === "none" && !pointerLocked()) lockPointer();
}) as EventListener);
// A double click on a pack slot gathers the rest of that kind into it.
listen(document, "dblclick", ((event: MouseEvent) => {
  const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>('.panel .slot[data-container="inventory"]') ?? null;
  if (slot === null || game === null || game.snapshot().phase !== "playing" || game.snapshot().screen === "none") return;
  if (game.gatherStack(Number(slot.dataset["index"]))) playSound("click", 0.5, 0.9);
  stepTestFrame();
}) as EventListener);
/**
 * A trail: after a right press has set one of the stack in hand down in a slot, every further slot the pointer
 * crosses with the button still held takes one too, once each — a row of seed, a grid laid for the bench.
 */
let trail: Set<string> | null = null;
const TRAIL_SLOTS = new Set<string>(["inventory", "craft", "chest", "furnace-input", "furnace-fuel"]);

listen(document, "mousemove", ((event: MouseEvent) => {
  mouseX = event.clientX;
  mouseY = event.clientY;
  if (trail !== null) {
    const over = (event.buttons & 2) === 0 ? null : event.target instanceof Element ? event.target.closest<HTMLElement>(".slot[data-container]") : null;
    const inHand = game?.snapshot().cursor ?? null;
    if ((event.buttons & 2) === 0 || inHand === null) trail = null;
    else if (over !== null && game !== null) {
      const container = over.dataset["container"] ?? "";
      const id = `${container}:${over.dataset["index"]}`;
      const holds = over.dataset["key"] ?? "";
      // Only where one more would simply be added: an empty slot, or the same thing where it stacks.
      if (TRAIL_SLOTS.has(container) && !trail.has(id) && (holds === "" || (holds === inHand.key && (itemByKey(inHand.key)?.maxStack ?? 1) > 1))) {
        trail.add(id);
        game.clickSlot(container as SlotContainer, Number(over.dataset["index"]), "right", false);
        playSound("click", 0.35, 1.25);
        stepTestFrame();
      }
    }
  }
  const cursorItem = document.querySelector<HTMLElement>("#cursor-item");
  if (cursorItem !== null && !cursorItem.hidden) { cursorItem.style.left = `${mouseX}px`; cursorItem.style.top = `${mouseY}px`; }
  const tooltip = document.querySelector<HTMLElement>("#tooltip");
  const slot = event.target instanceof Element ? event.target.closest<HTMLElement>(".panel .slot, .panel-recipes .slot") : null;
  hoverSlot = slot?.dataset["container"] === undefined ? null : slot;
  if (tooltip !== null) {
    const key = slot?.dataset["key"] ?? "";
    const item = key === "" ? undefined : itemByKey(key);
    const recipe = slot?.dataset["recipe"] === undefined ? undefined : RECIPES[Number(slot.dataset["recipe"])];
    if (item !== undefined && recipe !== undefined) {
      // Recipe guide: the result, then what goes into it.
      tooltip.hidden = false;
      tooltip.replaceChildren(document.createTextNode(recipe.result.count > 1 ? `${item.name} × ${recipe.result.count}` : item.name));
      const needs = new Map<string, number>();
      for (const { options } of recipeLayout(recipe, 3) ?? []) { const name = options.length > 1 && options.every((option) => option.endsWith("_log")) ? "Any Log" : itemByKey(options[0] ?? "")?.name ?? options[0] ?? ""; needs.set(name, (needs.get(name) ?? 0) + 1); }
      const small = document.createElement("small"); small.textContent = [...needs].map(([name, count]) => `${count} × ${name}`).join(" · "); tooltip.append(small);
      const hint = document.createElement("small"); hint.textContent = slot?.classList.contains("ready") ? "Click to lay out · Shift for as many as you can" : "Missing ingredients"; tooltip.append(hint);
      tooltip.style.left = `${Math.min(mouseX + 14, innerWidth - 260)}px`; tooltip.style.top = `${mouseY - 10}px`;
    } else if (item !== undefined && game?.snapshot().cursor === null) {
      tooltip.hidden = false;
      tooltip.replaceChildren(document.createTextNode(item.name));
      const worn = armorOf(item.key);
      const draught = tonicEffect(item.key);
      const kind = draught !== null ? `Tonic · ${EFFECTS[draught].summary} · ${Math.round(EFFECTS[draught].ticks / 60)}s` : worn !== null ? `${ARMOR_SLOT_NAMES[worn.slot]} armour · +${worn.defence} defence · ${item.tool?.durability ?? 0} blows` : item.tool !== null ? `${item.tool.type} · ${item.tool.durability} uses` : item.food !== null ? `Food · restores ${item.food.hunger * 5}%` : item.block !== null ? "Block" : "Material";
      const small = document.createElement("small"); small.textContent = kind; tooltip.append(small);
      if (item.fuel > 0) { const burns = document.createElement("small"); burns.textContent = `Fuel · burns ${item.fuel}s`; tooltip.append(burns); }
      const grade = Number(slot?.dataset["grade"] ?? 0);
      if (grade > 0 && item.tool !== null) {
        const edge = document.createElement("small"); edge.className = "edge";
        const gain = worn !== null ? `+${grade} defence` : item.tool.type === "bow" ? `+${grade} to each quill` : item.tool.type === "rod" ? `bites ${grade * 15}% sooner` : `${grade * 20}% quicker · +${grade} to each blow`;
        edge.textContent = `${GRADE_NAMES[grade] ?? "Honed"} · ${gain}`; tooltip.append(edge);
      }
      tooltip.style.left = `${mouseX + 14}px`; tooltip.style.top = `${mouseY - 10}px`;
    } else tooltip.hidden = true;
  }
  if (!pointerLocked() && mode === "normal") return;
  if (uiCaptured() || touchMode) return;
  const sensitivity = 0.0022 * options.sensitivity / 100 * (squinting() ? 0.35 : 1);
  game?.look(-event.movementX * sensitivity, -event.movementY * sensitivity * (options.invert >= 1 ? -1 : 1));
}) as EventListener);
listen(document, "mousedown", ((event: MouseEvent) => {
  unlockAudio();
  const askRow = (event.target as HTMLElement | null)?.closest<HTMLElement>(".offer[data-ask]") ?? null;
  if (askRow !== null && game !== null) {
    event.preventDefault();
    game.answerAsk();
    stepTestFrame();
    return;
  }
  const offerRow = (event.target as HTMLElement | null)?.closest<HTMLElement>(".offer[data-offer]") ?? null;
  if (offerRow !== null && game !== null) {
    event.preventDefault();
    game.trade(Number(offerRow.dataset["offer"]), event.shiftKey);
    return;
  }
  const recipeSlot = (event.target as HTMLElement | null)?.closest<HTMLElement>(".slot[data-recipe]") ?? null;
  if (recipeSlot !== null && game !== null) {
    event.preventDefault();
    playSound("click", game.fillRecipe(Number(recipeSlot.dataset["recipe"]), event.shiftKey) ? 0.6 : 0.3, 1.1);
    stepTestFrame();
    return;
  }
  const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>(".slot[data-container]") ?? null;
  if (slot !== null && game?.snapshot().screen !== "none" && game?.snapshot().phase === "playing") {
    event.preventDefault();
    const container = slot.dataset["container"] as SlotContainer;
    const carried = game.snapshot().cursor;
    game.clickSlot(container, Number(slot.dataset["index"]), event.button === 2 ? "right" : "left", event.shiftKey);
    // A right press that set one down, with more still in hand, begins a trail.
    const left = game.snapshot().cursor;
    trail = event.button === 2 && !event.shiftKey && carried !== null && left !== null && left.key === carried.key && left.count === carried.count - 1 && TRAIL_SLOTS.has(container) ? new Set([`${container}:${slot.dataset["index"]}`]) : null;
    stepTestFrame();
    return;
  }
  if (slot !== null && touchMode && slot.dataset["container"] === "inventory" && game?.snapshot().screen === "none") {
    // Hotbar tap selects the slot in touch mode.
    event.preventDefault();
    game.press(`select-${Number(slot.dataset["index"]) + 1}` as Action);
    stepTestFrame();
    return;
  }
  if (event.target !== canvas) return;
  if (touchMode) return;
  if (mode === "normal" && !pointerLocked()) return;
  if (event.button === 0) game?.press("attack-start");
  // The middle button reaches for the block looked at (and must not start the browser's own scrolling).
  if (event.button === 1) { event.preventDefault(); game?.press("pick"); }
  if (event.button === 2) { event.preventDefault(); game?.press("use-start"); }
  stepTestFrame();
}) as EventListener);
let slotPressTimer: ReturnType<typeof setTimeout> | null = null;
listen(document, "touchstart", ((event: TouchEvent) => {
  unlockAudio();
  const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>(".panel .slot[data-container]") ?? null;
  if (slot === null || game === null || game.snapshot().screen === "none") return;
  if (slotPressTimer !== null) clearTimeout(slotPressTimer);
  slotPressTimer = setTimeout(() => {
    slotPressTimer = null;
    game?.clickSlot(slot.dataset["container"] as SlotContainer, Number(slot.dataset["index"]), "left", true);
    slot.dataset["longPressed"] = "1";
    playSound("click", 0.4, 1.1);
  }, 420);
}) as EventListener, { passive: true });
listen(document, "touchend", ((event: TouchEvent) => {
  if (slotPressTimer !== null) { clearTimeout(slotPressTimer); slotPressTimer = null; }
  const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>(".panel .slot[data-container]") ?? null;
  if (slot !== null && slot.dataset["longPressed"] === "1") { delete slot.dataset["longPressed"]; event.preventDefault(); }
}) as EventListener, { passive: false });
/** Tidies a container and says so with a sound: a rustle when things moved, a dull click when all was in order already. */
function tidy(container: "inventory" | "chest"): boolean {
  const moved = game?.tidy(container) ?? false;
  playSound("click", moved ? 0.5 : 0.25, moved ? 1.3 : 0.7);
  stepTestFrame();
  return moved;
}
/** Stows into the open chest, with a sound for it. */
function stow(): boolean {
  const moved = game?.stowPack() ?? false;
  playSound(moved ? "pop" : "click", moved ? 0.5 : 0.25, moved ? 0.9 : 0.7);
  stepTestFrame();
  return moved;
}
listen(requireElement<HTMLElement>("#btn-stow"), "click", (() => { stow(); }) as EventListener);
// The Tidy button does both at once: the open chest, if there is one, and the pack.
listen(requireElement<HTMLElement>("#btn-tidy"), "click", (() => { const chest = game?.snapshot().screen === "chest" ? tidy("chest") : false; const pack = tidy("inventory"); void (chest || pack); }) as EventListener);

listen(document, "mouseup", ((event: MouseEvent) => {
  if (event.button === 2) trail = null;
  if (event.button === 0) game?.press("attack-end");
  if (event.button === 2) game?.press("use-end");
  stepTestFrame();
}) as EventListener);
listen(document, "contextmenu", ((event: Event) => { if ((event.target as HTMLElement | null)?.closest("#hud, #game-canvas") !== null) event.preventDefault(); }) as EventListener);
listen(canvas, "wheel", ((event: WheelEvent) => {
  if (!pointerLocked() && mode === "normal") return;
  event.preventDefault();
  game?.press(event.deltaY > 0 ? "next-slot" : "previous-slot");
  stepTestFrame();
}) as EventListener, { passive: false });
listen(document, "pointerlockchange", (() => { if (!pointerLocked()) { held.clear(); updateMove(); game?.press("attack-end"); game?.press("use-end"); const snapshot = game?.snapshot(); if (mode === "normal" && performance.now() > suppressPauseUntil && snapshot?.phase === "playing" && snapshot.screen === "none") game?.press("escape"); } }) as EventListener);
listen(window, "resize", (() => renderer?.resize()) as EventListener);
listen(window, "error", ((event: ErrorEvent) => record("window.error", event.error ?? event.message)) as EventListener);
listen(window, "unhandledrejection", ((event: PromiseRejectionEvent) => record("unhandledrejection", event.reason)) as EventListener);

// --- Audio: the public Audio Feature runtime driven by rule events -------------------------

let audioContext: AudioContext | null = null;
let audio: AudioRuntime | null = null;
let audioUnlocked = false;
let clipCount = 0;

function createAudio(): AudioRuntime {
  if (mode === "test" || typeof AudioContext === "undefined") return createAudioRuntime(createSilentAudioDriver());
  try {
    audioContext = new AudioContext();
    const runtime = createAudioRuntime(createWebAudioDriver(audioContext));
    const bank = synthesiseSoundBank(audioContext);
    for (const [id, buffer] of bank.buffers) runtime.registerClip(id, buffer);
    runtime.registerClip("music.calm", synthesiseMusic(audioContext));
    // The title screen plays the day's piece; the others are each made in a moment of their own after boot.
    const context = audioContext;
    const later: readonly (readonly [MusicPiece, (context: AudioContext) => AudioBuffer])[] = [["music.night", synthesiseNightMusic], ["music.deep", synthesiseDeepMusic], ["music.gloam", synthesiseGloamMusic]];
    later.forEach(([id, make], index) => setTimeout(() => { if (!disposed && audioContext === context) runtime.registerClip(id, make(context)); }, 600 + index * 400));
    clipCount = bank.buffers.size;
    return runtime;
  } catch {
    audioContext = null;
    return createAudioRuntime(createSilentAudioDriver());
  }
}

let musicVoice: { stop(): void; setVolume(volume: number): void; readonly stopped: boolean } | null = null;

/** The piece that is playing, the one the moment calls for, and how far the playing one is faded up (0 to 1). */
let musicPlaying: MusicPiece = "music.calm";
let musicWanted: MusicPiece = "music.calm";
let musicFade = 1;
/** The music's own level, under the master sound level. */
let musicVolume = 1;

function startMusic(): void {
  if (audio === null || !audioUnlocked || clipCount === 0 || (musicVoice !== null && !musicVoice.stopped)) return;
  musicPlaying = musicWanted;
  const outcome = audio.playMusic(musicPlaying, { volume: 0.5 * soundVolume * musicVolume * musicFade });
  musicVoice = outcome.ok ? outcome.value : null;
}

/** The piece for where and when the wayfarer is: the day's, the night's, deep stone's or the Gloam's. */
function chooseMusic(snapshot: CraftlandsSnapshot): MusicPiece {
  const depth = snapshot.weather.exposed ? 0 : Math.max(0, Math.min(1, (surfaceOver(snapshot) - snapshot.player.position.y - 4) / 10));
  musicWanted = musicFor({ title: snapshot.phase === "title", realm: snapshot.realm, daylight: snapshot.daylight, depth }, musicWanted);
  return musicWanted;
}

/** A change of piece fades the one out over a second and a half, then brings the other in. */
function updateMusic(snapshot: CraftlandsSnapshot, seconds: number): void {
  chooseMusic(snapshot);
  // Also when nothing is playing because the piece asked for was not made yet.
  if (musicVoice === null || musicVoice.stopped) startMusic();
  if (musicVoice !== null && musicPlaying !== musicWanted) {
    musicFade = Math.max(0, musicFade - seconds / 1.5);
    if (musicFade === 0) { musicVoice.stop(); musicVoice = null; startMusic(); }
  } else musicFade = Math.min(1, musicFade + seconds / 1.5);
  musicVoice?.setVolume(0.5 * soundVolume * musicVolume * musicFade);
}

let rainVoice: { stop(): void; setVolume(volume: number): void; readonly stopped: boolean } | null = null;
let rainLevel = 0;

/** The rain bed follows the shower: full under open sky, muffled under a roof, hushed where it snows, silent in the dunes. */
function updateRain(snapshot: CraftlandsSnapshot): void {
  const weather = snapshot.weather;
  const wanted = snapshot.phase !== "playing" || weather.dry ? 0 : weather.rain * (weather.snowing ? 0.12 : 1) * (weather.exposed ? 1 : 0.3) * (snapshot.player.eyeInWater ? 0.2 : 1);
  rainLevel += (wanted - rainLevel) * 0.05;
  if (rainLevel < 0.005) { if (rainVoice !== null) { rainVoice.stop(); rainVoice = null; } return; }
  if (audio === null || !audioUnlocked || clipCount === 0) return;
  if (rainVoice === null || rainVoice.stopped) { const outcome = audio.playEffect("ambient.rain", { loop: true, volume: 0 }); rainVoice = outcome.ok ? outcome.value : null; }
  rainVoice?.setVolume(Math.max(0, Math.min(1, rainLevel * 0.55 * soundVolume)));
}

// --- Ambience: looping beds faded toward the mix for where the wayfarer stands, and bird calls by day ---

type Voice = { stop(): void; setVolume(volume: number): void; readonly stopped: boolean };
const bedVoices = new Map<AmbienceBed, Voice>();
const bedLevels: Record<AmbienceBed, number> = { wind: 0, night: 0, deep: 0, under: 0, shore: 0 };
const BED_GAIN: Readonly<Record<AmbienceBed, number>> = { wind: 0.5, night: 0.4, deep: 0.6, under: 0.7, shore: 0.45 };
let nearWater = 0;
let nearWaterTick = -1;
let birdBucket = -1;
let lastFrogBucket = -1;
let lastHumBucket = -1;

/** How much open water lies within six blocks at about foot level, sampled a few times a second. */
function senseWater(snapshot: CraftlandsSnapshot): number {
  const world = game?.world;
  if (world === undefined) return 0;
  const bucket = Math.floor(snapshot.tick / 20);
  if (bucket === nearWaterTick) return nearWater;
  nearWaterTick = bucket;
  const px = Math.floor(snapshot.player.position.x); const py = Math.floor(snapshot.player.position.y); const pz = Math.floor(snapshot.player.position.z);
  let hits = 0;
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2; const reach = index % 2 === 0 ? 3 : 6;
    const x = px + Math.round(Math.cos(angle) * reach); const z = pz + Math.round(Math.sin(angle) * reach);
    if (!world.isLoaded(x, z)) continue;
    const top = world.heightAt(x, z);
    if (Math.abs(top - py) <= 3 && blockById(world.get(x, top, z)).fluid === "water") hits += 1;
  }
  nearWater = Math.min(1, hits / 4);
  return nearWater;
}

/** The height of the ground in the wayfarer's column (their own height where it is not loaded). */
function surfaceOver(snapshot: CraftlandsSnapshot): number {
  const p = snapshot.player.position;
  const world = game?.world;
  return world === undefined || !world.isLoaded(Math.floor(p.x), Math.floor(p.z)) ? p.y : world.heightAt(Math.floor(p.x), Math.floor(p.z));
}

function ambienceOf(snapshot: CraftlandsSnapshot): AmbienceMix {
  const p = snapshot.player.position;
  const surface = surfaceOver(snapshot);
  return ambienceMix({ playing: snapshot.phase === "playing", exposed: snapshot.weather.exposed, eyeInWater: snapshot.player.eyeInWater, daylight: snapshot.daylight, biome: snapshot.biome, y: p.y, surface, nearWater: senseWater(snapshot), rain: snapshot.weather.dry ? 0 : snapshot.weather.rain });
}

function updateAmbience(snapshot: CraftlandsSnapshot): void {
  const mix = ambienceOf(snapshot);
  const ready = audio !== null && audioUnlocked && clipCount > 0;
  for (const bed of AMBIENCE_BEDS) {
    // Going under is abrupt; everything else drifts.
    bedLevels[bed] += (mix[bed] - bedLevels[bed]) * (bed === "under" || mix.under > 0 ? 0.2 : 0.03);
    const voice = bedVoices.get(bed);
    if (bedLevels[bed] < 0.005) { if (voice !== undefined) { voice.stop(); bedVoices.delete(bed); } continue; }
    if (!ready || audio === null) continue;
    let playing = voice;
    if (playing === undefined || playing.stopped) { const outcome = audio.playEffect(`ambient.${bed}`, { loop: true, volume: 0 }); if (!outcome.ok) continue; playing = outcome.value; bedVoices.set(bed, playing); }
    playing.setVolume(Math.max(0, Math.min(1, bedLevels[bed] * BED_GAIN[bed] * soundVolume)));
  }
  // Frogs answer one another across the Reedmire's pools: the readier they are, the less they wait.
  const frogBucket = Math.floor(snapshot.tick / 24);
  if (frogBucket !== lastFrogBucket) {
    lastFrogBucket = frogBucket;
    if (ready && mix.frogs > 0 && Math.abs(pitch(frogBucket * 9.31, 1) - 1) < 0.5 * mix.frogs) {
      const angle = pitch(frogBucket * 4.3, Math.PI) * 2; const reach = 5 + Math.abs(pitch(frogBucket * 6.7, 14) - 1);
      const p = snapshot.player.position;
      playSound(["frog.a", "frog.b", "frog.a", "frog.c"][frogBucket % 4]!, 0.5, pitch(frogBucket, 0.22), { x: p.x + Math.cos(angle) * reach, y: p.y, z: p.z + Math.sin(angle) * reach });
    }
  }
  // A skep within a few blocks is heard: its hummers drone while they are out.
  const humBucket = Math.floor(snapshot.tick / 50);
  if (humBucket !== lastHumBucket) {
    lastHumBucket = humBucket;
    const hummers = renderer?.inspect().hummers;
    if (ready && hummers !== undefined && hummers.nearest !== null && hummers.strength > 0.5) {
      const p = snapshot.player.position; const home = hummers.nearest;
      const gap = Math.hypot(home.x - p.x, home.y - p.y - 1.5, home.z - p.z);
      if (gap < 9) playSound("hum", 0.55 * (1 - gap / 9), pitch(humBucket, 0.08), home);
    }
  }
  // A bird calls from somewhere off in the trees every so often, never twice from the same place.
  const bucket = Math.floor(snapshot.tick / 90);
  if (bucket !== birdBucket) {
    birdBucket = bucket;
    const roll = pitch(bucket * 7.13, 1) - 1;
    if (ready && mix.birds > 0 && Math.abs(roll) < 0.24) {
      const angle = pitch(bucket * 3.7, Math.PI) * 2; const reach = 12 + Math.abs(pitch(bucket * 5.9, 12) - 1);
      const p = snapshot.player.position;
      playSound(["bird.a", "bird.b", "bird.c"][bucket % 3]!, 0.5, pitch(bucket, 0.18), { x: p.x + Math.cos(angle) * reach, y: p.y + 5 + (bucket % 5), z: p.z + Math.sin(angle) * reach });
    }
  }
}

function unlockAudio(): void {
  if (audio === null || audioUnlocked) return;
  audioUnlocked = true;
  void audio.unlock().then((outcome) => { if (!outcome.ok) { audioUnlocked = false; return; } startMusic(); });
}

function pitch(seed: number, spread = 0.12): number {
  const h = Math.sin(seed * 12.9898) * 43758.5453;
  return 1 + ((h - Math.floor(h)) * 2 - 1) * spread;
}

function playSound(id: string, volume = 1, rate = 1, position?: { x: number; y: number; z: number }): void {
  if (audio === null || !audioUnlocked || clipCount === 0) return;
  audio.playEffect(id, { volume: Math.max(0, Math.min(1, volume * soundVolume)), playbackRate: rate, ...(position === undefined ? {} : { position }) });
}

let soundVolume = 1;

function wireSounds(target: CraftlandsGame): void {
  const mobAt = (id: number | undefined) => id === undefined ? undefined : target.snapshot().mobs.find((mob) => mob.id === id)?.position;
  const family = (subject: string | undefined): string => { const known = ["stone", "grass", "gravel", "sand", "wood", "cloth", "glass", "snow"]; if (subject !== undefined && known.includes(subject)) return subject; const block = blockByKey(subject ?? ""); return block !== undefined && block.sound !== "none" ? block.sound : "stone"; };
  target.subscribe((event) => {
    const tick = event.tick;
    switch (event.kind) {
      case "step": playSound(`step.${family(event.subject)}`, 0.5, pitch(tick, 0.1)); break;
      case "landed": playSound(`step.${family(event.subject)}`, 0.9, 0.85); break;
      case "hard-landing": playSound("fall", 1, 1); break;
      case "mining-hit": playSound(`hit.${family(event.subject)}`, 0.5, pitch(tick, 0.08)); break;
      case "block-mined": playSound(`dig.${family(event.subject)}`, 1, pitch(tick, 0.1)); break;
      case "block-placed": playSound(`dig.${family(event.subject)}`, 0.8, pitch(tick, 0.08) * 0.9); break;
      case "player-damaged": playSound("hurt", 1, pitch(tick, 0.06)); break;
      case "player-died": playSound("death", 1, 1); break;
      case "ate": playSound("burp", 0.7, 1); break;
      case "eating": playSound("eat", 1, pitch(tick, 0.05)); break;
      case "drinking": playSound("splash", 0.35, 1.9); break;
      case "leaf-fell": if (tick % 3 === 0) playSound("dig.grass", 0.18, 1.5 * pitch(tick, 0.3)); break;
      case "mulched": playSound("dig.grass", 0.6, 0.8); playSound("pop", 0.3, 1.4); break;
      case "chime": {
        // Subject is "<voice>:x,y,z"; value is the step of the scale it is tuned to.
        const [voice, at] = (event.subject ?? "bell:").split(":");
        const [x, y, z] = (at ?? "").split(",").map(Number);
        const position = [x, y, z].every((value) => Number.isFinite(value)) ? { x: x! + 0.5, y: y! + 0.5, z: z! + 0.5 } : undefined;
        playSound(`chime.${voice}`, 0.9, 2 ** ((CHIME_NOTES[event.value ?? 0] ?? 0) / 12), position);
        break;
      }
      case "sheared": playSound("click", 0.7, 1.5); playSound("dig.cloth", 0.8, 1.2); break;
      case "saddled": playSound("dig.cloth", 0.8, 0.9); playSound("click", 0.5, 0.8); break;
      case "unsaddled": playSound("dig.cloth", 0.7, 1.1); break;
      case "mounted": playSound("dig.cloth", 0.6, 0.8); playSound("step.grass", 0.6, 0.7); break;
      case "fireflies-caught": playSound("chime.glass", 0.4, 1.5); playSound("pop", 0.4, 1.6); break;
      case "tow-began": playSound("mob.paddleback", 0.8, 1.1); playSound("splash", 0.5, 0.8); break;
      case "tow-flagging": playSound("mob.paddleback", 0.7, 0.8); break;
      case "tow-ended": playSound("splash", 0.5, 1.1); break;
      case "dismounted": playSound(`step.${family(event.subject)}`, 0.8, 0.8); break;
      case "hoofbeat": playSound(`step.${family(event.subject)}`, 0.75, 0.72 * pitch(tick, 0.08)); playSound("hit.wood", 0.12, 0.6); break;
      case "cookfire-laid": playSound("splash", 0.3, 2.2); playSound("dig.wood", 0.3, 1.4); break;
      case "cookfire-cleared": playSound("pop", 0.5, 1); break;
      case "fire-cooked": playSound("splash", 0.4, 2.4); playSound("pop", 0.6, 1.2); break;
      case "drank": playSound("pop", 0.6, 0.8); playSound("orb", 0.5, 0.7); break;
      case "effect-ended": playSound("click", 0.35, 0.5); break;
      case "item-collected": playSound("pop", 0.7, pitch(tick, 0.2) * 1.1); break;
      case "xp": playSound("orb", 0.5, pitch(tick, 0.25)); break;
      case "level-up": playSound("levelup", 0.8, 1); break;
      case "crafted": playSound("click", 0.6, 1); break;
      case "mended": playSound("hit.stone", 0.5, 1.6); playSound("click", 0.6, 1.2); break;
      case "attack": playSound("punch", 0.9, pitch(tick, 0.1)); break;
      case "mob-hurt": playSound(`mob.${event.subject ?? "snuffler"}`, 0.9, 0.8, mobAt(event.value)); break;
      case "mob-killed": playSound(`mob.${event.subject ?? "snuffler"}`, 0.9, 0.6); break;
      case "mob-say": playSound(`mob.${event.subject ?? "snuffler"}`, 0.8, pitch(tick, 0.1), mobAt(event.value)); break;
      case "sporecap-swell": playSound("swell", 1, 1, mobAt(event.value)); break;
      case "quill-shot": playSound("click", 0.5, 0.6); break;
      case "quill-hit": playSound(event.subject === "block" ? "hit.wood" : "punch", 0.6, 1.3); break;
      case "explosion": playSound("explode", 1, pitch(tick, 0.1)); break;
      case "splash": playSound("splash", 0.8, pitch(tick, 0.1)); break;
      case "door": case "gate": case "hatch": playSound("dig.wood", 0.7, event.subject === "opened" ? 1.25 : 0.8); break;
      case "tilled": playSound("dig.gravel", 0.8, 0.8); break;
      case "harvested": playSound("dig.grass", 0.8, 1.2); break;
      case "stung": playSound("hum", 0.9, 1.5); break;
      case "snuffle": playSound("mob.snuffler", 0.7, pitch(tick, 0.15) * 1.25, mobAt(event.value)); break;
      case "snuffler-scent": playSound("mob.snuffler", 0.9, 1.5, mobAt(event.value)); break;
      case "mob-befriended": playSound("mob.snuffler", 0.9, 1.6, mobAt(event.value)); playSound("pop", 0.5, 1.2); break;
      case "mob-stay": case "mob-follow": playSound("mob.snuffler", 0.6, event.kind === "mob-stay" ? 0.9 : 1.3, mobAt(event.value)); break;
      case "mob-fed": playSound(`mob.${event.subject ?? "snuffler"}`, 0.8, 1.35, mobAt(event.value)); playSound("pop", 0.35, 1.5); break;
      case "mob-born": playSound(`mob.${event.subject ?? "snuffler"}`, 0.9, 1.7, mobAt(event.value)); playSound("pop", 0.5, 1.9); break;
      case "egg-laid": playSound("pop", 0.5, 1.2, mobAt(event.value)); break;
      case "rod-cast": playSound("dig.cloth", 0.5, 2.0); break;
      case "rod-splash": playSound("splash", 0.3, 1.7); break;
      case "rod-bite": playSound("splash", 0.5, 2.2); playSound("pop", 0.5, 1.5); break;
      case "rod-catch": playSound("splash", 0.5, 1.3); playSound("pop", 0.6, 1.1); break;
      case "rod-reeled": playSound("dig.cloth", 0.35, 1.5); break;
      case "rod-snagged": playSound("hit.wood", 0.4, 1.6); break;
      case "honed": playSound("hit.stone", 0.6, 1.9); playSound("pop", 0.5, 1.6 + (event.value ?? 1) * 0.15); break;
      case "hone-refused": playSound("hit.stone", 0.35, 0.8); break;
      case "keg-lit": playSound("swell", 0.7, 1.3); break;
      case "barter-opened": playSound("mob.peddler", 0.7, 1); break;
      case "traded": playSound("pop", 0.6, 1.2); playSound("orb", 0.4, 0.9); break;
      case "world-save-failed": saveFailedTick = event.tick; playSound("click", 0.5, 0.5); break;
      case "world-saved": saveFailedTick = null; break;
      case "trade-refused": playSound("click", 0.3, 0.7); break;
      case "ask-met": playSound("pop", 0.6, 1.0); playSound("orb", 0.5, 1.2); break;
      case "skiff-launched": playSound(event.subject === "water" ? "splash" : "hit.wood", 0.6, 0.9); break;
      case "skiff-boarded": playSound("hit.wood", 0.5, 0.8); break;
      case "skiff-left": playSound("hit.wood", 0.4, 1.1); break;
      case "skiff-broken": playSound("hit.wood", 0.8, 0.7); break;
      case "trundle-set": playSound("hit.wood", 0.6, 1.2); playSound("click", 0.5, 0.6); break;
      case "trundle-boarded": playSound("hit.wood", 0.5, 0.9); break;
      case "trundle-left": playSound("hit.wood", 0.4, 1.2); break;
      case "trundle-broken": playSound("hit.wood", 0.8, 0.8); break;
      // Value is ten times the speed: the faster it rolls, the brighter and louder each joint in the rails.
      case "trundle-clack": playSound("click", Math.min(0.7, 0.2 + (event.value ?? 0) / 160), 0.55 + Math.min(0.5, (event.value ?? 0) / 200)); break;
      case "trundle-stopped": playSound("hit.wood", Math.min(1, 0.3 + (event.value ?? 0) / 100), 0.6); break;
      case "block-picked": if ((event.value ?? -1) >= 0) playSound("click", 0.4, 1.15); break;
      case "trundle-bowled": playSound("hit.wood", Math.min(1, 0.4 + (event.value ?? 0) / 120), 0.6); break;
      case "trundle-bump": playSound("hit.wood", Math.min(1, 0.35 + (event.value ?? 0) / 80), 0.75); break;
      case "armor-donned": playSound("dig.cloth", 0.7, 0.8); break;
      case "armor-broke": playSound("hit.wood", 0.7, 0.6); break;
      case "blow-turned": playSound("hit.wood", 0.9, 0.75); playSound("slam", 0.35, 1.5); break;
      case "buckler-broke": playSound("hit.wood", 0.8, 0.5); playSound("dig.wood", 0.7, 0.7); break;
      case "bow-draw": playSound("dig.cloth", 0.35, 1.7); break;
      case "bow-shot": playSound("pop", 0.6, 0.55 + (event.value ?? 50) / 250); playSound("dig.cloth", 0.5, 2.2); break;
      case "bow-empty": playSound("click", 0.4, 0.7); break;
      case "wake-roused": playSound("slam", 0.9, 0.7); playSound("mob.stonewake", 1, 0.8); break;
      case "wake-rears": playSound("mob.stonewake", 0.9, 1.25, mobAt(event.value)); break;
      case "squall-stoops": playSound("mob.squall", 1, 1.2, mobAt(event.value)); break;
      case "lightning": {
        // The crack of a near bolt comes with it; the thunder follows at the speed of sound, or a storybook version of it.
        const far = event.value ?? 40;
        if (far < 20) playSound("explode", 0.9 - far / 40, 1.7);
        window.setTimeout(() => playSound("thunder", Math.max(0.15, 1 - far / 95), 0.8 + (far % 7) * 0.04), far * 28);
        break;
      }
      case "daystar-kindled": playSound("chime.glass", 0.9, 0.5); playSound("swell", 0.5, 1.4); break;
      case "daystar-swell": playSound("chime.glass", 0.7, 0.5 + (event.value ?? 0) / 100); break;
      case "daystar-cold": playSound("click", 0.4, 0.6); break;
      case "daystar-guttered": playSound("chime.soft", 0.8, 0.45); break;
      case "daybreak": playSound("daybreak", 1, 1); break;
      case "dusk-returned": playSound("chime.bell", 0.8, 0.6); break;
      case "wake-slam": playSound("slam", 1, 1, mobAt(Number(event.subject))); break;
      case "wake-hurl": playSound("dig.stone", 0.9, 0.6, mobAt(Number(event.subject))); break;
      case "boulder-burst": playSound("dig.stone", 1, 0.5); playSound("fall", 0.6, 0.7); break;
      case "hearth-return": playSound("levelup", 0.6, 0.7); break;
      case "skyflare-lit": playSound("fall", 0.5, 1.9); playSound("dig.cloth", 0.35, 2.2); break;
      case "skyflare-damp": playSound("click", 0.3, 0.6); break;
      case "skyflare-burst": {
        // The crack comes late, by the distance, and a crackle of sparks after it.
        const far = event.value ?? 20;
        window.setTimeout(() => { playSound("explode", Math.max(0.2, 0.75 - far / 120), 1.9 + (far % 5) * 0.05); for (let crackle = 0; crackle < 5; crackle += 1) window.setTimeout(() => playSound("pop", Math.max(0.08, 0.3 - far / 200), 1.6 + crackle * 0.17), 140 + crackle * 85); }, far * 3);
        break;
      }
      case "hearth-cold": playSound("click", 0.3, 0.6); break;
      case "lever": playSound("click", 0.7, event.subject === "on" ? 0.85 : 0.65); break;
      case "relay": case "relay-set": {
        // Subject is the relay's "x,y,z"; value is what it now gives, or the wait it was set to.
        const [x, y, z] = (event.subject ?? "").split(",").map(Number);
        const position = [x, y, z].every((value) => Number.isFinite(value)) ? { x: x! + 0.5, y: y! + 0.1, z: z! + 0.5 } : undefined;
        if (event.kind === "relay") playSound("click", 0.22, event.value === 1 ? 1.7 : 1.4, position);
        else playSound("click", 0.6, 0.9 + (event.value ?? 0) * 0.12, position);
        break;
      }
      case "shunt-out": case "shunt-in": case "shunt-jammed": {
        // Subject is the shunt's "x,y,z".
        const [x, y, z] = (event.subject ?? "").split(",").map(Number);
        const position = [x, y, z].every((value) => Number.isFinite(value)) ? { x: x! + 0.5, y: y! + 0.5, z: z! + 0.5 } : undefined;
        if (event.kind === "shunt-jammed") playSound("click", 0.6, 0.45, position);
        else playSound(event.kind === "shunt-out" ? "shunt.out" : "shunt.in", 0.9, pitch(tick, 0.05), position);
        break;
      }
      case "plate": playSound("click", 0.5, event.subject === "down" ? 0.55 : 0.75); break;
      case "bucket-filled": playSound("splash", 0.6, event.subject === "lava" ? 0.6 : 1.3); break;
      case "bucket-emptied": playSound("splash", 0.7, event.subject === "lava" ? 0.5 : 1.0); break;
      case "lava-set": playSound("splash", 0.5, 1.9); playSound("dig.gravel", 0.5, 0.6); break;
      case "screen-opened": case "screen-closed": playSound("click", 0.3, 1.2); break;
      default: break;
    }
  });
}

function updateListener(snapshot: CraftlandsSnapshot): void {
  if (audioContext === null) return;
  const listener = audioContext.listener;
  const p = snapshot.player.position;
  const fx = -Math.sin(snapshot.player.yaw);
  const fz = -Math.cos(snapshot.player.yaw);
  if ("positionX" in listener && listener.positionX !== undefined) {
    listener.positionX.value = p.x; listener.positionY.value = p.y + snapshot.player.eyeHeight; listener.positionZ.value = p.z;
    listener.forwardX.value = fx; listener.forwardY.value = 0; listener.forwardZ.value = fz;
    listener.upX.value = 0; listener.upY.value = 1; listener.upZ.value = 0;
  }
}

// --- Options (persisted per browser) -------------------------------------------------------

interface Options { distance: number; fov: number; sensitivity: number; volume: number; shadows: number; music: number; invert: number; bob: number; far: number; clouds: number; hop: number; }
const OPTION_KEYS = ["distance", "fov", "sensitivity", "volume", "shadows", "music", "invert", "bob", "far", "clouds", "hop"] as const;
/** Settings that are a switch, not an amount, and what each position is called. */
const SWITCHES: Readonly<Partial<Record<keyof Options, readonly [string, string]>>> = { shadows: ["off", "on"], invert: ["as it moves", "inverted"], bob: ["still", "on"], far: ["off", "on"], clouds: ["off", "on"], hop: ["left to you", "hopped for you"] };
const OPTIONS_KEY = "craftlands:options";
let forcedSquint = false;
let padSquint = false;
let touchSquint = false;
/** Whether the wayfarer is narrowing their eyes at something far off: C held (or a test holding it for them). */
/** The easel's working copy of the picture, the paint in hand, and which paints may be taken up. */
let easelCells: string[] = [...BLANK_HANGING];
let easelPaint = 8;
let easelToHand: readonly boolean[] = [];

function openEasel(cells: string, paints: readonly boolean[]): void {
  easelCells = [...cells];
  easelToHand = paints;
  // Start with a paint that is to hand: the one last used if it still is, else the darkest there is, else bare cloth.
  if (!easelToHand[easelPaint]) { easelPaint = 0; for (let index = 8; index >= 1; index -= 1) if (easelToHand[index]) { easelPaint = index; break; } }
  drawEasel();
}

function drawEasel(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#easel-canvas");
  const context = canvas?.getContext("2d") ?? null;
  if (context !== null) for (let index = 0; index < easelCells.length; index += 1) {
    context.fillStyle = `#${(HANGING_PAINTS[parseInt(easelCells[index]!, 16)]?.color ?? 0).toString(16).padStart(6, "0")}`;
    context.fillRect(index % HANGING_SIZE, Math.floor(index / HANGING_SIZE), 1, 1);
  }
  for (const swatch of document.querySelectorAll<HTMLButtonElement>("#easel-paints button")) {
    const index = Number(swatch.dataset["paint"]);
    swatch.disabled = !easelToHand[index];
    swatch.classList.toggle("chosen", index === easelPaint);
  }
}

function squinting(): boolean { return forcedSquint || padSquint || touchSquint || held.has("KeyC"); }

/** Fills the journal from the world as it stands and shows it over the pause menu. */
function openJournal(): void {
  const screen = document.querySelector<HTMLElement>("#journal");
  const snapshot = game?.snapshot();
  if (screen === null || snapshot === undefined) return;
  const entry = (list: HTMLElement, image: string, title: string, text: string, state: string, place = ""): void => {
    const row = document.createElement("li");
    if (state !== "") row.className = state;
    if (place !== "") { row.dataset["place"] = place; row.title = "Make this your heading, or give it up"; }
    const slot = document.createElement("i"); slot.className = "slot"; if (image !== "") slot.style.backgroundImage = `url("${image}")`;
    const words = document.createElement("div");
    const name = document.createElement("b"); name.textContent = title;
    const note = document.createElement("span"); note.textContent = text;
    words.append(name, note); row.append(slot, words); list.append(row);
  };
  const milestones = requireElement<HTMLElement>("#journal-milestones");
  milestones.replaceChildren();
  let done = 0;
  for (const milestone of MILESTONES) {
    const reached = snapshot.milestones.includes(milestone.id);
    if (reached) done += 1;
    entry(milestones, icons?.icon(milestone.icon ?? milestone.item) ?? "", milestone.title, milestone.description, reached ? "" : "open");
  }
  requireElement<HTMLElement>("#journal-milestone-count").textContent = `${done} of ${MILESTONES.length}`;
  const creatures = requireElement<HTMLElement>("#journal-creatures");
  creatures.replaceChildren();
  const kinds = Object.keys(MOB_NOTES) as MobKind[];
  let met = 0;
  for (const kind of kinds) {
    const definition = MOB_DEFINITIONS[kind];
    if (!snapshot.met.includes(kind)) { entry(creatures, "", "???", definition.hostile ? "Something of the dark, not yet met" : "Not yet met", "unmet"); continue; }
    met += 1;
    const treat = definition.favourite === null ? "" : ` Its treat: ${(itemByKey(definition.favourite)?.name ?? definition.favourite).toLowerCase()}.`;
    entry(creatures, icons?.tile(MOB_TILE[`${kind}Face` as keyof typeof MOB_TILE]) ?? "", definition.name, MOB_NOTES[kind] + treat, "");
  }
  requireElement<HTMLElement>("#journal-creature-count").textContent = `${met} of ${kinds.length}`;
  // The days: what was worth telling, latest day first; a long journey shows its last dozen days that had anything in them.
  const days = requireElement<HTMLElement>("#journal-days");
  days.replaceChildren();
  const told = new Map<number, string[]>();
  for (const note of game?.chronicle() ?? []) { const lines = told.get(note.day); if (lines === undefined) told.set(note.day, [note.text]); else lines.push(note.text); }
  for (const [day, lines] of [...told].sort((a, b) => b[0] - a[0]).slice(0, JOURNAL_DAYS)) {
    const row = document.createElement("li"); row.className = "day";
    const number = document.createElement("i"); number.className = "slot"; number.textContent = String(day);
    const words = document.createElement("div");
    const name = document.createElement("b"); name.textContent = day === snapshot.day ? `Day ${day} · today` : `Day ${day}`;
    words.append(name);
    for (const line of lines) { const text = document.createElement("span"); text.textContent = line; words.append(text); }
    row.append(number, words); days.append(row);
  }
  if (told.size === 0) entry(days, "", "Nothing yet to tell", "What you find and do is set down here, day by day", "nowhere");
  requireElement<HTMLElement>("#journal-day-count").textContent = told.size === 0 ? "" : told.size > JOURNAL_DAYS ? `the last ${JOURNAL_DAYS} of ${told.size}` : `${told.size} told`;
  // Places: every landmark found, then those a note has told of, each with the way to it from here.
  const places = requireElement<HTMLElement>("#journal-places");
  places.replaceChildren();
  const listed = game?.places() ?? [];
  const here = snapshot.realm === "gloam";
  const feet = snapshot.player.position;
  for (const place of listed) {
    const away = Math.hypot(place.x - feet.x, place.z - feet.z);
    const way = place.gloam !== here ? (place.gloam ? "In the Gloam" : "In the waking world") : away < 12 ? "Here" : `${Math.max(10, Math.round(away / 10) * 10)} paces to the ${bearingOf(place.x - feet.x, place.z - feet.z)}`;
    const bound = snapshot.heading === place.id;
    entry(places, icons?.icon(place.icon) ?? "", place.name, `${place.asksMet === 0 ? way : `${way} · ${place.asksMet === 1 ? "a good turn done" : `${place.asksMet} good turns done`}`}${bound ? " · your heading" : ""}`, [place.rumour ? "rumour" : "", bound ? "heading" : ""].filter((name) => name !== "").join(" "), place.id);
  }
  if (listed.length === 0) entry(places, "", "Nowhere yet", "Landmarks you come upon, or read of in a bottled note, are written here", "nowhere");
  const foundCount = listed.filter((place) => !place.rumour && place.kind !== "sign").length;
  const toldCount = listed.filter((place) => place.rumour).length;
  const markedCount = listed.filter((place) => place.kind === "sign").length;
  requireElement<HTMLElement>("#journal-place-count").textContent = [`${foundCount} found`, ...(toldCount === 0 ? [] : [`${toldCount} told of`]), ...(markedCount === 0 ? [] : [`${markedCount} marked`])].join(" · ");
  const stats = requireElement<HTMLElement>("#journal-stats");
  stats.replaceChildren();
  const figures: readonly (readonly [string, number | string])[] = [
    ["Day", snapshot.day], ["Landmarks found", snapshot.discovered], ["Country walked", `${game?.charted().size ?? 0} chunks`], ["Blocks broken", snapshot.stats.mined], ["Blocks set", snapshot.stats.placed],
    ["Things made", snapshot.stats.crafted], ["Meals eaten", snapshot.stats.eaten], ["Creatures felled", snapshot.stats.kills], ["Times fallen", snapshot.stats.deaths],
  ];
  for (const [label, value] of figures) { const term = document.createElement("dt"); term.textContent = label; const figure = document.createElement("dd"); figure.textContent = String(value); stats.append(term, figure); }
  screen.hidden = false;
}

/** Puts the journal away. Returns whether it was open. */
// --- The chart unrolled: a wide sheet of everywhere walked, opened over the pause menu as the journal is -------

/** What the country is made of where nobody has built: anything else standing in a cell is drawn on the sheet as the wayfarer's work. */
const WILD = new Set(["air", "stone", "grass_block", "dirt", "sand", "gravel", "snow_block", "snow", "sandstone", "short_grass", "dandelion", "poppy", "cactus", "dead_bush", "basalt", "rushes", "rush_stalk", "duskstone", "gloam_turf", "wispgrass", "starbloom", "peat", "floatleaf", "ribbonweed", "embercap", "ice", "clay", "sapling", "dewberry_bush", "dewberry_bush_ripe", "bedrock", "obsidian"]);
const wild = (block: ReturnType<typeof blockById>): boolean => block.liquid || block.fluid !== null || WILD.has(block.key) || block.key.endsWith("_ore") || block.key.endsWith("_log") || block.key.endsWith("_leaves");
/** The skyline last asked after, so a chunk's sixteen cells cost one taking. */
let heldSkyline: { key: string; cells: Uint8Array | undefined } = { key: "", cells: undefined };
/** What has been built in a cell, as a tone and the height it stands to; null where the country is as it was made. */
function builtTone(x: number, z: number): readonly [number, number, number, number] | null {
  const world = game?.world;
  if (world === undefined) return null;
  const cx = Math.floor(x / 16); const cz = Math.floor(z / 16);
  const key = `${cx},${cz}`;
  if (heldSkyline.key !== key) heldSkyline = { key, cells: world.skylineNow(cx, cz) };
  const cells = heldSkyline.cells;
  if (cells === undefined) return null;
  const at = ((((Math.floor(z) % 16) + 16) % 16 >> 2) * SKYLINE_CELLS + (((Math.floor(x) % 16) + 16) % 16 >> 2)) * SKYLINE_STRIDE;
  const ground = cells[at]!; const top = cells[at + 2]!;
  const standing = top > ground ? blockById(cells[at + 3]!) : null;
  const made = standing !== null && !wild(standing) ? standing : !wild(blockById(cells[at + 1]!)) ? blockById(cells[at + 1]!) : null;
  if (made === null) return null;
  return [(made.color >> 16) & 255, (made.color >> 8) & 255, made.color & 255, made === standing ? top : ground];
}

/** What the land looks like on the sheet at a column: a tone, and the height it is shaded by (-1 for none). */
const sheetLand: SheetLand = {
  stamp(key) { return game?.world.skylineStamp(key) ?? 0; },
  tone(x, z) {
    const generator = game?.world.generator;
    if (generator === undefined) return [0xd6, 0xc3, 0x93, -1];
    const built = builtTone(x, z);
    if (built !== null) return built;
    if (realmAt(z) === "gloam") {
      const upper = generator.surveyIsle(x, z, 1);
      const isle = upper >= 0 ? upper : generator.surveyIsle(x, z, 0);
      if (isle < 0) return [0x1b, 0x1d, 0x33, -1];
      return (isle & 1) === 1 ? [0x4c, 0x86, 0x8a, isle >> 9] : [0x6a, 0x6c, 0x8e, isle >> 9];
    }
    const packed = generator.survey(x, z);
    const height = Math.floor(packed / 16); const biome = packed % 16;
    if (height < SEA_LEVEL) {
      if (biome === BIOME.snowy) return [0xbf, 0xd9, 0xea, -1];
      if (biome === BIOME.fen) return [0x4f, 0x8a, 0x78, -1];
      const deep = Math.min(1, (SEA_LEVEL - height) / 14);
      return [0x4f - 0x28 * deep, 0x93 - 0x37 * deep, 0xd6 - 0x2e * deep, -1];
    }
    // Woods are dappled: every few cells a darker one.
    const dapple = (biome === BIOME.forest || biome === BIOME.birchForest) && (Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1) < 0.4 ? 0.86 : 1;
    const tone: readonly [number, number, number] = biome === BIOME.beach ? [0xe2, 0xd4, 0x9a] : biome === BIOME.forest ? [0x45, 0x8f, 0x3c] : biome === BIOME.birchForest ? [0xc2, 0xa2, 0x3e]
      : biome === BIOME.desert ? [0xe6, 0xcf, 0x8a] : biome === BIOME.snowy ? [0xee, 0xf3, 0xf5] : biome === BIOME.mountains ? (height >= 104 ? [0xee, 0xf3, 0xf5] : height >= 86 ? [0x8f, 0x8f, 0x8c] : [0x86, 0xa8, 0x5e])
      : biome === BIOME.fen ? [0x6f, 0x9a, 0x4e] : [0x7d, 0xb8, 0x4c];
    return [tone[0] * dapple, tone[1] * dapple, tone[2] * dapple, height];
  },
};
let sheet: Sheet | null = null;
let sheetSeed = Number.NaN;
const atlasView = { x: 0, z: 0, fold: 1 };
let atlasMarks: { id: string; name: string; kind: string; left: number; top: number }[] = [];
let atlasDrawn = 0;
const NO_CHUNKS: ReadonlySet<string> = new Set();
/** The tick of the last save the browser refused, until one is kept. */
let saveFailedTick: number | null = null;

function drawAtlas(): void {
  const snapshot = game?.snapshot();
  const screen = document.querySelector<HTMLElement>("#atlas");
  if (game === null || snapshot === undefined || screen === null || screen.hidden) return;
  const canvas = requireElement<HTMLCanvasElement>("#atlas-canvas");
  if (sheet === null || sheetSeed !== snapshot.seed) { sheet = createSheet(canvas, sheetLand); sheetSeed = snapshot.seed; }
  const carried = snapshot.inventory.some((slot) => slot?.key === "chart");
  const scale = CHART_SCALES[atlasView.fold] ?? 4;
  heldSkyline = { key: "", cells: undefined };
  atlasDrawn = sheet.draw({ centreX: atlasView.x, centreZ: atlasView.z, scale }, carried ? game.charted() : NO_CHUNKS);
  requireElement<HTMLElement>("#atlas-none").hidden = carried;
  screen.classList.toggle("far", scale > 4);
  const left = atlasView.x - (SHEET_WIDTH / 2) * scale; const top = atlasView.z - (SHEET_HEIGHT / 2) * scale;
  const spot = (x: number, z: number): readonly [number, number] => [((x - left) / scale / SHEET_WIDTH) * 100, ((z - top) / scale / SHEET_HEIGHT) * 100];
  const box = requireElement<HTMLElement>("#atlas-marks");
  box.replaceChildren();
  atlasMarks = [];
  const put = (id: string, kind: string, name: string, icon: string, x: number, z: number): void => {
    const [l, t] = spot(x, z);
    if (l < 1 || t < 1 || l > 99 || t > 99) return;
    const mark = document.createElement("i"); mark.className = `atlas-mark ${kind}${snapshot.heading === id ? " heading" : ""}`; if (kind !== "camp" && kind !== "fall") mark.dataset["place"] = id; mark.style.left = `${l.toFixed(2)}%`; mark.style.top = `${t.toFixed(2)}%`;
    if (icon !== "" && icons !== null) mark.style.backgroundImage = `url("${icons.icon(icon)}")`;
    const label = document.createElement("b"); label.textContent = name; mark.append(label);
    box.append(mark);
    atlasMarks.push({ id, name, kind, left: l, top: t });
    labels.push({ label, rank: snapshot.heading === id ? 0 : kind === "found" ? 1 : kind === "sign" ? 2 : kind === "camp" ? 3 : 4 });
  };
  const labels: { label: HTMLElement; rank: number }[] = [];
  if (carried) {
    const gloam = snapshot.realm === "gloam";
    for (const place of game.places()) if (place.gloam === gloam) put(place.id, place.rumour ? "rumour" : place.kind === "sign" ? "sign" : "found", place.name, place.icon, place.x, place.z);
    for (const mark of snapshot.waymarks) if (mark.kind === "camp" || mark.kind === "fall") put(mark.id, mark.kind, mark.name, mark.icon, mark.x, mark.z);
  }
  // Where names would lie over one another the lesser gives way, and shows when the pointer is on its mark.
  const lying: DOMRect[] = [];
  for (const { label } of labels.sort((a, b) => a.rank - b.rank)) {
    const rect = label.getBoundingClientRect();
    if (rect.width === 0) continue;
    if (lying.some((other) => rect.left < other.right && other.left < rect.right && rect.top < other.bottom && other.top < rect.bottom)) label.classList.add("crowded"); else lying.push(rect);
  }
  const you = requireElement<HTMLElement>("#atlas-you");
  const [yl, yt] = spot(snapshot.player.position.x, snapshot.player.position.z);
  you.hidden = yl < 0 || yt < 0 || yl > 100 || yt > 100;
  you.style.left = `${yl.toFixed(2)}%`; you.style.top = `${yt.toFixed(2)}%`;
  you.style.transform = `rotate(${(-snapshot.player.yaw).toFixed(3)}rad)`;
  const walked = game.charted().size;
  requireElement<HTMLElement>("#atlas-scale").textContent = carried ? `${SHEET_WIDTH * scale} paces across · ${walked} ${walked === 1 ? "chunk" : "chunks"} walked` : "";
  requireElement<HTMLButtonElement>("#atlas-in").disabled = atlasView.fold <= 0;
  requireElement<HTMLButtonElement>("#atlas-out").disabled = atlasView.fold >= CHART_SCALES.length - 1;
}

function openAtlas(): void {
  const screen = document.querySelector<HTMLElement>("#atlas");
  const snapshot = game?.snapshot();
  if (screen === null || snapshot === undefined) return;
  atlasView.x = snapshot.player.position.x; atlasView.z = snapshot.player.position.z; atlasView.fold = 1;
  screen.hidden = false;
  drawAtlas();
}

function closeAtlas(): boolean {
  const screen = document.querySelector<HTMLElement>("#atlas");
  if (screen === null || screen.hidden) return false;
  screen.hidden = true;
  return true;
}

/** Folds the sheet nearer (-1) or farther (+1). */
function foldAtlas(step: number): void {
  const fold = Math.max(0, Math.min(CHART_SCALES.length - 1, atlasView.fold + step));
  if (fold === atlasView.fold) return;
  atlasView.fold = fold;
  playSound("click", 0.4, step < 0 ? 1.2 : 0.9);
  drawAtlas();
}

function wireAtlas(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-atlas]")) {
    listen(button, "click", (() => { unlockAudio(); playSound("click", 0.6, 1); if (button.dataset["atlas"] === "open") { overPlay = false; openAtlas(); } else if (closeAtlas()) backToPlay(); }) as EventListener);
  }
  listen(requireElement<HTMLElement>("#atlas-in"), "click", (() => foldAtlas(-1)) as EventListener);
  listen(requireElement<HTMLElement>("#atlas-out"), "click", (() => foldAtlas(1)) as EventListener);
  listen(requireElement<HTMLElement>("#atlas-home"), "click", (() => { const at = game?.snapshot().player.position; if (at === undefined) return; atlasView.x = at.x; atlasView.z = at.z; playSound("click", 0.4, 1); drawAtlas(); }) as EventListener);
  // Where there is no key to hand, a tap on the small chart unrolls the wide one, and Done goes back to play.
  listen(requireElement<HTMLElement>("#chart"), "click", (() => {
    const snapshot = game?.snapshot();
    if (!touchMode || snapshot === undefined || snapshot.phase !== "playing" || snapshot.screen !== "none") return;
    unlockAudio(); playSound("click", 0.6, 1);
    game?.press("escape");
    overPlay = true;
    stepTestFrame();
    openAtlas();
  }) as EventListener);
  // The sheet is dragged about under the hand, and the wheel folds it. A press on a place makes it the heading, or gives it up.
  const sheetBox = requireElement<HTMLElement>("#atlas-sheet");
  listen(requireElement<HTMLElement>("#atlas-marks"), "mousedown", ((event: MouseEvent) => {
    const id = (event.target as HTMLElement | null)?.closest<HTMLElement>(".atlas-mark[data-place]")?.dataset["place"];
    if (id === undefined || game === null) return;
    event.preventDefault(); event.stopPropagation();
    game.setHeading(game.snapshot().heading === id ? null : id);
    playSound("click", 0.5, 1.15);
    stepTestFrame();
    drawAtlas();
  }) as EventListener);
  listen(requireElement<HTMLElement>("#journal-places"), "click", ((event: MouseEvent) => {
    const id = (event.target as HTMLElement | null)?.closest<HTMLElement>("li[data-place]")?.dataset["place"];
    if (id === undefined || game === null) return;
    game.setHeading(game.snapshot().heading === id ? null : id);
    playSound("click", 0.5, 1.15);
    stepTestFrame();
    openJournal();
  }) as EventListener);
  let grip: { x: number; y: number } | null = null;
  let owed = false;
  listen(sheetBox, "mousedown", ((event: MouseEvent) => { if (event.button === 0) { grip = { x: event.clientX, y: event.clientY }; event.preventDefault(); } }) as EventListener);
  const drag = (x: number, y: number): void => {
    if (grip === null) return;
    const perPixel = ((CHART_SCALES[atlasView.fold] ?? 4) * SHEET_WIDTH) / Math.max(1, sheetBox.clientWidth);
    atlasView.x -= (x - grip.x) * perPixel; atlasView.z -= (y - grip.y) * perPixel;
    grip = { x, y };
    if (mode === "test") { drawAtlas(); return; }
    if (!owed) { owed = true; requestAnimationFrame(() => { owed = false; drawAtlas(); }); }
  };
  listen(document, "mousemove", ((event: MouseEvent) => {
    if (grip === null) return;
    if ((event.buttons & 1) === 0) { grip = null; return; }
    drag(event.clientX, event.clientY);
  }) as EventListener);
  listen(document, "mouseup", (() => { grip = null; }) as EventListener);
  // A finger drags it the same way.
  listen(sheetBox, "touchstart", ((event: TouchEvent) => { const touch = event.touches[0]; if (touch !== undefined) grip = { x: touch.clientX, y: touch.clientY }; }) as EventListener, { passive: true });
  listen(sheetBox, "touchmove", ((event: TouchEvent) => { const touch = event.touches[0]; if (touch === undefined || grip === null) return; event.preventDefault(); drag(touch.clientX, touch.clientY); }) as EventListener, { passive: false });
  listen(sheetBox, "touchend", (() => { grip = null; }) as EventListener);
  listen(sheetBox, "wheel", ((event: WheelEvent) => { event.preventDefault(); event.stopPropagation(); foldAtlas(event.deltaY > 0 ? 1 : -1); }) as EventListener, { passive: false });
}

function closeJournal(): boolean {
  const screen = document.querySelector<HTMLElement>("#journal");
  if (screen === null || screen.hidden) return false;
  screen.hidden = true;
  return true;
}

// The long view is on for play and off under test, where frames are counted and the land beyond the chunks is not the subject.
const options: Options = { distance: 6, fov: 70, sensitivity: 100, volume: 100, shadows: 1, music: 100, invert: 0, bob: 1, far: mode === "test" ? 0 : 1, clouds: mode === "test" ? 0 : 1, hop: touchMode && mode !== "test" ? 1 : 0 };

function loadOptions(): void {
  if (mode === "test") return;
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (raw === null) return;
    const parsed = JSON.parse(raw) as Partial<Record<keyof Options, unknown>>;
    for (const key of OPTION_KEYS) { if (parsed[key] === undefined || parsed[key] === null) continue; const value = Number(parsed[key]); if (Number.isFinite(value)) options[key] = value; }
  } catch { /* ignored */ }
}

function localStorageHasOptions(): boolean {
  try { return localStorage.getItem(OPTIONS_KEY) !== null; } catch { return false; }
}

function saveOptions(): void {
  if (mode === "test") return;
  try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(options)); } catch { /* ignored */ }
}

function applyOptions(): void {
  soundVolume = options.volume / 100;
  musicVolume = options.music / 100;
  renderer?.setBaseFov(options.fov);
  renderer?.setViewBob(options.bob >= 1);
  renderer?.setLongView(options.far >= 1);
  renderer?.setCloudShadows(options.clouds >= 1);
  renderer?.setShadows(options.shadows >= 1);
  game?.setAutoHop(options.hop >= 1);
  if (game !== null && game.inspectWorld().simulationDistance !== options.distance) game.setSimulationDistance(options.distance);
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-option]")) {
    const key = input.dataset["option"] as keyof Options;
    input.value = String(options[key]);
    const label = document.querySelector<HTMLElement>(`[data-option-value="${key}"]`);
    const names = SWITCHES[key];
    if (label !== null) label.textContent = names !== undefined ? names[options[key] >= 1 ? 1 : 0] : String(options[key]);
    const fill = (options[key] - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.parentElement?.style.setProperty("--fill", `${Math.round(fill * 100)}%`);
  }
}

function showWorldOptions(): void {
  const abroad = game === null || !game.snapshot().peaceful;
  for (const input of document.querySelectorAll<HTMLInputElement>('input[data-world="dusk"]')) {
    input.value = abroad ? "1" : "0";
    input.parentElement?.style.setProperty("--fill", abroad ? "100%" : "0%");
  }
  const label = document.querySelector<HTMLElement>('[data-world-value="dusk"]');
  if (label !== null) label.textContent = abroad ? "abroad" : "kept away";
}

function wireOptions(): void {
  wireAtlas();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-journal]")) {
    listen(button, "click", (() => { unlockAudio(); playSound("click", 0.6, 1); if (button.dataset["journal"] === "open") { overPlay = false; openJournal(); } else if (closeJournal()) backToPlay(); }) as EventListener);
  }
  const screen = requireElement<HTMLElement>("#options");
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-options]")) {
    listen(button, "click", (() => { unlockAudio(); playSound("click", 0.6, 1); screen.hidden = button.dataset["options"] !== "open"; if (screen.hidden) saveOptions(); else showWorldOptions(); }) as EventListener);
  }
  // One setting belongs to the world, not the player: whether anything hostile comes of its own accord.
  for (const input of document.querySelectorAll<HTMLInputElement>('input[data-world="dusk"]')) {
    listen(input, "input", (() => { game?.setPeaceful(Number(input.value) === 0); showWorldOptions(); }) as EventListener);
    listen(input, "change", (() => { playSound("click", 0.4, 1.2); }) as EventListener);
  }
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-option]")) {
    listen(input, "input", (() => { const key = input.dataset["option"] as keyof Options; options[key] = Number(input.value); applyOptions(); }) as EventListener);
    listen(input, "change", (() => { saveOptions(); playSound("click", 0.4, 1.2); }) as EventListener);
  }
}

function boot(): void {
  renderer = createCraftlandsRenderer(canvas, mode === "test");
  audio = createAudio();
  loadOptions();
  wireOptions();
  icons = createIconPainter(renderer.atlasCanvas);
  // The page icon is a grass block drawn from the painted atlas, like every other picture here.
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute("href", icons.icon("grass_block"));
  const taglines = ["A voxel wilderness, painted as you play", "Fell a tree. Build a bench. Hold back the dusk.", "Mind the sporecaps after sundown", "Every texel and every note made at runtime", "Somewhere below, the slate hides diamonds"];
  requireElement<HTMLElement>("#tagline").textContent = taglines[Math.floor((Date.now() / 60_000) % taglines.length)] ?? taglines[0]!;
  const help = requireElement<HTMLElement>("#help");
  listen(requireElement<HTMLButtonElement>("#btn-help"), "click", (() => { help.hidden = !help.hidden; }) as EventListener);
  listen(requireElement<HTMLButtonElement>("#btn-seed"), "click", (() => { const next = prompt("World seed (number)", String(game?.snapshot().seed ?? "")); if (next !== null && Number.isSafeInteger(Number(next)) && Number(next) > 0) { const url = new URL(location.href); url.searchParams.set("seed", next); location.href = url.toString(); } }) as EventListener);
  listen(requireElement<HTMLButtonElement>("#btn-postcard"), "click", (() => { void keepPostcard(); }) as EventListener);
  // Kept copies: the open world goes out as a file, and a file comes in to take its place (asked twice if one is there).
  const copyNote = requireElement<HTMLElement>("#worlds-note");
  const bringButton = requireElement<HTMLButtonElement>("#btn-import");
  let picker: HTMLInputElement | null = null;
  let offered: string | null = null;
  let offerTimer = 0;
  const withdraw = (): void => { offered = null; clearTimeout(offerTimer); bringButton.textContent = "Bring One In"; };
  const brought = (outcome: Readonly<{ ok: boolean; message: string }>): void => {
    withdraw();
    copyNote.textContent = outcome.ok ? `Brought in: ${outcome.message}` : outcome.message;
    if (outcome.ok && mode === "normal") location.reload();
  };
  const offer = (text: string): void => {
    const reading = readCopy(text);
    if (!reading.ok) { withdraw(); copyNote.textContent = reading.message; return; }
    if (worldCopy() === null) { brought(bringIn(text, false)); return; }
    offered = text;
    bringButton.textContent = `Replace World ${currentWorld}`;
    copyNote.textContent = `That is day ${reading.day} of seed ${reading.seed}. Press again to put it in place of World ${currentWorld}.`;
    clearTimeout(offerTimer);
    offerTimer = window.setTimeout(() => { if (offered !== null) { withdraw(); copyNote.textContent = ""; } }, 12_000);
  };
  listen(requireElement<HTMLButtonElement>("#btn-export"), "click", (() => {
    withdraw();
    const text = worldCopy();
    if (text === null) { copyNote.textContent = storedSaves ? `World ${currentWorld} has nothing saved to keep a copy of` : "This page keeps nothing between visits"; return; }
    const reading = readCopy(text);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = `craftlands-world-${currentWorld}-day-${reading.ok ? reading.day : 1}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    copyNote.textContent = `A copy of World ${currentWorld} is in your downloads`;
  }) as EventListener);
  listen(bringButton, "click", (() => {
    if (offered !== null) { brought(bringIn(offered, true)); return; }
    // The picker is held on to until it answers: one nobody holds can be swept away while its dialog is still open, and its answer with it.
    const input = document.createElement("input");
    picker = input;
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (picker === input) picker = null;
      if (file === undefined) return;
      if (file.size > COPY_LIMIT) { copyNote.textContent = "That file is too large to be a world"; return; }
      void file.text().then(offer, () => { copyNote.textContent = "That file could not be read"; });
    });
    input.click();
  }) as EventListener);
  const chatForm = requireElement<HTMLFormElement>("#chat-form");
  const chatInput = requireElement<HTMLInputElement>("#chat-input");
  // The easel: press or drag on the cloth to lay the chosen paint; the paints under it are those whose dye is in the pack.
  const easelCanvas = requireElement<HTMLCanvasElement>("#easel-canvas");
  const easelPaints = requireElement<HTMLElement>("#easel-paints");
  HANGING_PAINTS.forEach((paint, index) => {
    const swatch = document.createElement("button");
    swatch.type = "button"; swatch.title = paint.name; swatch.setAttribute("aria-label", paint.name); swatch.dataset["paint"] = String(index);
    swatch.style.background = `#${paint.color.toString(16).padStart(6, "0")}`;
    listen(swatch, "click", (() => { easelPaint = index; drawEasel(); }) as EventListener);
    easelPaints.append(swatch);
  });
  let easelDown = false;
  const easelDab = (event: PointerEvent): void => {
    const box = easelCanvas.getBoundingClientRect();
    const column = Math.floor((event.clientX - box.left) / box.width * HANGING_SIZE); const row = Math.floor((event.clientY - box.top) / box.height * HANGING_SIZE);
    if (column < 0 || row < 0 || column >= HANGING_SIZE || row >= HANGING_SIZE) return;
    const digit = easelPaint.toString(16);
    if (easelCells[row * HANGING_SIZE + column] !== digit) { easelCells[row * HANGING_SIZE + column] = digit; drawEasel(); }
  };
  listen(easelCanvas, "pointerdown", ((event: PointerEvent) => { if (event.button !== 0) return; event.preventDefault(); easelDown = true; easelCanvas.setPointerCapture?.(event.pointerId); easelDab(event); }) as EventListener);
  listen(easelCanvas, "pointermove", ((event: PointerEvent) => { if (easelDown) easelDab(event); }) as EventListener);
  // A gamepad's menu cursor presses with plain mouse events: each press lays one pixel.
  listen(easelCanvas, "mousedown", ((event: MouseEvent) => { if (!event.isTrusted && event.button === 0) easelDab(event as PointerEvent); }) as EventListener);
  // The other button takes up the paint under the pointer, if it is one that is to hand.
  listen(easelCanvas, "contextmenu", ((event: MouseEvent) => {
    event.preventDefault();
    const box = easelCanvas.getBoundingClientRect();
    const column = Math.floor((event.clientX - box.left) / box.width * HANGING_SIZE); const row = Math.floor((event.clientY - box.top) / box.height * HANGING_SIZE);
    const paint = parseInt(easelCells[row * HANGING_SIZE + column] ?? "", 16);
    if (Number.isInteger(paint) && easelToHand[paint]) { easelPaint = paint; drawEasel(); }
  }) as EventListener);
  for (const kind of ["pointerup", "pointercancel"]) listen(easelCanvas, kind, (() => { easelDown = false; }) as EventListener);
  listen(requireElement<HTMLButtonElement>("#easel-wash"), "click", (() => { easelCells = [...BLANK_HANGING]; drawEasel(); }) as EventListener);
  listen(requireElement<HTMLFormElement>("#easel-form"), "submit", ((event: Event) => { event.preventDefault(); game?.paintHanging(easelCells.join("")); stepTestFrame(); if (mode === "normal") lockPointer(); }) as EventListener);
  const signBox = requireElement<HTMLTextAreaElement>("#sign-input");
  listen(requireElement<HTMLFormElement>("#sign-form"), "submit", ((event: Event) => { event.preventDefault(); game?.writeSign(signBox.value, requireElement<HTMLInputElement>("#sign-mark").checked); stepTestFrame(); if (mode === "normal") lockPointer(); }) as EventListener);
  // The page holds what the board holds: four lines of sixteen letters.
  listen(signBox, "input", (() => { const held = signBox.value.split("\n").slice(0, SIGN_LINES).map((line) => [...line].slice(0, SIGN_LINE_LENGTH).join("")).join("\n"); if (held !== signBox.value) signBox.value = held; }) as EventListener);
  listen(chatForm, "submit", ((event: Event) => { event.preventDefault(); game?.command(chatInput.value); chatInput.value = ""; stepTestFrame(); if (mode === "normal") lockPointer(); }) as EventListener);
  const loading = requireElement<HTMLElement>("#loading");
  const adapter = createCraftlandsHudAdapter(hud, (action) => {
    unlockAudio();
    playSound("click", 0.6, 1);
    const fromTitle = game?.snapshot().phase === "title";
    // A new world takes the place of the one saved here, so the button asks once before it does.
    if (fromTitle && action === "start" && (game?.snapshot().hasSave === true || peekWorld(currentWorld) !== null) && !replaceArmed) { armReplace(); return; }
    if (replaceArmed) disarmReplace();
    if (fromTitle && (action === "start" || action === "continue") && mode === "normal") {
      // Paint the loading screen before the synchronous terrain build freezes the main thread for a moment.
      loading.hidden = false;
      loading.style.backgroundImage = `url("${icons!.soil()}")`;
      loading.style.backgroundSize = "64px 64px";
      requestAnimationFrame(() => requestAnimationFrame(() => { if (action === "start") game?.start(); else game?.continueWorld(); lockPointer(); }));
      return;
    }
    if (action === "start") game?.start();
    if (action === "continue") game?.continueWorld();
    if (action === "respawn") game?.press("respawn");
    if (action === "close-panel") game?.press("escape");
    if (action === "quit") game?.press("quit");
    if (action === "save") game?.press("save");
    if (action === "mode") { const current = game?.snapshot().mode; game?.setMode(current === "creative" ? "survival" : "creative"); }
    stepTestFrame();
    if (mode === "normal" && (action === "start" || action === "continue" || action === "respawn")) lockPointer();
  });
  game = createCraftlandsGame({ renderer, hudAdapter: adapter, saveAdapter: createSaveAdapter(), testMode: mode === "test", audio, ...worldSeed(), ...(Number.isSafeInteger(distanceParam) && distanceParam > 0 ? { simulationDistance: distanceParam } : {}) });
  wireSounds(game);
  {
    const bound = game;
    padControls = installGamepadControls(requireElement<HTMLElement>("#pad-cursor"), {
      snapshot: () => bound.snapshot(),
      press: (action) => bound.press(action),
      setMove: (x, z) => bound.setMove(x, z),
      setHeld: (patch) => bound.setHeld(patch),
      look: (yaw, pitch) => bound.look(yaw, options.invert >= 1 ? -pitch : pitch),
      sensitivity: () => options.sensitivity / 100 * (squinting() ? 0.35 : 1),
      squint: (on) => { padSquint = on; },
      back: () => {
        if (closeAtlas() || closeJournal()) { overPlay = false; return; }
        const optionsScreen = document.querySelector<HTMLElement>("#options");
        if (optionsScreen !== null && !optionsScreen.hidden) { optionsScreen.hidden = true; saveOptions(); return; }
        const snapshot = bound.snapshot();
        if (snapshot.phase === "paused") bound.press("continue");
        else if (snapshot.phase === "playing") bound.press("escape");
      },
      onGesture: () => unlockAudio(),
    });
  }
  if (touchMode) {
    const bound = game;
    touchControls = installTouchControls(requireElement<HTMLElement>("#touch"), canvas, {
      snapshot: () => bound.snapshot(),
      press: (action) => { bound.press(action); stepTestFrame(); },
      setMove: (x, z) => bound.setMove(x, z),
      setHeld: (patch) => { bound.setHeld(patch); stepTestFrame(); },
      look: (yaw, pitch) => bound.look(yaw, options.invert >= 1 ? -pitch : pitch),
      sensitivity: () => options.sensitivity / 100 * (squinting() ? 0.35 : 1),
      onGesture: () => unlockAudio(),
      squint: (on) => { touchSquint = on; stepTestFrame(); },
    });
    requireElement<HTMLElement>("#touch").hidden = false;
    // Phones: shorter render distance by default unless the user already chose one.
    if (!Number.isSafeInteger(distanceParam) && !localStorageHasOptions()) { options.distance = 4; options.shadows = 0; options.far = 0; options.clouds = 0; }
  }
  if (Number.isSafeInteger(distanceParam) && distanceParam > 0) options.distance = distanceParam;
  else if (mode === "test") options.distance = game.inspectWorld().simulationDistance;
  applyOptions();
  if (mode === "test") {
    queueMicrotask(() => renderNow());
    // Under test a frame is drawn when the renderer is inspected; this draws it too for whoever is merely watching.
    const idle = (): void => {
      if (disposed) return;
      if (performance.now() - steppedAt > 120) renderer?.flush();
      raf = requestAnimationFrame(idle);
    };
    raf = requestAnimationFrame(idle);
    return;
  }
  lastTime = performance.now();
  const frame = (time: number): void => {
    if (disposed || game === null) return;
    const seconds = Math.min(0.1, Math.max(0, (time - lastTime) / 1_000));
    frameSeconds = frameSeconds * 0.9 + seconds * 0.1;
    lastTime = time;
    padControls?.poll(seconds);
    game.advance(seconds);
    game.present(time);
    const snapshot = game.snapshot();
    updateListener(snapshot);
    updateMusic(snapshot, seconds);
    updateRain(snapshot);
    updateAmbience(snapshot);
    statusElement.textContent = statusLine(snapshot);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

const handle: CraftlandsHandle = Object.freeze({
  get ready() { return !disposed && game?.inspectRuntime().lifecycleState === "running"; },
  get screenshotReady() { renderer?.flush(); return renderer?.screenshotReady ?? false; },
  get mode() { return mode; },
  get status() { return statusElement.textContent ?? ""; },
  start() { game?.start(); stepTestFrame(); },
  continueWorld() { game?.continueWorld(); stepTestFrame(); },
  dispose() {
    if (disposed) return;
    disposed = true;
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    if (pointerLocked()) document.exitPointerLock();
    touchControls?.dispose();
    touchControls = null;
    padControls?.dispose();
    padControls = null;
    game?.dispose();
    for (const remove of removers.splice(0)) remove();
    held.clear();
    statusElement.textContent = "Craftlands disposed";
  },
  setMove(x: number, z: number) { game?.setMove(x, z); },
  setLook(yaw: number, pitch: number) { game?.setLook(yaw, pitch); },
  look(deltaYaw: number, deltaPitch: number) { game?.look(deltaYaw, deltaPitch); },
  setHeld(patch: Partial<HeldInput>) { game?.setHeld(patch); },
  press(action: Action) { game?.press(action); },
  clickSlot(container: SlotContainer, index: number, button: "left" | "right" = "left", shift = false) { game?.clickSlot(container, index, button, shift); },
  fillRecipe(index: number, all = false) { return game?.fillRecipe(index, all) ?? false; },
  beltSwap(container: SlotContainer, index: number, belt: number) { return game?.beltSwap(container, index, belt) ?? false; },
  gatherStack(index: number) { return game?.gatherStack(index) ?? false; },
  writeSign(text: string, mark = false) { const done = game?.writeSign(text, mark) ?? false; stepTestFrame(); return done; },
  paintHanging(cells: string) { const done = game?.paintHanging(cells) ?? false; stepTestFrame(); return done; },
  trade(index: number, all = false) { return game?.trade(index, all) ?? false; },
  tidy(container: "inventory" | "chest" = "inventory") { return game?.tidy(container) ?? false; },
  stow() { return game?.stowPack() ?? false; },
  setHeading(id: string | null) { const done = game?.setHeading(id) ?? false; stepTestFrame(); return done; },
  inspectChart() {
    const open = document.querySelector<HTMLElement>("#atlas")?.hidden === false;
    return { open, carried: game?.snapshot().inventory.some((slot) => slot?.key === "chart") ?? false, scale: CHART_SCALES[atlasView.fold] ?? 4, centre: [atlasView.x, atlasView.z] as const, walked: game?.charted().size ?? 0, drawn: open ? atlasDrawn : 0, marks: open ? atlasMarks : [] };
  },
  answerAsk() { return game?.answerAsk() ?? false; },
  command(text: string) { game?.command(text); },
  give(key: string, count: number, damage?: number) { game?.give(key, count, damage); },
  setMode(next: GameMode) { game?.setMode(next); },
  setOption(key: keyof Options, value: number) { options[key] = value; applyOptions(); stepTestFrame(); },
  inspectOptions() { return Object.freeze({ ...options, musicLevel: 0.5 * soundVolume * musicVolume }); },
  squint(on: boolean) { forcedSquint = on; stepTestFrame(); },
  advance(seconds: number) { padControls?.poll(seconds); const steps = game?.advance(seconds) ?? 0; renderNow(); return steps; },
  loadScenario(id: Scenario) { game?.loadScenario(id); game?.advance(1 / 60); renderNow(); },
  setTimeOfDay(fraction: number) { game?.setTimeOfDay(fraction); game?.advance(1 / 60); renderNow(); },
  snapshot() { if (game === null) throw new Error("Craftlands is not booted"); return game.snapshot(); },
  events() { return game?.events() ?? Object.freeze([]); },
  errors() { const runtime = game?.errors().map((error) => Object.freeze({ source: "runtime", message: `${error.code}: ${error.message} [${error.operation} ${error.featureId ?? ""} tick ${error.tick ?? "?"}] ${JSON.stringify(error.context ?? [])}` })) ?? []; const rules = game?.ruleFailures().map((failure) => Object.freeze({ source: `rules@${failure.tick}`, message: failure.message })) ?? []; return Object.freeze([...hostErrors, ...runtime, ...rules]); },
  inspectRuntime() { return game?.inspectRuntime() ?? null; },
  inspectRenderer() { return game?.inspectRenderer() ?? null; },
  inspectWorld() { return game?.inspectWorld() ?? null; },
  nearestLandmark(kind?: StructureKind) { return game?.nearestLandmark(kind) ?? null; },
  blockAt(x: number, y: number, z: number) { return game?.blockAt(x, y, z) ?? "air"; },
  skylineAt(x: number, z: number) { return game?.skylineAt(x, z) ?? null; },
  inspectSave() { return game?.inspectSave() ?? null; },
  inspectAmbience() { return game === null ? null : ambienceOf(game.snapshot()); },
  inspectMusic() { return game === null ? null : chooseMusic(game.snapshot()); },
  inspectPlaces() { return game?.places() ?? []; },
  inspectChronicle() { return game?.chronicle() ?? []; },
  openFacing(x: number, z: number) { return game?.openFacing(x, z) ?? 0; },
  async postcard() { const card = await postcard(); return card === null ? null : Object.freeze({ name: card.name, caption: card.caption, width: card.width, height: card.height, bytes: card.blob.size }); },
  exportWorld() { return worldCopy(); },
  importWorld(text: string, replace = false) { return bringIn(String(text), replace === true); },
  inspectGamepad() { return padControls?.inspect() ?? null; },
  inspectInventory() { return game?.inspectInventory() ?? null; },
  inspectTouch() { return touchControls === null ? Object.freeze({ enabled: touchMode, moveTouch: false, lookTouch: false, holding: null, sneaking: false, squinting: false }) : Object.freeze({ enabled: true, ...touchControls.inspect() }); },
  inspectLeaks() { return Object.freeze({ hostListeners: removers.length, rafActive: raf !== null, pointerLocked: pointerLocked(), hostDisposed: disposed, game: game?.inspectLeaks() ?? null }); },
});

window.__CRAFTLANDS__ = handle;
boot();

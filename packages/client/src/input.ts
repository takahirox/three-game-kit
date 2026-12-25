import {
  defineFeatureConfiguration,
  type ClientFeatureDescriptor,
  type ClientFeatureSetupContext,
} from "@three-game-kit/core";
import {
  IDLE_MOVEMENT_COMMAND,
  createMovementCommand,
  type MovementCommand,
} from "@three-game-kit/shared";

export const DEFAULT_SEMANTIC_ACTION_CAPACITY = 32;

export class MovementInputDisposedError extends Error {
  readonly code = "movement-input-disposed";

  constructor() {
    super("Movement input has been disposed");
    this.name = "MovementInputDisposedError";
  }
}

export class SemanticActionInputDisposedError extends Error {
  readonly code = "semantic-action-input-disposed";

  constructor() {
    super("Semantic action input has been disposed");
    this.name = "SemanticActionInputDisposedError";
  }
}

export interface MovementCommandSource {
  sample(): MovementCommand;
}

export interface MovementInput extends MovementCommandSource {
  setMovement(command: MovementCommand): void;
  setMovement(x: number, z: number): void;
  reset(): void;
  dispose(): void;
}

function immutableMovementCommand(command: MovementCommand): MovementCommand {
  if (
    typeof command !== "object" ||
    command === null ||
    command.kind !== "move"
  ) {
    throw new TypeError("Movement commands must have kind move");
  }
  return createMovementCommand(command.x, command.z);
}

function throwDisposed(): never {
  throw new MovementInputDisposedError();
}

export function createMovementInput(
  initial: MovementCommand = IDLE_MOVEMENT_COMMAND,
): MovementInput {
  let current = immutableMovementCommand(initial);
  let disposed = false;

  function requireActive(): void {
    if (disposed) throwDisposed();
  }

  function setMovement(command: MovementCommand): void;
  function setMovement(x: number, z: number): void;
  function setMovement(
    commandOrX: MovementCommand | number,
    z?: number,
  ): void {
    requireActive();
    current =
      typeof commandOrX === "number"
        ? createMovementCommand(commandOrX, z as number)
        : immutableMovementCommand(commandOrX);
  }

  return Object.freeze({
    setMovement,
    sample(): MovementCommand {
      requireActive();
      return current;
    },
    reset(): void {
      requireActive();
      current = IDLE_MOVEMENT_COMMAND;
    },
    dispose(): void {
      if (disposed) return;
      current = IDLE_MOVEMENT_COMMAND;
      disposed = true;
    },
  });
}

export interface SemanticActionSource<Action extends string = string> {
  drain(): readonly Action[];
}

export interface SemanticActionInput<Action extends string = string>
  extends SemanticActionSource<Action> {
  press(action: Action): boolean;
  reset(): void;
  dispose(): void;
}

export interface SemanticActionInputOptions {
  readonly capacity?: number;
}

export function createSemanticActionInput<const Action extends string>(
  allowedActions: readonly Action[],
  options: SemanticActionInputOptions = {},
): SemanticActionInput<Action> {
  if (!Array.isArray(allowedActions) || allowedActions.length === 0) {
    throw new TypeError("Semantic action names must be a non-empty array");
  }
  const allowed = new Set<string>();
  for (const action of allowedActions) {
    if (
      typeof action !== "string" ||
      action.length === 0 ||
      allowed.has(action)
    ) {
      throw new TypeError(
        "Semantic action names must be unique non-empty strings",
      );
    }
    allowed.add(action);
  }
  if (
    typeof options !== "object" ||
    options === null ||
    (options.capacity !== undefined &&
      (!Number.isInteger(options.capacity) || options.capacity <= 0))
  ) {
    throw new TypeError(
      "Semantic action input capacity must be a positive integer",
    );
  }

  const capacity = options.capacity ?? DEFAULT_SEMANTIC_ACTION_CAPACITY;
  const queued: Action[] = [];
  let disposed = false;

  function requireActive(): void {
    if (disposed) throw new SemanticActionInputDisposedError();
  }

  return Object.freeze({
    press(action: Action): boolean {
      requireActive();
      if (typeof action !== "string" || !allowed.has(action)) {
        throw new TypeError("Semantic action is not allowed");
      }
      if (queued.length === capacity) return false;
      queued.push(action);
      return true;
    },
    drain(): readonly Action[] {
      requireActive();
      return Object.freeze(queued.splice(0, queued.length));
    },
    reset(): void {
      if (disposed) return;
      queued.length = 0;
    },
    dispose(): void {
      if (disposed) return;
      queued.length = 0;
      disposed = true;
    },
  });
}

export interface KeyboardMovementEvent {
  readonly code: string;
}

export type KeyboardMovementListener = (
  event: KeyboardMovementEvent,
) => void;

export type KeyboardMovementEventType = "keydown" | "keyup";

export interface KeyboardMovementListenerSource {
  addListener(
    type: KeyboardMovementEventType,
    listener: KeyboardMovementListener,
  ): void;
  removeListener(
    type: KeyboardMovementEventType,
    listener: KeyboardMovementListener,
  ): void;
}

export interface KeyboardMovementAdapter extends MovementCommandSource {
  dispose(): void;
}

const MOVEMENT_KEY_CODES = Object.freeze([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowLeft",
  "ArrowDown",
  "ArrowRight",
] as const);

const DIAGONAL_AXIS = Math.sqrt(0.5 - Number.EPSILON);

function isMovementKeyCode(code: string): boolean {
  return (MOVEMENT_KEY_CODES as readonly string[]).includes(code);
}

function anyPressed(pressed: ReadonlySet<string>, ...codes: string[]): boolean {
  return codes.some((code) => pressed.has(code));
}

export function createKeyboardMovementAdapter(
  listeners: KeyboardMovementListenerSource,
): KeyboardMovementAdapter {
  if (
    typeof listeners !== "object" ||
    listeners === null ||
    typeof listeners.addListener !== "function" ||
    typeof listeners.removeListener !== "function"
  ) {
    throw new TypeError("Keyboard movement listener source is invalid");
  }

  const addListener = listeners.addListener;
  const removeListener = listeners.removeListener;
  const input = createMovementInput();
  const pressed = new Set<string>();
  let disposed = false;

  function updateMovement(): void {
    const left = anyPressed(pressed, "KeyA", "ArrowLeft");
    const right = anyPressed(pressed, "KeyD", "ArrowRight");
    const forward = anyPressed(pressed, "KeyW", "ArrowUp");
    const backward = anyPressed(pressed, "KeyS", "ArrowDown");
    const x = Number(right) - Number(left);
    const z = Number(backward) - Number(forward);
    const scale = x !== 0 && z !== 0 ? DIAGONAL_AXIS : 1;
    input.setMovement(x * scale, z * scale);
  }

  const keyDown: KeyboardMovementListener = (event) => {
    if (disposed || !isMovementKeyCode(event?.code)) return;
    pressed.add(event.code);
    updateMovement();
  };
  const keyUp: KeyboardMovementListener = (event) => {
    if (disposed || !isMovementKeyCode(event?.code)) return;
    pressed.delete(event.code);
    updateMovement();
  };

  addListener.call(listeners, "keydown", keyDown);
  try {
    addListener.call(listeners, "keyup", keyUp);
  } catch (error) {
    disposed = true;
    pressed.clear();
    input.dispose();
    try {
      removeListener.call(listeners, "keydown", keyDown);
    } catch {}
    throw error;
  }

  return Object.freeze({
    sample(): MovementCommand {
      if (disposed) throwDisposed();
      return input.sample();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      pressed.clear();
      input.dispose();

      let cleanupError: unknown;
      try {
        removeListener.call(listeners, "keydown", keyDown);
      } catch (error) {
        cleanupError = error;
      }
      try {
        removeListener.call(listeners, "keyup", keyUp);
      } catch (error) {
        cleanupError ??= error;
      }
      if (cleanupError !== undefined) throw cleanupError;
    },
  });
}

export interface InputFeatureOptions {
  readonly input: MovementCommandSource;
  readonly publish: (command: MovementCommand) => void;
  readonly actions?: SemanticActionSource;
  readonly publishAction?: (action: string) => void;
}

type InputFeatureConfiguration = Readonly<Record<string, never>>;

const INPUT_FEATURE_CONFIGURATION =
  defineFeatureConfiguration<InputFeatureConfiguration>({
    defaultValue: () => Object.freeze({}),
    parse(input: unknown) {
      if (
        typeof input === "object" &&
        input !== null &&
        !Array.isArray(input) &&
        Object.keys(input).length === 0
      ) {
        return {
          ok: true,
          value: Object.freeze({}) as InputFeatureConfiguration,
        };
      }
      return {
        ok: false,
        issues: [{ path: [], code: "empty-object-required" }],
      };
    },
  });

export function createInputFeature(
  options: InputFeatureOptions,
): ClientFeatureDescriptor<InputFeatureConfiguration> {
  if (
    typeof options !== "object" ||
    options === null ||
    typeof options.input !== "object" ||
    options.input === null ||
    typeof options.input.sample !== "function" ||
    typeof options.publish !== "function"
  ) {
    throw new TypeError("Input feature options are invalid");
  }
  const hasActions = options.actions !== undefined;
  const hasActionPublisher = options.publishAction !== undefined;
  if (
    hasActions !== hasActionPublisher ||
    (hasActions &&
      (typeof options.actions !== "object" ||
        options.actions === null ||
        typeof options.actions.drain !== "function" ||
        typeof options.publishAction !== "function"))
  ) {
    throw new TypeError("Input feature action options are invalid");
  }

  const input = options.input;
  const sample = input.sample;
  const publish = options.publish;
  const actions = options.actions;
  const drain = actions?.drain;
  const publishAction = options.publishAction;
  let active = false;

  const contribution = Object.freeze({
    kind: "system" as const,
    id: "movement-input-sample",
    domain: "client-simulation" as const,
    phase: "action-sample" as const,
    priority: 0,
    run(): void {
      if (!active) return;
      const command = immutableMovementCommand(sample.call(input));
      if (!active) return;
      publish(command);
      if (
        actions === undefined ||
        drain === undefined ||
        publishAction === undefined
      ) {
        return;
      }
      const drained = drain.call(actions);
      if (!Array.isArray(drained)) {
        throw new TypeError("Semantic action source must drain an array");
      }
      for (const action of drained) {
        if (typeof action !== "string") {
          throw new TypeError("Semantic actions must be strings");
        }
        if (!active) return;
        publishAction(action);
      }
    },
  });

  return Object.freeze({
    id: "movement-input",
    description: "Samples movement and optionally drains semantic actions per tick",
    runtimeContributions: Object.freeze([contribution]),
    requires: Object.freeze([]),
    conflicts: Object.freeze([]),
    configuration: INPUT_FEATURE_CONFIGURATION,
    setup({ ledger }: ClientFeatureSetupContext<InputFeatureConfiguration>): void {
      active = true;
      try {
        ledger.activateSystem(contribution.id);
      } catch (error) {
        active = false;
        throw error;
      }
    },
    dispose(): void {
      active = false;
    },
  });
}

// --- Device adapters: a standard-mapping gamepad, a touch stick and a touch gesture ---------------
//
// These read no browser global and attach no listener: the consumer hands them what the browser
// reported (a Gamepad-shaped object, a touch's identifier and position, a clock reading) and gets
// back device-neutral values to bind to its own actions. That keeps them testable without a DOM
// and leaves event wiring, layout and bindings with the game.

/** The buttons of a W3C "standard" mapping gamepad, by their index in `Gamepad.buttons`. */
export const STANDARD_GAMEPAD_BUTTONS = Object.freeze([
  "a", "b", "x", "y", "lb", "rb", "lt", "rt", "back", "start", "l3", "r3", "up", "down", "left", "right",
] as const);
export type StandardGamepadButton = (typeof STANDARD_GAMEPAD_BUTTONS)[number];

/** The part of the browser's `Gamepad` the adapter reads. */
export interface GamepadLike {
  readonly connected?: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly Readonly<{ pressed: boolean; value: number }>[];
}

/** One reading of the pad: sticks with the dead zone taken out, and each button's state and edges. */
export interface StandardGamepadFrame {
  readonly leftX: number;
  readonly leftY: number;
  readonly rightX: number;
  readonly rightY: number;
  /** Down in this reading. */
  held(button: StandardGamepadButton): boolean;
  /** Down in this reading and up in the one before. */
  pressed(button: StandardGamepadButton): boolean;
  /** Up in this reading and down in the one before. */
  released(button: StandardGamepadButton): boolean;
}

export interface StandardGamepadAdapter {
  readonly disposed: boolean;
  /**
   * Reads the pad once; call it once a frame. Null while no pad is connected, and until a
   * connected pad is first touched: a pad lying on the desk never takes over from the keyboard.
   */
  poll(): StandardGamepadFrame | null;
  /** Forgets the pad: it must be touched again to engage, and nothing counts as held. */
  reset(): void;
  inspect(): Readonly<{ disposed: boolean; engaged: boolean; held: readonly StandardGamepadButton[] }>;
  dispose(): void;
}

export interface StandardGamepadAdapterOptions {
  /** Returns the pad to read, or null when there is none. See `readFirstConnectedGamepad`. */
  readonly read: () => GamepadLike | null;
  /** Stick travel ignored around the centre; what is left is rescaled to the full range. Default 0.18. */
  readonly deadZone?: number;
  /** An analogue button counts as down above this value. Default 0.5. */
  readonly pressThreshold?: number;
}

/** The first connected pad of a `navigator`-shaped source, or null. */
export function readFirstConnectedGamepad(
  source: Readonly<{ getGamepads?: () => ArrayLike<GamepadLike | null> }> | null | undefined,
): GamepadLike | null {
  if (source === null || source === undefined || typeof source.getGamepads !== "function") return null;
  const pads = source.getGamepads();
  for (let index = 0; index < pads.length; index += 1) {
    const pad = pads[index];
    if (pad !== null && pad !== undefined && pad.connected !== false) return pad;
  }
  return null;
}

export function createStandardGamepadAdapter(options: StandardGamepadAdapterOptions): StandardGamepadAdapter {
  if (typeof options !== "object" || options === null || typeof options.read !== "function") {
    throw new TypeError("Standard gamepad adapter options are invalid");
  }
  const deadZone = options.deadZone ?? 0.18;
  const pressThreshold = options.pressThreshold ?? 0.5;
  if (!Number.isFinite(deadZone) || deadZone < 0 || deadZone >= 1) throw new TypeError("Gamepad dead zone is invalid");
  if (!Number.isFinite(pressThreshold) || pressThreshold <= 0 || pressThreshold > 1) throw new TypeError("Gamepad press threshold is invalid");
  const read = options.read;
  const count = STANDARD_GAMEPAD_BUTTONS.length;
  const indexOf = new Map<string, number>(STANDARD_GAMEPAD_BUTTONS.map((name, index) => [name, index]));
  let before: readonly boolean[] = new Array<boolean>(count).fill(false);
  let engaged = false;
  let disposed = false;

  const settle = (value: number | undefined): number => {
    const v = value ?? 0;
    if (!Number.isFinite(v) || Math.abs(v) <= deadZone) return 0;
    return Math.sign(v) * Math.min(1, (Math.abs(v) - deadZone) / (1 - deadZone));
  };
  const index = (button: StandardGamepadButton): number => {
    const at = indexOf.get(button);
    if (at === undefined) throw new TypeError("Unknown standard gamepad button");
    return at;
  };
  const forget = (): void => {
    before = new Array<boolean>(count).fill(false);
    engaged = false;
  };

  return Object.freeze<StandardGamepadAdapter>({
    get disposed() { return disposed; },
    poll() {
      if (disposed) throw new Error("Standard gamepad adapter has been disposed");
      const pad = read();
      if (pad === null || pad === undefined || pad.connected === false) { forget(); return null; }
      const now: boolean[] = [];
      for (let at = 0; at < count; at += 1) {
        const button = pad.buttons[at];
        now.push(button !== undefined && (button.pressed === true || button.value > pressThreshold));
      }
      const leftX = settle(pad.axes[0]); const leftY = settle(pad.axes[1]);
      const rightX = settle(pad.axes[2]); const rightY = settle(pad.axes[3]);
      if (!engaged) {
        if (!now.some(Boolean) && leftX === 0 && leftY === 0 && rightX === 0 && rightY === 0) return null;
        engaged = true;
      }
      const earlier = before;
      before = now;
      return Object.freeze<StandardGamepadFrame>({
        leftX, leftY, rightX, rightY,
        held: (button) => now[index(button)] === true,
        pressed: (button) => { const at = index(button); return now[at] === true && earlier[at] !== true; },
        released: (button) => { const at = index(button); return now[at] !== true && earlier[at] === true; },
      });
    },
    reset() {
      if (disposed) throw new Error("Standard gamepad adapter has been disposed");
      forget();
    },
    inspect() {
      return Object.freeze({ disposed, engaged, held: Object.freeze(STANDARD_GAMEPAD_BUTTONS.filter((_, at) => before[at] === true)) });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      forget();
    },
  });
}

/** Where a touch stick stands: its axes in -1..1, how far it is pushed, and the knob's offset to draw. */
export interface TouchStickSample {
  readonly x: number;
  readonly z: number;
  /** 0 at rest, 1 at the rim or beyond. */
  readonly magnitude: number;
  /** The knob's offset from the stick's origin, clamped to the radius, in the units the positions were given in. */
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface TouchStick {
  readonly disposed: boolean;
  /** The identifier of the touch that holds the stick, or null. */
  readonly touchId: number | null;
  /** Where the holding touch came down, or null. */
  readonly origin: Readonly<{ x: number; y: number }> | null;
  /** Takes a touch as the stick's own if it has none; false if it is already held. */
  begin(touchId: number, x: number, y: number): boolean;
  /** The stick's reading for the holding touch's new position; null for any other touch. */
  move(touchId: number, x: number, y: number): TouchStickSample | null;
  /** Lets the stick go if this is its touch; true if it was. */
  end(touchId: number): boolean;
  reset(): void;
  dispose(): void;
}

const TOUCH_STICK_REST: TouchStickSample = Object.freeze({ x: 0, z: 0, magnitude: 0, offsetX: 0, offsetY: 0 });

function finiteTouch(touchId: number, x: number, y: number): void {
  if (!Number.isSafeInteger(touchId) || !Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError("Touch reading is invalid");
}

/** A floating virtual stick: it centres where its touch comes down and reads how far the touch has moved from there. */
export function createTouchStick(options: Readonly<{ readonly radius?: number }> = {}): TouchStick {
  if (typeof options !== "object" || options === null) throw new TypeError("Touch stick options are invalid");
  const radius = options.radius ?? 56;
  if (!Number.isFinite(radius) || radius <= 0) throw new TypeError("Touch stick radius is invalid");
  let id: number | null = null;
  let origin: Readonly<{ x: number; y: number }> | null = null;
  let disposed = false;
  const live = (): void => { if (disposed) throw new Error("Touch stick has been disposed"); };
  return Object.freeze<TouchStick>({
    get disposed() { return disposed; },
    get touchId() { return id; },
    get origin() { return origin; },
    begin(touchId, x, y) {
      live(); finiteTouch(touchId, x, y);
      if (id !== null) return false;
      id = touchId;
      origin = Object.freeze({ x, y });
      return true;
    },
    move(touchId, x, y) {
      live(); finiteTouch(touchId, x, y);
      if (id === null || touchId !== id || origin === null) return null;
      let dx = x - origin.x; let dy = y - origin.y;
      const length = Math.hypot(dx, dy);
      if (length === 0) return TOUCH_STICK_REST;
      if (length > radius) { dx *= radius / length; dy *= radius / length; }
      return Object.freeze({ x: dx / radius, z: dy / radius, magnitude: Math.min(1, length / radius), offsetX: dx, offsetY: dy });
    },
    end(touchId) {
      live();
      if (id === null || touchId !== id) return false;
      id = null; origin = null;
      return true;
    },
    reset() { live(); id = null; origin = null; },
    dispose() { disposed = true; id = null; origin = null; },
  });
}

/** How a touch that was followed from down to up turned out. */
export type TouchGestureOutcome = "tap" | "hold" | "drag";

export interface TouchGesture {
  readonly disposed: boolean;
  /** The identifier of the touch being followed, or null. */
  readonly touchId: number | null;
  /** Whether the followed touch has been confirmed as a long press. */
  readonly holding: boolean;
  /** The long-press delay, for the timer the consumer sets when a touch begins. */
  readonly holdMs: number;
  /** Follows a touch if none is followed; false if one already is. */
  begin(touchId: number, x: number, y: number, timeMs: number): boolean;
  /** How far the followed touch moved since its last reading; null for any other touch. */
  move(touchId: number, x: number, y: number): Readonly<{ dx: number; dy: number }> | null;
  /**
   * Call when the long-press delay has run (the consumer's own timer says when). True if the
   * followed touch is still down and has kept within the slop: it is now a hold. A touch that
   * dragged first has forfeited it.
   */
  confirmHold(): boolean;
  /** Ends the followed touch and says what it was; null for any other touch. */
  end(touchId: number, timeMs: number): TouchGestureOutcome | null;
  reset(): void;
  dispose(): void;
}

/**
 * Tells a tap from a long press from a drag for one touch at a time: the look-and-act half of a
 * touch scheme, where a drag turns the view, a quick tap uses and a press held still strikes.
 */
export function createTouchGesture(options: Readonly<{ readonly holdMs?: number; readonly tapSlop?: number }> = {}): TouchGesture {
  if (typeof options !== "object" || options === null) throw new TypeError("Touch gesture options are invalid");
  const holdMs = options.holdMs ?? 280;
  const tapSlop = options.tapSlop ?? 14;
  if (!Number.isFinite(holdMs) || holdMs <= 0) throw new TypeError("Touch gesture hold delay is invalid");
  if (!Number.isFinite(tapSlop) || tapSlop < 0) throw new TypeError("Touch gesture tap slop is invalid");
  let id: number | null = null;
  let last = { x: 0, y: 0 };
  let startMs = 0;
  let travelled = 0;
  let holding = false;
  let disposed = false;
  const live = (): void => { if (disposed) throw new Error("Touch gesture has been disposed"); };
  const clock = (timeMs: number): void => { if (!Number.isFinite(timeMs)) throw new TypeError("Touch gesture time is invalid"); };
  const forget = (): void => { id = null; holding = false; travelled = 0; };
  return Object.freeze<TouchGesture>({
    get disposed() { return disposed; },
    get touchId() { return id; },
    get holding() { return holding; },
    holdMs,
    begin(touchId, x, y, timeMs) {
      live(); finiteTouch(touchId, x, y); clock(timeMs);
      if (id !== null) return false;
      id = touchId; last = { x, y }; startMs = timeMs; travelled = 0; holding = false;
      return true;
    },
    move(touchId, x, y) {
      live(); finiteTouch(touchId, x, y);
      if (id === null || touchId !== id) return null;
      const dx = x - last.x; const dy = y - last.y;
      last = { x, y };
      travelled += Math.hypot(dx, dy);
      return Object.freeze({ dx, dy });
    },
    confirmHold() {
      live();
      if (id === null || travelled > tapSlop) return false;
      holding = true;
      return true;
    },
    end(touchId, timeMs) {
      live(); clock(timeMs);
      if (id === null || touchId !== id) return null;
      const outcome: TouchGestureOutcome = holding ? "hold" : timeMs - startMs < holdMs && travelled <= tapSlop ? "tap" : "drag";
      forget();
      return outcome;
    },
    reset() { live(); forget(); },
    dispose() { disposed = true; forget(); },
  });
}

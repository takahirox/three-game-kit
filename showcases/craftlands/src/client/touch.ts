/// <reference lib="dom" />
/**
 * Touch controls for phones and tablets: a floating joystick on the left half
 * (push to the rim to sprint), drag on the right half to look, tap to place / use, long-press to
 * mine / attack (or eat when holding food, draw a thornbow, raise a buckler), plus jump, sneak, squint,
 * inventory and pause buttons.
 * The host stays framework-neutral: this module only calls the game handle's public input methods.
 * The stick's reading and the telling of a tap from a long press from a drag are the kit's touch stick and
 * touch gesture; what is here is Craftlands' own: the listeners, the layout, and what each gesture does.
 */
import { createTouchGesture, createTouchStick } from "@three-game-kit/client/input";
import type { Action, CraftlandsSnapshot, HeldInput } from "../shared/state.js";
import { itemByKey } from "../shared/items.js";

export interface TouchTarget {
  snapshot(): CraftlandsSnapshot | null;
  press(action: Action): void;
  setMove(x: number, z: number): void;
  setHeld(patch: Partial<HeldInput>): void;
  look(deltaYaw: number, deltaPitch: number): void;
  sensitivity(): number;
  onGesture(): void;
  /** Narrows or widens the view (the squint button), where the host offers it. */
  squint?(on: boolean): void;
}

export interface TouchControls { readonly active: boolean; dispose(): void; inspect(): Readonly<{ moveTouch: boolean; lookTouch: boolean; holding: string | null; sneaking: boolean; squinting: boolean }>; }

const JOYSTICK_RADIUS = 56;
const HOLD_MS = 280;
const TAP_SLOP = 14;
/** How long the stick must be held at its rim before the wayfarer breaks into a run. */
const SPRINT_ARM_MS = 250;

export function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return coarse || navigator.maxTouchPoints > 0;
}

export function installTouchControls(root: HTMLElement, canvas: HTMLCanvasElement, target: TouchTarget): TouchControls {
  const joystick = root.querySelector<HTMLElement>("#joystick");
  const knob = root.querySelector<HTMLElement>("#joystick i");
  const buttons = [...root.querySelectorAll<HTMLElement>("[data-touch]")];
  const removers: Array<() => void> = [];
  const listen = <T extends EventTarget>(element: T, type: string, handler: EventListener, options?: AddEventListenerOptions): void => {
    element.addEventListener(type, handler, options);
    removers.push(() => element.removeEventListener(type, handler, options));
  };

  const stick = createTouchStick({ radius: JOYSTICK_RADIUS });
  const gesture = createTouchGesture({ holdMs: HOLD_MS, tapSlop: TAP_SLOP });
  let sprintArmedAt = 0;
  let sprinting = false;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let holding: "attack" | "use" | null = null;
  let sneaking = false;
  let squinting = false;

  const playing = (): boolean => { const s = target.snapshot(); return s !== null && s.phase === "playing" && s.screen === "none"; };

  const stopMove = (): void => {
    stick.reset();
    target.setMove(0, 0);
    if (sprinting) { sprinting = false; target.press("sprint-end"); }
    if (joystick !== null) joystick.hidden = true;
  };

  const stopLook = (): void => {
    if (holdTimer !== null) { clearTimeout(holdTimer); holdTimer = null; }
    if (holding === "attack") target.setHeld({ attack: false });
    if (holding === "use") target.setHeld({ use: false });
    holding = null;
    gesture.reset();
  };

  const beginHold = (): void => {
    holdTimer = null;
    if (!playing() || !gesture.confirmHold()) return;
    const held = target.snapshot()?.heldItem ?? null;
    // Things that are used by holding — food eaten, a thornbow drawn, a buckler raised — take the long press as use.
    const item = held === null ? undefined : itemByKey(held.key);
    const kept = item !== undefined && (item.food !== null || item.tool?.type === "bow" || item.tool?.type === "buckler");
    holding = kept ? "use" : "attack";
    target.setHeld(kept ? { use: true } : { attack: true });
  };

  const tap = (): void => {
    if (!playing()) return;
    target.setHeld({ use: true });
    setTimeout(() => target.setHeld({ use: false }), 50);
  };

  listen(canvas, "touchstart", ((event: TouchEvent) => {
    target.onGesture();
    if (!playing()) return;
    event.preventDefault();
    for (const touch of Array.from(event.changedTouches)) {
      const leftHalf = touch.clientX < innerWidth * 0.45;
      if (leftHalf && stick.begin(touch.identifier, touch.clientX, touch.clientY)) {
        sprintArmedAt = 0;
        if (joystick !== null) { joystick.hidden = false; joystick.style.left = `${touch.clientX}px`; joystick.style.top = `${touch.clientY}px`; }
        if (knob !== null) knob.style.transform = "translate(-50%, -50%)";
      } else if (gesture.begin(touch.identifier, touch.clientX, touch.clientY, performance.now())) {
        holdTimer = setTimeout(beginHold, gesture.holdMs);
      }
    }
  }) as EventListener, { passive: false });

  listen(canvas, "touchmove", ((event: TouchEvent) => {
    if (stick.touchId === null && gesture.touchId === null) return;
    event.preventDefault();
    for (const touch of Array.from(event.changedTouches)) {
      const push = stick.move(touch.identifier, touch.clientX, touch.clientY);
      if (push !== null) {
        if (knob !== null) knob.style.transform = `translate(calc(-50% + ${push.offsetX}px), calc(-50% + ${push.offsetY}px))`;
        target.setMove(push.x, push.z);
        // Pushing the stick to the rim for a moment sprints, like the pocket edition.
        const now = performance.now();
        if (push.magnitude >= 0.97 && push.z < -0.3) { if (sprintArmedAt === 0) sprintArmedAt = now; else if (!sprinting && now - sprintArmedAt > SPRINT_ARM_MS) { sprinting = true; target.press("sprint-start"); } }
        else { sprintArmedAt = 0; if (sprinting && push.magnitude < 0.75) { sprinting = false; target.press("sprint-end"); } }
        continue;
      }
      const drag = gesture.move(touch.identifier, touch.clientX, touch.clientY);
      if (drag !== null) {
        const k = 0.0055 * target.sensitivity();
        target.look(-drag.dx * k, -drag.dy * k);
      }
    }
  }) as EventListener, { passive: false });

  const endTouch = (event: TouchEvent): void => {
    if (stick.touchId === null && gesture.touchId === null) return;
    event.preventDefault();
    for (const touch of Array.from(event.changedTouches)) {
      if (touch.identifier === stick.touchId) stopMove();
      else if (touch.identifier === gesture.touchId) {
        const quick = gesture.end(touch.identifier, performance.now()) === "tap" && holding === null;
        stopLook();
        if (quick) tap();
      }
    }
  };
  listen(canvas, "touchend", endTouch as EventListener, { passive: false });
  listen(canvas, "touchcancel", endTouch as EventListener, { passive: false });

  for (const button of buttons) {
    const action = button.dataset["touch"] ?? "";
    listen(button, "touchstart", ((event: TouchEvent) => {
      event.preventDefault();
      event.stopPropagation();
      target.onGesture();
      button.classList.add("pressed");
      switch (action) {
        case "jump": target.setHeld({ jump: true }); break;
        case "sneak": sneaking = !sneaking; target.setHeld({ sneak: sneaking }); button.classList.toggle("active", sneaking); break;
        case "inventory": target.press("inventory"); break;
        case "pause": target.press("escape"); break;
        case "drop": target.press("drop"); break;
        case "perspective": target.press("toggle-perspective"); break;
        case "squint": squinting = !squinting; target.squint?.(squinting); button.classList.toggle("active", squinting); break;
        default: break;
      }
    }) as EventListener, { passive: false });
    const release = ((event: TouchEvent) => {
      event.preventDefault();
      event.stopPropagation();
      button.classList.remove("pressed");
      if (action === "jump") target.setHeld({ jump: false });
    }) as EventListener;
    listen(button, "touchend", release, { passive: false });
    listen(button, "touchcancel", release, { passive: false });
  }

  return Object.freeze({
    get active(): boolean { return true; },
    inspect() { return Object.freeze({ moveTouch: stick.touchId !== null, lookTouch: gesture.touchId !== null, holding, sneaking, squinting }); },
    dispose(): void {
      if (squinting) { squinting = false; target.squint?.(false); }
      stopMove();
      stopLook();
      stick.dispose();
      gesture.dispose();
      for (const remove of removers.splice(0)) remove();
    },
  });
}

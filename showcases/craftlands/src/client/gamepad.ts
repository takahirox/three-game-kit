/// <reference lib="dom" />
/**
 * Gamepad controls for a standard-mapping pad. In the world: left stick walks (click it to sprint), right
 * stick looks, the triggers use and strike, the bumpers step through the hotbar, and the face buttons jump,
 * sneak, drop and open the pack. In any panel or menu the sticks move a cursor instead; the d-pad hops it
 * from one slot or button to the next, and the face buttons click, split and quick-move.
 * The host stays framework-neutral: this module only calls the game handle's public input methods and
 * sends ordinary mouse events to whatever lies under its cursor.
 */
import type { Action, CraftlandsSnapshot, HeldInput } from "../shared/state.js";

export interface PadTarget {
  snapshot(): CraftlandsSnapshot | null;
  press(action: Action): void;
  setMove(x: number, z: number): void;
  setHeld(patch: Partial<HeldInput>): void;
  look(deltaYaw: number, deltaPitch: number): void;
  sensitivity(): number;
  /** Closes whatever is open, or pauses when nothing is: what Escape does on a keyboard. */
  back(): void;
  /** Narrows the view while the right stick is held in. */
  squint?(on: boolean): void;
  onGesture(): void;
}

/** The part of the browser's Gamepad this module reads. */
export interface PadLike { readonly axes: readonly number[]; readonly buttons: readonly Readonly<{ pressed: boolean; value: number }>[]; }

export interface GamepadControls {
  /** Reads the pad and applies it; call once a frame with the frame's length in seconds. */
  poll(seconds: number): void;
  inspect(): Readonly<{ connected: boolean; inMenu: boolean; cursor: Readonly<{ x: number; y: number }> | null; sprinting: boolean }>;
  dispose(): void;
}

const BUTTON = Object.freeze({ a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 });
const DEAD_ZONE = 0.18;
const LOOK_YAW = 3.1;
const LOOK_PITCH = 2.2;
const CURSOR_SPEED = 760;
/** What the d-pad can hop the cursor onto. */
const STOPS = "button, .slot, input, select";

/** Removes the dead zone and rescales what is left to the full range. */
function settle(value: number | undefined): number {
  const v = value ?? 0;
  if (!Number.isFinite(v) || Math.abs(v) < DEAD_ZONE) return 0;
  return Math.sign(v) * Math.min(1, (Math.abs(v) - DEAD_ZONE) / (1 - DEAD_ZONE));
}

function firstPad(): PadLike | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  for (const pad of navigator.getGamepads()) if (pad !== null && pad.connected) return pad;
  return null;
}

export function installGamepadControls(cursor: HTMLElement, target: PadTarget, read: () => PadLike | null = firstPad): GamepadControls {
  let before: boolean[] = [];
  let connected = false;
  let inMenu = false;
  let sprinting = false;
  let moveX = 0;
  let moveZ = 0;
  let point: { x: number; y: number } | null = null;

  const release = (): void => {
    if (moveX !== 0 || moveZ !== 0) { moveX = 0; moveZ = 0; target.setMove(0, 0); }
    if (sprinting) { sprinting = false; target.press("sprint-end"); }
    if (before[BUTTON.lt]) target.press("use-end");
    if (before[BUTTON.rt]) target.press("attack-end");
    if (before[BUTTON.b]) target.press("sneak-end");
    if (before[BUTTON.a]) target.press("jump-end");
    if (before[BUTTON.r3]) target.squint?.(false);
  };

  const visible = (element: Element): element is HTMLElement => element instanceof HTMLElement && element.getClientRects().length > 0 && !(element as HTMLButtonElement).disabled && element.closest("#touch") === null;
  const under = (): HTMLElement | null => (point === null ? null : (document.elementFromPoint(point.x, point.y) as HTMLElement | null));
  const send = (type: string, button: number, shift: boolean): void => {
    const element = under();
    if (element === null || point === null) return;
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: point.x, clientY: point.y, button, shiftKey: shift }));
  };
  const place = (x: number, y: number): void => {
    point = { x: Math.max(2, Math.min(window.innerWidth - 2, x)), y: Math.max(2, Math.min(window.innerHeight - 2, y)) };
    cursor.style.left = `${point.x}px`;
    cursor.style.top = `${point.y}px`;
    send("mousemove", 0, false);
  };
  const centreOf = (element: HTMLElement): { x: number; y: number } => { const box = element.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; };
  /** A stop counts only where a pointer at its centre would land on it: not scrolled out of its list, not under another panel. */
  const reachable = (element: HTMLElement, centre: { x: number; y: number }): boolean => {
    const hit = document.elementFromPoint(centre.x, centre.y);
    return hit !== null && (hit === element || element.contains(hit));
  };
  /** The nearest stop lying in a direction, favouring ones straight along it; within one list only, when one is given. */
  const stopToward = (dx: number, dy: number, within: Element | null): { x: number; y: number } | null => {
    if (point === null) return null;
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (const element of (within ?? document).querySelectorAll(STOPS)) {
      if (!visible(element)) continue;
      const centre = centreOf(element);
      const along = (centre.x - point.x) * dx + (centre.y - point.y) * dy;
      if (along < 6) continue;
      const across = Math.abs((centre.x - point.x) * dy) + Math.abs((centre.y - point.y) * dx);
      // Only what lies broadly that way counts: a press down from the belt must not leap sideways to a far panel.
      if (across > along * 3 || !reachable(element, centre)) continue;
      const score = along + across * 2.5;
      if (score < bestScore) { bestScore = score; best = centre; }
    }
    return best;
  };
  /** Moves the cursor a stop over. In a list longer than its window, a hop past the last row in view rolls the list instead. */
  const hop = (dx: number, dy: number): void => {
    if (point === null) return;
    const list = dy === 0 ? null : under()?.closest<HTMLElement>(".grid.recipes, .grid.palette") ?? null;
    if (list !== null && list.scrollHeight > list.clientHeight + 1) {
      const inside = stopToward(dx, dy, list);
      if (inside !== null) { place(inside.x, inside.y); return; }
      const before = list.scrollTop;
      const row = (under()?.closest<HTMLElement>(".slot")?.offsetHeight ?? 40) + 3;
      list.scrollTop = before + dy * row;
      if (Math.abs(list.scrollTop - before) > 0.5) { send("mousemove", 0, false); return; }
    }
    const best = stopToward(dx, dy, null);
    if (best !== null) place(best.x, best.y);
  };
  /** Rests the cursor on the stop nearest to it, so the first press lands on something. */
  const settleOnStop = (): void => {
    if (point === null) return;
    let best: { x: number; y: number } | null = null;
    let bestDistance = Infinity;
    for (const element of document.querySelectorAll(STOPS)) {
      if (!visible(element)) continue;
      const centre = centreOf(element);
      const distance = Math.hypot(centre.x - point.x, centre.y - point.y);
      if (distance < bestDistance) { bestDistance = distance; best = centre; }
    }
    if (best !== null) place(best.x, best.y);
  };
  /** Entering a menu puts the cursor on its main button, or the middle of the view when there is none. */
  const enterMenu = (): void => {
    const main = [...document.querySelectorAll(".screen:not([hidden]) .btn.primary, .title .btn.primary")].find(visible);
    const at = main === undefined ? { x: window.innerWidth / 2, y: window.innerHeight / 2 } : centreOf(main);
    cursor.hidden = false;
    place(at.x, at.y);
    if (main === undefined) settleOnStop();
  };
  const click = (button: number, shift: boolean): void => {
    const element = under();
    if (element === null) return;
    send("mousedown", button, shift);
    send("mouseup", button, shift);
    if (button !== 0) return;
    const control = element.closest<HTMLElement>("button, input, select, label, a");
    if (control !== null && !(control instanceof HTMLInputElement && control.type === "range")) control.click();
  };
  /** A slider under the cursor steps with the bumpers and the d-pad. */
  const nudge = (direction: number): boolean => {
    const element = under();
    if (!(element instanceof HTMLInputElement) || element.type !== "range") return false;
    if (direction > 0) element.stepUp(); else element.stepDown();
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };

  const poll = (seconds: number): void => {
    const pad = read();
    const snapshot = target.snapshot();
    if (pad === null || snapshot === null) {
      if (connected) { release(); connected = false; inMenu = false; before = []; cursor.hidden = true; point = null; document.body.classList.remove("is-pad"); }
      return;
    }
    const now = pad.buttons.map((button) => button.pressed || button.value > 0.5);
    const lx = settle(pad.axes[0]); const ly = settle(pad.axes[1]); const rx = settle(pad.axes[2]); const ry = settle(pad.axes[3]);
    // The pad takes over only once it is touched, so a pad lying on the desk never fights the keyboard.
    if (!connected) {
      if (!now.some(Boolean) && lx === 0 && ly === 0 && rx === 0 && ry === 0) return;
      connected = true;
      document.body.classList.add("is-pad");
      target.onGesture();
    }
    const pressed = (index: number): boolean => now[index] === true && before[index] !== true;
    const let_go = (index: number): boolean => now[index] !== true && before[index] === true;
    const menu = snapshot.phase !== "playing" || snapshot.screen !== "none";
    if (menu !== inMenu) {
      if (menu) { release(); enterMenu(); } else { cursor.hidden = true; point = null; }
      inMenu = menu;
      // Buttons held across the change count for nothing until they are let go.
      before = now;
      return;
    }
    if (menu) {
      if (point === null) enterMenu();
      const sx = Math.abs(lx) > Math.abs(rx) ? lx : rx; const sy = Math.abs(ly) > Math.abs(ry) ? ly : ry;
      if ((sx !== 0 || sy !== 0) && point !== null) place(point.x + sx * Math.abs(sx) * CURSOR_SPEED * seconds, point.y + sy * Math.abs(sy) * CURSOR_SPEED * seconds);
      if (pressed(BUTTON.up)) hop(0, -1);
      if (pressed(BUTTON.down)) hop(0, 1);
      if (pressed(BUTTON.left) && !nudge(-1)) hop(-1, 0);
      if (pressed(BUTTON.right) && !nudge(1)) hop(1, 0);
      if (pressed(BUTTON.lb)) nudge(-1);
      if (pressed(BUTTON.rb)) nudge(1);
      if (pressed(BUTTON.a)) click(0, false);
      if (pressed(BUTTON.x)) click(2, false);
      if (pressed(BUTTON.y)) click(0, true);
      if (pressed(BUTTON.b) || pressed(BUTTON.start)) target.back();
      before = now;
      return;
    }
    if (lx !== moveX || ly !== moveZ) { moveX = lx; moveZ = ly; target.setMove(lx, ly); }
    if (pressed(BUTTON.l3) && !sprinting && ly < 0) { sprinting = true; target.press("sprint-start"); }
    if (sprinting && ly >= 0) { sprinting = false; target.press("sprint-end"); }
    if (rx !== 0 || ry !== 0) { const scale = target.sensitivity() * seconds; target.look(-rx * Math.abs(rx) * LOOK_YAW * scale, -ry * Math.abs(ry) * LOOK_PITCH * scale); }
    if (pressed(BUTTON.a)) target.press("jump");
    if (let_go(BUTTON.a)) target.press("jump-end");
    if (pressed(BUTTON.r3)) target.squint?.(true);
    if (let_go(BUTTON.r3)) target.squint?.(false);
    if (pressed(BUTTON.b)) target.press("sneak-start");
    if (let_go(BUTTON.b)) target.press("sneak-end");
    if (pressed(BUTTON.lt)) target.press("use-start");
    if (let_go(BUTTON.lt)) target.press("use-end");
    if (pressed(BUTTON.rt)) target.press("attack-start");
    if (let_go(BUTTON.rt)) target.press("attack-end");
    if (pressed(BUTTON.lb) || pressed(BUTTON.left)) target.press("previous-slot");
    if (pressed(BUTTON.rb) || pressed(BUTTON.right)) target.press("next-slot");
    if (pressed(BUTTON.x)) target.press("drop");
    if (pressed(BUTTON.y)) target.press("inventory");
    if (pressed(BUTTON.back) || pressed(BUTTON.up)) target.press("toggle-perspective");
    if (pressed(BUTTON.down)) target.press("pick");
    if (pressed(BUTTON.start)) target.back();
    before = now;
  };

  return {
    poll,
    inspect: () => Object.freeze({ connected, inMenu, cursor: point === null ? null : Object.freeze({ ...point }), sprinting }),
    dispose: () => { release(); cursor.hidden = true; document.body.classList.remove("is-pad"); },
  };
}

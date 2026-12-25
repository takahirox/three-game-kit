import assert from "node:assert/strict";
import test from "node:test";
import { createDeterministicPresentationFrameSource } from "@three-game-kit/core";
import { createClientRuntime } from "@three-game-kit/client";
import {
  MovementInputDisposedError,
  SemanticActionInputDisposedError,
  createInputFeature,
  createKeyboardMovementAdapter,
  createMovementInput,
  createSemanticActionInput,
  createStandardGamepadAdapter,
  createTouchGesture,
  createTouchStick,
  readFirstConnectedGamepad,
  STANDARD_GAMEPAD_BUTTONS,
} from "@three-game-kit/client/input";

const IDLE = Object.freeze({ kind: "move", x: 0, z: 0 });

function assertDisposed(action) {
  assert.throws(
    action,
    (error) =>
      error instanceof MovementInputDisposedError &&
      error.code === "movement-input-disposed",
  );
}

function createListenerHarness({ failAdd, failRemove } = {}) {
  const active = {
    keydown: new Set(),
    keyup: new Set(),
  };
  const additions = [];
  const removals = [];
  const source = {
    addListener(type, listener) {
      additions.push(type);
      if (failAdd !== undefined && type === String(failAdd)) throw failAdd.error;
      active[type].add(listener);
    },
    removeListener(type, listener) {
      removals.push(type);
      active[type].delete(listener);
      if (failRemove !== undefined && type === String(failRemove)) {
        throw failRemove.error;
      }
    },
  };

  return {
    source,
    additions,
    removals,
    active,
    dispatch(type, code) {
      for (const listener of active[type]) listener({ code });
    },
  };
}

test("movement input validates, copies, freezes, resets, and disposes", () => {
  for (const invalid of [
    null,
    { kind: "jump", x: 0, z: 0 },
    { kind: "move", x: Number.NaN, z: 0 },
    { kind: "move", x: 1, z: 1 },
  ]) {
    assert.throws(
      () => createMovementInput(invalid),
      /kind move|finite|unit disc/,
    );
  }

  const initial = { kind: "move", x: 0.6, z: 0.8 };
  const input = createMovementInput(initial);
  initial.x = 0;

  const initialSample = input.sample();
  assert.deepEqual(initialSample, { kind: "move", x: 0.6, z: 0.8 });
  assert.equal(Object.isFrozen(initialSample), true);

  const next = { kind: "move", x: -1, z: 0 };
  input.setMovement(next);
  next.x = 0;
  const nextSample = input.sample();
  assert.deepEqual(nextSample, { kind: "move", x: -1, z: 0 });
  assert.equal(Object.isFrozen(nextSample), true);

  input.setMovement(0, -1);
  assert.deepEqual(input.sample(), { kind: "move", x: 0, z: -1 });
  assert.throws(() => input.setMovement(1, 1), /unit disc/);
  assert.throws(
    () => input.setMovement({ kind: "move", x: 0, z: Infinity }),
    /finite/,
  );

  input.reset();
  assert.deepEqual(input.sample(), IDLE);

  input.dispose();
  input.dispose();
  assertDisposed(() => input.sample());
  assertDisposed(() => input.reset());
  assertDisposed(() => input.setMovement(1, 0));
  assertDisposed(() => input.setMovement({ kind: "move", x: 1, z: 0 }));
});

test("semantic action input validates, bounds, drains, resets, and disposes", () => {
  for (const names of [[], [""], ["jump", "jump"], ["jump", 1]]) {
    assert.throws(() => createSemanticActionInput(names), /action names/);
  }
  assert.throws(
    () => createSemanticActionInput(["jump"], { capacity: 0 }),
    /positive integer/,
  );

  const input = createSemanticActionInput(["jump", "dash"], { capacity: 2 });
  assert.equal(input.press("jump"), true);
  assert.equal(input.press("dash"), true);
  assert.equal(input.press("jump"), false);
  assert.deepEqual(input.drain(), ["jump", "dash"]);
  assert.equal(Object.isFrozen(input.drain()), true);
  assert.throws(() => input.press("interact"), /not allowed/);

  input.press("jump");
  input.reset();
  input.reset();
  assert.deepEqual(input.drain(), []);

  input.press("dash");
  input.dispose();
  input.dispose();
  input.reset();
  for (const operation of [() => input.press("jump"), () => input.drain()]) {
    assert.throws(
      operation,
      (error) =>
        error instanceof SemanticActionInputDisposedError &&
        error.code === "semantic-action-input-disposed",
    );
  }
});

test("keyboard adapter maps movement keys and combines axes", () => {
  const harness = createListenerHarness();
  const adapter = createKeyboardMovementAdapter(harness.source);
  assert.deepEqual(harness.additions, ["keydown", "keyup"]);

  const mappings = [
    ["KeyW", { kind: "move", x: 0, z: -1 }],
    ["KeyA", { kind: "move", x: -1, z: 0 }],
    ["KeyS", { kind: "move", x: 0, z: 1 }],
    ["KeyD", { kind: "move", x: 1, z: 0 }],
    ["ArrowUp", { kind: "move", x: 0, z: -1 }],
    ["ArrowLeft", { kind: "move", x: -1, z: 0 }],
    ["ArrowDown", { kind: "move", x: 0, z: 1 }],
    ["ArrowRight", { kind: "move", x: 1, z: 0 }],
  ];
  for (const [code, expected] of mappings) {
    harness.dispatch("keydown", code);
    assert.deepEqual(adapter.sample(), expected);
    harness.dispatch("keyup", code);
    assert.deepEqual(adapter.sample(), IDLE);
  }

  harness.dispatch("keydown", "KeyW");
  harness.dispatch("keydown", "KeyD");
  assert.deepEqual(adapter.sample(), {
    kind: "move",
    x: Math.sqrt(0.5 - Number.EPSILON),
    z: -Math.sqrt(0.5 - Number.EPSILON),
  });
  harness.dispatch("keyup", "KeyW");
  harness.dispatch("keyup", "KeyD");

  harness.dispatch("keydown", "KeyW");
  harness.dispatch("keydown", "KeyS");
  assert.deepEqual(adapter.sample(), IDLE);
  harness.dispatch("keyup", "KeyW");
  assert.deepEqual(adapter.sample(), { kind: "move", x: 0, z: 1 });
  harness.dispatch("keyup", "KeyS");

  harness.dispatch("keydown", "KeyA");
  harness.dispatch("keydown", "KeyD");
  assert.deepEqual(adapter.sample(), IDLE);
  harness.dispatch("keyup", "KeyA");
  assert.deepEqual(adapter.sample(), { kind: "move", x: 1, z: 0 });
  harness.dispatch("keyup", "KeyD");

  harness.dispatch("keydown", "Space");
  harness.dispatch("keyup", "Escape");
  assert.deepEqual(adapter.sample(), IDLE);

  adapter.dispose();
  adapter.dispose();
  assert.deepEqual(harness.removals, ["keydown", "keyup"]);
  assert.equal(harness.active.keydown.size, 0);
  assert.equal(harness.active.keyup.size, 0);
  assertDisposed(() => adapter.sample());
});

test("keyboard adapter rolls back partial listener registration", () => {
  const registrationError = new Error("keyup registration failed");
  const harness = createListenerHarness({
    failAdd: Object.assign(new String("keyup"), {
      error: registrationError,
    }),
  });

  assert.throws(
    () => createKeyboardMovementAdapter(harness.source),
    (error) => error === registrationError,
  );
  assert.deepEqual(harness.additions, ["keydown", "keyup"]);
  assert.deepEqual(harness.removals, ["keydown"]);
  assert.equal(harness.active.keydown.size, 0);
  assert.equal(harness.active.keyup.size, 0);
});

test("keyboard adapter attempts both removals and cleanup remains idempotent", () => {
  const removalError = new Error("keydown removal failed");
  const harness = createListenerHarness({
    failRemove: Object.assign(new String("keydown"), {
      error: removalError,
    }),
  });
  const adapter = createKeyboardMovementAdapter(harness.source);

  assert.throws(() => adapter.dispose(), (error) => error === removalError);
  assert.deepEqual(harness.removals, ["keydown", "keyup"]);
  assert.equal(harness.active.keydown.size, 0);
  assert.equal(harness.active.keyup.size, 0);

  adapter.dispose();
  assert.deepEqual(harness.removals, ["keydown", "keyup"]);
  assertDisposed(() => adapter.sample());
});

test("input feature contributes one action sampler and publishes once per exact tick", async () => {
  let samples = 0;
  const published = [];
  const sourceCommand = { kind: "move", x: 0, z: -1 };
  const feature = createInputFeature({
    input: {
      sample() {
        samples += 1;
        return sourceCommand;
      },
    },
    publish(command) {
      published.push(command);
    },
  });

  assert.equal(feature.runtimeContributions.length, 1);
  assert.deepEqual(
    feature.runtimeContributions.map(
      ({ kind, id, domain, phase }) => ({ kind, id, domain, phase }),
    ),
    [
      {
        kind: "system",
        id: "movement-input-sample",
        domain: "client-simulation",
        phase: "action-sample",
      },
    ],
  );

  const runtime = createClientRuntime({
    features: [feature],
    frameSource: createDeterministicPresentationFrameSource(),
  });
  assert.equal((await runtime.boot()).state, "running");
  assert.deepEqual(runtime.stepExact(120), { ok: true, value: 120 });
  assert.equal(samples, 120);
  assert.equal(published.length, 120);
  assert.ok(
    published.every(
      (command) =>
        command !== sourceCommand &&
        Object.isFrozen(command) &&
        command.kind === "move" &&
        command.x === 0 &&
        command.z === -1,
    ),
  );

  await runtime.shutdown();
  feature.runtimeContributions[0].run();
  assert.equal(runtime.stepExact(1).ok, false);
  assert.equal(samples, 120);
  assert.equal(published.length, 120);
});

test("input feature optionally drains actions once per tick", async () => {
  const actions = createSemanticActionInput(["jump", "dash"]);
  const publishedActions = [];
  const feature = createInputFeature({
    input: createMovementInput(),
    publish() {},
    actions,
    publishAction(action) {
      publishedActions.push(action);
    },
  });
  const runtime = createClientRuntime({
    features: [feature],
    frameSource: createDeterministicPresentationFrameSource(),
  });
  assert.equal((await runtime.boot()).state, "running");
  actions.press("jump");
  actions.press("dash");
  assert.deepEqual(runtime.stepExact(1), { ok: true, value: 1 });
  assert.deepEqual(publishedActions, ["jump", "dash"]);
  assert.deepEqual(runtime.stepExact(1), { ok: true, value: 2 });
  assert.deepEqual(publishedActions, ["jump", "dash"]);

  await runtime.shutdown();
  actions.dispose();
});

test("input feature requires both semantic action options", () => {
  const input = createMovementInput();
  const actions = createSemanticActionInput(["jump"]);
  assert.throws(
    () => createInputFeature({ input, publish() {}, actions }),
    /action options/,
  );
  assert.throws(
    () => createInputFeature({ input, publish() {}, publishAction() {} }),
    /action options/,
  );
  input.dispose();
  actions.dispose();
});

// --- Device adapters ---------------------------------------------------------------------------

function fakePad({ axes = [0, 0, 0, 0], down = [], analogue = {} } = {}) {
  const buttons = STANDARD_GAMEPAD_BUTTONS.map((name) => ({ pressed: down.includes(name), value: analogue[name] ?? (down.includes(name) ? 1 : 0) }));
  return { connected: true, axes, buttons };
}

test("standard gamepad adapter stays silent until the pad is touched, then reports sticks and button edges", () => {
  let pad = null;
  const adapter = createStandardGamepadAdapter({ read: () => pad });
  assert.equal(adapter.poll(), null);
  // A pad lying on the desk, drifting inside the dead zone, does not engage.
  pad = fakePad({ axes: [0.1, -0.17, 0.05, 0] });
  assert.equal(adapter.poll(), null);
  assert.equal(adapter.inspect().engaged, false);

  pad = fakePad({ down: ["a"] });
  const first = adapter.poll();
  assert.notEqual(first, null);
  assert.equal(first.held("a"), true);
  assert.equal(first.pressed("a"), true);
  assert.equal(first.released("a"), false);
  assert.equal(first.pressed("b"), false);
  assert.deepEqual(adapter.inspect(), { disposed: false, engaged: true, held: ["a"] });

  // Held across a second reading: still down, no longer an edge.
  const second = adapter.poll();
  assert.equal(second.held("a"), true);
  assert.equal(second.pressed("a"), false);

  pad = fakePad({ down: ["rb"] });
  const third = adapter.poll();
  assert.equal(third.released("a"), true);
  assert.equal(third.pressed("rb"), true);
  // An earlier frame keeps what it saw.
  assert.equal(first.pressed("a"), true);

  // Once engaged, a pad at rest still reads.
  pad = fakePad();
  const rest = adapter.poll();
  assert.notEqual(rest, null);
  assert.equal(rest.released("rb"), true);
  assert.deepEqual([rest.leftX, rest.leftY, rest.rightX, rest.rightY], [0, 0, 0, 0]);
  assert.throws(() => rest.held("select"), TypeError);
});

test("standard gamepad adapter removes the dead zone, rescales the rest and reads analogue triggers by threshold", () => {
  let pad = fakePad({ axes: [1, -1, 0.59, -0.18] });
  const adapter = createStandardGamepadAdapter({ read: () => pad });
  const frame = adapter.poll();
  assert.equal(frame.leftX, 1);
  assert.equal(frame.leftY, -1);
  assert.ok(Math.abs(frame.rightX - 0.5) < 1e-9);
  assert.equal(frame.rightY, 0);

  pad = fakePad({ axes: [Number.NaN, 2, -3, undefined], analogue: { lt: 0.5, rt: 0.51 } });
  const odd = adapter.poll();
  assert.deepEqual([odd.leftX, odd.leftY, odd.rightX, odd.rightY], [0, 1, -1, 0]);
  assert.equal(odd.held("lt"), false);
  assert.equal(odd.held("rt"), true);

  const wide = createStandardGamepadAdapter({ read: () => fakePad({ axes: [0.5, 0, 0, 0], analogue: { lt: 0.3 } }), deadZone: 0, pressThreshold: 0.25 });
  const loose = wide.poll();
  assert.equal(loose.leftX, 0.5);
  assert.equal(loose.held("lt"), true);
});

test("standard gamepad adapter forgets a pad that goes away or is reset", () => {
  let pad = fakePad({ down: ["x"] });
  const adapter = createStandardGamepadAdapter({ read: () => pad });
  assert.equal(adapter.poll().pressed("x"), true);
  pad = null;
  assert.equal(adapter.poll(), null);
  assert.deepEqual(adapter.inspect(), { disposed: false, engaged: false, held: [] });
  // Back, still holding x: it engages again and x is a fresh press.
  pad = fakePad({ down: ["x"] });
  assert.equal(adapter.poll().pressed("x"), true);
  adapter.reset();
  pad = fakePad();
  assert.equal(adapter.poll(), null);
  pad = { connected: false, axes: [1, 1, 1, 1], buttons: [] };
  assert.equal(adapter.poll(), null);

  adapter.dispose();
  adapter.dispose();
  assert.equal(adapter.disposed, true);
  assert.throws(() => adapter.poll(), /disposed/);
  assert.throws(() => adapter.reset(), /disposed/);
});

test("standard gamepad adapter rejects invalid options, and the navigator reader picks the first connected pad", () => {
  assert.throws(() => createStandardGamepadAdapter(null), TypeError);
  assert.throws(() => createStandardGamepadAdapter({}), TypeError);
  assert.throws(() => createStandardGamepadAdapter({ read: () => null, deadZone: 1 }), TypeError);
  assert.throws(() => createStandardGamepadAdapter({ read: () => null, deadZone: -0.1 }), TypeError);
  assert.throws(() => createStandardGamepadAdapter({ read: () => null, pressThreshold: 0 }), TypeError);

  assert.equal(readFirstConnectedGamepad(null), null);
  assert.equal(readFirstConnectedGamepad(undefined), null);
  assert.equal(readFirstConnectedGamepad({}), null);
  const gone = { connected: false, axes: [], buttons: [] };
  const here = fakePad();
  assert.equal(readFirstConnectedGamepad({ getGamepads: () => [null, gone, here, fakePad()] }), here);
  assert.equal(readFirstConnectedGamepad({ getGamepads: () => [null, gone] }), null);
});

test("touch stick centres where its touch comes down and reads how far it has been pushed", () => {
  const stick = createTouchStick({ radius: 50 });
  assert.equal(stick.touchId, null);
  assert.equal(stick.move(1, 10, 10), null);
  assert.equal(stick.begin(7, 100, 200), true);
  assert.equal(stick.touchId, 7);
  assert.deepEqual(stick.origin, { x: 100, y: 200 });
  // A second finger does not take the stick, and is not read by it.
  assert.equal(stick.begin(8, 0, 0), false);
  assert.equal(stick.move(8, 500, 500), null);

  assert.deepEqual(stick.move(7, 100, 200), { x: 0, z: 0, magnitude: 0, offsetX: 0, offsetY: 0 });
  assert.deepEqual(stick.move(7, 125, 200), { x: 0.5, z: 0, magnitude: 0.5, offsetX: 25, offsetY: 0 });
  // Past the rim the knob stops at the radius and the axes at one.
  const far = stick.move(7, 100, 50);
  assert.deepEqual(far, { x: 0, z: -1, magnitude: 1, offsetX: 0, offsetY: -50 });
  const diagonal = stick.move(7, 400, 500);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(diagonal.offsetX, diagonal.offsetY) - 50) < 1e-9);

  assert.equal(stick.end(8), false);
  assert.equal(stick.end(7), true);
  assert.equal(stick.touchId, null);
  assert.equal(stick.origin, null);
  assert.equal(stick.begin(9, 1, 1), true);
  stick.reset();
  assert.equal(stick.touchId, null);

  assert.throws(() => stick.begin(1.5, 0, 0), TypeError);
  assert.throws(() => stick.begin(1, Number.NaN, 0), TypeError);
  assert.throws(() => createTouchStick({ radius: 0 }), TypeError);
  assert.throws(() => createTouchStick(null), TypeError);
  stick.dispose();
  assert.equal(stick.disposed, true);
  assert.throws(() => stick.begin(1, 0, 0), /disposed/);
});

test("touch gesture tells a tap from a hold from a drag", () => {
  const gesture = createTouchGesture({ holdMs: 300, tapSlop: 10 });
  assert.equal(gesture.holdMs, 300);
  assert.equal(gesture.confirmHold(), false);

  // A quick touch that kept still: a tap.
  assert.equal(gesture.begin(1, 50, 50, 1000), true);
  assert.equal(gesture.begin(2, 0, 0, 1000), false);
  assert.equal(gesture.move(2, 9, 9), null);
  assert.deepEqual(gesture.move(1, 53, 54), { dx: 3, dy: 4 });
  assert.equal(gesture.end(2, 1100), null);
  assert.equal(gesture.end(1, 1100), "tap");
  assert.equal(gesture.touchId, null);

  // Kept still until the delay ran: a hold, and it stays one however it moves afterwards.
  gesture.begin(3, 0, 0, 2000);
  assert.equal(gesture.confirmHold(), true);
  assert.equal(gesture.holding, true);
  assert.deepEqual(gesture.move(3, 40, 0), { dx: 40, dy: 0 });
  assert.equal(gesture.end(3, 2600), "hold");
  assert.equal(gesture.holding, false);

  // Moved past the slop: a drag, which forfeits the hold; travel adds up along the path, not end to end.
  gesture.begin(4, 0, 0, 3000);
  gesture.move(4, 6, 0);
  gesture.move(4, 0, 0);
  assert.equal(gesture.confirmHold(), false);
  assert.equal(gesture.end(4, 3050), "drag");

  // Still, but lifted after the delay without the hold being confirmed: not a tap.
  gesture.begin(5, 0, 0, 4000);
  assert.equal(gesture.end(5, 4300), "drag");

  gesture.begin(6, 0, 0, 5000);
  gesture.reset();
  assert.equal(gesture.touchId, null);
  assert.throws(() => gesture.begin(1, 0, 0, Number.NaN), TypeError);
  assert.throws(() => createTouchGesture({ holdMs: 0 }), TypeError);
  assert.throws(() => createTouchGesture({ tapSlop: -1 }), TypeError);
  gesture.dispose();
  assert.throws(() => gesture.begin(1, 0, 0, 0), /disposed/);
});

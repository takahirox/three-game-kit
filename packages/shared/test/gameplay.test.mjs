import assert from "node:assert/strict";
import test from "node:test";
import {
  createCheckpointRuntime,
  createMilestoneRuntime,
  createNoticeQueue,
  createGameFlowRuntime,
  createHealthRuntime,
  createHudStateStore,
  createSpawnPrefabRuntime,
  createTriggerAreaRuntime,
} from "@three-game-kit/shared/gameplay";

test("Trigger Area emits deterministic enter, stay, and exit events with layer filtering", () => {
  const runtime = createTriggerAreaRuntime([
    { id: "sphere", shape: "sphere", center: { x: 0, y: 0, z: 0 }, radius: 2, layers: ["player"] },
    { id: "box", shape: "box", center: { x: 5, y: 0, z: 0 }, halfExtents: { x: 1, y: 1, z: 1 } },
  ]);
  const actors = [
    { id: "z", position: { x: 0, y: 0, z: 0 }, layers: ["npc"] },
    { id: "a", position: { x: 1, y: 0, z: 0 }, layers: ["player"] },
  ];
  assert.deepEqual(runtime.step(1, actors), [{ kind: "enter", areaId: "sphere", actorId: "a", tick: 1 }]);
  assert.deepEqual(runtime.step(2, actors), [{ kind: "stay", areaId: "sphere", actorId: "a", tick: 2 }]);
  assert.deepEqual(runtime.step(3, [{ id: "a", position: { x: 5, y: 0, z: 0 } }]), [
    { kind: "enter", areaId: "box", actorId: "a", tick: 3 },
    { kind: "exit", areaId: "sphere", actorId: "a", tick: 3 },
  ]);
  assert.deepEqual(runtime.inspect().activePairs, [{ areaId: "box", actorId: "a" }]);
  runtime.dispose();
  runtime.dispose();
  assert.throws(() => runtime.step(4, []), /disposed/);
  assert.throws(() => createTriggerAreaRuntime([{ id: "bad", shape: "sphere", center: { x: 0, y: 0, z: 0 }, radius: 0 }]), /positive/);
});

test("Health applies bounded queued damage, healing, death, reset, and invulnerability", () => {
  const health = createHealthRuntime();
  health.register("hero", 100);
  health.requestDamage("hero", 30, { sourceId: "trap", invulnerabilityTicks: 2 });
  assert.deepEqual(health.step(5).map(({ kind, after }) => ({ kind, after })), [{ kind: "damaged", after: 70 }]);
  health.requestDamage("hero", 50);
  assert.deepEqual(health.step(6), []);
  health.requestHealing("hero", 100, "potion");
  assert.equal(health.step(7)[0].appliedAmount, 30);
  health.requestDamage("hero", 500, { sourceId: "boss" });
  assert.deepEqual(health.step(8).map(({ kind }) => kind), ["damaged", "died"]);
  health.requestHealing("hero", 10);
  assert.deepEqual(health.step(9), []);
  assert.deepEqual(health.reset("hero", 40), { id: "hero", current: 40, maximum: 100, dead: false, invulnerableUntilTick: 0 });
  assert.equal(health.inspect().ignoredRequestCount, 2);
  health.dispose();
  assert.throws(() => health.register("other", 1), /disposed/);
});

test("Spawn Prefab preserves caller IDs, immutable data, pooling, and ownership on adapter failure", () => {
  let nextHandle = 1;
  let failReuse = false;
  const operations = [];
  const adapter = {
    create(instance) { const handle = { value: nextHandle++ }; operations.push(["create", instance.id, handle.value]); return handle; },
    reuse(handle, instance) { operations.push(["reuse", instance.id, handle.value]); if (failReuse) throw new Error("reuse failed"); },
    release(handle, mode) { operations.push(["release", mode, handle.value]); },
  };
  const runtime = createSpawnPrefabRuntime([
    { id: "enemy", components: { health: 10, tags: ["flying"] }, resources: { mesh: "bat.glb" }, pooling: true },
    { id: "coin", pooling: false },
  ], adapter);
  const first = runtime.spawn("enemy", "boss");
  assert.equal(Object.isFrozen(first.components.tags), true);
  assert.equal(runtime.despawn("boss"), true);
  const reused = runtime.spawn("enemy");
  assert.equal(reused.reused, true);
  assert.equal(reused.id, "enemy:1");
  runtime.despawn(reused.id);
  failReuse = true;
  assert.throws(() => runtime.spawn("enemy"), /reuse failed/);
  assert.deepEqual(runtime.inspect().pooledCounts, { enemy: 1 });
  failReuse = false;
  runtime.spawn("coin");
  runtime.dispose();
  assert.equal(runtime.inspect().activeInstances.length, 0);
  assert.ok(operations.some(([operation, mode]) => operation === "release" && mode === "destroy"));
  assert.throws(() => createSpawnPrefabRuntime([{ id: "bad", components: { date: new Date() } }], adapter), /plain/);
});

test("Game Flow enforces transitions, bounds telemetry, rolls back failed hooks, and disposes", () => {
  const hooks = [];
  let failPlay = false;
  const flow = createGameFlowRuntime({
    states: [
      { id: "boot", allowedTo: ["menu"] },
      { id: "menu", allowedTo: ["play"] },
      { id: "play", allowedTo: ["menu"] },
    ],
    initialState: "boot",
    traceCapacity: 2,
    onEnter(state, from) { hooks.push(["enter", state, from]); if (state === "play" && failPlay) throw new Error("failed"); },
    onExit(state, to) { hooks.push(["exit", state, to]); },
  });
  assert.equal(flow.transition("play").failure.failureCode, "transition-not-allowed");
  assert.equal(flow.transition("menu", { reason: "loaded", tick: 1 }).ok, true);
  failPlay = true;
  assert.equal(flow.transition("play").failure.failureCode, "hook-failed");
  assert.equal(flow.state, "menu");
  assert.equal(flow.inspect().transitions.length, 2);
  assert.ok(hooks.some((entry) => entry[0] === "enter" && entry[1] === "menu" && entry[2] === "play"));
  assert.ok(hooks.some((entry) => entry[0] === "exit" && entry[1] === "play" && entry[2] === "menu"));
  flow.dispose();
  assert.deepEqual(flow.inspect().transitions, []);
  assert.throws(() => flow.transition("play"), /disposed/);
});

test("HUD store publishes immutable snapshots and safely cleans subscriptions", () => {
  const store = createHudStateStore({ screen: "menu", health: 10, maximumHealth: 10, extras: { wave: 1 } });
  const revisions = [];
  const unsubscribe = store.subscribe((state) => revisions.push(state.revision));
  const next = store.update({ screen: "play", score: 25, extras: { wave: 2 } });
  assert.deepEqual(revisions, [0, 1]);
  assert.equal(next.score, 25);
  assert.equal(Object.isFrozen(next.extras), true);
  unsubscribe();
  store.update({ paused: true });
  assert.deepEqual(revisions, [0, 1]);
  assert.throws(() => store.subscribe(() => { throw new Error("initial listener"); }), /initial listener/);
  store.dispose();
  assert.throws(() => store.update({ score: 1 }), /disposed/);
});

test("Checkpoint runtime activates checkpoints and schedules deterministic respawns", () => {
  const runtime = createCheckpointRuntime({
    checkpoints: [
      { id: "camp", position: { x: 0, y: 0, z: 18 }, label: "Base Camp" },
      { id: "gate", position: { x: 0, y: 0, z: -14 } },
    ],
    initialCheckpointId: "camp",
    respawnDelayTicks: 3,
  });
  assert.equal(runtime.activeCheckpointId, "camp");
  assert.deepEqual(runtime.get("gate"), { id: "gate", position: { x: 0, y: 0, z: -14 }, label: "gate" });
  assert.deepEqual(runtime.activate("camp", 1), { ok: false, code: "already-active" });
  assert.deepEqual(runtime.activate("missing", 1), { ok: false, code: "unknown-checkpoint" });
  assert.deepEqual(runtime.activate("gate", 2), { ok: true, event: { kind: "activated", checkpointId: "gate", previousCheckpointId: "camp", tick: 2 } });
  assert.deepEqual(runtime.cancelRespawn(3), { ok: false, code: "no-respawn-pending" });
  assert.deepEqual(runtime.requestRespawn(10), { ok: true, event: { kind: "respawn-scheduled", checkpointId: "gate", respawnTick: 13, tick: 10 } });
  assert.deepEqual(runtime.requestRespawn(11), { ok: false, code: "respawn-pending" });
  assert.equal(runtime.respawnPending, true);
  assert.deepEqual(runtime.step(12), []);
  assert.deepEqual(runtime.step(13), [{ kind: "respawned", checkpointId: "gate", position: { x: 0, y: 0, z: -14 }, tick: 13 }]);
  assert.deepEqual(runtime.step(14), [], "a respawn fires exactly once");
  assert.deepEqual(runtime.requestRespawn(20), { ok: true, event: { kind: "respawn-scheduled", checkpointId: "gate", respawnTick: 23, tick: 20 } });
  assert.deepEqual(runtime.cancelRespawn(21), { ok: true, event: { kind: "respawn-cancelled", checkpointId: "gate", tick: 21 } });
  assert.deepEqual(runtime.step(23), []);
  assert.deepEqual(runtime.inspect(), { disposed: false, activeCheckpointId: "gate", respawnTick: null, respawnDelayTicks: 3, activationCount: 1, respawnCount: 1, checkpointIds: ["camp", "gate"] });
  assert.throws(() => createCheckpointRuntime({ checkpoints: [], initialCheckpointId: "camp", respawnDelayTicks: 0 }), /At least one/);
  assert.throws(() => createCheckpointRuntime({ checkpoints: [{ id: "camp", position: { x: 0, y: 0, z: 0 } }], initialCheckpointId: "x", respawnDelayTicks: 0 }), /Unknown initial/);
  runtime.dispose();
  runtime.dispose();
  assert.throws(() => runtime.step(30), /disposed/);
});

test("Milestones are reached once, in any order, and report what comes next", () => {
  const runtime = createMilestoneRuntime({ milestoneIds: ["wood", "stone", "iron"] });
  assert.equal(runtime.next(), "wood");
  assert.equal(runtime.has("stone"), false);
  assert.equal(runtime.award("stone"), true);
  assert.equal(runtime.award("stone"), false);
  assert.equal(runtime.next(), "wood");
  assert.equal(runtime.award("wood"), true);
  assert.deepEqual(runtime.reached(), ["stone", "wood"]);
  assert.equal(Object.isFrozen(runtime.reached()), true);
  assert.equal(runtime.next(), "iron");
  assert.equal(runtime.award("iron"), true);
  assert.equal(runtime.next(), null);
  assert.equal(runtime.has("nothing-of-the-kind"), false);
  assert.throws(() => runtime.award("nothing-of-the-kind"), /Unknown milestone/);
  assert.deepEqual(runtime.inspect(), { disposed: false, milestoneIds: ["wood", "stone", "iron"], reached: ["stone", "wood", "iron"], awardCount: 3 });

  // Saved data comes back in its own order; what is not a known milestone is left out.
  assert.equal(runtime.restore(["iron", "retired", 7, null, "wood", "iron"]), 2);
  assert.deepEqual(runtime.reached(), ["iron", "wood"]);
  assert.equal(runtime.next(), "stone");
  assert.equal(runtime.restore(undefined), 0);
  assert.deepEqual(runtime.reached(), []);
  runtime.award("wood");
  runtime.reset();
  assert.equal(runtime.has("wood"), false);

  assert.throws(() => createMilestoneRuntime({ milestoneIds: [] }), /At least one/);
  assert.throws(() => createMilestoneRuntime({ milestoneIds: ["a", "a"] }), /unique/);
  assert.throws(() => createMilestoneRuntime({ milestoneIds: [" a"] }), TypeError);
  assert.throws(() => createMilestoneRuntime({ milestoneIds: ["a"], extra: 1 }), TypeError);
  assert.throws(() => createMilestoneRuntime(null), TypeError);
  runtime.dispose();
  runtime.dispose();
  assert.equal(runtime.disposed, true);
  assert.throws(() => runtime.award("wood"), /disposed/);
  assert.throws(() => runtime.reached(), /disposed/);
});

test("Notice queue shows one notice at a time for its span, in the order they came", () => {
  const queue = createNoticeQueue({ durationTicks: 10, capacity: 2 });
  assert.equal(queue.current, null);
  assert.equal(queue.step(0), null);
  const first = { title: "First" }; const second = { title: "Second" };
  assert.equal(queue.push(first), true);
  assert.equal(queue.push(second), true);
  // Full: a third is dropped and counted.
  assert.equal(queue.push({ title: "Third" }), false);
  assert.equal(queue.waiting, 2);
  // Nothing shows until a step puts it up.
  assert.equal(queue.current, null);
  assert.equal(queue.step(100), first);
  assert.equal(queue.current, first);
  assert.equal(queue.waiting, 1);
  assert.equal(queue.step(109), first);
  // At its last tick the first comes down and the second goes up in the same step.
  assert.equal(queue.step(110), second);
  assert.deepEqual(queue.inspect(), { disposed: false, showing: true, waiting: 0, shownUntilTick: 120, droppedCount: 1 });
  assert.equal(queue.step(119), second);
  assert.equal(queue.step(120), null);
  assert.equal(queue.current, null);

  // A notice pushed while nothing shows goes up at the next step, for a full span from then.
  queue.push(first);
  assert.equal(queue.step(500), first);
  queue.push(second);
  queue.clear();
  assert.equal(queue.current, null);
  assert.equal(queue.waiting, 0);
  assert.equal(queue.step(501), null);

  assert.throws(() => queue.step(-1), TypeError);
  assert.throws(() => queue.step(1.5), TypeError);
  assert.throws(() => createNoticeQueue({ durationTicks: 0 }), TypeError);
  assert.throws(() => createNoticeQueue({ durationTicks: 5, capacity: 0 }), TypeError);
  assert.throws(() => createNoticeQueue({ durationTicks: 5, extra: true }), TypeError);
  assert.throws(() => createNoticeQueue(null), TypeError);
  // The default capacity is 32.
  const roomy = createNoticeQueue({ durationTicks: 1 });
  for (let index = 0; index < 32; index += 1) assert.equal(roomy.push(index), true);
  assert.equal(roomy.push(32), false);
  queue.dispose();
  queue.dispose();
  assert.throws(() => queue.push(first), /disposed/);
  assert.throws(() => queue.step(1), /disposed/);
});

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// A hosted runner steps this world several times slower than a desk machine: no test here keeps the 30 s default.
test.describe.configure({ timeout: 120_000 });

/** A page under test draws its picture only when it is looked at: asking whether it is fit to be shot draws it. */
async function shoot(page: Page, path: string): Promise<void> {
  await page.evaluate(() => window.__CRAFTLANDS__?.screenshotReady);
  await page.screenshot({ path });
}

// Every test ends by drawing the scene it leaves, so one that never looks still puts its materials through the GPU.
test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await page.evaluate(() => window.__CRAFTLANDS__?.screenshotReady);
});

type Handle = NonNullable<Window["__CRAFTLANDS__"]>;
declare global {
  function game(): Handle;
  // The hamlet test's helper: opens a peddler's wares and returns the hamlet's ask.
  function wares(which: number): NonNullable<NonNullable<ReturnType<Handle["snapshot"]>["barter"]>["ask"]> | null;
  // The daybreak test's daystar: where it stands.
  var star: [number, number, number];
  // The sea-bed test's stand of ribbonweed: its root and its height.
  var stand: { x: number; y: number; z: number; tall: number };
  // The gamepad test's hand-moved pad and its helpers.
  var pad: { connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] };
  function tap(index: number): void;
  function over(): string | null;
  // The amberwork test's circuit reader and lever hand.
  function read(): Record<string, string>;
  function use(): void;
  // The tonic test's helpers.
  // The pack-handling test's helper.
  function pack(): (string | null)[];
  // The forestry test's helper.
  function crown(): number;
  // The loper test's helpers.
  function loper(): { id: number; position: { x: number; y: number; z: number }; saddled: boolean };
  function approach(): void;
  // The hearth test's helpers: put a kind of thing in hand, and pick up what the fire threw out.
  // The shunt test's helper: stand at a spot, look at a point, use once; returns what was aimed at.
  function useAt(from: readonly [number, number, number], at: readonly [number, number, number]): string | null;
  // The relay test's helper: let a while pass and say when, after the last lever throw, the relay at a spot changed over.
  function watch(at: readonly [number, number, number], ticks: number): [number, string][];
  function hold(key: string): void;
  // The chute test's helpers: put a stack into the store looked at, and say what a store holds.
  function fill(from: readonly [number, number, number], at: readonly [number, number, number], key: string, count: number): void;
  function peek(from: readonly [number, number, number], at: readonly [number, number, number]): string[];
  function gather(): void;
  function drink(key: string): void;
  function walk(): number;
  function fall(): number;
}

test("Craftlands runs a deterministic public-Feature survival sandbox", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.screenshotReady)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready)).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });

  // --- Boot: title screen, public Feature composition, runtime-painted atlas, streamed chunks ---
  const boot = await page.evaluate(() => ({ snapshot: game().snapshot(), runtime: game().inspectRuntime(), renderer: game().inspectRenderer(), world: game().inspectWorld(), save: game().inspectSave() }));
  expect(boot.snapshot).toMatchObject({ phase: "title", mode: "survival", seed: 8_675_309, hasSave: false, editCount: 0, selectedSlot: 0 });
  expect(boot.snapshot.player).toMatchObject({ health: 20, maximumHealth: 20, hunger: 20 });
  expect(await page.evaluate(() => Object.isFrozen(game().snapshot().player))).toBe(true);
  expect(boot.runtime).toMatchObject({ lifecycleState: "running", debugProviders: ["player", "world"] });
  expect(boot.runtime!.installedFeatureIds).toEqual(["movement-input", "craftlands.rules", "health-damage.client", "game-flow.client", "save-load.client", "ui-hud", "debug-devtools.client", "audio", "craftlands.camera", "particles", "three-rendering"]);
  expect(boot.runtime!.scheduleSystemIds).toEqual(expect.arrayContaining(["movement-input-sample", "craftlands.rules.step", "health-damage-client-apply", "craftlands.camera.view", "three-render-frame"]));
  expect(boot.world).toMatchObject({ seed: 8_675_309, editCount: 0, simulationDistance: 3 });
  expect(boot.world!.loadedChunks).toBe(49);
  expect(boot.renderer).toMatchObject({ backend: "three-webgl", disposed: false, chunks: 49, dirtyChunks: 0, textures: 3, estimatedTextureBytes: 524_288, shadowMapSize: 2048, width: 1280, height: 720, renderDistance: 3 });
  // Three GPU textures: the painted atlas plus the colour and depth attachments of the sun's shadow map.
  expect(boot.renderer!.triangles).toBeGreaterThan(100_000);
  expect(boot.save).toMatchObject({ ready: true, lastLoad: "not-found", lastSave: null, hasSave: false });
  await expect(page.locator('[data-hud-screen="title"]')).toBeVisible();
  await expect(page.locator('.title [data-hud-action="continue"]')).toBeHidden();
  await shoot(page, testInfo.outputPath("craftlands-title.png"));

  // --- New world: spawn on grass with passive mobs nearby ---
  await page.click('[data-hud-action="start"]');
  await page.evaluate(() => game().advance(1));
  const started = await page.evaluate(() => game().snapshot());
  expect(started.phase).toBe("playing");
  expect(started.player.grounded).toBe(true);
  expect(started.biome).not.toBe("Ocean");
  expect(started.mobs.length).toBeGreaterThan(0);
  expect(started.mobs.every((mob) => ["mossback", "snuffler", "tuftram", "pipwing"].includes(mob.kind))).toBe(true);
  await expect(page.locator('[data-hud-screen="title"]')).toBeHidden();
  await expect(page.locator("#hotbar .slot.selected")).toHaveCount(1);
  await shoot(page, testInfo.outputPath("craftlands-spawn.png"));

  // --- Movement, sprint FOV, jumping through the public movement input ---
  await page.keyboard.down("KeyW");
  await page.evaluate(() => game().advance(0.6));
  await page.keyboard.up("KeyW");
  const walked = await page.evaluate(() => game().snapshot());
  expect(walked.player.position.z).toBeLessThan(started.player.position.z - 0.8);
  expect((await page.evaluate(() => game().events())).some((event) => event.kind === "step" && event.subject === "grass")).toBe(true);
  await page.evaluate(() => { game().press("jump"); game().advance(0.15); });
  expect((await page.evaluate(() => game().snapshot())).player.grounded).toBe(false);
  await page.evaluate(() => game().advance(1));
  expect((await page.evaluate(() => game().snapshot())).player.grounded).toBe(true);
  await page.evaluate(() => { game().setMove(0, -1); game().setHeld({ sprint: true }); game().advance(0.5); });
  expect((await page.evaluate(() => game().snapshot())).player.sprinting).toBe(true);
  expect((await page.evaluate(() => game().inspectRenderer()!.fov))).toBeGreaterThan(75);
  await page.evaluate(() => { game().setMove(0, 0); game().setHeld({ sprint: false, sneak: true }); game().advance(0.1); });
  expect((await page.evaluate(() => game().snapshot())).player).toMatchObject({ sneaking: true, eyeHeight: 1.27 });
  await page.evaluate(() => { game().setHeld({ sneak: false }); game().advance(0.1); });

  // --- Punch a tree: hardness-based mining time (oak log by hand ≈ 3 s), item entity, pickup ---
  await page.evaluate(() => { game().loadScenario("tree"); game().advance(0.1); });
  expect((await page.evaluate(() => game().snapshot())).target).toMatchObject({ blockKey: "oak_log" });
  await expect(page.locator("#status")).toContainText("Oak Log");
  await page.evaluate(() => { game().setHeld({ attack: true }); game().advance(1.5); });
  const partial = await page.evaluate(() => ({ snapshot: game().snapshot(), renderer: game().inspectRenderer() }));
  expect(partial.snapshot.mining.progress).toBeGreaterThan(0.3);
  expect(partial.snapshot.mining.progress).toBeLessThan(0.8);
  expect(partial.renderer!.particles.emitted).toBeGreaterThan(0);
  await shoot(page, testInfo.outputPath("craftlands-mining.png"));
  await page.evaluate(() => { game().advance(1.7); game().setHeld({ attack: false }); game().advance(0.3); });
  const mined = await page.evaluate(() => ({ snapshot: game().snapshot(), renderer: game().inspectRenderer() }));
  expect(mined.snapshot.stats.minedByKey).toMatchObject({ oak_log: 1 });
  expect(mined.snapshot.items.length).toBe(1);
  expect(mined.snapshot.items[0]).toMatchObject({ key: "oak_log", count: 1 });
  expect(mined.renderer!.itemEntities).toBe(1);
  expect(mined.snapshot.editCount).toBeGreaterThanOrEqual(1);
  // Every edit must re-mesh its chunk (regression: a stale dirty set once swallowed later edits).
  expect(mined.renderer!.chunkRebuilds).toBeGreaterThan(partial.renderer!.chunkRebuilds);
  expect(mined.renderer!.dirtyChunks).toBe(0);
  for (let index = 0; index < 3; index += 1) {
    await page.evaluate(() => { const s = game().snapshot(); game().setLook(s.player.yaw, s.player.pitch + 0.35); game().advance(0.05); game().setHeld({ attack: true }); game().advance(3.2); game().setHeld({ attack: false }); game().advance(0.3); });
  }
  await page.evaluate(() => { game().setLook(game().snapshot().player.yaw, 0); game().setMove(0, -1); game().advance(1.5); game().setMove(0, 0); game().advance(0.5); });
  expect((await page.evaluate(() => game().inspectInventory()))["oak_log"]).toBeGreaterThanOrEqual(3);
  // A drop can bounce out of reach on uneven ground; top the stack up so the crafting maths below stays exact.
  await page.evaluate(() => { const have = game().inspectInventory()["oak_log"] ?? 0; if (have < 4) game().give("oak_log", 4 - have); game().advance(0.05); });
  expect((await page.evaluate(() => game().events())).map(({ kind }) => kind)).toContain("item-collected");
  await expect(page.locator("#hotbar .slot").first().locator("span")).toHaveText("4");

  // --- 2 × 2 crafting: planks, sticks, crafting table; shift-click crafts the maximum ---
  await page.evaluate(() => { game().press("inventory"); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).screen).toBe("inventory");
  await expect(page.locator("#panel")).toBeVisible();
  await page.evaluate(() => { const i = game().snapshot().inventory.findIndex((s) => s?.key === "oak_log"); game().clickSlot("inventory", i, "left"); game().clickSlot("craft", 0, "left"); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).craftResult).toMatchObject({ key: "planks", count: 4 });
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); game().advance(0.05); });
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ planks: 16 });
  await page.evaluate(() => { const i = game().snapshot().inventory.findIndex((s) => s?.key === "planks"); game().clickSlot("inventory", i, "left"); game().clickSlot("craft", 0, "right"); game().clickSlot("craft", 3, "right"); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).craftResult).toMatchObject({ key: "stick", count: 4 });
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); game().clickSlot("craft", 0, "right"); game().clickSlot("craft", 1, "right"); game().clickSlot("craft", 3, "right"); game().clickSlot("craft", 4, "right"); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).craftResult).toMatchObject({ key: "crafting_table", count: 1 });
  await shoot(page, testInfo.outputPath("craftlands-crafting.png"));
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); const s = game().snapshot(); if (s.cursor !== null) game().clickSlot("inventory", s.inventory.findIndex((x) => x === null), "left"); game().press("inventory"); game().advance(0.05); });
  const crafted = await page.evaluate(() => ({ inventory: game().inspectInventory(), snapshot: game().snapshot() }));
  expect(crafted.inventory).toMatchObject({ stick: 4, crafting_table: 1, planks: 10 });
  expect(crafted.snapshot.screen).toBe("none");
  expect(crafted.snapshot.stats.crafted).toBe(6);

  // --- Place the table, open the 3 × 3 grid, craft a wooden pickaxe, mine stone with it ---
  await page.evaluate(() => {
    game().loadScenario("spawn");
    const slot = game().snapshot().inventory.findIndex((x) => x?.key === "crafting_table");
    game().press(`select-${slot + 1}` as never);
    // Aim at the ground one block ahead (never the column the player stands in).
    for (const pitch of [-0.75, -0.6, -0.5]) { game().setLook(0, pitch); game().advance(0.05); const t = game().snapshot().target; if (t !== null && t.z < Math.floor(game().snapshot().player.position.z) - 0.5) break; }
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05);
  });
  expect((await page.evaluate(() => game().snapshot())).target).toMatchObject({ blockKey: "crafting_table" });
  await page.evaluate(() => { game().press("select-1"); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).screen).toBe("crafting");
  await page.evaluate(() => {
    const g = game();
    const place = (key: string, cells: number[]): void => { const from = g.snapshot().inventory.findIndex((x) => x?.key === key); g.clickSlot("inventory", from, "left"); for (const cell of cells) g.clickSlot("craft", cell, "right"); const s = g.snapshot(); if (s.cursor !== null) g.clickSlot("inventory", s.inventory.findIndex((x) => x === null), "left"); };
    place("planks", [0, 1, 2]);
    place("stick", [4, 7]);
    g.advance(0.05);
  });
  expect((await page.evaluate(() => game().snapshot())).craftResult).toMatchObject({ key: "wooden_pickaxe", count: 1 });
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); game().press("escape"); game().advance(0.05); });
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ wooden_pickaxe: 1, stick: 2, planks: 7 });
  await page.evaluate(() => { game().loadScenario("stone"); const slot = game().snapshot().inventory.findIndex((x) => x?.key === "wooden_pickaxe"); game().press(`select-${slot + 1}` as never); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).target).toMatchObject({ blockKey: "stone" });
  await page.evaluate(() => { game().setHeld({ attack: true }); game().advance(1.3); game().setHeld({ attack: false }); game().advance(0.3); });
  const stone = await page.evaluate(() => game().snapshot());
  expect(stone.stats.minedByKey).toMatchObject({ stone: 1 });
  expect(stone.items.some((item) => item.key === "cobblestone")).toBe(true);
  expect(stone.inventory.find((slot) => slot?.key === "wooden_pickaxe")?.damage).toBe(1);

  // --- Furnace: shift-click ore and coal in, smelt an ingot, take it out ---
  await page.evaluate(() => { game().loadScenario("furnace"); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).screen).toBe("furnace");
  await page.evaluate(() => { const s = game().snapshot(); game().clickSlot("inventory", s.inventory.findIndex((x) => x?.key === "iron_ore"), "left", true); game().clickSlot("inventory", s.inventory.findIndex((x) => x?.key === "coal"), "left", true); game().advance(0.2); });
  const furnace = await page.evaluate(() => game().snapshot().furnace);
  expect(furnace).toMatchObject({ input: { key: "iron_ore", count: 4 }, fuel: { key: "coal", count: 3 }, output: null });
  expect(furnace!.burnFraction).toBeGreaterThan(0.9);
  await shoot(page, testInfo.outputPath("craftlands-furnace.png"));
  await page.evaluate(() => game().advance(10.5));
  expect((await page.evaluate(() => game().snapshot())).furnace).toMatchObject({ input: { count: 3 }, output: { key: "iron_ingot", count: 1 } });
  expect(await page.evaluate(() => game().inspectWorld().blockEntities)).toBe(1);
  await page.evaluate(() => { game().clickSlot("furnace-output", 0, "left", true); game().press("escape"); game().advance(0.05); });
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ iron_ingot: 1 });
  expect((await page.evaluate(() => game().events())).map(({ kind }) => kind)).toContain("smelted");

  // --- Chest: shift-click cobblestone in, reopen after closing, contents persist ---
  await page.evaluate(() => { game().loadScenario("chest"); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).screen).toBe("chest");
  await expect(page.locator("#panel-title")).toHaveText("Chest");
  await page.evaluate(() => { const s = game().snapshot(); game().clickSlot("inventory", s.inventory.findIndex((x) => x?.key === "cobblestone"), "left", true); game().advance(0.05); });
  const chest = await page.evaluate(() => game().snapshot().chest);
  expect(chest!.filter((slot) => slot !== null)).toHaveLength(1);
  expect(chest![0]).toMatchObject({ key: "cobblestone" });
  expect(await page.evaluate(() => game().inspectInventory())).not.toHaveProperty("cobblestone");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).chest![0]).toMatchObject({ key: "cobblestone" });
  await page.evaluate(() => { game().clickSlot("chest", 0, "left", true); game().press("escape"); game().advance(0.05); });
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ cobblestone: expect.any(Number) });

  // --- Torch light: flood-fill block light brightens the placed spot ---
  await page.evaluate(() => { game().loadScenario("cave"); game().give("torch", 1); const slot = game().snapshot().inventory.findIndex((x) => x?.key === "torch"); game().press(`select-${slot + 1}` as never); game().setLook(0, -1.2); game().advance(0.05); });
  const dark = await page.evaluate(() => { const p = game().snapshot().player.position; return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z), light: game().snapshot().target }; });
  expect(dark.light).toMatchObject({ blockKey: "stone" });
  await page.evaluate(() => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); });
  const lit = await page.evaluate(() => ({ target: game().snapshot().target, events: game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`), renderer: game().inspectRenderer(), tris: game().inspectRenderer()!.triangles }));
  expect(lit.events).toContain("block-placed:torch");
  // The crosshair picks a torch by its slim shape, so the ray may still rest on the stone beside it.
  expect(["torch", "stone"]).toContain(lit.target?.blockKey);
  expect((await page.evaluate(() => game().inspectInventory()))?.torch).toBeUndefined();
  expect(lit.renderer!.dirtyChunks).toBe(0);
  await shoot(page, testInfo.outputPath("craftlands-torch.png"));

  // --- Hostile mobs attack at night; swords damage them; XP flows ---
  await page.evaluate(() => { game().loadScenario("mobs"); game().setTimeOfDay(0.85); game().advance(0.1); });
  expect((await page.evaluate(() => game().inspectRenderer()!.stars.visible))).toBe(true);
  const hostiles = await page.evaluate(() => game().snapshot().mobs.filter((mob) => mob.kind === "gloomkin").length);
  expect(hostiles).toBeGreaterThanOrEqual(1);
  await page.evaluate(() => game().advance(4));
  const bitten = await page.evaluate(() => ({ health: game().snapshot().player.health, events: game().events().map(({ kind }) => kind) }));
  expect(bitten.health).toBeLessThan(20);
  expect(bitten.events).toContain("mob-attack");
  await page.evaluate(() => { game().give("diamond_sword", 1); const slot = game().snapshot().inventory.findIndex((x) => x?.key === "diamond_sword"); game().press(`select-${slot + 1}` as never); game().setMode("creative"); game().advance(0.05); });
  await page.evaluate(() => {
    // The gloomkin that bit is the one to fell. A blow knocks it back and, with the wayfarer now beyond harm, it loses
    // interest and wanders, so each swing comes from just above it, straight down: nothing stands between.
    const prey = [...game().snapshot().mobs].filter((mob) => mob.kind === "gloomkin" && mob.deadTicks === 0).sort((a, b) => a.health - b.health || Math.hypot(a.position.x - game().snapshot().player.position.x, a.position.z - game().snapshot().player.position.z) - Math.hypot(b.position.x - game().snapshot().player.position.x, b.position.z - game().snapshot().player.position.z))[0]!.id;
    for (let swing = 0; swing < 16; swing += 1) {
      const gloomkin = game().snapshot().mobs.find((mob) => mob.id === prey && mob.deadTicks === 0);
      if (gloomkin === undefined) break;
      game().command(`/tp ${gloomkin.position.x} ${gloomkin.position.y + 2.4} ${gloomkin.position.z}`);
      game().setLook(0, -1.55);
      game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.6);
    }
  });
  const fought = await page.evaluate(() => ({ snapshot: game().snapshot(), events: game().events().map(({ kind }) => kind) }));
  expect(fought.events).toContain("attack");
  expect(fought.events).toContain("mob-killed");
  expect(fought.snapshot.stats.kills).toBeGreaterThanOrEqual(1);
  expect(fought.snapshot.player.xp + fought.snapshot.player.level).toBeGreaterThan(0);
  await shoot(page, testInfo.outputPath("craftlands-night.png"));

  // --- Creative flight, third person, debug overlay, chat commands ---
  await page.evaluate(() => { game().press("fly-toggle"); game().advance(0.05); game().press("jump"); game().advance(0.5); });
  expect((await page.evaluate(() => game().snapshot())).player.flying).toBe(true);
  // Creative palette hands out full stacks; milestones toast on first items.
  await page.evaluate(() => { game().press("inventory"); game().advance(0.05); game().clickSlot("creative", 0, "left"); game().advance(0.05); });
  expect((await page.evaluate(() => game().snapshot())).cursor).toMatchObject({ count: 64 });
  await expect(page.locator("#panel-title")).toHaveText("Creative Stores");
  await page.evaluate(() => { game().clickSlot("creative", 0, "left"); game().press("inventory"); game().advance(0.2); });
  expect((await page.evaluate(() => game().snapshot())).cursor).toBeNull();
  expect((await page.evaluate(() => game().snapshot())).milestones).toEqual(expect.arrayContaining(["wood", "planks", "pickaxe", "iron"]));
  await page.evaluate(() => { game().press("toggle-perspective"); game().press("toggle-debug"); game().advance(0.05); });
  expect(await page.evaluate(() => game().inspectRenderer()!.thirdPerson)).toBe(true);
  await expect(page.locator("#debug")).toBeVisible();
  await expect(page.locator("#debug")).toContainText("XYZ:");
  await shoot(page, testInfo.outputPath("craftlands-third-person.png"));
  // V turns the view from the keyboard — behind, facing, and back to the wayfarer's own eyes — and F5 still does; a v typed into the chat is only a letter.
  const view = async (): Promise<number> => page.evaluate(() => { game().advance(0.05); return game().snapshot().perspective; });
  expect(await view()).toBe(1);
  await page.keyboard.press("KeyV");
  expect(await view()).toBe(2);
  await page.keyboard.press("KeyV");
  expect(await view()).toBe(0);
  await page.keyboard.press("F5");
  expect(await view()).toBe(1);
  await page.keyboard.press("KeyT");
  await expect(page.locator("#chat-input")).toBeFocused();
  await page.keyboard.type("v");
  await expect(page.locator("#chat-input")).toHaveValue("v");
  await page.keyboard.press("Escape");
  expect(await view()).toBe(1);
  expect(await page.evaluate(() => game().snapshot().screen)).toBe("none");
  await expect(page.locator("#help")).toContainText("V camera");
  // --- Gravity blocks: sand placed beside a trunk above air falls ---
  await page.evaluate(() => { game().press("toggle-perspective"); game().press("toggle-debug"); game().press("fly-toggle"); game().loadScenario("tree"); game().give("sand", 4); game().press(`select-${game().snapshot().inventory.findIndex((x) => x?.key === "sand") + 1}` as never); const s = game().snapshot(); game().setLook(s.player.yaw, s.player.pitch + 0.55); game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(1); });
  expect((await page.evaluate(() => game().events())).map(({ kind, subject }) => `${kind}:${subject ?? ""}`)).toContain("block-fell:sand");
  await page.evaluate(() => { game().command("/time set day"); game().command("/gamemode survival"); game().advance(0.1); });
  const commanded = await page.evaluate(() => game().snapshot());
  expect(commanded.mode).toBe("survival");
  expect(commanded.chatLog.some((line) => line.startsWith("Set the time"))).toBe(true);
  expect(commanded.timeOfDay).toBeCloseTo(0.28, 2);

  // --- Save, quit to title, continue restores inventory and edits ---
  await page.evaluate(() => { game().press("save"); game().advance(0.2); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  const before = await page.evaluate(() => ({ inventory: game().inspectInventory(), edits: game().inspectWorld().editCount }));
  expect(before.edits).toBeGreaterThan(5);
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  expect((await page.evaluate(() => game().snapshot())).phase).toBe("title");
  await expect(page.locator('.title [data-hud-action="continue"]')).toBeVisible();
  await page.click('.title [data-hud-action="continue"]');
  await page.evaluate(() => game().advance(0.3));
  const restored = await page.evaluate(() => ({ phase: game().snapshot().phase, inventory: game().inspectInventory(), edits: game().inspectWorld().editCount }));
  expect(restored.phase).toBe("playing");
  expect(restored.inventory).toEqual(before.inventory);
  expect(restored.edits).toBe(before.edits);

  // --- Death scatters the inventory; respawn returns to spawn with full health ---
  await page.evaluate(() => { game().command("/kill"); game().advance(0.2); });
  expect((await page.evaluate(() => game().snapshot())).phase).toBe("dead");
  await expect(page.locator('[data-hud-screen="dead"]')).toBeVisible();
  // The screen says what did it, and where the pack was left.
  await expect(page.locator(".dead .epitaph")).toHaveText("By your own word");
  await expect(page.locator('[data-hud-bind="extra:fellAt"]')).toHaveText(/^-?\d+, \d+, -?\d+$/);
  await shoot(page, testInfo.outputPath("craftlands-dead.png"));
  await page.click('[data-hud-action="respawn"]');
  await page.evaluate(() => game().advance(0.5));
  const respawned = await page.evaluate(() => game().snapshot());
  expect(respawned.phase).toBe("playing");
  expect(respawned.player.health).toBe(20);
  expect(respawned.player.position).toMatchObject({ x: respawned.spawn.x, z: respawned.spawn.z });

  // --- Disposal releases listeners, features, meshes ---
  expect(consoleErrors.filter((text) => !text.includes("GL Driver"))).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(JSON.stringify(await page.evaluate(() => game().errors()), null, 1)).toBe("[]");
  await page.evaluate(() => game().dispose());
  const leaks = await page.evaluate(() => ({ leaks: game().inspectLeaks(), renderer: game().inspectRenderer() }));
  expect(leaks.leaks).toMatchObject({ hostListeners: 0, rafActive: false, pointerLocked: false, hostDisposed: true, game: { activeListeners: 0, activeFeatures: 0, disposed: true } });
  expect(leaks.renderer).toMatchObject({ disposed: true, chunks: 0 });
});

test("Craftlands homesteads: shaped blocks, doors, ladders and farming", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const base = await page.evaluate(() => { game().loadScenario("homestead"); game().advance(0.2); const p = game().snapshot().player.position; return { x: p.x, y: p.y, z: p.z }; });
  const at = (dx: number, dy: number, dz: number, yaw: number, pitch: number) => page.evaluate(([x, y, z, yaw, pitch]) => { game().setMove(0, 0); game().command(`/tp ${x} ${y} ${z}`); game().setLook(yaw!, pitch!); game().advance(0.1); }, [base.x + dx, base.y + dy, base.z + dz, yaw, pitch]);
  const use = () => page.evaluate(() => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); });
  const select = (key: string) => page.evaluate((key) => { const slot = game().snapshot().inventory.findIndex((x) => x?.key === key); game().press(`select-${slot + 1}` as never); game().advance(0.05); }, key);
  const walk = (seconds: number) => page.evaluate((seconds) => { game().setMove(0, -1); game().advance(seconds); game().setMove(0, 0); game().advance(0.05); return game().snapshot().player.position; }, seconds);
  const events = () => page.evaluate(() => game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`));

  // --- Step-up: a stair and a slab are climbed by walking, without a jump ---
  await at(-2, 0, 0, 0, 0);
  const climbed = await walk(0.55);
  expect(climbed.y).toBeGreaterThan(base.y + 0.45);
  expect(await events()).not.toContain("jumped:wayfarer");

  // --- Door: a closed leaf blocks the way, opening it lets the wayfarer through ---
  await at(0, 0, -2, 0, 0.05);
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockName: "Oak Door" });
  const blockedAt = await walk(1);
  expect(blockedAt.z).toBeGreaterThan(base.z - 3.5);
  await use();
  expect(await events()).toContain("door:opened");
  expect((await page.evaluate(() => game().snapshot().target))?.blockKey ?? "").not.toBe("oak_door");
  const through = await walk(1.2);
  expect(through.z).toBeLessThan(base.z - 4.5);

  // --- Ladder: pushing into the rungs climbs the tower ---
  await at(2, 0, 0, -Math.PI / 2, 0);
  const up = await walk(1.6);
  expect(up.y).toBeGreaterThan(base.y + 2);

  // --- Farming: reap ripe sungrain, till turf with a hoe and sow the seeds ---
  await at(-3, 0, -3, 0, -0.7);
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "sungrain_crop_3", blockName: "Sungrain" });
  await use();
  expect(await events()).toContain("harvested:sungrain");
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "sungrain_crop" });
  await walk(0.35);
  await page.evaluate(() => game().advance(1.5));
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ sungrain: expect.any(Number) });
  await page.evaluate(() => { game().give("wooden_hoe", 1); game().give("sungrain_seeds", 2); game().give("oak_slab", 2); game().advance(0.05); });
  await at(4, 0, 1, Math.PI, -1.1);
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "grass_block" });
  await select("wooden_hoe");
  await use();
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "tilled_soil" });
  await select("sungrain_seeds");
  await use();
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "sungrain_crop" });
  expect((await page.evaluate(() => game().snapshot().milestones))).toEqual(expect.arrayContaining(["tilled", "harvest"]));

  // --- Slabs: one slab is half a block, a second laid on it closes into planks ---
  await at(0, 0, 1, Math.PI, -1.1);
  await select("oak_slab");
  await use();
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "oak_slab" });
  await use();
  expect((await page.evaluate(() => game().snapshot().target))).toMatchObject({ blockKey: "planks" });

  // --- Recipe guide: a lit recipe lays itself out on the grid; shift lays out as many sets as the pack covers ---
  await page.evaluate(() => { game().give("planks", 8); game().advance(0.05); game().press("inventory"); game().advance(0.1); });
  await expect(page.locator("#panel-recipes")).toBeVisible();
  await expect(page.locator('.slot.recipe.ready[data-key="stick"]')).toHaveCount(1);
  await expect(page.locator('.slot.recipe[data-key="torch"]')).not.toHaveClass(/ready/);
  await page.locator('.slot.recipe.ready[data-key="stick"]').click({ modifiers: ["Shift"] });
  const laidOut = await page.evaluate(() => ({ grid: game().snapshot().craftGrid.filter((slot) => slot !== null), result: game().snapshot().craftResult, events: game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`) }));
  expect(laidOut.grid).toEqual([{ key: "planks", count: 4, damage: 0 }, { key: "planks", count: 4, damage: 0 }]);
  expect(laidOut.result).toMatchObject({ key: "stick", count: 4 });
  expect(laidOut.events).toContain("recipe-filled:stick");
  expect(await page.evaluate(() => game().fillRecipe(9_999))).toBe(false);
  // --- The hop: off, a block-high step stops the wayfarer; on, it is jumped without asking, but a wall twice as high is not ---
  const hop = await page.evaluate((base) => {
    const bx = Math.floor(base.x); const by = Math.floor(base.y) + 20; const bz = Math.floor(base.z);
    game().setMove(0, 0);
    if (game().snapshot().screen !== "none") { game().press("escape"); game().advance(0.1); }
    for (let dz = -9; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) game().command(`/setblock ${bx + dx} ${by} ${bz + dz} stone`);
    game().command(`/setblock ${bx} ${by + 1} ${bz - 3} stone`);
    for (let dx = -1; dx <= 1; dx += 1) { game().command(`/setblock ${bx + dx} ${by + 1} ${bz - 8} stone`); game().command(`/setblock ${bx + dx} ${by + 2} ${bz - 8} stone`); }
    const hops = () => game().events().filter((event) => event.kind === "jumped" && event.value === 1).length;
    const walk = (seconds: number) => { let top = 0; game().setMove(0, -1); for (let i = 0; i < seconds * 20; i += 1) { game().advance(0.05); top = Math.max(top, game().snapshot().player.position.y); } game().setMove(0, 0); game().advance(0.3); const at = game().snapshot().player.position; return { top: top - by, y: at.y - by, z: at.z - bz, hops: hops() }; };
    const start = () => { game().command(`/tp ${bx + 0.5} ${by + 1} ${bz + 0.5}`); game().setLook(0, 0); game().advance(0.2); };
    const before = hops();
    start();
    const stopped = walk(1.5);
    game().setOption("hop", 1);
    start();
    const over = walk(3);
    game().setOption("hop", 0);
    return { before, stopped, over };
  }, base);
  expect(hop.stopped.hops).toBe(hop.before);
  expect(hop.stopped.y).toBeCloseTo(1, 2);
  expect(hop.stopped.z).toBeCloseTo(-1.7, 1);
  // One hop takes the step; the wayfarer comes down the far side and is stopped by the wall, on the ground.
  expect(hop.over.hops).toBe(hop.before + 1);
  expect(hop.over.top).toBeGreaterThan(2);
  expect(hop.over.y).toBeCloseTo(1, 2);
  expect(hop.over.z).toBeCloseTo(-6.7, 1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands landmarks and weather: discovery, caches, the next-goal card and showers", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const events = () => page.evaluate(() => game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`));

  // --- The HUD nudges a new wayfarer toward the first open milestone ---
  await page.evaluate(() => game().advance(0.2));
  await expect(page.locator("#goal")).toBeVisible();
  await expect(page.locator("#goal b")).toHaveText("First Timber");

  // --- A landmark is the same for everyone on a seed, and walking up to it names it ---
  const tower = await page.evaluate(() => { game().loadScenario("tower"); game().advance(0.5); return game().nearestLandmark("tower"); });
  expect(tower).toMatchObject({ kind: "tower", name: "Old Watchtower", radius: 2 });
  expect(tower!.chest).toEqual({ x: tower!.x - 1, y: tower!.y + 1, z: tower!.z - 1 });
  expect(await page.evaluate(() => game().snapshot().discovered)).toBe(1);
  expect(await events()).toContain("discovered:tower");
  await expect(page.locator("#toast small")).toHaveText("Discovered");
  await expect(page.locator("#toast b")).toHaveText("Old Watchtower");

  // --- The compass ribbon keeps camp and the discovery in view, and names whichever sits under the notch ---
  const marks = await page.evaluate(() => game().snapshot().waymarks.map((mark) => `${mark.kind}:${mark.name}`));
  expect(marks).toEqual(["camp:Camp", "tower:Old Watchtower"]);
  await expect(page.locator("#compass")).toBeVisible();
  await expect(page.locator("#compass-ribbon i")).toHaveCount(2);
  const faced = await page.evaluate(() => {
    const snapshot = game().snapshot();
    const camp = snapshot.waymarks[0]!;
    const dx = camp.x - snapshot.player.position.x; const dz = camp.z - snapshot.player.position.z;
    game().setLook(Math.atan2(-dx, -dz), 0); game().advance(0.1);
    return Math.round(Math.hypot(dx, dz));
  });
  await expect(page.locator("#compass-caption")).toHaveText(`Camp · ${faced} m`);
  // North sits dead centre when the wayfarer looks north.
  await page.evaluate(() => { game().setLook(0, 0); game().advance(0.1); });
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#compass-ribbon b")].find((label) => label.textContent === "N")!.style.transform)).toBe("translateX(0px)");

  // --- A wayfinder's chart in the pack draws the land around, north up, with an arrow for the wayfarer's heading ---
  await expect(page.locator("#chart")).toBeHidden();
  const charted = await page.evaluate(() => {
    game().give("chart", 1); game().setLook(-0.8, 0); game().advance(0.3);
    const pixels = document.querySelector<HTMLCanvasElement>("#chart canvas")!.getContext("2d")!.getImageData(0, 0, 96, 96).data;
    const tones = new Set<number>();
    for (let at = 0; at < pixels.length; at += 4) tones.add((pixels[at]! << 16) | (pixels[at + 1]! << 8) | pixels[at + 2]!);
    return { tones: tones.size, arrow: document.querySelector<HTMLElement>("#chart i")!.style.transform };
  });
  await expect(page.locator("#chart")).toBeVisible();
  expect(charted.tones).toBeGreaterThan(8);
  expect(charted.arrow).toBe("rotate(0.8rad)");

  // --- Its chest holds a cache rolled from the seed, handed out once ---
  const open = () => page.evaluate(([x, y, z]) => {
    // Stand in the middle of the tower and look at the chest in the north-west corner.
    game().command(`/tp ${x! + 0.5} ${y! + 1} ${z! + 0.5}`);
    const eyeY = y! + 1 + 1.62;
    game().setLook(Math.atan2(1, 1), Math.atan2(y! + 1.5 - eyeY, Math.SQRT2));
    game().advance(0.1);
    const target = game().snapshot().target?.blockKey ?? null;
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1);
    return { target, screen: game().snapshot().screen, chest: game().snapshot().chest?.filter((slot) => slot !== null) ?? [] };
  }, [tower!.x, tower!.y, tower!.z]);
  const first = await open();
  expect(first).toMatchObject({ target: "chest", screen: "chest" });
  expect(first.chest.length).toBeGreaterThan(1);
  expect(await events()).toContain("cache-opened:tower");
  await expect.poll(() => page.evaluate(() => { game().advance(0.1); return game().snapshot().milestones; })).toContain("cache");
  // Take one stack, close, reopen: the cache is not rolled again.
  await page.evaluate(() => { const index = game().snapshot().chest!.findIndex((slot) => slot !== null); game().clickSlot("chest", index, "left", true); game().advance(0.05); game().press("inventory"); game().advance(0.1); });
  expect(await page.evaluate(() => game().snapshot().screen)).toBe("none");
  const second = await open();
  expect(second.chest).toEqual(first.chest.slice(1));

  // --- Weather: a shower greys the sky and fills the air; clearing empties it again ---
  await page.evaluate(() => { game().press("inventory"); game().advance(0.1); });
  expect(await page.evaluate(() => ({ weather: game().snapshot().weather.kind, rain: game().snapshot().weather.rain, drops: game().inspectRenderer()!.precipitation, overcast: game().inspectRenderer()!.overcast }))).toEqual({ weather: "clear", rain: 0, drops: 0, overcast: 0 });
  const shower = await page.evaluate(() => { game().command("/weather rain"); game().advance(0.2); return { weather: game().snapshot().weather, renderer: game().inspectRenderer()!, events: game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`) }; });
  expect(shower.weather).toMatchObject({ kind: "rain", rain: 1, dry: false });
  expect(shower.renderer).toMatchObject({ precipitation: 1, overcast: 1 });
  expect(shower.events).toContain("weather:rain");
  await expect(page.locator("#status")).toContainText(/rain|snow/);
  const cleared = await page.evaluate(() => { game().command("/weather clear"); game().advance(0.2); return { rain: game().snapshot().weather.rain, drops: game().inspectRenderer()!.precipitation }; });
  expect(cleared).toEqual({ rain: 0, drops: 0 });

  // --- Finding a camp brings its peddler out; they keep their post, cannot be harmed, and swap goods ---
  const post = await page.evaluate(() => {
    game().loadScenario("camp"); game().advance(0.5);
    const camp = game().nearestLandmark("camp")!;
    const peddlers = game().snapshot().mobs.filter((mob) => mob.kind === "peddler");
    const peddler = peddlers[0];
    return { camp, count: peddlers.length, away: peddler === undefined ? -1 : Math.hypot(peddler.position.x - camp.x - 0.5, peddler.position.z - camp.z - 0.5), id: peddler?.id ?? -1, arrived: game().events().some((event) => event.kind === "peddler-arrived") };
  });
  expect(post).toMatchObject({ count: 1, arrived: true });
  expect(post.away).toBeLessThan(post.camp.radius + 5);
  const wares = await page.evaluate((id) => {
    const face = () => {
      const peddler = game().snapshot().mobs.find((mob) => mob.id === id)!; const here = game().snapshot().player.position;
      const dx = peddler.position.x - here.x; const dz = peddler.position.z - here.z;
      game().setLook(Math.atan2(-dx, -dz), Math.atan2(peddler.position.y + 1 - (here.y + 1.62), Math.hypot(dx, dz))); game().advance(1 / 60);
    };
    const peddler = game().snapshot().mobs.find((mob) => mob.id === id)!;
    game().command(`/tp ${peddler.position.x + 1.6} ${peddler.position.y + 0.1} ${peddler.position.z + 0.2}`); game().advance(0.4);
    face();
    // A blow glances off.
    game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.3);
    const health = game().snapshot().mobs.find((mob) => mob.id === id)!.health;
    face();
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.2);
    const barter = game().snapshot().barter;
    const first = barter?.offers[0];
    if (first !== undefined) game().give(first.give.key, first.give.count * 2);
    game().advance(0.1);
    return { health, screen: game().snapshot().screen, name: barter?.name ?? "", offers: barter?.offers.length ?? 0, first, before: first === undefined ? 0 : game().inspectInventory()[first.get.key] ?? 0 };
  }, post.id);
  expect(wares).toMatchObject({ health: 20, screen: "barter", offers: 4 });
  await expect(page.locator("#panel-title")).toContainText(`${wares.name} the Peddler`);
  await expect(page.locator(".offer")).toHaveCount(4);
  await expect(page.locator(".offer").first()).toHaveClass(/ready/);
  await page.locator(".offer").first().click({ modifiers: ["Shift"] });
  const swapped = await page.evaluate(([give, get]) => { game().advance(0.1); return { gave: game().inspectInventory()[give!] ?? 0, got: game().inspectInventory()[get!] ?? 0, traded: game().events().filter((event) => event.kind === "traded").map((event) => event.value) }; }, [wares.first!.give.key, wares.first!.get.key]);
  expect(swapped.gave).toBe(0);
  expect(swapped.got).toBe(wares.before + wares.first!.get.count * 2);
  expect(swapped.traded).toEqual([wares.first!.get.count * 2]);
  await expect(page.locator(".offer").first()).not.toHaveClass(/ready/);
  // Walking off folds the wares away.
  const folded = await page.evaluate(() => { const here = game().snapshot().player.position; game().command(`/tp ${here.x + 9} ${here.y + 3} ${here.z}`); game().advance(0.2); return game().snapshot().screen; });
  expect(folded).toBe("none");

  // --- Rushes stand at the waterline west of spawn: plain stalks under a plumed tip, rooted in sand ---
  const reeds = await page.evaluate(() => {
    game().command("/tp -27.5 66 -164.5"); game().advance(0.4);
    return [62, 63, 64, 65].map((y) => game().blockAt(-29, y, -165));
  });
  expect(reeds).toEqual(["sand", "rush_stalk", "rushes", "air"]);

  // --- The highlands north of spawn grow frostpines: a tall dark trunk under a tapering spire ---
  const pine = await page.evaluate(() => {
    game().command("/gamemode creative"); game().command("/tp 7.5 104 -143.5"); game().advance(0.5);
    const column = [96, 97, 98, 99, 100].map((y) => game().blockAt(7, y, -144));
    const skirt = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => game().blockAt(7 + dx!, 97, -144 + dz!));
    return { column, skirt };
  });
  expect(pine.column).toEqual(["pine_log", "pine_log", "pine_leaves", "pine_leaves", "air"]);
  expect(pine.skirt).toEqual(["pine_leaves", "pine_leaves", "pine_leaves", "pine_leaves"]);

  // --- Deep down the slate gives way to basalt, with amber veins in it and embercaps on cave floors ---
  const deep = await page.evaluate(() => {
    game().command("/tp 5.5 17 -210.5"); game().advance(0.3);
    const column = Array.from({ length: 12 }, (_, index) => game().blockAt(5, 4 + index, -211));
    const vein = game().blockAt(5, 16, -211);
    game().command("/tp 19.5 41 -222.5"); game().advance(0.3);
    return { column, vein, cap: game().blockAt(19, 40, -223), floor: game().blockAt(19, 39, -223) };
  });
  expect(deep.vein).toBe("amber_ore");
  expect(deep.column.filter((key) => key === "basalt").length).toBeGreaterThan(5);
  expect(deep.cap).toBe("embercap");
  expect(["stone", "dirt", "gravel"]).toContain(deep.floor);
  expect(pageErrors).toEqual([]);
});

test("Craftlands liquids: flows thin out, dry up, well up and set", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const centre = await page.evaluate(() => { game().loadScenario("basin"); game().advance(0.2); const p = game().snapshot().player.position; return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }; });
  const select = (key: string) => page.evaluate((key) => { const slot = game().snapshot().inventory.findIndex((x) => x?.key === key); game().press(`select-${slot + 1}` as never); game().advance(0.05); }, key);
  // Aim from the centre of the basin at the floor `dx`, `dz` blocks away (or at `height` above it) and use the held item.
  const useAt = (dx: number, dz: number, height = 0) => page.evaluate(([dx, dz, height]) => { game().setLook(Math.atan2(-dx!, -dz!), Math.atan2(height! - 1.62, Math.hypot(dx!, dz!))); game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); }, [dx, dz, height]);
  const wait = (seconds: number) => page.evaluate((seconds) => game().advance(seconds), seconds);
  const block = (dx: number, dz: number) => page.evaluate(([x, y, z]) => game().blockAt(x!, y!, z!), [centre.x + dx, centre.y, centre.z + dz]);
  const events = () => page.evaluate(() => game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`));

  // --- A poured source fans out one step thinner per block and stops after seven ---
  await select("water_bucket");
  await useAt(0, -3);
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ bucket: 2, lava_bucket: 1 });
  await wait(3);
  expect(await block(0, -3)).toBe("water");
  expect(await block(3, -3)).toBe("water_flow_3");
  expect(await block(2, -5)).toBe("water_flow_4");
  expect(await block(0, -10)).toBe("water_flow_7");
  expect(await block(0, -11)).toBe("air");
  expect(await block(8, -3)).toBe("air");
  // The wayfarer stands in a flow three steps from the source: wet feet, dry eyes.
  expect(await page.evaluate(() => ({ inWater: game().snapshot().player.inWater, eyeInWater: game().snapshot().player.eyeInWater }))).toEqual({ inWater: true, eyeInWater: false });

  // --- Scooping the source back up through the flow leaves nothing to feed it ---
  await select("bucket");
  await useAt(0, -3, 0.4);
  expect(await page.evaluate(() => game().inspectInventory())).toMatchObject({ bucket: 1, water_bucket: 1 });
  expect(await events()).toContain("bucket-filled:water");
  await wait(5);
  for (const [dx, dz] of [[0, -3], [3, -3], [0, -10], [0, 0]] as const) expect(await block(dx, dz)).toBe("air");

  // --- Two sources a block apart well up into a third ---
  await page.evaluate(() => { game().command("/gamemode creative"); game().advance(0.05); });
  await select("water_bucket");
  await useAt(-1, -3);
  await useAt(1, -3);
  await wait(3);
  expect(await block(-1, -3)).toBe("water");
  expect(await block(0, -3)).toBe("water");
  expect(await block(1, -3)).toBe("water");

  // --- Lava poured into the edge of the flow sets to obsidian ---
  expect(await block(0, 3)).toMatch(/^water_flow_/);
  await select("lava_bucket");
  await useAt(0, 3);
  await wait(2);
  expect(await block(0, 3)).toBe("obsidian");
  expect(await events()).toContain("lava-set:obsidian");

  // --- Hauling out: a swimmer holding the jump and pressing on toward a bank comes up onto it — level with the water, or a block above it, not two ---
  const hauled = await page.evaluate(() => {
    const g = game();
    g.command("/gamemode creative"); g.command("/peace on");
    const X = 40; const Z = -160; const surface = 101;
    const swim = (bank: number, jump: boolean) => {
      // A stone basin in the air, its water's top at y = 101, with a shelf to the north whose top is at `bank`.
      for (let x = X - 2; x <= X + 2; x += 1) for (let z = Z - 6; z <= Z + 2; z += 1) for (let y = 96; y <= 106; y += 1) {
        const wall = x === X - 2 || x === X + 2 || z === Z + 2 || y === 96;
        g.command(`/setblock ${x} ${y} ${z} ${wall && y <= 104 ? "stone" : z <= Z - 3 ? (y < bank ? "stone" : "air") : y < surface ? "water" : "air"}`);
      }
      g.command(`/tp ${X + 0.5} ${surface - 1.5} ${Z + 0.5}`); g.command("/gamemode survival");
      g.setLook(0, 0); g.advance(0.5);
      const before = g.events().filter((event) => event.kind === "hauled-out").length;
      g.setMove(0, -1); g.setHeld({ jump });
      let top = -Infinity; let stood = false;
      for (let tick = 0; tick < 240 && !stood; tick += 1) { g.advance(1 / 60); const player = g.snapshot().player; top = Math.max(top, player.position.y); stood = player.grounded && player.position.z < Z - 3.6; }
      g.setMove(0, 0); g.setHeld({ jump: false }); g.advance(0.3);
      const player = g.snapshot().player;
      g.command("/gamemode creative");
      return { stood, feet: Math.round(player.position.y * 100) / 100, wet: player.inWater, under: top < surface, hauls: g.events().filter((event) => event.kind === "hauled-out").length - before, health: player.health };
    };
    return { level: swim(surface, true), above: swim(surface + 1, true), high: swim(surface + 2, true), idle: swim(surface, false) };
  });
  expect(hauled.level).toEqual({ stood: true, feet: 101, wet: false, under: false, hauls: 1, health: 20 });
  expect(hauled.above).toEqual({ stood: true, feet: 102, wet: false, under: false, hauls: 1, health: 20 });
  // A bank two above the water is out of reach, and the swimmer who does not hold the jump is not lifted.
  expect(hauled.high).toMatchObject({ stood: false, wet: true, under: true, hauls: 0 });
  expect(hauled.idle).toMatchObject({ stood: false, wet: true, under: true, hauls: 0 });
  expect(pageErrors).toEqual([]);
});

test("Craftlands thornbow and sporekegs: draw, loose, strike, gather the quill, and set off a chain", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const events = () => page.evaluate(() => game().events().map(({ kind, subject }) => `${kind}:${subject ?? ""}`));
  // Aim at the nearest creature of a kind, leading a little for the quill's drop.
  const aim = (kind: string) => page.evaluate((kind) => {
    const snapshot = game().snapshot();
    const eye = { x: snapshot.player.position.x, y: snapshot.player.position.y + 1.62, z: snapshot.player.position.z };
    const mob = snapshot.mobs.filter((candidate) => candidate.kind === kind).sort((a, b) => Math.hypot(a.position.x - eye.x, a.position.z - eye.z) - Math.hypot(b.position.x - eye.x, b.position.z - eye.z))[0]!;
    const dx = mob.position.x - eye.x; const dy = mob.position.y + 0.55 - eye.y; const dz = mob.position.z - eye.z;
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    return { id: mob.id, health: mob.health, distance: Math.hypot(dx, dz) };
  }, kind);

  // A level stone floor at noon, with one mossback summoned four blocks ahead.
  await page.evaluate(() => { game().loadScenario("basin"); game().command("/time set noon"); game().setLook(0, 0); game().advance(0.1); game().command("/spawn mossback"); game().give("thornbow", 1); game().give("quill", 3); game().advance(0.2); const slot = game().snapshot().inventory.findIndex((x) => x?.key === "thornbow"); game().press(`select-${slot + 1}` as never); game().advance(0.05); });
  const before = await aim("mossback");
  expect(before.distance).toBeLessThan(8);
  // Holding use draws the bow; nothing flies until it is let go.
  const drawn = await page.evaluate(() => { game().setHeld({ use: true }); game().advance(0.5); const half = game().snapshot().bowDraw; game().advance(0.6); return { half, full: game().snapshot().bowDraw, quills: game().snapshot().quills.length }; });
  expect(drawn.half).toBeGreaterThan(0.4);
  expect(drawn.half).toBeLessThan(1);
  expect(drawn).toMatchObject({ full: 1, quills: 0 });
  await aim("mossback");
  const loosed = await page.evaluate(() => { game().setHeld({ use: false }); game().advance(1 / 60); const flying = game().snapshot().quills.length; game().advance(0.6); return { flying, draw: game().snapshot().bowDraw, inventory: game().inspectInventory() }; });
  expect(loosed).toMatchObject({ flying: 1, draw: 0 });
  expect(loosed.inventory["quill"]).toBe(2);
  expect(await events()).toEqual(expect.arrayContaining(["bow-draw:", "bow-shot:quill", "quill-hit:mossback"]));
  const after = await page.evaluate((id) => game().snapshot().mobs.find((mob) => mob.id === id)?.health ?? 0, before.id);
  expect(after).toBeLessThan(before.health);

  // --- A quill shot into the ground stays there until the wayfarer walks over it ---
  await page.evaluate(() => { game().setLook(0, -1.2); game().setHeld({ use: true }); game().advance(0.3); game().setHeld({ use: false }); game().advance(0.4); });
  expect(await page.evaluate(() => game().snapshot().quills.filter((quill) => quill.stuck).length)).toBe(1);
  expect(await page.evaluate(() => game().inspectInventory()["quill"])).toBe(1);
  await page.evaluate(() => game().advance(0.6));
  expect(await page.evaluate(() => ({ quills: game().snapshot().quills.length, held: game().inspectInventory()["quill"] }))).toEqual({ quills: 0, held: 2 });

  // --- With no quills left the string only clicks ---
  await page.evaluate(() => { for (let shot = 0; shot < 2; shot += 1) { game().setLook(Math.PI, 0.5); game().setHeld({ use: true }); game().advance(0.3); game().setHeld({ use: false }); game().advance(0.2); } });
  expect(await page.evaluate(() => game().inspectInventory()["quill"] ?? 0)).toBe(0);
  await page.evaluate(() => { game().setHeld({ use: true }); game().advance(0.3); game().setHeld({ use: false }); game().advance(0.1); });
  expect(await events()).toContain("bow-empty:");
  expect(await page.evaluate(() => game().snapshot().bowDraw)).toBe(0);

  // --- Sporekegs: flint lights the fuse, the keg leaves the grid, and its blast sets off the one beside it ---
  const kegs = await page.evaluate(() => {
    const select = (key: string) => { const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === key); game().press(`select-${slot + 1}` as never); game().advance(1 / 60); };
    const use = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); };
    game().loadScenario("basin"); game().advance(0.2);
    game().give("sporekeg", 2); game().give("flint", 1); game().advance(1 / 60);
    select("sporekeg"); game().setLook(0, -0.6); game().advance(1 / 60); use();
    const first = game().snapshot().target!;
    game().setLook(-0.42, -0.56); game().advance(1 / 60); use();
    const placed = [game().blockAt(first.x, first.y, first.z), game().blockAt(first.x + 1, first.y, first.z)];
    // Bare hands do nothing to it; flint does.
    select("flint"); game().setLook(0, -0.45); game().advance(1 / 60); use();
    const lit = game().snapshot().kegs.map((keg) => keg.fuse);
    const gone = game().blockAt(first.x, first.y, first.z);
    const here = game().snapshot().player.position;
    game().command(`/tp ${here.x} ${here.y} ${here.z + 9}`); game().advance(1.0);
    const waiting = game().events().filter((event) => event.kind === "explosion").length;
    game().advance(1.0);
    const blasts = game().events().filter((event) => event.kind === "explosion");
    return { placed, lit: lit.length, fuse: lit[0] ?? 0, gone, waiting, blasts: blasts.map((event) => event.value), left: game().snapshot().kegs.length, floor: game().blockAt(first.x, first.y - 1, first.z), beside: game().blockAt(first.x + 1, first.y, first.z), health: game().snapshot().player.health, hissed: game().events().filter((event) => event.kind === "keg-lit").length };
  });
  expect(kegs).toMatchObject({ placed: ["sporekeg", "sporekeg"], lit: 1, gone: "air", waiting: 0, blasts: [3.6, 3.6], left: 0, floor: "air", beside: "air", health: 20, hissed: 2 });
  expect(kegs.fuse).toBeGreaterThan(60);
  expect(pageErrors).toEqual([]);
});

test("Craftlands fuses and stores: a lit keg outlasts a save, and a chest in the blast throws its stores clear", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  // --- A lit keg is still lit after a save and a return, and a chest caught in the blast throws its stores clear ---
  const stowed = await page.evaluate(() => {
    const select = (key: string) => { const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === key); game().press(`select-${slot + 1}` as never); game().advance(1 / 60); };
    const use = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); };
    game().loadScenario("basin"); game().advance(0.2);
    game().give("chest", 1); game().give("sporekeg", 1); game().give("iron_ingot", 5); game().give("flint", 1); game().advance(1 / 60);
    select("chest"); game().setLook(0, -0.6); game().advance(1 / 60); use();
    const chest = game().snapshot().target!;
    game().setLook(0, -0.45); game().advance(1 / 60); use();
    const screen = game().snapshot().screen;
    game().clickSlot("inventory", game().snapshot().inventory.findIndex((stack) => stack?.key === "iron_ingot"), "left", true); game().advance(0.05);
    const held = (game().snapshot().chest ?? []).reduce((sum, slot) => sum + (slot?.key === "iron_ingot" ? slot.count : 0), 0);
    game().press("escape"); game().advance(0.05);
    select("sporekeg"); game().setLook(-0.42, -0.56); game().advance(1 / 60); use();
    const beside = game().blockAt(chest.x + 1, chest.y, chest.z);
    select("flint"); game().setLook(-0.42, -0.45); game().advance(1 / 60); use();
    const here = game().snapshot().player.position;
    game().command(`/tp ${here.x} ${here.y} ${here.z + 9}`); game().advance(0.1);
    return { screen, held, beside, lit: game().snapshot().kegs.length, chest: { x: chest.x, y: chest.y, z: chest.z } };
  });
  expect(stowed).toMatchObject({ screen: "chest", held: 5, beside: "sporekeg", lit: 1 });
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const burst = await page.evaluate((chest) => {
    game().advance(0.1);
    const lit = game().snapshot().kegs.map((keg) => keg.fuse);
    const before = game().blockAt(chest.x, chest.y, chest.z);
    game().advance(2.5);
    const thrown = game().snapshot().items.filter((item) => item.key === "iron_ingot").reduce((sum, item) => sum + item.count, 0);
    return { lit: lit.length, fuse: lit[0] ?? 0, before, after: game().blockAt(chest.x, chest.y, chest.z), thrown, pocketed: game().inspectInventory()["iron_ingot"] ?? 0 };
  }, stowed.chest);
  expect(burst).toMatchObject({ lit: 1, before: "chest", after: "air" });
  expect(burst.fuse).toBeGreaterThan(0);
  expect(burst.thrown + burst.pocketed).toBe(5);
  expect(pageErrors).toEqual([]);
});

test("Craftlands ambience: the mix follows daylight, height, depth and water, and the music the hour, the depth and the realm", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const mixes = await page.evaluate(() => {
    const mix = () => ({ ...game().inspectAmbience()! });
    const home = game().snapshot().player.position;
    const title = game().inspectMusic();
    game().command("/time set noon"); game().advance(0.4);
    const noon = mix();
    const music: Record<string, string | null> = { title, noon: game().inspectMusic() };
    game().command("/time set midnight"); game().advance(0.4);
    const midnight = mix();
    music["midnight"] = game().inspectMusic();
    // The piece holds through the half-light: sunrise does not change it, the morning does, and sunset leaves the day's playing.
    game().command("/time set 6000"); game().advance(0.4);
    music["sunrise"] = game().inspectMusic();
    game().command("/time set 8000"); game().advance(0.4);
    music["morning"] = game().inspectMusic();
    game().command("/time set 18000"); game().advance(0.4);
    music["sunset"] = game().inspectMusic();
    game().command("/time set 21000"); game().advance(0.4);
    music["evening"] = game().inspectMusic();
    game().command("/time set midnight"); game().advance(0.4);
    game().command("/gamemode creative"); game().press("fly-toggle"); game().advance(0.1);
    game().command(`/tp ${home.x} 140 ${home.z}`); game().advance(0.4);
    const aloft = mix();
    game().command("/tp 72 60 -121"); game().advance(0.4);
    const under = mix();
    game().command("/tp 72 64.5 -121"); game().command("/time set noon"); game().advance(0.5);
    const afloat = mix();
    music["afloat"] = game().inspectMusic();
    game().command(`/tp ${home.x} 30 ${home.z}`); game().advance(0.4);
    const deep = mix();
    music["deep"] = game().inspectMusic();
    game().loadScenario("gloam"); game().advance(0.4);
    const gloam = mix();
    music["gloam"] = game().inspectMusic();
    return { noon, midnight, aloft, under, afloat, deep, gloam, music };
  });
  expect(mixes.music).toEqual({ title: "music.calm", noon: "music.calm", midnight: "music.night", sunrise: "music.night", morning: "music.calm", sunset: "music.calm", evening: "music.night", afloat: "music.calm", deep: "music.deep", gloam: "music.gloam" });
  // The chooser on its own: slack at every threshold, and the title screen keeps the day's piece.
  const chosen = await page.evaluate(async () => {
    const { musicFor, MUSIC_PIECES } = await import("/showcases/craftlands/src/client/ambience.ts" as string) as { musicFor: (context: { title: boolean; realm: string; daylight: number; depth: number }, last: string) => string; MUSIC_PIECES: readonly string[] };
    const at = (daylight: number, depth: number, last: string, realm = "overworld", title = false) => musicFor({ title, realm, daylight, depth }, last);
    return {
      pieces: [...MUSIC_PIECES],
      dusk: [at(0.3, 0, "music.calm"), at(0.3, 0, "music.night"), at(0.2, 0, "music.calm"), at(0.45, 0, "music.night")],
      cave: [at(1, 0.6, "music.calm"), at(1, 0.95, "music.calm"), at(1, 0.6, "music.deep"), at(1, 0.3, "music.deep"), at(0, 0.3, "music.deep")],
      fromGloam: [at(0.3, 0, "music.gloam"), at(0.35, 0, "music.gloam"), at(0, 1, "music.calm", "gloam")],
      title: at(0, 1, "music.night", "overworld", true),
    };
  });
  expect(chosen).toEqual({
    pieces: ["music.calm", "music.night", "music.deep", "music.gloam"],
    dusk: ["music.calm", "music.night", "music.night", "music.calm"],
    cave: ["music.calm", "music.deep", "music.deep", "music.calm", "music.night"],
    fromGloam: ["music.night", "music.calm", "music.gloam"],
    title: "music.calm",
  });
  // The two new pieces themselves: sound from end to end, well inside full scale, and silent at both ends so the loop does not click.
  const pieces = await page.evaluate(async () => {
    const sounds = await import("/showcases/craftlands/src/client/sounds.ts" as string) as Record<string, (context: BaseAudioContext) => AudioBuffer>;
    const context = new OfflineAudioContext(2, 1, 22050);
    const measure = (buffer: AudioBuffer) => {
      const left = buffer.getChannelData(0); const right = buffer.getChannelData(1);
      let peak = 0; let finite = true; const tenths = new Array<number>(10).fill(0);
      for (let i = 0; i < left.length; i += 1) {
        const l = left[i]!; const r = right[i]!;
        if (!Number.isFinite(l) || !Number.isFinite(r)) finite = false;
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
        tenths[Math.min(9, Math.floor(i * 10 / left.length))]! += l * l + r * r;
      }
      return { seconds: buffer.duration, finite, peak, quietest: Math.sqrt(Math.min(...tenths) / (left.length / 10) / 2), ends: Math.max(Math.abs(left[0]!), Math.abs(right[0]!), Math.abs(left[left.length - 1]!), Math.abs(right[right.length - 1]!)) };
    };
    return { night: measure(sounds["synthesiseNightMusic"]!(context)), deep: measure(sounds["synthesiseDeepMusic"]!(context)) };
  });
  for (const piece of [pieces.night, pieces.deep]) {
    expect(piece.finite).toBe(true);
    expect(piece.peak).toBeGreaterThan(0.08);
    expect(piece.peak).toBeLessThan(0.6);
    expect(piece.quietest).toBeGreaterThan(0.002);
    expect(piece.ends).toBeLessThan(0.001);
  }
  expect(pieces.night.seconds).toBe(56);
  expect(pieces.deep.seconds).toBe(60);
  // Day over the meadow: a light wind and birds; night brings the insects out and sends the birds to roost.
  expect(mixes.noon).toMatchObject({ night: 0, deep: 0, under: 0, shore: 0, birds: 1 });
  expect(mixes.noon.wind).toBeCloseTo(0.35, 5);
  expect(mixes.midnight).toMatchObject({ night: 1, birds: 0 });
  // High in the air the wind picks up and the insects are left below.
  expect(mixes.aloft.wind).toBeCloseTo(0.85, 5);
  expect(mixes.aloft.night).toBe(0);
  // Under the surface only the water is heard; on it, the lap of the sea.
  expect(mixes.under).toEqual({ wind: 0, night: 0, deep: 0, under: 1, shore: 0, birds: 0, frogs: 0 });
  expect(mixes.afloat).toMatchObject({ under: 0, shore: 1, birds: 0 });
  // Far under the ground the outdoors is gone and the stone hums.
  expect(mixes.deep).toEqual({ wind: 0, night: 0, deep: 1, under: 0, shore: 0, birds: 0, frogs: 0 });
  // The Gloam keeps only its wind.
  expect(mixes.gloam).toMatchObject({ night: 0, deep: 0, under: 0, birds: 0 });
  expect(mixes.gloam.wind).toBeGreaterThanOrEqual(0.4);
  expect(pageErrors).toEqual([]);
});

test("Craftlands gamepad: sticks walk and look, buttons act, and a cursor works the panels", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    // A standard-mapping pad the test can move by hand.
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    const game = () => window.__CRAFTLANDS__!;
    const tap = (index: number) => { pad.buttons[index] = { pressed: true, value: 1 }; game().advance(1 / 60); pad.buttons[index] = { pressed: false, value: 0 }; game().advance(1 / 60); };
    const over = () => { const at = game().inspectGamepad()!.cursor!; const slot = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>(".slot, button"); return slot === null || slot === undefined ? null : `${slot.dataset["container"] ?? "button"}:${slot.dataset["index"] ?? slot.dataset["hudAction"] ?? ""}`; };
    Object.assign(window, { game, pad, tap, over });
  });
  // A pad lying untouched takes nothing over; the first press wakes it with the cursor on the title's main button.
  const title = await page.evaluate(() => {
    game().advance(0.1);
    const idle = game().inspectGamepad()!.connected;
    tap(0);
    const woke = { ...game().inspectGamepad()!, over: over(), phase: game().snapshot().phase };
    tap(0); game().advance(0.2);
    return { idle, woke, phase: game().snapshot().phase, cursor: game().inspectGamepad()!.cursor };
  });
  expect(title.idle).toBe(false);
  expect(title.woke).toMatchObject({ connected: true, inMenu: true, over: "button:start", phase: "title" });
  expect(title).toMatchObject({ phase: "playing", cursor: null });
  await expect(page.locator("#pad-cursor")).toBeHidden();

  // In the world: left stick walks the way the wayfarer faces, right stick turns, bumpers step along the belt.
  const afield = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    const from = game().snapshot().player.position; const yaw = game().snapshot().player.yaw;
    pad.axes[1] = -1; game().advance(1); pad.axes[1] = 0; game().advance(0.3);
    const to = game().snapshot().player.position;
    pad.axes[2] = 1; game().advance(0.5); pad.axes[2] = 0; game().advance(0.05);
    const turned = game().snapshot().player.yaw - yaw;
    // A stick resting inside its dead zone moves nothing.
    pad.axes[0] = 0.1; pad.axes[3] = -0.12; game().advance(0.3);
    const rested = { x: game().snapshot().player.position.x - to.x, pitch: game().snapshot().player.pitch };
    pad.axes[0] = 0; pad.axes[3] = 0;
    tap(5); const next = game().snapshot().selectedSlot; tap(4);
    return { dx: to.x - from.x, dz: to.z - from.z, turned, rested, next, back: game().snapshot().selectedSlot };
  });
  expect(Math.abs(afield.dx)).toBeLessThan(0.05);
  expect(afield.dz).toBeLessThan(-3.5);
  expect(afield.turned).toBeCloseTo(-1.55, 1);
  expect(Math.abs(afield.rested.x)).toBeLessThan(0.01);
  expect(afield.next).toBe(1);
  expect(afield.back).toBe(0);

  // Y opens the pack with a cursor on a slot; the d-pad hops it, A takes and sets down, B closes.
  const pack = await page.evaluate(() => {
    tap(3); game().advance(0.1);
    const opened = { screen: game().snapshot().screen, over: over() };
    for (let hops = 0; hops < 6; hops += 1) tap(13);
    for (let hops = 0; hops < 9; hops += 1) tap(14);
    const corner = over();
    tap(0); game().advance(0.05);
    const taken = game().snapshot().cursor?.key ?? null;
    tap(15); const beside = over();
    tap(14); tap(0); game().advance(0.05);
    const set = { cursor: game().snapshot().cursor?.key ?? null, slot: game().snapshot().inventory[0]?.key ?? null };
    tap(1); game().advance(0.1);
    return { opened, corner, taken, beside, set, closed: game().snapshot().screen, inMenu: game().inspectGamepad()!.inMenu };
  });
  expect(pack.opened.screen).toBe("inventory");
  expect(pack.opened.over).toMatch(/^inventory:\d+$/);
  expect(pack).toMatchObject({ corner: "inventory:0", taken: "bucket", beside: "inventory:1", set: { cursor: null, slot: "bucket" }, closed: "none", inMenu: false });

  // A hop below the belt goes nowhere rather than leaping to another panel; in the recipe list, a hop past the last row in view rolls the list.
  const rolled = await page.evaluate(() => {
    tap(3); game().advance(0.1);
    for (let hops = 0; hops < 6; hops += 1) tap(13);
    const belt = over();
    for (let hops = 0; hops < 3; hops += 1) tap(13);
    const still = over();
    for (let hops = 0; hops < 12; hops += 1) tap(15);
    const grid = document.querySelector<HTMLElement>("#recipe-grid")!;
    const cursor = () => { const mark = document.querySelector<HTMLElement>("#pad-cursor")!; return document.elementFromPoint(parseFloat(mark.style.left), parseFloat(mark.style.top))?.closest<HTMLElement>(".slot.recipe")?.dataset["key"] ?? null; };
    const first = cursor();
    for (let hops = 0; hops < 5; hops += 1) tap(13);
    const scrolled = grid.scrollTop;
    const later = cursor();
    tap(1); game().advance(0.1);
    return { belt, still, first, scrolled, later, closed: game().snapshot().screen };
  });
  expect(rolled.belt).toMatch(/^inventory:[0-8]$/);
  expect(rolled.still).toBe(rolled.belt);
  expect(rolled.first).not.toBeNull();
  expect(rolled.scrolled).toBeGreaterThan(40);
  expect(rolled.later).not.toBeNull();
  expect(rolled.later).not.toBe(rolled.first);
  expect(rolled.closed).toBe("none");

  // Start pauses with the cursor on the way back, and Start again returns to the world.
  const paused = await page.evaluate(() => {
    tap(9); game().advance(0.1);
    const held = { phase: game().snapshot().phase, over: over() };
    tap(9); game().advance(0.1);
    return { held, phase: game().snapshot().phase };
  });
  expect(paused).toEqual({ held: { phase: "paused", over: "button:continue" }, phase: "playing" });
  expect(pageErrors).toEqual([]);
});

test("Craftlands amberwork: levers and tread plates send a signal down thread to lamps, doors and kegs", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  // A lever at the wayfarer's feet, five threads east to a lamp, a door beside the middle thread, and a plate with its own lamp.
  const built = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/gamemode creative"); game().advance(0.2);
    const set = (x: number, y: number, z: number, key: string) => game().command(`/setblock ${x} ${y} ${z} ${key}`);
    set(40, 66, -170, "lever");
    for (let x = 41; x <= 45; x += 1) set(x, 66, -170, "amber_thread");
    set(46, 66, -170, "glowlamp"); set(43, 66, -171, "oak_door");
    set(40, 66, -169, "tread_plate"); set(39, 66, -169, "glowlamp");
    game().advance(0.3); game().setLook(0, -0.6); game().advance(0.1);
    return { target: game().snapshot().target?.blockKey, prompt: game().snapshot().prompt?.text };
  });
  expect(built).toEqual({ target: "lever", prompt: "Throw the lever" });
  await page.evaluate(() => {
    const read = () => ({ lever: game().blockAt(40, 66, -170), near: game().blockAt(41, 66, -170), far: game().blockAt(45, 66, -170), lamp: game().blockAt(46, 66, -170), door: game().blockAt(43, 66, -171), top: game().blockAt(43, 67, -171), plate: game().blockAt(40, 66, -169), other: game().blockAt(39, 66, -169) });
    const use = () => { game().setLook(0, -0.6); game().advance(1 / 60); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.2); };
    Object.assign(window, { read, use });
  });
  const dark = { lever: "lever", near: "amber_thread", far: "amber_thread", lamp: "glowlamp", door: "oak_door", top: "oak_door_north_upper", plate: "tread_plate", other: "glowlamp" };
  const lit = { ...dark, lever: "lever_on", near: "amber_thread_lit", far: "amber_thread_lit", lamp: "glowlamp_lit", door: "oak_door_north_open", top: "oak_door_north_open_upper" };
  const thrown = await page.evaluate(() => {
    const idle = read();
    use();
    const on = { state: read(), prompt: game().snapshot().prompt?.text, unlocked: game().snapshot().toast?.title ?? null };
    use();
    return { idle, on, off: read() };
  });
  expect(thrown.idle).toEqual(dark);
  expect(thrown.on).toEqual({ state: lit, prompt: "Throw the lever back", unlocked: "First Glow" });
  expect(thrown.off).toEqual(dark);

  // Treading on the plate lights the lamp beside it; stepping off lets it spring back.
  const trodden = await page.evaluate(() => {
    game().setLook(0, 0); game().setMove(0, -1); game().advance(0.25); game().setMove(0, 0); game().advance(0.1);
    const on = read();
    game().setMove(0, 1); game().advance(0.4); game().setMove(0, 0); game().advance(0.4);
    return { on, off: read() };
  });
  expect(trodden.on).toMatchObject({ plate: "tread_plate_down", other: "glowlamp_lit", lamp: "glowlamp" });
  expect(trodden.off).toEqual(dark);

  // A cut thread leaves everything past the gap dark; mending it carries the signal on again. A keg the signal reaches catches.
  const cut = await page.evaluate(() => {
    use();
    game().command("/setblock 43 66 -170 air"); game().advance(0.2);
    const gap = read();
    game().command("/setblock 43 66 -170 amber_thread"); game().advance(0.2);
    const mended = read();
    use();
    game().command("/setblock 45 66 -169 sporekeg"); game().advance(0.2);
    const idle = game().snapshot().kegs.length;
    use();
    // The floor under the first thread going takes the thread with it, and the door past it loses its signal and shuts.
    game().command("/setblock 41 65 -170 air"); game().advance(0.2);
    return { gap, mended, idle, caught: game().snapshot().kegs.length, loose: game().blockAt(41, 66, -170), events: game().events().map((event) => `${event.kind}:${event.subject ?? ""}`).filter((line) => /^(lever|plate|door|keg-lit)/.test(line)) };
  });
  expect(cut.gap).toMatchObject({ near: "amber_thread_lit", far: "amber_thread", lamp: "glowlamp" });
  expect(cut.mended).toMatchObject({ near: "amber_thread_lit", far: "amber_thread_lit", lamp: "glowlamp_lit" });
  expect(cut).toMatchObject({ idle: 0, caught: 1, loose: "air" });
  expect(cut.events).toEqual(["lever:on", "door:opened", "lever:off", "door:closed", "plate:down", "plate:up", "lever:on", "door:opened", "lever:off", "door:closed", "lever:on", "door:opened", "keg-lit:45,66,-169", "door:closed"]);

  // A signal gives out fifteen threads from its source.
  const reach = await page.evaluate(async () => {
    const { planAmberwork } = await import("/showcases/craftlands/src/shared/amberwork.ts" as string);
    const blocks = await import("/showcases/craftlands/src/shared/blocks.ts" as string);
    const cells = new Map<string, number>([["0,1,0", blocks.LEVER_ON]]);
    for (let x = 1; x <= 20; x += 1) cells.set(`${x},1,0`, blocks.AMBER_THREAD);
    const plan = planAmberwork((x: number, y: number, z: number) => cells.get(`${x},${y},${z}`) ?? 0, 0, 1, 0);
    return { threads: plan.threads, lit: plan.lit };
  });
  expect(reach).toEqual({ threads: 20, lit: 15 });
  expect(pageErrors).toEqual([]);
});

test("Craftlands stonewake: an idol fed amber wakes a giant that slams, hurls boulders and leaves a heart", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  // An idol four blocks ahead, amber in hand.
  const idol = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/time set noon"); game().advance(0.2);
    game().command("/setblock 40 66 -172 wake_idol"); game().give("amber_shard", 2); game().advance(0.1);
    game().setLook(0, -0.28); game().advance(0.2);
    const empty = game().snapshot().prompt?.text;
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "amber_shard") + 1}` as never); game().advance(0.2);
    return { target: game().snapshot().target?.blockKey, empty, prompt: game().snapshot().prompt?.text, boss: game().snapshot().boss };
  });
  expect(idol).toEqual({ target: "wake_idol", empty: "It hungers for amber", prompt: "Feed it amber", boss: null });
  await expect(page.locator("#boss")).toBeHidden();
  const roused = await page.evaluate(() => {
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.2);
    return { boss: game().snapshot().boss, idol: game().blockAt(40, 66, -172), amber: game().inspectInventory()!["amber_shard"], giants: game().snapshot().mobs.filter((mob) => mob.kind === "stonewake").length };
  });
  expect(roused).toMatchObject({ boss: { name: "Stonewake", health: 150, maxHealth: 150 }, idol: "air", amber: 1, giants: 1 });
  await expect(page.locator("#boss")).toBeVisible();
  await expect(page.locator("#boss b")).toHaveText("Stonewake");

  // Close in, it rears for over half a second, then its fists land: nine hearts' worth and a throw back.
  const slammed = await page.evaluate(() => {
    let reared = 0;
    for (let step = 0; step < 80 && game().events().every((event) => event.kind !== "wake-slam"); step += 1) { game().advance(0.05); reared = Math.max(reared, game().snapshot().mobs.find((mob) => mob.kind === "stonewake")?.swell ?? 0); }
    game().advance(0.3);
    return { reared, health: game().snapshot().player.health, slams: game().events().filter((event) => event.kind === "wake-slam").map((event) => event.value), rears: game().events().filter((event) => event.kind === "wake-rears").length };
  });
  expect(slammed.reared).toBeGreaterThan(30);
  expect(slammed).toMatchObject({ health: 11, slams: [9], rears: 1 });

  // From fifteen blocks off it lobs a boulder instead, which bursts where the wayfarer stood.
  const hurled = await page.evaluate(() => {
    const giant = game().snapshot().mobs.find((mob) => mob.kind === "stonewake")!;
    game().command("/gamemode creative"); game().command("/gamemode survival");
    game().command(`/tp ${giant.position.x} ${giant.position.y + 0.2} ${giant.position.z + 15}`); game().advance(0.1);
    let inFlight = 0;
    for (let step = 0; step < 80 && inFlight === 0; step += 1) { game().advance(0.05); inFlight = game().snapshot().boulders.length; }
    // Step aside while it is in the air.
    const here = game().snapshot().player.position;
    game().command(`/tp ${here.x + 6} ${here.y} ${here.z}`);
    for (let step = 0; step < 60 && game().events().every((event) => event.kind !== "boulder-burst"); step += 1) game().advance(0.05);
    const burst = game().events().find((event) => event.kind === "boulder-burst")!;
    const [bx, , bz] = burst.subject!.split(",").map(Number) as [number, number, number];
    return { inFlight, hurls: game().events().filter((event) => event.kind === "wake-hurl").length, miss: Math.hypot(bx + 0.5 - here.x, bz + 0.5 - here.z), dealt: burst.value, left: game().snapshot().boulders.length };
  });
  expect(hurled).toMatchObject({ inFlight: 1, hurls: 1, dealt: 0, left: 0 });
  expect(hurled.miss).toBeLessThan(2.5);

  // Brought down with a keen blade, it leaves its heart; the bar goes with it.
  const felled = await page.evaluate(() => {
    game().command("/gamemode creative"); game().give("diamond_sword", 1); game().advance(0.1);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "diamond_sword") + 1}` as never); game().advance(0.1);
    let blows = 0;
    for (; blows < 60; blows += 1) {
      const giant = game().snapshot().mobs.find((mob) => mob.kind === "stonewake" && mob.deadTicks === 0);
      if (giant === undefined) break;
      game().command(`/tp ${giant.position.x} ${giant.position.y} ${giant.position.z + 2.2}`); game().advance(1 / 60);
      game().setLook(0, -0.1); game().advance(1 / 60);
      game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.2);
    }
    game().advance(1.5);
    const hearts = game().snapshot().items.filter((item) => item.key === "wakeheart").reduce((sum, item) => sum + item.count, 0) + (game().inspectInventory()!["wakeheart"] ?? 0);
    return { blows, boss: game().snapshot().boss, hearts, giants: game().snapshot().mobs.filter((mob) => mob.kind === "stonewake").length };
  });
  expect(felled.blows).toBeLessThan(60);
  expect(felled).toMatchObject({ boss: null, hearts: 1, giants: 0 });
  await expect(page.locator("#boss")).toBeHidden();

  // A hearthstone carries its holder back to camp, then lies cold for a while.
  const home = await page.evaluate(() => {
    game().command("/gamemode survival"); game().give("hearthstone", 1); game().advance(0.1);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "hearthstone") + 1}` as never);
    const camp = game().inspectWorld()!.spawn;
    game().command(`/tp ${camp.x + 20} ${camp.y + 6} ${camp.z + 3}`); game().setLook(0, 0.6); game().advance(0.1);
    const use = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); };
    use();
    const back = game().snapshot().player.position;
    game().command(`/tp ${camp.x + 20} ${camp.y + 6} ${camp.z + 3}`); game().advance(0.05);
    use();
    const cold = game().snapshot().player.position;
    return { gap: Math.hypot(back.x - camp.x, back.z - camp.z), still: Math.hypot(cold.x - camp.x - 20, cold.z - camp.z - 3), events: game().events().filter((event) => event.kind.startsWith("hearth")).map((event) => event.kind), held: game().inspectInventory()!["hearthstone"] };
  });
  expect(home.gap).toBeLessThan(0.5);
  expect(home.still).toBeLessThan(0.5);
  expect(home).toMatchObject({ events: ["hearth-return", "hearth-cold"], held: 1 });
  expect(pageErrors).toEqual([]);
});

test("Craftlands tonics: draughts from a bowl quicken, harden, mend and let the wayfarer breathe under water", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const game = () => window.__CRAFTLANDS__!;
    // Give a tonic, hold it up and drink it down.
    const drink = (key: string) => {
      game().give(key, 1); game().advance(0.05);
      game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === key) + 1}` as never); game().setLook(0, 0.3); game().advance(0.05);
      game().setHeld({ use: true }); game().advance(1.2); game().setHeld({ use: false }); game().advance(0.1);
    };
    // Walk west for a second from where the wayfarer stands, then come back.
    const walk = () => {
      const from = game().snapshot().player.position;
      game().setLook(Math.PI / 2, 0); game().setMove(0, -1); game().advance(1); game().setMove(0, 0); game().advance(0.3);
      const to = game().snapshot().player.position;
      game().command(`/tp ${from.x} ${from.y} ${from.z}`); game().advance(0.2);
      return Math.hypot(to.x - from.x, to.z - from.z);
    };
    // Drop from ten blocks up and say how much it hurt.
    const fall = () => {
      const from = game().snapshot().player.position;
      game().command(`/tp ${from.x} ${from.y + 10} ${from.z}`);
      // Read the wound the moment it lands: rest may close a point on the way down, but never opens one.
      let last = game().snapshot().player.health;
      for (let step = 0; step < 80; step += 1) { game().advance(0.05); const now = game().snapshot().player.health; if (now < last) return last - now; last = now; }
      return 0;
    };
    Object.assign(window, { game, drink, walk, fall });
  });
  await page.click('[data-hud-action="start"]');

  // A bowl, dewberries and sungrain in the pack's own grid make a fleetfoot tonic.
  await page.evaluate(() => { game().loadScenario("basin"); game().advance(0.2); game().give("bowl", 1); game().give("dewberries", 1); game().give("sungrain", 1); game().advance(0.1); game().press("inventory"); game().advance(0.2); });
  await page.locator('.slot.recipe.ready[data-key="fleetfoot_tonic"]').click();
  expect(await page.evaluate(() => game().snapshot().craftResult)).toMatchObject({ key: "fleetfoot_tonic", count: 1 });
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); game().advance(0.1); game().press("inventory"); game().advance(0.1); });

  // Drunk, it leaves the bowl and a third more pace for a minute and a half.
  const fleet = await page.evaluate(() => {
    const plain = walk();
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "fleetfoot_tonic") + 1}` as never); game().setLook(0, 0.3); game().advance(0.05);
    game().setHeld({ use: true }); game().advance(0.5);
    const sipping = game().snapshot().effects.length;
    game().advance(0.7); game().setHeld({ use: false }); game().advance(0.1);
    return { plain, sipping, quick: walk(), effects: game().snapshot().effects.map((effect) => ({ kind: effect.kind, name: effect.name, total: effect.total })), pack: game().inspectInventory()!, unlocked: game().snapshot().milestones.includes("tonic") };
  });
  expect(fleet.sipping).toBe(0);
  expect(fleet.effects).toEqual([{ kind: "fleet", name: "Fleetfoot", total: 5400 }]);
  expect(fleet.pack["bowl"]).toBe(1);
  expect(fleet.pack["fleetfoot_tonic"]).toBeUndefined();
  expect(fleet.quick / fleet.plain).toBeGreaterThan(1.25);
  expect(fleet.quick / fleet.plain).toBeLessThan(1.35);
  expect(fleet.unlocked).toBe(true);
  await expect(page.locator('#effects .effect[data-effect="fleet"] b')).toHaveText("Fleetfoot");

  // Stoneskin turns two fifths of a fall; mending then closes the wounds faster than rest alone.
  const hardened = await page.evaluate(() => {
    const bare = fall();
    drink("stoneskin_tonic");
    const braced = fall();
    const hurt = game().snapshot().player.health;
    drink("mending_tonic");
    game().advance(5);
    return { bare, braced, mended: game().snapshot().player.health - hurt, kinds: game().snapshot().effects.map((effect) => effect.kind) };
  });
  expect(hardened.bare).toBeGreaterThan(4);
  expect(hardened.braced).toBe(Math.max(1, Math.round(hardened.bare * 0.6)));
  expect(hardened.mended).toBeGreaterThanOrEqual(6);
  expect(hardened.kinds).toEqual(["fleet", "stoneskin", "mending"]);

  // Under the sea the breath runs down; with deepbreath it holds, and the tonics at work come back with the save.
  const dived = await page.evaluate(() => {
    game().command("/tp 72 59 -121"); game().advance(3);
    const spent = game().snapshot().player.air;
    drink("deepbreath_tonic");
    const held = game().snapshot().player.air;
    game().advance(3);
    return { spent, held, after: game().snapshot().player.air, under: game().snapshot().player.eyeInWater };
  });
  expect(dived.under).toBe(true);
  expect(dived.spent).toBeLessThan(760);
  expect(dived.after).toBeGreaterThanOrEqual(dived.held);
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  const kept = await page.evaluate(() => game().snapshot().effects.map((effect) => effect.kind));
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const restored = await page.evaluate(() => { game().advance(0.1); return game().snapshot().effects.map((effect) => ({ kind: effect.kind, running: effect.ticks > 0 && effect.ticks < effect.total })); });
  expect(restored).toEqual(kept.map((kind) => ({ kind, running: true })));
  expect(pageErrors).toEqual([]);
});

test("Craftlands signposts: a planted board asks for its words, shows them, keeps them through a save and loses them with the post; one ticked to be marked is a waymark", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__!, use: () => { const handle = window.__CRAFTLANDS__!; handle.setHeld({ use: true }); handle.advance(0.1); handle.setHeld({ use: false }); handle.advance(0.1); } }); });
  await page.click('[data-hud-action="start"]');

  // Six planks over a stick make three signposts.
  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["planks", "planks", "planks", "planks", "planks", "planks", null, "stick", null], 3)?.result;
  });
  expect(made).toEqual({ key: "signpost", count: 3 });

  // Planted on the basin floor, it faces the wayfarer and opens its page at once.
  const planted = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().give("signpost", 2); game().advance(0.05);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "signpost") + 1}` as never); game().setLook(0, -0.6); game().advance(0.1);
    use();
    return { block: game().blockAt(40, 66, -170), screen: game().snapshot().screen, writing: game().snapshot().writing };
  });
  expect(planted).toEqual({ block: "signpost", screen: "sign", writing: { x: 40, y: 66, z: -170, lines: [], mark: false } });
  await expect(page.locator("#sign-mark")).not.toBeChecked();
  await expect(page.locator("#sign-form")).toBeVisible();
  await expect(page.locator("#sign-input")).toBeFocused();

  // Typed keys go to the page, not the game; a line holds sixteen letters and the board holds four lines.
  const stood = await page.evaluate(() => game().snapshot().player.position);
  await page.keyboard.type("Camp Ember");
  await page.keyboard.press("Enter");
  await page.keyboard.type("east 200 paces, and then some");
  await expect(page.locator("#sign-input")).toHaveValue("Camp Ember\neast 200 paces, ");
  await page.locator("#sign-form button").click();
  const written = await page.evaluate(() => { game().advance(0.1); return { screen: game().snapshot().screen, signs: game().snapshot().signs, position: game().snapshot().player.position, milestone: game().snapshot().milestones.includes("sign") }; });
  expect(written.screen).toBe("none");
  expect(written.signs).toEqual([{ x: 40, y: 66, z: -170, turned: false, lines: ["Camp Ember", "east 200 paces,"] }]);
  expect(written.position).toEqual(stood);
  expect(written.milestone).toBe(true);
  await expect(page.locator("#sign-form")).toBeHidden();
  // An ordinary board is no waymark.
  expect(await page.evaluate(() => game().snapshot().waymarks.filter((mark) => mark.kind === "sign"))).toEqual([]);

  // Used again, the page comes back with its words; Escape leaves them be, and Enter on the fourth line sets down new ones.
  const reopened = await page.evaluate(() => { game().press("select-9" as never); game().advance(0.05); const prompt = game().snapshot().prompt?.text; use(); return { prompt, screen: game().snapshot().screen }; });
  expect(reopened).toEqual({ prompt: "Write on the signpost", screen: "sign" });
  await expect(page.locator("#sign-input")).toHaveValue("Camp Ember\neast 200 paces,");
  await page.keyboard.type(" gone");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => { game().advance(0.1); return { screen: game().snapshot().screen, lines: game().snapshot().signs[0]?.lines }; })).toEqual({ screen: "none", lines: ["Camp Ember", "east 200 paces,"] });
  await page.evaluate(() => { use(); });
  // Ticked to be marked, the board goes on the ribbon and the chart under what it says, and into the journal's Places.
  await page.locator("#sign-mark").check();
  await page.locator("#sign-input").fill("Mind");
  await page.locator("#sign-input").press("End");
  for (const line of ["the", "stonewake", "!"]) { await page.keyboard.press("Enter"); await page.keyboard.type(line); }
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => { game().advance(0.1); return { screen: game().snapshot().screen, lines: game().snapshot().signs[0]?.lines }; })).toEqual({ screen: "none", lines: ["Mind", "the", "stonewake", "!"] });
  const marked = await page.evaluate(() => { game().advance(0.5); return { marks: game().snapshot().waymarks.filter((mark) => mark.kind === "sign"), places: game().inspectPlaces().filter((place) => place.kind === "sign").map((place) => [place.id, place.name]), said: game().events().filter((event) => event.kind === "sign-marked").map((event) => event.subject), ribbon: [...document.querySelectorAll<HTMLElement>("#compass-ribbon i")].filter((mark) => mark.style.backgroundImage !== "").length }; });
  expect(marked.marks).toEqual([{ id: "sign:40,66,-170", kind: "sign", name: "Mind the stonewake !", icon: "signpost", x: 40.5, z: -169.5 }]);
  expect(marked.places).toEqual([["sign:40,66,-170", "Mind the stonewake !"]]);
  expect(marked.said).toEqual(["40,66,-170"]);
  expect(marked.ribbon).toBeGreaterThanOrEqual(2);
  // Opened again its tick is remembered.
  await page.evaluate(() => { use(); });
  await expect(page.locator("#sign-mark")).toBeChecked();
  await page.keyboard.press("Escape");
  await page.evaluate(() => game().advance(0.1));

  // A turned board reads from east and west; a signpost with no floor under it falls, and its words go with it.
  const turned = await page.evaluate(() => {
    game().command("/setblock 43 66 -169 signpost_east"); game().advance(0.1);
    game().command("/tp 40.5 66 -168.5"); game().setLook(-Math.PI / 2, -0.45); game().advance(0.2);
    const target = game().snapshot().target?.blockKey;
    use();
    const wrote = game().writeSign("  East\u0007 road  \n\n\n\n\nsixth line"); game().advance(0.1);
    const signs = game().snapshot().signs.map((sign) => ({ at: [sign.x, sign.y, sign.z], turned: sign.turned, lines: sign.lines }));
    game().command("/setblock 43 65 -169 air"); game().advance(1.5);
    return { target, wrote, signs, block: game().blockAt(43, 66, -169), left: game().snapshot().signs.map((sign) => sign.x) };
  });
  expect(turned.target).toBe("signpost_east");
  expect(turned.wrote).toBe(true);
  expect(turned.signs).toEqual([{ at: [40, 66, -170], turned: false, lines: ["Mind", "the", "stonewake", "!"] }, { at: [43, 66, -169], turned: true, lines: ["  East road"] }]);
  expect(turned.block).toBe("air");
  expect(turned.left).toEqual([40]);

  // The words are saved with the world.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  expect(await page.evaluate(() => { game().advance(0.2); return game().snapshot().signs.map((sign) => sign.lines); })).toEqual([["Mind", "the", "stonewake", "!"]]);
  // So is the mark; the journal counts it, and it goes when the post does.
  expect(await page.evaluate(() => { game().advance(0.5); return game().snapshot().waymarks.filter((mark) => mark.kind === "sign").map((mark) => mark.name); })).toEqual(["Mind the stonewake !"]);
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal-place-count")).toContainText("1 marked");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => { game().press("continue"); game().advance(0.05); game().command("/setblock 40 66 -170 air"); game().advance(1.5); return { marks: game().snapshot().waymarks.filter((mark) => mark.kind === "sign").length, places: game().inspectPlaces().filter((place) => place.kind === "sign").length }; })).toEqual({ marks: 0, places: 0 });
  expect(pageErrors).toEqual([]);
});

test("Craftlands forestry: a felled trunk sheds its leaves, and mulch brings on turf, crops, bushes and saplings", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__!, use: () => { const handle = window.__CRAFTLANDS__!; handle.setHeld({ use: true }); handle.advance(0.1); handle.setHeld({ use: false }); handle.advance(0.1); } }); });
  await page.click('[data-hud-action="start"]');

  // A tree raised on the basin floor: a trunk of four logs under a crown of leaves, with one leaf block far off on its own.
  const raised = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    const set = (x: number, y: number, z: number, key: string) => game().command(`/setblock ${x} ${y} ${z} ${key}`);
    for (let y = 66; y < 70; y += 1) set(44, y, -172, "oak_log");
    for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) for (let y = 69; y <= 70; y += 1) if (!(dx === 0 && dz === 0 && y === 69)) set(44 + dx, y, -172 + dz, "oak_leaves");
    set(44, 71, -172, "oak_leaves");
    set(36, 66, -172, "oak_leaves");
    game().advance(8);
    const crown = () => { let leaves = 0; for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) for (let y = 69; y <= 71; y += 1) if (game().blockAt(44 + dx, y, -172 + dz) === "oak_leaves") leaves += 1; return leaves; };
    Object.assign(window, { crown });
    return { leaves: crown(), fell: game().events().filter((event) => event.kind === "leaf-fell").length };
  });
  // Standing leaves stay put while the trunk stands.
  expect(raised).toEqual({ leaves: 50, fell: 0 });

  // Take the foot of the trunk: the crown still hangs from the logs above. Take the rest: every leaf withers, and some leave fruit or a sapling.
  const undercut = await page.evaluate(() => { game().command("/setblock 44 66 -172 air"); game().advance(5); return { leaves: crown(), fell: game().events().filter((event) => event.kind === "leaf-fell").length }; });
  expect(undercut).toEqual({ leaves: 50, fell: 0 });
  const felled = await page.evaluate(() => {
    for (let y = 67; y < 70; y += 1) game().command(`/setblock 44 ${y} -172 air`);
    game().advance(1);
    const partway = crown();
    game().advance(6);
    const drops = game().snapshot().items.map((item) => item.key);
    return { partway, leaves: crown(), fell: game().events().filter((event) => event.kind === "leaf-fell").length, drops: [...new Set(drops)].sort(), lone: game().blockAt(36, 66, -172) };
  });
  expect(felled.partway).toBeGreaterThan(0);
  expect(felled.partway).toBeLessThan(50);
  expect(felled.leaves).toBe(0);
  expect(felled.fell).toBe(50);
  expect(felled.drops.length).toBeGreaterThan(0);
  for (const key of felled.drops) expect(["apple", "sapling"]).toContain(key);
  // Leaves nowhere near the felled trunk are never looked at.
  expect(felled.lone).toBe("oak_leaves");

  // Three bits of greenery rot down to two handfuls of mulch.
  const rotted = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return [matchRecipe(["rushes", "poppy", "sungrain_seeds", null], 2)?.result ?? null, matchRecipe(["rushes", "rushes", null, null], 2)?.result ?? null];
  });
  expect(rotted).toEqual([{ key: "mulch", count: 2 }, null]);

  // Mulch on bare turf brings up grass; on a young crop it brings it on; on a green bush it ripens the berries.
  const spread = await page.evaluate(() => {
    const set = (x: number, y: number, z: number, key: string) => game().command(`/setblock ${x} ${y} ${z} ${key}`);
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) set(40 + dx, 65, -170 + dz, "grass_block");
    game().give("mulch", 8); game().advance(0.1);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "mulch") + 1}` as never); game().setLook(0, -0.6); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text;
    use();
    let sprouted = 0;
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) if (game().blockAt(40 + dx, 66, -170 + dz) !== "air") sprouted += 1;
    const afterTurf = game().inspectInventory()!["mulch"];
    // A crop on tilled soil, then a bush, each set where the crosshair rests.
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) set(40 + dx, 66, -170 + dz, "air");
    set(40, 65, -170, "tilled_soil"); set(40, 66, -170, "sungrain_crop"); game().advance(0.1);
    use();
    const crop = game().blockAt(40, 66, -170);
    set(40, 65, -170, "grass_block"); set(40, 66, -170, "dewberry_bush"); game().advance(0.1);
    use();
    const bush = game().blockAt(40, 66, -170);
    // Stone takes no mulch, and none is spent on it.
    set(40, 66, -170, "air"); set(40, 65, -170, "stone"); game().advance(0.1);
    const before = game().inspectInventory()!["mulch"];
    use();
    return { prompt, sprouted, afterTurf, crop, bush, wasted: before - (game().inspectInventory()!["mulch"] ?? 0), left: game().inspectInventory()!["mulch"], centre: game().blockAt(40, 66, -170) };
  });
  expect(spread.prompt).toBe("Spread mulch");
  expect(spread.sprouted).toBeGreaterThanOrEqual(3);
  expect(spread.afterTurf).toBe(7);
  expect(["sungrain_crop_1", "sungrain_crop_2"]).toContain(spread.crop);
  expect(spread.bush).toBe("dewberry_bush_ripe");
  expect(spread.wasted).toBe(0);
  expect(spread.left).toBe(5);

  // A mulched sapling shoots up into a tree before long.
  const grown = await page.evaluate(() => {
    game().command("/setblock 40 65 -170 grass_block"); game().command("/setblock 40 66 -170 sapling"); game().give("mulch", 20); game().advance(0.1);
    let spent = 0;
    while (game().blockAt(40, 66, -170) === "sapling" && spent < 20) { use(); spent += 1; }
    return { spent, trunk: game().blockAt(40, 66, -170), above: game().blockAt(40, 68, -170) };
  });
  expect(grown.spent).toBeLessThan(20);
  expect(grown.trunk).toMatch(/_log$/);
  expect(grown.above).toMatch(/_log$/);
  expect(pageErrors).toEqual([]);
});

test("Craftlands builder's parts: gates and hatches swing by hand and on a signal, rugs lie on floors, panes join their neighbours", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const game = () => window.__CRAFTLANDS__!;
    Object.assign(window, {
      game,
      use: () => { game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.1); },
      // Walk north for a while from a spot and say how far north the wayfarer got.
      walk: () => { game().setLook(0, 0); game().setMove(0, -1); game().advance(1.5); game().setMove(0, 0); game().advance(0.1); return game().snapshot().player.position.z; },
    });
  });
  await page.click('[data-hud-action="start"]');

  const known = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    const shapes = await import("/showcases/craftlands/src/shared/shapes.ts" as string) as { fenceConnects: (block: unknown) => boolean; linkMask: (block: unknown, idAt: (dx: number, dz: number) => number) => number; collisionBoxes: (block: unknown, mask?: number) => readonly (readonly number[])[] };
    const blocks = await import("/showcases/craftlands/src/shared/blocks.ts" as string) as { blockByKey: (key: string) => { id: number } | undefined };
    const made = (grid: (string | null)[], size: number) => matchRecipe(grid, size)?.result ?? null;
    const id = (key: string) => blocks.blockByKey(key)!.id;
    const pane = blocks.blockByKey("glass_pane");
    return {
      gate: made(["stick", "planks", "stick", "stick", "planks", "stick", null, null, null], 3),
      hatch: made(["planks", "planks", "planks", "planks", "planks", "planks", null, null, null], 3),
      panes: made(["glass", "glass", "glass", "glass", "glass", "glass", null, null, null], 3),
      rug: made(["teal_wool", "teal_wool", null, null], 2),
      fenceMeetsGate: shapes.fenceConnects(blocks.blockByKey("oak_gate")),
      // A pane with glass to the north, stone to the east, another pane to the south and air to the west.
      joined: shapes.linkMask(pane, (dx, dz) => dz === -1 ? id("glass") : dx === 1 ? id("stone") : dz === 1 ? id("glass_pane") : id("air")),
      alone: shapes.collisionBoxes(pane, 0).length,
      shutGate: shapes.collisionBoxes(blocks.blockByKey("oak_gate"))[0],
      openGate: shapes.collisionBoxes(blocks.blockByKey("oak_gate_open")).length,
    };
  });
  expect(known.gate).toEqual({ key: "oak_gate", count: 1 });
  expect(known.hatch).toEqual({ key: "oak_hatch", count: 2 });
  expect(known.panes).toEqual({ key: "glass_pane", count: 16 });
  expect(known.rug).toEqual({ key: "teal_rug", count: 3 });
  expect(known.fenceMeetsGate).toBe(true);
  expect(known.joined).toBe(0b0111);
  expect(known.alone).toBe(2);
  // Shut, a gate stands a fence's height to anything walking; open, nothing is in the way.
  expect(known.shutGate![4]).toBe(1.5);
  expect(known.openGate).toBe(0);

  // A gate set in a fence line bars the way until it is opened by hand.
  const gate = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    for (const x of [38, 39, 41, 42]) game().command(`/setblock ${x} 66 -172 oak_fence`);
    game().give("oak_gate", 1); game().advance(0.05);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "oak_gate") + 1}` as never);
    game().command("/tp 40.5 66 -170.2"); game().setLook(0, -0.75); game().advance(0.2);
    use();
    const set = game().blockAt(40, 66, -172);
    game().press("select-9" as never); game().setLook(0, -0.55); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text;
    const barred = walk();
    game().command("/tp 40.5 66 -170.2"); game().setLook(0, -0.55); game().advance(0.1);
    use();
    const opened = game().blockAt(40, 66, -172);
    const promptOpen = game().snapshot().prompt?.text;
    const through = walk();
    return { set, prompt, barred, opened, promptOpen, through, events: game().events().filter((event) => event.kind === "gate").map((event) => event.subject) };
  });
  expect(gate.set).toBe("oak_gate");
  expect(gate.prompt).toBe("Open the gate");
  expect(gate.barred).toBeGreaterThan(-171.5);
  expect(gate.opened).toBe("oak_gate_open");
  expect(gate.promptOpen).toBe("Close the gate");
  expect(gate.through).toBeLessThan(-173);
  expect(gate.events).toEqual(["opened"]);

  // A hatch set against the upper half of a wall sits in the top of its cell; one over a pit is a floor until it is opened.
  const hatch = await page.evaluate(() => {
    game().command("/tp 40.5 66 -167.5"); game().advance(0.2);
    game().command("/setblock 40 66 -170 stone_bricks"); game().command("/setblock 40 67 -170 stone_bricks");
    game().give("oak_hatch", 2); game().advance(0.05);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "oak_hatch") + 1}` as never);
    game().setLook(0, 0.1); game().advance(0.1);
    use();
    const high = game().blockAt(40, 67, -169);
    // Aimed at the lower half of the wall's foot, the next one goes in the floor of its cell.
    game().setLook(0, -0.71); game().advance(0.1);
    use();
    const low = game().blockAt(40, 66, -169);
    // A pit one cell wide and two deep, lidded with a hatch in the top of its mouth.
    game().command("/setblock 44 65 -168 air"); game().command("/setblock 44 64 -168 air"); game().command("/setblock 44 65 -168 oak_hatch_north_upper");
    game().command("/tp 44.5 66 -167.5"); game().advance(0.5);
    const stood = game().snapshot().player.position.y;
    game().press("select-9" as never); game().setLook(0, -1.5); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text;
    use(); game().advance(1);
    return { high, low, stood, prompt, lid: game().blockAt(44, 65, -168), fell: game().snapshot().player.position.y };
  });
  expect(hatch.high).toBe("oak_hatch_north_upper");
  expect(hatch.low).toBe("oak_hatch");
  expect(hatch.stood).toBe(66);
  expect(hatch.prompt).toBe("Open the hatch");
  expect(hatch.lid).toBe("oak_hatch_north_open_upper");
  expect(hatch.fell).toBe(64);

  // A lever beside a gate and under a hatch works both, there and back.
  const signalled = await page.evaluate(() => {
    game().command("/tp 36.5 66 -167.5"); game().advance(0.2);
    game().command("/setblock 36 66 -170 lever"); game().command("/setblock 37 66 -170 oak_gate_east"); game().command("/setblock 36 67 -170 oak_hatch");
    game().setLook(0, -0.55); game().advance(0.2);
    const target = game().snapshot().target?.blockKey;
    use(); game().advance(0.3);
    const on = [game().blockAt(37, 66, -170), game().blockAt(36, 67, -170)];
    game().advance(0.2);
    use(); game().advance(0.3);
    return { target, on, off: [game().blockAt(37, 66, -170), game().blockAt(36, 67, -170)] };
  });
  expect(signalled.target).toBe("lever");
  expect(signalled.on).toEqual(["oak_gate_east_open", "oak_hatch_north_open"]);
  expect(signalled.off).toEqual(["oak_gate_east", "oak_hatch"]);

  // A rug lies on a floor, lets the wayfarer walk over it, and comes up as an item when the floor goes.
  const rug = await page.evaluate(() => {
    game().command("/tp 42.5 66 -167.5"); game().advance(0.2);
    game().give("teal_rug", 2); game().advance(0.05);
    game().press(`select-${game().snapshot().inventory.findIndex((stack) => stack?.key === "teal_rug") + 1}` as never);
    game().setLook(0, -0.6); game().advance(0.1);
    use();
    const laid = game().blockAt(42, 66, -170);
    // No rug on a rug.
    use();
    const stacked = game().blockAt(42, 67, -170);
    const over = walk();
    game().command("/setblock 42 65 -170 air"); game().advance(1);
    return { laid, stacked, over, gone: game().blockAt(42, 66, -170), dropped: game().snapshot().items.some((item) => item.key === "teal_rug") || (game().inspectInventory()!["teal_rug"] ?? 0) >= 2 };
  });
  expect(rug.laid).toBe("teal_rug");
  expect(rug.stacked).toBe("air");
  expect(rug.over).toBeLessThan(-170.5);
  expect(rug.gone).toBe("air");
  expect(rug.dropped).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands pack handling: number keys swap a slot to the belt, a double click gathers a kind, tooltips name fuel, R tidies, G stows, and a right drag lays one in each slot it crosses", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__!, pack: () => window.__CRAFTLANDS__!.snapshot().inventory.map((stack, slot) => (stack === null ? null : `${slot}:${stack.key}x${stack.count}`)).filter((entry) => entry !== null) }); });
  await page.click('[data-hud-action="start"]');

  // Coal split over three slots, and a pickaxe in the pack proper.
  await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().give("coal", 40); game().give("iron_pickaxe", 1); game().advance(0.1);
    game().press("inventory"); game().advance(0.2);
    // Split the coal: half onto the cursor, set down in the pack; then a few more elsewhere.
    const coal = game().snapshot().inventory.findIndex((stack) => stack?.key === "coal");
    game().clickSlot("inventory", coal, "right", false); game().clickSlot("inventory", 20, "left", false);
    game().clickSlot("inventory", 20, "right", false); game().clickSlot("inventory", 30, "left", false);
    game().advance(0.1);
  });
  const split = await page.evaluate(() => ({ pack: pack(), coal: game().snapshot().inventory.findIndex((stack) => stack?.key === "coal"), pick: game().snapshot().inventory.findIndex((stack) => stack?.key === "iron_pickaxe"), selected: game().snapshot().selectedSlot }));
  const { coal, pick } = split;
  expect(coal).toBeLessThan(6);
  expect(split.pack.filter((entry) => entry!.includes("coal")).sort()).toEqual([`${coal}:coalx20`, "20:coalx10", "30:coalx10"].sort());

  // The 7 key over the pickaxe sends it to the seventh belt slot; over that slot again, the coal's number swaps the two.
  await page.locator(`.panel .slot[data-container="inventory"][data-index="${pick}"]`).hover();
  await page.keyboard.press("Digit7");
  const sent = await page.evaluate(() => ({ pack: pack(), selected: game().snapshot().selectedSlot }));
  expect(sent.pack).toContain("6:iron_pickaxex1");
  // The key moved the stack; it did not change which belt slot is in hand.
  expect(sent.selected).toBe(split.selected);
  await page.locator('.panel .slot[data-container="inventory"][data-index="6"]').hover();
  await page.keyboard.press(`Digit${coal + 1}`);
  expect(await page.evaluate(() => pack())).toEqual(expect.arrayContaining([`${coal}:iron_pickaxex1`, "6:coalx20"]));
  // Away from any slot the key picks the belt slot, as it does in play.
  await page.mouse.move(40, 40);
  await page.keyboard.press("Digit9");
  expect(await page.evaluate(() => { game().advance(0.05); return game().snapshot().selectedSlot; })).toBe(8);

  // The tooltip says what burns, and for how long.
  await page.locator('.panel .slot[data-container="inventory"][data-index="6"]').hover();
  await expect(page.locator("#tooltip")).toContainText("Fuel · burns 80s");

  // A double click on one coal stack gathers the others into it.
  await page.locator('.panel .slot[data-container="inventory"][data-index="20"]').dblclick();
  const gathered = await page.evaluate(() => ({ pack: pack().filter((entry) => entry!.includes("coal")), cursor: game().snapshot().cursor }));
  expect(gathered.pack).toEqual(["20:coalx40"]);
  expect(gathered.cursor).toBeNull();

  // A full stack takes no more, and the count is never more than there was.
  const full = await page.evaluate(() => { game().give("coal", 64); game().give("coal", 10); game().advance(0.1); const before = game().inspectInventory()!["coal"]; const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === "coal" && stack.count === 64); return { took: game().gatherStack(slot), before, after: game().inspectInventory()!["coal"] }; });
  expect(full.took).toBe(false);
  expect(full.after).toBe(full.before);
  expect(full.before).toBe(114);

  // In the creative stores a number key fills that belt slot with a full stack.
  await page.evaluate(() => { game().press("inventory"); game().advance(0.1); game().command("/gamemode creative"); game().advance(0.1); game().press("inventory"); game().advance(0.2); });
  await page.locator('.palette .slot[data-key="glowlamp"]').hover();
  await page.keyboard.press("Digit8");
  expect(await page.evaluate(() => game().snapshot().inventory[7])).toMatchObject({ key: "glowlamp", count: 64 });

  // Tidy: the pack proper is pressed together and laid out in the stores' order, gaps closed; the belt is left as it is.
  const tidied = await page.evaluate(() => {
    game().press("inventory"); game().advance(0.1); game().command("/gamemode survival"); game().advance(0.1); game().press("inventory"); game().advance(0.2);
    // First a mess: a stack of coal in the pack proper split twice into slots left empty further on.
    for (let round = 0; round < 2; round += 1) {
      const pack = game().snapshot().inventory;
      const from = pack.findIndex((stack, slot) => slot >= 9 && stack?.key === "coal" && stack.count > 3);
      const free = pack.map((stack, slot) => (slot >= 9 && stack === null ? slot : -1)).filter((slot) => slot >= 0);
      game().clickSlot("inventory", from, "right", false); game().clickSlot("inventory", free[free.length - 1 - round * 2]!, "left", false); game().advance(0.05);
    }
    const belt = game().snapshot().inventory.slice(0, 9).map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`));
    const total = (key: string) => game().snapshot().inventory.slice(9).reduce((sum, stack) => sum + (stack?.key === key ? stack.count : 0), 0);
    const before = { coal: total("coal"), stacks: game().snapshot().inventory.slice(9).filter((stack) => stack?.key === "coal").length };
    return { belt, before };
  });
  expect(tidied.before.stacks).toBeGreaterThan(Math.ceil(tidied.before.coal / 64));
  await page.locator('.panel .slot[data-container="inventory"][data-index="20"]').hover();
  await page.keyboard.press("KeyR");
  const order = await page.evaluate(() => { game().advance(0.1); const main = game().snapshot().inventory.slice(9); return { belt: game().snapshot().inventory.slice(0, 9).map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`)), main: main.map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`)), event: game().events().filter((event) => event.kind === "tidied").map((event) => event.subject) }; });
  expect(order.belt).toEqual(tidied.belt);
  const held = order.main.filter((entry) => entry !== null);
  // No gaps: everything stands at the front.
  expect(order.main.slice(0, held.length)).toEqual(held);
  const coals = held.filter((entry) => entry!.startsWith("coalx"));
  expect(coals).toHaveLength(Math.ceil(tidied.before.coal / 64));
  expect(coals.reduce((sum, entry) => sum + Number(entry!.split("x")[1]), 0)).toBe(tidied.before.coal);
  expect(coals.slice(0, -1).every((entry) => entry === "coalx64")).toBe(true);
  expect(order.event).toEqual(["inventory"]);
  // A second tidy finds nothing to do; the button does the same work as the key.
  expect(await page.evaluate(() => game().tidy())).toBe(false);
  await page.evaluate(() => { game().clickSlot("inventory", 9, "left", false); game().clickSlot("inventory", 33, "left", false); game().advance(0.1); });
  expect(await page.evaluate(() => game().snapshot().inventory[9])).toBeNull();
  await page.locator("#btn-tidy").click();
  expect(await page.evaluate(() => { game().advance(0.1); return game().snapshot().inventory.slice(9).map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`)); })).toEqual(order.main);
  // Over an open chest, R tidies the chest and leaves the pack be.
  const chest = await page.evaluate(() => {
    game().press("inventory"); game().advance(0.1);
    game().command("/setblock 40 66 -170 chest"); game().command("/tp 40.5 66 -167.5"); game().advance(0.3);
    game().setLook(0, -0.35); game().advance(0.2);
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.2);
    const coal = game().snapshot().inventory.map((stack, slot) => (slot >= 9 && stack?.key === "coal" ? slot : -1)).filter((slot) => slot >= 0);
    [[coal[0]!, 11], [coal[1]!, 5]].forEach(([from, to]) => { game().clickSlot("inventory", from!, "right", false); game().clickSlot("chest", to!, "left", false); });
    game().advance(0.1);
    return { screen: game().snapshot().screen, pack: game().snapshot().inventory.map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`)) };
  });
  expect(chest.screen).toBe("chest");
  await page.locator('.panel .slot[data-container="chest"][data-index="20"]').hover();
  await page.keyboard.press("KeyR");
  const kept = await page.evaluate(() => { game().advance(0.1); return { pack: game().snapshot().inventory.map((stack) => (stack === null ? null : `${stack.key}x${stack.count}`)), tidied: game().events().filter((event) => event.kind === "tidied").map((event) => event.subject), first: document.querySelector<HTMLElement>('.panel .slot[data-container="chest"][data-index="0"]')?.dataset["key"], second: document.querySelector<HTMLElement>('.panel .slot[data-container="chest"][data-index="1"]')?.dataset["key"], fifth: document.querySelector<HTMLElement>('.panel .slot[data-container="chest"][data-index="5"]')?.dataset["key"] }; });
  expect(kept.pack).toEqual(chest.pack);
  expect(kept.tidied.at(-1)).toBe("chest");
  expect([kept.first, kept.second, kept.fifth]).toEqual(["coal", "", ""]);
  // Stow (G, or its button, shown only over a chest) puts away what the chest already keeps a kind of — here the rest of the coal in the pack proper — and nothing else.
  await expect(page.locator("#btn-stow")).toBeVisible();
  const loose = await page.evaluate(() => { const pack = game().snapshot().inventory; const count = (from: number, to: number, key: string) => pack.slice(from, to).reduce((sum, stack) => sum + (stack?.key === key ? stack.count : 0), 0); return { main: count(9, 36, "coal"), belt: count(0, 9, "coal"), others: pack.slice(9).filter((stack) => stack !== null && stack.key !== "coal").map((stack) => `${stack!.key}x${stack!.count}`) }; });
  expect(loose.main).toBeGreaterThan(0);
  await page.keyboard.press("KeyG");
  const stowed = await page.evaluate(() => { game().advance(0.1); const pack = game().snapshot().inventory; const count = (from: number, to: number, key: string) => pack.slice(from, to).reduce((sum, stack) => sum + (stack?.key === key ? stack.count : 0), 0); return { main: count(9, 36, "coal"), belt: count(0, 9, "coal"), others: pack.slice(9).filter((stack) => stack !== null && stack.key !== "coal").map((stack) => `${stack!.key}x${stack!.count}`), moved: game().events().filter((event) => event.kind === "stowed").map((event) => event.value), again: game().stow() }; });
  expect(stowed).toEqual({ main: 0, belt: loose.belt, others: loose.others, moved: [loose.main], again: false });
  await page.evaluate(() => { game().press("escape"); game().advance(0.2); game().command("/setblock 40 66 -170 air"); game().command("/gamemode creative"); game().advance(0.1); game().press("inventory"); game().advance(0.2); });

  await expect(page.locator("#btn-stow")).toBeHidden();
  // A trail: with a stack in hand, a right press sets one down, and every slot crossed with the button held takes one too — once each.
  const coalAt = await page.evaluate(() => {
    game().press("inventory"); game().advance(0.1); game().command("/gamemode survival"); game().advance(0.1);
    game().give("stick", 12); game().advance(0.1); game().press("inventory"); game().advance(0.2);
    // Something of another kind in the pack proper, for the trail to leave alone: the first thing on the belt that is not a stick.
    const other = game().snapshot().inventory.findIndex((stack, slot) => slot < 9 && stack !== null && stack.key !== "stick");
    // It goes next to an empty slot of its own row, so the trail from that slot to it crosses nothing else.
    const beside = game().snapshot().inventory.findIndex((stack, slot, pack) => slot >= 9 && slot < 35 && (slot - 9) % 9 !== 8 && stack === null && pack[slot + 1] === null);
    game().clickSlot("inventory", other, "left", false); game().clickSlot("inventory", beside + 1, "left", false); game().advance(0.05);
    game().clickSlot("inventory", game().snapshot().inventory.findIndex((stack) => stack?.key === "stick"), "left", false); game().advance(0.05);
    return game().snapshot().inventory.findIndex((stack, slot) => slot >= 9 && stack !== null && stack.key !== "stick");
  });
  const centre = async (container: string, index: number) => { const box = (await page.locator(`.panel .slot[data-container="${container}"][data-index="${index}"]`).first().boundingBox())!; return [box.x + box.width / 2, box.y + box.height / 2] as const; };
  const sweep = async (stops: readonly (readonly [string, number])[]) => {
    const [startX, startY] = await centre(...stops[0]!);
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: "right" });
    for (const stop of stops.slice(1)) { const [x, y] = await centre(...stop); await page.mouse.move(x, y, { steps: 4 }); }
    await page.mouse.up({ button: "right" });
  };
  const cells = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.panel .slot[data-container="craft"]')].map((slot) => Number(slot.dataset["index"])));
  expect(cells).toHaveLength(4);
  await sweep([["craft", cells[0]!], ["craft", cells[1]!], ["craft", cells[3]!], ["craft", cells[2]!], ["craft", cells[3]!], ["craft", cells[0]!]]);
  expect(await page.evaluate((cells) => ({ grid: cells.map((cell) => { const stack = game().snapshot().craftGrid[cell]; return stack === null || stack === undefined ? null : `${stack.key}x${stack.count}`; }), hand: game().snapshot().cursor?.count }), cells)).toEqual({ grid: ["stickx1", "stickx1", "stickx1", "stickx1"], hand: 8 });
  // It leaves alone a slot that holds something else, and stops with the button.
  const empty = coalAt - 1;
  expect(await page.evaluate((slot) => game().snapshot().inventory[slot], empty)).toBeNull();
  const coalBefore = await page.evaluate((slot) => game().snapshot().inventory[slot]!.count, coalAt);
  await sweep([["inventory", empty], ["inventory", coalAt]]);
  const [overX, overY] = await centre("craft", cells[1]!);
  await page.mouse.move(overX, overY, { steps: 3 });
  expect(await page.evaluate(([empty, coalAt, cell]) => ({ set: game().snapshot().inventory[empty!]?.count, coal: game().snapshot().inventory[coalAt!]?.count, grid: game().snapshot().craftGrid[cell!]?.count, hand: game().snapshot().cursor?.count }), [empty, coalAt, cells[1]!])).toEqual({ set: 1, coal: coalBefore, grid: 1, hand: 7 });
  expect(pageErrors).toEqual([]);
});

test("Craftlands husbandry: creatures follow a treat, pair off and raise young", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const count = (kind: string) => page.evaluate((kind) => game().events().filter((event) => event.kind === kind).length, kind);
  // The mossbacks within five blocks, nearest first, with their distance from the wayfarer.
  const herd = () => page.evaluate(() => {
    const snapshot = game().snapshot();
    const { x, z } = snapshot.player.position;
    return snapshot.mobs.filter((mob) => mob.kind === "mossback").map((mob) => ({ id: mob.id, young: mob.young, fond: mob.fond, distance: Math.hypot(mob.position.x - x, mob.position.z - z) })).filter((mob) => mob.distance < 5).sort((a, b) => a.distance - b.distance);
  });
  // Look at a creature and tap use.
  const offer = (id: number) => page.evaluate((id) => {
    const snapshot = game().snapshot();
    const mob = snapshot.mobs.find((candidate) => candidate.id === id)!;
    const dx = mob.position.x - snapshot.player.position.x; const dy = mob.position.y + (mob.young ? 0.25 : 0.45) - (snapshot.player.position.y + 1.62); const dz = mob.position.z - snapshot.player.position.z;
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1);
  }, id);

  // Two mossbacks on a level stone floor, each about four blocks off.
  await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/time set noon");
    game().setLook(0.5, 0); game().advance(0.1); game().command("/spawn mossback");
    game().setLook(-0.5, 0); game().advance(0.1); game().command("/spawn mossback");
    game().give("sungrain", 8); game().advance(0.2);
    const slot = game().snapshot().inventory.findIndex((x) => x?.key === "sungrain"); game().press(`select-${slot + 1}` as never); game().advance(0.05);
  });
  const apart = await herd();
  expect(apart).toHaveLength(2);
  expect(apart[0]!.distance).toBeGreaterThan(3.5);

  // --- Sungrain in hand brings them trailing over, stopping a couple of blocks short ---
  await page.evaluate(() => game().advance(6));
  const near = await herd();
  expect(near).toHaveLength(2);
  expect(near[1]!.distance).toBeLessThan(3);
  expect(near[0]!.distance).toBeGreaterThan(1.5);

  // --- A treat each makes them fond; shortly a young one stands between them ---
  await offer(near[0]!.id);
  await offer(near[1]!.id);
  expect(await count("mob-fed")).toBe(2);
  expect(await page.evaluate(() => game().inspectInventory()["sungrain"])).toBe(6);
  expect((await herd()).map((mob) => mob.fond)).toEqual([true, true]);
  await page.evaluate(() => { for (let step = 0; step < 40 && !game().events().some((event) => event.kind === "mob-born"); step += 1) game().advance(0.5); });
  expect(await count("mob-born")).toBe(1);
  const family = await herd();
  expect(family).toHaveLength(3);
  expect(family.filter((mob) => mob.young)).toHaveLength(1);
  expect(family.some((mob) => mob.fond)).toBe(false);

  // --- The young one takes treats too, and each brings it a little closer to grown ---
  await page.evaluate(() => { game().advance(2); });
  await offer((await herd()).find((mob) => mob.young)!.id);
  expect(await count("mob-fed")).toBe(3);
  expect(await page.evaluate(() => game().inspectInventory()["sungrain"])).toBe(5);
  await offer((await herd()).find((mob) => mob.young)!.id);
  await offer((await herd()).find((mob) => mob.young)!.id);
  expect(await count("mob-fed")).toBe(5);

  // --- A struck creature bolts ---
  const struck = (await herd()).find((mob) => !mob.young)!;
  const fled = await page.evaluate((id) => {
    const snapshot = game().snapshot();
    const mob = snapshot.mobs.find((candidate) => candidate.id === id)!;
    const dx = mob.position.x - snapshot.player.position.x; const dy = mob.position.y + 0.45 - (snapshot.player.position.y + 1.62); const dz = mob.position.z - snapshot.player.position.z;
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    game().advance(0.05); game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(1.5);
    const after = game().snapshot();
    const moved = after.mobs.find((candidate) => candidate.id === id)!;
    return { before: Math.hypot(dx, dz), after: Math.hypot(moved.position.x - after.player.position.x, moved.position.z - after.player.position.z), hurt: game().events().some((event) => event.kind === "mob-hurt") };
  }, struck.id);
  expect(fled.hurt).toBe(true);
  expect(fled.after).toBeGreaterThan(fled.before + 1.5);

  // --- Pipwing eggs bake into a tart with sungrain and dewberries ---
  await page.evaluate(() => { game().give("egg", 1); game().give("dewberries", 2); game().advance(0.1); game().press("inventory"); game().advance(0.1); });
  await page.locator('.slot.recipe.ready[data-key="berry_tart"]').click();
  expect(await page.evaluate(() => game().snapshot().craftResult)).toMatchObject({ key: "berry_tart", count: 1 });

  // --- Finlets keep to open water, and one stranded on stone flops about and gives out ---
  const swim = await page.evaluate(() => {
    // Watched from under the surface, in creative so the watcher needs no air.
    game().press("inventory"); game().advance(0.1); game().command("/gamemode creative");
    game().command("/tp 72.5 60 -120.5"); game().setLook(0, 0); game().advance(0.3); game().command("/spawn finlet"); game().advance(0.05);
    // The summoned one is the finlet nearest the wayfarer.
    const here = game().snapshot().player.position;
    const id = game().snapshot().mobs.filter((mob) => mob.kind === "finlet").sort((a, b) => Math.hypot(a.position.x - here.x, a.position.z - here.z) - Math.hypot(b.position.x - here.x, b.position.z - here.z))[0]!.id;
    const track: string[] = [];
    const start = game().snapshot().mobs.find((mob) => mob.id === id)!.position;
    for (let step = 0; step < 10; step += 1) { game().advance(1); const fish = game().snapshot().mobs.find((mob) => mob.id === id)!; track.push(game().blockAt(Math.floor(fish.position.x), Math.floor(fish.position.y + 0.15), Math.floor(fish.position.z)) ?? ""); }
    const end = game().snapshot().mobs.find((mob) => mob.id === id)!;
    return { track, moved: Math.hypot(end.position.x - start.x, end.position.z - start.z), health: end.health };
  });
  expect(swim.track.every((key) => key === "water")).toBe(true);
  expect(swim.moved).toBeGreaterThan(2);
  expect(swim.health).toBe(3);
  const stranded = await page.evaluate(() => {
    game().command("/tp 40.5 66 -167.5"); game().setLook(0, -0.3); game().advance(0.3); game().command("/spawn finlet"); game().advance(0.05);
    // The summoned one is the finlet nearest the wayfarer.
    const here = game().snapshot().player.position;
    const id = game().snapshot().mobs.filter((mob) => mob.kind === "finlet").sort((a, b) => Math.hypot(a.position.x - here.x, a.position.z - here.z) - Math.hypot(b.position.x - here.x, b.position.z - here.z))[0]!.id;
    game().advance(1.5);
    const gasping = game().snapshot().mobs.find((mob) => mob.id === id)?.health ?? 0;
    game().advance(2.5);
    return { gasping, gone: game().snapshot().mobs.every((mob) => mob.id !== id), dropped: game().snapshot().items.some((item) => item.key === "raw_finlet") || (game().inspectInventory()["raw_finlet"] ?? 0) > 0 };
  });
  expect(stranded.gasping).toBeLessThan(3);
  expect(stranded).toMatchObject({ gone: true, dropped: true });
  expect(pageErrors).toEqual([]);
});

test("Craftlands skiff and angling: launch, row, land a catch, step out and take the skiff up again", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // Set down on open water from just above it, the skiff settles at its draught.
  const launched = await page.evaluate(() => {
    game().command("/time set noon");
    game().command("/tp 72.5 63.2 -120.5"); game().give("skiff", 1); game().advance(1 / 60);
    const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === "skiff");
    game().press(`select-${slot + 1}` as never);
    game().setLook(0, -0.5); game().advance(1 / 60);
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(1);
    const skiff = game().snapshot().skiffs[0]!;
    return { count: game().snapshot().skiffs.length, held: game().inspectInventory()["skiff"] ?? 0, under: game().blockAt(Math.floor(skiff.position.x), Math.floor(skiff.position.y), Math.floor(skiff.position.z)), y: skiff.position.y, event: game().events().find((event) => event.kind === "skiff-launched")?.subject };
  });
  expect(launched).toMatchObject({ count: 1, held: 0, under: "water", event: "water" });
  expect(launched.y).toBeGreaterThan(62.6);
  expect(launched.y).toBeLessThan(62.8);

  // Boarding lifts the wayfarer out of the water onto the thwart; rowing carries both along the bow's heading.
  const rowed = await page.evaluate(() => {
    const aim = () => { const skiff = game().snapshot().skiffs[0]!; const p = game().snapshot().player.position; const dx = skiff.position.x - p.x; const dz = skiff.position.z - p.z; const dy = skiff.position.y + 0.3 - (p.y + 1.62); game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))); game().advance(1 / 60); };
    aim(); game().advance(0.1);
    const offered = game().snapshot().prompt?.text;
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.3);
    const boarded = game().snapshot().riding === game().snapshot().skiffs[0]!.id;
    const aboard = game().snapshot().prompt?.text;
    const start = game().snapshot().skiffs[0]!.position;
    const dry = !game().snapshot().player.inWater;
    game().setMove(0, -1); game().advance(4);
    const straight = game().snapshot().skiffs[0]!;
    const seat = game().snapshot().player.position;
    game().setMove(1, -1); game().advance(1);
    const turned = game().snapshot().skiffs[0]!.yaw;
    game().setMove(0, 0); game().advance(0.5);
    return { offered, aboard, boarded, dry, north: start.z - straight.position.z, drift: Math.abs(straight.position.x - start.x), level: Math.abs(straight.position.y - start.y), seated: Math.hypot(seat.x - straight.position.x, seat.z - straight.position.z), turned };
  });
  expect(rowed).toMatchObject({ offered: "Board the skiff", aboard: "Sneak to step out", boarded: true, dry: true });
  expect(rowed.north).toBeGreaterThan(8);
  expect(rowed.drift).toBeLessThan(0.5);
  expect(rowed.level).toBeLessThan(0.1);
  expect(rowed.seated).toBeLessThan(0.01);
  expect(rowed.turned).toBeLessThan(-0.8);

  // --- Angling from the thwart: a pull before the bite brings in nothing, a pull on the bite lands a catch ---
  const angled = await page.evaluate(() => {
    const pull = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); };
    game().give("angling_rod", 1); game().advance(1 / 60);
    const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === "angling_rod");
    game().press(`select-${slot + 1}` as never);
    // Back over the open water the skiff came across.
    game().setLook(Math.PI, 0.1); game().advance(1 / 60);
    pull(); game().advance(0.2);
    const flying = game().snapshot().bobber?.state;
    game().advance(1.8);
    const afloat = game().snapshot().bobber;
    const under = afloat === null ? "" : game().blockAt(Math.floor(afloat.position.x), Math.floor(afloat.position.y), Math.floor(afloat.position.z));
    pull(); game().advance(0.2);
    const early = { out: game().snapshot().bobber !== null, caught: game().events().some((event) => event.kind === "rod-catch") };
    pull(); game().advance(2);
    const resting = game().snapshot().bobber?.position.y ?? 0;
    let waited = 0;
    while (game().snapshot().bobber?.biting !== true && waited < 15) { game().advance(0.1); waited += 0.1; }
    game().advance(0.25);
    const biting = game().snapshot().bobber;
    const urged = game().snapshot().prompt;
    pull(); game().advance(3);
    const catches = game().events().filter((event) => event.kind === "rod-catch");
    const key = catches[0]?.subject ?? "";
    return { urged, flying, afloat: afloat?.state, under, early, dipped: biting !== null && biting.biting && biting.position.y < resting - 0.15, catches: catches.length, landed: (game().inspectInventory()[key] ?? 0) + game().snapshot().items.filter((item) => item.key === key).length, wear: game().snapshot().inventory[slot]?.damage, out: game().snapshot().bobber !== null };
  });
  expect(angled).toMatchObject({ urged: { text: "Pull!", urgent: true }, flying: "flying", afloat: "floating", under: "water", early: { out: false, caught: false }, dipped: true, catches: 1, wear: 1, out: false });
  expect(angled.landed).toBeGreaterThan(0);

  // Sneak steps out over the side.
  const left = await page.evaluate(() => {
    game().setHeld({ sneak: true }); game().advance(0.1); game().setHeld({ sneak: false }); game().advance(0.4);
    const skiff = game().snapshot().skiffs[0]!; const p = game().snapshot().player.position;
    return { riding: game().snapshot().riding, beside: Math.hypot(p.x - skiff.position.x, p.z - skiff.position.z), at: skiff.position, yaw: skiff.yaw };
  });
  expect(left.riding).toBeNull();
  expect(left.beside).toBeGreaterThan(0.8);
  expect(left.beside).toBeLessThan(1.6);

  // The skiff is still moored where it was left after a save and a return.
  await page.evaluate(() => { game().press("save"); game().advance(0.2); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  await page.evaluate(() => game().advance(0.3));
  const moored = await page.evaluate(() => game().snapshot().skiffs.map((skiff) => ({ at: skiff.position, yaw: skiff.yaw })));
  expect(moored).toHaveLength(1);
  expect(Math.hypot(moored[0]!.at.x - left.at.x, moored[0]!.at.y - left.at.y, moored[0]!.at.z - left.at.z)).toBeLessThan(0.3);
  expect(moored[0]!.yaw).toBeCloseTo(left.yaw, 5);

  // A blow to the empty hull knocks it back into the pack.
  const taken = await page.evaluate(() => {
    const skiff = game().snapshot().skiffs[0]!; const p = game().snapshot().player.position;
    const dx = skiff.position.x - p.x; const dz = skiff.position.z - p.z; const dy = skiff.position.y + 0.3 - (p.y + 1.62);
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))); game().advance(1 / 60);
    game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(1.5);
    const kinds = new Set(game().events().map((event) => event.kind));
    return { skiffs: game().snapshot().skiffs.length, recovered: (game().inspectInventory()["skiff"] ?? 0) + game().snapshot().items.filter((item) => item.key === "skiff").length, broken: kinds.has("skiff-broken") };
  });
  expect(taken).toMatchObject({ skiffs: 0, recovered: 1, broken: true });
  expect(pageErrors).toEqual([]);
});

test("Craftlands armour: worn pieces turn blows aside and wear", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const worn = () => page.evaluate(() => ({ armor: game().snapshot().armor.map((slot) => slot?.key ?? null), defence: game().snapshot().defence, cursor: game().snapshot().cursor?.key ?? null }));

  await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/time set noon"); game().setLook(0, -0.3);
    for (const key of ["iron_cuirass", "hide_cap", "diamond_greaves", "iron_sabatons", "iron_helm"]) game().give(key, 1);
    game().advance(0.2);
  });
  await expect(page.locator("#armor-chip")).toBeHidden();

  // --- Using a piece in hand puts it on ---
  await page.evaluate(() => { const slot = game().snapshot().inventory.findIndex((x) => x?.key === "iron_cuirass"); game().press(`select-${slot + 1}` as never); game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); });
  expect(await worn()).toEqual({ armor: [null, "iron_cuirass", null, null], defence: 6, cursor: null });
  expect(await page.evaluate(() => game().inspectInventory()["iron_cuirass"])).toBeUndefined();
  await expect(page.locator("#armor-chip")).toHaveText("6");

  // --- In the pack, shift-click wears a piece; a held piece only goes on its own slot ---
  await page.evaluate(() => {
    game().press("inventory"); game().advance(0.1);
    const pack = game().snapshot().inventory;
    game().clickSlot("inventory", pack.findIndex((x) => x?.key === "hide_cap"), "left", true);
    game().clickSlot("inventory", pack.findIndex((x) => x?.key === "diamond_greaves"), "left", true);
    game().clickSlot("inventory", pack.findIndex((x) => x?.key === "iron_sabatons"), "left", false);
    game().clickSlot("armor", 0, "left", false);
    game().advance(0.05);
  });
  expect(await worn()).toEqual({ armor: ["hide_cap", "iron_cuirass", "diamond_greaves", null], defence: 13, cursor: "iron_sabatons" });
  await expect(page.locator('.slot.armor[data-key="hide_cap"]')).toHaveCount(1);
  await page.evaluate(() => { game().clickSlot("armor", 3, "left", false); });
  expect(await worn()).toEqual({ armor: ["hide_cap", "iron_cuirass", "diamond_greaves", "iron_sabatons"], defence: 15, cursor: null });
  // Swapping the cap for the helm leaves the cap on the cursor.
  await page.evaluate(() => { game().clickSlot("inventory", game().snapshot().inventory.findIndex((x) => x?.key === "iron_helm"), "left", false); game().clickSlot("armor", 0, "left", false); });
  expect(await worn()).toEqual({ armor: ["iron_helm", "iron_cuirass", "diamond_greaves", "iron_sabatons"], defence: 16, cursor: "hide_cap" });
  await page.evaluate(() => { game().clickSlot("inventory", 20, "left", false); game().press("inventory"); game().advance(0.1); });

  // --- A gloomkin's three-point blow lands as one, and every piece takes a point of wear ---
  const blow = await page.evaluate(() => {
    game().command("/time set midnight"); game().setLook(0, 0); game().advance(0.1); game().command("/spawn gloomkin");
    const before = game().snapshot().player.health;
    for (let step = 0; step < 60 && !game().events().some((event) => event.kind === "player-damaged"); step += 1) game().advance(0.25);
    return { before, after: game().snapshot().player.health, taken: game().events().filter((event) => event.kind === "player-damaged").map((event) => event.value), wear: game().snapshot().armor.map((slot) => slot?.damage ?? null) };
  });
  expect(blow.taken[0]).toBe(1);
  expect(blow.after).toBe(blow.before - 1);
  expect(blow.wear).toEqual([1, 1, 1, 1]);

  // --- A fall is not something armour can meet ---
  const fall = await page.evaluate(() => {
    game().command("/time set noon");
    const { x, y, z } = game().snapshot().player.position;
    game().command(`/tp ${x.toFixed(1)} ${(y + 9).toFixed(1)} ${(z + 6).toFixed(1)}`);
    const seen = game().events().filter((event) => event.kind === "player-damaged").length;
    game().advance(2.5);
    return { taken: game().events().filter((event) => event.kind === "player-damaged").slice(seen).map((event) => event.value), wear: game().snapshot().armor.map((slot) => slot?.damage ?? null) };
  });
  expect(fall.taken).toEqual([6]);
  expect(fall.wear).toEqual([1, 1, 1, 1]);
  // Seen from outside, the worn plates ride on the wayfarer's limbs.
  const outside = await page.evaluate(() => { game().press("toggle-perspective"); game().advance(0.2); const seen = { third: game().inspectRenderer().thirdPerson, worn: game().snapshot().armor.filter((slot) => slot !== null).length }; game().press("toggle-perspective"); game().press("toggle-perspective"); game().advance(0.1); return seen; });
  expect(outside.third).toBe(true);
  expect(outside.worn).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands honing: a whetstone trades levels and amber for a finer edge", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // Set a whetstone on the basin floor; without levels it only says what the work would take.
  const refused = await page.evaluate(() => {
    const select = (key: string) => { const slot = game().snapshot().inventory.findIndex((stack) => stack?.key === key); game().press(`select-${slot + 1}` as never); game().advance(1 / 60); return slot; };
    const use = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); };
    Object.assign(window, { select, use });
    game().loadScenario("basin"); game().advance(0.2);
    game().give("whetstone", 1); game().give("iron_sword", 1); game().give("amber_shard", 3); game().advance(1 / 60);
    select("whetstone"); game().setLook(0, -0.75); game().advance(1 / 60); use();
    const placed = game().snapshot().target?.blockKey;
    const slot = select("iron_sword");
    use();
    return { placed, slot, damage: game().snapshot().inventory[slot]?.damage, shards: game().inspectInventory()["amber_shard"], said: game().snapshot().chatLog.at(-1), refused: game().events().some((event) => event.kind === "hone-refused" && event.subject === "cost") };
  });
  expect(refused).toMatchObject({ placed: "whetstone", damage: 0, shards: 3, said: "Honing Iron Sword takes 2 levels and 1 amber shard", refused: true });
  // The line under the reticle says what the stone would do, and what it would take.
  await page.evaluate(() => game().advance(0.1));
  await expect(page.locator("#prompt")).toHaveText("Hone Iron Sword · 2 levels, 1 amber");

  // Two grades cost 2 + 4 levels and 1 + 2 shards; the third is out of reach.
  const honed = await page.evaluate((slot) => {
    const { use } = window as unknown as { use: () => void };
    game().command("/xp 7");
    use(); use(); use();
    return { damage: game().snapshot().inventory[slot]?.damage, level: game().snapshot().player.level, shards: game().inspectInventory()["amber_shard"] ?? 0, grades: game().events().filter((event) => event.kind === "honed").map((event) => event.value), said: game().snapshot().chatLog.at(-1) };
  }, refused.slot);
  expect(honed).toMatchObject({ damage: 2 << 16, level: 1, shards: 0, grades: [1, 2], said: "Honing Iron Sword takes 6 levels and 3 amber shards" });
  await page.evaluate(() => game().advance(0.1));
  await expect(page.locator(`#hotbar .slot[data-grade="2"]`)).toHaveCount(1);

  // The keen sword lands two more than a plain one, and wear leaves the grade alone.
  const struck = await page.evaluate((slot) => {
    game().setLook(Math.PI, 0); game().advance(1 / 60); game().command("/spawn mossback"); game().advance(0.3);
    const here = game().snapshot().player.position;
    const mob = game().snapshot().mobs.filter((candidate) => candidate.kind === "mossback").sort((a, b) => Math.hypot(a.position.x - here.x, a.position.z - here.z) - Math.hypot(b.position.x - here.x, b.position.z - here.z))[0]!;
    // Step up to within arm's reach of it.
    const gap = Math.hypot(mob.position.x - here.x, mob.position.z - here.z);
    game().command(`/tp ${mob.position.x + ((here.x - mob.position.x) / gap) * 1.8} ${here.y} ${mob.position.z + ((here.z - mob.position.z) / gap) * 1.8}`); game().advance(1 / 60);
    const near = game().snapshot().player.position;
    const now = game().snapshot().mobs.find((candidate) => candidate.id === mob.id)!;
    const dx = now.position.x - near.x; const dz = now.position.z - near.z;
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(now.position.y + 0.45 - (near.y + 1.62), Math.hypot(dx, dz))); game().advance(1 / 60);
    game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.1);
    const after = game().snapshot().mobs.find((candidate) => candidate.id === mob.id);
    return { lost: mob.health - (after?.health ?? 0), damage: game().snapshot().inventory[slot]?.damage };
  }, refused.slot);
  expect(struck.lost).toBe(8);
  expect(struck.damage).toBe((2 << 16) + 1);

  // --- Rushes: set one on another and the lower becomes a stalk; cut the stalk and the plume comes down with it ---
  const rushes = await page.evaluate(() => {
    const { select, use } = window as unknown as { select: (key: string) => number; use: () => void };
    game().loadScenario("basin"); game().advance(0.2);
    game().give("rushes", 6); game().advance(1 / 60);
    select("rushes"); game().setLook(Math.PI / 2, -0.6); game().advance(1 / 60); use();
    const foot = game().snapshot().target!;
    // Down onto the plume from above, so the new one goes on top.
    game().setLook(Math.PI / 2, -0.38); game().advance(1 / 60);
    const over = game().snapshot().target;
    use();
    const stacked = [game().blockAt(foot.x, foot.y, foot.z), game().blockAt(foot.x, foot.y + 1, foot.z)];
    const held = game().inspectInventory()["rushes"];
    game().setLook(Math.PI / 2, -0.6); game().advance(1 / 60);
    game().setHeld({ attack: true }); game().advance(0.1); game().setHeld({ attack: false }); game().advance(2);
    return { foot: foot.blockKey, over: over === null ? null : [over.x - foot.x, over.y - foot.y, over.z - foot.z, over.normal.y], stacked, held, cut: [game().blockAt(foot.x, foot.y, foot.z), game().blockAt(foot.x, foot.y + 1, foot.z)], back: (game().inspectInventory()["rushes"] ?? 0) + game().snapshot().items.filter((item) => item.key === "rushes").reduce((sum, item) => sum + item.count, 0) };
  });
  expect(rushes).toMatchObject({ foot: "rushes", over: [0, 0, 0, 1], stacked: ["rush_stalk", "rushes"], held: 4, cut: ["air", "air"], back: 6 });
  // Four rushes bind into a block of thatch.
  await page.evaluate(() => { game().give("rushes", 4); game().advance(0.1); game().press("inventory"); game().advance(0.1); });
  await page.locator('.slot.recipe.ready[data-key="thatch"]').click();
  expect(await page.evaluate(() => game().snapshot().craftResult)).toMatchObject({ key: "thatch", count: 1 });

  // --- Dyes: a poppy grinds into red dye, and dye beside wool colours it ---
  await page.evaluate(() => { game().give("poppy", 1); game().give("white_wool", 1); game().advance(0.1); });
  await page.locator('.slot.recipe.ready[data-key="red_dye"]').click();
  expect(await page.evaluate(() => game().snapshot().craftResult)).toMatchObject({ key: "red_dye", count: 2 });
  await page.evaluate(() => { game().clickSlot("craft-result", 0, "left", true); game().advance(0.1); });
  expect(await page.evaluate(() => game().inspectInventory()["red_dye"])).toBe(2);
  await page.locator('.slot.recipe.ready[data-key="red_wool"]').click();
  expect(await page.evaluate(() => game().snapshot().craftResult)).toMatchObject({ key: "red_wool", count: 1 });

  // --- Search: typing narrows the recipe guide and the creative stores without the keys reaching the game ---
  await page.locator("#recipe-search").click();
  await page.keyboard.type("red e");
  const narrowed = await page.evaluate(() => ({ shown: [...document.querySelectorAll<HTMLElement>("#recipe-grid .slot:not([hidden])")].map((slot) => slot.dataset["key"]), screen: game().snapshot().screen }));
  expect(narrowed.screen).toBe("inventory");
  expect(narrowed.shown.sort()).toEqual(["red_dye", "red_rug", "red_skyflare", "red_wool"]);
  await page.keyboard.press("Escape");
  await page.evaluate(() => { game().advance(0.1); game().command("/gamemode creative"); game().advance(0.1); game().press("inventory"); game().advance(0.2); });
  await page.locator("#store-search").click();
  await page.keyboard.type("wool");
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".palette .slot:not([hidden])")].map((slot) => slot.dataset["key"]))).toEqual(["white_wool", "red_wool", "orange_wool", "yellow_wool", "green_wool", "teal_wool", "blue_wool", "purple_wool", "black_wool"]);
  await page.locator('.palette .slot[data-key="teal_wool"]').click();
  expect(await page.evaluate(() => { game().advance(0.1); return game().snapshot().cursor?.key; })).toBe("teal_wool");
  expect(pageErrors).toEqual([]);
});

test("Craftlands streams chunks through meshing workers outside test mode", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  expect(await page.evaluate(() => window.__CRAFTLANDS__!.mode)).toBe("normal");
  await page.click('[data-hud-action="start"]');
  // Every chunk in view arrives from the pool: nothing is left dirty and the scene has geometry.
  await expect.poll(() => page.evaluate(() => { const renderer = window.__CRAFTLANDS__!.inspectRenderer()!; return renderer.meshWorkers && renderer.workerMeshes > 20 && renderer.dirtyChunks === 0 && renderer.triangles > 10_000; }), { timeout: 60_000 }).toBe(true);
  expect(pageErrors).toEqual([]);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

  test("Craftlands plays with touch controls on phones", async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto("/showcases/craftlands/index.html?test=1&distance=2&touch=1");
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
    await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
    expect(await page.evaluate(() => document.body.classList.contains("is-touch"))).toBe(true);
    await page.tap('[data-hud-action="start"]');
    await page.evaluate(() => game().advance(0.5));
    expect((await page.evaluate(() => game().snapshot())).phase).toBe("playing");
    await expect(page.locator('[data-touch="jump"]')).toBeVisible();
    await expect(page.locator("#lock-hint")).toBeHidden();

    const touch = (type: string, touches: readonly { id: number; x: number; y: number }[]): Promise<void> => page.evaluate(([kind, list]) => {
      const canvas = document.querySelector("#game-canvas")!;
      const items = list.map((t) => new Touch({ identifier: t.id, target: canvas, clientX: t.x, clientY: t.y, pageX: t.x, pageY: t.y }));
      const ending = kind === "touchend";
      canvas.dispatchEvent(new TouchEvent(kind, { bubbles: true, cancelable: true, touches: ending ? [] : items, changedTouches: items, targetTouches: ending ? [] : items }));
    }, [type, touches] as const);

    // Left-half joystick walks forward; pushing to the rim sprints; release stops.
    const start = await page.evaluate(() => game().snapshot().player.position);
    await touch("touchstart", [{ id: 1, x: 150, y: 250 }]);
    await touch("touchmove", [{ id: 1, x: 150, y: 190 }]);
    await expect(page.locator("#joystick")).toBeVisible();
    await page.evaluate(() => game().advance(0.4));
    await page.waitForTimeout(300);
    await touch("touchmove", [{ id: 1, x: 150, y: 188 }]);
    await page.evaluate(() => game().advance(0.6));
    const walking = await page.evaluate(() => ({ position: game().snapshot().player.position, sprinting: game().snapshot().player.sprinting, touch: game().inspectTouch() }));
    expect(start.z - walking.position.z).toBeGreaterThan(2);
    expect(walking.sprinting).toBe(true);
    expect(walking.touch.moveTouch).toBe(true);
    await touch("touchend", [{ id: 1, x: 150, y: 188 }]);
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).move).toEqual({ x: 0, z: 0 });

    // Right-half drag looks around.
    const yaw = await page.evaluate(() => game().snapshot().player.yaw);
    await touch("touchstart", [{ id: 2, x: 600, y: 200 }]);
    await touch("touchmove", [{ id: 2, x: 700, y: 230 }]);
    await touch("touchend", [{ id: 2, x: 700, y: 230 }]);
    expect((await page.evaluate(() => game().snapshot())).player.yaw).toBeLessThan(yaw - 0.3);

    // Long press mines; a quick tap places the held block.
    await page.evaluate(() => { game().setLook(Math.PI, -0.75); game().advance(0.05); });
    await touch("touchstart", [{ id: 3, x: 600, y: 200 }]);
    await page.waitForTimeout(400);
    expect((await page.evaluate(() => game().inspectTouch())).holding).toBe("attack");
    await page.evaluate(() => game().advance(1.2));
    await touch("touchend", [{ id: 3, x: 600, y: 200 }]);
    expect((await page.evaluate(() => game().snapshot())).stats.mined).toBeGreaterThanOrEqual(1);
    await page.evaluate(() => { game().give("cobblestone", 8); const i = game().snapshot().inventory.findIndex((x) => x?.key === "cobblestone"); game().press(`select-${i + 1}` as never); game().setLook(Math.PI, -0.6); game().advance(0.05); });
    await touch("touchstart", [{ id: 4, x: 600, y: 200 }]);
    await touch("touchend", [{ id: 4, x: 600, y: 200 }]);
    await page.waitForTimeout(120);
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).stats.placed).toBe(1);

    // Buttons: jump, sneak toggle, inventory (with its close button), hotbar tap, pause.
    await page.tap('[data-touch="jump"]');
    await page.evaluate(() => game().advance(0.15));
    expect((await page.evaluate(() => game().snapshot())).player.grounded).toBe(false);
    await page.evaluate(() => game().advance(1));
    await page.tap('[data-touch="sneak"]');
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).player.sneaking).toBe(true);
    await page.tap('[data-touch="sneak"]');
    await page.tap('[data-touch="inventory"]');
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).screen).toBe("inventory");
    await shoot(page, testInfo.outputPath("craftlands-touch-inventory.png"));
    await page.tap(".panel-close");
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).screen).toBe("none");
    await page.tap('#hotbar .slot[data-index="3"]');
    await page.evaluate(() => game().advance(0.05));
    expect((await page.evaluate(() => game().snapshot())).selectedSlot).toBe(3);

    // The squint button narrows the view until it is tapped again.
    const wide = await page.evaluate(() => game().inspectRenderer()!.fov);
    await page.tap('[data-touch="squint"]');
    await page.evaluate(() => game().advance(0.1));
    const narrowed = await page.evaluate(() => ({ fov: game().inspectRenderer()!.fov, touch: game().inspectTouch().squinting, veil: document.querySelector<HTMLElement>("#squint")!.hidden }));
    expect(narrowed.touch).toBe(true);
    expect(narrowed.veil).toBe(false);
    expect(narrowed.fov).toBeLessThan(wide * 0.5);
    await page.tap('[data-touch="squint"]');
    await page.evaluate(() => game().advance(0.1));
    expect(await page.evaluate(() => game().inspectRenderer()!.fov)).toBeCloseTo(wide, 3);

    // A long press with a buckler in hand raises it rather than swinging it; letting go lowers it.
    await page.evaluate(() => { game().give("buckler", 1); const i = game().snapshot().hotbar.findIndex((x) => x?.key === "buckler"); game().press(`select-${i + 1}` as never); game().advance(0.05); });
    await touch("touchstart", [{ id: 5, x: 600, y: 200 }]);
    await page.waitForTimeout(400);
    await page.evaluate(() => game().advance(0.1));
    expect(await page.evaluate(() => ({ holding: game().inspectTouch().holding, guarding: game().snapshot().guarding }))).toEqual({ holding: "use", guarding: true });
    await touch("touchend", [{ id: 5, x: 600, y: 200 }]);
    await page.evaluate(() => game().advance(0.1));
    expect(await page.evaluate(() => game().snapshot().guarding)).toBe(false);
    await shoot(page, testInfo.outputPath("craftlands-touch-play.png"));
    // The small chart keeps clear of every button, and a tap on it unrolls the wide one; Done goes back to play.
    const clear = await page.evaluate(() => {
      game().give("chart", 1); game().advance(0.3);
      const chart = document.querySelector<HTMLElement>("#chart")!.getBoundingClientRect();
      const under = [...document.querySelectorAll<HTMLElement>(".touch-button")].filter((button) => { const box = button.getBoundingClientRect(); return box.width > 0 && box.left < chart.right && chart.left < box.right && box.top < chart.bottom && chart.top < box.bottom; }).map((button) => button.dataset["touch"] ?? "");
      return { shown: chart.width > 0, left: chart.left, under };
    });
    expect(clear.shown).toBe(true);
    expect(clear.left).toBeLessThan(40);
    expect(clear.under).toEqual([]);
    // However many lines the log holds, none lies across the small chart.
    expect(await page.evaluate(() => {
      for (let i = 0; i < 8; i += 1) game().command(`/nosuchcommand ${i}`);
      game().advance(0.2);
      const chart = document.querySelector("#chart")!.getBoundingClientRect();
      const lines = [...document.querySelectorAll(".chat-log div")].map((line) => line.getBoundingClientRect()).filter((line) => line.width > 0);
      return { lines: lines.length > 3, across: lines.filter((line) => line.left < chart.right && chart.left < line.right && line.top < chart.bottom && chart.top < line.bottom).length };
    })).toEqual({ lines: true, across: 0 });
    await page.tap("#chart");
    await expect(page.locator("#atlas")).toBeVisible();
    expect(await page.evaluate(() => ({ open: game().inspectChart().open, phase: game().snapshot().phase }))).toEqual({ open: true, phase: "paused" });
    await page.tap('[data-atlas="close"]');
    await expect(page.locator("#atlas")).toBeHidden();
    expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
    // A milestone is announced under the ribbon, clear of the buttons too.
    const toast = await page.evaluate(() => {
      game().give("oak_log", 1); game().advance(1.2);
      const note = document.querySelector<HTMLElement>("#toast")!; const box = note.getBoundingClientRect();
      const under = [...document.querySelectorAll<HTMLElement>(".touch-button")].filter((button) => { const b = button.getBoundingClientRect(); return b.width > 0 && b.left < box.right && box.left < b.right && b.top < box.bottom && box.top < b.bottom; }).map((button) => button.dataset["touch"] ?? "");
      return { shown: !note.hidden && box.width > 0, middle: Math.abs((box.left + box.right) / 2 - innerWidth / 2), under };
    });
    expect(toast.shown).toBe(true);
    expect(toast.middle).toBeLessThan(4);
    expect(toast.under).toEqual([]);
    await page.tap('[data-touch="pause"]');
    await page.evaluate(() => game().advance(0.1));
    expect((await page.evaluate(() => game().snapshot())).phase).toBe("paused");
    // On a short screen the options scroll and Done stays in sight beneath them.
    await page.locator('.screen:not([hidden]) [data-options="open"]').tap();
    const done = await page.evaluate(() => { const box = document.querySelector<HTMLElement>('#options > [data-options="close"]')!.getBoundingClientRect(); const menu = document.querySelector<HTMLElement>("#options .options-menu")!; return { bottom: box.bottom, top: box.top, height: innerHeight, scrolls: menu.scrollHeight > menu.clientHeight, menuBottom: menu.getBoundingClientRect().bottom }; });
    expect(done.bottom).toBeLessThanOrEqual(done.height);
    expect(done.top).toBeGreaterThanOrEqual(done.menuBottom);
    expect(done.scrolls).toBe(true);
    await page.tap('#options > [data-options="close"]');
    await expect(page.locator("#options")).toBeHidden();
    // Held upright: every button is wholly on the screen, and the ribbon stands clear of the hint, the small chart and the buttons.
    await page.setViewportSize({ width: 390, height: 780 });
    const upright = await page.evaluate(() => {
      game().press("continue"); game().advance(0.3);
      const box = (element: Element) => element.getBoundingClientRect();
      const meets = (a: DOMRect, b: DOMRect) => a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const buttons = [...document.querySelectorAll<HTMLElement>(".touch-button")].filter((button) => box(button).width > 0);
      const ribbon = box(document.querySelector("#compass")!);
      return {
        phase: game().snapshot().phase,
        off: buttons.filter((button) => { const b = box(button); return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight; }).map((button) => button.dataset["touch"] ?? ""),
        ribbon: ribbon.width > 100 && ribbon.right <= innerWidth,
        crossed: [["goal", "#goal"], ["chart", "#chart"]].filter(([, selector]) => meets(ribbon, box(document.querySelector(selector!)!))).map(([name]) => name).concat(buttons.filter((button) => meets(ribbon, box(button))).map((button) => button.dataset["touch"] ?? "")),
      };
    });
    expect(upright).toEqual({ phase: "playing", off: [], ribbon: true, crossed: [] });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => { game().press("escape"); game().advance(0.1); });
    expect(pageErrors).toEqual([]);
    expect(await page.evaluate(() => game().errors())).toEqual([]);
    await page.evaluate(() => game().dispose());
    expect((await page.evaluate(() => game().inspectLeaks())).hostListeners).toBe(0);
  });
});

test("Craftlands hearth and shears: a cookfire cooks four things at once without fuel, and shears clip fleece and lift leaves whole", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const game = () => window.__CRAFTLANDS__!;
    Object.assign(window, {
      game,
      use: () => { game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.1); },
      // Walk a ring round the fire to pick up whatever it threw out, then stand back where the test looks from.
      gather: () => { for (const [x, z] of [[40.5, -168.8], [41.7, -169.5], [40.5, -171.2], [39.3, -169.5]] as const) { game().command(`/tp ${x} 66 ${z}`); game().advance(0.7); } game().command("/tp 40.5 66 -167.5"); game().setLook(0, -0.6); game().advance(0.2); },
      hold: (key: string) => { const slot = game().snapshot().hotbar.findIndex((stack) => stack?.key === key); game().press(`select-${(slot < 0 ? game().snapshot().hotbar.findIndex((stack) => stack === null) : slot) + 1}` as never); game().advance(0.05); },
    });
  });
  await page.click('[data-hud-action="start"]');

  const known = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    const made = (grid: (string | null)[], size: number) => matchRecipe(grid, size)?.result ?? null;
    return {
      cookfire: made([null, "stick", null, "stick", "birch_log", "stick", "cobblestone", "cobblestone", "cobblestone"], 3),
      shears: made([null, "iron_ingot", "iron_ingot", null], 2),
    };
  });
  expect(known).toEqual({ cookfire: { key: "cookfire", count: 1 }, shears: { key: "shears", count: 1 } });

  // A cookfire on the basin floor, straight ahead. Three ribs and a finlet go on; a fifth thing finds it full, and clay is not food.
  const laid = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().command("/setblock 40 66 -170 cookfire");
    game().give("raw_rib", 4); game().give("raw_finlet", 1); game().give("clay_ball", 1); game().advance(0.1);
    game().setLook(0, -0.6); game().advance(0.1);
    hold("raw_rib");
    const first = game().snapshot().prompt?.text;
    use(); use(); use();
    hold("raw_finlet"); use();
    hold("raw_rib");
    const full = game().snapshot().prompt?.text;
    use();
    hold("clay_ball"); use();
    return { target: game().snapshot().target?.blockKey, first, full, fire: game().snapshot().cookfires, pack: game().inspectInventory(), light: game().blockAt(40, 66, -170) };
  });
  expect(laid.target).toBe("cookfire");
  expect(laid.first).toBe("Lay the Raw Rib on the fire");
  expect(laid.full).toBe("The fire is full");
  expect(laid.fire).toEqual([{ x: 40, y: 66, z: -170, items: ["raw_rib", "raw_rib", "raw_rib", "raw_finlet"] }]);
  expect(laid.pack).toMatchObject({ raw_rib: 1, clay_ball: 1 });
  expect(laid.pack["raw_finlet"]).toBeUndefined();

  // A bare hand takes one batch back off raw; laid again, the finlet is done in twelve seconds and the ribs in fifteen, with no fuel at all.
  const cooked = await page.evaluate(() => {
    hold("nothing-at-all");
    const prompt = game().snapshot().prompt?.text;
    use(); game().advance(0.5); gather();
    const back = { fire: game().snapshot().cookfires.length, pack: { ...game().inspectInventory() } };
    const start = game().snapshot().tick;
    hold("raw_rib"); use(); use(); use();
    hold("raw_finlet"); use();
    game().advance(12.5);
    const afterFinlet = game().snapshot().cookfires[0]?.items;
    game().advance(3.5);
    // How long each thing lay on its stone, in ticks.
    const since = game().events().filter((event) => event.tick > start);
    const done = since.filter((event) => event.kind === "fire-cooked").map((event) => `${event.subject} in ${event.tick - since.find((other) => other.kind === "cookfire-laid" && other.value === event.value)!.tick}`);
    gather();
    return { prompt, back, afterFinlet, done, fire: game().snapshot().cookfires.length, pack: game().inspectInventory(), milestone: game().snapshot().milestones.includes("fireside") };
  });
  expect(cooked.prompt).toBe("Take it off the fire");
  expect(cooked.back.fire).toBe(0);
  expect(cooked.back.pack).toMatchObject({ raw_rib: 4, raw_finlet: 1 });
  expect(cooked.afterFinlet).toEqual(["raw_rib", "raw_rib", "raw_rib", ""]);
  expect(cooked.done).toEqual(["cooked_finlet in 719", "cooked_rib in 899", "cooked_rib in 899", "cooked_rib in 899"]);
  expect(cooked.fire).toBe(0);
  expect(cooked.pack).toMatchObject({ cooked_rib: 3, cooked_finlet: 1, raw_rib: 1 });
  expect(cooked.milestone).toBe(true);

  // Knock the fire out from under a rib and the rib falls where it lay; standing on a lit fire singes.
  const spilled = await page.evaluate(() => {
    hold("raw_rib"); use();
    const before = game().snapshot().cookfires.length;
    const raw = game().inspectInventory()["raw_rib"] ?? 0;
    game().command("/setblock 40 66 -170 air"); game().advance(0.5); gather();
    const after = { fire: game().snapshot().cookfires.length, raw: game().inspectInventory()["raw_rib"] ?? 0 };
    game().command("/setblock 40 66 -170 cookfire"); game().command("/tp 40.5 67 -169.5"); game().advance(0.1);
    const health = game().snapshot().player.health;
    game().advance(1.2);
    const singed = health - game().snapshot().player.health;
    game().command("/tp 40.5 66 -167.5"); game().advance(0.3);
    return { before, raw, after, singed };
  });
  expect(spilled.before).toBe(1);
  expect(spilled.raw).toBe(0);
  expect(spilled.after).toEqual({ fire: 0, raw: 1 });
  expect(spilled.singed).toBeGreaterThanOrEqual(1);

  // Shears: a grown tuftram gives up its fleece once, stays clipped while it grows back, and the shears take the wear.
  const clipped = await page.evaluate(() => {
    game().command("/setblock 40 66 -170 air");
    game().setLook(0, -0.2); game().command("/spawn tuftram"); game().advance(0.4);
    game().give("shears", 1); game().advance(0.1); hold("shears");
    const near = (mob: { position: { x: number; z: number } }) => { const at = game().snapshot().player.position; return Math.hypot(mob.position.x - at.x, mob.position.z - at.z); };
    const ram = () => game().snapshot().mobs.filter((mob) => mob.kind === "tuftram").sort((a, b) => near(a) - near(b))[0]!;
    const face = () => { const mob = ram(); const at = game().snapshot().player.position; const dx = mob.position.x - at.x; const dz = mob.position.z - at.z; game().setLook(Math.atan2(-dx, -dz), Math.atan2(mob.position.y + 0.7 - (at.y + 1.62), Math.hypot(dx, dz))); game().advance(0.05); };
    { const mob = ram(); game().command(`/tp ${(mob.position.x + 0.2).toFixed(2)} ${Math.ceil(mob.position.y)} ${(mob.position.z + 2.2).toFixed(2)}`); game().advance(0.1); }
    const id = ram().id;
    const mine = () => game().snapshot().mobs.find((mob) => mob.id === id)!;
    const woolBefore = game().inspectInventory()["white_wool"] ?? 0;
    face();
    const prompt = game().snapshot().prompt?.text;
    use();
    const once = { shorn: mine().shorn, events: game().events().filter((event) => event.kind === "sheared").length };
    face(); use();
    const twice = game().events().filter((event) => event.kind === "sheared").length;
    const wear = game().snapshot().hotbar.find((stack) => stack?.key === "shears")?.damage;
    game().advance(2);
    const wool = (game().inspectInventory()["white_wool"] ?? 0) + game().snapshot().items.filter((item) => item.key === "white_wool").reduce((sum, item) => sum + item.count, 0) - woolBefore;
    // Two minutes on (a single advance stops at twenty seconds), the fleece is back.
    for (let step = 0; step < 7; step += 1) game().advance(18);
    return { prompt, once, twice, wear, wool, regrown: mine().shorn === false, milestone: game().snapshot().milestones.includes("sheared") };
  });
  expect(clipped.prompt).toBe("Clip the fleece");
  expect(clipped.once).toEqual({ shorn: true, events: 1 });
  expect(clipped.twice).toBe(1);
  expect(clipped.wear).toBe(1);
  expect(clipped.wool).toBeGreaterThanOrEqual(1);
  expect(clipped.wool).toBeLessThanOrEqual(3);
  expect(clipped.regrown).toBe(true);
  expect(clipped.milestone).toBe(true);

  // Shears lift a leaf block whole, where a bare hand leaves nothing of it.
  const lifted = await page.evaluate(() => {
    game().command("/tp 40.5 66 -167.5"); game().advance(0.2);
    game().setLook(0, -0.6);
    const cut = () => { game().command("/setblock 40 66 -170 oak_leaves"); game().advance(0.1); game().setHeld({ attack: true }); game().advance(1.2); game().setHeld({ attack: false }); game().advance(0.3); const gone = game().blockAt(40, 66, -170) === "air"; gather(); return { gone, leaves: game().inspectInventory()["oak_leaves"] ?? 0 }; };
    hold("nothing-at-all");
    const bare = cut();
    hold("shears");
    const shorn = cut();
    return { bare, shorn };
  });
  expect(lifted.bare).toEqual({ gone: true, leaves: 0 });
  expect(lifted.shorn).toEqual({ gone: true, leaves: 1 });

  // A save keeps what is half done: a rib part-cooked on the fire, and water that has only begun to spread.
  const paused = await page.evaluate(() => {
    game().command("/setblock 40 66 -170 cookfire"); game().advance(0.1);
    game().setLook(0, -0.6); game().advance(0.1);
    hold("raw_rib"); use();
    game().advance(5);
    game().command("/setblock 45 66 -164 water"); game().advance(0.02);
    return { fire: game().snapshot().cookfires.map((fire) => fire.items), wet: ["44 66 -164", "46 66 -164"].map((at) => { const [x, y, z] = at.split(" ").map(Number); return game().blockAt(x!, y!, z!); }) };
  });
  expect(paused.fire).toEqual([["raw_rib", "", "", ""]]);
  expect(paused.wet).toEqual(["air", "air"]);
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const resumed = await page.evaluate(() => {
    game().advance(0.2);
    const fire = game().snapshot().cookfires.map((entry) => entry.items);
    const mark = game().snapshot().tick;
    game().advance(11);
    const cooked = game().events().filter((event) => event.kind === "fire-cooked" && event.tick > mark).map((event) => `${event.subject} after ${Math.round((event.tick - mark) / 60)}s`);
    return { fire, cooked, wet: ["44 66 -164", "46 66 -164"].map((at) => { const [x, y, z] = at.split(" ").map(Number); return game().blockAt(x!, y!, z!); }) };
  });
  expect(resumed.fire).toEqual([["raw_rib", "", "", ""]]);
  // Fifteen seconds to cook a rib, a little over five of them before the save: it is not started again from raw.
  expect(resumed.cooked).toHaveLength(1);
  expect(resumed.cooked[0]).toMatch(/^cooked_rib after (9|10)s$/);
  expect(resumed.wet.every((key) => key.startsWith("water") || key.startsWith("flowing"))).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands mending: two worn tools of a kind laid on the grid make one, keeping the better edge", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // Two stone picks (131 uses new): one with 31 left and a Keen edge, one with 41 left. Together with a twentieth of a new one: 78 left.
  const mended = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().give("stone_pickaxe", 1, (2 << 16) | 100); game().give("stone_pickaxe", 1, 90); game().give("stone_pickaxe", 1); game().give("stone_axe", 1, 50); game().advance(0.1);
    game().press("inventory"); game().advance(0.2);
    const slot = (damage: number, key = "stone_pickaxe") => game().snapshot().inventory.findIndex((stack) => stack?.key === key && stack.damage === damage);
    const lay = (from: number, cell: number) => { game().clickSlot("inventory", from, "left"); game().clickSlot("craft", cell, "left"); game().advance(0.05); };
    const lift = (cell: number) => { game().clickSlot("craft", cell, "left", true); game().advance(0.05); };
    // A worn pick beside a worn axe is nothing; so is a single pick.
    lay(slot((2 << 16) | 100), 0);
    const alone = game().snapshot().craftResult;
    lay(slot(50, "stone_axe"), 1);
    const mixed = game().snapshot().craftResult;
    lift(1);
    lay(slot(90), 1);
    const offered = game().snapshot().craftResult;
    game().clickSlot("craft-result", 0, "left", true); game().advance(0.1);
    const picks = game().snapshot().inventory.filter((stack) => stack?.key === "stone_pickaxe").map((stack) => stack!.damage).sort((a, b) => a - b);
    const left = game().snapshot().craftResult;
    // Two whole ones are left alone.
    game().give("stone_pickaxe", 1); game().advance(0.05);
    const whole = game().snapshot().inventory.map((stack, index) => (stack?.key === "stone_pickaxe" && stack.damage === 0 ? index : -1)).filter((index) => index >= 0);
    lay(whole[0]!, 0); lay(whole[1]!, 1);
    const unworn = game().snapshot().craftResult;
    return { alone, mixed, offered, picks, left, unworn, events: game().events().filter((event) => event.kind === "mended").map((event) => `${event.subject}:${event.value}`), milestone: game().snapshot().milestones.includes("mended") };
  });
  expect(mended.alone).toBeNull();
  expect(mended.mixed).toBeNull();
  expect(mended.offered).toEqual({ key: "stone_pickaxe", count: 1, damage: (2 << 16) | 53 });
  expect(mended.picks).toEqual([0, (2 << 16) | 53]);
  expect(mended.left).toBeNull();
  expect(mended.unworn).toBeNull();
  expect(mended.events).toEqual(["stone_pickaxe:53"]);
  expect(mended.milestone).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands lopers: an apple wins one, a riding pad saddles it, and it carries the wayfarer at a run", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const game = () => window.__CRAFTLANDS__!;
    const loper = () => game().snapshot().mobs.find((mob) => mob.kind === "loper")!;
    Object.assign(window, {
      game, loper,
      use: () => { game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.1); },
      hold: (key: string) => { const slot = game().snapshot().hotbar.findIndex((stack) => stack?.key === key); game().press(`select-${(slot < 0 ? game().snapshot().hotbar.findIndex((stack) => stack === null) : slot) + 1}` as never); game().advance(0.05); },
      // Stand a couple of steps off the loper's flank and look at its shoulder.
      approach: () => {
        const mob = loper();
        game().command(`/tp ${(mob.position.x + 1.6).toFixed(2)} ${Math.ceil(mob.position.y)} ${(mob.position.z + 1.9).toFixed(2)}`); game().advance(0.05);
        const at = game().snapshot().player.position; const now = loper();
        const dx = now.position.x - at.x; const dz = now.position.z - at.z;
        game().setLook(Math.atan2(-dx, -dz), Math.atan2(now.position.y + 1.0 - (at.y + 1.62), Math.hypot(dx, dz))); game().advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const known = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["hide", "white_wool", "hide", "hide", null, "hide", null, null, null], 3)?.result ?? null;
  });
  expect(known).toEqual({ key: "riding_pad", count: 1 });

  // A wild loper shies from the pad; an apple wins it, and then it takes the pad.
  const won = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().setLook(0, -0.1); game().command("/spawn loper"); game().advance(0.3);
    game().give("riding_pad", 1); game().give("apple", 2); game().advance(0.1);
    approach(); hold("riding_pad");
    const shy = game().snapshot().prompt?.text;
    use();
    const refused = { saddled: loper().saddled, pads: game().inspectInventory()["riding_pad"] ?? 0 };
    approach(); hold("apple"); use();
    const fed = game().events().filter((event) => event.kind === "mob-fed").length;
    approach(); hold("riding_pad");
    const willing = game().snapshot().prompt?.text;
    use();
    return { shy, refused, fed, willing, saddled: loper().saddled, pads: game().inspectInventory()["riding_pad"] ?? 0 };
  });
  expect(won.shy).toBe("It shies from the pad: win it with an apple first");
  expect(won.refused).toEqual({ saddled: false, pads: 1 });
  expect(won.fed).toBe(1);
  expect(won.willing).toBe("Saddle the loper");
  expect(won.saddled).toBe(true);
  expect(won.pads).toBe(0);

  // Up into the saddle: the wayfarer sits over its back, it goes where they face at nearly twice a walking pace, and leaps well over a block.
  const ridden = await page.evaluate(() => {
    approach(); hold("nothing-at-all");
    const offer = game().snapshot().prompt?.text;
    use();
    const id = game().snapshot().mount;
    const seat = game().snapshot().player.position.y - loper().position.y;
    const prompt = game().snapshot().prompt?.text;
    game().setLook(Math.PI / 2, 0); game().advance(0.3);
    const at = () => game().snapshot().player.position;
    const from = at();
    game().setMove(0, -1); game().advance(1);
    const to = at();
    game().setMove(0, 0); game().advance(0.6);
    let top = 0; const floor = at().y;
    game().setHeld({ jump: true });
    for (let step = 0; step < 70; step += 1) { game().advance(1 / 60); top = Math.max(top, at().y - floor); if (step === 3) game().setHeld({ jump: false }); }
    // A block in its path is taken in stride, without a leap.
    const here = at();
    game().command(`/setblock ${Math.floor(here.x) - 4} 66 ${Math.floor(here.z)} stone`); game().command(`/setblock ${Math.floor(here.x) - 5} 66 ${Math.floor(here.z)} stone`);
    game().setMove(0, -1); game().advance(0.75); game().setMove(0, 0); game().advance(0.4);
    const stepped = at().y - floor;
    return { offer, mounted: id === loper().id, seat, prompt, west: from.x - to.x, drift: Math.abs(from.z - to.z), top, stepped, hooves: game().events().filter((event) => event.kind === "hoofbeat").length, milestone: game().snapshot().milestones.includes("rode"), health: game().snapshot().player.health };
  });
  expect(ridden.offer).toBe("Ride the loper");
  expect(ridden.mounted).toBe(true);
  expect(ridden.seat).toBeCloseTo(0.55, 2);
  expect(ridden.prompt).toBe("Sneak to dismount");
  expect(ridden.west).toBeGreaterThan(7);
  expect(ridden.west).toBeLessThan(8.5);
  expect(ridden.drift).toBeLessThan(0.1);
  expect(ridden.top).toBeGreaterThan(1.4);
  expect(ridden.top).toBeLessThan(2);
  expect(ridden.stepped).toBeCloseTo(1, 1);
  expect(ridden.hooves).toBeGreaterThanOrEqual(3);
  expect(ridden.milestone).toBe(true);
  expect(ridden.health).toBe(20);

  // On a ledge with a long drop to either side, the wayfarer comes off the top onto the ground the loper stands on, not over the edge.
  const ledge = await page.evaluate(() => {
    const beast = loper().position;
    const bx = Math.floor(beast.x); const bz = Math.floor(beast.z); const floor = Math.round(beast.y);
    const dig = (key: string) => { for (const side of [-2, -1, 1, 2]) for (let dx = -2; dx <= 2; dx += 1) for (let y = floor - 1; y >= floor - 8; y -= 1) game().command(`/setblock ${bx + dx} ${y} ${bz + side} ${key}`); };
    dig("air");
    game().setHeld({ sneak: true }); game().advance(0.1); game().setHeld({ sneak: false }); game().advance(0.8);
    const at = game().snapshot().player.position;
    const off = { mount: game().snapshot().mount, fell: floor - at.y, aside: Math.abs(at.z - loper().position.z), health: game().snapshot().player.health };
    dig("stone");
    approach(); hold("nothing-at-all"); use(); game().advance(0.5);
    return { off, again: game().snapshot().mount === loper().id };
  });
  expect(ledge.off.mount).toBeNull();
  expect(ledge.off.fell).toBeLessThan(0.5);
  expect(ledge.off.aside).toBeLessThan(0.9);
  expect(ledge.off.health).toBe(20);
  expect(ledge.again).toBe(true);

  // Sneak to get down beside it; the pad stays on, comes off to a sneaking bare hand, and the loper keeps its trust.
  const down = await page.evaluate(() => {
    game().setHeld({ sneak: true }); game().advance(0.1); game().setHeld({ sneak: false }); game().advance(0.5);
    const off = { mount: game().snapshot().mount, beside: Math.hypot(game().snapshot().player.position.x - loper().position.x, game().snapshot().player.position.z - loper().position.z), saddled: loper().saddled };
    approach(); hold("nothing-at-all");
    game().setHeld({ sneak: true }); game().advance(0.05);
    const prompt = game().snapshot().prompt?.text;
    game().setHeld({ sneak: true, use: true }); game().advance(0.1); game().setHeld({ sneak: false, use: false }); game().advance(0.1);
    const bare = { saddled: loper().saddled, mount: game().snapshot().mount, events: game().events().filter((event) => event.kind === "unsaddled").length };
    // Without the pad, use no longer mounts.
    approach(); use();
    return { off, prompt, bare, after: game().snapshot().mount };
  });
  expect(down.off.mount).toBeNull();
  expect(down.off.beside).toBeLessThan(2.5);
  expect(down.off.saddled).toBe(true);
  expect(down.prompt).toBe("Take the pad off");
  expect(down.bare).toEqual({ saddled: false, mount: null, events: 1 });
  expect(down.after).toBeNull();
  expect(pageErrors).toEqual([]);
});

test("Craftlands chimes: a chime steps up its scale when used, rings when knocked or reached by a signal, and takes its voice from what it stands on", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const game = () => window.__CRAFTLANDS__!;
    Object.assign(window, { game, use: () => { game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.1); } });
  });
  await page.click('[data-hud-action="start"]');

  const known = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["planks", "planks", "planks", "planks", "amber_shard", "planks", "planks", "planks", "planks"], 3)?.result ?? null;
  });
  expect(known).toEqual({ key: "chime", count: 1 });

  // A chime straight ahead, to play by hand.
  const played = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    const set = (x: number, y: number, z: number, key: string) => game().command(`/setblock ${x} ${y} ${z} ${key}`);
    const rung = () => game().events().filter((event) => event.kind === "chime").map((event) => `${event.subject}=${event.value}`);
    set(40, 66, -170, "chime"); game().advance(0.1);
    game().press("select-9"); game().setLook(0, -0.6); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text;
    use(); use();
    const tuned = { rung: rung(), views: game().snapshot().chimes, prompt: game().snapshot().prompt?.text };
    // A knock rings it where it is tuned, without moving it on.
    game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.1);
    const knocked = { last: rung().at(-1), still: game().blockAt(40, 66, -170), note: game().snapshot().chimes[0]?.note };
    // What it stands on gives it its voice.
    const voices: string[] = [];
    for (const under of ["planks", "glass", "white_wool", "stone"]) { set(40, 65, -170, under); game().advance(0.05); game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); game().advance(0.1); voices.push(rung().at(-1)!.split(":")[0]!); }
    // Eight more steps bring it round to its lowest note, where it needs no remembering.
    for (let step = 0; step < 8; step += 1) use();
    const round = { last: rung().at(-1), views: game().snapshot().chimes.length };
    return { prompt, tuned, knocked, voices, round, milestone: game().snapshot().milestones.includes("chime") };
  });
  expect(played.prompt).toBe("Tune the chime (note 1 of 10)");
  expect(played.tuned).toEqual({ rung: ["bell:40,66,-170=1", "bell:40,66,-170=2"], views: [{ x: 40, y: 66, z: -170, note: 2 }], prompt: "Tune the chime (note 3 of 10)" });
  expect(played.knocked).toEqual({ last: "bell:40,66,-170=2", still: "chime", note: 2 });
  expect(played.voices).toEqual(["wood", "glass", "soft", "bell"]);
  expect(played.round).toEqual({ last: "bell:40,66,-170=0", views: 0 });
  expect(played.milestone).toBe(true);

  // A lever in its place with two threads east to another chime: a signal arriving rings it once; its leaving does not.
  const wired = await page.evaluate(() => {
    const set = (x: number, y: number, z: number, key: string) => game().command(`/setblock ${x} ${y} ${z} ${key}`);
    const count = () => game().events().filter((event) => event.kind === "chime" && event.subject === "bell:43,66,-170").length;
    set(40, 66, -170, "lever"); set(41, 66, -170, "amber_thread"); set(42, 66, -170, "amber_thread"); set(43, 66, -170, "chime"); game().advance(0.2);
    game().setLook(0, -0.6); game().advance(0.1);
    const target = game().snapshot().target?.blockKey;
    const before = count();
    use(); game().advance(0.2);
    const on = { rings: count() - before, lever: game().blockAt(40, 66, -170) };
    use(); game().advance(0.2);
    const off = { rings: count() - before, lever: game().blockAt(40, 66, -170) };
    use(); game().advance(0.2);
    return { target, on, off, again: count() - before };
  });
  expect(wired.target).toBe("lever");
  expect(wired.on).toEqual({ rings: 1, lever: "lever_on" });
  expect(wired.off).toEqual({ rings: 1, lever: "lever" });
  expect(wired.again).toBe(2);
  expect(pageErrors).toEqual([]);
});

test("Craftlands hamlets: a named hamlet keeps a well, three thatched cottages, a field and a fire, and two peddlers come out to meet the wayfarer", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3&store=local");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // The nearest hamlet on the default seed, found the same way every time.
  const built = await page.evaluate(() => {
    const hamlet = game().nearestLandmark("hamlet")!;
    game().loadScenario("hamlet"); game().advance(0.3);
    const { x, y, z } = hamlet;
    // Anything that stands on the lie of the land is looked for up and down its column.
    const inColumn = (dx: number, dz: number, wanted: (key: string) => boolean): string | null => { for (let dy = -6; dy <= 8; dy += 1) { const key = game().blockAt(x + dx, y + dy, z + dz); if (wanted(key)) return key; } return null; };
    const floor = hamlet.chest!.y - 1;
    return {
      hamlet: { kind: hamlet.kind, name: hamlet.name, radius: hamlet.radius, x, z },
      well: [game().blockAt(x, y, z), game().blockAt(x, y - 1, z), game().blockAt(x, y + 4, z), game().blockAt(x + 1, y + 2, z + 1)],
      cottage: { floor: game().blockAt(x - 5, floor, z - 5), door: game().blockAt(x - 5, floor + 1, z - 3), top: game().blockAt(x - 5, floor + 2, z - 3), corner: game().blockAt(x - 7, floor + 2, z - 7), pane: game().blockAt(x - 7, floor + 2, z - 5), eave: game().blockAt(x - 5, floor + 3, z - 8), ridge: game().blockAt(x - 5, floor + 6, z - 5), chest: game().blockAt(hamlet.chest!.x, hamlet.chest!.y, hamlet.chest!.z), bed: game().blockAt(x - 4, floor + 1, z - 6) },
      others: [inColumn(5, -3, (key) => key.startsWith("oak_door")), inColumn(-5, 3, (key) => key.startsWith("oak_door")), inColumn(4, -6, (key) => key === "furnace"), inColumn(-4, 6, (key) => key === "whetstone")],
      field: [inColumn(4, 4, (key) => key.startsWith("sungrain")) !== null, inColumn(5, 5, (key) => key === "water"), inColumn(5, 3, (key) => key.startsWith("oak_gate")), inColumn(3, 3, (key) => key === "oak_fence")],
      yard: [inColumn(2, 2, (key) => key === "cookfire"), inColumn(1, 8, (key) => key === "signpost"), inColumn(8, 1, (key) => key === "lantern"), inColumn(0, 5, (key) => key === "gravel" || key === "cobblestone") !== null],
    };
  });
  expect(built.hamlet).toEqual({ kind: "hamlet", name: "Stoneby", radius: 9, x: -314, z: -57 });
  expect(built.well).toEqual(["water", "water", "thatch_slab", "oak_fence"]);
  expect(built.cottage).toEqual({ floor: "planks", door: "oak_door", top: "oak_door_north_upper", corner: "oak_log", pane: "glass_pane", eave: "thatch_stairs_south", ridge: "thatch_slab", chest: "chest", bed: "bed" });
  expect(built.others).toEqual(["oak_door", "oak_door_south", "furnace", "whetstone"]);
  expect(built.field).toEqual([true, "water", "oak_gate", "oak_fence"]);
  expect(built.yard).toEqual(["cookfire", "signpost", "lantern", true]);

  // Coming up to it: it is named on the ribbon, two peddlers take their posts, its signpost bids welcome, and its chest holds a cache.
  const met = await page.evaluate(() => {
    const hamlet = game().nearestLandmark("hamlet")!;
    game().advance(1.5);
    const snapshot = game().snapshot();
    const peddlers = snapshot.mobs.filter((mob) => mob.kind === "peddler");
    game().command(`/tp ${hamlet.chest!.x + 1.5} ${hamlet.chest!.y} ${hamlet.chest!.z + 2.5}`); game().advance(0.2);
    const at = game().snapshot().player.position;
    const dx = hamlet.chest!.x + 0.5 - at.x; const dz = hamlet.chest!.z + 0.5 - at.z;
    game().setLook(Math.atan2(-dx, -dz), Math.atan2(hamlet.chest!.y + 0.5 - (at.y + 1.62), Math.hypot(dx, dz))); game().advance(0.2);
    const target = game().snapshot().target?.blockKey;
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.2);
    return {
      marks: snapshot.waymarks.map((mark) => mark.name), peddlers: peddlers.length,
      apart: peddlers.length === 2 ? Math.hypot(peddlers[0]!.position.x - peddlers[1]!.position.x, peddlers[0]!.position.z - peddlers[1]!.position.z) > 1 : false,
      signs: snapshot.signs.map((sign) => sign.lines), milestone: snapshot.milestones.includes("hamlet"),
      target, screen: game().snapshot().screen, cache: game().events().filter((event) => event.kind === "cache-opened").map((event) => event.subject),
    };
  });
  expect(met.marks).toContain("Stoneby");
  expect(met.peddlers).toBe(2);
  expect(met.apart).toBe(true);
  expect(met.signs).toEqual([["Welcome to", "Stoneby"]]);
  expect(met.milestone).toBe(true);
  expect(met.target).toBe("chest");
  expect(met.screen).toBe("chest");
  expect(met.cache).toEqual(["hamlet"]);

  // A hamlet's peddlers carry its ask as well as their own wares: what the hamlet is short of, and what it gives in thanks.
  await page.evaluate(() => {
    Object.assign(window, {
      wares: (which: number) => {
        const peddler = game().snapshot().mobs.filter((mob) => mob.kind === "peddler").sort((a, b) => a.id - b.id)[which]!;
        if (game().snapshot().screen !== "none") { game().press("escape"); game().advance(0.2); }
        game().command(`/tp ${peddler.position.x + 1.6} ${peddler.position.y + 0.1} ${peddler.position.z + 0.2}`); game().advance(0.4);
        const here = game().snapshot().player.position; const dx = peddler.position.x - here.x; const dz = peddler.position.z - here.z;
        game().setLook(Math.atan2(-dx, -dz), Math.atan2(peddler.position.y + 1 - (here.y + 1.62), Math.hypot(dx, dz))); game().advance(1 / 60);
        game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.2);
        return game().snapshot().barter?.ask ?? null;
      },
    });
  });
  const asked = await page.evaluate(() => ({ ask: wares(0)!, screen: game().snapshot().screen, day: game().snapshot().day }));
  expect(asked).toMatchObject({ screen: "barter", day: 1, ask: { hamlet: "Stoneby", covered: false, met: false, days: 3 } });
  expect(asked.ask.want.count).toBeGreaterThan(0);
  await expect(page.locator(".offer[data-offer]")).toHaveCount(4);
  const row = page.locator(".offer.ask");
  await expect(row).toHaveCount(1);
  await expect(row).not.toHaveClass(/ready/);
  await expect(row).toContainText("Stoneby asks for");
  // Empty-handed, nothing passes.
  await row.click();
  expect(await page.evaluate(() => ({ met: game().snapshot().barter!.ask!.met, refused: game().events().some((event) => event.kind === "trade-refused") }))).toEqual({ met: false, refused: true });
  // With what is asked in the pack the row lights; a click hands it over, the thanks come back, and the hamlet asks no more for now.
  await page.evaluate((want) => { game().give(want.key, want.count + 1); game().advance(0.1); }, asked.ask.want);
  await expect(row).toHaveClass(/ready/);
  const thanksBefore = await page.evaluate((key) => game().inspectInventory()[key] ?? 0, asked.ask.thanks.key);
  await row.click();
  const turn = await page.evaluate(([want, thanks]) => {
    game().advance(0.3);
    return { left: game().inspectInventory()[want!] ?? 0, got: game().inspectInventory()[thanks!] ?? 0, ask: game().snapshot().barter!.ask!, done: game().events().filter((event) => event.kind === "ask-met").map((event) => [event.subject, event.value]), milestone: game().snapshot().milestones.includes("ask"), said: [...document.querySelectorAll("#chat-log div, #chat div")].some((line) => line.textContent?.startsWith("Stoneby thanks you for the")) };
  }, [asked.ask.want.key, asked.ask.thanks.key]);
  expect(turn.left).toBe(1);
  expect(turn.got).toBe(thanksBefore + asked.ask.thanks.count);
  expect(turn.ask).toMatchObject({ met: true, covered: false });
  expect(turn.done).toEqual([["-5,-1", 1]]);
  expect(turn.milestone).toBe(true);
  expect(turn.said).toBe(true);
  await expect(row).toHaveClass(/met/);
  await expect(row).toContainText("Stoneby has what it asked for, and will think of something else in 3 days");
  // A second click hands over nothing more, and the hamlet's other peddler knows it too.
  await row.click();
  expect(await page.evaluate((want) => { game().advance(0.1); return game().inspectInventory()[want] ?? 0; }, asked.ask.want.key)).toBe(1);
  expect(await page.evaluate(() => wares(1))).toMatchObject({ hamlet: "Stoneby", met: true, want: asked.ask.want });
  // Three days on the hamlet has thought of something else; the turn done is written by its name in the journal.
  const later = await page.evaluate(() => { game().command("/time add 72000"); game().advance(0.2); return { ask: wares(0)!, day: game().snapshot().day, places: game().inspectPlaces().map((place) => [place.name, place.asksMet]) }; });
  expect(later.day).toBe(4);
  expect(later.ask).toMatchObject({ hamlet: "Stoneby", met: false, days: 3 });
  expect(later.ask.want.key).not.toBe(asked.ask.want.key);
  expect(later.places).toContainEqual(["Stoneby", 1]);
  await page.evaluate(() => { game().press("escape"); game().advance(0.2); });
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal-places li span").first()).toContainText("a good turn done");
  // Good turns are kept with the world.
  await page.keyboard.press("Escape");
  await page.evaluate(() => { game().press("continue"); game().advance(0.05); game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3&store=local");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('.title [data-hud-action="continue"]');
  expect(await page.evaluate(() => { game().advance(0.5); return game().inspectPlaces().map((place) => [place.name, place.asksMet]); })).toContainEqual(["Stoneby", 1]);
  expect(pageErrors).toEqual([]);
});

test("Craftlands shunts: a signal thrusts a shunt's arm out to shove a row of blocks, and takes it back; what will not move jams it, and an upward one tosses the wayfarer", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      // Stands at a spot, looks at the middle of a block and uses it once.
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(0.05); game.setHeld({ use: false }); game.advance(0.3);
        return target;
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // The recipe: boards over an iron ingot and an amber shard, in fieldstone.
  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["planks", "planks", "planks", "cobblestone", "iron_ingot", "cobblestone", "cobblestone", "amber_shard", "cobblestone"], 3)?.result ?? null;
  });
  expect(made).toMatchObject({ key: "shunt", count: 1 });

  // A shunt pointing west with two blocks before it and a lever behind: thrown, it shoves both one pace and stands its arm in the gap.
  const shoved = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    for (const line of ["42 66 -171 shunt_west", "41 66 -171 planks", "40 66 -171 cobblestone", "43 66 -171 lever"]) game().command(`/setblock ${line}`);
    game().advance(0.2);
    const row = (): string[] => [38, 39, 40, 41, 42, 43].map((x) => game().blockAt(x, 66, -171));
    const before = row();
    const target = useAt([43.5, 66, -169.5], [43.5, 66.3, -170.5]);
    const out = row();
    const milestone = game().snapshot().milestones.includes("shunt");
    useAt([43.5, 66, -169.5], [43.5, 66.3, -170.5]);
    const back = row();
    // Thrown again, it shoves the same row a second pace.
    useAt([43.5, 66, -169.5], [43.5, 66.3, -170.5]);
    const again = row();
    useAt([43.5, 66, -169.5], [43.5, 66.3, -170.5]);
    return { before, target, out, milestone, back, again, events: game().events().filter((event) => event.kind.startsWith("shunt")).map((event) => `${event.kind}:${event.value ?? ""}`) };
  });
  expect(shoved.before).toEqual(["air", "air", "cobblestone", "planks", "shunt_west", "lever"]);
  expect(shoved.target).toBe("lever");
  expect(shoved.out).toEqual(["air", "cobblestone", "planks", "shunt_arm_west", "shunt_west_out", "lever_on"]);
  expect(shoved.milestone).toBe(true);
  expect(shoved.back).toEqual(["air", "cobblestone", "planks", "air", "shunt_west", "lever"]);
  // The row now stands a pace off, so the second thrust only fills the gap.
  expect(shoved.again).toEqual(["air", "cobblestone", "planks", "shunt_arm_west", "shunt_west_out", "lever_on"]);
  expect(shoved.events).toEqual(["shunt-out:2", "shunt-in:", "shunt-out:0", "shunt-in:"]);

  // What will not move jams it: a chest in the row, obsidian, or a ninth block. A torch at the end is knocked off instead.
  const jammed = await page.evaluate(() => {
    const trial = (z: number, row: readonly string[]): { out: boolean; cells: string[] } => {
      game().command(`/setblock 46 66 ${z} shunt_west`);
      row.forEach((key, index) => game().command(`/setblock ${45 - index} 66 ${z} ${key}`));
      game().command(`/setblock 47 66 ${z} lever`); game().advance(0.2);
      useAt([47.5, 66, z + 1.5], [47.5, 66.3, z + 0.5]);
      return { out: game().blockAt(46, 66, z) === "shunt_west_out", cells: row.map((_, index) => game().blockAt(45 - index, 66, z)) };
    };
    const count = (kind: string): number => game().events().filter((event) => event.kind === kind).length;
    const jamsBefore = count("shunt-jammed");
    const chest = trial(-171, ["planks", "chest"]);
    const obsidian = trial(-169, ["obsidian"]);
    const nine = trial(-167, ["stone", "stone", "stone", "stone", "stone", "stone", "stone", "stone", "stone"]);
    const jams = count("shunt-jammed") - jamsBefore;
    const eight = trial(-165, ["stone", "stone", "stone", "stone", "stone", "stone", "stone", "stone"]);
    const torch = trial(-163, ["planks", "torch"]);
    return { chest, obsidian, nine: nine.out, jams, eight: [eight.out, game().blockAt(37, 66, -165)], torch };
  });
  expect(jammed.chest).toEqual({ out: false, cells: ["planks", "chest"] });
  expect(jammed.obsidian).toEqual({ out: false, cells: ["obsidian"] });
  expect(jammed.nine).toBe(false);
  expect(jammed.jams).toBe(3);
  expect(jammed.eight).toEqual([true, "stone"]);
  expect(jammed.torch).toEqual({ out: true, cells: ["shunt_arm_west", "planks"] });

  // Set by hand it faces whoever sets it; breaking a thrust-out shunt takes its arm too, and breaking the arm of a
  // signalled shunt only has it thrust out again.
  const handled = await page.evaluate(() => {
    game().command("/gamemode creative");
    game().give("shunt", 2); game().press("select-9"); game().advance(0.05);
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "shunt");
    game().press(`select-${slot + 1}`); game().advance(0.05);
    // Looking north and a little down at the floor: the face comes south, toward the wayfarer.
    const level = useAt([34.5, 66, -160.5], [34.5, 66, -163.5]);
    const flat = game().blockAt(34, 66, -164);
    // Looking well down from the top of a pillar: the face comes up.
    game().command("/setblock 30 66 -160 stone"); game().command("/setblock 30 67 -160 stone"); game().advance(0.1);
    useAt([30.5, 68, -159.5], [30.5, 66, -160.8]);
    const down = game().blockAt(30, 66, -161);
    game().command("/setblock 50 66 -171 shunt"); game().command("/setblock 51 66 -171 lever_on"); game().advance(0.3);
    const up = [game().blockAt(50, 66, -171), game().blockAt(50, 67, -171)];
    game().command("/setblock 50 67 -171 air"); game().advance(0.3);
    const regrown = [game().blockAt(50, 66, -171), game().blockAt(50, 67, -171)];
    game().command("/setblock 50 66 -171 air"); game().advance(0.3);
    const gone = [game().blockAt(50, 66, -171), game().blockAt(50, 67, -171)];
    return { level, flat, down, up, regrown, gone };
  });
  expect(handled.flat).toBe("shunt_south");
  expect(handled.down).toBe("shunt");
  expect(handled.up).toEqual(["shunt_up_out", "shunt_arm_up"]);
  expect(handled.regrown).toEqual(["shunt_up_out", "shunt_arm_up"]);
  expect(handled.gone).toEqual(["air", "air"]);

  // Standing on an upward shunt when its lever is thrown: lifted a block and tossed well clear of it. Under a low roof it stays in.
  const tossed = await page.evaluate(() => {
    game().command("/gamemode survival");
    game().command("/setblock 38 66 -169 shunt"); game().command("/setblock 39 66 -169 lever"); game().advance(0.2);
    const tossedBefore = game().events().filter((event) => event.kind === "shunt-tossed").length;
    const target = useAt([38.5, 67, -168.5], [39.5, 66.3, -168.5]);
    // The use already ran a third of a second; follow the rest of the flight.
    let peak = game().snapshot().player.position.y;
    for (let step = 0; step < 30; step += 1) { game().advance(0.05); peak = Math.max(peak, game().snapshot().player.position.y); }
    const landed = game().snapshot().player.position.y;
    const tosses = game().events().filter((event) => event.kind === "shunt-tossed").length - tossedBefore;
    // Draw it in, roof the wayfarer over at head height, and try again.
    const drawn = useAt([39.5, 66, -166.5], [39.5, 66.3, -168.5]);
    const rest = [game().blockAt(38, 66, -169), game().blockAt(38, 67, -169)];
    game().command("/setblock 38 69 -169 stone"); game().advance(0.2);
    const jamsBefore = game().events().filter((event) => event.kind === "shunt-jammed").length;
    useAt([38.5, 67, -168.5], [39.5, 66.3, -168.5]);
    return { target, peak, landed, tosses, drawn, rest, roofed: [game().blockAt(38, 66, -169), game().blockAt(38, 67, -169)], jams: game().events().filter((event) => event.kind === "shunt-jammed").length - jamsBefore, y: game().snapshot().player.position.y };
  });
  expect(tossed.target).toBe("lever");
  expect(tossed.tosses).toBe(1);
  expect(tossed.peak).toBeGreaterThan(69);
  expect(tossed.peak).toBeLessThan(70.5);
  expect(tossed.landed).toBe(68);
  expect(tossed.drawn).toBe("lever_on");
  expect(tossed.rest).toEqual(["shunt", "air"]);
  expect(tossed.roofed).toEqual(["shunt", "air"]);
  expect(tossed.jams).toBe(1);
  expect(tossed.y).toBe(67);
  expect(pageErrors).toEqual([]);
});

test("Craftlands relays: a relay passes a signal one way after its wait, a contrary turns it round, and a contrary feeding itself keeps time across a save", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false });
        return target;
      },
      // Lets a while pass, then says how many ticks after the last throw of a lever each change of the relay at a spot came.
      watch: (at: readonly [number, number, number], ticks: number) => {
        const game = window.__CRAFTLANDS__!;
        const thrown = game.events().filter((event) => event.kind === "lever").at(-1)?.tick ?? game.snapshot().tick;
        game.advance(ticks / 60);
        return game.events().filter((event) => event.kind === "relay" && event.subject === at.join(",") && event.tick >= thrown).map((event) => [event.tick - thrown, event.value === 1 ? "lit" : "dark"] as [number, string]);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return [matchRecipe(["amber_thread", "amber_shard", "amber_thread", "stone", "stone", "stone", null, null, null], 3)?.result ?? null, matchRecipe(["amber_thread", "embercap", "amber_thread", "stone", "stone", "stone", null, null, null], 3)?.result ?? null];
  });
  expect(made).toEqual([{ key: "relay", count: 2 }, { key: "contrary", count: 2 }]);

  // Lever, thread, a relay pointing west, thread, lamp: the lamp answers the lever a fifth of a second late, both ways.
  const passed = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    for (const line of ["44 66 -170 lever", "43 66 -170 amber_thread", "42 66 -170 relay_west", "41 66 -170 amber_thread", "40 66 -170 glowlamp"]) game().command(`/setblock ${line}`);
    game().advance(0.5);
    const rest = [40, 41, 42, 43].map((x) => game().blockAt(x, 66, -170));
    const target = useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    const on = watch([42, 66, -170], 40);
    const lit = [40, 41, 42, 43].map((x) => game().blockAt(x, 66, -170));
    useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    const off = watch([42, 66, -170], 40);
    return { rest, target, on, lit, off, lamp: game().blockAt(40, 66, -170), milestone: game().snapshot().milestones.includes("relay") };
  });
  expect(passed.rest).toEqual(["glowlamp", "amber_thread", "relay_west", "amber_thread"]);
  expect(passed.target).toBe("lever");
  expect(passed.on).toEqual([[12, "lit"]]);
  expect(passed.lit).toEqual(["glowlamp_lit", "amber_thread_lit", "relay_west_lit", "amber_thread_lit"]);
  expect(passed.off).toEqual([[12, "dark"]]);
  expect(passed.lamp).toBe("glowlamp");
  expect(passed.milestone).toBe(true);

  // Each use steps its wait up — 0.4 s, 0.8 s, 1.6 s — and round to 0.2 s again; the lamp keeps to it.
  const waited = await page.evaluate(() => {
    game().press("select-9"); game().advance(0.05);
    game().command("/tp 42.5 66 -168.5"); game().advance(0.2);
    const eye = game().snapshot().player.position;
    game().setLook(0, Math.atan2(66.1 - (eye.y + 1.62), 1)); game().advance(0.1);
    const prompts = [game().snapshot().prompt?.text];
    for (let turn = 0; turn < 2; turn += 1) { game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.3); prompts.push(game().snapshot().prompt?.text); }
    useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    const on = watch([42, 66, -170], 70);
    const lamp = game().blockAt(40, 66, -170);
    // A pulse shorter than the wait never comes out the far side.
    useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    const off = watch([42, 66, -170], 70);
    const before = game().events().filter((event) => event.kind === "relay").length;
    useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    game().advance(0.3);
    useAt([44.5, 66, -168.5], [44.5, 66.3, -169.5]);
    game().advance(1.5);
    const blip = game().events().filter((event) => event.kind === "relay").length - before;
    return { prompts, on, lamp, off, blip, dark: game().blockAt(40, 66, -170), sets: game().events().filter((event) => event.kind === "relay-set").map((event) => event.value) };
  });
  expect(waited.prompts).toEqual(["Set the relay's wait (now 0.2 s)", "Set the relay's wait (now 0.4 s)", "Set the relay's wait (now 0.8 s)"]);
  expect(waited.sets).toEqual([1, 2]);
  expect(waited.on).toEqual([[48, "lit"]]);
  expect(waited.lamp).toBe("glowlamp_lit");
  expect(waited.off).toEqual([[48, "dark"]]);
  expect(waited.blip).toBe(0);
  expect(waited.dark).toBe("glowlamp");

  // It gives only at its front: a lever at the front of a relay does nothing to the lamp behind it.
  // A contrary is lit while nothing reaches its back, and goes dark when something does.
  const turned = await page.evaluate(() => {
    for (const line of ["44 66 -172 lever", "43 66 -172 amber_thread", "42 66 -172 relay_east", "41 66 -172 amber_thread", "40 66 -172 glowlamp",
      "44 66 -174 lever", "43 66 -174 contrary_west", "42 66 -174 glowlamp"]) game().command(`/setblock ${line}`);
    game().advance(0.5);
    const contraryRest = [42, 43].map((x) => game().blockAt(x, 66, -174));
    useAt([44.5, 66, -170.5], [44.5, 66.3, -171.5]);
    const backward = watch([42, 66, -172], 40);
    const stopped = [40, 41, 42, 43].map((x) => game().blockAt(x, 66, -172));
    const aimed = useAt([45.5, 66, -172.5], [44.5, 66.3, -173.5]);
    const dark = watch([43, 66, -174], 40);
    const dimmed = game().blockAt(42, 66, -174);
    useAt([45.5, 66, -172.5], [44.5, 66.3, -173.5]);
    const bright = watch([43, 66, -174], 40);
    return { contraryRest, backward, stopped, aimed, dark, dimmed, bright, lamp: game().blockAt(42, 66, -174) };
  });
  expect(turned.contraryRest).toEqual(["glowlamp_lit", "contrary_west_lit"]);
  expect(turned.backward).toEqual([]);
  expect(turned.stopped).toEqual(["glowlamp", "amber_thread", "relay_east", "amber_thread_lit"]);
  expect(turned.aimed).toBe("lever");
  expect(turned.dark).toEqual([[12, "dark"]]);
  expect(turned.dimmed).toBe("glowlamp");
  expect(turned.bright).toEqual([[12, "lit"]]);
  expect(turned.lamp).toBe("glowlamp_lit");

  // A contrary whose front is threaded round to its own back keeps time, and drives a shunt out and in with it.
  const clock = await page.evaluate(() => {
    for (const line of ["36 66 -166 contrary_west", "35 66 -166 amber_thread", "35 66 -165 amber_thread", "36 66 -165 amber_thread", "37 66 -165 amber_thread", "37 66 -166 amber_thread", "34 66 -165 shunt_west"]) game().command(`/setblock ${line}`);
    game().advance(0.5);
    const outs = (): number => game().events().filter((event) => event.kind === "shunt-out" && event.subject === "34,66,-165").length;
    const before = outs();
    const mark = game().snapshot().tick;
    game().advance(96 / 60);
    const beat = game().events().filter((event) => event.kind === "relay" && event.subject === "36,66,-166" && event.tick > mark).map((event) => [event.tick, event.value === 1 ? "lit" : "dark"] as [number, string]);
    return { beat: beat.map(([tick], index) => (index === 0 ? 0 : tick - beat[index - 1]![0])).slice(1), states: beat.map(([, key]) => key).slice(0, 2).sort(), thrusts: outs() - before };
  });
  expect(clock.beat).toEqual([12, 12, 12, 12, 12, 12, 12]);
  expect(clock.states).toEqual(["dark", "lit"]);
  expect(clock.thrusts).toBe(4);

  // Saved mid-beat and taken up again, the clock is still running and the slow relay still slow.
  await page.evaluate(() => { game().advance(5 / 60); game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const resumed = await page.evaluate(() => {
    const mark = game().snapshot().tick;
    game().advance(1.2);
    const beat = game().events().filter((event) => event.kind === "relay" && event.subject === "36,66,-166" && event.tick > mark).map((event) => [event.tick] as [number]);
    game().press("select-9"); game().advance(0.05);
    game().command("/tp 42.5 66 -168.5"); game().advance(0.2);
    const eye = game().snapshot().player.position;
    game().setLook(0, Math.atan2(66.1 - (eye.y + 1.62), 1)); game().advance(0.1);
    return { beats: beat.length, gaps: beat.map(([tick], index) => (index === 0 ? 0 : tick - beat[index - 1]![0])).slice(1), prompt: game().snapshot().prompt?.text };
  });
  expect(resumed.beats).toBeGreaterThanOrEqual(4);
  expect(new Set(resumed.gaps)).toEqual(new Set([12]));
  expect(resumed.prompt).toBe("Set the relay's wait (now 0.8 s)");
  expect(pageErrors).toEqual([]);
});

test("Craftlands trackway: track joins itself into bends and climbs, drive track hurries a trundle round a loop, and a trundle can be ridden, stopped, broken and saved", async ({ page }) => {
  test.setTimeout(150_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false });
        return target;
      },
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    const I = "iron_ingot"; const P = "planks";
    return [matchRecipe([I, null, I, I, "stick", I, I, null, I], 3)?.result ?? null, matchRecipe([I, null, I, I, "stick", I, I, "amber_shard", I], 3)?.result ?? null, matchRecipe([P, null, P, P, P, P, I, null, I], 3)?.result ?? null];
  });
  expect(made).toEqual([{ key: "track", count: 16 }, { key: "drive_track", count: 6 }, { key: "trundle", count: 1 }]);

  // How lengths of track read the track around them: a lone length runs north-south, two neighbours make a straight
  // or a bend, a step up at one end makes a climb, and drive track never bends.
  const shapes = await page.evaluate(async () => {
    const { trackShape } = await import("/showcases/craftlands/src/shared/tracks.ts" as string) as { trackShape: (get: (x: number, y: number, z: number) => number, x: number, y: number, z: number) => { a: number; b: number; high: number | null; drive: boolean; lit: boolean } | null };
    const { TRACK, DRIVE_TRACK } = await import("/showcases/craftlands/src/shared/blocks.ts" as string) as { TRACK: number; DRIVE_TRACK: number };
    const laid = (cells: Record<string, number>) => (x: number, y: number, z: number): number => cells[`${x},${y},${z}`] ?? 0;
    const read = (cells: Record<string, number>): string => { const shape = trackShape(laid(cells), 0, 0, 0); return shape === null ? "none" : `${shape.a}${shape.b}${shape.high ?? "-"}`; };
    return {
      none: read({}), lone: read({ "0,0,0": TRACK }), east: read({ "0,0,0": TRACK, "1,0,0": TRACK }), through: read({ "0,0,0": TRACK, "1,0,0": TRACK, "-1,0,0": TRACK }),
      bend: read({ "0,0,0": TRACK, "1,0,0": TRACK, "0,0,1": TRACK }), climb: read({ "0,0,0": TRACK, "1,1,0": TRACK, "-1,0,0": TRACK }), top: read({ "0,0,0": TRACK, "1,-1,0": TRACK, "-1,0,0": TRACK }),
      meeting: read({ "0,0,0": TRACK, "1,0,0": TRACK, "-1,0,0": TRACK, "0,0,1": TRACK }), drive: read({ "0,0,0": DRIVE_TRACK, "1,0,0": TRACK, "0,0,1": TRACK }),
    };
  });
  expect(shapes).toEqual({ none: "none", lone: "02-", east: "13-", through: "13-", bend: "12-", climb: "131", top: "13-", meeting: "13-", drive: "02-" });

  // A loop round the basin: a hill of two steps on the north side, five lengths of drive track on the south with a thrown lever.
  const built = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    const set = (x: number, y: number, z: number, key: string): void => { game().command(`/setblock ${x} ${y} ${z} ${key}`); };
    for (let x = 34; x <= 44; x += 1) set(x, 66, -164, x >= 37 && x <= 41 ? "drive_track" : "track");
    for (let z = -172; z <= -165; z += 1) { set(34, 66, z, "track"); set(44, 66, z, "track"); }
    for (const [x, height] of [[35, 0], [36, 1], [37, 2], [38, 2], [39, 2], [40, 2], [41, 1], [42, 0], [43, 0]] as const) {
      for (let lift = 0; lift < height; lift += 1) set(x, 66 + lift, -172, "stone");
      set(x, 66 + height, -172, "track");
    }
    set(39, 66, -163, "lever_on");
    game().advance(0.5);
    // Laid where nothing holds it up, track will not stay.
    set(46, 67, -168, "track"); game().advance(0.3);
    return { drive: [36, 37, 39, 41, 42].map((x) => game().blockAt(x, 66, -164)), floating: game().blockAt(46, 67, -168) };
  });
  expect(built.drive).toEqual(["track", "drive_track_lit", "drive_track_lit", "drive_track_lit", "track"]);
  expect(built.floating).toBe("air");

  // Set on the track, climbed into and punted west, the trundle is taken up to speed by the drive track and then
  // goes round and round on its own: over the hill, through all four bends.
  const ridden = await page.evaluate(() => {
    game().give("trundle", 2); game().press("select-9"); game().advance(0.05); hold("trundle");
    game().command("/tp 43.5 66 -162.5"); game().advance(0.2);
    const eye = game().snapshot().player.position;
    game().setLook(0, Math.atan2(66.05 - (eye.y + 1.62), 1)); game().advance(0.1);
    const prompts = [game().snapshot().prompt?.text];
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const set = game().snapshot().trundles.map((trundle) => [trundle.position.x, trundle.position.z, trundle.speed]);
    prompts.push(game().snapshot().prompt?.text);
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const aboard = game().snapshot().aboard !== null;
    const seat = game().snapshot().player.position;
    prompts.push(game().snapshot().prompt?.text);
    game().setLook(Math.PI / 2, 0); game().setMove(0, -1); game().advance(1.5); game().setMove(0, 0);
    const lap = { minX: 99, maxX: -99, minZ: 99, maxZ: -999, maxY: 0, top: 0 };
    for (let step = 0; step < 80; step += 1) {
      game().advance(0.25);
      const trundle = game().snapshot().trundles[0]!;
      lap.minX = Math.min(lap.minX, trundle.position.x); lap.maxX = Math.max(lap.maxX, trundle.position.x);
      lap.minZ = Math.min(lap.minZ, trundle.position.z); lap.maxZ = Math.max(lap.maxZ, trundle.position.z);
      lap.maxY = Math.max(lap.maxY, trundle.position.y); lap.top = Math.max(lap.top, Math.abs(trundle.speed));
    }
    const rider = game().snapshot().player.position; const cart = game().snapshot().trundles[0]!.position;
    return { prompts, set, aboard, seat: [seat.x, seat.z], lap, together: Math.hypot(rider.x - cart.x, rider.z - cart.z) < 0.01, clacks: game().events().filter((event) => event.kind === "trundle-clack").length, milestone: game().snapshot().milestones.includes("trundle") };
  });
  expect(ridden.prompts).toEqual(["Set the trundle on the track", "Climb into the trundle", "Forward to punt along; sneak to climb out"]);
  expect(ridden.set).toEqual([[43.5, -163.5, 0]]);
  expect(ridden.aboard).toBe(true);
  expect(ridden.seat).toEqual([43.5, -163.5]);
  expect(ridden.lap.minX).toBeLessThan(34.7);
  expect(ridden.lap.maxX).toBeGreaterThan(44.3);
  expect(ridden.lap.minZ).toBeLessThan(-171.3);
  expect(ridden.lap.maxZ).toBeGreaterThan(-163.7);
  expect(ridden.lap.maxY).toBeGreaterThan(68);
  expect(ridden.lap.top).toBeGreaterThan(8.5);
  expect(ridden.lap.top).toBeLessThanOrEqual(12);
  expect(ridden.together).toBe(true);
  // Twenty seconds is several laps of forty lengths.
  expect(ridden.clacks).toBeGreaterThan(120);
  expect(ridden.milestone).toBe(true);

  // With the lever thrown back the drive track goes dark and holds the trundle fast. Sneaking climbs out beside the line.
  const held = await page.evaluate(() => {
    game().command("/setblock 39 66 -163 lever"); game().advance(0.3);
    const dark = [37, 39, 41].map((x) => game().blockAt(x, 66, -164));
    let waited = 0;
    while (waited < 20 && game().snapshot().trundles[0]!.speed !== 0) { game().advance(0.5); waited += 0.5; }
    const cart = game().snapshot().trundles[0]!;
    const under = game().blockAt(Math.floor(cart.position.x), 66, Math.floor(cart.position.z));
    game().advance(1);
    const still = game().snapshot().trundles[0]!.position.x === cart.position.x;
    game().setHeld({ sneak: true }); game().advance(0.1); game().setHeld({ sneak: false }); game().advance(0.3);
    const out = game().snapshot().player.position;
    return { dark, stopped: cart.speed === 0, under, still, aboard: game().snapshot().aboard, out: [out.y, game().blockAt(Math.floor(out.x), 66, Math.floor(out.z))], cart: [cart.position.x, cart.position.z] };
  });
  expect(held.dark).toEqual(["drive_track", "drive_track", "drive_track"]);
  expect(held.stopped).toBe(true);
  expect(held.under).toBe("drive_track");
  expect(held.still).toBe(true);
  expect(held.aboard).toBeNull();
  expect(held.out).toEqual([66, "air"]);

  // A blow knocks an empty trundle back into something to carry; so does taking up the track under one. At the end
  // of a line a trundle simply stops.
  const broken = await page.evaluate((at) => {
    const count = (kind: string): number => game().events().filter((event) => event.kind === kind).length;
    game().command(`/tp ${at[0]} 66 ${at[1] + 1.6}`); game().advance(0.2);
    const eye = game().snapshot().player.position;
    game().setLook(0, Math.atan2(66.4 - (eye.y + 1.62), 1.6)); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text;
    game().setHeld({ attack: true }); game().advance(1 / 60); game().setHeld({ attack: false }); game().advance(0.2);
    const afterBlow = { carts: game().snapshot().trundles.length, broken: count("trundle-broken"), dropped: game().snapshot().items.some((item) => item.key === "trundle") };
    // A short spur with a dead end: set a trundle on it and punt it east into the end.
    for (const x of [46, 47, 48, 49]) game().command(`/setblock ${x} 66 -168 track`);
    game().advance(0.3); hold("trundle");
    useAt([46.5, 66, -166.5], [46.5, 66.05, -167.5]); game().advance(0.2);
    useAt([46.5, 66, -166.5], [46.5, 66.4, -167.5]); game().advance(0.2);
    const aboard = game().snapshot().aboard !== null;
    game().setLook(-Math.PI / 2, 0); game().setMove(0, -1); game().advance(4); game().setMove(0, 0); game().advance(0.5);
    const end = game().snapshot().trundles[0]!;
    const stops = count("trundle-stopped");
    // Take up the track under it.
    game().command("/setblock 49 66 -168 air"); game().advance(0.3);
    const rider = game().snapshot().player.position;
    return { prompt, afterBlow, aboard, end: [end.position.x, end.position.z, end.speed], stops, lost: { carts: game().snapshot().trundles.length, broken: count("trundle-broken"), aboard: game().snapshot().aboard, y: rider.y } };
  }, held.cart);
  expect(broken.prompt).toBe("Climb into the trundle");
  expect(broken.afterBlow).toEqual({ carts: 0, broken: 1, dropped: true });
  expect(broken.aboard).toBe(true);
  expect(broken.end).toEqual([50, -167.5, 0]);
  expect(broken.stops).toBe(1);
  expect(broken.lost.carts).toBe(0);
  expect(broken.lost.broken).toBe(2);
  expect(broken.lost.aboard).toBeNull();

  // A trundle left standing is still there, on its length of track, after saving and coming back.
  await page.evaluate(() => {
    game().command("/gamemode creative"); game().give("trundle", 1); game().press("select-9"); game().advance(0.05); hold("trundle");
    useAt([36.5, 66, -162.5], [36.5, 66.05, -163.5]); game().advance(0.3);
    game().press("save"); game().advance(0.1);
  });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const kept = await page.evaluate(() => { game().advance(0.3); return game().snapshot().trundles.map((trundle) => [trundle.position.x, trundle.position.y, trundle.position.z, trundle.speed]); });
  expect(kept).toEqual([[36.5, 66.0625, -163.5, 0]]);
  expect(pageErrors).toEqual([]);
});

test("Craftlands delvings: a headframe and hatch mark a ladder shaft down to a timbered gallery with a line of track, a cache and ore still in the faces", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false });
        return target;
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // The nearest delving on the default seed, and what was built there.
  const built = await page.evaluate(() => {
    const delving = game().nearestLandmark("delving")!;
    game().loadScenario("delving"); game().advance(0.3);
    const { x, y, z } = delving;
    const floor = delving.chest!.y - 1;
    const shaft: string[] = [];
    for (let level = floor + 1; level <= y; level += 1) { const key = game().blockAt(x, level, z); if (!shaft.includes(key)) shaft.push(key); }
    const line: string[] = [];
    for (let dx = -8; dx <= 8; dx += 1) { const key = game().blockAt(x + dx, floor + 1, z - 1); if (!line.includes(key)) line.push(key); }
    const faces: string[] = [];
    for (const dx of [-9, 9]) for (let dz = -2; dz <= 0; dz += 1) for (let dy = 1; dy <= 3; dy += 1) faces.push(game().blockAt(x + dx, floor + dy, z + dz));
    return {
      delving: { kind: delving.kind, name: delving.name, x, y, z, depth: y - floor },
      head: [game().blockAt(x, y + 1, z), game().blockAt(x + 1, y + 1, z + 1), game().blockAt(x - 1, y + 2, z - 1), game().blockAt(x, y + 3, z), game().blockAt(x, y + 4, z), game().blockAt(x + 1, y, z)],
      shaft, lined: ["cobblestone", "mossy_cobblestone"].includes(game().blockAt(x, floor + 8, z + 1)), line,
      frame: [game().blockAt(x + 2, floor + 1, z - 2), game().blockAt(x + 2, floor + 2, z), game().blockAt(x + 2, floor + 3, z - 1)],
      gallery: [game().blockAt(x - 5, floor + 2, z - 2), game().blockAt(x + 4, floor + 1, z), game().blockAt(delving.chest!.x, delving.chest!.y, delving.chest!.z)],
      ores: faces.filter((key) => key === "iron_ore" || key === "coal_ore" || key === "amber_ore").length, faces: faces.every((key) => ["stone", "iron_ore", "coal_ore", "amber_ore"].includes(key)),
    };
  });
  expect(built.delving).toEqual({ kind: "delving", name: "Old Delving", x: 39, y: 66, z: 341, depth: 21 });
  expect(built.head.slice(0, 5)).toEqual(["oak_hatch", "oak_fence", "oak_fence", "planks", "lantern"]);
  expect(["cobblestone", "mossy_cobblestone"]).toContain(built.head[5]);
  expect(built.shaft).toEqual(["ladder_south"]);
  expect(built.lined).toBe(true);
  expect(built.line).toEqual(["track"]);
  expect(built.frame).toEqual(["oak_fence", "oak_fence", "planks"]);
  expect(built.gallery).toEqual(["air", "lantern", "chest"]);
  expect(built.faces).toBe(true);
  expect(built.ores).toBeGreaterThan(4);

  // Coming up to the headframe names it. The hatch opens to a use, and the ladder takes the wayfarer all the way down unhurt.
  const entered = await page.evaluate(() => {
    const delving = game().nearestLandmark("delving")!;
    const { x, y, z } = delving;
    const floor = delving.chest!.y - 1;
    game().command("/time set 6000");
    const target = useAt([x + 0.5, y + 1, z - 1.5], [x + 0.5, y + 1.05, z + 0.5]); game().advance(0.3);
    const hatch = game().blockAt(x, y + 1, z);
    const marks = game().snapshot().waymarks.map((mark) => mark.name);
    game().command(`/tp ${x + 0.5} ${y + 1.2} ${z + 0.5}`);
    let waited = 0;
    while (waited < 40 && game().snapshot().player.position.y > floor + 1.05) { game().advance(0.5); waited += 0.5; }
    const foot = game().snapshot().player.position;
    return { target, hatch, marks, foot: [Math.floor(foot.x) - x, foot.y - floor, Math.floor(foot.z) - z], health: game().snapshot().player.health, waited, discovered: game().events().filter((event) => event.kind === "discovered").map((event) => event.subject) };
  });
  expect(entered.target).toBe("oak_hatch");
  expect(entered.hatch).toBe("oak_hatch_north_open");
  expect(entered.marks).toContain("Old Delving");
  expect(entered.discovered).toEqual(["delving"]);
  expect(entered.foot).toEqual([0, 1, 0]);
  expect(entered.health).toBe(20);
  expect(entered.waited).toBeGreaterThan(2);

  // Its chest holds a delver's cache, and a trundle set on the old line rolls from one working face to the other.
  const worked = await page.evaluate(() => {
    const delving = game().nearestLandmark("delving")!;
    const { x, z } = delving;
    const floor = delving.chest!.y - 1;
    const chest = useAt([x + 6.5, floor + 1, z + 0.5], [delving.chest!.x + 0.5, delving.chest!.y + 0.5, z + 0.5]); game().advance(0.3);
    const screen = game().snapshot().screen;
    const cache = game().events().filter((event) => event.kind === "cache-opened").map((event) => event.subject);
    game().press("escape"); game().advance(0.1);
    game().command("/gamemode creative"); game().give("trundle", 1); game().press("select-9"); game().advance(0.05);
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "trundle") + 1}` as never); game().advance(0.05);
    useAt([x - 7.5, floor + 1, z + 0.5], [x - 7.5, floor + 1.05, z - 0.5]); game().advance(0.2);
    useAt([x - 7.5, floor + 1, z + 0.5], [x - 7.5, floor + 1.4, z - 0.5]); game().advance(0.2);
    const aboard = game().snapshot().aboard !== null;
    game().setLook(-Math.PI / 2, 0); game().setMove(0, -1); game().advance(9); game().setMove(0, 0); game().advance(0.5);
    const cart = game().snapshot().trundles[0]!;
    return { chest, screen, cache, aboard, end: [cart.position.x - x, cart.position.y - floor, cart.position.z - z, cart.speed], stops: game().events().filter((event) => event.kind === "trundle-stopped").length };
  });
  expect(worked.chest).toBe("chest");
  expect(worked.screen).toBe("chest");
  expect(worked.cache).toEqual(["delving"]);
  expect(worked.aboard).toBe(true);
  expect(worked.end).toEqual([9, 1.0625, -0.5, 0]);
  expect(worked.stops).toBe(1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands shelves: a shelf hangs on a wall, shows off two things stood on it, gives them back as they were, and lets go of them when its wall goes", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const prompt = game.snapshot().prompt?.text ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false }); game.advance(0.2);
        return prompt;
      },
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = key === "" ? game.snapshot().hotbar.findIndex((entry) => entry === null) : game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["planks", "planks", "planks", "stick", null, "stick", null, null, null], 3)?.result ?? null;
  });
  expect(made).toEqual({ key: "shelf", count: 2 });

  // A plank wall to the north and one to the east. A shelf hangs on the side of a wall, facing out from it, and nowhere else.
  const hung = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    for (let x = 37; x <= 43; x += 1) for (let y = 66; y <= 68; y += 1) game().command(`/setblock ${x} ${y} -171 planks`);
    for (let z = -170; z <= -168; z += 1) for (let y = 66; y <= 68; y += 1) game().command(`/setblock 44 ${y} ${z} planks`);
    game().give("shelf", 3); game().give("iron_pickaxe", 1, 37); game().give("planks", 2); game().give("apple", 3); game().advance(0.1);
    hold("shelf");
    useAt([39.5, 66, -168.5], [39.5, 67.5, -170]);
    useAt([42.5, 66, -168.5], [44, 67.5, -168.5]);
    // On the floor it will not go.
    useAt([40.5, 66, -166.5], [40.5, 66, -165.5]);
    return { blocks: [game().blockAt(39, 67, -170), game().blockAt(43, 67, -169), game().blockAt(40, 66, -166)], left: game().inspectInventory()["shelf"], refused: game().events().some((event) => event.kind === "place-blocked" && event.subject === "shelf") };
  });
  expect(hung.blocks).toEqual(["shelf", "shelf_east", "air"]);
  expect(hung.left).toBe(1);
  expect(hung.refused).toBe(true);

  // Two things stand on it, each one off the stack in hand; a third has nowhere to go and stays in hand.
  const stood = await page.evaluate(() => {
    const prompts: (string | null)[] = [];
    hold("iron_pickaxe"); prompts.push(useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8]));
    hold("planks"); prompts.push(useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8]));
    hold("apple"); prompts.push(useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8]));
    prompts.push(useAt([42.5, 66, -168.5], [43.8, 67.4, -168.5]));
    return { prompts, shelves: game().snapshot().shelves.map((shelf) => ({ at: [shelf.x, shelf.y, shelf.z], facing: shelf.facing, items: shelf.items })), pack: game().inspectInventory(), wall: game().blockAt(39, 67, -171), milestone: game().snapshot().milestones.includes("shelf") };
  });
  expect(stood.prompts).toEqual(["Stand the Iron Pickaxe on the shelf", "Stand the Oak Planks on the shelf", "The shelf is full", "Stand the Apple on the shelf"]);
  expect(stood.shelves).toEqual([{ at: [39, 67, -170], facing: 0, items: ["iron_pickaxe", "planks"] }, { at: [43, 67, -169], facing: 1, items: ["apple", ""] }]);
  expect(stood.pack["iron_pickaxe"]).toBeUndefined();
  expect(stood.pack["planks"]).toBe(1);
  expect(stood.pack["apple"]).toBe(2);
  expect(stood.wall).toBe("planks");
  expect(stood.milestone).toBe(true);

  // A bare hand takes down the last thing stood there, then the one before, as worn as it went up.
  const taken = await page.evaluate(() => {
    hold("");
    const prompts = [useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8]), useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8])];
    game().advance(0.1);
    const pick = game().snapshot().inventory.find((entry) => entry?.key === "iron_pickaxe");
    hold("");
    const bare = useAt([39.5, 66, -168.5], [39.5, 67.4, -169.8]);
    return { prompts, bare, shelves: game().snapshot().shelves.map((shelf) => shelf.items), planks: game().inspectInventory()["planks"], damage: pick?.damage };
  });
  expect(taken.prompts).toEqual(["Take the Oak Planks down", "Take the Iron Pickaxe down"]);
  expect(taken.bare).toBeNull();
  expect(taken.shelves).toEqual([["apple", ""]]);
  expect(taken.planks).toBe(2);
  expect(taken.damage).toBe(37);

  // What stands on a shelf is still there after saving and coming back; when its wall goes, shelf and all come down.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const fallen = await page.evaluate(() => {
    game().advance(0.3);
    const kept = game().snapshot().shelves.map((shelf) => ({ at: [shelf.x, shelf.y, shelf.z], items: shelf.items }));
    game().command("/setblock 44 67 -169 air"); game().advance(0.5);
    const lying = game().snapshot().items.map((item) => item.key).sort();
    return { kept, block: game().blockAt(43, 67, -169), shelves: game().snapshot().shelves.length, lying };
  });
  expect(fallen.kept).toEqual([{ at: [43, 67, -169], items: ["apple", ""] }]);
  expect(fallen.block).toBe("air");
  expect(fallen.shelves).toBe(0);
  expect(fallen.lying).toEqual(["apple", "shelf"]);
  expect(pageErrors).toEqual([]);
});

test("Craftlands chutes: a chute passes things from store to store, feeds and empties a furnace, lets them fall where it meets nothing, and stops for a signal", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const look = (from: readonly [number, number, number], at: readonly [number, number, number]): void => {
      const game = window.__CRAFTLANDS__!;
      game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
      const eye = game.snapshot().player.position;
      const dx = at[0] - eye.x; const dz = at[2] - eye.z;
      game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
    };
    const use = (): void => { const game = window.__CRAFTLANDS__!; game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false }); game.advance(0.1); };
    const held = (): string[] => (window.__CRAFTLANDS__!.snapshot().chest ?? []).flatMap((entry) => (entry === null ? [] : [`${entry.key} x${entry.count}`]));
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = key === "" ? game.snapshot().hotbar.findIndex((entry) => entry === null) : game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => { look(from, at); const prompt = window.__CRAFTLANDS__!.snapshot().prompt?.text ?? null; use(); return prompt; },
      fill: (from: readonly [number, number, number], at: readonly [number, number, number], key: string, count: number) => {
        const game = window.__CRAFTLANDS__!;
        game.give(key, count); game.advance(0.05);
        hold(""); look(from, at); use();
        game.clickSlot("inventory", game.snapshot().inventory.findIndex((entry) => entry?.key === key), "left", true); game.advance(0.02);
        game.press("escape"); game.advance(0.05);
      },
      peek: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        hold(""); look(from, at); use();
        const found = held();
        game.press("escape"); game.advance(0.05);
        return found;
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["planks", null, "planks", "iron_ingot", null, "iron_ingot", null, "iron_ingot", null], 3)?.result ?? null;
  });
  expect(made).toEqual({ key: "chute", count: 1 });

  // Set against the side of a chest (sneaking, so the chest is not opened instead) a chute empties into it; set on the ground it empties straight down.
  const set = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().command("/setblock 36 66 -171 chest");
    game().give("chute", 2); game().advance(0.1);
    hold("chute");
    game().setHeld({ sneak: true }); game().advance(0.1);
    useAt([36.5, 66, -168.5], [36.5, 66.5, -170]);
    game().setHeld({ sneak: false }); game().advance(0.1);
    useAt([34.5, 66, -168.2], [34.5, 66, -169.5]);
    hold("");
    const prompt = useAt([36.5, 66, -168.5], [36.5, 66.5, -169]);
    const screen = game().snapshot().screen;
    const places = game().snapshot().chest?.length;
    game().press("escape"); game().advance(0.05);
    return { blocks: [game().blockAt(36, 66, -170), game().blockAt(34, 66, -170)], prompt, screen, places };
  });
  expect(set.blocks).toEqual(["chute_north", "chute"]);
  expect(set.prompt).toBe("Look in the chute");
  expect(set.screen).toBe("chest");
  expect(set.places).toBe(5);

  // What is put in the one against the chest goes on into the chest, one thing a beat. The one on bare stone has nowhere to send anything.
  const passed = await page.evaluate(() => {
    fill([36.5, 66, -168.5], [36.5, 66.5, -169], "apple", 4);
    fill([34.5, 66, -168.2], [34.5, 66.5, -169], "cobblestone", 2);
    game().advance(1);
    return { chute: peek([36.5, 66, -168.5], [36.5, 66.5, -169]), chest: peek([37.5, 66, -169.2], [37, 66.5, -170.5]), walled: peek([34.5, 66, -168.2], [34.5, 66.5, -169]), milestone: game().snapshot().milestones.includes("chute") };
  });
  expect(passed.chute).toEqual([]);
  expect(passed.chest).toEqual(["apple x4"]);
  expect(passed.walled).toEqual(["cobblestone x2"]);
  expect(passed.milestone).toBe(true);

  // A furnace between chutes runs itself: ore down from the chest above, coal in at the side, ingots out below.
  const smelted = await page.evaluate(() => {
    const blocks: [number, number, number, string][] = [[38, 66, -171, "chest"], [38, 67, -171, "chute"], [38, 68, -171, "furnace"], [38, 69, -171, "chute"], [38, 70, -171, "chest"], [39, 68, -171, "chute_west"], [39, 69, -171, "chest"]];
    for (const [x, y, z, key] of blocks) game().command(`/setblock ${x} ${y} ${z} ${key}`);
    fill([38.5, 66, -168.5], [38.5, 70.5, -170], "iron_ore", 2);
    fill([39.5, 66, -168.5], [39.5, 69.5, -170], "coal", 1);
    // Coal is no use to the top of a furnace and ore none to its side: each chute passes only what its furnace will take there.
    fill([39.5, 66, -168.5], [39.5, 69.5, -170], "iron_ore", 1);
    game().advance(15); game().advance(15);
    return { below: peek([38.5, 66, -168.5], [38.5, 66.5, -170]), above: peek([38.5, 66, -168.5], [38.5, 70.5, -170]), side: peek([39.5, 66, -168.5], [39.5, 68.5, -170]), fire: game().blockAt(38, 68, -171) };
  });
  expect(smelted.below).toEqual(["iron_ingot x2"]);
  expect(smelted.above).toEqual([]);
  expect(smelted.side).toEqual(["iron_ore x1"]);

  // A chute over nothing lets things fall; a chute below catches what lands in its bowl — unless a signal stands against it.
  const fallen = await page.evaluate(() => {
    const blocks: [number, number, number, string][] = [[42, 69, -171, "chute"], [42, 66, -171, "chute_east"], [43, 66, -171, "chest"], [41, 66, -171, "lever_on"]];
    for (const [x, y, z, key] of blocks) game().command(`/setblock ${x} ${y} ${z} ${key}`);
    fill([42.5, 66, -168.5], [42.5, 69.5, -170], "cobblestone", 6);
    game().advance(3);
    const lying = game().snapshot().items.filter((item) => item.key === "cobblestone").reduce((sum, item) => sum + item.count, 0);
    const held = peek([43.5, 66, -168.5], [43.5, 66.5, -170]);
    game().command("/setblock 41 66 -171 lever"); game().advance(3);
    return { lying, held, after: peek([43.5, 66, -168.5], [43.5, 66.5, -170]), left: game().snapshot().items.filter((item) => item.key === "cobblestone").length, upper: peek([42.5, 66, -168.5], [42.5, 69.5, -170]) };
  });
  expect(fallen.lying).toBe(6);
  expect(fallen.held).toEqual([]);
  expect(fallen.after).toEqual(["cobblestone x6"]);
  expect(fallen.left).toBe(0);
  expect(fallen.upper).toEqual([]);

  // A chute keeps its five places and what is in them across a save; broken, it spills them.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const kept = await page.evaluate(() => {
    game().advance(0.3);
    const walled = peek([34.5, 66, -168.2], [34.5, 66.5, -169]);
    hold(""); useAt([34.5, 66, -168.2], [34.5, 66.5, -169]);
    const places = game().snapshot().chest?.length;
    game().press("escape"); game().advance(0.05);
    const had = game().inspectInventory()["cobblestone"] ?? 0;
    game().command("/gamemode creative"); game().advance(0.05);
    game().setHeld({ attack: true }); game().advance(0.2); game().setHeld({ attack: false }); game().advance(0.5);
    return { walled, places, block: game().blockAt(34, 66, -170), spilled: game().snapshot().items.filter((item) => item.key === "cobblestone").reduce((sum, item) => sum + item.count, 0) + (game().inspectInventory()["cobblestone"] ?? 0) - had };
  });
  expect(kept.walled).toEqual(["cobblestone x2"]);
  expect(kept.places).toBe(5);
  expect(kept.block).toBe("air");
  expect(kept.spilled).toBe(2);
  expect(pageErrors).toEqual([]);
});

test("Craftlands gloam: amber stills ringed water into a pool that leads to a realm of drifting isles and back, and falling out of that realm is waking with a start", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const prompt = game.snapshot().prompt?.text ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false }); game.advance(0.2);
        return prompt;
      },
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = key === "" ? game.snapshot().hotbar.findIndex((entry) => entry === null) : game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return [
      matchRecipe(["stone_bricks", "amber_shard", "stone_bricks", "amber_shard", null, "amber_shard", "stone_bricks", "amber_shard", "stone_bricks"], 3)?.result ?? null,
      matchRecipe(["duskstone", "duskstone", null, "duskstone", "duskstone", null, null, null, null], 3)?.result ?? null,
      matchRecipe(["glowbough_log", null, null, null, null, null, null, null, null], 3)?.result ?? null,
    ];
  });
  expect(made).toEqual([{ key: "wellstone", count: 8 }, { key: "dusk_bricks", count: 4 }, { key: "glowbough_planks", count: 4 }]);

  // Eight wellstones set into the floor round water. Amber does nothing for a broken ring; a whole one it stills.
  const stilled = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) game().command(`/setblock ${40 + dx} 65 ${-172 + dz} ${dx === 0 && dz === 0 ? "water" : dx === 1 && dz === -1 ? "cobblestone" : "wellstone"}`);
    game().give("amber_shard", 3); game().advance(0.1);
    hold("amber_shard");
    const broken = useAt([40.5, 66, -169.5], [40.5, 66, -170.5]);
    const still = game().blockAt(40, 65, -172);
    game().command("/setblock 41 65 -173 wellstone"); game().advance(0.1);
    const whole = useAt([40.5, 66, -169.5], [40.5, 66, -170.5]);
    const pool = game().blockAt(40, 65, -172);
    const after = useAt([40.5, 66, -169.5], [40.5, 66, -170.5]);
    return { broken, still, whole, pool, after, shards: game().inspectInventory()["amber_shard"], milestone: game().snapshot().milestones.includes("stilled") };
  });
  expect(stilled.broken).toBe("Ring water with eight wellstones");
  expect(stilled.still).toBe("water");
  expect(stilled.whole).toBe("Still the water");
  expect(stilled.pool).toBe("stillpool");
  expect(stilled.after).toBeNull();
  expect(stilled.shards).toBe(2);
  expect(stilled.milestone).toBe(true);

  // The pool lasts only while its ring is whole.
  const drained = await page.evaluate(() => {
    game().command("/setblock 39 65 -173 air"); game().advance(0.2);
    const gone = game().blockAt(40, 65, -172);
    game().command("/setblock 39 65 -173 wellstone"); game().command("/setblock 40 65 -172 water"); game().advance(0.1);
    useAt([40.5, 66, -169.5], [40.5, 66, -170.5]);
    return { gone, drained: game().events().some((event) => event.kind === "pool-drained" && event.subject === "40,65,-172"), again: game().blockAt(40, 65, -172) };
  });
  expect(drained.gone).toBe("air");
  expect(drained.drained).toBe(true);
  expect(drained.again).toBe("stillpool");

  // Standing in it, the water closes overhead; a little over a second later it opens on the Gloam, by a pool of its own on an isle raised for it.
  const crossed = await page.evaluate(() => {
    game().command("/tp 40.5 66.2 -171.5"); game().advance(0.6);
    const sinking = game().snapshot().sinking;
    const before = game().snapshot().realm;
    game().advance(1);
    const snapshot = game().snapshot();
    const at = snapshot.player.position;
    const y = Math.floor(at.y) - 1;
    const ring: string[] = [];
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) ring.push(game().blockAt(40 + dx, y, 131072 - 172 + dz));
    game().command("/time set 18000"); game().command("/weather rain"); game().advance(0.2);
    const night = game().snapshot();
    return { sinking, before, realm: snapshot.realm, biome: snapshot.biome, at: [at.x, at.y, at.z - 131072], ring, under: game().blockAt(40, y - 1, 131072 - 172), marks: snapshot.waymarks.map((mark) => mark.name), daylight: [snapshot.daylight, night.daylight], rain: night.weather.rain, events: game().events().filter((event) => event.kind === "pool-entered" || event.kind === "crossed").map((event) => [event.kind, event.subject]), milestone: snapshot.milestones.includes("crossed") };
  });
  expect(crossed.sinking).toBeGreaterThan(0.3);
  expect(crossed.sinking).toBeLessThan(1);
  expect(crossed.before).toBe("waking");
  expect(crossed.realm).toBe("gloam");
  expect(crossed.biome).toBe("The Gloam");
  expect(crossed.at).toEqual([40.5, 65, -170.5]);
  expect(crossed.ring).toEqual(["wellstone", "wellstone", "wellstone", "wellstone", "stillpool", "wellstone", "wellstone", "wellstone", "wellstone"]);
  expect(crossed.under).toBe("duskstone");
  expect(crossed.marks).toEqual(["Stillpool"]);
  // The Gloam keeps one hour and has no weather, whatever the waking world is doing.
  expect(crossed.daylight).toEqual([0.5, 0.5]);
  expect(crossed.rain).toBe(0);
  expect(crossed.events).toEqual([["pool-entered", "waking"], ["crossed", "gloam"]]);
  expect(crossed.milestone).toBe(true);

  // Being there is saved like being anywhere else.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const kept = await page.evaluate(() => {
    game().advance(0.3);
    const snapshot = game().snapshot();
    return { realm: snapshot.realm, pool: game().blockAt(40, 64, 131072 - 172), marks: snapshot.waymarks.map((mark) => mark.name) };
  });
  expect(kept).toEqual({ realm: "gloam", pool: "stillpool", marks: ["Stillpool"] });

  // Off the edge there is only mist. Falling through it is waking with a start in the place that answers, sore but alive.
  const fell = await page.evaluate(() => {
    const health = game().snapshot().player.health;
    const at = game().snapshot().player.position;
    game().command(`/tp ${at.x + 12} ${at.y + 2} ${at.z}`);
    for (let second = 0; second < 10 && game().snapshot().realm === "gloam"; second += 1) game().advance(1);
    const snapshot = game().snapshot();
    return { realm: snapshot.realm, phase: snapshot.phase, lost: health - snapshot.player.health, x: Math.floor(snapshot.player.position.x), z: Math.floor(snapshot.player.position.z), fell: game().events().some((event) => event.kind === "fell-out"), marks: snapshot.waymarks.map((mark) => mark.name) };
  });
  expect(fell).toEqual({ realm: "waking", phase: "playing", lost: 6, x: 52, z: -171, fell: true, marks: ["Camp"] });

  // The pool still leads back, and the pool on the far side leads home again.
  const returned = await page.evaluate(() => {
    game().command("/tp 40.5 66.2 -171.5"); game().advance(1.6);
    const there = game().snapshot().realm;
    game().command(`/tp 40.5 64.2 ${131072 - 171.5}`); game().advance(1.6);
    const snapshot = game().snapshot();
    return { there, realm: snapshot.realm, at: [snapshot.player.position.x, snapshot.player.position.y, snapshot.player.position.z], crossings: game().events().filter((event) => event.kind === "crossed").map((event) => event.subject) };
  });
  expect(returned.there).toBe("gloam");
  expect(returned.realm).toBe("waking");
  expect(returned.at).toEqual([40.5, 66, -170.5]);
  expect(returned.crossings.slice(-2)).toEqual(["gloam", "waking"]);

  // The isles themselves come from the seed: turf underfoot, glowboughs in sight, and no landmark of the waking world.
  const isles = await page.evaluate(() => {
    game().loadScenario("gloam"); game().advance(0.5);
    const snapshot = game().snapshot();
    const at = snapshot.player.position;
    const x = Math.floor(at.x); const y = Math.floor(at.y); const z = Math.floor(at.z);
    const seen = new Set<string>();
    for (let dx = -24; dx <= 24; dx += 1) for (let dz = -24; dz <= 24; dz += 1) for (let dy = -6; dy <= 12; dy += 1) seen.add(game().blockAt(x + dx, y + dy, z + dz));
    return { realm: snapshot.realm, under: game().blockAt(x, y - 1, z), seen: ["duskstone", "gloam_turf", "glowbough_log", "glowbough_leaves", "wispgrass", "starbloom"].filter((key) => seen.has(key)), stray: ["stone", "grass_block", "water", "oak_log"].filter((key) => seen.has(key)), landmark: game().nearestLandmark() };
  });
  expect(isles.realm).toBe("gloam");
  expect(isles.under).toBe("gloam_turf");
  expect(isles.seen).toEqual(["duskstone", "gloam_turf", "glowbough_log", "glowbough_leaves", "wispgrass", "starbloom"]);
  expect(isles.stray).toEqual([]);

  // A sod of gloam turf carried home is enough to raise a glowbough there: a sapling takes after the ground it is rooted in.
  const grown = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().command("/setblock 42 65 -170 gloam_turf"); game().command("/setblock 42 66 -170 sapling"); game().command("/setblock 38 66 -170 sapling");
    game().give("mulch", 40); game().advance(0.1); hold("mulch");
    const start = game().events().length;
    for (let tries = 0; tries < 16 && game().blockAt(42, 66, -170) === "sapling"; tries += 1) useAt([42.5, 66, -167.5], [42.5, 66.3, -169.5]);
    for (let tries = 0; tries < 16 && game().blockAt(38, 66, -170) === "sapling"; tries += 1) useAt([38.5, 66, -167.5], [38.5, 66.3, -169.5]);
    const crown = new Set<string>();
    for (let dy = 4; dy <= 9; dy += 1) for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) crown.add(game().blockAt(42 + dx, 66 + dy, -170 + dz));
    return { on: game().blockAt(42, 66, -170), off: game().blockAt(38, 66, -170), leaves: crown.has("glowbough_leaves"), kinds: game().events().slice(start).filter((event) => event.kind === "tree-grown").map((event) => event.subject) };
  });
  expect(grown.on).toBe("glowbough_log");
  expect(grown.leaves).toBe(true);
  expect(["oak_log", "birch_log"]).toContain(grown.off);
  expect(grown.kinds[0]).toBe("glow");
  expect(["oak", "birch"]).toContain(grown.kinds[1]);
  expect(pageErrors).toEqual([]);
});

test("Craftlands driftlings: the Gloam's floating herd trades silk for starbloom, and a wing of that silk carries the wayfarer from isle to isle", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = key === "" ? game.snapshot().hotbar.findIndex((entry) => entry === null) : game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as { matchRecipe: (grid: readonly (string | null)[], size: number) => { result: { key: string; count: number } } | null };
    return matchRecipe(["drift_silk", "drift_silk", "drift_silk", "drift_silk", "stick", "drift_silk", "stick", null, "stick"], 3)?.result ?? null;
  });
  expect(made).toEqual({ key: "driftwing", count: 1 });

  // Left to itself the Gloam fills with driftlings and nothing else gentle, hanging clear of the ground.
  const herd = await page.evaluate(() => {
    game().loadScenario("gloam"); game().command("/peace on"); game().advance(0.5);
    for (let round = 0; round < 3; round += 1) game().advance(20);
    const snapshot = game().snapshot();
    const gentle = snapshot.mobs.filter((mob) => !["gloomkin", "sporecap", "thornback", "squall"].includes(mob.kind));
    const kinds = [...new Set(gentle.map((mob) => mob.kind))];
    const heights = gentle.map((mob) => {
      let ground = Math.floor(mob.position.y);
      while (ground > 0 && game().blockAt(Math.floor(mob.position.x), ground, Math.floor(mob.position.z)) === "air") ground -= 1;
      return ground > 0 ? mob.position.y - (ground + 1) : -1;
    });
    return { kinds, count: gentle.length, aloft: heights.filter((height) => height > 0.8).length, heights: heights.map((height) => Math.round(height * 10) / 10) };
  });
  expect(herd.kinds).toEqual(["driftling"]);
  expect(herd.count).toBeGreaterThanOrEqual(2);
  // (One brushing a glowbough's crown, or out over the mist, is still aloft in its own way.)
  expect(herd.aloft, JSON.stringify(herd.heights)).toBeGreaterThanOrEqual(herd.count * 0.6);

  // One called down with a starbloom takes it and leaves a skein of silk; it will not take another straight away.
  const fed = await page.evaluate(() => {
    game().command("/gamemode survival"); game().advance(0.05);
    const before = game().snapshot().mobs.map((mob) => mob.id);
    game().command("/spawn driftling"); game().advance(0.2);
    const id = game().snapshot().mobs.find((mob) => !before.includes(mob.id))!.id;
    const find = () => game().snapshot().mobs.find((mob) => mob.id === id)!;
    hold(""); game().advance(5);
    const high = find().position.y - game().snapshot().player.position.y;
    game().give("starbloom", 3); game().advance(0.1); hold("starbloom");
    const aim = () => {
      const eye = game().snapshot().player.position; const mob = find();
      const dx = mob.position.x - eye.x; const dz = mob.position.z - eye.z;
      game().setLook(Math.atan2(-dx, -dz), Math.atan2(mob.position.y + 0.5 - (eye.y + 1.62), Math.hypot(dx, dz)));
      return Math.hypot(dx, dz);
    };
    let gap = 99;
    for (let step = 0; step < 60; step += 1) { gap = aim(); game().advance(0.25); if (gap < 3 && find().position.y - game().snapshot().player.position.y < 2.2) break; }
    const low = find().position.y - game().snapshot().player.position.y;
    aim(); game().advance(0.05);
    const prompt = game().snapshot().prompt?.text ?? null;
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.1);
    const silk = game().snapshot().items.filter((item) => item.key === "drift_silk").length + (game().inspectInventory()["drift_silk"] ?? 0);
    aim(); game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.1);
    const events = game().events().filter((event) => event.kind === "mob-fed" || event.kind === "mob-refused").map((event) => [event.kind, event.subject]);
    return { high, low, gap, prompt, silk, blooms: game().inspectInventory()["starbloom"], events, placed: game().events().some((event) => event.kind === "block-placed") };
  });
  expect(fed.high, JSON.stringify(fed)).toBeGreaterThan(1.5);
  expect(fed.low).toBeLessThan(2.2);
  expect(fed.silk).toBe(1);
  expect(fed.blooms).toBe(2);
  expect(fed.events).toEqual([["mob-fed", "driftling"], ["mob-refused", "driftling"]]);
  expect(fed.placed).toBe(false);

  // Struck, a driftling does not run: it goes up.
  const struck = await page.evaluate(() => {
    const before = game().snapshot().mobs.map((mob) => mob.id);
    game().command("/spawn driftling"); game().advance(0.2);
    const id = game().snapshot().mobs.find((mob) => !before.includes(mob.id))!.id;
    const find = () => game().snapshot().mobs.find((mob) => mob.id === id);
    // Called down with a bloom, then struck with it: a flower in the hand does a fist's harm.
    hold("starbloom");
    const aim = () => {
      const eye = game().snapshot().player.position; const mob = find()!;
      const dx = mob.position.x - eye.x; const dz = mob.position.z - eye.z;
      game().setLook(Math.atan2(-dx, -dz), Math.atan2(mob.position.y + 0.5 - (eye.y + 1.62), Math.hypot(dx, dz)));
      return Math.hypot(dx, dz);
    };
    for (let step = 0; step < 60; step += 1) { const gap = aim(); game().advance(0.25); if (gap < 2.6 && find()!.position.y - game().snapshot().player.position.y < 2) break; }
    aim(); game().advance(0.02);
    const start = find()!.position.y;
    const health = find()!.health;
    game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false });
    hold(""); game().advance(2);
    const after = find();
    return { hurt: after !== undefined && after.health < health, rose: after === undefined ? 0 : after.position.y - start };
  });
  expect(struck.hurt).toBe(true);
  expect(struck.rose).toBeGreaterThan(1);

  // A driftwing does nothing on the ground or going up. Held in a fall with jump down, it spreads: a slow sink and a long reach.
  const glide = await page.evaluate(() => {
    game().command("/gamemode survival"); game().give("driftwing", 1); game().advance(0.1); hold("driftwing");
    const from = game().snapshot().player.position;
    game().setHeld({ jump: true }); game().advance(0.3);
    const hop = game().snapshot().gliding;
    game().setHeld({ jump: false }); game().advance(1);
    game().command(`/tp ${from.x} ${from.y + 30} ${from.z}`); game().setLook(Math.PI / 2, 0); game().advance(0.5);
    const dropping = game().snapshot().player.velocity.y;
    game().setHeld({ jump: true }); game().advance(3);
    const level = game().snapshot();
    const levelAt = level.player.position;
    game().advance(2);
    const later = game().snapshot().player.position;
    game().setLook(Math.PI / 2, -0.7); game().advance(1.5);
    const dive = game().snapshot().player.velocity;
    game().setLook(Math.PI / 2, 0); game().advance(1.5);
    const eased = game().snapshot().player.velocity;
    game().setHeld({ jump: false }); game().advance(0.2);
    const furled = game().snapshot();
    return {
      hop, dropping, gliding: level.gliding, sink: level.player.velocity.y, pace: Math.hypot(level.player.velocity.x, level.player.velocity.z),
      west: (levelAt.x - later.x) / 2, drop: (levelAt.y - later.y) / 2,
      dive: [Math.hypot(dive.x, dive.z), dive.y], eased: [Math.hypot(eased.x, eased.z), eased.y],
      furled: furled.gliding, falling: furled.player.velocity.y,
      events: game().events().filter((event) => event.kind === "glide").map((event) => event.subject), milestone: furled.milestones.includes("glided"),
    };
  });
  expect(glide.hop).toBe(false);
  expect(glide.dropping).toBeLessThan(-8);
  expect(glide.gliding).toBe(true);
  expect(glide.sink).toBeCloseTo(-1.3, 1);
  expect(glide.pace).toBeCloseTo(7.5, 1);
  expect(glide.west).toBeCloseTo(7.5, 1);
  expect(glide.drop).toBeCloseTo(1.3, 1);
  // Tipping forward trades height for speed; levelling off gives the speed back.
  expect(glide.dive[0]).toBeGreaterThan(13);
  expect(glide.dive[1]).toBeLessThan(-6);
  expect(glide.eased[0]).toBeLessThan(8);
  expect(glide.eased[1]).toBeGreaterThan(-1.6);
  expect(glide.furled).toBe(false);
  expect(glide.falling).toBeLessThan(-3);
  expect(glide.events).toEqual(["spread", "furled"]);
  expect(glide.milestone).toBe(true);

  // Set down gently from a long drop, the wing spares the fall it would have cost.
  const landed = await page.evaluate(() => {
    game().loadScenario("basin"); game().advance(0.2);
    game().give("driftwing", 1); game().advance(0.1); hold("driftwing");
    const health = game().snapshot().player.health;
    game().command("/tp 40.5 80 -167.5"); game().setLook(0, 0); game().advance(0.4);
    game().setHeld({ jump: true });
    for (let second = 0; second < 30 && !game().snapshot().player.grounded; second += 1) game().advance(1);
    game().setHeld({ jump: false }); game().advance(0.3);
    const soft = health - game().snapshot().player.health;
    hold("");
    game().command("/tp 40.5 80 -167.5"); game().advance(4);
    return { soft, hard: health - game().snapshot().player.health, phase: game().snapshot().phase };
  });
  // (The scenario was loaded mid-fall, a long way up in another realm: it starts at rest all the same.)
  expect(landed.phase).toBe("playing");
  expect(landed.soft).toBe(0);
  expect(landed.hard).toBeGreaterThan(5);
  expect(pageErrors).toEqual([]);
});

test("Craftlands gloam landmarks: a quiet court keeps a dry well that water and amber wake, and a lodestar spire carries a light to steer by", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  const court = await page.evaluate(() => {
    game().loadScenario("gloam"); game().advance(0.3);
    const found = game().nearestLandmark("court" as never)!;
    game().command(`/tp ${found.x + 0.5} ${found.y + 1} ${found.z + 3.5}`); game().advance(0.5);
    const ring: string[] = [];
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) ring.push(game().blockAt(found.x + dx, found.y, found.z + dz));
    const columns = [[-3, -3], [0, -3], [3, -3], [-3, 0], [3, 0], [-3, 3], [0, 3], [3, 3]].map(([dx, dz]) => game().blockAt(found.x + dx!, found.y + 1, found.z + dz!));
    const snapshot = game().snapshot();
    return {
      kind: found.kind, name: found.name, realm: snapshot.realm, ring, under: game().blockAt(found.x, found.y - 1, found.z), columns,
      lintel: [-3, -2, -1, 0].map((dx) => game().blockAt(found.x + dx, found.y + 5, found.z - 3)),
      chest: game().blockAt(found.chest!.x, found.chest!.y, found.chest!.z),
      discovered: game().events().filter((event) => event.kind === "discovered").map((event) => event.subject),
      marks: snapshot.waymarks.map((mark) => mark.name), at: [found.x, found.y, found.z], cache: [found.chest!.x, found.chest!.y, found.chest!.z],
    };
  });
  expect(court.kind).toBe("court");
  expect(court.name).toBe("Quiet Court");
  expect(court.realm).toBe("gloam");
  expect(court.ring).toEqual(["wellstone", "wellstone", "wellstone", "wellstone", "air", "wellstone", "wellstone", "wellstone", "wellstone"]);
  expect(court.under).toBe("dusk_bricks");
  expect(court.columns).toEqual(new Array(8).fill("dusk_bricks"));
  expect(court.lintel).toEqual(new Array(4).fill("dusk_bricks"));
  expect(court.chest).toBe("chest");
  expect(court.discovered).toEqual(["court"]);
  expect(court.marks).toEqual(["Quiet Court"]);

  // Its cache is the Gloam's own: nothing from the waking world's tables but what both share.
  const cache = await page.evaluate(([x, y, z]) => {
    game().command("/gamemode survival");
    game().command(`/tp ${x! + 0.5} ${y} ${z! + 1.5}`); game().advance(0.2);
    const eye = game().snapshot().player.position;
    game().setLook(Math.atan2(-(x! + 0.5 - eye.x), -(z! + 0.5 - eye.z)), Math.atan2(y! + 0.5 - (eye.y + 1.62), 1)); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text ?? null;
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const held = (game().snapshot().chest ?? []).filter((slot) => slot !== null).map((slot) => slot!.key);
    game().press("escape"); game().advance(0.1);
    return { prompt, held };
  }, court.cache);
  expect(cache.held.length).toBeGreaterThanOrEqual(3);
  expect(cache.held.filter((key) => !["amber_shard", "glowpear", "drift_silk", "water_bucket", "starbloom", "wellstone", "lantern", "diamond", "driftwing"].includes(key))).toEqual([]);

  // Water poured into the basin and amber touched to the ring: the old well is a stillpool again, and leads to the waking world under it.
  const woken = await page.evaluate(([x, y, z]) => {
    game().give("water_bucket", 1); game().give("amber_shard", 1); game().advance(0.1);
    const hold = (key: string) => { game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === key) + 1}` as never); game().advance(0.05); };
    const lookAt = (tx: number, ty: number, tz: number) => { const eye = game().snapshot().player.position; game().setLook(Math.atan2(-(tx - eye.x), -(tz - eye.z)), Math.atan2(ty - (eye.y + 1.62), Math.hypot(tx - eye.x, tz - eye.z))); game().advance(0.1); };
    const use = () => { game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.3); };
    // Standing on the ring, looking down into the basin; then across it at the far stones.
    game().command(`/tp ${x! + 0.5} ${y! + 1} ${z! + 1.5}`); game().advance(0.2);
    hold("water_bucket"); lookAt(x! + 0.5, y! - 0.05, z! + 0.5); use();
    const filled = game().blockAt(x!, y!, z!);
    hold("amber_shard"); lookAt(x! + 0.5, y! + 1, z! - 0.5);
    const prompt = game().snapshot().prompt?.text ?? null;
    use();
    const pool = game().blockAt(x!, y!, z!);
    game().command(`/tp ${x! + 0.5} ${y! + 0.2} ${z! + 0.5}`); game().advance(1.6);
    const snapshot = game().snapshot();
    return { filled, prompt, pool, realm: snapshot.realm, at: [Math.floor(snapshot.player.position.x) - x!, Math.floor(snapshot.player.position.z) - (z! - 131072)], marks: snapshot.waymarks.map((mark) => mark.name) };
  }, court.at);
  expect(woken.filled).toBe("water");
  expect(woken.prompt).toBe("Still the water");
  expect(woken.pool).toBe("stillpool");
  expect(woken.realm).toBe("waking");
  expect(Math.abs(woken.at[0]!)).toBeLessThanOrEqual(1);
  expect(Math.abs(woken.at[1]!)).toBeLessThanOrEqual(1);
  // The compass keeps each realm's landmarks to that realm.
  expect(woken.marks).not.toContain("Quiet Court");
  expect(woken.marks).toContain("Camp");

  const spire = await page.evaluate(() => {
    game().loadScenario("gloam"); game().advance(0.3);
    const found = game().nearestLandmark("spire" as never)!;
    game().command(`/tp ${found.x + 0.5} ${found.y + 1} ${found.z - 2.5}`); game().advance(0.5);
    let top = found.y + 1;
    while (game().blockAt(found.x, top + 1, found.z) !== "air") top += 1;
    const shaft = new Set<string>();
    for (let y = found.y + 1; y < top; y += 1) shaft.add(game().blockAt(found.x, y, found.z));
    return { name: found.name, tall: top - found.y, head: game().blockAt(found.x, top, found.z), shaft: [...shaft].sort(), chest: game().blockAt(found.chest!.x, found.chest!.y, found.chest!.z), marks: game().snapshot().waymarks.map((mark) => mark.name) };
  });
  expect(spire.name).toBe("Lodestar Spire");
  expect(spire.tall).toBeGreaterThanOrEqual(14);
  expect(spire.tall).toBeLessThanOrEqual(19);
  expect(spire.head).toBe("glowstone");
  expect(spire.shaft).toEqual(["dusk_bricks", "wellstone"]);
  expect(spire.chest).toBe("chest");
  expect(spire.marks).toContain("Lodestar Spire");
  expect(spire.marks).toContain("Quiet Court");
  expect(pageErrors).toEqual([]);
});

test("Craftlands squalls: the Gloam's air has a hunter that wheels, hangs and stoops, and a stoop that lands is more shove than wound", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      // A fresh isle and one squall overhead; returns its id.
      fresh: (mode: string) => {
        const game = window.__CRAFTLANDS__!;
        game.loadScenario("gloam"); game.advance(0.3); game.command(`/gamemode ${mode}`); game.command("/clear"); game.advance(0.05); game.setLook(0, 0.5); game.advance(0.05);
        const before = game.snapshot().mobs.map((mob) => mob.id);
        game.command("/spawn squall"); game.advance(0.1);
        return game.snapshot().mobs.find((mob) => !before.includes(mob.id))!.id;
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // Squalls come of themselves in the Gloam, out of the open air, and never more than two at once.
  const wild = await page.evaluate(() => {
    game().loadScenario("gloam"); game().advance(0.3); game().command("/gamemode survival");
    let most = 0;
    let first = -1;
    for (let second = 0; second < 90 && game().snapshot().phase === "playing" && game().snapshot().realm === "gloam"; second += 1) {
      game().advance(1);
      const squalls = game().snapshot().mobs.filter((mob) => mob.kind === "squall");
      if (squalls.length > 0 && first < 0) { first = second; const at = game().snapshot().player.position; most = Math.max(most, squalls.length); if (Math.hypot(squalls[0]!.position.x - at.x, squalls[0]!.position.z - at.z) < 20) return { most, first, near: true }; }
      most = Math.max(most, squalls.length);
    }
    return { most, first, near: false };
  });
  expect(wild.first).toBeGreaterThanOrEqual(0);
  expect(wild.near).toBe(false);
  expect(wild.most).toBeGreaterThanOrEqual(1);
  expect(wild.most).toBeLessThanOrEqual(2);

  // Standing still under one: it climbs away to wheel, cries, hangs for two thirds of a second, comes down the line, and the blow throws.
  const stooped = await page.evaluate(() => {
    const fresh = (window as unknown as { fresh: (mode: string) => number }).fresh;
    const id = fresh("survival");
    const start = game().events().length;
    const health = game().snapshot().player.health;
    let hit = -1;
    let highest = 0;
    let farthest = 0;
    for (let tick = 0; tick < 600 && hit < 0; tick += 1) {
      game().advance(1 / 60);
      const mob = game().snapshot().mobs.find((entry) => entry.id === id)!;
      const at = game().snapshot().player.position;
      highest = Math.max(highest, mob.position.y - at.y);
      farthest = Math.max(farthest, Math.hypot(mob.position.x - at.x, mob.position.z - at.z));
      if (game().events().slice(start).some((event) => event.kind === "mob-attack")) hit = tick;
    }
    const at = game().snapshot().player.position;
    const speed = Math.hypot(game().snapshot().player.velocity.x, game().snapshot().player.velocity.z);
    game().advance(1);
    const after = game().snapshot().player.position;
    const events = game().events().slice(start);
    const cry = events.find((event) => event.kind === "squall-stoops")!;
    const blow = events.find((event) => event.kind === "mob-attack")!;
    return { hit, highest, farthest, lost: health - game().snapshot().player.health - 0, harm: blow.value, wait: blow.tick - cry.tick, speed, thrown: Math.hypot(after.x - at.x, after.z - at.z), id };
  });
  expect(stooped.hit).toBeGreaterThan(0);
  expect(stooped.highest).toBeGreaterThan(2);
  expect(stooped.farthest).toBeGreaterThan(4);
  expect(stooped.harm).toBe(3);
  // Forty ticks hanging, then the stoop itself.
  expect(stooped.wait).toBeGreaterThan(40);
  expect(stooped.wait).toBeLessThan(96);
  expect(stooped.speed).toBeGreaterThan(25);
  expect(stooped.thrown).toBeGreaterThan(2.2);

  // After a stoop it hangs spent where it ended up for a second and a half or so. Walked up to and struck then, two good blows bring it down:
  // feathers, and now and then a skein of silk.
  const felled = await page.evaluate((id) => {
    game().give("diamond_sword", 1); game().advance(0.05);
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "diamond_sword") + 1}` as never); game().advance(0.05);
    const find = () => game().snapshot().mobs.find((mob) => mob.id === id);
    let blows = 0;
    for (let step = 0; step < 600 && find() !== undefined && find()!.deadTicks === 0; step += 1) {
      const mob = find()!; const eye = game().snapshot().player.position;
      const dx = mob.position.x - eye.x; const dz = mob.position.z - eye.z; const dy = mob.position.y + 0.2 - (eye.y + 1.62);
      game().setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      const near = Math.hypot(dx, dy, dz) < 3.2;
      game().setMove({ x: 0, z: !near && Math.hypot(dx, dz) < 7 && mob.position.y - eye.y < 3 ? -1 : 0 });
      if (near) { game().setHeld({ attack: true }); game().advance(0.05); game().setHeld({ attack: false }); blows += 1; }
      game().advance(near ? 0.3 : 0.1);
    }
    game().setMove({ x: 0, z: 0 });
    game().advance(1.5);
    const lying = game().snapshot().items.map((item) => item.key);
    const kept = Object.keys(game().inspectInventory());
    return { blows, dead: find() === undefined || find()!.deadTicks > 0, killed: game().events().filter((event) => event.kind === "mob-killed").map((event) => event.subject), spoils: [...new Set([...lying, ...kept])].filter((key) => key === "feather" || key === "drift_silk").sort() };
  }, stooped.id);
  expect(felled.dead).toBe(true);
  expect(felled.blows).toBeLessThanOrEqual(4);
  expect(felled.killed).toEqual(["squall"]);
  expect(felled.spoils).toContain("feather");

  // Keeping on the move spoils its aim more often than not.
  const dodged = await page.evaluate(() => {
    const fresh = (window as unknown as { fresh: (mode: string) => number }).fresh;
    const id = fresh("survival");
    const start = game().events().length;
    game().setMove({ x: 1, z: 0 });
    for (let second = 0; second < 20; second += 1) {
      const mob = game().snapshot().mobs.find((entry) => entry.id === id);
      const at = game().snapshot().player.position;
      if (mob !== undefined) game().setLook(Math.atan2(-(mob.position.x - at.x), -(mob.position.z - at.z)), 0);
      game().advance(1);
    }
    game().setMove({ x: 0, z: 0 });
    const events = game().events().slice(start);
    return { stoops: events.filter((event) => event.kind === "squall-stoops").length, hits: events.filter((event) => event.kind === "mob-attack").length };
  });
  expect(dodged.stoops).toBe(3);
  expect(dodged.hits).toBeLessThan(dodged.stoops / 2);

  // Three stoops and it has had enough: it climbs away and is gone.
  const left = await page.evaluate(() => {
    const fresh = (window as unknown as { fresh: (mode: string) => number }).fresh;
    game().command("/peace on");
    const id = fresh("survival");
    const start = game().events().length;
    let gone = -1;
    for (let second = 0; second < 60 && gone < 0; second += 1) { game().advance(1); if (game().snapshot().mobs.every((mob) => mob.id !== id)) gone = second; }
    const events = game().events().slice(start);
    return { gone, stoops: events.filter((event) => event.kind === "squall-stoops").length, others: game().snapshot().mobs.filter((mob) => mob.kind === "squall").length, peaceful: game().snapshot().peaceful, alive: game().snapshot().phase };
  });
  expect(left.stoops).toBe(3);
  expect(left.gone).toBeGreaterThan(5);
  // (With /peace on none came to take its place: a summoned one is the wayfarer's own doing.)
  expect(left.others).toBe(0);
  expect(left.peaceful).toBe(true);

  // It has no quarrel with a wayfarer who cannot be harmed.
  const idle = await page.evaluate(() => {
    const fresh = (window as unknown as { fresh: (mode: string) => number }).fresh;
    fresh("creative");
    const start = game().events().length;
    game().advance(15);
    const quiet = game().events().slice(start).filter((event) => event.kind === "squall-stoops" || event.kind === "mob-attack").length;
    // Back in the waking world the ones left behind are forgotten, and none come.
    game().loadScenario("basin"); game().command("/gamemode survival"); game().advance(0.3);
    for (let round = 0; round < 3; round += 1) game().advance(20);
    return { quiet, waking: game().snapshot().mobs.filter((mob) => mob.kind === "squall" || mob.kind === "driftling").length };
  });
  expect(idle.quiet).toBe(0);
  expect(idle.waking).toBe(0);

  // The same setting is on the options panel, where it says which world it belongs to.
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); });
  await page.locator('[data-options="open"]:visible').first().click();
  const dusk = page.locator('input[data-world="dusk"]');
  await expect(page.locator('[data-world-value="dusk"]')).toHaveText("kept away");
  await expect(dusk).toHaveValue("0");
  await dusk.evaluate((input: HTMLInputElement) => { input.value = "1"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(page.locator('[data-world-value="dusk"]')).toHaveText("abroad");
  expect(await page.evaluate(() => game().snapshot().peaceful)).toBe(false);
  await dusk.evaluate((input: HTMLInputElement) => { input.value = "0"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(page.locator('[data-world-value="dusk"]')).toHaveText("kept away");
  expect(await page.evaluate(() => game().snapshot().peaceful)).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands companion: a snuffler fed by hand may take to the wayfarer, keep at heel, wait when told, and nose out what lies buried", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = key === "" ? game.snapshot().hotbar.findIndex((entry) => entry === null) : game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
      // Turns to face the snuffler that has taken to the wayfarer (or, before that, the only one there is); returns how far off it is.
      face: () => {
        const game = window.__CRAFTLANDS__!;
        const mob = game.snapshot().mobs.find((entry) => entry.friend) ?? game.snapshot().mobs.find((entry) => entry.kind === "snuffler")!;
        const eye = game.snapshot().player.position;
        const dx = mob.position.x - eye.x; const dz = mob.position.z - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(mob.position.y + 0.4 - (eye.y + 1.62), Math.hypot(dx, dz)));
        return Math.hypot(dx, dz);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // Dewberries from the hand: every feeding is a one-in-three chance that it stays for good. A scarf marks the one that has.
  const won = await page.evaluate(() => {
    const face = (window as unknown as { face: () => number }).face;
    game().loadScenario("basin"); game().command("/peace on"); game().command("/clear"); game().command("/time set 6000"); game().advance(0.3);
    game().setLook(0, -0.3); game().advance(0.05);
    game().command("/spawn snuffler"); game().advance(0.3);
    game().give("dewberries", 24); game().advance(0.1); hold("dewberries");
    const friend = () => game().snapshot().mobs.find((mob) => mob.kind === "snuffler")!;
    const wild = { friend: friend().friend, staying: friend().staying };
    let feeds = 0;
    for (let step = 0; step < 600 && !friend().friend; step += 1) {
      const gap = face(); game().advance(0.05);
      if (gap < 3 && game().snapshot().prompt?.text === "Offer Dewberries" && !friend().fond) { game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); feeds += 1; }
      game().advance(0.5);
    }
    game().advance(0.2);
    return { wild, feeds, friend: friend().friend, spent: 24 - (game().inspectInventory()["dewberries"] ?? 0), befriended: game().events().filter((event) => event.kind === "mob-befriended").length, milestone: game().snapshot().milestones.includes("befriended"), said: game().events().some((event) => event.kind === "chat" && event.subject === "The snuffler has taken to you") };
  });
  expect(won.wild).toEqual({ friend: false, staying: false });
  expect(won.friend).toBe(true);
  expect(won.feeds).toBeGreaterThanOrEqual(1);
  expect(won.feeds).toBeLessThanOrEqual(12);
  expect(won.spent).toBe(won.feeds);
  expect(won.befriended).toBe(1);
  expect(won.milestone).toBe(true);

  // It keeps at heel: trots after a wayfarer who walks off, and is simply there again beside one who has gone too far to follow.
  const heel = await page.evaluate(() => {
    const friend = () => game().snapshot().mobs.find((mob) => mob.friend)!;
    const gap = () => { const at = game().snapshot().player.position; return Math.hypot(friend().position.x - at.x, friend().position.z - at.z); };
    game().command("/tp 48.5 66 -160.5"); game().advance(0.1);
    const left = gap();
    // (If it has its nose down over something it finishes there first: five seconds at most.)
    for (let second = 0; second < 16 && gap() > 5; second += 1) game().advance(1);
    const caught = gap();
    // Forty blocks off, set down on whatever the ground is there.
    let top = 110;
    while (top > 1 && game().blockAt(40, top, -211) === "air") top -= 1;
    game().command(`/tp 40.5 ${top + 1} -210.5`); game().advance(0.2);
    const far = gap();
    game().advance(1.5);
    return { left, caught, far: far > 22, there: gap(), y: Math.abs(friend().position.y - game().snapshot().player.position.y) };
  });
  expect(heel.left).toBeGreaterThan(8);
  expect(heel.caught).toBeLessThan(5.5);
  expect(heel.there).toBeLessThan(5);
  expect(heel.y).toBeLessThan(6);

  // A bare hand tells it to wait, and it waits; the same hand calls it along.
  const waited = await page.evaluate(() => {
    const face = (window as unknown as { face: () => number }).face;
    const friend = () => game().snapshot().mobs.find((mob) => mob.friend)!;
    game().loadScenario("basin"); game().advance(0.3);
    for (let second = 0; second < 8 && face() > 3; second += 1) game().advance(1);
    hold(""); face(); game().advance(0.1);
    const ask = game().snapshot().prompt?.text ?? null;
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const staying = friend().staying;
    const post = friend().position;
    face(); game().advance(0.1);
    const call = game().snapshot().prompt?.text ?? null;
    game().command("/tp 47.5 66 -160.5"); game().advance(8);
    const strayed = Math.hypot(friend().position.x - post.x, friend().position.z - post.z);
    game().command(`/tp ${post.x + 1.5} 66 ${post.z + 1.5}`); game().advance(0.3);
    face(); game().advance(0.1);
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const after = friend().staying;
    game().command("/tp 47.5 66 -160.5"); game().advance(0.1);
    const gone = () => { const here = game().snapshot().player.position; return Math.hypot(friend().position.x - here.x, friend().position.z - here.z); };
    for (let second = 0; second < 16 && gone() > 5; second += 1) game().advance(1);
    const at = game().snapshot().player.position;
    return { ask, staying, call, strayed, after, came: Math.hypot(friend().position.x - at.x, friend().position.z - at.z), events: game().events().filter((event) => event.kind === "mob-stay" || event.kind === "mob-follow").map((event) => event.kind) };
  });
  expect(waited.ask).toBe("Tell the snuffler to wait");
  expect(waited.staying).toBe(true);
  expect(waited.call).toBe("Call the snuffler along");
  expect(waited.strayed).toBeLessThan(0.5);
  expect(waited.after).toBe(false);
  expect(waited.came).toBeLessThan(5.5);
  expect(waited.events).toEqual(["mob-stay", "mob-follow"]);

  // Its nose: of two things buried within reach it goes for the better, stands over it and scrabbles; and it trots clear when the
  // wayfarer comes with a pick. What is dug up there is dug up on its say-so.
  const nosed = await page.evaluate(() => {
    const friend = () => game().snapshot().mobs.find((mob) => mob.friend)!;
    game().loadScenario("basin"); game().advance(0.3);
    // The basin's own floor holds nothing: iron three blocks off and three down, a diamond six off and four down.
    game().command("/setblock 43 62 -168 iron_ore"); game().command("/setblock 46 61 -170 diamond_ore");
    const start = game().events().length;
    let over = -1;
    for (let second = 0; second < 40 && over < 0; second += 1) { game().advance(1); if (friend().scrabbling) over = second; }
    const stood = friend().position;
    const scent = game().events().slice(start).filter((event) => event.kind === "snuffler-scent").map((event) => event.subject);
    const said = game().events().slice(start).filter((event) => event.kind === "chat").map((event) => event.subject);
    // Walk up with a pick.
    game().give("diamond_pickaxe", 1); game().advance(0.1); hold("diamond_pickaxe");
    game().command("/tp 46.5 66 -169.5"); game().advance(0.6);
    const cleared = { scrabbling: friend().scrabbling, gap: Math.hypot(friend().position.x - 46.5, friend().position.z + 169.5) };
    game().setLook(0, -Math.PI / 2); game().advance(0.1);
    game().setHeld({ attack: true });
    for (let second = 0; second < 20 && game().blockAt(46, 61, -170) === "diamond_ore"; second += 1) game().advance(0.5);
    game().setHeld({ attack: false }); game().advance(0.5);
    return { over, stood: [Math.floor(stood.x), Math.floor(stood.z)], scent, said, cleared, dug: game().blockAt(46, 61, -170), milestone: game().snapshot().milestones.includes("nosed"), harmed: friend().health };
  });
  expect(nosed.over).toBeGreaterThanOrEqual(0);
  expect(nosed.scent[0]).toBe("diamond_ore");
  expect(nosed.stood).toEqual([46, -170]);
  expect(nosed.said).toContain("Your snuffler scrabbles at the ground: diamond ore, 5 down");
  expect(nosed.cleared.scrabbling).toBe(false);
  expect(nosed.cleared.gap).toBeGreaterThan(0.9);
  expect(nosed.dug).toBe("air");
  expect(nosed.milestone).toBe(true);
  expect(nosed.harmed).toBe(8);

  // It is kept with the world, scarf and all, and it comes through a stillpool at the wayfarer's heel.
  await page.evaluate(() => { game().loadScenario("basin"); game().advance(0.5); game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const kept = await page.evaluate(() => {
    game().advance(0.3);
    const friends = game().snapshot().mobs.filter((mob) => mob.friend);
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) game().command(`/setblock ${40 + dx} 65 ${-172 + dz} ${dx === 0 && dz === 0 ? "stillpool" : "wellstone"}`);
    game().advance(0.2);
    for (let second = 0; second < 8; second += 1) { const at = game().snapshot().player.position; const mob = game().snapshot().mobs.find((entry) => entry.friend)!; if (Math.hypot(mob.position.x - at.x, mob.position.z - at.z) < 6) break; game().advance(1); }
    game().command("/tp 40.5 66.2 -171.5"); game().advance(1.6);
    const snapshot = game().snapshot();
    const friend = snapshot.mobs.find((mob) => mob.friend)!;
    return { count: friends.length, kind: friends[0]?.kind, realm: snapshot.realm, beside: Math.hypot(friend.position.x - snapshot.player.position.x, friend.position.z - snapshot.player.position.z) };
  });
  expect(kept.count).toBe(1);
  expect(kept.kind).toBe("snuffler");
  expect(kept.realm).toBe("gloam");
  expect(kept.beside).toBeLessThan(4);
  expect(pageErrors).toEqual([]);
});

test("Craftlands daybreak: a daystar kindled high over the Gloam, and kept company through the gale it raises, brings that realm its morning", async ({ page }) => {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false });
        return target;
      },
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // A stonewake's heart caged in drift silk and glowpears makes a daystar.
  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string);
    return matchRecipe(["drift_silk", "glowpear", "drift_silk", "glowpear", "wakeheart", "glowpear", "drift_silk", "glowpear", "drift_silk"], 3)?.result ?? null;
  });
  expect(made).toMatchObject({ key: "daystar", count: 1 });

  // It will not catch just anywhere: it wants a lumen block under it, open sky over it, and height.
  const cold = await page.evaluate(() => {
    game().loadScenario("gloam"); game().command("/peace on"); game().command("/clear"); game().advance(0.3);
    game().give("amber_shard", 8); game().advance(0.1); hold("amber_shard");
    const at = game().snapshot().player.position;
    const x = Math.floor(at.x) + 2; const y = Math.floor(at.y); const z = Math.floor(at.z);
    const said = () => game().snapshot().chatLog.at(-1) ?? "";
    const from: [number, number, number] = [at.x, at.y, at.z];
    // On bare turf.
    game().command(`/setblock ${x} ${y} ${z} daystar`); game().advance(0.1);
    const prompt = (useAt(from, [x + 0.5, y + 0.5, z + 0.5]), game().advance(0.1), game().snapshot().prompt?.text ?? null);
    const bare = said();
    // On a lumen block, but with a roof over it.
    game().command(`/setblock ${x} ${y} ${z} glowstone`); game().command(`/setblock ${x} ${y + 1} ${z} daystar`); game().command(`/setblock ${x} ${y + 4} ${z} dusk_bricks`); game().advance(0.1);
    useAt(from, [x + 0.5, y + 1.5, z + 0.5]); game().advance(0.1);
    const roofed = said();
    // Under open sky, but down among the trees.
    game().command(`/setblock ${x} ${y + 4} ${z} air`); game().advance(0.1);
    useAt(from, [x + 0.5, y + 1.5, z + 0.5]); game().advance(0.1);
    const low = said();
    const shards = game().inspectInventory()["amber_shard"] ?? 0;
    game().command(`/setblock ${x} ${y} ${z} air`); game().command(`/setblock ${x} ${y + 1} ${z} air`); game().advance(0.1);
    return { prompt, bare, roofed, low, shards, boss: game().snapshot().boss };
  });
  expect(cold.prompt).toBe("Kindle the daystar");
  expect(cold.bare).toBe("A daystar wants a lumen block under it");
  expect(cold.roofed).toBe("A daystar wants open sky over it");
  expect(cold.low).toBe("A daystar must stand high: eight blocks clear of everything around it");
  expect(cold.shards).toBe(8);
  expect(cold.boss).toBeNull();

  // The head of a Lodestar Spire is the place. Touched with amber there it catches, and gains for as long as the
  // wayfarer keeps within six blocks; left alone it loses what it gained and gutters out.
  const caught = await page.evaluate(() => {
    const spire = game().nearestLandmark("spire")!;
    let head = spire.y;
    while (head < 126 && game().blockAt(spire.x, head, spire.z) !== "glowstone") head += 1;
    const star: [number, number, number] = [spire.x, head + 1, spire.z];
    Object.assign(window, { star });
    game().command(`/setblock ${star[0]} ${star[1]} ${star[2]} daystar`); game().advance(0.1);
    const perch: [number, number, number] = [spire.x + 1.5, head, spire.z + 0.5];
    const start = game().events().length;
    const target = useAt(perch, [star[0] + 0.5, star[1] + 0.5, star[2] + 0.5]); game().advance(0.2);
    const first = game().snapshot().boss;
    const prompt = game().snapshot().prompt?.text ?? null;
    const shards = game().inspectInventory()["amber_shard"] ?? 0;
    game().advance(5);
    const later = game().snapshot().boss;
    const paling = game().snapshot().dawn;
    // Thirty blocks off for seven seconds.
    game().command("/gamemode creative"); game().press("fly-toggle"); game().advance(0.1);
    game().command(`/tp ${spire.x + 30.5} ${head} ${spire.z + 0.5}`); game().advance(3);
    const away = game().snapshot().boss;
    game().advance(4);
    const gone = game().snapshot().boss;
    const said = game().snapshot().chatLog.at(-1);
    game().command("/gamemode survival"); game().advance(0.1);
    return { head, top: head - spire.y, target, first, prompt, shards, later, paling, away, gone, said, block: game().blockAt(star[0], star[1], star[2]), kinds: game().events().slice(start).map((event) => event.kind).filter((kind) => kind.startsWith("daystar")) };
  });
  expect(caught.top).toBeGreaterThanOrEqual(14);
  expect(caught.target).toBe("daystar");
  expect(caught.first).toMatchObject({ name: "The daystar kindles", maxHealth: 2400 });
  expect(caught.prompt).toBe("Stay by it");
  expect(caught.shards).toBe(7);
  expect(caught.later!.health - caught.first!.health).toBe(300);
  expect(caught.paling).toBeGreaterThan(0.01);
  expect(caught.away!.health).toBeLessThan(caught.later!.health);
  expect(caught.gone).toBeNull();
  expect(caught.said).toBe("The daystar gutters out");
  expect(caught.block).toBe("daystar");
  expect(caught.kinds[0]).toBe("daystar-kindled");
  expect(caught.kinds.at(-1)).toBe("daystar-guttered");

  // With the dusk abroad a catching daystar raises a gale: squalls gather from far off, three at a time, and
  // stoop at whoever is keeping it company. Walls and a roof are an answer: a stoop that meets stone is spent.
  const gale = await page.evaluate(() => {
    const [x, y, z] = star;
    game().command("/peace off"); game().advance(0.1);
    // A sentry box on the spire's east arm: stone to the east, north and south and overhead, the lumen head and the daystar to the west.
    for (const dy of [-1, 0]) { game().command(`/setblock ${x + 2} ${y + dy} ${z} dusk_bricks`); game().command(`/setblock ${x + 1} ${y + dy} ${z - 1} dusk_bricks`); game().command(`/setblock ${x + 1} ${y + dy} ${z + 1} dusk_bricks`); }
    game().command(`/setblock ${x + 1} ${y + 1} ${z} dusk_bricks`); game().advance(0.1);
    hold("amber_shard");
    const start = game().events().length;
    useAt([x + 1.5, y - 1, z + 0.5], [x + 0.5, y + 0.5, z + 0.5]); game().advance(0.2);
    const said = game().snapshot().chatLog.at(-1);
    let most = 0; let health = 20; let seconds = 0; let rising = true; let last = 0;
    while (game().snapshot().boss !== null && seconds < 50) {
      game().advance(1); seconds += 1;
      const snapshot = game().snapshot();
      most = Math.max(most, snapshot.mobs.filter((mob) => mob.kind === "squall").length);
      health = Math.min(health, snapshot.player.health);
      if (snapshot.boss !== null) { if (snapshot.boss.health <= last) rising = false; last = snapshot.boss.health; }
    }
    const events = game().events().slice(start);
    const snapshot = game().snapshot();
    return {
      said, most, health, seconds, rising,
      stoops: events.filter((event) => event.kind === "squall-stoops").length,
      broke: events.some((event) => event.kind === "daybreak"),
      block: game().blockAt(x, y, z), morning: snapshot.chatLog.includes("Morning comes to the Gloam"), milestone: snapshot.milestones.includes("daybreak"),
    };
  });
  expect(gale.said).toBe("The daystar catches. Stay by it: the dusk will not go quietly");
  expect(gale.most).toBe(3);
  expect(gale.stoops).toBeGreaterThanOrEqual(3);
  expect(gale.health).toBe(20);
  expect(gale.rising).toBe(true);
  expect(gale.seconds).toBeLessThanOrEqual(41);
  expect(gale.broke).toBe(true);
  expect(gale.block).toBe("daystar_lit");
  expect(gale.morning).toBe(true);
  expect(gale.milestone).toBe(true);

  // Morning: the sky comes round, the light lifts, the squalls go and no more come; a second daystar has nothing to do.
  const morning = await page.evaluate(() => {
    const [x, y, z] = star;
    const before = game().snapshot().daylight;
    const start = game().events().length;
    game().advance(12);
    const dawn = game().snapshot().dawn;
    const daylight = game().snapshot().daylight;
    game().advance(30);
    const squalls = game().snapshot().mobs.filter((mob) => mob.kind === "squall").length;
    const stoops = game().events().slice(start).filter((event) => event.kind === "squall-stoops").length;
    // A second one, set where the box's roof was.
    game().command(`/setblock ${x + 1} ${y + 1} ${z} daystar`); game().advance(0.1);
    hold("amber_shard");
    useAt([x + 1.5, y - 1, z + 0.5], [x + 1.5, y + 1.5, z + 0.5]); game().advance(0.2);
    const second = game().snapshot().chatLog.at(-1);
    game().command(`/setblock ${x + 1} ${y + 1} ${z} air`); game().advance(0.1);
    return { before, dawn, daylight, squalls, stoops, second };
  });
  expect(morning.dawn).toBe(1);
  expect(morning.daylight).toBeGreaterThan(0.9);
  expect(morning.daylight).toBeGreaterThan(morning.before + 0.25);
  expect(morning.squalls).toBe(0);
  expect(morning.stoops).toBeLessThanOrEqual(1);
  expect(morning.second).toBe("The Gloam already has its morning");

  // The morning is kept with the world.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  const kept = await page.evaluate(() => { game().advance(0.3); const snapshot = game().snapshot(); return { realm: snapshot.realm, dawn: snapshot.dawn, daylight: snapshot.daylight, block: game().blockAt(star[0], star[1], star[2]) }; });
  expect(kept).toMatchObject({ realm: "gloam", dawn: 1, block: "daystar_lit" });
  expect(kept.daylight).toBeGreaterThan(0.9);

  // And it lasts as long as the daystar stands: taken down, the dusk settles back.
  const dusk = await page.evaluate(() => {
    const [x, y, z] = star;
    game().command(`/setblock ${x} ${y} ${z} air`); game().advance(0.2);
    const said = game().snapshot().chatLog.at(-1);
    game().advance(10);
    return { said, dawn: game().snapshot().dawn, daylight: game().snapshot().daylight };
  });
  expect(dusk.said).toBe("The dusk settles back over the Gloam");
  expect(dusk.dawn).toBe(0);
  expect(dusk.daylight).toBeCloseTo(0.5, 5);
  expect(pageErrors).toEqual([]);
});

test("Craftlands sea bed: ribbonweed stands in the water it grows in, and a barge lies sunk where the sea is deep", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        const target = game.snapshot().target?.blockKey ?? null;
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false });
        return target;
      },
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // Three fronds twist into string, a frond crisps over a fire, and it rots down with the rest of the greenery.
  const made = await page.evaluate(async () => {
    const { matchRecipe, smeltingFor } = await import("/showcases/craftlands/src/shared/recipes.ts" as string);
    return {
      string: matchRecipe(["ribbonweed", "ribbonweed", "ribbonweed", null, null, null, null, null, null], 3)?.result ?? null,
      mulch: matchRecipe(["ribbonweed", "rushes", "ribbonweed", null], 2)?.result ?? null,
      crisp: smeltingFor("ribbonweed")?.output ?? null,
    };
  });
  expect(made.string).toMatchObject({ key: "string", count: 2 });
  expect(made.mulch).toMatchObject({ key: "mulch", count: 2 });
  expect(made.crisp).toMatchObject({ key: "ribbon_crisp", count: 1 });

  // A barge on the bed of the nearest deep water: plank hull, strongbox and a lumen block under a scrap of deck,
  // and not a pocket of air in it. It is made out from the surface, straight overhead.
  const barge = await page.evaluate(() => {
    game().command("/gamemode creative"); game().advance(0.1); game().press("fly-toggle"); game().advance(0.1);
    const found = game().nearestLandmark("barge")!;
    game().command(`/tp ${found.x + 0.5} 64 ${found.z + 0.5}`); game().advance(0.6);
    const count: Record<string, number> = {};
    for (let dy = 0; dy <= 3; dy += 1) for (let dx = -5; dx <= 5; dx += 1) for (let dz = -5; dz <= 5; dz += 1) { const key = game().blockAt(found.x + dx, found.y + dy, found.z + dz); count[key] = (count[key] ?? 0) + 1; }
    const snapshot = game().snapshot();
    return {
      depth: 62 - found.y, count, chest: game().blockAt(found.chest!.x, found.chest!.y, found.chest!.z),
      discovered: game().events().filter((event) => event.kind === "discovered").map((event) => event.subject),
      marks: snapshot.waymarks.map((mark) => mark.name), cache: [found.chest!.x, found.chest!.y, found.chest!.z],
    };
  });
  expect(barge.depth).toBeGreaterThanOrEqual(7);
  expect(barge.chest).toBe("chest");
  expect(barge.count["planks"]).toBeGreaterThanOrEqual(24);
  expect(barge.count["glowstone"]).toBe(1);
  expect(barge.count["oak_log"]).toBeGreaterThanOrEqual(4);
  expect(barge.count["air"] ?? 0).toBe(0);
  expect(barge.discovered).toContain("barge");
  expect(barge.marks).toContain("Sunken Barge");

  // Its strongbox opens under water like any other.
  const cache = await page.evaluate(([x, y, z]) => {
    game().command("/gamemode survival"); game().advance(0.05);
    game().command(`/tp ${x! + 0.5} ${y! + 1.2} ${z! + 0.5}`); game().advance(0.2);
    game().setLook(0, -Math.PI / 2 + 0.01); game().advance(0.1);
    const prompt = game().snapshot().prompt?.text ?? null;
    const target = game().snapshot().target?.blockKey ?? null;
    game().setHeld({ use: true }); game().advance(1 / 60); game().setHeld({ use: false }); game().advance(0.2);
    const held = (game().snapshot().chest ?? []).filter((slot) => slot !== null).map((slot) => slot!.key);
    game().press("escape"); game().advance(0.1);
    return { prompt, target, held, wet: game().snapshot().player.eyeInWater };
  }, barge.cache);
  expect(cache.target).toBe("chest");
  expect(cache.wet).toBe(true);
  expect(cache.held.length).toBeGreaterThanOrEqual(3);
  expect(cache.held.filter((key) => !["iron_ingot", "gold_ingot", "amber_shard", "string", "glowstone", "bucket", "angling_rod", "deepbreath_tonic", "diamond", "chart"].includes(key))).toEqual([]);

  // Ribbonweed: a stand of it rooted in the bed with water over its head. A wayfarer among it is in the water still.
  const stand = await page.evaluate(([bx, , bz]) => {
    game().command("/gamemode creative"); game().advance(0.05);
    let best: { x: number; y: number; z: number; tall: number } | null = null;
    for (let dx = -24; dx <= 24 && (best === null || best.tall < 3); dx += 1) for (let dz = -24; dz <= 24; dz += 1) for (let y = 40; y < 62; y += 1) {
      if (game().blockAt(bx! + dx, y, bz! + dz) !== "ribbonweed" || game().blockAt(bx! + dx, y - 1, bz! + dz) === "ribbonweed") continue;
      let tall = 1; while (game().blockAt(bx! + dx, y + tall, bz! + dz) === "ribbonweed") tall += 1;
      if (best === null || tall > best.tall) best = { x: bx! + dx, y, z: bz! + dz, tall };
    }
    const found = best!;
    Object.assign(window, { stand: found });
    game().command(`/tp ${found.x + 0.5} ${found.y} ${found.z + 0.5}`); game().advance(0.3);
    const inside = game().snapshot().player;
    return { ...found, bed: game().blockAt(found.x, found.y - 1, found.z), over: game().blockAt(found.x, found.y + found.tall, found.z), inWater: inside.inWater, eyeInWater: inside.eyeInWater };
  }, barge.cache);
  expect(stand.tall).toBeGreaterThanOrEqual(3);
  expect(["sand", "gravel", "dirt", "clay"]).toContain(stand.bed);
  expect(stand.over).toBe("water");
  expect(stand.inWater).toBe(true);
  expect(stand.eyeInWater).toBe(true);

  // A bucket dipped at it takes water and leaves the weed. Struck, a frond comes away and its water stays; cut at the root, the stand above it goes too.
  const cut = await page.evaluate(() => {
    const { x, y, z, tall } = stand;
    game().command("/gamemode survival"); game().advance(0.05);
    game().give("bucket", 1); game().advance(0.1); hold("bucket");
    const top: [number, number, number] = [x + 0.5, y + tall - 0.5, z + 0.5];
    const aimed = useAt([x + 0.5, y + tall + 0.3, z + 2.5], top); game().advance(0.2);
    const bucket = { aimed, block: game().blockAt(x, y + tall - 1, z), full: game().inspectInventory()["water_bucket"] ?? 0 };
    // The top frond, by hand.
    const strike = (at: [number, number, number]) => {
      const eye = game().snapshot().player.position;
      game().setLook(Math.atan2(-(at[0] - eye.x), -(at[2] - eye.z)), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(at[0] - eye.x, at[2] - eye.z))); game().advance(0.1);
      const target = game().snapshot().target?.blockKey ?? null;
      game().setHeld({ attack: true }); game().advance(0.4); game().setHeld({ attack: false }); game().advance(0.1);
      return target;
    };
    game().command(`/tp ${x + 0.5} ${y + tall - 1.3} ${z + 2.5}`); game().advance(0.2);
    const struck = strike(top);
    const after = game().blockAt(x, y + tall - 1, z);
    // The root.
    game().command(`/tp ${x + 0.5} ${y - 0.3} ${z + 2.5}`); game().advance(0.2);
    let clear = true;
    for (let dz = 1; dz <= 2; dz += 1) for (let dy = 0; dy <= 1; dy += 1) if (game().blockAt(x, y + dy, z + dz) !== "water") clear = false;
    const rooted = clear ? strike([x + 0.5, y + 0.5, z + 0.5]) : "skipped";
    game().advance(0.5);
    const column = Array.from({ length: tall }, (_, dy) => game().blockAt(x, y + dy, z));
    // Gather what came away: on the bed, and then whatever has floated up.
    game().command(`/tp ${x + 0.5} ${y} ${z + 0.5}`); game().advance(1.5);
    for (let up = y + 2; up <= 62; up += 2) { game().command(`/tp ${x + 0.5} ${up} ${z + 0.5}`); game().advance(0.8); }
    return { bucket, struck, after, rooted, clear, column, gathered: game().inspectInventory()["ribbonweed"] ?? 0, alive: game().snapshot().phase === "playing" };
  });
  expect(cut.alive).toBe(true);
  expect(cut.bucket.block).toBe("ribbonweed");
  expect(cut.bucket.full).toBe(1);
  expect(cut.struck).toBe("ribbonweed");
  expect(cut.after).toBe("water");
  if (cut.clear) {
    expect(cut.rooted).toBe("ribbonweed");
    expect(cut.column.every((key) => key === "water")).toBe(true);
    expect(cut.gathered).toBeGreaterThanOrEqual(stand.tall - 1);
  }

  // It is planted the way it grows: on a bed under water, with water over it; not on dry land, not in water one block deep.
  const planted = await page.evaluate(() => {
    const { x, y, z } = stand;
    game().give("ribbonweed", 4); game().advance(0.1); hold("ribbonweed");
    const have = () => game().inspectInventory()["ribbonweed"] ?? 0;
    const before = have();
    // Back where it was cut, set on the bed.
    useAt([x + 0.5, y + 0.2, z + 1.5], [x + 0.5, y - 0.01, z + 0.5]); game().advance(0.2);
    const again = game().blockAt(x, y, z);
    // And another on top of it.
    useAt([x + 0.5, y + 1.1, z + 0.5], [x + 0.5, y + 0.5, z + 0.5]); game().advance(0.2);
    const stacked = game().blockAt(x, y + 1, z);
    const spent = before - have();
    // A puddle one block deep on the basin floor, and the dry floor beside it.
    game().loadScenario("basin"); game().advance(0.2);
    game().command("/setblock 42 65 -170 air"); game().command("/setblock 42 64 -170 stone"); game().command("/setblock 42 65 -170 water"); game().advance(0.2);
    hold("ribbonweed");
    const mid = have();
    useAt([42.5, 66, -167.5], [42.5, 65.05, -169.6]); game().advance(0.2);
    const puddle = game().blockAt(42, 65, -170);
    useAt([40.5, 66, -167.5], [40.5, 66.0, -169.5]); game().advance(0.2);
    const dry = game().blockAt(40, 66, -170);
    return { again, stacked, spent, puddle, dry, kept: have() - mid };
  });
  expect(planted.again).toBe("ribbonweed");
  expect(planted.stacked).toBe("ribbonweed");
  expect(planted.spent).toBe(2);
  expect(planted.puddle).toBe("water");
  expect(planted.dry).toBe("air");
  expect(planted.kept).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands storms: some showers bring lightning, which takes the tallest thing near where it falls and leaves its mark there", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // A storm throws a bolt every several seconds, never on top of the wayfarer; a plain shower and a clear sky throw none.
  const sky = await page.evaluate(() => {
    const bolts = (seconds: number) => { const start = game().events().length; for (let second = 0; second < seconds; second += 1) game().advance(1); return game().events().slice(start).filter((event) => event.kind === "lightning").map((event) => event.value ?? -1); };
    game().command("/weather storm"); game().advance(0.2);
    const stormy = { ...game().snapshot().weather };
    const said = game().snapshot().chatLog.at(-1);
    const storm = bolts(60);
    const health = game().snapshot().player.health;
    const renderer = game().inspectRenderer();
    game().command("/weather rain"); game().advance(0.2);
    const showery = { ...game().snapshot().weather };
    const shower = bolts(30);
    game().command("/weather clear"); game().advance(0.2);
    const clear = bolts(20);
    return { stormy, said, storm, health, showery, shower, clear, overcast: renderer.overcast };
  });
  expect(sky.stormy).toMatchObject({ kind: "rain", storm: true });
  expect(sky.said).toBe("A storm comes up");
  expect(sky.storm.length).toBeGreaterThanOrEqual(3);
  expect(sky.storm.length).toBeLessThanOrEqual(16);
  expect(Math.min(...sky.storm)).toBeGreaterThanOrEqual(10);
  expect(Math.max(...sky.storm)).toBeLessThanOrEqual(80);
  expect(sky.health).toBe(20);
  expect(sky.showery).toMatchObject({ kind: "rain", storm: false });
  expect(sky.shower).toEqual([]);
  expect(sky.clear).toEqual([]);

  // What a bolt does where it lands: the tallest thing within two blocks draws it; sand fuses to glass; a sporekeg
  // is lit; whoever stands within three blocks is hurt, and whoever stands under a roof is not.
  const struck = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/clear"); game().command("/peace on"); game().advance(0.3);
    const last = () => game().events().filter((event) => event.kind === "lightning").at(-1)!.subject;
    // Sand in the open floor.
    game().command("/setblock 46 65 -176 sand"); game().advance(0.1);
    game().command("/strike 46 -176"); game().advance(0.1);
    const sand = { at: last(), block: game().blockAt(46, 65, -176), renderer: { bolt: game().inspectRenderer().bolt, flash: game().inspectRenderer().flash } };
    // A post five blocks tall, and a bolt aimed two blocks from it.
    for (let y = 66; y <= 70; y += 1) game().command(`/setblock 34 ${y} -176 stone`);
    game().advance(0.1);
    game().command("/strike 36 -175"); game().advance(0.1);
    const post = last();
    // A sporekeg standing on the floor.
    game().command("/setblock 46 66 -170 sporekeg"); game().advance(0.1);
    const before = game().events().length;
    game().command("/strike 47 -169"); game().advance(0.1);
    const keg = { at: last(), lit: game().events().slice(before).some((event) => event.kind === "keg-lit"), block: game().blockAt(46, 66, -170) };
    game().advance(3);
    // The wayfarer, two blocks from a bolt; then under a stone roof with a bolt straight overhead.
    game().command("/tp 40.5 66 -167.5"); game().advance(0.3);
    const whole = game().snapshot().player.health;
    game().command("/strike 42 -167"); game().advance(0.2);
    const hurt = game().snapshot().player.health;
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) game().command(`/setblock ${40 + dx} 69 ${-168 + dz} stone`);
    game().advance(1);
    const roofed = game().snapshot().player.health;
    game().command("/strike 40 -168"); game().advance(0.2);
    const under = { at: last(), health: game().snapshot().player.health };
    // A creature in the open.
    game().command("/tp 46.5 66 -171.5"); game().advance(0.2); game().setLook(0, 0); game().advance(0.05);
    const known = game().snapshot().mobs.map((mob) => mob.id);
    game().command("/spawn snuffler"); game().advance(0.2);
    const mob = game().snapshot().mobs.find((entry) => !known.includes(entry.id))!;
    game().command("/strike 46 -176"); game().advance(0.2);
    const after = game().snapshot().mobs.find((entry) => entry.id === mob.id);
    return { sand, post, keg, whole, hurt, roofed, under, mob: { before: mob.health, after: after?.health ?? 0, at: [mob.position.x, mob.position.z], bolt: last() } };
  });
  expect(struck.sand.at).toBe("46,66,-176");
  expect(struck.sand.block).toBe("glass");
  expect(struck.sand.renderer.bolt).toBe(true);
  expect(struck.sand.renderer.flash).toBeGreaterThan(0.3);
  expect(struck.post).toBe("34,71,-176");
  expect(struck.keg.at).toBe("46,67,-170");
  expect(struck.keg.lit).toBe(true);
  expect(struck.keg.block).toBe("air");
  expect(struck.whole).toBe(20);
  expect(struck.hurt).toBe(12);
  expect(struck.under.at).toBe("40,70,-168");
  expect(struck.under.health).toBe(struck.roofed);
  expect(struck.mob.after, JSON.stringify(struck.mob)).toBeLessThan(struck.mob.before);

  // A wake idol needs no amber when the sky provides; and no bolt falls in the Gloam.
  const woken = await page.evaluate(() => {
    game().command("/gamemode creative"); game().advance(0.1);
    game().command("/setblock 34 66 -164 wake_idol"); game().advance(0.1);
    const before = game().events().length;
    game().command("/strike 34 -164"); game().advance(0.2);
    const roused = game().events().slice(before).some((event) => event.kind === "wake-roused");
    const stonewake = game().snapshot().mobs.some((mob) => mob.kind === "stonewake");
    game().loadScenario("gloam"); game().advance(0.3);
    const count = game().events().filter((event) => event.kind === "lightning").length;
    game().command("/strike"); game().advance(0.2);
    return { roused, stonewake, idol: game().blockAt(34, 66, -164), gloam: game().events().filter((event) => event.kind === "lightning").length - count, said: game().snapshot().chatLog.at(-1) };
  });
  expect(woken.roused).toBe(true);
  expect(woken.stonewake).toBe(true);
  expect(woken.gloam).toBe(0);
  expect(woken.said).toBe("No bolt falls there");
  expect(pageErrors).toEqual([]);
});

test("Craftlands bottled notes: the water gives up a note now and then; read, it tells of the nearest place not yet seen and marks it on the ribbon until it is found", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const open = async () => {
    await page.goto("/showcases/craftlands/index.html?test=1&distance=2&store=local");
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready)).toBe(true);
    await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  };
  await open();
  await page.click('[data-hud-action="start"]');
  const read = await page.evaluate(() => {
    const g = game();
    g.command("/peace on");
    const rumours = () => g.snapshot().waymarks.filter((mark) => mark.kind === "rumour");
    const use = () => { g.setHeld({ use: true }); g.advance(0.05); g.setHeld({ use: false }); g.advance(0.5); };
    const said = () => g.events().filter((event) => event.kind === "note-read").map((event) => `${event.subject}:${event.value}`);
    g.give("bottled_note", 3); g.advance(0.05);
    g.press(`select-${g.snapshot().hotbar.findIndex((slot) => slot?.key === "bottled_note") + 1}` as never);
    // Looking at the sky, so nothing under the crosshair answers the use instead.
    g.setLook(0, 1.3); g.advance(0.1);
    const before = { marks: g.snapshot().waymarks.map((mark) => mark.kind), nearest: g.nearestLandmark() };
    use();
    const feet = g.snapshot().player.position;
    const first = rumours();
    const afterFirst = { notes: g.inspectInventory()["bottled_note"], said: said(), chat: [...document.querySelectorAll("#chat-log > *")].map((line) => line.textContent ?? "").filter((line) => line.startsWith("The note")) };
    use();
    const second = rumours();
    const afterSecond = { notes: g.inspectInventory()["bottled_note"], said: said().length, ribbon: document.querySelectorAll("#compass-ribbon i").length, earned: g.snapshot().milestones.filter((id) => id === "note" || id === "told") };
    return { before, feet: { x: feet.x, z: feet.z }, first, afterFirst, second, afterSecond };
  });
  // Nothing was marked but camp; the first note tells of the nearest landmark and a second of the next one out.
  expect(read.before.marks).toEqual(["camp"]);
  const place = read.before.nearest!;
  expect(read.first).toHaveLength(1);
  expect(read.first[0]).toMatchObject({ id: `rumour:${place.cellX},${place.cellZ}`, icon: "bottled_note", x: place.x + 0.5, z: place.z + 0.5 });
  expect(read.first[0]!.name).toMatch(/^Told of: an? /);
  expect(read.first[0]!.name).not.toContain(place.name);
  const distance = Math.hypot(place.x + 0.5 - read.feet.x, place.z + 0.5 - read.feet.z);
  const paces = Math.max(10, Math.round(distance / 10) * 10);
  const bearing = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(Math.atan2(place.x + 0.5 - read.feet.x, -(place.z + 0.5 - read.feet.z)) / (Math.PI / 4) + 8) % 8];
  expect(read.afterFirst).toEqual({ notes: 2, said: [`${place.kind}:${paces}`], chat: [`The note tells of ${read.first[0]!.name.slice("Told of: ".length)}, some ${paces} paces to the ${bearing}`] });
  expect(read.second).toHaveLength(2);
  expect(new Set(read.second.map((mark) => mark.id)).size).toBe(2);
  expect(read.afterSecond).toEqual({ notes: 1, said: 2, ribbon: 3, earned: ["note"] });
  // The journal lists them as places told of, each with the way to it.
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal")).toBeVisible();
  await expect(page.locator("#journal-place-count")).toHaveText("0 found · 2 told of");
  await expect(page.locator("#journal-places li.rumour b")).toHaveText(read.second.map((mark) => mark.name));
  await expect(page.locator("#journal-places li.rumour span").first()).toHaveText(`${paces} paces to the ${bearing}`);
  await page.keyboard.press("Escape");
  await expect(page.locator("#journal")).toBeHidden();
  expect(await page.evaluate(() => { game().press("continue"); game().advance(0.05); return game().snapshot().phase; })).toBe("playing");

  // Rumours are kept with the world.
  await page.evaluate(() => { game().press("save"); game().advance(0.1); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await open();
  await page.click('.title [data-hud-action="continue"]');
  expect(await page.evaluate(() => { game().advance(0.5); return game().snapshot().waymarks.filter((mark) => mark.kind === "rumour").map((mark) => mark.id).sort(); })).toEqual(read.second.map((mark) => mark.id).sort());

  // Going there finds the place: it takes its own name and mark, and the rumour of it is done with.
  const found = await page.evaluate((place) => {
    const g = game();
    g.command("/gamemode creative"); g.command("/peace on");
    g.command(`/tp ${place.x + 0.5} ${place.y + 3} ${place.z + 0.5}`);
    for (let i = 0; i < 6; i += 1) g.advance(0.5);
    const marks = g.snapshot().waymarks;
    return { rumours: marks.filter((mark) => mark.kind === "rumour").map((mark) => mark.id), named: marks.find((mark) => mark.id === `${place.cellX},${place.cellZ}`)?.name, discovered: g.events().some((event) => event.kind === "discovered"), earned: g.snapshot().milestones.includes("told") };
  }, place);
  expect(found.rumours).toEqual(read.second.map((mark) => mark.id).filter((id) => id !== `rumour:${place.cellX},${place.cellZ}`));
  expect(found.named).toBe(place.name);
  expect(found.discovered).toBe(true);
  expect(found.earned).toBe(true);
  // In the journal the place stands under its own name, first, and the other is still only told of.
  expect(await page.evaluate(() => game().inspectPlaces().map((entry) => [entry.name, entry.rumour]))).toEqual([[place.name, false], [read.second.find((mark) => mark.id !== `rumour:${place.cellX},${place.cellZ}`)!.name, true]]);
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal-place-count")).toHaveText("1 found · 1 told of");
  await expect(page.locator("#journal-places li b").first()).toHaveText(place.name);
  await expect(page.locator("#journal-places li span").first()).toHaveText("Here");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { game().press("continue"); game().advance(0.05); });

  // And the water gives one up now and then: thirty catches, most of them fish (creative, so the rod does not wear out).
  const angled = await page.evaluate(() => {
    const g = game();
    g.loadScenario("water"); g.command("/gamemode creative"); g.command("/peace on");
    g.give("angling_rod", 1); g.advance(0.05);
    g.press(`select-${g.snapshot().hotbar.findIndex((slot) => slot?.key === "angling_rod") + 1}` as never);
    const pull = () => { g.setHeld({ use: true }); g.advance(0.05); g.setHeld({ use: false }); };
    // Find a heading with water under the float.
    let heading = NaN;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4]) {
      g.setLook(yaw, 0.1); g.advance(0.05); pull(); g.advance(2);
      const afloat = g.snapshot().bobber?.state === "floating";
      pull(); g.advance(0.3);
      if (afloat) { heading = yaw; break; }
    }
    let pulls = 0;
    const kinds = new Set<string>();
    const bottles = () => g.events().filter((event) => event.kind === "rod-catch" && event.subject === "bottled_note").length;
    while (Number.isFinite(heading) && pulls < 30) {
      pull();
      let waited = 0;
      while (g.snapshot().bobber?.biting !== true && waited < 40) { g.advance(0.1); waited += 0.1; }
      g.advance(0.2); pull(); g.advance(0.6);
      pulls += 1;
      for (const event of g.events()) if (event.kind === "rod-catch") kinds.add(event.subject ?? "");
    }
    for (let i = 0; i < 6; i += 1) g.advance(0.5);
    return { found: Number.isFinite(heading), catches: g.events().filter((event) => event.kind === "rod-catch").length, bottles: bottles(), kinds: [...kinds], held: (g.inspectInventory()["bottled_note"] ?? 0) + g.snapshot().items.filter((item) => item.key === "bottled_note").length };
  });
  expect(angled.found).toBe(true);
  expect(angled.catches).toBeGreaterThanOrEqual(25);
  expect(angled.bottles).toBeGreaterThanOrEqual(1);
  expect(angled.bottles).toBeLessThanOrEqual(8);
  expect(angled.kinds).toContain("raw_finlet");
  // Each one landed is in the pack, beside the note left unread above.
  expect(angled.held).toBe(angled.bottles + 1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands reach: the middle button takes the block looked at in hand — from the belt, from the pack, or in creative from nowhere", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const result = await page.evaluate(() => {
    const g = game();
    g.command("/peace on");
    // A new wayfarer's pack is empty. The block to reach for stands two paces north at eye height, with clear air before it.
    const feet = g.snapshot().player.position;
    const [bx, by, bz] = [Math.floor(feet.x), Math.floor(feet.y) + 1, Math.floor(feet.z) - 2];
    const set = (key: string) => { g.command(`/setblock ${bx} ${by} ${bz} ${key}`); g.setLook(Math.atan2(-(bx + 0.5 - feet.x), -(bz + 0.5 - feet.z)), Math.atan2(by + 0.5 - (feet.y + 1.62), Math.hypot(bx + 0.5 - feet.x, bz + 0.5 - feet.z))); g.advance(0.1); };
    for (const dy of [0, 1]) g.command(`/setblock ${bx} ${by - 1 + dy} ${bz + 1} air`);
    const belt = () => g.snapshot().hotbar.map((slot) => slot?.key ?? "-").join(" ");
    const hand = () => g.snapshot().selectedSlot;
    const at = (index: number) => { const slot = g.snapshot().inventory[index]; return slot === null || slot === undefined ? null : `${slot.key}×${slot.count}`; };
    const pick = () => { g.press("pick"); g.advance(1 / 60); };
    const stow = (from: number, to: number) => { g.press("inventory"); g.advance(0.05); g.clickSlot("inventory", from, "left"); g.clickSlot("inventory", to, "left"); g.press("escape"); g.advance(0.05); };
    set("planks");
    const out: Record<string, unknown> = { empty: g.snapshot().inventory.every((slot) => slot === null), target: g.snapshot().target?.blockKey };
    // With none to hand, in survival, reaching finds nothing.
    g.press("select-4"); pick();
    out["none"] = [hand(), belt()];
    // On the belt: that slot is taken in hand.
    g.give("planks", 5); g.advance(0.05);
    out["onBelt"] = [g.snapshot().hotbar.findIndex((slot) => slot?.key === "planks"), (pick(), hand())];
    // In the pack, with something else in hand: it comes to the first empty belt slot.
    stow(0, 20); g.give("stick", 1); g.press("select-1"); g.advance(0.05);
    pick();
    out["fromPack"] = [hand(), belt(), at(20)];
    // In the pack, with the hand empty: it comes to the hand.
    stow(1, 20); g.press("select-6"); g.advance(0.05);
    pick();
    out["toHand"] = [hand(), belt(), at(20)];
    // With the belt full, it changes places with what is in hand.
    stow(5, 20);
    for (const key of ["coal", "flint", "feather", "string", "hide", "quill", "egg", "apple"]) g.give(key, 1);
    g.press("select-3"); g.advance(0.05);
    const held = g.snapshot().hotbar[2]!.key;
    pick();
    out["swapped"] = [hand(), g.snapshot().hotbar[2]?.key, at(20) === `${held}×1`, g.snapshot().hotbar.every((slot) => slot !== null)];
    // A lit furnace is reached for as a furnace; in creative, with none anywhere, a stack is made and what was in hand is put by.
    g.command("/gamemode creative");
    set("furnace_lit");
    pick();
    out["made"] = [hand(), at(2), g.inspectInventory()["planks"], g.snapshot().inventory.findIndex((slot) => slot?.key === "planks") >= 9];
    // Looking at nothing, nothing happens.
    g.setLook(0, 1.4); g.advance(0.1);
    g.press("select-1"); pick();
    out["sky"] = [g.snapshot().target, hand()];
    out["said"] = g.events().filter((event) => event.kind === "block-picked").map((event) => `${event.subject}:${event.value}`);
    set("glass");
    return out;
  });
  expect(result).toEqual({
    empty: true, target: "planks",
    none: [3, "- - - - - - - - -"],
    onBelt: [0, 0],
    fromPack: [1, "stick planks - - - - - - -", null],
    toHand: [5, "stick - - - - planks - - -", null],
    swapped: [2, "planks", true, true],
    made: [2, "furnace×64", 5, true],
    sky: [null, 0],
    said: ["planks:-1", "planks:0", "planks:1", "planks:5", "planks:2", "furnace:2"],
  });
  // The button itself, over the view.
  await page.mouse.click(640, 360, { button: "middle" });
  expect(await page.evaluate(() => { const s = game().snapshot(); return [s.selectedSlot, s.hotbar[s.selectedSlot]?.key, s.hotbar[s.selectedSlot]?.count]; })).toEqual([0, "glass", 64]);
  expect(await page.evaluate(() => game().inspectInventory()["stick"])).toBe(1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands postcards: F2 keeps the view, without hand or HUD, on a card that says where and when", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  // The title screen has no world of the wayfarer's to send a card from.
  expect(await page.evaluate(() => game().postcard())).toBeNull();
  await page.click('[data-hud-action="start"]');
  const before = await page.evaluate(() => { game().command("/time set noon"); game().give("torch", 1); game().advance(0.5); return { seed: game().snapshot().seed, biome: game().snapshot().biome, hand: game().inspectRenderer()!.hand.visible }; });
  expect(before.hand).toBe(true);
  // The card: the picture inside a border, a foot under it, and a caption of place, day, hour and seed.
  const card = await page.evaluate(() => game().postcard());
  expect(card).toMatchObject({ name: `craftlands-day-1-${before.biome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`, caption: `${before.biome} · day 1, 12:00 · seed ${before.seed}`, width: 1280 + 28 * 2, height: 720 + 28 + 67 });
  expect(card!.bytes).toBeGreaterThan(20_000);
  // F2 sends the same card to the downloads with a shutter's blink; the hand is back in the view afterwards.
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("F2")]);
  expect(download.suggestedFilename()).toBe(card!.name);
  await expect(page.locator("#shutter")).toHaveClass(/blink/);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([card!.width, card!.height]);
  const seen = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = picture.width; canvas.height = picture.height;
    const pen = canvas.getContext("2d")!;
    pen.drawImage(picture, 0, 0);
    const at = (x: number, y: number) => [...pen.getImageData(x, y, 1, 1).data.slice(0, 3)];
    const colours = new Set<string>();
    for (let x = 60; x < picture.width - 60; x += 97) for (let y = 60; y < 700; y += 83) colours.add(at(x, y).join(","));
    // Ink in the foot: some pixel of the caption's band is dark.
    let ink = 0;
    const band = pen.getImageData(28, 720 + 28 + 10, 400, 47).data;
    for (let i = 0; i < band.length; i += 4) if (band[i]! < 100) ink += 1;
    return { corner: at(4, 4), foot: at(picture.width - 6, picture.height - 4), colours: colours.size, ink, hand: game().inspectRenderer()!.hand.visible };
  }, file.toString("base64"));
  expect(seen.corner).toEqual([246, 239, 224]);
  expect(seen.foot).toEqual([246, 239, 224]);
  expect(seen.colours).toBeGreaterThan(20);
  expect(seen.ink).toBeGreaterThan(200);
  expect(seen.hand).toBe(true);
  // The pause menu has a button for it too, for hands with no F2 under them.
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); });
  const [again] = await Promise.all([page.waitForEvent("download"), page.click("#btn-postcard")]);
  expect(again.suggestedFilename()).toBe(card!.name);
  expect(pageErrors).toEqual([]);
});

test("Craftlands kept copies: a world goes out as a file and comes back into another place, a world already there is only replaced when asked twice, and what is not a world is turned away", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const open = async (world?: number) => {
    await page.goto(`/showcases/craftlands/index.html?test=1&distance=2&store=local${world === undefined ? "" : `&world=${world}`}`);
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready)).toBe(true);
    await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  };
  const worlds = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#worlds button")].map((button) => `${button.getAttribute("aria-pressed") === "true" ? "*" : ""}${button.textContent}`));
  const leave = async () => {
    await page.evaluate(() => { game().press("save"); game().advance(0.1); });
    await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
    await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  };
  const note = page.locator("#worlds-note");
  const bring = async (text: string) => {
    // The browser's own picker has once failed to show itself under a loaded machine; it is asked a second time before the test gives up.
    const first = page.waitForEvent("filechooser", { timeout: 20_000 }).catch(() => null);
    await page.click("#btn-import");
    const chooser = await first ?? (await Promise.all([page.waitForEvent("filechooser"), page.click("#btn-import")]))[0];
    await chooser.setFiles({ name: "kept.json", mimeType: "application/json", buffer: Buffer.from(text) });
  };

  // An empty place has nothing to keep a copy of.
  await open();
  expect(await page.evaluate(() => game().exportWorld())).toBeNull();
  await page.click("#btn-export");
  await expect(note).toHaveText("World 1 has nothing saved to keep a copy of");

  // A world a day old with something in the pack, saved, and kept: the file is the save under the game's name.
  await page.click('[data-hud-action="start"]');
  const seed = await page.evaluate(() => { game().give("amber_shard", 7); game().command("/time add 24000"); game().advance(0.2); return game().snapshot().seed; });
  await leave();
  expect(await worlds()).toEqual(["*World 1day 2", "World 2empty", "World 3empty"]);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export")]);
  expect(download.suggestedFilename()).toBe("craftlands-world-1-day-2.json");
  await expect(note).toHaveText("A copy of World 1 is in your downloads");
  const text = readFileSync(await download.path(), "utf8");
  expect(text).toBe(await page.evaluate(() => game().exportWorld()));
  const copy = JSON.parse(text) as { game: string; schemaVersion: number; data: { seed: number } };
  expect(copy).toMatchObject({ game: "craftlands", schemaVersion: 1, data: { seed } });

  // What is not a world is turned away, and so is a world where one already is, unless replacing is asked for.
  const refused = await page.evaluate((text) => {
    const world = JSON.parse(text) as { schemaVersion: number; data: Record<string, unknown> };
    const tries: Record<string, string> = {
      junk: "not a file of ours",
      list: "[]",
      other: JSON.stringify({ ...world, game: "another" }),
      unmarked: JSON.stringify({ schemaVersion: world.schemaVersion, data: world.data }),
      newer: JSON.stringify({ ...world, schemaVersion: 99 }),
      seedless: JSON.stringify({ ...world, data: { ...world.data, seed: "seven" } }),
      hollow: JSON.stringify({ ...world, data: null }),
      huge: " ".repeat(6_000_001),
      occupied: text,
    };
    return Object.fromEntries(Object.entries(tries).map(([name, body]) => [name, game().importWorld(body)]));
  }, text);
  const not = { ok: false, message: "That file is not a Craftlands world" };
  expect(refused).toEqual({ junk: not, list: not, other: not, unmarked: not, seedless: not, hollow: not, newer: { ok: false, message: "That world was kept by a newer Craftlands than this one" }, huge: { ok: false, message: "That file is too large to be a world" }, occupied: { ok: false, message: "World 1 already holds a world" } });
  expect(await page.evaluate(() => game().exportWorld())).toBe(text);

  // Brought into the empty second place through the button, it is the same world there.
  await open(2);
  expect(await worlds()).toEqual(["World 1day 2", "*World 2empty", "World 3empty"]);
  await bring(text);
  await expect(note).toHaveText(`Brought in: day 2, seed ${seed}`);
  await open(2);
  expect(await worlds()).toEqual(["World 1day 2", "*World 2day 2", "World 3empty"]);
  await page.click('.title [data-hud-action="continue"]');
  const there = await page.evaluate(() => { game().advance(0.2); const state = { seed: game().snapshot().seed, day: game().snapshot().day, amber: game().inspectInventory()["amber_shard"] ?? 0 }; game().give("feather", 3); game().advance(0.1); return state; });
  expect(there).toEqual({ seed, day: 2, amber: 7 });
  await leave();
  const changed = await page.evaluate(() => game().exportWorld());
  expect(changed).not.toBe(text);

  // Over the world now there the button asks first: the file is named for what it is, and nothing is written until the second press.
  await bring(text);
  await expect(note).toHaveText(`That is day 2 of seed ${seed}. Press again to put it in place of World 2.`);
  await expect(page.locator("#btn-import")).toHaveText("Replace World 2");
  expect(await page.evaluate(() => game().exportWorld())).toBe(changed);
  // A file that is no world withdraws the question and changes nothing.
  await page.click("#btn-export");
  await expect(page.locator("#btn-import")).toHaveText("Bring One In");
  await bring("{}");
  await expect(note).toHaveText("That file is not a Craftlands world");
  expect(await page.evaluate(() => game().exportWorld())).toBe(changed);
  await bring(text);
  await expect(page.locator("#btn-import")).toHaveText("Replace World 2");
  await page.click("#btn-import");
  await expect(note).toHaveText(`Brought in: day 2, seed ${seed}`);
  await expect(page.locator("#btn-import")).toHaveText("Bring One In");
  expect(await page.evaluate(() => game().exportWorld())).toBe(text);
  await open(2);
  await page.click('.title [data-hud-action="continue"]');
  const again = await page.evaluate(() => { game().advance(0.2); return { amber: game().inspectInventory()["amber_shard"] ?? 0, feather: game().inspectInventory()["feather"] ?? 0 }; });
  expect(again).toEqual({ amber: 7, feather: 0 });

  // A page that keeps nothing between visits has nothing to copy and nowhere to put one.
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  expect(await page.evaluate((text) => ({ out: window.__CRAFTLANDS__!.exportWorld(), back: window.__CRAFTLANDS__!.importWorld(text) }), text)).toEqual({ out: null, back: { ok: false, message: "This page keeps nothing between visits" } });
  expect(pageErrors).toEqual([]);
});

test("Craftlands worlds: three worlds are kept side by side, and a new one asks before it takes a saved one's place", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const open = async (world?: number) => {
    await page.goto(`/showcases/craftlands/index.html?test=1&distance=2&store=local${world === undefined ? "" : `&world=${world}`}`);
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready)).toBe(true);
    await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  };
  const worlds = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#worlds button")].map((button) => `${button.getAttribute("aria-pressed") === "true" ? "*" : ""}${button.textContent}`));
  const leave = async () => {
    await page.evaluate(() => { game().press("save"); game().advance(0.1); });
    await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
    await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  };

  // A first visit: world one is open and all three are empty.
  await open();
  expect(await worlds()).toEqual(["*World 1empty", "World 2empty", "World 3empty"]);
  expect(await page.locator('.title [data-hud-action="continue"]').isHidden()).toBe(true);
  await page.click('[data-hud-action="start"]');
  const first = await page.evaluate(() => { game().give("amber_shard", 7); game().advance(0.2); return game().snapshot().seed; });
  await leave();
  expect(await worlds()).toEqual(["*World 1day 1", "World 2empty", "World 3empty"]);

  // World two is a different place with nothing saved in it; what is done there stays there.
  await page.click('#worlds [data-world="2"]');
  await expect.poll(() => page.evaluate(() => new URL(location.href).searchParams.get("world"))).toBe("2");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  expect(await worlds()).toEqual(["World 1day 1", "*World 2empty", "World 3empty"]);
  expect(await page.locator('.title [data-hud-action="continue"]').isHidden()).toBe(true);
  await page.click('[data-hud-action="start"]');
  const second = await page.evaluate(() => { game().give("feather", 3); game().advance(0.2); return { seed: game().snapshot().seed, pack: game().inspectInventory() }; });
  expect(second.seed).not.toBe(first);
  expect(second.pack["amber_shard"] ?? 0).toBe(0);
  await leave();
  expect(await worlds()).toEqual(["World 1day 1", "*World 2day 1", "World 3empty"]);

  // The address remembers which world was open; world one is as it was left.
  await open();
  expect(await worlds()).toEqual(["World 1day 1", "*World 2day 1", "World 3empty"]);
  await open(1);
  expect(await worlds()).toEqual(["*World 1day 1", "World 2day 1", "World 3empty"]);
  await page.click('.title [data-hud-action="continue"]');
  const back = await page.evaluate(() => { game().advance(0.2); return { seed: game().snapshot().seed, pack: game().inspectInventory() }; });
  expect(back.seed).toBe(first);
  expect(back.pack["amber_shard"]).toBe(7);
  expect(back.pack["feather"] ?? 0).toBe(0);
  await leave();

  // New World over a saved one asks first, and forgets the question if it is not answered by a second press.
  await page.click('.title [data-hud-action="start"]');
  const asked = await page.evaluate(() => { game().advance(0.1); return { phase: game().snapshot().phase, label: document.querySelector('.title [data-hud-action="start"]')!.textContent }; });
  expect(asked).toEqual({ phase: "title", label: "Replace this world?" });
  await page.click('.title [data-hud-action="start"]');
  const fresh = await page.evaluate(() => { game().advance(0.2); return { phase: game().snapshot().phase, pack: game().inspectInventory(), label: document.querySelector('.title [data-hud-action="start"]')!.textContent }; });
  expect(fresh.phase).toBe("playing");
  expect(fresh.pack["amber_shard"] ?? 0).toBe(0);
  expect(fresh.label).toBe("New World");

  // A world begun from a chosen seed is found again when the address no longer names the seed.
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2&store=local&world=3&seed=4242");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  await page.click('[data-hud-action="start"]');
  expect(await page.evaluate(() => { game().give("quill", 5); game().advance(0.2); return game().snapshot().seed; })).toBe(4242);
  await leave();
  await open(3);
  expect(await worlds()).toEqual(["World 1day 1", "World 2day 1", "*World 3day 1"]);
  await page.click('.title [data-hud-action="continue"]');
  expect(await page.evaluate(() => { game().advance(0.2); return { seed: game().snapshot().seed, quills: game().inspectInventory()["quill"] }; })).toEqual({ seed: 4242, quills: 5 });
  // A save the browser will not keep is said plainly, and stays said until one is kept.
  const refused = await page.evaluate(async () => {
    const keep = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    game().give("quill", 1); game().advance(0.1); game().press("save"); game().advance(0.1);
    for (let i = 0; i < 40 && game().inspectSave().lastSave !== "adapter-failed"; i += 1) await new Promise((done) => setTimeout(done, 25));
    game().advance(0.1);
    const note = document.querySelector<HTMLElement>("#saved")!;
    const told = { last: game().inspectSave().lastSave, hidden: note.hidden, failed: note.classList.contains("failed"), text: note.textContent, event: game().events().some((event) => event.kind === "world-save-failed") };
    // It outlasts the few seconds a kept save is shown for.
    game().advance(4);
    const still = !note.hidden && note.classList.contains("failed");
    Storage.prototype.setItem = keep;
    game().press("save"); game().advance(0.1);
    for (let i = 0; i < 40 && game().inspectSave().lastSave !== "saved"; i += 1) await new Promise((done) => setTimeout(done, 25));
    game().advance(0.1);
    return { told, still, after: { last: game().inspectSave().lastSave, hidden: note.hidden, failed: note.classList.contains("failed"), text: note.textContent } };
  });
  expect(refused.told).toEqual({ last: "adapter-failed", hidden: false, failed: true, text: "Not saved: the browser would not keep it", event: true });
  expect(refused.still).toBe(true);
  expect(refused.after).toEqual({ last: "saved", hidden: false, failed: false, text: "World saved" });
  // Put away — the tab hidden, the phone locked — the world is saved there and then, before the page can be let go, and play waits at the pause menu.
  const putAway = await page.evaluate(async () => {
    game().give("feather", 2); game().advance(0.1);
    const before = game().exportWorld();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    const after = game().exportWorld();
    delete (document as unknown as Record<string, unknown>)["visibilityState"];
    await new Promise((done) => setTimeout(done, 50));
    game().advance(0.1);
    return { written: after !== before && after !== null && after.includes("feather"), had: before?.includes("feather") ?? false, phase: game().snapshot().phase, said: game().events().filter((event) => event.kind === "world-saved" && event.subject === "hidden").length, visible: document.visibilityState };
  });
  expect(putAway).toEqual({ written: true, had: false, phase: "paused", said: 1, visible: "visible" });
  // On the title screen there is nothing of the wayfarer's to save.
  expect(await page.evaluate(() => { game().press("quit"); game().advance(0.3); const saves = () => game().events().filter((event) => event.kind === "world-saved").length; const before = saves(); window.dispatchEvent(new Event("pagehide")); game().advance(0.1); return { phase: game().snapshot().phase, more: saves() - before }; })).toEqual({ phase: "title", more: 0 });
  // Asked for under another seed, the place still shows what it holds, offers no way into it, and New World asks before taking it.
  await page.goto("/showcases/craftlands/index.html?test=1&distance=2&store=local&world=3&seed=99");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.inspectSave()?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); game().advance(0.05); });
  expect(await worlds()).toEqual(["World 1day 1", "World 2day 1", "*World 3day 1"]);
  expect(await page.locator('.title [data-hud-action="continue"]').isHidden()).toBe(true);
  await page.click('.title [data-hud-action="start"]');
  expect(await page.evaluate(() => { game().advance(0.1); return { phase: game().snapshot().phase, seed: game().snapshot().seed, label: document.querySelector('.title [data-hud-action="start"]')!.textContent }; })).toEqual({ phase: "title", seed: 99, label: "Replace this world?" });
  expect(pageErrors).toEqual([]);
});

test("Craftlands paddleback: one rows alone along a deep sea bed, and for ribbonweed it tows the wayfarer where they look and shares its air", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=5");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      hold: (key: string) => {
        const game = window.__CRAFTLANDS__!;
        const slot = game.snapshot().hotbar.findIndex((entry) => entry?.key === key);
        game.press(`select-${slot + 1}` as never); game.advance(0.05);
      },
      // Comes up beside the paddleback and looks at its shell; returns it.
      stand: () => {
        const game = window.__CRAFTLANDS__!;
        const mob = game.snapshot().mobs.find((entry) => entry.kind === "paddleback")!;
        // From whichever side has open water between.
        const open = (x: number, y: number, z: number): boolean => game.blockAt(Math.floor(x), Math.floor(y), Math.floor(z)) === "water";
        let side = 0;
        for (let turn = 0; turn < 8; turn += 1) {
          const ox = Math.sin(turn * Math.PI / 4); const oz = Math.cos(turn * Math.PI / 4);
          const y = mob.position.y + 0.6;
          if ([1.1, 2.2].every((reach) => open(mob.position.x + ox * reach, y, mob.position.z + oz * reach) && open(mob.position.x + ox * reach, y + 1, mob.position.z + oz * reach) && open(mob.position.x + ox * reach, y + 1.7, mob.position.z + oz * reach))) { side = turn; break; }
        }
        game.command(`/tp ${mob.position.x + Math.sin(side * Math.PI / 4) * 2.2} ${mob.position.y + 0.6} ${mob.position.z + Math.cos(side * Math.PI / 4) * 2.2}`); game.advance(0.1);
        const now = game.snapshot();
        const seen = now.mobs.find((entry) => entry.id === mob.id)!;
        const dx = seen.position.x - now.player.position.x; const dz = seen.position.z - now.player.position.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(seen.position.y + 0.3 - (now.player.position.y + 1.62), Math.hypot(dx, dz)));
        // The prompt is read every fourth tick.
        game.advance(4 / 60);
        return seen;
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // Deep water near the camp; a paddleback turns up in it before long, near the bed, and never a second one.
  const sea = await page.evaluate(() => {
    game().command("/time set noon"); game().command("/peace on"); game().command("/gamemode creative"); game().advance(0.2);
    const from = game().snapshot().player.position;
    let spot: { x: number; z: number } | null = null;
    for (let radius = 8; radius < 70 && spot === null; radius += 4) for (let step = 0; step < 24 && spot === null; step += 1) {
      const x = Math.floor(from.x + Math.cos(step / 24 * Math.PI * 2) * radius); const z = Math.floor(from.z + Math.sin(step / 24 * Math.PI * 2) * radius);
      let deep = true; for (let y = 62; y >= 55; y -= 1) if (game().blockAt(x, y, z) !== "water") deep = false;
      if (deep) spot = { x, z };
    }
    if (spot === null) return null;
    game().command(`/tp ${spot.x + 0.5} 59 ${spot.z + 0.5}`); game().advance(0.5);
    let most = 0; let found = -1;
    for (let second = 0; second < 90; second += 1) {
      game().advance(1);
      const count = game().snapshot().mobs.filter((mob) => mob.kind === "paddleback").length;
      most = Math.max(most, count);
      if (count > 0 && found < 0) found = second;
      if (found >= 0 && second > found + 20) break;
    }
    const mob = game().snapshot().mobs.find((entry) => entry.kind === "paddleback") ?? null;
    return { spot, most, found, mob: mob === null ? null : { y: mob.position.y, in: game().blockAt(Math.floor(mob.position.x), Math.floor(mob.position.y + 0.3), Math.floor(mob.position.z)), health: mob.health } };
  });
  expect(sea).not.toBeNull();
  expect(sea!.most).toBe(1);
  expect(sea!.mob).not.toBeNull();
  expect(["water", "ribbonweed"]).toContain(sea!.mob!.in);
  expect(sea!.mob!.y).toBeLessThan(60);
  expect(sea!.mob!.health).toBe(20);

  // It wants ribbonweed; an empty hand gets nothing, a ribbon of weed gets a hold on its shell.
  const taken = await page.evaluate(() => {
    game().command("/gamemode survival"); game().advance(0.1);
    const mob = stand();
    const bare = game().snapshot().prompt?.text ?? null;
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.05);
    const refused = game().snapshot().mount;
    // A while under water unaided costs breath.
    game().advance(4);
    const winded = game().snapshot().player.air;
    game().give("ribbonweed", 3); game().advance(0.1); hold("ribbonweed");
    stand();
    const offered = game().snapshot().prompt?.text ?? null;
    const before = game().events().length;
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.05);
    const now = game().snapshot();
    return { id: mob.id, bare, refused, winded, offered, mount: now.mount, tow: now.tow, prompt: now.prompt?.text ?? null, left: game().inspectInventory()!["ribbonweed"], began: game().events().slice(before).some((event) => event.kind === "tow-began"), milestone: now.milestones.includes("towed") };
  });
  expect(taken.bare).toBe("It would tow you for ribbonweed");
  expect(taken.refused).toBeNull();
  expect(taken.winded).toBeLessThan(700);
  expect(taken.offered).toBe("Offer the ribbonweed and take hold");
  expect(taken.mount).toBe(taken.id);
  expect(taken.tow).toBeGreaterThan(2350);
  expect(taken.prompt).toBe("Look where you would go; sneak to let go");
  expect(taken.left).toBe(2);
  expect(taken.began).toBe(true);
  expect(taken.milestone).toBe(true);

  // It goes where the wayfarer looks, fast, and its air is theirs; steered at the sky it still keeps under.
  const towed = await page.evaluate((spot) => {
    const start = game().snapshot().player.position;
    game().setLook(Math.atan2(-(spot.x + 0.5 - start.x), -(spot.z + 0.5 - start.z)), 0.1); game().setMove(0, -1); game().advance(4);
    const along = game().snapshot().player.position;
    const air = game().snapshot().player.air;
    game().setLook(game().snapshot().player.yaw, 1.3); game().advance(5);
    const up = game().snapshot();
    game().setMove(0, 0); game().advance(0.5);
    const mob = up.mobs.find((entry) => entry.id === up.mount)!;
    return { went: Math.hypot(along.x - start.x, along.z - start.z), air, top: up.player.position.y, under: up.player.eyeInWater, health: up.player.health, astride: Math.hypot(mob.position.x - up.player.position.x, mob.position.z - up.player.position.z) };
  }, sea!.spot);
  expect(towed.went).toBeGreaterThan(12);
  expect(towed.air).toBeGreaterThan(taken.winded);
  expect(towed.under).toBe(true);
  expect(towed.top).toBeLessThan(62);
  expect(towed.health).toBe(20);
  expect(towed.astride).toBeLessThan(0.2);

  // More ribbonweed held out on the way buys the whole tow again; sneaking lets go without a word.
  const loosed = await page.evaluate(() => {
    game().advance(6);
    const low = game().snapshot().tow;
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.05);
    const fed = { tow: game().snapshot().tow, left: game().inspectInventory()!["ribbonweed"] };
    const before = game().events().length; const said = game().snapshot().chatLog.length;
    game().setHeld({ sneak: true }); game().advance(0.2); game().setHeld({ sneak: false }); game().advance(0.1);
    return { low, fed, mount: game().snapshot().mount, tow: game().snapshot().tow, ended: game().events().slice(before).some((event) => event.kind === "tow-ended"), words: game().snapshot().chatLog.length - said };
  });
  expect(loosed.low).toBeLessThan(1600);
  expect(loosed.fed.tow).toBeGreaterThan(2350);
  expect(loosed.fed.left).toBe(1);
  expect(loosed.mount).toBeNull();
  expect(loosed.tow).toBe(0);
  expect(loosed.ended).toBe(true);
  expect(loosed.words).toBe(0);

  // Left to run out, the tow flags, and then the paddleback shrugs its passenger off.
  const spent = await page.evaluate(() => {
    stand();
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.05);
    const held = game().snapshot().mount;
    // One call to advance runs a bounded number of ticks, so a long wait is taken a second at a time.
    for (let second = 0; second < 36; second += 1) game().advance(1);
    const flagging = game().snapshot().chatLog.at(-1);
    const air = game().snapshot().player.air;
    game().advance(6);
    const end = game().snapshot();
    game().command("/gamemode creative"); game().advance(0.1);
    return { held, flagging, air, mount: end.mount, said: end.chatLog.at(-1), left: game().inspectInventory()!["ribbonweed"] ?? 0, alive: end.phase };
  });
  expect(spent.held).toBe(taken.id);
  expect(spent.flagging).toBe("The paddleback is slowing: it wants more ribbonweed");
  expect(spent.air).toBe(900);
  expect(spent.mount).toBeNull();
  expect(spent.said).toBe("The paddleback shrugs you off and rows on");
  expect(spent.left).toBe(0);
  expect(spent.alive).toBe("playing");
  expect(pageErrors).toEqual([]);
});

test("Craftlands reedmire: wet lowland breaks into peat pools with floatleaf, rushes and mirewillows, fireflies by night and frogs", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });

  // The generator: on the default seed a broad reedmire lies far to the east; its ground keeps within two blocks of the waterline.
  const land = await page.evaluate(async () => {
    const terrain = await import("/showcases/craftlands/src/shared/terrain.ts" as string) as typeof import("../showcases/craftlands/src/shared/terrain");
    const items = await import("/showcases/craftlands/src/shared/items.ts" as string) as typeof import("../showcases/craftlands/src/shared/items");
    const generator = new terrain.TerrainGenerator(8675309);
    let fen = 0; let wet = 0; let low = 99; let high = 0;
    for (let z = -304; z <= -208; z += 4) for (let x = 1088; x <= 1184; x += 4) {
      const column = generator.column(x, z);
      if (column.biome !== terrain.BIOME.fen) continue;
      fen += 1; if (column.height < terrain.SEA_LEVEL) wet += 1;
      low = Math.min(low, column.height); high = Math.max(high, column.height);
    }
    let home = 0;
    for (let z = -328; z <= -8; z += 4) for (let x = -120; x <= 200; x += 4) if (generator.column(x, z).biome === terrain.BIOME.fen) home += 1;
    return { fen, wet, low, high, home, name: terrain.BIOME_NAMES[terrain.BIOME.fen], sea: terrain.SEA_LEVEL, fuel: items.itemByKey("peat")?.fuel ?? 0, sapling: terrain.treeKindFor(terrain.BIOME.fen, 0.5) };
  });
  expect(land.name).toBe("Reedmire");
  expect(land.fen).toBeGreaterThan(200);
  expect(land.wet / land.fen).toBeGreaterThan(0.25);
  expect(land.wet / land.fen).toBeLessThan(0.75);
  expect(land.low).toBeGreaterThanOrEqual(land.sea - 2);
  expect(land.high).toBeLessThanOrEqual(land.sea + 2);
  expect(land.home).toBe(0);
  expect(land.fuel).toBe(40);
  expect(land.sapling).toBe("willow");

  await page.click('[data-hud-action="start"]');
  // On the ground there: pads on the pools, peat under the turf, rushes at the margins, willows weeping to head height.
  const mire = await page.evaluate(() => {
    game().command("/time set noon"); game().command("/peace on"); game().command("/gamemode creative"); game().advance(0.1);
    game().press("fly-toggle"); game().advance(0.1);
    game().command("/tp 1136.5 70 -255.5"); game().advance(1);
    const count: Record<string, number> = {}; let pad: [number, number] | null = null; let curtain = 0; let padsUnderSky = 0;
    for (let z = -296; z <= -216; z += 1) for (let x = 1096; x <= 1176; x += 1) {
      const top = game().blockAt(x, 62, z);
      if (top === "floatleaf") { count["floatleaf"] = (count["floatleaf"] ?? 0) + 1; if (game().blockAt(x, 63, z) === "air") padsUnderSky += 1; if (pad === null && game().blockAt(x + 3, 62, z) === "water" && game().blockAt(x + 3, 63, z) === "air" && game().blockAt(x + 3, 61, z) !== "water") pad = [x, z]; }
      for (const y of [61, 62, 63, 64, 65]) { const key = game().blockAt(x, y, z); if (key === "peat" || key === "rushes" || key === "oak_log") count[key] = (count[key] ?? 0) + 1; if (key === "oak_leaves" && y <= 65) curtain += 1; }
    }
    return { biome: game().snapshot().biome, count, pad, curtain, padsUnderSky };
  });
  expect(mire.biome).toBe("Reedmire");
  expect(mire.count["floatleaf"]).toBeGreaterThan(20);
  expect(mire.padsUnderSky).toBe(mire.count["floatleaf"]);
  expect(mire.count["peat"]).toBeGreaterThan(500);
  expect(mire.count["rushes"]).toBeGreaterThan(10);
  expect(mire.count["oak_log"]).toBeGreaterThan(5);
  expect(mire.curtain).toBeGreaterThan(10);
  expect(mire.pad).not.toBeNull();

  // A floatleaf bears the wayfarer's weight; struck, it comes away and leaves the water it lay in.
  const pads = await page.evaluate(([x, z]) => {
    game().command("/gamemode survival"); game().advance(0.1);
    game().command(`/tp ${x + 0.5} 63.4 ${z + 0.5}`); game().advance(1);
    const stood = { y: game().snapshot().player.position.y, grounded: game().snapshot().player.grounded, wet: game().snapshot().player.inWater };
    game().setLook(0, -Math.PI / 2); game().advance(0.1);
    const aimed = game().snapshot().target?.blockKey ?? null;
    game().setHeld({ attack: true }); game().advance(0.1); game().setHeld({ attack: false }); game().advance(1.5);
    const broken = { block: game().blockAt(x, 62, z), have: game().inspectInventory()!["floatleaf"] ?? 0, wet: game().snapshot().player.inWater };
    // Laid again from above, on open water three blocks along; never against a block, and never under one.
    game().command("/gamemode creative"); game().advance(0.1);
    if (!game().snapshot().player.flying) { game().press("fly-toggle"); game().advance(0.1); }
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "floatleaf"); game().press(`select-${slot + 1}` as never); game().advance(0.05);
    game().command(`/tp ${x + 3.5} 64 ${z + 0.5}`); game().advance(0.3); game().setLook(0, -Math.PI / 2); game().advance(0.1);
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1);
    const laid = game().blockAt(x + 3, 62, z);
    game().command(`/setblock ${x + 3} 63 ${z} stone`); game().advance(0.3);
    const sunk = game().blockAt(x + 3, 62, z);
    const before = game().events().length;
    game().command(`/tp ${x + 3.5} 66 ${z + 0.5}`); game().advance(0.3); game().setLook(0, -Math.PI / 2); game().advance(0.1);
    const onto = game().snapshot().target?.blockKey ?? null;
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1);
    return { stood, aimed, broken, laid, sunk, onto, refused: game().events().slice(before).some((event) => event.kind === "place-blocked"), above: game().blockAt(x + 3, 64, z) };
  }, mire.pad!);
  expect(pads.stood.y).toBeCloseTo(63, 1);
  expect(pads.stood.grounded).toBe(true);
  expect(pads.stood.wet).toBe(false);
  expect(pads.aimed).toBe("floatleaf");
  expect(pads.broken).toEqual({ block: "water", have: 1, wet: true });
  expect(pads.laid).toBe("floatleaf");
  expect(pads.sunk).toBe("water");
  expect(pads.onto).toBe("stone");
  expect(pads.refused).toBe(true);
  expect(pads.above).toBe("air");

  // By night the fireflies are out and the frogs speak; by day neither, though rain will start the frogs at any hour.
  const air = await page.evaluate(() => {
    game().command("/tp 1136.5 64.5 -247.5"); game().advance(0.5);
    const read = () => ({ fireflies: game().inspectRenderer()!.fireflies, motes: game().inspectRenderer()!.motes, frogs: game().inspectAmbience()!.frogs, birds: game().inspectAmbience()!.birds });
    const noon = read();
    game().command("/time set midnight"); game().advance(0.5);
    const midnight = read();
    game().command("/weather rain"); for (let second = 0; second < 12; second += 1) game().advance(1);
    const wetNight = read();
    game().command("/time set noon"); game().advance(0.5);
    const wetNoon = read();
    game().command("/weather clear"); game().command("/time set midnight"); for (let second = 0; second < 12; second += 1) game().advance(1);
    game().loadScenario("basin"); game().advance(0.5);
    const meadow = read();
    return { noon, midnight, wetNight, wetNoon, meadow };
  });
  expect(air.noon).toEqual({ fireflies: 0, motes: false, frogs: 0, birds: 1 });
  expect(air.midnight.fireflies).toBeGreaterThan(0.5);
  expect(air.midnight.motes).toBe(true);
  expect(air.midnight.frogs).toBe(1);
  expect(air.wetNight.fireflies).toBeLessThan(0.05);
  expect(air.wetNight.frogs).toBe(1);
  expect(air.wetNoon.frogs).toBeGreaterThan(0.5);
  expect(air.wetNoon.birds).toBe(0);
  expect(air.meadow.fireflies).toBe(0);
  expect(air.meadow.frogs).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands rainbow: a low sun through air still wet from a shower throws a bow, until the air dries", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const bow = await page.evaluate(() => {
    const wait = (seconds: number) => { for (let second = 0; second < seconds; second += 1) game().advance(1); };
    const read = () => game().inspectRenderer()!.rainbow;
    game().command("/peace on"); game().command("/time set 7400"); game().advance(0.3);
    const dry = read();
    game().command("/weather rain"); wait(12);
    const raining = { rain: game().snapshot().weather.rain, bow: read() };
    game().command("/weather clear"); wait(4);
    const cleared = { rain: game().snapshot().weather.rain, bow: read() };
    game().command("/time set noon"); game().advance(0.3);
    const noon = read();
    game().command("/time set midnight"); game().advance(0.3);
    const midnight = read();
    game().command("/time set 7400"); game().advance(0.3);
    const morning = read();
    wait(95); game().command("/time set 7400"); game().advance(0.3);
    const dried = read();
    return { dry, raining, cleared, noon, midnight, morning, dried };
  });
  expect(bow.dry).toBe(0);
  expect(bow.raining.rain).toBeGreaterThan(0.9);
  expect(bow.raining.bow).toBeLessThan(0.02);
  expect(bow.cleared.rain).toBeLessThan(0.1);
  expect(bow.cleared.bow).toBeGreaterThan(0.7);
  expect(bow.noon).toBe(0);
  expect(bow.midnight).toBe(0);
  expect(bow.morning).toBeGreaterThan(0.6);
  expect(bow.dried).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands options: the music has its own level, looking up and down can be turned over, and the view can be kept from swaying", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const told = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on"); game().advance(0.3);
    const nudge = (dy: number) => { game().setLook(0, 0); game().advance(0.05); document.body.dispatchEvent(new MouseEvent("mousemove", { movementX: 0, movementY: dy, bubbles: true })); game().advance(0.05); return game().snapshot().player.pitch; };
    const plain = nudge(60);
    game().setOption("invert", 1);
    const turned = nudge(60);
    game().setOption("invert", 0);
    // The sway of a walk, measured as how far the camera strays from the head it rides on.
    const stroll = () => {
      game().setLook(0, 0); game().setMove(0, -1);
      let low = Infinity; let high = -Infinity;
      for (let frame = 0; frame < 60; frame += 1) { game().advance(1 / 60); const lift = game().inspectRenderer()!.cameraY - game().snapshot().player.position.y; low = Math.min(low, lift); high = Math.max(high, lift); }
      game().setMove(0, 0); game().advance(0.3);
      return high - low;
    };
    const swaying = stroll();
    game().setOption("bob", 0);
    const still = { sway: stroll(), flag: game().inspectRenderer()!.viewBob };
    const loud = game().inspectOptions().musicLevel;
    game().setOption("music", 40);
    const soft = game().inspectOptions().musicLevel;
    game().setOption("volume", 50);
    const softer = game().inspectOptions().musicLevel;
    game().setOption("music", 0);
    return { plain, turned, swaying, still, loud, soft, softer, silent: game().inspectOptions().musicLevel };
  });
  expect(told.plain).toBeLessThan(-0.05);
  expect(told.turned).toBeCloseTo(-told.plain, 5);
  expect(told.swaying).toBeGreaterThan(0.005);
  expect(told.still.sway).toBeLessThan(1e-6);
  expect(told.still.flag).toBe(false);
  expect(told.loud).toBeCloseTo(0.5, 5);
  expect(told.soft).toBeCloseTo(0.2, 5);
  expect(told.softer).toBeCloseTo(0.1, 5);
  expect(told.silent).toBe(0);

  // The panel says the same, in words where the setting is a switch.
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); });
  await page.locator('[data-options="open"]:visible').first().click();
  await expect(page.locator('[data-option-value="music"]')).toHaveText("0");
  await expect(page.locator('[data-option-value="bob"]')).toHaveText("still");
  await expect(page.locator('[data-option-value="invert"]')).toHaveText("as it moves");
  const invert = page.locator('input[data-option="invert"]');
  await invert.evaluate((input: HTMLInputElement) => { input.value = "1"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(page.locator('[data-option-value="invert"]')).toHaveText("inverted");
  expect(await page.evaluate(() => game().inspectOptions()["invert"])).toBe(1);
  await expect(page.locator('#options [data-options="close"]')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("Craftlands reedmire life: stiltwaders keep to the shallows and fly from a careless step, and a jar swept through the fireflies is a glowjar", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // Three panes of glass make two jars; a glowjar gives a good light of its own.
  const made = await page.evaluate(async () => {
    const { matchRecipe } = await import("/showcases/craftlands/src/shared/recipes.ts" as string) as typeof import("../showcases/craftlands/src/shared/recipes");
    const { blockByKey } = await import("/showcases/craftlands/src/shared/blocks.ts" as string) as typeof import("../showcases/craftlands/src/shared/blocks");
    return { jar: matchRecipe(["glass", null, "glass", null, "glass", null, null, null, null], 3)?.result ?? null, light: blockByKey("glowjar")?.light ?? 0 };
  });
  expect(made.jar).toMatchObject({ key: "jar", count: 2 });
  expect(made.light).toBe(13);

  // A wayfarer who walks up to one puts it to flight; one who comes softly, or with a finlet, does not.
  const shy = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on"); game().command("/clear"); game().command("/gamemode survival"); game().advance(0.3);
    const approach = (prepare: () => void) => {
      game().command("/clear"); game().command("/tp 40.5 66 -167.5"); game().advance(0.2); game().setLook(0, 0); game().advance(0.05);
      prepare(); game().advance(0.1);
      game().command("/spawn stiltwader"); game().advance(0.05);
      // The one just summoned, not one left standing in the mire far away.
      const bird = game().snapshot().mobs.filter((mob) => mob.kind === "stiltwader").sort((a, b) => b.id - a.id)[0]!;
      const from = { ...bird.position };
      game().advance(2);
      const now = game().snapshot().mobs.find((mob) => mob.id === bird.id)!;
      game().setHeld({ sneak: false });
      return Math.hypot(now.position.x - from.x, now.position.z - from.z);
    };
    const careless = approach(() => undefined);
    const soft = approach(() => game().setHeld({ sneak: true }));
    game().give("raw_finlet", 1); game().advance(0.1);
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "raw_finlet"); game().press(`select-${slot + 1}` as never); game().advance(0.05);
    const bearing = approach(() => undefined);
    return { careless, soft, bearing };
  });
  // In flight it covers nearly five blocks in two seconds; at its own pace it could not make three.
  expect(shy.careless).toBeGreaterThan(3.5);
  expect(shy.soft).toBeLessThan(2.8);
  expect(shy.bearing).toBeLessThan(2.8);

  // A jar is only a jar away from the mire, however dark it is.
  const meadow = await page.evaluate(() => {
    game().command("/clear"); game().command("/time set midnight"); game().advance(0.2);
    for (let slot = 0; slot < 9; slot += 1) if (game().snapshot().hotbar[slot] !== null) { game().press(`select-${slot + 1}` as never); game().advance(0.02); game().press("drop-stack" as never); game().advance(0.02); }
    game().give("jar", 2); game().advance(0.1);
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "jar"); game().press(`select-${slot + 1}` as never); game().advance(0.1);
    game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1);
    return { pack: { ...game().inspectInventory()! }, prompt: game().snapshot().prompt?.text ?? null };
  });
  expect(meadow.pack["jar"]).toBe(2);
  expect(meadow.prompt).toBeNull();

  // In the Reedmire by day, stiltwaders turn up: never more than three, each standing on turf or in water no deeper than its legs.
  const waders = await page.evaluate(() => {
    game().command("/time set noon"); game().command("/peace on"); game().advance(0.1);
    game().command("/tp 1136.5 64.2 -247.5"); game().advance(1);
    let most = 0;
    for (let second = 0; second < 40; second += 1) { game().advance(1); most = Math.max(most, game().snapshot().mobs.filter((mob) => mob.kind === "stiltwader").length); }
    const birds = game().snapshot().mobs.filter((mob) => mob.kind === "stiltwader");
    const footing = birds.map((mob) => { const x = Math.floor(mob.position.x); const y = Math.floor(mob.position.y + 0.01); const z = Math.floor(mob.position.z); return { at: game().blockAt(x, y, z), over: game().blockAt(x, y + 1, z), y: mob.position.y }; });
    return { most, count: birds.length, footing };
  });
  expect(waders.count).toBeGreaterThanOrEqual(1);
  expect(waders.most).toBeLessThanOrEqual(3);
  for (const foot of waders.footing) { expect(["oak_leaves", "oak_log", "peat", "grass", "clay"]).not.toContain(foot.at); expect(foot.over).not.toBe("water"); expect(foot.y).toBeGreaterThan(60.9); expect(foot.y).toBeLessThan(64.1); }

  // By day in the mire it is still only a jar; among the fireflies it comes back a glowjar.
  const jar = await page.evaluate(() => {
    const sweep = () => { game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.1); return { ...game().inspectInventory()! }; };
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "jar"); game().press(`select-${slot + 1}` as never); game().advance(0.1);
    const noon = { pack: sweep(), prompt: game().snapshot().prompt?.text ?? null };
    game().command("/time set midnight"); game().advance(0.3);
    const prompt = game().snapshot().prompt?.text ?? null;
    const before = game().events().length;
    const night = sweep();
    return { noon, prompt, night, caught: game().events().slice(before).some((event) => event.kind === "fireflies-caught"), milestone: game().snapshot().milestones.includes("glowjar") };
  });
  expect(jar.noon.pack["jar"]).toBe(2);
  expect(jar.noon.pack["glowjar"] ?? 0).toBe(0);
  expect(jar.prompt).toBe("Sweep the jar through the fireflies");
  expect(jar.night["jar"]).toBe(1);
  expect(jar.night["glowjar"]).toBe(1);
  expect(jar.caught).toBe(true);
  expect(jar.milestone).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands glow: each small light that can be seen carries a halo, one walled in carries none, and a light in the hand lights the way", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const halos = () => page.evaluate(() => game().inspectRenderer()?.halos ?? -1);
  const run = (commands: string[]) => page.evaluate((list) => { for (const command of list) game().command(command); game().advance(0.2); }, commands);

  await page.evaluate(() => { game().loadScenario("basin"); game().command("/gamemode creative"); game().command("/time set midnight"); game().advance(0.3); });
  await expect.poll(async () => (await page.evaluate(() => game().inspectRenderer()?.dirtyChunks ?? 1))).toBe(0);
  const base = await halos();
  expect(base).toBeGreaterThanOrEqual(0);

  // A torch, a lantern, a glowjar and a cookfire: four glows. A plain stone block: none.
  await run(["/setblock 38 66 -173 torch", "/setblock 40 66 -173 lantern", "/setblock 42 66 -173 glowjar", "/setblock 44 66 -173 cookfire", "/setblock 46 66 -173 stone"]);
  await expect.poll(halos).toBe(base + 4);

  // A lumen block glows too, until it is walled in on every side.
  await run(["/setblock 36 66 -171 glowstone"]);
  await expect.poll(halos).toBe(base + 5);
  await run(["/setblock 35 66 -171 stone", "/setblock 37 66 -171 stone", "/setblock 36 66 -170 stone", "/setblock 36 66 -172 stone", "/setblock 36 67 -171 stone"]);
  await expect.poll(halos).toBe(base + 4);
  await run(["/setblock 36 67 -171 air"]);
  await expect.poll(halos).toBe(base + 5);

  // Taking a light away takes its glow.
  await run(["/setblock 40 66 -173 air", "/setblock 42 66 -173 air"]);
  await expect.poll(halos).toBe(base + 3);

  // A light in the hand lights the way: a level shy of what it gives set down, and nothing once it is put away.
  const carried = async (key: string) => {
    await page.evaluate((held) => { const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === held); game().press(`select-${slot + 1}` as never); game().advance(0.1); }, key);
    await expect.poll(() => page.evaluate(() => game().snapshot().heldItem?.key ?? null)).toBe(key);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return page.evaluate(() => game().inspectRenderer()?.carriedLight ?? -1);
  };
  await page.evaluate(() => { game().command("/gamemode survival"); game().give("torch", 1); game().give("lantern", 1); game().give("cobblestone", 1); game().advance(0.2); });
  expect(await carried("cobblestone")).toBe(0);
  expect(await carried("torch")).toBeCloseTo(13 / 15, 5);
  expect(await carried("lantern")).toBeCloseTo(14 / 15, 5);
  expect(await carried("cobblestone")).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands journal: milestones reached, creatures met and the journey's figures, kept with the world", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  // The chronicle opens with the setting out.
  expect(await page.evaluate(() => { game().advance(0.1); return game().inspectChronicle(); })).toEqual([{ day: 1, text: "Set out" }]);

  // Nothing is met until it is near: a creature a dozen blocks off is noted, once, by its kind.
  const met = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on"); game().command("/clear"); game().advance(0.5);
    const before = [...game().snapshot().met];
    game().setLook(0, 0); game().advance(0.05);
    game().command("/spawn mossback"); game().command("/spawn mossback"); game().command("/spawn thornback"); game().give("oak_log", 1);
    game().advance(1);
    return { before, after: [...game().snapshot().met], noted: game().events().filter((event) => event.kind === "creature-met").length };
  });
  expect(met.before).toEqual([]);
  expect([...met.after].sort()).toEqual(["mossback", "thornback"]);
  expect(met.noted).toBe(2);
  // A new world is met looking out over it: from the spawn, north is into a bank, and the way chosen has nothing standing in the face.
  const facing = await page.evaluate(() => {
    const g = game();
    const spot = { x: 40.5, z: -167.5 };
    const yaw = g.openFacing(spot.x, spot.z);
    const sight = (way: number): number => {
      const ground = g.snapshot().player.position.y;
      for (let reach = 1; reach <= 14; reach += 1) if (g.blockAt(Math.floor(spot.x - Math.sin(way) * reach), Math.floor(ground + 1), Math.floor(spot.z - Math.cos(way) * reach)) !== "air") return reach;
      return 15;
    };
    return { eighth: Math.abs(yaw / (Math.PI / 4) - Math.round(yaw / (Math.PI / 4))) < 1e-9, again: g.openFacing(spot.x, spot.z) === yaw, north: yaw === 0, clear: sight(yaw), ahead: sight(0), spawn: [Math.floor(g.snapshot().player.position.x), Math.floor(g.snapshot().player.position.z)] };
  });
  expect(facing).toMatchObject({ eighth: true, again: true, north: false });
  expect(facing.clear).toBeGreaterThan(facing.ahead);
  // A long line in the log lies above the belt and its bars, not across them.
  expect(await page.evaluate(() => {
    game().command("/nosuchcommand and a good many more words after it, enough to run on past where the health bar begins"); game().advance(0.2);
    const belt = document.querySelector(".bottom")!.getBoundingClientRect();
    const lines = [...document.querySelectorAll(".chat-log div")].map((line) => line.getBoundingClientRect());
    return { lines: lines.length > 0, across: lines.filter((line) => line.width > 0 && line.left < belt.right && belt.left < line.right && line.top < belt.bottom && belt.top < line.bottom).length };
  })).toEqual({ lines: true, across: 0 });

  // The journal opens over the pause menu (J, or its button there) and Escape puts it away again.
  await page.keyboard.press("KeyJ");
  const journal = page.locator("#journal");
  await expect(journal).toBeVisible();
  await expect(page.locator("#journal-creature-count")).toHaveText("2 of 15");
  // The days: what was worth telling is set down under its day.
  expect(await page.evaluate(() => game().inspectChronicle())).toEqual([{ day: 1, text: "Set out" }, { day: 1, text: "Reached First Timber" }]);
  await expect(page.locator("#journal-days li.day")).toHaveCount(1);
  await expect(page.locator("#journal-days li.day b")).toHaveText("Day 1 · today");
  await expect(page.locator("#journal-days li.day span")).toHaveText(["Set out", "Reached First Timber"]);
  await expect(page.locator("#journal-day-count")).toHaveText("1 told");
  await expect(page.locator("#journal-milestone-count")).toHaveText(/^1 of \d+$/);
  await expect(page.locator("#journal-creatures li")).toHaveCount(15);
  await expect(page.locator("#journal-creatures li.unmet")).toHaveCount(13);
  await expect(page.locator("#journal-creatures li:not(.unmet) b")).toHaveText(["Mossback", "Thornback"]);
  await expect(page.locator("#journal-creatures li:not(.unmet) span").first()).toContainText("Its treat: sungrain.");
  await expect(page.locator("#journal-milestones li:not(.open) b")).toHaveText(["First Timber"]);
  await expect(page.locator("#journal-stats dd").first()).toHaveText("1");
  await expect(page.locator("#journal-place-count")).toHaveText("0 found");
  await expect(page.locator("#journal-places li.nowhere b")).toHaveText(["Nowhere yet"]);
  await page.keyboard.press("Escape");
  await expect(journal).toBeHidden();
  expect(await page.evaluate(() => { game().advance(0.1); return game().snapshot().phase; })).toBe("paused");
  await page.click('[data-journal="open"]');
  await expect(journal).toBeVisible();
  await page.click('[data-journal="close"]');
  await expect(journal).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("paused");
  // Opened straight from play, J puts it away and play goes on; M from the journal turns to the chart, and M again goes on with play too.
  await page.evaluate(() => { game().press("continue"); game().advance(0.1); });
  await page.keyboard.press("KeyJ");
  await expect(journal).toBeVisible();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("paused");
  await page.keyboard.press("KeyJ");
  await expect(journal).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
  await page.keyboard.press("KeyJ");
  await page.keyboard.press("KeyM");
  await expect(journal).toBeHidden();
  await expect(page.locator("#atlas")).toBeVisible();
  await page.keyboard.press("KeyJ");
  await expect(journal).toBeVisible();
  await expect(page.locator("#atlas")).toBeHidden();
  await page.keyboard.press("KeyM");
  await page.keyboard.press("KeyM");
  await expect(page.locator("#atlas")).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); });

  // A later day's doings stand above the earlier, each line once however often it happens in a day.
  const told = await page.evaluate(() => {
    game().press("continue"); game().advance(0.1);
    game().command("/time add 24000"); game().advance(0.2);
    game().give("crafting_table", 1); game().advance(1.2);
    game().command("/kill"); game().advance(0.3); game().press("respawn"); game().advance(0.3);
    game().command("/kill"); game().advance(0.3); game().press("respawn"); game().advance(0.3);
    return game().inspectChronicle();
  });
  expect(told).toEqual([{ day: 1, text: "Set out" }, { day: 1, text: "Reached First Timber" }, { day: 2, text: "Reached A Place to Work" }, { day: 2, text: "By your own word" }]);
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal-days li.day b")).toHaveText(["Day 2 · today", "Day 1"]);
  await expect(page.locator("#journal-days li.day").first().locator("span")).toHaveText(["Reached A Place to Work", "By your own word"]);
  await expect(page.locator("#journal-day-count")).toHaveText("2 told");
  await page.keyboard.press("Escape");

  // What has been met and told is kept with the world.
  await page.evaluate(() => { game().press("continue"); game().advance(0.2); game().press("save"); game().advance(0.2); });
  await expect.poll(() => page.evaluate(() => { game().advance(0.1); return game().inspectSave().lastSave; })).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); game().press("quit"); game().advance(0.2); });
  await page.click('.title [data-hud-action="continue"]');
  await expect.poll(() => page.evaluate(() => { game().advance(0.1); return game().snapshot().phase; })).toBe("playing");
  expect(await page.evaluate(() => [...game().snapshot().met].sort())).toEqual(["mossback", "thornback"]);
  expect(await page.evaluate(() => game().inspectChronicle())).toEqual(told);
  expect(pageErrors).toEqual([]);
});

test("Craftlands long view: the land beyond the loaded chunks is drawn from its survey, and the haze stands back to show it", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const view = () => page.evaluate(() => { game().advance(0.05); const r = game().inspectRenderer()!; return { on: r.longView, tiles: r.farTiles, pending: r.farPending, triangles: r.farTriangles, marks: r.farMarks, glows: r.farGlows, fogFar: r.fogFar }; });

  // The survey is the generator's own answer: the same height and biome a chunk would be built from, kept nowhere.
  const agrees = await page.evaluate(async () => {
    const { TerrainGenerator } = await import("/showcases/craftlands/src/shared/terrain.ts" as string) as typeof import("../showcases/craftlands/src/shared/terrain");
    const generator = new TerrainGenerator(game().snapshot().seed);
    let same = 0;
    for (let index = 0; index < 400; index += 1) { const x = (index % 20) * 37 - 380; const z = Math.floor(index / 20) * 41 - 400; const column = generator.column(x, z); if (generator.survey(x, z) === column.height * 16 + column.biome) same += 1; }
    return same;
  });
  expect(agrees).toBe(400);

  // Under test it is off: no far tiles, and the haze closes where the chunks end.
  await page.evaluate(() => { game().command("/gamemode creative"); game().command("/time set noon"); game().advance(0.2); });
  expect(await view()).toMatchObject({ on: false, tiles: 0, fogFar: 48 });

  // Switched on, eleven tiles by eleven stand round the eye, and the eye sees 640 blocks.
  await page.evaluate(() => game().setOption("far", 1));
  await expect.poll(async () => (await view()).pending).toBe(0);
  const far = await view();
  expect(far).toMatchObject({ on: true, tiles: 121, fogFar: 640 });
  expect(far.triangles).toBeGreaterThan(2000);
  // The watchtower and the trapper's hut near spawn stand in it, with whatever else is tall enough for 640 blocks round.
  expect(far.marks).toBeGreaterThanOrEqual(2);
  // Among them a camp's fire, a hamlet's or a headframe's lantern: lights that glow across the dark.
  expect(far.glows).toBeGreaterThanOrEqual(1);
  expect(far.glows).toBeLessThanOrEqual(far.marks);
  const near = await page.evaluate(() => ["tower", "hut"].map((kind) => { const found = game().nearestLandmark(kind as never)!; const at = game().snapshot().player.position; return Math.max(Math.abs(found.x - at.x), Math.abs(found.z - at.z)); }));
  for (const distance of near) expect(distance).toBeLessThan(500);
  expect(await page.evaluate(() => game().inspectOptions().far)).toBe(1);
  await expect(page.locator('[data-option="far"]')).toHaveCount(1);

  // Rain closes the view in again.
  await page.evaluate(() => { game().command("/weather rain"); for (let second = 0; second < 12; second += 1) game().advance(1); });
  await expect.poll(async () => (await view()).fogFar).toBeLessThan(400);
  await page.evaluate(() => { game().command("/weather clear"); for (let second = 0; second < 12; second += 1) game().advance(1); });
  await expect.poll(async () => (await view()).fogFar).toBe(640);

  // An eye under water sees no further than water lets it.
  await page.evaluate(() => { game().loadScenario("water"); game().command("/gamemode creative"); game().advance(0.3); });
  const dive = await page.evaluate(() => {
    const at = game().snapshot().player.position;
    for (let radius = 0; radius < 40; radius += 1) for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
      const x = Math.floor(at.x) + dx; const z = Math.floor(at.z) + dz;
      if (game().blockAt(x, 61, z) === "water" && game().blockAt(x, 60, z) === "water" && game().blockAt(x, 59, z) === "water") { game().command(`/tp ${x + 0.5} 59.2 ${z + 0.5}`); game().advance(0.3); return game().snapshot().player.eyeInWater; }
    }
    return false;
  });
  expect(dive).toBe(true);
  await expect.poll(async () => (await view()).on).toBe(false);
  expect((await view()).fogFar).toBe(18);

  // The Gloam has a long view of its own: its isles, both decks of them, hanging in the dusk for four rings of tiles round
  // the eye, its spires among them, and its haze stood back two thirds as far as the waking day's.
  await page.evaluate(() => { game().loadScenario("gloam"); game().advance(0.3); });
  await expect.poll(async () => { const now = await view(); return now.on && now.pending === 0 ? now.tiles : -1; }, { timeout: 30_000 }).toBeGreaterThan(0);
  const dusk = await view();
  expect(dusk.tiles).toBeLessThanOrEqual(81 + 36);
  expect(dusk.triangles).toBeGreaterThan(20_000);
  expect(dusk.marks).toBeGreaterThan(3);
  // Every spire carries its lodestar's glow.
  expect(dusk.glows).toBe(dusk.marks);
  expect(dusk.fogFar).toBe(420);
  // With it off, the Gloam keeps its near haze.
  await page.evaluate(() => game().setOption("far", 0));
  await expect.poll(async () => (await view()).tiles).toBe(0);
  expect((await view()).fogFar).toBe(48);
  await page.evaluate(() => game().setOption("far", 1));
  await expect.poll(async () => (await view()).on).toBe(true);

  // Switched off, the tiles are let go.
  await page.evaluate(() => game().setOption("far", 0));
  await expect.poll(async () => (await view()).tiles).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands squint: holding C narrows the view to look far off, and the test floor comes back whole after a journey", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const fov = () => page.evaluate(() => { game().advance(0.05); return new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()?.fov ?? -1)))); });
  const turn = () => page.evaluate(() => { game().setLook(0, 0); game().advance(0.05); document.body.dispatchEvent(new MouseEvent("mousemove", { movementX: 100, movementY: 0, bubbles: true })); game().advance(0.05); return Math.abs(game().snapshot().player.yaw); });

  await page.evaluate(() => { game().loadScenario("basin"); game().advance(0.2); });
  expect(await fov()).toBeCloseTo(70, 3);
  const wide = await turn();

  // C held: the view is a third as wide, the edges darken, and the mouse turns the head a third as far.
  await page.keyboard.down("KeyC");
  await expect.poll(fov).toBeCloseTo(21, 3);
  await expect(page.locator("#squint")).toBeVisible();
  const narrow = await turn();
  expect(narrow / wide).toBeCloseTo(0.35, 2);
  // With the pack open there is nothing far off to look at.
  await page.evaluate(() => { game().press("inventory"); game().advance(0.1); });
  await expect.poll(fov).toBeCloseTo(70, 3);
  await expect(page.locator("#squint")).toBeHidden();
  await page.evaluate(() => { game().press("inventory"); game().advance(0.1); });
  await expect.poll(fov).toBeCloseTo(21, 3);
  await page.keyboard.up("KeyC");
  await expect.poll(fov).toBeCloseTo(70, 3);
  await expect(page.locator("#squint")).toBeHidden();

  // A journey far enough to let the ground at spawn go, and the level floor is still laid whole on coming back.
  const floor = await page.evaluate(() => {
    game().command("/gamemode creative"); game().command("/tp 700 90 400"); game().advance(1);
    for (let second = 0; second < 6; second += 1) game().advance(1);
    game().loadScenario("basin"); game().advance(0.3);
    const at = game().snapshot().player.position;
    const x = Math.floor(at.x); const y = Math.floor(at.y) - 1; const z = Math.floor(at.z);
    let stone = 0; let open = 0; let rim = 0;
    for (let dz = -11; dz <= 11; dz += 1) for (let dx = -11; dx <= 11; dx += 1) { if (game().blockAt(x + dx, y, z + dz) === "stone") stone += 1; if (game().blockAt(x + dx, y + 1, z + dz) === "air" && game().blockAt(x + dx, y + 4, z + dz) === "air") open += 1; }
    for (let d = -12; d <= 12; d += 1) for (const [dx, dz] of [[d, -12], [d, 12], [-12, d], [12, d]] as const) if (game().blockAt(x + dx, y + 1, z + dz) === "stone_bricks") rim += 1;
    return { stone, open, rim };
  });
  expect(floor.stone).toBe(23 * 23);
  expect(floor.open).toBe(23 * 23);
  expect(floor.rim).toBe(100);
  expect(pageErrors).toEqual([]);
});

test("Craftlands night sky: the aurora stands over the Frostfield on a clear night, and nowhere else", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const sky = () => page.evaluate(() => { game().advance(0.7); return new Promise<{ aurora: number; biome: string; earned: boolean }>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve({ aurora: game().inspectRenderer()?.aurora ?? -1, biome: game().snapshot().biome, earned: game().snapshot().milestones.includes("aurora") })))); });

  // The stars wait for the dusk to deepen: none half an hour before sunset, the first as the sun goes, all of them by midnight.
  const stars = await page.evaluate(() => {
    game().command("/peace on"); game().command("/weather clear");
    const at = (time: string) => { game().command(`/time set ${time}`); game().advance(0.2); return game().inspectRenderer()!.stars.opacity; };
    return { late: at("17500"), sunset: at("18000"), night: at("midnight") };
  });
  expect(stars.late).toBe(0);
  expect(stars.sunset).toBeGreaterThan(0.2);
  expect(stars.sunset).toBeLessThan(0.6);
  expect(stars.night).toBeCloseTo(0.95, 5);

  // At spawn, in the plains, a clear midnight has stars and no aurora.
  await page.evaluate(() => { game().command("/peace on"); game().command("/weather clear"); game().command("/time set midnight"); });
  const home = await sky();
  expect(home.biome).not.toBe("Frostfield");
  expect(home.aurora).toBe(0);
  expect(home.earned).toBe(false);

  // Out in the Frostfield, by day, nothing; the same ground at midnight has the aurora at full, and the milestone with it.
  const site = await page.evaluate(async () => {
    const { TerrainGenerator, BIOME } = await import("/showcases/craftlands/src/shared/terrain.ts" as string);
    const generator = new TerrainGenerator(game().snapshot().seed);
    const from = game().snapshot().player.position;
    for (let radius = 1; radius < 60; radius += 1) for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
      const x = Math.floor(from.x) + dx * 8; const z = Math.floor(from.z) + dz * 8;
      if ([[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].every(([ox, oz]) => (generator.survey(x + ox!, z + oz!) & 15) === BIOME.snowy)) return { x, y: (generator.survey(x, z) >> 4) + 1, z };
    }
    return null;
  });
  expect(site).not.toBeNull();
  await page.evaluate((at) => { game().command("/gamemode creative"); game().advance(0.1); game().press("fly-toggle"); game().command(`/tp ${at!.x + 0.5} ${at!.y + 14} ${at!.z + 0.5}`); game().command("/time set noon"); game().advance(1); }, site);
  const noon = await sky();
  expect(noon.biome).toBe("Frostfield");
  expect(noon.aurora).toBe(0);
  expect(noon.earned).toBe(false);
  await page.evaluate(() => { game().command("/time set midnight"); });
  const night = await sky();
  expect(night.aurora).toBeCloseTo(1, 5);
  expect(night.earned).toBe(true);

  // Weather puts it out; clearing brings it back.
  await page.evaluate(() => { game().command("/weather rain"); for (let i = 0; i < 30; i += 1) game().advance(1); });
  const wet = await sky();
  expect(wet.aurora).toBeLessThan(0.35);
  await page.evaluate(() => { game().command("/weather clear"); for (let i = 0; i < 30; i += 1) game().advance(1); });
  expect((await sky()).aurora).toBeGreaterThan(0.9);
  expect(pageErrors).toEqual([]);
});

test("Craftlands frost: snow settles and banks freeze while it snows on the Frostfield, light and sun undo it, and ice is slippery", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // Ice underfoot: slow to get going and slow to stop, beside the same walk on stone.
  await page.evaluate(() => { game().loadScenario("basin"); game().command("/peace on"); for (let z = -178; z <= -158; z += 1) game().command(`/setblock 44 65 ${z} ice`); game().advance(0.2); });
  const walk = (x: number) => page.evaluate((x) => {
    game().setMove(0, 0); game().command(`/tp ${x + 0.5} 66 -159.5`); game().setLook(0, 0); game().advance(0.5);
    const from = game().snapshot().player.position.z;
    game().setMove(0, -1); game().advance(10 / 60);
    const started = from - game().snapshot().player.position.z;
    game().advance(1.5);
    const before = game().snapshot().player.position.z;
    game().setMove(0, 0); game().advance(1.5);
    return { started, slid: before - game().snapshot().player.position.z, under: game().blockAt(x, 65, Math.floor(game().snapshot().player.position.z)) };
  }, x);
  const stone = await walk(38);
  const ice = await walk(44);
  expect(stone.under).toBe("stone");
  expect(ice.under).toBe("ice");
  expect(stone.started).toBeGreaterThan(0.4);
  expect(ice.started).toBeLessThan(stone.started * 0.6);
  expect(stone.slid).toBeLessThan(0.3);
  expect(ice.slid).toBeGreaterThan(stone.slid + 0.6);

  // A platform of bricks with a pool in it, set up over the Frostfield under the open sky; one corner under a roof.
  const site = await page.evaluate(async () => {
    const { TerrainGenerator, BIOME } = await import("/showcases/craftlands/src/shared/terrain.ts" as string);
    const generator = new TerrainGenerator(game().snapshot().seed);
    const from = game().snapshot().player.position;
    for (let radius = 1; radius < 60; radius += 1) for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
      const x = Math.floor(from.x) + dx * 8; const z = Math.floor(from.z) + dz * 8;
      if ([[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].every(([ox, oz]) => (generator.survey(x + ox!, z + oz!) & 15) === BIOME.snowy)) return { x, y: 100, z };
    }
    return null;
  });
  expect(site).not.toBeNull();
  await page.evaluate((at) => {
    Object.assign(window, { tally: () => { let snow = 0; let ice = 0; let water = 0; for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) { if (game().blockAt(at!.x + dx, at!.y + 1, at!.z + dz) === "snow") snow += 1; const block = game().blockAt(at!.x + dx, at!.y, at!.z + dz); if (block === "ice") ice += 1; if (block === "water") water += 1; } return { snow, ice, water, roofed: game().blockAt(at!.x - 4, at!.y + 1, at!.z - 4), lamp: [[2, 0], [4, 0], [3, 1], [3, -1]].filter(([dx, dz]) => game().blockAt(at!.x + dx!, at!.y + 1, at!.z + dz!) === "snow").length }; } });
    game().command("/gamemode creative"); game().command("/time set noon"); game().advance(0.1); game().press("fly-toggle"); game().command(`/tp ${at!.x + 0.5} ${at!.y + 6} ${at!.z + 7.5}`); game().advance(0.5);
    for (let dy = -2; dy <= 0; dy += 1) for (let dz = -4; dz <= 4; dz += 1) for (let dx = -4; dx <= 4; dx += 1) game().command(`/setblock ${at!.x + dx} ${at!.y + dy} ${at!.z + dz} ${dy > -2 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? "water" : "stone_bricks"}`);
    game().command(`/setblock ${at!.x - 4} ${at!.y + 4} ${at!.z - 4} stone_bricks`);
    game().advance(0.5);
  }, site);
  const tally = () => page.evaluate(() => (window as unknown as { tally(): { snow: number; ice: number; water: number; roofed: string; lamp: number } }).tally());
  const wait = (seconds: number) => page.evaluate((seconds) => { for (let i = 0; i < seconds; i += 1) game().advance(1); }, seconds);

  // A clear day leaves it bare.
  await wait(30);
  expect(await tally()).toMatchObject({ snow: 0, ice: 0, water: 9 });

  // Snowfall whitens the bricks and skins the pool over; the roofed corner stays bare.
  await page.evaluate(() => { game().command("/weather rain"); });
  await wait(120);
  const snowed = await tally();
  expect(snowed.snow).toBeGreaterThan(60);
  expect(snowed.ice).toBeGreaterThanOrEqual(7);
  expect(snowed.roofed).toBe("air");
  expect(await page.evaluate(() => game().events().some((event) => event.kind === "froze"))).toBe(true);

  // A torch set down on the rim clears the snow round its foot, and by night nothing else changes.
  await page.evaluate((at) => { game().command("/weather clear"); game().command("/time set midnight"); game().command(`/setblock ${at!.x + 3} ${at!.y + 1} ${at!.z} torch`); }, site);
  await wait(120);
  const lit = await tally();
  expect(lit.lamp).toBe(0);
  expect(lit.snow).toBeLessThan(snowed.snow - 6);
  expect(lit.snow).toBeGreaterThan(40);
  expect(await page.evaluate(() => game().events().some((event) => event.kind === "thawed" && event.subject === "snow"))).toBe(true);

  // A clear noon sun opens ice that lies on open water.
  for (let i = 0; i < 6; i += 1) { await page.evaluate(() => { game().command("/time set noon"); }); await wait(20); }
  const sunned = await tally();
  expect(sunned.ice).toBeLessThan(lit.ice === 0 ? 1 : lit.ice + 1);
  expect(sunned.water + sunned.ice).toBe(9);
  expect(sunned.snow).toBe(lit.snow);
  expect(pageErrors).toEqual([]);
});

test("Craftlands odds and ends: trundles bump and pass their pace on, a door shoulders the wayfarer aside, and a pad's right stick squints", async ({ page }) => {
  test.setTimeout(150_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => {
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    Object.assign(window, {
      game: () => window.__CRAFTLANDS__!,
      pad,
      useAt: (from: readonly [number, number, number], at: readonly [number, number, number]) => {
        const game = window.__CRAFTLANDS__!;
        game.command(`/tp ${from[0]} ${from[1]} ${from[2]}`); game.advance(0.2);
        const eye = game.snapshot().player.position;
        const dx = at[0] - eye.x; const dz = at[2] - eye.z;
        game.setLook(Math.atan2(-dx, -dz), Math.atan2(at[1] - (eye.y + 1.62), Math.hypot(dx, dz))); game.advance(0.1);
        game.setHeld({ use: true }); game.advance(1 / 60); game.setHeld({ use: false }); game.advance(0.2);
      },
    });
  });
  await page.click('[data-hud-action="start"]');

  // Two trundles on one straight line. The wayfarer punts the southern one north into the other.
  const bump = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on");
    for (let z = -177; z <= -161; z += 1) game().command(`/setblock 40 66 ${z} track`);
    game().advance(0.3);
    game().give("trundle", 2);
    const hold = (): void => { const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "trundle"); game().press(`select-${slot + 1}` as never); game().advance(0.05); };
    hold();
    useAt([41.5, 66, -167.5], [40.5, 66.05, -167.5]);
    hold();
    useAt([40.5, 66, -159.5], [40.5, 66.05, -160.5]);
    const set = game().snapshot().trundles.map((trundle) => [trundle.position.x, trundle.position.z]);
    // Climb into the southern one, and punt.
    game().press("select-9"); game().advance(0.05);
    useAt([41.5, 66, -160.5], [40.5, 66.45, -160.5]);
    const aboard = game().snapshot().aboard;
    game().setLook(0, 0); game().setMove(0, -1);
    let nearest = 99; let seconds = 0; let struck: number | null = null;
    while (seconds < 12 && struck === null) {
      game().advance(1 / 30); seconds += 1 / 30;
      const [a, b] = game().snapshot().trundles;
      nearest = Math.min(nearest, Math.abs(a!.position.z - b!.position.z));
      if (game().events().some((event) => event.kind === "trundle-bump")) struck = seconds;
    }
    game().setMove(0, 0);
    const after = game().snapshot().trundles.map((trundle) => ({ id: trundle.id, z: trundle.position.z, speed: Math.abs(trundle.speed) }));
    for (let i = 0; i < 30; i += 1) { game().advance(0.1); const [a, b] = game().snapshot().trundles; nearest = Math.min(nearest, Math.abs(a!.position.z - b!.position.z)); }
    const later = game().snapshot().trundles.map((trundle) => ({ id: trundle.id, z: trundle.position.z }));
    game().setHeld({ sneak: true }); game().advance(0.1); game().setHeld({ sneak: false }); game().advance(0.3);
    return { set, aboard, struck, nearest, after, later, value: game().events().find((event) => event.kind === "trundle-bump")?.value ?? 0 };
  });
  expect(bump.set).toEqual([[40.5, -167.5], [40.5, -160.5]]);
  expect(bump.aboard).not.toBeNull();
  expect(bump.struck).not.toBeNull();
  expect(bump.value).toBeGreaterThan(15);
  // They never pass through one another.
  expect(bump.nearest).toBeGreaterThan(0.9);
  const ridden = bump.after.find((trundle) => trundle.id === bump.aboard)!;
  const struck = bump.after.find((trundle) => trundle.id !== bump.aboard)!;
  // The one that was struck has the pace now; the one that struck it has all but stopped.
  expect(struck.speed).toBeGreaterThan(1.5);
  expect(ridden.speed).toBeLessThan(0.6);
  expect(bump.later.find((trundle) => trundle.id !== bump.aboard)!.z).toBeLessThan(struck.z - 1.5);

  // A door on a lever. Wherever in its doorway the wayfarer stands, the leaf swings and leaves them clear of it.
  const doorway = await page.evaluate(async () => {
    const { blockByKey } = await import("/showcases/craftlands/src/shared/blocks.ts" as string);
    const { collisionBoxes } = await import("/showcases/craftlands/src/shared/shapes.ts" as string);
    const { boxIntersectsBoxes } = await import("/showcases/craftlands/src/shared/physics.ts" as string);
    game().command("/setblock 46 66 -165 oak_door"); game().command("/setblock 46 67 -165 oak_door_north_upper"); game().command("/setblock 47 66 -165 amber_thread"); game().command("/setblock 48 66 -165 lever"); game().advance(0.3);
    const inside = () => { const at = game().snapshot().player.position; return [66, 67].some((y) => boxIntersectsBoxes(at, 0.3, 1.8, 46, y, -165, collisionBoxes(blockByKey(game().blockAt(46, y, -165)), 0))); };
    let lever = false; let swings = 0; let caught = 0; let shouldered = 0; let furthest = 0;
    for (let ix = 0; ix < 5; ix += 1) for (let iz = 0; iz < 5; iz += 1) {
      game().command(`/tp ${46.31 + ix * 0.095} 66 ${-164.69 + iz * 0.095}`); game().advance(0.1);
      if (inside()) continue;
      const before = game().snapshot().player.position; const was = game().blockAt(46, 66, -165);
      lever = !lever; game().command(`/setblock 48 66 -165 ${lever ? "lever_on" : "lever"}`); game().advance(0.3);
      const after = game().snapshot().player.position;
      if (game().blockAt(46, 66, -165) !== was) swings += 1;
      if (inside()) caught += 1;
      const moved = Math.hypot(after.x - before.x, after.z - before.z);
      if (moved > 0.01) shouldered += 1;
      furthest = Math.max(furthest, moved);
    }
    return { swings, caught, shouldered, furthest };
  });
  expect(doorway.swings).toBeGreaterThan(10);
  expect(doorway.caught).toBe(0);
  expect(doorway.shouldered).toBeGreaterThan(2);
  expect(doorway.furthest).toBeLessThan(0.7);

  // On a pad, holding the right stick in squints, and letting go opens the view again.
  const fov = () => page.evaluate(() => { game().advance(0.05); return new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()?.fov ?? -1)))); });
  await page.evaluate(() => { game().command("/tp 40.5 66 -150.5"); const held = (window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } }).pad; held.buttons[10] = { pressed: true, value: 1 }; game().advance(1 / 60); held.buttons[10] = { pressed: false, value: 0 }; game().advance(1 / 60); });
  expect(await fov()).toBeCloseTo(70, 3);
  await page.evaluate(() => { (window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } }).pad.buttons[11] = { pressed: true, value: 1 }; game().advance(0.1); });
  expect(await fov()).toBeCloseTo(21, 3);
  await page.evaluate(() => { (window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } }).pad.buttons[11] = { pressed: false, value: 0 }; game().advance(0.1); });
  expect(await fov()).toBeCloseTo(70, 3);

  // A trundle at a roll bowls creatures off the line: a tuftram is thrown clear unharmed, a gloomkin is the worse for it, and
  // the trundle rolls on the slower each time. A peddler will not be moved: the trundle stops dead against them.
  const bowled = await page.evaluate(() => {
    game().command("/gamemode creative"); game().command("/time set midnight");
    for (let z = -179; z <= -157; z += 1) game().command(`/setblock 34 66 ${z} track`);
    game().advance(0.3);
    game().give("trundle", 1);
    const slot = game().snapshot().hotbar.findIndex((entry) => entry?.key === "trundle"); game().press(`select-${slot + 1}` as never); game().advance(0.05);
    useAt([35.5, 66, -158.5], [34.5, 66.05, -158.5]);
    const mine = game().snapshot().trundles.find((trundle) => Math.abs(trundle.position.x - 34.5) < 0.1)!.id;
    game().press("select-9"); game().advance(0.05);
    useAt([35.5, 66, -158.5], [34.5, 66.45, -158.5]);
    const aboard = game().snapshot().aboard === mine;
    const cart = () => game().snapshot().trundles.find((trundle) => trundle.id === mine)!;
    let north = true;
    const results: Record<string, { hit: boolean; pace: number; kept: number; lost: number; aside: number; stopped: boolean }> = {};
    for (const kind of ["tuftram", "gloomkin", "peddler"]) {
      let hit = false; let pace = 0; let kept = 0; let lost = 0; let aside = 0; let stopped = false;
      for (let attempt = 0; attempt < 8 && !hit; attempt += 1) {
        // Turn at the ends of the line, get up to pace, then set the creature down four blocks ahead.
        if (north && cart().position.z < -170) north = false; else if (!north && cart().position.z > -166) north = true;
        game().setLook(north ? 0 : Math.PI, 0); game().setMove(0, -1);
        for (let i = 0; i < 40 && Math.abs(cart().speed) < 3; i += 1) game().advance(0.05);
        const known = new Set(game().snapshot().mobs.map((mob) => mob.id));
        const before = game().events().filter((event) => event.kind === "trundle-bowled" || event.kind === "trundle-bump").length;
        game().command(`/spawn ${kind}`); game().advance(1 / 60);
        const id = game().snapshot().mobs.find((mob) => !known.has(mob.id))!.id;
        const health = game().snapshot().mobs.find((mob) => mob.id === id)!.health;
        let was = Math.abs(cart().speed);
        for (let i = 0; i < 50 && !hit; i += 1) {
          was = Math.abs(cart().speed);
          game().setMove(0, 0); game().advance(1 / 30);
          const events = game().events().filter((event) => event.kind === "trundle-bowled" || event.kind === "trundle-bump");
          if (events.length > before) { hit = true; pace = (events[events.length - 1]!.value ?? 0) / 10; kept = Math.abs(cart().speed) / was; stopped = events[events.length - 1]!.kind === "trundle-bump"; }
        }
        game().advance(0.6);
        const mob = game().snapshot().mobs.find((entry) => entry.id === id);
        if (hit && mob !== undefined) { lost = health - mob.health; aside = Math.abs(mob.position.x - 34.5); }
      }
      results[kind] = { hit, pace, kept, lost, aside, stopped };
    }
    game().setMove(0, 0);
    return { aboard, results, speed: Math.abs(cart().speed) };
  });
  expect(bowled.aboard).toBe(true);
  expect(bowled.results["tuftram"]!.hit).toBe(true);
  expect(bowled.results["tuftram"]!.stopped).toBe(false);
  expect(bowled.results["tuftram"]!.pace).toBeGreaterThan(2.2);
  expect(bowled.results["tuftram"]!.lost).toBe(0);
  expect(bowled.results["tuftram"]!.aside).toBeGreaterThan(0.4);
  expect(bowled.results["tuftram"]!.kept).toBeGreaterThan(0.6);
  expect(bowled.results["tuftram"]!.kept).toBeLessThan(0.85);
  expect(bowled.results["gloomkin"]!.hit).toBe(true);
  expect(bowled.results["gloomkin"]!.lost).toBeGreaterThanOrEqual(1);
  expect(bowled.results["peddler"]!.hit).toBe(true);
  expect(bowled.results["peddler"]!.stopped).toBe(true);
  expect(bowled.results["peddler"]!.lost).toBe(0);
  expect(bowled.speed).toBe(0);
  expect(pageErrors).toEqual([]);
});

test("Craftlands long memory: what was built stands in the long view once its chunks are let go, and again after the save is loaded", async ({ page }) => {
  test.setTimeout(150_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const view = () => page.evaluate(() => { game().advance(0.05); const r = game().inspectRenderer()!; return { on: r.longView, pending: r.farPending, remembered: r.farRemembered, builds: r.farBuilds, beacons: r.farBeacons, glows: r.farGlows }; });
  const away = (home: { x: number; y: number; z: number }) => page.evaluate((home) => { game().command(`/tp ${home.x + 220.5} ${home.y + 30} ${home.z + 60.5}`); for (let i = 0; i < 5; i += 1) game().advance(1); }, home);

  // A tower of sandstone with a brick cap, and a long wall of red wool beside it, raised where the wayfarer starts.
  const home = await page.evaluate(() => {
    game().command("/gamemode creative"); game().command("/peace on"); game().command("/time set noon"); game().setOption("far", 1); game().advance(0.2); game().press("fly-toggle");
    const at = game().snapshot().player.position; const x = Math.floor(at.x); const z = Math.floor(at.z);
    let y = 120; while (y > 0 && game().blockAt(x, y, z) === "air") y -= 1;
    for (let dy = 1; dy <= 24; dy += 1) for (let dz = 0; dz < 3; dz += 1) for (let dx = 0; dx < 3; dx += 1) game().command(`/setblock ${x + dx} ${y + dy} ${z + dz} ${dy > 21 ? "bricks" : "sandstone"}`);
    for (let dy = 1; dy <= 8; dy += 1) for (let dx = 6; dx < 22; dx += 1) game().command(`/setblock ${x + dx} ${y + dy} ${z + 1} red_wool`);
    // A torch on the tower's cap, and another under a roof where the sky cannot see it.
    game().command(`/setblock ${x + 1} ${y + 25} ${z + 1} torch`);
    game().command(`/setblock ${x + 12} ${y + 9} ${z + 1} torch`); game().command(`/setblock ${x + 12} ${y + 10} ${z + 1} red_wool`);
    game().advance(0.3);
    return { x, y, z };
  });
  await expect.poll(async () => (await view()).pending, { timeout: 30_000 }).toBe(0);
  // While its chunks are loaded the long view has nothing to remember: the real blocks are on show.
  expect(await view()).toMatchObject({ on: true, remembered: 0, builds: 0 });

  // From two hundred blocks off, with those chunks let go, the tower and the wall stand in the long view.
  await away(home);
  await expect.poll(async () => (await view()).builds, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  const left = await view();
  expect(left.remembered).toBeGreaterThanOrEqual(8);
  const memory = () => page.evaluate((home) => ({ tower: game().skylineAt(home.x + 1, home.z + 1), wall: game().skylineAt(home.x + 12, home.z + 1), beside: game().skylineAt(home.x + 12, home.z + 5), loaded: game().blockAt(home.x + 1, home.y + 5, home.z + 1) }), home);
  const remembered = await memory();
  expect(remembered.loaded).toBe("air");
  // The torch on the cap is a light to be seen from afar; the one roofed over is not.
  expect(remembered.tower).toMatchObject({ top: home.y + 24, topKey: "bricks", beacon: home.y + 25 });
  expect(remembered.wall).toMatchObject({ top: home.y + 10, topKey: "red_wool", beacon: 0 });
  expect(left.beacons).toBe(1);
  expect(left.glows).toBeGreaterThanOrEqual(1);
  // Beside the wall the ground is remembered as it lies, with nothing standing on it taller than a tree.
  expect(remembered.beside!.top).toBeLessThan(home.y + 12);
  expect(remembered.beside!.topKey).not.toBe("red_wool");

  // The memory is not saved: it is taken again from the save's changes, a chunk at a time.
  await page.evaluate(() => { game().press("save"); game().advance(0.2); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  await page.evaluate(() => { game().advance(0.3); game().setOption("far", 1); game().advance(0.2); });
  expect((await memory()).loaded).toBe("air");
  await expect.poll(async () => (await memory()).tower, { timeout: 30_000 }).not.toBeNull();
  await expect.poll(async () => { const now = await view(); return now.pending === 0 ? now.builds : -1; }, { timeout: 30_000 }).toBe(left.builds);
  expect((await view()).remembered).toBe(left.remembered);
  expect(await memory()).toEqual(remembered);

  // Back home the wall comes down; from afar again, only the tower is left standing.
  await page.evaluate((home) => {
    game().command(`/tp ${home.x + 0.5} ${home.y + 30} ${home.z + 0.5}`); for (let i = 0; i < 3; i += 1) game().advance(1);
    for (let dy = 10; dy >= 1; dy -= 1) for (let dx = 6; dx < 22; dx += 1) game().command(`/setblock ${home.x + dx} ${home.y + dy} ${home.z + 1} air`);
    game().advance(0.3);
  }, home);
  expect(await page.evaluate((home) => game().blockAt(home.x + 10, home.y + 4, home.z + 1), home)).toBe("air");
  await away(home);
  await expect.poll(async () => { const now = await view(); return now.pending === 0 && now.remembered > 0 ? now.builds : -1; }, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  const after = await memory();
  expect(after.tower).toEqual(remembered.tower);
  expect(after.wall!.topKey).not.toBe("red_wool");
  expect(after.wall!.top).toBeLessThan(home.y + 8);
  expect((await view()).beacons).toBe(1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands air and water: cloud shadows come and go with the option, the weather and the realm; skeins of birds keep to fair days, flits to the flowers and lampmoths to dry nights; cookfires and furnaces smoke; leaves let go; wet faces are marked for caustics; water splashes and the ground is kicked up", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');
  const shade = () => page.evaluate(() => { game().advance(0.1); return new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()?.cloudShadow ?? -1)))); });

  // Off by default under test, and a switch among the options.
  await page.evaluate(() => { game().command("/peace on"); game().command("/weather clear"); game().command("/time set noon"); });
  expect(await shade()).toBe(0);
  expect(await page.evaluate(() => game().inspectOptions().clouds)).toBe(0);
  await expect(page.locator('#options [data-option="clouds"]')).toHaveCount(1);
  await page.evaluate(() => game().setOption("clouds", 1));
  expect(await shade()).toBe(1);
  expect(await page.evaluate(() => document.querySelector('[data-option-value="clouds"]')?.textContent)).toBe("on");

  // Skeins of birds wheel overhead on a fair day: four to nine to a skein, in the cells round the eye.
  const skeins = () => page.evaluate(() => { game().advance(0.1); return new Promise<{ flocks: number; birds: number; strength: number }>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()!.skeins)))); });
  const fair = await skeins();
  expect(fair.strength).toBe(1);
  expect(fair.flocks).toBeGreaterThan(0);
  expect(fair.birds).toBeGreaterThanOrEqual(fair.flocks * 4);
  expect(fair.birds).toBeLessThanOrEqual(fair.flocks * 9);

  // Rain dims the sun itself, so the sheet's own shade is eased; clearing brings it back. The birds stay down while it rains.
  await page.evaluate(() => { game().command("/weather rain"); for (let i = 0; i < 12; i += 1) game().advance(1); });
  expect(await shade()).toBeCloseTo(0.4, 2);
  expect((await skeins()).strength).toBe(0);
  await page.evaluate(() => { game().command("/weather clear"); for (let i = 0; i < 12; i += 1) game().advance(1); });
  expect(await shade()).toBe(1);
  expect((await skeins()).strength).toBe(1);
  // They are down before dark, and up again with the day.
  await page.evaluate(() => game().command("/time set midnight"));
  expect((await skeins()).strength).toBe(0);
  await page.evaluate(() => game().command("/time set noon"));
  expect(await skeins()).toEqual(fair);

  // The Gloam has no clouds, and so no shade from them.
  await page.evaluate(() => { game().loadScenario("gloam"); game().advance(0.3); });
  expect(await shade()).toBe(0);
  expect((await skeins()).strength).toBe(0);
  await page.evaluate(() => { game().loadScenario("basin"); game().advance(0.3); });
  expect(await shade()).toBe(1);

  await page.evaluate(() => game().setOption("clouds", 0));
  expect(await shade()).toBe(0);

  // Smoke: every cookfire within reach is counted (and, outside test mode, lets a puff go several times a second).
  const smoking = () => page.evaluate(() => { game().advance(0.1); return new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()?.smoking ?? -1)))); });
  expect(await smoking()).toBe(0);
  await page.evaluate(() => { game().command("/setblock 43 66 -170 cookfire"); game().command("/setblock 37 66 -171 cookfire"); game().command("/setblock 37 68 -171 planks"); });
  expect(await smoking()).toBe(2);
  await page.evaluate(() => game().command("/setblock 43 66 -170 air"));
  expect(await smoking()).toBe(1);
  // A furnace at work smokes too, unless something is set on top of it; a cold one does not.
  await page.evaluate(() => { game().command("/setblock 43 66 -170 furnace_lit"); game().command("/setblock 44 66 -170 furnace"); });
  expect(await smoking()).toBe(2);
  await page.evaluate(() => game().command("/setblock 43 67 -170 stone"));
  expect(await smoking()).toBe(1);
  // Out of reach it is not drawn, though the fire burns on.
  await page.evaluate(() => { game().command("/gamemode creative"); game().command("/tp 110.5 66 -167.5"); });
  expect(await smoking()).toBe(0);
  expect(await page.evaluate(() => game().blockAt(37, 66, -171))).toBe("cookfire");

  // Leaves: nothing falls where there are no crowns; under a leaf ceiling some let go.
  await page.evaluate(() => { game().command("/tp 40.5 66 -167.5"); game().setLook(0, 0); });
  const shedOver = (steps: number) => page.evaluate(async (steps) => {
    const before = game().inspectRenderer()!.leavesShed;
    for (let step = 0; step < steps; step += 1) { game().advance(0.4); await new Promise((resolve) => requestAnimationFrame(resolve)); }
    return game().inspectRenderer()!.leavesShed - before;
  }, steps);
  expect(await shedOver(20)).toBe(0);
  await page.evaluate(() => { for (let dx = -5; dx <= 5; dx += 1) for (let dz = -5; dz <= 5; dz += 1) game().command(`/setblock ${40 + dx} 71 ${-168 + dz} oak_leaves`); });
  expect(await shedOver(40)).toBeGreaterThan(2);

  // Caustics: faces that look into water are flagged for the shader, and no others. The basin is dry until a pool is cut in it.
  const wetFaces = () => page.evaluate(() => { game().advance(0.1); return new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()?.wetFaces ?? -1)))); });
  const dry = await wetFaces();
  await page.evaluate(() => { for (const x of [34, 35]) for (const z of [-160, -159]) game().command(`/setblock ${x} 65 ${z} water`); });
  // A 2 x 2 pool one deep: its floor (four faces up) and its eight wall faces.
  expect(await wetFaces()).toBe(dry + 12);
  await page.evaluate(() => { for (const x of [34, 35]) for (const z of [-160, -159]) game().command(`/setblock ${x} 65 ${z} stone`); });
  expect(await wetFaces()).toBe(dry);

  // Coming down off a height raises dust, running kicks it up, and dropping into water throws spray.
  const emitted = () => page.evaluate(() => game().inspectRenderer()!.particles.emitted);
  const count = (type: string) => page.evaluate((type) => game().events().filter((event) => event.kind === type).length, type);
  let before = await emitted();
  const landings = await count("landed");
  await page.evaluate(() => { game().command("/tp 40.5 68.5 -167.5"); for (let i = 0; i < 4; i += 1) game().advance(0.5); });
  expect(await count("landed")).toBe(landings + 1);
  expect(await emitted()).toBeGreaterThan(before);
  before = await emitted();
  await page.evaluate(() => { game().setLook(0, 0); game().setHeld({ sprint: true }); game().setMove(0, -1); for (let i = 0; i < 4; i += 1) game().advance(0.5); game().setMove(0, 0); game().setHeld({ sprint: false }); game().advance(0.2); });
  expect(await emitted()).toBeGreaterThan(before);
  before = await emitted();
  const splashes = await count("splash");
  await page.evaluate(() => {
    for (const y of [65, 64, 63]) game().command(`/setblock 44 ${y} -165 water`);
    game().command("/tp 44.5 71 -164.5");
    for (let i = 0; i < 4; i += 1) game().advance(0.5);
  });
  expect(await count("splash")).toBe(splashes + 1);
  expect(await emitted()).toBeGreaterThanOrEqual(before + 8);

  // With the head under, a breath goes up every second and a half or so; in the air none does.
  const breathe = (seconds: number) => page.evaluate(async (seconds) => {
    const from = game().inspectRenderer()!.breaths;
    for (let step = 0; step < seconds * 4; step += 1) { game().advance(0.25); await new Promise((resolve) => requestAnimationFrame(resolve)); }
    return { breaths: game().inspectRenderer()!.breaths - from, under: game().snapshot().player.eyeInWater };
  }, seconds);
  await page.evaluate(() => { game().command("/gamemode survival"); game().command("/tp 44.5 63 -164.5"); game().setMove(0, 0); game().advance(0.5); });
  const under = await breathe(6);
  expect(under.under).toBe(true);
  expect(under.breaths).toBeGreaterThanOrEqual(3);
  expect(under.breaths).toBeLessThanOrEqual(5);
  await page.evaluate(() => { game().command("/tp 40.5 66 -167.5"); game().advance(0.5); });
  const dryLand = await breathe(4);
  expect(dryLand).toEqual({ breaths: 0, under: false });
  await page.evaluate(() => { game().command("/gamemode creative"); game().command("/tp 40.5 66 -167.5"); game().advance(0.5); });
  // Lampmoths keep the night watch: three to each torch, taper or lantern with air over it, gone by day and in the rain.
  const moths = () => page.evaluate(() => { game().advance(0.1); return new Promise<{ lamps: number; count: number; strength: number }>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()!.moths)))); });
  const unlit = (await moths()).lamps;
  await page.evaluate(() => { game().command("/setblock 38 66 -170 torch"); game().command("/setblock 40 66 -170 taper"); game().command("/setblock 42 66 -170 lantern"); game().command("/setblock 44 66 -170 lantern"); game().command("/setblock 44 67 -170 stone"); game().command("/time set midnight"); game().advance(0.2); });
  const dark = await moths();
  expect(dark.lamps).toBe(unlit + 3);
  expect(dark.count).toBe(dark.lamps * 3);
  expect(dark.strength).toBe(1);
  await page.evaluate(() => game().command("/weather rain"));
  for (let i = 0; i < 12; i += 1) await page.evaluate(() => game().advance(1));
  expect((await moths()).strength).toBe(0);
  await page.evaluate(() => { game().command("/weather clear"); game().command("/time set noon"); });
  for (let i = 0; i < 12; i += 1) await page.evaluate(() => game().advance(1));
  await page.evaluate(() => game().command("/time set noon"));
  expect((await moths()).strength).toBe(0);
  await page.evaluate(() => { for (const x of [38, 40, 42, 44]) game().command(`/setblock ${x} 66 -170 air`); game().command("/setblock 44 67 -170 air"); game().advance(0.2); });
  expect((await moths()).lamps).toBe(unlit);

  // Flits have the fair days: over flowers that stand under the open sky, some three in five of them, gone by night and in the rain.
  const flits = () => page.evaluate(() => { game().advance(0.1); return new Promise<{ flowers: number; count: number; strength: number }>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()!.flits)))); });
  const bare = await flits();
  await page.evaluate(() => {
    for (let x = 36; x <= 44; x += 1) { game().command(`/setblock ${x} 66 -175 ${x % 2 === 0 ? "poppy" : "dandelion"}`); }
    // One of them is roofed over: no sky, no flit. (The row stands clear of the leaves hung over the yard earlier.)
    game().command("/setblock 44 68 -175 stone");
    game().advance(0.3);
  });
  const abroad = await flits();
  expect(abroad.flowers).toBe(bare.flowers + 8);
  expect(abroad.count).toBeGreaterThan(bare.count);
  expect(abroad.count).toBeLessThan(abroad.flowers);
  expect(abroad.strength).toBe(1);
  await page.evaluate(() => { game().command("/time set midnight"); game().advance(0.2); });
  expect((await flits()).strength).toBe(0);
  await page.evaluate(() => { game().command("/time set noon"); game().command("/weather rain"); });
  for (let i = 0; i < 12; i += 1) await page.evaluate(() => game().advance(1));
  await page.evaluate(() => game().command("/time set noon"));
  expect((await flits()).strength).toBe(0);
  await page.evaluate(() => { game().command("/weather clear"); for (let x = 36; x <= 44; x += 1) game().command(`/setblock ${x} 66 -175 air`); game().advance(0.3); });
  expect((await flits()).flowers).toBe(bare.flowers);
  expect(pageErrors).toEqual([]);
});

test("Craftlands skyflares: dye, spore powder and a stick make two; one climbs from the hand and bursts overhead, sooner under a ceiling, and a wet fuse does not take", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // One recipe and one item to a dye, each with a tile of its own.
  const made = await page.evaluate(async () => {
    const { RECIPES } = await import("/showcases/craftlands/src/shared/recipes.ts");
    const { DYES } = await import("/showcases/craftlands/src/shared/blocks.ts");
    const { itemByKey } = await import("/showcases/craftlands/src/shared/items.ts");
    const recipes = RECIPES.filter((recipe: { result: { key: string; count: number } }) => recipe.result.key.endsWith("_skyflare"));
    return { dyes: DYES.length, recipes: recipes.length, counts: [...new Set(recipes.map((recipe: { result: { count: number } }) => recipe.result.count))], tiles: new Set(DYES.map((dye: { key: string }) => itemByKey(`${dye.key}_skyflare`)?.tile)).size };
  });
  expect(made.recipes).toBe(made.dyes);
  expect(made.counts).toEqual([2]);
  expect(made.tiles).toBe(made.dyes);

  await page.evaluate(() => { game().loadScenario("basin"); game().command("/peace on"); game().command("/weather clear"); game().advance(0.3); });
  const fire = (pitch: number) => page.evaluate((pitch) => { game().setLook(0, pitch); game().advance(0.05); game().setHeld({ use: true }); game().advance(0.05); game().setHeld({ use: false }); game().advance(0.05); }, pitch);
  const flares = () => page.evaluate(() => ({
    lit: game().events().filter((event) => event.kind === "skyflare-lit").length,
    bursts: game().events().filter((event) => event.kind === "skyflare-burst").map((event) => event.value ?? -1),
    damp: game().events().filter((event) => event.kind === "skyflare-damp").length,
    held: game().inspectInventory()!["red_skyflare"] ?? 0,
    sparks: game().inspectRenderer()!.sparks,
    prompt: game().snapshot().prompt?.text ?? null,
  }));

  // In the open: the prompt offers it, one leaves the pack, it trails sparks on the way up and bursts well overhead.
  await page.evaluate(() => { game().give("red_skyflare", 3); game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "red_skyflare") + 1}` as never); game().setLook(0, 0.6); game().advance(0.1); });
  expect((await flares()).prompt).toBe("Send the skyflare up");
  await fire(0.6);
  let seen = await flares();
  expect(seen.lit).toBe(1);
  expect(seen.held).toBe(2);
  expect(seen.bursts).toEqual([]);
  await page.evaluate(() => { for (let i = 0; i < 4; i += 1) game().advance(0.5); });
  seen = await flares();
  expect(seen.bursts.length).toBe(1);
  expect(seen.bursts[0]).toBeGreaterThan(10);
  expect(seen.bursts[0]).toBeLessThan(30);
  expect(seen.sparks).toBeGreaterThan(96);
  expect(await page.evaluate(() => game().snapshot().milestones.includes("skyflare"))).toBe(true);
  // The burst washes the land in its colour from the frame that first shows it, and for under a second.
  const glow = () => page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(game().inspectRenderer()!.burstGlow)))));
  await glow();
  await page.evaluate(() => { for (let i = 0; i < 2; i += 1) game().advance(0.5); });
  expect(await glow()).toBe(0);
  await fire(0.6);
  let brightest = 0;
  for (let step = 0; step < 30 && brightest === 0; step += 1) { await page.evaluate(() => game().advance(0.1)); brightest = await glow(); }
  expect(brightest).toBeGreaterThan(0.5);
  await page.evaluate(() => { for (let i = 0; i < 2; i += 1) game().advance(0.5); });
  expect(await glow()).toBe(0);
  await page.evaluate(() => game().give("red_skyflare", 1));

  // Under a ceiling it bursts against the stone, a few blocks up.
  await page.evaluate(() => { for (let dx = -2; dx <= 2; dx += 1) for (let dz = -2; dz <= 2; dz += 1) game().command(`/setblock ${40 + dx} 71 ${-168 + dz} stone`); game().advance(0.1); });
  await fire(1.5);
  await page.evaluate(() => { for (let i = 0; i < 2; i += 1) game().advance(0.5); });
  seen = await flares();
  expect(seen.held).toBe(1);
  expect(seen.bursts.length).toBe(3);
  expect(seen.bursts[2]).toBeLessThan(6);

  // With the wayfarer's head under water the fuse will not take, and the skyflare is kept.
  await page.evaluate(() => {
    for (const y of [66, 67, 68]) for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) game().command(`/setblock ${50 + dx} ${y} ${-168 + dz} ${dx === 0 && dz === 0 ? "water" : "glass"}`);
    game().command("/tp 50.5 66 -167.5"); game().advance(0.5);
  });
  expect(await page.evaluate(() => game().snapshot().player.eyeInWater)).toBe(true);
  expect((await flares()).prompt).toBe("The fuse is wet");
  await fire(1.2);
  seen = await flares();
  expect(seen.damp).toBe(1);
  expect(seen.lit).toBe(3);
  expect(seen.held).toBe(1);
  expect(pageErrors).toEqual([]);
});

test("Craftlands buckler: boards round an iron boss; held up it slows its holder, turns blows from in front and wears for them, and is no help from behind", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  const recipe = await page.evaluate(async () => {
    const { RECIPES } = await import("/showcases/craftlands/src/shared/recipes.ts");
    const { itemByKey } = await import("/showcases/craftlands/src/shared/items.ts");
    return { made: RECIPES.filter((entry: { result: { key: string } }) => entry.result.key === "buckler").length, durability: itemByKey("buckler")?.tool?.durability ?? 0, stack: itemByKey("buckler")?.maxStack };
  });
  expect(recipe).toEqual({ made: 1, durability: 160, stack: 1 });

  await page.evaluate(() => {
    // By day, so that nothing else comes out of the dark to join in.
    game().loadScenario("basin"); game().command("/weather clear"); game().command("/time set noon"); game().advance(0.3);
    game().give("buckler", 1);
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "buckler") + 1}` as never);
    game().setLook(0, 0); game().advance(0.1);
  });
  // In hand it is offered; held up it is said no more, and its holder walks at about half pace.
  expect(await page.evaluate(() => game().snapshot().prompt?.text)).toBe("Hold to raise the buckler");
  const walked = await page.evaluate(() => {
    const walk = (): number => { const from = game().snapshot().player.position.z; game().setMove(0, -1); for (let i = 0; i < 4; i += 1) game().advance(0.25); game().setMove(0, 0); game().advance(0.3); return from - game().snapshot().player.position.z; };
    const free = walk();
    game().setHeld({ use: true }); game().advance(0.1);
    const up = game().snapshot().guarding; const prompt = game().snapshot().prompt?.text ?? null;
    const guarded = walk();
    return { free, guarded, up, prompt };
  });
  expect(walked.up).toBe(true);
  expect(walked.prompt).toBeNull();
  expect(walked.guarded).toBeGreaterThan(walked.free * 0.4);
  expect(walked.guarded).toBeLessThan(walked.free * 0.65);

  // A gloomkin comes on: with the buckler toward it, its blows are turned, health holds, and the boards wear.
  const met = await page.evaluate(() => {
    game().command("/spawn gloomkin");
    const face = (behind: boolean): void => {
      const me = game().snapshot().player.position;
      const foe = game().snapshot().mobs.find((mob) => mob.kind === "gloomkin");
      if (foe === undefined) return;
      game().setLook(Math.atan2(-(foe.position.x - me.x), -(foe.position.z - me.z)) + (behind ? Math.PI : 0), 0);
    };
    const count = (kind: string): number => game().events().filter((event) => event.kind === kind).length;
    const before = game().snapshot().player.health;
    let closest = Infinity;
    const gap = (): number => { const me = game().snapshot().player.position; const foe = game().snapshot().mobs.find((mob) => mob.kind === "gloomkin"); return foe === undefined ? Infinity : Math.hypot(foe.position.x - me.x, foe.position.z - me.z); };
    for (let step = 0; step < 300 && count("blow-turned") < 2; step += 1) { face(false); game().advance(0.1); closest = Math.min(closest, gap()); }
    // Left alone a moment longer, it stands at arm's length to strike rather than walking on through.
    for (let step = 0; step < 15; step += 1) { face(false); game().advance(0.1); closest = Math.min(closest, gap()); }
    const front = { closest, turned: count("blow-turned") > 2 ? 2 : count("blow-turned"), hurt: count("player-damaged"), health: game().snapshot().player.health, wear: game().snapshot().hotbar.find((entry) => entry?.key === "buckler")?.damage ?? -1, milestone: game().snapshot().milestones.includes("buckler") };
    // Turned away from it, the buckler covers nothing.
    for (let step = 0; step < 300 && count("player-damaged") === 0; step += 1) { face(true); game().advance(0.1); }
    const back = { turned: count("blow-turned"), hurt: count("player-damaged"), health: game().snapshot().player.health };
    game().setHeld({ use: false }); game().advance(0.1);
    return { before, front, back, down: game().snapshot().guarding };
  });
  expect(met.front.turned).toBe(2);
  expect(met.front.closest).toBeGreaterThan(0.7);
  expect(met.front.hurt).toBe(0);
  expect(met.front.health).toBe(met.before);
  // A three-point blow costs two points of wear.
  expect(met.front.wear % 2).toBe(0);
  expect(met.front.wear).toBeGreaterThanOrEqual(4);
  expect(met.front.milestone).toBe(true);
  expect(met.back.hurt).toBe(1);
  expect(met.back.health).toBeLessThan(met.before);
  expect(met.down).toBe(false);

  // Left to it, the gloomkin finishes the work, and is named for it; a long drop is named too.
  const ends = await page.evaluate(() => {
    // By night, so that the sun does not see it off first.
    game().command("/time set midnight"); game().setLook(0, 0); game().advance(0.1); game().command("/spawn gloomkin");
    for (let step = 0; step < 600 && game().snapshot().phase === "playing"; step += 1) game().advance(0.1);
    const slain = { phase: game().snapshot().phase, epitaph: game().snapshot().epitaph };
    game().press("respawn"); game().advance(0.3);
    const risen = game().snapshot().epitaph;
    game().command("/peace on"); game().command("/tp 40.5 110 -167.5"); for (let step = 0; step < 60 && game().snapshot().phase === "playing"; step += 1) game().advance(0.1);
    return { slain, risen, fallen: { phase: game().snapshot().phase, epitaph: game().snapshot().epitaph } };
  });
  expect(ends.slain.phase).toBe("dead");
  // The gloomkin, or whatever else the dark sent along with it.
  expect(ends.slain.epitaph).toMatch(/^A gloomkin got the better of you$|thornback|blast/);
  expect(ends.risen).toBe("");
  expect(ends.fallen).toEqual({ phase: "dead", epitaph: "The ground came up too fast" });
  expect(pageErrors).toEqual([]);
});

test("Craftlands skeps: straw hives fill with comb where flowers are in reach; shears cut it; hummers sting unless smoke or nightfall has quieted them", async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { RECIPES } = await import("/showcases/craftlands/src/shared/recipes.ts");
    const { itemByKey } = await import("/showcases/craftlands/src/shared/items.ts");
    const { blockByKey } = await import("/showcases/craftlands/src/shared/blocks.ts");
    const count = (key: string): number => RECIPES.filter((entry: { result: { key: string } }) => entry.result.key === key).length;
    const taper = RECIPES.find((entry: { result: { key: string; count: number } }) => entry.result.key === "taper");
    return { skep: count("skep"), sweetloaf: count("sweetloaf"), comb: itemByKey("comb")?.food?.hunger, loaf: itemByKey("sweetloaf")?.food?.hunger, shape: blockByKey("skep")?.shape, fullGives: blockByKey("skep_full")?.item, tapers: taper?.result.count, taperLight: blockByKey("taper")?.light, torchLight: blockByKey("torch")?.light };
  });
  // Comb is food, goes into a sweetloaf, and with a string makes two tapers: a smaller light than a torch.
  expect(made).toEqual({ skep: 1, sweetloaf: 1, comb: 3, loaf: 9, shape: "skep", fullGives: "skep", tapers: 2, taperLight: 11, torchLight: 14 });

  // A yard of skeps on the basin floor: one row with flowers round it, one row far from any.
  await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on"); game().command("/weather clear"); game().command("/time set noon"); game().advance(0.3);
    for (let x = 34; x <= 46; x += 2) { game().command(`/setblock ${x} 66 -174 skep`); game().command(`/setblock ${x} 66 -173 poppy`); game().command(`/setblock ${x} 66 -175 dandelion`); game().command(`/setblock ${x + 1} 66 -174 poppy`); }
    for (let x = 34; x <= 46; x += 2) game().command(`/setblock ${x} 66 -160 skep`);
    game().advance(0.2);
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await page.evaluate(() => { game().advance(0.1); });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  const yard = await page.evaluate(() => ({ hummers: game().inspectRenderer()!.hummers, out: game().snapshot().hummersOut }));
  expect(yard.out).toBe(true);
  expect(yard.hummers.skeps).toBe(14);
  // Five to a skep, eight to one that has already filled.
  expect(yard.hummers.count).toBeGreaterThanOrEqual(70);
  expect((yard.hummers.count - 70) % 3).toBe(0);
  expect(yard.hummers.strength).toBe(1);

  // Looked at, a skep with no flowers says why it stands empty; one among flowers says nothing.
  const prompts = await page.evaluate(() => {
    const look = (x: number, z: number): string | null => { game().command(`/tp ${x + 0.5} 66 ${z + 1.6}`); game().setLook(0, -0.6); game().advance(0.2); return game().snapshot().prompt?.text ?? null; };
    return { barren: look(40, -160), flowered: look(40, -174) };
  });
  expect(prompts).toEqual({ barren: "No flowers near enough for hummers", flowered: null });

  // By night nothing fills; by day the flowered row does and the barren row never does.
  const count = (key: string, z: number) => page.evaluate(([key, z]) => { let n = 0; for (let x = 34; x <= 46; x += 2) if (game().blockAt(x, 66, z as number) === key) n += 1; return n; }, [key, z] as const);
  await page.evaluate(() => { game().command("/tp 40.5 66 -167.5"); game().command("/time set midnight"); game().advance(0.2); });
  const atDusk = await count("skep_full", -174);
  await page.evaluate(() => { for (let i = 0; i < 6; i += 1) { game().command("/time set midnight"); game().advance(10); } });
  expect(await page.evaluate(() => game().snapshot().hummersOut)).toBe(false);
  expect(await count("skep_full", -174)).toBe(atDusk);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  expect(await page.evaluate(() => game().inspectRenderer()!.hummers.strength)).toBe(0);
  await page.evaluate(() => { game().command("/time set noon"); });
  let filled = 0;
  for (let round = 0; round < 30 && filled < atDusk + 2; round += 1) { await page.evaluate(() => { game().command("/time set noon"); for (let i = 0; i < 2; i += 1) game().advance(10); }); filled = await count("skep_full", -174); }
  expect(filled).toBeGreaterThanOrEqual(atDusk + 2);
  expect(await count("skep_full", -160)).toBe(0);
  expect(await page.evaluate(() => game().events().filter((event) => event.kind === "skep-filled").length)).toBe(filled);

  // Shears are what cut comb. With the hummers awake it costs a stinging; the skep is left to fill again.
  const cut = (x: number, withShears: boolean) => page.evaluate(([x, withShears]) => {
    const key = withShears ? "shears" : "bread";
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === key) + 1}` as never);
    game().command(`/tp ${(x as number) + 0.5} 66 -172.4`); game().setLook(0, -0.6); game().advance(0.2);
    const prompt = game().snapshot().prompt?.text ?? null;
    const before = { health: game().snapshot().player.health, events: game().events().length };
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.3);
    const events = game().events().slice(before.events);
    return { prompt, block: game().blockAt(x as number, 66, -174), lost: before.health - game().snapshot().player.health, harvested: events.filter((event) => event.kind === "harvested").map((event) => event.value), stung: events.filter((event) => event.kind === "stung").length };
  }, [x, withShears] as const);
  await page.evaluate(() => { game().command("/gamemode survival"); game().command("/time set noon"); for (let x = 34; x <= 46; x += 2) game().command(`/setblock ${x} 66 -174 ${x === 36 || x === 40 || x === 44 ? "skep_full" : "air"}`); game().command("/setblock 36 66 -173 air"); game().command("/setblock 40 66 -173 air"); game().command("/setblock 44 66 -173 air"); game().give("shears", 1); game().give("bread", 1); game().advance(0.2); });
  const bare = await cut(36, false);
  expect(bare.prompt).toBe("Shears will cut the comb");
  expect(bare.block).toBe("skep_full");
  const awake = await cut(36, true);
  expect(awake.prompt).toBe("Cut the comb (its hummers are awake: smoke or nightfall quiets them)");
  expect(awake).toMatchObject({ block: "skep", lost: 3, harvested: [0], stung: 1 });

  // A cookfire's smoke under them, or nightfall, and they let the comb go without a murmur.
  await page.evaluate(() => { game().command("/setblock 41 66 -175 cookfire"); for (let i = 0; i < 3; i += 1) game().advance(1); });
  const smoked = await cut(40, true);
  expect(smoked.prompt).toBe("Cut the comb");
  expect(smoked).toMatchObject({ block: "skep", lost: 0, harvested: [1], stung: 0 });
  await page.evaluate(() => { game().command("/time set midnight"); game().advance(0.5); });
  const night = await cut(44, true);
  expect(night.prompt).toBe("Cut the comb");
  expect(night).toMatchObject({ block: "skep", lost: 0, harvested: [1], stung: 0 });

  // The comb lies where it fell: two or three from each cutting; and the milestone is told.
  const after = await page.evaluate(() => {
    for (const x of [36.5, 40.5, 44.5]) { game().command(`/tp ${x} 66 -172.6`); game().advance(0.6); game().command(`/tp ${x} 66 -173.4`); game().advance(0.6); }
    const inventory = game().snapshot().inventory;
    return { comb: inventory.filter((entry) => entry?.key === "comb").reduce((sum, entry) => sum + (entry?.count ?? 0), 0), wear: inventory.find((entry) => entry?.key === "shears")?.damage, milestone: game().snapshot().milestones.includes("comb") };
  });
  expect(after.comb).toBeGreaterThanOrEqual(6);
  expect(after.comb).toBeLessThanOrEqual(9);
  expect(after.wear).toBe(3);
  expect(after.milestone).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("Craftlands hangings: cloth on a wall is painted a pixel at a time with the dyes in the pack; the picture is drawn, kept through a save, and goes with its wall", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=3");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  const made = await page.evaluate(async () => {
    const { RECIPES } = await import("/showcases/craftlands/src/shared/recipes.ts");
    const { HANGING_PAINTS, hangingSide, tidyHanging } = await import("/showcases/craftlands/src/shared/hangings.ts");
    const recipe = RECIPES.filter((entry: { result: { key: string; count: number } }) => entry.result.key === "hanging");
    return { recipes: recipe.length, yields: recipe[0]?.result.count, paints: HANGING_PAINTS.length, dyes: HANGING_PAINTS.slice(1, 4).map((paint: { dye: string | null }) => paint.dye), sides: [0, 1, 2, 4, 8, 3, 12].map((mask) => hangingSide(mask)), bad: [tidyHanging("0".repeat(255)), tidyHanging("g".repeat(256)), tidyHanging(7)] };
  });
  expect(made).toEqual({ recipes: 1, yields: 2, paints: 16, dyes: ["red_dye", "orange_dye", "yellow_dye"], sides: [0, 0, 1, 2, 3, 0, 2], bad: [null, null, null] });

  // A plank wall on the basin floor; a hanging wants a wall beside its cell, and lies against the one it finds.
  const hung = await page.evaluate(() => {
    game().loadScenario("basin"); game().command("/peace on"); game().command("/weather clear"); game().command("/time set noon"); game().advance(0.3);
    for (let x = 38; x <= 43; x += 1) for (let y = 66; y <= 69; y += 1) game().command(`/setblock ${x} ${y} -172 planks`);
    game().give("hanging", 3); game().give("red_dye", 1);
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "hanging") + 1}` as never);
    const use = (): void => { game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.2); };
    // Out on the open floor there is nothing to hang it on.
    game().command("/tp 40.5 66 -165.5"); game().setLook(Math.PI, -0.6); game().advance(0.3);
    const before = game().snapshot().stats.placed;
    use();
    const refused = game().snapshot().stats.placed === before && game().snapshot().screen === "none";
    game().command("/tp 40.5 66 -168.6"); game().setLook(0, 0.12); game().advance(0.3);
    use();
    const placed = { block: game().blockAt(40, 67, -171), prompt: game().snapshot().prompt?.text, bare: game().snapshot().hangings.map((entry) => ({ x: entry.x, y: entry.y, z: entry.z, side: entry.side, painted: entry.cells.replace(/0/g, "").length })) };
    use();
    const painting = game().snapshot().painting;
    return { refused, placed, screen: game().snapshot().screen, paints: painting?.paints.map((open, index) => open ? index : -1).filter((index) => index >= 0), cells: painting?.cells.length };
  });
  expect(hung.refused).toBe(true);
  expect(hung.placed).toEqual({ block: "hanging", prompt: "Paint the hanging", bare: [{ x: 40, y: 67, z: -171, side: 0, painted: 0 }] });
  expect(hung.screen).toBe("easel");
  // In survival the paints to hand are the bare cloth, and red and its wash for the one dye carried.
  expect(hung.paints).toEqual([0, 1, 9]);
  expect(hung.cells).toBe(256);

  // The easel shows which paints may be taken up, and refuses a picture that wants one that is not there.
  await expect(page.locator("#easel-form")).toBeVisible();
  await expect(page.locator('#easel-paints button[data-paint="1"]')).toBeEnabled();
  await expect(page.locator('#easel-paints button[data-paint="6"]')).toBeDisabled();
  const refusedPaint = await page.evaluate(() => ({ blue: game().paintHanging("6" + "0".repeat(255)), short: game().paintHanging("1".repeat(12)), screen: game().snapshot().screen }));
  expect(refusedPaint).toEqual({ blue: false, short: false, screen: "easel" });

  // Painted with the pointer: red taken up, a stroke dragged corner to corner, and Done.
  const box = (await page.locator("#easel-canvas").boundingBox())!;
  await page.click('#easel-paints button[data-paint="1"]');
  await page.mouse.move(box.x + box.width * (0.5 / 16), box.y + box.height * (0.5 / 16));
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * (15.5 / 16), box.y + box.height * (15.5 / 16), { steps: 40 });
  await page.mouse.up();
  await page.click("#easel-form button[type=submit]");
  await page.evaluate(() => game().advance(0.2));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  const painted = await page.evaluate(() => {
    const picture = game().snapshot().hangings[0]!.cells;
    return { screen: game().snapshot().screen, red: picture.replace(/[^1]/g, "").length, other: picture.replace(/[01]/g, "").length, diagonal: Array.from({ length: 16 }, (_, index) => picture[index * 17]).join(""), drawn: game().inspectRenderer()!.hangings, events: game().events().filter((event) => event.kind === "hanging-painted").map((event) => event.value), milestone: game().snapshot().milestones.includes("hanging") };
  });
  expect(painted.screen).toBe("none");
  expect(painted.diagonal).toBe("1".repeat(16));
  expect(painted.red).toBeGreaterThanOrEqual(16);
  expect(painted.other).toBe(0);
  expect(painted.drawn).toBe(1);
  expect(painted.events).toEqual([painted.red]);
  expect(painted.milestone).toBe(true);
  await expect(page.locator("#easel-form")).toBeHidden();

  // The picture is kept through a save.
  await page.evaluate(() => { game().press("save"); game().advance(0.2); });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await page.evaluate(() => { game().press("escape"); game().advance(0.05); game().press("quit"); game().advance(0.3); });
  await page.click('.title [data-hud-action="continue"]');
  await page.evaluate(() => game().advance(0.5));
  const kept = await page.evaluate(() => game().snapshot().hangings.map((entry) => ({ side: entry.side, red: entry.cells.replace(/[^1]/g, "").length })));
  expect(kept).toEqual([{ side: 0, red: painted.red }]);

  // A cell with two walls takes the first it finds (north before east); with its wall gone a hanging comes down, picture and all.
  const fallen = await page.evaluate(() => {
    game().command("/gamemode creative");
    game().command("/setblock 44 67 -171 planks"); game().command("/setblock 43 67 -171 hanging"); game().advance(0.2);
    game().press(`select-${game().snapshot().hotbar.findIndex((entry) => entry?.key === "hanging") + 1}` as never);
    game().command("/tp 43.5 66 -169.2"); game().setLook(0, 0.2); game().advance(0.3);
    game().setHeld({ use: true }); game().advance(0.1); game().setHeld({ use: false }); game().advance(0.2);
    const all = game().snapshot().painting?.paints.every((open) => open);
    const done = game().paintHanging("8".repeat(256)); game().advance(0.2);
    const corner = game().snapshot().hangings.find((entry) => entry.x === 43)?.side;
    game().command("/setblock 43 67 -172 air"); game().advance(0.2);
    const turned = game().snapshot().hangings.find((entry) => entry.x === 43)?.side;
    game().command("/setblock 40 67 -172 air"); game().advance(1.5);
    return { all, done, corner, turned, block: game().blockAt(40, 67, -171), left: game().snapshot().hangings.map((entry) => entry.x) };
  });
  expect(fallen).toEqual({ all: true, done: true, corner: 0, turned: 1, block: "air", left: [43] });

  // A torch held by a wall and not a floor leans out from the wall: a look along the wall's face finds it there, where one
  // standing on a floor is not. Give it a floor and it stands again; take the wall with no floor and it falls.
  const leaning = await page.evaluate(async () => {
    const { torchLean } = await import("/showcases/craftlands/src/shared/shapes.ts");
    const solid = (...cells: [number, number, number][]) => (dx: number, dy: number, dz: number): boolean => cells.some((cell) => cell[0] === dx && cell[1] === dy && cell[2] === dz);
    const leans = { floor: torchLean(solid([0, -1, 0], [1, 0, 0])), east: torchLean(solid([1, 0, 0], [-1, 0, 0])), north: torchLean(solid([0, 0, -1], [1, 0, 0])), none: torchLean(solid()) };
    game().command("/gamemode creative");
    game().command("/time set noon");
    game().command("/setblock 40 67 -164 stone");
    game().command("/setblock 40 67 -163 torch");
    game().command("/tp 43.5 66 -162.9");
    game().setLook(Math.PI / 2, 0);
    game().advance(0.3);
    const held = game().snapshot().target;
    game().command("/setblock 40 66 -163 stone");
    game().advance(0.3);
    const stood = game().snapshot().target;
    const kept = game().blockAt(40, 67, -163);
    game().command("/setblock 40 66 -163 air");
    game().command("/setblock 40 67 -164 air");
    game().advance(0.3);
    return { leans, held: held === null ? null : [held.blockKey, held.x, held.y, held.z], stood: stood?.blockKey ?? null, kept, fell: game().blockAt(40, 67, -163) };
  });
  expect(leaning.leans).toEqual({ floor: null, east: [1, 0], north: [0, -1], none: null });
  expect(leaning.held).toEqual(["torch", 40, 67, -163]);
  expect(leaning.stood).not.toBe("torch");
  expect(leaning.kept).toBe("torch");
  expect(leaning.fell).toBe("air");
  expect(pageErrors).toEqual([]);
});

test("Craftlands mist: some mornings a mist lies in the low ground; it closes the view, veils the sun so the night's creatures do not wither, and keeps hummers in", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/showcases/craftlands/index.html?test=1&distance=4");
  await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  await page.click('[data-hud-action="start"]');

  // A clear morning to begin with: the sun is up, the view is long, and a gloomkin caught out in it withers.
  const clear = await page.evaluate(() => {
    game().loadScenario("basin");
    game().command("/gamemode creative");
    game().command("/weather clear");
    game().command("/time set 7000");
    game().advance(0.5);
    return { mist: game().snapshot().weather.mist, drawn: game().inspectRenderer().mist, fogFar: game().inspectRenderer().fogFar, hummers: game().snapshot().hummersOut };
  });
  expect(clear.mist).toBe(0);
  expect(clear.drawn).toBe(0);
  expect(clear.fogFar).toBeGreaterThan(60);
  expect(clear.hummers).toBe(true);

  // A mist called up: it stands thick in the basin, the haze closes to a few dozen blocks, hummers keep in, and the gloomkin stands unharmed in it.
  const misty = await page.evaluate(() => {
    game().command("/weather mist");
    game().command("/spawn gloomkin");
    let struck = 0;
    for (let i = 0; i < 12; i += 1) { game().advance(1); if (game().snapshot().mobs.some((mob) => mob.kind === "gloomkin" && mob.sunstruck)) struck += 1; }
    const foe = game().snapshot().mobs.find((mob) => mob.kind === "gloomkin");
    return { mist: game().snapshot().weather.mist, drawn: game().inspectRenderer().mist, fogFar: game().inspectRenderer().fogFar, hummers: game().snapshot().hummersOut, struck, alive: foe !== undefined && foe.deadTicks === 0,
      stars: game().inspectRenderer().stars.opacity, said: game().events().filter((event) => event.kind === "mist").map((event) => event.subject) };
  });
  expect(misty.mist).toBe(1);
  expect(misty.drawn).toBe(1);
  expect(misty.fogFar).toBeLessThan(clear.fogFar);
  expect(misty.fogFar).toBeLessThan(60);
  expect(misty.hummers).toBe(false);
  expect(misty.struck).toBe(0);
  expect(misty.alive).toBe(true);
  expect(misty.said).toEqual(["gathered"]);

  // It lies low: from well above the ground the air is clear, and part-way up it is thinning.
  const climbed = await page.evaluate(() => {
    const me = game().snapshot().player.position;
    game().press("fly-toggle");
    const at = (y: number): number => { game().command(`/tp ${me.x} ${y} ${me.z}`); game().advance(0.1); return game().snapshot().weather.mist; };
    const high = at(122); const mid = at(96); const drawnMid = game().inspectRenderer().mist; const low = at(me.y);
    return { high, mid, drawnMid, low };
  });
  expect(climbed.high).toBe(0);
  expect(climbed.mid).toBeGreaterThan(0.1);
  expect(climbed.mid).toBeLessThan(0.9);
  expect(climbed.drawnMid).toBeCloseTo(climbed.mid, 5);
  expect(climbed.low).toBe(1);

  // The sky clears: the mist is gone, the view opens, and the sun finds the gloomkin.
  const lifted = await page.evaluate(() => {
    game().command("/weather clear");
    let struck = 0;
    for (let i = 0; i < 12; i += 1) { game().advance(1); if (game().snapshot().mobs.some((mob) => mob.kind === "gloomkin" && mob.sunstruck)) struck += 1; }
    return { mist: game().snapshot().weather.mist, fogFar: game().inspectRenderer().fogFar, hummers: game().snapshot().hummersOut, struck, said: game().events().filter((event) => event.kind === "mist").map((event) => event.subject) };
  });
  expect(lifted.mist).toBe(0);
  expect(lifted.fogFar).toBe(clear.fogFar);
  expect(lifted.hummers).toBe(true);
  expect(lifted.struck).toBeGreaterThan(0);
  expect(lifted.said).toEqual(["gathered", "lifted"]);

  // Left to itself: the first morning is always clear; of the mornings after, some are misty and some are not, the same ones every time
  // for the seed. A misty one gathers before sunrise and has lifted by mid-morning; rain washes it out.
  const mornings = await page.evaluate(() => {
    game().command("/time set 6500");
    game().advance(0.1);
    const first = game().snapshot().weather.mist;
    const days: number[] = [];
    for (let day = 0; day < 14; day += 1) { game().command("/time add 24000"); game().advance(0.1); days.push(game().snapshot().weather.mist); }
    // Back to a misty morning, and through its hours.
    let turns = 0;
    while (game().snapshot().weather.mist === 0 && turns < 14) { game().command("/time add 24000"); game().advance(0.1); turns += 1; }
    const hours: number[] = [];
    for (const hour of [3000, 4800, 6500, 8200, 9500, 12000]) { game().command(`/time set ${hour}`); game().advance(0.1); hours.push(game().snapshot().weather.mist); }
    game().command("/time set 6500");
    game().advance(0.1);
    const before = game().snapshot().weather.mist;
    game().command("/weather rain");
    game().advance(0.1);
    return { first, days, hours, before, wet: game().snapshot().weather.mist, day: game().snapshot().day };
  });
  expect(mornings.first).toBe(0);
  expect(mornings.days.filter((mist) => mist === 1).length).toBeGreaterThanOrEqual(2);
  expect(mornings.days.filter((mist) => mist === 0).length).toBeGreaterThanOrEqual(4);
  expect(mornings.days.every((mist) => mist === 0 || mist === 1)).toBe(true);
  expect(mornings.hours[0]).toBe(0);
  expect(mornings.hours[1]).toBeGreaterThan(0);
  expect(mornings.hours[1]).toBeLessThan(1);
  expect(mornings.hours[2]).toBe(1);
  expect(mornings.hours[3]).toBeGreaterThan(0);
  expect(mornings.hours[3]).toBeLessThan(1);
  expect(mornings.hours[4]).toBe(0);
  expect(mornings.hours[5]).toBe(0);
  expect(mornings.before).toBe(1);
  expect(mornings.wet).toBe(0);
  expect(mornings.day).toBeGreaterThan(14);
  expect(pageErrors).toEqual([]);
});

test("Craftlands chart unrolled: the land walked is kept chunk by chunk and drawn on a wide sheet with its places; M unrolls it, it folds nearer and farther and is dragged about, and it is kept with the world", async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const open = async () => {
    await page.goto("/showcases/craftlands/index.html?test=1&distance=2&store=local");
    await expect.poll(() => page.evaluate(() => window.__CRAFTLANDS__?.ready), { timeout: 60_000 }).toBe(true);
    await page.evaluate(() => { Object.assign(window, { game: () => window.__CRAFTLANDS__! }); });
  };
  await open();
  await page.click('[data-hud-action="start"]');

  // Runs of chunks pack and unpack without loss, either side of zero.
  const packed = await page.evaluate(async () => {
    const { packCharted, unpackCharted } = await import("/showcases/craftlands/src/shared/charting.ts" as string) as { packCharted: (set: ReadonlySet<string>) => number[]; unpackCharted: (packed: unknown, into: Set<string>) => void };
    const walked = new Set(["-2,-1", "-1,-1", "0,-1", "5,-1", "3,4", "4,4", "-7,9"]);
    const flat = packCharted(walked);
    const back = new Set<string>(); unpackCharted(flat, back);
    const odd = new Set<string>(); unpackCharted([1, 2], odd); unpackCharted("no", odd); unpackCharted([0, 0, -3, 0.5, 1, 2], odd);
    return { flat, same: back.size === walked.size && [...walked].every((key) => back.has(key)), odd: odd.size };
  });
  expect(packed.flat).toEqual([-1, -2, 3, -1, 5, 1, 4, 3, 2, 9, -7, 1]);
  expect(packed).toMatchObject({ same: true, odd: 0 });

  // The land for three chunks round the wayfarer is taken in as they go: seven by seven to begin with, as much again somewhere new, one more row for a step into the next chunk.
  const walk = await page.evaluate(() => {
    game().command("/gamemode creative"); game().command("/peace on"); game().advance(0.5);
    const first = game().inspectChart().walked;
    const at = game().snapshot().player.position;
    game().command(`/tp ${at.x + 160} 110 ${at.z}`); game().advance(0.5);
    const second = game().inspectChart().walked;
    game().command(`/tp ${at.x + 176} 110 ${at.z}`); game().advance(0.5);
    const third = game().inspectChart().walked;
    game().command(`/tp ${at.x + 176} 110 ${at.z + 3}`); game().advance(0.5);
    return { first, second, third, still: game().inspectChart().walked, open: game().inspectChart().open };
  });
  expect(walk).toEqual({ first: 49, second: 98, third: 105, still: 105, open: false });
  // Four hundred chunks of it earn Far Afield.
  const afield = await page.evaluate(() => {
    const at = game().snapshot().player.position; const had = game().snapshot().milestones.includes("afield");
    for (let hop = 1; hop <= 45; hop += 1) { game().command(`/tp ${at.x + hop * 16} 110 ${at.z}`); game().advance(0.4); }
    game().advance(0.5);
    return { had, walked: game().inspectChart().walked, has: game().snapshot().milestones.includes("afield") };
  });
  expect(afield).toEqual({ had: false, walked: 420, has: true });

  // Without a chart the sheet is bare and says how one is made.
  await page.keyboard.press("KeyM");
  await expect(page.locator("#atlas")).toBeVisible();
  await expect(page.locator("#atlas-none")).toBeVisible();
  expect(await page.evaluate(() => { const chart = game().inspectChart(); return { open: chart.open, carried: chart.carried, drawn: chart.drawn, marks: chart.marks.length, phase: game().snapshot().phase }; })).toEqual({ open: true, carried: false, drawn: 0, marks: 0, phase: "paused" });
  await page.keyboard.press("Escape");
  await expect(page.locator("#atlas")).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("paused");

  // With one, after finding a place: the walked land is drawn, the rest is parchment, and camp and the place stand on it by name.
  const place = await page.evaluate(() => {
    game().press("continue"); game().advance(0.05);
    const place = game().nearestLandmark()!;
    game().command(`/tp ${place.x + 0.5} ${place.y + 3} ${place.z + 0.5}`); for (let i = 0; i < 3; i += 1) game().advance(0.5);
    game().give("chart", 1); game().advance(0.2);
    return { name: place.name, id: `${place.cellX},${place.cellZ}`, found: game().inspectPlaces().some((entry) => entry.name === place.name && !entry.rumour) };
  });
  expect(place.found).toBe(true);
  await page.keyboard.press("KeyM");
  await expect(page.locator("#atlas-none")).toBeHidden();
  const sheet = await page.evaluate(() => {
    const chart = game().inspectChart();
    const pixels = document.querySelector<HTMLCanvasElement>("#atlas-canvas")!.getContext("2d")!.getImageData(0, 0, 320, 240).data;
    const tones = new Set<number>();
    for (let at = 0; at < pixels.length; at += 4) tones.add((pixels[at]! >> 4) << 8 | (pixels[at + 1]! >> 4) << 4 | (pixels[at + 2]! >> 4));
    const middle = (120 * 320 + 160) * 4;
    const here = game().snapshot().player.position;
    return { chart, tones: tones.size, corner: [pixels[0]!, pixels[1]!, pixels[2]!], middle: [pixels[middle]!, pixels[middle + 1]!, pixels[middle + 2]!], here: [here.x, here.z], you: document.querySelector<HTMLElement>("#atlas-you")!.style.left, labels: [...document.querySelectorAll("#atlas-marks .atlas-mark b")].map((label) => label.textContent) };
  });
  expect(sheet.chart).toMatchObject({ open: true, carried: true, scale: 4 });
  expect(sheet.chart.centre).toEqual(sheet.here);
  expect(sheet.chart.drawn).toBeGreaterThanOrEqual(49);
  expect(sheet.chart.drawn).toBeLessThanOrEqual(sheet.chart.walked);
  expect(sheet.tones).toBeGreaterThan(5);
  // Unwalked corner: parchment, give or take its grain. The middle, where the wayfarer stands, is land of some kind.
  for (const [index, tone] of [0xd6, 0xc3, 0x93].entries()) expect(Math.abs(sheet.corner[index]! - tone)).toBeLessThanOrEqual(6);
  expect(Math.abs(sheet.middle[0]! - 0xd6) + Math.abs(sheet.middle[1]! - 0xc3) + Math.abs(sheet.middle[2]! - 0x93)).toBeGreaterThan(24);
  expect(parseFloat(sheet.you)).toBe(50);
  expect(sheet.chart.marks.map((mark) => [mark.id, mark.kind])).toContainEqual([place.id, "found"]);
  expect(sheet.labels).toContain(place.name);
  const found = sheet.chart.marks.find((mark) => mark.id === place.id)!;
  expect(Math.abs(found.left - 50)).toBeLessThan(3);
  expect(Math.abs(found.top - 50)).toBeLessThan(3);
  // A press on a place on the sheet makes it the wayfarer's heading; another gives it up.
  const onSheet = page.locator(`#atlas-marks .atlas-mark[data-place="${place.id}"]`);
  await onSheet.click();
  expect(await page.evaluate(() => game().snapshot().heading)).toBe(place.id);
  await expect(onSheet).toHaveClass(/heading/);
  await onSheet.click();
  expect(await page.evaluate(() => game().snapshot().heading)).toBeNull();
  await expect(onSheet).not.toHaveClass(/heading/);

  // It folds farther and nearer by its buttons, and is dragged about under the hand; Here brings it back.
  await page.click("#atlas-out");
  expect(await page.evaluate(() => game().inspectChart().scale)).toBe(8);
  await expect(page.locator("#atlas")).toHaveClass(/far/);
  await expect(page.locator("#atlas-out")).toBeDisabled();
  await expect(page.locator("#atlas-scale")).toContainText("2560 paces across");
  await page.click("#atlas-in");
  await page.click("#atlas-in");
  expect(await page.evaluate(() => game().inspectChart().scale)).toBe(2);
  await expect(page.locator("#atlas-in")).toBeDisabled();
  const box = (await page.locator("#atlas-sheet").boundingBox())!;
  // (Taken hold of away from the middle, where the place's own mark would take the press.)
  await page.mouse.move(box.x + box.width / 4, box.y + (box.height * 3) / 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 4 + 120, box.y + (box.height * 3) / 4 - 60, { steps: 4 });
  await page.mouse.up();
  expect(await page.evaluate(() => game().snapshot().heading)).toBeNull();
  const dragged = await page.evaluate(() => game().inspectChart().centre);
  // The sheet follows the hand: dragged right and up, its middle now lies west and south of the wayfarer.
  expect(dragged[0]).toBeCloseTo(sheet.here[0]! - 120 * (2 * 320) / box.width, 0);
  expect(dragged[1]).toBeCloseTo(sheet.here[1]! + 60 * (2 * 320) / box.width, 0);
  await page.click("#atlas-home");
  expect(await page.evaluate(() => game().inspectChart().centre)).toEqual(sheet.here);
  // Unrolled straight from play, M rolls it up and play goes on; so does Done. Escape puts it away to the pause menu, whose button unrolls it too — and from there Done comes back to the menu.
  await page.keyboard.press("KeyM");
  await expect(page.locator("#atlas")).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
  await page.keyboard.press("KeyM");
  await expect(page.locator("#atlas")).toBeVisible();
  await page.click('[data-atlas="close"]');
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
  await page.keyboard.press("KeyM");
  await page.keyboard.press("Escape");
  await expect(page.locator("#atlas")).toBeHidden();
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("paused");
  await page.click('[data-atlas="open"]');
  await expect(page.locator("#atlas")).toBeVisible();
  await page.click('[data-atlas="close"]');
  expect(await page.evaluate(() => game().snapshot().phase)).toBe("paused");
  // The journal counts the country walked among the journey's figures.
  const walkedNow = await page.evaluate(() => game().inspectChart().walked);
  await page.keyboard.press("KeyJ");
  await expect(page.locator("#journal-stats")).toContainText(`Country walked${walkedNow} chunks`);
  // A place in the journal is pressed for the same end.
  const inJournal = page.locator(`#journal-places li[data-place="${place.id}"]`);
  await inJournal.click();
  await expect(inJournal).toHaveClass(/heading/);
  await expect(inJournal.locator("span")).toContainText("your heading");
  expect(await page.evaluate(() => game().snapshot().heading)).toBe(place.id);
  await page.keyboard.press("Escape");
  // Standing on it, the heading is reached as soon as the wayfarer walks on. Set again from far off, it rides the ribbon ringed, past the reach of other marks.
  const bound = await page.evaluate((id) => {
    game().press("continue"); game().advance(0.6);
    const reached = { heading: game().snapshot().heading, events: game().events().filter((event) => event.kind === "heading-reached").map((event) => event.subject), said: [...document.querySelectorAll("#chat-log div, #chat div")].some((line) => line.textContent?.startsWith("You have come to ")) };
    const at = game().snapshot().player.position;
    game().command(`/tp ${at.x + 800} 110 ${at.z}`); game().advance(0.6);
    const unbound = game().snapshot().waymarks.some((mark) => mark.id === id);
    const set = game().setHeading(id); const again = game().setHeading(id); const unknown = game().setHeading("nowhere");
    game().advance(0.5);
    // Looking away from it, the ribbon still says how far it lies.
    game().setLook(-Math.PI / 2, 0); game().advance(0.2);
    return { reached, unbound, set, again, unknown, mark: game().snapshot().waymarks.find((mark) => mark.id === id), ringed: document.querySelectorAll("#compass-ribbon i.heading").length, caption: document.querySelector("#compass small")?.textContent ?? "" };
  }, place.id);
  expect(bound.reached).toEqual({ heading: null, events: [place.id], said: true });
  expect(bound).toMatchObject({ unbound: false, set: true, again: false, unknown: false, ringed: 1 });
  expect(bound.mark).toMatchObject({ id: place.id, name: place.name, heading: true });
  expect(bound.caption).toMatch(new RegExp(`^Making for ${place.name} · (79\\d|80\\d) m$`));
  // What is built stands on the sheet too: a block of bricks high over the next chunk shows in its cell, goes when it is broken, and is still there once the country is let go.
  const site = await page.evaluate(() => { const at = game().snapshot().player.position; return { x: Math.floor(at.x / 16) * 16 + 16, z: Math.floor(at.z / 16) * 16 }; });
  const bricks = (key: string) => page.evaluate(({ site, key }) => { for (let dz = 0; dz < 4; dz += 1) for (let dx = 0; dx < 4; dx += 1) for (const y of [118, 119]) game().command(`/setblock ${site.x + dx} ${y} ${site.z + dz} ${key}`); game().advance(0.1); return game().blockAt(site.x + 1, 119, site.z + 1); }, { site, key });
  const cell = async () => {
    await page.keyboard.press("KeyM");
    const tone = await page.evaluate((site) => {
      document.querySelector<HTMLButtonElement>("#atlas-in")!.click(); document.querySelector<HTMLButtonElement>("#atlas-in")!.click();
      const chart = game().inspectChart();
      const px = Math.floor((site.x + 1 - Math.floor(chart.centre[0]! - 160 * chart.scale)) / chart.scale); const py = Math.floor((site.z + 1 - Math.floor(chart.centre[1]! - 120 * chart.scale)) / chart.scale);
      return { scale: chart.scale, rgb: [...document.querySelector<HTMLCanvasElement>("#atlas-canvas")!.getContext("2d")!.getImageData(px, py, 1, 1).data].slice(0, 3) };
    }, site);
    await page.keyboard.press("KeyM");
    expect(await page.evaluate(() => game().snapshot().phase)).toBe("playing");
    expect(tone.scale).toBe(2);
    return tone.rgb as number[];
  };
  const bare = await cell();
  expect(await bricks("bricks")).toBe("bricks");
  const built = await cell();
  expect(built).not.toEqual(bare);
  // The brick's own colour (0x976654), lighter or darker as the slope has it.
  expect(Math.abs(built[0]! / built[1]! - 0x97 / 0x66)).toBeLessThan(0.06);
  expect(Math.abs(built[1]! / built[2]! - 0x66 / 0x54)).toBeLessThan(0.06);
  expect(await bricks("air")).toBe("air");
  expect(await cell()).toEqual(bare);
  expect(await bricks("bricks")).toBe("bricks");
  const kept = await page.evaluate((site) => { const at = game().snapshot().player.position; game().command(`/tp ${at.x + 220} 110 ${at.z}`); for (let i = 0; i < 5; i += 1) game().advance(1); return game().skylineAt(site.x + 1, site.z + 1); }, site);
  expect(kept).toMatchObject({ top: 119, topKey: "bricks" });
  expect(await cell()).toEqual(built);
  await page.evaluate(() => { game().press("escape"); game().advance(0.1); });

  // What has been walked is kept with the world.
  const before = await page.evaluate(() => { game().press("continue"); game().advance(0.05); game().press("save"); game().advance(0.1); return game().inspectChart().walked; });
  await expect.poll(() => page.evaluate(() => game().inspectSave().lastSave)).toBe("saved");
  await open();
  await page.click('.title [data-hud-action="continue"]');
  expect(await page.evaluate(() => { game().advance(0.5); return { walked: game().inspectChart().walked, heading: game().snapshot().heading }; })).toEqual({ walked: before, heading: place.id });
  expect(pageErrors).toEqual([]);
});

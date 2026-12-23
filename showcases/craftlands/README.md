# Craftlands

Craftlands is an original single-player voxel survival sandbox built on documented public `three-game-kit` Features. The name, the creatures, the artwork, the sounds, the rules and the code are the repository's own.

It streams an effectively infinite seeded wilderness of chunks with biomes (meadow, deepwood, amber grove, dunes, frostfield, highlands, shores, rivers and oceans), caves, lava lakes, ore veins and trees (broad oaks, amber-leaved birches, and tall tapering frostpines in the cold). You play the wayfarer: fell a tree, saw planks and sticks, build a workbench, lash together a pickaxe, dig for slate, coal and iron, smelt ingots in a furnace, plant torches to hold back the dusk, eat to keep your fullness up, and outlast the gloomkin, thornbacks and sporecaps that come out when the sun goes down. Mossbacks, snufflers, tuftrams and pipwings graze by day. Blocks, items and creatures are painted at runtime into one 256 × 256 atlas, so nothing is downloaded (see [ASSETS.md](./ASSETS.md)).

## Run

From the repository root:

```sh
pnpm install
pnpm run build
pnpm exec vite --host 127.0.0.1 --port 4174
```

Open <http://127.0.0.1:4174/showcases/craftlands/index.html>. The title screen orbits slowly above the camp of the current seed. Choose **New World**, then click the world to look around (pointer lock). `Esc` opens the game menu. Append `?seed=42` for a different world and `?distance=8` for a wider simulation / render distance (chunks, default 6).

### Controls

| Input | Action |
| --- | --- |
| `W A S D` / mouse | Move / look |
| `Space` | Jump; swim up; in creative, double-tap to fly and hold to rise |
| `Shift` | Sneak (slower, lower camera, never walks off an edge; descend while flying) |
| `Ctrl` or double-tap `W` | Sprint (wider FOV, drains hunger) |
| Left button | Dig (hold) / strike |
| Right button | Place block, open a workbench / furnace / chest, hold to eat |
| `1`–`9` / wheel | Select a belt slot |
| `E` | Pack with 2 × 2 crafting; drag stacks with left / right click, `Shift`-click to move or craft all |
| `Q` | Drop one of the held item |
| `T` or `/` | Chat and commands: `/time set day\|night`, `/gamemode creative\|survival`, `/give <item> [n]`, `/tp x y z`, `/spawn <mob>`, `/seed`, `/kill` |
| `F3` / `F5` / `F1` | Debug overlay / cycle first-person → behind → facing camera / hide HUD |
| `F` | Save now (the world also autosaves every 30 s of play and when quitting) |
| **Options** (title / pause menu) | View distance, field of view, sun shadows, look sensitivity and sound volume, saved in browser storage |

### Touch (phones and tablets)

On a coarse-pointer device the HUD switches to touch controls (`?touch=1` forces them, `?touch=0` disables them):

| Gesture | Action |
| --- | --- |
| Touch and drag on the left half | Floating joystick; push it to the rim for a moment to sprint |
| Drag on the right half | Look around |
| Tap the world | Place the held block / use a workbench, furnace, chest or bed |
| Press and hold the world | Dig or strike; with food in hand, eat |
| ▲ / ▼ buttons | Jump (hold to keep swimming up or, in creative, fly up; double-tap to toggle flight) / sneak toggle (fly down) |
| … / ⤓ beside the belt | Pack (long-press a slot to shift-move it; ✕ closes) / drop one item |
| ◎ / ▐▐ | Camera perspective / game menu |
| Tap a belt slot | Select it |

Phones default to a four-chunk render distance and a 1.5× pixel ratio; both can be raised in **Options**. Landscape orientation is recommended.

## Game structure

- **World.** `src/shared/terrain.ts` derives biome, height, caves, ore veins and trees for any column from the seed alone, so chunks generate identically in any order (trees whose canopy crosses a border are stamped by both chunks). `src/shared/world.ts` keeps a map of loaded 16 × 128 × 16 chunks, a per-chunk edit journal that survives unloading and is what the save stores, furnace and chest block entities, and flood-fill **sky and block lighting** (torches, lava, glowstone and lit furnaces emit light; placing or breaking blocks re-propagates or removes light). The rules load chunks in rings around the player every tick and unload distant ones.
- **Rendering.** `src/client/mesher.ts` builds opaque, cutout (leaves, glass, plants, torches) and water geometry per chunk with per-vertex ambient occlusion, smooth sky / block light sampled from the four blocks touching each vertex, face normals, grass and foliage tints averaged over a 5 × 5 neighbourhood so biome borders melt together, dappled canopies, thin snow layers on frostfields, and slab-shaped blocks such as beds. `src/client/shaders.ts` holds the look: terrain lit by a hemisphere fill plus a directional sun that crosses the sky (the moon takes over at night), warm torch light, fog that always matches the gradient sky behind it, a sky dome carrying the sun's disc and bloom, a crescent moon and twinkling stars, a drifting three-tone cloud sheet, and water with ripple normals, a sky sheen and a sun glint. Terrain and creatures cast shadows from the sun (and faintly from the moon) through a 2048 px depth map that follows the eye in whole texels; lookups snap to the 1/16-block grid of the block art, so shadow edges land on the same pixels as the textures. **Sun shadows** can be switched off in Options and start off on touch devices. `src/client/renderer.ts` drives those uniforms from the time of day and draws the block outline, the ten-stage crack overlay, the first-person block / item / arm, bobbing item drops, and creatures from `src/client/mob-renderer.ts`. Chunks that stream in are meshed by a small pool of module workers (`src/client/mesh-worker.ts`) that share the mesher with the main thread, so walking never waits on geometry; an edit beside the wayfarer still rebuilds inline in the same frame, and test mode meshes everything inline to stay deterministic.
- **Player.** Walking at 4.3 m/s, sprinting at 5.6, sneaking at 1.3, gravity 32 m/s² and a 1.25-block jump, per-axis voxel collision, swimming and drowning with an air bar, fall damage from fall distance, cactus and lava damage, hunger with saturation and exhaustion (sprinting, jumping, mining, attacking and regeneration all cost food), regeneration above 18 hunger, starvation below 1, lore motes that drift to the player and fill the lore line, and creative mode with flight and instant breaking.
- **Mining and placing.** Mining time derives from block hardness, tool type and tier (hand, wood, stone, iron, diamond); stone needs a pickaxe to drop cobblestone, ores need the right tier, tools wear out. Broken blocks drop item entities with physics that the player walks over to collect. Placing respects support rules for torches and plants and never overlaps the player or a creature.
- **Shapes.** `src/shared/shapes.ts` describes every block as a handful of boxes, and the same boxes drive collision, crosshair picking, the selection outline, chunk meshing, held items, drops and the pack icons. That gives slabs (lower or upper, by where you click; two close into a full block), stairs that face the way you look, doors that swing on a click, fences that link to their neighbours and stand a block and a half tall, ladders you climb by pushing into them, and lanterns. Bodies collide by sweeping against those boxes one axis at a time, and anything grounded walks up ledges of 0.6 blocks, so stairs and slabs need no jumping.
- **Farming.** A hoe turns turf or dirt into tilled soil, which soaks when water lies within four blocks and crumbles back to dirt if left dry and empty. Sungrain seeds (shaken out of tall grass) grow through four stages, faster on wet soil; reaping a ripe crop by hand replants it and drops sheaves and seeds, and three sheaves bake into bread. Dewberry bushes grow in thickets in meadows and woods and can be picked clean again and again.
- **Landmarks.** The wilderness is dotted with things other wayfarers left behind: crumbling watchtowers with a ladder to the lookout, camps with a bedroll under an awning, dune shrines, trapper's huts, rings of standing stones around a lumen block, and overgrown sungrain plots. Each is a pure function of the seed and a 72-block cell (`shared/structures.ts`), seated on level ground and kept clear of trees. Coming across one names it in a "Discovered" toast and pays a little lore; most hold a chest whose cache is rolled from the seed and handed out once.
- **Skiffs.** Five planks make a skiff. Set it on water, use it to climb aboard, and row: forward and back pull along the bow, left and right swing it. It rides at its own draught, oars working in time with its headway. Sneak steps out — onto the shore if one is within a stride, otherwise over the side — and a blow to the empty hull knocks it back into something that can be carried. Skiffs are saved with the world.
- **Rushes and thatch.** Rushes stand in clumps on sand and turf at the waterline, plain stalks under a plumed tip, one to three high. Set one on another and the clump grows; cut a stalk and what stands on it comes down. Four rushes bind into a block of thatch, three twist into string.
- **Wayfinder's chart.** Eight rushes round an amber shard make a chart. Carried anywhere in the pack it draws the land for forty-eight blocks around in the corner of the view — one pixel a block, north up, slopes shaded — with camp, the last fall and discoveries marked and a small arrow for the wayfarer's heading.
- **Dyes.** Poppies, dandelions, embercaps, dewberries and coal grind into red, yellow, orange, blue and black dye; a cactus bakes green; two dyes side by side blend purple, teal or orange. Dye beside white wool colours it — eight wools to build with. The recipe guide now lists what the pack can cover first.
- **Finlets.** Small silver fish with amber backs school in open water at least three blocks deep. They turn from banks and the bed, level off under the surface, dart when struck, and a stranded one flops about and soon gives out. A finlet sears in a furnace.
- **Angling.** Three sticks and two strings make an angling rod. Use casts the float on its line; it rides the water until something takes it — sooner where finlets school — then dips under for a moment. A pull while it is under lands the catch in an arc to your hands: mostly finlets, sometimes things the water kept. A pull at any other time just brings the line in.
- **The deep.** Below a ragged line around sixteen blocks up, slate gives way to dark columnar basalt (four make basalt bricks). Amber veins run through it and glint in the dark, dropping the shards that lumen blocks and lanterns are made from. Patches of embercaps, small glowing mushrooms, gather on cave floors; two in a bowl make an ember stew. Anything that gives off light is drawn at least as bright as its own glow.
- **Honing.** Two amber shards over two basalt make a whetstone. Using it with a tool or armour piece in hand spends levels and shards (2 and 1, then 4 and 2, then 6 and 3) to raise it a grade — honed, keen, peerless. Each grade makes a tool a fifth quicker and adds a point to its blows, adds a point to each quill from a bow, a point of defence to armour, and brings bites to a rod sooner. Amber pips mark the grade on the slot.
- **Peddlers.** Finding a camp or a hut brings its peddler out: a stout figure under a straw hat who keeps to that post, turns to face a visitor and cannot be harmed. Using them lays out four swaps drawn from where they stand — iron for a diamond, finlets for quills, amber for a skiff and the like. A row is lit when the pack covers it; a click makes the swap, shift-click as many times as the pack allows.
- **Sporekegs.** Spore powder packed between planks makes a sporekeg. A spark from flint, a torch, or a quill driven into it lights the fuse: the keg leaves the grid, hisses and flashes faster as it burns down, swells, and takes a round bite out of the ground. A keg caught in a blast goes up a moment later, so a row of them runs like a fuse. A fuse lit when the world is saved is still burning when it is opened again, and a chest or furnace caught in a blast throws its stores clear instead of losing them.
- **Prompts.** A quiet line under the reticle says what using the thing in front of you would do — board the skiff, barter with a peddler by name, offer a treat, hone a tool and what it would take, light a fuse — and turns amber to say “Pull!” while a catch is on the line.
- **Compass ribbon.** A ribbon along the top of the view slides the eight bearings past a notch as the wayfarer turns, with marks beneath for camp (the bed last slept in, or the first spawn), the five nearest landmarks already discovered, and the place of the last fall until the wayfarer walks back to it. Whatever sits under the notch is named with its distance.
- **Armour.** Hide, iron and diamond each make a cap or helm, a jerkin or cuirass, leggings or greaves, and boots or sabatons. Pieces are worn from the pack (four slots beside the crafting grid; shift-click, or drop a piece on its own slot) or by using one in hand. Every defence point turns aside four percent of a blow, quill, blast or thorn, to a ceiling of four fifths; falls, hunger, drowning and lava go straight through. Each blow that lands wears every worn piece by one, and a spent piece falls apart. A shield chip beside the vitality bar shows the total. Seen in third person, the worn plates ride on the wayfarer: a cap, a cuirass with pauldrons, greaves and boots in the colour of their material.
- **Husbandry.** Gentle creatures trail after the wayfarer when their favourite treat is in hand (sungrain for mossbacks and tuftrams, dewberries for snufflers, seeds for pipwings). A treat makes a grown one fond; two fond creatures of a kind seek each other out, nuzzle, and a small big-headed young one appears, which grows up over four minutes (sooner with treats) and drops nothing until then. Parents rest before pairing again, fed and born creatures never thin out with distance, a struck creature bolts, creatures standing in one another shoulder apart, and grown pipwings leave an egg now and then: with sungrain and dewberries it bakes into a berry tart.
- **Thornbow.** Three sticks and three lengths of string make a bow that shoots the quills thornbacks drop (or that flint, a stick and a feather make four of). Holding use draws it, pulling the view in; letting go looses a quill that flies faster and hits harder the longer the draw, in sub-steps so it cannot skip through a small creature. Quills that miss stay where they land until the wayfarer walks over them.
- **Liquids.** Water and lava are a still source plus flows that thin out with every step away from it (seven for water, three for lava). A flow lives off its neighbours, runs down before it spreads, and dries up when its source is cut off; two water sources a block apart well up into a third, and lava touched by water sets to obsidian, cobblestone or stone. Surfaces slope with the flow, thin flows only wet the feet, and flows wash away torches, flowers and crops. A bucket (three iron ingots) scoops a source and pours it out again; a lava bucket also fires a furnace for a long while.
- **Weather.** Clear spells and showers alternate on lengths rolled from the seed. A shower greys the sky, hides the sun and its shadows, pulls the fog in and soaks tilled soil under open sky; it falls as snow over the Frostfield and never reaches the Dunes. Streaks stop at roofs, crowns and cave ceilings, the rain bed is muffled indoors, and sleeping through the night clears the sky. `/weather <clear|rain>` sets it by hand.
- **Beds.** Right-click a bed (three wool over three planks) to set your spawn point; at night, with no dusk creatures within eight blocks, you sleep straight to morning and the ones nearby slink away.
- **Block updates.** Edits queue neighbour updates: sand and gravel fall when unsupported, torches and plants pop off when their support goes, grass under an opaque block turns to dirt. Random ticks near the player grow saplings into the tree their biome favours (oak, birch or frostpine) and spread grass onto lit dirt.
- **Crafting and smelting.** `src/shared/recipes.ts` holds shaped and shapeless recipes (planks, sticks, workbench, chest, bed, torches, lanterns, furnace, stone bricks, sandstone, bricks, wool, slabs, stairs, doors, fences, ladders, lumen blocks from amber shards, and pickaxe / axe / shovel / sword / hoe in four tiers) with mirrored matching, plus smelting recipes and fuel values. Pack screens support pick up, split, merge, swap, shift-move and craft-all clicks. A recipe guide beside the pack and the workbench lists everything the open grid can make; recipes the pack can cover are lit, a click lays one out on the grid and a shift-click lays out as many sets as the stock allows.
- **Creatures.** `src/shared/mobs.ts` runs the grazers — mossbacks (slow, shelled, drop haunch and hide), snufflers (quick striped burrowers, drop shank), tuftrams (shaggy and horned, drop rib and wool) and pipwings (crested ground birds that flutter down from heights, drop fowl and feathers) — which wander, herd on lit grass and avoid cliffs and water. Dusk creatures spawn in darkness and at night and chase within 20 blocks: gloomkin close in and swipe, thornbacks hold their range and fling quills that arc under gravity, and sporecaps swell for three seconds before bursting and cratering the terrain. Gloomkin and thornbacks wither in direct daylight; they drop amber shards, quills and spore powder. Every random roll comes from a seeded hash of the tick and creature id.
- **Sound.** `src/client/sounds.ts` synthesises every clip into an `AudioBuffer` at boot (per-material dig / step / hit noises, hurt, fall, pop, XP orb, level-up, eating, splash, explosion, sporecap swell, and a voice for each of the seven creatures) plus a 48-second calm pentatonic music loop, and registers them with the public Audio Feature. The host maps rule events to clips; creature voices are positional through the Web Audio listener, and playback unlocks on the first click or key.
- **Milestones and creative.** First-time achievements (First Timber, A Place to Work, Break Ground, Stoke the Kiln, Ironworks, Deep Sparkle, Turned Earth, First Harvest, …) slide in as toasts, and a small card in the corner of the HUD names the next one still open. Creative mode replaces the crafting screen with a scrollable store of every item; clicking takes a full stack, clicking with a stack on the cursor destroys it.
- **Saving.** The Save/Load Feature persists seed, chunk edits, furnace contents, player transform and vitals, the slot-precise inventory, creatures, statistics, time of day and game mode to browser storage (an in-memory adapter in test mode). Autosave runs every thirty seconds of play; `F` saves immediately; the title screen offers **Continue World** when a save exists. Dying in survival scatters the pack as item drops where you fell.

## Designed for a future authoritative server

Everything under `src/shared/` (blocks, items, recipes, terrain, world, lighting, physics, inventory, creatures, snapshot types) is authority-neutral: no DOM, no Three.js, no device input, and all randomness is seeded. The rules mutate the world only through `World.set`, journal every edit per chunk, and expose the player and creature state as plain data, so a Server Runtime Feature could host the same modules, validate block edits and inventory clicks as semantic actions, and replicate chunk journals and entity snapshots to clients with the kit's protocol. The client-only halves (`src/client/`, `src/main.ts`) consume frozen snapshots and never reach into the rules.

## Public Feature composition

The showcase imports no framework internals. One public Client Runtime installs eleven Features:

| Feature id | Public entrypoint | Role in Craftlands |
| --- | --- | --- |
| `movement-input` | `@three-game-kit/client/input` | Movement command plus the bounded semantic action queue (jump, attack, use, sprint, sneak, hotbar, drop, inventory, escape, chat, save, perspective, debug, HUD, fly) |
| `craftlands.rules` | game-specific | Chunk streaming, player physics and vitals, targeting, mining, placing, crafting, furnaces, item drops, creature simulation, commands, day / night, autosave |
| `health-damage.client` | `@three-game-kit/client/gameplay` + `@three-game-kit/shared/gameplay` | Fall, drowning, cactus, lava, starvation, creature and burst damage; regeneration; death events |
| `game-flow.client` | `@three-game-kit/client/gameplay` | `title → playing ⇄ paused / dead` state machine |
| `save-load.client` | `@three-game-kit/client/genre` | Versioned world document with validation and restore |
| `ui-hud` | `@three-game-kit/client/gameplay` | Framework-neutral HUD state rendered through a DOM adapter (vitality, fullness, breath, lore, belt, screens, chat, F3) |
| `debug-devtools.client` | `@three-game-kit/client/advanced` | Player and world diagnostic providers |
| `audio` | `@three-game-kit/client/audio` | Web Audio playback of the runtime-synthesised clip bank (silent driver in test mode) |
| `craftlands.camera` | game-specific | Publishes the first- or third-person eye transform in the camera-view phase |
| `particles` | `@three-game-kit/client/particles` | Instanced block-debris emitter presented by the Runtime |
| `three-rendering` | `@three-game-kit/client/rendering` | Scene, chunk meshes, sky, clouds, creatures, drops and held item |

The kit's static-world Collision Feature is not used because a voxel world changes constantly, and the count-based Inventory Feature is not used because the pack screens need slot-precise semantics (split stacks, cursor stacks, crafting grids, tool damage per stack); `src/shared/inventory.ts` provides those as an authority-neutral module instead.

## Deterministic test mode

Append `?test=1` to disable the animation-frame loop, use an in-memory save adapter and a three-chunk simulation distance. `window.__CRAFTLANDS__` exposes `start`, `continueWorld`, `setMove`, `setLook`, `look`, `setHeld`, `press`, `clickSlot(container, index, button, shift)`, `command`, `give`, `setMode`, `advance(seconds)`, `loadScenario("spawn" | "tree" | "stone" | "iron" | "diamond" | "cliff" | "water" | "cave" | "night" | "crafting" | "furnace" | "chest" | "mobs")`, `setTimeOfDay`, frozen `snapshot()`, `events()`, `errors()`, `inspectRuntime()`, `inspectRenderer()`, `inspectWorld()`, `inspectSave()`, `inspectInventory()`, `inspectLeaks()`, `inspectTouch()`, and `dispose()`. `pnpm run verify:craftlands` runs the public-import boundary check, the asset intake gate, the showcase typecheck, and the Playwright acceptance test.

# Craftlands asset provenance

## Current asset lock

Craftlands contains **no binary assets** and **no third-party binary assets**. Every texture is painted at runtime into a single 256 × 256 RGBA canvas (a 16 × 16 grid of 16 px tiles) by `src/client/atlas.ts` from deterministic hashed noise and hand-written pixel maps, then uploaded once as a nearest-filtered Three.js `CanvasTexture`. Terrain, caves, ores, trees, the sky, clouds, creatures, item drops, the held item, HUD icons and the loading backdrop are all generated in repository TypeScript. The HUD is authored in local HTML/CSS and uses system fonts. The art direction, creature designs and sound design are original to this repository; nothing is copied or traced from another game.

| Asset family | Source/version | License/provenance | Meshes | Materials | Textures | Clips | Bones / SkinnedMesh | Modification |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Block / item / creature atlas | `src/client/atlas.ts`, repository version | Original project code, repository license | — | — | 1 runtime canvas (256 × 256 × RGBA = 262 144 bytes) | 0 | 0 / 0 | Painted at boot; never fetched |
| Terrain chunks | `src/shared/terrain.ts`, `src/shared/world.ts`, `src/client/mesher.ts`, `src/client/shaders.ts` | Original project code, repository license | 3 meshes per loaded chunk (opaque, cutout, water) | 3 shared `ShaderMaterial`s | atlas | 0 | 0 / 0 | Rebuilt per chunk on edits with vertex AO, normals, blended biome tints and smooth sky / block light |
| Sky dome and cloud sheet | `src/client/shaders.ts`, `src/client/renderer.ts` | Original project code, repository license | 1 dome + 1 sheet | 2 `ShaderMaterial`s | 0 (fully procedural) | 0 | 0 / 0 | Gradient, sun, moon, stars and clouds computed per pixel from the deterministic time of day |
| Sun shadow map | `src/client/renderer.ts`, `src/client/shaders.ts` | Original project code, repository license | — | 1 depth-only `ShaderMaterial` | 1 render target (2048 × 2048 depth, GPU only) | 0 | 0 / 0 | Redrawn each frame from terrain and creature meshes; never fetched |
| Rain and snow | `src/client/renderer.ts`, `src/client/shaders.ts` | Original project code, repository license | — | 1 `ShaderMaterial` | 1 (64 × 64 RGBA height map, 16 KiB, rebuilt in memory) | 0 | 14,400 / 7,200 | One pooled mesh of 3,600 streaks placed in the vertex shader; the height map around the eye stops them at roofs and marks snowy and dry columns |
| Creatures and third-person wayfarer | `src/client/mob-renderer.ts` | Original project code, repository license | Box-part models built per visible creature | 1 material clone per model | atlas (skin tiles) | 0 | 0 / 0 | Procedural leg / arm swing, head tracking, hurt / wither / swell tints |
| Item drops, held item, crack overlay, block outline | `src/client/renderer.ts` | Original project code, repository license | 1 per drop + 3 hand meshes + 2 overlays | 1 prop `ShaderMaterial` per drop + 5 | atlas | 0 | 0 / 0 | UVs and tints retargeted when the selection changes |
| HUD icons (item cubes and sprites) | `src/client/icons.ts` | Original project code, repository license | — | — | Small runtime canvases converted to data URLs | 0 | 0 / 0 | Isometric cubes composed from atlas tiles in a 2D canvas; vitals are plain CSS bars |
| Sound bank | `src/client/sounds.ts` | Original project code, repository license | — | — | 0 | 0 | 0 / 0 | ~35 effect `AudioBuffer`s plus a looping rain bed and one 48 s stereo music loop synthesised at boot from seeded noise and oscillators; no audio file is fetched |
| Block debris | `@three-game-kit/client/particles` 0.1.x | First-party package | 1 instanced emitter | 1 | 0 | 0 | 0 / 0 | Manual `emit` with per-block colours and seeds |

Authored binary asset download size is 0 bytes; no glTF, image, font, or audio file is fetched. GPU texture memory is the runtime atlas plus whatever the particle emitter allocates internally, reported through `inspectRenderer().textures`.

## Repeatable intake gate

Run `node scripts/verify-craftlands-assets.mjs`. It recursively inventories common model, image, audio, font, and compressed-texture extensions under the showcase, requires this document to keep the zero-asset statement and the atlas dimensions, and rejects `url()`, `@import`, `@font-face`, and remote `http(s)` references in the stylesheet and page (runtime data URLs are assigned from TypeScript, never referenced from CSS). If an asset is added later, the gate deliberately fails until this document records source URL, upstream version, redistribution license, original and optimized sizes, mesh/triangle/material/texture/clip/bone counts, intended runtime use, modifications, and visual verification.

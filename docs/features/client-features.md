# Client Features

The newer Audio, Character Controller, Animation, and Asset Manager contracts are documented in
[Priority S standard Features](./standard-features.md). This page retains the original M2 client
slice contracts.

The Client package implements four first-party public client-only Feature factories. They are
composed in the [`local-browser` example](../../examples/local-browser/main.ts) and follow the
static boot, rollback, and shutdown rules in the
[Feature lifecycle contract](../architecture/feature-lifecycle.md). This page describes the
implemented MVP only.

All four descriptors have empty `requires` and `conflicts` lists. Composition order therefore uses
the caller's declaration order as the lifecycle tie-breaker, while system execution follows the
fixed client phase order. Each descriptor contributes one priority-`0` system. They contribute no
server systems: server phase, server authority, and server runtime-contribution fields are **not
applicable** to these client-only Features.

## Common configuration and lifecycle contract

The runtime configuration for every Feature on this page is exactly an empty object. The default is
a fresh frozen `{}`. If a configuration entry is supplied under the descriptor ID, it must be a
non-null, non-array object with no own keys; there are no configurable fields, numeric bounds, or
per-field defaults. Factory options such as callbacks, adapters, and camera values are constructor
inputs captured by the descriptor, not runtime Feature configuration.

Setup activates the descriptor's declared system through its Feature-scoped lifecycle ledger. A
failed activation resets the Feature's active fence and rethrows. If this Feature completed setup
and a later Feature fails, runtime rollback first fences contributions, then calls `dispose`, and
finally releases ledger records; normal shutdown performs the same per-Feature cleanup in reverse
successful-setup order. The lifecycle does not call `dispose` on the Feature whose own setup failed.
Consequently, callers must retain references to injected disposable objects until boot succeeds so
they can clean them up if that Feature's own activation fails. Runtime shutdown is terminal and
idempotent; the Feature disposal implementations below are also idempotent where they own a
disposable object.

The Runtime owns its World, schedules, activated-system records, lifecycle state, and pending
presentation request. Factory callbacks and callback-returned values remain caller-owned. Ownership
of each injected input, adapter, or renderer is stated explicitly below.

## `createInputFeature`

Import from `@three-game-kit/client/input`.

| Contract | Implemented value |
| --- | --- |
| Descriptor ID | `movement-input` |
| Purpose | Sample movement and optionally drain caller-defined one-shot semantic actions per simulation tick. |
| System | `movement-input-sample`, `client-simulation`, phase `action-sample`, priority `0` |
| Requirements / conflicts | None / none |
| Runtime configuration | Empty object only; default `{}`; no fields or bounds |
| Server phase / authority | Not applicable; client-only Feature |

Factory options are `input`, a borrowed `MovementCommandSource` with `sample()`, and `publish`, a
caller-owned callback. On each active tick the Feature calls `sample()`, validates and copies the
result as a finite bounded Shared `move` command, then calls `publish`. This existing movement-only
call shape and behavior are unchanged.

Callers may additionally supply both `actions`, a borrowed `SemanticActionSource`, and
`publishAction`. `createSemanticActionInput(allowedActions, { capacity })` creates a caller-owned
FIFO source whose allowed names are validated when it is created and whose `press()` rejects unknown
names. Its capacity defaults to 32; `press()` returns `false` instead of growing beyond that bound.
The action queue is drained once in the same `action-sample` system after movement publication.

The caller owns and disposes movement and action sources. `SemanticActionInput.reset()` clears its
queue, while reset and dispose are idempotent. A keyboard adapter owns its two keyboard listeners
until the caller disposes it. Feature disposal only disables later sampling/publication; it does not
dispose either source or callback. There are no setup acquisitions beyond the activated-system
ledger record.

This is semantic local input, not authorization. Published commands are not trusted server state,
network messages, rebinding, pointer/gamepad input, or an authoritative gameplay decision.

### Device adapters: gamepad, touch stick, touch gesture

Also exported from `@three-game-kit/client/input`. These are not Features and schedule nothing: they
turn what the browser reports into device-neutral readings for the caller to bind to its own
movement and actions. They read no browser global and attach no listener — the caller hands them a
Gamepad-shaped object, or a touch's identifier, position and time — so they run without a DOM, and
event wiring, on-screen layout and bindings stay with the game. The caller owns and disposes each.

| Export | What it does |
| --- | --- |
| `createStandardGamepadAdapter({ read, deadZone?, pressThreshold? })` | `poll()` once a frame returns a frozen frame — `leftX`, `leftY`, `rightX`, `rightY` with the dead zone removed and the rest rescaled to -1..1, and `held` / `pressed` / `released` for each of `STANDARD_GAMEPAD_BUTTONS` (the W3C standard mapping: `a b x y lb rb lt rt back start l3 r3 up down left right`) — or `null` while no pad is connected and until a connected pad is first touched, so an idle pad never overrides the keyboard. Edges are relative to the previous `poll()`. `reset()` forgets the pad. Defaults: `deadZone` 0.18 (0 ≤ value < 1), `pressThreshold` 0.5 (0 < value ≤ 1). |
| `readFirstConnectedGamepad(navigatorLike)` | The first connected pad from a `navigator`-shaped source, or `null`; a ready-made `read` for a browser. |
| `createTouchStick({ radius? })` | A floating virtual stick. `begin(touchId, x, y)` centres it where a touch comes down (false if it is already held); `move(touchId, x, y)` returns `{ x, z, magnitude, offsetX, offsetY }` for its own touch — axes in -1..1, clamped at the rim, with the knob offset to draw — and `null` for any other touch; `end(touchId)` lets go. Default `radius` 56. |
| `createTouchGesture({ holdMs?, tapSlop? })` | Follows one touch and tells a `"tap"` from a `"hold"` from a `"drag"`. `begin(touchId, x, y, timeMs)`, `move(touchId, x, y)` (returns the delta, to turn a camera with), `confirmHold()` when the caller's long-press timer of `holdMs` runs (true only if the touch has kept within `tapSlop`), and `end(touchId, timeMs)` returns the outcome. Defaults: `holdMs` 280, `tapSlop` 14. |

Limits: one pad at a time, standard mapping only, no haptics; the touch helpers follow one touch each
and know nothing of screen regions — which half of the screen feeds the stick is the caller's choice.
The [Craftlands showcase](../../showcases/craftlands/README.md) binds all three:
`src/client/gamepad.ts` and `src/client/touch.ts`.

## `createCollisionFeature`

Import from `@three-game-kit/client/collision`.

| Contract | Implemented value |
| --- | --- |
| Descriptor ID | `collision` |
| Purpose | Compute and publish one collision move per client prediction tick. |
| System | `collision-shared-predict`, `client-simulation`, phase `shared-predict`, priority `0` |
| Requirements / conflicts | None / none |
| Runtime configuration | Empty object only; default `{}`; no fields or bounds |
| Server phase / authority | Not applicable; client prediction only |

Factory options are an owned `ClientCollisionAdapter`, caller-owned `readStartPosition` and
`readDesiredTranslation` callbacks, and a caller-owned `publish` callback. Each active tick reads
both finite three-component vectors, calls `adapter.move`, and publishes the successful
`CollisionMoveResult`. A failed adapter outcome becomes a system error.

The Feature takes ownership of the injected adapter. After successful Feature setup, disposal calls
`adapter.dispose()` exactly once. The public Rapier adapter in turn owns and releases its Rapier
World, character controller, capsule, and static colliders. If this Feature's own system activation
fails, lifecycle does not call its `dispose`; the caller must dispose the retained adapter reference.
After disposal, the descriptor cannot be set up again and movement reports `disposed-resource`.

The bundled adapter is a bounded local predictor: zero gravity, one kinematic capsule-like
character controller, sliding enabled, autostep and snap-to-ground disabled, and static boxes only.
It has no dynamic rigid bodies, broad gameplay physics, reconciliation, or authority. A server must
independently validate authoritative movement; this client result cannot grant authority.

## `createCameraFeature`

Import from `@three-game-kit/client/camera`.

| Contract | Implemented value |
| --- | --- |
| Descriptor ID | `third-person-camera` |
| Purpose | Publish one third-person camera transform per presentation frame. |
| System | `third-person-camera-view`, `client-presentation`, phase `camera-view`, priority `0` |
| Requirements / conflicts | None / none |
| Runtime configuration | Empty object only; default `{}`; no fields or bounds |
| Server phase / authority | Not applicable; presentation-only client Feature |

Factory options contain exactly `readTarget`, `publish`, and either a static `configuration` or a
`readConfiguration` callback. `readTarget` must return exactly finite `x`, `y`, and `z` components.
Each camera configuration has exactly:

| Field | Constraint and default |
| --- | --- |
| `distance` | Positive finite number; no default |
| `height` | Finite number; no default |
| `lookAtHeight` | Finite number; no default |
| `yawRadians` | Finite number in radians; no default or normalized range |

A static configuration is validated, copied, and frozen when the factory is called. With
`readConfiguration`, each active presentation frame reads and validates a fresh configuration;
this supports dynamic yaw and debug camera settings. Each frame reads the latest target, computes
position from distance and yaw, offsets vertical position by `height`, offsets the look-at point by
`lookAtHeight`, and publishes copied finite vectors.

The caller owns the target state and callbacks. The Feature owns no camera object or external
resource; setup only activates its system and disposal disables reads and publication. It does not
implement orbit controls, collision avoidance, smoothing, interpolation, zoom limits, occlusion,
input binding, or server-visible state. Camera output is presentation data and has no authority.

## `createRenderingFeature`

Import from `@three-game-kit/client/rendering`.

| Contract | Implemented value |
| --- | --- |
| Descriptor ID | `three-rendering` |
| Purpose | Render the owned renderer scene once per presentation frame. |
| System | `three-render-frame`, `client-presentation`, phase `render`, priority `0` |
| Requirements / conflicts | None / none |
| Runtime configuration | Empty object only; default `{}`; no fields or bounds |
| Server phase / authority | Not applicable; presentation-only client Feature |

The sole factory option is an owned `RenderingFeatureAdapter`, whose complete contract is `render()`
and `dispose()`. This permits callers to supply their own Three.js scene adapter. The bundled
`ClientRendererAdapter` remains compatible and additionally implements avatar asset attachment,
avatar and camera updates, resize, and snapshot operations; callers and other client callbacks
drive those additional methods.

After successful setup, the Feature owns and disposes the renderer exactly once. The public Three.js
adapter releases its WebGL renderer, owned scene objects, geometries, and materials. Attached glTF
assets remain borrowed and must be released by their loader owner. If this Feature's own activation
fails, the caller must dispose the retained renderer reference. A disposed descriptor cannot be set
up or rendered again.

The renderer covers the local MVP scene. It does not provide post-processing, WebXR, audio,
generalized scene management, screenshot-golden guarantees, or server behavior. Rendering is never
authoritative and presentation frames do not advance simulation.

## `createVfxFeature`

Import `createVfxRuntime` and `createVfxFeature` from `@three-game-kit/client/vfx`.

| Contract | Implemented value |
| --- | --- |
| Descriptor ID | `vfx` |
| Purpose | Present deterministic bounded burst, trail, and floating popup effects before scene rendering. |
| System | `vfx-present`, `client-presentation`, phase `render`, priority `-100` |
| Requirements / conflicts | None / none |
| Runtime configuration | Empty object only; default `{}`; no fields or bounds |
| Server phase / authority | Not applicable; presentation-only client Feature |

`createVfxRuntime(parent, options)` accepts a caller-owned Three.js `Object3D` parent and creates
one owned group containing fixed burst, trail, and popup pools. Capacities are positive bounded
integers. Queue overflow drops the oldest pending command; effect overflow deterministically
reuses the next ring slot. `inspect()` exposes submitted/presented/overflow/expiry counters, active
effect counts, and live resource counts.

Commands contain only copied finite vectors, bounded dimensions or particle counts, an unsigned
24-bit color, a positive lifetime, and an explicit unsigned 32-bit seed. `present(timestampMs)`
requires a finite, non-negative, monotonic presentation time. The implementation does not read a
wall clock or call `Math.random`.

After successful setup, `createVfxFeature` owns the runtime through the Feature ledger and presents
it before `three-render-frame`. Shutdown is idempotent: queued commands and retained references are
cleared, the group is detached, and every owned geometry and material is disposed. The parent scene
remains borrowed. The bounded MVP excludes audio, post-processing, camera shake, multiplayer
replication, text layout, and dynamic plugin discovery.

## Public-import composition

This shortened composition mirrors the wiring in the
[`local-browser` example](../../examples/local-browser/main.ts). The caller owns `input`; the
collision and rendering Features take ownership of their adapters after successful setup.

```ts
import { Runtime } from "@three-game-kit/client";
import { createInputFeature } from "@three-game-kit/client/input";
import { createCameraFeature } from "@three-game-kit/client/camera";
import { createCollisionFeature } from "@three-game-kit/client/collision";
import { createRenderingFeature } from "@three-game-kit/client/rendering";

const runtime = new Runtime({
  features: [
    createInputFeature({ input, publish: setCommand }),
    createCollisionFeature({
      adapter: collisionAdapter,
      readStartPosition: () => position,
      readDesiredTranslation: () => desiredTranslation,
      publish: setCollisionResult,
    }),
    createCameraFeature({
      readTarget: () => position,
      configuration: {
        distance: 5,
        height: 2.5,
        lookAtHeight: 1,
        yawRadians: 0,
      },
      publish: setCameraTransform,
    }),
    createRenderingFeature({ renderer }),
  ],
});

const started = await runtime.start();
if (started.state !== "running") throw new Error(started.reason);
// Later: await runtime.shutdown(); then dispose caller-owned input resources.
```

## Verification

From the repository root in the [supported environment](../supported-environments.md), run:

```sh
corepack pnpm verify:m5
```

That release gate includes the M2 unit, public-type, workspace-boundary, local-browser typecheck, and
Playwright Chromium coverage described in [Milestone 2 verification](../m2-verification.md), plus the
later milestone and release checks.

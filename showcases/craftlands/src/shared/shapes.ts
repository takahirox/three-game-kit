/**
 * Geometry of every block as axis-aligned boxes in block-local units. The same boxes drive collision,
 * crosshair picking, the selection outline, chunk meshing and the pack icons, so a stair is one shape everywhere.
 * Authority-neutral: no DOM, no Three.js.
 */
import { hangingSide } from "./hangings.js";
import { SHUNT_DIRECTIONS, blockById, chuteWay, shuntDirection, type BlockDefinition, type Facing } from "./blocks.js";

export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

const freeze = (boxes: readonly Box[]): readonly Box[] => Object.freeze(boxes.map((box) => Object.freeze([...box]) as unknown as Box));

export const FULL_BOXES: readonly Box[] = freeze([[0, 0, 0, 1, 1, 1]]);
export const NO_BOXES: readonly Box[] = Object.freeze([]);

const P = 1 / 16;

/** A panel of the given thickness lying against one edge of the cell. */
function edgePanel(edge: Facing, thickness: number, y0 = 0, y1 = 1): Box {
  if (edge === 0) return [0, y0, 0, 1, y1, thickness];
  if (edge === 1) return [1 - thickness, y0, 0, 1, y1, 1];
  if (edge === 2) return [0, y0, 1 - thickness, 1, y1, 1];
  return [0, y0, 0, thickness, y1, 1];
}

/** The half of the cell on the given side, between two heights. */
function half(edge: Facing, y0: number, y1: number): Box {
  if (edge === 0) return [0, y0, 0, 1, y1, 0.5];
  if (edge === 1) return [0.5, y0, 0, 1, y1, 1];
  if (edge === 2) return [0, y0, 0.5, 1, y1, 1];
  return [0, y0, 0, 0.5, y1, 1];
}

/** Bit per facing (1 << facing) for the neighbours a fence reaches toward. */
function fenceBoxes(mask: number, collision: boolean): Box[] {
  const top = collision ? 1.5 : 1;
  const boxes: Box[] = [[6 * P, 0, 6 * P, 10 * P, top, 10 * P]];
  const arm = (y0: number, y1: number, facing: Facing): Box => {
    if (facing === 0) return [7 * P, y0, 0, 9 * P, y1, 6 * P];
    if (facing === 1) return [10 * P, y0, 7 * P, 1, y1, 9 * P];
    if (facing === 2) return [7 * P, y0, 10 * P, 9 * P, y1, 1];
    return [0, y0, 7 * P, 6 * P, y1, 9 * P];
  };
  for (let facing = 0; facing < 4; facing += 1) {
    if ((mask & (1 << facing)) === 0) continue;
    if (collision) boxes.push(arm(0, top, facing as Facing));
    else boxes.push(arm(6 * P, 9 * P, facing as Facing), arm(12 * P, 15 * P, facing as Facing));
  }
  return boxes;
}

/** A box turned a quarter: what ran east–west now runs north–south. */
const turned = (box: Box): Box => [box[2], box[1], box[0], box[5], box[4], box[3]];

/** A gate in a fence line. Shut, its bar spans the cell and stands as tall as a fence to anything walking; open, its two leaves swing aside. */
function gateBoxes(definition: BlockDefinition, purpose: "render" | "select" | "collide"): Box[] {
  let boxes: Box[];
  if (purpose === "collide") boxes = [[0, 0, 6 * P, 1, 1.5, 10 * P]];
  else if (purpose === "select") boxes = [[0, 0, 6 * P, 1, 1, 10 * P]];
  else {
    boxes = [[0, 5 * P, 7 * P, 2 * P, 1, 9 * P], [14 * P, 5 * P, 7 * P, 1, 1, 9 * P]];
    if (definition.open) boxes.push([0, 6 * P, 9 * P, 2 * P, 9 * P, 1], [0, 12 * P, 9 * P, 2 * P, 15 * P, 1], [14 * P, 6 * P, 9 * P, 1, 9 * P, 1], [14 * P, 12 * P, 9 * P, 1, 15 * P, 1]);
    else boxes.push([2 * P, 6 * P, 7 * P, 14 * P, 9 * P, 9 * P], [2 * P, 12 * P, 7 * P, 14 * P, 15 * P, 9 * P], [7 * P, 9 * P, 7 * P, 9 * P, 12 * P, 9 * P]);
  }
  return definition.facing === 1 ? boxes.map(turned) : boxes;
}

/** A pane: a thin sheet reaching toward each neighbour it joins, or a plain cross where it stands alone. */
function paneBoxes(mask: number): Box[] {
  if (mask === 0) return [[7 * P, 0, 0, 9 * P, 1, 1], [0, 0, 7 * P, 1, 1, 9 * P]];
  const boxes: Box[] = [[7 * P, 0, 7 * P, 9 * P, 1, 9 * P]];
  if ((mask & 1) !== 0) boxes.push([7 * P, 0, 0, 9 * P, 1, 7 * P]);
  if ((mask & 2) !== 0) boxes.push([9 * P, 0, 7 * P, 1, 1, 9 * P]);
  if ((mask & 4) !== 0) boxes.push([7 * P, 0, 9 * P, 9 * P, 1, 1]);
  if ((mask & 8) !== 0) boxes.push([0, 0, 7 * P, 7 * P, 1, 9 * P]);
  return boxes;
}

function doorPanel(definition: BlockDefinition): Box {
  // Closed, the leaf sits on the edge nearest whoever hung it; open, it swings to the edge on their left.
  const edge = ((definition.facing + (definition.open ? 3 : 2)) % 4) as Facing;
  return edgePanel(edge, 3 * P);
}

function build(definition: BlockDefinition, mask: number, purpose: "render" | "select" | "collide"): readonly Box[] {
  switch (definition.shape) {
    case "cube": return FULL_BOXES;
    case "liquid": return purpose === "collide" ? NO_BOXES : FULL_BOXES;
    case "slab": return freeze([definition.upper ? [0, 1 - definition.slabHeight, 0, 1, 1, 1] : [0, 0, 0, 1, definition.slabHeight, 1]]);
    case "stairs": return freeze([[0, 0, 0, 1, 0.5, 1], half(definition.facing, 0.5, 1)]);
    case "door": return freeze([doorPanel(definition)]);
    case "fence": return freeze(fenceBoxes(mask, purpose === "collide"));
    case "ladder": return freeze([edgePanel(definition.facing, purpose === "render" ? P : 2 * P)]);
    case "sign": {
      // A post with a board across its head; the board runs east–west unless the signpost was turned.
      const board: Box = definition.facing === 0 ? [P, 8 * P, 7 * P, 15 * P, 1, 9 * P] : [7 * P, 8 * P, P, 9 * P, 1, 15 * P];
      if (purpose !== "render") return freeze([definition.facing === 0 ? [P, 0, 6 * P, 15 * P, 1, 10 * P] : [6 * P, 0, P, 10 * P, 1, 15 * P]]);
      return freeze([[7 * P, 0, 7 * P, 9 * P, 8 * P, 9 * P], board]);
    }
    // A cookfire: a low ring of stones and logs; the flame above it is drawn as a sprite.
    case "arm": {
      // A head plate at the far end of the cell and a shaft running back to the shunt behind it.
      const [dx, dy, dz] = SHUNT_DIRECTIONS[Math.max(0, shuntDirection(definition.id))]!;
      const span = (d: number, low: number, high: number): readonly [number, number] => d > 0 ? [low, high] : d < 0 ? [1 - high, 1 - low] : [6 * P, 10 * P];
      const along = (low: number, high: number, wide: boolean): Box => {
        const x = dx !== 0 ? span(dx, low, high) : wide ? [0, 1] as const : [6 * P, 10 * P] as const;
        const y = dy !== 0 ? span(dy, low, high) : wide ? [0, 1] as const : [6 * P, 10 * P] as const;
        const z = dz !== 0 ? span(dz, low, high) : wide ? [0, 1] as const : [6 * P, 10 * P] as const;
        return [x[0], y[0], z[0], x[1], y[1], z[1]];
      };
      return freeze([along(12 * P, 1, true), along(0, 12 * P, false)]);
    }
    case "chute": {
      // A bowl open to the sky, a throat under it, and a spout out of the bottom or one side.
      if (purpose === "select") return FULL_BOXES;
      const way = chuteWay(definition.id) ?? [0, -1, 0];
      const spout: Box = way[1] < 0 ? [6 * P, 0, 6 * P, 10 * P, 4 * P, 10 * P] : way[2] < 0 ? [6 * P, 4 * P, 0, 10 * P, 8 * P, 4 * P] : way[2] > 0 ? [6 * P, 4 * P, 12 * P, 10 * P, 8 * P, 1] : way[0] > 0 ? [12 * P, 4 * P, 6 * P, 1, 8 * P, 10 * P] : [0, 4 * P, 6 * P, 4 * P, 8 * P, 10 * P];
      return freeze([[0, 10 * P, 0, 1, 1, 2 * P], [0, 10 * P, 14 * P, 1, 1, 1], [0, 10 * P, 2 * P, 2 * P, 1, 14 * P], [14 * P, 10 * P, 2 * P, 1, 1, 14 * P], [2 * P, 10 * P, 2 * P, 14 * P, 11 * P, 14 * P], [4 * P, 4 * P, 4 * P, 12 * P, 10 * P, 12 * P], spout]);
    }
    case "shelf": {
      // A board against its wall at knee height, on two brackets. The crosshair takes the whole of it, and what stands on it, as one.
      const turn = (box: Box): Box => definition.facing === 0 ? box : definition.facing === 2 ? [1 - box[3], box[1], 1 - box[5], 1 - box[0], box[4], 1 - box[2]] : definition.facing === 1 ? [1 - box[5], box[1], box[0], 1 - box[2], box[4], box[3]] : [box[2], box[1], 1 - box[3], box[5], box[4], 1 - box[0]];
      if (purpose !== "render") return freeze([turn([0, 2 * P, 0, 1, 13 * P, 7 * P])]);
      return freeze([turn([0, 5 * P, 0, 1, 7 * P, 7 * P]), turn([2 * P, 2 * P, 0, 3 * P, 5 * P, 5 * P]), turn([13 * P, 2 * P, 0, 14 * P, 5 * P, 5 * P])]);
    }
    case "track": return freeze([[0, 0, 0, 1, 2 * P, 1]]);
    case "fire": return freeze([purpose === "render" ? [P, 0, P, 15 * P, 4 * P, 15 * P] : [P, 0, P, 15 * P, 8 * P, 15 * P]]);
    case "gate": return freeze(gateBoxes(definition, purpose));
    // A hatch lies flat in the floor or the top of its cell; open, the leaf stands against its hinge edge.
    case "hatch": return freeze([definition.open ? edgePanel(definition.facing, 3 * P) : definition.upper ? [0, 13 * P, 0, 1, 1, 1] : [0, 0, 0, 1, 3 * P, 1]]);
    case "pane": return freeze(paneBoxes(mask));
    case "bush": return freeze([[2 * P, 0, 2 * P, 14 * P, 12 * P, 14 * P]]);
    // A skep: three courses of coiled straw, each narrower than the one under it.
    case "skep": return purpose === "render" ? freeze([[2 * P, 0, 2 * P, 14 * P, 6 * P, 14 * P], [3 * P, 6 * P, 3 * P, 13 * P, 10 * P, 13 * P], [5 * P, 10 * P, 5 * P, 11 * P, 13 * P, 11 * P]]) : freeze([[2 * P, 0, 2 * P, 14 * P, 13 * P, 14 * P]]);
    // A hanging lies flat against whichever wall its cell has: north first, then east, south, west.
    case "hanging": { const side = hangingSide(mask); return freeze([side === 0 ? [0, 0, 0, 1, 1, P] : side === 1 ? [1 - P, 0, 0, 1, 1, 1] : side === 2 ? [0, 0, 1 - P, 1, 1, 1] : [0, 0, 0, P, 1, 1]]); }
    case "lantern": return purpose === "render" ? freeze([[5 * P, 0, 5 * P, 11 * P, 8 * P, 11 * P], [7 * P, 8 * P, 7 * P, 9 * P, 10 * P, 9 * P]]) : freeze([[5 * P, 0, 5 * P, 11 * P, 10 * P, 11 * P]]);
    case "crop": return freeze([[0, 0, 0, 1, (4 + definition.stage * 3) * P, 1]]);
    case "cross": return freeze([[0.15, 0, 0.15, 0.85, 0.85, 0.85]]);
    // Standing on a floor, or leaning out from the wall that holds it (mask 1 north, 2 east, 3 south, 4 west).
    case "torch": return freeze([mask === 1 ? [0.3, 0.12, 0, 0.7, 0.98, 0.5] : mask === 2 ? [0.5, 0.12, 0.3, 1, 0.98, 0.7] : mask === 3 ? [0.3, 0.12, 0.5, 0.7, 0.98, 1] : mask === 4 ? [0, 0.12, 0.3, 0.5, 0.98, 0.7] : [0.25, 0, 0.25, 0.75, 0.9, 0.75]]);
  }
}

const CACHE = new Map<number, readonly Box[]>();

function cached(definition: BlockDefinition, mask: number, purpose: "render" | "select" | "collide"): readonly Box[] {
  const key = (definition.id * 16 + (definition.shape === "fence" || definition.shape === "pane" || definition.shape === "hanging" || definition.shape === "torch" ? mask : 0)) * 3 + (purpose === "render" ? 0 : purpose === "select" ? 1 : 2);
  let boxes = CACHE.get(key);
  if (boxes === undefined) { boxes = build(definition, mask, purpose); CACHE.set(key, boxes); }
  return boxes;
}

/** Boxes the mesher and the pack icons draw. Cross plants, crops and torches are drawn by their own routines. */
export function renderBoxes(definition: BlockDefinition, mask = 0): readonly Box[] { return cached(definition, mask, "render"); }
/** Boxes the crosshair can hit and the outline wraps. */
export function selectionBoxes(definition: BlockDefinition, mask = 0): readonly Box[] { return cached(definition, mask, "select"); }
/** Boxes bodies collide with; empty for anything that can be walked through. */
export function collisionBoxes(definition: BlockDefinition, mask = 0): readonly Box[] { return definition.solid ? cached(definition, mask, "collide") : NO_BOXES; }

/** Whether a fence reaches toward a neighbouring block: other fences, and anything that fills its cell. */
export function fenceConnects(neighbour: BlockDefinition): boolean {
  return neighbour.shape === "fence" || neighbour.shape === "gate" || (neighbour.solid && neighbour.shape === "cube" && neighbour.opaque);
}

/** Whether a pane reaches toward a neighbouring block: other panes, glass, and anything that fills its cell. */
export function paneConnects(neighbour: BlockDefinition): boolean {
  return neighbour.shape === "pane" || neighbour.key === "glass" || (neighbour.solid && neighbour.shape === "cube" && neighbour.opaque);
}

/** Whether a neighbouring block is wall enough to hang something on: anything that fills its cell. */
export function wallHolds(neighbour: BlockDefinition): boolean {
  return neighbour.solid && neighbour.shape === "cube";
}

/** Connection mask for a block that joins its neighbours (fences and panes) or lies against them (hangings), given a lookup of the block id at a horizontal offset; 0 for anything else. */
export function linkMask(definition: BlockDefinition, idAt: (dx: number, dz: number) => number): number {
  if (definition.shape === "fence") return fenceMask(idAt);
  if (definition.shape === "hanging") return (wallHolds(blockById(idAt(0, -1))) ? 1 : 0) | (wallHolds(blockById(idAt(1, 0))) ? 2 : 0) | (wallHolds(blockById(idAt(0, 1))) ? 4 : 0) | (wallHolds(blockById(idAt(-1, 0))) ? 8 : 0);
  if (definition.shape !== "pane") return 0;
  return (paneConnects(blockById(idAt(0, -1))) ? 1 : 0) | (paneConnects(blockById(idAt(1, 0))) ? 2 : 0) | (paneConnects(blockById(idAt(0, 1))) ? 4 : 0) | (paneConnects(blockById(idAt(-1, 0))) ? 8 : 0);
}

/**
 * Which way a torch leans: not at all (null) while it stands on a floor, else toward the wall that holds it, as that wall's
 * [dx, dz] from the torch's cell. The first wall found holds it, north first.
 */
export function torchLean(solidAt: (dx: number, dy: number, dz: number) => boolean): readonly [number, number] | null {
  if (solidAt(0, -1, 0)) return null;
  return solidAt(0, 0, -1) ? TORCH_LEANS[0]! : solidAt(1, 0, 0) ? TORCH_LEANS[1]! : solidAt(0, 0, 1) ? TORCH_LEANS[2]! : solidAt(-1, 0, 0) ? TORCH_LEANS[3]! : null;
}
const TORCH_LEANS: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** A leaning torch's foot is lifted this far up its wall, it is drawn this much shorter, and its head stands this far out from its foot. */
export const TORCH_LEAN = { lift: 3 / 16, squash: 0.9, reach: 5 / 16 } as const;
/** Where a leaning torch's head is, from the middle of its cell toward its wall. */
export const TORCH_LEAN_HEAD = 0.5 - 1 / 16 - TORCH_LEAN.reach;

/** Connection mask for a fence given a lookup of the block id at a horizontal offset. */
export function fenceMask(idAt: (dx: number, dz: number) => number): number {
  return (fenceConnects(blockById(idAt(0, -1))) ? 1 : 0) | (fenceConnects(blockById(idAt(1, 0))) ? 2 : 0) | (fenceConnects(blockById(idAt(0, 1))) ? 4 : 0) | (fenceConnects(blockById(idAt(-1, 0))) ? 8 : 0);
}

/** Bounding box of a set of boxes (the selection outline and the crack overlay hug this). */
export function boundsOf(boxes: readonly Box[]): Box {
  let x0 = 1; let y0 = 1; let z0 = 1; let x1 = 0; let y1 = 0; let z1 = 0;
  for (const box of boxes) { x0 = Math.min(x0, box[0]); y0 = Math.min(y0, box[1]); z0 = Math.min(z0, box[2]); x1 = Math.max(x1, box[3]); y1 = Math.max(y1, box[4]); z1 = Math.max(z1, box[5]); }
  return boxes.length === 0 ? [0, 0, 0, 1, 1, 1] : [x0, y0, z0, x1, y1, z1];
}

/** Facing whose direction is closest to a yaw (yaw 0 looks north, increasing counter-clockwise toward west). */
export function facingFromYaw(yaw: number): Facing {
  const x = -Math.sin(yaw);
  const z = -Math.cos(yaw);
  if (Math.abs(x) > Math.abs(z)) return x > 0 ? 1 : 3;
  return z > 0 ? 2 : 0;
}

/** Axis-aligned collision against block boxes, shared by the player, creatures, drops and motes. Authority-neutral. */
import type { Box } from "./shapes.js";
import type { Vec3, World } from "./world.js";

export interface Body {
  /** Feet centre. */
  position: Vec3;
  velocity: Vec3;
  readonly halfWidth: number;
  readonly height: number;
  grounded: boolean;
}

export interface MoveResult { readonly position: Vec3; readonly hitX: boolean; readonly hitY: boolean; readonly hitZ: boolean; readonly stepped: number; }

const EPSILON = 1e-6;

export function vec3(x: number, y: number, z: number): Vec3 {
  return Object.freeze({ x, y, z });
}

/** True when the box touches the inside of any collision box. Fences stand 1.5 tall, so the cell below is scanned too. */
export function overlapsSolid(world: World, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): boolean {
  const x0 = Math.floor(minX);
  const y0 = Math.floor(minY) - 1;
  const z0 = Math.floor(minZ);
  const x1 = Math.floor(maxX - EPSILON);
  const y1 = Math.floor(maxY - EPSILON);
  const z1 = Math.floor(maxZ - EPSILON);
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) for (let z = z0; z <= z1; z += 1) {
    const boxes = world.collisionAt(x, y, z);
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index]!;
      if (maxX > x + box[0] + EPSILON && minX < x + box[3] - EPSILON && maxY > y + box[1] + EPSILON && minY < y + box[4] - EPSILON && maxZ > z + box[2] + EPSILON && minZ < z + box[5] - EPSILON) return true;
    }
  }
  return false;
}

/**
 * How far a box may travel along one axis (0 x, 1 y, 2 z) before it meets a collision box. Boxes the body
 * already overlaps are ignored, so something caught inside a block can always walk out.
 */
function sweep(world: World, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, axis: 0 | 1 | 2, delta: number): number {
  if (delta === 0) return 0;
  const grow = Math.abs(delta);
  const x0 = Math.floor(minX - (axis === 0 && delta < 0 ? grow : 0));
  const x1 = Math.floor(maxX + (axis === 0 && delta > 0 ? grow : 0));
  const y0 = Math.floor(minY - (axis === 1 && delta < 0 ? grow : 0)) - 1;
  const y1 = Math.floor(maxY + (axis === 1 && delta > 0 ? grow : 0));
  const z0 = Math.floor(minZ - (axis === 2 && delta < 0 ? grow : 0));
  const z1 = Math.floor(maxZ + (axis === 2 && delta > 0 ? grow : 0));
  let allowed = delta;
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) for (let z = z0; z <= z1; z += 1) {
    const boxes: readonly Box[] = world.collisionAt(x, y, z);
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index]!;
      const bx0 = x + box[0]; const by0 = y + box[1]; const bz0 = z + box[2];
      const bx1 = x + box[3]; const by1 = y + box[4]; const bz1 = z + box[5];
      if (axis !== 0 && !(maxX > bx0 + EPSILON && minX < bx1 - EPSILON)) continue;
      if (axis !== 1 && !(maxY > by0 + EPSILON && minY < by1 - EPSILON)) continue;
      if (axis !== 2 && !(maxZ > bz0 + EPSILON && minZ < bz1 - EPSILON)) continue;
      if (delta > 0) {
        const gap = (axis === 0 ? bx0 - maxX : axis === 1 ? by0 - maxY : bz0 - maxZ);
        if (gap >= -EPSILON && gap < allowed) allowed = Math.max(0, gap);
      } else {
        const gap = (axis === 0 ? bx1 - minX : axis === 1 ? by1 - minY : bz1 - minZ);
        if (gap <= EPSILON && gap > allowed) allowed = Math.min(0, gap);
      }
    }
  }
  return allowed;
}

/**
 * Moves a box by (dx, dy, dz), resolving each axis against collision boxes in turn (Y first). With a
 * `stepHeight`, a grounded body blocked sideways climbs ledges up to that height (slabs, stairs) instead of stopping.
 */
export function moveWithCollision(world: World, position: Vec3, halfWidth: number, height: number, dx: number, dy: number, dz: number, sneakEdgeGuard = false, stepHeight = 0): MoveResult {
  const half = halfWidth;
  let x = position.x;
  let y = position.y;
  let z = position.z;
  const movedY = sweep(world, x - half, y, z - half, x + half, y + height, z + half, 1, dy);
  const hitY = movedY !== dy;
  y += movedY;
  const onGround = (hitY && dy < 0) || overlapsSolid(world, x - half, y - 0.05, z - half, x + half, y, z + half);
  const startX = x;
  const startZ = z;
  let hitX = false;
  let hitZ = false;
  let movedX = sweep(world, x - half, y, z - half, x + half, y + height, z + half, 0, dx);
  if (movedX !== dx) hitX = true;
  else if (sneakEdgeGuard && onGround && !overlapsSolid(world, x + movedX - half, y - 0.6, z - half, x + movedX + half, y, z + half)) { hitX = true; movedX = 0; }
  x += movedX;
  let movedZ = sweep(world, x - half, y, z - half, x + half, y + height, z + half, 2, dz);
  if (movedZ !== dz) hitZ = true;
  else if (sneakEdgeGuard && onGround && !overlapsSolid(world, x - half, y - 0.6, z + movedZ - half, x + half, y, z + movedZ + half)) { hitZ = true; movedZ = 0; }
  z += movedZ;
  let stepped = 0;
  if (stepHeight > 0 && onGround && (hitX || hitZ) && !sneakEdgeGuard) {
    // Try again from one step higher, then settle back down; keep it only if it carries the body further.
    const rise = sweep(world, startX - half, y, startZ - half, startX + half, y + height, startZ + half, 1, stepHeight);
    if (rise > 0.01) {
      const raisedY = y + rise;
      const stepX = sweep(world, startX - half, raisedY, startZ - half, startX + half, raisedY + height, startZ + half, 0, dx);
      const sx = startX + stepX;
      const stepZ = sweep(world, sx - half, raisedY, startZ - half, sx + half, raisedY + height, startZ + half, 2, dz);
      const sz = startZ + stepZ;
      const before = (x - startX) * (x - startX) + (z - startZ) * (z - startZ);
      const after = stepX * stepX + stepZ * stepZ;
      if (after > before + 1e-9) {
        const settle = sweep(world, sx - half, raisedY, sz - half, sx + half, raisedY + height, sz + half, 1, -rise);
        const settledY = raisedY + settle;
        // Only a real ledge counts: the body must end up standing higher than it started.
        if (settledY > y + 0.01 && settle > -rise) {
          stepped = settledY - y;
          x = sx; z = sz; y = settledY;
          hitX = stepX !== dx;
          hitZ = stepZ !== dz;
        }
      }
    }
  }
  return { position: vec3(x, y, z), hitX, hitY, hitZ, stepped };
}

export function boxIntersectsBlock(position: Vec3, halfWidth: number, height: number, x: number, y: number, z: number): boolean {
  return x + 1 > position.x - halfWidth && x < position.x + halfWidth && y + 1 > position.y && y < position.y + height && z + 1 > position.z - halfWidth && z < position.z + halfWidth;
}

/** Whether a body would intersect any of the given block-local boxes placed at a block position. */
export function boxIntersectsBoxes(position: Vec3, halfWidth: number, height: number, x: number, y: number, z: number, boxes: readonly Box[]): boolean {
  for (const box of boxes) {
    if (x + box[3] > position.x - halfWidth + EPSILON && x + box[0] < position.x + halfWidth - EPSILON && y + box[4] > position.y + EPSILON && y + box[1] < position.y + height - EPSILON && z + box[5] > position.z - halfWidth + EPSILON && z + box[2] < position.z + halfWidth - EPSILON) return true;
  }
  return false;
}

export function bodyInLiquid(world: World, position: Vec3, height: number): boolean {
  const x = Math.floor(position.x);
  const z = Math.floor(position.z);
  return world.isLiquid(x, Math.floor(position.y + 0.3), z) || world.isLiquid(x, Math.floor(position.y + Math.min(height - 0.2, 1.2)), z);
}

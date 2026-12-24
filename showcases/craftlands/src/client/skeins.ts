import * as THREE from "three";
import { hash2 } from "../shared/noise.js";

/**
 * Skeins: birds far overhead, wheeling in loose arrowheads on fair days. They are scenery, not creatures: nothing
 * in the simulation knows of them. The land is cut into cells; a cell either keeps a skein or does not (decided by
 * the world's seed), and the skeins of the nine cells round the eye are drawn as one set of points. Each bird is a
 * point whose place on its skein's circle the vertex shader works out from the clock, and whose wings the fragment
 * shader draws on an 8 x 8 grid of pixels: beating a while, gliding a while.
 */
const CELL = 192;
const CHANCE = 0.55;
const MOST = 9;
/** How high the lowest and highest skeins wheel: over the peaks, under the cloud sheet. */
const FLOOR = 132;
const SPAN = 16;

const VERTEX = /* glsl */ `
attribute vec4 flock;
uniform float time;
uniform float scale;
varying float vFlap;
varying float vFade;
void main() {
  // flock: the circle's radius, where on it the leader starts, how fast it turns, and this bird's place behind the leader (signed: left or right arm).
  float place = flock.w;
  float turn = flock.y + time * flock.z - abs(place) * sign(flock.z) * (4.6 / flock.x);
  float radius = flock.x + place * 3.2;
  vec3 p = position + vec3(cos(turn) * radius, sin(time * 0.21 + flock.y) * 3.0 + sin(time * 0.9 + place * 1.7) * 0.35, sin(turn) * radius);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = length(mv.xyz);
  gl_PointSize = max(6.0, 3.0 * scale / dist);
  float beating = 0.3 + 0.5 * smoothstep(-0.2, 0.4, sin(time * 0.37 + flock.y * 3.0 + place));
  vFlap = sin(time * 7.0 + place * 2.1 + flock.y * 5.0) * beating;
  vFade = 1.0 - smoothstep(300.0, 430.0, dist);
}`;

const FRAGMENT = /* glsl */ `
uniform float strength;
uniform vec3 tint;
varying float vFlap;
varying float vFade;
void main() {
  vec2 uv = (floor(gl_PointCoord * 8.0) + 0.5) / 4.0 - 1.0;
  // Two wings hinged at the body: tips up on the upstroke, down on the down.
  float wing = abs(uv.y + vFlap * (abs(uv.x) - 0.35));
  if (wing > 0.19 || abs(uv.x) > 0.9) discard;
  gl_FragColor = vec4(tint, strength * vFade);
}`;

export interface Skeins {
  /** Skeins in the cells round the eye. */
  readonly flocks: number;
  /** Birds in them. */
  readonly birds: number;
  /** How plainly they show, 0 (gone to roost, or weathered out) to 1. */
  readonly strength: number;
  update(eyeX: number, eyeZ: number, strength: number, scale: number, light: number): void;
  dispose(): void;
}

export function createSkeins(scene: THREE.Scene, time: { value: number }, seed: number): Skeins {
  const capacity = 9 * MOST;
  const positions = new Float32Array(capacity * 3);
  const flock = new Float32Array(capacity * 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("flock", new THREE.BufferAttribute(flock, 4));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { time, scale: { value: 600 }, strength: { value: 0 }, tint: { value: new THREE.Color(0.15, 0.16, 0.2) } },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;
  scene.add(points);
  let cellX = Number.NaN; let cellZ = Number.NaN;
  let flocks = 0; let birds = 0; let shown = 0;

  const plan = (cx: number, cz: number): void => {
    flocks = 0; birds = 0;
    for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const kx = cx + dx; const kz = cz + dz;
      if (hash2(kx, kz, seed + 9001) >= CHANCE) continue;
      flocks += 1;
      const count = 4 + Math.floor(hash2(kx, kz, seed + 9002) * (MOST - 3));
      const x = (kx + 0.2 + 0.6 * hash2(kx, kz, seed + 9003)) * CELL;
      const z = (kz + 0.2 + 0.6 * hash2(kx, kz, seed + 9004)) * CELL;
      const y = FLOOR + SPAN * hash2(kx, kz, seed + 9005);
      const radius = 30 + 38 * hash2(kx, kz, seed + 9006);
      const start = hash2(kx, kz, seed + 9007) * Math.PI * 2;
      // About eight metres a second round the circle, one way or the other.
      const speed = (hash2(kx, kz, seed + 9008) < 0.5 ? -1 : 1) * (7 + 2 * hash2(kx, kz, seed + 9009)) / radius;
      for (let bird = 0; bird < Math.min(count, MOST); bird += 1) {
        positions.set([x, y, z], birds * 3);
        flock.set([radius, start, speed, bird === 0 ? 0 : Math.ceil(bird / 2) * (bird % 2 === 1 ? 1 : -1)], birds * 4);
        birds += 1;
      }
    }
    geometry.attributes["position"]!.needsUpdate = true;
    geometry.attributes["flock"]!.needsUpdate = true;
    geometry.setDrawRange(0, birds);
  };

  return {
    get flocks() { return flocks; },
    get birds() { return birds; },
    get strength() { return shown; },
    update(eyeX, eyeZ, strength, scale, light) {
      shown = strength;
      points.visible = strength > 0.01;
      if (!points.visible) return;
      const cx = Math.floor(eyeX / CELL); const cz = Math.floor(eyeZ / CELL);
      if (cx !== cellX || cz !== cellZ) { cellX = cx; cellZ = cz; plan(cx, cz); }
      material.uniforms["strength"]!.value = strength;
      material.uniforms["scale"]!.value = scale;
      (material.uniforms["tint"]!.value as THREE.Color).setRGB(0.15 * light, 0.16 * light, 0.2 * light);
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}

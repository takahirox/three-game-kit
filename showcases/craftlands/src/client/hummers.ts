import * as THREE from "three";

/**
 * Hummers: the small striped things that keep a skep. Like the skeins overhead they are scenery: the simulation
 * knows only the skep and whether it has filled. Each is a point that wanders a knot round its skep's crown, worked
 * out in the vertex shader from the clock, and drawn as two pixels by two: a dark head and a gold tail.
 */
const EACH = 5;
const EACH_FULL = 8;
const MOST_SKEPS = 32;

const VERTEX = /* glsl */ `
attribute vec3 knot;
uniform float time;
uniform float scale;
varying float vFade;
void main() {
  // knot: a phase, how wide this one ranges, and how fast it goes.
  float t = time * knot.z;
  float wide = knot.y * (0.55 + 0.45 * sin(time * 0.13 + knot.x * 3.0));
  vec3 p = position + vec3(sin(t * 1.3 + knot.x) * wide, 0.25 + 0.45 * sin(t * 0.9 + knot.x * 2.3) + 0.2 * sin(t * 2.7 + knot.x), cos(t * 1.1 + knot.x * 1.7) * wide);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = length(mv.xyz);
  gl_PointSize = clamp(0.11 * scale / dist, 2.0, 14.0);
  vFade = 1.0 - smoothstep(26.0, 36.0, dist);
}`;

const FRAGMENT = /* glsl */ `
uniform float strength;
uniform float light;
varying float vFade;
void main() {
  vec2 cell = floor(gl_PointCoord * 2.0);
  // The head leads, low and dark; the tail is gold; the far corner is left empty so the speck reads as a slant.
  if (cell.x > 0.5 && cell.y < 0.5) discard;
  vec3 colour = cell.x < 0.5 && cell.y > 0.5 ? vec3(0.16, 0.12, 0.08) : vec3(0.98, 0.76, 0.2);
  gl_FragColor = vec4(colour * light, strength * vFade);
}`;

export interface SkepHome { readonly x: number; readonly y: number; readonly z: number; readonly full: boolean }

export interface Hummers {
  /** Skeps being kept in the drawn set. */
  readonly skeps: number;
  /** Hummers about them. */
  readonly count: number;
  /** How plainly they show: 0 by night, in rain and under water (they are indoors), up to 1. */
  readonly strength: number;
  /** Takes the skeps near the eye, nearest first; more than the set holds are left out. */
  set(homes: readonly SkepHome[]): void;
  update(strength: number, scale: number, light: number): void;
  dispose(): void;
}

export function createHummers(scene: THREE.Scene, time: { value: number }): Hummers {
  const capacity = MOST_SKEPS * EACH_FULL;
  const positions = new Float32Array(capacity * 3);
  const knot = new Float32Array(capacity * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("knot", new THREE.BufferAttribute(knot, 3));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { time, scale: { value: 600 }, strength: { value: 0 }, light: { value: 1 } },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;
  scene.add(points);
  let skeps = 0; let count = 0; let shown = 0;

  return {
    get skeps() { return skeps; },
    get count() { return count; },
    get strength() { return shown; },
    set(homes) {
      skeps = Math.min(homes.length, MOST_SKEPS); count = 0;
      for (let index = 0; index < skeps; index += 1) {
        const home = homes[index]!;
        const each = home.full ? EACH_FULL : EACH;
        for (let one = 0; one < each; one += 1) {
          // A cheap, steady scatter: the same skep always keeps the same knot.
          const seed = Math.abs(Math.sin(home.x * 12.9898 + home.y * 4.1414 + home.z * 78.233 + one * 37.719) * 43758.5453) % 1;
          positions.set([home.x, home.y, home.z], count * 3);
          knot.set([seed * Math.PI * 2, 0.5 + 1.5 * ((seed * 7.13) % 1), 1.6 + 1.6 * ((seed * 3.71) % 1)], count * 3);
          count += 1;
        }
      }
      geometry.attributes["position"]!.needsUpdate = true;
      geometry.attributes["knot"]!.needsUpdate = true;
      geometry.setDrawRange(0, count);
    },
    update(strength, scale, light) {
      shown = count > 0 ? strength : 0;
      points.visible = shown > 0.01;
      if (!points.visible) return;
      material.uniforms["strength"]!.value = strength;
      material.uniforms["scale"]!.value = scale;
      material.uniforms["light"]!.value = light;
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}

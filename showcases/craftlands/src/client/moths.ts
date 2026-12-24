import * as THREE from "three";

/**
 * Lampmoths: pale things that come to a torch or a lantern after dark and flutter round it till morning. Scenery,
 * as the hummers of a skep are: each is a point led a ragged circle round its lamp by the vertex shader, and drawn
 * on a 5 x 5 grid of pixels with its wings open on one beat and shut on the next.
 */
const EACH = 3;
const MOST_LAMPS = 28;

const VERTEX = /* glsl */ `
attribute vec3 knot;
uniform float time;
uniform float scale;
varying float vFade;
varying float vBeat;
void main() {
  // knot: a phase, how wide this one circles, and how fast it goes (signed: which way round).
  float t = time * knot.z;
  float turn = t + knot.x + 0.8 * sin(t * 3.1 + knot.x * 2.0);
  float wide = knot.y * (0.75 + 0.25 * sin(t * 0.7 + knot.x));
  vec3 p = position + vec3(cos(turn) * wide, 0.12 + 0.22 * sin(t * 1.7 + knot.x * 3.0), sin(turn) * wide);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = length(mv.xyz);
  gl_PointSize = clamp(0.2 * scale / dist, 3.0, 20.0);
  vFade = 1.0 - smoothstep(24.0, 34.0, dist);
  vBeat = step(0.0, sin(time * 19.0 + knot.x * 7.0));
}`;

const FRAGMENT = /* glsl */ `
uniform float strength;
varying float vFade;
varying float vBeat;
void main() {
  vec2 cell = floor(gl_PointCoord * 5.0);
  float out_ = abs(cell.x - 2.0);
  // A body down the middle; wings to either side, spread wide on the beat and held up close off it.
  bool body = out_ < 0.5 && cell.y > 0.5 && cell.y < 3.5;
  bool wing = vBeat > 0.5 ? ((out_ > 1.5 && cell.y < 1.5) || (out_ > 0.5 && out_ < 1.5 && cell.y > 0.5 && cell.y < 2.5)) : (out_ > 0.5 && out_ < 1.5 && cell.y < 1.5);
  if (!body && !wing) discard;
  gl_FragColor = vec4(body ? vec3(0.78, 0.7, 0.56) : vec3(0.98, 0.94, 0.8), strength * vFade);
}`;

export interface Lamp { readonly x: number; readonly y: number; readonly z: number }

export interface Moths {
  /** Lamps in the drawn set. */
  readonly lamps: number;
  /** Moths round them. */
  readonly count: number;
  /** How plainly they show: 0 by day, in rain and under water, up to 1 in the dark. */
  readonly strength: number;
  /** Takes the lamps near the eye, nearest first; more than the set holds are left out. */
  set(lamps: readonly Lamp[]): void;
  update(strength: number, scale: number): void;
  dispose(): void;
}

export function createMoths(scene: THREE.Scene, time: { value: number }): Moths {
  const capacity = MOST_LAMPS * EACH;
  const positions = new Float32Array(capacity * 3);
  const knot = new Float32Array(capacity * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("knot", new THREE.BufferAttribute(knot, 3));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { time, scale: { value: 600 }, strength: { value: 0 } },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;
  scene.add(points);
  let lamps = 0; let count = 0; let shown = 0;

  return {
    get lamps() { return lamps; },
    get count() { return count; },
    get strength() { return shown; },
    set(list) {
      lamps = Math.min(list.length, MOST_LAMPS); count = 0;
      for (let index = 0; index < lamps; index += 1) {
        const lamp = list[index]!;
        for (let one = 0; one < EACH; one += 1) {
          const seed = Math.abs(Math.sin(lamp.x * 12.9898 + lamp.y * 4.1414 + lamp.z * 78.233 + one * 37.719) * 43758.5453) % 1;
          positions.set([lamp.x, lamp.y, lamp.z], count * 3);
          knot.set([seed * Math.PI * 2, 0.35 + 0.55 * ((seed * 7.13) % 1), (one % 2 === 0 ? 1 : -1) * (1.4 + 1.2 * ((seed * 3.71) % 1))], count * 3);
          count += 1;
        }
      }
      geometry.attributes["position"]!.needsUpdate = true;
      geometry.attributes["knot"]!.needsUpdate = true;
      geometry.setDrawRange(0, count);
    },
    update(strength, scale) {
      shown = count > 0 ? strength : 0;
      points.visible = shown > 0.01;
      if (!points.visible) return;
      material.uniforms["strength"]!.value = strength;
      material.uniforms["scale"]!.value = scale;
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}

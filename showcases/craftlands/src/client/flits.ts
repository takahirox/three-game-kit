import * as THREE from "three";

/**
 * Flits: small bright-winged things that keep to the flowers on a fair day. Scenery, as lampmoths are by night:
 * each is a point led a wandering round over its flower by the vertex shader, coming down to sit on it now and
 * then, and drawn on a 5 x 5 grid of pixels with its wings spread on one beat and folded on the next.
 */
const MOST = 40;

const VERTEX = /* glsl */ `
attribute vec4 knot;
uniform float time;
uniform float scale;
varying float vFade;
varying float vBeat;
varying float vHue;
void main() {
  // knot: a phase, how far this one strays, how fast it goes (signed: which way round), and which wings it wears.
  float t = time * abs(knot.z);
  // Now and then it comes down onto the flower and sits, its wings opening and closing slowly.
  float sit = smoothstep(0.55, 0.9, sin(t * 0.31 + knot.x * 5.0));
  float turn = sign(knot.z) * t * 0.8 + knot.x + 1.1 * sin(t * 0.47 + knot.x * 2.0);
  float wide = knot.y * (0.6 + 0.4 * sin(t * 0.37 + knot.x * 3.0)) * (1.0 - sit);
  float up = mix(0.7 + 0.4 * sin(t * 0.9 + knot.x * 4.0) + 0.1 * sin(time * 9.0 + knot.x), 0.1, sit);
  vec3 p = position + vec3(cos(turn) * wide, up, sin(turn) * wide);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = length(mv.xyz);
  gl_PointSize = clamp(0.22 * scale / dist, 3.0, 22.0);
  vFade = 1.0 - smoothstep(22.0, 30.0, dist);
  vBeat = step(0.0, sin(time * mix(15.0, 2.4, sit) + knot.x * 7.0));
  vHue = knot.w;
}`;

const FRAGMENT = /* glsl */ `
uniform float strength;
uniform float light;
varying float vFade;
varying float vBeat;
varying float vHue;
void main() {
  vec2 cell = floor(gl_PointCoord * 5.0);
  float out_ = abs(cell.x - 2.0);
  bool body = out_ < 0.5 && cell.y > 0.5 && cell.y < 4.5;
  // Spread: two broad wings, the lower corners cut away. Folded: a narrow pair held up over the back.
  bool wing = vBeat > 0.5 ? (out_ > 0.5 && cell.y < 3.5 && !(out_ > 1.5 && cell.y > 2.5)) : (out_ > 0.5 && out_ < 1.5 && cell.y < 2.5);
  if (!body && !wing) discard;
  vec3 tint = vHue < 0.5 ? vec3(0.98, 0.96, 0.86) : vHue < 1.5 ? vec3(0.98, 0.82, 0.28) : vHue < 2.5 ? vec3(0.46, 0.7, 0.96) : vec3(0.95, 0.5, 0.36);
  bool tip = wing && out_ > 1.5 && cell.y < 0.5;
  gl_FragColor = vec4((body ? vec3(0.2, 0.17, 0.15) : tip ? tint * 0.55 : tint) * light, strength * vFade);
}`;

export interface Bloom { readonly x: number; readonly y: number; readonly z: number }

export interface Flits {
  /** Flowers in the drawn set. */
  readonly flowers: number;
  /** Flits over them: not every flower has one. */
  readonly count: number;
  /** How plainly they show: 1 on a fair day, 0 by night, in rain and under water. */
  readonly strength: number;
  /** Takes the open flowers near the eye, nearest first; more than the set holds are left out. */
  set(flowers: readonly Bloom[]): void;
  update(strength: number, scale: number, light: number): void;
  dispose(): void;
}

/** Whether the flower at this spot keeps a flit: about three in five do, and always the same ones. */
export function keepsFlit(x: number, y: number, z: number): boolean {
  return seedOf(x, y, z) < 0.6;
}

function seedOf(x: number, y: number, z: number): number {
  return Math.abs(Math.sin(Math.floor(x) * 12.9898 + Math.floor(y) * 4.1414 + Math.floor(z) * 78.233) * 43758.5453) % 1;
}

export function createFlits(scene: THREE.Scene, time: { value: number }): Flits {
  const positions = new Float32Array(MOST * 3);
  const knot = new Float32Array(MOST * 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("knot", new THREE.BufferAttribute(knot, 4));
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
  let flowers = 0; let count = 0; let shown = 0;

  return {
    get flowers() { return flowers; },
    get count() { return count; },
    get strength() { return shown; },
    set(list) {
      flowers = list.length; count = 0;
      for (const bloom of list) {
        if (count >= MOST) break;
        if (!keepsFlit(bloom.x, bloom.y, bloom.z)) continue;
        const seed = seedOf(bloom.x, bloom.y, bloom.z) / 0.6;
        positions.set([bloom.x, bloom.y, bloom.z], count * 3);
        knot.set([seed * Math.PI * 2, 0.7 + 1.1 * ((seed * 7.13) % 1), (count % 2 === 0 ? 1 : -1) * (0.8 + 0.7 * ((seed * 3.71) % 1)), Math.floor(((seed * 11.3) % 1) * 4)], count * 4);
        count += 1;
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

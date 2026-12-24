/// <reference lib="dom" />
/**
 * GLSL for the Craftlands look: sun-lit voxel terrain, a gradient sky dome with sun, moon and stars,
 * a drifting painted cloud layer, and glinting water. Shading stays in gamma space throughout.
 */

/** Shared by terrain and clouds so fog always matches the sky behind it. */
/** The colours of a rainbow along a line of sight: a ring forty-two degrees round the point opposite the sun, red outermost. */
const RAINBOW = /* glsl */ `
vec3 rainbowAt(vec3 dir, vec3 sun) {
  float away = degrees(acos(clamp(dot(dir, -sun), -1.0, 1.0)));
  float band = (away - 39.2) / 3.6;
  if (band <= 0.0 || band >= 1.0) return vec3(0.0);
  float hue = (1.0 - band) * 0.76;
  vec3 spectrum = clamp(abs(fract(hue + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return spectrum * sin(band * 3.14159) * smoothstep(0.0, 0.14, dir.y);
}`;

const SKY_COMMON = /* glsl */ `
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 sunDir;
uniform vec3 glowColor;
uniform vec3 fogTint;
uniform float fogTintMix;
vec3 skyGradient(vec3 dir) {
  float up = clamp(dir.y, -1.0, 1.0);
  float t = pow(clamp(up * 1.15 + 0.08, 0.0, 1.0), 0.55);
  vec3 sky = mix(horizonColor, zenithColor, t);
  float toward = max(dot(dir, sunDir), 0.0);
  // A wide warm bloom around the sun, strongest along the horizon.
  sky += glowColor * (pow(toward, 6.0) * 0.55 + pow(toward, 48.0) * 0.5) * (1.0 - t * 0.6);
  return sky;
}`;

export const CHUNK_VERTEX = /* glsl */ `
attribute vec3 light;
attribute vec3 color;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vLight;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vWet;
uniform float time;
void main() {
  vUv = uv;
  vColor = color;
  // A face that looks into water arrives with 2 added to its shade (see the mesher).
  vWet = step(1.5, light.z);
  vLight = vec3(light.xy, light.z - 2.0 * vWet);
  vNormal = normal;
  vec3 p = position;
  // Flames arrive flagged with a colour over 1: their tips (light.z of 1) lick about, and they are lit by themselves.
  if (color.r > 1.5) {
    vec3 cell = floor((modelMatrix * vec4(position, 1.0)).xyz);
    float beat = time * 9.0 + cell.x * 1.7 + cell.z * 2.3;
    p.y += light.z * (sin(beat) * 0.07 + sin(beat * 2.3) * 0.05);
    p.x += light.z * sin(beat * 0.7) * 0.04;
    p.z += light.z * cos(beat * 0.9) * 0.04;
    vColor = vec3(1.0);
    vLight = vec3(light.x, 1.0, 1.0);
  }
  // A chunk's vertices are written from its own corner; the mesh's place in the world carries them the rest of the way.
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

/**
 * The shade the cloud sheet throws: the same drifting field the clouds are cut from (a little softer, an octave
 * coarser), read where the ray from a point toward the sun meets the sheet. 0 in the open sun, up to
 * `cloudShadow.x` under the thick of a cloud; `cloudShadow.y` is the field's edge, `cloudShadow.z` the sheet's height.
 */
const CLOUD_SHADOW = /* glsl */ `
uniform vec3 cloudShadow;
float cloudShadowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloudShadowNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudShadowHash(i), cloudShadowHash(i + vec2(1.0, 0.0)), u.x), mix(cloudShadowHash(i + vec2(0.0, 1.0)), cloudShadowHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float cloudShadowAt(vec3 world) {
  if (cloudShadow.x <= 0.001) return 0.0;
  vec2 at = world.xz + sunDir.xz * ((cloudShadow.z - world.y) / max(sunDir.y, 0.22));
  vec2 p = at * 0.0065 + vec2(time * 0.008, time * 0.002);
  float total = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 3; octave++) { total += cloudShadowNoise(p) * amplitude; p = p * 2.03 + vec2(17.0, 9.0); amplitude *= 0.5; }
  // The fourth octave the clouds themselves carry is taken at its mean.
  return smoothstep(cloudShadow.y - 0.05, cloudShadow.y + 0.09, total + 0.031) * cloudShadow.x;
}`;

export const CHUNK_FRAGMENT = /* glsl */ `
uniform sampler2D atlas;
uniform vec3 ambientColor;
uniform vec3 sunColor;
uniform vec3 torchColor;
uniform vec3 lightFloor;
uniform float fogNear;
uniform float fogFar;
uniform float fogDarken;
uniform float alphaTest;
uniform float liquid;
uniform float time;
uniform vec4 carried;
uniform vec4 burst;
uniform vec3 burstColor;
uniform sampler2D shadowMap;
uniform mat4 shadowMatrix;
uniform float shadowStrength;
uniform float shadowTexel;
${SKY_COMMON}
${CLOUD_SHADOW}
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vLight;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vWet;

float curve(float level) { return level * level * (0.55 + 0.45 * level); }

/**
 * The net of light the sun throws through moving water: two sets of wandering ripples, bright along the lines where
 * they cancel. 0 between the strands, 1 on them.
 */
float caustic(vec2 p) {
  vec2 a = p * 2.1 + vec2(time * 0.33, time * 0.21);
  vec2 b = p * 2.9 - vec2(time * 0.27, -time * 0.3);
  float wave = sin(a.x + 1.3 * sin(a.y * 1.1 + time * 0.45)) + sin(b.y + 1.2 * sin(b.x * 1.3 - time * 0.4));
  return pow(clamp(1.0 - abs(wave) * 0.62, 0.0, 1.0), 5.0);
}

/**
 * Sun visibility from the shadow map. The lookup position snaps to the 1/16-block texel grid of the
 * block art, so shadow edges fall on the same pixel grid as the textures instead of cutting across them.
 */
float sunVisibility(vec3 world, vec3 n) {
  if (shadowStrength <= 0.001) return 1.0;
  vec3 snapped = (floor((world + n * 0.03) * 16.0) + 0.5) / 16.0 + n * 0.05;
  vec3 p = (shadowMatrix * vec4(snapped, 1.0)).xyz;
  vec2 edge = abs(p.xy - 0.5);
  float outside = max(max(edge.x, edge.y) * 2.0, p.z);
  if (outside >= 1.0) return 1.0;
  float depth = p.z - 0.0016;
  float lit = step(depth, texture2D(shadowMap, p.xy + vec2(-0.6, -0.6) * shadowTexel).r)
            + step(depth, texture2D(shadowMap, p.xy + vec2(0.6, -0.6) * shadowTexel).r)
            + step(depth, texture2D(shadowMap, p.xy + vec2(-0.6, 0.6) * shadowTexel).r)
            + step(depth, texture2D(shadowMap, p.xy + vec2(0.6, 0.6) * shadowTexel).r);
  lit *= 0.25;
  // Shadows dissolve toward the rim of the map rather than ending on a hard line.
  lit = mix(lit, 1.0, smoothstep(0.8, 1.0, outside));
  return mix(1.0, lit, shadowStrength);
}

void main() {
  vec4 tex = texture2D(atlas, vUv);
  if (tex.a < alphaTest) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 view = toEye / max(dist, 0.0001);
  vec3 n = normalize(vNormal);
  // Atlas pixels flagged just below full alpha (soil under turf) ignore the biome tint.
  vec3 albedo = tex.rgb * (tex.a > 0.99 ? vColor : vec3(1.0));
  float alpha = tex.a;

  float sky = curve(vLight.x);
  // A light carried in the hand reaches as far as one set down would, falling off a level a block, and lights best what faces it.
  vec3 toLamp = carried.xyz - vWorld;
  float lampDistance = length(toLamp);
  float lamp = max(0.0, carried.w - lampDistance / 15.0) * (0.6 + 0.4 * clamp(dot(n, toLamp / max(lampDistance, 0.001)) + 0.35, 0.0, 1.0));
  float block = curve(max(vLight.y, lamp));
  // Hemisphere fill from the sky plus a directional term from the sun (or the moon at night).
  float hemi = 0.72 + 0.28 * n.y;
  float facing = max(dot(n, sunDir), 0.0);
  float visible = facing > 0.0 ? sunVisibility(vWorld, n) : 1.0;
  // Under a passing cloud about half the sun is taken away, and a little of the sky's fill with it.
  float clouded = cloudShadowAt(vWorld);
  visible *= 1.0 - 0.5 * clouded;
  vec3 skyLit = (ambientColor * hemi * (1.0 - 0.06 * clouded) + sunColor * facing * visible) * sky;
  if (vWet > 0.5) {
    // Under water the sun arrives as a moving net, drawn on the block art's own pixel grid.
    vec3 texel = (floor(vWorld * 16.0 + n * 0.5) + 0.5) / 16.0;
    // It reaches deeper than the sky's even light does (the level itself, not its curve), so a bed four or five blocks down still shimmers.
    // The water has taken the red out of it by then.
    skyLit += vec3(0.62, 0.95, 1.0) * dot(sunColor, vec3(0.5)) * caustic(texel.xz + texel.y * vec2(0.37, 0.29)) * 0.95 * vLight.x * visible * (0.3 + 0.7 * max(n.y, 0.0));
  }
  // Lamp light fills in where daylight is missing rather than stacking on top of it, and bright
  // surfaces roll off softly instead of clipping.
  vec3 lighting = skyLit + torchColor * block * (1.0 - 0.8 * clamp(dot(skyLit, vec3(0.3333)), 0.0, 1.0));
  if (burst.w > 0.002) {
    // A skyflare's burst washes what lies open to the sky under it in its own colour for a moment.
    vec3 toBurst = burst.xyz - vWorld;
    float away = length(toBurst);
    float near = max(0.0, 1.0 - away / 56.0);
    lighting += burstColor * burst.w * near * near * (0.3 + 0.7 * max(dot(n, toBurst / max(away, 0.001)), 0.0)) * vLight.x;
  }
  vec3 over = max(lighting - 0.82, 0.0);
  lighting = lighting - over + over / (1.0 + over * 2.2);
  lighting = max(lighting, lightFloor);

  if (liquid > 0.5) {
    // Water: two crossing ripple trains bend the surface normal for a sun glint and a sky-tinted sheen.
    vec2 p = vWorld.xz;
    float w1 = sin(p.x * 1.3 + p.y * 0.7 + time * 1.4);
    float w2 = sin(p.y * 1.9 - p.x * 0.5 - time * 1.1);
    // Far off, a ripple is smaller than a pixel: it is let die away rather than shimmer.
    float ripple = 1.0 - smoothstep(48.0, 150.0, dist);
    w1 *= ripple; w2 *= ripple;
    vec3 wn = normalize(vec3(w1 * 0.08 + w2 * 0.05, 1.0, w2 * 0.08 - w1 * 0.05));
    float flat_ = step(0.5, n.y);
    vec3 sn = mix(n, wn, flat_);
    float fresnel = pow(1.0 - max(dot(view, sn), 0.0), 3.0);
    vec3 reflected = skyGradient(reflect(-view, sn));
    albedo *= 0.92 + 0.08 * (w1 + w2);
    vec3 body = albedo * lighting;
    float glint = pow(max(dot(reflect(-view, sn), sunDir), 0.0), 140.0) * flat_;
    vec3 surface = mix(body, reflected * (0.35 + 0.65 * sky), fresnel * 0.75 * flat_) + sunColor * glint * 1.6 * sky * visible;
    gl_FragColor = vec4(surface, mix(alpha, 0.94, fresnel * flat_));
  } else {
    gl_FragColor = vec4(albedo * vLight.z * lighting, alpha);
  }

  float fog = smoothstep(fogNear, fogFar, dist);
  vec3 fogColor = mix(skyGradient(-view) * fogDarken, fogTint, fogTintMix);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fog);
}`;

export const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = clip.xyww;
}`;

export const SKY_FRAGMENT = /* glsl */ `
uniform vec3 moonDir;
uniform vec3 sunPos;
uniform vec3 sunDisc;
uniform float starOpacity;
uniform float skyDarken;
uniform float time;
uniform float rainbow;
${RAINBOW}
uniform float aurora;
${SKY_COMMON}
varying vec3 vDir;

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

void main() {
  vec3 dir = normalize(vDir);
  vec3 color = skyGradient(dir);

  // Stars: one candidate per cell of a cube-mapped grid, twinkling slowly.
  if (starOpacity > 0.01) {
    vec3 cell = floor(dir * 90.0);
    float pick = hash(cell);
    vec3 centre = (cell + 0.5 + (vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1)) - 0.5) * 0.6) / 90.0;
    float spark = smoothstep(0.0075, 0.0015, length(dir - normalize(centre)));
    float twinkle = 0.65 + 0.35 * sin(time * (0.8 + pick * 3.0) + pick * 40.0);
    vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.7), hash(cell + 9.1));
    color += tint * spark * step(0.9, pick) * twinkle * starOpacity * smoothstep(-0.05, 0.25, dir.y);
  }

  // A rainbow: a ring forty-two degrees round the point opposite the sun, red outermost, while the air is still wet.
  if (rainbow > 0.01) color += rainbowAt(dir, sunPos) * rainbow * 0.4;

  // The aurora: two folded curtains over the Frostfield's night, each sharp along its foot and fading upward, rayed and slowly swaying.
  if (aurora > 0.01 && dir.y > 0.02) {
    vec2 p = dir.xz / (dir.y + 0.3);
    float sway = sin(p.x * 0.8 + time * 0.05) * 0.7 + sin(p.x * 2.1 - time * 0.08 + 1.7) * 0.3;
    // Signed height above each curtain's foot, measured toward the zenith.
    float s1 = (p.y + 1.45 + sway * 0.5);
    float s2 = (p.y + 0.35 - sway * 0.4 + sin(p.x * 0.5 + 2.0) * 0.45);
    float c1 = s1 > 0.0 ? exp(-s1 * 1.7) : exp(s1 * 10.0);
    float c2 = s2 > 0.0 ? exp(-s2 * 2.3) : exp(s2 * 10.0);
    float rays = 0.5 + 0.5 * sin(p.x * 9.0 + sin(p.x * 2.3 + time * 0.2) * 2.5 + time * 0.35);
    rays *= rays;
    float glow = (c1 + c2 * 0.7) * (0.3 + 0.7 * rays);
    // Green at the foot, turning violet as it climbs.
    vec3 hue = mix(vec3(0.22, 1.0, 0.52), vec3(0.6, 0.34, 1.0), clamp(max(s1, s2 * 0.8) * 0.75, 0.0, 1.0));
    color += hue * glow * aurora * 0.6 * smoothstep(0.02, 0.2, dir.y);
  }

  // A shooting star, now and then: a short bright stroke that is gone within a second.
  if (starOpacity > 0.3) {
    float span = 11.0;
    float slot = floor(time / span);
    float pick = hash(vec3(slot, 3.0, 7.0));
    float age = (time - slot * span) / 0.9;
    if (pick < 0.45 && age < 1.0) {
      vec3 from = normalize(vec3(hash(vec3(slot, 1.0, 2.0)) - 0.5, 0.35 + hash(vec3(slot, 5.0, 1.0)) * 0.5, hash(vec3(slot, 2.0, 9.0)) - 0.5));
      vec3 along = normalize(cross(from, vec3(hash(vec3(slot, 8.0, 3.0)) - 0.5, -1.0, hash(vec3(slot, 4.0, 6.0)) - 0.5)));
      float streak = 0.0;
      for (int k = 0; k < 6; k += 1) {
        float back = float(k) * 0.012;
        vec3 at = normalize(from + along * (age * 0.28 - back));
        streak += smoothstep(0.0045, 0.0008, length(dir - at)) * (1.0 - float(k) / 6.0);
      }
      color += vec3(1.0, 0.96, 0.85) * streak * starOpacity * sin(age * 3.14159) * smoothstep(0.0, 0.15, dir.y);
    }
  }

  // Sun: a soft-edged disc inside a tight corona.
  float toSun = dot(dir, sunPos);
  color = mix(color, sunDisc, smoothstep(0.9988, 0.9993, toSun) * step(0.001, sunDisc.r));
  color += sunDisc * pow(max(toSun, 0.0), 900.0) * 0.5;

  // Moon: a pale disc with a crescent shadow biting into it.
  float toMoon = dot(dir, moonDir);
  float moon = smoothstep(0.99935, 0.9996, toMoon);
  vec3 side = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)));
  float bite = smoothstep(0.99925, 0.9996, dot(dir, normalize(moonDir + side * 0.016 + vec3(0.0, 0.006, 0.0))));
  // A set moon is not drawn: over the Gloam there is no ground under the horizon to hide it.
  float risen = smoothstep(-0.12, 0.02, moonDir.y);
  color = mix(color, vec3(0.93, 0.95, 1.0), moon * (1.0 - bite * 0.92) * starOpacity * risen);
  color += vec3(0.5, 0.6, 0.85) * pow(max(toMoon, 0.0), 300.0) * 0.12 * starOpacity * risen;

  gl_FragColor = vec4(mix(color * skyDarken, fogTint, fogTintMix), 1.0);
}`;

export const CLOUD_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const CLOUD_FRAGMENT = /* glsl */ `
uniform float time;
uniform float coverage;
uniform float opacity;
uniform float rainbow;
uniform vec3 sunPos;
${RAINBOW}
uniform vec3 cloudLight;
uniform vec3 cloudShade;
uniform float fade;
${SKY_COMMON}
varying vec3 vWorld;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float total = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 4; octave++) { total += noise(p) * amplitude; p = p * 2.03 + vec2(17.0, 9.0); amplitude *= 0.5; }
  return total;
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye.xz);
  vec2 p = vWorld.xz * 0.0065 + vec2(time * 0.008, time * 0.002);
  float field = fbm(p) + fbm(p * 3.1 + 40.0) * 0.18;
  float edge = 1.0 - coverage;
  float body = smoothstep(edge - 0.02, edge + 0.05, field);
  if (body < 0.01) discard;
  // Three flat tones give the layer a painted look: shaded base, body, lit crown.
  float crown = smoothstep(edge + 0.1, edge + 0.14, field);
  float mid = smoothstep(edge + 0.03, edge + 0.06, field);
  vec3 color = mix(cloudShade, cloudLight, mid * 0.6 + crown * 0.4);
  vec3 view = normalize(toEye);
  color += glowColor * pow(max(dot(-view, sunDir), 0.0), 8.0) * 0.35;
  // The bow stands in the wet air this side of the clouds, so it is laid over them as it is over the sky.
  if (rainbow > 0.01) color += rainbowAt(-view, sunPos) * rainbow * 0.3;
  float far = smoothstep(fade * 0.45, fade, dist);
  color = mix(color, skyGradient(-view), far);
  gl_FragColor = vec4(color, body * opacity * (1.0 - far));
}`;

/**
 * Rain and snow: a fixed pool of streaks whose positions repeat through space, so the shower stays put
 * in the world while the eye walks through it. A small height map around the eye stops drops at roofs,
 * crowns and cave ceilings, and says which columns snow or stay dry.
 */
/**
 * The Gloam's motes: a box of points that rides with the eye. Each point's place is its seed plus a slow rise and
 * sway, wrapped into the box, so the cloud never runs out however far the wayfarer walks. `eyeWrapped` is the eye
 * already folded into the box (done in doubles on the CPU, since the Gloam lies a long way from the origin).
 */
export const MOTE_VERTEX = /* glsl */ `
attribute vec3 seed;
uniform float time;
uniform vec3 eyeWrapped;
uniform float scale;
uniform float rise;
uniform float blink;
uniform float strength;
varying float vAlpha;
const vec3 BOX = vec3(36.0, 26.0, 36.0);
void main() {
  vec3 p = seed * BOX;
  p.y += time * (0.18 + seed.x * 0.3) * rise + sin(time * 0.4 + seed.y * 31.0) * (1.0 - rise) * 0.8;
  p.x += sin(time * 0.31 + seed.z * 40.0) * 0.9;
  p.z += cos(time * 0.23 + seed.x * 40.0) * 0.9;
  p = mod(p - eyeWrapped, BOX) - BOX * 0.5;
  vec3 view = mat3(viewMatrix) * p;
  gl_Position = projectionMatrix * vec4(view, 1.0);
  float twinkle = sin(time * (0.9 + seed.y) + seed.y * 50.0);
  // Fading toward the walls of the box hides the wrap.
  float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(p.x) / (BOX.x * 0.5), max(abs(p.y) / (BOX.y * 0.5), abs(p.z) / (BOX.z * 0.5))));
  // Motes shimmer; fireflies are dark most of the time and then, for a moment, not.
  float flare = pow(max(0.0, sin(time * (1.1 + seed.y * 1.4) + seed.x * 50.0)), 3.0);
  vAlpha = mix(0.45 + 0.55 * twinkle * twinkle, flare, blink) * strength * edge * smoothstep(0.6, 2.5, -view.z);
  gl_PointSize = clamp(scale * (0.1 + seed.z * 0.1) / max(0.5, -view.z), 2.0, 14.0);
}`;

export const MOTE_FRAGMENT = /* glsl */ `
varying float vAlpha;
uniform vec3 tint;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float glow = 1.0 - smoothstep(0.05, 0.5, d);
  gl_FragColor = vec4(tint * glow * vAlpha, 1.0);
}`;

/** The long view: flat-coloured cells of far land and sea, lit and fogged as the near chunks are, and cut away wherever a real chunk stands. */
export const FAR_VERTEX = /* glsl */ `
attribute vec4 tint;
varying vec3 vColor;
varying float vWater;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vColor = tint.rgb;
  vWater = tint.a;
  vNormal = normal;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const FAR_FRAGMENT = /* glsl */ `
uniform vec3 ambientColor;
uniform vec3 sunColor;
uniform vec3 lightFloor;
uniform float fogNear;
uniform float fogFar;
uniform float fogDarken;
uniform float time;
uniform sampler2D cover;
uniform vec2 coverOrigin;
${SKY_COMMON}
${CLOUD_SHADOW}
varying vec3 vColor;
varying float vWater;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNormal);
  // Where a real chunk is drawn, the picture of it gives way. A wall belongs to the cell behind it.
  vec2 chunk = floor((vWorld.xz - n.xz * 0.02) / 16.0) - coverOrigin;
  if (chunk.x >= 0.0 && chunk.y >= 0.0 && chunk.x < 64.0 && chunk.y < 64.0 && texture2D(cover, (chunk + 0.5) / 64.0).r > 0.5) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 view = toEye / max(dist, 0.0001);
  float hemi = 0.72 + 0.28 * n.y;
  float facing = max(dot(n, sunDir), 0.0);
  float clouded = cloudShadowAt(vWorld);
  vec3 lighting = ambientColor * hemi * (1.0 - 0.06 * clouded) + sunColor * facing * (1.0 - 0.5 * clouded);
  vec3 over = max(lighting - 0.82, 0.0);
  lighting = lighting - over + over / (1.0 + over * 2.2);
  lighting = max(lighting, lightFloor);
  vec3 color = vColor * lighting;
  if (vWater > 0.5) {
    // The sea, as the near water is drawn: ripples, a sheen of sky, a glint of sun; what would show through it is taken as its own deeper shade.
    vec2 p = vWorld.xz;
    float w1 = sin(p.x * 1.3 + p.y * 0.7 + time * 1.4);
    float w2 = sin(p.y * 1.9 - p.x * 0.5 - time * 1.1);
    // Far off, a ripple is smaller than a pixel: it is let die away rather than shimmer.
    float ripple = 1.0 - smoothstep(48.0, 150.0, dist);
    w1 *= ripple; w2 *= ripple;
    vec3 sn = normalize(vec3(w1 * 0.08 + w2 * 0.05, 1.0, w2 * 0.08 - w1 * 0.05));
    float fresnel = pow(1.0 - max(dot(view, sn), 0.0), 3.0);
    vec3 reflected = skyGradient(reflect(-view, sn));
    vec3 body = vColor * (0.92 + 0.08 * (w1 + w2)) * lighting;
    float glint = pow(max(dot(reflect(-view, sn), sunDir), 0.0), 140.0);
    vec3 surface = mix(body, reflected, fresnel * 0.75) + sunColor * glint * 1.6 * (1.0 - clouded);
    // Measured against the near sea at the same angle and hour, which is drawn glass-like over a dark bed.
    color = mix(body * 0.3, surface, mix(0.69, 0.94, fresnel));
  } else if (vWater > 0.3) {
    // Things that give their own light — a glowbough's crown, a lodestar — are not left to the dusk.
    color = max(color, vColor * 0.9);
  }
  float fog = smoothstep(fogNear, fogFar, dist);
  vec3 fogColor = mix(skyGradient(-view) * fogDarken, fogTint, fogTintMix);
  gl_FragColor = vec4(mix(color, fogColor, fog), 1.0);
}`;

/** Halos: a soft additive glow round each small light, facing the eye and drawn a little nearer than the light itself. */
export const HALO_VERTEX = /* glsl */ `
attribute vec2 corner;
attribute vec3 tint;
attribute vec4 halo;
uniform float time;
uniform float day;
uniform float fogNear;
uniform float fogFar;
uniform float strength;
#ifdef FAR_GLOW
uniform sampler2D cover;
uniform vec2 coverOrigin;
#endif
varying vec2 vCorner;
varying vec3 vTint;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  float distance = length(view.xyz);
  // Drawn nearer than the light, so the wall or post it sits on does not cut the glow in half.
  view.xyz -= view.xyz / max(distance, 0.001) * min(0.8, distance * 0.5);
  float flicker = 1.0 + halo.z * (sin(time * 11.0 + position.x * 7.0 + position.z * 3.0) * 0.6 + sin(time * 23.0 + position.z * 5.0) * 0.4);
  view.xy += corner * halo.x * (0.94 + 0.06 * flicker);
  gl_Position = projectionMatrix * view;
  vCorner = corner;
  // A light under the open sky shows no glow by day; one in a cave or at night does.
  float dark = 1.0 - halo.y * day;
  float near = smoothstep(0.5, 2.2, distance);
  float far = 1.0 - smoothstep(fogNear * 0.75, fogFar * 0.95, distance);
  vTint = tint * (halo.w * strength * flicker * dark * dark * near * far);
#ifdef FAR_GLOW
  // A light in the long view gives way, like the land it stands on, where its real chunk is drawn.
  vec2 chunk = floor((modelMatrix * vec4(position, 1.0)).xz / 16.0) - coverOrigin;
  if (chunk.x >= 0.0 && chunk.y >= 0.0 && chunk.x < 64.0 && chunk.y < 64.0 && texture2D(cover, (chunk + 0.5) / 64.0).r > 0.5) vTint = vec3(0.0);
#endif
}`;

export const HALO_FRAGMENT = /* glsl */ `
varying vec2 vCorner;
varying vec3 vTint;
void main() {
  float d = length(vCorner);
  if (d >= 1.0) discard;
  float soft = 1.0 - d;
  float glow = soft * soft * 0.55 + pow(soft, 6.0) * 0.6;
  gl_FragColor = vec4(vTint * glow, 1.0);
}`;

export const PRECIPITATION_VERTEX = /* glsl */ `
attribute vec3 seed;
attribute vec2 corner;
uniform vec3 eye;
uniform float time;
uniform float amount;
uniform sampler2D heights;
uniform vec2 heightOrigin;
varying float vAlpha;
varying float vSnow;
varying vec2 vCorner;
const vec3 SIZE = vec3(32.0, 24.0, 32.0);
void main() {
  vec3 cell = seed * SIZE;
  vec2 xz = cell.xz + floor((eye.xz - cell.xz) / SIZE.xz + 0.5) * SIZE.xz;
  vec4 info = texture2D(heights, (floor(xz) - heightOrigin + 0.5) / 64.0);
  float snow = step(0.5, info.g);
  float speed = mix(15.0 + seed.y * 6.0, 1.2 + seed.y * 0.9, snow);
  float y = cell.y - time * speed;
  y += floor((eye.y - y) / SIZE.y + 0.5) * SIZE.y;
  vec3 p = vec3(xz.x, y, xz.y);
  if (snow > 0.5) p.xz += vec2(sin(time * 1.3 + seed.x * 40.0), cos(time * 1.1 + seed.z * 40.0)) * 0.25;
  vec3 toEye = eye - p;
  float dist = length(toEye);
  vec3 right = normalize(vec3(toEye.z, 0.0001, -toEye.x));
  vec3 up = normalize(cross(toEye, right));
  vec3 offset = snow > 0.5
    ? (right * corner.x + up * (corner.y - 0.5)) * 0.085
    : right * corner.x * 0.04 + vec3(0.07, 1.0, 0.03) * corner.y * (0.8 + seed.y * 0.5);
  float alive = step(fract(seed.x * 37.0 + seed.z * 91.0), amount) * step(info.r * 255.0 + 1.0, y) * (1.0 - step(0.5, info.b));
  vAlpha = alive * smoothstep(16.0, 10.0, dist) * smoothstep(0.4, 1.4, dist);
  vSnow = snow;
  vCorner = corner;
  gl_Position = alive < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + offset, 1.0);
}`;

export const PRECIPITATION_FRAGMENT = /* glsl */ `
uniform float brightness;
varying float vAlpha;
varying float vSnow;
varying vec2 vCorner;
void main() {
  float alpha = vAlpha * mix(0.62 * (1.0 - abs(vCorner.x) * 1.5) * (0.4 + 0.6 * vCorner.y), 0.92, vSnow);
  if (alpha < 0.01) discard;
  vec3 color = mix(vec3(0.72, 0.81, 0.95), vec3(0.95, 0.97, 1.0), vSnow) * brightness;
  gl_FragColor = vec4(color, alpha);
}`;

/** Atlas-textured material for the held block, dropped items and other small props: tint × brightness, alpha-tested. */
export const PROP_VERTEX = /* glsl */ `
attribute vec3 color;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const PROP_FRAGMENT = /* glsl */ `
uniform sampler2D atlas;
uniform vec3 brightness;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec4 tex = texture2D(atlas, vUv);
  if (tex.a < 0.5) discard;
  float shade = max(max(vColor.r, vColor.g), vColor.b);
  vec3 tint = tex.a > 0.99 ? vColor : vec3(shade);
  gl_FragColor = vec4(tex.rgb * tint * brightness, 1.0);
}`;

/** Depth-only pass for the sun's shadow map; leaves and other cut-out texels let light through. */
export const SHADOW_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const SHADOW_FRAGMENT = /* glsl */ `
uniform sampler2D atlas;
varying vec2 vUv;
void main() {
  if (texture2D(atlas, vUv).a < 0.5) discard;
  gl_FragColor = vec4(1.0);
}`;

// Szitáló eső (spec 29): 3000 csepp-csík egyetlen LineSegments rajzolásban; a mozgás a vertex
// shaderben fut (idő + kamera körüli tekercselés), a CPU képkockánként csak uniformokat ír.
import * as THREE from 'three';
import { AssetCache } from '../engine/AssetCache';
import { sessionQuality } from '../engine/quality';

export const RAIN_DROPS = 3000;
const BOX = 36;
const HEIGHT = 18;

/** Per-frame rain state shared by the cached material. */
export const RAIN_UNIFORMS = {
  uTime: { value: 0 },
  uCenter: { value: new THREE.Vector3() },
  uOpacity: { value: 0 }
};

function rainGeometry(): THREE.BufferGeometry {
  const offsets = new Float32Array(RAIN_DROPS * 2 * 3);
  const ends = new Float32Array(RAIN_DROPS * 2);
  let seed = 7;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < RAIN_DROPS; i++) {
    const x = rand() * BOX;
    const y = rand() * HEIGHT;
    const z = rand() * BOX;
    for (let e = 0; e < 2; e++) {
      offsets.set([x, y, z], (i * 2 + e) * 3);
      ends[i * 2 + e] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
  // drops wrap around the camera in the shader; the static bounds would cull them wrongly
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

const VERTEX = /* glsl */ `
uniform float uTime;
uniform vec3 uCenter;
attribute float aEnd;
void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * 9.0, ${HEIGHT.toFixed(1)}) - aEnd * 0.42;
  p.x = mod(p.x - uCenter.x + aEnd * 0.06, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uCenter.x;
  p.z = mod(p.z - uCenter.z, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uCenter.z;
  p.y += uCenter.y - 4.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uOpacity;
void main() { gl_FragColor = vec4(0.72, 0.78, 0.86, uOpacity); }`;

// city life on (medium+): wind-slanted streaks whose tail fades out, so they read as falling drops
const LIFE_VERTEX = VERTEX.replace('attribute float aEnd;', 'attribute float aEnd;\nvarying float vEnd;')
  .replace('aEnd * 0.42', 'aEnd * 0.62').replace('aEnd * 0.06', 'aEnd * 0.16')
  .replace('gl_Position', 'vEnd = aEnd;\n  gl_Position');
const LIFE_FRAGMENT = /* glsl */ `
uniform float uOpacity;
varying float vEnd;
void main() { gl_FragColor = vec4(0.78, 0.83, 0.9, uOpacity * mix(1.25, 0.1, vEnd)); }`;

export class WeatherFx {
  readonly root: THREE.LineSegments;

  constructor() {
    const cache = AssetCache.get();
    const geometry = cache.geometry('rain.drops', rainGeometry);
    const life = sessionQuality().life !== 'off';
    const material = cache.material(life ? 'rain.drops.life' : 'rain.drops', () => new THREE.ShaderMaterial({
      uniforms: RAIN_UNIFORMS,
      vertexShader: life ? LIFE_VERTEX : VERTEX,
      fragmentShader: life ? LIFE_FRAGMENT : FRAGMENT,
      transparent: true,
      depthWrite: false
    }));
    this.root = new THREE.LineSegments(geometry, material);
    this.root.name = 'rain';
    this.root.frustumCulled = false;
    this.root.visible = false;
    this.root.renderOrder = 5;
  }

  /** `amount` 0..1 fades the drizzle in / out. */
  update(timeSec: number, camera: THREE.Vector3, amount: number): void {
    RAIN_UNIFORMS.uTime.value = timeSec;
    RAIN_UNIFORMS.uCenter.value.copy(camera);
    RAIN_UNIFORMS.uOpacity.value = 0.42 * amount;
    this.root.visible = amount > 0.01;
  }

  dispose(): void {
    this.root.removeFromParent();
    RAIN_UNIFORMS.uOpacity.value = 0;
  }
}

// --- City life weather (medium+): splash rings, snowflakes and smog motes in one Points draw ---

/** Per level: splash rings, snowflakes, smog motes. */
export const WEATHER_PARTICLES = { lite: [200, 1500, 600], full: [500, 4000, 1500] } as const;
const FLAKE_BOX = 30;
const FLAKE_HEIGHT = 14;
const SPLASH_BOX = 22;
/** Snow cover builds up over ~3 min of snowfall and melts in ~1.5 min. */
const SNOW_IN_S = 180;
const SNOW_OUT_S = 90;

export const PARTICLE_UNIFORMS = {
  uTime: { value: 0 },
  uCenter: { value: new THREE.Vector3() },
  uGround: { value: 0 },
  /** x rain (splashes), y snow, z smog, each 0..1. */
  uAmount: { value: new THREE.Vector3() },
  /** Pixels per world unit at distance 1 (drawing-buffer height / 2 / tan(fov / 2)). */
  uScale: { value: 600 }
};

function particleGeometry(counts: readonly number[]): THREE.BufferGeometry {
  const total = counts.reduce((a, b) => a + b, 0);
  const pos = new Float32Array(total * 3);
  const kind = new Float32Array(total);
  const seed = new Float32Array(total);
  let s = 11;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  let i = 0;
  counts.forEach((n, k) => {
    for (let j = 0; j < n; j++, i++) {
      pos.set([rand() * FLAKE_BOX, rand() * FLAKE_HEIGHT, rand() * FLAKE_BOX], i * 3);
      kind[i] = k;
      seed[i] = rand();
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

const wrap = (v: string, box: number): string => `${v} = mod(${v} - uCenter.${v.slice(-1)}, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)} + uCenter.${v.slice(-1)};`;

const PARTICLE_VERTEX = /* glsl */ `
uniform float uTime;
uniform vec3 uCenter;
uniform float uGround;
uniform vec3 uAmount;
uniform float uScale;
attribute float aKind;
attribute float aSeed;
varying float vKind;
varying float vAlpha;
varying float vSquash;
void main() {
  float amount = aKind < 0.5 ? uAmount.x : aKind < 1.5 ? uAmount.y : uAmount.z;
  vKind = aKind;
  if (amount < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  vec3 p = position;
  float size;
  if (aKind < 0.5) {
    // a ring that grows and fades where a drop lands, re-scattered every cycle
    float c = uTime * 1.7 + aSeed * 7.0;
    float t = fract(c);
    vec2 j = fract(sin(vec2(floor(c) * 12.9898 + aSeed * 78.233, floor(c) * 39.346 + aSeed * 11.135)) * 43758.5453);
    p = vec3(uCenter.x + (j.x - 0.5) * ${SPLASH_BOX.toFixed(1)}, uGround + 0.06, uCenter.z + (j.y - 0.5) * ${SPLASH_BOX.toFixed(1)});
    size = 0.05 + 0.16 * t;
    vAlpha = (1.0 - t) * amount * 0.5;
  } else if (aKind < 1.5) {
    p.y = mod(p.y - uTime * (0.8 + aSeed * 0.6), ${FLAKE_HEIGHT.toFixed(1)});
    p.x += sin(uTime * 0.9 + aSeed * 40.0) * 0.5;
    p.z += cos(uTime * 0.7 + aSeed * 30.0) * 0.5;
    ${wrap('p.x', FLAKE_BOX)}
    ${wrap('p.z', FLAKE_BOX)}
    p.y += uCenter.y - 5.0;
    size = 0.05 + aSeed * 0.04;
    vAlpha = 0.95 * amount;
  } else {
    p += vec3(sin(uTime * 0.13 + aSeed * 20.0), sin(uTime * 0.07 + aSeed * 9.0) * 0.4, cos(uTime * 0.11 + aSeed * 13.0)) * 1.5;
    ${wrap('p.x', FLAKE_BOX)}
    ${wrap('p.z', FLAKE_BOX)}
    p.y = uCenter.y - 3.0 + p.y * 0.6;
    size = 0.06 + aSeed * 0.04;
    vAlpha = 0.55 * amount;
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, size * uScale / max(0.1, -mv.z));
  // a flake right at the lens stays a speck instead of a blob
  if (aKind > 0.5) gl_PointSize = min(gl_PointSize, max(2.0, uScale * 0.014));
  // a ring on the ground is seen flattened at a grazing angle
  vSquash = clamp(abs(normalize(cameraPosition - p).y), 0.18, 1.0);
}`;

const PARTICLE_FRAGMENT = /* glsl */ `
varying float vKind;
varying float vAlpha;
varying float vSquash;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  if (vKind < 0.5) {
    c.y /= vSquash;
    float r = length(c);
    float a = 1.0 - smoothstep(0.0, 0.22, abs(r - 0.72));
    if (a <= 0.0) discard;
    gl_FragColor = vec4(0.8, 0.85, 0.92, a * vAlpha);
    return;
  }
  float r = length(c);
  if (r > 1.0) discard;
  vec3 col = vKind < 1.5 ? vec3(0.96, 0.97, 1.0) : vec3(0.58, 0.53, 0.44);
  gl_FragColor = vec4(col, (1.0 - smoothstep(0.35, 1.0, r)) * vAlpha);
}`;

/** Weather hooks of lane B's ground / roof materials (WORLD_UNIFORMS.uRainIntensity / uSnowCover). */
export interface WeatherHooks {
  uRainIntensity?: { value: number };
  uSnowCover?: { value: number };
}

/** Splash rings (drizzle), snowflakes and smog motes around the camera; drives the rain / snow hooks. */
export class WeatherParticles {
  readonly points: THREE.Points;
  readonly #hooks: WeatherHooks;
  #snowCover = 0;

  constructor(level: 'lite' | 'full', hooks: WeatherHooks) {
    this.#hooks = hooks;
    const cache = AssetCache.get();
    const geometry = cache.geometry(`weather.particles.${level}`, () => particleGeometry(WEATHER_PARTICLES[level]));
    const material = cache.material('weather.particles', () => new THREE.ShaderMaterial({
      uniforms: PARTICLE_UNIFORMS,
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthWrite: false
    }));
    this.points = new THREE.Points(geometry, material);
    this.points.name = 'life.weather';
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 5;
    const size = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 75;
      PARTICLE_UNIFORMS.uScale.value = renderer.getDrawingBufferSize(size).y / 2 / Math.tan((fov * Math.PI) / 360);
    };
  }

  get snowCover(): number {
    return this.#snowCover;
  }

  /** `rain` / `snow` / `smog` 0..1 from the weather fade; `ground` = terrain height under the camera. */
  update(timeSec: number, dt: number, camera: THREE.Vector3, ground: number, rain: number, snow: number, smog: number): void {
    PARTICLE_UNIFORMS.uTime.value = timeSec;
    PARTICLE_UNIFORMS.uCenter.value.copy(camera);
    PARTICLE_UNIFORMS.uGround.value = ground;
    PARTICLE_UNIFORMS.uAmount.value.set(rain, snow, smog);
    this.points.visible = rain > 0.01 || snow > 0.01 || smog > 0.01;
    this.#snowCover = snow > 0.5 ? Math.min(1, this.#snowCover + dt / SNOW_IN_S) : Math.max(0, this.#snowCover - dt / SNOW_OUT_S);
    if (this.#hooks.uRainIntensity) this.#hooks.uRainIntensity.value = rain;
    if (this.#hooks.uSnowCover) this.#hooks.uSnowCover.value = this.#snowCover;
  }

  dispose(): void {
    this.points.removeFromParent();
    PARTICLE_UNIFORMS.uAmount.value.set(0, 0, 0);
    if (this.#hooks.uRainIntensity) this.#hooks.uRainIntensity.value = 0;
    if (this.#hooks.uSnowCover) this.#hooks.uSnowCover.value = 0;
  }
}

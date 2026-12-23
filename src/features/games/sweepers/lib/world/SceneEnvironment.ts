// Égbolt, köd és fények: egyetlen árnyékot vető nap (2048² árnyéktérkép), amely követi a játékost.
// Phase B: a napszak (spec 28) a nap/hold színét, irányát, a félgömb- és szórt fényt hajtja; az időjárás
// (spec 29) a ködöt: szmog ≈ 30 m látótáv, szitálás párás távol-köd.
// Közepes minőségtől égbolt-kupola + belőle generált környezeti térkép (PMREM) adja a szórt fényt.
import * as THREE from 'three';
import type { LightingState } from './dayNight';
import type { WeatherKind } from '../../worldTypes';
import { sessionQuality } from '../engine/quality';
import { skyDome, skyMaterial } from './SkyDome';

/** Sun shadow map size on low / medium / high (spec 7); ultra uses its preset. */
export const SHADOW_MAP_SIZE = 2048;
const SHADOW_EXTENT = 60;
const SUN_DISTANCE = 120;

/** Fog per weather (metres) and its tint; smog keeps the view to about 30 m. */
export const WEATHER_FOG: Readonly<Record<WeatherKind, { near: number; far: number; tint: number; tintAmount: number }>> = {
  clear: { near: 120, far: 520, tint: 0x9fb4c9, tintAmount: 0 },
  smog: { near: 2, far: 32, tint: 0x8d8a76, tintAmount: 0.85 },
  drizzle: { near: 25, far: 200, tint: 0x7d8894, tintAmount: 0.6 },
  snow: { near: 30, far: 240, tint: 0xc9d2dc, tintAmount: 0.55 }
};

export interface WeatherBlend {
  readonly from: WeatherKind;
  readonly to: WeatherKind;
  /** 0 = `from`, 1 = `to`. */
  readonly t: number;
}

/** The fade after a `miskolc:weather` change to `kind`, continuing from `current` without a pop. */
export function nextWeatherBlend(current: WeatherBlend, kind: WeatherKind): WeatherBlend {
  // reversal mid-fade: run the same fade backwards from where it is
  if (kind === current.from && current.t < 1) return { from: current.to, to: current.from, t: 1 - current.t };
  if (kind === current.to) return current;
  // a third kind mid-fade (the server always passes through clear, so this is rare): start from the dominant one
  return { from: current.t >= 0.5 ? current.to : current.from, to: kind, t: 0 };
}

/** Cloud deck per weather: scattered cumulus, overcast drizzle, hazy brown-grey smog. */
export const WEATHER_SKY: Readonly<Record<WeatherKind, { cover: number; tint: number }>> = {
  clear: { cover: 0.4, tint: 0xffffff },
  smog: { cover: 0.72, tint: 0xb3a58c },
  drizzle: { cover: 0.97, tint: 0xa3abb5 },
  snow: { cover: 0.92, tint: 0xccd3db }
};

const fogFrom = new THREE.Color();
const fogTo = new THREE.Color();

export function fogFor(blend: WeatherBlend): { near: number; far: number; tint: number; tintAmount: number } {
  const a = WEATHER_FOG[blend.from];
  const b = WEATHER_FOG[blend.to];
  const t = Math.min(1, Math.max(0, blend.t));
  const color = fogFrom.setHex(a.tint).lerp(fogTo.setHex(b.tint), t);
  return {
    near: a.near + (b.near - a.near) * t,
    far: a.far + (b.far - a.far) * t,
    tint: color.getHex(),
    tintAmount: a.tintAmount + (b.tintAmount - a.tintAmount) * t
  };
}

/** What the environment map was generated from: sun direction, sky colours (linear rgb ×3), weather tint. */
export interface EnvKey {
  readonly sun: readonly [number, number, number];
  readonly colors: readonly number[];
  readonly weather: number;
}

const ENV_MIN_INTERVAL_MS = 1000;
const ENV_SUN_COS = Math.cos((2 * Math.PI) / 180);
/** By day, with the environment map on, the IBL replaces most of the hemisphere fill and all of the ambient. */
const ENV_HEMI_SCALE = 0.4;
const ENV_GAIN = 1;

/** True when the sky moved enough since `prev` to regenerate the map (sun > 2°, colour > 0.02, weather > 0.05). */
export function envStale(prev: EnvKey | null, next: EnvKey): boolean {
  if (!prev) return true;
  const [ax, ay, az] = prev.sun;
  const [bx, by, bz] = next.sun;
  if (ax * bx + ay * by + az * bz < ENV_SUN_COS) return true;
  if (next.colors.some((c, i) => Math.abs(c - (prev.colors[i] ?? 0)) > 0.02)) return true;
  return Math.abs(next.weather - prev.weather) > 0.05;
}

interface Sky {
  readonly material: ReturnType<typeof skyMaterial>;
  readonly dome: THREE.Mesh;
  readonly envScene: THREE.Scene;
  readonly cubeTarget: THREE.WebGLCubeRenderTarget;
  readonly cubeCamera: THREE.CubeCamera;
}

export class SceneEnvironment {
  readonly sun: THREE.DirectionalLight;
  readonly #hemi: THREE.HemisphereLight;
  readonly #ambient: THREE.AmbientLight;
  readonly #scene: THREE.Scene;
  readonly #fog: THREE.Fog;
  readonly #background = new THREE.Color(0x9fb4c9);
  readonly #sunOffset = new THREE.Vector3(70, 110, 45);
  readonly #tmp = new THREE.Color();
  readonly #tmp2 = new THREE.Color();
  readonly #shadowSize: number;
  readonly #sky: Sky | null = null;
  #pmrem: THREE.PMREMGenerator | null = null;
  #envTarget: THREE.WebGLRenderTarget | null = null;
  #envKey: EnvKey | null = null;
  #nextKey: EnvKey | null = null;
  #envAt = -Infinity;
  /** How many times the environment map was generated (harness / tests). */
  envRegenerations = 0;

  constructor(scene: THREE.Scene) {
    this.#scene = scene;
    const quality = sessionQuality();
    this.#shadowSize = quality.sunShadow;
    scene.background = this.#background;
    this.#fog = new THREE.Fog(0x9fb4c9, 120, 520);
    scene.fog = this.#fog;

    this.#hemi = new THREE.HemisphereLight(0xdfe9f5, 0x3a3a34, 0.9);
    this.#ambient = new THREE.AmbientLight(0xffffff, 0.2);
    scene.add(this.#hemi, this.#ambient);

    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.#shadowSize, this.#shadowSize);
    const cam = this.sun.shadow.camera;
    cam.left = -SHADOW_EXTENT;
    cam.right = SHADOW_EXTENT;
    cam.top = SHADOW_EXTENT;
    cam.bottom = -SHADOW_EXTENT;
    cam.near = 10;
    cam.far = 320;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, this.sun.target);

    if (quality.envMap) {
      const material = skyMaterial();
      const dome = skyDome(material);
      scene.add(dome);
      // the same sky, small enough for the cube camera's far plane
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), material));
      const cubeTarget = new THREE.WebGLCubeRenderTarget(quality.envSize, { type: THREE.HalfFloatType });
      this.#sky = { material, dome, envScene, cubeTarget, cubeCamera: new THREE.CubeCamera(1, 100, cubeTarget) };
    }
  }

  /** Keeps the shadow frustum centred on the player; snapped to texels to avoid shimmering. */
  follow(x: number, y: number, z: number): void {
    const texel = (SHADOW_EXTENT * 2) / this.#shadowSize;
    const sx = Math.round(x / texel) * texel;
    const sz = Math.round(z / texel) * texel;
    this.sun.target.position.set(sx, y, sz);
    this.sun.position.set(sx + this.#sunOffset.x, y + this.#sunOffset.y, sz + this.#sunOffset.z);
  }

  /** Day/night colours and the sun (or moon) arc; the weather sets the fog over the sky tint. */
  apply(light: LightingState, weather: WeatherBlend): void {
    // east (+X) at sunrise, overhead at noon, west at sunset; the moon takes the same arc at night
    const a = light.arc * Math.PI;
    const elevation = light.night ? 0.35 + 0.4 * Math.sin(a) : Math.max(0.12, light.elevation);
    this.#sunOffset.set(Math.cos(a) * SUN_DISTANCE, elevation * SUN_DISTANCE, 45);
    this.sun.color.setRGB(light.sunColor.r, light.sunColor.g, light.sunColor.b, THREE.SRGBColorSpace);
    if (light.night) this.sun.color.lerp(this.#tmp.setHex(0x8fa6d8), 0.55); // moonlight stays readable
    this.sun.intensity = light.sunIntensity;
    this.#hemi.color.setRGB(light.hemiSky.r, light.hemiSky.g, light.hemiSky.b, THREE.SRGBColorSpace);
    this.#hemi.groundColor.setRGB(light.hemiGround.r, light.hemiGround.g, light.hemiGround.b, THREE.SRGBColorSpace);
    this.#hemi.intensity = light.hemiIntensity;
    this.#ambient.intensity = light.ambientIntensity;

    const fog = fogFor(weather);
    this.#background.setRGB(light.skyColor.r, light.skyColor.g, light.skyColor.b, THREE.SRGBColorSpace);
    // weather tint dims with the daylight so a smoggy night is not a glowing grey wall
    this.#tmp.setHex(fog.tint).multiplyScalar(0.25 + 0.75 * light.daylight);
    this.#background.lerp(this.#tmp, fog.tintAmount);
    this.#fog.color.copy(this.#background);
    this.#fog.near = fog.near;
    this.#fog.far = fog.far;
    if (this.#sky) this.#applySky(light, fog.tintAmount, weather);
  }

  #applySky(light: LightingState, tintAmount: number, weather: WeatherBlend): void {
    const u = this.#sky!.material.uniforms;
    const a = WEATHER_SKY[weather.from];
    const b = WEATHER_SKY[weather.to];
    const t = Math.min(1, Math.max(0, weather.t));
    u.uCover.value = a.cover + (b.cover - a.cover) * t;
    u.uCloudTint.value.setHex(a.tint).lerp(this.#tmp2.setHex(b.tint), t);
    u.uDay.value = light.daylight;
    u.uTime.value = performance.now() / 1000;
    // by day the map replaces most of the fill; at night it is dimmed away, so the old fill stays
    this.#hemi.intensity *= 1 - (1 - ENV_HEMI_SCALE) * light.daylight;
    this.#ambient.intensity *= 1 - light.daylight;
    // night metals must not glow with a bright map
    this.#scene.environmentIntensity = ENV_GAIN * (0.05 + 0.95 * light.daylight ** 1.5);
    u.uHorizon.value.copy(this.#background);
    // zenith: the sky colour deeper and more saturated, pulled to the weather tint like the horizon
    const hsl = { h: 0, s: 0, l: 0 };
    u.uZenith.value.setRGB(light.skyColor.r, light.skyColor.g, light.skyColor.b, THREE.SRGBColorSpace).getHSL(hsl);
    u.uZenith.value.setHSL(hsl.h, Math.min(1, hsl.s * 1.8), hsl.l * 0.62).lerp(this.#tmp, tintAmount);
    u.uGround.value.copy(this.#hemi.groundColor);
    u.uSunDir.value.copy(this.#sunOffset).normalize();
    u.uSunColor.value.copy(this.sun.color).multiplyScalar(light.night ? 0.8 : light.daylight);
    u.uMoon.value = light.night ? 1 : 0;
    const d = u.uSunDir.value;
    const c = [u.uHorizon.value, u.uZenith.value, u.uGround.value].flatMap((col) => [col.r, col.g, col.b]);
    this.#nextKey = { sun: [d.x, d.y, d.z], colors: c, weather: tintAmount };
  }

  /**
   * Regenerates the environment map from the sky when it changed enough, at most once a second.
   * Call before the frame's draw counters start (its ~30 draws are not frame draws).
   */
  updateEnvironment(renderer: THREE.WebGLRenderer, now: number): void {
    const sky = this.#sky;
    const next = this.#nextKey;
    if (!sky || !next || now - this.#envAt < ENV_MIN_INTERVAL_MS || !envStale(this.#envKey, next)) return;
    this.#envKey = next;
    this.#envAt = now;
    this.envRegenerations += 1;
    sky.cubeCamera.update(renderer, sky.envScene);
    this.#pmrem ??= new THREE.PMREMGenerator(renderer);
    // the same render target every time: scene.environment keeps one texture, nothing to swap or free
    this.#envTarget = this.#pmrem.fromCubemap(sky.cubeTarget.texture, this.#envTarget);
    this.#scene.environment = this.#envTarget.texture;
  }

  dispose(): void {
    this.#scene.remove(this.#hemi, this.#ambient, this.sun, this.sun.target);
    this.sun.shadow.dispose();
    this.sun.dispose();
    this.#hemi.dispose();
    this.#ambient.dispose();
    this.#scene.fog = null;
    this.#scene.background = null;
    const sky = this.#sky;
    if (sky) {
      this.#scene.remove(sky.dome);
      this.#scene.environment = null;
      sky.dome.geometry.dispose();
      for (const child of sky.envScene.children) if (child instanceof THREE.Mesh) child.geometry.dispose();
      sky.material.dispose();
      sky.cubeTarget.dispose();
      this.#envTarget?.dispose();
      this.#pmrem?.dispose();
    }
  }
}

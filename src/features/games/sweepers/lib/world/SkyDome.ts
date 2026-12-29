// Égbolt-kupola (Közepes minőségtől): színátmenet a horizonttól (= köd/háttér színe, így a sziluettek
// beleolvadnak) a sötétebb, telítettebb zenitig, alatta a talaj színe, napkorong + udvar nappal, halvány
// holdkorong éjjel. Ugyanez az anyag rajzolja a környezeti térkép (PMREM) jelenetét is.
// Felhők (preset `clouds`): lite = egy olcsó 2D fbm-réteg, full = 6 oktáv, napfelőli peremfény; mellette
// fizikai ihletésű (Preetham-szerű) színátmenet, alkonyi izzás a nap oldalán, éjjel csillagok és a város
// narancs fénye a felhők alján. A horizont pontosan a köd színe marad.
import * as THREE from 'three';
import { sessionQuality, type QualityPreset } from '../engine/quality';

/** Inside the camera far plane (900 m). */
export const SKY_RADIUS = 800;

export interface SkyUniforms {
  [name: string]: THREE.IUniform;
  readonly uHorizon: THREE.IUniform<THREE.Color>;
  readonly uZenith: THREE.IUniform<THREE.Color>;
  readonly uGround: THREE.IUniform<THREE.Color>;
  readonly uSunColor: THREE.IUniform<THREE.Color>;
  /** Unit vector towards the sun (or the moon at night). */
  readonly uSunDir: THREE.IUniform<THREE.Vector3>;
  /** 0 sun disc + halo, 1 small dim moon disc. */
  readonly uMoon: THREE.IUniform<number>;
  /** Cloud drift clock (s), coverage 0..1, cloud tint (weather) and daylight 0..1. */
  readonly uTime: THREE.IUniform<number>;
  readonly uCover: THREE.IUniform<number>;
  readonly uCloudTint: THREE.IUniform<THREE.Color>;
  readonly uDay: THREE.IUniform<number>;
}

const CLOUD_DEFINE: Readonly<Record<QualityPreset['clouds'], number>> = { off: 0, lite: 1, full: 2 };

export function skyMaterial(clouds: QualityPreset['clouds'] = sessionQuality().clouds): THREE.ShaderMaterial & { uniforms: SkyUniforms } {
  const uniforms: SkyUniforms = {
    uHorizon: { value: new THREE.Color(0x9fb4c9) },
    uZenith: { value: new THREE.Color(0x6f93c0) },
    uGround: { value: new THREE.Color(0x3a3a34) },
    uSunColor: { value: new THREE.Color(0xffffff) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoon: { value: 0 },
    uTime: { value: 0 },
    uCover: { value: 0.4 },
    uCloudTint: { value: new THREE.Color(0xffffff) },
    uDay: { value: 1 }
  };
  return new THREE.ShaderMaterial({
    name: 'sweepers.sky',
    uniforms,
    defines: { CLOUDS: CLOUD_DEFINE[clouds] },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // the horizon must come out as exactly the (untone-mapped) fog colour
    toneMapped: false,
    vertexShader: /* glsl */ `
varying vec3 vSkyDir;
void main() {
  vSkyDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uMoon;
varying vec3 vSkyDir;
#if CLOUDS > 0
uniform float uTime;
uniform float uCover;
uniform vec3 uCloudTint;
uniform float uDay;
float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float luma3(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < CLOUDS * 2 + 2; i++) {
    v += a * noise2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
#endif
void main() {
  vec3 d = normalize(vSkyDir);
  vec3 col = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
  float c = max(dot(d, uSunDir), 0.0);
#if CLOUDS > 0
  // Preetham-like: brighter towards the sun, deeper opposite, warm twilight glow near a low sun;
  // zero at the horizon line, which stays the fog colour
  float above = smoothstep(0.0, 0.1, d.y);
  vec2 hd = normalize(d.xz + 1e-5);
  vec2 hs = normalize(uSunDir.xz + 1e-5);
  float side = dot(hd, hs);
  col *= 1.0 + 0.14 * side * (1.0 - max(d.y, 0.0)) * above;
  float low = (1.0 - smoothstep(0.08, 0.55, uSunDir.y)) * (1.0 - uMoon);
  col += uSunColor * 0.45 * low * pow(max(side, 0.0), 3.0) * pow(max(1.0 - max(d.y, 0.0), 0.0), 5.0) * above;
  // stars: a 3D cell hash on the view direction, only at night and above the haze
  vec3 sd = d * 160.0;
  float star = step(0.9965, fract(sin(dot(floor(sd), vec3(12.9898, 78.233, 37.719))) * 43758.5453));
  col += vec3(0.85, 0.9, 1.0) * star * (1.0 - smoothstep(0.12, 0.32, length(fract(sd) - 0.5))) * (1.0 - uDay) * smoothstep(0.05, 0.3, d.y) * (1.0 - uCover) * 0.9;
#endif
  col = mix(col, uGround, 1.0 - smoothstep(-0.08, 0.0, d.y));
  float disc = mix(smoothstep(0.99955, 0.9998, c) * 5.0, smoothstep(0.99975, 0.9999, c) * 0.9, uMoon);
  float halo = (1.0 - uMoon) * (pow(c, 48.0) * 0.45 + pow(c, 6.0) * 0.12);
  col += uSunColor * (disc + halo) * smoothstep(-0.03, 0.02, d.y);
#if CLOUDS > 0
  if (d.y > 0.0) {
    // a cloud deck: the direction projected onto a plane, drifting with the wind
    vec2 cp = d.xz / (d.y + 0.12) * 1.1 + vec2(0.011, 0.004) * uTime;
    float n = fbm(cp);
    float cov = smoothstep(1.0 - uCover - 0.12, 1.0 - uCover + 0.3, n);
  #if CLOUDS > 1
    // sun-side edges: density falling towards the sun lights the cloud, thin edges glow near the sun
    float n2 = fbm(cp + hs * 0.18);
    // an overcast deck loses the relief: flat grey under drizzle and smog
    float lit = mix(clamp(0.66 + (n - n2) * 3.0 - cov * 0.25, 0.0, 1.0), 0.62, smoothstep(0.45, 0.8, uCover));
    float rim = (1.0 - cov) * cov * 4.0 * pow(c, 6.0) * (1.0 - uMoon);
  #else
    float lit = 0.78 - cov * 0.32;
    float rim = 0.0;
  #endif
    vec3 sunTint = mix(vec3(1.0), uSunColor / max(max(uSunColor.r, uSunColor.g), 1e-3), 0.35);
    vec3 bright = sunTint * (0.04 + 1.05 * uDay);
    vec3 grey = vec3(luma3(uHorizon));
    vec3 shade = mix(mix(uZenith, uHorizon, 0.6), grey, 0.5 + 0.5 * uCover) * (0.55 + 0.2 * uDay);
    // the city's sodium light on the underside at night
    vec3 cloud = mix(shade, bright, lit) * uCloudTint + vec3(0.1, 0.05, 0.015) * (1.0 - uDay) * cov;
    cloud += uSunColor * rim * 0.8;
    col = mix(col, cloud, cov * smoothstep(0.0, 0.14, d.y));
  }
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`
  }) as THREE.ShaderMaterial & { uniforms: SkyUniforms };
}

/** The visible dome: drawn first, never writes depth, centred on the camera every frame. */
export function skyDome(material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), material);
  mesh.name = 'sky';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.onBeforeRender = (_r, _s, camera) => {
    mesh.matrixWorld.setPosition(camera.matrixWorld.elements[12]!, camera.matrixWorld.elements[13]!, camera.matrixWorld.elements[14]!);
  };
  return mesh;
}

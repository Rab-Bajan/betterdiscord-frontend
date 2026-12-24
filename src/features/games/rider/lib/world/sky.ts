// Sky dome, image-based light, fog, sun with a camera-following shadow frustum.
import * as THREE from 'three';
import { envCanvas } from './textures';
import type { Rng } from './rng';

export const SUN_DIR: Readonly<THREE.Vector3> = new THREE.Vector3(-0.42, 0.8, 0.43).normalize();
const SHADOW_HALF = 100;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */`
uniform vec3 sunDir, zenith, horizon, hill;
uniform float time;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float e = d.y, mu = max(dot(d, sunDir), 0.0);
  vec3 col = mix(horizon, zenith, pow(clamp(e, 0.0, 1.0), 0.5));
  col += vec3(1.0, 0.85, 0.6) * (pow(mu, 6.0) * 0.15 + pow(mu, 80.0) * 0.5);
  if (e > 0.0) {
    // thin high cirrus, drawn out along the wind
    vec2 hi = d.xz / (e + 0.25);
    float ci = fbm(vec2(hi.x * 0.7 + hi.y * 0.4, hi.y * 3.2 - hi.x * 1.2) + time * 0.002);
    col = mix(col, vec3(1.0), smoothstep(0.45, 0.85, ci) * smoothstep(0.05, 0.4, e) * 0.35);
    // cumulus, lit from the side that faces the sun
    vec2 uv = d.xz / (e + 0.12) * 1.3 + vec2(time * 0.005, time * 0.002);
    float n = fbm(uv);
    float cov = smoothstep(0.52, 0.68, n) * smoothstep(0.0, 0.12, e);
    if (cov > 0.0) {
      float lit = clamp(0.62 + (n - fbm(uv + sunDir.xz * 0.16)) * 3.5 - smoothstep(0.62, 0.9, n) * 0.35, 0.0, 1.0);
      vec3 cc = mix(vec3(0.6, 0.67, 0.78), vec3(1.05, 1.03, 1.0), lit) + vec3(1.0, 0.85, 0.6) * pow(mu, 10.0) * 0.5;
      col = mix(col, mix(horizon, cc, smoothstep(0.0, 0.3, e)), cov * 0.95);
    }
  }
  col += vec3(40.0, 36.0, 28.0) * smoothstep(0.99955, 0.9998, mu); // sun disc
  // two hazy ridges on the horizon (Bukk)
  vec2 ring = normalize(d.xz + 1e-5);
  float side = 0.5 + smoothstep(-0.6, 0.8, -ring.x * 0.7 - ring.y * 0.7);
  float far = (0.014 + 0.036 * fbm(ring * 2.5 + 4.0) + 0.005 * noise(ring * 18.0)) * side;
  float near = (0.004 + 0.026 * fbm(ring * 4.0 + 11.0) + 0.003 * noise(ring * 60.0)) * side;
  if (e < far) col = mix(hill, horizon, 0.62 + 0.33 * (1.0 - clamp(e / far, 0.0, 1.0)));
  if (e < near) col = mix(hill * 0.85, horizon, 0.35 + 0.6 * (1.0 - clamp(e / near, 0.0, 1.0)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Sky { camPos: THREE.Vector3; setFog(far: number, composed: boolean): void; update(dt: number): void; dispose(): void }

export function createSky(scene: THREE.Scene, root: THREE.Object3D, spawn: THREE.Vector3, rng: Rng): Sky {
  const horizon = new THREE.Color('#cfe0ec');
  const fog = scene.fog = new THREE.Fog(horizon.clone(), 140, 900);
  scene.background = horizon.clone();
  const env = new THREE.CanvasTexture(envCanvas(rng, SUN_DIR));
  env.colorSpace = THREE.SRGBColorSpace;
  env.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = env;
  scene.environmentIntensity = 0.75;

  root.add(new THREE.HemisphereLight('#cfe2ff', '#6a6650', 0.45));
  const sun = new THREE.DirectionalLight('#fff3df', 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 700 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  root.add(sun, sun.target);

  const mat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: SUN_DIR }, zenith: { value: new THREE.Color('#3474cf') }, horizon: { value: horizon }, hill: { value: new THREE.Color('#58796c') }, time: { value: 0 } },
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  root.add(dome);

  const camPos = spawn.clone(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3();
  const lightRot = new THREE.Matrix4().lookAt(SUN_DIR as THREE.Vector3, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  const lightInv = lightRot.clone().transpose();
  // The scene hook runs before the shadow pass; a mesh hook would leave sun and shadows one frame behind.
  scene.onBeforeRender = (_renderer, _scene, camera) => {
    camPos.setFromMatrixPosition(camera.matrixWorld);
    dome.position.copy(camPos);
    dome.scale.setScalar((camera as THREE.PerspectiveCamera).far * 0.5);
    dome.updateMatrixWorld();
    camera.getWorldDirection(fwd).setY(0).normalize();
    // Snap to shadow texels to stop shimmering; the map size can change with the quality setting.
    const texel = (2 * SHADOW_HALF) / sun.shadow.mapSize.x;
    tmp.copy(camPos).addScaledVector(fwd, SHADOW_HALF * 0.5).applyMatrix4(lightInv);
    tmp.x = Math.round(tmp.x / texel) * texel; tmp.y = Math.round(tmp.y / texel) * texel;
    sun.target.position.copy(tmp.applyMatrix4(lightRot));
    sun.position.copy(tmp).addScaledVector(SUN_DIR, 350);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  };

  return {
    camPos,
    setFog(far, composed) {
      fog.far = far;
      // Drawn straight to the screen, three.js adds fog after tone mapping: then it needs the horizon as the sky shows it.
      fog.color.set(composed ? horizon : '#cfd6da');
    },
    update: (dt) => { mat.uniforms.time!.value += dt; },
    dispose() {
      scene.onBeforeRender = () => {};
      env.dispose();
      scene.environment = scene.background = scene.fog = null;
      scene.environmentIntensity = 1;
    },
  };
}

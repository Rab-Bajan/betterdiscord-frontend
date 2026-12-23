// HDR utófeldolgozás (Magas/Ultra): MSAA-s HalfFloat célpont → GTAO (kontakt-árnyék, „GI-alternatíva”) →
// bloom (küszöb 1: lámpák, ablakok, jeladók) → egyetlen záró menet: AO, magassági köd, napsugár-nyalábok,
// nátriumlámpa-udvarok a ködben, Ultrán képtéri tükröződés (nedves út) és kromatikus aberráció, majd
// filmes színkorrekció, vignetta, szemcse, végül ACES (1.15) + sRGB, ugyanúgy, mint a közvetlen renderelésnél.
// A köd sűrűsége (időjárás), a nap és a lámpák a jelenetből jönnek, így a játéknak nem kell semmit átadnia.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { QUALITY_PRESETS, type QualityPreset } from './quality';
import { WORLD_UNIFORMS } from '../world/materials';

/** `toneMapped: false` glow colours are lifted into HDR so they survive ACES and reach the bloom threshold. */
export const GLOW_GAIN = 2.5;
export const BLOOM_THRESHOLD = 1;
/** Extra exposure at full night. */
export const NIGHT_EXPOSURE_GAIN = 1.1;
// LightingRig 8 (spot, flood, 6 points) + the driven vehicle's headlight and beacon
const MAX_LAMPS = 10;
const SCAN_EVERY_FRAMES = 60;

/** One NaN or near-infinite glint would be smeared into a large block by the bloom blur. */
const SANITISE_GLSL = 'vec3 swSafe(vec3 c) { return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : clamp(c, 0.0, 64.0); }';

const finalShader = (ssr: boolean, chroma: boolean): THREE.RawShaderMaterial => new THREE.RawShaderMaterial({
  name: 'sweepers.postfx.final',
  glslVersion: THREE.GLSL3,
  defines: { ...(ssr ? { SSR: '' } : {}), ...(chroma ? { CHROMA: '' } : {}) },
  depthTest: false,
  depthWrite: false,
  uniforms: {
    tColor: { value: null },
    tDepth: { value: null },
    tAO: { value: null },
    uProjInv: { value: new THREE.Matrix4() },
    uProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uTexel: { value: new THREE.Vector2() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(0) },
    uSunScreen: { value: new THREE.Vector3() },
    uFogCol: { value: new THREE.Color(0) },
    uHaze: { value: 0 },
    uFogBase: { value: 0 },
    uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    uLampCol: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Color(0)) },
    uWet: { value: 0 },
    uTime: { value: 0 },
    toneMappingExposure: { value: 1 }
  },
  vertexShader: /* glsl */ `
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
  fragmentShader: /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform mat4 uProjInv;
uniform mat4 uProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec2 uTexel;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSunScreen;
uniform vec3 uFogCol;
uniform float uHaze;
uniform float uFogBase;
uniform vec3 uLampPos[${MAX_LAMPS}];
uniform vec3 uLampCol[${MAX_LAMPS}];
uniform float uWet;
uniform float uTime;
in vec2 vUv;
layout(location = 0) out highp vec4 outColor;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>

${SANITISE_GLSL}
vec3 viewPos(vec2 uv, float depth) {
  vec4 p = uProjInv * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 uv = vUv;
  float depth = texture(tDepth, uv).x;
  bool sky = depth >= 0.99999;
  vec3 vp = viewPos(uv, sky ? 0.9999 : depth);
  vec3 wp = (uCamWorld * vec4(vp, 1.0)).xyz;
  vec3 rd = normalize(wp - uCamPos);
  float dist = sky ? 400.0 : length(wp - uCamPos);

  vec3 col = swSafe(texture(tColor, uv).rgb);
#ifdef CHROMA
  // the red / blue shift is taken in display space: in HDR a lit window would fringe pink
  vec2 ca = (uv - 0.5) * dot(uv - 0.5, uv - 0.5) * 0.004;
  vec3 mapped = ACESFilmicToneMapping(col);
  vec2 fringe = vec2(ACESFilmicToneMapping(texture(tColor, uv + ca).rgb).r - mapped.r, ACESFilmicToneMapping(texture(tColor, uv - ca).rgb).b - mapped.b);
#endif

  if (!sky) {
    // contact shadows fade out before the distance fog takes over
    float ao = texture(tAO, uv).r;
    col *= mix(1.0, ao, 0.9 * (1.0 - smoothstep(35.0, 110.0, dist)));
#ifdef SSR
    // wet-road reflections: upward faces only, 16 view-space steps
    vec3 vx = viewPos(uv + vec2(uTexel.x, 0.0), texture(tDepth, uv + vec2(uTexel.x, 0.0)).x);
    vec3 vy = viewPos(uv + vec2(0.0, uTexel.y), texture(tDepth, uv + vec2(0.0, uTexel.y)).x);
    vec3 n = normalize(cross(vx - vp, vy - vp));
    float up = (mat3(uCamWorld) * n).y;
    if (up > 0.9 && dist < 70.0) {
      vec3 v = normalize(vp);
      vec3 r = reflect(v, n);
      float t = 0.4 + 0.3 * hash(uv * 731.0);
      for (int i = 0; i < 16; i++) {
        vec3 p = vp + r * t;
        vec4 clip = uProj * vec4(p, 1.0);
        vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
        if (clip.w <= 0.0 || suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;
        float sd = textureLod(tDepth, suv, 0.0).x;
        float sz = viewPos(suv, sd).z;
        if (sd < 0.99999 && p.z < sz && sz - p.z < 0.5 + t * 0.08) {
          float fres = 0.04 + 0.96 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
          vec2 edge = smoothstep(0.0, 0.12, suv) * (1.0 - smoothstep(0.88, 1.0, suv));
          float k = fres * mix(0.3, 1.0, uWet) * edge.x * edge.y * (1.0 - float(i) / 16.0);
          col = mix(col, textureLod(tColor, suv, 0.0).rgb, clamp(k, 0.0, 0.85));
          break;
        }
        t *= 1.32;
      }
    }
#endif
    // exponential height fog hugging the ground under the player, thick in smog
    float a = 0.0006 + 0.014 * uHaze * uHaze;
    float b = 0.07;
    float h0 = max(uCamPos.y - uFogBase, 0.0);
    float ry = abs(rd.y) < 1e-3 ? 1e-3 : rd.y;
    float fogAmt = a * exp(-h0 * b) * (1.0 - exp(-dist * ry * b)) / (ry * b);
    fogAmt = 1.0 - exp(-max(fogAmt, 0.0));
    float phase = pow(max(dot(rd, uSunDir), 0.0), 8.0);
    col = mix(col, uFogCol + uSunCol * phase * 0.25, fogAmt * 0.85);
  }

  // light shafts: march towards the sun in screen space, the sky's own light is the source
  if (uSunScreen.z > 0.0) {
    vec2 delta = (uSunScreen.xy - uv) / 16.0;
    float jitter = hash(uv * 977.0 + uTime);
    float w = 1.0;
    float acc = 0.0;
    for (int i = 0; i < 16; i++) {
      vec2 p = uv + delta * (float(i) + jitter);
      if (textureLod(tDepth, p, 0.0).x >= 0.99999) acc += w * min(luma(textureLod(tColor, p, 0.0).rgb), 4.0);
      w *= 0.93;
    }
    col += uSunCol * (acc / 16.0) * uSunScreen.z * (0.06 + 0.18 * uHaze);
  }

  // lamp halos: closed-form single scattering of each lamp along the view ray (no march)
  vec3 halo = vec3(0.0);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec3 lc = uLampCol[i];
    if (lc.r + lc.g + lc.b <= 0.0) continue;
    vec3 oc = uLampPos[i] - uCamPos;
    float t0 = dot(oc, rd);
    float h = sqrt(max(dot(oc, oc) - t0 * t0, 0.09));
    float L = min(dist, 120.0);
    // exp(-h): the glow stays around the lamp instead of washing the whole night sky
    halo += lc * (atan((L - t0) / h) - atan(-t0 / h)) / h * exp(-h * 0.12);
  }
  col += halo * (0.0003 + 0.003 * uHaze * uHaze);

  col = ACESFilmicToneMapping(col);
#ifdef CHROMA
  col.rb += clamp(fringe, -0.05, 0.05);
#endif
  // cinematic grade: a gentle S-curve and saturation, cool shadows / warm highlights (multiplied, so
  // dark pixels never turn blue), soft vignette
  float l = luma(col);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.22 * smoothstep(0.04, 0.3, l)); // the night keeps its shadows
  col = max(mix(vec3(luma(col)), col, 1.08), 0.0);
  col *= mix(vec3(0.97, 0.99, 1.04), vec3(1.04, 1.01, 0.95), smoothstep(0.1, 0.65, l));
  vec2 q = uv - 0.5;
  col *= 1.0 - 0.25 * dot(q, q);
  outColor = sRGBTransferOETF(vec4(max(col, 0.0), 1.0));
  outColor.rgb += (hash(uv * 1024.0 + fract(uTime) * 61.0) - 0.5) * 0.018;
}`
});

/** The closing pass: reads the HDR colour + depth of the scene target and writes the screen. */
class FinalPass extends Pass {
  readonly material: THREE.RawShaderMaterial;
  readonly #quad: FullScreenQuad;

  constructor(ssr: boolean, chroma: boolean) {
    super();
    this.material = finalShader(ssr, chroma);
    this.#quad = new FullScreenQuad(this.material);
    // the composer's read buffer (scene colour + depth) stays the same target every frame
    this.needsSwap = false;
  }

  override setSize(width: number, height: number): void {
    (this.material.uniforms.uTexel!.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const u = this.material.uniforms;
    u.tColor!.value = readBuffer.texture;
    u.tDepth!.value = readBuffer.depthTexture;
    // the eye adapts: without it the graded night is too dark to find the litter in
    u.toneMappingExposure!.value = renderer.toneMappingExposure * (1 + NIGHT_EXPOSURE_GAIN * WORLD_UNIFORMS.uNight.value);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.#quad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.#quad.dispose();
  }
}

const isGlow = (m: THREE.Material): m is THREE.MeshBasicMaterial =>
  m instanceof THREE.MeshBasicMaterial && !m.toneMapped;

export class PostFx {
  readonly composer: EffectComposer;
  readonly gtao: GTAOPass;
  readonly bloom: UnrealBloomPass;
  readonly final: FinalPass;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene: THREE.Scene;
  readonly #camera: THREE.Camera;
  /** Glow materials lifted by GLOW_GAIN, with their own colour to give back on dispose (AssetCache keeps them). */
  readonly #glow = new Map<THREE.MeshBasicMaterial, THREE.Color>();
  #sun: THREE.DirectionalLight | null = null;
  #lamps: THREE.Light[] = [];
  #frames = 0;
  readonly #v = new THREE.Vector3();
  readonly #w = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: QualityPreset) {
    this.#renderer = renderer;
    this.#scene = scene;
    this.#camera = camera;
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    const depth = this.composer.readBuffer.depthTexture!;

    // full-resolution AO on ultra, half on high; normals are rebuilt from the scene depth (no extra scene pass)
    const ultra = quality === QUALITY_PRESETS.ultra;
    const aoScale = ultra ? 1 : 0.5;
    this.gtao = new GTAOPass(scene, camera, 1, 1);
    this.gtao.setGBuffer(depth, undefined);
    this.gtao.output = GTAOPass.OUTPUT.Off;
    this.gtao.needsSwap = false;
    this.gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 1.5, scale: 1, samples: ultra ? 16 : 8 });
    this.gtao.updatePdMaterial({ samples: 8, rings: 2, radius: 6 });
    const gtaoSetSize = this.gtao.setSize.bind(this.gtao);
    this.gtao.setSize = (w: number, h: number) => gtaoSetSize(Math.max(1, Math.round(w * aoScale)), Math.max(1, Math.round(h * aoScale)));
    this.composer.addPass(this.gtao);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.45, BLOOM_THRESHOLD);
    const highPass = this.bloom.materialHighPassFilter;
    highPass.fragmentShader = highPass.fragmentShader
      .replace('void main() {', `${SANITISE_GLSL}\nvoid main() {`)
      .replace('texture2D( tDiffuse, vUv );', '$&\ntexel.rgb = swSafe(texel.rgb);');
    this.composer.addPass(this.bloom);

    this.final = new FinalPass(quality.ssr, ultra);
    this.final.material.uniforms.tAO!.value = this.gtao.gtaoMap;
    this.composer.addPass(this.final);
    this.composer.setSize(size.x, size.y);
  }

  setSize(width: number, height: number): void {
    this.composer.setPixelRatio(this.#renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  render(): void {
    if (this.#frames++ % SCAN_EVERY_FRAMES === 0) this.#scan();
    this.#uniforms();
    this.composer.render();
  }

  /** Finds the sun, the lamp lights and new glow materials (the scene grows as the world loads). */
  #scan(): void {
    const lamps: THREE.Light[] = [];
    this.#scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight && o.castShadow) this.#sun = o;
      else if ((o instanceof THREE.PointLight || o instanceof THREE.SpotLight) && lamps.length < MAX_LAMPS) lamps.push(o);
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (isGlow(m) && !this.#glow.has(m)) {
          this.#glow.set(m, m.color.clone());
          m.color.multiplyScalar(GLOW_GAIN);
        }
      }
    });
    this.#lamps = lamps;
  }

  #uniforms(): void {
    const u = this.final.material.uniforms;
    const cam = this.#camera as THREE.PerspectiveCamera;
    cam.updateMatrixWorld();
    (u.uProjInv!.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
    (u.uProj!.value as THREE.Matrix4).copy(cam.projectionMatrix);
    (u.uCamWorld!.value as THREE.Matrix4).copy(cam.matrixWorld);
    const camPos = (u.uCamPos!.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    u.uTime!.value = performance.now() / 1000;
    u.uWet!.value = WORLD_UNIFORMS.uWetness.value;

    const fog = this.#scene.fog;
    if (fog instanceof THREE.Fog) {
      (u.uFogCol!.value as THREE.Color).copy(fog.color);
      // clear (far 520) ≈ 0.23, drizzle (200) 0.6, smog (32) 1
      u.uHaze!.value = Math.min(1, 120 / Math.max(1, fog.far));
    }

    const sun = this.#sun;
    const screen = u.uSunScreen!.value as THREE.Vector3;
    screen.z = 0;
    if (sun) {
      const dir = (u.uSunDir!.value as THREE.Vector3).subVectors(sun.position, sun.target.position).normalize();
      u.uFogBase!.value = sun.target.position.y;
      (u.uSunCol!.value as THREE.Color).copy(sun.color).multiplyScalar(sun.intensity);
      // the sun's screen position; shafts fade as it leaves the view or sets
      const facing = this.#w.set(0, 0, -1).transformDirection(cam.matrixWorld).dot(dir);
      if (facing > 0 && dir.y > -0.05) {
        this.#v.copy(dir).multiplyScalar(500).add(camPos).project(cam);
        const off = Math.max(Math.abs(this.#v.x), Math.abs(this.#v.y));
        screen.set(this.#v.x * 0.5 + 0.5, this.#v.y * 0.5 + 0.5, facing * (1 - THREE.MathUtils.smoothstep(off, 1, 1.6)));
      }
    }

    const pos = u.uLampPos!.value as THREE.Vector3[];
    const col = u.uLampCol!.value as THREE.Color[];
    for (let i = 0; i < MAX_LAMPS; i++) {
      const lamp = this.#lamps[i];
      const on = lamp !== undefined && lamp.visible && lamp.intensity > 0 && lamp.parent !== null;
      if (on) pos[i]!.setFromMatrixPosition(lamp.matrixWorld);
      col[i]!.copy(on ? lamp.color : col[i]!.setScalar(0)).multiplyScalar(on ? lamp.intensity : 0);
    }
  }

  dispose(): void {
    for (const [m, color] of this.#glow) m.color.copy(color);
    this.#glow.clear();
    // GTAOPass.dispose() leaves these two
    this.gtao.gtaoMaterial.dispose();
    this.gtao.blendMaterial.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
    this.composer.dispose();
  }
}

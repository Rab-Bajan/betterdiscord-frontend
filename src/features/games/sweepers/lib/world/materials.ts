// Procedurális anyagok (AssetCache-en át): koszos/tiszta aszfalt maszkkal (spec 18), panelházhomlokzat
// ablakrácsa és éjjel világító ablakai, rozsdás hullámlemez, éjjel kigyulladó nátriumlámpák, LED-kijelző.
// A közös uniformok (maszk, nedvesség, éjszaka, idő) képkockánkénti állapotok, nem anyagparaméterek:
// egy objektumon osztoznak az anyagok, így a gyorsítótárazott anyagot sosem kell újrafordítani.
import * as THREE from 'three';
import { AssetCache } from '../engine/AssetCache';
import { MASK_HALF_EXTENT } from './cleanMask';
import { sessionQuality } from '../engine/quality';
import { DETAIL_LAYERS, LAYER_DEPTH_M, LAYER_TILE_M, decalAtlasTexture, detailLayerSize, detailLayerTexture, layerCode, type DetailLayer } from './detailTextures';

function neutralMask(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** 1×1 half-clean mask used when no cleanliness render target is bound. */
export const neutralMaskTexture = (): THREE.Texture => AssetCache.get().texture('mask.neutral', neutralMask);

/** Shared per-frame uniforms of every world material. */
export const WORLD_UNIFORMS = {
  uSweepMask: { value: neutralMaskTexture() },
  /** 0 dry .. 1 soaked (drizzle). */
  uWetness: { value: 0 },
  /** 0 day .. 1 night (lit windows, lamps). */
  uNight: { value: 0 },
  uTime: { value: 0 },
  /** Lane C weather hooks (medium+ shaders only), 0..1: puddle ripples + wet sheen, snow on upward faces. */
  uRainIntensity: { value: 0 },
  uSnowCover: { value: 0 }
};

/** Resets the per-session uniform state (a new game starts dry, at day, with the neutral mask). */
export function resetWorldUniforms(): void {
  WORLD_UNIFORMS.uSweepMask.value = neutralMaskTexture();
  WORLD_UNIFORMS.uWetness.value = 0;
  WORLD_UNIFORMS.uNight.value = 0;
  WORLD_UNIFORMS.uTime.value = 0;
  WORLD_UNIFORMS.uRainIntensity.value = 0;
  WORLD_UNIFORMS.uSnowCover.value = 0;
}

const NOISE_GLSL = /* glsl */ `
uniform sampler2D uSweepMask;
uniform float uWetness;
uniform float uNight;
uniform float uTime;
float swHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float swNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(swHash(i), swHash(i + vec2(1.0, 0.0)), u.x), mix(swHash(i + vec2(0.0, 1.0)), swHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float swFbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * swNoise(p); p *= 2.03; a *= 0.5; } return v; }
`;

const WORLD_POS_VERTEX = /* glsl */ `
#include <begin_vertex>
vec4 swWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
swWorld = instanceMatrix * swWorld;
#endif
swWorld = modelMatrix * swWorld;
vSwWorld = swWorld.xyz;
`;

// ---- medium+ quality (SW_PBR): per-vertex roughness / metalness / wear, derivative bump ----
// Low never includes any of these strings, so its shaders stay byte-identical to the pre-realism ones.

/** Normal perturbed by the screen-space derivatives of a height `h` in metres (three's perturbNormalArb). */
const BUMP_GLSL = /* glsl */ `
vec3 swBump(vec3 surfPos, vec3 surfNorm, float h) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 n = abs(det) * surfNorm - grad;
  return dot(n, n) > 0.0 ? normalize(n) : surfNorm; // a degenerate derivative must not feed NaN to the bloom
}
`;

/** Weather hooks of the medium+ variants: snow whitens upward faces, rain lowers the roughness (after the bump). */
const WEATHER_COMMON = 'uniform float uRainIntensity;\nuniform float uSnowCover;';
const WEATHER_GLSL = /* glsl */ `
float swUp = inverseTransformDirection(normal, viewMatrix).y;
float swSnow = uSnowCover * smoothstep(0.45, 0.85, swUp);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.73, 0.78), swSnow);
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.22), uRainIntensity * clamp(swUp + 0.4, 0.0, 1.0) * (1.0 - swSnow));
roughnessFactor = mix(roughnessFactor, 0.85, swSnow);
metalnessFactor *= 1.0 - swSnow;
`;

// ---- high/ultra (SW_DETAIL): texture layers (brick, concrete, asphalt, rust, zinc), atlas decals, edge grime ----
const glslFloat = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
/** Per-layer constant picked by the layer code (1-based), as a GLSL expression. */
const byLayer = (values: Readonly<Record<(typeof DETAIL_LAYERS)[number], number>>, code: string): string =>
  DETAIL_LAYERS.slice(0, -1).reduceRight((acc, l) => `(${code} < ${layerCode(l)}.5 ? ${glslFloat(values[l])} : ${acc})`, glslFloat(values[DETAIL_LAYERS[DETAIL_LAYERS.length - 1] ?? 'galvanised']));

const DETAIL_VERTEX_COMMON = 'varying vec3 vSwWN;';
const DETAIL_VERTEX = /* glsl */ `
#ifdef USE_INSTANCING
vSwWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
vSwWN = normalize(mat3(modelMatrix) * objectNormal);
#endif
`;
const DETAIL_FRAGMENT_COMMON = 'varying vec3 vSwWN;\nuniform highp sampler2DArray uSwDetail;\nvec4 swT = vec4(0.5);\nfloat swDepth = 0.0;';
/** Dominant-axis world projection of the part's layer (one sample, always taken: no divergent derivatives). */
const DETAIL_COLOR = /* glsl */ `
float swCode = floor(vSwPbr.z);
vec3 swA = abs(vSwWN);
vec2 swP = swA.y > max(swA.x, swA.z) ? vSwWorld.xz : (swA.x > swA.z ? vSwWorld.zy : vSwWorld.xy);
swT = texture(uSwDetail, vec3(swP / ${byLayer(LAYER_TILE_M, 'swCode')}, max(swCode - 1.0, 0.0)));
swT = mix(vec4(0.5), swT, step(0.5, swCode));
swDepth = step(0.5, swCode) * ${byLayer(LAYER_DEPTH_M, 'swCode')};
diffuseColor.rgb *= swT.r * 2.0;
// rain-washed streaks down vertical faces, stronger on worn parts
diffuseColor.rgb *= 1.0 - 0.14 * fract(vSwPbr.z) * step(swA.y, 0.5) * smoothstep(0.55, 0.9, swNoise(vec2((vSwWorld.x + vSwWorld.z) * 2.3, vSwWorld.y * 0.12)));
`;

const PBR_VERTEX_COMMON = '#include <common>\nattribute vec3 pbr;\nvarying vec3 vSwPbr;\nvarying vec3 vSwWorld;\nvarying float vSwBase;';

/** World position, the part's preset and the height above the instance origin (contact shadow). */
const PBR_VERTEX = /* glsl */ `${WORLD_POS_VERTEX}
vSwPbr = pbr;
#ifdef USE_INSTANCING
vSwBase = swWorld.y - (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).y;
#else
vSwBase = 10.0;
#endif
`;

const PBR_FRAGMENT_COMMON = `#include <common>\nvarying vec3 vSwPbr;\nvarying vec3 vSwWorld;\nvarying float vSwBase;\n${NOISE_GLSL}\n${BUMP_GLSL}\n${WEATHER_COMMON}\nfloat swVar = 0.5;`;

/** Wear-scaled grime and the darkening of the lowest 0.6 m (after the colour is known). */
const PBR_COLOR = /* glsl */ `
swVar = swNoise(vSwWorld.xz * 1.7 + vSwWorld.y * 1.3);
diffuseColor.rgb *= 1.0 - 0.28 * vSwPbr.z * smoothstep(0.45, 0.85, swNoise(vSwWorld.xz * 0.6 - vSwWorld.y * 0.9 + 7.0));
diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.6, vSwBase));
`;

/** The preset's roughness ±0.08 of world noise (roughness 0 = keep the material's own). */
const PBR_ROUGHNESS = /* glsl */ `
if (vSwPbr.x > 0.0) roughnessFactor = vSwPbr.x;
roughnessFactor = clamp(roughnessFactor + (swVar - 0.5) * 0.16, 0.04, 1.0);
`;
const PBR_METALNESS = /* glsl */ `
#include <metalnessmap_fragment>
if (vSwPbr.x > 0.0) metalnessFactor = vSwPbr.y;
`;

/** Geometry without a `pbr` attribute (raw three primitives) reads the "keep the material's own" preset. */
const withDefaultPbr = <T extends THREE.Material>(material: T): T =>
  Object.assign(material, { defaultAttributeValues: { pbr: [0, 0, 0.5] } });

type ShaderHook = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

function withWorldUniforms(material: THREE.Material, key: string, hook: ShaderHook): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSweepMask = WORLD_UNIFORMS.uSweepMask;
    shader.uniforms.uWetness = WORLD_UNIFORMS.uWetness;
    shader.uniforms.uNight = WORLD_UNIFORMS.uNight;
    shader.uniforms.uTime = WORLD_UNIFORMS.uTime;
    shader.uniforms.uRainIntensity = WORLD_UNIFORMS.uRainIntensity;
    shader.uniforms.uSnowCover = WORLD_UNIFORMS.uSnowCover;
    hook(shader);
  };
  // the hooks share one function body, so the program key must name the variant explicitly
  material.customProgramCacheKey = () => `sweepers:${key}`;
}

const detailTexture = (): THREE.Texture => detailLayerTexture(detailLayerSize());

/** Detail variants: the atlas as the colour map (alpha-tested leaf cards), the layer array, the SW_DETAIL define. */
function asDetail<T extends THREE.MeshStandardMaterial>(material: T): T {
  material.map = decalAtlasTexture();
  material.alphaTest = 0.5;
  material.defines = { ...material.defines, SW_DETAIL: '' };
  return material;
}

/** Wind sway of foliage (medium+): bends with the square of the height above 1.2 m, plus a leaf flutter. */
const SWAY_VERTEX = /* glsl */ `
float swSwayH = max(transformed.y - 1.2, 0.0);
#ifdef USE_INSTANCING
float swPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
#else
float swPhase = 0.0;
#endif
float swBend = 0.012 * swSwayH * swSwayH;
transformed.x += swBend * sin(uTime * 1.3 + swPhase) + 0.01 * swSwayH * sin(uTime * 5.3 + position.x * 4.0 + position.z * 3.0 + swPhase);
transformed.z += swBend * 0.6 * cos(uTime * 1.1 + swPhase * 1.7) + 0.01 * swSwayH * sin(uTime * 4.7 + position.y * 5.0 + swPhase);
`;

export type GroundKind = 'terrain' | 'road' | 'sidewalk' | 'path' | 'rail' | 'stairs';

const GROUND_BASE: Readonly<Record<GroundKind, { color: number; roughness: number; dirt: number }>> = {
  terrain: { color: 0xffffff, roughness: 0.95, dirt: 0.75 }, // vertex colours carry the base
  road: { color: 0x2b2c30, roughness: 0.9, dirt: 1 }, // clean dark asphalt
  sidewalk: { color: 0x8d8b86, roughness: 0.92, dirt: 0.9 },
  path: { color: 0x7a6a55, roughness: 1, dirt: 0.6 },
  rail: { color: 0x5b554e, roughness: 1, dirt: 0.8 },
  stairs: { color: 0x9a978f, roughness: 0.9, dirt: 0.8 }
};

/**
 * AsphaltCleaningShader (spec 18): grime, grease and slag noise in world XZ blended over the clean
 * base by the cleanliness mask (1 = clean); drizzle darkens the albedo and lowers the roughness.
 */
/** Texture layer of each ground kind on high/ultra (the terrain blends gravel into grass by its vertex colour). */
const GROUND_LAYER: Readonly<Record<GroundKind, DetailLayer>> = { terrain: 'gravel', road: 'asphalt', sidewalk: 'concrete', path: 'gravel', rail: 'gravel', stairs: 'concrete' };

export function groundMaterial(kind: GroundKind): THREE.Material {
  const pbr = sessionQuality().pbr;
  const layer = pbr && sessionQuality().detail ? GROUND_LAYER[kind] : null;
  const key = `ground.${kind}${pbr ? '.pbr' : ''}${layer ? '.hi' : ''}`;
  return AssetCache.get().material(key, () => {
    const base = GROUND_BASE[kind];
    const material = new THREE.MeshStandardMaterial({
      color: base.color,
      roughness: base.roughness,
      metalness: 0,
      vertexColors: kind === 'terrain',
      polygonOffset: kind !== 'terrain',
      polygonOffsetFactor: kind === 'terrain' ? 0 : -2,
      polygonOffsetUnits: kind === 'terrain' ? 0 : -2
    });
    const dirt = base.dirt.toFixed(2);
    if (pbr) material.defines = { ...material.defines, SW_PBR: '' };
    if (layer) material.defines = { ...material.defines, SW_DETAIL: '' };
    withWorldUniforms(material, key, (shader) => {
      if (layer) shader.uniforms.uSwDetail = { value: detailTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSwWorld;')
        .replace('#include <begin_vertex>', WORLD_POS_VERTEX);
      if (pbr) {
        // aggregate grain and a sparse crack network, sunk a few millimetres; rain rings in the puddles
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${BUMP_GLSL}\n${WEATHER_COMMON}${layer ? '\nuniform highp sampler2DArray uSwDetail;\nvec4 swT = vec4(0.5);\nfloat swTar = 0.0;' : ''}`)
          .replace('#include <normal_fragment_maps>', /* glsl */ `
#include <normal_fragment_maps>
float swCrack = 1.0 - smoothstep(0.0, 0.035, abs(swFbm(vSwWorld.xz * 0.45 + 31.0) - 0.5));
float swPuddle = smoothstep(0.56, 0.68, swFbm(vSwWorld.xz * 0.16 + 9.0)) * uRainIntensity;
vec2 swRc = floor(vSwWorld.xz * 1.6);
float swPh = fract(uTime * 0.9 + swHash(swRc));
float swRd = length(fract(vSwWorld.xz * 1.6) - 0.5 - (vec2(swHash(swRc + 3.1), swHash(swRc + 7.7)) - 0.5) * 0.5);
float swRing = sin((swRd - swPh * 0.5) * 70.0) * (1.0 - swPh) * (1.0 - smoothstep(0.0, 0.08, abs(swRd - swPh * 0.5)));
normal = swBump(-vViewPosition, normal, 0.004 * swNoise(vSwWorld.xz * 9.0) - 0.012 * swCrack + 0.0012 * swPuddle * swRing${layer ? ' + (swT.b - 0.5) * ' + glslFloat(LAYER_DEPTH_M[layer]) + ' * (1.0 - swPuddle)' : ''});
diffuseColor.rgb *= 1.0 - 0.2 * uWetness; // a wet surface is darker, its sky reflection carries it
diffuseColor.rgb *= 1.0 - 0.25 * swPuddle;
roughnessFactor = mix(roughnessFactor, 0.03, swPuddle);
${layer === 'asphalt' ? 'diffuseColor.rgb *= 1.0 - 0.25 * swCrack;\nroughnessFactor = mix(roughnessFactor, 0.35, max(swCrack, swTar) * (1.0 - uWetness));' : ''}
${WEATHER_GLSL.replace('uSnowCover *', 'uSnowCover * mix(0.25, 0.7, swClean) *') /* thin over dirt: sweeping must stay visible */}
`);
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSwWorld;\n${NOISE_GLSL}\nfloat swGrease = 0.0;`)
        .replace('#include <color_fragment>', /* glsl */ `
#include <color_fragment>
vec2 swXZ = vSwWorld.xz;
float swClean = texture2D(uSweepMask, (swXZ + ${MASK_HALF_EXTENT.toFixed(1)}) / ${(MASK_HALF_EXTENT * 2).toFixed(1)}).r;
float swGrime = swFbm(swXZ * 0.35);
float swGreaseN = smoothstep(0.6, 0.78, swFbm(swXZ * 0.11 + 17.0));
float swSlag = ${pbr ? 'smoothstep(0.6, 0.74, swFbm(swXZ * 4.5 + 2.0)) * 0.7' : 'step(0.82, swHash(floor(swXZ * 5.0)))'} * smoothstep(0.42, 0.7, swFbm(swXZ * 0.7 + 5.0));
vec3 swDirt = mix(diffuseColor.rgb * vec3(0.95, 0.85, 0.7) + vec3(0.09, 0.075, 0.05), vec3(0.2, 0.16, 0.11), swGrime * 0.85);
swDirt = mix(swDirt, vec3(0.025, 0.025, 0.03), swGreaseN * 0.85);
swDirt = mix(swDirt, vec3(${pbr ? '0.21, 0.12, 0.06' : '0.45, 0.22, 0.09'}), swSlag);
float swDirtAmt = clamp((1.0 - swClean) * 1.25 - 0.1 + (swGrime - 0.5) * 0.3, 0.0, 1.0) * ${dirt};
diffuseColor.rgb = mix(diffuseColor.rgb, swDirt, swDirtAmt);
diffuseColor.rgb *= 1.0 - 0.35 * uWetness;
swGrease = swGreaseN * swDirtAmt;${layer ? /* glsl */ `
swT = texture(uSwDetail, vec3(swXZ / ${glslFloat(LAYER_TILE_M[layer])}, ${glslFloat(layerCode(layer) - 1)}));
${kind === 'terrain' ? /* glsl */ `
float swGreen = smoothstep(0.004, 0.03, vColor.g - vColor.r);
vec4 swGrassT = texture(uSwDetail, vec3(swXZ / ${glslFloat(LAYER_TILE_M.grass)}, ${glslFloat(layerCode('grass') - 1)}));
// a second, wider sample hides the repeat; worn patches let the soil through the grass
float swWide = texture(uSwDetail, vec3(swXZ * 0.137, ${glslFloat(layerCode('gravel') - 1)})).r;
swGreen *= smoothstep(0.12, 0.45, swNoise(swXZ * 0.3 + 40.0));
swT = mix(swT, swGrassT, swGreen);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.86, 0.42), swGreen) * mix(0.72, 1.28, swWide);` : ''}
diffuseColor.rgb *= swT.r * 2.0;
${layer === 'asphalt' ? /* glsl */ `
// re-laid patches (darker, fresher binder) framed by glossy tar seams
vec2 swPf = fract(swXZ / vec2(4.3, 2.7));
float swPatch = step(0.78, swHash(floor(swXZ / vec2(4.3, 2.7)) + 5.3));
float swIn = step(0.12, swPf.x) * step(swPf.x, 0.86) * step(0.18, swPf.y) * step(swPf.y, 0.8);
float swIn2 = step(0.125, swPf.x) * step(swPf.x, 0.855) * step(0.19, swPf.y) * step(swPf.y, 0.79);
swTar = swPatch * (swIn - swIn2);
diffuseColor.rgb *= mix(1.0, 0.72, swPatch * swIn2) * (1.0 - 0.75 * swTar);` : ''}` : ''}
`)
        .replace('#include <roughnessmap_fragment>', /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.32, swGrease);
roughnessFactor = mix(roughnessFactor, 0.1, uWetness * (0.55 + 0.45 * swFbm(swXZ * 0.18 + 3.0)));${layer ? '\nroughnessFactor = clamp(roughnessFactor * swT.g * 2.0, 0.04, 1.0);' : ''}
`);
    });
    return material;
  });
}

/**
 * Plain lit material driven by vertex colours (most procedural parts). `detail` (high/ultra, detail geometry
 * only: its UVs point into the atlas) adds texture layers, decals and alpha-tested leaf cards.
 */
export function litMaterial(detail = false, snow = true): THREE.Material {
  return litVariant(detail, false, snow);
}

/** Tree canopies: the lit material with wind sway (medium+); low keeps the plain lit material. */
export function foliageMaterial(detail = false): THREE.Material {
  return litVariant(detail, true);
}

/** Shader text of a variant that snow never covers (litter and held tools must stay visible). */
const withoutSnow = (glsl: string): string => glsl.replace('uSnowCover *', '0.0 *');

function litVariant(detailWanted: boolean, sway: boolean, snow = true): THREE.Material {
  if (!sessionQuality().pbr) {
    return AssetCache.get().material('lit.vc', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 }));
  }
  const detail = detailWanted && sessionQuality().detail;
  const suffix = `${detail ? '.hi' : ''}${sway ? '.sway' : ''}${snow ? '' : '.nosnow'}`;
  return AssetCache.get().material(`lit.vc.pbr${suffix}`, () => {
    const material = withDefaultPbr(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 }));
    material.defines = { ...material.defines, SW_PBR: '' };
    if (detail) asDetail(material);
    if (detail && sway) material.side = THREE.DoubleSide; // leaf cards show from behind too
    withWorldUniforms(material, `lit.pbr${suffix}`, (shader) => {
      if (detail) shader.uniforms.uSwDetail = { value: detailTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `${PBR_VERTEX_COMMON}${sway ? '\nuniform float uTime;' : ''}${detail ? `\n${DETAIL_VERTEX_COMMON}` : ''}`)
        .replace('#include <begin_vertex>', PBR_VERTEX);
      if (sway) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_VERTEX}`);
      if (detail) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${DETAIL_VERTEX}`);
      // the crown's rounded normals must not flip on a card's back face
      if (detail && sway) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `${PBR_FRAGMENT_COMMON}${detail ? `\n${DETAIL_FRAGMENT_COMMON}` : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${detail ? `${PBR_COLOR.replaceAll('vSwPbr.z', 'fract(vSwPbr.z)')}\n${DETAIL_COLOR}` : PBR_COLOR}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${PBR_ROUGHNESS}${detail ? '\nroughnessFactor = clamp(roughnessFactor * swT.g * 2.0, 0.04, 1.0);' : ''}`)
        .replace('#include <metalnessmap_fragment>', PBR_METALNESS)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${detail ? 'normal = swBump(-vViewPosition, normal, (swT.b - 0.5) * swDepth);' : ''}\n${snow ? WEATHER_GLSL : withoutSnow(WEATHER_GLSL)}`);
    });
    return material;
  });
}

/** Weathered metal: vertex colour base, world-space rust patches, corrugation and drizzle sheen. */
export function rustMaterial(detailWanted = false, snow = true): THREE.Material {
  const pbr = sessionQuality().pbr;
  const detail = pbr && detailWanted && sessionQuality().detail;
  return AssetCache.get().material(pbr ? `rust.vc.pbr${detail ? '.hi' : ''}${snow ? '' : '.nosnow'}` : 'rust.vc', () => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.35 });
    if (pbr) {
      // the corrugation is relief (a bump) instead of a painted stripe
      withDefaultPbr(material).defines = { ...material.defines, SW_PBR: '' };
      if (detail) asDetail(material);
      withWorldUniforms(material, `rust.pbr${detail ? '.hi' : ''}${snow ? '' : '.nosnow'}`, (shader) => {
        if (detail) shader.uniforms.uSwDetail = { value: detailTexture() };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `${PBR_VERTEX_COMMON}${detail ? `\n${DETAIL_VERTEX_COMMON}` : ''}`)
          .replace('#include <begin_vertex>', PBR_VERTEX);
        if (detail) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${DETAIL_VERTEX}`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `${PBR_FRAGMENT_COMMON}${detail ? `\n${DETAIL_FRAGMENT_COMMON}` : ''}`)
          .replace('#include <color_fragment>', /* glsl */ `
#include <color_fragment>
float swRust = smoothstep(0.42, 0.75, swFbm(vSwWorld.xy * 0.6 + vSwWorld.zy * 0.45 + 11.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.2, 0.08) * (0.7 + 0.5 * swNoise(vSwWorld.xy * 4.0)), swRust * 0.85);
diffuseColor.rgb *= 1.0 - 0.25 * uWetness;
${detail ? `${PBR_COLOR.replaceAll('vSwPbr.z', 'fract(vSwPbr.z)')}\n${DETAIL_COLOR}` : PBR_COLOR}`)
          .replace('#include <roughnessmap_fragment>', /* glsl */ `
#include <roughnessmap_fragment>
${PBR_ROUGHNESS}
roughnessFactor = mix(roughnessFactor, 0.95, swRust * 0.7);
roughnessFactor = mix(roughnessFactor, 0.3, uWetness);
${detail ? 'roughnessFactor = clamp(roughnessFactor * swT.g * 2.0, 0.04, 1.0);' : ''}
`)
          .replace('#include <metalnessmap_fragment>', `${PBR_METALNESS}\nmetalnessFactor *= 1.0 - 0.6 * swRust;`)
          .replace('#include <normal_fragment_maps>', /* glsl */ `
#include <normal_fragment_maps>
normal = swBump(-vViewPosition, normal, 0.012 * sin((vSwWorld.x + vSwWorld.z) * 9.0)${detail ? ' + (swT.b - 0.5) * swDepth' : ''});
${snow ? WEATHER_GLSL : withoutSnow(WEATHER_GLSL)}
`);
      });
      return material;
    }
    withWorldUniforms(material, 'rust', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSwWorld;')
        .replace('#include <begin_vertex>', WORLD_POS_VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSwWorld;\n${NOISE_GLSL}`)
        .replace('#include <color_fragment>', /* glsl */ `
#include <color_fragment>
float swRust = smoothstep(0.42, 0.75, swFbm(vSwWorld.xy * 0.6 + vSwWorld.zy * 0.45 + 11.0));
float swCorr = 0.86 + 0.14 * sin((vSwWorld.x + vSwWorld.z) * 9.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.2, 0.08) * (0.7 + 0.5 * swNoise(vSwWorld.xy * 4.0)), swRust * 0.85) * swCorr;
diffuseColor.rgb *= 1.0 - 0.25 * uWetness;
`)
        .replace('#include <roughnessmap_fragment>', /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.3, uWetness);
`);
    });
    return material;
  });
}

/**
 * Prefab concrete panel block: the window grid comes from the box's metric local coordinates
 * (instance scale × unit position), so one material fits every block size. Windows light up at night
 * (hashed per window), the ground floor carries graffiti tags, the panels streak with weathering.
 */
export function panelMaterial(detailWanted = false): THREE.Material {
  const pbr = sessionQuality().pbr;
  const detail = pbr && detailWanted && sessionQuality().detail;
  return AssetCache.get().material(pbr ? `panel10.facade.pbr${detail ? '.hi' : ''}` : 'panel10.facade', () => {
    const material = new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.93, metalness: 0 });
    if (pbr) material.defines = { ...material.defines, SW_PBR: '' };
    if (detail) material.defines = { ...material.defines, SW_DETAIL: '' };
    withWorldUniforms(material, pbr ? `panel.pbr${detail ? '.hi' : ''}` : 'panel', (shader) => {
      if (detail) shader.uniforms.uSwDetail = { value: detailTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSwLocal;\nvarying vec3 vSwNormal;\nvarying float vSwSeed;')
        .replace('#include <begin_vertex>', /* glsl */ `
#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 swScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vSwSeed = fract(instanceMatrix[3].x * 0.131 + instanceMatrix[3].z * 0.717);
#else
vec3 swScale = vec3(1.0);
vSwSeed = 0.37;
#endif
vSwLocal = position * swScale;
vSwNormal = normal;
`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSwLocal;\nvarying vec3 vSwNormal;\nvarying float vSwSeed;\n${NOISE_GLSL}\nfloat swLit = 0.0;`)
        .replace('#include <color_fragment>', /* glsl */ `
#include <color_fragment>
if (abs(vSwNormal.y) < 0.5) {
  float u = abs(vSwNormal.x) > 0.5 ? vSwLocal.z : vSwLocal.x;
  float v = vSwLocal.y;
  vec2 cell = vec2(floor(u / 3.0), floor(v / 2.8));
  vec2 f = vec2(fract(u / 3.0), fract(v / 2.8));
  float seam = step(f.x, 0.012) + step(f.y, 0.02);
  float streak = swNoise(vec2(u * 1.7, v * 0.12 + vSwSeed * 40.0));
  diffuseColor.rgb *= 0.86 + 0.18 * swNoise(cell * 0.7 + vSwSeed * 9.0) - 0.16 * smoothstep(0.55, 0.9, streak);
  diffuseColor.rgb *= 1.0 - 0.35 * clamp(seam, 0.0, 1.0);
  float isWindow = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.82) * step(2.8, v);
  float h = swHash(cell + vSwSeed * 31.0 + sign(vSwNormal.x + vSwNormal.z) * 7.0);
  vec3 glass = mix(vec3(0.09, 0.11, 0.14), vec3(0.32, 0.29, 0.22), step(0.8, h) * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, isWindow);
  swLit = isWindow * step(0.5, h) * uNight;
  float tagZone = 1.0 - step(2.3, v);
  float tag = smoothstep(0.62, 0.66, swFbm(vec2(u * 0.9, v * 1.3) + vSwSeed * 13.0)) * step(0.45, swHash(vec2(floor(u / 4.0), vSwSeed)));
  vec3 tagColor = 0.5 + 0.5 * cos(6.2831 * (swHash(vec2(floor(u / 4.0), 3.0)) + vec3(0.0, 0.33, 0.67)));
  diffuseColor.rgb = mix(diffuseColor.rgb, tagColor, tag * tagZone);
}
diffuseColor.rgb *= 1.0 - 0.2 * uWetness;
`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += swLit * ${pbr ? 'swGlow' : 'vec3(1.0, 0.72, 0.38)'} * 1.4;
`);
      if (pbr) {
        // the seed feeds a hash: interpolation error would give every pixel of a window its own dice roll
        shader.vertexShader = shader.vertexShader.replace('varying float vSwSeed;', 'flat varying float vSwSeed;');
        shader.fragmentShader = shader.fragmentShader.replace('varying float vSwSeed;', 'flat varying float vSwSeed;');
        // glass panes reflect the sky; seams and windows are recessed, the concrete has pores
        shader.fragmentShader = shader.fragmentShader
          .replace('float swLit = 0.0;', `float swLit = 0.0;\nvec3 swGlow = vec3(0.0);\nfloat swWin = 0.0;\nfloat swH = 0.0;\nfloat swPR = 1.0;\n${BUMP_GLSL}\n${WEATHER_COMMON}${detail ? '\nuniform highp sampler2DArray uSwDetail;' : ''}`)
          .replace('swLit = isWindow * step(0.5, h) * uNight;', /* glsl */ `// two in five flats are lit, each with its own lamp colour, brightness and half-drawn curtain
  swLit = isWindow * step(0.6, h) * uNight * (0.2 + 0.6 * fract(h * 17.0)) * mix(1.0, 0.45, step(fract(h * 53.0) * 0.8, abs(f.x - 0.5) * 2.0));
  swGlow = mix(vec3(1.0, 0.55, 0.22), vec3(0.95, 0.85, 0.68), fract(h * 29.0));
  swWin = isWindow;
  swH = -0.02 * clamp(seam, 0.0, 1.0) - 0.05 * isWindow + 0.003 * swNoise(vec2(u, v) * 7.0);${detail ? /* glsl */ `
  // prefab concrete texture, light window frames with a mullion, frames less recessed than the glass
  float swFrame = isWindow * (1.0 - step(0.215, f.x) * step(f.x, 0.785) * step(0.32, f.y) * step(f.y, 0.8) * step(0.006, abs(f.x - 0.5)));
  diffuseColor.rgb *= mix(swPT.r * 2.0, 1.0, isWindow);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.72, 0.68), swFrame);
  diffuseColor.rgb *= 1.0 - 0.18 * (1.0 - isWindow) * step(f.y, 0.3) * (1.0 - smoothstep(0.0, 0.3, f.y)) * step(0.2, f.x) * step(f.x, 0.8);
  swLit *= 1.0 - swFrame;
  swWin = isWindow * (1.0 - swFrame);
  swPR = mix(swPT.g * 2.0, 0.6, isWindow);
  swH += 0.03 * swFrame + (swPT.b - 0.5) * ${glslFloat(LAYER_DEPTH_M.concrete)} * (1.0 - isWindow);` : ''}`)
          .replace('if (abs(vSwNormal.y) < 0.5) {', `${detail ? `// sampled outside the branch: implicit derivatives are undefined inside it
vec4 swPT = texture(uSwDetail, vec3((abs(vSwNormal.x) > 0.5 ? vSwLocal.zy : vSwLocal.xy) / ${glslFloat(LAYER_TILE_M.concrete)}, ${glslFloat(layerCode('concrete') - 1)}));
` : ''}if (abs(vSwNormal.y) < 0.5) {`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * swPR, 0.05, swWin);')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = swBump(-vViewPosition, normal, swH);\n${WEATHER_GLSL}`);
      }
    });
    return material;
  });
}

/** Lamp heads, window bands and aviation lights: dim by day, glowing at night (sodium #FF9900). */
export function nightGlowMaterial(): THREE.Material {
  return AssetCache.get().material('glow.night', () => {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    withWorldUniforms(material, 'glow', (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uNight;`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.18, 1.6, uNight);');
    });
    return material;
  });
}

/** Unlit, instance-coloured (hex beacons, surface highlights). */
export function beaconMaterial(): THREE.Material {
  return AssetCache.get().material('beacon', () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
}

/** 7-segment glyph bits: a b c d e f g. */
const SEGMENTS: Readonly<Record<string, number>> = {
  '0': 0b1111110,
  '1': 0b0110000,
  '2': 0b1101101,
  '3': 0b1111001,
  '4': 0b0110011,
  '5': 0b1011011,
  '6': 0b1011111,
  '7': 0b1110000,
  '8': 0b1111111,
  '9': 0b1111011,
  '-': 0b0000001,
  ' ': 0
};

/** Rasterises `text` as green 7-segment digits on a black board (DataTexture, no canvas needed). */
export function sevenSegmentTexture(text: string): THREE.DataTexture {
  const digitW = 20;
  const width = digitW * text.length + 8;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = 6;
    data[i * 4 + 1] = 14;
    data[i * 4 + 2] = 8;
    data[i * 4 + 3] = 255;
  }
  const rect = (x0: number, y0: number, w: number, h: number): void => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        // DataTexture row 0 is the bottom row of the image
        const i = ((height - 1 - y) * width + x) * 4;
        data[i] = 40;
        data[i + 1] = 255;
        data[i + 2] = 90;
      }
    }
  };
  [...text].forEach((ch, n) => {
    const bits = SEGMENTS[ch] ?? 0;
    const x = 6 + n * digitW;
    const on = (bit: number): boolean => (bits & (1 << (6 - bit))) !== 0;
    if (on(0)) rect(x + 2, 3, 10, 2); // a
    if (on(1)) rect(x + 12, 5, 2, 10); // b
    if (on(2)) rect(x + 12, 17, 2, 10); // c
    if (on(3)) rect(x + 2, 27, 10, 2); // d
    if (on(4)) rect(x, 17, 2, 10); // e
    if (on(5)) rect(x, 5, 2, 10); // f
    if (on(6)) rect(x + 2, 15, 10, 2); // g
  });
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Weighbridge LED board: "0000" kg until Phase E drives it. */
export function ledMaterial(): THREE.Material {
  const cache = AssetCache.get();
  return cache.material('led.display', () =>
    new THREE.MeshBasicMaterial({ map: cache.texture('tex.led.idle', () => sevenSegmentTexture('0000')), toneMapped: false }));
}

function stripeTexture(a: number, b: number): THREE.DataTexture {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  const data = new Uint8Array(8 * 4);
  for (let i = 0; i < 8; i++) {
    const c = i < 4 ? ca : cb;
    data[i * 4] = Math.round(c.r * 255);
    data[i * 4 + 1] = Math.round(c.g * 255);
    data[i * 4 + 2] = Math.round(c.b * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 8, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Yellow/black hazard tape; uv.x runs in metres along the tape (one stripe pair per 0.6 m). */
export function hazardTapeMaterial(): THREE.Material {
  const cache = AssetCache.get();
  return cache.material('hazard.tape', () => {
    const map = cache.texture('tex.hazard', () => stripeTexture(0xffcc00, 0x111111));
    map.repeat.set(1 / 0.6, 1);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.6, side: THREE.DoubleSide });
  });
}

export const SURFACE_STYLE = {
  wet: { color: 0x1d2630, roughness: 0.05, opacity: 0.55 },
  mud: { color: 0x4a3622, roughness: 1, opacity: 0.85 },
  grease: { color: 0x0c0c0e, roughness: 0.18, opacity: 0.85 },
  acid: { color: 0x7fd12a, roughness: 0.3, opacity: 0.7 }
} as const;

/** Decal for a layout surface patch. */
export function surfaceMaterial(kind: keyof typeof SURFACE_STYLE): THREE.Material {
  return AssetCache.get().material(`surface.${kind}`, () => {
    const s = SURFACE_STYLE[kind];
    return new THREE.MeshStandardMaterial({
      color: s.color,
      roughness: s.roughness,
      metalness: kind === 'grease' ? 0.2 : 0,
      transparent: true,
      opacity: s.opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      emissive: kind === 'acid' ? 0x2a5a08 : 0x000000
    });
  });
}

// Az ambient forgalom és a járókelők modelljei (PartsBuilder) és közös anyaguk. A csúcsszín jelöli a
// részt: fehér = fényezés (példányszín szorozza), lámpaszínek = éjjel világító emisszió, a végtagok a
// gyalogos-shaderben lengenek. Fiktív, általános festés: se logó, se rendszám.
import * as THREE from 'three';
import { AssetCache } from '../../engine/AssetCache';
import { PartsBuilder, type PbrPreset } from '../geometryKit';
import { WORLD_UNIFORMS } from '../materials';

/** Painted parts: multiplied by the instance colour (livery / clothes). */
const PAINT = 0xffffff;
/** Painted and swinging (pedestrian arms). */
const ARM = 0xfefefe;
/** Swinging, not painted (trousers). */
const LEG = 0x2a2e38;
const HEAD = 0xfff1c8;
const TAIL = 0xd81e14;
const SIGN = 0xffb347;
const GLASS = 0x1f2a33;
const RUBBER = 0x1c1c1c;
const TRIM = 0x3a3e45;
const SKIN = 0xd9a77f;

/** aKind bits: 1 painted, 2 light, 4 limb. */
const KIND = new Map<number, number>([[PAINT, 1], [ARM, 5], [LEG, 4], [HEAD, 2], [TAIL, 2], [SIGN, 2]]);
const PBR_OF = new Map<number, PbrPreset>([[PAINT, 'paint'], [GLASS, 'glass'], [RUBBER, 'rubber'], [TRIM, 'steel'], [ARM, 'cloth'], [LEG, 'cloth']]);

const tmp = new THREE.Color();

function tagged(b: PartsBuilder): THREE.BufferGeometry {
  const g = b.build();
  const color = g.getAttribute('color');
  const kind = new Float32Array(color.count);
  for (let i = 0; i < color.count; i++) kind[i] = KIND.get(tmp.setRGB(color.getX(i), color.getY(i), color.getZ(i)).getHex()) ?? 0;
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  return g;
}

const builder = (): PartsBuilder => new PartsBuilder((c) => PBR_OF.get(c) ?? 'default');

function wheels(b: PartsBuilder, r: number, w: number, x: number, zs: readonly number[]): void {
  for (const z of zs) for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(r, r, w, 12), RUBBER, { x: s * x, y: r, z, rz: Math.PI / 2 });
}

function lights(b: PartsBuilder, halfW: number, y: number, front: number, back: number): void {
  for (const s of [-1, 1]) {
    b.box(0.3, 0.14, 0.05, HEAD, { x: s * halfW, y, z: front });
    b.box(0.26, 0.12, 0.05, TAIL, { x: s * halfW, y, z: back });
  }
}

/** Generic hatchback, 4.1 m, forward = +z. */
export function carGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.car', () => {
    const b = builder();
    b.box(1.7, 0.62, 4.1, PAINT, { y: 0.62 });
    b.box(1.5, 0.52, 2.1, GLASS, { y: 1.18, z: -0.25 });
    b.box(1.46, 0.06, 1.8, PAINT, { y: 1.46, z: -0.3 });
    b.box(1.74, 0.16, 0.12, TRIM, { y: 0.4, z: 2.06 });
    b.box(1.74, 0.16, 0.12, TRIM, { y: 0.4, z: -2.06 });
    wheels(b, 0.31, 0.2, 0.78, [1.3, -1.3]);
    lights(b, 0.58, 0.72, 2.06, -2.06);
    return tagged(b);
  });
}

/** Articulated-free city bus, 11.5 m: window band, destination display. */
export function busGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.bus', () => {
    const b = builder();
    b.box(2.5, 2.5, 11.5, PAINT, { y: 1.65 });
    for (const s of [-1, 1]) b.box(0.04, 0.95, 9.6, GLASS, { x: s * 1.26, y: 2.15, z: -0.6 });
    b.box(2.3, 1.2, 0.05, GLASS, { y: 2.0, z: 5.76 });
    b.box(1.6, 0.24, 0.05, SIGN, { y: 2.78, z: 5.77 });
    b.box(2.2, 0.25, 6, TRIM, { y: 3.0, z: -1 });
    wheels(b, 0.5, 0.3, 1.1, [3.6, -2.9]);
    lights(b, 0.95, 0.75, 5.76, -5.76);
    return tagged(b);
  });
}

/** Two-section low-floor tram, 24 m, with pantograph. */
export function tramGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.tram', () => {
    const b = builder();
    for (const z of [-6.1, 6.1]) {
      b.box(2.35, 2.7, 11.6, PAINT, { y: 1.75, z });
      for (const s of [-1, 1]) b.box(0.04, 1.0, 10.4, GLASS, { x: s * 1.18, y: 2.1, z });
    }
    b.box(2.2, 2.4, 0.6, TRIM, { y: 1.75 });
    for (const s of [-1, 1]) {
      b.box(2.1, 1.1, 0.05, GLASS, { y: 2.2, z: s * 11.92 });
      b.box(1.4, 0.22, 0.05, SIGN, { y: 2.95, z: s * 11.93 });
      b.box(0.28, 0.14, 0.05, HEAD, { x: -0.8, y: 0.75, z: s * 11.92 });
      b.box(0.28, 0.14, 0.05, s > 0 ? HEAD : TAIL, { x: 0.8, y: 0.75, z: s * 11.92 });
    }
    // pantograph: base, arm, contact shoe (reaches the 5.6 m wire)
    b.box(0.9, 0.12, 1.2, TRIM, { y: 3.16, z: 3 });
    b.box(0.08, 2.0, 0.08, TRIM, { y: 4.1, z: 3.3, rx: 0.5 });
    b.box(1.4, 0.06, 0.1, TRIM, { y: 5.05, z: 3.75 });
    return tagged(b);
  });
}

/** A walker, 1.75 m: swinging legs (trousers) and arms (painted with the jacket), skin head. */
export function pedGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.ped', () => {
    const b = builder();
    for (const s of [-1, 1]) {
      b.box(0.15, 0.86, 0.17, LEG, { x: s * 0.1, y: 0.43 });
      b.box(0.09, 0.62, 0.1, ARM, { x: s * 0.255, y: 1.12 });
    }
    b.box(0.4, 0.62, 0.23, PAINT, { y: 1.15 });
    b.sphere(0.115, SKIN, { y: 1.6 }, 8, 6);
    return tagged(b);
  });
}

const WALK_VERTEX = /* glsl */ `
#include <begin_vertex>
if (aKind > 3.5) {
  // legs swing about the hip, arms opposite about the shoulder
  bool leg = position.y < 0.9;
  float pivot = leg ? 0.86 : 1.42;
  float a = sin(uTime * 6.5 + aPhase) * (leg ? 0.42 : -0.34) * sign(position.x);
  float dy = position.y - pivot;
  transformed.z += -dy * sin(a);
  transformed.y = pivot + dy * cos(a);
}
transformed.y += abs(sin(uTime * 6.5 + aPhase)) * 0.03;
`;

/** Shared material of traffic (`walk` false) and walkers (`walk` true). */
export function lifeMaterial(walk: boolean): THREE.Material {
  const key = walk ? 'life.walk' : 'life.vehicle';
  return AssetCache.get().material(key, () => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = WORLD_UNIFORMS.uNight;
      shader.uniforms.uTime = WORLD_UNIFORMS.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aKind;\nuniform float uTime;\nvarying float vLight;\n${walk ? '#define aPhase (float(gl_InstanceID) * 2.399)' : ''}`)
        .replace('#include <color_vertex>', `vColor = vec3(1.0);
#ifdef USE_COLOR
vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
if (mod(aKind, 2.0) > 0.5) vColor *= instanceColor;
#endif
vLight = step(1.5, mod(aKind, 4.0));`)
        .replace('#include <begin_vertex>', walk ? WALK_VERTEX : '#include <begin_vertex>');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vLight;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vLight * (0.15 + 2.6 * uNight);');
    };
    material.customProgramCacheKey = () => `sweepers:${key}`;
    return material;
  });
}

/** Liveries (generic, no brand) and clothes; picked per instance. */
export const CAR_PAINTS = [0xc8ccd2, 0x9a1f1f, 0x1f3f8a, 0xe9e4d6, 0x2f5d3a, 0x58595c, 0xd8b23a, 0x7b8aa0, 0x16181c, 0xa45a28];
export const BUS_PAINTS = [0xf2c230, 0xeef0f2, 0x2a64b4];
export const TRAM_PAINTS = [0xf4f4f0, 0xe7c63a];
export const CLOTHES = [0x3b4a6b, 0x7a2e2e, 0x2f4f3a, 0x6b6b6b, 0xa88a5a, 0x1f2633, 0x8a5aa0, 0xc96f2a, 0x4f7fa8, 0xb0a99a];

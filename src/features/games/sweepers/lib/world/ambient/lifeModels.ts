// Az ambient forgalom és a járókelők modelljei (PartsBuilder) és közös anyaguk. A csúcsszín jelöli a
// részt: fehér = fényezés (példányszín szorozza), lámpaszínek = éjjel világító emisszió, a végtagok a
// gyalogos-shaderben lengenek. Fiktív, általános festés: se logó, se rendszám.
import * as THREE from 'three';
import { AssetCache } from '../../engine/AssetCache';
import { PartsBuilder, chamferBox, type PbrPreset } from '../geometryKit';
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
const PBR_OF = new Map<number, PbrPreset>([[PAINT, 'paint'], [GLASS, 'glass'], [RUBBER, 'rubber'], [TRIM, 'plastic'], [0xb8bcc2, 'chrome'], [ARM, 'cloth'], [LEG, 'cloth']]);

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

const PLATE = 0xe8e8e2;
const CHROME = 0xb8bcc2;
const HAIR = 0x3a2a20;
const SHOE = 0x17181b;

/** Body shell with a 6 cm bevel (only the big panels: background traffic must stay light). */
const shell = (w: number, h: number, d: number): THREE.BufferGeometry => chamferBox(w, h, d, 0.06, 0.06, 0.06);

/** Box whose top is shrunk to (tw, td) and shifted by `dz`: car bodies and cabins. */
function wedge(w: number, h: number, d: number, tw: number, td: number, dz: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, (p.getX(i) / w) * tw, p.getY(i), (p.getZ(i) / d) * td + dz);
  g.computeVertexNormals();
  return g;
}

function rims(b: PartsBuilder, r: number, x: number, zs: readonly number[]): void {
  for (const z of zs) for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(r, r, 0.04, 12), CHROME, { x: s * x, y: r * 1.6, z, rz: Math.PI / 2 });
}

/** Generic hatchback, 4.1 m, forward = +z. */
export function carGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.car', () => {
    const b = builder();
    b.add(shell(1.7, 0.4, 4.0), PAINT, { y: 0.5 }); // sills and doors
    b.add(wedge(1.7, 0.22, 4.0, 1.56, 3.8, -0.02), PAINT, { y: 0.81 }); // shoulder, bonnet, boot
    b.add(wedge(1.5, 0.5, 2.55, 1.2, 1.55, -0.2), GLASS, { y: 1.16, z: -0.35 });
    b.box(1.18, 0.05, 1.5, PAINT, { y: 1.42, z: -0.55 });
    for (const s of [-1, 1]) {
      // B pillar, door seams and handles, mirror, wheel arches
      b.box(0.05, 0.5, 0.09, PAINT, { x: s * 0.68, y: 1.16, z: -0.45, rz: s * 0.29 });
      for (const z of [0.62, -0.42, -1.2]) b.box(0.012, 0.42, 0.014, RUBBER, { x: s * 0.85, y: 0.62, z });
      for (const z of [-0.25, -1.05]) b.box(0.03, 0.03, 0.16, CHROME, { x: s * 0.855, y: 0.76, z });
      b.box(0.16, 0.11, 0.09, RUBBER, { x: s * 0.88, y: 0.99, z: 0.55 });
      for (const z of [1.3, -1.3]) b.add(new THREE.CylinderGeometry(0.37, 0.37, 0.02, 16), RUBBER, { x: s * 0.85, y: 0.36, z, rz: Math.PI / 2 });
    }
    b.box(1.72, 0.18, 0.14, TRIM, { y: 0.4, z: 2.0 });
    b.box(1.72, 0.18, 0.14, TRIM, { y: 0.4, z: -2.0 });
    b.box(0.7, 0.12, 0.03, RUBBER, { y: 0.66, z: 2.01 }); // grille
    for (const z of [2.08, -2.08]) b.box(0.5, 0.11, 0.02, PLATE, { y: 0.4, z });
    wheels(b, 0.31, 0.2, 0.78, [1.3, -1.3]);
    rims(b, 0.19, 0.875, [1.3, -1.3]);
    lights(b, 0.62, 0.68, 2.01, -2.01);
    return tagged(b);
  });
}

/** Articulated-free city bus, 11.5 m: glazed sides with doors on the kerb side (-x), destination display. */
export function busGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.bus', () => {
    const b = builder();
    b.add(shell(2.5, 1.2, 11.5), PAINT, { y: 1.0 });
    b.box(2.44, 1.1, 11.4, GLASS, { y: 2.1 });
    b.add(shell(2.5, 0.34, 11.5), PAINT, { y: 2.8 });
    b.box(2.52, 0.12, 11.3, TRIM, { y: 0.42 }); // skirt
    for (const s of [-1, 1]) for (let i = 0; i <= 7; i++) b.box(0.06, 1.12, i % 7 === 0 ? 0.3 : 0.09, i % 7 === 0 ? PAINT : RUBBER, { x: s * 1.22, y: 2.1, z: -5.55 + i * 1.586 });
    for (const z of [4.6, 0.4, -4.4]) {
      b.box(0.04, 2.1, 1.25, GLASS, { x: -1.25, y: 1.5, z });
      for (const dz of [-0.64, 0, 0.64]) b.box(0.05, 2.15, 0.05, RUBBER, { x: -1.26, y: 1.5, z: z + dz });
    }
    b.box(2.2, 0.85, 0.06, PAINT, { y: 1.95, z: -5.74 });
    b.box(1.7, 0.7, 0.04, GLASS, { y: 2.2, z: -5.78 }); // rear window, engine grille
    for (let i = 0; i < 5; i++) b.box(1.5, 0.04, 0.03, RUBBER, { y: 0.95 + i * 0.09, z: -5.77 });
    b.box(1.7, 0.26, 0.05, SIGN, { y: 2.8, z: 5.77 });
    b.box(0.5, 0.11, 0.02, PLATE, { y: 0.55, z: -5.77 });
    for (const z of [5.75, -5.75]) b.box(2.5, 0.24, 0.12, TRIM, { y: 0.5, z });
    for (const s of [-1, 1]) {
      b.box(0.3, 0.04, 0.04, RUBBER, { x: s * 1.35, y: 2.5, z: 5.75 });
      b.box(0.1, 0.42, 0.2, RUBBER, { x: s * 1.48, y: 2.25, z: 5.78 });
      b.box(0.05, 1.0, 0.03, RUBBER, { x: s * 0.5, y: 1.75, z: 5.76, rz: s * 0.7 }); // wipers
      for (const z of [3.6, -2.9]) b.add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 18), RUBBER, { x: s * 1.255, y: 0.55, z, rz: Math.PI / 2 });
    }
    b.box(1.9, 0.26, 2.4, TRIM, { y: 3.08, z: -2.5 }); // roof units
    b.box(1.6, 0.18, 1.2, TRIM, { y: 3.04, z: 2 });
    wheels(b, 0.5, 0.3, 1.13, [3.6, -2.9]);
    rims(b, 0.3, 1.28, [3.6, -2.9]);
    lights(b, 0.95, 0.8, 5.77, -5.78);
    return tagged(b);
  });
}

/** Two-section low-floor tram, 24 m, with pantograph. */
export function tramGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.tram', () => {
    const b = builder();
    for (const z of [-6.1, 6.1]) {
      b.add(shell(2.35, 1.2, 11.6), PAINT, { y: 1.05, z });
      b.box(2.29, 1.2, 11.5, GLASS, { y: 2.2, z });
      b.add(shell(2.35, 0.36, 11.6), PAINT, { y: 2.95, z });
      b.box(2.1, 0.4, 10.6, RUBBER, { y: 0.3, z });
      for (const s of [-1, 1]) {
        for (let i = 0; i <= 7; i++) b.box(0.06, 1.2, i % 7 === 0 ? 0.35 : 0.1, i % 7 === 0 ? PAINT : RUBBER, { x: s * 1.145, y: 2.2, z: z - 5.6 + i * 1.6 });
        for (const dz of [-2.4, 2.4]) for (const e of [-0.62, 0, 0.62]) b.box(0.05, 2.2, 0.05, RUBBER, { x: s * 1.18, y: 1.6, z: z + dz + e });
      }
      b.box(1.6, 0.3, 3, TRIM, { y: 3.26, z: z - 1.5 });
    }
    for (let i = 0; i < 5; i++) b.box(i % 2 ? 2.05 : 2.25, 2.5, 0.12, RUBBER, { y: 1.75, z: -0.24 + i * 0.12 }); // bellows
    for (const s of [-1, 1]) {
      b.box(2.1, 1.1, 0.05, GLASS, { y: 2.2, z: s * 11.92 });
      b.box(1.4, 0.22, 0.05, SIGN, { y: 2.95, z: s * 11.93 });
      b.box(2.3, 0.3, 0.16, TRIM, { y: 0.5, z: s * 11.9 });
      b.box(0.28, 0.14, 0.05, HEAD, { x: -0.8, y: 0.85, z: s * 11.92 });
      b.box(0.28, 0.14, 0.05, s > 0 ? HEAD : TAIL, { x: 0.8, y: 0.85, z: s * 11.92 });
    }
    // pantograph: base, arm, contact shoe (reaches the 5.6 m wire)
    b.box(0.9, 0.12, 1.2, TRIM, { y: 3.2, z: 3 });
    b.box(0.08, 2.0, 0.08, TRIM, { y: 4.1, z: 3.3, rx: 0.5 });
    b.box(1.4, 0.06, 0.1, TRIM, { y: 5.05, z: 3.75 });
    return tagged(b);
  });
}

/** A walker, 1.75 m: swinging legs (trousers) and arms (painted with the jacket), skin head. */
export function pedGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.ped', () => {
    const b = builder();
    const limb = (r: number, len: number): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, 1, 6);
    for (const s of [-1, 1]) {
      b.add(limb(0.075, 0.66), LEG, { x: s * 0.095, y: 0.47 });
      b.add(limb(0.048, 0.46), ARM, { x: s * 0.235, y: 1.14 });
    }
    b.add(wedge(0.32, 0.56, 0.2, 0.4, 0.22, 0), PAINT, { y: 1.13 });
    b.add(limb(0.1, 0.2), PAINT, { y: 1.4, rz: Math.PI / 2, sx: 0.8 }); // shoulders
    b.add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 7), SKIN, { y: 1.5 });
    b.sphere(0.105, SKIN, { y: 1.62, sy: 1.15 }, 7, 5);
    b.sphere(0.112, HAIR, { y: 1.655, z: -0.015, sy: 0.95 }, 6, 4);
    b.box(0.3, 0.08, 0.21, SHOE, { y: 0.86 }); // belt line hides the hip joint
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
        .replace('#include <common>', `#include <common>\nattribute float aKind;\nattribute vec3 pbr;\nvarying vec2 vPbr;\nuniform float uTime;\nvarying float vLight;\n${walk ? '#define aPhase (float(gl_InstanceID) * 2.399)' : ''}`)
        .replace('#include <color_vertex>', `vColor = vec3(1.0);
#ifdef USE_COLOR
vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
if (mod(aKind, 2.0) > 0.5) vColor *= instanceColor;
#endif
vLight = step(1.5, mod(aKind, 4.0));
vPbr = pbr.xy;`)
        .replace('#include <begin_vertex>', walk ? WALK_VERTEX : '#include <begin_vertex>');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vLight;\nvarying vec2 vPbr;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vPbr.x > 0.0) roughnessFactor = vPbr.x;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vPbr.x > 0.0) metalnessFactor = vPbr.y;')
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

// Procedurális geometria-építő: primitívek összefésülése egyetlen, csúcsszínezett BufferGeometryvé
// (egy anyag + egy rajzolás alkatrészenként).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();

/**
 * Surface presets `[roughness, metalness, wear]`, written per vertex as the `pbr` attribute and read by the
 * lit / rust materials on medium+ quality. Roughness 0 means "keep the material's own" (lit: .82 / .05, today).
 */
export const PBR = {
  default: [0, 0, 0.5],
  paint: [0.42, 0, 0.4],
  glass: [0.06, 0, 0],
  rubber: [0.93, 0, 0.6],
  steel: [0.45, 0.9, 0.5],
  galvanised: [0.38, 0.85, 0.35],
  chrome: [0.15, 1, 0.1],
  copper: [0.35, 0.9, 0.4],
  rust: [0.85, 0.3, 0.9],
  concrete: [0.93, 0, 0.7],
  wood: [0.8, 0, 0.6],
  plastic: [0.55, 0, 0.4],
  cloth: [0.95, 0, 0.3],
  hivis: [0.35, 0, 0.2]
} as const satisfies Record<string, readonly [number, number, number]>;
export type PbrPreset = keyof typeof PBR;

/** Vehicles and robots share one palette: glass, steel frames, rubber, galvanised trim; the rest is paint. */
const MACHINE_PBR = new Map<number, PbrPreset>([[0x9fc5e8, 'glass'], [0x3a3e45, 'steel'], [0x6b7078, 'galvanised'], [0x8a8f96, 'galvanised'], [0x1c1c1c, 'rubber']]);
export const machinePbr = (color: number): PbrPreset => MACHINE_PBR.get(color) ?? 'paint';

export interface PartTransform {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly sx?: number;
  readonly sy?: number;
  readonly sz?: number;
  /** Surface preset of this part (default: the builder's `presetOf(color)`). */
  readonly pbr?: PbrPreset;
}

/** Collects coloured primitives and merges them into one geometry with position/normal/uv/color/pbr. */
export class PartsBuilder {
  readonly #parts: THREE.BufferGeometry[] = [];
  readonly #presetOf: (color: number) => PbrPreset;

  /** `presetOf` tags parts by colour (e.g. an archetype's palette); an explicit `t.pbr` wins. */
  constructor(presetOf: (color: number) => PbrPreset = () => 'default') {
    this.#presetOf = presetOf;
  }

  add(geometry: THREE.BufferGeometry, color: number, t: PartTransform = {}): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    tmpEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpMatrix.compose(tmpPos.set(t.x ?? 0, t.y ?? 0, t.z ?? 0), tmpQuat, tmpScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
    g.applyMatrix4(tmpMatrix);
    tmpColor.setHex(color, THREE.SRGBColorSpace);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const [rough, metal, wear] = PBR[t.pbr ?? this.#presetOf(color)];
    const pbr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pbr[i * 3] = rough;
      pbr[i * 3 + 1] = metal;
      pbr[i * 3 + 2] = wear;
    }
    // every part carries it, so mergeGeometries always sees the same attribute set
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(pbr, 3));
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color' && name !== 'pbr') g.deleteAttribute(name);
    }
    this.#parts.push(g);
    return this;
  }

  /** Box centred at (x, y, z) with size (w, h, d). */
  box(w: number, h: number, d: number, color: number, t: PartTransform = {}): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, t);
  }

  /** Cylinder whose base sits at y (axis vertical unless rotated). */
  cyl(rTop: number, rBottom: number, h: number, color: number, t: PartTransform = {}, segments = 10): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, segments).translate(0, h / 2, 0), color, t);
  }

  sphere(r: number, color: number, t: PartTransform = {}, w = 10, h = 8): this {
    return this.add(new THREE.SphereGeometry(r, w, h), color, t);
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.#parts, false);
    for (const p of this.#parts) p.dispose();
    this.#parts.length = 0;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
}

/** Deterministic 0..1 hash of a string id (stable per building across clients). */
export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = Math.floor(seed * 4294967296) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Uploads only the first `count` instances of `mesh` (matrix, and colour when present): without update
 * ranges three r170 re-sends the whole capacity. Nothing is sent for an empty mesh (it is not drawn).
 */
export function uploadInstances(mesh: THREE.InstancedMesh, count: number): void {
  if (count <= 0) return;
  for (const [attr, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) {
    if (!attr) continue;
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * size);
    attr.needsUpdate = true;
  }
}

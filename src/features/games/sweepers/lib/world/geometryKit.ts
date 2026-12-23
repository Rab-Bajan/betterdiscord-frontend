// Procedurális geometria-építő: primitívek összefésülése egyetlen, csúcsszínezett BufferGeometryvé
// (egy anyag + egy rajzolás alkatrészenként).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { sessionQuality } from '../engine/quality';
import { WHITE_UV, layerCode, type DetailLayer } from './detailTextures';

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
  hivis: [0.35, 0, 0.2],
  // detail builds only (high/ultra), so medium keeps its look
  brick: [0.88, 0, 0.6],
  leaf: [0.7, 0, 0.2]
} as const satisfies Record<string, readonly [number, number, number]>;
export type PbrPreset = keyof typeof PBR;

/** Texture layer a preset samples in detail builds (`pbr.z = wear + layerCode`). */
const PRESET_LAYER: Partial<Record<PbrPreset, DetailLayer>> = { brick: 'brick', concrete: 'concrete', rust: 'rust', galvanised: 'galvanised' };

/** Near-tier detail geometry and atlas materials are on (high/ultra). */
export const detailOn = (): boolean => sessionQuality().detail;

/** Corner points of a chamfered box: one convex hull, mapped per size (the hull itself is computed once). */
let chamferTemplate: Float32Array | null = null;
/** Box (w, h, d) with every edge bevelled by (bx, by, bz) along each axis: 44 flat-shaded triangles. */
export function chamferBox(w: number, h: number, d: number, bx: number, by: number, bz: number): THREE.BufferGeometry {
  if (!chamferTemplate) {
    const pts: THREE.Vector3[] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      pts.push(new THREE.Vector3(sx, sy * 0.5, sz * 0.5), new THREE.Vector3(sx * 0.5, sy, sz * 0.5), new THREE.Vector3(sx * 0.5, sy * 0.5, sz));
    }
    const hull = new ConvexGeometry(pts);
    chamferTemplate = Float32Array.from(hull.getAttribute('position').array);
    hull.dispose();
  }
  const half = [w / 2, h / 2, d / 2];
  const bev = [bx, by, bz];
  const out = new Float32Array(chamferTemplate.length);
  for (let i = 0; i < out.length; i++) {
    const a = i % 3;
    const c = chamferTemplate[i] ?? 0;
    const mag = Math.abs(c) > 0.75 ? (half[a] ?? 0) : (half[a] ?? 0) - (bev[a] ?? 0);
    out[i] = Math.sign(c) * mag;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals(); // non-indexed: flat face normals, so the bevels catch their own highlight
  return g;
}

export interface BuilderOptions {
  /** Detail build (high/ultra near tier): chamfered boxes, finer round parts, atlas UVs and texture layers. */
  readonly detail?: boolean;
  /** Nominal size (metres) of a unit-cube part, so bevels come out in metres after the instance scale. */
  readonly unit?: readonly [number, number, number];
}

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
  /** Detail builds: atlas rectangle [u0, v0, u1, v1] the part's own 0..1 UVs map into (plates, leaves). */
  readonly uv?: readonly [number, number, number, number];
  /** Detail builds: texture layer override (null = none); default from the preset. */
  readonly layer?: DetailLayer | null;
}

/** Collects coloured primitives and merges them into one geometry with position/normal/uv/color/pbr. */
export class PartsBuilder {
  readonly #parts: THREE.BufferGeometry[] = [];
  readonly #presetOf: (color: number) => PbrPreset;
  readonly #unit: readonly [number, number, number] | null;
  #post: THREE.Matrix4 | null = null;
  /** Detail build (see BuilderOptions): archetypes add their extra parts only when this is set. */
  readonly detail: boolean;

  /** `presetOf` tags parts by colour (e.g. an archetype's palette); an explicit `t.pbr` wins. */
  constructor(presetOf: (color: number) => PbrPreset = () => 'default', options: BuilderOptions = {}) {
    this.#presetOf = presetOf;
    this.detail = options.detail === true;
    this.#unit = options.unit ?? null;
  }

  /** Parts added inside `fn` are in metres of the nominal size (unit builders only; no-op scale otherwise). */
  metric(fn: (b: this) => void): this {
    const u = this.#unit;
    this.#post = u ? new THREE.Matrix4().makeScale(1 / u[0], 1 / u[1], 1 / u[2]) : null;
    try {
      fn(this);
    } finally {
      this.#post = null;
    }
    return this;
  }

  add(geometry: THREE.BufferGeometry, color: number, t: PartTransform = {}): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    tmpEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpMatrix.compose(tmpPos.set(t.x ?? 0, t.y ?? 0, t.z ?? 0), tmpQuat, tmpScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
    g.applyMatrix4(tmpMatrix);
    if (this.#post) g.applyMatrix4(this.#post);
    if (this.detail) {
      // every part samples the atlas: decals map into their rectangle, the rest into the white block
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        if (t.uv) uv.setXY(i, t.uv[0] + uv.getX(i) * (t.uv[2] - t.uv[0]), t.uv[1] + uv.getY(i) * (t.uv[3] - t.uv[1]));
        else uv.setXY(i, WHITE_UV[0], WHITE_UV[1]);
      }
    }
    tmpColor.setHex(color, THREE.SRGBColorSpace);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const preset = t.pbr ?? this.#presetOf(color);
    const [rough, metal, baseWear] = PBR[preset];
    const layer = t.layer === undefined ? PRESET_LAYER[preset] : t.layer;
    const wear = this.detail && layer ? baseWear + layerCode(layer) : baseWear;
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
    if (this.detail) {
      // bevel in metres: unit builders divide by the nominal size (inside metric() the post-scale does it)
      const k = this.#unit && !this.#post ? this.#unit : ([1, 1, 1] as const);
      const m = [w * (t.sx ?? 1) * k[0], h * (t.sy ?? 1) * k[1], d * (t.sz ?? 1) * k[2]];
      const bevel = Math.min(0.05, 0.12 * Math.min(...m));
      if (bevel >= 0.004) return this.add(chamferBox(w, h, d, bevel / k[0] / (t.sx ?? 1), bevel / k[1] / (t.sy ?? 1), bevel / k[2] / (t.sz ?? 1)), color, t);
    }
    return this.add(new THREE.BoxGeometry(w, h, d), color, t);
  }

  /** Cylinder whose base sits at y (axis vertical unless rotated). Detail builds double round ones (≥ 8 sides). */
  cyl(rTop: number, rBottom: number, h: number, color: number, t: PartTransform = {}, segments = 10): this {
    const n = this.detail && segments >= 8 ? Math.min(28, segments * 2) : segments;
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, n).translate(0, h / 2, 0), color, t);
  }

  sphere(r: number, color: number, t: PartTransform = {}, w = 10, h = 8): this {
    return this.add(this.detail ? new THREE.SphereGeometry(r, Math.round(w * 1.6), Math.round(h * 1.5)) : new THREE.SphereGeometry(r, w, h), color, t);
  }

  /** Lathe solid around the y axis from a profile of [radius, y] points (detail parts: tyres, cans, bottles). */
  lathe(profile: readonly (readonly [number, number])[], color: number, t: PartTransform = {}, segments = 16): this {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments), color, t);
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

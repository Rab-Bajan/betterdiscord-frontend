// Geometry accumulation, instancing by city cell, and disposal.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = readonly [number, number, number];
export interface Geo { p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }

export const newGeo = (): Geo => ({ p: [], n: [], u: [], c: [], i: [] });
export const WHITE: Readonly<THREE.Color> = new THREE.Color(1, 1, 1);

/** Counter-clockwise quad; without `uv` the texture repeats every 2 m. */
export function quad(g: Geo, A: V3, B: V3, C: V3, D: V3, n: V3, col: Readonly<THREE.Color>, uv?: readonly number[]): void {
  const b = g.p.length / 3;
  for (const v of [A, B, C, D]) { g.p.push(...v); g.n.push(...n); g.c.push(col.r, col.g, col.b); }
  if (uv) g.u.push(...uv);
  else {
    const u = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 2, v = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]) / 2;
    g.u.push(0, 0, u, 0, u, v, 0, v);
  }
  g.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
}

/** Vertical wall from (x0,z0) to (x1,z1), endpoints counter-clockwise seen from above. `us`/`vs` = metres per repeat. */
export function wall(g: Geo, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, us: number, vs: number, col: Readonly<THREE.Color> = WHITE, v0 = 0): void {
  const len = Math.hypot(x1 - x0, z1 - z0), a = v0 + y0 / vs, b = v0 + y1 / vs;
  quad(g, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [-(z1 - z0) / len, 0, (x1 - x0) / len], col, [0, a, len / us, a, len / us, b, 0, b]);
}

/** Horizontal rectangle at height y with world-space UVs (s = metres per repeat). */
export function flat(g: Geo, x0: number, z0: number, x1: number, z1: number, y: number, s: number, col: Readonly<THREE.Color> = WHITE): void {
  quad(g, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col, [x0 / s, -z1 / s, x1 / s, -z1 / s, x1 / s, -z0 / s, x0 / s, -z0 / s]);
}

export function box(g: Geo, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: Readonly<THREE.Color>): void {
  wall(g, x0, z1, x1, z1, y0, y1, 2, 2, col); wall(g, x1, z0, x0, z0, y0, y1, 2, 2, col);
  wall(g, x1, z1, x1, z0, y0, y1, 2, 2, col); wall(g, x0, z0, x0, z1, y0, y1, 2, 2, col);
  flat(g, x0, z0, x1, z1, y1, 2, col);
  quad(g, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
}

export function toGeometry(g: Geo): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  geo.setIndex(g.i);
  return geo;
}

/** Merge parts into one geometry, each part with its own flat vertex colour. */
export function mergeColored(parts: readonly (readonly [THREE.BufferGeometry, THREE.ColorRepresentation])[]): THREE.BufferGeometry {
  const c = new THREE.Color(), allIndexed = parts.every(([g]) => g.index);
  return mergeGeometries(parts.map(([src, color]) => {
    const g = allIndexed || !src.index ? src : src.toNonIndexed();
    const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    c.set(color);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  }));
}

// Everything numerous is split into square cells, so the camera and shadow frustums cull most of the city.
const CELL = 100;
const cellKey = (x: number, z: number, size: number): string => `${Math.floor(x / size + 0.5)},${Math.floor(z / size + 0.5)}`;
export function byCell<T>(items: Iterable<T>, at: (item: T) => { x: number; z: number }, size = CELL): T[][] {
  const cells = new Map<string, T[]>();
  for (const item of items) {
    const { x, z } = at(item), key = cellKey(x, z, size);
    const cell = cells.get(key);
    if (cell) cell.push(item); else cells.set(key, [item]);
  }
  return [...cells.values()];
}

/** Geometry gathered per city cell of `size` metres and per kind, created on first use. */
export function cellGeos<K extends string>(size = CELL): { at(kind: K, x: number, z: number): Geo; all(): Iterable<{ kind: K; geo: Geo }> } {
  const cells = new Map<string, { kind: K; geo: Geo }>();
  return {
    at(kind, x, z) {
      const key = `${kind} ${cellKey(x, z, size)}`;
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { kind, geo: newGeo() });
      return cell.geo;
    },
    all: () => cells.values(),
  };
}

export interface Placement { x: number; y?: number; z: number; rot: number; s?: number; sy?: number; color?: THREE.Color }

/** Instances of one geometry, one InstancedMesh per occupied cell. */
export function scatter(root: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], items: readonly Placement[], size = CELL): void {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const cell of byCell(items, (p) => p, size)) {
    const im = new THREE.InstancedMesh(geo, mat, cell.length);
    cell.forEach(({ x, y = 0, z, rot, s = 1, sy = 1, color }, k) => {
      im.setMatrixAt(k, m.compose(pos.set(x, y, z), q.setFromAxisAngle(up, rot), sc.set(s, s * sy, s)));
      if (color) im.setColorAt(k, color);
    });
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
  }
}

/** Detach `root` and free every geometry, material, texture, instance buffer and shadow map below it. */
export function disposeTree(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh || o instanceof THREE.Light) o.dispose();
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    for (const m of [o.material, o.customDepthMaterial].flat() as (THREE.Material | undefined)[]) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

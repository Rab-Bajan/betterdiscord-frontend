// Instanced props: trees, parked cars, street furniture. Local +x is "forward".
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeColored } from './geometry';
import type { Rng } from './rng';

const BARK = '#5b4a3c';
const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const pole = (r0: number, r1: number, h: number, x = 0, z = 0, seg = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, h / 2, z);

export interface Lobe { x: number; y: number; z: number; r: number; sy?: number; cards: number }

/** Tree with two material groups: 0 = trunk and dark crown core, 1 = alpha-tested leaf cards. */
export function treeGeometry({ rand, rr }: Rng, lobes: readonly Lobe[], trunkH: number): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, string][] = lobes.map(({ x, y, z, r, sy = 1 }) => [new THREE.IcosahedronGeometry(r * 0.66, 0).scale(1, sy, 1).translate(x, y, z), '#36541d']);
  if (trunkH) {
    parts.push([pole(0.11, 0.25, trunkH), BARK]);
    for (let i = 0; i < 3; i++) parts.push([pole(0.04, 0.09, 1.9, 0, 0, 5).rotateZ(0.75).rotateY(i * 2.1).translate(0, trunkH * 0.68, 0), BARK]);
  }
  const p: number[] = [], n: number[] = [], u: number[] = [], c: number[] = [];
  const lo = Math.min(...lobes.map((l) => l.y - l.r * (l.sy ?? 1))), hi = Math.max(...lobes.map((l) => l.y + l.r * (l.sy ?? 1)));
  const dir = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), nor = new THREE.Vector3();
  for (const { x, y, z, r, sy = 1, cards } of lobes) for (let i = 0; i < cards; i++) {
    const h = 1 - (2 * (i + 0.5)) / cards, a = i * 2.39996; // Fibonacci sphere
    dir.set(Math.cos(a) * Math.sqrt(1 - h * h), h, Math.sin(a) * Math.sqrt(1 - h * h));
    at.set(x + dir.x * r * 0.85, y + dir.y * r * sy * 0.85, z + dir.z * r * 0.85);
    q.setFromUnitVectors(v.set(0, 0, 1), dir).multiply(new THREE.Quaternion().setFromEuler(e.set(rr(-0.7, 0.7), rr(-0.7, 0.7), rand() * 6.3)));
    const half = r * rr(0.42, 0.58), shade = 0.55 + 0.6 * ((at.y - lo) / (hi - lo));
    const corner = (cu: number, cv: number): void => {
      v.set((cu * 2 - 1) * half, (cv * 2 - 1) * half, 0).applyQuaternion(q).add(at);
      p.push(v.x, v.y, v.z);
      nor.set(v.x - x, (v.y - y) / sy, v.z - z).normalize(); // crown normal, so the crown shades as one volume
      n.push(nor.x, nor.y, nor.z); u.push(cu, cv); c.push(shade, shade, shade);
    };
    // both windings with the same normal: DoubleSide would flip it and blacken half the leaves
    for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1], [0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) corner(cu, cv);
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const wood = mergeColored(parts);
  return mergeGeometries([wood.index ? wood.toNonIndexed() : wood, leaves], true);
}

function extrude(points: readonly (readonly [number, number])[], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 }).translate(0, 0, -width / 2 + bevel);
}

/** `estate`: long roof with a steep tailgate instead of a saloon boot. White parts take the instance paint colour. */
export function carGeometry(estate: boolean): THREE.BufferGeometry {
  const rear = estate ? -1.98 : -1.55, roofRear = estate ? -1.75 : -1.05;
  const parts: [THREE.BufferGeometry, string][] = [
    [extrude([[-2.05, 0.36], [2.05, 0.36], [2.1, 0.6], [1.98, 0.76], [0.95, 0.9], [-1.95, 0.93], [-2.08, 0.8]], 1.7, 0.05), '#ffffff'],
    [extrude([[rear, 0.92], [0.95, 0.9], [0.3, 1.38], [roofRear, 1.4]], 1.4, 0.04), '#2a3641'],
    [boxAt(0.32 - roofRear, 0.05, 1.3, (0.3 + roofRear) / 2, 1.44, 0), '#ffffff'],
    [boxAt(0.08, 0.5, 1.42, -0.42, 1.16, 0), '#ffffff'],
    [boxAt(0.14, 0.16, 1.66, 2.1, 0.44, 0), '#2a2a2c'], [boxAt(0.14, 0.16, 1.66, -2.1, 0.44, 0), '#2a2a2c'],
    [boxAt(0.02, 0.1, 0.46, 2.18, 0.45, 0), '#f4f4f0'], [boxAt(0.02, 0.1, 0.46, -2.18, 0.45, 0), '#f4f4f0'],
  ];
  for (const z of [-0.62, 0.62]) {
    parts.push([boxAt(0.1, 0.13, 0.32, 2.1, 0.68, z), '#fdfdf5'], [boxAt(0.1, 0.13, 0.3, -2.09, 0.72, z), '#b01818']);
    parts.push([boxAt(0.12, 0.12, 0.18, 0.72, 0.98, z * 1.48), '#222224']);
    for (const x of [-1.3, 1.3]) {
      parts.push([new THREE.CylinderGeometry(0.32, 0.32, 0.2, 12).rotateX(Math.PI / 2).translate(x, 0.32, z * 1.23), '#141414']);
      parts.push([new THREE.CylinderGeometry(0.19, 0.19, 0.22, 6).rotateX(Math.PI / 2).translate(x, 0.32, z * 1.23), '#a9adb0']);
    }
  }
  return mergeColored(parts);
}

/** Arm points along +x, over the road. */
export const lampGeometry = (): THREE.BufferGeometry => mergeColored([
  [pole(0.07, 0.12, 8.6), '#8d9293'], [boxAt(0.3, 0.7, 0.3, 0, 0.35, 0), '#8d9293'],
  [boxAt(1.8, 0.08, 0.08, 0.9, 8.5, 0), '#8d9293'], [boxAt(0.75, 0.14, 0.32, 1.75, 8.46, 0), '#6f7475'],
  [boxAt(0.6, 0.04, 0.24, 1.75, 8.38, 0), '#fffbe8'],
]);

/** Slatted bench facing +x with a litter bin beside it. */
export function benchGeometry(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, string][] = [
    [pole(0.2, 0.17, 0.75, 0, 1.35, 10), '#3f6b45'], [pole(0.22, 0.22, 0.05, 0, 1.35, 10).translate(0, 0.75, 0), '#26402a'],
  ];
  for (const x of [-0.14, 0, 0.14]) parts.push([boxAt(0.11, 0.04, 1.7, x, 0.45, 0), '#9a6a3c']);
  for (const y of [0.64, 0.8]) parts.push([boxAt(0.04, 0.11, 1.7, -0.22, y, 0), '#9a6a3c']);
  for (const z of [-0.65, 0.65]) parts.push([boxAt(0.4, 0.43, 0.08, 0, 0.215, z), '#77756f'], [boxAt(0.05, 0.45, 0.06, -0.25, 0.65, z), '#4c4f50']);
  return mergeColored(parts);
}

/** Traffic light facing +x. */
export const signalGeometry = (): THREE.BufferGeometry => mergeColored([
  [pole(0.05, 0.07, 3.4), '#6f7475'], [boxAt(0.2, 0.92, 0.3, 0.1, 2.95, 0), '#17191a'],
  ...([['#d8261c', 3.25], ['#c98a14', 2.95], ['#1a7a34', 2.65]] as const).map(([c, y]): [THREE.BufferGeometry, string] => [new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12).rotateZ(Math.PI / 2).translate(0.21, y, 0), c]),
]);

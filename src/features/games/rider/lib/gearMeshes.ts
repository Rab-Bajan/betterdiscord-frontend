// Bought equipment that adds shapes to the horse, in its model space: centimetres, head towards +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GEAR_METAL, levelOf } from './gear';
import type { GearLevels } from './gear';

export interface RingPoint { p: THREE.Vector3; n: THREE.Vector3 }

const PLATES = [0, 3, 5, 7]; // of neck armour by level, from the withers up
/** Rings around the neck the longest armour needs. */
export const RINGS = PLATES[3]! + 1;

/** Frees the meshes and takes them off the horse. */
export function clearGear(parts: THREE.Object3D[]): void {
  for (const part of parts) {
    part.removeFromParent();
    part.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

const paint = (geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
  const c = new THREE.Color(color), n = geo.getAttribute('position').count, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(out, i * 3);
  geo.deleteAttribute('uv');
  return geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
};

function merged(parts: THREE.BufferGeometry[], mat: THREE.MeshStandardMaterial): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  parts.forEach((g) => g.dispose());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Bags in front of the rider's knees, where they are in view. Bigger and richer by level. */
export function buildBags(gear: GearLevels): THREE.Mesh | null {
  const level = levelOf(gear, 'taska');
  if (!level) return null;
  const size = [0, 0.8, 1, 1.15][level]!, metal = GEAR_METAL[level];
  const [body, flap] = ([[0, 0], [0x8b7a55, 0x6d5d3c], [0x7a3f1d, 0x4f2611], [0x2a1a3c, 0x46286a]] as const)[level]!;
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    // built around the top edge, leaning out over the shoulder
    const bag = [
      paint(new RoundedBoxGeometry(11, 24, 20, 3, 3).translate(0, -12, 0), body),
      paint(new RoundedBoxGeometry(12.5, 11, 21.5, 3, 2.5).translate(0, -4.5, 0), flap),
      ...[-5, 5].flatMap((z) => [
        paint(new THREE.BoxGeometry(1, 16, 2.2).toNonIndexed().translate(6.2 * side, -9, z), flap),
        paint(new THREE.TorusGeometry(1.7, 0.45, 6, 16).rotateY(Math.PI / 2).toNonIndexed().translate(6.9 * side, -13, z), metal),
      ]),
    ];
    if (level === 3) bag.push(paint(new THREE.CylinderGeometry(0.6, 0.6, 21, 8).rotateX(Math.PI / 2).toNonIndexed().translate(6 * side, -9.5, 0), metal));
    parts.push(...bag.map((g) => g.scale(size, size, size).rotateZ(0.22 * side).translate(29 * side, 143, 27)));
  }
  return merged(parts, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
}

/**
 * Overlapping plates over the neck. `rings` lie on the skin from the withers up, each from one side over the crest to the other.
 * Every plate turns around its own origin, the crest point of its lower ring, so it can follow the neck.
 */
export function buildArmour(gear: GearLevels, rings: readonly (readonly RingPoint[])[]): THREE.Mesh[] {
  const level = levelOf(gear, 'pancel');
  if (!level) return [];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide });
  const steel = [0, 0x6f767d, 0xc3cad2, 0x343b52][level]!, trim = GEAR_METAL[level];
  return rings.slice(0, PLATES[level]! + 1).flatMap((low, i, all) => {
    const high = all[i + 1];
    if (!high) return [];
    const origin = low[(low.length - 1) / 2]!.p, pos: number[] = [], idx: number[] = [];
    const cols = low.length;
    // Rows from the lower edge up; the lower edge stands off the skin and covers the top of the plate below.
    const rows = [[-0.25, 3.6], [0.35, 3.4], [1, 1.8]] as const;
    for (const [t, off] of rows) low.forEach((a, c) => {
      const b = high[c]!, p = a.p.clone().lerp(b.p, t).addScaledVector(a.n.clone().lerp(b.n, THREE.MathUtils.clamp(t, 0, 1)).normalize(), off).sub(origin);
      pos.push(p.x, p.y, p.z);
    });
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
    const plate = new THREE.BufferGeometry();
    plate.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    plate.setIndex(idx);
    plate.computeVertexNormals();
    const edge = Array.from({ length: cols }, (_, c) => new THREE.Vector3().fromArray(pos, c * 3));
    const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), cols * 2, level === 1 ? 0.5 : 0.8, 6);
    const mesh = merged([paint(plate, steel), paint(rim, trim)], mat);
    mesh.position.copy(origin);
    return [mesh];
  });
}

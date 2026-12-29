// A robotok rajzolása (G.7): típusonként egy összefésült, példányosított test (3 rajzolás) és egy közös
// alkatrész-réteg (1 rajzolás): forgó kefék (2. jelző), Józsi zsákkupaca, a veszély- (piros) és jelzőfény
// izzása. Új dinamikus fény nincs; semmi sem vet árnyékot.
import * as THREE from 'three';
import { AssetCache } from '../engine/AssetCache';
import { detailOn, machinePbr, PartsBuilder, uploadInstances } from '../world/geometryKit';
import { litMaterial } from '../world/materials';
import { ROBOT_TYPES, T_JOZSI } from './tables';
import type { Robot } from '../../robotTypes';

/** Main-pass draws: bodies 3 + parts 1 (the dock rides the logistics families). */
export const ROBOT_DRAW_CALLS = ROBOT_TYPES.length + 1;
const MAX_ROBOTS = 15;
const MAX_PARTS = MAX_ROBOTS * 10;
const BAG_KG = 20;

export interface RobotPose {
  readonly row: Robot;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
}

/** Brush discs in the local frame (forward = −z): x, z, radius. */
const BRUSHES: readonly (readonly [number, number, number])[][] = [
  [[-0.2, -0.22, 0.12], [0.2, -0.22, 0.12]],
  [],
  [[-0.65, -1.35, 0.32], [0.65, -1.35, 0.32]]
];
/** Beacon spot on the roof per type. */
const BEACON_Y = [0.22, 0.75, 2.05];

/** High/ultra extras: sensor domes and lidar, rubber bumpers, bristle tufts under the brushes, cab glass. */
function robotDetail(b: PartsBuilder, type: number): void {
  for (const [bx, bz, br] of BRUSHES[type] ?? []) {
    const n = Math.round(br * 60);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      b.box(0.01, 0.06, br * 0.35, 0x2a2622, { x: bx + Math.cos(a) * br * 0.8, y: 0.03, z: bz + Math.sin(a) * br * 0.8, ry: -a, rx: 0.4, pbr: 'plastic' });
    }
  }
  switch (type) {
    case 0:
      b.add(new THREE.SphereGeometry(0.08, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x1a2330, { y: 0.2, z: -0.08, pbr: 'glass' });
      b.cyl(0.05, 0.05, 0.04, 0x3a3e45, { y: 0.2, z: 0.12 }, 16);
      b.add(new THREE.TorusGeometry(0.355, 0.025, 6, 32, Math.PI), 0x1c1c1c, { y: 0.1, rx: Math.PI / 2, rz: Math.PI, pbr: 'rubber' });
      break;
    case 1:
      b.add(new THREE.SphereGeometry(0.07, 16, 8), 0x1a2330, { y: 0.84, z: -0.5, pbr: 'glass' });
      b.box(0.16, 0.06, 0.06, 0x3a3e45, { y: 0.84, z: -0.5 });
      for (const sx of [-1, 1]) b.box(0.03, 0.04, 1.1, 0x8a8f96, { x: sx * 0.46, y: 0.64, pbr: 'galvanised' });
      b.box(0.9, 0.08, 0.05, 0x1c1c1c, { y: 0.35, z: -0.58, pbr: 'rubber' });
      break;
    default:
      for (const sx of [-1, 1]) {
        b.box(0.02, 0.45, 0.7, 0x9fc5e8, { x: sx * 0.705, y: 1.35, z: -0.8 });
        b.box(0.2, 0.03, 0.03, 0x1c1c1c, { x: sx * 0.8, y: 1.45, z: -1.25 });
        b.box(0.05, 0.14, 0.1, 0x1c1c1c, { x: sx * 0.9, y: 1.45, z: -1.25 });
      }
      b.box(1.0, 0.18, 0.04, 0x1c1c1c, { y: 0.75, z: -1.32 });
      for (let i = 0; i < 4; i++) b.box(0.9, 0.02, 0.05, 0x8a8f96, { y: 0.69 + i * 0.04, z: -1.33, pbr: 'chrome' });
      b.box(1.52, 0.02, 0.02, 0x2a2a2a, { y: 1.15, z: 0.6 }); // hopper door seam
      b.cyl(0.12, 0.14, 0.08, 0x3a3e45, { y: 1.65, z: -0.8 }, 12);
      break;
  }
}

function bodyGeometry(type: number, hi = false): THREE.BufferGeometry {
  return AssetCache.get().geometry(`robot.body.${type}${hi ? '.hi' : ''}`, () => {
    const b = new PartsBuilder(machinePbr, { detail: hi });
    switch (type) {
      case 0: // Béla: a low disc robot with a bumper
        b.cyl(0.35, 0.35, 0.12, 0x2f6fd6, { y: 0.1 }, 16).cyl(0.3, 0.3, 0.04, 0x1c1c1c, { y: 0.18 }, 16).box(0.5, 0.06, 0.06, 0x8a8f96, { y: 0.08, z: -0.33 });
        break;
      case 1: // Józsi: a cart tray on four wheels with a sensor mast
        b.box(0.9, 0.35, 1.1, 0x2e7d32, { y: 0.45 }).box(0.95, 0.06, 1.15, 0x1c1c1c, { y: 0.27 }).box(0.06, 0.5, 0.06, 0x8a8f96, { y: 0.55, z: -0.5 })
          .cyl(0.12, 0.12, 0.08, 0x1c1c1c, { x: -0.45, y: 0.12, z: -0.4, rz: Math.PI / 2 }).cyl(0.12, 0.12, 0.08, 0x1c1c1c, { x: 0.45, y: 0.12, z: -0.4, rz: Math.PI / 2 })
          .cyl(0.12, 0.12, 0.08, 0x1c1c1c, { x: -0.45, y: 0.12, z: 0.4, rz: Math.PI / 2 }).cyl(0.12, 0.12, 0.08, 0x1c1c1c, { x: 0.45, y: 0.12, z: 0.4, rz: Math.PI / 2 });
        break;
      default: // Rómeó: a compact street sweeper, cab at the front, hopper box behind
        b.box(1.5, 0.3, 2.8, 0x3a3e45, { y: 0.4 }).box(1.4, 1.1, 1.0, 0xe8e2cf, { y: 1.1, z: -0.8 }).box(1.2, 0.5, 0.05, 0x9fc5e8, { y: 1.35, z: -1.31 })
          .box(1.5, 1.2, 1.5, 0xe07a1f, { y: 1.15, z: 0.6 }).box(1.6, 0.08, 0.3, 0xf2c230, { y: 0.6, z: 1.35 });
        break;
    }
    if (hi) robotDetail(b, type);
    return b.build();
  });
}

/** One shared part: a unit disc with a light stripe (so a spinning brush reads as spinning). */
function partGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('robot.part', () => new PartsBuilder().cyl(1, 1, 1, 0x888888, {}, 12).box(2.02, 1.02, 0.25, 0xffffff).build());
}

const partMaterial = (): THREE.Material =>
  AssetCache.get().material('robot.part', () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

function instanced(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, max: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  return mesh;
}

export class RobotRenderer {
  readonly root = new THREE.Group();
  readonly bodies: readonly THREE.InstancedMesh[];
  readonly parts: THREE.InstancedMesh;
  readonly #m = new THREE.Matrix4();
  readonly #local = new THREE.Matrix4();
  readonly #q = new THREE.Quaternion();
  readonly #e = new THREE.Euler(0, 0, 0, 'YXZ');
  readonly #v = new THREE.Vector3();
  readonly #s = new THREE.Vector3();
  readonly #c = new THREE.Color();

  constructor() {
    this.root.name = 'robots';
    const hi = detailOn();
    this.bodies = ROBOT_TYPES.map((t, type) => instanced(`robot.body.${type}`, bodyGeometry(type, hi), litMaterial(hi), t.cap));
    this.parts = instanced('robot.parts', partGeometry(), partMaterial(), MAX_PARTS);
    this.root.add(...this.bodies, this.parts);
  }

  /** Places every robot; `timeSec` spins the brushes and blinks the lights. */
  update(poses: readonly RobotPose[], timeSec: number): void {
    const counts = ROBOT_TYPES.map(() => 0);
    let parts = 0;
    const blink = Math.sin(timeSec * Math.PI * 4) > 0;
    const part = (x: number, y: number, z: number, r: number, h: number, spin: number, color: string): void => {
      if (parts >= MAX_PARTS) return;
      this.#e.set(0, spin, 0, 'YXZ');
      this.#local.compose(this.#v.set(x, y, z), this.#q.setFromEuler(this.#e), this.#s.set(r, h, r)).premultiply(this.#m);
      this.parts.setMatrixAt(parts, this.#local);
      this.parts.setColorAt(parts, this.#c.set(color));
      parts += 1;
    };
    for (const p of poses) {
      const type = p.row.type;
      const body = this.bodies[type];
      const t = ROBOT_TYPES[type];
      const n = counts[type];
      if (!body || !t || n === undefined || n >= t.cap) continue;
      this.#e.set(0, p.rotY, 0, 'YXZ');
      this.#m.compose(this.#v.set(p.x, p.y, p.z), this.#q.setFromEuler(this.#e), this.#s.set(1, 1, 1));
      body.setMatrixAt(n, this.#m);
      body.setColorAt(n, this.#c.set(p.row.hazard ? '#FF9A9A' : '#FFFFFF'));
      counts[type] = n + 1;
      const spin = p.row.brushes ? timeSec * 12 : 0;
      for (const [bx, bz, br] of BRUSHES[type] ?? []) part(bx, 0.03, bz, br, 0.04, spin, '#5A5A5A');
      if (type === T_JOZSI) {
        // the bag stack (G.7): one puck per started 20 kg, up to the 8 bag slots
        const bags = Math.min(t.bags, Math.ceil(p.row.binKg / BAG_KG - 1e-9));
        for (let i = 0; i < bags; i++) part(i % 2 === 0 ? -0.2 : 0.2, 0.7 + Math.floor(i / 2) * 0.22, 0.1, 0.18, 0.2, 0, '#2F6FD6');
      }
      const beaconY = BEACON_Y[type] ?? 0.5;
      if (p.row.hazard) {
        if (blink) part(0, beaconY, 0, 0.08, 0.08, 0, '#FF2A2A');
      } else if (p.row.state !== 0 || !p.row.onDock) part(0, beaconY, 0, 0.06, 0.06, 0, blink ? '#FFA21A' : '#7A4A10');
    }
    this.bodies.forEach((mesh, type) => {
      const count = counts[type] ?? 0;
      mesh.count = count;
      uploadInstances(mesh, count);
    });
    this.parts.count = parts;
    uploadInstances(this.parts, parts);
  }

  dispose(): void {
    // geometries and materials belong to the AssetCache
    for (const mesh of [...this.bodies, this.parts]) mesh.dispose();
    this.root.removeFromParent();
  }
}


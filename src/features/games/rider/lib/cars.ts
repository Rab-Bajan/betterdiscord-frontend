// Parked cars that can be shoved for money: hit test, cartoon slide/hop/spin and the return to the parking spot.
import * as THREE from 'three';
import { byCell, scatter } from './world/geometry';
import type { Placement } from './world/geometry';
import type { Building } from '../types';

const HALF_L = 2.2, HALF_W = 0.9, HEIGHT = 1.5; // footprint and roof of carGeometry
export const CAR_HALF: Readonly<THREE.Vector3> = new THREE.Vector3(HALF_L, HEIGHT / 2, HALF_W);
const RADIUS = 2.4; // circle around the footprint, for wall collisions
const G = 22, DRAG = 2.5, MIN_PUSH = 10, MAX_PUSH = 30, HOP = 6;
const BACK_SECONDS = 12, BACK_DIST = 30;
const CULL_PAD = 14; // more than the longest slide, MAX_PUSH / DRAG
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);

export interface Car {
  /** Current centre; y is the height of the hop. */
  pos: THREE.Vector3;
  rot: number;
  home: Placement;
  parked: boolean;
  /** Seconds since the hit. */
  t: number;
  vel: THREE.Vector3;
  spin: number;
  mesh: THREE.InstancedMesh;
  index: number;
}

export interface Cars {
  list: readonly Car[];
  /** Parked cars whose footprint is within `reach` of a horse at `p`, `H` above its feet. */
  touching(p: THREE.Vector3, H: number, reach: number): Car[];
  knock(car: Car, from: THREE.Vector3, vel: THREE.Vector3): void;
  update(dt: number, rider: THREE.Vector3): void;
}

/** `limit` keeps shoved cars out of the filler blocks, which have no collision boxes. */
export function createCars(root: THREE.Object3D, fleets: readonly (readonly [THREE.BufferGeometry, readonly Placement[]])[], mat: THREE.Material, buildings: readonly Building[], limit: number): Cars {
  const list: Car[] = [], moved = new Set<Car>(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), away = new THREE.Vector3();
  for (const [geo, items] of fleets) {
    let child = root.children.length;
    scatter(root, geo, mat, items);
    for (const cell of byCell(items, (p) => p)) { // scatter adds one mesh per cell, in this order
      const mesh = root.children[child++] as THREE.InstancedMesh;
      mesh.boundingSphere!.radius += CULL_PAD;
      cell.forEach((home, index) => {
        list.push({ pos: new THREE.Vector3(home.x, 0, home.z), rot: home.rot, home, parked: true, t: 0, vel: new THREE.Vector3(), spin: 0, mesh, index });
      });
    }
  }

  const place = ({ mesh, index, pos, rot }: Car): void => {
    mesh.setMatrixAt(index, m.compose(pos, q.setFromAxisAngle(UP, rot), ONE));
    mesh.instanceMatrix.needsUpdate = true;
  };

  const blocked = (x: number, z: number): boolean => Math.abs(x) > limit || Math.abs(z) > limit
    || buildings.some(({ box: { min, max } }) => min.y < HEIGHT && Math.hypot(x - THREE.MathUtils.clamp(x, min.x, max.x), z - THREE.MathUtils.clamp(z, min.z, max.z)) < RADIUS);

  return {
    list,
    touching(p, H, reach) {
      if (p.y - H > HEIGHT) return []; // on a roof or jumping over
      return list.filter((c) => {
        const dx = p.x - c.pos.x, dz = p.z - c.pos.z;
        if (!c.parked || Math.abs(dx) > HALF_L + reach || Math.abs(dz) > HALF_L + reach) return false;
        const cos = Math.cos(c.rot), sin = Math.sin(c.rot), along = dx * cos - dz * sin, across = dx * sin + dz * cos;
        return Math.hypot(Math.max(0, Math.abs(along) - HALF_L), Math.max(0, Math.abs(across) - HALF_W)) < reach;
      });
    },
    knock(car, from, vel) {
      const push = THREE.MathUtils.clamp(Math.hypot(vel.x, vel.z) * 1.8, MIN_PUSH, MAX_PUSH);
      // forward and off to its own side, faster than the horse, or the horse runs into it and it covers the view
      away.set(-vel.z, 0, vel.x).normalize();
      if (away.x * (car.pos.x - from.x) + away.z * (car.pos.z - from.z) < 0) away.negate();
      car.vel.set(vel.x, 0, vel.z).normalize().add(away).normalize().multiplyScalar(push).setY(HOP);
      car.spin = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3);
      car.parked = false;
      car.t = 0;
      moved.add(car);
    },
    update(dt, rider) {
      for (const car of moved) {
        const { pos, vel, home } = car, drag = Math.exp(-DRAG * dt);
        car.t += dt;
        if (car.t > BACK_SECONDS && Math.hypot(rider.x - home.x, rider.z - home.z) > BACK_DIST) {
          pos.set(home.x, 0, home.z);
          car.rot = home.rot;
          car.parked = true;
          moved.delete(car);
        } else {
          vel.x *= drag; vel.z *= drag; car.spin *= drag;
          car.rot += car.spin * dt;
          if (blocked(pos.x + vel.x * dt, pos.z)) vel.x *= -0.4; else pos.x += vel.x * dt;
          if (blocked(pos.x, pos.z + vel.z * dt)) vel.z *= -0.4; else pos.z += vel.z * dt;
          vel.y -= G * dt;
          pos.y += vel.y * dt;
          if (pos.y <= 0) { pos.y = 0; vel.y = vel.y < -2 ? -vel.y * 0.35 : 0; }
        }
        place(car);
      }
    },
  };
}

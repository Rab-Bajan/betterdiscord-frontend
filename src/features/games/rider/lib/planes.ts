// Cartoon biplanes circling the city: routes, the smoky fall of a hit one, its confetti end and the return.
import * as THREE from 'three';
import { createSparks, strike } from './weapons';
import { disposeTree, mergeColored } from './world/geometry';
import type { Building } from '../types';

export const PLANE_HALF: Readonly<THREE.Vector3> = new THREE.Vector3(6, 2, 7.5); // box of planeGeometry
const PAINTS = ['#e23b34', '#f2b51d', '#2f7fe0', '#36a852'];
const HEIGHTS = [60, 70, 80, 90]; // over the 17-floor towers, and low enough for a rocket (150 m) from the street
const SPACING = 75; // m of the map's half size per plane
const CLEARANCE = 10; // over the roofs below the route
const G = 9, POP_DIST = 9; // bursts this far before the ground or a wall, so nothing lands on anyone
const BACK_SECONDS = 12, GROW_SECONDS = 1;
const LOW_DETAIL = 0.35;
const SMOKE = ['#4a4a50', '#77777d', '#b9b9bf'], CONFETTI = ['#ff3b4e', '#ffd34d', '#38b6ff', '#58e06a', '#ff5bd0', '#ffffff'];
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

/** Circle around the map centre; `dir` 1 turns from +x towards +z. */
export interface Route { r: number; y: number; dir: 1 | -1; speed: number }

export interface Plane {
  /** Bottom centre of its box. */
  pos: THREE.Vector3;
  rot: number;
  state: 'flying' | 'falling' | 'gone';
  /** Shoots or rams it down; `push` is the velocity the hit gives it. */
  knock(push: THREE.Vector3): void;
}

export interface Planes {
  list: readonly Plane[];
  update(dt: number, rider: THREE.Vector3): void;
  setDetail(high: boolean): void;
  dispose(): void;
}

/** One circle per SPACING of the map's half size, spread from its middle to near its edge, above everything below them. */
export function planeRoutes(half: number, solids: readonly Building[]): Route[] {
  const n = Math.round(half / SPACING);
  return Array.from({ length: n }, (_, i): Route => {
    const r = half * (0.25 + (0.6 * i) / Math.max(1, n - 1));
    let y = HEIGHTS[i % HEIGHTS.length]!;
    for (const { box: { min, max } } of solids) {
      const near = Math.hypot(THREE.MathUtils.clamp(0, min.x, max.x), THREE.MathUtils.clamp(0, min.z, max.z));
      const far = Math.hypot(Math.max(-min.x, max.x), Math.max(-min.z, max.z));
      if (near < r + PLANE_HALF.z && far > r - PLANE_HALF.z) y = Math.max(y, max.y + CLEARANCE);
    }
    return { r, y, dir: i % 2 ? -1 : 1, speed: 13 + 2 * (i % 3) };
  });
}

/** Nose along +x, wheels at y 0. White parts take the instance paint colour. */
function planeGeometry(): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const wheel = (r: number, w: number, z: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, w, 12).rotateX(Math.PI / 2).translate(2, 0.55, z);
  const parts: [THREE.BufferGeometry, string][] = [
    [new THREE.SphereGeometry(1, 18, 12).scale(5.4, 1.25, 1.2).translate(-0.4, 1.9, 0), '#ffffff'],
    [new THREE.CylinderGeometry(1.05, 1.2, 1.3, 16).rotateZ(-Math.PI / 2).translate(4.4, 1.9, 0), '#fff1c9'],
    [new THREE.SphereGeometry(0.75, 14, 10).scale(1.3, 0.9, 0.9).translate(-1, 3, 0), '#2a3641'],
    [box(2.3, 0.22, 15, 1.2, 3.9), '#ffffff'], [box(2.1, 0.2, 12, 0.9, 1.2), '#ffffff'],
    [box(1.5, 0.18, 5, -5, 2.2), '#ffffff'], [box(1.5, 1.7, 0.2, -5.1, 3), '#fff1c9'],
  ];
  for (const s of [-1, 1]) {
    parts.push([box(2.34, 0.26, 1.6, 1.2, 3.9, s * 6.4), '#fff1c9'], [box(2.14, 0.24, 1.4, 0.9, 1.2, s * 5), '#fff1c9']);
    for (const x of [0.4, 1.7]) parts.push([box(0.14, 2.6, 0.14, x, 2.55, s * 4.6), '#5a3d26'], [box(0.14, 1.4, 0.14, x, 3.2, s * 1), '#5a3d26']);
    parts.push([box(0.2, 1.2, 0.16, 2, 1, s * 0.9), '#5a3d26'], [wheel(0.55, 0.35, s * 1.1), '#1c1c1e'], [wheel(0.25, 0.4, s * 1.1), '#fff1c9']);
  }
  return mergeColored(parts);
}

/** Centred on its hub, turning about x. */
const propellerGeometry = (): THREE.BufferGeometry => mergeColored([
  [new THREE.BoxGeometry(0.12, 3.6, 0.4), '#5a3d26'], [new THREE.SphereGeometry(0.4, 10, 8).scale(1.3, 1, 1), '#d8dade'],
]);

export function createPlanes(scene: THREE.Scene, solids: readonly Building[], half: number): Planes {
  const root = new THREE.Group();
  root.name = 'rider-planes';
  scene.add(root);
  const routes = planeRoutes(half, solids);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 2.2 }); // seen from below, in its own shade
  const hulls = new THREE.InstancedMesh(planeGeometry(), mat, routes.length), props = new THREE.InstancedMesh(propellerGeometry(), mat, routes.length);
  hulls.frustumCulled = props.frustumCulled = false; // spread over the whole city
  root.add(hulls, props);
  const sparks = createSparks(root);
  const m = new THREE.Matrix4(), hub = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), size = new THREE.Vector3(), dir = new THREE.Vector3();
  let detail = 1, time = 0;

  const list = routes.map((route, i) => {
    hulls.setColorAt(i, new THREE.Color(PAINTS[i % PAINTS.length]));
    const plane = {
      route, angle: i * 2.4, pos: new THREE.Vector3(), rot: 0, roll: 0, pitch: 0, vel: new THREE.Vector3(), spin: 0,
      state: 'flying' as Plane['state'],
      /** Seconds in this state. */
      t: GROW_SECONDS,
      knock(push: THREE.Vector3): void {
        if (plane.state !== 'flying') return;
        plane.state = 'falling';
        plane.t = 0;
        plane.vel.addScaledVector(push, 0.4);
        plane.spin = (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2);
      },
    };
    return plane;
  });
  type Flyer = (typeof list)[number];

  const fly = (p: Flyer, dt: number): void => {
    const { r, y, dir: turn, speed } = p.route;
    p.angle += (turn * speed * dt) / r;
    const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
    p.pos.set(cos * r, y, sin * r);
    p.vel.set(-sin, 0, cos).multiplyScalar(turn * speed);
    p.rot = Math.atan2(-p.vel.z, p.vel.x);
    p.roll = turn * 0.25; // banks into the turn
    p.pitch = 0;
  };

  const puff = (p: Flyer, n: number, colors: readonly string[], speed: number, big: number, life: number, fall: number): void => {
    for (let i = 0; i < n; i++) {
      const at = p.pos.clone();
      at.y += PLANE_HALF.y;
      sparks.add({
        p: at, v: new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.4 + 0.6 * Math.random())), color: new THREE.Color(pick(colors)),
        size: big * (0.7 + 0.6 * Math.random()), life: life * (0.6 + 0.4 * Math.random()), fall, drag: 1.5,
      });
    }
  };

  const drop = (p: Flyer, dt: number): void => {
    p.vel.y -= G * dt;
    p.roll += p.spin * dt;
    p.pitch = Math.atan2(p.vel.y, Math.hypot(p.vel.x, p.vel.z));
    const len = p.vel.length() * dt;
    if (strike([], solids, p.pos, dir.copy(p.vel).normalize(), len + POP_DIST, 0)) {
      puff(p, 30 * detail, ['#ffffff', '#e6e6ea'], 8, 6, 1, 0);
      puff(p, 130 * detail, CONFETTI, 18, 1.5, 2.6, 4);
      p.state = 'gone';
      p.t = 0;
      return;
    }
    p.pos.addScaledVector(dir, len);
    if (Math.random() < 40 * dt * detail) puff(p, 1, SMOKE, 1.2, 5, 2.6, -1);
  };

  const place = (p: Flyer, i: number): void => {
    size.setScalar(p.state === 'gone' ? 0 : p.state === 'flying' ? Math.min(1, p.t / GROW_SECONDS) : 1);
    m.compose(p.pos, q.setFromEuler(e.set(p.roll, p.rot, p.pitch, 'YZX')), size);
    hulls.setMatrixAt(i, m);
    props.setMatrixAt(i, m.multiply(hub.makeRotationX(time * 25 + i).setPosition(5.2, 1.9, 0)));
  };

  const update = (dt: number, rider: THREE.Vector3): void => {
    time += dt;
    list.forEach((p, i) => {
      p.t += dt;
      if (p.state === 'gone' && p.t > BACK_SECONDS) {
        p.state = 'flying';
        p.t = 0;
        p.angle = Math.atan2(rider.z, rider.x) + Math.PI; // across the city from the rider
      }
      if (p.state === 'flying') fly(p, dt);
      else if (p.state === 'falling') drop(p, dt);
      place(p, i);
    });
    hulls.instanceMatrix.needsUpdate = props.instanceMatrix.needsUpdate = true;
    sparks.update(dt);
  };
  update(0, root.position);

  return {
    list, update,
    setDetail(high) { detail = high ? 1 : LOW_DETAIL; },
    dispose() { disposeTree(root); sparks.dispose(); },
  };
}

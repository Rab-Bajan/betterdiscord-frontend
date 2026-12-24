// Feathered wings of the flying horses, in the horse's model space (centimetres, head towards +z, rider's left = +x).
import * as THREE from 'three';
import { mergeColored } from './world/geometry';
import { limb } from './horse';
import type { HorseDef } from '../types';

const { lerp } = THREE.MathUtils;
const ARM = 95, HAND = 105; // lengths of the two halves
const SHOULDER = new THREE.Vector3(27, 138, 30);
const FLAP = 8; // rad/s
const Z = new THREE.Vector3(0, 0, 1);
// The left wing: span along +x, leading edge +z, upper side +y.
const OPEN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, -0.6, 0));
const FOLDED = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4() // backwards along the flank, feathers down
  .makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));

/** From `x` on the leading edge backwards, fanned out by `fan` rad towards the tip. */
function feather(x: number, y: number, len: number, width: number, fan: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 8), p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = 0.5 - p.getY(i), side = p.getX(i) * 2; // u: quill to tip
    p.setXYZ(i, side * (width / 2) * Math.sqrt(1 - u ** 4 * 0.98), 1.2 * (1 - side * side) - 9 * u * u, -u * len);
  }
  geo.computeVertexNormals();
  return geo.rotateY(-fan).translate(x, y, 0);
}

/** Feathers in three overlapping rows and the arm they grow from; `fan` is the spread at each end. */
function half(length: number, count: number, len: readonly [number, number], fan: readonly [number, number]): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.ColorRepresentation][] = [];
  [[1, 0, '#ffffff'], [0.6, 1.6, '#d9d9d9'], [0.34, 3.2, '#b4b4b4']].forEach(([share, y, color]) => {
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      parts.push([feather(u * length, (y as number) + (i % 2) * 0.5, lerp(...len, u) * (share as number), (length / count) * 2.1, lerp(...fan, u)), color as string]);
    }
  });
  const arm = [0, 0.5, 1].map((u) => new THREE.Vector3(u * length, 1.5, 0));
  return mergeColored([...parts, ...limb(arm, 4).map((g) => [g, '#a8a8a8'] as const)]);
}

/** Adds the wings to `root`, whose owner frees them with everything else below it. */
export function createWings(root: THREE.Object3D) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const armGeo = half(ARM, 9, [62, 84], [0, 0.15]), handGeo = half(HAND, 10, [88, 120], [0.15, 1.25]);
  const both = new THREE.Group();
  root.add(both);
  const wings = [1, -1].map((side) => {
    const mirror = new THREE.Group(), arm = new THREE.Mesh(armGeo, mat), hand = new THREE.Mesh(handGeo, mat);
    mirror.scale.x = side;
    arm.position.copy(SHOULDER);
    hand.position.x = ARM;
    arm.castShadow = hand.castShadow = arm.receiveShadow = hand.receiveShadow = true;
    both.add(mirror.add(arm.add(hand)));
    return { arm, hand };
  });
  const roll = new THREE.Quaternion();
  let open = 0, power = 0, phase = 0;

  return {
    setHorse(def: HorseDef): void {
      both.visible = !!def.wings;
      mat.color.set(def.mane).multiplyScalar(0.8);
    },
    /** Spread while `airborne`, beating while `flying`. */
    update(dt: number, airborne: boolean, flying: boolean): void {
      if (!both.visible) return;
      const ease = 1 - Math.exp(-9 * dt);
      open += (Number(airborne) - open) * ease;
      power += (Number(flying) - power) * ease;
      phase += FLAP * dt;
      const beat = open * (0.04 + 0.32 * power * Math.sin(phase)); // low enough to leave the view ahead free
      for (const { arm, hand } of wings) {
        arm.quaternion.slerpQuaternions(FOLDED, OPEN, open).premultiply(roll.setFromAxisAngle(Z, beat));
        arm.scale.x = lerp(0.5, 1, open);
        // the outer half lags behind the inner one
        hand.rotation.set(0, 0.35 * open, open * (0.05 + 0.3 * power * Math.sin(phase - 1)));
      }
    },
  };
}

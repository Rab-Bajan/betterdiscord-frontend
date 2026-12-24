// First-person weapons: the models in the rider's hands, the arm poses holding them and their attack animations.
import * as THREE from 'three';
import { grain } from './horse';
import { disposeTree, mergeColored } from './world/geometry';
import type { WeaponDef, WeaponId } from '../types';

const { clamp, smoothstep } = THREE.MathUtils;
const Y = new THREE.Vector3(0, 1, 0);
const RAISE = 0.22; // s to bring a weapon up or put it away
const RED = '#c8202c', CREAM = '#f3ead6', GREEN = '#2c7a45', GOLD = '#e3ab3a', NAVY = '#25327e', WOOD = '#8a5228', DARK = '#3a2114', STEEL = '#c9d0d8';
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
type Part = readonly [THREE.BufferGeometry, string];

/** An arm of the rider: origin at the wrist, +y along the forearm, +z out of the thumb side of the fist. Left one first. */
export interface Arm { arm: THREE.Group; grip: THREE.Object3D; side: number; rest: THREE.Vector3; turn: THREE.Quaternion }

/**
 * For the arms and weapons: draws them in front of the world, so a wall the rider faces cannot swallow the lance.
 * Depth is squeezed into the nearest 1% of the buffer, which keeps their order among themselves.
 */
export function onTop<M extends THREE.Material>(mat: M): M {
  const compile = mat.onBeforeCompile.bind(mat), key = `${mat.customProgramCacheKey()}|rider-top`;
  mat.onBeforeCompile = (sh, renderer) => {
    compile(sh, renderer);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = 0.02 * gl_Position.z - 0.98 * gl_Position.w;');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Round bar along -z from `z0` to `z1`. */
const bar = (r0: number, r1: number, z0: number, z1: number, seg = 20): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(r1, r0, z0 - z1, seg).rotateX(-Math.PI / 2).translate(0, 0, (z0 + z1) / 2);

/** Points along -z, nock at the origin. */
export function arrowGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [[bar(0.0045, 0.0045, 0, -0.56, 8), '#d9b98a'], [bar(0.011, 0.001, -0.56, -0.62, 8), STEEL], [bar(0.006, 0.006, 0.006, -0.012, 8), DARK]];
  for (let i = 0; i < 3; i++) {
    parts.push([new THREE.BoxGeometry(0.0015, 0.024, 0.11).translate(0, 0.014, -0.08).rotateZ((i * Math.PI * 2) / 3), i ? CREAM : RED]);
  }
  return mergeColored(parts);
}

/** Points along -z, centre at the origin. */
export function rocketGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [
    [bar(0.036, 0.036, 0.14, 0.05), CREAM], [bar(0.036, 0.036, 0.05, -0.04), RED], [bar(0.036, 0.036, -0.04, -0.1), CREAM],
    [bar(0.047, 0.002, -0.1, -0.2), RED], [bar(0.02, 0.03, 0.17, 0.14), DARK],
  ];
  for (let i = 0; i < 3; i++) parts.push([new THREE.BoxGeometry(0.004, 0.035, 0.08).translate(0, 0.045, 0.1).rotateZ((i * Math.PI * 2) / 3), GOLD]);
  return mergeColored(parts);
}

interface Model {
  group: THREE.Group;
  /** Where projectiles leave it, or the tip. */
  muzzle: THREE.Object3D;
  reins: 'left' | 'neck';
  /** Seconds since the last attack; counted for a holstered weapon too. */
  t: number;
  /** Moves the parts and fills the arms' target poses, in camera space. */
  animate(t: number, time: number): void;
}

export function createHeld(camera: THREE.Object3D, arms: readonly Arm[]) {
  const root = new THREE.Group();
  camera.add(root);
  const paint = onTop(grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), v(160, 160, 40), 0.28));
  const metal = onTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75 }));
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material = paint): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    m.frustumCulled = false; // always in view
    to.add(m);
    return m;
  };
  const model = (reins: Model['reins'], mouth: THREE.Vector3, build: (group: THREE.Group) => Model['animate']): Model => {
    const group = new THREE.Group(), muzzle = new THREE.Object3D();
    muzzle.position.copy(mouth);
    group.add(muzzle);
    group.visible = false;
    root.add(group);
    return { group, muzzle, reins, t: Infinity, animate: build(group) };
  };

  const poses = arms.map(() => ({ pos: v(0, 0, 0), quat: new THREE.Quaternion() }));
  const _x = v(0, 0, 0), _y = v(0, 0, 0), _z = v(0, 0, 0), _m = new THREE.Matrix4();
  /** Fist around `at`, forearm along `along`, thumb side towards `thumb`. */
  const reach = (i: number, at: THREE.Vector3, along: THREE.Vector3, thumb: THREE.Vector3): void => {
    const pose = poses[i]!;
    _y.copy(along).normalize();
    _x.crossVectors(_y, thumb).normalize();
    pose.quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z.crossVectors(_x, _y)));
    pose.pos.copy(arms[i]!.grip.position).applyQuaternion(pose.quat).negate().add(at);
  };
  const LEFT = 0, RIGHT = 1;
  const at = v(0, 0, 0), along = v(0, 0, 0), thumb = v(0, 0, 0);

  const models: Record<WeaponId, Model> = {
    kopja: model('left', v(0, 0, -2.5), (group) => {
      const parts: Part[] = [[bar(0.02, 0.017, 0.62, 0.1), WOOD], [bar(0.017, 0.017, 0.1, -0.1), DARK], [bar(0.026, 0.026, 0.66, 0.6), GOLD]];
      const r = (k: number): number => 0.03 - 0.0016 * k;
      for (let k = 0; k < 12; k++) parts.push([bar(r(k), r(k + 1), -0.16 - k * 0.175, -0.16 - (k + 1) * 0.175), k % 2 ? CREAM : RED]);
      add(group, mergeColored(parts));
      const guard = new THREE.LatheGeometry([[0.018, 0], [0.07, 0.012], [0.074, 0.02], [0.06, 0.05], [0.03, 0.09]].map(([x, y]) => new THREE.Vector2(x, y)), 32)
        .rotateX(-Math.PI / 2).translate(0, 0, -0.1);
      add(group, mergeColored([[guard, GOLD], [bar(0.016, 0.016, -2.25, -2.3), GOLD], [bar(0.014, 0.001, -2.3, -2.5), STEEL]]), metal);
      // swallow-tailed pennant below the point, in the national colours
      const cols = 10, rows = 3, flagGeo = new THREE.PlaneGeometry(0.42, 0.2, cols, rows * 2).toNonIndexed();
      const p = flagGeo.getAttribute('position'), shade = new Float32Array(p.count * 3), c = new THREE.Color();
      for (let i = 0; i < p.count; i += 3) {
        const mid = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
        c.set(mid > 0.034 ? RED : mid > -0.034 ? CREAM : GREEN);
        for (let k = i; k < i + 3; k++) c.toArray(shade, k * 3);
      }
      const rest = Array.from({ length: p.count }, (_, i) => {
        const u = p.getX(i) / 0.42 + 0.5, y = p.getY(i);
        return { u: u * (1 - 0.3 * (1 - Math.abs(y) / 0.1) * u), y: y * (1 - 0.35 * u) };
      });
      flagGeo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
      const flag = add(group, flagGeo, onTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
      const axis = v(0, 0, 0), hand = v(0.25, -0.17, -0.52), aim = v(0.1, -0.1, -3.2);
      axis.subVectors(aim, hand).normalize();
      group.quaternion.setFromUnitVectors(v(0, 0, -1), axis);
      return (t, time) => {
        const out = smoothstep(t, 0, 0.09) * (1 - smoothstep(t, 0.2, 0.6));
        group.position.copy(hand).addScaledVector(axis, out * 0.75);
        rest.forEach(({ u, y }, i) => {
          const wave = Math.sin(time * 11 - u * 7) * 0.03 * u;
          p.setXYZ(i, 0.015 + 0.24 * u + wave, y - 0.09 - 0.05 * u, -2.2 + u * 0.34); // streams back, and out to where the rider sees it
        });
        p.needsUpdate = true;
        flag.geometry.computeVertexNormals();
        reach(RIGHT, group.position, along.set(-0.22, 0.9 - 0.3 * out, -0.35 - 0.5 * out), thumb.copy(axis).negate());
        reach(LEFT, at.set(-0.1, -0.24, -0.5), along.set(0.42, 0.55, -0.75), thumb.set(0, 0.8, 0.6));
      };
    }),

    ij: model('neck', v(0.02, 0.02, -0.12), (group) => {
      const profile = [[0, 0], [0.09, -0.012], [0.2, 0.012], [0.32, 0.07], [0.4, 0.1], [0.45, 0.085], [0.475, 0.05]] as const;
      const parts: Part[] = [[new THREE.CylinderGeometry(0.0165, 0.0165, 0.12, 20), DARK]];
      for (const s of [1, -1]) {
        const curve = new THREE.CatmullRomCurve3(profile.map(([y, z]) => v(0, y * s, z)));
        const tube = new THREE.TubeGeometry(curve, 40, 0.0115, 12), pos = tube.getAttribute('position');
        for (let i = 0; i < pos.count; i++) { // tapers to the tip, wide and flat in the middle of the limb
          const u = Math.floor(i / 13) / 40, c = curve.getPointAt(u), w = 1 - 0.55 * u;
          pos.setXYZ(i, pos.getX(i) * w * (1.35 - 0.4 * u), c.y + (pos.getY(i) - c.y) * w, c.z + (pos.getZ(i) - c.z) * w);
        }
        parts.push([tube, WOOD]);
        for (const [u, color] of [[0.16, GOLD], [0.2, RED], [0.24, GOLD], [0.72, GOLD], [0.76, RED], [0.8, GOLD]] as const) {
          const c = curve.getPointAt(u), dir = curve.getTangentAt(u);
          parts.push([new THREE.CylinderGeometry(0.0125, 0.0125, 0.012, 14).scale((1.35 - 0.4 * u) * (1 - 0.5 * u), 1, 1 - 0.45 * u)
            .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir)).translate(c.x, c.y, c.z), color]);
        }
        parts.push([new THREE.SphereGeometry(0.009, 12, 10).translate(0, 0.475 * s, 0.05), CREAM]);
      }
      add(group, mergeColored(parts));
      const cord = mergeColored([[new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6), CREAM]]);
      const strings = [add(group, cord), add(group, cord)], tips = [v(0, 0.44, 0.09), v(0, -0.44, 0.09)];
      const arrow = add(group, arrowGeometry());
      const bow = v(-0.115, -0.125, -0.78), nock = v(0, 0, 0), span = v(0, 0, 0);
      group.rotation.set(0, 0, 0.3); // canted, its top to the left and out of the line of sight
      return (t, time) => {
        const load = smoothstep(t, 0.3, 0.55), draw = smoothstep(t, 0.55, 0.88), twang = Math.exp(-t * 14) * Math.sin(t * 90) * 0.02;
        group.position.copy(bow);
        group.position.z -= Math.exp(-t * 9) * 0.04;
        nock.set(0.02 * draw, 0.02, 0.09 + 0.23 * draw + twang + Math.sin(time * 1.7) * 0.002 * draw);
        strings.forEach((s, i) => {
          span.subVectors(tips[i]!, nock);
          s.position.copy(nock).addScaledVector(span, 0.5);
          s.scale.y = span.length();
          s.quaternion.setFromUnitVectors(Y, span.normalize());
        });
        arrow.visible = load > 0.5;
        arrow.position.copy(nock);
        arrow.position.x += 0.02 * (1 - draw);
        reach(LEFT, group.position, along.set(0.25, 0.32, -0.9), thumb.set(-0.3, 0.95, 0.1));
        // after the shot the hand drops to the quiver and comes back with the next arrow
        at.copy(nock).applyQuaternion(group.quaternion).add(group.position);
        at.x += 0.035 + 0.2 * (1 - load);
        at.y -= 0.03 + 0.45 * (1 - load) * smoothstep(t, 0.02, 0.25);
        at.z += 0.012 + 0.1 * (1 - load) * smoothstep(t, 0, 0.1);
        reach(RIGHT, at, along.set(-0.72, 0.42, -0.55), thumb.set(-0.25, 0.95, 0.15));
      };
    }),

    tuzijatek: model('left', v(0, 0.115, -0.62), (group) => {
      const tube = new THREE.LatheGeometry(([[0.045, -0.24], [0.066, -0.24], [0.066, -0.21], [0.052, -0.17], [0.052, 0.42], [0.058, 0.46], [0.074, 0.54], [0.068, 0.545], [0.05, 0.46], [0.045, 0.3], [0.045, -0.24]] as const)
        .map(([x, y]) => new THREE.Vector2(x, y)), 36).rotateX(-Math.PI / 2).translate(0, 0.115, 0);
      const parts: Part[] = [[tube, NAVY], [new THREE.CylinderGeometry(0.0165, 0.019, 0.15, 18).rotateX(0.12).translate(0, -0.01, 0), DARK],
        [new THREE.BoxGeometry(0.03, 0.02, 0.16).translate(0, 0.064, -0.02), DARK]];
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5, r = i % 2 ? 0.008 : 0.019;
        star[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
      }
      for (let k = 0; k < 4; k++) for (let j = 0; j < 5; j++) { // painted stars, slightly proud of the tube
        parts.push([new THREE.ExtrudeGeometry(star, { depth: 0.0025, bevelEnabled: false }).translate(0, 0, 0.0515)
          .rotateY(((j + (k % 2) / 2) * Math.PI * 2) / 5).rotateX(-Math.PI / 2).translate(0, 0.115, 0.08 - k * 0.12), k % 2 ? CREAM : GOLD]);
      }
      add(group, mergeColored(parts));
      const ring = (z: number, r: number, w: number): Part => [new THREE.TorusGeometry(r, w, 12, 40).translate(0, 0.115, z), GOLD];
      add(group, mergeColored([ring(0.24, 0.06, 0.008), ring(0.155, 0.053, 0.005), ring(-0.38, 0.053, 0.005), ring(-0.54, 0.071, 0.007),
        [new THREE.TorusGeometry(0.024, 0.0035, 8, 20, Math.PI * 1.1).rotateY(Math.PI / 2).rotateX(-0.6).translate(0, 0.03, -0.05), STEEL]]), metal);
      const rocket = add(group, rocketGeometry());
      const hand = v(0.23, -0.265, -0.59);
      group.scale.setScalar(0.85);
      return (t) => {
        const kick = Math.exp(-t * 7) * smoothstep(t, 0, 0.03), load = smoothstep(t, 1.1, 1.5);
        group.position.copy(hand);
        group.position.z += 0.12 * kick;
        group.position.y += 0.03 * kick - 0.05 * smoothstep(t, 0.6, 1) * (1 - smoothstep(t, 1.5, 1.9));
        group.rotation.set(0.015 + 0.35 * kick, 0.045, 0);
        rocket.visible = load > 0;
        rocket.position.set(0, 0.115, -0.25 - 0.2 * load);
        reach(RIGHT, group.position, along.set(-0.28, 0.3, -0.9), thumb.set(0, 0.95, 0.25));
        reach(LEFT, at.set(-0.1, -0.24, -0.5), along.set(0.42, 0.55, -0.75), thumb.set(0, 0.8, 0.6));
      };
    }),
  };

  let want: WeaponDef | null = null, now: WeaponDef | null = null, raised = 0, time = 0;

  return {
    hold(weapon: WeaponDef | null): void { want = weapon; },
    /** World position of the muzzle if the weapon was up and ready, and starts its animation. */
    attack(): THREE.Vector3 | null {
      if (!now || now !== want || raised < 1 || models[now.id].t < now.cooldown) return null;
      models[now.id].t = 0;
      return models[now.id].muzzle.getWorldPosition(v(0, 0, 0));
    },
    /** Moves the arms from their riding pose to the weapon. Returns where the reins go, null while both hands hold them. */
    update(dt: number, bob: THREE.Vector3): Model['reins'] | null {
      time += dt;
      for (const m of Object.values(models)) m.t += dt;
      raised = clamp(raised + (now === want ? dt : -dt) / RAISE, 0, 1);
      if (now !== want && (!now || !raised)) {
        if (now) models[now.id].group.visible = false;
        else raised = 0; // empty hands have nothing to lower first
        now = want;
        if (now) models[now.id].group.visible = true;
      }
      if (!now) return null;
      const k = smoothstep(raised, 0, 1), m = models[now.id];
      m.animate(Math.min(m.t, 60), time);
      root.position.copy(bob);
      root.position.y -= 0.5 * (1 - k);
      arms.forEach(({ arm }, i) => {
        const pose = poses[i]!;
        arm.position.lerp(_x.copy(pose.pos).add(root.position), k);
        arm.quaternion.slerp(pose.quat, k);
      });
      return m.reins;
    },
    dispose(): void { disposeTree(root); },
  };
}

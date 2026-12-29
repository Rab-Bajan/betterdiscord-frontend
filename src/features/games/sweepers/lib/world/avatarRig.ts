// Procedurális csontvázas munkásfigura (137/138): kantáros farmer, narancs mellény fényvisszaverő
// csíkokkal, bakancs, simlis sapka; AnimationMixer alsó / felső test klipekkel (I.7, nincs .glb).
import * as THREE from 'three';
import { AssetCache } from '../engine/AssetCache';
import { detailOn, PartsBuilder, type PbrPreset } from './geometryKit';
import { litMaterial } from './materials';
import { SPRINT_SPEED, WALK_SPEED } from '../movement/MovementModel';
import type { PlayerAnimState } from '../../types';

/** Bone order = skinIndex. Lower body: hips + legs; upper body: spine, chest, arms (disjoint, so they blend). */
export const RIG_BONES = ['hips', 'spine', 'chest', 'head', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR', 'thighL', 'shinL', 'thighR', 'shinR'] as const;
type BoneName = (typeof RIG_BONES)[number];
const BONE: Readonly<Record<BoneName, number>> = { hips: 0, spine: 1, chest: 2, head: 3, upperArmL: 4, forearmL: 5, upperArmR: 6, forearmR: 7, thighL: 8, shinL: 9, thighR: 10, shinR: 11 };

export const LOWER_CLIPS = ['IDLE', 'WALK', 'SPRINT', 'SIT'] as const;
export const UPPER_CLIPS = ['ARMS_IDLE', 'ARMS_WALK', 'ARMS_SPRINT', 'SWEEP', 'HOLD_BAG', 'VACUUM', 'WHEEL', 'PUSH'] as const;
export type LowerClip = (typeof LOWER_CLIPS)[number];
export type UpperClip = (typeof UPPER_CLIPS)[number];
export interface AnimPair {
  readonly lower: LowerClip;
  readonly upper: UpperClip;
}

/** State changes cross-fade this long (138). */
export const CROSSFADE_S = 0.2;
/** Ground speed (m/s) below which the legs stand, and the walk / sprint split. */
const STAND_SPEED = 0.4;
const SPRINT_FROM = (WALK_SPEED + SPRINT_SPEED) / 2;

const UPPER_OF: Readonly<Partial<Record<PlayerAnimState, UpperClip>>> = {
  SWEEPING_ARCS: 'SWEEP',
  HOLDING_BAG: 'HOLD_BAG',
  OPERATING_VACUUM: 'VACUUM',
  DRIVING_VEHICLE: 'WHEEL',
  PUSHING_CART: 'PUSH'
};
const ARMS_OF: Readonly<Record<LowerClip, UpperClip>> = { IDLE: 'ARMS_IDLE', WALK: 'ARMS_WALK', SPRINT: 'ARMS_SPRINT', SIT: 'ARMS_IDLE' };

const PAIRS = new Map<string, AnimPair>();
/** The 8 wire states → (lower, upper): legs by the ground speed (or seated), arms by the state, else the legs' swing. Pairs are shared (no per-frame object). */
export function animPair(state: PlayerAnimState, speed: number, seated: boolean): AnimPair {
  const lower: LowerClip = seated || state === 'DRIVING_VEHICLE' ? 'SIT' : speed < STAND_SPEED ? 'IDLE' : speed < SPRINT_FROM ? 'WALK' : 'SPRINT';
  const upper = UPPER_OF[state] ?? ARMS_OF[lower];
  const key = `${lower}|${upper}`;
  let pair = PAIRS.get(key);
  if (!pair) {
    pair = { lower, upper };
    PAIRS.set(key, pair);
  }
  return pair;
}

// bind pose (figure root at the feet, facing -Z): bone head positions in figure space
const BIND: Readonly<Record<BoneName, readonly [number, number, number]>> = {
  hips: [0, 0.95, 0],
  spine: [0, 1.07, 0],
  chest: [0, 1.32, 0],
  head: [0, 1.54, 0],
  upperArmL: [-0.25, 1.44, 0],
  forearmL: [-0.25, 1.16, 0],
  upperArmR: [0.25, 1.44, 0],
  forearmR: [0.25, 1.16, 0],
  thighL: [-0.11, 0.92, 0],
  shinL: [-0.11, 0.5, 0],
  thighR: [0.11, 0.92, 0],
  shinR: [0.11, 0.5, 0]
};
const PARENT: Readonly<Record<BoneName, BoneName | null>> = {
  hips: null, spine: 'hips', chest: 'spine', head: 'chest',
  upperArmL: 'chest', forearmL: 'upperArmL', upperArmR: 'chest', forearmR: 'upperArmR',
  thighL: 'hips', shinL: 'thighL', thighR: 'hips', shinR: 'thighR'
};

/** I.7 DEFAULT colours. */
const DENIM = 0x34568f;
const VEST = 0xff7a1a;
const STRIPE = 0xd8ff2a;
const SHIRT = 0x4a505c;
const SKIN = 0xe0b48f;
const BOOT = 0x151515;
const PEAK = 0x202020;
/** Work clothes: denim and shirt cloth, the vest and its reflective stripes, rubber boots, a plastic peak. */
const AVATAR_PBR = new Map<number, PbrPreset>([[DENIM, 'cloth'], [SHIRT, 'cloth'], [VEST, 'hivis'], [STRIPE, 'hivis'], [BOOT, 'rubber'], [PEAK, 'plastic']]);
const avatarPbr = (color: number): PbrPreset => AVATAR_PBR.get(color) ?? 'default';

/** Every part is rigid on one bone (skinWeight 1): one merged geometry, one draw call, one shadow caster. */
export function avatarGeometry(capHex: number, hi = false): THREE.BufferGeometry {
  return AssetCache.get().geometry(`fig.rig.${capHex.toString(16)}${hi ? '.hi' : ''}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    // high/ultra limbs are capsules (rounded joints) instead of cylinders; base at y, like `cyl`
    const limb = (b: PartsBuilder, r0: number, r1: number, h: number, color: number, x: number, y: number): PartsBuilder =>
      hi ? b.add(new THREE.CapsuleGeometry((r0 + r1) / 2, h - r0 - r1, 2, 8), color, { x, y: y + h / 2 }) : b.cyl(r0, r1, h, color, { x, y });
    const bone = (name: BoneName, build: (b: PartsBuilder) => PartsBuilder): void => {
      const g = build(new PartsBuilder(avatarPbr, { detail: hi })).build();
      const n = g.getAttribute('position').count;
      const idx = new Uint16Array(n * 4);
      const w = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        idx[i * 4] = BONE[name];
        w[i * 4] = 1;
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
      parts.push(g);
    };
    bone('hips', (b) => b.box(0.36, 0.22, 0.22, DENIM, { y: 0.95 }));
    bone('spine', (b) => b.box(0.37, 0.26, 0.21, DENIM, { y: 1.12 }));
    bone('chest', (b) => b
      .box(0.42, 0.32, 0.25, VEST, { y: 1.32 })
      .box(0.425, 0.04, 0.255, STRIPE, { y: 1.24 })
      .box(0.425, 0.04, 0.255, STRIPE, { y: 1.38 })
      .box(0.14, 0.12, 0.02, DENIM, { y: 1.27, z: -0.13 })); // the overall bib under the open vest
    bone('head', (b) => {
      // explicit sphere geometry: the detail builder's ×1.6 sphere refinement would triple the head (16 figures × 4 passes)
      b.add(new THREE.SphereGeometry(0.13, hi ? 12 : 14, 10), SKIN, { y: 1.67 })
        .add(new THREE.SphereGeometry(0.14, hi ? 10 : 14, hi ? 5 : 7, 0, Math.PI * 2, 0, Math.PI / 2), capHex, { y: 1.71 });
      if (!hi) return b.box(0.2, 0.025, 0.13, PEAK, { y: 1.715, z: -0.15 });
      // curved cap brim, a button on top, ears and a nose
      b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.018, 16, 1, false, Math.PI / 2, Math.PI), PEAK, { y: 1.712, z: -0.1, sz: 0.75, rx: -0.12 });
      b.add(new THREE.SphereGeometry(0.018, 6, 4), capHex, { y: 1.85 });
      for (const sx of [-1, 1]) b.add(new THREE.SphereGeometry(0.03, 8, 6), SKIN, { x: sx * 0.128, y: 1.66, sz: 0.6 });
      return b.box(0.03, 0.045, 0.04, SKIN, { y: 1.65, z: -0.13 });
    });
    if (hi) {
      // dungaree straps over the shoulders and a vest pocket
      bone('chest', (b) => {
        for (const sx of [-1, 1]) b.box(0.05, 0.3, 0.012, DENIM, { x: sx * 0.09, y: 1.33, z: -0.131 });
        return b.box(0.09, 0.07, 0.012, VEST, { x: 0.12, y: 1.3, z: -0.131 });
      });
    }
    for (const side of ['L', 'R'] as const) {
      const x = side === 'L' ? -0.25 : 0.25;
      bone(`upperArm${side}`, (b) => limb(b, 0.055, 0.06, 0.28, SHIRT, x, 1.16));
      bone(`forearm${side}`, (b) => {
        limb(b, 0.05, 0.055, 0.24, SHIRT, x, 0.92);
        if (!hi) return b.sphere(0.055, SKIN, { x, y: 0.88 });
        // a work-gloved hand: palm block, fingers, thumb
        return b.box(0.05, 0.09, 0.085, 0x6b5a3a, { x, y: 0.86, pbr: 'cloth' })
          .box(0.045, 0.06, 0.075, 0x6b5a3a, { x, y: 0.79, z: -0.005, pbr: 'cloth' })
          .box(0.03, 0.05, 0.03, 0x6b5a3a, { x: x + (side === 'L' ? 0.03 : -0.03), y: 0.86, z: -0.05, rx: 0.4, pbr: 'cloth' });
      });
      const lx = side === 'L' ? -0.11 : 0.11;
      bone(`thigh${side}`, (b) => limb(b, 0.07, 0.08, 0.42, DENIM, lx, 0.5));
      bone(`shin${side}`, (b) => {
        limb(b, 0.062, 0.07, 0.4, DENIM, lx, 0.1);
        if (!hi) return b.box(0.13, 0.11, 0.24, BOOT, { x: lx, y: 0.055, z: -0.04 });
        // rubber boot: shaft, rounded toe cap, a thicker sole with a heel
        return b.box(0.13, 0.16, 0.15, BOOT, { x: lx, y: 0.11, z: 0.0 })
          .add(new THREE.SphereGeometry(0.068, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), BOOT, { x: lx, y: 0.025, z: -0.09, sz: 1.3 })
          .box(0.14, 0.03, 0.27, 0x0a0a0a, { x: lx, y: 0.015, z: -0.04 })
          .box(0.13, 0.03, 0.07, 0x0a0a0a, { x: lx, y: 0.04, z: 0.06 });
      });
    }
    const out = mergeSkinned(parts);
    for (const p of parts) p.dispose();
    return out;
  });
}

function mergeSkinned(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = ['position', 'normal', 'uv', 'color', 'pbr', 'skinIndex', 'skinWeight'] as const;
  const total = parts.reduce((s, p) => s + p.getAttribute('position').count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const first = parts[0]?.getAttribute(name);
    if (!first) continue;
    const size = first.itemSize;
    const data = name === 'skinIndex' ? new Uint16Array(total * size) : new Float32Array(total * size);
    let at = 0;
    for (const p of parts) {
      const a = p.getAttribute(name);
      data.set(a.array, at);
      at += a.count * size;
    }
    out.setAttribute(name, data instanceof Uint16Array ? new THREE.Uint16BufferAttribute(data, size) : new THREE.Float32BufferAttribute(data, size));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

const DEG = Math.PI / 180;
const q = new THREE.Quaternion();
const e = new THREE.Euler();
/** Rotation keys of one bone: [t, rxDeg, ryDeg, rzDeg]. */
function track(name: BoneName, keys: readonly (readonly [number, number, number, number])[]): THREE.QuaternionKeyframeTrack {
  const times = keys.map((k) => k[0]);
  const values = keys.flatMap(([, x, y, z]) => q.setFromEuler(e.set(x * DEG, y * DEG, z * DEG)).toArray());
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
}
const still = (name: BoneName, x = 0, y = 0, z = 0): THREE.QuaternionKeyframeTrack => track(name, [[0, x, y, z], [1, x, y, z]]);
/** A loop swinging rx by ±amp over `period` (phase 0 or half a period); spine rx < 0 leans forward. */
const swing = (name: BoneName, period: number, amp: number, base = 0, half = false): THREE.QuaternionKeyframeTrack => {
  const s = half ? -1 : 1;
  return track(name, [[0, base, 0, 0], [period / 4, base + s * amp, 0, 0], [period / 2, base, 0, 0], [(3 * period) / 4, base - s * amp, 0, 0], [period, base, 0, 0]]);
};
/** Knee bend 0 → bend → 0 once a stride (rx > 0 swings a limb forward, -Z; a knee folds back with rx < 0). */
const knee = (name: BoneName, period: number, bend: number, half = false): THREE.QuaternionKeyframeTrack =>
  track(name, half
    ? [[0, 0, 0, 0], [period / 2, 0, 0, 0], [(3 * period) / 4, bend, 0, 0], [period, 0, 0, 0]]
    : [[0, 0, 0, 0], [period / 4, bend, 0, 0], [period / 2, 0, 0, 0], [period, 0, 0, 0]]);

const WALK_S = 1.0;
const SPRINT_S = 0.66;

function buildClips(): ReadonlyMap<LowerClip | UpperClip, THREE.AnimationClip> {
  const clip = (name: LowerClip | UpperClip, duration: number, tracks: THREE.KeyframeTrack[]): [LowerClip | UpperClip, THREE.AnimationClip] => [name, new THREE.AnimationClip(name, duration, tracks)];
  const walkLegs = (period: number, amp: number, bend: number): THREE.KeyframeTrack[] => [
    still('hips'),
    swing('thighL', period, amp),
    swing('thighR', period, amp, 0, true),
    knee('shinL', period, -bend),
    knee('shinR', period, -bend, true)
  ];
  const armsSwing = (period: number, amp: number, lean: number): THREE.KeyframeTrack[] => [
    still('spine', -lean),
    still('chest'),
    swing('upperArmL', period, amp, 0, true),
    swing('upperArmR', period, amp),
    still('forearmL', 15),
    still('forearmR', 15)
  ];
  const arms = (spine: number, ua: number, fa: number, extra: THREE.KeyframeTrack[] = []): THREE.KeyframeTrack[] => {
    const named = new Set(extra.map((t) => t.name.split('.')[0]));
    const base: THREE.KeyframeTrack[] = [still('spine', -spine), still('chest'), still('upperArmL', ua), still('upperArmR', ua), still('forearmL', fa), still('forearmR', fa)];
    return [...base.filter((t) => !named.has(t.name.split('.')[0])), ...extra];
  };
  return new Map([
    clip('IDLE', 2, [still('hips'), still('thighL'), still('thighR'), still('shinL'), still('shinR')]),
    clip('WALK', WALK_S, walkLegs(WALK_S, 25, 30)),
    clip('SPRINT', SPRINT_S, walkLegs(SPRINT_S, 42, 55)),
    clip('SIT', 1, [still('hips'), still('thighL', 85), still('thighR', 85), still('shinL', -85), still('shinR', -85)]),
    clip('ARMS_IDLE', 2, arms(0, 0, 5)),
    clip('ARMS_WALK', WALK_S, armsSwing(WALK_S, 22, 3)),
    clip('ARMS_SPRINT', SPRINT_S, armsSwing(SPRINT_S, 40, 10)),
    // side-to-side broom sweep: the torso twists, both arms low forward
    clip('SWEEP', 1, arms(12, 40, 30, [
      track('chest', [[0, 0, -25, 0], [0.5, 0, 25, 0], [1, 0, -25, 0]]),
      track('upperArmR', [[0, 45, 0, 15], [0.5, 45, 0, -15], [1, 45, 0, 15]])
    ])),
    clip('HOLD_BAG', 1, arms(5, 35, 20)),
    clip('VACUUM', 0.2, arms(8, 55, 25, [track('forearmR', [[0, 25, 0, 0], [0.1, 28, 0, 2], [0.2, 25, 0, 0]])])),
    clip('WHEEL', 1, arms(0, 60, 35)),
    clip('PUSH', 1, arms(18, 70, 10))
  ]);
}

let clips: ReadonlyMap<LowerClip | UpperClip, THREE.AnimationClip> | null = null;
/** Procedural clips, built once and shared by every figure's mixer. */
export function rigClips(): ReadonlyMap<LowerClip | UpperClip, THREE.AnimationClip> {
  clips ??= buildClips();
  return clips;
}

/** One figure: its skinned mesh (own skeleton), mixer and the playing lower / upper actions. */
export class AvatarRig {
  readonly mesh: THREE.SkinnedMesh;
  readonly mixer: THREE.AnimationMixer;
  #pair: AnimPair | null = null;
  readonly #actions = new Map<string, THREE.AnimationAction>();

  constructor(capHex: number) {
    const bones = RIG_BONES.map((name) => {
      const b = new THREE.Bone();
      b.name = name;
      return b;
    });
    RIG_BONES.forEach((name, i) => {
      const bone = bones[i];
      const parent = PARENT[name];
      const [x, y, z] = BIND[name];
      if (!bone) return;
      if (parent === null) bone.position.set(x, y, z);
      else {
        const [px, py, pz] = BIND[parent];
        bone.position.set(x - px, y - py, z - pz);
        bones[BONE[parent]]?.add(bone);
      }
    });
    const hi = detailOn();
    this.mesh = new THREE.SkinnedMesh(avatarGeometry(capHex, hi), litMaterial(hi));
    const root = bones[0];
    if (root) this.mesh.add(root);
    this.mesh.bind(new THREE.Skeleton(bones));
    this.mesh.castShadow = true; // into the sun map and both lamp maps
    this.mesh.frustumCulled = false; // the bind-pose bounds do not follow the bones
    this.mixer = new THREE.AnimationMixer(this.mesh);
  }

  get pair(): AnimPair | null {
    return this.#pair;
  }

  /** Switches the lower / upper clips with a CROSSFADE_S cross-fade each. */
  play(next: AnimPair): void {
    const prev = this.#pair;
    this.#pair = next;
    for (const part of ['lower', 'upper'] as const) {
      if (prev && prev[part] === next[part]) continue;
      const to = this.#action(next[part]);
      to.reset().setEffectiveWeight(1).play();
      if (prev) to.crossFadeFrom(this.#action(prev[part]), CROSSFADE_S, false);
    }
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  #action(name: LowerClip | UpperClip): THREE.AnimationAction {
    let a = this.#actions.get(name);
    const clip = rigClips().get(name);
    if (!a && clip) {
      a = this.mixer.clipAction(clip);
      this.#actions.set(name, a);
    }
    if (!a) throw new Error(`missing clip ${name}`);
    return a;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mesh);
    this.mesh.skeleton.dispose();
    this.mesh.removeFromParent();
  }
}

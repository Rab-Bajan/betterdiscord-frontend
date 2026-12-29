// Pedestrians: instanced body parts, a sidewalk walk graph, and the knock -> fly -> lie -> fade -> respawn cycle.
import * as THREE from 'three';
import { disposeTree, mergeColored } from './world/geometry';
import type { Ped, Peds, Segment, World } from '../types';

const G = 9.81, PIVOT = 0.95, Y_OFF = 0.03; // PIVOT: hip height the body rotates around; Y_OFF: sidewalk surface
const NECK = 1.56, MARGIN = 0.3, LIE_SECONDS = 4.5, FADE_SECONDS = 1.2;
const UP = new THREE.Vector3(0, 1, 0);
const SKIN = ['#f3d6c2', '#eac0a0', '#d9a682', '#c08a64', '#9c6644', '#6e4529', '#4f311e'];
const HAIR = ['#1d1714', '#2e211a', '#4a3222', '#6d4a2c', '#b08850', '#d8c08a', '#8c8c8c', '#d9d9d9', '#7a3418'];
const SHIRT = ['#f2f2f0', '#1f2a44', '#b52a2a', '#222222', '#8a8f96', '#86b4dc', '#e7c84a', '#3f7a4a', '#e48fb0', '#e07a32', '#6b4f8a', '#c9c2b0', '#2f8f8a'];
const PANTS = ['#3a5578', '#2b3d5a', '#1c1c1e', '#cfc2a2', '#6b6b6b', '#7a6a4a', '#4a5a3a', '#5a7fa8'];
const SHOES = ['#1a1a1a', '#f0f0ee', '#5a3a22', '#8a8f96', '#7a2a2a'];
const rr = (a: number, b: number): number => a + (b - a) * Math.random();
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const shaded = (list: readonly (readonly [THREE.BufferGeometry, number])[]): THREE.BufferGeometry =>
  mergeColored(list.map(([g, s]) => [g, new THREE.Color(s, s, s)] as const));
const cap = (r: number, l: number): THREE.CapsuleGeometry => new THREE.CapsuleGeometry(r, l, 3, 8);
const ball = (r: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 8, 6).translate(x, y, z);
const lathe = (prof: readonly (readonly [number, number])[], depth: number): THREE.BufferGeometry =>
  new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14).scale(1, 1, depth);
/** Tapered limb hanging down from its joint at the origin. */
const limb = (r0: number, r1: number, len: number): (readonly [THREE.BufferGeometry, number])[] => [
  [new THREE.CylinderGeometry(r0, r1, len, 10, 1, true).translate(0, -len / 2, 0), 1], [ball(r0, 0, 0, 0), 1], [ball(r1, 0, -len, 0), 1],
];

// Body frame: feet at the origin, facing +z, left = +x. The grey shade multiplies the per-person instance colour.
function bodyParts() {
  const hairCap = (): THREE.BufferGeometry => new THREE.SphereGeometry(0.114, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.35).scale(1, 1.1, 1.08).translate(0, 1.735, -0.01);
  return {
    pelvis: shaded([[cap(0.1, 0.13).rotateZ(Math.PI / 2).scale(1, 1, 1.05).translate(0, 0.97, 0), 1], [lathe([[0.158, 1.02], [0.158, 1.06]], 0.72), 0.3]]),
    torso: shaded([[lathe([[0.15, 1.0], [0.146, 1.12], [0.17, 1.28], [0.188, 1.4], [0.165, 1.48], [0.09, 1.53], [0.055, 1.55]], 0.68), 1]]),
    head: shaded([
      [new THREE.SphereGeometry(0.105, 16, 12).scale(0.95, 1.17, 1.03).translate(0, 1.72, 0), 1],
      [ball(0.07, 0, 1.645, 0.03), 1], [new THREE.CylinderGeometry(0.045, 0.054, 0.16, 8).translate(0, 1.58, 0), 0.95],
      [new THREE.ConeGeometry(0.018, 0.05, 6).rotateX(0.25).translate(0, 1.705, 0.11), 0.95],
      ...[-1, 1].flatMap((s): (readonly [THREE.BufferGeometry, number])[] => [
        [ball(0.0125, s * 0.038, 1.735, 0.097), 0.04], [new THREE.BoxGeometry(0.036, 0.008, 0.012).translate(s * 0.038, 1.762, 0.1), 0.2],
        [new THREE.SphereGeometry(0.024, 6, 5).scale(0.5, 1.2, 0.8).translate(s * 0.103, 1.715, 0), 0.92],
      ]),
      [new THREE.BoxGeometry(0.045, 0.008, 0.01).translate(0, 1.662, 0.1), 0.5],
    ]),
    hairShort: shaded([[hairCap(), 1]]),
    hairLong: shaded([[hairCap(), 1], [cap(0.1, 0.2).scale(1.05, 1, 0.5).translate(0, 1.6, -0.07), 0.95]]),
    hat: shaded([[new THREE.SphereGeometry(0.121, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.76, 0), 1], [new THREE.CylinderGeometry(0.1, 0.1, 0.014, 14).scale(1, 1, 1.1).translate(0, 1.765, 0.075), 0.8]]),
    skirt: shaded([[lathe([[0.235, 0.55], [0.2, 0.75], [0.15, 1.04]], 0.85), 1]]),
    backpack: shaded([[cap(0.12, 0.17).scale(1.05, 1, 0.6).translate(0, 1.29, -0.18), 1], [cap(0.075, 0.08).scale(1.1, 1, 0.5).translate(0, 1.22, -0.25), 0.7]]),
    upperArm: shaded(limb(0.056, 0.043, 0.28)),
    lowerArm: shaded([...limb(0.041, 0.03, 0.24), [new THREE.SphereGeometry(0.046, 8, 6).scale(0.62, 1.35, 0.85).translate(0, -0.29, 0.005), 1]]),
    thigh: shaded(limb(0.086, 0.06, 0.44)),
    shin: shaded(limb(0.06, 0.042, 0.4)),
    shoe: shaded([[cap(0.045, 0.14).rotateX(Math.PI / 2).scale(1, 0.95, 1).translate(0, -0.435, 0.055), 1], [new THREE.BoxGeometry(0.09, 0.025, 0.23).translate(0, -0.475, 0.055), 0.35]]),
  };
}
type PartName = keyof ReturnType<typeof bodyParts>;
const PAIRED: readonly PartName[] = ['upperArm', 'lowerArm', 'thigh', 'shin', 'shoe'];

interface Walker extends Ped {
  state: 'walk' | 'fly' | 'lie' | 'gone';
  timer: number; wait: number; fade: number; bounces: number;
  /** Position on the walk graph: segment, distance walked, end it came from, sideways offset. */
  seg: number; t: number; from: 0 | 1; lat: number;
  yaw: number; look: number; phase: number; flail: number;
  /** Seconds left standing still, and the 0..1 blend between standing and walking. */
  idle: number; gait: number;
  scale: number; build: number; speed: number;
  dress: boolean; longHair: boolean; hat: boolean; backpack: boolean;
  /** Height of the ground or roof below, tracked while knocked over. */
  floor: number;
  pose: Pose; colors: Record<PartName, THREE.Color>;
  com: THREE.Vector3; vel: THREE.Vector3; angVel: THREE.Vector3;
  q: THREE.Quaternion; qFrom: THREE.Quaternion; qLie: THREE.Quaternion;
}
interface Pose { th: number; kL: number; kR: number; sh: number; el: number; abd: number; legAbd: number; twist: number; flail: boolean }
const restPose = (): Pose => ({ th: 0, kL: 0.1, kR: 0.1, sh: 0, el: -0.3, abd: 0.07, legAbd: 0.02, twist: 0, flail: false });

export function createPedestrians(scene: THREE.Scene, world: World & { camPos?: THREE.Vector3 }, count = 60): Peds {
  const segs = world.sidewalks.map(({ a, b }: Segment) => ({ a, b, len: a.distanceTo(b), dir: b.clone().sub(a).normalize() }));
  if (!segs.length) count = 0;
  // corner graph: for each segment end, the segments that start or end there
  const corners = new Map<string, [number, 0 | 1][]>(), corner = (p: THREE.Vector3): string => `${Math.round(p.x)},${Math.round(p.z)}`;
  segs.forEach((s, i) => ([s.a, s.b] as const).forEach((e, end) => {
    const key = corner(e), ends = corners.get(key);
    if (ends) ends.push([i, end as 0 | 1]); else corners.set(key, [[i, end as 0 | 1]]);
  }));
  const links = segs.map((s, i) => [s.a, s.b].map((e) => corners.get(corner(e))!.filter(([j]) => j !== i)));

  // dithered fade, so knocked people (and their shadows) dissolve without transparency sorting
  const dither = <T extends THREE.Material>(m: T): T => {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;');
    };
    m.customProgramCacheKey = () => 'rider-ped-fade';
    return m;
  };
  const mat = dither(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));
  const depthMat = dither(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));

  const root = new THREE.Group();
  root.name = 'rider-peds';
  scene.add(root);
  const parts = Object.fromEntries(Object.entries(bodyParts()).map(([name, geo]) => {
    const n = PAIRED.includes(name as PartName) ? count * 2 : count;
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', fade);
    const im: THREE.InstancedMesh = new THREE.InstancedMesh(geo, mat, n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.customDepthMaterial = depthMat;
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false; // instances move every frame, a cached bounding sphere would be stale
    root.add(im);
    return [name, { im, fade }];
  })) as Record<PartName, { im: THREE.InstancedMesh; fade: THREE.InstancedBufferAttribute }>;

  const camPos = world.camPos ?? world.spawn;
  const tmpV = new THREE.Vector3(), target = new THREE.Vector3(), dq = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3();
  const body = new THREE.Matrix4(), chest = new THREE.Matrix4(), head = new THREE.Matrix4(), A = new THREE.Matrix4(), B = new THREE.Matrix4(), local = new THREE.Matrix4();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), pivotM = new THREE.Matrix4().makeTranslation(0, -PIVOT, 0);

  const pointOn = (seg: number, t: number, from: 0 | 1, lat: number, out: THREE.Vector3): THREE.Vector3 => {
    const s = segs[seg]!, d = from === 0 ? t : s.len - t;
    return out.set(s.a.x + s.dir.x * d - s.dir.z * lat, 0, s.a.z + s.dir.z * d + s.dir.x * lat);
  };

  /** Put a walker on a random spot, preferably within [minD, maxD] of `center` and away from where it was. */
  const place = (p: Walker, center: THREE.Vector3, minD: number, maxD: number, awayD = 0): void => {
    const old = tmpV.copy(p.pos), close: number[] = [];
    segs.forEach(({ a, len }, i) => { if (a.distanceTo(center) < maxD + len) close.push(i); });
    for (let k = 0; k < 80; k++) {
      p.seg = close.length ? pick(close) : Math.floor(Math.random() * segs.length); p.t = Math.random() * segs[p.seg]!.len;
      p.from = Math.random() < 0.5 ? 0 : 1; p.lat = rr(-1, 1);
      pointOn(p.seg, p.t, p.from, p.lat, p.pos);
      const d = Math.hypot(p.pos.x - center.x, p.pos.z - center.z);
      if (d >= minD && d <= maxD && p.pos.distanceTo(old) >= awayD) break;
    }
    const { dir } = segs[p.seg]!, sign = p.from === 0 ? 1 : -1;
    p.yaw = Math.atan2(dir.x * sign, dir.z * sign);
    p.idle = 0; p.gait = 1; p.look = 0; p.floor = 0;
  };

  const dress = (p: Walker): void => { // new look on every (re)spawn
    p.dress = Math.random() < 0.18; p.longHair = Math.random() < (p.dress ? 0.8 : 0.35);
    p.hat = Math.random() < 0.18; p.backpack = Math.random() < 0.22;
    p.scale = rr(0.9, 1.08); p.build = rr(0.9, 1.16); p.speed = rr(1.0, 1.6);
    const skin = pick(SKIN), shirt = pick(SHIRT), pants = p.dress ? shirt : pick(PANTS), hair = pick(HAIR), shoes = pick(SHOES);
    const bareLegs = p.dress || Math.random() < 0.3, bareArms = Math.random() < 0.15, sleeve = Math.random() < 0.35 ? shirt : skin;
    const look: Record<PartName, string> = {
      pelvis: pants, torso: shirt, head: skin, hairShort: hair, hairLong: hair, hat: pick(SHIRT), skirt: shirt, backpack: pick(PANTS),
      upperArm: bareArms ? skin : shirt, lowerArm: bareArms ? skin : sleeve, thigh: p.dress ? skin : pants, shin: bareLegs ? skin : pants, shoe: shoes,
    };
    for (const name of Object.keys(parts) as PartName[]) p.colors[name].set(look[name]);
  };

  /** Highest surface at (x, z) that is not above `y`. */
  const floorAt = (x: number, y: number, z: number): number => {
    let floor = 0;
    for (const { box: { min, max } } of world.buildings) if (x > min.x && x < max.x && z > min.z && z < max.z && max.y <= y && max.y > floor) floor = max.y;
    return floor;
  };
  /** Push `c` out of any wall it entered. Returns whether it hit one; `vel` bounces off. */
  const collideWalls = (c: THREE.Vector3, vel: THREE.Vector3, prevY: number): boolean => {
    let hit = false;
    for (const { box: { min, max } } of world.buildings) {
      if (prevY >= max.y || c.y < min.y || c.x < min.x - MARGIN || c.x > max.x + MARGIN || c.z < min.z - MARGIN || c.z > max.z + MARGIN) continue;
      const l = c.x - min.x + MARGIN, r = max.x + MARGIN - c.x, b = c.z - min.z + MARGIN, f = max.z + MARGIN - c.z, d = Math.min(l, r, b, f);
      const axis = d === l || d === r ? 'x' : 'z', sign = d === l || d === b ? -1 : 1;
      c[axis] += sign * d;
      if (vel[axis] * sign < 0) vel[axis] *= -0.3;
      hit = true;
    }
    return hit;
  };

  const knock = (p: Walker, v: THREE.Vector3): void => {
    if (!p.alive) return;
    p.alive = false; p.state = 'fly'; p.timer = 0; p.bounces = 0; p.floor = 0;
    p.vel.copy(v).multiplyScalar(0.9);
    p.vel.x += rr(-1.5, 1.5); p.vel.z += rr(-1.5, 1.5);
    p.vel.y = Math.min(Math.max(v.y, 0) + 3 + v.length() * 0.3, 13);
    p.com.set(p.pos.x, p.pos.y + PIVOT * p.scale, p.pos.z);
    p.q.setFromAxisAngle(UP, p.yaw);
    // tumble head-first along the hit direction: axis = up x v
    tmpV.set(v.z, 0, -v.x);
    if (tmpV.lengthSq() < 1e-6) tmpV.set(1, 0, 0);
    p.angVel.copy(tmpV.normalize()).multiplyScalar(rr(5, 9)).add(tmpV.set(rr(-2, 2), rr(-3, 3), rr(-2, 2)));
  };

  /** Lying orientation closest to how the body is rotated right now. */
  const lieQuat = (p: Walker): void => {
    const faceDown = tmpV.set(0, 0, 1).applyQuaternion(p.q).y < 0;
    tmpV.set(0, 1, 0).applyQuaternion(p.q); // towards the head
    // on the back the head points to local -z, so the yaw has to turn half a circle
    const yaw = Math.atan2(tmpV.x, tmpV.z) + (faceDown ? 0 : Math.PI);
    p.qLie.setFromEuler(E.set(faceDown ? Math.PI / 2 : -Math.PI / 2, yaw, 0, 'YXZ'));
  };

  const walk = (p: Walker, dt: number, pose: Pose): void => {
    const s = segs[p.seg]!;
    p.idle = Math.max(0, p.idle - dt);
    if (!p.idle && s.len > 2 * 10 && Math.random() < dt * 0.025) p.idle = rr(2, 7); // stop for a moment, never on a crossing
    p.gait += ((p.idle ? 0 : 1) - p.gait) * (1 - Math.exp(-dt * 5));
    p.t += p.speed * p.gait * dt;
    if (p.t >= s.len) { // corner: continue onto a random connected segment, or turn back
      const opts = links[p.seg]![p.from === 0 ? 1 : 0]!;
      p.t -= s.len;
      if (opts.length) {
        [p.seg, p.from] = pick(opts);
        const { a, dir } = segs[p.seg]!; // keep the sideways offset it already has relative to the new line
        p.lat = THREE.MathUtils.clamp((p.pos.z - a.z) * dir.x - (p.pos.x - a.x) * dir.z, -1, 1);
      } else p.from = p.from === 0 ? 1 : 0;
      p.t = Math.min(p.t, segs[p.seg]!.len);
    }
    tmpV.copy(pointOn(p.seg, p.t, p.from, p.lat, target)).sub(p.pos);
    p.pos.addScaledVector(tmpV, 1 - Math.exp(-dt * 5));
    if (tmpV.lengthSq() > 1e-3) p.yaw += wrapAngle(Math.atan2(tmpV.x, tmpV.z) - p.yaw) * (1 - Math.exp(-dt * 8));
    // glance at a rider close by, otherwise look around a little
    const dx = camPos.x - p.pos.x, dz = camPos.z - p.pos.z, toCam = wrapAngle(Math.atan2(dx, dz) - p.yaw);
    const look = Math.hypot(dx, dz) < 18 && Math.abs(toCam) < 1.9 ? THREE.MathUtils.clamp(toCam, -1.1, 1.1) : Math.sin(p.timer * 0.6 + p.flail) * (0.15 + 0.5 * (1 - p.gait));
    p.look += (look - p.look) * (1 - Math.exp(-dt * 4));

    p.phase += dt * p.speed * p.gait / 1.4 * Math.PI * 2;
    const sn = Math.sin(p.phase) * p.gait, cs = Math.cos(p.phase), breath = Math.sin(p.timer * 1.6 + p.flail) * 0.02;
    pose.th = -sn * 0.45; pose.sh = sn * 0.4 + breath; pose.twist = sn * 0.12; pose.el = -0.18 - 0.2 * p.gait;
    pose.kL = 0.04 + p.gait * (0.06 + 0.9 * Math.max(0, cs) ** 2); pose.kR = 0.04 + p.gait * (0.06 + 0.9 * Math.max(0, -cs) ** 2);
    p.com.set(p.pos.x, p.pos.y + PIVOT * p.scale + Y_OFF + (0.03 * cs * cs - 0.015) * p.gait, p.pos.z);
    p.q.setFromAxisAngle(UP, p.yaw);
    p.fade = Math.min(1, p.fade + dt * 1.2);
  };

  const fly = (p: Walker, dt: number, pose: Pose): void => {
    const prevY = p.com.y;
    p.vel.y -= G * dt;
    p.com.addScaledVector(p.vel, dt);
    const w = p.angVel.length();
    if (w > 1e-4) p.q.premultiply(dq.setFromAxisAngle(tmpV.copy(p.angVel).divideScalar(w), w * dt));
    collideWalls(p.com, p.vel, prevY);
    p.floor = floorAt(p.com.x, prevY, p.com.z);
    if (p.com.y < p.floor + 0.25 && p.vel.y < 0) {
      p.com.y = p.floor + 0.25;
      if (p.vel.y < -3 && p.bounces < 2) {
        p.vel.y *= -0.3; p.vel.x *= 0.6; p.vel.z *= 0.6; p.angVel.multiplyScalar(0.5); p.bounces++;
      } else {
        p.state = 'lie'; p.timer = 0; p.qFrom.copy(p.q); lieQuat(p);
      }
    }
    const f = p.flail + p.timer * 11;
    pose.th = Math.sin(f) * 0.9; pose.kL = pose.kR = 0.6 + 0.4 * Math.sin(f * 1.3);
    pose.sh = Math.sin(f * 0.9 + 1) * 1.5; pose.el = -0.6; pose.abd = 0.9 + 0.5 * Math.sin(f * 1.7); pose.legAbd = 0.25;
    pose.flail = true;
  };

  const lie = (p: Walker, dt: number, pose: Pose): void => {
    const k = Math.min(1, p.timer / 0.35);
    p.q.slerpQuaternions(p.qFrom, p.qLie, k * k * (3 - 2 * k));
    p.vel.multiplyScalar(Math.exp(-dt * 6)).setY(0);
    const { x, z } = p.com;
    p.com.addScaledVector(p.vel, dt);
    // stop sliding at walls and at the edge of a roof
    if (collideWalls(p.com, p.vel, p.com.y) || floorAt(p.com.x, p.com.y, p.com.z) !== p.floor) { p.com.x = x; p.com.z = z; p.vel.setScalar(0); }
    p.com.y += (p.floor + 0.12 * p.scale - p.com.y) * Math.min(1, dt * 10);
    pose.th = -0.08; pose.kL = 0.14; pose.kR = 0.05; pose.sh = 0.4; pose.el = -0.5; pose.abd = 1.2; pose.legAbd = 0.3;
    p.fade = THREE.MathUtils.clamp(1 - (p.timer - LIE_SECONDS) / FADE_SECONDS, 0, 1);
    if (p.timer > LIE_SECONDS + FADE_SECONDS) { p.state = 'gone'; p.timer = 0; p.wait = rr(4, 9); }
  };

  const put = (name: PartName, idx: number, m: THREE.Matrix4, p: Walker): void => {
    parts[name].im.setMatrixAt(idx, m);
    parts[name].im.setColorAt(idx, p.colors[name]);
    parts[name].fade.array[idx] = p.fade;
  };
  const joint = (out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rz: number, rx: number): THREE.Matrix4 =>
    out.multiplyMatrices(parent, local.makeRotationFromEuler(E.set(rx, 0, rz, 'ZXY')).setPosition(x, y, z));

  /** Writes a walker into slot `i` of the instanced parts. */
  const write = (p: Walker, i: number): void => {
    const { pose } = p, show = (on: boolean, m: THREE.Matrix4): THREE.Matrix4 => (on ? m : ZERO);
    body.compose(p.com, p.q, S.set(p.scale * p.build, p.scale, p.scale * p.build)).multiply(pivotM);
    chest.multiplyMatrices(body, local.makeRotationY(pose.twist)); // shoulders turn against the hips
    head.multiplyMatrices(body, local.makeRotationY(p.state === 'walk' ? p.look : 0).setPosition(0, NECK, 0)).multiply(local.makeTranslation(0, -NECK, 0));
    put('pelvis', i, show(true, body), p); put('skirt', i, show(p.dress, body), p);
    put('torso', i, show(true, chest), p); put('backpack', i, show(p.backpack, chest), p);
    put('head', i, show(true, head), p); put('hat', i, show(p.hat, head), p);
    put('hairShort', i, show(!p.longHair, head), p); put('hairLong', i, show(p.longHair, head), p);
    for (const s of [1, -1]) {
      const k = 2 * i + (s > 0 ? 0 : 1);
      joint(A, chest, s * 0.182, 1.45, 0, s * pose.abd, pose.sh * (pose.flail ? -s : s));
      put('upperArm', k, show(true, A), p);
      put('lowerArm', k, show(true, joint(B, A, 0, -0.28, 0, 0, pose.el)), p);
      joint(A, body, s * 0.09, 0.92, 0, s * pose.legAbd, pose.th * (pose.flail && s < 0 ? -0.6 : pose.flail ? 1 : s));
      put('thigh', k, show(true, A), p);
      joint(B, A, 0, -0.44, 0, 0, s > 0 ? pose.kL : pose.kR);
      put('shin', k, show(true, B), p); put('shoe', k, show(true, B), p);
    }
  };

  const list = Array.from({ length: count }, (): Walker => {
    const p: Walker = {
      pos: new THREE.Vector3(), radius: 0.4, alive: true, knock: (v) => knock(p, v),
      state: 'walk', timer: 0, wait: 0, fade: 1, bounces: 0, seg: 0, t: 0, from: 0, lat: 0,
      yaw: 0, look: 0, phase: rr(0, 6.3), flail: rr(0, 10), idle: 0, gait: 1, scale: 1, build: 1, speed: 1,
      dress: false, longHair: false, hat: false, backpack: false, floor: 0,
      pose: restPose(), colors: Object.fromEntries(Object.keys(parts).map((name) => [name, new THREE.Color()])) as Walker['colors'],
      com: new THREE.Vector3(), vel: new THREE.Vector3(), angVel: new THREE.Vector3(),
      q: new THREE.Quaternion(), qFrom: new THREE.Quaternion(), qLie: new THREE.Quaternion(),
    };
    dress(p);
    place(p, world.spawn, 0, 200);
    return p;
  });

  let frame = 0;
  const update = (dt: number): void => {
    dt = Math.min(dt, 0.05);
    // keep the crowd around the player: recycle one far-away walker per frame
    const far = list[frame++ % list.length];
    if (far?.state === 'walk' && far.pos.distanceTo(camPos) > 230) { place(far, camPos, 70, 170); far.fade = 0; }
    for (const p of list) {
      const pose = p.pose = restPose();
      p.timer += dt;
      if (p.state === 'gone' && p.timer > p.wait) { // respawn near the player, but not where it fell
        dress(p);
        place(p, camPos, 60, 170, 40);
        p.state = 'walk'; p.alive = true; p.fade = 0; p.timer = 0;
      }
      if (p.state === 'walk') walk(p, dt, pose);
      else {
        if (p.state === 'fly') fly(p, dt, pose); else if (p.state === 'lie') lie(p, dt, pose);
        p.pos.set(p.com.x, Math.max(p.floor, p.com.y - PIVOT * p.scale), p.com.z);
      }
    }
  };

  update(0);

  // Only people in view are drawn. Chosen right before rendering, when the camera is where the frame will show it.
  const before = scene.onBeforeRender, view = new THREE.Frustum(), clip = new THREE.Matrix4(), around = new THREE.Sphere();
  scene.onBeforeRender = (...args) => {
    before.apply(scene, args);
    const camera = args[2];
    view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let n = 0;
    for (const p of list) {
      around.set(p.com, 3 + p.com.y); // wide enough for the shadow, which falls further away the higher they fly
      if (p.state !== 'gone' && view.intersectsSphere(around)) write(p, n++);
    }
    for (const name of Object.keys(parts) as PartName[]) {
      const { im, fade } = parts[name];
      im.count = PAIRED.includes(name) ? 2 * n : n;
      im.instanceMatrix.needsUpdate = fade.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  };
  return { list, update, dispose() { scene.onBeforeRender = before; disposeTree(root); } };
}

// Weapon hits: what a thrust or shot meets first, flying arrows and rockets, splash, and the sparks they make.
import * as THREE from 'three';
import { arrowGeometry, rocketGeometry } from './held';
import { disposeTree } from './world/geometry';
import type { Building, Target, WeaponId } from '../types';

const UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, -1);
const LANCE = { reach: 6, pad: 0.45, seconds: 0.25, push: 9 };
const SHOTS = {
  ij: { speed: 75, drop: 5, pad: 0.2, seconds: 3, push: 11 },
  tuzijatek: { speed: 60, drop: 0, pad: 0.35, seconds: 2.5, push: 13 },
} as const;
const SPLASH = 5; // m around a burst
const STUCK_SECONDS = 5; // an arrow stays in the wall this long
const MAX_SPARKS = 700;
const BURSTS = [['#ff3b4e', '#ffd34d'], ['#38b6ff', '#ffffff'], ['#58e06a', '#ffe14d'], ['#ff5bd0', '#7d6bff'], ['#ff8a1f', '#fff0a8']] as const;
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

const _ray = new THREE.Ray(), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _box = new THREE.Box3();

/** `p` in the frame of the target's box, whose bottom centre is the origin. */
const toLocal = (t: Target, p: THREE.Vector3): THREE.Vector3 => p.sub(t.pos).applyAxisAngle(UP, -t.rot);
const localBox = ({ half }: Target, pad: number): THREE.Box3 => {
  _box.min.set(-half.x, 0, -half.z);
  _box.max.set(half.x, 2 * half.y, half.z);
  return _box.expandByScalar(pad);
};
const centre = (t: Target, out: THREE.Vector3): THREE.Vector3 => out.copy(t.pos).setY(t.pos.y + t.half.y);

/** First thing on the way from `from` along the unit vector `dir`: distance and target, null for ground and walls. `pad` makes targets easier to hit, `fused` also adds their `fuse`. */
export function strike(targets: readonly Target[], solids: readonly Building[], from: THREE.Vector3, dir: THREE.Vector3, len: number, pad: number, fused = false): { t: number; target: Target | null } | null {
  let t = Infinity, target: Target | null = null;
  if (dir.y < 0) t = Math.max(0, from.y / -dir.y);
  _ray.set(from, dir);
  // One that contains `from` is ignored: the rider climbs the TV tower through the box around its deck.
  for (const { box } of solids) if (!box.containsPoint(from) && _ray.intersectBox(box, _p)) t = Math.min(t, _p.distanceTo(from));
  for (const o of targets) {
    const near = fused ? pad + (o.fuse ?? 0) : pad;
    if (!o.live || centre(o, _c).distanceTo(from) > len + 2 * near + o.half.length()) continue;
    toLocal(o, _ray.origin.copy(from));
    _ray.direction.copy(dir).applyAxisAngle(UP, -o.rot);
    const box = localBox(o, near);
    const d = box.containsPoint(_ray.origin) ? 0 : _ray.intersectBox(box, _p)?.distanceTo(_ray.origin) ?? Infinity;
    if (d < t) { t = d; target = o; }
  }
  return t <= len ? { t, target } : null;
}

/** Targets within `radius` of a burst that no wall shields. */
export function inSplash(targets: readonly Target[], solids: readonly Building[], at: THREE.Vector3, radius: number): Target[] {
  const to = new THREE.Vector3();
  return targets.filter((o) => {
    if (!o.live || localBox(o, 0).distanceToPoint(toLocal(o, _p.copy(at))) > radius) return false;
    const len = centre(o, to).sub(at).length();
    return !strike([], solids, at, to.normalize(), len, 0);
  });
}

interface Spark { p: THREE.Vector3; v: THREE.Vector3; color: THREE.Color; size: number; t: number; life: number; fall: number; drag: number }

/** Round glowing dots, all in one draw call. */
export function createSparks(root: THREE.Object3D) {
  const N = 32, dot = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const r = Math.hypot((i % N) - 15.5, Math.floor(i / N) - 15.5) / 15.5;
    dot.set([255, 255, 255, 255 * THREE.MathUtils.clamp((1 - r) * 2.2, 0, 1)], i * 4);
  }
  const map = new THREE.DataTexture(dot, N, N);
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geo = new THREE.BufferGeometry();
  const attr = (n: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * n), n).setUsage(THREE.DynamicDrawUsage);
  const pos = attr(3), col = attr(4), size = attr(1);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', col);
  geo.setAttribute('aSize', size);
  const mat = new THREE.PointsMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, fog: false });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aSize;\n' + sh.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = aSize;');
  };
  mat.customProgramCacheKey = () => 'rider-sparks';
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  root.add(points);
  let list: Spark[] = [];
  return {
    add(s: Omit<Spark, 't'>): void { if (list.length < MAX_SPARKS) list.push({ ...s, t: 0 }); },
    update(dt: number): void {
      if (!list.length && !points.visible) return;
      list = list.filter((s) => (s.t += dt) < s.life);
      list.forEach((s, i) => {
        s.v.multiplyScalar(Math.exp(-s.drag * dt));
        s.v.y -= s.fall * dt;
        s.p.addScaledVector(s.v, dt);
        const left = 1 - s.t / s.life;
        pos.setXYZ(i, s.p.x, s.p.y, s.p.z);
        col.setXYZW(i, s.color.r, s.color.g, s.color.b, Math.min(1, left * 2.5));
        size.setX(i, s.size * (0.4 + 0.6 * left));
      });
      pos.needsUpdate = col.needsUpdate = size.needsUpdate = true;
      geo.setDrawRange(0, list.length);
      points.visible = list.length > 0;
    },
    dispose(): void { map.dispose(); geo.dispose(); mat.dispose(); },
  };
}

interface Flying {
  id: keyof typeof SHOTS; mesh: THREE.Mesh;
  pos: THREE.Vector3; vel: THREE.Vector3;
  /** From the line of aim to the muzzle it is drawn leaving; fades out in flight. */
  off: THREE.Vector3;
  t: number; flown: number; stuck: boolean;
}

export function createWeapons(scene: THREE.Scene, solids: readonly Building[], targets: readonly Target[]) {
  const root = new THREE.Group();
  root.name = 'rider-weapons';
  scene.add(root);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const shapes = { ij: arrowGeometry(), tuzijatek: rocketGeometry().scale(1.6, 1.6, 1.6) };
  const sparks = createSparks(root);
  const dir = new THREE.Vector3(), eye = new THREE.Vector3(), push = new THREE.Vector3(), step = new THREE.Vector3();
  let flying: Flying[] = [], thrust = 0, detail = 1;

  /** `n` sparks flying apart from `at`; fewer on low quality. */
  const burst = (at: THREE.Vector3, colors: readonly string[], n: number, speed: number, size: number, life: number, even = false): void => {
    for (let i = 0; i < n * detail; i++) {
      const out = new THREE.Vector3().randomDirection().multiplyScalar(speed * (even ? 0.9 + 0.1 * Math.random() : 0.3 + 0.7 * Math.random()));
      sparks.add({ p: at.clone(), v: out, color: new THREE.Color(pick(colors)), size, life: life * (0.6 + 0.4 * Math.random()), fall: 3, drag: 1.8 });
    }
  };

  const explode = (at: THREE.Vector3, aim: THREE.Vector3, direct: Target | null): void => {
    const [outer, inner] = pick(BURSTS);
    burst(at, ['#fff6d8'], 6, 1, 3, 0.25);
    burst(at, [outer], 140, 11, 0.8, 2, true);
    burst(at, [inner], 80, 6, 0.65, 1.6, true);
    const struck = new Set(inSplash(targets, solids, at, SPLASH));
    if (direct) struck.add(direct); // its fuse may reach further than the splash
    for (const target of struck) {
      centre(target, push).sub(at);
      if (push.lengthSq() < 0.01) push.copy(aim);
      target.hit(push.normalize().multiplyScalar(SHOTS.tuzijatek.push), 300);
    }
  };

  /** Advances one projectile; false once it is gone. */
  const fly = (f: Flying, dt: number): boolean => {
    const shot = SHOTS[f.id];
    f.t += dt;
    if (f.stuck) return f.t < STUCK_SECONDS;
    f.vel.y -= shot.drop * dt;
    const len = f.vel.length() * dt;
    step.copy(f.vel).normalize();
    const hit = strike(targets, solids, f.pos, step, len, shot.pad, f.id === 'tuzijatek');
    f.pos.addScaledVector(step, hit ? hit.t : len);
    f.flown += len;
    if (f.id === 'tuzijatek') {
      if (hit || f.t > shot.seconds) {
        explode(f.pos.addScaledVector(step, hit ? -Math.min(0.15, hit.t) : 0), step, hit?.target ?? null);
        return false;
      }
    } else if (hit?.target) {
      burst(f.pos, ['#ffe14d', '#ffffff', '#ff8a1f'], 18, 5, 0.22, 0.5);
      hit.target.hit(push.copy(step).multiplyScalar(shot.push), 200 + Math.min(f.flown, 80) * 4);
      return false;
    } else if (hit) {
      f.stuck = true;
      f.t = 0;
      f.off.setScalar(0);
      f.pos.addScaledVector(step, -0.5); // the head is in the wall, the shaft sticks out
    } else if (f.t > shot.seconds) return false;
    f.off.multiplyScalar(Math.exp(-10 * dt));
    f.mesh.position.copy(f.pos).add(f.off);
    f.mesh.quaternion.setFromUnitVectors(AHEAD, step);
    if (f.id === 'tuzijatek') {
      for (let i = 0; i < 3 * detail; i++) {
        sparks.add({
          p: f.mesh.position.clone().addScaledVector(step, -0.3 - Math.random() * len), v: new THREE.Vector3().randomDirection().multiplyScalar(0.8),
          color: new THREE.Color(pick(['#ffd34d', '#ff8a1f', '#fff0c8'])).multiplyScalar(1.4), size: 0.3, life: 0.5, fall: 1, drag: 1,
        });
      }
    }
    return true;
  };

  return {
    /** Attack along the camera's view. `muzzle` is where the shot is seen leaving, `riderVel` the horse's velocity. */
    fire(id: WeaponId, camera: THREE.Camera, muzzle: THREE.Vector3, riderVel: THREE.Vector3): void {
      if (id === 'kopja') { thrust = LANCE.seconds; return; }
      camera.getWorldDirection(dir);
      camera.getWorldPosition(eye);
      const mesh = new THREE.Mesh(shapes[id], mat);
      root.add(mesh);
      // Faster by the horse's own speed, but only along the aim: sideways drift would miss the crosshair.
      const speed = SHOTS[id].speed + Math.max(0, riderVel.dot(dir));
      mesh.position.copy(muzzle);
      mesh.quaternion.setFromUnitVectors(AHEAD, dir);
      flying.push({ id, mesh, pos: eye.clone(), vel: dir.clone().multiplyScalar(speed), off: muzzle.clone().sub(eye), t: 0, flown: 0, stuck: false });
      if (id === 'tuzijatek') burst(muzzle, ['#ffd34d', '#ffffff', '#ff8a1f'], 14, 2.5, 0.12, 0.3);
    },
    update(dt: number, camera: THREE.Camera, riderVel: THREE.Vector3): void {
      if (thrust > 0) {
        thrust -= dt;
        camera.getWorldDirection(dir);
        camera.getWorldPosition(eye);
        const hit = strike(targets, solids, eye, dir, LANCE.reach, LANCE.pad);
        if (hit?.target) {
          thrust = 0;
          burst(eye.addScaledVector(dir, Math.max(hit.t, 2)), ['#ffe14d', '#ffffff', '#ff5b4e'], 22, 5, 0.2, 0.5);
          hit.target.hit(push.copy(dir).multiplyScalar(LANCE.push).add(riderVel), 100 + riderVel.length() * 12);
        }
      }
      flying = flying.filter((f) => {
        if (fly(f, dt)) return true;
        f.mesh.removeFromParent();
        return false;
      });
      sparks.update(dt);
    },
    setDetail(high: boolean): void { detail = high ? 1 : 0.35; },
    dispose(): void {
      flying = [];
      disposeTree(root);
      Object.values(shapes).forEach((g) => g.dispose());
      mat.dispose();
      sparks.dispose();
    },
  };
}

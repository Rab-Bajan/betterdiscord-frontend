import * as THREE from 'three';
import type { HorseDef, World } from '../types';
import { NO_BOOST, TOP_SPEED, type Boost } from './boost';

const G = 22; // m/s², gravity while airborne
const STEP = 0.35; // max substep (m) so sprinting never tunnels through a wall
const CLIMB_MIN = 3; // slower than this without throttle and a wall just stops the horse
const GRIP_MIN = 2; // slower than this on a wall and the horse falls off
const GRAZE = 0.35; // cos of the approach angle below which the horse runs along a wall instead of up it
const REACH = 1.6; // × H: the nose, not the body centre, meets the wall
const RISE = 0.6; // × H: steps up to this high are simply walked over
const CLEAR = 0.8; // × H: closest the body centre gets to a wall it is not riding on
const FLY_AFTER = 0.2; // s in the air before the wings take over, so a tap stays a jump
const FLY_EASE = 4; // 1/s, how fast the flying velocity follows the rider
const CEILING = 120; // m
const REFILL_SECONDS = 4; // from no stamina to full, on any surface
const LOOK = 30; // m, how far ahead a surface can matter
const CELL = 50, MARGIN = 40; // m: grid of nearby boxes; MARGIN is LOOK plus more than one step's travel
const DASH_FADE = 40; // m/s² back to normal speed after a dash
const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);

const AXES = [0, 1, 2] as const;
type Axis = (typeof AXES)[number];

/** `box: null` is the ground plane y = 0; `a` is the normal's axis and `s` its outward sign. */
export interface Face { box: THREE.Box3 | null; a: Axis; s: 1 | -1 }
interface Hit extends Face { t: number }

export interface BodyInput {
  throttle: number;
  /** Radians this frame, positive = left. */
  turn: number;
  sprint: boolean;
  jump: boolean;
  /** Beat the wings, if the horse has any. */
  fly: boolean;
}

export type BodyStats = Pick<HorseDef, 'maxSpeed' | 'accel' | 'jump' | 'wings'>;

export interface Body {
  /** Body centre, kept H above the face it rides on. */
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  up: THREE.Vector3;
  fwd: THREE.Vector3;
  /** Signed speed along `fwd` while on a face, or the one flying aims for. */
  s: number;
  /** null while airborne. */
  surf: Face | null;
  H: number;
  /** The wings are carrying it. */
  flying: boolean;
  /** 0..1, used up by flying. */
  stamina: number;
  /** Position pops from face changes; the renderer eases them out. */
  jolt: THREE.Vector3;
  stats: BodyStats;
  boost: Readonly<Boost>;
  resize(H: number): void;
  step(dt: number, inp: BodyInput): void;
  /** Throws it up at `up` m/s (down if negative), off any surface or in the air. */
  launch(up: number): void;
  /** Gallops at `speed` whatever the rider does, for `seconds`; 0 ends it. */
  dash(speed: number, seconds: number): void;
}

const GROUND: Face = { box: null, a: 1, s: 1 };

const _n = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3();
const _c = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

const normalOf = (f: Face, out: THREE.Vector3) => out.set(0, 0, 0).setComponent(f.a, f.s);
/** Plane offset measured along the outward normal: larger = further out. */
const levelOf = (f: Face) => (f.box ? f.s * (f.s > 0 ? f.box.max : f.box.min).getComponent(f.a) : 0);

function rayBox(o: THREE.Vector3, d: THREE.Vector3, box: THREE.Box3): Hit | null {
  let tmin = -Infinity, tmax = Infinity;
  let a: Axis | null = null, s: 1 | -1 = 1;
  for (const i of AXES) {
    const oi = o.getComponent(i), di = d.getComponent(i);
    const mn = box.min.getComponent(i), mx = box.max.getComponent(i);
    if (Math.abs(di) < 1e-9) {
      if (oi < mn || oi > mx) return null;
      continue;
    }
    const near = ((di > 0 ? mn : mx) - oi) / di, far = ((di > 0 ? mx : mn) - oi) / di;
    if (near > tmin) { tmin = near; a = i; s = di > 0 ? -1 : 1; }
    tmax = Math.min(tmax, far);
  }
  return a === null || tmin < 0 || tmax < tmin ? null : { box, a, s, t: tmin };
}

function insideGrown(box: THREE.Box3, p: THREE.Vector3, g: number) {
  return AXES.every((i) => {
    const v = p.getComponent(i);
    return v > box.min.getComponent(i) - g + 1e-3 && v < box.max.getComponent(i) + g - 1e-3;
  });
}

/** Looks up the boxes within MARGIN of a spot, in their original order. */
function boxGrid(all: readonly THREE.Box3[]): (x: number, z: number) => readonly THREE.Box3[] {
  const cells = new Map<number, THREE.Box3[]>(), at = (v: number) => Math.floor(v / CELL), key = (i: number, k: number) => i * 1e4 + k;
  for (const box of all) {
    for (let i = at(box.min.x - MARGIN); i <= at(box.max.x + MARGIN); i++) for (let k = at(box.min.z - MARGIN); k <= at(box.max.z + MARGIN); k++) {
      const cell = cells.get(key(i, k));
      if (cell) cell.push(box); else cells.set(key(i, k), [box]);
    }
  }
  return (x, z) => cells.get(key(at(x), at(z))) ?? [];
}

/** Pure movement core: no DOM, no rendering. Gravity is -up while riding. */
export function createBody(world: Pick<World, 'buildings' | 'half'>, near = boxGrid(world.buildings.map((b) => b.box))): Body {
  let boxes: readonly THREE.Box3[] = []; // those around the body, looked up once per step
  let airHold = 0; // seconds of wall gravity left after a hop off a wall
  let airTime = 0; // seconds since it left a surface
  let dashSpeed = 0, dashLeft = 0; // m/s, 0 when not dashing; seconds
  const holdUp = new THREE.Vector3(0, 1, 0);
  const b: Body = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0), fwd: new THREE.Vector3(0, 0, 1),
    s: 0, surf: GROUND, H: 1, flying: false, stamina: 1,
    jolt: new THREE.Vector3(),
    stats: { maxSpeed: 14, accel: 8, jump: 6 },
    boost: NO_BOOST,
    resize(H) {
      b.H = H;
      if (b.surf) push(b.surf, H);
    },
    step, launch, dash,
  };

  function orthoFwd() {
    b.fwd.addScaledVector(b.up, -b.fwd.dot(b.up));
    if (b.fwd.lengthSq() < 1e-6) b.fwd.crossVectors(b.up, Math.abs(b.up.y) < 0.9 ? Y : X);
    b.fwd.normalize();
  }

  /** Carries the heading along when the up vector changes, so it never degenerates or flips. */
  function tilt(up: THREE.Vector3) {
    b.fwd.applyQuaternion(_q.setFromUnitVectors(b.up, up));
    b.up.copy(up);
    orthoFwd();
  }

  /** Moves the body to `dist` in front of the face's plane. */
  function push(f: Face, dist: number) {
    _p.copy(b.pos);
    b.pos.setComponent(f.a, f.s * (levelOf(f) + dist));
    b.jolt.add(_p.sub(b.pos));
  }

  function attach({ box, a, s }: Face) {
    b.surf = { box, a, s };
    tilt(normalOf(b.surf, _n));
  }

  /**
   * The surface ahead whose clearance is used up first, `t` being the distance to that point.
   * Not simply the nearest hit: at a shallow angle a further surface can need the reaction sooner.
   */
  function cast(o: THREE.Vector3, d: THREE.Vector3, reach: number): Hit | null {
    let best: Hit | null = null;
    const consider = (h: Hit | null) => {
      if (!h || h.t > LOOK) return;
      const t = h.t - reach / Math.max(-d.getComponent(h.a) * h.s, 1e-3);
      if (!best || t < best.t) best = { ...h, t };
    };
    if (b.surf?.box && d.y < -1e-6) consider({ ...GROUND, t: o.y / -d.y });
    for (const box of boxes) consider(rayBox(o, d, box));
    return best;
  }

  function leave(upSpeed: number, hold: number) {
    b.vel.copy(b.fwd).multiplyScalar(b.s).addScaledVector(b.up, upSpeed);
    holdUp.copy(b.up);
    airHold = hold;
    airTime = 0;
    b.surf = null;
  }

  /** Moves ds along the current face; `climb` = the rider is urging the horse on. */
  function slide(ds: number, climb: boolean) {
    const len = Math.abs(ds);
    const before = _v.copy(b.pos);
    _d.copy(b.fwd).multiplyScalar(Math.sign(ds));
    const hit = cast(b.pos, _d, REACH * b.H);
    const cos = hit ? -_d.dot(normalOf(hit, _n)) : 0;
    const m = hit ? Math.max(0, hit.t) : len;
    if (!hit || m >= len) {
      b.pos.addScaledVector(_d, len);
    } else {
      b.pos.addScaledVector(_d, m);
      if (_n.y < -0.5) { b.s = 0; return; }
      if (cos >= GRAZE) {
        if (Math.abs(_n.y) < 0.5 && Math.abs(b.s) < CLIMB_MIN) {
          if (!climb) { b.s = 0; return; }
          b.s = CLIMB_MIN; // rear up onto the wall even from a standstill
        }
        stand(hit);
        clearWalls();
        return;
      }
      // Slide along but keep the heading: steering on into the wall must add up to a climb.
      b.pos.addScaledVector(_d.addScaledVector(_n, cos), len - m);
    }
    settle();
    const wall = clearWalls();
    if (wall === 'wedged') {
      b.pos.copy(before);
      b.s = 0;
    } else if (wall && climb && b.fwd.dot(normalOf(wall, _n)) < -GRAZE) { // shouldered a corner the ray missed
      b.s = Math.max(b.s, CLIMB_MIN);
      stand(wall);
      clearWalls();
    }
  }

  /** Puts the feet on `face`, at the point of it nearest to the body. */
  function stand(face: Face) {
    attach(face);
    push(face, b.H);
    if (!face.box) return;
    _p.copy(b.pos);
    b.pos.addScaledVector(b.up, -b.H).clamp(face.box.min, face.box.max).addScaledVector(b.up, b.H);
    b.jolt.add(_p.sub(b.pos));
  }

  /** Finds what is under the feet after a move: a step or flush neighbour, a crack, or an edge to roll over. */
  function settle() {
    const cur = b.surf;
    if (!cur) return;
    const level = levelOf(cur);
    _f.copy(b.pos).addScaledVector(b.up, -b.H);
    let next: Face | null = null, top = -Infinity;
    if (cur.a === 1 && level <= RISE * b.H) { next = GROUND; top = 0; }
    const lat = AXES.filter((i) => i !== cur.a);
    const gapLo = [Infinity, Infinity, Infinity], gapHi = [Infinity, Infinity, Infinity];
    for (const box of boxes) {
      const face: Face = { box, a: cur.a, s: cur.s }, l = levelOf(face);
      if (Math.abs(l - level) > RISE * b.H) continue;
      const over = lat.map((i) => {
        const v = _f.getComponent(i);
        return Math.max(v - box.max.getComponent(i), 0) || Math.min(v - box.min.getComponent(i), 0);
      });
      const [o0 = 0, o1 = 0] = over;
      if (!o0 && !o1) { if (l > top) { top = l; next = face; } continue; }
      if (o0 && o1) continue;
      const i = lat[o0 ? 0 : 1] ?? 0, o = o0 || o1, gaps = o > 0 ? gapLo : gapHi;
      gaps[i] = Math.min(gaps[i] ?? Infinity, Math.abs(o));
    }
    if (next) {
      if (next.box !== cur.box) { b.surf = next; push(next, b.H); }
      return;
    }
    // A crack too narrow to ride into: carry straight on over it.
    if (lat.some((i) => (gapLo[i] ?? Infinity) + (gapHi[i] ?? Infinity) < 2 * b.H)) return;
    if (cur.box) roll(cur.box);
  }

  function roll(box: THREE.Box3) {
    let ea: Axis = 0, es: 1 | -1 = 1, over = 0;
    for (const i of AXES) {
      if (i === b.surf?.a) continue;
      const hi = _f.getComponent(i) - box.max.getComponent(i), lo = box.min.getComponent(i) - _f.getComponent(i);
      if (hi > over) { over = hi; ea = i; es = 1; }
      if (lo > over) { over = lo; ea = i; es = -1; }
    }
    if (!over) return;
    if (ea === 1 && es < 0) return leave(1, 0); // never ride on an underside
    _p.copy(b.pos);
    _c.copy(_f).clamp(box.min, box.max);
    _d.subVectors(_f, _c); // overshoot past the edge, folded over with the heading
    const face: Face = { box, a: ea, s: es };
    _d.applyQuaternion(_q.setFromUnitVectors(b.up, normalOf(face, _n)));
    attach(face);
    b.pos.copy(_c).add(_d).addScaledVector(b.up, b.H);
    b.jolt.add(_p.sub(b.pos));
  }

  /** Pushes the body sideways out of walls it brushes past; returns the last one touched. */
  function clearWalls(): Face | 'wedged' | null {
    const surf = b.surf;
    if (!surf) return null;
    let touched: Face | null = null;
    for (let pass = 0; pass < 4; pass++) {
      let clean = true;
      for (const box of boxes) {
        if (box === surf.box || levelOf({ box, a: surf.a, s: surf.s }) - levelOf(surf) <= RISE * b.H) continue;
        if (!insideGrown(box, b.pos, CLEAR * b.H)) continue;
        clean = false;
        const face = nearestFace(box, CLEAR * b.H, (i) => (i === surf.a ? Infinity : 0));
        push(face, CLEAR * b.H);
        touched = face;
      }
      if (clean) return touched;
    }
    return 'wedged';
  }

  /**
   * The face of `box` the body has sunk least into; `cost` biases the choice per axis and side.
   * A push to `dist` that would end inside a neighbouring box is avoided, but not at the price of
   * a jump across a building.
   */
  function nearestFace(box: THREE.Box3, dist: number, cost: (i: Axis, s: 1 | -1) => number): Face {
    let best = Infinity;
    let face: Face = { box, a: 1, s: 1 };
    for (const a of AXES) for (const s of [1, -1] as const) {
      if (a === 1 && s < 0 && box.min.y < 2 * b.H) continue; // no room underneath
      const f: Face = { box, a, s };
      let depth = levelOf(f) - s * b.pos.getComponent(a) + cost(a, s);
      _c.copy(b.pos).setComponent(a, s * (levelOf(f) + dist));
      if (levelOf(f) - s * b.pos.getComponent(a) > 10 * b.H) depth += 2e4;
      else if (boxes.some((o) => o !== box && o.containsPoint(_c))) depth += 1e4;
      if (depth < best) { best = depth; face = f; }
    }
    return face;
  }

  function land(face: Face) {
    normalOf(face, _n);
    const into = -b.vel.dot(_n);
    _v.copy(b.vel).addScaledVector(_n, into);
    if (face.a !== 1) _v.y += Math.max(0, into); // the leap's momentum carries on up the wall
    stand(face);
    b.s = Math.min(TOP_SPEED, Math.max(0, _v.dot(b.fwd)));
    clearWalls();
    b.vel.copy(b.fwd).multiplyScalar(b.s);
  }

  function air(dt: number) {
    b.pos.addScaledVector(b.vel, dt);
    if (b.pos.y < b.H) {
      if (b.vel.y <= 0) return land(GROUND);
      b.pos.y = b.H;
    }
    for (const box of boxes) {
      if (!insideGrown(box, b.pos, b.H)) continue;
      const face = nearestFace(box, b.H, (i, sg) => (b.vel.getComponent(i) * sg > 0 ? 1e3 : 0)); // prefer faces we move into
      normalOf(face, _n);
      const into = -b.vel.dot(_n);
      const home = airHold > 0 && _n.dot(holdUp) > 0.9;
      if (_n.y > 0.5 || (_n.y > -0.5 && (home || into > CLIMB_MIN))) return land(face);
      // brushed a wall or bumped an underside: slide along it, stay airborne
      push(face, b.H);
      b.vel.addScaledVector(_n, Math.max(0, into));
    }
  }

  function launch(up: number) {
    if (b.surf) leave(1, 0);
    airHold = 0;
    b.vel.setY(up).clampLength(0, TOP_SPEED);
  }

  function dash(speed: number, seconds: number) {
    dashSpeed = Math.min(TOP_SPEED, speed);
    dashLeft = seconds;
    if (speed) return;
    // Cancelled for another horse: the speed goes with it.
    const top = b.stats.maxSpeed * b.boost.speed, flat = Math.hypot(b.vel.x, b.vel.z);
    b.s = Math.min(b.s, top);
    if (flat > top) { b.vel.x *= top / flat; b.vel.z *= top / flat; }
  }

  const topSpeed = (inp: BodyInput) => Math.min(TOP_SPEED, b.stats.maxSpeed * b.boost.speed * (inp.sprint ? 1.4 : 1));

  function tickDash(dt: number, inp: BodyInput) {
    dashLeft -= dt;
    if (dashLeft > 0) return;
    dashSpeed -= DASH_FADE * dt;
    if (dashSpeed <= topSpeed(inp)) dashSpeed = 0;
  }

  /** Speed `s` after `dt` of the rider's throttle. */
  function pace(s: number, dt: number, inp: BodyInput) {
    if (dashSpeed) return dashSpeed;
    const accel = b.stats.accel * b.boost.accel;
    const top = topSpeed(inp);
    if (inp.throttle > 0) return s > top ? Math.max(top, s - accel * dt) : Math.min(top, s + accel * dt * (s < 0 ? 3 : 1));
    if (inp.throttle < 0) return s > 0 ? Math.max(0, s - 2.5 * accel * dt) : Math.max(-2.5, s - 0.5 * accel * dt);
    return s - Math.sign(s) * Math.min(Math.abs(s), 0.4 * accel * dt);
  }

  /** Steers the velocity instead of gravity: up at `climb` m/s, forwards at the throttle's speed. */
  function beat(dt: number, inp: BodyInput, { climb, seconds }: NonNullable<BodyStats['wings']>) {
    b.stamina = Math.max(0, b.stamina - dt / seconds);
    airHold = 0;
    b.s = Math.max(0, pace(b.s, dt, inp));
    _d.copy(b.fwd).multiplyScalar(b.s).setY(Math.min(climb, CEILING - b.pos.y));
    b.vel.lerp(_d, 1 - Math.exp(-FLY_EASE * dt)).clampLength(0, TOP_SPEED);
  }

  function step(dt: number, inp: BodyInput) {
    const { boost } = b, jump = b.stats.jump * boost.jump;
    boxes = near(b.pos.x, b.pos.z);
    if (dashSpeed) tickDash(dt, inp);
    if (inp.turn) b.fwd.applyAxisAngle(b.up, inp.turn);
    if (b.surf) {
      b.stamina = Math.min(1, b.stamina + dt / REFILL_SECONDS);
      b.s = pace(b.s, dt, inp);
      if (inp.jump) leave(jump, b.up.y > 0.9 ? 0 : (2 * jump) / G + 0.1); // a hop off a wall lands back on it
      else if (b.up.y < 0.5 && Math.abs(b.s) < GRIP_MIN / boost.grip) leave(1, 0);
      else {
        const n = Math.min(60, Math.ceil((Math.abs(b.s) * dt) / STEP));
        for (let i = 0; i < n && b.surf; i++) slide((b.s * dt) / n, (inp.throttle > 0 || dashSpeed > 0) && b.s > 0);
        if (b.surf) b.vel.copy(b.fwd).multiplyScalar(b.s);
      }
    }
    const { wings } = b.stats;
    b.flying = !b.surf && !!wings && inp.fly && b.stamina > 0 && airTime >= FLY_AFTER;
    if (!b.surf) {
      airTime += dt;
      airHold -= dt;
      if (b.flying && wings) beat(dt, inp, wings);
      const wallGravity = airHold > 0;
      if (dashSpeed && !b.flying && !wallGravity) {
        b.vel.set(b.fwd.x * dashSpeed, b.vel.y, b.fwd.z * dashSpeed);
        if (b.vel.y > 0) b.vel.clampLength(0, TOP_SPEED); // leaving a wall keeps its upward speed
      }
      if (!b.flying) b.vel.addScaledVector(wallGravity ? holdUp : Y, -G * dt);
      const n = Math.min(60, Math.max(1, Math.ceil((b.vel.length() * dt) / STEP)));
      for (let i = 0; i < n && !b.surf; i++) air(dt / n);
      if (!b.surf && !wallGravity) tilt(_n.copy(b.up).lerp(Y, 1 - Math.exp(-6 * dt)).normalize());
    }
    if (b.surf) b.flying = false; // landed in this step
    border(dt);
  }

  /** Keeps the horse inside the map; on the ground and in flight it veers off along the border instead of running on the spot. */
  function border(dt: number) {
    const lim = world.half - 1;
    let turned = false;
    for (const [k, o] of [['x', 'z'], ['z', 'x']] as const) {
      const side = Math.sign(b.pos[k]);
      if (Math.abs(b.pos[k]) <= lim) continue;
      b.pos[k] = side * lim;
      if (b.vel[k] * side > 0) b.vel[k] = 0;
      if (turned || (!b.flying && (!b.surf || b.surf.box)) || b.fwd[k] * side * b.s <= 0) continue;
      const travel = _d.copy(b.fwd).multiplyScalar(Math.sign(b.s));
      const cornered = Math.abs(b.pos[o]) > lim - 3 || Math.abs(travel[o]) < 0.05;
      const goal = _c.set(0, 0, 0);
      goal[o] = cornered ? -Math.sign(b.pos[o]) || 1 : Math.sign(travel[o]);
      b.fwd.applyAxisAngle(b.up, (Math.sign(travel.cross(goal).y) || 1) * 4 * dt);
      turned = true;
    }
  }

  return b;
}

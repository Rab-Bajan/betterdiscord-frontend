// Ambient forgalom és járókelők (csak kliens, ütközők nélkül): minden pozíció a szerveridő és egy mag
// tiszta függvénye, így minden játékos nagyjából ugyanazt látja. Az autók a layout útjain a jobb
// sávban haladnak, a villamos a síneken ingázik, a gyalogosok a járdán / ösvényen / útpadkán sétálnak.
// Kitérés (kliensoldali állapot): egy sáv megáll, ha előtte játékos vagy jármű áll; 6 m-en belül egy
// jármű sosem látszik, és a gyalogos ≥ 3 m-re marad.
import type { RoadPath } from '../../../worldTypes';
import { rng } from '../geometryKit';

export type LifeLevel = 'off' | 'lite' | 'full';
export type AgentKind = 'car' | 'bus' | 'tram' | 'ped';

export const LIFE_COUNTS: Readonly<Record<LifeLevel, Readonly<Record<AgentKind, number>>>> = {
  off: { car: 0, bus: 0, tram: 0, ped: 0 },
  lite: { car: 16, bus: 3, tram: 1, ped: 20 },
  full: { car: 40, bus: 6, tram: 2, ped: 80 }
};

/**
 * A vehicle is never shown closer than this to a player or game vehicle standing in its path (it stops
 * before, hides inside); one passing beside it (outside the corridor) only hides within PASS_RADIUS_M.
 */
export const STOP_RADIUS_M = 6;
/** Longest a lane waits; then its cars drive on and only hide beside the obstacle (a parked vehicle). */
export const MAX_DELAY_S = 30;
export const PASS_RADIUS_M = 2.5;
/** Half width of a vehicle's path: half a bus + a person + margin. */
export const CORRIDOR_HALF_M = 1.8;
/** Pedestrians keep at least this far from players and game vehicles. */
export const PED_CLEARANCE_M = 3;
/** Lane look-ahead: a lane stops when something stands this far ahead in it. */
const LOOK_AHEAD_M = 16;
/** Unseen run after a lane's end (the car "turned off") before it reappears at the start. */
const OFF_ROAD_M = 30;
/** Ends of a lane where a car grows / shrinks in or out. */
const EDGE_FADE_M = 3;
const TRAM_DWELL_S = 12;

export interface Route {
  /** x, z pairs. */
  readonly pts: Float64Array;
  /** Cumulative length at each point. */
  readonly cum: Float64Array;
  readonly len: number;
}

export interface Agent {
  readonly kind: AgentKind;
  readonly route: number;
  /** m/s. */
  readonly speed: number;
  /** Start offset along the cycle, metres. */
  readonly phase: number;
  /** Sideways offset from the route (pedestrians), metres. */
  readonly side: number;
}

export interface Pose {
  x: number;
  z: number;
  yaw: number;
  /** 0 hidden .. 1 fully shown. */
  scale: number;
}

export interface Point2 {
  readonly x: number;
  readonly z: number;
}

function route(points: ReadonlyArray<readonly [number, number]>): Route | null {
  if (points.length < 2) return null;
  const pts = new Float64Array(points.length * 2);
  const cum = new Float64Array(points.length);
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i]!;
    pts[i * 2] = x;
    pts[i * 2 + 1] = z;
    if (i > 0) cum[i] = cum[i - 1]! + Math.hypot(x - pts[i * 2 - 2]!, z - pts[i * 2 - 1]!);
  }
  const len = cum[points.length - 1]!;
  return len > 1 ? { pts, cum, len } : null;
}

/** The polyline shifted `d` metres to the right of its direction (per-vertex mitre-less offset). */
export function offsetLine(points: ReadonlyArray<readonly [number, number]>, d: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    // right of the direction (x, z) is (-z, x) in three's y-up, right-handed frame seen from above
    out.push([points[i]![0] - (dz / l) * d, points[i]![1] + (dx / l) * d]);
  }
  return out;
}

export interface Routes {
  /** Driving lanes (right-hand traffic): two per road, one per direction. */
  readonly lanes: readonly Route[];
  readonly rails: readonly Route[];
  readonly walks: readonly Route[];
}

export function buildRoutes(roads: readonly RoadPath[]): Routes {
  const lanes: Route[] = [];
  const rails: Route[] = [];
  const walks: Route[] = [];
  const push = (list: Route[], r: Route | null): void => {
    if (r) list.push(r);
  };
  for (const r of roads) {
    if (r.kind === 'road') {
      push(lanes, route(offsetLine(r.points, r.width / 4)));
      push(lanes, route(offsetLine([...r.points].reverse(), r.width / 4)));
      // verges: pedestrians walk just outside both kerbs
      push(walks, route(offsetLine(r.points, r.width / 2 + 1)));
      push(walks, route(offsetLine(r.points, -r.width / 2 - 1)));
    } else if (r.kind === 'rail') push(rails, route(r.points));
    else if (r.kind === 'sidewalk' || r.kind === 'path') push(walks, route(r.points));
  }
  return { lanes, rails, walks };
}

/**
 * The agents of a level, deterministic from `seed`. Cars and buses on one lane share its speed and are
 * evenly spaced, so they never drive into each other.
 * shortcut: lanes are independent, so cars of crossing roads can overlap inside a junction; add a
 * junction token if it shows.
 */
export function buildAgents(routes: Routes, level: LifeLevel, seed: number): Agent[] {
  const counts = LIFE_COUNTS[level];
  const rand = rng(seed);
  const out: Agent[] = [];
  const { lanes, rails, walks } = routes;
  if (lanes.length > 0) {
    const onLane = new Map<number, AgentKind[]>();
    const n = counts.car + counts.bus;
    // longest lanes first (more road to drive), then round-robin
    const order = lanes.map((l, i) => [l.len, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => i);
    for (let i = 0; i < n; i++) {
      const lane = order[i % order.length]!;
      const list = onLane.get(lane) ?? [];
      list.push(i < counts.bus ? 'bus' : 'car');
      onLane.set(lane, list);
    }
    for (const [lane, kinds] of [...onLane].sort((a, b) => a[0] - b[0])) {
      const cycle = lanes[lane]!.len + OFF_ROAD_M;
      const speed = 7 + rand() * 5;
      const start = rand() * cycle;
      kinds.forEach((kind, k) => out.push({ kind, route: lane, speed: kind === 'bus' ? Math.min(speed, 8.5) : speed, phase: start + (k * cycle) / kinds.length, side: 0 }));
    }
  }
  // one tram per track: two on a single track would meet head-on
  for (let r = 0; r < Math.min(counts.tram, rails.length); r++) {
    const speed = 8;
    out.push({ kind: 'tram', route: r, speed, phase: rand() * (2 * rails[r]!.len + 2 * TRAM_DWELL_S * speed), side: 0 });
  }
  if (walks.length > 0) {
    // weight by length: a long path gets more walkers
    const total = walks.reduce((s, w) => s + w.len, 0);
    for (let i = 0; i < counts.ped; i++) {
      let pick = rand() * total;
      let r = 0;
      while (r < walks.length - 1 && pick > walks[r]!.len) pick -= walks[r++]!.len;
      out.push({ kind: 'ped', route: r, speed: 1.1 + rand() * 0.5, phase: rand() * 2 * walks[r]!.len, side: (rand() - 0.5) * 1.2 });
    }
  }
  return out;
}

const routeOf = (routes: Routes, a: Agent): Route | undefined =>
  (a.kind === 'tram' ? routes.rails : a.kind === 'ped' ? routes.walks : routes.lanes)[a.route];

/** Point and heading at distance `s` (clamped) along `r`, shifted `side` metres to the right. */
function along(r: Route, s: number, side: number, out: Pose): Pose {
  const d = Math.min(r.len, Math.max(0, s));
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i]! < d) i++;
  const ax = r.pts[i * 2 - 2]!;
  const az = r.pts[i * 2 - 1]!;
  const dx = r.pts[i * 2]! - ax;
  const dz = r.pts[i * 2 + 1]! - az;
  const seg = r.cum[i]! - r.cum[i - 1]! || 1;
  const t = (d - r.cum[i - 1]!) / seg;
  out.x = ax + dx * t - (dz / seg) * side;
  out.z = az + dz * t + (dx / seg) * side;
  out.yaw = Math.atan2(dx, dz);
  return out;
}

const mod = (a: number, m: number): number => ((a % m) + m) % m;

/**
 * Where `agent` is at `tSec` (shared server time, seconds) with its lane / walk delayed by `delay`
 * seconds. Pure: the same inputs give the same pose on every client.
 */
export function agentPose(routes: Routes, agent: Agent, tSec: number, delay: number, out: Pose): Pose {
  const r = routeOf(routes, agent);
  out.scale = 0;
  if (!r) return out;
  const dist = agent.phase + agent.speed * (tSec - delay);
  if (agent.kind === 'car' || agent.kind === 'bus') {
    const s = mod(dist, r.len + OFF_ROAD_M);
    along(r, s, 0, out);
    out.scale = s > r.len ? 0 : Math.min(1, s / EDGE_FADE_M, (r.len - s) / EDGE_FADE_M);
    return out;
  }
  if (agent.kind === 'tram') {
    // there and back with a dwell at each end
    const dwell = TRAM_DWELL_S * agent.speed;
    const s = mod(dist, 2 * r.len + 2 * dwell);
    const leg = r.len + dwell;
    const back = s >= leg;
    const u = Math.min(r.len, back ? s - leg : s);
    along(r, back ? r.len - u : u, 0, out);
    if (back) out.yaw += Math.PI;
    out.scale = 1;
    return out;
  }
  const s = mod(dist, 2 * r.len);
  const back = s > r.len;
  along(r, back ? 2 * r.len - s : s, agent.side, out);
  if (back) out.yaw += Math.PI;
  out.scale = 1;
  return out;
}

/** True when an obstacle stands in the lane ahead of a vehicle at `p` (within the look-ahead). */
export function laneBlocked(p: Pose, obstacles: readonly Point2[]): boolean {
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  for (const o of obstacles) {
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const ahead = dx * fx + dz * fz;
    if (ahead > 0 && ahead < STOP_RADIUS_M + LOOK_AHEAD_M && Math.abs(dx * fz - dz * fx) < CORRIDOR_HALF_M) return true;
  }
  return false;
}

/**
 * Hides a vehicle within STOP_RADIUS_M of an obstacle in its corridor, or PASS_RADIUS_M of one beside it
 * (shrinking over the 2 m before).
 */
export function clearanceScale(p: Pose, obstacles: readonly Point2[]): number {
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  let s = 1;
  for (const o of obstacles) {
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const r = Math.abs(dx * fz - dz * fx) < CORRIDOR_HALF_M ? STOP_RADIUS_M : PASS_RADIUS_M;
    s = Math.min(s, Math.max(0, (Math.hypot(dx, dz) - r) / 2));
  }
  return s;
}

/** Pushes a pedestrian out to PED_CLEARANCE_M from every obstacle; one boxed in by a crowd hides instead. */
export function keepClear(p: Pose, obstacles: readonly Point2[]): void {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const o of obstacles) {
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= PED_CLEARANCE_M) continue;
      moved = true;
      p.x = d > 1e-6 ? o.x + (dx / d) * PED_CLEARANCE_M : o.x + PED_CLEARANCE_M;
      p.z = d > 1e-6 ? o.z + (dz / d) * PED_CLEARANCE_M : o.z;
    }
    if (!moved) return;
  }
  if (obstacles.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < PED_CLEARANCE_M - 1e-6)) p.scale = 0;
}

/**
 * Per-frame client state on top of the pure poses: a lane (or rail / walk) that is blocked stands still
 * (its delay grows by dt) and catches up at +25 % speed once free, so clients drift back together.
 */
export class TrafficSim {
  readonly agents: readonly Agent[];
  readonly poses: Pose[];
  readonly #routes: Routes;
  /** Delay (s) per agent group: lanes by index, rails offset by 10 000, walks per agent. */
  readonly #delay = new Map<number, number>();

  constructor(routes: Routes, level: LifeLevel, seed: number) {
    this.#routes = routes;
    this.agents = buildAgents(routes, level, seed);
    this.poses = this.agents.map(() => ({ x: 0, z: 0, yaw: 0, scale: 0 }));
  }

  update(tSec: number, dt: number, obstacles: readonly Point2[]): void {
    const blocked = new Set<number>();
    this.agents.forEach((a, i) => {
      const key = this.#key(a, i);
      const p = agentPose(this.#routes, a, tSec, this.#delay.get(key) ?? 0, this.poses[i]!);
      if (a.kind === 'ped') keepClear(p, obstacles);
      else {
        if (p.scale > 0 && laneBlocked(p, obstacles)) blocked.add(key);
        p.scale = Math.min(p.scale, clearanceScale(p, obstacles));
      }
    });
    for (const key of new Set([...this.#delay.keys(), ...blocked])) {
      const d = this.#delay.get(key) ?? 0;
      const next = blocked.has(key) ? Math.min(MAX_DELAY_S, d + dt) : Math.max(0, d - 0.25 * dt);
      if (next > 0) this.#delay.set(key, next);
      else this.#delay.delete(key);
    }
  }

  #key(a: Agent, i: number): number {
    return a.kind === 'ped' ? 20_000 + i : a.kind === 'tram' ? 10_000 + a.route : a.route;
  }
}

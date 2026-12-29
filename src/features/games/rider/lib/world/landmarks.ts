// The three sights of the city: Avas hill with the TV tower, Diósgyőr castle, and Lillafüred with its lake and hotel.
// The horse can only ride axis-aligned boxes, so whatever is solid is a box and the rest is decoration on top.
import * as THREE from 'three';
import { box, flat, newGeo, toGeometry, wall } from './geometry';
import type { Geo } from './geometry';
import { blockRng } from './rng';
import type { Rng } from './rng';
import { BAY_W, FLOOR_H, TILE_BAYS, TILE_FLOORS } from './textures';

/** Rectangles between road centre lines. The roads around them stay, everything inside belongs to the landmark. */
export const LANDMARKS = [
  { id: 'avas', name: 'Avas', x0: -150, z0: 300, x1: 150, z1: 600 },
  { id: 'castle', name: 'Diósgyőri vár', x0: -600, z0: -75, x1: -450, z1: 75 },
  { id: 'lillafured', name: 'Lillafüred', x0: -900, z0: -900, x1: -675, z1: -675 },
] as const;

/** The landmark around a spot; the roads along its edge are outside. */
export const landmarkAt = (x: number, z: number): (typeof LANDMARKS)[number] | undefined =>
  LANDMARKS.find((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1);

const LAKE = { x: -787.5, z: -738, rx: 70, rz: 38 };
const LAKE_POINTS = 56;
/** Outline of the lake, `grow` times its size. */
export const lakeShore = (grow = 1): [x: number, z: number][] => Array.from({ length: LAKE_POINTS }, (_, i) => {
  const a = (i / LAKE_POINTS) * Math.PI * 2, r = grow * (1 + 0.09 * Math.sin(3 * a) + 0.05 * Math.sin(5 * a + 1));
  return [LAKE.x + Math.cos(a) * LAKE.rx * r, LAKE.z + Math.sin(a) * LAKE.rz * r];
});
const nearLake = (x: number, z: number, grow: number): boolean => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.14 * grow;

export type LandmarkKind = 'rock' | 'shaft' | 'grass' | 'walk' | 'mark' | 'tower' | 'gable';

/** What the city lends to its landmarks. */
export interface Site {
  at(kind: LandmarkKind, x: number, z: number): Geo;
  /** A box to ride on, or with `scenery` one that only stops projectiles. */
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, scenery?: boolean): void;
  plant(r: Rng, x: number, y: number, z: number): void;
  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast?: boolean): THREE.Mesh;
  mats: { deck: THREE.Material; water: THREE.Material };
}

const TERRACES = 5, TERRACE_H = 7, TERRACE_W = 22;
const WOOD = new THREE.Color('#6b4226'), GLASS = new THREE.Color('#2b3440'), PALE = new THREE.Color('#e9e2d2'), RED = new THREE.Color('#94402e');

/** Side walls of a box, stone or plaster with its own texture. */
function sides(g: Geo, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, us: number, vs: number, col?: THREE.Color): void {
  wall(g, x0, z1, x1, z1, y0, y1, us, vs, col); wall(g, x1, z0, x0, z0, y0, y1, us, vs, col);
  wall(g, x1, z1, x1, z0, y0, y1, us, vs, col); wall(g, x0, z0, x0, z1, y0, y1, us, vs, col);
}

/** Decoration `out` metres proud of a wall. `side` is the wall's outward normal, `at` its plane, `s` the centre along it. */
function onWall(g: Geo, side: 'x' | 'z', sign: 1 | -1, at: number, s: number, w: number, y0: number, y1: number, out: number, col: THREE.Color): void {
  const a = Math.min(at, at + sign * out), b = Math.max(at, at + sign * out);
  if (side === 'x') box(g, a, y0, s - w / 2, b, y1, s + w / 2, col); else box(g, s - w / 2, y0, a, s + w / 2, y1, b, col);
}

function avas({ at, solid, plant, mesh, mats }: Site): void {
  const cx = 0, cz = 450, r = blockRng(0, 6, 3), { rand, rr, pick } = r;
  const rock = at('rock', cx, cz), turf = at('grass', cx, cz), paint = at('shaft', cx, cz), top = TERRACES * TERRACE_H;
  const half = (i: number): number => 135 - i * TERRACE_W; // of terrace i, counted from the bottom
  const facades = ['#efe6d0', '#e8d3a4', '#d9c2a8', '#f3efe6'].map((c) => new THREE.Color(c));
  for (let i = 0; i < TERRACES; i++) {
    const h = half(i), y0 = i * TERRACE_H, y1 = y0 + TERRACE_H;
    solid(cx - h, 0, cz - h, cx + h, y1, cz + h);
    sides(rock, cx - h, cz - h, cx + h, cz + h, y0, y1, 8, 8);
    // only the strip the next terrace leaves free
    const n = i < TERRACES - 1 ? half(i + 1) : 0;
    flat(turf, cx - h, cz - h, cx + h, cz - n, y1, 5); flat(turf, cx - h, cz + n, cx + h, cz + h, y1, 5);
    if (n) { flat(turf, cx - h, cz - n, cx - n, cz + n, y1, 5); flat(turf, cx + n, cz - n, cx + h, cz + n, y1, 5); }
    for (const side of ['x', 'z'] as const) for (const sign of [-1, 1] as const) { // fronts of the wine cellars
      const wallAt = (side === 'x' ? cx : cz) + sign * h, mid = side === 'x' ? cz : cx;
      for (let s = -h + 8; s < h - 6; s += 13) {
        if (rand() < 0.35) continue;
        const c = mid + s + rr(-2, 2);
        onWall(paint, side, sign, wallAt, c, 4.4, y0, y0 + 3.4, 0.25, pick(facades));
        onWall(paint, side, sign, wallAt, c, 5, y0 + 3.4, y0 + 3.75, 0.5, RED);
        onWall(paint, side, sign, wallAt, c, 1.8, y0, y0 + 2.4, 0.4, WOOD);
      }
    }
    for (let left = 88 - i * 14; left > 0;) {
      const x = rr(-h + 2, h - 2), z = rr(-h + 2, h - 2);
      if (Math.max(Math.abs(x), Math.abs(z)) < (n ? n + 3 : 14)) continue;
      plant(r, cx + x, y1, cz + z);
      left--;
    }
  }

  // TV / lookout tower
  const concrete = new THREE.Color('#dcd8cf'), iron = new THREE.Color('#2b2826'), SH = 2.6;
  box(paint, cx - SH, top, cz - SH, cx + SH, top + 61.6, cz + SH, concrete); // square shaft, exactly the rideable box
  solid(cx - SH, top, cz - SH, cx + SH, top + 61.6, cz + SH);
  solid(cx - 6, top + 49, cz - 6, cx + 6, top + 56, cz + 6, true);
  const deck = [[2.5, 47], [6.4, 49.5], [7, 51], [7, 55], [6.2, 56.5], [2.5, 57.5]] as const;
  const mast = [[0.7, 61.6], [0.4, 76], [0.15, 90], [0, 90.2]] as const;
  for (const prof of [deck, mast]) {
    const geo = new THREE.LatheGeometry(prof.map(([w, y]) => new THREE.Vector2(w, y)), 32), p = geo.getAttribute('position'), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      (prof === mast ? new THREE.Color('#c8352b') : y > 50 && y < 56 ? iron : concrete).toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mesh(geo, mats.deck).position.set(cx, top, cz);
  }
}

function castle({ at, solid, plant }: Site): void {
  const cx = -525, cz = 0, stone = at('rock', cx, cz), paint = at('shaft', cx, cz), walk = at('walk', cx, cz), r = blockRng(-7, 0, 3), { rr } = r;
  const limestone = new THREE.Color(1.45, 1.35, 1.12), merlon = new THREE.Color('#d8cbb0'), WALL_H = 13, TOWER_H = 30, GATE = 5, GATE_H = 8;
  const block = (x0: number, z0: number, x1: number, z1: number, h: number, y0 = 0): void => {
    solid(cx + x0, y0, cz + z0, cx + x1, h, cz + z1);
    sides(stone, cx + x0, cz + z0, cx + x1, cz + z1, y0, h, 8, 8, limestone);
    flat(stone, cx + x0, cz + z0, cx + x1, cz + z1, h, 8, limestone);
    if (y0) box(paint, cx + x0, y0 - 0.3, cz + z0, cx + x1, y0, cz + z1, merlon); // arch stones over the gate
  };
  /** Battlements along one edge; low enough to ride through. */
  const crown = (x0: number, z0: number, x1: number, z1: number, y: number): void => {
    const alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0;
    for (let s = 0; s + 1.2 <= len; s += 2.4) {
      if (alongX) box(paint, cx + x0 + s, y, cz + z0, cx + x0 + s + 1.2, y + 1, cz + z1, merlon);
      else box(paint, cx + x0, y, cz + z0 + s, cx + x1, y + 1, cz + z0 + s + 1.2, merlon);
    }
  };
  const window = (side: 'x' | 'z', sign: 1 | -1, wallAt: number, s: number, y: number): void => {
    onWall(paint, side, sign, wallAt, s, 1.7, y - 0.3, y + 2.7, 0.15, PALE);
    onWall(paint, side, sign, wallAt, s, 1.1, y, y + 2.4, 0.3, GLASS);
  };

  for (const s of [-1, 1] as const) {
    const a = s < 0 ? -39 : 34;
    block(-28, a, 28, a + 5, WALL_H); // north and south
    crown(-28, s < 0 ? -39 : 38.4, 28, s < 0 ? -38.4 : 39, WALL_H);
    block(34, s < 0 ? -28 : GATE, 39, s < 0 ? -GATE : 28, WALL_H); // beside the gate
    for (const t of [-1, 1] as const) {
      const x = 35 * t, z = 35 * s;
      block(x - 7, z - 7, x + 7, z + 7, TOWER_H);
      for (const e of [-7, 6.4]) { crown(x - 7, z + e, x + 7, z + e + 0.6, TOWER_H); crown(x + e, z - 7, x + e + 0.6, z + 7, TOWER_H); }
      for (const o of [-3, 3]) for (const y of [16, 23]) {
        for (const sign of [-1, 1] as const) { window('x', sign, cx + x + 7 * sign, cz + z + o, y); window('z', sign, cz + z + 7 * sign, cx + x + o, y); }
      }
      box(paint, cx + x - 0.08, TOWER_H, cz + z - 0.08, cx + x + 0.08, TOWER_H + 8, cz + z + 0.08, WOOD); // flag
      for (const [k, c] of ['#c8352b', '#f4f2ea', '#2f7a3d'].entries()) {
        box(paint, cx + x, TOWER_H + 7.2 - k * 0.8, cz + z - 0.02, cx + x + 4, TOWER_H + 8 - k * 0.8, cz + z + 0.02, new THREE.Color(c));
      }
    }
  }
  block(34, -GATE, 39, GATE, WALL_H, GATE_H);
  crown(38.4, -28, 39, 28, WALL_H);
  block(-39, -28, -34, 28, WALL_H);
  crown(-39, -28, -38.4, 28, WALL_H);
  // the palace, along the back of the courtyard
  block(-34, -28, -22, 28, 10);
  box(paint, cx - 34, 10, cz - 28, cx - 21.6, 10.3, cz + 28, RED);
  for (let z = -24; z <= 24; z += 6) for (const y of [1.5, 6]) window('x', 1, cx - 22, cz + z, y);

  flat(walk, cx - 22, cz - 34, cx + 34, cz + 34, 0.03, 3); // courtyard
  flat(walk, cx + 34, cz - 4, cx + 66, cz + 4, 0.03, 3); // way in from the road
  for (let k = 0; k < 110; k++) {
    const x = rr(-62, 62), z = rr(-62, 62);
    if (Math.max(Math.abs(x), Math.abs(z)) > 46 && !(x > 0 && Math.abs(z) < 9)) plant(r, cx + x, 0, cz + z);
  }
}

function lillafured({ at, solid, plant, mesh, mats }: Site): void {
  const cx = LAKE.x, r = blockRng(-11, -11, 3), { rr } = r;
  const paint = at('shaft', cx, cx), facade = at('tower', cx, cx), plain = at('gable', cx, cx), cream = new THREE.Color('#ffe9c4');
  const fan = (g: Geo, grow: number, y: number, col: THREE.Color): void => {
    const rim = lakeShore(grow), base = g.p.length / 3;
    for (const [x, z] of [[LAKE.x, LAKE.z] as const, ...rim]) { g.p.push(x, y, z); g.n.push(0, 1, 0); g.u.push(x / 9, -z / 9); g.c.push(col.r, col.g, col.b); }
    rim.forEach((_, i) => g.i.push(base, base + 1 + ((i + 1) % rim.length), base + 1 + i));
  };
  fan(at('mark', cx, cx), 1.05, 0.03, new THREE.Color('#b7a57c'));
  const water = newGeo();
  fan(water, 1, 0.15, PALE);
  mesh(toGeometry(water), mats.water, false);

  /** Part of the hotel: a box with windows and a roof of ever smaller boxes, so the horse can ride up it. */
  const wing = (x0: number, z0: number, x1: number, z1: number, floors: number, steps: number, inset: number, rise: number): void => {
    const h = floors * FLOOR_H;
    solid(x0, 0, z0, x1, h, z1);
    sides(facade, x0, z0, x1, z1, 0, h, TILE_BAYS * BAY_W, TILE_FLOORS * FLOOR_H, cream);
    box(paint, x0 - 0.4, h - 0.35, z0 - 0.4, x1 + 0.4, h, z1 + 0.4, PALE); // cornice
    for (let k = 0; k < steps; k++) {
      const o = inset * (k + 0.25), y = h + k * rise;
      solid(x0 + o, y, z0 + o, x1 - o, y + rise, z1 - o);
      box(paint, x0 + o, y, z0 + o, x1 - o, y + rise, z1 - o, RED);
    }
  };
  const z0 = -852;
  wing(cx - 30, z0, cx + 30, z0 + 18, 6, 4, 2.2, 2.5);
  wing(cx - 48, z0 + 2, cx - 30, z0 + 16, 4, 3, 2.2, 2.2);
  wing(cx + 30, z0 + 2, cx + 48, z0 + 16, 4, 3, 2.2, 2.2);
  wing(cx - 24, z0 + 12, cx - 12, z0 + 24, 11, 3, 1.8, 3);
  const spire = 11 * FLOOR_H + 9;
  box(paint, cx - 18.12, spire, z0 + 17.88, cx - 17.88, spire + 8, z0 + 18.12, WOOD);
  // arcaded terrace towards the lake
  const t0 = z0 + 18, t1 = z0 + 34;
  solid(cx - 48, 0, t0, cx + 48, 4, t1);
  sides(plain, cx - 48, t0, cx + 48, t1, 0, 4, 6, FLOOR_H, cream);
  flat(at('walk', cx, cx), cx - 48, t0, cx + 48, t1, 4, 3);
  for (let x = -45; x <= 45; x += 6) onWall(paint, 'z', 1, t1, cx + x, 3.4, 0, 3.2, 0.12, GLASS);
  for (let x = -48; x < 48; x += 2) box(paint, cx + x, 4, t1 - 0.3, cx + x + 0.25, 4.8, t1 - 0.05, PALE); // balustrade
  box(paint, cx - 48, 4.8, t1 - 0.4, cx + 48, 4.95, t1, PALE);

  for (let k = 0; k < 420; k++) {
    const x = rr(-888, -687), z = rr(-888, -687);
    if (nearLake(x, z, 1.1) || (Math.abs(x - cx) < 53 && z > z0 - 5 && z < t1 + 22)) continue;
    plant(r, x, 0, z);
  }
}

export function buildLandmarks(site: Site): void {
  avas(site); castle(site); lillafured(site);
}

// The city: road grid, panel blocks, hill with the TV tower, trees, cars and street furniture. Units are metres.
import * as THREE from 'three';
import { createCars } from './cars';
import type { Cars } from './cars';
import { box, byCell, cellGeos, disposeTree, flat, newGeo, quad, scatter, toGeometry, wall, WHITE } from './world/geometry';
import type { Geo, Placement, V3 } from './world/geometry';
import { benchGeometry, carGeometry, lampGeometry, signalGeometry, treeGeometry } from './world/props';
import { blockRng, createRng } from './world/rng';
import type { Rng } from './world/rng';
import { createSky } from './world/sky';
import { BAY_W, FLOOR_H, GROUND_W, TILE_BAYS, TILE_FLOORS, facadeTextures, gableTextures, groundFloorTextures, leafTextures, noiseTextures } from './world/textures';
import type { World } from '../types';

// Road centre lines every STEP on both axes; the ring road at +-HALF bounds the playable area, filler blocks
// continue out to +-OUTER so the city does not end at the edge.
const STEP = 75, HALF = 900, OUTER = 1200, ROAD_W = 10, WALK_W = 4;
const WALK_MID = ROAD_W / 2 + WALK_W / 2; // sidewalk centre line offset from the road centre
const GROUND = 3800; // side of the grass: reaches full fog from every corner of the map
const PARK = 3.95; // parked car offset from the road centre

// Draw distances along the ground. Shells (buildings, roads) end in full fog; balconies, props and trees fade out much earlier.
const SHELL_FAR = { high: 900, low: 450 }, DETAIL_FAR = { high: 300, low: 180 };
// What has few triangles gets larger cells, to keep the draw calls down.
const SHELL_CELL = 400, LIGHT_CELL = 200;
// Balcony cells are built this far (m) before they come into range, and freed this far behind it.
const TILE_AHEAD = 60, TILE_KEEP = 150;

const TINTS = ['#ffffff', '#ffffff', '#ffffff', '#f7f1e6', '#ffe7a8', '#ffdcbc', '#dff0c4', '#d5e4f2', '#f8d3c4', '#f1db92'];
const BALCONIES = ['#6d8fb0', '#c98a4a', '#8aa36f', '#e7e3da', '#b9b1a2', '#b5655a', '#d9b25a'];
const PAINTS = ['#e9e9e6', '#c4c8cc', '#5b6067', '#1d1f22', '#8e1f22', '#23406e', '#3f6b4f', '#c9b27a', '#7fa3bf', '#d9822b'];

interface BuildingDef {
  x0: number; x1: number; z0: number; z1: number; floors: number;
  kind: 'slab' | 'tower'; alongX: boolean; playable: boolean;
}

function layoutBlock({ rand, rr, pick }: Rng, x0: number, z0: number, x1: number, z1: number, playable: boolean): BuildingDef[] {
  const out: BuildingDef[] = [], t = rand(), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = rand() < 0.5;
  const slab = (o: number, len: number, floors: number): void => {
    const [ccx, ccz, w, d] = alongX ? [cx, cz + o, len, 12] : [cx + o, cz, 12, len];
    out.push({ x0: ccx - w / 2, x1: ccx + w / 2, z0: ccz - d / 2, z1: ccz + d / 2, floors, kind: 'slab', alongX, playable });
  };
  const tower = (o: number, floors: number): void => {
    out.push({ x0: cx + o - 9, x1: cx + o + 9, z0: cz + o - 9, z1: cz + o + 9, floors, kind: 'tower', alongX, playable });
  };
  if (t < 0.1) return out; // park
  if (t < 0.36) {
    const f = pick([4, 5, 10, 10, 11]);
    slab(-13, 48, f); slab(13, 48, f);
  } else if (t < 0.62) slab(rr(-10, 10), pick([42, 48, 48]), pick([4, 5, 10, 11, 11]));
  else if (t < 0.73) tower(0, 15 + Math.floor(rand() * 4));
  else if (t < 0.84) { tower(-13, 15 + Math.floor(rand() * 3)); tower(13, 15 + Math.floor(rand() * 4)); }
  else { // L arrangement
    const f = pick([4, 5, 10]);
    out.push({ x0: x0 + 1, x1: x0 + 49, z0: z0 + 1, z1: z0 + 13, floors: f, kind: 'slab', alongX: true, playable });
    out.push({ x0: x0 + 1, x1: x0 + 13, z0: z0 + 18, z1: z0 + 48, floors: f + (rand() < 0.5 ? 1 : 0), kind: 'slab', alongX: false, playable });
  }
  return out;
}

function createMaterials(rng: Rng, time: THREE.IUniform<number>, detailFar: THREE.IUniform<number>, shellFar: THREE.IUniform<number>) {
  const std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const off = (f: number): THREE.MeshStandardMaterialParameters => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
  // Buildings cast with their sunny side; by default three.js uses the far side, and the sun then catches the
  // normal-mapped relief of walls that face away from it.
  const shell = { shadowSide: THREE.FrontSide };
  const facade = (v: 0 | 1 | 2): THREE.MeshStandardMaterial => std({ ...facadeTextures(rng, v), vertexColors: true, ...shell });
  const mats = {
    slab: facade(0), tower: facade(1), renovated: facade(2),
    ground: std({ ...groundFloorTextures(rng), vertexColors: true, ...shell }),
    gable: std({ ...gableTextures(rng), vertexColors: true, ...shell }),
    detail: std({ ...noiseTextures(rng, 'concrete'), vertexColors: true, roughness: 0.82 }),
    roof: std({ ...noiseTextures(rng, 'roof'), roughness: 0.95, ...shell }),
    asphalt: std({ ...noiseTextures(rng, 'asphalt'), ...off(-1), roughness: 0.95, envMapIntensity: 0.5 }),
    walk: std({ ...noiseTextures(rng, 'sidewalk'), ...off(-2), roughness: 0.92 }),
    curb: std({ color: '#c4c0b6', roughness: 0.85 }),
    mark: std({ ...off(-4), vertexColors: true, roughness: 0.75 }),
    grass: std({ ...noiseTextures(rng, 'grass'), roughness: 0.97 }),
    rock: std({ ...noiseTextures(rng, 'rock'), roughness: 0.95 }),
    prop: std({ vertexColors: true, roughness: 0.65 }),
    car: std({ vertexColors: true, roughness: 0.28, metalness: 0.25 }),
    leaf: std({ ...leafTextures(rng), vertexColors: true, roughness: 0.8, alphaTest: 0.4, side: THREE.DoubleSide }),
  };
  // the same map sampled at a much larger scale hides the 5 m grass tiling
  // Fog by distance, not by depth: things then stay equally hazy while the camera turns, and the cut below is round too.
  const roundFog = (sh: THREE.WebGLProgramParametersWithUniforms): void => {
    sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', 'vFogDepth = length(mvPosition.xyz);');
  };
  mats.grass.onBeforeCompile = (sh) => {
    roundFog(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.35 + 4.0 * texture2D(map, vMapUv * 0.037).g;');
  };
  const tower3d = { shaft: mats.detail.clone(), deck: mats.prop.clone() }; // a landmark: fades with the buildings
  // Dithered over the last fifth of the distance, so hiding a cell beyond it is never seen. Measured along the ground:
  // height must not count, or the trees and cars below would vanish while flying up.
  const fade = (far: THREE.IUniform<number>) => (sh: THREE.WebGLProgramParametersWithUniforms): void => {
    roundFog(sh);
    sh.uniforms.drawFar = far;
    sh.fragmentShader = 'uniform float drawFar;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif (length(vViewPosition - dot(vViewPosition, viewMatrix[1].xyz) * viewMatrix[1].xyz) > drawFar * (0.8 + 0.2 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))))) discard;');
  };
  for (const m of [mats.detail, mats.prop, mats.car]) m.onBeforeCompile = fade(detailFar);
  for (const m of [mats.slab, mats.tower, mats.renovated, mats.ground, mats.gable, mats.roof, mats.asphalt, mats.walk, mats.curb, mats.mark, mats.rock, tower3d.shaft, tower3d.deck]) m.onBeforeCompile = fade(shellFar);
  mats.leaf.onBeforeCompile = (sh) => {
    fade(detailFar)(sh);
    // leaves keep the crown normal on both sides: three.js would flip it on the back and blacken half of them
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    sh.uniforms.time = time;
    sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.xz += vec2(sin(time * 1.7 + instanceMatrix[3].x + position.y), cos(time * 1.3 + instanceMatrix[3].z + position.x)) * 0.012 * position.y;');
  };
  return { ...mats, ...tower3d };
}

/** Balconies, air conditioners, awnings, canopies and roof clutter: real relief on the playable buildings. */
function addDetails(g: Geo, { rand, rr, pick }: Rng, d: BuildingDef, faces: readonly (readonly [number, number, number, number, boolean])[], shop: boolean): void {
  const accent = new THREE.Color(pick(BALCONIES)), pale = new THREE.Color('#dcd9d1'), steel = new THREE.Color('#85898a');
  for (const [ax, az, bx, bz, windows] of faces) {
    if (!windows) continue;
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const P = (s: number, o: number, y: number): V3 => [ax + dx * s - dz * o, y, az + dz * s + dx * o]; // s along the wall, o outwards
    const out: V3 = [-dz, 0, dx], back: V3 = [dz, 0, -dx], right: V3 = [dx, 0, dz], left: V3 = [-dx, 0, -dz], up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
    const wallBox = (s0: number, s1: number, o: number, y0: number, y1: number, col: THREE.Color): void => {
      const [xa, , za] = P(s0, 0, 0), [xb, , zb] = P(s1, o, 0);
      box(g, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), col);
    };
    const balcony = (s0: number, s1: number, y: number): void => {
      const o = 0.6, i = o - 0.07, b = y - 0.12, t = y + 1.08;
      quad(g, P(s0, o, b), P(s1, o, b), P(s1, o, t), P(s0, o, t), out, accent);
      quad(g, P(s1, i, y), P(s0, i, y), P(s0, i, t), P(s1, i, t), back, accent);
      quad(g, P(s0, o, t), P(s1, o, t), P(s1, i, t), P(s0, i, t), up, pale);
      quad(g, P(s0, o, y), P(s1, o, y), P(s1, 0, y), P(s0, 0, y), up, pale);
      quad(g, P(s0, 0, b), P(s1, 0, b), P(s1, o, b), P(s0, o, b), down, pale);
      quad(g, P(s0, 0, b), P(s0, o, b), P(s0, o, t), P(s0, 0, t), left, accent);
      quad(g, P(s1, o, b), P(s1, 0, b), P(s1, 0, t), P(s1, o, t), right, accent);
      quad(g, P(s0, o, y), P(s0, 0, y), P(s0, 0, t), P(s0, o, t), right, accent);
      quad(g, P(s1, 0, y), P(s1, o, y), P(s1, o, t), P(s1, 0, t), left, accent);
    };
    for (let bay = 0; (bay + 1) * BAY_W <= len + 0.01; bay++) {
      const s = bay * BAY_W, col = bay % TILE_BAYS;
      if (!shop && col === 2) { wallBox(s + 0.3, s + 2.7, 1, 2.45, 2.6, pale); wallBox(s + 0.4, s + 2.6, 0.9, 0, 0.14, pale); }
      for (let f = 1; f < d.floors; f++) {
        if (d.kind === 'slab' && (col === 1 || col === 2)) balcony(s + 0.08, s + 2.92, f * FLOOR_H);
        else if (rand() < 0.07) wallBox(s + 1.1, s + 1.9, 0.32, f * FLOOR_H + 0.15, f * FLOOR_H + 0.68, pale);
      }
    }
    if (shop) for (let s = 0; s + 4 <= len; s += 4) {
      if (rand() < 0.3) continue;
      const c = new THREE.Color(pick(['#b23a34', '#2f6f4a', '#d8a13a', '#355f94', '#e8e2d2'])), a = s + 0.15, b = s + 3.85, k = Math.SQRT1_2;
      quad(g, P(a, 0.95, 1.95), P(b, 0.95, 1.95), P(b, 0, 2.25), P(a, 0, 2.25), [out[0] * 0.3, 0.95, out[2] * 0.3], c);
      quad(g, P(a, 0, 2.24), P(b, 0, 2.24), P(b, 0.95, 1.94), P(a, 0.95, 1.94), [back[0] * k, -k, back[2] * k], c);
      quad(g, P(a, 0.95, 1.78), P(b, 0.95, 1.78), P(b, 0.95, 1.95), P(a, 0.95, 1.95), out, WHITE);
      quad(g, P(b, 0.94, 1.78), P(a, 0.94, 1.78), P(a, 0.94, 1.95), P(b, 0.94, 1.95), back, WHITE);
    }
  }
  // roof clutter stays below knee height or pencil-thin, so riding through it looks fine
  const y = d.floors * FLOOR_H + 0.9, { x0, x1, z0, z1 } = d;
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1, z1], [x0, z0, x0 + 0.3, z1], [x1 - 0.3, z0, x1, z1]] as const) box(g, ax, y, az, bx, y + 0.12, bz, pale);
  for (let k = 0; k < 9; k++) {
    const x = rr(x0 + 1.5, x1 - 1.5), z = rr(z0 + 1.5, z1 - 1.5), w = rr(0.25, 0.6);
    box(g, x - w, y, z - w, x + w, y + rr(0.3, 0.7), z + w, pick([pale, steel]));
  }
  for (let k = 0; k < 3; k++) { // TV aerials
    const x = rr(x0 + 1, x1 - 1), z = rr(z0 + 1, z1 - 1), h = rr(2, 3.5);
    box(g, x - 0.03, y, z - 0.03, x + 0.03, y + h, z + 0.03, steel);
    for (let j = 0; j < 4; j++) box(g, x - 0.5 + j * 0.08, y + h - 0.2 - j * 0.18, z - 0.015, x + 0.5 - j * 0.08, y + h - 0.17 - j * 0.18, z + 0.015, steel);
  }
}

/**
 * `camPos` follows the rendering camera; peds.ts keeps the crowd around it. `scenery` is solid only to projectiles.
 * `setDetail` sets the draw distances for the quality and returns the far plane the camera needs.
 */
export function createWorld(scene: THREE.Scene): World & { camPos: THREE.Vector3; cars: Cars; scenery: World['buildings']; setDetail(high: boolean): number } {
  const rng = createRng(1984); // textures and plant shapes; the layout uses blockRng
  const root = new THREE.Group();
  root.name = 'rider-world';
  scene.add(root);
  const spawn = new THREE.Vector3(0, 0, STEP / 2), buildings: World['buildings'] = [], scenery: World['buildings'] = [], sidewalks: World['sidewalks'] = [];
  const sky = createSky(scene, root, spawn, rng), time = { value: 0 }, detailFar = { value: DETAIL_FAR.high }, shellFar = { value: SHELL_FAR.high };
  const mats = createMaterials(rng, time, detailFar, shellFar);
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = true): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const solid = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, into = buildings): void => {
    into.push({ box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)) });
  };
  const walkway = (ax: number, az: number, bx: number, bz: number): void => {
    sidewalks.push({ a: new THREE.Vector3(ax, 0, az), b: new THREE.Vector3(bx, 0, bz) });
  };

  // --- ground, roads, markings
  // Split into tiles: depth interpolation across kilometre-long triangles lets the grass bleed through the road.
  const groundGeo = new THREE.PlaneGeometry(GROUND, GROUND, GROUND / 50, GROUND / 50).rotateX(-Math.PI / 2), guv = groundGeo.getAttribute('uv');
  for (let i = 0; i < guv.count; i++) guv.setXY(i, (guv.getX(i) * GROUND) / 5, (guv.getY(i) * GROUND) / 5);
  mesh(groundGeo, mats.grass, false);

  const roads: number[] = [], hw = ROAD_W / 2;
  const shells = cellGeos<'slab' | 'tower' | 'renovated' | 'ground' | 'gable' | 'roof' | 'asphalt' | 'mark' | 'walk' | 'curb'>(SHELL_CELL);
  const detailed: { x: number; z: number; box: THREE.Box3; add(g: Geo): void }[] = [];
  const paint = new THREE.Color('#e4e4de'), patch = new THREE.Color('#3a3937'), iron = new THREE.Color('#2b2826');
  const lamps: Placement[] = [], cars: Placement[] = [], estates: Placement[] = [], benches: Placement[] = [], signals: Placement[] = [];
  for (let c = -OUTER; c <= OUTER; c += STEP) roads.push(c);
  for (const c of roads) {
    for (const r of roads) flat(shells.at('asphalt', r, c), r - hw, c - hw, r + hw, c + hw, 0.02, 6); // junctions, drawn once
    for (const r of roads.slice(0, -1)) {
      const mid = r + STEP / 2, markX = shells.at('mark', mid, c), markZ = shells.at('mark', c, mid);
      flat(shells.at('asphalt', mid, c), r + hw, c - hw, r + STEP - hw, c + hw, 0.02, 6);
      flat(shells.at('asphalt', c, mid), c - hw, r + hw, c + hw, r + STEP - hw, 0.02, 6);
      for (let s = r + hw + 4; s + 3 < r + STEP - hw - 4; s += 9) { // dashed centre lines between intersections
        flat(markX, s, c - 0.07, s + 3, c + 0.07, 0.03, 100, paint);
        flat(markZ, c - 0.07, s, c + 0.07, s + 3, 0.03, 100, paint);
      }
      if (Math.abs(c) > HALF || r < -HALF || r >= HALF) continue;
      for (const alongX of [true, false]) {
        const { rand, rr, pick } = blockRng(r / STEP, c / STEP, alongX ? 1 : 2);
        const strip = (s0: number, s1: number, o0: number, o1: number, y: number, col: THREE.Color): void => {
          if (alongX) flat(markX, s0, c + o0, s1, c + o1, y, 100, col); else flat(markZ, c + o0, s0, c + o1, s1, y, 100, col);
        };
        for (const side of [-1, 1]) {
          strip(r + 12, r + STEP - 12, side * 2.85 - 0.05, side * 2.85 + 0.05, 0.03, paint); // parking lane
          // stop line in front of the zebra, on the right-hand lane
          const s = side > 0 ? r + STEP - 9.6 : r + 9.2, o = (side > 0) === alongX ? 1.5 : -1.5;
          strip(s, s + 0.4, o - 1.25, o + 1.25, 0.03, paint);
          for (let k = r + 14.5; k < r + STEP - 14; k += 5.8) {
            if (rand() > 0.28) continue;
            const v = side * PARK + rr(-0.12, 0.12), rot = (alongX ? (side > 0 ? 0 : Math.PI) : side > 0 ? Math.PI / 2 : -Math.PI / 2) + rr(-0.03, 0.03);
            (rand() < 0.5 ? cars : estates).push({ x: alongX ? k : c + v, z: alongX ? c + v : k, rot, color: new THREE.Color(pick(PAINTS)) });
          }
        }
        for (let k = 0; k < 2; k++) { // asphalt repairs and manhole covers, clear of the painted lines
          const s = rr(r + 12, r + STEP - 16), o = pick([-1.5, 1.5]);
          strip(s, s + rr(1, 3.5), o - rr(0.4, 1), o + rr(0.4, 1), 0.025, patch);
          strip(s + 5, s + 5.65, o - 0.32, o + 0.32, 0.028, iron);
        }
      }
    }
  }
  const inPlay = (v: number): boolean => Math.abs(v) < HALF;
  for (const cx of roads) for (const cz of roads) {
    if (Math.abs(cx) > HALF || Math.abs(cz) > HALF) continue;
    const markG = shells.at('mark', cx, cz);
    for (const s of [-1, 1]) { // zebra crossings on the four legs, aligned with the sidewalk corners
      const zc = cz + s * WALK_MID, xc = cx + s * WALK_MID;
      for (let o = -hw + 0.4; o < hw - 0.4; o += 1) {
        flat(markG, cx + o, zc - 1.5, cx + o + 0.5, zc + 1.5, 0.03, 100, paint);
        flat(markG, xc - 1.5, cz + o, xc + 1.5, cz + o + 0.5, 0.03, 100, paint);
      }
      if (inPlay(zc) && inPlay(cx - WALK_MID) && inPlay(cx + WALK_MID)) walkway(cx - WALK_MID, zc, cx + WALK_MID, zc);
      if (inPlay(xc) && inPlay(cz - WALK_MID) && inPlay(cz + WALK_MID)) walkway(xc, cz - WALK_MID, xc, cz + WALK_MID);
      if (inPlay(cx) && inPlay(cz)) signals.push({ x: cx + s * 5.4, z: cz - s * 5.4, rot: s > 0 ? 0 : Math.PI });
    }
  }

  // --- blocks: sidewalks, building plots, greenery
  const trees: Placement[] = [], poplars: Placement[] = [], bushes: Placement[] = [];
  const leafTint = ({ rr }: Rng): THREE.Color => new THREE.Color().setHSL(rr(0.14, 0.33), rr(0.2, 0.5), rr(0.7, 0.9));
  const plant = (r: Rng, x: number, y: number, z: number): void => {
    (r.rand() < 0.22 ? poplars : trees).push({ x, y, z, rot: r.rand() * 6.3, s: r.rr(0.75, 1.35), sy: r.rr(0.9, 1.15), color: leafTint(r) });
  };
  const tileU = TILE_BAYS * BAY_W, tileV = TILE_FLOORS * FLOOR_H;
  const build = (d: BuildingDef, r: Rng, own: () => Rng): void => {
    const { x0, x1, z0, z1 } = d, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = d.floors * FLOOR_H, h = top + 0.9;
    const isTower = d.kind === 'tower', tint = new THREE.Color(r.pick(TINTS)), shop = r.rand() < 0.4;
    const facadeG = shells.at(isTower ? 'tower' : r.rand() < 0.4 ? 'renovated' : 'slab', cx, cz), groundG = shells.at('ground', cx, cz), gabG = shells.at('gable', cx, cz);
    const faces = [[x0, z1, x1, z1, isTower || d.alongX], [x1, z0, x0, z0, isTower || d.alongX], [x1, z1, x1, z0, isTower || !d.alongX], [x0, z0, x0, z1, isTower || !d.alongX]] as const;
    for (const [ax, az, bx, bz, windows] of faces) {
      if (windows) {
        wall(groundG, ax, az, bx, bz, 0, FLOOR_H, GROUND_W, 2 * FLOOR_H, tint, shop ? 0.5 : 0);
        wall(facadeG, ax, az, bx, bz, FLOOR_H, top, tileU, tileV, tint);
      }
      wall(gabG, ax, az, bx, bz, windows ? top : 0, h, 6, FLOOR_H, tint);
    }
    flat(shells.at('roof', cx, cz), x0, z0, x1, z1, h, 8);
    solid(x0, 0, z0, x1, h, z1, d.playable ? buildings : scenery);
    if (!d.playable) return;
    if (isTower) solid(cx - 2.5, h, cz - 2.5, cx + 2.5, h + 2.6, cz + 2.5); // lift housing: big enough to be rideable
    detailed.push({
      x: cx, z: cz, box: new THREE.Box3(new THREE.Vector3(x0 - 1, -Infinity, z0 - 1), new THREE.Vector3(x1 + 1, Infinity, z1 + 1)),
      add(g) {
        addDetails(g, own(), d, faces, shop);
        if (isTower) box(g, cx - 2.5, h, cz - 2.5, cx + 2.5, h + 2.6, cz + 2.5, tint);
      },
    });
  };
  const tx = STEP * 1.5, tz = -STEP * 1.5, MH = 12, MS = 22; // hill block
  const ring = (x0: number, z0: number, x1: number, z1: number, y: number, w: number, g: Geo, s: number): void => {
    flat(g, x0, z0, x1, z0 + w, y, s); flat(g, x0, z1 - w, x1, z1, y, s);
    flat(g, x0, z0 + w, x0 + w, z1 - w, y, s); flat(g, x1 - w, z0 + w, x1, z1 - w, y, s);
  };
  for (const rx of roads.slice(0, -1)) for (const rz of roads.slice(0, -1)) {
    const bx0 = rx + hw, bx1 = rx + STEP - hw, bz0 = rz + hw, bz1 = rz + STEP - hw;
    const r = blockRng(rx / STEP, rz / STEP), { rand, rr } = r, walkG = shells.at('walk', rx + STEP / 2, rz + STEP / 2), curbG = shells.at('curb', rx + STEP / 2, rz + STEP / 2);
    const playable = Math.max(Math.abs(bx0), Math.abs(bx1), Math.abs(bz0), Math.abs(bz1)) <= HALF;
    ring(bx0, bz0, bx1, bz1, 0.03, WALK_W, walkG, 3);
    ring(bx0, bz0, bx1, bz1, 0.08, 0.25, curbG, 100);
    wall(curbG, bx0, bz1, bx1, bz1, 0, 0.08, 100, 100); wall(curbG, bx1, bz0, bx0, bz0, 0, 0.08, 100, 100);
    wall(curbG, bx1, bz1, bx1, bz0, 0, 0.08, 100, 100); wall(curbG, bx0, bz0, bx0, bz1, 0, 0.08, 100, 100);
    if (playable) {
      const m = WALK_W / 2;
      walkway(bx0 + m, bz0 + m, bx1 - m, bz0 + m); walkway(bx1 - m, bz0 + m, bx1 - m, bz1 - m);
      walkway(bx1 - m, bz1 - m, bx0 + m, bz1 - m); walkway(bx0 + m, bz1 - m, bx0 + m, bz0 + m);
      for (let s = 8; s < STEP - ROAD_W - 6; s += 26) { // lamps at the curb, arm over the road
        lamps.push({ x: bx0 + s, z: bz0 + 0.5, rot: Math.PI / 2 }, { x: bx0 + s, z: bz1 - 0.5, rot: -Math.PI / 2 });
        lamps.push({ x: bx0 + 0.5, z: bz0 + s, rot: Math.PI }, { x: bx1 - 0.5, z: bz0 + s, rot: 0 });
      }
      for (const s of [18, 44]) { // benches at the back of the sidewalk, facing the road
        if (rand() < 0.6) benches.push({ x: bx0 + s, z: bz0 + 3.6, rot: Math.PI / 2 });
        if (rand() < 0.6) benches.push({ x: bx1 - 3.6, z: bz0 + s, rot: 0 });
      }
    }
    const zx0 = bx0 + WALK_W + 2, zx1 = bx1 - WALK_W - 2, zz0 = bz0 + WALK_W + 2, zz1 = bz1 - WALK_W - 2;
    const isHill = rx < tx && tx < rx + STEP && rz < tz && tz < rz + STEP;
    const own = isHill ? [] : layoutBlock(r, zx0, zz0, zx1, zz1, playable);
    own.forEach((d, k) => build(d, r, () => blockRng(rx / STEP, rz / STEP, 4 + k)));
    const blocked = (x: number, z: number, m: number): boolean => own.some((d) => x > d.x0 - m && x < d.x1 + m && z > d.z0 - m && z < d.z1 + m)
      || (isHill && Math.abs(x - tx) < MS + 2 && Math.abs(z - tz) < MS + 2);
    const nTrees = (own.length || isHill ? 10 : 26) * (playable ? 1 : 0.3);
    for (let k = 0; k < nTrees; k++) {
      const x = rr(zx0 - 1, zx1 + 1), z = rr(zz0 - 1, zz1 + 1);
      if (!blocked(x, z, 4)) plant(r, x, 0, z);
    }
    if (playable) for (let k = 0; k < 14; k++) {
      const x = rr(zx0, zx1), z = rr(zz0, zz1);
      if (!blocked(x, z, 1.4)) bushes.push({ x, z, rot: rand() * 6.3, s: rr(0.7, 1.2), color: leafTint(r) });
    }
  }

  for (const { kind, geo } of shells.all()) mesh(toGeometry(geo), mats[kind], !['asphalt', 'mark', 'walk', 'curb'].includes(kind));

  // --- Avas-style hill with the TV / lookout tower
  const rockG = newGeo(), hillTopG = newGeo(), x0 = tx - MS, x1 = tx + MS, z0 = tz - MS, z1 = tz + MS;
  wall(rockG, x0, z1, x1, z1, 0, MH, 8, 8); wall(rockG, x1, z0, x0, z0, 0, MH, 8, 8);
  wall(rockG, x1, z1, x1, z0, 0, MH, 8, 8); wall(rockG, x0, z0, x0, z1, 0, MH, 8, 8);
  flat(hillTopG, x0, z0, x1, z1, MH, 5);
  mesh(toGeometry(rockG), mats.rock); mesh(toGeometry(hillTopG), mats.grass, false);
  solid(x0, 0, z0, x1, MH, z1);
  const towerG = newGeo(), concrete = new THREE.Color('#dcd8cf'), SH = 2.6;
  box(towerG, tx - SH, MH, tz - SH, tx + SH, MH + 61.6, tz + SH, concrete); // square shaft, exactly the rideable box
  mesh(toGeometry(towerG), mats.shaft);
  solid(tx - SH, MH, tz - SH, tx + SH, MH + 61.6, tz + SH);
  solid(tx - 6, MH + 49, tz - 6, tx + 6, MH + 56, tz + 6, scenery);
  const deck = [[2.5, 47], [6.4, 49.5], [7, 51], [7, 55], [6.2, 56.5], [2.5, 57.5]] as const;
  const mast = [[0.7, 61.6], [0.4, 76], [0.15, 90], [0, 90.2]] as const;
  for (const prof of [deck, mast]) {
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32), p = geo.getAttribute('position'), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      (prof === mast ? new THREE.Color('#c8352b') : y > 50 && y < 56 ? iron : concrete).toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mesh(geo, mats.deck).position.set(tx, MH, tz);
  }
  const hill = blockRng(1, -2, 3);
  for (let k = 0; k < 14; k++) {
    const a = hill.rand() * Math.PI * 2, r = hill.rr(8, MS - 2);
    plant(hill, tx + Math.cos(a) * r, MH, tz + Math.sin(a) * r);
  }
  for (let k = 0; k < 12; k++) plant(hill, hill.rr(x0 - 3, x1 + 3), 0, hill.pick([z0 - 3, z1 + 3]));

  // --- instanced props
  const foliage = [mats.prop, mats.leaf];
  scatter(root, treeGeometry(rng, [
    { x: 0, y: 5.2, z: 0, r: 2.4, cards: 34 }, { x: 1.4, y: 4.7, z: 0.5, r: 1.7, cards: 18 }, { x: -1.2, y: 4.8, z: -0.7, r: 1.8, cards: 18 },
    { x: 0.2, y: 6.8, z: -0.3, r: 1.7, cards: 18 }, { x: -0.4, y: 4.5, z: 1.4, r: 1.5, cards: 14 },
  ], 4.8), foliage, trees);
  scatter(root, treeGeometry(rng, [{ x: 0, y: 5.6, z: 0, r: 1.5, sy: 2.1, cards: 40 }, { x: 0.1, y: 9.4, z: 0, r: 1.15, sy: 2.3, cards: 28 }], 3.5), foliage, poplars);
  scatter(root, treeGeometry(rng, [{ x: 0, y: 0.45, z: 0, r: 0.8, cards: 14 }, { x: 0.7, y: 0.35, z: 0.2, r: 0.6, cards: 10 }], 0), foliage, bushes, LIGHT_CELL);
  const parked = createCars(root, [[carGeometry(false), cars], [carGeometry(true), estates]], mats.car, buildings, HALF + ROAD_W / 2);
  scatter(root, lampGeometry(), mats.prop, lamps, LIGHT_CELL);
  scatter(root, benchGeometry(), mats.prop, benches, LIGHT_CELL);
  scatter(root, signalGeometry(), mats.prop, signals, LIGHT_CELL);

  // Hidden cell by cell beyond their distance, where the shader has faded them out completely.
  const cells = root.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.frustumCulled && o.geometry !== groundGeo).map((m) => {
    const b = new THREE.Box3().setFromObject(m);
    b.min.y = -Infinity; b.max.y = Infinity; // distance along the ground, like the fade
    return { m, box: b, far: m instanceof THREE.InstancedMesh ? detailFar : shellFar };
  });
  // Balconies are too much geometry for the whole map: they exist only around the camera.
  const tiles = byCell(detailed, (d) => d).map((items) => ({ items, box: items.reduce((b, d) => b.union(d.box), new THREE.Box3()), mesh: null as THREE.Mesh | null }));
  /** Shows what is in range, frees far balconies and builds the nearest missing ones. Returns whether it built any. */
  const cull = (): boolean => {
    for (const { m, box: b, far } of cells) m.visible = b.distanceToPoint(sky.camPos) < far.value;
    let next: (typeof tiles)[number] | null = null, nearest = detailFar.value + TILE_AHEAD;
    for (const t of tiles) {
      const d = t.box.distanceToPoint(sky.camPos);
      if (!t.mesh) {
        if (d < nearest) { nearest = d; next = t; }
      } else if (d > detailFar.value + TILE_KEEP) {
        t.mesh.removeFromParent();
        t.mesh.geometry.dispose();
        t.mesh = null;
      } else t.mesh.visible = d < detailFar.value;
    }
    if (!next) return false;
    const g = newGeo();
    for (const d of next.items) d.add(g);
    next.mesh = mesh(toGeometry(g), mats.detail);
    next.mesh.visible = nearest < detailFar.value;
    return true;
  };

  return {
    buildings, half: HALF, spawn, sidewalks, camPos: sky.camPos, cars: parked, scenery,
    setDetail(high) {
      const level = high ? 'high' : 'low';
      detailFar.value = DETAIL_FAR[level];
      shellFar.value = SHELL_FAR[level];
      sky.setFog(SHELL_FAR[level], high);
      while (cull());
      return SHELL_FAR[level];
    },
    update(dt) { sky.update(dt); time.value += dt; cull(); },
    dispose() { sky.dispose(); disposeTree(root); },
  };
}

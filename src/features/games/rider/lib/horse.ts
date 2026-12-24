import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import horseUrl from '../assets/Horse.glb?url';
import type { HorseDef } from '../types';
import { gearTack } from './gear';
import type { GearLevels } from './gear';
import { RINGS, buildArmour, buildBags, clearGear } from './gearMeshes';
import type { RingPoint } from './gearMeshes';

// Everything here is in model space: centimetres, hooves at y = 0, head towards +z, rider's left = +x.
const { clamp, lerp } = THREE.MathUtils;
const PARTS = 5; // 0 keep (hooves, eyes), 1 coat, 2 face, 3 mane, 4 mane highlight

/** Adds object-space fibres to a material so large smooth surfaces do not look like plastic. */
export function grain<M extends THREE.MeshStandardMaterial>(mat: M, scale: THREE.Vector3, amount: number): M {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: scale };
    sh.uniforms.uGrainAmt = { value: amount };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain; uniform vec3 uGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position * uGrain;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGrain; uniform float uGrainAmt;
float gHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grainV = (gNoise(vGrain) + 0.5 * gNoise(vGrain * 2.7) + 0.7 * gNoise(vGrain * 0.12)) / 2.2 - 0.5;
diffuseColor.rgb *= 1.0 + grainV * uGrainAmt;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - grainV * 0.35, 0.05, 1.0);');
  };
  mat.customProgramCacheKey = () => 'rider-grain';
  return mat;
}

/** A round-ended tube through `pts`, as parts to merge. */
export function limb(pts: THREE.Vector3[], r: number): THREE.BufferGeometry[] {
  return [
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, r, 16),
    ...[pts[0]!, pts[pts.length - 1]!].map((p) => new THREE.SphereGeometry(r, 16, 12).translate(p.x, p.y, p.z)),
  ];
}

/** One round of Loop subdivision; `data` holds `n` floats per vertex, all blended with the same stencil. */
function subdivide(data: Float32Array, n: number, index: Uint32Array) {
  const count = data.length / n;
  const edges = new Map<number, { id: number; a: number; b: number; opp: number[] }>();
  const edge = (a: number, b: number, c: number) => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    let e = edges.get(key);
    if (!e) edges.set(key, (e = { id: count + edges.size, a, b, opp: [] }));
    e.opp.push(c);
    return e.id;
  };
  const tris: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!, b = index[t + 1]!, c = index[t + 2]!;
    const ab = edge(a, b, c), bc = edge(b, c, a), ca = edge(c, a, b);
    tris.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const out = new Float32Array((count + edges.size) * n);
  const mix = (to: number, from: number, w: number) => {
    for (let k = 0; k < n; k++) out[to * n + k]! += data[from * n + k]! * w;
  };
  const inner: number[][] = Array.from({ length: count }, () => []);
  const rim: number[][] = Array.from({ length: count }, () => []);
  for (const { id, a, b, opp } of edges.values()) {
    const closed = opp.length === 2;
    for (const v of [a, b]) mix(id, v, closed ? 3 / 8 : 1 / 2);
    if (closed) for (const v of opp) mix(id, v, 1 / 8);
    (closed ? inner : rim)[a]!.push(b);
    (closed ? inner : rim)[b]!.push(a);
  }
  for (let v = 0; v < count; v++) {
    const open = rim[v]!, ring = open.length ? open : inner[v]!;
    const w = open.length ? (open.length === 2 ? 1 / 8 : 0) : ring.length === 3 ? 3 / 16 : 3 / (8 * ring.length);
    mix(v, v, 1 - w * ring.length);
    if (w) for (const o of ring) mix(v, o, w);
  }
  return { data: out, index: new Uint32Array(tris) };
}

/** Welds and smooths the 984-triangle model (morph targets included); returns per-vertex part weights for colouring. */
function smooth(src: THREE.BufferGeometry) {
  const pos = src.getAttribute('position'), col = src.getAttribute('color');
  const morphs = src.morphAttributes.position ?? [];
  const n = 3 + morphs.length * 3 + PARTS;
  const ids = new Map<string, number>(), rows: number[][] = [], shares: number[] = [];
  const remap = Array.from({ length: pos.count }, (_, i) => {
    const key = `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, (id = rows.length));
      rows.push([pos, ...morphs].flatMap((a) => [a.getX(i), a.getY(i), a.getZ(i)]).concat(Array(PARTS).fill(0)));
      shares.push(0);
    }
    const r = col.getX(i), g = col.getY(i);
    const part = r > 0.45 ? 4 : r > 0.3 ? 1 : r > 0.08 && g > 0.03 ? 2 : r > 0.045 && r < 0.08 ? 3 : 0;
    rows[id]![n - PARTS + part]!++;
    shares[id]!++;
    return id;
  });
  rows.forEach((row, i) => { for (let k = n - PARTS; k < n; k++) row[k]! /= shares[i]!; });
  let mesh = { data: new Float32Array(rows.flat()), index: new Uint32Array(Array.from(src.index!.array, (i) => remap[i]!)) };
  for (let i = 0; i < 2; i++) mesh = subdivide(mesh.data, n, mesh.index);

  const count = mesh.data.length / n;
  const slice = (at: number, size: number) => {
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[i * size + k] = mesh.data[i * n + at + k]!;
    return out;
  };
  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(mesh.index, 1));
  const base = slice(0, 3), deltas = morphs.map((_, m) => slice(3 + m * 3, 3));
  const normals = (p: Float32Array) => {
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.deleteAttribute('normal');
    geo.computeVertexNormals();
    return geo.getAttribute('normal').array as Float32Array;
  };
  const deltaNormals = deltas.map((d) => normals(base.map((v, i) => v + d[i]!)));
  const baseNormal = normals(base);
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = deltas.map((d) => new THREE.BufferAttribute(d, 3));
  geo.morphAttributes.normal = deltaNormals.map((d) => new THREE.BufferAttribute(d.map((v, i) => v - baseNormal[i]!), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  return { geo, parts: slice(n - PARTS, PARTS) };
}

/** Flat straps (bridle and reins) sharing one geometry; every line has the same number of points. */
class Straps {
  static readonly N = 25;
  readonly geo = new THREE.BufferGeometry();
  private readonly t = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  constructor(lines: number) {
    const N = Straps.N, idx: number[] = [];
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lines * N * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let l = 0; l < lines; l++) for (let i = 0; i < N - 1; i++) for (let k = 0; k < 4; k++) {
      const a = (l * N + i) * 4 + k, b = (l * N + i) * 4 + ((k + 1) % 4);
      idx.push(a, b, a + 4, b, b + 4, a + 4);
    }
    this.geo.setIndex(idx);
  }
  /** `out(i)` = direction the strap's flat side faces at point i. */
  write(line: number, pts: THREE.Vector3[], out: (i: number) => THREE.Vector3, width: number, thick: number) {
    const attr = this.geo.getAttribute('position');
    pts.forEach((p, i) => {
      const o = out(i);
      this.t.subVectors(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!);
      this.w.crossVectors(this.t, o).normalize().multiplyScalar(width / 2);
      for (let k = 0; k < 4; k++) {
        const side = k === 0 || k === 3 ? -1 : 1, top = k < 2 ? 1 : 0;
        attr.setXYZ((line * Straps.N + i) * 4 + k,
          p.x + this.w.x * side + o.x * thick * top, p.y + this.w.y * side + o.y * thick * top, p.z + this.w.z * side + o.z * thick * top);
      }
    });
    attr.needsUpdate = true;
  }
}

interface SkinPoint { v: [number, number, number]; w: THREE.Vector3; n: THREE.Vector3 }

const HAIRS = 900, HAIR_PTS = 7;

export async function createHorse() {
  const gltf = await new GLTFLoader().loadAsync(horseUrl);
  const root = gltf.scene;
  let found: THREE.Mesh | undefined;
  root.traverse((o) => { if (o instanceof THREE.Mesh) found = o; });
  const clip = gltf.animations[0];
  if (!found || !clip) throw new Error('Horse.glb: no mesh or animation');
  const mesh = found;
  const { geo, parts } = smooth(mesh.geometry);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  mesh.geometry = geo;
  mesh.material = grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), new THREE.Vector3(2.2, 0.5, 0.5), 0.55);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // morph-animated and right under the camera
  const mixer = new THREE.AnimationMixer(root);
  const gallop = mixer.clipAction(clip).play();

  // --- points glued to the skin -------------------------------------------------
  const probe = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  probe.geometry.morphAttributes = {}; // rest pose
  const ray = new THREE.Raycaster();
  const skin = (from: THREE.Vector3, to: THREE.Vector3): SkinPoint | null => {
    ray.set(from, to.clone().sub(from).normalize());
    const hit = ray.intersectObject(probe)[0];
    if (!hit?.face) return null;
    const { a, b, c, normal } = hit.face, at = (i: number) => new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'), i);
    const w = THREE.Triangle.getBarycoord(hit.point, at(a), at(b), at(c), new THREE.Vector3()) ?? new THREE.Vector3(1, 0, 0);
    return { v: [a, b, c], w, n: normal.clone() };
  };
  const _s = new THREE.Vector3();
  const follow = (p: SkinPoint, out: THREE.Vector3) => {
    out.set(0, 0, 0);
    p.v.forEach((i, k) => out.addScaledVector(mesh.getVertexPosition(i, _s), p.w.getComponent(k)));
    return out;
  };

  const atRest = ({ v, w }: SkinPoint) => v.reduce((out, i, k) => out.addScaledVector(_s.fromBufferAttribute(geo.getAttribute('position'), i), w.getComponent(k)), new THREE.Vector3());
  /** Point and climb (radians) of the crest line at a fractional index. */
  const crestAt = (line: THREE.Vector3[], at: number) => line[Math.floor(at)]!.clone().lerp(line[Math.floor(at) + 1]!, at % 1);
  const slopeAt = (line: THREE.Vector3[], at: number) => {
    const a = line[Math.floor(at)]!, b = line[Math.floor(at) + 2]!;
    return Math.atan2(b.y - a.y, b.z - a.z);
  };

  // --- bridle: noseband, browband, headpiece over the poll, cheek straps ----------
  const poll = new THREE.Vector3(-1, 172, 104), nose = new THREE.Vector3(-1, 128, 126);
  const axis = nose.clone().sub(poll).normalize();
  const X = new THREE.Vector3(1, 0, 0), front = new THREE.Vector3().crossVectors(X, axis).normalize();
  if (front.z < 0) front.negate();
  // Cast from inside the head outwards: from outside, the neck would be in the way.
  const arc = (c: THREE.Vector3, zero: THREE.Vector3, from: number, to: number) => Array.from({ length: Straps.N }, (_, i) => {
    const ang = lerp(from, to, i / (Straps.N - 1));
    return skin(c, c.clone().addScaledVector(X, Math.sin(ang)).addScaledVector(zero, Math.cos(ang)));
  });
  const along = (t: number) => poll.clone().lerp(nose, t).addScaledVector(front, -2);
  const cheek = (side: number) => Array.from({ length: Straps.N }, (_, i) => {
    const c = along(lerp(0.12, 0.86, i / (Straps.N - 1)));
    return skin(c, c.clone().addScaledVector(X, side));
  });
  const crown = new THREE.Vector3(0, 0.94, -0.34);
  const bridle = [arc(along(0.62), front, 0, Math.PI * 2), arc(along(0.3), front, -1.6, 1.6), arc(along(0.12), crown, -1.57, 1.57), cheek(1), cheek(-1)]
    .map((line) => line.filter((p): p is SkinPoint => p !== null))
    .filter((line) => line.length === Straps.N);
  const bits = [1, -1].map((side) => skin(along(0.86), along(0.86).addScaledVector(X, side)));

  // --- mane: ribbons rooted along the crest, blown back by speed -------------------
  const crest: SkinPoint[] = [];
  for (let z = 34; z <= 108; z += 6) {
    const p = skin(new THREE.Vector3(-0.8, 230, z), new THREE.Vector3(-0.8, 0, z));
    if (p) crest.push(p);
  }
  // Rings around the neck for the armour, from the withers up; `at` is their place along the crest.
  const crestRest = crest.map((s) => atRest(s));
  const neck = Array.from({ length: RINGS }, (_, i) => {
    const at = lerp(0.3, crest.length - 2.6, i / (RINGS - 1)), top = crestAt(crestRest, at), slope = slopeAt(crestRest, at);
    const up = new THREE.Vector3(0, Math.cos(slope), -Math.sin(slope));
    const ring = arc(top.clone().addScaledVector(up, -11), up, -1.9, 1.9).flatMap((s): RingPoint[] => (s ? [{ p: atRest(s), n: s.n }] : []));
    return { at, top, slope, ring };
  }).filter(({ ring }) => ring.length === Straps.N);
  probe.geometry.dispose();
  probe.material.dispose();
  const crestNow = crest.map(() => new THREE.Vector3());
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hairs = Array.from({ length: HAIRS }, (_, i) => ({
    at: ((i + rnd()) / HAIRS) * (crest.length - 1.001),
    side: rnd() < 0.72 ? -1 : 1, // mostly falls to the rider's right
    x: (rnd() - 0.5) * 4.5, len: 15 + rnd() * 13, out: 4 + rnd() * 5, phase: rnd() * 6.3, width: 0.35 + rnd() * 0.55, tint: 0.7 + rnd() * 0.6,
  }));
  const maneGeo = new THREE.BufferGeometry();
  const hairVerts = HAIRS * HAIR_PTS * 2;
  const manePos = new THREE.BufferAttribute(new Float32Array(hairVerts * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const maneCol = new THREE.BufferAttribute(new Float32Array(hairVerts * 3), 3);
  const maneNor = new Float32Array(hairVerts * 3), maneIdx: number[] = [];
  hairs.forEach((h, i) => {
    for (let j = 0; j < HAIR_PTS; j++) {
      const u = j / (HAIR_PTS - 1), v = (i * HAIR_PTS + j) * 2;
      _s.set(h.side * (0.5 + u), 0.8 - 0.4 * u, Math.sin(h.phase) * 0.3).normalize();
      _s.toArray(maneNor, v * 3);
      _s.toArray(maneNor, v * 3 + 3);
      if (j < HAIR_PTS - 1) maneIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  });
  maneGeo.setAttribute('position', manePos);
  maneGeo.setAttribute('normal', new THREE.BufferAttribute(maneNor, 3));
  maneGeo.setAttribute('color', maneCol);
  maneGeo.setIndex(maneIdx);
  const mane = new THREE.Mesh(maneGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  // Lit by the baked normals from both sides: DoubleSide would flip them on back faces.
  mane.material.side = THREE.DoubleSide;
  mane.material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  mane.frustumCulled = false;
  mane.castShadow = mane.receiveShadow = true;
  root.add(mane);

  // --- leather: bridle + two reins + the slack between the hands ---------------------
  const straps = new Straps(bridle.length + 3);
  const leather = grain(new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), new THREE.Vector3(3, 3, 3), 0.5);
  const tack = new THREE.Mesh(straps.geo, leather);
  tack.frustumCulled = false;
  tack.receiveShadow = true;
  root.add(tack);
  const steel = new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.3 });
  const bitGeo = new THREE.TorusGeometry(3.2, 0.45, 8, 24).rotateY(Math.PI / 2);
  const bitRings = bits.map(() => {
    const m = new THREE.Mesh(bitGeo, steel);
    m.receiveShadow = true;
    root.add(m);
    return m;
  });

  const saddle = buildSaddle();
  root.add(saddle.group);

  // --- recolouring -------------------------------------------------------------------
  const coat = new THREE.Color(), hair = new THREE.Color(), tmp = new THREE.Color();
  const KEEP = new THREE.Color(0.045, 0.028, 0.02);
  let bags: THREE.Mesh | null = null, plates: THREE.Mesh[] = [];
  function setLook(def: HorseDef, gear: GearLevels) {
    const look = gearTack(def.id, gear);
    leather.color.set(look.bridle);
    saddle.leather.color.set(look.saddle);
    saddle.pad.color.set(look.cloth);
    steel.color.set(look.metal);
    clearGear(bags ? [bags, ...plates] : plates);
    bags = buildBags(gear);
    if (bags) saddle.group.add(bags);
    plates = buildArmour(gear, neck.map(({ ring }) => ring));
    if (plates.length) root.add(...plates);
    // The mane grows only where no plate covers the crest.
    const covered = plates.length ? neck[plates.length]!.at : 0, free = hairs.findIndex((h) => h.at >= covered);
    maneGeo.setDrawRange(free * (HAIR_PTS - 1) * 6, Infinity);
    coat.set(def.color);
    hair.set(def.mane);
    const table = [KEEP, coat, coat.clone().multiplyScalar(0.45), hair, hair.clone().lerp(coat, 0.35)];
    const colors = geo.getAttribute('color');
    for (let i = 0; i < colors.count; i++) {
      tmp.setRGB(0, 0, 0);
      table.forEach((c, k) => {
        const w = parts[i * PARTS + k]!;
        tmp.r += c.r * w; tmp.g += c.g * w; tmp.b += c.b * w;
      });
      colors.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    colors.needsUpdate = true;
    hairs.forEach((h, i) => {
      for (let j = 0; j < HAIR_PTS * 2; j++) {
        const u = Math.floor(j / 2) / (HAIR_PTS - 1); // darker at the root, sun-bleached tips
        tmp.copy(hair).lerp(coat, 0.18 * u).multiplyScalar(h.tint * (0.65 + 0.6 * u));
        maneCol.setXYZ(i * HAIR_PTS * 2 + j, tmp.r, tmp.g, tmp.b);
      }
    });
    maneCol.needsUpdate = true;
  }

  // --- per frame -----------------------------------------------------------------------
  let time = 0;
  const line = Array.from({ length: Straps.N }, () => new THREE.Vector3());
  const curve = new THREE.QuadraticBezierCurve3(), flat = new THREE.Vector3(), root0 = new THREE.Vector3();
  const grips = [new THREE.Vector3(), new THREE.Vector3()];
  const back = mesh.geometry.getAttribute('position');
  let seat = 0;
  for (let i = 0; i < back.count; i++) {
    if (Math.abs(back.getX(i)) < 3 && back.getY(i) > 125 && Math.abs(back.getZ(i) + 12) < Math.abs(back.getZ(seat) + 12)) seat = i;
  }
  const seatRest = back.getY(seat);

  /** Advances the stride; returns its phase in radians. */
  function animate(dt: number, v: number, riding: boolean) {
    time += dt;
    gallop.timeScale = riding ? (v < 0.3 ? 0 : (1.1 + v * 0.075) * clip!.duration) : 0.5;
    gallop.setEffectiveWeight(clamp(v / 2, 0, 1));
    mixer.update(dt);
    saddle.group.position.y = mesh.getVertexPosition(seat, _s).y - seatRest;
    return (gallop.time / clip!.duration) * Math.PI * 2;
  }

  /** Mane, bridle and reins; call after `root` has its final world matrix. `hands` = world grip points, rider's left first. */
  function dress(v: number, hands: [THREE.Vector3, THREE.Vector3]) {
    crest.forEach((p, i) => follow(p, crestNow[i]!));
    plates.forEach((plate, i) => {
      const { at, top, slope, ring } = neck[i]!;
      plate.position.copy(ring[(Straps.N - 1) / 2]!.p).sub(top).add(crestAt(crestNow, at));
      plate.rotation.x = slope - slopeAt(crestNow, at);
    });
    const wind = clamp(v / 22, 0, 1);
    hairs.forEach((h, i) => {
      const k = Math.floor(h.at);
      root0.lerpVectors(crestNow[k]!, crestNow[k + 1]!, h.at - k);
      const flutter = Math.sin(time * (5 + wind * 9) + h.phase + h.at) * (0.6 + wind * 2.6);
      for (let j = 0; j < HAIR_PTS; j++) {
        const u = j / (HAIR_PTS - 1), at = (i * HAIR_PTS + j) * 2, w = (h.width * (1 - u * 0.85)) / 2;
        const x = root0.x + h.x * (1 - u) + h.side * (h.out * Math.sqrt(u) + 3 * u - 2.2 * (1 - u)) + flutter * u * 0.5;
        const y = root0.y + 0.2 + 7 * u * (1 - u) + (3.5 * wind * u) - h.len * u * u * (1 - 0.62 * wind) + flutter * u * u;
        const z = root0.z - u * h.len * (0.15 + 0.85 * wind);
        manePos.setXYZ(at, x, y, z - w);
        manePos.setXYZ(at + 1, x, y + w * wind, z + w);
      }
    });
    manePos.needsUpdate = true;

    bridle.forEach((pts, l) => {
      pts.forEach((p, i) => follow(p, line[i]!));
      straps.write(l, line, (i) => pts[i]!.n, 2.4, 0.7);
    });
    hands.forEach((h, i) => {
      root.worldToLocal(grips[i]!.copy(h));
      const bit = bits[i], ringMesh = bitRings[i]!, side = i ? -1 : 1;
      if (bit) follow(bit, ringMesh.position).addScaledVector(X, side * 1.2);
      curve.v0.copy(grips[i]!);
      curve.v2.copy(ringMesh.position);
      curve.v1.lerpVectors(curve.v0, curve.v2, 0.5).add(_s.set(side * 7, -13, 0)); // clear of the neck, sagging
      line.forEach((p, j) => curve.getPoint(j / (Straps.N - 1), p));
      straps.write(bridle.length + i, line, () => flat.set(side * 0.8, 0.6, 0), 1.8, 0.5);
    });
    curve.v0.copy(grips[0]!);
    curve.v2.copy(grips[1]!);
    curve.v1.lerpVectors(curve.v0, curve.v2, 0.5).add(_s.set(0, -16, 4));
    line.forEach((p, j) => curve.getPoint(j / (Straps.N - 1), p));
    straps.write(bridle.length + 2, line, () => flat.set(0, 0.5, -0.85), 1.8, 0.5);
    straps.geo.computeVertexNormals();
  }

  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.removeFromParent();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    });
  }

  return { root, setLook, animate, dress, dispose };
}

/** English saddle on a quilted pad, plus the rider's thighs and boots. */
function buildSaddle() {
  const leather = grain(new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), new THREE.Vector3(3, 3, 3), 0.5);
  const group = new THREE.Group();
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  // A sheet draped over the barrel: u runs front to back, v from one flank over the back to the other.
  const drape = (z0: number, z1: number, spread: number, lift: (u: number, v: number) => number) => {
    const geo = new THREE.PlaneGeometry(1, 1, 40, 24), p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getY(i) + 0.5, v = p.getX(i) * 2, a = v * spread;
      const h = lift(u, v), z = lerp(z0, z1, u);
      p.setXYZ(i, Math.sin(a) * (28.5 + h), 110 + Math.cos(a) * (29 + clamp((z + 5) / 30, 0, 1) * 9 + h), z);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const pad = grain(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), new THREE.Vector3(4, 4, 4), 0.35);
  put(drape(-54, 26, 1.75, (u, v) => 2.4 + 0.5 * Math.abs(Math.sin(u * 28) * Math.sin(v * 16))), pad);
  put(drape(-46, 18, 1.45, (u, v) => {
    const crown = Math.exp(-((v * 2.2) ** 2)); // the tree: pommel in front, cantle behind, dipped seat between
    return 4.2 + crown * (2 + 9 * Math.exp(-(((u - 0.93) * 7) ** 2)) + 8 * Math.exp(-(((u - 0.06) * 6) ** 2)));
  }), leather);

  const breeches = grain(new THREE.MeshStandardMaterial({ color: 0xd9d0bd, roughness: 0.9 }), new THREE.Vector3(3, 3, 3), 0.25);
  const boot = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.35 });
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const legs: THREE.BufferGeometry[] = [], boots: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    legs.push(...limb([v(s * 12, 149, -46), v(s * 25, 147, -18), v(s * 36, 131, 5), v(s * 38, 112, 4)], 8));
    boots.push(...limb([v(s * 38, 118, 5), v(s * 39, 95, -2), v(s * 39, 68, -8)], 6.8), ...limb([v(s * 39, 66, -10), v(s * 40, 64, 0), v(s * 41, 63, 13)], 4.6));
  }
  for (const [parts, mat] of [[legs, breeches], [boots, boot]] as const) {
    put(mergeGeometries(parts), mat);
    parts.forEach((g) => g.dispose());
  }
  return { group, pad, leather };
}

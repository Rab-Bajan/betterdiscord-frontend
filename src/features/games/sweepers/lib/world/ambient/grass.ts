// Fűcsomók a kamera körül (high/ultra): egyetlen InstancedMesh, rögzített rácson, így járás közben nem ugrál.
// Csak a füves kerületekben és a városhatáron kívül nő; út, járda, sín és épület alatt sosem.
import * as THREE from 'three';
import { AssetCache } from '../../engine/AssetCache';
import { PartsBuilder, rng, uploadInstances } from '../geometryKit';
import { GRID_RADIUS, districtAt, hexDistance, worldToHex } from '../hexGrid';
import { MASK_HALF_EXTENT as HALF } from '../cleanMask';
import { WORLD_UNIFORMS } from '../materials';
import type { WorldLayout } from '../../../worldTypes';

export const GRASS_RADIUS_M = 19;
export const GRASS_STEP_M = 0.42;
const REFILL_MOVE_M = 2;
/** Every grid point inside the radius (the disc's area over a cell's), with room for the rim. */
export const MAX_TUFTS = Math.ceil((Math.PI * (GRASS_RADIUS_M + GRASS_STEP_M) ** 2) / GRASS_STEP_M ** 2);
/** Districts with a green ground colour (cityLayers DISTRICT_GROUND): Avas and the hillside. */
const GRASS_DISTRICTS: ReadonlySet<number> = new Set([1, 5]);
const SIZE = HALF * 2;

function tuftGeometry(): THREE.BufferGeometry {
  return AssetCache.get().geometry('life.grass', () => {
    const b = new PartsBuilder();
    const r = rng(0.77);
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2;
      const h = 0.08 + r() * 0.12;
      const blade = new THREE.BufferGeometry();
      blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.011, 0, 0, 0.011, 0, 0, 0.01, h, 0.03 + r() * 0.06], 3));
      blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); // lit like the ground it stands on
      b.add(blade, [0x5d7a35, 0x708a3d, 0x4c6a2c, 0x8b8f4a][i % 4]!, { x: Math.cos(a) * r() * 0.16, z: Math.sin(a) * r() * 0.16, ry: a });
    }
    return b.build();
  });
}

function grassMaterial(): THREE.Material {
  return AssetCache.get().material('life.grass', () => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = WORLD_UNIFORMS.uTime;
      shader.uniforms.uSnowCover = WORLD_UNIFORMS.uSnowCover;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vTip;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vTip = clamp(position.y * 6.0, 0.0, 1.0);
transformed.x += position.y * 0.22 * sin(uTime * 2.1 + instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.4);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnowCover;\nvarying float vTip;')
        .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.45, 1.1, vTip), vec3(0.7, 0.73, 0.78), uSnowCover * 0.8);`)
        // both faces of a blade take the ground's upward normal
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    material.customProgramCacheKey = () => 'sweepers:life.grass';
    return material;
  });
}

/** 1 m raster of where grass may grow (0 none, 1 mown inside the city, 2 tall outside it): green ground without a road, sidewalk, rail, mud / grease patch or building on it. */
export function grassMask(layout: WorldLayout): Uint8Array {
  const mask = new Uint8Array(SIZE * SIZE);
  for (let iz = 0; iz < SIZE; iz++) {
    for (let ix = 0; ix < SIZE; ix++) {
      const x = ix + 0.5 - HALF;
      const z = iz + 0.5 - HALF;
      const outside = hexDistance(worldToHex(x, z), { q: 0, r: 0 }) > GRID_RADIUS;
      if (outside || GRASS_DISTRICTS.has(districtAt(x, z))) mask[iz * SIZE + ix] = outside ? 2 : 1;
    }
  }
  const clear = (x: number, z: number): void => {
    const ix = Math.floor(x + HALF);
    const iz = Math.floor(z + HALF);
    if (ix >= 0 && iz >= 0 && ix < SIZE && iz < SIZE) mask[iz * SIZE + ix] = 0;
  };
  for (const road of layout.roads) {
    const half = road.width / 2 + 0.8; // 0.8: a raster cell's half diagonal, so no blade pokes through the kerb
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!;
      const [bx, bz] = road.points[i]!;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const fx = (bx - ax) / len;
      const fz = (bz - az) / len;
      for (let s = -half; s <= len + half; s += 0.5) for (let o = -half; o <= half; o += 0.5) clear(ax + fx * s - fz * o, az + fz * s + fx * o);
    }
  }
  for (const s of layout.surfaces) for (let dx = -s.r; dx <= s.r; dx += 0.5) for (let dz = -s.r; dz <= s.r; dz += 0.5) if (Math.hypot(dx, dz) <= s.r) clear(s.x + dx, s.z + dz);
  for (const b of layout.buildings) {
    const c = Math.cos(b.rotY);
    const s = Math.sin(b.rotY);
    for (let lx = -b.w / 2 - 0.5; lx <= b.w / 2 + 0.5; lx += 0.5) for (let lz = -b.d / 2 - 0.5; lz <= b.d / 2 + 0.5; lz += 0.5) clear(b.x + lx * c + lz * s, b.z - lx * s + lz * c);
  }
  return mask;
}

const fract = (v: number): number => v - Math.floor(v);

export class Grass {
  readonly mesh = new THREE.InstancedMesh(tuftGeometry(), grassMaterial(), MAX_TUFTS);
  readonly #mask: Uint8Array;
  readonly #ground: (x: number, z: number) => number;
  readonly #last = new THREE.Vector2(Infinity, 0);

  constructor(layout: WorldLayout, ground: (x: number, z: number) => number) {
    this.#mask = grassMask(layout);
    this.#ground = ground;
    this.mesh.name = 'life.grass';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Refills the disc around the camera once it moved `REFILL_MOVE_M`. */
  update(camX: number, camZ: number): void {
    if (Math.hypot(camX - this.#last.x, camZ - this.#last.y) < REFILL_MOVE_M) return;
    this.#last.set(camX, camZ);
    const arr = this.mesh.instanceMatrix.array;
    let n = 0;
    const g0x = Math.ceil((camX - GRASS_RADIUS_M) / GRASS_STEP_M);
    const g0z = Math.ceil((camZ - GRASS_RADIUS_M) / GRASS_STEP_M);
    const cells = Math.floor((2 * GRASS_RADIUS_M) / GRASS_STEP_M);
    for (let gz = g0z; gz <= g0z + cells; gz++) {
      for (let gx = g0x; gx <= g0x + cells; gx++) {
        const dist = Math.hypot(gx * GRASS_STEP_M - camX, gz * GRASS_STEP_M - camZ);
        if (dist > GRASS_RADIUS_M || n >= MAX_TUFTS) continue;
        const h = fract(Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453);
        const x = (gx + fract(h * 91.7) - 0.5) * GRASS_STEP_M;
        const z = (gz + fract(h * 57.3) - 0.5) * GRASS_STEP_M;
        const ix = Math.floor(x + HALF);
        const iz = Math.floor(z + HALF);
        if (ix < 0 || iz < 0 || ix >= SIZE || iz >= SIZE || this.#mask[iz * SIZE + ix] === 0) continue;
        // thin patches, and the rim shrinks away so tufts never pop in
        const patch = 0.5 + 0.5 * Math.sin(x * 0.31 + 1.7) * Math.sin(z * 0.27);
        const s = (0.55 + 0.75 * h) * (0.45 + 0.75 * patch) * Math.min(1, (GRASS_RADIUS_M - dist) / 5);
        if (s < 0.12) continue;
        // inside the playable city the lawn is mown: tall blades would hide cans and copper
        const sy = this.#mask[iz * SIZE + ix] === 2 ? s : s * 0.25;
        const a = h * 40;
        const c = Math.cos(a) * s;
        const sn = Math.sin(a) * s;
        const o = n * 16;
        arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -sn; arr[o + 3] = 0;
        arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
        arr[o + 8] = sn; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0;
        arr[o + 12] = x; arr[o + 13] = this.#ground(x, z) - 0.01; arr[o + 14] = z; arr[o + 15] = 1;
        n += 1;
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    uploadInstances(this.mesh, n);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}

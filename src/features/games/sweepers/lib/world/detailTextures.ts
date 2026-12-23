// Procedurális részlet-textúrák a high/ultra minőséghez (letöltés nélkül, betöltéskor egyszer generálva):
// 1) PBR-réteg tömb (DataArrayTexture): tégla, betonpanel, aszfalt, rozsda, horganyzott lemez – R albedó-szorzó,
//    G érdesség-szorzó (0,5 = ×1), B magasság (a shader deriváltas bumppal csinál belőle normált);
// 2) matrica-atlasz (DataTexture, sRGB, alfa): fehér folt (minden nem-matrica alkatrész ide mutat), levélcsokor
//    az alfa-tesztelt lombkártyákhoz és kitalált rendszámtáblák (nem valódi formátum, nincs márkajel).
import * as THREE from 'three';
import { AssetCache } from '../engine/AssetCache';
import { sessionQuality } from '../engine/quality';

/** Texture layers, in array order. The pbr attribute's z carries `wear + LAYER_CODE` in detail builds. */
export const DETAIL_LAYERS = ['brick', 'concrete', 'asphalt', 'rust', 'galvanised', 'gravel', 'grass'] as const;
export type DetailLayer = (typeof DETAIL_LAYERS)[number];
/** Code written into floor(pbr.z): 0 = untextured, layer index + 1 otherwise. */
export const layerCode = (layer: DetailLayer): number => DETAIL_LAYERS.indexOf(layer) + 1;
/** Metres one repeat of each layer covers (shader divides world coordinates by it). */
export const LAYER_TILE_M: Readonly<Record<DetailLayer, number>> = { brick: 1, concrete: 2, asphalt: 1.5, rust: 1.2, galvanised: 0.6, gravel: 1.6, grass: 1.3 };
/** Relief depth of each layer's height channel, metres. */
export const LAYER_DEPTH_M: Readonly<Record<DetailLayer, number>> = { brick: 0.012, concrete: 0.004, asphalt: 0.006, rust: 0.004, galvanised: 0.0015, gravel: 0.012, grass: 0.02 };

const fract = (x: number): number => x - Math.floor(x);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Integer lattice hash 0..1 (wrapped by the caller for tiling). */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Tileable value noise: `p` lattice cells across the unit square. */
function vnoise(u: number, v: number, p: number, seed: number): number {
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (n: number): number => ((n % p) + p) % p;
  const a = hash2(w(xi), w(yi), seed);
  const b = hash2(w(xi + 1), w(yi), seed);
  const c = hash2(w(xi), w(yi + 1), seed);
  const d = hash2(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(u: number, v: number, p: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u, v, p << o, seed + o);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}
/** Tileable cell noise: distance to the nearest feature point and that cell's hash. */
function cells(u: number, v: number, n: number, seed: number): [number, number] {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (((xi + dx) % n) + n) % n;
      const cy = (((yi + dy) % n) + n) % n;
      const px = xi + dx + hash2(cx, cy, seed);
      const py = yi + dy + hash2(cx, cy, seed + 1);
      const d = Math.hypot(px - x, py - y);
      if (d < best) {
        best = d;
        id = hash2(cx, cy, seed + 2);
      }
    }
  }
  return [best, id];
}

/** [albedo multiplier/2, roughness multiplier/2, height] of one texel, all 0..1. */
function texel(layer: DetailLayer, u: number, v: number): [number, number, number] {
  switch (layer) {
    case 'brick': {
      // running bond, 4 bricks (25 cm) per metre, 13 courses, 1 cm mortar joints
      const row = Math.floor(v * 13);
      const bx = u * 4 + (row % 2) * 0.5;
      const col = ((Math.floor(bx) % 4) + 4) % 4;
      const fu = fract(bx);
      const fv = fract(v * 13);
      const joint = Math.max(1 - smooth(0.02, 0.05, Math.min(fu, 1 - fu)), 1 - smooth(0.06, 0.14, Math.min(fv, 1 - fv)));
      const tone = 0.82 + 0.3 * hash2(col, row, 11) + 0.12 * (fbm(u, v, 16, 3, 3) - 0.5);
      const chip = vnoise(u, v, 96, 5) > 0.82 ? 0.85 : 1;
      const albedo = joint * 1.35 + (1 - joint) * tone * chip;
      return [albedo / 2, (0.9 + 0.1 * joint) / 2 + 0.03, (1 - joint) * (0.85 + 0.15 * vnoise(u, v, 64, 7))];
    }
    case 'concrete': {
      // mottled prefab concrete with air pores and faint vertical weathering streaks
      const mottle = fbm(u, v, 6, 21, 4);
      const pore = vnoise(u, v, 160, 23) < 0.08 ? 1 : 0;
      const streak = smooth(0.55, 0.85, fbm(u, v * 0.125 + 0.3, 24, 25, 2));
      const albedo = (0.86 + 0.28 * mottle) * (1 - 0.12 * streak) * (1 - 0.35 * pore);
      return [albedo / 2, (0.95 + 0.1 * (mottle - 0.5)) / 2, 0.6 + 0.25 * (vnoise(u, v, 48, 27) - 0.5) - 0.5 * pore];
    }
    case 'asphalt': {
      // dark binder with light and dark aggregate stones
      const [d, id] = cells(u, v, 96, 31);
      const stone = 1 - smooth(0.28, 0.42, d);
      const tint = id > 0.7 ? 1.5 : id < 0.25 ? 0.75 : 1.1;
      const albedo = (0.9 + 0.2 * fbm(u, v, 8, 33, 3)) * (1 - stone + stone * tint);
      return [albedo / 2, (1 - 0.15 * stone) / 2, 0.35 + 0.5 * stone * (0.6 + 0.4 * id)];
    }
    case 'rust': {
      // flaking scale over pitted steel
      const scale = fbm(u, v, 10, 41, 4);
      const pit = vnoise(u, v, 128, 43) < 0.1 ? 1 : 0;
      const flake = smooth(0.5, 0.56, fbm(u, v, 20, 45, 3));
      const albedo = (0.8 + 0.4 * scale) * (1 - 0.25 * pit) * (1 + 0.15 * flake);
      return [albedo / 2, (1 + 0.1 * flake) / 2, 0.5 + 0.3 * flake - 0.4 * pit + 0.1 * (scale - 0.5)];
    }
    case 'galvanised': {
      // hot-dip zinc spangle: crystals of slightly different brightness and gloss
      const [d, id] = cells(u, v, 22, 51);
      const albedo = 0.9 + 0.2 * id - 0.05 * smooth(0.3, 0.9, d);
      return [albedo / 2, (0.8 + 0.45 * hash2(Math.floor(id * 1e6), 0, 53)) / 2, 0.5 + 0.2 * id];
    }
    case 'gravel': {
      // trodden earth with pebbles of mixed size
      const [d, id] = cells(u, v, 40, 71);
      const size = 0.12 + 0.3 * hash2(Math.floor(id * 1e6), 1, 73);
      const pebble = id > 0.45 ? 1 - smooth(size * 0.7, size, d) : 0;
      const soil = 0.72 + 0.45 * fbm(u, v, 12, 75, 4);
      const albedo = soil * (1 - pebble) + pebble * (0.85 + 0.6 * hash2(Math.floor(id * 1e6), 2, 73));
      return [albedo / 2, (1 - 0.12 * pebble) / 2, 0.3 + 0.2 * soil + 0.4 * pebble * (1 - d / size)];
    }
    case 'grass': {
      // clumped blades: bright tips over dark gaps
      const [d, id] = cells(u, v, 44, 81);
      const blade = 1 - smooth(0.05, 0.6, d);
      const albedo = (0.5 + 0.75 * blade) * (0.8 + 0.4 * id) * (0.8 + 0.4 * fbm(u, v, 8, 83, 3));
      return [albedo / 2, 0.5, 0.2 + 0.7 * blade];
    }
  }
}

/** RGBA8 pixels of every layer (size × size each, layers stacked), the height already in B. */
export function detailLayerData(size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4 * DETAIL_LAYERS.length);
  DETAIL_LAYERS.forEach((layer, l) => {
    const base = l * size * size * 4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [r, g, b] = texel(layer, (x + 0.5) / size, (y + 0.5) / size);
        const i = base + (y * size + x) * 4;
        data[i] = Math.round(Math.min(1, Math.max(0, r)) * 255);
        data[i + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
        data[i + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
        data[i + 3] = 255;
      }
    }
  });
  return data;
}

/**
 * Layer size: 256² on high, 512² on ultra (the 4096 sun-shadow tier). Generation runs on the main thread at
 * load (≈ 0.5 s / 2 s in V8), so it stays well under the plan's 2048² / 4096² ceilings; ≤ 7 MB with mips.
 */
export const detailLayerSize = (): number => (sessionQuality().sunShadow >= 4096 ? 512 : 256);

/** The layer array: mipmapped, anisotropic, repeating (linear data, not colour). */
export function detailLayerTexture(size: number): THREE.DataArrayTexture {
  return AssetCache.get().texture(`tex.detail.layers.${size}`, () => {
    const tex = new THREE.DataArrayTexture(detailLayerData(size), size, size, DETAIL_LAYERS.length);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8; // three clamps it to the GPU maximum
    tex.needsUpdate = true;
    return tex;
  }) as THREE.DataArrayTexture;
}

// ---------------------------------------------------------------- decal atlas

export const ATLAS_SIZE = 512;
/** UV rectangles [u0, v0, u1, v1] of the atlas regions. */
export const ATLAS = {
  white: [0, 0.875, 0.125, 1],
  leaves: [0.5, 0.5, 1, 1],
  plate: (i: number): readonly [number, number, number, number] => [0, i * 0.0625, 0.5, (i + 1) * 0.0625]
} as const;
/** Where every untextured part samples (the middle of the white block). */
export const WHITE_UV: readonly [number, number] = [0.0625, 0.9375];
/** Fictional plate texts ("SW-nn": no real Hungarian plate has this shape). */
export const PLATE_TEXTS = ['SW-01', 'SW-02', 'SW-07', 'SW-12'] as const;

/** 5×7 glyphs, rows top to bottom, bit 4 = leftmost column. */
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  '-': [0, 0, 0, 0b11111, 0, 0, 0],
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000]
};

/** RGBA8 sRGB pixels of the decal atlas (row 0 = v 0). */
export function decalAtlasData(): Uint8Array<ArrayBuffer> {
  const n = ATLAS_SIZE;
  const data = new Uint8Array(n * n * 4);
  const put = (x: number, y: number, r: number, g: number, b: number, a = 255): void => {
    const i = (y * n + x) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  };
  // default: white, opaque (the white block and any unused area)
  for (let i = 0; i < n * n; i++) put(i % n, Math.floor(i / n), 255, 255, 255);
  // leaf cluster: ellipse leaves around twigs, transparent between them
  const [lu0, lv0] = ATLAS.leaves;
  const x0 = Math.round(lu0 * n);
  const y0 = Math.round(lv0 * n);
  const side = n / 2;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) put(x0 + x, y0 + y, 92, 122, 58, 0);
  const leaves: [number, number, number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const a = hash2(i, 1, 61) * Math.PI * 2;
    const r = Math.sqrt(hash2(i, 2, 61)) * 0.4;
    leaves.push([0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, a + (hash2(i, 3, 61) - 0.5) * 1.2, 0.7 + 0.5 * hash2(i, 4, 61)]);
  }
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side;
      const v = (y + 0.5) / side;
      // twigs: thin lines from the centre to each leaf
      for (const [lx, ly, rot, s] of leaves) {
        const dx = u - lx;
        const dy = v - ly;
        const c = Math.cos(rot);
        const sn = Math.sin(rot);
        const along = dx * c + dy * sn;
        const across = -dx * sn + dy * c;
        const len = 0.085 * s;
        const wid = 0.04 * s;
        const e = (along / len) ** 2 + (across / (wid * (1 - 0.35 * along / len))) ** 2;
        if (e <= 1) {
          const vein = Math.abs(across) < 0.003 ? 0.82 : 1;
          const shade = (0.78 + 0.3 * (1 - e) + 0.12 * hash2(Math.round(lx * 1000), 9, 63)) * vein;
          put(x0 + x, y0 + y, Math.min(255, 86 * shade), Math.min(255, 134 * shade), Math.min(255, 52 * shade));
        }
      }
      const tdx = u - 0.5;
      const tdy = v - 0.5;
      for (const [lx, ly] of leaves) {
        const len = Math.hypot(lx - 0.5, ly - 0.5);
        if (len < 1e-3) continue;
        const t = (tdx * (lx - 0.5) + tdy * (ly - 0.5)) / (len * len);
        if (t < 0 || t > 1) continue;
        const dist = Math.abs(tdx * (ly - 0.5) - tdy * (lx - 0.5)) / len;
        if (dist < 0.004) put(x0 + x, y0 + y, 74, 58, 40);
      }
    }
  }
  // plates: white field, black border and 5×7 text, 256 × 32 px each
  PLATE_TEXTS.forEach((text, p) => {
    const [, pv0] = ATLAS.plate(p);
    const py = Math.round(pv0 * n);
    const w = n / 2;
    const h = n / 16;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const border = x < 3 || y < 3 || x >= w - 3 || y >= h - 3;
        put(x, py + y, border ? 20 : 238, border ? 20 : 238, border ? 20 : 232);
      }
    }
    const scale = 3;
    const startX = Math.round((w - text.length * 6 * scale) / 2);
    [...text].forEach((ch, k) => {
      const rows = GLYPHS[ch] ?? [];
      rows.forEach((bits, r) => {
        for (let c = 0; c < 5; c++) {
          if (!(bits & (1 << (4 - c)))) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              // glyph row 0 is the top: DataTexture row 0 is the bottom
              put(startX + (k * 6 + c) * scale + sx, py + h - 6 - (r * scale + sy), 18, 18, 18);
            }
          }
        }
      });
    });
  });
  return data;
}

export function decalAtlasTexture(): THREE.DataTexture {
  return AssetCache.get().texture('tex.detail.atlas', () => {
    const tex = new THREE.DataTexture(decalAtlasData(), ATLAS_SIZE, ATLAS_SIZE, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }) as THREE.DataTexture;
}

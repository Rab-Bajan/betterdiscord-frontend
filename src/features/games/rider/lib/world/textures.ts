// Procedural canvas textures.
import * as THREE from 'three';
import type { Rng } from './rng';

export const FLOOR_H = 2.8, BAY_W = 3, TILE_BAYS = 4, TILE_FLOORS = 4;
/** Width in metres of the ground-floor atlas; upper row = shops, lower row = residential entrances. */
export const GROUND_W = 24;

type Ctx = CanvasRenderingContext2D;
type Pane = readonly [x: number, y: number, w: number, h: number];

const gray = (v: number): string => `rgb(${v},${v},${v})`;
/** Roughness lives in green, metalness in blue, so one canvas serves both maps. */
const surface = (rough: number, metal = 0): string => `rgb(0,${rough},${metal})`;
const GLASS = surface(16, 185);

function makeCanvas(w: number, h: number): { cv: HTMLCanvasElement; c: Ctx } {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('2D canvas is not available');
  return { cv, c };
}

function tex(cv: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Per-pixel grain plus soft, wrap-safe blotches. */
function grain({ rand, rr }: Rng, c: Ctx, amount: number, blotches = 0, alpha = 0.06): void {
  const { width: w, height: h } = c.canvas;
  for (let i = 0; i < blotches; i++) {
    const x = rand() * w, y = rand() * h, r = rr(w * 0.02, w * 0.15), rgb = rand() < 0.5 ? '0,0,0' : '255,255,255';
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
    }
  }
  if (!amount) return;
  const img = c.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i]! += n; d[i + 1]! += n; d[i + 2]! += n;
  }
  c.putImageData(img, 0, 0);
}

/** Tangent-space normal map from the red channel of a height canvas. Each pane gets its own tiny tilt, so reflections break up. */
function normalMap(src: HTMLCanvasElement, strength: number, rng?: Rng, panes: readonly Pane[] = []): THREE.CanvasTexture {
  const { width: w, height: h } = src;
  const s = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const { cv, c } = makeCanvas(w, h), img = c.createImageData(w, h), d = img.data;
  const H = (x: number, y: number): number => s[(((y + h) % h) * w + ((x + w) % w)) * 4]! / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // canvas y runs down while texture v runs up (flipY), hence +dy for green
    const nx = -(H(x + 1, y) - H(x - 1, y)) * strength, ny = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  if (rng) for (const [x, y, pw, ph] of panes) {
    c.fillStyle = `rgb(${128 + rng.rr(-5, 5)},${128 + rng.rr(-5, 5)},255)`;
    c.fillRect(x, y, pw, ph);
  }
  return tex(cv, false);
}

/** Colour, surface and height canvases painted together. */
function facadeKit(rng: Rng, W: number, H: number) {
  const { rand, rr, pick } = rng;
  const col = makeCanvas(W, H), sur = makeCanvas(W, H), hei = makeCanvas(W, H), c = col.c, panes: Pane[] = [];
  const rect = (x: number, y: number, w: number, h: number, color: string, rough: number, height: number): void => {
    c.fillStyle = color; c.fillRect(x, y, w, h);
    sur.c.fillStyle = surface(rough); sur.c.fillRect(x, y, w, h);
    hei.c.fillStyle = gray(height); hei.c.fillRect(x, y, w, h);
  };
  const glass = (x: number, y: number, w: number, h: number, inside = '#1c242c'): void => {
    rect(x, y, w, h, inside, 16, 95);
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(178,198,214,0.9)'); g.addColorStop(0.45, 'rgba(134,158,178,0.75)'); g.addColorStop(1, 'rgba(104,124,142,0.55)');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    sur.c.fillStyle = GLASS; sur.c.fillRect(x, y, w, h);
  };
  const frame = (x: number, y: number, w: number, h: number, color: string, mullion: boolean, t = 7): void => {
    for (const [ctx, style] of [[c, color], [sur.c, surface(110)], [hei.c, gray(125)]] as const) {
      ctx.strokeStyle = style; ctx.lineWidth = t; ctx.strokeRect(x + t / 2, y + t / 2, w - t, h - t);
    }
    if (mullion) {
      rect(x + w / 2 - 3, y, 6, h, color, 110, 125);
      panes.push([x + t, y + t, w / 2 - t - 4, h - 2 * t], [x + w / 2 + 4, y + t, w / 2 - t - 4, h - 2 * t]);
    } else panes.push([x + t, y + t, w - 2 * t, h - 2 * t]);
  };
  const win = (x: number, y: number, w: number, h: number, frameColor: string): void => {
    rect(x - 5, y - 5, w + 10, h + 10, '#5e5b55', 240, 70); // reveal shadow
    glass(x, y, w, h);
    const s = rand();
    let shutter = 0;
    if (s >= 0.3 && s < 0.8) { // curtains behind the glass
      c.fillStyle = pick(['rgba(240,235,220,0.55)', 'rgba(215,200,175,0.5)', 'rgba(250,250,245,0.65)', 'rgba(180,190,170,0.5)']);
      const cw = w * rr(0.12, 0.35);
      c.fillRect(x + 4, y + 4, cw, h - 8); c.fillRect(x + w - cw - 4, y + 4, cw, h - 8);
      if (rand() < 0.4) { c.fillStyle = 'rgba(245,245,240,0.35)'; c.fillRect(x + 4, y + 4, w - 8, h - 8); }
    }
    frame(x, y, w, h, frameColor, true);
    if (s < 0.3) { // roller shutter, partly down
      shutter = h * rr(0.15, 1);
      rect(x, y, w, shutter, pick(['#cbbf9f', '#d9d6cc', '#a68b62', '#e6e2d8']), 170, 110);
      for (let yy = y + 3; yy < y + shutter; yy += 6) { c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x, yy, w, 1.5); }
    }
    rect(x - 9, y + h + 2, w + 18, 7, '#e2dfd8', 150, 185); // sill
    const g = c.createLinearGradient(0, y + h + 9, 0, y + h + 90); // rain stain under the sill
    g.addColorStop(0, 'rgba(55,50,40,0.16)'); g.addColorStop(1, 'rgba(55,50,40,0)');
    c.fillStyle = g; c.fillRect(x + w * 0.1, y + h + 9, w * 0.8, 81);
  };
  const finish = (strength: number): THREE.MeshStandardMaterialParameters => {
    grain(rng, c, 12); grain(rng, hei.c, 10);
    const orm = tex(sur.cv, false);
    return { map: tex(col.cv), roughnessMap: orm, metalnessMap: orm, normalMap: normalMap(hei.cv, strength, rng, panes), roughness: 1, metalness: 1 };
  };
  return { c, rect, glass, frame, win, finish };
}

/** TILE_BAYS x TILE_FLOORS facade tile. 0 = slab with loggias, 1 = tower with spandrel bands, 2 = insulated and repainted slab. */
export function facadeTextures(rng: Rng, variant: 0 | 1 | 2): THREE.MeshStandardMaterialParameters {
  const { rand, rr, pick } = rng, W = 1024, H = 1024, bw = W / TILE_BAYS, fh = H / TILE_FLOORS;
  const { c, rect, glass, frame, win, finish } = facadeKit(rng, W, H);
  rect(0, 0, W, H, ['#d3cdc1', '#c9c5bd', '#ebe7dc'][variant]!, 228, 150);
  if (variant === 2) {
    for (const b of [0, 3]) rect(b * bw + (b ? 0 : bw * 0.72), 0, bw * 0.28, H, '#c9b48f', 232, 156);
  } else {
    for (let f = 0; f < TILE_FLOORS; f++) for (let b = 0; b < TILE_BAYS; b++) {
      c.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rr(0, 0.05)})`;
      c.fillRect(b * bw, f * fh, bw, fh);
    }
    if (variant === 1) for (let f = 0; f < TILE_FLOORS; f++) rect(0, f * fh + fh * 0.66, W, fh * 0.3, '#aaa397', 238, 165);
    // panel joints (drawn at 0 and at W/H so they wrap seamlessly)
    for (let f = 0; f <= TILE_FLOORS; f++) rect(0, f * fh - 2, W, 4, '#8b867c', 250, 60);
    for (let b = 0; b <= TILE_BAYS; b += variant === 0 ? 1 : 2) rect(b * bw - 2, 0, 4, H, '#8b867c', 250, 60);
  }

  const loggia = (x: number, y: number, w: number, hh: number): void => {
    const top = y + 16, bot = y + hh - 2;
    rect(x + 8, top, w - 16, bot - top, '#6a655d', 240, 40);
    glass(x + 22, top + 26, w * 0.28, bot - top - 26); glass(x + w * 0.45, top + 26, w * 0.4, (bot - top) * 0.45);
    frame(x + 22, top + 26, w * 0.28, bot - top - 26, '#c9c6bf', false, 5); frame(x + w * 0.45, top + 26, w * 0.4, (bot - top) * 0.45, '#c9c6bf', false, 5);
    const ao = c.createLinearGradient(0, top, 0, top + 90);
    ao.addColorStop(0, 'rgba(0,0,0,0.6)'); ao.addColorStop(1, 'rgba(0,0,0,0.15)');
    c.fillStyle = ao; c.fillRect(x + 8, top, w - 16, bot - top);
    if (rand() < 0.35) for (let i = 0; i < 5; i++) { // laundry line
      rect(x + 30 + i * 36, top + 40, rr(14, 26), rr(20, 40), pick(['#e8e8e8', '#c24a3a', '#3a5f9a', '#e8d27a', '#77a36b']), 230, 60);
    }
    const ph = hh * 0.4;
    if (rand() < 0.2) { // glazed-in loggia
      glass(x + 10, top + 4, w - 20, bot - top - ph - 4);
      frame(x + 10, top + 4, w - 20, bot - top - ph - 4, '#eeeeea', true);
    }
    rect(x + 8, bot - ph, w - 16, ph, '#b9b1a2', 215, 150);
    rect(x + 8, bot - ph, w - 16, 5, '#e0ddd5', 180, 165);
  };

  for (let f = 0; f < TILE_FLOORS; f++) {
    const fy = H - (f + 1) * fh;
    for (let b = 0; b < TILE_BAYS; b++) {
      const bx = b * bw, frameColor = variant === 2 || rand() < 0.72 ? '#eeeeea' : '#5c4232';
      if (variant === 1) win(bx + bw * 0.12, fy + fh * 0.14, bw * 0.76, fh * 0.48, frameColor);
      else if (b === 1 || b === 2) loggia(bx, fy, bw, fh);
      else win(bx + bw * 0.25, fy + fh * 0.17, bw * 0.5, fh * 0.52, frameColor);
    }
  }
  if (variant !== 2) for (let i = 0; i < 14; i++) { // long weathering streaks
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(60,55,45,0)'); g.addColorStop(rr(0.2, 0.8), 'rgba(60,55,45,0.07)'); g.addColorStop(1, 'rgba(60,55,45,0)');
    c.fillStyle = g; c.fillRect(rr(0, W), 0, rr(4, 18), H);
  }
  return finish(3);
}

const SHOPS = [
  ['PÉKSÉG', '#a8551e'], ['VIRÁG', '#2f7a3d'], ['ABC', '#b3202a'], ['KÖNYVEK', '#27406e'], ['CUKRÁSZDA', '#b0487a'], ['OPTIKA', '#1f6f78'],
] as const;

/** Ground floors, GROUND_W wide: six 4 m shops above, eight 3 m residential bays (doors in bays 2 and 6) below. */
export function groundFloorTextures(rng: Rng): THREE.MeshStandardMaterialParameters {
  const { rr, pick } = rng, W = 2048, H = 512, row = H / 2, m = W / GROUND_W;
  const { c, rect, glass, frame, win, finish } = facadeKit(rng, W, H);
  rect(0, 0, W, H, '#cfc9bd', 228, 150);
  SHOPS.forEach(([name, color], i) => {
    const x = i * 4 * m, w = 4 * m;
    rect(x, 0, w, row, '#8d877c', 230, 140);
    rect(x + 6, 6, w - 12, 46, color, 130, 185);
    c.fillStyle = '#fbf7ec'; c.font = 'bold 34px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(name, x + w / 2, 31, w - 40);
    const door = x + w - 1.15 * m, gw = w - 1.4 * m, gy = 62, gh = row - gy - 38;
    glass(x + 14, gy, gw, gh, '#3a3126');
    for (const sy of [gy + gh * 0.55, gy + gh - 6]) { // lit shelves with goods
      c.fillStyle = 'rgba(255,226,170,0.28)'; c.fillRect(x + 18, sy - 46, gw - 8, 46);
      for (let gx = x + 22; gx < x + gw - 6; gx += rr(12, 22)) { const s = rr(10, 32); c.fillStyle = pick(['#d8b06a', '#c9483a', '#e9e2cf', '#5f8f4a', '#4a6fa5', '#e0a93a']); c.fillRect(gx, sy - s, 10, s); }
    }
    frame(x + 14, gy, gw, gh, '#e6e3db', true);
    glass(door, gy, 0.9 * m, row - gy - 6, '#2b2620');
    frame(door, gy, 0.9 * m, row - gy - 6, '#e6e3db', false);
    rect(door + 0.7 * m, gy + 86, 5, 34, '#c9ccce', 70, 200);
  });
  for (let b = 0; b < 8; b++) {
    const x = b * 3 * m, w = 3 * m;
    if (b % 4 === 2) {
      rect(x + w * 0.12, row + 26, w * 0.76, row - 26, '#77716a', 235, 90);
      glass(x + w * 0.2, row + 40, w * 0.6, row - 44, '#26221e');
      frame(x + w * 0.2, row + 40, w * 0.6, row - 44, '#7a3b26', true, 9);
      rect(x + w * 0.9, row + 110, 14, 34, '#b9bdc0', 90, 180); // intercom
    } else win(x + w * 0.25, row + 50, w * 0.5, row * 0.42, '#eeeeea');
  }
  for (let x = 0; x < W; x += 3 * m) if (Math.round(x / (3 * m)) % 4 !== 2) rect(x, H - 38, 3 * m, 38, '#86807a', 240, 175); // plinth
  return finish(3);
}

/** Big windowless gable panels (6 m x 2.8 m tile), also used for attic bands. */
export function gableTextures(rng: Rng): THREE.MeshStandardMaterialParameters {
  const { rr } = rng, W = 512, H = 256, { cv: col, c } = makeCanvas(W, H), { cv: hei, c: h } = makeCanvas(W, H);
  c.fillStyle = '#cdc7bb'; c.fillRect(0, 0, W, H);
  h.fillStyle = gray(150); h.fillRect(0, 0, W, H);
  for (let i = 0; i < 2; i++) { c.fillStyle = `rgba(0,0,0,${rr(0, 0.05)})`; c.fillRect(i * W / 2, 0, W / 2, H); }
  c.fillStyle = '#8b867c'; h.fillStyle = gray(60);
  for (const x of [0, W / 2, W]) { c.fillRect(x - 2, 0, 4, H); h.fillRect(x - 2, 0, 4, H); }
  for (const y of [0, H]) { c.fillRect(0, y - 2, W, 4); h.fillRect(0, y - 2, W, 4); }
  grain(rng, c, 16, 20, 0.05); grain(rng, h, 14);
  for (let i = 0; i < 10; i++) {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(60,55,45,0.1)'); g.addColorStop(1, 'rgba(60,55,45,0)');
    c.fillStyle = g; c.fillRect(rr(0, W), 0, rr(3, 12), H);
  }
  return { map: tex(col), normalMap: normalMap(hei, 2.5) };
}

export type NoiseKind = 'roof' | 'concrete' | 'asphalt' | 'sidewalk' | 'grass' | 'rock';
interface NoiseDef { base: string; amount: number; blotches: number; alpha: number; bump: number; draw?: (c: Ctx, s: number, rng: Rng) => void }

const NOISE: Record<NoiseKind, NoiseDef> = {
  roof: {
    base: '#5d5a55', amount: 30, blotches: 30, alpha: 0.08, bump: 2,
    draw(c, s) { for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(25,24,22,0.5)'; c.fillRect(0, i * s / 8, s, 3); } }, // bitumen sheet seams
  },
  concrete: { base: '#e4e2dc', amount: 18, blotches: 25, alpha: 0.05, bump: 1 },
  asphalt: {
    base: '#55534f', amount: 34, blotches: 40, alpha: 0.07, bump: 1.5,
    draw(c, s, { rand, rr }) {
      for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(200,200,200,${rr(0.1, 0.4)})`; c.fillRect(rand() * s, rand() * s, 1.5, 1.5); }
      c.strokeStyle = 'rgba(20,20,20,0.35)'; c.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) { // cracks
        let x = rand() * s, y = rand() * s;
        c.beginPath(); c.moveTo(x, y);
        for (let k = 0; k < 8; k++) { x += rr(-14, 14); y += rr(-14, 14); c.lineTo(x, y); }
        c.stroke();
      }
    },
  },
  sidewalk: { // 0.5 m concrete slabs, 3 m tile
    base: '#aaa69d', amount: 16, blotches: 10, alpha: 0.05, bump: 2,
    draw(c, s, { rand, rr }) {
      const n = 6, p = s / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        c.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rr(0, 0.08)})`; c.fillRect(i * p, j * p, p, p);
      }
      c.fillStyle = '#77746d';
      for (let i = 0; i <= n; i++) { c.fillRect(i * p - 1.5, 0, 3, s); c.fillRect(0, i * p - 1.5, s, 3); }
    },
  },
  grass: {
    base: '#5a7532', amount: 18, blotches: 30, alpha: 0.08, bump: 1.2,
    draw(c, s, { rand, rr, pick }) {
      for (let i = 0; i < 26000; i++) {
        const x = rand() * s, y = rand() * s, a = rr(-0.5, 0.5), l = rr(3, 8);
        c.strokeStyle = pick(['#6f8d3c', '#4c6a28', '#83a04a', '#3f5a22', '#94a85a', '#a49a5a']); c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); c.stroke();
      }
    },
  },
  rock: {
    base: '#a29b8e', amount: 40, blotches: 60, alpha: 0.12, bump: 3,
    draw(c, s, { rand, rr }) {
      c.strokeStyle = 'rgba(60,55,50,0.5)'; c.lineWidth = 2;
      for (let i = 0; i < 40; i++) { const x = rand() * s, y = rand() * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + rr(-40, 40), y + rr(5, 40)); c.stroke(); }
    },
  },
};

export function noiseTextures(rng: Rng, kind: NoiseKind): THREE.MeshStandardMaterialParameters {
  const { base, amount, blotches, alpha, bump, draw } = NOISE[kind], { cv, c } = makeCanvas(512, 512);
  c.fillStyle = base; c.fillRect(0, 0, 512, 512);
  draw?.(c, 512, rng);
  grain(rng, c, amount, blotches, alpha);
  return { map: tex(cv), normalMap: normalMap(cv, bump) };
}

/** A twig cluster. The colour map is opaque leaf green everywhere, so mipmaps do not bleed a dark fringe into the cut-out. */
export function leafTextures({ rand, rr, pick }: Rng): THREE.MeshStandardMaterialParameters {
  const S = 256, col = makeCanvas(S, S), alpha = makeCanvas(S, S);
  col.c.fillStyle = '#4d6e2a'; col.c.fillRect(0, 0, S, S);
  alpha.c.fillStyle = '#000'; alpha.c.fillRect(0, 0, S, S);
  alpha.c.fillStyle = '#fff';
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * S * 0.44, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rx = rr(7, 13), ry = rr(3, 5.5), rot = rand() * Math.PI;
    col.c.fillStyle = pick(['#6b9a3a', '#3b5a20', '#86b04e', '#557c2e', '#9ac163']);
    for (const c of [col.c, alpha.c]) { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fill(); }
  }
  return { map: tex(col.cv), alphaMap: tex(alpha.cv, false) };
}

/** Equirectangular sky with a rough skyline: lights the scene and is what the windows and cars reflect. */
export function envCanvas({ rand, rr, pick }: Rng, sun: Readonly<THREE.Vector3>): HTMLCanvasElement {
  const W = 1024, H = 512, { cv, c } = makeCanvas(W, H);
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#4a86cf'); g.addColorStop(0.45, '#bcd3e6'); g.addColorStop(0.5, '#d6e3ec');
  g.addColorStop(0.53, '#8c8f84'); g.addColorStop(1, '#4f5444');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.ellipse(rand() * W, rr(H * 0.1, H * 0.42), rr(20, 80), rr(8, 22), 0, 0, Math.PI * 2); c.fill();
  }
  for (let x = 0; x < W; x += rr(10, 50)) {
    const w = rr(18, 60), h = rr(8, 52);
    c.fillStyle = pick(['#a39d92', '#8f8b84', '#b7b0a2', '#7d8a72', '#6d7f5c']); c.fillRect(x, H / 2 - h, w, h + 12);
    c.fillStyle = 'rgba(50,60,70,0.5)';
    for (let y = H / 2 - h + 4; y < H / 2; y += 7) c.fillRect(x + 3, y, w - 6, 3);
  }
  const sx = (Math.atan2(sun.z, sun.x) / (2 * Math.PI) + 0.5) * W, sy = (0.5 - Math.asin(sun.y) / Math.PI) * H, r = 112;
  const sg = c.createRadialGradient(sx, sy, 0, sx, sy, r);
  sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(1, 'rgba(255,250,235,0)');
  c.fillStyle = sg; c.fillRect(sx - r, sy - r, 2 * r, 2 * r);
  return cv;
}

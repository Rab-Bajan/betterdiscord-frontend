// Utcabútorok a layoutból (csak kliens, ütköző nélkül): utcanévtáblák valódi miskolci nevekkel (OSM),
// buszmegálló-oszlop menetrenddel, közlekedési táblák, oszlopok (pollerek), útburkolati jelek (szaggatott
// felezővonal, zebra), villamos-felsővezeték oszlopokkal, és a piaci kirakatok éjjel izzó sávja.
// Három rajzolás: egy csúcsszínezett háló (lit), egy feliratos tábla-háló (atlasz), egy izzó háló.
import * as THREE from 'three';
import { AssetCache } from '../../engine/AssetCache';
import { PartsBuilder, hashId, type PbrPreset } from '../geometryKit';
import { districtAt } from '../hexGrid';
import type { WorldLayout } from '../../../worldTypes';
import { STREET_NAMES } from './streetNames';

type Ground = (x: number, z: number) => number;

const POLE = 0x6b7078;
const MARK = 0xe6e4da;
const BOLLARD = 0x2d3033;
const BAND = 0xf2f2ee;
const MAST = 0x4c5a50;
const WIRE = 0x2a2a2a;
const SHOP = 0xffc46b;
const PBR_OF = new Map<number, PbrPreset>([[POLE, 'galvanised'], [MARK, 'concrete'], [BOLLARD, 'paint'], [BAND, 'paint'], [MAST, 'paint'], [WIRE, 'copper']]);

/** Road surface lift of `cityLayers` (road 0.04): markings sit just above it. */
const MARK_Y = 0.055;

// sign atlas: 1024², names in 256×64 slots (4 × 12), icons in 128² slots on the row at y = 768
const ATLAS = 1024;
const NAME_W = 256;
const NAME_H = 64;
const ICON = 128;
const ICON_Y = 768;
export const ICONS = { bus: 0, giveWay: 1, stop: 2, limit30: 3, crossing: 4, noParking: 5, timetable: 6, back: 7 } as const;
type Icon = (typeof ICONS)[keyof typeof ICONS];

/** Flat name index of `STREET_NAMES[district][i]`. */
const NAME_SLOTS: readonly number[] = STREET_NAMES.reduce<number[]>((acc, list, d) => [...acc, (acc[d] ?? 0) + list.length], [0]);
const nameSlot = (district: number, i: number): number => (NAME_SLOTS[district] ?? 0) + i;

function drawIcon(g: CanvasRenderingContext2D, icon: Icon): void {
  const x = icon * ICON;
  const c = { x: x + ICON / 2, y: ICON_Y + ICON / 2 };
  const disc = (r: number, fill: string): void => {
    g.beginPath();
    g.arc(c.x, c.y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (icon === ICONS.bus) {
    g.fillStyle = '#f5f5f0';
    g.fillRect(x + 8, ICON_Y + 8, ICON - 16, ICON - 16);
    g.fillStyle = '#1f6b3a';
    g.fillRect(x + 16, ICON_Y + 16, ICON - 32, ICON - 32);
    g.fillStyle = '#ffffff';
    g.font = 'bold 72px sans-serif';
    g.fillText('H', c.x, c.y + 4);
  } else if (icon === ICONS.giveWay) {
    g.beginPath();
    g.moveTo(x + 8, ICON_Y + 14);
    g.lineTo(x + ICON - 8, ICON_Y + 14);
    g.lineTo(c.x, ICON_Y + ICON - 8);
    g.closePath();
    g.fillStyle = '#c8102e';
    g.fill();
    g.beginPath();
    g.moveTo(x + 28, ICON_Y + 26);
    g.lineTo(x + ICON - 28, ICON_Y + 26);
    g.lineTo(c.x, ICON_Y + ICON - 34);
    g.closePath();
    g.fillStyle = '#ffffff';
    g.fill();
  } else if (icon === ICONS.stop) {
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      g.lineTo(c.x + Math.cos(a) * 58, c.y + Math.sin(a) * 58);
    }
    g.closePath();
    g.fillStyle = '#c8102e';
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 34px sans-serif';
    g.fillText('STOP', c.x, c.y + 2);
  } else if (icon === ICONS.limit30 || icon === ICONS.noParking) {
    disc(58, '#c8102e');
    disc(44, icon === ICONS.limit30 ? '#ffffff' : '#1d4f9c');
    if (icon === ICONS.limit30) {
      g.fillStyle = '#111111';
      g.font = 'bold 52px sans-serif';
      g.fillText('30', c.x, c.y + 3);
    } else {
      g.strokeStyle = '#c8102e';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(c.x - 32, c.y - 32);
      g.lineTo(c.x + 32, c.y + 32);
      g.stroke();
    }
  } else if (icon === ICONS.crossing) {
    g.fillStyle = '#1d4f9c';
    g.fillRect(x + 8, ICON_Y + 8, ICON - 16, ICON - 16);
    g.beginPath();
    g.moveTo(c.x, ICON_Y + 20);
    g.lineTo(x + ICON - 20, ICON_Y + ICON - 22);
    g.lineTo(x + 20, ICON_Y + ICON - 22);
    g.closePath();
    g.fillStyle = '#ffffff';
    g.fill();
    g.fillStyle = '#111111';
    g.fillRect(c.x - 5, c.y - 6, 10, 30);
    disc(8, '#111111');
    g.beginPath();
    g.arc(c.x, c.y - 16, 8, 0, Math.PI * 2);
    g.fill();
  } else if (icon === ICONS.timetable) {
    g.fillStyle = '#fbfbf6';
    g.fillRect(x + 10, ICON_Y + 4, ICON - 20, ICON - 8);
    g.fillStyle = '#1f6b3a';
    g.fillRect(x + 10, ICON_Y + 4, ICON - 20, 18);
    g.fillStyle = '#555555';
    for (let row = 0; row < 9; row++) g.fillRect(x + 18, ICON_Y + 30 + row * 10, row % 3 === 2 ? 50 : 88, 4);
  } else {
    g.fillStyle = '#8a8f96';
    g.fillRect(x, ICON_Y, ICON, ICON);
  }
}

function atlasTexture(): THREE.Texture {
  const canvas = typeof document === 'undefined' ? null : (document.createElement('canvas') as HTMLCanvasElement | null);
  const g = canvas?.getContext('2d') ?? null;
  if (!canvas || !g) {
    // no canvas (node tests): a grey 1×1 stand-in, same draws
    const tex = new THREE.DataTexture(new Uint8Array([140, 145, 150, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  g.fillStyle = '#8a8f96';
  g.fillRect(0, 0, ATLAS, ATLAS);
  STREET_NAMES.flat().forEach((name, i) => {
    const x = (i % 4) * NAME_W;
    const y = Math.floor(i / 4) * NAME_H;
    g.fillStyle = '#ffffff';
    g.fillRect(x, y, NAME_W, NAME_H);
    g.fillStyle = '#1b3f8b';
    g.fillRect(x + 4, y + 4, NAME_W - 8, NAME_H - 8);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 34;
    g.font = `bold ${size}px sans-serif`;
    while (size > 14 && g.measureText(name).width > NAME_W - 24) g.font = `bold ${(size -= 2)}px sans-serif`;
    g.fillText(name, x + NAME_W / 2, y + NAME_H / 2 + 2);
  });
  for (const icon of Object.values(ICONS)) drawIcon(g, icon);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function signMaterial(): THREE.Material {
  return AssetCache.get().material('life.signs', () => new THREE.MeshStandardMaterial({ map: AssetCache.get().texture('life.signs.atlas', atlasTexture), roughness: 0.6, metalness: 0.1 }));
}

/** Two-sided plates: each a quad facing `n` (horizontal) and its mirror, uv into the atlas. */
class Plates {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];

  /** Plate centred at (x, y, z), its face normal along (nx, nz), size w × h, atlas rect in pixels; `back` = rect of the reverse. */
  add(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, rect: readonly [number, number, number, number], back = rect): void {
    for (const [s, r] of [[1, rect], [-1, back]] as const) {
      // right vector as seen from the face: (nz, -nx) for the front, mirrored for the back
      const rx = s * nz;
      const rz = s * -nx;
      const ox = x + s * nx * 0.006;
      const oz = z + s * nz * 0.006;
      const [px, py, pw, ph] = r;
      const u0 = px / ATLAS;
      const u1 = (px + pw) / ATLAS;
      const v0 = 1 - (py + ph) / ATLAS;
      const v1 = 1 - py / ATLAS;
      const corner = (a: number, b: number, u: number, v: number): void => {
        this.pos.push(ox + rx * a * w / 2, y + b * h / 2, oz + rz * a * w / 2);
        this.nor.push(s * nx, 0, s * nz);
        this.uv.push(u, v);
      };
      corner(-1, -1, u0, v0);
      corner(1, -1, u1, v0);
      corner(1, 1, u1, v1);
      corner(-1, -1, u0, v0);
      corner(1, 1, u1, v1);
      corner(-1, 1, u0, v1);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

const iconRect = (icon: Icon): readonly [number, number, number, number] => [icon * ICON + 2, ICON_Y + 2, ICON - 4, ICON - 4];
const nameRect = (slot: number): readonly [number, number, number, number] => [(slot % 4) * NAME_W, Math.floor(slot / 4) * NAME_H, NAME_W, NAME_H];

export interface Dressing {
  readonly props: THREE.BufferGeometry;
  readonly signs: THREE.BufferGeometry;
  readonly glow: THREE.BufferGeometry;
}

/** Street furniture of `layout`, deterministic (built once per load). */
export function buildDressing(layout: WorldLayout, ground: Ground): Dressing {
  const b = new PartsBuilder((c) => PBR_OF.get(c) ?? 'default');
  const plates = new Plates();
  const glow = new PartsBuilder();
  const pole = (x: number, z: number, h: number, r = 0.045): number => {
    const y = ground(x, z);
    b.cyl(r, r, h, POLE, { x, y, z }, 8);
    return y;
  };
  const bollard = (x: number, z: number): void => {
    const y = ground(x, z);
    b.cyl(0.07, 0.08, 0.9, BOLLARD, { x, y, z }, 6);
    b.cyl(0.074, 0.074, 0.1, BAND, { x, y: y + 0.66, z }, 6);
  };
  const flat = (x: number, z: number, w: number, l: number, yaw: number): void => {
    // tilted with the slope, or one end would sink into the road
    const fx = (Math.sin(yaw) * l) / 2;
    const fz = (Math.cos(yaw) * l) / 2;
    const front = ground(x + fx, z + fz);
    const back = ground(x - fx, z - fz);
    b.add(new THREE.BoxGeometry(w, 0.02, l).rotateX(-Math.atan2(front - back, l)), MARK, { x, y: (front + back) / 2 + MARK_Y, z, ry: yaw });
  };

  layout.roads.forEach((road, ri) => {
    if (road.kind !== 'road') return;
    const h = hashId(`road.${ri}`);
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!;
      const [bx, bz] = road.points[i]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 8) continue;
      const fx = (bx - ax) / len;
      const fz = (bz - az) / len;
      const rx = -fz;
      const rz = fx;
      const yaw = Math.atan2(fx, fz);
      const half = road.width / 2;
      // centre line: 3 m dashes, 4.5 m gaps, clear of the junctions
      for (let s = 7; s + 3 <= len - 7; s += 7.5) flat(ax + fx * (s + 1.5), az + fz * (s + 1.5), 0.12, 3, yaw);
      if (len < 30) continue;
      // a zebra 5 m inside each end, bollards and a sign beside it
      for (const end of [0, 1] as const) {
        const d = end === 0 ? 5 : len - 5;
        const cx = ax + fx * d;
        const cz = az + fz * d;
        for (let k = 0.5; k <= road.width - 0.5; k += 1) flat(cx + rx * (k - half), cz + rz * (k - half), 0.5, 3, yaw);
        for (const side of [-1, 1]) for (const along of [-1.1, 1.1]) bollard(cx + rx * side * (half + 0.45) + fx * along, cz + rz * side * (half + 0.45) + fz * along);
        // traffic arriving at this end drives on the right: its sign stands on its right, facing it
        const dir = end === 1 ? 1 : -1;
        const sx = cx - fx * dir * 2.2 + rx * dir * (half + 0.7);
        const sz = cz - fz * dir * 2.2 + rz * dir * (half + 0.7);
        const sy = pole(sx, sz, 2.6);
        const icons = [ICONS.crossing, ICONS.giveWay, ICONS.stop, ICONS.limit30, ICONS.noParking] as const;
        plates.add(sx, sy + 2.3, sz, -fx * dir, -fz * dir, 0.6, 0.6, iconRect(icons[Math.floor(hashId(`sign.${ri}.${end}`) * icons.length)]!), iconRect(ICONS.back));
      }
      // street-name sign at the start corner, parallel to the street, both sides readable
      if (i === 1) {
        const nx = ax + fx * 2.5 + rx * (half + 0.9);
        const nz = az + fz * 2.5 + rz * (half + 0.9);
        const district = districtAt(nx, nz);
        const names = STREET_NAMES[district] ?? STREET_NAMES[0]!;
        const slot = nameSlot(STREET_NAMES[district] ? district : 0, Math.floor(h * names.length));
        const ny = pole(nx, nz, 2.75);
        plates.add(nx, ny + 2.55, nz, rx, rz, 1.1, 0.275, nameRect(slot));
      }
    }
  });

  // bus stops: a pole with the stop sign and a timetable beside every shelter
  for (const s of layout.buildings) {
    if (s.kind !== 'bus_shelter') continue;
    const c = Math.cos(s.rotY);
    const sn = Math.sin(s.rotY);
    const lx = s.w / 2 + 0.7;
    const x = s.x + lx * c;
    const z = s.z - lx * sn;
    const y = pole(x, z, 2.7, 0.05);
    // local x of the shelter is (c, -s): the sign faces along the kerb both ways
    plates.add(x, y + 2.35, z, c, -sn, 0.5, 0.5, iconRect(ICONS.bus));
    plates.add(x, y + 1.45, z, sn, c, 0.32, 0.42, iconRect(ICONS.timetable), iconRect(ICONS.back));
  }

  // tram catenary: masts every 28 m on the right, an arm to the track axis, the contact wire at 5.6 m
  for (const r of layout.roads) {
    if (r.kind !== 'rail') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!;
      const [bx, bz] = r.points[i]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) continue;
      const fx = (bx - ax) / len;
      const fz = (bz - az) / len;
      const yaw = Math.atan2(fx, fz);
      const off = r.width / 2 + 1.6;
      const masts = Math.max(1, Math.round(len / 28));
      for (let k = 0; k <= masts; k++) {
        const d = (k / masts) * len;
        const x = ax + fx * d - fz * off;
        const z = az + fz * d + fx * off;
        const y = ground(x, z);
        b.cyl(0.11, 0.14, 6.5, MAST, { x, y, z }, 8);
        b.box(off + 0.2, 0.08, 0.08, MAST, { x: x + fz * (off / 2), y: y + 6.1, z: z - fx * (off / 2), ry: yaw });
      }
      // short horizontal pieces follow the ground without tilting boxes
      for (let s = 0; s < len; s += 4) {
        const l = Math.min(4, len - s);
        const x = ax + fx * (s + l / 2);
        const z = az + fz * (s + l / 2);
        b.box(0.03, 0.03, l, WIRE, { x, y: ground(x, z) + 5.6, z, ry: yaw });
      }
    }
  }

  // market rows: warm shop-window strips on both long faces (dim by day, glowing at night)
  for (const m of layout.buildings) {
    if (m.kind !== 'market_row') continue;
    const y = ground(m.x, m.z) + Math.min(2.2, m.h * 0.7);
    for (const side of [-1, 1]) {
      const lz = side * (m.d / 2 + 0.03);
      glow.box(m.w * 0.85, 0.28, 0.04, SHOP, { x: m.x + lz * Math.sin(m.rotY), y, z: m.z + lz * Math.cos(m.rotY), ry: m.rotY });
    }
  }
  // an empty builder cannot merge: keep a degenerate stub so the draw plan stays fixed
  glow.box(0.001, 0.001, 0.001, SHOP, { y: -50 });
  b.box(0.001, 0.001, 0.001, POLE, { y: -50 });
  plates.add(0, -50, 0, 1, 0, 0.001, 0.001, iconRect(ICONS.back));
  return { props: b.build(), signs: plates.build(), glow: glow.build() };
}

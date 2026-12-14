// Kerület-ünnep tűzijátéka (141): 12 rakéta 10 mp alatt a kerület legmagasabb háztetőiről (panelházak
// előbb), egyetlen additív Points rétegként – csak futás közben +1 rajzolás.
import * as THREE from 'three';
import { rng } from './geometryKit';
import type { LayoutBuilding } from '../../worldTypes';

export const FIREWORK_DRAW_CALLS = 1;
export const FIREWORKS = { rockets: 12, durationMs: 10_000, everyMs: 600, riseMs: 1200, burstMs: 1600, sparks: 48, riseM: 26, burstM: 9 } as const;
const PER_ROCKET = 1 + FIREWORKS.sparks;
const COLORS = [0xff4d4d, 0xffd24d, 0x4dff88, 0x4dc3ff, 0xc77dff, 0xffffff];

export interface LaunchSite {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Roofs of district `d`: panel10 blocks first, then by height; the hex centres when it has no building. */
export function launchSites(buildings: readonly LayoutBuilding[], fallback: readonly { x: number; z: number }[], d: number, ground: (x: number, z: number) => number, n = 4): LaunchSite[] {
  const own = buildings.filter((b) => b.district === d).sort((a, b) => Number(b.kind === 'panel10') - Number(a.kind === 'panel10') || b.h - a.h);
  if (own.length > 0) return own.slice(0, n).map((b) => ({ x: b.x, y: ground(b.x, b.z) + b.h, z: b.z }));
  return fallback.slice(0, n).map((c) => ({ x: c.x, y: ground(c.x, c.z), z: c.z }));
}

interface Rocket {
  readonly site: LaunchSite;
  readonly at: number;
  readonly color: THREE.Color;
  readonly dirs: Float32Array;
  readonly top: LaunchSite;
  popped: boolean;
}

export class Fireworks {
  readonly root: THREE.Points;
  readonly #pos: THREE.BufferAttribute;
  readonly #col: THREE.BufferAttribute;
  #rockets: Rocket[] = [];
  #until = -Infinity;

  constructor() {
    const n = FIREWORKS.rockets * PER_ROCKET;
    const g = new THREE.BufferGeometry();
    this.#pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.#col = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', this.#pos);
    g.setAttribute('color', this.#col);
    this.root = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.6, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    this.root.name = 'fireworks';
    this.root.frustumCulled = false;
    this.root.visible = false;
  }

  /** Starts a show; a running one is replaced (two clears within 10 s cut the first show short: accepted, the banner and fanfare still play). */
  start(sites: readonly LaunchSite[], now: number, seed = 1): void {
    if (sites.length === 0) return;
    const r = rng(seed);
    this.#rockets = Array.from({ length: FIREWORKS.rockets }, (_, i) => {
      const dirs = new Float32Array(FIREWORKS.sparks * 3);
      for (let k = 0; k < FIREWORKS.sparks; k++) {
        const u = r() * 2 - 1;
        const a = r() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dirs.set([s * Math.cos(a), u, s * Math.sin(a)], k * 3);
      }
      const site = sites[i % sites.length] ?? sites[0] ?? { x: 0, y: 0, z: 0 };
      return { site, top: { x: site.x, y: site.y + FIREWORKS.riseM, z: site.z }, at: now + i * FIREWORKS.everyMs, color: new THREE.Color(COLORS[i % COLORS.length]), dirs, popped: false };
    });
    this.#until = now + FIREWORKS.durationMs;
  }

  get active(): boolean {
    return this.root.visible;
  }

  /** Moves every point; `onPop` fires once per burst (the positional `sfx_firework_pop`). */
  update(now: number, onPop: (at: LaunchSite) => void): void {
    const on = now < this.#until;
    this.root.visible = on;
    if (!on) return;
    const pos = this.#pos.array;
    const col = this.#col.array;
    if (!(pos instanceof Float32Array) || !(col instanceof Float32Array)) return;
    col.fill(0); // additive black = invisible
    this.#rockets.forEach((rk, i) => {
      const base = i * PER_ROCKET;
      const t = now - rk.at;
      if (t < 0) return;
      const { x, y, z } = rk.site;
      if (t < FIREWORKS.riseMs) {
        const k = t / FIREWORKS.riseMs;
        const j = base * 3;
        pos[j] = x;
        pos[j + 1] = y + FIREWORKS.riseM * k * (2 - k);
        pos[j + 2] = z;
        col[j] = 1;
        col[j + 1] = 0.8;
        col[j + 2] = 0.5;
        return;
      }
      const top = rk.top;
      if (!rk.popped) {
        rk.popped = true;
        onPop(top);
      }
      const b = (t - FIREWORKS.riseMs) / FIREWORKS.burstMs;
      if (b >= 1) return;
      const reach = FIREWORKS.burstM * Math.sqrt(b);
      const fade = 1 - b;
      for (let k = 0; k < FIREWORKS.sparks; k++) {
        const j = (base + 1 + k) * 3;
        pos[j] = top.x + (rk.dirs[k * 3] ?? 0) * reach;
        pos[j + 1] = top.y + (rk.dirs[k * 3 + 1] ?? 0) * reach - 4 * b * b;
        pos[j + 2] = top.z + (rk.dirs[k * 3 + 2] ?? 0) * reach;
        col[j] = rk.color.r * fade;
        col[j + 1] = rk.color.g * fade;
        col[j + 2] = rk.color.b * fade;
      }
    });
    this.#pos.needsUpdate = true;
    this.#col.needsUpdate = true;
  }

  dispose(): void {
    this.root.geometry.dispose();
    const m = this.root.material;
    if (!Array.isArray(m)) m.dispose();
    this.root.removeFromParent();
  }
}

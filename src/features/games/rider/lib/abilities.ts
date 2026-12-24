// Super abilities: one per horse, with its timers and numbers. The game applies them, abilityFx.ts draws them.
import type * as THREE from 'three';
import { TOP_SPEED, type Boost } from './boost';

export interface Ability {
  name: string; text: string;
  /** Seconds from one use to the next, on whichever horse. */
  cooldown: number;
  /** How long it lasts; 0 = over at once, Infinity = until `stop()`. */
  seconds: number;
  color: string;
}

export const ABILITIES: Readonly<Record<string, Ability>> = {
  szinva: { name: 'Villámvágta', text: '1,2 másodpercre kilő előre.', cooldown: 12, seconds: 1.2, color: '#9fe8ff' },
  avas: { name: 'Toronyugrás', text: '75 méter magasra ugrik.', cooldown: 40, seconds: 0, color: '#c9a6ff' },
  tapolca: { name: 'Teli tank', text: 'Azonnal feltölti a nitrót.', cooldown: 45, seconds: 0, color: '#ff8a2a' },
  diosgyor: { name: 'Lökéshullám', text: '18 méteren belül mindent ellök.', cooldown: 25, seconds: 0, color: '#ffd75e' },
  lillafured: { name: 'Lassított idő', text: '5 másodpercre lelassul körülötted a város.', cooldown: 40, seconds: 5, color: '#7fd4ff' },
  bukk: { name: 'Megállíthatatlan roham', text: '6 másodperc végsebesség, dupla hatótávval.', cooldown: 40, seconds: 6, color: '#ff6a3d' },
  hamor: { name: 'Földrengés', text: 'Nagyot dobbant: 12 méteren belül az autók is a levegőbe repülnek.', cooldown: 25, seconds: Infinity, color: '#ff9d4d' },
  szentlelek: { name: 'Aranyeső', text: '10 másodpercig minden találat dupla Ft.', cooldown: 60, seconds: 10, color: '#ffe14d' },
  garadna: { name: 'Tűzcsóva', text: '8 másodpercig lángoló nyomot húz, ami eltalálja, amihez hozzáér.', cooldown: 45, seconds: 8, color: '#ff5a1f' },
};

export const DASH_SPEED = 45; // m/s, Szinva
export const TOWER_JUMP = 57.5; // m/s up, 75 m high
export const STOMP_HOP = 9, STOMP_DIVE = 50; // m/s: up from a surface, down when already in the air
export const CHARGE_REACH = 2;
const SLOW = 0.35;

/** Everything within `radius` is pushed away at `push` m/s and up at `lift`, for `pay` on a pedestrian. */
export interface Blast { radius: number; push: number; lift: number; pay: number }
export const SHOCKWAVE: Blast = { radius: 18, push: 14, lift: 4, pay: 200 };
export const STOMP: Blast = { radius: 12, push: 8, lift: 15, pay: 300 };

export function createAbilities() {
  let left = 0, wait = 0, total = 1; // seconds
  const abilities = {
    /** Horse whose ability is in effect. */
    active: null as string | null,
    /** 1 right after a use, 0 when ready again. */
    get cooldown(): number { return wait / total; },
    /** Speed of time for everyone but the rider. */
    get worldTime(): number { return abilities.active === 'lillafured' ? SLOW : 1; },
    /** False while it is cooling down. */
    use(horseId: string): boolean {
      const ability = ABILITIES[horseId];
      if (!ability || wait > 0) return false;
      wait = total = ability.cooldown;
      left = ability.seconds;
      abilities.active = left ? horseId : null;
      return true;
    },
    /** True when the effect has just worn off. */
    update(dt: number): boolean {
      wait = Math.max(0, wait - dt);
      left -= dt;
      if (!abilities.active || left > 0) return false;
      abilities.active = null;
      return true;
    },
    /** Ends the effect, not the cooldown. */
    stop(): void { abilities.active = null; },
    boost: (): Partial<Boost> => (abilities.active === 'szentlelek' ? { pay: 2 } : {}),
  };
  return abilities;
}

export const FIRE_RADIUS = 2.5;
const FIRE_SECONDS = 2, FIRE_GAP = 3; // m between two fires
/** No fire is further from the rider than this. */
export const FIRE_RANGE = FIRE_SECONDS * TOP_SPEED + 10;

/** The line of fires left behind; they burn on for a while after the ability ends. */
export function createTrail() {
  let fires: { pos: THREE.Vector3; t: number }[] = [];
  return {
    get fires(): readonly { readonly pos: THREE.Vector3 }[] { return fires; },
    /** `at` is where the hooves are, null when no new fire is laid. */
    update(dt: number, at: THREE.Vector3 | null): void {
      fires = fires.filter((f) => (f.t += dt) < FIRE_SECONDS);
      const last = fires.at(-1);
      if (at && (!last || last.pos.distanceTo(at) >= FIRE_GAP)) fires.push({ pos: at.clone(), t: 0 });
    },
    clear(): void { fires = []; },
  };
}

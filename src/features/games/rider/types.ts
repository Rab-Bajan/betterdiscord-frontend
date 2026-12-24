import type * as THREE from 'three';
import type { Boost } from './lib/boost';
import type { GearLevels } from './lib/gear';

export interface Building { box: THREE.Box3 }
export interface Segment { a: THREE.Vector3; b: THREE.Vector3 }

export interface World {
  buildings: Building[];
  half: number;
  spawn: THREE.Vector3;
  sidewalks: Segment[];
  update(dt: number): void;
  /** Frees every geometry, material and texture the world and its sky added. */
  dispose(): void;
}

export interface Ped {
  pos: THREE.Vector3;
  radius: number;
  alive: boolean;
  knock(vel: THREE.Vector3): void;
}

export interface Peds { list: Ped[]; update(dt: number): void; dispose(): void }

export interface HorseDef {
  id: string; name: string; price: number; maxSpeed: number; accel: number;
  jump: number; color: number; mane: number; scale: number;
  /** Can fly: metres climbed per second, and how many seconds on full stamina. */
  wings?: { climb: number; seconds: number };
}

export type WeaponId = 'kopja' | 'ij' | 'tuzijatek';

export interface WeaponDef {
  id: WeaponId; name: string; price: number; text: string;
  /** Seconds between two attacks. */
  cooldown: number;
  /** Shoots, so the rider may also aim steeply up. */
  ranged: boolean;
}

/** Something weapons can hit: a box `half` in size, standing on `pos` and yawed by `rot`. */
export interface Target {
  /** Live centre of the bottom face. */
  pos: THREE.Vector3;
  half: THREE.Vector3;
  readonly rot: number;
  /** False while it cannot be hit; weapons then pass through it. */
  readonly live: boolean;
  /** Rockets burst already this close to it, for targets too fast and far for a direct hit. */
  fuse?: number;
  /** `push` is the velocity the hit gives it, `pay` what the weapon earns on a pedestrian. */
  hit(push: THREE.Vector3, pay: number): void;
}

export interface Player {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  up: THREE.Vector3;
  speed(): number;
  /** 0..1, what is left for flying. */
  stamina(): number;
  /** On the ground, a wall or a roof. */
  grounded(): boolean;
  /** Throws the horse up at `up` m/s, down if negative. */
  launch(up: number): void;
  /** Gallops at `speed` whatever the rider does, for `seconds`; 0 ends it. */
  dash(speed: number, seconds: number): void;
  setHorse(def: HorseDef, gear?: GearLevels): void;
  setBoost(boost: Boost): void;
  /** The nitro key is held. */
  wantsNitro(): boolean;
  /** Shows the nitro burning: flames and a wider view. */
  setNitro(on: boolean): void;
  /** Takes a weapon in hand, or puts the current one away. */
  hold(weapon: WeaponDef | null): void;
  /** Starts an attack if the rider wants one and the weapon is ready; returns its muzzle or tip in the world. */
  attack(): THREE.Vector3 | null;
  update(dt: number): void;
  /** Removes every window/document/dom listener, leaves pointer lock, frees GPU resources. */
  dispose(): void;
}

// Module signatures:
//   lib/world.ts   export function createWorld(scene: THREE.Scene): World
//   lib/peds.ts    export function createPedestrians(scene: THREE.Scene, world: World, count?: number): Peds
//   lib/player.ts  export async function createPlayer(scene: THREE.Scene, camera: THREE.PerspectiveCamera, world: World, dom: HTMLElement): Promise<Player>

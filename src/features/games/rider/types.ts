import type * as THREE from 'three';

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
}

export interface Player {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  up: THREE.Vector3;
  speed(): number;
  setHorse(def: HorseDef): void;
  update(dt: number): void;
  /** Removes every window/document/dom listener, leaves pointer lock, frees GPU resources. */
  dispose(): void;
}

// Module signatures:
//   lib/world.ts   export function createWorld(scene: THREE.Scene): World
//   lib/peds.ts    export function createPedestrians(scene: THREE.Scene, world: World, count?: number): Peds
//   lib/player.ts  export async function createPlayer(scene: THREE.Scene, camera: THREE.PerspectiveCamera, world: World, dom: HTMLElement): Promise<Player>

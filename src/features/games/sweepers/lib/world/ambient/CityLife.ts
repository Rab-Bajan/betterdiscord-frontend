// Élő város (közepes minőségtől, `sessionQuality().life`): ambient forgalom, járókelők, utcabútorok,
// időjárás-részecskék és takarítási effektek egy gyökér alatt. Alacsonyon semmit sem épít (a jelenet
// pixelre a mai). Árnyékot nem vet, ütközője nincs; rajzolás: LIFE_GROUPS (drawPlan) = 11.
import * as THREE from 'three';
import { sessionQuality } from '../../engine/quality';
import { WORLD_UNIFORMS, litMaterial, nightGlowMaterial } from '../materials';
import { WeatherParticles, type WeatherHooks } from '../WeatherFx';
import type { WeatherBlend } from '../SceneEnvironment';
import type { WeatherKind, WorldLayout } from '../../../worldTypes';
import { CleaningFx } from '../../debris/CleaningFx';
import { VEHICLE_TYPES, vehicleToWorld } from '../../vehicles/tables';
import type { VehiclePose } from '../../vehicles/VehicleRenderer';
import { buildDressing, signMaterial } from './dressing';
import { Grass } from './grass';
import { layoutKey } from '../cityLayers';
import { BUS_PAINTS, CAR_PAINTS, CLOTHES, TRAM_PAINTS, busGeometry, carGeometry, lifeMaterial, pedGeometry, tramGeometry } from './lifeModels';
import { LIFE_COUNTS, TrafficSim, buildRoutes, type AgentKind, type LifeLevel, type Point2 } from './traffic';

type Ground = (x: number, z: number) => number;

/** Same for every client: everyone sees the same traffic at the same server time. */
const TRAFFIC_SEED = 0.4242;
/** Rail steel top (cityLayers rail ribbon lift): trams roll on it. */
const RAIL_TOP = 0.24;
/** Wet trail stamp spacing behind a sweeping vehicle, metres. */
const TRAIL_EVERY_M = 1.2;
const FX_EVERY_S = 0.08;
/** Half the wheelbase, metres: where the ground is sampled for the pitch on a slope. */
const HALF_BASE_M: Readonly<Record<AgentKind, number>> = { car: 1.3, bus: 3.3, tram: 6, ped: 0 };

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();

const amountOf = (b: WeatherBlend, kind: WeatherKind): number =>
  (b.to === kind ? b.t : 0) + (b.from === kind ? 1 - b.t : 0);

interface Sweeper {
  x: number;
  z: number;
  trail: number;
  fx: number;
}

export class CityLife {
  readonly root = new THREE.Group();
  readonly level: LifeLevel;
  /** Cleaning particles; null when city life is off (low). */
  readonly fx: CleaningFx | null = null;
  readonly #weather: WeatherParticles | null = null;
  readonly #meshes = new Map<AgentKind, THREE.InstancedMesh>();
  readonly #layout: THREE.Mesh[] = [];
  #sim: TrafficSim | null = null;
  #layoutKey: string | null = null;
  /** Grass tufts around the camera (high / ultra only). */
  #grass: Grass | null = null;
  #ground: Ground = () => 0;
  #time = 0;
  #vehicleObstacles: Point2[] = [];
  readonly #sweepers = new Map<number, Sweeper>();

  constructor() {
    this.level = sessionQuality().life;
    this.root.name = 'life';
    if (this.level === 'off') return;
    this.#weather = new WeatherParticles(this.level, WORLD_UNIFORMS as WeatherHooks);
    this.fx = new CleaningFx((x, z) => this.#ground(x, z));
    const counts = LIFE_COUNTS[this.level];
    const models: ReadonlyArray<readonly [AgentKind, THREE.BufferGeometry, readonly number[]]> = [
      ['car', carGeometry(), CAR_PAINTS], ['bus', busGeometry(), BUS_PAINTS], ['tram', tramGeometry(), TRAM_PAINTS], ['ped', pedGeometry(), CLOTHES]
    ];
    for (const [kind, geometry, paints] of models) {
      const mesh = new THREE.InstancedMesh(geometry, lifeMaterial(kind === 'ped'), Math.max(1, counts[kind]));
      mesh.name = `life.${kind}`;
      mesh.count = 0;
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i, tmpC.setHex(paints[(i * 7 + 3) % paints.length]!, THREE.SRGBColorSpace));
      this.#meshes.set(kind, mesh);
      this.root.add(mesh);
    }
    this.root.add(this.#weather.points, this.fx.root);
  }

  /** Builds the routes and street furniture of `layout`; a reconnect with the same layout keeps them. */
  load(layout: WorldLayout | null, ground: Ground): void {
    if (this.level === 'off') return;
    this.#ground = ground;
    const key = layout ? layoutKey(layout) : null;
    if (key !== null && key === this.#layoutKey) return;
    this.#layoutKey = key;
    this.#disposeLayout();
    for (const mesh of this.#meshes.values()) mesh.visible = false; // no frozen traffic without a layout
    this.#sim = layout ? new TrafficSim(buildRoutes(layout.roads), this.level, TRAFFIC_SEED) : null;
    if (!layout) return;
    if (sessionQuality().detail) {
      this.#grass = new Grass(layout, ground);
      this.root.add(this.#grass.mesh);
    }
    const d = buildDressing(layout, ground);
    for (const [name, geometry, material] of [['life.props', d.props, litMaterial()], ['life.signs', d.signs, signMaterial()], ['life.glow', d.glow, nightGlowMaterial()]] as const) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.receiveShadow = name !== 'life.glow';
      mesh.matrixAutoUpdate = false;
      this.#layout.push(mesh);
      this.root.add(mesh);
    }
  }

  /**
   * Once per frame. `serverNowMs` drives the shared traffic clock; `obstacles` are the players (self and
   * remote); game vehicles come from the last `vehicles()` call.
   */
  update(serverNowMs: number, dt: number, camera: THREE.Vector3, blend: WeatherBlend, obstacles: readonly Point2[]): void {
    if (this.level === 'off') return;
    this.#time += dt;
    const obs = this.#vehicleObstacles.length > 0 ? [...obstacles, ...this.#vehicleObstacles] : obstacles;
    const sim = this.#sim;
    if (sim) {
      sim.update(serverNowMs / 1000, dt, obs);
      // one fixed slot per agent (its livery stays with it); a hidden agent is scaled to nothing
      const shown = new Set<AgentKind>();
      const slots = new Map<AgentKind, number>();
      sim.agents.forEach((a, i) => {
        const p = sim.poses[i]!;
        const mesh = this.#meshes.get(a.kind);
        const n = slots.get(a.kind) ?? 0;
        slots.set(a.kind, n + 1);
        if (!mesh || n >= mesh.instanceMatrix.count) return;
        const half = HALF_BASE_M[a.kind];
        const fx = Math.sin(p.yaw) * half;
        const fz = Math.cos(p.yaw) * half;
        const front = this.#ground(p.x + fx, p.z + fz);
        const back = half > 0 ? this.#ground(p.x - fx, p.z - fz) : front;
        const y = (front + back) / 2 + (a.kind === 'tram' ? RAIL_TOP : 0);
        tmpE.set(half > 0 ? -Math.atan2(front - back, 2 * half) : 0, p.yaw, 0);
        tmpM.compose(tmpP.set(p.x, y, p.z), tmpQ.setFromEuler(tmpE), tmpS.setScalar(Math.max(p.scale, 1e-4)));
        if (p.scale <= 0) tmpM.makeScale(0, 0, 0);
        else shown.add(a.kind);
        mesh.setMatrixAt(n, tmpM);
      });
      for (const [kind, mesh] of this.#meshes) {
        mesh.count = Math.min(mesh.instanceMatrix.count, slots.get(kind) ?? 0);
        mesh.visible = shown.has(kind);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    this.#grass?.update(camera.x, camera.z);
    this.#weather?.update(this.#time, dt, camera, this.#ground(camera.x, camera.z), amountOf(blend, 'drizzle'), amountOf(blend, 'snow'), amountOf(blend, 'smog'));
    this.fx?.update(dt);
  }

  /** Game vehicles: traffic keeps clear of them, and the sweepers raise dust, spray water and leave a wet trail. */
  vehicles(poses: readonly VehiclePose[], dt: number): void {
    const fx = this.fx;
    if (!fx) return;
    this.#vehicleObstacles = poses.map((p) => ({ x: p.x, z: p.z }));
    for (const p of poses) {
      const t = VEHICLE_TYPES[p.row.type];
      const s = this.#sweepers.get(p.row.id);
      if (!t || t.brushW === null) continue;
      if (!s) {
        this.#sweepers.set(p.row.id, { x: p.x, z: p.z, trail: 0, fx: 0 });
        continue;
      }
      const moved = Math.hypot(p.x - s.x, p.z - s.z);
      s.x = p.x;
      s.z = p.z;
      // the brush runs above 1 m/s, as the game's brush sound
      if (dt <= 0 || moved / dt < 1 || moved > 5) continue;
      const g = this.#ground(p.x, p.z);
      const fwd = vehicleToWorld(0, -1, p.rotY);
      s.fx += dt;
      if (s.fx >= FX_EVERY_S) {
        s.fx = 0;
        for (const side of [-1, 1]) {
          const brush = vehicleToWorld((side * t.brushW) / 2, -t.l / 2 - 0.2, p.rotY);
          fx.dust({ x: p.x + brush.x, y: g + 0.1, z: p.z + brush.z }, 2);
          const nozzle = vehicleToWorld(side * 0.5, -t.l / 2, p.rotY);
          const out = vehicleToWorld(side * 0.45, -1, p.rotY);
          const l = Math.hypot(out.x, out.z);
          fx.spray({ x: p.x + nozzle.x, y: g + 0.55, z: p.z + nozzle.z }, { x: out.x / l, z: out.z / l }, 6);
        }
      }
      s.trail += moved;
      if (s.trail >= TRAIL_EVERY_M) {
        s.trail = 0;
        const back = vehicleToWorld(0, t.l / 2, p.rotY);
        fx.wet(p.x + back.x, p.z + back.z, Math.atan2(fwd.x, fwd.z), t.brushW, TRAIL_EVERY_M * 1.4);
      }
    }
  }

  dispose(): void {
    this.#disposeLayout();
    this.#weather?.dispose();
    this.fx?.dispose();
    this.root.removeFromParent();
  }

  #disposeLayout(): void {
    this.#grass?.dispose();
    this.#grass = null;
    for (const m of this.#layout) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    this.#layout.length = 0;
  }
}

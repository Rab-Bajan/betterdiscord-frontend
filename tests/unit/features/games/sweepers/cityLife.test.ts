// Lane C (p2): ambient traffic, walkers, street furniture, weather particles and cleaning FX.
import { describe, it, expect, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { beginQualitySession } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { CityLife } from '../../../../../src/features/games/sweepers/lib/world/ambient/CityLife';
import {
  CORRIDOR_HALF_M, LIFE_COUNTS, PED_CLEARANCE_M, PASS_RADIUS_M, STOP_RADIUS_M, MAX_DELAY_S, TrafficSim, agentPose, buildAgents, buildRoutes, type Point2
} from '../../../../../src/features/games/sweepers/lib/world/ambient/traffic';
import { STREET_NAMES } from '../../../../../src/features/games/sweepers/lib/world/ambient/streetNames';
import { Grass, MAX_TUFTS } from '../../../../../src/features/games/sweepers/lib/world/ambient/grass';
import { GRID_RADIUS, districtAt, hexDistance, worldToHex } from '../../../../../src/features/games/sweepers/lib/world/hexGrid';
import { CleaningFx, MAX_FX, MAX_TRAIL } from '../../../../../src/features/games/sweepers/lib/debris/CleaningFx';
import { WeatherFx } from '../../../../../src/features/games/sweepers/lib/world/WeatherFx';
import { DRAW_CALL_LIMIT, LIFE_GROUPS, drawBudget, planDraws, worstCaseInput } from '../../../../../src/features/games/sweepers/lib/world/drawPlan';
import { FIGURE_DRAW_CALLS, FIGURE_SHADOW_CASTERS } from '../../../../../src/features/games/sweepers/lib/world/RemotePlayers';
import { PHASE_C_DRAW_CALLS, PHASE_D_DRAW_CALLS, PHASE_E_DRAW_CALLS, PHASE_F_DRAW_CALLS, PHASE_G_DRAW_CALLS, PHASE_I_DRAW_CALLS } from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import { VEHICLE_TYPES } from '../../../../../src/features/games/sweepers/lib/vehicles/tables';
import type { VehiclePose } from '../../../../../src/features/games/sweepers/lib/vehicles/VehicleRenderer';
import { WEATHER_KINDS, parseWeather } from '../../../../../src/features/games/sweepers/worldTypes';
import { realInit } from './fixtures';

const T0 = 1_800_000_000; // shared server clock, seconds

const blend = (kind: (typeof WEATHER_KINDS)[number]) => ({ from: kind, to: kind, t: 1 });

describe('city life (lane C)', () => {
  afterEach(() => {
    beginQualitySession('low');
    vi.unstubAllGlobals();
  });

  it('traffic is a pure function of server time: two clients agree, and agents move', () => {
    const routes = buildRoutes(realInit().layout.roads);
    expect(routes.lanes.length).toBeGreaterThan(40);
    expect(routes.rails.length).toBe(1);
    const a = new TrafficSim(routes, 'full', 0.4242);
    const b = new TrafficSim(routes, 'full', 0.4242);
    expect(a.agents).toEqual(b.agents);
    a.update(T0, 1 / 60, []);
    b.update(T0, 1 / 60, []);
    expect(a.poses).toEqual(b.poses);
    // a client joining later computes the same pose without any history
    const late = buildAgents(routes, 'full', 0.4242).map((agent) => agentPose(routes, agent, T0 + 30, 0, { x: 0, z: 0, yaw: 0, scale: 0 }));
    a.update(T0 + 30, 1 / 60, []);
    expect(late).toEqual(a.poses);
    const moved = a.poses.filter((p, i) => {
      const q = agentPose(routes, a.agents[i]!, T0 + 31, 0, { x: 0, z: 0, yaw: 0, scale: 0 });
      return Math.hypot(q.x - p.x, q.z - p.z) > 0.5;
    });
    expect(moved.length).toBeGreaterThan(a.agents.length / 2);
  });

  it('counts per level; one tram per track; lane mates share a speed (no rear-ending)', () => {
    const routes = buildRoutes(realInit().layout.roads);
    for (const level of ['lite', 'full'] as const) {
      const agents = buildAgents(routes, level, 0.4242);
      const n = (k: string) => agents.filter((x) => x.kind === k).length;
      expect([n('car'), n('bus'), n('ped')]).toEqual([LIFE_COUNTS[level].car, LIFE_COUNTS[level].bus, LIFE_COUNTS[level].ped]);
      expect(n('tram')).toBe(Math.min(LIFE_COUNTS[level].tram, routes.rails.length));
      const byLane = new Map<number, Set<number>>();
      for (const x of agents) if (x.kind === 'car' || x.kind === 'bus') byLane.set(x.route, (byLane.get(x.route) ?? new Set()).add(x.kind === 'bus' ? Math.min(x.speed, 8.5) : x.speed));
      for (const speeds of byLane.values()) expect(speeds.size).toBeLessThanOrEqual(2); // a bus caps at 8.5
    }
    expect(buildAgents(routes, 'off', 0.4242)).toEqual([]);
  });

  it('avoidance: no vehicle shows within 6 m of an obstacle in its path, none within 2.5 m beside it; walkers keep 3 m', () => {
    const routes = buildRoutes(realInit().layout.roads);
    const sim = new TrafficSim(routes, 'full', 0.4242);
    sim.update(T0, 1 / 60, []);
    // stand an obstacle on top of every vehicle and walker
    const obstacles: Point2[] = sim.poses.filter((p) => p.scale > 0).map((p) => ({ x: p.x, z: p.z }));
    expect(obstacles.length).toBeGreaterThan(20);
    for (let f = 0; f < 120; f++) sim.update(T0 + f / 60, 1 / 60, obstacles);
    // with an obstacle on each of ~110 agents most walkers still find a free spot
    expect(sim.poses.filter((p, i) => sim.agents[i]!.kind === 'ped' && p.scale > 0).length).toBeGreaterThan(LIFE_COUNTS.full.ped / 2);
    sim.agents.forEach((agent, i) => {
      const p = sim.poses[i]!;
      for (const o of obstacles) {
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (p.scale === 0) continue;
        if (agent.kind === 'ped') {
          expect(d).toBeGreaterThanOrEqual(PED_CLEARANCE_M - 1e-6);
          continue;
        }
        const lateral = Math.abs((o.x - p.x) * Math.cos(p.yaw) - (o.z - p.z) * Math.sin(p.yaw));
        expect(d).toBeGreaterThan(lateral < CORRIDOR_HALF_M ? STOP_RADIUS_M : PASS_RADIUS_M);
      }
    });
  });

  it('a lane stops behind an obstacle ahead and catches up once it is gone', () => {
    const routes = { lanes: [{ pts: new Float64Array([0, 0, 0, 200]), cum: new Float64Array([0, 200]), len: 200 }], rails: [], walks: [] };
    const sim = new TrafficSim(routes, 'lite', 0.1);
    sim.update(T0, 0, []);
    const car = sim.poses.findIndex((p) => p.scale > 0 && p.z < 150);
    expect(car).toBeGreaterThanOrEqual(0);
    const start = sim.poses[car]!.z;
    const block = [{ x: 0.5, z: start + 15 }];
    for (let f = 1; f <= 300; f++) sim.update(T0 + f / 60, 1 / 60, block);
    const held = sim.poses[car]!.z;
    // it crept up to the look-ahead, then stood: still short of the obstacle by more than the stop radius
    expect(held).toBeLessThan(start + 15 - STOP_RADIUS_M);
    for (let f = 301; f <= 1200; f++) sim.update(T0 + f / 60, 1 / 60, []);
    expect(sim.poses[car]!.z).not.toBe(held);
  });

  it('builds nothing on low; on medium every planned group, no shadow casters, and they fit the budget', () => {
    beginQualitySession('low');
    const off = new CityLife();
    off.load(realInit().layout, () => 0);
    expect(off.root.children).toEqual([]);
    expect(off.fx).toBeNull();
    off.dispose();

    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    for (const q of ['medium', 'high'] as const) {
      beginQualitySession(q);
      const life = new CityLife();
      life.load(realInit().layout, () => 0);
      const names: string[] = [];
      life.root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) names.push(o.name);
        expect(o.castShadow).toBe(false);
      });
      // grass tufts are high / ultra only
      expect(names.sort()).toEqual(LIFE_GROUPS.filter((n) => q === 'high' || n !== 'life.grass').sort());
      life.update(T0 * 1000, 1 / 60, new THREE.Vector3(), blend('snow'), []);
      expect(life.root.getObjectByName('life.weather')?.visible).toBe(true);
      life.dispose();
    }
    const plan = planDraws(worstCaseInput());
    for (const name of LIFE_GROUPS) expect(plan.statics.some((s) => s.name === name && !s.castShadow)).toBe(true);
    const players = 16;
    const budget = drawBudget(plan, players * FIGURE_DRAW_CALLS + PHASE_C_DRAW_CALLS + PHASE_D_DRAW_CALLS + PHASE_E_DRAW_CALLS + PHASE_F_DRAW_CALLS + PHASE_G_DRAW_CALLS + PHASE_I_DRAW_CALLS, players * FIGURE_SHADOW_CASTERS);
    expect(LIFE_GROUPS.length).toBeLessThanOrEqual(12);
    expect(budget.total).toBeLessThanOrEqual(DRAW_CALL_LIMIT);
  });

  it('grass grows only on green ground, never on a road or in a building, and refills within its cap', () => {
    beginQualitySession('high');
    const { layout } = realInit();
    const grass = new Grass(layout, () => 0);
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    let total = 0;
    for (const road of layout.roads) {
      const [x, z] = road.points[0]!;
      grass.update(x, z);
      expect(grass.mesh.count).toBeLessThanOrEqual(MAX_TUFTS);
      total += grass.mesh.count;
      for (let i = 0; i < grass.mesh.count; i++) {
        grass.mesh.getMatrixAt(i, m);
        at.setFromMatrixPosition(m);
        // the mask is a 1 m raster: its cell centre decides
        const cx = Math.floor(at.x) + 0.5;
        const cz = Math.floor(at.z) + 0.5;
        expect(hexDistance(worldToHex(cx, cz), { q: 0, r: 0 }) > GRID_RADIUS || [1, 5].includes(districtAt(cx, cz))).toBe(true);
        for (let k = 1; k < road.points.length; k++) {
          const [ax, az] = road.points[k - 1]!;
          const [bx, bz] = road.points[k]!;
          const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
          const t = Math.min(1, Math.max(0, ((at.x - ax) * (bx - ax) + (at.z - az) * (bz - az)) / l2));
          if (Math.hypot(at.x - ax - (bx - ax) * t, at.z - az - (bz - az) * t) < road.width / 2) throw new Error(`tuft on road at ${at.x},${at.z}`);
        }
      }
    }
    expect(total).toBeGreaterThan(1000);
    grass.dispose();
  });

  it('a parked vehicle holds a lane for MAX_DELAY_S at most; a reload keeps the city, no layout hides the traffic', () => {
    const { layout } = realInit();
    const sim = new TrafficSim(buildRoutes(layout.roads), 'full', 0.4242);
    const free = new TrafficSim(buildRoutes(layout.roads), 'full', 0.4242);
    sim.update(T0, 1, []);
    const i = sim.agents.findIndex((a, k) => a.kind === 'car' && sim.poses[k]!.scale === 1);
    const p = { ...sim.poses[i]! };
    const parked = [{ x: p.x + Math.sin(p.yaw) * 8, z: p.z + Math.cos(p.yaw) * 8 }];
    for (let t = 0; t < 3600; t++) sim.update(T0 + t, 1, parked);
    // after an hour the lane is at most MAX_DELAY_S behind, so it catches up within 4 × that
    for (let t = 0; t <= MAX_DELAY_S * 4 + 2; t++) sim.update(T0 + 3600 + t, 1, []);
    free.update(T0 + 3600 + MAX_DELAY_S * 4 + 2, 1, []);
    expect(sim.poses[i]!.x).toBeCloseTo(free.poses[i]!.x, 3);

    beginQualitySession('high');
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const life = new CityLife();
    life.load(layout, () => 0);
    life.update(T0 * 1000, 1 / 60, new THREE.Vector3(), blend('clear'), []);
    const props = life.root.getObjectByName('life.props');
    life.load(realInit().layout, () => 0);
    expect(life.root.getObjectByName('life.props')).toBe(props);
    expect(life.root.getObjectByName('life.car')?.visible).toBe(true);
    life.load(null, () => 0);
    expect(life.root.getObjectByName('life.car')?.visible).toBe(false);
    expect(life.root.getObjectByName('life.props')).toBeUndefined();
    life.dispose();
  });

  it('low keeps the old rain material; medium+ gets the fading streak variant', () => {
    beginQualitySession('low');
    const low = new WeatherFx();
    const lowKey = (low.root.material as THREE.ShaderMaterial).vertexShader;
    beginQualitySession('medium');
    const med = new WeatherFx();
    expect((med.root.material as THREE.ShaderMaterial).vertexShader).not.toBe(lowKey);
    expect(lowKey).not.toContain('vEnd');
    low.dispose();
    med.dispose();
  });

  it('cleaning FX pools are capped and drain', () => {
    const fx = new CleaningFx(() => 0);
    for (let i = 0; i < 100; i++) {
      fx.dust({ x: 0, y: 0.1, z: 0 }, 10);
      fx.spray({ x: 0, y: 0.5, z: 0 }, { x: 1, z: 0 }, 10);
    }
    fx.pickup([{ x: 1, y: 0, z: 1 }], { x: 0, y: 0.4, z: 0 });
    expect(fx.alive).toBe(MAX_FX);
    for (let i = 0; i < 400; i++) fx.wet(i, 0, 0, 1, 1);
    expect(fx.trails).toBe(MAX_TRAIL);
    for (let i = 0; i < 300; i++) fx.update(1 / 60);
    expect(fx.alive).toBe(0);
    fx.dispose();
  });

  it('a sweeping vehicle raises dust and spray and leaves a wet trail; a parked one does not', () => {
    beginQualitySession('medium');
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const life = new CityLife();
    life.load(realInit().layout, () => 0);
    const ifa = VEHICLE_TYPES.findIndex((t) => t.key === 'ifa');
    const pose = (x: number): VehiclePose => ({ row: { id: 9, type: ifa } as VehiclePose['row'], x, y: 0, z: 0, rotY: Math.PI / 2, pitch: 0, roll: 0, odo: 0, tip: null });
    for (let f = 0; f < 30; f++) life.vehicles([pose(0)], 1 / 60);
    expect(life.fx?.alive).toBe(0);
    for (let f = 0; f < 60; f++) life.vehicles([pose(-f * 0.08)], 1 / 60);
    expect(life.fx?.alive).toBeGreaterThan(0);
    expect(life.fx?.trails).toBeGreaterThan(2);
    life.dispose();
  });

  it('street names: every district has real OSM names; snow is a known, visual-only weather kind', () => {
    expect(STREET_NAMES.length).toBe(6);
    for (const list of STREET_NAMES) expect(list.length).toBeGreaterThanOrEqual(5);
    expect(WEATHER_KINDS).toContain('snow');
    expect(parseWeather({ kind: 'snow', untilServerTime: 5 })).toEqual({ kind: 'snow', untilServerTime: 5 });
  });
});

import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { PLANE_HALF, createPlanes, planeRoutes } from '../../../../src/features/games/rider/lib/planes';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const block = (x0: number, z0: number, x1: number, z1: number, h: number) => ({ box: new THREE.Box3(at(x0, 0, z0), at(x1, h, z1)) });
const rider = at(100, 1, 0);
const run = (planes: ReturnType<typeof createPlanes>, seconds: number, each = () => {}, dt = 0.05) => {
  for (let t = 0; t < seconds; t += dt) { planes.update(dt, rider); each(); }
};

describe('rider planes', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('plans circles inside the map at different heights, more of them on a bigger map', () => {
    const routes = planeRoutes(300, []);
    expect(routes).toHaveLength(4);
    expect(new Set(routes.map((r) => r.y)).size).toBe(4);
    for (const { r, y } of routes) {
      expect(r + PLANE_HALF.z).toBeLessThan(300);
      expect(y).toBeLessThan(100); // well within a rocket's 150 m from the street
    }
    const big = planeRoutes(900, []);
    expect(big).toHaveLength(12);
    expect(big.at(-1)!.r).toBeGreaterThan(600);
  });

  it('lifts a route over a tall building below it, and leaves the others alone', () => {
    const [free] = planeRoutes(300, []), r = free!.r;
    const lifted = planeRoutes(300, [block(r - 5, -5, r + 5, 5, 70)]);
    expect(lifted[0]!.y).toBe(80);
    expect(lifted.slice(1)).toEqual(planeRoutes(300, []).slice(1));
  });

  it('flies its circle nose first', () => {
    const planes = createPlanes(new THREE.Scene(), [], 300), before = planes.list.map((p) => p.pos.clone());
    planes.update(0.05, rider);
    planes.list.forEach((p, i) => {
      const { r, y, speed } = planeRoutes(300, [])[i]!, step = p.pos.clone().sub(before[i]!);
      expect(Math.hypot(p.pos.x, p.pos.z)).toBeCloseTo(r);
      expect(p.pos.y).toBe(y);
      expect(step.length()).toBeCloseTo(speed * 0.05, 2);
      expect(step.normalize().dot(at(1, 0, 0).applyAxisAngle(at(0, 1, 0), p.rot))).toBeGreaterThan(0.99);
    });
  });

  it('falls when hit, bursts above the ground, and returns to its route across the city from the rider', () => {
    const planes = createPlanes(new THREE.Scene(), [], 300), plane = planes.list[0]!, other = planes.list[1]!;
    const { y, r } = planeRoutes(300, [])[0]!;
    plane.knock(at(0, 5, 0));
    expect(plane.state).toBe('falling');
    let lowest = Infinity;
    run(planes, 6, () => { lowest = Math.min(lowest, plane.pos.y); });
    expect(plane.state).toBe('gone');
    expect(lowest).toBeLessThan(y / 2);
    expect(lowest).toBeGreaterThan(3);
    expect(other.state).toBe('flying');
    plane.knock(at(0, 5, 0)); // nothing left to hit
    expect(plane.state).toBe('gone');
    run(planes, 13, () => {
      if (plane.state === 'flying' && lowest) { lowest = 0; expect(plane.pos.distanceTo(rider)).toBeGreaterThan(r + 90); }
    });
    expect(plane.state).toBe('flying');
    expect(plane.pos.y).toBe(y);
  });

  it('bursts above a roof instead of falling into it', () => {
    const roof = block(-300, -300, 300, 300, 30), planes = createPlanes(new THREE.Scene(), [roof], 300), plane = planes.list[0]!;
    plane.knock(at(0, 0, 0));
    run(planes, 6);
    expect(plane.state).toBe('gone');
    expect(plane.pos.y).toBeGreaterThan(30);
  });

  it('smokes less on low quality', () => {
    const smoke = (high: boolean) => {
      let seed = 1;
      vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
      const scene = new THREE.Scene(), planes = createPlanes(scene, [], 300);
      planes.setDetail(high);
      planes.list[0]!.knock(at(0, 0, 0));
      run(planes, 1.5, undefined, 1 / 60);
      let n = 0;
      scene.traverse((o) => { if (o instanceof THREE.Points) n = o.geometry.drawRange.count; });
      return n;
    };
    expect(smoke(false)).toBeGreaterThan(0);
    expect(smoke(true)).toBeGreaterThan(1.5 * smoke(false));
  });

  it('pays once for a rammed plane, and nothing for one already falling', async () => {
    const browser = stubBrowser(RiderGame), { r, y } = planeRoutes(300, [])[0]!;
    const pos = at(r, y + 9, 0), vel = at(0, 0, 20);
    mocks.world = fakeWorld({ half: 300, cars: { list: [], touching: () => [], update() {} } as never });
    mocks.player = fakePlayer({ pos, vel, speed: () => 20 });
    const game = await browser.load({});
    game.play();
    mocks.frame();
    expect(game.getSnapshot().money).toBe(0); // passes above it
    pos.y = y + 5;
    mocks.frame();
    expect(game.getSnapshot()).toMatchObject({ money: 4700 + 50 + 20 * 12, combo: 1 });
    for (let i = 0; i < 5; i++) mocks.frame();
    expect(game.getSnapshot()).toMatchObject({ money: 4990, combo: 1 });
    game.destroy();
  });

  it('frees everything it added', () => {
    const scene = new THREE.Scene(), planes = createPlanes(scene, [], 300), live = new Set<unknown>();
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      const owned = [o.geometry, o.material, ...(o instanceof THREE.InstancedMesh ? [o] : [(o.material as THREE.PointsMaterial).map])];
      for (const d of owned as THREE.EventDispatcher<{ dispose: object }>[]) {
        live.add(d);
        d.addEventListener('dispose', () => { live.delete(d); });
      }
    });
    expect(live.size).toBe(8); // 2 instanced meshes, 2 geometries, their material; points, their material and texture
    planes.dispose();
    expect(live.size).toBe(0);
    expect(scene.children).toHaveLength(0);
  });
});

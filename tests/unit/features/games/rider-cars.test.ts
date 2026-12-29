import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { carGeometry } from '../../../../src/features/games/rider/lib/world/props';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

const wallBox = (x0: number, z0: number, x1: number, z1: number) => ({ box: new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 10, z1)) });
const fleet = (homes: { x: number; z: number; rot: number }[], buildings = [] as ReturnType<typeof wallBox>[]) => {
  const root = new THREE.Group();
  return createCars(root, [[carGeometry(false), homes]], new THREE.MeshBasicMaterial(), buildings, 305);
};
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const far = at(200, 1, 200);

describe('rider parked cars', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('hits the oriented footprint, not the air above it', () => {
    const cars = fleet([{ x: 0, z: 0, rot: Math.PI / 2 }]); // long axis along z
    expect(cars.touching(at(0, 1.1, 3), 1.1, 1.1)).toHaveLength(1);
    expect(cars.touching(at(3, 1.1, 0), 1.1, 1.1)).toHaveLength(0);
    expect(cars.touching(at(0, 14, 0), 1.1, 1.1)).toHaveLength(0);
  });

  it('launches the car ahead faster than the horse and off to its own side', () => {
    for (const side of [1, -1]) {
      const cars = fleet([{ x: 0, z: 0, rot: 0 }]), car = cars.list[0]!;
      cars.knock(car, at(-3, 1, -0.5 * side), at(10, 0, 0));
      expect(car.vel.x).toBeGreaterThan(10);
      expect(car.vel.z * side).toBeGreaterThan(10);
    }
  });

  it('slides without entering a wall or leaving its culling sphere, then returns when the rider is away', () => {
    const wall = wallBox(6, -20, 8, 20), cars = fleet([{ x: 0, z: 0, rot: 0 }, { x: 0, z: 20, rot: 0 }], [wall]), car = cars.list[0]!;
    cars.knock(car, at(-2, 1, 0), at(60, 0, 0));
    expect(cars.touching(at(0, 1.1, 0), 1.1, 1.1)).toHaveLength(0); // pays once
    const sphere = car.mesh.boundingSphere!, p = new THREE.Vector3(), m = new THREE.Matrix4();
    let maxX = 0;
    for (let t = 0; t < 20; t += 0.05) {
      cars.update(0.05, at(0, 1, 0)); // rider waits at the parking spot
      car.mesh.getMatrixAt(car.index, m);
      expect(sphere.containsPoint(p.setFromMatrixPosition(m))).toBe(true);
      maxX = Math.max(maxX, car.pos.x);
    }
    expect(maxX).toBeGreaterThan(1);
    expect(maxX).toBeLessThanOrEqual(wall.box.min.x - 2.4);
    expect(car.parked).toBe(false);
    cars.update(0.05, far);
    expect(car.parked).toBe(true);
    car.mesh.getMatrixAt(car.index, m);
    expect(p.setFromMatrixPosition(m).toArray()).toEqual([0, 0, 0]);
  });

  it('pays from Diósgyőr up, with combo; slower horses get one hint and leave the car', async () => {
    const browser = stubBrowser(RiderGame);
    const cars = fleet([{ x: 0, z: 0, rot: 0 }, { x: 0, z: 20, rot: 0 }]);
    const pos = at(0, 1.1, 0), vel = at(10, 0, 0);
    mocks.world = fakeWorld({ cars });
    mocks.player = fakePlayer({ pos, vel, speed: () => 10 });
    const ride = async (horse: string) => {
      const game = await browser.load({ money: 0, owned: [horse], current: horse });
      game.play();
      return game;
    };

    const slow = await ride('tapolca');
    mocks.frame();
    expect(slow.getSnapshot()).toMatchObject({ money: 0, hint: expect.stringContaining('Diósgyőr') });
    expect(cars.list[0]!.parked).toBe(true);
    for (let i = 0; i < 80; i++) mocks.frame(); // 4 s: the hint is gone and not repeated yet
    expect(slow.getSnapshot().hint).toBe('');
    slow.destroy();

    const fast = await ride('diosgyor');
    mocks.frame();
    expect(fast.getSnapshot()).toMatchObject({ money: 620, combo: 1, hint: '' });
    mocks.frame();
    expect(fast.getSnapshot().money).toBe(620);
    pos.set(0, 1.1, 20);
    mocks.frame();
    expect(fast.getSnapshot()).toMatchObject({ money: 620 + 2 * 620, combo: 2 });
    fast.destroy();
  });
});

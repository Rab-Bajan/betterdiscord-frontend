import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { carGeometry } from '../../../../src/features/games/rider/lib/world/props';

const mocks = vi.hoisted(() => ({ frame: () => {}, player: null as unknown, world: null as unknown }));

vi.mock('three', async (importOriginal) => ({
  ...await importOriginal<typeof import('three')>(),
  Clock: class { getDelta() { return 0.05; } },
  WebGLRenderer: class {
    shadowMap = {};
    domElement = { remove() {}, requestPointerLock: () => undefined };
    setAnimationLoop(f: () => void) { if (f) mocks.frame = f; }
    setPixelRatio() {} setSize() {} render() {} dispose() {} forceContextLoss() {}
  },
}));
vi.mock('../../../../src/features/games/rider/lib/world', () => ({ createWorld: () => mocks.world }));
vi.mock('../../../../src/features/games/rider/lib/peds', () => ({ createPedestrians: () => ({ list: [], update() {}, dispose() {} }) }));
vi.mock('../../../../src/features/games/rider/lib/player', () => ({ createPlayer: async () => mocks.player }));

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
    const el = () => ({ style: {}, remove() {} });
    let saved = JSON.stringify({ money: 0, owned: ['tapolca', 'diosgyor'], current: 'tapolca' });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k.includes('quality') ? 'low' : saved), setItem: (_: string, v: string) => { saved = v; } });
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 });
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, createElement: el, activeElement: null, pointerLockElement: null });
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

    const cars = fleet([{ x: 0, z: 0, rot: 0 }, { x: 0, z: 20, rot: 0 }]);
    const pos = at(0, 1.1, 0), vel = at(10, 0, 0);
    mocks.world = { cars, buildings: [], scenery: [], update() {}, dispose() {} };
    mocks.player = { pos, vel, speed: () => 10, setHorse() {}, hold() {}, attack: () => null, update() {}, dispose() {} };
    const ride = async () => {
      const game = new RiderGame({ appendChild() {}, clientWidth: 0, clientHeight: 0 } as unknown as HTMLElement,
        { appendChild() {}, replaceChildren() {} } as unknown as HTMLElement);
      await game.start();
      game.play();
      return game;
    };

    const slow = await ride();
    mocks.frame();
    expect(slow.getSnapshot()).toMatchObject({ money: 0, hint: expect.stringContaining('Diósgyőr') });
    expect(cars.list[0]!.parked).toBe(true);
    for (let i = 0; i < 80; i++) mocks.frame(); // 4 s: the hint is gone and not repeated yet
    expect(slow.getSnapshot().hint).toBe('');
    slow.destroy();

    saved = JSON.stringify({ money: 0, owned: ['diosgyor'], current: 'diosgyor' });
    const fast = await ride();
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

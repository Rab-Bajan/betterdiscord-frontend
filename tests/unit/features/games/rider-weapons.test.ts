import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { createHeld, type Arm } from '../../../../src/features/games/rider/lib/held';
import { planeRoutes } from '../../../../src/features/games/rider/lib/planes';
import { WEAPONS } from '../../../../src/features/games/rider/lib/shop';
import { createWeapons, inSplash, strike } from '../../../../src/features/games/rider/lib/weapons';
import { carGeometry } from '../../../../src/features/games/rider/lib/world/props';
import type { Target, WeaponDef, WeaponId } from '../../../../src/features/games/rider/types';

const mocks = vi.hoisted(() => ({ frame: () => {}, player: null as unknown, camera: null as unknown, world: null as unknown, peds: [] as unknown[] }));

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
vi.mock('../../../../src/features/games/rider/lib/peds', () => ({ createPedestrians: () => ({ list: mocks.peds, update() {}, dispose() {} }) }));
vi.mock('../../../../src/features/games/rider/lib/player', () => ({ createPlayer: async (_: unknown, camera: unknown) => { mocks.camera = camera; return mocks.player; } }));

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const wall = (x0: number, z0: number, x1: number, z1: number) => ({ box: new THREE.Box3(at(x0, 0, z0), at(x1, 10, z1)) });
const still = at(0, 0, 0);

interface Dummy extends Target { live: boolean; hits: { push: THREE.Vector3; pay: number }[] }
const dummy = (x: number, z: number, half = at(0.35, 0.9, 0.35), rot = 0, y = 0): Dummy => {
  const d: Dummy = { pos: at(x, y, z), half, rot, live: true, hits: [], hit(push, pay) { d.live = false; d.hits.push({ push: push.clone(), pay }); } };
  return d;
};
/** A camera 2 m up at the origin, looking at `to`. */
const aim = (to: THREE.Vector3) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 0);
  camera.lookAt(to);
  camera.updateMatrixWorld();
  return camera;
};
const attack = (id: WeaponId, to: THREE.Vector3, targets: Target[], solids: ReturnType<typeof wall>[] = [], riderVel = still, seconds = 5) => {
  const scene = new THREE.Scene(), weapons = createWeapons(scene, solids, targets), camera = aim(to);
  weapons.fire(id, camera, at(0.2, 1.8, -0.5), riderVel);
  for (let t = 0; t < seconds; t += 0.05) weapons.update(0.05, camera, riderVel);
  return { scene, weapons };
};

describe('rider weapon hits', () => {
  it('meets the nearest live target, and nothing behind a wall or below the ground', () => {
    const near = dummy(0, -10), far = dummy(0, -20), dir = at(0, 0, -1), eye = at(0, 1, 0);
    expect(strike([far, near], [], eye, dir, 50, 0)).toEqual({ t: expect.closeTo(9.65), target: near });
    near.live = false;
    expect(strike([far, near], [], eye, dir, 50, 0)?.target).toBe(far);
    expect(strike([far], [], eye, dir, 19, 0)).toBeNull();
    expect(strike([far], [wall(-5, -16, 5, -15)], eye, dir, 50, 0)).toEqual({ t: expect.closeTo(15), target: null });
    expect(strike([far], [], eye, at(0, -0.6, -0.8), 50, 0)).toEqual({ t: expect.closeTo(1 / 0.6), target: null });
  });

  it('respects the way a long target is turned, and hits at point-blank range', () => {
    const car = (rot: number) => dummy(2, -10, at(2.2, 0.75, 0.9), rot), eye = at(0, 1, 0), dir = at(0, 0, -1);
    expect(strike([car(0)], [], eye, dir, 50, 0)?.target).toBeTruthy();
    expect(strike([car(Math.PI / 2)], [], eye, dir, 50, 0)).toBeNull();
    expect(strike([dummy(0, 0)], [], eye, dir, 1, 0.2)?.t).toBe(0);
  });

  it('splashes targets around a burst, but not through walls', () => {
    const a = dummy(3, 0), b = dummy(0, 4), out = dummy(-9, 0);
    expect(inSplash([a, b, out], [wall(-5, 1, 5, 2)], at(0, 1, 0), 5)).toEqual([a]);
  });

  it('lance reaches only close targets', () => {
    const close = dummy(0, -5), away = dummy(0, -9);
    attack('kopja', at(0, 1.2, -5), [close, away], [], at(0, 0, -10));
    expect(close.hits).toHaveLength(1);
    expect(close.hits[0]!.pay).toBeCloseTo(220);
    expect(close.hits[0]!.push.z).toBeLessThan(-10);
    expect(away.hits).toHaveLength(0);
  });

  it('arrow lands near the crosshair, pays more from afar, hits once and is stopped by a wall', () => {
    const first = dummy(0, -40), second = dummy(0, -42);
    attack('ij', at(0, 1.2, -40), [first, second]);
    expect(first.hits).toHaveLength(1);
    expect(first.hits[0]!.pay).toBeGreaterThan(300);
    expect(second.hits).toHaveLength(0);
    const safe = dummy(0, -40);
    attack('ij', at(0, 1.2, -40), [safe], [wall(-5, -30, 5, -20)]);
    expect(safe.hits).toHaveLength(0);
  });

  it('shots stay on the crosshair from a galloping horse and reach a new kind of target overhead', () => {
    const plane = dummy(0, -60, at(4, 1, 4), 0.5, 80);
    attack('ij', at(0, 82, -60), [plane], [], at(40, 0, 0));
    expect(plane.hits).toHaveLength(1);
    plane.live = true;
    attack('tuzijatek', at(0, 81, -60), [plane], [], at(0, 0, 40));
    expect(plane.hits).toHaveLength(2);
  });

  it('firework hits everyone around, pushing them outwards', () => {
    const mid = dummy(0, -80), left = dummy(-3, -80), right = dummy(3, -80), away = dummy(12, -80);
    attack('tuzijatek', at(0, 1, -80), [left, mid, right, away]);
    expect([left, mid, right, away].map((d) => d.hits.length)).toEqual([1, 1, 1, 0]);
    expect(left.hits[0]!.push.x).toBeLessThan(-5);
    expect(right.hits[0]!.push.x).toBeGreaterThan(5);
  });

  it('rockets burst near a target with a fuse, arrows need a direct hit', () => {
    const plane = { ...dummy(0, -60, at(4, 1, 4), 0, 60), fuse: 6 } as Dummy, past = at(9, 61, -60);
    attack('ij', past, [plane]);
    expect(plane.hits).toHaveLength(0);
    attack('tuzijatek', past, [plane]);
    expect(plane.hits).toHaveLength(1);
  });

  it('removes finished projectiles and frees everything', () => {
    const { scene, weapons } = attack('ij', at(0, 2, -40), [], [wall(-5, -30, 5, -20)], still, 1);
    const root = scene.children[0]!, count = () => root.children.filter((o) => o instanceof THREE.Mesh).length;
    expect(count()).toBe(1); // stuck in the wall
    for (let i = 0; i < 120; i++) weapons.update(0.05, aim(at(0, 2, -40)), still);
    expect(count()).toBe(0);
    let freed = 0;
    root.traverse((o) => { if (o instanceof THREE.Points) { o.geometry.addEventListener('dispose', () => freed++); o.material.addEventListener('dispose', () => freed++); } });
    weapons.dispose();
    expect(freed).toBe(2);
    expect(scene.children).toHaveLength(0);
  });
});

describe('rider held weapon', () => {
  const setup = () => {
    const camera = new THREE.Object3D();
    const arms = [-1, 1].map((side): Arm => {
      const arm = new THREE.Group();
      return { arm, grip: new THREE.Object3D(), side, rest: arm.position.clone(), turn: arm.quaternion.clone() };
    });
    return { camera, held: createHeld(camera, arms) };
  };

  it('draws from empty hands without first lowering nothing', () => {
    const { held } = setup();
    for (let t = 0; t < 1; t += 0.02) held.update(0.02, still);
    held.hold(WEAPONS[1]!);
    for (let t = 0; t < 0.3; t += 0.02) held.update(0.02, still);
    expect(held.attack()).not.toBeNull();
  });

  it('attacks only when raised and cooled down, also across a switch', () => {
    const { held } = setup(), [lance, , rocket] = WEAPONS as [WeaponDef, WeaponDef, WeaponDef];
    const wait = (s: number) => { for (let t = 0; t < s; t += 0.02) held.update(0.02, still); };
    expect(held.attack()).toBeNull();
    held.hold(rocket);
    expect(held.attack()).toBeNull();
    wait(0.5);
    expect(held.attack()).toBeInstanceOf(THREE.Vector3);
    expect(held.attack()).toBeNull();
    held.hold(lance);
    wait(0.6);
    expect(held.attack()).not.toBeNull();
    held.hold(rocket);
    wait(0.6);
    expect(held.attack()).toBeNull();
    wait(1);
    expect(held.attack()).not.toBeNull();
    held.hold(null);
    expect(held.attack()).toBeNull();
    wait(0.5);
    expect(held.update(0.02, still)).toBeNull();
  });

  it('frees every geometry and material', () => {
    const { camera, held } = setup(), live = new Set<unknown>();
    camera.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const r of [o.geometry, o.material] as THREE.EventDispatcher<{ dispose: object }>[]) {
        live.add(r);
        r.addEventListener('dispose', () => { live.delete(r); });
      }
    });
    expect(live.size).toBeGreaterThan(8);
    held.dispose();
    expect(live.size).toBe(0);
    expect(camera.children).toHaveLength(0);
  });
});

describe('rider weapons in the game', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('pays for pedestrians and cars in one combo; cars only from Diósgyőr up; keys only while riding outside inputs', async () => {
    let saved = '', onKey = (_: object) => {};
    const body = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k.includes('quality') ? 'low' : saved), setItem: (_: string, v: string) => { saved = v; } });
    vi.stubGlobal('window', { addEventListener(type: string, f: typeof onKey) { if (type === 'keydown') onKey = f; }, removeEventListener() {}, devicePixelRatio: 1 });
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, createElement: () => ({ style: {}, remove() {} }), activeElement: null, pointerLockElement: null, body });
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

    const cars = createCars(new THREE.Group(), [[carGeometry(false), [{ x: 0, z: -5, rot: 0 }]]], new THREE.MeshBasicMaterial(), [], 305);
    const ped = { pos: at(0, 0, -5), radius: 0.4, alive: true, knock() { ped.alive = false; } };
    mocks.peds = [ped];
    mocks.world = { cars, half: 0, buildings: [], scenery: [], update() {}, dispose() {} };
    let shoot = false;
    const held: (string | undefined)[] = [];
    mocks.player = {
      pos: at(0, 1, 0), vel: at(0, 0, 0), speed: () => 0, setHorse() {}, update() {}, dispose() {},
      hold: (w: WeaponDef | null) => { held.push(w?.id); },
      attack: () => (shoot ? at(0, 0, 0) : null),
    };
    const ride = async (horse: string) => {
      saved = JSON.stringify({ money: 0, owned: [horse], current: horse, weapons: ['kopja'], weapon: null });
      const game = new RiderGame({ appendChild() {}, clientWidth: 0, clientHeight: 0, parentElement: { contains: () => false } } as unknown as HTMLElement,
        { appendChild() {}, replaceChildren() {} } as unknown as HTMLElement);
      await game.start();
      return game;
    };
    const press = (code: string, target: object = body) => onKey({ code, target });
    const thrust = () => { shoot = true; mocks.frame(); shoot = false; for (let i = 0; i < 6; i++) mocks.frame(); };

    const slow = await ride('tapolca');
    press('Digit1');
    expect(slow.getSnapshot().weapon).toBeNull(); // not riding yet
    slow.play();
    press('Digit1', {}); // a chat input
    expect(slow.getSnapshot().weapon).toBeNull();
    press('Digit2');
    expect(slow.getSnapshot()).toMatchObject({ weapon: null, hint: expect.stringContaining('Íj') });
    press('Digit1');
    expect(slow.getSnapshot().weapon).toBe('kopja');
    expect(held.at(-1)).toBe('kopja');
    ped.pos.set(0, -5, 0); // out of the way
    thrust();
    expect(slow.getSnapshot()).toMatchObject({ money: 0, hint: expect.stringContaining('Diósgyőr') });
    expect(cars.list[0]!.parked).toBe(true);
    press('Digit1');
    expect(slow.getSnapshot().weapon).toBeNull();
    expect(JSON.parse(saved)).toMatchObject({ weapons: ['kopja'], weapon: null });
    slow.destroy();

    const fast = await ride('diosgyor');
    fast.play();
    press('Digit1');
    ped.pos.set(0, 0, -3);
    thrust();
    expect(fast.getSnapshot()).toMatchObject({ money: 100, combo: 1 });
    expect(cars.list[0]!.parked).toBe(true); // one hit per thrust
    thrust();
    expect(fast.getSnapshot()).toMatchObject({ money: 100 + 2 * 550, combo: 2, hint: '' });
    expect(cars.list[0]!.parked).toBe(false);
    fast.destroy();

    mocks.world = { cars, half: 75, buildings: [], scenery: [], update() {}, dispose() {} }; // room for one plane
    const { r, y } = planeRoutes(75, [])[0]!;
    const hunter = await ride('szinva');
    hunter.play();
    (mocks.camera as THREE.Camera).position.set(r, y + 2, 11); // in front of its nose
    press('Digit1');
    thrust();
    expect(hunter.getSnapshot()).toMatchObject({ money: 4800, combo: 1 });
    thrust(); // already falling
    expect(hunter.getSnapshot().money).toBe(4800);
    hunter.destroy();
  });
});

import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ABILITIES, createAbilities, createTrail } from '../../../../src/features/games/rider/lib/abilities';
import { createBody } from '../../../../src/features/games/rider/lib/body';
import { TOP_SPEED, type Boost } from '../../../../src/features/games/rider/lib/boost';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { HORSES, horseById } from '../../../../src/features/games/rider/lib/shop';
import { carGeometry } from '../../../../src/features/games/rider/lib/world/props';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

const lab = vi.hoisted(() => ({ unlocked: true }));
vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/lab', async (importOriginal) => ({ ...await importOriginal<object>(), abilityUnlocked: () => lab.unlocked }));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => ({
  createPedestrians: () => ({ list: mocks.peds, update(dt: number) { pedDt = dt; }, dispose() {} }),
}));
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

let pedDt = 0;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const wall = (x0: number, z0: number, x1: number, z1: number, h = 10) => ({ box: new THREE.Box3(at(x0, 0, z0), at(x1, h, z1)) });

beforeEach(() => { lab.unlocked = true; });
afterEach(() => vi.unstubAllGlobals());

describe('rider ability timers', () => {
  it.each(Object.entries(ABILITIES))('%s lasts and cools down as long as it says', (id, { seconds, cooldown }) => {
    const a = createAbilities();
    expect(a.cooldown).toBe(0);
    expect(a.use(id)).toBe(true);
    expect(a.active).toBe(seconds ? id : null);
    expect(a.use(id)).toBe(false);
    if (seconds && seconds < Infinity) {
      expect(a.update(seconds - 0.01)).toBe(false);
      expect(a.update(0.02)).toBe(true);
      expect(a.active).toBeNull();
      a.update(cooldown - seconds - 0.02);
    } else a.update(cooldown - 0.01);
    expect(a.cooldown).toBeGreaterThan(0);
    expect(a.use(id)).toBe(false);
    a.update(0.02);
    a.stop();
    expect(a.cooldown).toBe(0);
    expect(a.use(id)).toBe(true);
  });

  it('has one for every horse', () => {
    expect(Object.keys(ABILITIES)).toEqual(HORSES.map((h) => h.id));
  });

  it('lays fires behind the horse and lets them burn out', () => {
    const trail = createTrail();
    for (let x = 0; x <= 12; x++) trail.update(0.1, at(x, 0, 0));
    expect(trail.fires.map((f) => f.pos.x)).toEqual([0, 3, 6, 9, 12]);
    trail.update(1.5, null);
    expect(trail.fires.length).toBeLessThan(5);
    trail.update(0.6, null);
    expect(trail.fires).toHaveLength(0);
  });
});

describe('rider ability moves', () => {
  const DT = 1 / 60, idle = { throttle: 0, turn: 0, sprint: false, jump: false, fly: false };
  const horse = (id: string, buildings: ReturnType<typeof wall>[] = []) => {
    const b = createBody({ buildings, half: 5000 });
    b.stats = horseById(id);
    b.pos.set(0, 1, 0);
    return b;
  };

  it('jumps 75 m high from the ground, from a wall and in the air', () => {
    const peak = (b: ReturnType<typeof horse>) => {
      const from = b.pos.y;
      let top = from;
      b.launch(57.5);
      for (let i = 0; i < 600; i++) { b.step(DT, idle); top = Math.max(top, b.pos.y); }
      expect(b.surf?.box).toBeNull(); // and it is back on the ground
      return top - from;
    };
    expect(peak(horse('avas'))).toBeCloseTo(75, -1);
    const climber = horse('avas', [wall(-20, 20, 20, 35, 40)]);
    for (let i = 0; i < 600 && climber.pos.y < 10; i++) climber.step(DT, { ...idle, throttle: 1 });
    expect(climber.up.z).toBeCloseTo(-1);
    expect(peak(climber)).toBeCloseTo(75, -1);
    const flyer = horse('avas');
    flyer.step(DT, { ...idle, jump: true });
    expect(peak(flyer)).toBeCloseTo(75, -1);
  });

  it('dashes without the throttle, on the ground and in the air, then slows down', () => {
    const b = horse('szinva');
    b.dash(45, 1.2);
    b.step(DT, { ...idle, throttle: -1 });
    expect(b.s).toBe(45);
    b.step(DT, { ...idle, jump: true });
    for (let t = 2 * DT; t < 1.1; t += DT) b.step(DT, idle);
    expect(b.pos.z).toBeGreaterThan(45);
    for (let i = 0; i < 70; i++) b.step(DT, { ...idle, throttle: 1 });
    expect(b.s).toBeLessThanOrEqual(14);
    b.dash(999, 1);
    b.step(DT, idle);
    expect(b.s).toBe(TOP_SPEED);
    b.dash(0, 0); // another horse
    b.step(DT, idle);
    expect(b.s).toBeLessThanOrEqual(14);
  });

  it('keeps a charge with upward speed from a wall under the cap', () => {
    const b = horse('bukk');
    b.dash(TOP_SPEED, 6);
    b.step(DT, { ...idle, jump: true });
    b.vel.y = 66; // what running up a wall leaves
    b.step(DT, idle);
    expect(b.vel.length()).toBeLessThanOrEqual(TOP_SPEED);
  });

  it('charges up a wall it runs into', () => {
    const b = horse('bukk', [wall(-20, 20, 20, 60, 90)]);
    b.dash(TOP_SPEED, 6);
    for (let i = 0; i < 60; i++) b.step(DT, idle);
    expect(b.up.z).toBeCloseTo(-1);
    expect(b.pos.y).toBeGreaterThan(30);
  });

  it('never gallops above the cap after a tower jump into a wall', () => {
    const b = horse('avas', [wall(-20, 20, 20, 60, 90)]);
    b.dash(TOP_SPEED, 0.2);
    b.step(DT, idle);
    b.launch(57.5);
    for (let i = 0; i < 200; i++) { b.step(DT, idle); expect(b.s).toBeLessThanOrEqual(TOP_SPEED); }
  });
});

describe('rider abilities in the game', () => {
  const setup = async (current: string, own: { peds?: [number, number][]; cars?: [number, number][]; buildings?: ReturnType<typeof wall>[] } = {}) => {
    const root = new THREE.Group();
    const cars = createCars(root, [[carGeometry(false), (own.cars ?? []).map(([x, z]) => ({ x, z, rot: 0 }))]], new THREE.MeshBasicMaterial(), [], 305);
    const player = { grounded: true, launched: [] as number[], dashed: [] as [number, number][], boost: null as Readonly<Boost> | null, speed: 0 };
    const pos = at(0, horseById(current).scale, 0);
    mocks.player = fakePlayer({
      pos, vel: at(10, 0, 0), speed: () => player.speed, grounded: () => player.grounded, setBoost: (b) => { player.boost = b; },
      launch: (up) => { player.launched.push(up); player.grounded = false; }, dash: (speed, seconds) => { player.dashed.push([speed, seconds]); },
    });
    mocks.world = fakeWorld({ cars, buildings: own.buildings ?? [] });
    const peds = (own.peds ?? []).map(([x, z]) => {
      const ped = { pos: at(x, 0, z), radius: 0.4, alive: true, hits: 0, knock() { ped.alive = false; ped.hits++; } };
      return ped;
    });
    mocks.peds = peds;
    const browser = stubBrowser(RiderGame);
    const game = await browser.load({ money: 0, owned: HORSES.map((h) => h.id), current });
    game.play();
    const frames = (n: number) => { for (let i = 0; i < n; i++) mocks.frame(); }; // 0.05 s each
    return { game, player, pos, peds, cars, browser, frames, use: () => browser.press('KeyR'), scene: () => mocks.camera!.parent! };
  };

  it('is locked until the lab is done, and says so', async () => {
    lab.unlocked = false;
    const { game, player, use, frames } = await setup('avas');
    use();
    frames(1);
    expect(player.launched).toEqual([]);
    expect(game.getSnapshot()).toMatchObject({ cooldown: 0, hint: expect.stringContaining('labor') });
    game.destroy();
  });

  it('dashes, charges with double reach, and jumps', async () => {
    const szinva = await setup('szinva');
    szinva.use();
    szinva.use(); // still cooling down
    expect(szinva.player.dashed).toEqual([[45, 1.2]]);
    szinva.game.destroy();

    const avas = await setup('avas');
    avas.browser.press('KeyR', {}); // typed into a chat input
    expect(avas.player.launched).toEqual([]);
    avas.use();
    expect(avas.player.launched[0]! ** 2 / 44).toBeCloseTo(75, 0); // v² / 2g
    avas.game.destroy();

    const bukk = await setup('bukk', { peds: [[0, 3]] });
    bukk.player.speed = 20;
    bukk.frames(1);
    expect(bukk.peds[0]!.hits).toBe(0);
    bukk.use();
    bukk.frames(1);
    expect(bukk.player.dashed).toEqual([[TOP_SPEED, 6]]);
    expect(bukk.peds[0]!.hits).toBe(1);
    bukk.game.destroy();
  });

  it('fills the nitro', async () => {
    const { game, use, frames } = await setup('tapolca');
    mocks.player.wantsNitro = () => true;
    frames(20);
    expect(game.getSnapshot().nitroLevel).toBeLessThan(0.6);
    mocks.player.wantsNitro = () => false;
    use();
    frames(1);
    expect(game.getSnapshot().nitroLevel).toBe(1);
    game.destroy();
  });

  it('sends out a shockwave that hits everyone in reach once, but not behind a wall', async () => {
    const { game, peds, cars, use, frames } = await setup('diosgyor', { peds: [[10, 0], [0, -17], [30, 0], [-10, 0]], cars: [[0, 12]], buildings: [wall(-8, -5, -5, 5)] });
    use();
    frames(3);
    expect(peds.map((p) => p.hits)).toEqual([1, 1, 0, 0]);
    expect(cars.list[0]).toMatchObject({ parked: false });
    expect(game.getSnapshot()).toMatchObject({ hits: 3, combo: 3 });
    game.destroy();
  });

  it('stomps when it lands, and throws cars up', async () => {
    const { game, player, peds, cars, use, frames } = await setup('hamor', { peds: [[8, 0], [15, 0]], cars: [[0, 8]] });
    use();
    frames(5);
    expect(player.launched[0]).toBeGreaterThan(0);
    expect(peds[0]!.hits).toBe(0);
    player.grounded = true;
    frames(1);
    expect(peds.map((p) => p.hits)).toEqual([1, 0]);
    expect(cars.list[0]!.vel.y).toBeGreaterThan(10);
    frames(520); // cooled down, this time from the air
    player.grounded = false;
    use();
    expect(player.launched[1]).toBeLessThan(0);
    game.destroy();
  });

  it('slows everyone but the rider down for 5 s', async () => {
    const { game, use, frames } = await setup('lillafured');
    use();
    frames(1);
    expect(pedDt).toBeCloseTo(0.0175);
    frames(100);
    expect(pedDt).toBe(0.05);
    game.destroy();
  });

  it('pays double for 10 s of riding, and a pause stops both clocks', async () => {
    const { game, player, use, frames } = await setup('szentlelek');
    use();
    frames(100);
    const { cooldown } = game.getSnapshot();
    expect(player.boost!.pay).toBe(2);
    game.openShop();
    frames(400);
    game.closeShop();
    expect(player.boost!.pay).toBe(2);
    expect(game.getSnapshot().cooldown).toBe(cooldown);
    frames(101);
    expect(player.boost!.pay).toBe(1);
    expect(game.getSnapshot().abilityActive).toBe(false);
    game.destroy();
  });

  it('leaves a trail of fire that hits what it touches once', async () => {
    const { game, pos, peds, use, frames } = await setup('garadna', { peds: [[10, 1], [10, 8]] });
    use();
    for (let i = 0; i < 40; i++) { pos.x += 1; frames(1); }
    expect(peds.map((p) => p.hits)).toEqual([1, 0]);
    peds[1]!.pos.set(38, 0, 0); // walks into it
    frames(1);
    expect(peds[1]!.hits).toBe(1);
    game.destroy();
  });

  it('ends with a change of horse, but the cooldown stays', async () => {
    const { game, player, pos, peds, use, frames } = await setup('garadna', { peds: [[50, 0]] });
    use();
    for (let i = 0; i < 10; i++) { pos.x += 1; frames(1); }
    game.buy(horseById('szinva'));
    expect(player.dashed).toEqual([[0, 0]]);
    peds[0]!.pos.set(9, 0, 0); // where it burned
    frames(1);
    expect(peds[0]!.hits).toBe(0);
    expect(game.getSnapshot().abilityActive).toBe(false);
    use();
    expect(player.dashed).toHaveLength(1);
    game.destroy();
  });

  it('leaves nothing in the scene', async () => {
    const { game, use, frames, scene } = await setup('diosgyor');
    const root = scene();
    use();
    frames(1);
    expect(root.getObjectByName('rider-abilities')).toBeDefined();
    game.destroy();
    expect(root.getObjectByName('rider-abilities')).toBeUndefined();
  });
});

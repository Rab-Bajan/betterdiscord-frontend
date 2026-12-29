import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBody } from '../../../../src/features/games/rider/lib/body';
import { TOP_SPEED, mixBoosts, type Boost } from '../../../../src/features/games/rider/lib/boost';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { POWERS, TANKS, buyNitro, createNitro, nitroBoost, parseNitro } from '../../../../src/features/games/rider/lib/nitro';
import { createInput } from '../../../../src/features/games/rider/lib/player';
import { HORSES, emptySave, loadSave } from '../../../../src/features/games/rider/lib/shop';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async (importOriginal) => ({
  ...await importOriginal<object>(), ...(await import('./riderFakes')).playerMock,
}));

afterEach(() => vi.unstubAllGlobals());

describe('rider nitro tank', () => {
  it('starts full, burns only while held, and stops when empty', () => {
    const nitro = createNitro({ tank: 0, power: 0 });
    expect(nitro.update(0.5, false)).toBe(false);
    expect(nitro.level).toBe(1);
    for (let i = 0; i < 4; i++) expect(nitro.update(0.5, true)).toBe(true);
    expect(nitro.level).toBe(0);
    expect(nitro.update(0.5, true)).toBe(false);
    expect(nitro.active).toBe(false);
  });

  it('refills by seconds, never past full, against the tank that is bought now', () => {
    const upgrades = { tank: 0, power: 0 }, nitro = createNitro(upgrades);
    nitro.update(2, true);
    nitro.refill(0.4);
    expect(nitro.level).toBeCloseTo(0.2);
    nitro.refill(99);
    expect(nitro.level).toBe(1);
    upgrades.tank = 3;
    nitro.update(3, true);
    expect(nitro.level).toBeCloseTo(0.5);
    nitro.fill();
    expect(nitro.level).toBe(1);
  });

  it('keeps the top speed under the cap on the fastest horse with every bonus', () => {
    const body = createBody({ buildings: [], half: 1e6 });
    body.stats = HORSES.at(-1)!;
    body.boost = mixBoosts({ speed: 1.15 }, nitroBoost({ tank: 0, power: POWERS.length - 1 }));
    body.pos.set(0, 1, 0);
    const step = () => body.step(0.05, { throttle: 1, turn: 0, sprint: true, jump: false, fly: false });
    for (let i = 0; i < 200; i++) { step(); expect(body.s).toBeLessThanOrEqual(TOP_SPEED); }
    expect(body.s).toBe(TOP_SPEED);
    body.boost = mixBoosts(); // released: it eases back instead of dropping
    step();
    expect(body.s).toBeGreaterThan(TOP_SPEED - 2);
    for (let i = 0; i < 200; i++) step();
    expect(body.s).toBeCloseTo(HORSES.at(-1)!.maxSpeed * 1.4);
  });
});

describe('rider nitro upgrades', () => {
  it('buys the levels one after the other, and nothing without the money or past the last', () => {
    const save = { ...emptySave(), money: TANKS[1].price + TANKS[2].price };
    expect([buyNitro(save, 'tank'), buyNitro(save, 'tank'), buyNitro(save, 'tank')]).toEqual([true, true, false]);
    expect(save).toMatchObject({ money: 0, nitro: { tank: 2, power: 0 } });
    save.money = 1e9;
    expect([buyNitro(save, 'power'), buyNitro(save, 'power'), buyNitro(save, 'power')]).toEqual([true, true, false]);
  });

  it('falls back to the free level on bad save data', () => {
    for (const raw of [undefined, null, 7, 'x', [], {}, { tank: 4, power: 3 }, { tank: -1, power: 1.5 }, { tank: '1', power: NaN }]) {
      expect(parseNitro(raw)).toEqual({ tank: 0, power: 0 });
    }
    expect(parseNitro({ tank: 3, power: 'no' })).toEqual({ tank: 3, power: 0 });
  });
});

describe('rider nitro in the game', () => {
  it('boosts while Q is held and the tank lasts, and every hit puts some back', async () => {
    let held = false, speed = 0, boost: Readonly<Boost> | undefined, flames = false;
    mocks.player = fakePlayer({
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), speed: () => speed,
      wantsNitro: () => held, setNitro: (on) => { flames = on; }, setBoost: (b) => { boost = b; },
    });
    mocks.world = fakeWorld({ spawn: new THREE.Vector3(), cars: { list: [], update() {}, touching: () => [], knock() {} } as never });
    mocks.peds = [];
    const browser = stubBrowser(RiderGame);
    const game = await browser.load({ money: TANKS[1].price });
    game.play();
    const frames = (n: number) => { for (let i = 0; i < n; i++) mocks.frame(); }; // 0.05 s each

    held = true;
    frames(1);
    expect([boost?.speed, boost?.accel, flames]).toEqual([1.3, 2, true]);
    frames(50);
    expect([boost?.speed, boost?.accel, flames, game.getSnapshot().nitroLevel]).toEqual([1, 1, false, 0]);

    held = false;
    speed = 10;
    const ped = { pos: new THREE.Vector3(), radius: 0.4, alive: true, knock() { ped.alive = false; } };
    mocks.peds.push(ped);
    frames(1);
    expect(game.getSnapshot().nitroLevel).toBeCloseTo(0.2); // 0.4 s of a 2 s tank

    game.buyNitro('tank');
    expect(browser.saved().nitro).toEqual({ tank: 1, power: 0 });
    expect(game.getSnapshot()).toMatchObject({ nitro: { tank: 1, power: 0 } });
    expect(loadSave().nitro.tank).toBe(1);
    game.destroy();
  });

  it('does not hear a Q typed into a chat input', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { pointerLockElement: null }));
    class Field extends EventTarget { closest() { return this; } }
    vi.stubGlobal('Element', Field);
    const input = createInput(new EventTarget() as unknown as HTMLElement, new AbortController().signal);
    const q = Object.assign(new Event('keydown'), { code: 'KeyQ' });
    Object.defineProperty(q, 'target', { value: new Field() });
    win.dispatchEvent(q);
    expect(input.down('KeyQ')).toBe(false);
    win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyQ' }));
    expect(input.down('KeyQ')).toBe(true);
  });
});

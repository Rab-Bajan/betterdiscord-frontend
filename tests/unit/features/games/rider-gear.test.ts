import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_BOOST, mixBoosts } from '../../../../src/features/games/rider/lib/boost';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { GEAR, buyGear, canShoveCars, carPay, gearBoost, gearEffect, gearTack, parseGear } from '../../../../src/features/games/rider/lib/gear';
import { RINGS, buildArmour, buildBags, clearGear } from '../../../../src/features/games/rider/lib/gearMeshes';
import { HORSES, emptySave } from '../../../../src/features/games/rider/lib/shop';
import { carGeometry } from '../../../../src/features/games/rider/lib/world/props';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

afterEach(() => { vi.unstubAllGlobals(); });

describe('rider gear', () => {
  it('sells the levels in order, for one horse only, and refuses without touching the save', () => {
    const save = { ...emptySave(), money: 3000 + 15000 + 59999, owned: ['szinva', 'avas'] };
    expect(buyGear(save, 'avas', 'patko')).toBe(true);
    expect(buyGear(save, 'avas', 'patko')).toBe(true);
    expect(buyGear(save, 'avas', 'patko')).toBe(false); // 1 Ft short
    expect(save).toMatchObject({ money: 59999, gear: { avas: { patko: 2 } } });
    save.money = 1e6;
    expect(buyGear(save, 'avas', 'patko')).toBe(true);
    expect(buyGear(save, 'avas', 'patko')).toBe(false); // no level 4
    expect(buyGear(save, 'garadna', 'patko')).toBe(false); // not owned
    expect(save).toMatchObject({ money: 940000 });
    expect(save.gear).toEqual({ avas: { patko: 3 } });
  });

  it('keeps only well-formed gear from a stored save', () => {
    for (const gear of [undefined, null, 5, 'x', [], { avas: null }, { avas: 3 }, { ufo: { patko: 1 } }, { avas: { patko: 4, kantar: 1.5, nyereg: '2', taska: -1, pancel: 0, bomba: 1 } }]) {
      expect(parseGear({ gear })).toEqual({});
    }
    expect(parseGear(null)).toEqual({});
    expect(parseGear({ gear: { avas: { patko: 2, pancel: null }, bukk: { taska: 3 } } })).toEqual({ avas: { patko: 2 }, bukk: { taska: 3 } });
  });

  it('gives the planned bonuses', () => {
    expect(mixBoosts(gearBoost())).toEqual(NO_BOOST);
    const { combo, ...rest } = gearBoost({ patko: 3, kantar: 3, nyereg: 3, taska: 3, pancel: 3 });
    expect(rest).toEqual({ jump: 1.15, grip: 2, turn: 1.3, pay: 1.2 });
    expect(combo! * 3).toBeCloseTo(5);
    expect(gearBoost({ taska: 1 }).pay).toBe(1.1);
    expect([undefined, 1, 2, 3].map((pancel) => carPay({ pancel } as object))).toEqual([1, 1, 1.1, 1.2]);
  });

  it('lets Tapolca shove cars in armour, and nothing below it', () => {
    const rule = (id: string) => [canShoveCars(id), canShoveCars(id, { pancel: 1 }), canShoveCars(id, { patko: 3 })];
    expect(rule('avas')).toEqual([false, false, false]);
    expect(canShoveCars('avas', { pancel: 3 })).toBe(false);
    expect(rule('tapolca')).toEqual([false, true, false]);
    expect(rule('diosgyor')).toEqual([true, true, true]);
    expect(gearEffect('pancel', 3, 'avas')).toContain('csak dísz');
    expect(gearEffect('pancel', 1, 'tapolca')).toBe('fellöki az autókat');
  });

  it('dresses every horse differently at each level', () => {
    for (const { id } of HORSES) {
      const looks = ([0, 1, 2, 3] as const).map((n) => gearTack(id, { kantar: n, nyereg: n }));
      for (const part of ['bridle', 'saddle', 'cloth'] as const) expect(new Set(looks.map((l) => l[part])).size).toBe(4);
    }
  });

  it('builds bigger bags and longer armour by level, and frees them', () => {
    const rings = Array.from({ length: RINGS }, (_, i) => Array.from({ length: 25 }, (_, k) => {
      const n = new THREE.Vector3(Math.sin((k - 12) / 7), Math.cos((k - 12) / 7), 0);
      return { p: n.clone().multiplyScalar(11).add(new THREE.Vector3(0, 130 + i * 6, 34 + i * 8)), n };
    }));
    expect(buildBags({})).toBeNull();
    expect(buildArmour({}, rings)).toEqual([]);
    const width = ([1, 2, 3] as const).map((taska) => {
      const bags = buildBags({ taska })!;
      bags.geometry.computeBoundingBox();
      return bags.geometry.boundingBox!.max.x;
    });
    expect(width).toEqual([...width].sort((a, b) => a - b));
    expect(([1, 2, 3] as const).map((pancel) => buildArmour({ pancel }, rings).length)).toEqual([3, 5, 7]);

    const horse = new THREE.Group(), parts = [buildBags({ taska: 3 })!, ...buildArmour({ pancel: 3 }, rings)];
    horse.add(...parts);
    const freed = new Set<object>();
    for (const { geometry, material } of parts) {
      geometry.addEventListener('dispose', () => freed.add(geometry));
      (material as THREE.Material).addEventListener('dispose', () => freed.add(material));
    }
    clearGear(parts);
    expect(horse.children).toHaveLength(0);
    expect(freed.size).toBe(parts.length + 2); // the plates share a material
  });

  it('buys for the ridden horse, saves it, dresses it and pays more, but not on another horse', async () => {
    const browser = stubBrowser(RiderGame);
    const pos = new THREE.Vector3(0, 1.1, 0), setHorse = vi.fn(), setBoost = vi.fn();
    const homes = [{ x: 0, z: 0, rot: 0 }, { x: 0, z: 20, rot: 0 }];
    mocks.world = fakeWorld({ cars: createCars(new THREE.Group(), [[carGeometry(false), homes]], new THREE.MeshBasicMaterial(), [], 305) });
    mocks.player = fakePlayer({ pos, vel: new THREE.Vector3(10, 0, 0), speed: () => 10, setHorse, setBoost });
    const game = await browser.load({ money: 130000, owned: ['tapolca', 'diosgyor'], current: 'tapolca' });
    game.buyGear('pancel');
    game.buyGear('pancel');
    game.buyGear('taska');
    game.buyGear('taska');
    expect(game.getSnapshot()).toMatchObject({ money: 0, gear: { tapolca: { pancel: 2, taska: 2 } } });
    expect(browser.saved().gear).toEqual({ tapolca: { pancel: 2, taska: 2 } });
    expect(setHorse).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'tapolca' }), { pancel: 2, taska: 2 });
    game.play();
    mocks.frame();
    expect(game.getSnapshot().money).toBe(Math.round(620 * 1.1 * 1.15));

    game.buy(HORSES.find((h) => h.id === 'diosgyor')!);
    expect(setHorse).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'diosgyor' }), undefined);
    expect(setBoost).toHaveBeenLastCalledWith(NO_BOOST);
    game.destroy();
  });

  it('has the five items with rising prices', () => {
    expect(GEAR.map((g) => g.id)).toEqual(['patko', 'kantar', 'nyereg', 'taska', 'pancel']);
    for (const { prices } of GEAR) {
      expect(prices).toHaveLength(3);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
    }
  });
});

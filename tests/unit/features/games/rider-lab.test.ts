import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { LAB_STATS, MAX_LEVEL, abilityUnlocked, labBoost, parseLab, research, researchCost, rollSample, startResearch } from '../../../../src/features/games/rider/lib/lab';
import { emptySave } from '../../../../src/features/games/rider/lib/shop';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); mocks.peds = []; });

const rich = () => ({ ...emptySave(), money: 1e7, lab: { samples: 100, levels: {}, job: null } });

describe('rider DNA lab', () => {
  it('costs more each level: n+1 samples, 2% of the horse per level, at least 500 Ft, 1 to 3 minutes', () => {
    expect([1, 2, 3, 4, 5].map((n) => researchCost('szinva', n))).toEqual([1, 2, 3, 4, 5].map((n) => ({ samples: n + 1, price: n * 500, seconds: 30 + 30 * n })));
    expect(researchCost('avas', 5).price).toBe(2500);
    expect(researchCost('garadna', 3).price).toBe(36000);
    expect(LAB_STATS.length * [1, 2, 3, 4, 5].reduce((sum, n) => sum + researchCost('szinva', n).seconds, 0)).toBe(30 * 60);
  });

  it('runs one research at a time and refuses without touching the save', () => {
    const save = rich();
    for (const poor of [{ money: 499 }, { lab: { ...save.lab, samples: 1 } }]) {
      const s = { ...rich(), ...poor }, before = structuredClone(s);
      expect(startResearch(s, 'szinva', 'speed')).toBe(false);
      expect(s).toEqual(before);
    }
    expect(startResearch(save, 'avas', 'speed')).toBe(false); // not owned
    expect(startResearch(save, 'szinva', 'speed')).toBe(true);
    expect(save).toMatchObject({ money: 1e7 - 500, lab: { samples: 98, job: { horse: 'szinva', stat: 'speed', left: 60 } } });
    expect(startResearch(save, 'szinva', 'jump')).toBe(false);
    expect(research(save.lab, 59)).toBeNull();
    expect(research(save.lab, 2)).toMatchObject({ horse: 'szinva', stat: 'speed' });
    expect(research(save.lab, 2)).toBeNull();
    expect(save.lab).toMatchObject({ job: null, levels: { szinva: { speed: 1, accel: 0, jump: 0 } } });
    expect(labBoost(save, 'szinva')).toEqual({ speed: 1.02, accel: 1, jump: 1 });
    expect(labBoost(save, 'avas')).toEqual({ speed: 1, accel: 1, jump: 1 });
  });

  it('stops at level 5 and unlocks the ability with exactly all 15', () => {
    const save = rich();
    for (let i = 0; i < LAB_STATS.length * MAX_LEVEL; i++) {
      expect(abilityUnlocked(save, 'szinva')).toBe(false);
      expect(startResearch(save, 'szinva', LAB_STATS[Math.floor(i / MAX_LEVEL)]!.id)).toBe(true);
      research(save.lab, 1000);
    }
    expect(abilityUnlocked(save, 'szinva')).toBe(true);
    expect(abilityUnlocked(save, 'avas')).toBe(false);
    for (const { id } of LAB_STATS) expect(startResearch(save, 'szinva', id)).toBe(false);
    expect(labBoost(save, 'szinva')).toEqual({ speed: 1.1, accel: 1.1, jump: 1.1 });
  });

  it('drops a sample from every plane, fewer from cars and people', () => {
    const chance = (kind: 'ped' | 'car' | 'plane') => Array.from({ length: 100 }, (_, i) => rollSample(kind, () => i / 100)).filter(Boolean).length;
    expect([chance('ped'), chance('car'), chance('plane')]).toEqual([20, 35, 100]);
  });

  it('keeps only well-formed data from a stored save', () => {
    const empty = emptySave().lab;
    for (const lab of [undefined, null, 5, 'x', [], { samples: -1, levels: 3, job: 7 }, { samples: 1.5, levels: { ufo: { speed: 1 }, szinva: { speed: 6, accel: -1, jump: '2' } }, job: { horse: 'ufo', stat: 'speed', left: 5 } }]) {
      expect(parseLab({ lab })).toEqual(empty);
    }
    expect(parseLab(null)).toEqual(empty);
    const good = { samples: 7, levels: { avas: { speed: 5, accel: 2, jump: 0 } }, job: { horse: 'avas', stat: 'accel', left: 12.5 } };
    expect(parseLab({ lab: good })).toEqual(good);
    for (const bad of [{ stat: 'speed' }, { stat: 'x' }, { left: 0 }, { left: -1 }, { left: 121 }, { left: '9' }, { horse: null }]) {
      expect(parseLab({ lab: { ...good, job: { ...good.job, ...bad } } }).job).toBeNull();
    }
  });

  it('drops samples from hits, researches only while riding, saves on the way and then adds the bonus', async () => {
    const browser = stubBrowser(RiderGame), setBoost = vi.fn();
    mocks.world = fakeWorld({ cars: createCars(new THREE.Group(), [], new THREE.MeshBasicMaterial(), [], 305) });
    const ped = { pos: new THREE.Vector3(), radius: 0.4, alive: true, knock() { this.alive = false; } };
    mocks.peds = [ped];
    mocks.player = fakePlayer({ pos: new THREE.Vector3(0, 1.1, 0), vel: new THREE.Vector3(10, 0, 0), speed: () => 10, setBoost });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const game = await browser.load({ money: 1000, lab: { samples: 1, levels: {}, job: null } });
    const ride = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) mocks.frame(); };
    game.research('speed'); // one sample short
    expect(game.getSnapshot().lab.job).toBeNull();
    game.play();
    mocks.frame();
    expect(game.getSnapshot().lab.samples).toBe(2);
    game.openShop();
    game.research('speed');
    expect(browser.saved().lab).toMatchObject({ samples: 0, job: { left: 60 } });
    ride(30); // the clock stands in the shop
    expect(game.getSnapshot().lab.job!.left).toBe(60);
    game.closeShop();
    ride(11);
    expect(Math.ceil(game.getSnapshot().lab.job!.left)).toBe(50); // the state follows by the second
    expect(browser.saved().lab.job!.left).toBeCloseTo(50, 0); // every 10 s
    game.openShop();
    expect(browser.saved().lab.job!.left).toBeCloseTo(49, 0); // on every pause
    game.closeShop();
    ride(50);
    expect(game.getSnapshot().lab).toMatchObject({ job: null, levels: { szinva: { speed: 1 } } });
    expect(browser.saved().lab.levels.szinva!.speed).toBe(1);
    expect(game.getSnapshot().hint).toContain('Kész a kutatás');
    expect(setBoost).toHaveBeenLastCalledWith(expect.objectContaining({ speed: 1.02 }));
    game.destroy();
  });
});

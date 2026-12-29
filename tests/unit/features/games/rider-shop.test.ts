import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HORSES, WEAPONS, emptySave, horseById, loadSave, tryBuy, tryBuyWeapon, writeSave, type RiderSave } from '../../../../src/features/games/rider/lib/shop';

const KEY = 'miskolcrider.save.v1';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  });
});

describe('rider save', () => {
  it('falls back to defaults on missing, corrupt or wrongly shaped data', () => {
    for (const raw of [null, '{', 'null', '5', '{"money":-1,"owned":"avas","current":"avas"}', '{"money":"9"}']) {
      if (raw !== null) store.set(KEY, raw);
      expect(loadSave()).toEqual({ money: 0, owned: ['szinva'], current: 'szinva', weapons: [], weapon: null, gear: {}, kitchen: { stock: { zab: 0, repa: 0, alma: 0, mez: 0 }, cooked: 0, meal: null }, nitro: { tank: 0, power: 0 }, lab: { samples: 0, levels: {}, job: null } });
    }
  });

  it('drops unknown and duplicate horses and an unowned current one', () => {
    store.set(KEY, JSON.stringify({ money: 12.9, owned: ['avas', 'avas', 'ufo'], current: 'bukk' }));
    expect(loadSave()).toEqual({ ...emptySave(), money: 12, owned: ['szinva', 'avas'] });
  });

  it('buys, selects and refuses, changing nothing when too poor', () => {
    const save: RiderSave = { ...emptySave(), money: 2500 };
    expect(tryBuy(save, horseById('tapolca'))).toBe('poor');
    expect(save).toEqual({ ...emptySave(), money: 2500 });
    expect(tryBuy(save, horseById('avas'))).toBe('buy');
    expect(tryBuy(save, horseById('szinva'))).toBe('select');
    expect(tryBuy(save, horseById('avas'))).toBe('select');
    expect(save).toEqual({ ...emptySave(), money: 500, owned: ['szinva', 'avas'], current: 'avas' });
    writeSave(save);
    expect(loadSave()).toEqual(save);
  });

  it('sells the new horses to an existing rider', () => {
    const save: RiderSave = { ...emptySave(), money: 160000, owned: ['szinva', 'avas', 'bukk'], current: 'bukk' };
    expect(tryBuy(save, horseById('szentlelek'))).toBe('poor');
    expect(tryBuy(save, horseById('hamor'))).toBe('buy');
    expect(save).toEqual({ ...emptySave(), money: 10000, owned: ['szinva', 'avas', 'bukk', 'hamor'], current: 'hamor' });
  });

  it('keeps only known weapons, once each, and only an owned one in hand', () => {
    const load = (weapons: unknown, weapon: unknown) => {
      store.set(KEY, JSON.stringify({ ...emptySave(), weapons, weapon }));
      const save = loadSave();
      return [save.weapons, save.weapon];
    };
    expect(load(['ij', 'ij', 'bomba', 7, 'kopja'], 'ij')).toEqual([['kopja', 'ij'], 'ij']);
    expect(load(['kopja'], 'ij')).toEqual([['kopja'], null]);
    expect(load('kopja', 'kopja')).toEqual([[], null]);
    expect(load({ 0: 'ij' }, { id: 'ij' })).toEqual([[], null]);
  });

  it('sells weapons once and takes them in hand', () => {
    const [lance, bow] = WEAPONS as [typeof WEAPONS[0], typeof WEAPONS[0]];
    const save: RiderSave = { ...emptySave(), money: 6000 };
    expect(tryBuyWeapon(save, bow)).toBe('poor');
    expect(save).toEqual({ ...emptySave(), money: 6000 });
    expect(tryBuyWeapon(save, lance)).toBe('buy');
    expect(tryBuyWeapon(save, lance)).toBe('select');
    expect(save).toEqual({ ...emptySave(), money: 1000, weapons: ['kopja'], weapon: 'kopja' });
    expect(WEAPONS.map((w) => w.price)).toEqual([5000, 40000, 200000]);
  });

  it('makes every dearer horse faster, quicker and a better jumper, and none too big for the gaps', () => {
    HORSES.slice(1).forEach((h, i) => {
      for (const k of ['price', 'maxSpeed', 'accel', 'jump'] as const) expect(h[k]).toBeGreaterThan(HORSES[i]![k]);
    });
    expect(Math.max(...HORSES.map((h) => h.scale))).toBeLessThanOrEqual(1.25);
  });
});

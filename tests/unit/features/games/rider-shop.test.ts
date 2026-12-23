import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HORSES, horseById, loadSave, tryBuy } from '../../../../src/features/games/rider/lib/shop';

const KEY = 'miskolcrider.save.v1';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  });
});

const fresh = { money: 0, owned: ['szinva'], current: 'szinva' };

describe('rider save', () => {
  it('falls back to defaults on missing, corrupt or wrongly shaped data', () => {
    for (const raw of [null, '{', 'null', '5', '{"money":-1,"owned":"avas","current":"avas"}', '{"money":"9"}']) {
      if (raw !== null) store.set(KEY, raw);
      expect(loadSave()).toEqual(fresh);
    }
  });

  it('drops unknown and duplicate horses and an unowned current one', () => {
    store.set(KEY, JSON.stringify({ money: 12.9, owned: ['avas', 'avas', 'ufo'], current: 'bukk' }));
    expect(loadSave()).toEqual({ money: 12, owned: ['szinva', 'avas'], current: 'szinva' });
  });

  it('buys, selects and refuses, persisting only successful changes', () => {
    const save = { money: 2500, owned: ['szinva'], current: 'szinva' };
    expect(tryBuy(save, horseById('tapolca'))).toBe('poor');
    expect(store.has(KEY)).toBe(false);
    expect(tryBuy(save, horseById('avas'))).toBe('buy');
    expect(tryBuy(save, horseById('szinva'))).toBe('select');
    expect(tryBuy(save, horseById('avas'))).toBe('select');
    expect(loadSave()).toEqual({ money: 500, owned: ['szinva', 'avas'], current: 'avas' });
  });

  it('carries an existing save over and sells the new horses from it', () => {
    const old = { money: 160000, owned: ['szinva', 'avas', 'bukk'], current: 'bukk' };
    store.set(KEY, JSON.stringify(old));
    const save = loadSave();
    expect(save).toEqual(old);
    expect(tryBuy(save, horseById('szentlelek'))).toBe('poor');
    expect(tryBuy(save, horseById('hamor'))).toBe('buy');
    expect(loadSave()).toEqual({ money: 10000, owned: [...old.owned, 'hamor'], current: 'hamor' });
  });

  it('makes every dearer horse faster, quicker and a better jumper, and none too big for the gaps', () => {
    HORSES.slice(1).forEach((h, i) => {
      for (const k of ['price', 'maxSpeed', 'accel', 'jump'] as const) expect(h[k]).toBeGreaterThan(HORSES[i]![k]);
    });
    expect(Math.max(...HORSES.map((h) => h.scale))).toBeLessThanOrEqual(1.25);
  });
});

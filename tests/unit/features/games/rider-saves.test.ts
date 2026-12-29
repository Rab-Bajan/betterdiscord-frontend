// Saves exactly as each live version wrote them. Every stage that adds to the save adds one here; none may be changed.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySave, loadSave, writeSave, type RiderSave } from '../../../../src/features/games/rider/lib/shop';

const KEY = 'miskolcrider.save.v1';
const LIVE: { version: string; stored: string; loaded: Partial<RiderSave> }[] = [
  {
    version: 'before weapons',
    stored: '{"money":160000,"owned":["szinva","avas","bukk"],"current":"bukk"}',
    loaded: { money: 160000, owned: ['szinva', 'avas', 'bukk'], current: 'bukk' },
  },
  {
    version: 'with weapons',
    stored: '{"money":4800,"owned":["szinva","diosgyor","garadna"],"current":"garadna","weapons":["kopja","tuzijatek"],"weapon":"tuzijatek"}',
    loaded: { money: 4800, owned: ['szinva', 'diosgyor', 'garadna'], current: 'garadna', weapons: ['kopja', 'tuzijatek'], weapon: 'tuzijatek' },
  },
  {
    version: 'with gear',
    stored: '{"money":700,"owned":["szinva","tapolca"],"current":"tapolca","weapons":["kopja"],"weapon":null,"gear":{"tapolca":{"patko":3,"pancel":1},"szinva":{"taska":2}}}',
    loaded: { money: 700, owned: ['szinva', 'tapolca'], current: 'tapolca', weapons: ['kopja'], gear: { tapolca: { patko: 3, pancel: 1 }, szinva: { taska: 2 } } },
  },
  {
    version: 'with kitchen',
    stored: '{"money":50,"owned":["szinva"],"current":"szinva","weapons":[],"weapon":null,"gear":{},"kitchen":{"stock":{"zab":2,"repa":0,"alma":1,"mez":0},"cooked":3,"meal":{"speed":1.08,"left":100.35000000000001,"total":240}}}',
    loaded: { money: 50, kitchen: { stock: { zab: 2, repa: 0, alma: 1, mez: 0 }, cooked: 3, meal: { speed: 1.08, left: 100.35000000000001, total: 240 } } },
  },
  {
    version: 'with nitro',
    stored: '{"money":70,"owned":["szinva","bukk"],"current":"bukk","weapons":["ij"],"weapon":null,"nitro":{"tank":3,"power":1}}',
    loaded: { money: 70, owned: ['szinva', 'bukk'], current: 'bukk', weapons: ['ij'], weapon: null, nitro: { tank: 3, power: 1 } },
  },
  {
    version: 'with lab',
    stored: '{"money":10,"owned":["szinva","avas"],"current":"avas","weapons":[],"weapon":null,"gear":{},"kitchen":{"stock":{"zab":0,"repa":0,"alma":0,"mez":0},"cooked":0,"meal":null},"lab":{"samples":4,"levels":{"szinva":{"speed":5,"accel":5,"jump":5},"avas":{"speed":2,"accel":0,"jump":1}},"job":{"horse":"avas","stat":"jump","left":41.60000000000001}}}',
    loaded: { money: 10, owned: ['szinva', 'avas'], current: 'avas', lab: { samples: 4, levels: { szinva: { speed: 5, accel: 5, jump: 5 }, avas: { speed: 2, accel: 0, jump: 1 } }, job: { horse: 'avas', stat: 'jump', left: 41.60000000000001 } } },
  },
];

let stored: string | null;
beforeEach(() => {
  stored = null;
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === KEY ? stored : null), setItem: (_: string, v: string) => { stored = v; } });
});

describe('rider saves of earlier versions', () => {
  it.each(LIVE)('keeps everything from $version', ({ stored: old, loaded }) => {
    stored = old;
    expect(loadSave()).toEqual({ ...emptySave(), ...loaded });
    writeSave(loadSave());
    expect(loadSave()).toEqual({ ...emptySave(), ...loaded });
  });

  it('keeps sections of a newer version when an older one writes', () => {
    stored = '{"money":5,"owned":["szinva"],"current":"szinva","future":{"a":[1]}}';
    writeSave({ ...loadSave(), money: 9 });
    expect(JSON.parse(stored)).toMatchObject({ money: 9, future: { a: [1] } });
    stored = '{broken';
    writeSave({ ...emptySave(), money: 9 });
    expect(loadSave().money).toBe(9);
  });
});

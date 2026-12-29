import { describe, expect, it, vi } from 'vitest';
import type { Station } from '../../../../src/features/radio/types';
import { KLUBRADIO } from '../../../../src/features/radio/lib/klubradio';
import { LIBRARY_KEY, MAX_RECENTS, RadioLibrary } from '../../../../src/features/radio/lib/library';

const station = (id: string): Station => ({
  id, name: id, urls: [`https://example.com/${id}`], placeId: 'p', city: 'C', country: 'O', countryCode: 'HU', lat: 1, lon: 2
});
const storage = (initial?: string) => {
  const data = new Map(initial === undefined ? [] : [[LIBRARY_KEY, initial]]);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
};
const ids = (list: Station[]) => list.map((s) => s.id);

describe('RadioLibrary', () => {
  it('toggles favorites, persists them and notifies', () => {
    const store = storage();
    const lib = new RadioLibrary(store);
    const listener = vi.fn();
    const off = lib.subscribe(listener);
    const before = lib.getState();
    expect(lib.getState()).toBe(before);
    lib.toggleFavorite(station('a'));
    lib.toggleFavorite(station('b'));
    lib.toggleFavorite(station('a'));
    expect(ids(lib.getState().favorites)).toEqual(['b']);
    expect(listener).toHaveBeenCalledTimes(3);
    off();
    lib.toggleFavorite(station('c'));
    expect(listener).toHaveBeenCalledTimes(3);
    expect(ids(new RadioLibrary(store).getState().favorites)).toEqual(['c', 'b']);
  });

  it('keeps recents newest first, unique and bounded', () => {
    const lib = new RadioLibrary(storage());
    for (let i = 0; i < MAX_RECENTS + 5; i++) lib.addRecent(station(`s${i}`));
    lib.addRecent(station('s20'));
    expect(lib.getState().recents).toHaveLength(MAX_RECENTS);
    expect(ids(lib.getState().recents).slice(0, 2)).toEqual(['s20', 's34']);
    const same = lib.getState();
    lib.addRecent(station('s20'));
    expect(lib.getState()).toBe(same);
  });

  it('survives corrupt storage and drops only the bad entries', () => {
    for (const bad of ['{oops', 'null', '5', '[]', '{"favorites":7}']) {
      expect(new RadioLibrary(storage(bad)).getState()).toEqual({ favorites: [], recents: [] });
    }
    const mixed = JSON.stringify({ favorites: [null, { id: 'x' }, { ...station('h'), urls: ['http://insecure'] }, station('ok'), station('ok')] });
    expect(ids(new RadioLibrary(storage(mixed)).getState().favorites)).toEqual(['ok']);
    expect(new RadioLibrary(null).getState().recents).toEqual([]);
  });

  it('refreshes a stored Klubrádió from the code', () => {
    const old = JSON.stringify({ favorites: [{ ...KLUBRADIO, urls: ['https://old.example'] }] });
    expect(new RadioLibrary(storage(old)).getState().favorites).toEqual([KLUBRADIO]);
  });
});

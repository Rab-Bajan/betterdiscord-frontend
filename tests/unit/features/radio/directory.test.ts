import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error this project has no Node typings, and Vite cannot import a .gz file
import { readFileSync } from 'node:fs';
import { loadDirectory, parseDirectory, readStationFile } from '../../../../src/features/radio/lib/directory';
import { BUDAPEST_PLACE_ID, KLUBRADIO } from '../../../../src/features/radio/lib/klubradio';

const row = (id: string, name: string) => [id, name, [`example.com/${id}`], 'MP3', 128, ['pop']];
const DATA = {
  v: 1,
  countries: { HU: 'Magyarország', FJ: 'Fidzsi-szigetek', WS: 'Szamoa', DE: 'Németország' },
  places: [
    [BUDAPEST_PLACE_ID, 'Budapest', 'HU', 47.498, 19.04, [row('petofi', 'Petőfi Rádió'), row('retro', 'Retro Rádió')]],
    ['gyor', 'Győr', 'HU', 47.683, 17.635, [row('gyplus', 'Győr+ Rádió')]],
    ['suva', 'Suva', 'FJ', -18.14, 178.44, [row('fiji', 'Fiji One')]],
    ['apia', 'Apia', 'WS', -13.83, -171.76, [row('samoa', 'Samoa FM')]],
    ['berlin', 'Berlin', 'DE', 52.52, 13.41, [row('retro-de', 'Retro Rádió')]]
  ]
};
const dir = parseDirectory(DATA);
const label = (hits: ReturnType<typeof dir.search>) => hits.map((h) => (h.kind === 'place' ? h.place.id : h.station.id));

describe('parseDirectory', () => {
  it('builds full stations from the compact rows', () => {
    expect(dir.getStation('petofi')).toEqual({
      id: 'petofi', name: 'Petőfi Rádió', urls: ['https://example.com/petofi'], placeId: BUDAPEST_PLACE_ID, city: 'Budapest',
      country: 'Magyarország', countryCode: 'HU', lat: 47.498, lon: 19.04,
      codec: 'MP3', bitrate: 128, tags: ['pop']
    });
    expect(dir.getPlace('gyor')?.stations).toHaveLength(1);
  });

  it('puts Klubrádió first in Budapest, even without Budapest in the data', () => {
    expect(dir.getPlace(BUDAPEST_PLACE_ID)?.stations.map((s) => s.id)).toEqual(['klubradio', 'petofi', 'retro']);
    const empty = parseDirectory({ v: 1, countries: {}, places: [] });
    expect(empty.getPlace(KLUBRADIO.placeId)?.stations).toEqual([KLUBRADIO]);
    expect(empty.getStation('klubradio')).toBe(KLUBRADIO);
  });

  it('rejects a wrong file and skips bad rows', () => {
    for (const bad of [null, 'x', [], {}, { v: 2, countries: {}, places: [] }]) expect(() => parseDirectory(bad)).toThrow();
    const d = parseDirectory({
      v: 1, countries: {}, places: [
        null, ['a', 'A', 'DE', 91, 0, [row('1', 'x')]], ['b', 'B', 'DE', 0, 'x', []],
        ['c', 'C', 'DE', 1, 1, [null, ['2', 'no url', []], ['3', 'ok', ['example.com/3']]]]
      ]
    });
    expect(d.places.map((p) => p.id)).toEqual([BUDAPEST_PLACE_ID, 'c']);
    expect(d.getPlace('c')?.stations.map((s) => s.id)).toEqual(['3']);
  });
});

describe('search', () => {
  it('ignores accents, case and spacing', () => {
    expect(label(dir.search('PETOFI'))[0]).toBe('petofi');
    expect(label(dir.search('klub radio'))[0]).toBe('klubradio');
    expect(label(dir.search('gyor')).slice(0, 2)).toEqual(['gyor', 'gyplus']);
  });

  it('finds by country and by station plus town, Hungarian first among equals', () => {
    expect(label(dir.search('fidzsi'))).toEqual(['suva', 'fiji']);
    expect(label(dir.search('retro berlin'))).toEqual(['retro-de']);
    expect(label(dir.search('retro'))).toEqual(['retro', 'retro-de']);
  });

  it('respects the limit and handles empty or unknown queries', () => {
    expect(dir.search('r', 2)).toHaveLength(2);
    expect(dir.search('  ')).toEqual([]);
    expect(dir.search('qqqq')).toEqual([]);
  });
});

describe('nearestPlace', () => {
  it('works across the antimeridian', () => {
    expect(dir.nearestPlace(47.5, 19)?.id).toBe(BUDAPEST_PLACE_ID);
    expect(dir.nearestPlace(-17, -179.5)?.id).toBe('suva');
    expect(dir.nearestPlace(-14, 187)?.id).toBe('apia');
  });
});

describe('loadDirectory', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('retries after a failure and then caches', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 502 })
      .mockResolvedValue(new Response(JSON.stringify(DATA)));
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadDirectory()).rejects.toThrow('502');
    const first = await loadDirectory();
    expect(await loadDirectory()).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('readStationFile', () => {
  it('reads both gzipped and already unpacked data', async () => {
    const plain = JSON.stringify(DATA);
    const packed = new Blob([plain]).stream().pipeThrough(new CompressionStream('gzip'));
    expect(await readStationFile(new Response(packed))).toEqual(DATA);
    expect(await readStationFile(new Response(plain))).toEqual(DATA);
    await expect(readStationFile(new Response('<!doctype html>'))).rejects.toThrow();
  });
});

describe('the built public/radio/stations.json.gz', async () => {
  const raw = await readStationFile(new Response(readFileSync(new URL('../../../../public/radio/stations.json.gz', import.meta.url)))) as { places: [string, string, string, number, number, unknown[]][] };
  const built = parseDirectory(raw);

  it('loses no row in parsing and has unique ids', () => {
    const rows = raw.places.reduce((n, p) => n + p[5].length, 0);
    const stations = built.places.flatMap((p) => p.stations);
    expect(stations).toHaveLength(rows + 1); // + Klubrádió
    expect(new Set(stations.map((s) => s.id)).size).toBe(stations.length);
    expect(stations.every((s) => s.urls.every((u) => URL.canParse(u)))).toBe(true);
  });

  it('has Klubrádió once, first in Budapest', () => {
    const urls = built.places.flatMap((p) => p.stations).filter((s) => s.urls.some((u) => /\/\/[^/]*klubradio\.hu/.test(u)));
    expect(urls).toEqual([KLUBRADIO]);
    expect(built.getPlace(BUDAPEST_PLACE_ID)?.name).toBe('Budapest');
    expect(label(built.search('klubradio'))[0]).toBe('klubradio');
  });
});

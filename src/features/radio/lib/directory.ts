// Reads public/radio/stations.json.gz; the format is described in scripts/build-radio-stations.mjs.
import type { Place, SearchHit, Station, StationDirectory } from '../types';
import { BUDAPEST_PLACE_ID, KLUBRADIO } from './klubradio';

const DATA_URL = '/radio/stations.json.gz';

/** Lower case, no accents, punctuation turned into single spaces. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

function parseStation(row: unknown, place: Place): Station | null {
  if (!Array.isArray(row)) return null;
  const [id, name, urls, codec, bitrate, tags] = row as unknown[];
  if (!isText(id) || !isText(name) || !Array.isArray(urls)) return null;
  const streams = urls.filter((u): u is string => isText(u) && !/\s/.test(u)).map((u) => `https://${u}`);
  if (streams.length === 0) return null;
  const station: Station = {
    id, name, urls: streams, placeId: place.id, city: place.name,
    country: place.country, countryCode: place.countryCode, lat: place.lat, lon: place.lon
  };
  if (isText(codec)) station.codec = codec;
  if (typeof bitrate === 'number' && bitrate > 0) station.bitrate = bitrate;
  if (Array.isArray(tags) && tags.length > 0) station.tags = tags.filter(isText);
  return station;
}

function parsePlace(row: unknown, countries: Record<string, unknown>): Place | null {
  if (!Array.isArray(row)) return null;
  const [id, name, countryCode, lat, lon, stations] = row as unknown[];
  if (!isText(id) || !isText(name) || !isText(countryCode) || !Array.isArray(stations)) return null;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  const country = countries[countryCode];
  const place: Place = { id, name, country: isText(country) ? country : countryCode, countryCode, lat, lon, stations: [] };
  place.stations = stations.map((s) => parseStation(s, place)).filter((s) => s !== null);
  return place;
}

function withKlubradio(places: Place[]): Place[] {
  const budapest = places.find((p) => p.id === BUDAPEST_PLACE_ID);
  if (budapest) {
    budapest.stations = [KLUBRADIO, ...budapest.stations.filter((s) => s.id !== KLUBRADIO.id)];
    return places;
  }
  const { placeId: id, city: name, country, countryCode, lat, lon } = KLUBRADIO;
  return [{ id, name, country, countryCode, lat, lon, stations: [KLUBRADIO] }, ...places];
}

/** 0 = no match. `compact` lets "klub radio" find "Klubrádió". */
function scoreName(name: string, query: string, compact: string): number {
  if (name === query) return 100;
  const joined = name.replace(/ /g, '');
  if (joined === compact) return 95;
  if (name.startsWith(query)) return 80;
  if (joined.startsWith(compact)) return 75;
  if (name.includes(` ${query}`)) return 60;
  return name.includes(query) ? 40 : 0;
}

/** Throws when the file as a whole is not a station directory; single bad rows are skipped. */
export function parseDirectory(raw: unknown): StationDirectory {
  const data = raw as { v?: unknown; countries?: unknown; places?: unknown } | null;
  if (typeof data !== 'object' || data === null || data.v !== 1 || !Array.isArray(data.places)
    || typeof data.countries !== 'object' || data.countries === null) {
    throw new Error('Invalid radio station data');
  }
  const countries = data.countries as Record<string, unknown>;
  const places = withKlubradio(
    data.places.map((p) => parsePlace(p, countries)).filter((p) => p !== null && p.stations.length > 0) as Place[]
  );

  const placeById = new Map(places.map((p) => [p.id, p]));
  const stationById = new Map(places.flatMap((p) => p.stations.map((s) => [s.id, s] as const)));

  const rad = Math.PI / 180;
  const toVector = (lat: number, lon: number) =>
    [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)] as const;
  const index = places.map((place) => ({
    place,
    name: fold(place.name),
    country: fold(place.country),
    vector: toVector(place.lat, place.lon),
    stations: place.stations.map((station) => ({ station, name: fold(station.name) }))
  }));

  return {
    places,
    getPlace: (id) => placeById.get(id),
    getStation: (id) => stationById.get(id),

    search(query, limit = 30) {
      const q = fold(query);
      if (!q) return [];
      const compact = q.replace(/ /g, '');
      const words = q.split(' ');
      const hits: { hit: SearchHit; score: number }[] = [];
      for (const entry of index) {
        const { place } = entry;
        const home = place.countryCode === 'HU' ? 5 : 0;
        const where = `${entry.name} ${entry.country}`;
        const placeScore = Math.max(
          scoreName(entry.name, q, compact),
          entry.country.startsWith(q) ? 50 : 0,
          words.every((w) => where.includes(w)) ? 30 : 0
        );
        // More stations first among equals; the bonus stays below one score step.
        if (placeScore) hits.push({ hit: { kind: 'place', place }, score: placeScore + home + Math.min(4, place.stations.length / 50) });
        entry.stations.forEach(({ station, name }, rank) => {
          const score = scoreName(name, q, compact) || (words.every((w) => name.includes(w) || where.includes(w)) ? 20 : 0);
          // Stations are stored by popularity.
          if (score) hits.push({ hit: { kind: 'station', station }, score: score + home + 1 / (rank + 1) });
        });
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, limit).map((h) => h.hit);
    },

    nearestPlace(lat, lon) {
      const [x, y, z] = toVector(lat, lon);
      let best: Place | undefined;
      let bestDot = -Infinity;
      for (const { place, vector } of index) {
        const dot = x * vector[0] + y * vector[1] + z * vector[2];
        if (dot > bestDot) { bestDot = dot; best = place; }
      }
      return best;
    }
  };
}

/** Some servers send .gz files with Content-Encoding: gzip, and then the browser has already unpacked the body. */
export async function readStationFile(res: Response): Promise<unknown> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Response(bytes).body?.pipeThrough(new DecompressionStream('gzip'))).json();
}

let pending: Promise<StationDirectory> | null = null;

export function loadDirectory(): Promise<StationDirectory> {
  pending ??= fetch(DATA_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`Radio station data: HTTP ${res.status}`);
      return readStationFile(res);
    })
    .then(parseDirectory)
    .catch((e: unknown) => {
      pending = null; // the next call tries again
      throw e;
    });
  return pending;
}

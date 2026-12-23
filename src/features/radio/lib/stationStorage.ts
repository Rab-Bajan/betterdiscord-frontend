// localStorage access shared by the player and the library. Stored data is untrusted: it can be corrupt or old.
import type { Station } from '../types';
import { KLUBRADIO } from './klubradio';

export type RadioStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function browserStorage(): RadioStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function readJson(storage: RadioStorage | null, key: string): unknown {
  try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; }
}

export function writeJson(storage: RadioStorage | null, key: string, value: unknown): void {
  try { storage?.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: keep the in-memory state */ }
}

/** A usable station, or null. Klubrádió always comes from the code, so a stored copy cannot keep dead URLs. */
export function parseStoredStation(value: unknown): Station | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Partial<Record<keyof Station, unknown>>;
  if (s.id === KLUBRADIO.id) return KLUBRADIO;
  const texts = [s.id, s.name, s.placeId, s.city, s.country, s.countryCode];
  const optional = (v: unknown, type: string) => v === undefined || typeof v === type;
  const ok = texts.every((t) => typeof t === 'string') && s.id !== ''
    && Number.isFinite(s.lat) && Number.isFinite(s.lon)
    && Array.isArray(s.urls) && s.urls.length > 0
    && s.urls.every((u) => typeof u === 'string' && u.startsWith('https://'))
    && optional(s.codec, 'string') && optional(s.bitrate, 'number')
    && (s.tags === undefined || (Array.isArray(s.tags) && s.tags.every((t) => typeof t === 'string')))
    && (s.homepage === undefined || (typeof s.homepage === 'string' && /^https?:\/\//i.test(s.homepage)));
  return ok ? (value as Station) : null;
}

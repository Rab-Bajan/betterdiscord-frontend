// Pure helpers of the radio view.
import type { Place, PlayerState, Station } from '../types';

const AUTO_TUNE_KEY = 'sharkvoic_radio_autotune';
export function readAutoTune(): boolean {
  try { return localStorage.getItem(AUTO_TUNE_KEY) !== '0'; } catch { return true; }
}
export function saveAutoTune(on: boolean): void {
  try { localStorage.setItem(AUTO_TUNE_KEY, on ? '1' : '0'); } catch { /* nincs tárhely */ }
}

const deg = (value: number) => Math.abs(value).toFixed(2).replace('.', ',').padStart(5, '0');
/** "47,50° É · 19,04° K" */
export function formatCoords(lat: number, lon: number): string {
  return `${deg(lat)}° ${lat < 0 ? 'D' : 'É'} · ${deg(lon)}° ${lon < 0 ? 'Ny' : 'K'}`;
}

type Tuned = Pick<PlayerState, 'station' | 'status'>;

/** Globe let go over a town: its first station, unless we are already tuned there or the radio is meant to be silent. */
export function stationOnAim(place: Place, { station, status, suspended }: Tuned & Pick<PlayerState, 'suspended'>): Station | null {
  if (suspended || status === 'paused') return null;
  return station?.placeId === place.id && status !== 'idle' ? null : place.stations[0] ?? null;
}

/** Town clicked: always ends up playing; the town's current station is kept (resumed if it was silent). */
export function stationOnPick(place: Place, { station, status }: Tuned): Station | null {
  if (station?.placeId !== place.id) return place.stations[0] ?? null;
  return status === 'playing' || status === 'loading' ? null : station;
}

/** Previous / next station of the same town, wrapping around; null when there is nowhere to step. */
export function stepStation(place: Place | undefined, current: Station | null, delta: 1 | -1): Station | null {
  if (!place || !current) return null;
  const { stations } = place;
  const index = stations.findIndex((s) => s.id === current.id);
  if (index < 0) return stations.at(delta === 1 ? 0 : -1) ?? null;
  return stations.length < 2 ? null : stations[(index + delta + stations.length) % stations.length] ?? null;
}

export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof Element && !!target.closest('input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable=false])');

/** Space already means something on these. */
export const usesSpace = (target: EventTarget | null): boolean =>
  isTyping(target) || (target instanceof Element && !!target.closest('button, a[href], summary, [role=button], [role=radio], [role=switch]'));

export const SUSPENDED_TEXT = 'Hívás vagy süketítés miatt néma';

export function statusText({ status, error, suspended }: Pick<PlayerState, 'status' | 'error' | 'suspended'>): string {
  if (status === 'error') return error ?? 'Az állomás most nem elérhető';
  if (status === 'idle') return 'Leállítva';
  if (suspended) return SUSPENDED_TEXT;
  if (status === 'loading') return 'Kapcsolódás…';
  if (status === 'playing') return 'Élő adás';
  return 'Szüneteltetve';
}

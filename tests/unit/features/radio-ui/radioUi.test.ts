// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { formatCoords, isTyping, readAutoTune, saveAutoTune, stationOnAim, stationOnPick, statusText, stepStation, usesSpace } from '../../../../src/features/radio/components/radioUi';
import type { Place, Station } from '../../../../src/features/radio/types';

const station = (id: string, placeId: string): Station =>
  ({ id, name: id, urls: ['https://x/' + id], placeId, city: placeId, country: 'X', countryCode: 'XX', lat: 0, lon: 0 });
const town = (id: string, ...ids: string[]): Place =>
  ({ id, name: id, country: 'X', countryCode: 'XX', lat: 0, lon: 0, stations: ids.map((s) => station(s, id)) });
const bp = town('bp', 'a', 'b', 'c');
const [a, b, c] = bp.stations as [Station, Station, Station];

describe('tuning', () => {
  it('aiming starts the first station, but never retunes the town already loaded', () => {
    expect(stationOnAim(bp, { station: null, status: 'idle', suspended: false })).toBe(a);
    expect(stationOnAim(bp, { station: station('z', 'wien'), status: 'playing', suspended: false })).toBe(a);
    expect(stationOnAim(bp, { station: b, status: 'playing', suspended: false })).toBeNull();
    expect(stationOnAim(bp, { station: b, status: 'paused', suspended: false })).toBeNull();
    expect(stationOnAim(bp, { station: b, status: 'idle', suspended: false })).toBe(a); // only remembered from last time
  });
  it('aiming never wakes a radio that is paused or suspended', () => {
    const other = station('z', 'wien');
    expect(stationOnAim(bp, { station: other, status: 'paused', suspended: false })).toBeNull();
    expect(stationOnAim(bp, { station: other, status: 'paused', suspended: true })).toBeNull();
    expect(stationOnAim(bp, { station: null, status: 'idle', suspended: true })).toBeNull();
  });
  it('clicking always ends up playing and keeps the station of that town', () => {
    expect(stationOnPick(bp, { station: null, status: 'idle' })).toBe(a);
    expect(stationOnPick(bp, { station: b, status: 'loading' })).toBeNull();
    expect(stationOnPick(bp, { station: b, status: 'paused' })).toBe(b);
    expect(stationOnPick(bp, { station: b, status: 'error' })).toBe(b);
  });
  it('steps inside the town and wraps', () => {
    expect(stepStation(bp, a, 1)).toBe(b);
    expect(stepStation(bp, a, -1)).toBe(c);
    expect(stepStation(bp, c, 1)).toBe(a);
    expect(stepStation(town('x', 'only'), station('only', 'x'), 1)).toBeNull();
    expect(stepStation(bp, station('not-listed', 'bp'), -1)).toBe(c);
    expect(stepStation(undefined, a, 1)).toBeNull();
  });
});

it('formats coordinates in Hungarian', () => {
  expect(formatCoords(47.4979, 19.0402)).toBe('47,50° É · 19,04° K');
  expect(formatCoords(-3.1, -60)).toBe('03,10° D · 60,00° Ny');
});

it('never takes keys from fields, nor space from buttons', () => {
  document.body.innerHTML = '<input id="t"><input id="r" type="range"><button><i id="b"></i></button><div contenteditable="true"><p id="e"></p></div><p id="p"></p>';
  const el = (id: string) => document.getElementById(id);
  expect(['t', 'r', 'b', 'e', 'p'].map((id) => isTyping(el(id)))).toEqual([true, false, false, true, false]);
  expect(['t', 'r', 'b', 'e', 'p'].map((id) => usesSpace(el(id)))).toEqual([true, false, true, true, false]);
  expect(isTyping(null)).toBe(false);
});

it('remembers the auto-tune switch, on by default', () => {
  localStorage.clear();
  expect(readAutoTune()).toBe(true);
  saveAutoTune(false);
  expect(readAutoTune()).toBe(false);
});

it('an error outranks suspension in the status line', () => {
  expect(statusText({ status: 'error', error: 'Baj van', suspended: true })).toBe('Baj van');
  expect(statusText({ status: 'playing', error: null, suspended: true })).toContain('néma');
});

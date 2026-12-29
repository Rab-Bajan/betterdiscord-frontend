import { describe, expect, it } from 'vitest';
import worldText from '../../../../public/radio/world.json?raw';
import { RAD, angleBetween, latLonToVec, slerp, sunDirection, vecToLatLon, wrapLon } from '../../../../src/features/radio/lib/globe/geo';
import { parseChannels } from '../../../../src/features/radio/lib/globe/theme';
import { createView, degreesPerPixel, flightDip, pickNearest, project } from '../../../../src/features/radio/lib/globe/view';
import { decodeLine, encodeLine, isMapEdge, simplify, toSegments, type Line, type WorldFile } from '../../../../src/features/radio/lib/globe/world';

const BUDAPEST = { lat: 47.4979, lon: 19.0402 };
const SYDNEY = { lat: -33.87, lon: 151.21 };
const flat = (...places: { lat: number; lon: number }[]) => new Float32Array(places.flatMap((p) => latLonToVec(p.lat, p.lon)));

describe('sphere math', () => {
  it('round-trips lat/lon', () => {
    for (const place of [BUDAPEST, SYDNEY, { lat: 0, lon: -179.5 }]) {
      const back = vecToLatLon(latLonToVec(place.lat, place.lon));
      expect(back.lat).toBeCloseTo(place.lat, 8);
      expect(back.lon).toBeCloseTo(place.lon, 8);
    }
  });

  it('wraps longitudes into [-180, 180)', () => {
    expect([180, 190, -190, 540, 19].map(wrapLon)).toEqual([-180, -170, 170, -180, 19]);
  });

  it('interpolates along the great circle, also across the antimeridian and between antipodes', () => {
    const mid = vecToLatLon(slerp(latLonToVec(0, 170), latLonToVec(0, -170), 0.5));
    expect(Math.abs(mid.lon)).toBeCloseTo(180, 6);
    const a = latLonToVec(47, 19);
    const b = latLonToVec(-47, -161);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const p = slerp(a, b, t);
      expect(Math.hypot(...p)).toBeCloseTo(1, 6);
      expect(angleBetween(a, p)).toBeCloseTo(t * Math.PI, 4);
    }
  });

  it('puts the sun where the almanac does', () => {
    const june = vecToLatLon(sunDirection(new Date('2024-06-20T12:00:00Z')));
    expect(june.lat).toBeCloseTo(23.4, 0);
    expect(Math.abs(june.lon)).toBeLessThan(2);
    const december = vecToLatLon(sunDirection(new Date('2024-12-21T00:00:00Z')));
    expect(december.lat).toBeCloseTo(-23.4, 0);
    expect(Math.abs(december.lon)).toBeGreaterThan(177);
  });
});

describe('view and picking', () => {
  const view = createView(BUDAPEST.lat, BUDAPEST.lon, 1, 1000, 800);

  it('puts the view centre mid-container with north up and east right', () => {
    const center = project(view, latLonToVec(BUDAPEST.lat, BUDAPEST.lon))!;
    expect(center.x).toBeCloseTo(500);
    expect(center.y).toBeCloseTo(400);
    expect(project(view, latLonToVec(BUDAPEST.lat + 5, BUDAPEST.lon))!.y).toBeLessThan(400);
    expect(project(view, latLonToVec(BUDAPEST.lat, BUDAPEST.lon + 5))!.x).toBeGreaterThan(500);
  });

  it('fits the globe to the shorter side at zoom 1', () => {
    for (const [width, height] of [[1000, 800], [390, 800]] as const) {
      const v = createView(0, 0, 1, width, height);
      const limb = v.focal / Math.sqrt(v.distance ** 2 - 1);
      expect(limb).toBeCloseTo(0.4 * Math.min(width, height), 6);
    }
  });

  it('degreesPerPixel matches the projection', () => {
    const v = createView(10, 20, 20, 1000, 800);
    const moved = project(v, latLonToVec(10 + degreesPerPixel(v) * 10, 20))!;
    expect(400 - moved.y).toBeCloseTo(10, 1);
  });

  it('picks the nearest dot in range and never one on the far side', () => {
    const near = { lat: BUDAPEST.lat + 1, lon: BUDAPEST.lon };
    const antipode = { lat: -BUDAPEST.lat, lon: BUDAPEST.lon - 180 };
    expect(pickNearest(flat(antipode, near, BUDAPEST), view, 500, 400, 20)).toBe(2);
    expect(pickNearest(flat(antipode), view, 500, 400, 50)).toBe(-1);
    expect(pickNearest(flat(BUDAPEST), view, 530, 400, 20)).toBe(-1);
    expect(pickNearest(new Float32Array(0), view, 500, 400, 20)).toBe(-1);
  });

  it('pulls back only when a flight is long for its zoom', () => {
    expect(flightDip(0.02, 20, 20)).toBe(0);
    expect(flightDip(2, 20, 20)).toBeCloseTo(Math.log(20));
  });
});

describe('outlines', () => {
  it('round-trips the quantized format and drops repeated points', () => {
    const line: Line = [[19.04, 47.5], [19.041, 47.501], [18.5, -3.25]];
    expect(decodeLine(encodeLine(line, 100), 100)).toEqual([[19.04, 47.5], [18.5, -3.25]]);
  });

  it('simplifies straight runs, keeps corners and closed rings', () => {
    expect(simplify([[0, 0], [1, 0.001], [2, 0], [2, 2]], 0.01)).toEqual([[0, 0], [2, 0], [2, 2]]);
    const ring: Line = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    expect(simplify(ring, 0.01)).toEqual(ring);
  });

  it('skips map-edge cuts and keeps long lines on the surface', () => {
    expect(isMapEdge([180, 70], [180, 65])).toBe(true);
    expect(isMapEdge([179, 70], [180, 65])).toBe(false);
    expect(toSegments([[[-180, -90], [180, -90]]])).toHaveLength(0);
    const parallel = toSegments([[[-120, 49], [-95, 49]]]);
    expect(parallel.length / 6).toBe(13);
    for (let i = 1; i < parallel.length; i += 3) expect(parallel[i]).toBeCloseTo(Math.sin(49 * RAD), 5);
  });

  it('ships a valid, small world.json with Hungary in place', () => {
    expect(worldText.length).toBeLessThan(600_000);
    const world = JSON.parse(worldText) as WorldFile;
    for (const line of [...world.land, ...world.borders, ...world.home].map((data) => decodeLine(data, world.scale))) {
      for (const [lon, lat] of line) expect(Math.abs(lon) <= 180 && Math.abs(lat) <= 90).toBe(true);
    }
    const home = world.home.flatMap((data) => decodeLine(data, world.scale));
    expect(Math.min(...home.map((p) => p[0]))).toBeCloseTo(16.1, 0);
    expect(Math.max(...home.map((p) => p[1]))).toBeCloseTo(48.5, 0);
  });
});

it('parses theme channels', () => {
  expect(parseChannels(' 255 0 51 ')).toEqual([1, 0, 0.2]);
  expect(parseChannels('')).toBeNull();
  expect(parseChannels('#fff')).toBeNull();
});

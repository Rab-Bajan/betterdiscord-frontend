// Pure sphere math. World frame: +Y north pole, +Z lat 0 / lon 0, +X lat 0 / lon 90E. Angles in degrees unless named *Rad.

export type Vec3 = [number, number, number];

export const RAD = Math.PI / 180;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Into [-180, 180). */
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function latLonToVec(lat: number, lon: number): Vec3 {
  const c = Math.cos(lat * RAD);
  return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)];
}

export function vecToLatLon([x, y, z]: Vec3): { lat: number; lon: number } {
  return { lat: Math.atan2(y, Math.hypot(x, z)) / RAD, lon: Math.atan2(x, z) / RAD };
}

export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.acos(clamp(dot(a, b), -1, 1));
}

/** Point at fraction t of the great circle from a to b (unit vectors). */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const angle = angleBetween(a, b);
  if (angle < 1e-6) return b;
  if (Math.PI - angle < 1e-4) {
    // Antipodes have no unique great circle: go through a point 90 degrees from both.
    const mid: Vec3 = Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const along = dot(mid, a);
    const m: Vec3 = [mid[0] - along * a[0], mid[1] - along * a[1], mid[2] - along * a[2]];
    const length = Math.hypot(...m);
    const via: Vec3 = [m[0] / length, m[1] / length, m[2] / length];
    return t < 0.5 ? slerp(a, via, t * 2) : slerp(via, b, t * 2 - 1);
  }
  const wa = Math.sin((1 - t) * angle) / Math.sin(angle);
  const wb = Math.sin(t * angle) / Math.sin(angle);
  return [wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]];
}

/** Direction of the sun (low-precision almanac formula, well under 1 degree of error). */
export function sunDirection(date: Date): Vec3 {
  const days = date.getTime() / 86_400_000 - 10957.5; // since J2000
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const ecliptic = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = 23.439 * RAD;
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / RAD;
  const siderealDegrees = 280.46061837 + 360.98564736629 * days;
  return latLonToVec(Math.asin(Math.sin(tilt) * Math.sin(ecliptic)) / RAD, wrapLon(rightAscension - siderealDegrees));
}

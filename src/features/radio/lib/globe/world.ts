// Outline geometry. No runtime imports from outside this folder: scripts/build-radio-world.mjs loads this file directly in Node.

/** A line as [lon, lat] degrees. */
export type Line = [number, number][];

/** public/radio/world.json: lines as [lon0, lat0, dLon, dLat, ...] integers in 1/scale degrees. */
export interface WorldFile {
  scale: number;
  /** Closed land rings (lakes that are holes included, fill even-odd). */
  land: number[][];
  borders: number[][];
  /** Closed rings of Hungary. */
  home: number[][];
}

export function encodeLine(line: Line, scale: number): number[] {
  const out: number[] = [];
  let px = 0;
  let py = 0;
  for (const [lon, lat] of line) {
    const x = Math.round(lon * scale);
    const y = Math.round(lat * scale);
    if (out.length && x === px && y === py) continue;
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

export function decodeLine(data: number[], scale: number): Line {
  const line: Line = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < data.length; i += 2) {
    x += data[i]!;
    y += data[i + 1]!;
    line.push([x / scale, y / scale]);
  }
  return line;
}

/** Douglas-Peucker; tolerance in degrees of latitude. Endpoints are kept, so closed rings stay closed. */
export function simplify(line: Line, tolerance: number): Line {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    const [ax, ay] = line[from]!;
    const shrink = Math.cos((ay * Math.PI) / 180);
    const bx = (line[to]![0] - ax) * shrink;
    const by = line[to]![1] - ay;
    const lengthSquared = bx * bx + by * by;
    let worst = tolerance;
    let split = -1;
    for (let i = from + 1; i < to; i++) {
      const x = (line[i]![0] - ax) * shrink;
      const y = line[i]![1] - ay;
      const t = lengthSquared ? Math.min(1, Math.max(0, (x * bx + y * by) / lengthSquared)) : 0;
      const distance = Math.hypot(x - t * bx, y - t * by);
      if (distance > worst) {
        worst = distance;
        split = i;
      }
    }
    if (split >= 0) {
      keep[split] = 1;
      stack.push([from, split], [split, to]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/** Map-edge cuts (antimeridian, south pole) that close a polygon on a flat map but are not coast. */
export function isMapEdge(a: [number, number], b: [number, number]): boolean {
  return (Math.abs(a[0]) > 179.98 && Math.abs(b[0]) > 179.98) || (a[1] < -89.9 && b[1] < -89.9);
}

/** Segment list [ax ay az bx by bz ...] on the unit sphere; long segments are split so they follow the surface. */
export function toSegments(lines: Line[], maxStep = 2): Float32Array {
  const out: number[] = [];
  const rad = Math.PI / 180;
  const push = (lon: number, lat: number) => {
    const c = Math.cos(lat * rad);
    out.push(c * Math.sin(lon * rad), Math.sin(lat * rad), c * Math.cos(lon * rad));
  };
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      if (isMapEdge(a, b)) continue;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / maxStep));
      for (let s = 0; s < steps; s++) {
        push(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps);
        push(a[0] + ((b[0] - a[0]) * (s + 1)) / steps, a[1] + ((b[1] - a[1]) * (s + 1)) / steps);
      }
    }
  }
  return new Float32Array(out);
}

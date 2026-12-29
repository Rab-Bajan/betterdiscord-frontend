export interface Rng {
  rand(): number;
  rr(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
}

/** Seeded RNG (mulberry32), so every session builds the same city. */
export function createRng(seed: number): Rng {
  let a = seed | 0;
  const rand = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    rand,
    rr: (lo, hi) => lo + (hi - lo) * rand(),
    pick: (arr) => arr[Math.floor(rand() * arr.length)]!,
  };
}

/** RNG of one city block or road segment, so it looks the same however large the map is. */
export const blockRng = (ix: number, iz: number, salt = 0): Rng =>
  createRng(Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(salt, 83492791) ^ 1984);

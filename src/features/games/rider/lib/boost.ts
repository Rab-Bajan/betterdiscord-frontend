// The only place where bonuses from horses, gear, food and the like combine.
export const TOP_SPEED = 75; // m/s, all bonuses and sprint together

/** Multipliers. */
export interface Boost { speed: number; accel: number; jump: number; turn: number; grip: number; pay: number; combo: number }

export const NO_BOOST: Readonly<Boost> = { speed: 1, accel: 1, jump: 1, turn: 1, grip: 1, pay: 1, combo: 1 };

/** Product per key; a part leaves out what it does not change. */
export function mixBoosts(...parts: Partial<Boost>[]): Boost {
  const mix = { ...NO_BOOST };
  for (const part of parts) for (const key of Object.keys(mix) as (keyof Boost)[]) mix[key] *= part[key] ?? 1;
  return mix;
}

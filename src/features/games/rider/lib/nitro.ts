// Nitro: a tank of seconds that hits refill, and the upgrades for it. One set for all horses.
import type { Boost } from './boost';
import { spend } from './shop';
import type { RiderSave } from './shop';

/** Seconds of burning a full tank holds, by level. */
export const TANKS = [{ seconds: 2, price: 0 }, { seconds: 3, price: 20_000 }, { seconds: 4, price: 80_000 }, { seconds: 6, price: 250_000 }] as const;
/** Top speed multiplier while burning, by level. */
export const POWERS = [{ speed: 1.3, price: 0 }, { speed: 1.4, price: 50_000 }, { speed: 1.5, price: 200_000 }] as const;
/** Seconds of nitro a hit gives back. */
export const REFILL = { ped: 0.4, car: 0.8, plane: 2 } as const;
const ACCEL = 2;
const PARTS = { tank: TANKS, power: POWERS };

/** Bought levels. */
export interface NitroSave { tank: number; power: number }
export type NitroPart = keyof NitroSave;

export function parseNitro(raw: unknown): NitroSave {
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const level = (part: NitroPart): number => PARTS[part].findIndex((_, i) => i === s[part]);
  return { tank: Math.max(0, level('tank')), power: Math.max(0, level('power')) };
}

/** Buys the next level; false if there is none or the money is short. */
export function buyNitro(save: RiderSave, part: NitroPart): boolean {
  const next = PARTS[part][save.nitro[part] + 1];
  if (!next || !spend(save, next.price)) return false;
  save.nitro[part]++;
  return true;
}

/** What burning nitro adds. */
export const nitroBoost = ({ power }: NitroSave): Partial<Boost> => ({ speed: POWERS[power]!.speed, accel: ACCEL });

/** The tank of one game: full at the start, not saved. `upgrades` is read live, so a purchase counts at once. */
export function createNitro(upgrades: NitroSave) {
  const seconds = () => TANKS[upgrades.tank]!.seconds;
  const nitro = {
    /** 0..1 */
    level: 1,
    active: false,
    /** Burns while `held` and there is something left; returns whether it does. */
    update(dt: number, held: boolean): boolean {
      nitro.active = held && nitro.level > 0;
      if (nitro.active) nitro.level = Math.max(0, nitro.level - dt / seconds());
      return nitro.active;
    },
    refill(amount: number): void { nitro.level = Math.min(1, nitro.level + amount / seconds()); },
    fill(): void { nitro.level = 1; },
  };
  return nitro;
}

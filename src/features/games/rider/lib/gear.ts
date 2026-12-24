// Horse equipment: catalogue, save section, effects and colours. Every horse has its own set, in three levels.
import type { Boost } from './boost';
import { HORSES, spend, tackOf } from './shop';
import type { RiderSave, Tack } from './shop';

export type GearId = 'patko' | 'kantar' | 'nyereg' | 'taska' | 'pancel';
export type GearLevel = 0 | 1 | 2 | 3;
export type GearLevels = Partial<Record<GearId, GearLevel>>;

export interface GearDef { id: GearId; name: string; text: string; /** By level, 1 first. */ prices: readonly number[] }

export const GEAR: readonly GearDef[] = [
  { id: 'patko', name: 'Patkó', text: 'Magasabb ugrás, jobb tapadás a falon.', prices: [3000, 15000, 60000] },
  { id: 'kantar', name: 'Kantár', text: 'Gyorsabb fordulás az A / D gombbal.', prices: [2000, 10000, 40000] },
  { id: 'nyereg', name: 'Nyereg', text: 'Több idő a következő kombó-találatig.', prices: [4000, 20000, 80000] },
  { id: 'taska', name: 'Nyeregtáska', text: 'Több pénz minden találatért.', prices: [5000, 25000, 100000] },
  { id: 'pancel', name: 'Páncél', text: 'Tapolca is fellöki benne az autókat.', prices: [25000, 75000, 200000] },
];

// By level, 0 first.
const JUMP = [1, 1.05, 1.1, 1.15], GRIP = [1, 1.35, 1.7, 2], TURN = [1, 1.1, 1.2, 1.3];
const COMBO = [1, 3.6 / 3, 4.3 / 3, 5 / 3], PAY = [1, 1.1, 1.15, 1.2], CAR_PAY = [1, 1, 1.1, 1.2];

export const levelOf = (gear: GearLevels | undefined, id: GearId): GearLevel => gear?.[id] ?? 0;

export function gearBoost(gear?: GearLevels): Partial<Boost> {
  const shoes = levelOf(gear, 'patko');
  return { jump: JUMP[shoes], grip: GRIP[shoes], turn: TURN[levelOf(gear, 'kantar')], combo: COMBO[levelOf(gear, 'nyereg')], pay: PAY[levelOf(gear, 'taska')] };
}

/** What a car pays more in this armour. */
export const carPay = (gear?: GearLevels): number => CAR_PAY[levelOf(gear, 'pancel')]!;

const rank = (horseId: string): number => HORSES.findIndex((h) => h.id === horseId);

/** Diósgyőr and every dearer horse can shove parked cars; armour lets in the one before it. */
export const canShoveCars = (horseId: string, gear?: GearLevels): boolean =>
  rank(horseId) >= rank(levelOf(gear, 'pancel') ? 'tapolca' : 'diosgyor');

const percent = (x: number): string => `+${Math.round((x - 1) * 100)}%`;

/** What a level does for this horse, for the shop. */
export function gearEffect(id: GearId, level: 1 | 2 | 3, horseId: string): string {
  switch (id) {
    case 'patko': return `ugrás ${percent(JUMP[level]!)}, tapadás ${percent(GRIP[level]!)}`;
    case 'kantar': return `fordulás ${percent(TURN[level]!)}`;
    case 'nyereg': return `kombó ${(COMBO[level]! * 3).toLocaleString('hu-HU')} mp-ig`;
    case 'taska': return `pénz ${percent(PAY[level]!)}`;
    case 'pancel': {
      if (!canShoveCars(horseId, { pancel: level })) return 'csak dísz, ez a ló ebben sem lök fel autót';
      if (level > 1) return `autókért ${percent(CAR_PAY[level]!)}`;
      return canShoveCars(horseId) ? 'csak dísz, ez a ló enélkül is fellöki az autókat' : 'fellöki az autókat';
    }
  }
}

/** localStorage is user-editable: keeps only known horses, known items and whole levels, never throws. */
export function parseGear(raw: unknown): RiderSave['gear'] {
  const at = (from: unknown, key: string): unknown => (typeof from === 'object' && from !== null ? (from as Record<string, unknown>)[key] : undefined);
  const out: RiderSave['gear'] = {}, stored = at(raw, 'gear');
  for (const horse of HORSES) for (const { id } of GEAR) {
    const level = at(at(stored, horse.id), id);
    if (level === 1 || level === 2 || level === 3) (out[horse.id] ??= {})[id] = level;
  }
  return out;
}

/** Buys the next level for an owned horse. False, with `save` unchanged, when there is none or it is unaffordable. */
export function buyGear(save: RiderSave, horseId: string, id: GearId): boolean {
  const level = levelOf(save.gear[horseId], id), price = GEAR.find((g) => g.id === id)!.prices[level];
  if (price === undefined || !save.owned.includes(horseId) || !spend(save, price)) return false;
  (save.gear[horseId] ??= {})[id] = (level + 1) as GearLevel;
  return true;
}

/** Metal of each level: horseshoes, buckles, armour. */
export const GEAR_METAL = [0xd8dade, 0xb0733a, 0xeef2f7, 0xffc53a] as const;
const LEATHER = [0, 0x9a5a2b, 0x7a1420, 0x14306b] as const; // no horse has these on its own tack
const CLOTH = [0, 0x2f6b3f, 0xe6dcc6, 0xc08a1c] as const;

/** Colours the horse wears: its own tack until a better one is bought. */
export function gearTack(horseId: string, gear?: GearLevels): { bridle: number; metal: number; saddle: number; cloth: number } {
  const own: Tack = tackOf(horseId), bridle = levelOf(gear, 'kantar'), saddle = levelOf(gear, 'nyereg');
  return {
    bridle: bridle ? LEATHER[bridle] : own.leather, metal: bridle ? GEAR_METAL[bridle] : own.metal,
    saddle: saddle ? LEATHER[saddle] : own.leather, cloth: saddle ? CLOTH[saddle] : own.cloth,
  };
}

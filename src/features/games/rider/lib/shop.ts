// Horse catalogue and save game.
import { RIDER_SAVE_KEY } from '../../../../config/storageKeys';
import type { HorseDef, WeaponDef, WeaponId } from '../types';
import { parseGear } from './gear';
import type { GearLevels } from './gear';
import { parseKitchen } from './kitchen';
import type { Kitchen } from './kitchen';
import { parseNitro, type NitroSave } from './nitro';
import { parseLab } from './lab';
import type { Lab } from './lab';

const DEFAULT_HORSE: HorseDef = { id: 'szinva', name: 'Szinva', price: 0, maxSpeed: 14, accel: 8, jump: 6, color: 0x6b4423, mane: 0x2a1a0e, scale: 1 };
export const HORSES: readonly HorseDef[] = [
  DEFAULT_HORSE,
  { id: 'avas', name: 'Avas', price: 2000, maxSpeed: 17, accel: 10, jump: 7, color: 0x3b2a1e, mane: 0x111111, scale: 1.05 },
  { id: 'tapolca', name: 'Tapolca', price: 6000, maxSpeed: 20, accel: 12, jump: 8, color: 0xc8a27a, mane: 0xf1e3c6, scale: 1 },
  { id: 'diosgyor', name: 'Diósgyőr', price: 15000, maxSpeed: 24, accel: 14, jump: 9, color: 0x1c1c1c, mane: 0x0a0a0a, scale: 1.1 },
  { id: 'lillafured', name: 'Lillafüred', price: 35000, maxSpeed: 28, accel: 17, jump: 10, color: 0xe8e4dc, mane: 0xbdb6a8, scale: 1.05 },
  { id: 'bukk', name: 'Bükk', price: 80000, maxSpeed: 34, accel: 20, jump: 12, color: 0x7a3b1a, mane: 0x3a1a08, scale: 1.2 },
  { id: 'hamor', name: 'Hámor', price: 150000, maxSpeed: 38, accel: 23, jump: 13, color: 0x4a5a6b, mane: 0xd3dbe2, scale: 1.15 },
  { id: 'szentlelek', name: 'Szentlélek', price: 300000, maxSpeed: 42, accel: 26, jump: 14, color: 0xc8811f, mane: 0xfff4d8, scale: 1.2, wings: { climb: 10, seconds: 5 } },
  { id: 'garadna', name: 'Garadna', price: 600000, maxSpeed: 46, accel: 30, jump: 15, color: 0x0f3f44, mane: 0x2fd6bd, scale: 1.25, wings: { climb: 12, seconds: 8 } },
];
export const horseById = (id: string): HorseDef => HORSES.find((h) => h.id === id) ?? DEFAULT_HORSE;

/** In the order of the keys 1-3. */
export const WEAPONS: readonly WeaponDef[] = [
  { id: 'kopja', name: 'Kopja', price: 5000, text: 'Közelre, vágta közben döfj vele.', cooldown: 0.7, ranged: false },
  { id: 'ij', name: 'Íj', price: 40000, text: 'Messzire lő, a nyíl kicsit esik. Távolabbi találat többet ér.', cooldown: 0.9, ranged: true },
  { id: 'tuzijatek', name: 'Tűzijáték-vető', price: 200000, text: 'Nagyon messzire lő, és mindenkit eltalál a robbanás körül.', cooldown: 2, ranged: true },
];

/** Colours of the bridle, reins and saddle, the saddle cloth and the bit. */
export interface Tack { leather: number; cloth: number; metal: number }
const PLAIN_TACK: Tack = { leather: 0x4a2a16, cloth: 0x8c1d24, metal: 0xd8dade };
const TACK: Readonly<Record<string, Tack>> = {
  hamor: { leather: 0x17181b, cloth: 0xe2641a, metal: 0xd8dade },
  szentlelek: { leather: 0xe9e1d0, cloth: 0x1f3f9e, metal: 0xe8b94a },
  garadna: { leather: 0x1b1020, cloth: 0x6a2fb0, metal: 0xe8b94a },
};
export const tackOf = (id: string): Tack => TACK[id] ?? PLAIN_TACK;

export const fmt = (n: number): string => Math.round(n).toLocaleString('hu-HU') + ' Ft';

export interface RiderSave {
  money: number; owned: string[]; current: string;
  weapons: WeaponId[];
  /** The one in hand. */
  weapon: WeaponId | null;
  /** Equipment by horse id; what is missing is level 0. */
  gear: Record<string, GearLevels>;
  kitchen: Kitchen;
  nitro: NitroSave;
  lab: Lab;
}

/** localStorage is user-editable: the parsers keep only well-formed values and never throw. */
const record = (raw: unknown): Record<string, unknown> => (typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {});

function parseHorses(raw: unknown): Pick<RiderSave, 'owned' | 'current'> {
  const s = record(raw), stored: unknown[] = Array.isArray(s.owned) ? s.owned : [];
  const owned = HORSES.map((h) => h.id).filter((id) => id === DEFAULT_HORSE.id || stored.includes(id));
  return { owned, current: owned.find((id) => id === s.current) ?? DEFAULT_HORSE.id };
}

function parseWeapons(raw: unknown): Pick<RiderSave, 'weapons' | 'weapon'> {
  const s = record(raw), stored: unknown[] = Array.isArray(s.weapons) ? s.weapons : [];
  const weapons = WEAPONS.map((w) => w.id).filter((id) => stored.includes(id));
  return { weapons, weapon: weapons.find((id) => id === s.weapon) ?? null };
}

function parseSave(raw: unknown): RiderSave {
  const { money } = record(raw);
  return {
    money: typeof money === 'number' && Number.isFinite(money) && money >= 0 ? Math.floor(money) : 0,
    ...parseHorses(raw),
    ...parseWeapons(raw),
    gear: parseGear(raw),
    kitchen: parseKitchen(raw),
    nitro: parseNitro(record(raw).nitro),
    lab: parseLab(raw),
  };
}

export const emptySave = (): RiderSave => parseSave(null);

function readStored(): unknown {
  try { return JSON.parse(localStorage.getItem(RIDER_SAVE_KEY) ?? 'null'); } catch { return null; /* corrupt or blocked: fresh save */ }
}

export const loadSave = (): RiderSave => parseSave(readStored());

/** Merges over what is stored, so an older version keeps the sections it does not know. */
export function writeSave(save: RiderSave): void {
  try { localStorage.setItem(RIDER_SAVE_KEY, JSON.stringify({ ...record(readStored()), ...save })); } catch { /* storage full or disabled */ }
}

/** Takes the price off the money, or returns false if there is not enough. Like every purchase it leaves saving to the caller. */
export function spend(save: RiderSave, price: number): boolean {
  if (save.money < price) return false;
  save.money -= price;
  return true;
}

/** Buy or select. Changes `save` unless the horse is unaffordable. */
export function tryBuy(save: RiderSave, { id, price }: HorseDef): 'select' | 'buy' | 'poor' {
  const owned = save.owned.includes(id);
  if (!owned) {
    if (!spend(save, price)) return 'poor';
    save.owned.push(id);
  }
  save.current = id;
  return owned ? 'select' : 'buy';
}

/** Buy and take in hand; an owned one is only taken in hand. Changes `save` unless it is unaffordable. */
export function tryBuyWeapon(save: RiderSave, { id, price }: WeaponDef): 'select' | 'buy' | 'poor' {
  const owned = save.weapons.includes(id);
  if (!owned) {
    if (!spend(save, price)) return 'poor';
    save.weapons.push(id);
  }
  save.weapon = id;
  return owned ? 'select' : 'buy';
}

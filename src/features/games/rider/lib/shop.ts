// Horse catalogue and save game.
import { RIDER_SAVE_KEY } from '../../../../config/storageKeys';
import type { HorseDef, WeaponDef, WeaponId } from '../types';

const DEFAULT_HORSE: HorseDef = { id: 'szinva', name: 'Szinva', price: 0, maxSpeed: 14, accel: 8, jump: 6, color: 0x6b4423, mane: 0x2a1a0e, scale: 1 };
export const HORSES: readonly HorseDef[] = [
  DEFAULT_HORSE,
  { id: 'avas', name: 'Avas', price: 2000, maxSpeed: 17, accel: 10, jump: 7, color: 0x3b2a1e, mane: 0x111111, scale: 1.05 },
  { id: 'tapolca', name: 'Tapolca', price: 6000, maxSpeed: 20, accel: 12, jump: 8, color: 0xc8a27a, mane: 0xf1e3c6, scale: 1 },
  { id: 'diosgyor', name: 'Diósgyőr', price: 15000, maxSpeed: 24, accel: 14, jump: 9, color: 0x1c1c1c, mane: 0x0a0a0a, scale: 1.1 },
  { id: 'lillafured', name: 'Lillafüred', price: 35000, maxSpeed: 28, accel: 17, jump: 10, color: 0xe8e4dc, mane: 0xbdb6a8, scale: 1.05 },
  { id: 'bukk', name: 'Bükk', price: 80000, maxSpeed: 34, accel: 20, jump: 12, color: 0x7a3b1a, mane: 0x3a1a08, scale: 1.2 },
  { id: 'hamor', name: 'Hámor', price: 150000, maxSpeed: 38, accel: 23, jump: 13, color: 0x4a5a6b, mane: 0xd3dbe2, scale: 1.15 },
  { id: 'szentlelek', name: 'Szentlélek', price: 300000, maxSpeed: 42, accel: 26, jump: 14, color: 0xc8811f, mane: 0xfff4d8, scale: 1.2 },
  { id: 'garadna', name: 'Garadna', price: 600000, maxSpeed: 46, accel: 30, jump: 15, color: 0x0f3f44, mane: 0x2fd6bd, scale: 1.25 },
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
}

// localStorage is user-editable: keep only well-formed values.
export function loadSave(): RiderSave {
  let raw: unknown = null;
  try { raw = JSON.parse(localStorage.getItem(RIDER_SAVE_KEY) ?? 'null'); } catch { /* corrupt or blocked: fresh save */ }
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const stored: unknown[] = Array.isArray(s.owned) ? s.owned : [];
  const owned = HORSES.map((h) => h.id).filter((id) => id === DEFAULT_HORSE.id || stored.includes(id));
  const money = typeof s.money === 'number' && Number.isFinite(s.money) && s.money >= 0 ? Math.floor(s.money) : 0;
  const current = typeof s.current === 'string' && owned.includes(s.current) ? s.current : DEFAULT_HORSE.id;
  const armoury: unknown[] = Array.isArray(s.weapons) ? s.weapons : [];
  const weapons = WEAPONS.map((w) => w.id).filter((id) => armoury.includes(id));
  return { money, owned, current, weapons, weapon: weapons.find((id) => id === s.weapon) ?? null };
}

export function writeSave(save: RiderSave): void {
  try { localStorage.setItem(RIDER_SAVE_KEY, JSON.stringify(save)); } catch { /* storage full or disabled */ }
}

/** Buy or select. Mutates and persists `save` unless the horse is unaffordable. */
export function tryBuy(save: RiderSave, horse: HorseDef): 'select' | 'buy' | 'poor' {
  let result: 'select' | 'buy' = 'select';
  if (!save.owned.includes(horse.id)) {
    if (save.money < horse.price) return 'poor';
    save.money -= horse.price;
    save.owned.push(horse.id);
    result = 'buy';
  }
  save.current = horse.id;
  writeSave(save);
  return result;
}

/** Buy and take in hand; an owned one is only taken in hand. Mutates and persists `save` unless it is unaffordable. */
export function tryBuyWeapon(save: RiderSave, { id, price }: WeaponDef): 'select' | 'buy' | 'poor' {
  const owned = save.weapons.includes(id);
  if (!owned) {
    if (save.money < price) return 'poor';
    save.money -= price;
    save.weapons.push(id);
  }
  save.weapon = id;
  writeSave(save);
  return owned ? 'select' : 'buy';
}

import { GEAR, GEAR_METAL, gearEffect, levelOf } from '../../lib/gear';
import type { GearId, GearLevel } from '../../lib/gear';
import { WEAPONS, fmt, horseById } from '../../lib/shop';
import type { WeaponId } from '../../types';
import type { TabProps } from '../RiderShop';
import NitroSection from './NitroSection';

function WeaponIcon({ id }: { id: WeaponId }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="h-16 w-16 shrink-0 rounded-xl bg-[#9fb4c4]" fill="none" strokeLinecap="round">
      {id === 'kopja' && <>
        <path d="M8 56 50 14" stroke="#f3ead6" strokeWidth="5" />
        <path d="M22 42 50 14" stroke="#c8202c" strokeWidth="5" strokeDasharray="5 9" />
        <path d="M48 11l10-5-5 10Z" fill="#e8edf2" />
        <path d="m42 24 14 12-7 1-1 7-12-14Z" fill="#2c7a45" />
        <path d="m14 40 10 10" stroke="#e3ab3a" strokeWidth="5" />
      </>}
      {id === 'ij' && <>
        <path d="M22 6c22 2 36 16 36 36" stroke="#8a5228" strokeWidth="5" />
        <path d="M22 6 58 42" stroke="#f3ead6" strokeWidth="1.5" />
        <path d="M10 54 50 14" stroke="#d9b98a" strokeWidth="3" />
        <path d="m47 12 10-5-5 10Z" fill="#e8edf2" />
        <path d="m8 48 8 8M12 44l8 8" stroke="#c8202c" strokeWidth="3" />
      </>}
      {id === 'tuzijatek' && <>
        <path d="M12 52 36 28" stroke="#25327e" strokeWidth="13" strokeLinecap="butt" />
        <path d="m24 44 6 10" stroke="#3a2114" strokeWidth="5" />
        <path d="m31 23 10 10M9 45l10 10" stroke="#e3ab3a" strokeWidth="4" />
        <path d="M46 18 50 8M48 21l11-3M44 14 40 6M49 25l8 5" stroke="#ff3b4e" strokeWidth="3" />
        <circle cx="46" cy="19" r="4" fill="#ffd34d" />
      </>}
    </svg>
  );
}

const GEAR_ICONS: Record<GearId, string> = {
  patko: 'M20 54C6 32 16 10 32 10s26 22 12 44',
  kantar: 'M18 10 46 8M20 10l4 40M46 8l2 40M24 32h24M24 50c8 6 18 5 24-2',
  nyereg: 'M10 20c10 12 30 14 44-2-2 16-8 22-18 22v14M24 34l-4 8',
  taska: 'M14 22h36v28H14ZM14 22c4 18 32 18 36 0M32 34v8M22 22c0-14 20-14 20 0',
  pancel: 'M32 8 52 16c0 20-6 32-20 40C18 48 12 36 12 16ZM12 26h40M16 38h32',
};

function GearIcon({ id, level }: { id: GearId; level: GearLevel }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="h-16 w-16 shrink-0 rounded-xl bg-[#3c4a59]" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={GEAR_ICONS[id]} stroke={level ? `#${GEAR_METAL[level].toString(16)}` : '#7d8b99'} strokeWidth="5" />
    </svg>
  );
}

function HorseGear({ state, game }: TabProps) {
  const { id: horseId, name } = horseById(state.current);
  return (
    <>
      <h3 className="text-xl font-extrabold">{name} felszerelése</h3>
      <p className="mb-3 text-xs opacity-80">Minden lónak külön felszerelése van. Másikhoz előbb nyergeld fel a Lovak fülön.</p>
      <div className="mb-6 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {GEAR.map(({ id, name: item, text, prices }) => {
          const level = levelOf(state.gear[horseId], id), price = prices[level];
          return (
            <div key={id} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center gap-3">
                <GearIcon id={id} level={level} />
                <div>
                  <h4 className="text-lg font-bold">{item}</h4>
                  <span className="text-sm font-bold text-[#ffd75e]">{level}. szint / {prices.length}</span>
                </div>
              </div>
              <p className="text-xs opacity-80">{text}</p>
              <ol className="flex-1 text-xs">
                {([1, 2, 3] as const).map((n) => (
                  <li key={n} className={n <= level ? 'font-bold text-[#7bd88f]' : 'opacity-80'}>{n}. szint: {gearEffect(id, n, horseId)}</li>
                ))}
              </ol>
              <button
                type="button"
                className={`${price === undefined ? 'rider-ghost' : 'rider-btn'} py-2 text-sm disabled:cursor-default disabled:opacity-60`}
                disabled={price === undefined || state.money < price}
                aria-label={price === undefined ? undefined : `${item}, ${level + 1}. szint: ${fmt(price)}`}
                onClick={() => game.buyGear(id)}
              >
                {price === undefined ? 'Legjobb szint' : fmt(price)}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function GearTab({ state, game }: TabProps) {
  return (
    <>
      <HorseGear state={state} game={game} />
      <h3 className="mb-3 text-xl font-extrabold">Fegyverek</h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {WEAPONS.map((w, i) => {
          const owned = state.weapons.includes(w.id);
          const current = state.weapon === w.id;
          return (
            <div key={w.id} className={`flex flex-col gap-2 rounded-xl border bg-white/5 p-4 ${current ? 'border-[#ffd75e]' : 'border-white/10'}`}>
              <div className="flex items-center gap-3">
                <WeaponIcon id={w.id} />
                <div>
                  <h4 className="text-lg font-bold">{w.name}</h4>
                  <span className="text-sm font-bold text-[#ffd75e]">{owned ? `Megvéve (${i + 1}-es gomb)` : fmt(w.price)}</span>
                </div>
              </div>
              <p className="flex-1 text-xs opacity-80">{w.text}</p>
              <button
                type="button"
                className={`${owned ? 'rider-ghost' : 'rider-btn'} py-2 text-sm disabled:cursor-default disabled:opacity-60`}
                disabled={current || (!owned && state.money < w.price)}
                onClick={() => game.buyWeapon(w)}
              >
                {current ? 'Kézben' : owned ? 'Kézbe' : 'Megveszem'}
              </button>
            </div>
          );
        })}
      </div>
      <NitroSection state={state} game={game} />
    </>
  );
}

import type { RiderState } from '../lib/game';
import { HORSES, WEAPONS, fmt, tackOf } from '../lib/shop';
import type { HorseDef, WeaponDef, WeaponId } from '../types';

const STATS = [
  { label: 'Sebesség', key: 'maxSpeed' },
  { label: 'Gyorsulás', key: 'accel' },
  { label: 'Ugrás', key: 'jump' },
] as const;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** Head and neck in the horse's own colours, with its bridle and saddle cloth. */
function Portrait({ horse }: { horse: HorseDef }) {
  const { leather, cloth, metal } = tackOf(horse.id);
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="h-20 w-20 shrink-0 rounded-xl bg-[#9fb4c4]">
      <path d="M8 64C9 42 15 24 28 15L31 6l5 8c5 2 8 6 11 12l9 12c2 4-1 8-6 8-6 0-10-4-16-7 0 9 4 16 6 25Z" fill={hex(horse.color)} />
      <path d="M31 6C15 10 4 27 2 56c5-3 7-7 8-11 2 0 4-3 5-8 3-1 5-4 6-9 4-1 7-5 9-10l5-3Z" fill={hex(horse.mane)} />
      <path d="M4 64c2-6 7-10 14-10s13 4 15 10Z" fill={hex(cloth)} />
      <path d="M30 17l5 22M35 15l12 28M35 26l12-3M49 45C38 52 28 54 18 58" fill="none" stroke={hex(leather)} strokeWidth="2" />
      <circle cx="48" cy="44" r="2.2" fill="none" stroke={hex(metal)} strokeWidth="1.6" />
      <circle cx="41" cy="23" r="1.6" fill="#0b0b0b" />
    </svg>
  );
}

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

interface Props { state: RiderState; onBuyWeapon: (weapon: WeaponDef) => void; onBuy: (horse: HorseDef) => void; onClose: () => void }

export default function RiderShop({ state, onBuy, onBuyWeapon, onClose }: Props) {
  return (
    <div role="dialog" aria-label="Istálló" className="absolute inset-0 flex overflow-y-auto bg-black/50 p-3">
      <div className="rider-panel m-auto w-full max-w-4xl p-5">
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <h2 className="flex-1 text-2xl font-extrabold">Istálló</h2>
          <span className="text-xl font-bold text-[#ffd75e]">{fmt(state.money)}</span>
          <button type="button" className="rider-ghost px-3 py-1.5 text-sm" onClick={onClose}>Bezár (E)</button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {HORSES.map((h) => {
            const owned = state.owned.includes(h.id);
            const current = state.current === h.id;
            return (
              <div key={h.id} className={`flex flex-col gap-2 rounded-xl border bg-white/5 p-4 ${current ? 'border-[#ffd75e]' : 'border-white/10'}`}>
                <div className="flex items-center gap-3">
                  <Portrait horse={h} />
                  <div>
                    <h3 className="text-lg font-bold">{h.name}</h3>
                    <span className="text-sm font-bold text-[#ffd75e]">{owned ? 'Megvéve' : fmt(h.price)}</span>
                  </div>
                </div>
                <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 text-xs">
                  {STATS.map(({ label, key }) => (
                    <div key={key} className="contents">
                      <span>{label}</span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-gradient-to-r from-[#7bd88f] to-[#ffd75e]" style={{ width: `${(h[key] / Math.max(...HORSES.map((x) => x[key]))) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className={`${owned ? 'rider-ghost' : 'rider-btn'} py-2 text-sm disabled:cursor-default disabled:opacity-60`}
                  disabled={current || (!owned && state.money < h.price)}
                  onClick={() => onBuy(h)}
                >
                  {current ? 'Nyergelve' : owned ? 'Nyeregbe' : 'Megveszem'}
                </button>
              </div>
            );
          })}
        </div>
        <h3 className="mb-3 mt-6 text-xl font-extrabold">Fegyverek</h3>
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
                  onClick={() => onBuyWeapon(w)}
                >
                  {current ? 'Kézben' : owned ? 'Kézbe' : 'Megveszem'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

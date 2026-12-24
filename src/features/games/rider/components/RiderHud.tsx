import type { RiderGame, RiderState } from '../lib/game';
import { abilityUnlocked } from '../lib/lab';
import { fmtTime, mealPercent } from '../lib/kitchen';
import { WEAPONS, fmt, horseById } from '../lib/shop';
import Gauge from './Gauge';
import RiderMap from './RiderMap';

export default function RiderHud({ state, game, onShop }: { state: RiderState; game: RiderGame; onShop: () => void }) {
  const { meal } = state.kitchen;
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="rider-panel absolute left-4 top-4 px-4 py-3">
        <span className="block text-[11px] uppercase tracking-widest opacity-70">Egyenleg</span>
        <span key={state.hits} className={`inline-block text-3xl font-bold tabular-nums text-[#ffd75e] ${state.hits ? 'rider-pop' : ''}`}>{fmt(state.money)}</span>
      </div>
      {state.map !== 'off' && <RiderMap key={state.map} game={game} large={state.map === 'large'} />}
      {state.combo > 1 && (
        <div key={state.hits} className="rider-pop absolute left-1/2 top-24 -translate-x-1/2 whitespace-nowrap text-3xl font-black text-[#ff6a3d] drop-shadow-[0_0_14px_rgba(255,106,61,0.7)]">
          ×{state.combo} KOMBÓ
        </div>
      )}
      <div className="rider-panel pointer-events-auto absolute right-4 top-4 px-4 py-3 text-right">
        <span className="block text-[11px] uppercase tracking-widest opacity-70">Lovad</span>
        <span className="mb-2 block text-xl font-semibold">{horseById(state.current).name}</span>
        <button type="button" className="rider-btn px-3 py-1.5 text-xs" onClick={onShop}>Istálló (E)</button>
      </div>
      {state.weapon && state.phase === 'playing' && (
        <svg viewBox="0 0 32 32" aria-hidden="true" className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2">
          {[['#000', 4], ['#fff', 2]].map(([stroke, width]) => (
            <path key={stroke} d="M16 3v7M16 22v7M3 16h7M22 16h7M16 16h.01" stroke={stroke as string} strokeOpacity={stroke === '#000' ? 0.45 : 1} strokeWidth={width} strokeLinecap="round" />
          ))}
        </svg>
      )}
      {state.weapons.length > 0 && (
        <div className="rider-panel absolute bottom-4 left-4 flex max-w-[calc(100%-12.5rem)] flex-wrap gap-1.5 p-2 text-sm font-semibold">
          {WEAPONS.map((w, i) => state.weapons.includes(w.id) && (
            <span key={w.id} className={`whitespace-nowrap rounded-lg px-2.5 py-1 ${state.weapon === w.id ? 'bg-[#ffd75e] text-[#1b1405]' : 'bg-white/10'}`}>
              <span className="mr-1 opacity-70">{i + 1}</span>{w.name}
            </span>
          ))}
        </div>
      )}
      <div role="status" className="absolute inset-x-4 bottom-72 flex justify-center">
        {state.hint && <span className="rider-panel px-4 py-2 text-center text-sm font-semibold">{state.hint}</span>}
      </div>
      <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
        {meal && <Gauge label={`Étel ${mealPercent(meal)} ${fmtTime(meal.left)}`} value={meal.left / meal.total} color="#7bd88f" />}
        {horseById(state.current).wings && <Gauge label="Szárnyerő" value={state.stamina} color="#7fd4ff" />}
        {abilityUnlocked(state, state.current) && <Gauge label="Képesség (R)" value={1 - state.cooldown} color={state.abilityActive ? '#ffffff' : '#d59bff'} />}
        <Gauge label="Nitró (Q)" value={state.nitroLevel} color="#ff8a2a" />
        <div className="rider-panel flex items-baseline gap-1.5 px-4 py-2">
          <span className="min-w-[2.2ch] text-right text-5xl font-extrabold tabular-nums">{state.kmh}</span>
          <span className="text-sm opacity-75">km/h</span>
        </div>
      </div>
    </div>
  );
}

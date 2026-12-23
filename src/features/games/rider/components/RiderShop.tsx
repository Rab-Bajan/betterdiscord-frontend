import type { RiderState } from '../lib/game';
import { HORSES, fmt } from '../lib/shop';
import type { HorseDef } from '../types';

const STATS = [
  { label: 'Sebesség', key: 'maxSpeed' },
  { label: 'Gyorsulás', key: 'accel' },
  { label: 'Ugrás', key: 'jump' },
] as const;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

interface Props { state: RiderState; onBuy: (horse: HorseDef) => void; onClose: () => void }

export default function RiderShop({ state, onBuy, onClose }: Props) {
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
                  <div className="h-9 w-9 shrink-0 rounded-full border-4" style={{ background: hex(h.color), borderColor: hex(h.mane) }} />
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
      </div>
    </div>
  );
}

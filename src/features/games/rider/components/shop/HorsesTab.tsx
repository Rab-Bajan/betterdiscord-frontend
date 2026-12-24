import { ABILITIES } from '../../lib/abilities';
import { GEAR_METAL, gearTack, levelOf } from '../../lib/gear';
import type { GearLevels } from '../../lib/gear';
import { abilityUnlocked } from '../../lib/lab';
import { HORSES, fmt } from '../../lib/shop';
import type { HorseDef } from '../../types';
import type { TabProps } from '../RiderShop';

const STATS = [
  { label: 'Sebesség', key: 'maxSpeed' },
  { label: 'Gyorsulás', key: 'accel' },
  { label: 'Ugrás', key: 'jump' },
] as const;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** Head and neck in the horse's own colours, with its bridle, saddle cloth, armour and a horseshoe. */
function Portrait({ horse, gear }: { horse: HorseDef; gear: GearLevels | undefined }) {
  const { bridle, cloth, metal } = gearTack(horse.id, gear), shoes = levelOf(gear, 'patko'), armour = levelOf(gear, 'pancel');
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="h-20 w-20 shrink-0 rounded-xl bg-[#9fb4c4]">
      <path d="M8 64C9 42 15 24 28 15L31 6l5 8c5 2 8 6 11 12l9 12c2 4-1 8-6 8-6 0-10-4-16-7 0 9 4 16 6 25Z" fill={hex(horse.color)} />
      <path d="M31 6C15 10 4 27 2 56c5-3 7-7 8-11 2 0 4-3 5-8 3-1 5-4 6-9 4-1 7-5 9-10l5-3Z" fill={hex(horse.mane)} />
      {armour > 0 && <path d="M5 52 22 60M7 43l19 9M11 34l17 9M16 26l13 7" fill="none" stroke={hex(GEAR_METAL[armour])} strokeWidth="5" />}
      <path d="M4 64c2-6 7-10 14-10s13 4 15 10Z" fill={hex(cloth)} />
      <path d="M30 17l5 22M35 15l12 28M35 26l12-3M49 45C38 52 28 54 18 58" fill="none" stroke={hex(bridle)} strokeWidth="2" />
      <circle cx="48" cy="44" r="2.2" fill="none" stroke={hex(metal)} strokeWidth="1.6" />
      <circle cx="41" cy="23" r="1.6" fill="#0b0b0b" />
      {shoes > 0 && <path d="M50 59c-5-8 0-13 4-13s9 5 4 13" fill="none" stroke={hex(GEAR_METAL[shoes])} strokeWidth="3.5" />}
    </svg>
  );
}

export default function HorsesTab({ state, game }: TabProps) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
      {HORSES.map((h) => {
        const owned = state.owned.includes(h.id);
        const current = state.current === h.id;
        const ability = ABILITIES[h.id]!;
        return (
          <div key={h.id} className={`flex flex-col gap-2 rounded-xl border bg-white/5 p-4 ${current ? 'border-[#ffd75e]' : 'border-white/10'}`}>
            <div className="flex items-center gap-3">
              <Portrait horse={h} gear={state.gear[h.id]} />
              <div>
                <h3 className="text-lg font-bold">{h.name}</h3>
                <span className="text-sm font-bold text-[#ffd75e]">{owned ? 'Megvéve' : fmt(h.price)}</span>
                {h.wings && <span className="mt-1 block w-fit rounded-full bg-[#7fd4ff]/20 px-2 py-0.5 text-xs font-bold text-[#7fd4ff]">Repül</span>}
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
            <p className="flex-1 text-xs">
              <b className="text-[#d59bff]">{ability.name} (R{abilityUnlocked(state, h.id) ? '' : ', a labor oldja fel'}):</b> {ability.text}
            </p>
            <button
              type="button"
              className={`${owned ? 'rider-ghost' : 'rider-btn'} py-2 text-sm disabled:cursor-default disabled:opacity-60`}
              disabled={current || (!owned && state.money < h.price)}
              onClick={() => game.buy(h)}
            >
              {current ? 'Nyergelve' : owned ? 'Nyeregbe' : 'Megveszem'}
            </button>
          </div>
        );
      })}
    </div>
  );
}

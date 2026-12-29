import { POWERS, TANKS, type NitroPart } from '../../lib/nitro';
import { fmt } from '../../lib/shop';
import type { TabProps } from '../RiderShop';

const PARTS: { part: NitroPart; name: string; levels: readonly { price: number }[]; values: string[] }[] = [
  { part: 'tank', name: 'Nitrótartály', levels: TANKS, values: TANKS.map((t) => `${t.seconds} mp égés`) },
  { part: 'power', name: 'Nitróerő', levels: POWERS, values: POWERS.map((p) => `+${Math.round((p.speed - 1) * 100)}% végsebesség`) },
];

export default function NitroSection({ state, game }: TabProps) {
  return (
    <>
      <h3 className="mb-1 mt-5 text-xl font-extrabold">Nitró</h3>
      <p className="mb-3 text-xs opacity-80">Tartsd nyomva a Q-t a lökethez. Minden lovadra érvényes, és a találatok töltik vissza.</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {PARTS.map(({ part, name, levels, values }) => {
          const level = state.nitro[part], next = levels[level + 1];
          return (
            <div key={part} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-4">
              <div>
                <h4 className="text-lg font-bold">{name}</h4>
                <span className="text-sm opacity-80">{values[level]}{next && ` → ${values[level + 1]}`}</span>
              </div>
              <span className="text-sm font-bold text-[#ffd75e]">{next ? fmt(next.price) : 'Megvéve'}</span>
              <button
                type="button"
                aria-label={`${name} fejlesztése`}
                className="rider-btn py-2 text-sm disabled:cursor-default disabled:opacity-60"
                disabled={!next || state.money < next.price}
                onClick={() => game.buyNitro(part)}
              >
                {next ? 'Fejlesztem' : 'Maximum'}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

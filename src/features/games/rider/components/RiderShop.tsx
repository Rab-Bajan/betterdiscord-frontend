import { useState, type KeyboardEvent } from 'react';
import type { RiderGame, RiderState } from '../lib/game';
import { fmt } from '../lib/shop';
import GearTab from './shop/GearTab';
import HorsesTab from './shop/HorsesTab';
import KitchenTab from './shop/KitchenTab';
import LabTab from './shop/LabTab';

export interface TabProps { state: RiderState; game: RiderGame }

const TABS = [
  { label: 'Lovak', Tab: HorsesTab },
  { label: 'Felszerelés', Tab: GearTab },
  { label: 'Konyha', Tab: KitchenTab },
  { label: 'Labor', Tab: LabTab },
];

export default function RiderShop({ state, game }: TabProps) {
  const [open, setOpen] = useState(0);
  const { label, Tab } = TABS[open]!;

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (open + step + TABS.length) % TABS.length;
    setOpen(next);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div role="dialog" aria-label="Istálló" className="absolute inset-0 flex overflow-y-auto bg-black/50 p-3">
      <div className="rider-panel m-auto w-full max-w-4xl p-5">
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <h2 className="flex-1 text-2xl font-extrabold">Istálló</h2>
          <span className="text-xl font-bold text-[#ffd75e]">{fmt(state.money)}</span>
          <button type="button" className="rider-ghost px-3 py-1.5 text-sm" onClick={() => game.closeShop()}>Bezár (E)</button>
        </div>
        <div role="tablist" aria-label="Istálló fülek" className="mb-4 flex flex-wrap gap-2" onKeyDown={onKeyDown}>
          {TABS.map((t, i) => (
            <button key={t.label} type="button" role="tab" aria-selected={i === open} tabIndex={i === open ? 0 : -1} className={`${i === open ? 'rider-btn' : 'rider-ghost'} px-4 py-2 text-sm`} onClick={() => setOpen(i)}>
              {t.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={label}>
          <Tab state={state} game={game} />
        </div>
      </div>
    </div>
  );
}

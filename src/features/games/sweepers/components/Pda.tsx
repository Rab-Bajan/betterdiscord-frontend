// A Tab PDA (145): Fejlesztések, Logisztika, Géppark, Statisztika, Szoba fülek egy ablakban; Tab / Esc zár.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SWEEPERS_THEME as T } from '../theme';

export const PDA_TABS = [['upgrades', 'Fejlesztések'], ['logistics', 'Logisztika'], ['fleet', 'Géppark'], ['stats', 'Statisztika'], ['room', 'Szoba']] as const;
export type PdaTab = (typeof PDA_TABS)[number][0];

interface PdaProps {
  /** Tab content; an absent one (e.g. no logistics on the server) hides its tab. */
  tabs: Readonly<Partial<Record<PdaTab, React.ReactNode>>>;
  onClose: () => void;
}

export default function Pda({ tabs, onClose }: PdaProps) {
  const shown = PDA_TABS.filter(([key]) => tabs[key] !== undefined);
  const [tab, setTab] = useState<PdaTab>(shown[0]?.[0] ?? 'upgrades');
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Tab' && e.code !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(9, 10, 24, 0.6)' }}>
      <div className="rounded-xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" style={{ background: T.bg1, border: `1px solid ${T.border}`, color: T.text }} role="dialog" aria-label="PDA">
        <div className="flex items-center justify-between gap-2 px-4 py-3 sticky top-0 z-10" style={{ background: T.bg1, borderBottom: `1px solid ${T.border}` }}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="font-black">PDA</div>
            <div className="flex gap-1 flex-wrap" role="tablist">
              {shown.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className="px-2.5 py-0.5 rounded text-[11px] font-bold" style={{ background: tab === key ? T.violet : T.bg3, color: '#fff' }}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-1 rounded shrink-0" style={{ background: T.bg3 }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        {tabs[tab]}
      </div>
    </div>
  );
}

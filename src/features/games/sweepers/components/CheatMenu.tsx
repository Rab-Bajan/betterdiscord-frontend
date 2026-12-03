import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { SWEEPERS_THEME as T } from '../theme';
import type { CheatKind } from '../lib/net/SweepersNet';

const CHEATS: ReadonlyArray<{ kind: CheatKind; label: string }> = [
  { kind: 'cash', label: '+100 000 Ft készpénz' },
  { kind: 'funds', label: '+1 000 000 Ft csapatkassza' },
  { kind: 'unlock', label: 'Minden kerület feloldása' }
];

interface CheatMenuProps {
  onCheat: (kind: CheatKind, label: string) => void;
  onClose: () => void;
}

/** F8 csalásmenü: fixed boosts the server applies; F8 or Esc closes. */
export default function CheatMenu({ onCheat, onClose }: CheatMenuProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'F8') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(9, 10, 24, 0.6)' }}>
      <div className="rounded-xl w-full max-w-sm" style={{ background: T.bg1, border: `1px solid ${T.border}`, color: T.text }} role="dialog" aria-label="Csalások">
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${T.border}` }}>
          <div className="font-black">Csalások</div>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-1 rounded" style={{ background: T.bg3 }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-3 space-y-2">
          {CHEATS.map(({ kind, label }) => (
            <button key={kind} type="button" onClick={() => onCheat(kind, label)} className="w-full px-3 py-1.5 rounded-lg text-xs font-semibold text-left" style={{ background: T.bg3, color: T.text }}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

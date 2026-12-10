import React from 'react';
import { Phone } from 'lucide-react';
import type { CallPartner } from '../types';

interface DMCallButtonProps {
  partner: CallPartner | null | undefined;
  onCall: (partner: CallPartner) => void;
  disabled: boolean;
  disabledReason: string;
}

// Hívás gomb a DM fejlécében. Mindig az aktuális beszélgetőpartnert hívja.
export default function DMCallButton({ partner, onCall, disabled, disabledReason }: DMCallButtonProps) {
  if (!partner) return null;
  return (
    <button
      type="button"
      onClick={() => onCall(partner)}
      disabled={disabled}
      title={disabled ? disabledReason : `Hanghívás: @${partner.username}`}
      aria-label={`Hanghívás indítása: ${partner.username}`}
      className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-w-[40px] min-h-[40px] flex-shrink-0 rounded-xl text-xs font-semibold text-on-accent transition active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed bg-accent-grad ${disabled ? '' : 'shadow-[0_4px_14px_-4px_rgb(var(--accent-blue)/0.6)]'}`}
    >
      <Phone className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">Hívás</span>
    </button>
  );
}

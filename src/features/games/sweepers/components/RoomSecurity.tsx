// A PDA Szoba füle (148): a gazda neve, a négy biztonsági kapcsoló (vendégnek csak olvasható), a gazda
// átadása egy bejelentkezett játékosnak, és a hangbeállítások gombja.
import React from 'react';
import { SWEEPERS_THEME as T } from '../theme';
import { SECURITY_TOGGLES, TOGGLE_LABELS, type RoomSecurityPayload, type SecurityToggle } from '../coopTypes';
import type { SweepersSecurityHud } from '../lib/engine/SweepersGame';
import type { PlayerSnapshot } from '../types';

export interface SzobaView {
  readonly title: string;
  readonly toggles: readonly { readonly key: SecurityToggle; readonly label: string; readonly on: boolean; readonly disabled: boolean }[];
  /** Transfer targets: connected authenticated players (host only). */
  readonly targets: readonly { readonly id: number; readonly name: string }[];
}

export function szobaView(hud: SweepersSecurityHud, roster: readonly PlayerSnapshot[]): SzobaView {
  const s = hud.security;
  return {
    title: s.hostName === null ? 'Nincs gazda' : `Gazda: ${s.hostName}${s.hostId === 0 ? ' (nincs bent)' : ''}`,
    toggles: SECURITY_TOGGLES.map((key) => ({ key, label: TOGGLE_LABELS[key], on: s[key], disabled: !hud.host })),
    targets: hud.host ? roster.filter((p) => p.accountId !== null && p.id !== hud.selfId).map((p) => ({ id: p.id, name: p.username })) : []
  };
}

/** The payload one toggle click sends. */
export const toggleRequest = (key: SecurityToggle, on: boolean): RoomSecurityPayload => ({ [key]: !on });

interface RoomSecurityProps {
  hud: SweepersSecurityHud;
  roster: readonly PlayerSnapshot[];
  onSend: (req: RoomSecurityPayload) => void;
  onAudio: () => void;
}

export default function RoomSecurity({ hud, roster, onSend, onAudio }: RoomSecurityProps) {
  const v = szobaView(hud, roster);
  return (
    <div className="px-4 py-3 space-y-2" aria-label="Szoba">
      <div className="text-sm font-bold">{v.title}</div>
      {!hud.host && <div className="text-[11px]" style={{ color: T.muted }}>Ezeket csak a szoba gazdája állíthatja.</div>}
      {v.toggles.map((t) => (
        <label key={t.key} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs" style={{ background: T.bg2, opacity: t.disabled ? 0.7 : 1 }}>
          <span>{t.label}</span>
          <input type="checkbox" checked={t.on} disabled={t.disabled} onChange={() => onSend(toggleRequest(t.key, t.on))} aria-label={t.label} />
        </label>
      ))}
      {hud.host && (
        <div className="space-y-1">
          <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>GAZDA ÁTADÁSA</div>
          {v.targets.length === 0 && <div className="text-[11px]" style={{ color: T.muted }}>Nincs bent másik bejelentkezett játékos.</div>}
          {v.targets.map((p) => (
            <button key={p.id} type="button" onClick={() => onSend({ transfer: p.id })} className="mr-1 px-2.5 py-1 rounded-md text-[11px] font-bold" style={{ background: T.bg3, color: '#fff' }}>
              Gazda átadása: {p.name}
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={onAudio} className="px-3 py-1.5 rounded-md text-xs font-bold" style={{ background: T.violet, color: '#fff' }}>Hangbeállítások</button>
    </div>
  );
}

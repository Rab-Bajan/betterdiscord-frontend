import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Chip, IconButton, Select } from '../../../shared/ui/controls';
import type { AdminClient } from '../lib/AdminClient';
import type { AuditEntry } from '../types';
import { card, fmtDateTime, inputCls, inputStyle } from './adminStyles';

export const ACTION_LABELS: Record<string, string> = {
  kick: 'Kiléptetés', timeout: 'Némítás', ban: 'Kitiltás', unban: 'Tiltás feloldása', 'reset-avatar': 'Avatar törlése', rename: 'Átnevezés',
  'role-grant': 'Admin jog megadása', 'role-revoke': 'Admin jog visszavonása', 'chat-delete': 'Üzenet törlése', 'chat-purge': 'Üzenetek törlése',
  announce: 'Közlemény', 'casino-set-balance': 'Kaszinó egyenleg', 'casino-set-rig': 'Kaszinó manipuláció',
  'dm-report-context': 'Jelentés megnyitása', 'dm-remove-message': 'DM üzenet eltávolítása', 'dm-resolve': 'Jelentés lezárása',
  'chess-force-move': 'Sakk: lépés', 'chess-put': 'Sakk: bábu', 'chess-set-turn': 'Sakk: következő'
};
const PAGE = 50;

// Napló: ki, mit, kin, mikor; lapozás a `before` kurzorral
export default function AuditTab({ admin }: { admin: AdminClient }) {
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async (before?: number) => {
    const res = await admin.audit({ limit: PAGE, before, action: action || undefined, actor: actor.trim() || undefined });
    if (!res.ok) { setError(res.error); return; }
    setError('');
    setEntries((prev) => (before ? [...prev, ...res.value.entries] : res.value.entries));
    setNext(res.value.nextBefore);
  }, [admin, action, actor]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <Select aria-label="Művelet" className="sm:w-64" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Minden művelet</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <input className={`${inputCls} h-11 sm:flex-1`} style={inputStyle} placeholder="Admin neve…" aria-label="Admin neve" maxLength={24} value={actor} onChange={(e) => setActor(e.target.value)} />
        <IconButton label="Frissítés" className="hidden sm:inline-flex h-11 w-11" onClick={() => { void load(); }}><RefreshCw className="w-4 h-4" /></IconButton>
      </div>
      {error && <div className="text-xs text-danger">{error}</div>}
      {entries.length === 0 && !error && <div className="text-sm p-6 text-center rounded-xl text-fg-muted" style={card}>Nincs bejegyzés.</div>}

      <ul className="space-y-1.5">
        {entries.map((e) => (
          <li key={e.id} className="rounded-xl px-3 py-2 text-sm" style={card}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] tabular-nums text-fg-muted">{fmtDateTime(e.at)}</span>
              <strong className="text-fg">{e.actor}</strong>
              <span className="text-accent-ice">{ACTION_LABELS[e.action] ?? e.action}</span>
              {e.targetLabel && <span className="text-fg truncate">→ {e.targetLabel}</span>}
              {e.outcome === 'refused' && <Chip tone="danger">elutasítva</Chip>}
            </div>
            {e.details && Object.keys(e.details).some((k) => k !== 'outcome') && (
              <div className="mt-1 text-[11px] font-mono text-fg-faint break-all">
                {JSON.stringify(Object.fromEntries(Object.entries(e.details).filter(([k]) => k !== 'outcome')))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {next !== null && <Button kind="glass" className="w-full" onClick={() => { void load(next); }}>Régebbiek betöltése</Button>}
    </div>
  );
}

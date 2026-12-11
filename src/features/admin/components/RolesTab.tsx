import React, { useCallback, useEffect, useState } from 'react';
import { Crown, ShieldCheck, UserPlus, Search } from 'lucide-react';
import { Button, Chip } from '../../../shared/ui/controls';
import type { AdminClient } from '../lib/AdminClient';
import type { AdminRoleRow, AdminUserRow, RolesInfo } from '../types';
import ConfirmDialog from './ConfirmDialog';
import { card, fmtDateTime, inputCls, inputStyle, type AdminMessage } from './adminStyles';

/** Why a revoke is not offered for this row, or null when it is. */
export function revokeBlock(info: RolesInfo, row: AdminRoleRow): string | null {
  if (row.role === 'owner') return 'A tulajdonos jogai nem vonhatók vissza.';
  if (info.adminCount <= 1) return 'Az utolsó admin nem távolítható el.';
  return null;
}

// Szerepek: adminok listája, jog megadása és visszavonása
export default function RolesTab({ admin }: { admin: AdminClient }) {
  const [info, setInfo] = useState<RolesInfo | null>(null);
  const [msg, setMsg] = useState<AdminMessage>({ text: '', ok: true });
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<AdminUserRow[]>([]);
  const [confirm, setConfirm] = useState<{ kind: 'grant' | 'revoke'; accountId: string; username: string } | null>(null);

  const load = useCallback(async () => {
    const res = await admin.roles();
    if (res.ok) setInfo(res.value); else setMsg({ ok: false, text: res.error });
  }, [admin]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (query.trim().length < 2) { setCandidates([]); return undefined; }
    const t = setTimeout(() => {
      void admin.users({ query: query.trim(), limit: 8 }).then((r) => {
        if (r.ok) setCandidates(r.value.users.filter((u) => u.kind === 'account' && u.role === 'user'));
      });
    }, 250);
    return () => clearTimeout(t);
  }, [admin, query]);

  const run = async (): Promise<string | null> => {
    if (!confirm) return null;
    const res = confirm.kind === 'grant' ? await admin.grantAdmin(confirm.accountId) : await admin.revokeAdmin(confirm.accountId);
    if (!res.ok) return res.error;
    setMsg({ ok: true, text: confirm.kind === 'grant' ? `${confirm.username} admin lett.` : `${confirm.username} admin joga visszavonva.` });
    setConfirm(null);
    setQuery('');
    void load();
    return null;
  };

  if (!info) return <div className="text-sm p-6 text-center rounded-xl text-fg-muted" style={card}>{msg.text || 'Betöltés…'}</div>;
  const self = confirm?.kind === 'revoke' && confirm.accountId === info.me.accountId;

  return (
    <div className="space-y-3">
      <p className="text-xs text-fg-muted">
        A tulajdonosokat a szerver beállítása adja, ők nem vonhatók vissza. Admin jog csak jelszavas fióknak adható. Összesen {info.adminCount} admin.
      </p>
      <ul className="space-y-1.5">
        {info.admins.map((row) => {
          const block = revokeBlock(info, row);
          const isMe = row.accountId === info.me.accountId;
          return (
            <li key={row.accountId} data-admin={row.username} className="rounded-2xl p-3 flex flex-wrap sm:flex-nowrap items-center gap-3" style={card}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${row.role === 'owner' ? 'bg-warn/15 text-warn' : 'bg-accent-blue/15 text-accent-ice'}`}>
                {row.role === 'owner' ? <Crown className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`w-2 h-2 rounded-full ${row.online ? 'bg-online' : 'bg-fg-faint'}`} title={row.online ? 'Online' : 'Offline'} />
                  <strong className="text-sm text-fg truncate">{row.username}</strong>
                  {row.role === 'owner' ? <Chip tone="warn">Tulajdonos</Chip> : <Chip tone="accent">Admin</Chip>}
                  {isMe && <Chip tone="online">Te</Chip>}
                </div>
                <div className="text-[11px] text-fg-muted">
                  {row.role === 'owner' ? 'Szerver beállítás' : `Megadta: ${row.grantedBy ?? '–'} · ${fmtDateTime(row.grantedAt)}`}
                </div>
                {block && <div className="text-[11px] text-fg-faint mt-0.5">{block}</div>}
              </div>
              <Button kind={isMe ? 'glass' : 'danger'} className="h-9 px-3 text-xs" disabled={!!block} title={block ?? undefined}
                onClick={() => setConfirm({ kind: 'revoke', accountId: row.accountId, username: row.username })}>
                {isMe ? 'Lemondás' : 'Visszavonás'}
              </Button>
            </li>
          );
        })}
      </ul>

      <section className="rounded-2xl p-3 space-y-2" style={card}>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fg-muted"><UserPlus className="w-3.5 h-3.5" />Admin jog megadása</h3>
        <label className="relative block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-muted" />
          <input className={`${inputCls} h-10 pl-9`} style={inputStyle} maxLength={24} placeholder="Felhasználó keresése (min. 2 betű)…" aria-label="Felhasználó keresése"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {candidates.map((u) => (
          <div key={u.accountId} className="flex items-center gap-2 text-sm">
            <span className="flex-1 min-w-0 truncate text-fg">{u.username}</span>
            {u.guestAccount
              ? <span className="text-[11px] text-fg-faint">Vendég fiók nem lehet admin.</span>
              : <Button className="h-8 px-3 text-xs" onClick={() => setConfirm({ kind: 'grant', accountId: u.accountId ?? '', username: u.username })}>Admin jog</Button>}
          </div>
        ))}
      </section>

      {msg.text && <div className={`text-xs ${msg.ok ? 'text-online' : 'text-danger'}`}>{msg.text}</div>}

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'grant' ? `Admin jog: ${confirm.username}` : self ? 'Lemondasz az admin jogodról?' : `Admin jog visszavonása: ${confirm.username}`}
          message={confirm.kind === 'grant'
            ? 'Azonnal megkapja az admin menüt, és mindent megtehet, amit egy admin.'
            : self ? 'Az admin menü azonnal bezárul, és csak egy másik admin adhatja vissza.' : 'Az admin menü azonnal eltűnik nála.'}
          confirmLabel={confirm.kind === 'grant' ? 'Megadás' : self ? 'Lemondok' : 'Visszavonás'}
          danger={confirm.kind === 'revoke'}
          onConfirm={() => run()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

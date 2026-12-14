import React, { useCallback, useEffect, useState } from 'react';
import { Search, LogOut, Clock, Ban, Undo2, ImageOff, PenLine, Crown, ChevronLeft, ChevronRight } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import { Button, Chip, Segmented } from '../../../shared/ui/controls';
import type { AdminClient } from '../lib/AdminClient';
import { userActions, type UserAction } from '../lib/adminRank';
import type { AdminUserRow, AdminResult, UserFilter } from '../types';
import ConfirmDialog from './ConfirmDialog';
import { card, fmtDateTime, inputCls, inputStyle, type AdminMessage } from './adminStyles';

const PAGE = 50;
const FILTERS: ReadonlyArray<{ value: UserFilter; label: string }> = [
  { value: 'all', label: 'Mind' }, { value: 'online', label: 'Online' }, { value: 'admins', label: 'Adminok' },
  { value: 'banned', label: 'Tiltott' }, { value: 'muted', label: 'Némított' }
];
const MINUTES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '5', label: '5 perc' }, { value: '15', label: '15 perc' }, { value: '60', label: '1 óra' }, { value: '1440', label: '1 nap' }
];
const ACTION_UI: Record<UserAction, { label: string; icon: React.ReactNode; danger?: boolean }> = {
  kick: { label: 'Kiléptetés', icon: <LogOut className="w-4 h-4" />, danger: true },
  timeout: { label: 'Némítás', icon: <Clock className="w-4 h-4" /> },
  ban: { label: 'Kitiltás', icon: <Ban className="w-4 h-4" />, danger: true },
  unban: { label: 'Tiltás feloldása', icon: <Undo2 className="w-4 h-4" /> },
  avatar: { label: 'Avatar törlése', icon: <ImageOff className="w-4 h-4" /> },
  rename: { label: 'Átnevezés', icon: <PenLine className="w-4 h-4" /> }
};

type Me = { accountId: string | null; isOwner: boolean };

// Felhasználók: keresés, szűrés és soronkénti műveletek megerősítéssel
export default function UsersTab({ admin }: { admin: AdminClient }) {
  const [me, setMe] = useState<Me | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [msg, setMsg] = useState<AdminMessage>({ text: '', ok: true });
  const [dialog, setDialog] = useState<{ action: UserAction; row: AdminUserRow } | null>(null);
  const [minutes, setMinutes] = useState('15');
  const [newName, setNewName] = useState('');

  useEffect(() => { void admin.roles().then((r) => r.ok ? setMe(r.value.me) : setMsg({ ok: false, text: r.error })); }, [admin]);

  const load = useCallback(async () => {
    const res = await admin.users({ query: query.trim() || undefined, filter, limit: PAGE, offset });
    if (res.ok) { setRows(res.value.users); setTotal(res.value.total); } else setMsg({ ok: false, text: res.error });
  }, [admin, query, filter, offset]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 250); // gépelés közben ne kérdezzünk minden betűre
    return () => clearTimeout(t);
  }, [load]);

  const open = (action: UserAction, row: AdminUserRow) => { setMinutes('15'); setNewName(row.username); setDialog({ action, row }); };

  const run = async (reason: string, liftMute = false): Promise<string | null> => {
    if (!dialog) return null;
    const { action, row } = dialog;
    const id = row.accountId ?? '';
    const r = reason || undefined;
    let res: AdminResult<unknown>;
    if (action === 'kick') res = await admin.kick(row.accountId ? { accountId: id } : { sessionId: row.sessionIds[0] ?? '' }, r);
    else if (action === 'timeout') res = await admin.timeout(id, liftMute ? 0 : Number(minutes), r);
    else if (action === 'ban') res = await admin.ban(id, r);
    else if (action === 'unban') res = await admin.unban(id);
    else if (action === 'avatar') res = await admin.resetAvatar(id);
    else res = await admin.rename(id, newName.trim());
    if (!res.ok) return res.error;
    setDialog(null);
    setMsg({ ok: true, text: `${ACTION_UI[action].label}${liftMute ? ' feloldva' : ''}: ${row.username} – kész.` });
    void load();
    return null;
  };

  const d = dialog && ACTION_UI[dialog.action];
  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row gap-2">
        <label className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-muted" />
          <input className={`${inputCls} h-10 pl-9`} style={inputStyle} maxLength={24} placeholder="Keresés név szerint…" aria-label="Keresés"
            value={query} onChange={(e) => { setQuery(e.target.value); setOffset(0); }} />
        </label>
        <div className="overflow-x-auto scrollbar-none">
          <Segmented label="Szűrő" options={FILTERS} value={filter} onChange={(v) => { setFilter(v); setOffset(0); }} />
        </div>
      </div>

      {msg.text && <div className={`text-xs ${msg.ok ? 'text-online' : 'text-danger'}`}>{msg.text}</div>}
      {rows.length === 0 && <div className="text-sm p-6 text-center rounded-xl text-fg-muted" style={card}>Nincs találat.</div>}

      <ul className="space-y-1.5">
        {rows.map((row) => {
          const actions = me ? userActions(me, row) : [];
          const muted = row.mutedUntil && row.mutedUntil > Date.now();
          return (
            <li key={row.accountId ?? row.sessionIds[0] ?? row.username} data-user={row.username}
              className="rounded-2xl p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2" style={card}>
              <Avatar user={row} size="md" status={row.online ? 'online' : 'offline'} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <strong className="text-sm text-fg truncate">{row.username}</strong>
                  {row.role === 'owner' && <Chip tone="warn"><Crown className="w-3 h-3" />Tulajdonos</Chip>}
                  {row.role === 'admin' && <Chip tone="accent">Admin</Chip>}
                  {(row.kind === 'guest' || row.guestAccount) && <Chip tone="accent">Vendég</Chip>}
                  {row.banned && <Chip tone="danger">Tiltva</Chip>}
                  {muted && <Chip tone="warn">Némítva {fmtDateTime(row.mutedUntil)}-ig</Chip>}
                </div>
                <div className="text-[11px] text-fg-muted truncate">
                  {row.online ? (row.voiceChannel ? 'Online · hangszobában' : 'Online') : `Utoljára: ${fmtDateTime(row.lastSeenAt)}`}
                  {row.banned && row.bannedReason ? ` · Indok: ${row.bannedReason}` : ''}
                </div>
              </div>
              {actions.length > 0 && (
                <div className="flex gap-1 flex-wrap w-full sm:w-auto justify-end">
                  {actions.map((a) => (
                    <button key={a} type="button" title={ACTION_UI[a].label} aria-label={`${ACTION_UI[a].label}: ${row.username}`} onClick={() => open(a, row)}
                      className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold border transition ${
                        ACTION_UI[a].danger ? 'text-danger border-danger/30 hover:bg-danger/10' : 'text-fg-muted border-white/10 hover:text-fg hover:bg-surface-2'}`}>
                      {ACTION_UI[a].icon}<span className="lg:hidden xl:inline">{ACTION_UI[a].label}</span>
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {total > PAGE && (
        <div className="flex items-center justify-center gap-3 text-xs text-fg-muted">
          <Button kind="glass" className="h-9 px-3" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} aria-label="Előző oldal"><ChevronLeft className="w-4 h-4" /></Button>
          {offset + 1}–{Math.min(offset + PAGE, total)} / {total}
          <Button kind="glass" className="h-9 px-3" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)} aria-label="Következő oldal"><ChevronRight className="w-4 h-4" /></Button>
        </div>
      )}

      {dialog && d && (
        <ConfirmDialog
          title={`${d.label}: ${dialog.row.username}`}
          confirmLabel={dialog.action === 'timeout' ? 'Némítás' : d.label}
          danger={d.danger}
          withReason={dialog.action === 'kick' || dialog.action === 'timeout' || dialog.action === 'ban'}
          confirmDisabled={dialog.action === 'rename' && newName.trim().length < 2}
          message={{
            kick: 'Minden munkamenete azonnal megszakad. Később újra beléphet.',
            timeout: 'Nem írhat a csatornákba és nem léphet hangszobába, amíg le nem jár.',
            ban: 'A fiók kijelentkezik, és nem tud belépni, amíg fel nem oldod.',
            unban: 'A fiók újra beléphet.',
            avatar: 'A feltöltött profilképe törlődik.',
            rename: 'Az új név azonnal mindenkinél megjelenik.'
          }[dialog.action]}
          onConfirm={(reason) => run(reason)}
          onCancel={() => setDialog(null)}
        >
          {dialog.action === 'timeout' && (
            <div className="space-y-2">
              <Segmented label="Időtartam" options={MINUTES} value={minutes} onChange={setMinutes} />
              {dialog.row.mutedUntil && dialog.row.mutedUntil > Date.now() && (
                <Button kind="glass" className="w-full" onClick={() => { void run('', true).then((e) => e && setMsg({ ok: false, text: e })); }}>Némítás feloldása</Button>
              )}
            </div>
          )}
          {dialog.action === 'rename' && (
            <input className={`${inputCls} h-10`} style={inputStyle} maxLength={24} aria-label="Új név" value={newName} onChange={(e) => setNewName(e.target.value)} />
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}

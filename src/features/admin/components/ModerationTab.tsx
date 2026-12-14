import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ArrowLeft, Trash2, Eraser } from 'lucide-react';
import { Button, IconButton, Segmented, Select } from '../../../shared/ui/controls';
import type { ChatMessage } from '../../chat/types';
import type { AdminClient } from '../lib/AdminClient';
import type { DmReportContext, DmReportSummary } from '../types';
import ConfirmDialog from './ConfirmDialog';
import { btnCls, card, inputCls, inputStyle, type AdminMessage } from './adminStyles';

const VIEWS = [{ value: 'channels', label: 'Csatornák' }, { value: 'dm', label: 'DM jelentések' }] as const;

// Moderáció: csatorna-üzenetek törlése, és a DM-jelentések
export default function ModerationTab({ admin }: { admin: AdminClient }) {
  const [view, setView] = useState<'channels' | 'dm'>('channels');
  return (
    <div className="space-y-3">
      <Segmented label="Moderáció nézet" options={VIEWS} value={view} onChange={setView} />
      {view === 'channels' ? <ChannelModeration admin={admin} /> : <DmReports admin={admin} />}
    </div>
  );
}

function ChannelModeration({ admin }: { admin: AdminClient }) {
  const [channels, setChannels] = useState<Array<{ channelId: string; name: string }>>([]);
  const [channelId, setChannelId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [count, setCount] = useState('10');
  const [confirm, setConfirm] = useState<{ kind: 'delete'; message: ChatMessage } | { kind: 'purge'; n: number } | null>(null);
  const [msg, setMsg] = useState<AdminMessage>({ text: '', ok: true });

  // A csatornalista az áttekintés statisztikájából jön (minden csatorna az üzenetszámmal)
  useEffect(() => {
    void admin.stats().then((r) => {
      if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
      setChannels(r.value.messages.perChannel);
      setChannelId((cur) => cur || r.value.messages.perChannel[0]?.channelId || '');
    });
  }, [admin]);

  const load = useCallback(async () => {
    if (!channelId) return;
    const res = await admin.recentMessages(channelId, 50);
    if (res.ok) setMessages(res.value); else setMsg({ ok: false, text: res.error });
  }, [admin, channelId]);
  useEffect(() => { void load(); }, [load]);

  const n = Math.min(100, Math.max(1, Math.floor(Number(count)) || 1));
  const run = async (): Promise<string | null> => {
    if (!confirm) return null;
    const res = confirm.kind === 'delete' ? await admin.deleteMessage(channelId, confirm.message.id) : await admin.purgeMessages(channelId, confirm.n);
    if (!res.ok) return res.error;
    const gone = new Set(res.value);
    setMessages((prev) => prev.filter((m) => !gone.has(m.id)));
    setMsg({ ok: true, text: `${res.value.length} üzenet törölve.` });
    setConfirm(null);
    return null;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <Select aria-label="Csatorna" className="sm:flex-1" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {channels.map((c) => <option key={c.channelId} value={c.channelId}>#{c.name}</option>)}
        </Select>
        <div className="flex gap-2">
          <input type="number" min={1} max={100} aria-label="Törlendő üzenetek száma" className={`${inputCls} h-11 w-20`} style={inputStyle}
            value={count} onChange={(e) => setCount(e.target.value)} />
          <Button kind="danger" className="h-11 flex-1 sm:flex-none" disabled={!channelId || messages.length === 0} onClick={() => setConfirm({ kind: 'purge', n })}>
            <Eraser className="w-4 h-4" />Utolsó {n} törlése
          </Button>
          <IconButton label="Frissítés" className="h-11 w-11 shrink-0" onClick={() => { void load(); }}><RefreshCw className="w-4 h-4" /></IconButton>
        </div>
      </div>
      {msg.text && <div className={`text-xs ${msg.ok ? 'text-online' : 'text-danger'}`}>{msg.text}</div>}
      {messages.length === 0 && <div className="text-sm p-6 text-center rounded-xl text-fg-muted" style={card}>Nincs üzenet ebben a csatornában.</div>}
      <ul className="space-y-1">
        {messages.map((m) => (
          <li key={m.id} className="rounded-lg px-3 py-2 flex items-start gap-2" style={card}>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-fg-muted"><strong className="text-fg">{m.username ?? m.senderUsername ?? '?'}</strong> · {m.timestamp}</div>
              <div className="text-sm text-fg whitespace-pre-wrap break-words">
                {m.text || (m.attachments?.length ? `📎 ${m.attachments.length} csatolmány` : '')}
              </div>
            </div>
            <button type="button" onClick={() => setConfirm({ kind: 'delete', message: m })} title="Üzenet törlése" aria-label="Üzenet törlése"
              className="p-1.5 rounded-lg text-danger opacity-60 hover:opacity-100 transition shrink-0">
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      {confirm && (
        <ConfirmDialog
          danger
          title={confirm.kind === 'delete' ? 'Üzenet törlése' : `Az utolsó ${confirm.n} üzenet törlése`}
          message={confirm.kind === 'delete'
            ? `„${(confirm.message.text ?? '').slice(0, 120)}” – végleges, mindenkinél eltűnik.`
            : `A #${channels.find((c) => c.channelId === channelId)?.name ?? channelId} csatorna utolsó ${confirm.n} üzenete véglegesen törlődik, mindenkinél.`}
          confirmLabel="Törlés"
          onConfirm={run}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

// DM moderáció: csak jelentett üzenetek, és csak azok környéke látható
function DmReports({ admin }: { admin: AdminClient }) {
  const [reports, setReports] = useState<DmReportSummary[]>([]);
  const [open, setOpen] = useState<DmReportContext | null>(null);
  const [msg, setMsg] = useState<AdminMessage>({ text: '', ok: true });

  const load = useCallback(async () => {
    const res = await admin.listDmReports();
    if (res.ok) setReports(res.value);
    else setMsg({ ok: false, text: res.error });
  }, [admin]);

  useEffect(() => { void load(); }, [load]);

  const openReport = async (id: string) => {
    const res = await admin.openDmReport(id);
    if (res.ok) { setOpen(res.value); setMsg({ text: '', ok: true }); }
    else setMsg({ ok: false, text: res.error });
  };

  const removeMessage = async (report: DmReportContext['report'], messageId: string) => {
    if (!window.confirm('Eltávolítod ezt az üzenetet? Mindkét félnél "admin eltávolította" jelzés látszik majd helyette.')) return;
    const res = await admin.removeDmMessage(report.id, messageId);
    if (res.ok) {
      setOpen((o) => o && ({ ...o, messages: o.messages.map((m) => (m.id === messageId ? { ...m, text: '', attachments: [], removedByAdmin: true } : m)) }));
      setMsg({ ok: true, text: 'Üzenet eltávolítva.' });
    } else setMsg({ ok: false, text: res.error });
  };

  const resolve = async (report: DmReportContext['report']) => {
    const res = await admin.resolveDmReport(report.id);
    if (res.ok) { setOpen(null); setMsg({ ok: true, text: 'Jelentés lezárva.' }); void load(); }
    else setMsg({ ok: false, text: res.error });
  };

  if (open) {
    return (
      <div className="space-y-3">
        <button onClick={() => setOpen(null)} className="flex items-center gap-1.5 text-xs" style={{ color: 'rgb(var(--text-muted))' }}>
          <ArrowLeft className="w-3.5 h-3.5" /> Vissza a jelentésekhez
        </button>
        <div className="rounded-xl p-3 text-xs space-y-1" style={card}>
          <div style={{ color: 'rgb(var(--text-primary))' }}><strong>{open.report.reporter}</strong> jelentette az üzenetet</div>
          {open.report.reason && <div style={{ color: 'rgb(var(--text-muted))' }}>Indok: „{open.report.reason}”</div>}
          <div style={{ color: 'rgb(var(--text-muted))' }}>Csak a jelentett üzenet és a környező üzenetek láthatók. A megnyitás naplózódik.</div>
        </div>

        <div className="space-y-1.5">
          {open.messages.map((m) => {
            const reported = m.id === open.report.reportedMessageId;
            return (
              <div key={m.id} className="rounded-lg px-3 py-2 flex items-start gap-2 group"
                style={{ background: reported ? 'rgb(var(--status-danger)/0.1)' : 'rgb(var(--surface-1))', border: reported ? '1px solid rgb(var(--status-danger)/0.4)' : '1px solid transparent' }}>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] min-w-0" style={{ color: 'rgb(var(--text-muted))' }}>
                    <strong style={{ color: 'rgb(var(--text-primary))' }}>{m.senderUsername}</strong> · {m.timestamp}
                    {reported && <span className="ml-2 font-bold" style={{ color: 'rgb(var(--status-danger))' }}>jelentett</span>}
                  </div>
                  {m.removedByAdmin
                    ? <div className="text-sm italic" style={{ color: 'rgb(var(--text-muted))' }}>(eltávolítva)</div>
                    : <div className="text-sm whitespace-pre-wrap break-words" style={{ color: 'rgb(var(--text-primary))' }}>
                        {m.text || (m.attachments?.length ? `📎 ${m.attachments.length} csatolmány` : '')}
                      </div>}
                </div>
                {!m.removedByAdmin && (
                  <button onClick={() => { void removeMessage(open.report, m.id); }} title="Üzenet eltávolítása"
                    className="p-1.5 rounded-lg opacity-60 hover:opacity-100 transition" style={{ color: 'rgb(var(--status-danger))' }}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button className={btnCls} onClick={() => { void resolve(open.report); }}>Jelentés lezárása</button>
          {msg.text && <span className="text-xs" style={{ color: msg.ok ? 'rgb(var(--status-online))' : 'rgb(var(--status-danger))' }}>{msg.text}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs" style={{ color: 'rgb(var(--text-muted))' }}>
          Nyitott jelentések. A privát beszélgetések tartalma csak akkor látható, ha egy résztvevő jelentett egy üzenetet.
        </p>
        <button onClick={() => { void load(); }} className="p-2 rounded-xl flex-shrink-0" style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--text-muted))' }} title="Frissítés">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      {reports.length === 0 && (
        <div className="text-sm p-6 text-center rounded-xl" style={{ ...card, color: 'rgb(var(--text-muted))' }}>Nincs nyitott jelentés.</div>
      )}
      {reports.map((r) => (
        <button key={r.id} onClick={() => { void openReport(r.id); }} className="w-full text-left rounded-xl p-3 transition hover:brightness-125" style={card}>
          <div className="text-sm" style={{ color: 'rgb(var(--text-primary))' }}>
            <strong>{r.reporter}</strong> jelentette <strong>{r.reportedUser}</strong> üzenetét
          </div>
          <div className="text-xs mt-0.5" style={{ color: 'rgb(var(--text-muted))' }}>
            {r.reason ? `„${r.reason}” · ` : ''}{new Date(r.createdAt ?? 0).toLocaleString()}
          </div>
        </button>
      ))}
      {msg.text && <div className="text-xs" style={{ color: msg.ok ? 'rgb(var(--status-online))' : 'rgb(var(--status-danger))' }}>{msg.text}</div>}
    </div>
  );
}

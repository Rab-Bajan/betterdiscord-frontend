import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Users, MessageSquare, ShieldAlert, Clock, Headphones, Gamepad2, MicOff } from 'lucide-react';
import { Chip } from '../../../shared/ui/controls';
import type { AdminClient } from '../lib/AdminClient';
import type { AdminStats } from '../types';
import { card } from './adminStyles';

const REFRESH_MS = 5000;

const uptime = (sec: number) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} nap ${h} óra` : h ? `${h} óra ${m} perc` : `${m} perc`;
};

function Stat({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl p-3.5 min-w-0" style={card}>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">{icon}{label}</div>
      <div className="mt-1.5 text-2xl font-bold text-fg tabular-nums">{value}</div>
      {sub && <div className="text-xs text-fg-muted mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

// Áttekintés: élő számok 5 mp-enként frissítve
export default function OverviewTab({ admin }: { admin: AdminClient }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await admin.stats();
    if (res.ok) { setStats(res.value); setError(''); } else setError(res.error);
  }, [admin]);

  useEffect(() => {
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  if (!stats) return <div className="text-sm p-6 text-center rounded-xl text-fg-muted" style={card}>{error || 'Betöltés…'}</div>;
  const { online, messages, moderation } = stats;
  const maxCount = Math.max(1, ...messages.perChannel.map((c) => c.count));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat icon={<Users className="w-3.5 h-3.5 text-online" />} label="Online" value={online.sessions}
          sub={`${online.authenticated} fiók · ${online.guests} vendég · ${online.admins} admin`} />
        <Stat icon={<MessageSquare className="w-3.5 h-3.5 text-accent-cyan" />} label="Üzenetek" value={messages.total} sub={`${messages.last24h} az elmúlt 24 órában`} />
        <Stat icon={<ShieldAlert className="w-3.5 h-3.5 text-warn" />} label="Moderáció" value={moderation.banned + moderation.muted}
          sub={`${moderation.banned} tiltott · ${moderation.muted} némított · ${moderation.openDmReports} jelentés`} />
        <Stat icon={<Clock className="w-3.5 h-3.5 text-accent-ice" />} label="Üzemidő" value={<span className="text-lg">{uptime(stats.uptimeSec)}</span>} sub={`${online.sockets} kapcsolat`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-2.5">
        <section className="rounded-2xl p-3.5 space-y-2" style={card}>
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fg-muted"><Headphones className="w-3.5 h-3.5" />Hangszobák</h3>
          {stats.voice.length === 0 && <div className="text-sm text-fg-faint">Senki sincs hangszobában.</div>}
          {stats.voice.map((v) => (
            <div key={v.channelId} className="text-sm">
              <div className="font-semibold text-fg">{v.name} <span className="text-fg-muted font-normal">({v.members.length})</span></div>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {v.members.map((m) => (
                  <span key={m.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-2 text-xs text-fg">
                    {m.isMuted && <MicOff className="w-3 h-3 text-danger" />}{m.username}
                  </span>
                ))}
              </div>
            </div>
          ))}
          <h3 className="flex items-center gap-2 pt-2 text-xs font-semibold uppercase tracking-wider text-fg-muted"><Gamepad2 className="w-3.5 h-3.5" />Aktivitások</h3>
          {stats.activities.length === 0 && <div className="text-sm text-fg-faint">Nincs futó aktivitás.</div>}
          <div className="flex flex-wrap gap-1.5">
            {stats.activities.map((a, i) => <Chip key={`${a.kind}-${a.channelId}-${i}`} tone="accent">{a.label}</Chip>)}
          </div>
        </section>

        <section className="rounded-2xl p-3.5 space-y-2" style={card}>
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fg-muted"><MessageSquare className="w-3.5 h-3.5" />Üzenetek csatornánként</h3>
          {messages.perChannel.map((c) => (
            <div key={c.channelId} className="text-sm">
              <div className="flex justify-between text-fg"><span className="truncate">#{c.name}</span><span className="tabular-nums text-fg-muted">{c.count}</span></div>
              <div className="h-1.5 mt-1 rounded-full bg-surface-3 overflow-hidden">
                <div className="h-full rounded-full bg-accent-grad" style={{ width: `${(c.count / maxCount) * 100}%` }} />
              </div>
            </div>
          ))}
        </section>
      </div>
      {error && <div className="text-xs text-danger">{error}</div>}
    </div>
  );
}

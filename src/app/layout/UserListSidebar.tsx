import React from 'react';
import Avatar from '../../shared/ui/Avatar';
import { Volume2, MicOff, Headphones, Tv, Activity, X, MessageSquare, Gauge } from 'lucide-react';
import type { PresenceUser } from '../../shared/types';

interface UserListSidebarProps {
  users?: PresenceUser[];
  currentUserId: string | undefined;
  onOpenSpeedTest?: () => void;
  onStartDm?: (user: PresenceUser) => void;
  onOpenProfile?: () => void;
  onClose: () => void;
}

export default function UserListSidebar({
  users = [],
  currentUserId,
  onOpenSpeedTest,
  onStartDm,
  onOpenProfile,
  onClose
}: UserListSidebarProps) {
  const inVoiceUsers = users.filter((u) => !!u.voiceChannel);
  const otherOnlineUsers = users.filter((u) => !u.voiceChannel);

  const self = users.find((u) => u.id === currentUserId);
  const st = self?.speedTest;

  const renderUser = (u: PresenceUser) => {
    const isSelf = u.id === currentUserId;
    const { speedTest } = u;
    // Sub-line: the most relevant live state, else plain Online
    const sub = u.isScreenSharing
      ? { text: 'Képernyőt oszt meg', cls: 'text-danger' }
      : u.isMuted
        ? { text: 'Némítva', cls: 'text-fg-faint' }
        : u.isSpeaking
          ? { text: 'Beszél…', cls: 'text-online' }
          : { text: isSelf ? 'Te · Online' : 'Online', cls: 'text-fg-muted' };

    return (
      <div
        key={u.id}
        onClick={() => {
          if (isSelf && onOpenProfile) onOpenProfile();
          else if (!isSelf && onStartDm) onStartDm(u);
        }}
        title={isSelf ? 'Kattints a profilod szerkesztéséhez' : `Kattints a privát üzenethez vele: ${u.username}`}
        className="flex items-center justify-between gap-2 px-2.5 py-2 min-h-[40px] rounded-xl group transition-all cursor-pointer hover:bg-accent-blue/10"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Avatar user={u} size="sm" status="online" badgeBorderColor="rgb(var(--bg-base))" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate text-fg" title={u.username}>{u.username}</div>
            <div className={`text-[11px] leading-tight flex items-center gap-1 ${sub.cls}`}>
              <span className="truncate">{sub.text}</span>
              {speedTest && (
                <span className="flex items-center gap-0.5 font-medium ml-1 text-online">
                  <Activity className="w-2.5 h-2.5" />
                  {speedTest.ping}ms
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0 text-fg-muted">
          {!isSelf && onStartDm && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStartDm(u);
              }}
              title={`Privát üzenet küldése neki: ${u.username}`}
              className="p-2 rounded-xl hover:text-accent-cyan hover:bg-accent-blue/15 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          )}

          {u.voiceChannel && (
            <>
              {u.isScreenSharing && (
                <span className="text-on-accent bg-danger text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5" title="Képernyőt oszt meg">
                  <Tv className="w-2.5 h-2.5 animate-pulse" />
                  ÉLŐ
                </span>
              )}
              <Volume2 className="w-3.5 h-3.5 text-online"><title>Hangcsatornában</title></Volume2>
              {u.isMuted && <MicOff className="w-3.5 h-3.5 text-danger"><title>Némítva</title></MicOff>}
              {u.isDeafened && <Headphones className="w-3.5 h-3.5 text-danger"><title>Süketítve</title></Headphones>}
            </>
          )}
        </div>
      </div>
    );
  };

  const label = 'text-[10px] font-bold uppercase tracking-[0.16em] mb-2 px-2 text-fg-faint';

  return (
    <div className="w-72 max-w-full lg:w-64 flex flex-col h-full p-3 select-none flex-shrink-0 overflow-y-auto bg-ground/80 backdrop-blur-xl border-l border-white/[0.08]">
      <div className="mb-3 px-2 flex items-center justify-between pb-2 border-b border-white/[0.06]">
        <span className="text-xs font-bold text-fg">Résztvevők</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Panel bezárása"
            className="p-2 rounded-xl text-fg-muted hover:text-fg hover:bg-surface-3 transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0">
        {inVoiceUsers.length > 0 && (
          <div className="mb-4">
            <div className={label}>Hangcsatornában — {inVoiceUsers.length}</div>
            <div className="space-y-0.5">{inVoiceUsers.map(renderUser)}</div>
          </div>
        )}

        <div>
          <div className={label}>Online — {otherOnlineUsers.length}</div>
          <div className="space-y-0.5">{otherOnlineUsers.map(renderUser)}</div>
        </div>
      </div>

      {/* Net Teszt card: own last speed test */}
      <button
        type="button"
        onClick={onOpenSpeedTest}
        title="Net Sebességteszt megnyitása"
        className="mt-3 w-full text-left rounded-2xl p-3 bg-surface-1/55 border border-white/[0.08] hover:border-accent-blue/40 transition-all"
      >
        <div className="flex items-center justify-between text-xs font-semibold text-fg">
          <span className="flex items-center gap-1.5"><Gauge className="w-3.5 h-3.5 text-accent-cyan" /> Net Teszt</span>
          {!st && <span className="text-[10px] font-medium text-fg-muted">Indítás</span>}
        </div>
        {st && (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[
              { v: Math.round(st.download), u: 'Mbps', l: 'LE' },
              { v: Math.round(st.upload), u: 'Mbps', l: 'FEL' },
              { v: Math.round(st.ping), u: 'ms', l: 'PING' }
            ].map((m) => (
              <div key={m.l}>
                <div className="text-lg font-bold text-fg leading-none">{m.v}<span className="text-[9px] font-medium text-fg-muted ml-0.5">{m.u}</span></div>
                <div className="text-[9px] tracking-widest text-fg-faint mt-1">{m.l}</div>
              </div>
            ))}
          </div>
        )}
      </button>
    </div>
  );
}

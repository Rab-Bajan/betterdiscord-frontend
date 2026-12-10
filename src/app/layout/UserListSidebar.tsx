import React from 'react';
import Avatar from '../../shared/ui/Avatar';
import { Volume2, MicOff, Headphones, MonitorUp, Activity, X, MessageSquare, Gauge } from 'lucide-react';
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
    // Sub-line: the most relevant live voice state; plain online users get none (or their ping)
    const sub = !u.voiceChannel
      ? null
      : u.isScreenSharing
        ? { icon: <MonitorUp className="w-3 h-3" />, text: 'Képernyőt oszt meg', cls: 'text-danger' }
        : u.isDeafened
          ? { icon: <Headphones className="w-3 h-3" />, text: 'Süketítve', cls: 'text-fg-faint' }
          : u.isMuted
            ? { icon: <MicOff className="w-3 h-3" />, text: 'Némítva', cls: 'text-fg-faint' }
            : u.isSpeaking
              ? { icon: <Volume2 className="w-3 h-3" />, text: 'Beszél…', cls: 'text-online' }
              : { icon: <Volume2 className="w-3 h-3" />, text: 'Hangcsatornában', cls: 'text-fg-muted' };

    return (
      <div
        key={u.id}
        onClick={() => {
          if (isSelf && onOpenProfile) onOpenProfile();
          else if (!isSelf && onStartDm) onStartDm(u);
        }}
        title={isSelf ? 'Kattints a profilod szerkesztéséhez' : `Kattints a privát üzenethez vele: ${u.username}`}
        className="flex items-center justify-between gap-2 px-2 py-1.5 min-h-[48px] rounded-xl group transition-all cursor-pointer hover:bg-accent-blue/10"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Avatar user={u} size="md" status={u.isMuted || u.isDeafened ? 'idle' : 'online'} speaking={u.isSpeaking} badgeBorderColor="rgb(var(--bg-base))" />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold truncate text-fg leading-tight" title={u.username}>
              {u.username}{isSelf && <span className="ml-1 text-[11px] font-medium text-fg-faint">(Te)</span>}
            </div>
            {(sub || speedTest) && (
              <div className={`text-xs leading-tight mt-0.5 flex items-center gap-1 ${sub?.cls || 'text-fg-muted'}`}>
                {sub && <>{sub.icon}<span className="truncate">{sub.text}</span></>}
                {speedTest && (
                  <span className={`flex items-center gap-0.5 font-medium text-online ${sub ? 'ml-1' : ''}`} title="Utolsó mért ping">
                    <Activity className="w-2.5 h-2.5" />
                    {Math.round(speedTest.ping)}ms
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {!isSelf && onStartDm && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStartDm(u);
            }}
            title={`Privát üzenet küldése neki: ${u.username}`}
            className="p-2 rounded-xl text-fg-muted hover:text-accent-cyan hover:bg-accent-blue/15 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all cursor-pointer flex-shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const label = 'text-[11px] font-bold uppercase tracking-[0.18em] mb-1.5 px-2 text-fg-faint';

  return (
    <div className="w-72 max-w-full lg:w-64 flex flex-col h-full px-3 pt-5 pb-3 select-none flex-shrink-0 overflow-y-auto bg-ground/80 backdrop-blur-xl border-l border-white/[0.08]">
      <div className="lg:hidden mb-3 px-2 flex items-center justify-between pb-2 border-b border-white/[0.06]">
        <span className="text-xs font-bold text-fg">Résztvevők</span>
        <button
          type="button"
          onClick={onClose}
          title="Panel bezárása"
          className="p-2 rounded-xl text-fg-muted hover:text-fg hover:bg-surface-3 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 space-y-5">
        {inVoiceUsers.length > 0 && (
          <div>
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
        className="mt-3 w-full text-left rounded-2xl px-3.5 py-3 bg-surface-1/55 border border-accent-blue/25 hover:border-accent-blue/50 transition-all"
      >
        <div className="flex items-center justify-between text-sm font-bold text-fg">
          <span className="flex items-center gap-2"><Gauge className="w-4 h-4 text-accent-cyan" /> Net Teszt</span>
          <span className="text-[11px] font-medium text-fg-faint">{st ? ago(st.testedAt) : 'Indítás'}</span>
        </div>
        {st && (
          <div className="mt-2 flex items-end justify-between">
            {[
              { v: Math.round(st.download), u: 'Mbps', l: 'LE' },
              { v: Math.round(st.upload), u: 'Mbps', l: 'FEL' },
              { v: Math.round(st.ping), u: 'ms', l: 'PING' }
            ].map((m) => (
              <div key={m.l}>
                <div className="text-[22px] font-extrabold text-fg leading-none tabular-nums">{m.v}<span className="text-[10px] font-medium text-fg-muted ml-0.5">{m.u}</span></div>
                <div className="text-[10px] font-semibold tracking-[0.18em] text-fg-faint mt-1">{m.l}</div>
              </div>
            ))}
          </div>
        )}
      </button>
    </div>
  );
}

// "most" / "5 perce" / "3 órája" / "2 napja"
function ago(ts: number): string {
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 1) return 'most';
  if (min < 60) return `${min} perce`;
  if (min < 1440) return `${Math.floor(min / 60)} órája`;
  return `${Math.floor(min / 1440)} napja`;
}

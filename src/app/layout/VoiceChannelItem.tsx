import React, { useEffect, useState } from 'react';
import { Volume2, MicOff, Headphones, Radio } from 'lucide-react';
import Avatar from '../../shared/ui/Avatar';
import type { PresenceUser } from '../../shared/types';
import type { VoiceChannel } from '../../features/chat/types';
import type { RoomSession } from '../../features/voice-room/types';

/** The sessions running in one voice channel. */
export interface ChannelActivitySessions {
  browser?: RoomSession | undefined;
  watch?: RoomSession | undefined;
  casino?: RoomSession | undefined;
  chess?: RoomSession | undefined;
  empire?: RoomSession | undefined;
  phobia?: RoomSession | undefined;
}

interface VoiceChannelItemProps {
  vc: VoiceChannel;
  isConnectedHere: boolean;
  participants: PresenceUser[];
  currentUserId: string;
  sessions: ChannelActivitySessions;
  onOpenVoiceView: () => void;
  onJoinVoiceChannel: (channelId: string) => void;
  /** When we joined this room (connected room only); drives the duration chip. */
  joinedAt?: number | null;
}

// Egy hangcsatorna a listában: futó tevékenységek jelzése és a bent lévők
export default function VoiceChannelItem({
  vc,
  isConnectedHere,
  participants,
  currentUserId,
  sessions,
  onOpenVoiceView,
  onJoinVoiceChannel,
  joinedAt = null
}: VoiceChannelItemProps) {
  const badges: { s?: RoomSession | undefined; icon: string; tone: string; title: string }[] = [
    { s: sessions.browser, icon: '🌐', tone: 'bg-accent-cyan/20 text-accent-cyan border-accent-cyan/40', title: `Közös Böngésző folyamatban (${sessions.browser?.title || 'Böngésző'})` },
    { s: sessions.watch, icon: '🔴', tone: 'bg-danger/20 text-danger border-danger/40', title: `Közös YouTube folyamatban (${sessions.watch?.title || 'YouTube'})` },
    { s: sessions.casino, icon: '🎰', tone: 'bg-warn/20 text-warn border-warn/40', title: `3D Kaszinó folyamatban (${sessions.casino?.startedBy})` },
    { s: sessions.chess, icon: '♟️', tone: 'bg-accent-blue/20 text-accent-blue border-accent-blue/40', title: `1v1 Sakk folyamatban (${sessions.chess?.startedBy})` },
    { s: sessions.empire, icon: '⚔️', tone: 'bg-online/20 text-online border-online/40', title: `MiskolcEmpire folyamatban (${sessions.empire?.startedBy})` },
    { s: sessions.phobia, icon: '🔦', tone: 'bg-warn/20 text-warn border-warn/40', title: `MiskolcPhobia folyamatban (${sessions.phobia?.startedBy || 'Szellemvadászat'})` }
  ];
  const hasMembers = participants.length > 0;

  const lit = isConnectedHere || hasMembers;

  return (
    <div className={`rounded-2xl border transition-all ${
      isConnectedHere
        ? 'bg-online/[0.08] border-online/40 shadow-[0_0_22px_-10px_rgb(var(--status-online)/0.8)]'
        : hasMembers ? 'bg-online/[0.04] border-online/15' : 'border-transparent hover:bg-accent-blue/10'
    }`}>
      <button
        onClick={() => (isConnectedHere ? onOpenVoiceView() : onJoinVoiceChannel(vc.id))}
        className={`w-full flex items-center justify-between px-3 py-2.5 text-[15px] ${lit ? 'text-fg' : 'text-fg-muted hover:text-fg'}`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
          <Volume2 className={`w-[18px] h-[18px] flex-shrink-0 ${lit ? 'text-online' : ''}`} />
          <span className={`truncate ${isConnectedHere ? 'font-semibold' : 'font-medium'}`} title={vc.name}>{vc.name}</span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0 ml-1.5">
          {badges.map((b) => b.s?.active && (
            <span
              key={b.icon}
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold animate-pulse border ${b.tone}`}
              title={b.title}
            >
              {b.icon}
            </span>
          ))}
          {isConnectedHere && joinedAt && <Elapsed since={joinedAt} />}
          {hasMembers && (
            <span className="md:hidden flex -space-x-1.5 ml-1">
              {participants.slice(0, 4).map((p) => (
                <Avatar key={p.id} user={p} size={22} className="ring-2 ring-[rgb(var(--bg-base))] rounded-full" />
              ))}
            </span>
          )}
        </div>
      </button>

      {hasMembers && (
        <div className="hidden md:block pl-7 pr-2 pb-2 space-y-0.5">
          {participants.map((p) => {
            const isSelf = p.id === currentUserId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between py-1 px-1.5 rounded-lg text-[13px] ${p.isSpeaking ? 'text-fg' : 'text-fg-muted'}`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Avatar user={p} size={22} speaking={p.isSpeaking} />
                  <span className="truncate font-medium" title={p.username}>
                    {p.username} {isSelf && <span className="text-[10px] text-fg-faint">(Te)</span>}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0 ml-1">
                  {p.isScreenSharing && (
                    <span className="text-on-accent bg-danger text-[9px] font-bold px-1.5 py-0.5 rounded leading-none flex items-center gap-0.5">
                      <Radio className="w-2.5 h-2.5 animate-pulse" />
                      ÉLŐ
                    </span>
                  )}
                  {p.isMuted && <MicOff className="w-3.5 h-3.5 text-danger"><title>Mikrofon némítva</title></MicOff>}
                  {p.isDeafened && <Headphones className="w-3.5 h-3.5 text-danger"><title>Süketítve</title></Headphones>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Time spent in the room since we joined (h:mm:ss), ticking every second
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  const text = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  return (
    <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-online/15 border border-online/30 text-online" title="Ennyi ideje vagy bent">
      {text}
    </span>
  );
}

import React from 'react';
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
}

// Egy hangcsatorna a listában: futó tevékenységek jelzése és a bent lévők
export default function VoiceChannelItem({
  vc,
  isConnectedHere,
  participants,
  currentUserId,
  sessions,
  onOpenVoiceView,
  onJoinVoiceChannel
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

  return (
    <div className={`rounded-2xl border transition-all ${
      isConnectedHere || hasMembers ? 'bg-online/[0.07] border-online/25' : 'border-transparent hover:bg-accent-blue/10'
    } ${isConnectedHere ? 'shadow-[0_0_18px_-8px_rgb(var(--status-online)/0.7)]' : ''}`}>
      <button
        onClick={() => (isConnectedHere ? onOpenVoiceView() : onJoinVoiceChannel(vc.id))}
        className={`w-full flex items-center justify-between px-3 py-2.5 md:py-2 text-sm ${isConnectedHere || hasMembers ? 'text-fg' : 'text-fg-muted hover:text-fg'}`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
          <Volume2 className={`w-4 h-4 flex-shrink-0 ${isConnectedHere || hasMembers ? 'text-online' : ''}`} />
          <span className="truncate font-medium" title={vc.name}>{vc.name}</span>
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
        </div>
      </button>

      {hasMembers && (
        <div className="pl-5 pr-2 pb-2 space-y-0.5">
          {participants.map((p) => {
            const isSelf = p.id === currentUserId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between py-1 px-1.5 rounded-lg text-xs ${p.isSpeaking ? 'bg-online/10 text-fg' : 'text-fg-muted'}`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Avatar user={p} size="xs" speaking={p.isSpeaking} />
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

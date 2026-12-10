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
  return (
    <div className="space-y-0.5">
      <button
        onClick={() => {
          if (isConnectedHere) {
            onOpenVoiceView();
          } else {
            onJoinVoiceChannel(vc.id);
          }
        }}
        className="w-full flex items-center justify-between px-3 py-2.5 md:py-2 rounded-xl text-sm transition-all group"
        style={{
          background: isConnectedHere ? 'rgb(var(--status-online)/0.12)' : 'transparent',
          color: isConnectedHere ? 'rgb(var(--status-online))' : 'rgb(var(--text-muted))',
        }}
        onMouseOver={e => { if (!isConnectedHere) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
        onMouseOut={e => { if (!isConnectedHere) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
          <Volume2 className="w-4 h-4 flex-shrink-0" style={{ color: isConnectedHere ? 'rgb(var(--status-online))' : 'rgb(var(--text-muted))' }} />
          <span className="truncate font-medium" title={vc.name}>{vc.name}</span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0 ml-1.5">

          {sessions.browser?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--accent-cyan)/0.2)', color: 'rgb(var(--accent-cyan))', border: '1px solid rgb(var(--accent-cyan)/0.4)' }}
              title={`Közös Böngésző folyamatban (${sessions.browser?.title || 'Böngésző'})`}
            >
              <span>🌐</span>
            </span>
          )}
          {sessions.watch?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--status-danger)/0.2)', color: 'rgb(var(--status-danger))', border: '1px solid rgb(var(--status-danger)/0.4)' }}
              title={`Közös YouTube folyamatban (${sessions.watch?.title || 'YouTube'})`}
            >
              <span>🔴</span>
            </span>
          )}
          {sessions.casino?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--status-warn)/0.2)', color: 'rgb(var(--status-warn))', border: '1px solid rgb(var(--status-warn)/0.4)' }}
              title={`3D Kaszinó folyamatban (${sessions.casino?.startedBy})`}
            >
              <span>🎰</span>
            </span>
          )}
          {sessions.chess?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--accent-blue)/0.2)', color: 'rgb(var(--accent-blue))', border: '1px solid rgb(var(--accent-blue)/0.4)' }}
              title={`1v1 Sakk folyamatban (${sessions.chess?.startedBy})`}
            >
              <span>♟️</span>
            </span>
          )}
          {sessions.empire?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--status-online)/0.2)', color: 'rgb(var(--status-online))', border: '1px solid rgb(var(--status-online)/0.4)' }}
              title={`MiskolcEmpire folyamatban (${sessions.empire?.startedBy})`}
            >
              <span>⚔️</span>
            </span>
          )}
          {sessions.phobia?.active && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse"
              style={{ background: 'rgb(var(--status-warn)/0.2)', color: 'rgb(var(--status-warn))', border: '1px solid rgb(var(--status-warn)/0.4)' }}
              title={`MiskolcPhobia folyamatban (${sessions.phobia?.startedBy || 'Szellemvadászat'})`}
            >
              <span>🔦</span>
            </span>
          )}
          {participants.length > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded-full font-medium" style={{ background: 'rgb(var(--accent-blue)/0.15)', color: 'rgb(var(--text-muted))' }}>
              {participants.length}
            </span>
          )}
        </div>
      </button>

      {/* Connected users under voice channel */}
      {participants.length > 0 && (
        <div className="pl-6 pr-2 py-0.5 space-y-1">
          {participants.map((p) => {
            const isSelf = p.id === currentUserId;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between py-1 px-1.5 rounded-lg text-xs transition-all"
                style={{
                  background: p.isSpeaking ? 'rgb(var(--status-online)/0.08)' : 'transparent',
                  color: p.isSpeaking ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                }}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {/* Avatar with speaking ring */}
                  <Avatar user={p} size="xs" speaking={p.isSpeaking} />
                  <span className="truncate font-medium" title={p.username}>
                    {p.username} {isSelf && <span className="text-[10px]" style={{ color: 'rgb(var(--text-muted))' }}>(Te)</span>}
                  </span>
                </div>

                {/* Voice Status Badges */}
                <div className="flex items-center gap-1.5 flex-shrink-0 ml-1">

                  {p.isScreenSharing && (
                    <span className="text-white text-[9px] font-bold px-1 py-0.5 rounded leading-none flex items-center gap-0.5" style={{ background: 'rgb(var(--status-danger))' }}>
                      <Radio className="w-2.5 h-2.5 animate-pulse" />
                      ÉLŐ
                    </span>
                  )}
                  {p.isMuted && <MicOff className="w-3.5 h-3.5" style={{ color: 'rgb(var(--status-danger))' }}><title>Mikrofon némítva</title></MicOff>}
                  {p.isDeafened && <Headphones className="w-3.5 h-3.5" style={{ color: 'rgb(var(--status-danger))' }}><title>Süketítve</title></Headphones>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

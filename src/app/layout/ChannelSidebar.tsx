import React from 'react';
import {
  Hash,
  Mic,
  MicOff,
  Headphones,
  LogOut,
  ChevronDown,
  Settings,
  Radio,
  MessageSquare,
  BarChart3,
  X
} from 'lucide-react';
import VoiceChannelItem from './VoiceChannelItem';
import VoiceConnectedBar from '../../features/voice-room/components/VoiceConnectedBar';
import Avatar from '../../shared/ui/Avatar';
import type { CurrentUser, VoiceStates } from '../../shared/types';
import type { TextChannel, VoiceChannel } from '../../features/chat/types';
import type { DmPartner } from '../../features/dm/types';
import type { RoomSessions } from '../../features/voice-room/types';

interface ChannelSidebarProps {
  user: CurrentUser;
  textChannels: TextChannel[];
  voiceChannels: VoiceChannel[];
  activeTextChannel: string | null;
  onSelectTextChannel: (channelId: string) => void;
  activeVoiceChannel: string | null;
  onJoinVoiceChannel: (channelId: string) => void;
  onLeaveVoiceChannel: () => void;
  voiceStates: VoiceStates;
  isMuted: boolean;
  isDeafened: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  isScreenSharing: boolean;
  onToggleScreenShare: () => void;
  onOpenVoiceView: () => void;
  isAnalysisActive?: boolean;
  onOpenAnalysis?: () => void;
  casinoSessions?: RoomSessions;
  watchSessions?: RoomSessions;
  chessSessions?: RoomSessions;
  empireSessions?: RoomSessions;
  isEmpireActive?: boolean;
  onOpenEmpire?: () => void;
  phobiaSessions?: RoomSessions;
  isPhobiaActive?: boolean;
  onOpenPhobia?: () => void;
  browserSessions?: RoomSessions;
  dmPartners?: DmPartner[];
  activeDmPartnerId?: string | null | undefined;
  onSelectDmPartner?: (partner: DmPartner) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onCloseMobile?: () => void;
}

export default function ChannelSidebar({
  user,
  textChannels,
  voiceChannels,
  activeTextChannel,
  onSelectTextChannel,
  activeVoiceChannel,
  onJoinVoiceChannel,
  onLeaveVoiceChannel,
  voiceStates,
  isMuted,
  isDeafened,
  onToggleMute,
  onToggleDeafen,
  isScreenSharing,
  onToggleScreenShare,
  onOpenVoiceView,
  isAnalysisActive = false,
  onOpenAnalysis,
  casinoSessions = {},
  watchSessions = {},
  chessSessions = {},
  empireSessions = {},
  isEmpireActive = false,
  onOpenEmpire,
  phobiaSessions = {},
  isPhobiaActive = false,
  onOpenPhobia,
  browserSessions = {},
  dmPartners = [],
  activeDmPartnerId = null,
  onSelectDmPartner,
  onOpenProfile,
  onLogout,
  onCloseMobile
}: ChannelSidebarProps) {
  const currentVoiceObj = voiceChannels.find(vc => vc.id === activeVoiceChannel);

  return (
    <div className="w-72 max-w-full md:w-64 flex flex-col h-full select-none flex-shrink-0" style={{ background: 'rgb(var(--bg-base))', borderRight: '1px solid rgb(var(--accent-blue)/0.12)' }}>
      {/* SharkVoic Logo Header */}
      <div className="h-14 px-4 flex items-center justify-between font-bold cursor-pointer transition" style={{ borderBottom: '1px solid rgb(var(--accent-blue)/0.12)' }}>
        <div className="flex items-center gap-2.5 truncate min-w-0">
          {/* Shark fin SVG */}
          <svg width="26" height="26" viewBox="0 0 40 40" fill="none" className="flex-shrink-0">
            <path d="M5 32 L18 8 L22 20 L30 14 L35 32 Z" fill="#7655F5" opacity="0.9"/>
            <path d="M18 8 L22 20 L30 14" fill="none" stroke="#536CFF" strokeWidth="1.5"/>
            <ellipse cx="20" cy="30" rx="15" ry="3" fill="#536CFF" opacity="0.3"/>
          </svg>
          <span className="font-black tracking-tight text-base" style={{ color: 'rgb(var(--text-primary))' }}>SharkVoic</span>
        </div>
        <div className="flex items-center gap-1">
          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              title="Menü bezárása"
              className="p-2 rounded-xl md:hidden text-shark-muted hover:text-white hover:bg-shark-elevated transition"
              style={{ color: 'rgb(var(--text-primary))', background: 'rgb(var(--surface-2))' }}
            >
              <X className="w-6 h-6" />
            </button>
          )}
          <ChevronDown className="w-4 h-4 hidden md:block flex-shrink-0" style={{ color: 'rgb(var(--text-muted))' }} />
        </div>
      </div>

      {/* Channels List */}
      <div className="flex-1 overflow-y-auto px-2 py-4 space-y-5">
        {/* Eszközök */}
        {(onOpenAnalysis || onOpenEmpire || onOpenPhobia) && (
          <div>
            <div className="px-2 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-widest" style={{ color: 'rgb(var(--text-muted))' }}>Eszközök</span>
            </div>
            {onOpenAnalysis && (
            <button
              onClick={onOpenAnalysis}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all"
              style={{
                background: isAnalysisActive ? 'rgb(var(--accent-blue)/0.2)' : 'transparent',
                color: isAnalysisActive ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                borderLeft: isAnalysisActive ? '2px solid rgb(var(--accent-blue))' : '2px solid transparent'
              }}
              onMouseOver={e => { if (!isAnalysisActive) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
              onMouseOut={e => { if (!isAnalysisActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
            >
              <BarChart3 className="w-4 h-4 flex-shrink-0" style={{ color: isAnalysisActive ? 'rgb(var(--accent-blue))' : 'rgb(var(--text-muted))' }} />
              <span className="truncate font-medium">Játszma elemzés</span>
              <span className="ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'rgb(var(--accent-blue)/0.2)', color: 'rgb(var(--text-muted))' }}>♟</span>
            </button>
            )}
            {onOpenEmpire && (
            <button
              onClick={onOpenEmpire}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all"
              style={{
                background: isEmpireActive ? 'rgb(var(--accent-blue)/0.2)' : 'transparent',
                color: isEmpireActive ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                borderLeft: isEmpireActive ? '2px solid rgb(var(--accent-blue))' : '2px solid transparent'
              }}
              onMouseOver={e => { if (!isEmpireActive) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
              onMouseOut={e => { if (!isEmpireActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
            >
              <span className="w-4 h-4 flex-shrink-0 text-sm leading-4 text-center">⚔️</span>
              <span className="truncate font-medium">MiskolcEmpire</span>
              {Object.values(empireSessions || {}).some((s) => s?.active) && (
                <span className="ml-auto w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }} title="Valahol épp folyik egy meccs"></span>
              )}
            </button>
            )}
            {onOpenPhobia && (
            <button
              onClick={onOpenPhobia}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all"
              style={{
                background: isPhobiaActive ? 'rgb(var(--accent-blue)/0.2)' : 'transparent',
                color: isPhobiaActive ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                borderLeft: isPhobiaActive ? '2px solid rgb(var(--accent-blue))' : '2px solid transparent'
              }}
              onMouseOver={e => { if (!isPhobiaActive) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
              onMouseOut={e => { if (!isPhobiaActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
            >
              <span className="w-4 h-4 flex-shrink-0 text-sm leading-4 text-center">🔦</span>
              <span className="truncate font-medium">MiskolcPhobia</span>
              {Object.values(phobiaSessions || {}).some((s) => s?.active) && (
                <span className="ml-auto w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }} title="Valahol épp folyik egy szellemvadászat"></span>
              )}
            </button>
            )}
          </div>
        )}

        {/* Szöveges csatornák */}
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-widest" style={{ color: 'rgb(var(--text-muted))' }}>
              Szobák
            </span>
          </div>
          <div className="space-y-0.5">
            {textChannels.map((ch) => {
              const isActive = activeTextChannel === ch.id;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectTextChannel(ch.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-sm transition-all group"
                  style={{
                    background: isActive ? 'rgb(var(--accent-blue)/0.2)' : 'transparent',
                    color: isActive ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                    borderLeft: isActive ? '2px solid rgb(var(--accent-blue))' : '2px solid transparent',
                  }}
                  onMouseOver={e => { if (!isActive) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
                  onMouseOut={e => { if (!isActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
                >
                  <Hash className="w-4 h-4 flex-shrink-0" style={{ color: isActive ? 'rgb(var(--accent-blue))' : 'rgb(var(--text-muted))' }} />
                  <span className="truncate font-medium" title={ch.name}>{ch.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hangcsatornák (VoIP) */}
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: 'rgb(var(--text-muted))' }}>
              <Radio className="w-3 h-3" style={{ color: 'rgb(var(--status-online))' }} />
              Hangcsatornák
            </span>
          </div>
          <div className="space-y-1">
            {voiceChannels.map((vc) => (
              <VoiceChannelItem
                key={vc.id}
                vc={vc}
                isConnectedHere={activeVoiceChannel === vc.id}
                participants={voiceStates[vc.id] || []}
                currentUserId={user.id}
                sessions={{
                  browser: browserSessions[vc.id],
                  watch: watchSessions[vc.id],
                  casino: casinoSessions[vc.id],
                  chess: chessSessions[vc.id],
                  empire: empireSessions[vc.id],
                  phobia: phobiaSessions[vc.id]
                }}
                onOpenVoiceView={onOpenVoiceView}
                onJoinVoiceChannel={onJoinVoiceChannel}
              />
            ))}
          </div>

          {/* Direct Messages (Privát Üzenetek) Szekció */}
          {dmPartners && dmPartners.length > 0 && (
            <div className="mt-5">
              <div className="px-2 mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider" style={{ color: 'rgb(var(--text-muted))' }}>
                <div className="flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-accent-blue" />
                  <span>Közvetlen Üzenetek</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-surface-2 text-fg-muted">
                  {dmPartners.length}
                </span>
              </div>

              <div className="space-y-1">
                {dmPartners.map((partner) => {
                  const isSelected = activeDmPartnerId === partner.id;
                  return (
                    <button
                      key={partner.id}
                      onClick={() => onSelectDmPartner && onSelectDmPartner(partner)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer group"
                      style={{
                        background: isSelected ? 'linear-gradient(135deg, rgb(var(--accent-blue)/0.25), rgb(var(--accent-cyan)/0.25))' : 'transparent',
                        color: isSelected ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))',
                        border: isSelected ? '1px solid rgb(var(--accent-blue)/0.35)' : '1px solid transparent'
                      }}
                      onMouseOver={e => { if (!isSelected) { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.08)'; e.currentTarget.style.color = 'rgb(var(--text-primary))'; } }}
                      onMouseOut={e => { if (!isSelected) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; } }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Avatar user={partner} size="sm" status="online" badgeBorderColor="rgb(var(--bg-base))" />
                        <span className="truncate font-medium" title={partner.username}>{partner.username}</span>
                      </div>

                      {partner.hasUnread && (
                        <span className="w-2 h-2 rounded-full bg-danger animate-pulse flex-shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Voice Connection Bar (if connected) */}
      {activeVoiceChannel && (
        <VoiceConnectedBar
          channelName={currentVoiceObj ? currentVoiceObj.name : 'Hang'}
          onDisconnect={onLeaveVoiceChannel}
          onOpenVoiceView={onOpenVoiceView}
          isScreenSharing={isScreenSharing}
          onToggleScreenShare={onToggleScreenShare}
        />
      )}

      {/* Bottom User Bar */}
      <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-1 gap-y-1" style={{ borderTop: '1px solid rgb(var(--accent-blue)/0.12)', background: 'rgb(var(--bg-void))' }}>
        <div 
          onClick={onOpenProfile}
          title="Kattints a profilod szerkesztéséhez"
          className="flex items-center gap-2.5 min-w-[96px] flex-1 mr-1 cursor-pointer group"
        >
          <Avatar user={user} size="md" status="online" badgeBorderColor="rgb(var(--bg-void))" className="transition-transform group-hover:scale-105" />
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate leading-tight group-hover:text-accent-blue transition" title={user.username} style={{ color: 'rgb(var(--text-primary))' }}>
              {user.username}
            </div>
            <div className="text-[11px] leading-tight" style={{ color: 'rgb(var(--status-online))' }}>
              Online
            </div>
          </div>
        </div>

        {/* User Controls: Mic, Headphones, Settings, Logout */}
        <div className="flex items-center gap-0.5 flex-shrink-0 ml-auto">
          <button
            onClick={onToggleMute}
            title={isMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'}
            className="w-10 h-10 md:w-9 md:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer"
            style={{ color: isMuted ? 'rgb(var(--status-danger))' : 'rgb(var(--text-muted))' }}
            onMouseOver={e => e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'}
            onMouseOut={e => e.currentTarget.style.background = 'transparent'}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            onClick={onToggleDeafen}
            title={isDeafened ? 'Süketítés feloldása' : 'Süketítés (hangok némítása)'}
            className="w-10 h-10 md:w-9 md:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer"
            style={{ color: isDeafened ? 'rgb(var(--status-danger))' : 'rgb(var(--text-muted))' }}
            onMouseOver={e => e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'}
            onMouseOut={e => e.currentTarget.style.background = 'transparent'}
          >
            <Headphones className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenProfile}
            title="Profil beállítások / Szerkesztés"
            className="w-10 h-10 md:w-9 md:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer"
            style={{ color: 'rgb(var(--text-muted))' }}
            onMouseOver={e => { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'; e.currentTarget.style.color = 'rgb(var(--accent-blue))'; }}
            onMouseOut={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; }}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            onClick={onLogout}
            title="Kijelentkezés"
            className="w-10 h-10 md:w-9 md:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer"
            style={{ color: 'rgb(var(--text-muted))' }}
            onMouseOver={e => { e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'; e.currentTarget.style.color = 'rgb(var(--status-danger))'; }}
            onMouseOut={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgb(var(--text-muted))'; }}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

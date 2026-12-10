import React from 'react';
import {
  Hash,
  Mic,
  MicOff,
  Headphones,
  LogOut,
  Settings,
  MessageSquare,
  BarChart3,
  X,
  Swords,
  Ghost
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
  onlineCount?: number;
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
  onCloseMobile,
  onlineCount
}: ChannelSidebarProps) {
  const voiceCount = Object.values(voiceStates).reduce((n, list) => n + list.length, 0);
  const currentVoiceObj = voiceChannels.find(vc => vc.id === activeVoiceChannel);

  return (
    <div className="w-72 max-w-full md:w-64 flex flex-col h-full select-none flex-shrink-0 bg-ground/80 backdrop-blur-xl border-r border-white/[0.08]">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-accent-grad text-on-accent flex items-center justify-center font-black text-lg flex-shrink-0 shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)]">S</div>
          <div className="min-w-0">
            <div className="font-black tracking-tight text-base text-fg leading-tight">SharkVoic</div>
            {onlineCount !== undefined && (
              <div className="text-[11px] text-fg-muted leading-tight flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-online" />
                {onlineCount} online{voiceCount > 0 && ` · ${voiceCount} hangban`}
              </div>
            )}
          </div>
        </div>
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            title="Menü bezárása"
            className="p-2 rounded-xl md:hidden text-fg hover:bg-surface-3 bg-surface-2 transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Channels List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {/* Szöveges csatornák */}
        <div>
          <SectionLabel>Szöveges csatornák</SectionLabel>
          <div className="space-y-0.5">
            {textChannels.map((ch) => (
              <NavRow key={ch.id} active={activeTextChannel === ch.id} onClick={() => onSelectTextChannel(ch.id)} icon={<Hash className="w-4 h-4" />} label={ch.name} />
            ))}
          </div>
        </div>

        {/* Hangcsatornák (VoIP) */}
        <div>
          <SectionLabel>Hangcsatornák</SectionLabel>
          <div className="space-y-1.5">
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
        </div>

        {/* Játékok / eszközök */}
        {(onOpenAnalysis || onOpenEmpire || onOpenPhobia) && (
          <div>
            <SectionLabel>Játékok</SectionLabel>
            <div className="space-y-0.5">
              {onOpenEmpire && (
                <NavRow
                  active={isEmpireActive}
                  onClick={onOpenEmpire}
                  icon={<Chip tone="warn"><Swords className="w-4 h-4" /></Chip>}
                  label="MiskolcEmpire"
                  trailing={Object.values(empireSessions || {}).some((s) => s?.active) && (
                    <span className="ml-auto w-2 h-2 rounded-full bg-online animate-pulse" title="Valahol épp folyik egy meccs" />
                  )}
                />
              )}
              {onOpenPhobia && (
                <NavRow
                  active={isPhobiaActive}
                  onClick={onOpenPhobia}
                  icon={<Chip tone="indigo"><Ghost className="w-4 h-4" /></Chip>}
                  label="MiskolcPhobia"
                  trailing={Object.values(phobiaSessions || {}).some((s) => s?.active) && (
                    <span className="ml-auto w-2 h-2 rounded-full bg-online animate-pulse" title="Valahol épp folyik egy szellemvadászat" />
                  )}
                />
              )}
              {onOpenAnalysis && (
                <NavRow active={isAnalysisActive} onClick={onOpenAnalysis} icon={<Chip tone="cyan"><BarChart3 className="w-4 h-4" /></Chip>} label="Játszma elemzés" />
              )}
            </div>
          </div>
        )}

        {/* Direct Messages (Privát Üzenetek) */}
        {dmPartners && dmPartners.length > 0 && (
          <div>
            <SectionLabel>
              <MessageSquare className="w-3 h-3" /> Közvetlen üzenetek
              <span className="ml-auto text-[10px] px-1.5 rounded-full bg-surface-2 text-fg-muted">{dmPartners.length}</span>
            </SectionLabel>
            <div className="space-y-0.5">
              {dmPartners.map((partner) => (
                <NavRow
                  key={partner.id}
                  active={activeDmPartnerId === partner.id}
                  onClick={() => onSelectDmPartner && onSelectDmPartner(partner)}
                  icon={<Avatar user={partner} size="sm" status="online" badgeBorderColor="rgb(var(--bg-base))" />}
                  label={partner.username}
                  trailing={partner.hasUnread && <span className="ml-auto w-2 h-2 rounded-full bg-danger animate-pulse flex-shrink-0" />}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Voice Connection card (if connected) */}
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
      <div className="px-3 py-2.5 flex items-center justify-between gap-1 border-t border-white/[0.06] bg-void/60">
        <div
          onClick={onOpenProfile}
          title="Kattints a profilod szerkesztéséhez"
          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group"
        >
          <Avatar user={user} size="md" status="online" badgeBorderColor="rgb(var(--bg-void))" className="transition-transform group-hover:scale-105" />
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate leading-tight text-fg group-hover:text-accent-cyan transition" title={user.username}>{user.username}</div>
            <div className="text-[11px] leading-tight text-online">Online</div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 flex-shrink-0">
          <FootBtn onClick={onToggleMute} title={isMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'} danger={isMuted}>
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </FootBtn>
          <FootBtn onClick={onToggleDeafen} title={isDeafened ? 'Süketítés feloldása' : 'Süketítés (hangok némítása)'} danger={isDeafened}>
            <Headphones className="w-4 h-4" />
          </FootBtn>
          <FootBtn onClick={onOpenProfile} title="Profil beállítások / Szerkesztés"><Settings className="w-4 h-4" /></FootBtn>
          <FootBtn onClick={onLogout} title="Kijelentkezés" hoverDanger><LogOut className="w-4 h-4" /></FootBtn>
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2 mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-faint">{children}</div>;
}

const CHIP_TONE = { warn: 'bg-warn/15 text-warn', indigo: 'bg-accent-indigo/20 text-accent-indigo', cyan: 'bg-accent-cyan/15 text-accent-cyan' };
// Colored icon chip for game rows
function Chip({ tone, children }: { tone: keyof typeof CHIP_TONE; children: React.ReactNode }) {
  return <span className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${CHIP_TONE[tone]}`}>{children}</span>;
}

// Sidebar row: active = glass pill with glow border
function NavRow({ active, onClick, icon, label, trailing }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; trailing?: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-sm text-left transition-all border ${
        active
          ? 'bg-accent-blue/20 border-accent-blue/50 text-fg shadow-[0_0_18px_-6px_rgb(var(--accent-blue)/0.7)]'
          : 'border-transparent text-fg-muted hover:bg-accent-blue/10 hover:text-fg'
      }`}
    >
      <span className={`flex-shrink-0 flex items-center ${active ? 'text-accent-cyan' : ''}`}>{icon}</span>
      <span className="truncate font-medium" title={label}>{label}</span>
      {trailing}
    </button>
  );
}

function FootBtn({ onClick, title, danger = false, hoverDanger = false, children }: { onClick: () => void; title: string; danger?: boolean; hoverDanger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`w-10 h-10 md:w-9 md:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer hover:bg-accent-blue/15 ${
        danger ? 'text-danger' : hoverDanger ? 'text-fg-muted hover:text-danger' : 'text-fg-muted hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

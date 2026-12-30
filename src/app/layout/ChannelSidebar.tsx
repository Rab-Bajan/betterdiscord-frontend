import React, { useState } from 'react';
import {
  Hash,
  Mic,
  MicOff,
  Headphones,
  Settings,
  MessageSquare,
  BarChart3,
  X,
  Swords,
  Ghost,
  Footprints,
  ChevronDown,
  PenTool,
  Code2,
  Tv,
  Crown,
  Dices,
  Home,
  AtSign,
  Gamepad2,
  Radio,
  Presentation
} from 'lucide-react';
import VoiceChannelItem from './VoiceChannelItem';
import VoiceConnectedBar from '../../features/voice-room/components/VoiceConnectedBar';
import RadioMiniPlayer from '../../features/radio/components/RadioMiniPlayer';
import Avatar from '../../shared/ui/Avatar';
import type { CurrentUser, VoiceStates } from '../../shared/types';
import type { TextChannel, VoiceChannel } from '../../features/chat/types';
import type { DmPartner } from '../../features/dm/types';
import type { RoomSessions, RoomSubView } from '../../features/voice-room/types';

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
  isRiderActive?: boolean;
  onOpenRider?: () => void;
  browserSessions?: RoomSessions;
  isRadioActive: boolean;
  onOpenRadio: () => void;
  dmPartners?: DmPartner[];
  activeDmPartnerId?: string | null | undefined;
  onSelectDmPartner?: (partner: DmPartner) => void;
  onOpenProfile: () => void;
  onCloseMobile?: () => void;
  onlineCount?: number;
  /** Unread message count per text channel. */
  unreadCounts?: Record<string, number>;
  /** When we joined the current voice room. */
  voiceJoinedAt?: number | null;
  /** Opens an activity in the current voice room; only passed while connected. */
  onOpenActivity?: ((view: RoomSubView) => void) | undefined;
}

type MobileTab = 'server' | 'dm' | 'games';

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
  isRiderActive = false,
  onOpenRider,
  browserSessions = {},
  isRadioActive,
  onOpenRadio,
  dmPartners = [],
  activeDmPartnerId = null,
  onSelectDmPartner,
  onOpenProfile,
  onCloseMobile,
  onlineCount,
  unreadCounts = {},
  voiceJoinedAt = null,
  onOpenActivity
}: ChannelSidebarProps) {
  const [tab, setTab] = useState<MobileTab>('server');
  // Mobile shows one tab's sections; desktop shows them all
  const only = (t: MobileTab) => (tab === t ? '' : 'hidden md:block');
  const roomLive = (sessions: RoomSessions) => !!(activeVoiceChannel && sessions[activeVoiceChannel]?.active);
  const anyLive = (sessions: RoomSessions) => Object.values(sessions).some((s) => s?.active);
  const dmUnread = dmPartners.some((p) => p.hasUnread);
  const voiceCount = Object.values(voiceStates).reduce((n, list) => n + list.length, 0);
  const currentVoiceObj = voiceChannels.find(vc => vc.id === activeVoiceChannel);

  return (
    <div className="flex-1 min-h-0 w-full md:w-[268px] md:flex-none flex flex-col select-none bg-ground/80 backdrop-blur-xl border border-white/[0.08] md:border-y-0 md:border-l-0 rounded-t-[28px] md:rounded-none overflow-hidden">
      {/* Server header */}
      <div className="px-5 md:px-4 pt-5 pb-3 md:pt-4 flex items-center justify-between">
        <div className="min-w-0">
          <div className="font-extrabold tracking-tight text-xl md:text-lg text-fg leading-tight">SharkVoic</div>
          {onlineCount !== undefined && (
            <div className="hidden md:flex text-xs text-fg-muted leading-tight items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-online" />
              {onlineCount} online · {voiceCount} hangban
            </div>
          )}
        </div>
        <button onClick={onOpenProfile} title="Beállítások" className="hidden md:flex p-1.5 rounded-lg text-fg-muted hover:text-fg hover:bg-surface-3 transition">
          <ChevronDown className="w-5 h-5" />
        </button>
        {onCloseMobile && (
          <button onClick={onCloseMobile} title="Menü bezárása" className="p-2 rounded-xl md:hidden text-fg-muted hover:text-fg hover:bg-surface-3 transition">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Channels List */}
      <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4 space-y-5">
        <div className={only('server')}>
          <SectionLabel>Szöveges csatornák</SectionLabel>
          <div className="space-y-1">
            {textChannels.map((ch) => {
              const unread = activeTextChannel === ch.id ? 0 : unreadCounts[ch.id] || 0;
              return (
                <NavRow
                  key={ch.id}
                  active={activeTextChannel === ch.id}
                  onClick={() => onSelectTextChannel(ch.id)}
                  icon={<Hash className="w-[18px] h-[18px]" />}
                  label={ch.name}
                  bold={unread > 0}
                  trailing={unread > 0 && (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-accent-blue text-on-accent text-[11px] font-bold flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>
                  )}
                />
              );
            })}
          </div>
        </div>

        <div className={only('server')}>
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
                joinedAt={activeVoiceChannel === vc.id ? voiceJoinedAt : null}
              />
            ))}
          </div>
        </div>

        <div className={only('server')}>
          <SectionLabel>Rádió</SectionLabel>
          <NavRow active={isRadioActive} onClick={onOpenRadio} icon={<GameChip tone="cyan"><Radio className="w-4 h-4" /></GameChip>} label="Földgömb rádió" />
        </div>

        {/* Tevékenységek: only inside a voice room, they open there */}
        {onOpenActivity && (
          <div className={only('server')}>
            <SectionLabel>Tevékenységek</SectionLabel>
            <div className="grid grid-cols-3 gap-2">
              <ActivityTile onClick={() => onOpenActivity('whiteboard')} icon={<PenTool className="w-5 h-5 text-accent-cyan" />} label="Rajztábla" />
              <ActivityTile onClick={() => onOpenActivity('code')} icon={<Code2 className="w-5 h-5 text-accent-blue" />} label="Kód" />
              <ActivityTile onClick={() => onOpenActivity('watch')} icon={<Tv className="w-5 h-5 text-accent-indigo" />} label="Watch" live={roomLive(watchSessions)} />
              <ActivityTile onClick={() => onOpenActivity('slides')} icon={<Presentation className="w-5 h-5 text-warn" />} label="Diák" />
            </div>
          </div>
        )}

        {/* Játékok */}
        <div className={only('games')}>
          <SectionLabel>Játékok</SectionLabel>
          <div className="space-y-1">
            {onOpenEmpire && (
              <NavRow active={isEmpireActive} onClick={onOpenEmpire} icon={<GameChip tone="warn"><Swords className="w-4 h-4" /></GameChip>} label="MiskolcEmpire" trailing={anyLive(empireSessions) && <LiveChip />} />
            )}
            {onOpenPhobia && (
              <NavRow active={isPhobiaActive} onClick={onOpenPhobia} icon={<GameChip tone="indigo"><Ghost className="w-4 h-4" /></GameChip>} label="MiskolcPhobia" trailing={anyLive(phobiaSessions) && <LiveChip />} />
            )}
            {onOpenRider && (
              <NavRow active={isRiderActive} onClick={onOpenRider} icon={<GameChip tone="online"><Footprints className="w-4 h-4" /></GameChip>} label="MiskolcRider" />
            )}
            {onOpenActivity && (
              <>
                <NavRow active={false} onClick={() => onOpenActivity('chess')} icon={<GameChip tone="blue"><Crown className="w-4 h-4" /></GameChip>} label="Sakk" trailing={roomLive(chessSessions) && <LiveChip />} />
                <NavRow active={false} onClick={() => onOpenActivity('casino')} icon={<GameChip tone="online"><Dices className="w-4 h-4" /></GameChip>} label="Kaszinó" trailing={roomLive(casinoSessions) && <LiveChip />} />
              </>
            )}
            {onOpenAnalysis && (
              <NavRow active={isAnalysisActive} onClick={onOpenAnalysis} icon={<GameChip tone="cyan"><BarChart3 className="w-4 h-4" /></GameChip>} label="Játszma elemzés" />
            )}
          </div>
        </div>

        {/* Közvetlen üzenetek */}
        {(dmPartners.length > 0 || tab === 'dm') && (
          <div className={only('dm')}>
            <SectionLabel>
              <MessageSquare className="w-3 h-3" /> Közvetlen üzenetek
              <span className="ml-auto text-[10px] px-1.5 rounded-full bg-surface-2 text-fg-muted">{dmPartners.length}</span>
            </SectionLabel>
            {dmPartners.length === 0 && <div className="px-3 py-2 text-sm text-fg-muted">Még nincs privát beszélgetésed. Írj valakinek a taglistából!</div>}
            <div className="space-y-1">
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

      {/* Hang csatlakoztatva */}
      {activeVoiceChannel && (
        <VoiceConnectedBar
          channelName={currentVoiceObj ? currentVoiceObj.name : 'Hang'}
          onDisconnect={onLeaveVoiceChannel}
          onOpenVoiceView={onOpenVoiceView}
          isScreenSharing={isScreenSharing}
          onToggleScreenShare={onToggleScreenShare}
        />
      )}

      <RadioMiniPlayer onOpen={onOpenRadio} />

      {/* User bar (desktop); mobile uses the tab bar's Profil */}
      <div className="hidden md:flex px-3 py-3 items-center justify-between gap-1 border-t border-white/[0.06] bg-void/50">
        <div
          onClick={onOpenProfile}
          title="Kattints a profilod szerkesztéséhez"
          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group"
        >
          <Avatar user={user} size="md" status="online" badgeBorderColor="rgb(var(--bg-void))" className="transition-transform group-hover:scale-105" />
          <div className="min-w-0">
            <div className="text-sm font-bold truncate leading-tight text-fg group-hover:text-accent-cyan transition" title={user.username}>{user.username}</div>
            <div className="text-xs leading-tight text-online">Online</div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 flex-shrink-0">
          <FootBtn onClick={onToggleMute} title={isMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'} danger={isMuted}>
            {isMuted ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
          </FootBtn>
          <FootBtn onClick={onToggleDeafen} title={isDeafened ? 'Süketítés feloldása' : 'Süketítés (hangok némítása)'} danger={isDeafened}>
            <Headphones className="w-[18px] h-[18px]" />
          </FootBtn>
          <FootBtn onClick={onOpenProfile} title="Beállítások (kijelentkezés is itt)"><Settings className="w-[18px] h-[18px]" /></FootBtn>
        </div>
      </div>

      {/* Mobile tab bar */}
      <div className="md:hidden flex items-stretch justify-around px-2 pt-2 pb-3 border-t border-white/[0.08] bg-void/70">
        <TabBtn active={tab === 'server'} onClick={() => setTab('server')} icon={<Home className="w-5 h-5" />} label="Szerver" />
        <TabBtn active={tab === 'dm'} onClick={() => setTab('dm')} icon={<AtSign className="w-5 h-5" />} label="Üzenetek" dot={dmUnread} />
        <TabBtn active={tab === 'games'} onClick={() => setTab('games')} icon={<Gamepad2 className="w-5 h-5" />} label="Játékok" />
        <TabBtn active={false} onClick={onOpenProfile} icon={<Avatar user={user} size={26} status="online" badgeBorderColor="rgb(var(--bg-void))" />} label="Profil" />
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2 mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-faint">{children}</div>;
}

const CHIP_TONE = {
  warn: 'bg-warn/10 border-warn/40 text-warn',
  indigo: 'bg-accent-indigo/10 border-accent-indigo/40 text-accent-indigo',
  cyan: 'bg-accent-cyan/10 border-accent-cyan/40 text-accent-cyan',
  blue: 'bg-accent-blue/10 border-accent-blue/40 text-accent-blue',
  online: 'bg-online/10 border-online/40 text-online'
};
// Colored icon chip for game rows
function GameChip({ tone, children }: { tone: keyof typeof CHIP_TONE; children: React.ReactNode }) {
  return <span className={`w-7 h-7 rounded-lg border flex items-center justify-center flex-shrink-0 ${CHIP_TONE[tone]}`}>{children}</span>;
}

// "• MECCS": a match is running
function LiveChip() {
  return <span className="ml-auto text-[9px] font-extrabold tracking-wider px-1.5 py-0.5 rounded-md bg-warn/15 border border-warn/30 text-warn" title="Épp folyik egy meccs">• MECCS</span>;
}

function ActivityTile({ onClick, icon, label, live = false }: { onClick: () => void; icon: React.ReactNode; label: string; live?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${label} megnyitása a hangszobában`}
      className={`h-[66px] md:h-[60px] rounded-xl border flex flex-col items-center justify-center gap-1.5 text-xs md:text-[11px] font-medium text-fg-muted hover:text-fg transition-all ${
        live ? 'bg-accent-cyan/10 border-accent-cyan/40' : 'bg-surface-2/50 border-white/[0.08] hover:border-accent-blue/40 hover:bg-accent-blue/10'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function TabBtn({ active, onClick, icon, label, dot = false }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; dot?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`relative flex-1 flex flex-col items-center gap-1 text-[11px] font-semibold ${active ? 'text-fg' : 'text-fg-faint hover:text-fg'}`}>
      <span className={`h-8 px-3 rounded-xl flex items-center justify-center ${active ? 'bg-accent-blue/20 text-accent-cyan' : ''}`}>{icon}</span>
      {label}
      {dot && <span className="absolute top-0 right-1/4 w-2 h-2 rounded-full bg-danger" />}
    </button>
  );
}

// Sidebar row: active = glass pill with glow border
function NavRow({ active, onClick, icon, label, trailing, bold = false }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; trailing?: React.ReactNode; bold?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-2.5 md:py-2 rounded-xl text-[15px] text-left transition-all border ${
        active
          ? 'bg-accent-blue/25 border-accent-blue/60 text-fg font-semibold shadow-[0_0_20px_-6px_rgb(var(--accent-blue)/0.8)]'
          : `border-transparent hover:bg-accent-blue/10 hover:text-fg ${bold ? 'text-fg font-semibold' : 'text-fg-muted font-medium'}`
      }`}
    >
      <span className={`flex-shrink-0 flex items-center ${active ? 'text-accent-cyan' : 'text-fg-faint'}`}>{icon}</span>
      <span className="truncate" title={label}>{label}</span>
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

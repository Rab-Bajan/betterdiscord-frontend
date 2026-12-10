import React from 'react';
import { Hash, Users, PhoneCall, Gauge, Menu, History, SlidersHorizontal, ArrowRight } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import { IconButton } from '../../../shared/ui/controls';
import DMCallButton from '../../call/components/DMCallButton';
import type { CallPartner } from '../../call/types';
import type { PresenceUser } from '../../../shared/types';
import type { TextChannel } from '../types';

const STACK_SIZE = 4;

interface ChatHeaderProps {
  channel: TextChannel | null | undefined;
  isDm: boolean;
  dmPartner: CallPartner | null;
  onOpenMobileSidebar?: (() => void) | undefined;
  onStartCall?: ((partner: CallPartner) => void) | undefined;
  callBusy: boolean;
  onOpenCallHistory?: (() => void) | undefined;
  onOpenCallSettings?: (() => void) | undefined;
  onOpenSpeedTest?: (() => void) | undefined;
  activeVoiceChannel: string | null | undefined;
  onJoinVoiceChannel: (channelId: string) => void;
  showUserList: boolean;
  onToggleUserList: () => void;
  onlineUsers: PresenceUser[];
  inVoiceCount: number;
}

// A csatorna / privát beszélgetés fejléce a műveletgombokkal
export default function ChatHeader({
  channel,
  isDm,
  dmPartner,
  onOpenMobileSidebar,
  onStartCall,
  callBusy,
  onOpenCallHistory,
  onOpenCallSettings,
  onOpenSpeedTest,
  activeVoiceChannel,
  onJoinVoiceChannel,
  showUserList,
  onToggleUserList,
  onlineUsers,
  inVoiceCount
}: ChatHeaderProps) {
  const stack = onlineUsers.slice(0, STACK_SIZE);
  const extra = onlineUsers.length - stack.length;

  return (
    <div className="h-16 md:h-[68px] px-3 sm:px-5 gap-2 flex items-center justify-between flex-shrink-0 z-10 min-w-0 bg-surface-1/55 backdrop-blur-xl border-b border-white/[0.08]">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {onOpenMobileSidebar && (
          <IconButton label="Csatornák megnyitása" onClick={onOpenMobileSidebar} className="md:hidden flex-shrink-0">
            <Menu className="w-[18px] h-[18px]" />
          </IconButton>
        )}

        {isDm && dmPartner ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar user={dmPartner} size={36} status="online" badgeBorderColor="rgb(var(--bg-base))" />
            <div className="min-w-0 flex flex-col leading-tight">
              <span className="font-bold truncate text-[15px] sm:text-base text-fg" title={`@${dmPartner.username}`}>
                @{dmPartner.username}
              </span>
              <span className="text-xs text-fg-muted truncate">Privát üzenet</span>
            </div>
          </div>
        ) : (
          <>
            <div className="hidden md:flex w-10 h-10 rounded-xl items-center justify-center flex-shrink-0 bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan">
              <Hash className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex flex-col leading-tight gap-0.5">
              <span className="font-bold truncate text-[17px] md:text-base text-fg" title={channel ? channel.name : undefined}>
                <span className="md:hidden text-accent-cyan">#&nbsp;</span>{channel ? channel.name : 'Csatorna'}
              </span>
              {channel?.description && (
                <span className="text-xs truncate hidden md:block text-fg-muted" title={channel.description}>
                  {channel.description}
                </span>
              )}
              {onlineUsers.length > 0 && (
                <span className="text-xs truncate md:hidden text-fg-muted">
                  {onlineUsers.length} online{inVoiceCount > 0 && ` · ${inVoiceCount} hangban`}
                </span>
              )}
            </div>
          </>
        )}

        {/* Online tagok avatar-sora */}
        {!isDm && stack.length > 0 && (
          <button
            type="button"
            onClick={onToggleUserList}
            title={`${onlineUsers.length} online`}
            className="hidden lg:flex items-center flex-shrink-0 ml-2"
          >
            {stack.map((u) => (
              <Avatar key={u.id} user={u} size={28} className="-ml-2 first:ml-0 rounded-full ring-2 ring-[rgb(var(--surface-1))]" />
            ))}
            {extra > 0 && (
              <span className="-ml-2 h-7 min-w-7 px-1.5 rounded-full flex items-center justify-center text-[11px] font-bold bg-surface-3 text-fg ring-2 ring-[rgb(var(--surface-1))]">
                +{extra}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Műveletek */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
        {isDm && dmPartner && onStartCall && (
          <>
            <DMCallButton
              partner={dmPartner}
              onCall={onStartCall}
              disabled={callBusy}
              disabledReason="Már van egy aktív hívásod"
            />
            <IconButton label="Hívásbeállítások (hang, csengőhang, eszközök)" onClick={onOpenCallSettings}>
              <SlidersHorizontal className="w-[18px] h-[18px]" />
            </IconButton>
          </>
        )}
        {onOpenCallHistory && (
          <IconButton label="Híváselőzmények" onClick={onOpenCallHistory} className={isDm ? undefined : 'hidden sm:inline-flex'}>
            <History className="w-[18px] h-[18px]" />
          </IconButton>
        )}
        {onOpenSpeedTest && (
          <IconButton label="Net Sebességteszt futtatása és eredmények" onClick={onOpenSpeedTest} className="hidden sm:inline-flex">
            <Gauge className="w-[18px] h-[18px]" />
          </IconButton>
        )}
        <IconButton
          label={showUserList ? 'Résztvevők elrejtése' : 'Résztvevők mutatása'}
          onClick={onToggleUserList}
          aria-pressed={showUserList}
          className={showUserList ? '!bg-accent-blue/15 !text-accent-ice !border-accent-blue/50' : undefined}
        >
          <Users className="w-[18px] h-[18px]" />
        </IconButton>

        {!activeVoiceChannel && (
          // Mobilon DM-ben elrejtve: a fejlécben a partner neve kapjon helyet (a csatornák a menüben)
          <button
            onClick={() => onJoinVoiceChannel('hang-altalanos')}
            title="Csatlakozás a Hangcsatornához (VoIP)"
            className={`${isDm ? 'hidden sm:flex' : 'flex'} items-center justify-center gap-2 w-10 md:w-auto md:px-4 h-10 rounded-xl text-on-accent text-sm font-semibold transition bg-accent-grad shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)] hover:brightness-110`}
          >
            <PhoneCall className="w-[18px] h-[18px] md:hidden" />
            <ArrowRight className="w-4 h-4 hidden md:block" />
            <span className="hidden md:inline">Hangcsatorna</span>
          </button>
        )}
      </div>
    </div>
  );
}

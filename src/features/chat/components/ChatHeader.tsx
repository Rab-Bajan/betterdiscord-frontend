import React from 'react';
import { Hash, Users, PhoneCall, Activity, Menu, History, SlidersHorizontal } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import DMCallButton from '../../call/components/DMCallButton';
import type { CallPartner } from '../../call/types';
import type { TextChannel } from '../types';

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
  onToggleUserList
}: ChatHeaderProps) {
  return (
    <div className="h-16 px-2 sm:px-5 gap-2 flex items-center justify-between flex-shrink-0 z-10 min-w-0 bg-surface-1/55 backdrop-blur-xl border-b border-white/[0.08]">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        {onOpenMobileSidebar && (
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            title="Csatornák megnyitása"
            className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl md:hidden transition flex-shrink-0"
            style={{ background: 'rgb(var(--surface-2)/0.6)', color: 'rgb(var(--accent-blue))', border: '1px solid rgb(255 255 255/0.08)' }}
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        {isDm && dmPartner ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar user={dmPartner} size="sm" status="online" badgeBorderColor="rgb(var(--bg-base))" />
            <span className="font-bold truncate text-sm sm:text-base" title={`@${dmPartner.username}`} style={{ color: 'rgb(var(--text-primary))' }}>
              @{dmPartner.username}
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-accent-blue/20 text-accent-blue border border-accent-blue/30 hidden sm:inline flex-shrink-0 whitespace-nowrap">
              Privát Üzenet
            </span>
          </div>
        ) : (
          <>
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan">
              <Hash className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex flex-col leading-tight">
              <span className="font-bold truncate text-sm sm:text-base text-fg" title={channel ? channel.name : undefined}>{channel ? channel.name : 'Csatorna'}</span>
              {channel?.description && (
                <span className="text-xs truncate hidden sm:block text-fg-muted" title={channel.description}>
                  {channel.description}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1 sm:gap-2.5 flex-shrink-0">
        {isDm && dmPartner && onStartCall && (
          <div className="flex items-center gap-1.5">
            <DMCallButton
              partner={dmPartner}
              onCall={onStartCall}
              disabled={callBusy}
              disabledReason="Már van egy aktív hívásod"
            />
            <button
              type="button"
              onClick={onOpenCallHistory}
              title="Híváselőzmények"
              aria-label="Híváselőzmények"
              className="p-2 rounded-xl transition flex items-center justify-center min-w-[40px] min-h-[40px]"
              style={{ background: 'transparent', color: 'rgb(var(--text-muted))' }}
              onMouseOver={e => e.currentTarget.style.color = 'rgb(var(--text-primary))'}
              onMouseOut={e => e.currentTarget.style.color = 'rgb(var(--text-muted))'}
            >
              <History className="w-4.5 h-4.5" style={{ width: 18, height: 18 }} />
            </button>
            <button
              type="button"
              onClick={onOpenCallSettings}
              title="Hívásbeállítások (hang, csengőhang, eszközök)"
              aria-label="Hívásbeállítások"
              className="p-2 rounded-xl transition flex items-center justify-center min-w-[40px] min-h-[40px]"
              style={{ background: 'transparent', color: 'rgb(var(--text-muted))' }}
              onMouseOver={e => e.currentTarget.style.color = 'rgb(var(--text-primary))'}
              onMouseOut={e => e.currentTarget.style.color = 'rgb(var(--text-muted))'}
            >
              <SlidersHorizontal style={{ width: 18, height: 18 }} />
            </button>
          </div>
        )}
        <button
          onClick={onOpenSpeedTest}
          title="Net Sebességteszt futtatása és eredmények"
          className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-w-[40px] min-h-[40px] rounded-xl text-xs font-semibold transition"
          style={{ background: 'rgb(var(--accent-blue)/0.15)', color: 'rgb(var(--accent-blue))', border: '1px solid rgb(var(--accent-blue)/0.25)' }}
          onMouseOver={e => e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.25)'}
          onMouseOut={e => e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'}
        >
          <Activity className="w-3.5 h-3.5 animate-pulse" />
          <span className="hidden sm:inline">Net Teszt</span>
        </button>

        {!activeVoiceChannel && (
          <button
            onClick={() => onJoinVoiceChannel('hang-altalanos')}
            title="Csatlakozás a Hangcsatornához (VoIP)"
            className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-w-[40px] min-h-[40px] rounded-xl text-on-accent text-xs font-semibold transition bg-accent-grad shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)]"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Hangcsatorna</span>
          </button>
        )}

        <button
          onClick={onToggleUserList}
          title={showUserList ? 'Résztvevők elrejtése' : 'Résztvevők mutatása'}
          className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition flex-shrink-0"
          style={{
            background: showUserList ? 'rgb(var(--accent-blue)/0.2)' : 'transparent',
            color: showUserList ? 'rgb(var(--accent-blue))' : 'rgb(var(--text-muted))',
          }}
          onMouseOver={e => { if (!showUserList) e.currentTarget.style.color = 'rgb(var(--text-primary))'; }}
          onMouseOut={e => { if (!showUserList) e.currentTarget.style.color = 'rgb(var(--text-muted))'; }}
        >
          <Users className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

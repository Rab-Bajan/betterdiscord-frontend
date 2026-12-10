import React, { type ReactNode } from 'react';
import { Volume2, Minimize2, Radio, Tv, Paintbrush, LayoutGrid, Code2, Globe, Gamepad2, Menu } from 'lucide-react';
import type { VoiceChannel } from '../../chat/types';
import type { RoomSubView } from '../types';

const idleColor = 'rgb(var(--text-muted))';

// Nézetváltó fül. `live`: a szobában épp fut az adott tevékenység, de nem azt nézzük.
interface ModeTabProps {
  active: boolean;
  live?: boolean;
  activeBg: string;
  liveBg?: string;
  liveColor?: string;
  liveBorder?: string;
  onClick: () => void;
  children: ReactNode;
}

function ModeTab({ active, live = false, activeBg, liveBg, liveColor, liveBorder, onClick, children }: ModeTabProps) {
  return (
    <button
      onClick={onClick}
      className="px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all flex-shrink-0 whitespace-nowrap"
      style={{
        background: active ? activeBg : live ? liveBg : 'transparent',
        color: active ? 'white' : live ? liveColor : idleColor,
        border: live && !active ? `1px solid ${liveBorder}` : 'none'
      }}
    >
      {children}
    </button>
  );
}

interface RoomTopBarProps {
  channel: VoiceChannel | undefined;
  participantCount: number;
  sharerCount: number;
  subView: RoomSubView;
  onChangeView: (view: RoomSubView) => void;
  whiteboardCount: number;
  casinoActive: boolean;
  watchActive: boolean;
  chessActive: boolean;
  empireActive: boolean;
  phobiaActive: boolean;
  sweepersActive: boolean;
  browserActive: boolean;
  gameActive: boolean;
  onClose: () => void;
  onOpenMobileSidebar?: (() => void) | undefined;
}

export default function RoomTopBar({
  channel,
  participantCount,
  sharerCount,
  subView,
  onChangeView,
  whiteboardCount,
  casinoActive,
  watchActive,
  chessActive,
  empireActive,
  phobiaActive,
  sweepersActive,
  browserActive,
  gameActive,
  onClose,
  onOpenMobileSidebar
}: RoomTopBarProps) {
  const stageActive = subView === 'stage';

  return (
    <div className="min-h-14 py-2 px-3 sm:px-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between flex-shrink-0 z-10 gap-2 min-w-0 w-full" style={{ background: 'rgb(var(--bg-base))', borderBottom: '1px solid rgb(var(--accent-blue)/0.12)' }}>
      <div className="flex items-center justify-between gap-2 min-w-0 w-full sm:w-auto sm:flex-shrink-0 sm:max-w-[40%]">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          {onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              title="Csatornák megnyitása"
              className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl md:hidden transition flex-shrink-0"
              style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--accent-blue))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <Volume2 className="w-5 h-5 flex-shrink-0" style={{ color: 'rgb(var(--status-online))' }} />
          <span className="font-bold truncate text-sm sm:text-base" style={{ color: 'rgb(var(--text-primary))' }}>
            {channel ? channel.name : 'Hangcsatorna'}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold hidden sm:flex items-center gap-1 flex-shrink-0" style={{ background: 'rgb(var(--status-online)/0.15)', color: 'rgb(var(--status-online))' }}>
            <Radio className="w-3 h-3 animate-pulse" />
            ÉLŐ
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full font-medium hidden sm:inline-block flex-shrink-0" style={{ background: 'rgb(var(--accent-blue)/0.12)', color: 'rgb(var(--text-muted))' }}>
            👥 {participantCount}{channel?.userLimit ? `/${channel.userLimit}` : ''}
          </span>
          {sharerCount > 0 && (
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold hidden md:flex items-center gap-1 flex-shrink-0" style={{ background: 'rgb(var(--status-danger)/0.15)', color: 'rgb(var(--status-danger))', border: '1px solid rgb(var(--status-danger)/0.3)' }}>
              <Tv className="w-3 h-3 animate-pulse" />
              Közvetítés ({sharerCount})
            </span>
          )}
        </div>

        <button
          onClick={onClose}
          title="Vissza a csevegéshez (Hangkapcsolat megmarad)"
          className="flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all flex-shrink-0 sm:hidden"
          style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>Csevegés</span>
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl overflow-x-auto min-w-0 max-w-full scrollbar-none flex-nowrap" style={{ background: 'rgb(var(--surface-1))', border: '1px solid rgb(var(--accent-blue)/0.12)' }}>
        <button
          onClick={() => onChangeView('stage')}
          className="px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all flex-shrink-0 whitespace-nowrap"
          style={{ background: stageActive ? 'rgb(var(--surface-2))' : 'transparent', color: stageActive ? 'rgb(var(--text-primary))' : idleColor }}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Szoba</span>
        </button>

        <ModeTab
          active={subView === 'game'}
          live={gameActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-cyan)), rgb(var(--accent-blue)))"
          liveBg="rgb(var(--accent-cyan)/0.15)"
          liveColor="rgb(var(--accent-cyan))"
          liveBorder="rgb(var(--accent-cyan)/0.3)"
          onClick={() => onChangeView('game')}
        >
          <Gamepad2 className="w-3.5 h-3.5" style={{ color: subView === 'game' ? 'white' : 'rgb(var(--accent-cyan))' }} />
          <span>Játékok</span>
          {gameActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'browser'}
          live={browserActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-cyan)), rgb(var(--accent-blue)))"
          liveBg="rgb(var(--accent-cyan)/0.15)"
          liveColor="rgb(var(--accent-cyan))"
          liveBorder="rgb(var(--accent-cyan)/0.3)"
          onClick={() => onChangeView('browser')}
        >
          <Globe className="w-3.5 h-3.5" style={{ color: subView === 'browser' ? 'white' : 'rgb(var(--accent-cyan))' }} />
          <span>Böngésző</span>
          {browserActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab active={subView === 'whiteboard'} activeBg="rgb(var(--accent-blue))" onClick={() => onChangeView('whiteboard')}>
          <Paintbrush className="w-3.5 h-3.5" style={{ color: subView === 'whiteboard' ? 'white' : 'rgb(var(--status-warn))' }} />
          <span>Közös Paint</span>
          {whiteboardCount > 0 && (
            <span className="text-white text-[10px] px-1.5 rounded-full font-bold" style={{ background: 'rgb(var(--status-online))' }}>
              {whiteboardCount}
            </span>
          )}
        </ModeTab>

        <ModeTab active={subView === 'code'} activeBg="rgb(var(--accent-blue))" onClick={() => onChangeView('code')}>
          <Code2 className="w-3.5 h-3.5" style={{ color: subView === 'code' ? 'white' : 'rgb(var(--status-online))' }} />
          <span>Kód Editor</span>
        </ModeTab>

        <ModeTab
          active={subView === 'casino'}
          live={casinoActive}
          activeBg="linear-gradient(135deg, rgb(var(--status-warn)), #d4922a)"
          liveBg="rgb(var(--status-warn)/0.15)"
          liveColor="rgb(var(--status-warn))"
          liveBorder="rgb(var(--status-warn)/0.3)"
          onClick={() => onChangeView('casino')}
        >
          <span className="text-xs">🎰</span>
          <span>3D Kaszinó</span>
          {casinoActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'watch'}
          live={watchActive}
          activeBg="linear-gradient(135deg, rgb(var(--status-danger)), #c93a52)"
          liveBg="rgb(var(--status-danger)/0.15)"
          liveColor="rgb(var(--status-danger))"
          liveBorder="rgb(var(--status-danger)/0.3)"
          onClick={() => onChangeView('watch')}
        >
          <span className="text-xs">🔴</span>
          <span>YouTube</span>
          {watchActive && <span className="w-2 h-2 rounded-full animate-ping" style={{ background: 'rgb(var(--status-danger))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'chess'}
          live={chessActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))"
          liveBg="rgb(var(--accent-blue)/0.15)"
          liveColor="rgb(var(--accent-blue))"
          liveBorder="rgb(var(--accent-blue)/0.3)"
          onClick={() => onChangeView('chess')}
        >
          <span className="text-xs">♟️</span>
          <span>Sakk</span>
          {chessActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'empire'}
          live={empireActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))"
          liveBg="rgb(var(--status-online)/0.15)"
          liveColor="rgb(var(--status-online))"
          liveBorder="rgb(var(--status-online)/0.3)"
          onClick={() => onChangeView('empire')}
        >
          <span className="text-xs">⚔️</span>
          <span>MiskolcEmpire</span>
          {empireActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'phobia'}
          live={phobiaActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))"
          liveBg="rgb(var(--status-warn)/0.15)"
          liveColor="rgb(var(--status-warn))"
          liveBorder="rgb(var(--status-warn)/0.3)"
          onClick={() => onChangeView('phobia')}
        >
          <span className="text-xs">🔦</span>
          <span>MiskolcPhobia</span>
          {phobiaActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'sweepers'}
          live={sweepersActive}
          activeBg="linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))"
          liveBg="rgb(var(--status-online)/0.15)"
          liveColor="rgb(var(--status-online))"
          liveBorder="rgb(var(--status-online)/0.3)"
          onClick={() => onChangeView('sweepers')}
        >
          <span className="text-xs">🧹</span>
          <span>MiskolcSweepers</span>
          {sweepersActive && <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'rgb(var(--status-online))' }}></span>}
        </ModeTab>
      </div>

      <button
        onClick={onClose}
        title="Vissza a csevegéshez (Hangkapcsolat megmarad)"
        className="hidden sm:flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all flex-shrink-0"
        style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
        onMouseOver={(e) => (e.currentTarget.style.background = 'rgb(var(--surface-3))')}
        onMouseOut={(e) => (e.currentTarget.style.background = 'rgb(var(--surface-2))')}
      >
        <Minimize2 className="w-3.5 h-3.5" />
        <span>Csevegés nézet</span>
      </button>
    </div>
  );
}

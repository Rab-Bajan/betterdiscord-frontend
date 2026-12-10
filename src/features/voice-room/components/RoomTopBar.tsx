import React, { type ReactNode } from 'react';
import { Volume2, Minimize2, Radio, Tv, Paintbrush, LayoutGrid, Code2, Globe, Gamepad2, Menu } from 'lucide-react';
import type { VoiceChannel } from '../../chat/types';
import type { RoomSubView } from '../types';

// Nézetváltó fül. `live`: a szobában épp fut az adott tevékenység, de nem azt nézzük.
interface ModeTabProps {
  active: boolean;
  live?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ModeTab({ active, live = false, onClick, children }: ModeTabProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition flex-shrink-0 whitespace-nowrap border ${
        active ? 'bg-accent-grad text-on-accent border-transparent shadow-[0_4px_14px_-4px_rgb(var(--accent-blue)/0.6)]'
          : live ? 'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/30'
          : 'text-fg-muted border-transparent hover:text-fg hover:bg-surface-2'
      }`}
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
    <div className="min-h-14 py-2 px-3 sm:px-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between flex-shrink-0 z-10 gap-2 min-w-0 w-full" style={{ background: 'rgb(var(--bg-void)/0.4)' }}>
      <div className="flex items-center justify-between gap-2 min-w-0 w-full sm:w-auto sm:flex-shrink-0 sm:max-w-[40%]">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          {onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              title="Csatornák megnyitása"
              className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl md:hidden transition flex-shrink-0 bg-surface-2/70 text-accent-ice border border-white/10"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <span className="w-9 h-9 rounded-xl bg-accent-grad text-on-accent flex items-center justify-center flex-shrink-0"><Volume2 className="w-5 h-5" /></span>
          <span className="font-bold truncate text-sm sm:text-lg text-fg">
            {channel ? channel.name : 'Hangcsatorna'}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold hidden sm:flex items-center gap-1 flex-shrink-0 bg-online/10 border border-online/35 text-online">
            <Radio className="w-3 h-3 animate-pulse" />
            ÉLŐ
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full font-medium hidden sm:inline-block flex-shrink-0 bg-surface-2/70 border border-white/10 text-fg-muted">
            👥 {participantCount}{channel?.userLimit ? `/${channel.userLimit}` : ''}
          </span>
          {sharerCount > 0 && (
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold hidden md:flex items-center gap-1 flex-shrink-0 bg-danger/15 text-danger border border-danger/35">
              <Tv className="w-3 h-3 animate-pulse" />
              Közvetítés ({sharerCount})
            </span>
          )}
        </div>

        <button
          onClick={onClose}
          title="Vissza a csevegéshez (Hangkapcsolat megmarad)"
          className="flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition flex-shrink-0 sm:hidden bg-surface-2/70 text-fg border border-white/10"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>Csevegés</span>
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-2xl overflow-x-auto min-w-0 max-w-full scrollbar-none flex-nowrap bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl">
        <button
          onClick={() => onChangeView('stage')}
          className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition flex-shrink-0 whitespace-nowrap ${stageActive ? 'bg-surface-3 text-fg' : 'text-fg-muted hover:text-fg hover:bg-surface-2'}`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Szoba</span>
        </button>

        <ModeTab
          active={subView === 'game'}
          live={gameActive}
          onClick={() => onChangeView('game')}
        >
          <Gamepad2 className="w-3.5 h-3.5" />
          <span>Játékok</span>
          {gameActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'browser'}
          live={browserActive}
          onClick={() => onChangeView('browser')}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Böngésző</span>
          {browserActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab active={subView === 'whiteboard'} onClick={() => onChangeView('whiteboard')}>
          <Paintbrush className="w-3.5 h-3.5" />
          <span>Közös Paint</span>
          {whiteboardCount > 0 && (
            <span className="text-on-accent text-[10px] px-1.5 rounded-full font-bold bg-online">
              {whiteboardCount}
            </span>
          )}
        </ModeTab>

        <ModeTab active={subView === 'code'} onClick={() => onChangeView('code')}>
          <Code2 className="w-3.5 h-3.5" />
          <span>Kód Editor</span>
        </ModeTab>

        <ModeTab
          active={subView === 'casino'}
          live={casinoActive}
          onClick={() => onChangeView('casino')}
        >
          <span className="text-xs">🎰</span>
          <span>3D Kaszinó</span>
          {casinoActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'watch'}
          live={watchActive}
          onClick={() => onChangeView('watch')}
        >
          <span className="text-xs">🔴</span>
          <span>YouTube</span>
          {watchActive && <span className="w-2 h-2 rounded-full animate-ping bg-danger"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'chess'}
          live={chessActive}
          onClick={() => onChangeView('chess')}
        >
          <span className="text-xs">♟️</span>
          <span>Sakk</span>
          {chessActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'empire'}
          live={empireActive}
          onClick={() => onChangeView('empire')}
        >
          <span className="text-xs">⚔️</span>
          <span>MiskolcEmpire</span>
          {empireActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'phobia'}
          live={phobiaActive}
          onClick={() => onChangeView('phobia')}
        >
          <span className="text-xs">🔦</span>
          <span>MiskolcPhobia</span>
          {phobiaActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>

        <ModeTab
          active={subView === 'sweepers'}
          live={sweepersActive}
          onClick={() => onChangeView('sweepers')}
        >
          <span className="text-xs">🧹</span>
          <span>MiskolcSweepers</span>
          {sweepersActive && <span className="w-2 h-2 rounded-full animate-pulse bg-online"></span>}
        </ModeTab>
      </div>

      <button
        onClick={onClose}
        title="Vissza a csevegéshez (Hangkapcsolat megmarad)"
        className="hidden sm:flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition flex-shrink-0 bg-surface-2/70 text-fg border border-white/10 hover:bg-surface-3"
      >
        <Minimize2 className="w-3.5 h-3.5" />
        <span>Csevegés nézet</span>
      </button>
    </div>
  );
}

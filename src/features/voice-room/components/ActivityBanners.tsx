import React, { type CSSProperties, type ReactNode } from 'react';
import type { RoomSession, RoomSubView } from '../types';

interface BannerProps {
  background: string;
  borderColor: string;
  textColor: string;
  accentColor: string;
  icon: ReactNode;
  who: ReactNode;
  text: ReactNode;
  action: ReactNode;
  actionStyle?: CSSProperties;
  onAction: () => void;
  actionClass?: string;
}

interface ActivityBannersProps {
  subView: RoomSubView;
  watchState: RoomSession | undefined;
  casinoSession: RoomSession | undefined;
  chessSession: RoomSession | undefined;
  empireSession: RoomSession | undefined;
  phobiaSession: RoomSession | undefined;
  sweepersSession: RoomSession | undefined;
  browserSession: RoomSession | undefined;
  gameSession: RoomSession | undefined;
  onOpen: (view: RoomSubView) => void;
}

function Banner({ background, borderColor, textColor, accentColor, icon, who, text, action, actionStyle, onAction, actionClass }: BannerProps) {
  return (
    <div
      className="px-3 py-2 flex items-center justify-between text-xs flex-shrink-0 gap-2 min-w-0 w-full max-w-full overflow-hidden"
      style={{ background, borderBottom: `1px solid ${borderColor}` }}
    >
      <div className="flex items-center gap-2 truncate min-w-0" style={{ color: textColor }}>
        <span className="text-base animate-bounce flex-shrink-0">{icon}</span>
        <span className="truncate">
          <strong style={{ color: accentColor }}>{who}</strong> {text}
        </span>
      </div>
      <button
        onClick={onAction}
        className={`px-2.5 py-1.5 min-h-[32px] rounded-lg font-extrabold text-xs shadow transition transform active:scale-95 flex-shrink-0 whitespace-nowrap ${actionClass}`}
        style={actionStyle}
      >
        {action}
      </button>
    </div>
  );
}

// Értesítő sávok: másik nézetben vagyunk, miközben a szobában fut valami
export default function ActivityBanners({ subView, watchState, casinoSession, chessSession, empireSession, phobiaSession, sweepersSession, browserSession, gameSession, onOpen }: ActivityBannersProps) {
  return (
    <>
      {gameSession && subView !== 'game' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--accent-cyan)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--accent-cyan))"
          icon="🫧"
          who={gameSession.startedBy || 'Valaki'}
          text={gameSession.active ? 'meccset játszik a SUDS WAR-ban!' : `lobbit nyitott a SUDS WAR-hoz (${gameSession.playerCount} játékos)!`}
          action="Megnyitás 🫧"
          actionClass="text-white"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--accent-cyan)), #9bd14b)' }}
          onAction={() => onOpen('game')}
        />
      )}
      {browserSession?.active && subView !== 'browser' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--accent-cyan)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--accent-cyan))"
          icon="🌐"
          who={browserSession.startedBy || 'Valaki'}
          text="elindította a Közös Böngészőt!"
          action="Csatlakozás 🌐"
          actionClass="text-white"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--accent-cyan)), rgb(var(--accent-blue)))' }}
          onAction={() => onOpen('browser')}
        />
      )}
      {watchState?.active && subView !== 'watch' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--status-danger)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--status-danger))"
          icon="🔴"
          who={watchState.startedBy || 'Valaki'}
          text="elindította a közös YouTube videót!"
          action="Megnyitás ▶️"
          actionClass="text-white ml-1"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--status-danger)), #c93a52)' }}
          onAction={() => onOpen('watch')}
        />
      )}
      {casinoSession?.active && subView !== 'casino' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--status-warn)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--status-warn))"
          icon="🎰"
          who={casinoSession.startedBy}
          text="elindította a 3D Kaszinót!"
          action="Belépés 🎲"
          actionClass="text-black"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--status-warn)), #d4922a)' }}
          onAction={() => onOpen('casino')}
        />
      )}
      {chessSession?.active && subView !== 'chess' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--accent-blue)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--accent-blue))"
          icon="♟️"
          who={chessSession.startedBy}
          text="elindított egy Sakk partit!"
          action="Csatlakozás / Nézés ♟️"
          actionClass="text-white"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))' }}
          onAction={() => onOpen('chess')}
        />
      )}
      {empireSession?.active && subView !== 'empire' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--status-online)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--status-online))"
          icon="⚔️"
          who={empireSession.startedBy}
          text="MiskolcEmpire meccset játszik!"
          action="Megnyitás ⚔️"
          actionClass="text-black"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--status-online)), #1fa57c)' }}
          onAction={() => onOpen('empire')}
        />
      )}
      {phobiaSession?.active && subView !== 'phobia' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--status-warn)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--status-warn))"
          icon="🔦"
          who={phobiaSession.startedBy || 'Valaki'}
          text="szellemvadászatot indított a MiskolcPhobia-ban!"
          action="Csatlakozás 🔦"
          actionClass="text-black"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--status-warn)), #d4922a)' }}
          onAction={() => onOpen('phobia')}
        />
      )}
      {sweepersSession?.active && subView !== 'sweepers' && (
        <Banner
          background="rgb(var(--surface-1))"
          borderColor="rgb(var(--status-online)/0.3)"
          textColor="rgb(var(--text-primary))"
          accentColor="rgb(var(--status-online))"
          icon="🧹"
          who={sweepersSession.startedBy || 'Valaki'}
          text={`takarítani indult a MiskolcSweepers-ben${sweepersSession.playerCount ? ` (${sweepersSession.playerCount} takarító)` : ''}!`}
          action="Csatlakozás 🧹"
          actionClass="text-black"
          actionStyle={{ background: 'linear-gradient(135deg, rgb(var(--status-online)), #1fa57c)' }}
          onAction={() => onOpen('sweepers')}
        />
      )}
    </>
  );
}

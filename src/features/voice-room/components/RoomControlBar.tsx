import React, { type ReactNode } from 'react';
import { Mic, MicOff, Headphones, PhoneOff, Monitor, MonitorOff, Video, VideoOff, Paintbrush, Activity, Code2, Globe } from 'lucide-react';
import type { RoomSubView } from '../types';

type Tone = 'rest' | 'active' | 'danger' | 'live';
const TONE: Record<Tone, string> = {
  rest: 'bg-surface-2/70 text-fg border-white/10 hover:bg-surface-3 hover:border-glow/40',
  active: 'bg-accent-grad text-on-accent border-transparent shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)] hover:brightness-110',
  danger: 'bg-danger/15 text-danger border-danger/40 hover:bg-danger/25',
  live: 'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/40 animate-pulse'
};

// Az alsó sáv egységes, kerek üveg gombja (a felirat csak címkeként/tooltipként él).
interface ControlButtonProps {
  onClick?: (() => void) | undefined;
  title: string;
  icon: ReactNode;
  tone?: Tone;
  pressed?: boolean;
}

function ControlButton({ onClick, title, icon, tone = 'rest', pressed }: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      className={`flex items-center justify-center w-11 h-11 sm:w-[52px] sm:h-[52px] rounded-2xl border backdrop-blur transition flex-shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${TONE[tone]}`}
    >
      {icon}
    </button>
  );
}

const Divider = () => <span className="w-px h-8 bg-white/10 mx-0.5 flex-shrink-0" aria-hidden="true" />;

// Egy tevékenység gombja: kiválasztva / fut a háttérben / alap
const activityTone = (selected: boolean, live: boolean): Tone => (selected ? 'active' : live ? 'live' : 'rest');

interface RoomControlBarProps {
  subView: RoomSubView;
  onToggleView: (view: RoomSubView) => void;
  isMuted: boolean;
  isDeafened: boolean;
  isScreenSharing: boolean;
  isCameraOn: boolean;
  onToggleCamera: () => void;
  whiteboardCount: number;
  casinoActive: boolean;
  watchActive: boolean;
  chessActive: boolean;
  empireActive: boolean;
  browserActive: boolean;
  gameActive: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onStartCasino: () => void;
  onOpenSpeedTest?: (() => void) | undefined;
  onDisconnect: () => void;
}

export default function RoomControlBar({
  subView,
  onToggleView,
  isMuted,
  isDeafened,
  isScreenSharing,
  isCameraOn,
  onToggleCamera,
  whiteboardCount,
  casinoActive,
  watchActive,
  chessActive,
  empireActive,
  browserActive,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onStartCasino,
  onOpenSpeedTest,
  onDisconnect
}: RoomControlBarProps) {
  const isPaint = subView === 'whiteboard';
  const isCode = subView === 'code';

  const toggleCasino = () => {
    onToggleView('casino');
    if (subView !== 'casino' && !casinoActive) onStartCasino?.();
  };

  const ico = 'w-5 h-5';
  const emoji = (e: string) => <span className="text-lg leading-none">{e}</span>;
  return (
    <div className="p-2 sm:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-shrink-0 w-full max-w-full">
      <div className="mx-auto flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 min-w-0 max-w-full rounded-3xl bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl shadow-[0_12px_40px_-12px_rgb(var(--bg-void)/0.8)]">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto scrollbar-none">
        <ControlButton
          onClick={onToggleMute}
          title={isMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'}
          tone={isMuted ? 'danger' : 'active'}
          pressed={isMuted}
          icon={isMuted ? <MicOff className={ico} /> : <Mic className={ico} />}
        />
        <ControlButton
          onClick={onToggleDeafen}
          title={isDeafened ? 'Süketítés feloldása' : 'Süketítés'}
          tone={isDeafened ? 'danger' : 'rest'}
          pressed={isDeafened}
          icon={<Headphones className={ico} />}
        />
        <ControlButton
          onClick={onToggleCamera}
          title={isCameraOn ? 'Kamera kikapcsolása' : 'Kamera bekapcsolása'}
          tone={isCameraOn ? 'active' : 'rest'}
          pressed={isCameraOn}
          icon={isCameraOn ? <Video className={ico} /> : <VideoOff className={ico} />}
        />
        <ControlButton
          onClick={onToggleScreenShare}
          title={isScreenSharing ? 'Képernyőmegosztás leállítása' : 'Képernyő megosztása (Go Live)'}
          tone={isScreenSharing ? 'active' : 'rest'}
          pressed={isScreenSharing}
          icon={isScreenSharing ? <MonitorOff className={ico} /> : <Monitor className={ico} />}
        />
        <Divider />
        <ControlButton
          onClick={() => onToggleView('browser')}
          title={browserActive ? 'Közös Böngésző megnyitása' : 'Közös Böngésző indítása'}
          tone={activityTone(subView === 'browser', browserActive)}
          icon={<Globe className={ico} />}
        />
        <ControlButton
          onClick={() => onToggleView('whiteboard')}
          title={`Közös Paint Rajztábla${whiteboardCount > 0 ? ` (${whiteboardCount})` : ''}`}
          tone={isPaint ? 'active' : 'rest'}
          icon={<Paintbrush className={ico} />}
        />
        <ControlButton
          onClick={() => onToggleView('code')}
          title="Közös Kód Editor"
          tone={isCode ? 'active' : 'rest'}
          icon={<Code2 className={ico} />}
        />
        <ControlButton
          onClick={toggleCasino}
          title={casinoActive ? '3D Velvet Room Kaszinó megnyitása' : '3D Kaszinó indítása'}
          tone={activityTone(subView === 'casino', casinoActive)}
          icon={emoji('🎰')}
        />
        <ControlButton
          onClick={() => onToggleView('watch')}
          title={watchActive ? 'Közös YouTube megnyitása' : 'Közös YouTube videó indítása'}
          tone={activityTone(subView === 'watch', watchActive)}
          icon={emoji('🔴')}
        />
        <ControlButton
          onClick={() => onToggleView('chess')}
          title={chessActive ? 'Sakk aréna megnyitása' : '1v1 Sakk parti indítása'}
          tone={activityTone(subView === 'chess', chessActive)}
          icon={emoji('♟️')}
        />
        <ControlButton
          onClick={() => onToggleView('empire')}
          title={empireActive ? 'MiskolcEmpire megnyitása' : 'MiskolcEmpire indítása'}
          tone={activityTone(subView === 'empire', empireActive)}
          icon={emoji('⚔️')}
        />
        <ControlButton onClick={onOpenSpeedTest} title="Net Sebességteszt (Speed Test)" icon={<Activity className={ico} />} />
        </div>
        <Divider />
        <button
          type="button"
          onClick={onDisconnect}
          title="Kapcsolat bontása (Kilépés)"
          className="flex items-center justify-center gap-2 h-11 sm:h-[52px] px-3 sm:px-5 rounded-2xl bg-danger text-on-accent font-semibold text-sm shadow-[0_8px_24px_-6px_rgb(var(--status-danger)/0.6)] hover:brightness-110 transition flex-shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow"
        >
          <PhoneOff className={ico} />
          <span className="hidden sm:inline">Kilépés</span>
        </button>
      </div>
    </div>
  );
}

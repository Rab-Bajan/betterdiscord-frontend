import React, { type ReactNode } from 'react';
import { Mic, MicOff, Headphones, PhoneOff, Monitor, MonitorOff, Video, VideoOff, PenTool, Gauge, Code2, Tv, Settings } from 'lucide-react';
import type { RoomSubView } from '../types';

type Tone = 'rest' | 'active' | 'danger' | 'live';
const TONE: Record<Tone, string> = {
  rest: 'bg-surface-2/70 text-fg border-white/10 hover:bg-surface-3 hover:border-glow/40',
  active: 'bg-accent-grad text-on-accent border-transparent shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)] hover:brightness-110',
  danger: 'bg-danger/15 text-danger border-danger/40 hover:bg-danger/25',
  live: 'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/40 animate-pulse'
};
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow';

// Az alsó sáv kerek üveg gombja. Mobilon kör, asztalin lekerekített négyzet (Figma 02 / 08).
interface ControlButtonProps {
  onClick?: (() => void) | undefined;
  title: string;
  icon: ReactNode;
  tone?: Tone;
  pressed?: boolean;
  className?: string;
}

function ControlButton({ onClick, title, icon, tone = 'rest', pressed, className = '' }: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      className={`flex items-center justify-center w-14 h-14 rounded-full sm:w-[52px] sm:h-[52px] sm:rounded-2xl border backdrop-blur transition flex-shrink-0 ${FOCUS} ${TONE[tone]} ${className}`}
    >
      {icon}
    </button>
  );
}

// Tevékenység gomb: mobilon feliratos csempe (Rajztábla / Kód / Watch / Net Teszt), asztalin ikon gomb
function ActivityButton({ onClick, title, label, icon, tone = 'rest' }: { onClick?: (() => void) | undefined; title: string; label: string; icon: ReactNode; tone?: Tone }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`flex flex-col items-center justify-center gap-1 h-14 rounded-xl sm:w-[52px] sm:h-[52px] sm:rounded-2xl border backdrop-blur transition flex-shrink-0 ${FOCUS} ${TONE[tone]}`}
    >
      {icon}
      <span className="text-[10px] font-semibold leading-none sm:sr-only">{label}</span>
    </button>
  );
}

const Divider = () => <span className="hidden sm:block w-px h-8 bg-white/10 mx-1 flex-shrink-0" aria-hidden="true" />;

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
  watchActive: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onOpenSpeedTest?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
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
  watchActive,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onOpenSpeedTest,
  onOpenSettings,
  onDisconnect
}: RoomControlBarProps) {
  const ico = 'w-5 h-5';
  const leave = 'Kapcsolat bontása (Kilépés)';
  return (
    <div className="sm:p-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-shrink-0 w-full max-w-full">
      <div className="w-full sm:w-auto sm:mx-auto flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-2 min-w-0 max-w-full rounded-t-3xl sm:rounded-3xl bg-surface-1/80 sm:bg-surface-1/55 border border-b-0 sm:border-b border-white/[0.08] backdrop-blur-xl shadow-[0_-12px_40px_-12px_rgb(var(--bg-void)/0.8)] sm:shadow-[0_12px_40px_-12px_rgb(var(--bg-void)/0.8)]">
        <span className="sm:hidden mx-auto w-10 h-1 rounded-full bg-white/20" aria-hidden="true" />
        <div className="flex items-center justify-between sm:justify-start sm:gap-2">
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
          <ControlButton
            onClick={onDisconnect}
            title={leave}
            icon={<PhoneOff className={ico} />}
            className="sm:hidden !bg-danger !text-on-accent !border-transparent shadow-[0_8px_24px_-6px_rgb(var(--status-danger)/0.6)]"
          />
        </div>
        <Divider />
        <div className="grid grid-cols-4 gap-2 sm:flex">
          <ActivityButton
            onClick={() => onToggleView('whiteboard')}
            title={`Közös Paint Rajztábla${whiteboardCount > 0 ? ` (${whiteboardCount})` : ''}`}
            label="Rajztábla"
            tone={subView === 'whiteboard' ? 'active' : 'rest'}
            icon={<PenTool className={ico} />}
          />
          <ActivityButton
            onClick={() => onToggleView('code')}
            title="Közös Kód Editor"
            label="Kód"
            tone={subView === 'code' ? 'active' : 'rest'}
            icon={<Code2 className={ico} />}
          />
          <ActivityButton
            onClick={() => onToggleView('watch')}
            title={watchActive ? 'Közös YouTube megnyitása' : 'Közös YouTube videó indítása'}
            label="Watch"
            tone={activityTone(subView === 'watch', watchActive)}
            icon={<Tv className={ico} />}
          />
          <ActivityButton onClick={onOpenSpeedTest} title="Net Sebességteszt (Speed Test)" label="Net Teszt" icon={<Gauge className={ico} />} />
        </div>
        {onOpenSettings && (
          <>
            <Divider />
            <ControlButton onClick={onOpenSettings} title="Beállítások" icon={<Settings className={ico} />} className="hidden sm:flex" />
          </>
        )}
        <Divider />
        <button
          type="button"
          onClick={onDisconnect}
          title={leave}
          className={`hidden sm:flex items-center justify-center gap-2 h-[52px] px-5 rounded-2xl bg-danger text-on-accent font-semibold text-sm shadow-[0_8px_24px_-6px_rgb(var(--status-danger)/0.6)] hover:brightness-110 transition flex-shrink-0 ${FOCUS}`}
        >
          <PhoneOff className={ico} />
          <span>Kilépés</span>
        </button>
      </div>
    </div>
  );
}

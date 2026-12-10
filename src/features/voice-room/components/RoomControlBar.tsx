import React, { type ReactNode } from 'react';
import { Mic, MicOff, Headphones, PhoneOff, Monitor, MonitorOff, Video, VideoOff, Paintbrush, Activity, Code2, Globe } from 'lucide-react';
import type { RoomSubView } from '../types';

const REST_BG = 'rgb(var(--surface-2))';
const HOVER_BG = 'rgb(var(--surface-3))';
const IDLE_BORDER = '1px solid rgb(var(--accent-blue)/0.2)';

// Az alsó sáv egységes gombja. `hoverable`: csak akkor kap hover-színt, ha nincs külön kiemelt állapota.
interface ControlButtonProps {
  onClick?: (() => void) | undefined;
  title: string;
  icon: ReactNode;
  label: ReactNode;
  background?: string;
  border?: string;
  color?: string;
  hoverable?: boolean;
  restBg?: string;
  hoverBg?: string;
  animation?: string;
  shadow?: string;
  padding?: string;
  extraClass?: string;
  labelClass?: string;
}

function ControlButton({
  onClick, title, icon, label, background = REST_BG, border = IDLE_BORDER, color = 'rgb(var(--text-primary))',
  hoverable = true, restBg = REST_BG, hoverBg = HOVER_BG, animation, shadow, padding = 'px-2.5 sm:px-4', extraClass = '', labelClass = 'hidden md:inline'
}: ControlButtonProps) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex items-center gap-1.5 sm:gap-2 ${padding} py-2 sm:py-2.5 min-h-[40px] rounded-xl whitespace-nowrap font-semibold text-xs sm:text-sm transition-all shadow flex-shrink-0 ${extraClass}`}
      style={{ background, border, color, animation, boxShadow: shadow }}
      onMouseOver={(e) => { if (hoverable) e.currentTarget.style.background = hoverBg; }}
      onMouseOut={(e) => { if (hoverable) e.currentTarget.style.background = restBg; }}
    >
      {icon}
      <span className={labelClass}>{label}</span>
    </button>
  );
}

// Egy tevékenység (kaszinó/YouTube/sakk/böngésző) gombjának stílusa: kiválasztva / fut a háttérben / alap
interface ActivityStyleInput {
  selected: boolean;
  live: boolean;
  selectedBg: string;
  liveBg: string;
  liveColor: string;
  liveBorder: string;
  pulse?: boolean;
}

interface ActivityStyle {
  background: string;
  border: string;
  color: string;
  animation: string;
  hoverable: boolean;
}

function activityStyle({ selected, live, selectedBg, liveBg, liveColor, liveBorder, pulse = true }: ActivityStyleInput): ActivityStyle {
  return {
    background: selected ? selectedBg : live ? liveBg : REST_BG,
    border: live && !selected ? `1px solid ${liveBorder}` : !selected ? IDLE_BORDER : 'none',
    color: selected ? 'white' : live ? liveColor : 'rgb(var(--text-primary))',
    animation: pulse && live && !selected ? 'pulse 2s infinite' : 'none',
    hoverable: !selected && !live
  };
}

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

  return (
    <div className="p-2 sm:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center justify-start [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto [&>*:last-child]:sticky [&>*:last-child]:right-0 [&>*:last-child]:z-10 gap-1.5 sm:gap-2 2xl:gap-3 flex-shrink-0 w-full max-w-full overflow-x-auto scrollbar-none" style={{ background: 'rgb(var(--bg-base))', borderTop: '1px solid rgb(var(--accent-blue)/0.12)' }}>
      <ControlButton
        onClick={onToggleMute}
        title={isMuted ? 'Mikrofon bekapcsolása' : 'Mikrofon némítása'}
        icon={isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" style={{ color: 'rgb(var(--status-online))' }} />}
        label={isMuted ? 'Némítva' : 'Mikrofon'}
        background={isMuted ? 'rgb(var(--status-danger))' : REST_BG}
        border={isMuted ? 'none' : IDLE_BORDER}
        color={isMuted ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isMuted}
      />

      <ControlButton
        onClick={onToggleDeafen}
        title={isDeafened ? 'Süketítés feloldása' : 'Süketítés'}
        icon={<Headphones className="w-5 h-5" style={{ color: isDeafened ? 'white' : 'rgb(var(--text-muted))' }} />}
        label={isDeafened ? 'Süketítve' : 'Hangszóró'}
        background={isDeafened ? 'rgb(var(--status-danger))' : REST_BG}
        border={isDeafened ? 'none' : IDLE_BORDER}
        color={isDeafened ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isDeafened}
      />

      <ControlButton
        onClick={onToggleCamera}
        title={isCameraOn ? 'Kamera kikapcsolása' : 'Kamera bekapcsolása'}
        icon={isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" style={{ color: 'rgb(var(--text-muted))' }} />}
        label={isCameraOn ? 'Kamera (Be)' : 'Kamera'}
        background={isCameraOn ? 'rgb(var(--status-online))' : REST_BG}
        border={isCameraOn ? 'none' : IDLE_BORDER}
        color={isCameraOn ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isCameraOn}
      />

      <ControlButton
        onClick={onToggleScreenShare}
        title={isScreenSharing ? 'Képernyőmegosztás leállítása' : 'Képernyő megosztása (Go Live)'}
        icon={isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <Monitor className="w-5 h-5" style={{ color: 'rgb(var(--accent-blue))' }} />}
        label={isScreenSharing ? 'Megosztás leállítása' : 'Képernyő'}
        background={isScreenSharing ? 'rgb(var(--status-danger))' : REST_BG}
        border={isScreenSharing ? 'none' : IDLE_BORDER}
        color={isScreenSharing ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isScreenSharing}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('browser')}
        title={browserActive ? 'Közös Böngésző megnyitása' : 'Közös Böngésző indítása'}
        icon={<Globe className="w-5 h-5" style={{ color: subView === 'browser' ? 'white' : 'rgb(var(--accent-cyan))' }} />}
        label={browserActive ? 'Böngésző (Élő)' : 'Böngésző'}
        extraClass="cursor-pointer"
        {...activityStyle({
          selected: subView === 'browser', live: browserActive,
          selectedBg: 'linear-gradient(135deg, rgb(var(--accent-cyan)), rgb(var(--accent-blue)))',
          liveBg: 'rgb(var(--accent-cyan)/0.15)', liveColor: 'rgb(var(--accent-cyan))', liveBorder: 'rgb(var(--accent-cyan)/0.4)'
        })}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('whiteboard')}
        title="Közös Paint Rajztábla"
        icon={<Paintbrush className="w-5 h-5" style={{ color: isPaint ? 'white' : 'rgb(var(--status-warn))' }} />}
        label={`Paint ${whiteboardCount > 0 ? `(${whiteboardCount})` : ''}`}
        background={isPaint ? 'rgb(var(--accent-blue))' : REST_BG}
        border={isPaint ? 'none' : IDLE_BORDER}
        color={isPaint ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isPaint}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('code')}
        title="Közös Kód Editor"
        icon={<Code2 className="w-5 h-5" style={{ color: isCode ? 'white' : 'rgb(var(--status-online))' }} />}
        label="Kód Editor"
        background={isCode ? 'rgb(var(--accent-blue))' : REST_BG}
        border={isCode ? 'none' : IDLE_BORDER}
        color={isCode ? 'white' : 'rgb(var(--text-primary))'}
        hoverable={!isCode}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={toggleCasino}
        title={casinoActive ? '3D Velvet Room Kaszinó megnyitása' : '3D Kaszinó indítása'}
        icon={<span className="text-base">🎰</span>}
        label={casinoActive ? 'Kaszinó (Élő)' : 'Kaszinó'}
        {...activityStyle({
          selected: subView === 'casino', live: casinoActive, pulse: false,
          selectedBg: 'linear-gradient(135deg, rgb(var(--status-warn)), #d4922a)',
          liveBg: 'rgb(var(--status-warn)/0.15)', liveColor: 'rgb(var(--status-warn))', liveBorder: 'rgb(var(--status-warn)/0.4)'
        })}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('watch')}
        title={watchActive ? 'Közös YouTube megnyitása' : 'Közös YouTube videó indítása'}
        icon={<span className="text-base">🔴</span>}
        label={watchActive ? 'YouTube (Élő)' : 'YouTube'}
        extraClass="cursor-pointer"
        {...activityStyle({
          selected: subView === 'watch', live: watchActive,
          selectedBg: 'linear-gradient(135deg, rgb(var(--status-danger)), #c93a52)',
          liveBg: 'rgb(var(--status-danger)/0.15)', liveColor: 'rgb(var(--status-danger))', liveBorder: 'rgb(var(--status-danger)/0.4)'
        })}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('chess')}
        title={chessActive ? 'Sakk aréna megnyitása' : '1v1 Sakk parti indítása'}
        icon={<span className="text-base">♟️</span>}
        label={chessActive ? 'Sakk (Élő)' : 'Sakk'}
        extraClass="cursor-pointer"
        {...activityStyle({
          selected: subView === 'chess', live: chessActive,
          selectedBg: 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))',
          liveBg: 'rgb(var(--accent-blue)/0.15)', liveColor: 'rgb(var(--accent-blue))', liveBorder: 'rgb(var(--accent-blue)/0.4)'
        })}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={() => onToggleView('empire')}
        title={empireActive ? 'MiskolcEmpire megnyitása' : 'MiskolcEmpire indítása'}
        icon={<span className="text-base">⚔️</span>}
        label={empireActive ? 'Empire (Élő)' : 'Empire'}
        extraClass="cursor-pointer"
        {...activityStyle({
          selected: subView === 'empire', live: empireActive,
          selectedBg: 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))',
          liveBg: 'rgb(var(--status-online)/0.15)', liveColor: 'rgb(var(--status-online))', liveBorder: 'rgb(var(--status-online)/0.4)'
        })}
      />

      <ControlButton
        labelClass="hidden 2xl:inline"
        onClick={onOpenSpeedTest}
        title="Net Sebességteszt (Speed Test)"
        icon={<Activity className="w-5 h-5 animate-pulse" style={{ color: 'rgb(var(--accent-blue))' }} />}
        label="Net Teszt"
      />

      <ControlButton
        onClick={onDisconnect}
        title="Kapcsolat bontása (Kilépés)"
        icon={<PhoneOff className="w-5 h-5" />}
        label="Kilépés"
        background="rgb(var(--status-danger))"
        border="none"
        color="white"
        restBg="rgb(var(--status-danger))"
        hoverBg="#d43a53"
        shadow="0 4px 16px rgb(var(--status-danger)/0.35)"
        padding="px-3 sm:px-5"
      />
    </div>
  );
}
